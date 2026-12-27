import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { HELPER_ID, hassForMode, vacuumStartCalls } from "./mode-fixtures";
import { hassForRooms, sendCommandCalls } from "./rooms-fixtures";
import { groupName, mountCard, openSettings, queryAllDeep, settle, startButton } from "./test-dom";

/*
 * Increment 16b (ADR 0006 X-1, Wartezustand; AC-189, AC-181, AC-191; design brief section 5):
 * - From the press until the robot changes its state, the call fails or the 90 s limit runs out, the
 *   start button keeps the label that applied at the press (frozen), shows a spinner in the icon place,
 *   carries aria-busy="true" and aria-disabled="true" (still focusable, not natively disabled).
 * - In that time the room chips and the repeats are locked (aria-disabled, a tap changes nothing), for
 *   both start kinds, resume included, and also while the default mode is prepared.
 * - AC-191: without a loaded room list the button says "Alle Räume reinigen" and starts the whole home.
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

const text = (el: Element | undefined): string =>
  (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const chips = (root: ParentNode): HTMLElement[] =>
  queryAllDeep(root, ".rooms .room-chip") as HTMLElement[];
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  chips(root).find((c) => text(c.querySelector(".room-chip-name") ?? undefined) === name);
const pressedNames = (root: ParentNode): string[] =>
  chips(root)
    .filter((c) => c.getAttribute("aria-pressed") === "true")
    .map((c) => text(c.querySelector(".room-chip-name") ?? undefined));
const radio = (root: ParentNode, n: number): HTMLElement | undefined => {
  const group = queryAllDeep(root, '.rooms-settings [role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(groupName(g)),
  );
  return queryAllDeep(group ?? root, '[role="radio"]').find((r) => text(r) === String(n)) as
    | HTMLElement
    | undefined;
};
const checkedRepeat = (root: ParentNode): string[] =>
  queryAllDeep(root, '.rooms-settings [role="radio"][aria-checked="true"]').map((r) => text(r));

async function tap(card: CardRef, el: HTMLElement | undefined): Promise<void> {
  el?.click();
  await flush(card);
}

async function select(card: CardRef, root: ParentNode, ...names: string[]): Promise<void> {
  for (const name of names) await tap(card, chip(root, name));
}

/** Two rooms chosen, the start pressed, the call returned, the robot still reports "docked". */
async function roomStartWaiting() {
  const hass = hassForRooms();
  const m = await mountCard(hass);
  await select(m.card, m.root, "Küche", "Flur");
  await tap(m.card, startButton(m.root));
  // Precondition: the press was a room start and nothing changed in the robot yet.
  expect([sendCommandCalls(hass).length, vacuumStartCalls(hass).length]).toEqual([1, 0]);
  return { hass, ...m };
}

/** No room chosen, the press started the whole home, the robot still reports "docked". */
async function wholeHomeWaiting() {
  const hass = hassForRooms();
  const m = await mountCard(hass);
  await tap(m.card, startButton(m.root));
  expect(vacuumStartCalls(hass)).toHaveLength(1);
  return { hass, ...m };
}

describe("frozen label while a room start waits (AC-189)", () => {
  it("AC-189: keeps 'Ausgewählte Räume reinigen (2)' after the call returned and the selection was discarded", async () => {
    const { root } = await roomStartWaiting();
    expect(text(startButton(root))).toBe("Ausgewählte Räume reinigen (2)");
  });

  it("AC-189: keeps the English wording of the press while waiting", async () => {
    const hass = hassForRooms({ language: "en" });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await tap(card, startButton(root));
    expect(text(startButton(root))).toBe("Clean selected rooms (1)");
  });

  it("AC-189: keeps the label while the room call is still pending", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    await tap(card, startButton(root));
    expect(text(startButton(root))).toBe("Ausgewählte Räume reinigen (2)");
  });

  it("AC-189: returns to the current label after the robot changed its state and docked again", async () => {
    const { hass, root, card, update } = await roomStartWaiting();
    await update(withVacuumState(hass, "cleaning"));
    await update(withVacuumState(hass, "docked"));
    await flush(card);
    expect(text(startButton(root))).toBe("Alle Räume reinigen");
  });

  it("AC-181: returns to the current label after 90 seconds without a state change", async () => {
    const { root, card } = await roomStartWaiting();
    await vi.advanceTimersByTimeAsync(90_000);
    await settle(card);
    expect(text(startButton(root))).toBe("Alle Räume reinigen");
  });

  it("AC-189: lets the label follow the selection again after a failed room call", async () => {
    const hass = hassForRooms({ sendCommand: () => Promise.reject(new Error("invalid")) });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    await tap(card, startButton(root));
    await tap(card, chip(root, "Flur"));
    expect(text(startButton(root))).toBe("Ausgewählte Räume reinigen (1)");
  });
});

