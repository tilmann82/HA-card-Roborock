import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import {
  callOrder,
  HELPER_ID,
  hassForMode,
  MODE_ID,
  type ModeHassOptions,
  modeCalls,
  vacuumStartCalls,
  withHelper,
  withMode,
} from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import {
  deepText,
  filledAlerts,
  mountCard,
  startButton as oneStartButton,
  queryAllDeep,
  settle,
} from "./test-dom";

/*
 * Behaviour contract assumed by these tests (increment 10b; AC-112 to AC-116, AC-41, AC-117).
 * The ui-designer may refine the look, not this contract.
 * - Config `cleaning_mode_helper: input_select.<name>` enables the default mode. Without it the
 *   card never calls select.select_option (AC-115); the existing room/control start tests stay as is.
 * - Start of room cleaning (the one start button with a selection) and without a selection (state
 *   docked or idle) run: (1) select.select_option {entity_id: <select "Reinigungsmodus">, option: M}
 *   only if the select state differs from M, (2) wait until a hass update shows the select at M
 *   (at most 10 s of fake time), (3) only then vacuum.send_command app_segment_clean resp.
 *   vacuum.start. "Resume" (state paused) never touches the select (AC-116).
 * - While waiting, the pressed button is aria-disabled="true" (and stays focusable); a second press
 *   sends nothing (AC-113).
 * - Failure (call rejects, no confirmation after 10 s, helper value not an option of the select,
 *   select missing or unavailable): no start call, selection stays (AC-41), a filled role="alert"
 *   inside `.rooms` (room start) resp. inside `.controls` (Start button) names the reason:
 *     set failed / not confirmed / select missing:
 *       de "Reinigungsmodus konnte nicht gesetzt werden", en "Cleaning mode could not be set"
 *     helper value invalid:
 *       de "Standard-Reinigungsmodus „<Wert>“ ist am Gerät nicht verfügbar",
 *       en "Default cleaning mode “<value>” is not available on the device"
 * - Fallback (helper configured but missing/unavailable/unknown): start without select_option, and
 *   before the start `.rooms .rooms-mode-notice` reads de "Standard-Reinigungsmodus nicht verfügbar
 *   – das Gerät entscheidet", en "Default cleaning mode not available – the device decides".
 * Not covered here: writing the job helper (increment 11); it must come after the confirmation.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type Mounted = Awaited<ReturnType<typeof mountMode>>;

const WAIT_MS = 10_000;
const SET_FAILED = /Reinigungsmodus konnte nicht gesetzt werden|Cleaning mode could not be set/i;
const NOT_AVAILABLE = /am Gerät nicht verfügbar|not available on the device/i;
const NOTICE =
  /Standard-Reinigungsmodus nicht verfügbar\s+[–-]\s+das Gerät entscheidet|Default cleaning mode not available\s+[–-]\s+the device decides/i;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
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

/** The select state follows the card's call (what the real integration does after a while). */
async function confirm(m: Mounted, state: string): Promise<void> {
  await m.update(withMode(m.hass, state));
  await flush(m.card);
}

const isAriaDisabled = (el: Element | undefined): boolean =>
  el?.getAttribute("aria-disabled") === "true";

const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
const pressed = (root: ParentNode): string[] =>
  queryAllDeep(root, ".rooms .room-chip")
    .filter((c) => c.getAttribute("aria-pressed") === "true")
    .map((c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim());
// v0.4.0 (AC-183): one start button; with a selection it starts the rooms, without it the whole home.
const roomStart = (root: ParentNode): HTMLElement | undefined => oneStartButton(root);
const controlStart = (root: ParentNode): HTMLElement | undefined => oneStartButton(root);

const roomsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".rooms")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");
const controlsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".controls")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

/** Chooses Küche and presses the start button ("Ausgewählte Räume reinigen (1)"). */
async function startRooms(m: Mounted): Promise<void> {
  chip(m.root, "Küche")?.click();
  await flush(m.card);
  roomStart(m.root)?.click();
  await flush(m.card);
}

async function startButton(m: Mounted): Promise<void> {
  controlStart(m.root)?.click();
  await flush(m.card);
}

