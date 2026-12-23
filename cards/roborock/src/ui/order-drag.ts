import type { ReactiveController, ReactiveControllerHost } from "lit";
import { dropIndex } from "../core/room-selection";

/** Movement in px after which a press on the handle turns into a drag (AC-135). */
export const DRAG_THRESHOLD = 4;
/** Time after which the return animation of a released row is over (a little more than its 180 ms). */
export const SETTLE_MS = 220;

const MARKER_HEIGHT = 3;

/** What the order list needs to draw the drag (AC-135, AC-136). */
export interface OrderDragView {
  /** The lifted room; null while nothing is dragged. */
  draggingId: number | null;
  /** Vertical offset of the lifted row from its place in px. */
  offset: number;
  /** The insertion marker: end index and its vertical position inside the list; null without a drag. */
  marker: { index: number; y: number } | null;
  /** The row that glides back after the release or cancel. */
  settlingId: number | null;
}

export interface OrderDragOptions {
  /** The order must not change right now (the start call is pending, AC-138). */
  isLocked: () => boolean;
  /** The user dropped `id` so that it ends at `index` (only called for a changed position). */
  onDrop: (id: number, index: number) => void;
}

/** Row positions relative to the top of the list, so that scrolling does not invalidate them. */
interface Geometry {
  mids: number[];
  tops: number[];
  bottoms: number[];
  listHeight: number;
}

interface Press {
  id: number;
  pointerId: number;
  handle: HTMLElement;
  row: HTMLElement;
  list: HTMLElement;
  from: number;
  pressY: number;
  y: number;
  lifted: boolean;
  geometry: Geometry | null;
  index: number;
}

interface Settle {
  id: number;
  /** Top of the row at the moment it was released, in viewport coordinates. */
  fromTop: number;
  started: boolean;
}

/** Pointer-driven reordering of the order list; the DOM order only changes through `onDrop` (ADR 0006). */
export class OrderDrag implements ReactiveController {
  private press: Press | null = null;
  private settle: Settle | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private removeSettleListener: (() => void) | undefined;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly options: OrderDragOptions,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  hostDisconnected(): void {
    this.finish(false);
    this.clearSettle();
  }

  get view(): OrderDragView {
    const press = this.press?.lifted ? this.press : null;
    return {
      draggingId: press?.id ?? null,
      offset: press ? press.y - press.pressY : 0,
      marker: press?.geometry ? { index: press.index, y: markerY(press.geometry, press) } : null,
      settlingId: this.settle?.id ?? null,
    };
  }

  /** Pointer down on a handle; only the primary pointer with the primary button starts a press. */
  start(event: PointerEvent, id: number): void {
    const handle = event.currentTarget;
    if (this.press || this.options.isLocked() || !event.isPrimary || event.button !== 0) return;
    if (!(handle instanceof HTMLElement)) return;
    const row = handle.closest("li");
    const list = row?.parentElement;
    if (!row || !list) return;
    this.clearSettle();
    this.press = {
      id,
      pointerId: event.pointerId,
      handle,
      row,
      list,
      from: [...list.querySelectorAll(":scope > li")].indexOf(row),
      pressY: event.clientY,
      y: event.clientY,
      lifted: false,
      geometry: null,
      index: 0,
    };
    try {
      // Captured from the start: a release outside the handle still reaches it.
      handle.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that is no longer active cannot be captured: no press, no drop.
      this.finish(false);
      return;
    }
    handle.addEventListener("pointermove", this.onMove);
    handle.addEventListener("pointerup", this.onUp);
    handle.addEventListener("pointercancel", this.onAbort);
    handle.addEventListener("lostpointercapture", this.onAbort);
  }

  /** Ends a running press or drag without a change; the lifted row glides back. */
  cancel(): void {
    this.finish(true);
  }

