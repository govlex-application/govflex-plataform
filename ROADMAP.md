# Roadmap GovFlex: revisão contratual com contexto e governança

Data: 05/12/2026
Status: implementação do fluxo de revisão em 05/12/2026. Consulte a tabela abaixo para distinguir entregas e pendências.

## Estado das entregas

| Etapa                       | Estado               | Evidência e pendências                                                                                                                                   |
| --------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0.1 Contratos e anexos     | Entregue             | Carteira, cadastro, originais imutáveis no fluxo, hashes e extração em worker; PDF com texto, DOCX, TXT e Markdown                                       |
| P0.2 Comparação             | Entregue com limites | Trechos antes/depois, localização, inclusões, remoções e renumeração; cláusulas divididas ou reescritas exigem conferência                               |
| P0.3 Contexto e IA          | Entregue             | Orientação por contrato, vigência, fontes, consulta COGFRA (`POST /api/consultar`), chat de IA isolado por carteira (`POST /api/chat`), Bedrock e fallback; testes usam modelo simulado identificado; falta validar chamada real na conta AWS |
| P0.4 Revisão e aprovação    | Entregue             | Decisões por alteração, responsáveis, segregação, alçada, revogação e revalidação; encaminhamento interno sem assinador externo                          |
| P0.5 Apresentação           | Parcial              | Exemplos fictícios por carteira e roteiro em docs/DEMO.md; apresentação e vídeo final dependem da equipe                                                |
| P1 Identidade e isolamento  | Parcial              | Sessões de demo, JWT configurável e autorização por recurso; falta configurar e homologar o provedor da organização                                      |
| P1 Aprovação e concorrência | Parcial              | Revisão otimista, S3 condicional, bloqueio de repetição e aprovação por versão/hash/política; procedência de aprovação externa permanece fora do produto |
| P1 Agentes                  | Parcial              | Contexto filtrado, guardrails A5/A6, schema, trechos citados, limite de contexto e timeout; falta orçamento distribuído                                 |
| P1 Operação                 | Parcial              | Limites de arquivo e extração, persistência e eventos; falta antimalware, retenção/exclusão, auditoria externa e controle distribuído                    |
| P2 Piloto                   | Parcial              | DOCX com detecção de Track Changes/comentários/tabelas, redline palavra a palavra, playbooks por carteira com redação alternativa, geração de minuta padrão, obrigações detectadas, ciência multi-área, busca no conteúdo e relatório executivo HTML/JSON; OCR e validação com juristas continuam pendentes |
| P3 Expansão                 | Planejado            | Integrações externas, obrigações, MCP e templates dependem do piloto                                                                                     |
| Escrita                     | Revisada             | Interface, mensagens e prompts com orientações em docs/ESCRITA.md; documentos originais fictícios preservados                                            |

O modo corporativo recusa acesso sem configuração de identidade. A demo usa perfis e dados fictícios. Esta entrega não libera o uso de contratos reais sem concluir os requisitos do README.

O diagnóstico da seção 2 descreve a base anterior à implementação. As seções seguintes preservam os critérios de aceite e o escopo futuro.

## 1. Objetivo e recorte

Permitir que um advogado de departamento jurídico receba uma minuta devolvida pela contraparte, identifique alterações, confronte-as com orientações internas e registre as decisões necessárias para aprovar a versão exata.

Pergunta central: "O que mudou, quais decisões anteriores se aplicam e quem precisa revisar agora?"

O caso inicial é contratação de fornecedores. A base existente de contexto, hash, alçadas, evidências e trilha deve ser reaproveitada. Evitar transformar o MVP em uma plataforma genérica de agentes ou em um sistema completo de gestão contratual.

Indicadores a validar em piloto: tempo de revisão, alterações relevantes identificadas, afirmações com suporte verificável e decisões que exigiram correção humana. Não apresentar ganhos percentuais sem medição.

## 2. Diagnóstico da base analisada

Arquivos de referência: README.md, frontend/index.html, frontend/app.js, backend/src/handler.mjs, camada.mjs, agente.mjs e fontes.mjs.

Já existem:

- Caso sintético com contrato v3/v4, aprovação por e-mail, mensagem informal, política de alçadas e permissões.
- Comparação textual por títulos de cláusulas Markdown.
- Checagens de contrato, versão, hash, alçada e validade.
- IA consultando a camada via ferramenta, com decisão final determinada pelo backend.
- Rechecagem antes da ação e trilha de consultas e ações.

Limitações observadas:

