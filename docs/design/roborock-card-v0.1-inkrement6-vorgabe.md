# Gestaltungsvorgabe: Roborock-Karte v0.1, Inkrement 6 (Layout, Theme, Kontrast, Abnahme)

Modus Vorgabe, kein Code. Grundlagen: `roborock-card-ui.md`, Vorgaben Inkrement 3 bis 5, `src/ui/styles.ts` (Ist-Stand), `src/layout.test.ts`,
AC-20, AC-21, AC-23, ADR 0006 (Inkrement 6, U-2). Alle Kontrastwerte unten sind mit der WCAG-2-Formel überschlagen; die Sichtprüfung misst nach (Abschnitt 4).

## 1. Layout-Gesamtbild und Dashboard-Raster

Gesamthöhe grob (Padding + Header 80 + Spur 8 + Steuerung): Schmal ca. 270 px, Mittel ca. 215 px, Kompakt ca. 330 px (Kennzahlen gestapelt). Fehlerblock +44 bis ca. 90 px.

| Klasse | Aufbau (Status + Steuerung zusammen) | Rand |
|---|---|---|
| < 320 | einspaltig; Titel 22; Kennzahlen untereinander; Start volle Breite, darunter 3 Icon-Tasten (Label nur im DOM); Fehler/Hinweis über den Tasten | 16 |
| 320–479 | einspaltig; Kennzahlen nebeneinander (umbrechend); Start volle Breite, darunter 3 Tasten Icon über Label | 16 |
| 480–799 | einspaltig; Tasten eine Zeile `2fr 1fr 1fr 1fr`; Titel 28 | 20 |
| ≥ 800 | zwei Spalten: **links** Titel, Kennzahlen, Spur; **rechts** Steuerung (Start voll, 3 Tasten darunter), mittig zur linken Spalte; Roboterfehler und Hinweiszeile über volle Breite | 24 |

**Befund zum Ist-Stand (≥ 800, nur am Code gelesen, in der Sichtprüfung klären):** `.status-header` und Banner sind als `1 / -1` über beide Spalten gesetzt; die Spur
und `.controls` rücken dadurch in die Zeile darunter (Spur halbbreit links, Tasten rechts). Das widerspricht `roborock-card-ui.md` („Status links, Steuerung rechts“).
Sollbild wie in der Tabelle: Header und Spur in Spalte 1, `.controls` in Spalte 2 über beide Zeilen (z. B. `grid-column: 2; grid-row: span 2` mit `grid-auto-flow: row dense`),
nur `.error-banner`, `.view > .notice`, `.placeholder` über `1 / -1`. Bleibt mit `layout.test.ts` vereinbar, solange keine `1fr 1fr`-Regel vor der 800-px-Abfrage steht.

**Raster (`getGridOptions` columns 12, min_columns 6, rows auto, min_rows 2):**
- Eine Section-Spalte ist am Desktop meist 300–450 px breit, 12 Spalten also Schmal, 6 Spalten (Mindestgröße) ca. 150–220 px, also Kompakt. ≥ 800 gibt es nur in Panel-/Vollbreiten-Ansichten.
  Alle Klassen müssen daher im Dashboard-Raster erreichbar sein, nicht nur über die Fensterbreite (kein `@media`, bleibt so).
- `rows: auto`: Höhe folgt dem Inhalt; `min_rows 2` (ca. 120 px) liegt unter jeder realen Inhaltshöhe und ist nur ein Boden. **Kein `min-height`, kein fester Höhenwert** an Karte oder `.view`.
- Höhenänderung durch Fehlerblock, Hinweis oder Zustandsmeldung: Karte wächst, Karten darunter rücken nach. Das ist hinzunehmen; keine reservierte Leerfläche (sie wäre dauerhafter Leerraum).
  Blöcke brechen um (`overflow-wrap: anywhere`), nie abschneiden oder intern scrollen.
- Stellt der Nutzer feste Zeilen kleiner als der Inhalt ein, darf der Inhalt nicht abgeschnitten werden (`overflow` nicht auf `hidden`/`auto` setzen). In HA prüfen (U-2), ob das Raster `rows: auto` annimmt.
- Streckt HA die Karte höher als der Inhalt (Nachbarkarte in derselben Zeile): `ha-card` füllt die Zelle (`height: 100%`, `:host` ebenso), Inhalt oben ausgerichtet; keine Lücke in Kartenfarbe. Nur umsetzen, wenn in HA eine Lücke sichtbar ist.
- Kein horizontales Scrollen ab 280 px Containerbreite (AC-20): lange Entitätsnamen und Fehlertexte umbrechen.

