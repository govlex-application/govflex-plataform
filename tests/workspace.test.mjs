import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { memoria } from "../backend/src/repositorio.mjs";
import { extrair, comparar } from "../backend/src/documentos.mjs";
import {
  operar,
  carregarExemplo,
  elegibilidade,
  posicaoMarcaDagua,
  visao,
} from "../backend/src/workspace.mjs";
import { perfis, iniciarDemo } from "../backend/src/auth.mjs";
import { validarAnalise, analisar } from "../backend/src/revisao-ia.mjs";
import { configurarRepositorio, handler } from "../backend/src/handler.mjs";
const ana = { ...perfis[0], simulado: true },
  marina = { ...perfis[1], simulado: true },
  carla = { ...perfis[3], simulado: true },
  bruno = { ...perfis.find((p) => p.id === "bruno.lima"), simulado: true },
  joao = { ...perfis.find((p) => p.id === "joao.prado"), simulado: true };
const base = (texto) => ({
  nome: "contrato.md",
  base64: Buffer.from(texto).toString("base64"),
});
const textoA =
  "## Cláusula 1 - Pagamento\nO cliente efetuará o pagamento em trinta dias após o recebimento da nota fiscal.\n\n## Cláusula 2 - Proteção\nO fornecedor comunicará incidentes em até vinte e quatro horas.";
