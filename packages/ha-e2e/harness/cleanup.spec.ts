import { expect, test } from "@playwright/test";
import { DRIVER, DRIVER_BASELINE, FOREIGN, fakeProvisionHa, TEST_ENTITY } from "./provision-fakes";
import { rejectionMessage, resolveConfig } from "./support";

// Harness tests for src/cleanup.ts (ADR 0003, "Aufräumen"): the self-cleanup of the setup after a
// failed step (AC-16) and the cleanup of the teardown project (AC-19), idempotent so that the
// teardown can run it again.
//
// Contract the tests pin down:
//   cleanupTestState(client: Pick<HaClient, "rest">, config) -> Promise<void>
//     DELETE /api/states/<config.testEntity> (404 counts as already gone) and
//     POST /api/services/<domain of driver>/set_value { entity_id, value: driver.initial }.
//     Never touches the foreign entity, resources or dashboards. Other errors are thrown.
//   setDriverBaseline(client, config) -> Promise<void>   (the second half only)
//   readEntityState(client, entityId) -> Promise<string | undefined>   (undefined on 404)

type CleanupModule = typeof import("../src/cleanup");

let cleanup: CleanupModule;
test.beforeAll(async () => {
  cleanup = await import("../src/cleanup");
});

const config = () => resolveConfig();

test.describe("AC-19: cleanupTestState", () => {
  test("AC-19: deletes the test entity of the configuration", async () => {
    const ha = fakeProvisionHa({ states: { [TEST_ENTITY]: { state: "1", attributes: {} } } });

    await cleanup.cleanupTestState(ha.client, config());

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-19: sets the driver entity back to its initial value", async () => {
    const ha = fakeProvisionHa({ states: { [DRIVER]: { state: "30", attributes: {} } } });

    await cleanup.cleanupTestState(ha.client, config());

    expect(ha.states[DRIVER]?.state).toBe(String(DRIVER_BASELINE));
  });

  test("AC-19: a test entity that does not exist is not an error", async () => {
    const ha = fakeProvisionHa();

    await expect(cleanup.cleanupTestState(ha.client, config())).resolves.toBeUndefined();
  });

  test("AC-21: running it twice leaves the same state", async () => {
    const ha = fakeProvisionHa({ states: { [TEST_ENTITY]: { state: "1", attributes: {} } } });
    await cleanup.cleanupTestState(ha.client, config());
    const once = structuredClone(ha.states);

    await cleanup.cleanupTestState(ha.client, config());

    expect(ha.states).toEqual(once);
  });

  test("AC-19: touches neither the foreign entity nor resources nor dashboards", async () => {
    const ha = fakeProvisionHa({ states: { [FOREIGN]: { state: "on", attributes: {} } } });

    await cleanup.cleanupTestState(ha.client, config());

    expect(ha.calls.filter((call) => call.includes(FOREIGN) || call.startsWith("ws "))).toEqual([]);
    expect(ha.states[FOREIGN]?.state).toBe("on");
  });

  test("AC-17: uses only the test entity of the own configuration", async () => {
    const ha = fakeProvisionHa({
      states: { "sensor.e2e_wetter": { state: "1", attributes: {} } },
    });

    await cleanup.cleanupTestState(ha.client, config());

    expect("sensor.e2e_wetter" in ha.states).toBe(true);
  });

  test("AC-19: an error other than 404 is thrown", async () => {
    const ha = fakeProvisionHa({ failOn: [`rest DELETE /api/states/${TEST_ENTITY}`] });

    const message = await rejectionMessage(cleanup.cleanupTestState(ha.client, config()));

    expect(message).not.toBe("");
  });

  test("AC-19: a DELETE answered with status 500 is thrown", async () => {
    const ha = fakeProvisionHa({ statusOn: { [`rest DELETE /api/states/${TEST_ENTITY}`]: 500 } });

    const message = await rejectionMessage(cleanup.cleanupTestState(ha.client, config()));

    expect(message).toContain("500");
  });

  test("AC-19: a set_value answered with a status other than 200 is thrown", async () => {
    const ha = fakeProvisionHa({
      statusOn: { "rest POST /api/services/input_number/set_value": 500 },
    });

    const message = await rejectionMessage(cleanup.setDriverBaseline(ha.client, config()));

    expect(message).toContain("500");
  });
});

test.describe("AC-19: readEntityState", () => {
  test("AC-19: returns the state string of an existing entity", async () => {
    const ha = fakeProvisionHa({ states: { [DRIVER]: { state: "12", attributes: {} } } });

    expect(await cleanup.readEntityState(ha.client, DRIVER)).toBe("12");
  });

  test("AC-19: returns undefined for an entity that does not exist", async () => {
    const ha = fakeProvisionHa();

    expect(await cleanup.readEntityState(ha.client, DRIVER)).toBeUndefined();
  });

  test("AC-19: a status other than 200 or 404 is thrown with the entity", async () => {
    const ha = fakeProvisionHa({ statusOn: { [`rest GET /api/states/${DRIVER}`]: 500 } });

    const message = await rejectionMessage(cleanup.readEntityState(ha.client, DRIVER));

    expect(message).toContain(DRIVER);
    expect(message).toContain("500");
  });
});
