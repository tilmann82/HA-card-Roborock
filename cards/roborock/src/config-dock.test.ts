import { describe, expect, it } from "vitest";
import { validateConfig } from "./config";
import "./index";
import { RoborockCard } from "./roborock-card";

/*
 * Increment 17e (v0.4.1): config and editor for the four dock roles (spec AC-238, AC-63/AC-198 pattern).
 * Contract: entities.dock_mop_drying | dock_mop_washing | dock_dust_emptying | dock_child_lock must be
 * switch entities; the error names the option (`entities.<role>`) and the type `switch`. Editor: four
 * optional fields in the "entities" group, filter domain switch + integration roborock, German labels
 * "Mopp-Trocknung", "Moppwäsche", "Staubentleerung", "Kindersicherung".
 */

const DOCK = [
  ["dock_mop_drying", "Mopp-Trocknung"],
  ["dock_mop_washing", "Moppwäsche"],
  ["dock_dust_emptying", "Staubentleerung"],
  ["dock_child_lock", "Kindersicherung"],
] as const;

const withEntities = (entities: unknown) => ({
  type: "custom:roborock-card",
  entity: "vacuum.robert",
  entities,
});

describe("validateConfig: dock roles need switch entities (AC-238)", () => {
  it.each(DOCK)("AC-238: accepts a switch entity for %s", (role) => {
    expect(validateConfig(withEntities({ [role]: "switch.custom" })).entities).toEqual({
      [role]: "switch.custom",
    });
  });

  it.each(DOCK)("AC-238: rejects a non-switch entity for %s", (role) => {
    expect(() => validateConfig(withEntities({ [role]: "sensor.custom" }))).toThrow(/switch/);
  });

  it.each(DOCK)("AC-238: names the option entities.%s in the error", (role) => {
    expect(() => validateConfig(withEntities({ [role]: "sensor.custom" }))).toThrow(
      `entities.${role}`,
    );
  });

  it.each(DOCK)("AC-238: shows the wrong value in the error for %s", (role) => {
    expect(() => validateConfig(withEntities({ [role]: "light.kitchen" }))).toThrow(
      "light.kitchen",
    );
  });

  it.each(DOCK)(
    "AC-238: rejects a non-text value for %s with an understandable message",
    (role) => {
      expect(() => validateConfig(withEntities({ [role]: "nodot" }))).toThrow(`entities.${role}`);
    },
  );

  it.each(DOCK)("AC-238: treats an emptied %s field as not set", (role) => {
    expect(validateConfig(withEntities({ [role]: "" })).entities).toEqual({});
  });
});

interface Field {
  name: string;
  schema?: Field[];
  selector?: { entity?: { filter?: { integration?: string; domain?: string | string[] } } };
}
interface Form {
  schema: Field[];
  computeLabel?: (field: Field) => string;
  computeHelper?: (field: Field) => string | undefined;
}
const form = (): Form => (RoborockCard as unknown as { getConfigForm(): Form }).getConfigForm();
const field = (name: string): Field | undefined =>
  form()
    .schema.find((f) => f.name === "entities")
    ?.schema?.find((f) => f.name === name);

describe("editor schema: dock fields (AC-238)", () => {
  it.each(DOCK)("AC-238: offers a field for %s", (role) => {
    expect(field(role)).toBeDefined();
  });

  it.each(DOCK)("AC-238: restricts %s to the switch domain", (role) => {
    expect(field(role)?.selector?.entity?.filter?.domain).toBe("switch");
  });

  it.each(DOCK)("AC-238: restricts %s to the roborock integration", (role) => {
    expect(field(role)?.selector?.entity?.filter?.integration).toBe("roborock");
  });

  it.each(DOCK)("AC-238: labels %s in German", (role, label) => {
    const f = field(role);
    expect(f ? form().computeLabel?.(f) : undefined).toBe(label);
  });

  it.each(DOCK)("AC-238: explains that empty means automatic detection for %s", (role) => {
    const f = field(role);
    expect(f ? form().computeHelper?.(f) : undefined).toMatch(/automatisch/);
  });
});
