import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { AutoColumnResult } from "../auto-column";
import {
  AREAS,
  areaHasContent,
  bannerPlace,
  type FrameModeName,
  type LayoutPlan,
} from "../core/layout";
import type { PercentValue, StatusViewModel } from "../core/view-model";
import { fill, type TextKey, type Translate } from "../i18n";
import type { Area, AreaVisibility, ColumnRatio, LayoutName } from "../types";
import { alertIcon, infoIcon, unavailableIcon } from "./icons";
import { type RegionAria, type RegionSlots, renderLayout } from "./layout-view";
import { placeholder as jobSkeleton } from "./run-list-view";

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
  /** Set when `ha-card` is the scroll region and carries the name of the region "Karte". */
  mapAria?: RegionAria;
  /** Replaces the plain error text of the view model (interrupted run, AC-120). */
  banner?: BannerContent | null;
  /** Visible areas and their order; default: all four areas in the "Standard" layout. */
  plan?: LayoutPlan;
  /** Template name; "Karte links/rechts" keep their two keyed wrappers below 800 px (AC-274). */
  layout?: LayoutName;
  /** Configured column ratio; the CSS reads it as `data-ratio` (AC-257). Default "1-1". */
  ratio?: ColumnRatio;
  /** Visible areas; decides where the banner sits (AC-265). Default: all four. */
  areas?: AreaVisibility;
  /** Unique per card instance; the ids of the region headings derive from it. */
  idBase?: string;
  /** Frame mode of the map; the skeleton takes it as well (ADR 0008 Z-5). Default "clamped". */
  frame?: FrameModeName;
  /** Fixed grid height of the section view (ADR 0008 Z-6). Default "auto". */
  height?: "fixed" | "auto";
  /** Measured column of "Automatisch" (ADR 0008 Z-7); none before the first measurement. */
  measured?: AutoColumnResult | null;
  /** The job skeleton reserves the mode line (AC-301). */
  reserve_mode_line?: boolean;
}

/** Column variables of "Automatisch"; no attribute before the first measurement (the CSS then keeps 1 : 1). */
const measuredStyle = (measured: AutoColumnResult | null | undefined): string | undefined =>
  measured
    ? `--rc-map-col: ${measured.mapColumn}px; --rc-ref-h: ${measured.refHeight}px`
    : undefined;

const ALL_AREAS_PLAN: LayoutPlan = {
  kind: "standard",
  side: null,
  columns: [[...AREAS]],
};

const ALL_VISIBLE: AreaVisibility = { map: true, job: true, controls: true, dock: true };

const visibleAreas = (plan: LayoutPlan | undefined): Area[] =>
  (plan ?? ALL_AREAS_PLAN).columns.flat();

const isTwoColumn = (layout: LayoutName | undefined): boolean =>
  layout === "map_left" || layout === "map_right";

/** Puts the parts into the regions of the plan: Karte, Auftrag, Bedienung, Dock. */
function arrange(
  { controls, rooms, settings, dock, job, jobAria, mapAria, plan, layout, idBase }: StatusSlots,
  t: Translate,
  mapRegion: TemplateResult,
  controlsLead: TemplateResult | typeof nothing = nothing,
) {
  const regions: RegionSlots = {
    map: mapRegion,
    job,
    controls: html`${controlsLead}${controlsSlot(controls)} ${rooms} ${settings}`,
    dock,
  };
  return renderLayout(
    plan ?? ALL_AREAS_PLAN,
    regions,
    t,
    idBase ?? "rc",
    { job: jobAria, map: mapAria },
    isTwoColumn(layout),
  );
}

/** Where a banner-like part goes: the end of the region Karte or the start of the region Bedienung (AC-265). */
function placed(
  slots: StatusSlots,
  part: TemplateResult | typeof nothing,
): { afterMap: TemplateResult | typeof nothing; beforeControls: TemplateResult | typeof nothing } {
  const place = bannerPlace(slots.areas ?? ALL_VISIBLE);
  return {
    afterMap: place === "after-map" ? part : nothing,
    beforeControls: place === "before-controls" ? part : nothing,
  };
}

function ready(vm: StatusViewModel, t: Translate, slots: StatusSlots) {
  const { map, mapBar, banner } = slots;
  const shown = banner === undefined ? { label: null, text: vm.error } : banner;
  const { afterMap, beforeControls } = placed(slots, errorBanner(shown));
  return arrange(
    slots,
    t,
    html`${map}
      <div class="status-header">
        <h3 aria-live="polite">${vm.status}</h3>
        ${metrics(vm, t)} ${mapBar}
      </div>
      ${progressBar(vm.progress, t)} ${afterMap}`,
    beforeControls,
  );
}

function unavailable(vm: StatusViewModel, t: Translate, slots: StatusSlots) {
  const { map, mapBar } = slots;
  const hasValues = [vm.battery, vm.progress].some((value) => value?.percent != null);
  const hint = t(hasValues ? "unavailable_stale_hint" : "unavailable_hint");
  // Without the region Karte the message becomes a notice in front of the controls (AC-265).
  const notice = html`<div class="notice" role="status">${unavailableIcon()}<div><p class="notice-title">${t("unavailable")}</p><p>${hint}</p></div></div>`;
  const { beforeControls } = placed(slots, notice);
  return arrange(
    slots,
    t,
    html`${map}
      <div class="status-header">
        <h3 aria-live="polite">${unavailableIcon()}${t("unavailable")}</h3>
        <p class="hint">${hint}</p>
        ${metrics(vm, t)} ${mapBar}
      </div>
      ${progressBar(vm.progress, t)}`,
    beforeControls,
  );
}

