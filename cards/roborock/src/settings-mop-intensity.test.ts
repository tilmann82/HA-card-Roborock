import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateConfig } from "./config";
import { type ControlsHass, DEFAULT_FEATURES } from "./controls-fixtures";
import "./index";
import {
  callsOf,
  HELPER_ID,
  hassForMode,
  type ModeHassOptions,
  withEntityState,
  withHelper,
  withMode,
} from "./mode-fixtures";
import { RoborockCard } from "./roborock-card";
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
 * Mop intensity ("Wisch-Intensität") in the card (increment 16f; AC-196 to AC-199, AC-200, AC-201,
 * AC-206 to AC-209, AC-210 to AC-217, AC-219, AC-220; ADR 0006 X-3 to X-7, role decision A). Same
 * contract as the fan speed (settings-fan-speed.test.ts); the ui-designer may refine the look, not the
 * contract. Expected DOM, inside the panel `.rooms-settings-panel`:
 * - Wrapper `.settings-mop`, rendered between `.settings-fan` and `.settings-repeats` (after the mode
 *   picker `.rooms-mode`). It is not rendered at all when the choice does not exist or the governing
 *   mode hides it (removed from the page: not in the Tab order, not for screen readers).
 * - In it: the shared `segmentedChoice` (group `.segmented[role=radiogroup]` named by the visible caption
 *   i18n `strength_mop_title`: de "Wisch-Intensität" / en "Mop intensity"), the current-value text
 *   `.segmented-value` (label of a value outside the options, "–" without a usable value; absent
 *   otherwise), the hint `.strength-hint` and the persistent live region `.strength-error` with
 *   `aria-live="polite"`. The group's `aria-describedby` points to the hint while one shows and to the
 *   error while one shows.
 * - Ids: the fan and the mop group, their captions, hints and errors have distinct ids in the shadow root.
 * - i18n keys: `strength_mop_title`, `strength_mop_error` (de "Wisch-Intensität konnte nicht gesetzt
 *   werden" / en "Could not set mop intensity"); `strength_unavailable` and `strength_locked_mode` are
 *   shared with the fan speed.
 * - Entity: the select of the role `mop_intensity` (translation_key `mop_intensity`, or the override
 *   `entities.mop_intensity`); service call `select.select_option` with `{ entity_id, option }`. The send
 *   function checks `hass.connected !== false`. The card holds the sender and the choice input in the
 *   private fields `mopSender` and `mopInput` (like `fanSender`/`fanInput`).
 * - Config: `entities.mop_intensity` must be a `select` entity (message like AC-63); the editor label is
 *   "Wisch-Intensität" (the editor texts are German only by design, ADR 0006).
 * - Focus (AC-209): when a choice with focus is removed from the page by the mode, the focus moves to the
 *   mode select `.rooms-mode select`, without it to the toggle `.rooms-settings-toggle`; never to `body`.
 * The default helper here is `vac_and_mop` (both choices); fixtures of the mode suites default to `mop`.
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

const MOP_ID = "select.robert_mop_intensity";
const FAN_ID = "vacuum.robert";
/** Options of the real robot: the device reports off first (AC-196, AC-220). */
const MOP_OPTIONS = ["off", "mild", "standard", "intense", "extreme", "custom"];
const FAN_LIST = ["quiet", "balanced", "turbo", "max", "max_plus", "off", "smart_mode", "custom"];
const ALL_MODES = ["vacuum", "vac_and_mop", "mop", "mop_after_vacuum", "custom", "smart_mode"];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

/** Lets `ms` of fake time pass and the card render. */
async function tick(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

function withVacuumAttributes(hass: ControlsHass, patch: Record<string, unknown>): ControlsHass {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...hass,
    states: {
      ...hass.states,
      [FAN_ID]: { ...vacuum, attributes: { ...vacuum.attributes, ...patch } },
    },
  };
}

const withVacuum = (hass: ControlsHass, state: string): ControlsHass => {
  const vacuum = hass.states[FAN_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return { ...hass, states: { ...hass.states, [FAN_ID]: { ...vacuum, state } } };
};

const withMop = (hass: ControlsHass, state: string): ControlsHass =>
  withEntityState(hass, MOP_ID, state);

interface MopOptions extends ModeHassOptions {
  /** State of the mop intensity select; `null` omits the entity. Default "standard". */
  mop?: string | null;
  /** `options` attribute of the select. */
  mopOptions?: unknown;
  /** Also gives the vacuum a fan speed (default false). */
  withFan?: boolean;
  /** Answer of select.select_option for the mop intensity; default is an immediate success. */
  setMop?: () => Promise<unknown>;
  /** Entity id of the select (default `select.robert_mop_intensity`). */
  mopId?: string;
  /** False leaves the select out of the entity registry (only an override finds it). */
  registered?: boolean;
  /** Extra card config, e.g. `entities`. */
  config?: Record<string, unknown>;
}

/** Mounts the card with a mop intensity select; `helper` false means no `cleaning_mode_helper`. */
async function mountMop(options: MopOptions = {}, helper = true) {
  const {
    mop = "standard",
    mopOptions = MOP_OPTIONS,
    mopId = MOP_ID,
    registered = true,
    withFan,
    setMop,
    config,
    ...rest
  } = options;
  const base = hassForMode({ helper: "vac_and_mop", ...rest });
  const original = base.callService.getMockImplementation();
  base.callService.mockImplementation((...args: unknown[]) => {
    const data = args[2] as { entity_id?: string } | undefined;
    return args[0] === "select" &&
      args[1] === "select_option" &&
      data?.entity_id === MOP_ID &&
      setMop
      ? setMop()
      : (original?.(...args) ?? Promise.resolve({ context: {} }));
  });
  let hass: ControlsHass = base;
  if (mop !== null) {
    hass = {
      ...hass,
      states: {
        ...hass.states,
        [mopId]: {
          entity_id: mopId,
          state: mop,
          attributes: { friendly_name: "Robert Mop intensity", options: mopOptions },
        },
      },
      entities: {
        ...hass.entities,
        ...(registered
          ? {
              [mopId]: {
                entity_id: mopId,
                platform: "roborock",
                device_id: "dev_robert",
                translation_key: "mop_intensity",
              },
            }
          : {}),
      },
    };
  }
  if (withFan)
    hass = withVacuumAttributes(hass, { fan_speed: "balanced", fan_speed_list: FAN_LIST });
  const mounted = await mountCard(hass, {
    ...(helper ? { cleaning_mode_helper: HELPER_ID } : {}),
    ...config,
  });
  await flush(mounted.card);
  return { ...mounted, hass };
}

const mopArea = (root: ParentNode) =>
  queryAllDeep(root, ".settings-mop")[0] as HTMLElement | undefined;
const fanArea = (root: ParentNode) =>
  queryAllDeep(root, ".settings-fan")[0] as HTMLElement | undefined;
const groupBy = (root: ParentNode, name: RegExp): HTMLElement | undefined =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) => name.test(groupName(g))) as
    | HTMLElement
    | undefined;
