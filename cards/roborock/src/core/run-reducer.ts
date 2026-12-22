/**
 * Pure run reducer: follows one cleaning run from vacuum, room, error and status events and maps it
 * onto the plan of the job helper (ADR 0006, decision 3, follow-ups F-3, F-4, F-7, F-8; AC-68 to AC-79).
 *
 * Contract (tests in run-reducer.test.ts):
 * - `reduce(state, event)` is pure and deterministic. Time only enters through `event.at` (whole or
 *   fractional seconds since the epoch, same unit as `Job.started_at`); there is no clock or timer.
 *   Events must arrive in non-decreasing `at` order. `reduce` never mutates `state`, never throws, and
 *   `RunState` is plain serializable data (structuredClone-able).
 * - Before an event is applied, dwell times are evaluated up to `event.at`; `tick` only advances time.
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
 * - Room status: next open room (plan order) becomes running at once; another open room only after 60 s
 *   of uninterrupted report (notice `out_of_order`); rooms outside the plan and done rooms are
 *   passages (`passing`). A name reported again belongs to the running room of that name, else to the
 *   first open room of that name (AC-140). A passage in between does not interrupt a running room.
 * - Error text (AC-120): visible only in vacuum state `error` or `paused`; cleared when the vacuum
 *   leaves them, replaced by a newer error, never visible after the run ended.
 * - Fallback: rows are the visited rooms; a room is done only after >= 60 s and once left.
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
    }
  | { type: "tick"; at: number };

/** Opaque, plain serializable state; the shape is up to the implementation. */
export type RunState = Readonly<Record<string, unknown>>;

export type RunPhase = "none" | "running" | "paused" | "completed" | "aborted";
export type RowStatus = "open" | "running" | "done";

export interface RoomRow {
  /** 1-based position in the plan; in the fallback the order of the visit. */
  position: number;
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
  /** First open room in plan order; null without plan, when none is open or after an abort (AC-76). */
  next: string | null;
  /** Reported room that is only a passage (AC-73, AC-74), or null. */
  passing: string | null;
  notice: "out_of_order" | "order_unknown" | null;
  /** Remembered error text (F-7), or null. */
  error: string | null;
}

const DWELL_SECONDS = 60;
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

type Reported = { name: string; since: number };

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
  /** Fallback: names of rooms that were left after at least 60 s, in visiting order. */
  visits: readonly string[];
  out_of_order: boolean;
  error: string | null;
  reported: Reported | null;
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

const firstOpenIndex = (rows: readonly PlanRow[]): number =>
  rows.findIndex((row) => row.status === "open");

const promote = (rows: readonly PlanRow[], index: number): PlanRow[] =>
  rows.map((row, i): PlanRow => {
    if (i === index) return { ...row, status: "running" };
    return row.status === "running" ? { ...row, status: "done" } : row;
  });

/** Adds the reported room to the fallback visits when it was reported for at least 60 s. */
const visitsAfterLeaving = (run: Run, at: number): readonly string[] => {
  const { reported, visits } = run;
  if (reported === null || at - reported.since < DWELL_SECONDS) return visits;
  return visits.includes(reported.name) ? visits : [...visits, reported.name];
};

/** Index of the room a reported name belongs to: the running room of that name, else the first open one. */
const resolveIndex = (rows: readonly PlanRow[], name: string | null): number => {
  if (name === null) return -1;
  const running = rows.findIndex((row) => row.name === name && row.status === "running");
  return running >= 0
    ? running
    : rows.findIndex((row) => row.name === name && row.status === "open");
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
  for (const segment_id of job.segments) {
    const room = helper.rooms.find((candidate) => candidate.id === segment_id);
    if (!room) return null;
    rows.push({ segment_id, name: room.name, status: "open" });
  }
  return rows.length > 0 ? rows : null;
}

const withRun = (machine: Machine, run: Run): Machine => ({ ...machine, run });

/** Evaluates the 60 s dwell of a reported, non-next planned room up to `at`. */
function settle(machine: Machine, at: number): Machine {
  const { run } = machine;
  if (!isActive(run) || !run.plan || !run.reported) return machine;
  if (at - run.reported.since < DWELL_SECONDS) return machine;
  const { name } = run.reported;
  const index = resolveIndex(run.plan, name);
  if (run.plan[index]?.status !== "open") return machine;
  const outOfOrder = run.out_of_order || index !== firstOpenIndex(run.plan);
  return withRun(machine, { ...run, plan: promote(run.plan, index), out_of_order: outOfOrder });
}

