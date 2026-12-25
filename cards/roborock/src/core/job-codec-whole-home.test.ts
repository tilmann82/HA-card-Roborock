import { describe, expect, it } from "vitest";
import { checkJobLength, decodeJob, encodeJob, type Job } from "./job-codec";

/*
 * v0.3.3, increment 14p (ADR 0006 addendum W-1; AC-143, AC-167, AC-173, AC-175, AC-79):
 * format 1 gets an optional sixth field `h` = "whole home": `1|<flag>|<t>|1|<ids>|h`.
 * Five fields stay a room plan (no `whole_home` key), six fields are valid only with exactly `h`.
 * Length: room plan 16 + 3n, whole home plan 18 + 3n (one-digit flag, 10-digit time, 2-digit ids).
 */
const ROOM_JOB: Job = { map_flag: 0, started_at: 1766230000, repeat: 1, segments: [16, 17, 18] };
const HOME_JOB: Job = { ...ROOM_JOB, whole_home: true };

/** Whole home job with `count` rooms of two-digit ids (10, 11, ...). */
const homeJob = (count: number, whole_home = true): Job => ({
  map_flag: 0,
  started_at: 1766230000,
  repeat: 1,
  segments: Array.from({ length: count }, (_, i) => 10 + i),
  whole_home,
});

describe("encodeJob with the whole home marker", () => {
  it("AC-167: appends the marker h as sixth field", () => {
    expect(encodeJob(HOME_JOB)).toBe("1|0|1766230000|1|16,17,18|h");
  });

  it("AC-173: a job without the flag stays a five field text", () => {
    expect(encodeJob(ROOM_JOB)).toBe("1|0|1766230000|1|16,17,18");
  });

  it("AC-173: whole_home false writes no marker", () => {
    expect(encodeJob({ ...ROOM_JOB, whole_home: false })).toBe("1|0|1766230000|1|16,17,18");
  });

  it("AC-143: the ids of a whole home job are ascending without duplicates", () => {
    expect(encodeJob({ ...HOME_JOB, segments: [18, 16, 17, 16] })).toBe(
      "1|0|1766230000|1|16,17,18|h",
    );
  });

  it("AC-167: the marker does not make an invalid job encodable", () => {
    expect(encodeJob({ ...HOME_JOB, segments: [] })).toBeNull();
  });
});

describe("decodeJob with the whole home marker", () => {
  it("AC-173: reads the marker as whole_home true", () => {
    expect(decodeJob("1|0|1766230000|1|16,17,18|h")).toEqual(HOME_JOB);
  });

  it("AC-173: round trip keeps the whole home flag", () => {
    expect(decodeJob(encodeJob(HOME_JOB))?.whole_home).toBe(true);
  });

  it("AC-143: a five field text stays valid and is a room plan", () => {
    expect(decodeJob("1|0|1766230000|1|16,17,18")).toEqual(ROOM_JOB);
  });

  it("AC-173: a room plan has no whole_home key", () => {
    const job = decodeJob("1|0|1766230000|1|16,17,18");

    expect(job !== null && "whole_home" in job).toBe(false);
  });

  it("AC-173: a room plan with all rooms of the map is not marked", () => {
    expect(decodeJob(encodeJob({ ...ROOM_JOB, segments: [16, 17, 18, 19, 22] }))?.whole_home).toBe(
      undefined,
    );
  });

  it("AC-143: reading with the marker is tolerant about the repeat", () => {
    expect(decodeJob("1|0|1766230000|2|16,17|h")?.whole_home).toBe(true);
  });

  it("AC-143: reading with the marker sorts the ids ascending", () => {
    expect(decodeJob("1|0|1766230000|1|18,16,17|h")?.segments).toEqual([16, 17, 18]);
  });

  it.each([
    ["uppercase marker", "1|0|1766230000|1|16,17|H"],
    ["other letter", "1|0|1766230000|1|16,17|x"],
    ["empty sixth field", "1|0|1766230000|1|16,17|"],
    ["numeric sixth field", "1|0|1766230000|1|16,17|1"],
    ["marker with blank", "1|0|1766230000|1|16,17| h"],
    ["marker twice", "1|0|1766230000|1|16,17|h|h"],
    ["seventh field", "1|0|1766230000|1|16,17|h|x"],
    ["marker without ids", "1|0|1766230000|1||h"],
    ["marker with unknown version", "2|0|1766230000|1|16,17|h"],
  ])("AC-79: %s is invalid", (_name, text) => {
    expect(decodeJob(text)).toBeNull();
  });
});

describe("length of a whole home job (AC-175)", () => {
  it("AC-175: a whole home job is 18 + 3n characters long", () => {
    expect(encodeJob(homeJob(5))?.length).toBe(18 + 3 * 5);
  });

  it("AC-175: a room plan stays 16 + 3n characters long", () => {
    expect(encodeJob(homeJob(5, false))?.length).toBe(16 + 3 * 5);
  });

  it("AC-175: 27 rooms fit a helper without max (99 characters)", () => {
    const text = encodeJob(homeJob(27)) ?? "";

    expect(checkJobLength(text, undefined)).toEqual({ ok: true });
  });

  it("AC-175: 28 rooms are too long for a helper without max", () => {
    const text = encodeJob(homeJob(28)) ?? "";

    expect(checkJobLength(text, undefined)).toEqual({
      ok: false,
      reason: "too_long",
      length: 102,
      limit: 100,
    });
  });

  it("AC-175: 79 rooms fit a helper with max 255 (255 characters)", () => {
    const text = encodeJob(homeJob(79)) ?? "";

    expect(checkJobLength(text, 255)).toEqual({ ok: true });
  });

  it("AC-175: 80 rooms are too long for a helper with max 255", () => {
    const text = encodeJob(homeJob(80)) ?? "";

    expect(checkJobLength(text, 255)).toEqual({
      ok: false,
      reason: "too_long",
      length: 258,
      limit: 255,
    });
  });
});
