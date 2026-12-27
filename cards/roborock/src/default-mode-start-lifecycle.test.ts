import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { withSelectedMap } from "./map-select-fixtures";
import {
  HELPER_ID,
  hassForMode,
  helperCalls,
  MODE_ID,
  type ModeHassOptions,
  modeCalls,
  vacuumStartCalls,
  withMode,
} from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import {
  deepText,
  filledAlerts,
  mountCard,
  startButton as oneStartButton,
  openSettings,
  queryAllDeep,
  settle,
} from "./test-dom";

/*
 * Behaviour contract for the review findings of increment 10b (lifecycle of a waiting start).
 * Builds on the contract in default-mode-start.test.ts.
 * - Disconnecting the card, a different vacuum entity (setConfig) and a map change (AC-40) end a
 *   waiting start for good: nothing is sent later and no timer is left over.
 * - A select that shows the mode before the select_option call has returned still gives exactly one start.
 * - The robot state is checked again when the start is released (AC-124): when it is not docked/idle
 *   (cleaning, paused, returning, error, unavailable) nothing is sent and a filled role="alert"
 *   (inside `.rooms` resp. `.controls`) reads
 *     de "Start abgebrochen: Roboter ist nicht bereit", en "Start cancelled: robot is not ready".
 * - While any start waits for the mode, the one start button is aria-disabled="true" and a further
 *   click sends nothing.
 * - The raw value inside `.rooms-mode-warning` is the whole text of its own <strong> or <b> element.
 * - A failed change of the default mode picker that finishes after a newer change succeeded leaves no
 *   error message behind.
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
type Mounted = Awaited<ReturnType<typeof mountMode>>;

const WAIT_MS = 10_000;
const SET_FAILED = /Reinigungsmodus konnte nicht gesetzt werden|Cleaning mode could not be set/i;
const NOT_READY =
  /Start abgebrochen: Roboter ist nicht bereit|Start cancelled: robot is not ready/i;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

async function mountMode(options: ModeHassOptions = {}) {
  const hass = hassForMode(options);
  const mounted = await mountCard(hass, { cleaning_mode_helper: HELPER_ID });
  await flush(mounted.card);
  return { hass, ...mounted };
}

async function confirm(m: Mounted, hass = m.hass): Promise<void> {
  await m.update(withMode(hass, "mop"));
  await flush(m.card);
}

const isAriaDisabled = (el: Element | undefined): boolean =>
  el?.getAttribute("aria-disabled") === "true";

const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
// v0.4.0 (AC-183): one start button; with a selection it starts the rooms, without it the whole home.
const roomStart = (root: ParentNode): HTMLElement | undefined => oneStartButton(root);
const controlStart = (root: ParentNode): HTMLElement | undefined => oneStartButton(root);
const alertsIn = (root: ParentNode, selector: string): string =>
  filledAlerts(queryAllDeep(root, selector)[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

async function selectKitchen(m: Mounted): Promise<void> {
  chip(m.root, "Küche")?.click();
  await flush(m.card);
}

async function startRooms(m: Mounted): Promise<void> {
  await selectKitchen(m);
  roomStart(m.root)?.click();
  await flush(m.card);
}

async function startButton(m: Mounted): Promise<void> {
  controlStart(m.root)?.click();
  await flush(m.card);
}

/** Same hass plus a second vacuum, so that setConfig can switch the entity. */
function withOtherVacuum(m: Mounted) {
  const vacuum = m.hass.states["vacuum.robert"];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...m.hass,
    states: { ...m.hass.states, "vacuum.other": { ...vacuum, entity_id: "vacuum.other" } },
  };
}

async function switchEntity(m: Mounted): Promise<void> {
  await m.update(withOtherVacuum(m) as typeof m.hass);
  m.card.setConfig({
    type: "custom:roborock-card",
    entity: "vacuum.other",
    cleaning_mode_helper: HELPER_ID,
  });
  await flush(m.card);
}

describe("a waiting start ends when the card is disconnected", () => {
  it.each(["rooms", "controls"] as const)(
    "AC-113: sends no start after the card was removed (%s)",
    async (source) => {
      const m = await mountMode();
      if (source === "rooms") await startRooms(m);
      else await startButton(m);
      m.card.remove();
      m.card.hass = withMode(m.hass, "mop");
      await advance(m.card, WAIT_MS + 1_000);
      expect([sendCommandCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 0]);
    },
  );

  it("AC-114: leaves no timer of the wait behind after the card was removed", async () => {
    const m = await mountMode();
    const before = vi.getTimerCount();
    await startRooms(m);
    m.card.remove();
    await flush(m.card);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
  });

  it("AC-113: sends no start when the card is attached again after the select confirmed", async () => {
    const m = await mountMode();
    await startRooms(m);
    m.card.remove();
    m.card.hass = withMode(m.hass, "mop");
    document.body.append(m.card);
    await advance(m.card, WAIT_MS + 1_000);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });
});

