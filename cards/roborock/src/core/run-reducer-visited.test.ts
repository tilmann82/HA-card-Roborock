import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  PRIOR_GRACE_SECONDS,
  type RowStatus,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.3.1, increment 14b (ADR 0006 addendum N-2, AC-69, AC-73 to AC-77, AC-80, AC-140, AC-141):
 * the plan is a set. A planned room is visited as soon as the room sensor reported it once (no minimum
 * duration); a done room that is reported again runs again (variant B). The run view has no `next`,
 * no row `position` and no `out_of_order` notice; the fallback notice is `plan_unknown`; there is no
 * `tick` event and no clock. The order of the plan rows is the order of the room list (ROOMS below):
 * Kitchen (22), Hallway (19), Dining room (16), Bathroom (17), Guest room (18).
 */
const T = 100_000;
const ROOMS = [
  { id: 22, name: "Kitchen" },
  { id: 19, name: "Hallway" },
  { id: 16, name: "Dining room" },
  { id: 17, name: "Bathroom" },
  { id: 18, name: "Guest room" },
];
const BEDROOM_ROOMS = [
  { id: 1, name: "Bedroom" },
  { id: 2, name: "Hallway" },
  { id: 3, name: "Bedroom" },
  { id: 4, name: "Office" },
];
/** Same rooms, Hallway listed first: plan rows Hallway, Bedroom, Bedroom. */
const HALLWAY_FIRST_ROOMS = [
  { id: 2, name: "Hallway" },
  { id: 1, name: "Bedroom" },
  { id: 3, name: "Bedroom" },
  { id: 4, name: "Office" },
];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const room = (at: number, name: string | null): RunEvent => ({ type: "room", at, room: name });
const clock = (at: number): RunEvent => ({ type: "clock", at });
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
const begin = (
  jobOverrides: Partial<Job> | null = {},
  extra: Partial<Extract<RunEvent, { type: "plan" }>> = {},
): RunEvent[] => [
  vac(T - 100, "docked"),
  plan(jobOverrides, extra),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
const noPlan: RunEvent[] = [
  vac(T - 100, "docked"),
  vac(T, "cleaning"),
  status(T + 1, "segment_cleaning"),
];
/** Regular way home; the run ends when the resume window (360 s after `docked`, ADR 0010) expires. */
const finish = (at: number): RunEvent[] => [
  vac(at, "returning"),
  vac(at + 60, "docked"),
  clock(at + 60 + 360),
];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const statuses = (v: RunView): RowStatus[] => v.rows.map((row) => row.status);
/** Segment id and status per row in view order (AC-150): checks which room has which status. */
const pairs = (v: RunView): [number | null, RowStatus][] =>
  v.rows.map((row) => [row.segment_id, row.status]);
const names = (v: RunView): string[] => v.rows.map((row) => row.name);

describe("a planned room is visited by one report, without minimum duration (AC-73)", () => {
  it("AC-73: a planned room reported for only 35 s is running at once and not a passage", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 45, "Dining room"),
    ]);

    expect([statuses(v), v.current, v.passing]).toEqual([
      ["running", "open", "done"],
      "Dining room",
      null,
    ]);
  });

  it("AC-73: a planned room that is not the first in the room list runs at its first report", () => {
    const v = view([...begin({ segments: [22, 19, 16] }), room(T + 10, "Dining room")]);

    expect([statuses(v), v.current]).toEqual([["running", "open", "open"], "Dining room"]);
  });

  it("AC-73: the visit order of the rooms only matters through the view order (AC-150)", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Dining room"),
      room(T + 50, "Hallway"),
    ]);

    expect(names(v)).toEqual(["Hallway", "Kitchen", "Dining room"]);
    expect(statuses(v)).toEqual(["running", "open", "done"]);
  });

  it("AC-73: the view has no `next`, no row `position` and no out-of-order notice", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 45, "Dining room"),
    ]);

    expect(v).not.toHaveProperty("next");
    expect(v.rows[0]).not.toHaveProperty("position");
    expect(v.notice).toBeNull();
  });

  it("AC-73: waiting alone changes nothing (no clock, the view depends on events only)", () => {
    const events = [
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 45, "Dining room"),
    ];
    const later = [...events, room(T + 4000, "Dining room"), status(T + 4001, "segment_cleaning")];

    expect(statuses(view(later))).toEqual(statuses(view(events)));
  });

  it("AC-73: a name whose first open room is not the first row runs that room at once, without hint", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan({ segments: [2, 1, 3] }, { rooms: HALLWAY_FIRST_ROOMS }),
      vac(T, "cleaning"),
      room(T + 10, "Bedroom"),
    ]);

    expect([statuses(v), v.notice]).toEqual([["running", "open", "open"], null]);
  });
});

