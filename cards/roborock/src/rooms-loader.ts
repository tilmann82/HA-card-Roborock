import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { RoomMap, RoomsLoad } from "./core/rooms";
import { loadMaps } from "./ha/maps";
import type { Hass } from "./types";

/** A get_maps call without an answer after this time ends in the error state (AC-122). */
const LOAD_TIMEOUT_MS = 20_000;

/**
 * Loads the maps and rooms (`roborock.get_maps`) once per vacuum and selected map, and again on
 * demand. Only the newest request counts; a second reload while one is pending is ignored.
 */
export class RoomsLoader implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private run = 0;
  private key: string | null = null;
  private status: RoomsLoad["status"] = "loading";
  private maps: RoomMap[] = [];
  private _reloading = false;
  private _settledByReload = false;
  private focusRequest = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
    host.addController(this);
  }

  get load(): RoomsLoad {
    return { status: this.status, maps: this.maps };
  }

  /** True while a load that the reload button started is pending. */
  get reloading(): boolean {
    return this._reloading;
  }

  /** Call on every update: starts a load when the vacuum or selected map changed, stops when disabled. */
  sync(hass: Hass | undefined, entityId: string, enabled: boolean, mapKey: string | null): void {
    if (!enabled) {
      this.reset();
      return;
    }
    const key = `${entityId}|${mapKey ?? ""}`;
    if (key === this.key) return;
    this.key = key;
    this.start(hass, entityId, false);
  }

  /** Reloads the current vacuum; ignored while a load is pending. */
  reload(hass: Hass | undefined, entityId: string): void {
    if (this.status === "loading") return;
    this.start(hass, entityId, true);
  }

  hostDisconnected(): void {
    this.reset();
  }

  /** True when the last finished load was started by the reload button. */
  get settledByReload(): boolean {
    return this._settledByReload;
  }

  /** True once after a reload ended: the card then moves the focus to the heading. */
  takeFocusRequest(): boolean {
    const request = this.focusRequest;
    this.focusRequest = false;
    return request;
  }

  hostConnected(): void {
    this.host.requestUpdate();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private reset(): void {
    this.run++;
    this.clearTimer();
    this.key = null;
    this.status = "loading";
    this.maps = [];
    this._reloading = false;
    this._settledByReload = false;
    this.focusRequest = false;
  }

  private start(hass: Hass | undefined, entityId: string, reloading: boolean): void {
    const run = ++this.run;
    this.clearTimer();
    this.status = "loading";
    this.maps = [];
    this._reloading = reloading;
    this._settledByReload = false;
    this.host.requestUpdate();
    this.timer = setTimeout(() => this.settle(run, "error", []), LOAD_TIMEOUT_MS);
    const request = hass ? loadMaps(hass, entityId) : Promise.reject(new Error("no hass"));
    request.then(
      (maps) => this.settle(run, "loaded", maps),
      () => this.settle(run, "error", []),
    );
  }

  private settle(run: number, status: RoomsLoad["status"], maps: RoomMap[]): void {
    if (run !== this.run) return;
    this.run++;
    this.clearTimer();
    this.status = status;
    this.maps = maps;
    this._settledByReload = this._reloading;
    this.focusRequest = this._reloading;
    this._reloading = false;
    this.host.requestUpdate();
  }
}
