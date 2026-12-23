import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import { withSelectedMap } from "./map-select-fixtures";
import {
  getMapsCalls,
  hassForRooms,
  keyedResponse,
  SPIKE_MAPS,
  SPIKE_ROOMS,
  sendCommandCalls,
} from "./rooms-fixtures";
import {
  byRole,
  deepText,
  filledAlerts,
  mountCard,
  openSettings,
  queryAllDeep,
  settle,
} from "./test-dom";

/*
 * DOM contract assumed by these tests (increment 10; the ui-designer may refine the look, not the
 * contract). Existing: `.rooms`, `.room-chip` (button, aria-pressed, `.room-chip-name`).
 * - Chip: a selected chip has aria-pressed="true", shows its 1-based position in `.room-chip-badge`
 *   (empty/absent when not selected) and its accessible name (aria-label, else text) contains it.
 * - Order list: below the chips `.room-order` (ol) with one li per selected room in selection order;
 *   the li text contains the room name. Each li has two buttons whose aria-label contains the room
 *   name: de "<Raum> nach vorn" / "<Raum> nach hinten", en "Move <room> earlier" / "Move <room>
 *   later" (matched by /nach vorn|earlier/i and /nach hinten|later/i). The first entry's "earlier" and
 *   the last entry's "later" button are disabled or aria-disabled="true". The list is absent or has
 *   no li without a selection.
 * - Repeats: an element with role="radiogroup" named /Wiederholungen|Repetitions/i holds three
 *   role="radio" elements with the texts "1", "2", "3" and aria-checked; "1" is checked by default.
 * - Start: a button named /Räume reinigen|Clean rooms/i; disabled or aria-disabled="true" without
 *   selection and while the call is pending (then it stays focusable: aria-disabled, no `disabled`).
 * - Success of the call: selection is reset and the repeats go back to the default 1.
 * - Failure: the message "Raumreinigung konnte nicht gestartet werden" (en "Room cleaning could not
 *   be started") appears inside `.rooms` in a live region (role alert/status or aria-live); there are
 *   no more than one additional role="alert" and the selection stays. The "Neu laden"/"Reload" button
 *   is offered next to the chips.
 * - After a reload of the rooms, selected ids that no longer exist are removed (order of the rest kept).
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
const ID: Record<string, number> = Object.fromEntries(
  Object.entries(SPIKE_ROOMS).map(([id, name]) => [name, Number(id)]),
);

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const isDisabled = (el: Element | undefined): boolean =>
  el !== undefined && (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true");

const chipEls = (root: ParentNode) => queryAllDeep(root, ".rooms .room-chip");
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  chipEls(root).find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
const pressed = (root: ParentNode): string[] =>
  chipEls(root)
    .filter((c) => c.getAttribute("aria-pressed") === "true")
    .map((c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim());
const badge = (root: ParentNode, name: string): string =>
  (chip(root, name)?.querySelector(".room-chip-badge")?.textContent ?? "").trim();

const orderItems = (root: ParentNode): Element[] => queryAllDeep(root, ".room-order li");
const orderNames = (root: ParentNode): (string | undefined)[] =>
  orderItems(root).map((li) => SPIKE_NAMES.find((n) => (li.textContent ?? "").includes(n)));
const moveButton = (root: ParentNode, room: string, dir: RegExp): HTMLElement | undefined => {
  const li = orderItems(root).find((item) => (item.textContent ?? "").includes(room));
  return li && (byRole(li, "button").find((b) => dir.test(nameOf(b))) as HTMLElement | undefined);
};
const EARLIER = /nach vorn|earlier/i;
const LATER = /nach hinten|later/i;

const repeatGroup = (root: ParentNode) =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(nameOf(g)),
  );
const radio = (root: ParentNode, n: number): HTMLElement | undefined =>
  repeatGroup(root) &&
  (queryAllDeep(repeatGroup(root) as Element, '[role="radio"]').find(
    (r) => (r.textContent ?? "").trim() === String(n),
  ) as HTMLElement | undefined);
const checkedRepeat = (root: ParentNode): string[] =>
  queryAllDeep(repeatGroup(root) ?? root, '[role="radio"][aria-checked="true"]').map((r) =>
    (r.textContent ?? "").trim(),
  );

const startButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;
const reloadButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /neu laden|reload/i.test(deepText(b))) as
    | HTMLElement
    | undefined;
const roomsText = (root: ParentNode): string => deepText(queryAllDeep(root, ".rooms")[0] ?? root);

/** The first params object of the last vacuum.send_command call; empty values when none was sent. */
function lastParams(hass: ReturnType<typeof hassForRooms>): { segments: number[]; repeat: number } {
  const data = sendCommandCalls(hass).at(-1)?.[2] as
    | { params?: { segments: number[]; repeat: number }[] }
    | undefined;
  return data?.params?.[0] ?? { segments: [], repeat: 0 };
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

describe("selecting rooms (AC-36)", () => {
  it("AC-36: shows every room chip as not pressed before anything is chosen", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(pressed(root)).toEqual([]);
  });

  it("AC-36: marks a tapped chip as pressed", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(pressed(root)).toEqual(["Küche"]);
  });

  it("AC-36: deselects a chip when it is tapped again", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Küche");
    expect(pressed(root)).toEqual([]);
  });

  it("AC-36: marks only the tapped rooms as pressed", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Flur", "Esszimmer");
    expect(pressed(root).sort()).toEqual(["Esszimmer", "Flur"]);
  });

  it("AC-36: shows the selection position as a number on each selected chip", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    expect([badge(root, "Küche"), badge(root, "Flur"), badge(root, "Esszimmer")]).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  it("AC-36: shows no number on a chip that is not selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(badge(root, "Flur")).toBe("");
  });

  it("AC-36: renumbers the remaining chips when a room is deselected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer", "Flur");
    expect([badge(root, "Küche"), badge(root, "Esszimmer")]).toEqual(["1", "2"]);
  });

  it("AC-36: exposes the position to screen readers in the accessible name of the chip", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    const element = chip(root, "Flur");
    expect([
      nameOf(element as Element).includes("Flur"),
      /2/.test(nameOf(element as Element)),
    ]).toEqual([true, true]);
  });

  it("AC-36: keeps the chips operable as buttons for keyboard users", async () => {
    const { root } = await mountCard(hassForRooms());
    const first = chip(root, "Esszimmer");
    expect([first?.tagName, first?.getAttribute("type"), first?.hasAttribute("disabled")]).toEqual([
      "BUTTON",
      "button",
      false,
    ]);
  });

  it("AC-33: tapping the map image does not change an existing room selection", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    const img = queryAllDeep(root, ".map img")[0] as HTMLElement | undefined;
    img?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }));
    await flush(card);
    expect(pressed(root)).toEqual(["Küche"]);
  });
});

