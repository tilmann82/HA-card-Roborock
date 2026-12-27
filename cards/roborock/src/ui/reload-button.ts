import { html } from "lit";
import type { Translate } from "../i18n";

/** The "Reload" button of the room list; inert while a reload runs. */
export function reloadButton(reloading: boolean, t: Translate, onReload: () => void) {
  return html`<button
    type="button"
    class="rooms-reload"
    aria-disabled=${reloading ? "true" : "false"}
    @click=${onReload}
  >
    ${t(reloading ? "rooms_reloading" : "rooms_reload")}
  </button>`;
}