const skeletonMetric = () =>
  html`<div class="skeleton-metric">
    <div class="skeleton bar-label"></div>
    <div class="skeleton bar-value"></div>
  </div>`;

/** Skeleton per visible area in the regions of the ready state (no layout jump, AC-269). */
function loading(
  t: Translate,
  {
    plan = ALL_AREAS_PLAN,
    layout,
    dock,
    idBase,
    frame = "clamped",
    reserve_mode_line = false,
  }: StatusSlots,
) {
  const shown = visibleAreas(plan);
  // "Standard" is the v0.4.1 skeleton with the dock behind it; in the templates the dock sits in its column.
  const standard = plan.kind === "standard";
  const skeleton: RegionSlots = {
    map: html`<div class="skeleton map-block" data-frame=${frame}></div>
      <div class="status-header">
        <div class="skeleton-title"><div class="skeleton bar-title"></div></div>
        <div class="skeleton-metrics">${skeletonMetric()} ${skeletonMetric()}</div>
      </div>
      <div class="skeleton track"></div>`,
    // With all four areas "Standard" keeps the skeleton of v0.4.1 (no job part).
    job:
      standard && AREAS.every((area) => shown.includes(area))
        ? nothing
        : html`<div class="job">${jobSkeleton(false, reserve_mode_line)}</div>`,
    controls: html`<div class="skeleton controls-block"></div>`,
    ...(standard ? {} : { dock }),
  };
  const withoutDock: LayoutPlan = {
    ...plan,
    columns: plan.columns.map((column) => column.filter((area) => area !== "dock")),
  };
  return html`
  <div class="placeholder" data-layout=${plan.kind} aria-busy="true">
    <div role="status" class="visually-hidden">${t("loading")}</div>
    ${renderLayout(standard ? withoutDock : plan, skeleton, t, idBase ?? "rc", {}, isTwoColumn(layout))}
  </div>
  ${standard ? dock : nothing}
`;
}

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

const EMPTY_HINT: Partial<Record<Area, TextKey>> = {
  dock: "empty_hint_dock",
  job: "empty_hint_job",
};

/** The single notice that replaces all areas when none of them has content (AC-268). */
function emptyState(empty: Area[], t: Translate) {
  const names = empty.map((area) => (area === "dock" ? t("dock_title") : t(`region_${area}`)));
  const list =
    names.length < 2
      ? names.join("")
      : `${names.slice(0, -1).join(", ")} ${t("empty_and")} ${names.at(-1)}`;
  const only = empty.length === 1 ? empty[0] : undefined;
  const hint = t((only && EMPTY_HINT[only]) || "empty_hint");
  return html`<div class="notice info" role="status">${infoIcon()}<div><p class="notice-title">${fill(t("empty_title"), { names: list })}</p><p>${hint}</p></div></div>`;
}

/** The visible areas when none of them has content (known vacuum), else none. */
function emptyAreas({ plan, dock, job }: StatusSlots): Area[] {
  const content = {
    vacuumKnown: true,
    hasDock: dock !== undefined && dock !== nothing,
    hasJob: job !== undefined && job !== nothing,
  };
  const shown = visibleAreas(plan);
  return shown.some((area) => areaHasContent(area, content)) ? [] : shown;
}

/** The ready or unavailable view, or the empty state when no visible area has content. */
function known(
  view: (vm: StatusViewModel, t: Translate, slots: StatusSlots) => TemplateResult,
  vm: StatusViewModel,
  t: Translate,
  slots: StatusSlots,
) {
  const empty = emptyAreas(slots);
  return empty.length > 0 ? emptyState(empty, t) : view(vm, t, slots);
}

function body(vm: StatusViewModel, t: Translate, slots: StatusSlots): TemplateResult {
  switch (vm.kind) {
    case "loading":
      return loading(t, slots);
    case "unavailable":
      return known(unavailable, vm, t, slots);
    case "config_error":
      return configError(vm.config_error?.entity_id ?? "", t);
    case "ready":
      return known(ready, vm, t, slots);
  }
}

/** The slots are shown in the ready and unavailable views (the map first). */
export const renderStatusView = (vm: StatusViewModel, t: Translate, slots: StatusSlots = {}) => {
  const plan = slots.plan ?? ALL_AREAS_PLAN;
  return html`<section class="view" data-kind=${vm.kind} data-layout=${plan.kind} data-side=${ifDefined(plan.side ?? undefined)} data-ratio=${slots.ratio ?? "1-1"} data-height=${slots.height ?? "auto"} ?data-stale=${vm.stale} ?data-measured=${Boolean(slots.measured)} style=${ifDefined(measuredStyle(slots.measured))}>${body(vm, t, slots)}</section>`;
};