describe("changing the order (AC-37)", () => {
  it("AC-37: lists the selected rooms in selection order", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    expect(orderNames(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-37: shows no order entries without a selection", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(orderItems(root)).toHaveLength(0);
  });

  it("AC-37: moves a room earlier with its move-earlier button", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, moveButton(root, "Esszimmer", EARLIER));
    expect(orderNames(root)).toEqual(["Küche", "Esszimmer", "Flur"]);
  });

  it("AC-37: moves a room later with its move-later button", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, moveButton(root, "Küche", LATER));
    expect(orderNames(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-37: shows the new order in the numbers of the chips", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    await click(card, moveButton(root, "Flur", EARLIER));
    expect([badge(root, "Flur"), badge(root, "Küche")]).toEqual(["1", "2"]);
  });

  it("AC-37: disables move-earlier for the first entry", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(isDisabled(moveButton(root, "Küche", EARLIER))).toBe(true);
  });

  it("AC-37: disables move-later for the last entry", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(isDisabled(moveButton(root, "Flur", LATER))).toBe(true);
  });

  it("AC-37: keeps the order when the disabled move-earlier button of the first entry is activated", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    await click(card, moveButton(root, "Küche", EARLIER));
    expect(orderNames(root)).toEqual(["Küche", "Flur"]);
  });

  it("AC-37: names each move button after its room for screen readers", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    const names = [moveButton(root, "Flur", EARLIER), moveButton(root, "Flur", LATER)].map((b) =>
      nameOf(b as Element),
    );
    expect(names.map((n) => n.includes("Flur"))).toEqual([true, true]);
  });

  it("AC-37: offers the move buttons as native buttons reachable by keyboard", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    const button = moveButton(root, "Flur", EARLIER);
    expect([button?.tagName, button?.getAttribute("tabindex")]).toEqual(["BUTTON", null]);
  });

  it("AC-37: names the move buttons in English", async () => {
    const { root, card } = await mountCard(hassForRooms({ language: "en" }));
    await select(card, root, "Küche", "Flur");
    expect([
      moveButton(root, "Flur", /earlier/i),
      moveButton(root, "Flur", /later/i),
    ]).not.toContain(undefined);
  });

  it("AC-37: sends the segments ascending when cleaning starts, even after the order was changed", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, moveButton(root, "Esszimmer", EARLIER));
    await click(card, startButton(root));
    expect(lastParams(hass).segments).toEqual([ID.Esszimmer, ID.Flur, ID.Küche]);
  });
});

