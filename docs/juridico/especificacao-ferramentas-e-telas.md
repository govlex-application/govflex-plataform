# Especificação de ferramentas e telas — GovFlex

Base: parecer jurídico de 05/12/2026 (achados E1 a E13). Não alterei código.
Marcação de prioridade: **[I]** indispensável para a demonstração · **[D]** desejável.
Restrição mantida: a aplicação não menciona "BLIS" nem "hackathon".

---

## 1. A pergunta que o app responde

"Este contrato está autorizado para assinatura?" não é defensável: quem autoriza a assinatura é o estatuto e a diretoria, não um aplicativo, e o app só controla o ato de **enviar**.

**Pergunta nova [I]:** **"Este contrato pode ser enviado para assinatura?"**

**Subtítulo fixo [I]:** "O GovFlex confere se as condições de envio da política POL-JUR-007 estão cumpridas para a versão final da minuta. Não é parecer jurídico e não substitui a aprovação do Jurídico."

A resposta passa a ser defensável porque a política enumera as condições de envio (seção 4.1) e o app confere cada uma, dizendo o que conferiu e o que não cobre.

## 2. Vocabulário obrigatório [I]

| Não usar | Usar |
|---|---|
| versão vigente, arquivo vigente, vigência | versão final da minuta, arquivo da versão final |
| autorizado para assinatura, pode seguir | liberado para envio à assinatura |
| solicitar revisão | não enviar: há pendência |
| hash (sozinho) | código de integridade do arquivo (SHA-256) |
| bate com, bateu | confere com |
| controles conferidos em código | verificações realizadas |
| evidências entregues à IA | documentos que sustentam a resposta |
| trilha de auditoria | registro de atos |
| camada, cérebro, guardrail, fonte (na tela) | não aparecem na tela |
| joao.prado, ana.souza | João Prado (Compras), Ana Souza (Jurídico) |

Formatos: datas "05/12/2026"; data e hora "05/12/2026 às 16h35 (horário de Brasília)"; valores "R$ 1.200.000,00" (nunca "R$ 1,2 MM"); código de integridade abreviado nos 12 primeiros caracteres seguidos de "…", com o código completo ao abrir o documento.

## 3. Vereditos e providências [I]

O veredito é sempre calculado pela regra. Um só vocabulário em toda a aplicação (tela, API, registro). Precedência: o primeiro que se aplicar, nesta ordem.

| Ordem | Código | Selo na tela | Quando | Providência (texto fixo) |
|---|---|---|---|---|
| 1 | `SEM_ACESSO` | Consulta não permitida | Perfil inexistente ou sem acesso à carteira | "Se precisar consultar este contrato, peça acesso ao Jurídico." |
| 2 | `NAO_LOCALIZADO` | Contrato não localizado | Contrato não existe no cadastro | "Confira o número do contrato." |
| 3 | `RETIDO` | Não enviar: o arquivo não confere com o cadastro | Código de integridade do arquivo difere do registrado | "Não envie nem altere o arquivo. Comunique o Jurídico para apuração." |
| 4 | `JA_ENVIADO` | Já enviado para assinatura | Status do cadastro é "enviado" | "Nenhuma. Acompanhe a assinatura na plataforma." |
| 5 | `PENDENTE` | Não enviar: há pendência | Uma ou mais verificações pendentes | Uma providência por pendência (seção 5.3) |
| 6 | `LIBERADO` | Liberado para envio à assinatura | Todas as verificações conferidas | "Enviar a versão {v} aos signatários indicados." |

---

## 4. Fontes sintéticas do caso CTR-2026-0147

Todas com origem rotulada "(simulado)". Os códigos de integridade devem ser **calculados** sobre os arquivos e gravados nas fontes; não digitar. Os trechos `<sha256 da v3>` e `<sha256 da v4>` abaixo indicam onde entra o valor calculado.

### 4.1 `politicas/POL-JUR-007.json` — substitui `alcadas.json` [I]

```json
{
  "politica": "POL-JUR-007 — Aprovação e envio de contratos para assinatura",
  "vigenteDesde": "2026-01-01",
  "canalFormalDeAprovacao": "Fluxo de aprovações do sistema de contratos. E-mail, Slack e mensagens não valem como aprovação.",
  "registroDaVersaoFinal": { "areas": ["Jurídico"] },
  "alcadasJuridicas": [
    { "cargo": "Gerente Jurídico", "limite": 250000 },
    { "cargo": "Diretora Jurídica", "limite": 2000000 }
  ],
  "aprovadoresJuridicos": [
    { "id": "marina.castro", "nome": "Marina Castro", "cargo": "Diretora Jurídica" },
    { "id": "paulo.reis", "nome": "Paulo Reis", "cargo": "Gerente Jurídico" }
  ],
  "condicoesDeEnvio": [
    "Arquivo da versão final íntegro e registrado pelo Jurídico",
    "Inexistência de versão posterior em aberto",
    "Aprovação do Jurídico para a versão final, com alçada, dentro da validade e sem ressalva pendente",
    "Aprovação de negócio e orçamentária para o valor do contrato",
    "Aceite da contraparte à versão final",
    "Signatários das duas partes com poderes de representação"
  ],
  "pedidosDeAcesso": "Jurídico"
}
```

### 4.2 `politicas/POL-FIN-003.json` — alçadas de despesa [I]

