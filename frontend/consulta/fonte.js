// R² Solutions Group – Tech & Consulting
// PONTO ÚNICO de troca entre o mock e a API da tela de consulta.
// Para conectar ao backend, mude MODO para 'api'. Nada mais na tela precisa mudar.
// Formato esperado das respostas: frontend/consulta/CONTRATO-API.md
//
// A tela não decide permissão nem aprovação: só mostra o que vem daqui.

export const MODO = 'simulado'; // 'simulado' | 'api'

const API = {
  sessao: '/api/sessao',     // GET
  consulta: '/api/consulta'  // POST { pergunta }
};
const TEMPO_LIMITE_MS = 30000;
const RESULTADOS = ['APROVACAO_CONFIRMADA', 'PRECISA_REVISAO', 'SEM_EVIDENCIA'];

export class ErroConsulta extends Error {
  // tipo: 'conexao' (rede, tempo esgotado, 5xx), 'sessao' (401/403), 'resposta' (formato inesperado ou 4xx)
  constructor(tipo, mensagem) { super(mensagem); this.tipo = tipo; }
}

// ---------- API real ----------

async function chamar(url, opcoes = {}) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  let r;
  try {
    r = await fetch(url, {
      credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      signal: controle.signal,
      ...opcoes
    });
  } catch {
    throw new ErroConsulta('conexao', 'Sem conexão com o serviço de consulta.');
  } finally {
    clearTimeout(relogio);
  }
  if (r.status === 401 || r.status === 403) throw new ErroConsulta('sessao', 'Sessão expirada ou não identificada.');
  if (r.status >= 500) throw new ErroConsulta('conexao', `O serviço de consulta não respondeu (HTTP ${r.status}).`);
  if (!r.ok) throw new ErroConsulta('resposta', `O serviço recusou a consulta (HTTP ${r.status}).`);
  try { return await r.json(); } catch { throw new ErroConsulta('resposta', 'Resposta em formato inesperado.'); }
}

// ---------- validação comum (mock e API passam por aqui) ----------

const texto = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function normalizarSessao(corpo) {
  const nome = texto(corpo?.perfil?.nome);
  if (!nome) throw new ErroConsulta('sessao', 'Sessão sem perfil ativo.');
  return { perfil: { nome, area: texto(corpo.perfil.area) } };
}

function normalizarLink(v) {
  const bruto = texto(v);
  if (!bruto) return null;
  try {
    const url = new URL(bruto, window.location.href);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}

function normalizarResposta(corpo) {
  if (!corpo || !RESULTADOS.includes(corpo.resultado)) throw new ErroConsulta('resposta', 'Resultado não reconhecido pela tela.');
  const evidencias = corpo.resultado === 'SEM_EVIDENCIA' || !Array.isArray(corpo.evidencias) ? [] : corpo.evidencias
    .map((e) => ({ id: texto(e?.id), fonte: texto(e?.fonte), versao: texto(e?.versao), trecho: texto(e?.trecho), link: normalizarLink(e?.link) }))
    .filter((e) => e.fonte && e.trecho); // sem nome da fonte ou trecho, o card não aparece (nada de placeholder)
  return {
    consultaId: texto(corpo.consultaId),
    resultado: corpo.resultado,
    titulo: texto(corpo.titulo),
    resumo: texto(corpo.resumo),
    proximoPasso: texto(corpo.proximoPasso),
    evidencias
  };
}

// ---------- modo simulado ----------

let mock = null;
const sim = { cenario: 0, erroConexao: false };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function carregarMock() {
  mock ??= await import('./mock.js');
  return mock;
}

// Controles da simulação local. Em MODO 'api' é null e a tela não mostra o painel.
export const simulacao = MODO !== 'simulado' ? null : {
  async cenarios() { return (await carregarMock()).CENARIOS.map(({ id, nome, sessao }) => ({ id, nome, perfil: sessao.perfil })); },
  definirCenario(indice) { sim.cenario = indice; },
  definirErroConexao(ligado) { sim.erroConexao = Boolean(ligado); }
};

// ---------- interface usada pela tela ----------

export async function perguntaExemplo() {
  return MODO === 'simulado' ? (await carregarMock()).PERGUNTA_EXEMPLO : 'O contrato do fornecedor Alfa pode seguir para assinatura?';
}

export async function obterSessao() {
  if (MODO === 'simulado') {
    const { CENARIOS } = await carregarMock();
    return normalizarSessao(structuredClone(CENARIOS[sim.cenario].sessao));
  }
  return normalizarSessao(await chamar(API.sessao));
}

export async function consultar({ pergunta }) {
  if (MODO === 'simulado') {
    const { CENARIOS } = await carregarMock();
    await espera(1100);
    if (sim.erroConexao) throw new ErroConsulta('conexao', 'Sem conexão com o serviço de consulta.');
    return normalizarResposta(structuredClone(CENARIOS[sim.cenario].resposta));
  }
  return normalizarResposta(await chamar(API.consulta, { method: 'POST', body: JSON.stringify({ pergunta }) }));
}
