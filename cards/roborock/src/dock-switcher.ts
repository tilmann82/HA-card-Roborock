import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { DockRole } from "./core/dock";

/** Sends dock switch commands; tracks pending and failed tiles per role (no optimistic state, A-7). */
export class DockSwitcher implements ReactiveController {
  private pending = new Set<DockRole>();
  private failed = new Set<DockRole>();
  private connected: boolean | undefined;
  /** Incremented by reset(); answers of older generations are ignored. */
  private generation = 0;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly send: (entityId: string, turnOn: boolean) => Promise<void>,
  ) {
    host.addController(this);
  }

  get pendingRoles(): ReadonlySet<DockRole> {
    return this.pending;
  }

  get failedRoles(): ReadonlySet<DockRole> {
    return this.failed;
  }

  sync(input: { connected: boolean | undefined }): void {
    this.connected = input.connected;
  }

  async toggle(role: DockRole, entityId: string, state: string): Promise<void> {
    if (this.connected === false || this.pending.has(role)) return;
    if (state !== "on" && state !== "off") return;
    const generation = this.generation;
    this.failed = withoutRole(this.failed, role);
    this.pending = new Set(this.pending).add(role);
    this.host.requestUpdate();
    let failure = false;
    try {
      await this.send(entityId, state === "off");
    } catch {
      failure = true;
    }
    if (generation !== this.generation) return;
    this.pending = withoutRole(this.pending, role);
    if (failure) this.failed = new Set(this.failed).add(role);
    this.host.requestUpdate();
  }

  reset(): void {
    this.generation += 1;
    this.pending = new Set();
    this.failed = new Set();
    this.host.requestUpdate();
  }

  hostDisconnected(): void {
    this.reset();
  }
}

function withoutRole(set: ReadonlySet<DockRole>, role: DockRole): Set<DockRole> {
  const copy = new Set(set);
  copy.delete(role);
  return copy;
}
