import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import type { ModePicker } from "../core/default-mode";
import type { RepeatCount, RoomSelection, StartBlockReason } from "../core/room-selection";
import type { Room, RoomListModel } from "../core/rooms";
import { buildSettingsSummary } from "../core/settings-summary";
import { fill, type Translate } from "../i18n";
import type { SettingsDisclosureView } from "../settings-disclosure";
import { alertIcon, checkIcon, chevronDownIcon, infoIcon, spinnerIcon } from "./icons";

/** The default mode picker (AC-121). */
export interface ModePickerView {
  picker: ModePicker;
  /** Localized option names (the HA state formatter of the cleaning mode select); raw option as fallback. */
  labels: Readonly<Record<string, string>>;
  /** The last helper change failed. */
  changeFailed: boolean;
}

export interface RoomsViewState {
  /** What the area shows; "loading" keeps the previous empty/error block while a reload runs. */
  shown: RoomListModel["state"];
  rooms: readonly Room[];
  /** A request is pending: the region is marked busy. */
  busy: boolean;
  /** The reload button started the pending request. */
  reloading: boolean;
  /** A reload ended in an error: the live region announces it. */
  announceError: boolean;
  /** Unique per card instance; links the region to its heading. */
  idBase: string;
  /** Chosen segment ids, a set (AC-36). */
  selection: RoomSelection;
  repeat: RepeatCount;
  /** Why the robot state locks the start (AC-124); null = the robot can take the command. */
  blockReason: StartBlockReason | null;
  /** The start call is pending. */
  starting: boolean;
  /** Any start waits for the cleaning mode: the start button is locked (AC-113). */
  startLocked: boolean;
  /** The last start call failed (AC-117). */
  startFailed: boolean;
  /** The default mode picker; its picker kind is `hidden` without a configured helper. */
  mode: ModePickerView;
  /** A hint on the last start (default mode AC-114, sharing the job AC-64/AC-66), already translated. */
  notice: string | null;
  /** The settings area (AC-128, AC-130): toggle state and whether the panel is taken out of the page. */
  settings: SettingsDisclosureView;
}

export interface RoomsViewHandlers {
  onReload: () => void;
  onToggle: (id: number) => void;
  onRepeat: (repeat: RepeatCount) => void;
  onStart: () => void;
  onModeChange: (option: string) => void;
  onSettingsToggle: () => void;
}

const SKELETON_WIDTHS = ["w72", "w96", "w84"] as const;
const REPEATS: readonly RepeatCount[] = [1, 2, 3];

const chips = (state: RoomsViewState, onToggle: (id: number) => void) =>
  state.rooms.map((room) => {
    const selected = state.selection.includes(room.id);
    return html`<button
      type="button"
      class="room-chip"
      data-room=${room.id}
      aria-pressed=${selected ? "true" : "false"}
      aria-disabled=${ifDefined(state.starting ? "true" : undefined)}
      @click=${() => onToggle(room.id)}
    >${selected ? html`<span class="room-chip-check" aria-hidden="true">${checkIcon()}</span>` : nothing}<span class="room-chip-name">${room.name}</span></button>`;
  });

const skeletons = () =>
  SKELETON_WIDTHS.map(
    (width) => html`<div class="skeleton room-skeleton ${width}" aria-hidden="true"></div>`,
  );

function reloadButton(reloading: boolean, t: Translate, onReload: () => void) {
  return html`<button
    type="button"
    class="rooms-reload"
    aria-disabled=${reloading ? "true" : "false"}
    @click=${onReload}
  >
    ${t(reloading ? "rooms_reloading" : "rooms_reload")}
  </button>`;
}

function emptyBlock(
  kind: "empty" | "error",
  reloading: boolean,
  t: Translate,
  onReload: () => void,
) {
  return html`<div class="rooms-empty">
    <p class="rooms-empty-title">${infoIcon()}<span>${t(`rooms_${kind}_title`)}</span></p>
    <p class="rooms-empty-hint">${t(`rooms_${kind}_hint`)}</p>
    ${reloadButton(reloading, t, onReload)}
  </div>`;
}

