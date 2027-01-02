import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  type RowStatus,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/** Relative timestamps in seconds; T is the moment the vacuum starts cleaning. */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
  { id: 17, name: "Bathroom" },
  { id: 18, name: "Guest room" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const err = (at: number, error: string): RunEvent => ({ type: "error", at, error });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const job = (overrides: Partial<Job> = {}): Job => ({
  map_flag: 0,
  started_at: T - 5,
  repeat: 1,
  segments: [22, 19],
  ...overrides,
});
const plan = (
  jobOverrides: Partial<Job> | null = {},
  extra: Partial<Extract<RunEvent, { type: "plan" }>> = {},
): RunEvent => ({
  type: "plan",
  at: T - 4,
  job: jobOverrides === null ? null : job(jobOverrides),
  map_flag: 0,
  rooms: ROOMS,
  ...extra,
});

/** Docked robot, plan written, vacuum starts a segment cleaning at T. */
const begin = (jobOverrides: Partial<Job> | null = {}): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(jobOverrides),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const statuses = (v: RunView): RowStatus[] => v.rows.map((row) => row.status);
/** A docked run ends 360 s after its first `docked` (ADR 0010, AC-322): lets the resume window expire. */
const afterWindow = (events: readonly RunEvent[]): RunEvent[] => [
  ...events,
  { type: "clock", at: (events.at(-1)?.at ?? 0) + 360 },
];

describe("run start and plan assignment (F-3, AC-78, AC-79)", () => {
  it("AC-68: lists planned rooms in room list order with open status", () => {
    const v = view(begin({ segments: [19, 22, 16] }));

    expect(v.has_plan).toBe(true);
    expect(v.rows).toEqual([
      { segment_id: 22, name: "Kitchen", status: "open" },
      { segment_id: 19, name: "Hallway", status: "open" },
      { segment_id: 16, name: "Dining room", status: "open" },
    ]);
  });

  it("AC-68: reports x of n done as done_count and total", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), room(T + 400, "Hallway")]);

    expect([v.done_count, v.total]).toEqual([1, 2]);
  });

  it("F-3: has no run before any cleaning started", () => {
    const v = view([vac(T - 100, "docked"), plan()]);

    expect([v.phase, v.rows]).toEqual(["none", []]);
  });

  it("F-3: a cleaning without a known docked or idle predecessor is not a run start", () => {
    expect(view([vac(T, "cleaning")]).phase).toBe("none");
  });

  it("F-3: a resume from paused is not a new run start", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 50, "paused"),
      vac(T + 60, "cleaning"),
    ]);

    expect(statuses(v)).toEqual(["running", "open"]);
  });

  it("F-3: a start from idle begins a run", () => {
    const v = view([vac(T - 100, "idle"), plan(), vac(T, "cleaning")]);

    expect([v.phase, v.has_plan]).toEqual(["running", true]);
  });

  it("AC-78: accepts a plan written exactly 600 s before the start (AC-317, AC-336)", () => {
    const v = view([vac(T - 700, "docked"), plan({ started_at: T - 600 }), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-78: falls back when the plan is older than 600 s (AC-318, AC-336)", () => {
    const v = view([vac(T - 700, "docked"), plan({ started_at: T - 601 }), vac(T, "cleaning")]);

    expect([v.has_plan, v.notice]).toEqual([false, "plan_unknown"]);
  });

  it("AC-78: falls back when the plan was written more than 30 s after the vacuum started", () => {
    const v = view([vac(T - 100, "docked"), plan({ started_at: T + 31 }), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-78: falls back when no plan was ever received", () => {
    const v = view([vac(T - 100, "docked"), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-78: falls back when the plan belongs to another map", () => {
    const v = view([vac(T - 100, "docked"), plan({ map_flag: 1 }), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-78: falls back when a planned segment is not a room of the selected map", () => {
    const v = view([vac(T - 100, "docked"), plan({ segments: [22, 99] }), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-78: falls back when no map is selected", () => {
    const v = view([vac(T - 100, "docked"), plan({}, { map_flag: null }), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-79: falls back without throwing when the helper content is invalid", () => {
    const v = view([vac(T - 100, "docked"), plan(null), vac(T, "cleaning")]);

    expect([v.phase, v.has_plan]).toEqual(["running", false]);
  });

  it("AC-78: does not reuse a plan for a second run started in the app", () => {
    const events = [
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 60, "idle"),
      vac(T + 90, "cleaning"),
    ];

    expect(view(events).has_plan).toBe(false);
  });

  it("AC-78: a status sensor reporting a whole cleaning drops the plan", () => {
    const v = view([vac(T - 100, "docked"), plan(), vac(T, "cleaning"), status(T + 1, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-78: a whole cleaning reported before the vacuum starts also rules out the plan", () => {
    const v = view([vac(T - 100, "docked"), plan(), status(T - 1, "cleaning"), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-77: a room outside the plan reported before the run started changes no status", () => {
    const v = view([vac(T - 100, "docked"), room(T - 90, "Bathroom"), plan(), vac(T, "cleaning")]);

    expect(statuses(v)).toEqual(["open", "open"]);
  });

  it("AC-77: ignores room events while no run exists", () => {
    const v = view([vac(T - 100, "docked"), room(T - 50, "Kitchen")]);

    expect([v.phase, v.current, v.rows]).toEqual(["none", null, []]);
  });
});

describe("room status (AC-69 to AC-75)", () => {
  it("AC-69: marks the reported first planned room as running", () => {
    const v = view([...begin(), room(T + 10, "Kitchen")]);

    expect([statuses(v), v.current]).toEqual([["running", "open"], "Kitchen"]);
  });

  it("AC-69: ignores empty and unknown room reports", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 20, null),
      room(T + 30, "unknown"),
    ]);

    expect([statuses(v), v.current]).toEqual([["running", "open"], "Kitchen"]);
  });

  it("AC-70: marks the left room done when the next planned room is reported", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), room(T + 400, "Hallway")]);

    expect([statuses(v), v.current]).toEqual([["running", "done"], "Hallway"]);
  });

  it("AC-74: leaves statuses unchanged for a room outside the plan", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), room(T + 100, "Dining room")]);

    expect([statuses(v), v.current, v.passing]).toEqual([
      ["running", "open"],
      "Kitchen",
      "Dining room",
    ]);
  });

  it("AC-74: clears the passage when the room report ends", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 100, "Dining room"),
      room(T + 130, "Kitchen"),
    ]);

    expect([statuses(v), v.passing]).toEqual([["running", "open"], null]);
  });

  it("AC-75: keeps the room running across repeated reports of the same room", () => {
    const v = view([
      ...begin({ repeat: 2 }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Dining room"),
      room(T + 330, "Kitchen"),
    ]);

    expect([statuses(v), v.current]).toEqual([["running", "open"], "Kitchen"]);
  });

  it("AC-75: marks a room done only when the next planned room runs (22, 22, 19, 19)", () => {
    const v = view([
      ...begin({ repeat: 2 }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Dining room"),
      room(T + 330, "Kitchen"),
      room(T + 600, "Hallway"),
    ]);

    expect(statuses(v)).toEqual(["running", "done"]);
  });
});

