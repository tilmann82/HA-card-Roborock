import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { STRENGTH_SEND_DELAY_MS, StrengthSender } from "./strength-sender";

/*
 * Increment 16d (v0.4.0): StrengthSender (ADR 0006 X-4; spec AC-195, AC-197, AC-211 to AC-215,
 * AC-219). Signatures chosen by the test-engineer (ADR leaves them open):
 *
 *   STRENGTH_SEND_DELAY_MS = 1000
 *   new StrengthSender(host: ReactiveControllerHost, send: (value: string) => Promise<void>)
 *     registers itself with host.addController; time comes from setTimeout (fake timers).
 *   choose(value)  user picks a value: shown at once, sent after the delay (ignored when locked or
 *                  when value is not in the options of the last sync)
 *   sync({ device, available, options, lock }) call on every update:
 *       device    current device value (null when missing)
 *       available false for unavailable/unknown entities
 *       options   already filtered options (no off/smart_mode/custom)
 *       lock      "mode" in custom/smart_mode (AC-219; replaces the former `locked: true`),
 *                 "run" during a run (v0.4.1, ADR 0006 Y-2, AC-228, AC-230), else null
 *   flushNow(): Promise<void>  (v0.4.1, AC-230) see the describe block at the end
 *   flush()       send a pending value now (card: collapse, selection hidden, removal)
 *   discard()     drop a pending value without sending (card: page unload is implicit, lost
 *                 connection, vacuum entity change)
 *   clearError()  forget the error (card: selection hidden)
 *   shown: string | null   pending ?? in-flight ?? device
 *   error: boolean
 *   hostDisconnected()     = flush()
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

const OPTIONS = ["quiet", "balanced", "turbo", "max", "max_plus"];

interface SyncInput {
  device: string | null;
  available: boolean;
  options: readonly string[];
  lock: "mode" | "run" | null;
}

const ready = (over: Partial<SyncInput> = {}): SyncInput => ({
  device: "balanced",
  available: true,
  options: OPTIONS,
  lock: null,
  ...over,
});

/** A synced sender whose `send` resolves; the device shows `balanced`. */
function setup(over: Partial<SyncInput> = {}) {
  const send = vi.fn<(value: string) => Promise<void>>().mockResolvedValue(undefined);
  const host = makeHost();
  const sender = new StrengthSender(host, send);
  sender.sync(ready(over));
  return { sender, send, host };
}

describe("delay constant (AC-211)", () => {
  it("AC-211: the send delay is one second", () => {
    expect(STRENGTH_SEND_DELAY_MS).toBe(1000);
  });
});

describe("choose: debounce (AC-195, AC-211)", () => {
  it("AC-211: shows the chosen value at once", () => {
    const { sender } = setup();
    sender.choose("turbo");
    expect(sender.shown).toBe("turbo");
  });

  it("AC-211: asks the host to render after a choice", () => {
    const { sender, host } = setup();
    sender.choose("turbo");
    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("AC-195: shows the device value while nothing is chosen", () => {
    const { sender } = setup();
    expect(sender.shown).toBe("balanced");
  });

  it("AC-211: does not send before the delay is over", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS - 1);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-195: sends the chosen value exactly once when the delay is over", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-211: sends only the last of three choices, one second after the last one", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    vi.advanceTimersByTime(800);
    sender.choose("max");
    vi.advanceTimersByTime(800);
    sender.choose("quiet");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS - 1);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(send.mock.calls).toEqual([["quiet"]]);
  });

  it("AC-211: shows every chosen value at once during the delay", () => {
    const { sender } = setup();
    const seen: Array<string | null> = [];
    for (const value of ["turbo", "max", "quiet"]) {
      sender.choose(value);
      seen.push(sender.shown);
    }
    expect(seen).toEqual(["turbo", "max", "quiet"]);
  });

  it("AC-211: does not send twice after the call was made", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS * 5);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("AC-211: sends nothing when the user returns to the device value within the delay", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.choose("balanced");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-195: sends nothing when the chosen value equals the device value", () => {
    const { sender, send } = setup();
    sender.choose("balanced");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-211: two senders run independently", () => {
    const sendFan = vi.fn<(value: string) => Promise<void>>().mockResolvedValue(undefined);
    const sendMop = vi.fn<(value: string) => Promise<void>>().mockResolvedValue(undefined);
    const fan = new StrengthSender(makeHost(), sendFan);
    const mop = new StrengthSender(makeHost(), sendMop);
    fan.sync(ready());
    mop.sync(ready({ device: "mild", options: ["mild", "standard"] }));
    fan.choose("turbo");
    vi.advanceTimersByTime(600);
    mop.choose("standard");
    vi.advanceTimersByTime(400);
    expect({ fan: sendFan.mock.calls, mop: sendMop.mock.calls }).toEqual({
      fan: [["turbo"]],
      mop: [],
    });
    vi.advanceTimersByTime(600);
    expect(sendMop.mock.calls).toEqual([["standard"]]);
  });
});

