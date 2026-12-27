import { ROLES, type Role } from "./types";

/** Schema and texts for HA's `ha-form` (ADR 0006); texts are German only, by design. */
interface EntityFilter {
  integration?: string;
  domain?: string;
}

export interface FormField {
  name: string;
  type?: "expandable";
  required?: boolean;
  schema?: FormField[];
  selector?: {
    entity?: { filter: EntityFilter };
    text?: Record<string, never>;
  };
}

export interface ConfigForm {
  schema: FormField[];
  computeLabel: (field: { name: string }) => string;
  computeHelper: (field: { name: string }) => string | undefined;
}

const ROLE_DOMAIN: Record<Role, string> = {
  status: "sensor",
  battery: "sensor",
  error: "sensor",
  progress: "sensor",
  current_room: "sensor",
  selected_map: "select",
  map_image: "image",
  cleaning_mode: "select",
  mop_mode: "select",
  mop_intensity: "select",
  dock_error: "sensor",
  dnd: "switch",
  last_clean_end: "sensor",
  dock_mop_drying: "switch",
  dock_mop_washing: "switch",
  dock_dust_emptying: "switch",
  dock_child_lock: "switch",
};

const ROLE_LABEL: Record<Role, string> = {
  status: "Status",
  battery: "Akkustand",
  error: "Fehlercode",
  progress: "Reinigungsfortschritt",
  current_room: "Aktueller Raum",
  selected_map: "Gewählte Karte",
  map_image: "Kartenbild",
  cleaning_mode: "Reinigungsmodus",
  mop_mode: "Wischmodus",
  mop_intensity: "Wisch-Intensität",
  dock_error: "Station: Fehler",
  dnd: "Nicht stören",
  last_clean_end: "Letztes Reinigungsende",
  dock_mop_drying: "Mopp-Trocknung",
  dock_mop_washing: "Moppwäsche",
  dock_dust_emptying: "Staubentleerung",
  dock_child_lock: "Kindersicherung",
};

const ROLE_HELP =
  "Leer lassen = automatisch erkannt. Wähle nur eine Entität, wenn die Zuordnung nicht passt.";

const LABELS: Record<string, string> = {
  entity: "Staubsauger-Roboter",
  name: "Name (optional)",
  job_helper: "Auftrags-Helfer (optional)",
  cleaning_mode_helper: "Standardmodus-Helfer (optional)",
  entities: "Entitäten überschreiben",
  ...ROLE_LABEL,
};

const HELPERS: Record<string, string> = {
  entity: "Wähle deinen Roborock-Saugroboter. Alles Weitere wird automatisch zugeordnet.",
  name: "Wird als Titel angezeigt. Leer lassen, um den Namen des Geräts zu verwenden.",
  job_helper:
    "Die Karte teilt den laufenden Auftrag über diesen Helfer mit anderen Geräten. Einmal in Home Assistant als Textfeld-Helfer (input_text) anlegen. Empfohlene maximale Länge: 255 Zeichen.",
  cleaning_mode_helper:
    "Die Karte setzt diesen Modus vor jedem Start. Einmal in Home Assistant als input_select anlegen; seine Optionen müssen Optionen des Geräte-Selects „Reinigungsmodus“ entsprechen (z. B. vacuum, vac_and_mop, mop). Ohne Helfer entscheidet das Gerät.",
  ...Object.fromEntries(ROLES.map((role) => [role, ROLE_HELP])),
};

const entityField = (name: string, domain: string, integration?: string): FormField => ({
  name,
  selector: { entity: { filter: { ...(integration ? { integration } : {}), domain } } },
});

export const configForm: ConfigForm = {
  schema: [
    { ...entityField("entity", "vacuum", "roborock"), required: true },
    { name: "name", selector: { text: {} } },
    entityField("job_helper", "input_text"),
    entityField("cleaning_mode_helper", "input_select"),
    {
      name: "entities",
      type: "expandable",
      schema: ROLES.map((role) => entityField(role, ROLE_DOMAIN[role], "roborock")),
    },
  ],
  computeLabel: (field) => LABELS[field.name] ?? field.name,
  computeHelper: (field) => HELPERS[field.name],
};