## 2. Theme und Kontrast (AC-23)

Grundsatz: Die Karte entscheidet nie selbst über hell/dunkel (kein `prefers-color-scheme` für Farben). Alle Farben kommen aus HA-Variablen. **Fallbacks sind ein konsistentes helles Set**
(`#fff` Fläche, `#1c1c1e` Text, `#5c5c60` sekundär, `#0a64c8` Akzent, `#c62828` Fehler); keine gemischten oder dunklen Fallbacks, sonst entstehen unpassende Paare ohne HA.

| Paar | Variablen | Mindestkontrast |
|---|---|---|
| Fließtext, Titel, Kennzahlen, Tastenlabel | `--primary-text-color` auf `--card-background-color` und auf deren Tönungen (Fehler 12 %, Akzent 12–24 %, Text 6 %) | 4,5:1 |
| Label (13 px), Hinweis, gedämpft (stale) | `--secondary-text-color` auf `--card-background-color` | 4,5:1 |
| Text auf gefüllter Hauptaktion (alle Zustände: Ruhe, Hover, gedrückt) | `contrast-color(--primary-color)`, sonst `--text-primary-color` auf `--primary-color` bzw. 88-%-Mischung | 4,5:1 (17/600 ist kein „großer“ Text) |
| Symbole (Fehler, Info, Tasten-Icons), Fortschrittsfüllung gegen Spur, Fokusring | `currentcolor`, `--rc-fill`, `--primary-text-color` | 3:1 |
| Deaktivierte Taste | siehe unten | Lesbarkeit ca. 4,5:1 angestrebt (WCAG nimmt sie aus) |

