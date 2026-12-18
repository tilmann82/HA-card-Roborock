/** Minimaler Ausschnitt des Home-Assistant-Frontend-Typs `hass`, den diese Karte braucht. */
export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: {
    friendly_name?: string;
    unit_of_measurement?: string;
    [key: string]: unknown;
  };
}

export interface Hass {
  states: Record<string, HassEntity>;
  language?: string;
}

export interface __CLASS__CardConfig {
  type: string;
  entity: string;
  name?: string;
}

declare global {
  interface Window {
    customCards?: Array<{ type: string; name: string; description?: string; preview?: boolean }>;
  }
}
