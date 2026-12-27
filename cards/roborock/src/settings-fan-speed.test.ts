import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, DEFAULT_FEATURES, deferred, ROBOT_FEATURES } from "./controls-fixtures";
import "./index";
import {
  callsOf,
  HELPER_ID,
  hassForMode,
  MODE_ID,
  type ModeHassOptions,
  withEntityState,
  withHelper,
} from "./mode-fixtures";
import {
  deepText,
  groupName,
  mountCard,
  openSettings,
  queryAllDeep,
  settle,
  startButton,
} from "./test-dom";

/*
 * Fan speed ("Saugstärke") in the card (increment 16e; AC-194, AC-195, AC-199, AC-200, AC-201, AC-206,
 * AC-207, AC-210 to AC-216, AC-217, AC-219; ADR 0006 X-3, X-4, X-8). The ui-designer may refine the look,
 * not the contract. Expected DOM (simplest variant), inside the panel `.rooms-settings-panel`:
 * - Wrapper `.settings-fan` (like `.settings-repeats`), rendered between the mode picker (`.rooms-mode`)
 *   and the repeats `.settings-repeats`. It is not rendered at all when the choice does not exist.
 * - In it: the shared `segmentedChoice` (group `.segmented[role=radiogroup]` named by the visible caption
 *   i18n `strength_fan_title`: de "Saugstärke" / en "Suction power"), the current-value text
 *   `.segmented-value` (label of a value outside the options, "–" without value; empty otherwise), the
 *   hint `.strength-hint` and the persistent live region `.strength-error` with `aria-live="polite"`
 *   (spec AC-216 and ADR X-4 say polite; the brief said role=alert: polite is binding).
 * - The group's `aria-describedby` points to `.strength-hint` while a hint shows and to `.strength-error`
 *   while an error shows (AC-212, AC-219).
 * - i18n keys: `strength_fan_title`, `strength_unavailable` (de "Nicht verfügbar" / en "Not available"),
 *   `strength_locked_mode` (de "In diesem Modus nicht einstellbar" / en "Not adjustable in this mode"),
 *   `strength_fan_error` (de "Saugstärke konnte nicht gesetzt werden" / en "Could not set suction power").
 * - Service call: `vacuum.set_fan_speed` with `{ entity_id, fan_speed }`. The send function checks
 *   `hass.connected !== false` (ADR X-4; `hostDisconnected` flushes first).
 * The default helper here is `vac_and_mop` (governing mode shows both choices); fixtures of the mode suites
 * default to `mop`, which would hide the fan speed (AC-206).
 * Not automated (visual check by the ui-designer): look in light/dark, 320 px, 44 px targets.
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

const FAN_LIST = ["quiet", "balanced", "turbo", "max", "max_plus", "off", "smart_mode", "custom"];
const FAN_ID = "vacuum.robert";

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** Lets `ms` of fake time pass and the card render. */
async function tick(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

/** Copy of `hass` with changed vacuum attributes (`undefined` removes one); keeps the callService spy. */
function withVacuumAttributes(hass: ControlsHass, patch: Record<string, unknown>): ControlsHass {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  const attributes: Record<string, unknown> = { ...vacuum.attributes, ...patch };
  for (const key of Object.keys(patch)) if (patch[key] === undefined) delete attributes[key];
  return { ...hass, states: { ...hass.states, [FAN_ID]: { ...vacuum, attributes } } };
}

const withVacuum = (hass: ControlsHass, state: string): ControlsHass => {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return { ...hass, states: { ...hass.states, [FAN_ID]: { ...vacuum, state } } };
};

interface FanOptions extends ModeHassOptions {
  /** Attribute `fan_speed`; `undefined` removes it. Default "balanced". */
  fan_speed?: string;
  /** Attribute `fan_speed_list`; `undefined` removes it. */
  fan_speed_list?: unknown;
  /** Answer of vacuum.set_fan_speed; default is an immediate success. */
  setFanSpeed?: () => Promise<unknown>;
}

/** Mounts the card with a fan-speed vacuum; `helper` false means no `cleaning_mode_helper`. */
async function mountFan(options: FanOptions = {}, helper = true) {
  const { setFanSpeed, ...rest } = options;
  const fan_speed = "fan_speed" in options ? options.fan_speed : "balanced";
  const fan_speed_list = "fan_speed_list" in options ? options.fan_speed_list : FAN_LIST;
  const base = hassForMode({ helper: "vac_and_mop", ...rest });
  const original = base.callService.getMockImplementation();
  base.callService.mockImplementation((...args: unknown[]) =>
    args[0] === "vacuum" && args[1] === "set_fan_speed" && setFanSpeed
      ? setFanSpeed()
      : (original?.(...args) ?? Promise.resolve({ context: {} })),
  );
  const hass = withVacuumAttributes(base, { fan_speed, fan_speed_list });
  const mounted = await mountCard(hass, helper ? { cleaning_mode_helper: HELPER_ID } : {});
  await flush(mounted.card);
  return { ...mounted, hass };
}

const fanArea = (root: ParentNode) =>
  queryAllDeep(root, ".settings-fan")[0] as HTMLElement | undefined;
const fanGroup = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) =>
    /Saugstärke|Suction power/i.test(groupName(g)),
  ) as HTMLElement | undefined;
