import { describe, expect, it } from "vitest";
import { translator } from "./i18n";

/*
 * Increment 17e (v0.4.1): texts of the dock section (spec AC-232, AC-233, AC-235, AC-236, AC-237).
 * Keys: dock_title, dock_mop_drying, dock_mop_washing, dock_dust_emptying, dock_child_lock,
 * dock_state_on, dock_state_off, dock_unavailable, dock_failed, dock_robot_unavailable.
 * (The keys dock_mop_drying ... equal the label_key values of core/dock.ts.)
 */

const EXPECTED = [
  ["dock_title", "Dock", "Dock"],
  ["dock_mop_drying", "Mopp-Trocknung", "Mop drying"],
  ["dock_mop_washing", "Moppwäsche", "Mop washing"],
  ["dock_dust_emptying", "Staubentleerung", "Auto-empty"],
  ["dock_child_lock", "Kindersicherung", "Child lock"],
  ["dock_state_on", "An", "On"],
  ["dock_state_off", "Aus", "Off"],
  ["dock_unavailable", "Nicht verfügbar", "Unavailable"],
  ["dock_failed", "Konnte nicht geschaltet werden", "Could not switch"],
  ["dock_robot_unavailable", "Roboter nicht verfügbar", "Robot unavailable"],
] as const;

describe("dock texts (AC-232 to AC-237)", () => {
  it.each(EXPECTED)("AC-233: %s reads %s in German", (key, de) => {
    // biome-ignore lint/suspicious/noExplicitAny: key does not exist yet in TextKey (red phase)
    expect(translator("de")(key as any)).toBe(de);
  });

  it.each(EXPECTED)("AC-233: %s reads the English text", (key, _de, en) => {
    // biome-ignore lint/suspicious/noExplicitAny: key does not exist yet in TextKey (red phase)
    expect(translator("en")(key as any)).toBe(en);
  });
});
