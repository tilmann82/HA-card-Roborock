import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  nextDeadline,
  PRIOR_GRACE_SECONDS,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  START_GRACE_SECONDS,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.3.2, increment 14h (ADR 0006 addendum V-1; AC-145, AC-166 reducer part): the event `launch`
 * (own start call returned successfully) discards the old run or result at once and shows the phase
 * `starting` (waiting, rows from the written job, all open). The start grace period of 90 s ends with
 * a `clock` event (or any later event): the display falls back to the state without the start. A run
 * start inside the period clears `launch` and the normal run applies (AC-78). The old run is covered,
 * not overwritten. Plan rows follow the room list: Kitchen (22), Hallway (19), Dining room (16),
 * Bathroom (17), Guest room (18).
 */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
  { id: 17, name: "Bathroom" },
  { id: 18, name: "Guest room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const clock = (at: number): RunEvent => ({ type: "clock", at });
const error = (at: number, text: string): RunEvent => ({ type: "error", at, error: text });
const jobAt = (startedAt: number, segments: number[]): Job => ({
  map_flag: 0,
  started_at: startedAt,
  repeat: 1,
  segments,
});
const plan = (startedAt: number, segments: number[], at = startedAt + 1): RunEvent => ({
  type: "plan",
  at,
  job: jobAt(startedAt, segments),
  map_flag: 0,
  rooms: ROOMS,
});
const launch = (at: number, segments: number[] | null): RunEvent => ({
  type: "launch",
  at,
  job: segments === null ? null : jobAt(at - 2, segments),
  rooms: ROOMS,
});

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[], from?: RunState): RunView =>
  selectRunView(play(events, from));
const names = (v: RunView): string[] => v.rows.map((row) => row.name);

/**
 * A finished run with plan Kitchen + Hallway, both done (result): robot docked at T + 70, the resume
 * window (360 s, ADR 0010 AC-322) expired at T + 430.
 */
const completedRun: RunEvent[] = [
  vac(T - 100, "docked"),
  plan(T - 5, [22, 19]),
  vac(T, "cleaning"),
  room(T + 10, "Kitchen"),
  room(T + 30, "Hallway"),
  vac(T + 60, "returning"),
  vac(T + 70, "docked"),
  clock(T + 70 + 360),
];
/** A finished run without plan (fallback result), robot docked, resume window expired. */
const endedWithoutPlan: RunEvent[] = [
  vac(T - 100, "docked"),
  vac(T, "cleaning"),
  room(T + 10, "Kitchen"),
  vac(T + 60, "returning"),
  vac(T + 70, "docked"),
  clock(T + 70 + 360),
];
/** Own start after the result has appeared (the resume window of the run before is over). */
const L = T + 500;

describe("the start grace period is a named constant (AC-166)", () => {
  it("AC-166: START_GRACE_SECONDS is 90", () => {
    expect(START_GRACE_SECONDS).toBe(90);
  });
});

describe("launch discards the old result at once (AC-166)", () => {
  it("AC-166: launch after a completed result shows the starting phase", () => {
    expect(view([...completedRun, launch(L, [16, 17])]).phase).toBe("starting");
  });

  it("AC-166: the starting phase is the waiting state", () => {
    expect(view([...completedRun, launch(L, [16, 17])]).waiting).toBe(true);
  });

  it("AC-166: the started rooms are listed in room list order, all open", () => {
    const v = view([...completedRun, launch(L, [17, 16])]);
    expect(v.rows).toEqual([
      { segment_id: 16, name: "Dining room", status: "open" },
      { segment_id: 17, name: "Bathroom", status: "open" },
    ]);
  });

  it("AC-166: the starting phase has a plan with total of the started rooms and nothing done", () => {
    const v = view([...completedRun, launch(L, [16, 17, 18])]);
    expect([v.has_plan, v.total, v.done_count, v.notice]).toEqual([true, 3, 0, null]);
  });

  it("AC-166: no row of the old result is visible while starting", () => {
    const v = view([...completedRun, launch(L, [16, 17])]);
    expect(names(v)).not.toContain("Kitchen");
  });

  it("AC-145: the old run's end time, current room and error are gone while starting", () => {
    const v = view([...completedRun, launch(L, [16])]);
    expect([v.started_at, v.current, v.passing, v.error]).toEqual([null, null, null, null]);
  });

  it("AC-166: launch after a result without plan hides the old result too", () => {
    const v = view([...endedWithoutPlan, launch(L, [16])]);
    expect([v.phase, v.current]).toEqual(["starting", null]);
  });

  it("AC-166: launch without written helper shows waiting without rows and with plan_unknown", () => {
    const v = view([...completedRun, launch(L, null)]);
    expect([v.phase, v.waiting, v.has_plan, v.rows, v.notice]).toEqual([
      "starting",
      true,
      false,
      [],
      "plan_unknown",
    ]);
  });

  it("AC-166: launch on a fresh state (no earlier run) shows the starting phase", () => {
    expect(view([vac(T - 100, "docked"), launch(T, [22])]).phase).toBe("starting");
  });

  it("AC-166: launch does not mutate the state it was applied to", () => {
    const before = play(completedRun);
    const snapshot = structuredClone(before);
    reduce(before, launch(L, [16]));
    expect(before).toEqual(snapshot);
  });
});

