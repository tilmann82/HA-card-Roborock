import {
  analyzeContrast,
  assertNoContrastViolations,
  COLOR_SCHEMES,
  expect,
  test,
} from "@factory/ha-e2e";

// Roborock checks against the real HA test instance (`pnpm test:ha`). The instance provides the
// template vacuum `vacuum.robert` and template sensors (dev/homeassistant/config/configuration.yaml);
// the dashboard card in ha-e2e.config.json overrides the roles with those sensors, because template
// entities are not on the roborock platform. Selectors of the HA editor follow HA 2026.12.

// The assertions expect German texts ("Zum Dock", "Lädt"); the HA frontend takes the language
// from the browser.
test.use({ locale: "de-DE" });

const STATE_SELECT = "input_select.robert_zustand";
const VACUUM = "vacuum.robert";

type Page = Parameters<typeof analyzeContrast>[0];
type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];

async function setRobert(ha: Ha, option: string): Promise<void> {
  await ha.rest("POST", "/api/services/input_select/select_option", {
    entity_id: STATE_SELECT,
    option,
  });
}

async function vacuumState(ha: Ha): Promise<string> {
  return ((await ha.rest("GET", `/api/states/${VACUUM}`)).body as { state: string }).state;
}

test.afterEach(async ({ ha }) => {
  await setRobert(ha, "docked");
});

test("AC-9 status: the card shows status, battery and progress of the overridden sensors", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");

  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();
  await expect(haPage.locator("hui-error-card")).toHaveCount(0);
  await expect(card).toContainText("80 %");
  await expect(card).toContainText("40 %");
  await expect(card).toContainText(/docked/i);
});

test("AC-11 controls: the template vacuum offers start, pause, stop and return to dock", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();

  for (const name of ["Start", "Pause", "Stop", "Zum Dock"]) {
    await expect(card.getByRole("button", { name })).toBeVisible();
  }
});

test("AC-14 start: pressing Start makes the vacuum clean and the card shows the new status", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  await card.getByRole("button", { name: "Start" }).click();

  await expect.poll(() => vacuumState(ha)).toBe("cleaning");
  await expect(card).toContainText(/cleaning/i);
});

test("AC-15 return to dock: pressing Zum Dock while cleaning sends the vacuum back", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setRobert(ha, "cleaning");
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toContainText(/cleaning/i);

  await card.getByRole("button", { name: "Zum Dock" }).click();

  await expect.poll(() => vacuumState(ha)).toBe("returning");
});

test("AC-10 error: an error of the error sensor is shown as alert, none shows no alert", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();
  await expect(card.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);

  await setRobert(ha, "error");

  await expect(card.getByRole("alert").filter({ hasText: "Hauptbürste blockiert" })).toBeVisible();
});

test("AC-16 disabled action: Pause is disabled while the vacuum is docked", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  await expect(card.getByRole("button", { name: "Pause" })).toBeDisabled();
});

test("AC-17 unavailable: the vacuum becoming unavailable shows the unavailable state", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  // Like HA itself, an unavailable entity keeps its supported_features; the original state is
  // written back afterwards because the template vacuum does not recalculate on its own.
  const original = (await ha.rest("GET", `/api/states/${VACUUM}`)).body as {
    state: string;
    attributes: Record<string, unknown>;
  };
  await ha.rest("POST", `/api/states/${VACUUM}`, {
    state: "unavailable",
    attributes: original.attributes,
  });

  try {
    await expect(card).toContainText("Nicht verfügbar");
    for (const name of ["Start", "Pause", "Stop", "Zum Dock"]) {
      await expect(card.getByRole("button", { name })).toBeDisabled();
    }
  } finally {
    await ha.rest("POST", `/api/states/${VACUUM}`, original);
  }
});

// AC-20 / AC-21: the container classes are measured on the real card (container queries are
// not available in the unit layer).

interface CardMeasure {
  width: number;
  height: number;
  overflowsX: boolean;
  overflowsY: boolean;
  columns: number;
}

