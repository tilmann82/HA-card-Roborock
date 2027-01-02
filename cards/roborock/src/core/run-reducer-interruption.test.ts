import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  nextDeadline,
  RESUME_WINDOW_SECONDS,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.4.3, increment 21c, part 1 (ADR 0010 AF-2 point 8, AF-4 option A, AF-6; AC-327, AC-329, AC-331,
 * AC-338, AC-340):
 * - `RunView.interruption`: additional text of a suspended run, only while the vacuum is `docked`; one of
 *   the four `DOCK_NOTE_STATUSES` (washing_the_mop, emptying_the_bin, charging, docked) or "docked" for every
 *   other value, no sensor, unavailable and unknown; never the raw value; null otherwise.
 * - Event `card_end` (stop / "to dock" from the card): ends a suspended run at once, ends an active run
 *   with the next `docked` or `idle`, rated as before; no effect without an active run.
 * - F-8: the status `cleaning` drops a room plan only until the first interruption.
 */
const T = 100_000;
/** Moment of the first `docked` of the suspension in most scenarios (returning from T + 800). */
const D = T + 860;
const WINDOW = RESUME_WINDOW_SECONDS;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const clock = (at: number): RunEvent => ({ type: "clock", at });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const cardEnd = (at: number): RunEvent => ({ type: "card_end", at });
const jobOf = (overrides: Partial<Job> = {}): Job => ({
  map_flag: 0,
  started_at: T - 5,
  repeat: 1,
  segments: [22, 19],
  ...overrides,
});
const plan = (): RunEvent => ({
  type: "plan",
  at: T - 4,
  job: jobOf(),
  map_flag: 0,
  rooms: ROOMS,
});

/** Docked robot, plan for Kitchen and Hallway, run starts at T, status sensor present. */
const begin = (): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
/** Same start without any status sensor. */
const beginNoSensor = (): RunEvent[] => [vac(T - 100, "docked"), plan(), vac(T, "cleaning")];
const visit = (): RunEvent[] => [room(T + 10, "Kitchen"), room(T + 400, "Hallway")];
/** Both planned rooms visited, Hallway is running. */
const bothVisited = (): RunEvent[] => [...begin(), ...visit()];
const bothVisitedNoSensor = (): RunEvent[] => [...beginNoSensor(), ...visit()];
const dockRegularly = (): RunEvent[] => [vac(D - 60, "returning"), vac(D, "docked")];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const rowsOf = (v: RunView): string[] => v.rows.map((row) => `${row.name}:${row.status}`);

describe("additional text of an interruption (AC-329)", () => {
  it.each(["washing_the_mop", "emptying_the_bin", "charging"])(
    "AC-329: status %s during the interruption is the additional text",
    (value) => {
      const v = view([...bothVisited(), ...dockRegularly(), status(D + 1, value)]);

      expect(v.interruption).toBe(value);
    },
  );

  it.each([
    "going_to_wash_the_mop",
    "segment_cleaning",
    "cleaning",
    "returning_home",
    "unavailable",
    "unknown",
    "some_value_of_another_model",
  ])(
    "AC-329: status %s during the interruption falls back to docked, not the raw value",
    (value) => {
      // 2 s after the docked: returning_home within 1 s of it ends the run (AF-8, AC-348).
      const v = view([...bothVisited(), ...dockRegularly(), status(D + 2, value)]);

      expect(v.interruption).toBe("docked");
    },
  );

  it("AC-329: without a status sensor the additional text is docked", () => {
    const v = view([...bothVisitedNoSensor(), ...dockRegularly()]);

    expect(v.interruption).toBe("docked");
  });

  it("AC-329: a status reported before the docking counts when docking begins", () => {
    const v = view([
      ...bothVisited(),
      vac(D - 60, "returning"),
      status(D - 5, "emptying_the_bin"),
      vac(D, "docked"),
    ]);

    expect(v.interruption).toBe("emptying_the_bin");
  });

  it("AC-329: the additional text follows the status without ending the run", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      status(D + 1, "washing_the_mop"),
      status(D + 20, "emptying_the_bin"),
      status(D + 40, "charging"),
    ]);

    expect(v.interruption).toBe("charging");
  });

  it("AC-329: the run stays running while the additional text changes", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      status(D + 1, "washing_the_mop"),
      status(D + 20, "emptying_the_bin"),
    ]);

    expect(v.phase).toBe("running");
  });

  it("AC-329: a run that docked without returning shows the additional text as well", () => {
    const v = view([...bothVisited(), vac(D, "docked"), status(D + 1, "charging")]);

    expect(v.interruption).toBe("charging");
  });
});

