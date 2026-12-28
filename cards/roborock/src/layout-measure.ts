/** DOM adapter of the "Automatisch" column ratio (ADR 0008 Z-7): reads the split columns, writes nothing. */
export interface ColumnMeasurement {
  /** Width of both columns without the gap, in px. */
  total: number;
  /** Reference height of the map frame, in px (at least 120). */
  refHeight: number;
}

/** Smallest height of the map frame (ADR 0008 Z-7, as the fill height of Z-5). */
const MIN_REF_HEIGHT = 120;

const FRAME = ".map, .skeleton.map-block";

/** Inner height of an element (without its block padding). */
function innerHeight(element: Element): number {
  const style = getComputedStyle(element);
  const padding =
    (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  return element.clientHeight - padding;
}

/** Fixed height: inner height of ha-card minus the block padding of the view (the view itself grows with content). */
function fixedAvailable(view: Element): number {
  const card = view.closest("ha-card");
  const cardInner = card === null ? view.clientHeight : innerHeight(card);
  const style = getComputedStyle(view);
  const padding =
    (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  return cardInner - padding;
}

/**
 * Measures both columns of a split view. The overhead of the map column (heading, progress, gaps) is its height
 * minus the frame height. Automatic height: the rest column gives the height; fixed height: the inner height of the
 * view. `null` without a split view with both columns and a frame.
 */
export function measureColumns(root: ParentNode): ColumnMeasurement | null {
  const view = root.querySelector('.view[data-layout="split"]');
  if (view === null) return null;
  const columns = [...view.querySelectorAll(".layout-column")];
  const mapColumn = columns.find((column) => column.querySelector(FRAME) !== null);
  const restColumn = columns.find((column) => column !== mapColumn);
  const frame = mapColumn?.querySelector(FRAME);
  if (!mapColumn || !restColumn || !frame) return null;

  const mapBox = mapColumn.getBoundingClientRect();
  const restBox = restColumn.getBoundingClientRect();
  const total = mapBox.width + restBox.width;
  if (total <= 0) return null;

  const overhead = mapBox.height - frame.getBoundingClientRect().height;
  const available =
    view.getAttribute("data-height") === "fixed" ? fixedAvailable(view) : restBox.height;
  return { total, refHeight: Math.max(MIN_REF_HEIGHT, available - overhead) };
}
