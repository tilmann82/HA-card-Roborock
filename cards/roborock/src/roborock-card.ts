import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { validateConfig } from "./config";
import type { Hass, RoborockCardConfig } from "./types";

export class RoborockCard extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
  };

  // `declare` verhindert, dass Klassenfelder die reaktiven Lit-Accessoren überschatten.
  declare hass?: Hass;
  declare _config?: RoborockCardConfig;

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
  }

  getCardSize(): number {
    return 2;
  }

  static getStubConfig(hass?: Hass): Partial<RoborockCardConfig> {
    const registry = hass?.entities ?? {};
    const vacuum = Object.values(registry).find(
      (entry) => entry.entity_id.startsWith("vacuum.") && entry.platform === "roborock",
    );
    return vacuum ? { entity: vacuum.entity_id } : {};
  }

  static override styles = css`
    :host {
      display: block;
    }
  `;

  // Nur neu rendern, wenn sich die eigene Entität oder die Konfiguration ändert (HA setzt
  // `hass` bei jeder Zustandsänderung irgendeiner Entität neu).
  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (!this._config || changed.has("_config") || !changed.has("hass")) return true;
    const entityId = this._config.entity;
    const previous = changed.get("hass") as Hass | undefined;
    return previous?.states[entityId] !== this.hass?.states[entityId];
  }

  protected override render() {
    if (!this._config) return nothing;
    return html`<ha-card></ha-card>`;
  }
}

if (!customElements.get("roborock-card")) {
  customElements.define("roborock-card", RoborockCard);
}