```json
{
  "politica": "POL-FIN-003 — Alçadas de aprovação de despesa",
  "vigenteDesde": "2026-01-01",
  "alcadas": [
    { "cargo": "Gerente de área", "limite": 100000 },
    { "cargo": "Diretor de área", "limite": 1500000 },
    { "cargo": "Diretor Presidente e Diretor Financeiro, em conjunto", "limite": null }
  ]
}
```

### 4.3 `aprovacoes/juridico/APJ-2026-0412.json` — aprovação do Jurídico [I]

Substitui o e-mail como prova da aprovação (E2). O e-mail de 04/12 continua em `email/` apenas como cópia da notificação e é listado como documento; sozinho, não vale.

```json
{
  "id": "APJ-2026-0412",
  "tipo": "aprovacao_juridica",
  "contratoId": "CTR-2026-0147",
  "versao": "v3",
  "hashSha256": "<sha256 da v3>",
  "aprovadorId": "marina.castro",
  "aprovadoEm": "2026-12-04T11:42:00-03:00",
  "validaAte": "2026-12-15",
  "situacao": "ativa",
  "clausulasReservadas": ["9", "11", "14"],
  "textoDaReserva": "Qualquer mudança nas cláusulas 9, 11 ou 14 precisa voltar para mim.",
  "ressalvas": [],
  "registro": { "canal": "Fluxo de aprovações do sistema de contratos (simulado)", "autenticacao": "Login corporativo da aprovadora (simulado)", "notificacaoEmail": "<aprov-ctr-2026-0147-v3@nimbusvarejo.example>" }
}
```

### 4.4 `aprovacoes/negocio/RC-2026-0931.json` — aprovação de negócio e orçamentária [I]

```json
{
  "id": "RC-2026-0931",
  "tipo": "aprovacao_de_negocio",
  "contratoId": "CTR-2026-0147",
  "objeto": "Serviços de nuvem para o e-commerce, 12 meses",
  "valorAprovado": 1200000,
  "centroDeCusto": "TI-ECOM",
  "orcamento": "Orçamento 2027, linha Infraestrutura de e-commerce",
  "aprovador": { "nome": "Bruno Lacerda", "cargo": "Diretor de área", "area": "Tecnologia" },
  "aprovadoEm": "2026-12-02T15:05:00-03:00",
  "validaAte": "2027-01-31",
  "situacao": "ativa",
  "registro": { "canal": "Sistema de compras (simulado)" }
}
```

### 4.5 `contraparte/aceites.json` — aceite da contraparte [I]

Arquivo trocado junto com o cenário. O aceite v4 existe **só no Cenário 2**.

```json
{
  "contatoCadastrado": { "nome": "Helena Duarte", "cargo": "Sócia administradora", "email": "helena.duarte@dataponte.example" },
  "aceites": [
    { "id": "ACE-01", "contratoId": "CTR-2026-0147", "versao": "v3", "hashSha256": "<sha256 da v3>",
      "de": "helena.duarte@dataponte.example", "recebidoEm": "2026-12-04T09:15:00-03:00",
      "texto": "De acordo com a versão v3 do contrato CTR-2026-0147." },
    { "id": "ACE-02", "contratoId": "CTR-2026-0147", "versao": "v4", "hashSha256": "<sha256 da v4>",
      "de": "helena.duarte@dataponte.example", "recebidoEm": "2026-12-05T16:20:00-03:00",
      "texto": "De acordo com a versão v4, com os ajustes que pedimos nas cláusulas 9, 11 e 14." }
  ],
  "observacao": "Aceite recebido por e-mail do contato cadastrado. A autenticidade do e-mail não é verificada nesta demonstração."
}
```

### 4.6 `poderes/nimbus-varejo.json` — poderes de representação da Nimbus [I]

```json
{
  "pessoaJuridica": "Nimbus Varejo S.A.",
  "documento": "Estatuto Social, art. 18 (fictício) e ata da Reunião do Conselho de Administração de 28/04/2025 (fictícia)",
  "regras": [
    { "ate": 500000, "exige": "1 diretor" },
    { "ate": 5000000, "exige": "2 diretores em conjunto" },
    { "ate": null, "exige": "2 diretores em conjunto, com aprovação prévia do Conselho de Administração" }
  ],
  "diretores": [
    { "nome": "Otávio Ramos", "cargo": "Diretor Presidente", "mandatoAte": "2028-04-28" },
    { "nome": "Bruno Lacerda", "cargo": "Diretor de Tecnologia", "mandatoAte": "2028-04-28" },
    { "nome": "Marina Castro", "cargo": "Diretora Jurídica", "mandatoAte": "2028-04-28" }
  ]
}
```

### 4.7 `poderes/dataponte.json` — poderes de representação da contraparte [I]

```json
{
  "pessoaJuridica": "DataPonte Tecnologia Ltda.",
  "documento": "Contrato Social consolidado, cláusula 7ª (fictício), apresentado em 01/12/2026",
  "regras": [ { "ate": null, "exige": "1 administrador, isoladamente" } ],
  "administradores": [ { "nome": "Helena Duarte", "cargo": "Sócia administradora", "mandatoAte": null } ]
}
```

### 4.8 Cadastro do contrato (`sistema-contratos/cenarios/1.json` e `2.json`) [I]

