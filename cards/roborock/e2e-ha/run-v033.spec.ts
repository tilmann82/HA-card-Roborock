import { expect, test } from "@factory/ha-e2e";

// Whole home plan of v0.3.3 (start without a selection, marker "Ganzes Haus", sorting, reload, run without
// plan, stop dialog) against the real HA test instance. Same setup as run-v032.spec.ts: mock vacuum
// `vacuum.ruby` of the custom integration `roborock_mock`, helper entities of configuration.yaml (invented
// data only), the card is mounted with the real `hass` of the HA frontend. The map "Erdgeschoss" has the
// rooms Küche (16), Wohnzimmer (17) and Flur (18).
//
// Not covered here:
// - AC-177 to AC-179 (result and end of a whole home run): bound to gate G-1, not decided yet.
// - AC-175 / AC-66 "helper too short": the test instance has only helpers with max 255 (configuration.yaml),
//   none with a small or missing max. The case stays with the unit layer.
// - AC-164, AC-165, the 90 s start timeout and animation timing: see run-v032.spec.ts.

test.use({ locale: "de-DE" });

const VACUUM = "vacuum.ruby";
const ROOM_SENSOR = "sensor.robert_raum";
const JOB_HELPER = "input_text.robert_auftrag";
const MODE_HELPER = "input_select.robert_standardmodus";
const MODE_SELECT_SOURCE = "input_select.robert_reinigungsmodus";
const MAP_SOURCE = "input_select.robert_kartenauswahl";
const ROOM_SOURCE = "input_select.robert_raum_auswahl";
const END_HELPER = "input_text.robert_reinigungsende";
const END_SENSOR = "sensor.robert_letztes_reinigungsende";

type Page = Parameters<Parameters<typeof test>[2]>[0]["haPage"];
type Ha = Parameters<Parameters<typeof test>[2]>[0]["ha"];

const CARD_OPTIONS = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  cleaning_mode_helper: MODE_HELPER,
  entities: {
    current_room: ROOM_SENSOR,
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: "select.robert_reinigungsmodus",
    last_clean_end: END_SENSOR,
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
  // A plan is ignored when another run began within 30 s before it (AC-78): purge the history of the
  // previous tests, then write new rows so the history has a docked robot and an unknown room again.
  await call(ha, "recorder/purge_entities", { entity_id: [VACUUM, ROOM_SENSOR], keep_days: 0 });
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await call(ha, "input_text/set_value", { entity_id: END_HELPER, value: "" });
  await selectOption(ha, MAP_SOURCE, "Erdgeschoss");
  await selectOption(ha, ROOM_SOURCE, "Flur");
  await selectOption(ha, ROOM_SOURCE, "unknown");
  await selectOption(ha, MODE_SELECT_SOURCE, "Saugen");
  await selectOption(ha, MODE_HELPER, "Saugen");
}

