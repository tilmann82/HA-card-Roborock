import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import type { Room } from "./rooms";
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
 * v0.3.2, increment 14g (ADR 0006 addendum V-4; AC-68, AC-140, AC-150, AC-151): `selectRunView` sorts
 * the rows: running first, then open, then done; inside each group in room list order (stable). The
 * state keeps the room list order, so the assignment of same-named rooms (AC-140) does not depend on it.
 * Room list: Kitchen (22), Hallway (19), Dining room (16), Bathroom (17).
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
const job = (segments: number[]): Job => ({ map_flag: 0, started_at: T - 5, repeat: 1, segments });
const plan = (segments: number[], rooms: readonly Room[] = ROOMS): RunEvent => ({
  type: "plan",
  at: T - 4,
  job: job(segments),
  map_flag: 0,
  rooms,
});

const begin = (segments: number[], rooms: readonly Room[] = ROOMS): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(segments, rooms),
  vac(T, "cleaning"),
];
/** Reports every name in turn, 20 s apart, starting 10 s after the run start. */
const visit = (...names: string[]): RunEvent[] =>
  names.map((name, i) => room(T + 10 + i * 20, name));

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const names = (v: RunView): string[] => v.rows.map((row) => row.name);
const ids = (v: RunView): Array<number | null> => v.rows.map((row) => row.segment_id);

describe("rows are sorted running, open, done (AC-150)", () => {
  it("AC-150: rooms that were not visited yet stay in room list order", () => {
    const v = view(begin([17, 22, 19]));

    expect(names(v)).toEqual(["Kitchen", "Hallway", "Bathroom"]);
  });

  it("AC-150: the example of the spec: Kitchen, Hallway, Bathroom with Hallway running gives Hallway, Bathroom, Kitchen", () => {
    const v = view([...begin([22, 19, 17]), ...visit("Kitchen", "Hallway")]);

    expect(names(v)).toEqual(["Hallway", "Bathroom", "Kitchen"]);
  });

  it("AC-150: when the running room changes to done and the next one runs, the order is Bathroom, Kitchen, Hallway", () => {
    const v = view([...begin([22, 19, 17]), ...visit("Kitchen", "Hallway", "Bathroom")]);

    expect(names(v)).toEqual(["Bathroom", "Kitchen", "Hallway"]);
  });

  it("AC-150: running room first, open rooms in room list order, done rooms in room list order", () => {
    const v = view([...begin([22, 19, 16, 17]), ...visit("Hallway", "Bathroom")]);

    expect(names(v)).toEqual(["Bathroom", "Kitchen", "Dining room", "Hallway"]);
  });

  it("AC-150: at most one row is running and it is the first row", () => {
    const v = view([...begin([22, 19, 16, 17]), ...visit("Hallway", "Bathroom", "Kitchen")]);

    expect(v.rows.map((row) => row.status)).toEqual(["running", "open", "done", "done"]);
  });

  it("AC-150: the done rooms of a completed run are in room list order", () => {
    const v = view([
      ...begin([22, 19, 17]),
      ...visit("Bathroom", "Kitchen", "Hallway"),
      vac(T + 100, "returning"),
      vac(T + 103, "docked"),
      { type: "clock", at: T + 103 + 360 },
    ]);

    expect([v.phase, names(v)]).toEqual(["completed", ["Kitchen", "Hallway", "Bathroom"]]);
  });

  it("AC-150: an aborted run lists the reopened room and the open rooms before the done rooms", () => {
    const v = view([...begin([22, 19, 17]), ...visit("Kitchen", "Hallway"), vac(T + 80, "idle")]);

    expect([v.phase, names(v)]).toEqual(["aborted", ["Hallway", "Bathroom", "Kitchen"]]);
  });

  it("AC-68: the sorting does not change the room count and the done count", () => {
    const v = view([...begin([22, 19, 17]), ...visit("Kitchen", "Hallway")]);

    expect([v.total, v.done_count]).toEqual([3, 1]);
  });

  it("AC-68: the sorting keeps the segment id of every row", () => {
    const v = view([...begin([22, 19, 17]), ...visit("Kitchen", "Hallway")]);

    expect(ids(v)).toEqual([19, 17, 22]);
  });
});

describe("the order is the same for every helper order (AC-151)", () => {
  it("AC-151: segments in a different order in the job give the same row order", () => {
    const events = visit("Kitchen", "Hallway");
    const ascending = view([...begin([16, 17, 19, 22]), ...events]);
    const descending = view([...begin([22, 19, 17, 16]), ...events]);

    expect(ids(ascending)).toEqual(ids(descending));
  });

  it("AC-151: the same run on two cards with the same room list gives the same rows", () => {
    const events = [...begin([22, 19, 17]), ...visit("Kitchen", "Bathroom")];

    expect(view(events).rows).toEqual([
      { segment_id: 17, name: "Bathroom", status: "running" },
      { segment_id: 19, name: "Hallway", status: "open" },
      { segment_id: 22, name: "Kitchen", status: "done" },
    ]);
  });

  it("AC-151: the rows contain no position, no number and no hint text", () => {
    const v = view([...begin([22, 19, 17]), ...visit("Kitchen", "Hallway")]);

    expect(Object.keys(v.rows[0] ?? {}).sort()).toEqual(["name", "segment_id", "status"]);
  });
});

describe("same-named rooms do not depend on the sorting (AC-140)", () => {
  const SAME: ReadonlyArray<{ id: number; name: string }> = [
    { id: 30, name: "Study" },
    { id: 22, name: "Kitchen" },
    { id: 31, name: "Study" },
  ];

  it("AC-140: the first open room named X in room list order runs, the second one runs on the next report", () => {
    const v = view([...begin([30, 22, 31], SAME), ...visit("Study", "Kitchen", "Study")]);

    expect(ids(v)).toEqual([31, 30, 22]);
  });

  it("AC-140: without an open room the first done room named X in room list order runs again", () => {
    const v = view([
      ...begin([30, 22, 31], SAME),
      ...visit("Study", "Kitchen", "Study", "Kitchen", "Study"),
    ]);

    expect(v.rows.map((row) => [row.segment_id, row.status])).toEqual([
      [30, "running"],
      [22, "done"],
      [31, "done"],
    ]);
  });

  it("AC-140: the running room named X keeps running when X is reported again", () => {
    const v = view([...begin([30, 22, 31], SAME), ...visit("Study")]);

    const again = selectRunView(
      reduce(play([...begin([30, 22, 31], SAME), ...visit("Study")]), room(T + 200, "Study")),
    );

    expect([ids(v), ids(again)]).toEqual([
      [30, 22, 31],
      [30, 22, 31],
    ]);
  });
});
