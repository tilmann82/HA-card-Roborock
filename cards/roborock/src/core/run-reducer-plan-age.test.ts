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
 * v0.4.4, increment 21a (ADR 0010 AF-3; AC-317 to AC-320, AC-336): the plan age counts up to 600 s
 * after the plan time P (`job.started_at`); the 30 s lead before P and the "other run began"
 * exclusion stay as they are.
 */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const clock = (at: number): RunEvent => ({ type: "clock", at });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const job = (startedAt: number): Job => ({
  map_flag: 0,
  started_at: startedAt,
  repeat: 1,
  segments: [22, 19, 16],
});
const plan = (startedAt: number): RunEvent => ({
  type: "plan",
  at: startedAt + 1,
  job: job(startedAt),
  map_flag: 0,
  rooms: ROOMS,
});

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));

describe("plan age up to 600 s (AC-317, AC-318, AC-336)", () => {
  it("AC-317: a run that begins 152 s after the plan (mop wash first) gets the plan with 3 rooms", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan(T),
      status(T + 1, "washing_the_mop"),
      status(T + 152, "charging"),
      vac(T + 152, "cleaning"),
      status(T + 153, "segment_cleaning"),
    ]);

    expect([v.has_plan, v.rows.length, v.notice]).toEqual([true, 3, null]);
  });

  it("AC-336: a run that begins exactly 600 s after the plan gets the plan", () => {
    const v = view([vac(T - 100, "docked"), plan(T), vac(T + 600, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-336: a run that begins 601 s after the plan gets no plan", () => {
    const v = view([vac(T - 100, "docked"), plan(T), vac(T + 601, "cleaning")]);

    expect([v.has_plan, v.notice]).toEqual([false, "plan_unknown"]);
  });

  it("AC-318: a run that begins 700 s after the plan falls back to the unknown-job notice", () => {
    const v = view([vac(T - 100, "docked"), plan(T), vac(T + 700, "cleaning")]);

    expect([v.has_plan, v.rows, v.notice]).toEqual([false, [], "plan_unknown"]);
  });

  it("AC-336: the 30 s tolerance before the plan time stays (30 s accepted, 31 s rejected)", () => {
    const accepted = view([vac(T - 100, "docked"), plan(T + 30), vac(T, "cleaning")]);
    const rejected = view([vac(T - 100, "docked"), plan(T + 31), vac(T, "cleaning")]);

    expect([accepted.has_plan, rejected.has_plan]).toEqual([true, false]);
  });
});

describe("another run between plan and run start (AC-319)", () => {
  it("AC-319: a foreign run that began after the plan blocks the plan for the later run within 600 s", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan(T),
      vac(T + 10, "cleaning"),
      vac(T + 100, "docked"),
      clock(T + 100 + 360),
      vac(T + 500, "cleaning"),
    ]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-319: a resume within the window is no other run, the run keeps its plan", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan(T),
      vac(T + 10, "cleaning"),
      vac(T + 100, "docked"),
      vac(T + 300, "cleaning"),
    ]);

    expect([v.has_plan, v.rows.length, v.started_at]).toEqual([true, 3, T + 10]);
  });

  it("AC-319: the first run after the plan still gets it when the later run is excluded", () => {
    const v = view([vac(T - 100, "docked"), plan(T), vac(T + 10, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });
});

describe("own start whose wait expired before the run begins (AC-320)", () => {
  it("AC-320: a run that begins 200 s after the own start (wait ended) still gets the plan", () => {
    const L = T;
    const v = view([
      vac(L - 100, "docked"),
      status(L - 100, "charging"),
      { type: "launch", at: L, job: job(L - 2), rooms: ROOMS, status_before: "charging" },
      plan(L - 2),
      clock(L + 100),
      vac(L + 200, "cleaning"),
      status(L + 201, "segment_cleaning"),
    ]);

    expect([v.phase, v.has_plan, v.rows.length]).toEqual(["running", true, 3]);
  });
});
