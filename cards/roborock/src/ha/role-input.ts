import type { RoleDevice, RoleEntity, RoleResolutionInput } from "../core/roles";
import type { Hass, RoborockCardConfig } from "../types";

function deviceClassOf(hass: Hass, entityId: string): string | null {
  const value = hass.states[entityId]?.attributes.device_class;
  return typeof value === "string" ? value : null;
}

/** Thin adapter: maps hass.entities / hass.devices / hass.states to the neutral core input. */
export function toRoleResolutionInput(
  hass: Hass,
  config: Pick<RoborockCardConfig, "entity" | "entities">,
): RoleResolutionInput {
  const entities: RoleEntity[] = Object.values(hass.entities ?? {}).map((e) => ({
    entity_id: e.entity_id,
    domain: e.entity_id.split(".")[0] ?? "",
    device_id: e.device_id ?? null,
    platform: e.platform ?? null,
    translation_key: e.translation_key ?? null,
    device_class: deviceClassOf(hass, e.entity_id),
  }));

  const devices: RoleDevice[] = Object.values(hass.devices ?? {}).map((d) => ({
    id: d.id,
    name: d.name ?? null,
    identifiers: d.identifiers ?? null,
    via_device_id: d.via_device_id ?? null,
    config_entries: d.config_entries ?? [],
  }));

  return {
    anchor: config.entity,
    entities,
    devices,
    overrides: { ...config.entities },
    state_ids: new Set(Object.keys(hass.states)),
  };
}
