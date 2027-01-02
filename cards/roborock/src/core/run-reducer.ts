/**
 * Pure run reducer: follows one cleaning run from vacuum, room, error and status events and maps it
 * onto the plan of the job helper (ADR 0006, decision 3, addendum v0.3.1 N-2; AC-68 to AC-79).
 *
 * Contract (tests in run-reducer-visited.test.ts):
 * - `reduce(state, event)` is pure and deterministic. Time only enters through `event.at` (whole or
 *   fractional seconds since the epoch, same unit as `Job.started_at`); there is no timer in the
 *   reducer. Time passes through `clock` events; `nextDeadline(state)` names when one is needed.
 *   Events must arrive in non-decreasing `at` order. `reduce` never mutates `state`, never throws, and
 *   `RunState` is plain serializable data (structuredClone-able).
 * - `unavailable` and `unknown` vacuum states are skipped: the last known state counts as predecessor
 *   (AC-142). They never end a run and change nothing.
 * - Run start: only vacuum `docked`/`idle` -> `cleaning`. `idle` on an active run ends it at once
 *   (AC-338). `docked` does not end it: it suspends the run (ADR 0010 AF-2, AC-322, AC-324). During the
 *   suspension rows, plan and start time stay as they are, room values only update the room sensor
 *   (AC-330), `idle`, `returning`, `paused` and `error` change nothing about the window (AC-338), and a
 *   further `docked` does not restart it. `cleaning` within `RESUME_WINDOW_SECONDS` (360 s from the
 *   first `docked`, limit inclusive) resumes the same run, no new run start (AC-321, AC-326, AC-335).
 *   The window ends the run at the deadline (`nextDeadline`; rated before the next event: a vacuum event
 *   strictly after it, any other event from it on). Rating: only `returning` -> `docked` (as first
 *   `docked`) without further open rooms completes the run and closes the running room as done (AC-76,
 *   AC-325); every other end (`docked` without `returning`, other open rooms, `idle`) keeps the running
 *   room open (phase `aborted`). `paused` ends with `returning`. The prior grace period rests during
 *   the suspension (AC-339).
 *   Whole home runs (AC-177 to AC-179, ADR W-4) end depending on the case: `completed` (all rooms
 *   reported), `ended` ("run ended"; rooms never reported are marked `unreported`) or `aborted`.
 * - New start in the suspension (ADR 0010 E-5, AF-7, AC-341): an own `launch` ends the suspended run at
 *   once; a `plan` event does so when its job is new: `job.started_at >= since - 30` and
 *   `job.started_at > run start + 30` (else it is a repeat of the old job or a late plan, AC-141). The
 *   next `cleaning` then begins a new run.
 * - Stop / "to dock" from the card (`card_end`, AF-6, AC-327): ends a suspended run at once with the rating
 *   of its first `docked`; an active run ends with the next `docked` or `idle`, without a window. No
 *   effect without an active run.
 * - End over the home status (AF-8, AC-342 to AC-348): a drive home (vacuum `returning`, beginning `R`
 *   = `vacuum_since`) that reported the status `returning_home` ends the run at once with the following
 *   `docked` (time `D`): no suspension, no window, `RunView.ended_at` = `D`, rating as for the window end
 *   (`returning` -> `docked`). The status counts when `home_at >= R - 1` and no other status value came
 *   after it before `D - 1`. The tolerance `SAME_TIME_SECONDS` makes the order of vacuum and status of
 *   the same second irrelevant (times carry fractions of seconds). If the `docked` came first, a
 *   `returning_home` within 1 s of it ends the just begun suspension. Without such a status (no sensor,
 *   other value, aborted drive, pause) the window rules apply (AC-346). Live and replay get the same
 *   result from the same events (AC-347).
 * - Standing result (AC-344, AC-345, K-8): a run that follows a home end without getting a plan does not
 *   replace the result (`Machine.held`); a run with a plan, an own `launch` or a late plan (AC-141)
 *   does. A window end does not hold (AC-145). `selectRunView` shows the held result while the current
 *   run has no plan. A cleaning after a home end is never a resume (AC-326 applies to interruptions).
 * - Note (AC-329, AC-331, AC-343): `RunView.interruption` is set in a suspension at vacuum `docked`
 *   (`DOCK_NOTE_STATUSES`, every other status value, no sensor: "docked") and in the result of a home
 *   end at vacuum `docked` (only `AFTER_RUN_NOTE_STATUSES`, else null); never the raw value.
 * - Run mode (ADR 0009, AC-291 to AC-294): `mode` events only update the latest value per part; the run
 *   takes a snapshot of them at its start (settle time 0) and keeps it, also in the result, until the next
 *   run. The reducer is order-based and ignores `at` for mode events: a mode event counts for a run if it
 *   is fed before the run-start vacuum event, otherwise for the next run. The controller orders equal
 *   stamps mode before vacuum (RANK), also in the replay.
 * - F-8: the status `cleaning` drops a room plan only until the first interruption (AC-340).
 * - Prior value (AC-146, AC-164, AC-165): the room value at the run start is only a prior value. It
 *   counts as a real report when the sensor changes (the new value counts, the prior never) or when
 *   the grace period `PRIOR_GRACE_SECONDS` (85 s of vacuum state `cleaning` since the run start;
 *   pause, error and `returning` hold it) expires: then the prior counts, rated at the deadline by
 *   the next event of any type, also a `clock` event. Until then the run is `waiting` (AC-147).
 * - Plan: accepted when `job` is valid, `job.map_flag === map_flag`, every segment is in `rooms`,
 *   `-30 <= run start - job.started_at <= 600`, no other run began in
 *   `[job.started_at - 30, run start)`, and the status sensor did not report `cleaning` (whole
 *   cleaning, F-8; not for a whole home plan, W-2: `vacuum.start` causes that status). Otherwise
 *   fallback without plan (AC-78). `RunView.whole_home` marks a whole home plan (AC-173).
 * - Late plan (AC-141): a plan event during an active run without plan is checked against the start of
 *   that run and adopted; rooms reported so far are replayed with their timestamps. Contract for the
 *   controller (increment 13): it must deliver the helper content as `plan` event whenever it changes,
 *   also after the run start; without a known run start no plan is assigned.
 * - Room status: the plan is a set, rows follow the room list. One report of a planned room makes it
 *   running at once, the room that ran before becomes done; a done room that is reported again runs
 *   again (variant B). Rooms outside the plan are passages (`passing`). A name belongs to the running
 *   room of that name, else the first open, else the first done one (AC-140).
 *   Invariant (N-2, variant A): while a run is active no row returns to `open`, so `open` means
 *   "never visited"; only `finish` reopens the running room of an aborted run, after the evaluation.
 * - Error text (AC-120): visible only in vacuum state `error` or `paused`; cleared when the vacuum
 *   leaves them, replaced by a newer error, never visible after the run ended.
 * - Fallback (V-1, AC-77): without plan there are no rows, `total` and `done_count` are 0 and
 *   `current` is the last really reported room. A regular end (`returning` -> `docked`) gives phase
 *   `ended`, every other end `aborted` (AC-153).
 * - View order (AC-150): rows are sorted running, open, done, stable in room list order; the state
 *   itself keeps the room list order (AC-140). In the whole home result (AC-177 to AC-179, ADR W-4)
 *   done rooms come first, then open/unreported ones. `started_at` is the run start (AC-159).
 */