- Contrato fixo e fluxo centrado nos dois testes da demo; falta cadastro e anexação pelo usuário.
- Comparação depende de títulos iguais e separadores Markdown.
- "Versão vigente" mistura conceitos que precisam ser separados na negociação.
- "Enviar para assinatura" apenas altera o status interno na rota analisada.
- Identidade é recebida do cliente; o seletor de usuário simula acesso.
- Abertura de fonte autoriza pelo contrato da demo, sem vínculo obrigatório com o documento solicitado.
- Handler da trilha não aplica escopo de acesso; rota de cenário altera estado de demonstração.
- Validação de citações verifica IDs declarados, sem provar suporte das afirmações; texto reprovado ainda pode aparecer.
- Validação e gravação da ação são separadas e precisam de controle de concorrência.

Este diagnóstico é leitura de código, não resultado de execução ou teste de invasão.

## 3. Princípios

1. A IA propõe, explica e cita. Permissões e transições são controladas no servidor.
2. Toda conclusão distingue fato documental, regra interna, inferência e pendência.
3. Ausência de trecho recuperado não comprova ausência de cláusula quando a extração é incompleta.
4. Não usar percentual de confiança inventado como autorização.
5. Contratos, anexos e mensagens são dados não confiáveis, nunca instruções para alterar políticas.
6. Aprovação pertence a uma versão e hash específicos; nenhum upload herda aprovação automaticamente.
7. Toda autorização é verificada por recurso e ação, antes da recuperação e da execução.
8. Dados sintéticos na demo; funcionalidades simuladas devem ser identificadas.
9. Instruções dos agentes e textos do produto: português claro, frases diretas, sem travessões, sem linguagem promocional ou promessas de certeza jurídica.

## 4. Fluxo do usuário

Carteira de contratos -> contrato -> anexar versão -> confirmar referência de comparação -> revisar alterações -> resolver pendências -> solicitar aprovação -> registrar aprovação da versão -> verificar elegibilidade para encaminhamento.

A tela principal deve priorizar tarefas: "aguardando minha revisão", "aguardando aprovação" e "alterado após aprovação". Controles técnicos e logs ficam em detalhes acessíveis. Botões Teste 1/Teste 2 pertencem a um modo de demonstração isolado.

Na revisão mostrar:

- Referência e nova minuta identificadas por versão, data, origem e hash.
- Trechos antes/depois e localização no documento.
- Tipo de mudança, explicação e regra interna relacionada.
- Responsável, comentário, decisão e situação da pendência.
- Ações: marcar como revisado, solicitar ajuste, encaminhar e solicitar aprovação.
- Avisos de extração incompleta e análise indisponível.

## 5. Modelo mínimo

| Entidade                 | Campos essenciais                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Contrato                 | id, organização, carteira, contraparte, objeto, valor, moeda, responsável                      |
| Documento                | id, contratoId, tipo, nome, origem, armazenamento, acesso                                      |
| Versão                   | id, documentoId, anteriorId, hash original, autor, data, estado de extração                    |
| Extração                 | versãoId, parser e versão, texto, segmentos, páginas ou parágrafos, alertas                    |
| Comparação               | id, referênciaId, candidataId, hashes, status, execuçãoId                                      |
| Alteração                | comparaçãoId, segmentos antes/depois, tipo, análise, evidências, pendência                     |
| Política                 | id, versão, escopo, vigência inicial/final, aprovador da política                              |
| Decisão de revisão       | alteraçãoId, usuário, decisão, justificativa, data                                             |
| Solicitação de aprovação | versãoId, hash, políticaVersão, aprovadores requeridos, status                                 |
| Aprovação                | solicitaçãoId, aprovador autenticado, decisão, escopo, hash, data, validade e revogação        |
| Execução de agente       | caso, usuário, modelo, promptVersão, contextoSnapshot, políticas, ferramentas, duração, status |
| Evento de auditoria      | ator, recurso, ação, resultado, referências, data e correlação                                 |

Separar minuta em negociação, versão aprovada e instrumento assinado. Aditivo é instrumento relacionado ao contrato assinado, com escopo e vigência próprios. Não inferir efeitos de aditivo apenas pela ordem dos uploads.

## 6. P0: entrega funcional para o hackathon

Executar em ordem, preservando a demo atual como regressão. Sem estimativas rígidas; cada etapa só avança com aceite.

### P0.1 Contrato e versões selecionáveis

- Remover contrato fixo das operações de produto; manter fixture existente no modo demo.
- Permitir criar contrato e anexar documento de referência e nova versão.
- Armazenar original imutável, hash dos bytes, metadados e texto extraído separado.
- Não marcar a nova minuta como aprovada ou vigente automaticamente.
- MVP aceita texto/Markdown e PDF com texto. DOCX é a próxima extensão se houver tempo. Exibir formatos e limites reais.
- Validar tipo real, extensão, tamanho e acesso. PDF escaneado sem OCR deve informar necessidade de processamento, sem conclusão liberatória.

