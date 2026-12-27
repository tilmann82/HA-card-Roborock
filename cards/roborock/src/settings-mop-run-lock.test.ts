import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred } from "./controls-fixtures";
import "./index";
import {
  callsOf,
  HELPER_ID,
  hassForMode,
  type ModeHassOptions,
  vacuumStartCalls,
  withEntityState,
  withMode,
} from "./mode-fixtures";
import {
  HISTORY_DOCKED,
  hassForRunCard,
  LIVE_DOCKED,
  type RunCardHass,
  withRunLive,
} from "./run-card-fixtures";
import { T } from "./run-fixtures";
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
 * v0.4.1, increment 17d (ADR 0006 Y-2; AC-228 to AC-231, R-1): the mop intensity is locked during a
 * run, the fan speed is not; a pending mop value is sent before the start command.
 * Contract for the implementer (in addition to core/strengths.ts and StrengthSender):
 * - Locked choice: every segment `aria-disabled="true"` (no `disabled`, Tab reaches it like AC-203),
 *   hint `.strength-hint` "Im Lauf nicht änderbar" (en "Not adjustable during a run"), assigned by
 *   `aria-describedby`; i18n key `strength_locked_run`. Precedence of the hint: mode > unavailable > run.
 * - A run is: the vacuum says cleaning/paused/returning, or the card expects its own start (waiting
 *   state, the flush of a pending mop value before the start, the phase "starting" incl. sign of life).
 * - onStart: a pending mop value is sent first (select.select_option at the mop entity), the start chain
 *   only runs after that call returned; a failing call shows the AC-212 error and the start runs anyway.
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
const VACUUM_ID = "vacuum.robert";
const MOP_OPTIONS = ["off", "mild", "standard", "intense", "extreme", "custom"];
const FAN_LIST = ["quiet", "balanced", "turbo", "max", "max_plus", "off", "smart_mode", "custom"];
const LOCK_HINT_DE = "Im Lauf nicht änderbar";

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function tick(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

function withVacuum(hass: ControlsHass, state: string): ControlsHass {
  return withEntityState(hass, VACUUM_ID, state);
}

/** Adds the mop intensity select (state "standard") and, optionally, a fan speed to a hass. */
function addMop<H extends ControlsHass>(
  hass: H,
  options: { mop?: string; fan?: boolean; setMop?: () => Promise<unknown> } = {},
): H {
  const { mop = "standard", fan = false, setMop } = options;
  const original = hass.callService.getMockImplementation();
  hass.callService.mockImplementation((...args: unknown[]) => {
    const data = args[2] as { entity_id?: string } | undefined;
    return args[0] === "select" &&
      args[1] === "select_option" &&
      data?.entity_id === MOP_ID &&
      setMop
      ? setMop()
      : (original?.(...args) ?? Promise.resolve({ context: {} }));
  });
  const vacuum = hass.states[VACUUM_ID];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...hass,
    states: {
      ...hass.states,
      [VACUUM_ID]: fan
        ? {
            ...vacuum,
            attributes: { ...vacuum.attributes, fan_speed: "balanced", fan_speed_list: FAN_LIST },
          }
        : vacuum,
      [MOP_ID]: {
        entity_id: MOP_ID,
        state: mop,
        attributes: { friendly_name: "Robert Mop intensity", options: MOP_OPTIONS },
      },
    },
    entities: {
      ...hass.entities,
      [MOP_ID]: {
        entity_id: MOP_ID,
        platform: "roborock",
        device_id: "dev_robert",
        translation_key: "mop_intensity",
      },
    },
  };
}

interface MountOptions extends ModeHassOptions {
  mop?: string;
  fan?: boolean;
  setMop?: () => Promise<unknown>;
}

/** Rooms hass (helper vac_and_mop, select vac_and_mop, docked) with a mop intensity select. */
async function mountMop(options: MountOptions = {}) {
  const { mop, fan, setMop, ...rest } = options;
  const base = hassForMode({ helper: "vac_and_mop", ...rest });
  const hass = addMop(base, { mop, fan, setMop });
  const m = await mountCard(hass, { cleaning_mode_helper: HELPER_ID });
  await flush(m.card);
  return { ...m, hass, current: hass as ControlsHass };
}

