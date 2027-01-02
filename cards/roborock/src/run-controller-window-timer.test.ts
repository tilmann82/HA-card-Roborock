import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./run-fixtures";
import {
  BASE_PLAN,
  begin,
  FINISHED,
  liveView,
  openReplay,
  passTo,
  play,
  type Step,
} from "./run-stream-fixtures";

/*
 * RunController after increment 21d (review 21b/21c, open point; AC-335): the live timer does not send
 * `clock` exactly at the end of the resume window (D + 360), but a few seconds later. A `cleaning` dated
 * D + 359 that reaches the browser a little after D + 360 (delivery delay) is a resume in the replay (the
 * reducer accepts `cleaning` up to D + 360); live must show the same run, not a run that was ended by
 * the timer in between. Bounds of the test: a tolerance of more than 2 s and at most 10 s (AC-335: the
 * end becomes visible "a few seconds after D + 360 s at the latest").
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const D = T + 330;
const SUSPENDED: Step[] = [
  { at: T, vacuum: "cleaning", status: "segment_cleaning" },
  { at: T + 100, room: "Kitchen" },
  { at: T + 150, room: "Hallway" },
  { at: T + 200, room: "Dining room" },
  { at: T + 300, vacuum: "returning", status: "returning" },
  { at: D, vacuum: "docked", status: "charging" },
];
const LATE_RESUME: Step = { at: D + 359, vacuum: "cleaning", status: "segment_cleaning" };

describe("live timer with tolerance after the resume window (AC-335)", () => {
  it("AC-335: a cleaning dated D + 359 that arrives 3 s after the window end is a resume, not a new run", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, SUSPENDED);
    await passTo(D + 362);

    await play(s, [{ ...LATE_RESUME }]);

    expect([s.controller.view.phase, s.controller.view.started_at]).toEqual(["running", T]);
  });

  it("AC-335: that late cleaning gives live and replay the same view", async () => {
    const steps = [...SUSPENDED, LATE_RESUME];
    const s = await begin(BASE_PLAN);
    await play(s, SUSPENDED);
    await passTo(D + 362);
    await play(s, [LATE_RESUME]);

    const replay = await openReplay({ base: BASE_PLAN, steps, now: D + 363 });

    expect(s.controller.view).toEqual(replay.controller.view);
  });

  it("AC-335: a cleaning dated D + 361 is a new run live and in the replay alike", async () => {
    const late: Step = { at: D + 361, vacuum: "cleaning", status: "segment_cleaning" };
    const s = await begin(BASE_PLAN);
    await play(s, SUSPENDED);
    await play(s, [late]);

    const replay = await openReplay({ base: BASE_PLAN, steps: [...SUSPENDED, late], now: D + 362 });

    expect([s.controller.view.started_at, replay.controller.view.started_at]).toEqual([
      D + 361,
      D + 361,
    ]);
  });
});

describe("the result appears a few seconds after the window end, without an update (AC-335)", () => {
  it("AC-335: the run is still suspended 5 s before the window ends", async () => {
    const s = await liveView(BASE_PLAN, SUSPENDED, D + 355);

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-335: the run is still suspended 1 s after D + 360 (timer tolerance)", async () => {
    const s = await liveView(BASE_PLAN, SUSPENDED, D + 361);

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-335: the run is still suspended 2 s after D + 360 (timer tolerance)", async () => {
    const s = await liveView(BASE_PLAN, SUSPENDED, D + 362);

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-335: the result is there 10 s after D + 360 at the latest", async () => {
    const s = await liveView(BASE_PLAN, SUSPENDED, D + 370);

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-335: exactly one timer waits for the late end", async () => {
    await liveView(BASE_PLAN, SUSPENDED, D + 100);

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-335: a reload during the suspension ends the run a few seconds after D + 360 as well", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: SUSPENDED, now: D + 100 });

    await passTo(D + 370);

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-335: a reload during the suspension still shows the suspension 2 s after D + 360", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: SUSPENDED, now: D + 100 });

    await passTo(D + 362);

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-335: a reload after the tolerance (D + 366) shows the result at once, without waiting for a timer", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: SUSPENDED, now: D + 366 });

    expect(s.controller.view.phase).toBe("completed");
  });
});
