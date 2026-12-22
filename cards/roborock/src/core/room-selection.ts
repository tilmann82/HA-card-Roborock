import type { Room } from "./rooms";

/** Segment ids in the order the user chose them (AC-36, AC-37). */
export type RoomSelection = readonly number[];

export type RepeatCount = 1 | 2 | 3;

export type MoveDirection = "earlier" | "later";

export interface SegmentCleanCall {
  domain: "vacuum";
  service: "send_command";
  data: {
    entity_id: string;
    command: "app_segment_clean";
    params: [{ segments: number[]; repeat: RepeatCount }];
  };
}

export type StartBlockReason = "running" | "unreachable" | "error";

/** Why the room start is locked for a vacuum state (AC-124); null = free. */
export function startBlockReason(state: string | null | undefined): StartBlockReason | null {
  switch (state) {
    case "cleaning":
    case "paused":
    case "returning":
      return "running";
    case "error":
      return "error";
    case "unavailable":
    case "unknown":
    case null:
    case undefined:
      return "unreachable";
    default:
      return null;
  }
}

/** Adds a room at the end, or removes it when it is already selected. */
export function toggleRoom(selection: RoomSelection, id: number): number[] {
  return selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id];
}

/** Swaps a selected room with its neighbour; stays unchanged at the border or for an unselected room. */
export function moveRoom(selection: RoomSelection, id: number, direction: MoveDirection): number[] {
  const next = [...selection];
  const from = next.indexOf(id);
  const to = direction === "earlier" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to] as number, next[from] as number];
  return next;
}

/** Drops segment ids that the room list no longer contains. */
export function retainExisting(selection: RoomSelection, rooms: readonly Room[]): number[] {
  const known = new Set(rooms.map((room) => room.id));
  return selection.filter((id) => known.has(id));
}

export function buildSegmentCleanCall(
  entityId: string,
  selection: RoomSelection,
  repeat: RepeatCount,
): SegmentCleanCall {
  return {
    domain: "vacuum",
    service: "send_command",
    data: {
      entity_id: entityId,
      command: "app_segment_clean",
      params: [{ segments: [...selection], repeat }],
    },
  };
}