describe("room start sets the default mode first (AC-113)", () => {
  it("AC-113: sets the select to the helper value exactly once when it differs", async () => {
    const m = await mountMode();
    await startRooms(m);
    expect(modeCalls(m.hass)).toEqual([
      ["select", "select_option", { entity_id: MODE_ID, option: "mop" }],
    ]);
  });

  it("AC-113: sends no app_segment_clean while the select does not yet show the mode", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, 5_000);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-113: sends app_segment_clean exactly once after the select shows the mode", async () => {
    const m = await mountMode();
    await startRooms(m);
    await confirm(m, "mop");
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-113: calls select_option before app_segment_clean", async () => {
    const m = await mountMode();
    await startRooms(m);
    await confirm(m, "mop");
    expect(callOrder(m.hass)).toEqual(["select.select_option", "vacuum.send_command"]);
  });

  it("AC-113: keeps the chosen rooms in the start call", async () => {
    const m = await mountMode();
    await startRooms(m);
    await confirm(m, "mop");
    const data = sendCommandCalls(m.hass)[0]?.[2] as { params: { segments: number[] }[] };
    expect(data.params[0]?.segments).toEqual([22]);
  });

  it("AC-113: still starts when the select follows only just before the 10 seconds are over", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS - 1);
    await confirm(m, "mop");
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-113: sends no select_option when the select already shows the mode", async () => {
    const m = await mountMode({ mode: "mop" });
    await startRooms(m);
    expect(modeCalls(m.hass)).toHaveLength(0);
  });

  it("AC-113: starts at once when the select already shows the mode", async () => {
    const m = await mountMode({ mode: "mop" });
    await startRooms(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-113: sets the mode again at the next start (the device falls back after each run)", async () => {
    const m = await mountMode();
    await startRooms(m);
    await confirm(m, "mop");
    // AC-189: the start button stays locked until the robot changes its state (cleaning, then docked).
    await m.update(withVacuumState(m.hass, "cleaning"));
    await flush(m.card);
    await m.update(withMode(withVacuumState(m.hass, "docked"), "vac_and_mop"));
    await flush(m.card);
    await startRooms(m);
    expect(modeCalls(m.hass)).toHaveLength(2);
  });

  it("AC-113: marks the start button aria-disabled while it waits for the select", async () => {
    const m = await mountMode();
    await startRooms(m);
    expect(isAriaDisabled(roomStart(m.root))).toBe(true);
  });

  it("AC-113: sends select_option only once for several presses while it waits", async () => {
    const m = await mountMode();
    chip(m.root, "Küche")?.click();
    await flush(m.card);
    const start = roomStart(m.root);
    start?.click();
    start?.click();
    await flush(m.card);
    roomStart(m.root)?.click();
    await flush(m.card);
    expect(modeCalls(m.hass)).toHaveLength(1);
  });

  it("AC-113: sends app_segment_clean only once when further hass updates follow the confirmation", async () => {
    const m = await mountMode();
    await startRooms(m);
    await confirm(m, "mop");
    await m.update(withHelper(withMode(m.hass, "mop"), "mop"));
    await advance(m.card, WAIT_MS);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-41: resets the selection after the start that followed the mode change", async () => {
    const m = await mountMode();
    await startRooms(m);
    await confirm(m, "mop");
    expect(pressed(m.root)).toEqual([]);
  });

  it("AC-41: keeps the selection while it waits for the select", async () => {
    const m = await mountMode();
    await startRooms(m);
    expect(pressed(m.root)).toEqual(["Küche"]);
  });
});

