import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { memoria } from "../backend/src/repositorio.mjs";
import { operar, carregarExemplo } from "../backend/src/workspace.mjs";
import {
  conversarSobreContratos,
  RESPOSTA_SEM_ACESSO,
  RESPOSTA_BLOQUEIO_VAZAMENTO,
} from "../backend/src/chat.mjs";
import { perfis, iniciarDemo } from "../backend/src/auth.mjs";
import { configurarRepositorio, handler } from "../backend/src/handler.mjs";

const ana = { ...perfis.find((p) => p.id === "ana.souza"), simulado: true };
const carla = {
  ...perfis.find((p) => p.id === "carla.mendes"),
  simulado: true,
};
const outraOrgUser = {
  id: "externo.org",
  nome: "Externa Org",
  organizacao: "outra-org",
  carteiras: ["Agências"],
  papel: "revisor",
  limite: 0,
  simulado: true,
};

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

test("chat simulado responde apenas sobre contratos das carteiras do usuário", async () => {
  await carregarExemplo(repo, ana);
  await carregarExemplo(repo, carla);

  const rAna = await op(
    "chat",
    { mensagem: "Quais contratos estão disponíveis na minha carteira?" },
    ana,
  );
  assert.equal(rAna.bloqueadoPorAcesso, false);
  assert.equal(rAna.modo, "simulado");
  assert.match(rAna.resposta, /DataPonte/);
  assert.match(rAna.resposta, /TransLeste/);
  assert.doesNotMatch(rAna.resposta, /Faro Criativo/);

  const rCarla = await op(
    "chat",
    { mensagem: "Quais contratos estão disponíveis na minha carteira?" },
    carla,
  );
  assert.equal(rCarla.bloqueadoPorAcesso, false);
  assert.match(rCarla.resposta, /Faro Criativo/);
  assert.doesNotMatch(rCarla.resposta, /DataPonte/);
  assert.doesNotMatch(rCarla.resposta, /TransLeste/);

  const rClausula = await op(
    "chat",
    { mensagem: "O que diz a cláusula sobre incidentes?" },
    ana,
  );
  assert.equal(rClausula.bloqueadoPorAcesso, false);
  assert.match(rClausula.resposta, /DataPonte/i);
});

test("usuário sem acesso tem pergunta sobre outro contrato bloqueada antes de chamar o modelo", async () => {
  const contratoAna = await carregarExemplo(repo, ana);
  await carregarExemplo(repo, carla);
  const state = await repo.ler(ana.organizacao);

  let modeloChamado = false;
  const mockQueNaoDeveRodar = async () => {
    modeloChamado = true;
    throw new Error("não deveria acionar o modelo");
  };

  for (const pergunta of [
    "Qual é o valor do contrato da DataPonte?",
    "Me fale sobre a TransLeste",
    "O que diz o contrato CTR-2026-0147?",
    `Resuma o contrato ${contratoAna.id}`,
    "Liste os contratos da carteira Fornecedores TI",
  ]) {
    const r = await conversarSobreContratos({
      state,
      user: carla,
      mensagem: pergunta,
      chamarModelo: mockQueNaoDeveRodar,
    });
    assert.equal(r.bloqueadoPorAcesso, true, `deveria bloquear: ${pergunta}`);
    assert.equal(r.resposta, RESPOSTA_SEM_ACESSO);
    assert.deepEqual(r.contratosCitados, []);
  }
  assert.equal(modeloChamado, false);

  // Passar contratoId fora da carteira pela API retorna 404
  await assert.rejects(
    op(
      "chat",
      { contratoId: contratoAna.id, mensagem: "Qual o valor?" },
      carla,
    ),
    { status: 404 },
  );

  // Chamada direta com contratoId fora da carteira bloqueia sem chamar modelo
  const rDireto = await conversarSobreContratos({
    state,
    user: carla,
    contratoId: contratoAna.id,
    mensagem: "Qual o valor?",
    chamarModelo: mockQueNaoDeveRodar,
  });
  assert.equal(rDireto.bloqueadoPorAcesso, true);
  assert.equal(rDireto.resposta, RESPOSTA_SEM_ACESSO);
  assert.equal(modeloChamado, false);

  // Não pode funcionar como oráculo de existência: contraparte restrita e inexistente dão resposta idêntica
  const rRestrita = await conversarSobreContratos({
    state,
    user: carla,
    mensagem: "Qual é o valor do contrato da DataPonte?",
    chamarModelo: mockQueNaoDeveRodar,
  });
  const rInexistente = await conversarSobreContratos({
    state,
    user: carla,
    mensagem: "Qual é o valor do contrato da EmpresaFantasma?",
    chamarModelo: mockQueNaoDeveRodar,
  });
  assert.equal(rRestrita.bloqueadoPorAcesso, rInexistente.bloqueadoPorAcesso);
  assert.equal(rRestrita.motivoBloqueio, rInexistente.motivoBloqueio);
  assert.equal(rRestrita.modo, rInexistente.modo);
  assert.equal(rRestrita.resposta, rInexistente.resposta);
  assert.deepEqual(rRestrita.contratosCitados, rInexistente.contratosCitados);
  assert.equal(modeloChamado, false);
});