import type { Job } from "./job-codec";
import type { Room } from "./rooms";
import type { RunMode } from "./run-mode";

export type VacuumState =
  "docked" | "idle" | "cleaning" | "paused" | "returning" | "error" | "unavailable" | "unknown";

export type RunEvent =
  | { type: "vacuum"; at: number; state: VacuumState }
  /** Sensor "current room": a room name; null, "", "unknown" or "unavailable" mean no room. */
  | { type: "room"; at: number; room: string | null }
  /** Error sensor; "none" means no error, any other value is remembered during a run (F-7). */
  | { type: "error"; at: number; error: string }
  /** Time passes (v0.3.2, ADR 0006 V-2): lets a deadline from `nextDeadline` expire. */
  | { type: "clock"; at: number }
  /** Own start call returned successfully (v0.3.2, ADR 0006 V-1); `job` null = helper not written. */
  | {
      type: "launch";
      at: number;
      job: Job | null;
      rooms: readonly Room[];
      /** Status sensor value when the start was triggered (Y-1); absent = no sensor. */
      status_before?: string | null;
    }
  /** Status sensor, e.g. "segment_cleaning", "cleaning", "washing_the_mop". */
  | { type: "status"; at: number; status: string }
  /** Stop or "to dock" from the card (AF-6): the run ends at once or with the next `docked`/`idle`. */
  | { type: "card_end"; at: number }
  /** One part of the run mode (ADR 0009): `value` is the raw option; empty/unavailable/unknown = unknown. */
  | { type: "mode"; at: number; part: keyof RunMode; value: string | null }
  /** Helper content: decoded job (null = empty or invalid), selected map flag, rooms of that map. */
  | {
      type: "plan";
      at: number;
      job: Job | null;
      map_flag: number | null;
      rooms: readonly Room[];
    };

/** Opaque, plain serializable state; the shape is up to the implementation. */
export type RunState = Readonly<Record<string, unknown>>;

export type RunPhase =
  "none" | "starting" | "running" | "paused" | "completed" | "aborted" | "ended";
/** The result phases of a run: with a plan (`completed`, `aborted`) or without (`ended`). */
export function isResultPhase(phase: RunPhase): boolean {
  return phase === "completed" || phase === "aborted" || phase === "ended";
}
/** `unreported`: room of a whole home plan that never reported in a regularly ended run (AC-177). */
export type RowStatus = "open" | "running" | "done" | "unreported";

export interface RoomRow {
  /** Segment id; null in the fallback. */
  segment_id: number | null;
  name: string;
  status: RowStatus;
}

