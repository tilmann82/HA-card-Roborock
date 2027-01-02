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
 * v0.4.3, increment 21b (ADR 0010 AF-2; AC-321, AC-322, AC-324, AC-325, AC-326, AC-330, AC-335,
 * AC-337, AC-338, AC-339): `docked` on an active run suspends it instead of ending it. The run ends
 * when the resume window (360 s from the first `docked`) expires, rated by the change that began the
 * suspension; `cleaning` within the window (limit inclusive) resumes the same run. The suspension is
 * observed through phase, rows, `started_at`, `nextDeadline` and the later run start.
 */
const T = 100_000;
/** Moment of the first `docked` of the suspension in most scenarios (returning from T + 800). */
const D = T + 860;
const WINDOW = 360;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const clock = (at: number): RunEvent => ({ type: "clock", at });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const jobOf = (overrides: Partial<Job> = {}): Job => ({
  map_flag: 0,
  started_at: T - 5,
  repeat: 1,
  segments: [22, 19],
  ...overrides,
});
const plan = (overrides: Partial<Job> = {}): RunEvent => ({
  type: "plan",
  at: T - 4,
  job: jobOf(overrides),
  map_flag: 0,
  rooms: ROOMS,
});

/** Docked robot, plan for Kitchen and Hallway, run starts at T. */
const begin = (): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
/** Same start without a plan (external start). */
const beginWithoutPlan = (): RunEvent[] => [
  vac(T - 100, "docked"),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
/** Both planned rooms visited, Hallway is running. */
const bothVisited = (): RunEvent[] => [
  ...begin(),
  room(T + 10, "Kitchen"),
  room(T + 400, "Hallway"),
];
/** Regular end of the drive: `returning` at D - 60, `docked` at D. */
const dockRegularly = (): RunEvent[] => [vac(D - 60, "returning"), vac(D, "docked")];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const rowsOf = (v: RunView): string[] => v.rows.map((row) => `${row.name}:${row.status}`);

describe("resume window constant (AC-322)", () => {
  it("AC-322: the resume window is 360 s", () => {
    expect(RESUME_WINDOW_SECONDS).toBe(WINDOW);
  });
});

describe("a docked run is suspended, not ended (AC-322, AC-324, AC-325)", () => {
  it("AC-324: a run that returns and docks still shows phase running right after docking", () => {
    const v = view([...bothVisited(), ...dockRegularly()]);

    expect(v.phase).toBe("running");
  });

  it("AC-324: the rows stay unchanged while the run is suspended", () => {
    const v = view([...bothVisited(), ...dockRegularly()]);

    expect(rowsOf(v)).toEqual(["Hallway:running", "Kitchen:done"]);
  });

  it("AC-324: the suspended run keeps its start time", () => {
    const v = view([...bothVisited(), ...dockRegularly()]);

    expect(v.started_at).toBe(T);
  });

  it("AC-325: with every planned room visited the run is not completed one second before the window ends", () => {
    const v = view([...bothVisited(), ...dockRegularly(), clock(D + WINDOW - 1)]);

    expect([v.phase, rowsOf(v)]).toEqual(["running", ["Hallway:running", "Kitchen:done"]]);
  });

  it("AC-322: the regular end (returning then docked) completes the run when the window expires", () => {
    const v = view([...bothVisited(), ...dockRegularly(), clock(D + WINDOW)]);

    expect([v.phase, rowsOf(v)]).toEqual(["completed", ["Kitchen:done", "Hallway:done"]]);
  });

  it("AC-322: docked without returning aborts the run when the window expires", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      clock(T + 100 + WINDOW),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["Kitchen:open", "Hallway:open"]]);
  });

  it("AC-322: docked without returning is still running one second before the window expires", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      clock(T + 100 + WINDOW - 1),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["running", ["Kitchen:running", "Hallway:open"]]);
  });

  it("AC-322: a regular return with an unvisited room aborts when the window expires", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 160, "docked"),
      clock(T + 160 + WINDOW),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["Kitchen:open", "Hallway:open"]]);
  });

  it("AC-322: a run without plan ends as `ended` after a regular return once the window expires", () => {
    const v = view([
      ...beginWithoutPlan(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 160, "docked"),
      clock(T + 160 + WINDOW),
    ]);

    expect([v.phase, v.notice]).toEqual(["ended", "plan_unknown"]);
  });

  it("AC-324: a run without plan is still running, not ended, right after docking", () => {
    const v = view([
      ...beginWithoutPlan(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 160, "docked"),
    ]);

    expect([v.phase, v.current]).toEqual(["running", "Kitchen"]);
  });

  it("AC-322: a whole home run with an unreported room ends as `ended` after the window", () => {
    const wholeHomeRun: RunEvent[] = [
      vac(T - 100, "docked"),
      plan({ segments: [22, 19, 16], whole_home: true }),
      vac(T, "cleaning"),
      status(T + 1, "cleaning"),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      vac(T + 500, "returning"),
      vac(T + 560, "docked"),
    ];

    expect(view(wholeHomeRun).phase).toBe("running");
    expect(view([...wholeHomeRun, clock(T + 560 + WINDOW)]).phase).toBe("ended");
  });

  it("AC-322: any later event after the window ends the run, also without a clock event", () => {
    const v = view([...bothVisited(), ...dockRegularly(), room(D + WINDOW + 5, "Hallway")]);

    expect(v.phase).toBe("completed");
  });

  it("AC-322: the state of a suspended run stays plain serializable data", () => {
    const state = play([...bothVisited(), ...dockRegularly()]);

    expect(structuredClone(state)).toEqual(state);
  });
});

