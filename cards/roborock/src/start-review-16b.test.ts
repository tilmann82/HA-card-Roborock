import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { hassForJob, JOB_ID } from "./job-fixtures";
import { HELPER_ID, hassForMode, vacuumStartCalls } from "./mode-fixtures";
import { keyedResponse, SPIKE_MAPS, sendCommandCalls } from "./rooms-fixtures";
import {
  deepText,
  describedBy,
  mountCard,
  queryAllDeep,
  settle,
  startButton,
  startMessages,
} from "./test-dom";

/*
 * Review of increment 16b, round 1:
 * - A hint or mode error of a room start that stays on purpose must not stand at the button (or in
 *   aria-describedby) of the next start: whole-home start, resume (AC-64, AC-66, AC-114, AC-118).
 * - startFailed (failed room call) must not hide the own failure of the next start (AC-117, AC-192).
 * - The spinner and aria-busy end with the 90 s limit while the button stays locked (AC-189, AC-181).
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];

const NOT_SHARED = /Auftrag konnte nicht geteilt werden/;
const SET_FAILED = /Reinigungsmodus konnte nicht gesetzt werden/;
const ROOM_FAILURE = /Raumreinigung konnte nicht gestartet werden/;
const NO_RESPONSE = /Keine Rückmeldung/;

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
const described = (root: ParentNode): string =>
  describedBy(startButton(root))
    .map((el) => deepText(el))
    .join(" | ");

async function tap(card: CardRef, el: HTMLElement | undefined): Promise<void> {
  el?.click();
  await flush(card);
}

/**
 * A room start whose job could not be written: the start goes out, the hint "Auftrag konnte nicht
 * geteilt werden" stays after the selection is gone (AC-64). The next write succeeds.
 */
async function roomStartWithJobHint() {
  let writes = 0;
  const hass = hassForJob({
    setValue: () => (writes++ === 0 ? Promise.reject(new Error("denied")) : Promise.resolve({})),
  });
  const m = await mountCard(hass, { job_helper: JOB_ID });
  await flush(m.card);
  await tap(m.card, chip(m.root, "Küche"));
  await tap(m.card, startButton(m.root));
  // Precondition: the room start went out and its hint stands at the button.
  expect(sendCommandCalls(hass)).toHaveLength(1);
  expect(described(m.root)).toMatch(NOT_SHARED);
  return { hass, ...m };
}

describe("a hint of the room start does not outlive the next start (AC-64, AC-118)", () => {
  it("AC-64: shows no job hint at the button after the whole-home start", async () => {
    const { hass, root, card, update } = await roomStartWithJobHint();
    await update(withVacuumState(hass, "cleaning"));
    await update(withVacuumState(hass, "docked"));
    await flush(card);
    await tap(card, startButton(root));
    expect(vacuumStartCalls(hass)).toHaveLength(1); // precondition: the whole-home start went out
    expect(startMessages(root)).not.toMatch(NOT_SHARED);
  });

  it("AC-64: does not link the job hint to the button after the whole-home start", async () => {
    const { hass, root, card, update } = await roomStartWithJobHint();
    await update(withVacuumState(hass, "cleaning"));
    await update(withVacuumState(hass, "docked"));
    await flush(card);
    await tap(card, startButton(root));
    expect(described(root)).not.toMatch(NOT_SHARED);
  });

  it("AC-64: shows no job hint at the button after the resume", async () => {
    const { hass, root, card, update } = await roomStartWithJobHint();
    await update(withVacuumState(hass, "paused"));
    await flush(card);
    await tap(card, startButton(root));
    expect(vacuumStartCalls(hass)).toHaveLength(1); // precondition: the resume went out
    expect(described(root)).not.toMatch(NOT_SHARED);
  });
});

describe("a mode error of the room start does not outlive the next start (AC-114)", () => {
  it("AC-114: drops the mode error of the room start when the resume is pressed", async () => {
    const hass = hassForMode({ selectOption: () => Promise.reject(new Error("denied")) });
    const m = await mountCard(hass, { cleaning_mode_helper: HELPER_ID });
    await tap(m.card, chip(m.root, "Küche"));
    await tap(m.card, startButton(m.root));
    expect(described(m.root)).toMatch(SET_FAILED); // precondition: the error stands at the button
    await m.update(withVacuumState(hass, "paused"));
    await flush(m.card);
    await tap(m.card, startButton(m.root));
    expect(vacuumStartCalls(hass)).toHaveLength(1); // precondition: the resume went out
    expect(described(m.root)).not.toMatch(SET_FAILED);
  });
});

