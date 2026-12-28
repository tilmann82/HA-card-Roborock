import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@factory/ha-e2e";

// Geometry baseline of the v0.4.1 layout "Standard" (v0.4.2, increment 18c; ADR 0008, test strategy;
// AC-243): a card without the new options (areas, layout, column_ratio, ...) must keep order, position
// and size of its main elements at 320, 600 and 1000 px container width, and must not scroll sideways.
//
// Two modes, one spec:
// - RECORD (before the CSS rework, on the v0.4.1 build): `RC_BASELINE=record pnpm --filter ./cards/roborock test:ha layout-baseline-v041`
//   measures and writes `layout-baseline-v041.json` next to this file. Commit that file.
// - COMPARE (default, after the rework): measures again and compares with the file (tolerance 1 px per
//   value, same order of the elements). Without the file the compare fails with this instruction.
// The file must come from the v0.4.1 build (git tag or commit before 18e), not from a reworked one.
//
// Same setup as dock-v041.spec.ts: mock integration `roborock_mock` (vacuum.ruby), real `hass` of the HA
// frontend, card on top of the opened view in a host whose width is the container width. Viewport height
// is fixed (900 px) because the map height depends on the window height (60svh).

test.use({ locale: "de-DE" });

const BASELINE_FILE = join(dirname(fileURLToPath(import.meta.url)), "layout-baseline-v041.json");
const RECORD = process.env.RC_BASELINE === "record";
const WIDTHS = [320, 600, 1000] as const;
const VIEWPORT_HEIGHT = 900;
const TOLERANCE_PX = 1;
const VACUUM = "vacuum.ruby";
const JOB_HELPER = "input_text.robert_auftrag";

const CARD_OPTIONS = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: "select.ruby_reinigungsmodus",
    mop_intensity: "select.ruby_wisch_intensitat",
    map_image: "image.robert_karte",
    dock_mop_drying: "switch.ruby_dock_mopp_trocknung",
    dock_mop_washing: "switch.ruby_dock_moppwasche",
    dock_dust_emptying: "switch.ruby_dock_staubentleerung",
    dock_child_lock: "switch.ruby_dock_kindersicherung",
  },
};

/** Main elements of the card, by the classes that v0.4.1 already has (they stay in v0.4.2). */
const ELEMENTS = {
  card: "ha-card",
  view: "section.view",
  map: ".map",
  mapImage: ".map img",
  header: ".status-header",
  progress: ".progress",
  banner: ".error-banner",
  job: "section.job",
  controls: ".controls",
  rooms: "section.rooms",
  settingsToggle: ".rooms-settings-toggle",
  dock: "section.dock",
} as const;
type Name = keyof typeof ELEMENTS;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Measurement {
  /** Box relative to the card host (null: element is not rendered). */
  boxes: Record<Name, Box | null>;
  /** Names of the rendered elements ordered top to bottom, then left to right. */
  order: Name[];
  overflowsX: boolean;
}
type Baseline = Record<string, Measurement>;

type Page = Parameters<Parameters<typeof test>[2]>[0]["haPage"];

async function mountCard(page: Page, element: string) {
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
        position: "absolute",
        top: "0",
        left: "0",
        boxSizing: "content-box",
        padding: "0",
        width: "320px",
        zIndex: "99999",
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
    },
    { tag: element, config: CARD_OPTIONS },
  );
  return page.locator(`#rc-e2e-host ${element}`);
}

/** Waits until the live `hass` of the frontend holds the vacuum in (or not in) the given states. */
async function waitForVacuumState(page: Page, expected: { in?: string[]; notIn?: string[] }) {
  await page.waitForFunction(
    ({ id, want }) => {
      const root = document.querySelector("home-assistant") as unknown as {
        hass?: { states?: Record<string, { state?: string } | undefined> };
      } | null;
      const state = root?.hass?.states?.[id]?.state;
      if (state === undefined) return false;
      return want.in ? want.in.includes(state) : !(want.notIn ?? []).includes(state);
    },
    { id: VACUUM, want: expected },
  );
}

/** Hands the live `hass` of the frontend to the mounted card (a new state update, as HA delivers it). */
async function handLiveHass(page: Page, element: string) {
  await page.evaluate(
    ({ tag }) => {
      const root = document.querySelector("home-assistant") as unknown as { hass: unknown };
      (document.querySelector(`#rc-e2e-host ${tag}`) as unknown as { hass: unknown }).hass =
        root.hass;
    },
    { tag: element },
  );
}

const round = (value: number): number => Math.round(value);

