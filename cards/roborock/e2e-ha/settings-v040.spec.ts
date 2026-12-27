import { expect, test } from "@factory/ha-e2e";

// v0.4.0 against the real HA test instance: the one start button (AC-182 to AC-186), suction power and mop
// intensity in the settings (AC-194 to AC-197, AC-206, AC-208, AC-211, AC-212, AC-219, AC-220)
// and their independence of the room list (AC-217). Mock: custom integration `roborock_mock`
// (dev/homeassistant/config/custom_components): `vacuum.ruby` with FAN_SPEED and the selects
// `select.ruby_wisch_intensitat` and `select.ruby_reinigungsmodus` (no device: assigned by `entities`).
// The card is mounted with the real `hass` of the HA frontend, like in rooms.spec.ts. No cleaning mode
// helper: the select `ruby_reinigungsmodus` governs which choices show (AC-206, AC-208).
//
// Not covered here:
// - AC-217 "no room list at all": the mock always delivers rooms; the test below shows only that changing
//   the map (and so the room list) leaves the strengths untouched. The empty list stays with the unit layer.
// - Keyboard operation, the exact timing of the 1 s debounce below 1 s, the English texts, visual checks.

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const MOP_SELECT = "select.ruby_wisch_intensitat";
const MODE_SELECT = "select.ruby_reinigungsmodus";
const JOB_HELPER = "input_text.robert_auftrag";
const MAP_SOURCE = "input_select.robert_kartenauswahl";
const SETTLE_MS = 1500;

type Page = Parameters<Parameters<typeof test>[2]>[0]["haPage"];
type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];

const CARD_OPTIONS = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: MODE_SELECT,
    mop_intensity: MOP_SELECT,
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
const setMode = (ha: Ha, value: string) =>
  call(ha, "roborock_mock/set_value", { entity_id: MODE_SELECT, value });

async function resetMock(ha: Ha): Promise<void> {
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await call(ha, "input_select/select_option", { entity_id: MAP_SOURCE, option: "Erdgeschoss" });
}

test.beforeEach(async ({ ha }) => {
  for (const id of [VACUUM, MOP_SELECT, MODE_SELECT, "select.robert_kartenwahl"]) {
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${id}`)).status, {
        message: `${id} is missing: restart the test instance so that roborock_mock (v0.4.0 mock) is loaded`,
      })
      .toBe(200);
  }
  await resetMock(ha);
  await expect.poll(() => fanCalls(ha)).toBe(0);
  await expect.poll(() => stateOf(ha, MODE_SELECT)).toBe("vacuum");
  await expect.poll(() => stateOf(ha, "select.robert_kartenwahl")).toBe("Erdgeschoss");
});

test.afterEach(async ({ ha }) => {
  await resetMock(ha);
});

/** Puts a card with the real `hass` of the HA frontend on top of the opened view and returns it. */
async function mountCard(page: Page, element: string) {
  await page.waitForFunction((id) => {
    const root = document.querySelector("home-assistant") as unknown as {
      hass?: { states?: Record<string, unknown> };
    } | null;
    return Boolean(root?.hass?.states?.[id]);
  }, VACUUM);
  await page.evaluate(
    ({ tag, options }) => {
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
      card.setConfig({ type: `custom:${tag}`, ...options });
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
    { tag: element, options: CARD_OPTIONS },
  );
  return page.locator(`#rc-e2e-host ${element}`);
}

type Card = Awaited<ReturnType<typeof mountCard>>;

/** Mounts the card and opens the settings area (it is closed on a first visit). */
async function openWithSettings(
  page: Page,
  openView: (view: "karten" | "breite") => Promise<void>,
  element: string,
): Promise<Card> {
  await openView("breite");
  const card = await mountCard(page, element);
  const toggle = card.locator(".rooms-settings-toggle");
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return card;
}

const chip = (card: Card, name: string) => card.locator(".room-chip", { hasText: name });
const startButton = (card: Card) =>
  card.locator(".controls").getByRole("button", { name: /Räume reinigen/ });

/** Clicks all given elements within one browser task, so the timing does not depend on Playwright's round trips. */
async function clickTogether(page: Page, targets: Card[]): Promise<void> {
  const handles = await Promise.all(targets.map((target) => target.elementHandle()));
  await page.evaluate((elements) => {
    for (const element of elements) (element as HTMLElement).click();
  }, handles);
}
const fanGroup = (card: Card) => card.getByRole("radiogroup", { name: "Saugstärke" });
const mopGroup = (card: Card) => card.getByRole("radiogroup", { name: "Wisch-Intensität" });
const fanRadio = (card: Card, name: string) =>
  fanGroup(card).getByRole("radio", { name, exact: true });
const mopRadio = (card: Card, name: string) =>
  mopGroup(card).getByRole("radio", { name, exact: true });

const FAN_LABELS = ["Leise", "Ausgewogen", "Turbo", "Max", "Max+"];
const MOP_LABELS = ["Mild", "Standard", "Intensiv", "Extrem"];

// AC-182, AC-183, AC-184: one start button whose text follows the room selection.

test("AC-182 start button: says 'Alle Räume reinigen' without a selection", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(startButton(card)).toHaveText("Alle Räume reinigen");
});

test("AC-184 start button: counts the chosen rooms in the text", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await chip(card, "Küche").click();
  await chip(card, "Flur").click();

  await expect(startButton(card)).toHaveText("Ausgewählte Räume reinigen (2)");
});

