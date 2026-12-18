import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { validateConfig } from "./config";
import type { __CLASS__CardConfig, Hass } from "./types";

export class __CLASS__Card extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _config: { state: true },
  };

  // `declare` verhindert, dass Klassenfelder die reaktiven Lit-Accessoren überschatten.
  declare hass?: Hass;
  declare _config?: __CLASS__CardConfig;

  setConfig(config: unknown): void {
    this._config = validateConfig(config);
  }

  getCardSize(): number {
    return 2;
  }

  static getStubConfig(): Partial<__CLASS__CardConfig> {
    return { entity: "input_number.demo_temperature" };
  }

  static override styles = css`
    :host {
      display: block;
    }
    ha-card {
      padding: 16px;
      border-radius: var(--ha-card-border-radius, 12px);
      container-type: inline-size;
    }
    .title {
      color: var(--secondary-text-color);
      font-size: 0.8125rem; /* Footnote */
      line-height: 1.25;
      letter-spacing: 0.01em;
      margin-bottom: 4px;
    }
    .value {
      color: var(--primary-text-color);
      font-size: clamp(1.75rem, 12cqi, 2.75rem);
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }
    .unit {
      color: var(--secondary-text-color);
      font-size: 0.5em;
      font-weight: 400;
      margin-left: 4px;
    }
    .unavailable {
      color: var(--secondary-text-color);
      font-size: 1.0625rem;
      font-weight: 400;
      letter-spacing: normal;
    }
    @media (prefers-reduced-motion: reduce) {
      * {
        transition-duration: 0.01ms !important;
      }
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
    const entity = this.hass?.states[this._config.entity];
    const title = this._config.name ?? entity?.attributes.friendly_name ?? this._config.entity;

    return html`
      <ha-card>
        <div class="title">${title}</div>
        ${
          !entity || entity.state === "unavailable"
            ? html`<div class="value unavailable" role="status">nicht verfügbar</div>`
            : html`<div class="value">
                ${entity.state}<span class="unit">${entity.attributes.unit_of_measurement ?? ""}</span>
              </div>`
        }
      </ha-card>
    `;
  }
}

if (!customElements.get("__NAME__-card")) {
  customElements.define("__NAME__-card", __CLASS__Card);
}
