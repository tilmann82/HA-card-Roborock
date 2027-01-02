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
 * v0.3.2, increment 14g (ADR 0006 addendum V-1, "Rückfall ohne Plan"; AC-77, AC-80, AC-141, AC-153):
 * a run without an assigned plan shows NO room rows; `current` is the room of the last real report;
 * no room is ever "done" there. The run ends as `ended` ("Lauf beendet") only over returning -> docked,
 * every other end stays `aborted`. `RunView.started_at` is the server time of the run start (or null).
 */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
  { id: 17, name: "Bathroom" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const job = (segments: number[]): Job => ({ map_flag: 0, started_at: T - 5, repeat: 1, segments });
const plan = (segments: number[], at = T - 4): RunEvent => ({
  type: "plan",
  at,
  job: job(segments),
  map_flag: 0,
  rooms: ROOMS,
});

/** Docked robot, run start at T, no plan. */
const noPlan: RunEvent[] = [vac(T - 100, "docked"), vac(T, "cleaning")];
/** Docked robot, plan Kitchen and Hallway, run start at T. */
const withPlan: RunEvent[] = [vac(T - 100, "docked"), plan([22, 19]), vac(T, "cleaning")];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
/** A docked run ends 360 s after its first `docked` (ADR 0010, AC-322): lets the resume window expire. */
const afterWindow = (events: readonly RunEvent[]): RunEvent[] => [
  ...events,
  { type: "clock", at: (events.at(-1)?.at ?? 0) + 360 },
];

describe("a run without plan shows no room rows (AC-77, AC-80)", () => {
  it("AC-77: rooms reported without a plan do not appear as rows", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen"), room(T + 30, "Hallway")]);

    expect(v.rows).toEqual([]);
  });

  it("AC-77: there is no room count and no done count without a plan", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen"), room(T + 30, "Hallway")]);

    expect([v.has_plan, v.total, v.done_count]).toEqual([false, 0, 0]);
  });

  it("AC-77: the hint says that the job is not known", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen")]);

    expect(v.notice).toBe("plan_unknown");
  });

  it("AC-77: the active room is the room of the last real report", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen"), room(T + 30, "Hallway")]);

    expect(v.current).toBe("Hallway");
  });

  it("AC-77: a room that was left is not done, a room reported again is only the active room", () => {
    const v = view([
      ...noPlan,
      room(T + 10, "Kitchen"),
      room(T + 30, "Hallway"),
      room(T + 50, "Kitchen"),
    ]);

    expect([v.current, v.rows, v.done_count]).toEqual(["Kitchen", [], 0]);
  });

  it("AC-77: before the first real room report there is no active room and the run is waiting (AC-147)", () => {
    const v = view(noPlan);

    expect([v.current, v.rows, v.waiting]).toEqual([null, [], true]);
  });

  it("AC-77: after the first real room report the run is no longer waiting", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen")]);

    expect(v.waiting).toBe(false);
  });

  it("AC-77: a plan dropped by the whole-cleaning status leaves no rows and keeps the reported room", () => {
    const v = view([...withPlan, room(T + 10, "Kitchen"), status(T + 20, "cleaning")]);

    expect([v.has_plan, v.rows, v.current, v.notice]).toEqual([
      false,
      [],
      "Kitchen",
      "plan_unknown",
    ]);
  });

  it("AC-80: a run whose plan is never assigned shows no rows for any number of reported rooms", () => {
    const v = view([
      ...noPlan,
      room(T + 10, "Kitchen"),
      room(T + 20, "Hallway"),
      room(T + 30, "Dining room"),
      room(T + 40, "Bathroom"),
    ]);

    expect([v.rows.length, v.current]).toEqual([0, "Bathroom"]);
  });

  it("AC-141: a plan that arrives late still replays the rooms reported without plan", () => {
    const v = view([
      ...noPlan,
      room(T + 10, "Kitchen"),
      room(T + 30, "Hallway"),
      plan([22, 19], T + 31),
    ]);

    expect(v.rows.map((row) => [row.name, row.status])).toEqual([
      ["Hallway", "running"],
      ["Kitchen", "done"],
    ]);
  });
});

