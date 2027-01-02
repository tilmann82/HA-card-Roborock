import { expect, test } from "@factory/ha-e2e";
import { installClock, letResumeWindowPass } from "./job-e2e";

// Room cleaning, settings area and job list (v0.3) against the real HA test instance. The instance has
// no Roborock integration: the custom integration `roborock_mock` (dev/homeassistant/config/custom_components)
// provides `vacuum.ruby` with SEND_COMMAND, the response action `roborock.get_maps` and records the
// `send_command` calls in the attribute `commands`. Helpers, map select, room sensor and cleaning mode
// select are template/helper entities of configuration.yaml (invented data only).
//
// The card is mounted into the page by the test with the real `hass` object of the HA frontend (same
// websocket, same `callService`) instead of via the shared test dashboard, so the dashboard and the
// tests of roborock.spec.ts stay untouched. HA frontend updates of `hass` are forwarded to the card.

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const JOB_HELPER = "input_text.robert_auftrag";
const MODE_HELPER = "input_select.robert_standardmodus";
const MODE_SELECT_SOURCE = "input_select.robert_reinigungsmodus";
const MAP_SOURCE = "input_select.robert_kartenauswahl";
const ROOM_SOURCE = "input_select.robert_raum_auswahl";
const SETTINGS_KEY = `roborock-card:settings-open:${VACUUM}`;

type Page = Parameters<Parameters<typeof test>[2]>[0]["haPage"];
type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];

const CARD_OPTIONS = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  cleaning_mode_helper: MODE_HELPER,
  entities: {
    current_room: "sensor.robert_raum",
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: "select.robert_reinigungsmodus",
  },
};

async function call(ha: Ha, service: string, data: Record<string, unknown>): Promise<void> {
  await ha.rest("POST", `/api/services/${service}`, data);
}

async function stateOf(
  ha: Ha,
  id: string,
): Promise<{ state: string; attributes: Record<string, unknown> }> {
  return (await ha.rest("GET", `/api/states/${id}`)).body as {
    state: string;
    attributes: Record<string, unknown>;
  };
}

async function selectOption(ha: Ha, entity_id: string, option: string): Promise<void> {
  await call(ha, "input_select/select_option", { entity_id, option });
}

async function resetMock(ha: Ha): Promise<void> {
  // The card ignores a plan when another run began within 30 s before it (run reducer): the runs of
  // the previous tests must not stay in the history. After the purge, new rows give the history
  // a docked robot and an unknown room again (a state that does not change writes no row).
  await call(ha, "recorder/purge_entities", {
    entity_id: [VACUUM, "sensor.robert_raum"],
    keep_days: 0,
  });
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await selectOption(ha, MAP_SOURCE, "Erdgeschoss");
  await selectOption(ha, ROOM_SOURCE, "Flur");
  await selectOption(ha, ROOM_SOURCE, "unknown");
  await selectOption(ha, MODE_SELECT_SOURCE, "Saugen");
  await selectOption(ha, MODE_HELPER, "Saugen");
}

