// R² Solutions Group – Tech & Consulting
// Entrada da API (Lambda Function URL atrás do CloudFront, ou servidor local).
import { fontesS3, fontesEmMemoria, CHAVE_REGISTRO, CHAVE_CENARIO } from './fontes.mjs';
import { trilhaDynamo, trilhaEmMemoria } from './trilha.mjs';
import { consultarContrato } from './camada.mjs';
import { perguntarAoAgente, MODELO } from './agente.mjs';

const CONTRATO_DEMO = 'CTR-2026-0147';
const PREFIXOS_LEGIVEIS = ['sistema-contratos/', 'drive/', 'email/', 'slack/', 'politicas/'];
let deps = null;

export function configurar(novas) { deps = novas; }

async function dependencias() {
  if (deps) return deps;
  deps = {
    fontes: process.env.FONTES_BUCKET ? await fontesS3(process.env.FONTES_BUCKET) : fontesEmMemoria(new URL('../../fontes', import.meta.url).pathname),
    trilha: process.env.TRILHA_TABLE ? await trilhaDynamo(process.env.TRILHA_TABLE) : trilhaEmMemoria()
  };
  return deps;
}

const resposta = (status, corpo) => ({
  statusCode: status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  body: JSON.stringify(corpo)
});

function lerCorpo(evento) {
  if (!evento.body) return {};
  const texto = evento.isBase64Encoded ? Buffer.from(evento.body, 'base64').toString('utf8') : evento.body;
  try { return JSON.parse(texto); } catch { return {}; }
}

const resumoFontes = (lista) => lista.map(({ chave, origem, versaoObjeto, coletadoEm }) => ({ chave, origem, versaoObjeto, coletadoEm }));

