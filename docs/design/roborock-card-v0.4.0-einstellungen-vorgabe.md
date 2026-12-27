# Gestaltungsvorgabe v0.4.0, Inkrement 16c: Einstellungen als eigene Ansicht und Segment-Auswahl

Bezug: AC-193, AC-202, AC-203, AC-210, AC-217, AC-218; Mock-up `v0.4.0-bedienung.html` (`.disc`, `.group`, `.seg`);
Tests `segmented-choice.test.ts`, `settings-view.test.ts`. Gilt zusätzlich zu `roborock-card-v0.4.0-start-taste-vorgabe.md`.
Nur Gestaltung; Klassennamen des Bereichs (`.rooms-settings*`, `.repeat-note`) bleiben unverändert.

## 1. Platzierung und Abstände (kein Sprung)
- `ui/settings-view.ts` rendert `div.rooms-settings` als **Geschwister** nach `.rooms` bzw. nach `.controls` (ohne Raumbereich).
  Der Abstand kommt allein vom Eltern-Raster (12 px, wie zwischen `.rooms` und `.controls`); `.rooms-settings` hat
  `margin-block: 0` (die bisherigen 4 px aus `.rooms` entfallen, sonst springt der Abstand 12 → 16 px beim Umzug).
- **Token-Falle:** `--rc-accent` und `--rc-on-accent` sind heute nur auf `.rooms` definiert. Außerhalb davon verlieren Fokusring,
  Gewählt-Rand und Akzenttext ihren Wert. Beide Variablen daher auf `.rooms-settings` selbst setzen (gleiche Formel,
  `color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e))`), idealerweise gemeinsam mit `.rooms` über einen Selektor.
- Der Bereich erscheint/verschwindet nie mit der Raumliste: Wechsel von Lade-/Leerzustand zu Räumen ändert nur den Panel-Inhalt
  („Wiederholungen“ kommt dazu), die Kopfzeile bleibt stehen (AC-218, „kein Springen“).

## 2. Zeile „Einstellungen“ (Kopfzeile)
- Unverändert übernommen: gruppierte Inset-Fläche (Radius 14 px, 6 %-Tint), `button.rooms-settings-toggle` min. 52 px hoch,
  Titel 16/500 links, Zusammenfassung 15/400 rechtsbündig in 70 %-Sekundär/Primär (≥ 4,5:1), absolut platzierter Pfeil
  (20 px, dreht 180 °, 200 ms, ohne Bewegung bei `prefers-reduced-motion`), Fokus 3 px `--rc-accent` innen, Hover nur bei `(hover: hover)`.
- Zusammenfassung: mit Raumliste „1×, Nur Saugen“; ohne Raumliste nur der Modus-Teil („Nur Saugen“, bzw. Warnung „Standardmodus prüfen“
  mit Symbol + Text); ohne Modus-Teil bleibt das Element leer und nimmt keinen Platz (`:empty { display:none }`). Keine Stärken (AC-202).
- Umbruch bei 239/320 px: Titel und Zusammenfassung wechseln in zwei Zeilen (`flex-wrap`, `overflow-wrap: anywhere`), rechts 44 px Platz für den Pfeil.

## 3. Aufgeklappter Bereich
- `.rooms-settings-body`: Grid, `gap: 16px`, `padding: 12px 16px 16px`, oben 1 px `--divider-color`. Eine Spalte auf jeder Breite
  (Beschriftung über dem Bedienelement), damit 239 px nicht abschneiden; die zweispaltige Container-Query-Variante für 480–799 px
  (`.room-repeats`/`.rooms-mode`) entfällt für Segment-Auswahlen und bleibt nur, wo sie heute für `.rooms-mode` gilt.
- Reihenfolge (optisch = Tab = Lesen, AC-210): (1) Standard-Reinigungsmodus (natives `<select>`, Bestandsstil `.rooms-mode`, Hinweis-/Leerzustand
  unverändert), (2) Saugstärke und (3) Wisch-Intensität (Platz vorhalten: je ein Block wie Wiederholungen, später 17), (4) Wiederholungen mit `.repeat-note`.
  Fehlende Blöcke lassen keine Lücke (nur `gap`, kein Eigen-Margin; `.rooms-settings-body > * { margin-block-start: 0 }` bleibt).
- Zustände: Lade-/Leer-/Fehlerzustand der Raumliste erzeugt kein Skeleton im Panel; das Auswahlfeld erscheint, sobald der Helfer `ready/empty` ist.