const groupBy = (root: ParentNode, name: RegExp): HTMLElement | undefined =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) => name.test(groupName(g))) as
    | HTMLElement
    | undefined;
const radiosOf = (group: HTMLElement | undefined): HTMLElement[] =>
  group ? (queryAllDeep(group, '[role="radio"]') as HTMLElement[]) : [];
const mopGroup = (root: ParentNode) => groupBy(root, /Wisch-Intensität|Mop intensity/i);
const mopRadios = (root: ParentNode) => radiosOf(mopGroup(root));
const fanRadios = (root: ParentNode) => radiosOf(groupBy(root, /Saugstärke|Suction power/i));
const mopArea = (root: ParentNode) =>
  queryAllDeep(root, ".settings-mop")[0] as HTMLElement | undefined;
const textIn = (root: ParentNode, selector: string): string | null => {
  const area = mopArea(root);
  const el = area ? queryAllDeep(area, selector)[0] : undefined;
  return el ? deepText(el) : null;
};
const hintText = (root: ParentNode): string => textIn(root, ".strength-hint") ?? "";
const errorText = (root: ParentNode) => textIn(root, ".strength-error");
const checkedLabel = (root: ParentNode): string | null =>
  mopRadios(root)
    .find((r) => r.getAttribute("aria-checked") === "true")
    ?.textContent?.trim() ?? null;
const disabledFlags = (root: ParentNode): (string | null)[] =>
  mopRadios(root).map((r) => r.getAttribute("aria-disabled"));
const LOCKED = Array(4).fill("true");
const FREE = Array(4).fill(null);

function describedText(root: ParentNode): string {
  const group = mopGroup(root);
  const scope = group?.getRootNode() as ShadowRoot | undefined;
  return (group?.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => deepText(scope?.getElementById(id) ?? document.createElement("i")))
    .join(" ");
}

const mopCalls = (hass: ControlsHass) =>
  callsOf(hass, "select", "select_option").filter(
    (c) => (c[2] as { entity_id?: string } | undefined)?.entity_id === MOP_ID,
  );
const fanCalls = (hass: ControlsHass) => callsOf(hass, "vacuum", "set_fan_speed");

function click(el: HTMLElement | undefined): void {
  if (!el) throw new Error("test: element to click not found");
  el.click();
}

