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
 * v0.4.3, increment 21b (ADR 0010 E-5 and AF-7; AC-341, reducer part): a new start from the card
 * while a run is suspended ends the suspended run (`launch` at once, `plan` only when the written job
 * is new: started_at >= since - 30 and started_at > run start + 30), and the next `cleaning` begins a
 * new run with the new plan. Everything else keeps the continuation rule of AC-321.
 */
const T = 100_000;
/** First `docked` of the suspension. */
const D = T + 860;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const jobOf = (startedAt: number, segments: number[], overrides: Partial<Job> = {}): Job => ({
  map_flag: 0,
  started_at: startedAt,
  repeat: 1,
  segments,
  ...overrides,
});
const plan = (at: number, job: Job | null, mapFlag: number | null = 0): RunEvent => ({
  type: "plan",
  at,
  job,
  map_flag: mapFlag,
  rooms: ROOMS,
});
const launch = (at: number, job: Job | null): RunEvent => ({
  type: "launch",
  at,
  job,
  rooms: ROOMS,
});

/** Plan A (Kitchen, Hallway) written at T - 5, run starts at T, both rooms visited. */
const planA = (): RunEvent => plan(T - 4, jobOf(T - 5, [22, 19]));
const runA = (): RunEvent[] => [
  vac(T - 100, "docked"),
  planA(),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
  room(T + 10, "Kitchen"),
  room(T + 400, "Hallway"),
];
/** Run A returns and docks at D: suspended. */
const suspendedA = (): RunEvent[] => [...runA(), vac(D - 60, "returning"), vac(D, "docked")];
/** Plan B (Dining room only) written 115 s into the suspension. */
const jobB = (): Job => jobOf(D + 115, [16]);

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const rowsOf = (v: RunView): string[] => v.rows.map((row) => `${row.name}:${row.status}`);

describe("new plan written during the suspension (AC-341, AF-7)", () => {
  it("AC-341: plan B written during the suspension ends run A as completed", () => {
    const v = view([...suspendedA(), plan(D + 120, jobB())]);

    expect([v.phase, rowsOf(v)]).toEqual(["completed", ["Kitchen:done", "Hallway:done"]]);
  });

  it("AC-341: the following cleaning begins a new run with plan B, room 3 open, nothing from run A", () => {
    const v = view([...suspendedA(), plan(D + 120, jobB()), vac(D + 200, "cleaning")]);

    expect([v.phase, v.has_plan, v.started_at, rowsOf(v)]).toEqual([
      "running",
      true,
      D + 200,
      ["Dining room:open"],
    ]);
  });

  it("AC-341: the new run follows plan B, room 3 runs after its first report", () => {
    const v = view([
      ...suspendedA(),
      plan(D + 120, jobB()),
      vac(D + 200, "cleaning"),
      room(D + 230, "Dining room"),
    ]);

    expect(rowsOf(v)).toEqual(["Dining room:running"]);
  });

  it("AC-341: a suspended run without plan is ended by a new plan as well", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      room(T + 10, "Kitchen"),
      vac(D - 60, "returning"),
      vac(D, "docked"),
      plan(D + 120, jobB()),
    ]);

    expect([v.phase, v.has_plan]).toEqual(["ended", false]);
  });

  it("AC-341: after a run without plan the next cleaning begins a run with plan B", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      vac(D - 60, "returning"),
      vac(D, "docked"),
      plan(D + 120, jobB()),
      vac(D + 200, "cleaning"),
    ]);

    expect([v.has_plan, rowsOf(v)]).toEqual([true, ["Dining room:open"]]);
  });

  it("AC-341: a new job on another map also ends the suspended run", () => {
    const v = view([...suspendedA(), plan(D + 120, jobOf(D + 115, [16], { map_flag: 1 }), 1)]);

    expect(v.phase).toBe("completed");
  });

  it("AC-341: plan B during a suspension that began with docked (no return) ends the run as aborted", () => {
    const v = view([
      ...runA().slice(0, 4),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      plan(T + 200, jobOf(T + 190, [16])),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["Kitchen:open", "Hallway:open"]]);
  });
});

