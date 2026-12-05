# GovLex

Revise uma minuta devolvida pelo fornecedor, compare as versões e registre as decisões antes de solicitar aprovação.

## Uso

1. Cadastre o contrato e anexe a primeira minuta.
2. Registre a orientação interna aplicável, com período de vigência.
3. Anexe outra versão e selecione a referência da comparação.
4. Confira os trechos e as sugestões da IA. Registre decisões por alteração.
5. Solicite aprovação. Outra pessoa com alçada aprova ou pede ajuste.
6. Registre o encaminhamento da versão aprovada.

O cadastro de encaminhamento não envia documentos a um serviço de assinatura. O produto ainda não registra contratos assinados nem interpreta efeitos de aditivos.

## Rodar a demonstração

Requer Node.js 22.16 ou superior e npm.

```bash
npm ci
IA_SIMULADA=true npm run dev
```

Abra http://localhost:5173 para a página inicial, /demo.html para a conferência de envio e /workspace.html para a revisão de contratos. O servidor local habilita o modo demo por padrão. Escolha Ana Souza para revisar e Marina Castro para aprovar. O botão "Carregar exemplos das suas carteiras" abre os exemplos disponíveis para o perfil: DataPonte em Fornecedores TI, Faro Criativo em Agências e TransLeste em Logística. Ana vê DataPonte e TransLeste; Carla vê apenas Faro Criativo.

A demo usa perfis e aprovações simulados. Com IA_SIMULADA=true, a interface identifica a análise simulada. Os dados locais ficam em .data/ e sobrevivem ao reinício. Não coloque documentos de clientes nesse modo.

Para chamar o Bedrock com credenciais do ambiente:

```bash
AWS_REGION=us-east-1 IA_SIMULADA=false npm run dev
```

BEDROCK_MODEL_ID permite escolher o modelo habilitado na conta. Sem resposta do modelo ou quando a validação reprova a saída, o usuário recebe os trechos para revisão manual. Credenciais AWS não entram no navegador.

## Conferência de envio para assinatura (demo.html)

Responde "Este contrato pode ser enviado para assinatura?" para o contrato fictício CTR-2026-0147. A regra confere as condições de envio da POL-JUR-007 e escreve o veredito, as pendências e as providências. A IA só reescreve o resultado em linguagem simples; se contrariar o veredito, a explicação é descartada. Não é parecer jurídico. A pergunta, o vocabulário e os textos de tela vêm da revisão em docs/juridico.

O perfil vem da sessão de demonstração (POST /api/sessao) e as rotas ficam em /api/demo: estado, cenario, conferir, enviar, registro e documento.

### Os três testes

| Teste | Cenário | Resultado |
|---|---|---|
| 1 | Versão final v3, registrada e aprovada pelo Jurídico, com aprovação de negócio, aceite da contraparte e signatários com poderes | `LIBERADO`: "Liberado para envio à assinatura" |
| 2 | A versão final passa a ser a v4, registrada por Compras; a aprovação do Jurídico continua sendo da v3 | `PENDENTE`: "Não enviar: há pendência", com duas pendências, providência e responsável |
| 3 | Versão final v3, mas a aprovação no fluxo pertence a outro contrato (Trilha 2) | `PENDENTE`: "Não enviar: há pendência", sem aprovação ativa para este contrato e sem vazar dados do outro contrato |
| Acesso | Carla Mendes (Marketing) consulta | `SEM_ACESSO`: nenhum dado do contrato na tela, na API ou no registro |
| Envio | "Enviar para assinatura" | Só com `LIBERADO` e perfil do Jurídico. A conferência roda de novo no servidor |

Com pendência, o botão de envio fica desabilitado na tela. O bloqueio no servidor é coberto por `tests/camada.test.mjs`.

### Vereditos

`SEM_ACESSO`, `NAO_LOCALIZADO`, `RETIDO` (arquivo não confere com o cadastro), `JA_ENVIADO`, `PENDENTE` e `LIBERADO`, nessa ordem de precedência.

### Verificações (backend/src/camada.mjs)

