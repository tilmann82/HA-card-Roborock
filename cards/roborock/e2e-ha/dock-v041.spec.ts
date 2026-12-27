import { expect, test } from "@factory/ha-e2e";

// v0.4.1 against the real HA test instance: the dock section (AC-232 to AC-237, AC-239), the mode "custom"
// that cannot be chosen (AC-221, AC-222), the room count only on the start button (AC-223) and the mop
// intensity locked during a run (AC-228, AC-229, AC-231). Mock: custom integration `roborock_mock`
// (dev/homeassistant/config/custom_components): `vacuum.ruby`, the selects `select.ruby_wisch_intensitat`
// and `select.ruby_reinigungsmodus` and the switches `switch.ruby_dock_*` (no device: assigned by `entities`).
// Same setup as settings-v040.spec.ts: real `hass` of the HA frontend, no job helper state needed.
//
// Not covered here:
// - AC-224 to AC-227, AC-242 (status driven start deadline): the mock has no status sensor with
//   `washing_the_mop` / `emptying_the_bin` and no controllable clock; they stay with the unit layer (skipped below).
// - AC-230 (pending mop value is sent before the start): the start needs the job helper and the mock robot
//   timing of run-v033.spec.ts; it stays with the unit layer.
// - AC-236 "entity missing in HA" (the mock always has all four switches), AC-238 (editor), AC-240 (visual
//   checks: contrast, 44 px, forced colors; only the 320 px layout is covered below), keyboard operation, English texts.

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const MOP_SELECT = "select.ruby_wisch_intensitat";
const MODE_SELECT = "select.ruby_reinigungsmodus";
const MODE_HELPER = "input_select.robert_standardmodus";
const MODE_SOURCE = "input_select.robert_reinigungsmodus";
const JOB_HELPER = "input_text.robert_auftrag";
const MAP_SOURCE = "input_select.robert_kartenauswahl";
const SETTLE_MS = 1500;

const SWITCHES = {
  dock_mop_drying: "switch.ruby_dock_mopp_trocknung",
  dock_mop_washing: "switch.ruby_dock_moppwasche",
  dock_dust_emptying: "switch.ruby_dock_staubentleerung",
  dock_child_lock: "switch.ruby_dock_kindersicherung",
} as const;
const DRYING = SWITCHES.dock_mop_drying;
const WASHING = SWITCHES.dock_mop_washing;
const CHILD_LOCK = SWITCHES.dock_child_lock;
const TILE_LABELS = ["Mopp-Trocknung", "Moppwäsche", "Staubentleerung", "Kindersicherung"];

type Page = Parameters<Parameters<typeof test>[2]>[0]["haPage"];
type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];

const CARD_OPTIONS = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: MODE_SELECT,
    mop_intensity: MOP_SELECT,
    ...SWITCHES,
  },
};

async function call(ha: Ha, service: string, data: Record<string, unknown>): Promise<void> {
  await ha.rest("POST", `/api/services/${service}`, data);
}

async function attributesOf(ha: Ha, id: string): Promise<Record<string, unknown>> {
  const { body } = await ha.rest("GET", `/api/states/${id}`);
  return (body as { attributes: Record<string, unknown> }).attributes;
}

async function stateOf(ha: Ha, id: string): Promise<string> {
  const { body } = await ha.rest("GET", `/api/states/${id}`);
  return (body as { state: string }).state;
}

const fanCalls = async (ha: Ha) => (await attributesOf(ha, VACUUM)).fan_speed_calls;
const mopCalls = async (ha: Ha) => (await attributesOf(ha, MOP_SELECT)).select_option_calls;
const switchCalls = async (ha: Ha, id: string) => (await attributesOf(ha, id)).switch_calls;
const setMode = (ha: Ha, value: string) =>
  call(ha, "roborock_mock/set_value", { entity_id: MODE_SELECT, value });
const setSwitch = (ha: Ha, id: string, value: "on" | "off") =>
  call(ha, "roborock_mock/set_value", { entity_id: id, value });

async function resetMock(ha: Ha): Promise<void> {
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await call(ha, "input_select/select_option", { entity_id: MAP_SOURCE, option: "Erdgeschoss" });
}

