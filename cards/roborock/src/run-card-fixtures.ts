import { type Mock, vi } from "vitest";
import type { ControlsHass } from "./controls-fixtures";
import { hassForJob, type JobHassOptions } from "./job-fixtures";
import { keyedResponse } from "./rooms-fixtures";
import { type History, historyAnswer, IDS, LIVE_RUNNING, type Live, T } from "./run-fixtures";

/** hass of the whole card with a `callWS` spy that answers the history request of the run controller. */
export type RunCardHass = ControlsHass & {
  callWS: Mock<(message: Record<string, unknown>) => Promise<unknown>>;
};

/**
 * What the history request answers: rows, a rejection ("unavailable", AC-80), or a promise that
 * the test settles later (loading state, AC-82).
 */
export type HistoryPlan = History | "unavailable" | Promise<History>;

/** The rooms of run-fixtures `MAPS` in the shape of the `roborock.get_maps` answer. */
const RUN_MAPS = [
  {
    flag: 0,
    name: "",
    rooms: {
      "22": "Kitchen",
      "19": "Hallway",
      "16": "Dining room",
      "17": "Bathroom",
      "18": "Guest room",
    },
  },
];

/** Copy of hass (same callService and callWS spies) with the run entities set to these states and times. */
export function withRunLive<H extends ControlsHass>(hass: H, live: Live): H {
  const states = { ...hass.states };
  for (const [role, value] of Object.entries(live)) {
    if (value === undefined) continue;
    const id = IDS[role as keyof typeof IDS];
    const [state, at] = value;
    const stamp = new Date(at * 1000).toISOString();
    states[id] = {
      entity_id: id,
      attributes: {},
      ...states[id],
      state,
      last_changed: stamp,
      last_updated: stamp,
    };
  }
  return { ...hass, states };
}

/**
 * hassForJob (room cleaning spike situation, job helper `input_text.robert_auftrag`, default mode
 * helper "mop" and select "vac_and_mop", language "de") plus the run entities of run-fixtures with
 * server times, and a `callWS` that answers `history/history_during_period` with `history`.
 * The rooms of the selected map "Map 0" are the English names of run-fixtures (Kitchen, Hallway, ...).
 */
export function hassForRunCard(
  live: Live = LIVE_RUNNING,
  history: HistoryPlan = {},
  options: JobHassOptions = {},
): RunCardHass {
  const base = hassForJob({
    job: "",
    getMaps: () => Promise.resolve(keyedResponse(RUN_MAPS)),
    ...options,
  });
  const callWS = vi.fn(async (_message: Record<string, unknown>): Promise<unknown> => {
    if (history === "unavailable") throw new Error("history not available");
    return historyAnswer(await history);
  });
  // An explicit `options.job` (also null or "unavailable") wins over the helper state of `live`.
  const { helper: _helper, ...runLive } = live;
  return withRunLive(Object.assign(base, { callWS }), options.job === undefined ? live : runLive);
}

/** Run start and first states: the robot is docked since a while and nothing is running. */
export const DOCKED_AT = T - 600;
export const LIVE_DOCKED: Live = {
  vacuum: ["docked", DOCKED_AT],
  room: ["Kitchen", DOCKED_AT],
  status: ["charging", DOCKED_AT],
  error: ["none", DOCKED_AT],
  select: ["Map 0", DOCKED_AT],
  helper: ["", DOCKED_AT],
};
export const HISTORY_DOCKED: History = {
  vacuum: [["docked", DOCKED_AT]],
  room: [["Kitchen", DOCKED_AT]],
  status: [["charging", DOCKED_AT]],
  error: [["none", DOCKED_AT]],
};

/** Stopped robot (`idle`) that never ran a room cleaning. */
export const LIVE_IDLE: Live = {
  ...LIVE_DOCKED,
  vacuum: ["idle", DOCKED_AT],
  status: ["idle", DOCKED_AT],
};
export const HISTORY_IDLE: History = {
  ...HISTORY_DOCKED,
  vacuum: [["idle", DOCKED_AT]],
  status: [["idle", DOCKED_AT]],
};

/**
 * Run in progress, job Kitchen, Hallway, Dining room (a set), robot now in the Hallway: Kitchen and
 * Hallway were reported (Kitchen done, Hallway running), Dining room was not reported yet (open); the
 * card is looked at 10 s after the Hallway report. There is no "next" room.
 */
export const LIVE_HALLWAY: Live = { ...LIVE_RUNNING, room: ["Hallway", T + 100] };
export const HISTORY_HALLWAY: History = {
  vacuum: [
    ["docked", T - 62],
    ["cleaning", T],
  ],
  room: [
    ["Kitchen", T - 62],
    ["Hallway", T + 100],
  ],
  status: [
    ["charging", T - 62],
    ["segment_cleaning", T + 1],
  ],
  error: [["none", T - 62]],
};
