import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { JOB_ID, setValueCalls, withJob, writtenValue } from "./job-fixtures";
import { withSelectedMap } from "./map-select-fixtures";
import { callOrder, HELPER_ID, vacuumStartCalls, withMode } from "./mode-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import {
  DOCKED_AT,
  HISTORY_DOCKED,
  HISTORY_IDLE,
  hassForRunCard,
  LIVE_DOCKED,
  LIVE_IDLE,
} from "./run-card-fixtures";
import type { History, Live } from "./run-fixtures";
import { byRole, deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Card after increment 14q (ADR 0006 addendum v0.3.3, W-3; AC-167 to AC-169, AC-171, AC-127, AC-113,
 * AC-116, AC-117, AC-14): "Start" without a room selection (robot docked or idle, no stopped room
 * plan) writes a whole home job and then calls vacuum.start exactly once.
 * - Order: (mode change confirmed, if cleaning_mode_helper) -> input_text.set_value {entity_id: job
 *   helper, value: "1|<map_flag>|<now>|1|<all room ids ascending>|h"} -> readiness checked again ->
 *   vacuum.start (once, no app_segment_clean) -> run controller `launch`: the job area shows every
 *   room of the selected map as "offen" (waiting state, AC-147).
 * - Mode failure or a robot that is no longer ready: nothing written (AC-171); not ready after the
 *   write: no vacuum.start, helper emptied, alert "Start abgebrochen" in `.controls` (AC-127).
 * - vacuum.start rejected: helper emptied (AC-117), no waiting state (AC-169).
 * - Write rejected (AC-66): the start still happens, hint "Auftrag konnte nicht geteilt werden" in
 *   `.controls`, the waiting state still shows the rooms (this device only).
 * Not covered: no helper, helper too short or unavailable, room list not loaded (14r), stop dialog
 * (14r), look of the marking (14s). Rooms are those of run-card-fixtures (ids 16, 17, 18, 19, 22).
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date((DOCKED_AT + 60) * 1000));
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type Mounted = Awaited<ReturnType<typeof mountWhole>>;

const ALL_IDS = "16,17,18,19,22";
const ALL_OPEN = [
  "Bathroom, offen",
  "Dining room, offen",
  "Guest room, offen",
  "Hallway, offen",
  "Kitchen, offen",
];
const NOT_SHARED = /Auftrag konnte nicht geteilt werden|Job could not be shared/i;
const NOT_READY =
  /Start abgebrochen: Roboter ist nicht bereit|Start cancelled: robot is not ready/i;

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

interface Setup {
  live?: Live;
  history?: History;
  options?: Parameters<typeof hassForRunCard>[2];
  config?: Record<string, unknown>;
}

async function mountWhole({
  live = LIVE_DOCKED,
  history = HISTORY_DOCKED,
  options = {},
  config = {},
}: Setup = {}) {
  const hass = hassForRunCard(live, history, options);
  const mounted = await mountCard(hass, { job_helper: JOB_ID, ...config });
  await flush(mounted.card);
  return { hass, ...mounted };
}

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const controlStart = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".controls button").find((b) => /^start/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;

async function pressStart(m: Mounted): Promise<void> {
  controlStart(m.root)?.click();
  await flush(m.card);
}

const region = (root: ParentNode): Element | undefined =>
  byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
const rowLabels = (root: ParentNode): string[] => {
  const area = region(root);
  return area
    ? queryAllDeep(area, "li")
        .map((li) => (li.getAttribute("aria-label") ?? "").split(", ").slice(0, 2).join(", "))
        .sort()
    : [];
};
const controlsText = (root: ParentNode): string =>
  deepText(queryAllDeep(root, ".controls")[0] ?? root);
const controlsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".controls")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

