import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ControlsHass, deferred, withVacuumState } from "./controls-fixtures";
import { translator } from "./i18n";
import { deepText } from "./test-dom";
import "./index";
import { hassForJob, JOB_ID } from "./job-fixtures";
import { hassForMode } from "./mode-fixtures";
import { hassForRooms, sendCommandCalls } from "./rooms-fixtures";
import { byRole, mountCard, queryAllDeep, settle, startButton } from "./test-dom";

/*
 * Review fixes of increment 16a, round 1 (ADR 0006 X-1; AC-124, AC-127, AC-187, AC-189, AC-41).
 * - A press on "Zum Dock" during the pre-steps of a room start must not leave the start button locked
 *   for good (no hanging state): afterwards either the start was sent or the button is operable again.
 * - After a failed room start, a tap on a room clears the old failure, including the general runner message.
 * - The English paused hint reads "Selection applies to the next start".
 * - A natively disabled start button carries no aria-disabled="false".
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

const chip = (root: ParentNode, name: string): HTMLElement | undefined =>
  queryAllDeep(root, ".rooms .room-chip").find(
    (c) => (c.querySelector(".room-chip-name")?.textContent ?? "").trim() === name,
  ) as HTMLElement | undefined;

const actionButton = (root: ParentNode, label: RegExp): HTMLElement | undefined =>
  byRole(root, "button").find((b) => label.test(deepText(b).trim())) as HTMLElement | undefined;
const isAriaDisabled = (el: Element | undefined): boolean =>
  el?.getAttribute("aria-disabled") === "true";
const isOperable = (el: Element | undefined): boolean =>
  el !== undefined && !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true";
const serviceCalls = (hass: ControlsHass, service: string): unknown[][] =>
  hass.callService.mock.calls.filter((c) => c[0] === "vacuum" && c[1] === service);

async function pendingJobWrite() {
  const slow = deferred();
  const hass = withVacuumState(hassForJob({ setValue: () => slow.promise }), "idle");
  const { card, root } = await mountCard(hass, { job_helper: JOB_ID });
  await flush(card);
  chip(root, "Küche")?.click();
  await flush(card);
  startButton(root)?.click();
  await flush(card);
  return { hass, card, root, slow };
}

describe("AC-189, AC-127: Zum Dock during the pre-steps of a room start", () => {
  it("AC-189: Zum Dock sends no vacuum.return_to_base while the job write is pending", async () => {
    const { hass, card, root } = await pendingJobWrite();

    actionButton(root, /dock/i)?.click();
    await flush(card);

    expect(serviceCalls(hass, "return_to_base")).toHaveLength(0);
  });

  it.each([
    ["Pause", /^Pause$/],
    ["Stop", /^Stop$/],
    ["Zum Dock", /dock/i],
  ])("AC-189: %s carries aria-disabled=true while the job write is pending", async (_n, label) => {
    const { card, root } = await pendingJobWrite();
    await flush(card);

    expect(actionButton(root, label)?.getAttribute("aria-disabled")).toBe("true");
  });

  it("AC-189: the room start is sent after Zum Dock was pressed and the job write finished", async () => {
    const { hass, card, root, slow } = await pendingJobWrite();
    actionButton(root, /dock/i)?.click();
    await flush(card);

    slow.resolve({ context: {} });
    await flush(card);

    expect(sendCommandCalls(hass)).toHaveLength(1);
  });
});

describe("AC-124, AC-127, AC-189: a start call that never returns must not lock Pause and Stop", () => {
  const ACTION_TIMEOUT = 90_000;
  type Variant = { name: string; rooms: boolean };
  const variants: Variant[] = [
    { name: "room start", rooms: true },
    { name: "whole-home start", rooms: false },
  ];

  async function hangingStart(rooms: boolean) {
    const hang = deferred();
    const hass = hassForMode(
      rooms ? { sendCommand: () => hang.promise } : { vacuumStart: () => hang.promise },
    );
    const mounted = await mountCard(hass, {});
    await flush(mounted.card);
    if (rooms) {
      chip(mounted.root, "Küche")?.click();
      await flush(mounted.card);
    }
    startButton(mounted.root)?.click();
    await flush(mounted.card);
    expect(serviceCalls(hass, "start").length + sendCommandCalls(hass).length).toBe(1);
    return { hass, ...mounted };
  }

  it.each(variants)(
    "AC-124: Pause is operable once the robot reports cleaning during the hanging $name call",
    async ({ rooms }) => {
      const m = await hangingStart(rooms);
      await m.update(withVacuumState(m.hass, "cleaning"));
      await flush(m.card);

      const pause = actionButton(m.root, /^Pause$/);
      const operableBeforeClick = isOperable(pause);
      pause?.click();
      await flush(m.card);

      expect([operableBeforeClick, serviceCalls(m.hass, "pause")]).toEqual([
        true,
        [expect.anything()],
      ]);
    },
  );

  it.each(variants)(
    "AC-127: Stop is operable once the robot reports cleaning during the hanging $name call",
    async ({ rooms }) => {
      const m = await hangingStart(rooms);
      await m.update(withVacuumState(m.hass, "cleaning"));
      await flush(m.card);

      const stop = actionButton(m.root, /^Stop$/);
      const operableBeforeClick = isOperable(stop);
      stop?.click();
      await flush(m.card);

      expect([operableBeforeClick, serviceCalls(m.hass, "stop")]).toEqual([
        true,
        [expect.anything()],
      ]);
    },
  );

  it.each(variants)(
    "AC-127: Stop is operable once the robot reports paused during the hanging $name call",
    async ({ rooms }) => {
      const m = await hangingStart(rooms);
      await m.update(withVacuumState(m.hass, "paused"));
      await flush(m.card);

      const stop = actionButton(m.root, /^Stop$/);
      const operableBeforeClick = isOperable(stop);
      stop?.click();
      await flush(m.card);

      expect([operableBeforeClick, serviceCalls(m.hass, "stop")]).toEqual([
        true,
        [expect.anything()],
      ]);
    },
  );

  it.each(variants)(
    "AC-127: Stop stays operable after the 90 s wait ended during the hanging $name call",
    async ({ rooms }) => {
      const m = await hangingStart(rooms);
      await m.update(withVacuumState(m.hass, "cleaning"));
      await flush(m.card);
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
      await settle(m.card);

      const stop = actionButton(m.root, /^Stop$/);
      const operableBeforeClick = isOperable(stop);
      stop?.click();
      await flush(m.card);

      expect([operableBeforeClick, serviceCalls(m.hass, "stop")]).toEqual([
        true,
        [expect.anything()],
      ]);
    },
  );

  it.each(variants)(
    "AC-189: the start button stays locked during the hanging $name call until the state changes",
    async ({ rooms }) => {
      const m = await hangingStart(rooms);
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT + 1);
      await settle(m.card);

      expect(isAriaDisabled(startButton(m.root))).toBe(true);
    },
  );
});

describe("AC-124, AC-127: Pause and Stop after a successful start", () => {
  it.each([
    ["room start", true],
    ["whole-home start", false],
  ])("AC-124: Pause and Stop are operable in cleaning after the %s", async (_n, rooms) => {
    const hass = hassForMode({});
    const m = await mountCard(hass, {});
    await flush(m.card);
    if (rooms) {
      chip(m.root, "Küche")?.click();
      await flush(m.card);
    }
    startButton(m.root)?.click();
    await flush(m.card);
    await m.update(withVacuumState(hass, "cleaning"));
    await flush(m.card);

    const pause = actionButton(m.root, /^Pause$/);
    const stop = actionButton(m.root, /^Stop$/);
    expect([isAriaDisabled(pause), isAriaDisabled(stop)]).toEqual([false, false]);
  });
});

describe("AC-189: the start button after the run ended", () => {
  it.each([
    ["room start", true, "hanging"],
    ["whole-home start", false, "hanging"],
    ["room start", true, "resolved"],
    ["whole-home start", false, "resolved"],
  ])(
    "AC-189: start button is operable again once the robot is idle after a %s (%s call)",
    async (_n, rooms, kind) => {
      const hang = deferred();
      const hass = hassForMode(
        kind === "hanging"
          ? rooms
            ? { sendCommand: () => hang.promise }
            : { vacuumStart: () => hang.promise }
          : {},
      );
      const m = await mountCard(hass, {});
      await flush(m.card);
      if (rooms) {
        chip(m.root, "Küche")?.click();
        await flush(m.card);
      }
      startButton(m.root)?.click();
      await flush(m.card);
      await m.update(withVacuumState(hass, "cleaning"));
      await flush(m.card);
      await m.update(withVacuumState(hass, "idle"));
      await flush(m.card);
      await vi.advanceTimersByTimeAsync(0);
      await settle(m.card);

      expect(isOperable(startButton(m.root))).toBe(true);
    },
  );
});

describe("AC-41: a failed room start and a tap on a room", () => {
  it("AC-41: shows no general failure message of the runner after the selection changed", async () => {
    const hass = hassForRooms({ sendCommand: () => Promise.reject(new Error("boom")) });
    const { card, root } = await mountCard(hass);
    chip(root, "Küche")?.click();
    await flush(card);
    startButton(root)?.click();
    await flush(card);

    chip(root, "Flur")?.click();
    await flush(card);

    const controls = queryAllDeep(root, ".controls")[0] ?? root;
    expect(deepText(controls)).not.toMatch(/fehlgeschlagen|failed|Keine Rückmeldung|No response/i);
  });
});

describe("AC-187: wording and attributes of the start button", () => {
  it("AC-187: the English hint for a paused robot with a selection is exact", () => {
    expect(translator("en")("start_hint_paused_selection")).toBe(
      "Selection applies to the next start",
    );
  });

  it("AC-182: a natively disabled start button has no aria-disabled=false", async () => {
    const hass = hassForRooms({ vacuum_state: "cleaning" });
    const { root } = await mountCard(hass);

    const button = startButton(root);

    expect([button?.hasAttribute("disabled"), button?.getAttribute("aria-disabled")]).toEqual([
      true,
      null,
    ]);
  });
});