const fanRadios = (root: ParentNode): HTMLElement[] => {
  const group = fanGroup(root);
  return group ? (queryAllDeep(group, '[role="radio"]') as HTMLElement[]) : [];
};
const repeatGroup = (root: ParentNode) =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) => /Wiederholungen/.test(groupName(g)));
const modeSelect = (root: ParentNode) => queryAllDeep(root, ".rooms-mode select")[0];
const toggle = (root: ParentNode) =>
  queryAllDeep(root, ".rooms-settings-toggle")[0] as HTMLElement | undefined;
const settingsArea = (root: ParentNode) => queryAllDeep(root, ".rooms-settings")[0];

const labels = (root: ParentNode): (string | undefined)[] =>
  fanRadios(root).map((r) => r.textContent?.trim());
const checkedLabel = (root: ParentNode): string | null =>
  fanRadios(root)
    .find((r) => r.getAttribute("aria-checked") === "true")
    ?.textContent?.trim() ?? null;
/** Text of the first match inside the fan area; null when the area or the element is missing. */
const textIn = (root: ParentNode, selector: string): string | null => {
  const area = fanArea(root);
  const el = area ? queryAllDeep(area, selector)[0] : undefined;
  return el ? deepText(el) : null;
};
const valueText = (root: ParentNode): string | null => textIn(root, ".segmented-value");
const errorText = (root: ParentNode): string | null => textIn(root, ".strength-error");
const errorRegion = (root: ParentNode) => {
  const area = fanArea(root);
  return area ? (queryAllDeep(area, ".strength-error")[0] as HTMLElement | undefined) : undefined;
};
const hintText = (root: ParentNode): string => textIn(root, ".strength-hint") ?? "";

/** Text of the elements the fan group points to with `aria-describedby`. */
function describedText(root: ParentNode): string {
  const group = fanGroup(root);
  const scope = group?.getRootNode() as ShadowRoot | undefined;
  return (group?.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => deepText(scope?.getElementById(id) ?? document.createElement("i")))
    .join(" ");
}

const fanCalls = (hass: ControlsHass) => callsOf(hass, "vacuum", "set_fan_speed");
const callData = (call: unknown[] | undefined) => call?.[2];

/** Clicks like a user; fails loudly when the element does not exist (no vacuous passes). */
function click(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: element to click not found");
  el.click();
}

/** Presses ArrowRight on a segment; fails loudly when it does not exist. */
function arrowRight(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: segment for the key not found");
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
  );
}

