import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { RoomSelection } from "../core/room-selection";
import type { Room, RoomListModel } from "../core/rooms";
import { fill, type Translate } from "../i18n";
import { checkIcon, infoIcon } from "./icons";
import { reloadButton } from "./reload-button";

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
  /** A start waits for the robot: the chips are locked (AC-189). */
  starting: boolean;
}

export interface RoomsViewHandlers {
  onReload: () => void;
  onToggle: (id: number) => void;
}

const SKELETON_WIDTHS = ["w72", "w96", "w84"] as const;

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

function body(state: RoomsViewState, t: Translate, handlers: RoomsViewHandlers) {
  switch (state.shown) {
    case "empty":
    case "error":
      return emptyBlock(state.shown, state.reloading, t, handlers.onReload);
    case "rooms":
      return html`<div class="rooms-chips" role="group" aria-label=${t("rooms_title")}>${chips(state, handlers.onToggle)}</div>`;
    case "loading":
      return html`<div class="rooms-chips" role="group" aria-label=${t("rooms_title")}>${skeletons()}</div>`;
  }
}

/** The room area: heading plus chips, selection, placeholders and empty/error blocks (AC-33 to AC-41). */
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
