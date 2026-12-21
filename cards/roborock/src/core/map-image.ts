/** Neutral record of a map image entity of the vacuum device. */
export interface MapImageCandidate {
  entity_id: string;
  friendly_name: string | null;
}

export interface MapImageInput {
  /** All image entities of the vacuum device (ADR 0006, rule 6), in any order. */
  candidates: readonly MapImageCandidate[];
  /** State of the map select (the selected map name); null when the select does not exist. */
  selected: string | null;
  /** Config override `map_image`, already checked to exist; forces a fixed image. */
  override: string | null;
}

export interface MapImageChoice {
  entity_id: string | null;
  /** True when the image was only guessed (several images, none matches the selected map). */
  ambiguous: boolean;
}

const NO_SELECTION = new Set(["", "unknown", "unavailable"]);

/** Uniquely matching candidate of a tier, or null when none or several match. */
function uniqueMatch(
  candidates: readonly MapImageCandidate[],
  matches: (name: string) => boolean,
): MapImageCandidate | null {
  const found = candidates.filter((c) => c.friendly_name !== null && matches(c.friendly_name));
  return found.length === 1 ? (found[0] ?? null) : null;
}

/**
 * Picks the image that belongs to the selected map (ADR 0006, rule 6): override, then the only
 * image, then the image named like the map (exact, then "<device> <map>"), else the first by
 * entity_id with `ambiguous`.
 */
export function chooseMapImage({ candidates, selected, override }: MapImageInput): MapImageChoice {
  if (override !== null) return { entity_id: override, ambiguous: false };
  const sorted = [...candidates].sort((a, b) => a.entity_id.localeCompare(b.entity_id));
  const [first] = sorted;
  if (!first) return { entity_id: null, ambiguous: false };
  if (sorted.length === 1) return { entity_id: first.entity_id, ambiguous: false };
  if (selected !== null && !NO_SELECTION.has(selected)) {
    const match =
      uniqueMatch(sorted, (name) => name === selected) ??
      uniqueMatch(sorted, (name) => name.endsWith(` ${selected}`));
    if (match) return { entity_id: match.entity_id, ambiguous: false };
  }
  return { entity_id: first.entity_id, ambiguous: true };
}