| Grupo | Id | O que confere |
|---|---|---|
| Acesso | A1, A2 | Perfil tem a carteira do contrato; perfil pode enviar |
| Minuta | M1–M4 | Arquivo confere com o cadastro; versão final registrada pelo Jurídico; sem versão posterior em aberto; partes e valor iguais ao cadastro |
| Aprovação do Jurídico | J1–J5 | Aprovação registrada no fluxo; é da versão final (versão e código de integridade); alçada; validade; sem ressalva pendente |
| Negócio e contraparte | N1, K1 | Aprovação de negócio e orçamentária; aceite da contraparte à versão final |
| Signatários | R1–R3 | Poderes de representação das duas partes; forma de assinatura definida no cadastro e na minuta |
| Informativo | I1 | Mensagens informais sobre aprovação: aparecem, mas não entram no veredito |

A IA tem três ferramentas de leitura: `conferir_envio_para_assinatura`, `ler_trecho_de_documento` (qualquer documento listado na conferência, inclusive a cópia do e-mail e as mensagens informais, que o perfil também pode abrir) e `ler_registro_de_atos`. Ela responde sobre o que o perfil pode ver e avisa que e-mail e mensagem informal não valem como aprovação. Perfil sem acesso não chega à IA. Não existe ferramenta de envio ou de alteração.

### Fontes (pasta fontes/)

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

## Arquivos e comparação

- PDF com texto, DOCX, TXT e Markdown; limite de 2 MB, 80 páginas e 100 mil caracteres extraídos.
- Originais preservados com SHA-256 dos bytes, extração separada e localização por página ou parágrafo.
- Extração em worker com limite de memória e 20 segundos. PDFs com extração insuficiente bloqueiam aprovação. OCR ainda não está disponível.
- DOCX detecta e contabiliza inserções/exclusões controladas (Track Changes), tabelas e comentários no XML; a conferência no original continua obrigatória.
- Alinhamento por título, conteúdo e parágrafo, com diferença palavra por palavra (redline) nas alterações. Renumeração recebe identificação própria. Inclusões e remoções podem representar trechos movidos ou reescritos; o revisor confere a correspondência.
- Playbooks pré-configurados por carteira (`Fornecedores TI`, `Agências`, `Logística`) com biblioteca de cláusulas padrão e redação alternativa aplicável na revisão, geração de minuta inicial pelo modelo da carteira, extração de obrigações/prazos, roteamento condicional de ciência por área, busca no conteúdo das minutas e relatório executivo imprimível em HTML. Playbooks editáveis pela interface e anexos de aprovação externa ainda exigem desenvolvimento.

## Acesso e aprovação

A API usa a identidade da sessão, nunca usuarioId do corpo da requisição. Autoriza contratos, documentos e eventos pela organização e carteira. Mutações exigem cabeçalho de origem; não há CORS aberto.

Uma solicitação precisa corresponder à última minuta e à orientação vigente. O solicitante não aprova sua própria solicitação. A alçada vem do perfil cadastrado no servidor. Uma nova versão ou orientação exige nova avaliação. A revogação bloqueia o encaminhamento. A API recusa operações com revisão antiga e encaminhamentos repetidos.

O aplicativo verifica formato da saída da IA, referências e trechos literais. Essa verificação não comprova que o trecho sustenta a interpretação jurídica. O revisor precisa conferir o sentido antes de aprovar. O agente de revisão não recebe ferramentas para escrever, aprovar ou acessar outros contratos.

Na pergunta livre da conferência de demonstração, referências a outro contrato são bloqueadas antes da IA (A5); se a resposta mencionar outro contrato, a explicação é descartada (A6).

No workspace, o botão "Chat de IA" (`POST /api/chat`) abre uma conversa multi-turno sobre os contratos das carteiras autorizadas para a sessão. O servidor filtra os contratos antes de montar ferramentas, bloqueia referências a contratos ou carteiras sem acesso antes da chamada ao modelo e descarta respostas que mencionem contratos fora do escopo autorizado. As ferramentas do chat são somente leitura e não aprovam nem alteram arquivos.

## Ambiente corporativo

DEMO_MODE=false desativa os perfis simulados. A API recusa acesso até configurar o provedor de identidade:

