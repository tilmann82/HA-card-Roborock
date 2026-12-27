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

/** Material Design Icons "lock". */
export const lockIcon = () =>
  icon(
    "M12 17a2 2 0 0 1-2-2c0-1.11.89-2 2-2a2 2 0 0 1 2 2 2 2 0 0 1-2 2m6 3V10H6v10h12m0-12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10c0-1.11.89-2 2-2h1V6a5 5 0 0 1 5-5 5 5 0 0 1 5 5v2h1m-6-5a3 3 0 0 0-3 3v2h6V6a3 3 0 0 0-3-3Z",
  );

/** Material Design Icons "map-marker". */
export const placeIcon = () =>
  icon(
    "M12 11.5A2.5 2.5 0 0 1 9.5 9 2.5 2.5 0 0 1 12 6.5 2.5 2.5 0 0 1 14.5 9a2.5 2.5 0 0 1-2.5 2.5M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Z",
  );

/** Ring spinner (three quarters of a circle); the rotation is done in CSS. */
export const spinnerIcon = () =>
  svg`<svg class="icon spinner" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" /></svg>`;

/** Chevron pointing down (settings disclosure, select field). */
export const chevronDownIcon = () =>
  svg`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`;

const strokeIcon = (body: ReturnType<typeof svg>) =>
  svg`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** Hollow circle: a room that is still open. */
export const circleIcon = () => strokeIcon(svg`<circle cx="12" cy="12" r="9" />`);

/** Hollow circle with a dash: a room of a whole home run that never reported (AC-177). */
export const circleMinusIcon = () =>
  strokeIcon(svg`<circle cx="12" cy="12" r="9" /><path d="M8 12h8" />`);

/** Circle with a dot: the room the robot is cleaning. */
export const circleDotIcon = () =>
  strokeIcon(
    svg`<circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" fill="currentColor" />`,
  );

/** Filled circle with a check mark: a finished room. */
export const circleCheckIcon = () =>
  svg`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" /><path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="var(--rc-on-fill, var(--card-background-color, #fff))" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>`;

/** Check mark: a completed run. */
export const checkIcon = () => strokeIcon(svg`<path d="M5 12.5l4.5 4.5L19 7.5" />`);

/** Cross: an aborted run. */
export const crossIcon = () => strokeIcon(svg`<path d="M6 6l12 12M18 6L6 18" />`);

/** Clock: data that is not up to date. */
export const clockIcon = () =>
  strokeIcon(svg`<circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />`);

/** Flag: a run that ended without a known plan. */
export const flagIcon = () => strokeIcon(svg`<path d="M6 21V4M6 5h12l-2.5 4 2.5 4H6" />`);

/** Arrow: the robot only passes through a room. */
export const arrowIcon = () => strokeIcon(svg`<path d="M5 12h14M13 6l6 6-6 6" />`);

/** Material Design Icons "cloud-off-outline" style: a slashed circle for "not available". */
export const unavailableIcon = () =>
  icon(
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2c1.85 0 3.55.63 4.9 1.69L5.69 16.9A8 8 0 0 1 12 4Zm0 16c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A8 8 0 0 1 12 20Z",
  );

/** Dock: mop with three hot-air waves (mop drying). */
export const dockMopDryingIcon = () =>
  strokeIcon(
    svg`<path d="M7 9c-1.5-1.6 1.5-2.4 0-4M12 9c-1.5-1.6 1.5-2.4 0-4M17 9c-1.5-1.6 1.5-2.4 0-4" /><rect x="4" y="12.5" width="16" height="4.5" rx="2.25" /><path d="M7.5 17v3.5M12 17v3.5M16.5 17v3.5" />`,
  );

/** Dock: drop above a mop (mop washing). */
export const dockMopWashingIcon = () =>
  strokeIcon(
    svg`<path d="M12 2.5c2.2 2.6 3.5 4.2 3.5 6a3.5 3.5 0 0 1-7 0c0-1.8 1.3-3.4 3.5-6Z" /><rect x="4" y="13.5" width="16" height="4.5" rx="2.25" /><path d="M7.5 18v3M12 18v3M16.5 18v3" />`,
  );

/** Dock: dust cloud above a bag with an arrow (dust emptying). */
export const dockDustEmptyingIcon = () =>
  strokeIcon(
    svg`<circle cx="8.5" cy="4.5" r="1.1" fill="currentColor" stroke="none" /><circle cx="12" cy="3" r="1.1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="4.5" r="1.1" fill="currentColor" stroke="none" /><path d="M6.5 8h11l1.5 11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" /><path d="M12 11v6M9.5 14.5l2.5 2.5 2.5-2.5" />`,
  );

/** Dock: shield with a child figure (child lock). */
export const dockChildLockIcon = () =>
  strokeIcon(
    svg`<path d="M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6Z" /><circle cx="12" cy="9.5" r="1.7" /><path d="M9.3 16v-2.2a2.7 2.7 0 0 1 5.4 0V16" />`,
  );
