import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { RunController } from "./run-controller";
import {
  type History,
  hassOf,
  historyAnswer,
  jobText,
  type Live,
  type RunHass,
  sourcesOf,
  T,
  W,
  withLive,
} from "./run-fixtures";

/*
 * RunController after increment 14i (ADR 0006 addendum v0.3.2, V-2; AC-148, AC-149, AC-164, AC-165):
 * the controller sets exactly one timer for `nextDeadline` of the reducer state (server time, browser
 * clock corrected by the existing offset), feeds a `clock` event when it fires, sets the timer anew
 * after every event, and clears it on disconnect and on a new entity set. After the history was
 * replayed it feeds a `clock` with the current time at once, so an expired grace period counts on
 * reload. Scenario: plan Kitchen, Hallway, Dining room; the room sensor holds "Kitchen" since before
 * the run start (prior value); the run starts at T, so the prior counts at T + 85 s of `cleaning`.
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

/** Lets `seconds` of browser time pass (timers fire on the way). */
async function pass(seconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(seconds * 1000);
}

const LIVE_WAIT: Live = {
  vacuum: ["cleaning", T],
  room: ["Kitchen", W],
  status: ["segment_cleaning", T + 1],
  error: ["none", W],
  select: ["Map 0", T - 3600],
  helper: [jobText(), T - 2],
};
const HISTORY_WAIT: History = {
  vacuum: [
    ["docked", W],
    ["cleaning", T],
  ],
  room: [["Kitchen", W]],
  status: [
    ["charging", W],
    ["segment_cleaning", T + 1],
  ],
  error: [["none", W]],
};

interface Setup {
  /** Browser time in server seconds. */
  now: number;
  live?: Live;
  history?: History | "fail";
}

async function start({ now, live = LIVE_WAIT, history = HISTORY_WAIT }: Setup) {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(live, () =>
    history === "fail"
      ? Promise.reject(new Error("no history"))
      : Promise.resolve(historyAnswer(history)),
  );
  const host = makeHost();
  const controller = new RunController(host);
  controller.hostConnected();
  const src = sourcesOf();
  controller.sync(hass, src);
  await flush();
  return { controller, host, hass, src };
}

const waiting = (controller: RunController): boolean => controller.view.waiting;
const statuses = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

describe("RunController: one timer for the prior grace period (AC-164)", () => {
  it("AC-164: the prior room counts without any hass update when the grace period ends", async () => {
    const { controller } = await start({ now: T + 10 });

    await pass(75);

    expect(controller.view.current).toBe("Kitchen");
  });

  it("AC-164: the waiting state ends exactly at the deadline, not before", async () => {
    const { controller } = await start({ now: T + 10 });

    await pass(74);

    expect([waiting(controller), controller.view.current]).toEqual([true, null]);
  });

  it("AC-164: the planned prior room is running and the other rooms stay open after the deadline", async () => {
    const { controller } = await start({ now: T + 10 });

    await pass(75);

    expect(statuses(controller)).toEqual(["Kitchen:running", "Hallway:open", "Dining room:open"]);
  });

  it("AC-164: the host is asked to update when the deadline passes", async () => {
    const { host } = await start({ now: T + 10 });
    const before = host.requestUpdate.mock.calls.length;

    await pass(75);

    expect(host.requestUpdate.mock.calls.length).toBeGreaterThan(before);
  });

  it("AC-164: exactly one timer is pending while the grace period runs", async () => {
    await start({ now: T + 10 });

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-164: no timer is pending once the grace period has ended", async () => {
    await start({ now: T + 10 });

    await pass(75);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-164: no timer is pending when no run is active", async () => {
    // The resume window (360 s after `docked`, ADR 0010) has expired when the card loads.
    await start({
      now: T + 5 + 360 + 10,
      live: { ...LIVE_WAIT, vacuum: ["docked", T + 5] },
      history: {
        ...HISTORY_WAIT,
        vacuum: [
          ["docked", W],
          ["cleaning", T],
          ["returning", T + 3],
          ["docked", T + 5],
        ],
      },
    });

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-164: a browser clock 60 s behind the server fires at the server deadline", async () => {
    // The status changed at server time T + 10, but the browser shows T - 50: offset estimate -60 s.
    const live: Live = { ...LIVE_WAIT, status: ["segment_cleaning", T + 10] };
    const history: History = {
      ...HISTORY_WAIT,
      status: [
        ["charging", W],
        ["segment_cleaning", T + 10],
      ],
    };
    const { controller } = await start({ now: T - 50, live, history });

    await pass(74);
    const early = waiting(controller);
    await pass(1);

    expect([early, waiting(controller)]).toEqual([true, false]);
  });
});

