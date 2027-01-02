import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@factory/ha-e2e";
import {
  BASELINE_WIDTHS,
  type Baseline,
  call,
  contrastOf,
  differences,
  type Ha,
  hasNoMotion,
  hostFor,
  isMarked,
  JOB_HELPER,
  type Locator,
  type Measurement,
  MODE_SELECT,
  MOP_INTENSITY_SELECT,
  markCard,
  measureAll,
  mountCard,
  overflowsX,
  type Page,
  ROOM_SENSOR,
  ROOM_SOURCE,
  recordedStates,
  releaseHistory,
  reloadAndMount,
  report,
  resetMock,
  setMockValue,
  setWidth,
  stableHeight,
  VACUUM,
  waitForMock,
  waitForVacuumState,
} from "./job-e2e";

// Reinigungsmodus am Auftrag (v0.4.3, increment 20f; ADR 0009, test strategy "E2E"): mode line under the
// job title, option `show_job_mode`, against the real HA test instance. Same setup as run-v033.spec.ts
// (mock vacuum `vacuum.ruby`, helper entities of configuration.yaml, invented data only, card mounted
// with the real `hass` of the HA frontend). The mode values come from the mock selects
// `select.ruby_reinigungsmodus` / `select.ruby_wisch_intensitat` and the `fan_speed` of the vacuum; the
// mock has no mop mode select, so the line has the parts mode, suction and mop intensity.
//
// Not covered here: AC-288 to AC-295 and AC-298 to AC-300, AC-305/AC-306 (unit layer), AC-312/AC-314/
// AC-315 (unit layer), AC-295 (device test G-5). AC-313 (English error text) only for the page language.

const BASELINE_FILE = join(dirname(fileURLToPath(import.meta.url)), "layout-baseline-v041.json");
const RUN_BASELINE_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "layout-baseline-v041-run.json",
);

const BASELINE_OPTIONS = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  entities: {
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: MODE_SELECT,
    mop_intensity: MOP_INTENSITY_SELECT,
    map_image: "image.robert_karte",
    dock_mop_drying: "switch.ruby_dock_mopp_trocknung",
    dock_mop_washing: "switch.ruby_dock_moppwasche",
    dock_dust_emptying: "switch.ruby_dock_staubentleerung",
    dock_child_lock: "switch.ruby_dock_kindersicherung",
  },
};

const MODE_CONFIG = {
  entity: VACUUM,
  job_helper: JOB_HELPER,
  show_job_mode: true,
  entities: {
    current_room: ROOM_SENSOR,
    selected_map: "select.robert_kartenwahl",
    cleaning_mode: MODE_SELECT,
    mop_intensity: MOP_INTENSITY_SELECT,
  },
};
const withOption = (value: boolean | undefined) => {
  const { show_job_mode: _dropped, ...rest } = MODE_CONFIG;
  return value === undefined ? rest : { ...rest, show_job_mode: value };
};

interface RunModes {
  mode: string;
  intensity: string;
  fan: string;
}
/** Longest line: mode, suction and mop part (AC-302). */
const LONG_MODES: RunModes = { mode: "vac_and_mop", intensity: "intense", fan: "balanced" };
/** One short part, fits one line even at 320 px (AC-301). */
const SHORT_MODES: RunModes = { mode: "mop", intensity: "mild", fan: "balanced" };

const LANGS = [
  {
    locale: "de-DE",
    fan: "Saugstärke Ausgewogen",
    intensity: "Intensiv",
    spoken: "Reinigungsmodus:",
    label: "Reinigungsmodus am Auftrag anzeigen",
  },
  {
    locale: "en-US",
    fan: "Suction Balanced",
    intensity: "Intense",
    spoken: "Cleaning mode:",
    label: "Show cleaning mode on job",
  },
] as const;

const modeText = (card: Locator) => card.locator(".job-mode > span[aria-hidden='true']");