describe("resume within the window (AC-321, AC-326)", () => {
  const interrupted = [
    ...begin(),
    room(T + 10, "Kitchen"),
    vac(T + 100, "returning"),
    vac(T + 160, "docked"),
  ];

  it("AC-321: cleaning within the window continues the same run and keeps the plan", () => {
    const v = view([...interrupted, vac(T + 300, "cleaning")]);

    expect([v.phase, v.has_plan, rowsOf(v)]).toEqual([
      "running",
      true,
      ["Kitchen:running", "Hallway:open"],
    ]);
  });

  it("AC-321: a resumed run keeps the run start of the original run", () => {
    const v = view([...interrupted, vac(T + 300, "cleaning")]);

    expect(v.started_at).toBe(T);
  });

  it("AC-321: a resume without returning (docked directly) continues the run too", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      vac(T + 150, "cleaning"),
    ]);

    expect([v.started_at, rowsOf(v)]).toEqual([T, ["Kitchen:running", "Hallway:open"]]);
  });

  it("AC-321: the next planned room reported after the resume continues the plan", () => {
    const v = view([...interrupted, vac(T + 300, "cleaning"), room(T + 400, "Hallway")]);

    expect(rowsOf(v)).toEqual(["Hallway:running", "Kitchen:done"]);
  });

  it("AC-321: a resumed run without plan keeps its start time and the unknown-plan notice", () => {
    const v = view([
      ...beginWithoutPlan(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      vac(T + 150, "cleaning"),
    ]);

    expect([v.started_at, v.has_plan, v.notice, v.current]).toEqual([
      T,
      false,
      "plan_unknown",
      "Kitchen",
    ]);
  });

  it("AC-321: a resumed run is no longer suspended, so no deadline remains", () => {
    const state = play([...interrupted, vac(T + 300, "cleaning")]);

    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-321: a clock event after the old window end does not end a resumed run", () => {
    const v = view([...interrupted, vac(T + 300, "cleaning"), clock(T + 160 + WINDOW + 100)]);

    expect([v.phase, v.started_at]).toEqual(["running", T]);
  });

  it("AC-321: several interruptions in one run stay one run that ends after the last window", () => {
    const events = [
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 160, "docked"),
      vac(T + 400, "cleaning"),
      room(T + 500, "Hallway"),
      vac(T + 900, "returning"),
      vac(T + 960, "docked"),
    ];
    const suspendedAgain = view(events);
    const ended = view([...events, clock(T + 960 + WINDOW)]);

    expect([suspendedAgain.phase, suspendedAgain.started_at]).toEqual(["running", T]);
    expect([ended.phase, ended.started_at, rowsOf(ended)]).toEqual([
      "completed",
      T,
      ["Kitchen:done", "Hallway:done"],
    ]);
  });

  it("AC-321: the window of a second interruption counts from its own first docked", () => {
    const events = [
      ...begin(),
      vac(T + 100, "docked"),
      vac(T + 200, "cleaning"),
      vac(T + 500, "docked"),
    ];

    expect(view([...events, clock(T + 500 + WINDOW - 1)]).phase).toBe("running");
    expect(view([...events, clock(T + 500 + WINDOW)]).phase).toBe("aborted");
  });

  it("AC-326: an external restart within the window (no card launch) is shown as a continuation", () => {
    const v = view([...interrupted, vac(T + 200, "cleaning"), status(T + 201, "segment_cleaning")]);

    expect([v.phase, v.has_plan, v.started_at, rowsOf(v)]).toEqual([
      "running",
      true,
      T,
      ["Kitchen:running", "Hallway:open"],
    ]);
  });

  it("AC-326: an external restart within the window resumes a run without plan as well", () => {
    const v = view([...beginWithoutPlan(), vac(T + 100, "docked"), vac(T + 200, "cleaning")]);

    expect([v.phase, v.started_at]).toEqual(["running", T]);
  });
});