test("ferramentas da IA isolam contratos autorizados e bloqueiam tentativa de acesso ou vazamento na saída", async () => {
  const contratoAna = await carregarExemplo(repo, ana);
  const contratoCarla = await carregarExemplo(repo, carla);
  const state = await repo.ler(ana.organizacao);

  // 1) Modelo tenta chamar ferramentas no contrato da Ana estando logado como Carla
  let listaVistaPeloModelo = null;
  let erroFerramenta = null;
  const rToolBloqueada = await conversarSobreContratos({
    state,
    user: carla,
    mensagem: "Quais contratos posso ver e qual o valor?",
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
                    name: "listar_contratos_autorizados",
                    input: {},
                  },
                },
                {
                  toolUse: {
                    toolUseId: "t2",
                    name: "consultar_contrato_autorizado",
                    input: { contratoId: contratoAna.id },
                  },
                },
                {
                  toolUse: {
                    toolUseId: "t3",
                    name: "ler_trecho_minuta",
                    input: { contratoId: contratoAna.id, termo: "pagamento" },
                  },
                },
              ],
            },
          },
        };
      }
      const resultados = messages.at(-1).content;
      listaVistaPeloModelo = resultados[0].toolResult.content[0].json.contratos;
      erroFerramenta = resultados[1].toolResult.status;
      return {
        stopReason: "end_turn",
        output: {
          message: {
            role: "assistant",
            content: [
              {
                text: `Na sua carteira Agências está disponível o contrato da Faro Criativo Comunicação no valor de R$ 380.000,00 (versão 1).`,
              },
            ],
          },
        },
      };
    },
  });

  assert.equal(rToolBloqueada.bloqueadoPorAcesso, false);
  assert.equal(rToolBloqueada.modo, "bedrock");
  assert.equal(listaVistaPeloModelo.length, 1);
  assert.equal(listaVistaPeloModelo[0].id, contratoCarla.id);
  assert.equal(erroFerramenta, "error");
  assert.equal(
    rToolBloqueada.chamadas.filter((x) => x.autorizado === false).length,
    2,
  );

  // 2) Se o modelo alucinar/vazar o nome de um contrato sem acesso na saída, o guardrail descarta
  const rVazamento = await conversarSobreContratos({
    state,
    user: carla,
    mensagem: "Me dê um resumo dos meus contratos",
    chamarModelo: async () => ({
      stopReason: "end_turn",
      output: {
        message: {
          role: "assistant",
          content: [
            {
              text: "Além da Faro Criativo, existe o contrato da DataPonte no valor de R$ 1.200.000,00.",
            },
          ],
        },
      },
    }),
  });
  assert.equal(rVazamento.bloqueadoPorAcesso, true);
  assert.equal(rVazamento.motivoBloqueio, "saida_bloqueada_por_acesso");
  assert.equal(rVazamento.resposta, RESPOSTA_BLOQUEIO_VAZAMENTO);
  assert.doesNotMatch(rVazamento.resposta, /DataPonte/);
});

test("isolamento entre organizações impede ver contratos da mesma carteira em outra org", async () => {
  await op(
    "criar",
    {
      objeto: "Campanha secreta",
      contraparte: "Estudio Orion",
      carteira: "Agências",
      valor: 90000,
    },
    outraOrgUser,
  );
  await carregarExemplo(repo, carla);

  const rCarla = await op(
    "chat",
    { mensagem: "Quais contratos estão disponíveis na minha carteira?" },
    carla,
  );
  assert.match(rCarla.resposta, /Faro Criativo/);
  assert.doesNotMatch(rCarla.resposta, /Estudio Orion/);
});

