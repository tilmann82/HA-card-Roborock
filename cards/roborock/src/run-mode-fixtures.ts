import { vi } from "vitest";
import type { RunMode } from "./core/run-mode";
import { RunController, type RunSources } from "./run-controller";
import { hassOf, IDS, jobText, type RunHass, sourcesOf, T, W } from "./run-fixtures";
import { flush, type Host, makeHost, passTo } from "./run-stream-fixtures";
import type { HassEntity } from "./types";

/*
 * Test world for the run mode (ADR 0009, increment 20d): every entity has a list of records (state,
 * last_changed, last_updated and, for the vacuum, the attribute `fan_speed`). The same world gives the live
 * states at any time (`statesAt`) and the answers of a fake `history/history_during_period` (with and
 * without attributes, like HA: rows from the start on, plus the state before it dated at the start).
 */

export const MODE_IDS = {
  mode: "select.robert_cleaning_mode",
  mop_mode: "select.robert_mop_mode",
  mop_intensity: "select.robert_mop_intensity",
} as const;

/** The three mode roles as controller sources. */
export const MODE_SOURCES: Partial<RunSources> = {
  cleaning_mode: MODE_IDS.mode,
  mop_mode: MODE_IDS.mop_mode,
  mop_intensity: MODE_IDS.mop_intensity,
};

/** A state of an entity: last change, last update (seconds, server clock) and the vacuum fan speed. */
export interface Rec {
  state: string;
  lc: number;
  lu: number;
  fan?: string;
}

export type World = Readonly<Record<string, readonly Rec[]>>;

/** A state change at `at` (last_changed = last_updated). */
export const rec = (state: string, at: number, fan?: string): Rec => ({
  state,
  lc: at,
  lu: at,
  ...(fan === undefined ? {} : { fan }),
});

/** An attribute update at `at` without a state change (last_changed stays at `lc`). */
export const touch = (state: string, lc: number, at: number, fan: string): Rec => ({
  state,
  lc,
  lu: at,
  fan,
});

/** Robot at the dock, job of the default plan, modes as before every run (no mode change yet). */
export const BASE_WORLD: World = {
  [IDS.vacuum]: [rec("docked", W, "turbo")],
  [IDS.room]: [rec("Guest room", W)],
  [IDS.status]: [rec("charging", W)],
  [IDS.error]: [rec("none", W)],
  [IDS.select]: [rec("Map 0", T - 3600)],
  [IDS.helper]: [rec(jobText(), T - 2)],
  [MODE_IDS.mode]: [rec("vac_and_mop", W)],
  [MODE_IDS.mop_mode]: [rec("standard", W)],
  [MODE_IDS.mop_intensity]: [rec("intense", W)],
};

/** The world with more records appended to the given entities (or new entities). */
export function extend(world: World, more: World): World {
  const merged: Record<string, readonly Rec[]> = { ...world };
  for (const [id, recs] of Object.entries(more)) merged[id] = [...(world[id] ?? []), ...recs];
  return merged;
}

/** The world with the records of these entities replaced. */
export const replace = (world: World, more: World): World => ({ ...world, ...more });

const iso = (seconds: number): string => new Date(seconds * 1000).toISOString();

function entityOf(entity_id: string, r: Rec): HassEntity {
  return {
    entity_id,
    state: r.state,
    last_changed: iso(r.lc),
    last_updated: iso(r.lu),
    attributes: r.fan === undefined ? {} : { fan_speed: r.fan },
  };
}

/** Live states at `t` (the vacuum at `vacuumAt`, for a vacuum that is delivered before the others). */
export function statesAt(
  world: World,
  t: number,
  vacuumAt: number = t,
): Record<string, HassEntity> {
  const states: Record<string, HassEntity> = {};
  for (const [id, recs] of Object.entries(world)) {
    const until = id === IDS.vacuum ? vacuumAt : t;
    const latest = recs.filter((r) => r.lu <= until).at(-1);
    if (latest) states[id] = entityOf(id, latest);
  }
  return states;
}

/** Which history requests fail: the one with the states (and no attributes) or the one with attributes. */
export interface Failures {
  states?: boolean;
  attributes?: boolean;
}

function compress(r: Rec, withAttributes: boolean): Record<string, unknown> {
  return {
    s: r.state,
    lu: r.lu,
    ...(r.lc === r.lu ? {} : { lc: r.lc }),
    ...(withAttributes ? { a: r.fan === undefined ? {} : { fan_speed: r.fan } } : {}),
  };
}

