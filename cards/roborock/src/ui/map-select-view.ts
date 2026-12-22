import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
import type { MapSelectModel } from "../core/map-select";
import type { TextKey, Translate } from "../i18n";
import { alertIcon, infoIcon, lockIcon, placeIcon, spinnerIcon } from "./icons";

export interface MapBarState {
  /** Current room name, or null when the row stays hidden (AC-30). */
  room: string | null;
  select: MapSelectModel;
  /** The option whose change waits for its effect. */
  pending: string | null;
  /** The last change failed. */
  failed: boolean;
  /** The wait ended without any state change (AC-90). */
  timedOut: boolean;
  /** The shown image was only guessed (AC-31). */
  ambiguous: boolean;
  /** Unique per card instance; links label, select and hints. */
  idBase: string;
}

interface Notice {
  kind: "error" | "locked" | "unavailable" | "ambiguous";
  text: TextKey;
}

/** Messages under the select, most important first, at most two (design brief, section 3). */
function notices(state: MapBarState): Notice[] {
  const found: Notice[] = [];
  if (state.select.visible && state.select.locked) {
    found.push({ kind: "locked", text: "map_select_locked" });
  }
  if (state.select.unavailable) {
    found.push({ kind: "unavailable", text: "map_select_unavailable" });
  }
  if (state.select.visible && (state.failed || state.timedOut)) {
    found.push({
      kind: "error",
      text: state.failed ? "map_select_failed" : "map_select_no_response",
    });
  }
  if (state.ambiguous) found.push({ kind: "ambiguous", text: "map_ambiguous" });
  return found.slice(0, 2);
}

function room(name: string | null, t: Translate) {
  return name === null
    ? nothing
    : html`<p class="current-room">
        ${placeIcon()}
        <span class="room-label">${t("current_room")}</span>
        <span class="room-value" title=${name}>${name}</span>
      </p>`;
}

function notice({ kind, text }: Notice, id: string, t: Translate) {
  if (kind === "error") {
    return html`<div class="notice" role="alert">${alertIcon()}<span>${t(text)}</span></div>`;
  }
  const icon = kind === "locked" ? lockIcon() : infoIcon();
  return html`<p class="notice info" id=${id}>${icon}<span>${t(text)}</span></p>`;
}

function selectBlock(
  state: MapBarState,
  shown: readonly Notice[],
  t: Translate,
  onChange: (option: string) => void,
) {
  const { select, pending, idBase } = state;
  const selectId = `${idBase}-select`;
  const hintId = (kind: Notice["kind"]) => `${idBase}-${kind}`;
  const described = shown
    .filter((n) => n.kind !== "error")
    .map((n) => hintId(n.kind))
    .join(" ");
  return html`<div class="map-select">
    <label for=${selectId}>${t("map_select_label")}</label>
    <select
      id=${selectId}
      ?disabled=${select.locked || select.unavailable}
      aria-busy=${ifDefined(pending !== null ? "true" : undefined)}
      aria-describedby=${ifDefined(described === "" ? undefined : described)}
      @change=${(event: Event) => onChange((event.target as HTMLSelectElement).value)}
    >
      ${
        select.unavailable
          ? html`<option value="" disabled .selected=${live(true)}>–</option>`
          : html`${
              select.current === null
                ? html`<option value="" disabled .selected=${live(true)}></option>`
                : nothing
            }
            ${select.options.map(
              (option) =>
                html`<option .value=${option} .selected=${live(option === select.current)}>${option}</option>`,
            )}`
      }
    </select>
    ${pending !== null ? spinnerIcon() : nothing}
  </div>`;
}

/** The map bar of the status header: current room, map select and their messages (AC-28 to AC-31). */
export function renderMapBar(
  state: MapBarState,
  t: Translate,
  onChange: (option: string) => void,
): TemplateResult | typeof nothing {
  const shown = notices(state);
  if (state.room === null && !state.select.visible && shown.length === 0) return nothing;
  return html`<div class="map-bar">
    ${room(state.room, t)}
    ${state.select.visible ? selectBlock(state, shown, t, onChange) : nothing}
    ${shown.map((n) => notice(n, `${state.idBase}-${n.kind}`, t))}
  </div>`;
}