export interface RunView {
  phase: RunPhase;
  has_plan: boolean;
  rows: readonly RoomRow[];
  done_count: number;
  total: number;
  /** Name of the running room, or null. */
  current: string | null;
  /** Reported room that is only a passage (AC-74), or null. */
  passing: string | null;
  notice: "plan_unknown" | null;
  /** Remembered error text (F-7), or null. */
  error: string | null;
  /** Run active, no real room report yet (AC-147). */
  waiting: boolean;
  /** Server time of the run start, or null (AC-159). */
  started_at: number | null;
  /** The plan is a whole home plan (AC-173); false for a room plan, without plan and when empty. */
  whole_home: boolean;
  /**
   * Y-1 contract: sign of life in phase `starting` (AC-224). `start_sign` is the status that is
   * present right now ("washing_the_mop" | "emptying_the_bin"), else null; `start_alive` is true once
   * one occurred since the trigger and stays true until `starting` ends. Both are false/null outside
   * the phase `starting`.
   */
  start_sign: "washing_the_mop" | "emptying_the_bin" | null;
  start_alive: boolean;
  /**
   * Additional text at the dock (AF-2 point 8, AF-8 point 7): in a suspension at vacuum `docked` one of
   * `DOCK_NOTE_STATUSES` ("docked" for every other value); in the result of a home end at vacuum
   * `docked` only `washing_the_mop` or `emptying_the_bin`; else null. Never the raw status value.
   */
  interruption: DockNote | null;
  /** End time from the `docked` of a home end (AC-342), else null: the card falls back to the sensor. */
  ended_at: number | null;
  /** Run mode frozen at the run start (ADR 0009); null in `none`/`starting`. */
  mode: RunMode | null;
}

/** Status values shown as additional text at the dock; every other value shows "docked" (AC-329). */
export const DOCK_NOTE_STATUSES = [
  "washing_the_mop",
  "emptying_the_bin",
  "charging",
  "docked",
] as const;

/** Status values that give a note in the result of a home end (AF-8, K-9): work after the run. */
export const AFTER_RUN_NOTE_STATUSES = ["washing_the_mop", "emptying_the_bin"] as const;

export type DockNote = (typeof DOCK_NOTE_STATUSES)[number];

/** Status value that reports the drive home of a finished job (AF-8). */
const HOME_STATUS = "returning_home";

/** Times of status and vacuum within this many seconds count as the same moment (AC-348). */
export const SAME_TIME_SECONDS = 1;

/** Seconds of vacuum state `cleaning` after the run start until the prior room value counts. */
export const PRIOR_GRACE_SECONDS = 85;

/** Seconds after a successful own start call until the display falls back (AC-166). */
export const START_GRACE_SECONDS = 90;

/** Upper limit in seconds from the trigger until the expected run start expires (Y-1, AC-226). */
export const START_MAX_SECONDS = 600;

/** Seconds from the first `docked` of a suspension until the run ends (AF-2, AC-322, AC-335). */
export const RESUME_WINDOW_SECONDS = 360;

/** Next point in time at which `reduce` needs a `clock` event, or null (V-2): earliest of three deadlines. */
export function nextDeadline(state: RunState): number | null {
  const { launch, run } = machineOf(state);
  const deadlines = [launch ? launchDeadline(launch) : null, priorDeadline(run), windowEnd(run)];
  const pending = deadlines.filter((deadline): deadline is number => deadline !== null);
  return pending.length > 0 ? Math.min(...pending) : null;
}

/**
 * End of the resume window of the suspended run (first `docked` + 360 s), or null without suspension
 * (AC-335). The controller compares it with `nextDeadline` to give only this deadline its tolerance.
 */
export function resumeDeadline(state: RunState): number | null {
  return windowEnd(machineOf(state).run);
}

type StartSign = "washing_the_mop" | "emptying_the_bin";

/** Status values that show the robot is busy preparing the start (Y-1, AC-224). */
const START_SIGN_STATUSES: readonly string[] = ["washing_the_mop", "emptying_the_bin"];

const isStartSign = (status: string | null): status is StartSign =>
  status !== null && START_SIGN_STATUSES.includes(status);

/** A readable status value; a change out of an unreadable one is a reconnect, no sign (AC-227). */
const isReadable = (status: string | null): status is string =>
  status !== null && status !== "unavailable" && status !== "unknown";

type Launch = {
  at: number;
  plan: readonly PlanRow[] | null;
  whole_home: boolean;
  /** Sign of life present right now, null = none. */
  sign: StartSign | null;
  /** A sign occurred since the trigger. */
  alive: boolean;
  /** Time the last sign ended, null = none ended yet. */
  sign_end: number | null;
};

/** End of the expected run start: 600 s while a sign is present, else 90 s after the last sign (AC-226). */
function launchDeadline(launch: Launch): number {
  const cap = launch.at + START_MAX_SECONDS;
  if (launch.sign !== null) return cap;
  return Math.min(cap, (launch.sign_end ?? launch.at) + START_GRACE_SECONDS);
}

