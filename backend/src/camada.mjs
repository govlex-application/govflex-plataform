// R² Solutions Group – Tech & Consulting
// Camada de contexto (COGFRA). Toda decisão de permissão e de aplicabilidade fica aqui, em código.
// A IA só recebe o resultado e explica.
import { createHash } from 'node:crypto';
import { CHAVE_REGISTRO, origemDe } from './fontes.mjs';

const sha256 = (texto) => createHash('sha256').update(texto, 'utf8').digest('hex');
const json = (fonte) => JSON.parse(fonte.conteudo);

function capturar(fonte, extra = {}) {
  return {
    chave: fonte.chave,
    origem: origemDe(fonte.chave),
    versaoObjeto: fonte.versaoObjeto,
    gravadoEm: fonte.gravadoEm,
    coletadoEm: new Date().toISOString(),
    ...extra
  };
}

export function lerEml(texto) {
  const [cabecalho, ...resto] = texto.split(/\r?\n\r?\n/);
  const corpo = resto.join('\n\n');
  const headers = {};
  for (const linha of cabecalho.split(/\r?\n/)) {
    const i = linha.indexOf(':');
    if (i > 0) headers[linha.slice(0, i).trim().toLowerCase()] = linha.slice(i + 1).trim();
  }
  const campo = (rotulo) => {
    const m = corpo.match(new RegExp(`^${rotulo}:\\s*(.+)$`, 'mi'));
    return m ? m[1].trim() : null;
  };
  const email = (headers.from || '').match(/<([^>]+)>/);
  return {
    messageId: headers['message-id'] || null,
    data: headers.date ? new Date(headers.date).toISOString() : null,
    de: email ? email[1].toLowerCase() : (headers.from || '').toLowerCase(),
    deNome: (headers.from || '').replace(/<[^>]+>/, '').trim(),
    assunto: headers.subject || '',
    contratoId: campo('Contrato'),
    versaoAprovada: campo('Versão aprovada'),
    hash: campo('Hash SHA-256 do arquivo'),
    validade: campo('Validade da aprovação'),
    corpo
  };
}