/** Roving tabindex: arrows, Home and End move the choice together with the focus. */
function onRepeatKey(
  event: KeyboardEvent,
  current: RepeatCount,
  onRepeat: (r: RepeatCount) => void,
) {
  const index = REPEATS.indexOf(current);
  const target: Record<string, number> = {
    ArrowRight: (index + 1) % REPEATS.length,
    ArrowDown: (index + 1) % REPEATS.length,
    ArrowLeft: (index + REPEATS.length - 1) % REPEATS.length,
    ArrowUp: (index + REPEATS.length - 1) % REPEATS.length,
    Home: 0,
    End: REPEATS.length - 1,
  };
  const next = REPEATS[target[event.key] ?? -1];
  if (next === undefined) return;
  event.preventDefault();
  onRepeat(next);
  const radios = event.currentTarget instanceof Element ? event.currentTarget.children : [];
  (radios[REPEATS.indexOf(next)] as HTMLElement | undefined)?.focus();
}

const repeats = (state: RoomsViewState, t: Translate, onRepeat: (r: RepeatCount) => void) =>
  html`<div class="room-repeats">
    <span class="room-repeats-title" aria-hidden="true">${t("rooms_repeats_title")}</span>
    <div
      class="room-repeat-group"
      role="radiogroup"
      aria-label=${t("rooms_repeats_title")}
      @keydown=${(event: KeyboardEvent) => {
        if (!state.starting) onRepeatKey(event, state.repeat, onRepeat);
      }}
    >
      ${REPEATS.map(
        (n) => html`<button
          type="button"
          role="radio"
          aria-checked=${n === state.repeat ? "true" : "false"}
          aria-disabled=${ifDefined(state.starting ? "true" : undefined)}
          tabindex=${n === state.repeat ? "0" : "-1"}
          @click=${() => onRepeat(n)}
        >${n}</button>`,
      )}
    </div>
  </div>`;

/** Picker row plus its notes; the persistent error container is rendered empty first (AC-121). */
function modePicker(state: RoomsViewState, t: Translate, onChange: (option: string) => void) {
  const { picker, labels, changeFailed } = state.mode;
  if (picker.kind === "hidden") return nothing;
  const selectId = `${state.idBase}-mode`;
  const row =
    picker.kind === "ready"
      ? html`<div class="rooms-mode">
          <label for=${selectId}>${t("mode_picker_label")}</label>
          <div class="rooms-mode-field">
            <select
              id=${selectId}
              data-invalid=${ifDefined(picker.value_valid ? undefined : "")}
              @change=${(event: Event) => onChange((event.target as HTMLSelectElement).value)}
            >
              ${picker.options.map(
                (option) =>
                  html`<option .value=${option} .selected=${live(option === picker.value)}>${labels[option] ?? option}</option>`,
              )}
            </select>
            ${chevronDownIcon()}
          </div>
        </div>`
      : nothing;
  const [before = "", after = ""] = t("mode_picker_unavailable_value").split("{value}");
  const warning =
    picker.kind === "ready" && !picker.value_valid
      ? html`<p class="rooms-mode-warning">${alertIcon()}<span>${before}<strong>${picker.value ?? ""}</strong>${after}</span></p>`
      : nothing;
  const empty =
    picker.kind === "empty"
      ? html`<div class="rooms-mode-empty">
          <p class="rooms-mode-title">${t("mode_picker_label")}</p>
          <p>${t("mode_picker_empty")}</p>
        </div>`
      : nothing;
  return html`${row}${warning}${empty}<div class="rooms-mode-error" role="alert">${
    changeFailed ? html`${alertIcon()}<span>${t("mode_picker_error")}</span>` : nothing
  }</div>`;
}

/** The helper is not available (AC-115): a note below the start button, visible while the settings are closed. */
const modeNotice = (state: RoomsViewState, t: Translate) =>
  state.mode.picker.kind === "unavailable"
    ? html`<p class="rooms-mode-notice">${infoIcon()}<span>${t("mode_picker_notice")}</span></p>`
    : nothing;

const startButton = (state: RoomsViewState, t: Translate, onStart: () => void) => {
  const locked =
    state.selection.length === 0 ||
    state.blockReason !== null ||
    state.starting ||
    state.startLocked;
  const hintId = `${state.idBase}-start-hint`;
  return html`<button
      type="button"
      class="room-start"
      aria-disabled=${locked ? "true" : "false"}
      aria-busy=${ifDefined(state.starting ? "true" : undefined)}
      aria-describedby=${ifDefined(state.blockReason ? hintId : undefined)}
      @click=${onStart}
    >${state.starting ? spinnerIcon() : nothing}<span>${t("rooms_start")}</span></button>
    ${state.blockReason ? html`<p class="room-start-hint" id=${hintId}>${t(`rooms_block_${state.blockReason}`)}</p>` : nothing}`;
};