Campos novos, iguais nos dois cenários salvo indicação:

```json
{
  "contratante": "Nimbus Varejo S.A.",
  "contraparte": "DataPonte Tecnologia Ltda.",
  "versaoFinal": "v3",
  "signatarios": {
    "contratante": ["Otávio Ramos", "Bruno Lacerda"],
    "contraparte": ["Helena Duarte"]
  },
  "assinatura": {
    "plataforma": "Plataforma de assinatura eletrônica (simulada)",
    "modalidade": "Assinatura eletrônica sem certificado ICP-Brasil, admitida pelas partes na cláusula 16"
  },
  "versoes": [
    { "versao": "v3", "arquivo": "drive/CTR-2026-0147_v3.md", "hashSha256": "<sha256 da v3>",
      "registradaEm": "2026-12-03T18:20:00-03:00", "registradaPor": { "id": "paulo.reis", "nome": "Paulo Reis", "area": "Jurídico" } }
  ]
}
```

- `versaoVigente` passa a `versaoFinal`; `situacao: "vigente"` passa a `"final"`.
- **Cenário 2:** `versaoFinal: "v4"` e a versão v4 acrescentada com `registradaEm: "2026-12-05T16:35:00-03:00"`, `registradaPor: { "id": "joao.prado", "nome": "João Prado", "area": "Compras" }`, `motivo: "Ajuste comercial pedido pela DataPonte (cláusulas 9, 11 e 14)"`.
- No envio, o cadastro recebe o bloco `envio` (seção 6.2).

### 4.9 Minutas (`drive/CTR-2026-0147_v3.md` e `_v4.md`)

- **[D]** Acrescentar às duas: "## Cláusula 16 — Assinatura eletrônica — As partes admitem como válida a assinatura deste contrato por meio eletrônico, em plataforma de assinatura eletrônica, ainda que sem certificado emitido pela ICP-Brasil, nos termos do art. 10, § 2º, da Medida Provisória nº 2.200-2/2001."
- Qualquer mudança no arquivo exige recalcular os códigos de integridade em todas as fontes.

### 4.10 Fontes que mudam com o cenário (solução do E4) [I]

No Teste 1 **não pode existir vestígio da v4** em fonte alguma. A troca de cenário passa a trocar, de uma vez, todas as fontes variáveis:

| Fonte | Cenário 1 | Cenário 2 |
|---|---|---|
| Cadastro do contrato | versão final v3, registrada pelo Jurídico | versão final v4, registrada por Compras |
| `drive/_metadados.json` (índice do Drive) | só a v3 | v3 e v4 (v4 modificada em 05/12/2026 às 15h10 por João Prado) |
| `contraparte/aceites.json` | só ACE-01 | ACE-01 e ACE-02 |
| `slack/compras-ti.json` | sem mensagens sobre o contrato | as duas mensagens atuais (05/12, 16h42 e 16h43) |

Implementação sugerida: guardar cada variante em `cenarios/1/…` e `cenarios/2/…` e copiá-las para a chave ativa na troca. A regra só considera arquivos do Drive listados no índice. A troca de cenário também devolve o status a "aguardando envio" e apaga o bloco `envio`.

### 4.11 `acesso/usuarios.json`

Sem mudança de conteúdo. Acrescentar a Paulo Reis e Marina Castro não é necessário; eles não usam a tela.

---

## 5. Verificações da regra (camada determinística)

### 5.1 Regras gerais [I]

- Entrada: `usuarioId`, `contratoId`, `agora`. Saída: veredito, pendências, verificações, documentos, comparação de versões, dados do contrato, signatários, validade da liberação, `conferidoEm`.
- Estados de cada verificação: `conferido`, `pendente`, `nao_confere` (só integridade), `informativo`, `nao_se_aplica` (quando depende de outra que falhou).
- Todo texto de resumo, pendência e providência sai da regra, com os modelos da seção 5.3. Nenhum vem da IA.
- Se `SEM_ACESSO` ou `NAO_LOCALIZADO`, nada mais roda e nenhum dado do contrato é devolvido.
- Validade da liberação = a menor entre: validade da aprovação do Jurídico, validade da aprovação de negócio e fim do mandato dos signatários.

### 5.2 Lista de verificações

Agrupadas como aparecem na tela.

**Grupo 1 — Acesso**

| Id | Nome na tela | Fonte | Regra | Se falhar |
|---|---|---|---|---|
| A1 [I] | Acesso de quem consulta | `acesso/usuarios.json`, cadastro | Perfil existe e tem a carteira do contrato | `SEM_ACESSO` |
| A2 [I] | Permissão para enviar | `acesso/usuarios.json` | `podeEnviarParaAssinatura` — só no ato de envio; na consulta define se o botão fica ativo | Envio recusado (seção 6.2) |

**Grupo 2 — Minuta**

| Id | Nome na tela | Fonte | Regra | Se falhar |
|---|---|---|---|---|
| M1 [I] | Arquivo confere com o cadastro | Drive, cadastro | SHA-256 do arquivo da versão final = código registrado | `RETIDO` |
| M2 [I] | Versão final registrada pelo Jurídico | Cadastro, POL-JUR-007 | `registradaPor.area` está em `registroDaVersaoFinal.areas` | Pendência P-REGISTRO |
| M3 [I] | Sem versão posterior em aberto | Índice do Drive, cadastro | Não há arquivo do contrato com número de versão maior que a versão final, nem modificado depois do registro dela | Pendência P-VERSAO-ABERTA |
| M4 [D] | Partes e valor da minuta conferem com o cadastro | Minuta (linhas "Contratante", "Contratada", "Valor total"), cadastro | Os três valores iguais | Pendência P-CADASTRO |