async function measureCard(page: Page, element: string): Promise<CardMeasure | null> {
  return page.evaluate((tag) => {
    const host = document.querySelector("home-assistant");
    const find = (root: Document | ShadowRoot | null | undefined): Element | null => {
      if (!root) return null;
      const hit = root.querySelector(tag);
      if (hit) return hit;
      for (const el of root.querySelectorAll("*")) {
        const inner = find(el.shadowRoot);
        if (inner) return inner;
      }
      return null;
    };
    const card = find(host?.shadowRoot)?.shadowRoot;
    const haCard = card?.querySelector("ha-card") as HTMLElement | null;
    const view = card?.querySelector(".view") as HTMLElement | null;
    if (!haCard || !view) return null;
    const box = haCard.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      overflowsX: haCard.scrollWidth > haCard.clientWidth,
      overflowsY: haCard.scrollHeight > haCard.clientHeight + 1,
      columns: getComputedStyle(view).gridTemplateColumns.split(" ").length,
    };
  }, element);
}

for (const viewport of [320, 400, 600, 1100, 1500]) {
  test(`AC-20 width (viewport ${viewport} px): no horizontal scrolling, two columns only from 800 px card width`, async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await haPage.setViewportSize({ width: viewport, height: 900 });
    await openView("breite");
    await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

    const measured = await measureCard(haPage, cardConfig.element);

    expect(measured, "card with ha-card and .view not found").not.toBeNull();
    expect(measured?.overflowsX).toBe(false);
    if (viewport === 1500) {
      // The wide viewport must really produce a wide card, else the two-column layout is not tested.
      expect(measured?.width ?? 0).toBeGreaterThanOrEqual(800);
    }
    expect(measured?.columns).toBe((measured?.width ?? 0) >= 800 ? 2 : 1);
  });
}

test("AC-20 compact: below 320 px card width the buttons keep their accessible names", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  // At a 320 px viewport the card is exactly 320 px wide (not below the threshold), so go narrower.
  await haPage.setViewportSize({ width: 280, height: 900 });
  await openView("breite");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  const measured = await measureCard(haPage, cardConfig.element);
  expect(measured?.width ?? Number.POSITIVE_INFINITY).toBeLessThan(320);
  await expect(card.getByRole("button", { name: "Zum Dock" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Stop" })).toBeVisible();
});

test("AC-21 grid options: the sections view lays the card out without error, collapse or overflow", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  const card = haPage.locator(cardConfig.element).first();
  await expect(card).toBeVisible();

  const options = await haPage.evaluate((element) => {
    const cls = customElements.get(element) as unknown as {
      getGridOptions?: () => Record<string, unknown>;
    };
    return cls?.getGridOptions?.();
  }, cardConfig.element);

  expect(options).toMatchObject({ columns: 12, min_columns: 6, min_rows: 2 });
  // U-2: the ADR wants rows "auto"; if HA 2026.12 rejects it, ADR 0006 says to omit `rows`.
  expect(options?.rows === "auto" || options?.rows === undefined).toBe(true);
  await expect(haPage.locator("hui-error-card")).toHaveCount(0);

  // With rows "auto" the section grid must size the card by its content: not collapsed, not clipped.
  const measured = await measureCard(haPage, cardConfig.element);
  expect(measured, "card with ha-card and .view not found").not.toBeNull();
  expect(measured?.height ?? 0).toBeGreaterThan(100);
  expect(measured?.overflowsY).toBe(false);
  expect(measured?.overflowsX).toBe(false);
});

// AC-23: theme contrast in both color schemes, also in states beyond the default (cleaning, error).

for (const scheme of COLOR_SCHEMES) {
  for (const option of ["cleaning", "error"]) {
    test.describe(`theme ${scheme}, vacuum ${option}`, () => {
      test.use({ colorScheme: scheme });

      test(`AC-23 contrast (${scheme}, ${option}): axe reports no color-contrast violation`, async ({
        ha,
        haPage,
        openView,
        cardConfig,
      }) => {
        await setRobert(ha, option);
        await openView("karten");
        await expect(haPage.locator(cardConfig.element).first()).toBeVisible();
        await expect(haPage.locator(cardConfig.element).first()).toContainText(
          new RegExp(option, "i"),
        );

        const results = await analyzeContrast(haPage, cardConfig.element);

        assertNoContrastViolations(results, `${scheme} scheme, ${option}`);
      });
    });
  }
}

// AC-22: keyboard.

for (const scheme of COLOR_SCHEMES) {
  test.describe(`keyboard in the ${scheme} scheme`, () => {
    test.use({ colorScheme: scheme });

    test(`AC-22 focus (${scheme}): Tab reaches Start with a visible focus indicator and a 44 px target`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      await openView("karten");
      const start = haPage.locator(cardConfig.element).first().getByRole("button", {
        name: "Start",
      });
      await expect(start).toBeVisible();

      for (let i = 0; i < 40; i += 1) {
        await haPage.keyboard.press("Tab");
        if (await start.evaluate((el) => el.matches(":focus"))) break;
      }

      await expect(start).toBeFocused();
      expect(await start.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
      const ring = await start.evaluate((el) => {
        const style = getComputedStyle(el);
        return { outline: style.outlineStyle, shadow: style.boxShadow };
      });
      expect(ring.outline !== "none" || ring.shadow !== "none").toBe(true);
      const box = await start.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    });
  });
}

// U-6: editor preview with the real ha-form (expandable section, helper texts, clearing a field).

test("AC-7 editor: the visual editor shows an expandable override section with helper texts", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten", { edit: true });
  await haPage.locator(cardConfig.element).first().click({ force: true });
  const editor = haPage.locator("hui-dialog-edit-card");

  await expect(editor.locator("ha-form").first()).toBeVisible();
  await expect(editor.getByText("Entitäten überschreiben")).toBeVisible();
  await editor.getByText("Entitäten überschreiben").click();
  await expect(editor.getByText(/Leer lassen = automatisch erkannt/).first()).toBeVisible();
  await expect(editor.locator("label").filter({ hasText: "Akkustand" })).toBeVisible();
});

