// R² Solutions Group – Tech & Consulting
// Tela da demo. Toda regra fica na API; aqui só mostra.
const $ = (id) => document.getElementById(id);
const estado = { usuarioId: 'ana.souza', ultima: null };
const ROTULO_SELO = { SEGUIR: 'Pode seguir para assinatura', SOLICITAR_REVISAO: 'Solicitar revisão', SEM_ACESSO: 'Sem acesso' };
const ROTULO_EV = {
  registro_contrato: 'Registro no sistema de contratos', documento_vigente: 'Arquivo vigente no Drive', aprovacao_formal: 'Aprovação formal (e-mail)',
  politica_alcada: 'Política de alçadas', mudanca_de_versao: 'O que mudou desde a aprovação', mensagem_informal: 'Mensagem informal (Slack)',
  arquivo_mais_recente: 'Arquivo editado por último'
};
const PAPEL_EV = { sustenta: 'sustenta a decisão', conflito: 'conflito sinalizado', nao_aplicavel: 'não se aplica à versão vigente' };

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const curto = (v) => (v ? String(v).slice(0, 10) : 'não informado');
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

async function api(caminho, opcoes = {}) {
  const r = await fetch(`/api/demo/${caminho}`, { headers: { 'content-type': 'application/json', 'x-govflex-request': '1' }, ...opcoes });
  const corpo = await r.json().catch(() => ({}));
  return { status: r.status, corpo };
}

async function carregarEstado() {
  const { corpo } = await api('estado');
  $('versaoVigente').textContent = corpo.versaoVigente;
  $('statusAssinatura').textContent = corpo.statusAssinatura === 'enviado_para_assinatura' ? '(enviado para assinatura)' : '(aguardando envio)';
  if (!$('usuario').options.length) {
    $('usuario').innerHTML = corpo.usuarios.map((u) => `<option value="${u.id}">${esc(u.nome)}, ${esc(u.area)}</option>`).join('');
    $('usuario').value = estado.usuarioId;
  }
  return corpo;
}

function ocupado(sim) {
  for (const id of ['perguntar', 'teste1', 'teste2', 'enviar']) $(id).disabled = sim;
  $('espera').classList.toggle('oculto', !sim);
  if (sim) { $('resultado').classList.add('oculto'); $('comeco').classList.add('oculto'); }
}

async function perguntar(rodada = null) {
  let falhou = false;
  $('espera').classList.remove('erro');
  $('carregando').textContent = 'Consultando as fontes e conferindo a aprovação…';
  ocupado(true);
  $('retornoAcao').textContent = '';
  try {
    const { status, corpo } = await api('perguntar', {
      method: 'POST',
      body: JSON.stringify({ usuarioId: estado.usuarioId, contratoId: 'CTR-2026-0147', pergunta: $('pergunta').value, rodada })
    });
    if (status !== 200) throw new Error(corpo.erro || 'Falha na consulta');
    estado.ultima = corpo;
    $('espera').classList.add('oculto');
    mostrar(corpo);
  } catch (e) {
    $('carregando').textContent = `Não deu para consultar agora (${e.message}). Tente de novo.`;
    falhou = true;
  } finally {
    ocupado(false);
    if (falhou) $('espera').classList.add('erro');
    $('espera').classList.toggle('oculto', !falhou);
    carregarEstado();
    carregarTrilha();
  }
}

// Traços do conjunto Lucide (ISC), embutidos pra não depender de CDN.
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONE = {
  SEGUIR: svg('<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>'),
  SOLICITAR_REVISAO: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  SEM_ACESSO: svg('<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>')
};
const hashCurto = (h) => (h ? `${String(h).slice(0, 12)}…` : 'não informado');
const NOME_STATUS = { ok: 'Conferido', falhou: 'Falhou', alerta: 'Atenção' };

function linhaElo(rotulo, vigente, aprovado, bateu, classe = '') {
  return `<div class="elo-linha">
    <div class="elo-valor ${classe}"><small>${rotulo}</small>${esc(vigente)}</div>
    <span class="sinal ${bateu ? 'ok' : 'falhou'}" role="img" aria-label="${bateu ? 'igual' : 'diferente'}">${bateu ? '=' : '≠'}</span>
    <div class="elo-valor ${classe}"><small>${rotulo}</small>${esc(aprovado)}</div>
  </div>`;
}