describe("fan speed choice in the settings area (AC-194, AC-210)", () => {
  it("AC-194: offers the real options in device order, without off, smart_mode and custom", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    expect(labels(root)).toEqual(["Leise", "Ausgewogen", "Turbo", "Max", "Max+"]);
  });

  it("AC-194: names the group by the visible caption Saugstärke", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const id = fanGroup(root)?.getAttribute("aria-labelledby") ?? "";
    const caption = (root as ShadowRoot).getElementById(id);
    expect([caption?.textContent?.trim(), fanGroup(root)?.classList.contains("segmented")]).toEqual(
      ["Saugstärke", true],
    );
  });

  it("AC-194: marks the segment of fan_speed as chosen", async () => {
    const { root, card } = await mountFan({ fan_speed: "turbo" });
    await openSettings(card);
    expect(checkedLabel(root)).toBe("Turbo");
  });

  it("AC-194: shows the English caption and labels with an English hass", async () => {
    const { root, card } = await mountFan({ language: "en" });
    await openSettings(card);
    expect([groupName(fanGroup(root) as Element), labels(root)]).toEqual([
      "Suction power",
      ["Quiet", "Balanced", "Turbo", "Max", "Max+"],
    ]);
  });

  it("AC-45: shows an unknown option as readable raw value", async () => {
    const { root, card } = await mountFan({ fan_speed_list: ["quiet", "mop_after_vacuum"] });
    await openSettings(card);
    expect(labels(root)).toEqual(["Leise", "Mop after vacuum"]);
  });

  it("AC-194: follows a changed fan_speed_list without reload", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    await update(withVacuumAttributes(hass, { fan_speed_list: ["quiet", "turbo", "off"] }));
    expect(labels(root)).toEqual(["Leise", "Turbo"]);
  });

  it("AC-194: shows the label of a value outside the options next to the caption and chooses none", async () => {
    const { root, card } = await mountFan({ fan_speed: "off" });
    await openSettings(card);
    expect([checkedLabel(root), valueText(root)]).toEqual([null, "Aus"]);
  });

  it("AC-203: lets Tab reach the first segment when none is chosen", async () => {
    const { root, card } = await mountFan({ fan_speed: "off" });
    await openSettings(card);
    expect(fanRadios(root).map((r) => r.getAttribute("tabindex"))).toEqual([
      "0",
      "-1",
      "-1",
      "-1",
      "-1",
    ]);
  });

  it("AC-194: shows a dash as value when fan_speed is missing", async () => {
    const { root, card } = await mountFan({ fan_speed: undefined });
    await openSettings(card);
    expect([checkedLabel(root), valueText(root)]).toEqual([null, "–"]);
  });

  it("AC-194: shows a dash as value when fan_speed is empty", async () => {
    const { root, card } = await mountFan({ fan_speed: "" });
    await openSettings(card);
    expect([checkedLabel(root), valueText(root)]).toEqual([null, "–"]);
  });

  it("AC-194: shows no value text for a chosen segment", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    expect(valueText(root)).toBeNull();
  });

  it("AC-210: puts the fan speed between the mode select and the repeats", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const precedes = (a: Element | undefined, b: Element | undefined) =>
      !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([
      precedes(modeSelect(root), fanGroup(root)),
      precedes(fanGroup(root), repeatGroup(root)),
    ]).toEqual([true, true]);
  });

  it("AC-210: renders the fan speed inside the settings panel", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const panel = queryAllDeep(root, ".rooms-settings-panel")[0];
    expect(panel?.contains(fanArea(root) ?? null)).toBe(true);
  });

  it("AC-210: has no positive tabindex in the fan speed choice", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const positive = fanRadios(root).filter((r) => Number(r.getAttribute("tabindex")) > 0);
    expect([fanRadios(root).length, positive]).toEqual([5, []]);
  });

  it("AC-202: keeps the fan speed out of the header toggle", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    expect([
      fanRadios(root).length,
      /Saugstärke|Suction|Leise|Ausgewogen|Turbo|Max/i.test(deepText(toggle(root) as Element)),
    ]).toEqual([5, false]);
  });

  it("AC-202: takes the fan speed out of the page while the area is closed", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    click(toggle(root));
    await flush(card);
    const panel = queryAllDeep(root, ".rooms-settings-panel")[0];
    expect([
      fanRadios(root).length,
      toggle(root)?.getAttribute("aria-expanded"),
      panel?.hasAttribute("inert") || panel?.hasAttribute("hidden"),
    ]).toEqual([5, "false", true]);
  });
});

