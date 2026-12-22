import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import "./index";
import { withSelectedMap } from "./map-select-fixtures";
import {
  getMapsCalls,
  hassForRooms,
  keyedResponse,
  SPIKE_MAPS,
  SPIKE_ROOMS,
} from "./rooms-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * DOM contract assumed by these tests (no mock-up for the room area exists yet; the ui-designer may
 * refine the look, not the contract): a region `.rooms` below the map; room chips are `.room-chip`
 * elements (text = room name); the empty/error state is `.rooms-empty` with an explanation that
 * mentions the "Roborock-App" and a button named "neu laden" ("reload" in English); while loading,
 * `.rooms` carries aria-busy="true". The area is not rendered at all without SEND_COMMAND.
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const chips = (root: ParentNode): string[] =>
  queryAllDeep(root, ".rooms .room-chip").map((c) => (c.textContent ?? "").trim());
const roomsRegion = (root: ParentNode) => queryAllDeep(root, ".rooms")[0];
const emptyState = (root: ParentNode) => queryAllDeep(root, ".rooms-empty")[0];
const reloadButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /neu laden|reload/i.test(deepText(b))) as
    | HTMLElement
    | undefined;

const SPIKE_NAMES = Object.values(SPIKE_ROOMS);

describe("room chips (AC-33)", () => {
  it("AC-33: shows one chip per named room, in segment order", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(chips(root)).toEqual(SPIKE_NAMES);
  });

  it("AC-33: loads the rooms with a single get_maps call for the vacuum", async () => {
    const hass = hassForRooms();
    await mountCard(hass);
    const [call] = getMapsCalls(hass);
    expect([getMapsCalls(hass).length, JSON.stringify(call?.[3]), call?.[5]]).toEqual([
      1,
      '{"entity_id":"vacuum.robert"}',
      true,
    ]);
  });

  it("AC-33: does not reload on unrelated state changes", async () => {
    const hass = hassForRooms();
    const { update, card } = await mountCard(hass);
    await update({ ...hass });
    await flush(card);
    expect(getMapsCalls(hass)).toHaveLength(1);
  });

  it("AC-33: tapping the map image does not select a room when nothing was selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    const img = queryAllDeep(root, ".map img")[0] as HTMLElement | undefined;
    img?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }));
    await flush(card);
    const selected = queryAllDeep(
      root,
      '.room-chip[aria-pressed="true"], .room-chip[aria-checked="true"], .room-chip.selected',
    );
    expect(selected).toHaveLength(0);
  });

  it("AC-33: marks the area busy while get_maps is pending", async () => {
    let finish: (v: unknown) => void = () => {};
    const hass = hassForRooms({
      getMaps: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    const { root } = await mountCard(hass);
    const busy = roomsRegion(root)?.getAttribute("aria-busy");
    finish(keyedResponse(SPIKE_MAPS));
    expect(busy).toBe("true");
  });
});

