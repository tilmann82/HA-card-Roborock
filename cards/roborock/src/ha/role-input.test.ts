import { describe, expect, it } from "vitest";
import { resolveRoles } from "../core/roles";
import { hassWithRobertAndDock } from "../test-fixtures";
import { toRoleResolutionInput } from "./role-input";

const config = { entity: "vacuum.robert" };

describe("toRoleResolutionInput (U-1 adapter boundary)", () => {
  it("passes the anchor entity through", () => {
    expect(toRoleResolutionInput(hassWithRobertAndDock(), config).anchor).toBe("vacuum.robert");
  });

  it("derives the domain from the entity id", () => {
    const entities = toRoleResolutionInput(hassWithRobertAndDock(), config).entities;

    expect(entities.find((e) => e.entity_id === "sensor.robert_status")?.domain).toBe("sensor");
  });

  it("takes device_class from the entity state attributes", () => {
    const entities = toRoleResolutionInput(hassWithRobertAndDock(), config).entities;

    expect(entities.find((e) => e.entity_id === "sensor.robert_battery")?.device_class).toBe(
      "battery",
    );
  });

  it("copies the config overrides", () => {
    const input = toRoleResolutionInput(hassWithRobertAndDock(), {
      ...config,
      entities: { battery: "sensor.other" },
    });

    expect(input.overrides).toEqual({ battery: "sensor.other" });
  });

  it("uses empty overrides when the config has none", () => {
    expect(toRoleResolutionInput(hassWithRobertAndDock(), config).overrides).toEqual({});
  });

  it("maps a missing device_id to null", () => {
    const hass = hassWithRobertAndDock();
    hass.entities = { ...hass.entities, "sensor.orphan": { entity_id: "sensor.orphan" } };

    const orphan = toRoleResolutionInput(hass, config).entities.find(
      (e) => e.entity_id === "sensor.orphan",
    );

    expect(orphan?.device_id).toBeNull();
  });

  it("maps hidden identifiers to null and does not throw", () => {
    const hass = hassWithRobertAndDock({ identifiers: false });

    const devices = toRoleResolutionInput(hass, config).devices;

    expect(devices.every((d) => d.identifiers === null)).toBe(true);
  });

  it("does not throw when hass.devices is missing", () => {
    const hass = hassWithRobertAndDock();
    hass.devices = undefined;

    expect(() => toRoleResolutionInput(hass, config)).not.toThrow();
  });

  it("maps the device name", () => {
    const devices = toRoleResolutionInput(hassWithRobertAndDock(), config).devices;

    expect(devices.find((d) => d.id === "dev_robert")?.name).toBe("Robert");
  });

  it("maps a missing device name to null", () => {
    const hass = hassWithRobertAndDock({ names: false });

    const devices = toRoleResolutionInput(hass, config).devices;

    expect(devices.find((d) => d.id === "dev_robert")?.name).toBeNull();
  });

  it("maps the device config_entries", () => {
    const devices = toRoleResolutionInput(hassWithRobertAndDock(), config).devices;

    expect(devices.find((d) => d.id === "dev_robert")?.config_entries).toEqual(["entry_1"]);
  });

  it("maps missing device config_entries to an empty list", () => {
    const hass = hassWithRobertAndDock({ names: false });

    const devices = toRoleResolutionInput(hass, config).devices;

    expect(devices.find((d) => d.id === "dev_robert")?.config_entries).toEqual([]);
  });

  it("maps the entity translation_key", () => {
    const entities = toRoleResolutionInput(hassWithRobertAndDock(), config).entities;

    expect(entities.find((e) => e.entity_id === "sensor.robert_status")?.translation_key).toBe(
      "status",
    );
  });

  it("maps a missing entity translation_key to null", () => {
    const entities = toRoleResolutionInput(hassWithRobertAndDock(), config).entities;

    expect(
      entities.find((e) => e.entity_id === "sensor.robert_battery")?.translation_key,
    ).toBeNull();
  });

  it("passes anchor_found through for a known anchor", () => {
    const result = resolveRoles(toRoleResolutionInput(hassWithRobertAndDock(), config));

    expect(result.anchor_found).toBe(true);
  });

  it("passes anchor_found false through for an unknown anchor", () => {
    const result = resolveRoles(
      toRoleResolutionInput(hassWithRobertAndDock(), { entity: "vacuum.missing" }),
    );

    expect(result.anchor_found).toBe(false);
  });

  it("U-1: with identifiers, the dock role resolves end to end", () => {
    const result = resolveRoles(toRoleResolutionInput(hassWithRobertAndDock(), config));

    expect(result.roles.dock_error).toBe("sensor.robert_dock_error");
  });

  it("U-1: without identifiers and without usable names, the dock is not found and nothing throws", () => {
    const hass = hassWithRobertAndDock({ identifiers: false, names: false });

    const result = resolveRoles(toRoleResolutionInput(hass, config));

    expect(result.roles.dock_error).toBeNull();
  });
});
