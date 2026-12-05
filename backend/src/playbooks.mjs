// R² Solutions Group – Tech & Consulting
// Playbooks por carteira, biblioteca de cláusulas pré-aprovadas, roteamento por risco e extração de obrigações.

const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const PLAYBOOKS_LIST = [
  {
    id: "PB-TI-2026",
    carteira: "Fornecedores TI",
    titulo: "Playbook de Fornecedores de TI e Nuvem (2026)",
    inicio: "2026-01-01",
    fim: "2027-12-31",
    resumo:
      "Para contratos de TI e nuvem na carteira Fornecedores TI: limite de responsabilidade mínimo de 12 meses sem teto para LGPD/dolo; notificação de incidentes em até 24 horas; aviso prévio de rescisão de 30 dias; pagamento em 30 dias com reajuste pelo IPCA. Desvios em responsabilidade ou LGPD exigem ciência de Segurança/DPO e Diretoria.",
    clausulas: [
      {
        id: "PB-TI-RESP",
        tema: "Limite de responsabilidade",
        riscoPadrao: "alto",
        areaAdicional: "Diretoria Financeira",
        gatilhos: [
          /responsabilidad|indeniza|teto|limite de|dano indireto|lucros cessantes/i,
        ],
        padrao:
          "Limite equivalente a 12 meses de faturamento, sem teto para dolo ou violação de dados pessoais.",
        alternativa:
          "A responsabilidade agregada por danos diretos limita-se ao valor total pago nos últimos 12 (doze) meses anteriores ao evento, não se aplicando esta limitação a casos de dolo, culpa grave ou descumprimento da LGPD.",
      },
      {
        id: "PB-TI-LGPD",
        tema: "Notificação de incidentes e LGPD",
        riscoPadrao: "alto",
        areaAdicional: "Segurança da Informação / DPO",
        gatilhos: [
          /incidente|vazamento|lgpd|dados pessoais|notifica[çc][ãa]o|seguran[çc]a da informa/i,
        ],
        padrao:
          "Comunicação formal de incidentes de segurança ou privacidade em até 24 horas da ciência.",
        alternativa:
          "A Contratada comunicará formalmente à Contratante qualquer incidente de segurança envolvendo dados pessoais em até 24 (vinte e quatro) horas da ciência, acompanhado de plano de contenção e mitigação.",
      },
      {
        id: "PB-TI-RESC",
        tema: "Rescisão e aviso prévio",
        riscoPadrao: "medio",
        areaAdicional: "Compras / Negócio",
        gatilhos: [/rescis[ãa]o|aviso pr[ée]vio|den[úu]ncia|multa rescis|encerramento/i],
        padrao:
          "Aviso prévio de 30 dias para rescisão imotivada, com apoio à transição de dados.",
        alternativa:
          "Qualquer das partes poderá rescindir este contrato sem multa mediante aviso prévio escrito de 30 (trinta) dias, obrigando-se a Contratada a apoiar a devolução e transição dos dados.",
      },
      {
        id: "PB-TI-PAG",
        tema: "Pagamento e reajuste",
        riscoPadrao: "medio",
        areaAdicional: "Finanças",
        gatilhos: [/pagamento|nota fiscal|fatura|reajuste|ipca|igp-?m|vencimento/i],
        padrao:
          "Pagamento em 30 dias corridos após nota fiscal, com reajuste anual limitado ao IPCA.",
        alternativa:
          "O pagamento será realizado em 30 (trinta) dias corridos contados do aceite da nota fiscal, com reajuste anual restrito à variação positiva do IPCA.",
      },
    ],
  },
  {
    id: "PB-AG-2026",
    carteira: "Agências",
    titulo: "Playbook de Agências e Campanhas (2026)",
    inicio: "2026-01-01",
    fim: "2027-12-31",
    resumo:
      "Para contratos de agências e campanhas: exigir cessão integral de direitos patrimoniais das peças aprovadas, aprovação formal prévia antes da veiculação e pagamento em 30 dias após entrega comprovada.",
    clausulas: [
      {
        id: "PB-AG-PI",
        tema: "Propriedade intelectual e direitos autorais",
        riscoPadrao: "alto",
        areaAdicional: "Marketing / Marca",
        gatilhos: [
          /propriedade intelectual|direitos autorais|cess[ãa]o|imagem|pe[çc]as|cria[çc][ãa]o/i,
        ],
        padrao:
          "Cessão integral dos direitos patrimoniais das peças aprovadas para uso em todos os canais.",
        alternativa:
          "A Agência cede integralmente à Contratante os direitos patrimoniais sobre as peças e criações aprovadas, para uso em território nacional em meios digitais e impressos.",
      },
      {
        id: "PB-AG-PAG",
        tema: "Pagamento e valor da campanha",
        riscoPadrao: "medio",
        areaAdicional: "Finanças",
        gatilhos: [
          /pagamento|parcela|vencimento|valor|nota fiscal|fatura|reajuste|or[çc]amento/i,
        ],
        padrao:
          "Pagamento vinculado à entrega das etapas aprovadas, em 30 dias da nota fiscal.",
        alternativa:
          "Os pagamentos observarão o cronograma de entregas aprovadas, com vencimento em 30 (trinta) dias após emissão da nota fiscal.",
      },
      {
        id: "PB-AG-APROV",
        tema: "Aprovação de peças e cronograma",
        riscoPadrao: "medio",
        areaAdicional: "Marketing",
        gatilhos: [
          /veicula[çc][ãa]o|publica[çc][ãa]o|aprova[çc][ãa]o de pe[çc]as|aprova[çc][ãa]o formal|cronograma de campanha|campanha/i,
        ],
        padrao:
          "Nenhuma peça pode ser veiculada sem aprovação escrita da área de Marketing.",
        alternativa:
          "Toda veiculação depende de aprovação formal prévia da Contratante, respondendo a Agência por custos decorrentes de publicação sem aceite registrado.",
      },
    ],
  },
  {
    id: "PB-LOG-2026",
    carteira: "Logística",
    titulo: "Playbook de Transporte e Logística (2026)",
    inicio: "2026-01-01",
    fim: "2027-12-31",
    resumo:
      "Para contratos de transporte e logística: responsabilidade integral da transportadora por avarias ou extravios com seguro vigente, SLA de entrega definido e reajuste anual pelo IPCA.",
    clausulas: [
      {
        id: "PB-LOG-AVARIA",
        tema: "Responsabilidade por avarias e seguro",
        riscoPadrao: "alto",
        areaAdicional: "Operações / Seguros",
        gatilhos: [/avaria|extravio|sinistro|seguro|carga|responsabilidad/i],
        padrao:
          "Responsabilidade integral por avarias ou extravios desde a coleta até a entrega, com seguro RCTR-C e RCF-DC.",
        alternativa:
          "A Transportadora responde integralmente por avarias, perdas ou extravios da carga da coleta até a entrega assinada, mantendo apólices RCTR-C e RCF-DC vigentes.",
      },
      {
        id: "PB-LOG-PRAZO",
        tema: "Prazo de entrega e reajuste",
        riscoPadrao: "medio",
        areaAdicional: "Operações",
        gatilhos: [/prazo|entrega|atraso|frete|reajuste|ipca|igp-?m|sla/i],
        padrao:
          "Cumprimento do prazo da tabela anexa, penalidade por atraso injustificado e reajuste anual pelo IPCA.",
        alternativa:
          "Os prazos de entrega seguem a tabela anexa, com desconto de 2% no frete por dia de atraso injustificado e reajuste anual limitado ao IPCA.",
      },
    ],
  },
];

