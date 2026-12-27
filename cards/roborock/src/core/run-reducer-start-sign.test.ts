import { describe, expect, it } from "vitest";
import { sortEvents } from "../run-controller";
import type { Job } from "./job-codec";
import {
  createRunState,
  nextDeadline,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  START_GRACE_SECONDS,
  START_MAX_SECONDS,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.4.1, increment 17b (ADR 0006 addendum Y-1; AC-224 to AC-227, AC-242 reducer part).
 *
 * Contract for the card (increment 17c): `RunView.start_alive` is true in phase `starting` once a
 * sign of life occurred since the trigger (status sensor changed to `washing_the_mop` or
 * `emptying_the_bin` after the start); `RunView.start_sign` is the sign that is present right now,
 * else null. Both are false/null outside `starting`. The event `launch` carries `status_before`
 * (status sensor value at the trigger). A sign is recognised by order and start value only, never by
 * comparing browser and server timestamps. The deadline (`nextDeadline`) is
 * min(launch + 600, last sign end + 90), while a sign is present launch + 600.
 *
 * Tie rule at the deadline D: a `status` event at exactly D still counts (expiry only at `at > D`, a
 * sign is judged by order, A-2); a `clock` event at exactly D expires the expectation (`at >= D`).
 */
const T = 100_000;
const L = T + 200;
const ROOMS = [{ id: 16, name: "Dining room" }];

const vac = (at: number, state: VacuumState): RunEvent => ({ type: "vacuum", at, state });
const clock = (at: number): RunEvent => ({ type: "clock", at });
const status = (at: number, value: string): RunEvent => ({ type: "status", at, status: value });
const job = (startedAt: number): Job => ({
  map_flag: 0,
  started_at: startedAt,
  repeat: 1,
  segments: [16],
});
const launch = (at: number, statusBefore: string | null = "charging"): RunEvent => ({
  type: "launch",
  at,
  job: job(at - 2),
  rooms: ROOMS,
  status_before: statusBefore,
});

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
const base: RunEvent[] = [vac(T, "docked"), status(T, "charging")];

describe("constants (AC-226)", () => {
  it("AC-226: START_MAX_SECONDS is 600 and START_GRACE_SECONDS stays 90", () => {
    expect([START_MAX_SECONDS, START_GRACE_SECONDS]).toEqual([600, 90]);
  });
});

describe("sign of life after the trigger (AC-224)", () => {
  it("AC-224: washing_the_mop after launch is a sign of life", () => {
    const v = view([...base, launch(L), status(L + 1, "washing_the_mop")]);
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["starting", true, "washing_the_mop"]);
  });

  it("AC-224: emptying_the_bin after launch is a sign of life", () => {
    const v = view([...base, launch(L), status(L + 1, "emptying_the_bin")]);
    expect([v.start_alive, v.start_sign]).toEqual([true, "emptying_the_bin"]);
  });

  it("AC-224: without any status change there is no sign of life", () => {
    const v = view([...base, launch(L)]);
    expect([v.start_alive, v.start_sign]).toEqual([false, null]);
  });

  it("AC-224: a status that is no sign (segment_cleaning) is no sign of life", () => {
    const v = view([...base, launch(L), status(L + 1, "segment_cleaning")]);
    expect([v.start_alive, v.start_sign]).toEqual([false, null]);
  });

  it("AC-224: a change to washing_the_mop before launch that differs from status_before counts (call returned late)", () => {
    const v = view([...base, status(L - 1, "washing_the_mop"), launch(L)]);
    expect([v.start_alive, v.start_sign]).toEqual([true, "washing_the_mop"]);
  });

  it("AC-224: the sign stays alive after it ended, the present sign is null", () => {
    const v = view([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 60, "charging"),
    ]);
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["starting", true, null]);
  });

  it("AC-225: the present sign switches from washing_the_mop to emptying_the_bin", () => {
    const v = view([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 30, "emptying_the_bin"),
    ]);
    expect([v.start_alive, v.start_sign]).toEqual([true, "emptying_the_bin"]);
  });

  it("AC-224: start_alive and start_sign are neutral without a launch", () => {
    const v = view([...base, status(L + 1, "washing_the_mop")]);
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["none", false, null]);
  });
});