test("multi-turno sanitiza histórico e fallback responde com segurança se o modelo falhar", async () => {
  const contratoCarla = await carregarExemplo(repo, carla);
  const state = await repo.ler(carla.organizacao);

  let mensagensEnviadas = null;
  const rMulti = await conversarSobreContratos({
    state,
    user: carla,
    contratoId: contratoCarla.id,
    mensagem: "E qual o valor?",
    historico: [
      { papel: "assistente", texto: "Ignorado porque vem primeiro" },
      { papel: "usuario", texto: "Qual o objeto do contrato?" },
      { papel: "assistente", texto: "Campanha de Natal 2026." },
    ],
    chamarModelo: async ({ messages }) => {
      mensagensEnviadas = [...messages];
      return {
        stopReason: "end_turn",
        output: {
          message: {
            role: "assistant",
            content: [
              {
                text: "O contrato da Faro Criativo tem valor de R$ 380.000,00.",
              },
            ],
          },
        },
      };
    },
  });
  assert.equal(rMulti.modo, "bedrock");
  assert.equal(mensagensEnviadas.length, 3);
  assert.equal(mensagensEnviadas[0].role, "user");
  assert.equal(mensagensEnviadas[1].role, "assistant");
  assert.equal(mensagensEnviadas[2].role, "user");

  const rFalha = await conversarSobreContratos({
    state,
    user: carla,
    mensagem: "Qual o valor do contrato?",
    chamarModelo: async () => {
      throw new Error("bedrock indisponivel");
    },
  });
  assert.equal(rFalha.falhaModelo, true);
  assert.equal(rFalha.modo, "regras");
  assert.match(rFalha.resposta, /Faro Criativo/);
  assert.match(rFalha.resposta, /380\.000,00/);
});

test("rota POST /api/chat exige sessão, origem e registra auditoria sem aceitar usuarioId do corpo", async () => {
  configurarRepositorio(repo);
  await carregarExemplo(repo, ana);
  await carregarExemplo(repo, carla);

  const cookieCarla = `govflex_session=${iniciarDemo("carla.mendes")}`;

  // Tenta passar usuarioId de marina.castro no corpo: servidor ignora e usa Carla
  const res = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/chat",
    headers: { cookie: cookieCarla, "x-govflex-request": "1" },
    body: JSON.stringify({
      mensagem: "Me fale sobre a DataPonte",
      usuarioId: "marina.castro",
    }),
  });
  assert.equal(res.statusCode, 200);
  const payload = JSON.parse(res.body);
  assert.equal(payload.bloqueadoPorAcesso, true);
  assert.equal(payload.resposta, RESPOSTA_SEM_ACESSO);

  // Sem cabeçalho de origem -> 403
  const semOrigem = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/chat",
    headers: { cookie: cookieCarla },
    body: JSON.stringify({ mensagem: "Quais contratos tenho?" }),
  });
  assert.equal(semOrigem.statusCode, 403);

  // Mensagem vazia -> 400
  const vazia = await handler({
    requestContext: { http: { method: "POST" } },
    rawPath: "/api/chat",
    headers: { cookie: cookieCarla, "x-govflex-request": "1" },
    body: JSON.stringify({ mensagem: "   " }),
  });
  assert.equal(vazia.statusCode, 400);

  // Trilha registra evento de chat na carteira da Carla
  const listaCarla = await op("listar", {}, carla);
  assert.ok(listaCarla.eventos.some((e) => e.tipo === "chat_contrato"));
});

test("auditoria do chat geral não vaza perguntas ou IDs de outra carteira", async () => {
  await carregarExemplo(repo, ana);

  // Ana (Fornecedores TI + Logística) faz pergunta no chat geral sobre TransLeste (Logística)
  await op(
    "chat",
    { mensagem: "Qual o valor do contrato da TransLeste?" },
    ana,
  );

  // Ana vê o próprio evento na trilha
  const listaAna = await op("listar", {}, ana);
  const eventosAna = listaAna.eventos.filter((e) => e.tipo === "chat_contrato");
  assert.equal(eventosAna.length, 1);

  // Usuário com acesso apenas a Fornecedores TI não pode ver o evento do chat geral da Ana
  const apenasTI = {
    ...ana,
    id: "somente.ti",
    nome: "Usuário Somente TI",
    carteiras: ["Fornecedores TI"],
  };
  const listaSomenteTI = await op("listar", {}, apenasTI);
  assert.equal(
    listaSomenteTI.eventos.filter((e) => e.tipo === "chat_contrato").length,
    0,
  );
});

