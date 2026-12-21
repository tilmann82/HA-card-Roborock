import { html, LitElement, nothing, type PropertyValues } from "lit";
import { validateConfig } from "./config";
import { type RoleResolution, resolveRoles } from "./core/roles";
import { buildStatusViewModel, type StatusViewModel } from "./core/view-model";
import { toRoleResolutionInput } from "./ha/role-input";
import { isRegistryLoaded, statusEntityIds, toStatusReadings } from "./ha/status-input";
import { translator } from "./i18n";
import { LoadingTimeout } from "./loading-timeout";
import type { Hass, RoborockCardConfig } from "./types";
import { renderStatusView } from "./ui/status-view";
import { statusViewStyles } from "./ui/styles";

/** Only a sensor whose device_class is still unknown can later become the battery. */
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
    this._config = validateConfig(config);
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
  private viewModel?: StatusViewModel;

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
    const ids = statusEntityIds(this.resolution(next, config), config.entity);
    return ids.some((id) => previous.states[id] !== next.states[id]);
  }

  protected override willUpdate(): void {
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
  }

  protected override render() {
    if (!this._config || !this.viewModel) return nothing;
    return html`<ha-card>${renderStatusView(this.viewModel, translator(this.hass?.language))}</ha-card>`;
  }
}

if (!customElements.get("roborock-card")) {
  customElements.define("roborock-card", RoborockCard);
}
