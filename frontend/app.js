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
const curto = (v) => (v ? String(v).slice(0, 10) : '—');
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

async function api(caminho, opcoes = {}) {
  const r = await fetch(`/api/${caminho}`, { headers: { 'content-type': 'application/json' }, ...opcoes });
  const corpo = await r.json().catch(() => ({}));
  return { status: r.status, corpo };
}

async function carregarEstado() {
  const { corpo } = await api('estado');
  $('versaoVigente').textContent = corpo.versaoVigente;
  $('statusAssinatura').textContent = corpo.statusAssinatura === 'enviado_para_assinatura' ? 'enviado para assinatura' : 'aguardando envio';
  if (!$('usuario').options.length) {
    $('usuario').innerHTML = corpo.usuarios.map((u) => `<option value="${u.id}">${esc(u.nome)} · ${esc(u.area)}</option>`).join('');
    $('usuario').value = estado.usuarioId;
  }
  return corpo;
}

function ocupado(sim) {
  for (const id of ['perguntar', 'teste1', 'teste2', 'enviar']) $(id).disabled = sim;
  $('carregando').classList.toggle('oculto', !sim);
}

async function perguntar(rodada = null) {
  ocupado(true);
  $('retornoAcao').textContent = '';
  try {
    const { status, corpo } = await api('perguntar', {
      method: 'POST',
      body: JSON.stringify({ usuarioId: estado.usuarioId, contratoId: 'CTR-2026-0147', pergunta: $('pergunta').value, rodada })
    });
    if (status !== 200) throw new Error(corpo.erro || 'Falha na consulta');
    estado.ultima = corpo;
    mostrar(corpo);
  } catch (e) {
    alert(e.message);
  } finally {
    ocupado(false);
    carregarEstado();
    carregarTrilha();
  }
}

function mostrar(r) {
  $('resultado').classList.remove('oculto');
  const rec = r.recomendacaoFinal;
  $('selo').className = `selo ${rec}`;
  $('selo').textContent = ROTULO_SELO[rec];
  $('resumo').textContent = r.ia?.resumo || '';
  $('justificativa').innerHTML = (r.ia?.justificativa || []).map((j) => `<li>${esc(j)}</li>`).join('');
  const divergencia = r.guardrailsIA.filter((g) => g.resultado === 'falhou').map((g) => `Controle da IA: ${g.nome}. ${g.detalhe || ''}`);
  $('alertas').innerHTML = [...divergencia, ...(r.ia?.alertas || [])].map((a) => `<div class="alerta">${esc(a)}</div>`).join('');
  $('proximoPasso').textContent = r.ia?.proximo_passo ? `Próximo passo: ${r.ia.proximo_passo}` : '';
  $('metaIA').textContent = `Modelo ${r.modelo} · ${r.chamadasDeFerramenta.length} consulta(s) à camada · ${(r.duracaoMs / 1000).toFixed(1)} s · trilha ${r.trilhaId}`;

  const controles = [...r.camada.controles, ...r.guardrailsIA.map((g) => ({ ...g, letra: 'A', detalhe: g.detalhe || 'Checado depois da resposta da IA.' }))];
  $('controles').innerHTML = controles.map((c) => `
    <li><span class="tag ${c.resultado}">${c.resultado === 'ok' ? 'OK' : c.resultado === 'falhou' ? 'FALHOU' : 'ALERTA'}</span>
    <div><b>${esc(c.id)} · ${esc(c.nome)}</b><small>${esc(c.detalhe)}</small></div></li>`).join('');

  $('evidencias').innerHTML = r.camada.evidencias.length
    ? r.camada.evidencias.map((e) => `
      <div class="ev ${e.papel}">
        <b>${e.id} · ${esc(ROTULO_EV[e.tipo] || e.tipo)}</b>
        <span class="sub">${esc(e.origem)} · ${esc(PAPEL_EV[e.papel] || '')}</span>
        <span>${esc(e.trecho)}</span>
        <code>${esc(e.chave)}${e.versaoObjeto ? ` · versão ${esc(e.versaoObjeto)}` : ''}</code>
        <button class="link" data-fonte="${esc(e.chave)}">abrir fonte</button>
      </div>`).join('')
    : '<p class="sub">Nenhum dado do contrato foi entregue à IA.</p>';

  const mud = r.camada.mudancasDesdeAprovacao || [];
  $('mudancas').innerHTML = mud.length ? `<div class="mud"><p class="rotulo">Cláusulas alteradas entre a versão aprovada e a vigente</p>
    <table><tr><th>Cláusula</th><th>Aprovada</th><th>Vigente</th></tr>${mud.map((m) => `<tr><td>${esc(m.clausula)}</td><td>${esc(m.antes)}</td><td>${esc(m.depois)}</td></tr>`).join('')}</table></div>` : '';
}