const PLAYBOOK_GENERICO = {
  id: "PB-GEN-2026",
  carteira: "Geral",
  titulo: "Playbook Contratual Padrão (2026)",
  inicio: "2026-01-01",
  fim: "2027-12-31",
  resumo:
    "Conferir objeto, valor, prazo de pagamento em 30 dias, aviso prévio de rescisão de 30 dias e responsabilidade proporcional ao contrato.",
  clausulas: [
    {
      id: "PB-GEN-RESP",
      tema: "Responsabilidade",
      riscoPadrao: "alto",
      areaAdicional: "Diretoria Financeira",
      gatilhos: [/responsabilidad|indeniza|multa|penalidad/i],
      padrao: "Responsabilidade proporcional ao valor contratado.",
      alternativa:
        "A responsabilidade por danos diretos limita-se ao valor total do contrato, ressalvados casos de dolo ou descumprimento legal.",
    },
    {
      id: "PB-GEN-PAG",
      tema: "Pagamento e vigência",
      riscoPadrao: "medio",
      areaAdicional: "Finanças",
      gatilhos: [/pagamento|vig[êe]ncia|prazo|reajuste|rescis[ãa]o/i],
      padrao: "Pagamento em 30 dias após aceite da nota fiscal e reajuste pelo IPCA.",
      alternativa:
        "O pagamento ocorrerá em 30 (trinta) dias após o aceite da nota fiscal, com reajuste anual pelo IPCA.",
    },
  ],
};