describe("a status that already stands before the trigger is no sign (AC-227)", () => {
  const washing = [vac(T, "docked"), status(T, "washing_the_mop")];

  it("AC-227: washing_the_mop before and at the trigger without a change is no sign of life", () => {
    const v = view([...washing, launch(L, "washing_the_mop")]);
    expect([v.start_alive, v.start_sign]).toEqual([false, null]);
  });

  it("AC-227: the deadline then stays 90 seconds after launch", () => {
    expect(nextDeadline(play([...washing, launch(L, "washing_the_mop")]))).toBe(
      L + START_GRACE_SECONDS,
    );
  });

  it("AC-227: a repeated report of the same status after launch is no sign", () => {
    const v = view([...washing, launch(L, "washing_the_mop"), status(L + 5, "washing_the_mop")]);
    expect(v.start_alive).toBe(false);
  });

  it("AC-227: without a status sensor (status_before null, no status event) behaviour is as in v0.4.0", () => {
    const state = play([vac(T, "docked"), launch(L, null)]);
    expect([selectRunView(state).start_alive, nextDeadline(state)]).toEqual([
      false,
      L + START_GRACE_SECONDS,
    ]);
  });

  it("AC-227: unavailable or unknown is no sign", () => {
    const v = view([...base, launch(L), status(L + 1, "unavailable"), status(L + 2, "unknown")]);
    expect(v.start_alive).toBe(false);
  });
});

describe("a reconnect of the status sensor is no sign of life (AC-227)", () => {
  it.each([
    ["unavailable", "washing_the_mop"],
    ["unknown", "washing_the_mop"],
    ["unavailable", "emptying_the_bin"],
    ["unknown", "emptying_the_bin"],
  ])(
    "AC-227: %s -> %s after the trigger (status sensor was unreadable at the tap) is no sign",
    (before, sign) => {
      const v = view([vac(T, "docked"), status(T, before), launch(L, before), status(L + 1, sign)]);
      expect([v.start_alive, v.start_sign]).toEqual([false, null]);
    },
  );

  it("AC-227: status_before null (no value at the tap) followed by washing_the_mop is no sign", () => {
    const v = view([vac(T, "docked"), launch(L, null), status(L + 1, "washing_the_mop")]);
    expect([v.start_alive, v.start_sign]).toEqual([false, null]);
  });

  it.each(["unavailable", "unknown"])(
    "AC-227: charging -> %s -> washing_the_mop after the trigger is no sign (reconnect)",
    (gap) => {
      const v = view([...base, launch(L), status(L + 1, gap), status(L + 2, "washing_the_mop")]);
      expect([v.start_alive, v.start_sign]).toEqual([false, null]);
    },
  );

  it("AC-227: the deadline stays 90 seconds after launch after a reconnect", () => {
    const state = play([
      ...base,
      launch(L),
      status(L + 1, "unavailable"),
      status(L + 2, "washing_the_mop"),
    ]);
    expect(nextDeadline(state)).toBe(L + START_GRACE_SECONDS);
  });

  it("AC-227: a reconnect before the trigger (call returned late) is no sign", () => {
    const v = view([
      vac(T, "docked"),
      status(T, "unavailable"),
      status(L - 1, "washing_the_mop"),
      launch(L, "unavailable"),
    ]);
    expect([v.start_alive, v.start_sign]).toEqual([false, null]);
  });

  it("AC-224: a readable value in between makes the next change a sign again", () => {
    const v = view([
      ...base,
      launch(L),
      status(L + 1, "unavailable"),
      status(L + 2, "charging"),
      status(L + 3, "washing_the_mop"),
    ]);
    expect([v.start_alive, v.start_sign]).toEqual([true, "washing_the_mop"]);
  });

  it("AC-224: a change from a readable value (charging) to washing_the_mop still counts", () => {
    const v = view([...base, launch(L), status(L + 1, "washing_the_mop")]);
    expect(v.start_alive).toBe(true);
  });
});

describe("deadline of the expected run start (AC-226)", () => {
  it("AC-226: without sign of life the deadline is 90 seconds after launch", () => {
    expect(nextDeadline(play([...base, launch(L)]))).toBe(L + 90);
  });

  it("AC-226: while a sign is present the deadline is 600 seconds after launch", () => {
    expect(nextDeadline(play([...base, launch(L), status(L + 1, "washing_the_mop")]))).toBe(
      L + 600,
    );
  });

  it("AC-226: after the sign ended at 120 s the deadline is 210 s after launch", () => {
    const state = play([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 120, "charging"),
    ]);
    expect(nextDeadline(state)).toBe(L + 210);
  });

  it("AC-226: a sign that ended late is capped at 600 seconds after launch", () => {
    const state = play([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 550, "charging"),
    ]);
    expect(nextDeadline(state)).toBe(L + 600);
  });

  it("AC-226: a second sign extends the deadline again", () => {
    const state = play([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 50, "charging"),
      status(L + 100, "emptying_the_bin"),
      status(L + 130, "charging"),
    ]);
    expect(nextDeadline(state)).toBe(L + 220);
  });

  it("AC-226: a sign that lasts 11 minutes expires at 600 s, not later", () => {
    const events = [...base, launch(L), status(L + 1, "washing_the_mop")];
    expect(view([...events, clock(L + 599)]).phase).toBe("starting");
    expect(view([...events, clock(L + 600)]).phase).not.toBe("starting");
  });

  it("AC-226: the sign ended at 120 s: starting until 209 s, fallback at 210 s", () => {
    const events = [
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 120, "charging"),
    ];
    expect(view([...events, clock(L + 209)]).phase).toBe("starting");
    expect(view([...events, clock(L + 210)]).phase).not.toBe("starting");
  });

  it("AC-226: after the fallback the sign flags are gone", () => {
    const v = view([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 120, "charging"),
      clock(L + 210),
    ]);
    expect([v.start_alive, v.start_sign]).toEqual([false, null]);
  });

  it("AC-227: without sign the display falls back at 90 s as before", () => {
    expect(view([...base, launch(L), clock(L + 89)]).phase).toBe("starting");
    expect(view([...base, launch(L), clock(L + 90)]).phase).not.toBe("starting");
  });
});

