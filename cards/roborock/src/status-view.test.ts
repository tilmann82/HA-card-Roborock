import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import {
  addUnassignedDeviceEntities,
  hassForStatusView,
  withRegistryScanCounter,
} from "./status-fixtures";
import { byRole, deepText, mountCard, queryAllDeep } from "./test-dom";
import type { Hass } from "./types";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const enabledButtons = (root: ParentNode) =>
  byRole(root, "button").filter((b) => !b.hasAttribute("disabled") && b.ariaDisabled !== "true");

const busy = (root: ParentNode) => queryAllDeep(root, '[aria-busy="true"]');

describe("status view: ready (AC-9)", () => {
  it("AC-9: shows the localized status", async () => {
    const { root } = await mountCard(hassForStatusView({ status: "cleaning" }));
    expect(deepText(root)).toContain("Reinigt");
  });

  it("AC-9: shows the battery in percent with a label", async () => {
    const { root } = await mountCard(hassForStatusView({ battery: "82" }));
    expect(deepText(root)).toMatch(/Akku\s*82\s?%/);
  });

  it("AC-9: shows the progress in percent with a label", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: "46" }));
    expect(deepText(root)).toMatch(/Fortschritt\s*46\s?%/);
  });

  it("AC-9: exposes the progress as progressbar with its value", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: "46" }));
    const bar = byRole(root, "progressbar")[0];
    expect([
      bar?.getAttribute("aria-valuenow"),
      bar?.getAttribute("aria-valuemin"),
      bar?.getAttribute("aria-valuemax"),
    ]).toEqual(["46", "0", "100"]);
  });

  it("AC-9: gives the progressbar an accessible name", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: "46" }));
    expect(byRole(root, "progressbar")[0]?.getAttribute("aria-label")).toBeTruthy();
  });

  it("AC-9: uses English labels when hass.language is en", async () => {
    const { root } = await mountCard(hassForStatusView({ language: "en", localized: false }));
    expect(deepText(root)).toMatch(/Battery\s*82\s?%/);
  });

  it("AC-9: makes an untranslated status readable instead of showing the raw value", async () => {
    const { root } = await mountCard(
      hassForStatusView({ status: "segment_cleaning", localized: false }),
    );
    expect(deepText(root)).toContain("Segment cleaning");
  });

  it("AC-9: is not marked busy once content is shown", async () => {
    const { root } = await mountCard(hassForStatusView());
    expect(busy(root)).toHaveLength(0);
  });

  it("AC-9: updates the shown status when hass changes", async () => {
    const m = await mountCard(hassForStatusView({ status: "cleaning" }));
    await m.update(hassForStatusView({ status: "docked" }));
    expect(deepText(m.root)).toContain("Angedockt");
  });
});

describe("status view: error banner (AC-10)", () => {
  it("AC-10: shows the error text in an alert", async () => {
    const { root } = await mountCard(hassForStatusView({ error: "main_brush_jammed" }));
    expect(byRole(root, "alert").map((a) => deepText(a))).toEqual([
      expect.stringContaining("Hauptbürste blockiert"),
    ]);
  });

  it("AC-10: renders no error area when the sensor reports no error", async () => {
    const { root } = await mountCard(hassForStatusView({ error: "none" }));
    expect(byRole(root, "alert")).toHaveLength(0);
  });

  it("AC-10: renders no error text when the sensor reports no error", async () => {
    const { root } = await mountCard(hassForStatusView({ error: "none" }));
    expect(deepText(root)).not.toContain("Kein Fehler");
  });

  it("AC-10: renders no error area when the error sensor is unknown", async () => {
    const { root } = await mountCard(hassForStatusView({ error: "unknown" }));
    expect(byRole(root, "alert")).toHaveLength(0);
  });

  it("AC-10: removes the error area when the error clears", async () => {
    const m = await mountCard(hassForStatusView({ error: "main_brush_jammed" }));
    await m.update(hassForStatusView({ error: "none" }));
    expect(byRole(m.root, "alert")).toHaveLength(0);
  });
});

