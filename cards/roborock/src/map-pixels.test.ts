import { afterEach, describe, expect, it, vi } from "vitest";
import { readAlpha } from "./map-pixels";

// happy-dom has no real canvas: document.createElement("canvas") is replaced by a fake (ADR 0007).

interface FakeContext {
  drawImage: ReturnType<typeof vi.fn>;
  getImageData: ReturnType<typeof vi.fn>;
}

interface FakeCanvas {
  width: number;
  height: number;
  getContext: ReturnType<typeof vi.fn>;
}

function installCanvas(options: { context?: "none" | "ok"; throwOnRead?: boolean } = {}) {
  const { context = "ok", throwOnRead = false } = options;
  const ctx: FakeContext = {
    drawImage: vi.fn(),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => {
      if (throwOnRead) throw new DOMException("tainted", "SecurityError");
      return { data: new Uint8ClampedArray(w * h * 4).fill(7), width: w, height: h };
    }),
  };
  const canvas: FakeCanvas = {
    width: 300,
    height: 150,
    getContext: vi.fn(() => (context === "ok" ? ctx : null)),
  };
  const create = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
    tag === "canvas" ? canvas : create(tag)) as typeof document.createElement);
  return { ctx, canvas };
}

const image = (naturalWidth: number, naturalHeight: number) =>
  ({ naturalWidth, naturalHeight }) as HTMLImageElement;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("map pixel adapter (AC-92, AC-97, AC-100)", () => {
  it("AC-92: returns the pixel data of the loaded image at full resolution (scale 1)", () => {
    installCanvas();

    const sample = readAlpha(image(40, 20));

    expect(sample).toMatchObject({ width: 40, height: 20, scale: 1 });
    expect(sample?.data.length).toBe(40 * 20 * 4);
  });

  it("AC-100: draws the already loaded <img> element instead of requesting the image again", () => {
    const { ctx } = installCanvas();
    const img = image(40, 20);

    readAlpha(img);

    expect(ctx.drawImage.mock.calls[0]?.[0]).toBe(img);
  });

  it("AC-97: returns null when the canvas has no 2D context", () => {
    installCanvas({ context: "none" });

    expect(readAlpha(image(40, 20))).toBeNull();
  });

  it("AC-97: returns null without throwing when reading pixels fails (tainted canvas)", () => {
    installCanvas({ throwOnRead: true });

    expect(readAlpha(image(40, 20))).toBeNull();
  });

  it("AC-97: returns null when the image has no natural size", () => {
    installCanvas();

    expect(readAlpha(image(0, 0))).toBeNull();
  });

  it("AC-97: does not write to the console when it falls back", () => {
    installCanvas({ throwOnRead: true });
    const spies = [
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "log").mockImplementation(() => {}),
    ];

    readAlpha(image(40, 20));

    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("AC-92: samples a huge image downscaled by an integer factor and reports it as scale", () => {
    const { canvas } = installCanvas();
    // 4000 x 2000 = 8 MP, MAX_SAMPLE_PIXELS = 4 MP -> k = ceil(sqrt(2)) = 2
    const sample = readAlpha(image(4000, 2000));

    expect(sample).toMatchObject({ width: 2000, height: 1000, scale: 2 });
    expect(canvas.getContext).toHaveBeenCalledWith("2d", { willReadFrequently: true });
  });

  it("AC-93: leaves no image content behind in the helper canvas after reading", () => {
    const { canvas } = installCanvas();

    readAlpha(image(40, 20));

    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("AC-93: also clears the helper canvas when reading fails", () => {
    const { canvas } = installCanvas({ throwOnRead: true });

    readAlpha(image(40, 20));

    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });
});
