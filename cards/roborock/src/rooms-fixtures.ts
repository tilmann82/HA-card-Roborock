import { type ControlsHass, ROBOT_FEATURES } from "./controls-fixtures";
import { hassForMapSelect, type MapSelectHassOptions } from "./map-select-fixtures";

/** Rooms of the real robot `vacuum.robert` (spike G-1a); segment ids are string keys. */
export const SPIKE_ROOMS: Record<string, string> = {
  "16": "Esszimmer",
  "17": "Schlafzimmer",
  "18": "Wohnzimmer",
  "19": "Flur",
  "20": "Badezimmer",
  "21": "Gästezimmer",
  "22": "Küche",
};

export const SPIKE_MAPS = [{ flag: 0, name: "", rooms: SPIKE_ROOMS }];

/** Entity-keyed get_maps answer as seen in the frontend (`response["vacuum.robert"].maps`). */
export const keyedResponse = (maps: unknown, entityId = "vacuum.robert") => ({
  context: { id: "ctx" },
  response: { [entityId]: { maps } },
});

export interface RoomsHassOptions extends MapSelectHassOptions {
  /** Answer of roborock.get_maps (whole callService result); defaults to the spike answer. */
  getMaps?: () => Promise<unknown>;
  /** Answer of vacuum.send_command (room cleaning start); defaults to an immediate success. */
  sendCommand?: () => Promise<unknown>;
}

/**
 * hassForMapSelect whose callService answers roborock.get_maps. Defaults to the spike situation:
 * one map, select "Map 0", vacuum docked, supported_features 30524 (contains SEND_COMMAND = 256).
 */
export function hassForRooms(options: RoomsHassOptions = {}): ControlsHass {
  const { getMaps, sendCommand, ...rest } = options;
  return hassForMapSelect({
    supported_features: ROBOT_FEATURES,
    selected: "Map 0",
    options: ["Map 0"],
    callService: (...args: unknown[]) => {
      if (args[0] === "roborock" && args[1] === "get_maps") {
        return getMaps?.() ?? Promise.resolve(keyedResponse(SPIKE_MAPS));
      }
      if (args[0] === "vacuum" && args[1] === "send_command" && sendCommand) return sendCommand();
      return Promise.resolve({ context: {} });
    },
    ...rest,
  });
}

/** The vacuum.send_command calls recorded by the callService spy. */
export const sendCommandCalls = (hass: ControlsHass): unknown[][] =>
  hass.callService.mock.calls.filter((c) => c[0] === "vacuum" && c[1] === "send_command");

/** The get_maps calls recorded by the callService spy. */
export const getMapsCalls = (hass: ControlsHass): unknown[][] =>
  hass.callService.mock.calls.filter((c) => c[0] === "roborock" && c[1] === "get_maps");
