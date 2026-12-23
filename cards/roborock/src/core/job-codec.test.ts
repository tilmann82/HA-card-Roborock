import { describe, expect, it } from "vitest";
import { checkJobLength, decodeJob, encodeJob, type Job, jobHelperLimit } from "./job-codec";

/*
 * Contract (ADR 0006 decision 3, format 1; increment 11):
 * - encodeJob(job) => "1|<map_flag>|<started_at>|<repeat>|<id>,<id>,..." (ids in chosen order).
 * - decodeJob(text) => Job, or null for anything invalid (never throws).
 * - jobHelperLimit(max) => min(max ?? 100, 255); a missing or unusable max counts as 100 (AC-118).
 * - checkJobLength(text, max) => { ok: true } or { ok: false, reason: "too_long", length, limit }.
 */

const JOB: Job = { map_flag: 0, started_at: 1766230000, repeat: 2, segments: [16, 17, 18, 19] };

describe("encodeJob (format 1)", () => {
  it("AC-65: encodes the example of the ADR", () => {
    expect(encodeJob(JOB)).toBe("1|0|1766230000|2|16,17,18,19");
  });

  it("AC-65: writes the rooms in ascending order", () => {
    expect(encodeJob({ ...JOB, segments: [22, 16, 19] })).toBe("1|0|1766230000|2|16,19,22");
  });

  it("AC-65: encodes a single room without separator", () => {
    expect(encodeJob({ ...JOB, repeat: 1, segments: [22] })).toBe("1|0|1766230000|1|22");
  });

  it("AC-65: encodes the map flag", () => {
    expect(encodeJob({ ...JOB, map_flag: 1764000000 })).toBe(
      "1|1764000000|1766230000|2|16,17,18,19",
    );
  });
});

describe("decodeJob", () => {
  it("AC-65: reads back what encodeJob wrote (round trip)", () => {
    expect(decodeJob(encodeJob(JOB))).toEqual(JOB);
  });

  it.each([1, 2, 3] as const)("AC-65: round trip keeps repeat %i", (repeat) => {
    expect(decodeJob(encodeJob({ ...JOB, repeat }))?.repeat).toBe(repeat);
  });

  it("AC-65: round trip keeps the room 0 and yields ascending order", () => {
    const job: Job = { ...JOB, segments: [5, 0, 3] };
    expect(decodeJob(encodeJob(job))?.segments).toEqual([0, 3, 5]);
  });

  it.each([
    ["empty text", ""],
    ["unknown version", "2|0|1766230000|2|16,17"],
    ["version 0", "0|0|1766230000|2|16,17"],
    ["missing field", "1|0|1766230000|16,17"],
    ["extra field", "1|0|1766230000|2|16,17|x"],
    ["empty room list", "1|0|1766230000|2|"],
    ["repeat 0", "1|0|1766230000|0|16"],
    ["repeat 4", "1|0|1766230000|4|16"],
    ["non-numeric id", "1|0|1766230000|2|16,abc"],
    ["empty id between commas", "1|0|1766230000|2|16,,17"],
    ["trailing comma", "1|0|1766230000|2|16,"],
    ["negative id", "1|0|1766230000|2|-16"],
    ["fractional id", "1|0|1766230000|2|16.5"],
    ["non-numeric time", "1|0|soon|2|16"],
    ["fractional time", "1|0|1766230000.5|2|16"],
    ["negative map flag", "1|-1|1766230000|2|16"],
    ["surrounding spaces", " 1|0|1766230000|2|16 "],
    ["plain words", "hello world"],
    ["JSON", '{"v":1}'],
  ])("AC-79: returns null for %s", (_name, text) => {
    expect(decodeJob(text)).toBeNull();
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a number", 1],
    ["an object", {}],
  ])("AC-79: returns null for %s without throwing", (_name, value) => {
    expect(decodeJob(value)).toBeNull();
  });
});

describe("jobHelperLimit (AC-118)", () => {
  it("AC-118: uses 100 when the helper has no max attribute", () => {
    expect(jobHelperLimit(undefined)).toBe(100);
  });

  it("AC-118: uses the max attribute of the helper", () => {
    expect(jobHelperLimit(50)).toBe(50);
  });

  it("AC-118: allows the HA maximum of 255", () => {
    expect(jobHelperLimit(255)).toBe(255);
  });

  it("AC-118: never allows more than 255", () => {
    expect(jobHelperLimit(1000)).toBe(255);
  });

  it.each([
    ["text", "abc"],
    ["null", null],
    ["NaN", Number.NaN],
    ["zero", 0],
    ["negative", -5],
  ])("AC-118: falls back to 100 for an unusable max (%s)", (_name, max) => {
    expect(jobHelperLimit(max)).toBe(100);
  });
});

describe("checkJobLength (AC-64, AC-118)", () => {
  it("AC-118: accepts a text exactly as long as the limit", () => {
    expect(checkJobLength("x".repeat(100), undefined)).toEqual({ ok: true });
  });

  it("AC-64: rejects a text one character over the default limit", () => {
    expect(checkJobLength("x".repeat(101), undefined)).toEqual({
      ok: false,
      reason: "too_long",
      length: 101,
      limit: 100,
    });
  });

  it("AC-118: rejects a text of 256 characters even for a larger max", () => {
    expect(checkJobLength("x".repeat(256), 1000)).toEqual({
      ok: false,
      reason: "too_long",
      length: 256,
      limit: 255,
    });
  });

  it("AC-118: accepts a text of 255 characters for max 255", () => {
    expect(checkJobLength("x".repeat(255), 255)).toEqual({ ok: true });
  });

  it("AC-64: a job of 20 rooms fits the default limit of 100 (ADR 3A)", () => {
    const text = encodeJob({ ...JOB, segments: Array.from({ length: 20 }, (_, i) => 16 + i) });
    expect(text).not.toBeNull();
    expect(checkJobLength(text ?? "", undefined)).toEqual({ ok: true });
  });
});
