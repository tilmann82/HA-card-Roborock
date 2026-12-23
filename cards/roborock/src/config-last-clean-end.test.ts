import { describe, expect, it } from "vitest";
import { validateConfig } from "./config";

const base = { type: "custom:roborock-card", entity: "vacuum.robert" };

const messageOf = (entities: unknown): string => {
  try {
    validateConfig({ ...base, entities });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

describe("validateConfig: entities.last_clean_end (AC-156, AC-157)", () => {
  it("AC-156: keeps a valid override unchanged", () => {
    const result = validateConfig({
      ...base,
      entities: { last_clean_end: "sensor.robert_letztes_reinigungsende" },
    });
    expect(result.entities).toEqual({ last_clean_end: "sensor.robert_letztes_reinigungsende" });
  });

  it("AC-156: treats a cleared field as not set", () => {
    const result = validateConfig({ ...base, entities: { last_clean_end: "" } });
    expect(result.entities).toEqual({});
  });

  it("AC-157: names the option for a value that is no entity id", () => {
    expect(messageOf({ last_clean_end: "abc" })).toContain("entities.last_clean_end");
  });

  it("AC-157: names the expected value with an example sensor id", () => {
    expect(messageOf({ last_clean_end: "abc" })).toContain("sensor.robert_letztes_reinigungsende");
  });

  it("AC-157: names the option for a value that is not text", () => {
    expect(messageOf({ last_clean_end: 42 })).toContain("entities.last_clean_end");
  });

  it("AC-157: does not complain about a well-formed id of a missing entity", () => {
    expect(messageOf({ last_clean_end: "sensor.does_not_exist" })).toBe("");
  });
});
