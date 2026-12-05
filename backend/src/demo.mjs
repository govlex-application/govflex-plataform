// R² Solutions Group – Tech & Consulting
// Conferência de envio para assinatura (demonstração). Chega por /api/demo/*, já com o perfil da sessão.
import { fontesS3, fontesEmMemoria, aplicarCenario, CHAVE_REGISTRO } from './fontes.mjs';
import { trilhaDynamo, trilhaEmMemoria } from './trilha.mjs';
import { conferirContrato, dataHoraBR, SELOS } from './camada.mjs';
import { conferirComExplicacao } from './agente.mjs';
import { CONTRATOS_EXEMPLO } from './workspace.mjs';

const CONTRATO_DEMO = 'CTR-2026-0147';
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
  try {
    const corpo = JSON.parse(texto);
    return corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? corpo : {};
  } catch { return {}; }
}

const nomeDe = (u) => (u ? `${u.nome} (${u.area})` : 'Perfil desconhecido');
const temAcesso = (c) => c.veredito !== 'SEM_ACESSO' && c.veredito !== 'NAO_LOCALIZADO';

// o que vai para a tela: sem chaves internas das fontes
function paraTela(c) {
  const { fontesConsultadas, envio, ...resto } = c;
  return { ...resto, documentos: c.documentos.map(({ chave, ...d }) => d) };
}

// quem não tem acesso vê só os próprios atos, sem dado do contrato
async function atosVisiveis(trilha, usuarioId, acesso) {
  return (await trilha.listar(300))
    .filter((e) => e.texto && (acesso || e.usuarioId === usuarioId))
    .filter((e) => acesso || e.restrito)
    .map((e) => ({ id: e.id, quando: `${dataHoraBR(e.registradoEm)}`, texto: acesso ? e.texto : e.textoSemAcesso }));
}

async function listarOutrosContratos(fontes, contratoId) {
  const contratos = new Map(
    CONTRATOS_EXEMPLO.filter((c) => c.id !== contratoId).map((c) => [c.id, c]),
  );
  const prefixo = 'sistema-contratos/';
  for (const chave of await fontes.listar(prefixo)) {
    const nome = chave.slice(prefixo.length);
    if (!nome.endsWith('.json') || nome.includes('/')) continue;
    const fonte = await fontes.ler(chave);
    if (!fonte) continue;
    const cadastro = JSON.parse(fonte.conteudo);
    const id = cadastro.id || nome.slice(0, -5);
    if (id !== contratoId)
      contratos.set(id, { id, contraparte: cadastro.contraparte });
  }
  return [...contratos.values()];
}

