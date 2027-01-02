import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { RunController } from "./run-controller";
import {
  type History,
  hassOf,
  historyAnswer,
  jobText,
  type Live,
  sourcesOf,
  T,
  W,
  withLive,
} from "./run-fixtures";

/*
 * RunController, end of a whole home run (v0.3.4, increment 14u; AC-177 to AC-179, AC-155, AC-154):
 * the result is rebuilt from the history like the live one. Map 0 lists Kitchen (22), Hallway (19),
 * Dining room (16), Bathroom (17), Guest room (18); the whole home job names all five. Like in the device
 * test of 2026-12-26 the sensor reports a room several times (Hallway three times).
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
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

const DAY = 86_400;
const NEXT_DAY = T + DAY;
/** The run docked at T + 330; the resume window (360 s, ADR 0010) has expired 10 s ago. */
const AFTER_WINDOW = T + 330 + 360 + 10;
const WHOLE_HOME_JOB = jobText({ segments: [22, 19, 16, 17, 18], whole_home: true });

const liveOf = (vacuum: Live["vacuum"]): Live => ({
  vacuum,
  room: ["Hallway", T + 200],
  status: ["charging", T + 331],
  error: ["none", W],
  select: ["Map 0", T - 3600],
  helper: [WHOLE_HOME_JOB, T - 2],
});

/** Kitchen (start state), Hallway three times, Dining room; Bathroom and Guest room never reported. */
const ROOMS_SEEN: History["room"] = [
  ["Kitchen", W],
  ["Hallway", T + 60],
  ["Kitchen", T + 90],
  ["Hallway", T + 120],
  ["Dining room", T + 160],
  ["Hallway", T + 200],
];

const HISTORY_ENDED: History = {
  vacuum: [
    ["docked", W],
    ["cleaning", T],
    ["returning", T + 300],
    ["docked", T + 330],
  ],
  room: ROOMS_SEEN,
  status: [
    ["charging", W],
    ["cleaning", T + 1],
    ["charging", T + 331],
  ],
  error: [["none", W]],
};
const LIVE_ENDED = liveOf(["docked", T + 330]);

const HISTORY_STOPPED: History = {
  ...HISTORY_ENDED,
  vacuum: [
    ["docked", W],
    ["cleaning", T],
    ["idle", T + 300],
  ],
};
const LIVE_STOPPED = liveOf(["idle", T + 300]);

async function start(now: number, live: Live, history: History) {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(live, async () => historyAnswer(history));
  const controller = new RunController(makeHost());
  controller.hostConnected();
  const src = sourcesOf();
  controller.sync(hass, src);
  await flush();
  return { controller, hass, src };
}

const rowsOf = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

describe("RunController: whole home run ended with rooms never reported (AC-177, AC-179, AC-155)", () => {
  it("AC-177: shows the phase 'ended' after the regular end", async () => {
    const { controller } = await start(AFTER_WINDOW, LIVE_ENDED, HISTORY_ENDED);

    expect([controller.view.phase, controller.view.whole_home]).toEqual(["ended", true]);
  });

  it("AC-179: lists the visited rooms first, then the rooms never reported, each in room list order", async () => {
    const { controller } = await start(AFTER_WINDOW, LIVE_ENDED, HISTORY_ENDED);

    expect(rowsOf(controller)).toEqual([
      "Kitchen:done",
      "Hallway:done",
      "Dining room:done",
      "Bathroom:unreported",
      "Guest room:unreported",
    ]);
  });

  it("AC-155: the next day after reloading the result is the same", async () => {
    const live = await start(AFTER_WINDOW, LIVE_ENDED, HISTORY_ENDED);
    const reloaded = await start(NEXT_DAY, LIVE_ENDED, HISTORY_ENDED);

    expect(reloaded.controller.view).toEqual(live.controller.view);
  });

  it("AC-155: the reloaded result keeps the run start for the end time (AC-158)", async () => {
    const { controller } = await start(NEXT_DAY, LIVE_ENDED, HISTORY_ENDED);

    expect(controller.view.started_at).toBe(T);
  });

  it("AC-154: later hass updates (new status, idle) keep the result", async () => {
    const { controller, hass, src } = await start(NEXT_DAY, LIVE_ENDED, HISTORY_ENDED);
    const before = controller.view;

    controller.sync(withLive(hass, { status: ["charging", NEXT_DAY + 5] }), src);
    await flush();

    expect(controller.view).toEqual(before);
  });
});

describe("RunController: whole home run ended differently (AC-178, AC-179, AC-155)", () => {
  it("AC-178: a stop with idle is shown as 'aborted'", async () => {
    const { controller } = await start(T + 340, LIVE_STOPPED, HISTORY_STOPPED);

    expect(controller.view.phase).toBe("aborted");
  });

  it("AC-178: the last running room and the never visited rooms are open, done rooms come first", async () => {
    const { controller } = await start(T + 340, LIVE_STOPPED, HISTORY_STOPPED);

    expect(rowsOf(controller)).toEqual([
      "Kitchen:done",
      "Dining room:done",
      "Hallway:open",
      "Bathroom:open",
      "Guest room:open",
    ]);
  });

  it("AC-155: the next day after reloading the aborted result is the same", async () => {
    const live = await start(T + 340, LIVE_STOPPED, HISTORY_STOPPED);
    const reloaded = await start(NEXT_DAY, LIVE_STOPPED, HISTORY_STOPPED);

    expect(reloaded.controller.view).toEqual(live.controller.view);
  });
});