/** Fake `history/history_during_period`: rows up to the browser time, compressed like the HA frontend. */
export function answerOf(world: World, fail: Failures) {
  return async (message: Record<string, unknown>): Promise<unknown> => {
    const withAttributes = message.no_attributes === false;
    if (withAttributes ? fail.attributes : fail.states) throw new Error("history request failed");
    const start = Date.parse(String(message.start_time)) / 1000;
    const now = Date.now() / 1000;
    const answer: Record<string, unknown[]> = {};
    for (const id of message.entity_ids as string[]) {
      const known = (world[id] ?? []).filter((r) => r.lu <= now);
      const before = known.filter((r) => r.lu < start).at(-1);
      const inside = known.filter((r) => r.lu >= start);
      const rows = before ? [{ ...before, lc: start, lu: start }, ...inside] : inside;
      answer[id] = rows.map((r) => compress(r, withAttributes));
    }
    return answer;
  };
}

export interface ModeSession {
  controller: RunController;
  host: Host;
  src: RunSources;
  hass: RunHass;
  world: World;
  openedAt: number;
}

interface OpenOptions {
  sources?: Partial<RunSources>;
  fail?: Failures;
  /** False: do not wait for the answers of the history (default true). */
  settle?: boolean;
  /** Replaces the fake history answer (for example one that is delivered late). */
  answer?: (message: Record<string, unknown>) => Promise<unknown>;
}

/** A fresh controller (reload, second device) opened at server time `now`, with the mode roles. */
export async function openAt(
  world: World,
  now: number,
  { sources, fail = {}, settle = true, answer }: OpenOptions = {},
): Promise<ModeSession> {
  vi.setSystemTime(now * 1000);
  const base = hassOf({}, answer ?? answerOf(world, fail));
  const hass: RunHass = { ...base, states: statesAt(world, now) };
  const host = makeHost();
  const controller = new RunController(host);
  controller.hostConnected();
  const src = sourcesOf({ ...MODE_SOURCES, ...sources });
  controller.sync(hass, src);
  if (settle) await flush();
  return { controller, host, src, hass, world, openedAt: now };
}

/**
 * Delivers every change of the world after the opening, up to `until`, one hass update per change time
 * (the browser sees a change one second after its server time). With `vacuumFirst` the vacuum of a change
 * time is delivered alone first, the other entities in a second update (same time stamps).
 */
export async function playTo(
  session: ModeSession,
  until: number,
  { vacuumFirst = false }: { vacuumFirst?: boolean } = {},
): Promise<void> {
  const times = [...new Set(Object.values(session.world).flatMap((recs) => recs.map((r) => r.lu)))]
    .filter((t) => t > session.openedAt && t <= until)
    .sort((a, b) => a - b);
  for (const t of times) {
    await passTo(t + 1);
    if (vacuumFirst) {
      session.hass = { ...session.hass, states: statesAt(session.world, t - 0.001, t) };
      session.controller.sync(session.hass, session.src);
    }
    session.hass = { ...session.hass, states: statesAt(session.world, t) };
    session.controller.sync(session.hass, session.src);
    await flush();
  }
  await passTo(until);
  await flush();
}

/** A controller that follows the world live from `startAt` to `until`. */
export async function liveTo(
  world: World,
  startAt: number,
  until: number,
  options: OpenOptions & { vacuumFirst?: boolean } = {},
): Promise<ModeSession> {
  const session = await openAt(world, startAt, options);
  await playTo(session, until, { vacuumFirst: options.vacuumFirst ?? false });
  return session;
}

/** The run mode of the view. */
export const modeOf = (session: ModeSession): RunMode | null => session.controller.view.mode;

export const runMode = (
  mode: string | null,
  fan: string | null,
  mop_mode: string | null,
  mop_intensity: string | null,
): RunMode => ({ mode, fan, mop_mode, mop_intensity });

/** The history requests (callWS messages) with or without attributes. */
export function requests(
  session: ModeSession,
  withAttributes: boolean,
): Array<Record<string, unknown>> {
  return session.hass.callWS.mock.calls
    .map(([message]) => message)
    .filter((message) => (message.no_attributes === false) === withAttributes);
}
