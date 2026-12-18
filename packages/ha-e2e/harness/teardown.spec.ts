import { expect, test } from "@playwright/test";
import type { HaClient } from "../src/ha-client";
import {
  DRIVER,
  DRIVER_BASELINE,
  type FakeProvisionHa,
  fakeProvisionHa,
  TEST_ENTITY,
} from "./provision-fakes";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage, resolveConfig } from "./support";

// Harness tests for src/teardown.ts, the glue of the project `ha-teardown` (ADR 0003, "Aufräumen"):
// AC-19 (the virtual test entity is gone), AC-18 (the driver entity is back), AC-21 (idempotent).
//
// Contract the tests pin down:
//   runTeardown({ env, config, createClient }) -> Promise<void>
//     1. readHaEnv(env): without HA_E2E_RUNNER it rejects (message names `test:ha`) and
//        createClient is not called.
//     2. createClient({ url, token }) once, then cleanupTestState (delete the test entity, driver
//        entity back to its initial value); errors are thrown unchanged.
//     3. Verification with GET /api/states: the test entity must answer 404 and the driver entity
//        must have its initial value (10.0 counts); otherwise it rejects with a message naming the
//        entity. Never the token in a message.
//     Reads nothing from the setup and is idempotent.

type TeardownModule = typeof import("../src/teardown");

let teardown: TeardownModule;
test.beforeAll(async () => {
  teardown = await import("../src/teardown");
});

const ENV = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };

function instance(): FakeProvisionHa {
  return fakeProvisionHa({
    states: {
      [DRIVER]: { state: "30", attributes: {} },
      [TEST_ENTITY]: { state: "1", attributes: { friendly_name: "E2E fake" } },
    },
  });
}

function run(client: Pick<HaClient, "rest">, env: NodeJS.ProcessEnv = ENV) {
  const created: Array<{ url: string; token: string }> = [];
  const promise = teardown.runTeardown({
    env,
    config: resolveConfig(),
    createClient: (options) => {
      created.push(options);
      return client as HaClient;
    },
  });
  return { promise, created };
}

test.describe("AC-19: the teardown removes the test entity", () => {
  test("AC-19: the test entity does not exist afterwards", async () => {
    const ha = instance();

    await run(ha.client).promise;

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-18: the driver entity has its initial value afterwards", async () => {
    const ha = instance();

    await run(ha.client).promise;

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-19: the client is created with url and token from the environment", async () => {
    const ha = instance();
    const { promise, created } = run(ha.client);
    await promise;

    expect(created).toEqual([{ url: FAKE_URL, token: FAKE_TOKEN }]);
  });

  test("AC-19: without an entity to remove (aborted before the setup created it) it passes", async () => {
    const ha = fakeProvisionHa({ states: { [DRIVER]: { state: "10", attributes: {} } } });

    await expect(run(ha.client).promise).resolves.toBeUndefined();
  });

  test("AC-21: running it twice passes both times", async () => {
    const ha = instance();
    await run(ha.client).promise;

    await expect(run(ha.client).promise).resolves.toBeUndefined();
  });

  test("AC-17: the test entity of another card is not touched", async () => {
    const ha = instance();
    ha.states["sensor.e2e_wetter"] = { state: "1", attributes: {} };

    await run(ha.client).promise;

    expect("sensor.e2e_wetter" in ha.states).toBe(true);
  });
});

test.describe("AC-19: the teardown fails when the cleanup did not work", () => {
  test("AC-19: a test entity that survives the deletion fails the teardown and names it", async () => {
    const ha = instance();
    const survivor: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) =>
        method === "DELETE"
          ? { status: 200, body: null, text: "" }
          : ha.client.rest(method, path, body),
    };

    const message = await rejectionMessage(run(survivor).promise);

    expect(message).toContain(TEST_ENTITY);
  });

  test("AC-18: a driver entity that keeps its value fails the teardown and names it", async () => {
    const ha = instance();
    const stubborn: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) =>
        path === "/api/services/input_number/set_value"
          ? { status: 200, body: [], text: "[]" }
          : ha.client.rest(method, path, body),
    };

    const message = await rejectionMessage(run(stubborn).promise);

    expect(message).toContain(DRIVER);
  });

  test("AC-19: an error of the cleanup is thrown", async () => {
    const ha = fakeProvisionHa({ failOn: [`rest DELETE /api/states/${TEST_ENTITY}`] });

    const message = await rejectionMessage(run(ha.client).promise);

    expect(message).toContain("simulated failure");
  });

  test("AC-22: a failing teardown never prints the token", async () => {
    const ha = instance();
    const survivor: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) =>
        method === "DELETE"
          ? { status: 200, body: null, text: "" }
          : ha.client.rest(method, path, body),
    };

    const message = await rejectionMessage(run(survivor).promise);

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});

test.describe("AC-19: the teardown only runs through the runner", () => {
  test("AC-9: without HA_E2E_RUNNER it rejects and points to test:ha", async () => {
    const ha = instance();
    const { HA_E2E_RUNNER: _runner, ...withoutMarker } = ENV;

    const message = await rejectionMessage(run(ha.client, withoutMarker).promise);

    expect(message).toContain("test:ha");
  });

  test("AC-9: without HA_E2E_RUNNER no client is created and nothing is requested", async () => {
    const ha = instance();
    const { HA_E2E_RUNNER: _runner, ...withoutMarker } = ENV;
    const { promise, created } = run(ha.client, withoutMarker);
    await rejectionMessage(promise);

    expect(created).toEqual([]);
    expect(ha.calls).toEqual([]);
  });
});
