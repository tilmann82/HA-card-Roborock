import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred, withVacuumState } from "./controls-fixtures";
import "./index";
import { JOB_ID, setValueCalls } from "./job-fixtures";
import { vacuumStartCalls } from "./mode-fixtures";
import { DOCKED_AT, HISTORY_DOCKED, hassForRunCard, LIVE_DOCKED } from "./run-card-fixtures";
import { byRole, deepText, mountCard, queryAllDeep, settle, startButton } from "./test-dom";

/*
 * Final review of increment 16a (ADR 0006 X-1; AC-124, AC-127, AC-189).
 * 1. A short HA reconnect (cleaning -> unavailable/unknown -> cleaning) while the start call is still
 *    pending must not release the call: unavailable, unknown and a missing state are not "left the run".
 *    A successful late answer launches the run normally; a late failure keeps the helper of the running job.
 * 2. A start call of the old entity must not lock the start button of a new entity (setConfig) or of a
 *    re-attached card; a late answer of the old call changes nothing.
 */

const OTHER = "vacuum.other";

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

async function flush(card: CardRef): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await settle(card);
}

const isOperable = (el: Element | undefined): boolean =>
  el !== undefined && !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true";

const kitchenChip = (root: ParentNode): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === "Kitchen",
  ) as HTMLElement | undefined;

const rowLabels = (root: ParentNode): string[] => {
  const area = byRole(root, "region").find((r) =>
    /Reinigungsauftrag|Cleaning job/i.test(r.getAttribute("aria-label") ?? ""),
  );
  return area
    ? queryAllDeep(area, "li").map(
        (li) => (li.getAttribute("aria-label") ?? "").split(", ")[0] ?? "",
      )
    : [];
};

/** Rows other than the running room (Kitchen in the fixture): these would come from an invented plan. */
const plannedRowsBeyondRunningRoom = (root: ParentNode): string[] =>
  rowLabels(root).filter((label) => label !== "Kitchen");

const jobUnknownShown = (root: ParentNode): boolean =>
  /Auftrag nicht bekannt|Job not known/i.test(deepText(root));

const chipSelected = (root: ParentNode): boolean =>
  kitchenChip(root)?.getAttribute("aria-pressed") === "true" ||
  kitchenChip(root)?.getAttribute("aria-checked") === "true";

type Variant = { name: string; rooms: boolean };
const variants: Variant[] = [
  { name: "room start", rooms: true },
  { name: "whole-home start", rooms: false },
];

async function startWithHangingCall(rooms: boolean) {
  const call = deferred();
  const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED, {
    ...(rooms ? { sendCommand: () => call.promise } : { vacuumStart: () => call.promise }),
  });
  const m = await mountCard(hass, { job_helper: JOB_ID });
  await flush(m.card);
  if (rooms) {
    kitchenChip(m.root)?.click();
    await flush(m.card);
    expect(chipSelected(m.root)).toBe(true);
  }
  startButton(m.root)?.click();
  await flush(m.card);
  return { hass, call, ...m };
}

