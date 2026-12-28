// Pure crop logic for the map image (ADR 0007). No DOM, no Lit, no Home Assistant.

export const CROP_MARGIN = 0.02;
export const MIN_RATIO = 0.5;
export const MAX_RATIO = 2;
export const RATIO_THRESHOLD = 0.1;
export const MAX_SAMPLE_PIXELS = 4_000_000;
/** A line is a spur if its fill is below 1/SPUR_THRESHOLD (10 %) of the maximum line fill. */
export const SPUR_THRESHOLD = 10;
/** At most SPUR_CAP percent of the extent is trimmed per side. */
export const SPUR_CAP = 20;
/** The core is accepted if it covers at least 1/MIN_CORE_AREA (20 %) of the content area. */
export const MIN_CORE_AREA = 5;

export interface AlphaSample {
  /** RGBA pixel data, row-major, length = width * height * 4. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Original pixels per sample pixel (1 = full resolution). */
  scale: number;
}

/** Content box in sample pixels, right and bottom exclusive. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Crop as fractions (0..1) of the image, plus unclamped ratio r = width / height in pixels. */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

export interface FrameState {
  /** Clamped ratio of the shown crop (0.5..2), used by the clamped, reference and fill modes. */
  ratio: number | null;
  /** Unclamped ratio of the shown crop, used by the follow mode (ADR 0008 Z-5). */
  raw: number | null;
  imageKey: string | null;
}

export type FrameEvent =
  { type: "measured"; imageKey: string; crop: Crop | null } | { type: "reset" };

export const INITIAL_FRAME: FrameState = { ratio: null, raw: null, imageKey: null };

/** Integer downscale factor that keeps the sample within MAX_SAMPLE_PIXELS (min 1). */
export function sampleFactor(width: number, height: number): number {
  return Math.max(1, Math.ceil(Math.sqrt((width * height) / MAX_SAMPLE_PIXELS)));
}

/** Per-column and per-row count of pixels with alpha > 0, plus the first/last filled index. */
interface FillProfile {
  cols: Uint32Array;
  rows: Uint32Array;
  first: { x: number; y: number };
  last: { x: number; y: number };
}

function fillProfile({ data, width, height }: AlphaSample): FillProfile | null {
  const cols = new Uint32Array(width);
  const rows = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      cols[x] = (cols[x] ?? 0) + 1;
      rows[y] = (rows[y] ?? 0) + 1;
    }
  }
  const firstX = cols.findIndex((n) => n > 0);
  const firstY = rows.findIndex((n) => n > 0);
  if (firstX < 0 || firstY < 0) return null;
  return {
    cols,
    rows,
    first: { x: firstX, y: firstY },
    last: { x: lastFilled(cols), y: lastFilled(rows) },
  };
}

function lastFilled(fill: Uint32Array): number {
  let i = fill.length - 1;
  while (i >= 0 && fill[i] === 0) i--;
  return i;
}

/** A downscaled sample may have averaged a faint edge pixel away: widen by one cell per side. */
const edgePad = (scale: number): number => (scale > 1 ? 1 : 0);

/** Box of all filled pixels in `profile`, widened for downscaled samples and clamped to the sample. */
function contentBox(sample: AlphaSample, profile: FillProfile): Bounds {
  const pad = edgePad(sample.scale);
  return {
    left: Math.max(0, profile.first.x - pad),
    top: Math.max(0, profile.first.y - pad),
    right: Math.min(sample.width, profile.last.x + 1 + pad),
    bottom: Math.min(sample.height, profile.last.y + 1 + pad),
  };
}

/** Bounding box of all pixels with alpha > 0, or null if there are none. */
export function contentBounds(sample: AlphaSample): Bounds | null {
  const profile = fillProfile(sample);
  return profile ? contentBox(sample, profile) : null;
}

/**
 * Trims thin lines (fill < 10 % of the maximum) from both ends of `first..last` (inclusive).
 * At most 20 % of the extent is removed per side. Returns the start and the exclusive end,
 * not yet clamped to the image.
 */