describe("additional text only for a suspended run at the dock (AC-331, AC-338)", () => {
  it("AC-331: an active run before the first docking has no additional text", () => {
    const v = view([...bothVisited(), status(T + 500, "washing_the_mop")]);

    expect(v.interruption).toBeNull();
  });

  it.each(["returning", "paused", "error"] as const)(
    "AC-331: vacuum %s inside the interruption hides the additional text",
    (state) => {
      const v = view([
        ...bothVisited(),
        ...dockRegularly(),
        status(D + 1, "washing_the_mop"),
        vac(D + 30, state),
      ]);

      expect(v.interruption).toBeNull();
    },
  );

  it("AC-338: docked again inside the window shows the additional text again", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      status(D + 1, "washing_the_mop"),
      vac(D + 30, "returning"),
      vac(D + 60, "docked"),
    ]);

    expect(v.interruption).toBe("washing_the_mop");
  });

  it("AC-331: after the resume there is no additional text", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      status(D + 1, "washing_the_mop"),
      vac(D + 100, "cleaning"),
    ]);

    expect(v.interruption).toBeNull();
  });

  it("AC-331: after the window ended the run there is no additional text in the result", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      status(D + 1, "washing_the_mop"),
      clock(D + WINDOW + 5),
    ]);

    expect(v.interruption).toBeNull();
  });

  it("AC-331: in the phase starting there is no additional text", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      status(D + 1, "washing_the_mop"),
      { type: "launch", at: D + 50, job: null, rooms: ROOMS },
    ]);

    expect(v.interruption).toBeNull();
  });

  it("AC-331: without any run there is no additional text", () => {
    const v = view([vac(T - 100, "docked"), status(T - 90, "charging")]);

    expect(v.interruption).toBeNull();
  });

  it("AC-338: idle inside the window keeps the run suspended", () => {
    const state = play([...bothVisited(), ...dockRegularly(), vac(D + 20, "idle")]);

    expect([selectRunView(state).phase, nextDeadline(state)]).toEqual(["running", D + WINDOW]);
  });
});

