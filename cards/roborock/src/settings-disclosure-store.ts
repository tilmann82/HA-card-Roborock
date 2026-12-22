const KEY_PREFIX = "roborock-card:settings-open:";

const keyOf = (entityId: string): string => `${KEY_PREFIX}${entityId}`;

/** The remembered open state of the settings area of a vacuum; closed when nothing usable is stored (AC-133). */
export function readSettingsOpen(entityId: string): boolean {
  try {
    return globalThis.localStorage.getItem(keyOf(entityId)) === "1";
  } catch {
    return false;
  }
}

/** Remembers the open state; a blocked or missing storage is ignored (the toggle still works for the session). */
export function writeSettingsOpen(entityId: string, open: boolean): void {
  try {
    globalThis.localStorage.setItem(keyOf(entityId), open ? "1" : "0");
  } catch {
    // No storage: the state is kept for this session only.
  }
}
