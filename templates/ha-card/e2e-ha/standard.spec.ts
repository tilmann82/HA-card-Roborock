import {
  analyzeContrast,
  assertCardFits,
  assertDarkerThan,
  assertFocusIndicator,
  assertNoContrastViolations,
  CARD_WIDTHS,
  COLOR_SCHEMES,
  expect,
  findPickerEntry,
  focusCardByKeyboard,
  focusSkipReason,
  installRenderCounter,
  matchesPickerSearch,
  measureCardLayout,
  readCardBackground,
  readRenderCount,
  shootDashboard,
  test,
} from "@factory/ha-e2e";

type Page = Parameters<typeof analyzeContrast>[0];
type Locator = ReturnType<Page["locator"]>;

// Standard checks against the real HA test instance (`pnpm test:ha`). Adapt the entities and
// expectations in `ha-e2e.config.json` to the card.

test("AC-25 smoke: the card is visible and shows the state of the main entity", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const response = await ha.rest("GET", `/api/states/${cardConfig.entities.main}`);
  const { state } = response.body as { state: string };
  await openView("karten");

  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();
  await expect(haPage.locator("hui-error-card")).toHaveCount(0);
  // Adapt this if the card formats the state (unit, rounding, translation).
  await expect(card).toContainText(state);
});

test("AC-26 live update: the card shows a new driver value without reloading", async ({
  ha,
  haPage,
  openView,
  cardConfig,
  restore,
}) => {
  void restore;
  const { driver } = cardConfig.entities;
  const domain = driver.id.split(".")[0];
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();
  await expect(card).toContainText(String(driver.initial));

  await ha.rest("POST", `/api/services/${domain}/set_value`, {
    entity_id: driver.id,
    value: driver.changed,
  });

  await expect(card).toContainText(driver.expectedDisplay);
});

// The card picker and edit-mode selectors below follow the HA frontend; adapt them if a new HA
// version renames them.

/**
 * Opens the "add card" dialog in edit mode and searches the "by card" list (HA 2026.12 opens it on
 * the "by entity" tab, whose search finds entities only). The tab is picked by position, not by
 * its translated label, so it works in every language.
 */
async function openCardPicker(haPage: Page, search: string): Promise<Locator> {
  await haPage.getByRole("button", { name: /Karte hinzufügen|Add card/i }).click();
  const dialog = haPage.locator("hui-dialog-create-card, ha-dialog").first();
  await dialog.getByRole("tab").nth(1).click();
  await dialog.locator("hui-card-picker input").first().fill(search);
  return dialog;
}

test("AC-27 card picker: the card is listed with name and description from customCards", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten", { edit: true });
  const customCards = await haPage.evaluate(
    () => (window as unknown as { customCards?: { type: string }[] }).customCards,
  );
  const entry = findPickerEntry(customCards, cardConfig);
  expect(entry, "card is not registered in window.customCards").toBeDefined();

  const dialog = await openCardPicker(haPage, cardConfig.picker.search);

  expect(entry?.name).toBe(cardConfig.picker.name);
  expect(entry?.description, "customCards entry has no description").toBeTruthy();
  expect(
    entry && matchesPickerSearch(entry, cardConfig.picker.search),
    "picker search does not match name or description",
  ).toBe(true);
  const listed = dialog.locator("hui-card-picker").getByText(cardConfig.picker.name).first();
  await expect(listed).toBeVisible();
  await expect(
    dialog.locator("hui-card-picker").getByRole("button", { name: cardConfig.picker.name }).first(),
  ).toBeVisible();
  // HA 2026.12 shows the description in the picker only for entries without a live preview; a card
  // with `getStubConfig` gets a preview instead, so the description is checked at its source.
});

test("AC-28 sample configuration: the preview shows the card and cancelling saves nothing", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const before = await ha.callWs({
    type: "lovelace/config",
    url_path: cardConfig.dashboard.urlPath,
  });
  await openView("karten", { edit: true });
  const dialog = await openCardPicker(haPage, cardConfig.picker.search);

  // The whole picker tile is a button named like the card; its visible title is aria-hidden.
  await dialog
    .locator("hui-card-picker")
    .getByRole("button", { name: cardConfig.picker.name })
    .first()
    .click();

  // Picking a card replaces the picker with the card editor dialog (preview plus YAML).
  const editor = haPage.locator("hui-dialog-edit-card");
  await expect(editor.locator(cardConfig.element)).toBeVisible();
  await expect(editor.locator("hui-error-card")).toHaveCount(0);
  await editor.getByRole("button", { name: /Abbrechen|Cancel/i }).click();
  const after = await ha.callWs({
    type: "lovelace/config",
    url_path: cardConfig.dashboard.urlPath,
  });
  expect(after).toEqual(before);
});

