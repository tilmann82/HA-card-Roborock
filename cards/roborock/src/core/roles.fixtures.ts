import type { RoleDevice, RoleEntity } from "./roles";

/*
 * Neutral registry fixtures for the reference device "Robert" and an optional second robot "Zeta".
 * translation_keys named in ADR 0006 (verified against the Core integration):
 *   status, vacuum_error, clean_percent, current_room, dock_error, cleaning_time, total_cleaning_*,
 *   selected_map, cleaning_mode, mop_mode, mop_intensity; battery has no key, only device_class.
 * ASSUMED (not verified): dnd = switch "do_not_disturb", consumables = "main_brush_time_left",
 *   dock sensors "mop_drying_status", "dirty_water_box", "clean_water_box", "mop_drying_remaining_time".
 */

const entity = (
  entity_id: string,
  device_id: string | null,
  translation_key: string | null,
  extra: Partial<RoleEntity> = {},
): RoleEntity => ({
  entity_id,
  domain: entity_id.split(".")[0] ?? "",
  device_id,
  platform: "roborock",
  translation_key,
  device_class: null,
  ...extra,
});

const device = (
  id: string,
  name: string,
  identifier: string,
  config_entries: string[] = ["entry_1"],
): RoleDevice => ({
  id,
  name,
  identifiers: [["roborock", identifier]],
  via_device_id: null,
  config_entries,
});

export function robertEntities(): RoleEntity[] {
  const v = "dev_robert";
  const d = "dev_robert_dock";
  return [
    entity("vacuum.robert", v, null),
    entity("select.robert_cleaning_mode", v, "cleaning_mode"),
    entity("select.robert_mop_mode", v, "mop_mode"),
    entity("select.robert_mop_intensity", v, "mop_intensity"),
    entity("select.robert_selected_map", v, "selected_map"),
    entity("image.robert_map_0", v, null),
    entity("sensor.robert_status", v, "status"),
    entity("sensor.robert_battery", v, null, { device_class: "battery" }),
    entity("sensor.robert_cleaning_progress", v, "clean_percent"),
    entity("sensor.robert_current_room", v, "current_room"),
    entity("sensor.robert_vacuum_error", v, "vacuum_error"),
    entity("sensor.robert_cleaning_time", v, "cleaning_time"),
    entity("sensor.robert_total_cleaning_time", v, "total_cleaning_time"),
    entity("sensor.robert_main_brush_time_left", v, "main_brush_time_left"),
    entity("switch.robert_do_not_disturb", v, "do_not_disturb"),
    entity("sensor.robert_dock_error", d, "dock_error"),
    entity("sensor.robert_dock_mop_drying", d, "mop_drying_status"),
    entity("sensor.robert_dock_dirty_water", d, "dirty_water_box"),
    entity("sensor.robert_dock_clean_water", d, "clean_water_box"),
    entity("sensor.robert_dock_mop_drying_time_left", d, "mop_drying_remaining_time"),
  ];
}

export function robertDevices(): RoleDevice[] {
  return [
    device("dev_robert", "Robert", "duid_robert"),
    device("dev_robert_dock", "Robert Dock", "duid_robert_dock"),
  ];
}

/** Second robot with the same translation_keys, to prove that devices never mix. */
export function zetaEntities(): RoleEntity[] {
  const v = "dev_zeta";
  const d = "dev_zeta_dock";
  return [
    entity("vacuum.zeta", v, null),
    entity("select.zeta_cleaning_mode", v, "cleaning_mode"),
    entity("select.zeta_selected_map", v, "selected_map"),
    entity("image.zeta_map_0", v, null),
    entity("sensor.zeta_status", v, "status"),
    entity("sensor.zeta_battery", v, null, { device_class: "battery" }),
    entity("sensor.zeta_cleaning_progress", v, "clean_percent"),
    entity("sensor.zeta_vacuum_error", v, "vacuum_error"),
    entity("sensor.zeta_dock_error", d, "dock_error"),
  ];
}

export function zetaDevices(): RoleDevice[] {
  return [
    device("dev_zeta", "Zeta", "duid_zeta"),
    device("dev_zeta_dock", "Zeta Dock", "duid_zeta_dock"),
  ];
}

/** Looks up a fixture entity by id; throws so a typo in a test fails loudly instead of yielding undefined. */
export function findEntity(list: readonly RoleEntity[], entity_id: string): RoleEntity {
  const found = list.find((e) => e.entity_id === entity_id);
  if (!found) throw new Error(`fixture entity not found: ${entity_id}`);
  return found;
}

/** Copy of a Robert entity (looked up by id) with changed fields. */
export function variantOf(
  source_id: string,
  changes: Partial<RoleEntity> & { entity_id: string },
): RoleEntity {
  return { ...findEntity(robertEntities(), source_id), ...changes };
}

/** Registry devices as a non-admin sees them: no identifiers (U-1). All share one config entry. */
export function hiddenIdentifiers(devices: readonly RoleDevice[]): RoleDevice[] {
  return devices.map((d) => ({ ...d, identifiers: null }));
}

/** Dock device without identifiers plus its dock_error sensor, for name-fallback scenarios. */
export function hiddenDock(
  id: string,
  name: string,
  config_entries: string[] = ["entry_1"],
): { device: RoleDevice; entity: RoleEntity } {
  return {
    device: { id, name, identifiers: null, via_device_id: null, config_entries },
    entity: entity(`sensor.${id}_dock_error`, id, "dock_error"),
  };
}

/** Entity from another integration on Robert's device id (must never be assigned). */
export function foreignEntityOnRobert(): RoleEntity {
  return entity("sensor.robert_foreign_status", "dev_robert", "status", { platform: "other" });
}