describe("choose: rejected values (AC-220, AC-219)", () => {
  it.each(["off", "smart_mode", "custom"])(
    "AC-220: ignores the pseudo value %s that is not among the filtered options",
    (value) => {
      const { sender, send } = setup();
      sender.choose(value);
      vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
      expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
        shown: "balanced",
        calls: [],
      });
    },
  );

  it("AC-219: ignores a choice while the selection is locked", () => {
    const { sender, send } = setup({ lock: "mode" });
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
      shown: "balanced",
      calls: [],
    });
  });

  it("AC-219: drops a pending value without sending when the selection becomes locked", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ lock: "mode" }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
      shown: "balanced",
      calls: [],
    });
  });

  it("AC-219: forgets an error when the selection becomes locked", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    sender.sync(ready({ lock: "mode" }));
    expect(sender.error).toBe(false);
  });

  it("AC-211: sends nothing when the entity is unavailable at the end of the delay", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ available: false }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("flush (AC-215)", () => {
  it("AC-215: sends the pending value at once, without waiting for the rest of the delay", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.flush();
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-215: sends only once after a flush, even when the old timer would fire", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.flush();
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS * 2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("AC-215: sends nothing on flush without a pending value", () => {
    const { sender, send } = setup();
    sender.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-215: sends nothing on flush when the pending value equals the device value", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ device: "turbo" }));
    sender.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-215: sends the pending value when the host is removed", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.hostDisconnected();
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-215: sends nothing when the host is removed without a pending value", () => {
    const { sender, send } = setup();
    sender.hostDisconnected();
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-215: shows no error when the call of a removed host fails", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    sender.hostDisconnected();
    await vi.advanceTimersByTimeAsync(0);
    expect(sender.error).toBe(false);
  });
});

describe("discard (AC-214, AC-215)", () => {
  it("AC-215: sends nothing after discard, not even when the timer would fire", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.discard();
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS * 2);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-215: shows the device value again after discard", () => {
    const { sender } = setup();
    sender.choose("turbo");
    sender.discard();
    expect(sender.shown).toBe("balanced");
  });

  it("AC-215: sends nothing when flush follows a discard", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.discard();
    sender.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-214: drops a pending value without sending when the entity becomes unavailable", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ available: false }));
    sender.sync(ready({ available: true }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS * 2);
    expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
      shown: "balanced",
      calls: [],
    });
  });

  it("AC-214: drops a pending value when the option list no longer contains it", () => {
    const { sender, send } = setup();
    sender.choose("max_plus");
    sender.sync(ready({ options: ["quiet", "balanced", "turbo"] }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS * 2);
    expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
      shown: "balanced",
      calls: [],
    });
  });
});

describe("external device change (AC-213)", () => {
  it("AC-213: shows the pending value although the device value changes meanwhile", () => {
    const { sender } = setup();
    sender.choose("turbo");
    sender.sync(ready({ device: "max" }));
    expect(sender.shown).toBe("turbo");
  });

  it("AC-213: sends the pending value once when it differs from the new device value", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ device: "max" }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-213: sends nothing when the device meanwhile reaches the pending value", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ device: "turbo" }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-213: shows the new device value at once when nothing is pending", () => {
    const { sender } = setup();
    sender.sync(ready({ device: "max" }));
    expect(sender.shown).toBe("max");
  });

  it("AC-213: follows the device again after the pending value was sent and the call returned", async () => {
    const { sender } = setup();
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    sender.sync(ready({ device: "max" }));
    expect(sender.shown).toBe("max");
  });
});

