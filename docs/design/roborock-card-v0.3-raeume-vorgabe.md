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

---

# Inkrement 10: Auswahl, Reihenfolge, Wiederholungen, Start

Modus Vorgabe, kein Code. Grundlagen: Abschnitte 1 bis 6 oben, Spec AC-36 bis AC-41, AC-117, DOM-Vertrag im Kopfkommentar von `rooms-selection-view.test.ts` (Tests sind rot geschrieben). Nur bestehende Tokens (`--rc-accent`, `--rc-on-accent`, `--rc-track`, HA-Variablen), keine Hex-Werte außer den Fallbacks der bestehenden Tokens. Zwei neue Pfeil-Icons (Chevron hoch/runter) als eigene Inline-SVGs (20 px, `stroke: currentColor`, `aria-hidden`), keine SF Symbols.

## 7. Aufbau im `.rooms`-Block (Reihenfolge im DOM = visuelle Reihenfolge)
1. `.sechead`: links „Räume“, rechts `n gewählt` (15/400, `--secondary-text-color`), nur bei n ≥ 1, keine Live-Region.
2. `.rooms-chips` (wie Abschnitt 2).
3. `.room-order-group` (nur bei n ≥ 1): Caption „Reihenfolge“ (13/600, `--secondary-text-color`, Abstand oben 16, unten 8), darunter `<ol class="room-order">`, dahinter die unsichtbare Statusregion (7.2).
4. `.room-repeats`: Wiederholungen (7.3), Abstand oben 16. **Immer sichtbar**, auch ohne Auswahl und bedienbar (Vertrag: Standard 1 geprüft ohne Auswahl).
5. `.room-start`: Start-Button (7.4), Abstand oben 16. Immer sichtbar.
6. `.room-error` (7.5) unterhalb des Buttons, Abstand 12. Beim Einblenden darf nichts über ihm springen; Start und Wiederholungen bleiben stabil.
- Abstände nur 4/8/12/16. Innerhalb der Gruppen 8, zwischen Gruppen 16.

## 7.1 Gewählt-Optik der Chips
- `aria-pressed="true|false"`, Handler toggelt. Kein `disabled`. Chip ist jetzt Zeiger-bedienbar (`cursor: pointer`), Hover nur unter `@media (hover: hover)`: Tönung 6 → 10 %; gewählt 16 → 22 %. Aktiv: `scale(.97)`.
- Alle Chips: `border: 2px solid transparent` (gleiche Außenmaße gewählt/ungewählt, kein Sprung). Gewählt: Hintergrund `color-mix(in srgb, var(--rc-accent) 16%, transparent)`, Rand `--rc-accent`, Text `--rc-accent` 16/600. Der 2-px-Rand sichert die UI-Grenze (≥ 3:1 gegen Kartenhintergrund); misst die Sichtprüfung weniger, Text und Rand auf `--primary-text-color` zurückfallen lassen.
- Nummern-Badge: `<span class="room-chip-badge" aria-hidden="true">` **vor** dem Namen, nur im gewählten Zustand gerendert (ungewählt: Element fehlt, Vertrag „leer/abwesend“). 22 px rund, Hintergrund `--rc-accent`, Zahl `--rc-on-accent` 13/600, tabellarische Ziffern, Text allein die Zahl (`"1"`, ohne „×“).
- **Abweichung von Abschnitt 2:** das „×2“-Badge rechts entfällt. Wiederholungen gelten global (eine Wahl für alle Räume), eine Chip-Anzeige wäre falsch und der Vertrag verlangt exakt die Position als Badge-Text.
- Zustand nie nur über Farbe: Zahl, stärkerer Text (600), Rand, `aria-pressed`.
- Zugänglicher Name des Chips: `aria-label` = „Küche, Position 2“ / „Kitchen, position 2“ (beginnt mit dem sichtbaren Namen, WCAG 2.5.3). Ungewählt: kein `aria-label`, Name = Text. Badge ist `aria-hidden`, damit die Zahl nicht doppelt gelesen wird.
- Kontrast: Akzenttext auf 16-%-Tönung und `--rc-on-accent` auf `--rc-accent` je ≥ 4,5:1, in Hell und Dunkel zu messen (nicht annehmen). Einblenden des Badges: `transform: scale(.6) → 1` plus Opacity, 150 ms; Hintergrund 200 ms.
- `@media (prefers-contrast: more)`: gewählt Tönung 24 %, Rand `--primary-text-color`; ungewählt 1 px sichtbarer Rand wie in Abschnitt 2.
- `@media (forced-colors: active)`: Systemfarben statt Tönungen: ungewählt `border-color: ButtonText`, gewählt `border-color: Highlight` mit Randbreite 3 px (Rand statt `box-shadow`, da Schatten entfallen), Badge `Highlight`/`HighlightText`, Fokus `outline-color: Highlight`.

## 7.2 Reihenfolge-Liste `.room-order`
- `<ol class="room-order" aria-label="Reihenfolge|Order">` mit `list-style: none` **und** `role="list"` (Safari/VoiceOver entfernt sonst die Listensemantik). Gruppierte Inset-Fläche: Tönung 6 %, Radius 14, Zeilen durch `--divider-color`-Haarlinie (1 px) getrennt, Innenabstand der Fläche 0.
- `<li>` je gewähltem Raum, Schlüssel = Segment-ID (Listen-`repeat` mit Key, damit der DOM-Knoten und damit der Fokus beim Verschieben erhalten bleiben). Zeile: `display: flex; align-items: center; min-block-size: 52px` (Zeile ≥ 44), Padding-inline 16/4, Gap 8.
- Inhalt: Positionszahl links (nur per CSS-Zähler im `::before`, `content: counter(n) / ""` mit leerem Alternativtext, 15/600, `--secondary-text-color`, 22 px breit), Raumname (flex 1, 16/500, `--primary-text-color`, Umbruch erlaubt, `overflow-wrap: anywhere`), zwei Icon-Buttons rechts. Der `li`-Text enthält **nur** den Raumnamen (Vertrag: kein anderer Raumname im Text).
- Buttons: `<button type="button">` 44 × 44, Radius 22, Icon 20 px, Farbe `--rc-accent`, Hover/Fokus wie Abschnitt 2. `aria-label` de „Küche nach vorn“ / „Küche nach hinten“, en „Move Küche earlier“ / „Move Küche later“. „Nach vorn“ = Chevron hoch (zeigt zur ersten Position), „nach hinten“ = Chevron runter. Kein `title`.
- Randeinträge: erster Eintrag „nach vorn“, letzter „nach hinten“ mit `aria-disabled="true"` (nicht `disabled`: bleibt fokussierbar, Fokus geht nicht verloren, wenn ein Eintrag den Rand erreicht). Optik: Icon `--secondary-text-color` bei 40 % Deckkraft, `cursor: default`, kein Hover; Klick wird ignoriert. Vertrag: kein `tabindex`-Attribut auf den Buttons.
- Fokus nach Verschieben: bleibt auf dem gedrückten Button desselben Raums (gleicher Knoten durch Key). Erreicht er den Rand, bleibt der Fokus dort, der Button ist dann `aria-disabled`; das ist gewollt. Wird ein Raum abgewählt, während sein Button Fokus hat: Fokus auf den Chip des Raums (er ist der Auslöser, bleibt am Chip, da Abwahl dort geschieht).
- Ansage der neuen Position: unsichtbare Statusregion `<div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">` direkt hinter der Liste, Text „Küche ist jetzt Position 2 von 3“ / „Küche is now position 2 of 3“. Wird nur nach Verschieben gesetzt und bei Auswahländerung, Start oder Kartenwechsel geleert. Kein `role="alert"` (der Vertrag erlaubt höchstens einen weiteren Alert, den die Fehlermeldung braucht).
- Bewegung: keine Umordnungsanimation (vermeidet Fokus-/Vestibular-Probleme), Zeilen erscheinen/verschwinden ohne Übergang. Damit ist `prefers-reduced-motion` hier ohne Sonderfall erfüllt.
- Forced-colors: Fläche `Canvas` mit 1 px `CanvasText`-Rand, Trennlinien `GrayText`, Icons `ButtonText`.