describe("window limits (AC-335)", () => {
  const interrupted = [...bothVisited(), ...dockRegularly()];

  it("AC-335: the deadline of a suspended run is the first docked plus 360 s", () => {
    expect(nextDeadline(play(interrupted))).toBe(D + WINDOW);
  });

  it("AC-335: cleaning exactly 360 s after docked still resumes the run", () => {
    const v = view([...interrupted, vac(D + WINDOW, "cleaning")]);

    expect([v.phase, v.started_at, v.has_plan]).toEqual(["running", T, true]);
  });

  it("AC-335: cleaning 361 s after docked begins a new run, the old one has ended", () => {
    const v = view([...interrupted, vac(D + WINDOW + 1, "cleaning")]);

    expect([v.phase, v.started_at, v.rows]).toEqual(["running", D + WINDOW + 1, []]);
  });

  it("AC-335: a clock event one second before the limit ends nothing", () => {
    expect(view([...interrupted, clock(D + WINDOW - 1)]).phase).toBe("running");
  });

  it("AC-335: a clock event exactly at the limit ends the run without further event", () => {
    expect(view([...interrupted, clock(D + WINDOW)]).phase).toBe("completed");
  });

  it("AC-335: no deadline remains once the window has expired", () => {
    expect(nextDeadline(play([...interrupted, clock(D + WINDOW)]))).toBeNull();
  });

  it("AC-335: a room report exactly at the limit ends the run first and is not counted", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 160, "docked"),
      room(T + 160 + WINDOW, "Hallway"),
    ]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["Kitchen:open", "Hallway:open"]]);
  });

  it("AC-335: the ended result is the same whether a clock event or only a later event arrived", () => {
    const live = view([...interrupted, clock(D + WINDOW)]);
    const replayed = view([...interrupted, clock(D + 5_000)]);

    expect(replayed).toEqual(live);
  });

  it("AC-335: the following run is the same with and without the clock event in between", () => {
    const live = view([...interrupted, clock(D + WINDOW), vac(D + 500, "cleaning")]);
    const replayed = view([...interrupted, vac(D + 500, "cleaning")]);

    expect(replayed).toEqual(live);
  });
});

describe("states during the window (AC-337, AC-338)", () => {
  const interrupted = [...bothVisited(), ...dockRegularly()];

  it("AC-337: an unavailable vacuum does not end the run and cleaning afterwards resumes it", () => {
    const v = view([...interrupted, vac(D + 50, "unavailable"), vac(D + 100, "cleaning")]);

    expect([v.phase, v.started_at]).toEqual(["running", T]);
  });

  it("AC-337: an unknown vacuum state does not end the run", () => {
    expect(view([...interrupted, vac(D + 50, "unknown")]).phase).toBe("running");
  });

  it("AC-337: the window keeps running by server time across an unavailable vacuum", () => {
    const v = view([...interrupted, vac(D + 50, "unavailable"), clock(D + WINDOW)]);

    expect(v.phase).toBe("completed");
  });

  it("AC-338: idle during the window does not end the run", () => {
    const v = view([...interrupted, vac(D + 50, "idle")]);

    expect(v.phase).toBe("running");
  });

  it("AC-338: idle during the window does not move the deadline", () => {
    const state = play([...interrupted, vac(D + 50, "idle")]);

    expect(nextDeadline(state)).toBe(D + WINDOW);
  });

  it("AC-338: idle during the window, then cleaning, is a continuation", () => {
    const v = view([...interrupted, vac(D + 50, "idle"), vac(D + 100, "cleaning")]);

    expect([v.phase, v.started_at, rowsOf(v)]).toEqual([
      "running",
      T,
      ["Hallway:running", "Kitchen:done"],
    ]);
  });

  it("AC-338: returning during the window does not end the run", () => {
    expect(view([...interrupted, vac(D + 50, "returning")]).phase).not.toBe("completed");
    expect(["running", "paused"]).toContain(view([...interrupted, vac(D + 50, "returning")]).phase);
  });

  it("AC-338: paused during the window does not end the run", () => {
    expect(["running", "paused"]).toContain(view([...interrupted, vac(D + 50, "paused")]).phase);
  });

  it("AC-338: error during the window does not end the run", () => {
    expect(["running", "paused"]).toContain(view([...interrupted, vac(D + 50, "error")]).phase);
  });

  it("AC-338: a second docked does not restart the window", () => {
    const state = play([...interrupted, vac(D + 50, "returning"), vac(D + 100, "docked")]);

    expect(nextDeadline(state)).toBe(D + WINDOW);
  });

  it("AC-338: the run ends 360 s after the first docked even if the robot docked again later", () => {
    const events = [...interrupted, vac(D + 50, "returning"), vac(D + 100, "docked")];

    expect(view([...events, clock(D + WINDOW - 1)]).phase).toBe("running");
    expect(view([...events, clock(D + WINDOW)]).phase).toBe("completed");
  });

  it("AC-322: the rating stays that of the first docked when the robot docks again after returning", () => {
    const events = [
      ...bothVisited(),
      vac(D, "docked"),
      vac(D + 50, "returning"),
      vac(D + 100, "docked"),
      clock(D + WINDOW),
    ];

    expect(view(events).phase).toBe("aborted");
  });

  it("AC-338: idle right after cleaning (stop in the room, no docked before) ends the run at once", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), vac(T + 60, "idle")]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["Kitchen:open", "Hallway:open"]]);
  });

  it("AC-338: idle right after returning (no docked before) ends the run at once", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 60, "returning"),
      vac(T + 90, "idle"),
    ]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-338: idle after a resumed stretch ends the run at once, the earlier docked gives no window", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      vac(T + 150, "cleaning"),
      vac(T + 200, "idle"),
    ]);

    expect(v.phase).toBe("aborted");
  });
});

