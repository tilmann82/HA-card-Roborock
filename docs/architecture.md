# Architektur und Umsetzung der Roborock-Karte

Stand: **v0.4.2** (`cards/roborock/package.json`, Feld `version`). Zielgruppe: Entwickler und fachkundige Nutzer,
die verstehen wollen, wie die Karte technisch aufgebaut ist und warum.

Dieses Dokument beschreibt den **tatsächlichen Code** unter `cards/roborock/src/` und ordnet ihn den
Entscheidungen in `docs/adr/0006` bis `0008` zu. Normativ bleiben die Specs (`docs/specs/`) und die ADRs; bei
Widerspruch gilt der Code als Ist-Stand und das ADR als Soll. Abweichungen zwischen beiden sind in Abschnitt 16
gesammelt. Aussagen, die auf ungeprüften Annahmen beruhen, sind mit **[Annahme]** oder **[ungeprüft]** markiert.

Beispiel-Entitäten in diesem Dokument (`vacuum.beispiel`, `input_text.beispiel_auftrag` …) sind erfunden.

---

## Inhalt

1. [Überblick und Designprinzipien](#1-überblick-und-designprinzipien)
2. [Repo-Struktur, Build, HACS und Release](#2-repo-struktur-build-hacs-und-release)
3. [Schichtenmodell und Modulübersicht](#3-schichtenmodell-und-modulübersicht)
4. [Konfiguration, Validierung und Editor](#4-konfiguration-validierung-und-editor)
5. [Entitätserkennung](#5-entitätserkennung)
6. [Datenfluss und Aktualisierung](#6-datenfluss-und-aktualisierung)
7. [Raumreinigung und Befehle](#7-raumreinigung-und-befehle)
8. [Lauf-Erkennung](#8-lauf-erkennung)
   - 8a. [Reinigungsmodus am Auftrag](#8a-reinigungsmodus-am-auftrag-adr-0009-v043)
9. [Auftrags-Helfer](#9-auftrags-helfer)
10. [Einstellungen und Dock](#10-einstellungen-und-dock)
11. [Kartenbild und Zuschnitt](#11-kartenbild-und-zuschnitt)
12. [Layout-System v0.4.2](#12-layout-system-v042)
13. [Zustandsarten, UI-Zustände und i18n](#13-zustandsarten-ui-zustände-und-i18n)
14. [Barrierefreiheit und Theming](#14-barrierefreiheit-und-theming)
15. [Teststrategie](#15-teststrategie)
16. [Bekannte Grenzen, offene Annahmen, Backlog](#16-bekannte-grenzen-offene-annahmen-backlog)

---

## 1. Überblick und Designprinzipien

Die Karte ist ein einzelnes Lit-Element (`roborock-card`) für Roborock-Saugroboter der **Core-Integration**
`roborock`. Sie zeigt Status, Steuerung, Kartenbild, Räume, Einstellungen, den laufenden Auftrag je Raum und
die Dock-Schalter. Die Grundentscheidung steht in ADR 0006, Entscheidung 1 (Option **1B**):

| Prinzip | Umsetzung | Beleg |
|---|---|---|
| **Reiner Kern** | Alle Regeln (Rollen, Fähigkeiten, Start-Matrix, Lauf-Reducer, Codec, Zuschnitt, Layout-Plan) sind reine Funktionen ohne DOM, Lit oder `hass`-Typen. | `src/core/*.ts` (z. B. Kopfkommentar `core/map-crop.ts`: „No DOM, no Lit, no Home Assistant“) |
| **Dünne HA-Schicht** | Adapter übersetzen `hass` in neutrale Datensätze und kapseln Service- und Websocket-Aufrufe. | `src/ha/*.ts` |
| **Render-Funktionen statt Unterelemente** | Ansichten sind Funktionen `render…(state, t, handlers) → TemplateResult` ohne `hass`; Ereignisse gehen über übergebene Callbacks nach oben. | `src/ui/*.ts` (`renderControls`, `renderMap`, `renderLayout` …) |
| **Controller für asynchronen Zustand** | Zeitgeber, laufende Aufrufe und Ladezustände liegen in Lit-`ReactiveController`n, nicht in einer Store-Bibliothek. | `action-runner.ts`, `run-controller.ts`, `rooms-loader.ts`, `strength-sender.ts`, `dock-switcher.ts` … |
| **Wurzel als Verdrahtung** | `roborock-card.ts` löst Rollen auf, baut View-Models in `willUpdate`, verteilt Ereignisse an Controller und setzt die Ansicht zusammen. | `src/roborock-card.ts` |
| **Keine neue Laufzeitabhängigkeit** | Einzige Laufzeitabhängigkeit ist `lit`. | `cards/roborock/package.json` |

Verworfen wurden ein Monolith (1A) und eine Store-Bibliothek (1C), weil `hass` bereits eine unveränderliche,
von HA bei jeder Änderung neu gesetzte Quelle ist (ADR 0006, Entscheidung 1).

```mermaid
flowchart TB
  subgraph HA["Home Assistant Frontend"]
    hass["hass (states, entities, devices, callService, callWS)"]
    layoutProp["layout ('grid' in Sections)"]
    cfg["Kartenkonfiguration (YAML / Editor)"]
  end

  subgraph Card["roborock-card (roborock-card.ts)"]
    setConfig["setConfig → validateConfig"]
    willUpdate["willUpdate: Rollen, View-Models, Controller-sync"]
    render["render: Slots → renderStatusView"]
  end

  subgraph Core["core/ (rein)"]
    roles["roles.ts"]
    vm["view-model.ts, map-view-model.ts"]
    actions["actions.ts, start-button.ts"]
    reducer["run-reducer.ts"]
    codec["job-codec.ts"]
    crop["map-crop.ts"]
    layout["layout.ts"]
    strengths["strengths.ts, default-mode.ts, dock.ts"]
  end

  subgraph Ctrl["Controller"]
    runCtl["RunController"]
    rooms["RoomsLoader"]
    runner["ActionRunner ×2"]
    modeStart["ModeStartRunner"]
    sender["StrengthSender ×2"]
    dockSw["DockSwitcher"]
    auto["AutoColumnController"]
    misc["LoadingTimeout, JobReadback, SettingsDisclosure"]
  end

  subgraph Adapter["ha/ (dünn)"]
    services["services.ts"]
    maps["maps.ts (get_maps)"]
    history["history.ts (history_during_period)"]
    inputs["role-input, status-input, map-input, mode-input"]
  end

  subgraph UI["ui/ (Render-Funktionen)"]
    statusView["status-view.ts → layout-view.ts"]
    parts["map-view, controls-view, rooms-view, settings-view, run-list-view, dock-view, stop-dialog-view"]
  end

  cfg --> setConfig
  hass --> willUpdate
  layoutProp --> render
  willUpdate --> inputs --> Core
  willUpdate --> Ctrl
  runCtl --> history
  runCtl --> reducer
  rooms --> maps
  runner --> services
  sender --> services
  dockSw --> services
  render --> UI
  UI -- Callbacks --> Card
```

---

## 2. Repo-Struktur, Build, HACS und Release

### Workspace

- **pnpm-Workspace** mit genau einer Karte unter `cards/roborock/` und dem Paket `packages/ha-e2e/`
  (`pnpm-workspace.yaml`, `CLAUDE.md` „HACS-Pflichten“).
- Wurzel-Skripte (`package.json`): `pnpm check` = `lint` (Biome) → `typecheck` → `test` → `build` → `check:hacs`.
- Kein eigenes geteiltes Paket für die Karte: Es gibt nur eine Karte, nichts wird zweimal gebraucht (ADR 0006,
  Entscheidung 1). `@factory/ha-e2e` ist die einzige Paketnutzung (Dev-Abhängigkeit `workspace:*`).

### Build

- `cards/roborock/vite.config.ts`: Bibliotheksmodus, Einstieg `src/index.ts`, Format `es`, Ausgabe
  **eine Datei** `dist/roborock-card.js`, minifiziert, ohne Sourcemap. Lit wird mitgebündelt.
- `src/index.ts` importiert die Karte und trägt sie in `window.customCards` ein (`type: "roborock-card"`,
  `preview: true`). `roborock-card.ts` und `editor.ts` registrieren ihre Elemente geschützt
  (`if (!customElements.get(…))`).
- Abhängigkeiten der Karte: Laufzeit nur `lit ^3.3.0`; Dev: `happy-dom`, `typescript`, `vite`, `vitest`,
  `@factory/ha-e2e`.

### HACS

- `hacs.json` im Wurzelverzeichnis: `filename: "roborock-card.js"`, `hide_default_branch: true`,
  Mindestversion `homeassistant: "2026.12.0"`.
- `scripts/check-hacs.mjs` (letzter Schritt von `pnpm check`) prüft die Struktur nach dem Build.
- `.github/workflows/hacs.yml` validiert mit `hacs/action` (übersprungen, solange das Repo privat ist bzw. kein
  Release existiert; `CLAUDE.md`).

### CI und Release

| Workflow | Inhalt |
|---|---|
| `ci.yml` | Bei Push auf `main` und PR: `pnpm install --frozen-lockfile`, `pnpm audit --audit-level=high`, `lint`, `typecheck`, `test`, `build`, `check:hacs`. |
| `ha-e2e.yml` | Nur Harness-Tests des Pakets `@factory/ha-e2e` (Pfadfilter `packages/ha-e2e/**`). **Die Karten-E2E-Specs laufen nicht in der CI** (ADR 0007, Nachtrag Mock, „Grenzen“). |
| `release.yml` | Bei jedem Tag: `scripts/release-preflight.mjs` prüft Tag-Muster `vX.Y.Z`, Übereinstimmung mit `version` der Karte, genau eine Karte, Platzhalter; dann `pnpm check`; danach hängt `softprops/action-gh-release` genau die gebaute Datei (Ausgabe `asset` der Vorprüfung) an. Actions sind auf Commit-SHAs gepinnt, `permissions: {}` global. |
| `codeql.yml` | Statische Analyse. |

---

## 3. Schichtenmodell und Modulübersicht

```mermaid
flowchart LR
  UI["ui/ – Render-Funktionen, Styles"] --> Root["roborock-card.ts (Wurzel)"]
  Root --> Ctrl["Controller (src/*.ts)"]
  Root --> Core["core/ (rein)"]
  Ctrl --> Core
  Ctrl --> HA["ha/ (Adapter)"]
  Root --> HA
  HA --> Hass["hass"]
```

Abhängigkeitsrichtung: `core/` importiert nichts aus `ha/`, `ui/` oder Lit (Ausnahme: `core/start-button.ts`
importiert den Typ `TextKey` aus `i18n.ts`). `ui/` kennt `hass` nicht.

### `core/` – reine Logik

| Modul | Verantwortung |
|---|---|
| `features.ts` | `parseFeatures(raw)`: Bitmaske `supported_features` → Flags `start` (8192), `pause` (4), `stop` (8), `return_home` (16), `fan_speed` (32), `send_command` (256); unbekannte Bits ignoriert, fehlendes Attribut → `available: false`. |
| `roles.ts` | `resolveRoles`: Vacuum-Gerät, Dock-Gerät, Rollen je `translation_key`/`device_class`, Überschreibungen (Abschnitt 5). |
| `view-model.ts` | `buildStatusViewModel`: `kind` (`loading`/`ready`/`unavailable`/`config_error`), Status-Text, Akku/Fortschritt in %, Fehlertext; `textOf` (lokalisiert oder lesbarer Rohwert). |
| `actions.ts` | `buildControls`: sichtbare Aktionen nach Flags, aktiv nach Zustand, Hervorhebung (Pause vor Start). |
| `start-button.ts` | `buildStartButton`: Zustandsmatrix der einen Start-Taste (Beschriftung, Absicht, Sperre, Hinweis; ADR 0006 X-1). |
| `room-selection.ts` | Raumauswahl als Menge, `startBlockReason`, `buildSegmentCleanCall` (`app_segment_clean`). |
| `rooms.ts` | `parseMaps` (`get_maps`-Antwort, beide Formen), `selectedMap`, `buildRoomList`. |
| `job-codec.ts` | Auftragsformat 1 kodieren/dekodieren, Längenprüfung (Abschnitt 9). |
| `run-reducer.ts` | Reiner Lauf-Reducer: Ereignisse → `RunState` → `RunView` (Abschnitt 8). |
| `end-time.ts` | Endzeit eines fertigen Laufs aus Sensor `last_clean_end`, Formatierung mit Locale und Zeitzone. |
| `default-mode.ts` | Standard-Reinigungsmodus aus `input_select`-Helfer (ADR 0006, Entscheidung 7). |
| `strengths.ts` | Saugstärke/Wisch-Intensität: Segmente, maßgeblicher Modus, Sichtbarkeit, Sperrgrund. |
| `settings-summary.ts` | Zusammenfassung des zugeklappten Einstellungsbereichs. |
| `dock.ts` | Dock-Kacheln aus vier Switch-Rollen. |
| `map-image.ts` | Wahl der Image-Entität zur ausgewählten Karte. |
| `map-select.ts` | Modell der Kartenauswahl und des aktuellen Raums. |
| `map-view-model.ts` | Zustand des Kartenbilds und URL mit Cache-Buster. |
| `map-crop.ts` | Alpha-Profil, Inhalts-/Kernbereich, Zuschnitt, Reducer `nextFrame` (Abschnitt 11). |
| `layout.ts` | `planLayout`, `bannerPlace`, `minColumns`, `frameMode`, `autoColumn`, `areaHasContent` (Abschnitt 12). |

### `ha/` – Adapter

| Modul | Verantwortung |
|---|---|
| `role-input.ts` | `hass.entities`/`hass.devices`/`hass.states` → neutrale `RoleEntity`/`RoleDevice` für `resolveRoles`. |
| `status-input.ts` | `statusEntityIds`, `toStatusReadings` (inkl. `hass.formatEntityState`), `isRegistryLoaded`. |
| `map-input.ts` | Lesewerte für Kartenauswahl, Bildkandidaten und Bild. |
| `mode-input.ts` | `toModeEntity` (Zustand und Optionen eines Selects/`input_select`). |
| `services.ts` | Dünne Hüllen um `hass.callService`: `vacuum.*` (start/pause/stop/return_to_base), `vacuum.send_command`, `vacuum.set_fan_speed`, `select.select_option`, `input_select.select_option`, `input_text.set_value`, `switch.turn_on/off`. Alle werfen bei Fehler, damit der Aufrufer reagieren kann. |
| `maps.ts` | `loadMaps`: `roborock.get_maps` mit `returnResponse = true`, `notifyOnError = false`. |
| `history.ts` | `loadHistory`: Websocket `history/history_during_period` mit `minimal_response`, `no_attributes`, `significant_changes_only: false`. |

### Controller und Browser-Adapter (`src/*.ts`)

| Modul | Typ | Verantwortung |
|---|---|---|
| `action-runner.ts` | Controller | Ein Befehl zur Zeit, Warten auf Zustandswechsel (20 s, Start 90 s), `failed`, `timedOut`, `release`. |
| `mode-start-runner.ts` | Controller | Standardmodus setzen und bis 10 s auf das Select warten, dann starten. |
| `job-readback.ts` | Controller | 5 s Rücklesen des Auftrags-Helfers nach dem Schreiben. |
| `rooms-loader.ts` | Controller | `get_maps` einmal je Vacuum und Karte, Neu laden, 20-s-Grenze. |
| `run-controller.ts` | Controller | Verlauf laden, Live-Ereignisse, Plan, Uhrversatz, Zeitgeber für Fristen (Abschnitt 8). |
| `strength-sender.ts` | Controller | Entprelltes Senden (1 s) einer Stärke; `flushNow` vor dem Start (max. 5 s). |
| `dock-switcher.ts` | Controller | Dock-Schalter schalten, `pending`/`failed` je Rolle, ohne optimistischen Zustand. |
| `settings-disclosure.ts` | Controller | Auf/Zu des Einstellungsbereichs je Vacuum. |
| `settings-disclosure-store.ts` | Adapter | `localStorage`-Schlüssel `roborock-card:settings-open:<entity>`; Fehler werden geschluckt. |
| `loading-timeout.ts` | Controller | 10 s Ladeplatzhalter, danach „nicht verfügbar“. |
| `auto-column.ts` | Controller | Spaltenanteil „Automatisch“ (Abschnitt 12). |
| `layout-measure.ts` | DOM-Adapter | Misst die Spalten für „Automatisch“, schreibt nichts. |
| `map-pixels.ts` | DOM-Adapter | `readAlpha(img)` per Hilfs-Canvas; einzige Stelle mit Canvas-Zugriff (ADR 0007). |

### `ui/` – Ansichten

`status-view.ts` (Zustände und Anordnung der Slots), `layout-view.ts` (Regionen und Spalten), `map-view.ts`,
`map-select-view.ts`, `controls-view.ts`, `rooms-view.ts`, `settings-view.ts`, `segmented-choice.ts`,
`run-list-view.ts`, `dock-view.ts`, `stop-dialog-view.ts`, `reload-button.ts`, `icons.ts`, `styles.ts`.

### Editor

`editor.ts` (Element `roborock-card-editor`) und `editor-schema.ts` (`editorSchema(data)`) – Abschnitt 4.

---

## 4. Konfiguration, Validierung und Editor

### Schema

Typ `RoborockCardConfig` (`src/types.ts`), geprüft und **normalisiert** durch `validateConfig` (`src/config.ts`):

| Schlüssel | Typ / Werte | Vorgabe | Prüfung |
|---|---|---|---|
| `type` | Text | `custom:roborock-card` | muss Text sein |
| `entity` | `vacuum.*` | – (Pflicht) | fehlt → Meldung mit Beispiel; falsche Domäne → Meldung |
| `name` | Text | Gerätename | Text |
| `job_helper` | `input_text.*` | – | Domäne |
| `cleaning_mode_helper` | `input_select.*` | – | Domäne |
| `entities` | Objekt Rolle → Entitäts-ID | – | unbekannte Rolle → Fehler; ID muss `.` enthalten; `mop_intensity` muss `select.*`, Dock-Rollen müssen `switch.*` sein |
| `areas` | `{ map, job, controls, dock }` als Booleans | alle `true` | unbekannter Bereich mit Liste der gültigen; kein Boolean; alle `false` → „Mindestens ein Bereich muss sichtbar sein“ |
| `layout` | `standard` \| `stacked` \| `map_left` \| `map_right` | `standard` | ungültig → Meldung mit gültigen Werten |
| `column_ratio` | `1-1` \| `3-2` \| `2-1` \| `auto` | `1-1` | wie `layout` |
| `map_height_follows_width` | Boolean | `false` | Boolean |
| `map_max_height` | ganze Zahl 120–4000 | – | Bereich |

- Unbekannte Optionen werfen „Unbekannte Option: …“. Die HA-Rahmenschlüssel `grid_options`, `layout_options`,
  `view_layout`, `visibility` werden **akzeptiert und ignoriert** (`HA_FRAME_OPTIONS`); die Karte liest aus
  `grid_options` nur `rows` selbst (Abschnitt 12).
- Leere Editor-Felder (`undefined`, `""`, nur Leerraum) gelten als nicht gesetzt (`isCleared`).
- Spaltenwerte nutzen Bindestriche statt Doppelpunkt, weil YAML 1.1 `3:2` als Sexagesimalzahl liest (ADR 0008, Z-1).
- Fehlermeldungen sind deutsch (Code-Kommentar und ADR 0008, Z-1).
- Ohne neue Layout-Schlüssel ergibt die Normalisierung die Vorgaben; die Karte rendert dann denselben DOM-Pfad
  wie v0.4.1 (ADR 0008, Z-1 „Rückwärtskompatibilität“).

### Konfigurationsfehler zur Laufzeit

`setConfig` ruft `validateConfig`; bei einem Fehler setzt es den Ladetimer zurück und wirft weiter, HA zeigt
dann seine Fehlerkarte. Wechselt `entity`, setzt `setConfig` alle laufenden Starts, Sender, Auswahl und Dialoge
zurück (`roborock-card.ts`, `setConfig`).

### Vorbelegung und Registrierung

- `static getStubConfig(hass)`: erste Entität in `hass.entities` mit `vacuum.`-Präfix und `platform === "roborock"`,
  sonst `{}`.
- `window.customCards`-Eintrag mit `preview: true` (`index.ts`).
- `getCardSize()` liefert konstant `2`.

### Editor (ab v0.4.2)

ADR 0008, Z-2 ersetzt den früheren Formular-Editor (`getConfigForm`, ADR 0006 Entscheidung 2) durch ein eigenes
Element, weil `getConfigForm` nur ein statisches Schema kennt.

- `static getConfigElement()` erzeugt `roborock-card-editor` (`editor.ts`), das HAs `ha-form` mit
  `editorSchema(data)` rendert. Das Schema ist eine reine Funktion der Daten:
  - `entity` (Pflicht, Filter `integration: roborock`, `domain: vacuum`), `name`, `job_helper`
    (`input_text`), `cleaning_mode_helper` (`input_select`).
  - Aufklapper `entities`: je Rolle ein Entitätsselektor mit Filter `integration: roborock` und der Domäne der
    Rolle. Überschreibungen auf Entitäten anderer Integrationen sind nur per YAML möglich (ADR 0006,
    Inkrement 5).
  - Aufklapper „Layout“: vier Bereichs-Schalter (der letzte sichtbare ist `disabled`, Hilfetext
    „Mindestens ein Bereich muss sichtbar sein“), „Anordnung“, „Spaltenanteil“ nur bei `map_left`/`map_right`,
    „Höhe folgt Breite“, „Höchsthöhe Kartenbild“ nur bei eingeschalteter Option.
- Vorgaben (`layout: standard`, `column_ratio: 1-1`) werden im Formular gezeigt, aber erst geschrieben, wenn der
  Nutzer sie ändert.
- Eine ungültige Höchsthöhe erscheint als Feldfehler (`ha-form`-Eigenschaft `error`) und wird **nicht** per
  `config-changed` weitergegeben; alle anderen Änderungen gehen sofort an HA (Vorschau ohne Neuladen).
- Bei `standard`/`stacked` zeigt der Editor ein `ha-alert` zur festen Rasterhöhe (AC-284).
- Editor-Texte sind nur deutsch („by design“, Kommentar in `editor-schema.ts`).
- **[ungeprüft]** ADR 0008, Risiko 3 sieht vor, auf `customElements.whenDefined("ha-form")` zu warten. Im Code
  von `editor.ts` ist kein solches Warten vorhanden; das Element rendert `ha-form` direkt.

---

## 5. Entitätserkennung

Grundlage: ADR 0006, Entscheidung 2 (Option **2A**: `hass.entities`, `hass.devices`, `hass.states`, synchron
und live, ohne eigenen Websocket-Aufruf). Umgesetzt in `core/roles.ts` (`resolveRoles`), gespeist von
`ha/role-input.ts`.

### Algorithmus

1. **Anker** ist `config.entity`. Das Vacuum-Gerät ist `hass.entities[entity].device_id`.
2. **Dock-Gerät** (`findDock`): Identifier `["roborock", <duid> + "_dock"]`, wobei `<duid>` der zweite Wert des
   `roborock`-Identifiers des Vacuum-Geräts ist. Ohne Identifier (U-1, Nicht-Admin) gilt der Namensrückfall:
   genau ein Gerät mit Namen `"<Vacuum-Name> Dock"` und gemeinsamem Config-Entry; mehrdeutig → kein Dock.
3. **Kandidaten** sind nur Entitäten mit `platform === "roborock"` auf dem Vacuum- bzw. Dock-Gerät. Fremde
   Geräte werden nie betrachtet.
4. **Rolle** nach Domäne und `translation_key` (Tabelle `RULES`), Akku nach `device_class: battery`. Bei
   mehreren Treffern gewinnt die alphabetisch erste Entitäts-ID.
5. **Überschreibungen** (`config.entities`) gewinnen immer. Existiert die überschriebene Entität nicht in
   `hass.entities`, wird die Rolle `null` und landet in `invalid_overrides` (Bereich entfällt statt Absturz,
   AC-18).
6. **Kartenbilder**: alle `image`-Entitäten des Vacuum-Geräts (`map_images`); die Rolle `map_image` ist nur bei
   genau einem Bild direkt gesetzt, sonst wählt `core/map-image.ts` (Abschnitt 11).

### Rollentabelle (`core/roles.ts`, `RULES`)

| Rolle | Domäne | Schlüssel | Gerät |
|---|---|---|---|
| `status` | sensor | `status` | Vacuum |
| `battery` | sensor | `device_class: battery` | Vacuum |
| `error` | sensor | `vacuum_error` | Vacuum |
| `progress` | sensor | `clean_percent` | Vacuum |
| `current_room` | sensor | `current_room` | Vacuum |
| `selected_map` | select | `selected_map` | Vacuum |
| `map_image` | image | – | Vacuum |
| `cleaning_mode` | select | `cleaning_mode` | Vacuum |
| `mop_mode` | select | `mop_mode` | Vacuum |
| `mop_intensity` | select | `mop_intensity` | Vacuum |
| `dock_error` | sensor | `dock_error` | Dock |
| `dnd` | switch | `do_not_disturb` **[Annahme, laut Code-Kommentar nicht gegen die Integration geprüft]** | Vacuum |
| `last_clean_end` | sensor | `last_clean_end` | Vacuum |
| `dock_mop_drying` | switch | `mop_drying` | Dock, Rückfall Vacuum |
| `dock_mop_washing` | switch | `mop_washing` | Dock, Rückfall Vacuum |
| `dock_dust_emptying` | switch | `dust_emptying` | Dock, Rückfall Vacuum |
| `dock_child_lock` | switch | `child_lock` | Dock, Rückfall Vacuum |

Hinweise:

- ADR 0006 nennt für `status` zusätzlich den Q7-Schlüssel `q7_status`; die aktuelle Tabelle enthält nur `status`.
  Q7-Geräte werden damit nur per Überschreibung erkannt **[ungeprüft, kein Q7-Testgerät belegt]**.
- Die Wisch-Intensität nutzt `resolution.roles.mop_intensity ?? config.entities?.mop_intensity`: Eine
  Überschreibung wirkt auch ohne Registry-Eintrag (ADR 0006 X-9; `mopIntensityId` in `roborock-card.ts`).

### Rollen-Cache

`resolveRoles` ist rein, aber nicht gratis. Die Wurzel cacht das Ergebnis (`resolutionCache`) und rechnet neu,
wenn sich `hass.entities`, `hass.devices` oder die Konfiguration ändern **oder** der Zustand eines
Sensors ohne Rolle, dessen `device_class` noch unbekannt ist (`canBecomeBattery`), sich ändert. Grund: Ein solcher
Sensor kann später Akku werden. Die Funktion ist laut Kommentar an die Akku-Regel in `core/roles.ts` gekoppelt.

---

## 6. Datenfluss und Aktualisierung

### Weg eines `hass`-Updates

```mermaid
sequenceDiagram
  participant HA as HA Frontend
  participant Card as RoborockCard
  participant Core as core/*
  participant Ctl as Controller
  participant UI as ui/*

  HA->>Card: hass = neues Objekt
  Card->>Card: shouldUpdate(changed)
  alt keine relevante Entität geändert
    Card-->>HA: kein Render
  else relevant
    Card->>Core: resolveRoles (gecacht)
    Card->>Core: buildStatusViewModel, buildControls, buildMapViewModel …
    Card->>Ctl: sync(...) (ActionRunner, RoomsLoader, RunController, StrengthSender …)
    Ctl-->>Card: requestUpdate() bei eigener Änderung
    Card->>UI: render → renderStatusView(slots)
    Card->>Card: updated(): Breitenbeobachter, AutoColumn, Dialog, Fokus, FLIP
  end
```

### `shouldUpdate`

HA setzt `hass` bei jeder Zustandsänderung **irgendeiner** Entität neu. `shouldUpdate` (`roborock-card.ts`)
rendert nur, wenn

- die Konfiguration oder etwas anderes als `hass` sich geändert hat,
- `hass.entities`, `hass.devices`, `hass.language` oder `hass.formatEntityState` ein neues Objekt sind, oder
- der Zustand einer **beobachteten** Entität sich geändert hat: Anker und Status-Rollen, Karten-Select, Raum,
  Kartenbild(er), Reinigungsmodus, Wisch-Intensität, Standardmodus-Helfer, Endzeit-Sensor, Auftrags-Helfer und die
  Dock-Schalter.

Zusätzlich: Eine abgehängte Karte rendert nie (`!this.isConnected`); `connectedCallback` fordert danach ein
Update an. Vor der Prüfung bekommt der `DockSwitcher` den Verbindungszustand (`hass.connected`).

### `willUpdate`

Baut in fester Reihenfolge: Fokus- und Zeilenpositionen merken → Rollen → Status-Lesewerte → Ladetimer →
Status-View-Model → `ActionRunner.sync(vacuumState)` → `releaseUnansweredStart` → Kartenleiste und Bild →
Einstellungsbereich → Räume → Standardmodus → Stärken → `JobReadback.observe` → `RunController.sync` →
`releaseAliveStart` → Dock → Steuerung.

### Zustandshaltung

- **Unveränderliche Quelle:** `hass` (von HA gesetzt), `_config` (normalisiert).
- **Abgeleitete Modelle:** in Instanzfeldern der Wurzel (`viewModel`, `controls`, `mapModel`, `rooms` …), je
  Update neu berechnet.
- **Asynchroner Zustand:** in den Controllern (laufende Aufrufe, Zeitgeber, Ladezustände).
- **Persistenz:** nur der Auf/Zu-Zustand des Einstellungsbereichs (`localStorage`). Nichts wird in HA
  gespeichert außer dem Auftrag im optionalen Helfer.
- **Kein geteilter Zustand zwischen Kopien:** Auswahl, Wartezustand, Sender und `ActionRunner` sind
  Instanzfelder (ADR 0008, Z-8, AC-270).

### Verbindungszustand

- `hass.connected === false` unterdrückt das Senden von Saugstärke und Wisch-Intensität (stilles Verwerfen,
  ADR 0006 X-4) und das Schalten der Dock-Kacheln.
- Der `RunController` erkennt Lücken im Update-Strom über die Zeit zwischen zwei `sync`-Aufrufen (> 30 s) und
  schont danach 30 s lang die Uhrversatz-Schätzung (Abschnitt 8).
- **[ungeprüft]** U-7 (ADR 0006): Ob `hass.connected` eine unterbrochene Verbindung zuverlässig meldet, ist offen.
  Darüber hinaus wertet die Karte je Entität `unavailable`/`unknown` aus; eine eigene „offline“-Ansicht gibt es
  nicht.

---

## 7. Raumreinigung und Befehle

### Räume laden

- `RoomsLoader` (`rooms-loader.ts`) ruft `roborock.get_maps` (`ha/maps.ts`) **einmal je Schlüssel
  `<entity>|<Kartenzustand>`** auf, mit 20-s-Grenze; danach Fehlerzustand. Neu laden über die Taste; ein zweites
  Neu laden während eines laufenden ist wirkungslos. Nur die neueste Anfrage zählt (`run`-Zähler).
- Voraussetzungen (`updateRooms`): Flag `send_command`, Karte verbunden, und Bereich „Auftrag“ **oder**
  „Bedienung“ sichtbar (ADR 0008, Z-8: die Auftragsliste braucht die Raumnamen).
- `parseMaps` (`core/rooms.ts`) akzeptiert die Antwort unter dem Entitätsschlüssel oder direkt (U-4), liest
  `rooms` als Objekt mit Zeichenketten-IDs (G-1a), verwirft Räume ohne Namen oder mit nicht ganzzahliger ID.
- Zuordnung Karte ↔ Räume: `mapDisplayName` = Name oder `Map <flag>`; die ausgewählte Karte ist die einzige
  Karte oder diejenige, deren Name dem Select-Zustand entspricht (F-1). **[Annahme]** Der Mehrkartenfall ist am
  echten Gerät nicht geprüft (ADR 0006, G-1e).
- Ein unverfügbares Karten-Select behält die letzte gültige Karte. Ein Kartenwechsel verwirft die Auswahl und
  einen laufenden Raumstart (AC-40).

### Auswahl und Befehl

- Die Auswahl ist eine **Menge** von Segment-IDs (`RoomSelection`); `toggleRoom` fügt hinzu oder entfernt.
  Gesendet wird kanonisch aufsteigend, weil der Roboter nur die Menge auswertet und die Reihenfolge aus der App
  nimmt (ADR 0006, Nachtrag v0.3.1, B-1/N-3).
- Befehl (`buildSegmentCleanCall`):
  `vacuum.send_command` mit `command: "app_segment_clean"`, `params: [{ segments: [...], repeat: 1|2|3 }]`.
- `retainExisting` entfernt nach einem Neuladen Räume, die es nicht mehr gibt.

### Die eine Start-Taste (ADR 0006 X-1)

`buildStartButton` (`core/start-button.ts`) bildet Auswahl × Robotzustand auf Beschriftung und Absicht ab:

| Zustand | ohne Auswahl | mit Auswahl |
|---|---|---|
| `docked`, `idle` | „Alle Räume reinigen“ → `whole_home` | „Ausgewählte Räume reinigen (n)“ → `rooms` |
| `paused` | „Fortsetzen“ → `resume` | „Fortsetzen“ → `resume` mit Hinweis |
| `returning`, `error` | `plain` (`vacuum.start`) | gesperrt (`aria-disabled`) mit Hinweis |
| `cleaning` | nativ `disabled` | gesperrt mit Hinweis |
| unbekannt/`unavailable` | nativ `disabled` | gesperrt mit Hinweis |

Vorrang: Unerreichbar/Fehler > „bereits ausgelöst“ (Lebenszeichen) > „wartet“ (eingefrorene Beschriftung) > Matrix.
Ohne `START`-Flag gibt es keine Taste.

### Startablauf

```mermaid
sequenceDiagram
  participant U as Nutzer
  participant C as RoborockCard
  participant S as StrengthSender (Mopp)
  participant M as ModeStartRunner
  participant H as input_text (Helfer)
  participant A as ActionRunner
  participant R as RunController

  U->>C: onStart
  opt Wisch-Intensität wartet
    C->>S: flushNow (max. 5 s)
  end
  C->>C: dispatchStart(intent)
  alt intent = whole_home und Stopp-Dialog nötig
    C-->>U: Dialog „Ganze Reinigung starten“ / „Zum Dock“
  else rooms / whole_home
    C->>M: begin(Standardmodus)
    opt Modus muss gesetzt werden
      M->>M: select.select_option, warten bis Select = Modus (max. 10 s)
      M->>M: Roboter noch docked/idle? sonst Fehler „not_ready“
    end
    M->>C: launch
    opt job_helper konfiguriert und Text passt
      C->>H: input_text.set_value (Format 1)
      C->>C: abgebrochen? Roboter blockiert? → Helfer leeren
      C->>C: JobReadback 5 s (Hinweis bei Abweichung)
    end
    C->>A: trigger("start", 90 s)
    A->>A: send_command app_segment_clean bzw. vacuum.start
    alt Erfolg
      C->>R: launch(job | null, rooms, status_before)
    else Fehler
      C->>H: Helfer leeren (falls geschrieben und Roboter läuft nicht)
    end
  else resume / plain
    C->>A: trigger("start") → vacuum.start
  end
```

Wichtige Regeln (alle in `roborock-card.ts`):

- **Reihenfolge Helfer vor Befehl** (ADR 0006, Entscheidung 3): erst `set_value`, dann der Start. Ein
  fehlgeschlagener oder zu langer Helfer blockiert den Start nicht, sondern hinterlässt einen Hinweis
  (`job_not_shared`, `job_too_long`). Ausnahme: Ist der Roboter nach dem Schreiben nicht mehr startbereit
  (`startBlockReason`), startet nichts und der Helfer wird geleert.
- **Laufnummern statt Abbruch-Tokens:** `runSeq`, `startRun`, `wholeHomeRun`, `jobWriter`. Jeder Kartenwechsel,
  Entitätswechsel oder ein Abhängen (`invalidateStart`) erhöht die Nummer; späte Antworten älterer Starts ändern
  dann nichts (`abandoned`).
- **Sperren:** `startLocked` (Mopp-Flush, Modusschritt, Helfer schreiben, Raumstart, Steuerstart läuft) sperrt
  beide Startwege. `actionsLocked` sperrt Pause/Stopp/Zum Dock nur, solange ein Start vorbereitet wird **und**
  der Roboter noch nicht `cleaning`/`paused` meldet (AC-124, AC-127).
- **Unbeantworteter Start** (`releaseUnansweredStart`): Meldet der Roboter einen Lauf und verlässt ihn wieder,
  während der Startaufruf noch nicht zurückkam, werden die Sperren gelöst und der Aufruf ungültig. Eine
  Wiederverbindungslücke (`unavailable`/`unknown`) zählt nicht als Verlassen.
- **Lebenszeichen** (`releaseAliveStart`, ADR 0006 Y-1): Meldet der Status-Sensor nach dem Auslösen
  `washing_the_mop` oder `emptying_the_bin`, endet das Warten der Taste, und Pause/Stopp/Zum Dock sind aktiv,
  obwohl das Vacuum noch `docked` meldet.
- **Startfrist der Taste:** `START_TIMEOUT_MS = 90 000` im `ActionRunner`; übrige Aktionen 20 s
  (`ACTION_TIMEOUT_MS`). Danach zeigt die Steuerung „reagiert nicht“ (`timedOut`).
- **Wiederholungen** wirken nur beim Raumstart; „Ganzes Haus“ sendet `vacuum.start` und schreibt `repeat: 1`
  (README, „Grenzen ab v0.4.0“).

### „Ganzes Haus“

Start ohne Auswahl im Zustand `docked`/`idle` (ADR 0006, Nachtrag W-3): Der Plan enthält alle Räume der
ausgewählten Karte mit Kennzeichen `h` und wird geteilt, dann folgt `vacuum.start`. Ohne geladene Räume oder
ohne Helfer startet die Karte trotzdem, der Lauf läuft dann ohne Plan (`launch(null, [])`).

### Stopp-Dialog (ADR 0006, F-8, AC-119)

Nach einem **gestoppten Raumlauf** (`vacuum = idle`, Phase `aborted`, Plan vorhanden, kein Ganz-Haus-Plan)
öffnet „Start“ einen nativen `<dialog>` (`ui/stop-dialog-view.ts`, `showModal`, Anfangsfokus „Zum Dock“) statt
sofort zu starten, weil `vacuum.start` keine Raumreinigung fortsetzt, sondern eine ganze Reinigung beginnt (G-3e).
Aktionen: „Ganze Reinigung starten“ (`startWholeHome`), „Zum Dock“ (`return_to_base`); Escape/Schließen löst
nichts aus. Der Dialog wird nur mit sichtbarem Bereich „Bedienung“ gerendert und schließt, sobald der Roboter
`idle` verlässt.

---

## 8. Lauf-Erkennung

Ziel: Den Fortschritt je Raum eines Laufs auf jedem Gerät gleich anzeigen (AC-67), auch nach Neuladen, ohne
Server-Komponente. Bausteine: reiner Reducer (`core/run-reducer.ts`) und `RunController` (`run-controller.ts`).

### Reducer-Vertrag (Kopfkommentar `run-reducer.ts`)

- `reduce(state, event)` ist rein und deterministisch, wirft nie, mutiert nie; `RunState` ist serialisierbar.
- Zeit kommt nur über `event.at` (Sekunden, HA-Serveruhr). Es gibt keinen Timer im Reducer;
  `nextDeadline(state)` nennt, wann ein `clock`-Ereignis nötig ist.
- `selectRunView(state)` liefert die Ansicht (`RunView`): `phase`, `rows`, `done_count`, `total`, `current`,
  `passing`, `notice`, `error`, `waiting`, `started_at`, `whole_home`, `start_sign`, `start_alive`.

### Ereignisse

| Typ | Quelle | Bedeutung |
|---|---|---|
| `vacuum` | Vacuum-Zustand | `docked`, `idle`, `cleaning`, `paused`, `returning`, `error`; `unavailable`/`unknown` werden übersprungen (AC-142). |
| `room` | Sensor „Aktueller Raum“ | Raumname; `null`, `""`, `unknown`, `unavailable` = kein Raum. |
| `status` | Status-Sensor | z. B. `segment_cleaning`, `cleaning`, `washing_the_mop`. |
| `error` | Fehler-Sensor | `none` = kein Fehler; sonst im Lauf gemerkt (F-7). |
| `plan` | Auftrags-Helfer + Karten-Select + Räume | Dekodierter Auftrag, Karten-Flag, Raumliste. |
| `launch` | eigener erfolgreicher Startaufruf | Plan der eigenen Karte und Statuswert beim Antippen. |
| `clock` | Zeitgeber des Controllers | lässt Fristen ablaufen. |

Gleiche Zeitstempel werden sortiert: `plan`, `vacuum`, `room`, `status`, `error`, `clock`, `launch`
(`sortEvents`, `RANK` in `run-controller.ts`).

### Phasen

```mermaid
stateDiagram-v2
  [*] --> none
  none --> starting: launch (eigener Start)
  completed --> starting: launch
  aborted --> starting: launch
  ended --> starting: launch
  starting --> none: Frist abgelaufen (vorherige Ansicht kehrt zurück)
  none --> running: vacuum docked/idle → cleaning
  starting --> running: vacuum docked/idle → cleaning
  completed --> running: neuer Laufbeginn
  aborted --> running: neuer Laufbeginn
  ended --> running: neuer Laufbeginn
  running --> paused: paused
  paused --> running: cleaning
  paused --> running: returning (Pause endet)
  running --> completed: returning → docked, kein offener Planraum
  running --> ended: returning → docked ohne Plan, oder Ganz-Haus mit nie gemeldeten Räumen
  running --> aborted: idle, docked ohne returning, oder offene Planräume
  paused --> aborted: idle / docked
```

Erläuterungen zum Diagramm (Code `onVacuum`, `finish`, `selectRunView`):

- **Laufbeginn nur am Übergang** `docked`/`idle` → `cleaning`. `error` beendet den Lauf nicht (folgt am Gerät nach
  ca. 1 s `paused`, G-3e).
- **`starting`** (ADR 0006 V-1) überdeckt die bisherige Ansicht nach einem eigenen erfolgreichen Startaufruf, bis
  der Lauf beginnt oder die Startfrist abläuft. Läuft schon ein Lauf, ändert `launch` nichts.
- **Ende** (`finish`, einzige Stelle des Endergebnisses): `returned` = `docked` nach `returning`.
  - Mit Plan: keine weiteren offenen Räume → `completed` (laufender Raum wird `done`); sonst `aborted` (laufender
    Raum wird wieder `open`).
  - Ganz-Haus-Plan, reguläres Ende, aber nie gemeldete Räume → `ended`, diese Räume `unreported` (W-4, v0.3.4).
  - Ohne Plan: reguläres Ende → `ended`, sonst `aborted` (AC-153).
- `paused` ist ein Flag des Laufs; `returning` beendet die Pause.

### Plan-Zuordnung (`buildPlan`)

Ein Plan gehört zum Lauf, wenn

1. der Auftrag gültig ist und `job.map_flag` dem Flag der ausgewählten Karte entspricht,
2. jede Segment-ID in der Raumliste vorkommt,
3. `−30 s ≤ Laufbeginn − job.started_at ≤ 120 s`,
4. kein anderer Laufbeginn in `[job.started_at − 30 s, Laufbeginn)` liegt, und
5. bei einem **Raumplan** der Status-Sensor nicht seit Planbeginn `cleaning` (Ganzreinigung) gemeldet hat
   (F-8). Für Ganz-Haus-Pläne entfällt 5, weil `vacuum.start` genau diesen Status erzeugt (W-2).

Sonst gilt der **Rückfall ohne Plan** (Fremdstart über App, Taste oder Automation, veralteter Plan; AC-78). Ein
**später Plan** (Helfer trifft nach dem Laufbeginn ein) wird gegen den Laufbeginn geprüft und die bis dahin
gemeldeten Räume werden nachgespielt (`adoptLatePlan`, AC-141).

### Status je Raum

- Der Plan ist eine Menge; die Zeilen folgen der Raumliste (`openRows`).
- Eine Meldung eines Planraums macht ihn sofort `running`; der vorher laufende wird `done`. Ein erledigter Raum,
  der erneut gemeldet wird, läuft wieder (Variante B, N-2). Während eines aktiven Laufs kehrt keine Zeile zu
  `open` zurück; `open` heißt „nie besucht“.
- Meldungen außerhalb des Plans sind Durchfahrten (`passing`). Gleichnamige Räume: laufender, sonst erster
  offener, sonst erster erledigter (AC-140).
- **Vorwert** (V-2, AC-146): Der Raumwert beim Laufbeginn zählt erst, wenn der Sensor wechselt, oder nach
  `PRIOR_GRACE_SECONDS = 85` s im Zustand `cleaning` (Pause, Fehler und `returning` halten die Uhr an). Bis zur
  ersten echten Meldung ist der Lauf `waiting`.
- **Anzeigereihenfolge:** `running`, `open`/`unreported`, `done`, stabil in Raumlisten-Reihenfolge; im Ergebnis
  eines Ganz-Haus-Plans zuerst `done` (`rowsOf`, AC-150, AC-179).
- **Fehlertext:** nur sichtbar im Vacuum-Zustand `error` oder `paused`; wird gelöscht, wenn das Vacuum diese
  verlässt, und ist nach Laufende nie sichtbar (AC-120). Die Wurzel zeigt ihn im Banner mit „Unterbrochen“.

### Startfrist und Lebenszeichen (ADR 0006 V-1, Y-1)

- `START_GRACE_SECONDS = 90`: so lange zeigt `starting` nach dem eigenen Start, bzw. 90 s nach dem Ende des letzten
  Lebenszeichens.
- `START_MAX_SECONDS = 600`: Obergrenze ab Auslösen, solange ein Lebenszeichen anliegt.
- Lebenszeichen werden über **Reihenfolge und Ausgangswert** erkannt, nicht über Zeitstempel: Der Statuswert beim
  Antippen (`status_before`) wird mitgegeben; nur ein Wechsel **auf** `washing_the_mop`/`emptying_the_bin`
  zählt; ein Wert, der schon vor dem Antippen anlag, zählt nicht (AC-227).

### RunController

```mermaid
flowchart TD
  sync["sync(hass, sources) bei jedem Update"] --> key{"Rollen-IDs geändert?"}
  key -- ja --> restart["reset + load(): eine Verlaufsabfrage"]
  key -- nein --> loading{"Verlauf lädt noch?"}
  loading -- ja --> buffer["Live-Ereignisse puffern"]
  loading -- nein --> follow["Live-Ereignisse + Plan-Ereignis in den Reducer"]
  restart --> hist["history_during_period(vacuum, room, status, error)"]
  hist -- Fehler / keine Zeilen --> fallback["Rückfall: Laufbeginn aus Live-Zustand synthetisieren, kein Plan (AC-80)"]
  hist -- ok --> replay["Replay: Verlauf + Puffer + Plan + eigener Launch, sortiert, frischer Reducer"]
  replay --> widen{"Vacuum aktiv, aber kein Laufbeginn gefunden?"}
  widen -- ja, einmal --> hist6["Fenster um 6 h erweitern"] --> hist
  widen -- nein --> ready["history = ready"]
  follow --> commit["commit: Timer auf nextDeadline, requestUpdate bei geänderter Ansicht"]
  ready --> commit
  fallback --> commit
```

Details (Klassenkommentar und Methoden in `run-controller.ts`):

- **Verlaufsfenster:** Beginn 60 s vor `min(Planbeginn aus Helfer, last_changed des Vacuum)`, ohne obere Grenze;
  einmalige Erweiterung um 6 h nur, wenn das Vacuum aktiv ist und kein Laufbeginn gefunden wurde. Abgefragt
  werden Vacuum, Raum, Status und Fehler (ADR 0006 nennt ursprünglich nur Vacuum und Raum; F-7 und Y-1 haben
  Fehler und Status ergänzt). Lesbar ist der Verlauf nur, wenn Vacuum und Raum Zeilen haben.
- **Zeitbasis:** `last_changed` (HA-Serveruhr), Verlauf `lc ?? lu` (`ha/history.ts`).
- **Live-Ereignisse:** je Rolle `state@last_changed`; ein anderer Stempel ist eine Änderung.
- **Plan-Ereignis:** nur, wenn sich Helfertext, Karten-Flag oder Raumliste ändern (Signatur). Ein unlesbarer
  Helfer (`unavailable`/`unknown`) behält den letzten Text.
- **Warten auf Räume:** Ist der Verlauf vor `get_maps` fertig, kann der Plan nicht gebaut werden. Die Zeilen werden
  gemerkt und das Replay wiederholt, sobald die Räume da sind (höchstens 500 gepufferte Live-Ereignisse).
- **Eigener Start** (`launch`): mit korrigierter Serverzeit datiert und im Speicher gehalten, weil der Verlauf ihn
  nicht enthält; nach einem Replay wird er erneut eingespeist und verworfen, sobald ein Lauf begann, die
  Obergrenze ablief oder die Phase nicht mehr `starting` ist.
- **Versteckte Ergebnisse:** Ein im Verlauf gefundener, beendeter Lauf ohne Planzeilen wird nicht angezeigt (Phase
  bleibt `none`); live verfolgte Läufe bleiben sichtbar (AC-155).
- **Uhrversatz:** Browser- minus Serveruhr wird aus dem Alter der Zustände geschätzt. Browser nach: kleinstes Alter
  aller Zustände ab −15 s. Browser vor: nur Live-Änderungen zählen, ab 80 s; dazwischen keine Korrektur. Nach
  Lücken im Update-Strom (> 30 s) zählen Live-Alter 30 s lang nicht. Rücksetzen bei Entitätswechsel und Wiederverbinden.
- **Ein Zeitgeber:** auf `nextDeadline` (Server- in Browserzeit umgerechnet); kein periodisches Abfragen.
- **`stale`:** wahr, solange Vacuum, Raum oder Helfer `unavailable` sind (AC-83).

### Grenzen der Lauf-Erkennung

Aus Code, ADR 0006 (Nachtrag v0.3.1, B-1 bis B-3) und README „Bekannte Grenzen“:

- **Erkennung nur am Übergang:** Ein Lauf existiert nur, wenn ein Wechsel `docked`/`idle` → `cleaning` im Verlauf
  oder live gesehen wird. Lädt der Verlauf nicht, synthetisiert der Rückfall einen Laufbeginn aus dem
  Live-Zustand ohne Plan.
- **Raumsensor als Stichprobe:** Er ändert sich nur im Takt der Kartenabrufe (ca. 34–42 s, B-2). Kurze Aufenthalte
  können fehlen; Durchfahrten können Planräume vorzeitig als besucht markieren.
- **Kein Endesignal in HA** (B-3): Ein Abbruch im letzten Raum sieht wie ein reguläres Ende aus („Zum Dock“ im
  letzten Planraum wirkt wie Abschluss, F-9).
- **Reihenfolge:** Die Karte kennt die Reihenfolge der App nicht und zeigt keine.
- **Uhrversatz 15–80 s vor** bleibt unkorrigiert; die Vorwert-Frist läuft dann live zu früh ab.
- Fremdstarts und „Fortsetzen“ bleiben ohne Plan; Restrisiko: Raumstart in der App innerhalb von 120 s nach einem
  eigenen Ganz-Haus-Auftrag kann dem alten Plan zugeordnet werden.
- Der Wartezustand geht beim Neuladen innerhalb der Startfrist verloren.
- Moppwäsche mitten im Lauf meldet `docked` (ADR 0006, Risiko 8); seit v0.4.3 fängt die Unterbrechung das ab
  (siehe „Unterbrechung und Fenster“, ADR 0010). Eine Wäsche länger als 360 s beendet den Lauf zu früh.

### Unterbrechung und Fenster (ADR 0010 AF-2, AF-6 bis AF-8)

Ein `docked` auf einem aktiven Lauf beendet ihn nicht, sondern setzt `Run.suspended = { since, returned }`
(`returned` = Vorgänger war `returning`). Zeilen, Plan und Laufbeginn bleiben stehen; Raummeldungen
aktualisieren nur den Sensorwert (AC-330).

```mermaid
stateDiagram-v2
  running --> suspended: docked (Fenster ab since)
  suspended --> running: cleaning innerhalb 360 s (resumed)
  suspended --> completed: Fenster abgelaufen, returning → docked, keine offenen Räume
  suspended --> aborted: Fenster abgelaufen, sonst
  suspended --> aborted: launch / neuer Plan (AF-7) oder card_end (Wertung des ersten docked, ggf. completed)
  running --> completed: returning + Status returning_home → docked (sofort, kein Fenster)
```

- **Fenster:** `resumeDeadline` = `since + RESUME_WINDOW_SECONDS`; `nextDeadline` meldet es, das Ende wird vor
  dem nächsten Ereignis gewertet (Vacuum-Ereignis strikt nach dem Ende, jedes andere ab dem Ende).
  Die Wertung ist die des ersten `docked` (`returned`).
- **Heimfahrt-Ende (AF-8):** Meldet der Status während `returning` den Wert `returning_home` (`home_at ≥ R − 1`,
  danach kein anderer Statuswert vor `D − 1`), endet der Lauf mit dem folgenden `docked` (`D`) sofort; kommt das
  `docked` zuerst, beendet ein `returning_home` innerhalb von `SAME_TIME_SECONDS` die eben begonnene
  Unterbrechung. `RunView.ended_at` = `D`. Ein solches Ende ersetzt das Ergebnis nicht, wenn der Folgelauf keinen
  Plan erhält (`Machine.held`).
- **Toleranz:** Der Controller prüft live, ob `docked` höchstens `RESUME_WINDOW_SECONDS + 5 s` zurückliegt
  (`RESUME_TOLERANCE_SECONDS`), und legt den Frist-Tick um 5 s nach, damit ein spät eintreffendes `cleaning`
  noch fortsetzt.
- **Ende aus der Karte (AF-6):** Nach erfolgreichem „Stopp“/„Zum Dock“ speist der Controller `card_end` ein:
  eine Unterbrechung endet sofort, ein aktiver Lauf mit dem nächsten `docked`/`idle`. Andere Geräte kennen das
  Ereignis nicht und sehen das Ende erst nach dem Fenster.
- **Neuer Start in der Unterbrechung (AC-341):** Eigener `launch` beendet die Unterbrechung sofort (E-5); ein
  `plan`-Ereignis tut es nur für einen neuen Auftrag (AF-7, siehe Plan-Zuordnung).
- **Hinweis (AC-329, AC-343):** `RunView.interruption` zeigt bei `docked` einen Text aus `DOCK_NOTE_STATUSES`
  bzw. `AFTER_RUN_NOTE_STATUSES` (de „Wäscht Mopp“, „Leert Behälter“, „Lädt“, „An der Station“), nie den Rohwert.

| Konstante | Wert | Wirkung |
|---|---|---|
| `MAX_PLAN_AGE_SECONDS` | 600 | Höchstalter des Auftrags zum Laufbeginn (Planalter) |
| `MAX_PLAN_LEAD_SECONDS` | 30 | Vorlauf: Auftrag darf bis 30 s nach dem Laufbeginn angelegt sein |
| `RESUME_WINDOW_SECONDS` | 360 | Fortsetzungsfenster ab dem ersten `docked` |
| `RESUME_TOLERANCE_SECONDS` | 5 | Toleranz des Live-Timers (Controller) |
| `SAME_TIME_SECONDS` | 1 | gleiche Sekunde bei Vacuum/Status |
| `MODE_SETTLE_SECONDS` | 0 | Einfrierzeit des Reinigungsmodus beim Laufbeginn |

### Plan-Zuordnung in der Unterbrechung (AF-7)

Ein `plan`-Ereignis mit Auftrag beendet eine Unterbrechung nur, wenn alle vier Bedingungen gelten: (1) ein Lauf
ist aktiv, (2) er ist unterbrochen, (3) `job.started_at ≥ suspended.since − 30 s`, (4)
`job.started_at > Laufbeginn + 30 s`. Sonst ist es eine Wiederholung des alten Auftrags oder ein später Plan
(AC-141). Live und im Replay entscheidet dieselbe Funktion.

## 8a. Reinigungsmodus am Auftrag (ADR 0009, v0.4.3)

- **Rollen:** Reinigungsmodus (`cleaning_mode`), Wisch-Modus (`mop_mode`, `translation_key` `mop_mode`),
  Wisch-Intensität (`mop_intensity`) als `select`, dazu das Attribut `fan_speed` der Vacuum-Entität. Overrides
  für `mop_intensity` und `mop_mode` gelten auch ohne Registry-Eintrag (`OVERRIDE_WITHOUT_REGISTRY`).
- **Ereignis `mode`** (`part`, `value`): aktualisiert den letzten Wert je Teil (`modeNow`). Der Reducer ignoriert
  `at` bei `mode` und arbeitet reihenfolgebasiert.
- **Schnappschuss und Einfrierregel:** Beim Laufbeginn (Einfrierzeit `MODE_SETTLE_SECONDS = 0`) übernimmt der Lauf
  die Werte, behält sie bis zum nächsten Lauf (auch im Ergebnis), und spätere Meldungen ändern sie nicht.
  `unavailable`/`unknown` zum Zeitpunkt zählt als „nicht ermittelbar“ (null). `starting` und `none` haben keinen
  Modus. Der Reducer verfolgt den Modus unabhängig von `show_job_mode`.
- **Verlauf:** Die drei Selects laufen in der bestehenden Verlaufsabfrage mit; `fan_speed` kommt aus einem
  parallelen Abruf (`loadAttributeHistory`, nur Vacuum, mit Attributen). Scheitert er, fehlt nur die Saugstärke.
  Live entsteht ein `fan_speed`-Ereignis nur bei Wertänderung (Stempel `last_updated`); fehlt das Attribut,
  bleibt der ältere Wert.
- **Rückfall ohne lesbaren Verlauf:** Werte zählen nur, wenn das Vacuum `cleaning` meldet; sonst sind alle Teile
  null. Ohne jede Modus-Rolle gibt es weder Attributabruf noch `fan_speed`-Erfassung.
- **Rang:** `RANK` sortiert bei gleichem Stempel `mode` vor `vacuum` (auch im Replay). Live zählt ein später
  eintreffendes Ereignis gleichen Stempels erst für den nächsten Lauf.
- **Darstellung:** `runModeLine` (`core/run-mode.ts`) erzeugt `{ text, spoken }` (`ui/run-list-view.ts`):
  `<p class="job-mode">` direkt hinter `.job-head`, sichtbarer Text `aria-hidden`, Vorlesetext
  `.visually-hidden`, außerhalb der Live-Region, umbrechend, ohne Animation. Unter 320 px Containerbreite
  ausgeblendet. Die Option `show_job_mode` wirkt nur auf das Rendern. Bei Option an und erwarteter Zeile
  (`expectsModeLine`) reserviert das Skelett `job-skeleton-mode` die Höhe. `<p class="job-note">` trägt die
  Hinweiszeile der Unterbrechung bzw. die Reserve im Ergebnis (leer, solange der Roboter andockt).

---

## 9. Auftrags-Helfer

Grundlage: ADR 0006, Entscheidung 3 (Option **3A**), Nachträge F-5, N-3, W-1. Code: `core/job-codec.ts`.

### Format 1

```
1|<map_flag>|<started_at>|<repeat>|<id>,<id>,…[|h]
```

- `map_flag`: Flag der Karte; `started_at`: ganze Sekunden seit Epoche (Browseruhr beim Start);
  `repeat`: 1–3; IDs als Menge, kanonisch aufsteigend ohne Duplikate (`canonicalSegments`).
- Optionales sechstes Feld `h` kennzeichnet einen Ganz-Haus-Plan (W-1). Ältere Karten (v0.3.0–v0.3.2) lesen ihn
  als ungültig und zeigen den Rückfall ohne Absturz (README).
- Keine Raumnamen im Helfer: Der Betrachter löst Namen über `get_maps` auf (Datensparsamkeit, Länge).
- **Strenge Dekodierung** (`decodeJob`): falsche Version, Feldanzahl, Zahlen mit führenden Nullen, leere Liste
  oder Repeat außerhalb 1–3 ergeben `null` und damit den Rückfall; wirft nie.

### Länge

- Grenze `jobHelperLimit(max) = min(attributes.max ?? 100, 255)`; unbrauchbares `max` zählt als 100.
- HA verwirft zu lange Werte **stumm** (G-3f): Deshalb prüft die Karte vor dem Schreiben selbst
  (`checkJobLength`) und schreibt bei Überlänge nicht, startet aber trotzdem mit Hinweis „Helfer zu kurz“.
- Nach dem Schreiben liest `JobReadback` 5 s lang zurück; stimmt der Helferwert nicht, erscheint
  „Auftrag konnte nicht geteilt werden“. Das Rücklesen verzögert den Start nie.

### Teilen über Geräte

- Jede Kopie der Karte, auf jedem Gerät, liest Plan (Helfer), Verlauf und Live-Ereignisse aus HA und Raumnamen aus
  `get_maps`. Gleiche Eingaben ergeben im reinen Reducer gleiche Ausgaben (AC-67); ein Zustand der startenden
  Kopie wird nicht gebraucht (ADR 0008, Z-8, AC-271).
- Gleichzeitige Starts: Es gilt der zuletzt geschriebene Plan.
- Fehlgeschlagener Start: Die Karte leert den Helfer (best effort), sofern sie für diesen Start geschrieben hat und
  der Roboter keinen Lauf meldet, damit ein Fremdstart innerhalb der Toleranz den Plan nicht übernimmt (F-6).
- Einrichtung: einmal einen `input_text`-Helfer anlegen, `max` auf 255 empfohlen (Editor-Hilfetext).
- Erweiterungspunkt: Formatversion 2 (z. B. Reinigungsmodus oder Sequenzen); Version 1 bleibt lesbar (ADR 0006).

---

## 10. Einstellungen und Dock

### Standard-Reinigungsmodus (ADR 0006, Entscheidung 7)

Das Select „Reinigungsmodus“ springt am Gerät nach jedem Lauf auf `vac_and_mop` zurück (G-2). Mit einem
optionalen `input_select`-Helfer (`cleaning_mode_helper`) setzt die Karte den Modus vor jedem Raum- und
Ganz-Haus-Start:

- `resolveDefaultMode` (`core/default-mode.ts`): kein Helfer → `none`; Helfer fehlt/unverfügbar → `fallback`
  (Start ohne Moduswechsel); Select unverfügbar oder Helferwert keine Option → `blocked` (Start unterbleibt, Meldung);
  sonst `ready` mit `set_needed`.
- `ModeStartRunner`: `select.select_option`, warten bis das Select den Modus zeigt (max. 10 s), Roboter muss dann
  noch `docked`/`idle` sein (sonst `not_ready`). „Fortsetzen“ und `plain` berühren den Modus nicht (AC-116).
- Der Modus-Wähler im Einstellungsbereich schreibt den **Helfer** (`input_select.select_option`), nicht das Gerät.

### Saugstärke und Wisch-Intensität (ADR 0006 X-2 bis X-4, Y-2)

- Saugstärke aus den Vacuum-Attributen `fan_speed`/`fan_speed_list` (nur mit Flag `fan_speed`), gesetzt über
  `vacuum.set_fan_speed`. Wisch-Intensität aus dem Select der Rolle `mop_intensity`, gesetzt über
  `select.select_option`.
- Pseudo-Werte `off`, `smart_mode`, `custom` bekommen kein Segment (`PSEUDO_STRENGTH_OPTIONS`). Bekannte Werte
  haben de/en-Beschriftungen in `core/strengths.ts`, unbekannte werden lesbar gemacht.
- **Maßgeblicher Modus** (`governingMode`): im Lauf das Select, sonst der gültige Standard aus dem Helfer, sonst das
  Select. `vacuum` zeigt nur Saugstärke, `mop` nur Wisch-Intensität, alles andere beide.
- **Sperren** (`strengthLock`, Vorrang Modus > unverfügbar > Lauf): In `custom` und `smart_mode` sind beide gesperrt.
  Die Wisch-Intensität ist **im Lauf gesperrt** (Lauf = Vacuum `cleaning`/`paused`/`returning` oder erwarteter
  eigener Start, AC-228); die Saugstärke bleibt im Lauf einstellbar (AC-231).
- **Entprellung** (`StrengthSender`): Der gewählte Wert erscheint sofort, wird 1 s nach der letzten Wahl gesendet
  und nach Rückkehr des Aufrufs durch den Gerätewert ersetzt. Schließen des Bereichs und Ausblenden der Wahl
  senden sofort; ein Wechsel der Mopp-Entität verwirft einen wartenden Wert. Abhängen sendet still.
- **Vor dem Start** (AC-230): Wartet eine Wisch-Intensität, sendet `onStart` sie zuerst (`flushNow`) und startet
  nach Rückkehr oder spätestens nach 5 s.
- Fokus: Verschwindet eine Wahl mit Fokus durch einen Moduswechsel, geht der Fokus auf das Modus-Select bzw. den
  Aufklapper (AC-209).
- Bedienung als Segmentwahl (`ui/segmented-choice.ts`): `role="radiogroup"`/`role="radio"`, Pfeiltasten.

### Einstellungsbereich

Aufklappbar, Zustand je Vacuum in `localStorage` (`SettingsDisclosure`, `settings-disclosure-store.ts`); zugeklappt
zeigt er eine Zusammenfassung (`core/settings-summary.ts`). Er enthält Wiederholungen, Modus, Saugstärke und
Wisch-Intensität und ist während eines wartenden Starts gesperrt.

### Dock (ADR 0006 Y-3)

- Vier Switch-Rollen: Mopp-Trocknung, Moppwäsche, Staubentleerung, Kindersicherung (`core/dock.ts`); gesucht auf dem
  Dock-Gerät mit Rückfall auf das Vacuum-Gerät (`roles.ts`). Eine Kachel gibt es nur, wenn die Entität in
  `hass.states` existiert; ohne Kachel kein Bereich.
- `DockSwitcher`: `switch.turn_on`/`turn_off`, keine optimistische Anzeige (A-7), `pending` und `failed` je Rolle,
  kein Senden bei `hass.connected === false` oder Zustand ungleich `on`/`off`. Ein Konfigurationswechsel setzt ihn
  zurück; späte Antworten älterer Generationen werden verworfen.
- Kacheln sind gesperrt, wenn der Roboter unerreichbar ist oder die Entität unverfügbar; es gibt **keine**
  Lauf-Sperren.
- Darstellung: `role="switch"` mit `aria-checked` (`ui/dock-view.ts`).
- **[ungeprüft am fremden Gerät]** Die `translation_key`s der Dock-Schalter sind gegen HA Core geprüft, beobachtet aber
  nur am Referenzgerät (README, „Grenzen ab v0.4.1“).

---

## 11. Kartenbild und Zuschnitt

### Bildwahl und Laden

- Bildkandidaten sind alle Image-Entitäten des Vacuum-Geräts. `chooseMapImage` (`core/map-image.ts`):
  Überschreibung `map_image` → einziges Bild → Name gleich Kartenname → Name endet auf `" " + Kartenname` → sonst das
  erste nach Entitäts-ID mit `ambiguous` (Hinweis „Bild nicht eindeutig“). Eine konfigurierte, aber ungültige
  Überschreibung ergibt kein Bild.
- `buildMapViewModel`: `entity_picture` (relative URL mit Token) plus Cache-Buster aus Zustand und `last_updated`.
  Zustände `loading`, `ready`, `empty`, `unavailable`, `error`.
- Ein Folgebild (neue URL) behält das geladene Bild sichtbar, bis das neue fertig ist (der Browser tauscht erst nach
  vollständigem Laden). Nach Fehler oder ohne Bild beginnt alles neu (`updateMap`).
- **Kein Bildabruf ohne Bereich „Karte“:** `renderMap` wird dann nicht in die Ansicht gegeben; `setConfig` setzt den
  Bildzustand zurück (ADR 0008, Z-8, AC-267).

### Zuschnitt (ADR 0007)

```mermaid
flowchart LR
  img["&lt;img&gt; load"] --> read["readAlpha (Hilfs-Canvas, ggf. verkleinert)"]
  read --> core["coreBounds (Alpha-Profil, Ausläufer kappen)"]
  core --> crop["cropFromBounds (+2 % Rand)"]
  crop --> frame["nextFrame (Schwelle 10 %, Kartenwechsel)"]
  frame --> css["--rc-crop-*, --rc-frame-ratio an .map"]
```

- **Berechnung** (Entscheidung 1A): synchron im `load`-Handler auf dem bereits geladenen `<img>`; keine zweite
  Anfrage. `readAlpha` zeichnet auf ein wiederverwendetes Hilfs-Canvas und leert es danach; alle Fehler
  (kein Kontext, tainted Canvas, Größe 0) ergeben `null` → Rückfall auf das volle Bild ohne Meldung.
- **Abtasten:** bis `MAX_SAMPLE_PIXELS = 4 000 000` voll, darüber mit ganzzahligem Faktor verkleinert.
- **Ausläufer** (Nachträge v0.2.3/v0.2.4): `coreBounds` entfernt dünne Linien am Rand. Im Code gelten die Werte des
  Nachtrags v0.2.4: Linie ist dünn unter **10 %** der Höchstfüllung (`SPUR_THRESHOLD = 10`), Kappung **20 %** je
  Seite (`SPUR_CAP = 20`), Kern muss mindestens **20 %** der Inhaltsfläche haben (`MIN_CORE_AREA = 5`, als Kehrwert).
  Die Konstanten sind als Kehrwert bzw. Prozent kodiert, nicht als Anteil wie im ursprünglichen Entscheidungstext.
- **Ausschnitt:** Inhalts- bzw. Kernbereich plus 2 % Rand (`CROP_MARGIN`), auf das Bild begrenzt; Ergebnis als
  Anteile `x, y, w, h` und Verhältnis `r`.
- **Darstellung** (Entscheidung 2B): reines CSS. `.map` wird mit Bild zum Größen-Container
  (`container-type: size`), das `<img>` wird über `cqw`/`cqh` skaliert und verschoben (physisches `left`, damit RTL
  nicht spiegelt). Kein `object-view-box` (Safari/Firefox fehlen).
- **Zustand** (`nextFrame`, Entscheidung 3A): `ratio` (begrenzt 1/2…2/1), `raw` (unbegrenzt, ab v0.4.2) und
  `imageKey`. Ein Folgebild ändert das Verhältnis nur bei mehr als 10 % Abweichung; ein anderes Bild setzt ohne
  Schwelle. Leer, Fehler, nicht verfügbar → Reset.
- Im Code ist `imageKey = "<Bild-Entität>|<Kartenzustand>"` (`onMapLoad`). ADR 0007 nannte nur die Entitäts-ID;
  durch den Kartenzustand gilt ein Kartenwechsel auch bei festgelegtem `map_image` als neues Bild.
- Kein Übergang auf `aspect-ratio`, Höhe oder Crop-Werte (AC-101).

### Rahmenmodi und Bildhöhe (ADR 0008, Z-5)

`frameMode` (`core/layout.ts`) wählt mit Vorrang:

| Modus | Bedingung | Wirkung (`ui/map-view.ts`, `styles.ts`) |
|---|---|---|
| `reference` | Zwei-Spalten-Split und `column_ratio: auto` | Bildfläche mit gemessener Referenzhöhe (Abschnitt 12). |
| `fill` | feste Rasterhöhe | Bildfläche nimmt die Resthöhe der Spalte, mindestens 120 px, ohne Höchsthöhe. |
| `follow` | `map_height_follows_width` | unbegrenztes Verhältnis `raw`, Höhe höchstens `map_max_height` (`--rc-map-max`); ohne Ausschnitt Standardverhältnis. |
| `clamped` | sonst | wie v0.4.1: begrenztes Verhältnis, Höchsthöhe `60svh`, in „Standard“ ab 800 px `360px`. |

Standardverhältnis der Bildfläche: `--rc-map-ratio` 4/3, ab 800 px Kartenbreite 2/1 (`styles.ts`).

---

## 12. Layout-System v0.4.2

Grundlage: ADR 0008 (Z-1 bis Z-8), Spec `docs/specs/roborock-card-v0.4.2-entwurf.md` (AC-243 bis AC-287).

### Bereiche und Regionen

- `AREAS = ["map", "job", "controls", "dock"]` (`core/layout.ts`) ist die einzige Zuordnungsstelle:
  - **Karte:** Kartenbild, Statuskopf (Zustand, Akku, Fortschritt, aktueller Raum, Kartenauswahl), Fortschrittsbalken.
  - **Auftrag:** Auftragsliste.
  - **Bedienung:** Steuerung, Räume, Einstellungen (und Stopp-Dialog).
  - **Dock:** Dock-Kacheln.
- Das Fehlerbanner gehört zu keinem Bereich: `bannerPlace` setzt es hinter „Karte“, ohne Karte vor „Bedienung“, sonst
  gar nicht (AC-265).
- `renderLayout` (`ui/layout-view.ts`) rendert jede sichtbare Region als `<section role="region">` mit
  `aria-labelledby` auf eine nur für Screenreader sichtbare `h2` (`.visually-hidden`). Die Dock-Region ist das
  bestehende `section.dock` mit sichtbarer Überschrift. Ausgeblendete Bereiche erzeugen **kein DOM**.
- In „Standard“ tragen die Regionen `display: contents`, damit ihre Kinder Zellen des flachen Grids von v0.4.1
  bleiben (ADR 0008, Z-3 A). `role="region"` steht ausdrücklich am Element (WebKit).

### Vorlagen und `planLayout`

```mermaid
flowchart TD
  start["planLayout(layout, areas, wide)"] --> std{"layout = standard?"}
  std -- ja --> kStd["kind: standard, eine Spalte"]
  std -- nein --> sp{"map_left/map_right und wide (≥ 800 px)?"}
  sp -- nein --> kStack["kind: stack (Karte, Auftrag, Bedienung, Dock)"]
  sp -- ja --> cond{"Karte sichtbar und mind. ein weiterer Bereich?"}
  cond -- nein --> kStack
  cond -- ja --> kSplit["kind: split, side left/right, Spalten [map] + Rest"]
```

- `section.view` trägt `data-layout`, `data-side`, `data-ratio`, `data-height`, `data-measured`; CSS wählt daran
  die Anordnung (`ui/status-view.ts`).
- **DOM-Reihenfolge = sichtbare Reihenfolge** (AC-274), keine CSS-`order`-Umstellung im Normalfall. Bei
  `map_right` und `wide` steht die Kartenspalte im DOM hinter der Nachbarspalte. `repeat(columns, key)` verschiebt die
  Spalten nur, das `<img>` bleibt dasselbe Element (kein erneuter Bildabruf). Unter 800 px liegen die Bereiche der
  Zwei-Spalten-Vorlagen in schachtellosen Hüllen (`.layout-flow`, `display: contents`).
- Ein Split, der wegen eines späten Beobachters noch unter 800 px gerendert wird, fällt per
  `@container rc-card (width < 800px)` auf `display: contents` zurück; kurzzeitig kann die Tab-Reihenfolge dann von
  der sichtbaren abweichen (Kommentar in `styles.ts`, als hinnehmbar bewertet).

### Breiten: Container-Queries und `ResizeObserver`

- `ha-card` ist der **benannte** Container `rc-card` (`container-type: inline-size`). Alle Platzierungsregeln ab
  800 px fragen `@container rc-card (min-width: 800px)`.
- Spalten des Splits (`.layout-column`) sind **eigene unbenannte** Inline-Container. Die unbenannten Regeln der Bereiche
  (Kompaktklasse < 320 px, 240/280/480-px-Stufen) richten sich dadurch nach der **Spaltenbreite** (ADR 0008, Z-4 A).
- JS misst die Breite nur für zwei Zwecke: `wide` (≥ 800 px, `RoborockCard.WIDE_FROM`) für die DOM-Reihenfolge bei
  `map_right` und für „Automatisch“. Der Beobachter in `roborock-card.ts` (`observeWidth`) bündelt Meldungen per
  `requestAnimationFrame` und rendert nur bei einem Wechsel über die Schwelle.

### Spaltenanteile

- Feste Anteile per CSS-Grid mit `minmax(0, …)` für die Kartenspalte und **`minmax(320px, …)` für die Nachbarspalte**
  (`styles.ts`). Entscheidung R-1 (a), 2026-12-28: Die Nachbarspalte bleibt mindestens 320 px breit; das Verhältnis
  gilt erst ab dieser Breite (z. B. 1 000 px bei 2:1 → 616 : 320).
- **„Automatisch“** (`autoColumn`, Z-7): `mapWidth = clamp(raw · H_ref, total/3, min(2·total/3, total − 320))`; unter
  480 px Gesamtbreite gewinnt die Untergrenze `total/3` (Code-Kommentar „Own assumption“). Ohne Ausschnitt 1:1.
- `AutoColumnController` (`auto-column.ts`) beobachtet `ha-card` mit einem eigenen `ResizeObserver` und rechnet nur
  neu, wenn sich der Schlüssel `{ imageKey, raw, Breite, bei fester Höhe zusätzlich Höhe }` ändert – nie bei
  Höhenänderungen durch Inhalt (Einstellungen aufklappen, Räume, Meldungen; AC-283). Je Anlass höchstens zwei
  Messdurchläufe in den folgenden Animation Frames, nie im Beobachter-Callback. Gemessen wird über
  `measureColumns` (`layout-measure.ts`); das Ergebnis geht als `--rc-map-col` und `--rc-ref-h` an `.view`.
  Bis zur ersten Messung gilt 1:1.

### Feste Rasterhöhe (Z-6)

- Erkennung: `layout === "grid"` (von `hui-grid-section` gesetzt) **und** `grid_options.rows` der Rohkonfiguration ist
  eine Zahl (`fixedHeight`, `gridRows` in `roborock-card.ts`). In Masonry/Panel bleibt ein mitkopiertes
  `grid_options` dadurch wirkungslos (AC-286).
- Dann: `:host` und `ha-card` füllen die Höhe, `ha-card` scrollt in sich (`overflow-y: auto`), die Bildfläche füllt die
  Resthöhe (Modus `fill`, mindestens 120 px).
- Ist nur „Karte“ sichtbar, erhält `ha-card` `tabindex="0"`, `role="region"` und `aria-labelledby`, damit der
  Bildlauf per Tastatur erreichbar ist (WCAG 2.1.1; ADR 0008, Inkrement 18f).
- **[ungeprüft, U-8]** Das Feld `layout === "grid"` ist im HA-Frontend nicht dokumentiert, aber laut ADR 0008 im
  Quellcode `hui-grid-section.ts` vorhanden. Ab welcher HA-Version der Layout-Dialog „Inhalt anpassen“ anbietet, ist
  offen; in älteren Versionen ist die feste Höhe ggf. nur per YAML (`grid_options.rows`) einstellbar. Der E2E-Lauf mit
  dem Repo-Image soll `rows: 8` → 504 px belegen (ADR 0008, Z-6).

### `getGridOptions`

- Statisch: `{ columns: 12, min_columns: 6, rows: "auto", min_rows: 2 }` (ADR 0006, Entscheidung 5).
- Instanz (ADR 0008, Z-6 A): wie statisch, `min_columns` = 6, wenn „Karte“ oder „Bedienung“ sichtbar, sonst 3
  (`minColumns`). HA ruft die Instanzmethode bei jeder Abfrage (laut ADR 0008 kein Cache).
- `rows: "auto"` ist im HA-Typ `LovelaceGridOptions` gültig (U-2 damit belegt, ADR 0008).

### Standard-Geometrie unverändert

AC-243 verlangt, dass eine Konfiguration ohne neue Schlüssel aussieht wie v0.4.1. Absicherung:

- Normalisierung auf die Vorgaben und derselbe DOM-Pfad (`display: contents` der Regionen in „Standard“).
- E2E-Geometrie-Baseline `e2e-ha/layout-baseline-v041.spec.ts` mit den Dateien `layout-baseline-v041.json` und
  `layout-baseline-v041-run.json` (zweite Baseline mit laufendem Auftrag): Rechtecke der Hauptelemente bei 320, 600
  und 1 000 px, Toleranz 1 px, gleiche Reihenfolge, kein waagrechter Bildlauf. Aufnahme mit
  `RC_BASELINE=record` auf dem v0.4.1-Build.

### Leerzustand und Skelette

- **Leerzustand** (AC-268): Hat keiner der sichtbaren Bereiche Inhalt (`areaHasContent`: Karte und Bedienung immer,
  sobald der Sauger bekannt ist; Dock nur mit Kacheln; Auftrag nur, wenn die Liste etwas rendert), ersetzt ein
  Hinweis mit den Bereichsnamen alle Bereiche (`emptyState` in `ui/status-view.ts`).
- **Skelette** (AC-269): je sichtbarem Bereich ein Platzhalter (Bild/Kopf/Spur nur mit „Karte“, Steuerblock nur mit
  „Bedienung“, Auftrags-Skelett in der Höhe des fertigen Bereichs). Mit allen vier Bereichen in „Standard“ bleibt
  exakt das v0.4.1-Skelett (ohne Auftragsteil, Dock dahinter). Das Skelett nimmt denselben Rahmenmodus wie das Bild.

---

## 13. Zustandsarten, UI-Zustände und i18n

### Hauptzustand (`buildStatusViewModel`)

| `kind` | Bedingung | Anzeige |
|---|---|---|
| `loading` | noch keine Zustände, Registry leer oder Anker-Zustand fehlt, Ladezeit < 10 s | Skelett je Bereich, `aria-busy`, visuell verborgenes `role="status"` „Lädt“. |
| `unavailable` | Anker `unavailable`, oder Ladezeit > 10 s (`LoadingTimeout`) | Statuskopf „Nicht verfügbar“ mit Hinweis (mit oder ohne letzte Werte), Steuerung gesperrt; ohne Karte als Hinweis vor „Bedienung“. |
| `config_error` | Registry geladen, Anker weder in Registry noch in Zuständen | Hinweis mit Entitäts-ID und Verweis auf den Editor. |
| `ready` | sonst | Normale Ansicht. |

Der Ladetimer wird bei einem Konfigurationsfehler zurückgesetzt, damit nach Korrektur zuerst wieder „Lädt“ erscheint
(ADR 0006, Inkrement 5).

### Zustände der Teilbereiche

| Bereich | Zustände | Ort |
|---|---|---|
| Kartenbild | `loading`, `ready`, `empty`, `unavailable`, `error` (mit `role="status"`) | `core/map-view-model.ts`, `ui/map-view.ts` |
| Räume | `loading` (Chip-Skelette), `rooms`, `empty`, `error` mit Neu-laden-Taste; während Neuladen bleibt die letzte Liste sichtbar; unerreichbarer Roboter zeigt nur eine geladene Liste | `core/rooms.ts`, `ui/rooms-view.ts`, `renderRoomArea` |
| Auftrag | Verlauf `loading`/`ready`/`unavailable`, Phasen nach Abschnitt 8, `stale`, Endzeitzeile | `ui/run-list-view.ts` |
| Steuerung | wartend, fehlgeschlagen, „reagiert nicht“ (`timedOut`), Modusfehler, Hinweise | `ui/controls-view.ts` |
| Stärken | gesperrt (Modus/unverfügbar/Lauf), Fehler beim Senden | `ui/settings-view.ts` |
| Dock | an/aus/unverfügbar, wartend, fehlgeschlagen, Roboter nicht verfügbar | `ui/dock-view.ts` |
| Fehlerbanner | Sensortext oder gemerkter Lauffehler, Präfix „Unterbrochen“ bei `error`/`paused` (`role="alert"`) | `interruptionBanner`, `ui/status-view.ts` |

Unbekannte Werte erscheinen als „–“ (Prozentwerte) bzw. lesbar gemachter Rohwert (`textOf`: `segment_cleaning` →
„Segment cleaning“), wenn HA keine Übersetzung liefert.

### i18n

- Eigene Texte in `src/i18n.ts` (de und en). `translator(hass.language)`: Sprache mit Präfix `de` → Deutsch, jede andere
  bekannte Sprache → Englisch; solange keine Sprache bekannt ist → Deutsch. Platzhalter `{name}` über `fill`.
- Zustände und Optionen der Entitäten lokalisiert HA über `hass.formatEntityState`; fehlt eine Übersetzung, gilt der
  lesbare Rohwert.
- Endzeit über `hass.locale` (12/24 h, Server- oder Browser-Zeitzone) und `hass.config.time_zone` (`core/end-time.ts`).
- Ausnahmen: Editor-Beschriftungen und Konfigurationsfehler sind nur deutsch; die Stärken-Beschriftungen haben eine
  eigene de/en-Tabelle in `core/strengths.ts`.

---

## 14. Barrierefreiheit und Theming

### Barrierefreiheit

Belegt im Code (`ui/*.ts`, `roborock-card.ts`, `styles.ts`):

- **Regionen** mit Überschrift und `aria-labelledby` (Abschnitt 12); Auftragsregion mit beschreibendem
  `aria-label` und `aria-busy`.
- **Live-Regionen:** Statusüberschrift `aria-live="polite"`; Ansage des aktiven Raums im Auftragsbereich (AC-87, Text
  `job_active_announce`, erst nach geladenem Verlauf, keine Ansage beim Laden); Fehlerbanner `role="alert"`;
  Lade- und Fehlerzustände `role="status"`.
- **Tasten:** native `button`s; gesperrte, aber fokussierbare Start-Taste über `aria-disabled="true"` statt
  `disabled` (Hinweis bleibt erreichbar); Raum-Chips mit `aria-pressed` in `role="group"`; Segmentwahl als
  `radiogroup` mit Pfeiltasten; Dock-Kacheln `role="switch"` mit `aria-checked`.
- **Fokusführung:** Wird die fokussierte Steuertaste deaktiviert oder entfernt, springt der Fokus auf die
  hervorgehobene bzw. erste aktive Taste; nach „Neu laden“ auf die Raumüberschrift; Stopp-Dialog mit Anfangsfokus
  und Rückgabe an die Start-Taste; fokussierbare Karte bei fester Höhe nur mit „Karte“.
- **Bewegung:** FLIP-Animation der Auftragszeilen (200 ms) nur bei `prefers-reduced-motion: no-preference`;
  `@media (prefers-reduced-motion: reduce)`-Regeln in `styles.ts`; kein Übergang auf Größen und Verhältnisse.
- **Kontrast:** `@media (prefers-contrast: more)` und `@media (forced-colors: active)`; Text auf der gefüllten
  Hauptaktion nutzt `contrast-color()` nur unter `@supports`, sonst Rückfall auf hellen Text mit abgedunkelter Füllung.
  **[bekannt]** Bei Akzentfarben im Mittelton kann der Kontrast unter 4,5:1 bleiben (ADR 0006, Inkrement 6,
  zurückgestellt).
- **Touch-Ziele** ≥ 44 px (mehrere `44px`-Regeln in `styles.ts`; E2E prüft in den Vorlagen, AC-275).
- **Bildalternativtext** `map_alt` mit Gerätename; Zuschnitt ändert weder `alt` noch Fokusreihenfolge (AC-101).

**[ungeprüft]** `display: contents` kann in älteren WebKit-Versionen Regionen aus dem Barrierebaum entfernen (ADR
0008, Risiko 2; betrifft nur „Standard“, Folge = Stand v0.4.1). VoiceOver wird manuell geprüft, nicht automatisiert.

### Theming

- Nur HA-Variablen mit Rückfallwerten: `--card-background-color`, `--primary-text-color`, `--primary-color`,
  `--ha-card-border-radius`, `--error-color` u. a. (`styles.ts`, Kopfkommentar „HA variables with fallbacks only“).
- Abgeleitete Töne per `color-mix` (Spur, Füllung mit 3:1 gegen die Spur in hellen, mittleren und dunklen Akzenten).
- Systemschrift-Stapel; Hell/Dunkel ergibt sich aus dem HA-Theme. Materialeffekt nur unter
  `@supports (backdrop-filter …)` und abgeschaltet bei `prefers-reduced-transparency: reduce`.
- Hover-Effekte nur unter `@media (hover: hover)`.
- Designsprache: ADR 0002/0005 und `docs/design/apple-design-principles.md` (Prinzipien, keine Apple-Assets).

---

## 15. Teststrategie

### Schichten

| Schicht | Werkzeug | Inhalt | Beleg |
|---|---|---|---|
| Unit (Kern) | Vitest | Reine Funktionen mit Tabellen- und Ereignisfolgen: Flags, Rollen (inkl. Dock-Rückfall), Codec (Länge, Version, Ganz-Haus), Reducer (Vorwert, Start, Lebenszeichen, Ganz-Haus-Ende, Rückfall, Reihenfolge), Zuschnitt (Ausläufer, Abtastzelle, `raw`), Layout (`planLayout`, `frameMode`, `autoColumn`) | `src/core/*.test.ts` |
| Controller | Vitest mit Fake-Timern und Fakes | `ActionRunner`, `RunController` (Uhr, Ergebnis, Launch, Lebenszeichen), `StrengthSender`, `DockSwitcher`, `AutoColumnController` (Fake-`ResizeObserver`, Messanlässe) | `src/*-controller*.test.ts`, `auto-column.test.ts` … |
| Komponente | Vitest + happy-dom, Fake-`hass` mit `callService`/`callWS` als Spies | Sichtbare Texte, Rollen, `aria-*`, gesperrte Tasten, genau ein Aufruf je Aktion, Start-Abläufe, Ladezustände, Regionen, DOM-Reihenfolge, CSS-Verträge als Text | `src/*.test.ts` (z. B. `job-start.test.ts`, `layout-*.test.ts`) |
| HA-E2E | `@factory/ha-e2e` (Playwright, axe) gegen lokale HA (Docker) | Laden in echter HA, Live-Updates, Editor, Themes, Kontrast, Fokus, Breiten, Geometrie-Baselines, Vorlagen, Rahmen, „Automatisch“, Dock, Einstellungen, Läufe | `cards/roborock/e2e-ha/*.spec.ts` |
| Abnahme am echten Gerät | manuell je Release | Erkennung ohne Überschreibung, Räume, Segmentreinigung, Auftrag auf zwei Geräten | ADR 0006, Entscheidung 6 |

Umfang: rund 120 Vitest-Dateien unter `cards/roborock/src/` und 12 E2E-Specs unter `cards/roborock/e2e-ha/`.
`vite.config.ts` begrenzt Vitest auf `src/**/*.test.ts` mit Umgebung `happy-dom` und Reporter `dot`.

### Vorgehen

- **TDD:** Jedes Inkrement beginnt mit fehlschlagenden Tests aus den Akzeptanzkriterien (`CLAUDE.md`, Ablauf
  `/tdd`). Tests prüfen Verhalten, keine Snapshots als Ersatz für Assertions.
- **Fixtures** statt echter Daten: `*-fixtures.ts`, `core/roles.fixtures.ts`, `test-dom.ts`. Keine echten Tokens.
- Der Pixel-Adapter wird in Komponententests per `vi.mock` ersetzt; der echte Adapter liefert in happy-dom `null`
  (Rückfall) und wird im E2E echt ausgeführt (ADR 0007).

### Mock-HA

- Template-Entitäten in `dev/homeassistant/config/configuration.yaml` und Karte mit vollständigen Überschreibungen
  (ADR 0006, Entscheidung 6A; `ha-e2e.config.json`).
- Ergänzt durch die Mini-Integration `roborock_mock` (`dev/homeassistant/config/custom_components/roborock_mock/`):
  `vacuum.ruby` mit `SEND_COMMAND`, Antwortaktion `roborock.get_maps` mit erfundenen Karten, Steueraktionen
  `roborock_mock.set_state`/`reset`, Aufzeichnung der Befehle im Attribut `commands` (ADR 0007, Nachtrag Mock).
  Nicht Teil des Releases.
- Vor Lauf-Tests wird der Verlauf per `recorder.purge_entities` gelöscht, weil der Reducer einen Plan ablehnt, wenn
  kurz zuvor ein anderer Lauf begann.

### Bewusst nicht getestet bzw. Grenzen

- Container-Queries und Layout-Rechnung in Vitest (happy-dom rechnet kein Layout; nur Attribute, CSS-Text und Fakes).
- Pixelvergleiche; die echte Roborock-Cloud; das echte Canvas in Vitest; die Dauer des Zuschnitts als Test.
- `supported_features = 30524` nur im Unit-Test, nicht im E2E.
- WebKit-Barrierebaum und VoiceOver nur manuell; HA-Versionen außer dem Repo-Image nicht.
- **Die Karten-E2E-Tests laufen nur lokal** (`pnpm ha:up`, dann `pnpm --filter ./cards/roborock test:ha`), nicht in der CI.
- Die Erkennung über echte Registry-Daten deckt nur die manuelle Abnahme ab (E2E nutzt Überschreibungen bzw. den Mock).

---

## 16. Bekannte Grenzen, offene Annahmen, Backlog

### Offene Annahmen

| Nr. | Annahme | Stand | Quelle |
|---|---|---|---|
| U-1 | `hass.devices[…].identifiers` für Nicht-Admins befüllt | Lookup funktioniert, ob als Nicht-Admin geprüft: unbekannt; Namensrückfall für das Dock bleibt | ADR 0006 |
| U-3 | Dock-Aktionen als Buttons oder Switches | v0.4.1 nutzt Switches; v0.5-Spec spricht von Buttons (AC-58) | ADR 0006, Spec v0.5 |
| U-4 | Form der `get_maps`-Antwort im Frontend | Parser akzeptiert beide Formen | ADR 0006 |
| U-5 | `max` als Attribut des `input_text` sichtbar | ungeprüft; Rückfall 100, harte Grenze 255, Rücklesen | ADR 0006 |
| U-7 | `hass.connected` meldet Verbindungsabbruch | ungeprüft; nur für Stärken und Dock genutzt | ADR 0006 |
| U-8 | `layout === "grid"` und Version des Layout-Dialogs „Inhalt anpassen“ | undokumentiertes Feld, Versionsgrenze offen | ADR 0008 |
| – | Mehrkartenfall (Zuordnung Karte ↔ Bild ↔ Räume über Namen) | nur mit einer Karte am Gerät geprüft | ADR 0006, G-1e |
| – | `translation_key` `do_not_disturb` für `dnd` | laut Code-Kommentar angenommen | `core/roles.ts` |
| – | `autoColumn` unter 480 px: Untergrenze gewinnt über 320-px-Minimum | eigene Annahme | `core/layout.ts` |
| – | Fristen 85 s (Vorwert) und 90 s (Start) | Schätzungen, am Gerät zu bestätigen | README |

### Abweichungen zwischen ADR und Code (zur Nachpflege)

- **`overscroll-behavior: contain`:** ADR 0008, Risiko 7 sieht ausdrücklich **kein** `overscroll-behavior: contain`
  vor (die Seite soll weiterscrollen); `styles.ts` setzt es bei fester Rasterhöhe an `ha-card`.
- **`ha-form`-Bereitschaft:** ADR 0008, Risiko 3 nennt `customElements.whenDefined("ha-form")`; `editor.ts` wartet nicht.
- **Ausläufer-Konstanten:** ADR 0007 Entscheidung 5 nennt `0.02`/`0.12`/`0.2`; der Code nutzt die Werte des Nachtrags
  v0.2.4 in anderer Kodierung (`10` = 10 %, `20` = 20 %, `5` = 1/5).
- **Modulnamen der Planung:** ADR 0006, Entscheidung 1 listet `run-correlation.ts`, `run-tracker.ts`,
  `settings.ts`, `sequencer.ts`, `maintenance.ts`, `format.ts`, `controllers/*.ts`, `ui/confirm-dialog.ts`. Umgesetzt
  sind stattdessen `core/run-reducer.ts` (vereint Zuordnung und Status), `core/strengths.ts`/`default-mode.ts`,
  Controller direkt unter `src/` und `ui/stop-dialog-view.ts`; Sequenzer und Wartung existieren nicht.
- **Verlaufsabfrage:** ADR 0006, Entscheidung 3 nennt `[vacuum, current_room]`; der Code fragt zusätzlich Status und
  Fehler ab (Folge von F-7 und Y-1).
- **`imageKey` des Rahmens:** ADR 0007 nennt die Entitäts-ID; der Code nutzt Entität plus Kartenzustand.
- **Q7-Status:** ADR 0006 nennt `q7_status` als Status-Schlüssel; die Rollentabelle enthält ihn nicht.

### Bekannte Grenzen (Auswahl)

Siehe auch Abschnitt 8 („Grenzen der Lauf-Erkennung“) und `cards/roborock/README.md`, „Bekannte Grenzen“.

- Eine Karte bedient genau einen Roboter; mehrere Roboter je Karte wären teuer (ADR 0006, „Später teuer“).
- Tippen aufs Kartenbild ist nicht möglich (`get_maps` liefert keine Raumgrenzen).
- Kopien der Karte teilen keinen Zustand (Auswahl, Wartezustand); nur der Auftrag wird über den Helfer geteilt.
- Wisch-Intensität springt am Laufende mit dem Modus auf einen Gerätewert zurück; es gibt keinen Standard-Helfer
  dafür. „Nur Saugen“ setzt sie am Gerät auf „Aus“.
- Wiederholungen wirken nur bei ausgewählten Räumen.
- Kompaktklasse unter 320 px Container- bzw. Spaltenbreite blendet u. a. die Räume aus (AC-85).
- Feste Rasterhöhe führt zu verschachteltem Scrollen in der Karte (ADR 0008, Risiko 7).
- Der Zuschnitt läuft synchron auf dem Hauptthread; Richtwert 50 ms je Bild ist nicht automatisch gemessen (ADR 0007).
- Ein Start, während der Verlauf noch lädt, startet nach einem gestoppten Raumlauf ohne Dialog als Ganzreinigung.

### Backlog und nicht umgesetzte Spec-Teile

- **v0.4.2-Backlog** (Spec v0.4.2, „Backlog“, verbindlich): Kartenbild um 90° drehen; automatisches Zuschneiden der
  Ränder über den heutigen Zuschnitt hinaus. Laut ADR 0008 „Später teuer“ betrifft das Drehen `raw`, `autoColumn` und
  die Zuschnitt-CSS zugleich. Das README formuliert dies als „automatisches Zuschneiden leerer Ränder gibt es noch
  nicht“; gemeint ist die Erweiterung über ADR 0007 hinaus, nicht der bestehende Zuschnitt.
- **Einzelläufe je Raum** (AC-52/53, ADR 0006 Entscheidung 4): `SequenceController` ist entschieden, aber nicht
  umgesetzt; G-2a/G-2b (raumweise Werte) offen.
- **v0.5 Wartung & Komfort** (AC-54 bis AC-61): Verbrauchsmaterial, Statistik, Dock-Sensoren lesend, Dock-Buttons,
  „Bitte nicht stören“. Die Rollen `dock_error` und `dnd` werden bereits erkannt, aber nicht angezeigt.
- Reihenfolge aus der App lesen/setzen: Spike N-6, nicht entschieden.
- Akzent-Option oder Editor-Hinweis für Kontrast der Hauptaktion: zurückgestellt (ADR 0006, Inkrement 6).
- Karten-E2E in der CI (Docker-Job): späteres Vorhaben (ADR 0007, Nachtrag Mock).

### Erweiterungspunkte

- Rollentabelle `RULES` (neue `translation_key`s und Rollen, z. B. weitere Modelle).
- Auftragsformat Version 2.
- Raumquelle hinter `ha/maps.ts`.
- Weitere Vorlagen in `planLayout` plus CSS je `data-layout`; weitere Spaltenanteile; weitere Bereiche in `AREAS`.
- Konstanten im Kern (Zuschnitt, Fristen, Messdurchläufe).

**Später teuer** (ADR 0006/0008): freie Reihenfolge oder Spaltenzuordnung (bricht „DOM = sichtbare Reihenfolge“),
geteilter Zustand zwischen Kopien, Aufteilen von „Bedienung“, ein serverseitiger Sequenzer, Berechnung im Worker
(HACS-Einzeldatei).