const mopGroup = (root: ParentNode) => groupBy(root, /Wisch-Intensität|Mop intensity/i);
const fanGroup = (root: ParentNode) => groupBy(root, /Saugstärke|Suction power/i);
const repeatGroup = (root: ParentNode) => groupBy(root, /Wiederholungen/);
const radiosOf = (group: HTMLElement | undefined): HTMLElement[] =>
  group ? (queryAllDeep(group, '[role="radio"]') as HTMLElement[]) : [];
const mopRadios = (root: ParentNode) => radiosOf(mopGroup(root));
const fanRadios = (root: ParentNode) => radiosOf(fanGroup(root));
const modeSelect = (root: ParentNode) =>
  queryAllDeep(root, ".rooms-mode select")[0] as HTMLElement | undefined;
const toggle = (root: ParentNode) =>
  queryAllDeep(root, ".rooms-settings-toggle")[0] as HTMLElement | undefined;
const settingsArea = (root: ParentNode) => queryAllDeep(root, ".rooms-settings")[0];

const labels = (root: ParentNode): (string | undefined)[] =>
  mopRadios(root).map((r) => r.textContent?.trim());
const checkedLabel = (root: ParentNode): string | null =>
  mopRadios(root)
    .find((r) => r.getAttribute("aria-checked") === "true")
    ?.textContent?.trim() ?? null;
const textIn = (root: ParentNode, selector: string): string | null => {
  const area = mopArea(root);
  const el = area ? queryAllDeep(area, selector)[0] : undefined;
  return el ? deepText(el) : null;
};
const valueText = (root: ParentNode) => textIn(root, ".segmented-value");
const errorText = (root: ParentNode) => textIn(root, ".strength-error");
const hintText = (root: ParentNode): string => textIn(root, ".strength-hint") ?? "";
const errorRegion = (root: ParentNode) => {
  const area = mopArea(root);
  return area ? (queryAllDeep(area, ".strength-error")[0] as HTMLElement | undefined) : undefined;
};

/** Text of the elements the mop group points to with `aria-describedby`. */
function describedText(root: ParentNode): string {
  const group = mopGroup(root);
  const scope = group?.getRootNode() as ShadowRoot | undefined;
  return (group?.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => deepText(scope?.getElementById(id) ?? document.createElement("i")))
    .join(" ");
}

/** select.select_option calls at the mop intensity entity. */
const mopCalls = (hass: ControlsHass) =>
  callsOf(hass, "select", "select_option").filter(
    (c) => (c[2] as { entity_id?: string } | undefined)?.entity_id === MOP_ID,
  );
const mopData = (hass: ControlsHass) => mopCalls(hass).map((c) => c[2]);
const fanCalls = (hass: ControlsHass) => callsOf(hass, "vacuum", "set_fan_speed");

function click(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: element to click not found");
  el.click();
}

function arrowRight(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: segment for the key not found");
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
  );
}

function focusOn(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: element to focus not found");
  el.focus();
}