describe("status view: unknown values and missing roles (AC-18)", () => {
  it("AC-18: shows a dash for an unknown battery", async () => {
    const { root } = await mountCard(hassForStatusView({ battery: "unknown" }));
    expect(deepText(root)).toMatch(/Akku\s*–/);
  });

  it("AC-18: never shows the word unknown to the user", async () => {
    const { root } = await mountCard(
      hassForStatusView({ battery: "unknown", progress: "unknown", status: "unknown" }),
    );
    expect(deepText(root)).not.toMatch(/unknown/i);
  });

  it("AC-18: exposes no progressbar with a value when the progress is unknown", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: "unavailable" }));
    expect(byRole(root, "progressbar").filter((b) => b.hasAttribute("aria-valuenow"))).toEqual([]);
  });

  it("AC-18: omits only the progress area when the progress sensor does not exist", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: null }));
    expect([byRole(root, "progressbar").length, /Fortschritt/.test(deepText(root))]).toEqual([
      0,
      false,
    ]);
  });

  it("AC-18: keeps status and battery when the progress sensor does not exist", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: null }));
    expect(deepText(root)).toMatch(/Reinigt.*Akku\s*82\s?%|Akku\s*82\s?%.*Reinigt/);
  });

  it("AC-18: treats an out-of-range progress as unknown", async () => {
    const { root } = await mountCard(hassForStatusView({ progress: "150" }));
    expect(deepText(root)).not.toContain("150");
  });
});

describe("status view: loading (AC-88)", () => {
  it("AC-88: shows a placeholder marked aria-busy without hass", async () => {
    const { root } = await mountCard(undefined);
    expect(busy(root)).toHaveLength(1);
  });

  it("AC-88: announces the loading state through a status region with text", async () => {
    const { root } = await mountCard(undefined);
    const regions = byRole(root, "status");
    expect([regions.length, deepText(regions[0] as Element).length > 0]).toEqual([1, true]);
  });

  it("AC-88: shows no error message while loading", async () => {
    const { root } = await mountCard(undefined);
    expect(byRole(root, "alert")).toHaveLength(0);
  });

  it("AC-88: does not claim to be unavailable while loading", async () => {
    const { root } = await mountCard(undefined);
    expect(deepText(root)).not.toMatch(/nicht verfügbar|unavailable/i);
  });

  it("AC-88: offers no control actions while loading", async () => {
    const { root } = await mountCard(undefined);
    expect(byRole(root, "button")).toHaveLength(0);
  });

  it("AC-88: shows the placeholder while hass has no states yet", async () => {
    const { root } = await mountCard({ states: {}, entities: {}, devices: {} } satisfies Hass);
    expect(busy(root)).toHaveLength(1);
  });

  it("AC-88: shows no configuration error while hass has no states yet", async () => {
    const { root } = await mountCard({ states: {}, entities: {}, devices: {} } satisfies Hass);
    expect(deepText(root)).not.toContain("vacuum.robert");
  });

  it("AC-88: shows the placeholder while the registry knows the vacuum but its state is missing", async () => {
    const hass = hassForStatusView();
    delete hass.states["vacuum.robert"];
    const { root } = await mountCard(hass);
    expect(busy(root)).toHaveLength(1);
  });

  it("AC-88: replaces the placeholder by the content when the state arrives", async () => {
    const m = await mountCard(undefined);
    await m.update(hassForStatusView());
    expect([busy(m.root).length, deepText(m.root).includes("Reinigt")]).toEqual([0, true]);
  });
});

