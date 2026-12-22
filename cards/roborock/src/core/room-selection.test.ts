import { describe, expect, it } from "vitest";
import {
  buildSegmentCleanCall,
  moveRoom,
  retainExisting,
  startBlockReason,
  toggleRoom,
} from "./room-selection";

/*
 * startBlockReason contract (AC-124): vacuum state -> why "Räume reinigen" is locked, or null.
 * cleaning, paused, returning -> "running"; unavailable, unknown, null/undefined (entity missing)
 * -> "unreachable"; error -> "error"; docked, idle -> null.
 */
describe("startBlockReason (AC-124)", () => {
  it.each(["cleaning", "paused", "returning"])("AC-124: reports running for %s", (state) => {
    expect(startBlockReason(state)).toBe("running");
  });

  it.each(["unavailable", "unknown"])("AC-124: reports unreachable for %s", (state) => {
    expect(startBlockReason(state)).toBe("unreachable");
  });

  it.each([null, undefined])("AC-124: reports unreachable when the state is %s", (state) => {
    expect(startBlockReason(state)).toBe("unreachable");
  });

  it("AC-124: reports error for error", () => {
    expect(startBlockReason("error")).toBe("error");
  });

  it.each(["docked", "idle"])("AC-124: does not block in %s", (state) => {
    expect(startBlockReason(state)).toBeNull();
  });
});

describe("toggleRoom (AC-36)", () => {
  it("AC-36: appends a room that is not selected to the end of the selection", () => {
    expect(toggleRoom([16], 18)).toEqual([16, 18]);
  });

  it("AC-36: removes a room that is already selected and keeps the order of the others", () => {
    expect(toggleRoom([16, 17, 18], 17)).toEqual([16, 18]);
  });

  it("AC-36: selects the first room into an empty selection", () => {
    expect(toggleRoom([], 22)).toEqual([22]);
  });

  it("AC-36: does not change the selection it was given", () => {
    const selection = [16, 17];
    toggleRoom(selection, 18);
    expect(selection).toEqual([16, 17]);
  });

  it("AC-36: treats segment id 0 as a regular room", () => {
    expect(toggleRoom([], 0)).toEqual([0]);
  });
});

describe("moveRoom (AC-37)", () => {
  it("AC-37: moves a room one position earlier", () => {
    expect(moveRoom([16, 17, 18], 18, "earlier")).toEqual([16, 18, 17]);
  });

  it("AC-37: moves a room one position later", () => {
    expect(moveRoom([16, 17, 18], 16, "later")).toEqual([17, 16, 18]);
  });

  it("AC-37: leaves the first room in place when it is moved earlier", () => {
    expect(moveRoom([16, 17, 18], 16, "earlier")).toEqual([16, 17, 18]);
  });

  it("AC-37: leaves the last room in place when it is moved later", () => {
    expect(moveRoom([16, 17, 18], 18, "later")).toEqual([16, 17, 18]);
  });

  it("AC-37: ignores a room that is not selected", () => {
    expect(moveRoom([16, 17], 22, "earlier")).toEqual([16, 17]);
  });

  it("AC-37: does not change the selection it was given", () => {
    const selection = [16, 17, 18];
    moveRoom(selection, 18, "earlier");
    expect(selection).toEqual([16, 17, 18]);
  });
});

describe("retainExisting (AC-40)", () => {
  const rooms = [
    { id: 16, name: "Esszimmer" },
    { id: 17, name: "Küche" },
  ];

  it("AC-40: drops segment ids that the room list no longer contains", () => {
    expect(retainExisting([22, 16], rooms)).toEqual([16]);
  });

  it("AC-40: keeps the order of the remaining rooms", () => {
    expect(retainExisting([17, 16], rooms)).toEqual([17, 16]);
  });

  it("AC-40: yields an empty selection for an empty room list", () => {
    expect(retainExisting([16, 17], [])).toEqual([]);
  });
});

describe("buildSegmentCleanCall (AC-38)", () => {
  it("AC-38: addresses vacuum.send_command with app_segment_clean for the vacuum entity", () => {
    const call = buildSegmentCleanCall("vacuum.robert", [18, 16], 2);
    expect([call.domain, call.service, call.data.entity_id, call.data.command]).toEqual([
      "vacuum",
      "send_command",
      "vacuum.robert",
      "app_segment_clean",
    ]);
  });

  it("AC-38: sends the segment ids as numbers in the chosen order with the repeat count", () => {
    expect(buildSegmentCleanCall("vacuum.robert", [18, 16], 2).data.params).toEqual([
      { segments: [18, 16], repeat: 2 },
    ]);
  });

  it("AC-38: wraps the single parameter object in a list", () => {
    expect(buildSegmentCleanCall("vacuum.robert", [16], 1).data.params).toHaveLength(1);
  });
});
