import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./controls-fixtures";
import "./index";
import { withSelectedMap } from "./map-select-fixtures";
import { hassForRooms, keyedResponse, SPIKE_ROOMS, sendCommandCalls } from "./rooms-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * DOM contract for drag & drop of the order list (increment 10d, AC-134 to AC-139, ADR 0006 "Drag &
 * Drop der Reihenfolge"). The ui-designer may refine the look, not these hooks:
 * - Rows: `li` elements of `.room-order` (as before). Per row exactly one handle `[data-drag-handle]`
 *   inside the li, only while at least two rooms are selected. The handle is NOT a button/link/input,
 *   has aria-hidden="true" and no tabindex. The move buttons (aria-label "<Raum> nach vorn" / "nach
 *   hinten") stay as before.
 * - Locked (start call pending, AC-125): every handle carries data-disabled="true"; otherwise the
 *   attribute is absent.
 * - Dragging (after >= 4 px of movement with the primary button): exactly one li carries
 *   data-dragging="true" and its style.transform is `translateY(<pointerY - pressY>px)`. Exactly one
 *   element `[data-drop-marker="<n>"]` exists (not an li, n = end index of the dragged room after a
 *   drop). Without a drag neither exists. The DOM order of the rows does not change while dragging.
 * - Geometry: rows are measured with getBoundingClientRect (stubbed here; list top 100, rows 50 px high);
 *   pointer positions are clientY. Pointer capture (setPointerCapture) is stubbed.
 * - Cancel: Escape (keydown, reaching document/window), `pointercancel`, `lostpointercapture`.
 */

const ROW_TOP = 100;
const ROW_HEIGHT = 50;
// Row centres with three entries: 125, 175, 225.

const NAMES = Object.values(SPIKE_ROOMS);
const ID: Record<string, number> = Object.fromEntries(
  Object.entries(SPIKE_ROOMS).map(([id, name]) => [name, Number(id)]),
);

let setPointerCapture: ReturnType<typeof vi.fn>;
/** How far the page is scrolled: moves the stubbed list and rows up in viewport coordinates. */
let scrollY = 0;

beforeEach(() => {
  scrollY = 0;
  vi.useFakeTimers();
  setPointerCapture = vi.fn();
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(
    setPointerCapture as unknown as (id: number) => void,
  );
  vi.spyOn(Element.prototype, "releasePointerCapture").mockImplementation(() => {});
  vi.spyOn(Element.prototype, "hasPointerCapture").mockImplementation(() => true);
  const original = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ): DOMRect {
    const list = this.closest(".room-order");
    const rect = (top: number, height: number): DOMRect =>
      ({
        top,
        height,
        bottom: top + height,
        left: 0,
        right: 300,
        width: 300,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    if (this.matches(".room-order")) {
      return rect(ROW_TOP - scrollY, this.querySelectorAll(":scope > li").length * ROW_HEIGHT);
    }
    if (list && this.matches(".room-order > li")) {
      const index = [...list.querySelectorAll(":scope > li")].indexOf(this);
      return rect(ROW_TOP - scrollY + index * ROW_HEIGHT, ROW_HEIGHT);
    }
    return original.call(this);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(20);
  await settle(card);
}

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
const badge = (root: ParentNode, name: string): string =>
  (chip(root, name)?.querySelector(".room-chip-badge")?.textContent ?? "").trim();
const rows = (root: ParentNode): Element[] => queryAllDeep(root, ".room-order li");
const rowOf = (root: ParentNode, name: string): Element | undefined =>
  rows(root).find((li) => (li.textContent ?? "").includes(name));
const order = (root: ParentNode): (string | undefined)[] =>
  rows(root).map((li) => NAMES.find((n) => (li.textContent ?? "").includes(n)));
const handles = (root: ParentNode): HTMLElement[] =>
  queryAllDeep(root, ".room-order li [data-drag-handle]") as HTMLElement[];
const handleOf = (root: ParentNode, name: string): HTMLElement => {
  const handle = rowOf(root, name)?.querySelector("[data-drag-handle]");
  if (!handle) throw new Error(`drag handle [data-drag-handle] missing for "${name}"`);
  return handle as HTMLElement;
};
const draggingRows = (root: ParentNode): Element[] => queryAllDeep(root, "[data-dragging]");
const markers = (root: ParentNode): string[] =>
  queryAllDeep(root, "[data-drop-marker]").map((m) => m.getAttribute("data-drop-marker") ?? "");
const status = (root: ParentNode): string => {
  const region = queryAllDeep(root, '.room-order-group [role="status"]')[0];
  return region ? deepText(region) : "<missing>";
};
const moveButton = (root: ParentNode, room: string, dir: RegExp): HTMLElement | undefined => {
  const li = rowOf(root, room);
  return li && (byRole(li, "button").find((b) => dir.test(nameOf(b))) as HTMLElement | undefined);
};
const EARLIER = /nach vorn|earlier/i;
const LATER = /nach hinten|later/i;
const startButton = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;
const roomsText = (root: ParentNode): string => deepText(queryAllDeep(root, ".rooms")[0] ?? root);

function activeElement(root: ParentNode): Element | null {
  let current = (root as ShadowRoot).activeElement;
  while (current?.shadowRoot?.activeElement) current = current.shadowRoot.activeElement;
  return current;
}

function lastParams(hass: ReturnType<typeof hassForRooms>): { segments: number[] } {
  const data = sendCommandCalls(hass).at(-1)?.[2] as
    | { params?: { segments: number[] }[] }
    | undefined;
  return data?.params?.[0] ?? { segments: [] };
}

interface PointerInit {
  pointerId?: number;
  pointerType?: string;
  isPrimary?: boolean;
  button?: number;
  /** Pressed buttons bitmask; by default 1 for pointerdown/pointermove (primary held), else 0. */
  buttons?: number;
}

function fire(target: EventTarget, type: string, clientY: number, init: PointerInit = {}): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
      button: type === "pointerdown" ? 0 : -1,
      buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
      clientX: 40,
      clientY,
      ...init,
    }),
  );
}