export function listarPlaybooks(carteiras = null) {
  if (!Array.isArray(carteiras)) return PLAYBOOKS_LIST;
  return PLAYBOOKS_LIST.filter((p) => carteiras.includes(p.carteira));
}

export function obterPlaybook(carteira) {
  return (
    PLAYBOOKS_LIST.find((p) => p.carteira === carteira) || {
      ...PLAYBOOK_GENERICO,
      carteira: carteira || "Geral",
    }
  );
}

export function classificarAlteracao(alteracao, carteira) {
  const pb = obterPlaybook(carteira);
  const texto = [alteracao.antes?.texto || "", alteracao.depois?.texto || ""]
    .join("\n")
    .trim();
  const textoAlterado = Array.isArray(alteracao.redline)
    ? alteracao.redline
        .filter((t) => t.tipo === "removido" || t.tipo === "incluido")
        .map((t) => t.texto)
        .join(" ")
        .trim()
    : "";
  const clausula =
    (textoAlterado &&
      pb.clausulas.find((c) =>
        c.gatilhos.some((rx) => rx.test(textoAlterado)),
      )) ||
    pb.clausulas.find((c) => c.gatilhos.some((rx) => rx.test(texto)));
  if (clausula) {
    return {
      risco: alteracao.tipo === "remocao" ? "alto" : clausula.riscoPadrao,
      tema: clausula.tema,
      clausulaId: clausula.id,
      areaAdicional: clausula.areaAdicional,
      padrao: clausula.padrao,
      alternativa: clausula.alternativa,
    };
  }
  if (alteracao.tipo === "remocao") {
    return {
      risco: "alto",
      tema: "Remoção de cláusula",
      clausulaId: null,
      areaAdicional: null,
      padrao: "Confirmar se a supressão foi autorizada pela área responsável.",
      alternativa: null,
    };
  }
  if (alteracao.tipo === "renumeracao" || alteracao.tipo === "apresentacao") {
    return {
      risco: "baixo",
      tema: "Estrutura ou apresentação",
      clausulaId: null,
      areaAdicional: null,
      padrao: "Confirmar que não houve alteração de sentido material.",
      alternativa: null,
    };
  }
  return {
    risco: "medio",
    tema: "Alteração contratual geral",
    clausulaId: null,
    areaAdicional: null,
    padrao: "Conferir aderência à orientação interna vigente.",
    alternativa: null,
  };
}

export function calcularTrilhasAprovacao(contrato, alteracoes = []) {
  const atual = contrato.versoes?.at(-1);
  const politicaAtual = contrato.politicas?.at(-1);
  const pareceres = (contrato.pareceresArea || []).filter(
    (p) => !atual || p.versaoId === atual.id,
  );
  const trilhas = [
    {
      area: "Jurídico",
      obrigatoria: true,
      motivo: "Revisão jurídica e aprovação por alçada da versão atual.",
      alteracaoIds: [],
      status: contrato.aprovacoes?.some(
        (a) =>
          atual &&
          politicaAtual &&
          a.versaoId === atual.id &&
          a.hash === atual.hash &&
          a.politicaId === politicaAtual.id &&
          !a.revogadaEm,
      )
        ? "aprovada"
        : "pendente",
    },
  ];

  const porArea = new Map();
  if (Number(contrato.valor) >= 500000) {
    porArea.set("Finanças / Diretoria", {
      area: "Finanças / Diretoria",
      obrigatoria: false,
      motivo: `Valor total igual ou superior a R$ 500.000,00 (${brl(contrato.valor)}).`,
      alteracaoIds: [],
    });
  }
  for (const alt of alteracoes) {
    const cls = alt.enquadramento || classificarAlteracao(alt, contrato.carteira);
    if (cls.areaAdicional && ["alto", "medio"].includes(cls.risco)) {
      const atualArea = porArea.get(cls.areaAdicional) || {
        area: cls.areaAdicional,
        obrigatoria: cls.risco === "alto",
        motivo: `Alteração de risco ${cls.risco} em ${cls.tema}.`,
        alteracaoIds: [],
      };
      if (cls.risco === "alto") atualArea.obrigatoria = true;
      if (!atualArea.alteracaoIds.includes(alt.id))
        atualArea.alteracaoIds.push(alt.id);
      porArea.set(cls.areaAdicional, atualArea);
    }
  }

  for (const item of porArea.values()) {
    const parecer = pareceres.find((p) => p.area === item.area);
    trilhas.push({
      ...item,
      status: parecer ? parecer.decisao : "pendente",
      parecer: parecer || null,
    });
  }
  return trilhas;
}

