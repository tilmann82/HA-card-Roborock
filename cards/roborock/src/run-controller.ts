import type { ReactiveController, ReactiveControllerHost } from "lit";
import { decodeJob, type Job } from "./core/job-codec";
import { type Room, type RoomMap, selectedMap } from "./core/rooms";
import type { RunMode } from "./core/run-mode";
import {
  createRunState,
  nextDeadline,
  RESUME_WINDOW_SECONDS,
  type RunEvent,
  type RunState,
  type RunView,
  reduce,
  resumeDeadline,
  START_MAX_SECONDS,
  selectRunView,
  type VacuumState,
} from "./core/run-reducer";
import { type FanRow, type HistoryRows, loadFanHistory, loadHistory } from "./ha/history";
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
  /** Mode roles (ADR 0009): select entity ids; absent or null = role not available. */
  cleaning_mode?: string | null;
  mop_mode?: string | null;
  mop_intensity?: string | null;
  /** True while `maps` is still being loaded (not after an error or timeout). */
  maps_loading?: boolean;
}

/** Most live events kept for a repeated replay while the maps load. */
const MAX_WAIT_EVENTS = 500;

/** The select roles `mode`, `mop_mode`, `mop_intensity` are the parts of the run mode (ADR 0009). */
type ModeRole = "mode" | "mop_mode" | "mop_intensity";
type Role = "vacuum" | "room" | "status" | "error" | ModeRole;
type HistoryState = "loading" | "ready" | "unavailable";

const ROLES: readonly Role[] = [
  "vacuum",
  "room",
  "status",
  "error",
  "mode",
  "mop_mode",
  "mop_intensity",
];
const isModeRole = (role: Role): role is ModeRole =>
  role === "mode" || role === "mop_mode" || role === "mop_intensity";

/** Everything one history request round brings: the states and the vacuum's `fan_speed` rows. */
interface HistoryData {
  rows: HistoryRows;
  fan: readonly FanRow[];
}

/** The suction is asked (history and live) only when the card knows at least one mode role. */
const hasModeRole = (sources: RunSources): boolean =>
  Boolean(sources.cleaning_mode || sources.mop_mode || sources.mop_intensity);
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
/** Order of events with the same time: plan, mode (before the vacuum: ADR 0009), vacuum, room, status, error. */
const RANK: Record<RunEvent["type"], number> = {
  plan: 0,
  mode: 1,
  vacuum: 2,
  room: 3,
  status: 4,
  error: 5,
  clock: 6,
  launch: 7,
  card_end: 8,
};

const WINDOW_LEAD_SECONDS = 60;
const WIDEN_SECONDS = 6 * 3600;
/** A browser clock behind the server by less than this counts as in step (network delay, rounding). */
const SKEW_THRESHOLD_SECONDS = 15;
/**
 * A browser clock ahead counts only from this age of a live state change on: clearly above one poll
 * interval of the room sensor (up to 42 s) plus delivery delay, so late delivered changes are no skew.
 */
const SKEW_AHEAD_SECONDS = 80;
/** A sync more than this long after the previous one marks a gap in the update stream. */
const MAX_SYNC_GAP_SECONDS = 30;
/** After a gap, live values do not count for the clock offset for this long (browser clock). */
const GAP_GRACE_SECONDS = 30;

/**
 * The end of the resume window takes effect this long after the deadline (AC-335), live (timer) and in
 * the replay alike (AC-347): a `cleaning` dated just before the end may reach the browser a little later
 * and must still count as a resume. The clock event itself stays dated at the deadline. Only the resume
 * deadline gets it; the prior and the start deadline stay exact.
 */
const RESUME_TOLERANCE_SECONDS = 5;

const nowSeconds = (): number => Date.now() / 1000;

/** Second (HA server clock) the entity was last changed; falls back to the browser clock. */
function changedAt(entity: HassEntity): number {
  const seconds = Date.parse(entity.last_changed ?? entity.last_updated ?? "") / 1000;
  return Number.isNaN(seconds) ? nowSeconds() : seconds;
}

/** Second the entity was last updated (an attribute update does not change `last_changed`). */
function updatedAt(entity: HassEntity): number {
  const seconds = Date.parse(entity.last_updated ?? "") / 1000;
  return Number.isNaN(seconds) ? changedAt(entity) : seconds;
}

