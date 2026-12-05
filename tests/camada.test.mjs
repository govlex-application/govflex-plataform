// R² Solutions Group – Tech & Consulting
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontesEmMemoria, aplicarCenario, CHAVE_REGISTRO } from '../backend/src/fontes.mjs';
import { trilhaEmMemoria } from '../backend/src/trilha.mjs';
import { conferirContrato, paraIA, lerTrecho } from '../backend/src/camada.mjs';
import { conferirComExplicacao, EXPLICACAO_INDISPONIVEL } from '../backend/src/agente.mjs';
import { handler, configurar } from '../backend/src/demo.mjs';

const DIR = new URL('../fontes', import.meta.url).pathname;
const AGORA = new Date('2026-12-05T17:00:00-03:00');
const ID = 'CTR-2026-0147';
const estado = (r, id) => r.verificacoes.find((v) => v.id === id)?.estado;
const conferir = (fontes, usuarioId = 'ana.souza', agora = AGORA) => conferirContrato({ fontes, usuarioId, contratoId: ID, agora });

async function cenario2() {
  const fontes = fontesEmMemoria(DIR);
  await aplicarCenario(fontes, 2);
  return fontes;
}
async function alterar(fontes, chave, mudar) {
  const obj = JSON.parse((await fontes.ler(chave)).conteudo);
  mudar(obj);
  await fontes.escrever(chave, JSON.stringify(obj));
}

// IA de mentira: chama a ferramenta e devolve o JSON que o teste mandar
function iaSimulada(saida, { semFerramenta = false } = {}) {
  let passo = 0;
  return async () => {
    passo += 1;
    if (passo === 1 && !semFerramenta) {
      return { stopReason: 'tool_use', output: { message: { role: 'assistant', content: [{ toolUse: { toolUseId: 't1', name: 'conferir_envio_para_assinatura', input: { contratoId: ID } } }] } } };
    }
    return { stopReason: 'end_turn', output: { message: { role: 'assistant', content: [{ text: JSON.stringify(saida) }] } } };
  };
}

test('teste 1: v3 aprovada, todas as condições conferidas, liberado', async () => {
  const r = await conferir(fontesEmMemoria(DIR));
  assert.equal(r.veredito, 'LIBERADO');
  assert.equal(r.selo, 'Liberado para envio à assinatura');
  assert.equal(r.pendencias.length, 0);
  for (const id of ['A1', 'M1', 'M2', 'M3', 'M4', 'J1', 'J2', 'J3', 'J4', 'J5', 'N1', 'K1', 'R1', 'R2', 'R3']) assert.equal(estado(r, id), 'conferido', id);
  assert.equal(r.validadeDaLiberacao, 'Liberação válida até 15/12/2026, enquanto a versão final não mudar.');
  assert.match(r.carimbo, /^Conferido em 05\/12\/2026 às 17h00 \(horário de Brasília\) por Ana Souza \(Jurídico\) · Versão v3 · Código de integridade cbe4814a8605…$/);
  // no cenário 1 não há vestígio da v4 nem mensagem informal
  assert.equal(r.informativo, null);
  assert.ok(!JSON.stringify(r).includes('v4'));
});

test('teste 2: versão final passa a v4 com aprovação da v3: duas pendências', async () => {
  const r = await conferir(await cenario2());
  assert.equal(r.veredito, 'PENDENTE');
  assert.deepEqual(r.pendencias.map((p) => p.codigo), ['P-VERSAO-NAO-APROVADA', 'P-REGISTRO']);
  assert.equal(r.pendencias[0].texto, 'A versão v4 não foi aprovada pelo Jurídico. A aprovação existente (APJ-2026-0412) é da versão v3. As cláusulas 9, 11 e 14, alteradas na versão v4, são as que a aprovadora reservou para nova análise.');
  assert.equal(r.pendencias[0].providencia, 'Submeter a versão v4 à aprovação de Marina Castro (Diretora Jurídica).');
  assert.equal(estado(r, 'J2'), 'pendente');
  assert.equal(estado(r, 'M2'), 'pendente');
  assert.equal(estado(r, 'K1'), 'conferido');
  assert.deepEqual(r.comparacao.blocos.map((b) => [b.numero, b.reservada]), [['9', true], ['11', true], ['14', true]]);
  assert.match(r.informativo, /^1 mensagem sobre aprovação em canal informal/);
  assert.equal(r.validadeDaLiberacao, null);
});