describe("status view: unavailable (AC-17)", () => {
  it("AC-17: shows the unavailable state immediately when the vacuum is unavailable", async () => {
    const { root } = await mountCard(hassForStatusView({ vacuum_state: "unavailable" }));
    expect(deepText(root)).toMatch(/nicht verfügbar/i);
  });

  it("AC-17: states unavailability in English when hass.language is en", async () => {
    const { root } = await mountCard(
      hassForStatusView({ vacuum_state: "unavailable", language: "en", localized: false }),
    );
    expect(deepText(root)).toMatch(/not available|unavailable/i);
  });

  it("AC-17: shows no loading marker when the vacuum is unavailable", async () => {
    const { root } = await mountCard(hassForStatusView({ vacuum_state: "unavailable" }));
    expect(busy(root)).toHaveLength(0);
  });

  it("AC-17: leaves no enabled control action when the vacuum is unavailable", async () => {
    const { root } = await mountCard(hassForStatusView({ vacuum_state: "unavailable" }));
    expect(enabledButtons(root)).toHaveLength(0);
  });

  it("AC-17: keeps the last known battery value visible", async () => {
    const { root } = await mountCard(
      hassForStatusView({ vacuum_state: "unavailable", battery: "64" }),
    );
    expect(deepText(root)).toMatch(/Akku\s*64\s?%/);
  });

  it("AC-17: does not show an error banner for plain unavailability", async () => {
    const { root } = await mountCard(hassForStatusView({ vacuum_state: "unavailable" }));
    expect(byRole(root, "alert")).toHaveLength(0);
  });

  it("AC-17: returns to the regular content when the vacuum is available again", async () => {
    const m = await mountCard(hassForStatusView({ vacuum_state: "unavailable" }));
    await m.update(hassForStatusView());
    expect(deepText(m.root)).not.toMatch(/nicht verfügbar/i);
  });
});

describe("status view: loading timeout (AC-89)", () => {
  it("AC-89: still shows the placeholder just before 10 seconds", async () => {
    const { root } = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(busy(root)).toHaveLength(1);
  });

  it("AC-89: switches to the unavailable state after 10 seconds", async () => {
    const { root } = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(deepText(root)).toMatch(/nicht verfügbar/i);
  });

  it("AC-89: removes the loading marker after the timeout", async () => {
    const { root } = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(busy(root)).toHaveLength(0);
  });

  it("AC-89: leaves no enabled control action after the timeout", async () => {
    const { root } = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(enabledButtons(root)).toHaveLength(0);
  });

  it("AC-89: shows the regular content without reload when the state arrives later", async () => {
    const m = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    await m.update(hassForStatusView());
    expect(deepText(m.root)).toContain("Reinigt");
  });

  it("AC-89: no longer shows unavailable once the state has arrived late", async () => {
    const m = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    await m.update(hassForStatusView());
    expect(deepText(m.root)).not.toMatch(/nicht verfügbar/i);
  });

  it("AC-89: stays on the content when the state arrived before the timeout", async () => {
    const m = await mountCard(undefined);
    await vi.advanceTimersByTimeAsync(5_000);
    await m.update(hassForStatusView());
    await vi.advanceTimersByTimeAsync(20_000);
    expect(deepText(m.root)).toContain("Reinigt");
  });

  it("AC-89: counts the 10 seconds also when hass is present but the vacuum state is missing", async () => {
    const hass = hassForStatusView();
    delete hass.states["vacuum.robert"];
    const { root } = await mountCard(hass);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(deepText(root)).toMatch(/nicht verfügbar/i);
  });
});

describe("status view: registry not loaded yet (AC-88)", () => {
  const statesOnly = (): Hass => ({ ...hassForStatusView(), entities: {}, devices: {} });

  it("AC-88: shows the placeholder when states exist but the registry is still empty", async () => {
    const { root } = await mountCard(statesOnly());
    expect(busy(root)).toHaveLength(1);
  });

  it("AC-88: shows no configuration error when states exist but the registry is still empty", async () => {
    const { root } = await mountCard(statesOnly());
    expect(deepText(root)).not.toContain("vacuum.robert");
  });

  it("AC-88: shows the content once the registry arrives after the states", async () => {
    const m = await mountCard(statesOnly());
    await m.update(hassForStatusView());
    expect([busy(m.root).length, deepText(m.root).includes("Reinigt")]).toEqual([0, true]);
  });

  it("AC-88: shows no configuration error for a vacuum with a state but without registry entry", async () => {
    const hass = hassForStatusView();
    delete hass.entities?.["vacuum.robert"];
    const { root } = await mountCard(hass);
    expect([
      byRole(root, "alert").length,
      deepText(root).includes("Entität nicht gefunden"),
      deepText(root).includes("Reinigt"),
    ]).toEqual([0, false, true]);
  });
});

