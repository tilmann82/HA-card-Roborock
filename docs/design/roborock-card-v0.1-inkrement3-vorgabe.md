# Gestaltungsvorgabe: Roborock-Karte v0.1, Inkrement 3 (Status-Ansicht)

Grundlage (nicht neu entwerfen): `roborock-card-ui.md`, `apple-design-principles.md`, Mock-up `mockups/roborock-card/steuerung-status.html`.
Datenquelle: `StatusViewModel` (`kind` loading | ready | unavailable | config_error, `status`, `battery`, `progress`, `error`, `stale`, `config_error`).
Texte: i18n de/en nach `hass.language`, Rückfall de. Schlüssel: Akku/Battery, Fortschritt/Progress, Nicht verfügbar/Not available, Lädt/Loading.

## Aufbau (Teilkomponenten, Struktur nimmt Inkrement 4 ohne Umbau auf)
`<ha-card>` > `<section class="view" data-kind>` mit festen Bereichen in dieser Reihenfolge:
1. `status-header`: `<h2>` lokalisierter Status (Title 28/700), darunter Kennzahlen als `<dl>` (Akku, Fortschritt je `dt` Footnote 13 gedämpft + `dd` Subhead 15, `tabular-nums`, Wert "–" bei unbekannt).
2. `progress`: `<div role="progressbar" aria-label="Fortschritt" aria-valuemin=0 aria-valuemax=100 aria-valuenow=n>` mit 8-px-Spur und Füllung (`transform: scaleX`). Bei unbekanntem Wert `aria-valuenow` weglassen; fehlende Rolle: Bereich nicht rendern.
3. `error-banner`: nur bei `error` im DOM, `role="alert"`; Symbol (nicht nur Farbe) + Fehlertext (Headline 17/600).
4. `controls-slot`: leerer Container (`<div class="controls">`, im v0.1-Inkrement 3 ohne Inhalt und ohne Höhe). Inkrement 4 setzt hier Tasten ein.
Eigene Elemente je Teil (`rc-status-header`, `rc-progress`, `rc-error-banner`, `rc-notice`) sind erlaubt, aber nur wenn Tests per Deep-Query lesen; sonst reichen Render-Methoden.

## Zustände
- **ready:** alle Bereiche, Fehlerbanner nur bei echtem Fehler; kein `aria-busy`.
- **error:** Banner über dem Slot; Statuswerte normal, keine Warnfarbe auf dem Titel.
- **unavailable:** Titel "Nicht verfügbar" mit Symbol, Hinweiszeile (`role` weder alert noch status), Kennzahlen mit letztem Wert, gedämpft (`stale`: `opacity` nicht unter Kontrast 4,5:1, stattdessen `--secondary-text-color`, Fortschrittsfüllung neutral). Kein Fehlerbanner, kein Lade-Marker.
- **loading:** `aria-busy="true"` genau einmal am Platzhalter-Container; darin `role="status"` mit sichtbarem/ Screenreader-Text "Lädt" (Text nicht "nicht verfügbar"). Skeleton für Titel (Höhe 34), zwei Kennzahlen, Spur (8) in denselben Maßen und Abständen wie ready, damit kein Layoutsprung. Keine Buttons, kein alert. Shimmer 1,2 s linear, bei `prefers-reduced-motion: reduce` statisch.
- **config_error:** Meldung mit Entitäts-ID (`<code>`) und Hinweis "im Karteneditor prüfen"/"check in the card editor", Symbol, kein Skeleton, nicht leer (> 20 Zeichen). Darf `role="alert"` nicht verwenden (Konfigurationsfehler ist kein Roboterfehler; Tests zählen alerts nur beim Roboterfehler).

## Tokens (nur HA-Variablen, mit Fallback)
`--primary-color` (#0a64c8) Akzent/Füllung; `--primary-text-color`, `--secondary-text-color`; `--card-background-color`; `--divider-color`; `--error-color` (#c62828); `--ha-card-border-radius` (16 px). Eingelassene Fläche `color-mix(in srgb, var(--primary-text-color) 6%, transparent)`; Fehlertönung 12 % `--error-color`, Fehlertext in `--primary-text-color` (Kontrast ≥ 4,5:1), Fehlersymbol/Rand in `--error-color`. Keine Hex-Werte in Komponenten außer als Fallback.
**Entscheidung `--text-primary-color`:** Text auf gefülltem Akzent nutzt `--text-primary-color`. In Inkrement 3 gibt es keine gefüllte Fläche mit Text; der Fortschritt trägt keinen Text. Die Füllung braucht ≥ 3:1 zur Spur (Komponentenkontrast), sonst Rand 1 px in `--primary-text-color`. Die Warnung im Editor und der Rückfall der Primärtaste folgen mit Inkrement 4/Editor.

## Typografie und Abstände
Systemschrift (`-apple-system, system-ui, …`, kein Webfont). Title 28/700 (Status), Subhead 15 (Werte), Footnote 13 (Labels). Abstände 4/8/12/16/24: Kartenrand 16 (≥ 480: 20, ≥ 800: 24), Abstand Header zu Spur 12, zwischen Bereichen 16. Banner-Radius 14, innen 12/16, Mindesthöhe 44.

## Container-Breiten (`container-type: inline-size` auf `ha-card`)
- < 320: Kennzahlen untereinander, Title 22, Spur bleibt.
- 320 bis 479: Standard einspaltig, Kennzahlen nebeneinander (`flex-wrap`).
- 480 bis 799: wie Standard, Title 28, Ränder 20.
- ≥ 800: zwei Spalten (Status links, `controls-slot` rechts, im Inkrement 3 leer, Header darf volle Breite behalten).

## Barrierefreiheit
Kontrast ≥ 4,5:1 (Text), ≥ 3:1 (Spur/Füllung, Symbole). Status nie nur über Farbe: Symbol + Text bei Fehler, Nicht verfügbar. Live-Region: nur Ladezustand `role="status"`; Statuswechsel des Titels `aria-live="polite"` am Titel, kein Ansagen je Prozentschritt (Fortschritt nicht in der Live-Region). Fokus: Karte selbst ist nicht fokussierbar; Fokusring (3 px `--primary-color`, `:focus-visible`) schon jetzt für Inkrement 4 definieren. `prefers-reduced-motion`: Übergänge (Füllung 200 ms `cubic-bezier(.32,.72,0,1)`) und Shimmer aus. `prefers-contrast: more`: Rand 1 px `--divider-color` → `--primary-text-color`.

## Bewusst nicht gebaut
Steuerungs-Tasten (Start/Pause/Stop/Dock), Räume/Auftrag, Einstellungen, Kartenbild, Editor-Warnung zum Akzentkontrast, Kompakt-Kurzfassung (AC-85), Badge "Nicht aktuell". Der `controls-slot` bleibt leer.
