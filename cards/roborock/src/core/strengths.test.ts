import { describe, expect, it } from "vitest";
import {
  buildFanSpeedChoice,
  buildMopIntensityChoice,
  governingMode,
  inRun,
  lockedByMode,
  PSEUDO_STRENGTH_OPTIONS,
  strengthLock,
  visibleStrengths,
} from "./strengths";

/*
 * Increment 16d (v0.4.0), pure core of the strengths (ADR 0006 X-3, X-8; spec AC-194, AC-196,
 * AC-206, AC-207, AC-219, AC-220). Signatures chosen by the test-engineer (ADR leaves them open):
 *
 *   PSEUDO_STRENGTH_OPTIONS: readonly string[]  // ["off", "smart_mode", "custom"]
 *   buildFanSpeedChoice(input: { options: readonly string[]; value: string | null },
 *                       language: string | undefined): StrengthChoice | null
 *   buildMopIntensityChoice(same)
 *   StrengthChoice = {
 *     options: { value: string; label: string }[];  // device order, pseudo options removed
 *     selected: string | null;                      // value of the checked segment
 *     outside: string | null;                       // label of a current value that has no segment
 *   }
 *   -> null when no option is left after filtering (selection does not exist, AC-220).
 *   language: like `translator` (undefined and "de*" = German, everything else English).
 *   governingMode(input: DefaultModeInput & { vacuum_state: string | null }): string | null
 *   visibleStrengths(mode: string | null): { fan: boolean; mop: boolean }
 *   lockedByMode(mode: string | null): boolean   // true for custom and smart_mode (AC-219)
 */

const REFERENCE_FAN = [
  "quiet",
  "balanced",
  "turbo",
  "max",
  "max_plus",
  "off",
  "smart_mode",
  "custom",
];
const REFERENCE_MOP = ["off", "mild", "standard", "intense", "extreme", "smart_mode", "custom"];
const MODES = ["vacuum", "vac_and_mop", "mop", "custom", "smart_mode"];

const entity = (state: string, options: readonly string[] = MODES) => ({ state, options });

function modeInput(over: {
  vacuum_state?: string | null;
  helper_configured?: boolean;
  helper?: { state: string; options: readonly string[] } | null;
  select?: { state: string; options: readonly string[] } | null;
}) {
  return {
    vacuum_state: "docked" as string | null,
    helper_configured: true,
    helper: entity("mop"),
    select: entity("vac_and_mop"),
    ...over,
  };
}

describe("PSEUDO_STRENGTH_OPTIONS (AC-220)", () => {
  it("AC-220: names exactly off, smart_mode and custom", () => {
    expect([...PSEUDO_STRENGTH_OPTIONS].sort()).toEqual(["custom", "off", "smart_mode"]);
  });
});

describe("buildFanSpeedChoice (AC-194, AC-220)", () => {
  it("AC-194: offers the five real options of the reference list in device order", () => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value: "balanced" }, "en");
    expect(choice?.options.map((o) => o.value)).toEqual([
      "quiet",
      "balanced",
      "turbo",
      "max",
      "max_plus",
    ]);
  });

  it("AC-194: keeps the order of the device list instead of sorting", () => {
    const choice = buildFanSpeedChoice({ options: ["max", "quiet", "turbo"], value: "max" }, "en");
    expect(choice?.options.map((o) => o.value)).toEqual(["max", "quiet", "turbo"]);
  });

  it("AC-194: labels the options in German", () => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value: "quiet" }, "de");
    expect(choice?.options.map((o) => o.label)).toEqual([
      "Leise",
      "Ausgewogen",
      "Turbo",
      "Max",
      "Max+",
    ]);
  });

  it("AC-194: labels the options in English", () => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value: "quiet" }, "en");
    expect(choice?.options.map((o) => o.label)).toEqual([
      "Quiet",
      "Balanced",
      "Turbo",
      "Max",
      "Max+",
    ]);
  });

  it("AC-194: uses German while the language is not known and for de-AT", () => {
    const unknown = buildFanSpeedChoice({ options: ["quiet"], value: null }, undefined);
    const austrian = buildFanSpeedChoice({ options: ["quiet"], value: null }, "de-AT");
    expect([unknown?.options[0]?.label, austrian?.options[0]?.label]).toEqual(["Leise", "Leise"]);
  });

  it("AC-194: marks the segment of the current fan_speed as selected", () => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value: "turbo" }, "en");
    expect(choice?.selected).toBe("turbo");
  });

  it("AC-45: shows an unknown option as readable raw value", () => {
    const choice = buildFanSpeedChoice(
      { options: ["quiet", "mop_after_vacuum"], value: null },
      "en",
    );
    expect(choice?.options[1]).toEqual({ value: "mop_after_vacuum", label: "Mop after vacuum" });
  });

  it("AC-220: selects no segment and names the current value when the device reports off", () => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value: "off" }, "de");
    expect({ selected: choice?.selected, outside: choice?.outside }).toEqual({
      selected: null,
      outside: "Aus",
    });
  });

  it.each([
    ["smart_mode", "Smart"],
    ["custom", "Benutzerdefiniert"],
  ])("AC-220: names the current pseudo value %s as %s", (value, label) => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value }, "de");
    expect(choice?.outside).toBe(label);
  });

  it("AC-194: selects no segment and names a current value that is not in the list", () => {
    const choice = buildFanSpeedChoice(
      { options: ["quiet", "turbo"], value: "mop_after_vacuum" },
      "en",
    );
    expect({ selected: choice?.selected, outside: choice?.outside }).toEqual({
      selected: null,
      outside: "Mop after vacuum",
    });
  });

  it("AC-194: has no outside label when the current value is missing", () => {
    const choice = buildFanSpeedChoice({ options: ["quiet", "turbo"], value: null }, "en");
    expect({ selected: choice?.selected, outside: choice?.outside }).toEqual({
      selected: null,
      outside: null,
    });
  });

  it("AC-194: treats an empty device value like a missing one", () => {
    const choice = buildFanSpeedChoice({ options: ["quiet", "turbo"], value: "" }, "en");
    expect({ selected: choice?.selected, outside: choice?.outside }).toEqual({
      selected: null,
      outside: null,
    });
  });

  it("AC-194: has no outside label while a segment is selected", () => {
    const choice = buildFanSpeedChoice({ options: REFERENCE_FAN, value: "max" }, "en");
    expect(choice?.outside).toBeNull();
  });

  it("AC-48: returns null for an empty list", () => {
    expect(buildFanSpeedChoice({ options: [], value: "quiet" }, "en")).toBeNull();
  });

  it("AC-220: returns null when only pseudo options remain", () => {
    const choice = buildFanSpeedChoice(
      { options: ["off", "smart_mode", "custom"], value: "off" },
      "en",
    );
    expect(choice).toBeNull();
  });
});

