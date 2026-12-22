import { html, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { styleMap } from "lit/directives/style-map.js";
import { type Crop, cropStyle } from "../core/map-crop";
import type { MapViewModel } from "../core/map-view-model";
import type { Translate } from "../i18n";
import { alertIcon, mapIcon, unavailableIcon } from "./icons";

export interface MapHandlers {
  onLoad: (event: Event) => void;
  onError: () => void;
}

/** Display frame of the map: the clamped ratio and the crop, both only while they apply. */
export interface MapFrame {
  ratio: number | null;
  crop: Crop | null;
}

const message = (icon: TemplateResult, title: string, hint: string) =>
  html`${icon}<span class="map-title">${title}</span><span class="map-hint">${hint}</span>`;

function content(
  vm: MapViewModel,
  device: string,
  t: Translate,
  handlers: MapHandlers,
): TemplateResult {
  switch (vm.kind) {
    case "loading":
    case "ready":
      return html`<img
        src=${ifDefined(vm.src ?? undefined)}
        alt=${t("map_alt").replace("{device}", device)}
        @load=${handlers.onLoad}
        @error=${handlers.onError}
      />`;
    case "empty":
      return message(mapIcon(), t("map_empty_title"), t("map_empty_hint"));
    case "unavailable":
      return message(unavailableIcon(), t("map_unavailable_title"), t("map_unavailable_hint"));
    case "error":
      return html`<div role="status" class="map-message">
        ${message(alertIcon(), t("map_error_title"), t("map_error_hint"))}
      </div>`;
  }
}

function frameStyle(frame: MapFrame): Record<string, string> {
  return {
    ...(frame.ratio === null ? {} : { "--rc-frame-ratio": String(frame.ratio) }),
    ...(frame.crop ? cropStyle(frame.crop) : {}),
  };
}

/** The map frame: always the same reserved area; the content depends on `vm.kind`. */
export const renderMap = (
  vm: MapViewModel,
  device: string,
  t: Translate,
  handlers: MapHandlers,
  frame: MapFrame,
) => {
  const withImage = vm.kind === "loading" || vm.kind === "ready";
  const shown: MapFrame = withImage ? frame : { ratio: null, crop: null };
  return html`<div
    class="map"
    data-state=${vm.kind}
    data-crop=${ifDefined(shown.crop ? "" : undefined)}
    style=${styleMap(frameStyle(shown))}
    aria-busy=${ifDefined(vm.kind === "loading" ? "true" : undefined)}
  >
    ${content(vm, device, t, handlers)}
  </div>`;
};