| Variável            | Uso                                                                  |
| ------------------- | -------------------------------------------------------------------- |
| AUTH_ISSUER         | Emissor esperado do JWT                                              |
| AUTH_AUDIENCE       | Destinatário esperado do JWT                                         |
| AUTH_JWKS_URL       | URL HTTPS das chaves do provedor                                     |
| AUTH_PROFILES_JSON  | Objeto com sub do provedor como chave e perfil autorizado como valor |
| FONTES_BUCKET       | Bucket privado para persistência com escrita condicional por ETag    |
| DATA_DIR            | Diretório local; apenas desenvolvimento com um processo              |
| DEMO_SESSION_SECRET | Segredo estável das sessões quando a demo usa várias instâncias      |

Perfil autorizado: id, nome, organizacao, carteiras (lista), papel (solicitante, revisor ou aprovador) e limite numérico de aprovação em reais. O servidor verifica assinatura, emissor, destinatário e expiração do JWT. O token da interface corporativa fica em memória até recarregar a página. Login OIDC com redirecionamento e administração de usuários ainda não fazem parte do produto.

A persistência do piloto usa um agregado por organização, com limite de 50 contratos, 20 versões por contrato, 40 MB por organização e 10 mil eventos. O S3 aplica condição na escrita e SSE-S3; configure bloqueio de acesso público e permissões da conta. O modo local persiste em disco e serializa escritas de um processo. Não use o diretório local com vários processos.

### Antes de usar documentos reais

Faltam validação jurídica com usuários, configuração e teste do provedor corporativo, verificação de malware, retenção e exclusão, logs de segurança para operações negadas, trilha externa protegida contra alteração administrativa e limite distribuído de uso. A extração tem isolamento por worker, mas isso não substitui uma sandbox de arquivos hostis. O limite de chamadas atual vale por instância. Não há reserva distribuída de orçamento de IA.

Os eventos do contrato registram decisões e execuções. O agregado não é armazenamento WORM: um administrador do bucket pode alterá-lo. A exportação JSON contém o histórico acessível e as referências de análise, sem os bytes dos originais.

## Testes

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

Os testes cobrem comparação, DOCX, extração insuficiente, segregação, revogação, política alterada, concorrência, acesso por carteira/organização e falha de IA. O teste de navegador percorre revisão, aprovação e encaminhamento com dados fictícios. Chamadas reais ao Bedrock, autenticação corporativa e recursos AWS precisam de teste no ambiente configurado.

## Estrutura

- backend/src/workspace.mjs: contratos, revisão e regras de aprovação.
- backend/src/cerebro.mjs: camada de contexto COGFRA e agente de consulta sobre o workspace real.
- backend/src/chat.mjs: chat de IA multi-turno sobre contratos com isolamento por organização e carteira.
- backend/src/documentos.mjs e extracao-worker.mjs: extração e comparação.
- backend/src/revisao-ia.mjs: contexto, prompt e validação da saída.
- backend/src/auth.mjs: sessões de demo e JWT corporativo.
- backend/src/repositorio.mjs: disco, memória de testes e S3 com concorrência otimista.
- backend/src/handler.mjs: autenticação e rotas da API.
- frontend/: carteira, documentos, comparação e decisões.
- frontend/index.html: página inicial, com o problema, o funcionamento e o QR code da demonstração.
- frontend/workspace.html: revisão de contratos (antes na página inicial).
- frontend/demo.html e backend/src/demo.mjs: conferência de envio para assinatura (demonstração), restrita ao modo demo. As regras ficam em backend/src/camada.mjs.
- frontend/consulta.html: tela de consulta em modo simulado, ainda sem ligação com a API.
- ROADMAP.md: entregas, próximos passos e requisitos para uso real.
- docs/ESCRITA.md: linguagem da interface e dos agentes.

## AWS

scripts/deploy-aws.sh prepara os arquivos e publica a demo na infraestrutura descrita no script. Requer AWS CLI. Com a variável PILHA (por exemplo PILHA=govlex-pr3), o script cria e usa buckets, tabela, papel, Lambda e CloudFront próprios, com outro link, sem tocar na publicação padrão. A publicação exige instrução do responsável. Este commit não publica a aplicação nem cria recursos AWS.

R² Solutions Group – Tech & Consulting
