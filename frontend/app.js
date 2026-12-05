import { createTour } from "./tour.js";

const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (v) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(v));
const money = (v) =>
  Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
let user,
  config,
  data = { contratos: [], eventos: [], revisao: 0 },
  selected,
  token = "",
  source,
  brainResults = {},
  chatMessages = [],
  chatScopeId = "",
  chatPending = false;

const tour = createTour({
  storageKey: "govflex_tour_workspace_v1",
  steps: [
    {
      id: "novo",
      selector: "#newContract",
      title: "Cadastrar contrato",
      text: "Abra o formulário para registrar um novo contrato com objeto, contraparte, carteira e valor.",
      placement: "right",
    },
    {
      id: "buscar",
      selector: "#search",
      title: "Buscar na carteira",
      text: "Digite parte do nome da contraparte ou do objeto para localizar rapidamente um contrato.",
      placement: "right",
    },
    {
      id: "filtrar",
      selector: "#filter",
      title: "Filtrar por etapa",
      text: "Mostre apenas contratos aguardando revisão, aguardando aprovação ou alterados após aprovação.",
      placement: "right",
    },
    {
      id: "lista",
      selector: "#contracts",
      title: "Lista de contratos",
      text: "Clique em um contrato da sua carteira para abrir documentos, versões, orientações e decisões.",
      placement: "right",
    },
    {
      id: "exemplos",
      selector: "#loadExample",
      title: "Carregar exemplos fictícios",
      text: "Adicione contratos de demonstração das suas carteiras para testar o fluxo sem subir arquivos reais.",
      placement: "right",
    },
    {
      id: "atualizar",
      selector: "#refresh",
      title: "Atualizar carteira",
      text: "Recarregue os contratos para ver novas minutas, revisões e aprovações registradas por outras pessoas.",
      placement: "right",
    },
    {
      id: "exportar",
      selector: "[data-export]",
      title: "Exportar revisão",
      text: "Baixe o relatório em JSON com versões, decisões de revisão e histórico completo deste contrato.",
      placement: "left",
    },
    {
      id: "documentos",
      selector: '[data-tour="documentos"] > h2',
      title: "Documentos e versões",
      text: "Abra o documento original de cada versão, confira o código SHA-256 e anexe novas minutas em PDF, DOCX, TXT ou Markdown.",
      placement: "bottom",
    },
    {
      id: "comparar",
      selector: 'form[data-action="comparar"]',
      title: "Comparar e analisar",
      text: "Escolha a versão de referência e a nova minuta para ver os trechos alterados e a análise de apoio.",
      placement: "top",
    },
    {
      id: "orientacao",
      selector: '[data-tour="orientacao"] > h2',
      title: "Orientação interna",
      text: "Consulte ou registre as regras vigentes deste contrato usadas como base na revisão.",
      placement: "bottom",
    },
    {
      id: "revisao",
      selector: '[data-tour="revisao"] h2',
      title: "Revisão das alterações",
      text: "Confira cada trecho antes e depois, registre sua decisão e indique o responsável.",
      placement: "bottom",
    },
    {
      id: "aprovacao",
      selector: '[data-tour="aprovacao"] > h2',
      title: "Aprovação da versão",
      text: "Solicite aprovação, registre a decisão de quem tem alçada e marque o encaminhamento interno após aprovar.",
      placement: "bottom",
    },
    {
      id: "historico",
      selector: '[data-tour="historico"] > h2',
      title: "Histórico do contrato",
      text: "Acompanhe a trilha de ações registradas por versão, usuário e data.",
      placement: "bottom",
    },
    {
      id: "perfil",
      selector: "#switchProfile",
      title: "Trocar perfil",
      text: "Alterne entre perfis da demonstração para testar papéis diferentes, como revisor, solicitante ou aprovador.",
      placement: "bottom",
    },
    {
      id: "chat",
      selector: "#openChat",
      title: "Chat de IA sobre contratos",
      text: "Faça perguntas sobre cláusulas, valores, alterações e pendências apenas dos contratos das suas carteiras autorizadas.",
      placement: "top",
    },
  ],
});
const current = () => data.contratos.find((c) => c.id === selected);
const roles = () => ["revisor", "aprovador"].includes(user.papel);
function aprovacaoValida(c, v) {
  const p = c.politicas.at(-1);
  return c.aprovacoes.some(
    (a) =>
      a.versaoId === v?.id &&
      a.hash === v?.hash &&
      a.politicaId === p?.id &&
      !a.revogadaEm,
  );
}
async function api(path, body) {
  const res = await fetch(`/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      "x-govflex-request": "1",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const r = await res.json();
  if (!res.ok) throw Error(r.erro || "Não foi possível concluir.");
  return r;
}
function notify(text, error = false) {
  $("feedback").textContent = text;
  $("feedback").className = `feedback${error ? " error" : ""}`;
  $("feedback").hidden = false;
}
async function busy(fn, message = "Salvando…") {
  const buttons = [...document.querySelectorAll("button")].map((b) => [
    b,
    b.disabled,
  ]);
  buttons.forEach(([b]) => (b.disabled = true));
  notify(message);
  try {
    await fn();
    notify("Pronto. Os dados estão atualizados.");
  } catch (e) {
    notify(e.message, true);
  } finally {
    buttons.forEach(([b, disabled]) => {
      b.disabled = disabled;
    });
  }
}
async function refresh() {
  data = await api("contratos");
  const q = $("search").value.trim().toLowerCase();
  if (q.length >= 2) {
    await buscarNoServidor(q);
  } else {
    searchHits = {};
    searchQuery = "";
    renderList();
  }
  renderCase();
  if (user) syncChatScope();
}
async function mutate(action, body = {}) {
  const c = await api(action, {
    contratoId: selected,
    revisao: data.revisao,
    ...body,
  });
  delete brainResults[selected];
  selected = c.id;
  await refresh();
}
function status(c) {
  if (c.encaminhamentos.some((e) => e.versaoId === c.versoes.at(-1)?.id))
    return "Encaminhamento registrado";
  if (c.versoes.at(-1)?.devolucao?.aberta) return "Versão devolvida ao autor";
  if (c.solicitacoes.some((s) => s.status === "pendente"))
    return "Aguardando aprovação";
  if (c.elegibilidade.pode) return "Versão aprovada";
  if (
    c.aprovacoes.length &&
    !c.aprovacoes.some(
      (a) => a.versaoId === c.versoes.at(-1)?.id && !a.revogadaEm,
    )
  )
    return "Alterado após aprovação";
  return c.versoes.length ? "Aguardando revisão" : "Sem minuta";
}
let searchHits = {};
let searchQuery = "";
let searchTimer = null;
async function buscarNoServidor(query) {
  if (query.length < 2) {
    searchHits = {};
    searchQuery = "";
    renderList();
    return;
  }
  try {
    const res = await api("buscar", { termo: query });
    if ($("search").value.trim().toLowerCase() !== query) return;
    searchHits = Object.fromEntries(
      (res.resultados || []).map((r) => [r.contratoId, r.trecho]),
    );
    searchQuery = query;
    renderList();
  } catch {
    // Mantém filtro local por contraparte e objeto caso a busca textual falhe.
  }
}
function onSearchInput() {
  const query = $("search").value.trim().toLowerCase();
  if (searchTimer) clearTimeout(searchTimer);
  if (query.length < 2) {
    searchHits = {};
    searchQuery = "";
    renderList();
    return;
  }
  renderList();
  searchTimer = setTimeout(() => buscarNoServidor(query), 120);
}
function renderList() {
  const query = $("search").value.trim().toLowerCase(),
    filter = $("filter").value;
  const total = data.contratos.length;
  const emRevisao = data.contratos.filter((c) =>
    ["Aguardando revisão", "Alterado após aprovação"].includes(status(c)),
  ).length;
  const emAprovacao = data.contratos.filter(
    (c) => status(c) === "Aguardando aprovação",
  ).length;
  const alertasAltos = data.contratos.reduce(
    (n, c) => n + (c.alertasSla || []).filter((a) => a.nivel === "alto").length,
    0,
  );
  $("walletMetrics").hidden = total === 0;
  $("walletMetrics").textContent =
    `${total} contrato(s) · ${emRevisao} em revisão · ${emAprovacao} aguardando aprovação${alertasAltos ? ` · ${alertasAltos} alerta(s) de risco alto` : ""}`;
  const list = data.contratos
    .filter((c) => {
      if (!query) return true;
      const meta = (c.objeto + " " + c.contraparte).toLowerCase();
      return (
        meta.includes(query) ||
        Boolean(searchQuery === query && searchHits[c.id])
      );
    })
    .filter(
      (c) =>
        filter === "todos" ||
        (filter === "aprovacao"
          ? status(c) === "Aguardando aprovação"
          : filter === "alterado"
            ? status(c) === "Alterado após aprovação"
            : status(c) === "Aguardando revisão"),
    );
  $("contracts").innerHTML =
    list
      .map((c) => {
        const hit =
          query &&
          !(c.objeto + " " + c.contraparte).toLowerCase().includes(query) &&
          searchQuery === query
            ? searchHits[c.id] || ""
            : "";
        return `<button class="contract ${selected === c.id ? "active" : ""}" data-select="${c.id}">${esc(c.contraparte)}<small>${esc(c.objeto)}</small><small>${esc(status(c))}</small>${hit ? `<small class="search-hit">Trecho: ${esc(hit)}</small>` : ""}</button>`;
      })
      .join("") || '<p class="muted">Nenhum contrato neste filtro.</p>';
  const devolvidas = data.contratos.flatMap((c) =>
    c.versoes
      .filter((v) => v.devolucao?.aberta && v.devolucao.para === user.id)
      .map((v) => ({ c, v })),
  );
  $("returnedBlock").hidden = devolvidas.length === 0;
  $("returned").innerHTML = devolvidas
    .map(
      ({ c, v }) =>
        `<button class="contract" data-select="${c.id}">${esc(c.contraparte)}<small>Versão ${v.numero}: ${esc(v.nome)}</small><small>Devolvida para sua resposta</small></button>`,
    )
    .join("");
}
const option = (v, selectedId) =>
  `<option value="${v.id}" ${selectedId === v.id ? "selected" : ""}>Versão ${v.numero}: ${esc(v.nome)}</option>`;
const labelTipo = (t) =>
  ({
    alteracao: "Texto alterado",
    inclusao: "Trecho incluído",
    remocao: "Trecho removido",
    renumeracao: "Numeração alterada",
    apresentacao: "Apresentação ou metadados",
  })[t] || t;
const labelRisco = (r) =>
  ({ alto: "Risco alto", medio: "Risco médio", baixo: "Risco baixo" })[r] || r;
const labelStatusTrilha = (s) =>
  ({
    aprovada: "Aprovada",
    ciente: "Ciência registrada",
    ressalva: "Com ressalva",
    pendente: "Pendente",
  })[s] || s;
function renderRedline(tokens) {
  if (!Array.isArray(tokens) || !tokens.length) return "";
  return `<div class="redline" aria-label="Diferença detalhada">${tokens
    .map((t) =>
      t.tipo === "removido"
        ? `<del>${esc(t.texto)}</del>`
        : t.tipo === "incluido"
          ? `<ins>${esc(t.texto)}</ins>`
          : esc(t.texto),
    )
    .join("")}</div>`;
}
function renderCase() {
  const c = current();
  if (!c) {
    $("case").innerHTML =
      '<div class="empty"><h1>Selecione um contrato</h1><p>Abra um contrato da carteira ou cadastre o primeiro.</p></div>';
    return;
  }
  const v = c.versoes.at(-1),
    p = c.politicas.at(-1),
    comp = c.comparacoes.at(-1);
  const ref =
    c.versoes.find((v) =>
      c.aprovacoes.some((a) => a.versaoId === v.id && !a.revogadaEm),
    ) || c.versoes[0];
  const pending = c.solicitacoes.filter((s) => s.status === "pendente");
  const devolucoes = c.versoes.filter((x) => x.devolucao);
  const stale =
    comp && (comp.candidataId !== v?.id || comp.politicaId !== p?.id);
  const pb = c.playbook;
  const trilhas = c.trilhasAprovacao || [];
  const obrigacoes = c.obrigacoes || [];
  const alertasSla = c.alertasSla || [];
  $("case").innerHTML = `
  <div class="row"><div><span class="badge">${esc(status(c))}</span><h1>${esc(c.contraparte)}</h1><p>${esc(c.objeto)}</p><p class="muted">${esc(c.carteira)} · ${money(c.valor)}</p></div><div class="actions"><button data-report-print class="secondary">Relatório executivo</button><button data-export class="secondary">Exportar revisão</button></div></div>
  <div class="counts"><span>${c.versoes.length} versões</span><span>${comp?.alteracoes.filter((a) => a.decisao !== "conferida").length || 0} alterações por conferir</span><span>${pending.length} aprovações pendentes</span><span>${obrigacoes.length} obrigações detectadas</span></div>
  ${alertasSla.map((a) => `<p class="warning">${esc(a.mensagem)}</p>`).join("")}
  ${renderBrain(c)}
  <section class="panel" data-tour="documentos"><h2>Documentos e versões</h2>
  <p>Compare a minuta devolvida com a versão aprovada ou com a última minuta enviada. Confira a referência antes de analisar.</p>
  ${c.versoes.map((d) => `<div class="version"><div class="row"><div><b>Versão ${d.numero}: ${esc(d.nome)}</b><small> · ${fmt(d.data)}${d.origemModelo ? ` · Modelo ${esc(d.origemModelo)}` : ""}</small></div><button class="secondary" data-source="${d.id}">Abrir documento</button></div><p class="hash">SHA-256: ${d.hash}</p>${config.perfis.some((p) => p.id === d.autor && ["revisor", "aprovador"].includes(p.papel)) && !aprovacaoValida(c, d) ? '<p class="warning">Aguardando revisão de outra pessoa</p>' : ""}${d.extracao.avisos.map((a) => `<p class="warning">${esc(a)}</p>`).join("")}</div>`).join("") || '<p class="muted">Anexe a primeira minuta ou gere a minuta padrão pelo playbook da carteira.</p>'}
  <div class="actions"><button type="button" class="secondary" data-generate-draft>Gerar minuta pelo modelo da carteira</button></div>
  <details><summary>Anexar nova minuta</summary><form data-action="anexar"><label>Documento<input name="arquivo" type="file" accept=".pdf,.docx,.txt,.md" required></label><small>PDF com texto, DOCX, TXT ou Markdown. Até 2 MB, 80 páginas e 100 mil caracteres. PDFs escaneados exigem OCR externo. Você preserva o original de cada versão.</small><button>Anexar minuta</button></form></details>
  ${roles() && c.versoes.length > 1 ? `<form data-action="comparar" class="comparison-form"><div class="grid"><label>Referência<select name="referenciaId">${c.versoes.map((d) => option(d, ref?.id)).join("")}</select></label><label>Minuta para revisão<select name="candidataId">${c.versoes.map((d) => option(d, v.id)).join("")}</select></label></div><button>Comparar e analisar</button><small>A análise usa os trechos, a orientação interna e o playbook desta carteira. Confira as conclusões antes de decidir.</small></form>` : ""}
  </section>
  <section class="panel" data-tour="orientacao"><div class="row"><h2>Orientação interna</h2>${roles() && pb ? `<button type="button" class="secondary" data-apply-playbook>Aplicar playbook da carteira (${esc(pb.id)})</button>` : ""}</div>${p ? `<h3>${esc(p.titulo)}</h3><p class="muted">${esc(p.inicio)} a ${esc(p.fim)} · ${esc(p.autor)}${p.playbookId ? ` · ${esc(p.playbookId)}` : ""}</p><blockquote>${esc(p.texto)}</blockquote>` : "<p>Cadastre a orientação que o revisor deve usar neste contrato ou aplique o playbook da carteira.</p>"}
  ${pb?.clausulas?.length ? `<details><summary>Biblioteca de cláusulas do playbook (${pb.clausulas.length})</summary>${pb.clausulas.map((cl) => `<div class="version"><div class="row"><b>${esc(cl.tema)}</b><span class="risk-tag risk-${esc(cl.riscoPadrao)}">${esc(labelRisco(cl.riscoPadrao))}</span></div><p><b>Padrão:</b> ${esc(cl.padrao)}</p><blockquote><b>Redação alternativa:</b> ${esc(cl.alternativa)}</blockquote>${cl.areaAdicional ? `<p class="muted">Área sugerida em caso de desvio: ${esc(cl.areaAdicional)}</p>` : ""}</div>`).join("")}</details>` : ""}
  ${roles() ? `<details><summary>${p ? "Registrar nova orientação" : "Cadastrar orientação"}</summary><p>Uma nova orientação exige outra comparação e aprovação. Você preserva as decisões anteriores no histórico.</p><form data-action="politica"><label>Título<input name="titulo" maxlength="160" required></label><label>Orientação e condições aplicáveis<textarea name="texto" maxlength="8000" required></textarea></label><div class="grid"><label>Válida desde<input type="date" name="inicio" required></label><label>Válida até<input type="date" name="fim" required></label></div><button>Salvar orientação</button></form></details>` : ""}</section>
  ${obrigacoes.length ? `<section class="panel" data-tour="obrigacoes"><h2>Obrigações e prazos detectados</h2><p class="muted">Extraídos automaticamente do texto da versão ${v?.numero}. Confira os prazos no documento original.</p><div class="obligations-grid">${obrigacoes.map((o) => `<div class="obligation-item"><b>${esc(o.titulo)}</b><div class="obligation-value">${esc(o.valorDetectado)}</div><small>${esc(o.trecho)}</small></div>`).join("")}</div></section>` : ""}
  ${comp ? `<section class="panel" data-tour="revisao"><div class="row"><h2>Revisão das alterações</h2><span class="badge">${comp.execucao.modo === "simulado" ? "Análise local" : comp.execucao.modo === "bedrock" ? "IA no Bedrock" : "Comparação textual"}</span></div><p>Referência: versão ${c.versoes.find((x) => x.id === comp.referenciaId)?.numero}. Minuta: versão ${c.versoes.find((x) => x.id === comp.candidataId)?.numero}.</p>${stale ? '<p class="warning">O contrato ou a orientação mudou depois desta comparação. Rode outra análise para revisar a minuta atual.</p>' : ""}${comp.avisos.map((a) => `<p class="warning">${esc(a)}</p>`).join("")}${comp.execucao.mensagem ? `<p class="warning">${esc(comp.execucao.mensagem)}</p>` : ""}${comp.alteracoes.length ? comp.alteracoes.map((a) => renderChange(a, comp, stale)).join("") : "<p>Nenhuma diferença textual nesta comparação.</p>"}<details><summary>Contexto e execução</summary><p class="citation">Execução ${comp.execucao.id} · ${esc(comp.execucao.promptVersao)} · ${esc(comp.execucao.status)}${comp.execucao.lotes > 1 ? ` · ${comp.execucao.lotes} lotes` : ""}<br>Hash do contexto: ${comp.execucao.contextoHash}</p><p>O agente recebeu trechos desta comparação, a orientação vigente e as cláusulas aplicáveis do playbook. Ele não tem ferramenta para aprovar ou alterar arquivos.</p>${comp.execucao.fontes.map((f) => `<details><summary>${esc(f.id)} · ${esc(f.local)}</summary><blockquote>${esc(f.texto)}</blockquote></details>`).join("")}</details></section>` : ""}
  <section class="panel" data-tour="aprovacao"><h2>Aprovação da versão</h2><p class="${c.elegibilidade.pode ? "success" : "warning"}">${esc(c.elegibilidade.motivo)}</p><p class="muted">O encaminhamento registra a aprovação do Jurídico. As demais condições de envio são conferidas em <a href="demo.html">Conferir envio para assinatura</a>.</p><p class="muted">A aprovação vale para o arquivo e a orientação registrados. A IA não concede aprovação.</p>
  ${trilhas.length ? `<div class="version"><h3>Trilhas de aprovação por risco e valor</h3>${trilhas.map((t) => `<div class="trilha-item"><div class="row"><b>${esc(t.area)}</b><span class="risk-tag risk-${t.status === "aprovada" || t.status === "ciente" ? "baixo" : t.status === "ressalva" ? "alto" : "medio"}">${esc(labelStatusTrilha(t.status))}</span></div><p class="muted">${esc(t.motivo)}${t.alteracaoIds?.length ? ` (${esc(t.alteracaoIds.join(", "))})` : ""}</p>${t.parecer ? `<p><b>${esc(t.parecer.nome)}</b> (${fmt(t.parecer.data)}): ${esc(t.parecer.observacao)}</p>` : ""}${roles() && v && t.area !== "Jurídico" ? `<details><summary>${t.parecer ? `Atualizar ciência de ${esc(t.area)}` : `Registrar ciência de ${esc(t.area)}`}</summary><form data-action="parecer_area"><input type="hidden" name="area" value="${esc(t.area)}"><label>Posição da área<select name="decisao"><option value="ciente">Ciente e de acordo</option><option value="ressalva">Registrar ressalva</option></select></label><label>Observação da área<textarea name="observacao" maxlength="1000" required></textarea></label><button class="secondary">Salvar ciência da área</button></form></details>` : ""}</div>`).join("")}</div>` : ""}
  ${roles() && v && v.autor !== user.id ? `<button data-request="${v.id}">Solicitar aprovação da versão ${v.numero}</button>` : ""}
  ${pending.map((s) => `<div class="version"><p>Versão ${c.versoes.find((v) => v.id === s.versaoId)?.numero} · Solicitante: ${esc(s.solicitanteId)} · ${fmt(s.data)}</p>${user.papel === "aprovador" ? `<form data-action="aprovar"><input type="hidden" name="solicitacaoId" value="${s.id}"><label>Decisão<select name="decisao"><option value="aprovar">Aprovar esta versão</option><option value="recusar">Solicitar ajuste</option></select></label><label>Justificativa<textarea name="justificativa" maxlength="2000" required></textarea></label><button>Registrar decisão</button></form>` : "<p>Aguarde a decisão de um aprovador com alçada.</p>"}</div>`).join("")}
  ${c.aprovacoes.map((a) => `<div class="version"><p>Versão ${c.versoes.find((v) => v.id === a.versaoId)?.numero} · ${esc(a.aprovador)} · ${fmt(a.data)}${a.revogadaEm ? " · Revogada" : ""}</p><p>${esc(a.justificativa)}</p>${!a.revogadaEm && user.papel === "aprovador" ? `<form data-action="revogar"><input type="hidden" name="aprovacaoId" value="${a.id}"><label>Motivo da revogação<input name="justificativa" maxlength="2000" required></label><button class="secondary">Revogar aprovação</button></form>` : ""}</div>`).join("")}
  ${roles() && v ? `<button data-send="${v.id}" ${!c.elegibilidade.pode ? "disabled" : ""}>Registrar encaminhamento</button><p class="muted">Este registro não envia o arquivo a um serviço de assinatura.</p>` : ""}</section>
  ${devolucoes.length ? `<section class="panel"><h2>Devoluções</h2>${devolucoes.map((d) => {
    const eventos = data.eventos.filter((e) => e.tipo === "versao_devolvida" && e.versaoId === d.id);
    const respostaNome = config.perfis.find((p) => p.id === d.devolucao.respondidoPor)?.nome || d.devolucao.respondidoPor;
    return `<div class="version"><h3>Versão ${d.numero} · ${d.devolucao.aberta ? "Aguardando resposta" : "Devolução encerrada"}</h3>${eventos.map((e) => `<p><b>${esc(e.nome)}:</b> ${esc(e.comentario || "Solicitou ajuste.")}</p>`).join("")}${d.devolucao.resposta ? `<p><b>Resposta de ${esc(respostaNome)}:</b> ${esc(d.devolucao.resposta)}</p>` : ""}${d.devolucao.aberta && d.autor === user.id ? `<form data-action="responder"><input type="hidden" name="versaoId" value="${d.id}"><label>Sua resposta<textarea name="resposta" maxlength="2000" required></textarea></label><button>Responder à devolução</button></form>` : ""}</div>`;
  }).join("")}</section>` : ""}
  <section class="panel" data-tour="historico"><h2>Histórico do contrato</h2>${data.eventos
    .filter((e) => e.contratoId === c.id)
    .map(
      (e) =>
        `<div class="log"><b>${esc(eventName(e.tipo))}</b> · ${fmt(e.data)}<br>${esc(e.nome)}${e.area ? ` · ${esc(e.area)}` : ""}${e.decisao ? ` · ${esc(e.decisao)}` : ""}${e.comentario ? `<p>${esc(e.comentario)}</p>` : ""}${e.justificativa ? `<p>${esc(e.justificativa)}</p>` : ""}</div>`,
    )
    .join("")}</section>`;
  tour.refresh();
}
function eventName(t) {
  return (
    {
      contrato_criado: "Contrato cadastrado",
      versao_anexada: "Minuta anexada",
      politica_registrada: "Orientação registrada",
      comparacao_concluida: "Comparação concluída",
      alteracao_revisada: "Decisão de revisão",
      aprovacao_solicitada: "Aprovação solicitada",
      solicitacao_aprovada: "Versão aprovada",
      solicitacao_recusada: "Ajuste solicitado",
      aprovacao_revogada: "Aprovação revogada",
      encaminhamento_registrado: "Encaminhamento registrado",
      consulta_cerebro: "Consulta ao contexto",
      chat_contrato: "Pergunta no chat de IA",
      exemplo_carregado: "Exemplo fictício carregado",
      versao_devolvida: "Versão devolvida para ajuste",
      devolucao_respondida: "Resposta à devolução registrada",
      minuta_gerada: "Minuta gerada pelo modelo da carteira",
      parecer_area_registrado: "Ciência de área registrada",
    }[t] || t
  );
}
function decisionLabel(decisao) {
  return (
    {
      AUTORIZADO: "Pronto para encaminhamento",
      REVISAO: "Exige revisão",
      CONCLUIDO: "Encaminhamento já registrado",
      BLOQUEADO: "Sem acesso",
    }[decisao] || decisao
  );
}
function renderBrain(c) {
  const res = brainResults[c.id];
  const modeLabel = !res
    ? ""
    : res.modo === "simulado"
      ? "IA simulada"
      : res.modo === "bedrock"
        ? "IA no Bedrock"
        : "Regras da camada";
  const okControls = res
    ? res.camada.controles.filter((x) => x.resultado === "ok").length
    : 0;
  return `<section class="panel" id="brainPanel"><div class="row"><h2>Consulta ao contexto do contrato</h2>${res ? `<span class="badge">${esc(modeLabel)}</span>` : ""}</div>
  <p>Consulte a situação deste contrato cruzando versões anexadas, orientação interna, revisões e aprovações registradas.</p>
  <div class="actions brain-prompts"><button type="button" class="secondary" data-prompt="Este contrato está pronto para encaminhamento?">Pronto para encaminhar?</button><button type="button" class="secondary" data-prompt="O que mudou desde a última aprovação?">O que mudou desde a aprovação?</button><button type="button" class="secondary" data-prompt="Qual pendência falta resolver?">Qual pendência falta?</button></div>
  <form data-brain="1" class="inline-form"><label>Pergunta<input name="pergunta" maxlength="500" placeholder="Ex.: A versão atual está aprovada para encaminhamento?" value="${esc(res?.pergunta || "")}"></label><button>Consultar contexto</button></form>
  ${
    res
      ? `<div class="brain-result">
      <div class="${res.decisaoCamada === "AUTORIZADO" || res.decisaoCamada === "CONCLUIDO" ? "success" : "warning"}"><b>${esc(decisionLabel(res.decisaoCamada))}</b><p>${esc(res.resposta.resumo)}</p></div>
      ${res.resposta.justificativa?.length ? `<ul class="brain-list">${res.resposta.justificativa.map((j) => `<li>${esc(j)}</li>`).join("")}</ul>` : ""}
      <p><b>Próximo passo:</b> ${esc(res.resposta.proximo_passo)}</p>
      ${res.resposta.alertas?.length ? `<div class="warning"><b>Conflitos e lacunas</b><ul class="brain-list">${res.resposta.alertas.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : ""}
      <div class="brain-evidences"><h3>Evidências consultadas</h3>${res.camada.evidencias.map((e) => `<div class="evidence-item"><div class="row"><div><b>${esc(e.id)} · ${esc(e.titulo)}</b><small> · ${esc(e.origem)}</small></div>${e.versaoId ? `<button type="button" class="secondary" data-source="${e.versaoId}">Ver original</button>` : ""}</div><p class="citation">${esc(e.trecho)}</p></div>`).join("")}</div>
      <details><summary>Controles COGFRA (${okControls}/${res.camada.controles.length} atendidos)</summary>${res.camada.controles.map((x) => `<div class="control-item"><span class="badge control-${esc(x.resultado)}">${esc(x.letra)} · ${esc(x.id)} · ${esc(x.resultado)}</span><b>${esc(x.nome)}</b><p>${esc(x.detalhe)}</p></div>`).join("")}</details>
      <details><summary>Verificação da IA e execução</summary><p class="citation">Consulta ${esc(res.id)} · ${esc(res.promptVersao)} · Modelo: ${esc(res.modelo)}<br>Hash do contexto: ${esc(res.contextoHash)}</p>${res.guardrails.map((g) => `<div class="control-item"><span class="badge control-${esc(g.resultado)}">${esc(g.id)} · ${esc(g.resultado)}</span><b>${esc(g.nome)}</b><p>${esc(g.detalhe || "")}</p></div>`).join("")}</details>
      </div>`
      : ""
  }</section>`;
}
function renderChange(a, comp, stale) {
  const finding = comp.execucao.achados?.find((f) => f.alteracaoId === a.id);
  const candidata = current().versoes.find((v) => v.id === comp.candidataId);
  const enq = a.enquadramento;
  const podeRevisar = roles() && !stale && candidata?.autor !== user.id;
  return `<article class="diff"><header><b>${a.id} · ${esc(labelTipo(a.tipo))}</b>${a.decisao ? ` <span class="badge">${esc(a.decisao)}</span>` : ""}${enq?.risco ? `<span class="risk-tag risk-${esc(enq.risco)}">${esc(labelRisco(enq.risco))}${enq.tema ? ` · ${esc(enq.tema)}` : ""}</span>` : ""}</header>${a.redline?.length ? renderRedline(a.redline) : ""}<div class="grid"><div class="before"><b>Referência</b><small> · ${esc(a.antes?.local || "Sem trecho")}</small><pre>${esc(a.antes?.texto || "Trecho ausente na referência.")}</pre></div><div class="after"><b>Minuta para revisão</b><small> · ${esc(a.depois?.local || "Sem trecho")}</small><pre>${esc(a.depois?.texto || "Trecho ausente na nova minuta.")}</pre></div></div>${enq?.clausulaId ? `<div class="playbook-note"><p><b>Playbook (${esc(enq.clausulaId)}):</b> ${esc(enq.padrao)}${enq.areaAdicional ? ` · Área sugerida: ${esc(enq.areaAdicional)}` : ""}</p>${enq.alternativa ? `<blockquote><b>Redação alternativa pré-aprovada:</b> ${esc(enq.alternativa)}</blockquote>${podeRevisar ? `<button type="button" class="secondary" data-use-fallback="${esc(enq.alternativa)}">Usar redação alternativa</button>` : ""}` : ""}</div>` : ""}${finding ? `<div class="analysis"><h3>Análise para conferência</h3><p>${esc(finding.explicacao)}</p><p>${esc(finding.proposta)}</p>${finding.citacoes.map((c) => `<details><summary>Ver trecho: ${esc(c.fonteId)}</summary><blockquote>${esc(c.trecho)}</blockquote></details>`).join("")}</div>` : ""}<div class="review">${a.comentario ? `<p>${esc(a.revisadoPor)}: ${esc(a.comentario)}<br>Responsável: ${esc(a.responsavel)}</p>` : ""}${podeRevisar ? `<form data-action="revisar"><input type="hidden" name="comparacaoId" value="${comp.id}"><input type="hidden" name="alteracaoId" value="${a.id}"><div class="grid"><label>Decisão<select name="decisao"><option value="conferida">Conferi o trecho</option><option value="ajustar">Solicitar ajuste</option><option value="encaminhar">Encaminhar para análise</option></select></label><label>Responsável<input name="responsavel" value="${esc(a.responsavel || user.nome)}" maxlength="200" required></label></div><label>Justificativa ou instrução<textarea name="comentario" maxlength="2000">${esc(a.comentario)}</textarea></label><button>Registrar revisão</button></form>` : ""}</div></article>`;
}
function download(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportReport() {
  const c = current();
  const versaoAtual = c.versoes.at(-1);
  const politicaAtual = c.politicas.at(-1);
  const versaoAtualAprovada = Boolean(versaoAtual && politicaAtual) && c.aprovacoes.some(
    (a) =>
      a.versaoId === versaoAtual?.id &&
      a.hash === versaoAtual?.hash &&
      a.politicaId === politicaAtual?.id &&
      !a.revogadaEm,
  );
  const report = {
    contrato: c,
    eventos: data.eventos.filter((e) => e.contratoId === c.id),
    exportadoEm: new Date().toISOString(),
    versaoAtualAprovada,
    ...(!versaoAtualAprovada
      ? { aviso: "VERSÃO NÃO APROVADA – não use para assinatura" }
      : {}),
    observacao:
      "Análise assistida. Consulte as decisões humanas e os documentos originais.",
  };
  download(
    `revisao-${c.id}${versaoAtualAprovada ? "" : "-NAO-APROVADA"}.json`,
    JSON.stringify(report, null, 2),
    "application/json",
  );
}
function exportExecutiveReport() {
  const c = current();
  const versaoAtual = c.versoes.at(-1);
  const politicaAtual = c.politicas.at(-1);
  const comp = c.comparacoes.at(-1);
  const compAtual = Boolean(
    comp &&
      versaoAtual &&
      comp.candidataId === versaoAtual.id &&
      comp.politicaId === politicaAtual?.id,
  );
  const refNum = comp
    ? c.versoes.find((x) => x.id === comp.referenciaId)?.numero
    : null;
  const candNum = comp
    ? c.versoes.find((x) => x.id === comp.candidataId)?.numero
    : null;
  const aprovada = Boolean(versaoAtual && politicaAtual) && aprovacaoValida(c, versaoAtual);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório executivo - ${esc(c.contraparte)}</title>
  <style>
    body{font-family:system-ui,sans-serif;color:#0f172a;max-width:960px;margin:24px auto;padding:0 20px;line-height:1.5}
    h1,h2{color:#0f253d} .banner{padding:10px 14px;border-left:4px solid #b45309;background:#fff8e9;margin:14px 0;font-weight:700}
    .ok{border-left-color:#166534;background:#eef9f4}
    table{width:100%;border-collapse:collapse;margin:14px 0} th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;vertical-align:top;font-size:13px}
    del{background:#fecdd3;color:#881337;text-decoration:line-through} ins{background:#bbf7d0;color:#14532d;text-decoration:none;font-weight:600}
    .hash{font-family:monospace;font-size:11px;word-break:break-all;color:#475569}
    @media print{body{margin:0;max-width:none}}
  </style></head><body>
  <h1>Relatório executivo de revisão contratual</h1>
  <p><b>Contraparte:</b> ${esc(c.contraparte)} · <b>Objeto:</b> ${esc(c.objeto)} · <b>Carteira:</b> ${esc(c.carteira)} · <b>Valor:</b> ${money(c.valor)}</p>
  <p><b>Situação:</b> ${esc(status(c))} · <b>Gerado em:</b> ${fmt(new Date().toISOString())}</p>
  <div class="banner ${aprovada ? "ok" : ""}">${aprovada ? "VERSÃO APROVADA PELO JURÍDICO" : "VERSÃO NÃO APROVADA - não use para assinatura"}</div>
  ${versaoAtual ? `<p><b>Versão atual:</b> v${versaoAtual.numero} (${esc(versaoAtual.nome)})<br><span class="hash">SHA-256: ${esc(versaoAtual.hash)}</span></p>` : ""}
  <h2>Trilhas de aprovação</h2>
  <table><thead><tr><th>Área</th><th>Situação</th><th>Motivo</th></tr></thead><tbody>
  ${(c.trilhasAprovacao || []).map((t) => `<tr><td>${esc(t.area)}</td><td>${esc(labelStatusTrilha(t.status))}</td><td>${esc(t.motivo)}</td></tr>`).join("")}
  </tbody></table>
  ${(c.obrigacoes || []).length ? `<h2>Obrigações e prazos detectados</h2><table><thead><tr><th>Item</th><th>Prazo ou índice</th><th>Trecho</th></tr></thead><tbody>${c.obrigacoes.map((o) => `<tr><td>${esc(o.titulo)}</td><td>${esc(o.valorDetectado)}</td><td>${esc(o.trecho)}</td></tr>`).join("")}</tbody></table>` : ""}
  ${
    compAtual
      ? `<h2>Alterações comparadas (v${refNum} → v${candNum})</h2><table><thead><tr><th>ID / Risco</th><th>Antes / Depois (redline)</th><th>Decisão humana</th></tr></thead><tbody>${comp.alteracoes.map((a) => `<tr><td><b>${esc(a.id)}</b><br>${esc(labelTipo(a.tipo))}${a.enquadramento?.risco ? `<br>${esc(labelRisco(a.enquadramento.risco))}` : ""}</td><td>${a.redline?.length ? a.redline.map((t) => (t.tipo === "removido" ? `<del>${esc(t.texto)}</del>` : t.tipo === "incluido" ? `<ins>${esc(t.texto)}</ins>` : esc(t.texto))).join("") : `${esc(a.antes?.texto || "Ausente")} -> ${esc(a.depois?.texto || "Ausente")}`}</td><td>${esc(a.decisao || "Pendente")}${a.comentario ? `<br>${esc(a.comentario)}` : ""}</td></tr>`).join("")}</tbody></table>`
      : comp
        ? `<h2>Alterações comparadas</h2><div class="banner">Comparação pendente para a versão atual${versaoAtual ? ` (v${versaoAtual.numero})` : ""}. A última comparação registrada refere-se às versões v${refNum} e v${candNum}${comp.politicaId !== politicaAtual?.id ? " com orientação anterior" : ""} e não foi incluída neste relatório.</div>`
        : ""
  }
  <p><small>GovLex · Documento de apoio à revisão. Não substitui conferência jurídica nem envio a serviço de assinatura.</small></p>
  </body></html>`;
  download(
    `relatorio-executivo-${c.id}${aprovada ? "" : "-NAO-APROVADA"}.html`,
    html,
    "text/html;charset=utf-8",
  );
}
async function openSource(vid) {
  source = await api(`documento?contratoId=${selected}&versaoId=${vid}`);
  $("sourceTitle").textContent = source.nome;
  $("sourceMeta").textContent = `SHA-256: ${source.hash}`;
  $("sourceWarning").textContent =
    source.aviso ||
    (source.superada
      ? "Esta versão foi aprovada, mas já existe uma versão posterior."
      : "Esta versão ainda não foi aprovada.");
  $("sourceWarning").hidden =
    source.aprovada && !source.superada && !source.aviso;
  $("downloadSource").textContent = source.superada
    ? "Baixar com marca d'água (versão superada)"
    : source.aprovada
      ? "Baixar original"
      : "Baixar com marca d'água (não aprovada)";
  $("downloadSource").disabled = !source.base64;
  $("sourceText").innerHTML = source.segmentos
    .map((s) => `<h3>${esc(s.local)}</h3><pre>${esc(s.texto)}</pre>`)
    .join("");
  $("sourceDialog").showModal();
}
$("downloadSource").onclick = () =>
  source?.base64 &&
  download(
    source.nome,
    Uint8Array.from(atob(source.base64), (c) => c.charCodeAt(0)),
    "application/octet-stream",
  );
function selecionarContrato(e) {
  const b = e.target.closest("[data-select]");
  if (b) {
    selected = b.dataset.select;
    renderList();
    renderCase();
  }
}
$("contracts").onclick = selecionarContrato;
$("returned").onclick = selecionarContrato;
$("search").oninput = onSearchInput;
$("filter").onchange = renderList;
$("refresh").onclick = () => busy(refresh, "Atualizando carteira…");
$("newContract").onclick = () => $("createDialog").showModal();
$("loadExample").onclick = () =>
  busy(async () => {
    const c = await api("exemplo", {});
    selected = c.id;
    await refresh();
  }, "Carregando documentos fictícios…");
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-close]");
  if (b) $(b.dataset.close).close();
});
$("createForm").onsubmit = (e) => {
  e.preventDefault();
  busy(async () => {
    const c = await api("criar", Object.fromEntries(new FormData(e.target)));
    selected = c.id;
    $("createDialog").close();
    e.target.reset();
    await refresh();
  });
};
$("case").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.source)
    busy(() => openSource(b.dataset.source), "Abrindo documento…");
  if (b.dataset.prompt) {
    const input = $("brainPanel")?.querySelector('input[name="pergunta"]');
    if (input) input.value = b.dataset.prompt;
    busy(async () => {
      brainResults[selected] = await api("consultar", {
        contratoId: selected,
        pergunta: b.dataset.prompt,
      });
      await refresh();
    }, "Consultando o contexto do contrato…");
  }
  if (b.hasAttribute("data-export")) exportReport();
  if (b.hasAttribute("data-report-print")) exportExecutiveReport();
  if (b.hasAttribute("data-generate-draft"))
    busy(() => mutate("gerar_minuta", {}), "Gerando minuta padrão da carteira…");
  if (b.hasAttribute("data-apply-playbook"))
    busy(
      () => mutate("aplicar_playbook", {}),
      "Aplicando playbook da carteira…",
    );
  if (b.dataset.useFallback) {
    const form = b.closest("article.diff")?.querySelector('form[data-action="revisar"]');
    const area = form?.querySelector('textarea[name="comentario"]');
    const sel = form?.querySelector('select[name="decisao"]');
    if (area) {
      area.value = `Sugestão de redação alternativa (playbook): ${b.dataset.useFallback}`;
      area.focus();
    }
    if (sel) sel.value = "ajustar";
    notify("Redação alternativa inserida na instrução de revisão.");
  }
  if (b.dataset.request)
    busy(() => mutate("solicitar", { versaoId: b.dataset.request }));
  if (b.dataset.send)
    busy(() => mutate("encaminhar", { versaoId: b.dataset.send }));
};
$("case").onsubmit = (e) => {
  const f = e.target;
  if (f.dataset.brain) {
    e.preventDefault();
    const pergunta =
      new FormData(f).get("pergunta")?.toString().trim() ||
      "Este contrato está pronto para encaminhamento?";
    busy(async () => {
      brainResults[selected] = await api("consultar", {
        contratoId: selected,
        pergunta,
      });
      await refresh();
    }, "Consultando o contexto do contrato…");
    return;
  }
  if (!f.dataset.action) return;
  e.preventDefault();
  busy(
    async () => {
      const body = Object.fromEntries(new FormData(f));
      if (f.dataset.action === "anexar") {
        const file = body.arquivo;
        if (!file || file.size > 2 * 1024 * 1024)
          throw Error("Selecione um arquivo de até 2 MB.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        let raw = "";
        for (let i = 0; i < bytes.length; i += 8192)
          raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
        delete body.arquivo;
        body.nome = file.name;
        body.base64 = btoa(raw);
      }
      await mutate(f.dataset.action, body);
    },
    f.dataset.action === "comparar"
      ? "Comparando os documentos e consultando a IA…"
      : "Salvando…",
  );
};
function chatModeLabel(modo) {
  return (
    {
      simulado: "IA simulada",
      bedrock: "IA no Bedrock",
      regras: "Regras de acesso",
    }[modo] || ""
  );
}
function syncChatScope() {
  if (!user) return;
  if (chatScopeId && !data.contratos.some((c) => c.id === chatScopeId)) {
    chatScopeId = "";
  }
  $("chatScope").innerHTML = [
    '<option value="">Todos os contratos das suas carteiras</option>',
    ...data.contratos.map(
      (c) =>
        `<option value="${c.id}" ${chatScopeId === c.id ? "selected" : ""}>${esc(c.contraparte)} (${esc(c.carteira)})</option>`,
    ),
  ].join("");
  $("chatScope").value = chatScopeId;
  $("chatAccessNote").textContent =
    `Acesso restrito às suas carteiras: ${user.carteiras.join(", ")}.`;
  $("chatModeBadge").textContent = config?.iaSimulada
    ? "IA simulada"
    : "IA no Bedrock";
}
function renderChat() {
  const container = $("chatMessages");
  const prompts = [
    "Quais contratos estão disponíveis na minha carteira?",
    "Quais pendências faltam para aprovar?",
    "O que diz a cláusula de prazo e pagamento?",
  ];
  if (!chatMessages.length && !chatPending) {
    container.innerHTML = `<div class="chat-empty"><p>Faça perguntas sobre cláusulas, valores, versões, orientações internas ou pendências. A IA responde apenas sobre contratos das suas carteiras autorizadas.</p><div class="chat-suggestions">${prompts.map((p) => `<button type="button" class="secondary" data-chat-prompt="${esc(p)}">${esc(p)}</button>`).join("")}</div></div>`;
  } else {
    container.innerHTML =
      chatMessages
        .map((m) => {
          const isUser = m.papel === "usuario";
          const cls = isUser
            ? "chat-msg chat-user"
            : `chat-msg${m.bloqueadoPorAcesso ? " chat-blocked" : ""}`;
          const sources =
            !isUser && m.contratosCitados?.length
              ? `<div class="chat-sources">${m.contratosCitados
                  .map(
                    (c) =>
                      `<button type="button" class="link" data-chat-select="${c.id}">Abrir ${esc(c.contraparte)}</button>${c.versaoId ? ` <button type="button" class="link" data-chat-source="${c.id}:${c.versaoId}">Ver v${c.versaoNumero}</button>` : ""}`,
                  )
                  .join("")}</div>`
              : "";
          return `<article class="${cls}"><div class="chat-msg-head"><b>${isUser ? "Você" : "Assistente"}</b>${!isUser && m.modo ? `<span>${esc(chatModeLabel(m.modo))}</span>` : ""}</div><div class="chat-msg-body">${esc(m.texto)}</div>${sources}</article>`;
        })
        .join("") +
      (chatPending
        ? '<div class="chat-loading">Consultando contratos autorizados…</div>'
        : "");
  }
  $("chatInput").disabled = chatPending;
  $("chatSend").disabled = chatPending;
  container.scrollTop = container.scrollHeight;
}
function openChat() {
  if (!chatMessages.length && selected) {
    chatScopeId = selected;
  }
  syncChatScope();
  $("openChat").hidden = true;
  $("openChat").setAttribute("aria-expanded", "true");
  $("chatDrawer").hidden = false;
  renderChat();
  $("chatInput").focus();
}
function closeChat(returnFocus = true) {
  $("chatDrawer").hidden = true;
  const openBtn = $("openChat");
  if (openBtn) {
    openBtn.setAttribute("aria-expanded", "false");
    openBtn.hidden = $("workspace").hidden;
    if (returnFocus && !openBtn.hidden) openBtn.focus();
  }
}
function resetChat() {
  closeChat(false);
  $("openChat").hidden = true;
  chatMessages = [];
  chatScopeId = "";
  chatPending = false;
  $("chatMessages").innerHTML = "";
  $("chatInput").value = "";
}
async function sendChatMessage(raw) {
  const texto = String(raw || "").trim();
  if (!texto || chatPending) return;
  const historico = chatMessages
    .slice(-10)
    .map(({ papel, texto: t }) => ({ papel, texto: t }));
  chatMessages.push({ papel: "usuario", texto });
  chatPending = true;
  $("chatInput").value = "";
  renderChat();
  try {
    const res = await api("chat", {
      mensagem: texto,
      historico,
      ...(chatScopeId ? { contratoId: chatScopeId } : {}),
    });
    chatMessages.push({
      papel: "assistente",
      texto: res.resposta,
      modo: res.modo,
      bloqueadoPorAcesso: Boolean(res.bloqueadoPorAcesso),
      contratosCitados: res.contratosCitados || [],
    });
    try {
      await refresh();
    } catch {
      // Mantém a resposta no chat mesmo se a atualização em segundo plano falhar
    }
  } catch (e) {
    chatMessages.push({
      papel: "assistente",
      texto: e.message || "Não foi possível responder agora. Tente novamente.",
      modo: "regras",
      bloqueadoPorAcesso: true,
      contratosCitados: [],
    });
  } finally {
    chatPending = false;
    renderChat();
    $("chatInput").focus();
  }
}
$("closeChat").onclick = () => closeChat(true);
$("clearChat").onclick = () => {
  chatMessages = [];
  renderChat();
  $("chatInput").focus();
};
$("chatScope").onchange = (e) => {
  chatScopeId = e.target.value;
};
$("chatForm").onsubmit = (e) => {
  e.preventDefault();
  sendChatMessage($("chatInput").value);
};
$("chatInput").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendChatMessage($("chatInput").value);
  }
};
$("chatMessages").onclick = (e) => {
  const promptBtn = e.target.closest("[data-chat-prompt]");
  if (promptBtn) {
    sendChatMessage(promptBtn.dataset.chatPrompt);
    return;
  }
  const selectBtn = e.target.closest("[data-chat-select]");
  if (selectBtn) {
    selected = selectBtn.dataset.chatSelect;
    renderList();
    renderCase();
    return;
  }
  const sourceBtn = e.target.closest("[data-chat-source]");
  if (sourceBtn) {
    const [cid, vid] = sourceBtn.dataset.chatSource.split(":");
    selected = cid;
    renderList();
    renderCase();
    busy(() => openSource(vid), "Abrindo documento…");
  }
};
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !$("chatDrawer").hidden &&
    !document.querySelector("dialog[open]")
  ) {
    closeChat(true);
  }
});
async function enter() {
  user = await api("eu");
  $("login").hidden = true;
  $("workspace").hidden = false;
  $("identity").innerHTML =
    `<span>${esc(user.nome)} · ${esc(user.papel)}</span><button id="startTour" type="button" class="secondary">Guia da página</button>${config.demo ? '<button id="switchProfile" type="button" class="secondary">Trocar perfil</button>' : ""}`;
  $("openChat").hidden = false;
  $("openChat").setAttribute("aria-expanded", "false");
  $("openChat").onclick = openChat;
  $("startTour").onclick = () => tour.start(true);
  if (config.demo)
    $("switchProfile").onclick = () => {
      tour.stop(false);
      resetChat();
      searchHits = {};
      searchQuery = "";
      $("search").value = "";
      selected = null;
      source = null;
      brainResults = {};
      data = { contratos: [], eventos: [], revisao: 0 };
      $("sourceText").textContent = "";
      $("sourceMeta").textContent = "";
      renderCase();
      $("workspace").hidden = true;
      $("login").hidden = false;
    };
  $("wallet").innerHTML = user.carteiras
    .map((c) => `<option>${esc(c)}</option>`)
    .join("");
  $("loadExample").hidden = !config.demo;
  $("legacy").hidden = !config.demo;
  await refresh();
  tour.start(false);
}
$("sessionForm").onsubmit = (e) => {
  e.preventDefault();
  busy(async () => {
    await api("sessao", { perfil: $("profile").value });
    await enter();
  }, "Entrando na demonstração…");
};
$("corporateForm").onsubmit = (e) => {
  e.preventDefault();
  token = $("accessToken").value;
  $("accessToken").value = "";
  busy(enter, "Validando acesso…");
};
async function boot() {
  try {
    config = await api("config");
    $("notice").hidden = false;
    $("notice").textContent = config.demo
      ? `Demonstração com dados fictícios. ${config.iaSimulada ? "Análise executada em modo local." : "Análise executada no Amazon Bedrock."}`
      : "Piloto corporativo. Use documentos autorizados para esta organização.";
    $("sessionForm").hidden = !config.demo;
    $("corporateForm").hidden = config.demo;
    $("loginText").textContent = config.demo
      ? "Escolha quem fará a revisão. O perfil define a carteira e as ações disponíveis."
      : "Entre com a identidade da sua organização.";
    $("profile").innerHTML = config.perfis
      .map(
        (p) =>
          `<option value="${p.id}">${esc(p.nome)} · ${esc(p.papel)}</option>`,
      )
      .join("");
    try {
      await enter();
    } catch {
      $("login").hidden = false;
    }
  } catch (e) {
    notify(e.message, true);
  }
}
boot();
