import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ACTION_TIMEOUT_MS, ActionRunner, START_TIMEOUT_MS } from "./action-runner";
import type { ActionId } from "./core/actions";

/*
 * ActionRunner after increment 14u (v0.3.4, AC-181, AC-90): the wait for a state change after the
 * action "start" ends after START_TIMEOUT_MS (90 s, the start grace period of AC-166); every other
 * command (pause, stop, return_home) and the map selection keep ACTION_TIMEOUT_MS (20 s).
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

/** A runner whose service call never ends, triggered with `action` while the robot is `docked`. */
function waitingFor<K extends string>(action: K, timeoutMs?: number) {
  const runner = new ActionRunner<K>(makeHost());
  runner.trigger(action, "docked", () => new Promise<void>(() => {}), timeoutMs);
  return runner;
}

describe("time limits (AC-181)", () => {
  it("AC-181: the limit of start is 90 seconds", () => {
    expect(START_TIMEOUT_MS).toBe(90_000);
  });

  it("AC-181: the limit of the other commands stays 20 seconds", () => {
    expect(ACTION_TIMEOUT_MS).toBe(20_000);
  });
});

describe("wait after start (AC-181)", () => {
  it("AC-181: still waits 25 seconds after start", async () => {
    const runner = waitingFor<ActionId>("start", START_TIMEOUT_MS);

    await vi.advanceTimersByTimeAsync(25_000);

    expect([runner.pending, runner.timedOut]).toEqual(["start", false]);
  });

  it("AC-181: a state change after 33 seconds ends the wait without timeout", async () => {
    const runner = waitingFor<ActionId>("start", START_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(33_000);
    const before = [runner.pending, runner.timedOut];

    runner.sync("cleaning");

    expect([before, [runner.pending, runner.timedOut]]).toEqual([
      ["start", false],
      [null, false],
    ]);
  });

  it("AC-181: a state change after 33 seconds leaves no timeout behind later", async () => {
    const runner = waitingFor<ActionId>("start", START_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(33_000);
    runner.sync("cleaning");

    await vi.advanceTimersByTimeAsync(120_000);

    expect(runner.timedOut).toBe(false);
  });

  it("AC-181: still waits just before 90 seconds", async () => {
    const runner = waitingFor<ActionId>("start", START_TIMEOUT_MS);

    await vi.advanceTimersByTimeAsync(89_999);

    expect([runner.pending, runner.timedOut]).toEqual(["start", false]);
  });

  it("AC-90: ends the wait after 90 seconds without a state change as timed out", async () => {
    const runner = waitingFor<ActionId>("start", START_TIMEOUT_MS);

    await vi.advanceTimersByTimeAsync(90_000);

    expect([runner.pending, runner.timedOut]).toEqual([null, true]);
  });

  it("AC-181: asks the host to update when the 90 seconds expire", async () => {
    const host = makeHost();
    const runner = new ActionRunner<ActionId>(host);
    runner.trigger("start", "docked", () => new Promise<void>(() => {}), START_TIMEOUT_MS);
    host.requestUpdate.mockClear();

    await vi.advanceTimersByTimeAsync(90_000);

    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("AC-181: a failed start call still ends the wait at once as failed", async () => {
    const runner = new ActionRunner<ActionId>(makeHost());

    runner.trigger("start", "docked", () => Promise.reject(new Error("offline")));
    await vi.advanceTimersByTimeAsync(0);

    expect([runner.pending, runner.failed, runner.timedOut]).toEqual([null, "start", false]);
  });
});

describe("wait after the other commands (AC-181, AC-90)", () => {
  it.each(["pause", "stop", "return_home"] as const)(
    "AC-90: %s times out after 20 seconds",
    async (action) => {
      const runner = waitingFor<ActionId>(action);

      await vi.advanceTimersByTimeAsync(20_000);

      expect([runner.pending, runner.timedOut]).toEqual([null, true]);
    },
  );

  it.each(["pause", "stop", "return_home"] as const)(
    "AC-90: %s still waits just before 20 seconds",
    async (action) => {
      const runner = waitingFor<ActionId>(action);

      await vi.advanceTimersByTimeAsync(19_999);

      expect([runner.pending, runner.timedOut]).toEqual([action, false]);
    },
  );

  it("AC-90: the map selection times out after 20 seconds", async () => {
    const runner = waitingFor<string>("Map 1");

    await vi.advanceTimersByTimeAsync(20_000);

    expect([runner.pending, runner.timedOut]).toEqual([null, true]);
  });

  it("AC-181: a command after a finished start uses 20 seconds again", async () => {
    const runner = waitingFor<ActionId>("start", START_TIMEOUT_MS);
    runner.sync("cleaning");

    runner.trigger("pause", "cleaning", () => new Promise<void>(() => {}));
    await vi.advanceTimersByTimeAsync(20_000);

    expect(runner.timedOut).toBe(true);
  });
});