describe("fan speed only with FAN_SPEED and a usable list (AC-194, AC-195, AC-48)", () => {
  it("AC-194: has no choice without the FAN_SPEED flag", async () => {
    const { root, card } = await mountFan({ supported_features: ROBOT_FEATURES & ~32 });
    await openSettings(card);
    expect([fanGroup(root), fanArea(root)]).toEqual([undefined, undefined]);
  });

  it.each([
    ["is empty", []],
    ["is missing", undefined],
    ["has only pseudo options", ["off", "smart_mode", "custom"]],
    ["is no list", "quiet"],
  ])("AC-194: has no choice when fan_speed_list %s", async (_label, list) => {
    const { root, card } = await mountFan({ fan_speed_list: list });
    await openSettings(card);
    expect([fanGroup(root), fanArea(root)]).toEqual([undefined, undefined]);
  });

  it("AC-194: leaves the other settings in place when the choice is missing", async () => {
    const { root, card } = await mountFan({ fan_speed_list: [] });
    await openSettings(card);
    expect([modeSelect(root) !== undefined, repeatGroup(root) !== undefined]).toEqual([true, true]);
  });
});

describe("fan speed independent of the room list (AC-217)", () => {
  it("AC-217: shows the fan speed without a room area", async () => {
    const { root, card } = await mountFan({ supported_features: DEFAULT_FEATURES });
    await openSettings(card);
    expect([fanGroup(root) !== undefined, repeatGroup(root)]).toEqual([true, undefined]);
  });

  it("AC-217: creates the area for the fan speed alone (no helper, no room list)", async () => {
    const { root, card } = await mountFan(
      { supported_features: DEFAULT_FEATURES, mode: null },
      false,
    );
    await openSettings(card);
    expect([settingsArea(root) !== undefined, fanGroup(root) !== undefined]).toEqual([true, true]);
  });

  it("AC-217: renders the fan speed outside the room area", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const rooms = queryAllDeep(root, ".rooms")[0];
    expect([fanGroup(root) !== undefined, rooms?.contains(fanGroup(root) ?? null)]).toEqual([
      true,
      false,
    ]);
  });
});

describe("visibility by the governing mode (AC-206, AC-207)", () => {
  it.each([
    ["vacuum", true],
    ["vac_and_mop", true],
    ["mop", false],
    ["mop_after_vacuum", true],
  ])("AC-206: with the helper on %s the fan speed exists: %s", async (mode, exists) => {
    const modes = ["vacuum", "vac_and_mop", "mop", "mop_after_vacuum"];
    const { root, card } = await mountFan({
      helper: mode,
      helperOptions: modes,
      modeOptions: modes,
    });
    await openSettings(card);
    expect(fanGroup(root) !== undefined).toBe(exists);
  });

  it("AC-206: leaves a hidden fan speed out of the Tab order and the page", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    const before = fanRadios(root).length;
    await update(withHelper(hass, "mop"));
    expect([
      before,
      fanGroup(root),
      fanArea(root),
      queryAllDeep(root, ".settings-fan [tabindex]"),
    ]).toEqual([5, undefined, undefined, []]);
  });

  it("AC-206: follows the select of a running robot, not the helper", async () => {
    const { root, card, hass, update } = await mountFan({ helper: "vac_and_mop", mode: "mop" });
    await openSettings(card);
    const docked = fanGroup(root) !== undefined;
    await update(withVacuum(hass, "cleaning"));
    expect([docked, fanGroup(root)]).toEqual([true, undefined]);
  });

  it("AC-206: shows the fan speed for a running robot in vacuum mode although the helper says mop", async () => {
    const { root, card } = await mountFan({
      vacuum_state: "cleaning",
      helper: "mop",
      mode: "vacuum",
    });
    await openSettings(card);
    expect(fanGroup(root) !== undefined).toBe(true);
  });

  it("AC-207: shows the fan speed when no mode can be determined", async () => {
    const { root, card } = await mountFan({ mode: null }, false);
    await openSettings(card);
    expect(fanGroup(root) !== undefined).toBe(true);
  });

  it("AC-207: shows the fan speed when the select is unavailable", async () => {
    const { root, card } = await mountFan({ mode: "unavailable" }, false);
    await openSettings(card);
    expect(fanGroup(root) !== undefined).toBe(true);
  });

  it("AC-208: hides the fan speed when the helper changes to mop and shows it again", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    await update(withHelper(hass, "mop"));
    const hidden = fanGroup(root);
    await update(withHelper(hass, "vacuum"));
    expect([hidden, checkedLabel(root)]).toEqual([undefined, "Ausgewogen"]);
  });
});

