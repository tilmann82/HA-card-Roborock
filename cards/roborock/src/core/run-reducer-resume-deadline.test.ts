import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  nextDeadline,
  RESUME_WINDOW_SECONDS,
  type RunEvent,
  type RunState,
  reduce,
  resumeDeadline,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.4.3, increment 21d, review round 1 (AC-335): `resumeDeadline(state)` is the end of the resume window
 * of a suspended run, or null. The controller gives the timer tolerance only when the next deadline is the
 * resume deadline (`nextDeadline(state) === resumeDeadline(state)`); the prior deadline (85 s) and the
 * start deadline of an own launch stay exact. The result must not depend on what the view shows
 * (a held result, a starting view) or on the vacuum state at the dock.
 */
const T = 100_000;
const D = T + 860;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const clock = (at: number): RunEvent => ({ type: "clock", at });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const job: Job = { map_flag: 0, started_at: T - 5, repeat: 1, segments: [22, 19] };
const plan: RunEvent = { type: "plan", at: T - 4, job, map_flag: 0, rooms: ROOMS };
const launch = (at: number): RunEvent => ({
  type: "launch",
  at,
  job: null,
  rooms: [],
  status_before: null,
});

const play = (events: readonly RunEvent[]): RunState =>
  events.reduce((state, event) => reduce(state, event), createRunState());

/** Run with plan, both rooms visited, regular drive home: suspended since D. */
const suspended = (): RunEvent[] => [
  vac(T - 100, "docked"),
  plan,
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
  room(T + 10, "Kitchen"),
  room(T + 400, "Hallway"),
  vac(D - 60, "returning"),
  vac(D, "docked"),
];

/** Run with plan that ended at D by the drive home (`returning_home`, AC-342). */
const homeEnd = (): RunEvent[] => [
  vac(T - 100, "docked"),
  plan,
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
  room(T + 10, "Kitchen"),
  room(T + 400, "Hallway"),
  vac(D - 60, "returning"),
  status(D - 60, "returning_home"),
  vac(D, "docked"),
  status(D, "washing_the_mop"),
];

describe("resumeDeadline: no suspension (AC-335)", () => {
  it("AC-335: is null for an empty state", () => {
    expect(resumeDeadline(createRunState())).toBeNull();
  });

  it("AC-335: is null while the run is cleaning", () => {
    const state = play(suspended().slice(0, 6));

    expect(resumeDeadline(state)).toBeNull();
  });

  it("AC-335: is null while the prior deadline is open, although nextDeadline is not", () => {
    const state = play([
      vac(T - 100, "docked"),
      room(T - 50, "Kitchen"),
      plan,
      vac(T, "cleaning"),
      status(T + 1, "segment_cleaning"),
    ]);

    expect([nextDeadline(state) !== null, resumeDeadline(state)]).toEqual([true, null]);
  });

  it("AC-335: is null while only an own launch waits for the start", () => {
    const state = play([vac(T - 100, "docked"), launch(T)]);

    expect([nextDeadline(state) !== null, resumeDeadline(state)]).toEqual([true, null]);
  });
});

describe("resumeDeadline: the suspension (AC-335, AC-322)", () => {
  it("AC-335: is the end of the window, D + 360, in a suspension", () => {
    expect(resumeDeadline(play(suspended()))).toBe(D + RESUME_WINDOW_SECONDS);
  });

  it("AC-335: in a suspension it is the next deadline", () => {
    const state = play(suspended());

    expect(nextDeadline(state)).toBe(resumeDeadline(state));
  });

  it("AC-335: stays D + 360 when the robot reports idle at the dock (AC-338)", () => {
    const state = play([...suspended(), vac(D + 100, "idle")]);

    expect(resumeDeadline(state)).toBe(D + RESUME_WINDOW_SECONDS);
  });

  it("AC-335: stays D + 360 when the robot reports an error at the dock (AC-338)", () => {
    const state = play([...suspended(), vac(D + 100, "error")]);

    expect(resumeDeadline(state)).toBe(D + RESUME_WINDOW_SECONDS);
  });

  it("AC-335: is null once the run resumed", () => {
    const state = play([...suspended(), vac(D + 200, "cleaning")]);

    expect(resumeDeadline(state)).toBeNull();
  });

  it("AC-335: is null once the window ended the run", () => {
    const state = play([...suspended(), clock(D + RESUME_WINDOW_SECONDS)]);

    expect(resumeDeadline(state)).toBeNull();
  });

  it("AC-327: is null once the card ended the suspended run", () => {
    const state = play([...suspended(), { type: "card_end", at: D + 100 }]);

    expect(resumeDeadline(state)).toBeNull();
  });

  it("AC-341: is null once an own launch ended the suspended run, the launch deadline stays next", () => {
    const state = play([...suspended(), launch(D + 100)]);

    expect([resumeDeadline(state), nextDeadline(state) !== null]).toEqual([null, true]);
  });
});

describe("resumeDeadline: independent of the shown result (AC-335, AC-344)", () => {
  /** The home end at D stands as result; the next run has no plan and is suspended since D2. */
  const D2 = D + 250;
  const secondRun = (): RunEvent[] => [
    ...homeEnd(),
    vac(D + 120, "cleaning"),
    status(D + 121, "segment_cleaning"),
    vac(D + 200, "returning"),
    vac(D2, "docked"),
  ];

  it("AC-335: the suspended run behind a held result has its own window", () => {
    expect(resumeDeadline(play(secondRun()))).toBe(D2 + RESUME_WINDOW_SECONDS);
  });

  it("AC-335: behind a held result the resume deadline is the next deadline", () => {
    const state = play(secondRun());

    expect(nextDeadline(state)).toBe(resumeDeadline(state));
  });

  it("AC-335: after the home end itself there is no window", () => {
    expect(resumeDeadline(play(homeEnd()))).toBeNull();
  });
});