describe("chips and repeats stay locked until the state change (AC-189)", () => {
  it("AC-189: marks every room chip aria-disabled while a room start waits for the robot", async () => {
    const { root } = await roomStartWaiting();
    expect(chips(root).map((c) => c.getAttribute("aria-disabled"))).toEqual(
      chips(root).map(() => "true"),
    );
  });

  it("AC-189: ignores a tap on a chip while a room start waits for the robot", async () => {
    const { root, card } = await roomStartWaiting();
    await tap(card, chip(root, "Esszimmer"));
    expect(pressedNames(root)).toEqual([]);
  });

  it("AC-189: ignores a tap on a repeat while a room start waits for the robot", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await openSettings(card);
    await select(card, root, "Küche");
    await tap(card, startButton(root));
    await tap(card, radio(root, 3));
    expect(checkedRepeat(root)).toEqual(["1"]);
  });

  it("AC-189: unlocks the chips after the robot changed its state", async () => {
    const { hass, root, card, update } = await roomStartWaiting();
    await update(withVacuumState(hass, "cleaning"));
    await update(withVacuumState(hass, "docked"));
    await tap(card, chip(root, "Küche"));
    expect(pressedNames(root)).toEqual(["Küche"]);
  });

  it("AC-181: unlocks the chips after 90 seconds without a state change", async () => {
    const { root, card } = await roomStartWaiting();
    await vi.advanceTimersByTimeAsync(90_000);
    await settle(card);
    await tap(card, chip(root, "Küche"));
    expect(pressedNames(root)).toEqual(["Küche"]);
  });

  it("AC-189: marks the chips aria-disabled while a whole-home start waits for the robot", async () => {
    const { root } = await wholeHomeWaiting();
    expect(chips(root).every((c) => c.getAttribute("aria-disabled") === "true")).toBe(true);
  });

  it("AC-189: ignores a tap on a chip while a whole-home start waits for the robot", async () => {
    const { root, card } = await wholeHomeWaiting();
    await tap(card, chip(root, "Küche"));
    expect(pressedNames(root)).toEqual([]);
  });

  it("AC-189: keeps 'Alle Räume reinigen' while a whole-home start waits and a chip is tapped", async () => {
    const { root, card } = await wholeHomeWaiting();
    await tap(card, chip(root, "Küche"));
    expect(text(startButton(root))).toBe("Alle Räume reinigen");
  });

  it("AC-189: frees the chips again when the whole-home call fails", async () => {
    const hass = hassForMode({ vacuumStart: () => Promise.reject(new Error("denied")) });
    const { root, card } = await mountCard(hass);
    await tap(card, startButton(root));
    expect(chips(root).some((c) => c.getAttribute("aria-disabled") === "true")).toBe(false);
  });
});

describe("chips stay locked while the default mode is prepared (AC-113, AC-189)", () => {
  // The helper holds "mop", the select shows "vac_and_mop" and never follows: the start waits for the mode.
  it("AC-189: ignores a tap on a chip while a whole-home start waits for the cleaning mode", async () => {
    const m = await mountCard(hassForMode(), { cleaning_mode_helper: HELPER_ID });
    await tap(m.card, startButton(m.root));
    await tap(m.card, chip(m.root, "Küche"));
    expect(pressedNames(m.root)).toEqual([]);
  });

  it("AC-189: keeps the whole-home label while the mode is prepared and a chip is tapped", async () => {
    const m = await mountCard(hassForMode(), { cleaning_mode_helper: HELPER_ID });
    await tap(m.card, startButton(m.root));
    await tap(m.card, chip(m.root, "Küche"));
    expect(text(startButton(m.root))).toBe("Alle Räume reinigen");
  });
});

