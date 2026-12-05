import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { memoria } from "../backend/src/repositorio.mjs";
import { extrair, comparar } from "../backend/src/documentos.mjs";
import {
  operar,
  carregarExemplo,
  elegibilidade,
  visao,
} from "../backend/src/workspace.mjs";
import { perfis, iniciarDemo } from "../backend/src/auth.mjs";
import { validarAnalise, analisar } from "../backend/src/revisao-ia.mjs";
import { configurarRepositorio, handler } from "../backend/src/handler.mjs";
const ana = { ...perfis[0], simulado: true },
  marina = { ...perfis[1], simulado: true },
  carla = { ...perfis[3], simulado: true };
const base = (texto) => ({
  nome: "contrato.md",
  base64: Buffer.from(texto).toString("base64"),
});
const textoA =
  "## Cláusula 1 - Pagamento\nO cliente efetuará o pagamento em trinta dias após o recebimento da nota fiscal.\n\n## Cláusula 2 - Proteção\nO fornecedor comunicará incidentes em até vinte e quatro horas.";
const textoB = textoA
  .replace("trinta dias", "sessenta dias")
  .replace(/\n\n## Cláusula 2[\s\S]+/, "");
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
  assert.equal(Buffer.from(d.base64, "base64").toString(), textoA);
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
  c = await op("solicitar", { contratoId: c.id, versaoId: c.versoes[0].id });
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
    op("solicitar", { contratoId: c.id, versaoId: c.versoes[1].id }),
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
  });
  assert.equal(c.comparacoes[0].execucao.modo, "simulado");
  for (const change of c.comparacoes[0].alteracoes)
    c = await op("revisar", {
      contratoId: c.id,
      comparacaoId: c.comparacoes[0].id,
      alteracaoId: change.id,
      decisao: "conferida",
      comentario: "Conferi a alteração e solicitei análise do prazo.",
    });
  c = await op("solicitar", { contratoId: c.id, versaoId: c.versoes[1].id });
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
  c = await op("encaminhar", { contratoId: c.id, versaoId: c.versoes[1].id });
  assert.equal(c.encaminhamentos.length, 1);
  await assert.rejects(
    op("encaminhar", { contratoId: c.id, versaoId: c.versoes[1].id }),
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
  c = await op("solicitar", { contratoId: c.id, versaoId: c.versoes[0].id });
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