test.beforeEach(async ({ ha }) => {
  for (const id of [
    VACUUM,
    MOP_SELECT,
    MODE_SELECT,
    "select.robert_kartenwahl",
    ...Object.values(SWITCHES),
  ]) {
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${id}`)).status, {
        message: `${id} is missing: restart the test instance so that roborock_mock (v0.4.1 mock with switches) is loaded`,
      })
      .toBe(200);
  }
  await resetMock(ha);
  await expect.poll(() => fanCalls(ha)).toBe(0);
  for (const id of Object.values(SWITCHES)) {
    await expect.poll(() => switchCalls(ha, id)).toBe(0);
    await expect.poll(() => stateOf(ha, id)).toBe("off");
  }
  await expect.poll(() => stateOf(ha, MODE_SELECT)).toBe("vacuum");
});

test.afterEach(async ({ ha }) => {
  await resetMock(ha);
});

/** Puts a card with the real `hass` of the HA frontend on top of the opened view and returns it. */
async function mountCard(
  page: Page,
  element: string,
  options: Record<string, unknown> = CARD_OPTIONS,
) {
  await page.waitForFunction((id) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass?: { states?: Record<string, unknown> };
    } | null;
    return Boolean(root?.hass?.states?.[id]);
  }, VACUUM);
  await page.evaluate(
    ({ tag, config }) => {
      const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
      const host = document.createElement("div");
      host.id = "rc-e2e-host";
      Object.assign(host.style, {
        position: "fixed",
        top: "0",
        left: "0",
        bottom: "0",
        width: "480px",
        overflow: "auto",
        zIndex: "99999",
        padding: "8px",
        background: "var(--primary-background-color)",
      });
      const card = document.createElement(tag) as HTMLElement & {
        setConfig(config: unknown): void;
        hass?: unknown;
      };
      card.setConfig({ type: `custom:${tag}`, ...config });
      card.hass = root.hass;
      host.append(card);
      document.body.append(host);
      // Forward every `hass` the frontend sets, so state changes of the mock arrive in the card.
      let proto: object | null = Object.getPrototypeOf(root);
      let accessor: PropertyDescriptor | undefined;
      while (proto && !accessor) {
        accessor = Object.getOwnPropertyDescriptor(proto, "hass");
        proto = Object.getPrototypeOf(proto);
      }
      const { get, set } = accessor ?? {};
      if (!get || !set) throw new Error("home-assistant has no hass accessor to follow");
      Object.defineProperty(root, "hass", {
        configurable: true,
        get() {
          return get.call(this);
        },
        set(value: unknown) {
          set.call(this, value);
          card.hass = value;
        },
      });
    },
    { tag: element, config: options },
  );
  return page.locator(`#rc-e2e-host ${element}`);
}

type Card = Awaited<ReturnType<typeof mountCard>>;

async function open(
  page: Page,
  openView: (view: "karten" | "breite") => Promise<void>,
  element: string,
  options?: Record<string, unknown>,
): Promise<Card> {
  await openView("breite");
  return mountCard(page, element, options);
}

/** Mounts the card and opens the settings area (it is closed on a first visit). */
async function openWithSettings(
  page: Page,
  openView: (view: "karten" | "breite") => Promise<void>,
  element: string,
  options?: Record<string, unknown>,
): Promise<Card> {
  const card = await open(page, openView, element, options);
  const toggle = card.locator(".rooms-settings-toggle");
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return card;
}

const dock = (card: Card) => card.locator(".dock");
const tile = (card: Card, name: string) => dock(card).getByRole("switch", { name, exact: true });
const chip = (card: Card, name: string) => card.locator(".room-chip", { hasText: name });
const fanGroup = (card: Card) => card.getByRole("radiogroup", { name: "Saugstärke" });
const mopGroup = (card: Card) => card.getByRole("radiogroup", { name: "Wisch-Intensität" });
const fanRadio = (card: Card, name: string) =>
  fanGroup(card).getByRole("radio", { name, exact: true });
const mopRadio = (card: Card, name: string) =>
  mopGroup(card).getByRole("radio", { name, exact: true });

// AC-232, AC-233: the section "Dock" with four tiles in a fixed order.

test("AC-232 dock section: shows the heading 'Dock' even when the settings area is closed", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await expect(dock(card).getByRole("heading", { name: "Dock" })).toBeVisible();
});

test("AC-233 dock tiles: shows four switches in the fixed order", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await expect(dock(card).getByRole("switch")).toHaveCount(4);
  for (const [index, label] of TILE_LABELS.entries()) {
    await expect(dock(card).getByRole("switch").nth(index)).toHaveAccessibleName(label);
  }
});

