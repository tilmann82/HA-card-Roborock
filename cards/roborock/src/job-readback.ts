import type { ReactiveController, ReactiveControllerHost } from "lit";

/** How long the card waits for the job helper to show the written text (AC-118). */
export const JOB_READBACK_MS = 5_000;

/**
 * Watches the job helper after a write: `observe` ends the wait when the helper shows exactly the
 * written text, otherwise `onMismatch` runs once after `JOB_READBACK_MS`. Never delays a start.
 */
export class JobReadback implements ReactiveController {
  private expected: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  /** Starts watching for `text`; `current` is what the helper shows right now. */
  watch(text: string, current: string | undefined, onMismatch: () => void): void {
    this.cancel();
    this.expected = text;
    this.observe(current);
    if (this.expected === null) return;
    this.timer = setTimeout(() => {
      this.cancel();
      onMismatch();
    }, JOB_READBACK_MS);
  }

  /** Call on every update with the state of the helper. */
  observe(state: string | undefined): void {
    if (this.expected !== null && state === this.expected) this.cancel();
  }

  cancel(): void {
    this.expected = null;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  hostDisconnected(): void {
    this.cancel();
  }
}
