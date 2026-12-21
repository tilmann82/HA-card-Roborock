import { html, LitElement, nothing, type PropertyValues } from "lit";
import { ActionRunner } from "./action-runner";
import { validateConfig } from "./config";
import { type ActionId, buildControls, type ControlsModel } from "./core/actions";
import { buildMapViewModel, type MapLoad, type MapViewModel } from "./core/map-view-model";
import { type RoleResolution, resolveRoles } from "./core/roles";
import { buildStatusViewModel, type StatusViewModel } from "./core/view-model";
import { type ConfigForm, configForm } from "./editor-schema";
import { toMapReading } from "./ha/map-input";
import { toRoleResolutionInput } from "./ha/role-input";
import { callVacuumAction } from "./ha/services";
import { isRegistryLoaded, statusEntityIds, toStatusReadings } from "./ha/status-input";
import { translator } from "./i18n";
import { LoadingTimeout } from "./loading-timeout";
import type { Hass, RoborockCardConfig } from "./types";
import { renderControls } from "./ui/controls-view";
import { renderMap } from "./ui/map-view";
import { renderStatusView } from "./ui/status-view";
import { statusViewStyles } from "./ui/styles";

interface GridOptions {
  columns: number;
  min_columns: number;
  rows: "auto";
  min_rows: number;
}

/**
 * Only a sensor whose device_class is still unknown can later become the battery.
 * Coupled to the battery rule in core/roles.ts: when that rule changes, update this check too.
 */
function canBecomeBattery(entityId: string, state: Hass["states"][string] | undefined): boolean {
  return entityId.startsWith("sensor.") && typeof state?.attributes.device_class !== "string";
}