describe("mop intensity locked while the vacuum runs (AC-228 b)", () => {
  it.each(["cleaning", "paused", "returning"])(
    "AC-228: locks every segment while the vacuum is %s",
    async (vacuum_state) => {
      const { root, card } = await mountMop({ vacuum_state });
      await openSettings(card);
      expect(disabledFlags(root)).toEqual(LOCKED);
    },
  );

  it("AC-228: names the hint Im Lauf nicht änderbar and assigns it to the group", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    expect([hintText(root), describedText(root)]).toEqual([LOCK_HINT_DE, LOCK_HINT_DE]);
  });

  it("AC-228: names the hint in English", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", language: "en" });
    await openSettings(card);
    expect(hintText(root)).toBe("Not adjustable during a run");
  });

  it("AC-228: shows the device value in the locked choice", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", mop: "intense" });
    await openSettings(card);
    expect(checkedLabel(root)).toBe("Intensiv");
  });

  it("AC-228: keeps the locked segments reachable by Tab (aria-disabled, no disabled attribute)", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    expect(mopRadios(root).some((r) => r.hasAttribute("disabled"))).toBe(false);
  });

  it("AC-228: neither changes the display nor sends when a locked segment is clicked", async () => {
    const { root, card, hass } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    click(mopRadios(root)[3]);
    await tick(card, 5000);
    expect([checkedLabel(root), mopCalls(hass)]).toEqual(["Standard", []]);
  });

  it("AC-228: neither changes the display nor sends on an arrow key in the locked choice", async () => {
    const { root, card, hass } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    mopRadios(root)[1]?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
    await tick(card, 5000);
    expect([checkedLabel(root), mopCalls(hass)]).toEqual(["Standard", []]);
  });

  it("AC-229: locks without reload when a run begins and keeps the focus on the segment", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    const segment = mopRadios(root)[1];
    segment?.focus();
    await update(withVacuum(hass, "cleaning"));
    expect([
      disabledFlags(root),
      (card.shadowRoot as ShadowRoot).activeElement === segment,
    ]).toEqual([LOCKED, true]);
  });

  it("AC-229: frees the choice and removes the hint without reload when the run ends", async () => {
    const { root, card, hass, update } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    await update(withVacuum(hass, "docked"));
    expect([disabledFlags(root), hintText(root)]).toEqual([FREE, ""]);
  });

  it("AC-229: sends a choice after the run ended", async () => {
    const { root, card, hass, update } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    await update(withVacuum(hass, "docked"));
    click(mopRadios(root)[2]);
    await tick(card, 1000);
    expect(mopCalls(hass).map((c) => c[2])).toEqual([{ entity_id: MOP_ID, option: "intense" }]);
  });

  it.each(["idle", "error"])("AC-229: frees the choice when the run ends in %s", async (state) => {
    const { root, card, hass, update } = await mountMop({ vacuum_state: "cleaning" });
    await openSettings(card);
    await update(withVacuum(hass, state));
    expect(disabledFlags(root)).toEqual(FREE);
  });

  it("AC-228: has no lock and no hint for a docked robot", async () => {
    const { root, card } = await mountMop();
    await openSettings(card);
    expect([disabledFlags(root), hintText(root)]).toEqual([FREE, ""]);
  });
});

describe("the fan speed stays adjustable in a run (AC-231)", () => {
  it("AC-231: leaves the fan speed segments free while the vacuum is cleaning", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", fan: true });
    await openSettings(card);
    expect(fanRadios(root).map((r) => r.getAttribute("aria-disabled"))).toEqual(
      Array(fanRadios(root).length).fill(null),
    );
  });

  it("AC-231: sends the chosen fan speed after one second while the vacuum is cleaning", async () => {
    const { root, card, hass } = await mountMop({ vacuum_state: "cleaning", fan: true });
    await openSettings(card);
    click(fanRadios(root)[2]);
    await tick(card, 1000);
    expect(fanCalls(hass).map((c) => c[2])).toEqual([{ entity_id: VACUUM_ID, fan_speed: "turbo" }]);
  });
});

describe("precedence of the hints (AC-229 R-1)", () => {
  it("AC-229: shows the mode hint, not the run hint, in custom during a run", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", mode: "custom" });
    await openSettings(card);
    expect(hintText(root)).toBe("In diesem Modus nicht einstellbar");
  });

  it("AC-229: shows the mode hint, not the run hint, in smart_mode during a run", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", mode: "smart_mode" });
    await openSettings(card);
    expect(hintText(root)).toBe("In diesem Modus nicht einstellbar");
  });

  it("AC-229: shows the unavailable hint, not the run hint, for an unavailable select during a run", async () => {
    const { root, card } = await mountMop({ vacuum_state: "cleaning", mop: "unavailable" });
    await openSettings(card);
    expect(hintText(root)).toBe("Nicht verfügbar");
  });

  it("AC-229: shows the run hint again when the mode returns to a free one", async () => {
    const { root, card, hass, update } = await mountMop({
      vacuum_state: "cleaning",
      mode: "custom",
    });
    await openSettings(card);
    await update(withMode(hass, "vac_and_mop"));
    expect(hintText(root)).toBe(LOCK_HINT_DE);
  });
});

describe("a pending value when a run begins in the app (AC-230)", () => {
  it("AC-230: discards a pending value without sending and shows the device value", async () => {
    const { root, card, hass, update } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    await update(withVacuum(hass, "cleaning"));
    await tick(card, 5000);
    expect([mopCalls(hass), checkedLabel(root)]).toEqual([[], "Standard"]);
  });
});

