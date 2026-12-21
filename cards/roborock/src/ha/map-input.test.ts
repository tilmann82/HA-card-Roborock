import { describe, expect, it } from "vitest";
import type { Hass } from "../types";
import { toMapReading } from "./map-input";

const BASE = "https://ha.example:8123";

function hassWith(picture: unknown, withHassUrl: boolean): Hass {
  return {
    states: {
      "image.map": {
        entity_id: "image.map",
        state: "2026-01-01T10:00:00+00:00",
        last_updated: "2026-01-01T10:00:01+00:00",
        attributes: picture === undefined ? {} : { entity_picture: picture },
      },
    },
    ...(withHassUrl ? { hassUrl: (path?: string) => new URL(path ?? "", BASE).toString() } : {}),
  } as unknown as Hass;
}

describe("toMapReading: picture URL", () => {
  it("prefixes a relative entity_picture with the hassUrl base", () => {
    const reading = toMapReading(hassWith("/api/image_proxy/image.map?token=t", true), "image.map");

    expect(reading?.entity_picture).toBe(`${BASE}/api/image_proxy/image.map?token=t`);
  });

  it("keeps a relative entity_picture unchanged without hassUrl", () => {
    const reading = toMapReading(
      hassWith("/api/image_proxy/image.map?token=t", false),
      "image.map",
    );

    expect(reading?.entity_picture).toBe("/api/image_proxy/image.map?token=t");
  });

  it("keeps an absolute entity_picture unchanged when hassUrl resolves it", () => {
    const reading = toMapReading(hassWith("https://cdn.example/map.png?x=1", true), "image.map");

    expect(reading?.entity_picture).toBe("https://cdn.example/map.png?x=1");
  });

  it("returns null for entity_picture when the attribute is missing", () => {
    const reading = toMapReading(hassWith(undefined, true), "image.map");

    expect(reading?.entity_picture).toBeNull();
  });

  it("returns null for entity_picture when the attribute is not a string", () => {
    const reading = toMapReading(hassWith(42, true), "image.map");

    expect(reading?.entity_picture).toBeNull();
  });

  it("passes state and last_updated through", () => {
    const reading = toMapReading(hassWith("/x", false), "image.map");

    expect(reading).toMatchObject({
      state: "2026-01-01T10:00:00+00:00",
      last_updated: "2026-01-01T10:00:01+00:00",
    });
  });

  it("returns undefined for a missing entity or entity id", () => {
    expect(toMapReading(hassWith("/x", true), "image.other")).toBeUndefined();
    expect(toMapReading(hassWith("/x", true), null)).toBeUndefined();
    expect(toMapReading(undefined, "image.map")).toBeUndefined();
  });
});