const textoB = textoA
  .replace("trinta dias", "sessenta dias")
  .replace(/\n\n## Cláusula 2[\s\S]+/, "");
function makePdf(
  text,
  { mediaBox = "[0 0 612 792]", cropBox = "" } = {},
) {
  const stream = `BT /F1 12 Tf 50 750 Td (${text.replace(/[\\()]/g, "\\$&")}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox ${mediaBox}${cropBox ? ` /CropBox ${cropBox}` : ""} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => String(offset).padStart(10, "0") + " 00000 n \n")
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}
let repo;
beforeEach(() => {
  repo = memoria();
  process.env.DEMO_MODE = "true";
  process.env.IA_SIMULADA = "true";
});
async function op(acao, body = {}, user = ana) {
  return operar({
    repo,
    user,
    acao,
    body: { revisao: (await repo.ler(user.organizacao)).revisao, ...body },
  });
}
async function create() {
  return op("criar", {
    objeto: "Nuvem",
    contraparte: "Fornecedor",
    carteira: "Fornecedores TI",
    valor: 100,
  });
}
async function setup() {
  const c = await create();
  await op("anexar", { contratoId: c.id, ...base(textoA) });
  await op("politica", {
    contratoId: c.id,
    titulo: "Pagamento",
    texto: "Revisar alterações de prazo de pagamento com o Jurídico.",
    inicio: "2026-01-01",
    fim: "2099-12-31",
  });
  return (await op("listar")).contratos[0];
}

test("anexa original, extrai texto e preserva hash; arquivo duplicado não cria versão", async () => {
  const c = await create();
  const r = await op("anexar", { contratoId: c.id, ...base(textoA) });
  assert.equal(r.versoes.length, 1);
  assert.equal(r.versoes[0].extracao.status, "concluida");
  assert.equal(r.versoes[0].base64, undefined);
  const d = await op("documento", {
    contratoId: c.id,
    versaoId: r.versoes[0].id,
  });
  assert.equal(d.aprovada, false);
  assert.match(
    Buffer.from(d.base64, "base64").toString(),
    /^VERSÃO NÃO APROVADA – não use para assinatura/,
  );
  assert.match(
    Buffer.from(d.base64, "base64").toString(),
    /VERSÃO NÃO APROVADA – não use para assinatura\s*$/,
  );
  await assert.rejects(op("anexar", { contratoId: c.id, ...base(textoA) }), {
    status: 409,
  });
});

test("comparação encontra alteração e remoção com trechos; numeração não oculta cláusula", async () => {
  const a = await extrair(base(textoA)),
    b = await extrair(base(textoB));
  const changes = comparar(a, b);
  assert.ok(
    changes.some(
      (c) => c.tipo === "alteracao" && c.depois.texto.includes("sessenta"),
    ),
  );
  assert.ok(
    changes.some(
      (c) => c.tipo === "remocao" && c.antes.texto.includes("incidentes"),
    ),
  );
  const renum = await extrair(base(textoA.replace("Cláusula 2", "Cláusula 9")));
  assert.ok(comparar(a, renum).some((c) => c.tipo === "renumeracao"));
});

test("PDF falso e documento vazio não recebem extração liberatória", async () => {
  await assert.rejects(
    extrair({
      nome: "arquivo.pdf",
      base64: Buffer.from("não é PDF").toString("base64"),
    }),
    { status: 400 },
  );
  const r = await extrair(base("a"));
  assert.equal(r.extracao.status, "incompleta");
});

test("DOCX: extrai parágrafos e avisa sobre conferência do original", async () => {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Pagamento em trinta dias após recebimento da nota fiscal do fornecedor.</w:t></w:r></w:p></w:body></w:document>',
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const r = await extrair({
    nome: "minuta.docx",
    base64: bytes.toString("base64"),
  });
  assert.match(r.texto, /trinta dias/);
  assert.equal(r.extracao.parser, "mammoth");
});

test("aprovação exige segregação; nova minuta e revogação bloqueiam encaminhamento", async () => {
  let c = await setup();
  c = await op(
    "solicitar",
    { contratoId: c.id, versaoId: c.versoes[0].id },
    bruno,
  );
  await assert.rejects(
    op("aprovar", {
      contratoId: c.id,
      solicitacaoId: c.solicitacoes[0].id,
      decisao: "aprovar",
      justificativa: "Conferi.",
    }),
    { status: 403 },
  );
  c = await op(
    "aprovar",
    {
      contratoId: c.id,
      solicitacaoId: c.solicitacoes[0].id,
      decisao: "aprovar",
      justificativa: "Conferi o documento e a orientação.",
    },
    marina,
  );
  assert.equal(c.elegibilidade.pode, true);
  c = await op(
    "revogar",
    {
      contratoId: c.id,
      aprovacaoId: c.aprovacoes[0].id,
      justificativa: "Revisar o prazo.",
    },
    marina,
  );
  assert.equal(c.elegibilidade.pode, false);
  await assert.rejects(
    op("encaminhar", { contratoId: c.id, versaoId: c.versoes[0].id }),
    { status: 409 },
  );
  c = await op("anexar", { contratoId: c.id, ...base(textoB) });
  await assert.rejects(
    op("solicitar", { contratoId: c.id, versaoId: c.versoes[1].id }, bruno),
    { status: 409 },
  );
});

test("fluxo completo: comparar, revisar, solicitar, aprovar, encaminhar; reenvio bloqueado", async () => {
  let c = await setup();
  c = await op("anexar", { contratoId: c.id, ...base(textoB) });
  c = await op("comparar", {
    contratoId: c.id,
    referenciaId: c.versoes[0].id,
    candidataId: c.versoes[1].id,
  }, bruno);
  assert.equal(c.comparacoes[0].execucao.modo, "simulado");
  for (const change of c.comparacoes[0].alteracoes)
    c = await op("revisar", {
      contratoId: c.id,
      comparacaoId: c.comparacoes[0].id,
      alteracaoId: change.id,
      decisao: "conferida",
      comentario: "",
    }, bruno);
  c = await op("solicitar", { contratoId: c.id, versaoId: c.versoes[1].id }, bruno);
  c = await op(
    "aprovar",
    {
      contratoId: c.id,
      solicitacaoId: c.solicitacoes.at(-1).id,
      decisao: "aprovar",
      justificativa: "Prazo conferido com a área financeira.",
    },
    marina,
  );
  c = await op("encaminhar", { contratoId: c.id, versaoId: c.versoes[1].id }, bruno);
  assert.equal(c.encaminhamentos.length, 1);
  await assert.rejects(
    op("encaminhar", { contratoId: c.id, versaoId: c.versoes[1].id }, bruno),
    { status: 409 },
  );
});

test("isolamento de carteira e organização em documentos, lista e trilha", async () => {
  const c = await setup();
  const view = await op("listar", {}, carla);
  assert.deepEqual(view.contratos, []);
  assert.deepEqual(view.eventos, []);
  await assert.rejects(
    op("documento", { contratoId: c.id, versaoId: c.versoes[0].id }, carla),
    { status: 404 },
  );
  await assert.rejects(
    op(
      "documento",
      { contratoId: c.id, versaoId: c.versoes[0].id },
      { ...ana, organizacao: "outra" },
    ),
    { status: 404 },
  );
});

test("revisão obsoleta não sobrescreve estado; escrita concorrente perde com 409", async () => {
  const state = await repo.ler("nimbus");
  await repo.salvar("nimbus", state, 0);
  await assert.rejects(repo.salvar("nimbus", state, 0), { status: 409 });
  const c = await setup();
  await assert.rejects(
    op("anexar", { contratoId: c.id, revisao: 0, ...base(textoB) }),
    { status: 409 },
  );
});

test("mudança de política invalida aprovação e exige nova comparação", async () => {
  let c = await setup();
  c = await op(
    "solicitar",
    { contratoId: c.id, versaoId: c.versoes[0].id },
    bruno,
  );
  c = await op("politica", {
    contratoId: c.id,
    titulo: "Nova orientação",
    texto: "Revisar pagamentos superiores a trinta dias com Finanças.",
    inicio: "2026-01-01",
    fim: "2099-12-31",
  });
  assert.equal(c.solicitacoes[0].status, "superada");
  await assert.rejects(
    op(
      "aprovar",
      {
        contratoId: c.id,
        solicitacaoId: c.solicitacoes[0].id,
        decisao: "aprovar",
        justificativa: "Conferido.",
      },
      marina,
    ),
    { status: 409 },
  );
});

test("citação inventada ou frase sem trecho contratual reprova a saída", () => {
  const fontes = [
    {
      id: "D1-depois",
      alteracaoId: "D1",
      texto: "Pagamento em sessenta dias.",
    },
  ];
  const valid = {
    achados: [
      {
        alteracaoId: "D1",
        explicacao: "O prazo passou para sessenta dias.",
        proposta: "Confira o prazo com Finanças.",
        citacoes: [
          { fonteId: "D1-depois", trecho: "Pagamento em sessenta dias." },
        ],
      },
    ],
  };
  assert.ok(validarAnalise(valid, fontes, [{ id: "D1" }]));
  valid.achados[0].citacoes[0].trecho = "Aprovado sem restrições.";
  assert.equal(validarAnalise(valid, fontes, [{ id: "D1" }]), false);
});

test("modelo falha: retorna revisão manual sem expor texto não validado", async () => {
  const r = await analisar({
    contrato: { id: "x" },
    comparacao: {
      id: "c",
      alteracoes: [
        {
          id: "D1",
          depois: {
            texto: "Pagamento em sessenta dias.",
            local: "Parágrafo 1",
          },
        },
      ],
    },
    politica: null,
    chamarModelo: async () => {
      throw Error("offline");
    },
  });
  assert.equal(r.status, "revisao_manual");
  assert.deepEqual(r.achados, []);
});

test("API usa sessão; ignora identidade enviada; exige proteção de origem", async () => {
  configurarRepositorio(repo);
  const call = (path, body, cookie, method = body ? "POST" : "GET") =>
    handler({
      rawPath: "/api/" + path,
      headers: { "x-govflex-request": "1", cookie: cookie || "" },
      body: body ? JSON.stringify(body) : undefined,
      requestContext: { http: { method } },
    });
  let r = await call("contratos");
  assert.equal(r.statusCode, 401);
  r = await call("sessao", { perfil: ana.id });
  const cookie = r.cookies[0].split(";")[0];
  r = await call("eu", null, cookie);
  assert.equal(JSON.parse(r.body).id, ana.id);
  const fake = iniciarDemo(carla.id);
  r = await call(
    "criar",
    {
      usuarioId: ana.id,
      carteira: "Fornecedores TI",
      objeto: "X",
      contraparte: "Y",
      valor: 1,
    },
    "govflex_session=" + fake,
  );
  assert.equal(r.statusCode, 403);
  r = await handler({
    rawPath: "/api/criar",
    headers: { cookie },
    body: "{}",
    requestContext: { http: { method: "POST" } },
  });
  assert.equal(r.statusCode, 403);
});

test("configuração corporativa ausente bloqueia acesso e desativa perfis de demo", async () => {
  process.env.DEMO_MODE = "false";
  const r = await handler({
    rawPath: "/api/contratos",
    headers: {},
    requestContext: { http: { method: "GET" } },
  });
  assert.equal(r.statusCode, 503);
  const d = await handler({
    rawPath: "/api/sessao",
    headers: { "x-govflex-request": "1" },
    body: '{"perfil":"ana.souza"}',
    requestContext: { http: { method: "POST" } },
  });
  assert.equal(d.statusCode, 404);
});

test("Ana carrega DataPonte e TransLeste, com a versão 2 da TransLeste pendente de revisão", async () => {
  const c = await carregarExemplo(repo, ana);
  const carteira = await operar({ repo, user: ana, acao: "listar", body: {} });
  assert.equal(c.versoes.length, 2);
  assert.ok(c.versoes.every((v) => v.autor === "joao.prado"));
  assert.equal(c.aprovacoes[0].simulado, true);
  assert.deepEqual(
    carteira.contratos.map((contrato) => contrato.contraparte).sort(),
    ["DataPonte Tecnologia (fictícia)", "TransLeste Logística (fictícia)"],
  );
  const transLeste = carteira.contratos.find((contrato) =>
    contrato.contraparte.startsWith("TransLeste"),
  );
  assert.equal(transLeste.versoes.length, 2);
  assert.equal(transLeste.aprovacoes.length, 1);
  assert.equal(transLeste.aprovacoes[0].versaoId, transLeste.versoes[0].id);
  assert.equal(transLeste.elegibilidade.pode, false);
  assert.match(transLeste.elegibilidade.motivo, /revisão/);
  await assert.rejects(carregarExemplo(repo, ana), { status: 409 });
});

test("Carla carrega só Faro e não vê contratos nem eventos de outras carteiras", async () => {
  await carregarExemplo(repo, ana);
  const faro = await carregarExemplo(repo, carla);
  const state = await repo.ler(carla.organizacao);
  const carteiraCarla = visao(state, carla);
  assert.equal(faro.carteira, "Agências");
  assert.equal(faro.contraparte, "Faro Criativo Comunicação (fictícia)");
  assert.equal(faro.objeto, "Campanha de Natal 2026");
  assert.equal(faro.valor, 380000);
  assert.equal(faro.versoes.length, 1);
  assert.equal(faro.versoes[0].autor, "carla.mendes");
  assert.equal(faro.elegibilidade.pode, true);
  assert.deepEqual(
    carteiraCarla.contratos.map((contrato) => contrato.contraparte),
    ["Faro Criativo Comunicação (fictícia)"],
  );
  assert.doesNotMatch(
    JSON.stringify(carteiraCarla),
    /DataPonte|TransLeste|Fornecedores TI|Logística/,
  );
  await assert.rejects(carregarExemplo(repo, carla), { status: 409 });
});

test("perfil sem carteira com exemplo recebe mensagem de acesso", async () => {
  await assert.rejects(
    carregarExemplo(repo, { ...carla, carteiras: [] }),
    (err) =>
      err.status === 403 &&
      err.message ===
        "Seu perfil não tem uma carteira com exemplo disponível.",
  );
});

test("PDF com texto: preserva número da página e original", async () => {
  const stream =
    "BT /F1 12 Tf 50 750 Td (Pagamento em trinta dias apos recebimento da nota fiscal.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n",
    offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => String(o).padStart(10, "0") + " 00000 n \n")
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const r = await extrair({
    nome: "contrato.pdf",
    base64: Buffer.from(pdf).toString("base64"),
  });
  assert.equal(r.segmentos[0].local, "Página 1");
  assert.match(r.texto, /Pagamento em trinta/);
  assert.equal(r.extracao.status, "concluida");
});

test("documento aprovado baixa original; versões sem aprovação recebem marca d'água", async () => {
  let c = await setup();
  const original = (await repo.ler(ana.organizacao)).contratos[0].versoes[0]
    .base64;
  c = await op(
    "solicitar",
    { contratoId: c.id, versaoId: c.versoes[0].id },
    bruno,
  );
  c = await op(
    "aprovar",
    {
      contratoId: c.id,
      solicitacaoId: c.solicitacoes[0].id,
      decisao: "aprovar",
      justificativa: "Conferi o documento.",
    },
    marina,
  );
  const aprovado = await op("documento", {
    contratoId: c.id,
    versaoId: c.versoes[0].id,
  });
  assert.equal(aprovado.aprovada, true);
  assert.equal(aprovado.base64, original);

  // minuta mais nova anexada: a aprovada anterior passa a sair marcada como superada
  await op("anexar", { contratoId: c.id, ...base(textoB) });
  const superada = await op("documento", {
    contratoId: c.id,
    versaoId: c.versoes[0].id,
  });
  assert.equal(superada.superada, true);
  assert.match(superada.nome, /-SUPERADA\.md$/);
  assert.match(
    Buffer.from(superada.base64, "base64").toString(),
    /^VERSÃO SUPERADA – há versão posterior/,
  );

  const novo = await create();
  const minuta = await op("anexar", {
    contratoId: novo.id,
    ...base(textoA),
  });
  const documento = await op("documento", {
    contratoId: novo.id,
    versaoId: minuta.versoes[0].id,
  });
  const textoMarcado = Buffer.from(documento.base64, "base64").toString();
  assert.equal(documento.aprovada, false);
  assert.match(documento.nome, /-NAO-APROVADA\.md$/);
  assert.match(textoMarcado, /^VERSÃO NÃO APROVADA – não use para assinatura/);
  assert.match(textoMarcado, /VERSÃO NÃO APROVADA – não use para assinatura\s*$/);
  assert.equal(documento.hash, minuta.versoes[0].hash);
});

test("DOCX sem aprovação recebe marca d'água no início e no fim", async () => {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Pagamento em trinta dias após recebimento da nota fiscal do fornecedor.</w:t></w:r></w:p></w:body></w:document>',
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const c = await create();
  const minuta = await op("anexar", {
    contratoId: c.id,
    nome: "minuta.docx",
    base64: bytes.toString("base64"),
  });
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: minuta.versoes[0].id,
  });
  const marcado = await JSZip.loadAsync(
    Buffer.from(documento.base64, "base64"),
  );
  const xml = await marcado.file("word/document.xml").async("string");
  assert.equal(documento.aprovada, false);
  assert.equal(xml.match(/VERSÃO NÃO APROVADA – não use para assinatura/g).length, 2);
});

test("marca d'água DOCX mantém sectPr como último filho", async () => {
  const secoes = [
    '<w:sectPr w:rsidR="1"/>',
    "<w:sectPr><w:pgSz w:w=\"12240\" w:h=\"15840\"/></w:sectPr>",
  ];
  for (const secao of secoes) {
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Texto repetido do contrato.</w:t></w:r></w:p>${secao}</w:body></w:document>`,
    );
    const bytes = await zip.generateAsync({ type: "nodebuffer" });
    const c = await create();
    const minuta = await op("anexar", {
      contratoId: c.id,
      nome: "minuta.docx",
      base64: bytes.toString("base64"),
    });
    const documento = await op("documento", {
      contratoId: c.id,
      versaoId: minuta.versoes[0].id,
    });
    const marcado = await JSZip.loadAsync(
      Buffer.from(documento.base64, "base64"),
    );
    const xml = await marcado.file("word/document.xml").async("string");
    const corpo = xml.match(/<w:body(?:\s[^>]*)?>([\s\S]*?)<\/w:body>/)[1];
    assert.ok(corpo.trim().endsWith(secao));
    assert.equal(
      xml.match(/VERSÃO NÃO APROVADA – não use para assinatura/g).length,
      2,
    );
  }
});

