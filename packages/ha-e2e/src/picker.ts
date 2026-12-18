import type { ResolvedConfig } from "./config.mjs";

export interface CustomCardEntry {
  type: string;
  name?: string;
  description?: string;
}

/** Entry of `window.customCards` that belongs to the card under test. */
export function findPickerEntry(
  customCards: readonly CustomCardEntry[] | undefined,
  config: Pick<ResolvedConfig, "element" | "picker">,
): CustomCardEntry | undefined {
  return customCards?.find((entry) => entry.type === config.element);
}

/** True if the configured search text finds the entry by name or description. */
export function matchesPickerSearch(entry: CustomCardEntry, search: string): boolean {
  const needle = search.toLowerCase();
  return [entry.name, entry.description].some((text) => text?.toLowerCase().includes(needle));
}
