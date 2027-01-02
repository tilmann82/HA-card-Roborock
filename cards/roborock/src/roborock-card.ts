import { html, LitElement, nothing, type PropertyValues } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { ActionRunner, START_TIMEOUT_MS } from "./action-runner";
import { AutoColumnController } from "./auto-column";
import { validateConfig } from "./config";
import { type ActionId, buildControls, type ControlsModel } from "./core/actions";
import {
  buildModePicker,
  type DefaultModeInput,
  type ModePicker,
  resolveDefaultMode,
} from "./core/default-mode";
import { buildDock, DOCK_ROLES, type DockModel, type DockRole, dockTiles } from "./core/dock";
import { endTimeOf, formatEndTime } from "./core/end-time";
import { parseFeatures } from "./core/features";
import { checkJobLength, encodeJob, type Job } from "./core/job-codec";
import { AREAS, frameMode, minColumns, planLayout } from "./core/layout";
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
import { OVERRIDE_WITHOUT_REGISTRY, type RoleResolution, resolveRoles } from "./core/roles";
import {
  type RepeatCount,
  type RoomSelection,
  retainExisting,
  startBlockReason,
  toggleRoom,
} from "./core/room-selection";
import { buildRoomList, type Room, type RoomListModel, selectedMap } from "./core/rooms";
import { expectsModeLine, type ModeLine, runModeLine } from "./core/run-mode";
import { isResultPhase } from "./core/run-reducer";
import { buildStartButton, type StartButtonModel, type StartLabel } from "./core/start-button";
import {
  buildFanSpeedChoice,
  buildMopIntensityChoice,
  governingMode,
  inRun,
  lockedByMode,
  PSEUDO_STRENGTH_OPTIONS,
  strengthLock,
  visibleStrengths,
} from "./core/strengths";
import { buildStatusViewModel, type StatusViewModel, textOf } from "./core/view-model";
import { DockSwitcher } from "./dock-switcher";
import "./editor";
import { mapEntityIds, toMapCandidates, toMapReading, toMapSelectReading } from "./ha/map-input";
import { toModeEntity } from "./ha/mode-input";
import { toRoleResolutionInput } from "./ha/role-input";
import {
  callFanSpeed,
  callHelperOption,
  callJobValue,
  callSegmentClean,
  callSelectOption,
  callSwitch,
  callVacuumAction,
} from "./ha/services";
import { isRegistryLoaded, statusEntityIds, toStatusReadings } from "./ha/status-input";
import { fill, type TextKey, type Translate, translator } from "./i18n";
import { JobReadback } from "./job-readback";
import { measureColumns } from "./layout-measure";
import { LoadingTimeout } from "./loading-timeout";
import { readAlpha } from "./map-pixels";
import { ModeStartRunner, type StartSource } from "./mode-start-runner";
import { RoomsLoader } from "./rooms-loader";
import { RunController } from "./run-controller";
import { SettingsDisclosure } from "./settings-disclosure";
import { MOP_START_FLUSH_TIMEOUT_MS, StrengthSender } from "./strength-sender";
import type { Hass, RoborockCardConfig } from "./types";
import { renderControls } from "./ui/controls-view";
import { renderDock } from "./ui/dock-view";
import { renderMapBar } from "./ui/map-select-view";
import { renderMap } from "./ui/map-view";
import { renderRooms } from "./ui/rooms-view";
import { type RunListState, renderRunList, runListLoading, runListName } from "./ui/run-list-view";
import { renderSettings, type StrengthView } from "./ui/settings-view";
import { type BannerContent, renderStatusView } from "./ui/status-view";
import { renderStopDialog } from "./ui/stop-dialog-view";
import { statusViewStyles } from "./ui/styles";

/** The job and the rooms for the waiting state after a start without selection. */
interface WholeHomePlan {
  job: Job;
  rooms: readonly Room[];
}

interface GridOptions {
  columns: number;
  min_columns: number;
  rows: "auto";
  min_rows: number;
}

/** What a strength choice (fan speed or mop intensity) is built from. */
interface StrengthInput {
  options: string[];
  available: boolean;
  /** Raw reason, mode before run; unavailable is derived from `available` (AC-229). */
  lock: "mode" | "run" | null;
}

/**
 * Only a sensor whose device_class is still unknown can later become the battery.
 * Coupled to the battery rule in core/roles.ts: when that rule changes, update this check too.
 */
function canBecomeBattery(entityId: string, state: Hass["states"][string] | undefined): boolean {
  return entityId.startsWith("sensor.") && typeof state?.attributes.device_class !== "string";
}

let cardCount = 0;

/** `grid_options.rows` of a raw card configuration (HA frame option, not part of the normalized config). */
function gridRows(config: unknown): unknown {
  if (typeof config !== "object" || config === null) return undefined;
  const options: unknown = (config as { grid_options?: unknown }).grid_options;
  return typeof options === "object" && options !== null
    ? (options as { rows?: unknown }).rows
    : undefined;
}

