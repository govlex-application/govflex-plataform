# Validação da entrega

Data: 05/12/2026.

## Backend

npm test: 21 testes cobrem os cenários originais e o fluxo novo, incluindo PDF com texto e DOCX. A execução local usa Node.js 24. O CI usa Node.js 22.

Os testes usam memória isolada e IA simulada. Há testes que forçam falha do modelo e citação inventada. Nenhum teste local comprova resposta real do Bedrock, configuração de S3 ou autenticação de uma organização.

## Interface

Conferência pelo navegador integrado, no servidor local:

1. Ana entrou e carregou o exemplo fictício.
2. A comparação mostrou os trechos de referência e da nova minuta.
3. Ana registrou decisões nas alterações e solicitou aprovação.
4. Marina aprovou a versão e registrou o encaminhamento.
5. O botão de encaminhamento ficou bloqueado após o registro.
6. Carla entrou e recebeu uma carteira vazia. A interface retirou o contrato anterior da tela.

Os dois testes Playwright estão em tests/e2e/. O macOS bloqueou a abertura do Chromium iniciado pelo terminal, com erro de permissão do serviço MachPortRendezvous. A conferência acima usou o navegador integrado, que abriu a aplicação. A execução automatizada completa fica no workflow Verificar GovFlex.

## Requisitos ainda sem validação

- Chamada real ao modelo e permissões do Bedrock.
- Provedor corporativo e perfis autorizados da organização.
- S3 condicional, permissões e recuperação no ambiente AWS.
- Processamento de contratos com estrutura complexa e corpus revisado por advogados.
- Retenção, exclusão, antimalware, limites distribuídos e auditoria externa.

O README descreve esses requisitos. A aprovação simulada demonstra o fluxo e não substitui a autorização de uma empresa.
