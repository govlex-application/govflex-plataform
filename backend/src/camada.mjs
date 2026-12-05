// R² Solutions Group – Tech & Consulting
// Regra de conferência: decide se o contrato pode ser enviado para assinatura.
// Todo texto de veredito, pendência e providência sai daqui. A IA só explica depois.
import { createHash } from 'node:crypto';
import { CHAVE_REGISTRO, origemDe } from './fontes.mjs';

export const SELOS = {
  SEM_ACESSO: 'Consulta não permitida',
  NAO_LOCALIZADO: 'Contrato não localizado',
  RETIDO: 'Não enviar: o arquivo não confere com o cadastro',
  JA_ENVIADO: 'Já enviado para assinatura',
  PENDENTE: 'Não enviar: há pendência',
  LIBERADO: 'Liberado para envio à assinatura'
};

const sha256 = (texto) => createHash('sha256').update(texto, 'utf8').digest('hex');
const json = (obj) => (obj ? JSON.parse(obj.conteudo) : null);
const numeroVersao = (v) => Number(String(v).replace(/\D/g, '')) || 0;
const lista = (itens) => (itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`);

export const reais = (n) => `R$ ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const partesData = (iso) => Object.fromEntries(
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(iso)).map((p) => [p.type, p.value])
);
export const dataBR = (iso) => {
  // data pura (2026-12-15) não passa por fuso
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.split('-').reverse().join('/');
  const p = partesData(iso);
  return `${p.day}/${p.month}/${p.year}`;
};
export const dataHoraBR = (iso) => {
  const p = partesData(iso);
  return `${p.day}/${p.month}/${p.year} às ${p.hour}h${p.minute}`;
};
export const codigoCurto = (hash) => `${String(hash).slice(0, 12)}…`;
const fimDoDia = (data) => new Date(`${data}T23:59:59-03:00`);
const pessoa = (p) => `${p.nome} (${p.area})`;

