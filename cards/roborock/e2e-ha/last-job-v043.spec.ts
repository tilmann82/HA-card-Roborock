import { expect, test } from "@factory/ha-e2e";
import {
  BASELINE_WIDTHS,
  call,
  contrastOf,
  hasNoMotion,
  JOB_HELPER,
  type Locator,
  type MockHistory,
  type MockRow,
  mountCard,
  type Page,
  ROOM_SENSOR,
  reloadAndMount,
  report,
  setWidth,
  stableHeight,
  VACUUM,
  waitForMock,
} from "./job-e2e";

// Letzter Auftrag und Hinweiszeile bei Unterbrechungen (v0.4.3, increment 21f; ADR 0010, test strategy
// "E2E"): a run with interruptions (washing the mop, charging, emptying the bin) must show the same job
// after reloading, and the note line (`.job-note`) must not change the height of the job head.
//
// The test instance cannot deliver a run of 40 minutes with interruptions, so the history of the
// frontend is a test double (see MockHistory in job-e2e.ts): the card runs in the real HA frontend with
// the real map service, but `history/history_during_period` and the states of vacuum, room sensor, job
// helper and status sensor come from a timeline that is built from the documented example of AC-333
// (interruptions after 689 s and 1 268 s, end after 2 311 s). All times are absolute seconds fixed
// when the scenario is built, so a reloaded page sees the same history. The status sensor
// `sensor.mock_status` does not exist on the instance: only the test double knows it.
//
// Not covered here: the window timers of a live run (unit layer), the behaviour at the real device (G-6).

test.use({ locale: "de-DE" });

const STATUS = "sensor.mock_status";
const BASE_CONFIG = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  entities: { current_room: ROOM_SENSOR, selected_map: "select.robert_kartenwahl" },
};
const STATUS_CONFIG = { ...BASE_CONFIG, entities: { ...BASE_CONFIG.entities, status: STATUS } };

/** Vacuum states of the run, seconds after the plan (AC-333, example of the user). */
const DRIVES = [
  ["cleaning", 152],
  ["returning", 647],
  ["docked", 689],
  ["cleaning", 917],
  ["returning", 1216],
  ["docked", 1268],
  ["cleaning", 1493],
  ["returning", 2257],
  ["docked", 2311],
] as const;
const ROOM_VISITS = [
  ["Küche", 152],
  ["Wohnzimmer", 917],
  ["Flur", 1493],
] as const;
/** Start of the last drive home: the status `returning_home` is reported from here (AC-342). */
const LAST_RETURN = 2257;
const BEFORE = 600;

interface ScenarioOptions {
  /** How many vacuum states of DRIVES have happened. */
  steps: number;
  /** Seconds between the last of them and now. */
  agoLast: number;
  /** Adds the status sensor (`segment_cleaning`, and the value after the last state). */
  status?: { after: string; homeEnd?: boolean };
}

function scenario({ steps, agoLast, status }: ScenarioOptions): MockHistory {
  const drives = DRIVES.slice(0, steps);
  const end = drives[steps - 1]?.[1] ?? 0;
  const plan = Math.floor(Date.now() / 1000) - agoLast - end;
  const at = (offset: number) => plan + offset;
  const rows: Record<string, MockRow[]> = {
    [VACUUM]: [
      { state: "docked", at: at(-BEFORE) },
      ...drives.map(([state, offset]) => ({ state, at: at(offset) })),
    ],
    [ROOM_SENSOR]: [
      { state: "unknown", at: at(-BEFORE) },
      ...ROOM_VISITS.filter(([, offset]) => offset <= end).map(([state, offset]) => ({
        state,
        at: at(offset),
      })),
    ],
    [JOB_HELPER]: [{ state: `1|0|${plan}|1|16,17,18`, at: plan }],
  };
  if (status) {
    rows[STATUS] = [
      { state: "idle", at: at(-BEFORE) },
      { state: "segment_cleaning", at: at(152) },
      ...(status.homeEnd ? [{ state: "returning_home", at: at(LAST_RETURN) }] : []),
      { state: status.after, at: at(end + 3) },
    ];
  }
  return { rows };
}

const RUNNING = () => scenario({ steps: 4, agoLast: 100, status: { after: "segment_cleaning" } });
const INTERRUPTED = (note: string) => scenario({ steps: 3, agoLast: 120, status: { after: note } });
const RESULT = (note: string) =>
  scenario({ steps: 9, agoLast: 60, status: { after: note, homeEnd: true } });

