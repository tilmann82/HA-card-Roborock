import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { DockModel, DockRole, DockTile } from "../core/dock";
import type { Translate } from "../i18n";
import {
  alertIcon,
  dockChildLockIcon,
  dockDustEmptyingIcon,
  dockMopDryingIcon,
  dockMopWashingIcon,
  spinnerIcon,
  unavailableIcon,
} from "./icons";

export interface DockViewState {
  model: DockModel;
  /** Unique per card instance; the ids of heading, note, labels and messages derive from it. */
  idBase: string;
}

const ICONS: Record<DockRole, () => TemplateResult> = {
  dock_mop_drying: dockMopDryingIcon,
  dock_mop_washing: dockMopWashingIcon,
  dock_dust_emptying: dockDustEmptyingIcon,
  dock_child_lock: dockChildLockIcon,
};

function stateText(tile: DockTile, t: Translate): string {
  if (tile.state === "unavailable") return t("dock_unavailable");
  return t(tile.state === "on" ? "dock_state_on" : "dock_state_off");
}

function tileItem(
  tile: DockTile,
  idBase: string,
  t: Translate,
  onToggle: (role: DockRole) => void,
) {
  const labelId = `${idBase}-${tile.role}-label`;
  const stateId = `${idBase}-${tile.role}-state`;
  const errorId = `${idBase}-${tile.role}-error`;
  const described = [
    ...(tile.state === "unavailable" ? [stateId] : []),
    ...(tile.error ? [errorId] : []),
  ].join(" ");
  return html`<div class="dock-item">
    <button
      type="button"
      class="dock-tile"
      role="switch"
      data-state=${tile.state}
      aria-checked=${tile.state === "on" ? "true" : "false"}
      aria-labelledby=${labelId}
      aria-describedby=${ifDefined(described === "" ? undefined : described)}
      aria-disabled=${ifDefined(tile.disabled ? "true" : undefined)}
      aria-busy=${ifDefined(tile.pending ? "true" : undefined)}
      @click=${() => {
        if (!tile.disabled) onToggle(tile.role);
      }}
    >
      ${ICONS[tile.role]()}${tile.pending ? spinnerIcon() : nothing}
      <span class="dock-label" id=${labelId}>${t(tile.label_key)}</span>
      <span class="dock-state" id=${stateId}>${stateText(tile, t)}</span>
    </button>
    ${
      tile.error
        ? html`<p class="dock-error" id=${errorId}>${alertIcon()}<span>${t("dock_failed")}</span></p>`
        : nothing
    }
  </div>`;
}

/** The dock section: switch tiles, a hint while the robot is unavailable and one live region (AC-232 to AC-240). */
export function renderDock(
  { model, idBase }: DockViewState,
  t: Translate,
  onToggle: (role: DockRole) => void,
): TemplateResult {
  const headingId = `${idBase}-dock-title`;
  const noteId = `${idBase}-dock-note`;
  const failed = model.tiles.some((tile) => tile.error);
  return html`<section
    class="dock"
    aria-labelledby=${headingId}
    aria-describedby=${ifDefined(model.robot_unavailable ? noteId : undefined)}
  >
    <div class="sechead"><h2 id=${headingId}>${t("dock_title")}</h2></div>
    ${
      model.robot_unavailable
        ? html`<p class="dock-note" id=${noteId}>${unavailableIcon()}<span>${t("dock_robot_unavailable")}</span></p>`
        : nothing
    }
    <div class="dock-grid">${model.tiles.map((tile) => tileItem(tile, idBase, t, onToggle))}</div>
    <div class="dock-live visually-hidden" aria-live="polite">${failed ? t("dock_failed") : ""}</div>
  </section>`;
}
