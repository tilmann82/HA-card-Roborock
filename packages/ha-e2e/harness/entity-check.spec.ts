import { expect, test } from "@playwright/test";
import { DRIVER, FOREIGN, fakeProvisionHa, MAIN, TEST_ENTITY } from "./provision-fakes";
import { rejectionMessage, resolveConfig, validConfig } from "./support";

// Harness tests for src/entity-check.ts (ADR 0003, "Entitätsprüfung nach dem Preflight"; AC-7).
// This check has no counterpart in the source; the tests are new.
//
// Contract the tests pin down:
//   checkEntities({ client: Pick<HaClient, "rest">, config }) -> Promise<void>
//     Reads (GET /api/states/<id> only) `entities.main`, `entities.driver.id` and
//     `entities.foreign`. An entity that answers 404 and is not `config.testEntity` (the virtual
//     entity that the setup creates later) rejects with a message that names every missing entity
//     ID and points to `configuration.yaml`. Entities that only occur in `dashboard.cards` are not
//     checked (a card may deliberately point at a missing entity). Another status than 200/404
//     rejects with a message naming the entity and the status. Never changes anything.

type EntityCheckModule = typeof import("../src/entity-check");

let entityCheck: EntityCheckModule;
test.beforeAll(async () => {
  entityCheck = await import("../src/entity-check");
});

const present = { state: "1", attributes: {} };

function allPresent() {
  return fakeProvisionHa({
    states: { [MAIN]: present, [DRIVER]: present, [FOREIGN]: { state: "on", attributes: {} } },
  });
}

test.describe("AC-7: entities of the configuration must exist in the instance", () => {
  test("AC-7: an instance with all configured entities passes", async () => {
    const ha = allPresent();

    await expect(
      entityCheck.checkEntities({ client: ha.client, config: resolveConfig() }),
    ).resolves.toBeUndefined();
  });

  test("AC-7: a missing foreign entity rejects with its id", async () => {
    const ha = allPresent();
    delete ha.states[FOREIGN];

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: ha.client, config: resolveConfig() }),
    );

    expect(message).toContain(FOREIGN);
  });

  test("AC-7: a missing driver entity rejects with its id", async () => {
    const ha = allPresent();
    delete ha.states[DRIVER];

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: ha.client, config: resolveConfig() }),
    );

    expect(message).toContain(DRIVER);
  });

  test("AC-7: a missing main entity rejects with its id", async () => {
    const ha = allPresent();
    delete ha.states[MAIN];

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: ha.client, config: resolveConfig() }),
    );

    expect(message).toContain(MAIN);
  });

  test("AC-7: the message points to configuration.yaml", async () => {
    const ha = allPresent();
    delete ha.states[FOREIGN];

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: ha.client, config: resolveConfig() }),
    );

    expect(message).toContain("configuration.yaml");
  });

  test("AC-7: several missing entities are all named", async () => {
    const ha = fakeProvisionHa();

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: ha.client, config: resolveConfig() }),
    );

    for (const id of [MAIN, DRIVER, FOREIGN]) expect(message).toContain(id);
  });

  test("AC-7: the main entity may be the virtual test entity that does not exist yet", async () => {
    const config = resolveConfig({
      ...validConfig(),
      entities: {
        main: TEST_ENTITY,
        driver: { id: DRIVER, initial: 10, changed: 30, expectedDisplay: "30" },
        foreign: FOREIGN,
      },
      // The card of the dashboard uses the virtual entity too (dashboard entities are checked).
      dashboard: { cards: [{ type: "custom:fake-card", entity: TEST_ENTITY }] },
    });
    const ha = fakeProvisionHa({
      states: { [DRIVER]: present, [FOREIGN]: { state: "on", attributes: {} } },
    });

    await expect(entityCheck.checkEntities({ client: ha.client, config })).resolves.toBeUndefined();
  });

  test("AC-7: an entity that only occurs in a dashboard card is checked too", async () => {
    const config = resolveConfig({
      ...validConfig(),
      dashboard: { cards: [{ type: "custom:fake-card", entity: "sensor.gibt_es_nicht" }] },
    });
    const ha = allPresent();

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: ha.client, config }),
    );

    expect(message).toContain("sensor.gibt_es_nicht");
    expect(message).toContain("configuration.yaml");
    expect(ha.calls).toContain("rest GET /api/states/sensor.gibt_es_nicht");
  });

  test("AC-7: another status than 200 or 404 rejects with entity and status", async () => {
    const ha = allPresent();
    const failing = fakeProvisionHa({
      states: ha.states,
      statusOn: { [`rest GET /api/states/${FOREIGN}`]: 500 },
    });

    const message = await rejectionMessage(
      entityCheck.checkEntities({ client: failing.client, config: resolveConfig() }),
    );

    expect(message).toContain(FOREIGN);
    expect(message).toContain("500");
  });

  test("AC-7: the check only reads", async () => {
    const ha = allPresent();

    await entityCheck.checkEntities({ client: ha.client, config: resolveConfig() });

    expect(ha.calls.length).toBeGreaterThan(0);
    expect(ha.calls.filter((call) => !call.startsWith("rest GET /api/states/"))).toEqual([]);
  });

  test("AC-5: it checks the entities of the own configuration, not those of another card", async () => {
    const ha = allPresent();

    await entityCheck.checkEntities({ client: ha.client, config: resolveConfig() });

    expect(ha.calls.filter((call) => call.includes("wetter"))).toEqual([]);
  });
});
