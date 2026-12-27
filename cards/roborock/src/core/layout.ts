/** Pure layout core (ADR 0008, Z-3 to Z-8). */
import type { Area, AreaVisibility, LayoutName } from "../types";

export const AREAS: readonly Area[] = ["map", "job", "controls", "dock"];

export interface LayoutPlan {
  kind: "standard" | "stack" | "split";
  /** Side of the map column; `null` unless `kind` is "split". */
  side: "left" | "right" | null;
  /** Visible areas per column in DOM order (= visual order, left to right, top to bottom). */
  columns: Area[][];
}

export interface PlanInput {
  layout: LayoutName;
  areas: AreaVisibility;
  /** Container width of at least 800 px. */
  wide: boolean;
}

export function planLayout({ layout, areas, wide }: PlanInput): LayoutPlan {
  const shown = AREAS.filter((area) => areas[area]);
  if (layout === "standard") return { kind: "standard", side: null, columns: [shown] };

  const rest = shown.filter((area) => area !== "map");
  const split = (layout === "map_left" || layout === "map_right") && wide;
  if (!split || !areas.map || rest.length === 0) {
    return { kind: "stack", side: null, columns: [shown] };
  }
  const side = layout === "map_left" ? "left" : "right";
  return { kind: "split", side, columns: side === "left" ? [["map"], rest] : [rest, ["map"]] };
}

export function bannerPlace(areas: AreaVisibility): "after-map" | "before-controls" | null {
  if (areas.map) return "after-map";
  return areas.controls ? "before-controls" : null;
}

export function minColumns(areas: AreaVisibility): 3 | 6 {
  return areas.map || areas.controls ? 6 : 3;
}

export type FrameModeName = "reference" | "fill" | "follow" | "clamped";

export interface FrameModeInput {
  /** Fixed grid height (layout "grid" and numeric grid_options.rows). */
  fixed: boolean;
  /** map_height_follows_width. */
  follow: boolean;
  /** Two-column layout is active. */
  split: boolean;
  /** column_ratio is "auto". */
  ratio_auto: boolean;
}

export function frameMode({ fixed, follow, split, ratio_auto }: FrameModeInput): FrameModeName {
  if (split && ratio_auto) return "reference";
  if (fixed) return "fill";
  return follow ? "follow" : "clamped";
}

export interface AutoColumnInput {
  /** Unclamped ratio of the shown crop (`frame.raw`); `null` without a crop (1:1). */
  raw: number | null;
  /** Reference height of the map area in px. */
  refHeight: number;
  /** Width of both columns without gap in px. */
  total: number;
}

/** Smallest width the neighbour column keeps (ADR 0008, R-1). */
const MIN_NEIGHBOUR_WIDTH = 320;

/** Width of the map column in px. */
export function autoColumn({ raw, refHeight, total }: AutoColumnInput): number {
  const lower = total / 3;
  // Own assumption: below 480 px total the one-third limit wins over the neighbour minimum.
  const upper = Math.max(lower, Math.min((2 * total) / 3, total - MIN_NEIGHBOUR_WIDTH));
  return Math.min(upper, Math.max(lower, (raw ?? 1) * refHeight));
}

export interface AreaContent {
  vacuumKnown: boolean;
  hasDock: boolean;
  hasJob: boolean;
}

export function areaHasContent(area: Area, content: AreaContent): boolean {
  switch (area) {
    case "map":
    case "controls":
      return content.vacuumKnown;
    case "dock":
      return content.hasDock;
    case "job":
      return content.hasJob;
  }
}
