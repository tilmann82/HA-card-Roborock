import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { withSelectedMap } from "./map-select-fixtures";
import {
  hassForRooms,
  keyedResponse,
  SPIKE_MAPS,
  SPIKE_ROOMS,
  sendCommandCalls,
} from "./rooms-fixtures";
import { byRole, deepText, mountCard, openSettings, queryAllDeep, settle } from "./test-dom";

/*
 * Review findings of increment 10 (AC-37 focus, AC-124, AC-125, AC-126, AC-36, AC-41, AC-117).
 * DOM contract on top of rooms-selection-view.test.ts:
 * - Focus (Vorgabe 7.2): the focused element is read via the (nested) shadowRoot.activeElement. After a
 *   move the focus stays on the same move button of the same room, also when it becomes aria-disabled
 *   at the border. Deselecting a room while one of its move buttons has focus moves the focus to the
 *   chip of that room.
 * - Start lock (AC-124): the start button is aria-disabled="true" (not `disabled`) for cleaning,
 *   paused, returning, error, unavailable, unknown; free in docked and idle. Its aria-describedby
 *   points to an element whose text is the reason:
 *     de: running "Läuft bereits", unreachable "Roboter nicht erreichbar", error "Roboter meldet einen Fehler"
 *     en: running "Already running", unreachable "Robot unreachable", error "Robot reports an error"
 *   Without a reason the hint text is absent (no aria-describedby, or it points to an empty element).
 * - Pending start (AC-125): chips, move buttons, repeat radios and start are aria-disabled="true".
 * - Announcement (Vorgabe 7.2): `.room-order-group [role="status"]` reads "<Raum> ist jetzt Position n
 *   von m" / "<room> is now position n of m" after a move and is empty after any selection change.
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

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const SPIKE_NAMES = Object.values(SPIKE_ROOMS);
const FAILURE_DE = /Raumreinigung konnte nicht gestartet werden/;

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const ariaDisabled = (el: Element | undefined): string | null =>
  el?.getAttribute("aria-disabled") ?? null;

const chipEls = (root: ParentNode) => queryAllDeep(root, ".rooms .room-chip") as HTMLElement[];
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  chipEls(root).find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  );
const pressed = (root: ParentNode): string[] =>
  chipEls(root)
    .filter((c) => c.getAttribute("aria-pressed") === "true")
    .map((c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim());

const orderItems = (root: ParentNode): Element[] => queryAllDeep(root, ".room-order li");
const orderNames = (root: ParentNode): (string | undefined)[] =>
  orderItems(root).map((li) => SPIKE_NAMES.find((n) => (li.textContent ?? "").includes(n)));
const EARLIER = /nach vorn|earlier/i;
const LATER = /nach hinten|later/i;
const moveButton = (root: ParentNode, room: string, dir: RegExp): HTMLElement | undefined => {
  const li = orderItems(root).find((item) => (item.textContent ?? "").includes(room));
  return li && (byRole(li, "button").find((b) => dir.test(nameOf(b))) as HTMLElement | undefined);
};
const allMoveButtons = (root: ParentNode): Element[] =>
  orderItems(root).flatMap((li) => byRole(li, "button"));

const repeatGroup = (root: ParentNode) =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(nameOf(g)),
  );
const radios = (root: ParentNode): HTMLElement[] =>
  queryAllDeep(repeatGroup(root) ?? root, '[role="radio"]') as HTMLElement[];
const radio = (root: ParentNode, n: number): HTMLElement | undefined =>
  radios(root).find((r) => (r.textContent ?? "").trim() === String(n));
const checkedRepeat = (root: ParentNode): string[] =>
  radios(root)
    .filter((r) => r.getAttribute("aria-checked") === "true")
    .map((r) => (r.textContent ?? "").trim());

const startButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;
const reloadButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /neu laden|reload/i.test(deepText(b))) as
    | HTMLElement
    | undefined;
const roomsText = (root: ParentNode): string => deepText(queryAllDeep(root, ".rooms")[0] ?? root);

/** Text of the elements the start button is described by. */
function hintText(root: ParentNode): string {
  const ids = (startButton(root)?.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const all = queryAllDeep(root, "*");
  return ids
    .map((id) => deepText(all.find((el) => el.id === id) ?? document.createElement("i")))
    .join(" ")
    .trim();
}

/** The focused element, descending through nested shadow roots. */
function activeElement(root: ParentNode): Element | null {
  let current = (root as ShadowRoot).activeElement;
  while (current?.shadowRoot?.activeElement) current = current.shadowRoot.activeElement;
  return current;
}

async function select(card: CardRef, root: ParentNode, ...names: string[]): Promise<void> {
  for (const name of names) {
    chip(root, name)?.click();
    await flush(card);
  }
}

async function click(card: CardRef, el: HTMLElement | undefined): Promise<void> {
  // The repeats live in the collapsed settings area (AC-128): open it like a user would.
  if (el?.getAttribute("role") === "radio") await openSettings(card);
  el?.click();
  await flush(card);
}

/** Moves focus to the element first (a synthetic click does not), then activates it. */
async function focusAndClick(card: CardRef, el: HTMLElement | undefined): Promise<void> {
  el?.focus();
  await click(card, el);
}

describe("focus after reordering (AC-37, Vorgabe 7.2)", () => {
  it("AC-37: keeps the focus on the move-later button of the moved room", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await focusAndClick(card, moveButton(root, "Küche", LATER));
    expect(activeElement(root)).toBe(moveButton(root, "Küche", LATER));
  });

  it("AC-37: keeps the focus on the move-earlier button of the moved room", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await focusAndClick(card, moveButton(root, "Esszimmer", EARLIER));
    expect(activeElement(root)).toBe(moveButton(root, "Esszimmer", EARLIER));
  });

  it("AC-37: keeps the focus on move-later when the room reaches the end and it becomes aria-disabled", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    await focusAndClick(card, moveButton(root, "Küche", LATER));
    expect([
      activeElement(root) === moveButton(root, "Küche", LATER),
      ariaDisabled(moveButton(root, "Küche", LATER)),
    ]).toEqual([true, "true"]);
  });

  it("AC-37: keeps the focus on move-earlier when the room reaches the start and it becomes aria-disabled", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    await focusAndClick(card, moveButton(root, "Flur", EARLIER));
    expect([
      activeElement(root) === moveButton(root, "Flur", EARLIER),
      ariaDisabled(moveButton(root, "Flur", EARLIER)),
    ]).toEqual([true, "true"]);
  });

  it("AC-36: keeps the focus on the chip when it is tapped to deselect the room", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    await focusAndClick(card, chip(root, "Küche"));
    expect(activeElement(root)).toBe(chip(root, "Küche"));
  });

  it("AC-37: moves the focus to the chip of a room that is deselected while its move button has focus", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    moveButton(root, "Flur", LATER)?.focus();
    await click(card, chip(root, "Flur"));
    expect(activeElement(root)).toBe(chip(root, "Flur"));
  });

  it("AC-37: leaves the focus alone when another room than the focused one is deselected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    moveButton(root, "Flur", EARLIER)?.focus();
    await click(card, chip(root, "Küche"));
    expect(activeElement(root)).toBe(moveButton(root, "Flur", EARLIER));
  });
});

