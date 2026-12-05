# GovFlex · Este contrato pode ser enviado para assinatura?

O GovFlex confere se as condições de envio da política POL-JUR-007 estão cumpridas para a versão final da minuta. A regra decide em código e escreve o veredito, as pendências e as providências. A IA (Claude no Amazon Bedrock) só reescreve o resultado em linguagem simples; se contrariar o veredito, a explicação é descartada.

Não é parecer jurídico e não substitui a aprovação do Jurídico. Todos os dados são fictícios (Nimbus Varejo, DataPonte, CTR-2026-0147) e não há login: o perfil é escolhido num seletor.

## Testes da demo

| Teste | Cenário | Resultado |
|---|---|---|
| 1 | Versão final v3, registrada e aprovada pelo Jurídico, com aprovação de negócio, aceite da contraparte e signatários com poderes | `LIBERADO`: "Liberado para envio à assinatura" |
| 2 | A versão final passa a ser a v4, registrada por Compras; a aprovação do Jurídico continua sendo da v3 | `PENDENTE`: "Não enviar: há pendência", com duas pendências, providência e responsável |
| Acesso | Carla Mendes (Marketing) consulta | `SEM_ACESSO`: nenhum dado do contrato na tela, na API ou no registro |
| Envio | "Enviar para assinatura" | Só com `LIBERADO` e perfil do Jurídico. A conferência roda de novo no servidor |

Com pendência, o botão de envio fica desabilitado na tela. O bloqueio no servidor é coberto por `tests/camada.test.mjs`.

## Vereditos

`SEM_ACESSO`, `NAO_LOCALIZADO`, `RETIDO` (arquivo não confere com o cadastro), `JA_ENVIADO`, `PENDENTE` e `LIBERADO`, nessa ordem de precedência.

## Verificações (backend/src/camada.mjs)

| Grupo | Id | O que confere |
|---|---|---|
| Acesso | A1, A2 | Perfil tem a carteira do contrato; perfil pode enviar |
| Minuta | M1–M4 | Arquivo confere com o cadastro; versão final registrada pelo Jurídico; sem versão posterior em aberto; partes e valor iguais ao cadastro |
| Aprovação do Jurídico | J1–J5 | Aprovação registrada no fluxo; é da versão final (versão e código de integridade); alçada; validade; sem ressalva pendente |
| Negócio e contraparte | N1, K1 | Aprovação de negócio e orçamentária; aceite da contraparte à versão final |
| Signatários | R1–R3 | Poderes de representação das duas partes; forma de assinatura definida no cadastro e na minuta |
| Informativo | I1 | Mensagens informais sobre aprovação: aparecem, mas não entram no veredito |

A IA tem duas ferramentas de leitura: `conferir_envio_para_assinatura` e `ler_trecho_de_documento` (trecho literal de minuta listada na conferência). Não recebe e-mails nem o texto de mensagens informais. Não existe ferramenta de envio ou de alteração.

## Fontes (pasta `fontes/`, S3 versionado na AWS)

- `politicas/`: POL-JUR-007 (condições de envio, alçadas jurídicas, quem registra a versão final) e POL-FIN-003 (alçadas de despesa)
- `aprovacoes/juridico/` e `aprovacoes/negocio/`: registros de aprovação. E-mail e Slack não valem como aprovação
- `poderes/`: poderes de representação da Nimbus e da DataPonte
- `drive/`: minutas v3 e v4
- `email/`: cópia da notificação de aprovação
- `acesso/usuarios.json`: perfis, carteiras e permissão de envio
- `cenarios/1` e `cenarios/2`: fontes que mudam com o cenário (cadastro do contrato, índice do Drive, aceites da contraparte, Slack). Trocar o cenário copia todas para a chave ativa e reinicia o envio

Os códigos de integridade (SHA-256) são calculados sobre as minutas. Editar `fontes/drive/*.md` exige atualizar os códigos no cadastro, na aprovação e nos aceites.

A aprovação fictícia do Jurídico vale até 15/12/2026. Para apresentar depois disso, ajuste as datas das fontes.

A especificação que orientou esta versão veio de uma revisão jurídica do app: pergunta, vocabulário, vereditos, verificações e textos de tela.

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
