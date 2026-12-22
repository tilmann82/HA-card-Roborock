import { parseMaps, type RoomMap } from "../core/rooms";
import type { Hass } from "../types";

/**
 * Asks `roborock.get_maps` for the maps and rooms of the vacuum. Rejects when the call fails or the
 * answer cannot be read, so the caller can show the error state.
 */
export async function loadMaps(hass: Hass, vacuumId: string): Promise<RoomMap[]> {
  if (!hass.callService) throw new Error("hass.callService is not available");
  const result = await hass.callService(
    "roborock",
    "get_maps",
    {},
    { entity_id: vacuumId },
    false,
    true,
  );
  const response =
    typeof result === "object" && result !== null && "response" in result
      ? result.response
      : undefined;
  const maps = parseMaps(response, vacuumId);
  if (maps === null) throw new Error("roborock.get_maps returned no readable maps");
  return maps;
}
