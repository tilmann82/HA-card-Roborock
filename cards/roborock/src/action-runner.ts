import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { ActionId } from "./core/actions";

/** How long the card waits for a state change after a command before it gives up waiting. */
export const ACTION_TIMEOUT_MS = 20_000;

/** Wait limit of the action "start": the robot needs up to the start grace period (AC-166, AC-181). */
export const START_TIMEOUT_MS = 90_000;

/**
 * Runs one command at a time (AC-19, slow connection): while a command waits, further triggers
 * are ignored. The wait ends on a change of the observed state, a failure or after
 * the limit passed to `trigger` (default ACTION_TIMEOUT_MS; start steps pass START_TIMEOUT_MS, AC-181). `K` identifies the command (vacuum action, or the chosen map option).
 */
export class ActionRunner<K extends string = ActionId> implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private baseline: string | null = null;
  private run = 0;
  private _pending: K | null = null;
  private _failed: K | null = null;
  private _timedOut = false;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }

  /** The action that waits for its effect, or null. */
  get pending(): K | null {
    return this._pending;
  }

  /** The action whose last call failed, or null. */
  get failed(): K | null {
    return this._failed;
  }

  /** True when the wait ended after ACTION_TIMEOUT_MS (START_TIMEOUT_MS for "start", AC-181) without a state change (AC-90). */
  get timedOut(): boolean {
    return this._timedOut;
  }

  /** Starts `call` unless another command is still waiting; `state` is the current vacuum state. */
  trigger(
    action: K,
    state: string | null,
    call: () => Promise<void>,
    timeoutMs: number = ACTION_TIMEOUT_MS,
  ): void {
    if (this._pending !== null) return;
    const run = ++this.run;
    this.baseline = state;
    this._pending = action;
    this._failed = null;
    this._timedOut = false;
    this.timer = setTimeout(() => this.settleRun(run), timeoutMs);
    this.host.requestUpdate();
    call().catch(() => {
      if (run === this.run && this._pending === action) {
        this.settleRun(run, action);
      }
    });
  }

  /** Call on every update: a changed vacuum state ends the wait and clears an old failure. */
  sync(state: string | null): void {
    if (state === this.baseline) return;
    this.clearTimer();
    this._pending = null;
    this._failed = null;
    this._timedOut = false;
    this.baseline = state;
  }

  /** Ends the wait of `action` at once without a timeout or failure (Y-1, AC-225). */
  release(action: K): void {
    if (this._pending !== action) return;
    this.run++; // a later failure or timeout of the released call is ignored
    this.clearTimer();
    this._pending = null;
    this.host.requestUpdate();
  }

  /** Ends any wait and forgets an old failure, e.g. when the card is bound to another entity. */
  reset(): void {
    this.run++;
    this.clearTimer();
    this._pending = null;
    this._failed = null;
    this._timedOut = false;
    this.baseline = null;
  }

  hostDisconnected(): void {
    this.reset();
    this.host.requestUpdate();
  }

  /** Ends the wait of `run`; `failedAction` marks the call as failed. */
  private settleRun(run: number, failedAction: K | null = null): void {
    if (run !== this.run) return;
    this.clearTimer();
    this._pending = null;
    this._failed = failedAction;
    this._timedOut = failedAction === null;
    this.host.requestUpdate();
  }

  private clearTimer(): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
