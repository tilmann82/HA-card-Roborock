import { describe, expect, it } from "vitest";
import type { ModePicker } from "./default-mode";
import { buildSettingsSummary } from "./settings-summary";

const picker = (overrides: Partial<ModePicker>): ModePicker => ({
  kind: "ready",
  value: "mop",
  options: ["vacuum", "mop"],
  value_valid: true,
  ...overrides,
});

const labels = { mop: "Wischen" };

describe("buildSettingsSummary", () => {
  it("names the localized mode for a valid picker", () => {
    expect(
      buildSettingsSummary({ repeat: 2, picker: picker({}), labels, changeFailed: false }),
    ).toEqual({ repeat: 2, mode: { kind: "mode", label: "Wischen" } });
  });

  it("falls back to the raw option without a label", () => {
    expect(
      buildSettingsSummary({
        repeat: 1,
        picker: picker({ value: "vacuum" }),
        labels,
        changeFailed: false,
      }).mode,
    ).toEqual({ kind: "mode", label: "vacuum" });
  });

  it.each(["hidden", "unavailable"] as const)("names only the repeats for a %s picker", (kind) => {
    expect(
      buildSettingsSummary({ repeat: 3, picker: picker({ kind }), labels, changeFailed: false })
        .mode,
    ).toEqual({ kind: "none" });
  });

  it("asks to check the mode for an invalid value", () => {
    expect(
      buildSettingsSummary({
        repeat: 1,
        picker: picker({ value_valid: false }),
        labels,
        changeFailed: false,
      }).mode,
    ).toEqual({ kind: "check" });
  });

  it("asks to check the mode when no option fits", () => {
    expect(
      buildSettingsSummary({
        repeat: 1,
        picker: picker({ kind: "empty", options: [] }),
        labels,
        changeFailed: false,
      }).mode,
    ).toEqual({ kind: "check" });
  });

  it("asks to check the mode after a failed change", () => {
    expect(
      buildSettingsSummary({ repeat: 1, picker: picker({}), labels, changeFailed: true }).mode,
    ).toEqual({ kind: "check" });
  });
});
