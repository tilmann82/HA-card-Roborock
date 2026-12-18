import type { ResolvedConfig } from "./config.mjs";

export interface DashboardMeta {
  url_path: string;
  title: string;
  mode: "storage";
  require_admin: true;
  show_in_sidebar: true;
}

export interface DesiredState {
  resource: { url: string; type: "module" };
  dashboard: { urlPath: string; meta: DashboardMeta; config: { views: unknown[] } };
  testEntity: { id: string; state: { state: string; attributes: Record<string, unknown> } };
  driver: { id: string; baseline: number };
}

const PANEL_CARD_NAME = "Ein sehr langer Name für die Karte in der Panel-Ansicht mit viel Text";

/** Desired state of the instance for one card; every call returns new objects. */
export function desiredState(config: ResolvedConfig): DesiredState {
  const title = `E2E ${config.name}`;
  return {
    resource: { url: config.resourceUrl, type: "module" },
    dashboard: {
      urlPath: config.dashboard.urlPath,
      meta: {
        url_path: config.dashboard.urlPath,
        title,
        mode: "storage",
        require_admin: true,
        show_in_sidebar: true,
      },
      config: {
        views: [
          {
            path: "karten",
            title: "Karten",
            type: "sections",
            sections: [{ type: "grid", cards: structuredClone(config.dashboard.cards) }],
          },
          {
            path: "breite",
            title: "Breite",
            type: "panel",
            cards: [{ type: config.cardType, entity: config.entities.main, name: PANEL_CARD_NAME }],
          },
        ],
      },
    },
    testEntity: {
      id: config.testEntity,
      state: { state: "0", attributes: { friendly_name: title } },
    },
    driver: { id: config.entities.driver.id, baseline: config.entities.driver.initial },
  };
}
