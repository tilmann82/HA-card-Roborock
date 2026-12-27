import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ControlsHass,
  DEFAULT_FEATURES,
  deferred,
  describeCall,
  hassForControls,
  withSupportedFeatures,
  withVacuumState,
} from "./controls-fixtures";
import "./index";
import { byRole, deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const NAMES = {
  // v0.4.0 (AC-182, AC-187): the start action is the one start button; without a selection it says
  // "Alle Räume reinigen" (en "Clean all rooms"), while paused "Fortsetzen" (en "Resume").
  start: /^(alle räume reinigen|clean all rooms|fortsetzen|resume)/i,
  pause: /^pause/i,
  stop: /^stop/i,
  return_home: /dock/i,
} as const;
type Action = keyof typeof NAMES;

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const buttons = (root: ParentNode) => byRole(root, "button");
const button = (root: ParentNode, action: Action): HTMLElement | undefined =>
  buttons(root).find((b) => NAMES[action].test(nameOf(b))) as HTMLElement | undefined;
const isDisabled = (el: Element | undefined): boolean =>
  el !== undefined && (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true");
/** True only for an existing, operable button (a missing button is not "enabled"). */
const isEnabled = (el: Element | undefined): boolean => el !== undefined && !isDisabled(el);
const offered = (root: ParentNode): Action[] =>
  (Object.keys(NAMES) as Action[]).filter((a) => button(root, a) !== undefined);
const alerts = (root: ParentNode) => byRole(root, "alert");
const busy = (root: ParentNode) => queryAllDeep(root, '[aria-busy="true"]');

/** Lets pending promise callbacks and Lit updates run. */
async function flush(card: Parameters<typeof settle>[0]): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function click(card: Parameters<typeof settle>[0], el: HTMLElement | undefined) {
  el?.click();
  await flush(card);
}

describe("controls: offered actions (AC-11, AC-12)", () => {
  it("AC-11: shows Start, Pause, Stop and Zum Dock for supported_features 30524", async () => {
    const { root } = await mountCard(hassForControls({ supported_features: 30524 }));
    expect(offered(root)).toEqual(["start", "pause", "stop", "return_home"]);
  });

  it("AC-11: shows the German label Zum Dock", async () => {
    const { root } = await mountCard(hassForControls({ supported_features: 30524 }));
    expect(deepText(root)).toContain("Zum Dock");
  });

  it.each([
    ["start", 30524 & ~8192, ["pause", "stop", "return_home"]],
    ["pause", 30524 & ~4, ["start", "stop", "return_home"]],
    ["stop", 30524 & ~8, ["start", "pause", "return_home"]],
    ["return_home", 30524 & ~16, ["start", "pause", "stop"]],
  ])("AC-12: hides only %s when its flag is missing", async (_missing, features, expected) => {
    const { root } = await mountCard(hassForControls({ supported_features: features }));
    expect(offered(root)).toEqual(expected);
  });
});

describe("controls: unknown flags and missing attribute (AC-13)", () => {
  it("AC-13: still shows all four actions when unknown flags are set", async () => {
    const { root } = await mountCard(hassForControls({ supported_features: 30524 | (1 << 22) }));
    expect(offered(root)).toHaveLength(4);
  });

  it("AC-13: offers no actions when supported_features is missing", async () => {
    const { root } = await mountCard(hassForControls({ supported_features: undefined }));
    expect(buttons(root)).toHaveLength(0);
  });

  // Wording is an assumption: the spec only demands "ein Hinweis".
  it("AC-13: shows a notice about the missing controls when supported_features is missing", async () => {
    const { root } = await mountCard(hassForControls({ supported_features: undefined }));
    expect(deepText(root)).toMatch(/steuer/i);
  });

  it("AC-13: shows no controls notice when supported_features is present", async () => {
    const { root } = await mountCard(hassForControls({ supported_features: 30524 }));
    expect(deepText(root)).not.toMatch(/steueraktion|steuerung nicht/i);
  });
});

describe("controls: calling actions (AC-14, AC-15)", () => {
  it("AC-14: calls vacuum.start for the configured entity when Start is pressed while docked", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const { card, root } = await mountCard(hass);
    await click(card, button(root, "start"));
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([call.domain, call.service, call.rest.includes("vacuum.robert")]).toEqual([
      "vacuum",
      "start",
      true,
    ]);
  });

  it("AC-14: calls the start service exactly once for one press", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const { card, root } = await mountCard(hass);
    await click(card, button(root, "start"));
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["pause", "pause"],
    ["stop", "stop"],
    ["return_home", "return_to_base"],
  ] as const)("AC-15: calls vacuum.%s service for %s while cleaning", async (action, service) => {
    const hass = hassForControls({ vacuum_state: "cleaning" });
    const { card, root } = await mountCard(hass);
    await click(card, button(root, action));
    const call = describeCall(hass.callService.mock.calls[0] ?? []);
    expect([call.domain, call.service, call.rest.includes("vacuum.robert")]).toEqual([
      "vacuum",
      service,
      true,
    ]);
  });
});

