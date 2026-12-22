import { type AlphaSample, sampleFactor } from "./core/map-crop";

/**
 * Reads the pixels of an already loaded <img> through a helper canvas (ADR 0007).
 * Returns null whenever they are not readable (no size, no 2D context, tainted canvas).
 * Large images are drawn downscaled by an integer factor, reported as `scale`.
 */
export function readAlpha(img: HTMLImageElement): AlphaSample | null {
  const { naturalWidth, naturalHeight } = img;
  if (!(naturalWidth > 0 && naturalHeight > 0)) return null;

  const scale = sampleFactor(naturalWidth, naturalHeight);
  const width = Math.max(1, Math.round(naturalWidth / scale));
  const height = Math.max(1, Math.round(naturalHeight / scale));
  const canvas = document.createElement("canvas");
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(img, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return { data, width, height, scale };
  } catch {
    return null;
  } finally {
    // Leave no image content behind (AC-93).
    canvas.width = 0;
    canvas.height = 0;
  }
}