/** Plan written at most this long before the run start (inclusive; AF-3, AC-317 to AC-320). */
const MAX_PLAN_AGE_SECONDS = 600;
/** Plan written at most this long after the run start; also the guard for earlier run starts. */
const MAX_PLAN_LEAD_SECONDS = 30;

interface PlanRow {
  segment_id: number;
  name: string;
  status: RowStatus;
}

type PlanInput = { job: Job | null; map_flag: number | null; rooms: readonly Room[] };

type RoomReport = { at: number; room: string | null };

/** Docked run waiting for a resume: `since` = first `docked`, `returned` = it followed `returning`. */
type Suspension = { since: number; returned: boolean };

type Run = {
  /** Time of the run start and of the run start before it; used to check a late plan. */
  started: number;
  before_start: number | null;
  /** Room changes seen without plan, replayed when a late plan is adopted. */
  log: readonly RoomReport[];
  paused: boolean;
  /** Set from the first `docked` until the resume or the end of the window (AF-2); null otherwise. */
  suspended: Suspension | null;
  /** The run was resumed after a suspension; from then on the status `cleaning` keeps the plan (F-8). */
  resumed: boolean;
  /** Stop from the card: the next `docked` or `idle` ends the run without a window (AF-6). */
  end_requested: boolean;
  /** Time of the `docked` that ended the run over the home status, else null (AF-8). */
  home_end_at: number | null;
  /** Run mode frozen at the run start (ADR 0009); later mode events never change it. */
  mode: RunMode;
  ended: "completed" | "ended" | "aborted" | null;
  /** Planned rows; null in the fallback. */
  plan: readonly PlanRow[] | null;
  /** The plan is a whole home plan (W-2); false without plan. */
  whole_home: boolean;
  error: string | null;
  /** Name of the room reported now; null = no room. */
  reported: string | null;
  /** Room value at the run start (V-2); only counts as report after a change or the grace period. */
  prior: string | null;
  /** The prior value is still undecided: no other room reported, grace period not expired. */
  prior_open: boolean;
  /** A real room report happened (AC-146); until then the run is in the waiting state. */
  real: boolean;
  /** Start of the current `cleaning` section, null while not cleaning. */
  cleaning_since: number | null;
  /** Seconds of `cleaning` collected in closed sections. */
  cleaning_spent: number;
};

type Machine = {
  vacuum: VacuumState | null;
  /** Time of the last whole-cleaning status report. */
  cleaning_status_at: number | null;
  last_start: number | null;
  /** Latest normalized room sensor value, independent of any run (the prior value of the next run). */
  room_now: string | null;
  /** Latest helper content, kept for the next run start. */
  helper: PlanInput | null;
  run: Run | null;
  /**
   * Own start call without run start yet (AC-166): covers `run` (kept untouched) until the run starts
   * or the start grace period expires. `plan` holds the rows of the written job, null without helper.
   */
  launch: Launch | null;
  /** Latest status sensor value (Y-1); null = none seen. */
  status_now: string | null;
  /** Time of the last readable change of the vacuum state: the beginning of a drive home (AF-8). */
  vacuum_since: number | null;
  /** Time of the last `returning_home` report, null = none. */
  home_at: number | null;
  /** Time of the first other status value after `home_at`, null = none yet. */
  home_left_at: number | null;
  /** Result of a home end that later runs without plan must not replace (AC-344, K-8). */
  held: Run | null;
  /** Latest value of each mode part, independent of any run (the snapshot source of the next run). */
  mode_now: RunMode;
};

/** RunState is opaque to callers; only this module creates it, so the narrowing is safe. */
const machineOf = (state: RunState): Machine => state as unknown as Machine;

const isActive = (run: Run | null): run is Run => run !== null && run.ended === null;

/** A sensor value; null, "", "unknown" and "unavailable" mean unknown (room name or mode option). */
const knownOrNull = (value: string | null): string | null =>
  value === null || value === "" || value === "unknown" || value === "unavailable" ? null : value;

/**
 * The row becomes running, the running row becomes done. No row may return to `open` here: the
 * completion rule reads `open` as "never visited" (ADR 0006 addendum N-2, variant A).
 */
const promote = (rows: readonly PlanRow[], index: number): PlanRow[] =>
  rows.map((row, i): PlanRow => {
    if (i === index) return { ...row, status: "running" };
    return row.status === "running" ? { ...row, status: "done" } : row;
  });

/** Index of the row a reported name belongs to: running, else first open, else first done (AC-140). */
const resolveIndex = (rows: readonly PlanRow[], name: string | null): number => {
  if (name === null) return -1;
  for (const status of ["running", "open", "done"] as const) {
    const index = rows.findIndex((row) => row.name === name && row.status === status);
    if (index >= 0) return index;
  }
  return -1;
};