describe("buildMopIntensityChoice (AC-196, AC-220)", () => {
  it("AC-196: offers the four real options of the reference device", () => {
    const choice = buildMopIntensityChoice({ options: REFERENCE_MOP, value: "standard" }, "en");
    expect(choice?.options.map((o) => o.value)).toEqual(["mild", "standard", "intense", "extreme"]);
  });

  it("AC-196: labels the options in German", () => {
    const choice = buildMopIntensityChoice({ options: REFERENCE_MOP, value: "mild" }, "de");
    expect(choice?.options.map((o) => o.label)).toEqual(["Mild", "Standard", "Intensiv", "Extrem"]);
  });

  it("AC-196: labels the options in English", () => {
    const choice = buildMopIntensityChoice({ options: REFERENCE_MOP, value: "mild" }, "en");
    expect(choice?.options.map((o) => o.label)).toEqual(["Mild", "Standard", "Intense", "Extreme"]);
  });

  it("AC-196: marks the segment of the current state as selected", () => {
    const choice = buildMopIntensityChoice({ options: REFERENCE_MOP, value: "intense" }, "en");
    expect(choice?.selected).toBe("intense");
  });

  it("AC-196: shows an unknown option as readable raw value", () => {
    const choice = buildMopIntensityChoice({ options: ["mild", "deep_clean"], value: null }, "en");
    expect(choice?.options[1]?.label).toBe("Deep clean");
  });

  it("AC-220: selects no segment and names the current value off as Aus", () => {
    const choice = buildMopIntensityChoice({ options: REFERENCE_MOP, value: "off" }, "de");
    expect({ selected: choice?.selected, outside: choice?.outside }).toEqual({
      selected: null,
      outside: "Aus",
    });
  });

  it("AC-220: returns null when only pseudo options remain", () => {
    const choice = buildMopIntensityChoice({ options: ["off", "custom"], value: "off" }, "en");
    expect(choice).toBeNull();
  });
});

describe("governingMode while the robot runs (AC-206, X-3)", () => {
  it.each(["cleaning", "paused", "returning"])(
    "AC-206: uses the select state in vacuum state %s, not the helper",
    (vacuum_state) => {
      expect(governingMode(modeInput({ vacuum_state, select: entity("vacuum") }))).toBe("vacuum");
    },
  );

  it("AC-207: returns null while running when the select is unavailable, even with a valid helper", () => {
    const input = modeInput({ vacuum_state: "cleaning", select: entity("unavailable") });
    expect(governingMode(input)).toBeNull();
  });

  it("AC-207: returns null while running when the select is unknown", () => {
    expect(
      governingMode(modeInput({ vacuum_state: "paused", select: entity("unknown") })),
    ).toBeNull();
  });

  it("AC-207: returns null while running when the select is missing", () => {
    expect(governingMode(modeInput({ vacuum_state: "cleaning", select: null }))).toBeNull();
  });
});