describe("the start grace period ends the starting phase (AC-166)", () => {
  it("AC-166: the deadline is launch time plus START_GRACE_SECONDS", () => {
    expect(nextDeadline(play([...completedRun, launch(L, [16])]))).toBe(L + START_GRACE_SECONDS);
  });

  it("AC-166: one second before the deadline a clock event keeps the starting phase", () => {
    const v = view([...completedRun, launch(L, [16]), clock(L + START_GRACE_SECONDS - 1)]);
    expect(v.phase).toBe("starting");
  });

  it("AC-166: a clock event at the deadline restores the previous result (completed)", () => {
    const v = view([...completedRun, launch(L, [16]), clock(L + START_GRACE_SECONDS)]);
    expect([v.phase, names(v).sort(), v.done_count]).toEqual([
      "completed",
      ["Hallway", "Kitchen"],
      2,
    ]);
  });

  it("AC-166: the restored result equals the view without the start", () => {
    const without = selectRunView(play(completedRun));
    const v = view([...completedRun, launch(L, [16]), clock(L + START_GRACE_SECONDS)]);
    expect(v).toEqual(without);
  });

  it("AC-166: the restored result without plan equals the view without the start", () => {
    const without = selectRunView(play(endedWithoutPlan));
    const v = view([...endedWithoutPlan, launch(L, [16]), clock(L + START_GRACE_SECONDS)]);
    expect(v).toEqual(without);
  });

  it("AC-166: without any earlier run the display falls back to phase none", () => {
    const v = view([vac(T - 100, "docked"), launch(T, [22]), clock(T + START_GRACE_SECONDS)]);
    expect([v.phase, v.waiting, v.rows]).toEqual(["none", false, []]);
  });

  it("AC-166: after the fallback no deadline is pending", () => {
    const state = play([...completedRun, launch(L, [16]), clock(L + START_GRACE_SECONDS)]);
    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-166: a later event of any type after the deadline restores the display without a clock event", () => {
    const v = view([
      ...completedRun,
      launch(L, [16]),
      room(L + START_GRACE_SECONDS + 5, "Kitchen"),
    ]);
    expect(v.phase).toBe("completed");
  });

  it("AC-166: the fallback shows no error text beyond the start", () => {
    const v = view([...completedRun, launch(L, [16]), clock(L + START_GRACE_SECONDS)]);
    expect(v.error).toBeNull();
  });
});

describe("a run start inside the grace period (AC-145, AC-166, AC-78)", () => {
  const started = (segments: number[], runStart = L + 30): RunEvent[] => [
    ...completedRun,
    plan(L - 2, segments, L - 1),
    launch(L, segments),
    vac(runStart, "cleaning"),
  ];

  it("AC-166: the run start turns starting into running", () => {
    expect(view(started([16, 17])).phase).toBe("running");
  });

  it("AC-166: the run start with matching plan keeps the planned rows, all open, still waiting", () => {
    const v = view(started([16, 17]));
    expect([names(v), v.rows.map((r) => r.status), v.waiting]).toEqual([
      ["Dining room", "Bathroom"],
      ["open", "open"],
      true,
    ]);
  });

  it("AC-145: the run start shows the new run's start time", () => {
    expect(view(started([16, 17])).started_at).toBe(L + 30);
  });

  it("AC-166: the old result does not return after the run start, even past the old deadline", () => {
    const v = view([...started([16, 17]), clock(L + START_GRACE_SECONDS + 5)]);
    expect([v.phase, names(v)]).toEqual(["running", ["Dining room", "Bathroom"]]);
  });

  it("AC-166: the run start without helper falls back to a run without plan (AC-78)", () => {
    const v = view([...completedRun, launch(L, null), vac(L + 30, "cleaning")]);
    expect([v.phase, v.has_plan, v.rows, v.notice, v.waiting]).toEqual([
      "running",
      false,
      [],
      "plan_unknown",
      true,
    ]);
  });

  it("AC-166: after the run start the start deadline is gone", () => {
    // The room sensor still reads "Hallway" from the old run, so the prior deadline (AC-164) applies.
    expect(nextDeadline(play(started([16, 17])))).toBe(L + 30 + PRIOR_GRACE_SECONDS);
  });

  it("AC-166: after the run start the prior deadline begins at the run start (14f)", () => {
    const state = play([room(L - 50, "Dining room"), ...started([16, 17])]);
    expect(nextDeadline(state)).toBe(L + 30 + PRIOR_GRACE_SECONDS);
  });

  it("AC-166: a run start after the deadline without clock event still shows the new run", () => {
    const v = view([
      ...completedRun,
      plan(L - 2, [16], L - 1),
      launch(L, [16]),
      vac(L + START_GRACE_SECONDS + 5, "cleaning"),
    ]);
    expect(v.phase).toBe("running");
  });

  it("AC-166: a room report after the run start is applied to the new run", () => {
    const v = view([...started([16, 17]), room(L + 40, "Bathroom")]);
    expect([v.current, v.waiting]).toEqual(["Bathroom", false]);
  });
});