## 7.3 Wiederholungen
- Zeile `.room-repeats`: links Label „Wiederholungen“ / „Repetitions“ (16/500, `--primary-text-color`, `id` für `aria-labelledby`), rechts Segment-Steuerung. Container `role="radiogroup"` mit `aria-labelledby` auf das Label (Name enthält „Wiederholungen|Repetitions“).
- Drei `<button type="button" role="radio" aria-checked="true|false">`, Textinhalt exakt `1`, `2`, `3` (keine „×“, kein Zusatztext). Segment: min 56 × 44, Zahl 16/600. Container: Tönung 6 %, Radius 12, Innenabstand 2, Gap 2; aktives Segment: Hintergrund `--card-background-color`, leichter Schatten (`0 1px 2px` aus `--rc-shadow` bzw. Token der Karte), Text `--rc-accent`; Zustand zusätzlich nie nur farbig (Hintergrundfläche + `aria-checked`). Dark Mode: aktives Segment `--card-background-color` hebt sich per 1-px-`--divider-color`-Rand ab, da der Schatten dort kaum trägt.
- Roving tabindex: nur das gewählte Segment `tabindex="0"`, die anderen `-1`. Tab betritt/verlässt die Gruppe als eine Station. Tasten: Pfeil rechts/unten = nächstes, Pfeil links/oben = vorheriges (mit Umlauf 3 → 1), Auswahl folgt dem Fokus (`aria-checked` wandert mit), Home/Ende = 1/3, Leertaste wählt das fokussierte Segment. Klick wählt direkt. Standard 1.
- Entscheidung: Der Wert bleibt bei Fehlschlag erhalten und wird nach Erfolg auf 1 zurückgesetzt.
- Forced-colors: aktives Segment `Highlight`/`HighlightText`, Gruppe 1 px `CanvasText`.

## 7.4 Start-Button „Räume reinigen“
- `<button type="button" class="room-start">`: primäre Aktion des Blocks, aber die Steuerung bleibt die Hauptaktion der Karte (darum keine Vollbreitenaktion über der Steuerung). Vollbreite im Block, `min-block-size: 50px`, Radius 14, Hintergrund `--rc-accent`, Text `--rc-on-accent` 17/600, Fokusring wie alle Tasten. Aktiv: `scale(.98)`, 150 ms.
- **Ohne Auswahl**: `aria-disabled="true"` (kein `disabled`), Hintergrund neutrale Tönung 12 % von `--primary-text-color`, Text `--secondary-text-color`, `cursor: default`, Klick ohne Wirkung. Kein erklärender Zusatztext; die leere Reihenfolge-Gruppe fehlt ohnehin, der „n gewählt“-Zähler fehlt als Hinweis.
- **Wartezustand** (Aufruf läuft): `aria-disabled="true"` plus `aria-busy="true"`, Button bleibt fokussierbar, Farben bleiben Akzent (Deckkraft 0.7), vor dem Label ein 16-px-Ladering (Teilbogen, `currentColor`, Drehung 800 ms linear). **Das Label bleibt „Räume reinigen“** (Abweichung von Abschnitt 3-Muster „Lädt …“: Der Vertrag findet den Button über diesen Namen auch im Wartezustand). Zweiter Klick wird ignoriert. `prefers-reduced-motion: reduce`: Ring steht still (Teilbogen ohne Drehung), Deckkraft bleibt als Hinweis.
- Nach Erfolg: Auswahl und Wiederholungen zurückgesetzt, Button wird wieder `aria-disabled` (leer); Fokus bleibt auf dem Button. Optional (nur falls AC-41 eine Bestätigung deckt): unsichtbare Statusmeldung „Reinigung gestartet“ / „Cleaning started“ in der Statusregion aus 7.2; sonst entfällt sie, die Steuerung zeigt den neuen Roboterzustand.
- Verhalten bei `stale`/nicht erreichbarem Roboter ist im Test nicht festgelegt; Vorschlag: gleiche Verfügbarkeitsregel wie die Steuerung. Entscheidung beim Auftraggeber.

## 7.5 Fehler beim Start
- Persistenter, anfangs leerer Container `<div class="room-error" role="alert">` im `.rooms`-Block (Live-Regionen melden zuverlässiger, wenn sie vor dem Inhalt existieren). Das ist der **eine** zusätzliche `role="alert"`; kein weiterer Alert im Raumbereich. Beim zweiten Fehlschlag wird dieselbe Meldung geleert (beim erneuten Start) und neu befüllt, nie gestapelt.
- Inhalt, wenn gefüllt: Fläche im Stil der bestehenden Fehler der Steuerung (gleiche Fehlerfläche, Fehlerfarb-Token und Icon-Größe 20 px wie dort; nichts Eigenes erfinden), Padding 16, Radius 14, Gap 12. Titel 15/600 „Raumreinigung konnte nicht gestartet werden“ (genau **einmal** im Raumbereich), Hinweis 15/400 `--secondary-text-color`, darunter Button „Neu laden“ (Stil wie Reload in Abschnitt 3: getönt, 44 px, Radius 14, `--rc-accent` 16/600). Genau ein „Neu laden“-Button im Block; Chips bleiben dabei sichtbar.
- „Neu laden“ im Fehlerfall: Chips und Auswahl bleiben stehen, `.rooms` bekommt `aria-busy`, Button `aria-disabled` mit „Lädt …“. Nach dem Laden werden gewählte, nicht mehr vorhandene IDs entfernt, die Reihenfolge der übrigen bleibt (AC-40).
- Die Meldung verschwindet (Entscheidung) bei **Auswahländerung** (Chip an/ab, Verschieben, Kartenwechsel) oder **erneutem Start**. Wiederholungs-Wahl zählt nicht als Auswahländerung (bleibt erhalten, Meldung bleibt). Ob sie bei erfolgreichem Neu laden ebenfalls entfällt, ist offen und nicht getestet; Vorschlag: nein, bis eine der beiden Bedingungen eintritt.
- Fokus: bleibt auf dem Start-Button, wird nicht zur Meldung verschoben (die Live-Region meldet sie). Kein Auto-Ausblenden nach Zeit.

## 8. Größenklassen
- **Kompakt (< 320 px):** gesamter `.rooms`-Block ausgeblendet (inkl. Auswahl, Liste, Start).
- **Schmal (320 bis 479):** alles einspaltig gestapelt. Wiederholungen: Label oben, Segment-Steuerung darunter volle Breite (Segmente `flex: 1`, je ≥ 44 hoch).
- **Mittel (480 bis 799):** `.room-repeats` und `.room-start` in einer Reihe (`display: grid; grid-template-columns: auto 1fr; gap: 12; align-items: end`): Wiederholungen links (Label über der Steuerung), Start-Button füllt den Rest. Liste und Fehler volle Breite darunter bzw. davor wie in 7.
- **Breit (≥ 800):** rechte Spalte, direkt unter der Steuerung (Grid-Zuordnung siehe Abschnitt 1). Die Spalte ist schmal, daher wieder gestapelt wie „Schmal“; die Zeilenzuordnung der Steuerung muss weiter erweitert bleiben, damit Liste und Start die Statusspalte links nicht dehnen.
- Container-Queries bestehend (320/480/800), keine neuen Breakpoints.

## 9. Reduced Motion, Barrierefreiheit (Zusammenfassung)
- `prefers-reduced-motion: reduce`: `transition: none`, kein `scale`, Ladering statisch, keine Badge-Einblendung (sofort sichtbar).
- Alle Bedienelemente ≥ 44 px (Chips 44, Chevron-Buttons 44 × 44, Segmente ≥ 56 × 44, Start 50, Neu laden 44), Fokusring 3 px, sichtbar auf Tönung und Akzent.
- Tab-Reihenfolge: Chips → Reihenfolge-Buttons (nach vorn, nach hinten je Zeile) → Wiederholungen (eine Station) → Start → Neu laden (nur bei Fehler).
- Live-Bereiche gesamt im Raumbereich: eine Statusregion (polite, Verschieben), ein `role="alert"` (Fehler). Chips-/Zähler-Änderungen werden nicht angesagt (Zustand liegt im Button).
- Dark Mode: alle Tönungen aus `color-mix` mit `--primary-text-color` bzw. `--rc-accent`, daher themefähig; Kontrast der Paare (Akzenttext auf Tönung, `--rc-on-accent` auf `--rc-accent`, deaktivierter Start gilt als ausgenommen) in der Sichtprüfung messen.

## 10. Texte und Schlüssel (i18n)
| Schlüssel | de | en |
|---|---|---|
| `rooms_selected_count` | `{n} gewählt` | `{n} selected` |
| `rooms_chip_position` | `{name}, Position {n}` | `{name}, position {n}` |
| `rooms_order_title` | Reihenfolge | Order |
| `rooms_move_earlier` | `{name} nach vorn` | `Move {name} earlier` |
| `rooms_move_later` | `{name} nach hinten` | `Move {name} later` |
| `rooms_moved` | `{name} ist jetzt Position {n} von {total}` | `{name} is now position {n} of {total}` |
| `rooms_repeats_title` | Wiederholungen | Repetitions |
| `rooms_start` | Räume reinigen | Clean rooms |
| `rooms_start_error_title` | Raumreinigung konnte nicht gestartet werden | Room cleaning could not be started |
| `rooms_start_error_hint` | Prüfe die Verbindung zum Roboter. Falls du Räume in der Roborock-App geändert hast, lade sie neu. | Check the connection to the robot. If you changed rooms in the Roborock app, reload them. |
| `rooms_reload`, `rooms_reloading` | wie Abschnitt 6 | wie Abschnitt 6 |