function pressEscape(target: Element): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  );
}

async function select(card: CardRef, root: ParentNode, ...names: string[]): Promise<void> {
  for (const name of names) {
    chip(root, name)?.click();
    await vi.advanceTimersByTimeAsync(0);
    await settle(card);
  }
}

async function click(card: CardRef, el: HTMLElement | undefined): Promise<void> {
  el?.click();
  await flush(card);
}

/** Centre of the row at `index` in a list of any length (before any drag). */
const centre = (index: number): number => ROW_TOP + index * ROW_HEIGHT + ROW_HEIGHT / 2;

/** Presses the handle of `name` at the row centre and moves through `ys` (flushing after each step). */
async function dragThrough(
  card: CardRef,
  root: ParentNode,
  name: string,
  ys: number[],
  init: PointerInit = {},
): Promise<HTMLElement> {
  const handle = handleOf(root, name);
  const index = rows(root).indexOf(rowOf(root, name) as Element);
  fire(handle, "pointerdown", centre(index), init);
  await flush(card);
  for (const y of ys) {
    fire(handle, "pointermove", y, init);
    await flush(card);
  }
  return handle;
}

async function drop(card: CardRef, handle: HTMLElement, y: number, init: PointerInit = {}) {
  fire(handle, "pointerup", y, init);
  await flush(card);
}

/** Three rooms in the order Küche, Flur, Esszimmer. */
async function three(options: Parameters<typeof hassForRooms>[0] = {}) {
  const hass = hassForRooms(options);
  const mounted = await mountCard(hass);
  await select(mounted.card, mounted.root, "Küche", "Flur", "Esszimmer");
  return { hass, ...mounted };
}

describe("drag handle (AC-134)", () => {
  it("AC-134: shows one handle per entry when two rooms are selected", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    expect(handles(root)).toHaveLength(2);
  });

  it("AC-134: shows one handle per entry when three rooms are selected", async () => {
    const { root } = await three();
    expect(handles(root)).toHaveLength(3);
  });

  it("AC-134: shows no handle when exactly one room is selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(handles(root)).toHaveLength(0);
  });

  it("AC-134: removes the handles again when only one room remains selected", async () => {
    const { root, card } = await three();
    await select(card, root, "Flur", "Esszimmer");
    expect(handles(root)).toHaveLength(0);
  });

  it("AC-134: hides the handle from screen readers", async () => {
    const { root } = await three();
    expect(handles(root).map((h) => h.getAttribute("aria-hidden"))).toEqual([
      "true",
      "true",
      "true",
    ]);
  });

  it("AC-134: does not make the handle reachable by Tab", async () => {
    const { root } = await three();
    const reachable = handles(root).filter(
      (h) =>
        h.hasAttribute("tabindex") ||
        ["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA"].includes(h.tagName),
    );
    expect([handles(root).length, reachable.length]).toEqual([3, 0]);
  });

  it("AC-134: keeps both move buttons on every entry", async () => {
    const { root } = await three();
    const counts = rows(root).map((li) => byRole(li, "button").length);
    expect(counts).toEqual([2, 2, 2]);
  });

  it("AC-134: keeps the move-later button working after handles appeared", async () => {
    const { root, card } = await three();
    await click(card, moveButton(root, "Küche", LATER));
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-134: keeps the move-earlier button working after handles appeared", async () => {
    const { root, card } = await three();
    await click(card, moveButton(root, "Esszimmer", EARLIER));
    expect(order(root)).toEqual(["Küche", "Esszimmer", "Flur"]);
  });

  it("AC-134: does not start a drag from the room name", async () => {
    const { root, card } = await three();
    const name = rowOf(root, "Küche")?.querySelector(".room-order-name") as HTMLElement;
    fire(name, "pointerdown", centre(0));
    fire(name, "pointermove", centre(0) + 60);
    await flush(card);
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-134: does not start a drag from a move button", async () => {
    const { root, card } = await three();
    const button = moveButton(root, "Küche", LATER) as HTMLElement;
    fire(button, "pointerdown", centre(0));
    fire(button, "pointermove", centre(0) + 60);
    await flush(card);
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-134: leaves the order unchanged after a swipe on the room name", async () => {
    const { root, card } = await three();
    const name = rowOf(root, "Küche")?.querySelector(".room-order-name") as HTMLElement;
    fire(name, "pointerdown", centre(0));
    fire(name, "pointermove", centre(0) + 100);
    fire(name, "pointerup", centre(0) + 100);
    await flush(card);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });
});

