# GovFlex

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

Abra http://localhost:5173. O servidor local habilita o modo demo por padrão. Escolha Ana Souza para revisar e Marina Castro para aprovar. Carla Mendes pertence a outra carteira e não vê os contratos de TI. Use "Carregar exemplo fictício" para abrir duas minutas da DataPonte.

A demo usa perfis e aprovações simulados. Com IA_SIMULADA=true, a interface identifica a análise simulada. Os dados locais ficam em .data/ e sobrevivem ao reinício. Não coloque documentos de clientes nesse modo.

Para chamar o Bedrock com credenciais do ambiente:

```bash
AWS_REGION=us-east-1 IA_SIMULADA=false npm run dev
```

BEDROCK_MODEL_ID permite escolher o modelo habilitado na conta. Sem resposta do modelo ou quando a validação reprova a saída, o usuário recebe os trechos para revisão manual. Credenciais AWS não entram no navegador.

## Arquivos e comparação

- PDF com texto, DOCX, TXT e Markdown; limite de 2 MB, 80 páginas e 100 mil caracteres extraídos.
- Originais preservados com SHA-256 dos bytes, extração separada e localização por página ou parágrafo.
- Extração em worker com limite de memória e 20 segundos. PDFs com extração insuficiente bloqueiam aprovação. OCR ainda não está disponível.
- DOCX exige conferência de comentários, tabelas e alterações controladas no original.
- Alinhamento por título, conteúdo e parágrafo. Renumeração recebe identificação própria. Inclusões e remoções podem representar trechos movidos ou reescritos; o revisor confere a correspondência.
- Políticas pertencem ao contrato e têm versões e vigência. Playbooks por categoria, políticas com aprovação própria e anexos de aprovação externa ainda exigem desenvolvimento.

## Acesso e aprovação

A API usa a identidade da sessão, nunca usuarioId do corpo da requisição. Autoriza contratos, documentos e eventos pela organização e carteira. Mutações exigem cabeçalho de origem; não há CORS aberto.

Uma solicitação precisa corresponder à última minuta e à orientação vigente. O solicitante não aprova sua própria solicitação. A alçada vem do perfil cadastrado no servidor. Uma nova versão ou orientação exige nova avaliação. A revogação bloqueia o encaminhamento. A API recusa operações com revisão antiga e encaminhamentos repetidos.

O aplicativo verifica formato da saída da IA, referências e trechos literais. Essa verificação não comprova que o trecho sustenta a interpretação jurídica. O revisor precisa conferir o sentido antes de aprovar. O agente de revisão não recebe ferramentas para escrever, aprovar ou acessar outros contratos.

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
- backend/src/documentos.mjs e extracao-worker.mjs: extração e comparação.
- backend/src/revisao-ia.mjs: contexto, prompt e validação da saída.
- backend/src/auth.mjs: sessões de demo e JWT corporativo.
- backend/src/repositorio.mjs: disco, memória de testes e S3 com concorrência otimista.
- backend/src/handler.mjs: autenticação e rotas da API.
- frontend/: carteira, documentos, comparação e decisões.
- frontend/demo.html e backend/src/demo.mjs: cenários da primeira demo, restritos ao modo demo.
- ROADMAP.md: entregas, próximos passos e requisitos para uso real.
- docs/ESCRITA.md: linguagem da interface e dos agentes.

## AWS

scripts/deploy-aws.sh prepara os arquivos e publica a demo na infraestrutura descrita no script. Requer AWS CLI, buckets privados, tabela da trilha antiga, papel da Lambda e CloudFront. A publicação exige instrução do responsável. Este commit não publica a aplicação nem cria recursos AWS.

R² Solutions Group – Tech & Consulting