describe("stop or to-dock from the card ends the run at once (AC-327)", () => {
  it("AC-327: card_end in the interruption ends a regularly returned run as completed", () => {
    const v = view([...bothVisited(), ...dockRegularly(), cardEnd(D + 50)]);

    expect(v.phase).toBe("completed");
  });

  it("AC-327: card_end in the interruption leaves no resume deadline", () => {
    const state = play([...bothVisited(), ...dockRegularly(), cardEnd(D + 50)]);

    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-327: card_end in the interruption keeps the rows as rated at the end", () => {
    const v = view([...bothVisited(), ...dockRegularly(), cardEnd(D + 50)]);

    expect(rowsOf(v)).toEqual(["Kitchen:done", "Hallway:done"]);
  });

  it("AC-327: card_end in the interruption of a run that docked without returning is aborted", () => {
    const v = view([...bothVisited(), vac(D, "docked"), cardEnd(D + 50)]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-327: card_end in the interruption with open rooms is aborted", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), ...dockRegularly(), cardEnd(D + 50)]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-327: a cleaning after card_end in the interruption begins a new run, not a resume", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      cardEnd(D + 50),
      vac(D + 100, "cleaning"),
    ]);

    expect(v.started_at).toBe(D + 100);
  });

  it("AC-327: a new run after card_end does not inherit the old plan", () => {
    const v = view([
      ...bothVisited(),
      ...dockRegularly(),
      cardEnd(D + 50),
      vac(D + 100, "cleaning"),
    ]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-327: card_end during cleaning lets the next docking end the run without a window", () => {
    const state = play([
      ...bothVisited(),
      cardEnd(T + 500),
      vac(D - 60, "returning"),
      vac(D, "docked"),
    ]);

    expect([selectRunView(state).phase, nextDeadline(state)]).toEqual(["completed", null]);
  });

  it("AC-327: card_end during the return lets the docking end the run without a window", () => {
    const state = play([
      ...bothVisited(),
      vac(D - 60, "returning"),
      cardEnd(D - 30),
      vac(D, "docked"),
    ]);

    expect([selectRunView(state).phase, nextDeadline(state)]).toEqual(["completed", null]);
  });

  it("AC-327: card_end during cleaning with a direct docking ends the run as aborted", () => {
    const state = play([...bothVisited(), cardEnd(T + 500), vac(D, "docked")]);

    expect([selectRunView(state).phase, nextDeadline(state)]).toEqual(["aborted", null]);
  });

  it("AC-327: card_end during a pause lets the next docking end the run at once", () => {
    const state = play([
      ...bothVisited(),
      vac(T + 500, "paused"),
      cardEnd(T + 520),
      vac(D, "docked"),
    ]);

    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-327: a cleaning after a run ended by card_end and docking is a new run", () => {
    const v = view([
      ...bothVisited(),
      cardEnd(T + 500),
      ...dockRegularly(),
      vac(D + 100, "cleaning"),
    ]);

    expect(v.started_at).toBe(D + 100);
  });

  it("AC-327: card_end without an active run does not end a later run at its first docking", () => {
    const state = play([
      vac(T - 100, "docked"),
      cardEnd(T - 50),
      plan(),
      vac(T, "cleaning"),
      vac(D - 60, "returning"),
      vac(D, "docked"),
    ]);

    expect(nextDeadline(state)).toBe(D + WINDOW);
  });

  it("AC-338: idle from outside inside the window does not end the run, card_end does", () => {
    const stateIdle = play([...bothVisited(), ...dockRegularly(), vac(D + 20, "idle")]);
    const stateEnd = play([
      ...bothVisited(),
      ...dockRegularly(),
      vac(D + 20, "idle"),
      cardEnd(D + 30),
    ]);

    expect([selectRunView(stateIdle).phase, selectRunView(stateEnd).phase]).toEqual([
      "running",
      "completed",
    ]);
  });
});

describe("status cleaning drops the plan only until the first interruption (AF-4, AC-340, F-8)", () => {
  const interrupt = (): RunEvent[] => [
    ...bothVisited(),
    vac(D - 60, "returning"),
    status(D - 59, "going_to_wash_the_mop"),
    vac(D, "docked"),
    status(D + 1, "washing_the_mop"),
  ];

  it("F-8: before any interruption the status cleaning still drops the plan", () => {
    const v = view([...begin(), status(T + 5, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-340: status cleaning after the resume keeps the plan", () => {
    const v = view([...interrupt(), vac(D + 100, "cleaning"), status(D + 101, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-340: status cleaning after the resume keeps the rows", () => {
    const v = view([...interrupt(), vac(D + 100, "cleaning"), status(D + 101, "cleaning")]);

    expect(rowsOf(v)).toEqual(["Hallway:running", "Kitchen:done"]);
  });

  it("AC-340: status cleaning in the same second as the resume, after the vacuum, keeps the plan", () => {
    const v = view([...interrupt(), vac(D + 100, "cleaning"), status(D + 100, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-340: status cleaning in the same second as the resume, before the vacuum, keeps the plan", () => {
    const v = view([...interrupt(), status(D + 100, "cleaning"), vac(D + 100, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-340: status cleaning inside the interruption keeps the plan", () => {
    const v = view([...interrupt(), status(D + 50, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-340: status cleaning after a second resume keeps the plan", () => {
    const v = view([
      ...interrupt(),
      vac(D + 100, "cleaning"),
      vac(D + 400, "returning"),
      vac(D + 450, "docked"),
      vac(D + 500, "cleaning"),
      status(D + 501, "cleaning"),
    ]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-340: status cleaning after the resume does not reopen a room", () => {
    const v = view([...interrupt(), vac(D + 100, "cleaning"), status(D + 101, "cleaning")]);

    expect(v.current).toBe("Hallway");
  });
});
