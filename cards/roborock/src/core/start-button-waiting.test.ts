import { describe, expect, it } from "vitest";
import { buildStartButton, type StartLabel } from "./start-button";

/*
 * Unit level of increment 16b (ADR 0006 X-1, row "Wartezustand"): while a start waits, the button keeps
 * the label of the press, does nothing (intent null), stays focusable (no native disabled) and is
 * aria-disabled, whatever the selection and the robot state are by now (AC-189).
 */

const frozen: StartLabel = { kind: "selected", n: 3 };

describe("buildStartButton: waiting state (AC-189)", () => {
  it.each([0, 1, 5])("AC-189: keeps the frozen label with %i rooms chosen now", (selected) => {
    const model = buildStartButton({
      selected,
      state: "docked",
      start: true,
      waiting: true,
      frozen_label: frozen,
    });
    expect(model.label).toEqual(frozen);
  });

  it("AC-189: keeps the all-rooms label although a room is chosen now", () => {
    const model = buildStartButton({
      selected: 2,
      state: "docked",
      start: true,
      waiting: true,
      frozen_label: { kind: "all" },
    });
    expect(model.label).toEqual({ kind: "all" });
  });

  it("AC-189: keeps the resume label although the robot reports docked now", () => {
    const model = buildStartButton({
      selected: 0,
      state: "docked",
      start: true,
      waiting: true,
      frozen_label: { kind: "resume" },
    });
    expect(model.label).toEqual({ kind: "resume" });
  });

  it.each(["docked", "idle", "paused", "returning", "error", "cleaning", "unavailable", null])(
    "AC-189: presses do nothing while waiting in %s",
    (state) => {
      const model = buildStartButton({
        selected: 1,
        state,
        start: true,
        waiting: true,
        frozen_label: frozen,
      });
      expect(model.intent).toBeNull();
    },
  );

  it.each(["docked", "idle", "paused", "returning", "error", "cleaning", "unavailable", null])(
    "AC-189: is aria-disabled but not natively disabled while waiting in %s",
    (state) => {
      const model = buildStartButton({
        selected: 0,
        state,
        start: true,
        waiting: true,
        frozen_label: { kind: "all" },
      });
      expect([model.disabled, model.aria_disabled]).toEqual([false, true]);
    },
  );

  it("AC-189: falls back to the current label when waiting without a frozen label", () => {
    const model = buildStartButton({ selected: 2, state: "docked", start: true, waiting: true });
    expect(model.label).toEqual({ kind: "selected", n: 2 });
  });

  it("AC-189: ignores a stale frozen label when nothing waits", () => {
    const model = buildStartButton({
      selected: 0,
      state: "docked",
      start: true,
      waiting: false,
      frozen_label: frozen,
    });
    expect(model.label).toEqual({ kind: "all" });
  });

  it("AC-189: is operable again when nothing waits", () => {
    const model = buildStartButton({
      selected: 2,
      state: "docked",
      start: true,
      waiting: false,
      frozen_label: frozen,
    });
    expect([model.intent, model.aria_disabled]).toEqual(["rooms", false]);
  });
});