describe("config and editor (AC-198)", () => {
  const base = { type: "custom:roborock-card", entity: "vacuum.robert" };
  const messageOf = (config: unknown): string => {
    try {
      validateConfig(config);
    } catch (error) {
      return (error as Error).message;
    }
    return "";
  };

  it("AC-198: rejects a mop intensity override of another domain naming option and type", () => {
    expect(messageOf({ ...base, entities: { mop_intensity: "sensor.robert_mop" } })).toBe(
      "'entities.mop_intensity' muss eine Entität vom Typ select sein, gefunden: sensor.robert_mop",
    );
  });

  it("AC-198: accepts a mop intensity override of the domain select", () => {
    expect(
      validateConfig({ ...base, entities: { mop_intensity: "select.my_mop" } }).entities,
    ).toEqual({
      mop_intensity: "select.my_mop",
    });
  });

  it("AC-198: still accepts a cleared mop intensity override", () => {
    expect(validateConfig({ ...base, entities: { mop_intensity: "" } }).entities).toEqual({});
  });

  it("AC-198: leaves the other roles without a domain check (existing configs keep working)", () => {
    expect(validateConfig({ ...base, entities: { battery: "select.odd_one" } }).entities).toEqual({
      battery: "select.odd_one",
    });
  });

  it("AC-198: labels the editor field Wisch-Intensität and restricts it to select", () => {
    const form = (
      RoborockCard as unknown as {
        getConfigForm(): {
          schema: {
            name: string;
            schema?: {
              name: string;
              selector?: { entity?: { filter?: { domain?: string } | { domain?: string }[] } };
            }[];
          }[];
          computeLabel: (field: { name: string }) => string;
        };
      }
    ).getConfigForm();
    const field = form.schema
      .find((f) => f.name === "entities")
      ?.schema?.find((f) => f.name === "mop_intensity");
    const filter = field?.selector?.entity?.filter;
    const domains = [filter].flat().map((f) => f?.domain);
    expect([form.computeLabel({ name: "mop_intensity" }), domains]).toEqual([
      "Wisch-Intensität",
      ["select"],
    ]);
  });
});

describe("mop intensity choice in the settings area (AC-196, AC-210, AC-220)", () => {
  it("AC-196: offers the real options in device order, without off and custom", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    expect(labels(root)).toEqual(["Mild", "Standard", "Intensiv", "Extrem"]);
  });

  it("AC-196: names the group by the visible caption Wisch-Intensität", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    const id = mopGroup(root)?.getAttribute("aria-labelledby") ?? "";
    const caption = (root as ShadowRoot).getElementById(id);
    expect([caption?.textContent?.trim(), mopGroup(root)?.classList.contains("segmented")]).toEqual(
      ["Wisch-Intensität", true],
    );
  });

  it("AC-196: marks the segment of the select state as chosen", async () => {
    const { root, card } = await mountMop({ mop: "intense" });
    await openSettings(card);
    expect(checkedLabel(root)).toBe("Intensiv");
  });

  it("AC-196: shows the English caption and labels with an English hass", async () => {
    const { root, card } = await mountMop({ language: "en" });
    await openSettings(card);
    expect([groupName(mopGroup(root) as Element), labels(root)]).toEqual([
      "Mop intensity",
      ["Mild", "Standard", "Intense", "Extreme"],
    ]);
  });

  it("AC-45: shows an unknown option as readable raw value", async () => {
    const { root, card } = await mountMop({ mopOptions: ["off", "mild", "deep_clean"] });
    await openSettings(card);
    expect(labels(root)).toEqual(["Mild", "Deep clean"]);
  });

  it("AC-196: follows a changed state of the select without reload", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    await update(withMop(hass, "extreme"));
    expect(checkedLabel(root)).toBe("Extrem");
  });

  it("AC-196: shows the label of off next to the caption and chooses none", async () => {
    const { root, card } = await mountMop({ mop: "off" });
    await openSettings(card);
    expect([checkedLabel(root), valueText(root)]).toEqual([null, "Aus"]);
  });

  it("AC-203: lets Tab reach the first segment when none is chosen", async () => {
    const { root, card } = await mountMop({ mop: "off" });
    await openSettings(card);
    expect(mopRadios(root).map((r) => r.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);
  });

  it("AC-196: shows no value text for a chosen segment", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    expect([
      mopRadios(root).length,
      queryAllDeep(mopArea(root) ?? root, ".segmented-value"),
    ]).toEqual([4, []]);
  });

  it("AC-210: puts the mop intensity between the fan speed and the repeats", async () => {
    const { root, card } = await mountMop({ withFan: true });
    await openSettings(card);
    const precedes = (a: Element | undefined, b: Element | undefined) =>
      !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([
      precedes(modeSelect(root), fanGroup(root)),
      precedes(fanGroup(root), mopGroup(root)),
      precedes(mopGroup(root), repeatGroup(root)),
      precedes(fanArea(root), mopArea(root)),
    ]).toEqual([true, true, true, true]);
  });

  it("AC-210: leaves no gap and keeps the order without a fan speed", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    const precedes = (a: Element | undefined, b: Element | undefined) =>
      !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([
      fanArea(root),
      precedes(modeSelect(root), mopGroup(root)),
      precedes(mopGroup(root), repeatGroup(root)),
    ]).toEqual([undefined, true, true]);
  });

  it("AC-210: renders the mop intensity inside the settings panel with no positive tabindex", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    const panel = queryAllDeep(root, ".rooms-settings-panel")[0];
    expect([
      panel?.contains(mopArea(root) ?? null),
      mopRadios(root).filter((r) => Number(r.getAttribute("tabindex")) > 0),
    ]).toEqual([true, []]);
  });

  it("AC-202: keeps the mop intensity out of the header toggle", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    expect([
      mopRadios(root).length,
      /Wisch-Intensität|Mop intensity|Mild|Standard|Intensiv|Extrem/i.test(
        deepText(toggle(root) as Element),
      ),
    ]).toEqual([4, false]);
  });

  it("AC-202: takes the mop intensity out of the page while the area is closed", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    click(toggle(root));
    await flush(card);
    const panel = queryAllDeep(root, ".rooms-settings-panel")[0];
    expect([
      mopRadios(root).length,
      toggle(root)?.getAttribute("aria-expanded"),
      panel?.hasAttribute("inert") || panel?.hasAttribute("hidden"),
    ]).toEqual([4, "false", true]);
  });

  it("AC-203: gives the fan and the mop choice distinct ids for groups, captions, hints and errors", async () => {
    const { root, card } = await mountMop({ withFan: true, helper: "custom" });
    await openSettings(card);
    const ids = queryAllDeep(root, "[id]").map((el) => el.id);
    const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect([
      mopRadios(root).length,
      duplicates,
      mopGroup(root)?.getAttribute("aria-labelledby") !==
        fanGroup(root)?.getAttribute("aria-labelledby"),
      mopGroup(root)?.getAttribute("aria-describedby") !==
        fanGroup(root)?.getAttribute("aria-describedby"),
    ]).toEqual([4, [], true, true]);
  });
});

