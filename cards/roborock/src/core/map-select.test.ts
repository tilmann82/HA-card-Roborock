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

/*
 * Assumption (spec wording "reinigt gerade"): the lock applies exactly in the vacuum state
 * `cleaning`. paused and returning are not specified; they are deliberately not asserted here.
 */
describe("buildMapSelect: lock while cleaning (AC-29)", () => {
  const options = ["Erdgeschoss", "Obergeschoss"];

  it("AC-29: is locked while the vacuum is cleaning", () => {
    expect(model("Erdgeschoss", options, "cleaning").locked).toBe(true);
  });

  it("AC-29: stays visible while locked", () => {
    expect(model("Erdgeschoss", options, "cleaning").visible).toBe(true);
  });

  it.each(["docked", "idle", "error"])("AC-29: is not locked while the vacuum is %s", (state) => {
    expect(model("Erdgeschoss", options, state).locked).toBe(false);
  });

  it("AC-29: is not locked when the vacuum state is not known", () => {
    expect(model("Erdgeschoss", options, null).locked).toBe(false);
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