describe("starting a drag (AC-135)", () => {
  it("AC-135: lifts the entry once the pointer moved 4 px", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 4]);
    expect(draggingRows(root)).toEqual([rowOf(root, "Küche")]);
  });

  it("AC-135: does not lift the entry for a movement of 3 px", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 3]);
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-135: shows no insertion marker for a movement below the threshold", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 3]);
    expect(markers(root)).toEqual([]);
  });

  it("AC-135: a movement upwards by 4 px lifts the entry as well", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Flur", [centre(1) - 4]);
    expect(draggingRows(root)).toEqual([rowOf(root, "Flur")]);
  });

  it("AC-135: changes nothing when the handle is pressed and released without movement", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", []);
    await drop(card, handle, centre(0));
    expect([order(root), draggingRows(root).length, markers(root), status(root)]).toEqual([
      ["Küche", "Flur", "Esszimmer"],
      0,
      [],
      "",
    ]);
  });

  it("AC-135: does not start a drag with the secondary mouse button", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 40], { button: 2 });
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-135: captures the pointer when the drag begins", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 10]);
    expect(setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("AC-135: lets the lifted entry follow the pointer vertically", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 40]);
    expect((draggingRows(root)[0] as HTMLElement).style.transform).toMatch(
      /translateY\(\s*40px\s*\)/,
    );
  });

  it("AC-135: lets the lifted entry follow the pointer upwards with a negative offset", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Esszimmer", [centre(2) - 30]);
    expect((draggingRows(root)[0] as HTMLElement).style.transform).toMatch(
      /translateY\(\s*-30px\s*\)/,
    );
  });

  it("AC-135: shows exactly one insertion marker while dragging", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 40]);
    expect(markers(root)).toHaveLength(1);
  });

  it("AC-135: marks the position after the second row when the pointer is below its centre", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [200]);
    expect(markers(root)).toEqual(["1"]);
  });

  it("AC-135: marks the last position when the pointer is below the last entry", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [400]);
    expect(markers(root)).toEqual(["2"]);
  });

  it("AC-135: marks the first position when the pointer is above the first entry", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Esszimmer", [20]);
    expect(markers(root)).toEqual(["0"]);
  });

  it("AC-135: marks the position between the first and the second row for the last entry", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Esszimmer", [140]);
    expect(markers(root)).toEqual(["1"]);
  });

  it("AC-135: moves the marker when the pointer moves on", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [200, 110]);
    expect(markers(root)).toEqual(["0"]);
  });

  it("AC-135: keeps the DOM order of the rows while dragging", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [400]);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-135: keeps the position numbers on the chips while dragging", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [400]);
    expect([badge(root, "Küche"), badge(root, "Flur"), badge(root, "Esszimmer")]).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  it("AC-135: ignores a second pointer while a drag runs", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    const second = handleOf(root, "Esszimmer");
    const touch = { pointerId: 2, pointerType: "touch", isPrimary: false };
    fire(second, "pointerdown", centre(2), touch);
    fire(second, "pointermove", 20, touch);
    await flush(card);
    expect([draggingRows(root), markers(root)]).toEqual([[rowOf(root, "Küche")], ["1"]]);
    await drop(card, handle, 200);
  });

  it("AC-135: a release of a second pointer does not end the drag", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    const touch = { pointerId: 2, pointerType: "touch", isPrimary: false };
    fire(handleOf(root, "Esszimmer"), "pointerdown", centre(2), touch);
    fire(handleOf(root, "Esszimmer"), "pointerup", 20, touch);
    await flush(card);
    expect(draggingRows(root)).toHaveLength(1);
    await drop(card, handle, 200);
  });

  it("AC-135: applies the order of the first pointer after a second pointer was ignored", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    const touch = { pointerId: 2, pointerType: "touch", isPrimary: false };
    fire(handleOf(root, "Esszimmer"), "pointerdown", centre(2), touch);
    fire(handleOf(root, "Esszimmer"), "pointermove", 20, touch);
    await drop(card, handle, 200);
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-135: ignores another mouse button pressed during the drag", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    fire(handle, "pointerdown", 200, { button: 2 });
    await flush(card);
    expect([draggingRows(root).length, markers(root)]).toEqual([1, ["1"]]);
    await drop(card, handle, 200);
  });

  it("AC-135: ends the lifted state after the pointer is released", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    await drop(card, handle, 200);
    expect([draggingRows(root).length, markers(root)]).toEqual([0, []]);
  });
});

