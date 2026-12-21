import { describe, expect, it } from "vitest";
import { buildMapViewModel, type MapImageReading, type MapViewInput } from "./map-view-model";

const PICTURE = "/api/image_proxy/image.robert_map?token=abc123";

const reading = (overrides: Partial<MapImageReading> = {}): MapImageReading => ({
  state: "2026-12-21T10:00:00+00:00",
  last_updated: "2026-12-21T10:00:00+00:00",
  entity_picture: PICTURE,
  ...overrides,
});

const input = (overrides: Partial<MapViewInput> = {}): MapViewInput => ({
  entity_id: "image.robert_map",
  reading: reading(),
  load: "loaded",
  ...overrides,
});

describe("map view model: states (AC-24, AC-26, AC-27)", () => {
  it("AC-24: is ready with the entity picture when the image has loaded", () => {
    const vm = buildMapViewModel(input());

    expect(vm.kind).toBe("ready");
    expect(vm.src).toContain("/api/image_proxy/image.robert_map?token=abc123");
  });

  it("AC-26: is loading, but already carries the URL, while the image has not loaded", () => {
    const vm = buildMapViewModel(input({ load: "pending" }));

    expect(vm.kind).toBe("loading");
    expect(vm.src).toContain("/api/image_proxy/image.robert_map");
  });

  it("AC-27: is empty without an image entity", () => {
    const vm = buildMapViewModel(input({ entity_id: null, reading: undefined }));

    expect(vm).toEqual({ kind: "empty", src: null });
  });

  it("AC-27: is empty when the resolved entity is not in the states", () => {
    const vm = buildMapViewModel(input({ reading: undefined }));

    expect(vm).toEqual({ kind: "empty", src: null });
  });

  it("AC-27: is unavailable when the image entity is unavailable", () => {
    const vm = buildMapViewModel(input({ reading: reading({ state: "unavailable" }) }));

    expect(vm).toEqual({ kind: "unavailable", src: null });
  });

  it("AC-27: is empty while the image entity has no image yet (state unknown)", () => {
    const vm = buildMapViewModel(
      input({ reading: reading({ state: "unknown", entity_picture: null }) }),
    );

    expect(vm).toEqual({ kind: "empty", src: null });
  });

  it("AC-27: is empty when the entity has no entity_picture", () => {
    const vm = buildMapViewModel(input({ reading: reading({ entity_picture: null }) }));

    expect(vm).toEqual({ kind: "empty", src: null });
  });

  it("AC-27: is an error without src when the image failed to load", () => {
    const vm = buildMapViewModel(input({ load: "failed" }));

    expect(vm).toEqual({ kind: "error", src: null });
  });

  it("AC-27: unavailable wins over a pending load", () => {
    const vm = buildMapViewModel(
      input({ load: "pending", reading: reading({ state: "unavailable" }) }),
    );

    expect(vm.kind).toBe("unavailable");
  });
});

describe("map view model: image URL as cache key (AC-25)", () => {
  it("AC-25: changes the URL when the entity state changes", () => {
    const before = buildMapViewModel(input());
    const after = buildMapViewModel(
      input({ reading: reading({ state: "2026-12-21T10:00:05+00:00" }) }),
    );

    expect(after.src).not.toBe(before.src);
  });

  it("AC-25: changes the URL when only last_updated changes", () => {
    const before = buildMapViewModel(input());
    const after = buildMapViewModel(
      input({ reading: reading({ last_updated: "2026-12-21T10:00:09+00:00" }) }),
    );

    expect(after.src).not.toBe(before.src);
  });

  it("AC-25: changes the URL when the access token rotates", () => {
    const before = buildMapViewModel(input());
    const after = buildMapViewModel(
      input({
        reading: reading({ entity_picture: "/api/image_proxy/image.robert_map?token=zzz" }),
      }),
    );

    expect(after.src).not.toBe(before.src);
  });

  it("AC-25: keeps the URL identical without a state change", () => {
    const first = buildMapViewModel(input());
    const second = buildMapViewModel(input({ reading: reading() }));

    expect(second.src).toBe(first.src);
  });

  it("AC-25: keeps the URL while the load progresses from pending to loaded", () => {
    const pending = buildMapViewModel(input({ load: "pending" }));
    const loaded = buildMapViewModel(input({ load: "loaded" }));

    expect(loaded.src).toBe(pending.src);
  });
});
