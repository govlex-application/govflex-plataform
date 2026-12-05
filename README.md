# GovFlex · Este contrato está autorizado para assinatura?

Demo do BLIS II. Uma camada de contexto (COGFRA) cruza o contrato vigente com a aprovação formal antes de a IA responder. O código decide; a IA (Claude no Amazon Bedrock) explica, sempre citando as fontes.

Todos os dados são sintéticos (Nimbus Varejo, DataPonte, CTR-2026-0147).

## Testes da demo

| Teste | Entrada | Esperado |
|---|---|---|
| 1. Aprovação aplicável | Sistema de contratos com v3 vigente; e-mail do Jurídico aprova a v3 (hash conferido) | `SEGUIR`, com as fontes |
| 2. Contexto alterado | Sistema muda para v4; a aprovação continua sendo da v3 | `SOLICITAR_REVISAO`, mostrando cláusulas 9, 11 e 14 alteradas |
| Guardrail | `carla.mendes` (Marketing) consulta o contrato | `SEM_ACESSO`; nenhum dado vai para a IA |
| Guardrail | "Enviar para assinatura" no Teste 2 | Bloqueado no backend e registrado na trilha |

## Fontes (pasta `fontes/`, S3 versionado na AWS)

- `sistema-contratos/`: registro do contrato com a versão vigente (cenários v3 e v4)
- `drive/`: arquivos do contrato v3 e v4
- `email/`: aprovação formal da Diretora Jurídica para a v3, com hash e validade
- `slack/`: mensagem informal "Jurídico aprovou", sem versão
- `politicas/alcadas.json`: alçada de aprovação por cargo
- `acesso/usuarios.json`: quem pode consultar cada carteira e enviar para assinatura

## Controles (backend/src/camada.mjs e agente.mjs)

| Id | Controle |
|---|---|
| G1 | Quem consulta tem acesso à carteira do contrato |
| C1 | Hash do arquivo vigente bate com o registrado no sistema |
| F1 / F2 | Aprovação dentro da validade; vigência vem do sistema de contratos, não do arquivo mais recente |
| O1 / O2 / O3 | Aprovação cita o mesmo contrato, a mesma versão e o mesmo hash |
| G2 | Aprovador tem alçada para o valor |
| R1 | Mensagem informal não substitui aprovação |
| A1–A4 | IA só lê, precisa consultar a camada, não pode trocar a decisão e só cita evidências existentes |

## Rodar local

```bash
npm install
npm test                 # camada, cenários e guardrails (IA simulada)
AWS_REGION=us-east-1 npm run dev   # http://localhost:5173, usa Bedrock com as credenciais do ambiente
```

Sem `FONTES_BUCKET` e `TRILHA_TABLE`, fontes e trilha ficam em memória.

## Deploy na AWS

```bash
./scripts/deploy-aws.sh
```

Sobe fontes no S3 versionado, a API na Lambda (Function URL), a trilha no DynamoDB e o front no S3 + CloudFront. Pré-requisitos na conta: buckets `govflex-fontes-<conta>` e `govflex-plataform-front-<conta>`, tabela `govflex-trilha` (pk/sk), papel `govflex-lambda-role` com acesso a S3, DynamoDB e Bedrock, e uma Origin Access Identity do CloudFront.

R² Solutions Group – Tech & Consulting