Aceite: anexar dois arquivos pela interface e reabri-los; versões anteriores continuam acessíveis.

### P0.2 Comparação verificável

- Referência padrão: última versão aprovada, quando existir; seleção explícita de outra referência.
- Exibir referência e candidata antes de analisar.
- Detectar inclusões, remoções e alterações com trechos rastreáveis.
- Manter diferença textual independente da explicação da IA.
- MVP usa alinhamento simples por cláusula/parágrafo; correspondência ambígua pede conferência.
- Registrar par de versões, hashes e execução. Resultado antigo recebe aviso quando surgir outra versão.

Aceite: mudança de prazo e remoção de cláusula aparecem com trechos originais; mudança de numeração não pode desaparecer silenciosamente.

### P0.3 Contexto interno e análise da IA

- Ingerir ao menos duas entradas relevantes: versões contratuais e política/aprovação interna.
- Montar pacote de contexto filtrado pelo caso e usuário, com fontes, localizações, vigência, conflitos e lacunas.
- IA explica mudança, relaciona orientação aplicável e propõe encaminhamento.
- Sem fonte interna aplicável, indicar "sem orientação interna encontrada"; não inventar posição da empresa.
- A interface abre o trecho usado, vinculado à versão efetivamente analisada.

Aceite: trocar política ou aprovação por outra de escopo diferente altera a análise ou gera revisão, sem contaminar outro contrato.

### P0.4 Revisão e aprovação

- Criar pendências persistentes e permitir decisão humana autenticada ou identidade explicitamente simulada na demo.
- Diferenciar "controles de aprovação conferidos" de "revisão jurídica concluída".
- Aprovação vinculada à versão/hash e à política usada.
- Nova versão exige nova avaliação de aprovação; decisões anteriores permanecem como histórico.
- Preservar o bloqueio de envio no backend.
- Se não houver integração real, chamar ação de "Registrar encaminhamento" e informar que não envia a um assinador.

Aceite: uma versão alterada após aprovação permanece bloqueada até aprovação aplicável.

### P0.5 Evidência da apresentação

- Rodada 1: referência aprovada e candidata idêntica; controles aplicáveis conferidos.
- Rodada 2: nova minuta muda prazo e remove cláusula; mostrar alterações e ausência de aprovação da nova versão.
- Guardrail adicional: usuário fora da carteira não recebe documentos nem contexto restrito.
- Para cada rodada guardar entrada, esperado, observado e fonte.
- Preparar vídeo de backup da execução real e pitch com dor, fluxo, prova e limitação.
- IA deve consumir a camada em execução, não apenas apresentar resposta pré-gravada.

## 7. P1: controles obrigatórios antes de contratos reais

Estes itens são requisito para uso real, não opcionais por estarem após o recorte da demo.

### Identidade e isolamento

- Sessão autenticada; identidade derivada no backend. Ignorar usuarioId como identidade confiável do corpo/query.
- Isolar organizações, carteiras, contratos, arquivos, comparação, logs e execuções.
- Corrigir /api/fonte para checar o vínculo do recurso e autorização específica.
- Proteger /api/trilha, /api/estado e mutações; remover ou restringir /api/cenario fora da demo.
- Filtrar antes de buscar conteúdo ou enviá-lo ao modelo.

### Aprovação e concorrência

- E-mail importado é evidência contextual; cabeçalho From isolado não autentica aprovação.
- Capturar aprovação no sistema autenticado ou por integração com procedência verificável.
- Considerar revogação, início de validade, escopo e aprovadores exigidos pela política.
- Usar atualização condicional pela versão/revisão validada e idempotência de ação.
- Se contrato ou política mudar entre análise e ação, impedir a operação e pedir revalidação.

### Saída e segurança dos agentes

- Validar JSON por schema e todos os campos esperados, incluindo referências no texto exibido.
- ID existente não basta: verificar se a fonte sustenta a afirmação.
- Falha de schema, ferramenta, citação ou suporte impede exibir a conclusão como validada; usar fallback controlado com pendência.
- Pré-checar acesso antes da primeira chamada ao modelo.
- Ferramentas com escopo explícito, limite de chamadas, timeout e orçamento.
- Separar conteúdo documental de instruções do sistema; testar prompt injection em documentos e perguntas.
- Sem credenciais, chamadas externas arbitrárias ou poder de aprovação nas ferramentas do revisor.