describe("the start locks the mop intensity (AC-228 a)", () => {
  it("AC-228: locks the choice while the start call is still open", async () => {
    const open = deferred();
    const { root, card } = await mountMop({ vacuumStart: () => open.promise });
    await openSettings(card);
    click(startButton(root));
    await flush(card);
    expect([disabledFlags(root), hintText(root)]).toEqual([LOCKED, LOCK_HINT_DE]);
  });

  it("AC-228: frees the choice when the start call fails", async () => {
    const { root, card } = await mountMop({ vacuumStart: () => Promise.reject(new Error("no")) });
    await openSettings(card);
    click(startButton(root));
    await flush(card);
    expect(disabledFlags(root)).toEqual(FREE);
  });

  it("AC-228: keeps the fan speed free while the start call is still open", async () => {
    const open = deferred();
    const { root, card } = await mountMop({ vacuumStart: () => open.promise, fan: true });
    await openSettings(card);
    click(startButton(root));
    await flush(card);
    expect(fanRadios(root).some((r) => r.hasAttribute("aria-disabled"))).toBe(false);
  });
});

describe("a pending mop value is sent before the start (AC-230)", () => {
  /** Index of the first call matching `test` in the order of all service calls. */
  const indexOf = (hass: ControlsHass, test: (call: unknown[]) => boolean): number =>
    hass.callService.mock.calls.findIndex((call) => test(call));
  const isMop = (c: unknown[]) =>
    c[0] === "select" &&
    c[1] === "select_option" &&
    (c[2] as { entity_id?: string } | undefined)?.entity_id === MOP_ID;
  const isStart = (c: unknown[]) => c[0] === "vacuum" && c[1] === "start";

  it("AC-230: sends the pending value with select.select_option before the start command", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    await flush(card);
    click(startButton(root));
    await flush(card);
    const mop = indexOf(hass, isMop);
    const start = indexOf(hass, isStart);
    expect([mop >= 0, start > mop]).toEqual([true, true]);
  });

  it("AC-230: sends the pending value at once, not after the delay", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    click(startButton(root));
    await flush(card);
    expect(mopCalls(hass).map((c) => c[2])).toEqual([{ entity_id: MOP_ID, option: "intense" }]);
  });

  it("AC-230: starts only after the mop call has returned", async () => {
    const open = deferred();
    const { root, card, hass } = await mountMop({ setMop: () => open.promise });
    await openSettings(card);
    click(mopRadios(root)[2]);
    click(startButton(root));
    await flush(card);
    const before = vacuumStartCalls(hass).length;
    open.resolve({ context: {} });
    await flush(card);
    expect([before, vacuumStartCalls(hass).length]).toEqual([0, 1]);
  });

  it("AC-230: locks the mop intensity while the mop call is open", async () => {
    const open = deferred();
    const { root, card } = await mountMop({ setMop: () => open.promise });
    await openSettings(card);
    click(mopRadios(root)[2]);
    click(startButton(root));
    await flush(card);
    expect(disabledFlags(root)).toEqual(LOCKED);
  });

  it("AC-230: a second tap on the start button during the mop call causes no second start", async () => {
    const open = deferred();
    const { root, card, hass } = await mountMop({ setMop: () => open.promise });
    await openSettings(card);
    click(mopRadios(root)[2]);
    click(startButton(root));
    await flush(card);
    click(startButton(root));
    open.resolve({ context: {} });
    await flush(card);
    expect([mopCalls(hass).length, vacuumStartCalls(hass).length]).toEqual([1, 1]);
  });

  it("AC-230: sends the value exactly once, the delay does not send it again", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[2]);
    click(startButton(root));
    await tick(card, 5000);
    expect(mopCalls(hass)).toHaveLength(1);
  });

  it("AC-230: sends no mop call when the pending value equals the device value", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(mopRadios(root)[1]);
    click(startButton(root));
    await tick(card, 5000);
    expect([mopCalls(hass), vacuumStartCalls(hass).length]).toEqual([[], 1]);
  });

  it("AC-230: starts without a mop call and without delay when nothing is pending", async () => {
    const { root, card, hass } = await mountMop();
    await openSettings(card);
    click(startButton(root));
    await flush(card);
    expect([mopCalls(hass), vacuumStartCalls(hass).length]).toEqual([[], 1]);
  });

  it("AC-230: shows the error of AC-212 and still starts when setting the value fails", async () => {
    const { root, card, hass } = await mountMop({
      setMop: () => Promise.reject(new Error("denied")),
    });
    await openSettings(card);
    click(mopRadios(root)[2]);
    click(startButton(root));
    await flush(card);
    expect([errorText(root), vacuumStartCalls(hass).length]).toEqual([
      "Wisch-Intensität konnte nicht gesetzt werden",
      1,
    ]);
  });

  it("AC-231: does not send a pending fan speed before the start but regularly after the delay", async () => {
    const { root, card, hass } = await mountMop({ fan: true });
    await openSettings(card);
    click(fanRadios(root)[2]);
    click(startButton(root));
    await flush(card);
    const early = fanCalls(hass).length;
    await tick(card, 1000);
    expect([early, vacuumStartCalls(hass).length, fanCalls(hass).length]).toEqual([0, 1, 1]);
  });
});

