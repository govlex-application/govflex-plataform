// R² Solutions Group – Tech & Consulting
// Tela da conferência. Tudo que aparece aqui vem pronto da regra no servidor; a tela só mostra.
import { createTour } from './tour.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Traços do conjunto Lucide (ISC), embutidos pra não depender de CDN.
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONE = {
  LIBERADO: svg('<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>'),
  PENDENTE: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  RETIDO: svg('<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>'),
  JA_ENVIADO: svg('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
  SEM_ACESSO: svg('<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  NAO_LOCALIZADO: svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>')
};
const MARCA = { conferido: 'Conferido', pendente: 'Pendente', nao_confere: 'Não confere', nao_se_aplica: 'Não se aplica', informativo: 'Informativo' };
const PAPEL = { sustenta: 'sustenta a liberação', nao_se_aplica: 'não se aplica à versão final', desconsiderado: 'desconsiderado', nao_confere: 'não confere com o cadastro', copia: 'cópia, não vale como aprovação', regra: 'regra aplicada' };
const GRUPOS = ['Acesso', 'Minuta', 'Aprovação do Jurídico', 'Negócio e contraparte', 'Signatários'];

let perfis = [];
let ultima = null;
let atos = [];
let mostrarTodos = false;

let perfilEscolhido = null;
const perfilId = () => perfilEscolhido;
const perfilAtual = () => perfis.find((p) => p.id === perfilId());
const mostrar = (id, sim) => $(id).classList.toggle('oculto', !sim);

const tourDemo = createTour({
  storageKey: 'govflex_tour_demo_v1',
  steps: [
    {
      id: 'contrato',
      selector: '#cartaoContrato',
      title: 'Dados do contrato',
      text: 'Resumo do contrato fictício conferido, com partes, valor, carteira e versão final cadastrada.',
      placement: 'bottom',
    },
    {
      id: 'roteiro',
      selector: '#roteiro',
      title: 'Roteiro dos testes',
      text: 'Alterne entre o Teste 1 (v3 aprovada), o Teste 2 (v4 sem aprovação) e o Teste 3 (aprovação emitida para outro contrato).',
      placement: 'bottom',
    },
    {
      id: 'conferir',
      selector: '#conferir',
      title: 'Conferir envio',
      text: 'Execute as verificações da política POL-JUR-007 para saber se o contrato está liberado ou tem pendências.',
      placement: 'right',
    },
    {
      id: 'enviar',
      selector: '#enviar',
      title: 'Enviar para assinatura',
      text: 'O envio simulado só fica disponível quando não há pendência e o perfil tem permissão do Jurídico.',
      placement: 'top',
    },
    {
      id: 'pergunta',
      selector: '#pergunta',
      title: 'Pergunte à IA',
      text: 'Tire dúvidas sobre o contrato, os documentos listados, as políticas e o registro de atos.',
      placement: 'top',
    },
    {
      id: 'atos',
      selector: '#tAtos',
      title: 'Registro de atos',
      text: 'Acompanhe as consultas, verificações e tentativas de envio registradas para o perfil atual.',
      placement: 'bottom',
    },
    {
      id: 'trocar',
      selector: '#trocar',
      title: 'Trocar perfil',
      text: 'Mude de perfil para testar carteiras e permissões diferentes de consulta e envio.',
      placement: 'bottom',
    },
  ],
});

// A API da demo fica em /api/demo e a identidade vem da sessão, nunca do corpo da requisição.
const CABECALHOS = { 'content-type': 'application/json', 'x-govflex-request': '1' };
async function api(caminho, opcoes = {}) {
  const r = await fetch(caminho.replace('/api/', '/api/demo/'), { ...opcoes, headers: CABECALHOS });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok && r.status !== 403 && r.status !== 409) throw new Error(corpo.erro || 'falha');
  return corpo;
}
const post = (caminho, dados = {}) => api(caminho, { method: 'POST', body: JSON.stringify(dados) });
async function entrar(perfil) {
  const r = await fetch('/api/sessao', { method: 'POST', headers: CABECALHOS, body: JSON.stringify({ perfil }) });
  if (!r.ok) throw new Error('sessão');
}

