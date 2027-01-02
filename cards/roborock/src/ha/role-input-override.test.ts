import { describe, expect, it } from "vitest";
import { resolveRoles } from "../core/roles";
import { hassWithRobert } from "../test-fixtures";
import { toRoleResolutionInput } from "./role-input";

/* Increment 20a (ADR 0009 decision 3): an override without registry entry counts only while it has a state. */

const config = { entity: "vacuum.robert" };
const withState = (entityId: string) => {
  const hass = hassWithRobert();
  return {
    ...hass,
    states: {
      ...hass.states,
      [entityId]: { entity_id: entityId, state: "standard", attributes: {} },
    },
  };
};

describe("resolveRoles via toRoleResolutionInput: override without registry entry (AC-198, AC-305)", () => {
  it("AC-305: takes over a mop_mode override that has a state but no registry entry", () => {
    const input = toRoleResolutionInput(withState("select.custom_mode"), {
      ...config,
      entities: { mop_mode: "select.custom_mode" },
    });
    expect(resolveRoles(input).roles.mop_mode).toBe("select.custom_mode");
  });

  it("AC-305: drops a mop_mode override that has neither a registry entry nor a state", () => {
    const input = toRoleResolutionInput(hassWithRobert(), {
      ...config,
      entities: { mop_mode: "select.custom_mode" },
    });
    expect(resolveRoles(input).invalid_overrides).toEqual(["mop_mode"]);
  });

  it("AC-198: drops a mop_intensity override that has neither a registry entry nor a state", () => {
    const input = toRoleResolutionInput(hassWithRobert(), {
      ...config,
      entities: { mop_intensity: "select.custom_mop" },
    });
    expect(resolveRoles(input).roles.mop_intensity).toBeNull();
  });
});
