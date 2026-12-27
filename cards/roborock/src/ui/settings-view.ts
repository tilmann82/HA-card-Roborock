import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import type { ModePicker } from "../core/default-mode";
import type { RepeatCount } from "../core/room-selection";
import { buildSettingsSummary } from "../core/settings-summary";
import type { StrengthChoice } from "../core/strengths";
import { fill, type Translate } from "../i18n";
import type { SettingsDisclosureView } from "../settings-disclosure";
import { alertIcon, chevronDownIcon } from "./icons";
import { segmentedChoice } from "./segmented-choice";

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
  /** Not adjustable in custom and smart_mode (AC-219). */
  lockedByMode: boolean;
  /** The vacuum is unavailable or unknown (AC-199). */
  unavailable: boolean;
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
  /** The settings area (AC-128, AC-130): toggle state and whether the panel is taken out of the page. */
  settings: SettingsDisclosureView;
}

export interface SettingsViewHandlers {
  onRepeat: (repeat: RepeatCount) => void;
  onModeChange: (option: string) => void;
  onFanSpeed: (value: string) => void;
  onSettingsToggle: () => void;
}

const REPEATS: readonly RepeatCount[] = [1, 2, 3];

/** The area exists with a usable mode picker, a shown room list or a fan speed choice; otherwise there is nothing to set (AC-217). */
export function hasSettings(
  state: Pick<SettingsViewState, "roomsShown" | "mode" | "fan">,
): boolean {
  const { kind } = state.mode.picker;
  return state.roomsShown || kind === "ready" || kind === "empty" || !!state.fan;
}

/** Suction power: caption, segments, value outside the options, hint and the persistent error region. */
function fanSpeed(state: SettingsViewState, t: Translate, onChange: (value: string) => void) {
  const { fan } = state;
  if (!fan) return nothing;
  const { choice } = fan;
  const hintKey = fan.lockedByMode
    ? "strength_locked_mode"
    : fan.unavailable
      ? "strength_unavailable"
      : null;
  const hintId = `${state.idBase}-fan-hint`;
  const errorId = `${state.idBase}-fan-error`;
  const described = [...(hintKey === null ? [] : [hintId]), ...(fan.failed ? [errorId] : [])];
  const describedBy = described.length === 0 ? undefined : described.join(" ");
  return html`<div class="settings-fan">
    ${segmentedChoice<string>({
      id: `${state.idBase}-fan`,
      label: t("strength_fan_title"),
      options: choice.options,
      value: choice.selected,
      disabled: fan.lockedByMode || fan.unavailable,
      describedBy,
      valueText: choice.selected === null ? (choice.outside ?? "–") : undefined,
      onChange,
    })}
    ${hintKey === null ? nothing : html`<p class="strength-hint" id=${hintId}>${t(hintKey)}</p>`}
    <div class="strength-error" id=${errorId} aria-live="polite">${
      fan.failed ? html`${alertIcon()}<span>${t("strength_fan_error")}</span>` : nothing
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
        ${fanSpeed(state, t, handlers.onFanSpeed)}
        ${state.roomsShown ? repeats(state, t, handlers.onRepeat) : nothing}
      </div>
    </div>
  </div>`;
}