  /** Runs after each render: starts the glide of the released row from where it was let go (FLIP). */
  afterUpdate(root: ParentNode | null): void {
    const settle = this.settle;
    if (!settle || settle.started) return;
    settle.started = true;
    const row = root?.querySelector<HTMLElement>('li[data-settling="true"]');
    if (!row) return;
    const delta = settle.fromTop - row.getBoundingClientRect().top;
    if (delta === 0) return;
    row.style.transition = "none";
    row.style.transform = `translateY(${delta}px)`;
    void row.offsetHeight;
    row.style.transition = "";
    row.style.transform = "";
    const onEnd = (end: TransitionEvent): void => {
      if (end.target !== row || end.propertyName !== "transform") return;
      row.removeEventListener("transitionend", onEnd);
      if (this.settle !== settle) return;
      this.clearSettle();
      this.host.requestUpdate();
    };
    row.addEventListener("transitionend", onEnd);
    this.removeSettleListener = () => row.removeEventListener("transitionend", onEnd);
  }

  private readonly onMove = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    if (event.buttons === 0) {
      // The button was released elsewhere: the press or drag is over without a drop.
      this.finish(true);
      return;
    }
    press.y = event.clientY;
    if (!press.lifted) {
      if (Math.abs(press.y - press.pressY) < DRAG_THRESHOLD) return;
      this.lift(press);
    }
    const geometry = press.geometry;
    if (geometry) {
      // The list top is read anew: the page may have scrolled since the last movement.
      const listTop = press.list.getBoundingClientRect().top;
      press.index = dropIndex(geometry.mids, press.from, press.y - listTop);
    }
    this.host.requestUpdate();
  };

  private readonly onUp = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    // The marker of the last movement counts, not the coordinate of the release (spec 33.6).
    const drop = press.lifted && press.index !== press.from && !this.options.isLocked();
    this.finish(true);
    if (drop) this.options.onDrop(press.id, press.index);
  };

  private readonly onAbort = (event: PointerEvent): void => {
    if (event.pointerId === this.press?.pointerId) this.finish(true);
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    this.finish(true);
  };

  private lift(press: Press): void {
    const rows = [...press.list.querySelectorAll<HTMLElement>(":scope > li")];
    const listRect = press.list.getBoundingClientRect();
    const rects = rows.map((row) => row.getBoundingClientRect());
    press.geometry = {
      mids: rects.map((rect) => rect.top - listRect.top + rect.height / 2),
      tops: rects.map((rect) => rect.top - listRect.top),
      bottoms: rects.map((rect) => rect.bottom - listRect.top),
      listHeight: listRect.height,
    };
    press.lifted = true;
    // In the capture phase and only while dragging, so that Escape does not also close a dialog.
    press.handle.ownerDocument.addEventListener("keydown", this.onKey, true);
  }

  /** Removes the listeners and ends the press; with `glide` a lifted row returns smoothly. */
  private finish(glide: boolean): void {
    const press = this.press;
    if (!press) return;
    this.press = null;
    const { handle } = press;
    handle.removeEventListener("pointermove", this.onMove);
    handle.removeEventListener("pointerup", this.onUp);
    handle.removeEventListener("pointercancel", this.onAbort);
    handle.removeEventListener("lostpointercapture", this.onAbort);
    handle.ownerDocument.removeEventListener("keydown", this.onKey, true);
    if (handle.hasPointerCapture(press.pointerId)) {
      handle.releasePointerCapture(press.pointerId);
    }
    if (glide && press.lifted) {
      this.settle = {
        id: press.id,
        fromTop: press.row.getBoundingClientRect().top,
        started: false,
      };
      this.settleTimer = setTimeout(() => {
        this.clearSettle();
        this.host.requestUpdate();
      }, SETTLE_MS);
    }
    this.host.requestUpdate();
  }

  private clearSettle(): void {
    clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
    this.removeSettleListener?.();
    this.removeSettleListener = undefined;
    this.settle = null;
  }
}

/** Vertical position of the marker inside the list: on the dividing line the dragged row would take. */
function markerY(geometry: Geometry, press: Press): number {
  const edge =
    press.index <= press.from ? geometry.tops[press.index] : geometry.bottoms[press.index];
  const y = (edge ?? 0) - MARKER_HEIGHT / 2;
  return Math.min(Math.max(y, 0), Math.max(geometry.listHeight - MARKER_HEIGHT, 0));
}
