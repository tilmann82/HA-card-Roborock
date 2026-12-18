import { expect, test } from "@playwright/test";
import { resolveConfig } from "./support";

// Harness tests for src/picker.ts (ADR 0003, increment 7): AC-27 (the card is found in the card
// picker with name and description from `window.customCards`). Without browser and without HA.
//
// Contract:
//   findPickerEntry(customCards | undefined, config) -> entry whose `type` equals config.element
//     (HA lists custom cards without the "custom:" prefix), or undefined if there is none.
//   matchesPickerSearch(entry, search) -> case-insensitive substring match of `search` in the name
//     or the description of the entry.
//   Both are exported through src/index.ts.

type PickerModule = typeof import("../src/picker");
type IndexModule = typeof import("../src/index");

let picker: PickerModule;
let index: IndexModule;
test.beforeAll(async () => {
  picker = await import("../src/picker");
  index = await import("../src/index");
});

const CONFIG = () => resolveConfig();

test.describe("AC-27: the card is found in the card picker", () => {
  test("AC-27: the entry of the card is found by its element name", () => {
    const entry = { type: "fake-card", name: "Fake Card", description: "Shows fake data" };
    const cards = [{ type: "other-card", name: "Other" }, entry];

    expect(picker.findPickerEntry(cards, CONFIG())).toEqual(entry);
  });

  test("AC-27: an entry with a similar type is not taken for the card", () => {
    const cards = [{ type: "fake-card-extra", name: "Fake Card Extra" }];

    expect(picker.findPickerEntry(cards, CONFIG())).toBeUndefined();
  });

  test("AC-27: without registered custom cards nothing is found", () => {
    expect(picker.findPickerEntry(undefined, CONFIG())).toBeUndefined();
  });

  test("AC-27: the search text finds the entry by name, ignoring case", () => {
    const entry = { type: "fake-card", name: "Fake Card", description: "Shows data" };

    expect(picker.matchesPickerSearch(entry, "fake")).toBe(true);
  });

  test("AC-27: the search text finds the entry by description", () => {
    const entry = { type: "fake-card", name: "Card", description: "Shows the weather" };

    expect(picker.matchesPickerSearch(entry, "WEATHER")).toBe(true);
  });

  test("AC-27: a search text that is in neither name nor description does not match", () => {
    const entry = { type: "fake-card", name: "Card", description: "Shows the weather" };

    expect(picker.matchesPickerSearch(entry, "thermostat")).toBe(false);
  });

  test("AC-27: an entry without description does not throw on search", () => {
    expect(picker.matchesPickerSearch({ type: "fake-card", name: "Card" }, "x")).toBe(false);
  });

  for (const name of ["findPickerEntry", "matchesPickerSearch"]) {
    test(`AC-4: the index exports ${name}`, () => {
      expect(typeof (index as unknown as Record<string, unknown>)[name]).toBe("function");
    });
  }
});