describe("run end, pause and error (AC-71, AC-76, F-3, F-7)", () => {
  const midRun = [...begin(), room(T + 10, "Kitchen"), room(T + 400, "Hallway")];

  it("AC-71: completes the run when the robot returns and docks with all rooms done", () => {
    const v = view(afterWindow([...midRun, vac(T + 800, "returning"), vac(T + 860, "docked")]));

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-71: keeps the completed run visible while the dock works", () => {
    const v = view(
      afterWindow([
        ...midRun,
        vac(T + 800, "returning"),
        vac(T + 860, "docked"),
        status(T + 861, "emptying_the_bin"),
        status(T + 900, "washing_the_mop"),
        status(T + 1200, "charging"),
      ]),
    );

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-71: the returning state alone does not end the run", () => {
    const v = view([...midRun, vac(T + 800, "returning")]);

    expect(["running", "paused"]).toContain(v.phase);
    expect(statuses(v)).toEqual(["running", "done"]);
  });

  it("AC-76: a stop (idle) aborts the run and leaves unreached rooms open", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      vac(T + 60, "idle"),
    ]);

    expect(v.phase).toBe("aborted");
    expect(statuses(v)).toEqual(["open", "open", "open"]);
  });

  it("AC-76: a return to the dock with open rooms aborts and keeps the last active room open", () => {
    const v = view(
      afterWindow([
        ...begin(),
        room(T + 10, "Kitchen"),
        vac(T + 100, "returning"),
        vac(T + 160, "docked"),
      ]),
    );

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open", "open"]]);
  });

  it("AC-76: docking does not turn an aborted run into a completed one", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 60, "idle"),
      vac(T + 120, "docked"),
    ]);

    expect(v.phase).toBe("aborted");
  });

  it("AC-76: a stopped run stays visible until the next run", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), vac(T + 60, "idle")]);

    expect([v.phase, v.rows.length]).toEqual(["aborted", 2]);
  });

  it("AC-76: an error followed by paused does not abort the run", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "error"),
      vac(T + 101, "paused"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["paused", ["running", "open"]]);
  });

  it("AC-76: the error state alone does not abort the run", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), vac(T + 100, "error")]);

    expect(v.phase).not.toBe("aborted");
  });

  it("AC-71: an unavailable vacuum does not end the run", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "unavailable"),
      vac(T + 130, "cleaning"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["running", ["running", "open"]]);
  });

  it("F-3: a pause keeps the statuses and reports the paused phase", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), vac(T + 100, "paused")]);

    expect([v.phase, statuses(v), v.current]).toEqual(["paused", ["running", "open"], "Kitchen"]);
  });

  it("F-3: resuming continues the same run and the next room", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "paused"),
      vac(T + 160, "cleaning"),
      room(T + 200, "Hallway"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["running", ["running", "done"]]);
  });

  it("F-7: remembers the error text although the sensor returns to none", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "error"),
      err(T + 100, "wheels_suspended"),
      vac(T + 101, "paused"),
      err(T + 102, "none"),
    ]);

    expect(v.error).toBe("wheels_suspended");
  });

  it("F-7: remembers an error text that arrives after the error state", () => {
    const v = view([
      ...begin(),
      vac(T + 100, "error"),
      err(T + 101, "wheels_suspended"),
      vac(T + 102, "paused"),
    ]);

    expect(v.error).toBe("wheels_suspended");
  });

  it("F-7: shows no error text for a run without error", () => {
    expect(view([...begin(), err(T + 5, "none")]).error).toBeNull();
  });

  it("AC-120: hides the error text after a stop and also when a new run begins", () => {
    const stopped = [
      ...begin(),
      err(T + 100, "wheels_suspended"),
      vac(T + 110, "paused"),
      vac(T + 200, "idle"),
    ];

    expect(view(stopped).error).toBeNull();
    expect(view([...stopped, vac(T + 300, "cleaning")]).error).toBeNull();
  });

  it("F-7: ignores error sensor values while no run exists", () => {
    expect(view([vac(T - 100, "docked"), err(T - 50, "wheels_suspended")]).error).toBeNull();
  });
});

