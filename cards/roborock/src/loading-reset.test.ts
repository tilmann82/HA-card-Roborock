import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import { deepText, mountCard, queryAllDeep, settle } from "./test-dom";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const busy = (root: ParentNode) => queryAllDeep(root, '[aria-busy="true"]');

/** Mounts without hass, lets the 10 s loading limit expire, then feeds a broken config. */
async function expiredThenBrokenConfig() {
  const m = await mountCard(undefined);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(deepText(m.root)).toMatch(/nicht verfügbar/i); // precondition: the limit expired
  expect(() => m.card.setConfig({ type: "custom:roborock-card" })).toThrow(/entity/);
  return m;
}

describe("loading timer reset on configuration error (Review Inkrement 3, AC-88, AC-89)", () => {
  it("AC-88: shows the loading placeholder again after a corrected config without state", async () => {
    const m = await expiredThenBrokenConfig();
    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await settle(m.card);
    expect(busy(m.root)).toHaveLength(1);
  });

  it("AC-88: does not show unavailable right after a corrected config without state", async () => {
    const m = await expiredThenBrokenConfig();
    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await settle(m.card);
    expect(deepText(m.root)).not.toMatch(/nicht verfügbar/i);
  });

  it("AC-89: counts the 10 seconds anew after the corrected config", async () => {
    const m = await expiredThenBrokenConfig();
    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await settle(m.card);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(busy(m.root)).toHaveLength(1);
  });

  it("AC-89: switches to unavailable 10 seconds after the corrected config", async () => {
    const m = await expiredThenBrokenConfig();
    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await settle(m.card);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(deepText(m.root)).toMatch(/nicht verfügbar/i);
  });
});
