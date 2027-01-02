import { ROLES, type Role } from "../types";

/** Neutral entity record; the core knows nothing about hass types. */
export interface RoleEntity {
  entity_id: string;
  domain: string;
  device_id: string | null;
  platform: string | null;
  translation_key: string | null;
  device_class: string | null;
}

/** Neutral device record. `identifiers` is null when the registry hides them (non-admin, U-1). */
export interface RoleDevice {
  id: string;
  name: string | null;
  identifiers: ReadonlyArray<readonly [string, string]> | null;
  via_device_id: string | null;
  config_entries: readonly string[];
}

export interface RoleResolutionInput {
  /** Anchor: entity_id of the vacuum (config `entity`). */
  anchor: string;
  entities: readonly RoleEntity[];
  devices: readonly RoleDevice[];
  /** Config `entities`: explicit override per role. */
  overrides: Partial<Record<Role, string>>;
  /**
   * entity_ids that have a state. When given, an override of a role in `OVERRIDE_WITHOUT_REGISTRY` needs
   * a state instead of a registry entry; when omitted, such an override is always taken over.
   */
  state_ids?: ReadonlySet<string>;
}

/** Roles whose override counts without a registry entry (AC-198, AC-305); config.ts checked the domain. */
export const OVERRIDE_WITHOUT_REGISTRY: readonly Role[] = ["mop_intensity", "mop_mode"];

export interface RoleResolution {
  /** True when the anchor entity exists in `entities` (independent of overrides). */
  anchor_found: boolean;
  /** entity_id per role, or null when the role is not available. */
  roles: Record<Role, string | null>;
  /** All image entities of the vacuum device (map candidates), sorted by entity_id (rule 6). */
  map_images: string[];
  /** Device id of the dock, or null when there is none. */
  dock_device_id: string | null;
  /** Roles whose override points to an entity that does not exist (AC-18: area is dropped with a hint). */
  invalid_overrides: Role[];
}

const PLATFORM = "roborock";

interface RoleRule {
  domain: string;
  translation_key?: string;
  device_class?: string;
  /** Dock roles are searched on the dock device, all others on the vacuum device. */
  on_dock?: boolean;
  /** Dock roles with this flag fall back to the vacuum device when the dock device has no match. */
  fallback_vacuum?: boolean;
}

const RULES: Record<Role, RoleRule> = {
  status: { domain: "sensor", translation_key: "status" },
  battery: { domain: "sensor", device_class: "battery" },
  error: { domain: "sensor", translation_key: "vacuum_error" },
  progress: { domain: "sensor", translation_key: "clean_percent" },
  current_room: { domain: "sensor", translation_key: "current_room" },
  selected_map: { domain: "select", translation_key: "selected_map" },
  // Several images: the choice depends on the select state (core/map-image.ts), the role stays open.
  map_image: { domain: "image" },
  cleaning_mode: { domain: "select", translation_key: "cleaning_mode" },
  mop_mode: { domain: "select", translation_key: "mop_mode" },
  mop_intensity: { domain: "select", translation_key: "mop_intensity" },
  dock_error: { domain: "sensor", translation_key: "dock_error", on_dock: true },
  // Assumed translation_key, not verified against the integration.
  dnd: { domain: "switch", translation_key: "do_not_disturb" },
  last_clean_end: { domain: "sensor", translation_key: "last_clean_end" },
  dock_mop_drying: {
    domain: "switch",
    translation_key: "mop_drying",
    on_dock: true,
    fallback_vacuum: true,
  },
  dock_mop_washing: {
    domain: "switch",
    translation_key: "mop_washing",
    on_dock: true,
    fallback_vacuum: true,
  },
  dock_dust_emptying: {
    domain: "switch",
    translation_key: "dust_emptying",
    on_dock: true,
    fallback_vacuum: true,
  },
  dock_child_lock: {
    domain: "switch",
    translation_key: "child_lock",
    on_dock: true,
    fallback_vacuum: true,
  },
};

const DOCK_SUFFIX = "_dock";

function roborockIdentifier(device: RoleDevice | undefined): string | null {
  return device?.identifiers?.find(([domain]) => domain === PLATFORM)?.[1] ?? null;
}

/** Dock via identifier `<duid>_dock`; without identifiers (U-1) via name and shared config entry. */
function findDock(
  vacuum: RoleDevice | undefined,
  devices: readonly RoleDevice[],
): RoleDevice | null {
  if (!vacuum) return null;
  const duid = roborockIdentifier(vacuum);
  if (duid !== null) {
    const dockId = `${duid}${DOCK_SUFFIX}`;
    return devices.find((d) => roborockIdentifier(d) === dockId) ?? null;
  }
  if (vacuum.name === null) return null;
  const dockName = `${vacuum.name} Dock`;
  const candidates = devices.filter(
    (d) => d.name === dockName && d.config_entries.some((e) => vacuum.config_entries.includes(e)),
  );
  // Ambiguous or missing: do not guess.
  return candidates.length === 1 ? (candidates[0] ?? null) : null;
}

function matches(entity: RoleEntity, rule: RoleRule): boolean {
  return (
    entity.platform === PLATFORM &&
    entity.domain === rule.domain &&
    (rule.translation_key === undefined || entity.translation_key === rule.translation_key) &&
    (rule.device_class === undefined || entity.device_class === rule.device_class)
  );
}

const sortedIds = (candidates: readonly RoleEntity[]): string[] =>
  candidates.map((e) => e.entity_id).sort();

export function resolveRoles(input: RoleResolutionInput): RoleResolution {
  const { anchor, entities, devices, overrides, state_ids } = input;
  const anchorEntity = entities.find((e) => e.entity_id === anchor);
  const vacuumDeviceId = anchorEntity?.device_id ?? null;
  const vacuum = devices.find((d) => d.id === vacuumDeviceId);
  const dock = findDock(vacuum, devices);
  const known = new Set(entities.map((e) => e.entity_id));
  const onDevice = (deviceId: string | null, rule: RoleRule): string[] =>
    deviceId === null
      ? []
      : sortedIds(entities.filter((e) => e.device_id === deviceId && matches(e, rule)));
  const map_images = onDevice(vacuumDeviceId, RULES.map_image);

  const roles = {} as Record<Role, string | null>;
  const invalid_overrides: Role[] = [];

  for (const role of ROLES) {
    const override = overrides[role];
    if (override !== undefined) {
      const valid =
        known.has(override) ||
        (OVERRIDE_WITHOUT_REGISTRY.includes(role) && (state_ids?.has(override) ?? true));
      roles[role] = valid ? override : null;
      if (!valid) invalid_overrides.push(role);
      continue;
    }
    const rule = RULES[role];
    if (role === "map_image") {
      roles[role] = map_images.length === 1 ? (map_images[0] ?? null) : null;
      continue;
    }
    const primary = onDevice(rule.on_dock ? (dock?.id ?? null) : vacuumDeviceId, rule)[0];
    roles[role] =
      primary ?? (rule.fallback_vacuum ? onDevice(vacuumDeviceId, rule)[0] : undefined) ?? null;
  }

  return {
    anchor_found: anchorEntity !== undefined,
    roles,
    map_images,
    dock_device_id: dock?.id ?? null,
    invalid_overrides,
  };
}
