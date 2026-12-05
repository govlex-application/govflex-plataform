# Tela de consulta GovLex: contrato com a API

Proposta do frontend para alinhar com o backend (Caio). Enquanto a API não existe, a tela roda em **modo simulado** com os dados de `mock.js`.

## Como trocar o mock pela API

Um único ponto: em `frontend/consulta/fonte.js`, mude `export const MODO = 'simulado'` para `'api'`. O painel de simulação some e a tela passa a chamar as rotas abaixo, no mesmo domínio (`/api/*`, como o CloudFront e o `dev/servidor.mjs` já fazem). Se os caminhos finais forem outros, ajuste o objeto `API` no mesmo arquivo.

## Regras

- A tela não decide permissão nem aprovação. Ela mostra `resultado`, `titulo`, `resumo` e `evidencias` exatamente como vierem.
- A identidade vem da sessão autenticada no backend (cookie ou cabeçalho definido pelo Rafa). A tela **não envia** `usuarioId`.
- O backend só devolve evidências que o perfil pode ver. Para `SEM_EVIDENCIA`, `evidencias` deve ser `[]` e nenhum texto pode citar título, quantidade ou existência de fontes restritas. A tela ignora `evidencias` nesse estado de qualquer forma.
- Textos em português claro, sem travessões e sem promessa de certeza jurídica (ROADMAP, princípio 9).

## GET /api/sessao

Perfil ativo da sessão.

```json
{ "perfil": { "nome": "Ana Souza", "area": "Jurídico" } }
```

| Campo | Tipo | Obrigatório |
|---|---|---|
| `perfil.nome` | string | sim |
| `perfil.area` | string | não |

`401` ou `403`: a tela mostra "Sessão não identificada".

## POST /api/consulta

Requisição:

```json
{ "pergunta": "O contrato do fornecedor Alfa pode seguir para assinatura?" }
```

`pergunta`: string, até 500 caracteres.

Resposta `200`:

```json
{
  "consultaId": "c-2026-12-05-0001",
  "resultado": "PRECISA_REVISAO",
  "titulo": "Contrato v3. Aprovação v2.",
  "resumo": "A aprovação encontrada é da versão v2 e não vale para a versão vigente, que é a v3.",
  "proximoPasso": "Peça ao Jurídico a aprovação da versão v3 antes de enviar para assinatura.",
  "evidencias": [
    {
      "id": "ev-cadastro-v3",
      "fonte": "Cadastro de contratos",
      "versao": "v3",
      "trecho": "Contrato CTR-2026-0201, fornecedor Alfa Serviços Digitais Ltda. Versão vigente: v3.",
      "link": "https://.../cadastro/CTR-2026-0201"
    }
  ]
}
```

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `resultado` | `APROVACAO_CONFIRMADA` \| `PRECISA_REVISAO` \| `SEM_EVIDENCIA` | sim | Outro valor vira erro na tela ("Resultado não reconhecido"). |
| `titulo` | string | recomendado | Frase curta em destaque no card de resposta. |
| `resumo` | string | recomendado | Uma ou duas frases. |
| `proximoPasso` | string | não | Orientação ao usuário. |
| `consultaId` | string | recomendado | Mostrado como referência da trilha. |
| `evidencias[]` | lista | sim (pode ser vazia) | Só fontes autorizadas para o perfil. |
| `evidencias[].fonte` | string | sim | Nome da fonte. Sem ele o card não aparece. |
| `evidencias[].trecho` | string | sim | Trecho citado. Sem ele o card não aparece. |
| `evidencias[].versao` | string | sim | Se faltar, o card aparece sem a etiqueta de versão. |
| `evidencias[].link` | URL `https` | sim | Se faltar ou não for http(s), o card aparece sem o botão "Ver fonte". Use URL temporária gerada após autorização. |
| `evidencias[].id` | string | não | |

Erros: `401`/`403` mostram "Sessão não identificada"; `5xx`, falha de rede ou mais de 30 s mostram o estado de erro de conexão com "Tentar de novo"; outros `4xx` e JSON inválido mostram "Não foi possível concluir a consulta".

## Equivalência com a demo atual (`/api/perguntar`)

Se for mais rápido reaproveitar a rota existente, dá para converter no `fonte.js`: `SEGUIR` → `APROVACAO_CONFIRMADA`, `SOLICITAR_REVISAO` → `PRECISA_REVISAO`, `SEM_ACESSO` → `SEM_EVIDENCIA`. A rota atual, porém, recebe `usuarioId` do cliente e devolve campos internos dos controles; o formato acima evita os dois.

## Cenários simulados (`mock.js`)

| Cenário | Perfil | `resultado` |
|---|---|---|
| Cadastro v3 + aprovação v3 | Ana Souza, Jurídico | `APROVACAO_CONFIRMADA` |
| Cadastro v3 + aprovação v2 | Ana Souza, Jurídico | `PRECISA_REVISAO` |
| Perfil sem evidência disponível | Carla Mendes, Marketing | `SEM_EVIDENCIA` |

O painel de simulação também liga um erro de conexão para testar esse estado. A troca de perfil ali é só simulação local, não controle de acesso.