describe("status view: re-rendering on hass changes", () => {
  it("AC-9: re-renders with the localized status when formatEntityState is replaced", async () => {
    const before = hassForStatusView({ localized: false });
    const after: Hass = { ...before, formatEntityState: hassForStatusView().formatEntityState };
    const m = await mountCard(before);
    await m.update(after);
    expect(deepText(m.root)).toContain("Reinigt");
  });

  it("AC-9: resolves the roles again when the registry changes", async () => {
    const m = await mountCard(hassForStatusView({ progress: null }));
    await m.update(hassForStatusView());
    expect(deepText(m.root)).toMatch(/Fortschritt\s*46\s?%/);
  });

  it("AC-9: re-renders when the language changes", async () => {
    const before = hassForStatusView();
    const m = await mountCard(before);
    await m.update({ ...before, language: "en" });
    expect(deepText(m.root)).toMatch(/Battery\s*82\s?%/);
  });

  it("AC-9: does not re-render when an unrelated entity changes", async () => {
    const before = hassForStatusView();
    const m = await mountCard(before);
    const render = vi.spyOn(m.card as unknown as { render: () => unknown }, "render");
    await m.update({
      ...before,
      states: {
        ...before.states,
        "sensor.other": { entity_id: "sensor.other", state: "1", attributes: {} },
      },
    });
    expect(render).not.toHaveBeenCalled();
  });

  it("AC-9: does not resolve the roles again when a device entity that cannot become the battery changes", async () => {
    const base = hassForStatusView();
    addUnassignedDeviceEntities(base);
    const { hass: before, scans } = withRegistryScanCounter(base);
    const m = await mountCard(before);
    const scansAfterMount = scans();
    const state = (id: string, value: string, attributes: Record<string, unknown> = {}) => ({
      entity_id: id,
      state: value,
      attributes,
    });
    await m.update({
      ...before,
      states: {
        ...before.states,
        "binary_sensor.robert_dock_ready": state("binary_sensor.robert_dock_ready", "on"),
        "select.robert_mop_mode": state("select.robert_mop_mode", "intense"),
        "sensor.robert_cleaning_area": state("sensor.robert_cleaning_area", "12", {
          device_class: "area",
        }),
      },
    });
    expect(scans()).toBe(scansAfterMount);
  });

  it("AC-9: recognizes the battery role when its state arrives after the registry", async () => {
    const before = hassForStatusView();
    const battery = before.states["sensor.robert_battery"];
    delete before.states["sensor.robert_battery"];
    const m = await mountCard(before);
    await m.update({
      ...before,
      states: { ...before.states, ...(battery ? { "sensor.robert_battery": battery } : {}) },
    });
    expect(deepText(m.root)).toMatch(/Akku\s*82\s?%/);
  });
});

describe("status view: unavailable hint (AC-17)", () => {
  it("AC-17: mentions the last known values when a value is present", async () => {
    const { root } = await mountCard(hassForStatusView({ vacuum_state: "unavailable" }));
    expect(deepText(root)).toContain("zuletzt bekannten Werte");
  });

  it("AC-17: omits the last-known-values hint when all values are unknown", async () => {
    const { root } = await mountCard(
      hassForStatusView({ vacuum_state: "unavailable", battery: "unknown", progress: "unknown" }),
    );
    expect(deepText(root)).not.toContain("zuletzt bekannten Werte");
  });
});

describe("status view: missing anchor entity (configuration error)", () => {
  it("config error: names the missing entity in the message", async () => {
    const { root } = await mountCard(hassForStatusView(), { entity: "vacuum.gone" });
    expect(deepText(root)).toContain("vacuum.gone");
  });

  it("config error: points to the editor", async () => {
    const { root } = await mountCard(hassForStatusView(), { entity: "vacuum.gone" });
    expect(deepText(root)).toMatch(/editor/i);
  });

  it("config error: does not render an empty card", async () => {
    const { root } = await mountCard(hassForStatusView(), { entity: "vacuum.gone" });
    expect(deepText(root).length).toBeGreaterThan(20);
  });

  it("config error: shows no loading marker, also after the timeout", async () => {
    const { root } = await mountCard(hassForStatusView(), { entity: "vacuum.gone" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect([busy(root).length, deepText(root).includes("vacuum.gone")]).toEqual([0, true]);
  });

  it("config error: offers no enabled control action", async () => {
    const { root } = await mountCard(hassForStatusView(), { entity: "vacuum.gone" });
    expect(enabledButtons(root)).toHaveLength(0);
  });
});