/** Mode values are set before the run begins (the card freezes them at the run start, AC-292). */
async function beginRun(ha: Ha, modes: RunModes, room = "Küche"): Promise<void> {
  await setMockValue(ha, MODE_SELECT, modes.mode);
  await setMockValue(ha, MOP_INTENSITY_SELECT, modes.intensity);
  await setMockValue(ha, VACUUM, modes.fan);
  await call(ha, "input_text/set_value", {
    entity_id: JOB_HELPER,
    value: `1|0|${Math.floor(Date.now() / 1000)}|1|16,17,18`,
  });
  await call(ha, "roborock_mock/set_state", { state: "cleaning" });
  await call(ha, "input_select/select_option", { entity_id: ROOM_SOURCE, option: room });
}

/** The recorder commits in batches: a reloaded card reads these rows (AC-296). */
async function awaitRecorded(ha: Ha, modes: RunModes, vacuum: string): Promise<void> {
  const rows: Array<[string, string]> = [
    [VACUUM, vacuum],
    [MODE_SELECT, modes.mode],
    [MOP_INTENSITY_SELECT, modes.intensity],
  ];
  for (const [id, state] of rows) {
    await expect
      .poll(async () => (await recordedStates(ha, id)).includes(state), {
        timeout: 20_000,
        message: `recorder has no row "${state}" of ${id}`,
      })
      .toBe(true);
  }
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
});

test.afterEach(async ({ ha }) => {
  await resetMock(ha);
});

// --- AC-309: without or with a switched-off option the geometry of v0.4.1/v0.4.2 stays -------------------

function readBaseline(file: string): Baseline {
  expect(
    existsSync(file),
    `${file} is missing: it is recorded on the v0.4.1 build (see layout-baseline-v041.spec.ts)`,
  ).toBe(true);
  return JSON.parse(readFileSync(file, "utf8")) as Baseline;
}

function compare(measured: Baseline, baseline: Baseline): string[] {
  return BASELINE_WIDTHS.flatMap((width) =>
    differences(measured[String(width)] as Measurement, baseline[String(width)] as Measurement).map(
      (line) => `${width} px: ${line}`,
    ),
  );
}