async function measure(page: Page, card: ReturnType<Page["locator"]>): Promise<Measurement> {
  const host = await page.locator("#rc-e2e-host").boundingBox();
  if (!host) throw new Error("e2e host not found");
  const boxes = {} as Record<Name, Box | null>;
  for (const [name, selector] of Object.entries(ELEMENTS) as Array<[Name, string]>) {
    const target = card.locator(selector).first();
    const box = (await target.count()) > 0 ? await target.boundingBox() : null;
    boxes[name] = box
      ? {
          x: round(box.x - host.x),
          y: round(box.y - host.y),
          width: round(box.width),
          height: round(box.height),
        }
      : null;
  }
  const order = (Object.keys(boxes) as Name[])
    .filter((name) => boxes[name] !== null && name !== "card" && name !== "view")
    .sort((a, b) => {
      const [boxA, boxB] = [boxes[a], boxes[b]] as [Box, Box];
      return boxA.y - boxB.y || boxA.x - boxB.x;
    });
  const overflowsX = await page.evaluate(() => {
    const hostElement = document.getElementById("rc-e2e-host");
    return hostElement ? hostElement.scrollWidth > hostElement.clientWidth : true;
  });
  return { boxes, order, overflowsX };
}

/** Waits until the layout no longer changes (image loaded, crop and frame ratio applied). */
async function stableMeasurement(
  page: Page,
  card: ReturnType<Page["locator"]>,
): Promise<Measurement> {
  let previous = JSON.stringify(await measure(page, card));
  let current = previous;
  await expect
    .poll(
      async () => {
        previous = current;
        current = JSON.stringify(await measure(page, card));
        return current === previous;
      },
      { timeout: 15_000, intervals: [400] },
    )
    .toBe(true);
  return JSON.parse(current) as Measurement;
}

async function measureAll(page: Page, element: string): Promise<Baseline> {
  const result: Baseline = {};
  for (const width of WIDTHS) {
    await page.setViewportSize({ width: Math.max(width, 1200), height: VIEWPORT_HEIGHT });
    await page.evaluate((px) => {
      const host = document.getElementById("rc-e2e-host");
      if (host) host.style.width = `${px}px`;
    }, width);
    const card = page.locator(`#rc-e2e-host ${element}`);
    await expect
      .poll(() =>
        card.locator("ha-card").evaluate((el, target) => {
          // border box (clientWidth would exclude the 1 px border), tolerance 1 px
          return Math.abs(el.getBoundingClientRect().width - target) <= 1;
        }, width),
      )
      .toBe(true);
    const image = card.locator(".map img").first();
    if ((await image.count()) > 0) {
      await expect
        .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth), {
          timeout: 15_000,
        })
        .toBeGreaterThan(0);
    }
    result[String(width)] = await stableMeasurement(page, card);
  }
  return result;
}

function closeTo(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= TOLERANCE_PX;
}

function differences(actual: Measurement, expected: Measurement): string[] {
  const found: string[] = [];
  if (actual.overflowsX) found.push("scrolls sideways");
  if (actual.order.join(",") !== expected.order.join(",")) {
    found.push(`order ${actual.order.join(",")} instead of ${expected.order.join(",")}`);
  }
  for (const name of Object.keys(ELEMENTS) as Name[]) {
    const [now, before] = [actual.boxes[name], expected.boxes[name]];
    if (before === null || now === null) {
      if (before !== now) found.push(`${name}: ${now ? "rendered" : "missing"} (baseline differs)`);
      continue;
    }
    for (const key of ["x", "y", "width", "height"] as const) {
      if (!closeTo(now[key], before[key])) {
        found.push(`${name}.${key}: ${now[key]} instead of ${before[key]}`);
      }
    }
  }
  return found;
}

test.beforeEach(async ({ ha }) => {
  for (const id of [VACUUM, "select.robert_kartenwahl", "image.robert_karte"]) {
    await expect
      .poll(async () => (await ha.rest("GET", `/api/states/${id}`)).status, {
        message: `${id} is missing: restart the test instance so that roborock_mock is loaded`,
      })
      .toBe(200);
  }
});

