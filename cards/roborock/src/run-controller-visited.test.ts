import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { RunController } from "./run-controller";
import {
  HISTORY_RUNNING,
  type History,
  hassOf,
  historyAnswer,
  jobText,
  LIVE_RUNNING,
  type Live,
  sourcesOf,
  T,
  W,
  withLive,
} from "./run-fixtures";

/*
 * RunController after increment 14b (ADR 0006 addendum v0.3.1, N-2 and N-4; AC-69, AC-71, AC-73,
 * AC-77, AC-80): the reducer is purely event driven, so the controller needs no timer for a "dwell"
 * and a room that was reported for a short time is visited. `SKEW_AHEAD_SECONDS` (80 s) is a
 * constant of the controller; since no clock decides the room status any more, the clock offset has
 * no effect on the view that a test could observe (see report), so there is no test for the value.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Host = ReactiveControllerHost & { requestUpdate: Mock };

function makeHost(): Host {
  return {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  } as unknown as Host;
}

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
}

interface Setup {
  now: number;
  live: Live;
  history: History;
}

/** Controller connected and synced once at `now` (server seconds), history flushed. */
async function start({ now, live, history }: Setup) {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(live, () => Promise.resolve(historyAnswer(history)));
  const host = makeHost();
  const controller = new RunController(host);
  controller.hostConnected();
  const src = sourcesOf();
  controller.sync(hass, src);
  await flush();
  return { controller, host, hass, src };
}

const rowsOf = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

/** Plan Kitchen, Hallway, Dining room; Kitchen is reported at T + 5 (no prior value), Dining room since T + 20. */
const LIVE_SHORT: Live = { ...LIVE_RUNNING, room: ["Dining room", T + 20] };
const HISTORY_SHORT: History = {
  ...HISTORY_RUNNING,
  room: [
    ["unknown", W],
    ["Kitchen", T + 5],
    ["Dining room", T + 20],
  ],
};
const NOW_SHORT = T + 25;

describe("RunController: no dwell timer (N-2)", () => {
  it("AC-73: a planned room that is reported for 5 s is the running room at once", async () => {
    const { controller } = await start({
      now: NOW_SHORT,
      live: LIVE_SHORT,
      history: HISTORY_SHORT,
    });

    expect(controller.view).toMatchObject({ current: "Dining room", passing: null });
    expect(rowsOf(controller)).toEqual(["Dining room:running", "Hallway:open", "Kitchen:done"]);
  });

  it("AC-73: no timer is pending after the history was loaded", async () => {
    await start({ now: NOW_SHORT, live: LIVE_SHORT, history: HISTORY_SHORT });

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-73: the controller never calls setTimeout or setInterval while it follows a run", async () => {
    const timeouts = vi.spyOn(globalThis, "setTimeout");
    const intervals = vi.spyOn(globalThis, "setInterval");
    const { controller, hass, src } = await start({
      now: NOW_SHORT,
      live: LIVE_SHORT,
      history: HISTORY_SHORT,
    });

    controller.sync(withLive(hass, { room: ["Hallway", T + 30] }), src);
    await flush();
    controller.sync(withLive(hass, { room: ["Bathroom", T + 40] }), src);
    await flush();

    expect([timeouts.mock.calls.length, intervals.mock.calls.length]).toEqual([0, 0]);
  });

  it("AC-73: a live change to a planned room leaves no timer", async () => {
    const { controller, hass, src } = await start({
      now: NOW_SHORT,
      live: { ...LIVE_RUNNING, room: ["Kitchen", W] },
      history: { ...HISTORY_RUNNING, room: [["Kitchen", W]] },
    });

    controller.sync(withLive(hass, { room: ["Dining room", T + 30] }), src);
    await flush();

    expect(vi.getTimerCount()).toBe(0);
    expect(controller.view.current).toBe("Dining room");
  });

  it("AC-73: waiting changes neither the view nor asks the host for an update", async () => {
    const { controller, host } = await start({
      now: NOW_SHORT,
      live: LIVE_SHORT,
      history: HISTORY_SHORT,
    });
    const before = structuredClone(controller.view);
    host.requestUpdate.mockClear();

    await vi.advanceTimersByTimeAsync(600_000);

    expect(controller.view).toEqual(before);
    expect(host.requestUpdate).not.toHaveBeenCalled();
  });

  it("AC-73: a reconnect leaves no timer either", async () => {
    const { controller, hass, src } = await start({
      now: NOW_SHORT,
      live: LIVE_SHORT,
      history: HISTORY_SHORT,
    });

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();

    expect(vi.getTimerCount()).toBe(0);
    expect(controller.view.current).toBe("Dining room");
  });
});

