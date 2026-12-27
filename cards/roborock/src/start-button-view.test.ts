import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { JOB_ID } from "./job-fixtures";
import { vacuumStartCalls } from "./mode-fixtures";
import { hassForRooms, sendCommandCalls } from "./rooms-fixtures";
import { HISTORY_HALLWAY, hassForRunCard, LIVE_HALLWAY, withRunLive } from "./run-card-fixtures";
import { T } from "./run-fixtures";
import {
  byRole,
  deepText,
  filledAlerts,
  mountCard,
  queryAllDeep,
  settle,
  startButton,
} from "./test-dom";

/*
 * Increment 16a (ADR 0006 X-1; AC-182 to AC-186, AC-189 first part, AC-190): the one start button.
 * DOM contract: the primary button in `.controls` (`startButton` in test-dom.ts); its visible text is
 * its accessible name (no separate aria-label); the old button "Räume reinigen" (`.room-start`) is
 * gone. Waiting-state details (frozen label, chip lock, hints) belong to increment 16b.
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
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;

async function select(card: CardRef, root: ParentNode, ...names: string[]): Promise<void> {
  for (const name of names) {
    chip(root, name)?.click();
    await flush(card);
  }
}

async function press(card: CardRef, root: ParentNode): Promise<void> {
  startButton(root)?.click();
  await flush(card);
}

const controlsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".controls")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

describe("label of the start button (AC-182)", () => {
  it("AC-182: says 'Alle Räume reinigen' without a selection", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(text(startButton(root))).toBe("Alle Räume reinigen");
  });

  it("AC-182: says 'Clean all rooms' without a selection in English", async () => {
    const { root } = await mountCard(hassForRooms({ language: "en" }));
    expect(text(startButton(root))).toBe("Clean all rooms");
  });

  it("AC-182: says 'Ausgewählte Räume reinigen (3)' with three rooms chosen", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur", "Esszimmer");
    expect(text(startButton(root))).toBe("Ausgewählte Räume reinigen (3)");
  });

  it("AC-182: says 'Clean selected rooms (2)' with two rooms chosen in English", async () => {
    const { root, card } = await mountCard(hassForRooms({ language: "en" }));
    await select(card, root, "Küche", "Flur");
    expect(text(startButton(root))).toBe("Clean selected rooms (2)");
  });

  it("AC-182: keeps the selected wording for one room, only the number shows", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(text(startButton(root))).toBe("Ausgewählte Räume reinigen (1)");
  });

  it("AC-182: says 'Alle Räume reinigen' while the room list is not loaded (AC-191)", async () => {
    const hass = hassForRooms({ getMaps: () => new Promise(() => undefined) });
    const { root } = await mountCard(hass);
    expect(text(startButton(root))).toBe("Alle Räume reinigen");
  });
});

describe("one start button, no 'Räume reinigen' (AC-183)", () => {
  it("AC-183: has exactly one start button in the controls", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(queryAllDeep(root, ".controls button.primary")).toHaveLength(1);
  });

  it("AC-183: has no button named 'Räume reinigen'", async () => {
    const { root } = await mountCard(hassForRooms());
    const names = byRole(root, "button").map((b) => text(b));
    expect(names.filter((n) => /^(Räume reinigen|Clean rooms)$/.test(n))).toEqual([]);
  });

  it("AC-183: has no start button inside the room area", async () => {
    const { root } = await mountCard(hassForRooms());
    expect(queryAllDeep(root, ".rooms .room-start")).toHaveLength(0);
  });

  it("AC-183: has no start button inside the room area with rooms selected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche");
    expect(queryAllDeep(root, ".rooms button").map((b) => text(b))).not.toContainEqual(
      expect.stringMatching(/reinigen/),
    );
  });

  it("AC-183: keeps the single start button when the room list is empty (AC-34)", async () => {
    const hass = hassForRooms({
      getMaps: () => Promise.resolve({ context: {}, response: { "vacuum.robert": { maps: [] } } }),
    });
    const { root } = await mountCard(hass);
    expect(queryAllDeep(root, ".controls button.primary")).toHaveLength(1);
  });
});

describe("label follows the selection (AC-184)", () => {
  it("AC-184: changes the number as rooms are added and removed", async () => {
    const { root, card } = await mountCard(hassForRooms());
    const seen: string[] = [];
    await select(card, root, "Küche", "Flur");
    seen.push(text(startButton(root)));
    await select(card, root, "Esszimmer");
    seen.push(text(startButton(root)));
    await select(card, root, "Küche");
    seen.push(text(startButton(root)));
    expect(seen).toEqual([
      "Ausgewählte Räume reinigen (2)",
      "Ausgewählte Räume reinigen (3)",
      "Ausgewählte Räume reinigen (2)",
    ]);
  });

  it("AC-184: returns to 'Alle Räume reinigen' when the last room is deselected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Küche");
    expect(text(startButton(root))).toBe("Alle Räume reinigen");
  });

  it("AC-184: uses the visible text as accessible name", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await select(card, root, "Küche", "Flur");
    const button = startButton(root);
    const label = button?.getAttribute("aria-label");
    expect(label === null || label === text(button)).toBe(true);
  });

  it("AC-184: keeps the other control buttons in the controls when the label grows", async () => {
    const { root, card } = await mountCard(hassForRooms());
    const before = queryAllDeep(root, ".controls button").length;
    await select(card, root, "Küche", "Flur", "Esszimmer");
    expect(queryAllDeep(root, ".controls button")).toHaveLength(before);
  });
});

describe("start without a selection (AC-185)", () => {
  it("AC-185: sends exactly one vacuum.start", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await press(card, root);
    expect(vacuumStartCalls(hass)).toHaveLength(1);
  });

  it("AC-185: sends no app_segment_clean", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await press(card, root);
    expect(sendCommandCalls(hass)).toHaveLength(0);
  });
});

describe("start with a selection (AC-186)", () => {
  it("AC-186: sends one app_segment_clean for the chosen rooms", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await press(card, root);
    const data = sendCommandCalls(hass)[0]?.[2] as { command?: string } | undefined;
    expect([sendCommandCalls(hass).length, data?.command]).toEqual([1, "app_segment_clean"]);
  });

  it("AC-186: sends no vacuum.start", async () => {
    const hass = hassForRooms();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche", "Flur");
    await press(card, root);
    expect(vacuumStartCalls(hass)).toHaveLength(0);
  });
});

describe("paused: the start button resumes (AC-187, AC-116)", () => {
  const pausedCard = () => hassForRooms({ vacuum_state: "paused", status: "paused" });

  it("AC-187: says 'Fortsetzen' without a selection", async () => {
    const { root } = await mountCard(pausedCard());
    expect(text(startButton(root))).toBe("Fortsetzen");
  });

  it("AC-187: still says 'Fortsetzen' with rooms chosen", async () => {
    const { root, card } = await mountCard(pausedCard());
    await select(card, root, "Küche", "Flur");
    expect(text(startButton(root))).toBe("Fortsetzen");
  });

  it("AC-187: calls vacuum.start once and no app_segment_clean with rooms chosen", async () => {
    const hass = pausedCard();
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    await press(card, root);
    expect([vacuumStartCalls(hass).length, sendCommandCalls(hass).length]).toEqual([1, 0]);
  });

  it("AC-187: keeps the chosen rooms after resuming", async () => {
    const { root, card } = await mountCard(pausedCard());
    await select(card, root, "Küche");
    await press(card, root);
    const pressed = queryAllDeep(root, '.rooms .room-chip[aria-pressed="true"]');
    expect(pressed).toHaveLength(1);
  });
});

describe("the room start runs through the ActionRunner (AC-189 first part, AC-181)", () => {
  async function roomStarted(sendCommand?: () => Promise<unknown>) {
    const hass = hassForRooms(sendCommand ? { sendCommand } : {});
    const m = await mountCard(hass);
    await select(m.card, m.root, "Küche");
    await press(m.card, m.root);
    // Precondition: the press was a room start, not a start of the whole home.
    expect([sendCommandCalls(hass).length, vacuumStartCalls(hass).length]).toEqual([1, 0]);
    return { hass, ...m };
  }

  it("AC-189: sends nothing on a second tap after a successful room start while docked", async () => {
    const { hass, root, card } = await roomStarted();
    await press(card, root);
    expect([sendCommandCalls(hass).length, vacuumStartCalls(hass).length]).toEqual([1, 0]);
  });

  it("AC-189: sends no vacuum.start for all rooms on a double tap after the room start", async () => {
    const { hass, root, card } = await roomStarted();
    startButton(root)?.click();
    startButton(root)?.click();
    await flush(card);
    expect(vacuumStartCalls(hass)).toHaveLength(0);
  });

  it("AC-189: keeps the button aria-disabled until the robot changes its state", async () => {
    const { root } = await roomStarted();
    expect(startButton(root)?.getAttribute("aria-disabled")).toBe("true");
  });

  it("AC-189: lets the user start again after the robot changed its state and returned to docked", async () => {
    const { hass, root, card, update } = await roomStarted();
    await update(withVacuumState(hass, "cleaning"));
    await update(withVacuumState(hass, "docked"));
    await flush(card);
    await press(card, root);
    expect(vacuumStartCalls(hass)).toHaveLength(1);
  });

  it("AC-181: shows no 'Keine Rückmeldung' 89 seconds after a room start without a state change", async () => {
    const { root, card } = await roomStarted();
    await vi.advanceTimersByTimeAsync(89_000);
    await settle(card);
    expect(controlsAlerts(root)).toBe("");
  });

  it("AC-90: shows 'Keine Rückmeldung' 90 seconds after a room start without a state change", async () => {
    const { root, card } = await roomStarted();
    await vi.advanceTimersByTimeAsync(90_000);
    await settle(card);
    expect(controlsAlerts(root)).toMatch(/keine Rückmeldung/i);
  });

  it("AC-181: shows no alert after a room start when the robot changes its state at 33 seconds", async () => {
    const { hass, root, card, update } = await roomStarted();
    await vi.advanceTimersByTimeAsync(33_000);
    await update(withVacuumState(hass, "cleaning"));
    await vi.advanceTimersByTimeAsync(120_000);
    await settle(card);
    expect(controlsAlerts(root)).toBe("");
  });

  it("AC-189: sends only one call for two taps while the room call is pending", async () => {
    const pending = deferred();
    const hass = hassForRooms({ sendCommand: () => pending.promise });
    const { root, card } = await mountCard(hass);
    await select(card, root, "Küche");
    startButton(root)?.click();
    startButton(root)?.click();
    await flush(card);
    expect(sendCommandCalls(hass)).toHaveLength(1);
  });

  it("AC-117: shows no second, general failure message in the controls when the room call fails", async () => {
    const { root } = await roomStarted(() => Promise.reject(new Error("invalid segment")));
    expect(controlsAlerts(root)).not.toMatch(/fehlgeschlagen/);
  });

  it("AC-117: frees the start button again after a failed room call", async () => {
    const { hass, root, card } = await roomStarted(() => Promise.reject(new Error("invalid")));
    await press(card, root);
    expect(sendCommandCalls(hass)).toHaveLength(2);
  });
});

describe("stop dialog only without a selection (AC-190, AC-119)", () => {
  const dialogOf = (root: ParentNode): HTMLDialogElement | undefined =>
    (queryAllDeep(root, "dialog") as HTMLDialogElement[]).find((d) => d.open);

  /** A stopped room run (vacuum idle, "Abgebrochen") with the room list of the run fixture. */
  async function stopped() {
    vi.setSystemTime(new Date((T + 110) * 1000));
    const hass = hassForRunCard(LIVE_HALLWAY, HISTORY_HALLWAY);
    const m = await mountCard(hass, { job_helper: JOB_ID });
    await flush(m.card);
    vi.setSystemTime(new Date((T + 121) * 1000));
    await m.update(withRunLive(hass, { vacuum: ["idle", T + 120], status: ["idle", T + 120] }));
    await flush(m.card);
    return { hass, ...m };
  }

  it("AC-190: opens the dialog without a selection after a stop", async () => {
    const { root, card } = await stopped();
    await press(card, root);
    expect(dialogOf(root)).toBeDefined();
  });

  it("AC-190: opens no dialog with a selection after a stop", async () => {
    const { root, card } = await stopped();
    (queryAllDeep(root, ".rooms .room-chip")[0] as HTMLElement | undefined)?.click();
    await flush(card);
    await press(card, root);
    expect(dialogOf(root)).toBeUndefined();
  });

  it("AC-190: starts the chosen rooms directly with a selection after a stop", async () => {
    const { hass, root, card } = await stopped();
    (queryAllDeep(root, ".rooms .room-chip")[0] as HTMLElement | undefined)?.click();
    await flush(card);
    await press(card, root);
    expect(sendCommandCalls(hass)).toHaveLength(1);
  });
});
