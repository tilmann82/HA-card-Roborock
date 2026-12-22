import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import {
  HELPER_ID,
  hassForMode,
  helperCalls,
  type ModeHassOptions,
  withHelper,
} from "./mode-fixtures";
import { keyedResponse } from "./rooms-fixtures";
import { deepText, filledAlerts, mountCard, openSettings, queryAllDeep, settle } from "./test-dom";

/*
 * DOM contract assumed by these tests (increment 10c; AC-128 to AC-133; the ui-designer may refine
 * the look, not the contract). Everything lives inside the room area `.rooms`:
 * - `.rooms-settings`: the disclosure; exists only while rooms are shown (AC-34: not in the empty or
 *   error state). Between the order list and the start button `.room-start` in document order.
 * - `.rooms-settings-toggle`: native `<button type="button">` with aria-expanded="true|false" and
 *   aria-controls = id of `.rooms-settings-panel`. Its text (and accessible name, no aria-label that
 *   hides it) holds "Einstellungen"/"Settings" plus the summary; the summary is also wrapped in
 *   `.rooms-settings-summary`: "n×, <localized mode>" | "n×" | "n×, Standardmodus prüfen" (en: "Check
 *   default mode"). Chevron icons inside are aria-hidden.
 * - `.rooms-settings-panel`: closed = `hidden` AND `inert` attributes, open = neither. Holds the
 *   repeat radiogroup (`.room-repeats`) and the mode picker (`.rooms-mode` with its select,
 *   `.rooms-mode-warning`, `.rooms-mode-empty`, `.rooms-mode-error`). It stays in the DOM when closed.
 * - OUTSIDE the panel (visible while closed, AC-128): chips, `.room-order`, `.room-start`, the
 *   `.room-error` alert (AC-114/117), `.room-start-hint` (AC-124) and `.rooms-mode-notice` (AC-115).
 * - Storage (AC-133): `localStorage["roborock-card:settings-open:<entity_id>"]` is "1" (open) or "0";
 *   read when the card is shown, written only when the user toggles, never while rendering.
 * - Not automated (visual check by the ui-designer): the height animation of at most 250 ms,
 *   no animation under prefers-reduced-motion and when restoring the stored state, 44 px height,
 *   focus ring, key activation (Enter/Space are native for a button).
 * The select labels come from the fixture (vacuum = "Saugen", mop = "Wischen").
 */

const KEY = "roborock-card:settings-open:vacuum.robert";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type Mounted = Awaited<ReturnType<typeof mountMode>>;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function mountMode(options: ModeHassOptions = {}, helperConfigured = true) {
  const hass = hassForMode(options);
  const mounted = await mountCard(
    hass,
    helperConfigured ? { cleaning_mode_helper: HELPER_ID } : {},
  );
  await flush(mounted.card);
  return { hass, ...mounted };
}

/** In-memory Storage double installed as `localStorage`; records writes. */
function installStorage(
  initial: Record<string, string> = {},
  fail: { get?: boolean; set?: boolean } = {},
) {
  const data = new Map(Object.entries(initial));
  const setItem = vi.fn((key: string, value: string) => {
    if (fail.set) throw new Error("storage blocked");
    data.set(key, value);
  });
  const fake = {
    getItem: (key: string) => {
      if (fail.get) throw new Error("storage blocked");
      return data.get(key) ?? null;
    },
    setItem,
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
    key: () => null,
    length: 0,
  };
  vi.stubGlobal("localStorage", fake);
  Object.defineProperty(window, "localStorage", { value: fake, configurable: true });
  return { data, setItem };
}

const toggle = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .rooms-settings-toggle")[0] as HTMLElement | undefined;
const panel = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .rooms-settings-panel")[0] as HTMLElement | undefined;
const expanded = (root: ParentNode): string | null =>
  toggle(root)?.getAttribute("aria-expanded") ?? null;
