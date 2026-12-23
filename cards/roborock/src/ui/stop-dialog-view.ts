import { html } from "lit";
import type { Translate } from "../i18n";

export interface StopDialogHandlers {
  /** Escape (cancel event) or a tap on the backdrop: close without any command. */
  onDismiss: () => void;
  onStartAll: () => void;
  onDock: () => void;
}

const TITLE_ID = "stop-dialog-title";

/**
 * Modal dialog after a stopped room run (AC-119). The card renders it only while it is open
 * (after a stopped room run with a plan) and opens it with `showModal()`. "Zum Dock" comes first in the DOM and gets the initial focus.
 */
export const renderStopDialog = (t: Translate, handlers: StopDialogHandlers) => html`
  <dialog
    class="stop-dialog"
    aria-labelledby=${TITLE_ID}
    @cancel=${(event: Event) => {
      event.preventDefault();
      handlers.onDismiss();
    }}
    @click=${(event: Event) => {
      // Only a hit on the dialog itself is the backdrop: the padding sits on .dialog-body.
      if (event.target === event.currentTarget) handlers.onDismiss();
    }}
  >
    <div class="dialog-body">
      <h2 id=${TITLE_ID}>${t("stop_dialog_title")}</h2>
      <p>${t("stop_dialog_body")}</p>
      <button type="button" class="dialog-dock" data-dialog-initial @click=${handlers.onDock}>${t("stop_dialog_dock")}</button>
      <button type="button" class="dialog-start-all" @click=${handlers.onStartAll}>${t("stop_dialog_start_all")}</button>
    </div>
  </dialog>
`;