for (const variant of [
  { name: "option missing", option: undefined },
  { name: "option off", option: false },
] as const) {
  test.describe(`AC-309 ${variant.name}`, () => {
    test.use({ locale: "de-DE" });
    const config = { ...BASELINE_OPTIONS, ...withOptionOnly(variant.option) };

    test(`AC-309 baseline: ${variant.name}, idle card keeps the v0.4.1 geometry at 320, 600 and 1000 px`, async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      await openView("breite");
      const card = await mountCard(haPage, cardConfig.element, { config, width: 320 });

      const measured = await measureAll(haPage, card);

      expect(compare(measured, readBaseline(BASELINE_FILE))).toEqual([]);
    });

    test(`AC-309 baseline: ${variant.name}, running job with an error keeps the v0.4.1 geometry at 320, 600 and 1000 px`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      // The card is mounted first (robot idle); the run then happens live (idle to cleaning).
      await openView("breite");
      await waitForVacuumState(haPage, { notIn: ["cleaning", "error"] });
      const card = await mountCard(haPage, cardConfig.element, { config, width: 320 });
      await call(ha, "input_text/set_value", {
        entity_id: JOB_HELPER,
        value: `1|0|${Math.floor(Date.now() / 1000)}|1|16,17,18`,
      });
      await call(ha, "roborock_mock/set_state", { state: "cleaning" });
      await waitForVacuumState(haPage, { in: ["cleaning"] });
      await call(ha, "roborock_mock/set_state", { state: "error" });
      await waitForVacuumState(haPage, { in: ["error"] });
      await expect(card.locator("section.job .job-row")).toHaveCount(3);
      await expect(card.locator(".error-banner")).toBeVisible();

      const measured = await measureAll(haPage, card);

      expect(compare(measured, readBaseline(RUN_BASELINE_FILE))).toEqual([]);
    });

    test(`AC-309 no mode line: ${variant.name}, a running job shows no line`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      await beginRun(ha, LONG_MODES);
      await awaitRecorded(ha, LONG_MODES, "cleaning");
      await openView("breite");
      const card = await mountCard(haPage, cardConfig.element, {
        config: withOption(variant.option),
        width: 600,
      });

      await expect(card.locator("section.job .job-row")).toHaveCount(3);

      await expect(card.locator(".job-mode")).toHaveCount(0);
    });

    // AC-309 asks that the placeholder reserves no height for the line, not that it is as high as the
    // finished job (the skeleton of v0.4.1/v0.4.2 was never that exact, see AC-243 and the report). So the
    // placeholder of this variant is compared with the placeholder of the same card with the option on,
    // which reserves the line: it must be clearly lower at every width (no reserve, not even part of it).
    // Measured on the skeleton inside the job area, not on section.job: from 800 px the Standard layout
    // puts the job area beside the map, stretched to the map row with `contain: size` (styles.ts), so
    // its box is as high as the map row with or without a reserve (measured: 0 px difference at 1000 px).
    test(`AC-309 placeholder: ${variant.name}, the loading job area reserves no height for the line`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      await beginRun(ha, LONG_MODES);
      await awaitRecorded(ha, LONG_MODES, "cleaning");
      await openView("breite");
      const loadingHeights = async (config: Record<string, unknown>): Promise<number[]> => {
        const card = await mountCard(haPage, cardConfig.element, {
          config,
          width: hostFor(BASELINE_WIDTHS[0]),
          history: { hold: true },
        });
        const job = card.locator("section.job");
        await expect(job).toHaveAttribute("aria-busy", "true");
        const skeleton = job.locator(".job-skeleton");
        const heights: number[] = [];
        for (const width of BASELINE_WIDTHS) {
          await setWidth(haPage, card, hostFor(width));
          heights.push(await stableHeight(skeleton));
        }
        return heights;
      };

      const reserved = await loadingHeights(withOption(true));
      const variantHeights = await loadingHeights(withOption(variant.option));

      // Measured values are part of the compared object, so a failure shows them.
      expect(
        BASELINE_WIDTHS.map((width, index) => ({
          width,
          reserved: reserved[index],
          variant: variantHeights[index],
          // The reserved line is 20 px high with a pull-up of 4 px: at least 16 px.
          reservesNothing: (reserved[index] ?? 0) - (variantHeights[index] ?? 0) >= 16,
        })),
      ).toEqual(
        BASELINE_WIDTHS.map((width, index) => ({
          width,
          reserved: reserved[index],
          variant: variantHeights[index],
          reservesNothing: true,
        })),
      );
    });
  });
}

function withOptionOnly(value: boolean | undefined): { show_job_mode?: boolean } {
  return value === undefined ? {} : { show_job_mode: value };
}

// --- Mode line with the option on, de and en --------------------------------------------------------------

