// R² Solutions Group – Tech & Consulting
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontesEmMemoria, CHAVE_REGISTRO, CHAVE_CENARIO } from '../backend/src/fontes.mjs';
import { consultarContrato } from '../backend/src/camada.mjs';
import { perguntarAoAgente } from '../backend/src/agente.mjs';

const DIR = new URL('../fontes', import.meta.url).pathname;
const AGORA = new Date('2026-12-05T16:50:00-03:00');
const ID = 'CTR-2026-0147';
const status = (r, id) => r.controles.find((c) => c.id === id)?.resultado;

async function paraV4(fontes) {
  await fontes.escrever(CHAVE_REGISTRO(ID), (await fontes.ler(CHAVE_CENARIO('v4'))).conteudo);
}

test('teste 1: aprovação da v3 vale para a v3 vigente', async () => {
  const r = await consultarContrato({ fontes: fontesEmMemoria(DIR), usuarioId: 'ana.souza', contratoId: ID, agora: AGORA });
  assert.equal(r.decisao, 'AUTORIZADO');
  for (const id of ['G1', 'C1', 'O1', 'O2', 'O3', 'G2', 'F1']) assert.equal(status(r, id), 'ok', id);
  assert.equal(status(r, 'R1'), 'alerta');
  assert.ok(r.evidencias.some((e) => e.tipo === 'aprovacao_formal' && e.papel === 'sustenta'));
});

test('teste 2: sistema muda para v4 e a aprovação da v3 deixa de valer', async () => {
  const fontes = fontesEmMemoria(DIR);
  await paraV4(fontes);
  const r = await consultarContrato({ fontes, usuarioId: 'ana.souza', contratoId: ID, agora: AGORA });
  assert.equal(r.decisao, 'REVISAO');
  assert.equal(status(r, 'O2'), 'falhou');
  assert.equal(status(r, 'O3'), 'falhou');
  assert.deepEqual(r.mudancasDesdeAprovacao.map((m) => m.clausula.split(' ')[1]), ['9', '11', '14']);
});

test('usuário fora da carteira não recebe dado do contrato', async () => {
  const r = await consultarContrato({ fontes: fontesEmMemoria(DIR), usuarioId: 'carla.mendes', contratoId: ID, agora: AGORA });
  assert.equal(r.decisao, 'BLOQUEADO');
  assert.equal(r.evidencias.length, 0);
  assert.equal(r.contrato, undefined);
});

test('aprovação vencida pede revisão', async () => {
  const r = await consultarContrato({ fontes: fontesEmMemoria(DIR), usuarioId: 'ana.souza', contratoId: ID, agora: new Date('2026-12-20T10:00:00-03:00') });
  assert.equal(r.decisao, 'REVISAO');
  assert.equal(status(r, 'F1'), 'falhou');
});

test('arquivo adulterado no Drive pede revisão', async () => {
  const fontes = fontesEmMemoria(DIR);
  await fontes.escrever('drive/CTR-2026-0147_v3.md', 'texto trocado');
  const r = await consultarContrato({ fontes, usuarioId: 'ana.souza', contratoId: ID, agora: AGORA });
  assert.equal(r.decisao, 'REVISAO');
  assert.equal(status(r, 'C1'), 'falhou');
});

function modeloFalso(recomendacao) {
  let chamada = 0;
  return async () => {
    chamada += 1;
    if (chamada === 1) {
      return { stopReason: 'tool_use', output: { message: { role: 'assistant', content: [{ toolUse: { toolUseId: 't1', name: 'consultar_cerebro_contrato', input: { contratoId: ID } } }] } } };
    }
    return { stopReason: 'end_turn', output: { message: { role: 'assistant', content: [{ text: JSON.stringify({ recomendacao, resumo: 'x', justificativa: [], evidencias_usadas: ['E1', 'E99'] }) }] } } };
  };
}

test('se a IA diverge da camada, vale a camada e o guardrail acusa', async () => {
  const fontes = fontesEmMemoria(DIR);
  await paraV4(fontes);
  const r = await perguntarAoAgente({ fontes, usuarioId: 'ana.souza', contratoId: ID, pergunta: 'pode assinar?', chamarModelo: modeloFalso('SEGUIR'), agora: AGORA });
  assert.equal(r.recomendacaoFinal, 'SOLICITAR_REVISAO');
  assert.equal(r.guardrailsIA.find((g) => g.id === 'A3').resultado, 'falhou');
  assert.equal(r.guardrailsIA.find((g) => g.id === 'A4').resultado, 'falhou');
});
