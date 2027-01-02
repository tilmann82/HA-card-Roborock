import { css } from "lit";

/** Styles of the status view: HA variables with fallbacks only, no hard-coded theme colors. */
export const statusViewStyles = css`
  :host {
    display: block;
    /* Passes a fixed grid height on to ha-card; with an automatic height this resolves to auto. */
    block-size: 100%;
  }

  ha-card {
    display: block;
    /* Named: the 800 px rules of the layouts ask the card width, not the width of a layout column. */
    container-name: rc-card;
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

  .map {
    /*
     * Map frame: the ratio sits on the frame, never on the image, so no state changes its size.
     * From 800 px it is the hero above both columns (see the wide container query).
     * Comments of frame rules sit inside the block: the CSS contract tests read the text before a block as its selector.
     */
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

  /* Regions have no box of their own: their children stay cells of the grid (ADR 0008, Z-3). */
  .region {
    display: contents;
  }

  /* Gestapelt and the two-column templates (increment 18e): one column and regions are boxes; nothing animates. */
  .view[data-layout="stack"],
  .view[data-layout="split"] {
    grid-template-columns: minmax(0, 1fr);
  }

  .view[data-layout="stack"] .region,
  .view[data-layout="split"] .region {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    min-inline-size: 0;
  }

  .view[data-layout="stack"] .map,
  .view[data-layout="split"] .map {
    inline-size: 100%;
    max-block-size: 60vh;
    max-block-size: 60svh;
  }

  .view[data-layout="standard"] .map[data-frame="follow"][data-crop],
  .view[data-layout="stack"] .map[data-frame="follow"][data-crop],
  .view[data-layout="split"] .map[data-frame="follow"][data-crop] {
    /*
     * Image height (increment 18f, ADR 0008 Z-5); "clamped" keeps the rules above unchanged (v0.4.1).
     * Follow: unclamped ratio of the crop, capped by map_max_height only; without a crop the clamped rules stay.
     * The layout is repeated so the rule beats the height caps of the templates.
     */
    inline-size: 100%;
    aspect-ratio: var(--rc-frame-ratio);
    max-block-size: var(--rc-map-max, none);
  }

  .view[data-layout] .map[data-frame="fill"],
  .placeholder .skeleton.map-block[data-frame="fill"] {
    /* Fill (fixed grid height): the frame takes the rest of its column, at least 120 px; no ratio, no cap. */
    flex: 1 1 0;
    min-block-size: 120px;
    aspect-ratio: auto;
    max-block-size: none;
  }

  .view[data-measured] .map[data-frame="reference"],
  .view[data-measured] .skeleton.map-block[data-frame="reference"] {
    /*
     * Reference frame (18g, ADR 0008 Z-7): as high as the measured reference height, no ratio, no cap; beats the
     * height caps of the templates. Without a measurement the clamped frame stays.
     */
    block-size: var(--rc-ref-h);
    aspect-ratio: auto;
    max-block-size: none;
  }

  ha-card:has(> .view[data-height="fixed"]) {
    /* Fixed grid height (Z-6): ha-card is the only scroll area; .view and section never scroll. */
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    block-size: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
    scroll-padding-block: 16px;
    scrollbar-width: thin;
    scrollbar-gutter: auto;
    scrollbar-color: color-mix(in srgb, var(--primary-text-color) 35%, transparent) transparent;
  }

  .view[data-height="fixed"] {
    box-sizing: border-box;
    min-block-size: 100%;
    flex: 1 0 auto;
  }

  .view[data-height="fixed"][data-layout="standard"]:has(> .region-map [data-frame="fill"]),
  .view[data-height="fixed"] .placeholder[data-layout="standard"]:has([data-frame="fill"]) {
    /* The row of the map takes the rest of the height; all other rows keep their natural height. */
    grid-template-rows: minmax(120px, 1fr);
  }

  .view[data-height="fixed"][data-layout="standard"]:has(> .placeholder [data-frame="fill"]),
  .view[data-height="fixed"][data-layout="stack"]:has([data-frame="fill"]) {
    grid-template-rows: 1fr;
  }

  .view[data-height="fixed"][data-layout="stack"] .region-map:has(> [data-frame="fill"]),
  .view[data-height="fixed"][data-layout="split"] .region-map:has(> [data-frame="fill"]) {
    grid-template-rows: minmax(120px, 1fr);
  }

  .view[data-height="fixed"][data-layout="split"] .layout-column:has([data-frame="fill"]) {
    align-self: stretch;
    grid-template-rows: 1fr;
  }

  ha-card[tabindex]:focus-visible {
    outline: 3px solid var(--primary-color, #0a64c8);
    outline-offset: -3px;
  }

  /* The empty state and config errors span all tracks of the split. */
  .view[data-layout="split"] > .notice {
    grid-column: 1 / -1;
  }

  /* Wrapper of a two-column template below 800 px: no box; the areas flow in reading order. */
  .layout-flow {
    display: contents;
  }

  .layout-column {
    /* Column of the split: its own inline-size container with the height of its content (never stretched). */
    container-type: inline-size;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-content: start;
    align-self: start;
    min-inline-size: 0;
  }

  /* A split that is still rendered while the card is narrower than 800 px (late observer): never a wrong layout. */
  @container rc-card (width < 800px) {
    .layout-column {
      display: contents;
    }

    /* order has no effect on display: contents; so it sits on the children of the map column (also inside the skeleton wrapper).
       It only takes effect in the short transition with a late observer; the tab order then briefly differs
       from the visual one (WCAG 2.4.3), which is acceptable. */
    .view[data-side="right"] .layout-column:last-child > * {
      order: -1;
    }
  }

  .status-header h3,
  .stop-dialog h2 {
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

  [data-stale] .status-header h3 {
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

  /* Empty state (AC-268): a calm info notice instead of the error tint. */
  .view > .notice.info {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
  }

  .view > .notice.info .icon {
    color: var(--secondary-text-color, #5c5c60);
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
  .live:empty,
  .live:not(:has(.notice)) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* Hint and mode note stack with 8 px between them; the start button above never moves (AC-189, AC-192). */
  .live:has(.notice) {
    display: grid;
    gap: 8px;
    min-inline-size: 0;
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
    min-inline-size: 0;
    color: var(--primary-text-color, #1c1c1e);
    font-weight: 400;
    overflow-wrap: anywhere;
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

  /* The one start button (v0.4.0): its own row above the other controls, the label wraps and is never cut. */
  button.primary {
    /* 50 % instead of 60 %: a yellow theme primary (#ffeb3b) reaches only 4.45:1 with the lighter mix, 5.6:1 with this one. */
    --rc-accent: color-mix(in srgb, var(--rc-fill) 50%, var(--primary-text-color, #1c1c1e));
    --rc-on-accent: var(--card-background-color, #fff);
    flex-direction: row;
    gap: 8px;
    min-block-size: 56px;
    padding: 10px 16px;
    background: var(--rc-accent);
    color: var(--rc-on-accent);
    font-size: 17px;
    line-height: 22px;
    font-variant-numeric: tabular-nums;
  }

  button.primary .icon {
    flex: none;
    width: 24px;
    height: 24px;
  }

  button.primary .label {
    overflow: visible;
    white-space: normal;
    overflow-wrap: anywhere;
    text-align: center;
    text-overflow: clip;
    text-wrap: balance;
  }

  /* Hover and pressed move the fill away from the label color, so the 4.5:1 of the label holds. */
  button.primary:active:not(:disabled, [aria-disabled="true"]) {
    background: color-mix(in srgb, var(--rc-accent) 85%, var(--primary-text-color, #1c1c1e));
  }

  @media (hover: hover) {
    button.primary:hover:not(:disabled, [aria-disabled="true"]) {
      background: color-mix(in srgb, var(--rc-accent) 90%, var(--primary-text-color, #1c1c1e));
    }
  }

  button.primary[aria-disabled="true"] {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 12%, transparent);
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
    cursor: default;
  }

  button.primary[aria-busy="true"] {
    background: var(--rc-accent);
    color: var(--rc-on-accent);
    cursor: progress;
  }

  .start-hint {
    margin: -4px 16px 0;
    font-size: 13px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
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

  /* In the stack and the split the columns and regions of the skeleton are cells of the view (as when finished). */
  .placeholder[data-layout="stack"],
  .placeholder[data-layout="split"] {
    display: contents;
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
  .rooms,
  .rooms-settings,
  .dock {
    /*
     * Accent for text, borders and fills of the selection UI. The plain --rc-fill reaches only 4.0:1 against white
     * with the HA default blue and 2.3:1 in dark themes; mixed 40 % towards the text color it holds 4.5:1 for text on
     * the tint and for the card color on the fill (light and dark, mid-tone accents included).
     */
    --rc-accent: color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e));
    --rc-on-accent: var(--card-background-color, #fff);
  }

  .rooms {
    display: grid;
    gap: 12px;
    min-inline-size: 0;
  }

  .sechead {
    min-inline-size: 0;
  }

  .sechead :is(h2, h3) {
    margin: 0;
    overflow-wrap: anywhere;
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

  .room-chip-check {
    display: inline-flex;
    flex: none;
    align-items: center;
    align-self: center;
    justify-content: center;
    inline-size: 18px;
    block-size: 18px;
    animation: check-in 150ms ease-out;
  }

  .room-chip-check .icon {
    inline-size: 18px;
    block-size: 18px;
  }

  @keyframes check-in {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }

  /* Segment choice (increment 16c, AC-203): caption above a group whose segments wrap into further rows. */
  .segmented-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px 12px;
    min-inline-size: 0;
  }

  .segmented-field > [role="radiogroup"] {
    grid-column: 1 / -1;
  }

  .segmented-label {
    color: var(--primary-text-color, #1c1c1e);
    font-size: 15px;
    font-weight: 500;
  }

  /* Caption (left) and a value without segment (right) share the first row and wrap instead of overlapping; the group follows below. */
  .segmented-value {
    justify-self: end;
    text-align: end;
    overflow-wrap: anywhere;
    font-size: 15px;
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 70%, var(--primary-text-color, #1c1c1e));
  }

  /* Hint and error of a strength choice (AC-199, AC-212, AC-219). */
  .strength-hint,
  .rooms-mode-note {
    margin: 4px 0 0;
    font-size: 13px;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
  }

  .strength-error:not(:empty) {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    box-sizing: border-box;
    margin: 4px 0 0;
    padding: 12px;
    border-radius: 12px;
    font-size: 15px;
    background: color-mix(in srgb, var(--error-color, #c62828) 12%, transparent);
    color: var(--primary-text-color, #1c1c1e);
  }

  .strength-error .icon {
    flex: none;
    inline-size: 20px;
    block-size: 20px;
    color: color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e));
  }

  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    padding: 2px;
    border-radius: 12px;
    background: var(--rc-track);
  }

  .segmented button {
    flex: 1 1 auto;
    box-sizing: border-box;
    /* 48 px: three numerals plus gaps still fit one row in a 239 px card (171 px inside the group). */
    min-inline-size: 48px;
    min-block-size: 44px;
    padding: 0 12px;
    border: 2px solid transparent;
    border-radius: 10px;
    background: transparent;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 16px;
    font-weight: 500;
    overflow-wrap: anywhere;
    transition: background-color 150ms, border-color 150ms;
  }

  @media (hover: hover) {
    .segmented button[aria-checked="false"]:hover:not([aria-disabled="true"]) {
      background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
    }
  }

  .segmented button[aria-checked="false"]:active:not([aria-disabled="true"]) {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 10%, transparent);
    transform: none;
  }

  /* A visible accent border (not only a pale card-colored thumb) keeps the selected segment at 3:1 against the track. */
  .segmented button[aria-checked="true"] {
    border-color: var(--rc-accent);
    background: var(--card-background-color, #fff);
    /* Pulled 30 % towards the text color: the bare accent drops to 4.3:1 on the card with a yellow theme primary. */
    color: color-mix(in srgb, var(--rc-accent) 70%, var(--primary-text-color, #1c1c1e));
    font-weight: 600;
  }

  /* No scale on press (the generic button rule would shrink the chosen segment). */
  .segmented button:active {
    transform: none;
  }

  /* The ring stays inside: the settings area clips its overflow. */
  .segmented button:focus-visible {
    outline: 3px solid var(--rc-accent);
    outline-offset: -3px;
  }

  /* The chosen segment already has an accent border (and always holds the focus): the ring sits inside it in the text color. */
  .segmented button[aria-checked="true"]:focus-visible {
    outline-color: var(--primary-text-color, #1c1c1e);
    outline-offset: -5px;
  }

  /* Note below the repeats while no room is chosen (AC-193). */
  .repeat-note {
    margin: 4px 0 0;
    font-size: 13px;
    font-weight: 400;
    line-height: 1.35;
    overflow-wrap: anywhere;
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 60%, var(--primary-text-color, #1c1c1e));
  }

  /* Locked while a start waits (AC-189): content dimmed by color, not opacity; still focusable. */
  button.room-chip[aria-disabled="true"],
  .segmented button[aria-disabled="true"] {
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 60%, transparent);
    cursor: progress;
  }

  /* The failure at the start button offers "Reload" below its text (AC-117, AC-192). */
  .controls .notice-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-inline-size: 0;
    font-size: 15px;
    font-weight: 400;
    overflow-wrap: anywhere;
  }

  .controls .notice-body .notice-title {
    font-weight: 600;
  }

  .controls .notice-body .rooms-reload {
    min-block-size: 44px;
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

  /* The chosen but disabled "custom" keeps readable text instead of the browser's default gray (>= 4.5:1). */
  .rooms-mode select option:disabled,
  .rooms-mode select:has(option:checked:disabled) {
    color: color-mix(in srgb, var(--secondary-text-color, #5c5c60) 70%, var(--primary-text-color, #1c1c1e));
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

  .rooms-mode-empty {
    background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent);
  }

  .rooms-mode-warning,
  .rooms-mode-error:not(:empty) {
    background: color-mix(in srgb, var(--error-color, #c62828) 12%, transparent);
  }

  .rooms-mode-warning .icon,
  .rooms-mode-error .icon {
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
    margin-block: 0;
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

  .rooms-settings-summary:empty {
    display: none;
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
    min-inline-size: 0;
    max-inline-size: 100%;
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
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .job-pill .icon {
    flex: none;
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
  .job-hint,
  .job-end {
    color: var(--rc-job-muted);
    font-size: 15px;
    font-variant-numeric: tabular-nums;
  }

  .job-end {
    overflow-wrap: break-word;
  }

  .job-mode {
    margin: 0;
    margin-block-start: -4px;
    min-inline-size: 0;
    color: var(--rc-job-muted);
    font-size: 15px;
    font-weight: 400;
    line-height: 20px;
    overflow-wrap: anywhere;
  }

  @supports (text-wrap: pretty) {
    .job-mode {
      text-wrap: pretty;
    }
  }

  .job-note {
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: 20px;
    min-inline-size: 0;
    color: var(--rc-job-muted);
    font-size: 15px;
    overflow-wrap: anywhere;
  }

  .job-note .icon {
    inline-size: 16px;
    block-size: 16px;
    flex: none;
  }

  .job-pill[data-kind="ended"] .icon {
    color: var(--rc-job-muted);
  }

  .job-hint {
    display: flex;
    align-items: center;
    gap: 8px;
    /* As tall as the active-room line that replaces it: no jump on the first room report. */
    min-block-size: 20px;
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
    transition: background-color 200ms ease-out;
  }

  .job-row + .job-row {
    border-block-start: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .job-row-name {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--primary-text-color, #1c1c1e);
    font-size: 16px;
    font-weight: 500;
  }

  .job-row-icon {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    inline-size: 20px;
    block-size: 20px;
  }

  .job-row-icon .icon {
    inline-size: 20px;
    block-size: 20px;
    transition: color 200ms ease-out;
  }

  .job-row-word {
    flex: none;
    color: var(--rc-job-muted);
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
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

  .job-row[data-status="unreported"] .icon {
    color: var(--rc-job-muted);
  }

  /* Loading: the reserved area is static, never pulsing. */
  .job-skeleton {
    display: grid;
    gap: 12px;
  }

  .job .skeleton {
    animation: none;
  }

  .job-skeleton-head {
    block-size: 24px;
    inline-size: 40%;
  }

  .job-skeleton-summary {
    display: grid;
    gap: 4px;
  }

  .job-skeleton-line {
    block-size: 20px;
    inline-size: 60%;
  }

  .job-skeleton-line + .job-skeleton-line {
    block-size: 18px;
  }

  .job-skeleton-note {
    block-size: 20px;
    inline-size: 40%;
  }

  .job-skeleton-mode {
    block-size: 20px;
    inline-size: 70%;
    /* Same offset as .job-mode (pulled up only): the reserved height equals the real line. */
    margin-block-start: -4px;
  }

  .job-skeleton-bar {
    block-size: 4px;
    margin-block: 4px;
    border-radius: 2px;
  }

  .job-skeleton-list {
    display: grid;
    overflow: hidden;
    border-radius: 14px;
  }

  .job-skeleton-row {
    box-sizing: border-box;
    block-size: 48px;
    border-radius: 0;
  }

  .job-skeleton-row + .job-skeleton-row {
    border-block-start: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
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
    /* "Reload" takes the full row under the failure text (at least 44 px high, easy to hit). */
    .controls .notice-body .rooms-reload {
      align-self: stretch;
    }

    /* Icon-only secondary buttons; the label stays in the DOM and in the accessible name. */
    button.secondary .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    .status-header h3 {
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

    .job-mode,
    .job-skeleton-mode {
      display: none;
    }

    /* Multi-line hint: the symbol stays at the first line. */
    .controls .notice {
      align-items: flex-start;
    }

    /* Very small card (AC-85): only active room and progress stay. */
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
    /* Messages under the start button: symbol above the text, so the text keeps the whole width. */
    .controls .notice {
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 12px;
    }

    .map-hint {
      display: none;
    }

    .job-active {
      font-size: 15px;
      font-weight: 400;
    }
  }

  /* Four segments (mop intensity) at phone width: an even 2 x 2 instead of three plus one orphan stretched over the full row. */
  @container (min-width: 280px) and (max-width: 479px) {
    .segmented:has(> button:nth-child(4):last-child) {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (min-width: 480px) {
    .view {
      padding: 20px;
      --rc-map-ratio: 3 / 2;
    }
  }

  @container (min-width: 480px) and (max-width: 799px) {
    .skeleton.controls-block {
      height: 56px;
    }

    /* Settings panel: the mode as a row (label left, control right); segment choices keep one column. */
    .rooms-mode {
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 12px;
    }

    .rooms-mode-field {
      justify-self: end;
      inline-size: 100%;
      max-inline-size: 320px;
    }
  }

  /*
   * From 800 px card width. The placement rules of the wide "Standard" layout name data-layout="standard"
   * (Gestapelt and the split keep their own rules); only the tracks of the split are set here besides.
   */
  @container rc-card (min-width: 800px) {
    .view {
      padding: 24px;
      --rc-map-ratio: 2 / 1;
    }

    .map-select {
      max-inline-size: 360px;
    }

    .view[data-layout="standard"] .map {
      grid-column: 1 / -1;
      grid-row: 1;
      max-block-size: 360px;
    }

    .view[data-layout="standard"] .map[data-frame="follow"][data-crop] {
      /* Follow (18f): no 360 px cap, only map_max_height. */
      max-block-size: var(--rc-map-max, none);
    }

    .view[data-layout="split"][data-side="left"][data-ratio="1-1"],
    .view[data-layout="split"][data-side="left"][data-ratio="auto"] {
      /* Map : rest with 320 px kept for the neighbour (ADR 0008 R-1 a); "auto" renders as 1 : 1 until it is measured. */
      grid-template-columns: minmax(0, 1fr) minmax(320px, 1fr);
    }

    .view[data-layout="split"][data-side="left"][data-ratio="auto"][data-measured] {
      /* "Automatisch" (18g, ADR 0008 Z-7): the measured map column in px, no fr track, never animated. */
      grid-template-columns: var(--rc-map-col) minmax(320px, 1fr);
    }

    .view[data-layout="split"][data-side="right"][data-ratio="auto"][data-measured] {
      grid-template-columns: minmax(320px, 1fr) var(--rc-map-col);
    }

    .view[data-layout="split"][data-side="left"][data-ratio="3-2"] {
      grid-template-columns: minmax(0, 3fr) minmax(320px, 2fr);
    }

    .view[data-layout="split"][data-side="left"][data-ratio="2-1"] {
      grid-template-columns: minmax(0, 2fr) minmax(320px, 1fr);
    }

    .view[data-layout="split"][data-side="right"][data-ratio="1-1"],
    .view[data-layout="split"][data-side="right"][data-ratio="auto"] {
      grid-template-columns: minmax(320px, 1fr) minmax(0, 1fr);
    }

    .view[data-layout="split"][data-side="right"][data-ratio="3-2"] {
      grid-template-columns: minmax(320px, 2fr) minmax(0, 3fr);
    }

    .view[data-layout="split"][data-side="right"][data-ratio="2-1"] {
      grid-template-columns: minmax(320px, 1fr) minmax(0, 2fr);
    }

    /* Two columns only once the controls slot has content (status left and controls right). */
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) {
      grid-template-columns: 1fr 1fr;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .status-header {
      grid-column: 1;
      grid-row: 2;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .progress {
      grid-column: 1;
      grid-row: 3;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .controls {
      grid-column: 2;
      grid-row: 2 / span 2;
      align-self: center;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(.error-banner) .controls,
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(> .notice) > .controls {
      grid-column: 2;
      grid-row: 2 / span 3;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(.error-banner) .error-banner,
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(> .notice) > .notice {
      grid-column: 1;
      grid-row: 4;
    }

    /* Rooms: right column directly below the controls (below a spanning error/notice row as well). */
    .view[data-layout="standard"] .rooms {
      grid-column: 1 / -1;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .rooms {
      grid-column: 2;
      grid-row: 4;
      align-self: start;
    }

    /* Settings: right column in the next free row below the rooms (the row is left to auto-placement). */
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .rooms-settings {
      grid-column: 2;
      align-self: start;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(.error-banner) .rooms,
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(> .notice) > .rooms {
      grid-row: 5;
    }

    /* Job area next to the map (AC-84); the list scrolls inside and the summary stays on top. */
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)):has(.job) .map {
      grid-column: 1;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .job {
      grid-column: 2;
      grid-row: 1;
      align-self: stretch;
      display: flex;
      flex-direction: column;
      min-block-size: 240px;
      contain: size;
    }

    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) .job > .job-list {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .view[data-height="fixed"][data-layout="standard"]:has(.region-map):has(> .region-map [data-frame="fill"]):has(.controls:not(:empty)):has(.job) {
      /* The job area beside the map needs 240 px (contain: size); a smaller map row would let it spill into row 2. */
      grid-template-rows: minmax(240px, 1fr);
    }

    .placeholder[data-layout="standard"] {
      grid-column: 1 / -1;
    }

    .placeholder[data-layout="standard"] {
      grid-template-columns: 1fr 1fr;
    }

    .placeholder[data-layout="standard"] .map-block {
      grid-column: 1 / -1;
      grid-row: 1;
      max-block-size: 360px;
    }

    .placeholder[data-layout="standard"] .status-header {
      grid-column: 1;
      grid-row: 2;
    }

    .placeholder[data-layout="standard"] .track {
      grid-column: 1;
      grid-row: 3;
    }

    .placeholder[data-layout="standard"] .controls-block {
      grid-column: 2;
      grid-row: 2 / span 2;
      align-self: center;
    }
  }

  /* Dock section (increment 17f): switch tiles in a container-query grid. */
  .dock {
    display: grid;
    gap: 12px;
    margin-block: 0;
    min-inline-size: 0;
  }

  .dock-note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 0;
    font-size: 13px;
    line-height: 1.35;
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 70%, transparent);
  }

  .dock-note .icon {
    flex: none;
    inline-size: 16px;
    block-size: 16px;
  }

  .dock-grid {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dock-item {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 6px;
    min-inline-size: 0;
  }

  .dock-grid > .dock-item:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }

  button.dock-tile {
    position: relative;
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 4px;
    min-block-size: 64px;
    padding: 12px;
    border: 2px solid color-mix(in srgb, var(--primary-text-color, #1c1c1e) 50%, transparent);
    border-radius: 14px;
    background: var(--rc-track);
    color: var(--primary-text-color, #1c1c1e);
    text-align: start;
    transition:
      background-color 150ms ease-out,
      border-color 150ms ease-out,
      color 150ms ease-out;
  }

  button.dock-tile:active {
    transform: none;
  }

  button.dock-tile .icon {
    inline-size: 24px;
    block-size: 24px;
  }

  .dock-label {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    hyphens: auto;
    font-size: 15px;
    font-weight: 600;
    line-height: 1.25;
  }

  .dock-state {
    font-size: 13px;
    font-weight: 500;
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 70%, transparent);
  }

  button.dock-tile[aria-checked="true"] {
    border-color: var(--rc-accent);
    background: var(--rc-accent);
    color: var(--rc-on-accent);
  }

  button.dock-tile[aria-checked="true"] .dock-state {
    color: inherit;
  }

  @media (hover: hover) {
    button.dock-tile:not([aria-disabled="true"], [aria-busy="true"]):hover {
      background: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 12%, transparent);
    }

    button.dock-tile[aria-checked="true"]:not([aria-disabled="true"], [aria-busy="true"]):hover {
      background: color-mix(in srgb, var(--rc-accent) 90%, var(--primary-text-color, #1c1c1e));
    }
  }

  button.dock-tile:focus-visible {
    outline: 3px solid var(--rc-accent);
    outline-offset: -3px;
  }

  button.dock-tile[aria-checked="true"]:focus-visible {
    outline-color: var(--rc-on-accent);
  }

  button.dock-tile[aria-disabled="true"] {
    cursor: not-allowed;
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 60%, transparent);
  }

  /* The state text carries information ("Not available"), so it stays at the normal 70 % (4.5:1) while the rest dims. */
  button.dock-tile[aria-disabled="true"] .dock-state {
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 70%, transparent);
  }

  /* Robot unavailable: the state stays readable, a switched-on tile keeps its accent border on the card color. */
  button.dock-tile[aria-disabled="true"][aria-checked="true"] {
    background: var(--card-background-color, #fff);
    border-color: var(--rc-accent);
    color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 60%, transparent);
  }

  button.dock-tile[data-state="unavailable"] {
    border-style: dashed;
    background: var(--rc-track);
  }

  button.dock-tile[aria-busy="true"] {
    cursor: progress;
  }

  button.dock-tile .spinner {
    position: absolute;
    inset-block-start: 12px;
    inset-inline-end: 12px;
    inline-size: 16px;
    block-size: 16px;
  }

  .dock-error {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 0;
    font-size: 13px;
    line-height: 1.35;
    color: color-mix(in srgb, var(--error-color, #b3261e) 70%, var(--primary-text-color, #1c1c1e));
  }

  .dock-error .icon {
    flex: none;
    inline-size: 16px;
    block-size: 16px;
  }

  /* One column up to 239 px; from 480 px the tile lies flat (icon left, text right). */
  @container (max-width: 239px) {
    .dock-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* Two narrow columns (240 to 359 px): "Staubentleerung" (about 120 px at 15 px) would split mid-word at 320 px. */
  @container (min-width: 240px) and (max-width: 359px) {
    button.dock-tile {
      padding-inline: 10px;
    }

    .dock-label {
      font-size: 14px;
    }
  }

  @container (min-width: 480px) {
    .dock-grid {
      gap: 12px;
    }

    button.dock-tile {
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-areas:
        "icon label"
        "icon state";
      align-items: center;
      column-gap: 12px;
      min-block-size: 56px;
    }

    button.dock-tile .icon:not(.spinner) {
      grid-area: icon;
    }

    button.dock-tile .dock-label {
      grid-area: label;
      align-self: end;
    }

    button.dock-tile .dock-state {
      grid-area: state;
      align-self: start;
    }
  }

  @container rc-card (min-width: 800px) {
    ha-card:has(.region-map):has(> .view[data-layout="standard"]) .view:has(.controls:not(:empty)) > .dock {
      grid-column: 2;
      align-self: start;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    button.dock-tile {
      transition: none;
    }

    button.dock-tile .spinner {
      animation: none;
    }
  }

  @media (prefers-contrast: more) {
    button.dock-tile:not([aria-checked="true"]) {
      border-color: var(--primary-text-color, #1c1c1e);
    }

    button.dock-tile:not([aria-checked="true"]) .dock-state {
      color: var(--primary-text-color, #1c1c1e);
    }

    button.dock-tile[aria-disabled="true"] {
      color: color-mix(in srgb, var(--primary-text-color, #1c1c1e) 75%, transparent);
    }
  }

  @media (forced-colors: active) {
    button.dock-tile {
      border-color: CanvasText;
      color: ButtonText;
    }

    button.dock-tile[aria-checked="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    button.dock-tile[aria-disabled="true"] {
      border-color: GrayText;
      color: GrayText;
    }

    button.dock-tile:focus-visible {
      outline-color: CanvasText;
    }

    .dock-error {
      color: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .controls,
    .spinner {
      animation: none;
    }

    button.room-chip,
    button.rooms-reload,
    button.primary,
    button.rooms-settings-toggle,
    .rooms-settings-toggle > .icon,
    .segmented button,
    .rooms-mode select {
      transition: none;
    }

    button.room-chip:active,
    button.primary:active {
      transform: none;
    }

    .room-chip-check {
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
    .job-row-icon .icon {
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
    .job {
      --rc-job-muted: var(--primary-text-color, #1c1c1e);
    }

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

    button.primary:not(:disabled) {
      border-color: currentColor;
    }

    .start-hint {
      color: var(--primary-text-color, #1c1c1e);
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

    .segmented button[aria-checked="true"] {
      border-color: var(--primary-text-color, #1c1c1e);
    }

    .segmented {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }

    .rooms-settings {
      border: 1px solid var(--primary-text-color, #1c1c1e);
      background: none;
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
    .rooms-mode-error:not(:empty) {
      border: 1px solid var(--primary-text-color, #1c1c1e);
      background: none;
    }

    .controls .notice,
    .repeat-note {
      color: var(--primary-text-color, #1c1c1e);
    }

    .controls .notice {
      border: 1px solid currentColor;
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
      padding-inline-start: 14px;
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
    .rooms-mode-error:not(:empty),
    .controls .notice {
      border: 1px solid CanvasText;
    }

    .controls .notice:not(.info) {
      border-width: 2px;
    }

    .rooms-mode-warning .icon,
    .rooms-mode-error .icon,
    .strength-error .icon {
      color: CanvasText;
    }

    /* The error tint is dropped in forced colors: a border keeps the message recognizable. */
    .strength-error:not(:empty) {
      border: 1px solid CanvasText;
    }

    button.room-chip[aria-disabled="true"],
    .segmented button[aria-disabled="true"] {
      color: GrayText;
      border-color: GrayText;
    }

    .spinner {
      color: ButtonText;
    }

    button.room-chip,
    .rooms-empty,
    .rooms-settings,
    .segmented {
      border: 1px solid CanvasText;
    }

    .segmented button:focus-visible {
      outline-color: Highlight;
    }

    /* The chosen segment is filled with Highlight: the ring needs the paired text color to stay visible. */
    .segmented button[aria-checked="true"]:focus-visible {
      outline-color: HighlightText;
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

    .room-chip-check {
      color: Highlight;
    }

    /* System color pairs only; without the opt-out the browser paints a Canvas backplate behind the digit. */
    .segmented button[aria-checked="true"] {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }

    /* The unavailable look (muted tint) is dropped in forced colors: GrayText keeps it recognizable. */
    button.primary {
      border: 2px solid ButtonText;
    }

    button.primary[aria-disabled="true"]:not([aria-busy="true"]) {
      color: GrayText;
      border-color: GrayText;
    }

    button.primary:focus-visible {
      outline: 3px solid Highlight;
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
    .job-hint .icon,
    .job-pill .icon,
    .job-pill[data-kind="ended"] .icon {
      color: CanvasText;
    }

    .job-hint,
    .job-end,
    .job-mode,
    .job-note {
      color: CanvasText;
    }

    .job-row[data-status="running"] {
      background: none;
      border-inline-start: 3px solid Highlight;
      padding-inline-start: 13px;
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
