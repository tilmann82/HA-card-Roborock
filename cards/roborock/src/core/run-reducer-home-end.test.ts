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
 * v0.4.3, increment 21c, part 2 (ADR 0010 AF-8; AC-342 to AC-348): the end of the run over the status
 * `returning_home`. A run whose drive home (vacuum `returning`) reported `returning_home` ends at once
 * with the following `docked`: regular rating, no window, end time = that `docked` (`ended_at`). Status
 * and vacuum of the same second may arrive in any order (tolerance 1 s, `SAME_TIME_SECONDS`). The result
 * stays (`Machine.held`) while later runs have no plan; a run with a plan, an own launch or a late plan
 * replaces it. `RunView.interruption` is also the note of the result (washing_the_mop, emptying_the_bin
 * only, never charging, never the raw value).
 */
const T = 100_000;
/** Drive home begins at R, docking at D (same values as the suspension tests). */
const R = T + 800;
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
const planAt = (at: number, overrides: Partial<Job> = {}): RunEvent => ({
  type: "plan",
  at,
  job: jobOf(overrides),
  map_flag: 0,
  rooms: ROOMS,
});

const begin = (): RunEvent[] => [
  vac(T - 100, "docked"),
  planAt(T - 4),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
const beginNoSensor = (): RunEvent[] => [vac(T - 100, "docked"), planAt(T - 4), vac(T, "cleaning")];
const beginNoPlan = (): RunEvent[] => [
  vac(T - 100, "docked"),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
const visit = (): RunEvent[] => [room(T + 10, "Kitchen"), room(T + 400, "Hallway")];
const visited = (): RunEvent[] => [...begin(), ...visit()];
/** The regular drive home with the status of the reference device (same second, vacuum first). */
const homeDrive = (): RunEvent[] => [
  vac(R, "returning"),
  status(R, "returning_home"),
  vac(D, "docked"),
  status(D, "washing_the_mop"),
];
const ended = (): RunEvent[] => [...visited(), ...homeDrive()];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const rowsOf = (v: RunView): string[] => v.rows.map((row) => `${row.name}:${row.status}`);
/** Phase and next deadline: a suspended run has a deadline, a finished one none. */
const outcome = (events: readonly RunEvent[]): [RunView["phase"], number | null] => {
  const state = play(events);
  return [selectRunView(state).phase, nextDeadline(state)];
};
const WINDOW_OUTCOME: [RunView["phase"], number | null] = ["running", D + WINDOW];
const END_OUTCOME: [RunView["phase"], number | null] = ["completed", null];

describe("end over the status returning_home (AC-342)", () => {
  it("AC-342: docked after returning_home completes the run at once", () => {
    expect(view(ended()).phase).toBe("completed");
  });

  it("AC-342: the end leaves no resume deadline", () => {
    expect(nextDeadline(play(ended()))).toBeNull();
  });

  it("AC-342: the end time is the moment of the docked", () => {
    expect(view(ended()).ended_at).toBe(D);
  });

  it("AC-342: the result keeps the rows as rated", () => {
    expect(rowsOf(view(ended()))).toEqual(["Kitchen:done", "Hallway:done"]);
  });

  it("AC-342: the run start of the result is the original run start", () => {
    expect(view(ended()).started_at).toBe(T);
  });

  it("AC-342: returning_home alone without docked does not end the run", () => {
    const v = view([...visited(), vac(R, "returning"), status(R, "returning_home")]);

    expect(v.phase).toBe("running");
  });

  it("AC-342: returning_home alone leaves no deadline", () => {
    const state = play([...visited(), vac(R, "returning"), status(R, "returning_home")]);

    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-342: a run without plan ends as ended at the docked", () => {
    const v = view([...beginNoPlan(), room(T + 10, "Kitchen"), ...homeDrive()]);

    expect(v.phase).toBe("ended");
  });

  it("AC-342: a run without plan has the docked as end time", () => {
    const v = view([...beginNoPlan(), room(T + 10, "Kitchen"), ...homeDrive()]);

    expect(v.ended_at).toBe(D);
  });

  it("AC-342: open planned rooms make the end aborted, rated as before", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), ...homeDrive()]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-342: open planned rooms still end at once with the docked", () => {
    const state = play([...begin(), room(T + 10, "Kitchen"), ...homeDrive()]);

    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-177: a whole home run with unreported rooms ends as ended at the docked", () => {
    const v = view([
      vac(T - 100, "docked"),
      planAt(T - 4, { segments: [22, 19, 16], whole_home: true }),
      vac(T, "cleaning"),
      status(T + 1, "cleaning"),
      room(T + 10, "Kitchen"),
      ...homeDrive(),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual([
      "ended",
      ["Kitchen:done", "Hallway:unreported", "Dining room:unreported"],
    ]);
  });

  it("AC-342 with AF-6: card_end on the run and returning_home give the end at the docked", () => {
    const v = view([...visited(), cardEnd(T + 500), ...homeDrive()]);

    expect([v.phase, v.ended_at]).toEqual(["completed", D]);
  });

  it("AC-323: an end over the window has no ended_at from the reducer", () => {
    const v = view([...visited(), vac(R, "returning"), vac(D, "docked"), clock(D + WINDOW + 5)]);

    expect(v.ended_at).toBeNull();
  });

  it("AC-342: a run that is still active has no ended_at", () => {
    expect(view(visited()).ended_at).toBeNull();
  });

  it("AC-342: example from the user data, two interruptions and the end at 38:31 without a window", () => {
    const P = T;
    const plan = planAt(P + 1, { started_at: P });
    const v = view([
      vac(P - 100, "docked"),
      plan,
      status(P + 1, "washing_the_mop"),
      vac(P + 152, "cleaning"),
      status(P + 152, "segment_cleaning"),
      room(P + 160, "Kitchen"),
      vac(P + 647, "returning"),
      status(P + 647, "going_to_wash_the_mop"),
      vac(P + 689, "docked"),
      status(P + 689, "washing_the_mop"),
      vac(P + 917, "cleaning"),
      status(P + 917, "segment_cleaning"),
      room(P + 1000, "Hallway"),
      vac(P + 1216, "returning"),
      status(P + 1216, "going_to_wash_the_mop"),
      vac(P + 1268, "docked"),
      status(P + 1268, "washing_the_mop"),
      vac(P + 1493, "cleaning"),
      status(P + 1493, "segment_cleaning"),
      vac(P + 2257, "returning"),
      status(P + 2257, "returning_home"),
      vac(P + 2311, "docked"),
      status(P + 2311, "washing_the_mop"),
    ]);

    expect([v.phase, v.started_at, v.ended_at, rowsOf(v)]).toEqual([
      "completed",
      P + 152,
      P + 2311,
      ["Kitchen:done", "Hallway:done"],
    ]);
  });
});

describe("fallback to the window without a home status (AC-346)", () => {
  it("AC-346: without a status sensor the window applies", () => {
    const events = [...beginNoSensor(), ...visit(), vac(R, "returning"), vac(D, "docked")];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: a status unavailable before the docking gives the window", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "returning_home"),
      status(D - 10, "unavailable"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: a status unknown before the docking gives the window", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "returning_home"),
      status(D - 10, "unknown"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: going_to_wash_the_mop instead of returning_home gives the window", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "going_to_wash_the_mop"),
      vac(D, "docked"),
      status(D, "washing_the_mop"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: another value more than 1 s before the docking cancels the home status", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "returning_home"),
      status(D - 5, "going_to_wash_the_mop"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: the window rates the run as before, a regular return completes after the window", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "going_to_wash_the_mop"),
      vac(D, "docked"),
      clock(D + WINDOW + 5),
    ];

    expect(outcome(events)).toEqual(["completed", null]);
  });

  it("AC-346: a direct docking without returning stays a window even after an older returning_home", () => {
    const events = [...visited(), status(T + 700, "returning_home"), vac(D, "docked")];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: an aborted drive home (cleaning again) does not count for the next drive", () => {
    const events = [
      ...visited(),
      vac(T + 700, "returning"),
      status(T + 700, "returning_home"),
      vac(T + 720, "cleaning"),
      status(T + 720, "segment_cleaning"),
      vac(R, "returning"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: an aborted drive home does not end the run by itself", () => {
    const v = view([
      ...visited(),
      vac(T + 700, "returning"),
      status(T + 700, "returning_home"),
      vac(T + 720, "cleaning"),
    ]);

    expect(v.phase).toBe("running");
  });

  it("AC-346: a new returning_home on the next drive ends at the docked", () => {
    const events = [
      ...visited(),
      vac(T + 700, "returning"),
      status(T + 700, "returning_home"),
      vac(T + 720, "cleaning"),
      status(T + 720, "segment_cleaning"),
      vac(R, "returning"),
      status(R, "returning_home"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(END_OUTCOME);
  });

  it("AC-346: pause and new returning without a new report give the window", () => {
    const events = [
      ...visited(),
      vac(R - 100, "returning"),
      status(R - 100, "returning_home"),
      vac(R - 50, "paused"),
      vac(R, "returning"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-346: without a home status the interruption can be resumed within 360 s", () => {
    const v = view([
      ...visited(),
      vac(R, "returning"),
      status(R, "going_to_wash_the_mop"),
      vac(D, "docked"),
      vac(D + 100, "cleaning"),
    ]);

    expect([v.phase, v.started_at]).toEqual(["running", T]);
  });
});

describe("status and vacuum of the same second in any order (AC-348)", () => {
  const OFFSETS = [-0.9, 0, 0.9];

  /** Four events in time order; at a tie the status goes before or after its vacuum event. */
  const stream = (
    homeOffset: number,
    washOffset: number,
    homeFirst: boolean,
    washFirst: boolean,
  ): RunEvent[] => {
    const ranked = [
      { at: R, rank: 1, event: vac(R, "returning") },
      {
        at: R + homeOffset,
        rank: homeFirst ? 0 : 2,
        event: status(R + homeOffset, "returning_home"),
      },
      { at: D, rank: 1, event: vac(D, "docked") },
      {
        at: D + washOffset,
        rank: washFirst ? 0 : 2,
        event: status(D + washOffset, "washing_the_mop"),
      },
    ];
    return ranked.sort((a, b) => a.at - b.at || a.rank - b.rank).map((item) => item.event);
  };

  const cases: { label: string; events: RunEvent[] }[] = [];
  for (const homeOffset of OFFSETS) {
    for (const washOffset of OFFSETS) {
      for (const homeFirst of homeOffset === 0 ? [true, false] : [true]) {
        for (const washFirst of washOffset === 0 ? [true, false] : [true]) {
          cases.push({
            label: `home ${homeOffset} s (${homeFirst ? "status" : "vacuum"} first), wash ${washOffset} s (${washFirst ? "status" : "vacuum"} first)`,
            events: stream(homeOffset, washOffset, homeFirst, washFirst),
          });
        }
      }
    }
  }

  it.each(cases)("AC-348: $label ends the run at the docked", ({ events }) => {
    const v = view([...visited(), ...events]);

    expect([v.phase, v.ended_at]).toEqual(["completed", D]);
  });

  it.each(cases)("AC-348: $label leaves no deadline", ({ events }) => {
    expect(nextDeadline(play([...visited(), ...events]))).toBeNull();
  });

  it("AC-348: returning_home 1.1 s before the returning is no home status", () => {
    const events = [
      ...visited(),
      status(R - 1.1, "returning_home"),
      vac(R, "returning"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-348: another status 1.1 s before the docked cancels the home status", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "returning_home"),
      status(D - 1.1, "washing_the_mop"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-348: returning_home 1.1 s after the returning is a home status", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R + 1.1, "returning_home"),
      vac(D, "docked"),
    ];

    expect(outcome(events)).toEqual(END_OUTCOME);
  });

  it("AC-348: another status 1.1 s after the docked does not undo the end", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      status(R, "returning_home"),
      vac(D, "docked"),
      status(D + 1.1, "washing_the_mop"),
    ];

    expect(outcome(events)).toEqual(END_OUTCOME);
  });

  it("AC-348: docked first, returning_home in the same second ends the run at the docked", () => {
    const v = view([
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      status(D, "returning_home"),
    ]);

    expect([v.phase, v.ended_at]).toEqual(["completed", D]);
  });

  it("AC-348: docked first, returning_home 1 s later still ends the run", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      status(D + 1, "returning_home"),
    ];

    expect(outcome(events)).toEqual(END_OUTCOME);
  });

  it("AC-348: docked first, returning_home 1.1 s later leaves the window", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      status(D + 1.1, "returning_home"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-348: a late returning_home inside the window does not end the run", () => {
    const events = [
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      status(D + 30, "returning_home"),
    ];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });

  it("AC-348: docked without returning and returning_home in the same second stays a window", () => {
    const events = [...visited(), vac(D, "docked"), status(D, "returning_home")];

    expect(outcome(events)).toEqual(WINDOW_OUTCOME);
  });
});

describe("the result stays while later runs have no plan (AC-344, AC-345, K-8)", () => {
  const resultRows = ["Kitchen:done", "Hallway:done"];

  it("AC-344: a cleaning 120 s after the end is no resume, the result stays", () => {
    const v = view([...ended(), vac(D + 120, "cleaning")]);

    expect([v.phase, rowsOf(v)]).toEqual(["completed", resultRows]);
  });

  it("AC-345: a cleaning from outside still inside 360 s is no resume, the result stays", () => {
    const v = view([...ended(), vac(D + 300, "cleaning")]);

    expect([v.phase, rowsOf(v)]).toEqual(["completed", resultRows]);
  });

  it("AC-344: the end time of the result stays the docked", () => {
    const v = view([...ended(), vac(D + 120, "cleaning")]);

    expect(v.ended_at).toBe(D);
  });

  it("AC-344: the result keeps the run start of the ended run", () => {
    const v = view([...ended(), vac(D + 120, "cleaning")]);

    expect(v.started_at).toBe(T);
  });

  it("AC-344: the second run without plan ends and the result stays", () => {
    const v = view([
      ...ended(),
      vac(D + 120, "cleaning"),
      vac(D + 400, "returning"),
      vac(D + 460, "docked"),
      clock(D + 460 + WINDOW + 5),
    ]);

    expect([v.phase, rowsOf(v), v.ended_at]).toEqual(["completed", resultRows, D]);
  });

  it("AC-344: several runs without plan in a row leave the result standing", () => {
    const v = view([
      ...ended(),
      vac(D + 120, "cleaning"),
      vac(D + 200, "idle"),
      vac(D + 300, "cleaning"),
      vac(D + 350, "idle"),
    ]);

    expect([v.phase, rowsOf(v), v.ended_at]).toEqual(["completed", resultRows, D]);
  });

  it("AC-344: a run without plan as result also stays after a later run without plan", () => {
    const v = view([
      ...beginNoPlan(),
      room(T + 10, "Kitchen"),
      ...homeDrive(),
      vac(D + 120, "cleaning"),
    ]);

    expect([v.phase, v.ended_at]).toEqual(["ended", D]);
  });

  it("AC-344: a run with a new plan replaces the result", () => {
    const v = view([
      ...ended(),
      planAt(D + 110, { started_at: D + 110, segments: [16] }),
      vac(D + 120, "cleaning"),
    ]);

    expect([v.started_at, rowsOf(v)]).toEqual([D + 120, ["Dining room:open"]]);
  });

  it("AC-344: a late plan (AC-141) for the run without plan replaces the result", () => {
    const v = view([
      ...ended(),
      vac(D + 120, "cleaning"),
      planAt(D + 125, { started_at: D + 119, segments: [16] }),
    ]);

    expect([v.started_at, v.has_plan]).toEqual([D + 120, true]);
  });

  it("AC-166: an own launch replaces the result and the following run shows itself", () => {
    const v = view([
      ...ended(),
      { type: "launch", at: D + 50, job: null, rooms: ROOMS },
      vac(D + 120, "cleaning"),
    ]);

    expect([v.phase, v.started_at, v.has_plan]).toEqual(["running", D + 120, false]);
  });

  it("AC-145: after an end over the window a run without plan replaces the result as before", () => {
    const v = view([
      ...visited(),
      vac(R, "returning"),
      status(R, "going_to_wash_the_mop"),
      vac(D, "docked"),
      clock(D + WINDOW + 5),
      vac(D + WINDOW + 60, "cleaning"),
    ]);

    expect([v.phase, v.started_at, v.has_plan]).toEqual(["running", D + WINDOW + 60, false]);
  });
});

describe("note after the run (AC-343, K-9)", () => {
  it.each(["washing_the_mop", "emptying_the_bin"])(
    "AC-343: status %s after the end gives the note in the result",
    (value) => {
      const v = view([
        ...visited(),
        vac(R, "returning"),
        status(R, "returning_home"),
        vac(D, "docked"),
        status(D + 10, value),
      ]);

      expect(v.interruption).toBe(value);
    },
  );

  it("AC-343: the result is shown at once together with the note", () => {
    expect(view(ended()).phase).toBe("completed");
  });

  it("AC-343: the note at the docked of the reference scenario is washing_the_mop", () => {
    expect(view(ended()).interruption).toBe("washing_the_mop");
  });

  it.each([
    "charging",
    "going_to_wash_the_mop",
    "idle",
    "segment_cleaning",
    "unavailable",
    "unknown",
  ])("AC-343: status %s after the end gives no note and no docked fallback", (value) => {
    const v = view([...ended(), status(D + 10, value)]);

    expect(v.interruption).toBeNull();
  });

  it("AC-343: the note goes away when the status changes to charging, the result stays", () => {
    const v = view([...ended(), status(D + 20, "emptying_the_bin"), status(D + 40, "charging")]);

    expect([v.phase, v.interruption]).toEqual(["completed", null]);
  });

  it("AC-343: without a status after the docked the result has no note", () => {
    const v = view([
      ...visited(),
      vac(R, "returning"),
      status(R, "returning_home"),
      vac(D, "docked"),
    ]);

    expect(v.interruption).toBeNull();
  });

  it("AC-343: the note goes away when the vacuum leaves docked, the result stays", () => {
    const v = view([...ended(), vac(D + 50, "cleaning")]);

    expect([v.phase, v.interruption]).toEqual(["completed", null]);
  });

  it("AC-343: a running later run with a washing status shows no note", () => {
    const v = view([...ended(), vac(D + 50, "cleaning"), status(D + 60, "washing_the_mop")]);

    expect(v.interruption).toBeNull();
  });

  it("AC-343: an end over the window has no note in the result", () => {
    const v = view([
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      status(D + 10, "washing_the_mop"),
      clock(D + WINDOW + 5),
    ]);

    expect([v.phase, v.interruption]).toEqual(["completed", null]);
  });

  it("AC-343: an end over card_end has no note in the result", () => {
    const v = view([
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      cardEnd(D + 5),
      status(D + 10, "washing_the_mop"),
    ]);

    expect([v.phase, v.interruption]).toEqual(["completed", null]);
  });
});

describe("a hidden later run does not lend its note to the standing result (AC-344, AC-343, K-9)", () => {
  /** Run A ends over returning_home; run B has no plan, drives home and docks at the station. */
  const laterRunDocks = (value: string): RunEvent[] => [
    ...ended(),
    vac(D + 120, "cleaning"),
    vac(D + 400, "returning"),
    vac(D + 460, "docked"),
    status(D + 470, value),
  ];

  it.each(["charging", "washing_the_mop", "emptying_the_bin", "idle"])(
    "AC-344: status %s during the docking of the later run gives the result no note",
    (value) => {
      expect(view(laterRunDocks(value)).interruption).toBeNull();
    },
  );

  it("AC-344: the result of the ended run stays completed while the later run is docked", () => {
    const v = view(laterRunDocks("charging"));

    expect([v.phase, v.ended_at, rowsOf(v)]).toEqual([
      "completed",
      D,
      ["Kitchen:done", "Hallway:done"],
    ]);
  });

  it("AC-344: the later run without a status report gives the result no docked fallback", () => {
    const v = view([
      ...ended(),
      vac(D + 120, "cleaning"),
      vac(D + 400, "returning"),
      vac(D + 460, "docked"),
    ]);

    expect(v.interruption).toBeNull();
  });
});

describe("live and replay give the same view (AC-347, reducer part)", () => {
  /** Jittered example: the status stamps lie 0.4 s before the vacuum stamps of the same change. */
  const jittered = (): RunEvent[] => [
    ...visited(),
    vac(R, "returning"),
    status(R - 0.4, "returning_home"),
    vac(D, "docked"),
    status(D - 0.4, "washing_the_mop"),
  ];

  /** Replay: sorted by time, vacuum before status at a tie (as the controller does). */
  const replayOrder = (events: readonly RunEvent[]): RunEvent[] =>
    events
      .map((event, index) => ({ event, index }))
      .sort((a, b) => a.event.at - b.event.at || rank(a.event) - rank(b.event) || a.index - b.index)
      .map((item) => item.event);
  const rank = (event: RunEvent): number =>
    event.type === "vacuum" ? 1 : event.type === "status" ? 3 : 2;

  /** Live: arrival order as delivered (vacuum first), every time clamped to the last one. */
  const liveOrder = (events: readonly RunEvent[]): RunEvent[] => {
    let last = Number.NEGATIVE_INFINITY;
    return events.map((event) => {
      last = Math.max(last, event.at);
      return { ...event, at: last };
    });
  };

  const summary = (events: readonly RunEvent[]) => {
    const state = play(events);
    return { view: selectRunView(state), deadline: nextDeadline(state) };
  };

  it("AC-347: replay order and live arrival order with clamped times give the same view and deadline", () => {
    const arrival = [
      ...visited(),
      vac(R, "returning"),
      vac(D, "docked"),
      status(R - 0.4, "returning_home"),
      status(D - 0.4, "washing_the_mop"),
    ];
    const live = liveOrder([
      ...visited(),
      vac(R, "returning"),
      status(R - 0.4, "returning_home"),
      vac(D, "docked"),
      status(D - 0.4, "washing_the_mop"),
    ]);

    expect(summary(live)).toEqual(summary(replayOrder(arrival)));
  });

  it("AC-347: the replayed jittered example ends at the docked", () => {
    const v = view(replayOrder(jittered()));

    expect([v.phase, v.ended_at, v.interruption]).toEqual(["completed", D, "washing_the_mop"]);
  });

  it("AC-347: the live clamped jittered example ends at the docked with the same note", () => {
    const v = view(liveOrder(jittered()));

    expect([v.phase, v.ended_at, v.interruption]).toEqual(["completed", D, "washing_the_mop"]);
  });

  it("AC-347: the replay after a later run without plan shows the result like the live view", () => {
    const later = [vac(D + 120, "cleaning")];
    const live = liveOrder([...jittered(), ...later]);
    const replay = replayOrder([...jittered(), ...later]);

    expect(summary(replay)).toEqual(summary(live));
  });

  it("AC-347: without status events in the history the window applies as in AC-346", () => {
    const events = [...beginNoSensor(), ...visit(), vac(R, "returning"), vac(D, "docked")];

    expect(outcome(replayOrder(events))).toEqual(WINDOW_OUTCOME);
  });
});
