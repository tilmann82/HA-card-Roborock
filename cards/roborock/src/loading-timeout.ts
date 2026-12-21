import type { ReactiveController, ReactiveControllerHost } from "lit";

/** Loading placeholder limit before the view turns "unavailable" (AC-89). */
export const LOADING_TIMEOUT_MS = 10_000;

/** Counts the time the host is waiting for data; owns its timer and releases it on disconnect. */
export class LoadingTimeout implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private expired = false;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }

  get elapsed(): boolean {
    return this.expired;
  }

  /** Call on every update: starts the countdown while waiting, resets it once data is there. */
  track(waiting: boolean): void {
    if (!waiting) {
      this.clear();
      this.expired = false;
      return;
    }
    if (this.expired || this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.expired = true;
      this.host.requestUpdate();
    }, LOADING_TIMEOUT_MS);
  }

  /** Forgets an expired or running countdown; the next `track(true)` counts the full limit anew. */
  reset(): void {
    this.clear();
    this.expired = false;
  }

  hostConnected(): void {
    this.host.requestUpdate();
  }

  hostDisconnected(): void {
    this.clear();
  }

  private clear(): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
