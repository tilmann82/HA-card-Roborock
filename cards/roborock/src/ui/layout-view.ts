import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import type { LayoutPlan } from "../core/layout";
import type { Translate } from "../i18n";
import type { Area } from "../types";

/** Rendered content per area; a missing or `nothing` slot is an empty region (ADR 0008, Z-3). */
export type RegionSlots = Partial<Record<Area, TemplateResult | typeof nothing>>;

/** Extra ARIA attributes of a region: descriptive `aria-label` and `aria-busy` (the name still comes from the heading). */
export interface RegionAria {
  label?: string;
  busy?: boolean;
  /** `ha-card` is the region (named by this heading): the section carries neither role nor `aria-labelledby`. */
  plain?: boolean;
}
type Labels = Partial<Record<Area, RegionAria>>;

type NamedArea = Exclude<Area, "dock">;

const NAME_KEYS = {
  map: "region_map",
  job: "region_job",
  controls: "region_controls",
} as const satisfies Record<NamedArea, string>;

/**
 * One region: a named `section` whose heading is for screen readers only. In "Standard" the `section` has
 * no box of its own (`display: contents`); `role="region"` stays explicit for WebKit.
 */
function region(
  area: NamedArea,
  content: TemplateResult,
  t: Translate,
  idBase: string,
  aria: RegionAria | undefined,
) {
  const headingId = `${idBase}-region-${area}`;
  const plain = aria?.plain === true;
  return html`<section class="region region-${area}" role=${ifDefined(plain ? undefined : "region")} aria-labelledby=${ifDefined(plain ? undefined : headingId)} aria-label=${ifDefined(aria?.label)} aria-busy=${ifDefined(aria?.busy ? "true" : undefined)}>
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

/**
 * Renders the visible areas of a layout plan in DOM order; hidden areas leave no DOM.
 *
 * `twoColumn` is set for the templates "Karte links/rechts". Their areas always sit in the same two keyed
 * wrappers (map, rest): `layout-column` in the split, `layout-flow` (no box) below 800 px. A change of the
 * width then only moves or relabels the wrappers, the map image stays the same element (AC-274).
 */
export function renderLayout(
  plan: LayoutPlan,
  slots: RegionSlots,
  t: Translate,
  idBase: string,
  labels: Labels = {},
  twoColumn = false,
): TemplateResult {
  const shown = plan.columns.flat();
  const rest = shown.filter((name) => name !== "map");
  const split = plan.kind === "split";
  if (!split && !(twoColumn && shown.includes("map") && rest.length > 0)) {
    return html`${shown.map((name) => area(name, slots, t, idBase, labels))}`;
  }
  const columns: Area[][] = split ? plan.columns : [["map"], rest];
  return html`${repeat(
    columns,
    (column) => (column.includes("map") ? "map" : "rest"),
    (column) =>
      html`<div class=${split ? "layout-column" : "layout-flow"}>${column.map((name) => area(name, slots, t, idBase, labels))}</div>`,
  )}`;
}