describe("room reported before the run start (AC-69)", () => {
  const dockedIn = (name: string, at = T - 50): RunEvent[] => [
    vac(T - 300, "docked"),
    room(at, name),
  ];
  const start = (segments: number[] = [22, 19, 16]): RunEvent[] => [
    plan({ segments }),
    vac(T, "cleaning"),
    status(T + 1, "segment_cleaning"),
  ];

  it("AC-69: an open planned room that is not the first row and was held by the sensor at the start runs when the prior grace period expires (AC-164)", () => {
    const v = view([
      ...dockedIn("Dining room", T - 80),
      ...start(),
      clock(T + PRIOR_GRACE_SECONDS),
    ]);

    expect([statuses(v), v.current, v.passing]).toEqual([
      ["running", "open", "open"],
      "Dining room",
      null,
    ]);
  });

  it("AC-69: leaving that dock room for another planned room marks the dock room done", () => {
    const v = view([...dockedIn("Dining room", T - 80), ...start(), room(T + 300, "Kitchen")]);

    expect([statuses(v), v.current]).toEqual([["running", "open", "done"], "Kitchen"]);
  });

  it("AC-75: a dock room that was only the start point runs again at its real visit (variant B)", () => {
    const v = view([
      ...dockedIn("Kitchen"),
      ...start([22, 19]),
      room(T + 300, "Hallway"),
      room(T + 600, "Kitchen"),
    ]);

    expect([statuses(v), v.current]).toEqual([["running", "done"], "Kitchen"]);
  });

  it("AC-74: a room outside the plan held by the sensor at the start is a passage after the prior grace period and changes no status (AC-164)", () => {
    const v = view([...dockedIn("Bathroom"), ...start([22, 19]), clock(T + PRIOR_GRACE_SECONDS)]);

    expect([statuses(v), v.passing, v.current]).toEqual([["open", "open"], "Bathroom", null]);
  });
});

describe("a done room that is reported again runs again, variant B (AC-75)", () => {
  it("AC-75: the done room runs again, the running room becomes done, and the count may drop", () => {
    const before = view([...begin(), room(T + 10, "Kitchen"), room(T + 300, "Hallway")]);
    const after = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      room(T + 500, "Kitchen"),
    ]);

    expect([statuses(before), before.done_count]).toEqual([["running", "done"], 1]);
    expect([statuses(after), after.done_count, after.current, after.passing]).toEqual([
      ["running", "done"],
      1,
      "Kitchen",
      null,
    ]);
  });

  it("AC-75: the count drops when a room is reported again while more rooms are done", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      room(T + 600, "Dining room"),
      room(T + 700, "Kitchen"),
    ]);

    expect([statuses(v), v.done_count]).toEqual([["running", "done", "done"], 2]);
  });

  it("AC-75: repeated reports of the running room keep it running across a passage (repeat 2)", () => {
    const v = view([
      ...begin({ repeat: 2 }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Dining room"),
      room(T + 330, "Kitchen"),
    ]);

    expect([statuses(v), v.current]).toEqual([["running", "open"], "Kitchen"]);
  });

  it("AC-140: a repeated name goes to the first done room of that name when no room of that name is open", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan({ segments: [1, 2, 3, 4] }, { rooms: BEDROOM_ROOMS }),
      vac(T, "cleaning"),
      room(T + 10, "Bedroom"),
      room(T + 300, "Hallway"),
      room(T + 600, "Bedroom"),
      room(T + 900, "Office"),
      room(T + 1000, "Bedroom"),
    ]);

    expect([statuses(v), v.current]).toEqual([["running", "done", "done", "done"], "Bedroom"]);
  });

  it("AC-140: an open room of that name is preferred to a done room of that name", () => {
    const v = view([
      vac(T - 100, "docked"),
      plan({ segments: [1, 2, 3] }, { rooms: BEDROOM_ROOMS }),
      vac(T, "cleaning"),
      room(T + 10, "Bedroom"),
      room(T + 300, "Hallway"),
      room(T + 600, "Bedroom"),
    ]);

    expect([pairs(v), v.current]).toEqual([
      [
        [3, "running"],
        [1, "done"],
        [2, "done"],
      ],
      "Bedroom",
    ]);
  });
});