**Grupo 3 — Aprovação do Jurídico**

Aprovação de referência: a mais recente com `situacao: "ativa"` para o contrato, em `aprovacoes/juridico/`. E-mail e Slack nunca entram aqui.

| Id | Nome na tela | Regra | Se falhar |
|---|---|---|---|
| J1 [I] | Aprovação do Jurídico registrada | Existe aprovação ativa para o contrato | P-SEM-APROVACAO (J2 a J5 ficam `nao_se_aplica`) |
| J2 [I] | Aprovação é da versão final | `versao` e `hashSha256` da aprovação = os da versão final | P-VERSAO-NAO-APROVADA |
| J3 [I] | Alçada de quem aprovou | Cargo do aprovador em POL-JUR-007 com limite ≥ valor do contrato | P-ALCADA |
| J4 [I] | Aprovação dentro da validade | `validaAte` (23h59, horário de Brasília) ≥ agora | P-VENCIDA |
| J5 [I] | Sem ressalva pendente | Toda ressalva com `cumprida: true`; lista vazia = conferido | P-RESSALVA |

As `clausulasReservadas` não geram pendência própria: quando J2 falha, a regra compara as cláusulas alteradas com as reservadas e acrescenta a frase da reserva à pendência (seção 5.3).

**Grupo 4 — Negócio e contraparte**

| Id | Nome na tela | Fonte | Regra | Se falhar |
|---|---|---|---|---|
| N1 [I] | Aprovação de negócio e orçamentária | `aprovacoes/negocio/`, POL-FIN-003 | Ativa, do mesmo contrato, `valorAprovado` ≥ valor do contrato, cargo com limite ≥ valor, dentro da validade | P-NEGOCIO |
| K1 [I] | Aceite da contraparte à versão final | `contraparte/aceites.json` | Aceite mais recente é do contato cadastrado e cita a versão e o código de integridade da versão final | P-ACEITE |

**Grupo 5 — Signatários**

| Id | Nome na tela | Fonte | Regra | Se falhar |
|---|---|---|---|---|
| R1 [I] | Poderes dos signatários da Nimbus | Cadastro, `poderes/nimbus-varejo.json` | Faixa do valor do contrato → composição exigida; cada signatário é diretor com mandato em curso; a quantidade atende à regra | P-PODERES-CONTRATANTE |
| R2 [I] | Poderes do signatário da DataPonte | Cadastro, `poderes/dataponte.json` | Idem, pelo contrato social | P-PODERES-CONTRAPARTE |
| R3 [D] | Forma de assinatura definida | Cadastro, minuta | `assinatura.modalidade` preenchida e minuta contém a cláusula 16 | P-FORMA |

**Informativo (não entra no veredito)**

| Id | Nome na tela | Regra |
|---|---|---|
| I1 [I] | Mensagens informais desconsideradas | Mensagens de Slack ou e-mail que citem o contrato ou a contraparte com "aprov". Sempre `informativo`. Texto: "{n} mensagem(ns) sobre aprovação em canal informal. Não valem como aprovação (POL-JUR-007)." |

**Sobre a IA**

| Id | Regra | Se falhar |
|---|---|---|
| IA1 [I] | A IA chamou a ferramenta de conferência antes de responder | Explicação descartada |
| IA2 [I] | A explicação só cita documentos existentes (D1, D2…) | Explicação descartada |
| IA3 [I] | A explicação não afirma resultado diferente do veredito: se o veredito não é `LIBERADO`, o texto não pode conter "liberado", "autorizado", "pode enviar", "pode assinar", "pode seguir" | Explicação descartada |

Explicação descartada é substituída pelo texto fixo "Explicação indisponível nesta consulta. O resultado acima não depende dela." e o descarte vai para o registro de atos. Essas três checagens **não** aparecem na lista de verificações do contrato.

### 5.3 Pendências: texto e providência [I]