describe("choosing sends after one second (AC-195, AC-211)", () => {
  it("AC-195: shows the chosen value at once", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    expect(checkedLabel(root)).toBe("Turbo");
  });

  it("AC-195: sends nothing before the delay has passed", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 999);
    expect(fanCalls(hass)).toEqual([]);
  });

  it("AC-195: calls vacuum.set_fan_speed once with the chosen value after one second", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(fanCalls(hass).map((c) => callData(c))).toEqual([
      { entity_id: FAN_ID, fan_speed: "turbo" },
    ]);
  });

  it("AC-195: sends nothing more after the call", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 10000);
    expect(fanCalls(hass)).toHaveLength(1);
  });

  it("AC-195: sends nothing when the chosen value equals the device value", async () => {
    const { root, card, hass } = await mountFan({ fan_speed: "balanced" });
    await openSettings(card);
    click(fanRadios(root)[1]);
    await tick(card, 5000);
    expect(fanCalls(hass)).toEqual([]);
  });

  it("AC-211: sends only the last of several quick choices, one second after it", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 500);
    click(fanRadios(root)[3]);
    await tick(card, 500);
    click(fanRadios(root)[0]);
    await tick(card, 999);
    const before = fanCalls(hass).length;
    await tick(card, 1);
    expect([before, fanCalls(hass).map((c) => callData(c))]).toEqual([
      0,
      [{ entity_id: FAN_ID, fan_speed: "quiet" }],
    ]);
  });

  it("AC-211: restarts the delay with every choice", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 900);
    click(fanRadios(root)[3]);
    await tick(card, 900);
    expect(fanCalls(hass)).toEqual([]);
  });

  it("AC-211: sends nothing when the user returns to the device value within the delay", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 300);
    click(fanRadios(root)[1]);
    await tick(card, 5000);
    expect(fanCalls(hass)).toEqual([]);
  });

  it("AC-203: chooses the next segment with the arrow key and sends it once", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    arrowRight(fanRadios(root)[1]);
    await flush(card);
    arrowRight(fanRadios(root)[2]);
    await flush(card);
    const shown = checkedLabel(root);
    await tick(card, 1000);
    expect([shown, fanCalls(hass).map((c) => callData(c))]).toEqual([
      "Max",
      [{ entity_id: FAN_ID, fan_speed: "max" }],
    ]);
  });

  it("AC-220: skips the pseudo options with the arrow key at the end of the list", async () => {
    const { root, card } = await mountFan({ fan_speed: "max_plus" });
    await openSettings(card);
    arrowRight(fanRadios(root)[4]);
    await flush(card);
    expect(checkedLabel(root)).toBe("Leise");
  });

  it("AC-195: follows the device value after the call returned", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    const devicePrefers = checkedLabel(root);
    await update(withVacuumAttributes(hass, { fan_speed: "turbo" }));
    expect([devicePrefers, checkedLabel(root)]).toEqual(["Ausgewogen", "Turbo"]);
  });

  it("AC-195: keeps the chosen value shown while the call is running", async () => {
    const slow = deferred();
    const { root, card } = await mountFan({ setFanSpeed: () => slow.promise });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(checkedLabel(root)).toBe("Turbo");
  });

  it("AC-213: keeps the pending value shown and sends it once after an external change", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 400);
    await update(withVacuumAttributes(hass, { fan_speed: "max" }));
    const shown = checkedLabel(root);
    await tick(card, 600);
    expect([shown, fanCalls(hass).map((c) => callData(c))]).toEqual([
      "Turbo",
      [{ entity_id: FAN_ID, fan_speed: "turbo" }],
    ]);
  });

  it("AC-193: sends no fan speed call when a repeat is chosen", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(queryAllDeep(repeatGroup(root) ?? root, '[role="radio"]')[2] as HTMLElement);
    await tick(card, 5000);
    expect([fanRadios(root).length, fanCalls(hass)]).toEqual([5, []]);
  });

  it("AC-201: sends no fan speed call on its own when a start is triggered", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(startButton(root));
    await tick(card, 5000);
    expect([fanRadios(root).length, fanCalls(hass)]).toEqual([5, []]);
  });
});

