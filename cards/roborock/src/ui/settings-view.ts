import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import type { ModePicker } from "../core/default-mode";
import type { RepeatCount } from "../core/room-selection";
import { buildSettingsSummary } from "../core/settings-summary";
import type { StrengthChoice, StrengthLock } from "../core/strengths";
import { fill, type Translate } from "../i18n";
import type { SettingsDisclosureView } from "../settings-disclosure";
import { alertIcon, chevronDownIcon } from "./icons";
import { segmentedChoice } from "./segmented-choice";

/** Helper option the card never offers for choosing (AC-221). */
const CUSTOM_MODE = "custom";

/** The default mode picker (AC-121). */
export interface ModePickerView {
  picker: ModePicker;
  /** Localized option names (the HA state formatter of the cleaning mode select); raw option as fallback. */
  labels: Readonly<Record<string, string>>;
  /** The last helper change failed. */
  changeFailed: boolean;
}

/** One strength choice (AC-194, AC-199, AC-212, AC-219). */
export interface StrengthView {
  choice: StrengthChoice;
  /** Why the choice is locked: mode (AC-219), unavailable (AC-199) or run (AC-228); null when free. */
  lock: StrengthLock | null;
  /** The last call failed (AC-212). */
  failed: boolean;
}

export interface SettingsViewState {
  /** Unique per card instance; links the toggle to its panel and the group to its note. */
  idBase: string;
  /** The room list is shown: only then the repeats exist (AC-218). */
  roomsShown: boolean;
  repeat: RepeatCount;
  /** No room is chosen: the repeats carry a note (AC-193). */
  noRoomChosen: boolean;
  /** A start waits for the robot: the repeats are locked (AC-189). */
  locked: boolean;
  mode: ModePickerView;
  /** The fan speed choice; null when it does not exist (AC-194, AC-206). */
  fan?: StrengthView | null;
  /** The mop intensity choice; null when it does not exist (AC-196, AC-206). */
  mop?: StrengthView | null;
  /** The settings area (AC-128, AC-130): toggle state and whether the panel is taken out of the page. */
  settings: SettingsDisclosureView;
}

export interface SettingsViewHandlers {
  onRepeat: (repeat: RepeatCount) => void;
  onModeChange: (option: string) => void;
  onFanSpeed: (value: string) => void;
  onMopIntensity: (value: string) => void;
  onSettingsToggle: () => void;
}

const REPEATS: readonly RepeatCount[] = [1, 2, 3];

/** The area exists with a usable mode picker, a shown room list or a fan speed choice; otherwise there is nothing to set (AC-217). */
export function hasSettings(
  state: Pick<SettingsViewState, "roomsShown" | "mode" | "fan" | "mop">,
): boolean {
  const { kind } = state.mode.picker;
  return state.roomsShown || kind === "ready" || kind === "empty" || !!state.fan || !!state.mop;
}

const HINT_KEYS = {
  mode: "strength_locked_mode",
  unavailable: "strength_unavailable",
  run: "strength_locked_run",
} as const satisfies Record<StrengthLock, string>;

/** Suction power or mop intensity: caption, segments, value outside the options, hint and the persistent error region. */
function strength(
  kind: "fan" | "mop",
  view: StrengthView | null | undefined,
  idBase: string,
  t: Translate,
  onChange: (value: string) => void,
) {
  if (!view) return nothing;
  const { choice } = view;
  const hintKey = view.lock === null ? null : HINT_KEYS[view.lock];
  const hintId = `${idBase}-${kind}-hint`;
  const errorId = `${idBase}-${kind}-error`;
  const described = [...(hintKey === null ? [] : [hintId]), ...(view.failed ? [errorId] : [])];
  const describedBy = described.length === 0 ? undefined : described.join(" ");
  return html`<div class="settings-${kind}">
    ${segmentedChoice<string>({
      id: `${idBase}-${kind}`,
      label: t(`strength_${kind}_title`),
      options: choice.options,
      value: choice.selected,
      disabled: view.lock !== null,
      describedBy,
      valueText: choice.selected === null ? (choice.outside ?? "–") : undefined,
      onChange,
    })}
    ${hintKey === null ? nothing : html`<p class="strength-hint" id=${hintId}>${t(hintKey)}</p>`}
    <div class="strength-error" id=${errorId} aria-live="polite">${
      view.failed ? html`${alertIcon()}<span>${t(`strength_${kind}_error`)}</span>` : nothing
    }</div>
  </div>`;
}