/*
 * Review round 1 of 17d. Contract for the implementer:
 * - Generation counter: setConfig with another entity and disconnectedCallback end an open mop flush;
 *   a late return of that flush sends NO vacuum.start (to the new or to the old entity) and resets
 *   `mopStartFlush`, so neither the start button nor the mop intensity stays locked by it.
 * - Deadline: `MOP_START_FLUSH_TIMEOUT_MS = 5000` (export from strength-sender.ts, documented in the
 *   header comment). When the mop call has not returned after 5 s, the card starts anyway and resets
 *   `mopStartFlush`; a late failure of that call is shown as the AC-212 error of the slider and starts
 *   nothing again.
 * - onStart sets `frozenLabel` before the flush (label of the press) and calls `clearStartMessages()`
 *   at once, not only in dispatchStart.
 */
describe("an open mop flush ends with the entity or the connection (AC-230, review 1)", () => {
  const OTHER_ID = "vacuum.other";

  async function pendingFlush() {
    const open = deferred();
    const m = await mountMop({ setMop: () => open.promise });
    await openSettings(m.card);
    click(mopRadios(m.root)[2]);
    click(startButton(m.root));
    await flush(m.card);
    return { ...m, open };
  }

  async function switchEntity(m: Awaited<ReturnType<typeof pendingFlush>>): Promise<void> {
    const vacuum = m.hass.states[VACUUM_ID];
    const entry = m.hass.entities?.[VACUUM_ID];
    if (!vacuum || !entry) throw new Error("fixture: vacuum.robert missing");
    await m.update({
      ...m.hass,
      states: { ...m.hass.states, [OTHER_ID]: { ...vacuum, entity_id: OTHER_ID } },
      entities: { ...m.hass.entities, [OTHER_ID]: { ...entry, entity_id: OTHER_ID } },
    } as ControlsHass);
    m.card.setConfig({
      type: "custom:roborock-card",
      entity: OTHER_ID,
      cleaning_mode_helper: HELPER_ID,
    });
    await flush(m.card);
  }

  const startLocked = (root: ParentNode): boolean =>
    startButton(root)?.getAttribute("aria-disabled") === "true";

  it("AC-230: sends no start when the mop call returns after the entity was switched", async () => {
    const m = await pendingFlush();
    await switchEntity(m);
    m.open.resolve({ context: {} });
    await tick(m.card, 6000);
    expect(vacuumStartCalls(m.hass)).toEqual([]);
  });

  it("AC-230: frees the mop intensity at once after the entity was switched", async () => {
    const m = await pendingFlush();
    await switchEntity(m);
    expect(disabledFlags(m.root)).toEqual(FREE);
  });

  it("AC-230: frees the start button at once after the entity was switched", async () => {
    const m = await pendingFlush();
    await switchEntity(m);
    expect(startLocked(m.root)).toBe(false);
  });

  it("AC-230: frees the mop intensity and the start button after the card was re-attached", async () => {
    const m = await pendingFlush();
    m.card.remove();
    document.body.append(m.card);
    await flush(m.card);
    expect([disabledFlags(m.root), startLocked(m.root)]).toEqual([FREE, false]);
  });

  it("AC-230: sends no start when the mop call returns after the card was disconnected", async () => {
    const m = await pendingFlush();
    m.card.remove();
    m.open.resolve({ context: {} });
    await tick(m.card, 6000);
    expect(vacuumStartCalls(m.hass)).toEqual([]);
  });
});

