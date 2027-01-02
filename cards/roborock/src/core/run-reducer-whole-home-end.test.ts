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
 * v0.3.4, increment 14u (ADR 0006 addendum W-4; AC-177 to AC-179, AC-76, AC-158, AC-150).
 * End of a whole home run:
 * - returning -> docked with every plan room reported: phase `completed` (AC-76, unchanged).
 * - returning -> docked with at least one room never reported: phase `ended` ("Lauf beendet"), the
 *   visited rooms (also the running one) are `done`, the never reported ones get the new neutral row
 *   status `unreported`; never `aborted` (AC-177).
 * - every other end (idle, paused -> docked, paused -> idle, docked without returning): phase `aborted`;
 *   left rooms `done`, the running room `open`, never visited rooms `open` (AC-178).
 * - result rows (whole home only): done first, then open / unreported, each group in room list order
 *   (AC-179). A room plan (not whole home) keeps phase and order as before (regression).
 * Room list: A (1), B (2), C (3), D (4).
 */
const T = 100_000;
const ROOMS = [
  { id: 1, name: "A" },
  { id: 2, name: "B" },
  { id: 3, name: "C" },
  { id: 4, name: "D" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const jobOf = (segments: number[], wholeHome: boolean): Job => ({
  map_flag: 0,
  started_at: T - 5,
  repeat: 1,
  segments,
  ...(wholeHome ? { whole_home: true } : {}),
});
const plan = (segments: number[], wholeHome: boolean): RunEvent => ({
  type: "plan",
  at: T - 4,
  job: jobOf(segments, wholeHome),
  map_flag: 0,
  rooms: ROOMS,
});

const play = (events: readonly RunEvent[]): RunState =>
  events.reduce((state, event) => reduce(state, event), createRunState());
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const rowsOf = (v: RunView): string[] => v.rows.map((row) => `${row.name}:${row.status}`);

/** Whole home run (all four rooms) up to the start; the status `cleaning` of `vacuum.start` follows. */
const wholeHome = (): RunEvent[] => [
  vac(T - 100, "docked"),
  plan([1, 2, 3, 4], true),
  vac(T, "cleaning"),
  { type: "status", at: T + 1, status: "cleaning" },
];

/** Regular end: the robot drives home and docks. */
/** Regular end; the run ends when the resume window (360 s after `docked`, ADR 0010) expires. */
const dockRegularly = (at: number): RunEvent[] => [
  vac(at, "returning"),
  vac(at + 10, "docked"),
  { type: "clock", at: at + 10 + 360 },
];
/** A docked run ends 360 s after its first `docked` (ADR 0010, AC-322): lets the resume window expire. */
const afterWindow = (events: readonly RunEvent[]): RunEvent[] => [
  ...events,
  { type: "clock", at: (events.at(-1)?.at ?? 0) + 360 },
];

describe("whole home run with every room reported (AC-177, AC-76)", () => {
  it("AC-76: ends as completed when all rooms were reported", () => {
    const v = view([
      ...wholeHome(),
      room(T + 10, "A"),
      room(T + 20, "B"),
      room(T + 30, "C"),
      room(T + 40, "D"),
      ...dockRegularly(T + 60),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["completed", ["A:done", "B:done", "C:done", "D:done"]]);
  });
});

describe("whole home run with a never reported room, regular end (AC-177)", () => {
  const ended = (): RunView =>
    view([
      ...wholeHome(),
      room(T + 10, "A"),
      room(T + 20, "B"),
      room(T + 30, "C"),
      ...dockRegularly(T + 60),
    ]);

  it("AC-177: the phase is 'ended', not 'aborted'", () => {
    expect(ended().phase).toBe("ended");
  });

  it("AC-177: the visited rooms, also the last running one, are done", () => {
    expect(rowsOf(ended()).filter((row) => row.endsWith(":done"))).toEqual([
      "A:done",
      "B:done",
      "C:done",
    ]);
  });

  it("AC-177: the never reported room is 'unreported'", () => {
    expect(rowsOf(ended()).filter((row) => !row.endsWith(":done"))).toEqual(["D:unreported"]);
  });

  it("AC-177: keeps the whole home marking", () => {
    expect(ended().whole_home).toBe(true);
  });

  it("AC-158: keeps the run start for the end time", () => {
    expect(ended().started_at).toBe(T);
  });

  it("AC-177: shows no error and no running room", () => {
    const v = ended();

    expect([v.error, v.current, v.waiting]).toEqual([null, null, false]);
  });

  it("AC-177: counts the visited rooms as done of all planned rooms", () => {
    const v = ended();

    expect([v.done_count, v.total]).toEqual([3, 4]);
  });

  it("AC-177: several never reported rooms are all 'unreported'", () => {
    const v = view([...wholeHome(), room(T + 10, "B"), ...dockRegularly(T + 60)]);

    expect([v.phase, rowsOf(v)]).toEqual([
      "ended",
      ["B:done", "A:unreported", "C:unreported", "D:unreported"],
    ]);
  });

  it("AC-177: a run without any room report ends as 'ended' with all rooms 'unreported'", () => {
    const v = view([...wholeHome(), ...dockRegularly(T + 60)]);

    expect([v.phase, rowsOf(v)]).toEqual([
      "ended",
      ["A:unreported", "B:unreported", "C:unreported", "D:unreported"],
    ]);
  });

  it("AC-177: the same room reported three times changes nothing in the result", () => {
    const v = view([
      ...wholeHome(),
      room(T + 10, "A"),
      room(T + 20, "B"),
      room(T + 30, "A"),
      room(T + 40, "B"),
      room(T + 50, "A"),
      room(T + 60, "C"),
      ...dockRegularly(T + 80),
    ]);

    expect([v.phase, rowsOf(v), v.done_count, v.total]).toEqual([
      "ended",
      ["A:done", "B:done", "C:done", "D:unreported"],
      3,
      4,
    ]);
  });

  it("AC-177: a room outside the plan does not count as reported plan room", () => {
    const v = view([
      ...wholeHome(),
      room(T + 10, "A"),
      room(T + 20, "Garage"),
      ...dockRegularly(T + 60),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual([
      "ended",
      ["A:done", "B:unreported", "C:unreported", "D:unreported"],
    ]);
  });

  it("AC-154: later events do not change the result", () => {
    const events = [
      ...wholeHome(),
      room(T + 10, "A"),
      room(T + 20, "B"),
      room(T + 30, "C"),
      ...dockRegularly(T + 60),
    ];
    const before = view(events);

    const after = view([
      ...events,
      room(T + 500, "D"),
      vac(T + 510, "unavailable"),
      { type: "clock", at: T + 900 },
    ]);

    expect(after).toEqual(before);
  });
});

describe("whole home run with a never reported room, other regular ways home (AC-177, AC-142)", () => {
  it("AC-142: returning, unavailable, then docked ends as 'ended' with the never reported room 'unreported'", () => {
    const v = view(
      afterWindow([
        ...wholeHome(),
        room(T + 10, "A"),
        room(T + 20, "B"),
        room(T + 30, "C"),
        vac(T + 40, "returning"),
        vac(T + 50, "unavailable"),
        vac(T + 60, "docked"),
      ]),
    );

    expect([v.phase, rowsOf(v)]).toEqual(["ended", ["A:done", "B:done", "C:done", "D:unreported"]]);
  });

  it("AC-177: paused, then returning, then docked ends as 'ended'", () => {
    const v = view(
      afterWindow([
        ...wholeHome(),
        room(T + 10, "A"),
        room(T + 20, "B"),
        vac(T + 30, "paused"),
        vac(T + 40, "returning"),
        vac(T + 50, "docked"),
      ]),
    );

    expect([v.phase, rowsOf(v)]).toEqual([
      "ended",
      ["A:done", "B:done", "C:unreported", "D:unreported"],
    ]);
  });

  it("AC-177: 'return to dock' in the middle of the run ends as 'ended'", () => {
    const v = view(
      afterWindow([
        ...wholeHome(),
        room(T + 10, "A"),
        vac(T + 20, "returning"),
        vac(T + 30, "docked"),
      ]),
    );

    expect([v.phase, rowsOf(v)]).toEqual([
      "ended",
      ["A:done", "B:unreported", "C:unreported", "D:unreported"],
    ]);
  });
});

describe("whole home run that ends differently (AC-178)", () => {
  const ends: ReadonlyArray<[string, RunEvent[]]> = [
    ["a stop with idle", [vac(T + 40, "idle")]],
    ["paused, then docked", [vac(T + 35, "paused"), vac(T + 40, "docked")]],
    ["paused, then idle", [vac(T + 35, "paused"), vac(T + 40, "idle")]],
    ["docked without returning", [vac(T + 40, "docked")]],
  ];

  it.each(ends)("AC-178: %s is 'aborted'", (_name, end) => {
    const v = view(afterWindow([...wholeHome(), room(T + 10, "A"), room(T + 20, "B"), ...end]));

    expect(v.phase).toBe("aborted");
  });

  it.each(ends)("AC-178: %s leaves the left room done and the running room open", (_name, end) => {
    const v = view(afterWindow([...wholeHome(), room(T + 10, "A"), room(T + 20, "B"), ...end]));

    expect(rowsOf(v)).toEqual(["A:done", "B:open", "C:open", "D:open"]);
  });

  it("AC-178: an abort before any room report leaves every room open", () => {
    const v = view([...wholeHome(), vac(T + 40, "idle")]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["A:open", "B:open", "C:open", "D:open"]]);
  });

  it("AC-178: an abort never uses the status 'unreported'", () => {
    const v = view([...wholeHome(), room(T + 10, "C"), vac(T + 40, "idle")]);

    expect(v.rows.map((row) => row.status)).not.toContain("unreported");
  });

  it("AC-178: an abort keeps the whole home marking and the run start", () => {
    const v = view([...wholeHome(), room(T + 10, "A"), vac(T + 40, "idle")]);

    expect([v.whole_home, v.started_at]).toEqual([true, T]);
  });

  it("AC-178: returning, then idle (not docked) is 'aborted'", () => {
    const v = view([
      ...wholeHome(),
      room(T + 10, "A"),
      vac(T + 40, "returning"),
      vac(T + 50, "idle"),
    ]);

    expect(v.phase).toBe("aborted");
  });
});

describe("order of the result rows (AC-179)", () => {
  it("AC-179: 'ended' lists done rooms first, then unreported ones, each in room list order", () => {
    const v = view([
      ...wholeHome(),
      room(T + 10, "C"),
      room(T + 20, "A"),
      ...dockRegularly(T + 60),
    ]);

    expect(rowsOf(v)).toEqual(["A:done", "C:done", "B:unreported", "D:unreported"]);
  });

  it("AC-179: 'aborted' lists done rooms first, then open ones, each in room list order", () => {
    const v = view([...wholeHome(), room(T + 10, "D"), room(T + 20, "B"), vac(T + 40, "idle")]);

    expect(rowsOf(v)).toEqual(["D:done", "A:open", "B:open", "C:open"]);
  });

  it("AC-179: a done room is listed before an open room although it is later in the room list", () => {
    const v = view([...wholeHome(), room(T + 10, "D"), room(T + 20, "A"), vac(T + 40, "idle")]);

    expect(rowsOf(v)[0]).toBe("D:done");
  });

  it("AC-150: during the run the order stays running, open, done", () => {
    const v = view([...wholeHome(), room(T + 10, "C"), room(T + 30, "A")]);

    expect(rowsOf(v)).toEqual(["A:running", "B:open", "D:open", "C:done"]);
  });
});

describe("room plans stay unchanged (AC-76, AC-150, regression)", () => {
  const roomPlan = (): RunEvent[] => [
    vac(T - 100, "docked"),
    plan([1, 2, 3], false),
    vac(T, "cleaning"),
  ];

  it("AC-76: a room plan with a never reported room ends as 'aborted' after returning and docked", () => {
    const v = view([...roomPlan(), room(T + 10, "A"), room(T + 20, "B"), ...dockRegularly(T + 60)]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-76: a room plan keeps the running room and the never reported room open, open before done", () => {
    const v = view([...roomPlan(), room(T + 10, "A"), room(T + 20, "B"), ...dockRegularly(T + 60)]);

    expect(rowsOf(v)).toEqual(["B:open", "C:open", "A:done"]);
  });

  it("AC-76: a room plan with every room reported is 'completed'", () => {
    const v = view([
      ...roomPlan(),
      room(T + 10, "A"),
      room(T + 20, "B"),
      room(T + 30, "C"),
      ...dockRegularly(T + 60),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["completed", ["A:done", "B:done", "C:done"]]);
  });

  it("AC-76: a room plan never gets the status 'unreported'", () => {
    const v = view([...roomPlan(), room(T + 10, "A"), ...dockRegularly(T + 60)]);

    expect(v.rows.map((row) => row.status)).not.toContain("unreported");
  });

  it("AC-153: a run without plan keeps the phase 'ended' after the regular end", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      room(T + 10, "A"),
      ...dockRegularly(T + 60),
    ]);

    expect([v.phase, v.rows]).toEqual(["ended", []]);
  });
});