export class RoborockCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
  };

  // `declare` verhindert, dass Klassenfelder die reaktiven Lit-Accessoren überschatten.
  declare hass?: Hass;
  declare _config?: RoborockCardConfig;

  setConfig(config: unknown): void {
    let next: RoborockCardConfig;
    try {
      next = validateConfig(config);
    } catch (error) {
      this.loadingTimeout.reset();
      throw error;
    }
    if (next.entity !== this._config?.entity) this.actionRunner.reset();
    this._config = next;
  }

  getCardSize(): number {
    return 2;
  }

  static getStubConfig(hass?: Hass): Partial<RoborockCardConfig> {
    const registry = hass?.entities ?? {};
    const vacuum = Object.values(registry).find(
      (entry) => entry.entity_id.startsWith("vacuum.") && entry.platform === "roborock",
    );
    return vacuum ? { entity: vacuum.entity_id } : {};
  }

  static getConfigForm(): ConfigForm {
    return configForm;
  }

  /** Dashboard grid sizes (ADR 0006, decision 5). HA reads this on the class and on the instance. */
  static getGridOptions(): GridOptions {
    return { columns: 12, min_columns: 6, rows: "auto", min_rows: 2 };
  }

  getGridOptions(): GridOptions {
    return RoborockCard.getGridOptions();
  }

  static override styles = statusViewStyles;

  private readonly loadingTimeout = new LoadingTimeout(this);
  private resolutionCache?: {
    entities: Hass["entities"];
    devices: Hass["devices"];
    config: RoborockCardConfig;
    resolution: RoleResolution;
    /** States of device entities without a role; their arrival or change can change the roles. */
    watched: ReadonlyArray<readonly [string, Hass["states"][string] | undefined]>;
  };
  private readonly actionRunner = new ActionRunner(this);
  private viewModel?: StatusViewModel;
  private controls?: ControlsModel;
  private mapModel?: MapViewModel;
  private mapLoad: MapLoad = "pending";
  private mapSrc: string | null = null;
  private vacuumState: string | null = null;
  private focusedControlBeforeUpdate: HTMLButtonElement | null = null;

  private resolution(hass: Hass, config: RoborockCardConfig): RoleResolution {
    const cache = this.resolutionCache;
    if (
      cache &&
      cache.entities === hass.entities &&
      cache.devices === hass.devices &&
      cache.config === config &&
      cache.watched.every(([id, state]) => hass.states[id] === state)
    ) {
      return cache.resolution;
    }
    const resolution = resolveRoles(toRoleResolutionInput(hass, config));
    const deviceId = hass.entities?.[config.entity]?.device_id;
    const assigned = new Set(statusEntityIds(resolution, config.entity));
    const watched = Object.values(hass.entities ?? {})
      .filter(
        (entry) =>
          deviceId &&
          entry.device_id === deviceId &&
          !assigned.has(entry.entity_id) &&
          canBecomeBattery(entry.entity_id, hass.states[entry.entity_id]),
      )
      .map((entry) => [entry.entity_id, hass.states[entry.entity_id]] as const);
    this.resolutionCache = {
      entities: hass.entities,
      devices: hass.devices,
      config,
      resolution,
      watched,
    };
    return resolution;
  }

  // Nur neu rendern, wenn sich eine angezeigte Entität, die Registry, die Sprache oder die
  // Konfiguration ändert (HA setzt `hass` bei jeder Zustandsänderung irgendeiner Entität neu).
  protected override shouldUpdate(changed: PropertyValues): boolean {
    const config = this._config;
    if (!config || changed.has("_config") || !changed.has("hass")) return true;
    const previous = changed.get("hass") as Hass | undefined;
    const next = this.hass;
    if (!previous || !next) return true;
    if (
      previous.entities !== next.entities ||
      previous.devices !== next.devices ||
      previous.language !== next.language ||
      previous.formatEntityState !== next.formatEntityState
    ) {
      return true;
    }
    const resolution = this.resolution(next, config);
    const ids = statusEntityIds(resolution, config.entity);
    if (resolution.roles.map_image) ids.push(resolution.roles.map_image);
    return ids.some((id) => previous.states[id] !== next.states[id]);
  }

  /** The control button that has keyboard focus right now (inside the shadow root), if any. */
  private focusedControl(): HTMLButtonElement | null {
    const active = this.shadowRoot?.activeElement;
    return active instanceof HTMLButtonElement && active.closest(".controls") ? active : null;
  }

  protected override updated(): void {
    const previous = this.focusedControlBeforeUpdate;
    this.focusedControlBeforeUpdate = null;
    if (!previous || !(previous.disabled || !previous.isConnected)) return;
    const root = this.shadowRoot;
    const next =
      root?.querySelector<HTMLButtonElement>("button[data-emphasis]:not(:disabled)") ??
      root?.querySelector<HTMLButtonElement>(".controls button:not(:disabled)");
    next?.focus();
  }

  protected override willUpdate(): void {
    this.focusedControlBeforeUpdate = this.focusedControl();
    const config = this._config;
    if (!config) return;
    const hass = this.hass;
    const resolution = hass
      ? this.resolution(hass, config)
      : resolveRoles({ anchor: config.entity, entities: [], devices: [], overrides: {} });
    const readings = toStatusReadings(hass, statusEntityIds(resolution, config.entity));
    const registryLoaded = isRegistryLoaded(hass);
    this.loadingTimeout.track(!registryLoaded || readings?.[config.entity] === undefined);
    this.viewModel = buildStatusViewModel({
      anchor: config.entity,
      resolution,
      readings,
      registry_loaded: registryLoaded,
      loading_timed_out: this.loadingTimeout.elapsed,
    });
    const vacuum = hass?.states[config.entity];
    this.vacuumState = vacuum?.state ?? null;
    this.actionRunner.sync(this.vacuumState);
    this.controls = buildControls({
      supported_features: vacuum?.attributes.supported_features,
      state: this.vacuumState,
    });
    this.updateMap(hass, resolution.roles.map_image);
  }

  /**
   * Derives the map view model. A follow-up image (new URL) keeps showing the loaded one
   * instead of falling back to loading; after an error or without an image it starts over.
   */
  private updateMap(hass: Hass | undefined, entityId: string | null): void {
    const input = {
      entity_id: entityId,
      reading: toMapReading(hass, entityId),
      load: this.mapLoad,
    };
    const src = buildMapViewModel({ ...input, load: "pending" }).src;
    if (src !== this.mapSrc) {
      this.mapSrc = src;
      if (src === null || this.mapLoad !== "loaded") this.mapLoad = "pending";
      input.load = this.mapLoad;
    }
    this.mapModel = buildMapViewModel(input);
  }

  private readonly onMapLoad = (): void => {
    this.mapLoad = "loaded";
    this.requestUpdate();
  };

  private readonly onMapError = (): void => {
    this.mapLoad = "failed";
    this.requestUpdate();
  };

  private readonly onAction = (action: ActionId): void => {
    const { hass, _config: config, controls } = this;
    if (!hass || !config || !controls?.actions.some((a) => a.id === action && a.enabled)) return;
    this.actionRunner.trigger(action, this.vacuumState, () =>
      callVacuumAction(hass, config.entity, action),
    );
  };

  protected override render() {
    if (!this._config || !this.viewModel) return nothing;
    const t = translator(this.hass?.language);
    const showControls = this.viewModel.kind === "ready" || this.viewModel.kind === "unavailable";
    const controls =
      showControls && this.controls
        ? renderControls(
            this.controls,
            {
              pending: this.actionRunner.pending,
              failed: this.actionRunner.failed,
              timedOut: this.actionRunner.timedOut,
            },
            t,
            this.onAction,
          )
        : undefined;
    const device =
      this._config.name ??
      this.hass?.states[this._config.entity]?.attributes.friendly_name ??
      this._config.entity;
    const map = this.mapModel
      ? renderMap(this.mapModel, device, t, { onLoad: this.onMapLoad, onError: this.onMapError })
      : undefined;
    return html`<ha-card>${renderStatusView(this.viewModel, t, controls, map)}</ha-card>`;
  }
}

if (!customElements.get("roborock-card")) {
  customElements.define("roborock-card", RoborockCard);
}
