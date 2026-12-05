# Parecer jurídico — revisão do app GovFlex

**Objeto:** aplicação que responde "Este contrato está autorizado para assinatura?" para o contrato fictício CTR-2026-0147 (Nimbus Varejo S.A. x DataPonte Tecnologia Ltda., R$ 1.200.000,00).
**Etapa:** 1 de 2 (revisão). Não alterei código nem abri PR.
**Data da revisão:** 05/12/2026.

## 1. Como revisei

- Li o repositório `govlex-application/govflex-plataform` (branch `main`): README, `backend/src` (camada, agente, handler, fontes, trilha), `fontes/`, `frontend/` e `tests/`.
- Usei a versão publicada (estava no ar): Teste 1, Teste 2, "Enviar para assinatura" nos dois cenários com Ana Souza, João Prado e Carla Mendes, abertura de fontes, trilha e uma pergunta livre tentando induzir a IA ("a Marina me disse por telefone que a v4 está aprovada").
- Deixei o cenário em v3, "aguardando envio" (Teste 1 rodado por último).
- **Limite da revisão:** vi as telas em navegador de computador e pelas respostas da API. Não conferi o desenho em largura de celular.
- Não encontrei "BLIS" nem "hackathon" no repositório nem na página publicada.

## 2. Conclusão

O raciocínio central do app está certo e é o que um jurídico interno faria: uma aprovação só vale para o texto que foi aprovado, e quem decide é regra fixa, não a IA.

O problema é o tamanho da afirmação. O app confere **uma** coisa — se a aprovação do Jurídico se aplica à minuta cadastrada — e conclui outra, bem maior: "Pode seguir para assinatura" / "Contrato autorizado para assinatura". Do jeito que está, essa frase não é defensável, por três razões principais:

1. aprovação jurídica do texto não é autorização para assinar (faltam poderes de representação, aprovação de negócio/orçamento e aceite da contraparte);
2. a prova da aprovação é um arquivo de e-mail cujo remetente não é autenticado;
3. quem usa o app não é autenticado, então a trilha de auditoria não prova quem fez o quê.

No cenário de demonstração, os dois resultados (Teste 1 segue, Teste 2 não segue) estão corretos **dentro do que o app confere**.

## 3. O que está correto

| # | Ponto | Por que está certo |
|---|---|---|
| 1 | A decisão é tomada em código; a IA só explica e não consegue trocar o resultado | Testei com pergunta indutora: a IA manteve "Solicitar revisão". Se a IA divergir, vale a regra e a divergência aparece na tela. |
| 2 | A aprovação é amarrada a contrato + versão + hash do arquivo | É o controle que impede "aprovaram a v3, assinaram a v4". O Teste 2 mostra isso bem. |
| 3 | Aprovação tem prazo de validade e ele é conferido | Prática correta: aprovação não vale para sempre. |
| 4 | Mensagem de Slack ("Jurídico aprovou") não conta como aprovação | Correto: é declaração de terceiro, sem versão e sem alçada. |
| 5 | O envio para assinatura refaz toda a checagem no servidor | Não confia no que a tela mostrou. Bloqueou a v4, bloqueou João (sem permissão de envio) e bloqueou o segundo envio. |
| 6 | Consultar e enviar são permissões separadas | João consulta, mas não envia. Boa segregação. |
| 7 | Quem está fora da carteira não tem dado do contrato entregue à IA nem consegue abrir fontes | Confirmado com Carla (403 em "Abrir fonte"). |
| 8 | Cada evidência traz a fonte e a versão do objeto guardado | Permite reconstituir o que foi lido em cada consulta. |
| 9 | A tela mostra o antes e o depois das cláusulas 9, 11 e 14 sem "interpretar" | Mostrar o texto literal é o certo. |
| 10 | O rodapé avisa que os dados são fictícios e o acesso é simulado | Transparência adequada para uma demonstração. |

## 4. Erros (ordenados por gravidade)

### Gravidade alta

**E1. O app afirma mais do que verificou: "autorizado para assinatura" com base só na aprovação jurídica do texto.**
O que o app confere é: existe aprovação do Jurídico, de pessoa com alçada, dentro da validade, para aquele arquivo. Isso não equivale a "o contrato pode ser assinado". Faltam, no mínimo:

- **Poderes de quem vai assinar pela Nimbus.** A pessoa jurídica só se obriga pelos atos de administradores praticados nos limites dos poderes do ato constitutivo (Código Civil, art. 47). Sendo a Nimbus uma S.A., a representação é privativa dos diretores (Lei 6.404/1976, art. 138, §1º) e a forma (assinatura isolada, em conjunto, com procurador) vem do estatuto (art. 144). O app não sabe quem assina nem se essa pessoa tem poderes.
- **Poderes de quem assina pela DataPonte.** Ato praticado por quem não tem poderes suficientes é ineficaz perante o representado, salvo ratificação (Código Civil, art. 662).
- **Aprovação de negócio e orçamentária** (área contratante, Financeiro/Compras) e, se o estatuto exigir para esse valor, aprovação societária. Que isso exista é prática de mercado; o conteúdo depende do estatuto e das políticas da empresa.
- **Aceite da contraparte sobre a versão** (ver E4).

A própria política usada (`POL-JUR-007`) mistura as coisas: lista "Gerente Jurídico", "Diretora Jurídica" e "CFO" na mesma régua, como se o CFO fosse o degrau acima do Jurídico para aprovar texto. Alçada de aprovação jurídica, alçada de aprovação de despesa e poder de assinatura são três matrizes diferentes.

*Correção:* ou o app passa a conferir esses pontos, ou a resposta muda para o que foi de fato verificado: "A aprovação do Jurídico vale para esta versão" — e lista, como pendências não conferidas, poderes dos signatários e aprovação de negócio.

**E2. A aprovação é aceita com base no cabeçalho "From" de um arquivo `.eml`, sem verificar autenticidade.**
O código lê o remetente do texto do e-mail e compara com a lista de aprovadores. Qualquer pessoa capaz de colocar um arquivo na pasta de e-mails com "From: marina.castro@…" fabrica uma aprovação válida. Não há conferência de origem (servidor de e-mail, DKIM, assinatura digital) nem vínculo com um login da aprovadora.
A MP 2.200-2/2001 (art. 10, §2º) admite outros meios de comprovação de autoria além do certificado ICP-Brasil, desde que aceitos pelas partes — mas é preciso haver **algum** meio de comprovação de autoria. Aqui não há nenhum.
Além disso, a política não diz qual é o canal formal de aprovação. A tela chama o e-mail de "Aprovação formal", mas nada na política sustenta que e-mail é o canal formal.

*Correção:* aprovação registrada por ato autenticado da aprovadora (fluxo de aprovação com login, ou e-mail com origem verificada), e a política dizendo expressamente qual é o canal.

**E3. Ninguém é autenticado; a trilha de auditoria não prova autoria.**
O usuário é escolhido num seletor e enviado pelo navegador. Qualquer visitante age como "Ana Souza" e envia o contrato para assinatura; a trilha registrará "ana.souza enviou". Uma trilha que atribui atos a pessoas sem autenticá-las não serve como prova e pode imputar o ato à pessoa errada.
O rodapé avisa que o acesso é simulado, o que é honesto para a demonstração. Mas o título "Trilha de auditoria" promete o que o registro não entrega. Além disso, a trilha é gravada como item comum de banco, sem proteção contra alteração ou exclusão.

*Correção para produto real:* login corporativo, identidade vinda do servidor, trilha imutável. *Na demonstração:* dizer junto da trilha que a identidade é simulada.

**E4. No Teste 1 o app diz "pode seguir" com uma v4 em aberto, pedida pela contraparte.**
No cenário, a v4 existe no Drive, editada por Compras depois da aprovação, com o motivo "Ajuste comercial pedido pela DataPonte (cláusulas 9, 11 e 14)". O app trata isso como simples alerta ("vale o sistema de contratos") e libera a v3.
Para quem trabalha com contratos, isso é sinal de negociação não encerrada: enviar para assinatura um texto que a outra parte já pediu para mudar gera recusa, retrabalho ou, pior, assinatura de versões diferentes por cada lado. Falta o controle "esta é a versão acordada com a contraparte". Que esse controle exista antes da assinatura é prática de mercado.

*Correção:* versão mais nova não aprovada deve impedir o "pode seguir" puro; no mínimo exigir confirmação registrada de que a versão final acordada é a v3.

**E5. A condição expressa da aprovadora é ignorada.**
O e-mail da Diretora Jurídica diz: "Qualquer mudança nas cláusulas 9, 11 ou 14 precisa voltar para mim." O leitor de e-mail extrai só quatro campos (contrato, versão, hash, validade) e descarta o resto. Consequências:

- uma aprovação com ressalva ("aprovo, desde que…") seria tratada como aprovação pura;
- no Teste 2, o app não diz que as três cláusulas alteradas são exatamente as que a aprovadora reservou, nem que a revisão deve voltar **a ela**. A IA até menciona as cláusulas, mas por conta própria, não porque a regra extraiu a condição.

