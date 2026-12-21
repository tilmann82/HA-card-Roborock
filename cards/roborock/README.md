# Roborock-Karte

Home-Assistant-Karte für Roborock-Staubsauger (Lit + TypeScript). Spec: `docs/specs/roborock-card.md`.

## Installation über HACS

1. In HACS unter _Dashboard_ das Repository als benutzerdefiniertes Repository (Kategorie _Dashboard_) hinzufügen.
2. Die Karte „Roborock“ installieren und Home Assistant neu laden.
3. Im Dashboard _Karte hinzufügen_ und „Roborock“ wählen. Die Ressource wird von HACS eingetragen.

## Konfiguration

```yaml
type: custom:roborock-card
entity: vacuum.robert
name: Optionaler Titel
entities: # optional: Rollen von Hand zuordnen
  status: sensor.robert_status
  battery: sensor.robert_battery
  progress: sensor.robert_progress
  error: sensor.robert_fehler
```

- `entity` (Pflicht): die `vacuum.*`-Entität des Roborock-Geräts.
- `name`: optionaler Titel.
- `entities`: optionale Überschreibungen je Rolle (`status`, `battery`, `error`, `progress`, `current_room`,
  `selected_map`, `map_image`, `cleaning_mode`, `mop_mode`, `mop_intensity`, `dock_error`, `dnd`). Ohne Angabe
  ordnet die Karte die Entitäten des Geräts automatisch zu (Hilfetext „automatisch“ im Editor).
- `job_helper`: optionale `input_text.*`-Entität als Auftrags-Speicher.

Der visuelle Editor bietet dieselben Felder; die Überschreibungen liegen im Aufklapper „Entitäten überschreiben“.

## Funktionsumfang v0.2

Zusätzlich zu v0.1:

- Kartenbild des Roboters mit Alternativtext und Live-Update; mit Lade-, Leer-, „nicht verfügbar“- und
  Fehlerzustand (beim nächsten Update wird erneut geladen).
- Kartenwahl bei mehreren Karten über die Auswahl „Karte“. Während der Reinigung (Zustand `cleaning`) ist
  der Kartenwechsel gesperrt, mit Hinweis. Fehlschläge und ausbleibende Rückmeldung werden gemeldet.
- Anzeige des aktuellen Raums (Rolle `current_room`).
- Zuordnung per `entities`-Überschreibung über die Rollen `map_image` (Kartenbild), `selected_map`
  (Kartenauswahl) und `current_room`.
- Findet die automatische Zuordnung mehrere passende Kartenbilder, zeigt die Karte das erste und meldet
  „Bild nicht eindeutig“. Mit der Überschreibung `map_image` legst du das Bild fest.

```yaml
entities:
  map_image: image.robert_karte_1
  selected_map: select.robert_karte
  current_room: sensor.robert_aktueller_raum
```

## Funktionsumfang v0.1

- Statusanzeige mit Akku, Reinigungsfortschritt und Roboterfehler.
- Steuerung: Start/Fortsetzen, Pause, Stop, Zum Dock. Nicht verfügbare Aktionen sind gesperrt.
- Hinweis, wenn der Roboter nach einem Befehl nicht reagiert.
- Layout nach Kartenbreite (Container Queries: unter 320 px nur Icons, ab 480 px breiter, ab 800 px zweispaltig), Hell/Dunkel über HA-Themes,
  `prefers-reduced-motion` und `prefers-contrast`.
- Dashboard-Raster: 12 Spalten (mindestens 6), Höhe automatisch.

## Entwickeln

```bash
pnpm --filter ./cards/roborock test:watch   # TDD-Schleife
pnpm --filter ./cards/roborock deploy:dev   # bauen und nach dev/homeassistant/config/www/cards kopieren
pnpm ha:up                                  # lokale HA-Instanz auf http://localhost:8123
pnpm --filter ./cards/roborock test:ha      # HA-E2E-Tests (braucht die laufende Instanz)
```

In der Dev-Instanz einmalig unter _Einstellungen → Dashboards → Ressourcen_ die Ressource
`/local/cards/roborock-card.js` (Typ: JavaScript-Modul) hinzufügen. Die E2E-Konfiguration
(`ha-e2e.config.json`) nutzt die Template-Entitäten aus `dev/homeassistant/config/configuration.yaml`.

## Release

Tag `vX.Y.Z` (passend zur `version` der Karte) pushen. Die GitHub Action baut und hängt
`roborock-card.js` ans Release an.