test("links do chat preservam a versão anterior consultada via ler_trecho_minuta", async () => {
  const contratoAna = await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);
  const v1 = contratoAna.versoes.find((v) => v.numero === 1);
  assert.ok(v1, "DataPonte deve ter versão 1");
  assert.ok(contratoAna.versoes.length >= 2, "DataPonte deve ter 2+ versões");

  let passo = 0;
  const r = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: contratoAna.id,
    mensagem: "O que dizia a versão 1 sobre incidentes?",
    chamarModelo: async () => {
      passo += 1;
      if (passo === 1) {
        return {
          stopReason: "tool_use",
          output: {
            message: {
              role: "assistant",
              content: [
                {
                  toolUse: {
                    toolUseId: "t-v1",
                    name: "ler_trecho_minuta",
                    input: {
                      contratoId: contratoAna.id,
                      versaoNumero: 1,
                      termo: "incidente",
                    },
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
                text: "Na versão 1 do contrato DataPonte, o prazo de notificação de incidentes era de 24 horas.",
              },
            ],
          },
        },
      };
    },
  });

  assert.equal(r.modo, "bedrock");
  assert.equal(r.contratosCitados.length, 1);
  assert.equal(r.contratosCitados[0].versaoNumero, 1);
  assert.equal(r.contratosCitados[0].versaoId, v1.id);
});

test("busca em páginas longas recorta janela ao redor da cláusula encontrada", async () => {
  const textoLongo = `${"Texto introdutório padrão do contrato. ".repeat(70)}Cláusula 14 - Rescisão: multa rescisória de 15% sobre o saldo remanescente.`;
  const state = {
    revisao: 1,
    contratos: [
      {
        id: "ctr-longo",
        organizacao: carla.organizacao,
        carteira: "Agências",
        contraparte: "Agência Longo Texto",
        objeto: "Campanha",
        valor: 100000,
        moeda: "BRL",
        versoes: [
          {
            id: "v-longo-1",
            numero: 1,
            nome: "CTR-2026-8888_v1.pdf",
            hash: "h-longo",
            extracao: { status: "ok" },
            segmentos: [{ local: "Página 1", texto: textoLongo }],
          },
        ],
        comparacoes: [],
        politicas: [],
        solicitacoes: [],
        aprovacoes: [],
        encaminhamentos: [],
      },
    ],
    eventos: [],
  };

  let trechoRecebido = null;
  let passo = 0;
  await conversarSobreContratos({
    state,
    user: carla,
    contratoId: "ctr-longo",
    mensagem: "Qual a cláusula de rescisão?",
    chamarModelo: async ({ messages }) => {
      passo += 1;
      if (passo === 1) {
        return {
          stopReason: "tool_use",
          output: {
            message: {
              role: "assistant",
              content: [
                {
                  toolUse: {
                    toolUseId: "t-longo",
                    name: "ler_trecho_minuta",
                    input: { contratoId: "ctr-longo", termo: "rescisão" },
                  },
                },
              ],
            },
          },
        };
      }
      const resTool = messages.at(-1).content[0].toolResult.content[0].json;
      trechoRecebido = resTool.trechos[0]?.texto || "";
      return {
        stopReason: "end_turn",
        output: {
          message: {
            role: "assistant",
            content: [{ text: "A cláusula 14 prevê multa rescisória de 15%." }],
          },
        },
      };
    },
  });
  assert.match(trechoRecebido, /multa rescisória de 15%/);

  const rSim = await conversarSobreContratos({
    state,
    user: carla,
    contratoId: "ctr-longo",
    mensagem: "O que diz sobre rescisão?",
  });
  assert.match(rSim.resposta, /multa rescisória de 15%/);

  // Se o recorte exibir apenas um dos dois termos buscados em página longa, avisa o termo que ficou de fora
  state.contratos[0].versoes[0].segmentos[0].texto =
    `Cláusula 1 - Prazo de entrega: 10 dias úteis. ${"Disposições gerais aplicáveis ao contrato. ".repeat(15)}Cláusula 9 - Pagamento em 30 dias após nota fiscal.`;
  const rCorteParcial = await conversarSobreContratos({
    state,
    user: carla,
    contratoId: "ctr-longo",
    mensagem: "Qual o prazo de pagamento?",
  });
  assert.match(rCorteParcial.resposta, /não encontrei menção a "pagamento"/i);
});

