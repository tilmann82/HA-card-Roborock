import { html, LitElement, nothing, type PropertyValues } from "lit";
import { ActionRunner } from "./action-runner";
import { validateConfig } from "./config";
import { type ActionId, buildControls, type ControlsModel } from "./core/actions";
import { parseFeatures } from "./core/features";
import {
  type Crop,
  coreBounds,
  cropFromBounds,
  type FrameState,
  INITIAL_FRAME,
  nextFrame,
} from "./core/map-crop";
import { chooseMapImage } from "./core/map-image";
import { buildMapSelect, currentRoomLabel, type MapSelectModel } from "./core/map-select";
import { buildMapViewModel, type MapLoad, type MapViewModel } from "./core/map-view-model";
import { type RoleResolution, resolveRoles } from "./core/roles";
import {
  type MoveDirection,
  moveRoom,
  type RepeatCount,
  type RoomSelection,
  retainExisting,
  startBlockReason,
  toggleRoom,
} from "./core/room-selection";
import { buildRoomList, type RoomListModel } from "./core/rooms";
import { buildStatusViewModel, type StatusViewModel } from "./core/view-model";
import { type ConfigForm, configForm } from "./editor-schema";
import { mapEntityIds, toMapCandidates, toMapReading, toMapSelectReading } from "./ha/map-input";
import { toRoleResolutionInput } from "./ha/role-input";
import { callSegmentClean, callSelectOption, callVacuumAction } from "./ha/services";
import { isRegistryLoaded, statusEntityIds, toStatusReadings } from "./ha/status-input";
import { fill, type Translate, translator } from "./i18n";
import { LoadingTimeout } from "./loading-timeout";
import { readAlpha } from "./map-pixels";
import { RoomsLoader } from "./rooms-loader";
import type { Hass, RoborockCardConfig } from "./types";
import { renderControls } from "./ui/controls-view";
import { renderMapBar } from "./ui/map-select-view";
import { renderMap } from "./ui/map-view";
import { renderRooms } from "./ui/rooms-view";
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

