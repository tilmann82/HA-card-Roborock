import type { ResolvedConfig } from "./config.mjs";
import type { HaClient } from "./ha-client";

export interface EntityCheckOptions {
  client: Pick<HaClient, "rest">;
  config: ResolvedConfig;
}

/** Keys of a Lovelace card whose value names entities (string, string array or entity rows). */
const ENTITY_KEYS = new Set(["entity", "entity_id", "entities"]);
// Case-insensitive on purpose: HA only creates lower case ids, so an id with capitals in a card is
// a typo and is reported as missing instead of being skipped like a title.
const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/i;

/** Entity id -> places in the configuration where it occurs. */
type Places = Map<string, string[]>;

function addPlace(places: Places, id: unknown, place: string): void {
  if (typeof id !== "string" || !ENTITY_ID.test(id)) return;
  places.set(id, [...(places.get(id) ?? []), place]);
}

/** Collects the entity ids of the dashboard cards at any depth; object items are walked further. */
function collectCardEntities(places: Places, node: unknown, path: string): void {
  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      collectCardEntities(places, item, `${path}[${index}]`);
    });
    return;
  }
  if (typeof node !== "object" || node === null) return;
  for (const [key, value] of Object.entries(node)) {
    const place = `${path}.${key}`;
    if (ENTITY_KEYS.has(key)) {
      if (Array.isArray(value)) {
        value.forEach((item, index) => {
          addPlace(places, item, `${place}[${index}]`);
        });
      } else {
        addPlace(places, value, place);
      }
    }
    collectCardEntities(places, value, place);
  }
}

function entitiesToCheck(config: ResolvedConfig): Places {
  const places: Places = new Map();
  const { main, driver, foreign } = config.entities;
  addPlace(places, main, "entities.main");
  addPlace(places, driver.id, "entities.driver.id");
  addPlace(places, foreign, "entities.foreign");
  collectCardEntities(places, config.dashboard.cards, "dashboard.cards");
  places.delete(config.testEntity);
  return places;
}

/**
 * Checks that the entities of the configuration and of the dashboard cards exist in the instance
 * (read only). The virtual test entity that the setup creates later is skipped.
 */
export async function checkEntities({ client, config }: EntityCheckOptions): Promise<void> {
  const missing: string[] = [];
  for (const [id, places] of entitiesToCheck(config)) {
    const response = await client.rest("GET", `/api/states/${id}`);
    if (response.status === 404) missing.push(`${id} (${places.join(", ")})`);
    else if (response.status !== 200) {
      throw new Error(`Entität ${id} lässt sich nicht prüfen (HTTP ${response.status}).`);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Folgende Entitäten fehlen in der Instanz: ${missing.join("; ")}. ` +
        "Sie müssen in der configuration.yaml der Test-Instanz angelegt sein.",
    );
  }
}
