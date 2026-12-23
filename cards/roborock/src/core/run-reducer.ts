/**
 * Pure run reducer: follows one cleaning run from vacuum, room, error and status events and maps it
 * onto the plan of the job helper (ADR 0006, decision 3, addendum v0.3.1 N-2; AC-68 to AC-79).
 *
 * Contract (tests in run-reducer-visited.test.ts):
 * - `reduce(state, event)` is pure and deterministic. Time only enters through `event.at` (whole or
 *   fractional seconds since the epoch, same unit as `Job.started_at`); there is no clock or timer.
 *   Events must arrive in non-decreasing `at` order. `reduce` never mutates `state`, never throws, and
 *   `RunState` is plain serializable data (structuredClone-able).
 * - `unavailable` and `unknown` vacuum states are skipped: the last known state counts as predecessor
 *   (AC-142). They never end a run and change nothing.
 * - Run start: only vacuum `docked`/`idle` -> `cleaning`. Every abort (`idle`, `docked` without a
 *   preceding `returning`, `docked` with other open rooms) keeps the running room open (phase
 *   `aborted`); only `returning` -> `docked` without further open rooms completes the run and closes
 *   the running room as done (AC-76). The last room reported before the run start counts as reported
 *   at the run start (AC-69); older reports change nothing. `paused` ends with `returning`.
 * - Plan: accepted when `job` is valid, `job.map_flag === map_flag`, every segment is in `rooms`,
 *   `-30 <= run start - job.started_at <= 120`, no other run began in
 *   `[job.started_at - 30, run start)`, and the status sensor did not report `cleaning` (whole
 *   cleaning, F-8). Otherwise fallback without plan (AC-78).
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
 * - Fallback: rows are the reported rooms in the order of their first report; the reported room runs,
 *   the others are done.
 */
import type { Job } from "./job-codec";
import type { Room } from "./rooms";

export type VacuumState =
  "docked" | "idle" | "cleaning" | "paused" | "returning" | "error" | "unavailable" | "unknown";

export type RunEvent =
  | { type: "vacuum"; at: number; state: VacuumState }
  /** Sensor "current room": a room name; null, "", "unknown" or "unavailable" mean no room. */
  | { type: "room"; at: number; room: string | null }
  /** Error sensor; "none" means no error, any other value is remembered during a run (F-7). */
  | { type: "error"; at: number; error: string }
  /** Status sensor, e.g. "segment_cleaning", "cleaning", "washing_the_mop". */
  | { type: "status"; at: number; status: string }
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

export type RunPhase = "none" | "running" | "paused" | "completed" | "aborted";
export type RowStatus = "open" | "running" | "done";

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
}

/** Plan written at most this long before the run start. */
const MAX_PLAN_AGE_SECONDS = 120;
/** Plan written at most this long after the run start; also the guard for earlier run starts. */
const MAX_PLAN_LEAD_SECONDS = 30;

interface PlanRow {
  segment_id: number;
  name: string;
  status: RowStatus;
}

type PlanInput = { job: Job | null; map_flag: number | null; rooms: readonly Room[] };

type RoomReport = { at: number; room: string | null };

type Run = {
  /** Time of the run start and of the run start before it; used to check a late plan. */
  started: number;
  before_start: number | null;
  /** Room changes seen without plan, replayed when a late plan is adopted. */
  log: readonly RoomReport[];
  paused: boolean;
  ended: "completed" | "aborted" | null;
  /** Planned rows; null in the fallback. */
  plan: readonly PlanRow[] | null;
  /** Fallback: names of all reported rooms in the order of their first report. */
  visits: readonly string[];
  error: string | null;
  /** Name of the room reported now; null = no room. */
  reported: string | null;
};

type Machine = {
  vacuum: VacuumState | null;
  /** Time of the last whole-cleaning status report. */
  cleaning_status_at: number | null;
  last_start: number | null;
  /** Last room reported while no run was active (reset by a run start and a run end); null = none. */
  last_room: string | null;
  /** Latest helper content, kept for the next run start. */
  helper: PlanInput | null;
  run: Run | null;
};

/** RunState is opaque to callers; only this module creates it, so the narrowing is safe. */
const machineOf = (state: RunState): Machine => state as unknown as Machine;

const isActive = (run: Run | null): run is Run => run !== null && run.ended === null;

const normalizeRoom = (room: string | null): string | null =>
  room === null || room === "" || room === "unknown" || room === "unavailable" ? null : room;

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
  if (cleaningStatusAt !== null && cleaningStatusAt >= job.started_at) return null;
  const rows: PlanRow[] = [];
  const wanted = new Set(job.segments);
  for (const room of helper.rooms) {
    if (wanted.delete(room.id)) rows.push({ segment_id: room.id, name: room.name, status: "open" });
  }
  if (wanted.size > 0) return null;
  return rows.length > 0 ? rows : null;
}