describe("in-flight call and errors (AC-212)", () => {
  it("AC-212: keeps showing the sent value while the call is on its way", () => {
    const { sender, send } = setup();
    send.mockReturnValue(new Promise<void>(() => {}));
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(sender.shown).toBe("turbo");
  });

  it("AC-212: follows the device value after the call returned, even when it differs", async () => {
    const { sender } = setup();
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    expect(sender.shown).toBe("balanced");
  });

  it("AC-212: shows no error after a successful call", async () => {
    const { sender } = setup();
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    expect(sender.error).toBe(false);
  });

  it("AC-212: reports an error and shows the device value when the call fails", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    expect({ error: sender.error, shown: sender.shown }).toEqual({
      error: true,
      shown: "balanced",
    });
  });

  it("AC-212: asks the host to render when the call fails", async () => {
    const { sender, send, host } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    host.requestUpdate.mockClear();
    await vi.advanceTimersByTimeAsync(0);
    expect(host.requestUpdate).toHaveBeenCalled();
  });

  it("AC-212: does not retry a failed call", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS * 10);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("AC-212: reports an error when the entity becomes unavailable while the call is on its way", () => {
    const { sender, send } = setup();
    send.mockReturnValue(new Promise<void>(() => {}));
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    sender.sync(ready({ available: false }));
    expect({ error: sender.error, shown: sender.shown }).toEqual({
      error: true,
      shown: "balanced",
    });
  });

  it("AC-212: keeps the error until the user chooses again", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    sender.sync(ready());
    expect(sender.error).toBe(true);
    sender.choose("max");
    expect(sender.error).toBe(false);
  });

  it("AC-212: forgets the error on clearError", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    sender.clearError();
    expect(sender.error).toBe(false);
  });

  it("AC-212: ignores the late failure of an older call after the user chose again", async () => {
    const { sender, send } = setup();
    let rejectFirst: (reason: Error) => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectFirst = reject;
        }),
    );
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    sender.choose("max");
    rejectFirst(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect({ error: sender.error, shown: sender.shown }).toEqual({ error: false, shown: "max" });
  });

  it("AC-213: sends the device value again when the user returns to it while an older call is running", () => {
    const { sender, send } = setup();
    send.mockReturnValueOnce(new Promise<void>(() => {}));
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    sender.choose("balanced");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect(send.mock.calls).toEqual([["turbo"], ["balanced"]]);
  });

  it("AC-212: shows no error when an older call fails after the newer one was sent", async () => {
    const { sender, send } = setup();
    let rejectFirst: (reason: Error) => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectFirst = reject;
        }),
    );
    send.mockReturnValueOnce(new Promise<void>(() => {}));
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    sender.choose("max");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    rejectFirst(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect({ error: sender.error, shown: sender.shown }).toEqual({ error: false, shown: "max" });
  });

  it("AC-212: keeps showing the newer value when an older call succeeds while the newer one runs", async () => {
    const { sender, send } = setup();
    let resolveFirst: () => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    send.mockReturnValueOnce(new Promise<void>(() => {}));
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    sender.choose("max");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    resolveFirst();
    await vi.advanceTimersByTimeAsync(0);
    expect(sender.shown).toBe("max");
  });
});

describe("reset: entity change (review 16e, AC-215, AC-212)", () => {
  /** A sender with a call in flight that the test can fail later. */
  async function inFlightSender() {
    const { sender, send } = setup();
    let rejectCall: (error: Error) => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectCall = reject;
        }),
    );
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    return { sender, send, rejectCall: (error: Error) => rejectCall(error) };
  }

  it("AC-215: shows the device value of the new entity instead of the running call's value", async () => {
    const { sender } = await inFlightSender();
    sender.reset();
    sender.sync(ready({ device: "max" }));
    expect(sender.shown).toBe("max");
  });

  it("AC-212: shows no error when the call of the former entity fails after the reset", async () => {
    const { sender, rejectCall } = await inFlightSender();
    sender.reset();
    sender.sync(ready({ device: "max" }));
    rejectCall(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sender.error).toBe(false);
  });

  it("AC-215: drops a pending value and its timer on reset", async () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.reset();
    await vi.advanceTimersByTimeAsync(5000);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-212: clears an existing error on reset", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("denied"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    sender.reset();
    expect(sender.error).toBe(false);
  });
});

