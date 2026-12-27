import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { hassForJob, JOB_ID, setValueCalls } from "./job-fixtures";
import { hassForMode, vacuumStartCalls } from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import { HISTORY_HALLWAY, hassForRunCard, LIVE_HALLWAY, withRunLive } from "./run-card-fixtures";
import { T } from "./run-fixtures";
import { mountCard, queryAllDeep, settle, startButton } from "./test-dom";

/*
 * AC-127 (second part), v0.4.0 (ADR 0006 X-1): there is one start button for both start paths. While
 * one start call (room start, start without a selection or start from the dialog) is still pending, the
 * button is aria-disabled="true" and pressing it sends nothing. Without helpers unless noted.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const setNow = (seconds: number): void => {
  vi.setSystemTime(new Date(seconds * 1000));
};

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const isAriaDisabled = (el: Element | undefined): boolean =>
  el?.getAttribute("aria-disabled") === "true";

async function mountPlain(options: Parameters<typeof hassForMode>[0]) {
  const hass = hassForMode(options);
  const mounted = await mountCard(hass, {});
  await flush(mounted.card);
  return { hass, ...mounted };
}

async function selectKitchen(m: Awaited<ReturnType<typeof mountPlain>>): Promise<void> {
  const chip = queryAllDeep(m.root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === "Küche",
  ) as HTMLElement | undefined;
  chip?.click();
  await flush(m.card);
}

describe("AC-127: the start button is locked while one start call is pending", () => {
  it("AC-127: locks the button while the room start call is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);

    expect(isAriaDisabled(startButton(m.root))).toBe(true);
  });

  it("AC-127: a second press sends no vacuum.start while the room start is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);

    startButton(m.root)?.click();
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: locks the button while the start without a selection is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    startButton(m.root)?.click();
    await flush(m.card);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);

    expect(isAriaDisabled(startButton(m.root))).toBe(true);
  });

  it("AC-127: a second press sends no app_segment_clean while the start without a selection is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    startButton(m.root)?.click();
    await flush(m.card);

    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);

    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: unlocks the button after the room start call has failed", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);
    slow.reject(new Error("boom"));
    await flush(m.card);

    expect(isAriaDisabled(startButton(m.root))).toBe(false);
  });

  it("AC-127: unlocks the button after the call of the start without a selection has failed", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    startButton(m.root)?.click();
    await flush(m.card);
    slow.reject(new Error("boom"));
    await flush(m.card);

    expect(isAriaDisabled(startButton(m.root))).toBe(false);
  });

  it("AC-189: keeps the button locked after the room start call has succeeded until the state changes", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(isAriaDisabled(startButton(m.root))).toBe(true);
  });

  it("AC-189: unlocks the button once the robot reports a new state after the room start", async () => {
    const m = await mountPlain({});
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);
    await m.update(withVacuumState(m.hass, "cleaning"));
    await flush(m.card);

    expect(isAriaDisabled(startButton(m.root))).toBe(false);
  });
});

describe("AC-127: the button stays locked while the start call runs, whatever happens to the wait", () => {
  // AC-181 (v0.3.4, v0.4.0): the start waits 90 s for a state change, for both start paths.
  const ACTION_TIMEOUT = 90_000;

  async function pendingStart(withRooms: boolean) {
    const slow = deferred();
    const m = await mountPlain(
      withRooms ? { sendCommand: () => slow.promise } : { vacuumStart: () => slow.promise },
    );
    if (withRooms) await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);
    expect(vacuumStartCalls(m.hass).length + sendCommandCalls(m.hass).length).toBe(1);
    return { m, slow };
  }

  it.each([
    ["room start", true],
    ["start without a selection", false],
  ])(
    "AC-127: keeps the button locked when the timeout ends the wait during the %s call",
    async (_name, withRooms) => {
      const { m } = await pendingStart(withRooms);

      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
      await settle(m.card);

      expect(isAriaDisabled(startButton(m.root))).toBe(true);
    },
  );

  it.each([
    ["room start", true],
    ["start without a selection", false],
  ])(
    "AC-127: keeps the button locked when a state change ends the wait during the %s call",
    async (_name, withRooms) => {
      const { m } = await pendingStart(withRooms);

      await m.update(withVacuumState(m.hass, "idle"));
      await flush(m.card);

      expect(isAriaDisabled(startButton(m.root))).toBe(true);
    },
  );

  it("AC-127: sends nothing more when the button is pressed after the timeout ended the wait during the call", async () => {
    const { m } = await pendingStart(false);
    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
    await settle(m.card);

    startButton(m.root)?.click();
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-127: unlocks the button once the call returned after the wait had already ended", async () => {
    const { m, slow } = await pendingStart(false);
    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
    await settle(m.card);
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(isAriaDisabled(startButton(m.root))).toBe(false);
  });
});

describe("AC-127: start lock with the job helper and the stop dialog", () => {
  it("AC-127: locks the button while the job is being written for a room start", async () => {
    const write = deferred();
    const hass = hassForJob({ setValue: () => write.promise });
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    const m = { hass, ...mounted };
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);
    expect(setValueCalls(hass)).toHaveLength(1);

    expect(isAriaDisabled(startButton(m.root))).toBe(true);
  });

  it("AC-127: a second press sends no vacuum.start while the job is being written", async () => {
    const write = deferred();
    const hass = hassForJob({ setValue: () => write.promise });
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    const m = { hass, ...mounted };
    await selectKitchen(m);
    startButton(m.root)?.click();
    await flush(m.card);

    startButton(m.root)?.click();
    await flush(m.card);

    expect(vacuumStartCalls(hass)).toHaveLength(0);
  });

  describe("start from the stop dialog (AC-119)", () => {
    const dialogStartAll = (root: ParentNode): HTMLElement | undefined =>
      queryAllDeep(root, "dialog button").find((b) => nameOf(b) === "Ganze Reinigung starten") as
        | HTMLElement
        | undefined;

    async function dialogStartPending() {
      const slow = deferred();
      setNow(T + 110);
      const hass = hassForRunCard(LIVE_HALLWAY, HISTORY_HALLWAY, {
        vacuumStart: () => slow.promise,
      });
      const mounted = await mountCard(hass, { job_helper: JOB_ID });
      await flush(mounted.card);
      let current: ControlsHass = hass;
      setNow(T + 121);
      current = withRunLive(current, { vacuum: ["idle", T + 120], status: ["idle", T + 120] });
      await mounted.update(current);
      await flush(mounted.card);
      startButton(mounted.root)?.click();
      await flush(mounted.card);
      dialogStartAll(mounted.root)?.click();
      await flush(mounted.card);
      return { hass, ...mounted };
    }

    it("AC-127: sends vacuum.start once from the dialog (precondition)", async () => {
      const m = await dialogStartPending();
      expect(vacuumStartCalls(m.hass)).toHaveLength(1);
    });

    it("AC-127: locks the start button while the start from the dialog is pending", async () => {
      const m = await dialogStartPending();
      expect(isAriaDisabled(startButton(m.root))).toBe(true);
    });

    it("AC-127: a press on the start button sends nothing while the start from the dialog is pending", async () => {
      const m = await dialogStartPending();

      startButton(m.root)?.click();
      await flush(m.card);

      expect([sendCommandCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 1]);
    });
  });
});