**Änderung am Info-Hinweis:** `.controls .notice.info span` nutzt `--secondary-text-color` auf der 6-%-Textfläche. Mit HA-Standard hell (#727272 auf ca. #f1f1f1) sind das nur ca. 4,2:1 und damit unter 4,5:1.
Vorgabe: Text dieses Hinweises in `--primary-text-color` (Weight 400), das Symbol bleibt `--secondary-text-color` (3:1 genügt). Dasselbe prüfen bei `.hint` nur, falls es auf einer Tönung statt auf der Kartenfläche liegt.

**Fehlersymbol ≥ 3:1 (hell wie dunkel), ohne Hex:** Symbolfarbe `color-mix(in srgb, var(--error-color, #c62828) 70%, var(--primary-text-color, #1c1c1e))`.
Die Mischung bewegt die Farbe immer weg vom Hintergrund (im hellen Thema dunkler, im dunklen heller). Das HA-Standardrot #db4437 liegt auf der 12-%-Tönung im dunklen Thema nur bei ca. 3,1:1 und damit an der Grenze.
Zusätzlich trägt die Form (Warndreieck/Ausrufezeichen) die Bedeutung, der Text bleibt `--primary-text-color`; kein Rand nötig. Der Rand 1 px in Fehlerfarbe kommt nur bei `prefers-contrast: more` dazu. Nachmessen, Ziel ≥ 3,5:1 mit Reserve.

**Deaktivierte Taste (hell und dunkel schärfen):**
- Label/Icon `color-mix(in srgb, var(--primary-text-color) 60%, transparent)` statt 38 % (ca. 4,5:1 hell, > 5:1 dunkel; 38 % erreichte hell nur ca. 2,5:1).
- Rand gestrichelt `color-mix(in srgb, var(--primary-text-color) 50%, transparent)` statt `--divider-color` (der Teiler ist in dunklen Themes meist nur ca. 1,3:1 und trägt die Formunterscheidung nicht), Fläche 4 % Text.
- Unterscheidbar von „aktiv“ durch Form (gestrichelt, keine Füllung, keine Akzenttönung) und Cursor; nicht nur durch Helligkeit. Kein `opacity` auf dem ganzen Button.
- Die betonte, aber deaktivierte Taste verliert die Füllung (bleibt).

**`prefers-contrast: more`:** vorhandene 1-px-Ränder an Karte und Tasten bleiben (`--primary-text-color`). Neu: deaktivierte Taste Text 100 % `--secondary-text-color`; Fehler- und Hinweisblöcke 1 px Rand
(Fehler: Fehlerfarbe-Mischung wie oben, Info: `--primary-text-color`); Spur 1 px Rand `--primary-text-color`. Empfohlen, klein: `@media (forced-colors: active)`: `.fill { background: Highlight }`,
Spur-Rand `CanvasText`, deaktivierte Taste `GrayText` (Hintergründe entfallen sonst, die Füllung wäre unsichtbar).

**Helle/dunkle Themes:** Bei Themes mit dunkler Karte, aber hellem Akzent oder umgekehrt gilt jedes Paar einzeln (Tabelle). Kein Zusammenfassen („dunkel = Text weiß“).

## 3. Skeleton der Kennzahlen (Ladezustand)

Ziel: gleiche Maße wie der fertige Zustand, kein Layoutsprung beim Wechsel Laden zu Bereit, ruhig statt grell.
- **Form statt Block:** Titelzeile 34 px hoch (feste Zeile), darin ein Balken 22 px hoch, 55 % breit, Radius 6, vertikal mittig. Kennzahlen: **zwei** Platzhalter nebeneinander (Abstand 24, wie `.metrics`),
  je Block 38 px hoch (Label-Balken 10 × ca. 48 px, Wert-Balken 14 × ca. 72 px, Abstand 12 dazwischen, damit 16 + 2 + 20 = 38 stimmt). Unter 320 px untereinander (2 × 38 + 8 = 84, wie heute `84px`). Spur 8 px statisch, unverändert.
- **Steuerungsfläche reservieren:** unter der Spur ein Block in der Höhe der fertigen Tasten (Schmal und kompakt 56 + 8 + 56 = 120; Mittel 56; ≥ 800 rechts 120), gleiche Farbe, Radius 14.
  Ohne ihn springt der Inhalt beim Laden um ca. 120 px. Es sind Platzhalter, keine Buttons und nicht fokussierbar (ändert Inkrement 3 „Slot leer“ nur im Ladezustand).
- **Farbe:** Fläche 8 % `--primary-text-color` (6 % ist auf dunklen Karten kaum sichtbar); nicht-textlicher Platzhalter, kein Kontrastzwang.
- **Animation:** Puls der Deckkraft 1 → 0,55 → 1, 1,6 s, `ease-in-out`, alle Balken im Gleichtakt (kein Wellen-Shimmer, ruhiger, billiger). Spur statisch.
- **`prefers-reduced-motion: reduce`:** keine Animation, Deckkraft fest 0,8. Der Text „Lädt“ (`role="status"`, `aria-busy` genau einmal) bleibt unverändert.
- Der Ladezustand endet beim ersten Zustand oder Fehler; kein künstliches Mindestanzeigen.

## 4. Messmethode: Kontrast der gefüllten Hauptaktion (Mitteltöne)

Rechengrundlage: Mit WCAG-2-Formel erreicht das bessere von Schwarz/Weiß immer ≥ 4,58:1; `contrast-color()` löst Mitteltöne also rechnerisch, **falls** der Browser dieselbe Formel nutzt (nicht garantiert).
Daher nicht annehmen, sondern messen. Kritisch sind außerdem Hover und gedrückt: die 88-%-Mischung bewegt die Fläche zur Textfarbe; bei schwarzem `contrast-color`-Text im hellen Theme dunkelt sie den Grund
und senkt den Kontrast, im dunklen Theme gilt das Spiegelbild bei weißem Text.

**Methode (Playwright im HA-E2E-Layer, nach Theme-Wechsel):** je Theme und Modus (hell/dunkel) für die betonte Taste in Ruhe, Hover, gedrückt:
`getComputedStyle(button)` für `color` und `background-color`, daraus Kontrast nach WCAG (Alphakanäle über `--card-background-color` auflösen). Zusätzlich `CSS.supports("color", "contrast-color(red)")` protokollieren
und beide Pfade betrachten (mit/ohne Unterstützung: ohne gilt `--text-primary-color`). Gleiches Skript für die Paare aus Abschnitt 2 (Fehlersymbol, Info-Hinweis, deaktiviert, Fortschritt, Fokusring).

**Schwellen:** ≥ 4,5:1 bestanden. 3,0 bis 4,49:1 = Mangel „Mittelton“, in einem Issue erfassen (Theme, Wert, Zustand), kein Blocker für v0.1 (Entscheidung des Nutzers: Editor-Hinweis zurückgestellt).
< 3:1 = Blocker-Meldung ans Hauptgespräch, Release-Entscheid beim Nutzer. Messwerte tabellarisch im Abschlussbericht, nur Abweichungen im Fließtext.

**Themes:** HA Standard hell und dunkel (Akzent #03a9f4: weiß 2,6:1, schwarz 8,0:1, ein Pfad ohne `contrast-color` fällt hier durch) sowie 2 bis 3 verbreitete Community-Themes (Auswahl mit dem Nutzer;
Farbwerte nicht schätzen, sondern messen). Optional ein synthetisches Test-Theme mit Akzent um die Leuchtdichte 0,18 (der schwierigste Mittelton) in `dev/homeassistant/config` hinterlegen.

## 5. Sichtprüfung in echter HA (`pnpm ha:up`, E2E-Entitäten aus `configuration.yaml`)

Entitäten: `vacuum.robert` (Zustand über `input_select.robert_zustand`: docked, cleaning, paused, returning, idle, error), `input_number` Akku/Fortschritt, Template-Sensoren Status/Akku/Fortschritt/Fehler.
Template-Entitäten gehören nicht zur Integration `roborock`: Überschreibungen dafür nur per YAML.

- [ ] **Zustände** je Hell/Dunkel: angedockt (Start betont), reinigt (Pause betont, Spinner erst nach 150 ms), pausiert („Fortsetzen“ betont), Fehler (Roboterfehler-Banner + Hinweis, Start aktiv), nicht verfügbar
      (Dev-Tools-Zustand `unavailable` setzen oder Entität deaktivieren: alle Tasten gesperrt, gedämpfte Werte, Hinweiszeile), Konfigurationsfehler (falsche Entität), Ladezustand (Skeleton ohne Sprung beim Wechsel, Höhe vorher/nachher messen).
- [ ] **Breiten** (Containerbreite der `ha-card` in jedem Screenshot notieren): < 320 (Section mit `min_columns` 6 auf Handybreite), 320–479, 480–799, ≥ 800 (Panel-Ansicht). Kein horizontaler Scroll, Tasten ≥ 44 px (Soll 56), „Return to dock“ / „Zum Dock“ ohne Abschneiden, ≥ 800: Sollbild aus Abschnitt 1.
- [ ] **Raster (U-2):** Karte in Abschnitts-Dashboard einfügen; Größenregler zeigt Spalten 6 bis 12 und Zeilen automatisch; keine Konsolenfehler oder Warnungen zu `getGridOptions`; Höhe wächst bei Fehler/Hinweis, Nachbarkarten rücken nach, nichts wird abgeschnitten.
- [ ] **Theme:** HA Standard hell und dunkel, Profil-Theme wechseln, 2 bis 3 weitere Themes; Messskript (Abschnitt 4) laufen lassen, Werte erfassen.
- [ ] **Medien:** `emulateMedia` für `reducedMotion: reduce` (kein Skalieren, Puls, Spinner-Rotation, Füllungsübergang) und `contrast: more` (Ränder, deaktivierte Tasten, Blöcke); wenn möglich `forced-colors`.
- [ ] **Editor-Vorschau:** Dialog öffnen, Reihenfolge Staubsauger-Roboter, Name, Auftrags-Speicher, zugeklappter Aufklapper „Entitäten überschreiben“; Aufklappen, Hilfetexte (`computeHelper`) sichtbar mit „automatisch“, Rollenfelder in `ROLES`-Reihenfolge;
      Feld leeren (zählt als nicht gesetzt); leerer `entity` zeigt Fehlerblock in der Vorschau; Tab-Reihenfolge und Fokusring im Editor, Pflichtmarkierung. Hilfetexte ggf. in der HA-Version der Testinstanz notieren.
- [ ] **Ladezustand-Reset:** Entität in der Vorschau auf eine gültige umstellen nach vorherigem Konfigurationsfehler; es erscheint zuerst das Skeleton, nicht sofort „Nicht verfügbar“ (Bildfolge/Video).
- [ ] **Bedienung:** Tastatur (Tab, Enter, Leertaste) auf allen vier Tasten, Fokusring sichtbar in beiden Modi; ein Befehl ohne Zustandswechsel zeigt nach der Zeitgrenze den Hinweis „Keine Rückmeldung …“ (`role="alert"`, Fokus bleibt).

## Hinweise und Widersprüche

Kein Widerspruch zu `src/layout.test.ts` (Containerabfragen 319/480/800, `grid-template-columns: 1fr 1fr` nur nach der 800-px-Abfrage, keine Breiten-`@media`). Die Skeleton-, Kontrast- und Medienänderungen berühren die Tests nicht.
Offen: das Sollbild ≥ 800 (Abschnitt 1) ist eine Abweichung vom Ist-Stand; U-2 und Konsolenverhalten sind nur in echter HA prüfbar (happy-dom kann es nicht).