test("AC-183 start button: there is only one start button next to the room chips", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await chip(card, "Küche").click();

  await expect(card.getByRole("button", { name: /Räume reinigen/ })).toHaveCount(1);
});

test("AC-186 start button: with chosen rooms it sends app_segment_clean for them", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await chip(card, "Wohnzimmer").click();
  await chip(card, "Küche").click();

  await startButton(card).click();

  await expect
    .poll(async () => (await attributesOf(ha, VACUUM)).last_command)
    .toMatchObject({ command: "app_segment_clean", params: [{ segments: [16, 17] }] });
});

// AC-194, AC-195, AC-211: suction power is sent once, after the debounce, with the last value.

test("AC-194 fan speed: shows the segments of the device without off, smart and custom", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(fanGroup(card).getByRole("radio")).toHaveText(FAN_LABELS);
});

test("AC-194 fan speed: marks the current device value as chosen", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(fanRadio(card, "Ausgewogen")).toHaveAttribute("aria-checked", "true");
});

test("AC-211 fan speed: a tap sends set_fan_speed only after the debounce", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await fanRadio(card, "Turbo").click();

  expect(await fanCalls(ha)).toBe(0);
  await expect.poll(() => fanCalls(ha), { timeout: 5_000 }).toBe(1);
  expect((await attributesOf(ha, VACUUM)).last_fan_speed_call).toBe("turbo");
});

test("AC-211 fan speed: several quick taps send one call with the last value", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await clickTogether(haPage, [
    fanRadio(card, "Leise"),
    fanRadio(card, "Turbo"),
    fanRadio(card, "Max"),
  ]);

  await expect.poll(() => fanCalls(ha), { timeout: 5_000 }).toBe(1);
  await haPage.waitForTimeout(SETTLE_MS);
  expect((await attributesOf(ha, VACUUM)).fan_speeds_called).toEqual(["max"]);
});

test("AC-195 fan speed: shows the new value as chosen after the device accepted it", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await fanRadio(card, "Turbo").click();

  await expect(fanRadio(card, "Turbo")).toHaveAttribute("aria-checked", "true", {
    timeout: 5_000,
  });
});

test("AC-194 fan speed: follows a value that changes on the device", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await call(ha, "roborock_mock/set_value", { entity_id: VACUUM, value: "max_plus" });

  await expect(fanRadio(card, "Max+")).toHaveAttribute("aria-checked", "true");
});

// AC-196, AC-197, AC-211: mop intensity analog, through the select.

test("AC-196 mop intensity: shows the options of the select without off, smart and custom", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(mopGroup(card).getByRole("radio")).toHaveText(MOP_LABELS);
});

test("AC-196 mop intensity: marks the state of the select as chosen", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(mopRadio(card, "Standard")).toHaveAttribute("aria-checked", "true");
});

test("AC-211 mop intensity: a tap calls select_option once, after the debounce", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await mopRadio(card, "Intensiv").click();

  expect(await mopCalls(ha)).toBe(0);
  await expect.poll(() => mopCalls(ha), { timeout: 5_000 }).toBe(1);
  expect((await attributesOf(ha, MOP_SELECT)).last_option).toBe("intense");
});

test("AC-211 mop intensity: several quick taps call select_option once with the last value", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await clickTogether(haPage, [
    mopRadio(card, "Mild"),
    mopRadio(card, "Intensiv"),
    mopRadio(card, "Extrem"),
  ]);

  await expect.poll(() => mopCalls(ha), { timeout: 5_000 }).toBe(1);
  await haPage.waitForTimeout(SETTLE_MS);
  expect((await attributesOf(ha, MOP_SELECT)).options_called).toEqual(["extreme"]);
});