/** The persistent alert container is rendered empty first so that screen readers announce the fill. */
const startError = (state: RoomsViewState, t: Translate, onReload: () => void) =>
  html`<div class="room-error" role="alert">${
    state.startFailed
      ? html`<div class="rooms-empty">
          <p class="rooms-empty-title">${infoIcon()}<span>${t("rooms_start_error_title")}</span></p>
          <p class="rooms-empty-hint">${t("rooms_start_error_hint")}</p>
          ${reloadButton(state.reloading, t, onReload)}
        </div>`
      : state.notice !== null
        ? html`<div class="rooms-empty">
            <p class="rooms-empty-title">${alertIcon()}<span>${state.notice}</span></p>
          </div>`
        : nothing
  }</div>`;

function summaryText(state: RoomsViewState, t: Translate) {
  const { repeat, mode } = buildSettingsSummary({
    repeat: state.repeat,
    picker: state.mode.picker,
    labels: state.mode.labels,
    changeFailed: state.mode.changeFailed,
  });
  const count = fill(t("settings_summary"), { n: repeat });
  switch (mode.kind) {
    case "none":
      return count;
    case "mode":
      return `${count}, ${mode.label}`;
    case "check":
      return html`${`${count},`} <span class="rooms-settings-warning">${alertIcon()}<span>${t("settings_summary_check_mode")}</span></span>`;
  }
}

/** The disclosure for the job settings: repeats and default mode; v0.4 adds its rows to the panel. */
function settingsArea(state: RoomsViewState, t: Translate, handlers: RoomsViewHandlers) {
  const { open, hidden } = state.settings;
  const panelId = `${state.idBase}-settings-panel`;
  return html`<div class="rooms-settings">
    <button
      type="button"
      class="rooms-settings-toggle"
      aria-expanded=${open ? "true" : "false"}
      aria-controls=${panelId}
      @click=${handlers.onSettingsToggle}
    >
      <span class="rooms-settings-title">${t("settings_title")}</span>
      <span class="rooms-settings-summary">${summaryText(state, t)}</span>
      ${chevronDownIcon()}
    </button>
    <div class="rooms-settings-panel" id=${panelId} ?hidden=${hidden} ?inert=${!open}>
      <div class="rooms-settings-body">
        ${repeats(state, t, handlers.onRepeat)}
        ${modePicker(state, t, handlers.onModeChange)}
      </div>
    </div>
  </div>`;
}

function selectionPanel(state: RoomsViewState, t: Translate, handlers: RoomsViewHandlers) {
  return html`${settingsArea(state, t, handlers)}
    ${startButton(state, t, handlers.onStart)}
    ${startError(state, t, handlers.onReload)}
    ${modeNotice(state, t)}`;
}

function body(state: RoomsViewState, t: Translate, handlers: RoomsViewHandlers) {
  switch (state.shown) {
    case "empty":
    case "error":
      return emptyBlock(state.shown, state.reloading, t, handlers.onReload);
    case "rooms":
      return html`<div class="rooms-chips" role="group" aria-label=${t("rooms_title")}>${chips(state, handlers.onToggle)}</div>
        ${selectionPanel(state, t, handlers)}`;
    case "loading":
      return html`<div class="rooms-chips" role="group" aria-label=${t("rooms_title")}>${skeletons()}</div>`;
  }
}

/** The room area: heading plus chips, selection, start or placeholders and empty/error blocks (AC-33 to AC-41). */
export function renderRooms(
  state: RoomsViewState,
  t: Translate,
  handlers: RoomsViewHandlers,
): TemplateResult {
  const titleId = `${state.idBase}-title`;
  const count = state.shown === "rooms" ? state.selection.length : 0;
  return html`<section class="rooms" aria-labelledby=${titleId} aria-busy=${state.busy ? "true" : "false"}>
    <div class="sechead">
      <h3 id=${titleId} tabindex="-1">${t("rooms_title")}</h3>
      ${count > 0 ? html`<span class="rooms-count">${fill(t("rooms_selected_count"), { n: count })}</span>` : nothing}
    </div>
    ${body(state, t, handlers)}
    <div class="visually-hidden" aria-live="polite">${state.announceError ? t("rooms_error_title") : nothing}</div>
  </section>`;
}