/** Ends the run; a completed run closes the running room as done, an aborted one keeps it open. */
function finish(run: Run, at: number, completes: boolean): Run {
  const plan = run.plan?.map(
    (row): PlanRow =>
      row.status === "running" ? { ...row, status: completes ? "done" : "open" } : row,
  );
  return {
    ...run,
    plan: plan ?? null,
    visits: plan ? run.visits : visitsAfterLeaving(run, at),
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
    out_of_order: false,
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
      ...withRun(next, finish(run, at, returned && !hasOtherOpenRoom(run))),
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
  const machine = tracked;
  if ((run.reported?.name ?? null) === name) return machine;
  const reported = name === null ? null : { name, since: at };
  if (!run.plan) {
    const log = [...run.log, { at, room: name }];
    return withRun(machine, { ...run, reported, log, visits: visitsAfterLeaving(run, at) });
  }
  const index = resolveIndex(run.plan, name);
  const isNext =
    index >= 0 && run.plan[index]?.status === "open" && index === firstOpenIndex(run.plan);
  return withRun(machine, { ...run, reported, plan: isNext ? promote(run.plan, index) : run.plan });
}

function onStatus(machine: Machine, at: number, status: string): Machine {
  if (status !== "cleaning") return machine;
  const next: Machine = { ...machine, cleaning_status_at: at };
  const { run } = next;
  if (!isActive(run) || !run.plan) return next;
  return withRun(next, { ...run, plan: null, visits: [], out_of_order: false });
}

function onError(machine: Machine, error: string): Machine {
  const { run } = machine;
  if (!isActive(run) || error === "none") return machine;
  return withRun(machine, { ...run, error });
}

/** Adopts the helper content as plan of the active run without plan and replays the reported rooms. */
function adoptLatePlan(machine: Machine, at: number): Machine {
  const { run } = machine;
  if (!isActive(run) || run.plan) return machine;
  const plan = buildPlan(machine.helper, run.started, run.before_start, machine.cleaning_status_at);
  if (!plan) return machine;
  let next = withRun(machine, { ...run, plan, visits: [], reported: null, out_of_order: false });
  for (const report of run.log) {
    next = onRoom(settle(next, report.at), report.at, report.room);
  }
  return settle(next, at);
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
  const machine = settle(machineOf(state), event.at);
  switch (event.type) {
    case "tick":
      return machine;
    case "vacuum":
      return onVacuum(machine, event.at, event.state);
    case "room":
      return onRoom(machine, event.at, event.room);
    case "error":
      return onError(machine, event.error);
    case "status":
      return onStatus(machine, event.at, event.status);
    case "plan":
      return adoptLatePlan(
        { ...machine, helper: { job: event.job, map_flag: event.map_flag, rooms: event.rooms } },
        event.at,
      );
  }
}

const EMPTY_VIEW: RunView = {
  phase: "none",
  has_plan: false,
  rows: [],
  done_count: 0,
  total: 0,
  current: null,
  next: null,
  passing: null,
  notice: null,
  error: null,
};

function rowsOf(run: Run): RoomRow[] {
  if (run.plan) {
    return run.plan.map((row, i) => ({ position: i + 1, ...row }));
  }
  const rows: RoomRow[] = run.visits.map((name, i) => ({
    position: i + 1,
    segment_id: null,
    name,
    status: "done",
  }));
  if (run.reported && !run.visits.includes(run.reported.name)) {
    rows.push({
      position: rows.length + 1,
      segment_id: null,
      name: run.reported.name,
      status: "running",
    });
  }
  return rows;
}

export function selectRunView(state: RunState): RunView {
  const { run, vacuum } = machineOf(state);
  if (run === null) return EMPTY_VIEW;
  const rows = rowsOf(run);
  const active = run.ended === null;
  const running = rows.find((row) => row.status === "running");
  const next = active && run.plan ? rows.find((row) => row.status === "open") : undefined;
  const passing =
    run.plan && run.reported && run.reported.name !== running?.name ? run.reported.name : null;
  let notice: RunView["notice"] = null;
  if (!run.plan) notice = "order_unknown";
  else if (run.out_of_order) notice = "out_of_order";
  return {
    phase: run.ended ?? (run.paused ? "paused" : "running"),
    has_plan: run.plan !== null,
    rows,
    done_count: rows.filter((row) => row.status === "done").length,
    total: rows.length,
    current: running?.name ?? null,
    next: next?.name ?? null,
    passing,
    notice,
    error: active && vacuum !== null && keepsError(vacuum) ? run.error : null,
  };
}
