import type { ReactiveController, ReactiveControllerHost } from "lit";
import { decodeJob } from "./core/job-codec";
import { type RoomMap, selectedMap } from "./core/rooms";
import {
  createRunState,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  selectRunView,
  type VacuumState,
} from "./core/run-reducer";
import { type HistoryRows, loadHistory } from "./ha/history";
import type { Hass, HassEntity } from "./types";

/**
 * Entities and data the controller follows. `null` means: role or helper not available.
 * `maps` are the loaded `get_maps` maps (null while not loaded); the selected map is the state of
 * the `selected_map` select (core/rooms `selectedMap`).
 */
export interface RunSources {
  vacuum: string;
  current_room: string | null;
  status: string | null;
  error: string | null;
  selected_map: string | null;
  job_helper: string | null;
  maps: readonly RoomMap[] | null;
}

type Role = "vacuum" | "room" | "status" | "error";
type HistoryState = "loading" | "ready" | "unavailable";

const ROLES: readonly Role[] = ["vacuum", "room", "status", "error"];
const VACUUM_STATES: ReadonlySet<string> = new Set([
  "docked",
  "idle",
  "cleaning",
  "paused",
  "returning",
  "error",
  "unavailable",
]);
/** Vacuum states that belong to a run in progress. */
const ACTIVE_VACUUM: ReadonlySet<string> = new Set(["cleaning", "paused", "returning", "error"]);
const UNREADABLE: ReadonlySet<string> = new Set(["unavailable", "unknown"]);
/** Order of events with the same time: plan, vacuum, room, status, error, tick. */
const RANK: Record<RunEvent["type"], number> = {
  plan: 0,
  vacuum: 1,
  room: 2,
  status: 3,
  error: 4,
  tick: 5,
};

const WINDOW_LEAD_SECONDS = 60;
const WIDEN_SECONDS = 6 * 3600;
const DWELL_SECONDS = 60;
const TIMER_MARGIN_MS = 100;
/** A plan written longer than this before the last vacuum change does not widen the history window. */
const MAX_PLAN_LEAD_SECONDS = 120;
/** A browser clock behind the server by less than this counts as in step (network delay, rounding). */
const SKEW_THRESHOLD_SECONDS = 15;
/** A browser clock ahead counts only from this age of the freshest state on (dwell time plus 20 s). */
const SKEW_AHEAD_SECONDS = DWELL_SECONDS + 20;
/** A sync more than this long after the previous one marks a gap in the update stream. */
const MAX_SYNC_GAP_SECONDS = 30;
/** After a gap, live values do not count for the clock offset for this long (browser clock). */
const GAP_GRACE_SECONDS = 30;

const nowSeconds = (): number => Date.now() / 1000;

/** Second (HA server clock) the entity was last changed; falls back to the browser clock. */
function changedAt(entity: HassEntity): number {
  const seconds = Date.parse(entity.last_changed ?? entity.last_updated ?? "") / 1000;
  return Number.isNaN(seconds) ? nowSeconds() : seconds;
}

const normalizeRoom = (room: string | null): string | null =>
  room === null || room === "" || UNREADABLE.has(room) ? null : room;

function eventOf(role: Role, state: string, at: number): RunEvent | null {
  switch (role) {
    case "vacuum":
      return {
        type: "vacuum",
        at,
        state: (VACUUM_STATES.has(state) ? state : "unknown") as VacuumState,
      };
    case "room":
      return { type: "room", at, room: state };
    case "status":
      return { type: "status", at, status: state };
    case "error":
      return UNREADABLE.has(state) ? null : { type: "error", at, error: state };
  }
}

/** Stable sort by time, then by event type. */
const sortEvents = (events: readonly RunEvent[]): RunEvent[] =>
  [...events].sort((a, b) => a.at - b.at || RANK[a.type] - RANK[b.type]);

function roleIds(sources: RunSources): Partial<Record<Role, string>> {
  const ids: Partial<Record<Role, string>> = { vacuum: sources.vacuum };
  if (sources.current_room) ids.room = sources.current_room;
  if (sources.status) ids.status = sources.status;
  if (sources.error) ids.error = sources.error;
  return ids;
}

interface Latest {
  hass: Hass;
  sources: RunSources;
}

