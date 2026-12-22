import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { hassForJob, JOB_ID, type JobHassOptions, setValueCalls } from "./job-fixtures";
import { withSelectedMap } from "./map-select-fixtures";
import { sendCommandCalls } from "./rooms-fixtures";
import { byRole, deepText, filledAlerts, mountCard, queryAllDeep, settle } from "./test-dom";

/*
 * Review findings of increment 11 (AC-127, AC-118, AC-117, AC-41, AC-40); contract of job-start.test.ts
 * applies. Additional contract:
 * - A rejected input_text.set_value is treated like a resolved one when the start is checked: if the
 *   robot is no longer docked/idle, app_segment_clean is NOT sent and the hint "Start abgebrochen:
 *   Roboter ist nicht bereit" shows; the selection stays. Robot still docked/idle: start + hint
 *   "Auftrag konnte nicht geteilt werden" (unchanged).
 * - A start that was discarded (map change) and has been superseded by a newer start must not touch
 *   the newer start: its failure neither cancels the read back of the newer start nor clears the
 *   helper (no set_value ""), and it shows no start error.
 * - Discarding the selection because of a map change cancels the read back of the old start (no hint
 *   "nicht geteilt" afterwards). A successful start keeps its read back (job-start.test.ts).
 */

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

type CardRef = Parameters<typeof settle>[0];
type Mounted = Awaited<ReturnType<typeof mountJob>>;

const READBACK_MS = 5_000;
const NOT_SHARED = /Auftrag konnte nicht geteilt werden|Job could not be shared/i;
const START_FAILED =
  /Raumreinigung konnte nicht gestartet werden|Room cleaning could not be started/i;
const NOT_READY =
  /Start abgebrochen: Roboter ist nicht bereit|Start cancelled: robot is not ready/i;
const MAPS = ["Map 0", "Map 1"];

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

async function advance(card: CardRef, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(card);
}

async function mountJob(options: JobHassOptions = {}) {
  const hass = hassForJob(options);
  const mounted = await mountCard(hass, { job_helper: JOB_ID });
  await flush(mounted.card);
  return { hass, ...mounted };
}

const nameOf = (el: Element): string =>
  el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "";
const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;
const pressed = (root: ParentNode): string[] =>
  queryAllDeep(root, ".rooms .room-chip")
    .filter((c) => c.getAttribute("aria-pressed") === "true")
    .map((c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim());
const roomStart = (root: ParentNode): HTMLElement | undefined =>
  byRole(root, "button").find((b) => /Räume reinigen|Clean rooms/i.test(nameOf(b))) as
    | HTMLElement
    | undefined;
const roomsAlerts = (root: ParentNode): string =>
  filledAlerts(queryAllDeep(root, ".rooms")[0] ?? root)
    .map((a) => deepText(a))
    .join(" ");

async function startRooms(m: Mounted): Promise<void> {
  chip(m.root, "Küche")?.click();
  await flush(m.card);
  roomStart(m.root)?.click();
  await flush(m.card);
}

const values = (m: Mounted): string[] =>
  setValueCalls(m.hass).map((c) => (c[2] as { value: string }).value);

describe("a rejected write does not skip the readiness check (AC-127)", () => {
  it.each(["cleaning", "paused", "returning", "error", "unavailable"])(
    "AC-127: sends no start when the write failed while the robot became %s",
    async (state) => {
      const write = deferred();
      const m = await mountJob({ setValue: () => write.promise });
      await startRooms(m);
      await m.update(withVacuumState(m.hass, state));
      write.reject(new Error("write failed"));
      await flush(m.card);
      expect(sendCommandCalls(m.hass)).toHaveLength(0);
    },
  );

  it("AC-127: reports the cancelled start when the write failed and the robot is busy", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    await m.update(withVacuumState(m.hass, "cleaning"));
    write.reject(new Error("write failed"));
    await flush(m.card);
    expect(roomsAlerts(m.root)).toMatch(NOT_READY);
  });

  it("AC-127: keeps the selection when the write failed and the robot is busy", async () => {
    const write = deferred();
    const m = await mountJob({ setValue: () => write.promise });
    await startRooms(m);
    await m.update(withVacuumState(m.hass, "paused"));
    write.reject(new Error("write failed"));
    await flush(m.card);
    expect(pressed(m.root)).toEqual(["Küche"]);
  });

  it.each(["docked", "idle"])(
    "AC-66: still starts with the hint when the write failed and the robot stays %s",
    async (state) => {
      const write = deferred();
      const m = await mountJob({ setValue: () => write.promise });
      await startRooms(m);
      await m.update(withVacuumState(m.hass, state));
      write.reject(new Error("write failed"));
      await flush(m.card);
      expect([sendCommandCalls(m.hass).length, roomsAlerts(m.root)]).toEqual([
        1,
        expect.stringMatching(NOT_SHARED),
      ]);
    },
  );
});