describe("selection after a failed reload (AC-126)", () => {
  async function failedStartThenReload(secondGetMaps: () => Promise<unknown>) {
    let attempt = 0;
    const hass = hassForRooms({
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      getMaps: () => {
        attempt += 1;
        if (attempt === 2) return secondGetMaps();
        return Promise.resolve(keyedResponse(SPIKE_MAPS));
      },
    });
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Esszimmer", "Flur");
    await click(mounted.card, radio(mounted.root, 2));
    await click(mounted.card, startButton(mounted.root));
    await click(mounted.card, reloadButton(mounted.root));
    return { hass, ...mounted };
  }

  /** Reloads once more (succeeds) so that the retained selection becomes observable again. */
  async function reloadAgain({ card, root }: { card: CardRef; root: ParentNode }) {
    await click(card, reloadButton(root));
  }

  it("AC-126: keeps the selection order when the reload ends with an error", async () => {
    const mounted = await failedStartThenReload(() => Promise.reject(new Error("offline")));
    await reloadAgain(mounted);
    expect(orderNames(mounted.root)).toEqual(["Küche", "Esszimmer", "Flur"]);
  });

  it("AC-126: keeps the pressed chips when the reload ends with an error", async () => {
    const mounted = await failedStartThenReload(() => Promise.reject(new Error("offline")));
    await reloadAgain(mounted);
    expect(pressed(mounted.root).sort()).toEqual(["Esszimmer", "Flur", "Küche"]);
  });

  it("AC-126: keeps the repeats when the reload ends with an error", async () => {
    const mounted = await failedStartThenReload(() => Promise.reject(new Error("offline")));
    await reloadAgain(mounted);
    expect(checkedRepeat(mounted.root)).toEqual(["2"]);
  });

  it("AC-126: keeps the selection order when the reload runs into the 20 s limit", async () => {
    const mounted = await failedStartThenReload(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(mounted.card);
    await reloadAgain(mounted);
    expect(orderNames(mounted.root)).toEqual(["Küche", "Esszimmer", "Flur"]);
  });

  it("AC-126: keeps the pressed chips when the reload runs into the 20 s limit", async () => {
    const mounted = await failedStartThenReload(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(20_000);
    await settle(mounted.card);
    await reloadAgain(mounted);
    expect(pressed(mounted.root).sort()).toEqual(["Esszimmer", "Flur", "Küche"]);
  });
});

describe("start lock by robot state (AC-124)", () => {
  const LOCKED: [string, string, string][] = [
    ["cleaning", "Läuft bereits", "Already running"],
    ["paused", "Läuft bereits", "Already running"],
    ["returning", "Läuft bereits", "Already running"],
    ["error", "Roboter meldet einen Fehler", "Robot reports an error"],
    ["unavailable", "Roboter nicht erreichbar", "Robot unreachable"],
    ["unknown", "Roboter nicht erreichbar", "Robot unreachable"],
  ];

  async function selectedWhileDocked(options: Parameters<typeof hassForRooms>[0] = {}) {
    const hass = hassForRooms(options);
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Flur");
    await click(mounted.card, radio(mounted.root, 2));
    return { hass, ...mounted };
  }

  async function inState(state: string, options: Parameters<typeof hassForRooms>[0] = {}) {
    const mounted = await selectedWhileDocked(options);
    await mounted.update(withVacuumState(mounted.hass, state));
    await flush(mounted.card);
    return mounted;
  }

  it.each(LOCKED)("AC-124: marks the start button aria-disabled in %s", async (state) => {
    const { root } = await inState(state);
    expect(ariaDisabled(startButton(root))).toBe("true");
  });

  it.each(LOCKED)("AC-124: keeps the start button focusable in %s", async (state) => {
    const { root } = await inState(state);
    expect(startButton(root)?.hasAttribute("disabled")).toBe(false);
  });

  it.each(LOCKED)("AC-124: sends no call when starting in %s", async (state) => {
    const { hass, root, card } = await inState(state);
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(0);
  });

  it.each(LOCKED)(
    "AC-124: keeps selection, order and repeats when starting in %s",
    async (state) => {
      const { root, card } = await inState(state);
      await click(card, startButton(root));
      expect([orderNames(root), checkedRepeat(root)]).toEqual([["Küche", "Flur"], ["2"]]);
    },
  );

  it.each(LOCKED)("AC-124: names the German reason in %s", async (state, de) => {
    const { root } = await inState(state);
    expect(hintText(root)).toContain(de);
  });

  it.each(LOCKED)("AC-124: names the English reason in %s", async (state, _de, en) => {
    const { root } = await inState(state, { language: "en" });
    expect(hintText(root)).toContain(en);
  });

  it("AC-124: links the hint to the start button with aria-describedby", async () => {
    const { root } = await inState("cleaning");
    expect(startButton(root)?.getAttribute("aria-describedby")).toBeTruthy();
  });

  it.each(["docked", "idle"])("AC-124: lets the user start in %s", async (state) => {
    const { hass, root, card } = await inState(state);
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(1);
  });

  it.each(["docked", "idle"])("AC-124: shows no hint in %s", async (state) => {
    const { root } = await inState(state);
    expect(hintText(root)).toBe("");
  });

  it("AC-124: frees the start button without user action when the robot returns to docked", async () => {
    const { hass, root, card, update } = await inState("cleaning");
    await update(withVacuumState(hass, "docked"));
    await flush(card);
    expect([ariaDisabled(startButton(root)), hintText(root)]).toEqual(["false", ""]);
  });

  it("AC-124: removes the hint when the robot returns to idle", async () => {
    const { hass, root, card, update } = await inState("error");
    await update(withVacuumState(hass, "idle"));
    await flush(card);
    expect(roomsText(root)).not.toMatch(/Roboter meldet einen Fehler/);
  });

  it("AC-124: locks the start without a selection in cleaning without a hint of its own", async () => {
    const hass = hassForRooms({ vacuum_state: "cleaning" });
    const { root } = await mountCard(hass);
    expect(ariaDisabled(startButton(root))).toBe("true");
  });
});

describe("lock while the start call is pending (AC-125)", () => {
  async function pendingStart() {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Flur");
    await click(mounted.card, startButton(mounted.root));
    return { hass, pending, ...mounted };
  }

  it("AC-125: marks every chip aria-disabled while the call is pending", async () => {
    const { root } = await pendingStart();
    expect(chipEls(root).map((c) => ariaDisabled(c))).toEqual(chipEls(root).map(() => "true"));
  });

  it("AC-125: marks every move button aria-disabled while the call is pending", async () => {
    const { root } = await pendingStart();
    expect(allMoveButtons(root).map((b) => ariaDisabled(b))).toEqual([
      "true",
      "true",
      "true",
      "true",
    ]);
  });

  it("AC-125: marks every repeat radio aria-disabled while the call is pending", async () => {
    const { root, card } = await pendingStart();
    await openSettings(card);
    expect(radios(root).map((r) => ariaDisabled(r))).toEqual(["true", "true", "true"]);
  });

  it("AC-125: ignores chip taps while the call is pending", async () => {
    const { root, card } = await pendingStart();
    await click(card, chip(root, "Flur"));
    await click(card, chip(root, "Esszimmer"));
    expect(orderNames(root)).toEqual(["Küche", "Flur"]);
  });

  it("AC-125: ignores move buttons while the call is pending", async () => {
    const { root, card } = await pendingStart();
    await click(card, moveButton(root, "Flur", EARLIER));
    expect(orderNames(root)).toEqual(["Küche", "Flur"]);
  });

  it("AC-125: ignores repeat changes while the call is pending", async () => {
    const { root, card } = await pendingStart();
    await click(card, radio(root, 3));
    expect(checkedRepeat(root)).toEqual(["1"]);
  });

  it("AC-125: ignores repeat keys while the call is pending", async () => {
    const { root, card } = await pendingStart();
    await openSettings(card);
    radio(root, 1)?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await flush(card);
    expect(checkedRepeat(root)).toEqual(["1"]);
  });

  it("AC-125: sends no second call when the start is triggered again", async () => {
    const { hass, root, card } = await pendingStart();
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(1);
  });

  it("AC-125: shows the busy state on the start button", async () => {
    const { root } = await pendingStart();
    expect(startButton(root)?.getAttribute("aria-busy")).toBe("true");
  });

  it("AC-125: sends the selection as it was when the start was triggered", async () => {
    const { hass, root, card } = await pendingStart();
    await click(card, chip(root, "Esszimmer"));
    const data = sendCommandCalls(hass)[0]?.[2] as { params: { segments: number[] }[] };
    expect([data.params[0]?.segments, pressed(root).sort()]).toEqual([
      [22, 19],
      ["Flur", "Küche"],
    ]);
  });

  it("AC-125: makes chips operable again after the call failed", async () => {
    const { root, card, pending } = await pendingStart();
    pending.reject(new Error("invalid segment"));
    await flush(card);
    await click(card, chip(root, "Esszimmer"));
    expect(pressed(root).sort()).toEqual(["Esszimmer", "Flur", "Küche"]);
  });

  it("AC-125: makes the move buttons operable again after the call failed", async () => {
    const { root, card, pending } = await pendingStart();
    pending.reject(new Error("invalid segment"));
    await flush(card);
    await click(card, moveButton(root, "Flur", EARLIER));
    expect(orderNames(root)).toEqual(["Flur", "Küche"]);
  });

  it("AC-125: makes the repeats operable again after the call failed", async () => {
    const { root, card, pending } = await pendingStart();
    pending.reject(new Error("invalid segment"));
    await flush(card);
    await click(card, radio(root, 3));
    expect(checkedRepeat(root)).toEqual(["3"]);
  });

  it("AC-125: makes the chips operable again after the call succeeded", async () => {
    const { root, card, pending } = await pendingStart();
    pending.resolve({ context: {} });
    await flush(card);
    await click(card, chip(root, "Esszimmer"));
    expect(pressed(root)).toEqual(["Esszimmer"]);
  });

  it("AC-125: removes the busy state after the call returned", async () => {
    const { root, card, pending } = await pendingStart();
    pending.reject(new Error("invalid segment"));
    await flush(card);
    expect(startButton(root)?.getAttribute("aria-busy")).toBeNull();
  });
});

describe("stale results and entity change (AC-40, AC-41)", () => {
  const twoMaps = () =>
    Promise.resolve(
      keyedResponse([
        { flag: 0, name: "", rooms: { "16": "Esszimmer", "17": "Küche" } },
        { flag: 1, name: "", rooms: { "30": "Keller", "31": "Heizraum" } },
      ]),
    );

  it("AC-41: a late success of an old start does not clear the selection of the new map", async () => {
    const pending = deferred();
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: twoMaps,
      sendCommand: () => pending.promise,
    });
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    await select(card, root, "Keller");
    pending.resolve({ context: {} });
    await flush(card);
    expect(pressed(root)).toEqual(["Keller"]);
  });

  it("AC-41: a late failure of an old start shows no message on the new map", async () => {
    const pending = deferred();
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: twoMaps,
      sendCommand: () => pending.promise,
    });
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    pending.reject(new Error("invalid segment"));
    await flush(card);
    expect(roomsText(root)).not.toMatch(FAILURE_DE);
  });

  it("AC-40: discards the selection when the configured entity changes", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    await flush(card);
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await flush(card);
    expect(pressed(root)).toEqual([]);
  });

  it("AC-40: resets the repeats when the configured entity changes", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await click(card, radio(root, 3));
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    await flush(card);
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await flush(card);
    expect(checkedRepeat(root)).toEqual(["1"]);
  });

  it("AC-41: drops the pending lock when the configured entity changes", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    await flush(card);
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await flush(card);
    await click(card, chip(root, "Flur"));
    expect(pressed(root)).toEqual(["Flur"]);
  });
});

