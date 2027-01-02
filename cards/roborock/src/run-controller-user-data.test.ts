import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobText, T } from "./run-fixtures";
import {
  BASE_PLAN,
  liveView,
  type Order,
  openReplay,
  passTo,
  type Step,
} from "./run-stream-fixtures";

/*
 * RunController after increment 21d (AC-332, AC-333, AC-341 controller part, AC-347): the recorded events
 * of a real run (anonymised: generic rooms), once followed live and once read from the history, must give
 * the same view at every time. Job written at T (3 rooms, 2 repeats); pre-wash from T + 1 (`washing_the_mop`,
 * vacuum `docked`); `cleaning` T + 2:32; `returning` T + 10:47 (`going_to_wash_the_mop`); `docked` T + 11:29;
 * `cleaning` T + 15:17; `returning` T + 20:16; `docked` T + 21:08; `cleaning` T + 24:53; `returning` T + 37:37
 * (`returning_home`); `docked` T + 38:31 (`washing_the_mop`); `emptying_the_bin` T + 42:34;
 * `washing_the_mop` T + 42:58; `charging` T + 43:00. Expected: one run with plan, end at T + 38:31 via
 * `returning_home`, result with the note while the robot works at the dock, no note at `charging` (K-9).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const BASE: typeof BASE_PLAN = { ...BASE_PLAN, helper: [jobText({ started_at: T, repeat: 2 }), T] };

const at = (minutes: number, seconds: number): number => T + minutes * 60 + seconds;
const DOCKED_END = at(38, 31);

const STEPS: Step[] = [
  { at: T + 1, status: "washing_the_mop" },
  { at: at(2, 32), vacuum: "cleaning", status: "segment_cleaning" },
  { at: at(3, 20), room: "Kitchen" },
  { at: at(5, 0), room: "Hallway" },
  { at: at(6, 40), room: "Dining room" },
  { at: at(10, 47), vacuum: "returning", status: "going_to_wash_the_mop" },
  { at: at(11, 29), vacuum: "docked", status: "washing_the_mop" },
  { at: at(15, 17), vacuum: "cleaning", status: "segment_cleaning" },
  { at: at(20, 16), vacuum: "returning", status: "going_to_wash_the_mop" },
  { at: at(21, 8), vacuum: "docked", status: "washing_the_mop" },
  { at: at(24, 53), vacuum: "cleaning", status: "segment_cleaning" },
  { at: at(37, 37), vacuum: "returning", status: "returning_home" },
  { at: DOCKED_END, vacuum: "docked", status: "washing_the_mop" },
  { at: at(42, 34), status: "emptying_the_bin" },
  { at: at(42, 58), status: "washing_the_mop" },
  { at: at(43, 0), status: "charging" },
];

const CHECKPOINTS: Array<[string, number]> = [
  ["during the first cleaning", at(5, 30)],
  ["in the first suspension", at(11, 40)],
  ["after the first resume", at(16, 0)],
  ["in the second suspension", at(21, 30)],
  ["during the last cleaning", at(30, 0)],
  ["on the last drive, before docked", at(38, 0)],
  ["at docked with the mop wash", at(38, 40)],
  ["while the bin is emptied", at(42, 40)],
  ["while the mop is washed again", at(42, 59)],
  ["when the robot charges", at(43, 30)],
  ["after 10 minutes", at(53, 0)],
  ["the next day", T + 86_400],
];

describe("user data replay: live and history show the same (AC-332, AC-333, AC-347)", () => {
  it.each(CHECKPOINTS)("AC-332: %s", async (_name, until) => {
    const live = await liveView(BASE, STEPS, until);

    const replay = await openReplay({ base: BASE, steps: STEPS, now: until });

    expect(replay.controller.view).toEqual(live.controller.view);
  });

  it.each(CHECKPOINTS)(
    "AC-347: %s, status and vacuum delivered apart, vacuum first",
    async (_n, until) => {
      const live = await liveView(BASE, STEPS, until, { order: "vacuum-first" });

      const replay = await openReplay({ base: BASE, steps: STEPS, now: until });

      expect(replay.controller.view).toEqual(live.controller.view);
    },
  );

  it.each(CHECKPOINTS)(
    "AC-348: %s, status and vacuum delivered apart, status first",
    async (_n, until) => {
      const live = await liveView(BASE, STEPS, until, { order: "status-first" });

      const replay = await openReplay({ base: BASE, steps: STEPS, now: until });

      expect(replay.controller.view).toEqual(live.controller.view);
    },
  );
});

describe("user data replay: the expected view (AC-333, AC-342, AC-343)", () => {
  const ORDERS: Order[] = ["together", "vacuum-first", "status-first"];

  it.each(ORDERS)("AC-333: one run with the plan, begin at T + 2:32 (%s)", async (order) => {
    const { controller } = await liveView(BASE, STEPS, at(38, 40), { order });

    expect([
      controller.view.has_plan,
      controller.view.started_at,
      controller.view.rows.map((row) => row.name).sort(),
    ]).toEqual([true, at(2, 32), ["Dining room", "Hallway", "Kitchen"]]);
  });

  it.each(ORDERS)("AC-342: the result is there at once at docked T + 38:31 (%s)", async (order) => {
    const { controller } = await liveView(BASE, STEPS, at(38, 40), { order });

    expect([controller.view.phase, controller.view.done_count, controller.view.ended_at]).toEqual([
      "completed",
      3,
      DOCKED_END,
    ]);
  });

  it("AC-342: the drive home with returning_home alone does not end the run", async () => {
    const { controller } = await liveView(BASE, STEPS, at(38, 0));

    expect(controller.view.phase).toBe("running");
  });

  it("AC-321: the two drives to wash the mop are suspensions of the same run", async () => {
    const { controller } = await liveView(BASE, STEPS, at(21, 30));

    expect([
      controller.view.phase,
      controller.view.started_at,
      controller.view.interruption,
    ]).toEqual(["running", at(2, 32), "washing_the_mop"]);
  });

  it("AC-343: the result shows the note while the mop is washed", async () => {
    const { controller } = await liveView(BASE, STEPS, at(38, 40));

    expect(controller.view.interruption).toBe("washing_the_mop");
  });

  it("AC-343: the note follows the bin being emptied", async () => {
    const { controller } = await liveView(BASE, STEPS, at(42, 40));

    expect(controller.view.interruption).toBe("emptying_the_bin");
  });

  it("AC-343: the note comes back with the second mop wash", async () => {
    const { controller } = await liveView(BASE, STEPS, at(42, 59));

    expect(controller.view.interruption).toBe("washing_the_mop");
  });

  it("AC-343: no note at charging (K-9), the result stays", async () => {
    const { controller } = await liveView(BASE, STEPS, at(43, 30));

    expect([controller.view.phase, controller.view.interruption]).toEqual(["completed", null]);
  });

  it("AC-333: the result is there the next day for a reload, with the end time of docked", async () => {
    const { controller } = await openReplay({ base: BASE, steps: STEPS, now: T + 86_400 });

    expect([controller.view.phase, controller.view.ended_at, controller.view.done_count]).toEqual([
      "completed",
      DOCKED_END,
      3,
    ]);
  });

  it("AC-333: no timer is pending once the result stands", async () => {
    await openReplay({ base: BASE, steps: STEPS, now: at(43, 30) });

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-333: after the result the robot working at the dock does not start a second run", async () => {
    const { controller } = await openReplay({ base: BASE, steps: STEPS, now: at(43, 30) });

    expect(controller.view.started_at).toBe(at(2, 32));
  });
});

describe("user data replay: reload in a suspension keeps the remaining window (AC-332, AC-347 boundary)", () => {
  const NO_STATUS = { status: null };

  it("AC-347: without status history the run is suspended 100 s after docked, as for a window end", async () => {
    const { controller } = await openReplay({
      base: BASE,
      steps: STEPS,
      now: DOCKED_END + 100,
      sources: NO_STATUS,
    });

    expect([controller.view.phase, controller.view.ended_at]).toEqual(["running", null]);
  });

  it("AC-347: without status history the result comes with the end of the window, a few seconds after D + 360", async () => {
    const s = await openReplay({
      base: BASE,
      steps: STEPS,
      now: DOCKED_END + 100,
      sources: NO_STATUS,
    });

    await passTo(DOCKED_END + 370);

    expect([s.controller.view.phase, s.controller.view.ended_at]).toEqual(["completed", null]);
  });

  it("AC-332: a reload during the first suspension knows the remaining window", async () => {
    const s = await openReplay({ base: BASE, steps: STEPS.slice(0, 7), now: at(11, 40) });

    await passTo(at(11, 29) + 370);

    expect(s.controller.view.phase).toBe("completed");
  });
});