Hinweis zum Vertrag: Der Fehlertitel darf im Raumbereich nur einmal vorkommen (Hinweistext wiederholt ihn nicht). Der Text „Neu laden“ steht nur im Button, nicht im Hinweis.

## 11. Offen für die Sichtprüfung (Inkrement 10)
- Gemessene Kontraste: Akzenttext/Tönung, Badge, Randgrenze gewählter Chip, Segmentgrenze, Hell und Dunkel, `prefers-contrast: more`, `forced-colors`.
- Fokus bleibt nach Verschieben auf dem bewegten Eintrag (inkl. Randfall mit `aria-disabled`).
- Layoutsprung beim Einblenden der Reihenfolge-Gruppe und des Fehlers (Grid-Zuordnung bei 800 px prüfen).
- Mittel-Raster (Wiederholungen neben Start) bei 480 px und Beschriftung der Segmente bei 320 px.

---

# Inkrement 10b: Standard-Reinigungsmodus

Modus Vorgabe, kein Code. Grundlagen: Abschnitte 7 bis 10 oben, Spec AC-112 bis AC-116 und AC-121, DOM-Verträge in den Kopfkommentaren von `default-mode-picker.test.ts` und `default-mode-start.test.ts`. Nur bestehende Tokens (`--rc-accent`, `--rc-on-accent`, `--rc-track`, HA-Variablen). Der Wähler erscheint nur mit SEND_COMMAND (wie `.rooms`) und nur bei konfiguriertem `cleaning_mode_helper`; ohne Konfiguration existiert keines der Elemente unten.

## 12. Platzierung und Aufbau
- Neue Zeile `.rooms-mode` im `.rooms`-Block **zwischen** `.room-repeats` und `.room-start`, Abstand oben 16 (Reihenfolge = Tab-Reihenfolge: Chips → Reihenfolge → Wiederholungen → Standard-Reinigungsmodus → Start). Begründung: beide Einstellungen wirken auf den nächsten Start, der Start-Button schließt den Block ab.
- Aufbau (ein Zeilenmuster mit `.room-repeats`): links `<label for=…>` „Standard-Reinigungsmodus“ / „Default cleaning mode“ (16/500, `--primary-text-color`), rechts natives `<select>` (Vertrag: `.rooms .rooms-mode select`, zugänglicher Name über `<label for>`; kein zusätzliches `aria-label`, damit Name und sichtbarer Text identisch bleiben, WCAG 2.5.3).
- Select: `min-block-size: 44px`, Radius 12, Tönung 6 % von `--primary-text-color`, Rand 1 px `--divider-color`, Text 16/500 `--primary-text-color`, `appearance: none` mit eigenem Chevron-Icon (Inline-SVG 16 px, `currentColor`, `--secondary-text-color`, `aria-hidden`, per Hintergrundbild oder Wrapper-Element, `pointer-events: none`), Innenabstand rechts 36, links 12. `color-scheme: light dark` setzen, damit die native Auswahlliste im Dunkeln stimmt. Kein eigenes Dropdown (native Mobil-Pickers bleiben).
- Unter dem Zeilenpaar, in dieser Reihenfolge und nur bei Bedarf: `.rooms-mode-warning`, `.rooms-mode-empty`, `.rooms-mode-notice` (je volle Breite, Abstand oben 8), danach der Fehler-Container `.rooms-mode-error` (Abstand oben 8, nur gefüllt sichtbar).
- Größenklassen (Container-Queries bestehend, keine neuen Breakpoints):
  - **Kompakt (< 320):** `.rooms` ausgeblendet, damit auch der Wähler.
  - **Schmal (320 bis 479):** gestapelt, Label oben, Select volle Breite darunter, Abstand 8.
  - **Mittel (480 bis 799):** Label links (`auto`), Select rechts füllt den Rest (`grid-template-columns: auto 1fr; align-items: center; gap: 12`), Select rechtsbündiger Text nicht nötig, `max-inline-size: 320px`, `justify-self: end`. Wiederholungen und Mode-Zeile teilen die Labelspalte nicht (kein Subgrid nötig), Start darunter volle Breite. Damit **ändert sich das Mittel-Raster aus Abschnitt 8**: `.room-repeats` und `.room-start` stehen nicht mehr in einer Reihe, sondern `.room-repeats` und `.rooms-mode` stehen als zwei Zeilen untereinander, `.room-start` volle Breite darunter. Begründung: Drei Einträge in einer Reihe sind bei 480 px zu eng (Select-Text „Wischen und Saugen“ plus Segmente plus Start); bei aktivem Wähler gilt das neue Muster, ohne Helfer bleibt das Raster aus Abschnitt 8 unverändert.
  - **Breit (≥ 800):** Spalte schmal, gestapelt wie „Schmal“.
- Optionstexte kommen unverändert aus `hass.formatEntityState` des Selects (Vertrag), keine eigene Übersetzung.

## 13. Zustände
| Zustand | Darstellung |
|---|---|
| bereit | Label + Select, Wert = Helferzustand, **immer bedienbar** (auch `cleaning`, `paused`, `returning`; kein `disabled`), auch während eines laufenden Starts bedienbar. |
| Wert ungültig | Select bleibt sichtbar; **keine Platzhalteroption** (Vertrag: Optionen exakt die gültigen), `selectedIndex = -1`. Direkt darunter `.rooms-mode-warning`: Warn-Icon (20 px, nicht nur Farbe) + Text `„{Wert}“ ist am Gerät nicht verfügbar` / `“{value}” is not available on the device`, 15/400, Wert fett (600), Fläche 12 % Warnfarbe (vorhandenes Warn-/Fehler-Token der Steuerung, nichts Neues), Radius 12, Padding 12. Der rohe Wert steht lesbar im Text; er ist die einzige Stelle, an der der Wert erscheint. Statische Anzeige, kein `role="alert"` (liegt dauerhaft an, nicht Folge einer Aktion). |
| leer | Kein `select`. `.rooms-mode-empty`: Hinweisfläche (Tönung 6 %, Radius 12, Padding 12, Text 15/400 `--secondary-text-color`) mit dem Text aus 15; das Label „Standard-Reinigungsmodus“ bleibt als Überschrift (16/500) darüber, damit der Bereich verständlich bleibt. Kein Alert. |
| nicht verfügbar (Helfer fehlt/`unavailable`/`unknown`) | Kein `select`, kein Label-Paar. `.rooms-mode-notice`: Info-Icon 20 px + Text „Standard-Reinigungsmodus nicht verfügbar – das Gerät entscheidet“ (Gedankenstrich exakt `–`), 15/400 `--secondary-text-color`, Tönung 6 %, Radius 12, Padding 12. **Sichtbar vor dem Start**, sperrt nichts (AC-115). |
| Rückfall beim Start | Derselbe `.rooms-mode-notice` bleibt stehen (er ist schon vorher da); kein zusätzlicher Alert, kein Verschieben. |
| Fehler Wählerwechsel | `.rooms-mode-error`: persistenter, anfangs leerer `<div role="alert">` direkt unter der Zeile; gefüllt: Fehlerfläche wie `.room-error` (Token, Icon 20, Padding 12, Radius 12), nur Text 15/400 „Standard-Reinigungsmodus konnte nicht geändert werden“ / „Default cleaning mode could not be changed“, kein Neu-laden-Button. Select zeigt wieder den alten Wert (folgt dem Hass-Zustand). Verschwindet beim nächsten erfolgreichen Wechsel oder neuem Helferzustand, nie per Zeit. Fokus bleibt am Select. |
| Fehler beim Start (Moduswechsel) | Raumstart: gefüllter `role="alert"` **innerhalb `.rooms`**; Start-Button: gefüllter Alert **innerhalb `.controls`**. Empfehlung: Raumstart nutzt den bestehenden Container `.room-error` mit **einer Textzeile** (ohne Titel „Raumreinigung konnte nicht gestartet werden“ und ohne „Neu laden“, da das Neuladen nichts behebt); `.rooms-mode-error` bleibt dem Wählerwechsel vorbehalten. So bleibt der Raumbereich bei höchstens zwei, im Normalfall leeren, Alerts. Texte siehe 15. Auswahl bleibt erhalten (AC-41); Meldung wird beim erneuten Start oder bei Auswahländerung geleert (wie 7.5). Fokus bleibt auf dem auslösenden Button. |

