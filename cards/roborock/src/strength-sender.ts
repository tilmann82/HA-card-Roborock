import type { ReactiveController, ReactiveControllerHost } from "lit";
import { PSEUDO_STRENGTH_OPTIONS } from "./core/strengths";

/** Pause after the last choice before the value is sent (AC-211). */
export const STRENGTH_SEND_DELAY_MS = 1000;

export interface StrengthSyncInput {
  /** Current device value; null when missing. */
  device: string | null;
  /** False for unavailable or unknown entities. */
  available: boolean;
  /** Real options; off, smart_mode and custom are dropped by the sender as well. */
  options: readonly string[];
  /** True in custom and smart_mode (AC-219). */
  locked: boolean;
}

/**
 * Debounced sending of one strength selection (ADR 0006 X-4): the chosen value is shown at once,
 * sent one second after the last choice, and replaced by the device value when the call returns.
 */
export class StrengthSender implements ReactiveController {
  private failed = false;
  private device: string | null = null;
  private available = true;
  private options: readonly string[] = [];
  private locked = false;
  private pending: string | null = null;
  private inFlight: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private callId = 0;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly send: (value: string) => Promise<void>,
  ) {
    host.addController(this);
  }

  /** True when the last call failed (AC-212). */
  get error(): boolean {
    return this.failed;
  }

  /** The value the segments show. */
  get shown(): string | null {
    return this.pending ?? this.inFlight ?? this.device;
  }

  hostDisconnected(): void {
    this.flush(true);
  }

  choose(value: string): void {
    if (this.locked || !this.available || !this.options.includes(value)) return;
    this.failed = false;
    this.pending = value;
    this.stopTimer();
    this.timer = setTimeout(() => this.flush(), STRENGTH_SEND_DELAY_MS);
    this.host.requestUpdate();
  }

  sync(input: StrengthSyncInput): void {
    this.device = input.device;
    this.available = input.available;
    this.options = input.options.filter((option) => !PSEUDO_STRENGTH_OPTIONS.includes(option));
    this.locked = input.locked;
    if (this.locked) {
      this.failed = false;
      this.inFlight = null;
      this.discard();
      return;
    }
    if (!this.available) {
      if (this.inFlight !== null) this.failed = true;
      this.inFlight = null;
      this.discard();
      return;
    }
    if (this.pending !== null && !this.options.includes(this.pending)) this.discard();
  }

  /** Sends a pending value now. */
  flush(silent = false): void {
    this.stopTimer();
    const value = this.pending;
    this.pending = null;
    if (value === null || value === (this.inFlight ?? this.device)) return;
    void this.run(value, silent);
  }

  /** Drops a pending value without sending. */
  discard(): void {
    this.stopTimer();
    this.pending = null;
  }

  /** Forgets everything of the former entity: running call, pending value, error, timer. */
  reset(): void {
    this.callId++;
    this.inFlight = null;
    this.failed = false;
    this.discard();
    this.host.requestUpdate();
  }

  clearError(): void {
    this.failed = false;
  }

  private stopTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async run(value: string, silent: boolean): Promise<void> {
    const id = ++this.callId;
    this.inFlight = value;
    try {
      await this.send(value);
    } catch {
      if (id === this.callId && this.pending === null && !silent && this.inFlight === value) {
        this.failed = true;
      }
    }
    if (id === this.callId && this.inFlight === value) this.inFlight = null;
    this.host.requestUpdate();
  }
}