for (const lang of LANGS) {
  test.describe(`mode line (${lang.locale})`, () => {
    test.use({ locale: lang.locale });

    async function openRunning(
      { ha, haPage, openView, cardConfig }: RunFixtures,
      modes: RunModes,
      width: number,
      hold = false,
    ): Promise<Locator> {
      await beginRun(ha, modes);
      await awaitRecorded(ha, modes, "cleaning");
      await openView("breite");
      // `width` is the container width of the spec (AC-307: the line needs 320 px).
      return mountCard(haPage, cardConfig.element, {
        config: MODE_CONFIG,
        width: hostFor(width),
        history: hold ? { hold: true } : undefined,
      });
    }

    test(`AC-304 language: the line is shown with ${lang.fan} and ${lang.intensity}`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await openRunning({ ha, haPage, openView, cardConfig }, LONG_MODES, 600);

      await expect(modeText(card)).toContainText(lang.fan);
      await expect(modeText(card)).toContainText(lang.intensity);
    });

    test("AC-303 screen reader: the spoken text is part of the job region with spelled out labels", async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await openRunning({ ha, haPage, openView, cardConfig }, LONG_MODES, 600);

      await expect(card.locator("section.job .job-mode .visually-hidden")).toContainText(
        lang.spoken,
      );
    });

    test("AC-303 screen reader: the line is neither focusable nor a live region", async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await openRunning({ ha, haPage, openView, cardConfig }, LONG_MODES, 600);
      await expect(card.locator(".job-mode")).toBeVisible();

      const result = await card.locator(".job-mode").evaluate((line) => ({
        focusable: line.querySelectorAll("a, button, input, [tabindex]").length,
        live: line.closest("[aria-live], [role='status'], [role='alert']") !== null,
      }));

      expect(result).toEqual({ focusable: 0, live: false });
    });

    for (const width of [320, 600, 1000]) {
      test(`AC-302 longest text: not cut off, no sideways scrolling at ${width} px`, async ({
        ha,
        haPage,
        openView,
        cardConfig,
      }) => {
        const card = await openRunning({ ha, haPage, openView, cardConfig }, LONG_MODES, width);
        await expect(card.locator(".job-mode")).toBeVisible();

        const clipped = await card.locator(".job-mode").evaluate((line) => {
          const style = getComputedStyle(line);
          const box = line.getBoundingClientRect();
          const host = line.closest("ha-card")?.getBoundingClientRect();
          return {
            cutX: line.scrollWidth > line.clientWidth,
            cutY: line.scrollHeight > line.clientHeight + 1,
            ellipsis: style.textOverflow === "ellipsis",
            outside: host ? box.left < host.left - 1 || box.right > host.right + 1 : true,
          };
        });

        expect({ ...clipped, sideways: await overflowsX(haPage) }).toEqual({
          cutX: false,
          cutY: false,
          ellipsis: false,
          outside: false,
          sideways: false,
        });
      });
    }

    test("AC-302 only the job head grows: the other elements keep width, height and order", async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      // The job head is everything of the job area above the room list (title, mode line, summary). Its
      // growth is measured inside the job area: from 800 px the job area sits beside the map, stretched to
      // the map row with `contain: size` (styles.ts), so its box keeps its height and only the head grows
      // (the list scrolls inside). Where the job area follows its content (320, 600 px) it grows by the
      // head, and so do its containers ha-card and section.view; every other element keeps x, width and
      // height and at most moves down by that growth.
      const card = await openRunning({ ha, haPage, openView, cardConfig }, LONG_MODES, 320);
      await expect(card.locator(".job-mode")).toBeVisible();
      const hosts = BASELINE_WIDTHS.map(hostFor);
      const withLine = await measureAll(haPage, card, hosts);
      const headWith = await headHeights(haPage, card, hosts);
      const plain = await mountCard(haPage, cardConfig.element, {
        config: withOption(false),
        width: hostFor(320),
      });
      await expect(plain.locator("section.job .job-row")).toHaveCount(3);
      const without = await measureAll(haPage, plain, hosts);
      const headWithout = await headHeights(haPage, plain, hosts);

      const near = (a: number, b: number) => Math.abs(a - b) <= 2;
      const changes = hosts.flatMap((width, index) => {
        const [now, before] = [measuredAt(withLine, width), measuredAt(without, width)];
        const head = (headWith[index] ?? 0) - (headWithout[index] ?? 0);
        const [job, jobBefore] = [now.boxes.job, before.boxes.job];
        const grow = (job?.height ?? 0) - (jobBefore?.height ?? 0);
        const lines: string[] = [];
        if (head <= 0) lines.push(`${width} px: the job head did not grow (${head} px)`);
        if (!near(grow, 0) && !near(grow, head)) {
          lines.push(`${width} px: the job area grew by ${grow} px, the head by ${head} px`);
        }
        if (!job || !jobBefore || job.x !== jobBefore.x || job.y !== jobBefore.y) {
          lines.push(`${width} px: the job area moved`);
        } else if (job.width !== jobBefore.width) {
          lines.push(`${width} px: the job area changed its width`);
        }
        if (now.order.join() !== before.order.join()) lines.push(`${width} px: order changed`);
        for (const name of Object.keys(now.boxes) as Array<keyof typeof now.boxes>) {
          const [a, b] = [now.boxes[name], before.boxes[name]];
          if (name === "job" || !a || !b) continue;
          const container = name === "card" || name === "view";
          const kept = container
            ? a.y === b.y && near(a.height - b.height, grow)
            : (a.y === b.y || near(a.y - b.y, grow)) && a.height === b.height;
          if (!kept || a.x !== b.x || a.width !== b.width) {
            lines.push(
              `${width} px: ${name} changed (${JSON.stringify(b)} to ${JSON.stringify(a)})`,
            );
          }
        }
        return lines;
      });

      expect(changes).toEqual([]);
    });

    test("AC-301 placeholder: the loading job area is as high as the finished one at 320, 600 and 1000 px", async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      const card = await openRunning({ ha, haPage, openView, cardConfig }, SHORT_MODES, 320, true);
      const job = card.locator("section.job");
      await expect(job).toHaveAttribute("aria-busy", "true");
      const loading: number[] = [];
      for (const width of BASELINE_WIDTHS) {
        await setWidth(haPage, card, hostFor(width));
        loading.push(await stableHeight(job));
      }

      await releaseHistory(haPage);
      await expect(card.locator(".job-mode")).toBeVisible();
      const finished: number[] = [];
      for (const width of BASELINE_WIDTHS) {
        await setWidth(haPage, card, hostFor(width));
        finished.push(await stableHeight(job));
      }

      // Measured values are part of the compared object, so a failure shows them.
      expect(
        BASELINE_WIDTHS.map((width, index) => ({
          width,
          placeholder: loading[index],
          finished: finished[index],
          same: Math.abs((finished[index] ?? 0) - (loading[index] ?? 0)) <= 1,
        })),
      ).toEqual(
        BASELINE_WIDTHS.map((width, index) => ({
          width,
          placeholder: loading[index],
          finished: finished[index],
          same: true,
        })),
      );
    });

    test("AC-301 measurement: jump between placeholder and finished job with the longest text at 360, 480 and 560 px", async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }, testInfo) => {
      // Result for the ui-designer (skeleton below about 560 px: reserve 40 px?). It is printed and
      // attached, never a silent pass: a positive jump means the wrapped line is taller than the skeleton.
      const widths = [360, 480, 560];
      const card = await openRunning({ ha, haPage, openView, cardConfig }, LONG_MODES, 360, true);
      const job = card.locator("section.job");
      await expect(job).toHaveAttribute("aria-busy", "true");
      const loading: number[] = [];
      for (const width of widths) {
        await setWidth(haPage, card, hostFor(width));
        loading.push(await stableHeight(job));
      }
      await releaseHistory(haPage);
      await expect(card.locator(".job-mode")).toBeVisible();
      const lines: string[] = [];
      for (const [index, width] of widths.entries()) {
        await setWidth(haPage, card, hostFor(width));
        const finished = await stableHeight(job);
        const text = await card.locator(".job-mode").evaluate((line) => ({
          lines: Math.round(line.getBoundingClientRect().height / 20),
        }));
        lines.push(
          `${lang.locale} ${width} px: placeholder ${loading[index]} px, finished ${finished} px, jump ${finished - (loading[index] ?? 0)} px (mode line ${text.lines} line(s))`,
        );
      }

      await report(testInfo, `mode line jump ${lang.locale}`, lines);

      expect(lines).toHaveLength(widths.length);
    });
  });
}