describe("controls: activation by state (AC-16)", () => {
  it("AC-16: disables Pause while docked", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "docked", status: "docked" }));
    expect(isDisabled(button(root, "pause"))).toBe(true);
  });

  it("AC-16: exposes the disabled state to screen readers via disabled or aria-disabled", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "docked", status: "docked" }));
    const pause = button(root, "pause");
    expect(pause?.hasAttribute("disabled") || pause?.getAttribute("aria-disabled") === "true").toBe(
      true,
    );
  });

  it("AC-16: keeps Start enabled while docked", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "docked", status: "docked" }));
    expect(isEnabled(button(root, "start"))).toBe(true);
  });

  it("AC-15: keeps Pause, Stop and Zum Dock enabled while cleaning", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "cleaning" }));
    expect(
      (["pause", "stop", "return_home"] as const).map((a) => isEnabled(button(root, a))),
    ).toEqual([true, true, true]);
  });

  it("AC-16: does not call a service when a disabled action is clicked", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const { card, root } = await mountCard(hass);
    const pause = button(root, "pause");
    await click(card, pause);
    expect([pause !== undefined, hass.callService.mock.calls.length]).toEqual([true, 0]);
  });

  it("AC-16: updates the activation when the vacuum state changes", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const m = await mountCard(hass);
    await m.update(withVacuumState(hass, "cleaning"));
    expect(isEnabled(button(m.root, "pause"))).toBe(true);
  });
});

describe("controls: unavailable device (AC-17)", () => {
  it("AC-17: disables all actions when the vacuum is unavailable", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "unavailable" }));
    expect(buttons(root).map(isDisabled)).toEqual([true, true, true, true]);
  });

  it("AC-17: does not call a service when an action is clicked while unavailable", async () => {
    const hass = hassForControls({ vacuum_state: "unavailable" });
    const { card, root } = await mountCard(hass);
    const start = button(root, "start");
    await click(card, start);
    expect([start !== undefined, hass.callService.mock.calls.length]).toEqual([true, 0]);
  });
});

