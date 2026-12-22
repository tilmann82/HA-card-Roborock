# Gestaltungsvorgabe: Roborock-Karte v0.3, Inkrement 9 (Bereich „Räume“, Chips ohne Auswahl)

Modus Vorgabe, kein Code. Grundlagen: `roborock-card-ui.md` (Chips 44 px, Radius 22, Abstand 8), Mock-up `karte-raeume-auftrag.html` (`.chip`, `.sechead`), Spec AC-33 bis AC-35, AC-40, DOM-Vertrag aus `rooms-view.test.ts`. Nur bestehende Tokens (`--rc-*`, HA-Variablen), keine Hex-Werte, keine neuen Icons.

## 1. Position und Aufbau
- Reihenfolge im `.view`-Grid: Karte, Status (+ Kartenwähler), Fortschritt/Fehler, Steuerung, **Räume** (letzter Block). Die Räume sind Vorbereitung der Reinigung, die Steuerung bleibt die Hauptaktion.
- Kompakt (< 320 px): Bereich ausgeblendet (Kurzfassung, siehe UI-Richtung). Schmal und Mittel (320 bis 799): einspaltig unter der Steuerung, volle Breite. Breit (≥ 800): rechte Spalte, direkt unter der Steuerung; die Grid-Zeilenzuordnung der Steuerung (`row 2 / span n`) um die Räume erweitern, damit die linke Spalte (Status) nicht gedehnt wird.
- `.rooms` (`<section>`, `aria-labelledby` auf die Überschrift, `aria-busy`): Kopfzeile `.sechead` (flex, `space-between`, baseline, Gap 12): links Überschrift „Räume“ / „Rooms“ (`h3`-Optik 17/600, `--primary-text-color`), rechts der Platz für „n gewählt“ (Inkrement 10, jetzt nicht rendern). Darunter `.rooms-chips` mit `role="group"` und `aria-label` „Räume“ / „Rooms“. Abstand Kopf zu Chips 12, Block zu Block 16 (Grid-Gap).
- Ohne SEND_COMMAND: `.rooms` wird gar nicht gerendert (kein leerer Platz, kein Grid-Eintrag).

## 2. Chip-Form (trägt Auswahl in Inkrement 10)
- `<button type="button" class="room-chip" aria-pressed="false">`. Schon jetzt `aria-pressed`, aber ohne Handler; Tippen tut nichts, kein Hover-/Active-Effekt, `cursor: default`. Kein `disabled` (würde ausgegraut und aus der Tab-Reihenfolge entfernt). Text = nur Raumname, im Button ein `<span class="room-chip-name">`; ein leerer Platz `<span class="room-chip-badge">` entsteht erst in Inkrement 10 (Reihenfolge-Nummer links, Wiederholung als „×2“ rechts).
- Maße: `min-block-size: 44px`, `padding-inline: 16px`, `border-radius: 22px`, `gap: 8px`, `max-inline-size: 100%`; Name `overflow-wrap: anywhere`, bei sehr langen Namen Umbruch auf höchstens zwei Zeilen (`line-clamp: 2`), Chip wächst dann in der Höhe.
- Liste: `display: flex; flex-wrap: wrap; gap: 8px`. Umbruch statt horizontalem Scrollen (Scroll versteckt Räume, Fokus/Zoom-Probleme). Bei vielen Räumen (> 12) bleibt der Umbruch; kein Innenscroll, die Karte wächst.
- Optik Ruhezustand: Hintergrund `color-mix(in srgb, var(--primary-text-color, #1c1c1e) 6%, transparent)` (wie `--rc-track`), Text `--primary-text-color`, 16/500, Zeilenhöhe 1.25, kein Rand, kein Schatten. Gewählt (später, nur festgelegt): Tönung `color-mix(in srgb, var(--rc-accent) 16%, transparent)`, Text `--rc-accent` 16/600, Nummer-Badge 22 px rund `--rc-accent`/`--rc-on-accent`. Zustand nie nur über Farbe: Nummer plus `aria-pressed`.
- Kontrast: Text auf 6-%-Tönung ≥ 4,5:1 (`--primary-text-color` erfüllt es in Hell und Dunkel); Chip-Grenze zum Kartenhintergrund ist reine Tönung, daher bei `prefers-contrast: more` und `forced-colors: active` 1 px Rand `--primary-text-color` bzw. `CanvasText`. Akzenttext auf Tönung (später) in der Sichtprüfung messen, Fallback `--primary-text-color`.
- Fokus: `:focus-visible { outline: 3px solid var(--primary-color, #0a64c8); outline-offset: 2px }` wie alle Tasten; Tab-Reihenfolge = visuelle Reihenfolge.