const NOTES = [
  { status: "washing_the_mop", note: "washing_the_mop", text: "Wäscht Mopp" },
  { status: "emptying_the_bin", note: "emptying_the_bin", text: "Leert Behälter" },
  { status: "charging", note: "charging", text: "Lädt" },
  { status: "idle", note: "docked", text: "An der Station" },
] as const;

const jobText = (card: Locator) => card.locator("section.job").innerText();

test.beforeEach(async ({ ha }) => {
  await waitForMock(ha);
  await call(ha, "roborock_mock/set_state", { state: "idle" });
  await call(ha, "roborock_mock/reset", {});
  await call(ha, "input_select/select_option", {
    entity_id: "input_select.robert_kartenauswahl",
    option: "Erdgeschoss",
  });
  await expect
    .poll(
      async () =>
        ((await ha.rest("GET", "/api/states/select.robert_kartenwahl")).body as { state: string })
          .state,
    )
    .toBe("Erdgeschoss");
});

// --- AC-332 / AC-333: reload shows the same job ---------------------------------------------------------------

test("AC-333 result: a run with two interruptions shows its result after the end", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");

  const card = await mountCard(haPage, cardConfig.element, {
    config: BASE_CONFIG,
    width: 600,
    history: scenario({ steps: 9, agoLast: 900 }),
  });

  await expect(card.locator("section.job .job-row")).toHaveCount(3);
  await expect(card.locator("section.job .job-pill:not([data-kind='scope'])")).toBeVisible();
  await expect(card.locator(".job-hint", { hasText: "Auftrag nicht bekannt" })).toHaveCount(0);
});

test("AC-333 reload: after the end of the run the reloaded page shows the same result", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");
  const history = scenario({ steps: 9, agoLast: 900 });
  const first = await mountCard(haPage, cardConfig.element, {
    config: BASE_CONFIG,
    width: 600,
    history,
  });
  await expect(first.locator("section.job .job-row")).toHaveCount(3);
  const before = await jobText(first);

  const reloaded = await reloadAndMount(haPage, cardConfig.element, {
    config: BASE_CONFIG,
    width: 600,
    history,
  });

  await expect(reloaded.locator("section.job .job-row")).toHaveCount(3);
  expect(await jobText(reloaded)).toBe(before);
});

for (const item of NOTES) {
  test(`AC-332 interruption (${item.note}): the note is shown and the reloaded page shows the same`, async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("breite");
    const history = INTERRUPTED(item.status);
    const first = await mountCard(haPage, cardConfig.element, {
      config: STATUS_CONFIG,
      width: 600,
      history,
    });
    await expect(first.locator(`.job-note[data-note='${item.note}']`)).toContainText(item.text);
    const before = await jobText(first);

    const reloaded = await reloadAndMount(haPage, cardConfig.element, {
      config: STATUS_CONFIG,
      width: 600,
      history,
    });

    await expect(reloaded.locator(`.job-note[data-note='${item.note}']`)).toContainText(item.text);
    expect(await jobText(reloaded)).toBe(before);
  });
}

test("AC-333 result with note: after the last drive home the result shows the work at the dock", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");

  const card = await mountCard(haPage, cardConfig.element, {
    config: STATUS_CONFIG,
    width: 600,
    history: RESULT("washing_the_mop"),
  });

  await expect(card.locator(".job-note[data-note='washing_the_mop']")).toContainText("Wäscht Mopp");
  await expect(card.locator("section.job .job-row")).toHaveCount(3);
});

// --- AC-331: no jump in height ------------------------------------------------------------------------------

async function summaryHeights(
  page: Page,
  element: string,
  history: MockHistory,
): Promise<Record<number, number>> {
  const card = await mountCard(page, element, { config: STATUS_CONFIG, width: 320, history });
  const summary = card.locator("section.job .job-summary");
  await expect(summary).toBeVisible();
  const heights: Record<number, number> = {};
  for (const width of BASELINE_WIDTHS) {
    await setWidth(page, card, width);
    heights[width] = await stableHeight(summary);
  }
  return heights;
}