describe("an open mop flush has a deadline of 5 s (AC-230, review 1)", () => {
  async function pendingFlush(setMop: () => Promise<unknown>) {
    const m = await mountMop({ setMop });
    await openSettings(m.card);
    click(mopRadios(m.root)[2]);
    click(startButton(m.root));
    await flush(m.card);
    return m;
  }

  it("AC-230: does not start before the deadline while the mop call is open", async () => {
    const m = await pendingFlush(() => deferred().promise);
    await tick(m.card, 4000);
    expect(vacuumStartCalls(m.hass)).toEqual([]);
  });

  it("AC-230: starts anyway when the mop call never returns", async () => {
    const m = await pendingFlush(() => deferred().promise);
    await tick(m.card, 6000);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-230: starts only once when the mop call returns after the deadline", async () => {
    const open = deferred();
    const m = await pendingFlush(() => open.promise);
    await tick(m.card, 6000);
    open.resolve({ context: {} });
    await tick(m.card, 1000);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-230: does not lock the buttons for good when the mop call never returns", async () => {
    const m = await pendingFlush(() => deferred().promise);
    await tick(m.card, 130_000);
    expect([
      disabledFlags(m.root),
      startButton(m.root)?.getAttribute("aria-disabled") === "true",
    ]).toEqual([FREE, false]);
  });

  it("AC-212: shows the error of the slider when the mop call fails after the deadline", async () => {
    const open = deferred();
    const m = await pendingFlush(() => open.promise);
    await tick(m.card, 6000);
    open.reject(new Error("denied"));
    await tick(m.card, 100);
    expect(errorText(m.root)).toBe("Wisch-Intensität konnte nicht gesetzt werden");
  });

  it("AC-230: starts no second time when the mop call fails after the deadline", async () => {
    const open = deferred();
    const m = await pendingFlush(() => open.promise);
    await tick(m.card, 6000);
    open.reject(new Error("denied"));
    await tick(m.card, 5000);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });
});

