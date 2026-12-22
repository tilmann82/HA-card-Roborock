// Pure crop logic for the map image (ADR 0007). No DOM, no Lit, no Home Assistant.

export const CROP_MARGIN = 0.02;
export const MIN_RATIO = 0.5;
export const MAX_RATIO = 2;
export const RATIO_THRESHOLD = 0.1;
export const MAX_SAMPLE_PIXELS = 4_000_000;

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
  ratio: number | null;
  imageKey: string | null;
}

export type FrameEvent =
  | { type: "measured"; imageKey: string; crop: Crop | null }
  | { type: "reset" };

export const INITIAL_FRAME: FrameState = { ratio: null, imageKey: null };

/** Integer downscale factor that keeps the sample within MAX_SAMPLE_PIXELS (min 1). */
export function sampleFactor(width: number, height: number): number {
  return Math.max(1, Math.ceil(Math.sqrt((width * height) / MAX_SAMPLE_PIXELS)));
}

/** Bounding box of all pixels with alpha > 0, or null if there are none. */
export function contentBounds(sample: AlphaSample): Bounds | null {
  const { data, width, height, scale } = sample;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;

  // A downscaled sample may have averaged a faint edge pixel away: widen by one cell per side.
  const pad = scale > 1 ? 1 : 0;
  return {
    left: Math.max(0, left - pad),
    top: Math.max(0, top - pad),
    right: Math.min(width, right + 1 + pad),
    bottom: Math.min(height, bottom + 1 + pad),
  };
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
  const current = state.imageKey === imageKey ? state.ratio : null;

  if (!crop) return { ratio: current, imageKey };

  const r = clampRatio(crop.r);
  const withinThreshold =
    current !== null &&
    r >= current * (1 - RATIO_THRESHOLD) &&
    r <= current * (1 + RATIO_THRESHOLD);
  return { ratio: withinThreshold ? current : r, imageKey };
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
