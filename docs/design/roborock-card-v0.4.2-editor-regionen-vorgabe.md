# Gestaltungsvorgabe v0.4.2, Inkremente 18b und 18c: Editor-Felder und Regionen

Bezug: ADR 0008 Z-2, Z-3; AC-247, 248, 250, 273, 277, 280, 284; Mock-up `v0.4.2-layout.html` (Gruppe „Karteneinstellungen“).
Nur Gestaltung. Klassennamen sind Vorschläge. Texte deutsch, i18n-Schlüssel nach Bedarf (Editor bleibt wie bisher nur deutsch).

## 18b: Editor (`roborock-card-editor`, `ha-form` mit `editorSchema(data)`)

**Reihenfolge (oben nach unten):** (1) bestehende Entitätsfelder unverändert (Staubsauger-Roboter, Name, Helfer), (2) Aufklapper
„Entitäten überschreiben“ unverändert, (3) neuer Aufklapper **„Layout“** (`type: "expandable"`, `title`, `icon: mdi:view-dashboard-outline`,
standardmäßig **zu**, damit bestehende Nutzer nichts Neues im Weg haben). Innerhalb „Layout“, wie im Mock-up:

| Gruppe (Trennung per Abstand 16 px, kein eigener Rahmen) | Feld (`ha-form`-Typ) | Beschriftung | Hilfetext |
|---|---|---|---|
| Bereiche | 4 × `boolean` (`areas.map/job/controls/dock`) | „Karte“, „Auftrag“, „Bedienung“, „Dock“ | Karte „Kopf, Kartenbild, Fortschritt“; Auftrag „Auftragsliste“; Bedienung „Start, Pause, Stopp, Räume, Einstellungen“; Dock ohne (Zuordnung laut ADR Z-3; das Mock-up nennt „Kopf“ beim Auftrag, das ist überholt) |
| Anordnung | `select` (`mode: "box"`, 4 Optionen) | „Anordnung“ | Optionen „Standard“, „Gestapelt“, „Karte links“, „Karte rechts“; Vorgabe „Standard“ |
| Spaltenanteil | `select` nur bei `map_left`/`map_right` | „Spaltenanteil (Karte : Rest)“ | Optionen „Automatisch“, „1:1“, „3:2“, „2:1“ (Werte `auto`, `1-1`, `3-2`, `2-1`); Vorgabe „1:1“; bei „Automatisch“: „Die Kartenspalte richtet sich nach dem Seitenverhältnis des Kartenbilds.“ |
| Kartenbild | `boolean` „Höhe folgt Breite“ (Vorgabe aus) | „Höhe folgt Breite“ | „Das Kartenbild wird so hoch, wie sein Seitenverhältnis bei der verfügbaren Breite braucht.“ |
| | `integer` bzw. Selector `number` (`mode: "box"`, `min 120`, `max 4000`, `unit_of_measurement: "px"`) nur bei „Höhe folgt Breite“ an | „Höchsthöhe Kartenbild“ | „120 bis 4000 px. Leer lassen = keine Grenze.“ |

Die Bereichsschalter stehen als eigene kurze Liste (4 Zeilen), jede Zeile ≥ 48 px (Standard von `ha-form`); Reihenfolge = Reihenfolge der Karte
im Standard (Karte, Auftrag, Bedienung, Dock).

**Gesperrter letzter Bereich (AC-247):** Der einzige sichtbare Schalter erhält `disabled: true` (andere bleiben bedienbar). Helfertext **an diesem
Schalter**: „Mindestens ein Bereich muss sichtbar sein.“ (Sekundärtext, ≥ 4,5:1, Standard von `ha-form`; kein Rot, kein Fehler, es ist ein
Zustand). Bei zwei oder mehr sichtbaren Bereichen entfällt der Text ganz (kein Dauerhinweis). Rückfall laut ADR: `p.editor-hint` direkt unter der
Gruppe mit `id`, `aria-describedby` am Schalter. Nicht als Toast, nicht nur per Tooltip. Beim Wechsel von 2 auf 1 sichtbar: Fokus bleibt
am bedienten Schalter (er wird dann gesperrt: `disabled` nimmt Fokus; daher stattdessen `aria-disabled` nur wenn `ha-form` das zulässt, sonst
Fokus auf den Aufklapper-Kopf zurücksetzen und Hinweis lesen lassen: im E2E prüfen).

**Hinweis bei „Standard“/„Gestapelt“ (AC-284):** `ha-alert` `alert-type="info"` unter dem Formular (nicht im Aufklapper versteckt, aber nur
innerhalb „Layout“ sinnvoll: direkt unter dem Feld „Anordnung“), Text exakt wie AC-284: „Bei fester Höhe im Raster erhält das Kartenbild nur
die Resthöhe. Für ein großes Kartenbild ‚Karte links‘ oder ‚Karte rechts‘ wählen oder ‚Höhe folgt Breite‘ mit automatischer Höhe nutzen.“
Erscheint/verschwindet ohne Animation; bei „Karte links/rechts“ nicht gerendert (kein leerer Platz).

