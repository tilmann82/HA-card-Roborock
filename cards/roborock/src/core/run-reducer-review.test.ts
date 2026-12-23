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

/** Tests for the findings of the review of increment 12 (AC-76, AC-78, AC-120, AC-140 to AC-142, F-9). */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
  { id: 17, name: "Bathroom" },
  { id: 18, name: "Guest room" },
];
const DUPLICATE_ROOMS = [
  { id: 1, name: "Bedroom" },
  { id: 2, name: "Hallway" },
  { id: 3, name: "Bedroom" },
  { id: 4, name: "Office" },
];
/** Same rooms, Hallway listed first: plan Hallway, Bedroom, Bedroom (plan rows follow the room list). */
const HALLWAY_FIRST_ROOMS = [
  { id: 2, name: "Hallway" },
  { id: 1, name: "Bedroom" },
  { id: 3, name: "Bedroom" },
  { id: 4, name: "Office" },
];
/** Same rooms, both bedrooms listed first: plan Bedroom, Bedroom, Hallway. */
const BEDROOMS_FIRST_ROOMS = [
  { id: 1, name: "Bedroom" },
  { id: 3, name: "Bedroom" },
  { id: 2, name: "Hallway" },
  { id: 4, name: "Office" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const err = (at: number, error: string): RunEvent => ({ type: "error", at, error });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const tick = (at: number): RunEvent => ({ type: "tick", at });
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
const begin = (jobOverrides: Partial<Job> | null = {}): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(jobOverrides),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
/** Same as `begin`, but with duplicate room names in the plan (AC-140). */
const beginDuplicates = (
  segments: number[],
  rooms: readonly { id: number; name: string }[] = DUPLICATE_ROOMS,
): RunEvent[] => [
  vac(T - 100, "docked"),
  plan({ segments }, { rooms }),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const statuses = (v: RunView): RowStatus[] => v.rows.map((row) => row.status);

describe("plan window (AC-78, F-9)", () => {
  it.each([
    [-30, true],
    [-31, false],
    [0, true],
    [120, true],
    [121, false],
  ])("AC-78: run start minus started_at = %i s gives has_plan %s", (delta, accepted) => {
    const v = view([vac(T - 300, "docked"), plan({ started_at: T - delta }), vac(T, "cleaning")]);

    expect(v.has_plan).toBe(accepted);
  });

  it.each([
    [20, false],
    [30, false],
    [31, true],
  ])(
    "AC-78: an earlier run start %i s before started_at gives has_plan %s for the later run",
    (before, accepted) => {
      const v = view([
        vac(T - 300, "docked"),
        vac(T - before, "cleaning"),
        vac(T - before + 5, "idle"),
        plan({ started_at: T }),
        vac(T + 10, "cleaning"),
      ]);

      expect(v.has_plan).toBe(accepted);
    },
  );

  it("AC-78: a plan is assigned to the first matching run start only", () => {
    const v = view([
      ...begin(),
      vac(T + 40, "idle"),
      vac(T + 60, "cleaning"),
      status(T + 61, "segment_cleaning"),
    ]);

    expect(v.has_plan).toBe(false);
  });
});

describe("abort keeps the running room open (AC-76, F-9)", () => {
  const threeRooms = begin({ segments: [22, 19, 16] });

  it("AC-76: a stop (idle) during the first room leaves every room open", () => {
    const v = view([...threeRooms, room(T + 10, "Kitchen"), vac(T + 60, "idle")]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open", "open", "open"]]);
  });

  it("AC-76: a stop keeps finished rooms done and the running room open", () => {
    const v = view([
      ...threeRooms,
      room(T + 10, "Kitchen"),
      room(T + 400, "Hallway"),
      vac(T + 500, "idle"),
    ]);

    expect([statuses(v), v.done_count, v.next]).toEqual([["done", "open", "open"], 1, null]);
  });

  it("AC-76: returning and docking with open rooms keeps the running room open", () => {
    const v = view([
      ...threeRooms,
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 160, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open", "open", "open"]]);
  });

  it("AC-76: returning and docking with another room still open aborts the second room too", () => {
    const v = view([
      ...threeRooms,
      room(T + 10, "Kitchen"),
      room(T + 400, "Hallway"),
      vac(T + 500, "returning"),
      vac(T + 560, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["done", "open", "open"]]);
  });

  it("AC-76: returning and docking without further open rooms completes and finishes the room", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 400, "Hallway"),
      vac(T + 800, "returning"),
      vac(T + 860, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-76: paused followed by docked aborts and keeps the room open", () => {
    const v = view([
      ...begin({ segments: [22] }),
      room(T + 10, "Kitchen"),
      vac(T + 100, "paused"),
      vac(T + 200, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open"]]);
  });

  it("AC-76: paused followed by idle aborts and keeps the room open", () => {
    const v = view([
      ...begin({ segments: [22] }),
      room(T + 10, "Kitchen"),
      vac(T + 100, "paused"),
      vac(T + 200, "idle"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open"]]);
  });

  it("AC-76: an error that ends the run without returning aborts and keeps the room open", () => {
    const v = view([
      ...begin({ segments: [22] }),
      room(T + 10, "Kitchen"),
      vac(T + 100, "error"),
      err(T + 100, "wheels_suspended"),
      vac(T + 160, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open"]]);
  });

  it("AC-76: an error that is resumed and ends regularly still completes", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 400, "Hallway"),
      vac(T + 500, "error"),
      err(T + 500, "wheels_suspended"),
      vac(T + 501, "paused"),
      vac(T + 600, "cleaning"),
      vac(T + 900, "returning"),
      vac(T + 960, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });
});

describe("error text visibility (AC-120, F-9)", () => {
  const errored = [
    ...begin(),
    room(T + 10, "Kitchen"),
    vac(T + 100, "error"),
    err(T + 100, "wheels_suspended"),
  ];

  it("AC-120: shows the error text in the error state", () => {
    expect(view(errored).error).toBe("wheels_suspended");
  });

  it("AC-120: keeps showing the error text in paused after the sensor returns to none", () => {
    const v = view([...errored, vac(T + 101, "paused"), err(T + 102, "none")]);

    expect(v.error).toBe("wheels_suspended");
  });

  it("AC-120: clears the error text when the vacuum resumes", () => {
    const v = view([...errored, vac(T + 101, "paused"), vac(T + 200, "cleaning")]);

    expect(v.error).toBeNull();
  });

  it("AC-120: keeps the error text while the vacuum is unavailable during paused", () => {
    const v = view([...errored, vac(T + 101, "paused"), vac(T + 150, "unavailable")]);

    expect(v.error).toBe("wheels_suspended");
  });

  it("AC-120: unavailable between paused and cleaning does not keep the error text", () => {
    const v = view([
      ...errored,
      vac(T + 101, "paused"),
      vac(T + 150, "unavailable"),
      vac(T + 200, "cleaning"),
    ]);

    expect(v.error).toBeNull();
  });

  it("AC-120: a later error replaces the earlier text", () => {
    const v = view([
      ...errored,
      vac(T + 101, "paused"),
      vac(T + 200, "cleaning"),
      vac(T + 300, "error"),
      err(T + 300, "main_brush_stuck"),
      vac(T + 301, "paused"),
    ]);

    expect(v.error).toBe("main_brush_stuck");
  });

  it("AC-120: shows no error text after a stop", () => {
    const v = view([...errored, vac(T + 101, "paused"), vac(T + 200, "idle")]);

    expect([v.phase, v.error]).toEqual(["aborted", null]);
  });

  it("AC-120: shows no error text after a completed run that continued past the error", () => {
    const v = view([
      ...errored,
      vac(T + 101, "paused"),
      vac(T + 200, "cleaning"),
      room(T + 400, "Hallway"),
      vac(T + 800, "returning"),
      vac(T + 860, "docked"),
    ]);

    expect([v.phase, v.error]).toEqual(["completed", null]);
  });
});

describe("rooms with the same name (AC-140, F-9)", () => {
  it("AC-140: a repeated name goes to the next open room of that name in plan order", () => {
    const v = view([
      ...beginDuplicates([1, 2, 3]),
      room(T + 10, "Bedroom"),
      room(T + 300, "Hallway"),
      room(T + 600, "Bedroom"),
    ]);

    expect([statuses(v), v.current, v.notice]).toEqual([
      ["done", "done", "running"],
      "Bedroom",
      null,
    ]);
  });

  it("AC-140: the running room of that name stays running when the name is reported again", () => {
    const v = view([
      ...beginDuplicates([1, 2, 3]),
      room(T + 10, "Bedroom"),
      room(T + 50, null),
      room(T + 100, "Bedroom"),
      tick(T + 400),
    ]);

    expect(statuses(v)).toEqual(["running", "open", "open"]);
  });

  it("AC-140: a later report of a finished name is a passage when all rooms of that name are done", () => {
    const v = view([
      ...beginDuplicates([1, 2, 3, 4]),
      room(T + 10, "Bedroom"),
      room(T + 300, "Hallway"),
      room(T + 600, "Bedroom"),
      room(T + 900, "Office"),
      room(T + 1000, "Bedroom"),
      tick(T + 1200),
    ]);

    expect([statuses(v), v.current, v.passing]).toEqual([
      ["done", "done", "done", "running"],
      "Office",
      "Bedroom",
    ]);
  });

  it("AC-140: a name whose first open room is not next follows the 60 s rule (59 s: passage)", () => {
    const v = view([
      ...beginDuplicates([2, 1, 3], HALLWAY_FIRST_ROOMS),
      room(T + 10, "Bedroom"),
      tick(T + 69),
    ]);

    expect([statuses(v), v.passing, v.notice]).toEqual([["open", "open", "open"], "Bedroom", null]);
  });

  it("AC-140: a name whose first open room is not next runs that room after 60 s with a notice", () => {
    const v = view([
      ...beginDuplicates([2, 1, 3], HALLWAY_FIRST_ROOMS),
      room(T + 10, "Bedroom"),
      tick(T + 70),
    ]);

    expect([statuses(v), v.notice]).toEqual([["open", "running", "open"], "out_of_order"]);
  });

  it("AC-140: directly consecutive rooms of one name keep the second open (known limit)", () => {
    const v = view([
      ...beginDuplicates([1, 3, 2], BEDROOMS_FIRST_ROOMS),
      room(T + 10, "Bedroom"),
      tick(T + 400),
    ]);

    expect([statuses(v), v.next]).toEqual([["running", "open", "open"], "Bedroom"]);
  });

  it("AC-140: the report after consecutive same-name rooms is a deviation after 59 s (passage)", () => {
    const v = view([
      ...beginDuplicates([1, 3, 2], BEDROOMS_FIRST_ROOMS),
      room(T + 10, "Bedroom"),
      room(T + 400, "Hallway"),
      tick(T + 459),
    ]);

    expect([statuses(v), v.passing, v.notice]).toEqual([
      ["running", "open", "open"],
      "Hallway",
      null,
    ]);
  });

  it("AC-140: the report after consecutive same-name rooms is a deviation after 60 s (notice)", () => {
    const v = view([
      ...beginDuplicates([1, 3, 2], BEDROOMS_FIRST_ROOMS),
      room(T + 10, "Bedroom"),
      room(T + 400, "Hallway"),
      tick(T + 460),
    ]);

    expect([statuses(v), v.current, v.notice]).toEqual([
      ["done", "open", "running"],
      "Hallway",
      "out_of_order",
    ]);
  });
});

describe("late plan (AC-141, F-9)", () => {
  const started = [vac(T - 100, "docked"), vac(T, "cleaning"), status(T + 1, "segment_cleaning")];

  it("AC-141: a plan arriving mid-run is adopted and equals tracking the run from the start", () => {
    const rooms = [room(T + 10, "Kitchen"), room(T + 400, "Hallway")];
    const late = view([...started, ...rooms, plan({}, { at: T + 450 })]);
    const early = view([...begin(), ...rooms]);

    expect(late).toEqual(early);
    expect([late.has_plan, statuses(late)]).toEqual([true, ["done", "running"]]);
  });

  it("AC-141: dwell times of rooms reported before the plan count from their timestamps", () => {
    const v = view([
      ...started,
      room(T + 10, "Kitchen"),
      room(T + 100, "Dining room"),
      plan({ segments: [22, 19, 16] }, { at: T + 500 }),
    ]);

    expect([statuses(v), v.current, v.notice]).toEqual([
      ["done", "open", "running"],
      "Dining room",
      "out_of_order",
    ]);
  });

  it("AC-141: a room reported for under 60 s before the plan stays a passage", () => {
    const v = view([
      ...started,
      room(T + 10, "Kitchen"),
      room(T + 100, "Dining room"),
      plan({ segments: [22, 19, 16] }, { at: T + 130 }),
    ]);

    expect([statuses(v), v.passing]).toEqual([["running", "open", "open"], "Dining room"]);
  });

  it("AC-141: replaces the fallback when a valid plan follows an invalid helper content", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan(null),
      vac(T, "cleaning"),
      room(T + 10, "Kitchen"),
      plan({}, { at: T + 50 }),
    ]);

    expect([v.has_plan, statuses(v), v.notice]).toEqual([true, ["running", "open"], null]);
  });

  it.each([
    ["written 31 s after the run start", { started_at: T + 31 }],
    ["written 121 s before the run start", { started_at: T - 121 }],
    ["for another map", { map_flag: 1 }],
  ])("AC-141: a late plan %s keeps the fallback", (_name, overrides) => {
    const v = view([...started, room(T + 10, "Kitchen"), plan(overrides, { at: T + 50 })]);

    expect([v.has_plan, v.notice, v.current]).toEqual([false, "order_unknown", "Kitchen"]);
  });

  it("AC-141: a late plan is rejected when another run began shortly before its started_at", () => {
    const v = view([
      vac(T - 300, "docked"),
      vac(T - 20, "cleaning"),
      vac(T - 15, "idle"),
      vac(T + 10, "cleaning"),
      room(T + 20, "Kitchen"),
      plan({ started_at: T }, { at: T + 50 }),
    ]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-141: a late plan is rejected after the status sensor reported a whole cleaning", () => {
    const v = view([
      vac(T - 100, "docked"),
      vac(T, "cleaning"),
      status(T + 1, "cleaning"),
      plan({}, { at: T + 50 }),
    ]);

    expect(v.has_plan).toBe(false);
  });

  it("AC-141: a plan arriving after the run ended does not change the ended run", () => {
    const v = view([
      ...started,
      room(T + 10, "Kitchen"),
      vac(T + 60, "idle"),
      plan({}, { at: T + 100 }),
    ]);

    expect([v.phase, v.has_plan]).toEqual(["aborted", false]);
  });

  it("AC-141: without a known run start no plan is assigned (AC-80)", () => {
    const v = view([vac(T, "cleaning"), room(T + 10, "Kitchen"), plan({}, { at: T + 50 })]);

    expect([v.phase, v.has_plan, v.rows]).toEqual(["none", false, []]);
  });
});

describe("unavailable and unknown vacuum states (AC-142, F-9)", () => {
  it.each(["unavailable", "unknown"] as const)(
    "AC-142: docked, %s, cleaning starts a run with the plan",
    (gap) => {
      const v = view([
        vac(T - 100, "docked"),
        plan(),
        vac(T - 50, gap),
        vac(T, "cleaning"),
        status(T + 1, "segment_cleaning"),
      ]);

      expect([v.phase, v.has_plan]).toEqual(["running", true]);
    },
  );

  it("AC-142: idle, unknown, cleaning starts a run", () => {
    const v = view([vac(T - 100, "idle"), vac(T - 50, "unknown"), vac(T, "cleaning")]);

    expect(v.phase).toBe("running");
  });

  it("AC-142: the run start is the time of the change to cleaning", () => {
    const v = view([
      vac(T - 300, "docked"),
      plan({ started_at: T + 25 }, { at: T - 280 }),
      vac(T - 100, "unavailable"),
      vac(T, "cleaning"),
    ]);

    expect(v.has_plan).toBe(true);
  });

  it("AC-142: paused, unknown, cleaning is a resume and keeps the statuses", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 50, "paused"),
      vac(T + 60, "unknown"),
      vac(T + 70, "cleaning"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["running", ["running", "open"]]);
  });

  it("AC-142: returning, unavailable, docked completes the run like returning, docked", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 400, "Hallway"),
      vac(T + 800, "returning"),
      vac(T + 820, "unavailable"),
      vac(T + 860, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-142: returning, unknown, docked with open rooms aborts", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "returning"),
      vac(T + 120, "unknown"),
      vac(T + 160, "docked"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open", "open"]]);
  });

  it("AC-142: an unavailable gap neither ends the run nor changes the room statuses", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      vac(T + 100, "unavailable"),
      vac(T + 120, "unknown"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["running", ["running", "open"]]);
  });
});

describe("reducer properties, extended (AC-67, F-9)", () => {
  const lcg = (seed: number) => {
    let value = seed;
    return (limit: number): number => {
      value = (value * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      return Math.floor((value / 4_294_967_296) * limit);
    };
  };
  const NAMES = ["Kitchen", "Hallway", "Dining room", "Bathroom", null, "unknown"];
  const STATES: VacuumState[] = [
    "cleaning",
    "paused",
    "error",
    "returning",
    "unavailable",
    "unknown",
    "docked",
    "idle",
  ];
  const STATUSES = ["segment_cleaning", "cleaning", "washing_the_mop", "charging"];
  const RANK: Record<RowStatus, number> = { open: 0, running: 1, done: 2 };
  const planned = begin({ segments: [22, 19, 16, 17] });

  /** Events with non-decreasing time; includes docked, idle and the status sensor. */
  const generate = (seed: number): RunEvent[] => {
    const next = lcg(seed);
    let at = T + 2;
    const events: RunEvent[] = [];
    for (let i = 0; i < 50; i++) {
      at += 1 + next(90);
      const kind = next(6);
      if (kind === 0) events.push(vac(at, STATES[next(STATES.length)] ?? "cleaning"));
      else if (kind === 1) events.push(err(at, next(2) === 0 ? "none" : "wheels_suspended"));
      else if (kind === 2) events.push(tick(at));
      else if (kind === 3) events.push(status(at, STATUSES[next(STATUSES.length)] ?? "charging"));
      else events.push(room(at, NAMES[next(NAMES.length)] ?? null));
    }
    return events;
  };

  /** The same events, but some timestamps are moved up to 150 s into the past. */
  const withBackwardsTime = (events: readonly RunEvent[], seed: number): RunEvent[] => {
    const next = lcg(seed + 1000);
    return events.map((event) => (next(3) === 0 ? { ...event, at: event.at - next(150) } : event));
  };

  type Step = { before: RunView; after: RunView; newRun: boolean };

  /** Applies the events to the planned run and reports view before and after each event. */
  const steps = (events: readonly RunEvent[]): Step[] => {
    let state = play(planned);
    let lastKnown: VacuumState | null = "cleaning";
    const result: Step[] = [];
    for (const event of events) {
      const before = selectRunView(state);
      state = reduce(state, event);
      const newRun =
        event.type === "vacuum" &&
        event.state === "cleaning" &&
        (lastKnown === "docked" || lastKnown === "idle");
      if (event.type === "vacuum" && event.state !== "unavailable" && event.state !== "unknown") {
        lastKnown = event.state;
      }
      result.push({ before, after: selectRunView(state), newRun });
    }
    return result;
  };

  const expectInvariants = ({ before, after, newRun }: Step): void => {
    expect(after.done_count).toBe(after.rows.filter((row) => row.status === "done").length);
    expect(after.rows.filter((row) => row.status === "running").length).toBeLessThanOrEqual(1);
    if (newRun) return;
    if (before.phase === "aborted" || before.phase === "completed") {
      expect(after.phase).toBe(before.phase);
      expect(after.rows).toEqual(before.rows);
      return;
    }
    if (!before.has_plan || !after.has_plan) return;
    expect(after.rows.map((row) => row.segment_id)).toEqual(
      before.rows.map((row) => row.segment_id),
    );
    after.rows.forEach((row, index) => {
      const previous = before.rows[index]?.status ?? "open";
      if (after.phase === "aborted" && previous === "running" && row.status === "open") return;
      expect(RANK[row.status]).toBeGreaterThanOrEqual(RANK[previous]);
    });
  };

  it("does not mutate the state over whole generated sequences", () => {
    for (let seed = 1; seed <= 25; seed++) {
      let state = play(planned);
      for (const event of generate(seed)) {
        const snapshot = structuredClone(state);
        const eventSnapshot = structuredClone(event);
        const next = reduce(state, event);

        expect(state).toEqual(snapshot);
        expect(event).toEqual(eventSnapshot);
        state = next;
      }
    }
  });

  it("is deterministic: two independent runs over the same events give equal state and view", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const events = [...planned, ...generate(seed)];

      expect(play(events)).toEqual(play(events));
      expect(selectRunView(play(events))).toEqual(selectRunView(play(events)));
    }
  });

  it("keeps the state structured-cloneable plain data over generated sequences", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const state = play([...planned, ...generate(seed)]);

      expect(structuredClone(state)).toEqual(state);
    }
  });

  it("keeps statuses monotonic within a run, except the abort, and freezes ended runs", () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const step of steps(generate(seed))) expectInvariants(step);
    }
  });

  it("does not throw and keeps the invariants when an event carries an earlier timestamp", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const events = withBackwardsTime(generate(seed), seed);

      expect(() => {
        for (const step of steps(events)) expectInvariants(step);
      }).not.toThrow();
    }
  });

  describe("room reported before the run start (AC-69, AC-73, AC-74)", () => {
    const dockedIn = (name: string, at = T - 50): RunEvent[] => [
      vac(T - 300, "docked"),
      room(at, name),
    ];
    const start = (segments: number[] = [22, 19]): RunEvent[] => [
      plan({ segments }),
      vac(T, "cleaning"),
      status(T + 1, "segment_cleaning"),
    ];

    it("AC-69: the last room reported before the start is running at once when it is next", () => {
      const v = view([...dockedIn("Kitchen"), ...start()]);

      expect([statuses(v), v.current]).toEqual([["running", "open"], "Kitchen"]);
    });

    it("AC-70: leaving the dock room for the next room marks the dock room done", () => {
      const v = view([...dockedIn("Kitchen"), ...start(), room(T + 300, "Hallway")]);

      expect([statuses(v), v.current]).toEqual([["done", "running"], "Hallway"]);
    });

    it("AC-71: replay of a dock in the first planned room completes the run after returning", () => {
      const v = view([
        ...dockedIn("Kitchen"),
        ...start(),
        room(T + 300, "Hallway"),
        vac(T + 600, "returning"),
        vac(T + 700, "docked"),
      ]);

      expect([v.phase, statuses(v), v.next]).toEqual(["completed", ["done", "done"], null]);
    });

    it("AC-73: another open planned room reported before the start counts as passage under 60 s", () => {
      const v = view([...dockedIn("Dining room", T - 80), ...start([22, 19, 16])]);

      expect([statuses(v), v.passing]).toEqual([["open", "open", "open"], "Dining room"]);
    });

    it("AC-73: the dwell of the room reported before the start begins with the run start", () => {
      const v = view([...dockedIn("Dining room", T - 80), ...start([22, 19, 16]), tick(T + 59)]);

      expect(statuses(v)).toEqual(["open", "open", "open"]);
    });

    it("AC-73: that room runs with the hint after 60 s from the run start", () => {
      const v = view([...dockedIn("Dining room", T - 80), ...start([22, 19, 16]), tick(T + 60)]);

      expect([statuses(v), v.notice]).toEqual([["open", "open", "running"], "out_of_order"]);
    });

    it("AC-74: a room outside the plan reported before the start is a passage", () => {
      const v = view([...dockedIn("Bathroom"), ...start()]);

      expect([statuses(v), v.passing, v.current]).toEqual([["open", "open"], "Bathroom", null]);
    });

    it("AC-74: after such a passage the regular run starts with the next planned room", () => {
      const v = view([...dockedIn("Bathroom"), ...start(), room(T + 20, "Kitchen")]);

      expect([statuses(v), v.current, v.passing]).toEqual([["running", "open"], "Kitchen", null]);
    });

    it("AC-69: reports older than the last room before the start change nothing", () => {
      const v = view([
        vac(T - 300, "docked"),
        room(T - 200, "Kitchen"),
        room(T - 50, "Bathroom"),
        ...start(),
      ]);

      expect([statuses(v), v.passing]).toEqual([["open", "open"], "Bathroom"]);
    });

    it("AC-69: without plan the room reported before the start is the running room", () => {
      const v = view([
        ...dockedIn("Kitchen"),
        plan(null),
        vac(T, "cleaning"),
        status(T + 1, "segment_cleaning"),
      ]);

      expect([v.has_plan, v.current, v.rows.map((row) => row.name)]).toEqual([
        false,
        "Kitchen",
        ["Kitchen"],
      ]);
    });
  });

  describe("pause handling (AC-73)", () => {
    it("AC-73: paused followed by returning is no longer paused", () => {
      const v = view([
        ...begin(),
        room(T + 10, "Kitchen"),
        vac(T + 100, "paused"),
        vac(T + 200, "returning"),
      ]);

      expect(v.phase).toBe("running");
    });

    it("AC-73: paused followed by cleaning stays running", () => {
      const v = view([...begin(), vac(T + 100, "paused"), vac(T + 200, "cleaning")]);

      expect(v.phase).toBe("running");
    });

    it("AC-73: pause time counts towards the 60 s dwell (not yet at 59 s)", () => {
      const v = view([
        ...begin({ segments: [22, 19, 16] }),
        room(T + 10, "Kitchen"),
        room(T + 100, "Dining room"),
        vac(T + 130, "paused"),
        tick(T + 159),
      ]);

      expect(statuses(v)).toEqual(["running", "open", "open"]);
    });

    it("AC-73: pause time counts towards the 60 s dwell (reached at 60 s)", () => {
      const v = view([
        ...begin({ segments: [22, 19, 16] }),
        room(T + 10, "Kitchen"),
        room(T + 100, "Dining room"),
        vac(T + 130, "paused"),
        vac(T + 170, "cleaning"),
      ]);

      expect(statuses(v)).toEqual(["done", "open", "running"]);
    });
  });

  it("AC-73: an event with an earlier timestamp does not complete a dwell", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 100, "Dining room"),
      tick(T + 50),
    ]);

    expect([statuses(v), v.passing]).toEqual([["running", "open", "open"], "Dining room"]);
  });
});