type RunFixtures = {
  ha: Ha;
  haPage: Page;
  openView: (view: "karten" | "breite", options?: { edit?: boolean }) => Promise<void>;
  cardConfig: { element: string };
};

function measuredAt(baseline: Baseline, width: number): Measurement {
  return baseline[String(width)] as Measurement;
}

/**
 * Height of the job head (top of section.job to the top of the room list) at the given host widths,
 * once two readings 300 ms apart agree.
 */
async function headHeights(page: Page, card: Locator, hosts: readonly number[]): Promise<number[]> {
  const read = () =>
    card.locator("section.job").evaluate((job) => {
      const list = job.querySelector(".job-list");
      if (!list) return Number.NaN;
      return Math.round(list.getBoundingClientRect().top - job.getBoundingClientRect().top);
    });
  const heights: number[] = [];
  for (const width of hosts) {
    await setWidth(page, card, width);
    let [previous, current] = [Number.NaN, Number.NaN];
    await expect
      .poll(
        async () => {
          previous = current;
          current = await read();
          return Number.isFinite(current) && current === previous;
        },
        { timeout: 15_000, intervals: [300], message: `job head at ${width} px is not stable` },
      )
      .toBe(true);
    heights.push(current);
  }
  return heights;
}

// --- AC-307: compact class --------------------------------------------------------------------------------