const headerText = (root: ParentNode): string => {
  const el = toggle(root);
  return el ? deepText(el) : "";
};
const nameOf = (el: Element | undefined): string =>
  el?.getAttribute("aria-label") ?? (el ? deepText(el) : "");

/** True when the element or an ancestor is hidden or inert (not reachable by Tab, not read out). */
function isConcealed(el: Element | undefined): boolean {
  for (let cur: Element | null = el ?? null; cur; cur = cur.parentElement) {
    if (cur.hasAttribute("hidden") || cur.hasAttribute("inert")) return true;
  }
  return el === undefined;
}
const insidePanel = (root: ParentNode, el: Element | undefined): boolean => {
  const p = panel(root);
  return !!p && !!el && p.contains(el);
};

const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
const roomStart = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-start")[0] as HTMLElement | undefined;
const radioGroup = (root: ParentNode): Element | undefined =>
  queryAllDeep(root, '.rooms [role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(g.getAttribute("aria-label") ?? ""),
  );
const radio = (root: ParentNode, n: number): HTMLElement | undefined =>
  queryAllDeep(radioGroup(root) ?? root, '[role="radio"]').find(
    (r) => (r.textContent ?? "").trim() === String(n),
  ) as HTMLElement | undefined;
const modeSelect = (root: ParentNode): HTMLSelectElement | undefined =>
  queryAllDeep(root, ".rooms .rooms-mode select")[0] as HTMLSelectElement | undefined;
const roomsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".rooms")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

async function press(m: Mounted, el: HTMLElement | undefined): Promise<void> {
  el?.click();
  await flush(m.card);
}

async function startRooms(m: Mounted): Promise<void> {
  await press(m, chip(m.root, "Küche"));
  await press(m, roomStart(m.root));
}