/** One mode event per change of the suction value (the rows come oldest first). */
function fanEvents(rows: readonly FanRow[]): RunEvent[] {
  return rows
    .filter((row, index) => row.fan !== rows[index - 1]?.fan)
    .map((row) => ({ type: "mode", at: row.at, part: "fan", value: row.fan }));
}

function eventOf(role: Role, state: string, at: number): RunEvent | null {
  if (isModeRole(role)) return { type: "mode", at, part: role, value: state };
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
    default:
      return null;
  }
}

/** The reducer ignores such a vacuum value, so it cannot carry the vacuum state over. */
const isUnreadableVacuum = (event: RunEvent): boolean =>
  event.type === "vacuum" && (event.state === "unavailable" || event.state === "unknown");

/** Stable sort by time, then by event type. */
export const sortEvents = (events: readonly RunEvent[]): RunEvent[] =>
  [...events].sort((a, b) => a.at - b.at || RANK[a.type] - RANK[b.type]);

function roleIds(sources: RunSources): Partial<Record<Role, string>> {
  const ids: Partial<Record<Role, string>> = { vacuum: sources.vacuum };
  if (sources.current_room) ids.room = sources.current_room;
  if (sources.status) ids.status = sources.status;
  if (sources.error) ids.error = sources.error;
  if (sources.cleaning_mode) ids.mode = sources.cleaning_mode;
  if (sources.mop_mode) ids.mop_mode = sources.mop_mode;
  if (sources.mop_intensity) ids.mop_intensity = sources.mop_intensity;
  return ids;
}

interface Latest {
  hass: Hass;
  sources: RunSources;
}