describe("fallback without a plan (AC-77, F-8)", () => {
  const noPlan = [vac(T - 100, "docked"), vac(T, "cleaning"), status(T + 1, "segment_cleaning")];

  it("AC-77: shows the active room and the unknown-plan notice", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen")]);

    expect([v.has_plan, v.current, v.notice]).toEqual([false, "Kitchen", "plan_unknown"]);
  });

  it("AC-77: a room that was left is not marked done, there are no rows", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen"), room(T + 70, "Hallway")]);

    expect([v.rows, v.done_count, v.current]).toEqual([[], 0, "Hallway"]);
  });

  it("AC-77: the unknown-plan notice stays after the run ended", () => {
    const v = view(
      afterWindow([
        ...noPlan,
        room(T + 10, "Kitchen"),
        vac(T + 100, "returning"),
        vac(T + 160, "docked"),
      ]),
    );

    expect([v.phase, v.notice]).toEqual(["ended", "plan_unknown"]);
  });

  it("AC-77: shows nothing and no notice while no run exists", () => {
    const v = view([vac(T - 100, "docked")]);

    expect([v.rows, v.notice]).toEqual([[], null]);
  });

  it("F-8: a start after a stop begins a new run without the old plan", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 60, "idle"),
      vac(T + 90, "cleaning"),
      status(T + 91, "cleaning"),
    ]);

    expect([v.phase, v.has_plan, v.rows, v.notice]).toEqual(["running", false, [], "plan_unknown"]);
  });

  it("F-8: a fresh plan does not apply to a whole cleaning reported as cleaning", () => {
    const v = view([
      ...begin(),
      vac(T + 60, "idle"),
      plan({ started_at: T + 70, segments: [22, 19] }, { at: T + 71 }),
      vac(T + 90, "cleaning"),
      status(T + 91, "cleaning"),
    ]);

    expect(v.has_plan).toBe(false);
  });
});