describe("repeats (AC-38)", () => {
  it("AC-38: offers repeats 1, 2 and 3 as a labelled radio group", async () => {
    const { root } = await mountCard(hassForRooms());
    expect([1, 2, 3].map((n) => radio(root, n) !== undefined)).toEqual([true, true, true]);
  });

  it("AC-38: checks repeat 1 by default", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(checkedRepeat(root)).toEqual(["1"]);
  });

  it("AC-38: checks only the repeat count the user picks", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await click(card, radio(root, 3));
    expect(checkedRepeat(root)).toEqual(["3"]);
  });

  it("AC-38: names the repeat group in English", async () => {
    const { root } = await mountCard(hassForRooms({ language: "en" }));
    expect(repeatGroup(root)).toBeDefined();
  });
});

describe("start button (AC-38, AC-39)", () => {
  it("AC-39: disables Räume reinigen while no room is selected", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(isDisabled(startButton(root))).toBe(true);
  });

  it("AC-39: does not call the vacuum when the disabled button is activated", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(0);
  });

  it("AC-39: enables Räume reinigen once a room is selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(isDisabled(startButton(root))).toBe(false);
  });

  it("AC-39: disables Räume reinigen again when the last room is deselected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Küche");
    expect(isDisabled(startButton(root))).toBe(true);
  });

  it("AC-39: names the start button in English", async () => {
    const { root } = await mountCard(hassForRooms({ language: "en" }));
    expect(startButton(root)).toBeDefined();
  });

  it("AC-38: calls vacuum.send_command exactly once for one press", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(1);
  });

  it("AC-38: sends app_segment_clean for the vacuum entity", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    const [call] = sendCommandCalls(hass);
    const data = call?.[2] as { entity_id: string; command: string };
    expect([data.entity_id, data.command]).toEqual(["vacuum.robert", "app_segment_clean"]);
  });

  it("AC-38: sends the segment ids as numbers in ascending order with repeat 1 by default", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Esszimmer", "Flur");
    await click(card, startButton(root));
    expect(lastParams(hass)).toEqual({
      segments: [ID.Esszimmer, ID.Flur, ID.Küche],
      repeat: 1,
    });
  });

  it.each([2, 3])("AC-38: sends repeat %i when the user picked it", async (n) => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Flur");
    await click(card, radio(root, n));
    await click(card, startButton(root));
    expect(lastParams(hass).repeat).toBe(n);
  });

  it("AC-38: sends only one call for several quick presses while the call is pending", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    const start = startButton(root);
    start?.click();
    start?.click();
    await flush(card);
    start?.click();
    await flush(card);
    expect(sendCommandCalls(hass)).toHaveLength(1);
  });

  it("AC-38: keeps the start button focusable but aria-disabled while the call is pending", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    const start = startButton(root);
    expect([start?.getAttribute("aria-disabled"), start?.hasAttribute("disabled")]).toEqual([
      "true",
      false,
    ]);
  });
});