test("AC-29 render count: changing the driver entity renders the card again", async ({
  ha,
  haPage,
  openView,
  cardConfig,
  restore,
}) => {
  void restore;
  const { driver } = cardConfig.entities;
  await haPage.addInitScript(installRenderCounter, { element: cardConfig.element });
  await openView("karten");
  await expect(haPage.locator(cardConfig.element).first()).toBeVisible();
  const before = await haPage.evaluate(readRenderCount);

  await ha.rest("POST", `/api/services/${driver.id.split(".")[0]}/set_value`, {
    entity_id: driver.id,
    value: driver.changed,
  });

  await expect.poll(() => haPage.evaluate(readRenderCount)).toBeGreaterThan(before);
});

test("AC-30 render count: toggling the foreign entity renders no card again", async ({
  ha,
  haPage,
  openView,
  cardConfig,
  restore,
}) => {
  void restore;
  const { foreign } = cardConfig.entities;
  await haPage.addInitScript(installRenderCounter, { element: cardConfig.element });
  await openView("karten");
  await expect(haPage.locator(cardConfig.element).first()).toBeVisible();
  const before = await haPage.evaluate(readRenderCount);
  expect(before, "render counter never counted a render").toBeGreaterThan(0);
  const previous = ((await ha.rest("GET", `/api/states/${foreign}`)).body as { state: string })
    .state;

  await ha.rest("POST", `/api/services/${foreign.split(".")[0]}/toggle`, { entity_id: foreign });
  // HA has reported the change to the frontend as soon as hass holds the new state.
  await haPage.waitForFunction(
    ({ id, old }) => {
      const root = document.querySelector("home-assistant") as unknown as {
        hass?: { states: Record<string, { state: string }> };
      } | null;
      return root?.hass?.states[id]?.state !== old;
    },
    { id: foreign, old: previous },
  );
  // Give a (wrongly) triggered render time to happen: two animation frames after hass changed.
  await haPage.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

  expect(await haPage.evaluate(readRenderCount)).toBe(before);
});

// Appearance checks. The browser color scheme is emulated per describe block; HA follows it with
// its default theme.

test.describe("browser color scheme: light", () => {
  test.use({ colorScheme: "light" });

  test("AC-31 contrast light: axe reports no color-contrast violation in the light scheme", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

    const results = await analyzeContrast(haPage, cardConfig.element);

    assertNoContrastViolations(results, "light scheme");
  });
});

test.describe("browser color scheme: dark", () => {
  test.use({ colorScheme: "dark" });

  test("AC-32 contrast dark: axe reports no color-contrast violation in the dark scheme", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

    const results = await analyzeContrast(haPage, cardConfig.element);

    assertNoContrastViolations(results, "dark scheme");
  });

  test("AC-32 dark theme applied: the card background is darker than in the light scheme", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("karten");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();
    const dark = await readCardBackground(haPage, cardConfig.element);

    await haPage.emulateMedia({ colorScheme: "light" });
    await openView("karten");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();
    const light = await readCardBackground(haPage, cardConfig.element);

    assertDarkerThan(dark, light);
  });
});

for (const scheme of COLOR_SCHEMES) {
  test.describe(`focus in the ${scheme} scheme`, () => {
    test.use({ colorScheme: scheme });

    test(`AC-33 focus (${scheme}): a focused card shows a visible, unclipped indicator inside ha-card`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      // AC-43: a card without a focusable element is skipped visibly with a reason, not passed.
      const reason = focusSkipReason(cardConfig);
      test.skip(reason !== undefined, reason);
      await openView("karten");
      await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

      const state = await focusCardByKeyboard(haPage, cardConfig.element);

      assertFocusIndicator(state);
    });
  });
}

test("AC-43 focus skip: the focus check runs exactly when the configuration marks the card as focusable", ({
  cardConfig,
}) => {
  expect(focusSkipReason(cardConfig) === undefined).toBe(cardConfig.focusable);
});

for (const width of CARD_WIDTHS) {
  test(`AC-34 width: title and value stay inside a card of about ${width} px with a long name`, async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("breite");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

    const { cardWidth, layout } = await measureCardLayout(haPage, cardConfig.element, width);

    assertCardFits(layout, `${width} px (${cardWidth} px)`);
  });
}

for (const scheme of COLOR_SCHEMES) {
  test.describe(`screenshot in the ${scheme} scheme`, () => {
    test.use({ colorScheme: scheme });

    test(`AC-35 screenshot (${scheme}): a full-page screenshot of the dashboard is written`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      await openView("karten");
      await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

      const shot = await shootDashboard(haPage, scheme);

      expect(shot.bytes, `size of ${shot.path}`).toBeGreaterThan(0);
    });
  });
}