/**
 * Follows the cleaning run of one vacuum for the card (ADR 0006, decision 3, F-4, F-7, F-9): reads the
 * history once per vacuum, feeds the pure run reducer with history and live events (HA server clock),
 * adopts the plan of the job helper, and runs at most one timer for the 60 s dwell of a passage.
 *
 * Limits:
 * - The timer exists only while the reported room is an open plan room and its deadline lies ahead;
 *   a lasting passage through a room outside the plan or a finished room starts no further timer (F-4).
 * - The browser/server clock offset is estimated from the age (browser now minus last_changed) of
 *   states and subtracted from the browser clock. Behind: the smallest age over all states, corrected
 *   from -15 s. Ahead: only the smallest age at live state changes (a role's stamp changing after its
 *   first sync, and not within 30 s after a gap of more than 30 s between two syncs, because
 *   changes reported late after a gap would look like a skew) counts, never first states (their age may just be an idle state), corrected from
 *   80 s. Skews of 15 to 80 s ahead stay uncorrected; a live plan change is dated with the newest stamp
 *   of helper or map select (at most the corrected clock), so such a skew does not lift `lastAt`.
 *   Reset on entity change and reconnect.
 * - The history window starts 60 s before the last vacuum change; the helper's `started_at` widens it
 *   only when at most 120 s earlier. If no run start is found, the window is widened once by 6 h.
 */
