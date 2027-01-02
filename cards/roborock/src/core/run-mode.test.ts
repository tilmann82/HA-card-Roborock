import { describe, expect, it } from "vitest";
import { expectsModeLine, type RunMode, runModeLine } from "./run-mode";
import { MOP_MODE_LABELS } from "./strengths";

/*
 * Increment 20b (v0.4.3), pure core of the run mode line (ADR 0009 decision 4; spec AC-288 to
 * AC-291, AC-304, AC-306, text of AC-288 and AC-303). Signatures chosen by the test-engineer
 * (the ADR leaves them open):
 *
 *   RunMode = { mode, fan, mop_mode, mop_intensity }  // each string | null (raw option values)
 *   runModeLine(mode: RunMode, modeLabel: string | null, language: string | undefined)
 *     : { text: string; spoken: string } | null
 *     - modeLabel is the already resolved label of the cleaning mode (same source as the mode
 *       picker, ADR: modeLabels); null when the mode is unknown.
 *     - language like `translator`/strengths (undefined and "de*" = German, otherwise English).
 *       Used instead of a `t` Translate function, so the tests need no new TextKeys.
 *   expectsModeLine(sources: { mode: boolean; fan_speed: boolean; mop_mode: boolean;
 *                              mop_intensity: boolean }): boolean
 *   MOP_MODE_LABELS: { de: Record<string, string>; en: Record<string, string> }
 */

const full: RunMode = {
  mode: "vac_and_mop",
  fan: "balanced",
  mop_mode: "standard",
  mop_intensity: "intense",
};

describe("runModeLine: content (AC-288 to AC-291)", () => {
  it("AC-288: joins mode, suction and mop parts with the prefixes in German", () => {
    expect(runModeLine(full, "Saugen und Wischen", "de")?.text).toBe(
      "Saugen und Wischen · Saugstärke Ausgewogen · Wischen Standard, Intensiv",
    );
  });

  it("AC-288: contains no repeated part", () => {
    const text = runModeLine(full, "Saugen und Wischen", "de")?.text ?? "";
    expect(text.split("Saugstärke").length).toBe(2);
    expect(text.split("Wischen").length).toBe(3); // mode label "Saugen und Wischen" plus one prefix
  });

  it("AC-289: vacuum mode shows only the mode and the suction", () => {
    const mode: RunMode = { ...full, mode: "vacuum", fan: "turbo" };
    expect(runModeLine(mode, "Nur Saugen", "de")?.text).toBe("Nur Saugen · Saugstärke Turbo");
  });

  it("AC-289: mop mode shows only the mode, the mop mode and the mop intensity", () => {
    const mode: RunMode = { ...full, mode: "mop", mop_mode: "deep", mop_intensity: "mild" };
    expect(runModeLine(mode, "Nur Wischen", "de")?.text).toBe("Nur Wischen · Wischen Tief, Mild");
  });

  it("AC-289: an unknown mode option shows the raw value followed by all available parts", () => {
    const mode: RunMode = { ...full, mode: "edge_clean" };
    expect(runModeLine(mode, "Edge clean", "de")?.text).toBe(
      "Edge clean · Saugstärke Ausgewogen · Wischen Standard, Intensiv",
    );
  });

  it.each([
    ["custom", "Benutzerdefiniert"],
    ["smart_mode", "Smart"],
  ])("AC-290: mode %s shows only the mode name without parts", (value, label) => {
    const mode: RunMode = { ...full, mode: value };
    expect(runModeLine(mode, label, "de")?.text).toBe(label);
  });

  it("AC-291: a missing suction drops only that part with its separator", () => {
    expect(runModeLine({ ...full, fan: null }, "Saugen und Wischen", "de")?.text).toBe(
      "Saugen und Wischen · Wischen Standard, Intensiv",
    );
  });

  it("AC-306: a missing mop mode gives the mop part with the intensity alone", () => {
    expect(runModeLine({ ...full, mop_mode: null }, "Saugen und Wischen", "de")?.text).toBe(
      "Saugen und Wischen · Saugstärke Ausgewogen · Wischen Intensiv",
    );
  });

  it("AC-291: a missing mop intensity leaves the mop mode alone in the mop part", () => {
    expect(runModeLine({ ...full, mop_intensity: null }, "Saugen und Wischen", "de")?.text).toBe(
      "Saugen und Wischen · Saugstärke Ausgewogen · Wischen Standard",
    );
  });

  it("AC-291: an unknown strength value appears as readable raw value", () => {
    const mode: RunMode = { ...full, fan: "super_quiet" };
    expect(runModeLine(mode, "Saugen und Wischen", "de")?.text).toContain("Saugstärke Super quiet");
  });

  it("AC-291: an unknown mop mode value appears as readable raw value", () => {
    const mode: RunMode = { ...full, mop_mode: "spot_wash" };
    expect(runModeLine(mode, "Saugen und Wischen", "de")?.text).toContain("Wischen Spot wash");
  });

  it("AC-291: an unknown mode starts with the first available part and shows all parts", () => {
    const mode: RunMode = { mode: null, fan: "turbo", mop_mode: "fast", mop_intensity: "extreme" };
    expect(runModeLine(mode, null, "de")?.text).toBe("Saugstärke Turbo · Wischen Schnell, Extrem");
  });

  it("AC-291: without mode and with only one part the line is that part", () => {
    const mode: RunMode = { mode: null, fan: null, mop_mode: null, mop_intensity: "mild" };
    expect(runModeLine(mode, null, "de")?.text).toBe("Wischen Mild");
  });

  it("AC-291: no determinable part gives no line", () => {
    const mode: RunMode = { mode: null, fan: null, mop_mode: null, mop_intensity: null };
    expect(runModeLine(mode, null, "de")).toBeNull();
  });

  it("AC-291: a mode without any relevant determinable part shows just the mode name", () => {
    const mode: RunMode = {
      mode: "vacuum",
      fan: null,
      mop_mode: "standard",
      mop_intensity: "mild",
    };
    expect(runModeLine(mode, "Nur Saugen", "de")?.text).toBe("Nur Saugen");
  });
});

