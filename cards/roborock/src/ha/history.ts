import type { Hass } from "../types";

/** One state of an entity and the second (HA server clock) it was last changed. */
export interface HistoryRow {
  state: string;
  at: number;
}

/** Rows per entity id, oldest first as HA delivers them. */
export type HistoryRows = Readonly<Record<string, readonly HistoryRow[]>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSeconds = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Compressed row of `history/history_during_period` with `minimal_response`: `s` state, `lu`
 * last_updated, `lc` last_changed only when it differs from `lu` (seconds since the epoch). The time
 * base is `lc ?? lu`; rows in another shape are skipped.
 */
function parseRow(raw: unknown): HistoryRow | null {
  if (!isRecord(raw) || typeof raw.s !== "string") return null;
  const at = isSeconds(raw.lc) ? raw.lc : raw.lu;
  return isSeconds(at) ? { state: raw.s, at } : null;
}

/** The `fan_speed` attribute of one row and its last_updated stamp (seconds). */
export interface FanRow {
  fan: string;
  at: number;
}

/** Row with attributes: `a` attributes, `lu` last_updated (the stamp of an attribute update). */
function parseFanRow(raw: unknown): FanRow | null {
  if (!isRecord(raw) || !isRecord(raw.a) || !isSeconds(raw.lu)) return null;
  const fan = raw.a.fan_speed;
  return typeof fan === "string" ? { fan, at: raw.lu } : null;
}

async function ask(
  hass: Hass,
  entityIds: readonly string[],
  startSeconds: number,
  withAttributes: boolean,
): Promise<Record<string, unknown>> {
  if (!hass.callWS) throw new Error("hass.callWS is not available");
  const answer = await hass.callWS<unknown>({
    type: "history/history_during_period",
    start_time: new Date(startSeconds * 1000).toISOString(),
    entity_ids: entityIds,
    minimal_response: !withAttributes,
    no_attributes: !withAttributes,
    significant_changes_only: false,
  });
  if (!isRecord(answer)) throw new Error("history answer is not readable");
  return answer;
}

/**
 * Asks the state history of the given entities since `startSeconds` (needs no admin rights). Rejects
 * when `hass.callWS` is missing, the call fails or the answer is not an object keyed by entity id.
 */
export async function loadHistory(
  hass: Hass,
  entityIds: readonly string[],
  startSeconds: number,
): Promise<HistoryRows> {
  const answer = await ask(hass, entityIds, startSeconds, false);
  const rows: Record<string, HistoryRow[]> = {};
  for (const id of entityIds) {
    const raw = answer[id];
    rows[id] = Array.isArray(raw) ? raw.flatMap((row) => parseRow(row) ?? []) : [];
  }
  return rows;
}

/** Every row of one entity with its `fan_speed` attribute (ADR 0009, G-5 e); rejects like `loadHistory`. */
export async function loadFanHistory(
  hass: Hass,
  entityId: string,
  startSeconds: number,
): Promise<FanRow[]> {
  const raw = (await ask(hass, [entityId], startSeconds, true))[entityId];
  return Array.isArray(raw) ? raw.flatMap((row) => parseFanRow(row) ?? []) : [];
}
