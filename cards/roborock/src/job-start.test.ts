import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import {
  hassForJob,
  JOB_ID,
  type JobHassOptions,
  setValueCalls,
  withJob,
  writtenValue,
} from "./job-fixtures";
import { withSelectedMap } from "./map-select-fixtures";
import { callOrder, HELPER_ID, vacuumStartCalls, withMode } from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import {
  deepText,
  filledAlerts,
  mountCard,
  openSettings,
  queryAllDeep,
  settle,
  startButton,
} from "./test-dom";

/*
 * Behaviour contract assumed by these tests (increment 11; AC-62 to AC-66, AC-117, AC-118, AC-41,
 * AC-114, AC-127, ADR 0006 decision 3 and F-5/F-6). Config and editor field are covered in
 * config.test.ts and editor-schema.test.ts. The ui-designer may refine the look, not this contract.
 * - Config `job_helper: input_text.<name>` enables sharing. Without it nothing is written and the
 *   start behaves exactly as in increments 10/10b.
 * - Order of a room start: (mode change confirmed, if cleaning_mode_helper) -> input_text.set_value
 *   {entity_id: <job_helper>, value: <format 1 text>} -> as soon as that call RESOLVED:
 *   vacuum.send_command app_segment_clean. Spec/ADR win over the task wording: the read back does
 *   NOT delay or repeat the start (AC-118: "weder verzögert noch wiederholt"; F-5).
 * - Text: "1|<map_flag>|<epoch seconds of the write>|<repeat>|<id>,<id>,..." (core/job-codec.ts).
 * - Fallback (start still happens, selection is reset after success as always, hint instead of
 *   blocking): a filled role="alert" inside `.rooms` (also when the selection is empty again) reads
 *     too long (text longer than min(max ?? 100, 255), nothing is written, AC-64):
 *       de "Auftrag kann nicht geteilt werden (Helfer zu kurz)", en "Job cannot be shared (helper too short)"
 *     set_value rejects (AC-66), the helper is missing/unavailable/unknown, or after the write the
 *     helper does not show exactly the written text within 5 s (AC-118):
 *       de "Auftrag konnte nicht geteilt werden", en "Job could not be shared"
 * - Read back: every hass update is compared with the written text; 5 s timer (fake time) starts
 *   when set_value resolved; match -> no hint; the timer is gone when the card is removed.
 * - Start fails (send_command rejects, AC-41/AC-117) after a successful write: the helper is
 *   cleared with input_text.set_value value "" (best effort, failure of that call changes nothing),
 *   the selection stays, `.rooms` shows "Raumreinigung konnte nicht gestartet werden". Nothing is
 *   cleared when nothing was written.
 * - Lifecycle: disconnect, other entity (setConfig), map change (AC-40) or a robot state that is no
 *   longer docked/idle (AC-127, "Start abgebrochen: Roboter ist nicht bereit") while set_value is
 *   pending -> app_segment_clean is never sent; a value that was written is cleared. While the write
 *   is pending both start buttons are aria-disabled="true"; a second press sends nothing.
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
type Mounted = Awaited<ReturnType<typeof mountJob>>;

const T0 = Math.floor(new Date("2026-12-22T12:00:00Z").getTime() / 1000);
const READBACK_MS = 5_000;
const MODE_WAIT_MS = 10_000;
const TOO_SHORT =
  /Auftrag kann nicht geteilt werden \(Helfer zu kurz\)|Job cannot be shared \(helper too short\)/i;
const NOT_SHARED = /Auftrag konnte nicht geteilt werden|Job could not be shared/i;
const START_FAILED =
  /Raumreinigung konnte nicht gestartet werden|Room cleaning could not be started/i;
const NOT_READY =
  /Start abgebrochen: Roboter ist nicht bereit|Start cancelled: robot is not ready/i;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

async function mountJob(options: JobHassOptions = {}, config: Record<string, unknown> = {}) {
  const hass = hassForJob(options);
  const mounted = await mountCard(hass, { job_helper: JOB_ID, ...config });
  await flush(mounted.card);
  return { hass, ...mounted };
}

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const isAriaDisabled = (el: Element | undefined): boolean =>
  el?.getAttribute("aria-disabled") === "true";

const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
const pressed = (root: ParentNode): string[] =>
  queryAllDeep(root, ".rooms .room-chip")
    .filter((c) => c.getAttribute("aria-pressed") === "true")
    .map((c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim());
const radio = (root: ParentNode, n: number): HTMLElement | undefined => {
  const group = queryAllDeep(root, '[role="radiogroup"]').find((g) =>
    /Wiederholungen|Repetitions/i.test(nameOf(g)),
  );
  return queryAllDeep(group ?? root, '[role="radio"]').find(
    (r) => (r.textContent ?? "").trim() === String(n),
  ) as HTMLElement | undefined;
};

const roomsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".rooms")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

async function selectRooms(m: Mounted, names: string[] = ["Küche"]): Promise<void> {
  for (const name of names) {
    chip(m.root, name)?.click();
    await flush(m.card);
  }
}

async function pressRoomStart(m: Mounted): Promise<void> {
  startButton(m.root)?.click();
  await flush(m.card);
}

async function startRooms(m: Mounted, names: string[] = ["Küche"]): Promise<void> {
  await selectRooms(m, names);
  await pressRoomStart(m);
}

/** Fields of a written text; the epoch is checked by range because time moves with the waits. */
function fields(value: string | undefined): string[] {
  return (value ?? "").split("|");
}
const writtenAt = (m: Mounted, index = 0): string | undefined => writtenValue(m.hass, index);

