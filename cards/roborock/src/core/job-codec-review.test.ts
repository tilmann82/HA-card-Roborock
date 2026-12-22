import { describe, expect, it } from "vitest";
import { decodeJob, encodeJob, type Job } from "./job-codec";

/*
 * Review findings of increment 11. Contract:
 * - decodeJob accepts only safe integers (<= Number.MAX_SAFE_INTEGER) in map_flag, started_at and ids.
 * - encodeJob returns null (never throws) for an invalid job: non-integer or negative numbers,
 *   repeat outside 1-3, empty segment list. A valid job still gives the format 1 text.
 */

const JOB: Job = { map_flag: 0, started_at: 1766230000, repeat: 2, segments: [16, 17] };
const HUGE = "99999999999999999999";

describe("decodeJob rejects numbers that are not safe integers", () => {
  it.each([
    ["map_flag", `1|${HUGE}|1766230000|1|22`],
    ["started_at", `1|0|${HUGE}|1|22`],
    ["segment id", `1|0|1766230000|1|22,${HUGE}`],
    ["just above the safe range", "1|0|9007199254740992|1|22"],
  ])("AC-65: returns null for a too large %s", (_name, text) => {
    expect(decodeJob(text)).toBeNull();
  });

  it("AC-65: still reads the largest safe integer", () => {
    expect(decodeJob("1|9007199254740991|1766230000|1|22")?.map_flag).toBe(9007199254740991);
  });
});

describe("encodeJob returns null for an invalid job", () => {
  const invalid: [string, Job][] = [
    ["a fractional map_flag", { ...JOB, map_flag: 1.5 }],
    ["a negative map_flag", { ...JOB, map_flag: -1 }],
    ["a NaN start time", { ...JOB, started_at: Number.NaN }],
    ["a fractional start time", { ...JOB, started_at: 1766230000.5 }],
    ["repeat 0", { ...JOB, repeat: 0 as unknown as Job["repeat"] }],
    ["repeat 4", { ...JOB, repeat: 4 as unknown as Job["repeat"] }],
    ["repeat 1.5", { ...JOB, repeat: 1.5 as unknown as Job["repeat"] }],
    ["an empty segment list", { ...JOB, segments: [] }],
    ["a negative segment id", { ...JOB, segments: [16, -2] }],
    ["a fractional segment id", { ...JOB, segments: [16.5] }],
    ["an infinite segment id", { ...JOB, segments: [Number.POSITIVE_INFINITY] }],
  ];

  it.each(invalid)("AC-65: gives null for %s", (_name, job) => {
    expect(encodeJob(job)).toBeNull();
  });

  it("AC-65: still encodes a valid job", () => {
    expect(encodeJob(JOB)).toBe("1|0|1766230000|2|16,17");
  });
});
