import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { AREAS, type LayoutPlan } from "../core/layout";
import type { PercentValue, StatusViewModel } from "../core/view-model";
import type { Translate } from "../i18n";
import { alertIcon, unavailableIcon } from "./icons";
import { type RegionAria, type RegionSlots, renderLayout } from "./layout-view";

const metric = (label: string, value: PercentValue) =>
  html`<div class="metric"><dt>${label}</dt><dd>${value.text}</dd></div>`;

function metrics(vm: StatusViewModel, t: Translate) {
  if (!vm.battery && !vm.progress) return nothing;
  return html`<dl class="metrics">
    ${vm.battery ? metric(t("battery"), vm.battery) : nothing}
    ${vm.progress ? metric(t("progress"), vm.progress) : nothing}
  </dl>`;
}

function progressBar(progress: PercentValue | null, t: Translate) {
  if (!progress) return nothing;
  const percent = progress.percent;
  return html`<div
    class="progress"
    role="progressbar"
    aria-label=${t("progress")}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow=${ifDefined(percent ?? undefined)}
    style=${`--progress: ${(percent ?? 0) / 100}`}
  >
    <div class="fill"></div>
  </div>`;
}

/** Content of the error banner: the "Interrupted" label (AC-120) and/or the error text. */
export interface BannerContent {
  label: string | null;
  text: string | null;
}

const errorBanner = (banner: BannerContent | null) =>
  banner === null || (banner.label === null && banner.text === null)
    ? nothing
    : html`<div class="error-banner" role="alert">${alertIcon()}<span>${
        banner.label === null
          ? banner.text
          : html`<span class="error-label">${banner.label}</span>${banner.text === null ? nothing : html` ${banner.text}`}`
      }</span></div>`;

/** The controls slot: the given controls (own `.controls` element) or an empty slot. */
const controlsSlot = (controls?: TemplateResult) => controls ?? html`<div class="controls"></div>`;

/** Parts the card passes into the ready and unavailable views. */
export interface StatusSlots {
  controls?: TemplateResult;
  map?: TemplateResult;
  /** Current room and map select; the last child of the status header (design brief, increment 8). */
  mapBar?: TemplateResult | typeof nothing;
  /** Room area below the controls; the ready and the unavailable view show it (AC-124). */
  rooms?: TemplateResult;
  /** Settings area right after the room area, or after the controls without one (AC-217). */
  settings?: TemplateResult | typeof nothing;
  /** Dock section after the settings area; shown while loading as well (a missing vacuum locks it, AC-237). */
  dock?: TemplateResult | typeof nothing;
  /** Job area (increment 14): between progress/error and the controls. */
  job?: TemplateResult | typeof nothing;
  /** `aria-label` ("Reinigungsauftrag, Ganzes Haus") and `aria-busy` of the region "Auftrag". */
  jobAria?: RegionAria;
  /** Replaces the plain error text of the view model (interrupted run, AC-120). */
  banner?: BannerContent | null;
  /** Visible areas and their order; default: all four areas in the "Standard" layout. */
  plan?: LayoutPlan;
  /** Unique per card instance; the ids of the region headings derive from it. */
  idBase?: string;
}

const ALL_AREAS_PLAN: LayoutPlan = {
  kind: "standard",
  side: null,
  columns: [[...AREAS]],
};

/** Puts the parts into the regions of the plan: Karte, Auftrag, Bedienung, Dock. */
function arrange(
  { controls, rooms, settings, dock, job, jobAria, plan, idBase }: StatusSlots,
  t: Translate,
  mapRegion: TemplateResult,
) {
  const regions: RegionSlots = {
    map: mapRegion,
    job,
    controls: html`${controlsSlot(controls)} ${rooms} ${settings}`,
    dock,
  };
  return renderLayout(plan ?? ALL_AREAS_PLAN, regions, t, idBase ?? "rc", { job: jobAria });
}

function ready(vm: StatusViewModel, t: Translate, slots: StatusSlots) {
  const { map, mapBar, banner } = slots;
  const shown = banner === undefined ? { label: null, text: vm.error } : banner;
  return arrange(
    slots,
    t,
    html`${map}
      <div class="status-header">
        <h3 aria-live="polite">${vm.status}</h3>
        ${metrics(vm, t)} ${mapBar}
      </div>
      ${progressBar(vm.progress, t)} ${errorBanner(shown)}`,
  );
}

function unavailable(vm: StatusViewModel, t: Translate, slots: StatusSlots) {
  const { map, mapBar } = slots;
  const hasValues = [vm.battery, vm.progress].some((value) => value?.percent != null);
  return arrange(
    slots,
    t,
    html`${map}
      <div class="status-header">
        <h3 aria-live="polite">${unavailableIcon()}${t("unavailable")}</h3>
        <p class="hint">${t(hasValues ? "unavailable_stale_hint" : "unavailable_hint")}</p>
        ${metrics(vm, t)} ${mapBar}
      </div>
      ${progressBar(vm.progress, t)}`,
  );
}

const skeletonMetric = () =>
  html`<div class="skeleton-metric">
    <div class="skeleton bar-label"></div>
    <div class="skeleton bar-value"></div>
  </div>`;

const loading = (t: Translate, dock?: StatusSlots["dock"]) => html`
  <div class="placeholder" aria-busy="true">
    <div role="status" class="visually-hidden">${t("loading")}</div>
    <div class="skeleton map-block"></div>
    <div class="status-header">
      <div class="skeleton-title"><div class="skeleton bar-title"></div></div>
      <div class="skeleton-metrics">${skeletonMetric()} ${skeletonMetric()}</div>
    </div>
    <div class="skeleton track"></div>
    <div class="skeleton controls-block"></div>
  </div>
  ${dock}
`;

const configError = (entityId: string, t: Translate) => html`
  <div class="notice">
    ${alertIcon()}
    <div>
      <p class="notice-title">${t("config_error_title")}</p>
      <p><code>${entityId}</code></p>
      <p>${t("config_error_hint")}</p>
    </div>
  </div>
`;

function body(vm: StatusViewModel, t: Translate, slots: StatusSlots): TemplateResult {
  switch (vm.kind) {
    case "loading":
      return loading(t, slots.dock);
    case "unavailable":
      return unavailable(vm, t, slots);
    case "config_error":
      return configError(vm.config_error?.entity_id ?? "", t);
    case "ready":
      return ready(vm, t, slots);
  }
}

/** The slots are shown in the ready and unavailable views (the map first). */
export const renderStatusView = (vm: StatusViewModel, t: Translate, slots: StatusSlots = {}) =>
  html`<section class="view" data-kind=${vm.kind} ?data-stale=${vm.stale}>${body(vm, t, slots)}</section>`;
