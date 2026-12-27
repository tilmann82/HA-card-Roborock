import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import { hassForJob, JOB_ID } from "./job-fixtures";
import { HELPER_ID, hassForMode } from "./mode-fixtures";
import { hassForRooms } from "./rooms-fixtures";
import {
  deepText,
  describedBy,
  filledAlerts,
  groupName,
  mountCard,
  openSettings,
  queryAllDeep,
  settle,
  startButton,
  startMessages,
} from "./test-dom";

/*
 * Increment 16b (ADR 0006 X-1, "Meldungen"; AC-192, AC-193; design brief sections 1 and 4):
 * - Every message and lock hint of the start (AC-114, AC-115, AC-117, AC-124, AC-127, AC-132, AC-187)
 *   stands at the one start button in `.controls`, readable with the settings closed, and is linked to
 *   the button by aria-describedby. Order of the ids: the hint line first, then the message.
 * - The start failure of the room call keeps its "Neu laden" action and leaves the room area.
 * - AC-193: without a selection the repeats stay, with the note "Wiederholungen gelten nur für
 *   ausgewählte Räume" linked to the group by aria-describedby; with a selection the note is gone.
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

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const FAILURE_DE = /Raumreinigung konnte nicht gestartet werden/;
const SET_FAILED = /Reinigungsmodus konnte nicht gesetzt werden/;
const NOTICE = /Standard-Reinigungsmodus nicht verfügbar/;
const NOT_SHARED = /Auftrag kann nicht geteilt werden/;
const REPEAT_NOTE_DE = "Wiederholungen gelten nur für ausgewählte Räume";
const REPEAT_NOTE_EN = "Repeats apply to selected rooms only";

const text = (el: Element | undefined): string =>
  (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => text(c.querySelector(".room-chip-name") ?? undefined) === name,
  ) as HTMLElement | undefined;
const describedText = (root: ParentNode): string =>
  describedBy(startButton(root))
    .map((el) => deepText(el))
    .join(" | ");

async function tap(card: CardRef, el: HTMLElement | undefined): Promise<void> {
  el?.click();
  await flush(card);
}

async function startKitchen(card: CardRef, root: ParentNode): Promise<void> {
  await tap(card, chip(root, "Küche"));
  await tap(card, startButton(root));
}

async function failedRoomStart(language = "de") {
  const hass = hassForRooms({
    language,
    sendCommand: () => Promise.reject(new Error("invalid segment")),
  });
  const m = await mountCard(hass);
  await startKitchen(m.card, m.root);
  return { hass, ...m };
}

describe("the failed room start stands at the start button (AC-117, AC-192)", () => {
  it("AC-192: shows the failure in an alert inside the controls", async () => {
    const { root } = await failedRoomStart();
    const controls = queryAllDeep(root, ".controls")[0] ?? root;
    expect(filledAlerts(controls).map((a) => deepText(a))).toEqual([
      expect.stringMatching(FAILURE_DE),
    ]);
  });

  it("AC-192: shows no failure in the room area any more", async () => {
    const { root } = await failedRoomStart();
    const rooms = queryAllDeep(root, ".rooms")[0] ?? root;
    expect(deepText(rooms)).not.toMatch(FAILURE_DE);
  });

  it("AC-192: has no alert with a message in the room area", async () => {
    const { root } = await failedRoomStart();
    const rooms = queryAllDeep(root, ".rooms")[0] ?? root;
    expect(filledAlerts(rooms)).toEqual([]);
  });

  it("AC-192: keeps the action 'Neu laden' inside the alert at the button", async () => {
    const { root } = await failedRoomStart();
    const alert = filledAlerts(queryAllDeep(root, ".controls")[0] ?? root)[0];
    const reload = alert === undefined ? [] : queryAllDeep(alert, "button").map((b) => text(b));
    expect(reload).toEqual(["Neu laden"]);
  });

  it("AC-192: names the failure for the button by aria-describedby", async () => {
    const { root } = await failedRoomStart();
    expect(describedText(root)).toMatch(FAILURE_DE);
  });

  it("AC-192: names the failure in English", async () => {
    const { root } = await failedRoomStart("en");
    expect(startMessages(root)).toMatch(/Room cleaning could not be started/);
  });

  it("AC-192: drops the link to the message when the failure is gone", async () => {
    const { root, card } = await failedRoomStart();
    await tap(card, chip(root, "Flur"));
    expect(describedText(root)).not.toMatch(FAILURE_DE);
  });

  it("AC-192: points aria-describedby only at existing elements", async () => {
    const { root } = await failedRoomStart();
    const ids = (startButton(root)?.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    expect(describedBy(startButton(root))).toHaveLength(ids.length);
  });
});

describe("other messages of the start stand at the button (AC-192)", () => {
  it("AC-114, AC-192: links the mode error of the room start to the button", async () => {
    const hass = hassForMode({ selectOption: () => Promise.reject(new Error("denied")) });
    const { root, card } = await mountCard(hass, { cleaning_mode_helper: HELPER_ID });
    await startKitchen(card, root);
    expect(describedText(root)).toMatch(SET_FAILED);
  });

  it("AC-114, AC-192: links the mode error of the whole-home start to the button", async () => {
    const hass = hassForMode({ selectOption: () => Promise.reject(new Error("denied")) });
    const { root, card } = await mountCard(hass, { cleaning_mode_helper: HELPER_ID });
    await tap(card, startButton(root));
    expect(describedText(root)).toMatch(SET_FAILED);
  });

  it("AC-115, AC-192: shows the note for an unavailable helper in the controls", async () => {
    const { root } = await mountCard(hassForMode({ helper: "unavailable" }), {
      cleaning_mode_helper: HELPER_ID,
    });
    const controls = queryAllDeep(root, ".controls")[0] ?? root;
    expect(deepText(controls)).toMatch(NOTICE);
  });

  it("AC-115, AC-192: links the note for an unavailable helper to the button", async () => {
    const { root } = await mountCard(hassForMode({ helper: "unavailable" }), {
      cleaning_mode_helper: HELPER_ID,
    });
    expect(describedText(root)).toMatch(NOTICE);
  });

  it("AC-115, AC-192: shows the note no longer in the room area", async () => {
    const { root } = await mountCard(hassForMode({ helper: "unavailable" }), {
      cleaning_mode_helper: HELPER_ID,
    });
    expect(queryAllDeep(root, ".rooms .rooms-mode-notice")).toHaveLength(0);
  });

  it("AC-64, AC-192: links the hint that the job cannot be shared to the button", async () => {
    const hass = hassForJob({ jobAttributes: { max: 10 } });
    const { root, card } = await mountCard(hass, { job_helper: JOB_ID });
    await startKitchen(card, root);
    expect(describedText(root)).toMatch(NOT_SHARED);
  });

  it("AC-187, AC-192: links the failure of the resume after the hint line", async () => {
    const hass = hassForMode({
      vacuum_state: "paused",
      status: "paused",
      vacuumStart: () => Promise.reject(new Error("denied")),
    });
    const { root, card } = await mountCard(hass);
    await startKitchen(card, root);
    expect(describedBy(startButton(root)).map((el) => deepText(el))).toEqual([
      "Auswahl gilt ab dem nächsten Start",
      expect.stringMatching(/fehlgeschlagen/),
    ]);
  });

  it("AC-124, AC-192: keeps the lock hint as the first linked text", async () => {
    const { root, card } = await mountCard(hassForRooms({ vacuum_state: "cleaning" }));
    await tap(card, chip(root, "Küche"));
    expect(describedBy(startButton(root)).map((el) => deepText(el))).toEqual(["Läuft bereits"]);
  });
});

describe("repeats without a selection (AC-193)", () => {
  const group = (root: ParentNode): HTMLElement | undefined =>
    queryAllDeep(root, '.rooms-settings [role="radiogroup"]').find((g) =>
      /Wiederholungen|Repetitions/i.test(groupName(g)),
    ) as HTMLElement | undefined;
  const radio = (root: ParentNode, n: number): HTMLElement | undefined =>
    queryAllDeep(group(root) ?? root, '[role="radio"]').find((r) => text(r) === String(n)) as
      | HTMLElement
      | undefined;
  const noteOf = (root: ParentNode): string =>
    describedBy(group(root))
      .map((el) => deepText(el))
      .join(" ");
  const checked = (root: ParentNode): string[] =>
    queryAllDeep(group(root) ?? root, '[role="radio"][aria-checked="true"]').map((r) => text(r));

  it("AC-193: notes that the repeats apply to selected rooms only, linked to the group", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    expect(noteOf(root)).toBe(REPEAT_NOTE_DE);
  });

  it("AC-193: says the note in English", async () => {
    const { root, card } = await mountCard(hassForRooms({ language: "en" }));
    await openSettings(card);
    expect(noteOf(root)).toBe(REPEAT_NOTE_EN);
  });

  it("AC-193: shows the note as visible text in the settings area", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    expect(deepText(queryAllDeep(root, ".rooms-settings")[0] ?? root)).toContain(REPEAT_NOTE_DE);
  });

  it("AC-193: shows no note once a room is chosen", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    await tap(card, chip(root, "Küche"));
    expect(deepText(queryAllDeep(root, ".rooms-settings")[0] ?? root)).not.toContain(
      REPEAT_NOTE_DE,
    );
  });

  it("AC-193: links nothing to the group once a room is chosen", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    await tap(card, chip(root, "Küche"));
    expect(noteOf(root)).toBe("");
  });

  it("AC-193: shows the note again when the last room is deselected", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    await tap(card, chip(root, "Küche"));
    await tap(card, chip(root, "Küche"));
    expect(noteOf(root)).toBe(REPEAT_NOTE_DE);
  });

  it("AC-193: lets the user pick a repeat without a selection and keeps the value", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    await tap(card, radio(root, 3));
    expect(checked(root)).toEqual(["3"]);
  });

  it("AC-193: keeps the repeat value after the whole-home start without a selection", async () => {
    const { root, card } = await mountCard(hassForRooms());
    await openSettings(card);
    await tap(card, radio(root, 2));
    await tap(card, startButton(root));
    expect(checked(root)).toEqual(["2"]);
  });
});
