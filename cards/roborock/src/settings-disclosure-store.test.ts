import { afterEach, describe, expect, it, vi } from "vitest";
import { readSettingsOpen, writeSettingsOpen } from "./settings-disclosure-store";

function stubStorage(data: Record<string, string>) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("settings disclosure store", () => {
  it("reads 1 as open", () => {
    stubStorage({ "roborock-card:settings-open:vacuum.a": "1" });
    expect(readSettingsOpen("vacuum.a")).toBe(true);
  });

  it("reads nothing, 0 and unknown values as closed", () => {
    stubStorage({
      "roborock-card:settings-open:vacuum.b": "0",
      "roborock-card:settings-open:vacuum.c": "x",
    });
    expect(["vacuum.a", "vacuum.b", "vacuum.c"].map(readSettingsOpen)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("writes 1 and 0 under the key of the entity", () => {
    const data: Record<string, string> = {};
    stubStorage(data);
    writeSettingsOpen("vacuum.a", true);
    writeSettingsOpen("vacuum.b", false);
    expect(data).toEqual({
      "roborock-card:settings-open:vacuum.a": "1",
      "roborock-card:settings-open:vacuum.b": "0",
    });
  });

  it("is closed and silent when the storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(readSettingsOpen("vacuum.a")).toBe(false);
    expect(() => writeSettingsOpen("vacuum.a", true)).not.toThrow();
  });
});