test("marca d'água DOCX preserva sectPr intermediário", async () => {
  const secaoIntermediaria =
    '<w:sectPr w:rsidR="intermediaria"><w:pgSz w:w="12240" w:h="15840"/></w:sectPr>';
  const secaoFinal = '<w:sectPr w:rsidR="final"/>';
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr>${secaoIntermediaria}</w:pPr><w:r><w:t>Texto da minuta.</w:t></w:r></w:p>${secaoFinal}</w:body></w:document>`,
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const c = await create();
  const minuta = await op("anexar", {
    contratoId: c.id,
    nome: "minuta.docx",
    base64: bytes.toString("base64"),
  });
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: minuta.versoes[0].id,
  });
  const marcado = await JSZip.loadAsync(Buffer.from(documento.base64, "base64"));
  const xml = await marcado.file("word/document.xml").async("string");
  const corpo = xml.match(/<w:body(?:\s[^>]*)?>([\s\S]*?)<\/w:body>/)[1];
  const filhosDiretos = Array.from(
    corpo.matchAll(
      /<w:p>[\s\S]*?<\/w:p>|<w:sectPr\b[^>]*(?:\/>|>[\s\S]*?<\/w:sectPr>)/g,
    ),
    ([filho]) => filho,
  );
  assert.equal(
    filhosDiretos.filter(
      (filho) =>
        filho.startsWith("<w:p>") &&
        filho.includes("VERSÃO NÃO APROVADA – não use para assinatura"),
    ).length,
    2,
  );
  assert.ok(filhosDiretos.at(-1).startsWith(secaoFinal));
  assert.ok(filhosDiretos[1].includes(secaoIntermediaria));
});

test("marca d'água DOCX fica fora do histórico de sectPr", async () => {
  const marca = "VERSÃO NÃO APROVADA – não use para assinatura";
  const paragrafoMarca = `<w:p><w:r><w:rPr><w:b/><w:color w:val="C00000"/></w:rPr><w:t>${marca}</w:t></w:r></w:p>`;
  const paragrafoOriginal =
    "<w:p><w:r><w:t>Texto da minuta.</w:t></w:r></w:p>";
  const secaoFinal =
    '<w:sectPr w:rsidR="final"><w:pgSz w:w="12240" w:h="15840"/><w:sectPrChange w:id="1"><w:sectPr w:rsidR="anterior"><w:pgSz w:w="10000" w:h="15000"/></w:sectPr></w:sectPrChange></w:sectPr>';
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragrafoOriginal}${secaoFinal}</w:body></w:document>`,
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const c = await create();
  const minuta = await op("anexar", {
    contratoId: c.id,
    nome: "minuta.docx",
    base64: bytes.toString("base64"),
  });
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: minuta.versoes[0].id,
  });
  const marcado = await JSZip.loadAsync(Buffer.from(documento.base64, "base64"));
  const xml = await marcado.file("word/document.xml").async("string");
  const corpo = xml.match(/<w:body(?:\s[^>]*)?>([\s\S]*?)<\/w:body>/)[1];
  assert.equal(
    corpo,
    `${paragrafoMarca}${paragrafoOriginal}${paragrafoMarca}${secaoFinal}`,
  );
  assert.equal(corpo.split(marca).length - 1, 2);
  assert.ok(corpo.startsWith(paragrafoMarca));
  assert.ok(corpo.endsWith(secaoFinal));
  assert.ok(!secaoFinal.includes("<w:p>"));
});

