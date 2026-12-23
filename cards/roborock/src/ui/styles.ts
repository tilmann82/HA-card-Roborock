import { css } from "lit";

/** Styles of the status view: HA variables with fallbacks only, no hard-coded theme colors. */
export const statusViewStyles = css`
  :host {
    display: block;
  }

  ha-card {
    display: block;
    container-type: inline-size;
    border-radius: var(--ha-card-border-radius, 16px);
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #1c1c1e);
    font-family: -apple-system, system-ui, "Segoe UI", Roboto, sans-serif;
  }

  .view {
    display: grid;
    gap: 16px;
    padding: 16px;
    --rc-track: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
    /* Accent mixed 25 % towards the text color: keeps 3:1 against the track for light, mid-tone and dark accents. */
    --rc-fill: color-mix(in srgb, var(--primary-color, #0a64c8) 75%, var(--primary-text-color, #1c1c1e));
    /* Aspect ratio of the map frame and its skeleton; narrower cards get a taller frame. */
    --rc-map-ratio: 4 / 3;
  }

  /*
   * Map frame: the ratio sits on the frame, never on the image, so no state changes its size.
   * From 800 px it is the hero above both columns (see the wide container query).
   */
  .map {
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
    inline-size: 100%;
    aspect-ratio: var(--rc-frame-ratio, var(--rc-map-ratio, 4 / 3));
    max-block-size: 60vh;
    max-block-size: 60svh;
    border-radius: 12px;
    background: var(--rc-track);
    cursor: default;
  }

  /* Unnamed size container for the crop units; states without an image stay plain (.map-hint). */
  .map[data-state="loading"],
  .map[data-state="ready"] {
    container-type: size;
  }

  /* Crop (ADR 0007): the image is scaled and shifted so the content box fills the frame, centered, undistorted. */
  .map[data-crop] img {
    --rc-cw: min(100cqw, 100cqh * var(--rc-crop-r));
    --rc-ch: min(100cqh, 100cqw / var(--rc-crop-r));
    inline-size: calc(var(--rc-cw) / var(--rc-crop-w));
    block-size: calc(var(--rc-ch) / var(--rc-crop-h));
    inset: auto;
    left: calc((100cqw - var(--rc-cw)) / 2 - var(--rc-cw) * var(--rc-crop-x) / var(--rc-crop-w));
    inset-block-start: calc((100cqh - var(--rc-ch)) / 2 - var(--rc-ch) * var(--rc-crop-y) / var(--rc-crop-h));
    max-inline-size: none;
    object-fit: fill;
  }

  .map img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    object-position: center;
    display: block;
  }

  .map[data-state="loading"] {
    animation: pulse 1.6s ease-in-out infinite;
  }

  .map[data-state="loading"] img {
    opacity: 0;
  }

  .map[data-state="ready"] img {
    opacity: 1;
    transition: opacity 200ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  .map[data-state="empty"],
  .map[data-state="unavailable"],
  .map[data-state="error"],
  .map-message {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 16px;
    text-align: center;
    overflow-wrap: anywhere;
  }

  .map-message {
    padding: 0;
  }

  .map .icon {
    width: 32px;
    height: 32px;
  }

  .map-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--primary-text-color, #1c1c1e);
  }

  .map-hint {
    font-size: 13px;
    /* The plain secondary color only reaches about 4.3:1 on the tinted frame in the HA light theme; mixed towards the primary text it stays above 4.5:1. */
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
  }

  .view[data-stale] {
    --rc-fill: var(--secondary-text-color, #5c5c60);
    color: var(--secondary-text-color, #5c5c60);
  }

  .status-header {
    display: grid;
    gap: 8px;
  }

  h2 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    min-height: 34px;
    font-size: 28px;
    font-weight: 700;
    line-height: 34px;
    color: var(--primary-text-color, #1c1c1e);
  }

  [data-stale] h2 {
    color: var(--secondary-text-color, #5c5c60);
  }

  .icon {
    flex: none;
    width: 24px;
    height: 24px;
    fill: currentcolor;
  }

  .hint {
    margin: 0;
    font-size: 15px;
    color: var(--secondary-text-color, #5c5c60);
  }

  .metrics {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin: 0;
  }

  .metric {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  dt {
    font-size: 13px;
    line-height: 16px;
    color: var(--secondary-text-color, #5c5c60);
  }

  dd {
    margin: 0;
    font-size: 15px;
    line-height: 20px;
    font-variant-numeric: tabular-nums;
  }

  .progress,
  .skeleton.track {
    height: 8px;
    border-radius: 4px;
    overflow: hidden;
    background: var(--rc-track);
  }

  .fill {
    height: 100%;
    background: var(--rc-fill);
    transform: scaleX(var(--progress, 0));
    transform-origin: left center;
    transition: transform 200ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  .error-banner,
  .notice {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    box-sizing: border-box;
    min-height: 44px;
    padding: 12px 16px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--error-color, #c62828) 12%, transparent);
    color: var(--primary-text-color, #1c1c1e);
    font-size: 17px;
    font-weight: 600;
  }

  /* Mixed towards the text color so the symbol keeps 3:1 on light and dark cards. */
  .error-banner .icon,
  .notice .icon {
    color: color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e));
  }

  .notice p {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .notice p:not(.notice-title) {
    font-size: 15px;
    font-weight: 400;
  }

  .controls:empty {
    display: none;
  }

  .controls {
    display: grid;
    gap: 12px;
    animation: fade-in 150ms ease-out;
  }

  /* An empty live region stays in the accessibility tree but takes no grid cell, gap or space. */
  .live:empty {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .controls .notice {
    align-items: center;
    font-size: 15px;
    font-weight: 500;
  }

  .controls .notice.info {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
  }

  .controls .notice.info .icon {
    color: var(--secondary-text-color, #5c5c60);
  }

  .controls .notice.info span {
    color: var(--primary-text-color, #1c1c1e);
    font-weight: 400;
  }

  /* Map bar (increment 8): current room, then map select with its messages; part of the status header. */
  .map-bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr); /* a long room name must not widen the track */
    gap: 8px;
    margin-top: 4px; /* 8 px header gap + 4 = 12 px to the header content */
    min-inline-size: 0;
  }

  .current-room {
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: 28px;
    margin: 0;
    flex-wrap: wrap;
  }

  .current-room .icon {
    width: 20px;
    height: 20px;
    color: var(--secondary-text-color, #5c5c60);
  }

  .room-label {
    font-size: 13px;
    color: var(--secondary-text-color, #5c5c60);
  }

  .room-value {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 17px;
    font-weight: 600;
    color: var(--primary-text-color, #1c1c1e);
  }

  @container (max-width: 240px) {
    .room-value {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }

  .map-select {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-inline-size: 0;
  }

  .map-select label {
    font-size: 13px;
    font-weight: 500;
    color: var(--secondary-text-color, #5c5c60);
  }

  .map-select select {
    appearance: none;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: 44px;
    padding: 10px 40px 10px 16px;
    border: 1px solid transparent;
    border-radius: 14px;
    background: var(--rc-track);
    color: var(--primary-text-color, #1c1c1e);
    font: inherit;
    font-size: 17px;
    text-overflow: ellipsis;
  }

  /* Arrow: two border edges rotated; replaced by the spinner while a change waits. */
  .map-select::after {
    content: "";
    position: absolute;
    inset-inline-end: 16px;
    bottom: 18px;
    width: 8px;
    height: 8px;
    border-inline-end: 2px solid currentcolor;
    border-block-end: 2px solid currentcolor;
    transform: rotate(45deg);
    color: var(--primary-text-color, #1c1c1e);
    pointer-events: none;
  }

  .map-select:has(select[aria-busy="true"])::after {
    display: none;
  }

  .map-select .spinner {
    position: absolute;
    inset-inline-end: 14px;
    bottom: 14px;
    width: 16px;
    height: 16px;
    color: var(--primary-text-color, #1c1c1e);
    pointer-events: none;
  }

  .map-select select[aria-busy="true"] {
    cursor: progress;
  }

  /* Bare element selector: the map frame itself must never get interaction styles (AC-26). */
  select:focus-visible {
    outline: 3px solid var(--primary-color, #0a64c8);
    outline-offset: 2px;
  }

  .map-select select:disabled {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 3%, transparent);
    color: var(--secondary-text-color, #5c5c60);
    cursor: not-allowed;
  }

  .map-select:has(select:disabled)::after {
    opacity: 0.5;
  }

  @media (hover: hover) {
    select:not(:disabled):hover {
      background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 10%, transparent);
    }
  }

  .map-bar .notice {
    align-items: center;
    margin: 0;
    font-size: 15px;
    font-weight: 500;
  }

  .map-bar .notice.info {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
  }

  .map-bar .notice.info .icon {
    color: var(--secondary-text-color, #5c5c60);
  }

  .map-bar .notice.info span {
    color: var(--primary-text-color, #1c1c1e);
    font-weight: 400;
  }

  .buttons {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    box-sizing: border-box;
    min-width: 0;
    min-height: 56px;
    padding: 6px 8px;
    border: 1px solid transparent;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary-color, #0a64c8) 12%, transparent);
    color: var(--primary-text-color, #1c1c1e);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition:
      transform 150ms cubic-bezier(0.32, 0.72, 0, 1),
      background-color 150ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  button .icon {
    width: 20px;
    height: 20px;
  }

  button .label {
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* Never cut the name of a control: long labels ("Return to dock") wrap to a second line. */
  button.secondary .label {
    white-space: normal;
    overflow-wrap: anywhere;
    text-align: center;
    line-height: 15px;
  }

  button.primary {
    grid-column: 1 / -1;
    flex-direction: row;
    gap: 8px;
    font-size: 17px;
  }

  button.primary .icon {
    width: 24px;
    height: 24px;
  }

  button[data-emphasis] {
    background: var(--primary-color, #0a64c8);
    color: var(--text-primary-color, #fff);
  }

  @supports (color: contrast-color(red)) {
    button[data-emphasis] {
      color: contrast-color(var(--primary-color, #0a64c8));
    }
  }

  button:active:not(:disabled, [aria-disabled="true"]) {
    transform: scale(0.97);
    background: color-mix(in srgb, var(--primary-color, #0a64c8) 24%, transparent);
  }

  /* Fallback without contrast-color: the label is light, so the fill only gets darker (also in dark themes). */
  button[data-emphasis]:active:not(:disabled, [aria-disabled="true"]) {
    background: color-mix(in srgb, var(--primary-color, #0a64c8) 88%, black);
  }

  @media (hover: hover) {
    button:hover:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(in srgb, var(--primary-color, #0a64c8) 18%, transparent);
    }

    button[data-emphasis]:hover:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(in srgb, var(--primary-color, #0a64c8) 88%, black);
    }
  }

  /* Hover and pressed move the fill away from the label color (never towards it), so the 4.5:1 of the label holds. */
  @supports (color: contrast-color(red)) {
    button[data-emphasis]:active:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(
        in srgb,
        var(--primary-color, #0a64c8) 88%,
        contrast-color(contrast-color(var(--primary-color, #0a64c8)))
      );
    }

    @media (hover: hover) {
      button[data-emphasis]:hover:not(:disabled, [aria-disabled="true"]) {
        background: color-mix(
          in srgb,
          var(--primary-color, #0a64c8) 88%,
          contrast-color(contrast-color(var(--primary-color, #0a64c8)))
        );
      }
    }
  }

  button:focus-visible {
    outline: 3px solid var(--primary-text-color, #1c1c1e);
    outline-offset: 2px;
  }

  button:disabled {
    border: 1px dashed color-mix(in srgb, var(--primary-text-color, #1c1c1e) 50%, transparent);
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 4%, transparent);
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 66%, transparent);
    cursor: not-allowed;
  }

  button[aria-busy="true"] {
    cursor: progress;
  }

  .spinner {
    animation: spin 900ms linear infinite, fade-in 1ms linear 150ms backwards;
  }

  .spinner path {
    fill: none;
  }

  /* Loading skeleton: same dimensions as the ready state, one calm pulse for all bars. */
  .skeleton {
    border-radius: 6px;
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 8%, transparent);
    animation: pulse 1.6s ease-in-out infinite;
  }

  .placeholder {
    display: grid;
    gap: 16px;
  }

  .skeleton-title {
    display: flex;
    align-items: center;
    height: 34px;
  }

  .skeleton.bar-title {
    width: 55%;
    height: 22px;
  }

  .skeleton-metrics {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
  }

  /* Same height as a metric (dt 16 + gap 2 + dd 20). */
  .skeleton-metric {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    height: 38px;
  }

  .skeleton.bar-label {
    width: 48px;
    height: 10px;
  }

  .skeleton.bar-value {
    width: 72px;
    height: 14px;
  }

  .skeleton.track {
    background: var(--rc-track);
    animation: none;
  }

  /* Reserves the height of the finished controls so nothing jumps when the state arrives. */
  .skeleton.controls-block {
    height: 120px;
    border-radius: 14px;
  }

  /* Same frame as the finished map (same ratio variable), so nothing jumps when the card is ready. */
  .skeleton.map-block {
    inline-size: 100%;
    aspect-ratio: var(--rc-map-ratio, 4 / 3);
    max-block-size: 60vh;
    max-block-size: 60svh;
    border-radius: 12px;
  }

  /* Rooms (increments 9 and 10). */
  .rooms {
    /*
     * Accent for text, borders and fills of the selection UI. The plain --rc-fill reaches only 4.0:1 against white
     * with the HA default blue and 2.3:1 in dark themes; mixed 40 % towards the text color it holds 4.5:1 for text on
     * the tint and for the card color on the fill (light and dark, mid-tone accents included).
     */
    --rc-accent: color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e));
    --rc-on-accent: var(--card-background-color, #fff);
    display: grid;
    gap: 12px;
    min-inline-size: 0;
  }

  .sechead {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  .sechead h3 {
    margin: 0;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 17px;
    font-weight: 600;
  }

  .rooms-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  button.room-chip {
    flex-direction: row;
    box-sizing: border-box;
    min-block-size: 44px;
    max-inline-size: 100%;
    padding: 0 16px;
    border-radius: 22px;
    background: var(--rc-track);
    color: var(--primary-text-color, #1c1c1e);
    font-size: 16px;
    font-weight: 500;
    line-height: 1.25;
    border: 2px solid transparent;
    cursor: pointer;
    transition: background-color 200ms ease-out, transform 150ms ease-out;
  }

  button.room-chip:hover:not(:disabled, [aria-disabled="true"]),
  button.room-chip:active:not(:disabled, [aria-disabled="true"]) {
    background: var(--rc-track);
  }

  @media (hover: hover) {
    button.room-chip:hover:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 10%, transparent);
    }
  }

  button.room-chip[aria-pressed="true"],
  button.room-chip[aria-pressed="true"]:hover:not(:disabled, [aria-disabled="true"]),
  button.room-chip[aria-pressed="true"]:active:not(:disabled, [aria-disabled="true"]) {
    border-color: var(--rc-accent);
    background: color-mix(in srgb, var(--rc-accent) 16%, transparent);
    color: var(--rc-accent);
    font-weight: 600;
  }

  @media (hover: hover) {
    button.room-chip[aria-pressed="true"]:hover:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(in srgb, var(--rc-accent) 22%, transparent);
    }
  }

  .room-chip-badge {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    inline-size: 22px;
    block-size: 22px;
    border-radius: 50%;
    background: var(--rc-accent);
    color: var(--rc-on-accent);
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    animation: badge-in 150ms ease-out;
  }

  @keyframes badge-in {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }

  .rooms-count {
    color: var(--secondary-text-color, #5c5c60);
    font-size: 15px;
  }

  .room-order-title {
    margin: 4px 0 8px;
    color: var(--secondary-text-color, #5c5c60);
    font-size: 13px;
    font-weight: 600;
  }

  .room-order {
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: room-position;
    border-radius: 14px;
    background: var(--rc-track);
  }

  .room-order li {
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    min-block-size: 52px;
    padding-inline: 16px 4px;
    counter-increment: room-position;
  }

  .room-order li + li {
    border-block-start: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .room-order li::before {
    content: counter(room-position) / "";
    inline-size: 22px;
    /* The plain secondary color reaches only 4.3:1 on the tinted list in the HA light theme. */
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
    font-size: 15px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .room-order-name {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: 16px;
    font-weight: 500;
  }

  .room-order button {
    flex: none;
    box-sizing: border-box;
    inline-size: 44px;
    min-block-size: 44px;
    padding: 0;
    border-radius: 22px;
    background: transparent;
    color: var(--rc-accent);
  }

  .room-order button[aria-disabled="true"] {
    color: var(--secondary-text-color, #5c5c60);
    opacity: 0.4;
    cursor: default;
  }

  .room-order-wrap {
    position: relative;
  }

  /* Drag handle: the only element that blocks touch scrolling; it sits in front of the position number. */
  .room-order [data-drag-handle] {
    order: -1;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 44px;
    min-height: 44px;
    margin-inline-start: -12px;
    border-radius: 50%;
    color: color-mix(in srgb, var(--secondary-text-color, currentcolor) 60%, var(--primary-text-color, currentcolor));
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }

  .room-order [data-drag-handle]:active,
  .room-order li[data-dragging] [data-drag-handle] {
    cursor: grabbing;
  }

  .room-order [data-drag-handle] .icon {
    inline-size: 20px;
    block-size: 20px;
  }

  @media (hover: hover) {
    .room-order [data-drag-handle]:hover:not([data-disabled="true"]) {
      background: var(--rc-track);
    }
  }

  .room-order [data-drag-handle][data-disabled="true"] {
    opacity: 0.4;
    cursor: default;
    touch-action: auto;
  }

  /* The lifted row follows the pointer through an inline transform that is never animated. */
  .room-order li[data-dragging] {
    position: relative;
    z-index: 1;
    border-radius: 12px;
    border-block-start-color: transparent;
    background: color-mix(in srgb, var(--primary-text-color, currentcolor) 6%, var(--card-background-color, Canvas));
    box-shadow:
      0 4px 14px color-mix(in srgb, var(--primary-text-color, currentcolor) 20%, transparent),
      0 0 0 1px var(--divider-color, currentcolor);
    transition: box-shadow 150ms ease, background-color 150ms ease;
    user-select: none;
    -webkit-user-select: none;
  }

  /* The divider below the lifted row goes away as well (spec 33.2). */
  .room-order li[data-dragging] + li {
    border-block-start-color: transparent;
  }

  /* The row glides back from where it was released (FLIP); the card removes the attribute after ~220 ms. */
  .room-order li[data-settling] {
    position: relative;
    z-index: 1;
    transition: transform 180ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  .room-order-wrap [data-drop-marker] {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 8px;
    block-size: 3px;
    border-radius: 2px;
    background: color-mix(in srgb, var(--primary-color, currentcolor) 65%, var(--primary-text-color, currentcolor));
    pointer-events: none;
    /* Above the lifted row (z-index 1), so the marker stays visible when the row hovers over its target. */
    z-index: 2;
    transform: translateY(var(--rc-drop-y, 0px));
    transition: transform 120ms cubic-bezier(0.32, 0.72, 0, 1);
  }

  .room-order-wrap [data-drop-marker]::before {
    content: "";
    position: absolute;
    inset-block-start: -2.5px;
    inset-inline-start: 0;
    inline-size: 8px;
    block-size: 8px;
    border-radius: 50%;
    background: inherit;
  }

  /* Groups sit 16 px apart: the grid gap is 12 px, plus 4 px here. */
  .room-repeats {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    margin-block-start: 4px;
    font-size: 16px;
    font-weight: 500;
  }

  .room-repeat-group {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: 12px;
    background: var(--rc-track);
  }

  /* Narrow: the three segments share the full width (at least 56 x 44 each). */
  .room-repeat-group button {
    flex: 1;
    box-sizing: border-box;
    min-inline-size: 56px;
    min-block-size: 44px;
    padding: 0 12px;
    border: 2px solid transparent;
    border-radius: 10px;
    background: transparent;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 16px;
    font-weight: 600;
  }

  /* A visible accent border (not only a pale card-colored thumb) keeps the selected segment at 3:1 against the track. */
  .room-repeat-group button[aria-checked="true"] {
    border-color: var(--rc-accent);
    background: var(--card-background-color, #fff);
    color: var(--rc-accent);
  }

  button.room-start {
    flex-direction: row;
    gap: 8px;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: 50px;
    margin-block-start: 4px;
    background: var(--rc-accent);
    color: var(--rc-on-accent);
    font-size: 17px;
    font-weight: 600;
  }

  /* Hover and pressed move the fill away from the label color, so the 4.5:1 of the label holds. */
  button.room-start:active:not(:disabled, [aria-disabled="true"]) {
    background: color-mix(in srgb, var(--rc-accent) 85%, var(--primary-text-color, #1c1c1e));
  }

  @media (hover: hover) {
    button.room-start:hover:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(in srgb, var(--rc-accent) 90%, var(--primary-text-color, #1c1c1e));
    }
  }

  button.room-start[aria-disabled="true"] {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 12%, transparent);
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
    cursor: default;
  }

  button.room-start[aria-busy="true"] {
    background: var(--rc-accent);
    color: var(--rc-on-accent);
    opacity: 0.85;
    cursor: progress;
  }

  .room-start-hint {
    margin: 0;
    font-size: 13px;
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
  }

  .room-error:empty {
    display: none;
  }

  .room-error .rooms-empty {
    background: color-mix(in srgb, var(--error-color, #c62828) 12%, transparent);
  }

  .room-error .rooms-empty-title .icon {
    color: color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e));
  }

  .room-error .rooms-reload {
    background: color-mix(in srgb, var(--primary-color, #0a64c8) 12%, transparent);
  }

  /* Default cleaning mode (increment 10b): row between the repetitions and the start button. */
  .rooms-mode {
    display: grid;
    gap: 8px;
    margin-block-start: 4px;
    font-size: 16px;
    font-weight: 500;
    color: var(--primary-text-color, #1c1c1e);
  }

  .rooms-mode-field {
    position: relative;
    min-inline-size: 0;
  }

  .rooms-mode select {
    appearance: none;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: 44px;
    padding: 10px 36px 10px 12px;
    border: 1px solid color-mix(in srgb, var(--primary-text-color, #1c1c1e) 55%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
    color: var(--primary-text-color, #1c1c1e);
    color-scheme: light dark;
    font: inherit;
    font-weight: 500;
    text-overflow: ellipsis;
    transition: background-color 150ms;
  }

  .rooms-mode-field .icon {
    position: absolute;
    inset-inline-end: 12px;
    inset-block-start: 50%;
    inline-size: 16px;
    block-size: 16px;
    transform: translateY(-50%);
    color: var(--secondary-text-color, #5c5c60);
    pointer-events: none;
  }

  .rooms-mode-warning,
  .rooms-mode-empty,
  .rooms-mode-notice,
  .rooms-mode-error:not(:empty) {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    box-sizing: border-box;
    margin: 4px 0 0;
    padding: 12px;
    border-radius: 12px;
    font-size: 15px;
    font-weight: 400;
    color: var(--primary-text-color, #1c1c1e);
  }

  .rooms-mode-empty {
    flex-direction: column;
    gap: 4px;
    /* The plain secondary color reaches only 4.3:1 on the 6 % tint with the HA default theme. */
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 70%, var(--primary-text-color, #1c1c1e));
  }

  .rooms-mode-empty p {
    margin: 0;
  }

  .rooms-mode-title {
    font-size: 16px;
    font-weight: 500;
    color: var(--primary-text-color, #1c1c1e);
  }

  .rooms-mode-empty,
  .rooms-mode-notice {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
  }

  .rooms-mode-notice {
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 70%, var(--primary-text-color, #1c1c1e));
  }

  .rooms-mode-warning,
  .rooms-mode-error:not(:empty) {
    background: color-mix(in srgb, var(--error-color, #c62828) 12%, transparent);
  }

  .rooms-mode-warning .icon,
  .rooms-mode-error .icon,
  .rooms-mode-notice .icon {
    flex: none;
    inline-size: 20px;
    block-size: 20px;
  }

  .rooms-mode-warning .icon,
  .rooms-mode-error .icon {
    color: color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e));
  }

  .rooms-mode-error:empty {
    display: none;
  }

  .rooms-mode-warning strong {
    font-weight: 600;
  }

  /* Settings area (increment 10c): grouped inset surface with a header row and a collapsible panel. */
  .rooms-settings {
    margin-block-start: 4px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
    overflow: clip;
  }

  button.rooms-settings-toggle {
    display: flex;
    position: relative;
    flex-flow: row wrap;
    justify-content: flex-start;
    align-items: center;
    gap: 2px 8px;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: 52px;
    /* The chevron is placed absolutely, so a summary that wraps below the title keeps its own full line. */
    padding: 8px 44px 8px 16px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--primary-text-color, #1c1c1e);
    text-align: start;
    transition: background-color 150ms;
  }

  @media (hover: hover) {
    button.rooms-settings-toggle:hover {
      background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
    }
  }

  /* After the hover rule, so that pressing wins over hovering. */
  button.rooms-settings-toggle:active {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 10%, transparent);
    transform: none;
  }

  button.rooms-settings-toggle:focus-visible {
    outline: 3px solid var(--rc-accent);
    outline-offset: -3px;
  }

  .rooms-settings-title {
    flex: 0 0 auto;
    font-size: 16px;
    font-weight: 500;
  }

  .rooms-settings-summary {
    flex: 1 1 auto;
    min-inline-size: 0;
    text-align: end;
    font-size: 15px;
    font-weight: 400;
    overflow-wrap: anywhere;
    /* The plain secondary color reaches only 4.3:1 on the tint (3.9:1 on hover) with the HA default theme. */
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 70%, var(--primary-text-color, #1c1c1e));
  }

  .rooms-settings-warning {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
    color: var(--primary-text-color, #1c1c1e);
  }

  .rooms-settings-warning .icon {
    flex: none;
    inline-size: 16px;
    block-size: 16px;
    color: color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e));
  }

  .rooms-settings-toggle > .icon {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 16px;
    margin-block: auto;
    inline-size: 20px;
    block-size: 20px;
    color: var(--secondary-text-color, #5c5c60);
    transition: transform 200ms ease-out;
  }

  .rooms-settings-toggle[aria-expanded="true"] > .icon {
    transform: rotate(180deg);
  }

  .rooms-settings-panel {
    overflow: clip;
  }

  .rooms-settings-body {
    display: grid;
    gap: 16px;
    padding: 12px 16px 16px;
    border-block-start: 1px solid var(--divider-color, rgb(0 0 0 / 12%));
  }

  .rooms-settings-body > * {
    margin-block-start: 0;
  }

  .room-chip-name {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    text-align: start;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .view[data-stale] .room-chip {
    color: var(--secondary-text-color, #5c5c60);
  }

  .skeleton.room-skeleton {
    block-size: 44px;
    border-radius: 22px;
  }

  .skeleton.room-skeleton.w72 {
    inline-size: 72px;
  }

  .skeleton.room-skeleton.w96 {
    inline-size: 96px;
  }

  .skeleton.room-skeleton.w84 {
    inline-size: 84px;
  }

  .rooms-empty {
    display: grid;
    justify-items: start;
    gap: 12px;
    padding: 16px;
    border-radius: 14px;
    background: var(--rc-track);
    font-size: 15px;
  }

  .rooms-empty p {
    margin: 0;
  }

  .rooms-empty-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }

  .rooms-empty-title .icon {
    flex: none;
    inline-size: 20px;
    block-size: 20px;
    color: var(--secondary-text-color, #5c5c60);
  }

  .rooms-empty-hint {
    /* The plain secondary color reaches only 4.1:1 on the tinted error surface in the HA light theme. */
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
    font-weight: 400;
  }

  button.rooms-reload {
    flex-direction: row;
    min-block-size: 44px;
    padding: 0 16px;
    /* Text on the tinted button needs 4.5:1; the bare accent reaches only 3.2:1 with the HA default blue. */
    color: color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e));
    font-size: 16px;
  }

  button.rooms-reload[aria-disabled="true"] {
    cursor: progress;
  }

  /* Job area (increment 14): summary above an inset list of rooms; status is never only a color. */
  .job {
    --rc-accent: color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e));
    /* Secondary text mixed towards the primary text: the plain color is below 4.5:1 on the tint. */
    --rc-job-muted: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
    display: grid;
    gap: 12px;
    box-sizing: border-box;
    min-inline-size: 0;
    padding: 16px;
    border-radius: 14px;
    background: var(--rc-track);
  }

  .job-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
  }

  .job-title {
    margin: 0;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 17px;
    font-weight: 600;
  }

  .job-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .job-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
    color: var(--primary-text-color, #1c1c1e);
    font-size: 13px;
    font-weight: 600;
  }

  .job-pill .icon {
    inline-size: 16px;
    block-size: 16px;
  }

  .job-pill[data-kind="done"] {
    background: color-mix(in srgb, var(--rc-fill) 12%, transparent);
  }

  .job-pill[data-kind="done"] .icon {
    color: var(--rc-fill);
  }

  .job-summary {
    display: grid;
    gap: 4px;
    min-inline-size: 0;
  }

  .job-summary p {
    margin: 0;
  }

  .job-active {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 17px;
    font-weight: 600;
  }

  .job-active .icon {
    inline-size: 20px;
    block-size: 20px;
    color: var(--rc-accent);
  }

  .job-active-name {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .job-progress,
  .job-next,
  .job-hint {
    color: var(--rc-job-muted);
    font-size: 15px;
    font-variant-numeric: tabular-nums;
  }

  .job-next-name {
    color: var(--primary-text-color, #1c1c1e);
    font-weight: 500;
  }

  .job-hint {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .job-hint .icon {
    inline-size: 16px;
    block-size: 16px;
  }

  .job-bar {
    block-size: 4px;
    margin-block: 4px;
    border-radius: 2px;
    overflow: hidden;
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 12%, transparent);
  }

  .job-list {
    position: relative;
    margin: 0;
    padding: 0;
    list-style: none;
    counter-reset: job-position;
    overflow: hidden;
    border-radius: 14px;
    background: var(--rc-track);
  }

  .job-row {
    display: flex;
    align-items: center;
    gap: 12px;
    box-sizing: border-box;
    min-block-size: 48px;
    padding: 8px 16px;
    counter-increment: job-position;
    transition: background-color 200ms ease-out;
  }

  .job-row + .job-row {
    border-block-start: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .job-list[data-plan] .job-row::before {
    content: counter(job-position) / "";
    flex: none;
    inline-size: 22px;
    color: var(--rc-job-muted);
    font-size: 15px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .job-row-name {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 16px;
    font-weight: 500;
  }

  .job-row-status {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 8px;
    color: var(--rc-job-muted);
    font-size: 13px;
    font-weight: 600;
  }

  .job-row-status .icon {
    inline-size: 20px;
    block-size: 20px;
    transition: color 200ms ease-out;
  }

  .job-row[data-status="open"] .icon {
    color: var(--secondary-text-color, #5c5c60);
  }

  .job-row[data-status="running"] {
    background: color-mix(in srgb, var(--rc-accent) 12%, transparent);
  }

  .job-row[data-status="running"] .job-row-name {
    font-weight: 600;
  }

  .job-row[data-status="running"] .icon {
    color: var(--rc-accent);
  }

  .job-row[data-status="running"] .job-row-word {
    color: var(--primary-text-color, #1c1c1e);
  }

  .job-row[data-status="done"] .icon {
    color: var(--rc-fill);
  }

  /* Loading: the reserved area is static, never pulsing. */
  .job-skeleton {
    display: grid;
    gap: 8px;
  }

  .job .skeleton {
    animation: none;
  }

  .job-skeleton-summary {
    block-size: 20px;
    inline-size: 60%;
  }

  .job-skeleton-row {
    block-size: 48px;
    border-radius: 14px;
  }

  .error-label {
    display: block;
    font-size: 13px;
    font-weight: 600;
  }

  /* Stop dialog (AC-119): the padding sits on .dialog-body, so a hit on the dialog itself is the backdrop. */
  .stop-dialog {
    --rc-fill: color-mix(in srgb, var(--primary-color, #0a64c8) 75%, var(--primary-text-color, #1c1c1e));
    --rc-accent: color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e));
    --rc-on-accent: var(--card-background-color, #fff);
    box-sizing: border-box;
    inline-size: min(100% - 32px, 360px);
    max-block-size: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 0;
    border: 1px solid var(--divider-color, transparent);
    border-radius: 20px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #1c1c1e);
    font-family: -apple-system, system-ui, "Segoe UI", Roboto, sans-serif;
    box-shadow: 0 8px 32px color-mix(in srgb, var(--primary-text-color, #1c1c1e) 20%, transparent);
    animation: dialog-in 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .stop-dialog::backdrop {
    /* A fixed value on purpose: a theme-dependent mix would lighten the page in dark themes. */
    background: rgb(0 0 0 / 0.4);
  }

  @supports (backdrop-filter: blur(8px)) {
    .stop-dialog::backdrop {
      backdrop-filter: blur(8px);
    }
  }

  @media (prefers-reduced-transparency: reduce) {
    .stop-dialog::backdrop {
      backdrop-filter: none;
    }
  }

  .dialog-body {
    display: grid;
    gap: 8px;
    padding: 24px;
  }

  .stop-dialog h2 {
    min-height: 0;
    font-size: 17px;
    font-weight: 600;
    line-height: 22px;
  }

  .stop-dialog p {
    margin: 0 0 8px;
    font-size: 15px;
    line-height: 20px;
  }

  .stop-dialog button {
    flex-direction: row;
    min-block-size: 50px;
    font-size: 17px;
  }

  .stop-dialog .dialog-dock {
    background: var(--rc-accent);
    color: var(--rc-on-accent);
  }

  .stop-dialog .dialog-start-all {
    background: color-mix(in srgb, var(--rc-accent) 12%, transparent);
    color: var(--rc-accent);
  }

  .stop-dialog button:focus-visible {
    outline: 3px solid var(--rc-accent);
    outline-offset: 2px;
  }

  @keyframes dialog-in {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  :focus-visible {
    outline: 3px solid var(--primary-color, #0a64c8);
    outline-offset: 2px;
  }

  @keyframes pulse {
    50% {
      opacity: 0.55;
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @container (max-width: 319px) {
    /* Icon-only secondary buttons; the label stays in the DOM and in the accessible name. */
    button.secondary .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    h2 {
      font-size: 22px;
    }

    .metrics {
      flex-direction: column;
    }

    .skeleton-metrics {
      flex-direction: column;
    }

    .rooms {
      display: none;
    }

    /* Very small card (AC-85): only active room, progress and next room stay. */
    .job {
      padding: 12px;
    }

    .job-list,
    .job-title,
    .job-bar {
      display: none;
    }
  }

  @container (max-width: 239px) {
    .map-hint {
      display: none;
    }

    .job-active {
      font-size: 15px;
      font-weight: 400;
    }
  }

  @container (min-width: 480px) {
    .view {
      padding: 20px;
      --rc-map-ratio: 3 / 2;
    }
  }

  @container (min-width: 480px) and (max-width: 799px) {
    .buttons {
      grid-template-columns: 2fr 1fr 1fr 1fr;
    }

    button.primary {
      grid-column: auto;
    }

    .skeleton.controls-block {
      height: 56px;
    }

    /* Settings panel: repetitions and mode as two rows (label left, control right); the start button stays below. */
    .room-repeats,
    .rooms-mode {
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 12px;
    }

    .room-repeats {
      display: grid;
    }

    .room-repeat-group {
      justify-self: end;
      inline-size: 100%;
      max-inline-size: 320px;
    }

    .rooms-mode-field {
      justify-self: end;
      inline-size: 100%;
      max-inline-size: 320px;
    }
  }

  @container (min-width: 800px) {
    .view {
      padding: 24px;
      --rc-map-ratio: 2 / 1;
    }

    .map-select {
      max-inline-size: 360px;
    }

    .map {
      grid-column: 1 / -1;
      grid-row: 1;
      max-block-size: 360px;
    }

    /* Two columns only once the controls slot has content: status left, controls right. */
    .view:has(.controls:not(:empty)) {
      grid-template-columns: 1fr 1fr;
    }

    .view:has(.controls:not(:empty)) > .status-header {
      grid-column: 1;
      grid-row: 2;
    }

    .view:has(.controls:not(:empty)) > .progress {
      grid-column: 1;
      grid-row: 3;
    }

    .view:has(.controls:not(:empty)) > .controls {
      grid-column: 2;
      grid-row: 2 / span 2;
      align-self: center;
    }

    .view:has(.controls:not(:empty)):has(> .error-banner) > .controls,
    .view:has(.controls:not(:empty)):has(> .notice) > .controls {
      grid-column: 2;
      grid-row: 2 / span 3;
    }

    .view:has(.controls:not(:empty)):has(> .error-banner) > .error-banner,
    .view:has(.controls:not(:empty)):has(> .notice) > .notice {
      grid-column: 1;
      grid-row: 4;
    }

    /* Rooms: right column directly below the controls (below a spanning error/notice row as well). */
    .rooms {
      grid-column: 1 / -1;
    }

    .view:has(.controls:not(:empty)) > .rooms {
      grid-column: 2;
      grid-row: 4;
      align-self: start;
    }

    .view:has(.controls:not(:empty)):has(> .error-banner) > .rooms,
    .view:has(.controls:not(:empty)):has(> .notice) > .rooms {
      grid-row: 5;
    }

    /* Job area next to the map (AC-84); the list scrolls inside, the summary stays on top. */
    .view:has(.controls:not(:empty)):has(> .job) > .map {
      grid-column: 1;
    }

    .view:has(.controls:not(:empty)) > .job {
      grid-column: 2;
      grid-row: 1;
      align-self: stretch;
      display: flex;
      flex-direction: column;
      min-block-size: 240px;
      contain: size;
    }

    .view:has(.controls:not(:empty)) > .job > .job-list {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .placeholder {
      grid-column: 1 / -1;
    }

    .placeholder {
      grid-template-columns: 1fr 1fr;
    }

    .placeholder > .map-block {
      grid-column: 1 / -1;
      grid-row: 1;
      max-block-size: 360px;
    }

    .placeholder > .status-header {
      grid-column: 1;
      grid-row: 2;
    }

    .placeholder > .track {
      grid-column: 1;
      grid-row: 3;
    }

    .placeholder > .controls-block {
      grid-column: 2;
      grid-row: 2 / span 2;
      align-self: center;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .controls,
    .spinner {
      animation: none;
    }

    button.room-chip,
    button.rooms-reload,
    button.room-start,
    button.rooms-settings-toggle,
    .rooms-settings-toggle > .icon,
    .rooms-mode select {
      transition: none;
    }

    button.room-chip:active,
    button.room-start:active {
      transform: none;
    }

    .room-chip-badge {
      animation: none;
    }

    button {
      transition: none;
    }

    button:active:not(:disabled, [aria-disabled="true"]) {
      transform: none;
    }

    .fill {
      transition: none;
    }

    .skeleton,
    .map[data-state="loading"] {
      animation: none;
      opacity: 0.8;
    }

    .job-row,
    .job-row-status .icon {
      transition: none;
    }

    .room-order li[data-dragging],
    .room-order li[data-settling],
    .room-order-wrap [data-drop-marker] {
      transition: none;
    }

    .stop-dialog {
      animation: none;
    }

    .map[data-state="ready"] img {
      transition: none;
    }
  }

  @media (prefers-contrast: more) {
    ha-card {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    button {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    button:disabled {
      border: 1px dashed var(--secondary-text-color, #5c5c60);
      color: var(--secondary-text-color, #5c5c60);
    }

    .error-banner,
    .notice {
      border: 1px solid color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e));
    }

    .controls .notice.info,
    .map-bar .notice.info {
      border-color: var(--primary-text-color, #1c1c1e);
    }

    .map-select select {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    button.room-chip,
    .rooms-empty {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    button.room-chip[aria-pressed="true"] {
      border: 2px solid var(--primary-text-color, #1c1c1e);
      background: color-mix(in srgb, var(--rc-accent) 24%, transparent);
    }

    .room-repeat-group button[aria-checked="true"] {
      border-color: var(--primary-text-color, #1c1c1e);
    }

    .room-repeat-group {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    .room-order,
    .rooms-settings {
      border: 1px solid var(--primary-text-color, #1c1c1e);
      background: none;
    }

    .room-order-wrap [data-drop-marker] {
      block-size: 4px;
    }

    .room-order-wrap [data-drop-marker]::before {
      inset-block-start: -2px;
    }

    .room-order [data-drag-handle] {
      color: var(--primary-text-color, currentcolor);
    }

    .room-order li[data-dragging] {
      box-shadow: 0 0 0 2px var(--primary-text-color, currentcolor);
    }

    .rooms-settings-body {
      border-block-start-color: var(--primary-text-color, #1c1c1e);
    }

    .rooms-settings-summary {
      color: var(--primary-text-color, #1c1c1e);
    }

    button.rooms-settings-toggle {
      border: 0;
    }

    .rooms-mode select {
      border: 2px solid var(--primary-text-color, #1c1c1e);
      background: none;
    }

    .rooms-mode-warning,
    .rooms-mode-empty,
    .rooms-mode-notice,
    .rooms-mode-error:not(:empty) {
      border: 1px solid var(--primary-text-color, #1c1c1e);
      background: none;
    }

    .progress,
    .map {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    .job,
    .job-list {
      border: 1px solid var(--primary-text-color, #1c1c1e);
      background: none;
    }

    .job-list {
      border-color: var(--primary-text-color, #1c1c1e);
    }

    .job-row + .job-row {
      border-block-start-color: var(--primary-text-color, #1c1c1e);
    }

    .job-row[data-status="running"] {
      border-inline-start: 2px solid var(--primary-text-color, #1c1c1e);
    }

    .stop-dialog {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }
  }

  @media (forced-colors: active) {
    .fill {
      background: Highlight;
    }

    .progress,
    .map {
      border: 1px solid CanvasText;
    }

    .map .icon {
      color: CanvasText;
    }

    .skeleton.map-block {
      background: none;
      border: 1px solid CanvasText;
    }

    /* Tinted backgrounds are dropped in forced colors: a border keeps the blocks recognizable. */
    .error-banner,
    .notice {
      border: 1px solid CanvasText;
    }

    .error-banner .icon,
    .notice .icon {
      color: CanvasText;
    }

    button:disabled {
      color: GrayText;
      border-color: GrayText;
    }

    .map-select select {
      border: 1px solid ButtonText;
    }

    .rooms-mode select {
      border: 1px solid ButtonText;
      background: Field;
      color: FieldText;
    }

    .rooms-mode-field .icon {
      color: ButtonText;
    }

    .rooms-mode-warning,
    .rooms-mode-empty,
    .rooms-mode-notice,
    .rooms-mode-error:not(:empty) {
      border: 1px solid CanvasText;
    }

    .rooms-mode-warning .icon,
    .rooms-mode-error .icon,
    .rooms-mode-notice .icon {
      color: CanvasText;
    }

    button.room-chip,
    .rooms-empty,
    .room-order,
    .rooms-settings,
    .room-repeat-group {
      border: 1px solid CanvasText;
    }

    .rooms-settings-body {
      border-block-start-color: GrayText;
    }

    .rooms-settings-toggle > .icon {
      color: ButtonText;
    }

    .rooms-settings-warning .icon {
      color: CanvasText;
    }

    button.rooms-settings-toggle:focus-visible {
      outline: 3px solid Highlight;
    }

    button.room-chip[aria-pressed="true"] {
      border: 3px solid Highlight;
    }

    /* System color pairs only; without the opt-out the browser paints a Canvas backplate behind the digit. */
    .room-chip-badge,
    .room-repeat-group button[aria-checked="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }

    .room-order li + li {
      border-color: GrayText;
    }

    .room-order-wrap [data-drop-marker] {
      forced-color-adjust: none;
      background: Highlight;
    }

    .room-order li[data-dragging] {
      background: Canvas;
      outline: 2px solid Highlight;
      box-shadow: none;
    }

    .room-order [data-drag-handle] {
      color: ButtonText;
    }

    .room-order [data-drag-handle][data-disabled="true"] {
      color: GrayText;
    }

    /* The unavailable look (muted tint) is dropped in forced colors: GrayText keeps it recognizable. */
    button.room-start[aria-disabled="true"]:not([aria-busy="true"]),
    .room-order button[aria-disabled="true"] {
      color: GrayText;
      border-color: GrayText;
    }

    .skeleton.room-skeleton {
      background: none;
      border: 1px solid CanvasText;
    }

    .map-select::after {
      color: ButtonText;
    }

    .map-select select:disabled {
      color: GrayText;
      border-color: GrayText;
    }

    select:focus-visible {
      outline-color: Highlight;
    }

    .job,
    .job-list,
    .job-pill,
    .stop-dialog {
      background: Canvas;
      border: 1px solid CanvasText;
    }

    .job-row + .job-row {
      border-block-start-color: GrayText;
    }

    .job-row[data-status] .icon,
    .job-active .icon,
    .job-pill .icon {
      color: CanvasText;
    }

    .job-row[data-status="running"] {
      background: none;
      border-inline-start: 3px solid Highlight;
    }

    .job-skeleton .skeleton {
      background: none;
      border: 1px solid CanvasText;
    }

    .stop-dialog button {
      background: ButtonFace;
      color: ButtonText;
      border: 1px solid ButtonText;
    }

    .stop-dialog button:focus-visible {
      outline-color: Highlight;
    }
  }
`;