export function extrairObrigacoes(texto = "") {
  if (!texto || typeof texto !== "string") return [];
  const linhas = texto
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);

  const regras = [
    {
      tipo: "pagamento",
      titulo: "Prazo de pagamento",
      rx: /(pagamento|fatura|nota fiscal|vencimento)[^.\n]{0,90}?(\d+\s*(?:\([^)]+\)\s*)?dias(?:\s+(?:corridos|[úu]teis))?)/i,
    },
    {
      tipo: "incidentes",
      titulo: "Notificação de incidentes",
      rx: /(incidente|vazamento|dados pessoais|seguran[çc]a)[^.\n]{0,90}?(\d+\s*(?:\([^)]+\)\s*)?(?:horas|dias))/i,
    },
    {
      tipo: "rescisao",
      titulo: "Aviso prévio de rescisão",
      rx: /(rescis[ãa]o|rescind(?:ir|a|ido|ida)?|resili[çc][ãa]o|resilir|den[úu]ncia)[^.;\n]{0,100}?(\d+\s*(?:\([^)]+\)\s*)?dias)/i,
    },
    {
      tipo: "nao_renovacao",
      titulo: "Aviso prévio de não renovação",
      rx: /(renova[çc][ãa]o|prorroga[çc][ãa]o)[^.;\n]{0,120}?(?:aviso pr[ée]vio|anteced[êe]ncia|notifica[çc][ãa]o)[^.;\n]{0,40}?(\d+\s*(?:\([^)]+\)\s*)?dias)|(aviso pr[ée]vio|anteced[êe]ncia)[^.;\n]{0,40}?(\d+\s*(?:\([^)]+\)\s*)?dias)[^.;\n]{0,60}?(?:renova[çc][ãa]o|prorroga[çc][ãa]o)/i,
    },
    {
      tipo: "vigencia",
      titulo: "Vigência ou renovação",
      rx: /(vig[êe]ncia|prazo contratual|renova[çc][ãa]o|prestar[áa])[^.\n]{0,90}?(\d+\s*(?:\([^)]+\)\s*)?(?:meses|anos|dias)|renova[çc][ãa]o autom[áa]tica)/i,
    },
    {
      tipo: "reajuste",
      titulo: "Índice de reajuste",
      rx: /(reajuste|corre[çc][ãa]o monet[áa]ria)[^.\n]{0,80}?(IPCA|IGP-?M|INPC|CDI)/i,
    },
    {
      tipo: "responsabilidade",
      titulo: "Limite de responsabilidade",
      rx: /(responsabilidad|indeniza|teto)[^.\n]{0,90}?(\d+\s*(?:\([^)]+\)\s*)?(?:meses|%)|valor total do contrato)/i,
    },
  ];

  const encontradas = [];
  for (const regra of regras) {
    for (const linha of linhas) {
      const m = linha.match(regra.rx);
      if (m) {
        encontradas.push({
          tipo: regra.tipo,
          titulo: regra.titulo,
          valorDetectado: (m[2] || m[4] || "").trim(),
          trecho: linha.slice(0, 220),
        });
        break;
      }
    }
  }
  return encontradas;
}

export function gerarMinutaModelo(contrato) {
  const pb = obterPlaybook(contrato.carteira);
  const hoje = new Date().toISOString().slice(0, 10);
  const clausulasTexto = pb.clausulas
    .map(
      (c, idx) =>
        `## Cláusula ${idx + 3} - ${c.tema}\n${c.alternativa}`,
    )
    .join("\n\n");

  const conteudo = `# MINUTA PADRÃO DE CONTRATO (${pb.id})

Data de geração: ${hoje}
Carteira: ${contrato.carteira}
Contratada: ${contrato.contraparte}

## Cláusula 1 - Objeto
A Contratada prestará os serviços referentes a: ${contrato.objeto}.

## Cláusula 2 - Valor e Vigência
O valor total estimado deste contrato é de ${brl(contrato.valor)}, com vigência inicial de 12 (doze) meses a contar da assinatura, vedada a renovação automática sem aviso prévio de 30 (trinta) dias.

${clausulasTexto}

## Cláusula ${pb.clausulas.length + 3} - Foro
Fica eleito o foro da comarca de São Paulo/SP para dirimir quaisquer controvérsias oriundas deste instrumento.
`;
  const slug = contrato.contraparte
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return {
    nome: `minuta-padrao-${slug || "contrato"}.md`,
    conteudo,
    playbookId: pb.id,
  };
}