function buildPlan(
  helper: PlanInput | null,
  started: number,
  beforeStart: number | null,
  cleaningStatusAt: number | null,
): readonly PlanRow[] | null {
  const job = helper?.job;
  if (!helper || !job || helper.map_flag === null || job.map_flag !== helper.map_flag) return null;
  const age = started - job.started_at;
  if (age < -MAX_PLAN_LEAD_SECONDS || age > MAX_PLAN_AGE_SECONDS) return null;
  if (beforeStart !== null && beforeStart >= job.started_at - MAX_PLAN_LEAD_SECONDS) return null;
  if (!job.whole_home && cleaningStatusAt !== null && cleaningStatusAt >= job.started_at) {
    return null;
  }
  return openRows(job, helper.rooms);
}

/** Whether the plan taken from this helper content is a whole home plan (W-2). */
const isWholeHome = (helper: PlanInput | null, plan: readonly PlanRow[] | null): boolean =>
  plan !== null && helper?.job?.whole_home === true;

/** One open row per job segment, in room list order; null when a segment is unknown or none is given. */
function openRows(job: Job, rooms: readonly Room[]): readonly PlanRow[] | null {
  const rows: PlanRow[] = [];
  const wanted = new Set(job.segments);
  for (const room of rooms) {
    if (wanted.delete(room.id)) rows.push({ segment_id: room.id, name: room.name, status: "open" });
  }
  if (wanted.size > 0) return null;
  return rows.length > 0 ? rows : null;
}

const withRun = (machine: Machine, run: Run): Machine => ({ ...machine, run });

/**
 * Ends the run (W-4, the only place for the end result). `returned` = regular end (`returning` ->
 * `docked`). A completed run closes the running room as done, an aborted one reopens it. A regular end
 * of a whole home plan with rooms never reported is `ended`: visited rooms done, the others `unreported`.
 * `homeEndAt` is the time of the `docked` of an end over the home status (AF-8), else null.
 */
function finish(run: Run, returned: boolean, homeEndAt: number | null = null): Run {
  const { plan } = run;
  const completes = returned && !hasOtherOpenRoom(run);
  const rowEnded = returned && run.whole_home && !completes;
  const closed = (row: PlanRow): PlanRow => {
    if (row.status === "running")
      return { ...row, status: completes || rowEnded ? "done" : "open" };
    return rowEnded && row.status === "open" ? { ...row, status: "unreported" } : row;
  };
  const ended = completes ? (plan ? "completed" : "ended") : rowEnded ? "ended" : "aborted";
  return {
    ...run,
    plan: plan ? plan.map(closed) : null,
    reported: null,
    error: null,
    suspended: null,
    home_end_at: homeEndAt,
    ended,
  };
}

/** Ends a suspended run with the rating of its first `docked`; other machines stay as they are. */
function endSuspension(machine: Machine): Machine {
  const { run } = machine;
  if (!isActive(run) || !run.suspended) return machine;
  return withRun(machine, finish(run, run.suspended.returned));
}

/** A helper job written in the suspension that is neither a repeat of the old job nor a late plan (AF-7). */
function startsNewRun(run: Run | null, job: Job | null): boolean {
  if (!isActive(run) || !run.suspended || !job) return false;
  return (
    job.started_at >= run.suspended.since - MAX_PLAN_LEAD_SECONDS &&
    job.started_at > run.started + MAX_PLAN_LEAD_SECONDS
  );
}

const hasOtherOpenRoom = (run: Run): boolean =>
  run.plan?.some((row) => row.status === "open") ?? false;

/** The room value at the run start is only the prior value (AC-146); it does not count yet. */
function startRun(machine: Machine, at: number): Machine {
  const plan = buildPlan(machine.helper, at, machine.last_start, machine.cleaning_status_at);
  const run: Run = {
    started: at,
    before_start: machine.last_start,
    log: [],
    paused: false,
    suspended: null,
    resumed: false,
    end_requested: false,
    home_end_at: null,
    mode: machine.mode_now,
    ended: null,
    plan,
    whole_home: isWholeHome(machine.helper, plan),
    error: null,
    reported: null,
    prior: machine.room_now,
    prior_open: machine.room_now !== null,
    real: false,
    cleaning_since: at,
    cleaning_spent: 0,
  };
  return { ...machine, last_start: at, run, launch: null, held: heldAfterStart(machine, plan) };
}

/**
 * The result a new run must not replace (AC-344): a run with a plan replaces it, an own start covers
 * it (AC-166), otherwise the held result stays or the run that ended over the home status is taken.
 */
function heldAfterStart(machine: Machine, plan: readonly PlanRow[] | null): Run | null {
  if (plan !== null || machine.launch !== null) return null;
  const { run } = machine;
  return machine.held ?? (run !== null && run.home_end_at !== null ? run : null);
}

/** Own start call: ends a suspended run (E-5), covers the old result and shows `starting`; a running run stays. */
function onLaunch(covered: Machine, event: Extract<RunEvent, { type: "launch" }>): Machine {
  const machine = endSuspension(covered);
  if (isActive(machine.run)) return machine;
  const plan = event.job ? openRows(event.job, event.rooms) : null;
  // A sign that already changed before the call returned counts, one that was there before does not.
  const sign =
    isStartSign(machine.status_now) &&
    isReadable(event.status_before ?? null) &&
    machine.status_now !== event.status_before
      ? machine.status_now
      : null;
  return {
    ...machine,
    held: null,
    launch: {
      at: event.at,
      plan,
      whole_home: plan !== null && !!event.job?.whole_home,
      sign,
      alive: sign !== null,
      sign_end: null,
    },
  };
}

