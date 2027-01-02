import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAPS, T } from "./run-fixtures";
import {
  BASE_PLAN,
  begin,
  FINISHED,
  flush,
  liveView,
  openReplay,
  passTo,
  play,
  type Step,
} from "./run-stream-fixtures";

/*
 * RunController after increment 21d (ADR 0010 AF-6 option A; AC-327, local part): `endFromCard()` is
 * called by the card after a successful stop or "to dock" call. The controller feeds the reducer event
 * `card_end` and keeps it in memory (`ownEnd`) like `ownLaunch`: it is fed again after a replay. Other
 * copies and a reload do not know it (A-5). Scenario: run with plan Kitchen, Hallway, Dining room,
 * `cleaning` at T, all rooms reported by T + 200, `returning` T + 300, `docked` T + 330 (D).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const D = T + 330;
const RUNNING: Step[] = [
  { at: T, vacuum: "cleaning", status: "segment_cleaning" },
  { at: T + 100, room: "Kitchen" },
  { at: T + 150, room: "Hallway" },
  { at: T + 200, room: "Dining room" },
];
const RETURN: Step[] = [{ at: T + 300, vacuum: "returning", status: "returning" }];
const DOCK: Step[] = [{ at: D, vacuum: "docked", status: "charging" }];

describe("endFromCard: end during a run (AC-327)", () => {
  it("AC-327: after stop from the card the next docked after returning ends the run at once, without window", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, RUNNING);
    s.controller.endFromCard();
    await play(s, [...RETURN, ...DOCK]);

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-327: the rating stays: cleaning straight to docked is an abort", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, RUNNING);
    s.controller.endFromCard();
    await play(s, [{ at: T + 260, vacuum: "docked", status: "charging" }]);

    expect(s.controller.view.phase).toBe("aborted");
  });

  it("AC-327: the end leaves no timer behind", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, RUNNING);
    s.controller.endFromCard();
    await play(s, [...RETURN, ...DOCK]);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-327: a call before the run is over changes nothing in the running view", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, RUNNING);
    const before = s.controller.view;

    s.controller.endFromCard();

    expect(s.controller.view).toEqual(before);
  });
});

describe("endFromCard: end during a suspension (AC-327)", () => {
  it("AC-327: the end during the suspension is immediate, the resume window is dropped", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, [...RUNNING, ...RETURN, ...DOCK]);
    await passTo(D + 100);

    s.controller.endFromCard();

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-327: the end during the suspension cancels the window timer", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, [...RUNNING, ...RETURN, ...DOCK]);
    await passTo(D + 100);

    s.controller.endFromCard();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-327: the host is asked to update when the end is made", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, [...RUNNING, ...RETURN, ...DOCK]);
    await passTo(D + 100);
    const before = s.host.requestUpdate.mock.calls.length;

    s.controller.endFromCard();

    expect(s.host.requestUpdate.mock.calls.length).toBeGreaterThan(before);
  });

  it("AC-327: a later cleaning after the end begins a new run, not a resume", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, [...RUNNING, ...RETURN, ...DOCK]);
    await passTo(D + 100);
    s.controller.endFromCard();

    await play(s, [{ at: D + 200, vacuum: "cleaning", status: "segment_cleaning" }]);

    expect([s.controller.view.phase, s.controller.view.started_at]).toEqual(["running", D + 200]);
  });
});

describe("endFromCard: no active run (AC-327)", () => {
  it("AC-327: without an active run the call has no effect on the view", async () => {
    const s = await begin(BASE_PLAN);

    s.controller.endFromCard();

    expect(s.controller.view.phase).toBe("none");
  });

  it("AC-327: a call without an active run does not end the next run early", async () => {
    const s = await begin(BASE_PLAN);
    s.controller.endFromCard();

    await play(s, [...RUNNING, ...RETURN, ...DOCK]);

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-327: a call after the run is over does not end the next run early", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, [...RUNNING, ...RETURN, ...DOCK]);
    await passTo(D + 400);
    s.controller.endFromCard();

    await play(s, [
      { at: D + 1000, vacuum: "cleaning" },
      { at: D + 1300, vacuum: "returning" },
      { at: D + 1330, vacuum: "docked" },
    ]);

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });
});

describe("endFromCard: memory across a replay (AC-327, ownEnd)", () => {
  const LOADING = { maps: null, maps_loading: true };

  it("AC-327: the end survives the replay that follows once the maps arrived", async () => {
    const s = await begin(BASE_PLAN, LOADING);
    await play(s, RUNNING);
    s.controller.endFromCard();
    await play(s, [...RETURN, ...DOCK]);

    s.controller.sync(s.hass, { ...s.src, maps: MAPS, maps_loading: false });
    await flush();

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-327: the remembered end does not reach a later run in the replay", async () => {
    const s = await begin(BASE_PLAN, LOADING);
    await play(s, RUNNING);
    s.controller.endFromCard();
    await play(s, [
      ...RETURN,
      ...DOCK,
      { at: T + 1000, vacuum: "cleaning", room: "Bathroom" },
      { at: T + 1300, vacuum: "returning" },
      { at: T + 1330, vacuum: "docked" },
    ]);

    s.controller.sync(s.hass, { ...s.src, maps: MAPS, maps_loading: false });
    await flush();

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });
});

describe("endFromCard: other copies do not know it (AC-327, A-5)", () => {
  it("AC-327: a reload after the end shows the suspension, not the end (boundary A-5)", async () => {
    const steps = [...RUNNING, ...RETURN, ...DOCK];
    const local = await liveView(BASE_PLAN, steps, D + 100);
    local.controller.endFromCard();

    const reloaded = await openReplay({ base: BASE_PLAN, steps, now: D + 100 });

    expect([local.controller.view.phase, reloaded.controller.view.phase]).toEqual([
      "completed",
      "running",
    ]);
  });

  it("AC-327: the other copy ends with the window after all (same result, later)", async () => {
    const steps = [...RUNNING, ...RETURN, ...DOCK];

    const reloaded = await openReplay({ base: BASE_PLAN, steps, now: D + 400 });

    expect(reloaded.controller.view.phase).toBe("completed");
  });
});