describe("runModeLine: language (AC-304)", () => {
  it("AC-304: English uses Suction and Mop prefixes and English labels", () => {
    expect(runModeLine(full, "Vacuum and mop", "en")?.text).toBe(
      "Vacuum and mop · Suction Balanced · Mop Standard, Intense",
    );
  });

  it("AC-304: English mop mode labels are used", () => {
    const mode: RunMode = { ...full, mop_mode: "deep_plus", mop_intensity: "mild" };
    expect(runModeLine(mode, "Vacuum and mop", "en-GB")?.text).toContain("Mop Deep+, Mild");
  });

  it("AC-304: an undefined language is German", () => {
    expect(runModeLine(full, "Saugen und Wischen", undefined)?.text).toContain("Saugstärke");
  });
});

describe("runModeLine: spoken text (AC-303)", () => {
  it("AC-303: spells out the labels of all four parts in German", () => {
    expect(runModeLine(full, "Saugen und Wischen", "de")?.spoken).toBe(
      "Reinigungsmodus: Saugen und Wischen, Saugstärke: Ausgewogen, Wisch-Modus: Standard, Wisch-Intensität: Intensiv",
    );
  });

  it("AC-303: omits the missing parts from the spoken text", () => {
    expect(runModeLine({ ...full, mop_mode: null }, "Saugen und Wischen", "de")?.spoken).toBe(
      "Reinigungsmodus: Saugen und Wischen, Saugstärke: Ausgewogen, Wisch-Intensität: Intensiv",
    );
  });

  it("AC-303: custom mode is spoken as the mode only", () => {
    expect(runModeLine({ ...full, mode: "custom" }, "Benutzerdefiniert", "de")?.spoken).toBe(
      "Reinigungsmodus: Benutzerdefiniert",
    );
  });
});

describe("expectsModeLine (ADR 0009 reserve_mode_line)", () => {
  const none = { mode: false, fan_speed: false, mop_mode: false, mop_intensity: false };

  it("AC-301: expects no line when no source exists", () => {
    expect(expectsModeLine(none)).toBe(false);
  });

  it.each(["mode", "fan_speed", "mop_mode", "mop_intensity"] as const)(
    "AC-301: expects a line when only the source %s exists",
    (source) => {
      expect(expectsModeLine({ ...none, [source]: true })).toBe(true);
    },
  );
});

describe("MOP_MODE_LABELS (spec table Bezeichnungen Wisch-Modus)", () => {
  it("AC-288: German labels follow the spec", () => {
    expect(MOP_MODE_LABELS.de).toEqual({
      standard: "Standard",
      deep: "Tief",
      deep_plus: "Tief+",
      fast: "Schnell",
      smart_mode: "Smart",
      custom: "Benutzerdefiniert",
    });
  });

  it("AC-304: English labels follow the spec", () => {
    expect(MOP_MODE_LABELS.en).toEqual({
      standard: "Standard",
      deep: "Deep",
      deep_plus: "Deep+",
      fast: "Fast",
      smart_mode: "Smart",
      custom: "Custom",
    });
  });
});