describe("replays of recorded runs (structure of 2026-12-22)", () => {
  it("replay a: Hallway is visited at its first report, Bathroom is a passage, Kitchen runs after it", () => {
    const events = [
      vac(T - 100, "docked"),
      room(T - 90, "Guest room"),
      plan(),
      vac(T, "cleaning"),
      status(T + 1, "segment_cleaning"),
      room(T + 10, "Hallway"),
      room(T + 35, "Bathroom"),
      room(T + 55, "Kitchen"),
    ];
    const v = view(events);

    expect([statuses(v), v.current, v.passing, v.notice]).toEqual([
      ["running", "done"],
      "Kitchen",
      null,
      null,
    ]);
  });

  it("replay a: a planned Hallway runs at its first report and is no passage", () => {
    const v = view([...begin(), room(T + 10, "Hallway")]);

    expect([statuses(v), v.passing]).toEqual([["running", "open"], null]);
  });

  it("replay a: completes after Kitchen, Hallway, returning and docked", () => {
    const events = [
      ...begin(),
      room(T + 10, "Hallway"),
      room(T + 35, "Bathroom"),
      room(T + 55, "Kitchen"),
      room(T + 595, "Hallway"),
      vac(T + 1250, "returning"),
      vac(T + 1300, "docked"),
      status(T + 1301, "washing_the_mop"),
    ];
    const v = view(afterWindow(events));

    expect([v.phase, statuses(v), v.notice, v.error]).toEqual([
      "completed",
      ["done", "done"],
      null,
      null,
    ]);
  });

  it("replay b: a Dining room passage between Kitchen and Hallway keeps the order (repeat 2)", () => {
    const events = [...begin({ repeat: 2 }), room(T + 20, "Kitchen"), room(T + 560, "Dining room")];
    const v = view(events);

    expect([statuses(v), v.passing]).toEqual([["running", "open"], "Dining room"]);
  });

  it("replay b: Hallway runs after the passage and the run completes", () => {
    const events = [
      ...begin({ repeat: 2 }),
      room(T + 20, "Kitchen"),
      room(T + 560, "Dining room"),
      room(T + 590, "Hallway"),
      vac(T + 1200, "returning"),
      vac(T + 1260, "docked"),
    ];
    const v = view(afterWindow(events));

    expect([v.phase, statuses(v), v.passing]).toEqual(["completed", ["done", "done"], null]);
  });

  it("replay c: a stop aborts, the later start is a whole cleaning without plan", () => {
    const events = [
      ...begin(),
      room(T + 20, "Kitchen"),
      vac(T + 300, "idle"),
      vac(T + 320, "cleaning"),
      status(T + 321, "cleaning"),
    ];
    const v = view(events);

    expect([v.phase, v.has_plan, v.rows]).toEqual(["running", false, []]);
  });

  it("replay c: the aborted run is still reported before the new start", () => {
    const v = view([...begin(), room(T + 20, "Kitchen"), vac(T + 300, "idle")]);

    expect([v.phase, statuses(v).at(-1)]).toEqual(["aborted", "open"]);
  });

  it("replay d: pause and immediate resume keep the room and continue the run", () => {
    const events = [
      ...begin(),
      room(T + 20, "Kitchen"),
      vac(T + 100, "paused"),
      vac(T + 160, "cleaning"),
    ];
    const v = view(events);

    expect([v.phase, statuses(v), v.current]).toEqual(["running", ["running", "open"], "Kitchen"]);
  });

  it("replay e: wheels_suspended error, paused after 1 s, error text remembered", () => {
    const events = [
      ...begin(),
      room(T + 20, "Kitchen"),
      vac(T + 100, "error"),
      err(T + 100, "wheels_suspended"),
      vac(T + 101, "paused"),
      err(T + 102, "none"),
    ];
    const v = view(events);

    expect([v.phase, v.error, statuses(v)]).toEqual([
      "paused",
      "wheels_suspended",
      ["running", "open"],
    ]);
  });

  it("replay e: resuming after the error continues the plan", () => {
    const events = [
      ...begin(),
      room(T + 20, "Kitchen"),
      vac(T + 100, "error"),
      err(T + 100, "wheels_suspended"),
      vac(T + 101, "paused"),
      err(T + 102, "none"),
      vac(T + 200, "cleaning"),
      room(T + 500, "Hallway"),
    ];
    const v = view(events);

    expect([v.phase, v.has_plan, statuses(v)]).toEqual(["running", true, ["running", "done"]]);
  });
});