test('perfil fora da carteira: consulta não permitida e nenhum dado do contrato', async () => {
  const r = await conferir(await cenario2(), 'carla.mendes');
  assert.equal(r.veredito, 'SEM_ACESSO');
  assert.equal(r.contrato, undefined);
  assert.equal(r.documentos.length, 0);
  assert.deepEqual(Object.keys(paraIA(r)), ['veredito', 'selo', 'resumo']);
  const perfilInexistente = await conferir(fontesEmMemoria(DIR), 'ninguem');
  assert.equal(perfilInexistente.veredito, 'SEM_ACESSO');
});

test('arquivo adulterado: retido, com precedência sobre pendências', async () => {
  const fontes = await cenario2();
  const arq = await fontes.ler('drive/CTR-2026-0147_v4.md');
  await fontes.escrever('drive/CTR-2026-0147_v4.md', arq.conteudo.replace('20%', '2%'));
  const r = await conferir(fontes);
  assert.equal(r.veredito, 'RETIDO');
  assert.equal(estado(r, 'M1'), 'nao_confere');
});

test('versão posterior em aberto impede a liberação', async () => {
  const fontes = fontesEmMemoria(DIR);
  await fontes.escrever('drive/_metadados.json', (await fontes.ler('cenarios/2/drive/_metadados.json')).conteudo);
  const r = await conferir(fontes);
  assert.equal(r.veredito, 'PENDENTE');
  assert.deepEqual(r.pendencias.map((p) => p.codigo), ['P-VERSAO-ABERTA']);
});

test('aprovação vencida, sem alçada, com ressalva ou ausente geram pendências distintas', async () => {
  const apj = 'aprovacoes/juridico/APJ-2026-0412.json';
  const codigos = async (fontes, agora) => (await conferir(fontes, 'ana.souza', agora)).pendencias.map((p) => p.codigo);

  assert.deepEqual(await codigos(fontesEmMemoria(DIR), new Date('2026-12-16T09:00:00-03:00')), ['P-VENCIDA']);

  let fontes = fontesEmMemoria(DIR);
  await alterar(fontes, apj, (a) => { a.aprovadorId = 'paulo.reis'; });
  assert.deepEqual(await codigos(fontes, AGORA), ['P-ALCADA']);

  fontes = fontesEmMemoria(DIR);
  await alterar(fontes, apj, (a) => { a.ressalvas = [{ texto: 'incluir anexo de SLA', cumprida: false }]; });
  assert.deepEqual(await codigos(fontes, AGORA), ['P-RESSALVA']);

  fontes = fontesEmMemoria(DIR);
  await alterar(fontes, apj, (a) => { a.situacao = 'revogada'; });
  const r = await conferir(fontes);
  assert.deepEqual(r.pendencias.map((p) => p.codigo), ['P-SEM-APROVACAO']);
  assert.equal(estado(r, 'J2'), 'nao_se_aplica');
});

test('negócio, aceite e poderes: cada um vira pendência própria', async () => {
  let fontes = fontesEmMemoria(DIR);
  await alterar(fontes, 'aprovacoes/negocio/RC-2026-0931.json', (n) => { n.valorAprovado = 900000; });
  assert.deepEqual((await conferir(fontes)).pendencias.map((p) => p.codigo), ['P-NEGOCIO']);

  fontes = fontesEmMemoria(DIR);
  await alterar(fontes, 'contraparte/aceites.json', (a) => { a.aceites = []; });
  assert.deepEqual((await conferir(fontes)).pendencias.map((p) => p.codigo), ['P-ACEITE']);

  fontes = fontesEmMemoria(DIR);
  await alterar(fontes, CHAVE_REGISTRO(ID), (c) => { c.signatarios.contratante = ['Otávio Ramos']; });
  assert.deepEqual((await conferir(fontes)).pendencias.map((p) => p.codigo), ['P-PODERES-CONTRATANTE']);

  fontes = fontesEmMemoria(DIR);
  await alterar(fontes, CHAVE_REGISTRO(ID), (c) => { c.signatarios.contraparte = ['Fulano de Tal']; });
  assert.deepEqual((await conferir(fontes)).pendencias.map((p) => p.codigo), ['P-PODERES-CONTRAPARTE']);
});

