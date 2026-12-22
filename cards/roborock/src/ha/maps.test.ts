import { describe, expect, it } from "vitest";
import { describeCall } from "../controls-fixtures";
import { getMapsCalls, hassForRooms, keyedResponse, SPIKE_MAPS } from "../rooms-fixtures";
import { loadMaps } from "./maps";

describe("loadMaps: roborock.get_maps with response (AC-33, AC-34)", () => {
  it("AC-33: calls roborock.get_maps for the vacuum entity and asks for the response", async () => {
    const hass = hassForRooms();
    await loadMaps(hass, "vacuum.robert");
    const call = hass.callService.mock.calls[0] ?? [];
    // callService(domain, service, data, target, notifyOnError, returnResponse)
    expect([
      describeCall(call).domain,
      describeCall(call).service,
      JSON.stringify(call[3]),
      call[5],
    ]).toEqual(["roborock", "get_maps", '{"entity_id":"vacuum.robert"}', true]);
  });

  it("AC-33: calls the service exactly once", async () => {
    const hass = hassForRooms();
    await loadMaps(hass, "vacuum.robert");
    expect(getMapsCalls(hass)).toHaveLength(1);
  });

  it("AC-33: returns the parsed maps of the spike answer", async () => {
    const maps = await loadMaps(hassForRooms(), "vacuum.robert");
    expect(maps[0]?.rooms.map((r) => r.id)).toEqual([16, 17, 18, 19, 20, 21, 22]);
  });

  it("AC-33: reads an answer without entity key", async () => {
    const hass = hassForRooms({
      getMaps: () => Promise.resolve({ context: {}, response: { maps: SPIKE_MAPS } }),
    });
    expect((await loadMaps(hass, "vacuum.robert"))[0]?.rooms).toHaveLength(7);
  });

  it("AC-34: rejects when the service call fails", async () => {
    const hass = hassForRooms({ getMaps: () => Promise.reject(new Error("offline")) });
    await expect(loadMaps(hass, "vacuum.robert")).rejects.toThrow("offline");
  });

  it("AC-34: rejects when the answer has no recognizable maps", async () => {
    const hass = hassForRooms({ getMaps: () => Promise.resolve({ context: {} }) });
    await expect(loadMaps(hass, "vacuum.robert")).rejects.toThrow();
  });

  it("AC-34: rejects when hass.callService is not available", async () => {
    const hass = { ...hassForRooms(), callService: undefined };
    await expect(loadMaps(hass, "vacuum.robert")).rejects.toThrow();
  });

  it("AC-34: resolves with an empty list when the robot has no maps", async () => {
    const hass = hassForRooms({ getMaps: () => Promise.resolve(keyedResponse([])) });
    expect(await loadMaps(hass, "vacuum.robert")).toEqual([]);
  });
});