/**
 * Follows the cleaning run of one vacuum for the card (ADR 0006, decision 3, N-2, F-7, F-9): reads the
 * history once per vacuum, feeds the pure run reducer with history and live events (HA server clock),
 * and adopts the plan of the job helper. The view changes with `hass` updates and with one timer set on
 * `nextDeadline` of the reducer state (server time, converted with the clock offset below); when it
 * fires, a `clock` event lets the deadline expire. No deadline, no timer.
 *
 * Limits:
 * - The browser/server clock offset is estimated from the age (browser now minus last_changed) of
 *   states and subtracted from the browser clock. Behind: the smallest age over all states, corrected
 *   from -15 s. Ahead: only the smallest age at live state changes (a role's stamp changing after its
 *   first sync, and not within 30 s after a gap of more than 30 s between two syncs, because
 *   changes reported late after a gap would look like a skew) counts, never first states (their age may just be an idle state), corrected from
 *   80 s. Skews of 15 to 80 s ahead stay uncorrected; a live plan change is dated with the newest stamp
 *   of helper or map select (at most the corrected clock), so such a skew does not lift `lastAt`.
 *   Reset on entity change and reconnect.
 * - The history window starts 60 s before the last vacuum change or the helper's `started_at`,
 *   whichever is earlier, without an upper limit (a finished run with a plan is rebuilt after a
 *   reload). Only while the vacuum is active and no run start is found, it is widened once by 6 h.
 * - A finished run found in the history without plan rows (no plan, or a plan of another run) is
 *   hidden: the view stays `none`, the plan stays in the reducer. Runs followed live stay visible.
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
  /**
   * History rows of a replay made while the maps were not loaded yet (get_maps is slower than the
   * history): without rooms the plan cannot be built, so the replay is repeated once the maps arrive.
   */
  private rowsAwaitingMaps: HistoryData | null = null;
  /** Last `fan_speed` value given to the reducer (live); null until seen. */
  private seenFan: string | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;
  private planSignature: string | null = null;
  private helperText: string | null = null;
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
  /** The one pending timer for the next reducer deadline. */
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Browser time (seconds) at which `timer` fires. */
  private timerFiresAt: number | null = null;
  /** The own launch of this session (not part of the history); fed again after a replay. */
  private ownLaunch: Extract<RunEvent, { type: "launch" }> | null = null;
  /** The own end (stop or "to dock" from this card); not part of the history, fed again after a replay. */
  private ownEnd: Extract<RunEvent, { type: "card_end" }> | null = null;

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
      const events = this.changes(hass, sources);
      this.buffer.push(...events);
      this.spendLaunch(events);
    } else {
      this.follow(hass, sources);
    }
    this.lastSyncAt = now; // after a possible reset, so the next sync can detect a gap
    this.commit();
  }

  /**
   * Own start call returned successfully (AC-166): `job` is the written job or null, `rooms` the room
   * list of the started map. The event is dated with the corrected server time and kept in memory,
   * because the history does not contain it and a replay starts from a fresh reducer state.
   */
  launch(job: Job | null, rooms: readonly Room[], statusBefore: string | null): void {
    if (!this.connected || this.key === null) return;
    const event: RunEvent = {
      type: "launch",
      at: this.serverNow(),
      job,
      rooms,
      status_before: statusBefore,
    };
    this.ownLaunch = event;
    this.feed(event);
    this.refreshView();
    this.commit();
  }

  /**
   * Stop or "to dock" from this card returned successfully (AC-327): a suspended run ends at once, an
   * active one with its next `docked`, without the resume window. Without an active run nothing happens.
   */
  endFromCard(): void {
    if (!this.connected || this.key === null) return;
    const { phase } = this.runView;
    if (phase !== "running" && phase !== "paused") return;
    const event: Extract<RunEvent, { type: "card_end" }> = {
      type: "card_end",
      at: this.serverNow(),
    };
    this.ownEnd = event;
    this.feed(event);
    this.refreshView();
    this.commit();
  }

  /**
   * Forgets the own launch once its job is done: a run began after it (`cleaning` seen live), the reducer
   * no longer holds the waiting state, or the upper limit is over. Otherwise a replay would bring the
   * waiting state back (AC-145, AC-166, AC-226).
   */
  private spendLaunch(events: readonly RunEvent[]): void {
    const launch = this.ownLaunch;
    if (launch === null) return;
    const began = events.some(
      (event) => event.type === "vacuum" && event.state === "cleaning" && event.at >= launch.at,
    );
    const expired = this.serverNow() >= launch.at + START_MAX_SECONDS;
    // While the history loads the reducer sees no live events (they are buffered), so its phase says nothing.
    const over = this.historyState !== "loading" && this.runView.phase !== "starting";
    if (began || expired || over) this.ownLaunch = null;
  }

  /**
   * Forgets the own end once the run it ended is over and a `cleaning` follows live: that begins a later
   * run, which a remembered end must never reach (AC-327). Until then a replay needs it (same result).
   */
  private spendEnd(events: readonly RunEvent[]): void {
    const { phase } = this.runView;
    if (this.ownEnd === null || phase === "running" || phase === "paused") return;
    if (events.some((event) => event.type === "vacuum" && event.state === "cleaning")) {
      this.ownEnd = null;
    }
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
    this.clearTimer();
    this.key = null;
    this.latest = null;
    this.historyState = "loading";
    this.seen = {};
    this.seenFan = null;
    this.buffer = [];
    this.rowsAwaitingMaps = null;
    this.ownLaunch = null;
    this.ownEnd = null;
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
    // change), so a clock ahead is judged only from live state changes, beyond SKEW_AHEAD_SECONDS.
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
    const fan = this.fanEvent(hass, sources);
    if (fan) events.push(fan);
    return sortEvents(events);
  }

  /**
   * The suction is an attribute of the vacuum, so only its value counts as a change (stamp
   * `last_updated`), and only when a mode role exists (AC-315).
   */
  private fanEvent(hass: Hass, sources: RunSources): RunEvent | null {
    const entity = hass.states[sources.vacuum];
    const fan = entity?.attributes.fan_speed;
    if (!entity || !hasModeRole(sources) || typeof fan !== "string" || fan === this.seenFan) {
      return null;
    }
    this.seenFan = fan;
    return { type: "mode", at: updatedAt(entity), part: "fan", value: fan };
  }

  private follow(hass: Hass, sources: RunSources): void {
    const events = this.changes(hass, sources);
    this.spendLaunch(events);
    this.spendEnd(events);
    if (this.rowsAwaitingMaps) {
      if (sources.maps !== null) {
        // The maps arrived: rebuild from the history and every live event since (the reducer is reset).
        const data = this.rowsAwaitingMaps;
        this.rowsAwaitingMaps = null;
        this.buffer.push(...events);
        this.replay(data, sources);
        this.buffer = [];
        return;
      }
      this.keepWaitingForMaps(events, sources);
    }
    const plan = this.historyState === "ready" ? this.planEvent(hass, sources, true) : null;
    if (events.length === 0 && plan === null) return;
    for (const event of events) this.feed(event);
    if (plan) this.feed(plan);
    this.refreshView();
  }

  /**
   * While the maps load, live events also go into a copy for the later replay (the reducer gets them
   * as usual). The copy is dropped when the maps stop loading (error, timeout) or it grows too large.
   */
  private keepWaitingForMaps(events: readonly RunEvent[], sources: RunSources): void {
    this.buffer.push(...events);
    if (sources.maps_loading === true && this.buffer.length <= MAX_WAIT_EVENTS) return;
    this.rowsAwaitingMaps = null;
    this.buffer = [];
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
    let last: HistoryData = { rows: {}, fan: [] };
    for (let widened = false; ; widened = true) {
      let data: HistoryData;
      try {
        data = await this.ask(hass, ids, sources, start);
      } catch {
        if (generation === this.generation) this.fallBack();
        return;
      }
      if (generation !== this.generation) return;
      if (!this.readable(data.rows, sources)) {
        this.fallBack();
        return;
      }
      last = data;
      if (this.latest === null) return;
      this.replay(data, this.latest.sources);
      if (widened || !this.runMissing(data.rows)) break;
      start -= WIDEN_SECONDS;
    }
    this.historyState = "ready";
    this.buffer = [];
    const current = this.latest?.sources;
    const waits = current?.job_helper != null && current.maps === null && current.maps_loading;
    this.rowsAwaitingMaps = waits ? last : null;
    this.commit();
  }

  /**
   * The state request and, in parallel, the attribute request for the suction (only with a mode role).
   * A failing attribute request leaves just the suction out; a failing state request rejects.
   */
  private async ask(
    hass: Hass,
    ids: readonly string[],
    sources: RunSources,
    start: number,
  ): Promise<HistoryData> {
    const fan: Promise<readonly FanRow[]> = hasModeRole(sources)
      ? loadFanHistory(hass, sources.vacuum, start).catch(() => [])
      : Promise.resolve([]);
    const [rows, fanRows] = await Promise.all([loadHistory(hass, ids, start), fan]);
    return { rows, fan: fanRows };
  }

  /** 60 s before the plan time or the last vacuum change, whichever is earlier (AC-67, no upper limit). */
  private windowStart(hass: Hass, sources: RunSources): number {
    const vacuum = hass.states[sources.vacuum];
    const helper = sources.job_helper === null ? undefined : hass.states[sources.job_helper];
    const planAt = decodeJob(helper?.state)?.started_at ?? Number.POSITIVE_INFINITY;
    const vacuumAt = vacuum ? changedAt(vacuum) : nowSeconds();
    return Math.min(planAt, vacuumAt) - WINDOW_LEAD_SECONDS;
  }

  /** The vacuum and the room sensor must have rows; otherwise no history is stored for them (AC-80). */
  private readable(rows: HistoryRows, sources: RunSources): boolean {
    const needed = [sources.vacuum, sources.current_room].filter((id) => id !== null);
    return needed.every((id) => (rows[id]?.length ?? 0) > 0);
  }

  /**
   * The history shows no run start although there should be one: the vacuum runs now (AC-141), or it
   * docked at most one resume window (plus its tolerance) ago while the history window opens in the middle of a run (its
   * first vacuum row is active), so a run without plan may still be suspended (AC-332, AC-334).
   */
  private runMissing(rows: HistoryRows): boolean {
    const { latest } = this;
    const entity = latest?.hass.states[latest.sources.vacuum];
    if (this.runView.phase !== "none" || entity === undefined) return false;
    if (ACTIVE_VACUUM.has(entity.state)) return true;
    const first = rows[latest?.sources.vacuum ?? ""]?.[0]?.state;
    return (
      entity.state === "docked" &&
      first !== undefined &&
      ACTIVE_VACUUM.has(first) &&
      this.serverNow() - changedAt(entity) <= RESUME_WINDOW_SECONDS + RESUME_TOLERANCE_SECONDS
    );
  }

  /** Seconds after `deadline` until it takes effect: the tolerance for the resume deadline, else 0. */
  private toleranceOf(deadline: number): number {
    return deadline === resumeDeadline(this.machine) ? RESUME_TOLERANCE_SECONDS : 0;
  }

  /** Feeds history, plan and the live events buffered meanwhile to a fresh reducer state. */
  private replay({ rows, fan }: HistoryData, sources: RunSources): void {
    this.spendLaunch([]);
    const events: RunEvent[] = [...this.buffer, ...fanEvents(fan)];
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
    if (this.ownLaunch) events.push(this.ownLaunch);
    if (this.ownEnd) events.push(this.ownEnd);
    const sorted = sortEvents(events);
    this.resetMachine();
    for (const event of sorted) this.feed(event);
    const deadline = nextDeadline(this.machine);
    // An expired deadline counts on reload; the clock event is dated at the deadline itself.
    if (deadline !== null && deadline + this.toleranceOf(deadline) <= this.serverNow())
      this.feed({ type: "clock", at: deadline });
    this.refreshView();
    if (this.hidesReplayedResult()) {
      // Only the hidden run goes: the last value of each role and the plan stay for the next run (AC-67).
      this.resetMachine();
      const parts: readonly (keyof RunMode)[] = ["mode", "fan", "mop_mode", "mop_intensity"];
      const lastModes = parts.map((part) =>
        sorted.filter((event) => event.type === "mode" && event.part === part).at(-1),
      );
      const lastOthers = (["vacuum", "room", "status", "error", "plan"] as const).map((type) =>
        sorted.filter((event) => event.type === type && !isUnreadableVacuum(event)).at(-1),
      );
      // Fed together in order, so a later mode stamp does not re-date the other events.
      const lasts = [...lastModes, ...lastOthers].filter((e): e is RunEvent => e !== undefined);
      for (const event of sortEvents(lasts)) this.feed(event);
      this.refreshView();
    }
  }

  /** A finished run found in the history is shown only with its plan (AC-155); not after an own start. */
  private hidesReplayedResult(): boolean {
    const { phase, rows } = this.runView;
    const finished = phase === "completed" || phase === "aborted" || phase === "ended";
    return finished && rows.length === 0 && this.ownLaunch === null;
  }

  /**
   * No readable history: the run start is synthesized from the live state, the plan is not assigned
   * (AC-80).
   */
  private fallBack(): void {
    const { latest } = this;
    this.historyState = "unavailable";
    this.spendLaunch([]);
    this.buffer = [];
    this.resetMachine();
    if (latest) {
      const { hass, sources } = latest;
      this.seen = {};
      this.seenFan = null;
      // The run start comes first: the present values are reports made during the run (AC-149). Only
      // mode values older than the run start go before it (they are the modes of the run, AC-291).
      const all = sortEvents(this.changes(hass, sources).flatMap((e) => this.withRunStart(e)));
      // Without history the mode values count only while cleaning: then last_changed is the run
      // start; otherwise they are not determinable (AC-291, AC-292, ADR 0009 consequence 4).
      const cleaning = hass.states[sources.vacuum]?.state === "cleaning";
      const events = cleaning ? all : all.filter((e) => e.type !== "mode");
      const vacuum = events.filter((e) => e.type === "vacuum");
      const startAt = Math.min(...vacuum.map((e) => e.at));
      const older = (e: RunEvent): boolean => e.type === "mode" && e.at <= startAt;
      for (const event of events.filter(older)) this.feed(event);
      for (const event of vacuum) this.feed(event);
      for (const event of events.filter((e) => e.type !== "vacuum" && !older(e))) this.feed(event);
      if (this.ownLaunch) this.feed(this.ownLaunch);
      this.refreshView();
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
    this.lastAt = at;
    this.machine = reduce(this.machine, { ...event, at });
  }

  private refreshView(): void {
    this.runView = selectRunView(this.machine);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  /** Sets the one timer on the next reducer deadline (server time to browser time), or none. */
  private schedule(): void {
    const deadline = nextDeadline(this.machine);
    const firesAt = deadline === null ? null : deadline + this.toleranceOf(deadline) + this.skew;
    // The same deadline keeps its timer: restarting it at the moment it is due would postpone it.
    if (this.timer !== null && firesAt === this.timerFiresAt && this.connected) return;
    this.clearTimer();
    if (!this.connected || deadline === null || firesAt === null) return;
    this.timerFiresAt = firesAt;
    const delay = Math.max(0, (firesAt - nowSeconds()) * 1000);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.feed({ type: "clock", at: deadline });
      this.refreshView();
      this.commit();
    }, delay);
  }

  /** Asks the host for an update when the view, the history state or the stale flag changed. */
  private commit(): void {
    this.schedule();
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
