import { describe, expect, it } from "vitest";
import { canonicalSegments, decodeJob, encodeJob, type Job } from "./job-codec";
import { buildSegmentCleanCall } from "./room-selection";
import { createRunState, type RunEvent, type RunView, reduce, selectRunView } from "./run-reducer";

/*
 * v0.3.1, increment 14a (ADR 0006 addendum N-3, N-5): the segment list is a set.
 * canonicalSegments(ids) => ascending, without duplicates; used by codec and start call.
 */
const JOB: Job = { map_flag: 0, started_at: 1766230000, repeat: 2, segments: [16, 17] };

describe("canonicalSegments (AC-38, AC-65, AC-143)", () => {
  it("AC-143: sorts ids ascending", () => {
    expect(canonicalSegments([22, 16, 19])).toEqual([16, 19, 22]);
  });

  it("AC-143: drops duplicate ids", () => {
    expect(canonicalSegments([17, 16, 17, 16])).toEqual([16, 17]);
  });

  it("AC-143: sorts numerically, not as text", () => {
    expect(canonicalSegments([100, 9, 16])).toEqual([9, 16, 100]);
  });

  it("AC-143: keeps room 0 in front", () => {
    expect(canonicalSegments([5, 0, 3])).toEqual([0, 3, 5]);
  });

  it("AC-143: returns an empty list for no ids", () => {
    expect(canonicalSegments([])).toEqual([]);
  });

  it("AC-143: does not modify its input", () => {
    const input = [22, 16];
    canonicalSegments(input);
    expect(input).toEqual([22, 16]);
  });
});

describe("encodeJob writes a canonical set (AC-65, AC-143)", () => {
  it("AC-65: writes the ids ascending regardless of the tap order", () => {
    expect(encodeJob({ ...JOB, segments: [22, 16, 19] })).toBe("1|0|1766230000|2|16,19,22");
  });

  it("AC-65: writes the same text for different tap orders", () => {
    expect(encodeJob({ ...JOB, segments: [17, 16] })).toBe(
      encodeJob({ ...JOB, segments: [16, 17] }),
    );
  });

  it("AC-143: writes a duplicated id only once", () => {
    expect(encodeJob({ ...JOB, segments: [16, 17, 16] })).toBe("1|0|1766230000|2|16,17");
  });
});

describe("decodeJob reads any order as a set (AC-143)", () => {
  it("AC-143: accepts a stored v0.3.0 job with descending ids", () => {
    expect(decodeJob("1|0|1766230000|1|22,20")).not.toBeNull();
  });

  it("AC-143: returns the segments of a v0.3.0 job ascending", () => {
    expect(decodeJob("1|0|1766230000|1|22,20")?.segments).toEqual([20, 22]);
  });

  it("AC-143: decodes both orders of the same ids to the same job", () => {
    expect(decodeJob("1|0|1766230000|1|17,16")).toEqual(decodeJob("1|0|1766230000|1|16,17"));
  });

  it("AC-143: reads a duplicated id once instead of rejecting the text", () => {
    expect(decodeJob("1|0|1766230000|1|16,17,16")?.segments).toEqual([16, 17]);
  });

  it("AC-65: round trip of an unordered selection yields the ascending set", () => {
    expect(decodeJob(encodeJob({ ...JOB, segments: [5, 0, 3] }))?.segments).toEqual([0, 3, 5]);
  });
});

describe("buildSegmentCleanCall sends a canonical set (AC-38)", () => {
  it("AC-38: sends the ids ascending", () => {
    expect(buildSegmentCleanCall("vacuum.robert", [18, 16], 2).data.params).toEqual([
      { segments: [16, 18], repeat: 2 },
    ]);
  });

  it("AC-38: sends an identical call for different tap orders", () => {
    expect(buildSegmentCleanCall("vacuum.robert", [17, 16, 18], 1)).toEqual(
      buildSegmentCleanCall("vacuum.robert", [18, 17, 16], 1),
    );
  });

  it("AC-38: sends each id exactly once", () => {
    expect(buildSegmentCleanCall("vacuum.robert", [16, 18, 16], 1).data.params[0].segments).toEqual(
      [16, 18],
    );
  });
});

/** Rooms list as the card builds it (N-5: the room list is the source of the display order). */
const T = 100_000;
const ROOMS = [
  { id: 16, name: "Dining room" },
  { id: 19, name: "Hallway" },
  { id: 22, name: "Kitchen" },
];

const planned = (segments: readonly number[]): RunView => {
  const events: RunEvent[] = [
    { type: "vacuum", at: T - 100, state: "docked" },
    {
      type: "plan",
      at: T - 4,
      job: { map_flag: 0, started_at: T - 5, repeat: 1, segments },
      map_flag: 0,
      rooms: ROOMS,
    },
    { type: "vacuum", at: T, state: "cleaning" },
    { type: "status", at: T + 1, status: "segment_cleaning" },
  ];
  return selectRunView(events.reduce((state, event) => reduce(state, event), createRunState()));
};

describe("plan rows follow the room list (AC-143, N-5)", () => {
  it("AC-143: lists planned rooms in room list order, not in helper order", () => {
    expect(planned([22, 16]).rows.map((row) => row.segment_id)).toEqual([16, 22]);
  });

  it("AC-143: shows identical rows for the same ids in a different helper order", () => {
    expect(planned([22, 16, 19]).rows).toEqual(planned([16, 19, 22]).rows);
  });

  it("AC-143: lists a duplicated helper id once", () => {
    expect(planned([19, 16, 19]).rows.map((row) => row.segment_id)).toEqual([16, 19]);
  });

  it("AC-143: still falls back without plan when a helper id is not in the room list", () => {
    expect(planned([16, 99]).has_plan).toBe(false);
  });
});