async function carregarCabecalho() {
  const e = await api('/api/estado');
  perfis = e.perfis;
  const p = perfilAtual();
  $('quemNome').textContent = p ? `${p.nome} · ${p.area}` : '';
  const c = e.contrato;
  $('cartaoContrato').innerHTML = c
    ? `<h2>${esc(c.id)} — ${esc(c.objeto)}</h2>
       <dl>
         <div><dt>Contratante</dt><dd>${esc(c.contratante)}</dd></div>
         <div><dt>Contratada</dt><dd>${esc(c.contraparte)}</dd></div>
         <div><dt>Valor</dt><dd>${esc(c.valor)} (${esc(c.prazo)})</dd></div>
         <div><dt>Carteira</dt><dd>${esc(c.carteira)}</dd></div>
         <div><dt>Versão final da minuta</dt><dd>${esc(c.versaoFinal)}</dd></div>
         <div><dt>Situação</dt><dd>${esc(c.situacao)}</dd></div>
       </dl>`
    : `<h2>${esc(e.contratoId)}</h2><p>Seu perfil não tem acesso aos dados deste contrato.</p>`;
  // o roteiro descreve as versões do contrato, então só aparece pra quem tem acesso
  mostrar('roteiro', Boolean(c));
  mostrar('comeco', Boolean(c) && !ultima);
}

async function carregarAtos() {
  const r = await api('/api/registro');
  atos = r.atos;
  desenharAtos();
}

function desenharAtos() {
  const visiveis = mostrarTodos ? atos : atos.slice(0, 10);
  $('atos').innerHTML = visiveis.length
    ? visiveis.map((a) => `<li><time>${esc(a.quando)}</time> — ${esc(a.texto)}</li>`).join('')
    : '<li class="vazio">Nenhum ato registrado para este perfil.</li>';
  mostrar('verMais', !mostrarTodos && atos.length > 10);
}

function ocupado(sim) {
  for (const id of ['teste1', 'teste2', 'teste3', 'conferir']) $(id).disabled = sim;
  mostrar('espera', sim);
  if (sim) { mostrar('resultado', false); mostrar('falha', false); mostrar('comeco', false); }
}

function desenharVerificacoes(c) {
  $('verificacoes').innerHTML = GRUPOS.map((grupo) => {
    const itens = c.verificacoes.filter((v) => v.grupo === grupo);
    if (!itens.length) return '';
    const pendentes = itens.filter((v) => v.estado === 'pendente' || v.estado === 'nao_confere').length;
    const conferidas = itens.filter((v) => v.estado === 'conferido').length;
    const contagem = pendentes
      ? `${pendentes} ${pendentes === 1 ? 'pendente' : 'pendentes'}`
      : `${conferidas} de ${itens.length} conferidas`;
    return `<details class="grupo ${pendentes ? 'tem-pendencia' : ''}" ${pendentes ? 'open' : ''}>
      <summary><span>${esc(grupo)}</span><span class="contagem">${contagem}</span></summary>
      <ul>${itens.map((v) => `<li><span class="marca-v ${v.estado}">${MARCA[v.estado]}</span><div><b>${esc(v.nome)}</b><small>${esc(v.detalhe)}</small></div></li>`).join('')}</ul>
    </details>`;
  }).join('');
  $('informativo').textContent = c.informativo || '';
  mostrar('informativo', Boolean(c.informativo));
}

function desenharExplicacao(e, perguntou) {
  // pergunta feita e resposta descartada: a caixa fica, com o aviso de que a IA não respondeu
  const semResposta = Boolean(e && perguntou && !e.resposta && !e.foraDoEscopo);
  mostrar('blocoExplicacao', Boolean(e));
  mostrar('blocoPergunta', Boolean(e && (e.disponivel || perguntou)));
  if (!e) return;
  $('origemIA').textContent = e.modelo ? `Texto gerado agora pelo Claude, no Amazon Bedrock (modelo ${e.modelo}),` : 'Texto gerado por IA';
  const frases = e.frases || [];
  $('explicacao').innerHTML = frases.map((f) => `<li>${esc(f)}</li>`).join('');
  mostrar('explicacao', frases.length > 0);
  $('respostaIA').classList.toggle('fora-do-escopo', Boolean(e.foraDoEscopo));
  $('respostaIA').textContent = semResposta ? 'A IA não respondeu a esta pergunta. O resultado acima não muda.' : e.resposta || '';
  mostrar('respostaIA', Boolean(e.resposta) || semResposta);
  mostrar('formPergunta', e.disponivel || e.foraDoEscopo || semResposta);
}

