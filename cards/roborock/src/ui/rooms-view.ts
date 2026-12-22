import { html, nothing, type TemplateResult } from "lit";
import type { Room, RoomListModel } from "../core/rooms";
import type { Translate } from "../i18n";
import { infoIcon } from "./icons";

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
}

const SKELETON_WIDTHS = ["w72", "w96", "w84"] as const;

const chips = (rooms: readonly Room[]) =>
  rooms.map(
    (room) =>
      html`<button type="button" class="room-chip" aria-pressed="false"><span class="room-chip-name">${room.name}</span></button>`,
  );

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
    <button
      type="button"
      class="rooms-reload"
      aria-disabled=${reloading ? "true" : "false"}
      @click=${onReload}
    >
      ${t(reloading ? "rooms_reloading" : "rooms_reload")}
    </button>
  </div>`;
}

function body(state: RoomsViewState, t: Translate, onReload: () => void) {
  switch (state.shown) {
    case "empty":
    case "error":
      return emptyBlock(state.shown, state.reloading, t, onReload);
    case "rooms":
      return html`<div class="rooms-chips" role="group" aria-label=${t("rooms_title")}>${chips(state.rooms)}</div>`;
    case "loading":
      return html`<div class="rooms-chips" role="group" aria-label=${t("rooms_title")}>${skeletons()}</div>`;
  }
}

/** The room area: heading plus chips, placeholders or an empty/error block with reload (AC-33, AC-34). */
export function renderRooms(
  state: RoomsViewState,
  t: Translate,
  onReload: () => void,
): TemplateResult {
  const titleId = `${state.idBase}-title`;
  return html`<section class="rooms" aria-labelledby=${titleId} aria-busy=${state.busy ? "true" : "false"}>
    <div class="sechead"><h3 id=${titleId} tabindex="-1">${t("rooms_title")}</h3></div>
    ${body(state, t, onReload)}
    <div class="visually-hidden" aria-live="polite">${state.announceError ? t("rooms_error_title") : nothing}</div>
  </section>`;
}