describe("mop intensity only with a usable select (AC-196, AC-199, AC-220)", () => {
  it("AC-199: has no choice and no hint without a mop intensity entity", async () => {
    const { root, card } = await mountMop({ mop: null });
    await openSettings(card);
    expect([mopGroup(root), mopArea(root)]).toEqual([undefined, undefined]);
  });

  it("AC-199: leaves the other settings in place when the choice is missing", async () => {
    const { root, card } = await mountMop({ mop: null, withFan: true });
    await openSettings(card);
    expect([
      modeSelect(root) !== undefined,
      fanGroup(root) !== undefined,
      repeatGroup(root) !== undefined,
    ]).toEqual([true, true, true]);
  });

  it.each([
    ["is empty", []],
    ["has only pseudo options", ["off", "smart_mode", "custom"]],
    ["is no list", "mild"],
  ])("AC-220: has no choice when the options attribute %s", async (_label, list) => {
    const { root, card } = await mountMop({ mopOptions: list });
    await openSettings(card);
    expect([mopGroup(root), mopArea(root)]).toEqual([undefined, undefined]);
  });

  it("AC-198: uses the select of the configured override, also without a registry entry", async () => {
    const { root, card } = await mountMop({
      mopId: "select.custom_mop",
      registered: false,
      config: { entities: { mop_intensity: "select.custom_mop" } },
    });
    await openSettings(card);
    expect(checkedLabel(root)).toBe("Standard");
  });

  it("AC-196: follows a change of only the mop intensity state (the card watches the role entity)", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    await update(withMop(hass, "mild"));
    expect(checkedLabel(root)).toBe("Mild");
  });
});

describe("mop intensity independent of the room list (AC-217)", () => {
  it("AC-217: shows the mop intensity without a room area", async () => {
    const { root, card } = await mountMop({ supported_features: DEFAULT_FEATURES });
    await openSettings(card);
    expect([mopGroup(root) !== undefined, repeatGroup(root)]).toEqual([true, undefined]);
  });

  it("AC-217: creates the area for the mop intensity alone (no helper, no room list)", async () => {
    const { root, card } = await mountMop(
      { supported_features: DEFAULT_FEATURES, mode: null },
      false,
    );
    await openSettings(card);
    expect([settingsArea(root) !== undefined, mopGroup(root) !== undefined]).toEqual([true, true]);
  });

  it("AC-217: renders the mop intensity outside the room area", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    const rooms = queryAllDeep(root, ".rooms")[0];
    expect([mopGroup(root) !== undefined, rooms?.contains(mopGroup(root) ?? null)]).toEqual([
      true,
      false,
    ]);
  });
});