## 14. Wartezustand während des Moduswechsels (Start)
- Gilt für „Räume reinigen“ und für „Start“ der Steuerung. Der gedrückte Button: `aria-disabled="true"` plus `aria-busy="true"`, bleibt fokussierbar, Label unverändert, Ladering 16 px vor dem Label wie 7.4 (Ring ersetzt vorhandenes Icon in gleicher Breite; **kein Layoutsprung**, Außenmaße fix, `min-block-size` bleibt). Zweiter Klick ohne Wirkung (Vertrag AC-113).
- Der **andere** Start-Button wird nicht gesperrt; Doppelauslösung verhindert die Logik, nicht die Optik. Der Wähler bleibt während des Wartens bedienbar; eine Änderung wirkt erst ab dem nächsten Start.
- Optionaler Hinweis: unsichtbare Statusregion (`visually-hidden`, `role="status"`, `aria-live="polite"`), Text „Reinigungsmodus wird gesetzt …“ / „Setting cleaning mode …“, nur gesetzt während des Wartens, danach leer. Im Raumbereich nutzt sie die bestehende Statusregion aus 7.2 mit; kein weiterer sichtbarer Text, kein zusätzlicher Alert. Nur aufnehmen, wenn die Tests höchstens eine Statusregion im Block verlangen (Vertrag ist dazu stumm; sonst entfällt der Hinweis, der `aria-busy`-Zustand genügt).
- Wartezeit bis 10 s: nach etwa 3 s darf kein weiterer Text erscheinen (Ruhe vor Aktionismus); das Ende (Erfolg oder Fehler) ist durch den Start bzw. die Fehlermeldung erkennbar.
- `prefers-reduced-motion: reduce`: Ring statisch (Teilbogen), Deckkraft 0.7 als Hinweis.

## 15. Texte und Schlüssel (i18n)
| Schlüssel | de | en |
|---|---|---|
| `mode_picker_label` | Standard-Reinigungsmodus | Default cleaning mode |
| `mode_picker_unavailable_value` | „{value}“ ist am Gerät nicht verfügbar | “{value}” is not available on the device |
| `mode_picker_empty` | Passe die Optionen des Helfers an die Optionen des Reinigungsmodus an. | Match the helper's options to the options of the cleaning mode. |
| `mode_picker_notice` | Standard-Reinigungsmodus nicht verfügbar – das Gerät entscheidet | Default cleaning mode not available – the device decides |
| `mode_picker_error` | Standard-Reinigungsmodus konnte nicht geändert werden | Default cleaning mode could not be changed |
| `mode_set_error` | Reinigungsmodus konnte nicht gesetzt werden | Cleaning mode could not be set |
| `mode_invalid_error` | Standard-Reinigungsmodus „{value}“ ist am Gerät nicht verfügbar | Default cleaning mode “{value}” is not available on the device |
| `mode_setting` (optional, Status) | Reinigungsmodus wird gesetzt … | Setting cleaning mode … |

Hinweis zum Vertrag: `mode_picker_unavailable_value` und `mode_invalid_error` dürfen nicht doppelt im selben Alert stehen; der Warnhinweis im Wähler ist kein Alert. Der rohe Wert wird als Text eingesetzt (nie als HTML).

## 16. Tokens, Kontrast, Fokus, Sonderfälle
- Kontrast: Text ≥ 4,5:1 (`--primary-text-color` auf Karte/Tönung 6 %; `--secondary-text-color` auf Tönung 6 % ist zu messen, nicht anzunehmen), Select-Rand und Chevron ≥ 3:1 gegen den Kartenhintergrund (`--divider-color` kann zu schwach sein: dann Rand auf `color-mix(in srgb, var(--primary-text-color) 45%, transparent)`). Warn-/Fehlerflächen: Text `--primary-text-color` auf Tönung, Icon trägt die Signalfarbe; in Hell und Dunkel zu messen.
- Touch ≥ 44 px (Select 44 hoch, volle Zeilenhöhe antippbar, Label ist Klickfläche über `for`).
- Fokus: 3 px Ring wie alle Tasten (`--rc-accent`, Versatz 2), `:focus-visible` auf dem Select; Warn-/Hinweisflächen nicht fokussierbar.
- `@media (prefers-contrast: more)`: Select-Rand 2 px `--primary-text-color`, Tönungen entfallen zugunsten sichtbarer Ränder.
- `@media (forced-colors: active)`: Select `Field`/`FieldText`, Rand 1 px `ButtonText`, Chevron `ButtonText`; Warnfläche 1 px `CanvasText`-Rand (Icon und Text tragen die Bedeutung, nicht Farbe), Fokus `Highlight`.
- Reduced Motion: Wähler selbst hat keine Animation (nur Hintergrundübergang 150 ms, bei `reduce` entfällt er).

## 17. Editorfeld `cleaning_mode_helper`
- Gleicher Abschnitt (Raumreinigung) wie `job_helper`, direkt darunter, optional, Entity-Selector auf Domain `input_select`, **ohne** Integrationsfilter (Test).
- Label (de): „Standardmodus-Helfer“ (Test verlangt „Standardmodus“); en: „Default mode helper“.
- Hilfetext (de, enthält die geforderten Begriffe „vor jedem Start“, „input_select“, „Optionen“, „Reinigungsmodus“): „Die Karte setzt diesen Modus vor jedem Start. Einmal in Home Assistant als input_select anlegen; seine Optionen müssen Optionen des Geräte-Selects „Reinigungsmodus“ entsprechen (z. B. vacuum, vac_and_mop, mop). Ohne Helfer entscheidet das Gerät.“
- Hilfetext (en): „The card sets this mode before every start. Create it once in Home Assistant as an input_select; its options must match options of the device select “Cleaning mode” (e.g. vacuum, vac_and_mop, mop). Without a helper the device decides.“
- Begründung: Der Editor ist statisch (`computeHelper` kennt keine Entitätszustände). Darum generisch mit Beispielwerten; die erkannten Optionen des Selects erscheinen nicht. Das ist eine bewusste, kleine Abweichung von AC-112 („Optionswerte des erkannten Selects“) zugunsten eines statischen Hinweises; ein dynamischer Hinweis ist nur mit Hass-Zugriff im Editor möglich und gehört, falls gewünscht, in eine Spec-Anpassung. Hinweis: Der deutsche Test sucht „Reinigungsmodus“ wörtlich, daher in de nicht „Reinigungs-Modus“ o. Ä.
- Schlüssel: `editor_cleaning_mode_helper_label`, `editor_cleaning_mode_helper_helper`.

## 18. Abweichungen vom DOM-Vertrag und Offenes
- Keine Abweichung vom DOM-Vertrag des Wählers. Abweichung nur im Raster (Abschnitt 12, Mittel) mit Begründung dort; Tests prüfen kein Raster.
- Offen für die Sichtprüfung: Kontraste (Select-Rand, Warn-/Hinweisflächen, Hell/Dunkel), Layoutsprung beim Einblenden von Warnung/Fehler, `selectedIndex = -1` im Safari/iOS (leere Anzeige), Rastermaße bei 480 px, Alert-Anzahl im Raumbereich gegen die Tests (Wiederverwendung von `.room-error` für Moduswechsel-Fehler), Status-Hinweis nur falls Tests ihn zulassen.

---

# Inkrement 10c: Einstellungsbereich (Disclosure)

Modus Vorgabe, kein Code. Grundlagen: Spec „Nachtrag: Einstellungsbereich“ (AC-128 bis AC-133), DOM-Vertrag im Kopfkommentar von `settings-disclosure.test.ts` (Tests sind rot geschrieben), Abschnitte 7 bis 18 oben. Wiederholungen und Standardmodus-Wähler behalten Aufbau und Verhalten (7.3, 12 bis 16), nur der Ort ändert sich. Nur bestehende Tokens (`--rc-*`, HA-Variablen), keine Hex-Werte. Muster: Disclosure wie iOS „Einstellungen“-Zeile, kein Akkordeon, kein Dialog.

## 19. Aufbau und Position (DOM-Reihenfolge = Tab-Reihenfolge)
`.sechead` → `.rooms-chips` → `.room-order-group` → **`.rooms-settings`** → `.room-start` → `.room-error` / `.room-start-hint` / `.rooms-mode-notice`.
- `.rooms-settings` (Wrapper, nur wenn Räume angezeigt werden, nie im Leer-/Fehlerzustand, AC-34), Abstand oben 16. Gruppierte Inset-Fläche wie `.room-order`: Tönung 6 %, Radius 14, `overflow: clip`. Kopfzeile und Panel liegen in derselben Fläche, getrennt durch eine 1-px-`--divider-color`-Haarlinie, sobald das Panel offen ist.
- Kopfzeile `.rooms-settings-toggle`: native `<button type="button">`, volle Breite (`inline-size: 100%`), `min-block-size: 52px` (≥ 44), Padding-inline 16, Gap 8, `display: flex; align-items: center`, Hintergrund transparent, keine eigene Rahmung. Ganze Zeile ist die Klickfläche.
- Inhalt der Kopfzeile, von links: Titel „Einstellungen“ / „Settings“ (16/500, `--primary-text-color`, links, `flex: 0 0 auto`); `.rooms-settings-summary` (15/400, `--secondary-text-color`, `flex: 1`, rechtsbündig, `min-inline-size: 0`, Umbruch erlaubt, `overflow-wrap: anywhere`, keine Ellipse, damit nichts abgeschnitten wird); Chevron ganz rechts.
- Chevron: Inline-SVG 20 px, `stroke: currentColor`, `--secondary-text-color`, `aria-hidden="true"`, `focusable="false"`. Zu: zeigt nach unten; offen: um 180° gedreht (`transform: rotate(180deg)`, 200 ms `ease-out`). Zustand liegt in `aria-expanded`, nie nur im Symbol.
- Panel `.rooms-settings-panel` (`id` per `aria-controls`): Padding 16 (oben 12), Gruppen im Panel mit Abstand 16, Zeilenmuster von `.room-repeats` und `.rooms-mode` unverändert. Im Panel entfällt der eigene Abstand oben der ersten Zeile (sonst doppelter Abstand). Reihenfolge im Panel: `.room-repeats`, dann `.rooms-mode` samt Warnung, Leer-Hinweis, Fehler (12 bis 16 gelten dort unverändert). Zu: Attribute `hidden` **und** `inert`; offen: keines von beiden.
- Bleibt außerhalb: Chips, Reihenfolge, `.room-start`, `.room-error`, `.room-start-hint`, `.rooms-mode-notice` (AC-128, AC-132). `.rooms-mode-notice` (Helfer nicht verfügbar) steht unterhalb von `.room-start`, wie der Vertrag es verlangt, nicht im Panel.