const repeats = (state: SettingsViewState, t: Translate, onRepeat: (r: RepeatCount) => void) => {
  const noteId = `${state.idBase}-repeat-note`;
  return html`<div class="settings-repeats">
    ${segmentedChoice<RepeatCount>({
      id: `${state.idBase}-repeats`,
      label: t("rooms_repeats_title"),
      options: REPEATS.map((n) => ({ value: n, label: String(n) })),
      value: state.repeat,
      disabled: state.locked,
      describedBy: state.noRoomChosen ? noteId : undefined,
      onChange: onRepeat,
    })}
    ${state.noRoomChosen ? html`<p class="repeat-note" id=${noteId}>${t("rooms_repeats_note")}</p>` : nothing}
  </div>`;
};

/** Picker row plus its notes; the persistent error container is rendered empty first (AC-121). */
function modePicker(state: SettingsViewState, t: Translate, onChange: (option: string) => void) {
  const { picker, labels, changeFailed } = state.mode;
  if (picker.kind === "hidden") return nothing;
  const selectId = `${state.idBase}-mode`;
  const noteId = `${selectId}-note`;
  // "custom" is never selectable here; it only shows, disabled, while the helper already stands on it (AC-221, AC-222).
  const onCustom = picker.value === CUSTOM_MODE;
  const hasChoice = picker.options.some((option) => option !== CUSTOM_MODE);
  const showSelect = picker.kind === "ready" && hasChoice;
  const row = showSelect
    ? html`<div class="rooms-mode">
          <label for=${selectId}>${t("mode_picker_label")}</label>
          <div class="rooms-mode-field">
            <select
              id=${selectId}
              aria-describedby=${ifDefined(onCustom ? noteId : undefined)}
              data-invalid=${ifDefined(picker.value_valid ? undefined : "")}
              @change=${(event: Event) => onChange((event.target as HTMLSelectElement).value)}
            >
              ${picker.options
                .filter((option) => option !== CUSTOM_MODE || onCustom)
                .map(
                  (option) =>
                    html`<option
                      .value=${option}
                      .selected=${live(option === picker.value)}
                      ?disabled=${option === CUSTOM_MODE}
                    >${labels[option] ?? option}</option>`,
                )}
            </select>
            ${chevronDownIcon()}
          </div>
        </div>`
    : nothing;
  const note =
    showSelect && onCustom
      ? html`<p class="rooms-mode-note" id=${noteId}>${t("mode_picker_custom_note")}</p>`
      : nothing;
  const [before = "", after = ""] = t("mode_picker_unavailable_value").split("{value}");
  const warning =
    showSelect && !picker.value_valid && !onCustom
      ? html`<p class="rooms-mode-warning">${alertIcon()}<span>${before}<strong>${picker.value ?? ""}</strong>${after}</span></p>`
      : nothing;
  const empty =
    picker.kind === "empty" || (picker.kind === "ready" && !hasChoice)
      ? html`<div class="rooms-mode-empty">
          <p class="rooms-mode-title">${t("mode_picker_label")}</p>
          <p>${t("mode_picker_empty")}</p>
        </div>`
      : nothing;
  return html`${row}${note}${warning}${empty}<div class="rooms-mode-error" role="alert">${
    changeFailed ? html`${alertIcon()}<span>${t("mode_picker_error")}</span>` : nothing
  }</div>`;
}

/** "n×, <mode>" with a room list, only the mode part without one (AC-129, AC-218). */
function summaryText(state: SettingsViewState, t: Translate) {
  const { repeat, mode } = buildSettingsSummary({
    repeat: state.repeat,
    picker: state.mode.picker,
    labels: state.mode.labels,
    changeFailed: state.mode.changeFailed,
  });
  const count = state.roomsShown ? fill(t("settings_summary"), { n: repeat }) : "";
  const warning = html`<span class="rooms-settings-warning">${alertIcon()}<span>${t("settings_summary_check_mode")}</span></span>`;
  switch (mode.kind) {
    case "none":
      return count;
    case "mode":
      return count === "" ? mode.label : `${count}, ${mode.label}`;
    case "check":
      return count === "" ? warning : html`${`${count},`} ${warning}`;
  }
}

/** The settings area: its own disclosure below the room area, independent of the room list (AC-217). */
export function renderSettings(
  state: SettingsViewState,
  t: Translate,
  handlers: SettingsViewHandlers,
): TemplateResult | typeof nothing {
  if (!hasSettings(state)) return nothing;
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
        ${modePicker(state, t, handlers.onModeChange)}
        ${strength("fan", state.fan, state.idBase, t, handlers.onFanSpeed)}
        ${strength("mop", state.mop, state.idBase, t, handlers.onMopIntensity)}
        ${state.roomsShown ? repeats(state, t, handlers.onRepeat) : nothing}
      </div>
    </div>
  </div>`;
}