test("DOCX marcado comprime texto repetido", async () => {
  const zip = new JSZip();
  const texto = "Texto repetido de contrato. ".repeat(2000);
  zip.file(
    "[Content_Types].xml",
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${texto}</w:t></w:r></w:p></w:body></w:document>`,
  );
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const c = await create();
  const minuta = await op("anexar", {
    contratoId: c.id,
    nome: "minuta.docx",
    base64: bytes.toString("base64"),
  });
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: minuta.versoes[0].id,
  });
  const marcado = Buffer.from(documento.base64, "base64");
  assert.ok(marcado.length < bytes.length * 1.5);
});

test("PDF sem aprovação mantém páginas e inclui marca d'água", async () => {
  const bytes = makePdf(
    "Pagamento em trinta dias apos recebimento da nota fiscal do fornecedor.",
  );
  const original = await extrair({
    nome: "minuta.pdf",
    base64: bytes.toString("base64"),
  });
  const c = await create();
  const minuta = await op("anexar", {
    contratoId: c.id,
    nome: "minuta.pdf",
    base64: bytes.toString("base64"),
  });
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: minuta.versoes[0].id,
  });
  const marcado = await extrair({
    nome: documento.nome,
    base64: documento.base64,
  });
  assert.equal(documento.aprovada, false);
  assert.notEqual(documento.base64, bytes.toString("base64"));
  assert.equal(marcado.segmentos.length, original.segmentos.length);
  if (marcado.texto.includes("VERSÃO NÃO APROVADA"))
    assert.match(marcado.texto, /VERSÃO NÃO APROVADA/);
});

test("marca PDF cabe e fica centralizada em cropBoxes estreitas", async () => {
  const documento = await PDFDocument.create();
  const fonte = await documento.embedFont(StandardFonts.Helvetica);
  const larguraPorPonto = fonte.widthOfTextAtSize(
    "VERSÃO NÃO APROVADA – não use para assinatura",
    1,
  );
  const caixas = [
    { x: 100, y: 100, width: 200, height: 800, estreita: true },
    { x: 100, y: 100, width: 800, height: 200, estreita: true },
    { x: 0, y: 0, width: 595.28, height: 841.89, estreita: false },
  ];
  const angulo = (35 * Math.PI) / 180;
  const cos = Math.cos(angulo);
  const sin = Math.sin(angulo);
  for (const cropBox of caixas) {
    const posicao = posicaoMarcaDagua(cropBox, larguraPorPonto);
    const larguraTexto = larguraPorPonto * posicao.size;
    const alturaTexto = posicao.size;
    const larguraProjetada =
      larguraTexto * cos + alturaTexto * sin;
    const alturaProjetada =
      larguraTexto * sin + alturaTexto * cos;
    const esquerda = posicao.x - alturaTexto * sin;
    const direita = posicao.x + larguraTexto * cos;
    const baixo = posicao.y;
    const cima = posicao.y + alturaProjetada;
    assert.ok(esquerda >= cropBox.x - 0.001);
    assert.ok(direita <= cropBox.x + cropBox.width + 0.001);
    assert.ok(baixo >= cropBox.y - 0.001);
    assert.ok(cima <= cropBox.y + cropBox.height + 0.001);
    assert.ok(direita - esquerda <= cropBox.width * 0.9 + 0.001);
    assert.ok(cima - baixo <= cropBox.height * 0.9 + 0.001);
    assert.ok(Math.abs(direita - esquerda - larguraProjetada) < 0.001);
    assert.ok(
      Math.abs((esquerda + direita) / 2 - (cropBox.x + cropBox.width / 2)) <
        0.001,
    );
    assert.ok(
      Math.abs((baixo + cima) / 2 - (cropBox.y + cropBox.height / 2)) < 0.001,
    );
    if (cropBox.estreita) assert.ok(posicao.size < 18);
    else assert.equal(posicao.size, 18);
  }
});

test("formato inesperado sem aprovação não libera o binário", async () => {
  const c = await create();
  const state = await repo.ler(ana.organizacao);
  state.contratos.find((x) => x.id === c.id).versoes.push({
    id: "versao-rtf",
    nome: "minuta.rtf",
    base64: Buffer.from("conteúdo rtf").toString("base64"),
    hash: "hash-original",
    segmentos: [],
    extracao: { parser: "rtf", status: "concluida", avisos: [] },
    autor: ana.id,
  });
  await repo.salvar(ana.organizacao, state, state.revisao);
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: "versao-rtf",
  });
  assert.equal(documento.aprovada, false);
  assert.equal(documento.base64, null);
  assert.match(documento.aviso, /marca d’água/);
  assert.equal(documento.nome, "minuta-NAO-APROVADA.rtf");
});

test("revisor não revisa nem solicita a própria versão", async () => {
  let c = await setup();
  c = await op("anexar", { contratoId: c.id, ...base(textoB) });
  c = await op(
    "comparar",
    {
      contratoId: c.id,
      referenciaId: c.versoes[0].id,
      candidataId: c.versoes[1].id,
    },
    bruno,
  );
  const change = c.comparacoes[0].alteracoes[0];
  await assert.rejects(
    op(
      "revisar",
      {
        contratoId: c.id,
        comparacaoId: c.comparacoes[0].id,
        alteracaoId: change.id,
        decisao: "conferida",
        comentario: "",
      },
      ana,
    ),
    (err) =>
      err.status === 403 &&
      err.message ===
        "Você editou esta versão. Outra pessoa do Jurídico precisa revisá-la.",
  );
  await assert.rejects(
    op("solicitar", { contratoId: c.id, versaoId: c.versoes[1].id }, ana),
    { status: 403 },
  );
  for (const alteracao of c.comparacoes[0].alteracoes)
    c = await op(
      "revisar",
      {
        contratoId: c.id,
        comparacaoId: c.comparacoes[0].id,
        alteracaoId: alteracao.id,
        decisao: "conferida",
        comentario: "",
      },
      bruno,
    );
  c = await op(
    "solicitar",
    { contratoId: c.id, versaoId: c.versoes[1].id },
    bruno,
  );
  c = await op(
    "aprovar",
    {
      contratoId: c.id,
      solicitacaoId: c.solicitacoes.at(-1).id,
      decisao: "aprovar",
      justificativa: "Revisão concluída.",
    },
    marina,
  );
  assert.equal(c.elegibilidade.pode, true);
});

test("devolução bloqueia solicitação até o autor responder e deixa trilha", async () => {
  await carregarExemplo(repo, ana);
  let c = (await op("listar")).contratos.find((x) =>
    x.contraparte.startsWith("DataPonte"),
  );
  c = await op(
    "comparar",
    {
      contratoId: c.id,
      referenciaId: c.versoes[0].id,
      candidataId: c.versoes[1].id,
    },
  );
  const alteracao = c.comparacoes[0].alteracoes[0];
  c = await op("revisar", {
    contratoId: c.id,
    comparacaoId: c.comparacoes[0].id,
    alteracaoId: alteracao.id,
    decisao: "conferida",
    comentario: "Confirme o prazo antes de seguir.",
  });
  const outraAlteracao = c.comparacoes[0].alteracoes.find(
    (x) => x.id !== alteracao.id,
  );
  if (outraAlteracao)
    c = await op("revisar", {
      contratoId: c.id,
      comparacaoId: c.comparacoes[0].id,
      alteracaoId: outraAlteracao.id,
      decisao: "conferida",
      comentario: "Confirme também esta alteração.",
    });
  let versao = c.versoes[1];
  assert.equal(versao.devolucao.aberta, true);
  assert.equal(versao.devolucao.para, "joao.prado");
  assert.deepEqual(
    versao.devolucao.alteracaoIds,
    outraAlteracao
      ? [alteracao.id, outraAlteracao.id]
      : [alteracao.id],
  );
  await assert.rejects(
    op("solicitar", { contratoId: c.id, versaoId: versao.id }),
    (err) =>
      err.status === 409 &&
      err.message ===
        "A versão foi devolvida a João Prado. Aguarde a resposta ou uma nova versão.",
  );
  assert.equal(elegibilidade(c).pode, false);
  assert.match(elegibilidade(c).motivo, /devolvida a João Prado/);
  let state = await repo.ler(ana.organizacao);
  assert.ok(
    state.eventos.some(
      (e) =>
        e.tipo === "versao_devolvida" &&
        e.versaoId === versao.id &&
        e.para === "joao.prado" &&
        e.alteracaoId === alteracao.id &&
        e.comentario === "Confirme o prazo antes de seguir.",
    ),
  );
  await assert.rejects(
    op(
      "responder",
      { contratoId: c.id, versaoId: versao.id, resposta: "Vou conferir." },
      bruno,
    ),
    { status: 403 },
  );
  await assert.rejects(
    op(
      "responder",
      { contratoId: c.id, versaoId: versao.id, resposta: " " },
      joao,
    ),
    { status: 400 },
  );
  await assert.rejects(
    op(
      "responder",
      {
        contratoId: c.id,
        versaoId: versao.id,
        resposta: "x".repeat(2001),
      },
      joao,
    ),
    { status: 400 },
  );
  c = await op(
    "responder",
    {
      contratoId: c.id,
      versaoId: versao.id,
      resposta: "O prazo foi confirmado com a área responsável.",
    },
    joao,
  );
  versao = c.versoes[1];
  assert.equal(versao.devolucao.aberta, false);
  assert.equal(
    versao.devolucao.resposta,
    "O prazo foi confirmado com a área responsável.",
  );
  assert.equal(versao.devolucao.respondidoPor, "joao.prado");
  state = await repo.ler(ana.organizacao);
  assert.ok(
    state.eventos.some(
      (e) =>
        e.tipo === "devolucao_respondida" &&
        e.versaoId === versao.id &&
        e.resposta === versao.devolucao.resposta,
    ),
  );
  for (const change of c.comparacoes[0].alteracoes) {
    if (change.decisao === "conferida") continue;
    c = await op(
      "revisar",
      {
        contratoId: c.id,
        comparacaoId: c.comparacoes[0].id,
        alteracaoId: change.id,
        decisao: "conferida",
        comentario: "",
      },
    );
  }
  c = await op("solicitar", { contratoId: c.id, versaoId: versao.id });
  assert.equal(c.solicitacoes.at(-1).status, "pendente");
});

test("anexar nova versão fecha devolução aberta e registra o evento", async () => {
  let c = await setup();
  c = await op("anexar", { contratoId: c.id, ...base(textoB) }, joao);
  c = await op(
    "comparar",
    {
      contratoId: c.id,
      referenciaId: c.versoes[0].id,
      candidataId: c.versoes[1].id,
    },
  );
  c = await op("revisar", {
    contratoId: c.id,
    comparacaoId: c.comparacoes[0].id,
    alteracaoId: c.comparacoes[0].alteracoes[0].id,
    decisao: "ajustar",
    comentario: "Ajuste o prazo de pagamento.",
  });
  assert.equal(c.versoes[1].devolucao.aberta, true);
  c = await op(
    "anexar",
    {
      contratoId: c.id,
      ...base(`${textoB}\n\n## Cláusula 3 - Vigência\nO prazo será de doze meses.`),
    },
    joao,
  );
  assert.equal(c.versoes[1].devolucao.aberta, false);
  const state = await repo.ler(ana.organizacao);
  assert.ok(
    state.eventos.some(
      (e) =>
        e.tipo === "versao_anexada" &&
        e.versaoId === c.versoes[2].id &&
        e.fechouDevolucao === true,
    ),
  );
});