export class RoborockCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    layout: { attribute: false },
    _config: { state: true },
  };

  // `declare` verhindert, dass Klassenfelder die reaktiven Lit-Accessoren überschatten.
  declare hass?: Hass;
  /** Layout of the surrounding view, set by HA ("grid" in a section view; ADR 0008 Z-6). */
  declare layout?: string;
  declare _config?: RoborockCardConfig;
  /** `grid_options.rows` of the raw configuration is a number (fixed row count in a section view). */
  private gridRowsNumeric = false;

  setConfig(config: unknown): void {
    let next: RoborockCardConfig;
    try {
      next = validateConfig(config, this.hass?.language);
    } catch (error) {
      this.loadingTimeout.reset();
      throw error;
    }
    if (next.entity !== this._config?.entity) {
      this.actionRunner.reset();
      this.mapSelectRunner.reset();
      this.modeStart.cancel();
      this.jobReadback.cancel();
      this.invalidateStart();
      this.endMopStartFlush();
      this.discardSelection();
      this.fanSender.reset();
      this.mopSender.reset();
      this.fanInput = null;
      this.mopInput = null;
      this.stopDialogOpen = false;
      this.announcedRoom = undefined;
      this.runAnnouncement = "";
    }
    // Without the area "Bedienung" there is no stop dialog, also not one that is open (AC-266).
    if (!next.areas.controls) this.stopDialogOpen = false;
    // Without the area "Karte" the map frame is dropped: it starts as a first image later (ADR 0008, Z-8).
    if (!next.areas.map) {
      this.resetMapFrame();
      this.mapLoad = "pending";
      this.mapSrc = null;
    }
    this.gridRowsNumeric = typeof gridRows(config) === "number";
    this._config = next;
    this.dockSwitcher.reset();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observeWidth();
    // Updates requested while detached were dropped (see shouldUpdate); re-attaching renders once.
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopObservingWidth();
    // A call that was running no longer locks the Start button after re-attach.
    this.invalidateStart();
    this.endMopStartFlush();
  }

  /** Drops a pending start call and its locks; a late answer of that call changes nothing. */
  private invalidateStart(): void {
    this.startCall = null;
    this.controlStartCalling = false;
    this.starting = false;
    this.jobWriting = false;
    this.startRun = ++this.runSeq;
    this.wholeHomeRun = ++this.runSeq;
  }

  /** The panel of the settings area, if it is rendered (host of the disclosure). */
  settingsPanel(): HTMLElement | null {
    return this.shadowRoot?.querySelector<HTMLElement>(".rooms-settings-panel") ?? null;
  }

  getCardSize(): number {
    return 2;
  }

  static getStubConfig(hass?: Hass): Partial<RoborockCardConfig> {
    const registry = hass?.entities ?? {};
    const vacuum = Object.values(registry).find(
      (entry) => entry.entity_id.startsWith("vacuum.") && entry.platform === "roborock",
    );
    return vacuum ? { entity: vacuum.entity_id, show_job_mode: true } : { show_job_mode: true };
  }

  static getConfigElement(): HTMLElement {
    return document.createElement("roborock-card-editor");
  }

  /** Dashboard grid sizes (ADR 0006, decision 5). HA reads this on the class and on the instance. */
  static getGridOptions(): GridOptions {
    return { columns: 12, min_columns: 6, rows: "auto", min_rows: 2 };
  }

  getGridOptions(): GridOptions {
    const areas = this._config?.areas;
    return {
      ...RoborockCard.getGridOptions(),
      ...(areas ? { min_columns: minColumns(areas) } : {}),
    };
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
  /** Sets the default cleaning mode in front of a start and waits for the select (AC-113). */
  private readonly modeStart = new ModeStartRunner(this);
  /** Checks for 5 seconds that the job helper shows the written text (AC-118). */
  private readonly jobReadback = new JobReadback(this);
  private readonly roomsLoader = new RoomsLoader(this);
  /** Follows the cleaning run: history, live events and the plan of the job helper (AC-67 to AC-87). */
  private readonly runController = new RunController(this);
  /** Active room as last seen once the history was read; `undefined` until then (no announcement at load). */
  private announcedRoom: string | null | undefined;
  /** Text of the polite live region of the job area (AC-87). */
  private runAnnouncement = "";
  /** The dialog after a stopped room run is open (AC-119). */
  private stopDialogOpen = false;
  /** The active room changed: the next update scrolls its row into view. */
  private scrollActiveRow = false;
  /** Open state of the settings area; remembered per vacuum (AC-128 to AC-133). */
  private readonly settings = new SettingsDisclosure(this);
  /** Column width and reference height of "Automatisch" (ADR 0008 Z-7, AC-282, AC-283). */
  private readonly autoColumn = new AutoColumnController(this, {
    measure: () => measureColumns(this.renderRoot),
  });
  /** Sends the chosen fan speed one second after the last choice; a lost HA connection silently sends nothing (X-4). */
  private readonly fanSender = new StrengthSender(this, async (value) => {
    const { hass, _config: config } = this;
    if (!hass || !config || hass.connected === false) return;
    await callFanSpeed(hass, config.entity, value);
  });
  /** What the fan speed choice is built from; null when the choice does not exist (AC-194, AC-206). */
  private fanInput: StrengthInput | null = null;
  /** Sends the chosen mop intensity of the select, like the fan speed (X-4). */
  private readonly mopSender = new StrengthSender(this, async (value) => {
    const { hass } = this;
    const entityId = this.mopEntityId;
    if (!hass || entityId === null || hass.connected === false) return;
    await callSelectOption(hass, entityId, value);
  });
  /** What the mop intensity choice is built from; null when the choice does not exist (AC-196, AC-206). */
  private mopInput: StrengthInput | null = null;
  private mopEntityId: string | null = null;
  /** Switches the dock tiles; tracks pending and failed tiles per role (ADR 0006 Y-3). */
  private readonly dockSwitcher = new DockSwitcher(this, async (entityId, turnOn) => {
    const { hass } = this;
    if (hass) await callSwitch(hass, entityId, turnOn);
  });
  /** The dock tiles as last built and the model shown (null without any dock switch). */
  private dockInputs: ReturnType<typeof dockTiles> = [];
  private dock: DockModel | null = null;
  /** The choice that had the focus before the update (AC-209). */
  private focusedStrengthBeforeUpdate: Element | null = null;
  private readonly idBase = `map-bar-${++cardCount}`;
  private readonly roomsIdBase = `rooms-${cardCount}`;
  private rooms: RoomListModel = { visible: false, state: "empty", rooms: [] };
  /** The last settled state and its rooms; a reload keeps showing them until the answer arrives. */
  private roomsSettled: Pick<RoomListModel, "state" | "rooms"> = { state: "empty", rooms: [] };
  /** Chosen segment ids (a set; sent ascending), repeats and the state of the start call (AC-36 to AC-41). */
  private selection: RoomSelection = [];
  private repeat: RepeatCount = 1;
  private starting = false;
  /** A pending mop intensity is being sent before the start command (AC-230). */
  private mopStartFlush = false;
  private flushGeneration = 0;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  /** The service call of the control start is in flight (locks the room start, AC-127). */
  private controlStartCalling = false;
  /** The start service call that has not returned yet (identified by its run). */
  private startCall: { kind: "rooms" | "controls"; run: number; running: boolean } | null = null;
  private startFailed = false;
  /** The label of the last press; the button keeps it while the start waits (AC-189). */
  private frozenLabel: StartLabel | null = null;
  /** Status sensor value read at the tap of the start (status_before of the launch, Y-1). */
  private statusAtTap: string | null = null;
  /** Source of unique start ids; the two counters below hold the id of the live start of each kind. */
  private runSeq = 0;
  /** Live room start; every map change discards it. */
  private startRun = 0;
  /** Live whole-home start; only a new entity (or a detached card) discards it (ADR 0006 W-3). */
  private wholeHomeRun = 0;
  /** The start that wrote the job helper last; only it may empty the helper again. */
  private jobWriter = 0;
  /** The job helper is being written: the start waits and both start buttons are locked (AC-113). */
  private jobWriting = false;
  /** Why the job was not shared (AC-64, AC-66, AC-118), or why the start was cancelled (AC-127). */
  private roomsHint: TextKey | null = null;
  /** Same for the start of the controls (plan "whole home"). */
  private controlsHint: TextKey | null = null;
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
  private modeSelectId: string | null = null;
  private modePicker: ModePicker = { kind: "hidden", value: null, options: [], value_valid: false };
  private modeLabels: Record<string, string> = {};
  private modeHelperState: string | null = null;
  /** The last change of the helper through the picker failed (AC-121). */
  private modeChangeFailed = false;
  private modeChangeRun = 0;
  private vacuumState: string | null = null;
  private focusedControlBeforeUpdate: HTMLButtonElement | null = null;
  private rowTopsBeforeUpdate: Map<string, number> | null = null;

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
    const batteryCandidates = Object.values(hass.entities ?? {})
      .filter(
        (entry) =>
          deviceId &&
          entry.device_id === deviceId &&
          !assigned.has(entry.entity_id) &&
          canBecomeBattery(entry.entity_id, hass.states[entry.entity_id]),
      )
      .map((entry) => entry.entity_id);
    // An override without registry entry counts once its state exists (OVERRIDE_WITHOUT_REGISTRY).
    const unregisteredOverrides = OVERRIDE_WITHOUT_REGISTRY.map((role) => config.entities?.[role]);
    const watched = [...batteryCandidates, ...unregisteredOverrides]
      .filter((id): id is string => id !== undefined)
      .map((id) => [id, hass.states[id]] as const);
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
    if (changed.has("hass")) this.dockSwitcher.sync({ connected: this.hass?.connected });
    // A detached card renders nothing (e.g. the resets of the controllers in disconnectedCallback);
    // connectedCallback requests the update again.
    if (!this.isConnected) return false;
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
    const modeAndMopIds = [
      resolution.roles.cleaning_mode,
      resolution.roles.mop_intensity,
      resolution.roles.mop_mode,
      config.cleaning_mode_helper ?? null,
    ];
    const ids = [
      ...statusEntityIds(resolution, config.entity),
      ...mapEntityIds(resolution),
      ...modeAndMopIds.filter((id): id is string => id !== null),
      ...[this.endSensorId(next, config)].filter((id): id is string => id !== null),
      ...(config.job_helper === undefined ? [] : [config.job_helper]),
      ...DOCK_ROLES.map((role) => config.entities?.[role] ?? resolution.roles[role]).filter(
        (id): id is string => id !== null && id !== undefined,
      ),
    ];
    return ids.some((id) => previous.states[id] !== next.states[id]);
  }

  /**
   * The focused element inside the shadow root. The body check is needed only because happy-dom
   * throws on `shadowRoot.activeElement` for a card that was removed from the document.
   */
  private activeElementInside(): Element | null {
    const { ownerDocument } = this;
    if (ownerDocument.activeElement === ownerDocument.body) return null;
    return this.shadowRoot?.activeElement ?? null;
  }

  /** The control button that has keyboard focus right now (inside the shadow root), if any. */
  private focusedControl(): HTMLButtonElement | null {
    const active = this.activeElementInside();
    return active instanceof HTMLButtonElement && active.closest(".controls") ? active : null;
  }

  /** The dialog element exists only while it is open; it is shown modally when it appears (AC-119). */
  private stopDialog(): HTMLDialogElement | null {
    return this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.stop-dialog") ?? null;
  }

  /** Opens the freshly rendered dialog; the initial focus is "Zum Dock" (AC-119). */
  private syncStopDialog(): void {
    const dialog = this.stopDialog();
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-initial]")?.focus();
  }

  /** Keeps the active row of an internally scrolling list in view without scrolling the page. */
  private keepActiveRowVisible(): void {
    const list = this.shadowRoot?.querySelector<HTMLElement>(".job-list");
    const row = list?.querySelector<HTMLElement>('.job-row[data-status="running"]');
    if (!list || !row || list.scrollHeight <= list.clientHeight) return;
    const bottom = row.offsetTop + row.offsetHeight;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }

  protected override updated(): void {
    this.observeWidth();
    this.autoColumn.sync({
      active: this.autoColumnActive(),
      target: this.shadowRoot?.querySelector("ha-card") ?? null,
      imageKey: this.frame.imageKey,
      raw: this.frame.raw,
      fixed: this.fixedHeight(),
    });
    this.syncStopDialog();
    if (this.scrollActiveRow) {
      this.scrollActiveRow = false;
      this.keepActiveRowVisible();
    }
    if (this.rowTopsBeforeUpdate !== null) {
      this.animateRows(this.rowTopsBeforeUpdate);
      this.rowTopsBeforeUpdate = null;
    }
    // An invalid default shows no option (no placeholder option: the options stay exactly the valid ones).
    const invalid = this.shadowRoot?.querySelector<HTMLSelectElement>(
      ".rooms-mode select[data-invalid]",
    );
    if (invalid) invalid.selectedIndex = -1;
    this.restoreStrengthFocus();
    const previous = this.focusedControlBeforeUpdate;
    this.focusedControlBeforeUpdate = null;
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

  /** A choice the mode removed took its focus along: it moves to the mode select, else the toggle (AC-209). */
  private restoreStrengthFocus(): void {
    const lost = this.focusedStrengthBeforeUpdate;
    this.focusedStrengthBeforeUpdate = null;
    if (!lost || lost.isConnected) return;
    const root = this.shadowRoot;
    (
      root?.querySelector<HTMLElement>(".rooms-mode select") ??
      root?.querySelector<HTMLElement>(".rooms-settings-toggle")
    )?.focus();
  }

  protected override willUpdate(): void {
    const active = this.activeElementInside();
    // The focus mark of a strength choice is tracked via `.settings-fan, .settings-mop` (ADR X-3 named
    // `data-choice`); both select the same elements.
    this.focusedStrengthBeforeUpdate = active?.closest(".settings-fan, .settings-mop")
      ? active
      : null;
    this.focusedControlBeforeUpdate = this.focusedControl();
    this.rowTopsBeforeUpdate = this.rowTops();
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
    this.releaseUnansweredStart();
    this.updateMapBar(hass, config, resolution);
    this.settings.sync(config.entity);
    this.updateRooms(hass, config.entity, vacuum?.attributes.supported_features);
    this.updateDefaultMode(hass, config, resolution);
    this.updateStrengths(hass, config, resolution);
    if (config.job_helper !== undefined) {
      this.jobReadback.observe(hass?.states[config.job_helper]?.state);
    }
    this.updateRun(hass, config, resolution);
    this.releaseAliveStart();
    this.dockInputs = dockTiles({
      roles: resolution.roles,
      overrides: config.entities ?? {},
      states: hass?.states ?? {},
    });
    this.dock = buildDock({
      tiles: this.dockInputs,
      vacuum_state: this.vacuumState,
      pending: this.dockSwitcher.pendingRoles,
      failed: this.dockSwitcher.failedRoles,
    });
    this.controls = buildControls({
      supported_features: vacuum?.attributes.supported_features,
      state: this.vacuumState,
      start_expected: this.startExpected,
    });
  }

  /** State of the status sensor now, or null without a sensor or entity. */
  private statusValue(): string | null {
    const { hass, _config: config } = this;
    if (!hass || !config) return null;
    const id = this.resolution(hass, config).roles.status;
    return id === null ? null : (hass.states[id]?.state ?? null);
  }

  /**
   * The job area reserves the line of the dock note (AC-243, AC-269): the status sensor is known and the
   * run is running; in the result only while the vacuum is still `docked`.
   */
  private reserveNote(): boolean {
    const status = this.statusValue();
    if (status === null || status === "unavailable" || status === "unknown") return false;
    const { phase } = this.runController.view;
    return phase === "running" || (isResultPhase(phase) && this.vacuumState === "docked");
  }

  /** The mode line of the run; null when the option is off or nothing can be determined (AC-288, AC-309). */
  private modeLine(): ModeLine | null {
    const { hass, _config: config } = this;
    const { mode } = this.runController.view;
    if (!hass || !config?.show_job_mode || mode === null) return null;
    const select = this.modeSelectId === null ? undefined : hass.states[this.modeSelectId];
    const label =
      select && mode.mode !== null ? hass.formatEntityState?.(select, mode.mode) || null : null;
    return runModeLine(mode, label, hass.language);
  }

  /** The skeleton reserves the mode line when the option is on and a mode source exists (AC-301). */
  private reserveModeLine(): boolean {
    const { hass, _config: config } = this;
    if (!hass || !config?.show_job_mode) return false;
    const { roles } = this.resolution(hass, config);
    return expectsModeLine({
      mode: roles.cleaning_mode !== null,
      fan_speed: false,
      mop_mode: roles.mop_mode !== null,
      mop_intensity: roles.mop_intensity !== null,
    });
  }

  /** The start is under way (sign of life) while the run has not begun yet (Y-1, AC-224). */
  private get startExpected(): boolean {
    const { phase, start_alive } = this.runController.view;
    return phase === "starting" && start_alive;
  }

  /**
   * A sign of life ends the wait of the start button and frees the locks, so that Pause, Stop and Dock
   * and the room chips work while the vacuum still says `docked` (AC-224, AC-225).
   */
  private releaseAliveStart(): void {
    if (!this.startExpected) return;
    this.actionRunner.release("start");
    this.starting = false;
    this.controlStartCalling = false;
  }

  /** Feeds the fan speed and mop intensity senders (AC-194, AC-196, AC-206). */
  private updateStrengths(
    hass: Hass | undefined,
    config: RoborockCardConfig,
    resolution: RoleResolution,
  ): void {
    const attributes = hass?.states[config.entity]?.attributes;
    const mode = governingMode({
      ...this.modeInput(hass, config),
      vacuum_state: this.vacuumState,
    });
    const visible = visibleStrengths(mode);
    const locked = lockedByMode(mode);
    // A run: the robot reports it or the card expects its own start (AC-228).
    const running = inRun({
      vacuum_state: this.vacuumState,
      start_expected: this.startWaiting || this.startExpected,
    });
    const real = (list: unknown): string[] =>
      Array.isArray(list)
        ? list.filter(
            (option): option is string =>
              typeof option === "string" && !PSEUDO_STRENGTH_OPTIONS.includes(option),
          )
        : [];

    const fanOptions = parseFeatures(attributes?.supported_features).fan_speed
      ? real(attributes?.fan_speed_list)
      : [];
    const fanSpeed = attributes?.fan_speed;
    this.fanInput = this.feedStrength(this.fanSender, this.fanInput, {
      exists:
        visible.fan &&
        buildFanSpeedChoice({ options: fanOptions, value: null }, undefined) !== null,
      options: fanOptions,
      available: this.vacuumState !== "unavailable" && this.vacuumState !== "unknown",
      // The fan speed stays adjustable during a run (AC-231).
      lock: locked ? "mode" : null,
      device: typeof fanSpeed === "string" ? fanSpeed : null,
    });

    const mopEntityId = resolution.roles.mop_intensity;
    if (mopEntityId !== this.mopEntityId) {
      // A different mop entity (override or resolver): a pending value must not reach the new one.
      this.mopSender.reset();
      this.mopInput = null;
    }
    this.mopEntityId = mopEntityId;
    const mop = mopEntityId === null ? undefined : hass?.states[mopEntityId];
    const mopOptions = real(mop?.attributes.options);
    const mopAvailable =
      mop !== undefined && mop.state !== "unavailable" && mop.state !== "unknown";
    this.mopInput = this.feedStrength(this.mopSender, this.mopInput, {
      exists:
        mop !== undefined &&
        visible.mop &&
        buildMopIntensityChoice({ options: mopOptions, value: null }, undefined) !== null,
      options: mopOptions,
      available: mopAvailable,
      lock: locked ? "mode" : running ? "run" : null,
      device: mopAvailable ? mop.state : null,
    });
  }

  /** Syncs one sender; a choice the mode or the device hides sends its pending value at once (AC-215). */
  private feedStrength(
    sender: StrengthSender,
    previous: StrengthInput | null,
    next: StrengthInput & { exists: boolean; device: string | null },
  ): StrengthInput | null {
    const { exists, device, ...input } = next;
    if (!exists && previous !== null) {
      if (input.available) sender.flush(true);
      sender.clearError();
    }
    if (exists && previous === null) sender.clearError();
    sender.sync({
      device,
      ...input,
      options: exists ? input.options : [],
      lock: exists ? input.lock : null,
    });
    return exists ? input : null;
  }

  /** Feeds the run controller and derives the announcement of the active room (AC-87). */
  private updateRun(
    hass: Hass | undefined,
    config: RoborockCardConfig,
    resolution: RoleResolution,
  ): void {
    const { roomsLoader, runController } = this;
    runController.sync(hass, {
      vacuum: config.entity,
      current_room: resolution.roles.current_room,
      status: resolution.roles.status,
      error: resolution.roles.error,
      selected_map: resolution.roles.selected_map,
      job_helper: config.job_helper ?? null,
      cleaning_mode: resolution.roles.cleaning_mode,
      mop_mode: resolution.roles.mop_mode,
      mop_intensity: resolution.roles.mop_intensity,
      maps: roomsLoader.load.status === "loaded" ? (roomsLoader.load.maps ?? null) : null,
      maps_loading: roomsLoader.load.status === "loading",
    });
    // A robot that moved on (start from the app) takes the question away.
    if (this.vacuumState !== "idle") this.stopDialogOpen = false;
    if (runController.history === "loading") {
      this.announcedRoom = undefined;
      return;
    }
    const current = runController.view.current;
    if (this.announcedRoom !== undefined && current !== this.announcedRoom && current !== null) {
      this.runAnnouncement = fill(translator(hass?.language)("job_active_announce"), {
        room: current,
      });
      this.scrollActiveRow = true;
    }
    this.announcedRoom = current;
  }

  private modeInput(hass: Hass | undefined, config: RoborockCardConfig): DefaultModeInput {
    return {
      helper_configured: config.cleaning_mode_helper !== undefined,
      helper: toModeEntity(hass, config.cleaning_mode_helper ?? null),
      select: toModeEntity(hass, this.modeSelectId),
    };
  }

  /** Derives the picker; a select that now shows the awaited mode releases the waiting start (AC-113). */
  private updateDefaultMode(
    hass: Hass | undefined,
    config: RoborockCardConfig,
    resolution: RoleResolution,
  ): void {
    this.modeSelectId = resolution.roles.cleaning_mode;
    const input = this.modeInput(hass, config);
    this.modePicker = buildModePicker(input);
    const stateObj = this.modeSelectId === null ? undefined : hass?.states[this.modeSelectId];
    this.modeLabels = Object.fromEntries(
      this.modePicker.options.map((option) => [
        option,
        (stateObj && hass?.formatEntityState?.(stateObj, option)) || option,
      ]),
    );
    const helperState = input.helper?.state ?? null;
    if (helperState !== this.modeHelperState) {
      this.modeHelperState = helperState;
      this.modeChangeFailed = false;
    }
    this.modeStart.confirm(input.select?.state ?? null, this.vacuumState);
  }

  /** Runs the default-mode step (if a helper is configured) and then `launch` (AC-113 to AC-116). */
  private startWithDefaultMode(source: StartSource, launch: () => void): void {
    const { hass, _config: config } = this;
    if (!hass || !config) return;
    const selectId = this.modeSelectId;
    this.modeStart.begin(
      source,
      resolveDefaultMode(this.modeInput(hass, config)),
      (mode) =>
        selectId === null
          ? Promise.reject(new Error("select of the cleaning mode not found"))
          : callSelectOption(hass, selectId, mode),
      launch,
    );
  }

  private modeStartError(source: StartSource, t: Translate): string | null {
    const error = this.modeStart.error;
    if (error === null || error.source !== source) return null;
    switch (error.reason) {
      case "value_invalid":
        return fill(t("mode_invalid_error"), { value: error.value });
      case "not_ready":
        return t("mode_not_ready_error");
      case "set_failed":
        return t("mode_set_error");
    }
  }

  /**
   * A start waits: for the cleaning mode, the job helper, its service call or the robot's state
   * change (AC-189). Ends with the state change, a failure, the 90 s limit, a release or a reset.
   */
  private get startWaiting(): boolean {
    return this.startLocked || this.actionRunner.pending === "start";
  }

  /** The stages before the service call: the spinner ends with the 90 s limit, the lock stays (AC-189). */
  private get startPreparing(): boolean {
    return this.modeStart.pending !== null || this.jobWriting;
  }

  /**
   * The robot reported the run (cleaning or paused) and left it again while the start service call
   * has not returned: free the locks and invalidate the call, so a late answer changes nothing. Until
   * then, also after the 90 s limit, the button stays locked (AC-189).
   */
  private releaseUnansweredStart(): void {
    const call = this.startCall;
    if (call === null) return;
    if (this.vacuumState === "cleaning" || this.vacuumState === "paused") {
      call.running = true;
      return;
    }
    if (!call.running) return;
    // A reconnect gap (unavailable, unknown, missing) is not a left run.
    if (
      this.vacuumState === null ||
      this.vacuumState === "unavailable" ||
      this.vacuumState === "unknown"
    ) {
      return;
    }
    this.startCall = null;
    this.starting = false;
    this.controlStartCalling = false;
    if (call.kind === "rooms") this.startRun = ++this.runSeq;
    else this.wholeHomeRun = ++this.runSeq;
  }

  /** The robot reports a run: a late failure must not empty the helper of that job. */
  private get robotRunning(): boolean {
    return this.vacuumState === "cleaning" || this.vacuumState === "paused";
  }

  /** A start waits for the cleaning mode or the job helper: both start buttons are locked (AC-113). */
  private get startLocked(): boolean {
    return (
      this.mopStartFlush ||
      this.modeStart.pending !== null ||
      this.jobWriting ||
      this.starting ||
      this.controlStartCalling
    );
  }

  /**
   * Pause, Stop and Zum Dock are inert only while a start is being prepared and the robot has not
   * reported the run yet; once it cleans or pauses, the user must be able to stop it (AC-124, AC-127).
   */
  private get actionsLocked(): boolean {
    return this.startLocked && this.vacuumState !== "cleaning" && this.vacuumState !== "paused";
  }

  private readonly onModeChange = (option: string): void => {
    const { hass, _config: config } = this;
    if (!hass || !config?.cleaning_mode_helper) return;
    this.modeChangeFailed = false;
    const change = ++this.modeChangeRun;
    callHelperOption(hass, config.cleaning_mode_helper, option).catch(() => {
      // Only the newest change may report a failure.
      if (change !== this.modeChangeRun) return;
      this.modeChangeFailed = true;
      this.requestUpdate();
    });
    this.requestUpdate();
  };

  /** Loads the rooms of the selected map (once per vacuum and map) and derives the room list. */
  private updateRooms(hass: Hass | undefined, entityId: string, supportedFeatures: unknown): void {
    const { send_command } = parseFeatures(supportedFeatures);
    // An unavailable select keeps the last valid map: neither key nor room list change.
    const state = this.mapSelectState;
    if (state !== null && state !== "unavailable" && state !== "unknown") {
      if (this.roomsMapState !== null && state !== this.roomsMapState) {
        this.jobReadback.cancel();
        // A room call in flight no longer counts (AC-40): it must not keep the button waiting.
        if (this.starting) this.actionRunner.reset();
        this.discardSelection();
      }
      this.roomsMapState = state;
    }
    // A detached card may still run a queued update; it must not start a load.
    // The room names serve the job list and the room list: no get_maps without both areas (ADR 0008, Z-8).
    const needsRooms =
      this._config !== undefined && (this._config.areas.job || this._config.areas.controls);
    this.roomsLoader.sync(
      hass,
      entityId,
      send_command && this.isConnected && needsRooms,
      this.roomsMapState,
    );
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
      if (retained.length !== this.selection.length) {
        this.selection = retained;
      }
    }
  }

  /** Forgets the chosen rooms, the repeats and any start feedback; a running call no longer counts. */
  private discardSelection(): void {
    this.selection = [];
    this.repeat = 1;
    // A running whole-home write keeps its lock; only a room start's write is dropped (AC-113).
    if (!(this.jobWriting && this.jobWriter === this.wholeHomeRun)) {
      this.starting = false;
      this.jobWriting = false;
    }
    this.startFailed = false;
    this.roomsHint = null;
    this.startRun = ++this.runSeq;
    if (this.modeStart.pending === "rooms") this.modeStart.cancel();
    this.modeStart.clearError("rooms");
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
      this.resetMapFrame();
    }
  }

  private resetMapFrame(): void {
    this.frame = nextFrame(this.frame, { type: "reset" });
    this.crop = null;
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
    // No race with a start in preparation (AC-189).
    if (action !== "start" && this.actionsLocked) return;
    this.modeStart.clearError("controls");
    this.controlsHint = null;
    this.actionRunner.trigger(action, this.vacuumState, async () => {
      await callVacuumAction(hass, config.entity, action);
      if (action === "stop" || action === "return_home") this.runController.endFromCard();
    });
  };

  /** The rooms the start button counts: none without a loaded room list (AC-191). */
  private get chosenRooms(): number {
    const shown = this.roomsLoader.reloading ? this.roomsSettled : this.rooms;
    return shown.state === "rooms" ? this.selection.length : 0;
  }

  /** The one start button (X-1); null without START support (AC-12). */
  private get startModel(): StartButtonModel | null {
    const start = this.controls?.actions.some((a) => a.id === "start") ?? false;
    return start
      ? buildStartButton({
          selected: this.chosenRooms,
          state: this.vacuumState,
          start,
          waiting: this.startWaiting,
          expected: this.startExpected,
          frozen_label: this.frozenLabel,
        })
      : null;
  }

  /** The one start button: the intent of the matrix decides which start runs (AC-185 to AC-187). */
  private readonly onStart = (): void => {
    if (!this.mopSender.hasPending || !this.idleForStart() || this.startModel?.intent == null) {
      this.dispatchStart();
      return;
    }
    // A pending mop intensity reaches the robot before the start command (AC-230), at most 5 s.
    this.frozenLabel = this.startModel?.label ?? null;
    this.clearStartMessages();
    const flushing = this.mopSender.flushNow();
    const generation = ++this.flushGeneration;
    const finish = (): void => {
      if (generation !== this.flushGeneration) return;
      this.endMopStartFlush();
      this.dispatchStart();
    };
    this.mopStartFlush = true;
    this.flushTimer = setTimeout(finish, MOP_START_FLUSH_TIMEOUT_MS);
    this.requestUpdate();
    void flushing.then(finish);
  };

  /** Ends an open mop flush; its late return starts nothing. */
  private endMopStartFlush(): void {
    this.flushGeneration++;
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (this.mopStartFlush) {
      this.mopStartFlush = false;
      this.requestUpdate();
    }
  }

  private dispatchStart(): void {
    const { hass, _config: config } = this;
    const model = this.startModel;
    const intent = model?.intent ?? null;
    if (!hass || !config || model === null || intent === null || !this.idleForStart()) return;
    this.frozenLabel = model.label;
    this.clearStartMessages();
    switch (intent) {
      case "rooms":
        this.startRooms();
        return;
      case "whole_home":
        if (this.stopDialogRequired()) {
          // The robot does not resume a stopped room run: ask first (AC-119, AC-190).
          this.stopDialogOpen = true;
          this.requestUpdate();
        } else {
          this.startWholeHome();
        }
        return;
      case "resume":
      case "plain":
        // Neither resuming nor a plain start touches the cleaning mode or the plan (AC-116, AC-91).
        this.actionRunner.trigger(
          "start",
          this.vacuumState,
          () => callVacuumAction(hass, config.entity, "start"),
          START_TIMEOUT_MS,
        );
    }
  }

  /** A new start leaves no hint or failure of an earlier start behind (AC-64, AC-114, AC-192). */
  private clearStartMessages(): void {
    this.startFailed = false;
    this.controlsHint = null;
    this.roomsHint = null;
    this.modeStart.clearError("controls");
    this.modeStart.clearError("rooms");
  }

  private stopDialogRequired(): boolean {
    const { phase, has_plan, whole_home } = this.runController.view;
    return this.vacuumState === "idle" && phase === "aborted" && has_plan && !whole_home;
  }

  /** No start waits for the mode, the job helper or an answer of the robot. */
  private idleForStart(): boolean {
    return !this.startLocked && this.actionRunner.pending === null;
  }

  /** Start with the default mode (AC-113, AC-116). */
  private startWholeHome(): void {
    const { hass, _config: config } = this;
    if (!hass || !config || !this.idleForStart()) return;
    const run = ++this.runSeq;
    this.wholeHomeRun = run;
    this.statusAtTap = this.statusValue();
    this.controlsHint = null;
    this.jobReadback.cancel();
    this.startWithDefaultMode("controls", () => this.launchWholeHome(run));
  }

  /** The plan "whole home": all rooms of the selected map, shared through the helper (AC-167). */
  private launchWholeHome(run: number): void {
    const { hass, _config: config } = this;
    if (!hass || !config || run !== this.wholeHomeRun) return;
    const map = selectedMap(this.roomsLoader.load.maps ?? [], this.roomsMapState);
    const rooms = map?.rooms ?? [];
    const send = (helperId: string | null, plan: WholeHomePlan | null) =>
      this.sendWholeHomeStart(run, hass, config.entity, helperId, plan);
    if (map === undefined || rooms.length === 0) {
      send(null, null);
      return;
    }
    const job: Job = {
      map_flag: map.flag,
      started_at: Math.floor(Date.now() / 1000),
      repeat: 1,
      segments: rooms.map((room) => room.id).sort((a, b) => a - b),
      whole_home: true,
    };
    this.shareJob(
      run,
      hass,
      config.job_helper,
      job,
      (hint) => {
        this.controlsHint = hint;
      },
      (helperId) => send(helperId, { job, rooms }),
    );
  }

  /** vacuum.start once; only after its success the run view waits for the robot (AC-169). */
  private sendWholeHomeStart(
    run: number,
    hass: Hass,
    entityId: string,
    helperId: string | null,
    plan: WholeHomePlan | null,
  ): void {
    const statusBefore = this.statusAtTap;
    this.actionRunner.trigger(
      "start",
      this.vacuumState,
      async () => {
        this.controlStartCalling = true;
        this.startCall = { kind: "controls", run, running: false };
        try {
          await callVacuumAction(hass, entityId, "start");
        } catch (error) {
          if (helperId !== null && !this.robotRunning) this.releaseJob(run, hass, helperId);
          throw error;
        } finally {
          // A call released earlier must not unlock a newer start.
          if (this.startCall === null || this.startCall.run === run) {
            this.startCall = null;
            this.controlStartCalling = false;
          }
          this.requestUpdate();
        }
        if (run !== this.wholeHomeRun) return;
        // Without a shared job the plan only serves the local display (AC-168); without rooms: AC-172.
        if (plan === null) this.runController.launch(null, [], statusBefore);
        else this.runController.launch(plan.job, plan.rooms, statusBefore);
      },
      START_TIMEOUT_MS,
    );
  }

  /** Closes the stop dialog without a command and hands the focus back to the Start button. */
  private readonly onStopDialogDismiss = (): void => {
    this.stopDialogOpen = false;
    this.stopDialog()?.close();
    this.shadowRoot?.querySelector<HTMLElement>(".controls button.primary")?.focus();
    this.requestUpdate();
  };

  private readonly onStopDialogStartAll = (): void => {
    this.onStopDialogDismiss();
    this.frozenLabel = { kind: "all" };
    this.clearStartMessages();
    this.startWholeHome();
  };

  private readonly onStopDialogDock = (): void => {
    const { hass, _config: config } = this;
    this.onStopDialogDismiss();
    this.controlsHint = null;
    if (!hass || !config || this.actionsLocked) return;
    this.actionRunner.trigger("return_home", this.vacuumState, async () => {
      await callVacuumAction(hass, config.entity, "return_home");
      this.runController.endFromCard();
    });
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
  private changeSelection(selection: RoomSelection): void {
    this.selection = selection;
    if (this.startFailed && this.actionRunner.failed === "start") this.actionRunner.reset();
    this.startFailed = false;
    this.roomsHint = null;
    this.modeStart.clearError("rooms");
    this.requestUpdate();
  }

  private readonly onRoomToggle = (id: number): void => {
    if (this.startWaiting) return;
    this.changeSelection(toggleRoom(this.selection, id));
  };

  private readonly onDockToggle = (role: DockRole): void => {
    const tile = this.dockInputs.find((input) => input.role === role);
    if (tile) void this.dockSwitcher.toggle(role, tile.entity_id, tile.state);
  };

  private readonly onRepeat = (repeat: RepeatCount): void => {
    if (this.startWaiting) return;
    this.repeat = repeat;
    this.requestUpdate();
  };

  private startRooms(): void {
    const run = ++this.runSeq;
    this.startRun = run;
    this.statusAtTap = this.statusValue();
    this.startFailed = false;
    this.roomsHint = null;
    this.jobReadback.cancel();
    this.startWithDefaultMode("rooms", () => this.launchRoomsStart(run));
    this.requestUpdate();
  }

  /** The plan of the chosen rooms for the job helper; the start time is the moment of the call. */
  private currentJob(): Job {
    const map = selectedMap(this.roomsLoader.load.maps ?? [], this.roomsMapState);
    return {
      // Without a selected map (practically unreachable: rooms need one) the flag falls back to 0.
      map_flag: map?.flag ?? 0,
      started_at: Math.floor(Date.now() / 1000),
      repeat: this.repeat,
      segments: this.selection,
    };
  }

  /**
   * Shares the job through the helper (if configured) and sends the room start. A start discarded in
   * the meantime (map change, new entity, removed card) sends nothing. A job that cannot be shared
   * never blocks the start: it only leaves a hint (AC-64, AC-66, AC-118).
   */
  private launchRoomsStart(run: number): void {
    const { hass, _config: config, selection, repeat } = this;
    if (!hass || !config || run !== this.startRun) return;
    this.starting = true;
    const job = this.currentJob();
    this.shareJob(
      run,
      hass,
      config.job_helper,
      job,
      (hint) => {
        this.roomsHint = hint;
      },
      (helperId) => this.sendRoomsStart(run, hass, config.entity, selection, repeat, helperId, job),
    );
  }

  /**
   * Shared step of both starts: writes the job into the helper and then calls `send` (with the helper id
   * when the job was written, otherwise with null). `setHint` receives why a job was not shared or the
   * start was cancelled.
   */
  private shareJob(
    run: number,
    hass: Hass,
    helperId: string | undefined,
    job: Job,
    setHint: (hint: TextKey | null) => void,
    send: (helperId: string | null) => void,
  ): void {
    if (helperId === undefined) {
      send(null);
      return;
    }
    const helper = hass.states[helperId];
    const text = encodeJob(job);
    if (text === null || !helper || helper.state === "unavailable" || helper.state === "unknown") {
      setHint("job_not_shared");
      send(null);
    } else if (!checkJobLength(text, helper.attributes.max).ok) {
      setHint("job_too_long");
      send(null);
    } else {
      this.jobWriting = true;
      this.jobWriter = run;
      this.requestUpdate();
      callJobValue(hass, helperId, text).then(
        () => this.afterJobWrite(run, hass, helperId, text, setHint, send),
        () => {
          if (this.abandoned(run)) return;
          this.jobWriting = false;
          // A rejected write may not have reached the helper; a blocked robot must not start (AC-127).
          if (startBlockReason(this.vacuumState) !== null) {
            this.starting = false;
            setHint("mode_not_ready_error");
            this.requestUpdate();
            return;
          }
          setHint("job_not_shared");
          send(null);
        },
      );
    }
  }

  /** Empties the helper and stops the read-back, unless a newer start has taken the helper over. */
  private releaseJob(run: number, hass: Hass, helperId: string): void {
    if (this.jobWriter !== run) return;
    this.jobReadback.cancel();
    this.clearJob(hass, helperId);
  }

  /** True when the start was discarded or the card removed; the latter releases the buttons. */
  private abandoned(run: number): boolean {
    if (run !== this.startRun && run !== this.wholeHomeRun) return true;
    if (this.isConnected) return false;
    this.starting = false;
    this.jobWriting = false;
    return true;
  }

  /** The write landed: check that the start is still wanted, then send it and watch the helper. */
  private afterJobWrite(
    run: number,
    hass: Hass,
    helperId: string,
    text: string,
    setHint: (hint: TextKey | null) => void,
    send: (helperId: string | null) => void,
  ): void {
    if (this.abandoned(run)) {
      this.releaseJob(run, hass, helperId);
      return;
    }
    this.jobWriting = false;
    if (startBlockReason(this.vacuumState) !== null) {
      this.starting = false;
      setHint("mode_not_ready_error");
      this.releaseJob(run, hass, helperId);
      this.requestUpdate();
      return;
    }
    this.jobReadback.watch(text, this.hass?.states[helperId]?.state, () => {
      setHint("job_not_shared");
      this.requestUpdate();
    });
    send(helperId);
  }

  /** Empties the job helper so that no run takes over a plan that was not started (AC-117); best effort. */
  private clearJob(hass: Hass, helperId: string): void {
    callJobValue(hass, helperId, "").catch(() => undefined);
  }

  /** `helperId` is set when a job was written for this start. */
  private sendRoomsStart(
    run: number,
    hass: Hass,
    entityId: string,
    selection: RoomSelection,
    repeat: RepeatCount,
    helperId: string | null,
    job: Job,
  ): void {
    const statusBefore = this.statusAtTap;
    // Like the whole-home start, the last step runs through the ActionRunner: the button waits for the
    // robot's state change, at most START_TIMEOUT_MS (X-1, AC-181, AC-189).
    this.actionRunner.trigger(
      "start",
      this.vacuumState,
      async () => {
        this.startCall = { kind: "rooms", run, running: false };
        try {
          await callSegmentClean(hass, entityId, selection, repeat);
          if (this.startCall?.run === run) this.startCall = null;
        } catch (error) {
          if (this.startCall?.run === run) this.startCall = null;
          if (helperId !== null && !this.robotRunning) this.releaseJob(run, hass, helperId);
          if (run === this.startRun) {
            this.starting = false;
            this.startFailed = true;
            this.roomsHint = null;
          }
          this.requestUpdate();
          throw error;
        }
        if (run !== this.startRun) return;
        // Only after the successful call: the run view waits for the robot (AC-166).
        const map = selectedMap(this.roomsLoader.load.maps ?? [], this.roomsMapState);
        this.runController.launch(helperId === null ? null : job, map?.rooms ?? [], statusBefore);
        // The selection is over, the hint on the job stays.
        const hint = this.roomsHint;
        this.discardSelection();
        this.roomsHint = hint;
        this.requestUpdate();
      },
      START_TIMEOUT_MS,
    );
  }

  /** What the room area shows: during a reload the last settled state stays. */
  private shownRooms(): Pick<RoomListModel, "state" | "rooms"> {
    return this.roomsLoader.reloading ? this.roomsSettled : this.rooms;
  }

  private renderRoomArea(t: Translate) {
    if (!this.rooms.visible) return undefined;
    const reloading = this.roomsLoader.reloading;
    const shown = this.shownRooms();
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
        starting: this.startWaiting,
      },
      t,
      { onReload: this.onRoomsReload, onToggle: this.onRoomToggle },
    );
  }

  /** A strength choice with the value its sender shows; null when it does not exist. */
  private strengthView(
    input: StrengthInput | null,
    sender: StrengthSender,
    build: typeof buildFanSpeedChoice,
  ): StrengthView | null {
    if (input === null) return null;
    const choice = build({ options: input.options, value: sender.shown }, this.hass?.language);
    return choice === null
      ? null
      : {
          choice,
          lock: strengthLock({
            unavailable: !input.available,
            mode_locked: input.lock === "mode",
            in_run: input.lock === "run",
          }),
          failed: sender.error,
        };
  }

  /** The settings area below the room area, independent of the room list (AC-217). */
  private renderSettingsArea(t: Translate) {
    return renderSettings(
      {
        idBase: this.roomsIdBase,
        roomsShown: this.rooms.visible && this.shownRooms().state === "rooms",
        repeat: this.repeat,
        noRoomChosen: this.selection.length === 0,
        locked: this.startWaiting,
        mode: {
          picker: this.modePicker,
          labels: this.modeLabels,
          changeFailed: this.modeChangeFailed,
        },
        fan: this.strengthView(this.fanInput, this.fanSender, buildFanSpeedChoice),
        mop: this.strengthView(this.mopInput, this.mopSender, buildMopIntensityChoice),
        settings: this.settings.view,
      },
      t,
      {
        onRepeat: this.onRepeat,
        onModeChange: this.onModeChange,
        onFanSpeed: (value) => this.fanSender.choose(value),
        onMopIntensity: (value) => this.mopSender.choose(value),
        onSettingsToggle: () => {
          // Closing the area sends pending strengths at once (AC-215).
          if (this.settings.view.open) {
            this.fanSender.flush();
            this.mopSender.flush();
          }
          this.settings.toggle();
        },
      },
    );
  }

  protected override render() {
    if (!this._config || !this.viewModel) return nothing;
    const t = translator(this.hass?.language);
    const showControls = this.viewModel.kind === "ready" || this.viewModel.kind === "unavailable";
    const startHint = this.controlsHint ?? this.roomsHint;
    const controls =
      showControls && this.controls
        ? renderControls(
            this.controls,
            {
              pending: this.actionRunner.pending ?? (this.startPreparing ? "start" : null),
              // A failed room call has its own message with "Reload" (AC-117, AC-192).
              failed: this.startFailed ? null : this.actionRunner.failed,
              timedOut: this.actionRunner.timedOut,
              modeError:
                this.modeStartError("controls", t) ??
                this.modeStartError("rooms", t) ??
                (startHint === "mode_not_ready_error" ? t(startHint) : null),
              hint:
                startHint === null || startHint === "mode_not_ready_error" ? null : t(startHint),
              startLocked: this.startLocked,
              actionsLocked: this.actionsLocked,
              start: this.startModel,
              idBase: this.idBase,
              startFailed: this.startFailed,
              reloading: this.roomsLoader.reloading,
              modeNotice: this.modePicker.kind === "unavailable" ? t("mode_picker_notice") : null,
            },
            t,
            this.onAction,
            this.onStart,
            this.onRoomsReload,
          )
        : undefined;
    const device =
      this._config.name ??
      this.hass?.states[this._config.entity]?.attributes.friendly_name ??
      this._config.entity;
    const { areas, layout, column_ratio: ratio } = this._config;
    const plan = planLayout({ layout, areas, wide: this.wide });
    const fixed = this.fixedHeight();
    // The result of a former "Automatisch" split is dropped in the same render (the controller clears it after).
    const measured = this.autoColumnActive() ? this.autoColumn.result : null;
    const frame = frameMode({
      fixed,
      follow: this._config.map_height_follows_width,
      split: plan.kind === "split",
      ratio_auto: ratio === "auto",
    });
    const map = this.mapModel
      ? renderMap(
          this.mapModel,
          device,
          t,
          { onLoad: this.onMapLoad, onError: this.onMapError },
          {
            mode: frame,
            ratio: this.frame.ratio,
            raw: this.frame.raw,
            maxHeight: this._config.map_max_height,
            crop: this.crop,
          },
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
    const settings = this.renderSettingsArea(t);
    const dock =
      this.dock && this._config.areas.dock
        ? renderDock({ model: this.dock, idBase: this.roomsIdBase }, t, this.onDockToggle)
        : nothing;
    const reserveModeLine = this.reserveModeLine();
    const runList: RunListState = {
      view: this.runController.view,
      history: this.runController.history,
      stale: this.runController.stale,
      active: ["cleaning", "paused", "returning", "error"].includes(this.vacuumState ?? ""),
      announcement: this.runAnnouncement,
      end_text: this.endText(),
      reserve_note: this.reserveNote(),
      mode_line: this.modeLine(),
      reserve_mode_line: reserveModeLine,
    };
    const job = renderRunList(runList, t, true);
    const jobAria = { label: runListName(runList, t), busy: runListLoading(runList) };
    const banner = this.interruptionBanner(t);
    const dialog =
      this.stopDialogOpen && areas.controls
        ? renderStopDialog(t, {
            onDismiss: this.onStopDialogDismiss,
            onStartAll: this.onStopDialogStartAll,
            onDock: this.onStopDialogDock,
          })
        : nothing;
    // Only "Karte" in a fixed height: nothing focusable scrolls the card, so ha-card takes the focus (WCAG 2.1.1).
    const scrollRegion =
      frame === "fill" && AREAS.every((area) => areas[area] === (area === "map"));
    const height = fixed ? "fixed" : "auto";
    return html`<ha-card
      tabindex=${ifDefined(scrollRegion ? "0" : undefined)}
      role=${ifDefined(scrollRegion ? "region" : undefined)}
      aria-labelledby=${ifDefined(scrollRegion ? `${this.idBase}-region-map` : undefined)}
    >${renderStatusView(this.viewModel, t, { mapAria: scrollRegion ? { plain: true } : undefined, controls, map, mapBar, rooms, settings, dock, job, jobAria, banner, plan, layout, ratio, areas, idBase: this.idBase, frame, height, measured, reserve_mode_line: reserveModeLine })}</ha-card>${dialog}`;
  }

  /** Fixed grid height: section view ("grid") and a numeric row count (ADR 0008 Z-6, AC-286, AC-287). */
  private fixedHeight(): boolean {
    return this.layout === "grid" && this.gridRowsNumeric;
  }

  /** "Automatisch" measures only in the two-column split (ADR 0008 Z-7, AC-282). */
  private autoColumnActive(): boolean {
    const config = this._config;
    if (!config || config.column_ratio !== "auto") return false;
    const { layout, areas } = config;
    return planLayout({ layout, areas, wide: this.wide }).kind === "split";
  }

  /** Card width from which the two-column templates apply (ADR 0008, Z-4). */
  private static readonly WIDE_FROM = 800;

  /** Observed `ha-card`; its content width is the width the container queries ask. */
  private observedCard: Element | null = null;
  private widthObserver: ResizeObserver | null = null;
  private wide = false;
  private measuredWidth = 0;
  private widthFrame: number | null = null;

  private observeWidth(): void {
    const target = this.shadowRoot?.querySelector("ha-card") ?? null;
    if (target === this.observedCard) return;
    this.stopObservingWidth();
    if (target === null || typeof ResizeObserver === "undefined") return;
    this.observedCard = target;
    this.widthObserver = new ResizeObserver((entries) => {
      const width = entries.at(-1)?.contentRect.width;
      if (width === undefined) return;
      this.measuredWidth = width;
      if (this.widthFrame !== null) return;
      // Decoupled from the observer callback: several callbacks in one frame render once, with the last width.
      this.widthFrame = requestAnimationFrame(() => {
        this.widthFrame = null;
        const wide = this.measuredWidth >= RoborockCard.WIDE_FROM;
        if (wide === this.wide) return;
        this.wide = wide;
        this.requestUpdate();
      });
    });
    this.widthObserver.observe(target);
  }

  private stopObservingWidth(): void {
    if (this.widthFrame !== null) cancelAnimationFrame(this.widthFrame);
    this.widthFrame = null;
    this.widthObserver?.disconnect();
    this.widthObserver = null;
    this.observedCard = null;
  }

  /** The end sensor role; an override without registry entry resolves to null (no line, no error). */
  private endSensorId(hass: Hass, config: RoborockCardConfig): string | null {
    return this.resolution(hass, config).roles.last_clean_end;
  }

  /** The end time line of a finished run, or null without a valid sensor value (AC-158 to AC-161). */
  private endText(): string | null {
    const { hass, _config: config } = this;
    const { phase, started_at, ended_at } = this.runController.view;
    if (!hass || !config || !["completed", "aborted", "ended"].includes(phase)) return null;
    // A home end carries its own end time (`docked`); otherwise the sensor value counts (AC-342).
    const sensor = this.endSensorId(hass, config);
    const end =
      ended_at ?? endTimeOf(sensor === null ? undefined : hass.states[sensor]?.state, started_at);
    if (end === null || !hass.locale) return null;
    return formatEndTime(end, {
      locale: hass.locale,
      serverTimeZone: hass.config?.time_zone,
      now: Date.now() / 1000,
    });
  }

  /** Remembers the row positions before a render for the reorder animation (AC-152). */
  private rowTops(): Map<string, number> {
    const list = this.shadowRoot?.querySelector<HTMLElement>(".job-list");
    // A hidden list (smallest sizes) has no layout: nothing to measure.
    if (!list || list.getClientRects().length === 0) return new Map();
    const rows = list.querySelectorAll<HTMLElement>(".job-row[data-key]");
    return new Map(
      [...rows].map((row) => [row.dataset.key ?? "", row.getBoundingClientRect().top]),
    );
  }

  /** FLIP: moves rows from their old to their new place, only without a reduced-motion preference. */
  private animateRows(before: Map<string, number>): void {
    if (typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const rows = this.shadowRoot?.querySelectorAll<HTMLElement>(".job-row[data-key]") ?? [];
    for (const row of rows) {
      const old = before.get(row.dataset.key ?? "");
      const delta = old === undefined ? 0 : old - row.getBoundingClientRect().top;
      if (Math.abs(delta) < 1 || typeof row.animate !== "function") continue;
      row.animate([{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], {
        duration: 200,
        easing: "ease-out",
      });
    }
  }

  /**
   * The error banner: the sensor text, or the remembered text of the run after the sensor was
   * cleared; "Interrupted" in front while the robot reports an error or a pause (AC-120).
   */
  private interruptionBanner(t: Translate): BannerContent {
    const interrupted = this.vacuumState === "error" || this.vacuumState === "paused";
    const remembered = this.runController.view.error;
    const text =
      this.viewModel?.error ?? (remembered === null ? null : textOf({ state: remembered }));
    const known = text !== null;
    return {
      label: interrupted && (known || this.vacuumState === "error") ? t("error_interrupted") : null,
      text,
    };
  }
}

if (!customElements.get("roborock-card")) {
  customElements.define("roborock-card", RoborockCard);
}