describe("a superseded start does not touch the newer start (AC-117, AC-118)", () => {
  async function supersededByNewStart(oldFails: "send" | "write") {
    const oldSend = deferred();
    const oldWrite = deferred();
    let sends = 0;
    let writes = 0;
    const m = await mountJob({
      options: MAPS,
      sendCommand: () =>
        oldFails === "send" && ++sends === 1 ? oldSend.promise : Promise.resolve({}),
      setValue: () =>
        oldFails === "write" && ++writes === 1 ? oldWrite.promise : Promise.resolve({}),
    });
    await startRooms(m); // start A hangs in send_command (or in the write)
    await m.update(withSelectedMap(m.hass, "Map 1")); // frees the button
    await flush(m.card);
    await startRooms(m); // start B writes its job, its read back runs
    return { m, oldSend, oldWrite };
  }

  it("AC-117: the failing old start does not clear the job of the newer start", async () => {
    const { m, oldSend } = await supersededByNewStart("send");
    oldSend.reject(new Error("invalid segment"));
    await flush(m.card);
    expect(values(m)).not.toContain("");
  });

  it("AC-118: the failing old start does not cancel the read back of the newer start", async () => {
    const { m, oldSend } = await supersededByNewStart("send");
    oldSend.reject(new Error("invalid segment"));
    await flush(m.card);
    await advance(m.card, READBACK_MS + 1_000);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-41: the failing old start shows no start error for the newer start", async () => {
    const { m, oldSend } = await supersededByNewStart("send");
    oldSend.reject(new Error("invalid segment"));
    await flush(m.card);
    expect(roomsAlerts(m.root)).not.toMatch(START_FAILED);
  });

  it("AC-117: the old write landing late does not clear the job of the newer start", async () => {
    const { m, oldWrite } = await supersededByNewStart("write");
    oldWrite.resolve({ context: {} });
    await flush(m.card);
    expect(values(m)).not.toContain("");
  });

  it("AC-118: the old write landing late does not cancel the read back of the newer start", async () => {
    const { m, oldWrite } = await supersededByNewStart("write");
    oldWrite.resolve({ context: {} });
    await flush(m.card);
    await advance(m.card, READBACK_MS + 1_000);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });

  it("AC-65: the old write landing late sends no second start", async () => {
    const { m, oldWrite } = await supersededByNewStart("write");
    oldWrite.resolve({ context: {} });
    await flush(m.card);
    expect(sendCommandCalls(m.hass)).toHaveLength(1);
  });
});

describe("a map change ends the read back of the old start (AC-40, AC-118)", () => {
  it("AC-118: shows no hint from the read back of the start before the map change", async () => {
    const m = await mountJob({ options: MAPS });
    await startRooms(m);
    await m.update(withSelectedMap(m.hass, "Map 1"));
    await advance(m.card, READBACK_MS + 1_000);
    expect(roomsAlerts(m.root)).not.toMatch(NOT_SHARED);
  });

  it("AC-118: still shows the hint when no map change happens (control)", async () => {
    const m = await mountJob({ options: MAPS });
    await startRooms(m);
    await advance(m.card, READBACK_MS + 1_000);
    expect(roomsAlerts(m.root)).toMatch(NOT_SHARED);
  });
});
