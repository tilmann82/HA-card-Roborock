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
    --rc-fill: var(--primary-color, #0a64c8);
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

  .error-banner .icon,
  .notice .icon {
    color: var(--error-color, #c62828);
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

  .skeleton {
    border-radius: 6px;
    background: var(--rc-track);
    animation: shimmer 1.2s linear infinite;
  }

  .placeholder {
    display: grid;
    gap: 16px;
  }

  .skeleton.title {
    height: 34px;
    width: 60%;
  }

  /* Same height as the metrics block (dt 16 + gap 2 + dd 20). */
  .skeleton.metrics-line {
    height: 38px;
    width: 40%;
  }

  .skeleton.track {
    animation: none;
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

  @keyframes shimmer {
    50% {
      opacity: 0.5;
    }
  }

  @container (max-width: 319px) {
    h2 {
      font-size: 22px;
    }

    .metrics {
      flex-direction: column;
    }

    .skeleton.metrics-line {
      height: 84px;
    }
  }

  @container (min-width: 480px) {
    .view {
      padding: 20px;
    }
  }

  @container (min-width: 800px) {
    .view {
      padding: 24px;
    }

    /* Two columns only once the controls slot has content (increment 4). */
    .view:has(.controls:not(:empty)) {
      grid-template-columns: 1fr 1fr;
    }

    .status-header,
    .error-banner,
    .notice,
    .placeholder {
      grid-column: 1 / -1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fill {
      transition: none;
    }

    .skeleton {
      animation: none;
    }
  }

  @media (prefers-contrast: more) {
    ha-card {
      border: 1px solid var(--primary-text-color, #1c1c1e);
    }
  }
`;