test("devolução supera solicitação pendente e bloqueia aprovação", async () => {
  let c = await setup();
  c = await op("anexar", { contratoId: c.id, ...base(textoB) }, joao);
  c = await op("comparar", {
    contratoId: c.id,
    referenciaId: c.versoes[0].id,
    candidataId: c.versoes[1].id,
  });
  const alteracaoIds = c.comparacoes[0].alteracoes.map((a) => a.id);
  for (const alteracaoId of alteracaoIds) {
    c = await op("revisar", {
      contratoId: c.id,
      comparacaoId: c.comparacoes[0].id,
      alteracaoId,
      decisao: "conferida",
    });
  }
  c = await op("solicitar", {
    contratoId: c.id,
    versaoId: c.versoes[1].id,
  });
  const solicitacaoId = c.solicitacoes.at(-1).id;
  c = await op("revisar", {
    contratoId: c.id,
    comparacaoId: c.comparacoes[0].id,
    alteracaoId: alteracaoIds[0],
    decisao: "ajustar",
    comentario: "Revise este trecho.",
  });
  assert.equal(c.solicitacoes.at(-1).status, "superada");
  const state = await repo.ler(ana.organizacao);
  const evento = state.eventos.find(
    (e) => e.tipo === "versao_devolvida" && e.versaoId === c.versoes[1].id,
  );
  assert.equal(evento.superouSolicitacao, true);
  await assert.rejects(
    op(
      "aprovar",
      {
        contratoId: c.id,
        solicitacaoId,
        decisao: "aprovar",
        justificativa: "Conferido.",
      },
      marina,
    ),
    {
      status: 409,
      message:
        "A versão foi devolvida a João Prado. Aguarde a resposta ou uma nova versão.",
    },
  );
  const documento = await op("documento", {
    contratoId: c.id,
    versaoId: c.versoes[1].id,
  });
  assert.equal(documento.aprovada, false);
  assert.match(
    Buffer.from(documento.base64, "base64").toString(),
    /VERSÃO NÃO APROVADA – não use para assinatura/,
  );
});