describe("failure message lifetime (AC-117, Vorgabe 7.5)", () => {
  async function failed() {
    let calls = 0;
    const second = deferred();
    const hass = hassForRooms({
      sendCommand: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error("invalid segment")) : second.promise;
      },
    });
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Esszimmer");
    await click(mounted.card, startButton(mounted.root));
    return { second, ...mounted };
  }

  it("AC-117: shows the message after the failed start (precondition)", async () => {
    const { root } = await failed();
    expect(roomsText(root)).toMatch(FAILURE_DE);
  });

  it("AC-117: removes the message when a chip changes the selection", async () => {
    const { root, card } = await failed();
    await click(card, chip(root, "Flur"));
    expect(roomsText(root)).not.toMatch(FAILURE_DE);
  });

  it("AC-117: removes the message when a room is moved", async () => {
    const { root, card } = await failed();
    await click(card, moveButton(root, "Esszimmer", EARLIER));
    expect(roomsText(root)).not.toMatch(FAILURE_DE);
  });

  it("AC-117: removes the message when the start is triggered again", async () => {
    const { root, card } = await failed();
    await click(card, startButton(root));
    expect(roomsText(root)).not.toMatch(FAILURE_DE);
  });

  it("AC-117: keeps the message when only the repeats change", async () => {
    const { root, card } = await failed();
    await click(card, radio(root, 3));
    expect(roomsText(root)).toMatch(FAILURE_DE);
  });
});