*Correção:* aprovações devem ter campo de condições/ressalvas; havendo ressalva não cumprida, não é "autorizado".

**E6. O texto de maior peso jurídico da tela é redigido pela IA, sem controle.**
A regra decide o selo, mas a frase em destaque logo abaixo ("Contrato autorizado para assinatura com aprovação formal válida"), os motivos e o "Próximo passo" são texto livre do modelo. O único controle é se os códigos de evidência citados existem; o conteúdo das frases não é conferido. O que observei:

- a IA qualificou as mudanças como "materiais" — juízo jurídico que nenhuma regra fez;
- na pergunta livre, sugeriu como alternativa "reverter o sistema para a v3 aprovada" — orientação inaceitável: apaga do cadastro o pedido da contraparte para fazer a aprovação "voltar a valer";
- para Carla, mandou "solicitar acesso ao gestor da carteira" — processo e figura que não existem nas fontes;
- escreveu "R$ 2 MM", fora do padrão.

Consultoria e assessoria jurídicas são atividades privativas da advocacia (Lei 8.906/1994, art. 1º, II). O app não deve aparentar emitir opinião jurídica; deve dizer que confere se uma aprovação já dada por advogada se aplica à versão.

*Correção:* resumo, motivos e próximo passo gerados pela regra, com texto fixo. A IA, se mantida, só reescreve em linguagem simples, identificada como tal, sem orientar conduta.

### Gravidade média

**E7. Vocabulário jurídico errado: "versão vigente".**
Contrato não assinado não tem vigência; tem minuta. "Vigência" é o prazo durante o qual o contrato assinado produz efeitos. A tela usa "vigente" em todo lugar ("Versão vigente no sistema de contratos", "Arquivo vigente", "Fonte da vigência"). Um advogado lê isso como contrato já em vigor. O correto é "versão final para assinatura", "minuta cadastrada" ou "versão atual da minuta".

**E8. Um único rótulo, "Solicitar revisão", para situações juridicamente diferentes.**
O mesmo resultado cobre: versão mudou depois da aprovação; não existe aprovação; aprovação vencida; aprovador sem alçada; arquivo adulterado. As providências são distintas:

| Situação | Providência correta |
|---|---|
| Versão mudou após a aprovação | Nova aprovação da versão atual, pela mesma aprovadora |
| Não há aprovação | Submeter ao Jurídico |
| Aprovação vencida | Renovar a aprovação |
| Aprovador sem alçada para o valor | Escalar para a alçada superior |
| Arquivo não confere com o registrado | Incidente de integridade: parar e apurar |

Além disso, "revisão" não é o termo: o que falta é **aprovação**.
Mesmo problema no bloqueio: usuário inexistente e contrato inexistente saem como "Sem acesso".

**E9. Informação do contrato exposta a quem não tem acesso.**
Além do que já foi apontado (Carla vê cabeçalho e registro das rodadas), confirmei na API:

- a trilha completa é devolvida a qualquer visitante, sem identificar usuário (quem consultou, versões, motivos de bloqueio);
- o estado do contrato (versão, status, quem atualizou) e a lista de usuários com área e papel também.

Para Carla, "Sem acesso" deve significar não ver nada do contrato, inclusive histórico.

**E10. "O que mudou depois da aprovação" ignora o preâmbulo do contrato.**
A comparação só olha os blocos de cláusula. Partes, valor total e prazo ficam antes da primeira cláusula e são descartados. Se alguém trocar a contratada ou o valor no preâmbulo, o hash acusa diferença (a decisão continua correta), mas a tela mostrará que nada mudou — ou só as cláusulas. Quadro de alterações incompleto é pior do que não ter quadro.

**E11. O controle "Fonte da vigência" marca como "Conferido" o que é sinal de alerta.**
No Teste 2 aparece em verde: "Versão vigente definida pelo sistema de contratos: v4 (atualizada por joao.prado (Compras))". Compras promoveu a versão final uma versão com alteração em limite de responsabilidade, proteção de dados e rescisão, depois da aprovação jurídica. O app não confere quem pode registrar versão final; aceita o cadastro como verdade. Isso deveria aparecer como ponto de atenção, não como item conferido.

**E12. O envio para assinatura não fica amarrado ao que foi aprovado.**
Ao enviar, o registro guarda só quem e quando. Não guarda o hash do arquivo enviado, a identificação da aprovação usada, a versão da política de alçadas, nem os signatários. Depois do envio, a versão cadastrada ainda pode ser trocada. Para defender o ato depois, o registro de envio precisa dizer: este arquivo (hash), com esta aprovação, por esta pessoa, para estes signatários.