## 20. Zusammenfassung in der Kopfzeile
- Text: `{n}×, {Modus}` bei gültigem Wähler; `{n}×` ohne Wähler (kein Helfer oder nicht verfügbar); bei Warnung/Leer/Fehler `{n}×, ⚠ Standardmodus prüfen` / `{n}×, ⚠ Check default mode`. Modus lokalisiert wie im Wähler (`formatEntityState`), n folgt dem Regler, Zeichen „×“ (U+00D7), Komma plus Leerzeichen.
- Warnung: `<span class="rooms-settings-warning">` mit Warn-Icon (SVG 16 px, `aria-hidden`, Farbe Warn-Token der Steuerung, Dreieck mit Ausrufezeichen, nicht nur Farbe) und Text; Text bleibt `--primary-text-color` und 15/600, damit Kontrast und Gewicht tragen, das Icon trägt die Signalfarbe. Verschwindet ohne Animation, sobald die Ursache entfällt. Bereich klappt nie automatisch auf (AC-131).
- Der zugängliche Name entsteht aus dem sichtbaren Text („Einstellungen 1×, Nur Saugen“); **kein** `aria-label` auf dem Button, damit Name und sichtbarer Text identisch bleiben (WCAG 2.5.3). Keine Live-Region für die Zusammenfassung.
- Schmal (320 bis 479): Titel und Chevron in einer Zeile, Zusammenfassung darf unter den Titel umbrechen (Kopfzeile wächst, `min-block-size` bleibt, Padding-block 8). Kein Kürzen mit Auslassung.

## 21. Zustände
| Zustand | Darstellung |
|---|---|
| zu | Panel `hidden inert`, Chevron unten, `aria-expanded="false"`, Fläche Tönung 6 %. |
| offen | Panel sichtbar, Chevron oben, `aria-expanded="true"`, Haarlinie zwischen Kopfzeile und Panel. |
| Warnung (zu oder offen) | Zusammenfassung zeigt Warn-Icon + „Standardmodus prüfen“; im offenen Panel zusätzlich Warnung/Leer-Hinweis/Fehler wie 13. Fläche bleibt gleich. |
| Fokus | `:focus-visible`: Ring 3 px `--rc-accent`, Versatz -3 px (nach innen, weil `overflow: clip` einen äußeren Ring abschneiden würde), Radius der Fläche folgt. Fokus bleibt nach dem Umschalten auf dem Button. |
| Hover | nur `@media (hover: hover)`: Hintergrund der Kopfzeile `color-mix(in srgb, var(--primary-text-color) 6%, transparent)`, Übergang 150 ms. |
| Active | Hintergrund 10 %, kein `scale` (Zeile ist volle Breite, Skalierung wirkte unruhig). |
| gesperrt/Laufzeit | Kopfzeile ist **nie** deaktiviert, auch nicht bei laufendem Start (AC-130); nur die Sperren des Wiederholungsreglers im Panel (AC-125) gelten weiter. |
Laden/leer/Fehler hat der Bereich selbst nicht (er erscheint nur, wenn Räume sichtbar sind).

## 22. Bewegung
- Aufklappen: Höhe 0 → Inhaltshöhe plus Opacity 0 → 1, **Dauer 200 ms** (Obergrenze 250 ms), `cubic-bezier(.2,.8,.2,1)`; Zuklappen 180 ms, `ease-in`. Technik freigestellt (z. B. `grid-template-rows: 0fr → 1fr` auf dem Wrapper); `hidden`/`inert` wird erst **nach** Ende der Zuklapp-Animation gesetzt, beim Aufklappen **vor** Beginn entfernt, damit nichts Unsichtbares fokussierbar bleibt.
- Kein Animieren beim Wiederherstellen des gemerkten Zustands (erstes Rendern) und bei jedem Rendern ohne Nutzeraktion.
- `prefers-reduced-motion: reduce`: keine Höhen- und Opacity-Animation, Chevron wechselt sofort (`transition: none`), Hintergrund-Hover ohne Übergang.
- Kein Layoutsprung außerhalb: Chips, Reihenfolge und Kopfzeile behalten Position und Maße; einzig `.room-start` und was darunter steht, rückt um die Panelhöhe nach unten (erwartet). Kopfzeilenhöhe ändert sich beim Umschalten nicht. Beim Aufklappen kein Scrollen des Fensters.

## 23. Raster (Container-Queries bestehend, keine neuen Breakpoints)
- Kompakt (< 320): `.rooms` ausgeblendet, damit auch der Bereich.
- Schmal (320 bis 479): Panel gestapelt: Wiederholungen (Label oben, Segmente volle Breite, 44 hoch), darunter Wähler (Label oben, Select volle Breite).
- Mittel (480 bis 799): **bisherige Anordnung bleibt**, nur im Panel: `.room-repeats` und `.rooms-mode` als zwei Zeilen untereinander (Label links `auto`, Steuerung rechts), Abstand 12. Das frühere „Wiederholungen neben Start“ aus Abschnitt 8 entfällt endgültig; `.room-start` steht **außerhalb** unten in voller Breite, Abstand oben 16. Ohne Wähler steht im Panel nur die Wiederholungszeile.
- Breit (≥ 800): rechte Spalte, schmal, daher Panel gestapelt wie „Schmal“; Zeilenzuordnung der Steuerung bleibt erweitert, damit der Bereich die Statusspalte links nicht dehnt. Kopfzeile volle Spaltenbreite.

## 24. Kontrast, Tokens, Typografie
- Typo: Titel 16/500, Zusammenfassung 15/400 (Warnung 15/600), Panel-Labels 16/500 wie bisher. Tokens: `--primary-text-color`, `--secondary-text-color`, `--divider-color`, `--rc-accent` (nur Fokus), Warn-Token der Steuerung. Tönungen per `color-mix` aus `--primary-text-color`, damit hell/dunkel themefähig sind. Radien 14 (Fläche); Abstände 4/8/12/16.
- Messen in Hell und Dunkel (nicht annehmen): `--secondary-text-color` auf Tönung 6 % und 10 % (Zusammenfassung) ≥ 4,5:1; Chevron und Fokusring ≥ 3:1; fällt `--secondary-text-color` darunter, Zusammenfassung auf `--primary-text-color` mit Gewicht 400 umstellen.
- `prefers-contrast: more`: Fläche mit 1 px `--primary-text-color`-Rand statt Tönung, Haarlinie `--primary-text-color`, Zusammenfassung `--primary-text-color`.
- `forced-colors: active`: Fläche `Canvas` mit 1 px `CanvasText`-Rand, Haarlinie `GrayText`, Chevron `ButtonText`, Fokus `outline: 3px solid Highlight`, Warn-Icon `CanvasText` (Text trägt die Bedeutung), Hover entfällt.

## 25. i18n-Schlüssel
| Schlüssel | de | en |
|---|---|---|
| `settings_title` | Einstellungen | Settings |
| `settings_summary` | `{n}×` / `{n}×, {mode}` | `{n}×` / `{n}×, {mode}` |
| `settings_summary_check_mode` | `{n}×, Standardmodus prüfen` (Icon vor „Standardmodus“) | `{n}×, Check default mode` |
Der Titel bleibt als eigener Text vor der Zusammenfassung; „Standardmodus prüfen“/„Check default mode“ steht nur in der Kopfzeile (Vertrag), nicht im Panel.