test("AC-243 baseline: Standard without new options keeps the v0.4.1 geometry at 320, 600 and 1000 px", async ({
  haPage,
  openView,
  cardConfig,
}) => {
  await openView("breite");
  await mountCard(haPage, cardConfig.element);
  const measured = await measureAll(haPage, cardConfig.element);

  if (RECORD) {
    writeFileSync(BASELINE_FILE, `${JSON.stringify(measured, null, 2)}\n`);
    test.info().annotations.push({ type: "baseline", description: `recorded ${BASELINE_FILE}` });
    return;
  }
  expect(
    existsSync(BASELINE_FILE),
    "layout-baseline-v041.json is missing: record it on the v0.4.1 build with RC_BASELINE=record (see the header of this file)",
  ).toBe(true);
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Baseline;
  const report = WIDTHS.flatMap((width) =>
    differences(measured[String(width)] as Measurement, baseline[String(width)] as Measurement).map(
      (line) => `${width} px: ${line}`,
    ),
  );

  expect(report).toEqual([]);
});

// Second state: a running job whose run was interrupted by an error (job list and error banner are
// visible, the controls are present; the progress bar is not required: it needs a progress sensor, which
// this card configuration does not map, so it is only measured if it happens to be there). Own file, same two modes. Record it on the v0.4.1 build BEFORE the
// CSS corrections of 18c/18e, together with the first baseline or on its own:
//   RC_BASELINE=record pnpm --filter ./cards/roborock test:ha layout-baseline-v041 -g "running job"
// The compare run (without RC_BASELINE) needs the file layout-baseline-v041-run.json next to this spec.
const RUN_BASELINE_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "layout-baseline-v041-run.json",
);

test("AC-243 baseline: running job with an error message keeps the v0.4.1 geometry at 320, 600 and 1000 px", async ({
  ha,
  haPage,
  openView,
  cardConfig,
}) => {
  const call = (service: string, data: Record<string, unknown>) =>
    ha.rest("POST", `/api/services/${service}`, data);
  await call("roborock_mock/set_state", { state: "idle" });
  await call("roborock_mock/reset", {});
  await call("input_text/set_value", { entity_id: JOB_HELPER, value: "" });

  try {
    // The card is mounted first (robot idle); the run then happens live, because the card detects a
    // run only as the transition idle to cleaning.
    await openView("breite");
    await waitForVacuumState(haPage, { notIn: ["cleaning", "error"] });
    await mountCard(haPage, cardConfig.element);
    const card = haPage.locator(`#rc-e2e-host ${cardConfig.element}`);
    await call("input_text/set_value", {
      entity_id: JOB_HELPER,
      value: `1|0|${Math.floor(Date.now() / 1000)}|1|16,17,18`,
    });
    await call("roborock_mock/set_state", { state: "cleaning" });
    await waitForVacuumState(haPage, { in: ["cleaning"] });
    await handLiveHass(haPage, cardConfig.element);
    await call("roborock_mock/set_state", { state: "error" });
    await waitForVacuumState(haPage, { in: ["error"] });
    await handLiveHass(haPage, cardConfig.element);
    await expect(card.locator("section.job")).toBeVisible();
    await expect(card.locator("section.job .job-row")).toHaveCount(3);
    await expect(card.locator(".error-banner")).toBeVisible();
    const measured = await measureAll(haPage, cardConfig.element);

    if (RECORD) {
      writeFileSync(RUN_BASELINE_FILE, `${JSON.stringify(measured, null, 2)}\n`);
      test
        .info()
        .annotations.push({ type: "baseline", description: `recorded ${RUN_BASELINE_FILE}` });
      return;
    }
    expect(
      existsSync(RUN_BASELINE_FILE),
      "layout-baseline-v041-run.json is missing: record it on the v0.4.1 build with RC_BASELINE=record -g 'running job' (see above)",
    ).toBe(true);
    const baseline = JSON.parse(readFileSync(RUN_BASELINE_FILE, "utf8")) as Baseline;
    const report = WIDTHS.flatMap((width) =>
      differences(
        measured[String(width)] as Measurement,
        baseline[String(width)] as Measurement,
      ).map((line) => `${width} px: ${line}`),
    );

    expect(report).toEqual([]);
  } finally {
    await call("roborock_mock/set_state", { state: "idle" });
    await call("roborock_mock/reset", {});
    await call("input_text/set_value", { entity_id: JOB_HELPER, value: "" });
  }
});

test("AC-243 baseline: the recorded measurement contains the main elements of the card", async () => {
  test.skip(RECORD, "recording run");
  expect(
    existsSync(BASELINE_FILE),
    "layout-baseline-v041.json is missing: record it on the v0.4.1 build with RC_BASELINE=record",
  ).toBe(true);
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Baseline;
  const present = WIDTHS.map((width) => baseline[String(width)]?.boxes.controls !== null);

  expect(present).toEqual([true, true, true]);
});
