// Test matrix of the appearance checks (AC-31 to AC-34): color schemes and card widths.
// Plain data without Playwright or axe imports; appearance.ts re-exports it. Cards and this package
// are ES modules ("type": "module"), so the split is organisational only, not a loader requirement.

export type ColorScheme = "light" | "dark";

export const COLOR_SCHEMES: readonly ColorScheme[] = ["light", "dark"];
export const CARD_WIDTHS: readonly number[] = [150, 600];
