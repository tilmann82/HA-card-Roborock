import { describe, expect, it } from "vitest";
import { buildMapSelect, currentRoomLabel } from "./map-select";

const model = (state: string, options: unknown, vacuum_state: string | null = "docked") =>
  buildMapSelect({ reading: { state, options }, vacuum_state });

describe("buildMapSelect: options and visibility (AC-28)", () => {
  it("AC-28: lists the options of the select in order", () => {
    expect(model("Erdgeschoss", ["Erdgeschoss", "Obergeschoss"]).options).toEqual([
      "Erdgeschoss",
      "Obergeschoss",
    ]);
  });

  it("AC-28: is visible with two maps", () => {
    expect(model("Erdgeschoss", ["Erdgeschoss", "Obergeschoss"]).visible).toBe(true);
  });

  it("AC-28: is hidden with a single map (nothing to choose)", () => {
    expect(model("Erdgeschoss", ["Erdgeschoss"]).visible).toBe(false);
  });

  it("AC-18: is hidden when the select entity does not exist", () => {
    expect(buildMapSelect({ reading: undefined, vacuum_state: "docked" }).visible).toBe(false);
  });

  it("AC-18: is hidden without a usable options attribute", () => {
    expect(model("Erdgeschoss", undefined).visible).toBe(false);
  });

  it("AC-18: ignores entries that are not strings", () => {
    expect(model("A", ["A", 3, null, "B"]).options).toEqual(["A", "B"]);
  });

  it("AC-28: reports the current option", () => {
    expect(model("Obergeschoss", ["Erdgeschoss", "Obergeschoss"]).current).toBe("Obergeschoss");
  });

  it.each(["unknown", "unavailable", "Keller"])(
    "AC-28: has no current option when the state is '%s'",
    (state) => {
      expect(model(state, ["Erdgeschoss", "Obergeschoss"]).current).toBeNull();
    },
  );
});

describe("buildMapSelect: lock while a job runs (AC-29, v0.2.5)", () => {
  const options = ["Erdgeschoss", "Obergeschoss"];

  it.each(["cleaning", "paused", "returning"])(
    "AC-29: is locked while the vacuum is %s",
    (state) => {
      expect(model("Erdgeschoss", options, state).locked).toBe(true);
    },
  );

  it("AC-29: stays visible while locked", () => {
    expect(model("Erdgeschoss", options, "paused").visible).toBe(true);
  });

  it.each(["docked", "idle", "error"])("AC-29: is not locked while the vacuum is %s", (state) => {
    expect(model("Erdgeschoss", options, state).locked).toBe(false);
  });

  it.each(["unavailable", "unknown", null])(
    "AC-29: is not locked when the vacuum state is %s",
    (state) => {
      expect(model("Erdgeschoss", options, state).locked).toBe(false);
    },
  );
});

describe("buildMapSelect: select unavailable (AC-110)", () => {
  const two = ["Erdgeschoss", "Obergeschoss"];

  it("AC-110: is not flagged unavailable while the select has a known map", () => {
    expect(model("Erdgeschoss", two).unavailable).toBe(false);
  });

  it.each(["unavailable", "unknown"])(
    "AC-110: is visible and flagged unavailable with two options and state '%s'",
    (state) => {
      const m = model(state, two);
      expect([m.visible, m.unavailable]).toEqual([true, true]);
    },
  );

  it.each([undefined, null, []])(
    "AC-110: is visible and flagged unavailable when the options are %j and the state is unavailable",
    (options) => {
      const m = model("unavailable", options);
      expect([m.visible, m.unavailable]).toEqual([true, true]);
    },
  );

  it("AC-110: has no current option while unavailable", () => {
    expect(model("unavailable", two).current).toBeNull();
  });

  it.each(["unavailable", "unknown"])(
    "AC-110: stays hidden with exactly one option and state '%s'",
    (state) => {
      const m = model(state, ["Erdgeschoss"]);
      expect([m.visible, m.unavailable]).toEqual([false, false]);
    },
  );

  it("AC-110: stays hidden when the select entity was not found", () => {
    const m = buildMapSelect({ reading: undefined, vacuum_state: "docked" });
    expect([m.visible, m.unavailable]).toEqual([false, false]);
  });

  it("AC-110: is flagged unavailable and locked when both conditions meet", () => {
    const m = model("unavailable", two, "cleaning");
    expect([m.unavailable, m.locked]).toEqual([true, true]);
  });

  it("AC-110: is not locked by an unavailable select alone", () => {
    expect(model("unavailable", two, "docked").locked).toBe(false);
  });
});

describe("currentRoomLabel (AC-30)", () => {
  it("AC-30: returns the room name", () => {
    expect(currentRoomLabel({ state: "Küche" })).toBe("Küche");
  });

  it("AC-30: trims surrounding whitespace", () => {
    expect(currentRoomLabel({ state: "  Küche " })).toBe("Küche");
  });

  it.each(["", "   ", "unknown", "unavailable", "none"])(
    "AC-30: hides the area when the state is '%s'",
    (state) => {
      expect(currentRoomLabel({ state })).toBeNull();
    },
  );

  it("AC-18: hides the area when the sensor does not exist", () => {
    expect(currentRoomLabel(undefined)).toBeNull();
  });
});
