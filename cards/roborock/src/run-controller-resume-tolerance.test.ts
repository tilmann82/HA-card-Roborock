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
 * RunController after increment 21d, review round 1 (AC-335, AC-347): the tolerance of 5 s after the
 * end of the resume window belongs to the resume deadline itself, not to what the view shows. It applies
 * while a held result is shown (the next run has no plan), while the robot rests but is no longer
 * `docked` (`idle`, `error`), and in the replay (a reload at D + 362 shows the suspension like a copy that
 * saw it live). The prior deadline (85 s) and the start deadline of an own launch stay exact.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const D = T + 330;
const RUN: Step[] = [
  { at: T, vacuum: "cleaning", status: "segment_cleaning" },
  { at: T + 100, room: "Kitchen" },
  { at: T + 150, room: "Hallway" },
  { at: T + 200, room: "Dining room" },
  { at: T + 300, vacuum: "returning", status: "returning" },
  { at: D, vacuum: "docked", status: "charging" },
];

describe("tolerance while a held result is shown (AC-335, AC-344)", () => {
  /** Home end at D (result stays), then a run without plan that is suspended since D2. */
  const D2 = D + 250;
  const HELD: Step[] = [
    { at: T, vacuum: "cleaning", status: "segment_cleaning" },
    { at: T + 100, room: "Kitchen" },
    { at: T + 150, room: "Hallway" },
    { at: T + 200, room: "Dining room" },
    { at: T + 300, vacuum: "returning", status: "returning_home" },
    { at: D, vacuum: "docked", status: "washing_the_mop" },
    { at: D + 120, vacuum: "cleaning", status: "segment_cleaning" },
    { at: D + 200, vacuum: "returning", status: "returning" },
    { at: D2, vacuum: "docked", status: "charging" },
  ];

  it("AC-335: the window timer of the run behind the held result is still pending 2 s after D2 + 360", async () => {
    await liveView(BASE_PLAN, HELD, D2 + 362);

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-335: the window timer is still pending 4 s after D2 + 360", async () => {
    await liveView(BASE_PLAN, HELD, D2 + 364);

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-335: the window timer has fired 6 s after D2 + 360", async () => {
    await liveView(BASE_PLAN, HELD, D2 + 366);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-335: the held result itself stays shown throughout", async () => {
    const s = await liveView(BASE_PLAN, HELD, D2 + 366);

    expect([s.controller.view.phase, s.controller.view.ended_at]).toEqual(["completed", D]);
  });

  it("AC-347: a reload 2 s after D2 + 360 also keeps the window timer pending", async () => {
    await openReplay({ base: BASE_PLAN, steps: HELD, now: D2 + 362 });

    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("tolerance while the robot rests but is not docked (AC-335, AC-338)", () => {
  it.each(["idle", "error"])(
    "AC-335: a cleaning dated D + 359 that arrives 3 s late after %s at the dock resumes the run",
    async (state) => {
      const s = await begin(BASE_PLAN);
      await play(s, [...RUN, { at: D + 100, vacuum: state }]);
      await passTo(D + 362);

      await play(s, [{ at: D + 359, vacuum: "cleaning", status: "segment_cleaning" }]);

      expect([s.controller.view.phase, s.controller.view.started_at]).toEqual(["running", T]);
    },
  );

  it.each(["idle", "error"])(
    "AC-347: that late cleaning after %s gives live and replay the same view",
    async (state) => {
      const steps: Step[] = [
        ...RUN,
        { at: D + 100, vacuum: state },
        { at: D + 359, vacuum: "cleaning", status: "segment_cleaning" },
      ];
      const s = await begin(BASE_PLAN);
      await play(s, steps.slice(0, -1));
      await passTo(D + 362);
      await play(s, steps.slice(-1));

      const replay = await openReplay({ base: BASE_PLAN, steps, now: D + 363 });

      expect(s.controller.view).toEqual(replay.controller.view);
    },
  );

  it("AC-335: the window timer is still pending 2 s after D + 360 when the robot reports idle", async () => {
    await liveView(BASE_PLAN, [...RUN, { at: D + 100, vacuum: "idle" }], D + 362);

    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("the replay uses the tolerance as well (AC-335, AC-347)", () => {
  it("AC-335: a reload 2 s after D + 360 still shows the suspension", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 362 });

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-347: a reload 2 s after D + 360 shows what a copy that saw it live shows", async () => {
    const live = await liveView(BASE_PLAN, RUN, D + 362);

    const replay = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 362 });

    expect(replay.controller.view).toEqual(live.controller.view);
  });

  it("AC-335: a reload 4 s after D + 360 still shows the suspension", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 364 });

    expect(FINISHED.includes(s.controller.view.phase)).toBe(false);
  });

  it("AC-335: a reload 5 s after D + 360 shows the result (limit inclusive)", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 365 });

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-335: a reload 6 s after D + 360 shows the result", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 366 });

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-335: after a reload at D + 362 the result appears by itself at D + 366", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 362 });

    await passTo(D + 366);

    expect(s.controller.view.phase).toBe("completed");
  });

  it("AC-335: after a reload at D + 362 a cleaning dated D + 359 is still a resume", async () => {
    const s = await openReplay({ base: BASE_PLAN, steps: RUN, now: D + 362 });

    await play(s, [{ at: D + 359, vacuum: "cleaning", status: "segment_cleaning" }]);

    expect([s.controller.view.phase, s.controller.view.started_at]).toEqual(["running", T]);
  });
});

describe("other deadlines stay exact (AC-164, AC-166)", () => {
  it("AC-164: the prior deadline fires at 85 s of cleaning, not later", async () => {
    const base = { ...BASE_PLAN, room: ["Kitchen", T - 62] as const };
    const s = await liveView(
      base,
      [{ at: T, vacuum: "cleaning", status: "segment_cleaning" }],
      T + 84,
    );
    const before = s.controller.view.waiting;

    await passTo(T + 85);

    expect([before, s.controller.view.waiting]).toEqual([true, false]);
  });

  it("AC-166: the start deadline of an own launch fires 90 s after the call, not later", async () => {
    const s = await begin(BASE_PLAN);
    await play(s, RUN);
    await passTo(D + 100);
    s.controller.launch(null, [], "charging");

    await passTo(D + 189);
    const before = s.controller.view.phase;
    await passTo(D + 190);

    expect([before, s.controller.view.phase]).toEqual([
      "starting",
      expect.not.stringMatching(/^starting$/),
    ]);
  });
});
