import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as roomSelection from "./core/room-selection";
import i18nSource from "./i18n?raw";
import "./index";
import { hassForRooms, SPIKE_ROOMS, sendCommandCalls } from "./rooms-fixtures";
import { byRole, deepText, mountCard, openSettings, queryAllDeep, settle } from "./test-dom";

/*
 * v0.3.1 "Raeume ohne Reihenfolge" (increment 14c): the room selection is a set.
 * DOM contract for the ui-designer (refine the look, keep the hooks):
 * - A selected chip (`.room-chip[aria-pressed="true"]`) contains exactly one `.room-chip-check`
 *   (the check mark, aria-hidden="true"); an unselected chip contains none. No `.room-chip-badge`.
 * - The accessible name of a chip is the room name (no aria-label, or an aria-label equal to it).
 * - Below the chips there is no order list, no move buttons and no drag handle; the settings toggle
 *   follows the chips directly (no button in between), then the start button.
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

const ID: Record<string, number> = Object.fromEntries(
  Object.entries(SPIKE_ROOMS).map(([id, name]) => [name, Number(id)]),
);

const chipEls = (root: ParentNode) => queryAllDeep(root, ".rooms .room-chip") as HTMLElement[];
const nameText = (el: Element) => (el.querySelector(".room-chip-name")?.textContent ?? "").trim();
const chip = (root: ParentNode, name: string) => chipEls(root).find((c) => nameText(c) === name);
const accessibleName = (el: Element) => el.getAttribute("aria-label") ?? nameText(el);
const roomsRoot = (root: ParentNode): ParentNode => queryAllDeep(root, ".rooms")[0] ?? root;
const startButton = (root: ParentNode) =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(deepText(b))) as
    | HTMLElement
    | undefined;

async function select(card: CardRef, root: ParentNode, ...names: string[]): Promise<void> {
  for (const name of names) {
    chip(root, name)?.click();
    await flush(card);
  }
}

const ORDER_HOOKS =
  ".room-order, .room-order-group, [data-drag-handle], [data-move], [data-drop-marker]";
const ORDER_WORDS =
  /Reihenfolge|nach vorn|nach hinten|nach oben|nach unten|ziehen|\border\b|\bearlier\b|\blater\b|position/i;

describe("room selection is a set (AC-36)", () => {
  it("AC-36: shows a check mark on a selected chip", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(chip(root, "Küche")?.querySelectorAll(".room-chip-check").length).toBe(1);
  });

  it("AC-36: shows no check mark on a chip that is not selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(chip(root, "Flur")?.querySelectorAll(".room-chip-check").length).toBe(0);
  });

  it("AC-36: hides the check mark from screen readers", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(
      chip(root, "Küche")?.querySelector(".room-chip-check")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("AC-36: removes the check mark when the chip is tapped again", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Küche");
    expect(chip(root, "Küche")?.querySelectorAll(".room-chip-check").length).toBe(0);
  });

  it("AC-36: marks a selected chip as pressed for screen readers", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(chip(root, "Küche")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("AC-36: shows no number on any chip however many rooms are selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    expect(chipEls(root).map((c) => /\d/.test(deepText(c)))).toEqual(
      chipEls(root).map(() => false),
    );
  });

  it("AC-36: has no position badge element on chips", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(queryAllDeep(root, ".room-chip-badge").length).toBe(0);
  });

  it("AC-36: names a selected chip after the room only (German)", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    expect(accessibleName(chip(root, "Flur") as Element)).toBe("Flur");
  });

  it("AC-36: names a selected chip after the room only (English)", async () => {
    const { root, card } = await mountCard(hassForRooms({ language: "en" }));
    await select(card, root, "Küche", "Flur");
    expect(accessibleName(chip(root, "Flur") as Element)).toBe("Flur");
  });

  it("AC-36: keeps the chips in the order of the room list whatever order they were tapped in", async () => {
    const { root, card } = await mountCard(hassForRooms());
    const before = chipEls(root).map(nameText);
    await select(card, root, "Küche", "Esszimmer", "Flur");
    expect(chipEls(root).map(nameText)).toEqual(before);
  });

  it("AC-36: keeps the focus on the chip after it is tapped", async () => {
    const { root, card } = await mountCard(hassForRooms());
    const target = chip(root, "Küche") as HTMLElement;
    target.focus();
    target.click();
    await flush(card);
    expect(card.shadowRoot?.activeElement).toBe(chip(root, "Küche"));
  });
});

describe("no order anywhere in the room area (AC-144)", () => {
  it.each([
    ["no room selected", []],
    ["one room selected", ["Küche"]],
    ["three rooms selected", ["Küche", "Flur", "Esszimmer"]],
  ])(
    "AC-144: offers no order list, move buttons or drag handles with %s",
    async (_label, names) => {
      const { root, card } = await mountCard(hassForRooms());
      await select(card, root, ...names);
      expect(queryAllDeep(root, ORDER_HOOKS).length).toBe(0);
    },
  );

  it.each([
    ["de", undefined],
    ["en", "en"],
  ])("AC-144: shows no text about an order in the room area (%s)", async (_label, language) => {
    const { root, card } = await mountCard(hassForRooms(language ? { language } : {}));
    await select(card, root, "Küche", "Flur", "Esszimmer");
    await openSettings(card);
    expect(ORDER_WORDS.test(deepText(roomsRoot(root)))).toBe(false);
  });

  it("AC-144: names no control after selecting rooms", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    const names = byRole(root, "button").map((b) => b.getAttribute("aria-label") ?? "");
    expect(names.filter((n) => ORDER_WORDS.test(n))).toEqual([]);
  });

  it("AC-144: announces no position in a live region after tapping chips", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    const live = queryAllDeep(root, '[role="status"], [aria-live]').map((el) => deepText(el));
    expect(live.filter((text) => ORDER_WORDS.test(text))).toEqual([]);
  });

  it("AC-144: has no tab stop between the last chip and the settings toggle", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    const all = queryAllDeep(root, ".rooms button");
    const lastChip = all.indexOf(chipEls(root).at(-1) as Element);
    const toggle = all.findIndex((b) => b.classList.contains("rooms-settings-toggle"));
    expect(toggle - lastChip).toBe(1);
  });

  it("AC-144: ships no order controller, move helper or drag helper", async () => {
    const modules = import.meta.glob("./ui/order-drag.ts");
    expect([
      Object.keys(modules),
      Object.keys(roomSelection).filter((key) => /move|drop|order/i.test(key)),
    ]).toEqual([[], []]);
  });

  it("AC-144: keeps no order texts or keys in the translations", () => {
    const keys = [...i18nSource.matchAll(/^\s*(rooms_[a-z_]+):/gm)].map((m) => m[1] ?? "");
    const values = [...i18nSource.matchAll(/^\s*rooms_[a-z_]+:\s*"([^"]*)"/gm)].map(
      (m) => m[1] ?? "",
    );
    expect([
      keys.filter((k) => /order|move|position/.test(k)),
      values.filter((v) => ORDER_WORDS.test(v)),
    ]).toEqual([[], []]);
  });
});

describe("settings area placement and start (AC-38, AC-128, AC-143)", () => {
  it.each([
    ["without a selection", []],
    ["with a selection", ["Küche", "Flur"]],
  ])(
    "AC-128: places the settings area after the chips and before the start button %s",
    async (_label, names) => {
      const { root, card } = await mountCard(hassForRooms());
      await select(card, root, ...names);
      const all = queryAllDeep(root, ".rooms *");
      const at = (el: Element | undefined) => (el ? all.indexOf(el) : -1);
      const lastChip = at(chipEls(root).at(-1));
      const toggle = at(queryAllDeep(root, ".rooms .rooms-settings-toggle")[0]);
      const start = at(queryAllDeep(root, ".rooms .room-start")[0]);
      expect([lastChip >= 0, lastChip < toggle, toggle < start]).toEqual([true, true, true]);
    },
  );

  it("AC-128: keeps the repeats in the settings area, outside the visible part while closed", async () => {
    const { root } = await mountCard(hassForRooms());
    const panel = queryAllDeep(root, ".rooms .rooms-settings-panel")[0];
    expect([
      panel?.querySelector('[role="radiogroup"]') !== null,
      panel?.hasAttribute("hidden"),
    ]).toEqual([true, true]);
  });

  it("AC-38: sends the selected ids ascending and once each, whatever order they were tapped in", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur", "Esszimmer", "Flur", "Flur");
    startButton(root)?.click();
    await flush(card);
    const data = sendCommandCalls(hass).at(-1)?.[2] as
      | { params?: { segments: number[]; repeat: number }[] }
      | undefined;
    expect(data?.params?.[0]).toEqual({
      segments: [ID.Esszimmer, ID.Flur, ID.Küche],
      repeat: 1,
    });
  });

  it("AC-39: keeps the start button inactive without a selection", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(startButton(root)?.getAttribute("aria-disabled")).toBe("true");
  });

  it("AC-39: sends no call when the inactive start button is activated", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    startButton(root)?.click();
    await flush(card);
    expect(sendCommandCalls(hass).length).toBe(0);
  });
});