describe("controls: waiting state and double trigger (Randfall langsame Verbindung)", () => {
  async function pendingStart() {
    const call = deferred();
    const hass = hassForControls({
      vacuum_state: "docked",
      status: "docked",
      callService: () => call.promise,
    });
    const m = await mountCard(hass);
    await click(m.card, button(m.root, "start"));
    // Precondition: the call really started and the card is waiting.
    expect(hass.callService).toHaveBeenCalledTimes(1);
    expect(busy(m.root).length).toBeGreaterThan(0);
    return { hass, call, ...m };
  }

  it("shows a busy indication while the service call is pending", async () => {
    const { root } = await pendingStart();
    expect(busy(root).length).toBeGreaterThan(0);
  });

  it("calls the service only once when the button is pressed twice while waiting", async () => {
    const { hass, card, root } = await pendingStart();
    await click(card, button(root, "start"));
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it("ends the waiting state when the vacuum state changes", async () => {
    const { hass, call, update, root } = await pendingStart();
    call.resolve({ context: {} });
    await update(withVacuumState(hass, "cleaning"));
    expect(busy(root)).toHaveLength(0);
  });

  it("enables the actions of the new state after the state change", async () => {
    const { hass, call, update, root } = await pendingStart();
    call.resolve({ context: {} });
    await update(withVacuumState(hass, "cleaning"));
    expect(isEnabled(button(root, "pause"))).toBe(true);
  });

  // AC-181 sets the limit of "Start" to 90 s; 120 s stays a generous upper bound here.
  it("ends the waiting state after the time limit when the state never changes", async () => {
    const { card, call, root } = await pendingStart();
    call.resolve({ context: {} });
    await vi.advanceTimersByTimeAsync(120_000);
    await settle(card);
    expect(busy(root)).toHaveLength(0);
  });

  it("allows another action after the time limit when the state never changes", async () => {
    const { hass, card, call, root } = await pendingStart();
    call.resolve({ context: {} });
    await vi.advanceTimersByTimeAsync(120_000);
    await settle(card);
    await click(card, button(root, "start"));
    expect(hass.callService).toHaveBeenCalledTimes(2);
  });
});

describe("controls: time limit without feedback (AC-90)", () => {
  // AC-181 (v0.3.4): the 20 s limit applies to every command except "Start" (90 s), so the waiting
  // state here is started with "Pause"; the limit of "Start" is tested in action-runner.test.ts.
  async function waiting(language?: string) {
    const call = deferred();
    const base = hassForControls({
      vacuum_state: "cleaning",
      status: "cleaning",
      callService: () => call.promise,
    });
    const hass: ControlsHass = language ? { ...base, language } : base;
    const m = await mountCard(hass);
    await click(m.card, button(m.root, "pause"));
    expect(busy(m.root).length).toBeGreaterThan(0); // precondition: waiting
    call.resolve({ context: {} });
    return { hass, base, ...m };
  }
  const alertText = (root: ParentNode) => (alerts(root)[0]?.textContent ?? "").trim();

  it("AC-90: still waits just before 20 seconds", async () => {
    const { card, root } = await waiting();
    await vi.advanceTimersByTimeAsync(19_999);
    await settle(card);
    expect(busy(root).length).toBeGreaterThan(0);
  });

  it("AC-90: shows no alert text just before 20 seconds", async () => {
    const { card, root } = await waiting();
    await vi.advanceTimersByTimeAsync(19_999);
    await settle(card);
    expect(alertText(root)).toBe("");
  });

  it("AC-90: ends the waiting state after 20 seconds", async () => {
    const { card, root } = await waiting();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect(busy(root)).toHaveLength(0);
  });

  it("AC-90: shows the German no-response hint in the alert container after 20 seconds", async () => {
    const { card, root } = await waiting();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect(alertText(root)).toMatch(/keine Rückmeldung/i);
  });

  it("AC-90: shows the English no-response hint in the alert container after 20 seconds", async () => {
    const { card, root } = await waiting("en");
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect(alertText(root)).toMatch(/no response/i);
  });

  it("AC-90: keeps exactly one alert container when the hint appears", async () => {
    const { card, root } = await waiting();
    const before = alerts(root)[0];
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect([alerts(root).length, alerts(root)[0] === before]).toEqual([1, true]);
  });

  it("AC-90: makes the control buttons operable again after 20 seconds", async () => {
    const { card, root } = await waiting();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    expect(isEnabled(button(root, "pause"))).toBe(true);
  });

  it("AC-90: allows another call after 20 seconds", async () => {
    const { hass, card, root } = await waiting();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(card);
    await click(card, button(root, "pause"));
    expect(hass.callService).toHaveBeenCalledTimes(2);
  });

  it("AC-90: shows no hint when the state changes before the limit", async () => {
    const { base, card, root, update } = await waiting();
    await vi.advanceTimersByTimeAsync(5_000);
    await update(withVacuumState(base, "paused"));
    await vi.advanceTimersByTimeAsync(30_000);
    await settle(card);
    expect(alertText(root)).toBe("");
  });
});

describe("controls: waiting state lifecycle (Review 1)", () => {
  async function pendingStart() {
    const call = deferred();
    const hass = hassForControls({
      vacuum_state: "docked",
      status: "docked",
      callService: () => call.promise,
    });
    const m = await mountCard(hass);
    await click(m.card, button(m.root, "start"));
    expect(busy(m.root).length).toBeGreaterThan(0);
    return { hass, call, ...m };
  }

  it("does not stay busy after the card is detached and re-attached without a state change", async () => {
    const { card, root } = await pendingStart();
    card.remove();
    document.body.append(card);
    await vi.advanceTimersByTimeAsync(60_000);
    await settle(card);
    expect(busy(root)).toHaveLength(0);
  });

  it("allows a new service call after the card is detached and re-attached without a state change", async () => {
    const { hass, card, root } = await pendingStart();
    card.remove();
    document.body.append(card);
    await vi.advanceTimersByTimeAsync(60_000);
    await settle(card);
    await click(card, button(root, "start"));
    expect(hass.callService).toHaveBeenCalledTimes(2);
  });

  it("is operable immediately after detach and re-attach without any time passing", async () => {
    const { hass, card, root } = await pendingStart();
    card.remove();
    document.body.append(card);
    await flush(card);
    const start = button(root, "start");
    const before = [busy(root).length, start?.getAttribute("aria-busy")];
    await click(card, start);
    expect([before, hass.callService.mock.calls.length]).toEqual([[0, null], 2]);
  });

  it("ignores a late rejection of a call that was started before detach and re-attach", async () => {
    const first = deferred();
    const hass = hassForControls({
      vacuum_state: "docked",
      status: "docked",
      callService: () => first.promise,
    });
    const { card, root } = await mountCard(hass);
    await click(card, button(root, "start"));
    card.remove();
    document.body.append(card);
    await flush(card);
    first.reject(new Error("offline"));
    await flush(card);
    expect([filledAlerts(root).length, busy(root).length]).toEqual([0, 0]);
  });

  it("resets the waiting state when the config switches to another entity with the same state", async () => {
    const { hass, card, root } = await pendingStart();
    const robert = hass.states["vacuum.robert"];
    if (!robert) throw new Error("fixture: vacuum.robert missing");
    card.hass = {
      ...hass,
      states: { ...hass.states, "vacuum.other": { ...robert, entity_id: "vacuum.other" } },
    };
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    await settle(card);
    expect(busy(root)).toHaveLength(0);
  });
});

describe("controls: live regions (Review 1)", () => {
  it("keeps exactly one empty alert container in the DOM before any failure", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "docked", status: "docked" }));
    expect(alerts(root).map((a) => (a.textContent ?? "").trim())).toEqual([""]);
  });

  it("keeps the alert container (same element) when a failure message appears", async () => {
    const m = await mountCard(
      hassForControls({
        vacuum_state: "docked",
        status: "docked",
        callService: () => Promise.reject(new Error("offline")),
      }),
    );
    const before = alerts(m.root)[0];
    await click(m.card, button(m.root, "start"));
    const after = alerts(m.root);
    expect([
      after.length,
      after[0] === before,
      (after[0]?.textContent ?? "").trim() !== "",
    ]).toEqual([1, true, true]);
  });

  it("keeps exactly one empty status container in the DOM while not waiting", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "docked", status: "docked" }));
    expect(byRole(root, "status").map((s) => (s.textContent ?? "").trim())).toEqual([""]);
  });

  it("keeps the status container (same element) when waiting starts", async () => {
    const call = deferred();
    const m = await mountCard(
      hassForControls({
        vacuum_state: "docked",
        status: "docked",
        callService: () => call.promise,
      }),
    );
    const before = byRole(m.root, "status")[0];
    await click(m.card, button(m.root, "start"));
    const after = byRole(m.root, "status");
    expect([
      after.length,
      after[0] === before,
      (after[0]?.textContent ?? "").trim() !== "",
    ]).toEqual([1, true, true]);
  });
});

