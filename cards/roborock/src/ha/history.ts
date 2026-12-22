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

/**
 * Asks the state history of the given entities since `startSeconds` (needs no admin rights). Rejects
 * when `hass.callWS` is missing, the call fails or the answer is not an object keyed by entity id.
 */
export async function loadHistory(
  hass: Hass,
  entityIds: readonly string[],
  startSeconds: number,
): Promise<HistoryRows> {
  if (!hass.callWS) throw new Error("hass.callWS is not available");
  const answer = await hass.callWS<unknown>({
    type: "history/history_during_period",
    start_time: new Date(startSeconds * 1000).toISOString(),
    entity_ids: entityIds,
    minimal_response: true,
    no_attributes: true,
    significant_changes_only: false,
  });
  if (!isRecord(answer)) throw new Error("history answer is not readable");
  const rows: Record<string, HistoryRow[]> = {};
  for (const id of entityIds) {
    const raw = answer[id];
    rows[id] = Array.isArray(raw) ? raw.flatMap((row) => parseRow(row) ?? []) : [];
  }
  return rows;
}