describe("a waiting start ends when the vacuum entity changes", () => {
  it.each(["rooms", "controls"] as const)(
    "AC-113: sends no start for the old vacuum after setConfig with another entity (%s)",
    async (source) => {
      const m = await mountMode();
      if (source === "rooms") await startRooms(m);
      else await startButton(m);
      await switchEntity(m);
      await confirm(m, withOtherVacuum(m) as typeof m.hass);
      expect([sendCommandCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 0]);
    },
  );

  it("AC-114: shows no failure of the old start when the 10 seconds run out after the switch", async () => {
    const m = await mountMode();
    await startButton(m);
    await switchEntity(m);
    await advance(m.card, WAIT_MS + 1_000);
    expect(alertsIn(m.root, ".controls")).not.toMatch(SET_FAILED);
  });

  it("AC-113: makes the Start button usable again after the switch", async () => {
    const m = await mountMode();
    await startButton(m);
    await switchEntity(m);
    expect(isAriaDisabled(controlStart(m.root))).toBe(false);
  });
});

describe("a waiting room start ends when the map changes (AC-40)", () => {
  it("AC-40: sends no app_segment_clean after a map change while it waited", async () => {
    const m = await mountMode({ options: ["Map 0", "Map 1"] });
    await startRooms(m);
    const other = withSelectedMap(m.hass, "Map 1");
    await m.update(other);
    await confirm(m, other);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-40: discards the selection when the map changes while it waited", async () => {
    const m = await mountMode({ options: ["Map 0", "Map 1"] });
    await startRooms(m);
    const other = withSelectedMap(m.hass, "Map 1");
    await m.update(other);
    await confirm(m, other);
    const pressed = queryAllDeep(m.root, ".rooms .room-chip").filter(
      (c) => c.getAttribute("aria-pressed") === "true",
    );
    expect(pressed).toHaveLength(0);
  });
});

describe("the select confirms before select_option returns (AC-113)", () => {
  it("AC-113: starts exactly once when the update comes before the call resolves", async () => {
    const slow = deferred();
    const m = await mountMode({ selectOption: () => slow.promise });
    await startRooms(m);
    await confirm(m);
    slow.resolve({ context: {} });
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-114: shows no failure after the 10 seconds when the update came first", async () => {
    const slow = deferred();
    const m = await mountMode({ selectOption: () => slow.promise });
    await startRooms(m);
    await confirm(m);
    slow.resolve({ context: {} });
    await advance(m.card, WAIT_MS + 1_000);
    // v0.4.0 (AC-192): start messages of the room start stand at the one start button in `.controls`.
    expect(alertsIn(m.root, ".controls")).toBe("");
  });

  it("AC-113: starts exactly once with the Start button when the update comes first", async () => {
    const slow = deferred();
    const m = await mountMode({ selectOption: () => slow.promise });
    await startButton(m);
    await confirm(m);
    slow.resolve({ context: {} });
    await advance(m.card, WAIT_MS + 1_000);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });
});