describe("Start without selection writes the whole home job (AC-167)", () => {
  it("AC-167: writes all rooms of the selected map, ascending, marked as whole home", async () => {
    const m = await mountWhole();

    await pressStart(m);

    const fields = (writtenValue(m.hass) ?? "").split("|");
    expect([fields[0], fields[1], fields[3], fields[4], fields[5]]).toEqual([
      "1",
      "0",
      "1",
      ALL_IDS,
      "h",
    ]);
  });

  it("AC-167: the start time of the written job is the moment of the press", async () => {
    const m = await mountWhole();
    const now = Math.floor(Date.now() / 1000);

    await pressStart(m);

    const time = Number((writtenValue(m.hass) ?? "").split("|")[2]);
    expect([time >= now, time <= now + 30]).toEqual([true, true]);
  });

  it("AC-167: addresses the configured job helper with input_text.set_value", async () => {
    const m = await mountWhole();

    await pressStart(m);

    const call = setValueCalls(m.hass)[0];
    expect([call?.[0], call?.[1], (call?.[2] as { entity_id?: string })?.entity_id]).toEqual([
      "input_text",
      "set_value",
      JOB_ID,
    ]);
  });

  it("AC-167: writes exactly once per start", async () => {
    const m = await mountWhole();

    await pressStart(m);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(setValueCalls(m.hass)).toHaveLength(1);
  });

  it("AC-167: starts an idle robot the same way", async () => {
    const m = await mountWhole({ live: LIVE_IDLE, history: HISTORY_IDLE });

    await pressStart(m);

    expect((writtenValue(m.hass) ?? "").split("|")[4]).toBe(ALL_IDS);
  });

  it("AC-167: calls vacuum.start exactly once", async () => {
    const m = await mountWhole();

    await pressStart(m);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-167: sends no room cleaning command", async () => {
    const m = await mountWhole();

    await pressStart(m);

    expect(sendCommandCalls(m.hass)).toHaveLength(0);
  });

  it("AC-167: writes the job before vacuum.start", async () => {
    const m = await mountWhole();

    await pressStart(m);

    expect(callOrder(m.hass)).toEqual(["input_text.set_value", "vacuum.start"]);
  });

  it("AC-167: sends no vacuum.start while the write call is pending", async () => {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });

    await pressStart(m);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-167: sends vacuum.start when the pending write call returns", async () => {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);

    write.resolve({ context: {} });
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });
});