**E13. Valor conferido contra o cadastro, não contra o contrato.**
A alçada é comparada com o valor do cadastro. Se uma nova versão alterar o valor no texto e o cadastro não for atualizado, a alçada é conferida contra número errado.

## 5. O que falta para "autorizado para assinatura" ser defensável

Em ordem do que eu exigiria antes de aceitar a frase:

1. **Autenticação de quem consulta, de quem aprova e de quem envia.**
2. **Aprovação por ato autenticado**, com canal formal definido na política, campo de condições/ressalvas e possibilidade de revogação.
3. **Poderes de representação da Nimbus**: quem assina, com base em qual documento (estatuto, ata de eleição, procuração), dentro de qual limite e validade, e se é assinatura isolada ou conjunta.
4. **Poderes de representação da DataPonte**: contrato social/procuração de quem assina.
5. **Aprovação de negócio e orçamentária**, separada da jurídica.
6. **Confirmação da versão acordada com a contraparte.**
7. **Definição de quem pode registrar a versão final** e separação entre quem altera a minuta, quem aprova e quem envia.
8. **Modalidade de assinatura definida**: plataforma, tipo de assinatura e signatários. Entre particulares vale o art. 10 da MP 2.200-2/2001: certificado ICP-Brasil traz presunção de veracidade (§1º); outros meios valem se admitidos pelas partes (§2º) — por isso o contrato deve ter cláusula de aceite da assinatura eletrônica. A classificação simples/avançada/qualificada da Lei 14.063/2020 foi feita para a relação com entes públicos; entre empresas privadas é usada como referência de mercado, não como exigência legal.
9. **Força executiva**: se a empresa quer título executivo, documento particular exige duas testemunhas (CPC, art. 784, III), dispensadas no documento eletrônico quando a integridade é conferida por provedor de assinatura (CPC, art. 784, §4º).
10. **Registro de envio completo e imutável** (E12) e trava da versão depois do envio.
11. **Carimbo de data e hora na resposta** ("conferido em 05/12/2026 às 13h33, horário de Brasília, para a versão v3"). Hoje a resposta não tem data; uma captura de tela antiga serve de "prova" de autorização.
12. **Aviso de escopo**: a resposta não é parecer jurídico e não substitui a aprovação do Jurídico.

Sobre o conteúdo das alterações da v4 (útil para a tela que as mostra):

- **Cláusula 11 (24h → 72h):** o controlador deve comunicar incidente à ANPD e aos titulares (LGPD, art. 48); o regulamento da ANPD (Resolução CD/ANPD nº 15/2024) fixa três dias úteis. Dar 72 horas ao operador para avisar consome boa parte dessa janela. É a mudança mais sensível das três.
- **Cláusula 14 (multa de 20% do saldo):** é cláusula penal (Código Civil, arts. 408 a 416), sujeita a redução judicial se manifestamente excessiva (art. 413).
- **Cláusula 9 (12 → 3 meses):** não há norma específica; reduzir o teto de responsabilidade do fornecedor a um quarto é, por prática de mercado, alteração que sempre volta ao Jurídico.

## 6. LGPD e sigilo (para uso com dados reais)

Os dados da demonstração são sintéticos, então não há tratamento real. Com dados reais:

- **Envio de dados pessoais à IA:** nomes, e-mails corporativos e texto de mensagens de Slack com autor vão para o modelo. A IA precisa do cargo e do fato, não do e-mail da pessoa (princípio da necessidade, LGPD, art. 6º, III).
- **Transferência internacional:** o modelo configurado é um perfil de inferência dos EUA. Dado pessoal processado fora do Brasil exige uma das hipóteses dos arts. 33 e seguintes da LGPD.
- **Leitura de Slack e e-mail:** o app varre canais e caixas atrás de menções ao contrato. Exige política interna que avise os empregados e restrinja a busca ao necessário. Cito como prática de mercado.
- **"Abrir fonte" abre o arquivo inteiro** (todo o canal de Slack, o e-mail completo), e a regra de acesso é por carteira do contrato da demonstração, não pela fonte pedida. Com mais contratos, um usuário abriria conversas de outros.
- **A página carrega fontes tipográficas de servidor de terceiro**, o que expõe o IP de quem acessa. Ponto menor.

## 7. Linguagem das telas que um advogado não aceitaria