describe("controls: keyboard focus on state change (Review 1, AC-22)", () => {
  const focused = (root: ParentNode) => (root as ShadowRoot).activeElement;

  it("AC-22: moves focus to Pause when the focused Start becomes disabled by docked to cleaning", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const m = await mountCard(hass);
    button(m.root, "start")?.focus();
    await m.update(withVacuumState(hass, "cleaning"));
    expect(focused(m.root)).toBe(button(m.root, "pause"));
  });

  it("AC-22: moves focus to the emphasized Start when the focused Pause becomes disabled", async () => {
    const hass = hassForControls({ vacuum_state: "cleaning" });
    const m = await mountCard(hass);
    button(m.root, "pause")?.focus();
    await m.update(withVacuumState(hass, "docked"));
    expect(focused(m.root)).toBe(button(m.root, "start"));
  });

  it("AC-22: moves focus to the first active button when no button is emphasized", async () => {
    const hass = hassForControls({ vacuum_state: "cleaning", supported_features: 8 | 16 });
    const m = await mountCard(hass);
    button(m.root, "stop")?.focus();
    await m.update(withVacuumState(hass, "idle"));
    expect(focused(m.root)).toBe(button(m.root, "return_home"));
  });

  it("AC-22: does not steal focus when no button had it", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const m = await mountCard(hass);
    await m.update(withVacuumState(hass, "cleaning"));
    expect(buttons(m.root).includes(focused(m.root) as HTMLElement)).toBe(false);
  });

  it("AC-22: moves focus to the emphasized active button when the focused Stop disappears at runtime", async () => {
    const hass = hassForControls({ vacuum_state: "cleaning" });
    const m = await mountCard(hass);
    button(m.root, "stop")?.focus();
    await m.update(withSupportedFeatures(hass, 30524 & ~8));
    expect(focused(m.root)).toBe(button(m.root, "pause"));
  });

  it("AC-22: neither fails nor focuses another element when all controls disappear while one had focus", async () => {
    const hass = hassForControls({ vacuum_state: "cleaning" });
    const m = await mountCard(hass);
    button(m.root, "stop")?.focus();
    await m.update(withSupportedFeatures(hass, undefined));
    expect([buttons(m.root).length, focused(m.root)]).toEqual([0, null]);
  });

  it("AC-22: keeps native disabled on the deactivated button", async () => {
    const hass = hassForControls({ vacuum_state: "docked", status: "docked" });
    const m = await mountCard(hass);
    button(m.root, "start")?.focus();
    await m.update(withVacuumState(hass, "cleaning"));
    expect(button(m.root, "start")?.hasAttribute("disabled")).toBe(true);
  });
});

