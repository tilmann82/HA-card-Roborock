import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import { hassForMode, vacuumStartCalls } from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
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