describe("visibility by the governing mode (AC-206, AC-207, AC-208)", () => {
  it.each([
    ["vacuum", false, true],
    ["vac_and_mop", true, true],
    ["mop", true, false],
    ["mop_after_vacuum", true, true],
    ["custom", true, true],
    ["smart_mode", true, true],
  ])(
    "AC-206: with the helper on %s the mop intensity exists: %s, the fan speed exists: %s",
    async (mode, mopExists, fanExists) => {
      const { root, card } = await mountMop({
        helper: mode,
        helperOptions: ALL_MODES,
        modeOptions: ALL_MODES,
        withFan: true,
      });
      await openSettings(card);
      expect([mopGroup(root) !== undefined, fanGroup(root) !== undefined]).toEqual([
        mopExists,
        fanExists,
      ]);
    },
  );

  it("AC-206: leaves a hidden mop intensity out of the Tab order and the page", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    const before = mopRadios(root).length;
    await update(withHelper(hass, "vacuum"));
    expect([
      before,
      mopGroup(root),
      mopArea(root),
      queryAllDeep(root, ".settings-mop [tabindex]"),
    ]).toEqual([4, undefined, undefined, []]);
  });

  it("AC-206: shows only the mop intensity in mop mode and removes the fan speed", async () => {
    const { root, card } = await mountMop({ helper: "mop", withFan: true });
    await openSettings(card);
    expect([mopRadios(root).length, fanArea(root), fanGroup(root)]).toEqual([
      4,
      undefined,
      undefined,
    ]);
  });

  it("AC-206: follows the select of a running robot, not the helper", async () => {
    const { root, card, hass, update } = await mountMop({ helper: "vac_and_mop", mode: "vacuum" });
    await openSettings(card);
    const docked = mopGroup(root) !== undefined;
    await update(withVacuum(hass, "cleaning"));
    expect([docked, mopGroup(root)]).toEqual([true, undefined]);
  });

  it("AC-206: shows the mop intensity for a running robot in mop mode although the helper says vacuum", async () => {
    const { root, card } = await mountMop({
      vacuum_state: "cleaning",
      helper: "vacuum",
      mode: "mop",
    });
    await openSettings(card);
    expect(mopGroup(root) !== undefined).toBe(true);
  });

  it("AC-207: shows the mop intensity when no mode can be determined", async () => {
    const { root, card } = await mountMop({ mode: null }, false);
    await openSettings(card);
    expect(mopGroup(root) !== undefined).toBe(true);
  });

  it("AC-207: shows the mop intensity when the select is unavailable", async () => {
    const { root, card } = await mountMop({ mode: "unavailable" }, false);
    await openSettings(card);
    expect(mopGroup(root) !== undefined).toBe(true);
  });

  it("AC-208: hides the mop intensity when the helper changes to vacuum and shows the current value again", async () => {
    const { root, card, hass, update } = await mountMop({ mop: "intense" });
    await openSettings(card);
    await update(withHelper(hass, "vacuum"));
    const hidden = mopGroup(root);
    await update(withMop(withHelper(hass, "vac_and_mop"), "extreme"));
    expect([hidden, checkedLabel(root)]).toEqual([undefined, "Extrem"]);
  });

  it("AC-208: sends no call when the mode hides the choice without a pending value", async () => {
    const { card, hass, update } = await mountMop();
    await openSettings(card);
    await update(withHelper(hass, "vacuum"));
    await tick(card, 5000);
    expect(mopCalls(hass)).toEqual([]);
  });
});

describe("focus when the mode hides a choice (AC-209)", () => {
  it("AC-209: moves the focus from the mop intensity to the mode select without a value change", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    focusOn(mopRadios(root)[1]);
    await update(withHelper(hass, "vacuum"));
    expect([
      (root as ShadowRoot).activeElement === modeSelect(root) && modeSelect(root) !== undefined,
      mopCalls(hass),
    ]).toEqual([true, []]);
  });

  it("AC-209: moves the focus from the fan speed to the mode select when the mode hides it", async () => {
    const { root, card, hass, update } = await mountMop({ withFan: true });
    await openSettings(card);
    focusOn(fanRadios(root)[1]);
    await update(withHelper(hass, "mop"));
    expect([
      fanGroup(root),
      (root as ShadowRoot).activeElement === modeSelect(root) && modeSelect(root) !== undefined,
      fanCalls(hass),
    ]).toEqual([undefined, true, []]);
  });

  it("AC-209: moves the focus to the settings toggle when there is no mode select", async () => {
    const { root, card, hass, update } = await mountMop({ mode: "vac_and_mop" }, false);
    await openSettings(card);
    focusOn(mopRadios(root)[1]);
    await update(withMode(hass, "vacuum"));
    expect([
      mopGroup(root),
      modeSelect(root),
      toggle(root) !== undefined && (root as ShadowRoot).activeElement === toggle(root),
    ]).toEqual([undefined, undefined, true]);
  });

  it("AC-209: leaves the focus alone when a choice is hidden that had none", async () => {
    const { root, card, hass, update } = await mountMop({ withFan: true });
    await openSettings(card);
    focusOn(fanRadios(root)[1]);
    await update(withHelper(hass, "vacuum"));
    expect((root as ShadowRoot).activeElement).toBe(fanRadios(root)[1]);
  });

  it("AC-209: announces nothing when a choice appears or disappears", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    const before = mopRadios(root).length;
    await update(withHelper(hass, "vacuum"));
    const live = queryAllDeep(root, ".rooms-settings-panel [aria-live]").filter(
      (el) => deepText(el) !== "",
    );
    expect([before, live]).toEqual([4, []]);
  });
});