## 3. Zustände (gleiche Außenmaße, kein Layoutsprung)
- **Laden** (`aria-busy="true"` auf `.rooms`): Überschrift bleibt stehen, darunter `.rooms-chips` mit **drei** Platzhalter-Chips (`.skeleton`, `aria-hidden="true"`, 44 px hoch, Breiten 72/96/84 px, Radius 22, gleiche Tönung wie vorhandene Skeletons). Nach dem Laden bleibt die erste Zeile gleich hoch (44 px). `aria-busy` wird bei Erfolg und Fehler entfernt bzw. auf `false` gesetzt. Kein Spinner.
- **Räume**: Chips wie oben, in Segmentreihenfolge.
- **Leer/Fehler** (`.rooms-empty`, ein Block für beide Fälle, gleicher Aufbau): gruppierte Fläche (Tönung 6 %, Radius 14, Padding 16, Gap 12, Text zentriert nicht; linksbündig), Titel 15/600, Erklärung 15/400 `--secondary-text-color`, dann Button „Neu laden“. Kein `role="alert"`, keine Live-Region, keine Fehlerfarbe: Ursache ist meist Konfiguration, kein Notfall; Info-Icon `infoIcon` 20 px `--secondary-text-color` vor dem Titel (dekorativ, `aria-hidden`). Beide Fälle benennen die Roborock-App.
- **Neu laden** (Sekundärtaste, getönt, `min-block-size: 44px`, Padding 0 16, Radius 14, Text `--rc-accent` 16/600 auf 12-%-Akzenttönung, Fokusring wie oben): bei Klick sofort `disabled`-ähnlich über `aria-disabled="true"` (bleibt fokussierbar, Doppelklick wird ignoriert) und Text „Lädt …“ / „Loading …“; `.rooms` bekommt wieder `aria-busy`, Block und Platzhalter-Chips behalten die Höhe (Mindesthöhe des Leerblocks halten). Nach Erfolg ersetzen die Chips den Block; Fokus geht auf `.rooms`-Überschrift bzw. bleibt am Button, falls wieder leer. Bewegung: Wechsel Block/Chips ohne Animation.
- **Kartenwechsel** (AC-40): wie Laden, bestehende Chips weichen den Platzhaltern (nie alte Räume unter neuer Karte).
- **Stale** (`.view[data-stale]`): Chips wie Ruhezustand, Text `--secondary-text-color`; keine eigene Warnung.

## 4. Typografie, Abstände, Bewegung
- Stufen: Überschrift 17/600 (Headline), Chip 16/500, Leertitel/-text/Button 15, `font-family: inherit`. Abstände nur 4/8/12/16.
- Container-Queries wie bestehend (320/480/800); in der breiten rechten Spalte bleiben Chips umbrechend, keine Spaltenraster.
- Übergänge nur an der späteren Auswahl (Hintergrund 200 ms, `scale(.97)` beim Drücken); in Inkrement 9 nur Button-Druck. `prefers-reduced-motion: reduce`: `transition: none`, kein `scale`.

## 5. Barrierefreiheit
- Region mit Überschrift, Gruppe mit Label, Chips als Buttons mit `aria-pressed`. Skeletons `aria-hidden`; Lade- und Leerzustand ohne Live-Ansage (nur `aria-busy`), damit kein Alert-Spam bei jedem Kartenwechsel.
- Reload-Button hat sichtbaren Namen; im Ladezustand `aria-disabled="true"` plus geänderter Text. Touch-Ziele alle ≥ 44 px.

## 6. Texte und Schlüssel
| Schlüssel | de | en |
|---|---|---|
| `rooms_title` | Räume | Rooms |
| `rooms_empty_title` | Keine Räume gefunden | No rooms found |
| `rooms_empty_hint` | Benenne deine Räume in der Roborock-App und lade dann neu. | Name your rooms in the Roborock app, then reload. |
| `rooms_error_title` | Räume konnten nicht geladen werden | Rooms could not be loaded |
| `rooms_error_hint` | Prüfe die Verbindung. Räume ohne Namen in der Roborock-App erscheinen hier nicht. | Check the connection. Rooms without a name in the Roborock app do not appear here. |
| `rooms_reload` | Neu laden | Reload |
| `rooms_reloading` | Lädt … | Loading … |

Hinweis: Der Test erwartet „neu laden“/„reload“ als Buttonname; im Ladezustand ändert sich der Name, der Test klickt aber vorher. Zwei Klicks hintereinander gehen am selben Knoten ein, daher `aria-disabled` statt Neuaufbau des Buttons.

Offen für die Sichtprüfung: Kontrast Chip-Tönung/Text hell und dunkel (gemessen), Höhe Leerblock gegen Platzhalter-Chips, Grid-Zuordnung bei 800 px mit/ohne Räume.
