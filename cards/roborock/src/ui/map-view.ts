import { html, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { MapViewModel } from "../core/map-view-model";
import type { Translate } from "../i18n";
import { alertIcon, mapIcon, unavailableIcon } from "./icons";

export interface MapHandlers {
  onLoad: () => void;
  onError: () => void;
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

/** The map frame: always the same reserved area; the content depends on `vm.kind`. */
export const renderMap = (vm: MapViewModel, device: string, t: Translate, handlers: MapHandlers) =>
  html`<div
    class="map"
    data-state=${vm.kind}
    aria-busy=${ifDefined(vm.kind === "loading" ? "true" : undefined)}
  >
    ${content(vm, device, t, handlers)}
  </div>`;
