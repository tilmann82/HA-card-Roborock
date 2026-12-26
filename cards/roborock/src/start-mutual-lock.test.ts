import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { hassForJob, JOB_ID, setValueCalls } from "./job-fixtures";
import { hassForMode, vacuumStartCalls } from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import { HISTORY_HALLWAY, hassForRunCard, LIVE_HALLWAY, withRunLive } from "./run-card-fixtures";
import { T } from "./run-fixtures";
import { byRole, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * AC-127 (second part): while one start call (room start or control start) is still pending, both
 * start buttons are aria-disabled="true" and pressing the other one sends nothing. Without helpers.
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

const roomStart = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;
const controlStart = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".controls button").find((b) =>
    /^(start|fortsetzen|resume)/i.test(nameOf(b)),
  ) as HTMLElement | undefined;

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

describe("AC-127: both start buttons are locked while one start call is pending", () => {
  it("AC-127: locks the control start while the room start call is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    roomStart(m.root)?.click();
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);

    expect(isAriaDisabled(controlStart(m.root))).toBe(true);
  });

  it("AC-127: a click on the control start sends no vacuum.start while the room start is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    roomStart(m.root)?.click();
    await flush(m.card);

    controlStart(m.root)?.click();
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: locks the room start while the control start call is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    await selectKitchen(m);
    controlStart(m.root)?.click();
    await flush(m.card);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);

    expect(isAriaDisabled(roomStart(m.root))).toBe(true);
  });

  it("AC-127: a click on the room start sends no app_segment_clean while the control start is pending", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    await selectKitchen(m);
    controlStart(m.root)?.click();
    await flush(m.card);

    roomStart(m.root)?.click();
    await flush(m.card);

    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: unlocks the control start after the room start call has succeeded", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    roomStart(m.root)?.click();
    await flush(m.card);
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(isAriaDisabled(controlStart(m.root))).toBe(false);
  });

  it("AC-127: unlocks the control start after the room start call has failed", async () => {
    const slow = deferred();
    const m = await mountPlain({ sendCommand: () => slow.promise });
    await selectKitchen(m);
    roomStart(m.root)?.click();
    await flush(m.card);
    slow.reject(new Error("boom"));
    await flush(m.card);

    expect(isAriaDisabled(controlStart(m.root))).toBe(false);
  });

  it("AC-127: unlocks the room start after the control start call has failed", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    await selectKitchen(m);
    controlStart(m.root)?.click();
    await flush(m.card);
    slow.reject(new Error("boom"));
    await flush(m.card);

    expect(isAriaDisabled(roomStart(m.root))).toBe(false);
  });

  it("AC-127: unlocks the room start after the control start call has succeeded", async () => {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    await selectKitchen(m);
    controlStart(m.root)?.click();
    await flush(m.card);
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(isAriaDisabled(roomStart(m.root))).toBe(false);
  });
});

describe("AC-127: the room start stays locked while the control start call runs, whatever happens to the wait", () => {
  // AC-181 (v0.3.4): the control start waits 90 s for a state change.
  const ACTION_TIMEOUT = 90_000;

  async function pendingControlStart() {
    const slow = deferred();
    const m = await mountPlain({ vacuumStart: () => slow.promise });
    await selectKitchen(m);
    controlStart(m.root)?.click();
    await flush(m.card);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
    return { m, slow };
  }

  it("AC-127: keeps the room start locked when the action timeout ends the wait during the call", async () => {
    const { m } = await pendingControlStart();

    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
    await settle(m.card);

    expect(isAriaDisabled(roomStart(m.root))).toBe(true);
  });

  it("AC-127: sends no app_segment_clean when the action timeout ended the wait during the call", async () => {
    const { m } = await pendingControlStart();
    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
    await settle(m.card);

    roomStart(m.root)?.click();
    await flush(m.card);

    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: keeps the room start locked when a vacuum state change ends the wait during the call", async () => {
    const { m } = await pendingControlStart();

    await m.update(withVacuumState(m.hass, "idle"));
    await flush(m.card);

    expect(isAriaDisabled(roomStart(m.root))).toBe(true);
  });

  it("AC-127: sends no app_segment_clean when a vacuum state change ended the wait during the call", async () => {
    const { m } = await pendingControlStart();
    await m.update(withVacuumState(m.hass, "idle"));
    await flush(m.card);

    roomStart(m.root)?.click();
    await flush(m.card);

    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: unlocks the room start once the call returned after the wait had already ended", async () => {
    const { m, slow } = await pendingControlStart();
    await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
    await settle(m.card);
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(isAriaDisabled(roomStart(m.root))).toBe(false);
  });
});

describe("AC-127: start lock with the job helper and the stop dialog", () => {
  it("AC-127: locks the control start while the job is being written for a room start", async () => {
    const write = deferred();
    const hass = hassForJob({ setValue: () => write.promise });
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    const m = { hass, ...mounted };
    await selectKitchen(m);
    roomStart(m.root)?.click();
    await flush(m.card);
    expect(setValueCalls(hass)).toHaveLength(1);

    expect(isAriaDisabled(controlStart(m.root))).toBe(true);
  });

  it("AC-127: a click on the control start sends no vacuum.start while the job is being written", async () => {
    const write = deferred();
    const hass = hassForJob({ setValue: () => write.promise });
    const mounted = await mountCard(hass, { job_helper: JOB_ID });
    await flush(mounted.card);
    const m = { hass, ...mounted };
    await selectKitchen(m);
    roomStart(m.root)?.click();
    await flush(m.card);

    controlStart(m.root)?.click();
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
      controlStart(mounted.root)?.click();
      await flush(mounted.card);
      dialogStartAll(mounted.root)?.click();
      await flush(mounted.card);
      return { hass, ...mounted };
    }

    it("AC-127: sends vacuum.start once from the dialog (precondition)", async () => {
      const m = await dialogStartPending();
      expect(vacuumStartCalls(m.hass)).toHaveLength(1);
    });

    it("AC-127: locks the room start while the start from the dialog is pending", async () => {
      const m = await dialogStartPending();
      expect(isAriaDisabled(roomStart(m.root))).toBe(true);
    });

    it("AC-127: a click on the room start sends no app_segment_clean while the start from the dialog is pending", async () => {
      const m = await dialogStartPending();
      (queryAllDeep(m.root, ".rooms .room-chip")[0] as HTMLElement | undefined)?.click();
      await flush(m.card);
      expect(roomStart(m.root)).toBeDefined();

      roomStart(m.root)?.click();
      await flush(m.card);

      expect(sendCommandCalls(m.hass)).toHaveLength(0);
    });
  });
});