describe("RunController: the timer follows every event (AC-165)", () => {
  it("AC-165: several hass updates leave exactly one timer", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });

    for (const at of [T + 11, T + 12, T + 13]) {
      vi.setSystemTime(at * 1000);
      controller.sync(withLive(hass, { status: ["segment_cleaning", at] }), src);
      await flush();
    }

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-165: later hass updates do not move the deadline", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);
    controller.sync(withLive(hass, { status: ["segment_cleaning", T + 30] }), src);
    await flush();

    await pass(54);
    const early = waiting(controller);
    await pass(1);

    expect([early, waiting(controller)]).toEqual([true, false]);
  });

  it("AC-165: a live pause stops the timer", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);

    controller.sync(withLive(hass, { vacuum: ["paused", T + 30] }), src);
    await flush();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-165: the grace period stays open during a long pause", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);
    controller.sync(withLive(hass, { vacuum: ["paused", T + 30] }), src);
    await flush();

    await pass(600);

    expect([waiting(controller), controller.view.current]).toEqual([true, null]);
  });

  it("AC-165: after 30 s cleaning, a pause and the return to cleaning the prior counts 55 s later", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);
    controller.sync(withLive(hass, { vacuum: ["paused", T + 30] }), src);
    await flush();
    await pass(300);
    controller.sync(withLive(hass, { vacuum: ["cleaning", T + 330] }), src);
    await flush();

    await pass(54);
    const early = waiting(controller);
    await pass(1);

    expect([early, controller.view.current]).toEqual([true, "Kitchen"]);
  });

  it("AC-165: a run that ends before the deadline leaves no timer and does not count the prior", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);

    controller.sync(withLive(hass, { vacuum: ["returning", T + 30] }), src);
    await pass(20);
    controller.sync(withLive(hass, { vacuum: ["docked", T + 50] }), src);
    await flush();
    await pass(366); // window (360 s) plus timer tolerance (5 s, AC-335)

    expect([vi.getTimerCount(), controller.view.phase]).toEqual([0, "aborted"]);
  });

  it("AC-165: the window timer is still pending 1 s before the window ends, the run is not over", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);
    controller.sync(withLive(hass, { vacuum: ["returning", T + 30] }), src);
    await pass(20);
    controller.sync(withLive(hass, { vacuum: ["docked", T + 50] }), src);
    await flush();

    await pass(358); // the clock stands at T + 409, the window ends at T + 410

    expect([vi.getTimerCount(), controller.view.phase]).toEqual([1, "running"]);
  });

  it("AC-165: a sensor change before the deadline ends the waiting state and the timer", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    await pass(20);

    controller.sync(withLive(hass, { room: ["Hallway", T + 30] }), src);
    await flush();

    expect([controller.view.current, vi.getTimerCount()]).toEqual(["Hallway", 0]);
  });
});

describe("RunController: reload and second device (AC-148, AC-165)", () => {
  it("AC-148: a reload before the first real room report shows the waiting state", async () => {
    const { controller } = await start({ now: T + 30 });

    expect([waiting(controller), statuses(controller)]).toEqual([
      true,
      ["Kitchen:open", "Hallway:open", "Dining room:open"],
    ]);
  });

  it("AC-165: a reload counts the cleaning time already elapsed", async () => {
    const { controller } = await start({ now: T + 30 });

    await pass(54);
    const early = waiting(controller);
    await pass(1);

    expect([early, controller.view.current]).toEqual([true, "Kitchen"]);
  });

  it("AC-148: a reload after the deadline shows the same state as a card that followed the run", async () => {
    const followed = await start({ now: T + 10 });
    await pass(290);
    const reloaded = await start({ now: T + 300 });

    expect([
      followed.controller.view.current,
      statuses(followed.controller),
      reloaded.controller.view,
    ]).toEqual([
      "Kitchen",
      ["Kitchen:running", "Hallway:open", "Dining room:open"],
      followed.controller.view,
    ]);
  });

  it("AC-165: a reload after the deadline counts the prior at once, without a timer", async () => {
    const { controller } = await start({ now: T + 300 });

    expect([controller.view.current, waiting(controller), vi.getTimerCount()]).toEqual([
      "Kitchen",
      false,
      0,
    ]);
  });

  it("AC-165: a reload exactly at the deadline counts the prior", async () => {
    const { controller } = await start({ now: T + 85 });

    expect(controller.view.current).toBe("Kitchen");
  });

  it("AC-165: a reload one second before the deadline waits one more second", async () => {
    const { controller } = await start({ now: T + 84 });

    await pass(1);

    expect(controller.view.current).toBe("Kitchen");
  });

  it("AC-165: a reload during a pause keeps the waiting state and sets no timer", async () => {
    const { controller } = await start({
      now: T + 300,
      live: { ...LIVE_WAIT, vacuum: ["paused", T + 30] },
      history: {
        ...HISTORY_WAIT,
        vacuum: [
          ["docked", W],
          ["cleaning", T],
          ["paused", T + 30],
        ],
      },
    });

    expect([waiting(controller), vi.getTimerCount()]).toEqual([true, 0]);
  });

  it("AC-165: after a reload during a pause the remaining 55 s count from the return to cleaning", async () => {
    const { controller, hass, src } = await start({
      now: T + 300,
      live: { ...LIVE_WAIT, vacuum: ["paused", T + 30] },
      history: {
        ...HISTORY_WAIT,
        vacuum: [
          ["docked", W],
          ["cleaning", T],
          ["paused", T + 30],
        ],
      },
    });
    controller.sync(withLive(hass, { vacuum: ["cleaning", T + 300] }), src);
    await flush();

    await pass(54);
    const early = waiting(controller);
    await pass(1);

    expect([early, controller.view.current]).toEqual([true, "Kitchen"]);
  });
});