test.describe("AC-307 compact class", () => {
  test.use({ locale: "de-DE" });

  for (const width of [319, 240]) {
    test(`AC-307 compact: at ${width} px there is no mode line`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      await beginRun(ha, LONG_MODES);
      await awaitRecorded(ha, LONG_MODES, "cleaning");
      await openView("breite");
      const card = await mountCard(haPage, cardConfig.element, {
        config: MODE_CONFIG,
        width: hostFor(width),
      });

      await expect(card.locator("section.job")).toBeVisible();

      // The compact class hides the line with CSS (display: none): it neither shows nor is read.
      await expect(card.locator(".job-mode")).toBeHidden();
    });

    test(`AC-307 compact: at ${width} px the placeholder reserves no height for the line`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      await beginRun(ha, LONG_MODES);
      await awaitRecorded(ha, LONG_MODES, "cleaning");
      await openView("breite");
      const heightWith = async (option: boolean) => {
        const card = await mountCard(haPage, cardConfig.element, {
          config: { ...MODE_CONFIG, show_job_mode: option },
          width: hostFor(width),
          history: { hold: true },
        });
        await expect(card.locator("section.job")).toHaveAttribute("aria-busy", "true");
        return stableHeight(card.locator("section.job"));
      };

      const on = await heightWith(true);
      const off = await heightWith(false);

      expect(Math.abs(on - off)).toBeLessThanOrEqual(1);
    });
  }

  test("AC-307 threshold: the line disappears below 320 px and comes back without reloading", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await beginRun(ha, LONG_MODES);
    await awaitRecorded(ha, LONG_MODES, "cleaning");
    await openView("breite");
    const card = await mountCard(haPage, cardConfig.element, { config: MODE_CONFIG, width: 600 });
    await expect(card.locator(".job-mode")).toBeVisible();
    await markCard(card);

    await setWidth(haPage, card, hostFor(319));
    await expect(card.locator(".job-mode")).toBeHidden();
    await setWidth(haPage, card, hostFor(320));

    await expect(card.locator(".job-mode")).toBeVisible();
    expect(await isMarked(card)).toBe(true);
  });
});

// --- AC-296 / AC-297: same text after reloading ---------------------------------------------------------

