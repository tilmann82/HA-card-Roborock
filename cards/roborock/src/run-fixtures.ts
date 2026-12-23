import { type Mock, vi } from "vitest";
import { encodeJob, type Job } from "./core/job-codec";
import type { RoomMap } from "./core/rooms";
import type { RunSources } from "./run-controller";
import type { Hass, HassEntity } from "./types";

/** Entity ids of the run tests (vacuum.robert and its sensors, the selected-map select, the job helper). */
export const IDS = {
  vacuum: "vacuum.robert",
  room: "sensor.robert_current_room",
  status: "sensor.robert_status",
  error: "sensor.robert_vacuum_error",
  select: "select.robert_selected_map",
  helper: "input_text.robert_auftrag",
} as const;

/** Run start in whole seconds (HA server clock); all test times are relative to it. */
export const T = 1_800_000_000;
/** Start of the history window when the job helper was written at T - 2: `min(T - 2, T) - 60`. */
export const W = T - 62;

export type RunHass = Hass & {
  callWS: Mock<(message: Record<string, unknown>) => Promise<unknown>>;
};

/** A state and the second (server clock) of its last change. */
export type StateAt = readonly [state: string, at: number];
export type Live = Partial<Record<keyof typeof IDS, StateAt>>;

const iso = (seconds: number): string => new Date(seconds * 1000).toISOString();

function entityOf(entity_id: string, [state, at]: StateAt): HassEntity {
  const stamp = iso(at);
  return { entity_id, state, last_changed: stamp, last_updated: stamp, attributes: {} };
}

const statesOf = (live: Live): Record<string, StateAt> =>
  Object.fromEntries(
    Object.entries(live)
      .filter((entry): entry is [string, StateAt] => entry[1] !== undefined)
      .map(([role, value]) => [IDS[role as keyof typeof IDS], value]),
  );

/** hass with the given live states; `callWS` answers every message with `answer`. */
export function hassOf(
  live: Live,
  answer: (message: Record<string, unknown>) => Promise<unknown>,
): RunHass {
  const hass: Hass = { states: {}, language: "en" };
  const callWS = vi.fn(answer);
  const full = Object.assign(hass, { callWS }) as unknown as RunHass;
  return withStates(full, statesOf(live));
}

/** Copy of hass (same callWS spy) with these entity states replaced or added; `null` removes one. */
export function withStates(hass: RunHass, updates: Record<string, StateAt | null>): RunHass {
  const states = { ...hass.states };
  for (const [id, value] of Object.entries(updates)) {
    if (value === null) delete states[id];
    else states[id] = entityOf(id, value);
  }
  return { ...hass, states };
}

export const withLive = (hass: RunHass, live: Live): RunHass => withStates(hass, statesOf(live));

/** hass without callWS (e.g. a frontend that does not provide it). */
export function withoutCallWS(hass: RunHass): Hass {
  const { callWS: _callWS, ...rest } = hass;
  return rest;
}

/** A history row: [state, last_changed] or [state, last_changed, last_updated] (seconds). */
export type Row = readonly [state: string, lc: number, lu?: number];
export type History = Partial<Record<keyof typeof IDS, readonly Row[]>>;

/**
 * Answer of `history/history_during_period` with minimal_response and no_attributes in the
 * compressed form of the HA frontend: `s` state, `lu` last_updated, `lc` last_changed only when it
 * differs from `lu`; times are seconds since the epoch (float).
 */
export function historyAnswer(
  history: History,
): Record<string, Array<{ s: string; lu: number; lc?: number }>> {
  const answer: Record<string, Array<{ s: string; lu: number; lc?: number }>> = {};
  for (const [role, rows] of Object.entries(history)) {
    answer[IDS[role as keyof typeof IDS]] = (rows ?? []).map(([s, lc, lu]) =>
      lu === undefined || lu === lc ? { s, lu: lc } : { s, lc, lu },
    );
  }
  return answer;
}

export const MAPS: RoomMap[] = [
  {
    flag: 0,
    name: "",
    rooms: [
      { id: 22, name: "Kitchen" },
      { id: 19, name: "Hallway" },
      { id: 16, name: "Dining room" },
      { id: 17, name: "Bathroom" },
      { id: 18, name: "Guest room" },
    ],
  },
];

/**
 * Helper text of a job that started at T - 2 on map 0 with the rooms Kitchen (22), Hallway (19) and
 * Dining room (16). The job is a set; the plan rows follow the room list of the selected map
 * (`MAPS` here: Kitchen, Hallway, Dining room; in the card tests the get_maps answer sorted by id:
 * Dining room, Hallway, Kitchen), never the order of the segments or of the reports.
 */
export function jobText(job: Partial<Job> = {}): string {
  const text = encodeJob({
    map_flag: 0,
    started_at: T - 2,
    repeat: 1,
    segments: [22, 19, 16],
    ...job,
  });
  if (text === null) throw new Error("fixture: job not encodable");
  return text;
}

export function sourcesOf(overrides: Partial<RunSources> = {}): RunSources {
  return {
    vacuum: IDS.vacuum,
    current_room: IDS.room,
    status: IDS.status,
    error: IDS.error,
    selected_map: IDS.select,
    job_helper: IDS.helper,
    maps: MAPS,
    ...overrides,
  };
}

/** Messages sent through callWS. */
export const historyMessages = (hass: RunHass): Array<Record<string, unknown>> =>
  hass.callWS.mock.calls.map(([message]) => message);

/**
 * The scenario "run in progress, job Kitchen, Hallway, Dining room (a set)" as live states: the sensor
 * reported Kitchen, Hallway and Dining room one after another, Dining room is running now.
 */
export const LIVE_RUNNING: Live = {
  vacuum: ["cleaning", T],
  room: ["Dining room", T + 200],
  status: ["segment_cleaning", T + 1],
  error: ["none", W],
  select: ["Map 0", T - 3600],
  helper: [jobText(), T - 2],
};

/**
 * The history belonging to LIVE_RUNNING: the room sensor reports Kitchen (start state), Hallway at
 * T + 100, Dining room at T + 200. Every planned room that was reported is visited; the order of the
 * reports is not an expected order of the plan.
 */
export const HISTORY_RUNNING: History = {
  vacuum: [
    ["docked", W],
    ["cleaning", T],
  ],
  room: [
    ["Kitchen", W],
    ["Hallway", T + 100],
    ["Dining room", T + 200],
  ],
  status: [
    ["charging", W],
    ["segment_cleaning", T + 1],
  ],
  error: [["none", W]],
};
