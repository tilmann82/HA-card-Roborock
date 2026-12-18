import { expect, test } from "@playwright/test";
import { DRIVER, FOREIGN, fakeProvisionHa, MAIN, TEST_ENTITY } from "./provision-fakes";
import { rejectionMessage, resolveConfig, validConfig } from "./support";

// Review round 1 (increment 3), AC-7: entity ids that occur in `dashboard.cards` are checked too
// (decision of the user). The ids are extracted from the free Lovelace configuration.
//
// Contract the tests pin down (src/entity-check.ts):
//   Extracted from `config.dashboard.cards`, at any nesting depth (objects and arrays are walked):
//     - `entity` (string)
//     - `entity_id` (string, or array of strings)
//     - `entities` (array whose items are strings or objects with `entity`)
//   Only strings shaped like an entity id (`domain.object_id`) count; other strings ("Bad",
//   "all") are ignored. The virtual test entity (`config.testEntity`) is skipped. Every distinct id
//   is requested once, also when it occurs several times or also in `entities.*`.
//   A missing id is reported with every place where it occurs, written as a path in the
//   configuration: `dashboard.cards[1].entity`, `dashboard.cards[0].cards[1].entity`,
//   `dashboard.cards[0].entities[1]` (string item), `dashboard.cards[0].entities[1].entity`
//   (object item), `dashboard.cards[0].entity_id` / `...entity_id[0]` (array item). The message
//   still points to `configuration.yaml`.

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

function withCards(cards: unknown[]) {
  return resolveConfig({ ...validConfig(), dashboard: { cards } });
}

async function check(cards: unknown[], extra: Record<string, typeof present> = {}) {
  const ha = fakeProvisionHa({ states: { ...allPresent().states, ...extra } });
  const message = await rejectionMessage(
    entityCheck.checkEntities({ client: ha.client, config: withCards(cards) }),
  );
  return { ha, message };
}

const gets = (calls: string[]) => calls.filter((call) => call.startsWith("rest GET /api/states/"));

test.describe("AC-7: extraction of entity ids from the dashboard cards", () => {
  test("AC-7: an entity field is reported with its place in the dashboard", async () => {
    const { message } = await check([
      { type: "custom:fake-card", entity: MAIN },
      { type: "custom:fake-card", entity: "sensor.missing_one" },
    ]);

    expect(message).toContain("sensor.missing_one");
    expect(message).toContain("dashboard.cards[1].entity");
  });

  test("AC-7: a nested card is found and its path names every level", async () => {
    const { message } = await check([
      {
        type: "vertical-stack",
        cards: [
          { type: "custom:fake-card", entity: MAIN },
          { type: "custom:fake-card", entity: "sensor.nested_missing" },
        ],
      },
    ]);

    expect(message).toContain("sensor.nested_missing");
    expect(message).toContain("dashboard.cards[0].cards[1].entity");
  });

  test("AC-7: a string item of an entities list is checked", async () => {
    const { message } = await check([
      { type: "entities", entities: [MAIN, "light.string_missing"] },
    ]);

    expect(message).toContain("light.string_missing");
    expect(message).toContain("dashboard.cards[0].entities[1]");
  });

  test("AC-7: an object item with entity in an entities list is checked", async () => {
    const { message } = await check([
      { type: "entities", entities: [{ entity: MAIN }, { entity: "light.object_missing" }] },
    ]);

    expect(message).toContain("light.object_missing");
    expect(message).toContain("dashboard.cards[0].entities[1].entity");
  });

  test("AC-7: an entity_id string is checked", async () => {
    const { message } = await check([
      { type: "custom:fake-card", entity_id: "sensor.eid_missing" },
    ]);

    expect(message).toContain("sensor.eid_missing");
    expect(message).toContain("dashboard.cards[0].entity_id");
  });

  test("AC-7: the items of an entity_id array are checked", async () => {
    const { message } = await check([
      { type: "custom:fake-card", entity_id: [MAIN, "sensor.eid_array_missing"] },
    ]);

    expect(message).toContain("sensor.eid_array_missing");
    expect(message).toContain("dashboard.cards[0].entity_id[1]");
  });

  test("AC-7: an existing dashboard entity passes", async () => {
    const { message } = await check([{ type: "custom:fake-card", entity: "sensor.only_in_card" }], {
      "sensor.only_in_card": present,
    });

    expect(message).toBe("");
  });

  test("AC-7: the virtual test entity in a card is skipped and not requested", async () => {
    const { ha, message } = await check([{ type: "custom:fake-card", entity: TEST_ENTITY }]);

    expect(message).toBe("");
    expect(gets(ha.calls).filter((call) => call.includes(TEST_ENTITY))).toEqual([]);
  });

  test("AC-7: all missing ids of several cards are named", async () => {
    const { message } = await check([
      { type: "custom:fake-card", entity: "sensor.gone_a" },
      { type: "custom:fake-card", entity: "sensor.gone_b" },
    ]);

    expect(message).toContain("sensor.gone_a");
    expect(message).toContain("sensor.gone_b");
  });

  test("AC-7: the message still points to configuration.yaml", async () => {
    const { message } = await check([{ type: "custom:fake-card", entity: "sensor.gone_a" }]);

    expect(message).toContain("configuration.yaml");
  });
});

test.describe("AC-7: edge cases of the extraction", () => {
  test("AC-7: cards without any entity add no request", async () => {
    const { ha, message } = await check([
      { type: "markdown", content: "Hallo sensor.not_an_entity_field" },
      { type: "custom:fake-card", name: "Bad" },
    ]);

    expect(message).toBe("");
    expect(gets(ha.calls)).toHaveLength(3);
  });

  test("AC-7: no cards at all gives only the checks of the configured entities", async () => {
    const { ha, message } = await check([]);

    expect(message).toBe("");
    expect(gets(ha.calls)).toHaveLength(3);
  });

  test("AC-7: strings that are not entity ids are ignored", async () => {
    const { ha, message } = await check([
      { type: "custom:fake-card", entity: "all", name: "Bad" },
      { type: "entities", entities: ["Überschrift", { type: "section", label: "x" }] },
    ]);

    expect(message).toBe("");
    expect(gets(ha.calls)).toHaveLength(3);
  });

  test("AC-7: a duplicate id is requested once and both places are named", async () => {
    const { ha, message } = await check([
      { type: "custom:fake-card", entity: "sensor.dup_missing" },
      { type: "entities", entities: ["sensor.dup_missing"] },
    ]);

    expect(gets(ha.calls).filter((call) => call.endsWith("sensor.dup_missing"))).toHaveLength(1);
    expect(message).toContain("dashboard.cards[0].entity");
    expect(message).toContain("dashboard.cards[1].entities[0]");
  });

  test("AC-7: an id that is also a configured entity is requested once", async () => {
    const { ha } = await check([{ type: "custom:fake-card", entity: MAIN }]);

    expect(gets(ha.calls).filter((call) => call.endsWith(MAIN))).toHaveLength(1);
  });

  test("AC-7: another status than 200 or 404 for a card entity names entity and status", async () => {
    const ha = fakeProvisionHa({
      states: allPresent().states,
      statusOn: { "rest GET /api/states/sensor.card_broken": 500 },
    });

    const message = await rejectionMessage(
      entityCheck.checkEntities({
        client: ha.client,
        config: withCards([{ type: "custom:fake-card", entity: "sensor.card_broken" }]),
      }),
    );

    expect(message).toContain("sensor.card_broken");
    expect(message).toContain("500");
  });
});
