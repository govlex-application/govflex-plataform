import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { erro, perfis } from "./auth.mjs";
import { extrair, comparar } from "./documentos.mjs";
import { hash } from "./repositorio.mjs";
import { analisar } from "./revisao-ia.mjs";
import { consultarCerebroWorkspace } from "./cerebro.mjs";
import {
  obterPlaybook,
  classificarAlteracao,
  calcularTrilhasAprovacao,
  extrairObrigacoes,
  gerarMinutaModelo,
} from "./playbooks.mjs";
import { conversarSobreContratos } from "./chat.mjs";
const now = () => new Date().toISOString();
const id = () => randomUUID();
const MARCA_NAO_APROVADA = "VERSÃO NÃO APROVADA – não use para assinatura";
const MARCA_SUPERADA = "VERSÃO SUPERADA – há versão posterior";
const texto = (value, max = 500) =>
  typeof value === "string" && value.trim() && value.length <= max
    ? value.trim()
    : (() => {
        throw erro(400, "Preencha os campos obrigatórios dentro dos limites.");
      })();
const revisor = (user) => {
  if (!["revisor", "aprovador"].includes(user.papel))
    throw erro(403, "A revisão exige perfil do Jurídico.");
};
export function acessar(state, user, contratoId) {
  const c = state.contratos.find(
    (c) =>
      c.id === contratoId &&
      c.organizacao === user.organizacao &&
      user.carteiras.includes(c.carteira),
  );
  if (!c) throw erro(404, "Contrato não encontrado na sua carteira.");
  return c;
}
function registrar(state, user, c, tipo, detalhe = {}) {
  state.eventos.push({
    id: id(),
    data: now(),
    usuarioId: user.id,
    nome: user.nome,
    organizacao: user.organizacao,
    contratoId: c.id,
    carteira: c.carteira,
    tipo,
    simulado: user.simulado,
    ...detalhe,
  });
}
const version = (c, vid) => {
  const v = c.versoes.find((v) => v.id === vid);
  if (!v) throw erro(404, "Versão não encontrada.");
  return v;
};
const policy = (c) => c.politicas.at(-1) || null;
export function aprovacaoValida(c, v) {
  const p = policy(c);
  if (!p) return false;
  return c.aprovacoes.some(
    (a) =>
      a.versaoId === v.id &&
      a.hash === v.hash &&
      a.politicaId === p?.id &&
      !a.revogadaEm,
  );
}
export function posicaoMarcaDagua(cropBox, larguraPorPonto) {
  const radianos = (35 * Math.PI) / 180;
  const cos = Math.cos(radianos);
  const sin = Math.sin(radianos);
  const larguraProjetadaPorPonto = larguraPorPonto * cos + sin;
  const alturaProjetadaPorPonto = larguraPorPonto * sin + cos;
  const size = Math.min(
    18,
    (cropBox.width * 0.9) / larguraProjetadaPorPonto,
    (cropBox.height * 0.9) / alturaProjetadaPorPonto,
  );
  const larguraTexto = larguraPorPonto * size;
  const alturaTexto = size;
  const larguraProjetada = larguraTexto * cos + alturaTexto * sin;
  const alturaProjetada = larguraTexto * sin + alturaTexto * cos;
  const centroX = cropBox.x + cropBox.width / 2;
  const centroY = cropBox.y + cropBox.height / 2;
  return {
    x: centroX - (larguraProjetada - 2 * alturaTexto * sin) / 2,
    y: centroY - alturaProjetada / 2,
    size,
  };
}
function nomeAutor(v) {
  return (
    v.autorNome ||
    perfis.find((p) => p.id === v.autor)?.nome ||
    v.autor
  );
}
function mensagemDevolucao(v) {
  return `A versão foi devolvida a ${nomeAutor(v)}. Aguarde a resposta ou uma nova versão.`;
}
function nomeComMarcaDagua(nome, sufixo = "NAO-APROVADA") {
  const ponto = nome.lastIndexOf(".");
  return ponto > 0
    ? `${nome.slice(0, ponto)}-${sufixo}${nome.slice(ponto)}`
    : `${nome}-${sufixo}`;
}
function encontrarSecaoFinal(conteudoCorpo) {
  const tags = /<(\/?)w:sectPr(?=[\s>\/])[^>]*?(\/?)>/g;
  const secoes = [];
  let profundidade = 0;
  let inicioSecao = null;
  for (const tag of conteudoCorpo.matchAll(tags)) {
    const fimTag = tag.index + tag[0].length;
    if (tag[1]) {
      if (profundidade === 0) continue;
      profundidade -= 1;
      if (profundidade === 0 && inicioSecao !== null) {
        secoes.push({ inicio: inicioSecao, fim: fimTag });
        inicioSecao = null;
      }
    } else if (tag[2]) {
      if (profundidade === 0)
        secoes.push({ inicio: tag.index, fim: fimTag });
    } else {
      if (profundidade === 0) inicioSecao = tag.index;
      profundidade += 1;
    }
  }
  const secaoFinal = secoes.at(-1);
  return secaoFinal && /^\s*$/.test(conteudoCorpo.slice(secaoFinal.fim))
    ? secaoFinal
    : null;
}
async function aplicarMarcaDagua(v, MARCA_DAGUA = MARCA_NAO_APROVADA) {
  const bytes = Buffer.from(v.base64, "base64");
  const ext = v.nome.toLowerCase().split(".").pop();
  if (ext === "md" || ext === "txt") {
    const original = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return Buffer.from(
      `${MARCA_DAGUA}\n\n${original}\n\n${MARCA_DAGUA}\n`,
      "utf8",
    );
  }
  if (ext === "docx") {
    const zip = await JSZip.loadAsync(bytes);
    const arquivo = zip.file("word/document.xml");
    if (!arquivo) throw new Error("Documento DOCX sem conteúdo.");
    let xml = await arquivo.async("string");
    const corpo = xml.match(/<w:body(?:\s[^>]*)?>/);
    if (!corpo || !xml.includes("</w:body>"))
      throw new Error("Estrutura DOCX inválida.");
    const paragrafo = `<w:p><w:r><w:rPr><w:b/><w:color w:val="C00000"/></w:rPr><w:t>${MARCA_DAGUA}</w:t></w:r></w:p>`;
    const inicioCorpo = corpo.index + corpo[0].length;
    const fimCorpo = xml.indexOf("</w:body>", inicioCorpo);
    const conteudoCorpo = xml.slice(inicioCorpo, fimCorpo);
    const secaoFinal = encontrarSecaoFinal(conteudoCorpo);
    xml = `${xml.slice(0, inicioCorpo)}${paragrafo}${xml.slice(inicioCorpo)}`;
    if (secaoFinal) {
      const posicaoSecao = inicioCorpo + secaoFinal.inicio + paragrafo.length;
      xml = `${xml.slice(0, posicaoSecao)}${paragrafo}${xml.slice(posicaoSecao)}`;
    } else {
      const fimComMarca = xml.indexOf("</w:body>", inicioCorpo);
      xml = `${xml.slice(0, fimComMarca)}${paragrafo}${xml.slice(fimComMarca)}`;
    }
    zip.file("word/document.xml", xml);
    return zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });
  }
  if (ext === "pdf") {
    const documento = await PDFDocument.load(bytes);
    const fonte = await documento.embedFont(StandardFonts.Helvetica);
    for (const pagina of documento.getPages()) {
      const posicao = posicaoMarcaDagua(
        pagina.getCropBox(),
        fonte.widthOfTextAtSize(MARCA_DAGUA, 1),
      );
      pagina.drawText(MARCA_DAGUA, {
        x: posicao.x,
        y: posicao.y,
        size: posicao.size,
        font: fonte,
        color: rgb(0.5, 0.5, 0.5),
        opacity: 0.45,
        rotate: degrees(35),
      });
    }
    return Buffer.from(await documento.save());
  }
  return null;
}
export function elegibilidade(c) {
  const v = c.versoes.at(-1);
  if (!v) return { pode: false, motivo: "Anexe uma minuta." };
  if (v.devolucao?.aberta)
    return { pode: false, motivo: mensagemDevolucao(v) };
  if (v.extracao.status !== "concluida")
    return { pode: false, motivo: "Confira a extração do documento." };
  const p = policy(c);
  const day = now().slice(0, 10);
  if (!p || p.inicio > day || p.fim < day)
    return {
      pode: false,
      motivo: "Cadastre uma orientação vigente e solicite nova aprovação.",
    };
  if (c.versoes.length > 1) {
    const comparison = c.comparacoes
      .filter((x) => x.candidataId === v.id && x.politicaId === p.id)
      .at(-1);
    if (
      !comparison ||
      comparison.alteracoes.some((a) => a.decisao !== "conferida")
    )
      return {
        pode: false,
        motivo: "Conclua a revisão das alterações da última comparação.",
      };
  }
  if (!aprovacaoValida(c, v))
    return {
      pode: false,
      motivo: "A versão atual ainda precisa de aprovação.",
    };
  if (c.encaminhamentos.some((e) => e.versaoId === v.id))
    return {
      pode: false,
      motivo: "Você já registrou o encaminhamento desta versão.",
    };
  return {
    pode: true,
    motivo:
      "O Jurídico aprovou esta versão. Confira as condições de envio antes de encaminhar.",
  };
}
function calcularAlertasSla(c, compAtual, trilhas) {
  const alertas = [];
  const p = policy(c);
  const hoje = now().slice(0, 10);
  if (p) {
    const dias = Math.ceil(
      (Date.parse(p.fim) - Date.parse(hoje)) / (24 * 3600 * 1000),
    );
    if (dias < 0)
      alertas.push({
        nivel: "alto",
        mensagem: `Orientação "${p.titulo}" vencida em ${p.fim}.`,
      });
    else if (dias <= 30)
      alertas.push({
        nivel: "medio",
        mensagem: `Orientação "${p.titulo}" vence em ${dias} dia(s) (${p.fim}).`,
      });
  }
  const atual = c.versoes.at(-1);
  if (atual?.devolucao?.aberta) {
    alertas.push({
      nivel: "medio",
      mensagem: `Versão ${atual.numero} devolvida para ${nomeAutor(atual)} aguardando resposta.`,
    });
  }
  const altosPendentes = (compAtual?.alteracoes || []).filter(
    (a) => a.enquadramento?.risco === "alto" && a.decisao !== "conferida",
  );
  if (altosPendentes.length) {
    alertas.push({
      nivel: "alto",
      mensagem: `${altosPendentes.length} alteração(ões) de risco alto aguardando conferência (${altosPendentes.map((a) => a.id).join(", ")}).`,
    });
  }
  const areasPendentes = trilhas.filter(
    (t) => t.area !== "Jurídico" && t.obrigatoria && t.status === "pendente",
  );
  if (areasPendentes.length) {
    alertas.push({
      nivel: "medio",
      mensagem: `Ciência recomendada pendente: ${areasPendentes.map((t) => t.area).join(", ")}.`,
    });
  }
  return alertas;
}
function summary(c) {
  const atual = c.versoes.at(-1);
  const compAtual = c.comparacoes
    .filter((x) => atual && x.candidataId === atual.id)
    .at(-1);
  const pb = obterPlaybook(c.carteira);
  const trilhasAprovacao = calcularTrilhasAprovacao(
    c,
    compAtual?.alteracoes || [],
  );
  return {
    ...c,
    pareceresArea: c.pareceresArea || [],
    versoes: c.versoes.map(({ base64, texto, segmentos, ...v }) => v),
    comparacoes: c.comparacoes,
    elegibilidade: elegibilidade(c),
    playbook: {
      id: pb.id,
      carteira: pb.carteira,
      titulo: pb.titulo,
      inicio: pb.inicio,
      fim: pb.fim,
      resumo: pb.resumo,
      clausulas: pb.clausulas.map(({ gatilhos, ...cl }) => cl),
    },
    trilhasAprovacao,
    obrigacoes: extrairObrigacoes(atual?.texto || ""),
    alertasSla: calcularAlertasSla(c, compAtual, trilhasAprovacao),
  };
}
export function visao(state, user) {
  return {
    revisao: state.revisao,
    contratos: state.contratos
      .filter(
        (c) =>
          c.organizacao === user.organizacao &&
          user.carteiras.includes(c.carteira),
      )
      .map(summary),
    eventos: state.eventos
      .filter((e) => {
        if (e.organizacao !== user.organizacao) return false;
        if (Array.isArray(e.carteirasEscopo) && e.carteirasEscopo.length) {
          return e.carteirasEscopo.every((c) => user.carteiras.includes(c));
        }
        return user.carteiras.includes(e.carteira);
      })
      .slice(-100)
      .reverse(),
  };
}
async function gravar(repo, state, user) {
  await repo.salvar(user.organizacao, state, state.revisao);
}
export async function operar({ repo, user, acao, body, chamarModelo }) {
  const state = await repo.ler(user.organizacao);
  if (acao === "listar") return visao(state, user);
  if (acao === "criar") {
    if (state.contratos.length >= 50)
      throw erro(400, "Limite do piloto: 50 contratos por organização.");
    const carteira = texto(body.carteira, 120);
    if (!user.carteiras.includes(carteira))
      throw erro(403, "Você não tem acesso a esta carteira.");
    const valor = Number(body.valor);
    if (!Number.isFinite(valor) || valor < 0 || valor > 1e12)
      throw erro(400, "Informe um valor válido.");
    const c = {
      id: id(),
      organizacao: user.organizacao,
      carteira,
      objeto: texto(body.objeto),
      contraparte: texto(body.contraparte, 200),
      valor,
      moeda: "BRL",
      criadoPor: user.id,
      criadoEm: now(),
      versoes: [],
      comparacoes: [],
      politicas: [],
      solicitacoes: [],
      aprovacoes: [],
      encaminhamentos: [],
    };
    state.contratos.push(c);
    registrar(state, user, c, "contrato_criado");
    await gravar(repo, state, user);
    return summary(c);
  }
  if (acao === "buscar") {
    const termo =
      typeof body.termo === "string" ? body.termo.trim().slice(0, 160) : "";
    if (termo.length < 2) return { termo, resultados: [] };
    const needle = termo.toLowerCase();
    const resultados = [];
    for (const item of state.contratos) {
      if (!user.carteiras.includes(item.carteira)) continue;
      const atual = item.versoes.at(-1);
      const corpo = atual?.texto || "";
      if (!corpo) continue;
      const idx = corpo.toLowerCase().indexOf(needle);
      if (idx < 0) continue;
      const ini = Math.max(0, idx - 30);
      const fim = Math.min(corpo.length, idx + needle.length + 50);
      const trecho = `${ini > 0 ? "..." : ""}${corpo.slice(ini, fim).replace(/\s+/g, " ").trim()}${fim < corpo.length ? "..." : ""}`;
      resultados.push({ contratoId: item.id, trecho });
    }
    return { termo, resultados };
  }
  if (acao === "chat") {
    const mensagem = texto(body.mensagem, 1000);
    if (body.historico !== undefined && !Array.isArray(body.historico))
      throw erro(400, "Histórico do chat inválido.");
    const contratoId =
      typeof body.contratoId === "string" && body.contratoId.trim()
        ? body.contratoId.trim()
        : null;
    const contratoEscopo = contratoId ? acessar(state, user, contratoId) : null;
    const resultado = await conversarSobreContratos({
      state,
      user,
      mensagem,
      historico: body.historico || [],
      contratoId: contratoEscopo?.id || null,
      outrosContratos: EXEMPLOS.map(({ id: exId, contraparte, carteira }) => ({
        id: exId,
        contraparte,
        carteira,
      })),
      chamarModelo,
    });
    const idsCitados = [
      ...new Set(resultado.contratosCitados.map((x) => x.id)),
    ];
    const carteirasCitadas = [
      ...new Set(
        idsCitados
          .map((cid) => state.contratos.find((c) => c.id === cid)?.carteira)
          .filter(Boolean),
      ),
    ];
    const carteirasEscopo = contratoEscopo
      ? [contratoEscopo.carteira]
      : [...new Set([...(user.carteiras || []), ...carteirasCitadas])];
    const detalheEvento = {
      chatId: resultado.id,
      mensagem,
      modo: resultado.modo,
      bloqueadoPorAcesso: Boolean(resultado.bloqueadoPorAcesso),
      contratosCitados: idsCitados,
      ...(contratoEscopo ? {} : { carteirasEscopo }),
    };
    let salvo = false;
    for (let tentativa = 0; tentativa < 3; tentativa += 1) {
      const atualState =
        tentativa === 0 ? state : await repo.ler(user.organizacao);
      const alvo = contratoEscopo
        ? acessar(atualState, user, contratoEscopo.id)
        : {
            id: null,
            carteira:
              carteirasCitadas.length === 1
                ? carteirasCitadas[0]
                : user.carteiras[0] || "",
          };
      registrar(atualState, user, alvo, "chat_contrato", detalheEvento);
      if (
        Buffer.byteLength(JSON.stringify(atualState)) > 40 * 1024 * 1024 ||
        atualState.eventos.length > 10000
      ) {
        throw erro(
          413,
          "Limite de armazenamento do piloto. Exporte os dados antes de ampliar o uso.",
        );
      }
      try {
        await gravar(repo, atualState, user);
        salvo = true;
        break;
      } catch (e) {
        if (e.status !== 409) throw e;
      }
    }
    if (!salvo) {
      throw erro(
        409,
        "Outra pessoa alterou os dados durante a conversa. Tente novamente.",
      );
    }
    return resultado;
  }
  const c = acessar(state, user, body.contratoId);
  if (acao === "documento") {
    const v = version(c, body.versaoId);
    const aprovada = aprovacaoValida(c, v);
    let base64 = v.base64;
    let nome = v.nome;
    let aviso;
    // aprovada, mas já existe minuta mais nova: não circula como se fosse o texto em negociação
    const superada = aprovada && c.versoes.at(-1).id !== v.id;
    if (!aprovada || superada) {
      nome = nomeComMarcaDagua(v.nome, superada ? "SUPERADA" : undefined);
      try {
        const marcada = await aplicarMarcaDagua(
          v,
          superada ? MARCA_SUPERADA : undefined,
        );
        if (!marcada) throw new Error("Formato sem suporte.");
        base64 = marcada.toString("base64");
      } catch {
        base64 = null;
        aviso =
          "Não foi possível aplicar a marca d’água neste formato. O arquivo não foi liberado para download.";
      }
    }
    return {
      nome,
      base64,
      hash: v.hash,
      segmentos: v.segmentos,
      extracao: v.extracao,
      aprovada,
      superada,
      aviso,
    };
  }
  if (acao === "consultar") {
    const perguntaRaw =
      typeof body.pergunta === "string" && body.pergunta.trim()
        ? body.pergunta.trim()
        : "Este contrato está pronto para encaminhamento?";
    if (perguntaRaw.length > 500)
      throw erro(400, "A pergunta pode ter até 500 caracteres.");
    const resultado = await consultarCerebroWorkspace({
      state,
      user,
      contratoId: c.id,
      pergunta: perguntaRaw,
      chamarModelo,
    });
    const detalheEvento = {
      consultaId: resultado.id,
      pergunta: perguntaRaw,
      decisao: resultado.decisaoCamada,
      recomendacao: resultado.recomendacaoFinal,
      modo: resultado.modo,
      evidencias: resultado.resposta.evidencias_usadas,
    };
    let salvo = false;
    for (let tentativa = 0; tentativa < 3; tentativa += 1) {
      const atualState = tentativa === 0 ? state : await repo.ler(user.organizacao);
      const contratoAtual = acessar(atualState, user, c.id);
      registrar(atualState, user, contratoAtual, "consulta_cerebro", detalheEvento);
      if (
        Buffer.byteLength(JSON.stringify(atualState)) > 40 * 1024 * 1024 ||
        atualState.eventos.length > 10000
      ) {
        throw erro(
          413,
          "Limite de armazenamento do piloto. Exporte os dados antes de ampliar o uso.",
        );
      }
      try {
        await gravar(repo, atualState, user);
        salvo = true;
        break;
      } catch (e) {
        if (e.status !== 409) throw e;
      }
    }
    if (!salvo) {
      throw erro(
        409,
        "Outra pessoa alterou os dados durante a consulta. Tente novamente.",
      );
    }
    return resultado;
  }
  // Every mutation includes the revision read by the client. No stale approvals or silent overwrites.
  if (body.revisao !== state.revisao)
    throw erro(
      409,
      "Outra pessoa alterou os dados. Atualize a página antes de continuar.",
    );
  if (acao === "anexar") {
    if (c.versoes.length >= 20)
      throw erro(400, "Limite do piloto: 20 versões por contrato.");
    const anterior = c.versoes.at(-1);
    let fechouDevolucao = false;
    if (anterior?.devolucao?.aberta) {
      anterior.devolucao.aberta = false;
      anterior.devolucao.fechadaEm = now();
      anterior.devolucao.fechadaPor = user.id;
      fechouDevolucao = true;
    }
    const doc = await extrair(body);
    if (c.versoes.some((v) => v.hash === doc.hash))
      throw erro(409, "Você já anexou este arquivo.");
    c.versoes.push({
      ...doc,
      id: id(),
      numero: c.versoes.length + 1,
      tipo: "minuta",
      autor: user.id,
      autorNome: user.nome,
      data: now(),
      anteriorId: anterior?.id || null,
    });
    c.solicitacoes.forEach((s) => {
      if (s.status === "pendente") s.status = "superada";
    });
    registrar(state, user, c, "versao_anexada", {
      versaoId: c.versoes.at(-1).id,
      hash: doc.hash,
      extracao: doc.extracao.status,
      fechouDevolucao,
    });
  } else if (acao === "politica") {
    revisor(user);
    const p = {
      id: id(),
      titulo: texto(body.titulo, 160),
      texto: texto(body.texto, 8000),
      inicio: texto(body.inicio, 10),
      fim: texto(body.fim, 10),
      autor: user.id,
      data: now(),
    };
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(p.inicio) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(p.fim) ||
      !Number.isFinite(Date.parse(p.inicio)) ||
      !Number.isFinite(Date.parse(p.fim)) ||
      p.fim < p.inicio
    )
      throw erro(400, "Confira as datas de vigência.");
    p.hash = hash(p.texto);
    c.politicas.push(p);
    c.solicitacoes.forEach((s) => {
      if (s.status === "pendente") s.status = "superada";
    });
    registrar(state, user, c, "politica_registrada", { politicaId: p.id });
  } else if (acao === "comparar") {
    revisor(user);
    const a = version(c, body.referenciaId),
      b = version(c, body.candidataId);
    if (a.id === b.id) throw erro(400, "Selecione duas versões diferentes.");
    if (a.extracao.status !== "concluida" || b.extracao.status !== "concluida")
      throw erro(
        422,
        "A extração exige revisão do original. Anexe um documento com texto legível.",
      );
    const politica = policy(c);
    const day = now().slice(0, 10);
    const aplicavel =
      politica && politica.inicio <= day && politica.fim >= day
        ? politica
        : null;
    const pb = obterPlaybook(c.carteira);
    const alteracoes = comparar(a, b).map((alt) => ({
      ...alt,
      enquadramento: classificarAlteracao(alt, c.carteira),
    }));
    const comparison = {
      id: id(),
      referenciaId: a.id,
      candidataId: b.id,
      hashReferencia: a.hash,
      hashCandidata: b.hash,
      politicaId: aplicavel?.id || null,
      data: now(),
      autor: user.id,
      alteracoes,
    };
    comparison.execucao = await analisar({
      contrato: c,
      comparacao: comparison,
      politica: aplicavel,
      playbook: pb,
      chamarModelo,
    });
    comparison.avisos = [
      ...(!aplicavel
        ? [
            "Sem orientação interna vigente. O revisor precisa definir a orientação aplicável.",
          ]
        : []),
      "Inclusões e remoções podem corresponder a trechos movidos ou reescritos. Confira o par de documentos.",
    ];
    c.comparacoes.push(comparison);
    registrar(state, user, c, "comparacao_concluida", {
      comparacaoId: comparison.id,
      execucaoId: comparison.execucao.id,
      statusIA: comparison.execucao.status,
      hashes: [a.hash, b.hash],
    });
  } else if (acao === "revisar") {
    revisor(user);
    const comparison = c.comparacoes.find((x) => x.id === body.comparacaoId);
    const candidata = c.versoes.find(
      (v) => v.id === comparison?.candidataId,
    );
    if (
      candidata?.autor === user.id &&
      ["revisor", "aprovador"].includes(user.papel)
    )
      throw erro(
        403,
        "Você editou esta versão. Outra pessoa do Jurídico precisa revisá-la.",
      );
    const change = comparison?.alteracoes.find(
      (x) => x.id === body.alteracaoId,
    );
    if (
      !change ||
      comparison.candidataId !== c.versoes.at(-1)?.id ||
      comparison.politicaId !== policy(c)?.id
    )
      throw erro(
        409,
        "Refaça a comparação com a minuta e a orientação atuais.",
      );
    if (!["conferida", "ajustar", "encaminhar"].includes(body.decisao))
      throw erro(400, "Decisão inválida.");
    const comentario =
      typeof body.comentario === "string" ? body.comentario.trim() : "";
    if (comentario.length > 2000)
      throw erro(400, "O comentário deve ter até 2000 caracteres.");
    Object.assign(change, {
      decisao: body.decisao,
      comentario,
      responsavel: texto(body.responsavel || user.nome, 200),
      revisadoPor: user.id,
      revisadoEm: now(),
    });
    if (comentario || body.decisao === "ajustar") {
      const superouSolicitacao = c.solicitacoes.some(
        (s) =>
          s.versaoId === candidata.id &&
          s.status === "pendente",
      );
      c.solicitacoes.forEach((s) => {
        if (s.versaoId === candidata.id && s.status === "pendente")
          s.status = "superada";
      });
      if (candidata.devolucao?.aberta) {
        if (!candidata.devolucao.alteracaoIds.includes(change.id))
          candidata.devolucao.alteracaoIds.push(change.id);
      } else {
        candidata.devolucao = {
          aberta: true,
          para: candidata.autor,
          por: user.id,
          em: now(),
          alteracaoIds: [change.id],
        };
      }
      registrar(state, user, c, "versao_devolvida", {
        versaoId: candidata.id,
        para: candidata.autor,
        alteracaoId: change.id,
        comentario,
        superouSolicitacao,
      });
    }
    registrar(state, user, c, "alteracao_revisada", {
      comparacaoId: comparison.id,
      alteracaoId: change.id,
      decisao: change.decisao,
      comentario,
      responsavel: change.responsavel,
    });
  } else if (acao === "solicitar") {
    revisor(user);
    const v = version(c, body.versaoId),
      p = policy(c),
      day = now().slice(0, 10);
    if (
      v.autor === user.id &&
      ["revisor", "aprovador"].includes(user.papel)
    )
      throw erro(
        403,
        "Você editou esta versão. Outra pessoa do Jurídico precisa revisá-la.",
      );
    if (v.devolucao?.aberta) throw erro(409, mensagemDevolucao(v));
    if (v.id !== c.versoes.at(-1)?.id || v.extracao.status !== "concluida")
      throw erro(
        409,
        "Solicite aprovação da última minuta com extração concluída.",
      );
    if (!p || p.inicio > day || p.fim < day)
      throw erro(409, "Cadastre uma orientação interna vigente.");
    if (c.versoes.length > 1) {
      const comparison = c.comparacoes
        .filter((x) => x.candidataId === v.id && x.politicaId === p.id)
        .at(-1);
      if (
        !comparison ||
        comparison.alteracoes.some((a) => a.decisao !== "conferida")
      )
        throw erro(
          409,
          "Conclua a comparação e confira as alterações antes de solicitar aprovação.",
        );
    }
    if (
      c.solicitacoes.some((s) => s.versaoId === v.id && s.status === "pendente")
    )
      throw erro(409, "Já existe uma solicitação para esta versão.");
    c.solicitacoes.push({
      id: id(),
      versaoId: v.id,
      hash: v.hash,
      politicaId: p.id,
      solicitanteId: user.id,
      data: now(),
      status: "pendente",
    });
    registrar(state, user, c, "aprovacao_solicitada", {
      versaoId: v.id,
      hash: v.hash,
      politicaId: p.id,
    });
  } else if (acao === "responder") {
    const v = version(c, body.versaoId);
    if (v.autor !== user.id)
      throw erro(403, "Só quem enviou esta versão pode responder à devolução.");
    if (!v.devolucao?.aberta)
      throw erro(409, "Não há devolução aberta para esta versão.");
    const resposta = texto(body.resposta, 2000);
    v.devolucao.aberta = false;
    v.devolucao.resposta = resposta;
    v.devolucao.respondidoEm = now();
    v.devolucao.respondidoPor = user.id;
    registrar(state, user, c, "devolucao_respondida", {
      versaoId: v.id,
      resposta,
    });
  } else if (acao === "aprovar") {
    if (user.papel !== "aprovador" || c.valor > user.limite)
      throw erro(403, "Seu perfil não tem alçada para este valor.");
    const s = c.solicitacoes.find((s) => s.id === body.solicitacaoId);
    const versaoSolicitada = s && c.versoes.find((v) => v.id === s.versaoId);
    if (versaoSolicitada?.devolucao?.aberta)
      throw erro(409, mensagemDevolucao(versaoSolicitada));
    if (
      !s ||
      s.status !== "pendente" ||
      s.versaoId !== c.versoes.at(-1)?.id ||
      s.politicaId !== policy(c)?.id
    )
      throw erro(
        409,
        "A solicitação não corresponde à versão e orientação atuais.",
      );
    if (s.solicitanteId === user.id)
      throw erro(403, "Outra pessoa precisa aprovar sua solicitação.");
    const p = policy(c),
      day = now().slice(0, 10);
    if (p.inicio > day || p.fim < day || s.hash !== c.versoes.at(-1).hash)
      throw erro(409, "A vigência ou o arquivo mudou. Refaça a solicitação.");
    if (!["aprovar", "recusar"].includes(body.decisao))
      throw erro(400, "Informe aprovação ou recusa.");
    if (c.versoes.length > 1) {
      const latest = c.comparacoes
        .filter(
          (x) => x.candidataId === s.versaoId && x.politicaId === s.politicaId,
        )
        .at(-1);
      if (!latest || latest.alteracoes.some((a) => a.decisao !== "conferida"))
        throw erro(
          409,
          "Conclua a revisão da última comparação antes da aprovação.",
        );
    }
    const justificativa = texto(body.justificativa, 2000);
    s.status = body.decisao === "aprovar" ? "aprovada" : "recusada";
    if (s.status === "aprovada")
      c.aprovacoes.push({
        id: id(),
        solicitacaoId: s.id,
        versaoId: s.versaoId,
        hash: s.hash,
        politicaId: s.politicaId,
        aprovador: user.id,
        data: now(),
        justificativa,
        simulado: user.simulado,
      });
    registrar(state, user, c, `solicitacao_${s.status}`, {
      solicitacaoId: s.id,
      justificativa,
      versaoId: s.versaoId,
    });
  } else if (acao === "revogar") {
    if (user.papel !== "aprovador")
      throw erro(403, "A revogação exige perfil aprovador.");
    const a = c.aprovacoes.find(
      (a) => a.id === body.aprovacaoId && !a.revogadaEm,
    );
    if (!a) throw erro(404, "Aprovação não encontrada.");
    a.revogadaEm = now();
    a.revogadaPor = user.id;
    a.motivo = texto(body.justificativa, 2000);
    registrar(state, user, c, "aprovacao_revogada", {
      aprovacaoId: a.id,
      motivo: a.motivo,
    });
  } else if (acao === "encaminhar") {
    revisor(user);
    const e = elegibilidade(c),
      p = policy(c),
      day = now().slice(0, 10);
    if (!e.pode || p.inicio > day || p.fim < day)
      throw erro(
        409,
        e.pode
          ? "A orientação interna venceu. Solicite nova revisão."
          : e.motivo,
      );
    if (body.versaoId !== c.versoes.at(-1).id)
      throw erro(409, "A versão mudou.");
    c.encaminhamentos.push({
      id: id(),
      versaoId: body.versaoId,
      hash: c.versoes.at(-1).hash,
      data: now(),
      usuarioId: user.id,
      simulado: user.simulado,
    });
    registrar(state, user, c, "encaminhamento_registrado", {
      versaoId: body.versaoId,
    });
  } else if (acao === "aplicar_playbook") {
    revisor(user);
    const pb = obterPlaybook(c.carteira);
    const p = {
      id: id(),
      playbookId: pb.id,
      titulo: pb.titulo,
      texto: pb.resumo,
      inicio: pb.inicio,
      fim: pb.fim,
      autor: user.id,
      data: now(),
    };
    p.hash = hash(p.texto);
    c.politicas.push(p);
    c.solicitacoes.forEach((s) => {
      if (s.status === "pendente") s.status = "superada";
    });
    registrar(state, user, c, "politica_registrada", {
      politicaId: p.id,
      playbookId: pb.id,
    });
  } else if (acao === "gerar_minuta") {
    if (c.versoes.length >= 20)
      throw erro(400, "Limite do piloto: 20 versões por contrato.");
    const anterior = c.versoes.at(-1);
    let fechouDevolucao = false;
    if (anterior?.devolucao?.aberta) {
      anterior.devolucao.aberta = false;
      anterior.devolucao.fechadaEm = now();
      anterior.devolucao.fechadaPor = user.id;
      fechouDevolucao = true;
    }
    const modelo = gerarMinutaModelo(c);
    const doc = await extrair({
      nome: modelo.nome,
      base64: Buffer.from(modelo.conteudo, "utf8").toString("base64"),
    });
    if (c.versoes.some((v) => v.hash === doc.hash))
      throw erro(409, "Esta minuta padrão já foi anexada ao contrato.");
    c.versoes.push({
      ...doc,
      id: id(),
      numero: c.versoes.length + 1,
      tipo: "minuta",
      origemModelo: modelo.playbookId,
      autor: user.id,
      autorNome: user.nome,
      data: now(),
      anteriorId: anterior?.id || null,
    });
    c.solicitacoes.forEach((s) => {
      if (s.status === "pendente") s.status = "superada";
    });
    registrar(state, user, c, "minuta_gerada", {
      versaoId: c.versoes.at(-1).id,
      playbookId: modelo.playbookId,
      hash: doc.hash,
      fechouDevolucao,
    });
  } else if (acao === "parecer_area") {
    exigePapel(user, "revisor", "aprovador");
    const v = c.versoes.at(-1);
    if (!v) throw erro(409, "Anexe uma minuta antes de registrar ciência de área.");
    const area = texto(body.area, 120);
    const decisao = ["ciente", "ressalva"].includes(body.decisao)
      ? body.decisao
      : (() => {
          throw erro(400, "Informe ciente ou ressalva.");
        })();
    const observacao = texto(body.observacao, 1000);
    c.pareceresArea ||= [];
    const anterior = c.pareceresArea.find(
      (x) => x.versaoId === v.id && x.area === area,
    );
    if (
      anterior &&
      anterior.decisao === "ressalva" &&
      anterior.usuarioId !== user.id &&
      user.papel !== "aprovador"
    ) {
      throw erro(
        403,
        "Somente um aprovador ou o autor da ressalva pode alterar a ressalva registrada.",
      );
    }
    c.pareceresArea = c.pareceresArea.filter(
      (x) => !(x.versaoId === v.id && x.area === area),
    );
    c.pareceresArea.push({
      id: id(),
      versaoId: v.id,
      hash: v.hash,
      area,
      decisao,
      observacao,
      usuarioId: user.id,
      nome: user.nome,
      data: now(),
      simulado: user.simulado,
    });
    registrar(state, user, c, "parecer_area_registrado", {
      versaoId: v.id,
      area,
      decisao,
      comentario: observacao,
    });
  } else throw erro(404, "Operação não encontrada.");
  // Bounded pilot aggregate. No silent truncation of audit events or previous versions.
  if (
    Buffer.byteLength(JSON.stringify(state)) > 40 * 1024 * 1024 ||
    state.eventos.length > 10000
  )
    throw erro(
      413,
      "Limite de armazenamento do piloto. Exporte os dados antes de ampliar o uso.",
    );
  await gravar(repo, state, user);
  return summary(c);
}
const EXEMPLOS = [
  {
    id: "CTR-2026-0147",
    carteira: "Fornecedores TI",
    arquivos: [3, 4].map((n) => `CTR-2026-0147_v${n}.md`),
    objeto: "Serviços de nuvem para o e-commerce",
    contraparte: "DataPonte Tecnologia (fictícia)",
    valor: 1200000,
    autorVersao: "joao.prado",
    tituloOrientacao: "Orientação de contratação de nuvem (fictícia)",
    textoOrientacao:
      "Para contratos de nuvem da carteira Fornecedores TI, revisar limite de responsabilidade, prazo de notificação de incidentes e aviso de rescisão. Mudanças nessas condições exigem nova revisão do Jurídico. Aprovações são específicas por versão e arquivo.",
    versaoAprovada: 0,
  },
  {
    id: "CTR-2026-0152",
    carteira: "Agências",
    arquivos: ["CTR-2026-0152_v1.md"],
    objeto: "Campanha de Natal 2026",
    contraparte: "Faro Criativo Comunicação (fictícia)",
    valor: 380000,
    autorVersao: "carla.mendes",
    tituloOrientacao: "Orientação para campanhas de marketing (fictícia)",
    textoOrientacao:
      "Para campanhas de marketing, confira o valor, o prazo e a aprovação das peças antes de seguir para aprovação final.",
    versaoAprovada: 0,
  },
  {
    id: "CTR-2026-0163",
    carteira: "Logística",
    arquivos: ["CTR-2026-0163_v1.md", "CTR-2026-0163_v2.md"],
    objeto: "Transporte de mercadorias para lojas do Sudeste",
    contraparte: "TransLeste Logística (fictícia)",
    valor: 640000,
    autorVersao: "joao.prado",
    tituloOrientacao: "Orientação para transporte de mercadorias (fictícia)",
    textoOrientacao:
      "Para contratos de transporte, confira o prazo de entrega, a responsabilidade por avarias e o índice de reajuste.",
    versaoAprovada: 0,
  },
];