describe("the default mode comes first (AC-113, AC-116, AC-167)", () => {
  const withModeHelper = { config: { cleaning_mode_helper: HELPER_ID } };

  it("AC-113: writes nothing and starts nothing until the select shows the mode", async () => {
    const m = await mountWhole(withModeHelper);

    await pressStart(m);

    expect(callOrder(m.hass)).toEqual(["select.select_option"]);
  });

  it("AC-116: sets the mode, then writes the job, then calls vacuum.start", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    await m.update(withMode(m.hass, "mop"));
    await flush(m.card);

    expect(callOrder(m.hass)).toEqual([
      "select.select_option",
      "input_text.set_value",
      "vacuum.start",
    ]);
  });

  it("AC-171: writes no job when setting the mode fails", async () => {
    const m = await mountWhole({
      ...withModeHelper,
      options: { selectOption: () => Promise.reject(new Error("boom")) },
    });

    await pressStart(m);

    expect(setValueCalls(m.hass)).toHaveLength(0);
  });

  it("AC-171: calls no vacuum.start when setting the mode fails", async () => {
    const m = await mountWhole({
      ...withModeHelper,
      options: { selectOption: () => Promise.reject(new Error("boom")) },
    });

    await pressStart(m);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-171: writes no job when the robot is no longer ready once the mode is confirmed", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    await m.update(withVacuumState(withMode(m.hass, "mop"), "cleaning"));
    await flush(m.card);

    expect([setValueCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([0, 0]);
  });
});

describe("the waiting state after the start call (AC-169)", () => {
  it("AC-169: shows all rooms of the map as open after vacuum.start returned", async () => {
    const m = await mountWhole();

    await pressStart(m);

    expect(rowLabels(m.root)).toEqual(ALL_OPEN);
  });

  it("AC-169: shows no waiting state while vacuum.start is still pending", async () => {
    const slow = deferred();
    const m = await mountWhole({ options: { vacuumStart: () => slow.promise } });

    await pressStart(m);

    expect(rowLabels(m.root)).toEqual([]);
  });

  it("AC-169: shows the waiting state when the pending vacuum.start returns", async () => {
    const slow = deferred();
    const m = await mountWhole({ options: { vacuumStart: () => slow.promise } });
    await pressStart(m);

    slow.resolve({ context: {} });
    await flush(m.card);

    expect(rowLabels(m.root)).toEqual(ALL_OPEN);
  });

  it("AC-169: the job area is unchanged when vacuum.start is rejected", async () => {
    const m = await mountWhole({ options: { vacuumStart: () => Promise.reject(new Error("x")) } });

    await pressStart(m);

    expect(rowLabels(m.root)).toEqual([]);
  });

  it("AC-117: empties the job helper when vacuum.start is rejected", async () => {
    const m = await mountWhole({ options: { vacuumStart: () => Promise.reject(new Error("x")) } });

    await pressStart(m);

    expect([setValueCalls(m.hass).length, writtenValue(m.hass, 1)]).toEqual([2, ""]);
  });
});

describe("the robot is not ready before vacuum.start (AC-127, AC-171)", () => {
  async function pressWithPendingWrite(): Promise<{
    m: Mounted;
    write: ReturnType<typeof deferred>;
  }> {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);
    await m.update(withVacuumState(withJob(m.hass, writtenValue(m.hass) ?? ""), "cleaning"));
    await flush(m.card);
    write.resolve({ context: {} });
    await flush(m.card);
    return { m, write };
  }

  it("AC-127: calls no vacuum.start when the robot became busy during the write", async () => {
    const { m } = await pressWithPendingWrite();

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("AC-127: empties the job helper again", async () => {
    const { m } = await pressWithPendingWrite();

    expect(writtenValue(m.hass, 1)).toBe("");
  });

  it("AC-127: names the cancelled start in an alert of the controls", async () => {
    const { m } = await pressWithPendingWrite();

    expect(controlsAlerts(m.root)).toMatch(NOT_READY);
  });

  it("AC-171: shows no waiting state after the cancelled start", async () => {
    const { m } = await pressWithPendingWrite();

    expect(rowLabels(m.root)).toEqual([]);
  });
});

describe("a job that could not be written (AC-66, AC-167)", () => {
  const rejectWrite = { setValue: () => Promise.reject(new Error("write failed")) };

  it("AC-66: still calls vacuum.start exactly once", async () => {
    const m = await mountWhole({ options: rejectWrite });

    await pressStart(m);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-66: tells in the controls that the job was not shared", async () => {
    const m = await mountWhole({ options: rejectWrite });

    await pressStart(m);

    expect(controlsText(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-168: still shows the waiting state with all rooms on this device", async () => {
    const m = await mountWhole({ options: rejectWrite });

    await pressStart(m);

    expect(rowLabels(m.root)).toEqual(ALL_OPEN);
  });
});

describe("a map change does not abort the whole home start (ADR 0006 W-3, AC-167)", () => {
  const withModeHelper = { config: { cleaning_mode_helper: HELPER_ID } };
  const NEXT_MAP = "Obergeschoss";

  async function switchMap(m: Mounted): Promise<void> {
    await m.update(withSelectedMap(m.hass, NEXT_MAP));
    await flush(m.card);
  }

  it("W-3: calls vacuum.start once when the map changes while the mode is awaited", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    await switchMap(m);
    await m.update(withMode(withSelectedMap(m.hass, NEXT_MAP), "mop"));
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("W-3: shows no cancel alert when the map changes while the mode is awaited", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    await switchMap(m);
    await m.update(withMode(withSelectedMap(m.hass, NEXT_MAP), "mop"));
    await flush(m.card);

    expect(controlsAlerts(m.root)).toBe("");
  });

  it("W-3: shows the waiting state when the map changes while the mode is awaited", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    await switchMap(m);
    await m.update(withMode(withSelectedMap(m.hass, NEXT_MAP), "mop"));
    await flush(m.card);

    expect(rowLabels(m.root).length).toBeGreaterThan(0);
  });

  it("W-3: keeps the job and calls vacuum.start when the map changes during the helper write", async () => {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);

    await switchMap(m);
    write.resolve({ context: {} });
    await flush(m.card);

    expect([setValueCalls(m.hass).length, vacuumStartCalls(m.hass).length]).toEqual([1, 1]);
  });

  it("W-3: does not empty the job helper when the map changes during the helper write", async () => {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);

    await switchMap(m);
    write.resolve({ context: {} });
    await flush(m.card);

    expect(writtenValue(m.hass, 1)).toBeUndefined();
  });

  it("W-3: shows no cancel alert when the map changes during the helper write", async () => {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);

    await switchMap(m);
    write.resolve({ context: {} });
    await flush(m.card);

    expect(controlsAlerts(m.root)).toBe("");
  });

  it("W-3: shows the waiting state when the map changes while vacuum.start is pending", async () => {
    const slow = deferred();
    const m = await mountWhole({ options: { vacuumStart: () => slow.promise } });
    await pressStart(m);

    await switchMap(m);
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(rowLabels(m.root)).toEqual(ALL_OPEN);
  });
});

