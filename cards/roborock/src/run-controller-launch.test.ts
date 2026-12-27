import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { AFTER_RUN, HISTORY_DONE, LAUNCH_ROOMS, LIVE_DONE, launchJob } from "./launch-fixtures";
import { RunController } from "./run-controller";
import {
  HISTORY_RUNNING,
  type History,
  hassOf,
  historyAnswer,
  LIVE_RUNNING,
  type Live,
  sourcesOf,
  T,
  W,
  withLive,
} from "./run-fixtures";

/*
 * RunController after increment 14j (ADR 0006 addendum v0.3.2, V-1; AC-166, AC-161 waiting state,
 * AC-145 controller part): `launch(job, rooms)` is called by the card after the own start call
 * returned successfully. The controller feeds `launch` with the corrected server time, the view
 * shows the phase `starting` (waiting, rows of the started rooms all open, or no rows with the notice
 * "plan_unknown" for `job` null), the one timer ends it after the start grace period of 90 s and the
 * display falls back to the one before. The own launch is kept in memory and fed again when the
 * history is replayed (the history does not contain it). Scenario: the old run finished at T + 330,
 * the user starts Kitchen and Hallway at T + 400 (AFTER_RUN).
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

async function pass(seconds: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(seconds * 1000);
}

/** The robot is docked since W; the history answered later holds the run start at T. */
const LIVE_BEFORE: Live = {
  vacuum: ["docked", W],
  room: ["Kitchen", W],
  status: ["charging", W],
  error: ["none", W],
  select: ["Map 0", W],
  helper: ["", W],
};

/** Only the run start at T, no end: the new run is in progress. */
const HISTORY_STARTED: History = {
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
  now?: number;
  live?: Live;
  history?: History | "fail" | Promise<History>;
}

async function start({ now = AFTER_RUN, live = LIVE_DONE, history = HISTORY_DONE }: Setup = {}) {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(live, async () => {
    if (history === "fail") throw new Error("no history");
    return historyAnswer(await history);
  });
  const host = makeHost();
  const controller = new RunController(host);
  controller.hostConnected();
  const src = sourcesOf();
  controller.sync(hass, src);
  await flush();
  return { controller, host, hass, src };
}

const launchNow = (controller: RunController, segments?: number[]): void =>
  controller.launch(launchJob(Math.floor(Date.now() / 1000), segments), LAUNCH_ROOMS, null);

const rowsOf = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

describe("RunController.launch: waiting state after the own start (AC-166, AC-161)", () => {
  it("AC-166: the old result gives way to the phase starting at once", async () => {
    const { controller } = await start();

    launchNow(controller);

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-166: the started rooms are shown, all open", async () => {
    const { controller } = await start();

    launchNow(controller);

    expect(rowsOf(controller)).toEqual(["Kitchen:open", "Hallway:open"]);
  });

  it("AC-161: the view waits for the first real report", async () => {
    const { controller } = await start();

    launchNow(controller);

    expect(controller.view.waiting).toBe(true);
  });

  it("AC-166: without a written job the view has no rows and the notice plan_unknown", async () => {
    const { controller } = await start();

    controller.launch(null, LAUNCH_ROOMS, null);

    expect([rowsOf(controller), controller.view.notice]).toEqual([[], "plan_unknown"]);
  });

  it("AC-166: the host is asked to update when launch changes the view", async () => {
    const { controller, host } = await start();
    const before = host.requestUpdate.mock.calls.length;

    launchNow(controller);

    expect(host.requestUpdate.mock.calls.length).toBeGreaterThan(before);
  });

  it("AC-166: a hass update without changes keeps the waiting state", async () => {
    const { controller, hass, src } = await start();
    launchNow(controller);

    await pass(10);
    controller.sync({ ...hass }, src);

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-166: the waiting state works without readable history", async () => {
    const { controller } = await start({ history: "fail" });

    launchNow(controller);

    expect(controller.view.phase).toBe("starting");
  });
});

