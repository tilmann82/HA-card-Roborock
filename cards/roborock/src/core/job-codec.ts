/** Plan of a room cleaning as shared through the job helper (ADR 0006, decision 3, format 1). */
export interface Job {
  /** Flag of the map the rooms belong to. */
  map_flag: number;
  /** Start time in whole seconds since the epoch. */
  started_at: number;
  repeat: 1 | 2 | 3;
  /** Segment ids as a set, canonically ascending (ADR 0006 addendum N-3). */
  segments: readonly number[];
  /** Plan of a whole home cleaning (marker `h`, ADR 0006 addendum W-1); absent for a room plan. */
  whole_home?: boolean;
}

/** The canonical form of a room set: ascending, without duplicates; the input stays untouched. */
export function canonicalSegments(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((a, b) => a - b);
}

export type LengthCheck =
  { ok: true } | { ok: false; reason: "too_long"; length: number; limit: number };

const VERSION = "1";
/** Longest text an input_text helper can hold. */
const HELPER_MAX = 255;
/** Home Assistant's default for a helper without a `max` attribute. */
const HELPER_DEFAULT = 100;
/** Optional sixth field of a whole home plan (ADR 0006 addendum W-1). */
const WHOLE_HOME_MARKER = "h";
const NUMBER = /^(0|[1-9]\d*)$/;

const isCount = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

const isRepeat = (value: number): value is Job["repeat"] =>
  Number.isSafeInteger(value) && value >= 1 && value <= 3;

/**
 * `1|<map_flag>|<started_at>|<repeat>|<id>,<id>,...[|h]`; null for a job that format 1 cannot express
 * (unsafe or negative numbers, repeat outside 1-3, no segment).
 */
export function encodeJob(job: Job): string | null {
  const valid =
    isCount(job.map_flag) &&
    isCount(job.started_at) &&
    isRepeat(job.repeat) &&
    job.segments.length > 0 &&
    job.segments.every(isCount);
  if (!valid) return null;
  const ids = canonicalSegments(job.segments).join(",");
  const fields = [VERSION, job.map_flag, job.started_at, job.repeat, ids];
  return (job.whole_home ? [...fields, WHOLE_HOME_MARKER] : fields).join("|");
}

/** Strict parser: null for anything that is not a valid format 1 text; never throws. */
export function decodeJob(text: unknown): Job | null {
  if (typeof text !== "string") return null;
  const fields = text.split("|");
  const [version, flag, time, repeat, ids, marker] = fields;
  const wholeHome = fields.length === 6;
  if (fields.length !== 5 && !(wholeHome && marker === WHOLE_HOME_MARKER)) return null;
  if (version !== VERSION) return null;
  if (!NUMBER.test(flag ?? "") || !NUMBER.test(time ?? "") || !NUMBER.test(repeat ?? "")) {
    return null;
  }
  const segments = (ids ?? "").split(",");
  if (!segments.every((id) => NUMBER.test(id))) return null;
  const count = Number(repeat);
  const numbers = segments.map(Number);
  if (!isRepeat(count) || ![Number(flag), Number(time), ...numbers].every(isCount)) return null;
  return {
    map_flag: Number(flag),
    started_at: Number(time),
    repeat: count,
    segments: canonicalSegments(numbers),
    ...(wholeHome ? { whole_home: true } : {}),
  };
}

/** `min(max ?? 100, 255)`; a missing or unusable `max` counts as 100. */
export function jobHelperLimit(max: unknown): number {
  const usable = typeof max === "number" && Number.isFinite(max) && max > 0;
  return Math.min(usable ? max : HELPER_DEFAULT, HELPER_MAX);
}

/** Compares the text length with the limit of the helper. */
export function checkJobLength(text: string, max: unknown): LengthCheck {
  const limit = jobHelperLimit(max);
  return text.length <= limit
    ? { ok: true }
    : { ok: false, reason: "too_long", length: text.length, limit };
}
