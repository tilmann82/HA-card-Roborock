import type { __CLASS__CardConfig } from "./types";

/** Prüft die YAML-/UI-Konfiguration und liefert verständliche Fehlermeldungen. */
export function validateConfig(config: unknown): __CLASS__CardConfig {
  if (typeof config !== "object" || config === null) {
    throw new Error("Ungültige Konfiguration");
  }
  const { entity, name, type } = config as Record<string, unknown>;
  if (typeof entity !== "string" || !entity.includes(".")) {
    throw new Error("Bitte eine Entität angeben, z. B. entity: sensor.temperatur");
  }
  if (name !== undefined && typeof name !== "string") {
    throw new Error("'name' muss Text sein");
  }
  return { type: String(type ?? "custom:__NAME__-card"), entity, name };
}
