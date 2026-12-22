/** Neutral reading of the map select entity ("Ausgewählte Karte"). */
export interface MapSelectReading {
  state: string;
  /** Raw `options` attribute; may be missing or malformed. */
  options: unknown;
}

export interface MapSelectInput {
  reading: MapSelectReading | undefined;
  /** State of the vacuum entity, or null when it is not known. */
  vacuum_state: string | null;
}

export interface MapSelectModel {
  /** Only with at least two maps; otherwise there is nothing to choose. */
  visible: boolean;
  options: string[];
  /** The selected option, or null when the select has no usable state. */
  current: string | null;
  /** True while the robot is cleaning, paused or returning: switching maps is blocked (AC-29). */
  locked: boolean;
  /** The select is found but unavailable/unknown: disabled picker with a hint (AC-110). */
  unavailable: boolean;
}

const LOCKED_VACUUM_STATES = new Set(["cleaning", "paused", "returning"]);
const UNAVAILABLE_STATES = new Set(["unavailable", "unknown"]);
const NO_ROOM = new Set(["", "unknown", "unavailable", "none"]);

export function buildMapSelect({ reading, vacuum_state }: MapSelectInput): MapSelectModel {
  const options = Array.isArray(reading?.options)
    ? reading.options.filter((o): o is string => typeof o === "string")
    : [];
  const unavailable =
    reading !== undefined && UNAVAILABLE_STATES.has(reading.state) && options.length !== 1;
  return {
    visible: options.length >= 2 || unavailable,
    options,
    current: reading !== undefined && options.includes(reading.state) ? reading.state : null,
    locked: vacuum_state !== null && LOCKED_VACUUM_STATES.has(vacuum_state),
    unavailable,
  };
}

/** The room name to show, or null when the area stays hidden (AC-30). */
export function currentRoomLabel(reading: { state: string } | undefined): string | null {
  const room = reading?.state.trim() ?? "";
  return NO_ROOM.has(room) ? null : room;
}
