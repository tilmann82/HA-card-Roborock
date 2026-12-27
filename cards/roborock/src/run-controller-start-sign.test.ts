import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, type Mock, vi } from "vitest";
import { AFTER_RUN, HISTORY_DONE, LAUNCH_ROOMS, LIVE_DONE, launchJob } from "./launch-fixtures";
import { RunController } from "./run-controller";
import {
  type History,
  hassOf,
  historyAnswer,
  type Live,
  sourcesOf,
  T,
  withLive,
} from "./run-fixtures";

/*
 * v0.4.1, increment 17c (ADR 0006 Y-1; AC-224 to AC-227), RunController part:
 * - `launch(job, rooms, statusBefore)`: the card passes the status sensor value read at the trigger.
 * - The own launch is no longer forgotten 90 s after the call but as long as the reducer holds it
 *   (run start or deadline), at most START_MAX_SECONDS (600 s), so a replay after more than 90 s
 *   (maps reload, history answer) still shows the phase `starting` while a sign of life stands.
 * Scenario: the old run ended at T + 330, the user starts at AFTER_RUN (T + 400), status "charging".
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

const nowSeconds = (): number => Math.floor(Date.now() / 1000);

async function start(live: Live = LIVE_DONE, history: History | Promise<History> = HISTORY_DONE) {
  vi.setSystemTime(AFTER_RUN * 1000);
  const hass = hassOf(live, async () => historyAnswer(await history));
  const controller = new RunController(makeHost());
  controller.hostConnected();
  const src = sourcesOf();
  controller.sync(hass, src);
  await flush();
  return { controller, hass, src };
}

const launchWith = (controller: RunController, statusBefore: string | null): void =>
  controller.launch(launchJob(nowSeconds()), LAUNCH_ROOMS, statusBefore);

const setStatus = (
  controller: RunController,
  hass: ReturnType<typeof hassOf>,
  src: ReturnType<typeof sourcesOf>,
  value: string,
): ReturnType<typeof hassOf> => {
  const next = withLive(hass, { status: [value, nowSeconds()] });
  controller.sync(next, src);
  return next;
};

describe("status_before decides what counts as a sign of life (AC-224, AC-227)", () => {
  // Mop washing after the previous run: it stands in the history and live, the call does not change it.
  const WASHING_AT_TRIGGER: Live = { ...LIVE_DONE, status: ["washing_the_mop", T + 340] };
  const WASHING_HISTORY: History = {
    ...HISTORY_DONE,
    status: [...(HISTORY_DONE.status ?? []), ["washing_the_mop", T + 340]],
  };

  it("AC-227: a status that already stood at the trigger is no sign of life", async () => {
    const { controller } = await start(WASHING_AT_TRIGGER, WASHING_HISTORY);

    launchWith(controller, "washing_the_mop");

    expect([controller.view.phase, controller.view.start_alive]).toEqual(["starting", false]);
  });

  it("AC-227: the waiting state then ends after 90 s", async () => {
    const { controller } = await start(WASHING_AT_TRIGGER, WASHING_HISTORY);
    launchWith(controller, "washing_the_mop");

    await pass(89);
    const before = controller.view.phase;
    await pass(1);

    expect([before, controller.view.phase]).toEqual([
      "starting",
      expect.not.stringMatching(/^starting$/),
    ]);
  });

  it("AC-224: a change to washing_the_mop after the trigger is a sign of life", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    await pass(5);

    setStatus(controller, hass, src, "washing_the_mop");

    expect([controller.view.start_alive, controller.view.start_sign]).toEqual([
      true,
      "washing_the_mop",
    ]);
  });
});

describe("launch signature (AC-227)", () => {
  it("AC-227: statusBefore is a required parameter (string or null), not optional", () => {
    type LaunchParams = Parameters<RunController["launch"]>;

    expectTypeOf<LaunchParams[2]>().toEqualTypeOf<string | null>();
  });
});

describe("deadline after a sign of life (AC-226)", () => {
  it("AC-226: while washing_the_mop stands the waiting state lasts until 599 s", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    await pass(10);
    setStatus(controller, hass, src, "washing_the_mop");

    await pass(589);

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-226: while washing_the_mop stands the waiting state ends at 600 s", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    await pass(10);
    setStatus(controller, hass, src, "washing_the_mop");

    await pass(590);

    expect(controller.view.phase).not.toBe("starting");
  });

  it("AC-226: a sign that ended at 120 s keeps the waiting state until 209 s", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    await pass(10);
    const washing = setStatus(controller, hass, src, "washing_the_mop");
    await pass(110);
    setStatus(controller, washing, src, "charging");

    await pass(89);

    expect(controller.view.phase).toBe("starting");
  });

  it("AC-226: a sign that ended at 120 s ends the waiting state at 210 s", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    await pass(10);
    const washing = setStatus(controller, hass, src, "washing_the_mop");
    await pass(110);
    setStatus(controller, washing, src, "charging");

    await pass(90);

    expect(controller.view.phase).not.toBe("starting");
  });

  it("AC-226: exactly one timer is pending while a sign stands", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    setStatus(controller, hass, src, "washing_the_mop");

    expect(vi.getTimerCount()).toBe(1);
  });

  it("AC-226: no timer is pending after the deadline", async () => {
    const { controller, hass, src } = await start();
    launchWith(controller, "charging");
    setStatus(controller, hass, src, "washing_the_mop");

    await pass(600);

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the own launch survives a replay after 90 s (AC-226, ADR Y-1)", () => {
  function pendingHistory() {
    let release!: (rows: History) => void;
    const promise = new Promise<History>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  }

  async function launchedWithSign(sign = "washing_the_mop") {
    const history = pendingHistory();
    const ctx = await start(LIVE_DONE, history.promise);
    launchWith(ctx.controller, "charging");
    await pass(10);
    const hass = setStatus(ctx.controller, ctx.hass, ctx.src, sign);
    return { ...ctx, hass, history };
  }

  it("AC-226: the history answer after 110 s still shows the phase starting while the sign stands", async () => {
    const { controller, history } = await launchedWithSign();
    await pass(100);

    history.release(HISTORY_DONE);
    await flush();

    expect([controller.view.phase, controller.view.start_alive]).toEqual(["starting", true]);
  });

  it("AC-226: the replay keeps the sign that stands now", async () => {
    const { controller, history } = await launchedWithSign("emptying_the_bin");
    await pass(100);

    history.release(HISTORY_DONE);
    await flush();

    expect(controller.view.start_sign).toBe("emptying_the_bin");
  });

  it("AC-226: after 600 s the old launch is not fed again by the replay", async () => {
    const { controller, history } = await launchedWithSign();
    await pass(700);

    history.release(HISTORY_DONE);
    await flush();

    expect(controller.view.phase).not.toBe("starting");
  });

  it("AC-145: a live run start after the launch ends the waiting state for good", async () => {
    const { controller, hass, src, history } = await launchedWithSign();
    await pass(20);
    const at = nowSeconds();
    controller.sync(withLive(hass, { vacuum: ["cleaning", at], status: ["cleaning", at] }), src);

    history.release(HISTORY_DONE);
    await flush();

    expect(controller.view.phase).not.toBe("starting");
  });
});
