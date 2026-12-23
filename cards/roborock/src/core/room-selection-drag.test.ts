import { describe, expect, it } from "vitest";
import { dropIndex, moveRoomTo } from "./room-selection";

/*
 * moveRoomTo(selection, id, index): number[] (AC-136, ADR 0006 "Drag & Drop der Reihenfolge")
 * Moves the selected id so that it ends at `index` of the result (index after removal); the others keep
 * their relative order. The index is clamped to 0..n-1. An unselected id or an unchanged position
 * yields an equal copy (never the input array itself); the input is never mutated.
 *
 * dropIndex(midpoints, from, y): number (AC-135)
 * midpoints = vertical centres of all entries in list order, from = index of the dragged entry,
 * y = pointer position in the same coordinate space. Result = number of OTHER entries (j != from) whose
 * centre is strictly above y (centre < y), i.e. the end index after moving.
 */
describe("moveRoomTo (AC-136)", () => {
  it("AC-136: moves a room towards the end and shifts the rooms in between forward", () => {
    expect(moveRoomTo([1, 2, 3, 4], 1, 2)).toEqual([2, 3, 1, 4]);
  });

  it("AC-136: moves a room towards the front and shifts the rooms in between back", () => {
    expect(moveRoomTo([1, 2, 3, 4], 4, 1)).toEqual([1, 4, 2, 3]);
  });

  it("AC-136: moves a room to the first position", () => {
    expect(moveRoomTo([1, 2, 3], 3, 0)).toEqual([3, 1, 2]);
  });

  it("AC-136: moves a room to the last position", () => {
    expect(moveRoomTo([1, 2, 3], 1, 2)).toEqual([2, 3, 1]);
  });

  it("AC-136: keeps the other rooms in their relative order", () => {
    expect(moveRoomTo([5, 6, 7, 8, 9], 7, 4)).toEqual([5, 6, 8, 9, 7]);
  });

  it("AC-136: returns an equal selection when the target is the current position", () => {
    expect(moveRoomTo([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });

  it("AC-136: returns a copy, not the input array, when nothing changes", () => {
    const input = [1, 2, 3];
    expect(moveRoomTo(input, 2, 1)).not.toBe(input);
  });

  it("AC-136: clamps an index beyond the end to the last position", () => {
    expect(moveRoomTo([1, 2, 3], 1, 99)).toEqual([2, 3, 1]);
  });

  it("AC-136: clamps a negative index to the first position", () => {
    expect(moveRoomTo([1, 2, 3], 3, -5)).toEqual([3, 1, 2]);
  });

  it("AC-136: leaves the selection unchanged for an id that is not selected", () => {
    expect(moveRoomTo([1, 2, 3], 9, 0)).toEqual([1, 2, 3]);
  });

  it("AC-136: returns an empty list for an empty selection", () => {
    expect(moveRoomTo([], 1, 0)).toEqual([]);
  });

  it("AC-136: keeps a single-room selection", () => {
    expect(moveRoomTo([7], 7, 3)).toEqual([7]);
  });

  it("AC-136: does not mutate the input", () => {
    const input = Object.freeze([1, 2, 3]);
    expect(moveRoomTo(input, 1, 2)).toEqual([2, 3, 1]);
    expect(input).toEqual([1, 2, 3]);
  });

  it("AC-136: gives the same result as one earlier/later step for neighbours", () => {
    expect(moveRoomTo([1, 2, 3], 2, 0)).toEqual([2, 1, 3]);
  });
});

describe("dropIndex (AC-135)", () => {
  const MIDS = [10, 30, 50];

  it("AC-135: returns the first position above all entries", () => {
    expect(dropIndex(MIDS, 2, -100)).toBe(0);
  });

  it("AC-135: returns the last position below all entries", () => {
    expect(dropIndex(MIDS, 0, 1000)).toBe(2);
  });

  it("AC-135: counts the other entries whose centre is above the pointer", () => {
    expect(dropIndex(MIDS, 2, 40)).toBe(2);
  });

  it("AC-135: does not count the dragged entry itself above its own position", () => {
    // entry 1 (centre 30) is dragged; only entry 0 (centre 10) lies above y = 40
    expect(dropIndex(MIDS, 1, 40)).toBe(1);
  });

  it("AC-135: returns the own position while the pointer stays within its slot", () => {
    expect(dropIndex(MIDS, 1, 30)).toBe(1);
  });

  it("AC-135: does not count an entry whose centre lies exactly at the pointer", () => {
    expect(dropIndex(MIDS, 0, 30)).toBe(0);
  });

  it("AC-135: counts an entry once the pointer is below its centre", () => {
    expect(dropIndex(MIDS, 0, 31)).toBe(1);
  });

  it("AC-135: moves a middle entry to the end when dragged below the last centre", () => {
    expect(dropIndex(MIDS, 1, 60)).toBe(2);
  });

  it("AC-135: moves a middle entry to the front when dragged above the first centre", () => {
    expect(dropIndex(MIDS, 1, 0)).toBe(0);
  });

  it("AC-135: returns 0 for an empty list", () => {
    expect(dropIndex([], 0, 50)).toBe(0);
  });

  it("AC-135: returns 0 for a single entry wherever the pointer is", () => {
    expect(dropIndex([20], 0, 500)).toBe(0);
  });

  it("AC-135: agrees with moveRoomTo: dragging the first of three below the second centre lands in the middle", () => {
    const index = dropIndex(MIDS, 0, 35);
    expect(moveRoomTo([1, 2, 3], 1, index)).toEqual([2, 1, 3]);
  });
});