describe("governingMode when the robot does not run (AC-206, X-3)", () => {
  it.each(["docked", "idle", "error"])(
    "AC-206: uses a valid helper value in vacuum state %s, not the select",
    (vacuum_state) => {
      expect(governingMode(modeInput({ vacuum_state }))).toBe("mop");
    },
  );

  it.each(["unavailable", "unknown", null])(
    "AC-206: also uses the valid helper value in vacuum state %s",
    (vacuum_state) => {
      expect(governingMode(modeInput({ vacuum_state }))).toBe("mop");
    },
  );

  it("AC-206: falls back to the select state when the helper value is not a select option", () => {
    const helper = entity("turbo_mop", ["turbo_mop"]);
    expect(governingMode(modeInput({ helper }))).toBe("vac_and_mop");
  });

  it("AC-206: falls back to the select state when the helper is unavailable", () => {
    expect(governingMode(modeInput({ helper: entity("unavailable") }))).toBe("vac_and_mop");
  });

  it("AC-206: falls back to the select state when the helper entity does not exist", () => {
    expect(governingMode(modeInput({ helper: null }))).toBe("vac_and_mop");
  });

  it("AC-206: uses the select state when no helper is configured", () => {
    const input = modeInput({ helper_configured: false, helper: null, select: entity("vacuum") });
    expect(governingMode(input)).toBe("vacuum");
  });

  it("AC-207: returns null when neither helper nor select give a usable value", () => {
    const input = modeInput({ helper: entity("unknown"), select: entity("unavailable") });
    expect(governingMode(input)).toBeNull();
  });

  it("AC-207: returns null when helper and select do not exist", () => {
    expect(governingMode(modeInput({ helper: null, select: null }))).toBeNull();
  });
});

describe("visibleStrengths (AC-206, AC-207)", () => {
  it.each([
    ["vacuum", { fan: true, mop: false }],
    ["mop", { fan: false, mop: true }],
    ["vac_and_mop", { fan: true, mop: true }],
    ["custom", { fan: true, mop: true }],
    ["smart_mode", { fan: true, mop: true }],
    ["mop_after_vacuum", { fan: true, mop: true }],
    [null, { fan: true, mop: true }],
  ])("AC-206: for mode %s shows %j", (mode, expected) => {
    expect(visibleStrengths(mode)).toEqual(expected);
  });
});

describe("lockedByMode (AC-219)", () => {
  it.each(["custom", "smart_mode"])("AC-219: locks the selections in mode %s", (mode) => {
    expect(lockedByMode(mode)).toBe(true);
  });

  it.each(["vacuum", "mop", "vac_and_mop", "mop_after_vacuum", null])(
    "AC-219: does not lock the selections in mode %s",
    (mode) => {
      expect(lockedByMode(mode)).toBe(false);
    },
  );
});

/*
 * Increment 17d (v0.4.1, ADR 0006 Y-2; AC-228, AC-229, AC-231, R-1), new pure functions:
 *   inRun(input: { vacuum_state: string | null; start_expected: boolean }): boolean
 *   strengthLock(input: { unavailable: boolean; mode_locked: boolean; in_run: boolean }):
 *     "mode" | "unavailable" | "run" | null          // precedence mode > unavailable > run
 */
describe("inRun (AC-228)", () => {
  it.each(["cleaning", "paused", "returning"])(
    "AC-228 (b): is a run while the vacuum reports %s",
    (vacuum_state) => {
      expect(inRun({ vacuum_state, start_expected: false })).toBe(true);
    },
  );

  it.each(["docked", "idle", "error", "unavailable", "unknown", null])(
    "AC-228: is no run for vacuum state %s without an expected start",
    (vacuum_state) => {
      expect(inRun({ vacuum_state, start_expected: false })).toBe(false);
    },
  );

  it.each(["docked", "idle", null])(
    "AC-228 (a): is a run for vacuum state %s while the card expects its own start",
    (vacuum_state) => {
      expect(inRun({ vacuum_state, start_expected: true })).toBe(true);
    },
  );
});

describe("strengthLock (AC-219, AC-199, AC-228, AC-229 R-1)", () => {
  it("AC-229: has no lock when no reason applies", () => {
    expect(strengthLock({ unavailable: false, mode_locked: false, in_run: false })).toBeNull();
  });

  it.each([
    [{ unavailable: false, mode_locked: true, in_run: false }, "mode"],
    [{ unavailable: true, mode_locked: false, in_run: false }, "unavailable"],
    [{ unavailable: false, mode_locked: false, in_run: true }, "run"],
  ] as const)("AC-228: names the single reason %j as %s", (input, expected) => {
    expect(strengthLock(input)).toBe(expected);
  });

  it("AC-229 R-1: mode wins over unavailable and run", () => {
    expect(strengthLock({ unavailable: true, mode_locked: true, in_run: true })).toBe("mode");
  });

  it("AC-229 R-1: unavailable wins over run", () => {
    expect(strengthLock({ unavailable: true, mode_locked: false, in_run: true })).toBe(
      "unavailable",
    );
  });

  it("AC-229 R-1: mode wins over run", () => {
    expect(strengthLock({ unavailable: false, mode_locked: true, in_run: true })).toBe("mode");
  });

  it("AC-231: the fan speed passes in_run false and is never locked by a run", () => {
    expect(strengthLock({ unavailable: false, mode_locked: false, in_run: false })).not.toBe("run");
  });
});
