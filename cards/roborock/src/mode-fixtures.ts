import type { ControlsHass } from "./controls-fixtures";
import { hassForRooms, keyedResponse, type RoomsHassOptions, SPIKE_MAPS } from "./rooms-fixtures";

export const HELPER_ID = "input_select.robert_standardmodus";
export const MODE_ID = "select.robert_cleaning_mode";
/** Options of the select "Reinigungsmodus" of the real robot (spike G-2). */
export const MODE_OPTIONS = ["vacuum", "vac_and_mop", "mop", "custom", "smart_mode"];

/** German labels the HA frontend would show for the select options (formatEntityState). */
export const MODE_LABELS_DE: Record<string, string> = {
  vacuum: "Saugen",
  vac_and_mop: "Saugen und Wischen",
  mop: "Wischen",
  custom: "Benutzerdefiniert",
  smart_mode: "Smart-Modus",
};

export interface ModeHassOptions extends Omit<RoomsHassOptions, "callService"> {
  /** State of the default mode helper; `null` omits the helper entity (not present). Default "mop". */
  helper?: string | null;
  /** `options` attribute of the helper; defaults to the options of the select. */
  helperOptions?: unknown;
  /** State of the select "Reinigungsmodus"; `null` omits it. Default "vac_and_mop" (device default). */
  mode?: string | null;
  /** `options` attribute of the select. */
  modeOptions?: unknown;
  /** Answers of the calls; default is an immediate success. */
  selectOption?: () => Promise<unknown>;
  helperSelectOption?: () => Promise<unknown>;
  vacuumStart?: () => Promise<unknown>;
}

/**
 * hassForRooms (spike situation: rooms loaded, SEND_COMMAND, vacuum docked) plus the select
 * "Reinigungsmodus" (role cleaning_mode, device entity) and the user's input_select helper
 * (no device, platform input_select). Neither service changes a state: tests do that with
 * withMode/withHelper (the select follows only after the test lets it, ADR 0006 risk 7).
 */
export function hassForMode(options: ModeHassOptions = {}): ControlsHass {
  const {
    helper = "mop",
    helperOptions = MODE_OPTIONS,
    mode = "vac_and_mop",
    modeOptions = MODE_OPTIONS,
    selectOption,
    helperSelectOption,
    vacuumStart,
    getMaps,
    sendCommand,
    ...rest
  } = options;
  const done = (): Promise<unknown> => Promise.resolve({ context: {} });
  const hass = hassForRooms({
    ...rest,
    getMaps,
    sendCommand,
    callService: (...args: unknown[]) => {
      const [domain, service] = args;
      if (domain === "roborock" && service === "get_maps") {
        return getMaps?.() ?? Promise.resolve(keyedResponse(SPIKE_MAPS));
      }
      if (domain === "vacuum" && service === "send_command") return (sendCommand ?? done)();
      if (domain === "vacuum" && service === "start") return (vacuumStart ?? done)();
      if (domain === "select" && service === "select_option") return (selectOption ?? done)();
      if (domain === "input_select" && service === "select_option") {
        return (helperSelectOption ?? done)();
      }
      return done();
    },
  });

  const states = { ...hass.states };
  const entities = { ...hass.entities };
  if (mode !== null) {
    states[MODE_ID] = {
      entity_id: MODE_ID,
      state: mode,
      attributes: { friendly_name: "Robert Cleaning mode", options: modeOptions },
    };
    entities[MODE_ID] = {
      entity_id: MODE_ID,
      platform: "roborock",
      device_id: "dev_robert",
      translation_key: "cleaning_mode",
    };
  }
  if (helper !== null) {
    states[HELPER_ID] = {
      entity_id: HELPER_ID,
      state: helper,
      attributes: { friendly_name: "Robert Standardmodus", options: helperOptions },
    };
    entities[HELPER_ID] = { entity_id: HELPER_ID, platform: "input_select", device_id: null };
  }
  hass.states = states;
  hass.entities = entities;

  if (options.localized !== false) {
    const base = hass.formatEntityState;
    hass.formatEntityState = (obj, state) => {
      const raw = state ?? obj.state;
      return obj.entity_id === MODE_ID ? (MODE_LABELS_DE[raw] ?? raw) : (base?.(obj, state) ?? raw);
    };
  }
  return hass;
}

/** Copy of `hass` where only one entity changed its state (keeps the callService spy). */
export function withEntityState(hass: ControlsHass, id: string, state: string): ControlsHass {
  const stateObj = hass.states[id];
  if (!stateObj) throw new Error(`fixture: ${id} missing`);
  return { ...hass, states: { ...hass.states, [id]: { ...stateObj, state } } };
}

/** The select "Reinigungsmodus" follows (or does not follow) a select_option call. */
export const withMode = (hass: ControlsHass, state: string): ControlsHass =>
  withEntityState(hass, MODE_ID, state);

export const withHelper = (hass: ControlsHass, state: string): ControlsHass =>
  withEntityState(hass, HELPER_ID, state);

/** The calls of one service recorded by the callService spy. */
export const callsOf = (hass: ControlsHass, domain: string, service: string): unknown[][] =>
  hass.callService.mock.calls.filter((c) => c[0] === domain && c[1] === service);

/** select.select_option calls (the device select "Reinigungsmodus"). */
export const modeCalls = (hass: ControlsHass): unknown[][] =>
  callsOf(hass, "select", "select_option");

/** input_select.select_option calls (the default mode helper, AC-121). */
export const helperCalls = (hass: ControlsHass): unknown[][] =>
  callsOf(hass, "input_select", "select_option");

export const vacuumStartCalls = (hass: ControlsHass): unknown[][] =>
  callsOf(hass, "vacuum", "start");

/** All service calls as "domain.service" in call order, without the room loading. */
export const callOrder = (hass: ControlsHass): string[] =>
  hass.callService.mock.calls
    .map((c) => `${c[0]}.${c[1]}`)
    .filter((name) => name !== "roborock.get_maps");