/** The mock vacuum and the template entities must exist (custom integration loaded, YAML read). */
async function waitForMock(ha: Ha): Promise<void> {
  for (const id of [
    VACUUM,
    "select.robert_kartenwahl",
    "select.robert_reinigungsmodus",
    END_SENSOR,
  ]) {
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${id}`)).status, {
        message: `${id} is missing: is the roborock_mock integration loaded and configuration.yaml read (restart the test instance)?`,
      })
      .toBe(200);
  }
}

/** Recorded states of the entity in the last ten minutes (the recorder commits in batches). */
async function recordedStates(ha: Ha, id: string): Promise<string[]> {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { body } = await ha.rest(
    "GET",
    `/api/history/period/${since}?filter_entity_id=${id}&minimal_response&no_attributes`,
  );
  return ((body as { state: string }[][])[0] ?? []).map((row) => row.state);
}

test.beforeEach(async ({ ha }) => {
  await waitForMock(ha);
  await resetMock(ha);
  // The card reads the history once when it starts: without a row it shows no plan.
  for (const id of [VACUUM, ROOM_SENSOR]) {
    await expect
      .poll(async () => (await recordedStates(ha, id)).length, { timeout: 15_000 })
      .toBeGreaterThan(0);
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

/** The one start button (AC-183); without a selection it says "Alle Räume reinigen" (AC-182). */
const startButton = (card: Card) =>
  card.locator(".controls").getByRole("button", { name: "Alle Räume reinigen", exact: true });
const rowNames = (card: Card) => card.locator(".job-row .job-row-name");
const rowOfStatus = (card: Card, status: string) =>
  card.locator(`.job-row[data-status="${status}"] .job-row-name`);
const scopePill = (card: Card) => card.locator('.job-pill[data-kind="scope"]');

const ALL_ROOMS = ["Küche", "Wohnzimmer", "Flur"];

/** Writes a whole home plan like the card does and lets the mock robot start in the given room. */
async function runWholeHome(ha: Ha, room: string): Promise<void> {
  const startedAt = Math.floor(Date.now() / 1000);
  await call(ha, "input_text/set_value", {
    entity_id: JOB_HELPER,
    value: `1|0|${startedAt}|1|16,17,18|h`,
  });
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await selectOption(ha, ROOM_SOURCE, room);
}

/** Writes a room plan like the card does and lets the mock robot start (for the stop dialog). */
async function runPlan(ha: Ha, segments: string, room: string): Promise<void> {
  const startedAt = Math.floor(Date.now() / 1000);
  await call(ha, "input_text/set_value", {
    entity_id: JOB_HELPER,
    value: `1|0|${startedAt}|1|${segments}`,
  });
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await selectOption(ha, ROOM_SOURCE, room);
}

async function reload(page: Page, element: string): Promise<Card> {
  await page.reload();
  await page.locator("#ha-launch-screen").waitFor({ state: "hidden" });
  return mountCard(page, element);
}

// AC-167, AC-169: Start without a selection writes the whole home plan and shows the waiting state.

test("AC-167 start without selection: the helper holds a job with all rooms and the whole home marker", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await startButton(card).click();

  await expect
    .poll(async () => (await stateOf(ha, JOB_HELPER)).state)
    .toMatch(/^1\|0\|\d+\|1\|16,17,18\|h$/);
});

test("AC-169 waiting: Start without selection shows 'Roboter startet …' with all rooms as open", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await startButton(card).click();

  await expect(card.locator(".job-hint", { hasText: "Roboter startet" })).toBeVisible();
  await expect(rowOfStatus(card, "open")).toHaveText(ALL_ROOMS);
  await expect(card.locator(".job-progress")).toContainText("0 von 3");
});

test("AC-169 waiting: Start without selection shows the whole home marker", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await startButton(card).click();

  await expect(scopePill(card)).toContainText("Ganzes Haus");
});

// AC-174: running room first, then open, then done; the marker stays.

test("AC-174 sorting: the running room comes first, then the open rooms, then the done one", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await runWholeHome(ha, "Flur");
  await expect(rowNames(card)).toHaveText(["Flur", "Küche", "Wohnzimmer"]);
  await selectOption(ha, ROOM_SOURCE, "Küche");

  await expect(rowNames(card)).toHaveText(["Küche", "Wohnzimmer", "Flur"]);
  await expect(rowOfStatus(card, "running")).toHaveText("Küche");
  await expect(rowOfStatus(card, "done")).toHaveText("Flur");
  await expect(card.locator(".job-progress")).toContainText("1 von 3");
});

test("AC-174 marker: the whole home marker stays while rooms are being cleaned", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await runWholeHome(ha, "Flur");
  await selectOption(ha, ROOM_SOURCE, "Küche");

  await expect(rowOfStatus(card, "running")).toHaveText("Küche");
  await expect(scopePill(card)).toContainText("Ganzes Haus");
});

// AC-173: marker and list survive a reload of the page while the run is active.

test("AC-173 reload: the marker and the room list are shown again after reloading during the run", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await runWholeHome(ha, "Küche");
  await expect(rowOfStatus(card, "running")).toHaveText("Küche");
  await expect
    .poll(async () => (await recordedStates(ha, VACUUM)).includes("cleaning"), { timeout: 15_000 })
    .toBe(true);
  await expect
    .poll(async () => (await recordedStates(ha, ROOM_SENSOR)).includes("Küche"), {
      timeout: 15_000,
    })
    .toBe(true);

  const reloaded = await reload(haPage, cardConfig.element);

  await expect(scopePill(reloaded)).toContainText("Ganzes Haus", { timeout: 15_000 });
  await expect(rowNames(reloaded)).toHaveText(ALL_ROOMS);
});

// AC-176: a run started from outside gets no plan, the card never assumes a whole home plan.

test("AC-176 foreign start: a run without a job shows neither the marker nor a room list", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("cleaning");

  await expect(card.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expect(scopePill(card)).toHaveCount(0);
  await expect(card.locator(".job-row")).toHaveCount(0);
});

// AC-170: the dialog after Stop of a room run starts the whole home with a whole home plan.

test("AC-170 stop dialog: Ganze Reinigung starten writes a job with the whole home marker", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await runPlan(ha, "16,17", "Küche");
  await expect(rowOfStatus(card, "running")).toHaveText("Küche");
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("idle");
  await startButton(card).click();

  await card.locator("dialog.stop-dialog .dialog-start-all").click();

  await expect
    .poll(async () => (await stateOf(ha, JOB_HELPER)).state)
    .toMatch(/^1\|0\|\d+\|1\|16,17,18\|h$/);
});

test("AC-170 stop dialog: after Ganze Reinigung starten the card shows the whole home marker, not the fallback", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  test.setTimeout(90_000);
  const card = await open(haPage, openView, cardConfig.element);
  await runPlan(ha, "16,17", "Küche");
  await expect(rowOfStatus(card, "running")).toHaveText("Küche");
  await card.getByRole("button", { name: "Stop", exact: true }).click();
  await expect.poll(async () => (await stateOf(ha, VACUUM)).state).toBe("idle");
  // A plan is dropped when another run began within 30 s before it (AC-78), and the mounted card keeps
  // the start of the room run in memory. Wait until that run is more than 30 s in the past.
  await haPage.waitForTimeout(32_000);
  await startButton(card).click();

  await card.locator("dialog.stop-dialog .dialog-start-all").click();

  await expect(scopePill(card)).toContainText("Ganzes Haus");
  await expect(card.locator(".job-hint", { hasText: "Auftrag nicht bekannt" })).toHaveCount(0);
});
