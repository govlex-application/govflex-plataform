// R² Solutions Group – Tech & Consulting
// MODO SIMULADO: todos os dados fictícios da tela de consulta ficam neste arquivo.
// Nada aqui decide permissão ou aprovação. Cada cenário é uma resposta pronta, no mesmo
// formato que a API deve devolver (ver CONTRATO-API.md). Quando a API estiver no ar,
// este arquivo deixa de ser carregado pela tela (troca em fonte.js).

const LINK_FICTICIO = 'https://govlex.exemplo/fontes';

const CADASTRO_V3 = {
  id: 'ev-cadastro-v3',
  fonte: 'Cadastro de contratos',
  versao: 'v3',
  trecho: 'Contrato CTR-2026-0201, fornecedor Alfa Serviços Digitais Ltda. Versão vigente: v3, registrada em 02/12/2026.',
  link: `${LINK_FICTICIO}/cadastro/CTR-2026-0201`
};

const PERFIL_JURIDICO = { nome: 'Ana Souza', area: 'Jurídico' };
const PERFIL_MARKETING = { nome: 'Carla Mendes', area: 'Marketing' };

export const PERGUNTA_EXEMPLO = 'O contrato do fornecedor Alfa pode seguir para assinatura?';

export const CENARIOS = [
  {
    id: 'confirmada',
    nome: 'Cadastro v3 + aprovação v3',
    sessao: { perfil: PERFIL_JURIDICO },
    resposta: {
      consultaId: 'sim-0001',
      resultado: 'APROVACAO_CONFIRMADA',
      titulo: 'Contrato v3. Aprovação v3.',
      resumo: 'A aprovação do Jurídico cita a mesma versão que está vigente no cadastro de contratos.',
      proximoPasso: 'O contrato pode seguir para assinatura pelo fluxo normal.',
      evidencias: [
        CADASTRO_V3,
        {
          id: 'ev-email-v3',
          fonte: 'E-mail de aprovação',
          versao: 'v3',
          trecho: 'Aprovo a versão v3 do contrato CTR-2026-0201 com o fornecedor Alfa. Marina Costa, Diretora Jurídica, 03/12/2026.',
          link: `${LINK_FICTICIO}/email/aprovacao-CTR-2026-0201-v3`
        }
      ]
    }
  },
  {
    id: 'revisao',
    nome: 'Cadastro v3 + aprovação v2',
    sessao: { perfil: PERFIL_JURIDICO },
    resposta: {
      consultaId: 'sim-0002',
      resultado: 'PRECISA_REVISAO',
      titulo: 'Contrato v3. Aprovação v2.',
      resumo: 'A aprovação encontrada é da versão v2 e não vale para a versão vigente, que é a v3.',
      proximoPasso: 'Peça ao Jurídico a aprovação da versão v3 antes de enviar para assinatura.',
      evidencias: [
        CADASTRO_V3,
        {
          id: 'ev-email-v2',
          fonte: 'E-mail de aprovação',
          versao: 'v2',
          trecho: 'Aprovo a versão v2 do contrato CTR-2026-0201 com o fornecedor Alfa. Marina Costa, Diretora Jurídica, 28/11/2026.',
          link: `${LINK_FICTICIO}/email/aprovacao-CTR-2026-0201-v2`
        }
      ]
    }
  },
  {
    id: 'sem-evidencia',
    nome: 'Perfil sem evidência disponível',
    sessao: { perfil: PERFIL_MARKETING },
    resposta: {
      consultaId: 'sim-0003',
      resultado: 'SEM_EVIDENCIA',
      titulo: 'Sem evidência para responder.',
      resumo: 'Não há evidência disponível para responder a esta pergunta.',
      evidencias: []
    }
  }
];
