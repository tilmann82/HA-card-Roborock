/** A named room of a map; `id` is the segment id the robot cleans by. */
export interface Room {
  id: number;
  name: string;
}

/** One map of `roborock.get_maps`; an empty `name` means the map has no name in the Roborock app. */
export interface RoomMap {
  flag: number;
  name: string;
  rooms: readonly Room[];
}

export interface RoomsLoad {
  status: "loading" | "error" | "loaded";
  maps?: readonly RoomMap[];
}

export interface RoomListInput {
  send_command: boolean;
  load: RoomsLoad;
  /** State of the map select, or null when it is not known. */
  selected_map: string | null;
}

export interface RoomListModel {
  /** False without SEND_COMMAND: the area is not rendered at all (AC-35). */
  visible: boolean;
  state: "loading" | "rooms" | "empty" | "error";
  rooms: readonly Room[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Plain decimal digits without leading zeros ("0" is allowed). */
const ROOM_KEY = /^(0|[1-9]\d*)$/;

function parseRooms(raw: unknown): Room[] {
  if (!isRecord(raw)) return [];
  const rooms: Room[] = [];
  for (const [key, name] of Object.entries(raw)) {
    if (ROOM_KEY.test(key) && typeof name === "string" && name.trim() !== "") {
      rooms.push({ id: Number(key), name });
    }
  }
  return rooms.sort((a, b) => a.id - b.id);
}

function parseMap(raw: unknown): RoomMap | null {
  if (!isRecord(raw)) return null;
  const { flag } = raw;
  if (typeof flag !== "number" || !Number.isInteger(flag)) return null;
  return {
    flag,
    name: typeof raw.name === "string" ? raw.name : "",
    rooms: parseRooms(raw.rooms),
  };
}

/**
 * Reads the answer of `roborock.get_maps`: keyed by entity id (`{"vacuum.x": {maps}}`) or direct
 * (`{maps}`). Rooms without a name or a whole-number id are dropped; null when unreadable.
 */
export function parseMaps(response: unknown, entityId: string): RoomMap[] | null {
  if (!isRecord(response)) return null;
  const keyed = response[entityId];
  const source = isRecord(keyed) ? keyed : response;
  if (!Array.isArray(source.maps)) return null;
  return source.maps.flatMap((raw) => parseMap(raw) ?? []);
}

/** The name the map select shows for this map: its name, or "Map <flag>" when it has none. */
export const mapDisplayName = (map: RoomMap): string =>
  map.name === "" ? `Map ${map.flag}` : map.name;

/** The selected map; the only map counts as selected, several without a match yield none. */
export function selectedMap(
  maps: readonly RoomMap[],
  selected: string | null,
): RoomMap | undefined {
  const [only] = maps;
  if (only && maps.length === 1) return only;
  if (selected === null) return undefined;
  return maps.find((map) => mapDisplayName(map) === selected);
}

/** Rooms of the selected map. */
export const roomsForSelectedMap = (
  maps: readonly RoomMap[],
  selected: string | null,
): readonly Room[] => selectedMap(maps, selected)?.rooms ?? [];

export function buildRoomList({ send_command, load, selected_map }: RoomListInput): RoomListModel {
  if (!send_command) return { visible: false, state: "empty", rooms: [] };
  if (load.status !== "loaded") {
    return { visible: true, state: load.status, rooms: [] };
  }
  const rooms = roomsForSelectedMap(load.maps ?? [], selected_map);
  return { visible: true, state: rooms.length > 0 ? "rooms" : "empty", rooms };
}