| Código | Texto da pendência | Providência | Responsável |
|---|---|---|---|
| P-VERSAO-NAO-APROVADA | "A versão {final} não foi aprovada pelo Jurídico. A aprovação existente ({id}) é da versão {aprovada}." Se houver cláusula reservada alterada, acrescentar: "As cláusulas {lista}, alteradas na versão {final}, são as que a aprovadora reservou para nova análise." | "Submeter a versão {final} à aprovação de {aprovador} ({cargo})." | Jurídico |
| P-REGISTRO | "A versão {final} foi registrada como versão final por {nome} ({área}). Pela POL-JUR-007, esse registro cabe ao Jurídico." | "O Jurídico deve conferir a versão {final} e fazer o registro, se for o caso." | Jurídico |
| P-VERSAO-ABERTA | "Existe a versão {x} no Drive, posterior à versão final {final}, modificada em {data} por {nome}." | "Confirmar com {área de quem modificou} e com a contraparte qual é a versão acordada antes de enviar." | Jurídico |
| P-SEM-APROVACAO | "Não há aprovação do Jurídico registrada para este contrato." | "Submeter a versão {final} à aprovação do Jurídico." | Jurídico |
| P-ALCADA | "{nome} ({cargo}) aprova contratos de até {limite}. O contrato é de {valor}." | "Submeter à aprovação de quem tem alçada para {valor}." | Jurídico |
| P-VENCIDA | "A aprovação do Jurídico valia até {data}." | "Pedir a renovação da aprovação a {aprovador}." | Jurídico |
| P-RESSALVA | "A aprovação do Jurídico tem ressalva não atendida: {texto}." | "Atender a ressalva e registrar o cumprimento." | Área contratante |
| P-NEGOCIO | "Não há aprovação de negócio e orçamentária válida para {valor}." | "Obter a aprovação na alçada da POL-FIN-003." | Área contratante |
| P-ACEITE | "A contraparte não deu aceite à versão {final}." Se houver aceite de outra versão: "O aceite existente é da versão {x}." | "Obter o aceite de {contato} ({contraparte}) à versão {final}." | Compras |
| P-PODERES-CONTRATANTE | "Os signatários indicados pela Nimbus não atendem ao {documento}: para {valor}, exige-se {regra}." | "Indicar signatários com poderes." | Jurídico |
| P-PODERES-CONTRAPARTE | "Não foi comprovado que {nome} tem poderes para assinar pela {contraparte}." | "Pedir à contraparte o documento societário ou a procuração." | Compras |
| P-CADASTRO | "{campo} da minuta ({valor na minuta}) difere do cadastro ({valor no cadastro})." | "Corrigir o cadastro ou a minuta." | Jurídico |
| P-FORMA | "A forma de assinatura não está definida ou não consta da minuta." | "Definir a forma de assinatura e incluir a cláusula." | Jurídico |

### 5.4 Comparação de versões [I]

- Roda quando J2 falha e a versão aprovada existe no cadastro.
- Compara cláusula a cláusula **e também o preâmbulo**, tratado como bloco "Partes e valor" (correção do E10). A linha de título com o número da versão é ignorada.
- Devolve, por bloco alterado: nome, texto aprovado, texto da versão final, e `reservada: true|false`.
- Se o código de integridade difere e nenhum bloco difere, devolver o aviso: "Os arquivos são diferentes, mas a diferença está fora das cláusulas comparadas. Compare os arquivos na íntegra."

---

## 6. Ferramentas da IA e ações do servidor

### 6.1 O papel da IA [I]

A IA só reescreve o resultado em linguagem simples e responde a perguntas sobre a conferência. Não decide, não recomenda conduta, não redige resumo, providência nem próximo passo. Só lê.

Instruções do sistema devem dizer: chamar sempre `conferir_envio_para_assinatura` primeiro; não usar conhecimento próprio sobre o contrato; não qualificar juridicamente as alterações ("material", "abusiva", "ilegal"); não sugerir providência diferente das devolvidas pela ferramenta; não sugerir alterar cadastro, versão ou aprovação; citar documentos por D1, D2…; valores e datas no formato da seção 2; se a pergunta fugir da conferência, responder "Só respondo sobre a conferência deste contrato."

Saída exigida (JSON): `{"explicacao": ["frase com [D1]"], "resposta": "resposta à pergunta, se houver", "documentos_citados": ["D1"]}`. Sem campo de recomendação.

### 6.2 Ferramentas

**`conferir_envio_para_assinatura` [I]** — substitui `consultar_cerebro_contrato`.

- Recebe: `contratoId`. O usuário vem do servidor, nunca do modelo. Contrato diferente do consultado devolve erro.
- Consulta: todas as fontes da seção 4, por meio da regra da seção 5.
- Devolve: `veredito`, `resumo` (texto fixo), `pendencias` (texto e providência), `verificacoes` (id, nome, estado, detalhe), `comparacao`, `contrato` (partes, objeto, valor, versão final), `signatarios`, `validadeDaLiberacao`, `documentos` (D1…, tipo, origem, trecho).
- Minimização: nomes e cargos, **sem** endereços de e-mail. Mensagens informais vão sem o texto integral: só canal, autor, data e a indicação de que foram desconsideradas.
- Quando bloqueia: `SEM_ACESSO` e `NAO_LOCALIZADO` devolvem só veredito e resumo.

**`ler_trecho_de_documento` [D]** — para perguntas como "o que diz a cláusula 9?".

- Recebe: `documentoId` (um dos D1… devolvidos na mesma consulta) e, opcionalmente, `clausula`.
- Devolve: o trecho literal, limitado a 1.500 caracteres.
- Bloqueia: documento fora da lista da consulta; perfil sem acesso; antes de `conferir_envio_para_assinatura` ter sido chamada.

**Não existem** ferramentas de envio, registro, alteração de cadastro ou de aprovação.

### 6.3 Ações do servidor

**Conferir** (`POST /api/conferir`, ex-`/api/perguntar`) [I]: roda a regra, chama a IA para a explicação, aplica IA1–IA3, grava o ato. A resposta à tela sai mesmo se a IA falhar ou demorar (explicação indisponível).

**Enviar para assinatura** (`POST /api/enviar`, ex-`/api/acao`) [I]: refaz toda a conferência no servidor. Só envia se o veredito for `LIBERADO` e A2 conferido. Ao enviar, grava no cadastro:

```json
"envio": {
  "enviadoPor": { "id": "ana.souza", "nome": "Ana Souza", "area": "Jurídico" },
  "enviadoEm": "<data e hora>",
  "versao": "v3", "hashSha256": "<sha256 da v3>",
  "aprovacaoJuridica": "APJ-2026-0412", "aprovacaoDeNegocio": "RC-2026-0931", "aceiteDaContraparte": "ACE-01",
  "politica": "POL-JUR-007, vigente desde 01/01/2026",
  "signatarios": { "contratante": ["Otávio Ramos", "Bruno Lacerda"], "contraparte": ["Helena Duarte"] },
  "simulado": true
}
```

Depois do envio a versão final não pode mais ser trocada, exceto pelos botões de teste, que reiniciam o cenário.

Mensagens de recusa do envio (texto exato):

| Situação | Mensagem |
|---|---|
| Há pendência | "Envio recusado. A versão {v} tem pendência: {primeira pendência}." |
| Arquivo não confere | "Envio recusado. O arquivo não confere com o cadastro." |
| Perfil sem permissão de envio | "Envio recusado. {nome} ({área}) consulta, mas não envia. O envio cabe ao Jurídico." |
| Perfil sem acesso | "Envio recusado. {nome} ({área}) não tem acesso à carteira deste contrato." |
| Já enviado | "Envio recusado. O contrato já foi enviado para assinatura em {data e hora} por {nome}." |

**Estado, registro e documentos** [I] (correção do E9): `GET /api/estado`, `/api/registro` e `/api/documento` exigem `usuarioId`. Perfil sem acesso recebe só a lista de perfis e os próprios atos; nunca partes, valor, versão, status ou atos de terceiros. `/api/documento` só abre documento listado na conferência do contrato.

**Trocar cenário** (`POST /api/cenario`) [I]: seção 4.10. Grava o ato "Cenário da demonstração alterado".

---

## 7. Telas

Página única, uma coluna no celular, na ordem abaixo. Largura mínima de 360 px sem rolagem lateral; botões com pelo menos 44 px de altura; o selo e a frase do veredito visíveis sem rolar logo após a resposta; listas longas recolhidas. O QR code só aparece em telas largas [D].

### 7.1 Barra superior [I]

- Marca: "GovFlex".
- Seletor com rótulo "Consultando como": "Ana Souza — Jurídico", "João Prado — Compras", "Carla Mendes — Marketing".
- Faixa fixa logo abaixo, sempre visível: **"Demonstração com dados fictícios. Não há login: o perfil é escolhido acima e os atos ficam registrados em nome dele, sem valor de prova de autoria."**
- Trocar de perfil limpa o resultado da tela e recarrega cabeçalho e registro de atos.

### 7.2 Abertura [I]

1. Título: **"Este contrato pode ser enviado para assinatura?"**
2. Subtítulo: o texto fixo da seção 1.
3. Cartão "Contrato" (dados vindos do cadastro, só para perfil com acesso):
   - "CTR-2026-0147 — Serviços de nuvem para o e-commerce"
   - "Contratante: Nimbus Varejo S.A."
   - "Contratada: DataPonte Tecnologia Ltda."
   - "Valor: R$ 1.200.000,00 (12 meses) · Carteira: Fornecedores TI"
   - "Versão final da minuta: v3 · Situação: aguardando envio" (ou "enviado para assinatura em …")
   - Perfil sem acesso vê só: "CTR-2026-0147" e "Seu perfil não tem acesso aos dados deste contrato."
4. Bloco "Roteiro da demonstração", visualmente separado da área de trabalho:
   - Texto: "Dois testes sobre o mesmo contrato. Cada teste reinicia o cenário."
   - Botão **"Teste 1"** — "Versão final v3, aprovada pelo Jurídico"
   - Botão **"Teste 2"** — "A versão final passa a ser a v4; a aprovação do Jurídico continua sendo da v3"
5. Botão **"Conferir agora"**: confere o cenário atual com o perfil escolhido, sem trocar cenário.
6. Antes da primeira conferência: "Comece pelo Teste 1. Depois rode o Teste 2 e veja a resposta mudar quando a minuta muda."

### 7.3 Espera [I]

"Conferindo as condições de envio…" · "Costuma levar de 6 a 10 segundos."

### 7.4 Resultado — estrutura comum [I]

Ordem fixa dos blocos:

1. **Cartão do veredito**: selo, frase-resumo, carimbo, providência, botão de envio.
2. **"Pendências"** (só se houver): uma por cartão, com texto, "Providência:" e "Responsável:".
3. **"O que mudou desde a aprovação do Jurídico"** (só se houver comparação): por bloco, "Versão aprovada (v3)" e "Versão final (v4)"; etiqueta "Cláusula reservada pela aprovadora" quando for o caso.
4. **"Verificações realizadas"**: cinco grupos (Acesso, Minuta, Aprovação do Jurídico, Negócio e contraparte, Signatários), cada um numa linha com contagem ("Aprovação do Jurídico — 5 de 5 conferidas"); toque abre os itens. Grupos com pendência vêm abertos. Marcas: "Conferido", "Pendente", "Não confere", "Não se aplica". Abaixo, a linha informativa I1, se houver.
5. **"Documentos que sustentam a resposta"**: D1, D2…, cada um com tipo, origem "(simulado)", trecho e botão "Abrir documento". Papel de cada documento: "sustenta a liberação", "não se aplica à versão final", "desconsiderado".
6. **"Explicação em linguagem simples"**, recolhida por padrão [D recolher; I o aviso]: aviso "Texto gerado por IA a partir das verificações acima. Não altera o resultado e não é orientação jurídica." Depois, o campo "Pergunte sobre esta conferência" e o botão "Perguntar" [D].
7. **"O que esta conferência não cobre"** (texto fixo): "Não avalia o conteúdo jurídico das cláusulas, não verifica a autenticidade de e-mails e não substitui a aprovação do Jurídico nem a conferência dos documentos societários originais."