test("AC-233 dock tiles: shows 'Aus' and aria-checked false while the switch is off", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-checked", "false");
  await expect(tile(card, "Moppwäsche")).toContainText("Aus");
});

// AC-234: one call per tap, the display follows the state in HA.

test("AC-234 dock switching: a tap calls turn_on exactly once", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await tile(card, "Moppwäsche").click();

  await expect.poll(() => switchCalls(ha, WASHING), { timeout: 5_000 }).toBe(1);
  await haPage.waitForTimeout(SETTLE_MS);
  expect(await switchCalls(ha, WASHING)).toBe(1);
  expect((await attributesOf(ha, WASHING)).last_call).toBe("turn_on");
});

test("AC-234 dock switching: the tile shows 'An' once HA reports the switch as on", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await tile(card, "Moppwäsche").click();

  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-checked", "true", {
    timeout: 5_000,
  });
  await expect(tile(card, "Moppwäsche")).toContainText("An");
});

test("AC-234 dock switching: a tap on a tile that is on calls turn_off", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setSwitch(ha, DRYING, "on");
  const card = await open(haPage, openView, cardConfig.element);
  await expect(tile(card, "Mopp-Trocknung")).toHaveAttribute("aria-checked", "true");

  await tile(card, "Mopp-Trocknung").click();

  await expect.poll(() => switchCalls(ha, DRYING), { timeout: 5_000 }).toBe(1);
  expect((await attributesOf(ha, DRYING)).last_call).toBe("turn_off");
  await expect(tile(card, "Mopp-Trocknung")).toHaveAttribute("aria-checked", "false");
});

test("AC-234 dock switching: the child lock switches without a confirmation dialog", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await tile(card, "Kindersicherung").click();

  await expect.poll(() => switchCalls(ha, CHILD_LOCK), { timeout: 5_000 }).toBe(1);
  await expect(haPage.getByRole("dialog")).toHaveCount(0);
});

test("AC-234 dock switching: a tap switches only its own entity", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await tile(card, "Moppwäsche").click();
  await expect.poll(() => switchCalls(ha, WASHING), { timeout: 5_000 }).toBe(1);

  expect(await switchCalls(ha, DRYING)).toBe(0);
  expect(await switchCalls(ha, SWITCHES.dock_dust_emptying)).toBe(0);
  expect(await switchCalls(ha, CHILD_LOCK)).toBe(0);
});

test("AC-234 dock switching: the tile follows a change from outside without reloading", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await setSwitch(ha, DRYING, "on");

  await expect(tile(card, "Mopp-Trocknung")).toHaveAttribute("aria-checked", "true");
  await expect(tile(card, "Mopp-Trocknung")).toContainText("An");
  expect(await switchCalls(ha, DRYING)).toBe(0);
});

// AC-235: a rejected call shows the current state and a message, without retry.

test("AC-235 dock failure: shows 'Konnte nicht geschaltet werden' after a rejected call", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_failure", { fail: true });

  await tile(card, "Moppwäsche").click();

  await expect(dock(card).locator(".dock-error")).toContainText("Konnte nicht geschaltet werden", {
    timeout: 5_000,
  });
});

test("AC-235 dock failure: the tile keeps the state from HA", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_failure", { fail: true });

  await tile(card, "Moppwäsche").click();
  await expect.poll(() => switchCalls(ha, WASHING), { timeout: 5_000 }).toBe(1);

  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-checked", "false");
});

test("AC-235 dock failure: the card does not repeat the call by itself", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_failure", { fail: true });

  await tile(card, "Moppwäsche").click();
  await expect.poll(() => switchCalls(ha, WASHING), { timeout: 5_000 }).toBe(1);
  await haPage.waitForTimeout(SETTLE_MS * 2);

  expect(await switchCalls(ha, WASHING)).toBe(1);
});

// AC-236: unavailable entity -> visible, locked, text "Nicht verfügbar".

