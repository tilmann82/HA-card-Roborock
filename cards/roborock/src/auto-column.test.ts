import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoColumnController, type ColumnMeasurement } from "./auto-column";

/*
 * Increment 18g (v0.4.2; ADR 0008 Z-7; AC-282, AC-283): trigger logic of the "Automatisch" column ratio.
 * Contract chosen here (src/auto-column.ts):
 *   new AutoColumnController(host, { measure: () => ColumnMeasurement | null })
 *     ColumnMeasurement = { total: number; refHeight: number }   (adapter result, px; total = both columns without gap)
 *   controller.sync({ active, target, imageKey, raw, fixed }):
 *     called by the card after each render. `target` is the ha-card element; `imageKey` is the picture identity
 *     (null without picture), `raw` the unclamped ratio of the crop (null without crop), `fixed` = fixed grid height.
 *     active=false (or target=null) disconnects the observer, cancels the pending frame and clears the result.
 *   controller.result: { mapColumn: number; refHeight: number } | null   (mapColumn = autoColumn({ raw, refHeight, total }))
 *   The controller owns ONE ResizeObserver on `target` (width and, only while `fixed`, the height of ha-card).
 *   A new measuring "occasion" exists only when the key { imageKey, raw, width, fixed ? height : - } changes.
 *   Occasion -> one requestAnimationFrame -> measure() -> result -> host.requestUpdate(); a second pass follows in the
 *   next frame (neighbour height changed by the new width), then rest: at most two measure() calls per occasion.
 *   hostDisconnected(): disconnects, cancels the frame, clears the result.
 */

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  targets: Element[] = [];
  disconnected = false;
  constructor(private readonly callback: (entries: unknown[], observer: unknown) => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
  /** `borderInline`: border-box inline size (scrollbar independent); defaults to `width`, `null` omits borderBoxSize. */
  emit(width: number, height: number, borderInline: number | null = width): void {
    const entries = this.targets.map((target) => ({
      target,
      contentRect: { width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height },
      ...(borderInline === null
        ? {}
        : { borderBoxSize: [{ inlineSize: borderInline, blockSize: height }] }),
    }));
    this.callback(entries, this);
  }
}

const frames = {
  next: 1,
  pending: new Map<number, FrameRequestCallback>(),
  cancelled: [] as number[],
  reset(): void {
    this.next = 1;
    this.pending.clear();
    this.cancelled = [];
  },
  /** Runs exactly the callbacks that are pending now (new requests wait for the next call). */
  run(): void {
    const callbacks = Array.from(this.pending.values());
    this.pending.clear();
    for (const callback of callbacks) callback(0);
  },
  /** Runs frames until none is pending (at most 10, to stop a loop). */
  drain(): number {
    let count = 0;
    while (this.pending.size > 0 && count < 10) {
      this.run();
      count++;
    }
    return count;
  },
};

const observers = () => FakeResizeObserver.instances.filter((o) => !o.disconnected);
const emit = (width: number, height = 600): void => {
  for (const observer of observers()) observer.emit(width, height);
};
const emitBox = (width: number, borderInline: number | null, height = 600): void => {
  for (const observer of observers()) observer.emit(width, height, borderInline);
};