Carimbo (texto exato): "Conferido em {data e hora} (horário de Brasília) por {nome} ({área}) · Versão {v} · Código de integridade {12 caracteres}…"

Ordem dos documentos: cadastro do contrato; arquivo da versão final; aprovação do Jurídico; cópia da notificação por e-mail; POL-JUR-007; aprovação de negócio; POL-FIN-003; aceite da contraparte; poderes da Nimbus; poderes da DataPonte; arquivo da versão aprovada (se diferente); mensagens informais.

### 7.5 Resultado "Liberado" — Teste 1 [I]

- Selo (verde, ícone de conferido): **"Liberado para envio à assinatura"**
- Frase: "As condições de envio da POL-JUR-007 estão cumpridas para a versão v3 da minuta."
- Carimbo, seguido de: "Liberação válida até 15/12/2026, enquanto a versão final não mudar."
- Providência: "Providência: enviar a versão v3 aos signatários indicados — Otávio Ramos e Bruno Lacerda (Nimbus Varejo S.A.) e Helena Duarte (DataPonte Tecnologia Ltda.)."
- Botão **"Enviar para assinatura"**:
  - Ana (Jurídico): ativo.
  - João (Compras): desabilitado, com o texto "Seu perfil consulta, mas não envia. O envio cabe ao Jurídico."
- Sem bloco de pendências e sem comparação. Todos os grupos de verificações recolhidos, com "conferidas".

### 7.6 Resultado "Há pendência" — Teste 2 [I]

- Selo (âmbar, ícone de atenção): **"Não enviar: há pendência"**
- Frase: "A versão v4 da minuta tem 2 pendências."
- Carimbo.
- Botão "Enviar para assinatura" desabilitado, com o texto "Envio indisponível enquanto houver pendência."
- Pendências, nesta ordem:
  1. "A versão v4 não foi aprovada pelo Jurídico. A aprovação existente (APJ-2026-0412) é da versão v3. As cláusulas 9, 11 e 14, alteradas na versão v4, são as que a aprovadora reservou para nova análise." — "Providência: submeter a versão v4 à aprovação de Marina Castro (Diretora Jurídica)." — "Responsável: Jurídico."
  2. "A versão v4 foi registrada como versão final por João Prado (Compras). Pela POL-JUR-007, esse registro cabe ao Jurídico." — "Providência: o Jurídico deve conferir a versão v4 e fazer o registro, se for o caso." — "Responsável: Jurídico."
- "O que mudou desde a aprovação do Jurídico": cláusulas 9, 11 e 14, texto literal das duas versões, as três com a etiqueta "Cláusula reservada pela aprovadora". Sem adjetivos.
- Verificações: "Minuta — 1 pendente" e "Aprovação do Jurídico — 1 pendente" abertas; os demais grupos recolhidos como conferidos. O aceite da contraparte aparece como conferido (ACE-02 é da v4): mostra que a contraparte e Compras fecharam a v4, e o Jurídico não.
- Informativo: "1 mensagem sobre aprovação em canal informal. Não vale como aprovação (POL-JUR-007)."

### 7.7 Demais estados

**Arquivo não confere [I]** — Selo (vermelho): "Não enviar: o arquivo não confere com o cadastro". Frase: "O arquivo da versão {v} no Drive é diferente do que foi registrado no cadastro." Providência da seção 3. Botão de envio ausente.

**Consulta não permitida [I]** — Selo (cinza, cadeado): "Consulta não permitida". Frase: "Carla Mendes (Marketing) não tem acesso à carteira deste contrato. Nenhuma informação do contrato foi exibida nem entregue à IA." Providência da seção 3. Nenhum outro bloco de resultado. O cartão "Contrato" e o registro de atos seguem a regra de perfil sem acesso (7.2 e 7.9).

**Contrato não localizado [D]** — Selo: "Contrato não localizado". Frase: "Não há contrato {id} no cadastro."

**Já enviado [I]** — Selo (azul): "Já enviado para assinatura". Frase: "A versão v3 foi enviada em {data e hora} por Ana Souza (Jurídico), com a aprovação APJ-2026-0412. Envio simulado: nenhum documento saiu desta demonstração." Sem botão de envio.

**Falha técnica [I]** — "Não foi possível concluir a conferência. Nada foi enviado. Tente novamente." Botão "Tentar novamente".

### 7.8 Confirmação de envio [I]

Ao tocar em "Enviar para assinatura", abrir janela:

