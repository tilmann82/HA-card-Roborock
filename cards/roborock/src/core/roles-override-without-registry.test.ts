import { describe, expect, it } from "vitest";
import { type RoleResolutionInput, resolveRoles } from "./roles";
import { robertDevices, robertEntities } from "./roles.fixtures";

/*
 * Increment 20a (v0.4.3, ADR 0009 decision 3): `OVERRIDE_WITHOUT_REGISTRY` replaces the card's fallback
 * `mopIntensityId`. For the roles mop_intensity and mop_mode an override is taken over although the entity is
 * not in the registry (`entities`); config.ts has already checked the domain. All other roles keep AC-18.
 */

const input = (overrides: RoleResolutionInput["overrides"]): RoleResolutionInput => ({
  anchor: "vacuum.robert",
  entities: robertEntities(),
  devices: robertDevices(),
  overrides,
});

describe("resolveRoles: override without registry entry (AC-198, AC-305)", () => {
  it("AC-305: takes over a mop_mode override that is not in the registry", () => {
    expect(resolveRoles(input({ mop_mode: "select.custom_mode" })).roles.mop_mode).toBe(
      "select.custom_mode",
    );
  });

  it("AC-305: does not report such a mop_mode override as invalid", () => {
    expect(resolveRoles(input({ mop_mode: "select.custom_mode" })).invalid_overrides).toEqual([]);
  });

  it("AC-198: takes over a mop_intensity override that is not in the registry", () => {
    expect(resolveRoles(input({ mop_intensity: "select.custom_mop" })).roles.mop_intensity).toBe(
      "select.custom_mop",
    );
  });

  it("AC-198: does not report such a mop_intensity override as invalid", () => {
    expect(resolveRoles(input({ mop_intensity: "select.custom_mop" })).invalid_overrides).toEqual(
      [],
    );
  });

  it("AC-305: leaves the other roles unchanged next to an unregistered mop_mode override", () => {
    expect(resolveRoles(input({ mop_mode: "select.custom_mode" })).roles.mop_intensity).toBe(
      "select.robert_mop_intensity",
    );
  });

  it("AC-18: still drops an unregistered override of another role (battery)", () => {
    expect(resolveRoles(input({ battery: "sensor.gone" })).roles.battery).toBeNull();
  });

  it("AC-18: still reports an unregistered override of another role as invalid", () => {
    expect(resolveRoles(input({ cleaning_mode: "select.gone" })).invalid_overrides).toEqual([
      "cleaning_mode",
    ]);
  });
});
