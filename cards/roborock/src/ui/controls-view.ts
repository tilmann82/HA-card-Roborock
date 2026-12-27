import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import type { ActionId, ControlAction, ControlsModel } from "../core/actions";
import type { StartButtonModel, StartLabel } from "../core/start-button";
import { fill, type TextKey, type Translate } from "../i18n";
import { alertIcon, homeIcon, infoIcon, pauseIcon, playIcon, spinnerIcon, stopIcon } from "./icons";

export interface ControlsState {
  /** The action that waits for its effect. */
  pending: ActionId | null;
  /** The action whose last call failed. */
  failed: ActionId | null;
  /** The wait ended without any state change (AC-90). */
  timedOut: boolean;
  /** Why the start did not happen because of the default mode (AC-114), already translated. */
  modeError: string | null;
  /** A neutral hint (e.g. job not shared), already translated; shown as a polite status, not an alert. */
  hint: string | null;
  /** Any start waits for the cleaning mode: the Start button is locked (AC-113). */
  startLocked: boolean;
  /** Pause, Stop and Dock are inert while a start is prepared and the robot does not run yet (AC-189). */
  actionsLocked?: boolean;
  /** The one start button; absent or null without START support (AC-12). */
  start?: StartButtonModel | null;
  /** Unique per card instance; links the start hint to the button. */
  idBase?: string;
}

const ICONS: Record<ActionId, () => TemplateResult> = {
  start: playIcon,
  pause: pauseIcon,
  stop: stopIcon,
  return_home: homeIcon,
};

const labelKey = (id: ActionId, resume: boolean): TextKey =>
  id === "start" && resume ? "action_resume" : `action_${id}`;

function button(
  action: ControlAction,
  model: ControlsModel,
  state: ControlsState,
  t: Translate,
  onAction: (id: ActionId) => void,
) {
  const waiting = state.pending === action.id;
  // A waiting button stays focusable (aria-disabled); the runner blocks a second trigger.
  const disabled = !action.enabled && !waiting;
  // While a start is being prepared the other actions are inert (AC-189); the button stays focusable.
  const locked = (state.actionsLocked ?? state.startLocked) && action.id !== "start";
  return html`<button
    type="button"
    class="secondary"
    ?disabled=${disabled}
    aria-busy=${ifDefined(waiting ? "true" : undefined)}
    aria-disabled=${ifDefined(waiting || locked ? "true" : undefined)}
    data-emphasis=${ifDefined(model.emphasis === action.id ? "" : undefined)}
    @click=${() => onAction(action.id)}
  >
    ${waiting ? spinnerIcon() : ICONS[action.id]()}
    <span class="label">${t(labelKey(action.id, model.resume))}</span>
  </button>`;
}

function startLabel(label: StartLabel, t: Translate): string {
  switch (label.kind) {
    case "all":
      return t("start_all");
    case "selected":
      return fill(t("start_selected"), { n: label.n });
    case "resume":
      return t("action_resume");
  }
}

/** The one start button (AC-182 to AC-187); its visible text is its accessible name. */
function startButton(
  start: StartButtonModel,
  state: ControlsState,
  t: Translate,
  onStart: () => void,
) {
  const waiting = state.pending === "start";
  const hintId = `${state.idBase ?? "controls"}-start-hint`;
  const nativelyDisabled = start.disabled && !waiting;
  const ariaDisabled = waiting || start.aria_disabled || state.startLocked ? "true" : "false";
  return html`<button
      type="button"
      class="primary"
      ?disabled=${nativelyDisabled}
      aria-busy=${ifDefined(waiting ? "true" : undefined)}
      aria-disabled=${ifDefined(nativelyDisabled && ariaDisabled === "false" ? undefined : ariaDisabled)}
      aria-describedby=${ifDefined(start.hint === null ? undefined : hintId)}
      @click=${onStart}
    >
      ${waiting ? spinnerIcon() : playIcon()}
      <span class="label">${startLabel(start.label, t)}</span>
    </button>
    ${start.hint === null ? nothing : html`<p class="start-hint" id=${hintId}>${t(start.hint)}</p>`}`;
}

function failureText(state: ControlsState, model: ControlsModel, t: Translate): string | null {
  if (state.modeError !== null) return state.modeError;
  if (state.failed !== null) {
    return t("action_failed").replace("{action}", t(labelKey(state.failed, model.resume)));
  }
  return state.timedOut ? t("action_no_response") : null;
}

const failure = (state: ControlsState, model: ControlsModel, t: Translate) => {
  const text = failureText(state, model, t);
  return text === null
    ? nothing
    : html`<div class="notice">${alertIcon()}<span>${text}</span></div>`;
};

/**
 * One polite status region, always in the DOM: it shows the hint, or else (visually hidden) the
 * sending text. The hint is never an alert; a pending action is also signalled by aria-busy.
 */
function status(state: ControlsState, t: Translate) {
  return html`<div class="live" role="status">${
    state.hint === null
      ? nothing
      : html`<div class="notice info">${infoIcon()}<span>${state.hint}</span></div>`
  }${
    state.pending === null ? nothing : html`<span class="visually-hidden">${t("sending")}</span>`
  }</div>`;
}

/** Controls in the status view's controls slot (AC-11 to AC-19, AC-22). */
export function renderControls(
  model: ControlsModel,
  state: ControlsState,
  t: Translate,
  onAction: (id: ActionId) => void,
  onStart: () => void = () => undefined,
) {
  if (model.notice !== null) {
    return html`<div class="controls" role="group" aria-label=${t("controls")}>
      <div class="live" role="alert">${failure(state, model, t)}</div>
      ${status(state, t)}
      <div class="notice info">${infoIcon()}<span>${t(model.notice)}</span></div>
    </div>`;
  }
  const others = model.actions.filter((action) => action.id !== "start");
  // The live regions stay in the DOM (empty) so that screen readers announce content changes.
  return html`<div class="controls" role="group" aria-label=${t("controls")}>
    ${state.start == null ? nothing : startButton(state.start, state, t, onStart)}
    <div class="live" role="alert">${failure(state, model, t)}</div>
    ${status(state, t)}
    <div class="buttons">
      ${repeat(
        others,
        (action) => action.id,
        (action) => button(action, model, state, t, onAction),
      )}
    </div>
  </div>`;
}