describe("RunController: no history (AC-149)", () => {
  it("AC-149: a card that saw the run start live takes the sensor value of that moment as prior", async () => {
    const docked: Live = { ...LIVE_WAIT, vacuum: ["docked", W], status: ["charging", W] };
    const { controller, hass, src } = await start({ now: T - 5, live: docked, history: "fail" });
    vi.setSystemTime(T * 1000);
    controller.sync(
      withLive(hass, { vacuum: ["cleaning", T], status: ["segment_cleaning", T + 1] }),
      src,
    );
    await flush();

    expect([controller.history, waiting(controller)]).toEqual(["unavailable", true]);
  });

  it("AC-149: the live observed prior counts 85 s after the run start without a hass update", async () => {
    const docked: Live = { ...LIVE_WAIT, vacuum: ["docked", W], status: ["charging", W] };
    const { controller, hass, src } = await start({ now: T - 5, live: docked, history: "fail" });
    vi.setSystemTime(T * 1000);
    controller.sync(withLive(hass, { vacuum: ["cleaning", T] }), src);
    await flush();

    await pass(84);
    const early = waiting(controller);
    await pass(1);

    expect([early, controller.view.current]).toEqual([true, "Kitchen"]);
  });

  it("AC-149: a card opened in the middle of a run takes the present room value as a real report", async () => {
    const { controller } = await start({ now: T + 30, history: "fail" });

    expect([controller.history, waiting(controller), controller.view.current]).toEqual([
      "unavailable",
      false,
      "Kitchen",
    ]);
  });

  it("AC-149: a card opened in the middle of a run sets no timer for the prior", async () => {
    await start({ now: T + 30, history: "fail" });

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("RunController: timer cleanup (AC-164)", () => {
  it("AC-164: disconnecting clears the timer", async () => {
    const { controller } = await start({ now: T + 10 });

    controller.hostDisconnected();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-164: a disconnected controller does not ask the host to update when the deadline passes", async () => {
    const { controller, host } = await start({ now: T + 10 });
    controller.hostDisconnected();
    const before = host.requestUpdate.mock.calls.length;

    await pass(100);

    expect(host.requestUpdate.mock.calls.length).toBe(before);
  });

  it("AC-164: a new entity set clears the timer while its history loads", async () => {
    vi.setSystemTime((T + 10) * 1000);
    let calls = 0;
    const hass: RunHass = hassOf(LIVE_WAIT, () => {
      calls += 1;
      return calls === 1 ? Promise.resolve(historyAnswer(HISTORY_WAIT)) : new Promise(() => {});
    });
    const controller = new RunController(makeHost());
    controller.hostConnected();
    controller.sync(hass, sourcesOf());
    await flush();

    controller.sync(hass, sourcesOf({ error: null }));
    await flush();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-164: a reconnect starts with one timer again, not two", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });

    controller.hostDisconnected();
    controller.hostConnected();
    controller.sync(hass, src);
    await flush();

    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("RunController: an unchanged deadline keeps its timer (AC-166, AC-164)", () => {
  it("AC-166: a repeated sync with the same deadline does not start a new timer", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");

    controller.sync(hass, src);
    await flush();
    controller.sync(hass, src);
    await flush();

    expect(setTimeoutSpy).not.toHaveBeenCalled();
  });

  it("AC-166: the deadline still fires on time after repeated syncs shortly before it is due", async () => {
    const { controller, hass, src } = await start({ now: T + 10 });

    await pass(74);
    controller.sync(hass, src);
    await flush();
    await pass(1);

    expect(waiting(controller)).toBe(false);
  });
});
