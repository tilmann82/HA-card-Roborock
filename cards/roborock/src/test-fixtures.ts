import type { Hass } from "./types";

/** Fake hass with the reference device of the user: vacuum.robert (platform roborock). */
export function hassWithRobert(): Hass {
  return {
    states: {
      "vacuum.robert": {
        entity_id: "vacuum.robert",
        state: "docked",
        attributes: { friendly_name: "Robert", supported_features: 30524 },
      },
      "sensor.robert_battery": {
        entity_id: "sensor.robert_battery",
        state: "100",
        attributes: { device_class: "battery", unit_of_measurement: "%" },
      },
      "input_text.robert_job": {
        entity_id: "input_text.robert_job",
        state: "",
        attributes: { max: 255 },
      },
    },
    entities: {
      "vacuum.robert": {
        entity_id: "vacuum.robert",
        platform: "roborock",
        device_id: "dev_robert",
      },
      "sensor.robert_battery": {
        entity_id: "sensor.robert_battery",
        platform: "roborock",
        device_id: "dev_robert",
      },
    },
  };
}

/**
 * Fake hass with Robert and his dock as separate device. `identifiers: false` simulates a
 * non-admin user (no identifiers in hass.devices); `names: false` additionally removes the names.
 */
export function hassWithRobertAndDock(
  options: { identifiers?: boolean; names?: boolean } = {},
): Hass {
  const { identifiers = true, names = true } = options;
  const reg = (entity_id: string, device_id: string | null, translation_key: string | null) => ({
    entity_id,
    platform: "roborock",
    device_id,
    translation_key,
  });
  const state = (entity_id: string, attributes: Record<string, unknown> = {}) => ({
    entity_id,
    state: "unknown",
    attributes,
  });
  return {
    states: {
      "vacuum.robert": state("vacuum.robert", { supported_features: 30524 }),
      "sensor.robert_status": state("sensor.robert_status"),
      "sensor.robert_battery": state("sensor.robert_battery", { device_class: "battery" }),
      "sensor.robert_dock_error": state("sensor.robert_dock_error"),
    },
    entities: {
      "vacuum.robert": reg("vacuum.robert", "dev_robert", null),
      "sensor.robert_status": reg("sensor.robert_status", "dev_robert", "status"),
      "sensor.robert_battery": reg("sensor.robert_battery", "dev_robert", null),
      "sensor.robert_dock_error": reg("sensor.robert_dock_error", "dev_robert_dock", "dock_error"),
    },
    devices: {
      dev_robert: {
        id: "dev_robert",
        name: names ? "Robert" : null,
        ...(identifiers
          ? { identifiers: [["roborock", "duid_robert"]] as Array<[string, string]> }
          : {}),
        via_device_id: null,
        config_entries: names ? ["entry_1"] : [],
      },
      dev_robert_dock: {
        id: "dev_robert_dock",
        name: names ? "Robert Dock" : null,
        ...(identifiers
          ? { identifiers: [["roborock", "duid_robert_dock"]] as Array<[string, string]> }
          : {}),
        via_device_id: null,
        config_entries: names ? ["entry_1"] : [],
      },
    },
  };
}

/** Fake hass with a vacuum from another integration listed before the Roborock one. */
export function hassWithForeignVacuumFirst(): Hass {
  const robert = hassWithRobert();
  return {
    states: {
      "vacuum.aaa_other": {
        entity_id: "vacuum.aaa_other",
        state: "docked",
        attributes: {},
      },
      ...robert.states,
      "vacuum.zeta_roborock": {
        entity_id: "vacuum.zeta_roborock",
        state: "docked",
        attributes: {},
      },
    },
    entities: {
      "vacuum.aaa_other": {
        entity_id: "vacuum.aaa_other",
        platform: "tuya",
        device_id: "dev_other",
      },
      ...robert.entities,
      "vacuum.zeta_roborock": {
        entity_id: "vacuum.zeta_roborock",
        platform: "roborock",
        device_id: "dev_zeta",
      },
    },
  };
}

/** Fake hass without any Roborock vacuum. */
export function hassWithoutRoborock(): Hass {
  return {
    states: {
      "vacuum.aaa_other": {
        entity_id: "vacuum.aaa_other",
        state: "docked",
        attributes: {},
      },
      "sensor.temp": { entity_id: "sensor.temp", state: "21", attributes: {} },
    },
    entities: {
      "vacuum.aaa_other": {
        entity_id: "vacuum.aaa_other",
        platform: "tuya",
        device_id: "dev_other",
      },
    },
  };
}