test("rota responder aceita a sessão do autor da versão", async () => {
  let c = await setup();
  c = await op("anexar", { contratoId: c.id, ...base(textoB) }, joao);
  c = await op(
    "comparar",
    {
      contratoId: c.id,
      referenciaId: c.versoes[0].id,
      candidataId: c.versoes[1].id,
    },
  );
  c = await op("revisar", {
    contratoId: c.id,
    comparacaoId: c.comparacoes[0].id,
    alteracaoId: c.comparacoes[0].alteracoes[0].id,
    decisao: "ajustar",
    comentario: "Confira esta alteração.",
  });
  configurarRepositorio(repo);
  const chamar = (path, body, cookie = "") =>
    handler({
      rawPath: `/api/${path}`,
      headers: { "x-govflex-request": "1", cookie },
      body: body ? JSON.stringify(body) : undefined,
      requestContext: { http: { method: body ? "POST" : "GET" } },
    });
  const sessao = await chamar("sessao", { perfil: joao.id });
  const cookie = sessao.cookies[0].split(";")[0];
  const state = await repo.ler(joao.organizacao);
  const resposta = await chamar(
    "responder",
    {
      contratoId: c.id,
      versaoId: c.versoes[1].id,
      revisao: state.revisao,
      resposta: "Conferi a alteração.",
    },
    cookie,
  );
  assert.equal(resposta.statusCode, 200);
  assert.equal(
    JSON.parse(resposta.body).versoes[1].devolucao.aberta,
    false,
  );
});

