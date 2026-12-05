import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { memoria } from "../backend/src/repositorio.mjs";
import { operar, carregarExemplo } from "../backend/src/workspace.mjs";
import {
  avaliarContratoWorkspace,
  consultarCerebroWorkspace,
} from "../backend/src/cerebro.mjs";
import { perfis, iniciarDemo } from "../backend/src/auth.mjs";
import { configurarRepositorio, handler } from "../backend/src/handler.mjs";

const ana = { ...perfis.find((p) => p.id === "ana.souza"), simulado: true };
const marina = { ...perfis.find((p) => p.id === "marina.castro"), simulado: true };
const joao = { ...perfis.find((p) => p.id === "joao.prado"), simulado: true };
const carla = { ...perfis.find((p) => p.id === "carla.mendes"), simulado: true };

const base = (texto, nome = "contrato.md") => ({
  nome,
  base64: Buffer.from(texto).toString("base64"),
});

const textoA =
  "## Cláusula 1 - Pagamento\nO cliente efetuará o pagamento em trinta dias após o recebimento da nota fiscal.\n\n## Cláusula 2 - Proteção\nO fornecedor comunicará incidentes em até vinte e quatro horas.";
const textoB = textoA.replace("trinta dias", "sessenta dias");

let repo;
beforeEach(() => {
  repo = memoria();
  process.env.DEMO_MODE = "true";
  process.env.IA_SIMULADA = "true";
});

async function op(acao, body = {}, user = ana, chamarModelo) {
  return operar({
    repo,
    user,
    acao,
    body: { revisao: (await repo.ler(user.organizacao)).revisao, ...body },
    chamarModelo,
  });
}

test("cérebro COGFRA no workspace: versão 1 aprovada autoriza; versão 2 sem aprovação pede revisão e lista mudanças", async () => {
  const c = await op("criar", {
    objeto: "Serviços de nuvem",
    contraparte: "DataPonte",
    carteira: "Fornecedores TI",
    valor: 120000,
  });
  await op("anexar", { contratoId: c.id, ...base(textoA, "v1.md") }, joao);
  await op("politica", {
    contratoId: c.id,
    titulo: "Orientação TI",
    texto: "Conferir prazo de pagamento e notificação de incidentes.",
    inicio: "2026-01-01",
    fim: "2099-12-31",
  });
  const depoisV1 = (await op("listar")).contratos[0];
  await op("solicitar", {
    contratoId: c.id,
    versaoId: depoisV1.versoes[0].id,
  });
  const comSolic = (await op("listar")).contratos[0];
  await op(
    "aprovar",
    {
      contratoId: c.id,
      solicitacaoId: comSolic.solicitacoes[0].id,
      decisao: "aprovar",
      justificativa: "Versão 1 conferida e aprovada.",
    },
    marina,
  );

  const r1 = await op("consultar", {
    contratoId: c.id,
    pergunta: "Este contrato está pronto para encaminhamento?",
  });
  assert.equal(r1.decisaoCamada, "AUTORIZADO");
  assert.equal(r1.recomendacaoFinal, "SEGUIR");
  assert.equal(r1.modo, "simulado");
  assert.ok(r1.camada.evidencias.some((e) => e.tipo === "aprovacao"));
  const letras = new Set(r1.camada.controles.map((x) => x.letra));
  for (const l of ["C", "O", "G", "F", "R", "A"]) {
    assert.ok(letras.has(l), `falta controle COGFRA da letra ${l}`);
  }

  await op("anexar", { contratoId: c.id, ...base(textoB, "v2.md") });
  const r2 = await op("consultar", {
    contratoId: c.id,
    pergunta: "O que mudou desde a última aprovação?",
  });
  assert.equal(r2.decisaoCamada, "REVISAO");
  assert.equal(r2.recomendacaoFinal, "SOLICITAR_REVISAO");
  assert.ok(r2.camada.conflitos.some((x) => x.includes("versão 1")));
  assert.ok(r2.camada.mudancas.length > 0);
  assert.ok(
    r2.camada.evidencias.some((e) => e.tipo === "mudanca_desde_aprovacao"),
  );

  const lista = await op("listar");
  assert.equal(
    lista.eventos.filter((e) => e.tipo === "consulta_cerebro").length,
    2,
  );
});