test("AC-211 mop intensity: a tap sends no set_fan_speed", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await mopRadio(card, "Extrem").click();
  await expect.poll(() => mopCalls(ha), { timeout: 5_000 }).toBe(1);

  expect(await fanCalls(ha)).toBe(0);
});

// AC-206, AC-208, AC-219: visibility and lock by the cleaning mode.

test("AC-206 mode vacuum: shows the suction power and no mop intensity", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(fanGroup(card)).toBeVisible();
  await expect(mopGroup(card)).toHaveCount(0);
});

test("AC-206 mode mop: shows the mop intensity and no suction power", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(mopGroup(card)).toBeVisible();
  await expect(fanGroup(card)).toHaveCount(0);
});

test("AC-206 mode vac_and_mop: shows both choices", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(fanGroup(card)).toBeVisible();
  await expect(mopGroup(card)).toBeVisible();
});

test("AC-208 mode change: the choices follow a change of the select while the card is open", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await expect(mopGroup(card)).toHaveCount(0);

  await setMode(ha, "mop");

  await expect(mopGroup(card)).toBeVisible();
  await expect(fanGroup(card)).toHaveCount(0);
});

test("AC-219 mode custom: shows the hint that the choice is not adjustable", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "custom");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(card.locator(".strength-hint").first()).toHaveText(
    "In diesem Modus nicht einstellbar",
  );
});

test("AC-219 mode custom: a tap on a segment sends nothing", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "custom");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await fanRadio(card, "Turbo").click({ force: true });
  await haPage.waitForTimeout(SETTLE_MS);

  expect(await fanCalls(ha)).toBe(0);
});

test("AC-219 mode smart_mode: marks the segments as not operable", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "smart_mode");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await expect(fanRadio(card, "Turbo")).toHaveAttribute("aria-disabled", "true");
});

// AC-220: off, smart_mode and custom of the device are no segments; the value shows as text.

test("AC-220 pseudo option: a device value of smart_mode chooses no segment and shows as text", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await call(ha, "roborock_mock/set_value", { entity_id: VACUUM, value: "smart_mode" });

  await expect(fanGroup(card).locator('[aria-checked="true"]')).toHaveCount(0);
  await expect(card.locator(".segmented-value").first()).toHaveText("Smart");
  await expect(fanGroup(card).getByRole("radio")).toHaveText(FAN_LABELS);
});

test("AC-220 pseudo option: a select value of off chooses no mop segment", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);

  await call(ha, "roborock_mock/set_value", { entity_id: MOP_SELECT, value: "off" });

  await expect(mopGroup(card).locator('[aria-checked="true"]')).toHaveCount(0);
  await expect(mopGroup(card).getByRole("radio")).toHaveText(MOP_LABELS);
});

// AC-212: a rejected call shows an error and the display returns to the device value.

test("AC-212 fan speed failure: shows the error message after a rejected call", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_failure", { fail: true });

  await fanRadio(card, "Turbo").click();

  await expect(card.locator(".strength-error")).toContainText(
    "Saugstärke konnte nicht gesetzt werden",
    { timeout: 5_000 },
  );
});

test("AC-212 fan speed failure: the display falls back to the device value", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_failure", { fail: true });

  await fanRadio(card, "Turbo").click();
  await expect.poll(() => fanCalls(ha), { timeout: 5_000 }).toBe(1);

  await expect(fanRadio(card, "Ausgewogen")).toHaveAttribute("aria-checked", "true");
  await expect(fanRadio(card, "Turbo")).toHaveAttribute("aria-checked", "false");
});

test("AC-212 mop intensity failure: shows the error message and the device value", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await call(ha, "roborock_mock/set_failure", { fail: true });

  await mopRadio(card, "Extrem").click();

  await expect(card.locator(".strength-error")).toContainText(
    "Wisch-Intensität konnte nicht gesetzt werden",
    { timeout: 5_000 },
  );
  await expect(mopRadio(card, "Standard")).toHaveAttribute("aria-checked", "true");
});

// AC-217: the strengths do not depend on the room list.

test("AC-217 independence: the strengths stay unchanged when another map brings another room list", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await setMode(ha, "vac_and_mop");
  const card = await openWithSettings(haPage, openView, cardConfig.element);
  await expect(chip(card, "Küche")).toBeVisible();

  await call(ha, "input_select/select_option", { entity_id: MAP_SOURCE, option: "Obergeschoss" });

  await expect(chip(card, "Bad")).toBeVisible();
  await expect(fanRadio(card, "Ausgewogen")).toHaveAttribute("aria-checked", "true");
  await expect(mopRadio(card, "Standard")).toHaveAttribute("aria-checked", "true");
});
