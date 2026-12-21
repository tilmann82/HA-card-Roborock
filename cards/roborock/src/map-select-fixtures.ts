import { type ControlsHass, type ControlsHassOptions, hassForControls } from "./controls-fixtures";

export const SELECT_ID = "select.robert_selected_map";
export const ROOM_ID = "sensor.robert_current_room";
export const IMG_GROUND = "image.robert_erdgeschoss";
export const IMG_UPPER = "image.robert_obergeschoss";
const IMAGE_STATE = "2026-12-21T10:00:00+00:00";

export interface MapSelectHassOptions extends ControlsHassOptions {
  /** State of the map select; `null` omits the select entity (role not found). */
  selected?: string | null;
  /** `options` attribute of the select. */
  options?: unknown;
  /** Which image entities exist: both maps, or only the ground floor. */
  images?: "both" | "ground";
  /** State of the current room sensor; `null` omits the sensor. */
  room?: string | null;
}

const entry = (entity_id: string, translation_key: string | null) => ({
  entity_id,
  platform: "roborock",
  device_id: "dev_robert",
  translation_key,
});

/**
 * hassForControls (vacuum.robert, callService spy) for a robot with two maps: select
 * "Erdgeschoss"/"Obergeschoss", one image entity per map and a current room sensor.
 * Default vacuum state is "docked" so that the map select is not locked.
 * Friendly names follow the integration: "<device> <map name>".
 */
export function hassForMapSelect(options: MapSelectHassOptions = {}): ControlsHass {
  const {
    selected = "Erdgeschoss",
    options: selectOptions = ["Erdgeschoss", "Obergeschoss"],
    images = "both",
    room = "Küche",
    vacuum_state = "docked",
    ...controls
  } = options;
  const hass = hassForControls({ vacuum_state, ...controls });
  const states = { ...hass.states };
  const entities = { ...hass.entities };

  const addImage = (id: string, friendly_name: string, token: string) => {
    states[id] = {
      entity_id: id,
      state: IMAGE_STATE,
      last_updated: IMAGE_STATE,
      attributes: {
        friendly_name,
        access_token: token,
        entity_picture: `/api/image_proxy/${id}?token=${token}`,
      },
    };
    entities[id] = entry(id, null);
  };
  addImage(IMG_GROUND, "Robert Erdgeschoss", "tokG");
  if (images === "both") addImage(IMG_UPPER, "Robert Obergeschoss", "tokO");

  if (selected !== null) {
    states[SELECT_ID] = {
      entity_id: SELECT_ID,
      state: selected,
      attributes: { friendly_name: "Robert Selected map", options: selectOptions },
    };
    entities[SELECT_ID] = entry(SELECT_ID, "selected_map");
  }
  if (room !== null) {
    states[ROOM_ID] = {
      entity_id: ROOM_ID,
      state: room,
      attributes: { friendly_name: "Robert Current room" },
    };
    entities[ROOM_ID] = entry(ROOM_ID, "current_room");
  }
  hass.states = states;
  hass.entities = entities;
  return hass;
}

/** Copy of `hass` where only the state of one entity changed (keeps the callService spy). */
function withState(hass: ControlsHass, id: string, state: string): ControlsHass {
  const stateObj = hass.states[id];
  if (!stateObj) throw new Error(`fixture: ${id} missing`);
  return { ...hass, states: { ...hass.states, [id]: { ...stateObj, state } } };
}

export const withSelectedMap = (hass: ControlsHass, state: string): ControlsHass =>
  withState(hass, SELECT_ID, state);

export const withCurrentRoom = (hass: ControlsHass, state: string): ControlsHass =>
  withState(hass, ROOM_ID, state);
