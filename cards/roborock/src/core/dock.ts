/** Pure model of the dock section (ADR 0006 Y-3): four switch tiles, no run locks. */

export const DOCK_ROLES = [
  "dock_mop_drying",
  "dock_mop_washing",
  "dock_dust_emptying",
  "dock_child_lock",
] as const;

export type DockRole = (typeof DOCK_ROLES)[number];

export interface DockTileInput {
  role: DockRole;
  entity_id: string;
  /** Raw HA state of the switch entity. */
  state: string;
}

export interface DockTileInputSource {
  roles: Readonly<Partial<Record<DockRole, string | null>>>;
  overrides: Readonly<Partial<Record<DockRole, string>>>;
  states: Readonly<Record<string, { state: string }>>;
}

export interface DockTile {
  role: DockRole;
  label_key: DockRole;
  state: "on" | "off" | "unavailable";
  disabled: boolean;
  pending: boolean;
  error: boolean;
}

export interface DockModel {
  robot_unavailable: boolean;
  tiles: DockTile[];
}

export interface BuildDockInput {
  tiles: readonly DockTileInput[];
  vacuum_state: string | null | undefined;
  pending: ReadonlySet<DockRole>;
  failed: ReadonlySet<DockRole>;
}

/** A tile exists for each role whose entity (override first) is present in the states. */
export function dockTiles(source: DockTileInputSource): DockTileInput[] {
  const tiles: DockTileInput[] = [];
  for (const role of DOCK_ROLES) {
    const entityId = source.overrides[role] ?? source.roles[role];
    const entity = entityId ? source.states[entityId] : undefined;
    if (entityId && entity) tiles.push({ role, entity_id: entityId, state: entity.state });
  }
  return tiles;
}

const isUnreachable = (state: string | null | undefined): boolean =>
  state == null || state === "unavailable" || state === "unknown";

export function buildDock(input: BuildDockInput): DockModel | null {
  if (input.tiles.length === 0) return null;
  const robotUnavailable = isUnreachable(input.vacuum_state);
  return {
    robot_unavailable: robotUnavailable,
    tiles: input.tiles.map((tile) => {
      const state = tile.state === "on" || tile.state === "off" ? tile.state : "unavailable";
      return {
        role: tile.role,
        label_key: tile.role,
        state,
        disabled: robotUnavailable || state === "unavailable",
        pending: input.pending.has(tile.role),
        error: input.failed.has(tile.role),
      };
    }),
  };
}