describe("the whole home start expires with the entity and the connection (ADR 0006 W-3)", () => {
  const withModeHelper = { config: { cleaning_mode_helper: HELPER_ID } };

  it("W-3: calls no vacuum.start when the entity changes while the mode is awaited", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    m.card.setConfig({
      type: "custom:roborock-card",
      entity: "vacuum.other",
      job_helper: JOB_ID,
      cleaning_mode_helper: HELPER_ID,
    });
    await m.update(withMode(m.hass, "mop"));
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("W-3: calls no vacuum.start when the card is detached while the mode is awaited", async () => {
    const m = await mountWhole(withModeHelper);
    await pressStart(m);

    m.card.remove();
    await m.update(withMode(m.hass, "mop"));
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });
});

describe("a map change during the helper write keeps the start buttons locked (AC-113)", () => {
  const roomStart = (root: ParentNode): HTMLElement | undefined =>
    byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
      | HTMLElement
      | undefined;
  const isAriaDisabled = (el: Element | undefined): boolean =>
    el?.getAttribute("aria-disabled") === "true";

  async function mapChangedDuringWrite(): Promise<{
    m: Mounted;
    write: ReturnType<typeof deferred>;
  }> {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);
    await m.update(withSelectedMap(m.hass, "Obergeschoss"));
    await flush(m.card);
    return { m, write };
  }

  it("AC-113: Räume reinigen stays aria-disabled after the map change", async () => {
    const { m } = await mapChangedDuringWrite();

    expect(isAriaDisabled(roomStart(m.root))).toBe(true);
  });

  it("AC-113: Start stays aria-disabled after the map change", async () => {
    const { m } = await mapChangedDuringWrite();

    expect(isAriaDisabled(controlStart(m.root))).toBe(true);
  });

  it("AC-113: only one vacuum.start and no room command when a room start is tried on the new map", async () => {
    const { m, write } = await mapChangedDuringWrite();

    (queryAllDeep(m.root, ".rooms .room-chip")[0] as HTMLElement | undefined)?.click();
    await flush(m.card);
    roomStart(m.root)?.click();
    await flush(m.card);
    write.resolve({ context: {} });
    await flush(m.card);

    expect([vacuumStartCalls(m.hass).length, sendCommandCalls(m.hass).length]).toEqual([1, 0]);
  });
});

describe("the whole home start expires during the helper write (ADR 0006 W-3, AC-127)", () => {
  async function pendingWrite(): Promise<{ m: Mounted; write: ReturnType<typeof deferred> }> {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });
    await pressStart(m);
    return { m, write };
  }

  it("W-3: calls no vacuum.start when the card is detached during the helper write", async () => {
    const { m, write } = await pendingWrite();

    m.card.remove();
    write.resolve({ context: {} });
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("W-3: empties the job helper when the card is detached during the helper write", async () => {
    const { m, write } = await pendingWrite();

    m.card.remove();
    write.resolve({ context: {} });
    await flush(m.card);

    expect(writtenValue(m.hass, 1)).toBe("");
  });

  it("W-3: calls no vacuum.start when the entity changes during the helper write", async () => {
    const { m, write } = await pendingWrite();

    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other", job_helper: JOB_ID });
    write.resolve({ context: {} });
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(0);
  });

  it("W-3: empties the job helper when the entity changes during the helper write", async () => {
    const { m, write } = await pendingWrite();

    m.card.setConfig({ type: "custom:roborock-card", entity: "vacuum.other", job_helper: JOB_ID });
    write.resolve({ context: {} });
    await flush(m.card);

    expect(writtenValue(m.hass, 1)).toBe("");
  });
});

describe("a double press during the start (AC-113, AC-167)", () => {
  it("AC-167: sends only one vacuum.start when Start is pressed twice while the write is pending", async () => {
    const write = deferred();
    const m = await mountWhole({ options: { setValue: () => write.promise } });

    controlStart(m.root)?.click();
    controlStart(m.root)?.click();
    write.resolve({ context: {} });
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });

  it("AC-167: sends only one vacuum.start when Start is pressed twice while vacuum.start is pending", async () => {
    const slow = deferred();
    const m = await mountWhole({ options: { vacuumStart: () => slow.promise } });

    await pressStart(m);
    controlStart(m.root)?.click();
    slow.resolve({ context: {} });
    await flush(m.card);

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });
});

describe("the hint 'job not shared' ends with the next control action (ADR 0006, AC-66)", () => {
  const rejectWrite = { setValue: () => Promise.reject(new Error("write failed")) };

  async function withHintWhileCleaning(): Promise<Mounted> {
    const m = await mountWhole({ options: rejectWrite });
    await pressStart(m);
    await m.update(withVacuumState(m.hass, "cleaning"));
    await flush(m.card);
    return m;
  }

  const controlButton = (root: ParentNode, name: RegExp): HTMLElement | undefined =>
    queryAllDeep(root, ".controls button").find((b) => name.test(nameOf(b))) as
      | HTMLElement
      | undefined;

  it("AC-66: the hint is visible while the robot cleans, before any action", async () => {
    const m = await withHintWhileCleaning();

    expect(controlsText(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-66: Pause removes the hint", async () => {
    const m = await withHintWhileCleaning();

    controlButton(m.root, /^pause/i)?.click();
    await flush(m.card);

    expect(controlsText(m.root)).not.toMatch(NOT_SHARED);
  });

  it("AC-66: Zum Dock removes the hint", async () => {
    const m = await withHintWhileCleaning();

    controlButton(m.root, /^zum dock|^return to dock/i)?.click();
    await flush(m.card);

    expect(controlsText(m.root)).not.toMatch(NOT_SHARED);
  });
});