describe("repeat keyboard handling (AC-38, Vorgabe 7.3)", () => {
  async function focusedOn(n: number) {
    const mounted = await mountCard(hassForRooms());
    await click(mounted.card, radio(mounted.root, n));
    radio(mounted.root, n)?.focus();
    return mounted;
  }

  async function press(card: CardRef, from: HTMLElement | undefined, key: string) {
    from?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    await flush(card);
  }

  it.each([
    ["ArrowRight", 1, 2],
    ["ArrowDown", 1, 2],
    ["ArrowRight", 3, 1],
    ["ArrowLeft", 2, 1],
    ["ArrowUp", 2, 1],
    ["ArrowLeft", 1, 3],
    ["Home", 3, 1],
    ["End", 1, 3],
  ])("AC-38: %s on repeat %i checks repeat %i", async (key, from, to) => {
    const { root, card } = await focusedOn(from as number);
    await press(card, radio(root, from as number), key as string);
    expect(checkedRepeat(root)).toEqual([String(to)]);
  });

  it("AC-38: moves the focus together with the choice", async () => {
    const { root, card } = await focusedOn(1);
    await press(card, radio(root, 1), "ArrowRight");
    expect(activeElement(root)).toBe(radio(root, 2));
  });

  it("AC-38: lets only the checked repeat into the tab order", async () => {
    const { root, card } = await focusedOn(1);
    await press(card, radio(root, 1), "End");
    expect(radios(root).map((r) => r.getAttribute("tabindex"))).toEqual(["-1", "-1", "0"]);
  });

  it("AC-38: ignores unrelated keys", async () => {
    const { root, card } = await focusedOn(2);
    await press(card, radio(root, 2), "a");
    expect(checkedRepeat(root)).toEqual(["2"]);
  });
});

describe("position announcement (Vorgabe 7.2)", () => {
  const statusOnly = (root: ParentNode): string => {
    const region = queryAllDeep(root, '.room-order-group [role="status"]')[0];
    return region ? deepText(region) : "<missing>";
  };

  it("AC-37: announces the new position in German after a move", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, moveButton(root, "Küche", LATER));
    expect(statusOnly(root)).toBe("Küche ist jetzt Position 2 von 3");
  });

  it("AC-37: announces the new position in English after a move", async () => {
    const { root, card } = await mountCard(hassForRooms({ language: "en" }));
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, moveButton(root, "Esszimmer", EARLIER));
    expect(statusOnly(root)).toBe("Esszimmer is now position 2 of 3");
  });

  it("AC-37: announces nothing before the first move", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(statusOnly(root)).toBe("");
  });

  it("AC-37: clears the announcement when the selection changes", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, moveButton(root, "Küche", LATER));
    await click(card, chip(root, "Esszimmer"));
    expect(statusOnly(root)).toBe("");
  });

  it("AC-37: does not announce when a border button is activated without effect", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    await click(card, moveButton(root, "Küche", EARLIER));
    expect(statusOnly(root)).toBe("");
  });
});
