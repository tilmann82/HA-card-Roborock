import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.3.3, increment 14p (ADR 0006 addendum W-2; AC-167, AC-173, AC-174, AC-176, AC-78, AC-150):
 * the status rule F-8 (status `cleaning` drops the plan) applies only to room plans. A plan with the
 * whole home marker survives the status `cleaning` that `vacuum.start` causes. `RunView.whole_home`
 * is true for such a plan (waiting, run, result) and false for a room plan, a run without plan and
 * the empty view. Sorting and counting are unchanged. Room list: A (1), B (2), C (3), D (4).
 */
const T = 100_000;
const ROOMS = [
  { id: 1, name: "A" },
  { id: 2, name: "B" },
  { id: 3, name: "C" },
  { id: 4, name: "D" },
];
const ALL = [1, 2, 3, 4];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const jobOf = (segments: number[], wholeHome: boolean): Job => ({
  map_flag: 0,
  started_at: T - 5,
  repeat: 1,
  segments,
  ...(wholeHome ? { whole_home: true } : {}),
});
const plan = (segments: number[], wholeHome: boolean, at = T - 4): RunEvent => ({
  type: "plan",
  at,
  job: jobOf(segments, wholeHome),
  map_flag: 0,
  rooms: ROOMS,
});
const launch = (segments: number[] | null, wholeHome: boolean): RunEvent => ({
  type: "launch",
  at: T - 2,
  job: segments === null ? null : jobOf(segments, wholeHome),
  rooms: ROOMS,
});

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const names = (v: RunView): string[] => v.rows.map((row) => row.name);

/** The device sequence of `vacuum.start`: state `cleaning` and status `cleaning` (G-3e). */
const startedWithStatus = (wholeHome: boolean): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(ALL, wholeHome),
  vac(T, "cleaning"),
  status(T + 1, "cleaning"),
];

describe("status rule F-8 only for room plans (AC-78, AC-173)", () => {
  it("AC-173: a whole home plan survives the status cleaning after the run start", () => {
    expect(view(startedWithStatus(true)).has_plan).toBe(true);
  });

  it("AC-173: a whole home plan survives the status cleaning before the run start", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan(ALL, true),
      status(T - 1, "cleaning"),
      vac(T, "cleaning"),
    ]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-173: a whole home plan keeps all rooms open after the status cleaning", () => {
    const v = view(startedWithStatus(true));

    expect([v.total, v.rows.map((row) => row.status)]).toEqual([
      4,
      ["open", "open", "open", "open"],
    ]);
  });

  it("AC-173: a whole home plan arriving late is adopted after the status cleaning", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      status(T + 1, "cleaning"),
      room(T + 3, "B"),
      plan(ALL, true, T + 5),
    ]);

    expect([v.has_plan, v.whole_home]).toEqual([true, true]);
  });

  it("AC-141: a whole home plan arriving late replays the rooms reported before", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      status(T + 1, "cleaning"),
      room(T + 3, "B"),
      plan(ALL, true, T + 5),
    ]);

    expect(v.rows.map((row) => `${row.name}:${row.status}`)).toEqual([
      "B:running",
      "A:open",
      "C:open",
      "D:open",
    ]);
  });

  it("AC-78: a room plan is still dropped by the status cleaning", () => {
    expect(view(startedWithStatus(false)).has_plan).toBe(false);
  });

  it("AC-78: a room plan with all rooms is still dropped by the status cleaning", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan(ALL, false),
      status(T - 1, "cleaning"),
      vac(T, "cleaning"),
    ]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-78: a whole home plan still needs the age limits of the helper job", () => {
    const stale: RunEvent = {
      type: "plan",
      at: T - 4,
      job: { ...jobOf(ALL, true), started_at: T - 601 },
      map_flag: 0,
      rooms: ROOMS,
    };

    expect(view([vac(T - 100, "docked"), stale, vac(T, "cleaning")]).has_plan).toBe(false);
  });
});