**Fehler (AC-280):** `ha-form` `error`-Objekt am Feld „Höchsthöhe Kartenbild“: „Bitte eine ganze Zahl von 120 bis 4000 eingeben.“ (zeigt `ha-form`
unter dem Feld, Fehlerfarbe + Text). Ungültiger Wert wird nicht per `config-changed` gesendet; das Feld behält die Eingabe, bis sie gültig oder
geleert ist. Kein zusätzlicher Alert.

**Weitere Regeln:** Schema ändert sich beim Umschalten (Felder erscheinen/verschwinden): `ha-form` erhält neue Referenz, Fokus bleibt am
bedienten Feld. Vorschau (AC-250) aktualisiert sich per `config-changed` ohne Ladezustand. Alles in HA-Theme (kein eigenes CSS außer
Abstand des Hinweises: `margin-block: 8px 0`). Dark Mode ergibt sich aus HA. Keine eigenen Touch-Ziele nötig (HA-Felder ≥ 48 px).

## 18c: Regionen und Überschriften (Karte)

- Jede sichtbare Region: `section[aria-labelledby]` mit `h2` als erstem Kind. Namen: „Karte“, „Auftrag“, „Bedienung“, „Dock“.
- **Nur Screenreader (`.visually-hidden`, absolut, belegt keine Zelle, kein Tab-Stopp):** „Karte“, „Auftrag“, „Bedienung“ in allen Vorlagen.
  Das gilt auch in „Gestapelt“, „Karte links/rechts“: Optik bleibt ruhig, keine neuen sichtbaren Titel.
- **Sichtbar:** nur „Dock“, die bestehende Überschrift (17/600, `.sechead`) wird zur Region-Überschrift: Element `h3` → `h2`, **Klasse/Stil
  unverändert** (Selektor `.sechead h3` auf `.sechead :is(h2, h3)` erweitern). Optik pixelgleich zu v0.4.1.
- **Bestehende Überschriften anpassen, damit keine Ebene fehlt oder doppelt ist:** Status-Text (`status-view.ts`, bisher `h2`) wird `h3`
  mit identischen Stilen (Selektor `h2` bei Z. 133/145/1621 mitführen), sonst stünden zwei `h2` in „Karte“. „Räume“ (`h3`) und Auftragstitel
  (`h3.job-title`) bleiben `h3` unter „Bedienung“ bzw. „Auftrag“. Stopp-Dialog-`h2` unverändert (eigener Dialog).
- **Dock als eigene Region:** `section.dock` steht als Geschwister der Region „Bedienung“ (nicht darin verschachtelt), sonst gäbe es eine
  Region in einer Region; in „Standard“ bleibt der 12-px-Abstand des Eltern-Rasters wie in v0.4.1.
- **„Standard“ (`display: contents` auf „Karte“ und „Bedienung“):** keine Abstände, Ränder oder Hintergründe an den Regionen; `.visually-hidden`-
  Überschrift muss `position: absolute` sein, damit sie die Gridzellen nicht verschiebt (Abstand 12 px des Rasters sonst +1 Zelle). Zusätzlich
  `role="region"` ausdrücklich setzen (Rückfall für WebKit, falls `display: contents` die Rolle verliert; Namen kommen aus `aria-labelledby`).
- **Neue Vorlagen:** Regionen sind Kästen ohne eigene Fläche oder Rahmen (nur Layout, `min-inline-size: 0`, Abstand `gap: 12px` wie bisher);
  keine zusätzliche Karte-in-Karte-Optik.
- **Fokus:** Region ist kein Tab-Stopp (kein `tabindex`); Reihenfolge = DOM = sichtbar (AC-274). Fokusringe der Kinder unverändert
  (3 px, `--primary-color`/`--rc-accent`); `h2` bekommt kein `tabindex` (anders als `h3#rooms`, das programmatisch fokussiert wird, bleibt).
- **Hell/Dunkel, forced-colors:** keine neuen Farben; versteckte Überschriften sind farblich irrelevant, sichtbares „Dock“ nutzt
  `--primary-text-color` wie bisher.

## Offene Prüfpunkte (Sichtprüfung/E2E)
Pixelvergleich „Standard“ vor/nach 18c (320, 480, 800 px); Screenreader-Regionenliste (4 Regionen, Überschriftenebenen h2 > h3 ohne Sprung);
`ha-form` verknüpft Helfertext des gesperrten Schalters per `aria-describedby`, sonst Rückfall; Fokus nach Sperren des Schalters;
Fehlertext am Zahlenfeld lesbar im Dunkelmodus; Aufklapper „Layout“ per Tastatur; Hinweis AC-284 nur bei Standard/Gestapelt.
