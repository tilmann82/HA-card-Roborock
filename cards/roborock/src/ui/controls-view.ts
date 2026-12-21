import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import type { ActionId, ControlAction, ControlsModel } from "../core/actions";
import type { TextKey, Translate } from "../i18n";
import { alertIcon, homeIcon, infoIcon, pauseIcon, playIcon, spinnerIcon, stopIcon } from "./icons";

export interface ControlsState {
  /** The action that waits for its effect. */
  pending: ActionId | null;
  /** The action whose last call failed. */
  failed: ActionId | null;
  /** The wait ended without any state change (AC-90). */
  timedOut: boolean;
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
  return html`<button
    type="button"
    class=${action.id === "start" ? "primary" : "secondary"}
    ?disabled=${disabled}
    aria-busy=${ifDefined(waiting ? "true" : undefined)}
    aria-disabled=${ifDefined(waiting ? "true" : undefined)}
    data-emphasis=${ifDefined(model.emphasis === action.id ? "" : undefined)}
    @click=${() => onAction(action.id)}
  >
    ${waiting ? spinnerIcon() : ICONS[action.id]()}
    <span class="label">${t(labelKey(action.id, model.resume))}</span>
  </button>`;
}

function failureText(state: ControlsState, model: ControlsModel, t: Translate): string | null {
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

/** Controls in the status view's controls slot (AC-11 to AC-19, AC-22). */
export function renderControls(
  model: ControlsModel,
  state: ControlsState,
  t: Translate,
  onAction: (id: ActionId) => void,
) {
  const body =
    model.notice === null
      ? html`<div class="buttons">
          ${repeat(
            model.actions,
            (action) => action.id,
            (action) => button(action, model, state, t, onAction),
          )}
        </div>`
      : html`<div class="notice info">${infoIcon()}<span>${t(model.notice)}</span></div>`;
  // The live regions stay in the DOM (empty) so that screen readers announce content changes.
  return html`<div class="controls" role="group" aria-label=${t("controls")}>
    <div class="live" role="alert">${failure(state, model, t)}</div>
    ${body}
    <div class="live visually-hidden" role="status">${state.pending === null ? nothing : t("sending")}</div>
  </div>`;
}