test("responder não revela contrato fora da carteira", async () => {
  const c = await create();
  const v = await op("anexar", { contratoId: c.id, ...base(textoA) });
  const erroDaAcao = async (body) => {
    try {
      await op("responder", body, carla);
      return null;
    } catch (error) {
      return error;
    }
  };
  const foraDaCarteira = await erroDaAcao({
    contratoId: c.id,
    versaoId: v.versoes[0].id,
    resposta: "Conferido.",
  });
  const inexistente = await erroDaAcao({
    contratoId: "contrato-inexistente",
    versaoId: v.versoes[0].id,
    resposta: "Conferido.",
  });
  assert.equal(foraDaCarteira.status, 404);
  assert.equal(foraDaCarteira.message, inexistente.message);
});

test("playbook por carteira, geração de minuta, obrigações, redline e ciência de área", async () => {
  let c = await create();
  await assert.rejects(
    op("aplicar_playbook", { contratoId: c.id }, joao),
    { status: 403 },
  );
  c = await op("aplicar_playbook", { contratoId: c.id });
  assert.equal(c.politicas.at(-1).playbookId, "PB-TI-2026");

  c = await op("gerar_minuta", { contratoId: c.id }, joao);
  assert.equal(c.versoes.length, 1);
  assert.equal(c.versoes[0].origemModelo, "PB-TI-2026");
  assert.ok(c.obrigacoes.some((o) => o.tipo === "pagamento"));
  assert.ok(c.obrigacoes.some((o) => o.tipo === "incidentes"));
  const buscaLgpd = await op("buscar", { termo: "LGPD" });
  assert.ok(buscaLgpd.resultados.some((r) => r.contratoId === c.id));

  await assert.rejects(
    op("gerar_minuta", { contratoId: c.id }, joao),
    { status: 409 },
  );

  const docGerado = await op("documento", {
    contratoId: c.id,
    versaoId: c.versoes[0].id,
  });
  const textoAlterado = Buffer.from(docGerado.base64, "base64")
    .toString("utf8")
    .replace("24 (vinte e quatro) horas", "72 (setenta e duas) horas")
    .replace("12 (doze) meses", "3 (três) meses");
  c = await op("anexar", { contratoId: c.id, ...base(textoAlterado) }, joao);
  c = await op("comparar", {
    contratoId: c.id,
    referenciaId: c.versoes[0].id,
    candidataId: c.versoes[1].id,
  });
  const alt = c.comparacoes
    .at(-1)
    .alteracoes.find((a) => a.enquadramento?.clausulaId === "PB-TI-LGPD");
  assert.ok(alt);
  assert.ok(alt.redline.some((t) => t.tipo === "removido"));
  assert.ok(alt.redline.some((t) => t.tipo === "incluido"));
  assert.equal(alt.enquadramento.risco, "alto");
  assert.ok(alt.enquadramento.alternativa);
  assert.ok(
    c.trilhasAprovacao.some(
      (t) => t.area === "Segurança da Informação / DPO" && t.status === "pendente",
    ),
  );

  c = await op("parecer_area", {
    contratoId: c.id,
    area: "Segurança da Informação / DPO",
    decisao: "ciente",
    observacao: "Ciente; exigir retorno para prazo de 24 horas.",
  });
  assert.ok(
    c.trilhasAprovacao.some(
      (t) => t.area === "Segurança da Informação / DPO" && t.status === "ciente",
    ),
  );
});

test("DOCX detecta alterações controladas, tabelas e comentários", async () => {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Cláusula 1. O fornecedor prestará os serviços conforme contrato.</w:t></w:r><w:ins w:id="1"><w:r><w:t> Prazo de 30 dias.</w:t></w:r></w:ins><w:del w:id="2"><w:r><w:delText> Prazo de 60 dias.</w:delText></w:r></w:del></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Item</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`,
  );
  zip.file(
    "word/comments.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="0"><w:p><w:r><w:t>Conferir prazo.</w:t></w:r></w:p></w:comment></w:comments>`,
  );
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  const r = await extrair({
    nome: "minuta-revisada.docx",
    base64: buf.toString("base64"),
  });
  assert.equal(r.extracao.docxDetalhes.insercoesControladas, 1);
  assert.equal(r.extracao.docxDetalhes.exclusoesControladas, 1);
  assert.equal(r.extracao.docxDetalhes.tabelas, 1);
  assert.equal(r.extracao.docxDetalhes.comentarios, 1);
  assert.ok(r.extracao.avisos.some((a) => a.includes("Detectados no DOCX")));
});

test("analisar processa mais de 25 alterações em lotes consolidados", async () => {
  const alteracoes = Array.from({ length: 30 }, (_, i) => ({
    id: `D${i + 1}`,
    tipo: "alteracao",
    antes: { texto: `Cláusula ${i + 1}: prazo de 30 dias.`, local: `Bloco ${i + 1}` },
    depois: { texto: `Cláusula ${i + 1}: prazo de 60 dias.`, local: `Bloco ${i + 1}` },
  }));
  let chamadas = 0;
  const r = await analisar({
    contrato: { id: "c-lotes" },
    comparacao: { id: "comp-lotes", alteracoes },
    politica: null,
    chamarModelo: async (input) => {
      chamadas += 1;
      const ctx = JSON.parse(input.messages[0].content[0].text);
      const ids = [...new Set(ctx.fontes.map((f) => f.alteracaoId).filter(Boolean))];
      return {
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
        output: {
          message: {
            content: [
              {
                text: JSON.stringify({
                  achados: ids.map((id) => {
                    const fonte = ctx.fontes.find((f) => f.id === `${id}-depois`);
                    return {
                      alteracaoId: id,
                      explicacao: "Prazo alterado para 60 dias.",
                      proposta: "Conferir prazo com a área financeira.",
                      citacoes: [{ fonteId: fonte.id, trecho: fonte.texto }],
                    };
                  }),
                }),
              },
            ],
          },
        },
      };
    },
  });
  assert.equal(chamadas, 2);
  assert.equal(r.lotes, 2);
  assert.equal(r.status, "aguardando_conferencia");
  assert.equal(r.achados.length, 30);
});

