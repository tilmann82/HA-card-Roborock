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
  /** True while the robot is cleaning: switching maps is blocked (AC-29). */
  locked: boolean;
}

const LOCKED_VACUUM_STATE = "cleaning";
const NO_ROOM = new Set(["", "unknown", "unavailable", "none"]);

export function buildMapSelect({ reading, vacuum_state }: MapSelectInput): MapSelectModel {
  const options = Array.isArray(reading?.options)
    ? reading.options.filter((o): o is string => typeof o === "string")
    : [];
  return {
    visible: options.length >= 2,
    options,
    current: reading !== undefined && options.includes(reading.state) ? reading.state : null,
    locked: vacuum_state === LOCKED_VACUUM_STATE,
  };
}

/** The room name to show, or null when the area stays hidden (AC-30). */
export function currentRoomLabel(reading: { state: string } | undefined): string | null {
  const room = reading?.state.trim() ?? "";
  return NO_ROOM.has(room) ? null : room;
}
