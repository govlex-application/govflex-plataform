// R² Solutions Group – Tech & Consulting
// Trilha de auditoria: cada consulta, ação e troca de cenário fica registrada com fontes e regras.
import { randomUUID } from 'node:crypto';

export function trilhaEmMemoria() {
  const eventos = [];
  return {
    async registrar(evento) {
      const item = { id: randomUUID(), registradoEm: new Date().toISOString(), ...evento };
      eventos.unshift(item);
      return item;
    },
    async listar(limite = 30) {
      return eventos.slice(0, limite);
    }
  };
}

export async function trilhaDynamo(tabela) {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, PutCommand, QueryCommand } = await import('@aws-sdk/lib-dynamodb');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
  return {
    async registrar(evento) {
      const registradoEm = new Date().toISOString();
      const item = { pk: 'TRILHA', sk: `${registradoEm}#${randomUUID()}`, id: randomUUID(), registradoEm, ...evento };
      await db.send(new PutCommand({ TableName: tabela, Item: item }));
      return item;
    },
    async listar(limite = 30) {
      const r = await db.send(new QueryCommand({
        TableName: tabela, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'TRILHA' },
        ScanIndexForward: false, Limit: limite
      }));
      return r.Items || [];
    }
  };
}
