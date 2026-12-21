import { describe, expect, it } from "vitest";
import { chooseMapImage, type MapImageCandidate } from "./map-image";

const img = (entity_id: string, friendly_name: string | null): MapImageCandidate => ({
  entity_id,
  friendly_name,
});

const TWO_MAPS = [
  img("image.robert_obergeschoss", "Robert Obergeschoss"),
  img("image.robert_erdgeschoss", "Robert Erdgeschoss"),
];

const choose = (
  candidates: MapImageCandidate[],
  selected: string | null,
  override: string | null = null,
) => chooseMapImage({ candidates, selected, override });

describe("chooseMapImage: assignment by map name (AC-31, ADR 0006 rule 6)", () => {
  it("AC-31: picks the image whose friendly_name ends with ' ' + selected map name", () => {
    expect(choose(TWO_MAPS, "Obergeschoss")).toEqual({
      entity_id: "image.robert_obergeschoss",
      ambiguous: false,
    });
  });

  it("AC-31: picks the other image when the selected map changes", () => {
    expect(choose(TWO_MAPS, "Erdgeschoss").entity_id).toBe("image.robert_erdgeschoss");
  });

  it("AC-31: picks the image whose friendly_name equals the map name", () => {
    const candidates = [img("image.a", "Keller"), img("image.b", "Dachboden")];
    expect(choose(candidates, "Dachboden")).toEqual({ entity_id: "image.b", ambiguous: false });
  });

  it("AC-31: prefers the exact name over a name that only ends with it", () => {
    const candidates = [img("image.a", "Haus Keller"), img("image.b", "Keller")];
    expect(choose(candidates, "Keller")).toEqual({ entity_id: "image.b", ambiguous: false });
  });

  it("AC-31: does not match a name that merely ends with the same characters", () => {
    // "Map 1" must not select "Robert Map 11": the suffix needs the separating space.
    const candidates = [img("image.a", "Robert Map 11"), img("image.b", "Robert Map 1")];
    expect(choose(candidates, "Map 1").entity_id).toBe("image.b");
  });

  it("AC-31: matches unnamed maps by their default name", () => {
    const candidates = [img("image.a", "Robert Map 0"), img("image.b", "Robert Map 1")];
    expect(choose(candidates, "Map 1")).toEqual({ entity_id: "image.b", ambiguous: false });
  });

  it("AC-31: is independent of the order of the candidates", () => {
    const reversed = [...TWO_MAPS].reverse();
    expect(choose(reversed, "Obergeschoss").entity_id).toBe("image.robert_obergeschoss");
  });
});

describe("chooseMapImage: single image (AC-24)", () => {
  it("AC-24: takes the only image directly without a hint", () => {
    expect(choose([img("image.robert_map_0", "Robert Map 0")], "Erdgeschoss")).toEqual({
      entity_id: "image.robert_map_0",
      ambiguous: false,
    });
  });

  it("AC-24: takes the only image when the select does not exist", () => {
    expect(choose([img("image.robert_map_0", null)], null)).toEqual({
      entity_id: "image.robert_map_0",
      ambiguous: false,
    });
  });
});

describe("chooseMapImage: no match falls back with a hint (AC-31)", () => {
  it("AC-31: takes the first image by entity_id and flags it as ambiguous when no name matches", () => {
    expect(choose(TWO_MAPS, "Keller")).toEqual({
      entity_id: "image.robert_erdgeschoss",
      ambiguous: true,
    });
  });

  it.each(["unknown", "unavailable", ""])(
    "AC-31: falls back with a hint when the select state is '%s'",
    (state) => {
      expect(choose(TWO_MAPS, state)).toEqual({
        entity_id: "image.robert_erdgeschoss",
        ambiguous: true,
      });
    },
  );

  it("AC-31: falls back with a hint when the select does not exist but several images do", () => {
    expect(choose(TWO_MAPS, null)).toEqual({
      entity_id: "image.robert_erdgeschoss",
      ambiguous: true,
    });
  });

  it("AC-31: flags a hint when two images end with the selected name", () => {
    const candidates = [img("image.b", "Haus A Keller"), img("image.a", "Haus B Keller")];
    expect(choose(candidates, "Keller")).toEqual({ entity_id: "image.a", ambiguous: true });
  });

  it("AC-31: never matches an image without friendly_name", () => {
    const candidates = [img("image.a", null), img("image.b", "Robert Obergeschoss")];
    expect(choose(candidates, "Obergeschoss").entity_id).toBe("image.b");
  });

  it("AC-27: returns no image and no hint when there are no candidates", () => {
    expect(choose([], "Erdgeschoss")).toEqual({ entity_id: null, ambiguous: false });
  });
});

describe("chooseMapImage: override map_image (ADR 0006 rule 6)", () => {
  it("AC-7: the override forces a fixed image regardless of the selected map", () => {
    expect(choose(TWO_MAPS, "Obergeschoss", "image.robert_erdgeschoss")).toEqual({
      entity_id: "image.robert_erdgeschoss",
      ambiguous: false,
    });
  });

  it("AC-7: the override wins without a hint even when the select state is unknown", () => {
    expect(choose(TWO_MAPS, "unknown", "image.robert_obergeschoss")).toEqual({
      entity_id: "image.robert_obergeschoss",
      ambiguous: false,
    });
  });

  it("AC-7: the override wins even when it is not among the candidates (foreign entity)", () => {
    expect(choose(TWO_MAPS, "Erdgeschoss", "image.other")).toEqual({
      entity_id: "image.other",
      ambiguous: false,
    });
  });
});
