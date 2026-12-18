import { expect, test } from "@playwright/test";
import { closedPortUrl, type RecordedRequest, withFakeHa } from "./ha-server-fakes";
import { cleanupScratch, createFixtureRepo, FAKE_TOKEN, FAKE_URL, runPlaywright } from "./support";

// Harness tests for the project `ha-teardown` (ADR 0003, "Aufräumen"): the teardown test cleans up
// and verifies. The project is started as a child process with `--no-deps` and a fixture card
// folder (HA_E2E_CARD_DIR); a local fake server or a closed port stands in for Home Assistant.
// The ids come from the fixture configuration (`validConfig()`), nothing is hard-coded in the layer.
//
// Contract the tests pin down (setup/ha.teardown.ts): reads the configuration of HA_E2E_CARD_DIR,
// then calls runTeardown with process.env and the real client.

test.afterAll(cleanupScratch);

const TEST_ENTITY_PATH = "/api/states/sensor.e2e_fake";
const DRIVER_PATH = "/api/states/input_number.fake_driver";

function runTeardownProject(env: Record<string, string>, cardDir: string) {
  return runPlaywright(["--project=ha-teardown", "--no-deps"], {
    ...env,
    HA_E2E_CARD_DIR: cardDir,
  });
}

/** Answers like an instance after the cleanup; `entityLeft` keeps the test entity alive. */
function respondLikeHa(options: { entityLeft?: boolean; driverState?: string } = {}) {
  return (request: RecordedRequest) => {
    if (request.method === "GET" && request.path === TEST_ENTITY_PATH) {
      return options.entityLeft ? { status: 200, json: { state: "1" } } : { status: 404 };
    }
    if (request.method === "GET" && request.path === DRIVER_PATH) {
      return { status: 200, json: { state: options.driverState ?? "10.0", attributes: {} } };
    }
    if (request.method === "DELETE" && request.path === TEST_ENTITY_PATH) return { status: 404 };
    return { status: 200, json: [] };
  };
}

const RUNNER_ENV = { HA_E2E_RUNNER: "1", HA_E2E_TOKEN: FAKE_TOKEN };

test.describe("AC-19: the teardown test checks the runner marker first", () => {
  test("AC-19: without HA_E2E_RUNNER the teardown test fails and points to test:ha", async () => {
    const { cardDir } = createFixtureRepo();

    const { status, output } = await runTeardownProject(
      { HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN },
      cardDir,
    );

    expect(output).toContain("test:ha");
    expect(status).not.toBe(0);
  });

  test("AC-19: without HA_E2E_RUNNER the teardown test does not contact the instance", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(respondLikeHa(), async (fake) => {
      const { output } = await runTeardownProject(
        { HA_E2E_URL: fake.url, HA_E2E_TOKEN: FAKE_TOKEN },
        cardDir,
      );

      expect(output).toContain("test:ha");
      expect(fake.requests).toHaveLength(0);
    });
  });
});

test.describe("AC-19: the teardown test cleans up and verifies", () => {
  test("AC-19: a cleaned instance gives exit code 0", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(respondLikeHa(), async (fake) => {
      const { status, output } = await runTeardownProject(
        { ...RUNNER_ENV, HA_E2E_URL: fake.url },
        cardDir,
      );

      expect(output).toContain("1 passed");
      expect(status).toBe(0);
    });
  });

  test("AC-19: the teardown deletes the test entity of the configuration", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(respondLikeHa(), async (fake) => {
      await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url }, cardDir);

      expect(fake.requests.some((r) => r.method === "DELETE" && r.path === TEST_ENTITY_PATH)).toBe(
        true,
      );
    });
  });

  test("AC-18: the teardown sets the driver entity to its initial value", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(respondLikeHa(), async (fake) => {
      await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url }, cardDir);

      const call = fake.requests.find(
        (r) => r.method === "POST" && r.path === "/api/services/input_number/set_value",
      );
      expect(JSON.parse(call?.body ?? "null")).toEqual({
        entity_id: "input_number.fake_driver",
        value: 10,
      });
    });
  });

  test("AC-19: a surviving test entity makes the run fail and names the entity", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(respondLikeHa({ entityLeft: true }), async (fake) => {
      const { status, output } = await runTeardownProject(
        { ...RUNNER_ENV, HA_E2E_URL: fake.url },
        cardDir,
      );

      expect(output).toContain("sensor.e2e_fake");
      expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
      expect(status).not.toBe(0);
    });
  });

  test("AC-18: a driver entity that does not have its initial value makes the run fail", async () => {
    const { cardDir } = createFixtureRepo();
    await withFakeHa(respondLikeHa({ driverState: "30.0" }), async (fake) => {
      const { status, output } = await runTeardownProject(
        { ...RUNNER_ENV, HA_E2E_URL: fake.url },
        cardDir,
      );

      expect(output).toContain("input_number.fake_driver");
      expect(status).not.toBe(0);
    });
  });

  test("AC-19: an unreachable instance makes the run fail without printing the token", async () => {
    const { cardDir } = createFixtureRepo();
    const url = await closedPortUrl();

    const { status, output } = await runTeardownProject(
      { ...RUNNER_ENV, HA_E2E_URL: url },
      cardDir,
    );

    expect(output).toContain("[ha-teardown] ›");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(status).not.toBe(0);
  });
});
