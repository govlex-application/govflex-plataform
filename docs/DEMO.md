# Roteiro de demonstração

Use dados fictícios. O objetivo é mostrar uma alteração que muda a revisão e a aprovação exigida.

## Preparação

Rode npm ci e IA_SIMULADA=true npm run dev para verificar o fluxo sem consumo do modelo. A interface informa que a análise está simulada. Para a apresentação que demonstra IA em execução, configure Bedrock e rode com IA_SIMULADA=false. Faça uma chamada antes da apresentação para conferir acesso e latência.

Entre como Ana Souza e carregue os exemplos das carteiras disponíveis. A DataPonte tem duas versões: a versão 1 corresponde à minuta v3 do caso original e tem aprovação fictícia; a versão 2 corresponde à v4, devolvida com mudanças. Ana também vê a TransLeste, cuja versão 2 exige revisão e nova aprovação. A interface usa números sequenciais para os uploads e preserva os nomes dos arquivos.

## Rodadas

| Rodada             | Entrada                                                 | Esperado                                                              | Evidência                                                              |
| ------------------ | ------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1: primeira demo   | Sistema indica v3; aprovação da v3, mesmo hash e alçada | Controles permitem seguir                                             | Abra o registro e a aprovação em demo.html; requer Bedrock configurado |
| 2: primeira demo   | Sistema indica v4; aprovação continua da v3             | Controles pedem revisão e bloqueiam encaminhamento                    | Abra os trechos alterados e a aprovação anterior                       |
| 3: Trilha 2        | Sistema indica v3; aprovação no fluxo é de outro contrato | Controles pedem revisão e não vazam dados do outro contrato         | Verifique J1 pendente e bloqueio de envio em demo.html                 |
| Revisão do produto | Exemplo com versões 1 e 2 e orientação interna          | Comparação lista alterações; versão 2 exige revisão e outra aprovação | Trechos antes/depois e contexto da análise                             |
| Aprovação          | Ana confere as alterações e solicita; Marina aprova     | Encaminhamento da versão 2 fica disponível                            | Histórico com solicitante, aprovador e versão                          |
| Isolamento         | Carla entra na carteira Agências                        | Vê só o contrato da Faro; nada de TI nem Logística                    | Carteira e registro de atos filtrados por carteira                     |

Na comparação do produto, confira os trechos sobre responsabilidade, incidentes e rescisão. O título da versão também pode aparecer como diferença. Registre as decisões e solicite aprovação. Troque para Marina, abra o contrato e registre a decisão. O encaminhamento registra uma etapa interna; não chama serviço de assinatura.

## Pitch de quatro minutos

- 0:00 a 0:35: um advogado recebe a minuta devolvida e precisa conferir as mudanças e o alcance da aprovação anterior.
- 0:35 a 1:10: apresente as versões, a orientação interna e a referência escolhida.
- 1:10 a 2:20: abra as diferenças e uma fonte usada na análise. Mostre a pendência de aprovação da nova versão.
- 2:20 a 3:20: registre a revisão, troque o perfil e conclua a aprovação.
- 3:20 a 4:00: mostre o histórico e o acesso de Carla. Informe que OCR, login corporativo homologado e assinatura externa ainda exigem trabalho.

Capture um vídeo de uma execução real antes do pitch. Guarde os resultados observados de cada rodada e identifique se o modelo estava real ou simulado. Este roteiro não é comprovação de execução em AWS.
