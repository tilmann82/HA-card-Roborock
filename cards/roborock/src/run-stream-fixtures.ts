import type { ReactiveControllerHost } from "lit";
import { type Mock, vi } from "vitest";
import { RunController, type RunSources } from "./run-controller";
import {
  type History,
  hassOf,
  historyAnswer,
  jobText,
  type Live,
  type Row,
  type RunHass,
  sourcesOf,
  T,
  W,
  withLive,
} from "./run-fixtures";

/*
 * One event stream, two ways to consume it (ADR 0010, Teststrategie 21d): `begin` + `play` follow the
 * stream live, one hass update per step (the browser sees a step one second after its server time);
 * `openReplay` opens a fresh controller at a given time with the history of the same stream (reload,
 * second device). Tests compare the views of both ways (AC-332, AC-333, AC-347).
 */

export type Host = ReactiveControllerHost & { requestUpdate: Mock };

export function makeHost(): Host {
  return {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  } as unknown as Host;
}

export async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
}

/** Lets browser time advance to `seconds` (server seconds, browser clock in step); timers fire on the way. */
export async function passTo(seconds: number): Promise<void> {
  const delta = seconds * 1000 - Date.now();
  if (delta > 0) await vi.advanceTimersByTimeAsync(delta);
}

/** A change of the followed entities at server second `at`; `helper` is the job helper text. */
export interface Step {
  at: number;
  vacuum?: string;
  room?: string;
  status?: string;
  error?: string;
  helper?: string;
}

const STATE_ROLES = ["vacuum", "room", "status", "error"] as const;
type StateRole = (typeof STATE_ROLES)[number];

/** Run with a plan of Kitchen, Hallway, Dining room; the room sensor rests on a room outside the plan. */
export const BASE_PLAN: Live = {
  vacuum: ["docked", W],
  room: ["Guest room", W],
  status: ["charging", W],
  error: ["none", W],
  select: ["Map 0", T - 3600],
  helper: [jobText(), T - 2],
};

/** The same robot, the helper holds no job. */
export const BASE_NO_PLAN: Live = { ...BASE_PLAN, helper: ["", W] };

/** Live states after all steps up to and including `until`. */
export function liveAt(base: Live, steps: readonly Step[], until: number): Live {
  const live: Live = { ...base };
  for (const step of steps) {
    if (step.at > until) break;
    for (const role of STATE_ROLES) {
      const state = step[role];
      if (state !== undefined) live[role] = [state, step.at];
    }
    if (step.helper !== undefined) live.helper = [step.helper, step.at];
  }
  return live;
}

/** The recorder history (state rows) up to and including `until`. */
export function historyAt(base: Live, steps: readonly Step[], until: number): History {
  const rows: Record<StateRole, Row[]> = { vacuum: [], room: [], status: [], error: [] };
  for (const role of STATE_ROLES) {
    const first = base[role];
    if (first) rows[role].push([first[0], first[1]]);
  }
  for (const step of steps) {
    if (step.at > until) break;
    for (const role of STATE_ROLES) {
      const state = step[role];
      if (state !== undefined) rows[role].push([state, step.at]);
    }
  }
  return rows;
}

/** Fake `history/history_during_period` like HA: rows from the requested start, plus the state before it. */
export function windowed(history: History): (message: Record<string, unknown>) => Promise<unknown> {
  return async (message) => {
    const start = Date.parse(String(message.start_time)) / 1000;
    const cut: Record<string, Row[]> = {};
    for (const [role, rows] of Object.entries(history)) {
      const inside = rows.filter((row) => row[1] >= start);
      const before = rows.filter((row) => row[1] < start).at(-1);
      cut[role] = before ? [[before[0], start], ...inside] : [...inside];
    }
    return historyAnswer(cut);
  };
}

export interface Session {
  controller: RunController;
  host: Host;
  src: RunSources;
  hass: RunHass;
}

interface OpenOptions {
  base: Live;
  steps: readonly Step[];
  /** Server time of the opening. */
  now: number;
  sources?: Partial<RunSources>;
}

/** A fresh controller (reload or second device) that reads the history of the stream up to `now`. */
export async function openReplay({ base, steps, now, sources }: OpenOptions): Promise<Session> {
  vi.setSystemTime(now * 1000);
  const hass = hassOf(liveAt(base, steps, now), windowed(historyAt(base, steps, now)));
  const host = makeHost();
  const controller = new RunController(host);
  controller.hostConnected();
  const src = sourcesOf(sources);
  controller.sync(hass, src);
  await flush();
  return { controller, host, src, hass };
}

/** A controller that is open before the stream starts (history: only the base states). */
export async function begin(
  base: Live,
  sources?: Partial<RunSources>,
  startAt: number = T,
): Promise<Session> {
  return openReplay({ base, steps: [], now: startAt, sources });
}

export type Order = "together" | "vacuum-first" | "status-first";

/** Delivers the steps one hass update each (with `order` for vacuum and status of one step). */
export async function play(
  session: Session,
  steps: readonly Step[],
  order: Order = "together",
): Promise<void> {
  for (const step of steps) {
    await passTo(step.at + 1);
    const vacuumPart: Live = {};
    const statusPart: Live = {};
    if (step.vacuum !== undefined) vacuumPart.vacuum = [step.vacuum, step.at];
    if (step.room !== undefined) vacuumPart.room = [step.room, step.at];
    if (step.helper !== undefined) vacuumPart.helper = [step.helper, step.at];
    if (step.status !== undefined) statusPart.status = [step.status, step.at];
    const parts =
      order === "together"
        ? [{ ...vacuumPart, ...statusPart }]
        : order === "vacuum-first"
          ? [vacuumPart, statusPart]
          : [statusPart, vacuumPart];
    for (const part of parts) {
      if (Object.keys(part).length === 0) continue;
      session.hass = withLive(session.hass, part);
      session.controller.sync(session.hass, session.src);
    }
    await flush();
  }
}

/** Live view at `until`: the stream played from the start, then time passes up to `until`. */
export async function liveView(
  base: Live,
  steps: readonly Step[],
  until: number,
  options: { order?: Order; sources?: Partial<RunSources>; startAt?: number } = {},
): Promise<Session> {
  const session = await begin(base, options.sources, options.startAt);
  await play(
    session,
    steps.filter((step) => step.at <= until),
    options.order,
  );
  await passTo(until);
  await flush();
  return session;
}

export const FINISHED = ["completed", "aborted", "ended"];
export const rowsOf = (controller: RunController): string[] =>
  controller.view.rows.map((row) => `${row.name}:${row.status}`);

/** Requests of the history (`callWS` messages) of a session. */
export const requestsOf = (session: Session): number => session.hass.callWS.mock.calls.length;