describe("AC-189: a short HA reconnect during the pending start call", () => {
  const gaps = ["unavailable", "unknown"];

  describe.each(variants)("$name", ({ rooms }) => {
    /*
     * A late answer after a reconnect does NOT hand a plan to the already active run: the reducer
     * ignores `launch` while a run is active (it could give a foreign start a wrong plan and rate
     * an already reported room wrongly). Safe fallback instead: "job not known", no invented plan rows.
     */
    it.each(gaps)(
      "AC-189: shows the safe fallback without a plan when the call returns after cleaning -> %s -> cleaning",
      async (gap) => {
        const m = await startWithHangingCall(rooms);
        await m.update(withVacuumState(m.hass, "cleaning"));
        await m.update(withVacuumState(m.hass, gap));
        await m.update(withVacuumState(m.hass, "cleaning"));
        await flush(m.card);

        m.call.resolve({ context: {} });
        await flush(m.card);

        expect([plannedRowsBeyondRunningRoom(m.root), jobUnknownShown(m.root)]).toEqual([[], true]);
      },
    );

    it("AC-189: shows the safe fallback without a plan when the state is missing (null) between two cleaning states", async () => {
      const m = await startWithHangingCall(rooms);
      await m.update(withVacuumState(m.hass, "cleaning"));
      const { "vacuum.robert": _gone, ...rest } = m.hass.states;
      await m.update({ ...m.hass, states: rest } as ControlsHass);
      await m.update(withVacuumState(m.hass, "cleaning"));
      await flush(m.card);

      m.call.resolve({ context: {} });
      await flush(m.card);

      expect([plannedRowsBeyondRunningRoom(m.root), jobUnknownShown(m.root)]).toEqual([[], true]);
    });

    it("AC-189: discards the room selection when the call returns after the reconnect", async () => {
      if (!rooms) return;
      const m = await startWithHangingCall(true);
      await m.update(withVacuumState(m.hass, "cleaning"));
      await m.update(withVacuumState(m.hass, "unavailable"));
      await m.update(withVacuumState(m.hass, "cleaning"));

      m.call.resolve({ context: {} });
      await flush(m.card);

      expect(chipSelected(m.root)).toBe(false);
    });

    it("AC-117: keeps the helper of the running job when the call fails late after the reconnect", async () => {
      const m = await startWithHangingCall(rooms);
      await m.update(withVacuumState(m.hass, "cleaning"));
      await m.update(withVacuumState(m.hass, "unavailable"));
      await m.update(withVacuumState(m.hass, "cleaning"));
      const writesBefore = setValueCalls(m.hass).length;

      m.call.reject(new Error("late failure"));
      await flush(m.card);

      expect(setValueCalls(m.hass).slice(writesBefore)).toEqual([]);
    });
  });

  it("AC-189: the whole-home start sent exactly one vacuum.start across the reconnect", async () => {
    const m = await startWithHangingCall(false);
    await m.update(withVacuumState(m.hass, "cleaning"));
    await m.update(withVacuumState(m.hass, "unavailable"));
    await m.update(withVacuumState(m.hass, "cleaning"));

    expect(vacuumStartCalls(m.hass)).toHaveLength(1);
  });
});

function withOtherVacuum(hass: ControlsHass): ControlsHass {
  const vacuum = hass.states["vacuum.robert"];
  if (!vacuum) throw new Error("fixture: vacuum.robert missing");
  return {
    ...hass,
    states: { ...hass.states, [OTHER]: { ...vacuum, entity_id: OTHER, state: "docked" } },
  } as ControlsHass;
}

describe("AC-189: an old start call and a new entity or a re-attached card", () => {
  it.each(variants)(
    "AC-189: the start button of a new entity is operable during the old $name call",
    async ({ rooms }) => {
      const m = await startWithHangingCall(rooms);

      m.card.setConfig({ type: "custom:roborock-card", entity: OTHER, job_helper: JOB_ID });
      await m.update(withOtherVacuum(m.hass));
      await flush(m.card);

      expect(isOperable(startButton(m.root))).toBe(true);
    },
  );

  it.each(variants)(
    "AC-189: a late answer of the old $name call leaves the new entity untouched",
    async ({ rooms }) => {
      const m = await startWithHangingCall(rooms);
      m.card.setConfig({ type: "custom:roborock-card", entity: OTHER, job_helper: JOB_ID });
      await m.update(withOtherVacuum(m.hass));
      await flush(m.card);

      m.call.resolve({ context: {} });
      await flush(m.card);

      expect([rowLabels(m.root), isOperable(startButton(m.root))]).toEqual([[], true]);
    },
  );

  it.each(variants)(
    "AC-189: the start button is operable after detaching and re-attaching during the $name call",
    async ({ rooms }) => {
      const m = await startWithHangingCall(rooms);

      m.card.remove();
      document.body.append(m.card);
      await flush(m.card);

      expect(isOperable(startButton(m.root))).toBe(true);
    },
  );

  it("AC-189: the start button is operable after re-attaching during the job write of a room start", async () => {
    const write = deferred();
    const hass = hassForRunCard(LIVE_DOCKED, HISTORY_DOCKED, { setValue: () => write.promise });
    const m = await mountCard(hass, { job_helper: JOB_ID });
    await flush(m.card);
    kitchenChip(m.root)?.click();
    await flush(m.card);
    startButton(m.root)?.click();
    await flush(m.card);

    m.card.remove();
    document.body.append(m.card);
    await flush(m.card);

    expect(isOperable(startButton(m.root))).toBe(true);
  });

  it.each(variants)(
    "AC-189: a late answer of the $name call after re-attaching changes nothing",
    async ({ rooms }) => {
      const m = await startWithHangingCall(rooms);
      m.card.remove();
      document.body.append(m.card);
      await flush(m.card);

      m.call.resolve({ context: {} });
      await flush(m.card);

      expect([rowLabels(m.root), isOperable(startButton(m.root))]).toEqual([[], true]);
    },
  );
});