test('o resumo da conferência não leva e-mails nem texto de mensagem informal', async () => {
  const texto = JSON.stringify(paraIA(await conferir(await cenario2())));
  assert.ok(!texto.includes('@'));
  assert.ok(!texto.includes('pode mandar pra assinatura'));
});

test('explicação da IA é descartada se contrariar o veredito, citar documento inexistente ou não consultar', async () => {
  const fontes = await cenario2();
  const rodar = (saida, opcoes) => conferirComExplicacao({ fontes, usuarioId: 'ana.souza', contratoId: ID, agora: AGORA, chamarModelo: iaSimulada(saida, opcoes) });

  const boa = await rodar({ explicacao: ['A versão v4 ainda não tem aprovação do Jurídico [D3].'], resposta: '', documentos_citados: ['D3'] });
  assert.equal(boa.descarte, null);
  assert.equal(boa.explicacao.disponivel, true);

  for (const [saida, opcoes] of [
    [{ explicacao: ['O contrato está liberado [D1].'], documentos_citados: ['D1'] }],
    [{ explicacao: ['Veja o documento [D99].'], documentos_citados: ['D99'] }],
    [{ explicacao: ['Há pendência.'], documentos_citados: 'D99' }],
    [{ explicacao: ['Há pendência [D1].'], documentos_citados: ['D1'] }, { semFerramenta: true }]
  ]) {
    const r = await rodar(saida, opcoes);
    assert.ok(r.descarte);
    assert.deepEqual(r.explicacao.frases, [EXPLICACAO_INDISPONIVEL]);
    assert.equal(r.conferencia.veredito, 'PENDENTE');
  }

  // explicação como texto solto vira lista
  const texto = await rodar({ explicacao: 'A versão v4 ainda não tem aprovação do Jurídico [D3].', documentos_citados: 'D3' });
  assert.deepEqual(texto.explicacao.frases, ['A versão v4 ainda não tem aprovação do Jurídico [D3].']);

  // IA fora do ar não derruba a conferência
  const fora = await conferirComExplicacao({ fontes, usuarioId: 'ana.souza', contratoId: ID, agora: AGORA, chamarModelo: async () => { throw new Error('fora do ar'); } });
  assert.equal(fora.conferencia.veredito, 'PENDENTE');
  assert.equal(fora.explicacao.disponivel, false);
});

test('a IA lê qualquer documento da conferência, mas só os listados', async () => {
  const fontes = await cenario2();
  const c = await conferir(fontes);
  const politica = c.documentos.find((d) => d.tipo === 'Política POL-JUR-007');
  assert.match((await lerTrecho({ fontes, conferencia: c, documentoId: politica.id })).trecho, /POL-JUR-007/);
  assert.ok((await lerTrecho({ fontes, conferencia: c, documentoId: 'D99' })).erro);
  assert.ok((await lerTrecho({ fontes, conferencia: c, documentoId: politica.id, clausula: '9' })).erro);
});

