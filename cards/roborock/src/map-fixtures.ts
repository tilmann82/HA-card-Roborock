import { type ControlsHass, hassForControls } from "./controls-fixtures";
import type { StatusHassOptions } from "./status-fixtures";

export const MAP_IMAGE_ID = "image.robert_map";
export const MAP_STATE_1 = "2026-12-21T10:00:00+00:00";
export const MAP_STATE_2 = "2026-12-21T10:00:05+00:00";

export interface MapHassOptions extends StatusHassOptions {
  /** State of the image entity; `null` omits the entity (role not found). */
  map_state?: string | null;
  token?: string;
}

/** hassForControls (vacuum.robert, callService spy) plus a detected Roborock image entity. */
export function hassForMap(options: MapHassOptions = {}): ControlsHass {
  const { map_state = MAP_STATE_1, token = "tok1", ...status } = options;
  const hass = hassForControls(status);
  if (map_state === null) return hass;
  hass.states = {
    ...hass.states,
    [MAP_IMAGE_ID]: {
      entity_id: MAP_IMAGE_ID,
      state: map_state,
      last_updated: map_state === "unavailable" ? MAP_STATE_1 : map_state,
      attributes: {
        friendly_name: "Robert Map 0",
        access_token: token,
        entity_picture: `/api/image_proxy/${MAP_IMAGE_ID}?token=${token}`,
      },
    },
  };
  hass.entities = {
    ...hass.entities,
    [MAP_IMAGE_ID]: {
      entity_id: MAP_IMAGE_ID,
      platform: "roborock",
      device_id: "dev_robert",
      translation_key: null,
    },
  };
  return hass;
}

/** Copy of `hass` where only the image entity changed (new state, new token). */
export function withMapState(hass: ControlsHass, state: string, token = "tok1"): ControlsHass {
  const image = hass.states[MAP_IMAGE_ID];
  if (!image) throw new Error("fixture: image entity missing");
  return {
    ...hass,
    states: {
      ...hass.states,
      [MAP_IMAGE_ID]: {
        ...image,
        state,
        last_updated: state === "unavailable" ? (image.last_updated ?? MAP_STATE_1) : state,
        attributes: {
          ...image.attributes,
          access_token: token,
          entity_picture: `/api/image_proxy/${MAP_IMAGE_ID}?token=${token}`,
        },
      },
    },
  };
}

/** Copy of `hass` where only an unrelated entity changed. */
export function withUnrelatedChange(hass: ControlsHass): ControlsHass {
  return {
    ...hass,
    states: {
      ...hass.states,
      "sensor.robert_battery": {
        entity_id: "sensor.robert_battery",
        state: "70",
        attributes: { device_class: "battery", unit_of_measurement: "%" },
      },
    },
  };
}
