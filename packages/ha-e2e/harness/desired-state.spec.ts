import { expect, test } from "@playwright/test";
import { otherCardConfig, resolveConfig, validConfig } from "./support";

// Harness tests for src/desired-state.ts (ADR 0003, "Sollzustand aus der Kartenkonfiguration").
// Serves AC-13 (state as the configuration describes it), AC-14 (fresh objects, nothing stale) and
// AC-5 (only values of the own configuration, nothing hard-coded).
//
// Contract the tests pin down:
//   desiredState(config: ResolvedConfig) -> {
//     resource: { url: config.resourceUrl, type: "module" },
//     dashboard: {
//       urlPath: config.dashboard.urlPath,
//       meta: { url_path, title: "E2E <name>", mode: "storage", require_admin: true,
//               show_in_sidebar: true },
//       config: { views: [karten, breite] },
//     },
//     testEntity: { id: config.testEntity, state: { state: <non-empty string>,
//                   attributes: { friendly_name: "E2E <name>", ... } } },
//     driver: { id: config.entities.driver.id, baseline: config.entities.driver.initial },
//   }
//   View "karten": path "karten", type "sections", exactly one section of type "grid" whose cards
//     are `config.dashboard.cards`, unchanged and in order.
//   View "breite": path "breite", type "panel", exactly one card
//     { type: config.cardType, entity: config.entities.main, name: <longer than 40 characters> }.
//   Every call returns new objects; changing a result changes neither the next call nor the config.

type DesiredStateModule = typeof import("../src/desired-state");

let desired: DesiredStateModule;
test.beforeAll(async () => {
  desired = await import("../src/desired-state");
});

interface Card {
  type?: string;
  entity?: string;
  name?: string;
}
interface View {
  path?: string;
  type?: string;
  cards?: Card[];
  sections?: Array<{ type?: string; cards?: Card[] }>;
}

function viewsOf(state: ReturnType<DesiredStateModule["desiredState"]>): View[] {
  return (state.dashboard.config as { views: View[] }).views;
}

test.describe("AC-13: constants of the desired state follow the configuration", () => {
  test("AC-13: the resource is the derived card module of type module", () => {
    const state = desired.desiredState(resolveConfig());

    expect(state.resource).toEqual({ url: "/local/cards/fake-card.js", type: "module" });
  });

  test("AC-13: the dashboard has the derived url path", () => {
    const state = desired.desiredState(resolveConfig());

    expect(state.dashboard.urlPath).toBe("e2e-fake");
  });

  test("AC-13: the dashboard metadata is a storage dashboard for admins in the sidebar", () => {
    const state = desired.desiredState(resolveConfig());

    expect(state.dashboard.meta).toEqual({
      url_path: "e2e-fake",
      title: "E2E fake",
      mode: "storage",
      require_admin: true,
      show_in_sidebar: true,
    });
  });

  test("AC-13: the test entity has the derived id", () => {
    const state = desired.desiredState(resolveConfig());

    expect(state.testEntity.id).toBe("sensor.e2e_fake");
  });

  test("AC-13: the test entity has a base state and a friendly name from the card name", () => {
    const { state, attributes } = desired.desiredState(resolveConfig()).testEntity.state;

    expect(state).not.toBe("");
    expect(attributes.friendly_name).toBe("E2E fake");
  });

  test("AC-13: the driver baseline is the initial value of the driver entity", () => {
    const state = desired.desiredState(resolveConfig());

    expect(state.driver).toEqual({ id: "input_number.fake_driver", baseline: 10 });
  });
});

test.describe("AC-13: dashboard configuration", () => {
  test("AC-13: the views are karten and breite", () => {
    const views = viewsOf(desired.desiredState(resolveConfig()));

    expect(views.map((view) => view.path)).toEqual(["karten", "breite"]);
  });

  test("AC-13: karten is a sections view with exactly one grid section", () => {
    const karten = viewsOf(desired.desiredState(resolveConfig())).find(
      (view) => view.path === "karten",
    );

    expect(karten?.type).toBe("sections");
    expect(karten?.sections?.map((section) => section.type)).toEqual(["grid"]);
  });

  test("AC-13: the cards of karten are the configured cards, in order", () => {
    const config = validConfig() as { dashboard: { cards: unknown[] } };
    config.dashboard.cards = [
      { type: "custom:fake-card", entity: "sensor.fake_main" },
      { type: "custom:fake-card", entity: "sensor.fake_main", name: "Bad" },
      { type: "custom:fake-card", entity: "sensor.not_there" },
    ];

    const karten = viewsOf(desired.desiredState(resolveConfig(config))).find(
      (view) => view.path === "karten",
    );

    expect(karten?.sections?.[0]?.cards).toEqual(config.dashboard.cards);
  });

  test("AC-13: breite is a panel with one card of the main entity and a long name", () => {
    const state = desired.desiredState(resolveConfig());
    const breite = viewsOf(state).find((view) => view.path === "breite");

    expect(breite?.type).toBe("panel");
    expect(breite?.cards).toHaveLength(1);
    expect(breite?.cards?.[0]?.type).toBe("custom:fake-card");
    expect(breite?.cards?.[0]?.entity).toBe("sensor.fake_main");
    expect((breite?.cards?.[0]?.name ?? "").length).toBeGreaterThan(40);
  });
});

test.describe("AC-14: no stale state between calls", () => {
  test("AC-14: every call returns a fresh dashboard configuration", () => {
    const config = resolveConfig();
    const first = viewsOf(desired.desiredState(config));
    first.length = 0;

    expect(viewsOf(desired.desiredState(config))).toHaveLength(2);
  });

  test("AC-14: changing the result does not change the loaded configuration", () => {
    const config = resolveConfig();
    const state = desired.desiredState(config);
    const karten = viewsOf(state).find((view) => view.path === "karten");
    karten?.sections?.[0]?.cards?.splice(0);

    expect(config.dashboard.cards).toHaveLength(1);
  });
});

test.describe("AC-5: only values of the own configuration", () => {
  test("AC-5: two cards give disjoint resource, dashboard, entity and driver values", () => {
    const first = desired.desiredState(resolveConfig());
    const second = desired.desiredState(resolveConfig(otherCardConfig()));

    expect(second.resource.url).toBe("/local/cards/wetter-card.js");
    expect(second.dashboard.urlPath).toBe("e2e-wetter");
    expect(second.testEntity.id).toBe("sensor.e2e_wetter");
    expect(second.driver).toEqual({ id: "input_number.wetter_regler", baseline: 5 });
    expect(second.resource.url).not.toBe(first.resource.url);
  });

  test("AC-5: nothing of the first card or of the room temperature card leaks into the second", () => {
    const serialized = JSON.stringify(desired.desiredState(resolveConfig(otherCardConfig())));

    for (const foreign of ["fake", "raumtemperatur", "room-temperature", "demo_"]) {
      expect(serialized, `contains "${foreign}"`).not.toContain(foreign);
    }
  });

  test("AC-5: a hyphenated name becomes an underscore entity and a hyphenated dashboard", () => {
    const config = { ...validConfig(), name: "living-room" };

    const state = desired.desiredState(resolveConfig(config));

    expect(state.testEntity.id).toBe("sensor.e2e_living_room");
    expect(state.dashboard.urlPath).toBe("e2e-living-room");
  });
});
