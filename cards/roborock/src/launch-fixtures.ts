import type { Job } from "./core/job-codec";
import { type History, jobText, type Live, MAPS, T, W } from "./run-fixtures";

/** A finished run (docked since T + 330, rooms Kitchen, Hallway, Dining room): the old result. */
export const LIVE_DONE: Live = {
  vacuum: ["docked", T + 330],
  room: ["Dining room", T + 200],
  status: ["charging", T + 331],
  error: ["none", W],
  select: ["Map 0", T - 3600],
  helper: [jobText(), T - 2],
};
export const HISTORY_DONE: History = {
  vacuum: [
    ["docked", W],
    ["cleaning", T],
    ["returning", T + 300],
    ["docked", T + 330],
  ],
  room: [
    ["Kitchen", W],
    ["Hallway", T + 100],
    ["Dining room", T + 200],
  ],
  status: [
    ["charging", W],
    ["segment_cleaning", T + 1],
    ["charging", T + 331],
  ],
  error: [["none", W]],
};

/**
 * Server time at which the tests look at the card after the old run: the run docked at T + 330, the
 * resume window (360 s, ADR 0010) expired at T + 690, so the result has been shown for 70 s.
 */
export const AFTER_RUN = T + 330 + 360 + 70;

/** The rooms of the selected map and a job of Kitchen (22) and Hallway (19) written at `at`. */
export const LAUNCH_ROOMS = MAPS[0]?.rooms ?? [];
export const launchJob = (at: number, segments: number[] = [22, 19]): Job => ({
  map_flag: 0,
  started_at: at,
  repeat: 1,
  segments,
});