## 26. Platz für v0.4 (nur Skizze, kein Code)
Im Panel kommen unterhalb von `.rooms-mode` weitere Zeilen im **selben** Muster (Label links, natives `<select>` rechts, Mittel/Breit wie 23): Wisch-Modus, Wisch-Intensität, Saugstärke, Abstand je 12 (Zeilen) bzw. 8 (Label-zu-Select, schmal). Gruppen: Wiederholungen/Modus (Auftrag) zuerst, danach Gerätewerte; optional Haarlinie zwischen Gruppen. Die Zusammenfassung wächst dann um Werte; Kürzung bei schmaler Breite regelt der v0.4-Entwurf (Umbruch erlaubt, nicht abschneiden).

## 27. Abweichungen vom DOM-Vertrag und Sichtprüfung
- **Keine Abweichung** vom DOM-Vertrag. Die Raster-Änderung (23) betrifft nur CSS; Tests prüfen kein Raster.
- Zusätzlich aus Inkrement 11 in der Sichtprüfung abdecken: (a) Auftrags-Hinweise (`role="alert"`) bleiben außerhalb des Panels sichtbar und stapeln sich nicht mit `.room-error`/`.rooms-mode-error`; Alert-Anzahl im Raumbereich prüfen, Meldung wie 7.5/13 gestaltet (Fehlerfläche, Icon 20, Padding, Radius), kein Layoutsprung; (b) Editorfeld „Auftrags-Helfer (optional)“ direkt über `cleaning_mode_helper` (Reihenfolge wie Abschnitt 17; der Code folgt dem), Label, Hilfetext und Fokus wie 17, hell/dunkel.
- Offen für die Sichtprüfung: gemessene Kontraste (24), Fokusring innen bei `overflow: clip`, Animation 200 ms und Reduced-Motion, 44-px-Höhe bei 320 px mit umbrechender Zusammenfassung, Start-Taste-Verschiebung ohne weiteren Sprung, Safari/VoiceOver (Ansage „erweitert/reduziert“, `inert` im Panel), Raster bei 480 und 800 px.

---

# Inkrement 14: Auftragsliste und Stopp-Dialog

Modus Vorgabe, kein Code. Grundlagen: Spec AC-67/68, AC-71 bis AC-87, AC-119, AC-120, DOM-Vertrag im Kopfkommentar von `run-list-view.test.ts`, Abschnitte 1 bis 27. Nur bestehende Tokens (`--rc-accent`, `--rc-fill`, `--rc-track`, `--rc-on-accent`, `--error-color`-Mischung der Fehlerflächen, HA-Variablen). Neue Icons nur als Inline-SVG (20 px, `stroke: currentColor`, `aria-hidden`, `focusable="false"`): leerer Kreis, Kreis mit Punkt, Kreis mit Haken, Uhr. Keine SF Symbols.

## 28. Position und Aufbau des Auftragsbereichs
- Reihenfolge im `.view`-Grid: Karte, Status, Fortschritt/Fehler, **Auftrag**, Steuerung, Räume. Der Auftrag ist Zustandsinformation zum laufenden Lauf und steht vor den Bedienelementen. Ohne Lauf und ohne abgeschlossenen/abgebrochenen Lauf (AC-81) wird der Bereich **gar nicht gerendert** (kein Leerblock, kein „Kein Reinigungsauftrag aktiv“); er bleibt nach Ende bis zum nächsten Lauf stehen (AC-71, AC-76).
- `<section class="job" role="region" aria-label="Reinigungsauftrag|Cleaning job" aria-busy>` (Fläche: Tönung 6 %, Radius 14, Padding 16, Gap 12). Reihenfolge im DOM: (1) Kopf `.job-head`: sichtbare Überschrift (17/600, gleicher Text wie der aria-label) und rechts das Ende-Etikett (28.3); (2) `.job-summary` **außerhalb** des `<ol>`; (3) `<ol class="job-list" role="list">`; (4) unsichtbare Statusregion (28.4). Alle Hinweise (28.1) stehen in `.job-summary`, nicht in Zeilen.
- Breit (≥ 800, AC-84 „neben dem Kartenbild“): Die Kartenzeile teilt sich in zwei Spalten (Karte links ca. 3fr, Auftrag rechts 2fr, `grid-row: 1`, `align-self: stretch`); ohne Auftragsbereich bleibt die Karte wie bisher über die ganze Breite. Die Liste scrollt dort **intern** (`max-block-size` = Kartenhöhe, `overflow-y: auto`, `overscroll-behavior: contain`), die Zusammenfassung bleibt oben stehen; bei Raumwechsel wird die aktive Zeile mit `block: "nearest"` sichtbar gehalten (bei Reduced Motion ohne weiches Scrollen). Die Zeilenzuordnung von Status/Steuerung/Räumen unter der Karte bleibt unverändert.
- Mittel und Schmal (< 800): einspaltig, volle Breite, **kein** Innenscroll; die Karte wächst mit der Raumzahl (AC-84: keine horizontale Scrollleiste, Namen brechen um).
- Sehr klein (Container ≤ 319, AC-85): `.job-list` ausgeblendet (`display: none`), Kopf-Überschrift ausgeblendet; bleiben: aktiver Raum, „x von n erledigt“ und „Nächster: X“ in `.job-summary` (Padding 12). Ab ≤ 239: dieselben drei Zeilen, 15/400, Etiketten als Icon plus Text darunter umbrechend; nichts abschneiden.

## 28.1 Zusammenfassung `.job-summary` (Reihenfolge der Zeilen)
1. Aktiver Raum: Icon „Kreis mit Punkt“ + Raumname 17/600 `--primary-text-color` (Plan und Rückfall). Nach Ende des Laufs entfällt die Zeile.
2. Fortschritt: „2 von 3 erledigt“ (15/400 `--secondary-text-color`, `tabular-nums`, Zahlen 600 `--primary-text-color`). Zusätzlich ein schmaler Balken (4 px, `--rc-track`/`--rc-fill`, `aria-hidden`) nur ab ≥ 320; kein zweiter Prozentwert (der Fortschritt des Laufs steht schon im Bereich „Fortschritt“). Im Rückfall (AC-77, AC-80) **kein** „x von n“.
3. „Nächster: X“ (15/400; „Nächster:“ secondary, Name 500 primary). Entfällt, wenn kein Raum offen ist, nach Abbruch und im Rückfall (AC-72, AC-76, AC-77).
4. Hinweise (je eine Zeile: Icon 16 px + Text 15/400, Abstand 8, keine Fehlerfläche, kein `role="alert"`):
   - „unterwegs: X“ (Durchfahrt, AC-74), Icon Pfeil.
   - „X läuft abweichend von der Reihenfolge“ (AC-73; Text enthält **klein geschrieben** die Wendung „abweichend von der Reihenfolge“, der Test sucht sie so).
   - Rückfall: „Reihenfolge nicht bekannt“ (AC-77 bis AC-79).
   - Verlauf nicht abrufbar (AC-80): „Erledigte Räume: nicht ermittelt“ (die Wendung „nicht ermittelt“ muss zusammenhängend stehen; kein Satz wie „… nicht ermittelt werden“).

## 28.2 Zeilen (`<li>`, Status nie nur Farbe)
- `li` trägt `aria-label="<Raum>, <Status>, <Pos> von <n>"` (Status: offen/läuft/erledigt). Rückfall: nur `„<Raum>, <Status>“`, **ohne** Positions-Rest (Entscheidung), und keine sichtbaren Nummern. Inhalt der Zeile nicht doppelt vorlesen: innere Spans bleiben als Text, das Label gewinnt.
- Zeile: `display: flex; align-items: center; gap: 12; min-block-size: 48px; padding: 8px 16px`; Haarlinien `--divider-color` zwischen den Zeilen (Inset-Liste wie `.room-order`, Zeilen sind keine Schaltflächen: kein Hover, kein Zeiger). Aufbau: Positionszahl (nur Plan; CSS-Zähler im `::before`, `content: counter(n) / ""`, 15/600 secondary, 22 px breit, `tabular-nums`), Name (flex 1, 16/500 primary, `overflow-wrap: anywhere`, kein Abschneiden), rechts Status-Symbol 20 px plus Statuswort 13/600.
- Status: **offen** hohler Kreis, `--secondary-text-color`, Wort „offen“; **läuft** Kreis mit Punkt, `--rc-accent`, Wort „läuft“, Zeile mit Tönung `color-mix(in srgb, var(--rc-accent) 12%, transparent)`, Name 600; **erledigt** gefüllter Kreis mit Haken, `--rc-fill`, Wort „erledigt“. Keine Durchstreichung, keine Verblassung des Namens (Kontrast). Wiederholungen (AC-75) ändern die Zeile nicht. Die Statuswörter sind auch bei ≤ 479 sichtbar.
- „Abgebrochen“: Der zuletzt laufende Raum bleibt „offen“ (Spec); keine eigene Zeilenoptik, die Aussage trägt das Etikett im Kopf.
- Bewegung: Statuswechsel einer Zeile Symbol/Hintergrund 200 ms (`ease-out`), bei `prefers-reduced-motion: reduce` sofort. Keine Umsortier-, keine Dauer- oder Puls-Animation.

