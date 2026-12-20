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