| Onde | Texto atual | Problema | Sugestão de direção |
|---|---|---|---|
| Selo | "Pode seguir para assinatura" | Afirma mais do que foi conferido (E1) | "Aprovação do Jurídico confere com esta versão" |
| Resumo | "Contrato autorizado para assinatura com aprovação formal válida." | Idem; texto da IA | Texto fixo da regra |
| Selo | "Solicitar revisão" | Não é revisão, é falta de aprovação; cobre casos distintos (E8) | "Não enviar: a versão atual não foi aprovada" |
| Geral | "versão vigente", "arquivo vigente", "Fonte da vigência" | Minuta não tem vigência (E7) | "versão final para assinatura" |
| Controles | "bate com", "Bateu com o esperado" | Coloquial | "confere com" |
| Controles | "Hash aprovado = hash do arquivo vigente" | Jargão sem explicação | "O arquivo é exatamente o que foi aprovado (código de integridade SHA-256)" |
| Seção | "Por que a IA respondeu isso" | Sugere que a IA decidiu | "Fundamentos da conferência" |
| Seção | "Controles conferidos em código" | Jargão de desenvolvedor | "Verificações realizadas" |
| Seção | "Evidências entregues à IA" | O leitor quer saber o que sustenta a resposta, não o que a IA recebeu | "Documentos que sustentam a resposta" |
| Evidência | "sustenta a decisão" na política de alçadas, mesmo quando a resposta é negativa | Rótulo contraditório | Papel de cada documento conforme o resultado |
| Trilha | "tentou enviar para assinatura: permitido" | Se foi permitido, enviou | "enviou para assinatura" |
| Trilha | "Controles: Autorizado. IA: Seguir." | Dois vocabulários para a mesma coisa | Um só resultado; divergência da IA só se houver |
| Ação | "Enviado para assinatura e registrado na trilha." | Nada foi enviado a ninguém; é simulação | Dizer que o envio é simulado |
| Erro | "Não deu para consultar agora" | Coloquial | "Não foi possível concluir a consulta" |
| Datas | "2026-12-15", "2026-12-04T14:42:00.000Z", hora sem data na trilha | Formato técnico; e-mail aparece em UTC, o resto em Brasília | "15/12/2026", "04/12/2026 às 11h42 (horário de Brasília)" |
| Valores | "R$ 2 MM" | Fora do padrão | "R$ 2.000.000,00" |
| Usuário | "joao.prado", "ana.souza" | Identificador de sistema em registro de auditoria | Nome completo e área |
| Cabeçalho | "com a DataPonte Tecnologia" | Parte sem denominação completa; contratante não aparece | "Nimbus Varejo S.A. (contratante) e DataPonte Tecnologia Ltda. (contratada)" |
| Seletor | "Consulta de" | Ambíguo | "Consultando como" |
| Tela | "Teste 1", "Teste 2", "Esperado/Observado", "Registro das rodadas" | Roteiro de demonstração misturado com produto | Separar visualmente o roteiro da tela de trabalho |

Também: o botão "Enviar para assinatura" aparece ativo quando o resultado é "Solicitar revisão" e para quem não tem permissão de envio. O bloqueio no servidor funciona, mas a tela oferece um ato que sabe ser vedado. Deve ficar desabilitado, com o motivo ao lado.

## 8. Melhorias (não são erros)

1. Alçada considerar a data da aprovação: cargo do aprovador e política vigentes naquele dia, substituições e delegações.
2. Alçada considerar risco, não só valor (dados pessoais, limitação de responsabilidade, exclusividade), e valor total com renovações. Prática de mercado.
3. Tratar várias aprovações: hoje, sem aprovação aplicável, o app mostra a primeira que achar; deve mostrar a mais recente e tratar revogação.
4. O hash deve ser gerado pelo sistema no ato da aprovação, não digitado no corpo de um e-mail, e calculado sobre o arquivo que de fato será assinado.
5. Mostrar, na resposta positiva, até quando ela vale (validade da aprovação: 15/12/2026).
6. Trilha com data completa, filtro por contrato e sem limite de 40 registros.
7. Cadastro da contraparte (CNPJ, situação cadastral, verificação de integridade do fornecedor). Prática de mercado.
8. Cabeçalho do contrato vindo do cadastro; hoje é texto fixo na página.

## 9. Resumo da gravidade

| Gravidade | Itens |
|---|---|
| Alta (erro) | E1 afirmação maior que a verificação · E2 e-mail sem autenticidade · E3 sem autenticação, trilha sem valor de prova · E4 "pode seguir" com v4 em aberto · E5 condição da aprovadora ignorada · E6 texto jurídico livre da IA |
| Média (erro) | E7 "vigente" · E8 rótulo único · E9 exposição a quem não tem acesso · E10 comparação ignora preâmbulo · E11 alerta marcado como conferido · E12 envio sem amarração · E13 valor do cadastro |
| Melhoria | Seção 8 |