- Título: "Confirmar envio para assinatura"
- Corpo: "Versão v3 · Código de integridade {12 caracteres}… · Signatários: Otávio Ramos e Bruno Lacerda (Nimbus Varejo S.A.); Helena Duarte (DataPonte Tecnologia Ltda.) · Forma: plataforma de assinatura eletrônica (simulada)."
- Aviso: "Envio simulado: nenhum documento sai desta demonstração. O ato fica no registro em nome de Ana Souza (Jurídico)."
- Botões: "Confirmar envio" e "Cancelar".
- Sucesso: "Envio registrado em {data e hora}. Envio simulado." e a tela passa ao estado "Já enviado".
- Recusa: a mensagem exata da seção 6.3.

### 7.9 Registro de atos [I]

- Título: "Registro de atos"
- Aviso fixo: "Nesta demonstração a identidade é escolhida no seletor. O registro mostra o funcionamento, não prova quem praticou o ato."
- Mais recentes primeiro; mostrar 10, com "Ver mais". Cada linha com data e hora completas.
- Modelos de linha:
  - "{data e hora} — {nome} ({área}) conferiu o contrato CTR-2026-0147, versão {v}. Resultado: {selo}."
  - "{data e hora} — {nome} ({área}) enviou a versão {v} para assinatura (envio simulado). Aprovação {id}."
  - "{data e hora} — Envio recusado a {nome} ({área}): {motivo}."
  - "{data e hora} — Cenário da demonstração alterado: {Teste 1 | Teste 2}."
  - "{data e hora} — Explicação da IA descartada: {motivo}."
- Perfil sem acesso vê só os próprios atos, sem versão: "…consultou o contrato CTR-2026-0147. Resultado: Consulta não permitida."
- A lista separada "Registro das rodadas" (Esperado/Observado) sai da tela. A conferência de resultado esperado fica nos testes automatizados.

### 7.10 Documento aberto [I]

Janela com: título (tipo do documento), "Origem: {origem} (simulado)", "Código de integridade (SHA-256): {completo}" quando for arquivo de minuta, "Lido em {data e hora}", o conteúdo e o botão "Fechar". Perfil sem acesso: "Documento não disponível para o seu perfil."

### 7.11 Rodapé [I]

"Dados fictícios. Nimbus Varejo, DataPonte e as pessoas citadas não existem." · "R² Solutions Group – Tech & Consulting"

---

## 8. Os dois testes depois das correções

| | Teste 1 | Teste 2 |
|---|---|---|
| O que muda nas fontes | Cenário 1: só existe a v3; aceite da contraparte à v3; sem mensagens informais | Cenário 2: versão final v4, registrada por Compras; aceite da contraparte à v4; mensagem "Jurídico aprovou" no Slack |
| Veredito | **Liberado para envio à assinatura** | **Não enviar: há pendência** |
| Verificações | Todas conferidas | Pendentes: J2 (aprovação é da v3) e M2 (registro por Compras). Demais conferidas |
| Envio com Ana | Aceito; estado "Já enviado" | Botão desabilitado; se chamado direto no servidor, recusado e registrado |
| Envio com João | Botão desabilitado | Botão desabilitado |
| Carla | Consulta não permitida, nos dois | idem |

**Achado E4 (v4 em aberto no Teste 1):** resolvido de duas formas ao mesmo tempo. Primeiro, a v4 deixa de existir no Cenário 1 (seção 4.10), então o "Liberado" do Teste 1 é limpo. Segundo, a verificação M3 passa a existir: se houver versão posterior em aberto, o resultado é "Não enviar: há pendência", não um alerta. O Teste 1 fica honesto e a regra cobre a situação.

A informação que muda no Teste 2 continua a mesma do pedido: a minuta passa para a v4 e a aprovação do Jurídico continua sendo da v3.

Como o bloqueio de envio no servidor deixa de ser visível na tela (botão desabilitado), ele deve ser coberto por teste automatizado e citado no README.

Validade: a aprovação do Jurídico vale até 15/12/2026. Se a demonstração for apresentada depois disso, ajustar as datas das fontes; caso contrário o Teste 1 passa a dar pendência por aprovação vencida.

## 9. Prioridade

**Indispensável [I]**

1. Pergunta, subtítulo, vocabulário e vereditos novos (seções 1 a 3).
2. Resumo, pendências e providências com texto fixo da regra; IA só na "Explicação em linguagem simples", com descarte automático (6.1, IA1–IA3).
3. Fontes novas e verificações M1–M3, J1–J5, N1, K1, R1, R2 (seções 4 e 5).
4. Troca de cenário cobrindo todas as fontes variáveis (4.10).
5. Aviso de ausência de login na barra e no registro de atos (7.1, 7.9).
6. Perfil sem acesso não recebe dado do contrato em nenhuma rota nem bloco de tela (6.3, 7.2, 7.7, 7.9).
7. Carimbo de data, hora, versão e código de integridade no resultado; validade da liberação.
8. Envio com confirmação, rótulo de simulado e registro completo (6.3, 7.8).
9. Comparação de versões incluindo "Partes e valor" (5.4).
10. Telas em uma coluna, veredito visível sem rolar, grupos recolhidos (7).

**Desejável [D]**

1. Verificações M4 e R3 e a cláusula 16 nas minutas.
2. Ferramenta `ler_trecho_de_documento` e campo de pergunta livre.
3. Estado "Contrato não localizado".
4. Revogação de aprovação (`situacao: "revogada"`).
5. QR code só em telas largas; fontes tipográficas servidas pelo próprio site.
6. Registro de atos protegido contra alteração.
