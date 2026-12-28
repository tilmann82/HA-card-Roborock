import { html, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { styleMap } from "lit/directives/style-map.js";
import type { FrameModeName } from "../core/layout";
import { type Crop, cropStyle } from "../core/map-crop";
import type { MapViewModel } from "../core/map-view-model";
import type { Translate } from "../i18n";
import { alertIcon, mapIcon, unavailableIcon } from "./icons";

export interface MapHandlers {
  onLoad: (event: Event) => void;
  onError: () => void;
}

/** Display frame of the map: mode, ratios and crop, the ratios and the crop only while they apply. */
export interface MapFrame {
  /** Frame mode (ADR 0008 Z-5); default "clamped" (v0.4.1). */
  mode?: FrameModeName;
  /** Clamped ratio (clamped, reference, fill). */
  ratio: number | null;
  /** Unclamped ratio (follow). */
  raw?: number | null;
  /** map_max_height in px; only used in follow. */
  maxHeight?: number;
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

/** Frame variables: follow uses `raw` and the maximum height only while a crop is shown (AC-285). */
function ratioStyle({ mode, ratio, raw, maxHeight, crop }: MapFrame): Record<string, string> {
  if (mode !== "follow") return ratio === null ? {} : { "--rc-frame-ratio": String(ratio) };
  if (!crop || raw === null || raw === undefined) return {};
  return {
    "--rc-frame-ratio": String(raw),
    ...(maxHeight === undefined ? {} : { "--rc-map-max": `${maxHeight}px` }),
  };
}

function frameStyle(frame: MapFrame): Record<string, string> {
  return {
    ...ratioStyle(frame),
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
  const mode = frame.mode ?? "clamped";
  const shown: MapFrame = withImage ? frame : { mode, ratio: null, crop: null };
  return html`<div
    class="map"
    data-state=${vm.kind}
    data-frame=${mode}
    data-crop=${ifDefined(shown.crop ? "" : undefined)}
    style=${styleMap(frameStyle(shown))}
    aria-busy=${ifDefined(vm.kind === "loading" ? "true" : undefined)}
  >
    ${content(vm, device, t, handlers)}
  </div>`;
};
