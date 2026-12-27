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
  groupName,
  mountCard,
  openSettings,
  queryAllDeep,
  settle,
  startButton,
} from "./test-dom";

/*
 * DOM contract assumed by these tests (increment 10; the ui-designer may refine the look, not the
 * contract). Existing: `.rooms`, `.room-chip` (button, aria-pressed, `.room-chip-name`).
 * - Chip: a selected chip has aria-pressed="true" (check mark and set behaviour: rooms-set-selection.test.ts).
 * - Repeats: an element with role="radiogroup" named /Wiederholungen|Repetitions/i holds three
 *   role="radio" elements with the texts "1", "2", "3" and aria-checked; "1" is checked by default.
 * - Start (v0.4.0): the one start button of `.controls` (`startButton` in test-dom.ts), enabled without
 *   selection (starts all rooms, AC-185); while the call waits it stays focusable: aria-disabled, no `disabled`.
 * - Success of the call: selection is reset and the repeats go back to the default 1.
 * - Failure: the message "Raumreinigung konnte nicht gestartet werden" (en "Room cleaning could not
 *   be started") appears inside `.controls` at the one start button (v0.4.0, AC-192) in a live region
 *   (role alert/status or aria-live); there are no more than one additional role="alert" and the
 *   selection stays. The "Neu laden"/"Reload" button is part of that message.
 * - After a reload of the rooms, selected ids that no longer exist are removed.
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

const repeatGroup = (root: ParentNode) =>
  queryAllDeep(root, '[role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(groupName(g)),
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

const reloadButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /neu laden|reload/i.test(deepText(b))) as
    | HTMLElement
    | undefined;
// v0.4.0 (AC-192): the start failure with "Neu laden" stands at the one start button in `.controls`.
const controlsText = (root: ParentNode): string =>
  deepText(queryAllDeep(root, ".controls")[0] ?? root);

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

describe("start button (AC-38, AC-182, AC-185)", () => {
  it("AC-185: keeps the start button enabled while no room is selected", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(isDisabled(startButton(root))).toBe(false);
  });

  it("AC-185: sends no app_segment_clean when the button is pressed without a selection", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await click(card, startButton(root));
    expect(sendCommandCalls(hass)).toHaveLength(0);
  });

  it("AC-186: keeps the start button enabled once a room is selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(isDisabled(startButton(root))).toBe(false);
  });

  it("AC-182: offers the start button in English", async () => {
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

  it("AC-189: keeps the start button aria-disabled after the reset until the robot changes its state", async () => {
    const { root } = await started();
    expect(startButton(root)?.getAttribute("aria-disabled")).toBe("true");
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
    expect(controlsText(root)).not.toMatch(/konnte nicht gestartet werden/);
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

  it("AC-117: keeps the chosen repeats when the call fails", async () => {
    const hass = hassForRooms({ sendCommand: () => Promise.reject(new Error("invalid")) });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await click(card, radio(root, 3));
    await click(card, startButton(root));
    expect(checkedRepeat(root)).toEqual(["3"]);
  });

  it("AC-117: shows the German failure message at the start button (AC-192)", async () => {
    const { root } = await failedStart();
    expect(controlsText(root)).toMatch(FAILURE_DE);
  });

  it("AC-117: shows the English failure message at the start button (AC-192)", async () => {
    const { root } = await failedStart({ language: "en" });
    expect(controlsText(root)).toMatch(/Room cleaning could not be started/i);
  });

  it("AC-117: puts the failure message into a live region so screen readers announce it", async () => {
    const { root } = await failedStart();
    const regions = queryAllDeep(
      root,
      '.controls [role="alert"], .controls [role="status"], .controls [aria-live]',
    );
    expect(regions.some((r) => FAILURE_DE.test(deepText(r)))).toBe(true);
  });

  it("AC-117: adds at most one alert container instead of one per failure", async () => {
    const { root, alertsBefore } = await failedStart();
    expect(byRole(root, "alert").length).toBeLessThanOrEqual(alertsBefore + 1);
  });

  it("AC-117: shows the failure message only once", async () => {
    const { root } = await failedStart();
    expect(controlsText(root).match(FAILURE_DE)).toHaveLength(1);
  });

  it("AC-117: does not stack a second alert when the start fails twice", async () => {
    const { root, card } = await failedStart();
    await click(card, startButton(root));
    expect(
      filledAlerts(root).filter((a) => FAILURE_DE.test(deepText(a))).length,
    ).toBeLessThanOrEqual(1);
  });

  it("AC-117: offers the reload at the start button, not in the room area (AC-192)", async () => {
    const { root } = await failedStart();
    const reload = reloadButton(root);
    expect([
      reload?.closest(".controls") instanceof Element,
      reload?.closest(".rooms") ?? null,
    ]).toEqual([true, null]);
  });

  it("AC-117: keeps all room chips after the failure", async () => {
    const { root } = await failedStart();
    expect(chipEls(root)).toHaveLength(SPIKE_NAMES.length);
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

  it("AC-40: keeps the whole selection when all rooms still exist after a reload", async () => {
    const { root } = await reloadedWith(SPIKE_ROOMS);
    expect(pressed(root).sort()).toEqual(["Esszimmer", "Flur", "Küche"]);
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
    expect(pressed(root)).toEqual([]);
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

  it("AC-184: shows 'Alle Räume reinigen' again after the map changed and the selection was discarded", async () => {
    const hass = base();
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche");
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    expect(startButton(root)?.textContent?.trim()).toBe("Alle Räume reinigen");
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

describe("no selection count next to the heading (AC-223)", () => {
  const head = (root: ParentNode): string =>
    deepText(queryAllDeep(root, ".rooms .sechead")[0] ?? root).trim();
  const roomsText = (root: ParentNode): string => deepText(queryAllDeep(root, ".rooms")[0] ?? root);

  it.each([
    ["no room", []],
    ["one room", ["Küche"]],
    ["three rooms", ["Küche", "Flur", "Esszimmer"]],
  ])("AC-223: shows only the heading Räume with %s selected", async (_n, names) => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, ...names);
    expect(head(root)).toBe("Räume");
  });

  it("AC-223: shows no `.rooms-count` element with a selection", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(queryAllDeep(root, ".rooms-count")).toHaveLength(0);
  });

  it("AC-223: shows neither 'gewählt' nor 'Alle Räume' in the room area (German)", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(roomsText(root)).not.toMatch(/gewählt|Alle Räume/);
  });

  it("AC-223: shows no 'selected' count in the room area (English)", async () => {
    const { root, card } = await mountCard(hassForRooms({ language: "en" }));
    await select(card, root, "Küche", "Flur");
    expect(roomsText(root)).not.toMatch(/\d+ selected|All rooms/);
  });

  it("AC-223: keeps the number in the start button", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(deepText(startButton(root) ?? root)).toMatch(/\(2\)/);
  });

  it("AC-223: adds no live region for the selection", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    const live = queryAllDeep(root, ".rooms [aria-live]").map((e) => deepText(e).trim());
    expect(live.filter((t) => t !== "")).toEqual([]);
  });
});