describe("dropping (AC-136)", () => {
  it("AC-136: moves the room to the last position", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });

  it("AC-136: moves the room to the middle position", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    await drop(card, handle, 200);
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-136: moves the last room to the front", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Esszimmer", [20]);
    await drop(card, handle, 20);
    expect(order(root)).toEqual(["Esszimmer", "Küche", "Flur"]);
  });

  it("AC-136: keeps the relative order of the other rooms with four rooms", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur", "Esszimmer", "Badezimmer");
    const handle = await dragThrough(card, root, "Esszimmer", [20]);
    await drop(card, handle, 20);
    expect(order(root)).toEqual(["Esszimmer", "Küche", "Flur", "Badezimmer"]);
  });

  it("AC-136: shows the new positions on the chips at the same time", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect([badge(root, "Flur"), badge(root, "Esszimmer"), badge(root, "Küche")]).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  it("AC-136: announces the new position in German like the buttons do", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(status(root)).toBe("Küche ist jetzt Position 3 von 3");
  });

  it("AC-136: announces the new position in English", async () => {
    const { root, card } = await three({ language: "en" });
    const handle = await dragThrough(card, root, "Esszimmer", [20]);
    await drop(card, handle, 20);
    expect(status(root)).toBe("Esszimmer is now position 1 of 3");
  });

  it("AC-136: leaves everything unchanged and silent when the target equals the start position", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Flur", [centre(1) + 10]);
    await drop(card, handle, centre(1) + 10);
    expect([order(root), status(root), draggingRows(root).length, markers(root)]).toEqual([
      ["Küche", "Flur", "Esszimmer"],
      "",
      0,
      [],
    ]);
  });

  it("AC-136: the next start sends the segments ascending, regardless of the dragged order", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur", "Esszimmer");
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    await click(card, startButton(root));
    expect(lastParams(hass).segments).toEqual([ID.Esszimmer, ID.Flur, ID.Küche]);
  });

  it("AC-136: never calls Home Assistant while dragging and dropping", async () => {
    const { hass, root, card } = await three();
    const before = hass.callService.mock.calls.length;
    const handle = await dragThrough(card, root, "Küche", [200, 240]);
    await drop(card, handle, 240);
    expect(hass.callService.mock.calls.length).toBe(before);
  });

  it("AC-136: does not move the focus when a room is dropped", async () => {
    const { root, card } = await three();
    const focused = moveButton(root, "Flur", LATER) as HTMLElement;
    focused.focus();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(activeElement(root)).toBe(focused);
  });

  it("AC-136: does not take the focus away from a chip when a room is dropped", async () => {
    const { root, card } = await three();
    const focused = chip(root, "Badezimmer") as HTMLElement;
    focused.focus();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(activeElement(root)).toBe(focused);
  });

  it("AC-136: removes an old start failure message like a move by button", async () => {
    let calls = 0;
    const hass = hassForRooms({
      sendCommand: () => {
        calls += 1;
        return Promise.reject(new Error("invalid segment"));
      },
    });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    await click(card, startButton(root));
    const shown = /konnte nicht gestartet werden/.test(roomsText(root));
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect([calls, shown, /konnte nicht gestartet werden/.test(roomsText(root))]).toEqual([
      1,
      true,
      false,
    ]);
  });

  it("AC-136: keeps the start failure message when the drop changes nothing", async () => {
    const hass = hassForRooms({ sendCommand: () => Promise.reject(new Error("invalid segment")) });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    await click(card, startButton(root));
    const handle = await dragThrough(card, root, "Küche", [centre(0) + 10]);
    await drop(card, handle, centre(0) + 10);
    expect(roomsText(root)).toMatch(/konnte nicht gestartet werden/);
  });

  it("AC-136: lets the buttons reorder again after a drop", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    await click(card, moveButton(root, "Küche", EARLIER));
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-136: allows a second drag after a drop", async () => {
    const { root, card } = await three();
    const first = await dragThrough(card, root, "Küche", [240]);
    await drop(card, first, 240);
    const second = await dragThrough(card, root, "Küche", [20]);
    await drop(card, second, 20);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-136: still works with the touch pointer type", async () => {
    const { root, card } = await three();
    const touch = { pointerType: "touch" };
    const handle = await dragThrough(card, root, "Küche", [240], touch);
    await drop(card, handle, 240, touch);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });

  it("AC-136: still works with the pen pointer type", async () => {
    const { root, card } = await three();
    const pen = { pointerType: "pen" };
    const handle = await dragThrough(card, root, "Küche", [240], pen);
    await drop(card, handle, 240, pen);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });
});