export const CONTRATOS_EXEMPLO = EXEMPLOS.map(({ id, contraparte }) => ({
  id,
  contraparte,
}));

export async function carregarExemplo(repo, user) {
  if (!user.simulado)
    throw erro(403, "Exemplos disponíveis apenas na demonstração.");
  const state = await repo.ler(user.organizacao);
  const disponiveis = EXEMPLOS.filter((exemplo) =>
    user.carteiras.includes(exemplo.carteira),
  );
  if (!disponiveis.length)
    throw erro(403, "Seu perfil não tem uma carteira com exemplo disponível.");
  const pendentes = disponiveis.filter(
    (exemplo) =>
      !state.contratos.some(
        (c) => c.exemplo && c.carteira === exemplo.carteira,
      ),
  );
  if (!pendentes.length)
    throw erro(409, "Os exemplos das suas carteiras já estão carregados.");

  const carregados = [];
  for (const exemplo of pendentes) {
    const versions = [];
    for (const arquivo of exemplo.arquivos) {
      const bytes = await readFile(
        new URL(`../../fontes/drive/${arquivo}`, import.meta.url),
      );
      versions.push({
        ...(await extrair({
          nome: arquivo,
          base64: bytes.toString("base64"),
        })),
        id: id(),
        numero: versions.length + 1,
        tipo: "minuta",
        autor: exemplo.autorVersao,
        autorNome: nomeAutor({ autor: exemplo.autorVersao }),
        data: now(),
      });
    }
    const p = {
      id: id(),
      titulo: exemplo.tituloOrientacao,
      texto: exemplo.textoOrientacao,
      inicio: "2026-01-01",
      fim: "2027-12-31",
      autor: user.id,
      data: now(),
    };
    p.hash = hash(p.texto);
    const c = {
      id: id(),
      exemplo: true,
      organizacao: user.organizacao,
      carteira: exemplo.carteira,
      objeto: exemplo.objeto,
      contraparte: exemplo.contraparte,
      valor: exemplo.valor,
      moeda: "BRL",
      criadoPor: user.id,
      criadoEm: now(),
      versoes: versions,
      politicas: [p],
      comparacoes: [],
      solicitacoes: [],
      encaminhamentos: [],
      aprovacoes: [
        {
          id: id(),
          versaoId: versions[exemplo.versaoAprovada].id,
          hash: versions[exemplo.versaoAprovada].hash,
          politicaId: p.id,
          aprovador: "marina.castro",
          data: now(),
          justificativa: "Aprovação de referência para a demonstração.",
          simulado: true,
        },
      ],
    };
    state.contratos.push(c);
    registrar(state, user, c, "exemplo_carregado");
    carregados.push(c);
  }
  await gravar(repo, state, user);
  return summary(carregados[0]);
}
