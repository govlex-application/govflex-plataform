// R² Solutions Group – Tech & Consulting
// Tela de consulta GovLex. Só mostra o que a fonte de dados devolve; regra fica no backend.
import { MODO, obterSessao, consultar, perguntaExemplo, simulacao } from './fonte.js';

const $ = (id) => document.getElementById(id);

// Traços do conjunto Lucide (ISC), embutidos pra não depender de CDN.
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONE = {
  confirmada: svg('<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>'),
  revisao: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  vazio: svg('<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>'),
  erro: svg('<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2-1.43"/><path d="M2 8.82a15 15 0 0 1 4.18-2.65"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20"/>'),
  documento: svg('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 13h4"/><path d="M10 17h4"/>'),
  externo: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>')
};

// Só rótulo, cor e ícone dependem do resultado. O texto vem da resposta.
const ESTADO_RESULTADO = {
  APROVACAO_CONFIRMADA: { classe: 'confirmada', rotulo: 'Aprovação confirmada', icone: ICONE.confirmada },
  PRECISA_REVISAO: { classe: 'revisao', rotulo: 'Precisa de revisão', icone: ICONE.revisao },
  SEM_EVIDENCIA: { classe: 'sem-evidencia', rotulo: 'Sem evidência disponível', icone: ICONE.vazio }
};

let pedidoAtual = 0;

function definirTexto(id, valor) {
  const el = $(id);
  el.textContent = valor || '';
  el.classList.toggle('oculto', !valor);
}

function pintarResultado({ classe, icone = '', rotulo, titulo, resumo, proximo = '', ref = '', progresso = false, tentar = false }) {
  $('resultado').className = `resultado ${classe}`;
  $('resultado').setAttribute('aria-busy', String(progresso));
  $('resultadoIcone').innerHTML = icone;
  $('resultadoRotulo').textContent = rotulo;
  definirTexto('resultadoTitulo', titulo);
  definirTexto('resultadoResumo', resumo);
  definirTexto('resultadoProximo', proximo ? `Próximo passo: ${proximo}` : '');
  definirTexto('resultadoRef', ref);
  $('progresso').classList.toggle('oculto', !progresso);
  $('tentarDeNovo').classList.toggle('oculto', !tentar);
}

function estadoInicial() {
  pintarResultado({ classe: 'inicial', rotulo: 'Resultado', titulo: 'Aguardando consulta', resumo: 'Escreva a pergunta e toque em Consultar.' });
  mostrarEvidencias([]);
}

function mostrarEvidencias(lista) {
  const ul = $('listaEvidencias');
  ul.replaceChildren();
  for (const e of lista) {
    const li = document.createElement('li');
    li.className = 'evidencia';
    const icone = document.createElement('span');
    icone.className = 'evidencia-icone';
    icone.setAttribute('aria-hidden', 'true');
    icone.innerHTML = ICONE.documento;
    const corpo = document.createElement('div');
    corpo.className = 'evidencia-corpo';
    const cab = document.createElement('p');
    cab.className = 'evidencia-cab';
    const nome = document.createElement('b');
    nome.textContent = e.fonte;
    cab.append(nome);
    if (e.versao) {
      const versao = document.createElement('span');
      versao.className = 'versao';
      versao.textContent = e.versao;
      versao.setAttribute('aria-label', `versão ${e.versao}`);
      cab.append(versao);
    }
    const trecho = document.createElement('blockquote');
    trecho.textContent = e.trecho;
    corpo.append(cab, trecho);
    li.append(icone, corpo);
    if (e.link) {
      const a = document.createElement('a');
      a.className = 'ver-fonte';
      a.href = e.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.innerHTML = `Ver fonte ${ICONE.externo}`;
      a.setAttribute('aria-label', `Ver fonte: ${e.fonte}${e.versao ? `, versão ${e.versao}` : ''} (abre em nova aba)`);
      li.append(a);
    }
    ul.append(li);
  }
  $('evidencias').classList.toggle('oculto', lista.length === 0);
}

async function carregarSessao() {
  $('perfilNome').textContent = 'Carregando sessão…';
  try {
    const { perfil } = await obterSessao();
    $('perfilNome').textContent = perfil.area ? `${perfil.nome} · ${perfil.area}` : perfil.nome;
  } catch {
    $('perfilNome').textContent = 'Sessão não identificada';
  }
}

async function enviarConsulta() {
  const pergunta = $('pergunta').value.trim();
  if (!pergunta) { $('pergunta').focus(); return; }
  const meu = ++pedidoAtual;
  $('botaoConsultar').disabled = true;
  mostrarEvidencias([]);
  pintarResultado({ classe: 'carregando', rotulo: 'Consultando', titulo: 'Conferindo fontes e aprovação…', resumo: 'Isso costuma levar alguns segundos.', progresso: true });
  try {
    const r = await consultar({ pergunta });
    if (meu !== pedidoAtual) return;
    const estado = ESTADO_RESULTADO[r.resultado];
    pintarResultado({
      classe: estado.classe, icone: estado.icone, rotulo: estado.rotulo,
      titulo: r.titulo, resumo: r.resumo, proximo: r.proximoPasso,
      ref: r.consultaId ? `Consulta ${r.consultaId}` : ''
    });
    mostrarEvidencias(r.evidencias);
  } catch (erro) {
    if (meu !== pedidoAtual) return;
    const conexao = erro.tipo === 'conexao';
    const sessao = erro.tipo === 'sessao';
    pintarResultado({
      classe: 'erro', icone: ICONE.erro,
      rotulo: conexao ? 'Erro de conexão' : sessao ? 'Sessão não identificada' : 'Erro na consulta',
      titulo: conexao ? 'Não foi possível falar com o serviço.' : sessao ? 'Entre de novo para consultar.' : 'Não foi possível concluir a consulta.',
      resumo: `${erro.message || 'Falha inesperada.'} Nenhum resultado foi exibido.`,
      tentar: true
    });
  } finally {
    if (meu === pedidoAtual) $('botaoConsultar').disabled = false;
  }
}

async function montarSimulacao() {
  if (!simulacao) return;
  $('modoSimulado').classList.remove('oculto');
  $('painelSimulacao').classList.remove('oculto');
  $('rodape').classList.remove('oculto');
  $('perfilOrigem').textContent = 'Perfil ativo (sessão simulada)';
  const cenarios = await simulacao.cenarios();
  $('simCenario').replaceChildren(...cenarios.map((c, i) => {
    const op = document.createElement('option');
    op.value = String(i);
    op.textContent = `${i + 1}. ${c.nome} (${c.perfil.nome}, ${c.perfil.area})`;
    return op;
  }));
  $('simCenario').addEventListener('change', async (ev) => {
    pedidoAtual++; // descarta resposta em andamento do cenário anterior
    $('botaoConsultar').disabled = false;
    simulacao.definirCenario(Number(ev.target.value));
    estadoInicial();
    await carregarSessao();
  });
  $('simErro').addEventListener('change', (ev) => simulacao.definirErroConexao(ev.target.checked));
}

$('formConsulta').addEventListener('submit', (ev) => { ev.preventDefault(); enviarConsulta(); });
$('tentarDeNovo').addEventListener('click', enviarConsulta);
$('pergunta').addEventListener('keydown', (ev) => {
  // Enter durante composição (IME/acentos) confirma o texto, não envia.
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); $('formConsulta').requestSubmit(); }
});

document.documentElement.dataset.modo = MODO;
$('pergunta').value = await perguntaExemplo();
await montarSimulacao();
await carregarSessao();