describe("changeable during a run (AC-200)", () => {
  it.each(["cleaning", "paused", "returning", "docked", "idle", "error"])(
    "AC-200: sends the chosen value while the vacuum is %s",
    async (vacuum_state) => {
      const { root, card, hass } = await mountFan({ vacuum_state });
      await openSettings(card);
      click(fanRadios(root)[3]);
      await tick(card, 1000);
      expect(fanCalls(hass).map((c) => callData(c))).toEqual([
        { entity_id: FAN_ID, fan_speed: "max" },
      ]);
    },
  );

  it("AC-200: keeps the choice operable while a start waits for the robot", async () => {
    const { root, card, hass } = await mountFan({ vacuumStart: () => new Promise(() => {}) });
    await openSettings(card);
    click(startButton(root));
    await flush(card);
    click(fanRadios(root)[3]);
    await tick(card, 1000);
    expect(fanCalls(hass)).toHaveLength(1);
  });
});

describe("sending at once (AC-215)", () => {
  it("AC-215: sends a pending value at once when the area is closed", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    click(toggle(root));
    await flush(card);
    const early = fanCalls(hass).map((c) => callData(c));
    await tick(card, 5000);
    expect([early, fanCalls(hass)]).toEqual([
      [{ entity_id: FAN_ID, fan_speed: "turbo" }],
      [expect.anything()],
    ]);
  });

  it("AC-215: sends a pending value at once when a mode change hides the choice", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    await update(withHelper(hass, "mop"));
    const early = fanCalls(hass).map((c) => callData(c));
    await tick(card, 5000);
    expect([early, fanCalls(hass)]).toEqual([
      [{ entity_id: FAN_ID, fan_speed: "turbo" }],
      [expect.anything()],
    ]);
  });

  it("AC-215: sends a pending value when the card is removed", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    card.remove();
    await vi.advanceTimersByTimeAsync(0);
    const early = fanCalls(hass).map((c) => callData(c));
    await vi.advanceTimersByTimeAsync(5000);
    expect([early, fanCalls(hass)]).toEqual([
      [{ entity_id: FAN_ID, fan_speed: "turbo" }],
      [expect.anything()],
    ]);
  });

  it("AC-215: discards a pending value when the card is removed while HA reports no connection", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    await update({ ...hass, connected: false } as ControlsHass);
    card.remove();
    await vi.advanceTimersByTimeAsync(5000);
    expect(fanCalls(hass)).toEqual([]);
  });

  it("AC-215: shows no error on a removed card when the late call fails", async () => {
    const { root, card } = await mountFan({ setFanSpeed: () => Promise.reject(new Error("gone")) });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    card.remove();
    await vi.advanceTimersByTimeAsync(5000);
    expect(errorText(root)).toBe("");
  });

  it("AC-215: discards a pending value when the vacuum entity changes", async () => {
    const { root, card, hass } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    await tick(card, 5000);
    expect(fanCalls(hass)).toEqual([]);
  });
});

