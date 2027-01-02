import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { hassForRunCard, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, type History, LIVE_RUNNING, type Live, T, W } from "./run-fixtures";
import { byRole, deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";
import type { Hass } from "./types";

/*
 * End time line after increment 14m (AC-158 to AC-162; formatting itself is tested in
 * core/end-time.test.ts): the card reads the role `last_clean_end` (here via
 * `entities.last_clean_end`), validates it with `endTimeOf(state, view.started_at)` and shows the
 * line "Beendet am 15.01. um 08:05" (en "Ended on 01/15 at 08:05") inside the job area next to the
 * result, only in the result phases (completed, aborted, ended). The line is plain text (no button,
 * no link), not aria-hidden. Language, 24 h clock and time zone come from hass.locale and
 * hass.config.time_zone. Scenario: run start T = 2027-01-15 08:00:00 UTC, return at T + 300,
 * docked at T + 330; sensor value 08:05 (valid), 07:00 (before the run start, AC-159).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

const END_ID = "sensor.robert_last_clean_end";
const VALID = "2027-01-15T08:05:00+00:00";
const BEFORE_START = "2027-01-15T07:00:00+00:00";
const CONFIG = { job_helper: JOB_ID, entities: { last_clean_end: END_ID } };

type CardRef = Parameters<typeof settle>[0];
type Ctx = Awaited<ReturnType<typeof mountRun>>;

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** hass with the end sensor (`null` = entity missing) and the user profile of a German 24 h user in UTC. */
function withEnd<H extends Hass>(
  hass: H,
  state: string | null,
  language = "de",
  registered = true,
): H {
  const states = { ...hass.states };
  // Like HA: the sensor of the robot's device is listed in the entity registry (AC-156, AC-18).
  const entities = { ...hass.entities };
  if (registered && state !== null)
    entities[END_ID] = {
      entity_id: END_ID,
      platform: "roborock",
      device_id: hass.entities?.["vacuum.robert"]?.device_id ?? "dev_robert",
      translation_key: "last_clean_end",
    };
  if (state === null) delete states[END_ID];
  else
    states[END_ID] = {
      entity_id: END_ID,
      state,
      attributes: { device_class: "timestamp" },
      last_changed: "2027-01-15T08:05:00+00:00",
      last_updated: "2027-01-15T08:05:00+00:00",
    };
  return {
    ...hass,
    states,
    entities,
    language,
    locale: { language, time_format: "24", time_zone: "server" },
    config: { time_zone: "UTC" },
  };
}

interface RunOptions {
  endState?: string | null;
  live?: Live;
  history?: History;
  now?: number;
  config?: Record<string, unknown>;
  language?: string;
  /** false: the sensor has a state but no entity registry entry. Default true. */
  registered?: boolean;
}

async function mountRun(options: RunOptions = {}) {
  const { live = LIVE_RUNNING, history = HISTORY_RUNNING, now = T + 210 } = options;
  setNow(now);
  const base = hassForRunCard(live, history);
  const hass = withEnd(
    base as ControlsHass,
    options.endState ?? null,
    options.language,
    options.registered ?? true,
  );
  const mounted = await mountCard(hass, options.config ?? CONFIG);
  await flush(mounted.card);
  return { ...mounted, hass };
}

async function pushLive(ctx: Ctx, live: Live, at: number): Promise<void> {
  setNow(at + 1);
  ctx.hass = withRunLive(ctx.hass, live);
  await ctx.update(ctx.hass);
  await flush(ctx.card);
}

async function pushEnd(ctx: Ctx, state: string | null, at: number): Promise<void> {
  setNow(at + 1);
  ctx.hass = withEnd(ctx.hass, state);
  await ctx.update(ctx.hass);
  await flush(ctx.card);
}

/**
 * The resume window (360 s after `docked`, ADR 0010) expires: the live timer fires 5 s after the window
 * end (AC-335), so the result appears at T + 695. The test clock stands at T + 331 (one second after
 * `docked`); 366 s more is T + 697.
 */
async function expireWindow(ctx: Ctx): Promise<void> {
  await vi.advanceTimersByTimeAsync(366_000);
  await flush(ctx.card);
}

/** Run with plan that docked regularly at T + 330 and is completed once the resume window expired. */
async function mountCompleted(options: RunOptions = {}) {
  const ctx = await mountRun(options);
  await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
  await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
  await expireWindow(ctx);
  return ctx;
}

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const regionText = (root: ParentNode): string =>
  deepText(region(root) ?? document.createElement("i"));
const endLine = (root: ParentNode): Element | undefined => {
  const area = region(root);
  const lines = area ? queryAllDeep(area, "p, span, div, li") : [];
  return lines
    .filter((el) => /Beendet am|Ended on/.test(deepText(el)))
    .sort((a, b) => deepText(a).length - deepText(b).length)[0];
};

describe("end time line: shown with the result (AC-158)", () => {
  it("AC-158: shows 'Beendet am 15.01. um 08:05' after a completed run", async () => {
    const { root } = await mountCompleted({ endState: VALID });

    expect(regionText(root)).toContain("Beendet am 15.01. um 08:05");
  });

  it("AC-158: shows the end time after an aborted run", async () => {
    const ctx = await mountRun({ endState: VALID });
    await pushLive(ctx, { vacuum: ["idle", T + 330] }, T + 330);

    expect(regionText(ctx.root)).toContain("Beendet am 15.01. um 08:05");
  });

  it("AC-158: shows the end time after a regular end without plan", async () => {
    const ctx = await mountRun({ endState: VALID, live: { ...LIVE_RUNNING, helper: ["", T - 2] } });
    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
    await expireWindow(ctx);

    expect(regionText(ctx.root)).toContain("Beendet am 15.01. um 08:05");
  });

  it("AC-158: follows the language of the user profile ('Ended on')", async () => {
    const { root } = await mountCompleted({ endState: VALID, language: "en" });

    expect(regionText(root)).toMatch(/Ended on .*08:05/);
  });

  it("AC-158: the line is plain text, not aria-hidden and no interactive element", async () => {
    const { root } = await mountCompleted({ endState: VALID });
    const line = endLine(root);

    expect([
      line === undefined,
      line?.closest("[aria-hidden='true']") === null,
      line?.closest("button, a, [role='button']") === null,
    ]).toEqual([false, true, true]);
  });

  it("AC-158: the result pill and the end time stay visible when a state change follows (AC-154)", async () => {
    const ctx = await mountCompleted({ endState: VALID });

    await pushLive(ctx, { status: ["idle", T + 800] }, T + 800);

    expect(regionText(ctx.root)).toMatch(/Abgeschlossen.*Beendet am 15\.01\. um 08:05/);
  });
});

describe("end time line: not before the window ends (AC-161, AC-335)", () => {
  it("AC-161: shows no end time and no result 1 s before the resume window ends", async () => {
    const ctx = await mountRun({ endState: VALID });
    await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
    await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);

    await vi.advanceTimersByTimeAsync(358_000); // the clock stands at T + 689
    await flush(ctx.card);

    expect([
      regionText(ctx.root).includes("Beendet am"),
      regionText(ctx.root).includes("Abgeschlossen"),
    ]).toEqual([false, false]);
  });
});