describe("plan events that do not end the suspension (AC-321, AC-141, AF-7)", () => {
  it("AC-321: a repeated plan of the old job (map change, room list, HA restart) changes nothing", () => {
    const v = view([
      ...suspendedA(),
      plan(D + 100, jobOf(T - 5, [22, 19])),
      vac(D + 150, "cleaning"),
    ]);

    expect([v.phase, v.started_at, rowsOf(v)]).toEqual([
      "running",
      T,
      ["Hallway:running", "Kitchen:done"],
    ]);
  });

  it("AC-321: a plan with job null (helper cleared) does not end the suspension", () => {
    const v = view([...suspendedA(), plan(D + 100, null), vac(D + 150, "cleaning")]);

    expect([v.phase, v.started_at, v.has_plan]).toEqual(["running", T, true]);
  });

  it("AC-321: a plan without selected map does not end the suspension", () => {
    const v = view([...suspendedA(), plan(D + 100, jobOf(T - 5, [22, 19]), null)]);

    expect(v.phase).toBe("running");
  });

  it("AC-341: a job written exactly 30 s before the suspension ends the run (limit inclusive)", () => {
    const v = view([...suspendedA(), plan(D + 1, jobOf(D - 30, [16]))]);

    expect(v.phase).toBe("completed");
  });

  it("AC-341: a job written 31 s before the suspension does not end the run", () => {
    const v = view([...suspendedA(), plan(D + 1, jobOf(D - 31, [16]))]);

    expect(v.phase).toBe("running");
  });

  it("AC-141: a job written 30 s after a short run began is a late plan, it does not end the suspension", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      vac(T + 20, "docked"),
      plan(T + 31, jobOf(T + 30, [22, 19])),
    ]);

    expect([v.phase, v.has_plan, rowsOf(v)]).toEqual([
      "running",
      true,
      ["Kitchen:open", "Hallway:open"],
    ]);
  });

  it("AC-341: a job written 31 s after a short run began ends the suspended run", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      vac(T + 20, "docked"),
      plan(T + 32, jobOf(T + 31, [22, 19])),
    ]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-141: a new job in an active run that is not suspended changes nothing", () => {
    const v = view([...runA(), plan(T + 450, jobOf(T + 440, [16]))]);

    expect([v.phase, rowsOf(v)]).toEqual(["running", ["Hallway:running", "Kitchen:done"]]);
  });

  it("AC-141: a new job in an active run without plan does not end it", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      room(T + 10, "Kitchen"),
      plan(T + 450, jobOf(T + 440, [16])),
    ]);

    expect(v.phase).toBe("running");
  });
});

describe("own launch during the suspension (AC-341, E-5)", () => {
  it("AC-341: launch ends run A and shows the starting phase with the rows of plan B", () => {
    const v = view([...suspendedA(), launch(D + 120, jobB())]);

    expect([v.phase, v.has_plan, rowsOf(v)]).toEqual(["starting", true, ["Dining room:open"]]);
  });

  it("AC-341: launch without helper ends run A and shows waiting without rows", () => {
    const v = view([...suspendedA(), launch(D + 120, null)]);

    expect([v.phase, v.has_plan, v.notice]).toEqual(["starting", false, "plan_unknown"]);
  });

  it("AC-341: after launch and plan B the next cleaning begins a run with plan B only", () => {
    const v = view([
      ...suspendedA(),
      plan(D + 119, jobB()),
      launch(D + 120, jobB()),
      vac(D + 200, "cleaning"),
    ]);

    expect([v.phase, v.started_at, rowsOf(v)]).toEqual(["running", D + 200, ["Dining room:open"]]);
  });

  it("AC-341: plan before launch and launch before plan give the same view at the next cleaning", () => {
    const planFirst = view([
      ...suspendedA(),
      plan(D + 120, jobB()),
      launch(D + 120, jobB()),
      vac(D + 200, "cleaning"),
    ]);
    const launchFirst = view([
      ...suspendedA(),
      launch(D + 120, jobB()),
      plan(D + 120, jobB()),
      vac(D + 200, "cleaning"),
    ]);

    expect(launchFirst).toEqual(planFirst);
  });

  it("AC-341: plan before launch and launch before plan give the same starting view", () => {
    const planFirst = view([...suspendedA(), plan(D + 120, jobB()), launch(D + 120, jobB())]);
    const launchFirst = view([...suspendedA(), launch(D + 120, jobB()), plan(D + 120, jobB())]);

    expect(launchFirst).toEqual(planFirst);
  });

  it("AC-341: without helper the next cleaning begins a new run without plan, not a continuation", () => {
    const v = view([...suspendedA(), launch(D + 120, null), vac(D + 200, "cleaning")]);

    expect([v.phase, v.has_plan, v.started_at]).toEqual(["running", false, D + 200]);
  });

  it("AC-166: a launch during an active run that is not suspended leaves the run as it is", () => {
    const v = view([...runA(), launch(T + 450, jobB())]);

    expect([v.phase, rowsOf(v)]).toEqual(["running", ["Hallway:running", "Kitchen:done"]]);
  });
});
