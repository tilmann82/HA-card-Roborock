import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { hassForRunCard, withRunLive } from "./run-card-fixtures";
import { HISTORY_RUNNING, IDS, LIVE_RUNNING, type Live, T } from "./run-fixtures";
import { byRole, mountCard, queryAllDeep, settle } from "./test-dom";
import { statusViewStyles } from "./ui/styles";

/*
 * Review 21e: the card reserves the line of the dock note in the job area (`reserveNote()`, AC-243,
 * AC-269): an empty `.job-note` without `data-note` while the run is running and the status sensor is
 * known, and in the result only while the vacuum is still `docked`. Scenario: run start T, all rooms
 * reported by T + 200, `returning` + `returning_home` T + 300, `docked` T + 330.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

const CONFIG = { job_helper: JOB_ID };

type CardRef = Parameters<typeof settle>[0];
type Ctx = Awaited<ReturnType<typeof mountRun>>;

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** Copy of hass without the status sensor (entity and state). */
function withoutStatusSensor<H extends ControlsHass>(hass: H): H {
  const states = { ...hass.states };
  const entities = { ...hass.entities };
  delete states[IDS.status];
  delete entities[IDS.status];
  return { ...hass, states, entities };
}

async function mountRun(live: Live = LIVE_RUNNING, strip = false) {
  setNow(T + 210);
  let hass = hassForRunCard(live, HISTORY_RUNNING) as ControlsHass;
  if (strip) hass = withoutStatusSensor(hass);
  const mounted = await mountCard(hass, CONFIG);
  await flush(mounted.card);
  return { ...mounted, hass };
}

/** A run without a room plan (no job helper): its result has the phase `ended`. */
async function mountPlanless(strip = false) {
  setNow(T + 210);
  const { helper: _helper, ...live } = LIVE_RUNNING;
  let hass = hassForRunCard(live, HISTORY_RUNNING, { job: null }) as ControlsHass;
  if (strip) hass = withoutStatusSensor(hass);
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

const notes = (ctx: Ctx): Element[] => queryAllDeep(ctx.root, ".job-note");

/** Home end (returning_home, then docked), later `charging`: the result at the dock without a note. */
async function endAtDock(ctx: Ctx): Promise<void> {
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
  await pushLive(ctx, { status: ["charging", T + 360] }, T + 360);
}

/** Without a status sensor the run ends over the stop button of the card and the dock. */
async function endWithStop(ctx: Ctx): Promise<void> {
  const stop = byRole(ctx.root, "button").find((b) =>
    /^stop/i.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""),
  ) as HTMLElement | undefined;
  stop?.click();
  await flush(ctx.card);
  await pushLive(ctx, { vacuum: ["returning", T + 300] }, T + 300);
  await pushLive(ctx, { vacuum: ["docked", T + 330] }, T + 330);
}

describe("reserved note line while running (AC-243, AC-269)", () => {
  it("AC-243: running with a known status sensor reserves an empty note line", async () => {
    const ctx = await mountRun();

    const found = notes(ctx);

    expect(found.map((n) => n.hasAttribute("data-note"))).toEqual([false]);
  });

  it("AC-243: the reserved line has no text", async () => {
    const ctx = await mountRun();

    expect(notes(ctx)[0]?.textContent?.trim()).toBe("");
  });

  it("AC-243: running without a status sensor reserves no line", async () => {
    const ctx = await mountRun(LIVE_RUNNING, true);

    expect(notes(ctx)).toHaveLength(0);
  });

  it("AC-243: a status sensor that is unavailable reserves no line", async () => {
    const ctx = await mountRun({ ...LIVE_RUNNING, status: ["unavailable", T + 1] });

    expect(notes(ctx)).toHaveLength(0);
  });

  it("AC-243: a status sensor that is unknown reserves no line", async () => {
    const ctx = await mountRun({ ...LIVE_RUNNING, status: ["unknown", T + 1] });

    expect(notes(ctx)).toHaveLength(0);
  });
});

describe("reserved note line in the result (phase ended, AC-243, AC-269)", () => {
  it("AC-269: the result at a docked vacuum reserves an empty note line", async () => {
    const ctx = await mountPlanless();

    await endAtDock(ctx);

    expect(notes(ctx).map((n) => n.hasAttribute("data-note"))).toEqual([false]);
  });

  it("AC-269: the result without a status sensor reserves no line", async () => {
    const ctx = await mountPlanless(true);

    await endWithStop(ctx);

    expect(notes(ctx)).toHaveLength(0);
  });

  it("AC-269: the result while the vacuum is not docked reserves no line", async () => {
    const ctx = await mountPlanless();
    await endAtDock(ctx);

    await pushLive(ctx, { vacuum: ["idle", T + 400] }, T + 400);

    expect(notes(ctx)).toHaveLength(0);
  });

  it("AC-343: the result with work at the dock shows the note, not an empty line", async () => {
    const ctx = await mountPlanless();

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

    expect(notes(ctx).map((n) => n.getAttribute("data-note"))).toEqual(["washing_the_mop"]);
  });
});

describe("reserved note line in a standing result (AC-344, AC-345)", () => {
  it("AC-344: a standing result while the next run has no plan shows no note and reserves no line", async () => {
    const ctx = await mountPlanless();
    await endAtDock(ctx);

    await pushLive(ctx, { vacuum: ["cleaning", T + 500], status: ["cleaning", T + 500] }, T + 500);

    expect(notes(ctx)).toHaveLength(0);
  });
});

describe("result with a room plan (phase completed, AC-343)", () => {
  it("AC-343: the result of a run with a plan shows the note of the work at the dock", async () => {
    const ctx = await mountRun();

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

    expect(notes(ctx).map((n) => n.getAttribute("data-note"))).toEqual(["washing_the_mop"]);
  });
});

describe("no reserved note line while paused (AC-243)", () => {
  it("AC-243: a paused run reserves no line", async () => {
    const ctx = await mountRun();

    await pushLive(ctx, { vacuum: ["paused", T + 220], status: ["paused", T + 220] }, T + 220);

    expect(notes(ctx)).toHaveLength(0);
  });
});

describe("forced colors (AC-243)", () => {
  it("AC-243: .job-note is set to CanvasText in forced-colors mode", () => {
    const css = String(statusViewStyles.cssText ?? statusViewStyles);
    const start = css.search(/@media\s*\(forced-colors:\s*active\)/);
    const scope = start === -1 ? "" : css.slice(start);

    expect(scope).toMatch(/\.job-note\s*\{[^}]*color:\s*CanvasText/);
  });
});