describe("choosing sends after one second (AC-197, AC-211)", () => {
  it("AC-197: shows the chosen value at once", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    expect(checkedLabel(root)).toBe("Intensiv");
  });

  it("AC-197: sends nothing before the delay has passed", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 999);
    expect(mopCalls(hass)).toEqual([]);
  });

  it("AC-197: calls select.select_option once with the chosen value after one second", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    await tick(card, 10000);
    expect(mopData(hass)).toEqual([{ entity_id: MOP_ID, option: "intense" }]);
  });

  it("AC-197: sends nothing when the chosen value equals the device value", async () => {
    const { root, card, hass } = await mountMop({ mop: "standard" });
    await openSettings(card);
    click(mopRadios(root)[1]);
    await tick(card, 5000);
    expect(mopCalls(hass)).toEqual([]);
  });

  it("AC-211: sends only the last of several quick choices, one second after it", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 500);
    click(mopRadios(root)[3]);
    await tick(card, 500);
    click(mopRadios(root)[0]);
    await tick(card, 999);
    const before = mopCalls(hass).length;
    await tick(card, 1);
    expect([before, mopData(hass)]).toEqual([0, [{ entity_id: MOP_ID, option: "mild" }]]);
  });

  it("AC-203: chooses the next segment with the arrow key, skipping off, and sends it once", async () => {
    const { root, card, hass } = await mountMop({ mop: "extreme" });
    await openSettings(card);
    arrowRight(mopRadios(root)[3]);
    await flush(card);
    const shown = checkedLabel(root);
    await tick(card, 1000);
    expect([shown, mopData(hass)]).toEqual(["Mild", [{ entity_id: MOP_ID, option: "mild" }]]);
  });

  it("AC-197: follows the device value after the call returned", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    const devicePrefers = checkedLabel(root);
    await update(withMop(hass, "intense"));
    expect([devicePrefers, checkedLabel(root)]).toEqual(["Standard", "Intensiv"]);
  });

  it("AC-211: runs the delays of the fan speed and the mop intensity independently", async () => {
    const { root, card, hass } = await mountMop({ withFan: true });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 600);
    click(mopRadios(root)[2]);
    await tick(card, 400);
    const early = [fanCalls(hass).length, mopCalls(hass).length];
    await tick(card, 600);
    expect([early, fanCalls(hass).length, mopData(hass)]).toEqual([
      [1, 0],
      1,
      [{ entity_id: MOP_ID, option: "intense" }],
    ]);
  });

  it("AC-193: sends no mop call when a repeat is chosen", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(radiosOf(repeatGroup(root))[2]);
    await tick(card, 5000);
    expect([mopRadios(root).length, mopCalls(hass)]).toEqual([4, []]);
  });

  it("AC-201: sends no mop call on its own when a start is triggered", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(startButton(root));
    await tick(card, 5000);
    expect([mopRadios(root).length, mopCalls(hass)]).toEqual([4, []]);
  });

  // Changed in v0.4.1 (spec OE-4/AC-200, AC-228): only the fan speed stays adjustable during a run;
  // the mop intensity is locked (details in settings-mop-run-lock.test.ts).
  it("AC-228: sends no chosen value while the vacuum is cleaning (changed from AC-200)", async () => {
    const { root, card, hass } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    click(mopRadios(root)[3]);
    await tick(card, 1000);
    expect(mopData(hass)).toEqual([]);
  });
});

describe("sending at once (AC-215)", () => {
  it("AC-215: sends a pending value at once when the area is closed", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    click(toggle(root));
    await flush(card);
    const early = mopData(hass);
    await tick(card, 5000);
    expect([early, mopCalls(hass)]).toEqual([
      [{ entity_id: MOP_ID, option: "intense" }],
      [expect.anything()],
    ]);
  });

  it("AC-215: sends a pending value at once when a mode change hides the choice", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    await update(withHelper(hass, "vacuum"));
    const early = mopData(hass);
    await tick(card, 5000);
    expect([early, mopCalls(hass)]).toEqual([
      [{ entity_id: MOP_ID, option: "intense" }],
      [expect.anything()],
    ]);
  });

  it("AC-215: sends a pending value when the card is removed", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    card.remove();
    await vi.advanceTimersByTimeAsync(0);
    const early = mopData(hass);
    await vi.advanceTimersByTimeAsync(5000);
    expect([early, mopCalls(hass)]).toEqual([
      [{ entity_id: MOP_ID, option: "intense" }],
      [expect.anything()],
    ]);
  });

  it("AC-215: discards a pending value when the card is removed while HA reports no connection", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    await update({ ...hass, connected: false } as ControlsHass);
    card.remove();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mopCalls(hass)).toEqual([]);
  });

  it("AC-215: sends nothing when HA reports no connection after the delay and shows no error", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    await update({ ...hass, connected: false } as ControlsHass);
    await tick(card, 1000);
    expect([mopCalls(hass), errorText(root), checkedLabel(root)]).toEqual([[], "", "Standard"]);
  });

  it("AC-215: discards a pending value when the vacuum entity changes", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    await tick(card, 5000);
    expect(mopCalls(hass)).toEqual([]);
  });

  it("AC-215: resets the choice input at once when the vacuum entity changes", async () => {
    const { card } = await mountMop();
    const wired = card as unknown as { mopInput: unknown };
    const before = wired.mopInput;
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    expect([before !== null && before !== undefined, wired.mopInput]).toEqual([true, null]);
  });

  it("AC-212: shows no old error when a call fails while the choice is hidden and it returns", async () => {
    let reject: (reason: Error) => void = () => {};
    const slow = new Promise<unknown>((_resolve, rej) => {
      reject = rej;
    });
    const { root, card, hass, update } = await mountMop({ setMop: () => slow });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    await update(withHelper(hass, "vacuum"));
    reject(new Error("late"));
    await flush(card);
    await update(withHelper(hass, "vac_and_mop"));
    expect([mopRadios(root).length, errorText(root)]).toEqual([4, ""]);
  });
});

