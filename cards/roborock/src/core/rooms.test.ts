import { describe, expect, it } from "vitest";
import { keyedResponse, SPIKE_MAPS } from "../rooms-fixtures";
import { buildRoomList, mapDisplayName, parseMaps, roomsForSelectedMap } from "./rooms";

const SPIKE_NAMES = [
  "Esszimmer",
  "Schlafzimmer",
  "Wohnzimmer",
  "Flur",
  "Badezimmer",
  "Gästezimmer",
  "Küche",
];

describe("parseMaps: get_maps answer (AC-33, U-4, F-1)", () => {
  it("AC-33: reads the entity-keyed answer of the real robot", () => {
    const maps = parseMaps(keyedResponse(SPIKE_MAPS).response, "vacuum.robert");
    expect(maps?.[0]?.rooms.map((r) => r.name)).toEqual(SPIKE_NAMES);
  });

  it("AC-33: turns string segment ids into numbers, ordered by id", () => {
    const maps = parseMaps(
      { maps: [{ flag: 0, name: "", rooms: { "22": "Küche", "16": "Esszimmer" } }] },
      "vacuum.robert",
    );
    expect(maps?.[0]?.rooms).toEqual([
      { id: 16, name: "Esszimmer" },
      { id: 22, name: "Küche" },
    ]);
  });

  it("AC-33: also accepts the direct answer without entity key", () => {
    const maps = parseMaps({ maps: SPIKE_MAPS }, "vacuum.robert");
    expect(maps?.[0]?.rooms).toHaveLength(7);
  });

  it("AC-33: keeps flag and name of each map", () => {
    const maps = parseMaps(
      {
        "vacuum.robert": {
          maps: [
            { flag: 0, name: "", rooms: {} },
            { flag: 1, name: "Keller", rooms: {} },
          ],
        },
      },
      "vacuum.robert",
    );
    expect(maps?.map((m) => [m.flag, m.name])).toEqual([
      [0, ""],
      [1, "Keller"],
    ]);
  });

  it("AC-34: drops rooms without a usable name", () => {
    const maps = parseMaps(
      { maps: [{ flag: 0, name: "", rooms: { "16": "Flur", "17": "", "18": null, "19": 5 } }] },
      "vacuum.robert",
    );
    expect(maps?.[0]?.rooms).toEqual([{ id: 16, name: "Flur" }]);
  });

  it("AC-34: drops rooms whose id is not a whole number", () => {
    const maps = parseMaps(
      { maps: [{ flag: 0, name: "", rooms: { abc: "Flur", "17": "Küche" } }] },
      "vacuum.robert",
    );
    expect(maps?.[0]?.rooms).toEqual([{ id: 17, name: "Küche" }]);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "oops"],
    ["an object without maps", { foo: 1 }],
    ["maps that is not a list", { maps: {} }],
  ])("AC-34: returns null for %s", (_label, response) => {
    expect(parseMaps(response, "vacuum.robert")).toBeNull();
  });

  it("AC-34: an empty maps list is a valid answer without maps", () => {
    expect(parseMaps({ maps: [] }, "vacuum.robert")).toEqual([]);
  });
});

/*
 * Strict parsing (review of increment 9). Contract: a room key counts only if it consists of plain
 * decimal digits (/^\d+$/); keys with leading zeros are rejected too (stricter than normalizing), so
 * "016" and "16" can never yield the same segment id. A map whose `flag` is not a whole number
 * (NaN, Infinity, 1.5, "x") is dropped from the list, like a map with a non-numeric flag today;
 * the answer itself stays valid (no null).
 */
describe("parseMaps: strict room keys and flags (AC-34)", () => {
  const roomsOf = (key: string) =>
    parseMaps(
      { maps: [{ flag: 0, name: "", rooms: { [key]: "Falsch", "17": "Küche" } }] },
      "vacuum.robert",
    )?.[0]?.rooms;

  it.each(["0x10", "1e1", " -3", "-3", "+5", "016", "1.5", " 7", "7 ", "٣"])(
    "AC-34: drops the room key %j",
    (key) => {
      expect(roomsOf(key)).toEqual([{ id: 17, name: "Küche" }]);
    },
  );

  it("AC-34: keeps plain digit keys, including 0", () => {
    const maps = parseMaps(
      { maps: [{ flag: 0, name: "", rooms: { "0": "Null", "16": "Flur" } }] },
      "vacuum.robert",
    );
    expect(maps?.[0]?.rooms).toEqual([
      { id: 0, name: "Null" },
      { id: 16, name: "Flur" },
    ]);
  });

  it("AC-34: '016' and '16' never produce a duplicate segment id", () => {
    const maps = parseMaps(
      { maps: [{ flag: 0, name: "", rooms: { "016": "Alt", "16": "Flur" } }] },
      "vacuum.robert",
    );
    expect(maps?.[0]?.rooms).toEqual([{ id: 16, name: "Flur" }]);
  });

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a fraction", 1.5],
    ["a string", "x"],
  ])("AC-34: drops a map whose flag is %s", (_label, flag) => {
    const maps = parseMaps(
      {
        maps: [
          { flag, name: "", rooms: { "16": "Flur" } },
          { flag: 1, name: "", rooms: { "17": "Küche" } },
        ],
      },
      "vacuum.robert",
    );
    expect(maps?.map((m) => m.flag)).toEqual([1]);
  });
});

