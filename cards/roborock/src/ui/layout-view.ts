import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import type { LayoutPlan } from "../core/layout";
import type { Translate } from "../i18n";
import type { Area } from "../types";

/** Rendered content per area; a missing or `nothing` slot is an empty region (ADR 0008, Z-3). */
export type RegionSlots = Partial<Record<Area, TemplateResult | typeof nothing>>;

/** Extra ARIA attributes of a region: descriptive `aria-label` and `aria-busy` (the name still comes from the heading). */
export interface RegionAria {
  label?: string;
  busy?: boolean;
}
type Labels = Partial<Record<Area, RegionAria>>;

type NamedArea = Exclude<Area, "dock">;

const NAME_KEYS = {
  map: "region_map",
  job: "region_job",
  controls: "region_controls",
} as const satisfies Record<NamedArea, string>;

/**
 * One region: a named `section` whose heading is for screen readers only. The `section` has no
 * box of its own (`display: contents`); `role="region"` stays explicit for WebKit.
 */
function region(
  area: NamedArea,
  content: TemplateResult,
  t: Translate,
  idBase: string,
  aria: RegionAria | undefined,
) {
  const headingId = `${idBase}-region-${area}`;
  return html`<section class="region region-${area}" role="region" aria-labelledby=${headingId} aria-label=${ifDefined(aria?.label)} aria-busy=${ifDefined(aria?.busy ? "true" : undefined)}>
    <h2 class="visually-hidden" id=${headingId}>${t(NAME_KEYS[area])}</h2>
    ${content}
  </section>`;
}

/** The dock slot is its own region (`section.dock` with its visible heading, see `renderDock`). */
function area(
  name: Area,
  slots: RegionSlots,
  t: Translate,
  idBase: string,
  labels: Labels,
): TemplateResult | typeof nothing {
  const content = slots[name];
  if (content === undefined || content === nothing) return nothing;
  return name === "dock" ? content : region(name, content, t, idBase, labels[name]);
}

/** Renders the visible areas of a layout plan in DOM order; hidden areas leave no DOM. */
export function renderLayout(
  plan: LayoutPlan,
  slots: RegionSlots,
  t: Translate,
  idBase: string,
  labels: Labels = {},
): TemplateResult {
  if (plan.kind !== "split") {
    return html`${plan.columns.flat().map((name) => area(name, slots, t, idBase, labels))}`;
  }
  return html`${plan.columns.map(
    (column) =>
      html`<div class="layout-column">${column.map((name) => area(name, slots, t, idBase, labels))}</div>`,
  )}`;
}