describe("the failure of a room call does not hide the failure of the next start (AC-117, AC-192)", () => {
  it("AC-192: shows the own failure of the resume, not the old room failure", async () => {
    const hass = hassForMode({
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      vacuumStart: () => Promise.reject(new Error("denied")),
    });
    const m = await mountCard(hass);
    await tap(m.card, chip(m.root, "Küche"));
    await tap(m.card, startButton(m.root));
    expect(startMessages(m.root)).toMatch(ROOM_FAILURE); // precondition: the room call failed
    await m.update(withVacuumState(hass, "paused"));
    await flush(m.card);
    await tap(m.card, startButton(m.root));
    expect(vacuumStartCalls(hass)).toHaveLength(1); // precondition: the resume went out
    expect(startMessages(m.root)).toMatch(/fehlgeschlagen/);
  });

  it("AC-192: shows no room failure after the failed resume", async () => {
    const hass = hassForMode({
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      vacuumStart: () => Promise.reject(new Error("denied")),
    });
    const m = await mountCard(hass);
    await tap(m.card, chip(m.root, "Küche"));
    await tap(m.card, startButton(m.root));
    await m.update(withVacuumState(hass, "paused"));
    await flush(m.card);
    await tap(m.card, startButton(m.root));
    expect(startMessages(m.root)).not.toMatch(ROOM_FAILURE);
  });

  it("AC-191, AC-192: shows the own failure of the whole-home start when the list failed to reload", async () => {
    let maps = 0;
    const hass = hassForMode({
      getMaps: () =>
        maps++ === 0
          ? Promise.resolve(keyedResponse(SPIKE_MAPS))
          : Promise.reject(new Error("offline")),
      sendCommand: () => Promise.reject(new Error("invalid segment")),
      vacuumStart: () => Promise.reject(new Error("denied")),
    });
    const m = await mountCard(hass);
    await tap(m.card, chip(m.root, "Küche"));
    await tap(m.card, startButton(m.root));
    expect(startMessages(m.root)).toMatch(ROOM_FAILURE); // precondition: the room call failed
    const reloadButton = queryAllDeep(m.root, ".controls button").find(
      (b) => text(b) === "Neu laden",
    ) as HTMLElement | undefined;
    await tap(m.card, reloadButton);
    await vi.advanceTimersByTimeAsync(0);
    await settle(m.card);
    // Precondition: without a loaded list the button starts the whole home (AC-191).
    expect(text(startButton(m.root))).toBe("Alle Räume reinigen");
    await tap(m.card, startButton(m.root));
    expect(vacuumStartCalls(hass)).toHaveLength(1);
    expect(startMessages(m.root)).not.toMatch(ROOM_FAILURE);
  });
});

describe("spinner and aria-busy end with the 90 s limit, the lock stays (AC-189)", () => {
  async function hangingWholeHome() {
    const hanging = deferred();
    const hass = hassForMode({ vacuumStart: () => hanging.promise });
    const m = await mountCard(hass);
    await tap(m.card, startButton(m.root));
    expect(vacuumStartCalls(hass)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(90_000);
    await settle(m.card);
    return { hass, ...m };
  }

  it("AC-189: shows 'Keine Rückmeldung' after 90 s of a hanging call (precondition)", async () => {
    const { root } = await hangingWholeHome();
    expect(startMessages(root)).toMatch(NO_RESPONSE);
  });

  it("AC-189: ends aria-busy on the start button after 90 s", async () => {
    const { root } = await hangingWholeHome();
    expect(startButton(root)?.getAttribute("aria-busy")).toBeNull();
  });

  it("AC-189: shows no spinner in the start button after 90 s", async () => {
    const { root } = await hangingWholeHome();
    expect(startButton(root)?.querySelector(".spinner")).toBeNull();
  });

  it("AC-189: keeps the start button aria-disabled after 90 s", async () => {
    const { root } = await hangingWholeHome();
    expect(startButton(root)?.getAttribute("aria-disabled")).toBe("true");
  });

  it("AC-189: sends no second start on a press after 90 s", async () => {
    const { hass, root, card } = await hangingWholeHome();
    await tap(card, startButton(root));
    expect(vacuumStartCalls(hass)).toHaveLength(1);
  });

  it("AC-189: keeps the room chips locked after 90 s", async () => {
    const { root } = await hangingWholeHome();
    expect(chips(root).map((c) => c.getAttribute("aria-disabled"))).toEqual(
      chips(root).map(() => "true"),
    );
  });
});
