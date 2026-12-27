import type { ReactiveController, ReactiveControllerHost } from "lit";
import { PSEUDO_STRENGTH_OPTIONS } from "./core/strengths";

/** Pause after the last choice before the value is sent (AC-211). */
export const STRENGTH_SEND_DELAY_MS = 1000;

/**
 * Longest wait of the start button for a pending mop value (AC-230): when the call has not returned
 * after this time, the card starts anyway; a later failure only shows as the slider error (AC-212).
 */
export const MOP_START_FLUSH_TIMEOUT_MS = 5000;

export interface StrengthSyncInput {
  /** Current device value; null when missing. */
  device: string | null;
  /** False for unavailable or unknown entities. */
  available: boolean;
  /** Real options; off, smart_mode and custom are dropped by the sender as well. */
  options: readonly string[];
  /** "mode" in custom and smart_mode (AC-219), "run" during a run (AC-228), else null. */
  lock: "mode" | "run" | null;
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
  private lock: StrengthSyncInput["lock"] = null;
  private pending: string | null = null;
  private inFlight: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private callId = 0;
  /** The promise of the latest call; flushNow hands it out for the same value. */
  private running: Promise<void> | null = null;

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
    if (this.lock !== null || !this.available || !this.options.includes(value)) return;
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
    this.lock = input.lock;
    if (this.lock === "mode") {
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
    if (this.lock === "run") {
      // Only the pending value is dropped; a running call and an error stay (AC-212, AC-230).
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

  /** A value waits for its delay. */
  get hasPending(): boolean {
    return this.pending !== null;
  }

  /** Sends a pending value now and resolves when the call has returned; never rejects (AC-230). */
  flushNow(): Promise<void> {
    this.stopTimer();
    const value = this.pending;
    this.pending = null;
    if (value === null) return Promise.resolve();
    if (value === this.inFlight && this.running) return this.running;
    if (value === (this.inFlight ?? this.device)) return Promise.resolve();
    return this.run(value, false);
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

  private run(value: string, silent: boolean): Promise<void> {
    const call = this.execute(value, silent);
    this.running = call;
    return call;
  }

  private async execute(value: string, silent: boolean): Promise<void> {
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
