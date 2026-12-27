import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred, hassForControls, withVacuumState } from "./controls-fixtures";
import "./index";
import { byRole, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Card level of AC-181 (v0.3.4): after "Start" without a state change the hint "Keine Rückmeldung vom
 * Gerät" (AC-90) appears only after 90 s; the waiting state stays until then and ends when the robot
 * changes its state (measured on the device: 33 s). Pause keeps the 20 s limit.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const button = (root: ParentNode, name: RegExp): HTMLElement | undefined =>
  byRole(root, "button").find((b) => name.test(nameOf(b))) as HTMLElement | undefined;
const alertText = (root: ParentNode): string =>
  (byRole(root, "alert")[0]?.textContent ?? "").trim();
const busy = (root: ParentNode) => queryAllDeep(root, '[aria-busy="true"]');

async function advance(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

async function pressed(state: "docked" | "cleaning", name: RegExp) {
  const call = deferred();
  const base: ControlsHass = hassForControls({
    vacuum_state: state,
    status: state,
    callService: () => call.promise,
  });
  const m = await mountCard(base);
  button(m.root, name)?.click();
  await vi.advanceTimersByTimeAsync(0);
  await settle(m.card);
  call.resolve({ context: {} });
  await vi.advanceTimersByTimeAsync(0);
  expect(busy(m.root).length).toBeGreaterThan(0); // precondition: waiting
  return { base, ...m };
}

describe("card: wait after start (AC-181, AC-90)", () => {
  it("AC-181: shows no 'Keine Rückmeldung' alert 25 seconds after start without a state change", async () => {
    const { card, root } = await pressed("docked", /^alle räume reinigen/i);

    await advance(card, 25_000);

    expect(alertText(root)).toBe("");
  });

  it("AC-181: keeps the waiting state 25 seconds after start", async () => {
    const { card, root } = await pressed("docked", /^alle räume reinigen/i);

    await advance(card, 25_000);

    expect(busy(root).length).toBeGreaterThan(0);
  });

  it("AC-181: shows no alert and no waiting state after a state change at 33 seconds", async () => {
    const { card, root, base, update } = await pressed("docked", /^alle räume reinigen/i);
    await advance(card, 33_000);
    const waitingAt33 = [alertText(root), busy(root).length > 0];

    await update(withVacuumState(base, "cleaning"));
    await advance(card, 120_000);

    expect([waitingAt33, [alertText(root), busy(root).length]]).toEqual([
      ["", true],
      ["", 0],
    ]);
  });

  it("AC-90: shows 'Keine Rückmeldung' 90 seconds after start without a state change", async () => {
    const { card, root } = await pressed("docked", /^alle räume reinigen/i);

    await advance(card, 90_000);

    expect(alertText(root)).toMatch(/keine Rückmeldung/i);
  });

  it("AC-90: shows no alert just before 90 seconds after start", async () => {
    const { card, root } = await pressed("docked", /^alle räume reinigen/i);

    await advance(card, 89_999);

    expect(alertText(root)).toBe("");
  });

  it("AC-181: pause still shows the 'Keine Rückmeldung' alert after 20 seconds", async () => {
    const { card, root } = await pressed("cleaning", /^pause/i);

    await advance(card, 20_000);

    expect(alertText(root)).toMatch(/keine Rückmeldung/i);
  });
});
