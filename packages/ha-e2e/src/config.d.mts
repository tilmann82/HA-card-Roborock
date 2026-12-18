// Type declarations for config.mjs, so that TypeScript projects without allowJs (generated cards)
// can type-check the layer sources. config.mjs takes its ResolvedConfig typedef from here.

export interface ResolvedConfig {
  name: string;
  element: string;
  cardType: string;
  resourceUrl: string;
  testEntity: string;
  build: { script: string; file: string };
  entities: {
    main: string;
    driver: { id: string; initial: number; changed: number; expectedDisplay: string };
    foreign: string;
  };
  focusable: boolean;
  dashboard: { urlPath: string; cards: unknown[] };
  picker: { search: string; name: string };
}

/** Reads and validates `ha-e2e.config.json` of a card directory. */
export function loadCardConfig(cardDir: string): ResolvedConfig;