describe("room start does not start when the mode cannot be set (AC-114)", () => {
  it("AC-114: sends no app_segment_clean when the select_option call is rejected", async () => {
    const m = await mountMode({ selectOption: () => Promise.reject(new Error("denied")) });
    await startRooms(m);
    await advance(m.card, WAIT_MS);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: names the failure in an alert when the select_option call is rejected", async () => {
    const m = await mountMode({ selectOption: () => Promise.reject(new Error("denied")) });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(SET_FAILED);
  });

  it("AC-41: keeps the selection when the select_option call is rejected", async () => {
    const m = await mountMode({ selectOption: () => Promise.reject(new Error("denied")) });
    await startRooms(m);
    expect(pressed(m.root)).toEqual(["Küche"]);
  });

  it("AC-114: lets the user start again after the rejected call", async () => {
    let fail = true;
    const m = await mountMode({
      selectOption: () => (fail ? Promise.reject(new Error("denied")) : Promise.resolve({})),
    });
    await startRooms(m);
    fail = false;
    roomStart(m.root)?.click();
    await flush(m.card);
    expect(modeCalls(m.hass)).toHaveLength(2);
  });

  it("AC-114: shows no failure message before the 10 seconds are over", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS - 1);
    expect(roomsAlerts(m.root)).toBe("");
  });

  it("AC-114: names the failure after 10 seconds without the select showing the mode", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS);
    expect(roomsAlerts(m.root)).toMatch(SET_FAILED);
  });

  it("AC-114: sends no app_segment_clean after 10 seconds without confirmation", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS + 5_000);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-41: keeps the selection after 10 seconds without confirmation", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS);
    expect(pressed(m.root)).toEqual(["Küche"]);
  });

  it("AC-114: frees the start button after 10 seconds without confirmation", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS);
    expect(isAriaDisabled(roomStart(m.root))).toBe(false);
  });

  it("AC-114: ignores a select that shows the mode only after the 10 seconds", async () => {
    const m = await mountMode();
    await startRooms(m);
    await advance(m.card, WAIT_MS);
    await confirm(m, "mop");
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: sends nothing when the helper value is not an option of the select", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    await startRooms(m);
    expect([modeCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([0, 0]);
  });

  it("AC-114: names the invalid helper value in an alert", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(/turbo/);
  });

  it("AC-114: says the value is not available on the device", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(NOT_AVAILABLE);
  });

  it("AC-114: says in English that the value is not available on the device", async () => {
    const m = await mountMode({
      helper: "turbo",
      helperOptions: ["turbo", "mop"],
      language: "en",
    });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(/turbo.*not available on the device/);
  });

  it("AC-41: keeps the selection when the helper value is invalid", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    await startRooms(m);
    expect(pressed(m.root)).toEqual(["Küche"]);
  });

  it("AC-114: sends nothing when the select Reinigungsmodus does not exist", async () => {
    const m = await mountMode({ mode: null });
    await startRooms(m);
    expect([modeCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([0, 0]);
  });

  it("AC-114: names the failure when the select Reinigungsmodus does not exist", async () => {
    const m = await mountMode({ mode: null });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(SET_FAILED);
  });

  it("AC-114: sends nothing when the select Reinigungsmodus is unavailable", async () => {
    const m = await mountMode({ mode: "unavailable" });
    await startRooms(m);
    expect([modeCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([0, 0]);
  });

  it("AC-114: reports the failure in English", async () => {
    const m = await mountMode({
      language: "en",
      selectOption: () => Promise.reject(new Error("denied")),
    });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(/Cleaning mode could not be set/);
  });

  it("AC-41: lets a slow select_option call end the wait without a start when it fails late", async () => {
    const slow = deferred();
    const m = await mountMode({ selectOption: () => slow.promise });
    await startRooms(m);
    slow.reject(new Error("late"));
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });
});

describe("fallbacks without a usable helper (AC-115)", () => {
  it("AC-115: sends no select_option when no helper is configured", async () => {
    const m = await mountMode({}, false);
    await startRooms(m);
    expect(modeCalls(m.hass)).toHaveLength(0);
  });

  it("AC-115: starts the rooms at once when no helper is configured", async () => {
    const m = await mountMode({}, false);
    await startRooms(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-115: shows no notice when no helper is configured", async () => {
    const m = await mountMode({}, false);
    expect(queryAllDeep(m.root, ".rooms-mode-notice")).toHaveLength(0);
  });

  it.each([
    ["missing", { helper: null }],
    ["unavailable", { helper: "unavailable" }],
    ["unknown", { helper: "unknown" }],
  ] as const)(
    "AC-115: shows the notice before the start when the helper is %s",
    async (_n, opts) => {
      const m = await mountMode(opts);
      expect(deepText(queryAllDeep(m.root, ".rooms .rooms-mode-notice")[0] ?? m.root)).toMatch(
        NOTICE,
      );
    },
  );

  it("AC-115: shows the notice in English", async () => {
    const m = await mountMode({ helper: "unavailable", language: "en" });
    expect(deepText(queryAllDeep(m.root, ".rooms .rooms-mode-notice")[0] ?? m.root)).toMatch(
      NOTICE,
    );
  });

  it.each([
    ["missing", { helper: null }],
    ["unavailable", { helper: "unavailable" }],
    ["unknown", { helper: "unknown" }],
  ] as const)(
    "AC-115: starts the rooms without select_option when the helper is %s",
    async (_n, opts) => {
      const m = await mountMode(opts);
      await startRooms(m);
      expect([modeCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([0, 1]);
    },
  );

  it("AC-115: does not lock the start button when the helper is unavailable", async () => {
    const m = await mountMode({ helper: "unavailable" });
    chip(m.root, "Küche")?.click();
    await flush(m.card);
    expect(isAriaDisabled(roomStart(m.root))).toBe(false);
  });

  it("AC-115: shows no notice while the helper works", async () => {
    const m = await mountMode();
    expect(queryAllDeep(m.root, ".rooms-mode-notice")).toHaveLength(0);
  });

  it("AC-115: shows the notice when the helper becomes unavailable later", async () => {
    const m = await mountMode();
    await m.update(withHelper(m.hass, "unavailable"));
    expect(queryAllDeep(m.root, ".rooms .rooms-mode-notice")).toHaveLength(1);
  });

  it("AC-115: starts the Start button without select_option when the helper is unavailable", async () => {
    const m = await mountMode({ helper: "unavailable" });
    await startButton(m);
    expect([modeCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 1]);
  });
});

describe("Start button sets the default mode first (AC-116)", () => {
  it.each(["docked", "idle"])(
    "AC-116: sets the mode once before vacuum.start in state %s",
    async (state) => {
      const m = await mountMode({ vacuum_state: state });
      await startButton(m);
      expect(modeCalls(m.hass)).toEqual([
        ["select", "select_option", { entity_id: MODE_ID, option: "mop" }],
      ]);
    },
  );

  it("AC-116: sends no vacuum.start while the select does not yet show the mode", async () => {
    const m = await mountMode();
    await startButton(m);
    await advance(m.card, 5_000);
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-116: calls vacuum.start exactly once after the select shows the mode", async () => {
    const m = await mountMode();
    await startButton(m);
    await confirm(m, "mop");
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-116: calls select_option before vacuum.start", async () => {
    const m = await mountMode();
    await startButton(m);
    await confirm(m, "mop");
    expect(callOrder(m.hass)).toEqual(["select.select_option", "vacuum.start"]);
  });

  it("AC-116: sends no select_option when the select already shows the mode", async () => {
    const m = await mountMode({ mode: "mop" });
    await startButton(m);
    expect([modeCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 1]);
  });

  it("AC-116: sends select_option only once for several presses while it waits", async () => {
    const m = await mountMode();
    const start = controlStart(m.root);
    start?.click();
    start?.click();
    await flush(m.card);
    controlStart(m.root)?.click();
    await flush(m.card);
    expect(modeCalls(m.hass)).toHaveLength(1);
  });

  it("AC-116: marks the Start button aria-disabled while it waits for the select", async () => {
    const m = await mountMode();
    await startButton(m);
    expect(isAriaDisabled(controlStart(m.root))).toBe(true);
  });

  it("AC-116: never touches the select when the user resumes a paused run", async () => {
    const m = await mountMode({ vacuum_state: "paused" });
    await startButton(m);
    expect(modeCalls(m.hass)).toHaveLength(0);
  });

  it("AC-116: sends vacuum.start at once when the user resumes a paused run", async () => {
    const m = await mountMode({ vacuum_state: "paused" });
    await startButton(m);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-115: starts at once without select_option when no helper is configured", async () => {
    const m = await mountMode({}, false);
    await startButton(m);
    expect([modeCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 1]);
  });

  it("AC-114: sends no vacuum.start when the select_option call is rejected", async () => {
    const m = await mountMode({ selectOption: () => Promise.reject(new Error("denied")) });
    await startButton(m);
    await advance(m.card, WAIT_MS);
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: names the failure in the controls alert when the call is rejected", async () => {
    const m = await mountMode({ selectOption: () => Promise.reject(new Error("denied")) });
    await startButton(m);
    expect(controlsAlerts(m.root)).toMatch(SET_FAILED);
  });

  it("AC-114: sends no vacuum.start after 10 seconds without confirmation", async () => {
    const m = await mountMode();
    await startButton(m);
    await advance(m.card, WAIT_MS + 5_000);
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: names the failure in the controls alert after 10 seconds without confirmation", async () => {
    const m = await mountMode();
    await startButton(m);
    await advance(m.card, WAIT_MS);
    expect(controlsAlerts(m.root)).toMatch(SET_FAILED);
  });

  it("AC-114: ignores a select that shows the mode only after the 10 seconds", async () => {
    const m = await mountMode();
    await startButton(m);
    await advance(m.card, WAIT_MS);
    await confirm(m, "mop");
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: sends nothing when the helper value is not an option of the select", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    await startButton(m);
    expect([modeCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 0]);
  });

  it("AC-114: names the invalid helper value in the controls alert", async () => {
    const m = await mountMode({ helper: "turbo", helperOptions: ["turbo", "mop"] });
    await startButton(m);
    expect(controlsAlerts(m.root)).toMatch(/turbo/);
  });

  it("AC-114: sends no vacuum.start when the select Reinigungsmodus does not exist", async () => {
    const m = await mountMode({ mode: null });
    await startButton(m);
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });
});