export async function handler(evento) {
  const { fontes, trilha, chamarModelo, relogio } = await dependencias();
  const agora = relogio ? relogio() : new Date();
  const metodo = evento.requestContext?.http?.method || 'GET';
  const caminho = (evento.rawPath || '/').replace(/\/+$/, '');
  const query = evento.queryStringParameters || {};
  const corpo = lerCorpo(evento);
  const usuarioId = String(corpo.usuarioId || query.usuarioId || '');
  const contratoId = CONTRATO_DEMO;

  try {
    if (metodo === 'GET' && caminho === '/api/estado') {
      const perfis = JSON.parse((await fontes.ler('acesso/usuarios.json')).conteudo).usuarios.map(({ id, nome, area }) => ({ id, nome, area }));
      const c = await conferirContrato({ fontes, usuarioId, contratoId, agora });
      // perfil sem acesso recebe só a lista de perfis e o número do contrato
      return resposta(200, { perfis, contratoId, contrato: temAcesso(c) ? c.contrato : null });
    }

    // troca, de uma vez, todas as fontes que variam com o cenário e reinicia o envio
    if (metodo === 'POST' && caminho === '/api/cenario') {
      // quem não tem acesso ao contrato não reinicia o cenário nem apaga um envio registrado
      const c = await conferirContrato({ fontes, usuarioId, contratoId, agora });
      if (!temAcesso(c)) {
        return resposta(403, { ok: false, mensagem: 'Seu perfil não tem acesso a este contrato.' });
      }
      const n = [1, 2, 3].includes(Number(corpo.cenario)) ? Number(corpo.cenario) : 1;
      await aplicarCenario(fontes, n);
      await trilha.registrar({ tipo: 'cenario', usuarioId, contratoId, texto: `${nomeDe(c.usuario)} alterou o cenário da demonstração: Teste ${n}.` });
      return resposta(200, { ok: true, cenario: n });
    }

    if (metodo === 'POST' && caminho === '/api/conferir') {
      const pergunta = corpo.pergunta ? String(corpo.pergunta).slice(0, 400) : null;
      const inicio = Date.now();
      const outrosContratos = await listarOutrosContratos(fontes, contratoId);
      const r = await conferirComExplicacao({ fontes, usuarioId, contratoId, pergunta, chamarModelo, agora, outrosContratos, lerAtos: async () => (await atosVisiveis(trilha, usuarioId, true)).slice(0, 40).map(({ quando, texto }) => ({ quando, texto })) });
      const c = r.conferencia;
      const acesso = temAcesso(c);
      await trilha.registrar({
        tipo: 'conferencia', usuarioId, contratoId, veredito: c.veredito,
        texto: acesso ? `${nomeDe(c.usuario)} conferiu o contrato ${contratoId}, versão ${c.contrato.versaoFinal}. Resultado: ${c.selo}.` : `${nomeDe(c.usuario)} consultou o contrato ${contratoId}. Resultado: ${SELOS.SEM_ACESSO}.`,
        textoSemAcesso: `${nomeDe(c.usuario)} consultou o contrato ${contratoId}. Resultado: ${SELOS.SEM_ACESSO}.`,
        restrito: !acesso,
        pendencias: c.pendencias.map((p) => p.codigo),
        verificacoes: c.verificacoes.map(({ id, estado }) => ({ id, estado })),
        fontes: c.fontesConsultadas, modelo: r.modelo, duracaoMs: Date.now() - inicio
      });
      if (r.descarte) await trilha.registrar({ tipo: 'ia', usuarioId, contratoId, texto: `Explicação da IA descartada: ${r.descarte}.` });
      return resposta(200, { ...paraTela(c), explicacao: r.explicacao && { ...r.explicacao, modelo: r.modelo } });
    }

    // envio para assinatura: a conferência roda de novo aqui, não confia no que a tela mostrou
    if (metodo === 'POST' && caminho === '/api/enviar') {
      const c = await conferirContrato({ fontes, usuarioId, contratoId, agora });
      const quem = nomeDe(c.usuario);
      let recusa = null;
      if (c.veredito === 'SEM_ACESSO') recusa = `${quem} não tem acesso à carteira deste contrato.`;
      else if (c.veredito === 'NAO_LOCALIZADO') recusa = c.resumo;
      else if (c.veredito === 'RETIDO') recusa = 'O arquivo não confere com o cadastro.';
      else if (c.veredito === 'JA_ENVIADO') recusa = `O contrato já foi enviado para assinatura em ${dataHoraBR(c.envio.enviadoEm)} por ${c.envio.enviadoPor.nome}.`;
      else if (c.veredito === 'PENDENTE') recusa = `A versão ${c.contrato.versaoFinal} tem pendência: ${c.pendencias[0].texto}`;
      else if (!c.usuario.podeEnviar) recusa = `${quem} consulta, mas não envia. O envio cabe ao Jurídico.`;

      if (recusa) {
        await trilha.registrar({ tipo: 'recusa', usuarioId, contratoId, restrito: !temAcesso(c), texto: `Envio recusado a ${quem}: ${recusa}`, textoSemAcesso: `Envio recusado a ${quem}: ${recusa}` });
        return resposta(403, { enviado: false, mensagem: `Envio recusado. ${recusa}` });
      }

      // o registro de envio amarra arquivo, aprovações, política e signatários
      const atual = await fontes.ler(CHAVE_REGISTRO(contratoId));
      const cadastro = JSON.parse(atual.conteudo);
      // se o cadastro ou a aprovação mudou entre a conferência e a gravação, o envio não vale
      const versaoAtual = cadastro.versoes.find((v) => v.versao === cadastro.versaoFinal);
      const docAprov = c.documentos.find((d) => d.tipo === 'Aprovação do Jurídico');
      const aprovAtual = docAprov ? await fontes.ler(docAprov.chave) : null;
      const apjAtual = aprovAtual ? JSON.parse(aprovAtual.conteudo) : null;
      const aprovacaoValida = Boolean(
        apjAtual &&
        apjAtual.contratoId === contratoId &&
        apjAtual.situacao === 'ativa' &&
        apjAtual.versao === c.contrato.versaoFinal &&
        apjAtual.hashSha256 === c.contrato.hashSha256
      );
      if (!aprovacaoValida || cadastro.versaoFinal !== c.contrato.versaoFinal || versaoAtual?.hashSha256 !== c.contrato.hashSha256 || cadastro.statusAssinatura === 'enviado') {
        const motivo = 'O cadastro ou a aprovação do contrato mudou durante o envio. Confira de novo.';
        await trilha.registrar({ tipo: 'recusa', usuarioId, contratoId, texto: `Envio recusado a ${quem}: ${motivo}` });
        return resposta(409, { enviado: false, mensagem: `Envio recusado. ${motivo}` });
      }
      const enviadoEm = agora.toISOString();
      cadastro.statusAssinatura = 'enviado';
      cadastro.envio = {
        enviadoPor: { id: c.usuario.id, nome: c.usuario.nome, area: c.usuario.area }, enviadoEm,
        versao: c.contrato.versaoFinal, hashSha256: c.contrato.hashSha256,
        ...c.referencias, signatarios: c.signatarios, simulado: true
      };
      const gravado = await fontes.escrever(CHAVE_REGISTRO(contratoId), `${JSON.stringify(cadastro, null, 2)}\n`);
      await trilha.registrar({
        tipo: 'envio', usuarioId, contratoId, envio: cadastro.envio, fonte: gravado,
        texto: `${quem} enviou a versão ${c.contrato.versaoFinal} para assinatura. Aprovação ${c.referencias.aprovacaoJuridica}.`
      });
      return resposta(200, { enviado: true, mensagem: `Envio registrado em ${dataHoraBR(enviadoEm)}.` });
    }

    // registro de atos: quem não tem acesso vê só os próprios atos, sem dado do contrato
    if (metodo === 'GET' && caminho === '/api/registro') {
      const c = await conferirContrato({ fontes, usuarioId, contratoId, agora });
      const acesso = temAcesso(c);
      const eventos = await atosVisiveis(trilha, usuarioId, acesso);
      return resposta(200, { atos: usuarioId && c.usuario ? eventos : [] });
    }

    // só abre documento listado na conferência do contrato, para quem tem acesso
    if (metodo === 'GET' && caminho === '/api/documento') {
      const c = await conferirContrato({ fontes, usuarioId, contratoId, agora });
      if (!temAcesso(c)) return resposta(403, { erro: 'Documento não disponível para o seu perfil.' });
      // o documento tem que ser o da conferência que está na tela, não o de um cenário trocado depois
      if (query.versao && query.versao !== c.contrato.versaoFinal) {
        return resposta(409, { erro: 'O contrato mudou desde esta conferência. Confira de novo antes de abrir o documento.' });
      }
      const doc = c.documentos.find((d) => d.id === String(query.id || ''));
      const fonte = doc ? await fontes.ler(doc.chave) : null;
      if (!fonte) return resposta(404, { erro: 'Documento não encontrado.' });
      if (doc.chave.startsWith('aprovacoes/')) {
        const dado = JSON.parse(fonte.conteudo);
        if (dado.contratoId !== c.contratoId) {
          return resposta(409, { erro: 'O contrato mudou desde esta conferência. Confira de novo antes de abrir o documento.' });
        }
      }
      return resposta(200, {
        titulo: doc.tipo, origem: doc.origem, hashSha256: doc.hashSha256 || null,
        lidoEm: dataHoraBR(new Date().toISOString()), conteudo: fonte.conteudo
      });
    }

    return resposta(404, { erro: 'Rota não encontrada.' });
  } catch (erro) {
    console.error(erro);
    return resposta(500, { erro: 'Não foi possível concluir a conferência. Nada foi enviado. Tente novamente.' });
  }
}