function trimThinLines(
  fill: Uint32Array,
  first: number,
  last: number,
  pad: number,
): [start: number, end: number] {
  const max = fill.reduce((a, b) => Math.max(a, b), 0);
  // fill < max / SPUR_THRESHOLD, compared in integers to avoid float rounding at the threshold.
  const isThin = (i: number): boolean => SPUR_THRESHOLD * (fill[i] ?? 0) < max;
  const cap = Math.floor(((last - first + 1) * SPUR_CAP) / 100);

  let fromStart = 0;
  while (first + fromStart <= last && isThin(first + fromStart)) fromStart++;
  let fromEnd = 0;
  while (last - fromEnd >= first && isThin(last - fromEnd)) fromEnd++;

  // No removal: keep the widening. Capped: the widened edge moves in by the cap (one cell back
  // if scale > 1). Stopped by a dense line: no widening.
  const start =
    fromStart === 0 ? first - pad : fromStart > cap ? first - pad + cap : first + fromStart;
  const end =
    fromEnd === 0 ? last + 1 + pad : fromEnd > cap ? last + 1 + pad - cap : last + 1 - fromEnd;
  return [start, end];
}

/** Core area without thin spurs at the edges, or the content box as fallback (ADR 0007, v0.2.3). */
export function coreBounds(sample: AlphaSample): Bounds | null {
  const profile = fillProfile(sample);
  if (!profile) return null;

  const { width, height, scale } = sample;
  const pad = edgePad(scale);
  const [left, right] = trimThinLines(profile.cols, profile.first.x, profile.last.x, pad);
  const [top, bottom] = trimThinLines(profile.rows, profile.first.y, profile.last.y, pad);
  const core: Bounds = {
    left: Math.max(0, left),
    top: Math.max(0, top),
    right: Math.min(width, right),
    bottom: Math.min(height, bottom),
  };
  return acceptCore(contentBox(sample, profile), core);
}

/** Returns `core` if plausible (finite, at least 20 % of the content area), else `content` (AC-106). */
export function acceptCore(content: Bounds, core: Bounds): Bounds {
  const finite = [core.left, core.top, core.right, core.bottom].every(Number.isFinite);
  if (!finite || core.right <= core.left || core.bottom <= core.top) return content;

  const coreArea = (core.right - core.left) * (core.bottom - core.top);
  const contentArea = (content.right - content.left) * (content.bottom - content.top);
  return coreArea * MIN_CORE_AREA >= contentArea ? core : content;
}

/** Crop around the bounds with a 2 % margin, clamped to the image (width x height of the bounds' grid). */
export function cropFromBounds(bounds: Bounds, width: number, height: number): Crop {
  const marginX = width * CROP_MARGIN;
  const marginY = height * CROP_MARGIN;
  const left = Math.max(0, bounds.left - marginX);
  const top = Math.max(0, bounds.top - marginY);
  const right = Math.min(width, bounds.right + marginX);
  const bottom = Math.min(height, bounds.bottom + marginY);
  return {
    x: left / width,
    y: top / height,
    w: (right - left) / width,
    h: (bottom - top) / height,
    r: (right - left) / (bottom - top),
  };
}

export function clampRatio(r: number): number {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, r));
}

export function nextFrame(state: FrameState, event: FrameEvent): FrameState {
  if (event.type === "reset") return INITIAL_FRAME;

  const { imageKey, crop } = event;
  const sameImage = state.imageKey === imageKey;
  const ratio = sameImage ? state.ratio : null;
  const raw = sameImage ? state.raw : null;

  if (!crop) return { ratio, raw, imageKey };

  return {
    ratio: keepWithinThreshold(ratio, clampRatio(crop.r)),
    raw: keepWithinThreshold(raw, crop.r),
    imageKey,
  };
}

/** Keeps `current` while `next` stays within 10 % of it (relative to the kept value), else `next`. */
function keepWithinThreshold(current: number | null, next: number): number {
  if (current === null) return next;
  const within = next >= current * (1 - RATIO_THRESHOLD) && next <= current * (1 + RATIO_THRESHOLD);
  return within ? current : next;
}

export function cropStyle(crop: Crop): Record<string, string> {
  return {
    "--rc-crop-x": String(crop.x),
    "--rc-crop-y": String(crop.y),
    "--rc-crop-w": String(crop.w),
    "--rc-crop-h": String(crop.h),
    "--rc-crop-r": String(crop.r),
  };
}
