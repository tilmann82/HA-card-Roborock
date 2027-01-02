import { expect, test } from "@factory/ha-e2e";
import { installClock, letResumeWindowPass } from "./job-e2e";

// Run display of v0.3.2 (waiting state, sorting, end time, reload, run without plan) against the real
// HA test instance. Same setup as rooms.spec.ts: the mock vacuum `vacuum.ruby` of the custom integration
// `roborock_mock`, template/helper entities of configuration.yaml (invented data only), the card is
// mounted with the real `hass` of the HA frontend. The end time sensor `sensor.robert_letztes_reinigungsende`
// mirrors the helper `input_text.robert_reinigungsende` (empty helper = sensor unavailable).
//
// Not covered here (no fake time in a real HA, waits of 85 s / 90 s would be brittle): AC-164 and
// AC-165 (85 s grace period), the 90 s start timeout of AC-166 and the animation timing of AC-152.
// Those stay with the unit layer.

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

async function setEnd(ha: Ha, value: string): Promise<void> {
  await call(ha, "input_text/set_value", { entity_id: END_HELPER, value });
}

async function resetMock(ha: Ha): Promise<void> {
  // A plan is ignored when another run began within 30 s before it (AC-78): purge the history of the
  // previous tests, then write new rows so the history has a docked robot and an unknown room again.
  await call(ha, "recorder/purge_entities", { entity_id: [VACUUM, ROOM_SENSOR], keep_days: 0 });
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  await setEnd(ha, "");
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

const chip = (card: Card, name: string) => card.locator(".room-chip", { hasText: name });
/** The one start button; with chosen rooms it says "Ausgewählte Räume reinigen (n)" (AC-182, AC-186). */
const startRooms = (card: Card) =>
  card.locator(".controls").getByRole("button", { name: /^Ausgewählte Räume reinigen \(\d+\)$/ });
const rowNames = (card: Card) => card.locator(".job-row .job-row-name");
const rowOfStatus = (card: Card, status: string) =>
  card.locator(`.job-row[data-status="${status}"] .job-row-name`);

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

/** Ends a running run the way the robot does after the last room: returning, then docked. */
async function dock(ha: Ha): Promise<void> {
  await call(ha, "roborock_mock/set_state", { state: "returning" });
  await call(ha, "roborock_mock/set_state", { state: "docked" });
}

/** Finishes a plan run (Küche, then Wohnzimmer) so that the card shows the result "Abgeschlossen". */
async function finishPlanRun(ha: Ha, card: Card): Promise<void> {
  await runPlan(ha, "16,17", "Küche");
  await selectOption(ha, ROOM_SOURCE, "Wohnzimmer");
  await expect(rowOfStatus(card, "running")).toHaveText("Wohnzimmer");
  // v0.4.3 (AC-321): `docked` ends the run only after the resume window of 360 s, so the browser clock
  // jumps over it. The mock has no status sensor, so the fast end via `returning_home` (AC-342) is out.
  await installClock(card);
  await dock(ha);
  await letResumeWindowPass(card, card.locator('.job-pill[data-kind="done"]'));
}

/** The history must hold the end of the run before the page is reloaded (card reads it once). */
async function waitForRecordedRun(ha: Ha, runs: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const vacuum = await recordedStates(ha, VACUUM);
        return vacuum.filter((s) => s === "cleaning").length >= runs && vacuum.at(-1) === "docked";
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect
    .poll(async () => (await recordedStates(ha, ROOM_SENSOR)).includes("Wohnzimmer"), {
      timeout: 15_000,
    })
    .toBe(true);
}

async function reload(page: Page, element: string): Promise<Card> {
  await page.reload();
  await page.locator("#ha-launch-screen").waitFor({ state: "hidden" });
  return mountCard(page, element);
}

// AC-145, AC-166: the start on this device switches to the waiting state at once.

test("AC-166 waiting: after the start the card shows 'Roboter startet …' with the chosen rooms as open", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Küche").click();
  await chip(card, "Wohnzimmer").click();

  await startRooms(card).click();

  await expect(card.locator(".job-hint", { hasText: "Roboter startet" })).toBeVisible();
  await expect(rowNames(card)).toHaveText(["Küche", "Wohnzimmer"]);
  await expect(rowOfStatus(card, "open")).toHaveText(["Küche", "Wohnzimmer"]);
  await expect(card.locator(".job-progress")).toContainText("0 von 2");
});

test("AC-145 waiting: the waiting state shows neither an active room nor a result", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await chip(card, "Küche").click();

  await startRooms(card).click();

  await expect(card.locator(".job-hint", { hasText: "Roboter startet" })).toBeVisible();
  await expect(card.locator(".job-active")).toHaveCount(0);
  await expect(card.locator(".job-pill")).toHaveCount(0);
});

test("AC-166 old result: the start removes the result of the previous run", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await finishPlanRun(ha, card);
  await chip(card, "Flur").click();

  await startRooms(card).click();

  await expect(card.locator(".job-hint", { hasText: "Roboter startet" })).toBeVisible();
  await expect(card.locator(".job-pill")).toHaveCount(0);
  await expect(rowOfStatus(card, "done")).toHaveCount(0);
  await expect(card.locator(".job-end")).toHaveCount(0);
});