describe("empty and error state (AC-34)", () => {
  it("AC-34: explains the empty state and points to the Roborock app when no room is named", async () => {
    const hass = hassForRooms({
      getMaps: () => Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: {} }])),
    });
    const { root } = await mountCard(hass);
    expect(deepText(emptyState(root) ?? root)).toMatch(/Roborock-App/);
  });

  it("AC-34: shows no chips in the empty state", async () => {
    const hass = hassForRooms({
      getMaps: () => Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: {} }])),
    });
    const { root } = await mountCard(hass);
    expect(chips(root)).toEqual([]);
  });

  it("AC-34: offers a reload button in the empty state", async () => {
    const hass = hassForRooms({
      getMaps: () => Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: {} }])),
    });
    const { root } = await mountCard(hass);
    expect(reloadButton(root)).toBeDefined();
  });

  it("AC-34: shows the empty state with reload when get_maps fails", async () => {
    const hass = hassForRooms({ getMaps: () => Promise.reject(new Error("offline")) });
    const { root } = await mountCard(hass);
    expect([emptyState(root) !== undefined, reloadButton(root) !== undefined]).toEqual([
      true,
      true,
    ]);
  });

  it("AC-34: the reload button asks get_maps again and shows the rooms on success", async () => {
    let attempt = 0;
    const hass = hassForRooms({
      getMaps: () =>
        ++attempt === 1
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(keyedResponse(SPIKE_MAPS)),
    });
    const { root, card } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    expect([getMapsCalls(hass).length, chips(root)]).toEqual([2, SPIKE_NAMES]);
  });

  it("AC-34: removes the empty state after a successful reload", async () => {
    let attempt = 0;
    const hass = hassForRooms({
      getMaps: () =>
        ++attempt === 1
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(keyedResponse(SPIKE_MAPS)),
    });
    const { root, card } = await mountCard(hass);
    reloadButton(root)?.click();
    await flush(card);
    expect(emptyState(root)).toBeUndefined();
  });

  it("AC-34: reloading twice quickly sends only one request while one is pending", async () => {
    let attempt = 0;
    const hass = hassForRooms({
      getMaps: () =>
        ++attempt === 1 ? Promise.reject(new Error("offline")) : new Promise(() => {}),
    });
    const { root, card } = await mountCard(hass);
    const button = reloadButton(root);
    button?.click();
    button?.click();
    await flush(card);
    expect(getMapsCalls(hass)).toHaveLength(2);
  });

  it("AC-34: shows the empty state when the select names a map that get_maps does not know", async () => {
    const hass = hassForRooms({
      selected: "Map 5",
      options: ["Map 5", "Map 6"],
      getMaps: () =>
        Promise.resolve(
          keyedResponse([
            { flag: 0, name: "", rooms: { "1": "A" } },
            { flag: 1, name: "", rooms: { "2": "B" } },
          ]),
        ),
    });
    const { root } = await mountCard(hass);
    expect(emptyState(root)).toBeDefined();
  });

  it("AC-34: localizes the empty state to English", async () => {
    const hass = hassForRooms({
      language: "en",
      getMaps: () => Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms: {} }])),
    });
    const { root } = await mountCard(hass);
    expect(deepText(emptyState(root) ?? root)).toMatch(/Roborock app/i);
  });
});

describe("SEND_COMMAND flag (AC-35)", () => {
  it("AC-35: hides the room area when supported_features lacks SEND_COMMAND", async () => {
    const { root } = await mountCard(hassForRooms({ supported_features: 30524 & ~256 }));
    expect(roomsRegion(root)).toBeUndefined();
  });

  it("AC-35: does not call get_maps when SEND_COMMAND is missing", async () => {
    const hass = hassForRooms({ supported_features: 30524 & ~256 });
    await mountCard(hass);
    expect(getMapsCalls(hass)).toHaveLength(0);
  });

  it("AC-35: hides the room area when supported_features is missing", async () => {
    const { root } = await mountCard(hassForRooms({ supported_features: undefined }));
    expect(roomsRegion(root)).toBeUndefined();
  });

  it("AC-35: shows the room area for the real robot's 30524", async () => {
    const { root } = await mountCard(hassForRooms({ supported_features: 30524 }));
    expect(roomsRegion(root)).toBeDefined();
  });
});

describe("map assignment (F-1)", () => {
  const twoMaps = () =>
    Promise.resolve(
      keyedResponse([
        { flag: 0, name: "", rooms: { "16": "Esszimmer", "17": "Küche" } },
        { flag: 1, name: "", rooms: { "30": "Keller", "31": "Heizraum" } },
      ]),
    );

  it("F-1: shows the rooms of the map whose 'Map <flag>' equals the select state", async () => {
    const hass = hassForRooms({
      selected: "Map 1",
      options: ["Map 0", "Map 1"],
      getMaps: twoMaps,
    });
    const { root } = await mountCard(hass);
    expect(chips(root)).toEqual(["Keller", "Heizraum"]);
  });

  it("F-1: uses the only map when the select state is not 'Map <flag>'", async () => {
    const hass = hassForRooms({ selected: "Erdgeschoss", options: ["Erdgeschoss"] });
    const { root } = await mountCard(hass);
    expect(chips(root)).toEqual(SPIKE_NAMES);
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

  async function setup(): Promise<{ hass: ControlsHass; root: ParentNode; card: CardRef }> {
    const hass = hassForRooms({
      selected: "Map 0",
      options: ["Map 0", "Map 1"],
      getMaps: twoMaps,
    });
    const { root, card, update } = await mountCard(hass);
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    return { hass, root, card };
  }

  it("AC-40: reloads the room list when the selected map changes", async () => {
    const { hass } = await setup();
    expect(getMapsCalls(hass)).toHaveLength(2);
  });

  it("AC-40: shows the rooms of the new map", async () => {
    const { root } = await setup();
    expect(chips(root)).toEqual(["Keller", "Heizraum"]);
  });

  it("AC-40: no longer shows the rooms of the previous map", async () => {
    const { root } = await setup();
    expect(chips(root)).not.toContain("Esszimmer");
  });
});