describe("reducer properties", () => {
  /** Small seeded generator so that the generated sequences are reproducible. */
  const lcg = (seed: number) => {
    let value = seed;
    return (limit: number): number => {
      value = (value * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      return Math.floor((value / 4_294_967_296) * limit);
    };
  };
  const NAMES = ["Kitchen", "Hallway", "Dining room", "Bathroom", null, "unknown"];
  const SAFE_STATES: VacuumState[] = ["cleaning", "paused", "error", "returning", "unavailable"];

  const generate = (seed: number): RunEvent[] => {
    const next = lcg(seed);
    let at = T + 2;
    const events: RunEvent[] = [];
    for (let i = 0; i < 40; i++) {
      at += 1 + next(90);
      const kind = next(5);
      if (kind === 0) events.push(vac(at, SAFE_STATES[next(SAFE_STATES.length)] ?? "cleaning"));
      else if (kind === 1) events.push(err(at, next(2) === 0 ? "none" : "wheels_suspended"));
      else events.push(room(at, NAMES[next(NAMES.length)] ?? null));
    }
    return events;
  };
  const planned = begin({ segments: [22, 19, 16, 17] });

  it("reduces the same events to the same state on two devices (AC-67)", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const events = [...planned, ...generate(seed)];

      expect(play(events)).toEqual(play(events));
      expect(selectRunView(play(events))).toEqual(selectRunView(play(events)));
    }
  });

  it("does not mutate the state it is given", () => {
    const state = play(planned);
    const before = structuredClone(state);

    reduce(state, room(T + 10, "Kitchen"));

    expect(state).toEqual(before);
  });

  it("keeps done_count equal to the number of done rows and at most one running row", () => {
    for (let seed = 1; seed <= 40; seed++) {
      let state = play(planned);
      for (const event of generate(seed)) {
        state = reduce(state, event);
        const v = selectRunView(state);
        expect(v.done_count).toBe(v.rows.filter((row) => row.status === "done").length);
        expect(v.rows.filter((row) => row.status === "running").length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("is idempotent when the same event is applied twice", () => {
    for (let seed = 1; seed <= 25; seed++) {
      let state = play(planned);
      for (const event of generate(seed)) {
        const once = reduce(state, event);

        expect(selectRunView(reduce(once, event))).toEqual(selectRunView(once));
        state = once;
      }
    }
  });
});