beforeEach(() => {
  FakeResizeObserver.instances = [];
  frames.reset();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = frames.next++;
    frames.pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.cancelled.push(id);
    frames.pending.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const TARGET = document.createElement("div");
const MEASURED: ColumnMeasurement = { total: 936, refHeight: 600 };

interface Setup {
  controller: AutoColumnController;
  host: ReactiveControllerHost & { requestUpdate: ReturnType<typeof vi.fn> };
  measure: ReturnType<typeof vi.fn<() => ColumnMeasurement | null>>;
}

function setup(measured: () => ColumnMeasurement | null = () => MEASURED): Setup {
  const host = {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
  const measure = vi.fn(measured);
  const controller = new AutoColumnController(host, { measure });
  return { controller, host, measure };
}

interface Inputs {
  active: boolean;
  target: Element | null;
  imageKey: string | null;
  raw: number | null;
  fixed: boolean;
}
const INPUTS: Inputs = {
  active: true,
  target: TARGET,
  imageKey: "image.map|A",
  raw: 0.8,
  fixed: false,
};

/** Activates the controller and settles the first occasion (width reported, frames drained). */
function started(options: Partial<Inputs> = {}, measured?: () => ColumnMeasurement | null) {
  const s = setup(measured);
  s.controller.sync({ ...INPUTS, ...options });
  emit(1000);
  frames.drain();
  s.measure.mockClear();
  s.host.requestUpdate.mockClear();
  return s;
}

describe("measuring occasions (AC-283)", () => {
  it("AC-283: registers itself as a controller of the host", () => {
    const { host } = setup();

    expect(host.addController).toHaveBeenCalledTimes(1);
  });

  it("AC-283: observes only the given ha-card element", () => {
    const { controller } = setup();

    controller.sync(INPUTS);

    expect(observers().flatMap((o) => o.targets)).toEqual([TARGET]);
  });

  it("AC-283: does not measure in the observer callback, only in the next frame", () => {
    const { controller, measure } = setup();
    controller.sync(INPUTS);

    emit(1000);

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-283: measures once the width is known (first occasion)", () => {
    const { controller, measure } = setup();
    controller.sync(INPUTS);

    emit(1000);
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-282: the result is the clamped column width for the measured heights", () => {
    const { controller } = setup(); // total 936, refHeight 600
    controller.sync({ ...INPUTS, raw: 0.8 });

    emit(1000);
    frames.drain();

    expect(controller.result).toEqual({ mapColumn: 480, refHeight: 600 });
  });

  it("AC-282: without a crop the column is half of both columns (1:1)", () => {
    const { controller } = setup();
    controller.sync({ ...INPUTS, raw: null, imageKey: null });

    emit(1000);
    frames.drain();

    expect(controller.result?.mapColumn).toBe(468);
  });

  it("AC-282: asks the host to render when the result is set", () => {
    const { controller, host } = setup();
    controller.sync(INPUTS);

    emit(1000);
    frames.run();

    expect(host.requestUpdate).toHaveBeenCalled();
    expect(controller.result).not.toBeNull();
  });

  it("AC-283: a height-only change of ha-card (content grows or shrinks) is no occasion", () => {
    const { measure } = started();

    emit(1000, 900);
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-283: a height-only change of ha-card does not even request a frame", () => {
    started();

    emit(1000, 1200);

    expect(frames.pending.size).toBe(0);
  });

  it("AC-283: repeated syncs with unchanged inputs (every render) are no occasion", () => {
    const { controller, measure } = started();

    controller.sync(INPUTS);
    controller.sync(INPUTS);
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-283: the result stays when the content height changes", () => {
    const { controller } = started();
    const before = controller.result;

    emit(1000, 1500);
    frames.drain();

    expect(controller.result).toEqual(before);
  });

  it("AC-283: a changed card width is an occasion", () => {
    const { measure } = started();

    emit(1200);
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: a new picture (map change) is an occasion", () => {
    const { controller, measure } = started();

    controller.sync({ ...INPUTS, imageKey: "image.map|B", raw: null });
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: the first crop (raw from null to a value) is an occasion", () => {
    const { controller, measure } = started({ raw: null });

    controller.sync({ ...INPUTS, raw: 1 });
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: a changed raw (beyond the threshold, decided by nextFrame) is an occasion", () => {
    const { controller, measure } = started({ raw: 0.8 });

    controller.sync({ ...INPUTS, raw: 1.2 });
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: the new raw changes the result", () => {
    const { controller } = started({ raw: 0.8 });

    controller.sync({ ...INPUTS, raw: 1 });
    frames.drain();

    expect(controller.result?.mapColumn).toBe(600);
  });

  it("AC-283: with a fixed height, a changed ha-card height is an occasion", () => {
    const { measure } = started({ fixed: true });

    emit(1000, 888);
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: a change between automatic and fixed height is an occasion", () => {
    const { controller, measure } = started({ fixed: false });

    controller.sync({ ...INPUTS, fixed: true });
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: several occasions in one frame give one measurement with the latest inputs", () => {
    const { controller, measure } = started({ raw: 0.8 });

    emit(1100);
    emit(1200);
    controller.sync({ ...INPUTS, raw: 1 });
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
    expect(controller.result?.mapColumn).toBe(600);
  });
});

describe("scrollbar-independent width key (Z-7 feedback via scrollbar)", () => {
  it("AC-283: the same border-box width with a different content width is no occasion", () => {
    const { measure } = started();

    emitBox(985, 1000);
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-283: a changed border-box width is an occasion", () => {
    const { measure } = started();

    emitBox(1100, 1120);
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: border-box widths within the same whole px are no occasion", () => {
    const { measure } = started();

    emitBox(1000, 1000.4);
    emitBox(1000, 1000.2);
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-283: without borderBoxSize the content width rounded to whole px is the key", () => {
    const { measure } = started();

    emitBox(1000.4, null);
    emitBox(1000.2, null);
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-283: without borderBoxSize a different whole px content width is an occasion", () => {
    const { measure } = started();

    emitBox(1003, null);
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });
});

describe("at most two measuring passes per occasion (Z-7 A)", () => {
  it("AC-283: a stable measurement ends after one or two passes", () => {
    const { controller, measure } = setup();
    controller.sync(INPUTS);

    emit(1000);
    frames.drain();

    expect(measure.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("AC-283: an occasion is measured at least once", () => {
    const { controller, measure } = setup();
    controller.sync(INPUTS);

    emit(1000);
    frames.drain();

    expect(measure.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  it("AC-283: a measurement that keeps changing is still measured at most twice", () => {
    let refHeight = 500;
    const { controller, measure } = setup(() => {
      refHeight += 10;
      return { total: 936, refHeight };
    });
    controller.sync(INPUTS);

    emit(1000);
    frames.drain();

    expect(measure).toHaveBeenCalledTimes(2);
  });

  it("AC-283: the second pass runs in a later frame than the first (no read/write in one frame)", () => {
    let refHeight = 500;
    const { controller, measure } = setup(() => {
      refHeight += 10;
      return { total: 936, refHeight };
    });
    controller.sync(INPUTS);
    emit(1000);

    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("AC-283: the second pass uses the corrected neighbour height", () => {
    const heights = [500, 640];
    const { controller } = setup(() => ({ total: 936, refHeight: heights.shift() ?? 640 }));
    controller.sync({ ...INPUTS, raw: 0.8 });

    emit(1000);
    frames.drain();

    expect(controller.result).toEqual({ mapColumn: 512, refHeight: 640 });
  });

  it("AC-283: after the passes the controller is quiet (no frame pending)", () => {
    const { controller } = setup();
    controller.sync(INPUTS);
    emit(1000);

    frames.drain();

    expect(frames.pending.size).toBe(0);
  });

  it("AC-283: a new occasion gets two passes again", () => {
    let refHeight = 500;
    const { controller, measure } = setup(() => {
      refHeight += 10;
      return { total: 936, refHeight };
    });
    controller.sync(INPUTS);
    emit(1000);
    frames.drain();
    measure.mockClear();

    emit(1100);
    frames.drain();

    expect(measure).toHaveBeenCalledTimes(2);
  });

  it("AC-283: a result that did not change after a pass does not render again", () => {
    const { controller, host } = setup();
    controller.sync(INPUTS);
    emit(1000);
    frames.run();
    host.requestUpdate.mockClear();

    frames.run();

    expect(host.requestUpdate).not.toHaveBeenCalled();
  });

  it("AC-283: an unusable measurement (null) leaves the previous result", () => {
    const answers: Array<ColumnMeasurement | null> = [MEASURED, null];
    const { controller } = setup(() => answers.shift() ?? null);
    controller.sync({ ...INPUTS, raw: 0.8 });

    emit(1000);
    frames.drain();

    expect(controller.result).toEqual({ mapColumn: 480, refHeight: 600 });
  });
});

describe("occasions and measurement stay separate (AC-283)", () => {
  it("AC-283: an occasion only requests a frame, it does not measure", () => {
    const { controller, measure } = started();

    controller.sync({ ...INPUTS, raw: 1.4 });

    expect(measure).not.toHaveBeenCalled();
    expect(frames.pending.size).toBe(1);
  });

  it("AC-283: a second occasion while a frame is pending does not request another frame", () => {
    const { controller } = started();
    controller.sync({ ...INPUTS, raw: 1.4 });

    emit(1300);

    expect(frames.pending.size).toBe(1);
  });
});

describe("cleaning up", () => {
  it("AC-283: leaving the host disconnects the observer", () => {
    const { controller } = started();

    controller.hostDisconnected();

    expect(observers()).toHaveLength(0);
  });

  it("AC-283: leaving the host cancels a pending frame, nothing is measured afterwards", () => {
    const { controller, measure } = started();
    controller.sync({ ...INPUTS, raw: 1.4 });

    controller.hostDisconnected();
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
    expect(frames.cancelled).toHaveLength(1);
  });

  it("AC-283: leaving the host clears the result", () => {
    const { controller } = started();

    controller.hostDisconnected();

    expect(controller.result).toBeNull();
  });

  it("AC-283: a callback that arrives after disconnecting does nothing", () => {
    const { controller, measure } = started();
    const observer = FakeResizeObserver.instances[0];
    controller.hostDisconnected();

    observer?.emit(1500, 600);
    frames.drain();

    expect(measure).not.toHaveBeenCalled();
  });

  it("AC-282: deactivating (other template or ratio) disconnects and clears the result", () => {
    const { controller } = started();

    controller.sync({ ...INPUTS, active: false });

    expect([observers().length, controller.result]).toEqual([0, null]);
  });

  it("AC-282: while inactive nothing is observed and nothing is measured", () => {
    const { controller, measure } = setup();

    controller.sync({ ...INPUTS, active: false });
    emit(1000);
    frames.drain();

    expect([FakeResizeObserver.instances.length, measure.mock.calls.length]).toEqual([0, 0]);
  });

  it("AC-283: a re-activation measures again", () => {
    const { controller, measure } = started();
    controller.sync({ ...INPUTS, active: false });

    controller.sync(INPUTS);
    emit(1000);
    frames.drain();

    expect(measure).toHaveBeenCalled();
  });

  it("AC-283: a replaced ha-card element is observed instead of the old one", () => {
    const { controller } = started();
    const next = document.createElement("div");

    controller.sync({ ...INPUTS, target: next });

    expect(observers().flatMap((o) => o.targets)).toEqual([next]);
  });

  it("AC-283: a map change replaces the pending frame; one measurement uses the new inputs", () => {
    const { controller, measure } = started({ raw: 0.8 });
    controller.sync({ ...INPUTS, raw: 1.4 });

    controller.sync({ ...INPUTS, imageKey: "image.map|B", raw: null });
    frames.run();

    expect(measure).toHaveBeenCalledTimes(1);
    expect(controller.result?.mapColumn).toBe(468);
  });

  it("AC-283: keeps a single observer across many syncs", () => {
    const { controller } = started();

    for (let i = 0; i < 5; i++) controller.sync({ ...INPUTS, raw: 0.8 + i / 10 });

    expect(observers()).toHaveLength(1);
  });
});