describe("RunView.whole_home (AC-173, AC-176)", () => {
  it("AC-173: is true while a whole home run is running", () => {
    expect(view([...startedWithStatus(true), room(T + 10, "A")]).whole_home).toBe(true);
  });

  it("AC-173: is true while a whole home run is waiting for the first room", () => {
    const v = view(startedWithStatus(true));

    expect([v.phase, v.waiting, v.whole_home]).toEqual(["running", true, true]);
  });

  it("AC-173: is true in the result of a completed whole home run", () => {
    const v = view([
      ...startedWithStatus(true),
      room(T + 10, "A"),
      room(T + 20, "B"),
      room(T + 30, "C"),
      room(T + 40, "D"),
      vac(T + 60, "returning"),
      vac(T + 70, "docked"),
      { type: "clock", at: T + 70 + 360 },
    ]);

    expect([v.phase, v.whole_home]).toEqual(["completed", true]);
  });

  it("AC-173: is true in the result of an aborted whole home run", () => {
    const v = view([...startedWithStatus(true), room(T + 10, "A"), vac(T + 40, "idle")]);

    expect([v.phase, v.whole_home]).toEqual(["aborted", true]);
  });

  it("AC-168: is true in the starting state of an own whole home launch", () => {
    const v = view([vac(T - 100, "docked"), launch(ALL, true)]);

    expect([v.phase, v.whole_home, v.total]).toEqual(["starting", true, 4]);
  });

  it("AC-173: is false in the starting state of an own room launch", () => {
    const v = view([vac(T - 100, "docked"), launch([1, 2], false)]);

    expect([v.phase, v.whole_home]).toEqual(["starting", false]);
  });

  it("AC-173: is false in the starting state of a launch without job", () => {
    const v = view([vac(T - 100, "docked"), launch(null, false)]);

    expect([v.phase, v.whole_home]).toEqual(["starting", false]);
  });

  it("AC-173: is false for a room plan with all rooms of the map", () => {
    const v = view([vac(T - 100, "docked"), plan(ALL, false), vac(T, "cleaning")]);

    expect([v.has_plan, v.whole_home]).toEqual([true, false]);
  });

  it("AC-173: is false for a room plan with some rooms", () => {
    const v = view([vac(T - 100, "docked"), plan([1, 3], false), vac(T, "cleaning")]);

    expect(v.whole_home).toBe(false);
  });

  it("AC-176: is false for a run without any job", () => {
    const v = view([vac(T - 100, "docked"), vac(T, "cleaning"), status(T + 1, "cleaning")]);

    expect([v.has_plan, v.whole_home]).toEqual([false, false]);
  });

  it("AC-176: is false for a run whose room plan was dropped by the status", () => {
    expect(view(startedWithStatus(false)).whole_home).toBe(false);
  });

  it("AC-176: a second run within the age limit is not marked because another run began before", () => {
    const v = view([
      ...startedWithStatus(true),
      vac(T + 30, "idle"),
      vac(T + 60, "cleaning"),
      room(T + 70, "A"),
    ]);

    expect([v.has_plan, v.whole_home]).toEqual([false, false]);
  });

  it("AC-173: is false for a whole home launch whose rooms are unknown", () => {
    const v = view([vac(T - 100, "docked"), launch([9], true)]);

    expect([v.phase, v.has_plan, v.whole_home]).toEqual(["starting", false, false]);
  });

  it("AC-176: is false in the empty view", () => {
    expect(selectRunView(createRunState()).whole_home).toBe(false);
  });

  it("AC-176: a run after a whole home run without matching job is not marked", () => {
    const v = view([
      ...startedWithStatus(true),
      vac(T + 70, "idle"),
      vac(T + 1000, "cleaning"),
      room(T + 1010, "A"),
    ]);

    expect([v.has_plan, v.whole_home]).toEqual([false, false]);
  });
});

describe("order and count of a whole home plan (AC-174, AC-150)", () => {
  it("AC-174: after C and A the order is A running, B and D open, C done", () => {
    const v = view([...startedWithStatus(true), room(T + 10, "C"), room(T + 30, "A")]);

    expect(v.rows).toEqual([
      { segment_id: 1, name: "A", status: "running" },
      { segment_id: 2, name: "B", status: "open" },
      { segment_id: 4, name: "D", status: "open" },
      { segment_id: 3, name: "C", status: "done" },
    ]);
  });

  it("AC-174: after C and A one of four is done", () => {
    const v = view([...startedWithStatus(true), room(T + 10, "C"), room(T + 30, "A")]);

    expect([v.done_count, v.total]).toEqual([1, 4]);
  });

  it("AC-150: the done rooms of a completed whole home run are in room list order", () => {
    const v = view([
      ...startedWithStatus(true),
      room(T + 10, "D"),
      room(T + 20, "B"),
      room(T + 30, "C"),
      room(T + 40, "A"),
      vac(T + 60, "returning"),
      vac(T + 70, "docked"),
      { type: "clock", at: T + 70 + 360 },
    ]);

    expect(names(v)).toEqual(["A", "B", "C", "D"]);
  });

  it("AC-174: the rows carry no position or hint", () => {
    const v = view([...startedWithStatus(true), room(T + 10, "C")]);

    expect(Object.keys(v.rows[0] ?? {}).sort()).toEqual(["name", "segment_id", "status"]);
  });
});