describe("cancelling a drag (AC-137)", () => {
  async function dragging() {
    const mounted = await three();
    const handle = await dragThrough(mounted.card, mounted.root, "Küche", [240]);
    return { ...mounted, handle };
  }

  it("AC-137: Escape ends the drag without a change of order", async () => {
    const { root, card, handle } = await dragging();
    pressEscape(handle);
    await flush(card);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-137: Escape removes the lift and the insertion marker", async () => {
    const { root, card, handle } = await dragging();
    pressEscape(handle);
    await flush(card);
    expect([draggingRows(root).length, markers(root)]).toEqual([0, []]);
  });

  it("AC-137: Escape gives no announcement", async () => {
    const { root, card, handle } = await dragging();
    pressEscape(handle);
    await flush(card);
    expect(status(root)).toBe("");
  });

  it("AC-137: a release after Escape changes nothing", async () => {
    const { root, card, handle } = await dragging();
    pressEscape(handle);
    await flush(card);
    await drop(card, handle, 240);
    expect([order(root), status(root)]).toEqual([["Küche", "Flur", "Esszimmer"], ""]);
  });

  it("AC-137: a further movement after Escape does not lift the entry again", async () => {
    const { root, card, handle } = await dragging();
    pressEscape(handle);
    fire(handle, "pointermove", 300);
    await flush(card);
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-137: pointercancel ends the drag without a change of order", async () => {
    const { root, card, handle } = await dragging();
    fire(handle, "pointercancel", 240);
    await flush(card);
    expect([order(root), draggingRows(root).length, markers(root), status(root)]).toEqual([
      ["Küche", "Flur", "Esszimmer"],
      0,
      [],
      "",
    ]);
  });

  it("AC-137: a release after pointercancel changes nothing", async () => {
    const { root, card, handle } = await dragging();
    fire(handle, "pointercancel", 240);
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-137: losing the pointer capture ends the drag without a change of order", async () => {
    const { root, card, handle } = await dragging();
    fire(handle, "lostpointercapture", 240);
    await flush(card);
    expect([order(root), draggingRows(root).length, markers(root), status(root)]).toEqual([
      ["Küche", "Flur", "Esszimmer"],
      0,
      [],
      "",
    ]);
  });

  it("AC-137: a release after losing the capture changes nothing", async () => {
    const { root, card, handle } = await dragging();
    fire(handle, "lostpointercapture", 240);
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-137: ends the drag when a room is deselected by chip during the drag", async () => {
    const { root, card, handle } = await dragging();
    chip(root, "Esszimmer")?.click();
    await flush(card);
    expect([draggingRows(root).length, markers(root), order(root)]).toEqual([
      0,
      [],
      ["Küche", "Flur"],
    ]);
    await drop(card, handle, 240);
  });

  it("AC-137: a release after a selection change keeps the changed selection without announcement", async () => {
    const { root, card, handle } = await dragging();
    chip(root, "Esszimmer")?.click();
    await flush(card);
    await drop(card, handle, 240);
    expect([order(root), status(root)]).toEqual([["Küche", "Flur"], ""]);
  });

  it("AC-137: ends the drag when a room is added during the drag", async () => {
    const { root, card, handle } = await dragging();
    chip(root, "Badezimmer")?.click();
    await flush(card);
    await drop(card, handle, 240);
    expect([order(root), draggingRows(root).length, markers(root)]).toEqual([
      ["Küche", "Flur", "Esszimmer", "Badezimmer"],
      0,
      [],
    ]);
  });

  it("AC-137: ends the drag when the order is changed by a move button during the drag", async () => {
    const { root, card, handle } = await dragging();
    await click(card, moveButton(root, "Esszimmer", EARLIER));
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Küche", "Esszimmer", "Flur"]);
  });

  it("AC-137: allows a new drag after a cancelled one", async () => {
    const { root, card, handle } = await dragging();
    pressEscape(handle);
    await flush(card);
    const again = await dragThrough(card, root, "Küche", [240]);
    await drop(card, again, 240);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });

  it("AC-137: Escape without a running drag leaves the order unchanged", async () => {
    const { root, card } = await three();
    pressEscape(handleOf(root, "Küche"));
    await flush(card);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });
});