describe("RunController.launch: start grace period of 90 s (AC-166)", () => {
  it("AC-166: exactly one timer is pending while the grace period runs", async () => {
    const { controller } = await start();

    launchNow(controller);

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-166: the waiting state lasts until 89 s after the call", async () => {
    const { controller } = await start();
    launchNow(controller);

    await pass(89);

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-166: after 90 s without run start the display of before the start returns", async () => {
    const { controller } = await start();
    const before = controller.view;
    launchNow(controller);

    await pass(90);

    expect(controller.view).toEqual(before);
  });

  it("AC-166: the host is asked to update when the grace period ends", async () => {
    const { controller, host } = await start();
    launchNow(controller);
    const before = host.requestUpdate.mock.calls.length;

    await pass(90);

    expect(host.requestUpdate.mock.calls.length).toBeGreaterThan(before);
  });

  it("AC-166: no timer is pending once the grace period has ended", async () => {
    const { controller } = await start();
    launchNow(controller);

    await pass(90);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("AC-166: a second launch 30 s later restarts the grace period", async () => {
    const { controller } = await start();
    launchNow(controller);
    await pass(30);
    launchNow(controller);

    await pass(89);

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-166: after the restarted grace period the display of before the start returns", async () => {
    const { controller } = await start();
    const before = controller.view;
    launchNow(controller);
    await pass(30);
    launchNow(controller);

    await pass(90);

    expect(controller.view).toEqual(before);
  });
});

describe("RunController.launch: run start, active run, lifecycle (AC-145, AC-166)", () => {
  it("AC-145: the run start inside the grace period replaces the waiting state by the run", async () => {
    const { controller, hass, src } = await start();
    launchNow(controller);
    await pass(20);

    controller.sync(
      withLive(hass, {
        vacuum: ["cleaning", Math.floor(Date.now() / 1000)],
        status: ["segment_cleaning", Math.floor(Date.now() / 1000)],
      }),
      src,
    );

    expect(controller.view.phase).toBe("running");
  });

  it("AC-145: after the run start the old result does not come back when the grace period would end", async () => {
    const { controller, hass, src } = await start();
    launchNow(controller);
    await pass(20);
    controller.sync(
      withLive(hass, {
        vacuum: ["cleaning", Math.floor(Date.now() / 1000)],
        status: ["segment_cleaning", Math.floor(Date.now() / 1000)],
      }),
      src,
    );

    await pass(80);

    expect(controller.view.phase).toBe("running");
  });

  it("AC-166: a launch during an active run does not change the view", async () => {
    const { controller } = await start({
      now: T + 210,
      live: LIVE_RUNNING,
      history: HISTORY_RUNNING,
    });
    const before = controller.view;

    launchNow(controller);

    expect(controller.view).toEqual(before);
  });

  it("AC-166: a launch before the controller is connected has no effect", () => {
    const controller = new RunController(makeHost());

    launchNow(controller);

    expect([controller.view.phase, vi.getTimerCount()]).toEqual(["none", 0]);
  });

  it("AC-166: disconnecting after launch clears the timer", async () => {
    const { controller } = await start();
    launchNow(controller);

    controller.hostDisconnected();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("RunController.launch: kept across the fallback without history (ADR risk 4)", () => {
  async function launchDuringFailingRequest() {
    let fail!: (reason: Error) => void;
    const pending = new Promise<History>((_resolve, reject) => {
      fail = reject;
    });
    const ctx = await start({ history: pending });
    launchNow(ctx.controller);
    fail(new Error("no history"));
    await flush();
    return ctx;
  }

  it("AC-166: a launch during a request that then fails still shows the waiting state", async () => {
    const { controller } = await launchDuringFailingRequest();

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-166: after the failed request the waiting state ends 90 s after the call", async () => {
    const { controller } = await launchDuringFailingRequest();

    await pass(89);
    const before = controller.view.phase;
    await pass(1);

    expect([before, controller.view.phase === "starting"]).toEqual(["starting", false]);
  });
});

describe("RunController.launch: kept across the history replay (ADR risk 4)", () => {
  it("AC-166: a launch during the history request survives the replay", async () => {
    let release!: (rows: History) => void;
    const pending = new Promise<History>((resolve) => {
      release = resolve;
    });
    const { controller } = await start({ history: pending });
    launchNow(controller);

    release(HISTORY_DONE);
    await flush();

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-166: the grace period of a launch during the history request still ends after 90 s", async () => {
    let release!: (rows: History) => void;
    const pending = new Promise<History>((resolve) => {
      release = resolve;
    });
    const { controller } = await start({ history: pending });
    launchNow(controller);
    release(HISTORY_DONE);
    await flush();

    await pass(89);
    const before = controller.view.phase;
    await pass(1);

    expect([before, controller.view.phase === "starting"]).toEqual(["starting", false]);
  });

  it("AC-145: a run start in the replayed history after the launch ends the waiting state", async () => {
    let release!: (rows: History) => void;
    const pending = new Promise<History>((resolve) => {
      release = resolve;
    });
    const { controller } = await start({ now: T - 10, history: pending, live: LIVE_BEFORE });
    launchNow(controller);

    release(HISTORY_STARTED);
    await flush();

    expect(controller.view.phase).toBe("running");
  });

  it("AC-145: a run start at the same second as the launch wins (launch ranks after vacuum)", async () => {
    let release!: (rows: History) => void;
    const pending = new Promise<History>((resolve) => {
      release = resolve;
    });
    const { controller } = await start({ now: T, history: pending, live: LIVE_BEFORE });
    launchNow(controller);

    release(HISTORY_STARTED);
    await flush();

    expect(controller.view.phase).toBe("running");
  });
});

describe("RunController.launch: the own launch is spent after the run start or the grace period (AC-145, AC-166)", () => {
  function pendingHistory() {
    let release!: (rows: History) => void;
    let fail!: (reason: Error) => void;
    const promise = new Promise<History>((resolve, reject) => {
      release = resolve;
      fail = reject;
    });
    return { promise, release, fail };
  }

  it("AC-145: a live run start after the launch is not replaced by the old launch when the history then fails", async () => {
    const history = pendingHistory();
    const { controller, hass, src } = await start({ history: history.promise });
    launchNow(controller);
    await pass(20);
    const startedAt = Math.floor(Date.now() / 1000);
    controller.sync(
      withLive(hass, {
        vacuum: ["cleaning", startedAt],
        status: ["segment_cleaning", startedAt],
      }),
      src,
    );

    history.fail(new Error("no history"));
    await flush();

    expect(controller.view.phase).not.toBe("starting");
  });

  it("AC-145: a run that began and ended after the launch does not bring the waiting state back when the history then fails", async () => {
    const history = pendingHistory();
    const { controller, hass, src } = await start({ history: history.promise });
    launchNow(controller);
    await pass(20);
    const startedAt = Math.floor(Date.now() / 1000);
    controller.sync(withLive(hass, { vacuum: ["cleaning", startedAt] }), src);
    await pass(10);
    const endedAt = Math.floor(Date.now() / 1000);
    controller.sync(withLive(hass, { vacuum: ["docked", endedAt] }), src);

    history.fail(new Error("no history"));
    await flush();

    expect(controller.view.phase).not.toBe("starting");
  });

  it("AC-166: after the grace period the old launch is not fed again when the history then fails", async () => {
    const history = pendingHistory();
    const { controller } = await start({ history: history.promise });
    launchNow(controller);
    await pass(100);

    history.fail(new Error("no history"));
    await flush();

    expect(controller.view.phase).not.toBe("starting");
  });

  it("AC-166: after the grace period the old launch is not fed again when the history is replayed", async () => {
    const history = pendingHistory();
    const { controller } = await start({ history: history.promise });
    launchNow(controller);
    await pass(100);

    history.release(HISTORY_DONE);
    await flush();

    expect(controller.view.phase).not.toBe("starting");
  });
});