const withRun = (machine: Machine, run: Run): Machine => ({ ...machine, run });

/** Ends the run; a completed run closes the running room as done, an aborted one reopens it. */
function finish(run: Run, completes: boolean): Run {
  const plan = run.plan?.map(
    (row): PlanRow =>
      row.status === "running" ? { ...row, status: completes ? "done" : "open" } : row,
  );
  return {
    ...run,
    plan: plan ?? null,
    reported: null,
    error: null,
    ended: completes ? "completed" : "aborted",
  };
}

const hasOtherOpenRoom = (run: Run): boolean =>
  run.plan?.some((row) => row.status === "open") ?? false;

/** The last room reported before the start counts as reported at the run start (AC-69). */
function startRun(machine: Machine, at: number): Machine {
  const run: Run = {
    started: at,
    before_start: machine.last_start,
    log: [],
    paused: false,
    ended: null,
    plan: buildPlan(machine.helper, at, machine.last_start, machine.cleaning_status_at),
    visits: [],
    error: null,
    reported: null,
  };
  const started: Machine = { ...machine, last_start: at, last_room: null, run };
  return machine.last_room === null ? started : onRoom(started, at, machine.last_room);
}

/** The error text lives only in the vacuum states `error` and `paused`. */
const keepsError = (state: VacuumState): boolean => state === "error" || state === "paused";

function onVacuum(machine: Machine, at: number, state: VacuumState): Machine {
  if (state === "unavailable" || state === "unknown") return machine;
  const previous = machine.vacuum;
  const next: Machine = { ...machine, vacuum: state };
  if (state === "cleaning" && (previous === "docked" || previous === "idle")) {
    return startRun(next, at);
  }
  const { run } = next;
  if (!isActive(run)) return next;
  if (state === "docked" || state === "idle") {
    const returned = state === "docked" && previous === "returning";
    return {
      ...withRun(next, finish(run, returned && !hasOtherOpenRoom(run))),
      last_room: null,
    };
  }
  const error = state === previous || keepsError(state) ? run.error : null;
  const paused =
    state === "paused" || (state !== "cleaning" && state !== "returning" && run.paused);
  return withRun(next, { ...run, error, paused });
}

function onRoom(tracked: Machine, at: number, room: string | null): Machine {
  const name = normalizeRoom(room);
  const { run } = tracked;
  if (!isActive(run)) return { ...tracked, last_room: name };
  if (run.reported === name) return tracked;
  if (!run.plan) {
    const log = [...run.log, { at, room: name }];
    const visits = name === null || run.visits.includes(name) ? run.visits : [...run.visits, name];
    return withRun(tracked, { ...run, reported: name, log, visits });
  }
  const index = resolveIndex(run.plan, name);
  return withRun(tracked, {
    ...run,
    reported: name,
    plan: index >= 0 ? promote(run.plan, index) : run.plan,
  });
}

function onStatus(machine: Machine, at: number, status: string): Machine {
  if (status !== "cleaning") return machine;
  const next: Machine = { ...machine, cleaning_status_at: at };
  const { run } = next;
  if (!isActive(run) || !run.plan) return next;
  return withRun(next, { ...run, plan: null, visits: run.reported === null ? [] : [run.reported] });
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
  let next = withRun(machine, { ...run, plan, visits: [], reported: null });
  for (const report of run.log) {
    next = onRoom(next, report.at, report.room);
  }
  return next;
}

export function createRunState(): RunState {
  const machine: Machine = {
    vacuum: null,
    cleaning_status_at: null,
    last_start: null,
    last_room: null,
    helper: null,
    run: null,
  };
  return machine;
}

export function reduce(state: RunState, event: RunEvent): RunState {
  const machine = machineOf(state);
  switch (event.type) {
    case "vacuum":
      return onVacuum(machine, event.at, event.state);
    case "room":
      return onRoom(machine, event.at, event.room);
    case "error":
      return onError(machine, event.error);
    case "status":
      return onStatus(machine, event.at, event.status);
    case "plan":
      return adoptLatePlan({
        ...machine,
        helper: { job: event.job, map_flag: event.map_flag, rooms: event.rooms },
      });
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
};

function rowsOf(run: Run): RoomRow[] {
  if (run.plan) return [...run.plan];
  return run.visits.map((name) => ({
    segment_id: null,
    name,
    status: name === run.reported ? "running" : "done",
  }));
}

export function selectRunView(state: RunState): RunView {
  const { run, vacuum } = machineOf(state);
  if (run === null) return EMPTY_VIEW;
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
    current: running?.name ?? null,
    passing,
    notice: run.plan ? null : "plan_unknown",
    error: active && vacuum !== null && keepsError(vacuum) ? run.error : null,
  };
}