/** Follows signs of life while the start is expected: order and value only, no time comparison (A-2). */
function trackSign(launch: Launch, at: number, status: string, previous: string | null): Launch {
  if (isStartSign(status)) {
    return status === previous || !isReadable(previous)
      ? launch
      : { ...launch, sign: status, alive: true };
  }
  return launch.sign === null ? launch : { ...launch, sign: null, sign_end: at };
}

/** End of the prior grace period, or null when no prior value is waiting or the clock is held. */
function priorDeadline(run: Run | null): number | null {
  if (!isActive(run) || !run.prior_open || run.cleaning_since === null) return null;
  return run.cleaning_since + PRIOR_GRACE_SECONDS - run.cleaning_spent;
}

/** End of the resume window of a suspended run, or null (AF-2 point 5). */
function windowEnd(run: Run | null): number | null {
  return isActive(run) && run.suspended ? run.suspended.since + RESUME_WINDOW_SECONDS : null;
}

/**
 * Lets deadlines that passed before the event take effect (AC-164, AC-148, AC-322). The limit itself
 * is inclusive for what may still arrive: a status report exactly at the start deadline still counts
 * as a sign of life (A-2: order, not time), `cleaning` exactly at the window end still resumes.
 */
function settle(covered: Machine, event: RunEvent): Machine {
  const { at } = event;
  const expired = (deadline: number, inclusiveType: RunEvent["type"]): boolean =>
    event.type === inclusiveType ? at > deadline : at >= deadline;
  const uncovered =
    covered.launch && expired(launchDeadline(covered.launch), "status")
      ? { ...covered, launch: null }
      : covered;
  const resumeEnd = windowEnd(uncovered.run);
  const machine =
    resumeEnd !== null && expired(resumeEnd, "vacuum") ? endSuspension(uncovered) : uncovered;
  const { run } = machine;
  const deadline = priorDeadline(run);
  if (!isActive(run) || deadline === null || at < deadline) return machine;
  return report(withRun(machine, { ...run, prior_open: false }), deadline, run.prior);
}

/** Pause, error and `returning` close the `cleaning` section, `cleaning` opens one (AC-165). */
function trackCleaning(run: Run, at: number, state: VacuumState): Run {
  if (state === "cleaning") {
    return run.cleaning_since === null ? { ...run, cleaning_since: at } : run;
  }
  if (run.cleaning_since === null) return run;
  return {
    ...run,
    cleaning_since: null,
    cleaning_spent: run.cleaning_spent + (at - run.cleaning_since),
  };
}

/** The error text lives only in the vacuum states `error` and `paused`. */
const keepsError = (state: VacuumState): boolean => state === "error" || state === "paused";

/** A vacuum state that neither suspends nor ends the run: time, error text and pause follow it. */
function followVacuum(run: Run, at: number, state: VacuumState, previous: VacuumState | null): Run {
  const error = state === previous || keepsError(state) ? run.error : null;
  const paused =
    state === "paused" || (state !== "cleaning" && state !== "returning" && run.paused);
  return { ...trackCleaning(run, at, state), error, paused };
}

/** First `docked` of an active run: the run waits for a resume (AF-2 point 2). */
function suspend(run: Run, at: number, previous: VacuumState | null): Run {
  return {
    ...trackCleaning(run, at, "docked"),
    error: null,
    paused: false,
    suspended: { since: at, returned: previous === "returning" },
  };
}

/**
 * The `docked` at `at` ends the drive home over the home status (AF-8, AC-342, AC-346, AC-348): the
 * drive began at `vacuum_since`, `returning_home` was reported from one second before it on, and no other
 * status value followed it more than one second before the `docked`.
 */
function endsAtHome(machine: Machine, at: number, previous: VacuumState | null): boolean {
  const { vacuum_since, home_at, home_left_at } = machine;
  if (previous !== "returning" || vacuum_since === null || home_at === null) return false;
  return (
    home_at >= vacuum_since - SAME_TIME_SECONDS &&
    (home_left_at === null || home_left_at >= at - SAME_TIME_SECONDS)
  );
}

/** `docked` on an active run that is not suspended: home end, requested end or suspension. */
function dock(machine: Machine, run: Run, at: number, previous: VacuumState | null): Run {
  if (endsAtHome(machine, at, previous)) return finish(run, true, at);
  if (run.end_requested) return finish(run, previous === "returning");
  return suspend(run, at, previous);
}