describe("area is closed by default (AC-128)", () => {
  it("AC-128: shows the toggle named Einstellungen with aria-expanded=false", async () => {
    installStorage();
    const m = await mountMode();
    expect([nameOf(toggle(m.root)).includes("Einstellungen"), expanded(m.root)]).toEqual([
      true,
      "false",
    ]);
  });

  it("AC-128: names the toggle Settings in English", async () => {
    installStorage();
    const m = await mountMode({ language: "en" });
    expect(nameOf(toggle(m.root))).toMatch(/Settings/);
  });

  it("AC-130: makes the toggle a native button of type button", async () => {
    installStorage();
    const m = await mountMode();
    expect([toggle(m.root)?.localName, toggle(m.root)?.getAttribute("type")]).toEqual([
      "button",
      "button",
    ]);
  });

  it("AC-130: points aria-controls at the panel id", async () => {
    installStorage();
    const m = await mountMode();
    const id = toggle(m.root)?.getAttribute("aria-controls");
    expect([id !== null && id !== "", panel(m.root)?.id === id]).toEqual([true, true]);
  });

  it("AC-128: hides the closed panel from Tab and screen readers (hidden and inert)", async () => {
    installStorage();
    const m = await mountMode();
    expect([panel(m.root)?.hasAttribute("hidden"), panel(m.root)?.hasAttribute("inert")]).toEqual([
      true,
      true,
    ]);
  });

  it("AC-128: puts the repeat radiogroup into the closed panel", async () => {
    installStorage();
    const m = await mountMode();
    expect(insidePanel(m.root, radioGroup(m.root))).toBe(true);
  });

  it("AC-128: puts the default mode picker into the closed panel", async () => {
    installStorage();
    const m = await mountMode();
    expect(insidePanel(m.root, modeSelect(m.root))).toBe(true);
  });

  it("AC-128: keeps the room chips outside the panel and operable", async () => {
    installStorage();
    const m = await mountMode();
    const el = chip(m.root, "Küche");
    expect([insidePanel(m.root, el), isConcealed(el)]).toEqual([false, false]);
  });

  it("AC-128: keeps the start button outside the panel and operable", async () => {
    installStorage();
    const m = await mountMode();
    const el = roomStart(m.root);
    expect([insidePanel(m.root, el), isConcealed(el)]).toEqual([false, false]);
  });

  it("AC-128: keeps the order list outside the panel and visible", async () => {
    installStorage();
    const m = await mountMode();
    await press(m, chip(m.root, "Küche"));
    const list = queryAllDeep(m.root, ".rooms .room-order")[0];
    expect([insidePanel(m.root, list), isConcealed(list)]).toEqual([false, false]);
  });

  it("AC-128: places the area between the order list and the start button", async () => {
    installStorage();
    const m = await mountMode();
    await press(m, chip(m.root, "Küche"));
    const order = ["room-order", "rooms-settings-toggle", "room-start"].map(
      (cls) => queryAllDeep(m.root, `.rooms .${cls}`)[0],
    );
    const all = queryAllDeep(m.root, ".rooms *");
    const positions = order.map((el) => (el ? all.indexOf(el) : -1));
    const [list = -1, header = -1, start = -1] = positions;
    expect([list >= 0, list < header, header < start]).toEqual([true, true, true]);
  });

  it("AC-128: shows the area without a picker when no helper is configured", async () => {
    installStorage();
    const m = await mountMode({}, false);
    expect([expanded(m.root), radioGroup(m.root) !== undefined, modeSelect(m.root)]).toEqual([
      "false",
      true,
      undefined,
    ]);
  });

  it("AC-128: shows no area in the empty state", async () => {
    installStorage();
    const m = await mountMode({ getMaps: () => Promise.resolve(keyedResponse([])) });
    expect(toggle(m.root)).toBeUndefined();
  });

  it("AC-128: shows no area in the error state", async () => {
    installStorage();
    const m = await mountMode({ getMaps: () => Promise.reject(new Error("offline")) });
    expect(toggle(m.root)).toBeUndefined();
  });

  it("AC-115: keeps the notice for an unavailable helper outside the panel and visible", async () => {
    installStorage();
    const m = await mountMode({ helper: "unavailable" });
    const notice = queryAllDeep(m.root, ".rooms .rooms-mode-notice")[0];
    expect([notice !== undefined, insidePanel(m.root, notice), isConcealed(notice)]).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe("summary in the header (AC-129)", () => {
  it("AC-129: shows repeats and the localized mode", async () => {
    installStorage();
    const m = await mountMode({ helper: "mop" });
    expect(headerText(m.root)).toMatch(/1×,\s*Wischen/);
  });

  it("AC-129: shows the mode name of the helper value, not the raw option", async () => {
    installStorage();
    const m = await mountMode({ helper: "vacuum" });
    expect(headerText(m.root)).toMatch(/1×,\s*Saugen/);
  });

  it("AC-129: shows only the repeats without a configured helper", async () => {
    installStorage();
    const m = await mountMode({}, false);
    expect(queryAllDeep(m.root, ".rooms .rooms-settings-summary")[0]?.textContent?.trim()).toBe(
      "1×",
    );
  });

  it("AC-129: shows only the repeats while the helper is unavailable", async () => {
    installStorage();
    const m = await mountMode({ helper: "unavailable" });
    expect(queryAllDeep(m.root, ".rooms .rooms-settings-summary")[0]?.textContent?.trim()).toBe(
      "1×",
    );
  });

  it("AC-129: follows a repeat change", async () => {
    installStorage();
    const m = await mountMode({ helper: "mop" });
    await openSettings(m.card);
    await press(m, radio(m.root, 2));
    expect(headerText(m.root)).toMatch(/2×,\s*Wischen/);
  });

  it("AC-129: follows a helper change made outside the card", async () => {
    installStorage();
    const m = await mountMode({ helper: "mop" });
    await m.update(withHelper(m.hass, "vacuum"));
    await flush(m.card);
    expect(headerText(m.root)).toMatch(/1×,\s*Saugen/);
  });

  it("AC-129: resets to 1× after a successful start", async () => {
    installStorage();
    const m = await mountMode({}, false);
    await openSettings(m.card);
    await press(m, radio(m.root, 3));
    await startRooms(m);
    expect(headerText(m.root)).toMatch(/1×/);
  });

  it("AC-129: keeps the summary in the accessible name of the toggle", async () => {
    installStorage();
    const m = await mountMode({ helper: "mop" });
    expect(nameOf(toggle(m.root))).toMatch(/Einstellungen.*1×,\s*Wischen/);
  });

  it("AC-129: shows the summary while the area is open as well", async () => {
    installStorage({ [KEY]: "1" });
    const m = await mountMode({ helper: "mop" });
    expect(headerText(m.root)).toMatch(/1×,\s*Wischen/);
  });
});

describe("opening and closing (AC-130)", () => {
  it("AC-130: opens the panel when the toggle is pressed", async () => {
    installStorage();
    const m = await mountMode();
    await press(m, toggle(m.root));
    expect([
      expanded(m.root),
      panel(m.root)?.hasAttribute("hidden"),
      panel(m.root)?.hasAttribute("inert"),
    ]).toEqual(["true", false, false]);
  });

  it("AC-130: closes the panel when the toggle is pressed again", async () => {
    installStorage();
    const m = await mountMode();
    await press(m, toggle(m.root));
    await press(m, toggle(m.root));
    expect([expanded(m.root), panel(m.root)?.hasAttribute("hidden")]).toEqual(["false", true]);
  });

  it("AC-130: keeps the focus on the toggle after opening", async () => {
    installStorage();
    const m = await mountMode();
    toggle(m.root)?.focus();
    await press(m, toggle(m.root));
    expect((m.root as ShadowRoot).activeElement).toBe(toggle(m.root));
  });

  it("AC-130: keeps the focus on the toggle after closing", async () => {
    installStorage({ [KEY]: "1" });
    const m = await mountMode();
    toggle(m.root)?.focus();
    await press(m, toggle(m.root));
    expect((m.root as ShadowRoot).activeElement).toBe(toggle(m.root));
  });

  it("AC-130: hides the direction icons of the toggle from assistive technology", async () => {
    installStorage();
    const m = await mountMode();
    const icons = queryAllDeep(toggle(m.root) ?? document.createElement("i"), "svg");
    expect([
      icons.length > 0,
      icons.every((icon) => icon.getAttribute("aria-hidden") === "true"),
    ]).toEqual([true, true]);
  });

  it("AC-130: operates the repeats in the opened panel", async () => {
    installStorage();
    const m = await mountMode();
    await press(m, toggle(m.root));
    await press(m, radio(m.root, 3));
    expect(radio(m.root, 3)?.getAttribute("aria-checked")).toBe("true");
  });

  it("AC-130: changes the default mode in the opened panel", async () => {
    installStorage();
    const m = await mountMode({ helper: "mop" });
    await press(m, toggle(m.root));
    const select = modeSelect(m.root) as HTMLSelectElement;
    select.value = "vacuum";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(m.card);
    expect(helperCalls(m.hass)).toEqual([
      ["input_select", "select_option", { entity_id: HELPER_ID, option: "vacuum" }],
    ]);
  });

  it("AC-130: toggles while the start call is pending", async () => {
    installStorage();
    const pending = deferred();
    const m = await mountMode({ sendCommand: () => pending.promise }, false);
    await startRooms(m);
    await press(m, toggle(m.root));
    expect(expanded(m.root)).toBe("true");
  });

  it("AC-130: keeps the repeat radios locked in the opened panel while the start is pending", async () => {
    installStorage();
    const pending = deferred();
    const m = await mountMode({ sendCommand: () => pending.promise }, false);
    await startRooms(m);
    await press(m, toggle(m.root));
    expect(radio(m.root, 2)?.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("warning in the header (AC-131)", () => {
  const invalid = { helper: "turbo", helperOptions: ["turbo", "mop"] };

  it("AC-131: shows Standardmodus prüfen for an invalid helper value", async () => {
    installStorage();
    const m = await mountMode(invalid);
    expect(headerText(m.root)).toMatch(/1×,.*Standardmodus prüfen/);
  });

  it("AC-131: shows Check default mode in English", async () => {
    installStorage();
    const m = await mountMode({ ...invalid, language: "en" });
    expect(headerText(m.root)).toMatch(/1×,.*Check default mode/);
  });

  it("AC-131: replaces the mode name by the warning", async () => {
    installStorage();
    const m = await mountMode(invalid);
    expect(headerText(m.root)).not.toMatch(/Wischen|turbo/);
  });

  it("AC-131: keeps the area closed despite the warning", async () => {
    installStorage();
    const m = await mountMode(invalid);
    expect([expanded(m.root), panel(m.root)?.hasAttribute("hidden")]).toEqual(["false", true]);
  });

  it("AC-131: stores nothing because of the warning", async () => {
    const store = installStorage();
    await mountMode(invalid);
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it("AC-131: keeps a stored open state when the warning appears", async () => {
    installStorage({ [KEY]: "1" });
    const m = await mountMode(invalid);
    expect(expanded(m.root)).toBe("true");
  });

  it("AC-131: shows the warning when no helper option fits the select", async () => {
    installStorage();
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "eco"] });
    expect(headerText(m.root)).toMatch(/Standardmodus prüfen/);
  });

  it("AC-131: includes the warning in the accessible name", async () => {
    installStorage();
    const m = await mountMode(invalid);
    expect(nameOf(toggle(m.root))).toMatch(/Standardmodus prüfen/);
  });

  it("AC-131: removes the warning when the cause is gone", async () => {
    installStorage();
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop", "vacuum"] });
    await m.update(withHelper(m.hass, "mop"));
    await flush(m.card);
    expect(headerText(m.root)).toMatch(/1×,\s*Wischen/);
  });

  it("AC-131: shows no warning while the helper is merely unavailable", async () => {
    installStorage();
    const m = await mountMode({ helper: "unavailable" });
    expect(headerText(m.root)).not.toMatch(/Standardmodus prüfen/);
  });

  it("AC-131: shows no warning for a valid helper value", async () => {
    installStorage();
    const m = await mountMode({ helper: "mop" });
    expect(headerText(m.root)).not.toMatch(/Standardmodus prüfen/);
  });

  it("AC-131: shows the warning in the header after a failed helper change and closing", async () => {
    installStorage();
    const m = await mountMode({
      helper: "mop",
      helperSelectOption: () => Promise.reject(new Error("denied")),
    });
    await openSettings(m.card);
    const select = modeSelect(m.root) as HTMLSelectElement;
    select.value = "vacuum";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(m.card);
    await press(m, toggle(m.root));
    expect(headerText(m.root)).toMatch(/Standardmodus prüfen/);
  });

  it("AC-131: shows the warning text of the picker when the area is opened", async () => {
    installStorage();
    const m = await mountMode(invalid);
    await press(m, toggle(m.root));
    const warning = queryAllDeep(m.root, ".rooms .rooms-mode-warning")[0];
    expect([
      insidePanel(m.root, warning),
      isConcealed(warning),
      deepText(warning as Element),
    ]).toEqual([true, false, expect.stringContaining("turbo")]);
  });
});

describe("start errors stay outside (AC-132)", () => {
  const invalid = { helper: "turbo", helperOptions: ["turbo", "mop"] };

  it("AC-132: shows the invalid-value error at the start button while the area is closed", async () => {
    installStorage();
    const m = await mountMode(invalid);
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(/turbo/);
  });

  it("AC-132: keeps that error outside the panel", async () => {
    installStorage();
    const m = await mountMode(invalid);
    await startRooms(m);
    const alert = filledAlerts(queryAllDeep(m.root, ".rooms")[0] as Element)[0];
    expect([alert !== undefined, insidePanel(m.root, alert), isConcealed(alert)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("AC-132: leaves the closed area closed after the failed start", async () => {
    installStorage();
    const m = await mountMode(invalid);
    await startRooms(m);
    expect(expanded(m.root)).toBe("false");
  });

  it("AC-132: leaves the open area open after the failed start", async () => {
    installStorage({ [KEY]: "1" });
    const m = await mountMode(invalid);
    await startRooms(m);
    expect(expanded(m.root)).toBe("true");
  });

  it("AC-132: writes nothing to storage after the failed start", async () => {
    const store = installStorage();
    const m = await mountMode(invalid);
    await startRooms(m);
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it("AC-124: keeps the lock hint outside the panel and attached to the start button", async () => {
    installStorage();
    const m = await mountMode({ vacuum_state: "cleaning" });
    await press(m, chip(m.root, "Küche"));
    const id = roomStart(m.root)?.getAttribute("aria-describedby") ?? "";
    const hint = queryAllDeep(m.root, ".rooms *").find((el) => el.id === id && id !== "");
    expect([hint !== undefined, insidePanel(m.root, hint), isConcealed(hint)]).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe("remembering the state (AC-133)", () => {
  it("AC-133: stores 1 under the entity key when the user opens the area", async () => {
    const store = installStorage();
    const m = await mountMode();
    await press(m, toggle(m.root));
    expect(store.data.get(KEY)).toBe("1");
  });

  it("AC-133: stores 0 under the entity key when the user closes the area", async () => {
    const store = installStorage();
    const m = await mountMode();
    await press(m, toggle(m.root));
    await press(m, toggle(m.root));
    expect(store.data.get(KEY)).toBe("0");
  });

  it("AC-133: writes exactly once per toggle", async () => {
    const store = installStorage();
    const m = await mountMode();
    await press(m, toggle(m.root));
    expect(store.setItem).toHaveBeenCalledTimes(1);
  });

  it("AC-133: does not write while rendering or on hass updates", async () => {
    const store = installStorage();
    const m = await mountMode({ helper: "mop" });
    await m.update(withHelper(m.hass, "vacuum"));
    await flush(m.card);
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it("AC-133: shows the area open when 1 is stored", async () => {
    installStorage({ [KEY]: "1" });
    const m = await mountMode();
    expect([expanded(m.root), panel(m.root)?.hasAttribute("hidden")]).toEqual(["true", false]);
  });

  it("AC-133: shows the area closed when 0 is stored", async () => {
    installStorage({ [KEY]: "0" });
    const m = await mountMode();
    expect(expanded(m.root)).toBe("false");
  });

  it.each(["yes", "true", "", "2", "{}"])(
    "AC-133: shows the area closed for the unreadable stored value %j",
    async (value) => {
      installStorage({ [KEY]: value });
      const m = await mountMode();
      expect(expanded(m.root)).toBe("false");
    },
  );

  it("AC-133: ignores the state stored for another vacuum", async () => {
    installStorage({ "roborock-card:settings-open:vacuum.other": "1" });
    const m = await mountMode();
    expect(expanded(m.root)).toBe("false");
  });

  it("AC-133: restores the state when the card is attached again", async () => {
    installStorage();
    const first = await mountMode();
    await press(first, toggle(first.root));
    first.card.remove();
    const second = await mountMode();
    expect(expanded(second.root)).toBe("true");
  });

  it("AC-133: shows the area closed without a crash when reading the storage throws", async () => {
    installStorage({ [KEY]: "1" }, { get: true });
    const m = await mountMode();
    expect(expanded(m.root)).toBe("false");
  });

  it("AC-133: toggles for the session without a message when writing throws", async () => {
    installStorage({}, { set: true });
    const m = await mountMode();
    await press(m, toggle(m.root));
    expect([expanded(m.root), roomsAlerts(m.root)]).toEqual(["true", ""]);
  });

  it("AC-133: toggles for the session when there is no storage at all", async () => {
    installStorage();
    vi.stubGlobal("localStorage", undefined);
    Object.defineProperty(window, "localStorage", { value: undefined, configurable: true });
    const m = await mountMode();
    await press(m, toggle(m.root));
    expect(expanded(m.root)).toBe("true");
  });
});
