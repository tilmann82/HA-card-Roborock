import { describe, expect, it } from "vitest";
import { buildStartButton } from "./start-button";

/*
 * Unit level of increment 16a (ADR 0006 X-1, state matrix): selection x robot state -> label, intent,
 * lock and hint of the one start button. The waiting state (frozen label, lock while waiting) belongs
 * to increment 16b and is not tested here; `waiting` and `frozen_label` stay optional inputs.
 */

const build = (selected: number, state: string | null, start = true) =>
  buildStartButton({ selected, state, start });

describe("buildStartButton: label without a selection (AC-182)", () => {
  it.each(["docked", "idle", "returning", "error", "cleaning", "unavailable", "unknown", null])(
    "AC-182: says all rooms in %s without a selection",
    (state) => {
      expect(build(0, state).label).toEqual({ kind: "all" });
    },
  );
});

describe("buildStartButton: label with a selection (AC-182, AC-184)", () => {
  it.each([1, 2, 3, 12])("AC-182: carries the number of chosen rooms %i", (n) => {
    expect(build(n, "docked").label).toEqual({ kind: "selected", n });
  });

  it("AC-182: keeps the selected wording for one room, only the number changes", () => {
    expect(build(1, "idle").label).toEqual({ kind: "selected", n: 1 });
  });

  it("AC-184: returns to the all wording when the last room is deselected", () => {
    expect([build(2, "docked").label, build(0, "docked").label]).toEqual([
      { kind: "selected", n: 2 },
      { kind: "all" },
    ]);
  });
});

describe("buildStartButton: intent when the robot can start (AC-185, AC-186)", () => {
  it.each(["docked", "idle"])("AC-185: starts the whole home in %s without a selection", (s) => {
    expect(build(0, s).intent).toBe("whole_home");
  });

  it.each(["docked", "idle"])("AC-186: starts the chosen rooms in %s with a selection", (s) => {
    expect(build(2, s).intent).toBe("rooms");
  });

  it.each(["docked", "idle"])("AC-186: leaves the button operable in %s", (s) => {
    const model = build(2, s);
    expect([model.disabled, model.aria_disabled, model.hint]).toEqual([false, false, null]);
  });
});

describe("buildStartButton: message order with the expectation (AC-242)", () => {
  const expectedIn = (state: string | null, selected = 0) =>
    buildStartButton({ selected, state, start: true, expected: true });

  it.each(["unavailable", "unknown", null])(
    "AC-242: %s takes precedence over 'already triggered'",
    (state) => {
      expect(expectedIn(state, 2).hint).toBe("rooms_block_unreachable");
    },
  );

  it("AC-242: error takes precedence over 'already triggered'", () => {
    expect(expectedIn("error", 2).hint).toBe("rooms_block_error");
  });

  it.each(["docked", "idle"])("AC-242: %s with the expectation shows 'already triggered'", (s) => {
    expect(expectedIn(s).hint).toBe("start_hint_already_started");
  });

  it("AC-242: the expectation still locks the button", () => {
    const model = expectedIn("docked", 1);
    expect([model.intent, model.aria_disabled, model.disabled]).toEqual([null, true, false]);
  });
});

describe("buildStartButton: paused resumes (AC-187)", () => {
  it.each([0, 1, 3])("AC-187: says Resume and resumes with %i chosen rooms", (n) => {
    const model = build(n, "paused");
    expect([model.label, model.intent]).toEqual([{ kind: "resume" }, "resume"]);
  });

  it.each([0, 3])("AC-187: keeps the button operable while paused with %i rooms", (n) => {
    const model = build(n, "paused");
    expect([model.disabled, model.aria_disabled]).toEqual([false, false]);
  });

  it("AC-187: adds the hint that the selection applies to the next start", () => {
    expect(build(2, "paused").hint).toBe("start_hint_paused_selection");
  });

  it("AC-187: shows no hint while paused without a selection", () => {
    expect(build(0, "paused").hint).toBeNull();
  });
});

describe("buildStartButton: no selection while the robot is busy (AC-91, AC-188)", () => {
  it.each(["returning", "error"])("AC-91: starts plainly in %s without a selection", (s) => {
    const model = build(0, s);
    expect([model.intent, model.disabled, model.aria_disabled]).toEqual(["plain", false, false]);
  });

  it.each(["cleaning", "unavailable", "unknown", null])(
    "AC-91: disables the button natively in %s without a selection",
    (s) => {
      const model = build(0, s);
      expect([model.disabled, model.intent]).toEqual([true, null]);
    },
  );
});

describe("buildStartButton: selection while the robot is busy (AC-188, AC-124)", () => {
  it.each([
    ["cleaning", "rooms_block_running"],
    ["returning", "rooms_block_running"],
    ["error", "rooms_block_error"],
    ["unavailable", "rooms_block_unreachable"],
    ["unknown", "rooms_block_unreachable"],
    [null, "rooms_block_unreachable"],
  ])("AC-188: locks with aria-disabled and a reason in %s", (state, hint) => {
    const model = build(2, state);
    expect([model.label, model.aria_disabled, model.disabled, model.intent, model.hint]).toEqual([
      { kind: "selected", n: 2 },
      true,
      false,
      null,
      hint,
    ]);
  });
});

describe("buildStartButton: feature START missing", () => {
  it("AC-12: has no intent and is disabled without the START feature", () => {
    const model = build(0, "docked", false);
    expect([model.intent, model.disabled]).toEqual([null, true]);
  });
});
