import type { ReactiveController, ReactiveControllerHost } from "lit";
import { autoColumn } from "./core/layout";
import type { ColumnMeasurement } from "./layout-measure";

export type { ColumnMeasurement };

/** Inputs of the "Automatisch" column ratio, passed by the card after each render (ADR 0008 Z-7). */
export interface AutoColumnInputs {
  /** Split template with `column_ratio: "auto"`. */
  active: boolean;
  /** The observed `ha-card` element. */
  target: Element | null;
  /** Identity of the shown picture; `null` without a picture. */
  imageKey: string | null;
  /** Unclamped ratio of the crop (`frame.raw`); `null` without a crop. */
  raw: number | null;
  /** Fixed grid height: the height of `ha-card` is part of the key as well. */
  fixed: boolean;
}

export interface AutoColumnResult {
  /** Width of the map column in px. */
  mapColumn: number;
  /** Reference height of the map frame in px. */
  refHeight: number;
}

export interface AutoColumnOptions {
  measure: () => ColumnMeasurement | null;
}

/** The second pass corrects the neighbour height changed by the new width once; then the controller rests. */
const PASSES_PER_OCCASION = 2;

/** Without a crop (loading, no picture) both columns share the width 1 : 1, clamped like any other width. */
function mapColumnOf(raw: number | null, { total, refHeight }: ColumnMeasurement): number {
  return raw === null
    ? autoColumn({ raw: 1, refHeight: total / 2, total })
    : autoColumn({ raw, refHeight, total });
}

/**
 * Trigger logic of "Automatisch": one ResizeObserver on `ha-card`; a measuring occasion exists only when the key
 * { imageKey, raw, width, fixed ? height : - } changes, never on content height changes (AC-283). Each occasion is
 * measured in the next animation frames, at most twice, never in the observer callback.
 */
export class AutoColumnController implements ReactiveController {
  result: AutoColumnResult | null = null;

  private readonly host: ReactiveControllerHost;
  private readonly measure: () => ColumnMeasurement | null;
  private observer: ResizeObserver | null = null;
  private target: Element | null = null;
  private inputs: AutoColumnInputs | null = null;
  private size: { width: number; height: number } | null = null;
  private key: string | null = null;
  private frame: number | null = null;
  private passes = 0;

  constructor(host: ReactiveControllerHost, { measure }: AutoColumnOptions) {
    this.host = host;
    this.measure = measure;
    host.addController(this);
  }

  sync(inputs: AutoColumnInputs): void {
    if (!inputs.active || inputs.target === null) {
      this.stop();
      return;
    }
    if (inputs.target !== this.target) this.observe(inputs.target);
    this.inputs = inputs;
    this.check();
  }

  hostDisconnected(): void {
    this.stop();
  }

  private observe(target: Element): void {
    this.disconnect();
    if (typeof ResizeObserver === "undefined") return;
    this.target = target;
    const observer = new ResizeObserver((entries) => {
      if (observer !== this.observer) return;
      const entry = entries.at(-1);
      if (entry === undefined) return;
      const width = entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      this.size = { width: Math.round(width), height: entry.contentRect.height };
      this.check();
    });
    this.observer = observer;
    observer.observe(target);
  }

  /** Starts an occasion when the key changed; waits for the first width report. */
  private check(): void {
    const { inputs, size } = this;
    if (inputs === null || size === null) return;
    const key = JSON.stringify([
      inputs.imageKey,
      inputs.raw,
      size.width,
      inputs.fixed ? size.height : null,
    ]);
    if (key === this.key) return;
    this.key = key;
    this.passes = 0;
    this.schedule();
  }

  private schedule(): void {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.pass();
    });
  }

  private pass(): void {
    this.passes++;
    const measured = this.measure();
    if (measured !== null && this.inputs !== null) {
      const next: AutoColumnResult = {
        mapColumn: mapColumnOf(this.inputs.raw, measured),
        refHeight: measured.refHeight,
      };
      if (next.mapColumn !== this.result?.mapColumn || next.refHeight !== this.result.refHeight) {
        this.result = next;
        this.host.requestUpdate();
      }
    }
    if (this.passes < PASSES_PER_OCCASION) this.schedule();
  }

  private disconnect(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.observer?.disconnect();
    this.observer = null;
    this.target = null;
    this.size = null;
    this.key = null;
  }

  private stop(): void {
    this.disconnect();
    this.inputs = null;
    this.result = null;
  }
}
