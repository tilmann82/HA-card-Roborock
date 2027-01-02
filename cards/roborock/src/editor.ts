import { css, html, LitElement, type TemplateResult } from "lit";
import {
  ALL_AREAS_VISIBLE,
  computeHelper,
  computeLabel,
  editorSchema,
  MAP_MAX_HEIGHT_MAX,
  MAP_MAX_HEIGHT_MIN,
} from "./editor-schema";
import type { RoborockCardConfig } from "./types";

type EditorData = Partial<RoborockCardConfig>;

const MAX_HEIGHT_ERROR = `Bitte eine ganze Zahl von ${MAP_MAX_HEIGHT_MIN} bis ${MAP_MAX_HEIGHT_MAX} eingeben.`;
const GRID_HEIGHT_HINT =
  "Bei fester Höhe im Raster erhält das Kartenbild nur die Resthöhe. Für ein großes Kartenbild ‚Karte links‘ oder ‚Karte rechts‘ wählen oder ‚Höhe folgt Breite‘ mit automatischer Höhe nutzen.";

const isEmpty = (value: unknown): boolean => value === undefined || value === null || value === "";

const isValidMaxHeight = (value: unknown): boolean =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= MAP_MAX_HEIGHT_MIN &&
  value <= MAP_MAX_HEIGHT_MAX;

/** Visual editor with `ha-form`; schema depends on the data (ADR 0008, Z-2). */
export class RoborockCardEditor extends LitElement {
  static override properties = {
    hass: { attribute: false },
    _data: { state: true },
    _errors: { state: true },
  };

  static override styles = css`
    ha-alert {
      display: block;
      margin-block: 8px 0;
    }
  `;

  declare hass?: unknown;
  declare private _data: EditorData;
  declare private _errors: Record<string, string>;

  constructor() {
    super();
    this._data = {};
    this._errors = {};
  }

  setConfig(config: EditorData): void {
    this._data = config;
    this._errors = {};
  }

  protected override render(): TemplateResult {
    const data = this._data;
    const showHint = data.layout !== "map_left" && data.layout !== "map_right";
    const language = (this.hass as { language?: string } | undefined)?.language;
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this._formData(data)}
        .schema=${editorSchema(data)}
        .error=${this._errors}
        .computeLabel=${(field: { name: string }) => computeLabel(field, language)}
        .computeHelper=${(field: { name: string }) => computeHelper(field, data)}
        @value-changed=${this._onValueChanged}
      ></ha-form>
      ${showHint ? html`<ha-alert alert-type="info">${GRID_HEIGHT_HINT}</ha-alert>` : null}
    `;
  }

  private _formData(data: EditorData): Record<string, unknown> {
    const twoColumn = data.layout === "map_left" || data.layout === "map_right";
    return {
      layout: "standard",
      ...(twoColumn ? { column_ratio: "1-1" } : {}),
      ...data,
      areas: { ...ALL_AREAS_VISIBLE, ...data.areas },
    };
  }

  private _onValueChanged(
    event: CustomEvent<{ value: EditorData & Record<string, unknown> }>,
  ): void {
    event.stopPropagation();
    const previous = this._data;
    const { map_max_height: maxHeight, ...rest } = event.detail.value;
    const sent: EditorData = rest;
    // Defaults are shown in the form but only written once the user changes them.
    if (previous.layout === undefined && sent.layout === "standard") delete sent.layout;
    if (previous.column_ratio === undefined && sent.column_ratio === "1-1")
      delete sent.column_ratio;

    const hasValue = !isEmpty(maxHeight) && sent.map_height_follows_width === true;
    const invalid = hasValue && !isValidMaxHeight(maxHeight);
    if (hasValue && !invalid) sent.map_max_height = maxHeight as number;
    this._data = invalid ? { ...sent, map_max_height: maxHeight as number } : sent;
    this._errors = invalid ? { map_max_height: MAX_HEIGHT_ERROR } : {};
    // Only the invalid height changed: nothing to pass on.
    const { map_max_height: _previousHeight, ...previousSent } = previous;
    if (invalid && JSON.stringify(previousSent) === JSON.stringify(sent)) return;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: sent },
        bubbles: true,
        composed: true,
      }),
    );
  }
}

if (!customElements.get("roborock-card-editor")) {
  customElements.define("roborock-card-editor", RoborockCardEditor);
}