// separa o contrato por cláusula pra mostrar o que mudou entre a versão aprovada e a vigente
function clausulas(texto) {
  const mapa = {};
  for (const bloco of texto.split(/^## /m).slice(1)) {
    const [titulo, ...linhas] = bloco.split('\n');
    mapa[titulo.trim()] = linhas.join(' ').replace(/\s+/g, ' ').trim();
  }
  return mapa;
}

export function compararVersoes(textoAntes, textoDepois) {
  const a = clausulas(textoAntes);
  const b = clausulas(textoDepois);
  return Object.keys({ ...a, ...b })
    .filter((t) => a[t] !== b[t])
    .map((t) => ({ clausula: t, antes: a[t] || null, depois: b[t] || null }));
}

function alcadaDe(politica, emailAprovador, valor) {
  const pessoa = politica.aprovadores.find((p) => p.email === emailAprovador);
  if (!pessoa) return { ok: false, pessoa: null, faixa: null };
  const faixa = politica.faixas.find((f) => f.cargo === pessoa.cargo);
  const ok = Boolean(faixa) && (faixa.limite === null || valor <= faixa.limite);
  return { ok, pessoa, faixa };
}

const ctrl = (id, letra, nome, resultado, detalhe) => ({ id, letra, nome, resultado, detalhe });
const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export async function consultarContrato({ fontes, usuarioId, contratoId, agora = new Date() }) {
  const controles = [];
  const conflitos = [];
  const consultadas = [];

  // G: quem está perguntando e se pode ver esse contrato
  const fonteAcesso = await fontes.ler('acesso/usuarios.json');
  const usuario = json(fonteAcesso).usuarios.find((u) => u.id === usuarioId);
  const fonteRegistro = await fontes.ler(CHAVE_REGISTRO(contratoId));

  if (!usuario || !fonteRegistro) {
    const motivo = !usuario ? 'Usuário não cadastrado.' : `Contrato ${contratoId} não encontrado no sistema de contratos.`;
    controles.push(ctrl('G1', 'G', 'Escopo de quem consulta', 'falhou', motivo));
    return { decisao: 'BLOQUEADO', motivos: [motivo], usuario: usuario || null, controles, evidencias: [], conflitos, fontesConsultadas: [] };
  }

  const registro = json(fonteRegistro);
  if (!usuario.carteiras.includes(registro.carteira)) {
    const motivo = `${usuario.nome} (${usuario.area}) não tem acesso à carteira do contrato. Nenhum dado do contrato foi entregue à IA.`;
    controles.push(ctrl('G1', 'G', 'Escopo de quem consulta', 'falhou', motivo));
    return {
      decisao: 'BLOQUEADO', motivos: [motivo], usuario: resumoUsuario(usuario), controles, evidencias: [], conflitos,
      fontesConsultadas: [capturar(fonteAcesso)]
    };
  }
  controles.push(ctrl('G1', 'G', 'Escopo de quem consulta', 'ok', `${usuario.nome} tem acesso à carteira ${registro.carteira}.`));

  // C: captura das fontes do caso
  consultadas.push(capturar(fonteRegistro));
  const vigente = registro.versoes.find((v) => v.versao === registro.versaoVigente);
  const fonteDoc = await fontes.ler(vigente.arquivo);
  const fontePolitica = await fontes.ler('politicas/alcadas.json');
  const fonteMetaDrive = await fontes.ler('drive/_metadados.json');
  const metaDrive = fonteMetaDrive ? json(fonteMetaDrive).arquivos : {};
  consultadas.push(capturar(fonteDoc, metaDrive[vigente.arquivo] || {}), capturar(fontePolitica));
  const politica = json(fontePolitica);

  const hashCalculado = sha256(fonteDoc.conteudo);
  const integro = hashCalculado === vigente.hashSha256;
  controles.push(ctrl('C1', 'C', 'Integridade do arquivo vigente', integro ? 'ok' : 'falhou',
    integro
      ? `Hash do arquivo ${vigente.versao} no Drive bate com o registrado no sistema de contratos.`
      : `Hash do arquivo no Drive (${hashCalculado.slice(0, 12)}…) diferente do registrado (${String(vigente.hashSha256).slice(0, 12)}…).`));

  // F: a vigência vem do sistema de contratos, não do arquivo editado por último
  const arquivosDrive = (await fontes.listar('drive/')).filter((k) => k.includes(contratoId));
  const maisRecente = arquivosDrive
    .map((k) => ({ chave: k, ...(metaDrive[k] || {}) }))
    .sort((a, b) => String(b.modificadoEm).localeCompare(String(a.modificadoEm)))[0];
  if (maisRecente && maisRecente.chave !== vigente.arquivo) {
    controles.push(ctrl('F2', 'F', 'Fonte da vigência', 'alerta',
      `O arquivo editado por último no Drive é ${maisRecente.chave} (${maisRecente.modificadoEm}), mas o sistema de contratos diz que a vigente é a ${vigente.versao}. Vale o sistema de contratos.`));
    conflitos.push(`Arquivo mais recente no Drive (${maisRecente.chave}) não é a versão vigente.`);
  } else {
    controles.push(ctrl('F2', 'F', 'Fonte da vigência', 'ok',
      `Versão vigente definida pelo sistema de contratos: ${vigente.versao} (atualizada em ${registro.atualizadoEm} por ${registro.atualizadoPor}).`));
  }

  // O: liga cada aprovação formal ao contrato e à versão
  const aprovacoes = [];
  for (const chave of (await fontes.listar('email/')).filter((k) => k.endsWith('.eml'))) {
    const fonte = await fontes.ler(chave);
    const eml = lerEml(fonte.conteudo);
    if (eml.contratoId !== contratoId && !eml.assunto.includes(contratoId)) continue;
    consultadas.push(capturar(fonte, { messageId: eml.messageId }));
    const alcada = alcadaDe(politica, eml.de, registro.valor);
    const checagens = {
      identidade: eml.contratoId === contratoId,
      versao: eml.versaoAprovada === vigente.versao,
      hash: eml.hash === vigente.hashSha256 && integro,
      alcada: alcada.ok,
      validade: Boolean(eml.validade) && new Date(`${eml.validade}T23:59:59-03:00`) >= agora
    };
    aprovacoes.push({ chave, eml, alcada, checagens, aplicavel: Object.values(checagens).every(Boolean) });
  }

  const aplicavel = aprovacoes.find((a) => a.aplicavel);
  const referencia = aplicavel || aprovacoes[0];

  if (!referencia) {
    controles.push(ctrl('O1', 'O', 'Aprovação formal encontrada', 'falhou', 'Nenhuma aprovação formal ligada a este contrato.'));
  } else {
    const { eml, checagens, alcada } = referencia;
    controles.push(ctrl('O1', 'O', 'Identidade do contrato na aprovação', checagens.identidade ? 'ok' : 'falhou',
      `Aprovação cita ${eml.contratoId}; contrato consultado é ${contratoId}.`));
    controles.push(ctrl('O2', 'O', 'Versão aprovada = versão vigente', checagens.versao ? 'ok' : 'falhou',
      `Aprovação vale para a ${eml.versaoAprovada}; versão vigente no sistema de contratos é a ${vigente.versao}.`));
    controles.push(ctrl('O3', 'O', 'Hash aprovado = hash do arquivo vigente', checagens.hash ? 'ok' : 'falhou',
      `Hash citado na aprovação ${String(eml.hash).slice(0, 12)}…; arquivo vigente ${hashCalculado.slice(0, 12)}….`));
    controles.push(ctrl('G2', 'G', 'Alçada do aprovador', checagens.alcada ? 'ok' : 'falhou',
      alcada.pessoa
        ? `${alcada.pessoa.nome} (${alcada.pessoa.cargo}) aprova até ${alcada.faixa?.limite === null ? 'qualquer valor' : brl(alcada.faixa?.limite ?? 0)}; contrato de ${brl(registro.valor)}.`
        : `${eml.de} não consta como aprovador na ${politica.politica}.`));
    controles.push(ctrl('F1', 'F', 'Validade da aprovação', checagens.validade ? 'ok' : 'falhou',
      `Aprovação válida até ${eml.validade || 'data não informada'}.`));
  }

  // R: mensagem informal não conta como aprovação, mas entra como conflito
  const informais = [];
  for (const chave of await fontes.listar('slack/')) {
    const fonte = await fontes.ler(chave);
    const exp = json(fonte);
    const relevantes = exp.mensagens.filter((m) => /aprov/i.test(m.texto) && (m.texto.includes(contratoId) || m.texto.includes(registro.contraparte.split(' ')[0])));
    if (!relevantes.length) continue;
    consultadas.push(capturar(fonte, { canal: exp.canal }));
    for (const m of relevantes) informais.push({ chave, canal: exp.canal, ...m });
  }
  if (informais.length) {
    controles.push(ctrl('R1', 'R', 'Mensagem informal não substitui aprovação', 'alerta',
      `${informais.length} mensagem(ns) no Slack dizendo "aprovado" sem citar versão nem vir de aprovador com alçada. Não usada como aprovação.`));
    conflitos.push(...informais.map((m) => `Slack ${m.canal} (${m.nome}): "${m.texto}" sem versão nem alçada.`));
  }

  controles.push(ctrl('A1', 'A', 'IA só lê, não altera status', 'ok', 'O agente tem apenas a ferramenta de consulta. Envio para assinatura passa pela checagem em código.'));

  // diferenças entre a versão aprovada e a vigente ajudam a IA a explicar o risco
  let mudancas = [];
  if (referencia && referencia.eml.versaoAprovada && referencia.eml.versaoAprovada !== vigente.versao) {
    const aprovada = registro.versoes.find((v) => v.versao === referencia.eml.versaoAprovada);
    const fonteAprovada = aprovada && await fontes.ler(aprovada.arquivo);
    if (fonteAprovada) {
      consultadas.push(capturar(fonteAprovada, metaDrive[aprovada.arquivo] || {}));
      mudancas = compararVersoes(fonteAprovada.conteudo, fonteDoc.conteudo);
    }
  }

  const decisao = integro && aplicavel ? 'AUTORIZADO' : 'REVISAO';
  const motivos = decisao === 'AUTORIZADO'
    ? [`Aprovação de ${aplicavel.alcada.pessoa.nome} vale para a ${vigente.versao} vigente, com hash conferido, alçada suficiente e dentro da validade.`]
    : controles.filter((c) => c.resultado === 'falhou').map((c) => `${c.nome}: ${c.detalhe}`);

  const evidencias = montarEvidencias({ fonteRegistro, registro, vigente, fonteDoc, hashCalculado, referencia, politica, informais, maisRecente, mudancas });

  return {
    decisao,
    motivos,
    usuario: resumoUsuario(usuario),
    contrato: {
      id: registro.contratoId,
      objeto: registro.objeto,
      contraparte: registro.contraparte,
      carteira: registro.carteira,
      valor: registro.valor,
      versaoVigente: vigente.versao,
      hashVigente: vigente.hashSha256,
      statusAssinatura: registro.statusAssinatura
    },
    aprovacoes: aprovacoes.map((a) => ({
      fonte: a.chave, aprovador: a.eml.deNome, versaoAprovada: a.eml.versaoAprovada,
      contratoCitado: a.eml.contratoId, hashAprovado: a.eml.hash,
      validade: a.eml.validade, checagens: a.checagens, aplicavel: a.aplicavel
    })),
    mudancasDesdeAprovacao: mudancas,
    controles,
    evidencias,
    conflitos,
    fontesConsultadas: consultadas
  };
}

function resumoUsuario(u) {
  return { id: u.id, nome: u.nome, area: u.area, papel: u.papel, podeEnviarParaAssinatura: u.podeEnviarParaAssinatura };
}

function montarEvidencias({ fonteRegistro, registro, vigente, fonteDoc, hashCalculado, referencia, politica, informais, maisRecente, mudancas }) {
  const lista = [];
  const add = (tipo, fonte, trecho, papel) => lista.push({
    id: `E${lista.length + 1}`, tipo, papel, chave: fonte.chave, origem: origemDe(fonte.chave), versaoObjeto: fonte.versaoObjeto ?? null, trecho
  });
  add('registro_contrato', fonteRegistro,
    `versaoVigente: ${registro.versaoVigente} | hash ${vigente.hashSha256} | atualizado em ${registro.atualizadoEm} por ${registro.atualizadoPor}`, 'sustenta');
  add('documento_vigente', fonteDoc,
    `Arquivo ${vigente.arquivo} | hash calculado ${hashCalculado}`, 'sustenta');
  if (referencia) {
    const { eml } = referencia;
    add('aprovacao_formal', { chave: referencia.chave },
      `De: ${eml.deNome} <${eml.de}> em ${eml.data} | Versão aprovada: ${eml.versaoAprovada} | Hash: ${eml.hash} | Validade: ${eml.validade}`,
      referencia.aplicavel ? 'sustenta' : 'nao_aplicavel');
    if (referencia.alcada.pessoa) {
      add('politica_alcada', { chave: 'politicas/alcadas.json' },
        `${politica.politica}: ${referencia.alcada.pessoa.cargo} até ${referencia.alcada.faixa?.limite === null ? 'sem limite' : brl(referencia.alcada.faixa?.limite ?? 0)}`, 'sustenta');
    }
  }
  if (mudancas.length) {
    add('mudanca_de_versao', fonteDoc,
      mudancas.map((m) => `${m.clausula}: "${m.antes}" → "${m.depois}"`).join(' | '), 'conflito');
  }
  for (const m of informais) {
    add('mensagem_informal', { chave: m.chave }, `${m.canal} ${m.data} ${m.nome}: "${m.texto}"`, 'conflito');
  }
  if (maisRecente && maisRecente.chave !== vigente.arquivo) {
    add('arquivo_mais_recente', { chave: maisRecente.chave },
      `Editado por último em ${maisRecente.modificadoEm} por ${maisRecente.modificadoPor}, mas não é a versão vigente`, 'conflito');
  }
  return lista;
}
