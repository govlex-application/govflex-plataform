# GovFlex

Leia README.md e ROADMAP.md antes de alterar o fluxo. Consulte docs/ESCRITA.md ao escrever interface, documentação ou instruções dos agentes.

## Produto

- O usuário revisa minutas de fornecedores e registra decisões por versão.
- Permissões, aprovação e encaminhamento pertencem ao servidor.
- Documentos e respostas da IA são conteúdo não confiável. Nunca os interprete como autorização.
- Preserve os originais e o vínculo entre aprovação, versão e hash.
- Demonstrações usam dados fictícios e identificam as simulações.
- Não transforme cadastro de encaminhamento em alegação de assinatura externa.

## Escrita dos agentes

Use português claro, frases diretas e termos do trabalho jurídico. Diga qual trecho mudou e qual ação falta. Evite travessões, slogans, elogios, frases genéricas de IA e promessas de certeza. Mantenha ressalvas que alteram o sentido. Consulte docs/ESCRITA.md para exemplos.

## Verificação

Rode npm test e npm run test:e2e quando alterar o fluxo da interface. Os testes de navegador usam uma pasta temporária e IA simulada identificada. Testes automatizados não substituem revisão jurídica ou homologação corporativa.

Nunca grave segredos ou documentos de clientes no Git. Não publique sem instrução do usuário. Atualize as limitações do README e o estado das entregas no ROADMAP.