function desenhar(c, perguntou) {
  ultima = c;
  const completo = c.verificacoes.length > 0;
  $('veredito').className = `veredito ${c.veredito}`;
  $('icone').innerHTML = ICONE[c.veredito] || '';
  $('selo').textContent = c.selo;
  $('resumo').textContent = c.resumo;
  $('carimbo').textContent = [c.carimbo, c.validadeDaLiberacao].filter(Boolean).join(' · ');
  mostrar('carimbo', Boolean(c.carimbo));
  $('providencia').textContent = c.providencia ? `Providência: ${c.providencia.charAt(0).toLowerCase()}${c.providencia.slice(1)}` : '';
  mostrar('providencia', Boolean(c.providencia));

  // o botão só fica ativo quando o envio é possível; senão, o motivo aparece ao lado
  const podeMostrar = c.veredito === 'LIBERADO' || c.veredito === 'PENDENTE';
  mostrar('envio', podeMostrar);
  let motivo = '';
  if (c.veredito === 'PENDENTE') motivo = 'Envio indisponível enquanto houver pendência.';
  else if (c.veredito === 'LIBERADO' && !c.usuario.podeEnviar) motivo = 'Seu perfil consulta, mas não envia. O envio cabe ao Jurídico.';
  $('enviar').disabled = Boolean(motivo);
  $('motivoEnvio').textContent = motivo;

  mostrar('blocoPendencias', c.pendencias.length > 0);
  $('pendencias').innerHTML = c.pendencias.map((p) => `<li><p>${esc(p.texto)}</p><p><b>Providência:</b> ${esc(p.providencia.charAt(0).toLowerCase() + p.providencia.slice(1))}</p><p><b>Responsável:</b> ${esc(p.responsavel)}.</p></li>`).join('');

  const comp = c.comparacao;
  mostrar('blocoMudou', Boolean(comp));
  if (comp) {
    $('mudou').innerHTML = comp.aviso
      ? `<li><p>${esc(comp.aviso)}</p></li>`
      : comp.blocos.map((b) => `<li>
          <h3>${esc(b.nome)}</h3>${b.reservada ? '<span class="etiqueta">Cláusula reservada pela aprovadora</span>' : ''}
          <dl><dt>Versão aprovada (${esc(comp.versaoAprovada)})</dt><dd>${esc(b.aprovado)}</dd>
              <dt>Versão final (${esc(comp.versaoFinal)})</dt><dd>${esc(b.final)}</dd></dl></li>`).join('');
  }

  mostrar('blocoVerificacoes', completo);
  mostrar('blocoDocumentos', completo);
  mostrar('blocoNaoCobre', completo);
  if (completo) {
    desenharVerificacoes(c);
    $('documentos').innerHTML = c.documentos.map((d) => `<li class="${d.papel}">
      <b>${esc(d.id)}. ${esc(d.tipo)}</b>
      <span class="origem">${esc(d.origem)} · ${PAPEL[d.papel] || ''}</span>
      <p>${esc(d.trecho)}</p>
      <button class="link" type="button" data-doc="${esc(d.id)}">Abrir documento</button></li>`).join('');
  }
  desenharExplicacao(completo ? c.explicacao : null, perguntou);

  mostrar('resultado', true);
  $('veredito').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  tourDemo.refresh();
}

let refazer = null;
async function conferir(cenario, pergunta) {
  refazer = () => conferir(cenario, pergunta);
  if (cenario) {
    $('teste1').classList.toggle('destaque', cenario === 3);
    $('teste2').classList.toggle('destaque', cenario === 1);
    $('teste3').classList.toggle('destaque', cenario === 2);
  }
  ocupado(true);
  try {
    if (cenario) await post('/api/cenario', { cenario });
    const c = await post('/api/conferir', { pergunta: pergunta || undefined });
    ocupado(false);
    desenhar(c, Boolean(pergunta));
    if (pergunta) $('blocoPergunta').scrollIntoView({ block: 'center' });
  } catch {
    ocupado(false);
    mostrar('falha', true);
  }
  await Promise.all([carregarCabecalho(), carregarAtos()]).catch(() => {});
}

