import { expect, test } from "@playwright/test";
import { DRIVER, FOREIGN, fakeProvisionHa, MAIN, TEST_ENTITY } from "./provision-fakes";
import { rejectionMessage, resolveConfig, validConfig } from "./support";

// Harness tests for upper case letters in entity ids of the dashboard cards (ADR 0003, note of
// increment 4 on entity-check.ts; AC-7).
//
// Decision (documented here): HA only creates entity ids in lower case, so an id like
// "sensor.Demo_Temp" can never exist in an instance. In a dashboard card it is almost certainly a
// typo, and a card with a missing entity shows an error card in HA. AC-7 (decision of the human)
// already reports ids from `dashboard.cards` that are missing in the instance; an id with upper
// case letters is such an id. Silently skipping it would hide exactly the mistake the check is
// for. So the id is recognized, requested unchanged (HA answers 404) and reported as missing with
// its place. Strings without the form "domain.object" (titles, texts) stay unchecked, as before.
// The ids of `entities.*` need no test here: config.mjs already rejects upper case there.
//
// Contract: checkEntities({ client, config }) rejects naming "sensor.Demo_Temp" and its place
// "dashboard.cards[0].entity" when a card uses that id; GET /api/states/sensor.Demo_Temp is made.

type EntityCheckModule = typeof import("../src/entity-check");

let entityCheck: EntityCheckModule;
test.beforeAll(async () => {
  entityCheck = await import("../src/entity-check");
});

const present = { state: "1", attributes: {} };
const UPPER = "sensor.Demo_Temp";

function instance() {
  return fakeProvisionHa({
    states: {
      [MAIN]: present,
      [DRIVER]: present,
      [FOREIGN]: { state: "on", attributes: {} },
      [TEST_ENTITY]: present,
    },
  });
}

async function check(cards: unknown[]) {
  const ha = instance();
  const config = resolveConfig({ ...validConfig(), dashboard: { cards } });
  const message = await rejectionMessage(entityCheck.checkEntities({ client: ha.client, config }));
  return { ha, message };
}

test.describe("AC-7: entity ids with upper case letters in dashboard cards", () => {
  test("AC-7: an id with upper case letters is reported as missing", async () => {
    const { message } = await check([{ type: "custom:fake-card", entity: UPPER }]);

    expect(message).toContain(UPPER);
  });

  test("AC-7: the report names the place of the id in the dashboard", async () => {
    const { message } = await check([{ type: "custom:fake-card", entity: UPPER }]);

    expect(message).toContain("dashboard.cards[0].entity");
  });

  test("AC-7: the id is requested exactly as written", async () => {
    const { ha } = await check([{ type: "custom:fake-card", entity: UPPER }]);

    expect(ha.calls).toContain(`rest GET /api/states/${UPPER}`);
  });

  test("AC-7: an upper case id inside an entities list is reported with its index", async () => {
    const { message } = await check([{ type: "entities", entities: [MAIN, UPPER] }]);

    expect(message).toContain("dashboard.cards[0].entities[1]");
  });

  test("AC-7: a title with spaces and capitals is not treated as an entity id", async () => {
    const { ha, message } = await check([
      { type: "custom:fake-card", entity: MAIN, entities: ["Living Room"] },
    ]);

    expect(message).toBe("");
    expect(ha.calls.filter((call) => call.includes("Living"))).toEqual([]);
  });

  test("AC-7: an all lower case id that exists is still not reported", async () => {
    const { message } = await check([{ type: "custom:fake-card", entity: MAIN }]);

    expect(message).toBe("");
  });
});