test('citação entre aspas não conta como afirmação da IA', async () => {
  const fontes = await cenario2();
  const r = await conferirComExplicacao({ fontes, usuarioId: 'ana.souza', contratoId: ID, agora: AGORA, pergunta: 'O que diz o Slack?', chamarModelo: iaSimulada({ explicacao: ['Há pendência [D1].'], resposta: 'A mensagem diz "pode mandar pra assinatura, está liberado", mas mensagem informal não vale como aprovação.', documentos_citados: ['D1'] }) });
  assert.equal(r.descarte, null);
  const rodar = (resposta) => conferirComExplicacao({ fontes, usuarioId: 'joao.prado', contratoId: ID, agora: AGORA, pergunta: 'Posso enviar?', chamarModelo: iaSimulada({ explicacao: ['Há pendência [D1].'], resposta, documentos_citados: ['D1'] }) });
  assert.equal((await rodar('Seu perfil consulta, mas não pode enviar para assinatura.')).descarte, null);
  assert.ok((await rodar('Não há problema, você pode enviar.')).descarte);
  assert.ok((await rodar('Não há pendências. Pode enviar para assinatura.')).descarte);
});

// ---- rotas
function api() {
  const fontes = fontesEmMemoria(DIR);
  configurar({ fontes, trilha: trilhaEmMemoria(), relogio: () => AGORA, chamarModelo: iaSimulada({ explicacao: ['Resultado conferido [D1].'], documentos_citados: ['D1'] }) });
  const chamar = async (metodo, caminho, corpo, query) => {
    const r = await handler({ rawPath: caminho, requestContext: { http: { method: metodo } }, queryStringParameters: query, body: corpo ? JSON.stringify(corpo) : undefined });
    return { status: r.statusCode, ...JSON.parse(r.body) };
  };
  return { fontes, chamar };
}

test('envio: recusado com pendência, sem permissão e sem acesso; aceito uma vez e amarrado ao que foi aprovado', async () => {
  const { fontes, chamar } = api();

  // perfil sem acesso não troca o cenário
  assert.equal((await chamar('POST', '/api/cenario', { usuarioId: 'carla.mendes', cenario: 2 })).status, 403);
  await chamar('POST', '/api/cenario', { usuarioId: 'ana.souza', cenario: 2 });
  let r = await chamar('POST', '/api/enviar', { usuarioId: 'ana.souza' });
  assert.equal(r.status, 403);
  assert.match(r.mensagem, /^Envio recusado\. A versão v4 tem pendência: A versão v4 não foi aprovada pelo Jurídico\./);

  await chamar('POST', '/api/cenario', { usuarioId: 'ana.souza', cenario: 1 });
  r = await chamar('POST', '/api/enviar', { usuarioId: 'joao.prado' });
  assert.equal(r.mensagem, 'Envio recusado. João Prado (Compras) consulta, mas não envia. O envio cabe ao Jurídico.');
  r = await chamar('POST', '/api/enviar', { usuarioId: 'carla.mendes' });
  assert.equal(r.mensagem, 'Envio recusado. Carla Mendes (Marketing) não tem acesso à carteira deste contrato.');

  r = await chamar('POST', '/api/enviar', { usuarioId: 'ana.souza' });
  assert.equal(r.status, 200);
  assert.equal(r.mensagem, 'Envio registrado em 05/12/2026 às 17h00. Envio simulado.');
  const envio = JSON.parse((await fontes.ler(CHAVE_REGISTRO(ID))).conteudo).envio;
  assert.equal(envio.versao, 'v3');
  assert.equal(envio.aprovacaoJuridica, 'APJ-2026-0412');
  assert.equal(envio.aprovacaoDeNegocio, 'RC-2026-0931');
  assert.equal(envio.aceiteDaContraparte, 'ACE-01');
  assert.equal(envio.simulado, true);
  assert.deepEqual(envio.signatarios.contratante, ['Otávio Ramos', 'Bruno Lacerda']);

  r = await chamar('POST', '/api/conferir', { usuarioId: 'ana.souza' });
  assert.equal(r.veredito, 'JA_ENVIADO');
  r = await chamar('POST', '/api/enviar', { usuarioId: 'ana.souza' });
  assert.equal(r.mensagem, 'Envio recusado. O contrato já foi enviado para assinatura em 05/12/2026 às 17h00 por Ana Souza.');

  // rodar um teste de novo reinicia o envio
  await chamar('POST', '/api/cenario', { usuarioId: 'ana.souza', cenario: 1 });
  r = await chamar('POST', '/api/conferir', { usuarioId: 'ana.souza' });
  assert.equal(r.veredito, 'LIBERADO');
});