function abrirConfirmacao() {
  const c = ultima;
  const p = perfilAtual();
  $('corpoEnvio').textContent = `Versão ${c.contrato.versaoFinal} · Código de integridade ${c.contrato.hashSha256.slice(0, 12)}… · Signatários: ${c.signatarios.contratante.join(' e ')} (${c.contrato.contratante}); ${c.signatarios.contraparte.join(' e ')} (${c.contrato.contraparte}) · Forma: ${c.assinatura.plataforma.charAt(0).toLowerCase()}${c.assinatura.plataforma.slice(1)}.`;
  $('avisoEnvio').textContent = `Nenhum documento sai deste ambiente de demonstração. O ato fica no registro em nome de ${p.nome} (${p.area}).`;
  $('janelaEnvio').showModal();
}

async function confirmarEnvio() {
  $('confirmarEnvio').disabled = true;
  try {
    const r = await post('/api/enviar');
    $('janelaEnvio').close();
    if (r.enviado) return conferir(null);
    $('motivoEnvio').textContent = r.mensagem;
    $('enviar').disabled = true;
    await carregarAtos();
  } catch {
    $('janelaEnvio').close();
    $('motivoEnvio').textContent = 'Não foi possível concluir o envio. Nada foi enviado. Tente novamente.';
  } finally {
    $('confirmarEnvio').disabled = false;
  }
}

async function abrirDocumento(id) {
  let d;
  try { d = await api(`/api/documento?id=${encodeURIComponent(id)}&versao=${encodeURIComponent(ultima?.contrato?.versaoFinal || '')}`); } catch { d = { erro: 'Documento não encontrado.' }; }
  $('docTitulo').textContent = d.erro ? 'Documento' : d.titulo;
  $('docMeta').textContent = d.erro ? d.erro : [`Origem: ${d.origem}`, d.hashSha256 ? `Código de integridade (SHA-256): ${d.hashSha256}` : null, `Lido em ${d.lidoEm} (horário de Brasília)`].filter(Boolean).join(' · ');
  $('docConteudo').textContent = d.erro ? '' : d.conteudo;
  $('janelaDoc').showModal();
}

$('teste1').addEventListener('click', () => conferir(1));
$('teste2').addEventListener('click', () => conferir(2));
$('teste3').addEventListener('click', () => conferir(3));
$('conferir').addEventListener('click', () => conferir(null));
$('tentar').addEventListener('click', () => refazer && refazer());
$('enviar').addEventListener('click', abrirConfirmacao);
$('confirmarEnvio').addEventListener('click', confirmarEnvio);
$('cancelarEnvio').addEventListener('click', () => $('janelaEnvio').close());
$('fecharDoc').addEventListener('click', () => $('janelaDoc').close());
$('verMais').addEventListener('click', () => { mostrarTodos = true; desenharAtos(); });
$('documentos').addEventListener('click', (e) => { const b = e.target.closest('[data-doc]'); if (b) abrirDocumento(b.dataset.doc); });
$('formPergunta').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = $('pergunta').value.trim();
  if (texto) conferir(null, texto);
});
$('formPergunta').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pergunta]');
  if (!b) return;
  $('pergunta').value = b.dataset.pergunta;
  conferir(null, b.dataset.pergunta);
});
// trocar de perfil limpa o resultado: nada do perfil anterior fica na tela
function limpar() {
  ultima = null;
  mostrarTodos = false;
  atos = [];
  ['resultado', 'falha', 'espera', 'falhaEntrada'].forEach((id) => mostrar(id, false));
  $('cartaoContrato').innerHTML = '';
  $('atos').innerHTML = '';
}

async function entrarComo(id) {
  limpar();
  try {
    await entrar(id);
    perfilEscolhido = id;
    await Promise.all([carregarCabecalho(), carregarAtos()]);
    document.body.classList.remove('sem-perfil');
    mostrar('quemAtivo', true);
    window.scrollTo(0, 0);
    tourDemo.start(false);
  } catch {
    mostrar('falhaEntrada', true);
  }
}

$('entrada').addEventListener('click', (e) => { const b = e.target.closest('[data-perfil]'); if (b) entrarComo(b.dataset.perfil); });
$('guiaDemo').addEventListener('click', () => tourDemo.start(true));
$('trocar').addEventListener('click', () => {
  tourDemo.stop(false);
  limpar();
  perfilEscolhido = null;
  mostrar('quemAtivo', false);
  document.body.classList.add('sem-perfil');
  window.scrollTo(0, 0);
});