let cardCount = 0;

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
    if (next.entity !== this._config?.entity) {
      this.actionRunner.reset();
      this.mapSelectRunner.reset();
      this.discardSelection();
    }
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
  /** Waits for the select state to follow a map change; the chosen option identifies the call. */
  private readonly mapSelectRunner = new ActionRunner<string>(this);
  private readonly roomsLoader = new RoomsLoader(this);
  private readonly idBase = `map-bar-${++cardCount}`;
  private readonly roomsIdBase = `rooms-${cardCount}`;
  private rooms: RoomListModel = { visible: false, state: "empty", rooms: [] };
  /** The last settled state and its rooms; a reload keeps showing them until the answer arrives. */
  private roomsSettled: Pick<RoomListModel, "state" | "rooms"> = { state: "empty", rooms: [] };
  /** Chosen segment ids in cleaning order, repeats and the state of the start call (AC-36 to AC-41). */
  private selection: RoomSelection = [];
  private repeat: RepeatCount = 1;
  private starting = false;
  private startFailed = false;
  private startRun = 0;
  private announcement = "";
  /** The move button that keeps the focus after the keyed list re-ordered its rows (AC-37). */
  private movedFocus: { id: number; direction: MoveDirection } | null = null;
  private viewModel?: StatusViewModel;
  private controls?: ControlsModel;
  private mapModel?: MapViewModel;
  private mapSelect: MapSelectModel = buildMapSelect({ reading: undefined, vacuum_state: null });
  private mapSelectEntity: string | null = null;
  private mapSelectState: string | null = null;
  private roomsMapState: string | null = null;
  private currentRoom: string | null = null;
  private mapAmbiguous = false;
  private mapLoad: MapLoad = "pending";
  private mapSrc: string | null = null;
  private mapEntity: string | null = null;
  private frame: FrameState = INITIAL_FRAME;
  private crop: Crop | null = null;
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
    const assigned = new Set([
      ...statusEntityIds(resolution, config.entity),
      ...mapEntityIds(resolution),
    ]);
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
    const ids = [...statusEntityIds(resolution, config.entity), ...mapEntityIds(resolution)];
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
    const moved = this.movedFocus;
    this.movedFocus = null;
    if (moved) {
      this.shadowRoot
        ?.querySelector<HTMLElement>(
          `.room-order button[data-room="${moved.id}"][data-move="${moved.direction}"]`,
        )
        ?.focus();
    }
    if (this.roomsLoader.takeFocusRequest()) {
      this.shadowRoot?.querySelector<HTMLElement>(".rooms h3")?.focus();
      return;
    }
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
    this.updateMapBar(hass, config, resolution);
    this.updateRooms(hass, config.entity, vacuum?.attributes.supported_features);
  }

  /** Loads the rooms of the selected map (once per vacuum and map) and derives the room list. */
  private updateRooms(hass: Hass | undefined, entityId: string, supportedFeatures: unknown): void {
    const { send_command } = parseFeatures(supportedFeatures);
    // An unavailable select keeps the last valid map: neither key nor room list change.
    const state = this.mapSelectState;
    if (state !== null && state !== "unavailable" && state !== "unknown") {
      if (this.roomsMapState !== null && state !== this.roomsMapState) this.discardSelection();
      this.roomsMapState = state;
    }
    // A detached card may still run a queued update; it must not start a load.
    this.roomsLoader.sync(hass, entityId, send_command && this.isConnected, this.roomsMapState);
    this.rooms = buildRoomList({
      send_command,
      load: this.roomsLoader.load,
      selected_map: this.roomsMapState,
    });
    if (this.rooms.state !== "loading") {
      this.roomsSettled = { state: this.rooms.state, rooms: this.rooms.rooms };
    }
    // A reload can remove rooms (AC-40); without a loaded list the selection stays (AC-126).
    if (this.rooms.state === "rooms") {
      const retained = retainExisting(this.selection, this.rooms.rooms);
      if (retained.length !== this.selection.length) this.selection = retained;
    }
  }

  /** Forgets the chosen rooms, the repeats and any start feedback; a running call no longer counts. */
  private discardSelection(): void {
    this.selection = [];
    this.repeat = 1;
    this.starting = false;
    this.startFailed = false;
    this.announcement = "";
    this.startRun++;
  }

  /** Derives select, current room and the image of the selected map (AC-28 to AC-31). */
  private updateMapBar(
    hass: Hass | undefined,
    config: RoborockCardConfig,
    resolution: RoleResolution,
  ) {
    const { selected_map, current_room, map_image } = resolution.roles;
    const reading = toMapSelectReading(hass, selected_map);
    this.mapSelectEntity = selected_map;
    this.mapSelectState = reading?.state ?? null;
    this.mapSelect = buildMapSelect({ reading, vacuum_state: this.vacuumState });
    this.mapSelectRunner.sync(this.mapSelectState);
    const room = current_room === null ? undefined : hass?.states[current_room];
    this.currentRoom = currentRoomLabel(room);
    // A configured map_image pins the image (also when invalid: then there is none).
    const pinned = config.entities?.map_image !== undefined;
    const choice = pinned
      ? { entity_id: map_image, ambiguous: false }
      : chooseMapImage({
          candidates: toMapCandidates(hass, resolution.map_images),
          selected: this.mapSelectState,
          override: null,
        });
    this.mapAmbiguous = choice.ambiguous;
    this.updateMap(hass, choice.entity_id);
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
    this.mapEntity = entityId;
    if (this.mapModel.kind !== "loading" && this.mapModel.kind !== "ready") {
      this.frame = nextFrame(this.frame, { type: "reset" });
      this.crop = null;
    }
  }

  /** Measures the loaded <img> (same element, no second request) and derives crop and frame ratio. */
  private readonly onMapLoad = (event: Event): void => {
    const sample =
      event.currentTarget instanceof HTMLImageElement ? readAlpha(event.currentTarget) : null;
    const bounds = sample && coreBounds(sample);
    this.crop = sample && bounds ? cropFromBounds(bounds, sample.width, sample.height) : null;
    if (this.mapEntity !== null) {
      this.frame = nextFrame(this.frame, {
        type: "measured",
        imageKey: `${this.mapEntity}|${this.mapSelectState ?? ""}`,
        crop: this.crop,
      });
    }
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

  private readonly onMapSelect = (option: string): void => {
    const { hass, mapSelectEntity: entityId, mapSelect: select } = this;
    if (!hass || entityId === null || select.locked || !select.options.includes(option)) return;
    // A choice discarded while waiting must not leave the native select on the rejected value.
    if (this.mapSelectRunner.pending !== null) this.requestUpdate();
    this.mapSelectRunner.trigger(option, this.mapSelectState, () =>
      callSelectOption(hass, entityId, option),
    );
  };

  private readonly onRoomsReload = (): void => {
    if (this._config) this.roomsLoader.reload(this.hass, this._config.entity);
  };

  /** A changed selection makes an old start failure obsolete (AC-41). */
  private changeSelection(selection: RoomSelection, announcement = ""): void {
    this.selection = selection;
    this.startFailed = false;
    this.announcement = announcement;
    this.requestUpdate();
  }

  private readonly onRoomToggle = (id: number): void => {
    if (this.starting) return;
    // The move buttons of a deselected room disappear: hand the focus to its chip first (AC-37).
    const active = this.shadowRoot?.activeElement;
    if (active instanceof HTMLElement && active.dataset.move && active.dataset.room === `${id}`) {
      this.shadowRoot?.querySelector<HTMLElement>(`.room-chip[data-room="${id}"]`)?.focus();
    }
    this.changeSelection(toggleRoom(this.selection, id));
  };

  private readonly onRoomMove = (id: number, direction: MoveDirection): void => {
    if (this.starting) return;
    const moved = moveRoom(this.selection, id, direction);
    const position = moved.indexOf(id) + 1;
    if (moved.every((segment, index) => segment === this.selection[index])) return;
    const name = this.rooms.rooms.find((room) => room.id === id)?.name ?? "";
    const text = fill(translator(this.hass?.language)("rooms_moved"), {
      name,
      n: position,
      total: moved.length,
    });
    this.movedFocus = { id, direction };
    this.changeSelection(moved, text);
  };

  private readonly onRepeat = (repeat: RepeatCount): void => {
    if (this.starting) return;
    this.repeat = repeat;
    this.requestUpdate();
  };

  private readonly onRoomsStart = (): void => {
    const { hass, _config: config, selection, repeat } = this;
    if (
      !hass ||
      !config ||
      this.starting ||
      selection.length === 0 ||
      startBlockReason(this.vacuumState) !== null
    ) {
      return;
    }
    const run = ++this.startRun;
    this.starting = true;
    this.startFailed = false;
    this.announcement = "";
    this.requestUpdate();
    callSegmentClean(hass, config.entity, selection, repeat).then(
      () => {
        if (run !== this.startRun) return;
        this.discardSelection();
        this.requestUpdate();
      },
      () => {
        if (run !== this.startRun) return;
        this.starting = false;
        this.startFailed = true;
        this.requestUpdate();
      },
    );
  };

  private renderRoomArea(t: Translate) {
    if (!this.rooms.visible) return undefined;
    const reloading = this.roomsLoader.reloading;
    const shown = reloading ? this.roomsSettled : this.rooms;
    // An unreachable robot cannot answer a reload: only a loaded list stays visible (AC-17, AC-124).
    const offline = this.viewModel?.kind === "unavailable";
    if (offline && (shown.state === "empty" || shown.state === "error")) return undefined;
    return renderRooms(
      {
        shown: shown.state,
        rooms: shown.rooms,
        busy: this.rooms.state === "loading",
        reloading,
        announceError: this.rooms.state === "error" && this.roomsLoader.settledByReload,
        idBase: this.roomsIdBase,
        selection: this.selection,
        repeat: this.repeat,
        blockReason: startBlockReason(this.vacuumState),
        starting: this.starting,
        startFailed: this.startFailed,
        announcement: this.announcement,
      },
      t,
      {
        onReload: this.onRoomsReload,
        onToggle: this.onRoomToggle,
        onMove: this.onRoomMove,
        onRepeat: this.onRepeat,
        onStart: this.onRoomsStart,
      },
    );
  }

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
      ? renderMap(
          this.mapModel,
          device,
          t,
          { onLoad: this.onMapLoad, onError: this.onMapError },
          { ratio: this.frame.ratio, crop: this.crop },
        )
      : undefined;
    const mapBar = renderMapBar(
      {
        room: this.currentRoom,
        select: this.mapSelect,
        pending: this.mapSelectRunner.pending,
        failed: this.mapSelectRunner.failed !== null,
        timedOut: this.mapSelectRunner.timedOut,
        ambiguous: this.mapAmbiguous,
        idBase: this.idBase,
      },
      t,
      this.onMapSelect,
    );
    const rooms = this.renderRoomArea(t);
    return html`<ha-card>${renderStatusView(this.viewModel, t, { controls, map, mapBar, rooms })}</ha-card>`;
  }
}

if (!customElements.get("roborock-card")) {
  customElements.define("roborock-card", RoborockCard);
}