describe("mapDisplayName (F-1)", () => {
  it("F-1: an empty name becomes 'Map <flag>'", () => {
    expect(mapDisplayName({ flag: 0, name: "", rooms: [] })).toBe("Map 0");
  });

  it("F-1: a given name is used as is", () => {
    expect(mapDisplayName({ flag: 1, name: "Keller", rooms: [] })).toBe("Keller");
  });
});

describe("roomsForSelectedMap (F-1, AC-40)", () => {
  const rooms = (n: string) => [{ id: 1, name: n }];
  const maps = [
    { flag: 0, name: "", rooms: rooms("Erdgeschoss-Raum") },
    { flag: 1, name: "", rooms: rooms("Keller-Raum") },
  ];

  it("F-1: matches the select option 'Map <flag>' for unnamed maps", () => {
    expect(roomsForSelectedMap(maps, "Map 1")).toEqual(rooms("Keller-Raum"));
  });

  it("F-1: matches a named map by its name", () => {
    const named = [{ flag: 0, name: "Keller", rooms: rooms("Heizraum") }, maps[1] ?? maps[0]];
    expect(roomsForSelectedMap(named as typeof maps, "Keller")).toEqual(rooms("Heizraum"));
  });

  it("F-1: takes the only map even if the select state does not match", () => {
    expect(roomsForSelectedMap([maps[0] ?? []] as typeof maps, "Obergeschoss")).toEqual(
      rooms("Erdgeschoss-Raum"),
    );
  });

  it("F-1: takes the only map when the select state is unknown", () => {
    expect(roomsForSelectedMap([maps[0] ?? []] as typeof maps, null)).toEqual(
      rooms("Erdgeschoss-Raum"),
    );
  });

  it("AC-34: yields no rooms without a match among several maps", () => {
    expect(roomsForSelectedMap(maps, "Map 7")).toEqual([]);
  });

  it("AC-34: yields no rooms for several maps and an unknown select state", () => {
    expect(roomsForSelectedMap(maps, null)).toEqual([]);
  });
});

describe("buildRoomList: visibility and state (AC-33, AC-34, AC-35)", () => {
  const loaded = {
    status: "loaded",
    maps: [{ flag: 0, name: "", rooms: [{ id: 16, name: "Esszimmer" }] }],
  } as const;

  it("AC-35: is hidden without SEND_COMMAND, whatever was loaded", () => {
    expect(
      buildRoomList({ send_command: false, load: loaded, selected_map: "Map 0" }).visible,
    ).toBe(false);
  });

  it("AC-33: lists the rooms of the selected map", () => {
    const model = buildRoomList({ send_command: true, load: loaded, selected_map: "Map 0" });
    expect([model.visible, model.state, model.rooms]).toEqual([
      true,
      "rooms",
      [{ id: 16, name: "Esszimmer" }],
    ]);
  });

  it("AC-34: shows the empty state when the map has no named rooms", () => {
    const empty = { status: "loaded", maps: [{ flag: 0, name: "", rooms: [] }] } as const;
    expect(buildRoomList({ send_command: true, load: empty, selected_map: "Map 0" }).state).toBe(
      "empty",
    );
  });

  it("AC-34: shows the empty state when no map matches", () => {
    const two = {
      status: "loaded",
      maps: [
        { flag: 0, name: "", rooms: [{ id: 1, name: "A" }] },
        { flag: 1, name: "", rooms: [{ id: 2, name: "B" }] },
      ],
    } as const;
    expect(buildRoomList({ send_command: true, load: two, selected_map: "Map 5" }).state).toBe(
      "empty",
    );
  });

  it("AC-34: shows the error state when loading failed", () => {
    expect(
      buildRoomList({ send_command: true, load: { status: "error" }, selected_map: "Map 0" }).state,
    ).toBe("error");
  });

  it("AC-33: shows a loading state while the rooms are fetched", () => {
    expect(
      buildRoomList({ send_command: true, load: { status: "loading" }, selected_map: "Map 0" })
        .state,
    ).toBe("loading");
  });
});
