/** Flags of HA's VacuumEntityFeature that the controls use. */
const FLAGS = {
  pause: 4,
  stop: 8,
  return_home: 16,
  fan_speed: 32,
  send_command: 256,
  start: 8192,
} as const;

export interface Features {
  /** False when the attribute is missing or not a number (AC-13). */
  available: boolean;
  start: boolean;
  pause: boolean;
  stop: boolean;
  return_home: boolean;
  /** The vacuum entity offers fan speeds (AC-194). */
  fan_speed: boolean;
  /** Needed for the room list and room cleaning (AC-35). */
  send_command: boolean;
}

/** Reads the known flags from the raw `supported_features` attribute; unknown bits are ignored. */
export function parseFeatures(raw: unknown): Features {
  if (typeof raw !== "number" || Number.isNaN(raw)) {
    return {
      available: false,
      start: false,
      pause: false,
      stop: false,
      return_home: false,
      fan_speed: false,
      send_command: false,
    };
  }
  const has = (flag: number): boolean => (raw & flag) === flag;
  return {
    available: true,
    start: has(FLAGS.start),
    pause: has(FLAGS.pause),
    stop: has(FLAGS.stop),
    return_home: has(FLAGS.return_home),
    fan_speed: has(FLAGS.fan_speed),
    send_command: has(FLAGS.send_command),
  };
}