test("AC-236 dock unavailable: the tile is locked and says 'Nicht verfügbar'", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await call(ha, "roborock_mock/set_available", { entity_id: WASHING, available: false });
  const card = await open(haPage, openView, cardConfig.element);

  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-disabled", "true");
  await expect(tile(card, "Moppwäsche")).toContainText("Nicht verfügbar");
});

test("AC-236 dock unavailable: a tap on the locked tile sends nothing", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const before = await switchCalls(ha, WASHING);
  await call(ha, "roborock_mock/set_available", { entity_id: WASHING, available: false });
  const card = await open(haPage, openView, cardConfig.element);
  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-disabled", "true");

  await tile(card, "Moppwäsche").click({ force: true });
  await haPage.waitForTimeout(SETTLE_MS);

  // Attributes are absent while unavailable, so read the counter after the entity is back.
  await call(ha, "roborock_mock/set_available", { entity_id: WASHING, available: true });
  expect(await switchCalls(ha, WASHING)).toBe(before ?? 0);
});

test("AC-236 dock unavailable: the other tiles stay operable", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await call(ha, "roborock_mock/set_available", { entity_id: WASHING, available: false });
  const card = await open(haPage, openView, cardConfig.element);

  await expect(tile(card, "Mopp-Trocknung")).not.toHaveAttribute("aria-disabled", "true");
});

test("AC-236 dock unavailable: the tile becomes operable again without reloading", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await call(ha, "roborock_mock/set_available", { entity_id: WASHING, available: false });
  const card = await open(haPage, openView, cardConfig.element);
  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-disabled", "true");

  await call(ha, "roborock_mock/set_available", { entity_id: WASHING, available: true });

  await expect(tile(card, "Moppwäsche")).not.toHaveAttribute("aria-disabled", "true");
  await expect(tile(card, "Moppwäsche")).toContainText("Aus");
});

test("AC-236 dock section: without any dock role the section is missing", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const { entities, ...rest } = CARD_OPTIONS;
  const withoutDock = {
    ...rest,
    entities: {
      selected_map: entities.selected_map,
      cleaning_mode: entities.cleaning_mode,
      mop_intensity: entities.mop_intensity,
    },
  };
  const card = await open(haPage, openView, cardConfig.element, withoutDock);
  await expect(card.locator(".controls")).toBeVisible();

  await expect(card.locator(".dock")).toHaveCount(0);
});

// AC-237: robot unavailable -> tiles locked, still showing On/Off, common hint.

test("AC-237 robot unavailable: the tiles are locked and keep showing their state", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setSwitch(ha, DRYING, "on");
  const card = await open(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_available", { entity_id: VACUUM, available: false });

  await expect(tile(card, "Mopp-Trocknung")).toHaveAttribute("aria-disabled", "true");
  await expect(tile(card, "Mopp-Trocknung")).toContainText("An");
  await expect(dock(card).locator(".dock-note")).toContainText("Roboter nicht verfügbar");
});

test("AC-237 robot unavailable: a tap sends nothing, and the tile works again after recovery", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_available", { entity_id: VACUUM, available: false });
  await expect(tile(card, "Moppwäsche")).toHaveAttribute("aria-disabled", "true");

  await tile(card, "Moppwäsche").click({ force: true });
  await haPage.waitForTimeout(SETTLE_MS);
  expect(await switchCalls(ha, WASHING)).toBe(0);

  await call(ha, "roborock_mock/set_available", { entity_id: VACUUM, available: true });
  await expect(tile(card, "Moppwäsche")).not.toHaveAttribute("aria-disabled", "true");
});

// AC-239: the dock section is not touched by run locks.

test("AC-239 dock during a run: a tap still switches while the vacuum is cleaning", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await open(haPage, openView, cardConfig.element);
  await expect(tile(card, "Moppwäsche")).not.toHaveAttribute("aria-disabled", "true");

  await tile(card, "Moppwäsche").click();

  await expect.poll(() => switchCalls(ha, WASHING), { timeout: 5_000 }).toBe(1);
});

// AC-240 (layout part): at 320 px container width the grid has two columns and nothing scrolls sideways.

