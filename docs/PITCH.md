# Pitch GovLex: 4 slides e roteiro de 4 minutos

Material estruturado para os dois desafios:
- Desafio 1: Construa o cérebro de uma empresa (COGFRA, Trilha 2, 4 min pitch + demo, 3 min perguntas).
- Desafio 2: Sanfran iLab, Engenharia de contexto para o conhecimento jurídico.

## Slide 1: A dor real (0:00 a 0:45)

**Título:** São 16h50 e o contrato precisa ir para assinatura. A aprovação ainda vale?

- A minuta está no Drive, o cadastro no sistema de contratos, o aceite da contraparte no e-mail, um "aprovado" no Slack e a política de alçadas em outro lugar.
- O problema não é encontrar arquivos. É saber qual versão da minuta está vinculada à aprovação vigente, dentro da alçada, com poderes societários válidos e sem alteração posterior.
- Sem uma camada de contexto, a equipe ou a IA junta documentos de versões ou contratos diferentes e libera um texto não autorizado.

**Recorte Sanfran iLab:** em vez de extrair dezenas de contratos em tabela, escolhemos profundidade por contrato na etapa de maior risco do departamento jurídico brasileiro: revisão de minuta devolvida e conferência pré-assinatura.

## Slide 2: A solução (0:45 a 1:20)

**Título:** GovLex: camada de contexto jurídico entre as fontes da empresa e a IA

- Conecta minutas (Drive), cadastro do contrato, políticas internas (POL-JUR-007 e POL-FIN-003), aprovações formais, aceite da contraparte, poderes societários, e-mail e Slack.
- Aplica regras determinísticas no servidor antes da IA: verifica integridade (SHA-256), vínculo versão/aprovação, vigência, alçada e carteira de acesso do usuário.
- A IA (Claude no Amazon Bedrock) consulta essa camada em execução por ferramentas de leitura, explica o resultado e cita cada documento usado. Se divergir do veredito ou citar fonte inexistente, a resposta é descartada.
- Não é parecer jurídico e não substitui a decisão humana.

## Slide 3: Fluxo e COGFRA na prática (1:20 a 1:55)

**Título:** Fontes -> Camada COGFRA -> IA -> Resposta com evidência

| Camada | Como funciona no GovLex |
|---|---|
| **C (Capture)** | Preserva originais com hash SHA-256, origem, ID e trecho localizado. |
| **O (Organize)** | Vincula aprovação formal à versão exata, hash e política vigente do contrato. |
| **G (Govern)** | Acesso por carteira no servidor (Ana, João, Carla), segregação de funções, bloqueio de envio sem liberação. |
| **F (Freshness)** | Valida vigência da política, prazo da aprovação, mandatos societários e versões posteriores no Drive. |
| **R (Retrieve)** | Entrega apenas fontes autorizadas (D1..Dn / E1..En), sinaliza conflitos, pendências e lacunas; ignora aprovação informal de Slack/e-mail. |
| **A (Agents)** | Claude no Bedrock chama `conferir_envio_para_assinatura`, `ler_trecho_de_documento` e `ler_registro_de_atos` (demo) ou `consultar_cerebro_contrato` (workspace). |

## Slide 4: Evidência na demo + limitações reais (1:55 a 4:00)

**Título:** Quatro provas ao vivo e o que ainda falta para produção

**Provas ao vivo (demo.html + workspace.html):**
1. **Teste 1 (v3 aprovada):** `LIBERADO`, com todas as verificações conferidas e documentos clicáveis com hash.
2. **Teste 2 (v4 devolvida por Compras):** `PENDENTE`, aponta cláusulas reservadas alteradas (9, 11 e 14), desconsidera "aprovado" no Slack e bloqueia o botão de envio no servidor.
3. **Teste 3 (Trilha 2, aprovação de outro contrato):** `PENDENTE` por ausência de aprovação para este contrato, sem vazar dados do outro contrato.
4. **Isolamento (Carla, carteira Agências):** `SEM_ACESSO`, bloqueado antes da IA, sem expor nenhum dado do contrato.

**Limitações reais (sem esconder):**
- Não faz OCR de PDFs escaneados (extração insuficiente bloqueia aprovação automática).
- Encaminhamento registra etapa interna, sem integração direta com plataforma de assinatura externa.
- Ainda não interpreta efeitos de aditivos sobre contratos já assinados.
- Autenticação na demo usa perfis simulados (modo corporativo exige OIDC/JWT homologado).

---

## Roteiro cronometrado da demo (4 minutos)

- **0:00 a 0:45 (Slide 1):** Apresente a dor das 16h50 e o recorte jurídico (revisão e conferência pré-assinatura).
- **0:45 a 1:20 (Slide 2 + `index.html`):** Mostre a arquitetura de 3 camadas (Fontes, Cérebro, IA) e que a regra de negócio fica no servidor, não no prompt.
- **1:20 a 1:55 (Slide 3):** Passe rapidamente pelo COGFRA e pelos guardrails (e-mail/Slack não valem como aprovação; IA descartada se contrariar o veredito).
- **1:55 a 2:30 (`demo.html` como Ana Souza, Teste 1):** Rode o Teste 1 -> `LIBERADO`. Abra uma evidência (aprovação ou minuta) mostrando origem, versão e hash SHA-256.
- **2:30 a 3:05 (`demo.html`, Teste 2 e Teste 3):**
  - Clique em **Teste 2** -> `PENDENTE`, mostre as cláusulas alteradas (9, 11, 14), a mensagem informal do Slack desconsiderada e o botão de envio bloqueado.
  - Clique em **Teste 3** -> `PENDENTE` (aprovação pertence a outro contrato, Trilha 2), mostrando que a camada exige revisão sem vazar o outro contrato.
- **3:05 a 3:35 (`demo.html` como Carla Mendes + `workspace.html`):**
  - Troque para **Carla Mendes** -> `SEM_ACESSO` (bloqueio pré-IA).
  - Se houver tempo, mostre `workspace.html` com revisão de alterações e aprovação por outra pessoa (Marina Castro).
- **3:35 a 4:00 (Slide 4):** Feche com as limitações reais (OCR, assinador externo, aditivos, login corporativo) e abra para perguntas.

## Respostas rápidas para os 3 minutos de perguntas

- **Por que não usar apenas RAG ou um prompt grande?** Porque RAG recupera trechos parecidos (inclusive de versões antigas ou outros clientes) sem validar vínculo de hash, vigência, alçada ou permissão antes de enviar ao modelo.
- **E se a IA alucinar e disser que está liberado?** O veredito e o bloqueio de envio são determinísticos no servidor (`camada.mjs` e `cerebro.mjs`). Se a explicação da IA contrariar o veredito, citar documento inexistente ou mencionar outro contrato (A5/A6), o backend descarta o texto e exibe apenas o resultado verificado.
- **Como isso se compara ao Tabular Review da Legora (Sanfran iLab)?** O Tabular Review organiza grandes lotes em matriz; o GovLex organiza o contexto interno em profundidade por contrato (políticas, aprovações, versões, poderes e trilha) para impedir envio indevido antes da assinatura.