describe("end time line: role resolution (AC-156)", () => {
  it("AC-156: detects the sensor of the robot's device without any configuration", async () => {
    const { root } = await mountCompleted({ endState: VALID, config: { job_helper: JOB_ID } });

    expect(regionText(root)).toContain("Beendet am 15.01. um 08:05");
  });

  it("AC-156: an override without entity registry entry shows no end time and no error", async () => {
    const { root } = await mountCompleted({ endState: VALID, registered: false });

    expect([regionText(root).includes("Beendet am"), filledAlerts(root)]).toEqual([false, []]);
  });

  it("AC-156: an override without registry entry keeps the result visible", async () => {
    const { root } = await mountCompleted({ endState: VALID, registered: false });

    expect(regionText(root)).toContain("Abgeschlossen");
  });
});

describe("end time line: plausibility (AC-159)", () => {
  it("AC-159: shows no end time when the sensor still holds the value of an earlier run", async () => {
    const { root } = await mountCompleted({ endState: BEFORE_START });

    expect(regionText(root)).not.toMatch(/Beendet am/);
  });

  it("AC-159: shows the end time as soon as the sensor reports a value after the run start", async () => {
    const ctx = await mountCompleted({ endState: BEFORE_START });

    await pushEnd(ctx, VALID, T + 800);

    expect(regionText(ctx.root)).toContain("Beendet am 15.01. um 08:05");
  });
});

describe("end time line: silent without a valid value (AC-160)", () => {
  const invalid: Array<[string, string | null, Record<string, unknown> | undefined]> = [
    ["state unavailable", "unavailable", undefined],
    ["state unknown", "unknown", undefined],
    ["a value without time zone", "2027-01-15T08:05:00", undefined],
    ["an empty text", "", undefined],
    ["arbitrary text", "gestern abend", undefined],
    ["a missing entity", null, undefined],
  ];

  for (const [name, state, config] of invalid) {
    it(`AC-160: shows no end time and no placeholder for ${name}`, async () => {
      const { root } = await mountCompleted({ endState: state, config });

      expect(regionText(root)).not.toMatch(/Beendet am|unavailable|unknown|Invalid|NaN|–/);
    });

    it(`AC-160: keeps the result and shows no error for ${name}`, async () => {
      const { root } = await mountCompleted({ endState: state, config });

      expect([regionText(root).includes("Abgeschlossen"), filledAlerts(root)]).toEqual([true, []]);
    });
  }
});

describe("end time line: not while a run is active (AC-161)", () => {
  it("AC-161: shows no end time during a run, even with a sensor value", async () => {
    const { root } = await mountRun({ endState: VALID });

    expect(regionText(root)).not.toMatch(/Beendet am/);
  });

  it("AC-161: shows no end time while the run is paused", async () => {
    const ctx = await mountRun({ endState: VALID });

    await pushLive(ctx, { vacuum: ["paused", T + 230] }, T + 230);

    expect(regionText(ctx.root)).not.toMatch(/Beendet am/);
  });

  it("AC-161: shows no end time in the waiting state", async () => {
    const { root } = await mountRun({
      endState: VALID,
      live: { ...LIVE_RUNNING, room: ["Kitchen", W] },
      history: { ...HISTORY_RUNNING, room: [["Kitchen", W]] },
      now: T + 10,
    });

    expect(regionText(root)).not.toMatch(/Beendet am/);
  });

  it("AC-161: the end time of the old result disappears when the next run begins", async () => {
    const ctx = await mountCompleted({ endState: VALID });

    await pushLive(ctx, { vacuum: ["cleaning", T + 1000], room: ["Kitchen", T + 1000] }, T + 1000);

    expect(regionText(ctx.root)).not.toMatch(/Beendet am/);
  });
});