describe("release outside the handle before the threshold (review round 1, AC-135, AC-137)", () => {
  /** Press, move 2 px (below the threshold), release somewhere else, then hover without a button. */
  async function releasedOutside() {
    const mounted = await three();
    const handle = handleOf(mounted.root, "Küche");
    fire(handle, "pointerdown", centre(0));
    fire(handle, "pointermove", centre(0) + 2);
    fire(document.body, "pointerup", 400);
    await flush(mounted.card);
    return { ...mounted, handle };
  }

  it("AC-135: captures the pointer already at the pointer down", async () => {
    const { root } = await three();
    fire(handleOf(root, "Küche"), "pointerdown", centre(0));
    expect(setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("AC-135: does not lift when the pointer hovers over the handle without a button after a release outside", async () => {
    const { root, card, handle } = await releasedOutside();
    fire(handle, "pointermove", centre(0) + 40, { buttons: 0 });
    await flush(card);
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-135: shows no insertion marker when the pointer hovers without a button after a release outside", async () => {
    const { root, card, handle } = await releasedOutside();
    fire(handle, "pointermove", centre(0) + 40, { buttons: 0 });
    await flush(card);
    expect(markers(root)).toEqual([]);
  });

  it("AC-135: allows a new drag after a release outside the handle", async () => {
    const { root, card, handle } = await releasedOutside();
    fire(handle, "pointermove", centre(0) + 40, { buttons: 0 });
    await flush(card);
    const again = await dragThrough(card, root, "Flur", [20]);
    await drop(card, again, 20);
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-137: a movement without a pressed button ends a running drag", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    fire(handle, "pointermove", 240, { buttons: 0 });
    await flush(card);
    expect([draggingRows(root).length, markers(root)]).toEqual([0, []]);
  });

  it("AC-137: a movement without a pressed button does not move the room", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [200]);
    fire(handle, "pointermove", 240, { buttons: 0 });
    await drop(card, handle, 240);
    expect([order(root), status(root)]).toEqual([["Küche", "Flur", "Esszimmer"], ""]);
  });
});

describe("page scrolls while dragging (review round 1, AC-135, ADR 0006)", () => {
  /** Lifts Küche, then scrolls the page by 100 px so the list top moves from 100 to 0. */
  async function scrolledDrag() {
    const mounted = await three();
    const handle = await dragThrough(mounted.card, mounted.root, "Küche", [centre(0) + 10]);
    scrollY = 100;
    return { ...mounted, handle };
  }

  // After the scroll the rows' centres are 25, 75, 125 in the viewport; clientY 100 lies between
  // the second (75) and the third (125) centre, so Küche would end at index 1.
  it("AC-135: marks the position under the pointer after the page scrolled", async () => {
    const { root, card, handle } = await scrolledDrag();
    fire(handle, "pointermove", 100);
    await flush(card);
    expect(markers(root)).toEqual(["1"]);
  });

  it("AC-136: drops at the position under the pointer after the page scrolled", async () => {
    const { root, card, handle } = await scrolledDrag();
    fire(handle, "pointermove", 100);
    await drop(card, handle, 100);
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-135: places the marker relative to the list after the page scrolled", async () => {
    const { root, card, handle } = await scrolledDrag();
    fire(handle, "pointermove", 100);
    await flush(card);
    const marker = queryAllDeep(root, "[data-drop-marker]")[0] as HTMLElement;
    // Index 1 lies after the second row: 100 px into the list, whatever the page scroll is.
    expect(Number.parseFloat(marker.style.getPropertyValue("--rc-drop-y"))).toBeCloseTo(
      ROW_HEIGHT * 2,
      -1,
    );
  });
});

describe("further ways a drag ends (review round 1, AC-137)", () => {
  const twoMaps = () =>
    Promise.resolve(
      keyedResponse([
        { flag: 0, name: "", rooms: SPIKE_ROOMS },
        { flag: 1, name: "", rooms: { "30": "Keller", "31": "Heizraum" } },
      ]),
    );
  const reloadButton = (root: ParentNode): HTMLElement | undefined =>
    byRole(root, "button").find((b) => /neu laden|reload/i.test(deepText(b))) as
      | HTMLElement
      | undefined;

  it("AC-137: a map change ends the drag so that a new drag works after returning", async () => {
    const hass = hassForRooms({ selected: "Map 0", options: ["Map 0", "Map 1"], getMaps: twoMaps });
    const { root, card, update } = await mountCard(hass);
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await dragThrough(card, root, "Küche", [240]);
    await update(withSelectedMap(hass, "Map 1"));
    await flush(card);
    await update(withSelectedMap(hass, "Map 0"));
    await flush(card);
    await select(card, root, "Küche", "Flur", "Esszimmer");
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });

  it("AC-137: an entity change in the config ends the drag so that a new drag works", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [240]);
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other" });
    card.setConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    await flush(card);
    await select(card, root, "Küche", "Flur", "Esszimmer");
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });

  /** A failed start shows the reload button; the reload (2nd get_maps) then drops Esszimmer. */
  async function dragThenReload(name: string, ys: number[]) {
    let attempt = 0;
    const hass = hassForRooms({
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      getMaps: () => {
        attempt += 1;
        const rooms = attempt === 1 ? SPIKE_ROOMS : { "22": "Küche", "19": "Flur" };
        return Promise.resolve(keyedResponse([{ flag: 0, name: "", rooms }]));
      },
    });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await click(card, startButton(root));
    const handle = await dragThrough(card, root, name, ys);
    await click(card, reloadButton(root));
    return { root, card, handle };
  }

  it("AC-137: a reload that removes the dragged room ends the drag without announcement", async () => {
    const { root, card, handle } = await dragThenReload("Esszimmer", [20]);
    await drop(card, handle, 20);
    expect([draggingRows(root).length, markers(root), status(root)]).toEqual([0, [], ""]);
  });

  it("AC-137: a reload that removes another room ends the drag so that the order stays", async () => {
    const { root, card, handle } = await dragThenReload("Küche", [200]);
    await drop(card, handle, 200);
    expect(order(root)).toEqual(["Küche", "Flur"]);
  });

  it("AC-137: a disconnect during the drag does not drop the room", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    card.remove();
    fire(handle, "pointerup", 240);
    document.body.append(card);
    await flush(card);
    expect(order(root)).toEqual(["Küche", "Flur", "Esszimmer"]);
  });

  it("AC-137: a disconnect during the drag leaves no lifted row after reconnecting", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [240]);
    card.remove();
    document.body.append(card);
    await flush(card);
    expect([draggingRows(root).length, markers(root)]).toEqual([0, []]);
  });

  it("AC-137: a disconnect during the drag makes no Home Assistant call", async () => {
    const { hass, root, card } = await three();
    const before = hass.callService.mock.calls.length;
    const handle = await dragThrough(card, root, "Küche", [240]);
    card.remove();
    fire(handle, "pointerup", 240);
    await flush(card);
    expect(hass.callService.mock.calls.length).toBe(before);
  });

  it("AC-137: a disconnect during the drag leaves no glide animation behind", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [240]);
    card.remove();
    document.body.append(card);
    await flush(card);
    expect(queryAllDeep(root, '[data-settling="true"]')).toHaveLength(0);
  });

  it("AC-137: a disconnect during the drag allows a new drag after reconnecting", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [240]);
    card.remove();
    document.body.append(card);
    await flush(card);
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });
});

