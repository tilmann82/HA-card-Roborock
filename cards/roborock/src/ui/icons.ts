import { svg } from "lit";

const icon = (path: string) =>
  svg`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d=${path} /></svg>`;

/** Material Design Icons "alert" (triangle with exclamation mark). */
export const alertIcon = () => icon("M13 14h-2V9h2m0 9h-2v-2h2M1 21h22L12 2 1 21Z");

/** Material Design Icons "cloud-off-outline" style: a slashed circle for "not available". */
export const unavailableIcon = () =>
  icon(
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2c1.85 0 3.55.63 4.9 1.69L5.69 16.9A8 8 0 0 1 12 4Zm0 16c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A8 8 0 0 1 12 20Z",
  );
