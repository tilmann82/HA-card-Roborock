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

  describe("AC-3: Home Assistant card frame keys are never rejected", () => {
    const base = { type: "custom:roborock-card", entity: "vacuum.robert" };
    const frameKeys: ReadonlyArray<readonly [string, unknown]> = [
      ["grid_options", { columns: 6, rows: 4 }],
      ["layout_options", { grid_columns: 4, grid_rows: 3 }],
      ["view_layout", { column: 2 }],
      ["visibility", [{ condition: "state", entity: "vacuum.robert", state: "docked" }]],
    ];

    it.each(frameKeys)("AC-3: accepts the frame key %s", (key, value) => {
      expect(messageOf({ ...base, [key]: value })).toBe("");
    });

    it("AC-3: accepts all frame keys together", () => {
      expect(messageOf({ ...base, ...Object.fromEntries(frameKeys) })).toBe("");
    });

    it("AC-3: keeps the valid rest of the configuration unchanged next to frame keys", () => {
      const result = validateConfig({
        ...base,
        name: "Robert",
        job_helper: "input_text.robert_job",
        entities: { battery: "sensor.robert_battery" },
        grid_options: { columns: 6, rows: 4 },
      });
      expect(result).toMatchObject({
        ...base,
        name: "Robert",
        job_helper: "input_text.robert_job",
        entities: { battery: "sensor.robert_battery" },
      });
    });

    it("AC-3: still rejects a typo like entiy next to a frame key", () => {
      expect(messageOf({ ...base, entiy: "vacuum.robert", grid_options: { columns: 6 } })).toMatch(
        /Unbekannte Option: entiy/,
      );
    });

    it("AC-3: still rejects a near-miss of a frame key such as grid_option", () => {
      expect(messageOf({ ...base, grid_option: { columns: 6 } })).toMatch(
        /Unbekannte Option: grid_option/,
      );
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

  describe("AC-112: default mode helper entity type (validation part)", () => {
    const base = { type: "custom:roborock-card", entity: "vacuum.robert" };
    const withMode = (cleaning_mode_helper: unknown) => ({ ...base, cleaning_mode_helper });

    it("AC-112: accepts an input_select entity as cleaning_mode_helper", () => {
      expect(validateConfig(withMode("input_select.robert_standardmodus"))).toMatchObject({
        cleaning_mode_helper: "input_select.robert_standardmodus",
      });
    });

    it("AC-112: accepts a configuration without cleaning_mode_helper", () => {
      expect(validateConfig(base)).not.toHaveProperty("cleaning_mode_helper");
    });

    it("AC-112: treats an emptied cleaning_mode_helper from the editor as unset", () => {
      expect(validateConfig(withMode(""))).not.toHaveProperty("cleaning_mode_helper");
    });

    it("AC-112: names the option cleaning_mode_helper when the entity is not an input_select", () => {
      expect(messageOf(withMode("input_text.robert_job"))).toMatch(/cleaning_mode_helper/);
    });

    it("AC-112: names the expected entity type input_select", () => {
      expect(messageOf(withMode("input_text.robert_job"))).toMatch(/input_select/);
    });

    it("AC-112: names the option cleaning_mode_helper when the value is not text", () => {
      expect(messageOf(withMode(12))).toMatch(/cleaning_mode_helper/);
    });

    it("AC-112: rejects a select entity (the device select is not the helper)", () => {
      expect(messageOf(withMode("select.robert_cleaning_mode"))).toMatch(/input_select/);
    });
  });

  describe("AC-7: cleared optional fields from the editor count as unset", () => {
    const base = { type: "custom:roborock-card", entity: "vacuum.robert" };
    const cleared: ReadonlyArray<readonly [string, unknown]> = [
      ["empty string", ""],
      ["whitespace only", "   "],
      ["undefined", undefined],
    ];

    describe.each(cleared)("when a value is %s", (_label, value) => {
      it("AC-7: tolerates a cleared name", () => {
        expect(messageOf({ ...base, name: value })).toBe("");
      });

      it("AC-7: omits a cleared name from the result", () => {
        expect(validateConfig({ ...base, name: value })).not.toHaveProperty("name");
      });

      it("AC-7: tolerates a cleared job_helper", () => {
        expect(messageOf({ ...base, job_helper: value })).toBe("");
      });

      it("AC-7: omits a cleared job_helper from the result", () => {
        expect(validateConfig({ ...base, job_helper: value })).not.toHaveProperty("job_helper");
      });

      it("AC-7: tolerates a cleared role override", () => {
        expect(messageOf({ ...base, entities: { battery: value } })).toBe("");
      });

      it("AC-7: omits a cleared role override from the result", () => {
        const result = validateConfig({ ...base, entities: { battery: value } });
        expect(result.entities ?? {}).not.toHaveProperty("battery");
      });

      it("AC-7: keeps a set role override next to a cleared one", () => {
        const result = validateConfig({
          ...base,
          entities: { battery: value, error: "sensor.robert_error" },
        });
        expect(result.entities).toEqual({ error: "sensor.robert_error" });
      });
    });

    it("AC-7: reduces entities that only hold cleared values to an empty object", () => {
      const result = validateConfig({ ...base, entities: { battery: "", error: undefined } });
      expect(result.entities).toEqual({});
    });

    it("AC-7: still rejects a non-empty job_helper of the wrong domain", () => {
      expect(messageOf({ ...base, job_helper: "input_number.robert_job" })).toMatch(/input_text/);
    });

    it("AC-7: still rejects a non-text role override next to a cleared one", () => {
      expect(messageOf({ ...base, entities: { battery: "", error: 5 } })).toMatch(/error/);
    });

    it("AC-7: still requires entity when other fields are cleared", () => {
      expect(messageOf({ type: base.type, entity: "", name: "", job_helper: "" })).toMatch(
        /entity/,
      );
    });
  });
});
