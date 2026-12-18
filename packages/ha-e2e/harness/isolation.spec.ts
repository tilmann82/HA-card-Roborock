import { expect, test } from "@playwright/test";
import {
  DASHBOARD,
  type FakeProvisionHa,
  fakeProvisionHa,
  RESOURCE,
  TEST_ENTITY,
} from "./provision-fakes";
import { otherCardConfig, resolveConfig, validConfig } from "./support";

// Harness tests for the isolation between cards (ADR 0003, "Isolation zwischen Karten"; AC-17) and
// for "nothing hard-coded" (AC-5) across the whole flow. The instance already holds the resource,
// the dashboard and the test entity of ANOTHER card; a run for the card `fake` must leave all of
// them unchanged. Two pairs of cards are used: completely different names, and names where one is
// the prefix of the other (`fake` and `fake-card`), which breaks naive prefix or substring matching.
// There is no counterpart in the source (it has a single card); the tests are new.

type ProvisionModule = typeof import("../src/provision");
type CleanupModule = typeof import("../src/cleanup");

let provisionModule: ProvisionModule;
let cleanupModule: CleanupModule;
test.beforeAll(async () => {
  provisionModule = await import("../src/provision");
  cleanupModule = await import("../src/cleanup");
});

const BUILD = "export const card = 'current build';";

interface Neighbour {
  resource: { id: string; type: string; url: string };
  dashboard: { id: string; url_path: string; title: string; mode: string; require_admin: boolean };
  dashboardConfig: unknown;
  testEntity: { id: string; state: { state: string; attributes: Record<string, unknown> } };
}

function neighbourOf(name: string): Neighbour {
  const underscored = name.replaceAll("-", "_");
  return {
    resource: { id: "n1", type: "module", url: `/local/cards/${name}-card.js` },
    dashboard: {
      id: `e2e-${name}`,
      url_path: `e2e-${name}`,
      title: `Other ${name}`,
      mode: "storage",
      require_admin: false,
    },
    dashboardConfig: { views: [{ path: "other", title: `Other ${name}`, cards: [] }] },
    testEntity: {
      id: `sensor.e2e_${underscored}`,
      state: { state: "7", attributes: { friendly_name: `Other ${name}` } },
    },
  };
}

function instanceWith(neighbour: Neighbour): FakeProvisionHa {
  return fakeProvisionHa({
    served: BUILD,
    resources: [neighbour.resource],
    dashboards: [neighbour.dashboard],
    dashboardConfigs: { [neighbour.dashboard.url_path]: neighbour.dashboardConfig },
    states: { [neighbour.testEntity.id]: neighbour.testEntity.state },
  });
}

function runFor(ha: FakeProvisionHa, config = resolveConfig()): Promise<void> {
  return provisionModule.provision({
    client: ha.client,
    config,
    deploy: async () => undefined,
    readBuild: async () => BUILD,
  });
}

for (const neighbourName of ["wetter", "fake-card"]) {
  test.describe(`AC-17: another card (${neighbourName}) in the same instance`, () => {
    test("AC-17: its resource is unchanged after provisioning", async () => {
      const neighbour = neighbourOf(neighbourName);
      const ha = instanceWith(neighbour);

      await runFor(ha);

      expect(ha.resources.find((entry) => entry.id === neighbour.resource.id)).toEqual(
        neighbour.resource,
      );
    });

    test("AC-17: its dashboard metadata is unchanged after provisioning", async () => {
      const neighbour = neighbourOf(neighbourName);
      const ha = instanceWith(neighbour);

      await runFor(ha);

      expect(ha.dashboards.find((entry) => entry.id === neighbour.dashboard.id)).toEqual(
        neighbour.dashboard,
      );
    });

    test("AC-17: its dashboard configuration is unchanged after provisioning", async () => {
      const neighbour = neighbourOf(neighbourName);
      const ha = instanceWith(neighbour);

      await runFor(ha);

      expect(ha.dashboardConfigs[neighbour.dashboard.url_path]).toEqual(neighbour.dashboardConfig);
    });

    test("AC-17: its test entity is unchanged after provisioning", async () => {
      const neighbour = neighbourOf(neighbourName);
      const ha = instanceWith(neighbour);

      await runFor(ha);

      expect(ha.states[neighbour.testEntity.id]).toEqual(neighbour.testEntity.state);
    });

    test("AC-17: its test entity survives the cleanup of this card", async () => {
      const neighbour = neighbourOf(neighbourName);
      const ha = instanceWith(neighbour);
      await runFor(ha);

      await cleanupModule.cleanupTestState(ha.client, resolveConfig());

      expect(neighbour.testEntity.id in ha.states).toBe(true);
    });

    test("AC-17: the own resource and dashboard are still created next to it", async () => {
      const ha = instanceWith(neighbourOf(neighbourName));

      await runFor(ha);

      expect(ha.resources.map((entry) => entry.url)).toContain(RESOURCE);
      expect(ha.dashboards.map((entry) => entry.url_path)).toContain(DASHBOARD);
      expect(TEST_ENTITY in ha.states).toBe(true);
    });
  });
}