describe("rooms rest during the window (AC-330)", () => {
  const interrupted = [
    ...begin(),
    room(T + 10, "Kitchen"),
    vac(T + 100, "returning"),
    vac(T + 160, "docked"),
  ];

  it("AC-330: a planned room reported at the station does not change any row", () => {
    const v = view([...interrupted, room(T + 200, "Hallway")]);

    expect([v.phase, rowsOf(v)]).toEqual(["running", ["Kitchen:running", "Hallway:open"]]);
  });

  it("AC-330: a room outside the plan reported at the station is no passage", () => {
    const v = view([...interrupted, room(T + 200, "Dining room")]);

    expect([v.passing, v.current, rowsOf(v)]).toEqual([
      null,
      "Kitchen",
      ["Kitchen:running", "Hallway:open"],
    ]);
  });

  it("AC-330: a room reported at the station does not count when the run ends at the window", () => {
    const v = view([...interrupted, room(T + 200, "Hallway"), clock(T + 160 + WINDOW)]);

    expect([v.phase, rowsOf(v)]).toEqual(["aborted", ["Kitchen:open", "Hallway:open"]]);
  });

  it("AC-330: after the resume an unchanged station room keeps the room that ran before", () => {
    const v = view([...interrupted, room(T + 200, "Hallway"), vac(T + 300, "cleaning")]);

    expect([v.current, rowsOf(v)]).toEqual(["Kitchen", ["Kitchen:running", "Hallway:open"]]);
  });

  it("AC-330: after the resume the next change of the room sensor is a room report again", () => {
    const v = view([
      ...interrupted,
      room(T + 200, "Hallway"),
      vac(T + 300, "cleaning"),
      room(T + 350, "Kitchen"),
      room(T + 400, "Hallway"),
    ]);

    expect(rowsOf(v)).toEqual(["Hallway:running", "Kitchen:done"]);
  });

  it("AC-330: a run without plan keeps its last reported room while a room changes at the station", () => {
    const v = view([
      ...beginWithoutPlan(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "docked"),
      room(T + 150, "Hallway"),
    ]);

    expect([v.phase, v.current]).toEqual(["running", "Kitchen"]);
  });
});

describe("prior value rests during the window (AC-339)", () => {
  /** Room sensor says Kitchen before the run starts (prior value); docked directly after 30 s. */
  const priorRun = [
    vac(T - 100, "docked"),
    room(T - 90, "Kitchen"),
    plan(),
    vac(T, "cleaning"),
    vac(T + 30, "docked"),
  ];

  it("AC-339: the time at the station does not use up the prior grace period", () => {
    const v = view([...priorRun, clock(T + 250)]);

    expect([v.phase, v.waiting]).toEqual(["running", true]);
  });

  it("AC-339: during the window only the window deadline is pending", () => {
    expect(nextDeadline(play(priorRun))).toBe(T + 30 + WINDOW);
  });

  it("AC-339: after the resume the remaining 55 s of the grace period are pending", () => {
    const state = play([...priorRun, vac(T + 300, "cleaning")]);

    expect(nextDeadline(state)).toBe(T + 300 + 55);
  });

  it("AC-339: the prior value still waits one second before the remaining grace period ends", () => {
    const v = view([...priorRun, vac(T + 300, "cleaning"), clock(T + 300 + 54)]);

    expect([v.waiting, rowsOf(v)]).toEqual([true, ["Kitchen:open", "Hallway:open"]]);
  });

  it("AC-339: the prior value counts when the remaining grace period has passed", () => {
    const v = view([...priorRun, vac(T + 300, "cleaning"), clock(T + 300 + 55)]);

    expect([v.waiting, v.current, rowsOf(v)]).toEqual([
      false,
      "Kitchen",
      ["Kitchen:running", "Hallway:open"],
    ]);
  });
});