test("AC-240 dock at 320 px: the grid has two columns and does not scroll horizontally", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await expect(dock(card).getByRole("switch")).toHaveCount(4);

  await haPage.evaluate(() => {
    const host = document.getElementById("rc-e2e-host");
    if (!host) throw new Error("e2e host not found");
    Object.assign(host.style, { boxSizing: "content-box", padding: "0", width: "320px" });
  });

  const grid = dock(card).locator(".dock-grid");
  await expect
    .poll(() => grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length))
    .toBe(2);
  const overflow = await haPage.evaluate(() => {
    const host = document.getElementById("rc-e2e-host");
    return host ? { scrollWidth: host.scrollWidth, clientWidth: host.clientWidth } : null;
  });
  expect(overflow, "e2e host not found").not.toBeNull();
  expect(overflow?.clientWidth).toBe(320);
  expect(overflow?.scrollWidth ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(320);
});

// AC-221, AC-222: the mode "custom" cannot be chosen. Only the helper select gets `custom` as an option
// (input_select.set_options), because the mock select of the raw mode has it already.

const MODE_OPTIONS = ["vacuum", "vac_and_mop", "mop", "custom", "smart_mode"];
const MODE_CARD = { ...CARD_OPTIONS, cleaning_mode_helper: MODE_HELPER };

async function giveHelperCustom(ha: Ha, value: string): Promise<void> {
  await call(ha, "input_select/set_options", { entity_id: MODE_HELPER, options: MODE_OPTIONS });
  await call(ha, "input_select/select_option", { entity_id: MODE_HELPER, option: value });
}

test.describe("default mode picker", () => {
  test.afterEach(async ({ ha }) => {
    await call(ha, "input_select/set_options", {
      entity_id: MODE_HELPER,
      options: ["Saugen", "Wischen", "Saugen und Wischen"],
    });
    await call(ha, "input_select/select_option", { entity_id: MODE_HELPER, option: "Saugen" });
    await call(ha, "input_select/select_option", { entity_id: MODE_SOURCE, option: "Saugen" });
  });

  test("AC-221 mode picker: does not offer custom in the list", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await giveHelperCustom(ha, "vacuum");
    const card = await openWithSettings(haPage, openView, cardConfig.element, MODE_CARD);

    const select = card.getByLabel("Standard-Reinigungsmodus");
    await expect(select).toBeVisible();
    await expect(select.locator("option")).not.toHaveCount(0);
    await expect(select.locator('option[value="custom"]')).toHaveCount(0);
  });

  test("AC-221 mode picker: keeps smart_mode as a choice", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await giveHelperCustom(ha, "vacuum");
    const card = await openWithSettings(haPage, openView, cardConfig.element, MODE_CARD);

    await expect(
      card.getByLabel("Standard-Reinigungsmodus").locator('option[value="smart_mode"]'),
    ).toHaveCount(1);
  });

  test("AC-222 mode picker: shows custom as current value, not choosable, with the hint", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await giveHelperCustom(ha, "custom");
    const card = await openWithSettings(haPage, openView, cardConfig.element, MODE_CARD);

    const select = card.getByLabel("Standard-Reinigungsmodus");
    await expect(select).toHaveValue("custom");
    await expect(select.locator('option[value="custom"]')).toBeDisabled();
    await expect(card.locator(".rooms-mode-note")).toHaveText("In der Karte nicht wählbar");
  });

  test("AC-222 mode picker: the hint disappears when another option is chosen", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await giveHelperCustom(ha, "custom");
    const card = await openWithSettings(haPage, openView, cardConfig.element, MODE_CARD);

    await card.getByLabel("Standard-Reinigungsmodus").selectOption("mop");

    await expect.poll(() => stateOf(ha, MODE_HELPER)).toBe("mop");
    await expect(card.locator(".rooms-mode-note")).toHaveCount(0);
  });
});

// AC-223: the room count only at the start button.

test("AC-223 room count: no 'n gewählt' and no 'Alle Räume' next to the heading with chosen rooms", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Küche").click();
  await chip(card, "Flur").click();

  await expect(card.getByText(/\d+ gewählt/)).toHaveCount(0);
  await expect(card.getByText("Alle Räume", { exact: true })).toHaveCount(0);
});

test("AC-223 room count: no 'Alle Räume' next to the heading without a selection", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await expect(chip(card, "Küche")).toBeVisible();

  await expect(card.getByText("Alle Räume", { exact: true })).toHaveCount(0);
  await expect(card.getByText(/\bgewählt\b/)).toHaveCount(0);
});