export async function handler(evento) {
  const { fontes, trilha } = await dependencias();
  const metodo = evento.requestContext?.http?.method || 'GET';
  const caminho = (evento.rawPath || '/').replace(/\/+$/, '');
  const query = evento.queryStringParameters || {};
  const corpo = lerCorpo(evento);

  try {
    if (metodo === 'GET' && caminho === '/api/estado') {
      const registro = await fontes.ler(CHAVE_REGISTRO(CONTRATO_DEMO));
      const r = JSON.parse(registro.conteudo);
      const usuarios = JSON.parse((await fontes.ler('acesso/usuarios.json')).conteudo).usuarios
        .map(({ id, nome, area, papel }) => ({ id, nome, area, papel }));
      return resposta(200, {
        contratoId: CONTRATO_DEMO, versaoVigente: r.versaoVigente, statusAssinatura: r.statusAssinatura,
        atualizadoEm: r.atualizadoEm, atualizadoPor: r.atualizadoPor, versaoObjeto: registro.versaoObjeto,
        usuarios, modelo: MODELO
      });
    }

    // simula a mudança no sistema de contratos: grava nova versão do registro
    if (metodo === 'POST' && caminho === '/api/cenario') {
      const versao = corpo.versao === 'v4' ? 'v4' : 'v3';
      const modelo = await fontes.ler(CHAVE_CENARIO(versao));
      const gravado = await fontes.escrever(CHAVE_REGISTRO(CONTRATO_DEMO), modelo.conteudo);
      await trilha.registrar({ tipo: 'cenario', descricao: `Sistema de contratos passou a indicar ${versao} como vigente`, versao, fonte: gravado });
      return resposta(200, { ok: true, versaoVigente: versao, versaoObjeto: gravado.versaoObjeto });
    }

    if (metodo === 'POST' && caminho === '/api/perguntar') {
      const usuarioId = String(corpo.usuarioId || '');
      const contratoId = String(corpo.contratoId || CONTRATO_DEMO);
      const pergunta = String(corpo.pergunta || 'Este contrato está autorizado para assinatura?').slice(0, 500);
      const inicio = Date.now();
      const r = await perguntarAoAgente({ fontes, usuarioId, contratoId, pergunta });
      const evento = await trilha.registrar({
        tipo: 'consulta',
        usuarioId,
        contratoId,
        pergunta,
        rodada: corpo.rodada || null,
        versaoVigente: r.camada.contrato?.versaoVigente || null,
        decisaoCamada: r.decisaoCamada,
        recomendacaoIA: r.ia?.recomendacao || null,
        recomendacaoFinal: r.recomendacaoFinal,
        controles: r.camada.controles.map(({ id, resultado }) => ({ id, resultado })),
        guardrailsIA: r.guardrailsIA.map(({ id, resultado }) => ({ id, resultado })),
        fontes: resumoFontes(r.camada.fontesConsultadas),
        modelo: r.modelo,
        duracaoMs: Date.now() - inicio
      });
      return resposta(200, { ...r, trilhaId: evento.id, duracaoMs: Date.now() - inicio });
    }

    // envio para assinatura: a checagem roda de novo aqui, não confia no que a tela mostrou
    if (metodo === 'POST' && caminho === '/api/acao') {
      const usuarioId = String(corpo.usuarioId || '');
      const contratoId = String(corpo.contratoId || CONTRATO_DEMO);
      const camada = await consultarContrato({ fontes, usuarioId, contratoId });
      const bloqueios = [];
      if (camada.decisao !== 'AUTORIZADO') bloqueios.push(camada.decisao === 'BLOQUEADO' ? 'Você não tem acesso a esta carteira.' : 'Não há aprovação que valha para a versão vigente.');
      if (!camada.usuario?.podeEnviarParaAssinatura) bloqueios.push(`${camada.usuario?.nome || usuarioId} não tem permissão para enviar contrato para assinatura.`);
      if (camada.contrato?.statusAssinatura === 'enviado_para_assinatura') bloqueios.push('Contrato já foi enviado para assinatura.');
      const permitido = bloqueios.length === 0;
      let fonte = null;
      if (permitido) {
        const atual = await fontes.ler(CHAVE_REGISTRO(contratoId));
        const registro = JSON.parse(atual.conteudo);
        registro.statusAssinatura = 'enviado_para_assinatura';
        registro.enviadoPor = usuarioId;
        registro.enviadoEm = new Date().toISOString();
        fonte = await fontes.escrever(CHAVE_REGISTRO(contratoId), `${JSON.stringify(registro, null, 2)}\n`);
      }
      const ev = await trilha.registrar({
        tipo: 'acao', acao: 'enviar_para_assinatura', usuarioId, contratoId, permitido, bloqueios,
        versaoVigente: camada.contrato?.versaoVigente || null, decisaoCamada: camada.decisao, fonte
      });
      return resposta(permitido ? 200 : 403, { permitido, bloqueios, trilhaId: ev.id });
    }

    if (metodo === 'GET' && caminho === '/api/trilha') {
      return resposta(200, { eventos: await trilha.listar(Number(query.limite) || 40) });
    }

    // abrir a fonte original, respeitando o escopo de quem pede
    if (metodo === 'GET' && caminho === '/api/fonte') {
      const chave = String(query.chave || '');
      if (!PREFIXOS_LEGIVEIS.some((p) => chave.startsWith(p)) || chave.includes('..')) return resposta(400, { erro: 'Fonte inválida.' });
      const acesso = await consultarContrato({ fontes, usuarioId: String(query.usuarioId || ''), contratoId: CONTRATO_DEMO });
      if (acesso.decisao === 'BLOQUEADO') return resposta(403, { erro: 'Sem acesso a esta fonte.' });
      const fonte = await fontes.ler(chave);
      if (!fonte) return resposta(404, { erro: 'Fonte não encontrada.' });
      return resposta(200, fonte);
    }

    return resposta(404, { erro: 'Rota não encontrada.' });
  } catch (erro) {
    console.error(erro);
    return resposta(500, { erro: 'Falha ao processar. Tente de novo.', detalhe: erro.name });
  }
}