test('perfil sem acesso não recebe dado do contrato em nenhuma rota', async () => {
  const { chamar } = api();
  await chamar('POST', '/api/cenario', { usuarioId: 'ana.souza', cenario: 2 });
  await chamar('POST', '/api/conferir', { usuarioId: 'ana.souza' });
  const conf = await chamar('POST', '/api/conferir', { usuarioId: 'carla.mendes' });
  const estadoCarla = await chamar('GET', '/api/estado', null, { usuarioId: 'carla.mendes' });
  const registro = await chamar('GET', '/api/registro', null, { usuarioId: 'carla.mendes' });
  const docCarla = await chamar('GET', '/api/documento', null, { usuarioId: 'carla.mendes', id: 'D2' });

  assert.equal(conf.veredito, 'SEM_ACESSO');
  assert.equal(conf.explicacao, null);
  assert.equal(estadoCarla.contrato, null);
  assert.equal(docCarla.status, 403);
  assert.deepEqual(registro.atos.map((a) => a.texto), ['Carla Mendes (Marketing) consultou o contrato CTR-2026-0147. Resultado: Consulta não permitida.']);
  for (const corpo of [conf, estadoCarla, registro]) {
    const texto = JSON.stringify(corpo);
    for (const proibido of ['DataPonte', '1.200.000', 'v4', 'Ana Souza (Jurídico) conferiu']) assert.ok(!texto.includes(proibido), proibido);
  }

  // quem tem acesso vê os atos de todos e abre só documento da conferência
  const registroAna = await chamar('GET', '/api/registro', null, { usuarioId: 'ana.souza' });
  assert.ok(registroAna.atos.some((a) => a.texto === 'Ana Souza (Jurídico) alterou o cenário da demonstração: Teste 2.'));
  assert.ok(registroAna.atos.some((a) => a.texto.startsWith('Ana Souza (Jurídico) conferiu o contrato CTR-2026-0147, versão v4. Resultado: Não enviar: há pendência.')));
  const doc = await chamar('GET', '/api/documento', null, { usuarioId: 'ana.souza', id: 'D2' });
  assert.match(doc.conteudo, /Versão 4/);
  assert.equal((await chamar('GET', '/api/documento', null, { usuarioId: 'ana.souza', id: 'D99' })).status, 404);
  // tela ainda mostrando a v3 depois de o cenário mudar: não abre a v4 no lugar
  assert.equal((await chamar('GET', '/api/documento', null, { usuarioId: 'ana.souza', id: 'D2', versao: 'v3' })).status, 409);
});

test('corpo que não é objeto JSON não derruba a API', async () => {
  api();
  for (const body of ['null', '[]', '"x"', '{']) {
    const r = await handler({ rawPath: '/api/conferir', requestContext: { http: { method: 'POST' } }, body });
    assert.equal(JSON.parse(r.body).veredito, 'SEM_ACESSO');
  }
});

test('forma de assinatura fora do cadastro vira pendência', async () => {
  const fontes = fontesEmMemoria(DIR);
  await alterar(fontes, CHAVE_REGISTRO(ID), (c) => { c.assinatura.modalidade = ''; });
  assert.deepEqual((await conferir(fontes)).pendencias.map((p) => p.codigo), ['P-FORMA']);
});

test('leitura de trecho: só documento listado na conferência', async () => {
  const fontes = await cenario2();
  const conferencia = await conferir(fontes);
  const r = await lerTrecho({ fontes, conferencia, documentoId: 'D2', clausula: '9' });
  assert.match(r.trecho, /limitada a 3 \(três\) meses/);
  assert.ok((await lerTrecho({ fontes, conferencia, documentoId: 'D99' })).erro);
  assert.ok((await lerTrecho({ fontes, conferencia, documentoId: 'D4', clausula: '9' })).erro);
  assert.ok((await lerTrecho({ fontes, conferencia, documentoId: 'D2', clausula: '77' })).erro);
});