describe("only filtered options are sent (review 16e, AC-220)", () => {
  it.each(["off", "smart_mode", "custom"])(
    "AC-220: never sends %s even when the synced options contain it",
    async (pseudo) => {
      const { sender, send } = setup({ options: [...OPTIONS, pseudo] });
      sender.choose(pseudo);
      await vi.advanceTimersByTimeAsync(5000);
      expect(send).not.toHaveBeenCalled();
    },
  );
});

describe("lock run (v0.4.1, ADR 0006 Y-2, AC-228, AC-230)", () => {
  /** A sender with a call in flight (value turbo) that the test settles later. */
  async function inFlightSender() {
    const { sender, send } = setup();
    let rejectCall: (error: Error) => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectCall = reject;
        }),
    );
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    return { sender, send, rejectCall: (error: Error) => rejectCall(error) };
  }

  it("AC-228: ignores a choice while the lock is run", () => {
    const { sender, send } = setup({ lock: "run" });
    sender.choose("turbo");
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
      shown: "balanced",
      calls: [],
    });
  });

  it("AC-230: drops a pending value without sending when the run begins", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    sender.sync(ready({ lock: "run" }));
    vi.advanceTimersByTime(STRENGTH_SEND_DELAY_MS);
    expect({ shown: sender.shown, calls: send.mock.calls }).toEqual({
      shown: "balanced",
      calls: [],
    });
  });

  it("AC-212: keeps an error when the lock becomes run", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("boom"));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    sender.sync(ready({ lock: "run" }));
    expect(sender.error).toBe(true);
  });

  it("AC-212: keeps the running call when the lock becomes run (shown value stays)", async () => {
    const { sender } = await inFlightSender();
    sender.sync(ready({ lock: "run" }));
    expect(sender.shown).toBe("turbo");
  });

  it("AC-212: shows the error when the call that was running at the start of the run fails", async () => {
    const { sender, rejectCall } = await inFlightSender();
    sender.sync(ready({ lock: "run" }));
    rejectCall(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sender.error).toBe(true);
  });

  it("AC-228: lets a choice through again when the lock returns to null", async () => {
    const { sender, send } = setup({ lock: "run" });
    sender.sync(ready({ lock: null }));
    sender.choose("turbo");
    await vi.advanceTimersByTimeAsync(STRENGTH_SEND_DELAY_MS);
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-219: the lock mode still forgets the running call and the error", async () => {
    const { sender, rejectCall } = await inFlightSender();
    sender.sync(ready({ lock: "mode" }));
    rejectCall(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
    expect([sender.shown, sender.error]).toEqual(["balanced", false]);
  });
});

describe("flushNow (v0.4.1, AC-230)", () => {
  it("AC-230: sends the pending value at once", () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    void sender.flushNow();
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-230: stays unresolved until the call has returned", async () => {
    const { sender, send } = setup();
    let finish: () => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    sender.choose("turbo");
    let settled = false;
    void sender.flushNow().then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    const beforeReturn = settled;
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect([beforeReturn, settled]).toEqual([false, true]);
  });

  it("AC-230: sends the value exactly once (the delay ends without a second call)", async () => {
    const { sender, send } = setup();
    sender.choose("turbo");
    await sender.flushNow();
    await vi.advanceTimersByTimeAsync(5000);
    expect(send.mock.calls).toEqual([["turbo"]]);
  });

  it("AC-230: sends nothing when the pending value equals the device value", async () => {
    const { sender, send } = setup();
    sender.choose("balanced");
    await sender.flushNow();
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-230: resolves at once without a pending value", async () => {
    const { sender, send } = setup();
    await sender.flushNow();
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-212: sets the error when the call fails and still resolves", async () => {
    const { sender, send } = setup();
    send.mockRejectedValueOnce(new Error("denied"));
    sender.choose("turbo");
    await sender.flushNow();
    expect(sender.error).toBe(true);
  });

  it("AC-230: shows the device value again after the call returned", async () => {
    const { sender } = setup();
    sender.choose("turbo");
    await sender.flushNow();
    expect(sender.shown).toBe("balanced");
  });

  it("AC-230: stays unresolved while a call with the same value is still open (no second call)", async () => {
    const { sender, send } = setup();
    let finish: () => void = () => {};
    send.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    sender.choose("turbo");
    sender.flush();
    sender.choose("turbo");
    let settled = false;
    void sender.flushNow().then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    const beforeReturn = settled;
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect([beforeReturn, settled, send.mock.calls]).toEqual([false, true, [["turbo"]]]);
  });
});