describe("RunController: visited rooms and the end of a run (AC-71, AC-76)", () => {
  const ENDED_LIVE: Live = {
    ...LIVE_RUNNING,
    vacuum: ["docked", T + 330],
    room: ["Hallway", T + 55],
  };
  const ENDED_HISTORY = (rooms: History["room"]): History => ({
    ...HISTORY_RUNNING,
    vacuum: [
      ["docked", W],
      ["cleaning", T],
      ["returning", T + 300],
      ["docked", T + 330],
    ],
    room: rooms,
  });

  it("AC-71: a room that was reported for 35 s counts as visited, the run is completed (device test 1)", async () => {
    // Kitchen, Dining room for 35 s, Hallway, then back to the dock; plan Kitchen, Hallway, Dining room.
    const { controller } = await start({
      now: T + 330 + 360 + 10, // the resume window (360 s after `docked`, ADR 0010) has expired
      live: ENDED_LIVE,
      history: ENDED_HISTORY([
        ["unknown", W],
        ["Kitchen", T + 5],
        ["Dining room", T + 20],
        ["Hallway", T + 55],
      ]),
    });

    expect(controller.view.phase).toBe("completed");
    expect(rowsOf(controller)).toEqual(["Kitchen:done", "Hallway:done", "Dining room:done"]);
  });

  it("AC-76: a planned room that was never reported keeps the run aborted", async () => {
    const { controller } = await start({
      now: T + 330 + 360 + 10, // the resume window (360 s after `docked`, ADR 0010) has expired
      live: ENDED_LIVE,
      history: ENDED_HISTORY([
        ["unknown", W],
        ["Kitchen", T + 5],
        ["Hallway", T + 55],
      ]),
    });

    expect(controller.view.phase).toBe("aborted");
    expect(rowsOf(controller)).toEqual(["Hallway:open", "Dining room:open", "Kitchen:done"]);
  });

  it("AC-75: a done room that is reported again runs again", async () => {
    const { controller } = await start({
      now: T + 230,
      live: { ...LIVE_RUNNING, room: ["Kitchen", T + 200] },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["Kitchen", W],
          ["Hallway", T + 100],
          ["Kitchen", T + 200],
        ],
      },
    });

    expect(controller.view).toMatchObject({ current: "Kitchen", passing: null });
    expect(rowsOf(controller)).toEqual(["Kitchen:running", "Dining room:open", "Hallway:done"]);
  });
});

describe("RunController: fallback without minimum duration (AC-77, AC-80)", () => {
  const NO_HELPER = { job_helper: null } as const;

  it("AC-77: rooms that were reported are not listed, only the active room is known", async () => {
    vi.setSystemTime((T + 150) * 1000);
    const history: History = {
      vacuum: [
        ["docked", T - 60],
        ["cleaning", T],
      ],
      room: [
        ["unknown", T - 60],
        ["Kitchen", T],
        ["Bathroom", T + 90],
        ["Hallway", T + 110],
      ],
      status: [["segment_cleaning", T + 1]],
      error: [["none", T - 60]],
    };
    const hass = hassOf({ ...LIVE_RUNNING, room: ["Hallway", T + 110] }, () =>
      Promise.resolve(historyAnswer(history)),
    );
    const controller = new RunController(makeHost());
    controller.hostConnected();
    controller.sync(hass, sourcesOf(NO_HELPER));
    await flush();

    expect(rowsOf(controller)).toEqual([]);
    expect(controller.view.current).toBe("Hallway");
  });

  it("AC-77: the fallback notice is `plan_unknown`", async () => {
    vi.setSystemTime((T + 230) * 1000);
    const hass = hassOf(LIVE_RUNNING, () => Promise.resolve(historyAnswer(HISTORY_RUNNING)));
    const controller = new RunController(makeHost());
    controller.hostConnected();
    controller.sync(hass, sourcesOf(NO_HELPER));
    await flush();

    expect(controller.view).toMatchObject({ has_plan: false, notice: "plan_unknown" });
  });

  it("AC-80: without a readable history the notice is `plan_unknown`, there are no rows and the active room is known", async () => {
    vi.setSystemTime((T + 230) * 1000);
    const hass = hassOf(LIVE_RUNNING, () => Promise.reject(new Error("history not available")));
    const controller = new RunController(makeHost());
    controller.hostConnected();
    controller.sync(hass, sourcesOf());
    await flush();

    expect(controller.history).toBe("unavailable");
    expect(controller.view.notice).toBe("plan_unknown");
    expect(rowsOf(controller)).toEqual([]);
    expect(controller.view.current).toBe("Dining room");
  });
});

describe("RunController: late plan (AC-141)", () => {
  it("AC-141: a plan that arrives late is replayed with a 35 s room as visited", async () => {
    const { controller, hass, src } = await start({
      now: T + 230,
      live: { ...LIVE_RUNNING, helper: ["", T - 3000], room: ["Hallway", T + 55] },
      history: {
        ...HISTORY_RUNNING,
        room: [
          ["unknown", W],
          ["Kitchen", T + 5],
          ["Dining room", T + 20],
          ["Hallway", T + 55],
        ],
      },
    });
    expect(controller.view.has_plan).toBe(false);

    controller.sync(withLive(hass, { helper: [jobText(), T + 205] }), src);
    await flush();

    expect(rowsOf(controller)).toEqual(["Hallway:running", "Kitchen:done", "Dining room:done"]);
  });
});