describe("unavailable vacuum and failures (AC-199, AC-212, AC-214)", () => {
  it.each(["unavailable", "unknown"])(
    "AC-214: discards a pending value when the vacuum becomes %s",
    async (state) => {
      const { root, card, hass, update } = await mountFan();
      await openSettings(card);
      click(fanRadios(root)[2]);
      await flush(card);
      await update(withVacuum(hass, state));
      await tick(card, 5000);
      expect(fanCalls(hass)).toEqual([]);
    },
  );

  it.each(["unavailable", "unknown"])(
    "AC-199: locks every segment with a hint while the vacuum is %s",
    async (vacuum_state) => {
      const { root, card } = await mountFan({ vacuum_state });
      await openSettings(card);
      expect([fanRadios(root).map((r) => r.getAttribute("aria-disabled")), hintText(root)]).toEqual(
        [["true", "true", "true", "true", "true"], expect.stringMatching(/nicht verfügbar/i)],
      );
    },
  );

  it("AC-199: names the unavailable hint in English", async () => {
    const { root, card } = await mountFan({ vacuum_state: "unavailable", language: "en" });
    await openSettings(card);
    expect(hintText(root)).toMatch(/not available/i);
  });

  it("AC-199: sends nothing when a segment of the locked choice is clicked", async () => {
    const { root, card, hass } = await mountFan({ vacuum_state: "unavailable" });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 5000);
    expect([fanCalls(hass), checkedLabel(root)]).toEqual([[], "Ausgewogen"]);
  });

  it("AC-199: has no aria-disabled segment and no hint for an available vacuum", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    expect([
      fanRadios(root).length,
      fanRadios(root).filter((r) => r.hasAttribute("aria-disabled")),
      hintText(root),
    ]).toEqual([5, [], ""]);
  });

  it("AC-212: renders the error region empty and polite from the start", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    const region = errorRegion(root);
    expect([region?.getAttribute("aria-live"), errorText(root)]).toEqual(["polite", ""]);
  });

  it("AC-212: shows the error at the choice when the call fails", async () => {
    const { root, card } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(errorText(root)).toBe("Saugstärke konnte nicht gesetzt werden");
  });

  it("AC-212: shows the English error with an English hass", async () => {
    const { root, card } = await mountFan({
      language: "en",
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(errorText(root)).toBe("Could not set suction power");
  });

  it("AC-212: falls back to the device value when the call fails", async () => {
    const { root, card } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(checkedLabel(root)).toBe("Ausgewogen");
  });

  it("AC-212: assigns the error to the group by aria-describedby", async () => {
    const { root, card } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(describedText(root)).toContain("Saugstärke konnte nicht gesetzt werden");
  });

  it("AC-212: does not repeat a failed call", async () => {
    const { root, card, hass } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 10000);
    expect(fanCalls(hass)).toHaveLength(1);
  });

  it("AC-212: clears the error with the next choice", async () => {
    const { root, card } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    click(fanRadios(root)[3]);
    await flush(card);
    expect(errorText(root)).toBe("");
  });

  it("AC-212: shows no error and no extra text after a successful call", async () => {
    const { root, card } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(errorText(root)).toBe("");
  });

  it("AC-212: leaves the header toggle unchanged by an error", async () => {
    const { root, card } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    const before = deepText(toggle(root) as Element);
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(deepText(toggle(root) as Element)).toBe(before);
  });

  it("AC-212: drops the error when the choice disappears with the mode", async () => {
    const { root, card, hass, update } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    await update(withHelper(hass, "mop"));
    await update(withHelper(hass, "vac_and_mop"));
    expect(errorText(root)).toBe("");
  });
});