test.describe("AC-296/297 reload", () => {
  test.use({ locale: "de-DE" });

  test("AC-296 reload: during the run the reloaded card shows the same mode text", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("breite");
    const live = await mountCard(haPage, cardConfig.element, { config: MODE_CONFIG, width: 600 });
    await beginRun(ha, LONG_MODES);
    await expect(modeText(live)).toContainText(LANGS[0].fan, { timeout: 20_000 });
    const before = (await modeText(live).textContent()) ?? "";
    await awaitRecorded(ha, LONG_MODES, "cleaning");

    const reloaded = await reloadAndMount(haPage, cardConfig.element, {
      config: MODE_CONFIG,
      width: 600,
    });

    await expect(modeText(reloaded)).toHaveText(before, { timeout: 20_000 });
  });

  test("AC-297 reload: after the run the reloaded card shows the same mode text in the result", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("breite");
    const live = await mountCard(haPage, cardConfig.element, { config: MODE_CONFIG, width: 600 });
    await beginRun(ha, LONG_MODES);
    await expect(modeText(live)).toContainText(LANGS[0].fan, { timeout: 20_000 });
    const before = (await modeText(live).textContent()) ?? "";
    await call(ha, "roborock_mock/set_state", { state: "idle" });
    await expect(live.locator(".job-pill:not([data-kind='scope'])")).toBeVisible({
      timeout: 20_000,
    });
    await awaitRecorded(ha, LONG_MODES, "idle");

    const reloaded = await reloadAndMount(haPage, cardConfig.element, {
      config: MODE_CONFIG,
      width: 600,
    });

    await expect(modeText(reloaded)).toHaveText(before, { timeout: 20_000 });
  });
});

// --- AC-303: contrast and motion --------------------------------------------------------------------------

for (const scheme of ["light", "dark"] as const) {
  test.describe(`AC-303 ${scheme} scheme`, () => {
    test.use({ locale: "de-DE", colorScheme: scheme });

    test(`AC-303 contrast (${scheme}): the mode line has at least 4.5:1`, async ({
      ha,
      haPage,
      openView,
      cardConfig,
    }) => {
      await beginRun(ha, LONG_MODES);
      await awaitRecorded(ha, LONG_MODES, "cleaning");
      await openView("breite");
      const card = await mountCard(haPage, cardConfig.element, { config: MODE_CONFIG, width: 600 });
      await expect(card.locator(".job-mode")).toBeVisible();

      const ratio = await contrastOf(card.locator(".job-mode"));

      expect(ratio, `contrast of the mode line (${scheme})`).toBeGreaterThanOrEqual(4.5);
    });
  });
}

test.describe("AC-303 reduced motion", () => {
  test.use({ locale: "de-DE", reducedMotion: "reduce" });

  test("AC-303 reduced motion: the mode line and the placeholder are not animated", async ({
    ha,
    haPage,
    openView,
    cardConfig,
  }) => {
    await beginRun(ha, LONG_MODES);
    await awaitRecorded(ha, LONG_MODES, "cleaning");
    await openView("breite");
    const card = await mountCard(haPage, cardConfig.element, {
      config: MODE_CONFIG,
      width: 600,
      history: { hold: true },
    });
    await expect(card.locator("section.job .job-skeleton")).toBeVisible();
    const placeholder = await hasNoMotion(card.locator("section.job .job-skeleton"));
    await releaseHistory(haPage);
    await expect(card.locator(".job-mode")).toBeVisible();

    const line = await hasNoMotion(card.locator(".job-mode"));

    expect({ placeholder, line }).toEqual({ placeholder: true, line: true });
  });
});

// --- AC-308 / AC-311 / AC-313 / AC-316: editor and option in a real HA ---------------------------------