describe("the job is written before the room start (AC-65)", () => {
  it("AC-65: writes the plan of one room to the job helper", async () => {
    const m = await mountJob();
    await startRooms(m);
    const [version, flag, time, repeat, segments] = fields(writtenAt(m));
    expect([version, flag, repeat, segments]).toEqual(["1", "0", "1", "22"]);
    expect(Number(time)).toBeGreaterThanOrEqual(T0);
    expect(Number(time)).toBeLessThanOrEqual(T0 + 30);
  });

  it("AC-65: addresses the configured helper with input_text.set_value", async () => {
    const m = await mountJob();
    await startRooms(m);
    const call = setValueCalls(m.hass)[0];
    expect([call?.[0], call?.[1], (call?.[2] as { entity_id?: string })?.entity_id]).toEqual([
      "input_text",
      "set_value",
      JOB_ID,
    ]);
  });

  it("AC-65: writes the rooms in the chosen order with the chosen repetitions", async () => {
    const m = await mountJob();
    await selectRooms(m, ["Flur", "Küche"]);
    await openSettings(m.card);
    radio(m.root, 2)?.click();
    await flush(m.card);
    await pressRoomStart(m);
    const [, , , repeat, segments] = fields(writtenAt(m));
    expect([repeat, segments]).toEqual(["2", "19,22"]);
  });

  it("AC-65: writes exactly once per start", async () => {
    const m = await mountJob();
    await startRooms(m);
    await advance(m.card, READBACK_MS + 1_000);
    expect(setValueCalls(m.hass)).toHaveLength(1);
  });

  it("AC-65: calls input_text.set_value before app_segment_clean", async () => {
    const m = await mountJob();
    await startRooms(m);
    expect(callOrder(m.hass)).toEqual(["input_text.set_value", "vacuum.send_command"]);
  });

  it("AC-65: sends no app_segment_clean while the write call is pending", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-65: sends app_segment_clean exactly once after the write call returned", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    write.resolve({ context: {} });
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-118: does not wait for the read back before sending app_segment_clean", async () => {
    const m = await mountJob();
    await startRooms(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-65: sends the segments chosen, unchanged by the job", async () => {
    const m = await mountJob();
    await startRooms(m, ["Flur", "Küche"]);
    const data = sendCommandCalls(m.hass)[0]?.[2] as { params: { segments: number[] }[] };
    expect(data.params[0]?.segments).toEqual([19, 22]);
  });

  it("AC-41: resets the selection after a successful start with a job", async () => {
    const m = await mountJob();
    await startRooms(m);
    expect(pressed(m.root)).toEqual([]);
  });

  it("AC-167: sends no app_segment_clean when no room is chosen (whole home start)", async () => {
    const m = await mountJob();
    await pressRoomStart(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-185: starts the whole home with vacuum.start once when no room is chosen", async () => {
    const m = await mountJob();
    await pressRoomStart(m);
    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-65: writes one whole home job to the helper when no room is chosen", async () => {
    const m = await mountJob();
    await pressRoomStart(m);
    const [version, , , repeat, , marker] = fields(writtenAt(m));
    expect([setValueCalls(m.hass).length, version, repeat, marker]).toEqual([1, "1", "1", "h"]);
  });
});

describe("without a job helper the start is unchanged (AC-65)", () => {
  it("AC-65: writes nothing and starts once when no job_helper is configured", async () => {
    const hass = hassForJob();
    const m = { hass, ...(await mountCard(hass, {})) };
    await flush(m.card);
    await startRooms(m);
    expect([setValueCalls(hass).length, sendCommandCalls(hass).length]).toEqual([0, 1]);
  });

  it("AC-65: writes nothing and only calls vacuum.start without selection and job_helper", async () => {
    const hass = hassForJob();
    const m = { hass, ...(await mountCard(hass, {})) };
    await flush(m.card);
    await pressRoomStart(m);
    expect([setValueCalls(hass).length, vacuumStartCalls(hass).length]).toEqual([0, 1]);
  });

  it("AC-65: shows no sharing hint when no job_helper is configured", async () => {
    const hass = hassForJob();
    const m = { hass, ...(await mountCard(hass, {})) };
    await flush(m.card);
    await startRooms(m);
    expect(roomsAlerts(m.root)).not.toMatch(NOT_SHARED);
  });
});

describe("job helper and default mode (AC-113, AC-114)", () => {
  it("AC-113: orders mode change, job write and start", async () => {
    const m = await mountJob({}, { cleaning_mode_helper: HELPER_ID });
    await startRooms(m);
    await m.update(withMode(m.hass, "mop"));
    await flush(m.card);
    expect(callOrder(m.hass)).toEqual([
      "select.select_option",
      "input_text.set_value",
      "vacuum.send_command",
    ]);
  });

  it("AC-113: writes nothing before the select confirmed the mode", async () => {
    const m = await mountJob({}, { cleaning_mode_helper: HELPER_ID });
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: writes nothing when the mode was not confirmed within 10 seconds", async () => {
    const m = await mountJob({}, { cleaning_mode_helper: HELPER_ID });
    await startRooms(m);
    await advance(m.card, MODE_WAIT_MS + 1_000);
    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-114: writes nothing when the mode call is rejected", async () => {
    const m = await mountJob(
      { selectOption: () => Promise.reject(new Error("no")) },
      { cleaning_mode_helper: HELPER_ID },
    );
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-65: writes the job right away when the select already shows the mode", async () => {
    const m = await mountJob({ mode: "mop" }, { cleaning_mode_helper: HELPER_ID });
    await startRooms(m);
    expect(callOrder(m.hass)).toEqual(["input_text.set_value", "vacuum.send_command"]);
  });
});

describe("job too long for the helper (AC-64, AC-118)", () => {
  it("AC-118: writes nothing when the text exceeds the max of the helper", async () => {
    const m = await mountJob({ jobAttributes: { max: 10 } });
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-64: starts the cleaning anyway", async () => {
    const m = await mountJob({ jobAttributes: { max: 10 } });
    await startRooms(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-64: shows the hint that the job cannot be shared in `.rooms`", async () => {
    const m = await mountJob({ jobAttributes: { max: 10 } });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(TOO_SHORT);
  });

  it("AC-118: writes when the text is exactly as long as max", async () => {
    const m = await mountJob({ jobAttributes: { max: 17 + 2 } });
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(1);
  });

  it("AC-118: treats a helper without max as 100 characters (writes a short job)", async () => {
    const m = await mountJob({ jobAttributes: {} });
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(1);
  });

  it("AC-118: shows no hint for a job that fits", async () => {
    const m = await mountJob();
    await startRooms(m);
    await m.update(withJob(m.hass, writtenAt(m) ?? ""));
    expect(roomsAlerts(m.root)).not.toMatch(TOO_SHORT);
  });

  it("AC-117: clears nothing when a too long job was not written and the start fails", async () => {
    const m = await mountJob({
      jobAttributes: { max: 10 },
      sendCommand: () => Promise.reject(new Error("invalid segment")),
    });
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(0);
  });
});

describe("the write fails (AC-66)", () => {
  const failing = { setValue: () => Promise.reject(new Error("write failed")) };

  it("AC-66: starts the cleaning anyway", async () => {
    const m = await mountJob(failing);
    await startRooms(m);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it("AC-66: shows the hint that the job could not be shared in `.rooms`", async () => {
    const m = await mountJob(failing);
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-66: does not report the failed write as a failed start", async () => {
    const m = await mountJob(failing);
    await startRooms(m);
    expect(roomsAlerts(m.root)).not.toMatch(START_FAILED);
  });

  it("AC-66: starts once even when the read back timer runs out later", async () => {
    const m = await mountJob(failing);
    await startRooms(m);
    await advance(m.card, READBACK_MS + 1_000);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });

  it.each([
    ["missing", { job: null }],
    ["unavailable", { job: "unavailable" }],
    ["unknown", { job: "unknown" }],
  ])("AC-66: writes nothing and starts with the hint when the helper is %s", async (_n, opts) => {
    const m = await mountJob(opts);
    await startRooms(m);
    expect([setValueCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([0, 1]);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });
});

describe("read back of the helper (AC-118)", () => {
  it("AC-118: shows no hint when the helper shows the written text", async () => {
    const m = await mountJob();
    await startRooms(m);
    await m.update(withJob(m.hass, writtenAt(m) ?? ""));
    await advance(m.card, READBACK_MS + 1_000);
    expect(roomsAlerts(m.root)).not.toMatch(NOT_SHARED);
  });

  it("AC-118: shows no hint before the 5 seconds are over", async () => {
    const m = await mountJob();
    await startRooms(m);
    await advance(m.card, READBACK_MS - 100);
    expect(roomsAlerts(m.root)).not.toMatch(NOT_SHARED);
  });

  it("AC-118: shows the hint when the helper still shows the old text after 5 seconds", async () => {
    const m = await mountJob({ job: "old" });
    await startRooms(m);
    await advance(m.card, READBACK_MS + 100);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-118: shows the hint when the helper shows a different text after 5 seconds", async () => {
    const m = await mountJob();
    await startRooms(m);
    await m.update(withJob(m.hass, "1|0|1|1|99"));
    await advance(m.card, READBACK_MS + 100);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-118: accepts the written text when it arrives just before the limit", async () => {
    const m = await mountJob();
    await startRooms(m);
    await advance(m.card, READBACK_MS - 500);
    await m.update(withJob(m.hass, writtenAt(m) ?? ""));
    await advance(m.card, 1_000);
    expect(roomsAlerts(m.root)).not.toMatch(NOT_SHARED);
  });

  it("AC-118: neither repeats the write nor the start when the read back fails", async () => {
    const m = await mountJob();
    await startRooms(m);
    await advance(m.card, READBACK_MS + 1_000);
    expect([setValueCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([1, 1]);
  });

  it("AC-118: leaves no timer behind when the card is removed during the read back", async () => {
    const m = await mountJob();
    const before = vi.getTimerCount();
    await startRooms(m);
    m.card.remove();
    await flush(m.card);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
  });
});

describe("the start fails after the job was written (AC-41, AC-117)", () => {
  const rejecting = { sendCommand: () => Promise.reject(new Error("invalid segment")) };

  it("AC-117: clears the helper with an empty text", async () => {
    const m = await mountJob(rejecting);
    await startRooms(m);
    expect(setValueCalls(m.hass).map((c) => (c[2] as { value: string }).value)).toEqual([
      writtenAt(m),
      "",
    ]);
  });

  it("AC-117: clears the same helper", async () => {
    const m = await mountJob(rejecting);
    await startRooms(m);
    expect((setValueCalls(m.hass)[1]?.[2] as { entity_id?: string })?.entity_id).toBe(JOB_ID);
  });

  it("AC-117: clears the helper after the failed start, not before", async () => {
    const m = await mountJob(rejecting);
    await startRooms(m);
    expect(callOrder(m.hass)).toEqual([
      "input_text.set_value",
      "vacuum.send_command",
      "input_text.set_value",
    ]);
  });

  it("AC-41: keeps the selection after the failed start", async () => {
    const m = await mountJob(rejecting);
    await startRooms(m);
    expect(pressed(m.root)).toEqual(["Küche"]);
  });

  it("AC-117: shows that the room cleaning could not be started", async () => {
    const m = await mountJob(rejecting);
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(START_FAILED);
  });

  it("AC-117: still shows the start error when clearing the helper fails", async () => {
    let calls = 0;
    const m = await mountJob({
      ...rejecting,
      setValue: () => (++calls === 1 ? Promise.resolve({}) : Promise.reject(new Error("no"))),
    });
    await startRooms(m);
    expect(roomsAlerts(m.root)).toMatch(START_FAILED);
  });

  it("AC-117: does not clear when the write failed", async () => {
    const m = await mountJob({
      ...rejecting,
      setValue: () => Promise.reject(new Error("no")),
    });
    await startRooms(m);
    expect(setValueCalls(m.hass)).toHaveLength(1);
  });

  it("AC-117: clears nothing without a configured job helper", async () => {
    const hass = hassForJob(rejecting);
    const m = { hass, ...(await mountCard(hass, {})) };
    await flush(m.card);
    await startRooms(m);
    expect(setValueCalls(hass)).toHaveLength(0);
  });

  it("AC-41: allows a new start after the failure and writes the job again", async () => {
    let fail = true;
    const m = await mountJob({
      sendCommand: () => (fail ? Promise.reject(new Error("x")) : Promise.resolve({})),
    });
    await startRooms(m);
    fail = false;
    await pressRoomStart(m);
    expect(setValueCalls(m.hass).map((c) => (c[2] as { value: string }).value)).toEqual([
      writtenAt(m),
      "",
      writtenAt(m, 2),
    ]);
  });

  it("AC-41: does not clear the helper after a successful start", async () => {
    const m = await mountJob();
    await startRooms(m);
    await advance(m.card, READBACK_MS + 1_000);
    expect(setValueCalls(m.hass)).toHaveLength(1);
  });
});

describe("lifecycle of a start with a pending write", () => {
  it("AC-65: sends no start after the card was removed while the write was pending", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    m.card.remove();
    write.resolve({ context: {} });
    await advance(m.card, READBACK_MS + 1_000);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-117: clears the helper when the card was removed after the write landed", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    m.card.remove();
    write.resolve({ context: {} });
    await flush(m.card);
    expect(setValueCalls(m.hass).map((c) => (c[2] as { value: string }).value)).toEqual([
      writtenAt(m),
      "",
    ]);
  });

  it("AC-65: sends no start for the old vacuum after setConfig with another entity", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    const vacuum = m.hass.states["vacuum.robert"];
    if (!vacuum) throw new Error("fixture: vacuum.robert missing");
    await m.update({
      ...m.hass,
      states: { ...m.hass.states, "vacuum.other": { ...vacuum, entity_id: "vacuum.other" } },
    } as typeof m.hass);
    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other", job_helper: JOB_ID });
    await flush(m.card);
    write.resolve({ context: {} });
    await flush(m.card);
    expect([sendCommandCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 0]);
  });

  it("AC-40: sends no start after a map change while the write was pending", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise, options: ["Map 0", "Map 1"] });
    await startRooms(m);
    await m.update(withSelectedMap(m.hass, "Map 1"));
    write.resolve({ context: {} });
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: sends no start when the robot began cleaning while the write was pending", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    await m.update(withVacuumState(m.hass, "cleaning"));
    write.resolve({ context: {} });
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: reports the cancelled start in `.rooms`", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    await m.update(withVacuumState(m.hass, "paused"));
    write.resolve({ context: {} });
    await flush(m.card);
    expect(roomsAlerts(m.root)).toMatch(NOT_READY);
  });

  it("AC-127: keeps the selection and clears the written job when the start was cancelled", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    await m.update(withVacuumState(m.hass, "error"));
    write.resolve({ context: {} });
    await flush(m.card);
    expect(pressed(m.root)).toEqual(["Küche"]);
    expect(setValueCalls(m.hass).map((c) => (c[2] as { value: string }).value)).toEqual([
      writtenAt(m),
      "",
    ]);
  });

  it("AC-113: locks the one start button while the write is pending", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    expect(isAriaDisabled(startButton(m.root))).toBe(true);
  });

  it("AC-113: a second press on the start button while the write is pending sends no vacuum.start", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    startButton(m.root)?.click();
    await flush(m.card);
    write.resolve({ context: {} });
    await flush(m.card);
    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-113: a second press on the start button writes and starts only once", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    startButton(m.root)?.click();
    await flush(m.card);
    write.resolve({ context: {} });
    await flush(m.card);
    expect([setValueCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([1, 1]);
  });

  it("AC-189: unlocks the start button when the robot changed its state after the job start", async () => {
    const m = await mountJob();
    await startRooms(m);
    await m.update(withVacuumState(m.hass, "cleaning"));
    await m.update(withVacuumState(m.hass, "docked"));
    await advance(m.card, READBACK_MS + 1_000);
    expect(isAriaDisabled(startButton(m.root))).toBe(false);
  });

  it("AC-113: unlocks the start button after a failed start with a job", async () => {
    const m = await mountJob({ sendCommand: () => Promise.reject(new Error("x")) });
    await startRooms(m);
    expect(isAriaDisabled(startButton(m.root))).toBe(false);
  });
});