test("AC-223 room count: the start button still counts the chosen rooms", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await chip(card, "Küche").click();
  await chip(card, "Flur").click();

  await expect(
    card.locator(".controls").getByRole("button", { name: /Räume reinigen/ }),
  ).toHaveText("Ausgewählte Räume reinigen (2)");
});

// AC-228, AC-229, AC-231: the mop intensity is locked during a run, the suction power is not.

test("AC-228 mop lock: all segments are aria-disabled while the vacuum is cleaning", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  for (const label of ["Mild", "Standard", "Intensiv", "Extrem"]) {
    await expect(mopRadio(card, label)).toHaveAttribute("aria-disabled", "true");
  }
});

test("AC-228 mop lock: shows the hint 'Im Lauf nicht änderbar'", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(card.getByText("Im Lauf nicht änderbar")).toHaveCount(1);
});

test("AC-228 mop lock: the lock also holds while the vacuum is paused", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "paused" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(mopRadio(card, "Intensiv")).toHaveAttribute("aria-disabled", "true");
});

test("AC-228 mop lock: a tap on a segment during the run sends nothing and keeps the shown value", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await mopRadio(card, "Extrem").click({ force: true });
  await haPage.waitForTimeout(SETTLE_MS);

  expect(await mopCalls(ha)).toBe(0);
  await expect(mopRadio(card, "Standard")).toHaveAttribute("aria-checked", "true");
});

test("AC-228 mop lock: a docked vacuum does not lock the mop intensity", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "docked" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(mopRadio(card, "Intensiv")).not.toHaveAttribute("aria-disabled", "true");
  await expect(card.getByText("Im Lauf nicht änderbar")).toHaveCount(0);
});

test("AC-229 mop lock: the selection is operable again after the run ended, without reloading", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await expect(mopRadio(card, "Intensiv")).toHaveAttribute("aria-disabled", "true");

  await call(ha, "roborock_mock/set_state", { state: "docked" });

  await expect(mopRadio(card, "Intensiv")).not.toHaveAttribute("aria-disabled", "true");
  await expect(card.getByText("Im Lauf nicht änderbar")).toHaveCount(0);
});

test("AC-229 hint order: mode custom shows 'In diesem Modus nicht einstellbar' instead of the run hint", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "custom");
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(card.getByText("In diesem Modus nicht einstellbar").first()).toBeVisible();
  await expect(card.getByText("Im Lauf nicht änderbar")).toHaveCount(0);
});

test("AC-231 fan speed during a run: stays operable and is sent after the debounce", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await expect(mopRadio(card, "Intensiv")).toHaveAttribute("aria-disabled", "true");

  await expect(fanRadio(card, "Turbo")).not.toHaveAttribute("aria-disabled", "true");
  await fanRadio(card, "Turbo").click();

  await expect.poll(() => fanCalls(ha), { timeout: 5_000 }).toBe(1);
  expect((await attributesOf(ha, VACUUM)).last_fan_speed_call).toBe("turbo");
});

// Not coverable with the mock: no status sensor and no controllable clock.

test.skip("AC-224 sign of life: no 'Keine Rückmeldung' while the status is washing_the_mop", () => {
  // The mock has no status sensor that the test can switch to `washing_the_mop` / `emptying_the_bin`;
  // covered by controls-start-timeout.test.ts and start-sign-of-life.test.ts (unit layer).
});

test.skip("AC-225 sign of life: Pause and Stop are operable while the vacuum still reports docked", () => {
  // Needs the status sensor of AC-224; covered by start-button-waiting.test.ts (unit layer).
});

test.skip("AC-226 start deadline: ends at the earlier of 10 min and 90 s after the last sign of life", () => {
  // Needs a status sensor and minutes of real time (no fake clock against a real HA); unit layer with fake timers.
});

test.skip("AC-227 start deadline: a status that is already washing at the start is no sign of life", () => {
  // Needs the status sensor of AC-224; covered by run-reducer-start-sign.test.ts (unit layer).
});

test.skip("AC-242 start button: shows 'Start bereits ausgelöst' and is locked after a sign of life", () => {
  // Needs the status sensor of AC-224; covered by start-button-waiting.test.ts (unit layer).
});