// AC-150: running first, then open, then done; inside a group in room list order.

test("AC-150 sorting: the running room comes first, then the open rooms, then the done ones", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await runPlan(ha, "16,17,18", "Wohnzimmer");
  await expect(rowNames(card)).toHaveText(["Wohnzimmer", "Küche", "Flur"]);

  await selectOption(ha, ROOM_SOURCE, "Flur");

  await expect(rowNames(card)).toHaveText(["Flur", "Küche", "Wohnzimmer"]);
  await expect(rowOfStatus(card, "running")).toHaveText("Flur");
  await expect(rowOfStatus(card, "done")).toHaveText("Wohnzimmer");
});

// AC-153: a run without a plan ends as "Lauf beendet".

test("AC-153 run without plan: returning and docking show 'Lauf beendet' with the plan unknown hint", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);

  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  // v0.4.3 (AC-321): the end follows the resume window of 360 s after `docked`; the browser clock jumps over it.
  await installClock(card);
  await dock(ha);
  await letResumeWindowPass(card, card.locator('.job-pill[data-kind="ended"]'));

  await expect(card.locator('.job-pill[data-kind="ended"]')).toContainText("Lauf beendet");
  await expect(card.locator(".job-hint", { hasText: "Auftrag nicht bekannt" })).toBeVisible();
  await expect(card.locator('.job-pill[data-kind="done"]')).toHaveCount(0);
  await expect(card.locator(".job-row")).toHaveCount(0);
});

// AC-158 to AC-161: the end time line follows the end time sensor.

test("AC-158 end time: a valid sensor value after the run start shows 'Beendet am … um …'", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await finishPlanRun(ha, card);

  await setEnd(ha, new Date(Date.now() + 60_000).toISOString());

  await expect(card.locator(".job-end")).toHaveText(/^Beendet am .+ um .+$/);
});

test("AC-159 end time: a value before the run start shows no line until the sensor reports a later one", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await setEnd(ha, new Date(Date.now() - 3_600_000).toISOString());
  await finishPlanRun(ha, card);
  await expect(card.locator(".job-end")).toHaveCount(0);

  await setEnd(ha, new Date(Date.now() + 60_000).toISOString());

  await expect(card.locator(".job-end")).toHaveText(/^Beendet am .+ um .+$/);
});

test("AC-160 end time: an unavailable sensor shows the result without an end time line", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await expect.poll(async () => (await stateOf(ha, END_SENSOR)).state).toBe("unavailable");

  await finishPlanRun(ha, card);

  await expect(card.locator(".job-end")).toHaveCount(0);
  await expect(card.locator(".job").getByText(/unavailable|unknown|–/)).toHaveCount(0);
  await expect(card.locator('.job-pill[data-kind="done"]')).toBeVisible();
});

test("AC-160 end time: a value without a time zone shows the result without an end time line", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await setEnd(ha, "2099-12-23T19:42:00");

  await finishPlanRun(ha, card);

  await expect(card.locator(".job-end")).toHaveCount(0);
});

test("AC-161 end time: while a run is active no end time line is shown, even with a valid value", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await setEnd(ha, new Date(Date.now() + 60_000).toISOString());

  await runPlan(ha, "16,17", "Küche");

  await expect(rowOfStatus(card, "running")).toHaveText("Küche");
  await expect(card.locator(".job-end")).toHaveCount(0);
});

// AC-155: the result survives a reload of the page as long as no new run began.

test("AC-155 reload: the result of the finished run is shown again after reloading the page", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await finishPlanRun(ha, card);
  await waitForRecordedRun(ha, 1);

  const reloaded = await reload(haPage, cardConfig.element);

  await expect(reloaded.locator('.job-pill[data-kind="done"]')).toBeVisible({ timeout: 15_000 });
  await expect(rowOfStatus(reloaded, "done")).toHaveText(["Küche", "Wohnzimmer"]);
});

test("AC-155 reload: the end time of the finished run is shown again after reloading the page", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await finishPlanRun(ha, card);
  await setEnd(ha, new Date(Date.now() + 60_000).toISOString());
  await waitForRecordedRun(ha, 1);

  const reloaded = await reload(haPage, cardConfig.element);

  await expect(reloaded.locator(".job-end")).toHaveText(/^Beendet am .+ um .+$/, {
    timeout: 15_000,
  });
});

test("AC-155 reload: after a later foreign run the plan no longer belongs to the last run and no job area is shown", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const card = await open(haPage, openView, cardConfig.element);
  await finishPlanRun(ha, card);
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await dock(ha);
  // v0.4.3 (AC-321): the second run is over only after its resume window; the clock of the page already
  // runs ahead, so the replay after the reload sees the window of both runs as passed.
  await letResumeWindowPass(card, card.locator('.job-pill[data-kind="ended"]'));
  await waitForRecordedRun(ha, 2);

  const reloaded = await reload(haPage, cardConfig.element);

  await expect(reloaded.locator(".status-view, ha-card").first()).toBeVisible();
  await expect(reloaded.locator(".job")).toHaveCount(0);
});