describe("resume waits like every start (AC-187, AC-189)", () => {
  const paused = () => hassForRooms({ vacuum_state: "paused", status: "paused" });

  it("AC-189: keeps 'Fortsetzen' while the resume waits for the robot", async () => {
    const { root, card } = await mountCard(paused());
    await select(card, root, "Küche");
    await tap(card, startButton(root));
    expect(text(startButton(root))).toBe("Fortsetzen");
  });

  it("AC-189: ignores a tap on a chip while the resume waits for the robot", async () => {
    const { root, card } = await mountCard(paused());
    await select(card, root, "Küche");
    await tap(card, startButton(root));
    await tap(card, chip(root, "Flur"));
    expect(pressedNames(root)).toEqual(["Küche"]);
  });

  it("AC-189: sends vacuum.start once for two taps on 'Fortsetzen'", async () => {
    const hass = paused();
    const { root, card } = await mountCard(hass);
    startButton(root)?.click();
    startButton(root)?.click();
    await flush(card);
    expect(vacuumStartCalls(hass)).toHaveLength(1);
  });
});

describe("markup of the waiting button (AC-189, design brief section 5)", () => {
  it("AC-189: sets aria-busy on the button while waiting", async () => {
    const { root } = await roomStartWaiting();
    expect(startButton(root)?.getAttribute("aria-busy")).toBe("true");
  });

  it("AC-189: sets aria-disabled while waiting, without the native disabled", async () => {
    const { root } = await roomStartWaiting();
    const button = startButton(root) as HTMLButtonElement;
    expect([button.getAttribute("aria-disabled"), button.disabled]).toEqual(["true", false]);
  });

  it("AC-189: shows the spinner as the first child of the button while waiting", async () => {
    const { root } = await roomStartWaiting();
    expect(startButton(root)?.firstElementChild?.classList.contains("spinner")).toBe(true);
  });

  it("AC-189: shows no spinner and no aria-busy when nothing waits", async () => {
    const { root } = await mountCard(hassForRooms());
    const button = startButton(root);
    expect([
      button?.getAttribute("aria-busy") === "true",
      button?.querySelector(".spinner") !== null,
    ]).toEqual([false, false]);
  });

  it("AC-189: drops aria-busy and the spinner after the robot changed its state", async () => {
    const { hass, root, card, update } = await roomStartWaiting();
    await update(withVacuumState(hass, "cleaning"));
    await flush(card);
    const button = startButton(root);
    expect([
      button?.getAttribute("aria-busy") === "true",
      button?.querySelector(".spinner") !== null,
    ]).toEqual([false, false]);
  });
});

describe("no room list: the button starts the whole home (AC-191, AC-172)", () => {
  const unusable: ReadonlyArray<[string, () => Promise<unknown>]> = [
    ["still loading", () => new Promise(() => undefined)],
    ["failed", () => Promise.reject(new Error("offline"))],
    ["empty", () => Promise.resolve({ context: {}, response: { "vacuum.robert": { maps: [] } } })],
  ];

  it.each(unusable)(
    "AC-191: says 'Alle Räume reinigen' while the room list is %s",
    async (_n, getMaps) => {
      const { root, card } = await mountCard(hassForRooms({ getMaps }));
      await flush(card);
      expect(text(startButton(root))).toBe("Alle Räume reinigen");
    },
  );

  it.each(unusable)(
    "AC-191: leaves the button operable while the room list is %s",
    async (_n, getMaps) => {
      const { root, card } = await mountCard(hassForRooms({ getMaps }));
      await flush(card);
      const button = startButton(root) as HTMLButtonElement;
      expect([button.disabled, button.getAttribute("aria-disabled") === "true"]).toEqual([
        false,
        false,
      ]);
    },
  );

  it.each(unusable)(
    "AC-191: sends one vacuum.start and no room call while the room list is %s",
    async (_n, getMaps) => {
      const hass = hassForRooms({ getMaps });
      const { root, card } = await mountCard(hass);
      await flush(card);
      await tap(card, startButton(root));
      expect([vacuumStartCalls(hass).length, sendCommandCalls(hass).length]).toEqual([1, 0]);
    },
  );
});
