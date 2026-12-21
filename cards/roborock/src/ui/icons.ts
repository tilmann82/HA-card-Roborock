import { svg } from "lit";

const icon = (path: string) =>
  svg`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d=${path} /></svg>`;

/** Material Design Icons "alert" (triangle with exclamation mark). */
export const alertIcon = () => icon("M13 14h-2V9h2m0 9h-2v-2h2M1 21h22L12 2 1 21Z");

/** Material Design Icons "play". */
export const playIcon = () => icon("M8 5.14v14l11-7-11-7Z");

/** Material Design Icons "pause". */
export const pauseIcon = () => icon("M14 19h4V5h-4M6 19h4V5H6v14Z");

/** Material Design Icons "stop". */
export const stopIcon = () => icon("M18 18H6V6h12v12Z");

/** Material Design Icons "home". */
export const homeIcon = () => icon("M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8h5Z");

/** Material Design Icons "information". */
export const infoIcon = () =>
  icon(
    "M13 9h-2V7h2m0 10h-2v-6h2m-1-9A10 10 0 0 0 2 12a10 10 0 0 0 10 10 10 10 0 0 0 10-10A10 10 0 0 0 12 2Z",
  );

/** Material Design Icons "map-outline" (folded map). */
export const mapIcon = () =>
  icon(
    "M15 19l-6-2.11V5l6 2.11M20.5 3h-.16L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5a.5.5 0 0 0 .5.5c.05 0 .11 0 .16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5a.5.5 0 0 0-.5-.5Z",
  );

/** Ring spinner (three quarters of a circle); the rotation is done in CSS. */
export const spinnerIcon = () =>
  svg`<svg class="icon spinner" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" /></svg>`;

/** Material Design Icons "cloud-off-outline" style: a slashed circle for "not available". */
export const unavailableIcon = () =>
  icon(
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2c1.85 0 3.55.63 4.9 1.69L5.69 16.9A8 8 0 0 1 12 4Zm0 16c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A8 8 0 0 1 12 20Z",
  );