/** The mock vacuum and the template entities must exist (custom integration loaded, YAML read). */
async function waitForMock(ha: Ha): Promise<void> {
  for (const id of [VACUUM, "select.robert_reinigungsmodus", "select.robert_kartenwahl"]) {
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${id}`)).status, {
        message: `${id} is missing: is the roborock_mock integration loaded (restart the test instance)?`,
      })
      .toBe(200);
  }
}

/** Number of recorded states of the entity in the last ten minutes (the recorder commits in batches). */
async function recordedStates(ha: Ha, id: string): Promise<number> {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { body } = await ha.rest(
    "GET",
    `/api/history/period/${since}?filter_entity_id=${id}&minimal_response&no_attributes`,
  );
  return (body as unknown[][])[0]?.length ?? 0;
}

test.beforeEach(async ({ ha }) => {
  await waitForMock(ha);
  await resetMock(ha);
  // The card reads the history once when it starts: without a row it shows no plan.
  for (const id of [VACUUM, "sensor.robert_raum"]) {
    await expect.poll(() => recordedStates(ha, id), { timeout: 15_000 }).toBeGreaterThan(0);
  }
  await expect
    .poll(async () => (await stateOf(ha, "select.robert_kartenwahl")).state)
    .toBe("Erdgeschoss");
  await expect
    .poll(async () => (await stateOf(ha, "select.robert_reinigungsmodus")).state)
    .toBe("Saugen");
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
      // Forward every `hass` the frontend sets (no polling: two quick state changes must both arrive).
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

async function open(
  page: Page,
  openView: (view: "karten" | "breite") => Promise<void>,
  element: string,
): Promise<Card> {
  await openView("breite");
  return mountCard(page, element);
}

const chip = (card: Card, name: string) => card.locator(".room-chip", { hasText: name });
const settingsToggle = (card: Card) => card.locator(".rooms-settings-toggle");
/** The one start button; with chosen rooms it says "Ausgewählte Räume reinigen (n)" (AC-182, AC-186). */
const startRooms = (card: Card) =>
  card.locator(".controls").getByRole("button", { name: /^Ausgewählte Räume reinigen \(\d+\)$/ });
/** Without a selection the same button says "Alle Räume reinigen" (AC-182, AC-190). */
const startAll = (card: Card) =>
  card.locator(".controls").getByRole("button", { name: "Alle Räume reinigen", exact: true });
const repeatRadio = (card: Card, name: string) =>
  card.getByRole("radiogroup", { name: "Wiederholungen" }).getByRole("radio", { name });

async function lastCommand(ha: Ha): Promise<Record<string, unknown> | null> {
  return (await stateOf(ha, VACUUM)).attributes.last_command as Record<string, unknown> | null;
}

// AC-133: the open state of the settings area survives a page reload.

test("AC-133 settings: the opened settings area stays open after reloading the page", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await expect(settingsToggle(card)).toHaveAttribute("aria-expanded", "false");
  await settingsToggle(card).click();
  await expect(settingsToggle(card)).toHaveAttribute("aria-expanded", "true");
  expect(await haPage.evaluate((key) => window.localStorage.getItem(key), SETTINGS_KEY)).toBe("1");

  await haPage.reload();
  await haPage.locator("#ha-launch-screen").waitFor({ state: "hidden" });
  const reloaded = await mountCard(haPage, cardConfig.element);

  await expect(settingsToggle(reloaded)).toHaveAttribute("aria-expanded", "true");
});

test("AC-133 settings: a closed settings area stays closed after reloading the page", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await settingsToggle(card).click();
  await settingsToggle(card).click();
  await expect(settingsToggle(card)).toHaveAttribute("aria-expanded", "false");

  await haPage.reload();
  await haPage.locator("#ha-launch-screen").waitFor({ state: "hidden" });
  const reloaded = await mountCard(haPage, cardConfig.element);

  await expect(settingsToggle(reloaded)).toHaveAttribute("aria-expanded", "false");
});

// AC-33, AC-36: rooms from get_maps, choosing as a set.

test("AC-33 rooms: the rooms of the selected map are loaded from get_maps and shown as chips", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await expect(card.locator(".room-chip-name")).toHaveText(["Küche", "Wohnzimmer", "Flur"]);
});

test("AC-36 choose: chosen rooms get a check mark and the chips keep the order of the room list", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await chip(card, "Wohnzimmer").click();
  await chip(card, "Küche").click();

  await expect(chip(card, "Wohnzimmer").locator(".room-chip-check")).toHaveCount(1);
  await expect(chip(card, "Küche").locator(".room-chip-check")).toHaveCount(1);
  await expect(chip(card, "Flur").locator(".room-chip-check")).toHaveCount(0);
  await expect(card.locator(".room-chip-name")).toHaveText(["Küche", "Wohnzimmer", "Flur"]);
});

// AC-38, AC-65, AC-113, AC-114: start sends the command, writes the job and sets the default mode first.

test("AC-38 start: Räume reinigen sends app_segment_clean with segments ascending and the repetitions", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Wohnzimmer").click();
  await chip(card, "Küche").click();
  await settingsToggle(card).click();
  await repeatRadio(card, "2").click();

  await startRooms(card).click();

  await expect
    .poll(() => lastCommand(ha))
    .toMatchObject({
      command: "app_segment_clean",
      params: [{ segments: [16, 17], repeat: 2 }],
    });
  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("cleaning");
});

test("AC-65 job helper: the start writes the plan into the job helper", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Wohnzimmer").click();
  await chip(card, "Küche").click();
  await settingsToggle(card).click();
  await repeatRadio(card, "3").click();

  await startRooms(card).click();

  // Format 1: version | map flag | start time (seconds) | repetitions | segment ids ascending.
  await expect
    .poll(async () => (await stateOf(ha, JOB_HELPER)).state)
    .toMatch(/^1\|0\|\d{10}\|3\|16,17$/);
});

test("AC-113 default mode: the cleaning mode select is set to the default mode before the start", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  await selectOption(ha, MODE_HELPER, "Wischen");
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Küche").click();

  await startRooms(card).click();

  await expect.poll(() => lastCommand(ha)).toMatchObject({ command: "app_segment_clean" });
  // The mock records the state of the mode select at the time of the command.
  expect((await lastCommand(ha))?.mode).toBe("Wischen");
  expect((await stateOf(ha, "select.robert_reinigungsmodus")).state).toBe("Wischen");
});

test("AC-121 mode picker: choosing a mode in the settings area changes the default mode helper", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Küche").click();
  await settingsToggle(card).click();

  await card.getByLabel("Standard-Reinigungsmodus").selectOption("Saugen und Wischen");

  await expect.poll(async () => (await stateOf(ha, MODE_HELPER)).state).toBe("Saugen und Wischen");
});

// AC-68 to AC-70, AC-76: the job list follows the simulated robot.

/** Writes the plan like the card does and lets the mock robot start; the room sensor says where it is. */
async function runPlan(ha: Ha, segments: string, room: string): Promise<void> {
  const startedAt = Math.floor(Date.now() / 1000);
  await call(ha, "input_text/set_value", {
    entity_id: JOB_HELPER,
    value: `1|0|${startedAt}|1|${segments}`,
  });
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await selectOption(ha, ROOM_SOURCE, room);
}

test("AC-68 job list: a running plan shows all rooms in room list order and the room the robot is in as running", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await expect(card.locator(".job")).toHaveCount(0);

  await runPlan(ha, "16,17", "Küche");

  await expect(card.locator(".job-row .job-row-name")).toHaveText(["Küche", "Wohnzimmer"]);
  await expect(card.locator('.job-row[data-status="running"] .job-row-name')).toHaveText("Küche");
  await expect(card.locator(".job-progress")).toContainText("0 von 2");
});

test("AC-143 legacy job: a v0.3.0 job with descending ids shows the same rows in room list order", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await runPlan(ha, "17,16", "Küche");

  await expect(card.locator(".job-row .job-row-name")).toHaveText(["Küche", "Wohnzimmer"]);
  await expect(card.locator('.job-row[data-status="running"] .job-row-name')).toHaveText("Küche");
  await expect(card.locator(".job-progress")).toContainText("0 von 2");
  await expect(card.locator('.job-pill[data-kind="unknown"], .job-hint')).toHaveCount(0);
});

test("AC-84 job list: the plan is an unordered list whose rows carry the room and a status word", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await runPlan(ha, "16,17", "Küche");

  await expect(card.locator("ul.job-list .job-row")).toHaveCount(2);
  await expect(card.locator("ol")).toHaveCount(0);
  await expect(card.locator(".job-row").first()).toHaveAttribute("aria-label", /^Küche, \S+/);
  await expect(card.locator(".job-row .job-row-word").first()).not.toHaveText("");
});

test("AC-144 no order: neither chips nor job rows show numbers, order controls or a next room", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Wohnzimmer").click();
  await chip(card, "Küche").click();
  await expect(card.getByText(/Reihenfolge|Nächster/)).toHaveCount(0);
  await expect(card.getByRole("button", { name: /nach vorn|nach hinten/i })).toHaveCount(0);
  await expect(card.locator(".room-chip").filter({ hasText: /\d/ })).toHaveCount(0);

  await runPlan(ha, "16,17", "Küche");

  await expect(card.locator(".job-row")).toHaveCount(2);
  await expect(card.getByText(/Reihenfolge|Nächster/)).toHaveCount(0);
  await expect(card.locator(".job-row").filter({ hasText: /\d/ })).toHaveCount(0);
});

test("AC-70 room change: when the robot moves to the next room the first one is done and the next runs", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await runPlan(ha, "16,17", "Küche");
  await expect(card.locator('.job-row[data-status="running"] .job-row-name')).toHaveText("Küche");

  await selectOption(ha, ROOM_SOURCE, "Wohnzimmer");

  await expect(card.locator('.job-row[data-status="running"] .job-row-name')).toHaveText(
    "Wohnzimmer",
  );
  await expect(card.locator('.job-row[data-status="done"] .job-row-name')).toHaveText("Küche");
  await expect(card.locator(".job-progress")).toContainText("1 von 2");
});

test("AC-71 completion: the robot docking after the last room shows the run as completed", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await runPlan(ha, "16,17", "Küche");
  await selectOption(ha, ROOM_SOURCE, "Wohnzimmer");
  await expect(card.locator('.job-row[data-status="running"] .job-row-name')).toHaveText(
    "Wohnzimmer",
  );

  // v0.4.3 (AC-321): `docked` ends the run only after the resume window of 360 s, so the browser clock
  // jumps over it. The mock has no status sensor, so the fast end via `returning_home` (AC-342) is out.
  await installClock(card);
  await call(ha, "roborock_mock/set_state", { state: "returning" });
  await call(ha, "roborock_mock/set_state", { state: "docked" });
  await letResumeWindowPass(card, card.locator('.job-pill[data-kind="done"]'));

  await expect(card.locator('.job-pill[data-kind="done"]')).toBeVisible();
  await expect(card.locator('.job-row[data-status="done"]')).toHaveCount(2);
});

// AC-76, AC-119: after Stop the run counts as aborted; Start asks first.

async function stopRun(ha: Ha, card: Card): Promise<void> {
  await runPlan(ha, "16,17", "Küche");
  await expect(card.locator('.job-row[data-status="running"] .job-row-name')).toHaveText("Küche");
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("idle");
}

test("AC-76 stop: stopping a room run shows the run as aborted", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await stopRun(ha, card);

  await expect(card.locator('.job-pill[data-kind="aborted"]')).toBeVisible();
});

test("AC-119 stop dialog: Start after a stopped room run asks before cleaning the whole home", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await stopRun(ha, card);
  await expect(card.locator('.job-pill[data-kind="aborted"]')).toBeVisible();

  await startAll(card).click();

  const dialog = card.locator("dialog.stop-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Raumreinigung wurde gestoppt" })).toBeVisible();
  expect((await stateOf(ha, VACUUM)).state).toBe("idle");
});

test("AC-119 stop dialog: Zum Dock in the dialog sends the robot back to the dock", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await stopRun(ha, card);
  await startAll(card).click();

  await card.locator("dialog.stop-dialog .dialog-dock").click();

  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("returning");
  await expect(card.locator("dialog.stop-dialog")).toHaveCount(0);
});

test("AC-119 stop dialog: Ganze Reinigung starten in the dialog starts the whole home", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await stopRun(ha, card);
  await startAll(card).click();

  await card.locator("dialog.stop-dialog .dialog-start-all").click();

  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("cleaning");
});
