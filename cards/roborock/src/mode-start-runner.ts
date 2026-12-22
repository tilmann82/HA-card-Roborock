import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { DefaultMode } from "./core/default-mode";

/** How long a start waits for the select "Reinigungsmodus" to show the default mode (AC-114). */
export const MODE_CONFIRM_TIMEOUT_MS = 10_000;

/** The start button that triggered the mode change. */
export type StartSource = "rooms" | "controls";

export interface ModeStartError {
  source: StartSource;
  /**
   * `set_failed`: call rejected, no confirmation, select missing. `value_invalid`: helper value
   * unknown to the select. `not_ready`: the robot was no longer docked/idle at release time.
   */
  reason: "set_failed" | "value_invalid" | "not_ready";
  /** The helper value (for `value_invalid`). */
  value: string;
}

interface Waiting {
  source: StartSource;
  mode: string;
  launch: () => void;
}

/**
 * Runs the default-mode step in front of a start (AC-113, AC-114): sets the select, waits for a
 * state update that shows the mode and only then calls `launch`. One start at a time.
 */
export class ModeStartRunner implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private waiting: Waiting | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private run = 0;
  private _error: ModeStartError | null = null;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }

  /** The start that waits for the select, or null. */
  get pending(): StartSource | null {
    return this.waiting?.source ?? null;
  }

  /** The last failed start, or null. */
  get error(): ModeStartError | null {
    return this._error;
  }

  /**
   * Starts via `launch` right away when no mode change is needed, otherwise changes the mode first.
   * `setMode` rejects when the select call fails.
   */
  begin(
    source: StartSource,
    plan: DefaultMode,
    setMode: (mode: string) => Promise<void>,
    launch: () => void,
  ): void {
    if (this.waiting !== null) return;
    this.cancel();
    if (plan.kind === "blocked") {
      this.fail(
        source,
        plan.reason === "value_invalid" ? "value_invalid" : "set_failed",
        plan.value,
      );
      return;
    }
    if (plan.kind !== "ready" || !plan.set_needed) {
      launch();
      return;
    }
    const run = ++this.run;
    this.waiting = { source, mode: plan.mode, launch };
    this.timer = setTimeout(() => this.failRun(run), MODE_CONFIRM_TIMEOUT_MS);
    this.host.requestUpdate();
    setMode(plan.mode).catch(() => this.failRun(run));
  }

  /**
   * Call on every update with the state of the select: it ends the wait and launches the start,
   * unless the robot is no longer `docked`/`idle` (AC-124): then nothing is sent.
   */
  confirm(selectState: string | null, robotState: string | null): void {
    const waiting = this.waiting;
    if (waiting === null || selectState !== waiting.mode) return;
    this.cancel();
    if (robotState === "docked" || robotState === "idle") waiting.launch();
    else this.fail(waiting.source, "not_ready", "");
    this.host.requestUpdate();
  }

  /** Forgets an old failure of `source` (its selection or next action made it obsolete). */
  clearError(source: StartSource): void {
    if (this._error?.source !== source) return;
    this._error = null;
  }

  /** Ends any wait and forgets an old failure. */
  cancel(): void {
    this.run++;
    this.waiting = null;
    this._error = null;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  hostDisconnected(): void {
    this.cancel();
    this.host.requestUpdate();
  }

  private failRun(run: number): void {
    if (run !== this.run || this.waiting === null) return;
    const { source, mode } = this.waiting;
    this.cancel();
    this.fail(source, "set_failed", mode);
  }

  private fail(source: StartSource, reason: ModeStartError["reason"], value: string): void {
    this._error = { source, reason, value };
    this.host.requestUpdate();
  }
}