function onVacuum(machine: Machine, at: number, state: VacuumState): Machine {
  if (state === "unavailable" || state === "unknown") return machine;
  const previous = machine.vacuum;
  const next: Machine = {
    ...machine,
    vacuum: state,
    vacuum_since: state === previous ? machine.vacuum_since : at,
  };
  const { run } = next;
  if (isActive(run) && run.suspended) {
    // Within the window only `cleaning` matters; a further `docked` or `idle` changes nothing (AC-338).
    if (state === "docked" || state === "idle") return next;
    const followed = followVacuum(run, at, state, previous);
    return withRun(
      next,
      state === "cleaning" ? { ...followed, suspended: null, resumed: true } : followed,
    );
  }
  if (state === "cleaning" && (previous === "docked" || previous === "idle")) {
    return startRun(next, at);
  }
  if (!isActive(run)) return next;
  if (state === "docked") return withRun(next, dock(machine, run, at, previous));
  if (state === "idle") return withRun(next, finish(run, false));
  return withRun(next, followVacuum(run, at, state, previous));
}

/** Stop or "to dock" from the card (AF-6): a suspended run ends now, an active one at the next dock. */
function onCardEnd(machine: Machine): Machine {
  const { run } = machine;
  if (!isActive(run)) return machine;
  if (run.suspended) return withRun(machine, finish(run, run.suspended.returned));
  return withRun(machine, { ...run, end_requested: true });
}

/** A room value from the sensor: the prior value and "no room" are no reports (AC-146). */
function onRoom(machine: Machine, at: number, room: string | null): Machine {
  const name = knownOrNull(room);
  const tracked: Machine = { ...machine, room_now: name };
  const { run } = tracked;
  if (!isActive(run) || run.suspended) return tracked; // rooms rest at the station (AC-330)
  if (!run.real && name === null) return tracked;
  if (run.prior_open && name === run.prior) return tracked;
  return report(withRun(tracked, { ...run, prior_open: false }), at, name);
}

/** A real room report (AC-146) applied to the active run. */
function report(tracked: Machine, at: number, name: string | null): Machine {
  const { run } = tracked;
  if (!isActive(run)) return tracked;
  if (run.reported === name && run.real) return tracked;
  if (!run.plan) {
    const log = [...run.log, { at, room: name }];
    return withRun(tracked, { ...run, reported: name, log, real: true });
  }
  const index = resolveIndex(run.plan, name);
  return withRun(tracked, {
    ...run,
    real: true,
    reported: name,
    plan: index >= 0 ? promote(run.plan, index) : run.plan,
  });
}

/** Remembers `returning_home` and the first other value after it, independent of any run (AF-8). */
function trackHome(machine: Machine, at: number, status: string): Machine {
  if (status === HOME_STATUS) return { ...machine, home_at: at, home_left_at: null };
  if (machine.home_at === null || machine.home_left_at !== null) return machine;
  return { ...machine, home_left_at: at };
}

/**
 * `returning_home` after the `docked` of the same moment (AC-348): a run suspended at the end of a drive
 * home ends at once; the end time stays the `docked`.
 */
function endsSuspensionAtHome(machine: Machine, at: number): Machine {
  const { run } = machine;
  if (!isActive(run) || !run.suspended?.returned) return machine;
  const { since } = run.suspended;
  return at > since + SAME_TIME_SECONDS ? machine : withRun(machine, finish(run, true, since));
}

function onStatus(tracked: Machine, at: number, status: string): Machine {
  const machine: Machine = trackHome(
    {
      ...tracked,
      status_now: status,
      launch: tracked.launch && trackSign(tracked.launch, at, status, tracked.status_now),
    },
    at,
    status,
  );
  if (status === HOME_STATUS) return endsSuspensionAtHome(machine, at);
  if (status !== "cleaning") return machine;
  const next: Machine = { ...machine, cleaning_status_at: at };
  const { run } = next;
  // F-8: the status drops a room plan only until the first interruption (AF-4, AC-340).
  if (!isActive(run) || !run.plan || run.whole_home || run.suspended || run.resumed) return next;
  return withRun(next, { ...run, plan: null });
}

/**
 * One mode part: only the value for the next run start changes; a started run keeps its snapshot.
 * Order-based, `at` is not evaluated: the event counts for a run only if fed before its start event.
 */
function onMode(machine: Machine, part: keyof RunMode, value: string | null): Machine {
  return { ...machine, mode_now: { ...machine.mode_now, [part]: knownOrNull(value) } };
}

function onError(machine: Machine, error: string): Machine {
  const { run } = machine;
  if (!isActive(run) || error === "none") return machine;
  return withRun(machine, { ...run, error });
}

/** Adopts the helper content as plan of the active run without plan and replays the reported rooms. */
function adoptLatePlan(machine: Machine): Machine {
  const { run } = machine;
  if (!isActive(run) || run.plan) return machine;
  const plan = buildPlan(machine.helper, run.started, run.before_start, machine.cleaning_status_at);
  if (!plan) return machine;
  let next = withRun(
    { ...machine, held: null },
    {
      ...run,
      plan,
      whole_home: isWholeHome(machine.helper, plan),
      reported: null,
    },
  );
  for (const entry of run.log) {
    next = report(next, entry.at, entry.room);
  }
  return next;
}