describe("the robot state is checked again when the start is released (AC-124)", () => {
  const BAD = ["cleaning", "paused", "returning", "error", "unavailable"];

  it.each(BAD)("AC-124: sends no app_segment_clean when the robot became %s", async (state) => {
    const m = await mountMode();
    await startRooms(m);
    const busy = withVacuumState(m.hass, state);
    await m.update(busy);
    await confirm(m, busy);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it.each(BAD)("AC-124: sends no vacuum.start when the robot became %s", async (state) => {
    const m = await mountMode();
    await startButton(m);
    const busy = withVacuumState(m.hass, state);
    await m.update(busy);
    await confirm(m, busy);
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-124: names the cancelled room start in the alert at the start button (AC-192)", async () => {
    const m = await mountMode();
    await startRooms(m);
    const busy = withVacuumState(m.hass, "cleaning");
    await m.update(busy);
    await confirm(m, busy);
    expect(alertsIn(m.root, ".controls")).toMatch(NOT_READY);
  });

  it("AC-124: names the cancelled Start button start in the controls alert", async () => {
    const m = await mountMode();
    await startButton(m);
    const busy = withVacuumState(m.hass, "returning");
    await m.update(busy);
    await confirm(m, busy);
    expect(alertsIn(m.root, ".controls")).toMatch(NOT_READY);
  });

  it("AC-124: says in English that the start was cancelled", async () => {
    const m = await mountMode({ language: "en" });
    await startRooms(m);
    const busy = withVacuumState(m.hass, "error");
    await m.update(busy);
    await confirm(m, busy);
    expect(alertsIn(m.root, ".controls")).toMatch(/Start cancelled: robot is not ready/);
  });

  it("AC-124: still starts when the robot is idle at release time", async () => {
    const m = await mountMode();
    await startRooms(m);
    const idle = withVacuumState(m.hass, "idle");
    await m.update(idle);
    await confirm(m, idle);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });
});

describe("the one start button locks while a start waits (AC-113, AC-189)", () => {
  it("AC-113: marks the start button aria-disabled while the room start waits", async () => {
    const m = await mountMode();
    await startRooms(m);
    expect(isAriaDisabled(controlStart(m.root))).toBe(true);
  });

  it("AC-113: sends nothing when the button is pressed again while the room start waits", async () => {
    const m = await mountMode();
    await startRooms(m);
    controlStart(m.root)?.click();
    await flush(m.card);
    expect([modeCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([1, 0]);
  });

  it("AC-113: marks the start button aria-disabled while the start without a selection waits", async () => {
    const m = await mountMode();
    await startButton(m);
    expect(isAriaDisabled(roomStart(m.root))).toBe(true);
  });

  it("AC-113: sends nothing when the button is pressed again while the start without a selection waits", async () => {
    const m = await mountMode();
    await startButton(m);
    roomStart(m.root)?.click();
    await flush(m.card);
    await confirm(m);
    expect([modeCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([1, 1]);
  });
});

describe("the invalid default value is set apart (AC-121)", () => {
  const warningValue = (root: ParentNode): string | undefined =>
    queryAllDeep(root, ".rooms-mode-warning strong, .rooms-mode-warning b")[0]?.textContent ??
    undefined;

  it("AC-121: puts the raw value alone into a strong element of the warning", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    expect(warningValue(m.root)).toBe("turbo");
  });

  it("AC-121: does the same in English", async () => {
    const m = await mountMode({
      helper: "turbo",
      helperOptions: ["turbo", "mop"],
      language: "en",
    });
    expect(warningValue(m.root)).toBe("turbo");
  });
});

describe("a late failure of an older picker change leaves no message (AC-121)", () => {
  it("AC-121: shows no error when change A fails after change B succeeded", async () => {
    const first = deferred();
    let calls = 0;
    const m = await mountMode({
      helperSelectOption: () => (++calls === 1 ? first.promise : Promise.resolve({})),
    });
    await openSettings(m.card);
    const select = queryAllDeep(m.root, ".rooms-mode select")[0] as HTMLSelectElement;
    select.value = "vacuum";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(m.card);
    select.value = "smart_mode";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(m.card);
    first.reject(new Error("late"));
    await flush(m.card);
    expect([helperCalls(m.hass).length, alertsIn(m.root, ".rooms")]).toEqual([2, ""]);
  });
});

describe("a helper value custom does not block the start (AC-222, A-6)", () => {
  const CUSTOM_OPTION = ["custom"];

  async function confirmCustom(m: Mounted): Promise<void> {
    await m.update(withMode(m.hass, "custom"));
    await flush(m.card);
  }

  it("AC-222: sets the device mode to custom and starts when the helper stands on custom", async () => {
    const m = await mountMode({ helper: "custom" });
    await startButton(m);
    await confirmCustom(m);
    expect([modeCalls(m.hass), vacuumStartCalls(m.hass).length]).toEqual([
      [["select", "select_option", { entity_id: MODE_ID, option: "custom" }]],
      1,
    ]);
  });

  it("AC-222: shows no start error when the helper stands on custom", async () => {
    const m = await mountMode({ helper: "custom" });
    await startButton(m);
    await confirmCustom(m);
    expect(alertsIn(m.root, ".controls")).toBe("");
  });

  it("AC-222: sets the device mode to custom and starts when custom is the only helper option", async () => {
    const m = await mountMode({ helper: "custom", helperOptions: CUSTOM_OPTION });
    await startButton(m);
    await confirmCustom(m);
    expect([modeCalls(m.hass), vacuumStartCalls(m.hass).length]).toEqual([
      [["select", "select_option", { entity_id: MODE_ID, option: "custom" }]],
      1,
    ]);
  });

  it("AC-222: shows no start error when custom is the only helper option", async () => {
    const m = await mountMode({ helper: "custom", helperOptions: CUSTOM_OPTION });
    await startButton(m);
    await confirmCustom(m);
    expect(alertsIn(m.root, ".controls")).toBe("");
  });
});
