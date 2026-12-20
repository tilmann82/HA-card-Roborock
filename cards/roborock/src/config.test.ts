import { describe, expect, it } from "vitest";
import { validateConfig } from "./config";

const messageOf = (config: unknown): string => {
  try {
    validateConfig(config);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

describe("validateConfig", () => {
  it("accepts a minimal configuration with a vacuum entity", () => {
    const result = validateConfig({ type: "custom:roborock-card", entity: "vacuum.robert" });
    expect(result).toMatchObject({ entity: "vacuum.robert" });
  });

  it("keeps a valid job helper of domain input_text", () => {
    const result = validateConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      job_helper: "input_text.robert_job",
    });
    expect(result).toMatchObject({ job_helper: "input_text.robert_job" });
  });

  it("accepts a valid role override", () => {
    const result = validateConfig({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      entities: { battery: "sensor.robert_battery" },
    });
    expect(result).toMatchObject({ entities: { battery: "sensor.robert_battery" } });
  });

  describe("AC-1: missing vacuum entity", () => {
    it("AC-1: names the missing option entity when the configuration has none", () => {
      expect(messageOf({ type: "custom:roborock-card" })).toMatch(/entity/);
    });

    it("AC-1: names the missing option when entity is an empty string", () => {
      expect(messageOf({ type: "custom:roborock-card", entity: "" })).toMatch(/entity/);
    });

    it("AC-1: rejects a configuration that is not an object", () => {
      expect(() => validateConfig(undefined)).toThrow();
    });
  });

  describe("AC-2: entity is not a vacuum", () => {
    it("AC-2: names the expected entity type vacuum", () => {
      expect(messageOf({ type: "custom:roborock-card", entity: "sensor.robert_battery" })).toMatch(
        /vacuum/,
      );
    });

    it("AC-2: names the option entity", () => {
      expect(messageOf({ type: "custom:roborock-card", entity: "sensor.robert_battery" })).toMatch(
        /entity/,
      );
    });

    it("AC-2: mentions the offending value", () => {
      expect(messageOf({ type: "custom:roborock-card", entity: "sensor.robert_battery" })).toMatch(
        /sensor\.robert_battery/,
      );
    });
  });

  describe("AC-3: unknown options and wrong value types", () => {
    it("AC-3: names an unknown option", () => {
      expect(
        messageOf({ type: "custom:roborock-card", entity: "vacuum.robert", colour: "red" }),
      ).toMatch(/colour/);
    });

    it("AC-3: names the option when name is not text", () => {
      expect(
        messageOf({ type: "custom:roborock-card", entity: "vacuum.robert", name: 42 }),
      ).toMatch(/name/);
    });

    it("AC-3: names the option when entities is not an object", () => {
      expect(
        messageOf({ type: "custom:roborock-card", entity: "vacuum.robert", entities: "sensor.x" }),
      ).toMatch(/entities/);
    });

    const withUnknownRole = {
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      entities: { bogus: "sensor.x" },
    };

    it("AC-3: names the option entities for an unknown role", () => {
      expect(messageOf(withUnknownRole)).toMatch(/entities/);
    });

    it("AC-3: names the unknown role inside entities", () => {
      expect(messageOf(withUnknownRole)).toMatch(/bogus/);
    });

    it("AC-3: names the option type when type is a number", () => {
      expect(messageOf({ type: 42, entity: "vacuum.robert" })).toMatch(/type/);
    });

    it("AC-3: names the option type when type is an object", () => {
      expect(messageOf({ type: { a: 1 }, entity: "vacuum.robert" })).toMatch(/type/);
    });

    it("AC-3: keeps a text type as set by Home Assistant", () => {
      expect(validateConfig({ type: "custom:roborock-card", entity: "vacuum.robert" }).type).toBe(
        "custom:roborock-card",
      );
    });

    it("AC-3: names the role when an override is not an entity id string", () => {
      expect(
        messageOf({
          type: "custom:roborock-card",
          entity: "vacuum.robert",
          entities: { battery: 5 },
        }),
      ).toMatch(/battery/);
    });

    it("AC-3: names the option when entity is not text", () => {
      expect(messageOf({ type: "custom:roborock-card", entity: 7 })).toMatch(/entity/);
    });
  });

  describe("AC-63: job helper entity type (validation part)", () => {
    const withHelper = (job_helper: unknown) => ({
      type: "custom:roborock-card",
      entity: "vacuum.robert",
      job_helper,
    });

    it("AC-63: names the option job_helper when the entity is not an input_text", () => {
      expect(messageOf(withHelper("input_number.robert_job"))).toMatch(/job_helper/);
    });

    it("AC-63: names the expected entity type input_text", () => {
      expect(messageOf(withHelper("input_number.robert_job"))).toMatch(/input_text/);
    });

    it("AC-63: names the option job_helper when the value is not text", () => {
      expect(messageOf(withHelper(12))).toMatch(/job_helper/);
    });
  });
});
