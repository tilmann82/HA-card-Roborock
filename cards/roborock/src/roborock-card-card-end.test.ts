import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, describeCall } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { hassForRunCard, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, LIVE_RUNNING, type Live, T } from "./run-fixtures";
import { byRole, deepText, mountCard, settle } from "./test-dom";
import type { Hass } from "./types";

/*
 * Card after increment 21d (ADR 0010 AF-6, AF-8; AC-327 local, AC-342, AC-344 end time): after a
 * successful `stop` or `return_home` call of the control bar the card calls `runController.endFromCard()`,
 * so the run ends with the next `docked` without the resume window; `pause`, a failed call and the
 * other copies do not. The end time line uses `ended_at` of the run view (home end) before the sensor
 * `last_clean_end`. Scenario: run start T = 2027-01-15 08:00:00 UTC, all rooms reported by T + 200,
 * `returning` T + 300, `docked` T + 330 (08:05:30).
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

function withEnd<H extends Hass>(hass: H, state: string | null): H {
  const states = { ...hass.states };
  const entities = { ...hass.entities };
  if (state !== null) {
    entities[END_ID] = {
      entity_id: END_ID,
      platform: "roborock",
      device_id: hass.entities?.["vacuum.robert"]?.device_id ?? "dev_robert",
      translation_key: "last_clean_end",
    };
    states[END_ID] = {
      entity_id: END_ID,
      state,
      attributes: { device_class: "timestamp" },
      last_changed: "2027-01-15T08:03:00+00:00",
      last_updated: "2027-01-15T08:03:00+00:00",
    };
  }
  return {
    ...hass,
    states,
    entities,
    language: "de",
    locale: { language: "de", time_format: "24", time_zone: "server" },
    config: { time_zone: "UTC" },
  };
}

async function mountRun(endState: string | null = null, live: Live = LIVE_RUNNING) {
  setNow(T + 210);
  const hass = withEnd(hassForRunCard(live, HISTORY_RUNNING) as ControlsHass, endState);
  const mounted = await mountCard(hass, CONFIG);
  await flush(mounted.card);
  return { ...mounted, hass };
}

async function pushLive(ctx: Ctx, live: Live, at: number): Promise<void> {
  setNow(at + 1);
  ctx.hass = withRunLive(ctx.hass, live);
  await ctx.update(ctx.hass);
  await flush(ctx.card);
}

const button = (root: ParentNode, name: RegExp): HTMLElement | undefined =>
  byRole(root, "button").find((b) =>
    name.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""),
  ) as HTMLElement | undefined;

async function press(ctx: Ctx, name: RegExp): Promise<void> {
  button(ctx.root, name)?.click();
  await flush(ctx.card);
}

const STOP = /^stop/i;
const TO_DOCK = /dock/i;
const PAUSE = /^pause/i;

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const regionText = (root: ParentNode): string =>
  deepText(region(root) ?? document.createElement("i"));

/** The robot drives home and docks; the result is compared right at the dock, no time for the window. */
async function driveHome(ctx: Ctx): Promise<void> {
  await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
  await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
}

describe("stop and to dock from the card end the run at once (AC-327)", () => {
  it("AC-327: the stop service is called for the vacuum (precondition of the end)", async () => {
    const ctx = await mountRun();

    await press(ctx, STOP);

    const call = describeCall(ctx.hass.callService.mock.calls.at(-1) ?? []);
    expect([call.domain, call.service]).toEqual(["vacuum", "stop"]);
  });

  it("AC-327: after Stop the result is shown at the dock at once, without the resume window", async () => {
    const ctx = await mountRun();
    await press(ctx, STOP);

    await driveHome(ctx);

    expect(regionText(ctx.root)).toContain("Abgeschlossen");
  });

  it("AC-327: after Zum Dock the result is shown at the dock at once, without the resume window", async () => {
    const ctx = await mountRun();
    await press(ctx, TO_DOCK);

    await driveHome(ctx);

    expect(regionText(ctx.root)).toContain("Abgeschlossen");
  });

  it("AC-327: without a press of the card the dock starts the resume window (no result yet)", async () => {
    const ctx = await mountRun();

    await driveHome(ctx);

    expect(regionText(ctx.root)).not.toContain("Abgeschlossen");
  });

  it("AC-327: Pause does not end the run", async () => {
    const ctx = await mountRun();
    await press(ctx, PAUSE);

    await driveHome(ctx);

    expect(regionText(ctx.root)).not.toContain("Abgeschlossen");
  });

  it("AC-327: a failed stop call does not end the run", async () => {
    const ctx = await mountRun();
    ctx.hass.callService.mockImplementation(() => Promise.reject(new Error("offline")));
    await press(ctx, STOP);

    await driveHome(ctx);

    expect(regionText(ctx.root)).not.toContain("Abgeschlossen");
  });

  it("AC-327: the end is reported only after the call returned (a pending call does not end it)", async () => {
    const ctx = await mountRun();
    ctx.hass.callService.mockImplementation(() => new Promise(() => undefined));
    await press(ctx, STOP);

    await driveHome(ctx);

    expect(regionText(ctx.root)).not.toContain("Abgeschlossen");
  });
});

describe("end time of a home end comes from the run (AC-342, AC-344)", () => {
  const SENSOR_EARLIER = "2027-01-15T08:03:00+00:00";

  async function homeEnd(ctx: Ctx): Promise<void> {
    await pushLive(
      ctx,
      { vacuum: ["returning", T + 300], status: ["returning_home", T + 300] },
      T + 300,
    );
    await pushLive(
      ctx,
      { vacuum: ["docked", T + 330], status: ["washing_the_mop", T + 330] },
      T + 330,
    );
  }

  it("AC-342: the result after the drive home with returning_home is shown at once", async () => {
    const ctx = await mountRun();

    await homeEnd(ctx);

    expect(regionText(ctx.root)).toContain("Abgeschlossen");
  });

  it("AC-342: the end time line shows the time of docked, not the value of the sensor last_clean_end", async () => {
    const ctx = await mountRun(SENSOR_EARLIER);

    await homeEnd(ctx);

    expect(regionText(ctx.root)).toContain("Beendet am 15.01. um 08:05");
  });

  it("AC-342: the end time line of a home end needs no sensor last_clean_end", async () => {
    const ctx = await mountRun(null);

    await homeEnd(ctx);

    expect(regionText(ctx.root)).toContain("Beendet am 15.01. um 08:05");
  });

  it("AC-323: a window end (no home end) still takes the sensor value", async () => {
    const ctx = await mountRun(SENSOR_EARLIER);
    await driveHome(ctx);

    await vi.advanceTimersByTimeAsync(370_000);
    await flush(ctx.card);

    expect(regionText(ctx.root)).toContain("Beendet am 15.01. um 08:03");
  });
});