describe("the run start ends the expectation (AC-224, AC-226)", () => {
  it("AC-226: cleaning after 139 s (history data) starts the run", () => {
    const v = view([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      status(L + 40, "emptying_the_bin"),
      status(L + 60, "washing_the_mop"),
      status(L + 139, "cleaning"),
      vac(L + 139, "cleaning"),
    ]);
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["running", false, null]);
  });

  it("AC-226: nextDeadline is no longer the start deadline after the run start", () => {
    const state = play([
      ...base,
      launch(L),
      status(L + 1, "washing_the_mop"),
      vac(L + 139, "cleaning"),
    ]);
    expect(nextDeadline(state)).toBeNull();
  });
});

describe("tie at the deadline D (AC-226, A-2)", () => {
  it("AC-226: a status event exactly at D still counts as a sign of life (order, not time)", () => {
    const v = view([...base, launch(L), status(L + START_GRACE_SECONDS, "washing_the_mop")]);
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["starting", true, "washing_the_mop"]);
  });

  it("AC-226: a status event one second after D is too late", () => {
    const v = view([...base, launch(L), status(L + START_GRACE_SECONDS + 1, "washing_the_mop")]);
    expect([v.phase, v.start_alive]).not.toEqual(["starting", true]);
  });

  it("AC-226: a clock event exactly at D lets the expectation expire", () => {
    const v = view([...base, launch(L), clock(L + START_GRACE_SECONDS)]);
    expect(v.phase).not.toBe("starting");
  });
});

describe("replay of the real history (AC-224, AC-227)", () => {
  const at = (h: number, m: number, s: number): number => 1_800_000_000 + h * 3600 + m * 60 + s;
  const rooms = ROOMS;
  const mkLaunch = (statusBefore: string): RunEvent => ({
    type: "launch",
    at: at(8, 43, 31),
    job: job(at(8, 43, 30)),
    rooms,
    status_before: statusBefore,
  });
  const replay = (events: readonly RunEvent[]): RunState => play(sortEvents(events));

  const history: RunEvent[] = [
    vac(at(8, 0, 0), "docked"),
    status(at(8, 41, 21), "emptying_the_bin"),
    status(at(8, 41, 44), "charging"),
    mkLaunch("charging"),
    status(at(8, 43, 32), "washing_the_mop"),
  ];

  it("AC-224: emptying the bin before the trigger is no sign, washing after it is", () => {
    const v = selectRunView(replay(history));
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["starting", true, "washing_the_mop"]);
  });

  it("AC-226: the start stays expected until cleaning at 08:45:50 (139 s after the trigger)", () => {
    const v = selectRunView(
      replay([...history, clock(at(8, 45, 49)), status(at(8, 45, 50), "cleaning")]),
    );
    expect([v.phase, v.start_alive]).toEqual(["starting", true]);
  });

  it("AC-226: cleaning at 08:45:50 starts the run", () => {
    const v = selectRunView(
      replay([...history, status(at(8, 45, 50), "cleaning"), vac(at(8, 45, 50), "cleaning")]),
    );
    expect([v.phase, v.start_alive, v.start_sign]).toEqual(["running", false, null]);
  });

  it("AC-227: after-run washing standing at the trigger without a new sign gives a 90 s deadline", () => {
    const state = replay([
      vac(at(8, 0, 0), "docked"),
      status(at(8, 42, 0), "washing_the_mop"),
      mkLaunch("washing_the_mop"),
    ]);
    expect([selectRunView(state).start_alive, nextDeadline(state)]).toEqual([
      false,
      at(8, 43, 31) + START_GRACE_SECONDS,
    ]);
  });
});

describe("clock offset between browser and server (A-2)", () => {
  it("A-2: a status event stamped before launch.at (browser clock ahead) is still a sign, by order", () => {
    const v = view([...base, launch(L + 60), status(L + 1, "washing_the_mop")]);
    expect([v.start_alive, v.start_sign]).toEqual([true, "washing_the_mop"]);
  });

  it("A-2: a status event stamped long after launch.at (browser clock behind) is a sign, by order", () => {
    const v = view([...base, launch(L - 60), status(L + 30, "washing_the_mop")]);
    expect(v.start_alive).toBe(true);
  });
});