## 28.3 Weitere Zustände
| Zustand | Darstellung |
|---|---|
| Laden (AC-82) | `aria-busy="true"` auf der Region; Überschrift steht, darunter **drei** Platzhalterzeilen (`aria-hidden`, 48 px, Radius 14, Tönung wie `.skeleton`) plus ein Platzhalter für die Zusammenfassung (20 px hoch, 60 % breit). **Ohne Animation**: `.job .skeleton { animation: none }` (kein Puls, keine Wanderung), damit nie Dauerbewegung entsteht; Fläche = reservierte Höhe, kein Sprung. Kein `li`. `aria-busy` fällt bei Daten oder Fehler weg. Kein Spinner, keine Live-Ansage. |
| Leer (AC-81) | Bereich fehlt (siehe 28). Keine Fehlermeldung, auch nicht ohne Verlauf. |
| Läuft | wie 28.1 und 28.2. |
| Abgeschlossen (AC-71) / Abgebrochen (AC-76) | Etikett rechts im Kopf: Pille (13/600, Radius 12, Padding 4 × 8): „Abgeschlossen“ mit Haken-Icon in `--rc-fill`-Tönung 12 %; „Abgebrochen“ mit Stopp-/Kreuz-Symbol in Tönung 6 %; Text `--primary-text-color` (Kontrast wird gemessen, Symbol trägt die Signalfarbe). Beim Lauf fehlt die Pille. |
| nicht aktuell (AC-83) | Pille „nicht aktuell“ mit Uhr-Icon im Kopf (gleiche Optik wie „Abgebrochen“, Tönung 6 %). Zeilen und Zusammenfassung bleiben unverändert sichtbar; nur das Text-Etikett, keine Abdunkelung (Kontrast). Steuerung bleibt unberührt. Kein Alert. |
| Fehler/Unterbrochen (AC-120) | Gehört **nicht** in den Auftragsbereich (dort kein Fehlertext, `filledAlerts` bleibt leer). Das bestehende `.error-banner` der Karte zeigt Titel „Fehlertext F“ und davor/dahinter das Wort „Unterbrochen“ (Etikett 13/600 im Banner) nur, solange das Vacuum `error` oder `paused` meldet; verschwindet sonst ohne Animation. Ohne bekannten Text nur „Unterbrochen“ (kein leerer Titel). Banner-Optik unverändert (Icon 20, Padding 12/16, Radius 14). |

## 28.4 Live-Region (AC-87)
- Genau eine `<p class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">` **innerhalb** der Region, außerhalb von `<ol>` und Zusammenfassung. Anfangs leer (keine Ansage beim Seitenaufbau). Text nur bei Wechsel des aktiven Raums: „Jetzt: Küche“ / „Now: Kitchen“. Keine Änderung bei Fortschritt, Durchfahrt, Pille oder Ladezustand, und der Knoten wird bei Re-Renders nicht neu aufgebaut. Kein `role="alert"` im Bereich.

## 29. Typografie, Tokens, Abstände
- Stufen: Überschrift 17/600, Raumname aktiv 17/600, Zeilenname 16/500, Hinweise und Fortschritt 15/400, Statuswort und Pille 13/600, Positionszahl 15/600; `font-family: inherit`, Ziffern `tabular-nums`. Abstände 4/8/12/16.
- Farben: Text `--primary-text-color`, Nebentext `--secondary-text-color`, Linien `--divider-color`, Akzent `--rc-accent`/`--rc-fill`, Flächen per `color-mix` aus `--primary-text-color` (Hell/Dunkel mitgetragen). Kontrast Text ≥ 4,5:1, Symbole ≥ 3:1 in Hell und Dunkel (messen: `--secondary-text-color` auf Tönung 6 % und 12 %-Akzent).
- `prefers-contrast: more`: Zeilenfläche mit 1 px `--primary-text-color`-Rand, Haarlinien `--primary-text-color`, aktive Zeile zusätzlich Rand 2 px links. `forced-colors: active`: Fläche `Canvas` mit 1 px `CanvasText`, Linien `GrayText`, Symbole `CanvasText` (Form und Wort tragen die Bedeutung), aktive Zeile Rand 3 px `Highlight`, Pillen 1 px `CanvasText`.

## 30. Stopp-Dialog (AC-119)
- Auslöser: Start im Zustand `idle` nach gestopptem Raumlauf. Natives `<dialog>` im Shadow-Root der Karte, per `showModal()` geöffnet; `aria-labelledby` auf den Titel (`h2`, 17/600), Text darunter 15/400 `--primary-text-color` exakt wie im Spec-Satz (Test vergleicht ihn). Titel (neu): „Raumreinigung wurde gestoppt“ / „Room cleaning was stopped“.
- Fläche: `--card-background-color`, Radius 20, `padding: 0` am `<dialog>` **selbst** (damit ein Klick auf die Backdrop-Fläche den `<dialog>` als Ziel trifft und schließt; ein Klick im Inhalt trifft den inneren `.dialog-body`, `padding: 24`, und schließt nicht). Breite `min(100% - 32px, 360px)`, zentriert, `max-block-size: calc(100dvh - 32px)` mit `overflow-y: auto`. Schatten weich (`0 8px 32px` aus `--primary-text-color` 20 %), im Dunkel zusätzlich 1 px `--divider-color`-Rand.
- Backdrop: Verdunkelung `rgb(0 0 0 / 0.4)` (bewusst fester Wert: ein themeabhängiger Mix würde im Dunkel aufhellen) plus `backdrop-filter: blur(8px)` unter `@supports`. `prefers-reduced-transparency`/ohne Blur: nur Verdunkelung.
- Tasten (genau zwei, gestapelt, Vollbreite, Gap 8, `min-block-size: 50px`, Radius 14, 17/600): **„Zum Dock“** zuerst im DOM, Fokus beim Öffnen, Akzentfläche (`--rc-accent`/`--rc-on-accent`) = ungefährliche Standardaktion; **„Ganze Reinigung starten“** darunter, getönt (Akzent 12 %, Text `--rc-accent`). Beide ≥ 44 px, per Tastatur auslösbar, Fokusring 3 px `--rc-accent`, Versatz 2.
- Schließen: Escape (`cancel`) und Klick auf den Backdrop schließen ohne Aufruf; kein sichtbares X. Danach Fokus zurück zur Start-Taste (explizit setzen, nicht nur auf Browserverhalten verlassen). Fokus bleibt im Dialog (nativ). Hintergrund `inert` über `showModal()`.
- Bewegung: Einblenden Opacity 0 → 1 und `scale(.96 → 1)`, 200 ms `cubic-bezier(.2,.8,.2,1)`, Ausblenden 150 ms; bei `prefers-reduced-motion: reduce` ohne Übergang. Forced-colors: Rand 1 px `CanvasText`, Tasten `ButtonFace`/`ButtonText` mit 1 px Rand, Fokus `Highlight`.
- Zustand beim Auslösen: „Ganze Reinigung starten“ nutzt den Wartezustand aus 14 (`aria-disabled`/`aria-busy` an der Start-Taste, Dialog schon geschlossen); Fehler erscheinen wie sonst im Steuerungs-Alert.

## 31. Texte und Schlüssel (i18n)
| Schlüssel | de | en |
|---|---|---|
| `job_title` | Reinigungsauftrag | Cleaning job |
| `job_progress` | `{done} von {total} erledigt` | `{done} of {total} done` |
| `job_next` | Nächster: {room} | Next: {room} |
| `job_status_open` / `_running` / `_done` | offen / läuft / erledigt | open / running / done |
| `job_item_label` | `{room}, {status}, {pos} von {total}` / Rückfall `{room}, {status}` | `{room}, {status}, {pos} of {total}` |
| `job_done_label` / `job_aborted_label` | Abgeschlossen / Abgebrochen | Completed / Aborted |
| `job_stale` | nicht aktuell | not up to date |
| `job_out_of_order` | `{room} läuft abweichend von der Reihenfolge` | `{room} runs out of order` |
| `job_passing` | unterwegs: {room} | passing through: {room} |
| `job_order_unknown` | Reihenfolge nicht bekannt | Order not known |
| `job_done_unknown` | Erledigte Räume: nicht ermittelt | Done rooms: not determined |
| `job_active_announce` | Jetzt: {room} | Now: {room} |
| `error_interrupted` | Unterbrochen | Interrupted |
| `stop_dialog_title` / `_body` | Raumreinigung wurde gestoppt / Spec-Satz AC-119 | Room cleaning was stopped / EN sentence |
| `stop_dialog_start_all` / `_dock` | Ganze Reinigung starten / Zum Dock | Start full cleaning / Return to dock |