test("AC-331 height: the job head is as high running as interrupted at 320, 600 and 1000 px", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");

  const running = await summaryHeights(haPage, cardConfig.element, RUNNING());
  const interrupted = await summaryHeights(
    haPage,
    cardConfig.element,
    INTERRUPTED("washing_the_mop"),
  );

  expect(
    BASELINE_WIDTHS.map((width) => ({
      width,
      difference: Math.abs((interrupted[width] ?? 0) - (running[width] ?? 0)) <= 1,
    })),
  ).toEqual(BASELINE_WIDTHS.map((width) => ({ width, difference: true })));
});

test("AC-243 AC-269 height: the result is as high with a note at the dock as with the reserved line at 320, 600 and 1000 px", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");

  const withNote = await summaryHeights(haPage, cardConfig.element, RESULT("washing_the_mop"));
  const reserved = await summaryHeights(haPage, cardConfig.element, RESULT("charging"));

  expect(
    BASELINE_WIDTHS.map((width) => ({
      width,
      same: Math.abs((withNote[width] ?? 0) - (reserved[width] ?? 0)) <= 1,
    })),
  ).toEqual(BASELINE_WIDTHS.map((width) => ({ width, same: true })));
});

test("AC-331 measurement: jump between the skeleton of the card and the finished job area (skeleton without note reserve)", async ({
  haPage,
  openView,
  cardConfig,
}, testInfo) => {
  // jobSkeleton() of the card skeleton reserves no line for the note (status-view.ts): the result is
  // printed and attached for the ui-designer, it is not a silent pass.
  const config = { ...STATUS_CONFIG, layout: "stacked" };
  await openView("breite");
  const skeleton = await mountCard(haPage, cardConfig.element, {
    config,
    width: 320,
    history: RUNNING(),
    loading: true,
  });
  await expect(skeleton.locator(".placeholder .job")).toBeVisible();
  const loading: Record<number, number> = {};
  for (const width of BASELINE_WIDTHS) {
    await setWidth(haPage, skeleton, width);
    loading[width] = await stableHeight(skeleton.locator(".placeholder .job"));
  }
  const finished = await mountCard(haPage, cardConfig.element, {
    config,
    width: 320,
    history: RUNNING(),
  });
  await expect(finished.locator(".view section.job .job-note")).toBeVisible();
  const lines: string[] = [];
  for (const width of BASELINE_WIDTHS) {
    await setWidth(haPage, finished, width);
    const height = await stableHeight(finished.locator(".view section.job"));
    lines.push(
      `${width} px: skeleton ${loading[width]} px, finished ${height} px, jump ${height - (loading[width] ?? 0)} px`,
    );
  }

  await report(testInfo, "card skeleton jump (job area, running with note)", lines);

  expect(lines).toHaveLength(BASELINE_WIDTHS.length);
});

// --- AC-331: accessibility, contrast, motion ---------------------------------------------------------------

test("AC-331 text: the note is plain text without a tap target and not hidden from screen readers", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");
  const card = await mountCard(haPage, cardConfig.element, {
    config: STATUS_CONFIG,
    width: 600,
    history: INTERRUPTED("washing_the_mop"),
  });
  await expect(card.locator(".job-note")).toContainText("Wäscht Mopp");

  const result = await card.locator(".job-note").evaluate((note) => ({
    targets: note.querySelectorAll("a, button, input, [tabindex]").length,
    hidden: note.closest("[aria-hidden='true']") !== null,
    words: (note.textContent ?? "").trim().length > 0,
  }));

  expect(result).toEqual({ targets: 0, hidden: false, words: true });
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} scheme`, () => {
    test.use({ colorScheme: scheme });

    test(`AC-331 contrast (${scheme}): the note has at least 4.5:1`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      await openView("breite");
      const card = await mountCard(haPage, cardConfig.element, {
        config: STATUS_CONFIG,
        width: 600,
        history: INTERRUPTED("washing_the_mop"),
      });
      await expect(card.locator(".job-note")).toContainText("Wäscht Mopp");

      const ratio = await contrastOf(card.locator(".job-note"));

      expect(ratio, `contrast of the note (${scheme})`).toBeGreaterThanOrEqual(4.5);
    });
  });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("AC-331 reduced motion: the note is not animated", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("breite");
    const card = await mountCard(haPage, cardConfig.element, {
      config: STATUS_CONFIG,
      width: 600,
      history: INTERRUPTED("washing_the_mop"),
    });
    await expect(card.locator(".job-note")).toContainText("Wäscht Mopp");

    expect(await hasNoMotion(card.locator(".job-note"))).toBe(true);
  });
});