describe("controls: button identity on feature change (Review 2, AC-12)", () => {
  it("AC-12: keeps the same Stop element when Pause disappears at runtime", async () => {
    const hass = hassForControls({ vacuum_state: "cleaning" });
    const m = await mountCard(hass);
    const stopBefore = button(m.root, "stop");
    await m.update(withSupportedFeatures(hass, 30524 & ~4));
    expect([offered(m.root), button(m.root, "stop") === stopBefore]).toEqual([
      ["start", "stop", "return_home"],
      true,
    ]);
  });

  it("AC-15: calls the stop service when the kept Stop is pressed after Pause disappeared", async () => {
    const hass = hassForControls({ vacuum_state: "cleaning" });
    const m = await mountCard(hass);
    await m.update(withSupportedFeatures(hass, DEFAULT_FEATURES & ~4));
    await click(m.card, button(m.root, "stop"));
    expect(describeCall(hass.callService.mock.calls[0] ?? []).service).toBe("stop");
  });
});

describe("controls: failed call (AC-19)", () => {
  const failing = () =>
    hassForControls({
      vacuum_state: "docked",
      status: "docked",
      callService: () => Promise.reject(new Error("offline")),
    });

  it("AC-19: shows an alert with feedback text when the service call fails", async () => {
    const m = await mountCard(failing());
    await click(m.card, button(m.root, "start"));
    expect(
      alerts(m.root)
        .map((a) => a.textContent?.trim())
        .filter(Boolean),
    ).toHaveLength(1);
  });

  // Adapted: the alert container is permanently in the DOM (live region), so "no alert" means no content.
  it("AC-19: shows no alert text before any action fails", async () => {
    const { root } = await mountCard(failing());
    expect(filledAlerts(root)).toHaveLength(0);
  });

  it("AC-19: ends the waiting state after a failed call", async () => {
    const hass = failing();
    const m = await mountCard(hass);
    await click(m.card, button(m.root, "start"));
    expect([hass.callService.mock.calls.length, busy(m.root).length]).toEqual([1, 0]);
  });

  it("AC-19: keeps the card operable so the action can be triggered again", async () => {
    const hass: ControlsHass = failing();
    const m = await mountCard(hass);
    await click(m.card, button(m.root, "start"));
    await click(m.card, button(m.root, "start"));
    expect(hass.callService).toHaveBeenCalledTimes(2);
  });

  it("AC-19: keeps the status text visible after a failed call", async () => {
    const m = await mountCard(failing());
    await click(m.card, button(m.root, "start"));
    expect(deepText(m.root)).toContain("Angedockt");
  });
});