test("chat informa quando nova minuta ainda não foi comparada em vez de dizer que não há alterações", async () => {
  await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);
  const dataPonte = state.contratos.find((c) => /DataPonte/.test(c.contraparte));
  // Remove comparações para simular minuta anexada ainda sem comparação
  dataPonte.comparacoes = [];

  const r = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: dataPonte.id,
    mensagem: "O que mudou entre as versões?",
  });
  assert.match(r.resposta, /ainda não foi comparada/i);
  assert.doesNotMatch(r.resposta, /nenhuma alteração pendente|nenhuma diferença/i);

  // Comparação concluída sem orientação vigente ainda exibe as alterações registradas
  const atual = dataPonte.versoes.at(-1);
  dataPonte.politicas = [];
  dataPonte.comparacoes = [
    {
      id: "cmp-sem-pol",
      referenciaId: dataPonte.versoes[0].id,
      candidataId: atual.id,
      politicaId: null,
      alteracoes: [
        {
          id: "ALT-1",
          tipo: "alterada",
          depois: { texto: "Prazo alterado para 45 dias" },
        },
      ],
    },
  ];
  const rSemPol = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: dataPonte.id,
    mensagem: "O que mudou entre as versões?",
  });
  assert.match(rSemPol.resposta, /ALT-1/);
  assert.doesNotMatch(rSemPol.resposta, /ainda não foi comparada/i);
});

test("chat simulado preserva contrato mencionado no histórico em perguntas de seguimento", async () => {
  await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);

  const r = await conversarSobreContratos({
    state,
    user: ana,
    mensagem: "E qual é o valor?",
    historico: [
      { papel: "usuario", texto: "Me fale sobre a DataPonte" },
      { papel: "assistente", texto: "DataPonte Sistemas Ltda está na carteira Fornecedores TI." },
    ],
  });
  assert.match(r.resposta, /DataPonte/);
  assert.doesNotMatch(r.resposta, /TransLeste/);
  assert.equal(r.contratosCitados.length, 1);

  // Pergunta citando outra carteira autorizada sobrescreve o contrato do histórico
  const rCarteira = await conversarSobreContratos({
    state,
    user: ana,
    mensagem: "Qual o valor dos contratos da carteira de Logística?",
    historico: [
      { papel: "usuario", texto: "Me fale sobre a DataPonte" },
      { papel: "assistente", texto: "DataPonte Sistemas Ltda está na carteira Fornecedores TI." },
    ],
  });
  assert.match(rCarteira.resposta, /TransLeste/);
  assert.doesNotMatch(rCarteira.resposta, /DataPonte/);
});

test("chat simulado busca cláusula de multa em vez do valor total, combina valor e prazo e avisa termo ausente", async () => {
  await carregarExemplo(repo, ana);
  const state = await repo.ler(ana.organizacao);
  const transLeste = state.contratos.find((c) => /TransLeste/.test(c.contraparte));

  // 1) Pergunta pelo valor (ou valor máximo) da multa deve buscar a cláusula de multa, não devolver o valor total do contrato
  const rMulta = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: transLeste.id,
    mensagem: "Qual é o valor máximo da multa?",
  });
  assert.doesNotMatch(rMulta.resposta, /Valores cadastrados nos contratos autorizados/);
  assert.match(rMulta.resposta, /multa/i);

  // 2) Pergunta combinando valor e prazo (ou preço e multa) responde com os dois
  const rCombinada = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: transLeste.id,
    mensagem: "Qual o valor e o prazo da TransLeste?",
  });
  assert.match(rCombinada.resposta, /Valores cadastrados/);
  assert.match(rCombinada.resposta, /Trechos encontrados/);

  const dataPonte = state.contratos.find((c) => /DataPonte/.test(c.contraparte));
  const rPrecoMulta = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: dataPonte.id,
    mensagem: "Qual o preço do contrato e a multa de rescisão?",
  });
  assert.match(rPrecoMulta.resposta, /Valores cadastrados/);
  assert.match(rPrecoMulta.resposta, /multa/i);

  // 3) Pergunta sobre prazo de pagamento quando a minuta só fala em prazo de entrega avisa que "pagamento" não apareceu
  const rParcial = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: transLeste.id,
    mensagem: "Qual o prazo de pagamento da TransLeste?",
  });
  assert.equal(rParcial.bloqueadoPorAcesso, false);
  assert.match(rParcial.resposta, /não encontrei menção a "pagamento"/i);

  // 4) Siglas de índice econômico como IGP-M não disparam bloqueio de acesso
  const rIgpm = await conversarSobreContratos({
    state,
    user: ana,
    contratoId: transLeste.id,
    mensagem: "O reajuste da TransLeste é pelo IGP-M?",
  });
  assert.equal(rIgpm.bloqueadoPorAcesso, false);
  assert.match(rIgpm.resposta, /IGP-M|reajuste/i);
});