// Choosing another entity for a role (AC-7 core) is covered by the unit tests in
// editor-schema.test.ts / config.test.ts: the picker is limited to the roborock integration, which
// the template entities of the test instance do not belong to, so no other entity can be picked here.

test("AC-7 editor: clearing an override field empties it, keeps the others and the preview, saves nothing on cancel", async ({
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
  await haPage.locator(cardConfig.element).first().click({ force: true });
  const editor = haPage.locator("hui-dialog-edit-card");
  await editor.getByText("Entitäten überschreiben").click();

  const overrides = () =>
    editor
      .locator("ha-form")
      .first()
      .evaluate((el) => (el as unknown as { data: { entities?: Record<string, string> } }).data);
  expect((await overrides()).entities?.battery).toBe("sensor.robert_akku");

  await editor
    .locator("ha-entity-picker")
    .filter({ has: haPage.locator("label", { hasText: "Akkustand" }) })
    .getByRole("button", { name: /Löschen|Clear/i })
    .click();

  await expect.poll(async () => (await overrides()).entities?.battery).toBeUndefined();
  expect((await overrides()).entities?.status).toBe("sensor.robert_status");
  await expect(editor.locator(cardConfig.element)).toBeVisible();
  await expect(editor.locator("hui-error-card")).toHaveCount(0);
  await editor.getByRole("button", { name: /Abbrechen|Cancel/i }).click();
  const after = await ha.callWs({
    type: "lovelace/config",
    url_path: cardConfig.dashboard.urlPath,
  });
  expect(after).toEqual(before);
});

// AC-88 / review of increment 3: after a configuration error a valid configuration starts with the
// loading state, not directly with "Nicht verfügbar".

test("AC-88 loading reset: a valid configuration after a configuration error shows loading first", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("karten");
  await expect(haPage.locator(cardConfig.element).first()).toBeVisible();

  const text = await haPage.evaluate(async (element) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass: { states: Record<string, unknown> };
    };
    const card = document.createElement(element) as HTMLElement & {
      setConfig(config: unknown): void;
      hass?: unknown;
      updateComplete: Promise<boolean>;
    };
    try {
      card.setConfig({ type: `custom:${element}` });
    } catch {
      // expected: entity is missing
    }
    card.setConfig({ type: `custom:${element}`, entity: "vacuum.robert" });
    card.hass = { ...root.hass, states: {} };
    document.body.append(card);
    await card.updateComplete;
    const content = card.shadowRoot?.textContent ?? "";
    card.remove();
    return content;
  }, cardConfig.element);

  expect(text).toContain("Lädt");
  expect(text).not.toContain("Nicht verfügbar");
});