describe("the end of a run without plan (AC-153)", () => {
  it("AC-153: returning then docked ends the run as `ended`, not as `completed`", () => {
    const v = view(
      afterWindow([
        ...noPlan,
        room(T + 10, "Kitchen"),
        vac(T + 40, "returning"),
        vac(T + 43, "docked"),
      ]),
    );

    expect(v.phase).toBe("ended");
  });

  it("AC-153: the 43 s scenario without any room report also ends as `ended` with the unknown-plan hint", () => {
    const v = view(afterWindow([...noPlan, vac(T + 40, "returning"), vac(T + 43, "docked")]));

    expect([v.phase, v.notice, v.rows]).toEqual(["ended", "plan_unknown", []]);
  });

  it("AC-153: the ended run has no active room and no row marked done", () => {
    const v = view(
      afterWindow([
        ...noPlan,
        room(T + 10, "Kitchen"),
        vac(T + 40, "returning"),
        vac(T + 43, "docked"),
      ]),
    );

    expect([v.current, v.rows, v.done_count]).toEqual([null, [], 0]);
  });

  it.each([
    ["stop with idle", [vac(T + 20, "idle")]],
    ["paused then docked", [vac(T + 20, "paused"), vac(T + 30, "docked")]],
    ["paused then idle", [vac(T + 20, "paused"), vac(T + 30, "idle")]],
    ["docked without returning", [vac(T + 20, "docked")]],
    ["returning then idle", [vac(T + 20, "returning"), vac(T + 30, "idle")]],
    ["error then docked", [vac(T + 20, "error"), vac(T + 30, "docked")]],
  ])("AC-153: %s ends the run as `aborted`", (_name, ending) => {
    const v = view(afterWindow([...noPlan, room(T + 10, "Kitchen"), ...ending]));

    expect(v.phase).toBe("aborted");
  });

  it("AC-153: paused, returning, then docked is a regular end and gives `ended`", () => {
    const v = view(
      afterWindow([
        ...noPlan,
        room(T + 10, "Kitchen"),
        vac(T + 20, "paused"),
        vac(T + 25, "cleaning"),
        vac(T + 40, "returning"),
        vac(T + 43, "docked"),
      ]),
    );

    expect(v.phase).toBe("ended");
  });

  it("AC-153: a run with a plan that completes regularly is still `completed`", () => {
    const v = view(
      afterWindow([
        ...withPlan,
        room(T + 10, "Kitchen"),
        room(T + 30, "Hallway"),
        vac(T + 60, "returning"),
        vac(T + 63, "docked"),
      ]),
    );

    expect(v.phase).toBe("completed");
  });

  it("AC-153: a run with a plan and an open room that ends over returning stays `aborted`", () => {
    const v = view(
      afterWindow([
        ...withPlan,
        room(T + 10, "Kitchen"),
        vac(T + 60, "returning"),
        vac(T + 63, "docked"),
      ]),
    );

    expect(v.phase).toBe("aborted");
  });

  it("AC-154: the ended result stays after the robot charges and the room sensor changes", () => {
    const v = view([
      ...noPlan,
      room(T + 10, "Kitchen"),
      vac(T + 40, "returning"),
      vac(T + 43, "docked"),
      { type: "clock", at: T + 43 + 360 },
      room(T + 500, null),
      room(T + 510, "Hallway"),
    ]);

    expect([v.phase, v.rows, v.current]).toEqual(["ended", [], null]);
  });
});

describe("the start of the run in the view (AC-159, ADR V-3)", () => {
  it("AC-159: there is no start time without a run", () => {
    expect(selectRunView(createRunState()).started_at).toBeNull();
  });

  it("AC-159: an active run without plan carries its run start", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen")]);

    expect(v.started_at).toBe(T);
  });

  it("AC-159: an active run with plan carries its run start", () => {
    const v = view(withPlan);

    expect(v.started_at).toBe(T);
  });

  it("AC-159: an ended run keeps its run start", () => {
    const v = view(afterWindow([...noPlan, vac(T + 40, "returning"), vac(T + 43, "docked")]));

    expect(v.started_at).toBe(T);
  });

  it("AC-159: an aborted run with plan keeps its run start", () => {
    const v = view([...withPlan, vac(T + 20, "idle")]);

    expect(v.started_at).toBe(T);
  });

  it("AC-159: a later run replaces the run start", () => {
    const v = view([...noPlan, vac(T + 20, "idle"), vac(T + 500, "cleaning")]);

    expect(v.started_at).toBe(T + 500);
  });
});