describe("before the run start nothing else changes the starting phase (AC-166)", () => {
  it("AC-166: a pause before the run start keeps the starting phase", () => {
    const v = view([...completedRun, launch(L, [16]), vac(L + 5, "paused")]);
    expect(v.phase).toBe("starting");
  });

  it("AC-166: an error state before the run start keeps the starting phase without error text", () => {
    const v = view([
      ...completedRun,
      launch(L, [16]),
      error(L + 5, "Dust bin missing"),
      vac(L + 6, "error"),
    ]);
    expect([v.phase, v.error]).toEqual(["starting", null]);
  });

  it("AC-166: a room report before the run start does not end the starting phase", () => {
    const v = view([...completedRun, launch(L, [16]), room(L + 5, "Hallway")]);
    expect([v.phase, v.current]).toEqual(["starting", null]);
  });

  it("AC-166: a pause before the run start does not move the deadline", () => {
    const state = play([...completedRun, launch(L, [16]), vac(L + 5, "paused")]);
    expect(nextDeadline(state)).toBe(L + START_GRACE_SECONDS);
  });

  it("AC-166: a new helper content while starting does not change the shown rooms", () => {
    const v = view([...completedRun, launch(L, [16, 17]), plan(L + 3, [22])]);
    expect(names(v)).toEqual(["Dining room", "Bathroom"]);
  });
});

describe("repeated and overlapping launch (AC-145, AC-166)", () => {
  it("AC-166: a second launch replaces the rooms of the first", () => {
    const v = view([...completedRun, launch(L, [16]), launch(L + 10, [17, 18])]);
    expect(names(v)).toEqual(["Bathroom", "Guest room"]);
  });

  it("AC-166: a second launch restarts the grace period", () => {
    const state = play([...completedRun, launch(L, [16]), launch(L + 10, [17])]);
    expect(nextDeadline(state)).toBe(L + 10 + START_GRACE_SECONDS);
  });

  it("AC-166: the first deadline no longer ends the display after a second launch", () => {
    const v = view([
      ...completedRun,
      launch(L, [16]),
      launch(L + 10, [17]),
      clock(L + START_GRACE_SECONDS),
    ]);
    expect(v.phase).toBe("starting");
  });

  it("AC-166: the second launch's deadline restores the result from before both", () => {
    const v = view([
      ...completedRun,
      launch(L, [16]),
      launch(L + 10, [17]),
      clock(L + 10 + START_GRACE_SECONDS),
    ]);
    expect(v.phase).toBe("completed");
  });

  it("AC-166: a launch during an active run does not replace the running view", () => {
    const events: RunEvent[] = [
      vac(T - 100, "docked"),
      plan(T - 5, [22, 19]),
      vac(T, "cleaning"),
      room(T + 10, "Kitchen"),
      launch(T + 20, [16]),
    ];
    const v = view(events);
    expect([v.phase, v.current, names(v)]).toEqual(["running", "Kitchen", ["Kitchen", "Hallway"]]);
  });

  it("AC-166: a late launch minutes into an active run without plan leaves it without plan", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      room(T + 10, "Kitchen"),
      launch(T + 300, [22, 19]),
    ]);
    expect([v.phase, v.has_plan, v.rows.map((r) => r.name), v.notice, v.current]).toEqual([
      "running",
      false,
      [],
      "plan_unknown",
      "Kitchen",
    ]);
  });

  it("AC-145: a new run start after a result replaces all of the old run (no mixed rows)", () => {
    const v = view([...completedRun, plan(L - 2, [16], L - 1), vac(L, "cleaning")]);
    expect([v.phase, names(v), v.done_count]).toEqual(["running", ["Dining room"], 0]);
  });
});

describe("replaying the history with launch (AC-166)", () => {
  it("AC-166: replaying the same events in one pass gives the same view as event by event", () => {
    const events = [...completedRun, launch(L, [16, 17]), clock(L + 30)];
    expect(view(events)).toEqual(
      selectRunView(events.reduce((state, event) => reduce(state, event), createRunState())),
    );
  });

  it("AC-166: a clock event before launch changes nothing", () => {
    const v = view([...completedRun, clock(L - 10), launch(L, [16])]);
    expect(v.phase).toBe("starting");
  });
});
