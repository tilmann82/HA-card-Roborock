import { describe, expect, it } from "vitest";
import {
  buildModePicker,
  type DefaultModeInput,
  type ModeEntity,
  resolveDefaultMode,
} from "./default-mode";

const OPTIONS = ["vacuum", "vac_and_mop", "mop", "custom", "smart_mode"];
const entity = (state: string, options: readonly string[] = OPTIONS): ModeEntity => ({
  state,
  options,
});

const input = (overrides: Partial<DefaultModeInput> = {}): DefaultModeInput => ({
  helper_configured: true,
  helper: entity("mop"),
  select: entity("vac_and_mop"),
  ...overrides,
});

describe("resolveDefaultMode (AC-113 to AC-115)", () => {
  it("AC-115: returns none when no helper is configured", () => {
    expect(resolveDefaultMode(input({ helper_configured: false, helper: null }))).toEqual({
      kind: "none",
    });
  });

  it("AC-115: ignores an existing helper entity when it is not configured", () => {
    expect(resolveDefaultMode(input({ helper_configured: false }))).toEqual({ kind: "none" });
  });

  it("AC-115: falls back when the configured helper does not exist", () => {
    expect(resolveDefaultMode(input({ helper: null }))).toEqual({ kind: "fallback" });
  });

  it.each(["unavailable", "unknown"])("AC-115: falls back when the helper is %s", (state) => {
    expect(resolveDefaultMode(input({ helper: entity(state) }))).toEqual({ kind: "fallback" });
  });

  it("AC-115: falls back before it checks the select when the helper is unavailable", () => {
    expect(resolveDefaultMode(input({ helper: entity("unavailable"), select: null }))).toEqual({
      kind: "fallback",
    });
  });

  it("AC-113: asks to set the mode when the select differs from the helper value", () => {
    expect(resolveDefaultMode(input())).toEqual({ kind: "ready", mode: "mop", set_needed: true });
  });

  it("AC-113: asks for no set when the select already shows the helper value", () => {
    expect(resolveDefaultMode(input({ select: entity("mop") }))).toEqual({
      kind: "ready",
      mode: "mop",
      set_needed: false,
    });
  });

  it("AC-114: blocks with the value when the helper value is not an option of the select", () => {
    expect(resolveDefaultMode(input({ helper: entity("turbo", [...OPTIONS, "turbo"]) }))).toEqual({
      kind: "blocked",
      reason: "value_invalid",
      value: "turbo",
    });
  });

  it("AC-114: blocks when the select has no options attribute at all", () => {
    expect(resolveDefaultMode(input({ select: entity("vac_and_mop", []) }))).toEqual({
      kind: "blocked",
      reason: "value_invalid",
      value: "mop",
    });
  });

  it("AC-114: blocks when the select does not exist", () => {
    expect(resolveDefaultMode(input({ select: null }))).toEqual({
      kind: "blocked",
      reason: "select_unavailable",
      value: "mop",
    });
  });

  it("AC-114: blocks when the select is unavailable", () => {
    expect(resolveDefaultMode(input({ select: entity("unavailable") }))).toEqual({
      kind: "blocked",
      reason: "select_unavailable",
      value: "mop",
    });
  });
});

describe("buildModePicker (AC-121)", () => {
  it("AC-115: is hidden when no helper is configured", () => {
    expect(buildModePicker(input({ helper_configured: false, helper: null })).kind).toBe("hidden");
  });

  it.each([
    ["missing", null],
    ["unavailable", entity("unavailable")],
    ["unknown", entity("unknown")],
  ])("AC-115: shows the unavailable notice when the helper is %s", (_name, helper) => {
    expect(buildModePicker(input({ helper })).kind).toBe("unavailable");
  });

  it("AC-121: is ready with the helper value and the full option list for a matching helper", () => {
    expect(buildModePicker(input())).toEqual({
      kind: "ready",
      value: "mop",
      options: OPTIONS,
      value_valid: true,
    });
  });

  it("AC-121: offers only helper options that are also options of the select, in helper order", () => {
    const helper = entity("mop", ["smart_mode", "turbo", "mop", "vacuum"]);
    expect(buildModePicker(input({ helper })).options).toEqual(["smart_mode", "mop", "vacuum"]);
  });

  it("AC-121: is empty when no helper option is an option of the select", () => {
    expect(buildModePicker(input({ helper: entity("foo", ["foo", "bar"]) })).kind).toBe("empty");
  });

  it("AC-121: is empty when the select has no options", () => {
    expect(buildModePicker(input({ select: null })).kind).toBe("empty");
  });

  it("AC-121: flags a helper value that is not an option of the select", () => {
    const helper = entity("turbo", ["turbo", "mop"]);
    expect(buildModePicker(input({ helper }))).toEqual({
      kind: "ready",
      value: "turbo",
      options: ["mop"],
      value_valid: false,
    });
  });
});