describe("unavailable entity and failures (AC-199, AC-212, AC-214)", () => {
  it.each(["unavailable", "unknown"])(
    "AC-214: discards a pending value when the select becomes %s",
    async (state) => {
      const { root, card, hass, update } = await mountMop();
      await openSettings(card);
      click(mopRadios(root)[2]);
      await flush(card);
      await update(withMop(hass, state));
      await tick(card, 5000);
      expect(mopCalls(hass)).toEqual([]);
    },
  );

  it.each(["unavailable", "unknown"])(
    "AC-199: locks every segment with a hint while the select is %s",
    async (mop) => {
      const { root, card } = await mountMop({ mop });
      await openSettings(card);
      expect([
        mopRadios(root).map((r) => r.getAttribute("aria-disabled")),
        hintText(root),
        checkedLabel(root),
      ]).toEqual([["true", "true", "true", "true"], "Nicht verfügbar", null]);
    },
  );

  it("AC-199: names the unavailable hint in English", async () => {
    const { root, card } = await mountMop({ mop: "unavailable", language: "en" });
    await openSettings(card);
    expect(hintText(root)).toBe("Not available");
  });

  it("AC-199: sends nothing when a segment of the locked choice is clicked", async () => {
    const { root, card, hass } = await mountMop({ mop: "unavailable" });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 5000);
    expect(mopCalls(hass)).toEqual([]);
  });

  it("AC-199: has no aria-disabled segment and no hint for an available select", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    expect([
      mopRadios(root).length,
      mopRadios(root).filter((r) => r.hasAttribute("aria-disabled")),
      hintText(root),
    ]).toEqual([4, [], ""]);
  });

  it("AC-212: renders the error region empty and polite from the start", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    expect([errorRegion(root)?.getAttribute("aria-live"), errorText(root)]).toEqual(["polite", ""]);
  });

  it("AC-212: shows the error at the choice when the call fails", async () => {
    const { root, card } = await mountMop({ setMop: () => Promise.reject(new Error("denied")) });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    expect(errorText(root)).toBe("Wisch-Intensität konnte nicht gesetzt werden");
  });

  it("AC-212: shows the English error with an English hass", async () => {
    const { root, card } = await mountMop({
      language: "en",
      setMop: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    expect(errorText(root)).toBe("Could not set mop intensity");
  });

  it("AC-212: falls back to the device value when the call fails", async () => {
    const { root, card } = await mountMop({ setMop: () => Promise.reject(new Error("denied")) });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    expect(checkedLabel(root)).toBe("Standard");
  });

  it("AC-212: assigns the error to the group by aria-describedby", async () => {
    const { root, card } = await mountMop({ setMop: () => Promise.reject(new Error("denied")) });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    expect(describedText(root)).toContain("Wisch-Intensität konnte nicht gesetzt werden");
  });

  it("AC-212: does not repeat a failed call", async () => {
    const { root, card, hass } = await mountMop({
      setMop: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 10000);
    expect(mopCalls(hass)).toHaveLength(1);
  });

  it("AC-212: clears the error with the next choice", async () => {
    const { root, card } = await mountMop({ setMop: () => Promise.reject(new Error("denied")) });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    click(mopRadios(root)[3]);
    await flush(card);
    expect(errorText(root)).toBe("");
  });

  it("AC-212: shows an error of the mop call only at the mop choice, not at the fan speed", async () => {
    const { root, card } = await mountMop({
      withFan: true,
      setMop: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    const fanError = queryAllDeep(fanArea(root) ?? root, ".strength-error")[0];
    expect([errorText(root), fanError ? deepText(fanError) : null]).toEqual([
      "Wisch-Intensität konnte nicht gesetzt werden",
      "",
    ]);
  });

  it("AC-212: drops the error when the choice disappears with the mode", async () => {
    const { root, card, hass, update } = await mountMop({
      setMop: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    await update(withHelper(hass, "vacuum"));
    await update(withHelper(hass, "vac_and_mop"));
    expect(errorText(root)).toBe("");
  });
});

describe("locked in custom and smart_mode (AC-219)", () => {
  it.each(["custom", "smart_mode"])(
    "AC-219: shows the choice locked with helper %s",
    async (mode) => {
      const { root, card } = await mountMop({ helper: mode });
      await openSettings(card);
      expect(mopRadios(root).map((r) => r.getAttribute("aria-disabled"))).toEqual(
        Array(4).fill("true"),
      );
    },
  );

  it("AC-219: locks the choice for a running robot in smart_mode", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", mode: "smart_mode" });
    await openSettings(card);
    expect(mopRadios(root).map((r) => r.getAttribute("aria-disabled"))).toEqual(
      Array(4).fill("true"),
    );
  });

  it("AC-219: shows the device value in the locked choice", async () => {
    const { root, card } = await mountMop({ helper: "custom", mop: "intense" });
    await openSettings(card);
    expect(checkedLabel(root)).toBe("Intensiv");
  });

  it("AC-219: names the hint In diesem Modus nicht einstellbar and assigns it to the group", async () => {
    const { root, card } = await mountMop({ helper: "custom" });
    await openSettings(card);
    expect([hintText(root), describedText(root)]).toEqual([
      "In diesem Modus nicht einstellbar",
      "In diesem Modus nicht einstellbar",
    ]);
  });

  it("AC-219: names the hint in English", async () => {
    const { root, card } = await mountMop({ helper: "custom", language: "en" });
    await openSettings(card);
    expect(hintText(root)).toBe("Not adjustable in this mode");
  });

  it("AC-219: replaces the unavailable hint by the mode hint and shows a dash as value", async () => {
    const { root, card } = await mountMop({ helper: "smart_mode", mop: "unavailable" });
    await openSettings(card);
    expect([hintText(root), valueText(root)]).toEqual(["In diesem Modus nicht einstellbar", "–"]);
  });

  it("AC-219: keeps the locked segments reachable by Tab (aria-disabled, no disabled attribute)", async () => {
    const { root, card } = await mountMop({ helper: "custom" });
    await openSettings(card);
    expect([
      mopRadios(root).some((r) => r.hasAttribute("disabled")),
      mopRadios(root).filter((r) => r.getAttribute("tabindex") === "0"),
    ]).toEqual([false, [mopRadios(root)[1]]]);
  });

  it("AC-219: neither changes the display nor sends when a locked segment is clicked", async () => {
    const { root, card, hass } = await mountMop({ helper: "custom" });
    await openSettings(card);
    click(mopRadios(root)[3]);
    await tick(card, 5000);
    expect([checkedLabel(root), mopCalls(hass)]).toEqual(["Standard", []]);
  });

  it("AC-219: neither changes the display nor sends on an arrow key in the locked choice", async () => {
    const { root, card, hass } = await mountMop({ helper: "custom" });
    await openSettings(card);
    arrowRight(mopRadios(root)[1]);
    await tick(card, 5000);
    expect([checkedLabel(root), mopCalls(hass)]).toEqual(["Standard", []]);
  });

  it("AC-219: discards a pending value without sending when the mode changes to custom", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    await update(withHelper(hass, "custom"));
    await tick(card, 5000);
    expect([mopCalls(hass), checkedLabel(root)]).toEqual([[], "Standard"]);
  });

  it("AC-219: clears an error when the mode changes to custom", async () => {
    const { root, card, hass, update } = await mountMop({
      setMop: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    await update(withHelper(hass, "custom"));
    expect(errorText(root)).toBe("");
  });

  it("AC-208: makes the choice operable again without reload when the mode changes back", async () => {
    const { root, card, hass, update } = await mountMop({ helper: "custom" });
    await openSettings(card);
    await update(withHelper(hass, "vac_and_mop"));
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    expect([mopRadios(root).filter((r) => r.hasAttribute("aria-disabled")), mopData(hass)]).toEqual(
      [[], [{ entity_id: MOP_ID, option: "intense" }]],
    );
  });
});

describe("other mop entity, same vacuum (AC-196, AC-212, AC-215)", () => {
  const OTHER_ID = "select.other_mop";
  const OTHER_OPTIONS = ["mild", "intense"];
  const otherConfig = {
    type: "custom:roborock-card",
    entity: FAN_ID,
    cleaning_mode_helper: HELPER_ID,
    entities: { mop_intensity: OTHER_ID },
  };

  /** Mounts with the role select and gives hass a second select that only an override finds. */
  async function mountWithOther(options: MopOptions = {}) {
    const mounted = await mountMop(options);
    const hass: ControlsHass = {
      ...mounted.hass,
      states: {
        ...mounted.hass.states,
        [OTHER_ID]: {
          entity_id: OTHER_ID,
          state: "mild",
          attributes: { friendly_name: "Other mop", options: OTHER_OPTIONS },
        },
      },
    };
    await mounted.update(hass);
    return { ...mounted, hass };
  }

  const otherCalls = (hass: ControlsHass) =>
    callsOf(hass, "select", "select_option").filter(
      (c) => (c[2] as { entity_id?: string } | undefined)?.entity_id === OTHER_ID,
    );

  it("AC-215: sends a pending value of the old mop entity to no entity after the switch", async () => {
    const { root, card, hass } = await mountWithOther();
    await openSettings(card);
    click(mopRadios(root)[3]);
    await flush(card);
    card.setConfig(otherConfig);
    await tick(card, 5000);
    expect([mopCalls(hass), otherCalls(hass)]).toEqual([[], []]);
  });

  it("AC-196: shows the state of the new mop entity, not the pending choice of the old one", async () => {
    const { root, card } = await mountWithOther();
    await openSettings(card);
    click(mopRadios(root)[3]);
    await flush(card);
    card.setConfig(otherConfig);
    await flush(card);
    expect([labels(root), checkedLabel(root)]).toEqual([["Mild", "Intensiv"], "Mild"]);
  });

  it("AC-212: shows no error at the new mop entity when a call of the old one fails later", async () => {
    let reject: (reason: Error) => void = () => {};
    const slow = new Promise<unknown>((_resolve, rej) => {
      reject = rej;
    });
    const { root, card, hass } = await mountWithOther({ setMop: () => slow });
    await openSettings(card);
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    card.setConfig(otherConfig);
    await flush(card);
    reject(new Error("late"));
    await flush(card);
    expect([mopCalls(hass).length, errorText(root)]).toEqual([1, ""]);
  });

  it("AC-196: offers no option of the old mop entity while the new one is not in hass yet", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    card.setConfig(otherConfig);
    await flush(card);
    expect(labels(root)).toEqual([]);
  });
});
