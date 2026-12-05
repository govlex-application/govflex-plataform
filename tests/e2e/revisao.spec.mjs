import { test, expect } from "@playwright/test";

test("revisão, aprovação por outra pessoa, encaminhamento e carteira restrita", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/workspace.html");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Contratos", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Carregar exemplos das suas carteiras" })
    .click();
  await expect(
    page.getByRole("heading", { name: "DataPonte Tecnologia (fictícia)" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /TransLeste Logística \(fictícia\)/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Consultar contexto" }).click();
  await expect(page.getByText("Exige revisão", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ver original" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Fechar" })
    .click();
  await page.getByRole("button", { name: "Comparar e analisar" }).click();
  await expect(
    page.getByRole("heading", { name: "Revisão das alterações" }),
  ).toBeVisible();
  await expect(
    page.getByText("Análise local", { exact: true }),
  ).toBeVisible();
  const count = await page.locator("article.diff").count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const item = page.locator("article.diff").nth(i);
    await item
      .getByLabel("Justificativa ou instrução")
      .fill(
        "Conferi os trechos e a orientação. Encaminhar para aprovação do Jurídico.",
      );
    await item.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(item.locator(".badge")).toHaveText("conferida");
  }
  await page.getByRole("button", { name: "Trocar perfil" }).click();
  await page.getByLabel("Perfil da demonstração").selectOption("joao.prado");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page
    .getByRole("button", { name: /Devolvida para sua resposta/ })
    .click();
  await page
    .getByLabel("Sua resposta")
    .fill("Conferi os pontos indicados e atualizei as informações.");
  await page
    .getByRole("button", { name: "Responder à devolução" })
    .click();
  await page.getByRole("button", { name: "Trocar perfil" }).click();
  await page.getByLabel("Perfil da demonstração").selectOption("ana.souza");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#contracts button").first().click();
  await page
    .getByRole("button", { name: "Solicitar aprovação da versão 2" })
    .click();
  await expect(
    page.getByText("Aguarde a decisão de um aprovador com alçada."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Trocar perfil" }).click();
  await page.getByLabel("Perfil da demonstração").selectOption("marina.castro");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator("#contracts button").first().click();
  await page
    .getByLabel("Justificativa", { exact: true })
    .fill("Conferi o documento e a revisão. Aprovo esta versão.");
  await page
    .getByRole("button", { name: "Registrar decisão", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Registrar encaminhamento", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Consultar contexto" }).click();
  await expect(
    page.getByText("Pronto para encaminhamento", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Registrar encaminhamento", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Registrar encaminhamento", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Abrir documento" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Fechar" })
    .click();
  await page.getByRole("button", { name: "Trocar perfil" }).click();
  await page.getByLabel("Perfil da demonstração").selectOption("carla.mendes");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("Nenhum contrato neste filtro.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "DataPonte Tecnologia (fictícia)" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Carregar exemplos das suas carteiras" })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Faro Criativo Comunicação (fictícia)",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "TransLeste Logística (fictícia)" }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("cadastro e upload de arquivo pela interface", async ({ page }) => {
  await page.goto("/workspace.html");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("button", { name: "Novo", exact: true }).click();
  await page.getByLabel("Objeto", { exact: true }).fill("Serviços de dados");
  await page
    .getByLabel("Contraparte", { exact: true })
    .fill("Fornecedor de teste");
  await page.getByLabel("Valor total em reais").fill("1000");
  await page.getByRole("button", { name: "Cadastrar contrato" }).click();
  await page.getByText("Anexar nova minuta", { exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "minuta.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "O fornecedor prestará os serviços de dados por doze meses. O pagamento ocorrerá em trinta dias após a nota fiscal.",
    ),
  });
  await page
    .getByRole("button", { name: "Anexar minuta", exact: true })
    .click();
  await expect(
    page.getByText("Versão 1: minuta.txt", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("dicas guiadas em balão no primeiro contato e reabertura", async ({
  page,
}) => {
  await page.goto("/workspace.html");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const bubble = page.locator(".tour-bubble");
  await expect(bubble).toBeVisible();
  await expect(bubble.locator(".tour-title")).toHaveText("Cadastrar contrato");
  await expect(page.locator("#newContract")).toHaveClass(/tour-target/);

  await bubble.getByRole("button", { name: "Próximo" }).click();
  await expect(bubble.locator(".tour-title")).toHaveText("Buscar na carteira");
  await expect(page.locator("#search")).toHaveClass(/tour-target/);

  await bubble.getByRole("button", { name: "Anterior" }).click();
  await expect(bubble.locator(".tour-title")).toHaveText("Cadastrar contrato");

  await page.getByRole("button", { name: "Novo", exact: true }).click();
  await expect(page.locator("#createDialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#createDialog")).toBeHidden();
  await expect(bubble).toBeVisible();
  await expect(bubble.locator(".tour-title")).toHaveText("Cadastrar contrato");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });

  await bubble.getByRole("button", { name: "Pular" }).click();
  await expect(bubble).toBeHidden();

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Contratos", exact: true }),
  ).toBeVisible();
  await expect(bubble).toBeHidden();

  if ((await page.locator("#contracts button").count()) === 0) {
    await page
      .getByRole("button", { name: "Carregar exemplos das suas carteiras" })
      .click();
  } else {
    await page.locator("#contracts button").first().click();
  }
  await expect(page.locator('[data-tour="documentos"]')).toBeVisible();

  await page.getByRole("button", { name: "Guia da página" }).focus();
  await page.keyboard.press("Enter");
  await expect(bubble).toBeVisible();
  const stepText = await bubble.locator(".tour-step").textContent();
  const total = Number(stepText.match(/de (\d+)/)?.[1] || 0);
  expect(total).toBeGreaterThanOrEqual(10);
  await page.keyboard.press("ArrowRight");
  await expect(bubble.locator(".tour-title")).toHaveText("Buscar na carteira");
  await page.keyboard.press("Escape");
  await expect(bubble).toBeHidden();
  await expect(page.locator("#startTour")).toBeFocused();

  await page.goto("/demo.html");
  await page.locator('[data-perfil="ana.souza"]').click();
  const demoBubble = page.locator(".tour-bubble");
  await expect(demoBubble).toBeVisible();
  await expect(demoBubble.locator(".tour-title")).toHaveText(
    "Dados do contrato",
  );
  await demoBubble.getByRole("button", { name: "Próximo" }).click();
  await expect(demoBubble.locator(".tour-title")).toHaveText(
    "Roteiro dos testes",
  );
  await demoBubble.getByRole("button", { name: "Próximo" }).click();
  await demoBubble.getByRole("button", { name: "Próximo" }).click();
  await expect(demoBubble.locator(".tour-title")).toHaveText(
    "Registro de atos",
  );
  await page.locator("#teste1").click();
  await expect(page.locator("#resultado")).toBeVisible();
  await expect(demoBubble.locator(".tour-title")).toHaveText(
    "Registro de atos",
  );
  await demoBubble.getByRole("button", { name: "Pular" }).click();
  await expect(demoBubble).toBeHidden();
  await page.getByRole("button", { name: "Guia da página" }).click();
  await expect(demoBubble).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("recursos CLM na demo: playbook, geração de minuta, busca por cláusula, redline e ciência de área", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/workspace.html");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.locator(".tour-bubble").getByRole("button", { name: "Pular" }).click();

  await page.getByRole("button", { name: "Novo", exact: true }).click();
  await page.getByLabel("Objeto", { exact: true }).fill("Serviços de nuvem CLM");
  await page.getByLabel("Contraparte", { exact: true }).fill("Nuvem Exemplo SA");
  await page.getByLabel("Valor total em reais").fill("800000");
  await page.getByRole("button", { name: "Cadastrar contrato" }).click();

  await page
    .getByRole("button", { name: "Gerar minuta pelo modelo da carteira" })
    .click();
  await expect(page.getByText(/Modelo PB-TI-2026/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Obrigações e prazos detectados" }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: /Aplicar playbook da carteira/ })
    .click();
  await expect(
    page.getByRole("heading", { name: /Playbook de Fornecedores de TI/ }),
  ).toBeVisible();

  await page.getByLabel("Buscar").fill("LGPD");
  await expect(page.locator(".search-hit").first()).toBeVisible();
  await page.getByLabel("Buscar").fill("");

  const dataPonteBtn = page
    .locator("#contracts button")
    .filter({ hasText: "DataPonte Tecnologia (fictícia)" });
  if ((await dataPonteBtn.count()) === 0) {
    await page
      .getByRole("button", { name: "Carregar exemplos das suas carteiras" })
      .click();
  } else {
    await dataPonteBtn.first().click();
  }
  await expect(
    page.getByRole("heading", { name: "DataPonte Tecnologia (fictícia)" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Comparar e analisar" }).click();
  await expect(page.locator(".redline del").first()).toBeVisible();
  await expect(page.locator(".redline ins").first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Usar redação alternativa" }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Usar redação alternativa" })
    .first()
    .click();

  await page.getByText(/Registrar ciência de/).first().click();
  await page
    .getByLabel("Observação da área")
    .first()
    .fill("Ciente do risco de responsabilidade; manter limite de 12 meses.");
  await page
    .getByRole("button", { name: "Salvar ciência da área" })
    .first()
    .click();
  await expect(page.getByText("Ciência registrada").first()).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("chat de IA responde sobre contratos autorizados e bloqueia contratos sem acesso", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/workspace.html");
  await expect(page.locator("#openChat")).toBeHidden();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Contratos", exact: true }),
  ).toBeVisible();
  if ((await page.locator("#contracts button").count()) === 0) {
    await page
      .getByRole("button", { name: "Carregar exemplos das suas carteiras" })
      .click();
  }

  const openChatBtn = page.getByRole("button", {
    name: "Chat de IA",
    exact: true,
  });
  await expect(openChatBtn).toBeVisible();
  const vp = page.viewportSize();
  const fabBox = await openChatBtn.boundingBox();
  expect(fabBox.x + fabBox.width).toBeGreaterThanOrEqual(vp.width - 40);
  expect(fabBox.y + fabBox.height).toBeGreaterThanOrEqual(vp.height - 40);

  await openChatBtn.click();
  const drawer = page.locator("#chatDrawer");
  await expect(drawer).toBeVisible();
  await expect(openChatBtn).toBeHidden();
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox.x + drawerBox.width).toBeGreaterThanOrEqual(vp.width - 40);
  expect(drawerBox.y + drawerBox.height).toBeGreaterThanOrEqual(vp.height - 40);
  expect(drawerBox.y).toBeGreaterThan(0);
  await expect(drawer.locator("#chatAccessNote")).toContainText(
    "Fornecedores TI, Logística",
  );

  // Escopo: todos os contratos da carteira da Ana
  await drawer.locator("#chatScope").selectOption("");
  await drawer
    .getByRole("button", {
      name: "Quais contratos estão disponíveis na minha carteira?",
    })
    .click();
  await expect(drawer.locator(".chat-msg-body").last()).toContainText(
    "DataPonte",
  );
  await expect(drawer.locator(".chat-msg-body").last()).toContainText(
    "TransLeste",
  );

  // Ana não tem acesso à carteira Agências (Faro Criativo)
  await drawer
    .locator("#chatInput")
    .fill("Qual o valor do contrato da Faro Criativo?");
  await drawer.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(drawer.locator(".chat-msg-body").last()).toContainText(
    "Não encontrei esse contrato nas suas carteiras autorizadas.",
  );

  // Rascunho não enviado da Ana não pode permanecer ao trocar para Carla
  await drawer
    .locator("#chatInput")
    .fill("Rascunho privado da Ana sobre DataPonte");

  // Troca para Carla Mendes: histórico e rascunho limpam e gaveta fecha
  await drawer.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(openChatBtn).toBeVisible();
  await expect(openChatBtn).toBeFocused();
  await page.getByRole("button", { name: "Trocar perfil" }).click();
  await expect(openChatBtn).toBeHidden();
  await page.getByLabel("Perfil da demonstração").selectOption("carla.mendes");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Contratos", exact: true }),
  ).toBeVisible();
  if ((await page.locator("#contracts button").count()) === 0) {
    await page
      .getByRole("button", { name: "Carregar exemplos das suas carteiras" })
      .click();
  }

  await page.getByRole("button", { name: "Chat de IA", exact: true }).click();
  await expect(drawer).toBeVisible();
  await expect(drawer.locator(".chat-msg")).toHaveCount(0);
  await expect(drawer.locator("#chatInput")).toHaveValue("");
  await expect(drawer.locator("#chatAccessNote")).toContainText("Agências");

  await drawer
    .locator("#chatInput")
    .fill("Quais contratos estão disponíveis na minha carteira?");
  await drawer.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(drawer.locator(".chat-msg-body").last()).toContainText(
    "Faro Criativo",
  );
  await expect(drawer.locator(".chat-msg-body").last()).not.toContainText(
    "DataPonte",
  );

  // Carla pergunta sobre contrato da DataPonte (sem acesso)
  await drawer
    .locator("#chatInput")
    .fill("Me fale sobre o contrato da DataPonte");
  await drawer.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(drawer.locator(".chat-msg-body").last()).toContainText(
    "Não encontrei esse contrato nas suas carteiras autorizadas.",
  );

  // Responsivo no celular com a gaveta aberta (inclusive tela baixa)
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 440 });
  const msgsBox = await drawer.locator("#chatMessages").boundingBox();
  expect(msgsBox.height).toBeGreaterThanOrEqual(140);

  // Botão flutuante permanece fixo no canto mesmo destacado pelo guia
  await drawer.getByRole("button", { name: "Fechar", exact: true }).click();
  const fabPosDuringTour = await page.evaluate(() => {
    const el = document.getElementById("openChat");
    el.classList.add("tour-target");
    const pos = getComputedStyle(el).position;
    el.classList.remove("tour-target");
    return pos;
  });
  expect(fabPosDuringTour).toBe("fixed");
  expect(errors).toEqual([]);
});