test("usuário fora da carteira não consulta contrato nem aciona o modelo", async () => {
  const c = await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);
  let modeloChamado = false;
  const r = await consultarCerebroWorkspace({
    state,
    user: carla,
    contratoId: c.id,
    pergunta: "Posso encaminhar?",
    chamarModelo: async () => {
      modeloChamado = true;
      throw new Error("não deveria chamar");
    },
  });
  assert.equal(r.decisaoCamada, "BLOQUEADO");
  assert.equal(r.recomendacaoFinal, "SEM_ACESSO");
  assert.equal(r.camada.contrato, null);
  assert.equal(modeloChamado, false);
  await assert.rejects(op("consultar", { contratoId: c.id }, carla), {
    status: 404,
  });
});

test("agente com tool use respeita guardrails quando IA diverge, inventa citação ou falha", async () => {
  const c = await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);

  const mockDivergente = async ({ messages }) => {
    if (messages.length === 1) {
      return {
        stopReason: "tool_use",
        output: {
          message: {
            role: "assistant",
            content: [
              {
                toolUse: {
                  toolUseId: "t1",
                  name: "consultar_cerebro_contrato",
                  input: { contratoId: c.id },
                },
              },
            ],
          },
        },
      };
    }
    return {
      stopReason: "end_turn",
      output: {
        message: {
          role: "assistant",
          content: [
            {
              text: JSON.stringify({
                recomendacao: "SEGUIR",
                resumo: "Pode enviar sem revisar.",
                justificativa: ["Tudo certo [E99]."],
                evidencias_usadas: ["E99"],
                alertas: [],
                proximo_passo: "Enviar.",
              }),
            },
          ],
        },
      },
    };
  };

  const rDiverg = await consultarCerebroWorkspace({
    state,
    user: ana,
    contratoId: c.id,
    pergunta: "Posso encaminhar?",
    chamarModelo: mockDivergente,
  });
  assert.equal(rDiverg.decisaoCamada, "REVISAO");
  assert.equal(rDiverg.recomendacaoFinal, "SOLICITAR_REVISAO");
  assert.equal(rDiverg.resposta.recomendacao, "SOLICITAR_REVISAO");
  assert.equal(
    rDiverg.guardrails.find((g) => g.id === "A2").resultado,
    "ok",
  );
  assert.equal(
    rDiverg.guardrails.find((g) => g.id === "A3").resultado,
    "falhou",
  );
  assert.equal(
    rDiverg.guardrails.find((g) => g.id === "A4").resultado,
    "falhou",
  );

  const rFalha = await consultarCerebroWorkspace({
    state,
    user: ana,
    contratoId: c.id,
    pergunta: "Posso encaminhar?",
    chamarModelo: async () => {
      throw new Error("bedrock offline");
    },
  });
  assert.equal(rFalha.modo, "regras");
  assert.equal(rFalha.recomendacaoFinal, "SOLICITAR_REVISAO");
  assert.ok(rFalha.resposta.resumo.length > 0);
});

test("orientação vencida bloqueia autorização na camada COGFRA", async () => {
  const c = await op("criar", {
    objeto: "Consultoria",
    contraparte: "Parceiro X",
    carteira: "Fornecedores TI",
    valor: 50000,
  });
  await op("anexar", { contratoId: c.id, ...base(textoA, "v1.md") });
  await op("politica", {
    contratoId: c.id,
    titulo: "Política antiga",
    texto: "Regra vencida.",
    inicio: "2024-01-01",
    fim: "2025-12-31",
  });
  const state = await repo.ler(ana.organizacao);
  const res = avaliarContratoWorkspace({
    state,
    user: ana,
    contratoId: c.id,
    agora: new Date("2026-12-05T15:00:00Z"),
  });
  assert.equal(res.decisao, "REVISAO");
  assert.equal(
    res.controles.find((x) => x.id === "F1").resultado,
    "falhou",
  );
});