function blocos(texto) {
  const partes = texto.split(/^## /m);
  const preambulo = partes[0].split('\n').filter((l) => l.trim() && !l.startsWith('# ')).join('\n').trim();
  const mapa = new Map([['Partes e valor', preambulo]]);
  for (const parte of partes.slice(1)) {
    const [titulo, ...resto] = parte.split('\n');
    mapa.set(titulo.trim(), resto.join('\n').trim());
  }
  return mapa;
}

function comparar(textoAprovado, textoFinal, reservadas) {
  const a = blocos(textoAprovado);
  const b = blocos(textoFinal);
  const alterados = [];
  for (const nome of new Set([...a.keys(), ...b.keys()])) {
    if ((a.get(nome) || '') === (b.get(nome) || '')) continue;
    const numero = (nome.match(/^Cláusula (\d+)/) || [])[1] || null;
    alterados.push({
      nome, numero,
      aprovado: a.get(nome) || '(não existia)',
      final: b.get(nome) || '(removido)',
      reservada: numero ? reservadas.includes(numero) : false
    });
  }
  return alterados;
}

function campoDaMinuta(texto, rotulo) {
  const m = texto.match(new RegExp(`^${rotulo}:\\s*(.+)$`, 'm'));
  return m ? m[1].trim() : null;
}

function conferirPoderes(poderes, nomes, valor, agora) {
  if (!poderes) return { ok: false, regra: null };
  const regra = poderes.regras.find((r) => r.ate === null || valor <= r.ate);
  const validos = nomes.every((nome) => {
    const rep = poderes.representantes.find((r) => r.nome === nome);
    return rep && (!rep.mandatoAte || fimDoDia(rep.mandatoAte) >= agora);
  });
  const ok = Boolean(regra) && validos && nomes.length >= regra.quantidade && !regra.exigeConselho;
  const mandatos = nomes.map((n) => poderes.representantes.find((r) => r.nome === n)?.mandatoAte).filter(Boolean);
  return { ok, regra, mandatos };
}

export async function conferirContrato({ fontes, usuarioId, contratoId, agora = new Date() }) {
  const lidas = [];
  const ler = async (chave) => {
    const obj = await fontes.ler(chave);
    if (obj) lidas.push({ chave, origem: origemDe(chave), versaoObjeto: obj.versaoObjeto });
    return obj;
  };
  const conferidoEm = agora.toISOString();

  const acesso = json(await ler('acesso/usuarios.json'));
  const usuario = acesso?.usuarios.find((u) => u.id === usuarioId) || null;
  const quem = usuario ? { id: usuario.id, nome: usuario.nome, area: usuario.area, podeEnviar: Boolean(usuario.podeEnviarParaAssinatura) } : null;
  const politica = json(await ler('politicas/POL-JUR-007.json'));
  const semAcesso = (nome) => ({
    veredito: 'SEM_ACESSO', selo: SELOS.SEM_ACESSO, conferidoEm, usuario: quem, contratoId,
    resumo: `${nome} não tem acesso à carteira deste contrato. Nenhuma informação do contrato foi exibida nem entregue à IA.`,
    providencia: `Se precisar consultar este contrato, peça acesso ao ${politica?.pedidosDeAcesso || 'Jurídico'}.`,
    pendencias: [], verificacoes: [], documentos: [], comparacao: null, fontesConsultadas: lidas
  });
  if (!usuario) return semAcesso('Este perfil');

  const cadastroObj = await ler(CHAVE_REGISTRO(contratoId));
  const cadastro = json(cadastroObj);
  if (!cadastro) {
    return {
      veredito: 'NAO_LOCALIZADO', selo: SELOS.NAO_LOCALIZADO, conferidoEm, usuario: quem, contratoId,
      resumo: `Não há contrato ${contratoId} no cadastro.`, providencia: 'Confira o número do contrato.',
      pendencias: [], verificacoes: [], documentos: [], comparacao: null, fontesConsultadas: lidas
    };
  }
  if (!usuario.carteiras.includes(cadastro.carteira)) return semAcesso(pessoa(usuario));

  const valor = cadastro.valor;
  const final = cadastro.versoes.find((v) => v.versao === cadastro.versaoFinal);
  const vf = cadastro.versaoFinal;
  const verificacoes = [];
  const pendencias = [];
  const documentos = [];
  const doc = (d) => { const id = `D${documentos.length + 1}`; documentos.push({ id, origem: origemDe(d.chave), ...d }); return id; };
  const verificar = (grupo, id, nome, estado, detalhe) => verificacoes.push({ grupo, id, nome, estado, detalhe });
  const pendencia = (codigo, texto, providencia, responsavel) => pendencias.push({ codigo, texto, providencia, responsavel });

  verificar('Acesso', 'A1', 'Acesso de quem consulta', 'conferido', `${pessoa(usuario)} tem acesso à carteira ${cadastro.carteira}.`);
  verificar('Acesso', 'A2', 'Permissão para enviar', quem.podeEnviar ? 'conferido' : 'informativo',
    quem.podeEnviar ? `${pessoa(usuario)} pode enviar para assinatura.` : `${pessoa(usuario)} consulta, mas não envia. O envio cabe ao Jurídico.`);

  doc({ tipo: 'Cadastro do contrato', chave: CHAVE_REGISTRO(contratoId), papel: 'sustenta',
    trecho: `Versão final da minuta: ${vf}, registrada em ${dataHoraBR(final.registradaEm)} por ${pessoa(final.registradaPor)}. Código de integridade ${codigoCurto(final.hashSha256)}` });

  // --- Minuta
  const arquivoObj = await ler(final.arquivo);
  const hashArquivo = arquivoObj ? sha256(arquivoObj.conteudo) : null;
  const integro = hashArquivo === final.hashSha256;
  doc({ tipo: 'Arquivo da versão final', chave: final.arquivo, papel: integro ? 'sustenta' : 'nao_confere', hashSha256: hashArquivo,
    trecho: `Arquivo da versão ${vf}. Código de integridade calculado: ${hashArquivo ? codigoCurto(hashArquivo) : 'arquivo não encontrado'}` });
  verificar('Minuta', 'M1', 'Arquivo confere com o cadastro', integro ? 'conferido' : 'nao_confere',
    integro ? `O arquivo da versão ${vf} confere com o código de integridade registrado no cadastro.`
      : `O arquivo da versão ${vf} no Drive é diferente do que foi registrado no cadastro.`);

  const areasRegistro = politica.registroDaVersaoFinal.areas;
  const registroOk = areasRegistro.includes(final.registradaPor.area);
  verificar('Minuta', 'M2', 'Versão final registrada pelo Jurídico', registroOk ? 'conferido' : 'pendente',
    `Versão ${vf} registrada por ${pessoa(final.registradaPor)} em ${dataHoraBR(final.registradaEm)}.`);

  const indice = json(await ler('drive/_metadados.json'));
  const posterior = Object.values(indice?.arquivos || {})
    .filter((a) => a.contratoId === contratoId)
    .find((a) => numeroVersao(a.versao) > numeroVersao(vf) || (a.versao !== vf && new Date(a.modificadoEm) > new Date(final.registradaEm)));
  verificar('Minuta', 'M3', 'Sem versão posterior em aberto', posterior ? 'pendente' : 'conferido',
    posterior ? `Há a versão ${posterior.versao} no Drive, posterior à versão final ${vf}.` : `Não há versão posterior à ${vf} no Drive.`);

  const divergencias = [];
  if (arquivoObj) {
    const pares = [['Contratante', cadastro.contratante], ['Contratada', cadastro.contraparte], ['Valor total', `${reais(valor)} (${cadastro.prazo})`]];
    for (const [campo, esperado] of pares) {
      const naMinuta = campoDaMinuta(arquivoObj.conteudo, campo);
      if (naMinuta !== esperado) divergencias.push({ campo, naMinuta, esperado });
    }
  }
  verificar('Minuta', 'M4', 'Partes e valor da minuta conferem com o cadastro', divergencias.length ? 'pendente' : 'conferido',
    divergencias.length ? divergencias.map((d) => `${d.campo}: minuta "${d.naMinuta}", cadastro "${d.esperado}".`).join(' ')
      : 'Contratante, contratada e valor total iguais na minuta e no cadastro.');

  // --- Aprovação do Jurídico: só vale o registro do fluxo de aprovações
  const aprovacoes = [];
  for (const chave of await fontes.listar('aprovacoes/juridico/')) {
    const a = json(await ler(chave));
    if (a && a.contratoId === contratoId && a.situacao === 'ativa') aprovacoes.push({ ...a, chave });
  }
  aprovacoes.sort((x, y) => new Date(y.aprovadoEm) - new Date(x.aprovadoEm));
  const apj = aprovacoes[0] || null;
  const aprovador = apj ? politica.aprovadoresJuridicos.find((p) => p.id === apj.aprovadorId) : null;
  const alcada = aprovador ? politica.alcadasJuridicas.find((a) => a.cargo === aprovador.cargo) : null;
  const G = 'Aprovação do Jurídico';
  let comparacao = null;
  let j2 = false;
  if (!apj) {
    verificar(G, 'J1', 'Aprovação do Jurídico registrada', 'pendente', 'Não há aprovação ativa no fluxo de aprovações.');
    for (const [id, nome] of [['J2', 'Aprovação é da versão final'], ['J3', 'Alçada de quem aprovou'], ['J4', 'Aprovação dentro da validade'], ['J5', 'Sem ressalva pendente']]) {
      verificar(G, id, nome, 'nao_se_aplica', 'Depende de haver aprovação registrada.');
    }
  } else {
    const nomeAprovador = aprovador ? `${aprovador.nome} (${aprovador.cargo})` : apj.aprovadorId;
    verificar(G, 'J1', 'Aprovação do Jurídico registrada', 'conferido', `${apj.id}, de ${nomeAprovador}, em ${dataHoraBR(apj.aprovadoEm)}.`);
    j2 = apj.versao === vf && apj.hashSha256 === final.hashSha256;
    verificar(G, 'J2', 'Aprovação é da versão final', j2 ? 'conferido' : 'pendente',
      j2 ? `A aprovação ${apj.id} é da versão ${vf} e do mesmo arquivo.` : `A aprovação ${apj.id} é da versão ${apj.versao}. A versão final é a ${vf}.`);
    const j3 = Boolean(alcada) && alcada.limite >= valor;
    verificar(G, 'J3', 'Alçada de quem aprovou', j3 ? 'conferido' : 'pendente',
      alcada ? `${nomeAprovador} aprova contratos de até ${reais(alcada.limite)}. O contrato é de ${reais(valor)}.` : 'Aprovador sem alçada na POL-JUR-007.');
    const j4 = fimDoDia(apj.validaAte) >= agora;
    verificar(G, 'J4', 'Aprovação dentro da validade', j4 ? 'conferido' : 'pendente', `Aprovação válida até ${dataBR(apj.validaAte)}.`);
    const abertas = (apj.ressalvas || []).filter((r) => !r.cumprida);
    verificar(G, 'J5', 'Sem ressalva pendente', abertas.length ? 'pendente' : 'conferido',
      abertas.length ? `Ressalva não atendida: ${abertas[0].texto}` : 'A aprovação não tem ressalva pendente.');

    doc({ tipo: 'Aprovação do Jurídico', chave: apj.chave, papel: j2 ? 'sustenta' : 'nao_se_aplica',
      trecho: `${apj.id}: ${nomeAprovador} aprovou a versão ${apj.versao} em ${dataHoraBR(apj.aprovadoEm)}, válida até ${dataBR(apj.validaAte)}. Reserva: "${apj.textoDaReserva}"` });
    let emailChave = null;
    for (const chave of await fontes.listar('email/')) {
      const fonte = await fontes.ler(chave);
      if (fonte?.conteudo.match(/^Message-ID:\s*(.+)$/mi)?.[1].trim() === apj.registro?.notificacaoEmail) {
        emailChave = chave;
        break;
      }
    }
    if (emailChave && await ler(emailChave)) {
      doc({ tipo: 'Cópia da notificação por e-mail', chave: emailChave, papel: 'copia', trecho: 'Cópia da notificação enviada pelo fluxo de aprovações. Sozinha, não vale como aprovação.' });
    }

    if (!j2) {
      const aprovada = cadastro.versoes.find((v) => v.versao === apj.versao);
      const textoAprovado = aprovada ? await ler(aprovada.arquivo) : null;
      let frase = `A versão ${vf} não foi aprovada pelo Jurídico. A aprovação existente (${apj.id}) é da versão ${apj.versao}.`;
      if (textoAprovado && arquivoObj) {
        const alterados = comparar(textoAprovado.conteudo, arquivoObj.conteudo, apj.clausulasReservadas || []);
        comparacao = { versaoAprovada: apj.versao, versaoFinal: vf, blocos: alterados,
          aviso: alterados.length ? null : 'Os arquivos são diferentes, mas a diferença está fora das cláusulas comparadas. Compare os arquivos na íntegra.' };
        const reservadas = alterados.filter((b) => b.reservada).map((b) => b.numero);
        if (reservadas.length) frase += ` As cláusulas ${lista(reservadas)}, alteradas na versão ${vf}, são as que a aprovadora reservou para nova análise.`;
      }
      pendencia('P-VERSAO-NAO-APROVADA', frase, `Submeter a versão ${vf} à aprovação de ${nomeAprovador}.`, 'Jurídico');
    }
    if (!j3) pendencia('P-ALCADA', alcada ? `${nomeAprovador} aprova contratos de até ${reais(alcada.limite)}. O contrato é de ${reais(valor)}.` : `${nomeAprovador} não tem alçada na POL-JUR-007.`,
      `Submeter à aprovação de quem tem alçada para ${reais(valor)}.`, 'Jurídico');
    if (!j4) pendencia('P-VENCIDA', `A aprovação do Jurídico valia até ${dataBR(apj.validaAte)}.`, `Pedir a renovação da aprovação a ${nomeAprovador}.`, 'Jurídico');
    if (abertas.length) pendencia('P-RESSALVA', `A aprovação do Jurídico tem ressalva não atendida: ${abertas[0].texto}.`, 'Atender a ressalva e registrar o cumprimento.', 'Área contratante');
  }
  if (!apj) pendencia('P-SEM-APROVACAO', 'Não há aprovação do Jurídico registrada para este contrato.', `Submeter a versão ${vf} à aprovação do Jurídico.`, 'Jurídico');
  if (!registroOk) pendencia('P-REGISTRO', `A versão ${vf} foi registrada como versão final por ${pessoa(final.registradaPor)}. Pela POL-JUR-007, esse registro cabe ao Jurídico.`,
    `O Jurídico deve conferir a versão ${vf} e fazer o registro, se for o caso.`, 'Jurídico');
  if (posterior) pendencia('P-VERSAO-ABERTA', `Existe a versão ${posterior.versao} no Drive, posterior à versão final ${vf}, modificada em ${dataBR(posterior.modificadoEm)} por ${posterior.modificadoPor.nome}.`,
    `Confirmar com ${posterior.modificadoPor.area} e com a contraparte qual é a versão acordada antes de enviar.`, 'Jurídico');
  for (const d of divergencias) pendencia('P-CADASTRO', `${d.campo} da minuta (${d.naMinuta}) difere do cadastro (${d.esperado}).`, 'Corrigir o cadastro ou a minuta.', 'Jurídico');

  doc({ tipo: 'Política POL-JUR-007', chave: 'politicas/POL-JUR-007.json', papel: 'regra',
    trecho: `Canal formal: ${politica.canalFormalDeAprovacao} Registro da versão final: ${lista(areasRegistro)}.` });

  // --- Negócio e contraparte
  const polFin = json(await ler('politicas/POL-FIN-003.json'));
  let neg = null;
  for (const chave of await fontes.listar('aprovacoes/negocio/')) {
    const n = json(await ler(chave));
    if (n && n.contratoId === contratoId && n.situacao === 'ativa') neg = { ...n, chave };
  }
  const alcadaFin = neg ? polFin?.alcadas.find((a) => a.cargo === neg.aprovador.cargo) : null;
  const n1 = Boolean(neg) && neg.valorAprovado >= valor && Boolean(alcadaFin) && (alcadaFin.limite === null || alcadaFin.limite >= valor) && fimDoDia(neg.validaAte) >= agora;
  verificar('Negócio e contraparte', 'N1', 'Aprovação de negócio e orçamentária', n1 ? 'conferido' : 'pendente',
    neg ? `${neg.id}: ${neg.aprovador.nome} (${neg.aprovador.cargo}, ${neg.aprovador.area}) aprovou ${reais(neg.valorAprovado)}, válida até ${dataBR(neg.validaAte)}.` : 'Não há aprovação de negócio registrada.');
  if (!n1) pendencia('P-NEGOCIO', `Não há aprovação de negócio e orçamentária válida para ${reais(valor)}.`, 'Obter a aprovação na alçada da POL-FIN-003.', 'Área contratante');
  if (neg) {
    doc({ tipo: 'Aprovação de negócio e orçamentária', chave: neg.chave, papel: n1 ? 'sustenta' : 'nao_se_aplica',
      trecho: `${neg.id}: ${reais(neg.valorAprovado)}, ${neg.orcamento}. Aprovada por ${neg.aprovador.nome} (${neg.aprovador.cargo}) em ${dataHoraBR(neg.aprovadoEm)}.` });
    doc({ tipo: 'Política POL-FIN-003', chave: 'politicas/POL-FIN-003.json', papel: 'regra',
      trecho: alcadaFin ? `${alcadaFin.cargo}: ${alcadaFin.limite === null ? 'sem limite' : `até ${reais(alcadaFin.limite)}`}.` : 'Alçadas de aprovação de despesa.' });
  }

  const aceites = json(await ler('contraparte/aceites.json'));
  const doContrato = (aceites?.aceites || []).filter((a) => a.contratoId === contratoId).sort((x, y) => new Date(y.recebidoEm) - new Date(x.recebidoEm));
  const aceite = doContrato[0] || null;
  const contato = aceites?.contatoCadastrado;
  const k1 = Boolean(aceite) && aceite.de === contato?.email && aceite.versao === vf && aceite.hashSha256 === final.hashSha256;
  verificar('Negócio e contraparte', 'K1', 'Aceite da contraparte à versão final', k1 ? 'conferido' : 'pendente',
    aceite ? `${aceite.id}: ${contato.nome} (${cadastro.contraparte}) deu aceite à versão ${aceite.versao} em ${dataHoraBR(aceite.recebidoEm)}.` : 'Não há aceite da contraparte.');
  if (!k1) pendencia('P-ACEITE', `A contraparte não deu aceite à versão ${vf}.${aceite ? ` O aceite existente é da versão ${aceite.versao}.` : ''}`,
    `Obter o aceite de ${contato?.nome || 'contato cadastrado'} (${cadastro.contraparte}) à versão ${vf}.`, 'Compras');
  if (aceite) doc({ tipo: 'Aceite da contraparte', chave: 'contraparte/aceites.json', papel: k1 ? 'sustenta' : 'nao_se_aplica',
    trecho: `${aceite.id}, de ${contato.nome} (${contato.cargo}), em ${dataHoraBR(aceite.recebidoEm)}: "${aceite.texto}" ${aceites.observacao}` });

  // --- Signatários
  const pNimbus = json(await ler('poderes/nimbus-varejo.json'));
  const pData = json(await ler('poderes/dataponte.json'));
  const r1 = conferirPoderes(pNimbus, cadastro.signatarios.contratante, valor, agora);
  const r2 = conferirPoderes(pData, cadastro.signatarios.contraparte, valor, agora);
  verificar('Signatários', 'R1', `Poderes dos signatários da ${cadastro.contratante}`, r1.ok ? 'conferido' : 'pendente',
    `${lista(cadastro.signatarios.contratante)}. Para ${reais(valor)}, o estatuto exige ${r1.regra?.exige || 'regra não localizada'}.`);
  verificar('Signatários', 'R2', `Poderes do signatário da ${cadastro.contraparte}`, r2.ok ? 'conferido' : 'pendente',
    `${lista(cadastro.signatarios.contraparte)}. O contrato social exige ${r2.regra?.exige || 'regra não localizada'}.`);
  const r3 = Boolean(cadastro.assinatura?.modalidade) && Boolean(arquivoObj) && /^## Cláusula \d+ — Assinatura eletrônica/m.test(arquivoObj.conteudo);
  verificar('Signatários', 'R3', 'Forma de assinatura definida', r3 ? 'conferido' : 'pendente',
    r3 ? `${cadastro.assinatura.modalidade}.` : 'A forma de assinatura não está no cadastro ou a minuta não tem a cláusula de assinatura eletrônica.');
  if (!r1.ok) pendencia('P-PODERES-CONTRATANTE', `Os signatários indicados pela ${cadastro.contratante} não atendem ao ${pNimbus?.documento}: para ${reais(valor)}, exige-se ${r1.regra?.exige}.`, 'Indicar signatários com poderes.', 'Jurídico');
  if (!r2.ok) pendencia('P-PODERES-CONTRAPARTE', `Não foi comprovado que ${lista(cadastro.signatarios.contraparte)} tem poderes para assinar pela ${cadastro.contraparte}.`, 'Pedir à contraparte o documento societário ou a procuração.', 'Compras');
  if (!r3) pendencia('P-FORMA', 'A forma de assinatura não está definida ou não consta da minuta.', 'Definir a forma de assinatura e incluir a cláusula.', 'Jurídico');
  if (pNimbus) doc({ tipo: `Poderes de representação da ${cadastro.contratante}`, chave: 'poderes/nimbus-varejo.json', papel: r1.ok ? 'sustenta' : 'nao_se_aplica', trecho: `${pNimbus.documento}. Para ${reais(valor)}: ${r1.regra?.exige}.` });
  if (pData) doc({ tipo: `Poderes de representação da ${cadastro.contraparte}`, chave: 'poderes/dataponte.json', papel: r2.ok ? 'sustenta' : 'nao_se_aplica', trecho: `${pData.documento}. Exige ${r2.regra?.exige}.` });
  if (comparacao) {
    const aprovada = cadastro.versoes.find((v) => v.versao === apj.versao);
    doc({ tipo: 'Arquivo da versão aprovada', chave: aprovada.arquivo, papel: 'nao_se_aplica', hashSha256: aprovada.hashSha256, trecho: `Arquivo da versão ${apj.versao}, a que o Jurídico aprovou.` });
  }

  // --- Mensagens informais: aparecem, mas nunca entram no veredito
  const slack = json(await ler('slack/compras-ti.json'));
  const termos = [contratoId.toLowerCase(), cadastro.contraparte.split(' ')[0].toLowerCase()];
  const informais = (slack?.mensagens || []).filter((m) => /aprov/i.test(m.texto) && termos.some((t) => m.texto.toLowerCase().includes(t)));
  let informativo = null;
  if (informais.length) {
    const n = informais.length;
    informativo = `${n} ${n === 1 ? 'mensagem' : 'mensagens'} sobre aprovação em canal informal. ${n === 1 ? 'Não vale' : 'Não valem'} como aprovação (POL-JUR-007).`;
    verificar('Informativo', 'I1', 'Mensagens informais desconsideradas', 'informativo', informativo);
    doc({ tipo: 'Mensagens informais', chave: 'slack/compras-ti.json', papel: 'desconsiderado',
      trecho: informais.map((m) => `${slack.canal}, ${m.nome} (${m.area}), ${dataHoraBR(m.data)}. Desconsiderada.`).join(' ') });
  }

  // --- Veredito, na ordem de precedência
  const validades = [apj?.validaAte, neg?.validaAte, ...(r1.mandatos || []), ...(r2.mandatos || [])].filter(Boolean).sort();
  const envio = cadastro.envio || null;
  let veredito; let resumo; let providencia;
  if (!integro) {
    veredito = 'RETIDO';
    resumo = `O arquivo da versão ${vf} no Drive é diferente do que foi registrado no cadastro.`;
    providencia = 'Não envie nem altere o arquivo. Comunique o Jurídico para apuração.';
  } else if (cadastro.statusAssinatura === 'enviado' && envio) {
    veredito = 'JA_ENVIADO';
    resumo = `A versão ${envio.versao} foi enviada em ${dataHoraBR(envio.enviadoEm)} por ${pessoa(envio.enviadoPor)}, com a aprovação ${envio.aprovacaoJuridica}. Nenhum documento sai deste ambiente de demonstração.`;
    providencia = 'Nenhuma. Acompanhe a assinatura na plataforma.';
  } else if (pendencias.length) {
    veredito = 'PENDENTE';
    resumo = `A versão ${vf} da minuta tem ${pendencias.length} ${pendencias.length === 1 ? 'pendência' : 'pendências'}.`;
    providencia = null;
  } else {
    veredito = 'LIBERADO';
    resumo = `As condições de envio da POL-JUR-007 estão cumpridas para a versão ${vf} da minuta.`;
    providencia = `Enviar a versão ${vf} aos signatários indicados — ${lista(cadastro.signatarios.contratante)} (${cadastro.contratante}) e ${lista(cadastro.signatarios.contraparte)} (${cadastro.contraparte}).`;
  }

  return {
    veredito, selo: SELOS[veredito], resumo, providencia, conferidoEm, usuario: quem, contratoId,
    carimbo: `Conferido em ${dataHoraBR(conferidoEm)} (horário de Brasília) por ${pessoa(usuario)} · Versão ${vf} · Código de integridade ${codigoCurto(final.hashSha256)}`,
    validadeDaLiberacao: veredito === 'LIBERADO' && validades[0] ? `Liberação válida até ${dataBR(validades[0])}, enquanto a versão final não mudar.` : null,
    contrato: {
      id: contratoId, objeto: cadastro.objeto, contratante: cadastro.contratante, contraparte: cadastro.contraparte,
      valor: reais(valor), prazo: cadastro.prazo, carteira: cadastro.carteira, versaoFinal: vf, hashSha256: final.hashSha256,
      situacao: cadastro.statusAssinatura === 'enviado' && envio ? `enviado para assinatura em ${dataHoraBR(envio.enviadoEm)}` : 'aguardando envio'
    },
    signatarios: cadastro.signatarios, assinatura: cadastro.assinatura,
    referencias: { aprovacaoJuridica: apj?.id || null, aprovacaoDeNegocio: neg?.id || null, aceiteDaContraparte: aceite?.id || null,
      politica: `POL-JUR-007, vigente desde ${dataBR(politica.vigenteDesde)}` },
    pendencias, verificacoes, comparacao, informativo, documentos, envio, fontesConsultadas: lidas
  };
}

// trecho literal de uma minuta listada na conferência (no máximo 1.500 caracteres)
export async function lerTrecho({ fontes, conferencia, documentoId, clausula }) {
  const doc = conferencia.documentos.find((d) => d.id === documentoId);
  if (!doc) return { erro: 'Documento fora da lista desta conferência.' };
  const arquivo = await fontes.ler(doc.chave);
  if (!arquivo) return { erro: 'Documento não encontrado.' };
  if (doc.chave.startsWith('aprovacoes/')) {
    const dado = json(arquivo);
    if (!dado || dado.contratoId !== conferencia.contratoId) {
      return { erro: 'Documento alterado desde esta conferência. Confira de novo.' };
    }
  }
  let texto = arquivo.conteudo;
  if (clausula) {
    if (!doc.chave.startsWith('drive/')) return { erro: 'Só as minutas têm cláusulas.' };
    const achado = [...blocos(texto)].find(([nome]) => nome.startsWith(`Cláusula ${String(clausula).replace(/\D/g, '')} `));
    if (!achado) return { erro: `A minuta não tem a cláusula ${clausula}.` };
    texto = `${achado[0]}\n${achado[1]}`;
  }
  return { documento: doc.id, tipo: doc.tipo, origem: doc.origem, trecho: texto.slice(0, 8000) };
}

// resumo que vai para a IA, sem chaves internas; o texto integral ela lê documento a documento
export function paraIA(c) {
  if (c.veredito === 'SEM_ACESSO' || c.veredito === 'NAO_LOCALIZADO') return { veredito: c.veredito, selo: c.selo, resumo: c.resumo };
  return {
    veredito: c.veredito, selo: c.selo, resumo: c.resumo, providencia: c.providencia,
    pendencias: c.pendencias.map(({ texto, providencia, responsavel }) => ({ texto, providencia, responsavel })),
    verificacoes: c.verificacoes.map(({ id, nome, estado, detalhe }) => ({ id, nome, estado, detalhe })),
    usuario: c.usuario, assinatura: c.assinatura, referencias: c.referencias,
    comparacao: c.comparacao, contrato: c.contrato, signatarios: c.signatarios, validadeDaLiberacao: c.validadeDaLiberacao,
    documentos: c.documentos.map(({ id, tipo, origem, trecho }) => ({ id, tipo, origem, trecho }))
  };
}