describe("Escape does not close a surrounding dialog (review round 1, AC-137)", () => {
  it("AC-137: Escape during a drag does not reach listeners of an ancestor", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    const outer = vi.fn();
    document.body.addEventListener("keydown", outer);
    pressEscape(handle);
    document.body.removeEventListener("keydown", outer);
    await flush(card);
    expect(outer).not.toHaveBeenCalled();
  });

  it("AC-137: Escape without a drag still reaches listeners of an ancestor", async () => {
    const { root } = await three();
    const outer = vi.fn();
    document.body.addEventListener("keydown", outer);
    pressEscape(handleOf(root, "Küche"));
    document.body.removeEventListener("keydown", outer);
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it("AC-137: Escape after a press below the threshold still reaches listeners of an ancestor", async () => {
    const { root, card } = await three();
    await dragThrough(card, root, "Küche", [centre(0) + 2]);
    const outer = vi.fn();
    document.body.addEventListener("keydown", outer);
    pressEscape(handleOf(root, "Küche"));
    document.body.removeEventListener("keydown", outer);
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it("AC-137: Escape after the drag ended still reaches listeners of an ancestor", async () => {
    const { root, card } = await three();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    const outer = vi.fn();
    document.body.addEventListener("keydown", outer);
    pressEscape(handleOf(root, "Flur"));
    document.body.removeEventListener("keydown", outer);
    expect(outer).toHaveBeenCalledTimes(1);
  });
});

describe("pointer capture fails at the pointer down (review round 2, AC-135, AC-137)", () => {
  const failOnce = (): void => {
    setPointerCapture.mockImplementationOnce(() => {
      throw new DOMException("No active pointer with the given id", "NotFoundError");
    });
  };

  it("AC-135: does not lift an entry when the pointer capture fails", async () => {
    const { root, card } = await three();
    failOnce();
    await dragThrough(card, root, "Küche", [centre(0) + 40]);
    expect(draggingRows(root)).toHaveLength(0);
  });

  it("AC-135: shows no insertion marker when the pointer capture fails", async () => {
    const { root, card } = await three();
    failOnce();
    await dragThrough(card, root, "Küche", [200]);
    expect(markers(root)).toEqual([]);
  });

  it("AC-136: does not change the order or call Home Assistant when the capture fails", async () => {
    const { hass, root, card } = await three();
    const before = hass.callService.mock.calls.length;
    failOnce();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect([order(root), status(root), hass.callService.mock.calls.length]).toEqual([
      ["Küche", "Flur", "Esszimmer"],
      "",
      before,
    ]);
  });

  it("AC-135: allows a new drag on another room after the capture failed", async () => {
    const { root, card } = await three();
    failOnce();
    fire(handleOf(root, "Küche"), "pointerdown", centre(0));
    await flush(card);
    const again = await dragThrough(card, root, "Flur", [20]);
    await drop(card, again, 20);
    expect(order(root)).toEqual(["Flur", "Küche", "Esszimmer"]);
  });

  it("AC-135: allows a new drag on the same room after the capture failed", async () => {
    const { root, card } = await three();
    failOnce();
    fire(handleOf(root, "Küche"), "pointerdown", centre(0));
    await flush(card);
    const again = await dragThrough(card, root, "Küche", [240]);
    await drop(card, again, 240);
    expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
  });
});

describe("glide listeners do not pile up (review round 2, AC-136)", () => {
  it("AC-136: leaves no transitionend listener on the rows after the glide time is over", async () => {
    const { root, card } = await three();
    const active = new Map<EventTarget, Set<unknown>>();
    let added = 0;
    // The DOM's own EventTarget (the global one may be Node's in this environment).
    const targetProto = Object.getPrototypeOf(Node.prototype) as EventTarget;
    const originalAdd = targetProto.addEventListener;
    const originalRemove = targetProto.removeEventListener;
    vi.spyOn(targetProto, "addEventListener").mockImplementation(function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (type === "transitionend") {
        added += 1;
        const signal = typeof options === "object" ? options.signal : undefined;
        const set = active.get(this) ?? new Set<unknown>();
        set.add(listener);
        active.set(this, set);
        signal?.addEventListener("abort", () => set.delete(listener));
      }
      return originalAdd.call(this, type, listener, options);
    });
    vi.spyOn(targetProto, "removeEventListener").mockImplementation(function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ) {
      if (type === "transitionend") active.get(this)?.delete(listener);
      return originalRemove.call(this, type, listener, options);
    });
    for (const y of [240, 20, 240]) {
      const handle = await dragThrough(card, root, "Küche", [y]);
      await drop(card, handle, y);
      await vi.advanceTimersByTimeAsync(500);
    }
    const left = [...active.values()].reduce((sum, set) => sum + set.size, 0);
    expect([added > 0, left]).toEqual([true, 0]);
  });
});

describe("locked while the start runs (AC-138, AC-124)", () => {
  async function starting() {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const mounted = await mountCard(hass);
    await select(mounted.card, mounted.root, "Küche", "Flur", "Esszimmer");
    return { hass, pending, ...mounted };
  }

  it("AC-138: marks no handle as locked while no start runs", async () => {
    const { root } = await three();
    expect(handles(root).map((h) => h.getAttribute("data-disabled"))).toEqual([null, null, null]);
  });

  it("AC-138: marks every handle as locked while the start call runs", async () => {
    const { root, card } = await starting();
    await click(card, startButton(root));
    expect(handles(root).map((h) => h.getAttribute("data-disabled"))).toEqual([
      "true",
      "true",
      "true",
    ]);
  });

  it("AC-138: does not lift an entry while the start call runs", async () => {
    const { root, card } = await starting();
    await click(card, startButton(root));
    await dragThrough(card, root, "Küche", [200, 240]);
    expect([draggingRows(root).length, markers(root)]).toEqual([0, []]);
  });

  it("AC-138: keeps the order when a handle is pulled while the start call runs", async () => {
    const { root, card } = await starting();
    await click(card, startButton(root));
    const handle = await dragThrough(card, root, "Küche", [240]);
    await drop(card, handle, 240);
    expect([order(root), status(root)]).toEqual([["Küche", "Flur", "Esszimmer"], ""]);
  });

  it("AC-138: releases the handles again after the start call failed", async () => {
    const hass = hassForRooms({ sendCommand: () => Promise.reject(new Error("invalid segment")) });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    await click(card, startButton(root));
    expect(handles(root).map((h) => h.getAttribute("data-disabled"))).toEqual([null, null]);
  });

  it("AC-138: ends a running drag when the start call begins", async () => {
    const { root, card } = await starting();
    await dragThrough(card, root, "Küche", [240]);
    await click(card, startButton(root));
    expect([draggingRows(root).length, markers(root)]).toEqual([0, []]);
  });

  it("AC-138: starts with the selection from before the drag, segments ascending", async () => {
    const { hass, root, card } = await starting();
    await dragThrough(card, root, "Küche", [240]);
    await click(card, startButton(root));
    expect(lastParams(hass).segments).toEqual([ID.Esszimmer, ID.Flur, ID.Küche]);
  });

  it("AC-138: a release after the start began does not change the order", async () => {
    const { root, card } = await starting();
    const handle = await dragThrough(card, root, "Küche", [240]);
    await click(card, startButton(root));
    await drop(card, handle, 240);
    expect([order(root), status(root)]).toEqual([["Küche", "Flur", "Esszimmer"], ""]);
  });

  it.each(["cleaning", "paused", "returning"])(
    "AC-138: still allows dragging while the robot state is %s",
    async (state) => {
      const { root, card } = await three({ vacuum_state: state });
      const handle = await dragThrough(card, root, "Küche", [240]);
      await drop(card, handle, 240);
      expect(order(root)).toEqual(["Flur", "Esszimmer", "Küche"]);
    },
  );

  it("AC-138: does not lock the handles while the robot is cleaning", async () => {
    const { root } = await three({ vacuum_state: "cleaning" });
    expect(handles(root).map((h) => h.getAttribute("data-disabled"))).toEqual([null, null, null]);
  });
});