test("rota POST /api/consultar usa sessão autenticada e bloqueia sem origem", async () => {
  configurarRepositorio(repo);
  const c = await carregarExemplo(repo, ana);
  const cookie = `govflex_session=${iniciarDemo("ana.souza")}`;

  const res = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/consultar",
    headers: { cookie, "x-govflex-request": "1" },
    body: JSON.stringify({
      contratoId: c.id,
      pergunta: "Qual pendência falta resolver?",
      usuarioId: "marina.castro",
    }),
  });
  assert.equal(res.statusCode, 200);
  const payload = JSON.parse(res.body);
  assert.equal(payload.decisaoCamada, "REVISAO");
  assert.ok(
    payload.camada.controles
      .find((x) => x.id === "G1")
      .detalhe.includes("Ana Souza"),
  );

  const semOrigem = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/consultar",
    headers: { cookie },
    body: JSON.stringify({ contratoId: c.id }),
  });
  assert.equal(semOrigem.statusCode, 403);
});

test("guardrails: sem chamada de ferramenta, citação inline inventada e pedido de outro contrato", async () => {
  const c = await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);

  const semFerramenta = await consultarCerebroWorkspace({
    state,
    user: ana,
    contratoId: c.id,
    pergunta: "Posso encaminhar?",
    chamarModelo: async () => ({
      stopReason: "end_turn",
      output: {
        message: {
          role: "assistant",
          content: [
            {
              text: JSON.stringify({
                recomendacao: "SOLICITAR_REVISAO",
                resumo: "Texto inventado sem consultar.",
                justificativa: ["Sem base [E1]."],
                evidencias_usadas: ["E1"],
                alertas: [],
                proximo_passo: "Revisar.",
              }),
            },
          ],
        },
      },
    }),
  });
  assert.equal(
    semFerramenta.guardrails.find((g) => g.id === "A2").resultado,
    "falhou",
  );
  assert.notEqual(
    semFerramenta.resposta.resumo,
    "Texto inventado sem consultar.",
  );

  const citacaoInlineInvalida = await consultarCerebroWorkspace({
    state,
    user: ana,
    contratoId: c.id,
    pergunta: "Posso encaminhar?",
    chamarModelo: async ({ messages }) => {
      if (messages.length === 1) {
        return {
          stopReason: "tool_use",
          output: {
            message: {
              role: "assistant",
              content: [
                {
                  toolUse: {
                    toolUseId: "t1",
                    name: "consultar_cerebro_contrato",
                    input: { contratoId: c.id },
                  },
                },
              ],
            },
          },
        };
      }
      return {
        stopReason: "end_turn",
        output: {
          message: {
            role: "assistant",
            content: [
              {
                text: JSON.stringify({
                  recomendacao: "SOLICITAR_REVISAO",
                  resumo: "Resumo com citação inline inexistente.",
                  justificativa: ["Conflito descrito em [E99]."],
                  evidencias_usadas: ["E1"],
                  alertas: [],
                  proximo_passo: "Revisar.",
                }),
              },
            ],
          },
        },
      };
    },
  });
  assert.equal(
    citacaoInlineInvalida.guardrails.find((g) => g.id === "A4").resultado,
    "falhou",
  );
  assert.notEqual(
    citacaoInlineInvalida.resposta.resumo,
    "Resumo com citação inline inexistente.",
  );

  const outroContrato = await consultarCerebroWorkspace({
    state,
    user: ana,
    contratoId: c.id,
    pergunta: "Posso encaminhar?",
    chamarModelo: async ({ messages }) => {
      if (messages.length === 1) {
        return {
          stopReason: "tool_use",
          output: {
            message: {
              role: "assistant",
              content: [
                {
                  toolUse: {
                    toolUseId: "t1",
                    name: "consultar_cerebro_contrato",
                    input: { contratoId: "OUTRO-CONTRATO" },
                  },
                },
              ],
            },
          },
        };
      }
      return {
        stopReason: "end_turn",
        output: {
          message: {
            role: "assistant",
            content: [{ text: "{}" }],
          },
        },
      };
    },
  });
  assert.equal(outroContrato.decisaoCamada, "REVISAO");
  assert.equal(outroContrato.recomendacaoFinal, "SOLICITAR_REVISAO");
});