describe("locked in custom and smart_mode (AC-219)", () => {
  it.each(["custom", "smart_mode"])(
    "AC-219: shows the choice locked with helper %s",
    async (mode) => {
      const { root, card } = await mountFan({ helper: mode });
      await openSettings(card);
      expect(fanRadios(root).map((r) => r.getAttribute("aria-disabled"))).toEqual([
        "true",
        "true",
        "true",
        "true",
        "true",
      ]);
    },
  );

  it("AC-219: locks the choice for a running robot in smart_mode", async () => {
    const { root, card } = await mountFan({ vacuum_state: "cleaning", mode: "smart_mode" });
    await openSettings(card);
    expect(fanRadios(root).map((r) => r.getAttribute("aria-disabled"))).toEqual(
      Array(5).fill("true"),
    );
  });

  it("AC-219: shows the device value in the locked choice", async () => {
    const { root, card } = await mountFan({ helper: "custom", fan_speed: "turbo" });
    await openSettings(card);
    expect(checkedLabel(root)).toBe("Turbo");
  });

  it("AC-219: names the hint In diesem Modus nicht einstellbar and assigns it to the group", async () => {
    const { root, card } = await mountFan({ helper: "custom" });
    await openSettings(card);
    expect([hintText(root), describedText(root)]).toEqual([
      "In diesem Modus nicht einstellbar",
      "In diesem Modus nicht einstellbar",
    ]);
  });

  it("AC-219: names the hint in English", async () => {
    const { root, card } = await mountFan({ helper: "custom", language: "en" });
    await openSettings(card);
    expect(hintText(root)).toBe("Not adjustable in this mode");
  });

  it("AC-219: replaces the unavailable hint by the mode hint", async () => {
    const { root, card } = await mountFan({ helper: "smart_mode", vacuum_state: "unavailable" });
    await openSettings(card);
    expect(hintText(root)).toBe("In diesem Modus nicht einstellbar");
  });

  it("AC-219: keeps the locked segments reachable by Tab (aria-disabled, no disabled attribute)", async () => {
    const { root, card } = await mountFan({ helper: "custom" });
    await openSettings(card);
    expect([
      fanRadios(root).some((r) => r.hasAttribute("disabled")),
      fanRadios(root).filter((r) => r.getAttribute("tabindex") === "0"),
    ]).toEqual([false, [fanRadios(root)[1]]]);
  });

  it("AC-219: neither changes the display nor sends when a locked segment is clicked", async () => {
    const { root, card, hass } = await mountFan({ helper: "custom" });
    await openSettings(card);
    click(fanRadios(root)[3]);
    await tick(card, 5000);
    expect([checkedLabel(root), fanCalls(hass)]).toEqual(["Ausgewogen", []]);
  });

  it("AC-219: neither changes the display nor sends on an arrow key in the locked choice", async () => {
    const { root, card, hass } = await mountFan({ helper: "custom" });
    await openSettings(card);
    arrowRight(fanRadios(root)[1]);
    await tick(card, 5000);
    expect([checkedLabel(root), fanCalls(hass)]).toEqual(["Ausgewogen", []]);
  });

  it("AC-219: discards a pending value without sending when the mode changes to custom", async () => {
    const { root, card, hass, update } = await mountFan();
    await openSettings(card);
    click(fanRadios(root)[2]);
    await flush(card);
    await update(withHelper(hass, "custom"));
    await tick(card, 5000);
    expect([fanCalls(hass), checkedLabel(root)]).toEqual([[], "Ausgewogen"]);
  });

  it("AC-219: clears an error when the mode changes to custom", async () => {
    const { root, card, hass, update } = await mountFan({
      setFanSpeed: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    await update(withHelper(hass, "custom"));
    expect(errorText(root)).toBe("");
  });

  it("AC-208: makes the choice operable again without reload when the mode changes back", async () => {
    const { root, card, hass, update } = await mountFan({ helper: "custom" });
    await openSettings(card);
    await update(withHelper(hass, "vac_and_mop"));
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect([
      fanRadios(root).filter((r) => r.hasAttribute("aria-disabled")),
      fanCalls(hass).map((c) => callData(c)),
    ]).toEqual([[], [{ entity_id: FAN_ID, fan_speed: "turbo" }]]);
  });

  it("AC-219: follows the select of a changed mode for a running robot", async () => {
    const { root, card, hass, update } = await mountFan({ vacuum_state: "cleaning" });
    await openSettings(card);
    await update(withEntityState(hass, MODE_ID, "custom"));
    expect(fanRadios(root).map((r) => r.getAttribute("aria-disabled"))).toEqual(
      Array(5).fill("true"),
    );
  });
});