export function createRunState(): RunState {
  const machine: Machine = {
    vacuum: null,
    cleaning_status_at: null,
    last_start: null,
    room_now: null,
    helper: null,
    run: null,
    launch: null,
    status_now: null,
    vacuum_since: null,
    home_at: null,
    home_left_at: null,
    held: null,
    mode_now: { mode: null, fan: null, mop_mode: null, mop_intensity: null },
  };
  return machine;
}

export function reduce(state: RunState, event: RunEvent): RunState {
  const machine = settle(machineOf(state), event);
  switch (event.type) {
    case "vacuum":
      return onVacuum(machine, event.at, event.state);
    case "room":
      return onRoom(machine, event.at, event.room);
    case "error":
      return onError(machine, event.error);
    case "launch":
      return onLaunch(machine, event);
    case "status":
      return onStatus(machine, event.at, event.status);
    case "card_end":
      return onCardEnd(machine);
    case "mode":
      return onMode(machine, event.part, event.value);
    case "clock":
      return machine; // settle above already rated an expired prior value
    case "plan":
      return adoptLatePlan({
        ...(startsNewRun(machine.run, event.job) ? endSuspension(machine) : machine),
        helper: { job: event.job, map_flag: event.map_flag, rooms: event.rooms },
      });
    default: {
      const unhandled: never = event; // the compiler demands every new event type here
      return unhandled;
    }
  }
}

const EMPTY_VIEW: RunView = {
  phase: "none",
  has_plan: false,
  rows: [],
  done_count: 0,
  total: 0,
  current: null,
  passing: null,
  notice: null,
  error: null,
  waiting: false,
  started_at: null,
  whole_home: false,
  start_sign: null,
  start_alive: false,
  interruption: null,
  ended_at: null,
  mode: null,
};

const SORT_RANK: Readonly<Record<RowStatus, number>> = {
  running: 0,
  open: 1,
  unreported: 1,
  done: 2,
};
const RESULT_RANK: Readonly<Record<RowStatus, number>> = {
  done: 0,
  running: 1,
  open: 1,
  unreported: 1,
};

/**
 * View order (W-4, the only place for the order): running, open, done (AC-150); the result of a whole
 * home plan lists done first, then open / unreported (AC-179). Stable: groups keep the room list order.
 */
function rowsOf(run: Run): RoomRow[] {
  if (!run.plan) return [];
  const rank = run.ended !== null && run.whole_home ? RESULT_RANK : SORT_RANK;
  return [...run.plan].sort((a, b) => rank[a.status] - rank[b.status]);
}

/** The display between own start call and run start (AC-166): waiting, written rooms all open. */
const startingView = (launch: Launch): RunView => {
  const { plan, whole_home } = launch;
  return {
    ...EMPTY_VIEW,
    start_sign: launch.sign,
    start_alive: launch.alive,
    whole_home,
    phase: "starting",
    has_plan: plan !== null,
    rows: plan ?? [],
    total: plan?.length ?? 0,
    notice: plan ? null : "plan_unknown",
    waiting: true,
  };
};

/** The dock note (AF-2 point 8, AF-8 point 7): only at vacuum `docked`, see `RunView.interruption`. */
function interruptionOf(machine: Machine, shown: Run): DockNote | null {
  const { run, vacuum, status_now } = machine;
  // A held result never takes the note of the hidden later run (AF-8 point 7).
  if (run !== shown || vacuum !== "docked") return null;
  if (run.ended === null) {
    return run.suspended
      ? (DOCK_NOTE_STATUSES.find((note) => note === status_now) ?? "docked")
      : null;
  }
  if (run.home_end_at === null) return null;
  return AFTER_RUN_NOTE_STATUSES.find((note) => note === status_now) ?? null;
}

export function selectRunView(state: RunState): RunView {
  const machine = machineOf(state);
  const { vacuum, launch, held } = machine;
  if (launch) return startingView(launch);
  if (machine.run === null) return EMPTY_VIEW;
  // A held result stays on show while the current run has no plan (AC-344).
  const run = held !== null && machine.run.plan === null ? held : machine.run;
  const rows = rowsOf(run);
  const active = run.ended === null;
  const running = rows.find((row) => row.status === "running");
  const passing = run.plan && run.reported !== running?.name ? run.reported : null;
  return {
    phase: run.ended ?? (run.paused ? "paused" : "running"),
    has_plan: run.plan !== null,
    rows,
    done_count: rows.filter((row) => row.status === "done").length,
    total: rows.length,
    current: run.plan ? (running?.name ?? null) : run.reported,
    passing,
    notice: run.plan ? null : "plan_unknown",
    error: active && vacuum !== null && keepsError(vacuum) ? run.error : null,
    waiting: active && !run.real,
    started_at: run.started,
    whole_home: run.whole_home,
    start_sign: null,
    start_alive: false,
    interruption: interruptionOf(machine, run),
    ended_at: run.home_end_at,
    mode: run.mode,
  };
}