describe("after a successful start (AC-41)", () => {
  async function started() {
    const hass = hassForRooms();
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Flur");
    await click(mounted.card, radio(mounted.root, 2));
    await click(mounted.card, startButton(mounted.root));
    return { hass, ...mounted };
  }

  it("AC-41: resets the selection when the call returns without error", async () => {
    const { root } = await started();
    expect(pressed(root)).toEqual([]);
  });

  it("AC-41: removes the order entries after the reset", async () => {
    const { root } = await started();
    expect(orderItems(root)).toHaveLength(0);
  });

  it("AC-41: disables the start button again after the reset", async () => {
    const { root } = await started();
    expect(isDisabled(startButton(root))).toBe(true);
  });

  it("AC-41: sets the repeats back to the default 1 after the reset", async () => {
    const { root } = await started();
    expect(checkedRepeat(root)).toEqual(["1"]);
  });

  it("AC-41: keeps the selection while the call is still pending", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, startButton(root));
    expect(pressed(root)).toEqual(["Küche"]);
  });

  it("AC-41: shows no failure message after a successful start", async () => {
    const { root } = await started();
    expect(roomsText(root)).not.toMatch(/konnte nicht gestartet werden/);
  });
});

describe("failed start (AC-41, AC-117)", () => {
  const FAILURE_DE = /Raumreinigung konnte nicht gestartet werden/;

  async function failedStart(options: Parameters<typeof hassForRooms>[0] = {}) {
    const hass = hassForRooms({
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      ...options,
    });
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Esszimmer");
    const alertsBefore = byRole(mounted.root, "alert").length;
    await click(mounted.card, startButton(mounted.root));
    return { hass, alertsBefore, ...mounted };
  }

  it("AC-117: keeps the selection when the call fails", async () => {
    const { root } = await failedStart();
    expect(pressed(root).sort()).toEqual(["Esszimmer", "Küche"]);
  });

  it("AC-117: keeps the selection order when the call fails", async () => {
    const { root } = await failedStart();
    expect(orderNames(root)).toEqual(["Küche", "Esszimmer"]);
  });

  it("AC-117: keeps the chosen repeats when the call fails", async () => {
    const hass = hassForRooms({ sendCommand: () => Promise.reject(new Error("invalid")) });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, radio(root, 3));
    await click(card, startButton(root));
    expect(checkedRepeat(root)).toEqual(["3"]);
  });

  it("AC-117: shows the German failure message in the room area", async () => {
    const { root } = await failedStart();
    expect(roomsText(root)).toMatch(FAILURE_DE);
  });

  it("AC-117: shows the English failure message in the room area", async () => {
    const { root } = await failedStart({ language: "en" });
    expect(roomsText(root)).toMatch(/Room cleaning could not be started/i);
  });

  it("AC-117: puts the failure message into a live region so screen readers announce it", async () => {
    const { root } = await failedStart();
    const regions = queryAllDeep(
      root,
      '.rooms [role="alert"], .rooms [role="status"], .rooms [aria-live]',
    );
    expect(regions.some((r) => FAILURE_DE.test(deepText(r)))).toBe(true);
  });

  it("AC-117: adds at most one alert container instead of one per failure", async () => {
    const { root, alertsBefore } = await failedStart();
    expect(byRole(root, "alert").length).toBeLessThanOrEqual(alertsBefore + 1);
  });

  it("AC-117: shows the failure message only once", async () => {
    const { root } = await failedStart();
    expect(roomsText(root).match(FAILURE_DE)).toHaveLength(1);
  });

  it("AC-117: does not stack a second alert when the start fails twice", async () => {
    const { root, card } = await failedStart();
    await click(card, startButton(root));
    expect(
      filledAlerts(root).filter((a) => FAILURE_DE.test(deepText(a))).length,
    ).toBeLessThanOrEqual(1);
  });

  it("AC-117: offers a reload of the rooms next to the chips after the failure", async () => {
    const { root } = await failedStart();
    expect([reloadButton(root) !== undefined, chipEls(root).length]).toEqual([
      true,
      SPIKE_NAMES.length,
    ]);
  });

  it("AC-117: reloading the rooms asks get_maps again", async () => {
    const { hass, root, card } = await failedStart();
    await click(card, reloadButton(root));
    expect(getMapsCalls(hass)).toHaveLength(2);
  });

  it("AC-41: lets the user start again after a failure", async () => {
    const { hass, root, card } = await failedStart();
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(2);
  });
});