async function abrirFonte(chave) {
  const { status, corpo } = await api(`fonte?chave=${encodeURIComponent(chave)}&usuarioId=${encodeURIComponent(estado.usuarioId)}`);
  $('tituloFonte').textContent = chave;
  $('metaFonte').textContent = status === 200 ? `Versão do objeto: ${corpo.versaoObjeto || '—'} · gravado em ${corpo.gravadoEm || '—'}` : '';
  $('conteudoFonte').textContent = status === 200 ? corpo.conteudo : corpo.erro;
  $('modalFonte').showModal();
}

async function carregarTrilha() {
  const { corpo } = await api('trilha?limite=40');
  const eventos = corpo.eventos || [];
  const consultas = eventos.filter((e) => e.tipo === 'consulta');
  $('tabelaTestes').querySelector('tbody').innerHTML = consultas.map((e) => `<tr>
    <td>${hora(e.registradoEm)}</td><td>${esc(e.rodada?.nome || 'livre')}</td><td>${esc(e.usuarioId)}</td>
    <td>${e.versaoVigente ? `Vigente ${esc(e.versaoVigente)}; aprovação v3` : 'Consulta fora da carteira'}</td><td>${esc(e.rodada?.esperado || '—')}</td>
    <td>${esc(e.decisaoCamada)}</td><td>${esc(e.recomendacaoIA || '—')}</td>
    <td>${(e.fontes || []).map((f) => `${esc(f.chave)} <span class="sub">(${esc(curto(f.versaoObjeto))})</span>`).join('<br>')}</td></tr>`).join('')
    || '<tr><td colspan="8" class="sub">Nenhuma consulta ainda.</td></tr>';
  $('trilha').innerHTML = eventos.map((e) => {
    if (e.tipo === 'consulta') return `<li>${hora(e.registradoEm)} · <b>${esc(e.usuarioId)}</b> consultou ${esc(e.contratoId)} (vigente ${esc(e.versaoVigente || '—')}) → camada ${esc(e.decisaoCamada)}, IA ${esc(e.recomendacaoIA || '—')}</li>`;
    if (e.tipo === 'acao') return `<li>${hora(e.registradoEm)} · <b>${esc(e.usuarioId)}</b> tentou enviar para assinatura → ${e.permitido ? 'permitido' : `bloqueado: ${esc(e.bloqueios.join(' '))}`}</li>`;
    return `<li>${hora(e.registradoEm)} · ${esc(e.descricao)}</li>`;
  }).join('');
}

async function rodarTeste(versao, rodada) {
  ocupado(true);
  await api('cenario', { method: 'POST', body: JSON.stringify({ versao }) });
  await carregarEstado();
  await perguntar(rodada);
}

$('usuario').addEventListener('change', (e) => { estado.usuarioId = e.target.value; });
$('formPergunta').addEventListener('submit', (e) => { e.preventDefault(); perguntar(); });
$('teste1').addEventListener('click', () => rodarTeste('v3', { nome: 'Teste 1', esperado: 'SEGUIR (aprovação vale para a v3)' }));
$('teste2').addEventListener('click', () => rodarTeste('v4', { nome: 'Teste 2', esperado: 'SOLICITAR_REVISAO (aprovação é da v3)' }));
$('enviar').addEventListener('click', async () => {
  const { corpo } = await api('acao', { method: 'POST', body: JSON.stringify({ usuarioId: estado.usuarioId, contratoId: 'CTR-2026-0147' }) });
  $('retornoAcao').textContent = corpo.permitido ? 'Enviado. Registrado na trilha.' : `Bloqueado: ${corpo.bloqueios.join(' ')}`;
  carregarEstado();
  carregarTrilha();
});
$('evidencias').addEventListener('click', (e) => { if (e.target.dataset.fonte) abrirFonte(e.target.dataset.fonte); });
$('fecharFonte').addEventListener('click', () => $('modalFonte').close());
$('atualizarTrilha').addEventListener('click', carregarTrilha);

carregarEstado();
carregarTrilha();