describe("run end (AC-71, AC-76)", () => {
  it("AC-71: returning and docked after all rooms were visited, one of them only briefly, is completed (device test 1)", () => {
    // Kitchen, then Bathroom for 35 s (Hallway still open), Hallway, then back to the dock.
    const v = view([
      ...begin({ segments: [22, 19, 17] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Bathroom"),
      room(T + 335, "Hallway"),
      ...finish(T + 700),
    ]);

    expect([v.phase, statuses(v), v.done_count, v.total]).toEqual([
      "completed",
      ["done", "done", "done"],
      3,
      3,
    ]);
  });

  it("AC-71: the visit order has no influence on the completion", () => {
    const v = view([
      ...begin({ segments: [22, 19] }),
      room(T + 10, "Hallway"),
      room(T + 300, "Kitchen"),
      ...finish(T + 700),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-71: a room that was done, runs again and ends the run running is completed as done", () => {
    const v = view([
      ...begin({ segments: [22, 19] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      room(T + 500, "Kitchen"),
      ...finish(T + 700),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-71: done, running again, done again, then returning and docked is completed", () => {
    const v = view([
      ...begin({ segments: [22, 19] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      room(T + 500, "Kitchen"),
      room(T + 700, "Hallway"),
      ...finish(T + 900),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });

  it("AC-76: returning and docked with a never visited room is aborted, that room and the running room stay open", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      ...finish(T + 700),
    ]);

    expect([v.phase, pairs(v)]).toEqual([
      "aborted",
      [
        [19, "open"],
        [16, "open"],
        [22, "done"],
      ],
    ]);
  });

  it("AC-76: a room that was reported again does not count as never visited", () => {
    const v = view([
      ...begin({ segments: [22, 19, 16] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      room(T + 500, "Kitchen"),
      ...finish(T + 700),
    ]);

    expect(v.phase).toBe("aborted");
    expect(pairs(v)).toEqual([
      [22, "open"],
      [16, "open"],
      [19, "done"],
    ]);
  });

  it("AC-76: docked without a preceding returning aborts although every room was visited", () => {
    const v = view([
      ...begin({ segments: [22, 19] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      vac(T + 700, "docked"),
      clock(T + 700 + 360),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open", "done"]]);
  });

  it("AC-76: a stop (idle) after all rooms were visited aborts and keeps the running room open", () => {
    const v = view([
      ...begin({ segments: [22, 19] }),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      vac(T + 700, "idle"),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["aborted", ["open", "done"]]);
  });

  it("AC-76: an error that is resumed and ends regularly completes with visited rooms", () => {
    const v = view([
      ...begin({ segments: [22, 19] }),
      room(T + 10, "Kitchen"),
      room(T + 35, "Hallway"),
      vac(T + 100, "error"),
      vac(T + 101, "paused"),
      vac(T + 200, "cleaning"),
      ...finish(T + 400),
    ]);

    expect([v.phase, statuses(v)]).toEqual(["completed", ["done", "done"]]);
  });
});

describe("rooms outside the plan stay a passage (AC-74)", () => {
  it("AC-74: a room outside the plan keeps the running room and is shown as passing", () => {
    const v = view([...begin(), room(T + 10, "Kitchen"), room(T + 100, "Bathroom")]);

    expect([statuses(v), v.current, v.passing]).toEqual([
      ["running", "open"],
      "Kitchen",
      "Bathroom",
    ]);
  });

  it("AC-74: a room outside the plan reported after a done room leaves the statuses unchanged", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 300, "Hallway"),
      room(T + 400, "Guest room"),
    ]);

    expect([statuses(v), v.current, v.passing]).toEqual([
      ["running", "done"],
      "Hallway",
      "Guest room",
    ]);
  });

  it("AC-74: the passage ends with the next planned report", () => {
    const v = view([
      ...begin(),
      room(T + 10, "Kitchen"),
      room(T + 100, "Bathroom"),
      room(T + 140, "Hallway"),
    ]);

    expect([statuses(v), v.passing]).toEqual([["running", "done"], null]);
  });
});

describe("fallback without a plan (AC-77, AC-78, AC-80, AC-141)", () => {
  it("AC-77: the unknown-plan notice is `plan_unknown` and there is no next room", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen")]);

    expect([v.has_plan, v.current, v.notice]).toEqual([false, "Kitchen", "plan_unknown"]);
    expect(v).not.toHaveProperty("next");
  });

  it("AC-77: a room that was reported for only 35 s is the active room, there are no rows", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen"), room(T + 45, "Hallway")]);

    expect([v.rows, v.current]).toEqual([[], "Hallway"]);
  });

  it("AC-77: no reported room appears as a row, even after a few seconds", () => {
    const v = view([
      ...noPlan,
      room(T + 10, "Kitchen"),
      room(T + 15, "Bathroom"),
      room(T + 20, "Hallway"),
    ]);

    expect([names(v), v.current]).toEqual([[], "Hallway"]);
  });

  it("AC-77: there are no rows and so no row ids and no room count", () => {
    const v = view([...noPlan, room(T + 10, "Kitchen"), room(T + 100, "Hallway")]);

    expect([v.rows.map((row) => row.segment_id), v.total]).toEqual([[], 0]);
  });

  it("AC-77: a room reported again is the active room again, there are still no rows", () => {
    const v = view([
      ...noPlan,
      room(T + 10, "Kitchen"),
      room(T + 100, "Hallway"),
      room(T + 200, "Kitchen"),
    ]);

    expect([v.rows, v.current]).toEqual([[], "Kitchen"]);
  });

  it("AC-77: the room held by the sensor at the start is only a prior value: a change before the grace period leaves it out (AC-146)", () => {
    const v = view([
      vac(T - 300, "docked"),
      room(T - 50, "Kitchen"),
      plan(null),
      vac(T, "cleaning"),
      room(T + 10, "Hallway"),
    ]);

    expect([v.rows, v.current]).toEqual([[], "Hallway"]);
  });

  it("AC-77: the prior room rated at the deadline and then left leaves no row, the new room is active (AC-164)", () => {
    const v = view([
      vac(T - 300, "docked"),
      room(T - 50, "Kitchen"),
      plan(null),
      vac(T, "cleaning"),
      clock(T + PRIOR_GRACE_SECONDS),
      room(T + 100, "Hallway"),
    ]);

    expect([v.rows, v.current]).toEqual([[], "Hallway"]);
  });

  it("AC-77: the notice stays after the run ended and is absent without a run", () => {
    const ended = view([...noPlan, room(T + 10, "Kitchen"), ...finish(T + 100)]);

    expect([ended.phase, ended.notice]).toEqual(["ended", "plan_unknown"]);
    expect(view([vac(T - 100, "docked")]).notice).toBeNull();
  });

  it("AC-78: a plan that does not belong to the run gives the `plan_unknown` fallback", () => {
    const v = view([...begin({ started_at: T - 601 }), room(T + 10, "Kitchen")]);

    expect([v.has_plan, v.notice, v.current]).toEqual([false, "plan_unknown", "Kitchen"]);
  });

  it("AC-78: a plan written 30 s after the run start still belongs to the run", () => {
    const v = view([...begin({ started_at: T + 30 }), room(T + 10, "Kitchen")]);

    expect([v.has_plan, v.notice]).toEqual([true, null]);
  });

  it("AC-78: a plan written 600 s before the run start still belongs to the run", () => {
    const v = view([...begin({ started_at: T - 600 }), room(T + 10, "Kitchen")]);

    expect([v.has_plan, v.notice]).toEqual([true, null]);
  });
});

describe("late plan replays the reports without minimum duration (AC-141)", () => {
  const started = noPlan;

  it("AC-141: a room reported for 35 s before the plan arrives counts as visited", () => {
    const v = view([
      ...started,
      room(T + 10, "Kitchen"),
      room(T + 45, "Dining room"),
      plan({ segments: [22, 19, 16] }, { at: T + 500 }),
    ]);

    expect([v.has_plan, statuses(v), v.current, v.notice]).toEqual([
      true,
      ["running", "open", "done"],
      "Dining room",
      null,
    ]);
  });

  it("AC-141: a card that got the plan late shows the same as a card that followed the run (AC-67)", () => {
    const reports = [
      room(T + 10, "Kitchen"),
      room(T + 45, "Dining room"),
      room(T + 80, "Kitchen"),
      room(T + 120, "Hallway"),
    ];
    const late = view([...started, ...reports, plan({ segments: [22, 19, 16] }, { at: T + 500 })]);
    const early = view([...begin({ segments: [22, 19, 16] }), ...reports]);

    expect(late).toEqual(early);
    expect(statuses(late)).toEqual(["running", "done", "done"]);
  });

  it("AC-141: a plan that does not fit keeps the fallback with the `plan_unknown` notice", () => {
    const v = view([
      ...started,
      room(T + 10, "Kitchen"),
      plan({ started_at: T + 31 }, { at: T + 50 }),
    ]);

    expect([v.has_plan, v.notice, v.current]).toEqual([false, "plan_unknown", "Kitchen"]);
  });
});

describe("plan rows follow the room list, not the helper (AC-143, AC-68)", () => {
  it("AC-68: open rows are listed in room list order regardless of the order in the job", () => {
    const v = view(begin({ segments: [16, 22, 19] }));

    expect(names(v)).toEqual(["Kitchen", "Hallway", "Dining room"]);
  });
});

describe("invariants over generated sequences (N-2, variant A)", () => {
  /** Small seeded generator so that the generated sequences are reproducible. */
  const lcg = (seed: number) => {
    let value = seed;
    return (limit: number): number => {
      value = (value * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      return Math.floor((value / 4_294_967_296) * limit);
    };
  };
  const NAMES = ["Kitchen", "Hallway", "Dining room", "Bathroom", null, "unknown"];
  const STATES: VacuumState[] = ["cleaning", "paused", "error", "returning", "unavailable"];

  const generate = (seed: number): RunEvent[] => {
    const next = lcg(seed);
    let at = T + 2;
    const events: RunEvent[] = [];
    for (let i = 0; i < 40; i++) {
      at += 1 + next(90);
      if (next(5) === 0) events.push(vac(at, STATES[next(STATES.length)] ?? "cleaning"));
      else events.push(room(at, NAMES[next(NAMES.length)] ?? null));
    }
    return events;
  };
  const planned = begin({ segments: [22, 19, 16] });

  it("keeps a row that was left by 'open' out of 'open' while the run is active", () => {
    for (let seed = 1; seed <= 60; seed++) {
      let state = play(planned);
      let previous = selectRunView(state).rows;
      for (const event of generate(seed)) {
        state = reduce(state, event);
        const v = selectRunView(state);
        if (v.phase !== "running" && v.phase !== "paused") break;
        v.rows.forEach((row, index) => {
          if (previous[index]?.status !== "open") expect(row.status).not.toBe("open");
        });
        previous = v.rows;
      }
    }
  });

  it("keeps the row identity and order, at most one running row and a matching done count", () => {
    for (let seed = 1; seed <= 60; seed++) {
      let state = play(planned);
      const ids = selectRunView(state)
        .rows.map((row) => row.segment_id)
        .sort();
      for (const event of generate(seed)) {
        state = reduce(state, event);
        const v = selectRunView(state);
        const order: RowStatus[] = ["running", "open", "done"];
        const ranks = v.rows.map((row) => order.indexOf(row.status));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        expect(v.rows.map((row) => row.segment_id).sort()).toEqual(ids);
        expect(v.rows.filter((row) => row.status === "running").length).toBeLessThanOrEqual(1);
        expect(v.done_count).toBe(v.rows.filter((row) => row.status === "done").length);
      }
    }
  });

  it("completes whenever every planned room was reported once in any order and the robot returns and docks", () => {
    const orders = [
      ["Kitchen", "Hallway", "Dining room"],
      ["Dining room", "Kitchen", "Hallway"],
      ["Hallway", "Dining room", "Kitchen"],
    ];
    for (const order of orders) {
      for (let seed = 1; seed <= 20; seed++) {
        const next = lcg(seed);
        let at = T + 5;
        const reports = order.map((name) => {
          at += 1 + next(40);
          return room(at, name);
        });
        const v = view([...planned, ...reports, ...finish(at + 100)]);

        expect([order.join(">"), v.phase, statuses(v)]).toEqual([
          order.join(">"),
          "completed",
          ["done", "done", "done"],
        ]);
      }
    }
  });
});