export class RunController implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private connected = false;
  /** Increases on every restart; answers of older requests are discarded. */
  private generation = 0;
  private key: string | null = null;
  private latest: Latest | null = null;
  private machine: RunState = createRunState();
  private runView: RunView = selectRunView(this.machine);
  private historyState: HistoryState = "loading";
  private isStale = false;
  private signature = "";
  /** `state@time` of each role as last seen; a different value is a change. */
  private seen: Partial<Record<Role, string>> = {};
  /** Live events that arrived while the history loads. */
  private buffer: RunEvent[] = [];
  private lastAt = Number.NEGATIVE_INFINITY;
  private planSignature: string | null = null;
  private helperText: string | null = null;
  private previousVacuum: string | null = null;
  private runStart = Number.NEGATIVE_INFINITY;
  private roomName: string | null = null;
  private roomAt = Number.NEGATIVE_INFINITY;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Smallest age of any state seen (browser clock minus server time); Infinity until seen. */
  private minAge = Number.POSITIVE_INFINITY;
  /** Smallest age of a state at the moment it changed live (after the first sync of its role). */
  private minLiveAge = Number.POSITIVE_INFINITY;
  /** Browser time of the previous `sync`; a gap in the update stream makes live ages unreliable. */
  private lastSyncAt = Number.NEGATIVE_INFINITY;
  /** Browser time until which live values do not count (grace period after a detected gap). */
  private gapUntil = Number.NEGATIVE_INFINITY;
  /** True outside a gap and its grace period. */
  private continuous = false;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }

  /** Current run view (selectRunView of the reducer state). */
  get view(): RunView {
    return this.runView;
  }

  /** State of the one history request: loading, ready, or unavailable (AC-80). */
  get history(): HistoryState {
    return this.historyState;
  }

  /** True while the room sensor, the vacuum or the helper is unavailable (AC-83). */
  get stale(): boolean {
    return this.isStale;
  }

  /** Call on every hass update. */
  sync(hass: Hass | undefined, sources: RunSources): void {
    if (!this.connected || hass === undefined) return;
    this.latest = { hass, sources };
    const now = nowSeconds();
    const gap = Number.isFinite(this.lastSyncAt) && now - this.lastSyncAt > MAX_SYNC_GAP_SECONDS;
    if (gap) this.gapUntil = now + GAP_GRACE_SECONDS;
    this.continuous = now >= this.gapUntil;
    const key = Object.values(roleIds(sources)).join("|");
    if (key !== this.key) {
      this.restart(key, hass, sources);
    } else if (this.historyState === "loading") {
      this.buffer.push(...this.changes(hass, sources));
    } else {
      this.follow(hass, sources);
    }
    this.lastSyncAt = now; // after a possible reset, so the next sync can detect a gap
    this.commit();
  }

  hostConnected(): void {
    this.connected = true;
  }

  hostDisconnected(): void {
    this.connected = false;
    this.reset();
  }

  private reset(): void {
    this.generation += 1;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.key = null;
    this.latest = null;
    this.historyState = "loading";
    this.seen = {};
    this.buffer = [];
    this.planSignature = null;
    this.helperText = null;
    this.minAge = Number.POSITIVE_INFINITY;
    this.minLiveAge = Number.POSITIVE_INFINITY;
    // A new entity set or connection starts without gap history (the first sync is never a gap).
    this.lastSyncAt = Number.NEGATIVE_INFINITY;
    this.gapUntil = Number.NEGATIVE_INFINITY;
    this.resetMachine();
  }

  /** Estimated offset browser clock minus server clock; small values count as 0. */
  private get skew(): number {
    // A browser clock behind the server is unambiguous (no state is from the future), so every state
    // counts. A large positive age may also just be an idle state (or a card opened long after a
    // change), so a clock ahead is judged only from live state changes, beyond dwell time plus margin.
    if (this.minAge <= -SKEW_THRESHOLD_SECONDS) return this.minAge;
    if (Number.isFinite(this.minLiveAge) && this.minLiveAge >= SKEW_AHEAD_SECONDS) {
      return this.minLiveAge;
    }
    return 0;
  }

  /** Browser clock corrected to the server clock. */
  private serverNow(): number {
    return nowSeconds() - this.skew;
  }

  private resetMachine(): void {
    this.machine = createRunState();
    this.runView = selectRunView(this.machine);
    this.lastAt = Number.NEGATIVE_INFINITY;
    this.previousVacuum = null;
    this.runStart = Number.NEGATIVE_INFINITY;
    this.roomName = null;
    this.roomAt = Number.NEGATIVE_INFINITY;
  }

  private restart(key: string, hass: Hass, sources: RunSources): void {
    this.reset();
    this.key = key;
    this.latest = { hass, sources };
    this.changes(hass, sources);
    void this.load(this.generation, hass, sources);
  }

  /** Live events of the roles whose state or change time differ from the last seen ones. */
  private changes(hass: Hass, sources: RunSources): RunEvent[] {
    const events: RunEvent[] = [];
    for (const role of ROLES) {
      const id = roleIds(sources)[role];
      const entity = id === undefined ? undefined : hass.states[id];
      if (!entity) continue;
      const at = changedAt(entity);
      const age = nowSeconds() - at;
      this.minAge = Math.min(this.minAge, age);
      const stamp = `${entity.state}@${at}`;
      const previous = this.seen[role];
      if (previous === stamp) continue;
      if (previous !== undefined && this.continuous) {
        this.minLiveAge = Math.min(this.minLiveAge, age);
      }
      this.seen[role] = stamp;
      const event = eventOf(role, entity.state, at);
      if (event) events.push(event);
    }
    return sortEvents(events);
  }

  private follow(hass: Hass, sources: RunSources): void {
    const events = this.changes(hass, sources);
    const plan = this.historyState === "ready" ? this.planEvent(hass, sources, true) : null;
    if (events.length === 0 && plan === null) return;
    for (const event of events) this.feed(event);
    if (plan) this.feed(plan);
    this.advance();
  }

  /** Plan event when helper text, selected map or rooms differ from the last one given to the reducer. */
  private planEvent(hass: Hass, sources: RunSources, live: boolean): RunEvent | null {
    const helper = sources.job_helper === null ? undefined : hass.states[sources.job_helper];
    if (!helper) this.helperText = null;
    else if (!UNREADABLE.has(helper.state)) this.helperText = helper.state;
    const select = sources.selected_map === null ? undefined : hass.states[sources.selected_map];
    const map = sources.maps ? selectedMap(sources.maps, select?.state ?? null) : undefined;
    const rooms = map?.rooms ?? [];
    const signature = `${this.helperText ?? ""}|${map?.flag ?? ""}|${rooms.map((r) => `${r.id}:${r.name}`).join(",")}`;
    if (signature === this.planSignature) return null;
    this.planSignature = signature;
    const at = live || !helper ? this.livePlanAt(hass, sources) : changedAt(helper);
    return {
      type: "plan",
      at,
      job: decodeJob(this.helperText),
      map_flag: map?.flag ?? null,
      rooms,
    };
  }

  /**
   * Time of a live plan change: the newest stamp of helper and map select, never after the corrected
   * browser clock and never before the last event (an uncorrected clock lead must not reach `lastAt`).
   */
  private livePlanAt(hass: Hass, sources: RunSources): number {
    const now = this.serverNow();
    const stamps = [sources.job_helper, sources.selected_map].flatMap((id) => {
      const entity = id === null ? undefined : hass.states[id];
      return entity ? [changedAt(entity)] : [];
    });
    const stamp = stamps.length > 0 ? Math.max(...stamps) : now;
    return Math.max(Math.min(now, stamp), this.lastAt);
  }

  private async load(generation: number, hass: Hass, sources: RunSources): Promise<void> {
    const ids = Object.values(roleIds(sources));
    let start = this.windowStart(hass, sources);
    for (let widened = false; ; widened = true) {
      let rows: HistoryRows;
      try {
        rows = await loadHistory(hass, ids, start);
      } catch {
        if (generation === this.generation) this.fallBack();
        return;
      }
      if (generation !== this.generation) return;
      if (!this.readable(rows, sources)) {
        this.fallBack();
        return;
      }
      this.replay(rows, sources);
      if (widened || !this.runMissing()) break;
      start -= WIDEN_SECONDS;
    }
    this.historyState = "ready";
    this.buffer = [];
    this.commit();
  }

  /** 60 s before the last vacuum change, or before the plan time if that is at most 120 s earlier. */
  private windowStart(hass: Hass, sources: RunSources): number {
    const vacuum = hass.states[sources.vacuum];
    const helper = sources.job_helper === null ? undefined : hass.states[sources.job_helper];
    const planAt = decodeJob(helper?.state)?.started_at ?? Number.POSITIVE_INFINITY;
    const vacuumAt = vacuum ? changedAt(vacuum) : nowSeconds();
    const plausible = planAt >= vacuumAt - MAX_PLAN_LEAD_SECONDS;
    return Math.min(plausible ? planAt : vacuumAt, vacuumAt) - WINDOW_LEAD_SECONDS;
  }

  /** The vacuum and the room sensor must have rows; otherwise no history is stored for them (AC-80). */
  private readable(rows: HistoryRows, sources: RunSources): boolean {
    const needed = [sources.vacuum, sources.current_room].filter((id) => id !== null);
    return needed.every((id) => (rows[id]?.length ?? 0) > 0);
  }

  /** The vacuum runs now, but the history shows no run start (AC-141). */
  private runMissing(): boolean {
    const { latest } = this;
    const state = latest ? latest.hass.states[latest.sources.vacuum]?.state : undefined;
    return this.runView.phase === "none" && state !== undefined && ACTIVE_VACUUM.has(state);
  }

  /** Feeds history, plan and the live events buffered meanwhile to a fresh reducer state. */
  private replay(rows: HistoryRows, sources: RunSources): void {
    const events: RunEvent[] = [...this.buffer];
    for (const role of ROLES) {
      const id = roleIds(sources)[role];
      for (const row of id === undefined ? [] : (rows[id] ?? [])) {
        const event = eventOf(role, row.state, row.at);
        if (event) events.push(event);
      }
    }
    this.planSignature = null;
    const plan = this.latest ? this.planEvent(this.latest.hass, sources, false) : null;
    if (plan) events.push(plan);
    this.resetMachine();
    for (const event of sortEvents(events)) this.feed(event);
    this.advance();
  }

  /**
   * No readable history: the run start is synthesized from the live state, the plan is not assigned
   * (AC-80).
   */
  private fallBack(): void {
    const { latest } = this;
    this.historyState = "unavailable";
    this.buffer = [];
    this.resetMachine();
    if (latest) {
      const { hass, sources } = latest;
      this.seen = {};
      const events = this.changes(hass, sources);
      for (const event of sortEvents(events.flatMap((event) => this.withRunStart(event)))) {
        this.feed(event);
      }
      this.advance();
    }
    this.commit();
  }

  /** A live vacuum state in a run gets a `docked` and a `cleaning` event before it. */
  private withRunStart(event: RunEvent): RunEvent[] {
    if (event.type !== "vacuum" || !ACTIVE_VACUUM.has(event.state)) return [event];
    const docked: RunEvent = { ...event, state: "docked" };
    const cleaning: RunEvent = { ...event, state: "cleaning" };
    return event.state === "cleaning" ? [docked, cleaning] : [docked, cleaning, event];
  }

  private feed(event: RunEvent): void {
    const at = Math.max(event.at, this.lastAt);
    // A tick only evaluates dwell times; with a not yet corrected clock it may lie ahead of the server.
    if (event.type !== "tick") this.lastAt = at;
    const next: RunEvent = { ...event, at };
    if (next.type === "vacuum" && !UNREADABLE.has(next.state)) {
      const starts =
        next.state === "cleaning" && ["docked", "idle"].includes(this.previousVacuum ?? "");
      if (starts) this.runStart = at;
      this.previousVacuum = next.state;
    } else if (next.type === "room") {
      const name = normalizeRoom(next.room);
      if (name !== this.roomName) {
        this.roomName = name;
        this.roomAt = at;
      }
    }
    this.machine = reduce(this.machine, next);
  }

  /** Lets the reducer evaluate the dwell times up to now, refreshes the view and the one timer. */
  private advance(): void {
    const now = this.serverNow();
    this.feed({ type: "tick", at: now });
    this.runView = selectRunView(this.machine);
    clearTimeout(this.timer);
    this.timer = undefined;
    const { phase, passing, rows } = this.runView;
    if (passing === null || (phase !== "running" && phase !== "paused")) return;
    if (!rows.some((row) => row.name === passing && row.status === "open")) return;
    const deadline = Math.max(this.roomAt, this.runStart) + DWELL_SECONDS;
    if (deadline <= now) return;
    const delay = (deadline - now) * 1000 + TIMER_MARGIN_MS;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.advance();
      this.commit();
    }, delay);
  }

  /** Asks the host for an update when the view, the history state or the stale flag changed. */
  private commit(): void {
    const { latest } = this;
    const { hass, sources } = latest ?? {};
    const watched = [sources?.vacuum, sources?.current_room, sources?.job_helper];
    this.isStale = watched.some((id) => id != null && hass?.states[id]?.state === "unavailable");
    const signature = JSON.stringify([this.runView, this.historyState, this.isStale]);
    if (signature === this.signature) return;
    this.signature = signature;
    this.host.requestUpdate();
  }
}
