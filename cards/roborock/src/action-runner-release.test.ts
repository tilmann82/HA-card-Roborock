import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ActionRunner, START_TIMEOUT_MS } from "./action-runner";
import type { ActionId } from "./core/actions";

/*
 * v0.4.1, increment 17b (ADR 0006 addendum Y-1; AC-225): `release(action)` ends the wait of that
 * action at once, without timeout and without failure (a sign of life arrived, the start is under
 * way). The time limit is a parameter of `trigger` (default ACTION_TIMEOUT_MS), no longer coupled to
 * the action name "start".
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

const never = () => new Promise<void>(() => {});

describe("release (AC-225)", () => {
  it("AC-225: release ends the wait of the action at once without timeout", () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    runner.trigger("start", "docked", never, START_TIMEOUT_MS);

    runner.release("start");

    expect([runner.pending, runner.timedOut, runner.failed]).toEqual([null, false, null]);
  });

  it("AC-225: no timeout appears later after release", async () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    runner.trigger("start", "docked", never, START_TIMEOUT_MS);
    runner.release("start");

    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS * 2);

    expect([runner.pending, runner.timedOut]).toEqual([null, false]);
  });

  it("AC-225: release asks the host to update", () => {
    const host = makeHost();
    const runner = new ActionRunner<ActionId>(host);
    runner.trigger("start", "docked", never, START_TIMEOUT_MS);
    host.requestUpdate.mockClear();

    runner.release("start");

    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("AC-225: release of another action leaves the wait untouched", () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    runner.trigger("start", "docked", never, START_TIMEOUT_MS);

    runner.release("pause");

    expect(runner.pending).toBe("start");
  });

  it("AC-225: release without a wait does nothing and does not ask for an update", () => {
    const host = makeHost();
    const runner = new ActionRunner<ActionId>(host);

    runner.release("start");

    expect([runner.pending, host.requestUpdate.mock.calls.length]).toEqual([null, 0]);
  });

  it("AC-225: a later failure of the released call does not mark a failure", async () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    let fail: (reason: Error) => void = () => {};
    runner.trigger(
      "start",
      "docked",
      () => new Promise<void>((_, reject) => (fail = reject)),
      START_TIMEOUT_MS,
    );
    runner.release("start");

    fail(new Error("offline"));
    await vi.advanceTimersByTimeAsync(0);

    expect([runner.pending, runner.failed]).toEqual([null, null]);
  });

  it("AC-225: after release a new trigger is accepted", () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    runner.trigger("start", "docked", never, START_TIMEOUT_MS);
    runner.release("start");

    runner.trigger("pause", "docked", never);

    expect(runner.pending).toBe("pause");
  });
});

describe("time limit as parameter (ADR 0006 Y-1)", () => {
  it("Y-1: a custom limit ends the wait at that limit", async () => {
    const runner = new ActionRunner<string>(makeHost());
    runner.trigger("thing", "docked", never, 5_000);

    await vi.advanceTimersByTimeAsync(5_000);

    expect([runner.pending, runner.timedOut]).toEqual([null, true]);
  });

  it("Y-1: a custom limit does not end the wait earlier", async () => {
    const runner = new ActionRunner<string>(makeHost());
    runner.trigger("thing", "docked", never, 5_000);

    await vi.advanceTimersByTimeAsync(4_999);

    expect(runner.pending).toBe("thing");
  });

  it("Y-1: without a limit parameter the action named start waits only 20 seconds", async () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    runner.trigger("start", "docked", never);

    await vi.advanceTimersByTimeAsync(20_000);

    expect([runner.pending, runner.timedOut]).toEqual([null, true]);
  });

  it("Y-1: an explicit START_TIMEOUT_MS keeps the 90 seconds and the timeout message state", async () => {
    const runner = new ActionRunner<ActionId>(makeHost());
    runner.trigger("start", "docked", never, START_TIMEOUT_MS);

    await vi.advanceTimersByTimeAsync(89_999);
    const before = runner.pending;
    await vi.advanceTimersByTimeAsync(1);

    expect([before, runner.pending, runner.timedOut]).toEqual(["start", null, true]);
  });
});