test.describe("AC-17: both cards one after the other", () => {
  test("AC-17: provisioning the second card leaves the first card as it was", async () => {
    const ha = fakeProvisionHa({ served: BUILD });
    await runFor(ha, resolveConfig());
    const firstCard = structuredClone({
      resources: ha.resources.filter((entry) => entry.url === RESOURCE),
      dashboard: ha.dashboards.filter((entry) => entry.url_path === DASHBOARD),
      config: ha.dashboardConfigs[DASHBOARD],
      entity: ha.states[TEST_ENTITY],
    });
    const second = fakeProvisionHa({
      served: BUILD,
      servedUrl: "/local/cards/wetter-card.js",
      resources: ha.resources,
      dashboards: ha.dashboards,
      dashboardConfigs: ha.dashboardConfigs,
      states: ha.states,
    });

    await runFor(second, resolveConfig(otherCardConfig()));

    expect({
      resources: second.resources.filter((entry) => entry.url === RESOURCE),
      dashboard: second.dashboards.filter((entry) => entry.url_path === DASHBOARD),
      config: second.dashboardConfigs[DASHBOARD],
      entity: second.states[TEST_ENTITY],
    }).toEqual(firstCard);
  });
});

test.describe("AC-5: a run uses only values of its own configuration", () => {
  test("AC-5: no request of a run for the second card contains a value of the first card", async () => {
    const ha = fakeProvisionHa({ served: BUILD, servedUrl: "/local/cards/wetter-card.js" });

    await provisionModule.provision({
      client: ha.client,
      config: resolveConfig(otherCardConfig()),
      deploy: async () => undefined,
      readBuild: async () => BUILD,
    });

    const everything = JSON.stringify({
      calls: ha.calls,
      resources: ha.resources,
      dashboards: ha.dashboards,
      configs: ha.dashboardConfigs,
      states: ha.states,
    });
    for (const foreign of ["fake", "raumtemperatur", "room-temperature", "demo_"]) {
      expect(everything, `contains "${foreign}"`).not.toContain(foreign);
    }
  });

  test("AC-5: the driver entity of the second card gets its own initial value", async () => {
    const ha = fakeProvisionHa({ served: BUILD, servedUrl: "/local/cards/wetter-card.js" });

    await provisionModule.provision({
      client: ha.client,
      config: resolveConfig(otherCardConfig()),
      deploy: async () => undefined,
      readBuild: async () => BUILD,
    });

    expect(ha.states["input_number.wetter_regler"]?.state).toBe("5");
  });

  test("AC-5: a different card name changes every derived value of the run", async () => {
    const config = resolveConfig({ ...validConfig(), name: "living-room" });
    const ha = fakeProvisionHa({ served: BUILD, servedUrl: "/local/cards/living-room-card.js" });

    await provisionModule.provision({
      client: ha.client,
      config,
      deploy: async () => undefined,
      readBuild: async () => BUILD,
    });

    expect(ha.resources.map((entry) => entry.url)).toEqual(["/local/cards/living-room-card.js"]);
    expect(ha.dashboards.map((entry) => entry.url_path)).toEqual(["e2e-living-room"]);
    expect("sensor.e2e_living_room" in ha.states).toBe(true);
  });
});