describe("controls: keyboard and accessible names (AC-22)", () => {
  it("AC-22: renders every action as a native button so Enter and Space activate it", async () => {
    const { root } = await mountCard(hassForControls());
    expect(buttons(root).map((b) => b.localName)).toEqual(["button", "button", "button", "button"]);
  });

  it("AC-22: gives every action a non-empty accessible name", async () => {
    const { root } = await mountCard(hassForControls());
    expect(buttons(root).map((b) => nameOf(b).length > 0)).toEqual([true, true, true, true]);
  });

  it("AC-22: keeps actions in logical tab order Start, Pause, Stop, Zum Dock", async () => {
    const { root } = await mountCard(hassForControls());
    const domOrder = buttons(root).map((b) =>
      (Object.keys(NAMES) as Action[]).find((a) => NAMES[a].test(nameOf(b))),
    );
    expect(domOrder).toEqual(["start", "pause", "stop", "return_home"]);
  });

  it("AC-22: keeps enabled actions reachable by Tab (no negative tabindex)", async () => {
    const { root } = await mountCard(hassForControls({ vacuum_state: "cleaning" }));
    expect(buttons(root).map((b) => (b as HTMLElement).tabIndex >= 0)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("AC-22: can focus an enabled action", async () => {
    const m = await mountCard(hassForControls({ vacuum_state: "docked", status: "docked" }));
    const start = button(m.root, "start");
    start?.focus();
    expect((m.root as ShadowRoot).activeElement).toBe(start);
  });

  it("AC-22: localizes the action names to English when hass.language is en", async () => {
    const { root } = await mountCard(hassForControls({ language: "en", localized: false }));
    const names = buttons(root).map(nameOf);
    expect([names.length, names.includes("Zum Dock")]).toEqual([4, false]);
  });
});