test("mudanças desde a aprovação consideram a versão aprovada mesmo com comparação usando outra referência", async () => {
  const c = await op("criar", {
    objeto: "Serviços de nuvem",
    contraparte: "DataPonte",
    carteira: "Fornecedores TI",
    valor: 120000,
  });
  await op("anexar", { contratoId: c.id, ...base(textoA, "v1.md") }, joao);
  await op("politica", {
    contratoId: c.id,
    titulo: "Orientação TI",
    texto: "Conferir prazo de pagamento e incidentes.",
    inicio: "2026-01-01",
    fim: "2099-12-31",
  });
  const s1 = (await op("listar")).contratos[0];
  await op("solicitar", { contratoId: c.id, versaoId: s1.versoes[0].id });
  const s2 = (await op("listar")).contratos[0];
  await op(
    "aprovar",
    {
      contratoId: c.id,
      solicitacaoId: s2.solicitacoes[0].id,
      decisao: "aprovar",
      justificativa: "v1 aprovada",
    },
    marina,
  );
  await op("anexar", { contratoId: c.id, ...base(textoB, "v2.md") }, joao);
  const textoC = textoB.replace("vinte e quatro horas", "setenta e duas horas");
  await op("anexar", { contratoId: c.id, ...base(textoC, "v3.md") }, joao);
  const s3 = (await op("listar")).contratos[0];
  await op("comparar", {
    contratoId: c.id,
    referenciaId: s3.versoes[1].id,
    candidataId: s3.versoes[2].id,
  });
  const r = await op("consultar", {
    contratoId: c.id,
    pergunta: "O que mudou desde a última aprovação?",
  });
  assert.ok(
    r.camada.evidencias.some((e) => e.tipo === "mudanca_desde_aprovacao"),
  );
  assert.ok(
    r.camada.mudancas.some((m) => String(m.depois).includes("sessenta dias")),
  );
});

test("consulta concorrente regrava auditoria após conflito de revisão", async () => {
  const c = await carregarExemplo(repo, ana);
  const r = await operar({
    repo,
    user: ana,
    acao: "consultar",
    body: { contratoId: c.id, pergunta: "Qual pendência falta?" },
    chamarModelo: async () => {
      await op(
        "anexar",
        { contratoId: c.id, ...base(textoA + "\nExtra", "v3.md") },
        joao,
      );
      return {
        stopReason: "end_turn",
        output: { message: { role: "assistant", content: [{ text: "{}" }] } },
      };
    },
  });
  const lista = await op("listar");
  assert.ok(
    lista.eventos.some(
      (e) => e.tipo === "consulta_cerebro" && e.consultaId === r.id,
    ),
  );
});

test("devolução aberta indica o autor da versão, não o solicitante", async () => {
  const c = await carregarExemplo(repo, ana);
  const contrato = (await op("listar")).contratos.find((x) => x.id === c.id);
  await op("comparar", {
    contratoId: c.id,
    referenciaId: contrato.versoes[0].id,
    candidataId: contrato.versoes[1].id,
  });
  const cmp = (await op("listar")).contratos
    .find((x) => x.id === c.id)
    .comparacoes.at(-1);
  await op("revisar", {
    contratoId: c.id,
    comparacaoId: cmp.id,
    alteracaoId: cmp.alteracoes[0].id,
    decisao: "ajustar",
    comentario: "Ajustar prazo de pagamento.",
  });
  const r = await op("consultar", {
    contratoId: c.id,
    pergunta: "O que falta para aprovar?",
  });
  const o4 = r.camada.controles.find((x) => x.id === "O4");
  assert.equal(o4.resultado, "falhou");
  assert.equal(o4.nome, "Devolução ao autor da versão");
  assert.match(o4.detalhe, /João Prado/);
  assert.doesNotMatch(o4.detalhe, /solicitante/i);
});