describe("selection after reloading the rooms (AC-40)", () => {
  async function reloadedWith(rooms: Record<string, string>) {
    let attempt = 0;
    const hass = hassForRooms({
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      getMaps: () =>
        Promise.resolve(
          keyedResponse(++attempt === 1 ? SPIKE_MAPS : [{ flag: 0, name: "", rooms }]),
        ),
    });
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Esszimmer", "Flur");
    await click(mounted.card, startButton(mounted.root));
    await click(mounted.card, reloadButton(mounted.root));
    return mounted;
  }

  it("AC-40: removes selected rooms that no longer exist after a reload", async () => {
    const { root } = await reloadedWith({ "16": "Esszimmer", "19": "Flur" });
    expect(pressed(root).sort()).toEqual(["Esszimmer", "Flur"]);
  });

  it("AC-40: keeps the order of the remaining rooms after a reload", async () => {
    const { root } = await reloadedWith({ "16": "Esszimmer", "19": "Flur" });
    expect(orderNames(root)).toEqual(["Esszimmer", "Flur"]);
  });

  it("AC-40: keeps the whole selection when all rooms still exist after a reload", async () => {
    const { root } = await reloadedWith(SPIKE_ROOMS);
    expect(orderNames(root)).toEqual(["Küche", "Esszimmer", "Flur"]);
  });

  it("AC-40: starts with the remaining segment ids only after a reload", async () => {
    const { root, card } = await reloadedWith({ "16": "Esszimmer", "19": "Flur" });
    const hass = card.hass as ReturnType<typeof hassForRooms>;
    await click(card, startButton(root));
    expect(lastParams(hass).segments).toEqual([ID.Esszimmer, ID.Flur]);
  });
});

describe("map change (AC-40)", () => {
  const twoMaps = () =>
    Promise.resolve(
      keyedResponse([
        { flag: 0, name: "", rooms: { "16": "Esszimmer", "17": "Küche" } },
        { flag: 1, name: "", rooms: { "30": "Keller", "31": "Heizraum" } },
      ]),
    );
  const base = () =>
    hassForRooms({ selected: "Map 0", options: ["Map 0", "Map 1"], getMaps: twoMaps });

  it("AC-40: discards the selection when the map changes to a different valid map", async () => {
    const hass = base();
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    expect(orderItems(root)).toHaveLength(0);
  });

  it("AC-40: does not bring the old selection back when returning to the first map", async () => {
    const hass = base();
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    await update(withSelectedMap(hass, "Map 0"));
    await flush(card);
    expect(pressed(root)).toEqual([]);
  });

  it("AC-40: disables the start button after the map changed", async () => {
    const hass = base();
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    expect(isDisabled(startButton(root))).toBe(true);
  });

  it.each(["unavailable", "unknown"])(
    "AC-40: keeps the selection when the map select becomes %s",
    async (state) => {
      const hass = base();
      const { root, card, update } = await mountCard(hass);
      await select(card, root, "Küche");
      await update(withSelectedMap(hass, state));
      await flush(card);
      expect(pressed(root)).toEqual(["Küche"]);
    },
  );

  it("AC-40: keeps the selection when the select returns to the same map after unavailable", async () => {
    const hass = base();
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await update(withSelectedMap(hass, "unavailable"));
    await flush(card);
    await update(withSelectedMap(hass, "Map 0"));
    await flush(card);
    expect(pressed(root)).toEqual(["Küche"]);
  });
});