## 32. Offene Gestaltungsfragen und Sichtprüfung
- (a) **Breite Anordnung** (AC-84): „neben dem Kartenbild“ ändert das bisherige Vollbreiten-Raster der Karte (Karte ca. 60 %, nur solange ein Auftrag existiert); Kartenhöhe und Ratio springen beim Lauf-Start/-Ende. Alternative ohne Sprung: Auftrag bleibt in der rechten Spalte unter der Steuerung. Entscheidung beim Auftraggeber/Architect, die Spec nennt „neben dem Kartenbild“.
- (b) Hierarchie im Dialog: Standard (Fokus) „Zum Dock“ filled, „Ganze Reinigung starten“ tonal; die erwartete Aktion ist zweite Wahl. Alternative: beide tonal. Beschriftung bestätigt der Nutzer ohnehin in der Abnahme (Spec).
- (c) Text des Dialogtitels und der englische Satz stehen nicht in der Spec; Wortlaut zu bestätigen.
- (d) Rückfall ohne Nummern und ohne „von n“ ist eine Gestaltungsentscheidung (Spec nennt nur Label-Anfang); „x von n“ entfällt dort, weil n unbekannt ist.
- Sichtprüfung: gemessene Kontraste (Zeilen-Tönungen, Pillen, Backdrop), Fokus-Rückgabe an Start (WebKit), Innenscroll und `scrollIntoView` bei 800 px mit 12 Räumen, lange Raumnamen bei 320 px, `inert`/Fokusfalle des Dialogs in HA-Companion-App, Reduced Motion, Forced Colors, Container ≤ 319/239 px.

## 33. Drag & Drop der Reihenfolge (Inkrement 10d, AC-134 bis AC-139)
Ergänzt Abschnitt zur Reihenfolge-Liste (`.room-order`). Hooks laut Kopfkommentar `rooms-order-drag.test.ts` und `order-drag-styles.test.ts` unverändert. Gilt nur bei ≥ 2 gewählten Räumen. Tasten „nach vorn/hinten“ bleiben Weg für Tastatur und Screenreader; Aussehen und Maße der Tasten ändern sich nicht.

**33.1 Griff `[data-drag-handle]`**
- Erstes Element der Zeile (vor Nummer und Name), `<span aria-hidden="true">`, ohne `tabindex`, 44 × 44 px (`inline-size`/`min-block-size` 44px), zentriert. Symbol: eigenes Raster aus 2 × 3 Punkten (Inline-SVG, 20 px, `currentcolor`), kein SF Symbol.
- Farbe wie die Positionszahlen (`color-mix` Sekundärtext 60 % mit `--primary-text-color`, ≥ 3:1 als UI-Symbol). Optische Lage: `margin-inline-start: -12px`, damit die Zeile nicht breiter wird; Zeilen ohne Griff (1 Raum) bleiben unverändert.
- `cursor: grab`, bei `:active` und während des Ziehens `grabbing`. Hover (nur `@media (hover: hover)`): Kreis 44 px mit `--rc-track`-Tönung. `touch-action: none` ausschließlich hier; `user-select: none`, `-webkit-touch-callout: none`. Wischen auf Name, Tasten, Rest der Zeile scrollt wie bisher.
- Gesperrt (`[data-disabled="true"]`, AC-138): `opacity: 0.4`, `cursor: default`, `touch-action: auto` (Scrollen über dem gesperrten Griff möglich), kein Hover. Sperre ist wie bei `button[aria-disabled]` nur dargestellt, keine Ansage.
- Keine Hex-Werte in den Regeln von Griff, `[data-dragging]` und `[data-drop-marker]` (Test AC-139): nur Tokens, Fallbacks `currentcolor`/ohne Hex.

**33.2 Angehobene Zeile `li[data-dragging="true"]`**
- Position `relative`, `z-index: 1`, deckender Grund `color-mix(in srgb, var(--primary-text-color) 6%, var(--card-background-color))` (optisch wie die Liste, aber nicht durchsichtig), Radius 12 px, Schatten sparsam: `0 4px 14px color-mix(…20 % …)` plus 1-px-Ring `--divider-color`. Kein Skalieren, keine Drehung; Transform nur `translateY(…)` per Inline-Stil, ohne Transition (Test).
- `transition`: nur `box-shadow, background-color` 150 ms (Test verlangt Dauer ≤ 200 ms, nie auf `transform`). Trennlinie oben/unten der Zeile entfällt. `user-select: none`. Andere Zeilen bewegen sich nicht (ADR).

**33.3 Einfügemarke `[data-drop-marker]`**
- Nicht-`li`, `aria-hidden="true"`, `pointer-events: none`, absolut in der (relativ positionierten) Liste, Höhe 3 px, Radius 2 px, `inset-inline: 8px`, am Anfang ein Punkt Ø 8 px (Form, nicht nur Farbe). Farbe: `color-mix(in srgb, var(--primary-color, currentcolor) 65%, var(--primary-text-color, currentcolor))`; das hebt den Kontrast zur Kartenfläche über 3:1, auch bei HA-Standardblau (reines `#03a9f4` auf Weiß ≈ 2,4:1).
- Lage: auf der Trennlinie zwischen zwei Zeilen, vertikal per `transform: translateY(var(--rc-drop-y))` (Wert aus der Messung, kein Layout je Frame). Eintrittsposition n: ist n ≤ Ausgang, Oberkante von Zeile n der aktuellen Anordnung; sonst Unterkante von Zeile n. Am Listenrand liegt sie innen an der ersten/letzten Kante.
- Wechsel zwischen Positionen: `transition: transform 120ms cubic-bezier(0.32, 0.72, 0, 1)`.

**33.4 Rückkehr `li[data-settling="true"]`** (Loslassen und Abbruch)
- Beim Ende wird `data-dragging` entfernt, `data-settling="true"` gesetzt und die Zeile gleitet von ihrem sichtbaren Versatz (bei Commit relativ zur neuen DOM-Position, FLIP) auf `transform: none`: `transition: transform 180ms cubic-bezier(0.32, 0.72, 0, 1)` (Kurve wie übrige Karte, federnd durch Überschwung-freies Ausrollen), Schatten blendet in 150 ms aus. Entfernen des Attributs per `transitionend` **und** Timer (≈ 220 ms), weil `transitionend` ohne Animation nie feuert.
- `prefers-reduced-motion: reduce`: `[data-dragging], [data-settling], [data-drop-marker] { transition: none }`; Zeile springt, Marke erscheint und verschwindet sofort; `data-settling` darf entfallen oder sofort entfernt werden.

**33.5 Kontraste und Modi**
- Hell/Dunkel: nur Theme-Tokens, daher gleichwertig; Schatten in Dunkel zusätzlich durch Ring und helleren Grund tragend.
- `prefers-contrast: more`: Marke 4 px, Griff `--primary-text-color`, Ring der Zeile 2 px `--primary-text-color`.
- `forced-colors: active`: Marke `background: Highlight`; Zeile `background: Canvas`, `outline: 2px solid Highlight`, `box-shadow: none`; Griff `ButtonText`, gesperrt `GrayText`.

**33.6 Antworten auf offene Fragen des test-engineers**
1. **Einfügemarke bei Ziel = Ausgangsposition: ja, sichtbar.** Die Spec sagt, die Marke zeige die Position, an der der Eintrag landet; „bleibt an seinem Platz“ ist ein gültiges Ziel. Ein Ausblenden würde beim Ziehen über den Ausgangsplatz flackern und den Nutzer im Unklaren lassen, ob Loslassen etwas ändert. Lage: Oberkante der Ausgangszeile (Regel 33.3). Kein eigenes Aussehen; „unverändert“ zeigt sich daran, dass beim Loslassen nichts passiert und es keine Ansage gibt (AC-136). Testbar: während des Ziehens immer genau eine Marke.
2. **Hook der Rückkehr:** `data-settling="true"` an der betroffenen `li`; höchstens eine, entfernt nach Ende der Rückkehr (Timer ≈ 220 ms). Nie gleichzeitig mit `data-dragging`. Auch bei Abbruch gesetzt. Nicht als Test-Voraussetzung für die Ansage oder die Reihenfolge nutzen.
3. **Loslassen: letzte Bewegung, nicht die `pointerup`-Koordinate.** Der Nutzer sieht die Marke der letzten Bewegung; „was gezeigt wird, passiert“. `pointerup` kann leicht abweichen (Abheben beim Finger, Mausklick-Zittern, synthetische Ereignisse mit Koordinate 0), dann landete der Raum anders als angezeigt. Commit nimmt daher den zuletzt gemeldeten Vorschau-Index; `pointerup` beendet nur.

Sichtprüfung 10d (offen, nicht automatisiert): Touch auf iOS/Android Companion App (Scrollen neben dem Griff, kein Kontextmenü beim Drücken), Hell/Dunkel/High-Contrast/Forced Colors, Marke ≥ 3:1 gemessen im HA-Standardtheme, Rückkehr-Animation, Reduced Motion, Zeile mit langem Raumnamen bei 320 px.
