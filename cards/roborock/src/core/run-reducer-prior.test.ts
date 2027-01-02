import { describe, expect, it } from "vitest";
import type { Job } from "./job-codec";
import {
  createRunState,
  nextDeadline,
  PRIOR_GRACE_SECONDS,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./run-reducer";

/*
 * v0.3.2, increment 14f (ADR 0006 addendum V-2; AC-69, AC-74, AC-76, AC-146, AC-163 to AC-165):
 * the room value at the run start is only a prior value. It counts as a real room report when the
 * sensor changes (then the new value counts) or when the prior grace period of 85 s in vacuum state
 * `cleaning` expires (then the prior counts, at the end of the period). The reducer has no timer:
 * time arrives as `clock` event, `nextDeadline(state)` names the next deadline. Plan rows follow the
 * room list: Kitchen (22), Hallway (19), Dining room (16), Bathroom (17), Guest room (18).
 */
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
const clock = (at: number): RunEvent => ({ type: "clock", at });
const job = (segments: number[]): Job => ({ map_flag: 0, started_at: T - 5, repeat: 1, segments });
const plan = (segments: number[], at = T - 4): RunEvent => ({
  type: "plan",
  at,
  job: job(segments),
  map_flag: 0,
  rooms: ROOMS,
});

/** Docked robot, optional room value held by the sensor, plan written, run start at T. */
const begin = (prior: string | null, segments: number[] = [22, 19]): RunEvent[] => [
  ...(prior === null ? [] : [room(T - 50, prior)]),
  vac(T - 100, "docked"),
  plan(segments),
  vac(T, "cleaning"),
];
const beginWithoutPlan = (prior: string | null): RunEvent[] => [
  ...(prior === null ? [] : [room(T - 50, prior)]),
  vac(T - 100, "docked"),
  vac(T, "cleaning"),
];

const play = (events: readonly RunEvent[], from: RunState = createRunState()): RunState =>
  events.reduce((state, event) => reduce(state, event), from);
const view = (events: readonly RunEvent[]): RunView => selectRunView(play(events));
/** A docked run ends 360 s after its first `docked` (ADR 0010, AC-322): lets the resume window expire. */
const afterWindow = (events: readonly RunEvent[]): RunEvent[] => [
  ...events,
  clock((events.at(-1)?.at ?? 0) + 360),
];
const statusOf = (v: RunView, name: string): string | undefined =>
  v.rows.find((row) => row.name === name)?.status;

describe("the prior grace period is a named constant (AC-164)", () => {
  it("AC-164: PRIOR_GRACE_SECONDS is 85", () => {
    expect(PRIOR_GRACE_SECONDS).toBe(85);
  });
});

describe("the prior value does not count at the run start (AC-69, AC-74, AC-146)", () => {
  it("AC-146: a planned room held by the sensor at the run start is not running before the deadline", () => {
    const v = view([...begin("Kitchen"), clock(T + 84)]);

    expect(v.rows.map((row) => row.status)).toEqual(["open", "open"]);
    expect(v.current).toBeNull();
  });

  it("AC-69: a planned prior room is not visited before the deadline, so the run aborts when it ends", () => {
    const v = view(
      afterWindow([...begin("Kitchen", [22]), vac(T + 40, "returning"), vac(T + 60, "docked")]),
    );

    expect(v.phase).toBe("aborted");
    expect(statusOf(v, "Kitchen")).toBe("open");
  });

  it("AC-74: a prior room outside the plan is not shown as passing before the deadline", () => {
    const v = view([...begin("Bathroom"), clock(T + 84)]);

    expect(v.passing).toBeNull();
  });

  it("AC-146: the card waits while only the prior value is known", () => {
    expect(view([...begin("Kitchen"), clock(T + 10)]).waiting).toBe(true);
  });

  it("AC-146: the card waits when the sensor holds no room at the run start", () => {
    expect(view([...begin(null), clock(T + 10)]).waiting).toBe(true);
  });

  it("AC-146: the latest room value before the run start is the prior value", () => {
    const state = play([
      room(T - 300, "Hallway"),
      room(T - 50, "Kitchen"),
      vac(T - 100, "docked"),
      plan([22, 19]),
      vac(T, "cleaning"),
      clock(T + PRIOR_GRACE_SECONDS),
    ]);

    expect(statusOf(selectRunView(state), "Kitchen")).toBe("running");
    expect(statusOf(selectRunView(state), "Hallway")).toBe("open");
  });

  it("AC-146: a room value kept from the previous run is the prior value of the next run", () => {
    const state = play([
      vac(T - 1000, "docked"),
      vac(T - 900, "cleaning"),
      room(T - 800, "Kitchen"),
      vac(T - 500, "returning"),
      vac(T - 400, "docked"),
      plan([22, 19]),
      vac(T, "cleaning"),
      clock(T + PRIOR_GRACE_SECONDS),
    ]);

    expect(statusOf(selectRunView(state), "Kitchen")).toBe("running");
  });
});

describe("a changed sensor value is the first real report (AC-69, AC-74, AC-146)", () => {
  it("AC-146: another planned room before the deadline runs at once and ends the waiting state", () => {
    const v = view([...begin("Kitchen"), room(T + 47, "Hallway")]);

    expect(v.current).toBe("Hallway");
    expect(v.waiting).toBe(false);
  });

  it("AC-146: the prior value is never rated afterwards when another room was reported first", () => {
    const v = view([...begin("Kitchen"), room(T + 47, "Hallway"), clock(T + 200)]);

    expect(statusOf(v, "Kitchen")).toBe("open");
    expect(statusOf(v, "Hallway")).toBe("running");
  });

  it("AC-146: a prior room outside the plan never appears when a planned room is reported first", () => {
    const v = view([...begin("Guest room"), room(T + 47, "Kitchen"), clock(T + 200)]);

    expect(v.current).toBe("Kitchen");
    expect(v.passing).toBeNull();
  });

  it("AC-74: a changed value outside the plan is passing at once", () => {
    const v = view([...begin("Kitchen"), room(T + 30, "Bathroom")]);

    expect(v.passing).toBe("Bathroom");
    expect(v.waiting).toBe(false);
  });

  it("AC-146: the prior value reported again after another room is a real report", () => {
    const v = view([...begin("Kitchen"), room(T + 10, "Hallway"), room(T + 20, "Kitchen")]);

    expect(statusOf(v, "Kitchen")).toBe("running");
    expect(statusOf(v, "Hallway")).toBe("done");
  });

  it("AC-146: the first room value after a run start without prior value is a real report", () => {
    const v = view([...begin(null), room(T + 20, "Hallway")]);

    expect(v.current).toBe("Hallway");
    expect(v.waiting).toBe(false);
  });

  it("AC-146: unavailable between two equal values is no report and does not stop the period", () => {
    const state = play([...begin("Kitchen"), room(T + 10, "unavailable"), room(T + 20, "Kitchen")]);

    expect(selectRunView(state).waiting).toBe(true);
    expect(nextDeadline(state)).toBe(T + PRIOR_GRACE_SECONDS);
  });

  it("AC-146: after unavailable between two equal values the prior still counts at the deadline", () => {
    const v = view([
      ...begin("Kitchen"),
      room(T + 10, "unavailable"),
      room(T + 20, "Kitchen"),
      clock(T + PRIOR_GRACE_SECONDS),
    ]);

    expect(statusOf(v, "Kitchen")).toBe("running");
  });

  it("AC-146: unknown and empty values are no reports", () => {
    const v = view([
      ...begin("Kitchen"),
      room(T + 10, "unknown"),
      room(T + 20, ""),
      room(T + 30, null),
    ]);

    expect(v.waiting).toBe(true);
    expect(v.current).toBeNull();
  });
});

describe("the prior grace period expires (AC-164, AC-69, AC-74, AC-77)", () => {
  it("AC-164: one second before the deadline the prior room is still not running", () => {
    const v = view([...begin("Kitchen"), clock(T + PRIOR_GRACE_SECONDS - 1)]);

    expect(statusOf(v, "Kitchen")).toBe("open");
    expect(v.waiting).toBe(true);
  });

  it("AC-164: at the deadline a planned prior room runs without another sensor event", () => {
    const v = view([...begin("Kitchen"), clock(T + PRIOR_GRACE_SECONDS)]);

    expect(statusOf(v, "Kitchen")).toBe("running");
    expect(v.current).toBe("Kitchen");
  });

  it("AC-164: expiry ends the waiting state", () => {
    expect(view([...begin("Kitchen"), clock(T + PRIOR_GRACE_SECONDS)]).waiting).toBe(false);
  });

  it("AC-164: at the deadline a prior room outside the plan is passing and the plan rows stay open", () => {
    const v = view([...begin("Bathroom"), clock(T + PRIOR_GRACE_SECONDS)]);

    expect(v.passing).toBe("Bathroom");
    expect(v.rows.map((row) => row.status)).toEqual(["open", "open"]);
    expect(v.waiting).toBe(false);
  });

  it("AC-77: at the deadline a prior room becomes the active room of a run without plan", () => {
    const v = view([...beginWithoutPlan("Kitchen"), clock(T + PRIOR_GRACE_SECONDS)]);

    expect(v.current).toBe("Kitchen");
    expect(v.waiting).toBe(false);
  });

  it("AC-164: without a prior room the deadline ends nothing", () => {
    const v = view([...begin(null), clock(T + 500)]);

    expect(v.waiting).toBe(true);
    expect(v.current).toBeNull();
  });

  it("AC-164: dock room first, then a change and a normal end completes the run", () => {
    const state = play(
      afterWindow([
        ...begin("Bathroom", [17, 22]),
        clock(T + 84),
        clock(T + 85),
        room(T + 360, "Kitchen"),
        vac(T + 600, "returning"),
        vac(T + 700, "docked"),
      ]),
    );
    const v = selectRunView(state);

    expect(v.phase).toBe("completed");
    expect(v.rows.map((row) => row.status)).toEqual(["done", "done"]);
  });

  it("AC-164: dock room first, Bathroom runs from the deadline and is done when the Kitchen is reported", () => {
    const v = view([...begin("Bathroom", [17, 22]), clock(T + 85), room(T + 360, "Kitchen")]);

    expect(statusOf(v, "Bathroom")).toBe("done");
    expect(statusOf(v, "Kitchen")).toBe("running");
  });

  it("AC-164: a short run ends before the deadline with all plan rooms open", () => {
    const v = view(
      afterWindow([...begin("Kitchen"), vac(T + 30, "returning"), vac(T + 43, "docked")]),
    );

    expect(v.phase).toBe("aborted");
    expect(v.rows.map((row) => row.status)).toEqual(["open", "open"]);
  });

  it("AC-164: a later clock event after the run ended rates nothing", () => {
    const v = view([
      ...begin("Kitchen"),
      vac(T + 30, "returning"),
      vac(T + 43, "docked"),
      clock(T + 43 + 360),
      clock(T + 900),
    ]);

    expect(v.rows.map((row) => row.status)).toEqual(["open", "open"]);
  });
});

describe("the prior value is visited after expiry (AC-76)", () => {
  it("AC-76: a prior room rated at the deadline counts as visited, the run completes", () => {
    const v = view(
      afterWindow([
        ...begin("Kitchen", [22]),
        clock(T + PRIOR_GRACE_SECONDS),
        vac(T + 200, "returning"),
        vac(T + 260, "docked"),
      ]),
    );

    expect(v.phase).toBe("completed");
    expect(statusOf(v, "Kitchen")).toBe("done");
  });

  it("AC-76: a prior room whose period did not expire does not count as visited", () => {
    const v = view(
      afterWindow([...begin("Kitchen", [22]), vac(T + 40, "returning"), vac(T + 60, "docked")]),
    );

    expect(v.phase).toBe("aborted");
  });

  it("AC-76: an unrated prior room stays unvisited, so the run aborts although another room was visited", () => {
    const v = view(
      afterWindow([
        ...begin("Kitchen"),
        room(T + 30, "Hallway"),
        vac(T + 100, "returning"),
        vac(T + 160, "docked"),
      ]),
    );

    expect(v.phase).toBe("aborted");
    expect(statusOf(v, "Kitchen")).toBe("open");
  });
});

describe("nextDeadline names the end of the prior grace period (AC-164, AC-165)", () => {
  it("AC-164: is null before any run", () => {
    expect(nextDeadline(createRunState())).toBeNull();
  });

  it("AC-164: is the run start plus 85 s while a prior room is open", () => {
    expect(nextDeadline(play(begin("Kitchen")))).toBe(T + PRIOR_GRACE_SECONDS);
  });

  it("AC-164: is the run start plus 85 s for a run without plan", () => {
    expect(nextDeadline(play(beginWithoutPlan("Kitchen")))).toBe(T + PRIOR_GRACE_SECONDS);
  });

  it("AC-146: is null when there is no prior room", () => {
    expect(nextDeadline(play(begin(null)))).toBeNull();
  });

  it("AC-146: is null after another room was reported first", () => {
    expect(nextDeadline(play([...begin("Kitchen"), room(T + 47, "Hallway")]))).toBeNull();
  });

  it("AC-164: is null once the prior room was rated", () => {
    expect(nextDeadline(play([...begin("Kitchen"), clock(T + 85)]))).toBeNull();
  });

  it("AC-164: is null after the run ended", () => {
    const state = play(
      afterWindow([...begin("Kitchen"), vac(T + 30, "returning"), vac(T + 43, "docked")]),
    );

    expect(nextDeadline(state)).toBeNull();
  });

  it("AC-164: a clock event before the deadline does not change it", () => {
    expect(nextDeadline(play([...begin("Kitchen"), clock(T + 40)]))).toBe(T + PRIOR_GRACE_SECONDS);
  });
});

describe("pause and error hold the grace period (AC-165)", () => {
  it("AC-165: 30 s cleaning, 5 min paused, then cleaning: the deadline is 55 s after the resume", () => {
    const state = play([...begin("Kitchen"), vac(T + 30, "paused"), vac(T + 330, "cleaning")]);

    expect(nextDeadline(state)).toBe(T + 330 + 55);
  });

  it("AC-165: the prior room does not count during the pause", () => {
    const v = view([...begin("Kitchen"), vac(T + 30, "paused"), clock(T + 330)]);

    expect(statusOf(v, "Kitchen")).toBe("open");
    expect(v.waiting).toBe(true);
  });

  it("AC-165: the deadline is null while the robot is paused", () => {
    expect(nextDeadline(play([...begin("Kitchen"), vac(T + 30, "paused")]))).toBeNull();
  });

  it("AC-165: the prior room does not count one second before the shifted deadline", () => {
    const v = view([
      ...begin("Kitchen"),
      vac(T + 30, "paused"),
      vac(T + 330, "cleaning"),
      clock(T + 330 + 54),
    ]);

    expect(statusOf(v, "Kitchen")).toBe("open");
  });

  it("AC-165: the prior room counts at the shifted deadline", () => {
    const v = view([
      ...begin("Kitchen"),
      vac(T + 30, "paused"),
      vac(T + 330, "cleaning"),
      clock(T + 330 + 55),
    ]);

    expect(statusOf(v, "Kitchen")).toBe("running");
  });

  it("AC-165: the vacuum state error holds the period like a pause", () => {
    const state = play([...begin("Kitchen"), vac(T + 30, "error"), vac(T + 130, "cleaning")]);

    expect(nextDeadline(state)).toBe(T + 130 + 55);
  });

  it("AC-165: the waiting state continues during a pause", () => {
    const v = view([...begin("Kitchen"), vac(T + 30, "paused")]);

    expect(v.waiting).toBe(true);
    expect(v.phase).toBe("paused");
  });

  it("AC-165: a run that ends over returning before the deadline does not rate the prior room", () => {
    const v = view([
      ...begin("Kitchen", [22]),
      vac(T + 60, "returning"),
      vac(T + 400, "docked"),
      clock(T + 400 + 360),
    ]);

    expect(statusOf(v, "Kitchen")).toBe("open");
    expect(v.phase).toBe("aborted");
  });
});

describe("reload and second device see the same state as the live card (AC-148, AC-165)", () => {
  it("AC-165: the next event after the deadline rates the prior room at the deadline, without a clock event", () => {
    const events = [...begin("Kitchen"), room(T + 300, "Hallway")];
    const live = view([
      ...events.slice(0, -1),
      clock(T + 85),
      events[events.length - 1] as RunEvent,
    ]);
    const replayed = view(events);

    expect(replayed).toEqual(live);
    expect(statusOf(replayed, "Kitchen")).toBe("done");
    expect(statusOf(replayed, "Hallway")).toBe("running");
  });

  it("AC-165: a replay with a pause rates the prior room at the same time as the live card", () => {
    const base = [...begin("Kitchen"), vac(T + 30, "paused"), vac(T + 330, "cleaning")];
    const before = view([...base, clock(T + 384)]);
    const live = view([...base, clock(T + 385)]);
    const replayed = view([...base, room(T + 400, "Hallway")]);

    expect(statusOf(before, "Kitchen")).toBe("open");
    expect(statusOf(live, "Kitchen")).toBe("running");
    expect(statusOf(replayed, "Kitchen")).toBe("done");
    expect(statusOf(replayed, "Hallway")).toBe("running");
  });

  it("AC-146: a prior room is rated at the deadline although the sensor reads unavailable then", () => {
    const v = view([
      ...begin("Kitchen"),
      room(T + 40, "unavailable"),
      clock(T + PRIOR_GRACE_SECONDS),
    ]);

    expect(statusOf(v, "Kitchen")).toBe("running");
    expect(v.waiting).toBe(false);
  });

  it("AC-146: a room change exactly at the deadline rates the prior room first, then the new room runs", () => {
    const v = view([...begin("Kitchen"), room(T + PRIOR_GRACE_SECONDS, "Hallway")]);

    expect(statusOf(v, "Kitchen")).toBe("done");
    expect(statusOf(v, "Hallway")).toBe("running");
  });

  it("AC-165: returning then cleaning again continues the period with the remaining time", () => {
    const base = [...begin("Kitchen"), vac(T + 30, "returning"), vac(T + 130, "cleaning")];

    expect(nextDeadline(play(base))).toBe(T + 130 + 55);
    expect(statusOf(view([...base, clock(T + 130 + 54)]), "Kitchen")).toBe("open");
    expect(statusOf(view([...base, clock(T + 130 + 55)]), "Kitchen")).toBe("running");
  });

  it("AC-165: a pause event after the deadline rates the prior room before the pause begins", () => {
    const v = view([...begin("Kitchen"), vac(T + 100, "paused")]);

    expect(statusOf(v, "Kitchen")).toBe("running");
  });

  it("AC-164: a room event after the deadline rates the prior room, an earlier one does not", () => {
    expect(statusOf(view([...begin("Kitchen"), room(T + 84, "unknown")]), "Kitchen")).toBe("open");
    expect(statusOf(view([...begin("Kitchen"), room(T + 86, "unknown")]), "Kitchen")).toBe(
      "running",
    );
  });
});

describe("a late plan keeps the grace period of the run start (AC-163)", () => {
  it("AC-163: a plan arriving in the waiting state shows all rooms open and keeps waiting", () => {
    const v = view([...beginWithoutPlan("Kitchen"), plan([22, 19], T + 20)]);

    expect(v.has_plan).toBe(true);
    expect(v.rows.map((row) => row.status)).toEqual(["open", "open"]);
    expect(v.waiting).toBe(true);
  });

  it("AC-163: the deadline is still 85 s after the run start, not after the plan", () => {
    const state = play([...beginWithoutPlan("Kitchen"), plan([22, 19], T + 20)]);

    expect(nextDeadline(state)).toBe(T + PRIOR_GRACE_SECONDS);
  });

  it("AC-163: the prior room runs at the deadline after a late plan", () => {
    const v = view([...beginWithoutPlan("Kitchen"), plan([22, 19], T + 20), clock(T + 85)]);

    expect(statusOf(v, "Kitchen")).toBe("running");
  });

  it("AC-163: a plan arriving after the prior room was rated rates it like a card with the plan from the start", () => {
    const late = view([...beginWithoutPlan("Kitchen"), clock(T + 85), plan([22, 19], T + 100)]);
    const early = view([...begin("Kitchen"), clock(T + 85)]);

    expect(late.rows).toEqual(early.rows);
    expect(late.waiting).toBe(false);
  });

  it("AC-163: a plan arriving after another room was reported rates the prior room not", () => {
    const v = view([
      ...beginWithoutPlan("Kitchen"),
      room(T + 47, "Hallway"),
      plan([22, 19], T + 60),
    ]);

    expect(statusOf(v, "Hallway")).toBe("running");
    expect(statusOf(v, "Kitchen")).toBe("open");
  });
});

describe("waiting flag (AC-147)", () => {
  it("AC-147: is false without a run", () => {
    expect(selectRunView(createRunState()).waiting).toBe(false);
  });

  it("AC-147: is false after the run ended", () => {
    const v = view(
      afterWindow([...begin("Kitchen"), vac(T + 30, "returning"), vac(T + 43, "docked")]),
    );

    expect(v.waiting).toBe(false);
  });
});