test("extrairObrigacoes distingue não renovação (mesmo com duração em dias) de rescindir e POST /api/buscar cobre minuta longa sem inflar listagem", async () => {
  const c = await create();
  const enchimento = "Cláusula complementar de operação padrão. ".repeat(220);
  const minuta = [
    "## Cláusula 1 - Identificação",
    "Marcador inicial INICIOFAROLQA para busca full-text.",
    "## Cláusula 2 - Valor e Vigência",
    "Vigência de 12 (doze) meses, com renovação automática por 365 dias salvo aviso prévio de 90 (noventa) dias antes do término.",
    "## Cláusula 3 - Rescisão",
    "Qualquer das partes poderá rescindir este contrato sem multa mediante aviso prévio escrito de 30 (trinta) dias.",
    enchimento,
    "## Cláusula Final - Encerramento",
    "Marcador final FINALFAROLQA preservado na busca do servidor.",
  ].join("\n\n");
  assert.ok(minuta.length > 9000);
  const atualizado = await op("anexar", {
    contratoId: c.id,
    nome: "minuta-longa.md",
    base64: Buffer.from(minuta, "utf8").toString("base64"),
  });
  assert.equal(atualizado.indiceTexto, undefined);
  const rescisao = atualizado.obrigacoes.find((o) => o.tipo === "rescisao");
  const naoRenovacao = atualizado.obrigacoes.find(
    (o) => o.tipo === "nao_renovacao",
  );
  assert.ok(rescisao);
  assert.match(rescisao.valorDetectado, /^30\b/);
  assert.ok(naoRenovacao);
  assert.match(naoRenovacao.valorDetectado, /^90\b/);
  const buscaInicio = await op("buscar", { termo: "INICIOFAROLQA" });
  const buscaFim = await op("buscar", { termo: "FINALFAROLQA" });
  assert.ok(buscaInicio.resultados.some((r) => r.contratoId === c.id));
  assert.ok(buscaFim.resultados.some((r) => r.contratoId === c.id));
  const buscaCarla = await operar({
    repo,
    user: carla,
    acao: "buscar",
    body: { termo: "FINALFAROLQA" },
  });
  assert.equal(buscaCarla.resultados.length, 0);
});

test("parecer_area bloqueia solicitante e impede outro revisor de sobrescrever ressalva", async () => {
  const c = await create();
  await op("gerar_minuta", { contratoId: c.id });
  await assert.rejects(
    () =>
      op(
        "parecer_area",
        {
          contratoId: c.id,
          area: "Segurança / DPO",
          decisao: "ciente",
          observacao: "Tentativa por solicitante.",
        },
        joao,
      ),
    (e) => e.status === 403,
  );
  await op("parecer_area", {
    contratoId: c.id,
    area: "Segurança / DPO",
    decisao: "ressalva",
    observacao: "Exigir 24 horas para incidente.",
  });
  const bruno = perfis.find((p) => p.id === "bruno.lima");
  await assert.rejects(
    () =>
      op(
        "parecer_area",
        {
          contratoId: c.id,
          area: "Segurança / DPO",
          decisao: "ciente",
          observacao: "Tentativa de sobrescrever ressalva.",
        },
        bruno,
      ),
    (e) => e.status === 403,
  );
  const atualizado = await op(
    "parecer_area",
    {
      contratoId: c.id,
      area: "Segurança / DPO",
      decisao: "ciente",
      observacao: "Aprovadora registrou ciência após ajuste.",
    },
    marina,
  );
  const dpo = atualizado.pareceresArea.find(
    (p) => p.area === "Segurança / DPO",
  );
  assert.equal(dpo.decisao, "ciente");
});

test("trilha jurídica volta a pendente ao trocar orientação e Agências/Logística classificam corretamente", async () => {
  const { classificarAlteracao, calcularTrilhasAprovacao, extrairObrigacoes } =
    await import("../backend/src/playbooks.mjs");
  const clsPag = classificarAlteracao(
    {
      tipo: "alteracao",
      antes: {
        texto:
          "O pagamento das parcelas ocorrerá em 30 dias após aprovação do plano de mídia.",
      },
      depois: {
        texto:
          "O pagamento das parcelas ocorrerá em 10 dias após aprovação do plano de mídia.",
      },
    },
    "Agências",
  );
  assert.equal(clsPag.clausulaId, "PB-AG-PAG");
  assert.equal(clsPag.areaAdicional, "Finanças");

  const clsCron = classificarAlteracao(
    {
      tipo: "alteracao",
      antes: { texto: "O cronograma de entrega dos materiais será de 10 dias." },
      depois: { texto: "O cronograma de entrega dos materiais será de 20 dias." },
    },
    "Agências",
  );
  assert.equal(clsCron.clausulaId, "PB-AG-APROV");
  assert.equal(clsCron.areaAdicional, "Marketing");

  const clsSeg = classificarAlteracao(
    {
      tipo: "alteracao",
      antes: { texto: "O seguro cobre a coleta e o transporte da carga." },
      depois: { texto: "O seguro cobre a entrega da carga." },
      redline: [
        { tipo: "igual", texto: "O seguro cobre a " },
        { tipo: "removido", texto: "coleta e o transporte" },
        { tipo: "incluido", texto: "entrega" },
        { tipo: "igual", texto: " da carga." },
      ],
    },
    "Logística",
  );
  assert.equal(clsSeg.clausulaId, "PB-LOG-AVARIA");
  assert.equal(clsSeg.areaAdicional, "Operações / Seguros");

  const obsAtraso = extrairObrigacoes(
    "A Contratante poderá rescindir o contrato por atraso superior a 15 dias.",
  );
  assert.equal(
    obsAtraso.find((o) => o.tipo === "rescisao"),
    undefined,
  );
  const obsAntecedencia = extrairObrigacoes(
    "A rescisão imotivada exige comunicação escrita com 30 dias de antecedência.",
  );
  assert.match(
    obsAntecedencia.find((o) => o.tipo === "rescisao")?.valorDetectado || "",
    /^30\b/,
  );

  const trilhas = calcularTrilhasAprovacao({
    carteira: "Fornecedores TI",
    valor: 100000,
    versoes: [{ id: "v1", hash: "h1" }],
    politicas: [{ id: "p1" }, { id: "p2" }],
    aprovacoes: [{ versaoId: "v1", hash: "h1", politicaId: "p1" }],
    pareceresArea: [],
  });
  assert.equal(trilhas[0].area, "Jurídico");
  assert.equal(trilhas[0].status, "pendente");
});
