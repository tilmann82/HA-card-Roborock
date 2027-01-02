import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAUNCH_ROOMS, launchJob } from "./launch-fixtures";
import { jobText, MAPS, T } from "./run-fixtures";
import {
  BASE_NO_PLAN,
  BASE_PLAN,
  begin,
  FINISHED,
  flush,
  liveView,
  openReplay,
  passTo,
  play,
  requestsOf,
  rowsOf,
  type Step,
} from "./run-stream-fixtures";

/*
 * RunController after increment 21d (ADR 0010 AF-5 option A "recently docked", AF-7; AC-332, AC-334,
 * AC-341 controller part). A run without a plan has no plan time in the history window: the window starts
 * 60 s before the last vacuum change (`docked`), so the beginning of the run is missing. While the vacuum is
 * `docked` with a last change at most 360 s ago and the replay shows no run, the window is widened once by
 * 6 h. Later (window over) the result of a run without plan stays hidden after a reload (AC-334).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const D = T + 330;
const OWN: Step[] = [
  { at: T, vacuum: "cleaning", status: "segment_cleaning" },
  { at: T + 100, room: "Kitchen" },
  { at: T + 150, room: "Hallway" },
  { at: T + 200, room: "Dining room" },
  { at: T + 300, vacuum: "returning", status: "returning" },
  { at: D, vacuum: "docked", status: "charging" },
];

describe("recently docked: a run without plan in the suspension (AC-332, AC-334)", () => {
  it("AC-334: a reload during the suspension asks the history a second time (window widened)", async () => {
    const s = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 100 });

    expect(requestsOf(s)).toBe(2);
  });

  it("AC-334: a reload during the suspension shows the same run as a copy that saw it live", async () => {
    const live = await liveView(BASE_NO_PLAN, OWN, D + 100);

    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 100 });

    expect(replay.controller.view).toEqual(live.controller.view);
  });

  it("AC-334: the suspended run without plan is visible after the reload (begin of the run found)", async () => {
    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 100 });

    expect([replay.controller.view.phase, replay.controller.view.started_at]).toEqual([
      "running",
      T,
    ]);
  });

  it("AC-332: the reload in the suspension knows the remaining window (end a few seconds after D + 360)", async () => {
    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 100 });

    await passTo(D + 370);

    expect(FINISHED.includes(replay.controller.view.phase)).toBe(true);
  });

  it("AC-334: a cleaning in the window continues the run after the reload", async () => {
    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 100 });

    await play(replay, [{ at: D + 200, vacuum: "cleaning", status: "segment_cleaning" }]);

    expect([replay.controller.view.phase, replay.controller.view.started_at]).toEqual([
      "running",
      T,
    ]);
  });

  it("AC-334: the window is still widened 300 s after docked", async () => {
    const s = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 300 });

    expect(requestsOf(s)).toBe(2);
  });

  it("AC-334: after the window and its tolerance (366 s after docked) no second request is made", async () => {
    const s = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 366 });

    expect(requestsOf(s)).toBe(1);
  });

  it("AC-335: the window is still widened 362 s after docked (window 360 s plus tolerance 5 s)", async () => {
    const s = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 362 });

    expect(requestsOf(s)).toBe(2);
  });

  it("AC-335: the window is still widened 365 s after docked (limit inclusive)", async () => {
    const s = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 365 });

    expect(requestsOf(s)).toBe(2);
  });

  it("AC-335: a reload 362 s after docked shows the suspended run without plan, like a live copy", async () => {
    const live = await liveView(BASE_NO_PLAN, OWN, D + 362);

    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 362 });

    expect([live.controller.view.phase, replay.controller.view]).toEqual([
      "running",
      live.controller.view,
    ]);
  });

  it("AC-335: the run without plan shown after a reload at D + 362 ends a few seconds later", async () => {
    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 362 });

    const before = replay.controller.view.phase;
    await passTo(D + 366);

    // A regularly ended run without plan is rated "ended" (AC-153).
    expect([before, replay.controller.view.phase]).toEqual(["running", "ended"]);
  });

  it("AC-334: after the window the result of a run without plan stays hidden (live: visible)", async () => {
    const live = await liveView(BASE_NO_PLAN, OWN, D + 400);

    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: D + 400 });

    expect([FINISHED.includes(live.controller.view.phase), replay.controller.view.phase]).toEqual([
      true,
      "none",
    ]);
  });

  it("AC-334: the next day the result of a run without plan is still hidden", async () => {
    const replay = await openReplay({ base: BASE_NO_PLAN, steps: OWN, now: T + 86_400 });

    expect(replay.controller.view.phase).toBe("none");
  });

  it("AC-334: no widening while the robot is docked and no run was there at all", async () => {
    const s = await openReplay({ base: BASE_NO_PLAN, steps: [], now: T });

    expect(requestsOf(s)).toBe(1);
  });

  it("AC-334: a run with a plan needs no second request in the suspension (window starts at the plan)", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: OWN, now: D + 100 });

    expect(requestsOf(s)).toBe(1);
  });
});

describe("a new start during the suspension, second device and reload (AC-341, AF-7)", () => {
  const PLAN_A: Step[] = OWN;
  const JOB_B = jobText({ started_at: T + 400, segments: [17, 18] });
  const WRITE_B: Step = { at: T + 400, helper: JOB_B };
  const BEGIN_B: Step = { at: T + 410, vacuum: "cleaning", status: "segment_cleaning" };

  it("AC-341: a second device sees the old run end when the helper is written in the suspension", async () => {
    const live = await liveView(BASE_PLAN, [...PLAN_A, WRITE_B], T + 405);

    expect([
      FINISHED.includes(live.controller.view.phase),
      live.controller.view.started_at,
    ]).toEqual([true, T]);
  });

  it("AC-341: a second device then follows run B with the rooms of the new job, nothing of run A", async () => {
    const live = await liveView(BASE_PLAN, [...PLAN_A, WRITE_B, BEGIN_B], T + 415);

    expect([live.controller.view.started_at, rowsOf(live.controller)]).toEqual([
      T + 410,
      ["Bathroom:open", "Guest room:open"],
    ]);
  });

  it("AC-341: a reload after the begin of run B shows run B like the live copy", async () => {
    const steps = [...PLAN_A, WRITE_B, BEGIN_B];
    const live = await liveView(BASE_PLAN, steps, T + 415);

    const replay = await openReplay({ base: BASE_PLAN, steps, now: T + 415 });

    expect(replay.controller.view).toEqual(live.controller.view);
  });

  it("AC-341: a reload in the suspension after the new job widens the window (recently docked)", async () => {
    const replay = await openReplay({ base: BASE_PLAN, steps: [...PLAN_A, WRITE_B], now: T + 405 });

    expect(requestsOf(replay)).toBe(2);
  });

  it("AC-341: a reload in the suspension after the new job hides the old run (no plan rows)", async () => {
    const replay = await openReplay({ base: BASE_PLAN, steps: [...PLAN_A, WRITE_B], now: T + 405 });

    expect(replay.controller.view.phase).toBe("none");
  });

  it("AC-341: after such a reload run B begins with its own plan, nothing of run A", async () => {
    const replay = await openReplay({ base: BASE_PLAN, steps: [...PLAN_A, WRITE_B], now: T + 405 });

    await play(replay, [BEGIN_B]);

    expect([replay.controller.view.started_at, rowsOf(replay.controller)]).toEqual([
      T + 410,
      ["Bathroom:open", "Guest room:open"],
    ]);
  });

  describe("the starting copy (own launch)", () => {
    const LOADING = { maps: null, maps_loading: true };
    const ROOMS_B = LAUNCH_ROOMS.filter((room) => room.id === 17 || room.id === 18);

    it("AC-341: the own launch ends run A and shows the starting phase with the rows of job B", async () => {
      const s = await begin(BASE_PLAN);
      await play(s, [...PLAN_A, WRITE_B]);

      s.controller.launch(launchJob(T + 400, [17, 18]), ROOMS_B, "charging");

      expect([s.controller.view.phase, rowsOf(s.controller)]).toEqual([
        "starting",
        ["Bathroom:open", "Guest room:open"],
      ]);
    });

    it("AC-341: the view of the starting copy is the same after a replay (ownLaunch fed again)", async () => {
      const s = await begin(BASE_PLAN, LOADING);
      await play(s, [...PLAN_A, WRITE_B]);
      s.controller.launch(launchJob(T + 400, [17, 18]), ROOMS_B, "charging");
      const before = s.controller.view;

      s.controller.sync(s.hass, { ...s.src, maps: MAPS, maps_loading: false });
      await flush();

      expect(s.controller.view).toEqual(before);
    });

    it("AC-341: after the replay the begin of run B gives run B only", async () => {
      const s = await begin(BASE_PLAN, LOADING);
      await play(s, [...PLAN_A, WRITE_B]);
      s.controller.launch(launchJob(T + 400, [17, 18]), ROOMS_B, "charging");
      s.controller.sync(s.hass, { ...s.src, maps: MAPS, maps_loading: false });
      await flush();

      await play(s, [BEGIN_B]);

      expect([s.controller.view.started_at, rowsOf(s.controller)]).toEqual([
        T + 410,
        ["Bathroom:open", "Guest room:open"],
      ]);
    });
  });

  describe("without a job helper (limit of AC-341)", () => {
    const NO_HELPER = { job_helper: null };

    it("AC-341: the starting copy begins a new run without plan after its own launch", async () => {
      const s = await begin(BASE_PLAN, NO_HELPER);
      await play(s, PLAN_A);

      s.controller.launch(null, [], "charging");
      await play(s, [BEGIN_B]);

      expect([s.controller.view.started_at, s.controller.view.has_plan]).toEqual([T + 410, false]);
    });

    it("AC-341: a second device without launch sees a resume of run A (documented limit)", async () => {
      const s = await begin(BASE_PLAN, NO_HELPER);
      await play(s, [...PLAN_A, BEGIN_B]);

      expect([s.controller.view.phase, s.controller.view.started_at]).toEqual(["running", T]);
    });
  });
});