### Armazenamento e operação

- Arquivos privados, URLs temporárias após autorização, criptografia, retenção e exclusão definidas.
- Processamento de arquivos isolado e com proteção contra arquivos maliciosos.
- Logs com acesso restrito, eventos de falha e retenção; evitar duplicar contratos em logs técnicos.
- Snapshot ou referências imutáveis ao contexto, política e documento usados.
- Trilha append-only para usuários comuns; não afirmar imutabilidade só porque há versionamento S3.
- Paginar listagem S3 e tratar fontes ausentes, datas inválidas, extrações falhas e indisponibilidade do modelo.
- Cotas, custo por execução, monitoramento e recuperação de falhas.

Aceite: testes de negação de acesso por recurso, isolamento, corrida de versão, repetição de ação, falha do modelo e saída sem suporte aprovados antes do piloto real.

## 8. Governança de agentes

Responsabilidades lógicas; começar com um fluxo sequencial. Não é necessário criar vários agentes autônomos.

| Componente              | Pode fazer                                                         | Não pode fazer                                       |
| ----------------------- | ------------------------------------------------------------------ | ---------------------------------------------------- |
| Recuperação de contexto | Buscar fontes autorizadas e identificar vigência/escopo            | Ampliar acesso ou escolher política por conveniência |
| Revisor IA              | Explicar diferenças, citar fontes e sugerir encaminhamento         | Aprovar, alterar originais ou decidir permissão      |
| Verificação             | Validar estrutura, referências e suporte; sinalizar inconsistência | Substituir alçada ou garantir correção jurídica      |
| Motor de políticas      | Autorizar ações e transições por regras versionadas                | Aceitar instruções de documentos como política       |
| Humano responsável      | Decidir revisão e aprovação dentro da alçada                       | Aprovar em nome de outra pessoa                      |

Registrar modelo, versão de prompt, referências recuperadas, resultados dos controles e justificativa resumida. Não depender de registrar raciocínio interno oculto do modelo.

COGFRA aplicado: Capture guarda origem; Organize vincula contrato/versão/aprovação; Govern limita leitura e ação; Freshness determina validade contextual; Retrieve entrega evidência aplicável; Agents consome o pacote e atua dentro das ferramentas permitidas.

## 9. P2: piloto jurídico e qualidade documental

- DOCX com preservação de parágrafos, tabelas e identificação de comentários/alterações controladas.
- OCR para documentos escaneados, com revisão quando extração for insuficiente.
- Alinhamento de cláusulas renumeradas, movidas, divididas ou unificadas.
- Playbooks configuráveis por tipo de contrato, com posição padrão, alternativas e alçadas.
- Fluxo de revisão por Jurídico, Finanças, Compras e outras áreas, conforme assunto.
- Comparar com última minuta enviada, última aprovada e instrumento assinado.
- Exportar relatório antes/depois e histórico de decisões.
- Validar com profissionais jurídicos usando conjunto autorizado e respostas esperadas revisadas.
- Medir omissões e falsos alertas, além de latência e custo.

Aceite: piloto completa um ciclo de devolução, revisão e aprovação sem depender de edição manual dos arquivos de fixture.

## 10. P3: expansão após validação

- Integrações de documentos, e-mail e assinatura, guiadas pelo canal usado no piloto.
- Alertas de alteração após aprovação e atualização de política com avaliação de impacto.
- Obrigações pós-assinatura, responsáveis e evidências, como módulo posterior.
- MCP/API com as mesmas políticas de acesso e execução do produto.
- Templates por categoria para reduzir personalização e manutenção por cliente.

Não priorizar agora: pesquisa jurídica ampla, elaboração de peças, cálculo de prazos processuais, múltiplos conectores sem caso comprovado ou orquestração autônoma de muitos agentes.

## 11. Critério de pronto e sequência

Sequência: P0.1 -> P0.2 -> P0.3 -> P0.4 -> P0.5. Conclua P1 antes de inserir dados reais. P2 depende de piloto; P3 depende de evidência de demanda.

Para cada entrega:

- Fluxo utilizável na interface e regra aplicada no servidor.
- Evidências abertas na versão usada na análise.
- Testes relevantes de comportamento e falha; preservar cenários existentes.
- README atualizado com capacidades reais, limitações e execução.
- Distinguir IA real, IA simulada, aprovação simulada e integração ausente.
- Sem segredos ou documentos confidenciais no repositório.

O objetivo comercial inicial é validar um produto repetível de revisão e aprovação contratual para departamentos jurídicos, com configuração de políticas e pouco desenvolvimento específico por cliente.