function mostrar(r) {
  $('resultado').classList.remove('oculto');
  const rec = r.recomendacaoFinal;
  $('veredito').className = `veredito ${rec}`;
  $('selo').textContent = ROTULO_SELO[rec];
  $('icone').innerHTML = ICONE[rec] || '';
  $('resumo').textContent = r.ia?.resumo || r.camada.motivos?.[0] || '';
  $('enviar').classList.toggle('oculto', rec === 'SEM_ACESSO');

  const contrato = r.camada.contrato;
  const ap = (r.camada.aprovacoes || []).find((a) => a.aplicavel) || (r.camada.aprovacoes || [])[0];
  $('elo').classList.toggle('oculto', !contrato || !ap);
  if (contrato && ap) {
    $('eloGrade').innerHTML = `<div class="elo-linha elo-topo"><span>Vigente no sistema de contratos</span><span></span><span>Aprovado por ${esc(ap.aprovador)}</span></div>`
      + linhaElo('Contrato', contrato.id, ap.contratoCitado || 'não informado', ap.checagens.identidade)
      + linhaElo('Versão', contrato.versaoVigente, ap.versaoAprovada || 'não informada', ap.checagens.versao)
      + linhaElo('Hash do arquivo', hashCurto(contrato.hashVigente), hashCurto(ap.hashAprovado), ap.checagens.hash, 'hash');
  }
  const mud = r.camada.mudancasDesdeAprovacao || [];
  $('mudancas').innerHTML = mud.length ? `<div class="mud"><h3>O que mudou depois da aprovação</h3><ul>${mud.map((m) => `
    <li><b>${esc(m.clausula)}</b><dl><dt>Aprovada</dt><dd>${esc(m.antes)}</dd><dt>Vigente</dt><dd>${esc(m.depois)}</dd></dl></li>`).join('')}</ul></div>` : '';

  $('justificativa').innerHTML = (r.ia?.justificativa || r.camada.motivos || []).map((j) => `<li>${esc(j)}</li>`).join('');
  const divergencia = r.guardrailsIA.filter((g) => g.resultado === 'falhou').map((g) => `${g.nome}. ${g.detalhe || ''} Vale a decisão dos controles.`);
  $('alertas').innerHTML = [...divergencia, ...(r.ia?.alertas || [])].map((a) => `<div class="alerta">${esc(a)}</div>`).join('');
  $('proximoPasso').textContent = r.ia?.proximo_passo ? `Próximo passo: ${r.ia.proximo_passo}` : '';
  $('metaIA').textContent = `Resposta em ${(r.duracaoMs / 1000).toFixed(1)} s, com ${r.chamadasDeFerramenta.length} consulta(s) às fontes. Registro ${r.trilhaId} na trilha.`;

  const controles = [...r.camada.controles, ...r.guardrailsIA.map((g) => ({ ...g, detalhe: g.detalhe || 'Conferido depois da resposta da IA.' }))];
  const conta = (s) => controles.filter((c) => c.resultado === s).length;
  $('resumoControles').textContent = `${conta('ok')} conferidos, ${conta('falhou')} falharam, ${conta('alerta')} pedem atenção.`;
  const item = (c) => `<li><span class="marca-ctrl ${c.resultado}">${NOME_STATUS[c.resultado]}</span>
    <div><b>${esc(c.nome)}</b><small>${esc(c.detalhe)}</small></div></li>`;
  const pendentes = controles.filter((c) => c.resultado !== 'ok').sort((a, b) => (a.resultado === 'falhou' ? -1 : 1) - (b.resultado === 'falhou' ? -1 : 1));
  const largo = matchMedia('(min-width:760px)').matches;
  $('controles').innerHTML = pendentes.map(item).join('')
    + `<li class="recolhe"><details ${largo ? 'open' : ''}><summary>Ver os ${conta('ok')} conferidos</summary><ul>${controles.filter((c) => c.resultado === 'ok').map(item).join('')}</ul></details></li>`;

  $('evidencias').innerHTML = r.camada.evidencias.length
    ? r.camada.evidencias.map((e) => `
      <li class="${e.papel}">
        <b>${e.id}. ${esc(ROTULO_EV[e.tipo] || e.tipo)}</b>
        <p class="origem">${esc(e.origem)}, ${esc(PAPEL_EV[e.papel] || '')}</p>
        <p class="trecho">${esc(e.trecho)}</p>
        <p class="arquivo">${esc(e.chave)}${e.versaoObjeto ? `, versão ${esc(curto(e.versaoObjeto))}` : ''}</p>
        <button class="link" data-fonte="${esc(e.chave)}">Abrir fonte</button>
      </li>`).join('')
    : '<li class="vazio">Nenhum dado do contrato foi entregue à IA, porque quem consultou não tem acesso a esta carteira.</li>';
  $('veredito').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function abrirFonte(chave) {
  const { status, corpo } = await api(`fonte?chave=${encodeURIComponent(chave)}&usuarioId=${encodeURIComponent(estado.usuarioId)}`);
  $('tituloFonte').textContent = chave;
  $('metaFonte').textContent = status === 200 ? `Versão do objeto: ${corpo.versaoObjeto || 'não informado'} · gravado em ${corpo.gravadoEm || 'não informado'}` : '';
  $('conteudoFonte').textContent = status === 200 ? corpo.conteudo : corpo.erro;
  $('modalFonte').showModal();
}

const NOME_DECISAO = { AUTORIZADO: 'Autorizado', REVISAO: 'Revisão', BLOQUEADO: 'Sem acesso', SEGUIR: 'Seguir', SOLICITAR_REVISAO: 'Solicitar revisão', SEM_ACESSO: 'Sem acesso' };

async function carregarTrilha() {
  const { corpo } = await api('trilha?limite=40');
  const eventos = corpo.eventos || [];
  const consultas = eventos.filter((e) => e.tipo === 'consulta').slice(0, 6);
  $('rodadas').innerHTML = consultas.map((e) => {
    const esperado = e.rodada?.esperado;
    const bateu = esperado ? esperado.startsWith(e.recomendacaoIA || '?') : null;
    return `<li>
      <div class="cab"><b>${esc(e.rodada?.nome || 'Pergunta livre')}</b><span>${hora(e.registradoEm)}, ${esc(e.usuarioId)}</span></div>
      <dl>
        <dt>Entrada</dt><dd>${e.versaoVigente ? `Vigente ${esc(e.versaoVigente)}, aprovação da v3` : 'Consulta de fora da carteira'}</dd>
        ${esperado ? `<dt>Esperado</dt><dd>${esc(NOME_DECISAO[esperado.split(' ')[0]] || esperado)}</dd>` : ''}
        <dt>Observado</dt><dd>Controles: ${esc(NOME_DECISAO[e.decisaoCamada] || e.decisaoCamada)}. IA: ${esc(NOME_DECISAO[e.recomendacaoIA] || e.recomendacaoIA || 'sem resposta')}.
          ${bateu === null ? '' : `<span class="${bateu ? 'bateu' : 'divergiu'}">${bateu ? 'Bateu com o esperado.' : 'Diferente do esperado.'}</span>`}</dd>
      </dl>
      <details><summary>${(e.fontes || []).length} fontes consultadas</summary>${(e.fontes || []).map((f) => `${esc(f.chave)} (versão ${esc(curto(f.versaoObjeto))})`).join('<br>')}</details>
    </li>`;
  }).join('') || '<li class="vazio">Nenhuma rodada ainda. Toque em Teste 1 para começar.</li>';
  $('trilha').innerHTML = eventos.map((e) => {
    const t = `<time>${hora(e.registradoEm)}</time>`;
    if (e.tipo === 'consulta') return `<li>${t}<b>${esc(e.usuarioId)}</b> consultou ${esc(e.contratoId)}${e.versaoVigente ? ` (vigente ${esc(e.versaoVigente)})` : ''}. Controles: ${esc(NOME_DECISAO[e.decisaoCamada] || e.decisaoCamada)}. IA: ${esc(NOME_DECISAO[e.recomendacaoIA] || 'sem resposta')}.</li>`;
    if (e.tipo === 'acao') return `<li>${t}<b>${esc(e.usuarioId)}</b> tentou enviar para assinatura: ${e.permitido ? 'permitido' : `bloqueado. ${esc(e.bloqueios.join(' '))}`}</li>`;
    return `<li>${t}${esc(e.descricao)}</li>`;
  }).join('') || '<li class="vazio">Sem registros.</li>';
}

async function rodarTeste(versao, rodada) {
  // Depois do Teste 1 o destaque vai pro Teste 2, que é o próximo passo.
  $('teste1').classList.toggle('destaque', versao !== 'v3');
  $('teste2').classList.toggle('destaque', versao === 'v3');
  ocupado(true);
  await api('cenario', { method: 'POST', body: JSON.stringify({ versao }) });
  await carregarEstado();
  await perguntar(rodada);
}

$('usuario').addEventListener('change', (e) => { estado.usuarioId = e.target.value; });
$('formPergunta').addEventListener('submit', (e) => { e.preventDefault(); perguntar(); });
$('teste1').addEventListener('click', () => rodarTeste('v3', { nome: 'Teste 1', esperado: 'SEGUIR' }));
$('teste2').addEventListener('click', () => rodarTeste('v4', { nome: 'Teste 2', esperado: 'SOLICITAR_REVISAO' }));
$('enviar').addEventListener('click', async () => {
  const { corpo } = await api('acao', { method: 'POST', body: JSON.stringify({ usuarioId: estado.usuarioId, contratoId: 'CTR-2026-0147' }) });
  $('retornoAcao').textContent = corpo.permitido ? 'Enviado para assinatura e registrado na trilha.' : `Envio bloqueado. ${corpo.bloqueios.join(' ')}`;
  carregarEstado();
  carregarTrilha();
});
$('evidencias').addEventListener('click', (e) => { if (e.target.dataset.fonte) abrirFonte(e.target.dataset.fonte); });
$('fecharFonte').addEventListener('click', () => $('modalFonte').close());
$('atualizarTrilha').addEventListener('click', carregarTrilha);

carregarEstado();
carregarTrilha();
