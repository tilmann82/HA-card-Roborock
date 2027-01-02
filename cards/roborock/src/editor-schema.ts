import { isEnglish } from "./language";
import { type Area, ROLES, type RoborockCardConfig, type Role } from "./types";

export const MAP_MAX_HEIGHT_MIN = 120;
export const MAP_MAX_HEIGHT_MAX = 4000;
const LOCK_HINT = "Mindestens ein Bereich muss sichtbar sein";

/** Schema and texts for HA's `ha-form` (ADR 0006); texts are German only, by design. */
interface EntityFilter {
  integration?: string;
  domain?: string;
}

export interface FormField {
  name: string;
  type?: "expandable" | "grid" | "boolean";
  title?: string;
  icon?: string;
  required?: boolean;
  disabled?: boolean;
  schema?: FormField[];
  selector?: {
    entity?: { filter: EntityFilter };
    text?: Record<string, never>;
    select?: { options: { value: string; label: string }[] };
    number?: { min: number; max: number; mode: "box"; unit_of_measurement: string };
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
  mop_mode: "Wisch-Modus",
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
  map: "Karte",
  job: "Auftrag",
  controls: "Bedienung",
  dock: "Dock",
  layout: "Anordnung",
  column_ratio: "Spaltenanteil (Karte : Rest)",
  map_height_follows_width: "Höhe folgt Breite",
  map_max_height: "Höchsthöhe Kartenbild",
  ...ROLE_LABEL,
};

/** The one text with an English variant (ADR 0009); every other editor text stays German. */
const SHOW_JOB_MODE_LABEL = {
  de: "Reinigungsmodus am Auftrag anzeigen",
  en: "Show cleaning mode on job",
};

const HELPERS: Record<string, string> = {
  entity: "Wähle deinen Roborock-Saugroboter. Alles Weitere wird automatisch zugeordnet.",
  name: "Wird als Titel angezeigt. Leer lassen, um den Namen des Geräts zu verwenden.",
  job_helper:
    "Die Karte teilt den laufenden Auftrag über diesen Helfer mit anderen Geräten. Einmal in Home Assistant als Textfeld-Helfer (input_text) anlegen. Empfohlene maximale Länge: 255 Zeichen.",
  cleaning_mode_helper:
    "Die Karte setzt diesen Modus vor jedem Start. Einmal in Home Assistant als input_select anlegen; seine Optionen müssen Optionen des Geräte-Selects „Reinigungsmodus“ entsprechen (z. B. vacuum, vac_and_mop, mop). Ohne Helfer entscheidet das Gerät.",
  map_height_follows_width:
    "Das Kartenbild wird so hoch, wie sein Seitenverhältnis bei der verfügbaren Breite braucht",
  map_max_height: "120 bis 4000 px. Leer lassen = keine Grenze.",
  ...Object.fromEntries(ROLES.map((role) => [role, ROLE_HELP])),
};

const entityField = (name: string, domain: string, integration?: string): FormField => ({
  name,
  selector: { entity: { filter: { ...(integration ? { integration } : {}), domain } } },
});

const AREAS: readonly Area[] = ["map", "job", "controls", "dock"];
export const ALL_AREAS_VISIBLE: Record<Area, boolean> = {
  map: true,
  job: true,
  controls: true,
  dock: true,
};

const selectField = (name: string, options: [string, string][]): FormField => ({
  name,
  selector: { select: { options: options.map(([value, label]) => ({ value, label })) } },
});

/** The one visible area, if exactly one is visible; its switch is locked (AC-247). */
const lastVisibleArea = (data: Partial<RoborockCardConfig>): Area | undefined => {
  if (!data.areas) return undefined;
  const areas = { ...ALL_AREAS_VISIBLE, ...data.areas };
  const visible = AREAS.filter((area) => areas[area]);
  return visible.length === 1 ? visible[0] : undefined;
};

const isJobVisible = (data: Partial<RoborockCardConfig>): boolean =>
  ({ ...ALL_AREAS_VISIBLE, ...data.areas }).job;

const isTwoColumn = (data: Partial<RoborockCardConfig>): boolean =>
  data.layout === "map_left" || data.layout === "map_right";

const layoutSchema = (data: Partial<RoborockCardConfig>): FormField[] => {
  const locked = lastVisibleArea(data);
  return [
    {
      name: "areas",
      type: "grid",
      schema: AREAS.map((area) => ({
        name: area,
        type: "boolean",
        ...(area === locked ? { disabled: true } : {}),
      })),
    },
    // Hidden with the job area; a stored value stays in the data (AC-314).
    ...(isJobVisible(data) ? [{ name: "show_job_mode", type: "boolean" } satisfies FormField] : []),
    selectField("layout", [
      ["standard", "Standard"],
      ["stacked", "Gestapelt"],
      ["map_left", "Karte links"],
      ["map_right", "Karte rechts"],
    ]),
    ...(isTwoColumn(data)
      ? [
          selectField("column_ratio", [
            ["1-1", "1:1"],
            ["3-2", "3:2"],
            ["2-1", "2:1"],
            ["auto", "Automatisch"],
          ]),
        ]
      : []),
    { name: "map_height_follows_width", type: "boolean" },
    ...(data.map_height_follows_width
      ? [
          {
            name: "map_max_height",
            selector: {
              number: {
                min: MAP_MAX_HEIGHT_MIN,
                max: MAP_MAX_HEIGHT_MAX,
                mode: "box",
                unit_of_measurement: "px",
              },
            },
          } satisfies FormField,
        ]
      : []),
  ];
};

/** Schema for one data state: entity fields, the entity override group and the layout group (ADR 0008, Z-2). */
export function editorSchema(data: Partial<RoborockCardConfig>): FormField[] {
  return [
    { ...entityField("entity", "vacuum", "roborock"), required: true },
    { name: "name", selector: { text: {} } },
    entityField("job_helper", "input_text"),
    entityField("cleaning_mode_helper", "input_select"),
    {
      name: "entities",
      type: "expandable",
      schema: ROLES.map((role) => entityField(role, ROLE_DOMAIN[role], "roborock")),
    },
    {
      name: "",
      type: "expandable",
      title: "Layout",
      icon: "mdi:view-dashboard-outline",
      schema: layoutSchema(data),
    },
  ];
}

export function computeLabel(field: { name: string }, language?: string): string {
  if (field.name === "show_job_mode") {
    return isEnglish(language) ? SHOW_JOB_MODE_LABEL.en : SHOW_JOB_MODE_LABEL.de;
  }
  return LABELS[field.name] ?? field.name;
}

export function computeHelper(
  field: { name: string },
  data: Partial<RoborockCardConfig> = {},
): string | undefined {
  if (field.name === lastVisibleArea(data)) return LOCK_HINT;
  return HELPERS[field.name];
}

/** Schema plus texts for one data state, as handed to `ha-form`. */
export function editorForm(data: Partial<RoborockCardConfig> = {}, language?: string): ConfigForm {
  return {
    schema: editorSchema(data),
    computeLabel: (field) => computeLabel(field, language),
    computeHelper: (field) => computeHelper(field, data),
  };
}