## 4. Segment-Auswahl `.segmented` (ersetzt `.room-repeats`, `.room-repeat-group`, `.room-repeats-title`)
- Markup: Beschriftung als sichtbares Element `#id-label` (Subhead 15/500, `--primary-text-color`, `margin-block-end: 8px`), darunter
  `.segmented[role=radiogroup]`; optional Wertanzeige rechts neben der Beschriftung (Aktivwert als Text, Mock-up `.lab span`, Sekundärfarbe 70 %-Mix).
  Die alten `aria-hidden`-Titel entfallen: Name kommt nur über `aria-labelledby`.
- Container: `display:flex; flex-wrap:wrap; gap:2px; padding:2px; border-radius:12px; background: var(--rc-track)`; **kein** `overflow-x`,
  keine Fixbreite. Segmente `flex: 1 1 auto`: bei genug Breite füllen sie die Zeile gleich, sonst umbrechen sie in weitere Zeilen.
- Segment `.segmented button`: `box-sizing:border-box; min-inline-size:56px (≥ 44); min-block-size:44px; padding: 0 12px; border: 2px solid transparent;
  border-radius:10px; background:transparent; font: 600 16px; color: var(--primary-text-color)`; Text bricht um (`overflow-wrap:anywhere`),
  nie `text-overflow: ellipsis`, nie `white-space: nowrap`. Segmentbreite bei 239 px: Langtexte („Max+“, „Intensiv“) bleiben ganz lesbar, zweizeilig erlaubt.
- Gewählt (nicht nur Farbe): Fläche `--card-background-color`, 2 px Rand `--rc-accent`, Text `--rc-accent` und Gewicht 600 gegenüber 500 der übrigen
  (Gewicht + Rand + Fläche, 3:1 zur Spur). Ungewählt: Gewicht 500, kein Rand. Wert außerhalb der Optionen: kein Segment markiert, Wert steht in der Wertanzeige.
- Hover (nur `(hover:hover)`, ungewählt): 6 %-Tint; Active: 10 %, ohne `transform`. Fokus (`:focus-visible`): 3 px `--rc-accent`, `outline-offset: 2px`
  (Roving-Tabindex, Fokus wandert mit der Wahl; Ring nicht abschneiden: `.rooms-settings` hat `overflow: clip`, deshalb Ring innen, `outline-offset: -3px`).
- Gesperrt (`aria-disabled="true"`, AC-189): Text 60 % `--primary-text-color` per `color-mix` (kein Opacity), `cursor: progress`, weiter fokussierbar;
  gewählter Rand bleibt sichtbar. Kein `disabled`-Attribut.
- Übergang: `background-color`/`border-color` 150 ms; mit `prefers-reduced-motion` ohne Übergang.
- `forced-colors: active`: Gruppe 1 px `CanvasText`; gewähltes Segment `forced-color-adjust:none; background: Highlight; color: HighlightText`;
  gesperrt `GrayText` mit `GrayText`-Rand; Fokus `Highlight`. (Wortlaut der bisherigen `.room-repeat-group`-Regeln auf `.segmented` umbenennen.)
- Hell/Dunkel: ausschließlich HA-Variablen mit Fallback; keine Hex-Werte außer den Fallbacks. Kontrast geprüft wie bisher (Akzent-Mix ≥ 4,5:1 auf Karte).

## 5. Hinweis `.repeat-note` (AC-193)
- Unverändert (13/1.35, 60 %-Mix ≥ 4,5:1, `margin-block-start: 4px`), steht direkt unter `.segmented`, linksbündig mit der Gruppe; an die radiogroup per `aria-describedby`.

## 6. CSS-Aufräumen
- Entfernen: `.room-repeats`, `.room-repeat-group*` (inkl. Container-Query 480–799 px, `forced-colors`, `prefers-reduced-motion`, Locked-Regel).
- Neu/umbenannt: `.segmented`, `.segmented button`, `.segmented-label` (in `statusViewStyles`, damit die Tests die Regeln finden: `.segmented { flex-wrap: wrap }`,
  `.segmented button { min-block-size: 44px; min-inline-size: ≥ 44px }`).

## Offene Prüfpunkte (Sichtprüfung)
320/239 px Umbruch, Hell/Dunkel, forced-colors, Fokusring unter `overflow: clip`, Abstand 12 px zwischen `.rooms`/Einstellungen/`.controls`.