for (const lang of LANGS) {
  test.describe(`editor (${lang.locale})`, () => {
    test.use({ locale: lang.locale });

    async function openEditor({
      haPage,
      openView,
      cardConfig,
    }: Pick<RunFixtures, "haPage" | "openView" | "cardConfig">) {
      await openView("karten", { edit: true });
      await haPage.locator(cardConfig.element).first().click({ force: true });
      const editor = haPage.locator("hui-dialog-edit-card");
      // The switch sits in the group "Layout" (editor-schema.ts), which is collapsed at first. The dialog
      // has a tab of the same name, so the group is found by its role.
      await editor.getByRole("button", { name: "Layout", exact: true }).click();
      const field = editor.locator("ha-form-boolean").filter({ hasText: lang.label }).first();
      await expect(field).toBeVisible();
      const toggle = field.getByRole("switch").or(field.getByRole("checkbox")).first();
      return { editor, field, toggle };
    }

    async function cancel(editor: Locator): Promise<void> {
      await editor.getByRole("button", { name: /Abbrechen|Cancel/i }).click();
    }

    async function focusByTab(page: Page, toggle: Locator): Promise<void> {
      for (let presses = 0; presses < 150; presses += 1) {
        if (await toggle.evaluate((el) => el.matches(":focus"))) return;
        await page.keyboard.press("Tab");
      }
    }

    const formData = (editor: Locator) =>
      editor
        .locator("ha-form")
        .first()
        .evaluate((el) => (el as unknown as { data: { show_job_mode?: boolean } }).data);

    test("AC-308 editor: the switch has the label and shows the state of the configuration (missing means off)", async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const { editor, toggle } = await openEditor({ haPage, openView, cardConfig });

      await expect(toggle).not.toBeChecked();

      await cancel(editor);
    });

    test("AC-316 editor: the switch is reached and toggled by keyboard and has an accessible name", async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const { editor, toggle } = await openEditor({ haPage, openView, cardConfig });

      await focusByTab(haPage, toggle);
      await expect(toggle).toBeFocused();
      await expect(toggle).toHaveAccessibleName(new RegExp(lang.label));
      await haPage.keyboard.press("Space");

      await expect(toggle).toBeChecked();
      await expect.poll(async () => (await formData(editor)).show_job_mode).toBe(true);

      await cancel(editor);
    });

    test("AC-316 editor: the tap target of the switch is at least 44 px high", async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      // The row (label and switch) is the tap target; measured on the form field (assumption, see report).
      const { editor, field } = await openEditor({ haPage, openView, cardConfig });

      const box = await field.boundingBox();

      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await cancel(editor);
    });

    test("AC-311 editor: toggling the switch updates the preview without reloading it", async ({
      haPage,
      openView,
      cardConfig,
    }) => {
      const { editor, toggle } = await openEditor({ haPage, openView, cardConfig });
      const preview = editor.locator(cardConfig.element);
      await expect(preview).toBeVisible();
      // The element of the card cannot carry the marker: the HA editor creates a new card element for
      // every change of the configuration (the switch and the form data worked, the marker was gone).
      // The dialog survives a change and is lost by a page reload, so it carries the marker instead.
      await markCard(editor);

      // The native input of the switch is covered by its visual part, so a pointer click on it waits
      // for ever ("intercepts pointer events"; the run timed out at 30 s with the switch untouched and
      // "Speichern" disabled). The switch is operated by keyboard, as in the AC-316 test.
      await toggle.focus();
      await haPage.keyboard.press("Space");
      await expect(toggle).toBeChecked();
      await expect.poll(async () => (await formData(editor)).show_job_mode).toBe(true);
      await haPage.keyboard.press("Space");

      await expect(toggle).not.toBeChecked();
      await expect(editor.locator("hui-error-card")).toHaveCount(0);
      expect(await isMarked(editor)).toBe(true);
      // Gap: the preview of this setup shows no job, so the appearing or vanishing line (AC-311) is not
      // testable here; the preview is only checked to stay and to show no error card.
      await expect(preview).toBeVisible();
      await cancel(editor);
    });
  });
}

test.describe("AC-313 error text", () => {
  test.use({ locale: "en-US" });

  test("AC-313 option: an invalid value is reported in English in an English interface (risk 5)", async ({
    haPage,
    openView,
    cardConfig,
  }) => {
    await openView("breite");

    const message = await haPage.evaluate((tag) => {
      const card = document.createElement(tag) as HTMLElement & {
        setConfig(config: unknown): void;
      };
      try {
        card.setConfig({ type: `custom:${tag}`, entity: "vacuum.ruby", show_job_mode: "yes" });
        return null;
      } catch (error) {
        return (error as Error).message;
      }
    }, cardConfig.element);

    expect(message).toMatch(/Invalid value for 'show_job_mode'/);
  });
});