describe("the start button during the mop flush (AC-188 ff., AC-192, review 1)", () => {
  const text = (el: Element | undefined): string =>
    (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
    (queryAllDeep(root, ".rooms .room-chip") as HTMLElement[]).find(
      (c) => text(c.querySelector(".room-chip-name") ?? undefined) === name,
    );

  /**
   * Kitchen and hallway chosen, the room start fails (label "(2)" was frozen, the failure is shown),
   * then the hallway is dropped and a mop value waits; the press starts the flush with one room.
   */
  async function flushAfterFailedStart(dropHallway = true) {
    const open = deferred();
    let first = true;
    const m = await mountMop({
      sendCommand: () => (first ? Promise.reject(new Error("x")) : Promise.resolve({})),
      setMop: () => open.promise,
    });
    await openSettings(m.card);
    click(chip(m.root, "Küche"));
    await flush(m.card);
    click(chip(m.root, "Flur"));
    await flush(m.card);
    click(startButton(m.root));
    await flush(m.card);
    first = false;
    if (dropHallway) {
      click(chip(m.root, "Flur"));
      await flush(m.card);
    }
    click(mopRadios(m.root)[2]);
    await flush(m.card);
    const failureShown = /nicht gestartet/.test(deepText(m.root));
    click(startButton(m.root));
    await flush(m.card);
    return { ...m, failureShown };
  }

  it("AC-189: shows the label of the press, not an older frozen one, while the mop call is open", async () => {
    const m = await flushAfterFailedStart();
    expect(text(startButton(m.root))).toBe("Ausgewählte Räume reinigen (1)");
  });

  it("AC-192: removes an old start failure at once when the mop flush begins", async () => {
    const m = await flushAfterFailedStart(false);
    expect([m.failureShown, /nicht gestartet/.test(deepText(m.root))]).toEqual([true, false]);
  });
});

describe("start with a sign of life and the run after the stop (AC-224 to AC-226, AC-228)", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date(T * 1000));
  });

  const nowSeconds = (): number => Math.floor(Date.now() / 1000);

  async function mountDocked(status = "charging") {
    const live = { ...LIVE_DOCKED, status: [status, T - 600] as [string, number] };
    const history = { ...HISTORY_DOCKED, status: [[status, T - 600]] as [string, number][] };
    const hass = addMop(hassForRunCard(live, history)) as RunCardHass;
    const m = await mountCard(hass);
    await flush(m.card);
    await openSettings(m.card);
    return { ...m, hass, current: hass as RunCardHass };
  }
  type Ctx = Awaited<ReturnType<typeof mountDocked>>;

  async function setStatus(ctx: Ctx, value: string): Promise<void> {
    ctx.current = withRunLive(ctx.current, { status: [value, nowSeconds()] }) as RunCardHass;
    await ctx.update(ctx.current);
    await flush(ctx.card);
  }

  it("AC-228: a mop wash after the run in the dock (docked, no own start) is no run", async () => {
    const ctx = await mountDocked("washing_the_mop");
    expect(disabledFlags(ctx.root)).toEqual(FREE);
  });

  it("AC-228: a dust emptying after the run in the dock is no run", async () => {
    const ctx = await mountDocked("emptying_the_bin");
    expect(disabledFlags(ctx.root)).toEqual(FREE);
  });

  it("AC-228: locks the choice during the sign of life of the mop wash after the start", async () => {
    const ctx = await mountDocked();
    startButton(ctx.root)?.click();
    await flush(ctx.card);
    await setStatus(ctx, "washing_the_mop");
    expect([disabledFlags(ctx.root), hintText(ctx.root)]).toEqual([LOCKED, LOCK_HINT_DE]);
  });

  it("AC-228: locks the choice during the sign of life of the dust emptying after the start", async () => {
    const ctx = await mountDocked();
    startButton(ctx.root)?.click();
    await flush(ctx.card);
    await setStatus(ctx, "emptying_the_bin");
    expect(disabledFlags(ctx.root)).toEqual(LOCKED);
  });

  it("AC-229: frees the choice when the start deadline ran out (600 s of sign of life)", async () => {
    const ctx = await mountDocked();
    startButton(ctx.root)?.click();
    await flush(ctx.card);
    await setStatus(ctx, "washing_the_mop");
    await tick(ctx.card, 600_000);
    expect(disabledFlags(ctx.root)).toEqual(FREE);
  });

  it("AC-229: frees the choice when the run is expected no longer (90 s after a ended sign)", async () => {
    const ctx = await mountDocked();
    startButton(ctx.root)?.click();
    await flush(ctx.card);
    await setStatus(ctx, "washing_the_mop");
    await tick(ctx.card, 120_000);
    await setStatus(ctx, "charging");
    await tick(ctx.card, 90_000);
    expect(disabledFlags(ctx.root)).toEqual(FREE);
  });

  it("AC-228 b: locks the choice when the vacuum reports cleaning after the sign of life", async () => {
    const ctx = await mountDocked();
    startButton(ctx.root)?.click();
    await flush(ctx.card);
    await setStatus(ctx, "washing_the_mop");
    ctx.current = withVacuum(ctx.current, "cleaning") as RunCardHass;
    await ctx.update(ctx.current);
    expect(disabledFlags(ctx.root)).toEqual(LOCKED);
  });
});
