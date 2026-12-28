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

## 18d: Leerzustand, Banner-Lage, Skelett je Bereich (AC-265, AC-268, AC-269)

**Banner-Lage (AC-265, `bannerPlace`).** Genau ein Banner (`.error-banner`, `role="alert"`, Muster `errorBanner`) je Karte:
mit „Karte“ am Ende der Region „Karte“ (unter Kopf/Spur, wie v0.4.1); ohne „Karte“, mit „Bedienung“ als erstes Kind **innerhalb** der Region
„Bedienung“ direkt über `.controls` (nie zwischen „Auftrag“ und „Bedienung“, nie im Dock); weder noch: kein Banner, kein `role="alert"`.
„Nicht verfügbar“ ohne „Karte“: `.notice`-Muster (Icon + `.notice-title` „Nicht verfügbar“ + `.hint` wie `unavailable_hint`/`unavailable_stale_hint`)
statt Banner, gleiche Lage. Stil unverändert (14 px Radius, 12/16 px Innenabstand, ≥ 44 px, `--error-color`-Mischung 12 %); Abstand zur
Bedienung = Rasterlücke 12 px, keine eigenen Margins. Wechselt die Lage (Bereich ein-/ausgeblendet), rendert Lit neu, kein Doppel-Alert.

**Leerzustand (AC-268, `areaHasContent` für alle sichtbaren Bereiche falsch).** Ersetzt die Bereiche vollständig, ein einziges
`.notice.info`-Element (Muster `configError`: Icon, `.notice-title`, Hinweis 15/400), kein leeres Rechteck, kein Skelett, kein `role="alert"`:
`role="status"` (höflich, kein Fokusraub, nicht fokussierbar, kein `tabindex`). Aufbau: Titel = Bereichsnamen, Hinweis = Aufforderung.
| Sichtbar (nur) | Titel de / en | Hinweis de / en |
|---|---|---|
| Dock | „Dock: nichts anzuzeigen“ / „Dock: nothing to show“ | „Keine Dock-Entität gefunden. Im Karteneditor prüfen.“ / „No dock entity found. Check the card editor.“ |
| Auftrag | „Auftrag: nichts anzuzeigen“ / „Job: nothing to show“ | „Kein Auftrag verfügbar. Entitäten im Karteneditor prüfen.“ / „No job available. Check the entities in the card editor.“ |
| Karte oder Bedienung (Sauger unbekannt) | siehe Konfigurationsfehler `config_error_title` | `config_error_hint` (bestehend) |
| Mehrere | Namen mit „, “ und „ und “ (en „, “ / „ and “), z. B. „Auftrag und Dock: nichts anzuzeigen“ | „Entitäten im Karteneditor prüfen.“ / „Check the entities in the card editor.“ |
Namen aus `region_*` bzw. Dock-Überschrift (keine neuen Namen). Neue i18n-Schlüssel: `empty_title`, `empty_hint`, `empty_hint_dock`, `empty_hint_job`.

**Skelett je Bereich (AC-269, kein Layout-Sprung).** Platzhalter nur für sichtbare Bereiche, mit den **bereits vorhandenen** Maßen:
Karte = `.skeleton.map-block` (Rahmenverhältnis `--rc-map-ratio`, `max-block-size: 60svh`) + `.status-header`-Skelett (Titel 34 px, Metriken 38 px)
+ `.skeleton.track`; Auftrag = `.job-skeleton` (Summary 20 px, 3 Zeilen à 48 px, statisch, ohne Puls); Bedienung = `.skeleton.controls-block`
(120 px); Dock wie bisher (Dock-Skelett/Sperre, AC-237). Alle vier sichtbar = v0.4.1-Skelett pixelgleich. Mindesthöhen sichern ein Fehlen
des Inhalts ab: Bildfläche ≥ 120 px (Spec Z-Entscheidung), Bedienungsskelett ≥ 120 px, Leerzustand ≥ 44 px (Notice). Skelett und fertiger
Zustand teilen dieselben Region-Elemente (`section.region-*`), nur der Inhalt wechselt, daher keine Verschiebung der Nachbarbereiche; keine
Übergangsanimation außer dem vorhandenen `fade-in` 150 ms. `prefers-reduced-motion`: Puls (1,6 s) entfällt, wie in v0.4.1.
Nicht verfügbar: je sichtbarem Bereich der bestehende Zustand (Karte: `unavailable` mit Icon und Hinweis; Bedienung: gesperrt; Dock: „Roboter nicht verfügbar“).

**Barrierefreiheit.** Genau ein `role="status"` zum Laden (bestehend, `.visually-hidden`, „Lädt“/„Loading“, `aria-busy="true"` am Platzhalter;
Skelettbalken `aria-hidden`). Region-Namen bleiben (Regionenliste), leere Regionen entfallen komplett (kein leerer Landmark). Banner ist
`role="alert"` nur bei Fehler/Unterbrechung; Leerzustand und Nicht-verfügbar-Hinweis `role="status"`; nie beide gleichzeitig für dieselbe Meldung.
Fokus: kein Element im Leer-/Ladezustand fokussierbar, Fokus springt nicht beim Wechsel Skelett → Inhalt (Fokus bleibt auf bedienter Kontrolle,
falls vorhanden). Kontrast: Titel/Hinweis `--primary-text-color` auf getönter Fläche ≥ 4,5:1; Skelett (8 % Text-Mischung) ist dekorativ.
**Hell/Dunkel:** nur HA-Variablen und `color-mix` mit `--primary-text-color`/`--error-color` (Fallbacks wie im Bestand), keine Hex-Werte neu.
Tokens: Abstände 12/16 px, Radius 14 px (Notice) bzw. 6/12 px (Skelett), Schrift 17/600 Titel, 15/400 Hinweis. Container ≥ 320 px:
Text umbricht (`overflow-wrap: anywhere`), keine feste Breite.

## 18e: Vorlagen Gestapelt, Karte links, Karte rechts (AC-251 bis AC-257, AC-259, AC-264, AC-274, AC-275)

Quellen: ADR 0008 Z-4 (Entscheidung A, R-1 Option a), `planLayout`/`autoColumn` (`core/layout.ts`), Mock-up `v0.4.2-layout.html`.
Nicht Teil von 18e: „Automatisch“ (18g, setzt Spaltenbreiten per Inline-Stil, die Klemmung steckt schon in `autoColumn`), Bildhöhe „folgt Breite“/feste Höhe (18f).

**Aufbau (Container-Query auf die Kartenbreite, 800 px).**
- **< 800 px, jede Vorlage:** eine Spalte `grid-template-columns: minmax(0, 1fr)`, Reihenfolge Karte, Auftrag, Bedienung, Dock (AC-251). Kein Spalten-Container.
- **Gestapelt ab 800 px:** wie < 800 px, Bildfläche und alle Bereiche über die volle Breite (AC-253); Padding 24 px wie bisher (`.view`).
- **Karte links/rechts ab 800 px, Karte + mindestens ein weiterer Bereich (`kind: "split"`):** zwei Spalten `.layout-column` im Raster der `.view`.
  Karte links: Spalte 1 = Karte, Spalte 2 = Auftrag, Bedienung, Dock. Karte rechts gespiegelt. Sonst `stack` (AC-256, keine leere Spalte).
- **Abstände:** Spalten- und Zeilenabstand = bisherige `.view`-Lücke 16 px (Bestand Z. 20; 18c nennt 12 px, hier gilt der Bestandswert); Abstand liegt außerhalb der Spalten,
  keine Trennlinien, keine Flächen oder Rahmen an Spalten und Regionen. In Stack/Split sind Regionen Kästen (`display: grid; gap: 16px; min-inline-size: 0`),
  „Standard“ behält `display: contents` (18c). Spalten: `display: grid; gap: 16px; align-content: start; align-self: start; min-inline-size: 0` (Höhe = eigener Inhalt, kein Strecken; 18f überschreibt).
- **Eingrenzen (Regressionsschutz „Standard“):** `ha-card` wird benannter Container `rc-card`; der Block `@container (min-width: 800px)` wird zu `@container rc-card (min-width: 800px)`,
  alle darin enthaltenen Platzierungsregeln (`.map` Höchsthöhe 360 px, `.job`/`.rooms`/`.controls`-Zeilen, `.placeholder`-Raster) zusätzlich auf `.view[data-layout="standard"]` bzw. `.placeholder[data-layout="standard"]`.
  Sonst griffen sie in Spalten ≥ 800 px (z. B. 2:1 bei 1 400 px) und kappten die Karte auf 360 px (AC-259).

**Spaltenanteile (AC-257, AC-264) mit Klemmung der Nachbarspalte (R-1 a).** Anteil Karte : Rest als Attribut/Variable (z. B. `data-ratio="1-1|3-2|2-1"`, Standard `1-1`).
Spuren: Karte links `minmax(0, A fr) minmax(320px, B fr)`, Karte rechts `minmax(320px, B fr) minmax(0, A fr)`. Die Nachbarspur wird so unflexibel, wenn ihr Anteil unter 320 px fällt; die Kartenspur nimmt den Rest.
Feste Anteile hängen nicht vom Ausschnitt oder von Karte/Zustand ab (AC-264); nur die Höhe der Bildfläche ändert sich.
| Kartenbreite | 1:1 (Karte : Rest) | 3:2 | 2:1 |
|---|---|---|---|
| 800 px (Summe 736) | 368 : 368 | 416 : 320 (geklemmt) | 416 : 320 (geklemmt) |
| 1 000 px (Summe 936) | 468 : 468 | 562 : 374 | **616 : 320** (geklemmt statt 624 : 312, AC-261) |
Das Verhältnis gilt exakt (±2 %) erst ab 864 px (3:2) bzw. 1 024 px (2:1); darunter gewinnt die 320-px-Grenze. E2E AC-257 deshalb bei 1:1 mit 800/1 000 px, 3:2 und 2:1 bei ≥ 1 100 px,
und AC-261/R-1 bei 1 000 px, 2:1 → 616 : 320 (±2 px). Summe aller Spuren = Kartenbreite − 2 × 24 − 16.

**Kartenbild.** `.map` in Stack/Split: `max-block-size: 60svh` bei jeder Breite (kein 360-px-Deckel), Breite 100 % der Spalte, Verhältnis aus `--rc-frame-ratio`, sonst `--rc-map-ratio` (erbt von `.view`, unverändert; Prüfpunkt: wirkt 2/1 im Split-Leerzustand zu flach, nur dort `3 / 2`).
Banner, Kopf und Spur bleiben in der Karten-Region/-Spalte (18d, `bannerPlace`); ohne Karte steht das Banner in „Bedienung“ (Rest-Spalte).

**Kompaktklasse und Spalten-Container.** Im Split ist jede `.layout-column` Container (`container-type: inline-size`); unbenannte `@container`-Regeln (Dock-Raster 2 Spalten 280–479 px, Moduszeile 480–799 px, Kompakt < 320 px) richten sich damit nach der Spaltenbreite.
Wegen der Klemmung ist keine Spalte schmaler als 320 px, die Kompaktklasse (AC-85, Räume ausgeblendet) greift im Split nie, alle Bedienelemente bleiben. Unter 800 px und in Stack gibt es keine Spalten-Container (Karte = Container wie bisher).
Unter 800 px (Beobachter meldet verspätet): `.layout-column { display: contents }`, bei `data-side="right"` zusätzlich Kartenspalte `order: -1`, damit nie eine falsche Lage sichtbar wird.

**Skelett im Split (AC-269, aus Review 18d).**
- Im Laden-Zustand sitzt das Dock **in seiner Spalte** (Rest, letzte Position), nicht hinter dem Platzhalter: nur bei „Standard“ bleibt das Dock Geschwister hinter `.placeholder` (v0.4.1); sonst wird es in `renderLayout` mitgegeben.
- `.placeholder[data-layout]` in Stack/Split: `display: contents` (nimmt `aria-busy`/`role="status"` mit, die Statuszeile bleibt `.visually-hidden`/absolut). Die `.layout-column` sind dann direkte Raster-Kinder der `.view` und teilen die Spurregeln oben, daher identische Spaltenbreiten wie im fertigen Zustand.
  Die Standard-Skelettregeln (Zeilen `.placeholder .map-block/.status-header/.track/.controls-block`) bleiben auf `[data-layout="standard"]` beschränkt; in Spalten fließen die Blöcke einspaltig untereinander.
- `.skeleton.map-block`: gleiche Variable `--rc-map-ratio`, `max-block-size: 60svh`, `inline-size: 100%` der Spalte (Bestand, keine Änderung).
- Auftrags-Skelett: Wrapper `.job` mit Padding 16 px, Radius 14 px, Fläche `--rc-track`, Gap 12 px wie der fertige Auftrag; Inhalt Summary 20 px + 3 Zeilen à 48 px (Lücke 8 px), statisch ohne Puls. In Stack/Split kein `min-block-size: 240px`, kein `contain: size`, keine innere Bildlaufleiste (das gilt nur „Standard“), Höhe = natürlicher Inhalt.
  Kein Höhensprung: Skelett-Höhe 16 + 20 + 8 + 3 × 48 + 2 × 8 + 16 gegen den fertigen Auftrag mit drei Räumen messen (E2E, ±1 px je Zeile); größere Abweichung nur über die Zeilenzahl im Skelett korrigieren.
- Controls-Skelett: Höhe 120 px (56 px bei Spaltenbreite 480–799 px, über die Spalten-Query) wie der fertige Zustand in derselben Spaltenbreite.

**DOM- und Fokusreihenfolge (AC-274).** DOM = sichtbare Reihenfolge = Fokus: kein `order`, kein `grid-column`/`grid-row`-Umstellen im fertigen Split. Karte links: Karte zuerst; Karte rechts: Rest-Spalte zuerst, Karte im DOM **zuletzt**
(`planLayout.columns` = `[rest, map]`). Tab läuft Spalte für Spalte links nach rechts, innerhalb von oben nach unten; einspaltig von oben nach unten (< 800 px und Stack immer Karte zuerst). Spalten und Regionen sind keine Tab-Stopps.
Wechsel zwischen Stack und Split verschiebt die Spalten mit `repeat(columns, key)` (gleiches `<img>`, kein Neuladen); Fokus bleibt am bedienten Element.

**Touch, Kontrast, Bewegung (AC-275).** Alle Schaltflächen/Chips/Dock-Kacheln ≥ 44 px Höhe und Breite in allen Spaltenbreiten (Bestandsregeln, nichts verkleinern); Kontraste unverändert (nur HA-Variablen, keine neuen Farben, keine Hex-Werte).
Kein `transition` auf `grid-template-columns`, Spaltenbreite, `aspect-ratio`, Höhe oder `order`; Vorlagenwechsel ohne Animation, `prefers-reduced-motion` ohnehin unberührt.
**320 px:** < 800 px immer einspaltig `minmax(0, 1fr)` mit `min-inline-size: 0` an Regionen/Spalten, langer Text umbricht (`overflow-wrap: anywhere` bestehend), kein waagrechter Bildlauf, keine Überlappung (320/600/800/1 000 px, hell und dunkel).

## 18f: Kartenbild-Höhe (AC-258, 260, 263, 278, 279, 281, 285, 286, 287)

Quellen: ADR 0008 Z-5, Z-6; `frameMode` (`core/layout.ts`); ADR 0007 (`--rc-crop-*`, `contain`); Mock-up (`.fixed`). Nur Höhe der Bildfläche, nie Spaltenbreite (AC-264).

**Gemeinsam (alle Modi).** Das Bild wird immer gleich eingepasst (AC-258: `object-fit`/`--rc-crop-*` wie ADR 0007, kein Beschnitt, zentriert);
der Modus ändert nur das Rahmenmaß von `.map`. Moduswahl per `data-frame="reference|fill|follow|clamped"` an `.map`; `--rc-frame-ratio` = `ratio`
(`clamped`, Bestand) bzw. `raw` (`follow`); `--rc-map-max` (Höchsthöhe) nur in `follow`. Rahmen: Radius 12 px, Fläche `--rc-track`, keine Animation,
kein `transition` auf Höhe, `aspect-ratio`, `flex-basis` (AC-275, AC-285). Hell/Dunkel: keine neuen Farben, nur bestehende Tokens.

| Modus | Rahmenmaß `.map` | Höchsthöhe | Verhältnis |
|---|---|---|---|
| `clamped` (Vorrang 4) | v0.4.1 pixelgleich: `aspect-ratio: var(--rc-frame-ratio, var(--rc-map-ratio))`, Standard 360 px ab 800 px / 60svh; Stack/Split 60svh | wie Bestand | begrenzt 1/2 bis 2/1 (`ratio`) |
| `follow` (3) | `aspect-ratio: var(--rc-frame-ratio)` mit `raw`, `inline-size: 100%`, `max-block-size: var(--rc-map-max, none)` | nur `map_max_height` (kein 360 px, kein 60svh) | unbegrenzt (`raw`) |
| `fill` (2) | Höhe aus der Spalte: `flex: 1 1 0; min-block-size: 120px; aspect-ratio: auto; max-block-size: none` | keine | keine |
| `reference` (1) | Höhe = Referenzhöhe aus 18g (`block-size: var(--rc-ref-h)`, `aspect-ratio: auto`), ignoriert „Höhe folgt Breite“ | keine | indirekt über Spaltenbreite |

- **Referenz = v0.4.1-Verhalten ohne Zutun:** Ohne gesetzte Optionen (`clamped`, Standard) bleibt `.map` Byte für Byte beim Bestand; die neuen Regeln hängen nur an `data-frame="follow|fill|reference"`.
- **Follow:** Höhe = Spaltenbreite / r; trifft `map_max_height` zu, bleibt die Breite voll, das Bild sitzt zentriert (`contain`, links/rechts oder oben/unten leere Fläche in `--rc-track`, kein Fokus oder Hover darauf). Hochkante Grundrisse dürfen höher als 60svh werden (AC-281); die Seite scrollt normal, kein innerer Bildlauf.
- **Reference ohne Messwert** (vor der ersten Messung): vorübergehend das `clamped`-Maß, damit nie ein leerer Rahmen steht.
- **Ohne Ausschnitt (AC-285)** (Laden, kein Bild, Fehler, nicht verfügbar): `follow` nutzt das Standardverhältnis `--rc-map-ratio` samt Höchsthöhe des Modus `clamped`; `--rc-frame-ratio` bleibt ungesetzt. Beim ersten Ausschnitt springt der Rahmen ohne Übergang auf `raw`/`--rc-map-max` (einmaliger Sprung, wie `fade-in` des Bilds 150 ms; das Bild selbst darf weiter einblenden, der Rahmen nie). `fill` und `reference` ändern sich nie mit dem Ausschnitt. Skelett übernimmt dasselbe Maß (gleiche Variablen am `.skeleton.map-block`), damit kein Sprung Skelett → fertig.

**Feste Rasterhöhe erkennen (Z-6).** Die Karte setzt `data-height="fixed"` an `.view` nur, wenn `layout === "grid"` (reaktive Eigenschaft `layout`, von `hui-grid-section` gesetzt) **und** `typeof config.grid_options?.rows === "number"`.
`"auto"`, fehlend, Masonry, Panel, Editor-Vorschau ohne `layout`: `auto` (AC-286). Kein Messen, kein Fehlerhinweis; nicht fest = Bild folgt `follow`/`clamped`.

**Füllen bei fester Höhe (`fill`, nur wenn „Karte“ sichtbar).**
- Kette: `:host` und `ha-card` `block-size: 100%`; `ha-card` ist der **einzige** Bildlaufbereich: `display: flex; flex-direction: column; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain`. `.view` `min-block-size: 100%; flex: 1 0 auto`.
- Zeile der Karte: Standard `grid-template-rows: minmax(120px, 1fr) …`, Stack Region „Karte“ `flex/grid 1fr`, Split `.layout-column` der Karte `align-self: stretch` mit `.map` `flex: 1 1 0`. Kopf und Spur der Karte behalten natürliche Höhe, `.map` nimmt den Rest (Kopf + Spur + 16-px-Lücken werden abgezogen).
- **Zu wenig Höhe:** `.map` schrumpft bis `min-block-size: 120px`; alle weiteren Bereiche behalten natürliche Höhe (keine Kürzung, keine versteckten Tasten); `ha-card` scrollt. Bildlauf also **nur innerhalb der Karte**, nie in `.view` oder `section` (genau ein Bildlauf-Vorfahre).
- **Kein Doppel-Scroll mit HA:** `overscroll-behavior: contain` am `ha-card`, sodass am Ende der Karte nicht die Seite weiterscrollt (Rand-Scroll-Verkettung unterbunden); hat die Karte keinen Überlauf, ist `ha-card` nicht scrollbar, die Seite scrollt wie gewohnt. Kein `touch-action`-Eingriff (vertikales Wischen = nativer Bildlauf; horizontales Wischen des Dock/Moduszeile bleibt in deren Containern).
- **Fokus/Tastatur:** Bildlaufbereich bekommt **kein** `tabindex`, sofern er fokussierbare Kinder enthält (immer: Bedienung); Tab scrollt das fokussierte Element selbst in Sicht (`scroll-padding-block: 16px`, `:focus-visible` Ring 3 px sichtbar, nicht abgeschnitten, `outline-offset` ≤ Innenabstand). Ist nur „Karte“ sichtbar (nichts Fokussierbares außer Bildbetrachtung), erhält `ha-card` `tabindex="0"` mit `role="region"` und Namen „Karte“ (WCAG 2.1.1: Bildlauf per Tastatur) nur bei tatsächlichem Überlauf (Beobachtung auf `scrollHeight > clientHeight` ist verboten, da Rückkopplung: stattdessen immer bei `fill` + nur „Karte“; Fokusring 3 px `--primary-color`/`--rc-accent`).
- **Scrollbar:** nativ, `scrollbar-width: thin; scrollbar-gutter: auto` (kein reservierter Platz im Normalfall, keine Breitenverschiebung des Inhalts; Gutter erst, wenn die Leiste erscheint, ist in Overlay-Systemen kostenlos), `scrollbar-color` auf `color-mix(in srgb, var(--primary-text-color) 35%, transparent) transparent` (Hell/Dunkel). Kein eigenes Scroll-Widget.
- **Touch/Maus/Rad:** nativer Impulsbildlauf (`-webkit-overflow-scrolling: touch`, nur falls nötig), kein Schnappen. Karte (Bild) ist kein eigener Zoom-/Panbereich; keine Gesten auf `.map`, die den Bildlauf blockieren.
- **Mindesthöhe 120 px:** gilt auch im Skelett und im Leerzustand (Bildfläche, nicht nur Bild). `fill` greift in jeder Vorlage mit dem Maß „Rest der Spalte“; ohne Karte: Modus entfällt (kein `fill`, kein erzwungener Bildlauf).
- **AC-263:** hochkantes `r = 1/2` bzw. `1/3` bei fester Höhe: keine Verhältnisgrenze, Bild `contain` in der Restfläche, leere Fläche seitlich in `--rc-track`.

**Abstände/Tokens.** Lücken 16 px (Spalten/Zeilen), 12 px in Regionen, Padding `.view` 24 px bzw. 12 px < 320 px wie Bestand; keine neuen Tokens. **Fehlender/ungültiger Ausschnitt** in `fill`: Rahmen füllt dennoch Restfläche, Hinweis (`.map-hint`) zentriert, ≥ 44 px Zeilen, kein leeres Rechteck.
**Sichtprüfung-Hilfen:** `follow` ohne Höchsthöhe bei r = 1/2 bei 1000 px: Rahmen = 2 × Breite; `follow` mit 400 px: Höhe 400 px; `fill` bei `rows: 8` (504 px) mit Karte + Auftrag + Bedienung: `ha-card` scrollt, `.map` 120 px.

## 18g: Spaltenanteil „Automatisch“ (AC-282, AC-283)

Quellen: ADR 0008 Z-7; `autoColumn({ raw, refHeight, total })` (Klemmung 1/3 bis 2/3, Nachbar ≥ 320 px, `raw ?? 1`).

**Ergebnis.** Kartenspalte `= clamp(r × H_ref, total/3, 2·total/3)`, `total` = Breite beider Spalten ohne Lücke; Referenzhöhe `H_ref` (≥ 120 px) wird als `--rc-ref-h` am `.view` gesetzt und gibt `.map` (Modus `reference`) die Höhe, `--rc-map-col` ist die Kartenspalte in px. Gesetzt per `styleMap` an `.view`;
Spuren: Karte links `var(--rc-map-col) minmax(320px, 1fr)` bzw. rechts gespiegelt; kein `fr` im Auto-Modus, damit die Breite nie vom Inhalt abhängt. Nachbarspur ≥ 320 px (R-1) gewinnt gegen 2/3, außer Gesamtbreite < 480 px (Untergrenze 1/3 gewinnt).

**Messung ohne Rückkopplung.**
- Ein `ResizeObserver` **nur auf `ha-card`** (Breite, nicht Höhe); gebündelt per `requestAnimationFrame`. Beobachtet wird weder `.col-*` noch `.map` noch `.view`.
- Referenzhöhe: Automatische Höhe = Höhe von `.col-rest` minus (Kopf + Spur + Lücken) der Kartenspalte; feste Höhe = Innenhöhe der Kartenspalte minus Kopf, Spur, Lücken (= Füllhöhe 18f). Gemessen wird mit **Schlüssel `{ frameKey (Bild-Entität + raw), cardWidth, fixedHeight }`**, bei Änderung höchstens zwei Durchläufe (zweiter korrigiert die durch die neue Breite geänderte Nachbarhöhe einmal, danach Ruhe; Höhenänderungen bei automatischer Höhe werden verworfen).
- **Anlässe (AC-283, abschließend):** erste Darstellung eines Ausschnitts; Kartenwechsel; Änderung des Ausschnitts über der 10-%-Schwelle (`raw` aus `nextFrame`, gleiche Schwelle wie AC-98); Änderung der Containerbreite (`cardWidth`); Änderung der festen Rasterhöhe. **Keine Anlässe:** Einstellungen auf-/zuklappen, Räume laden, Meldungen/Banner, Laufzustand, Auftragsliste, Dock, Statustext. Diese ändern nur Inhaltshöhen; die Spaltenbreite (`--rc-map-col`) und `--rc-ref-h` bleiben **stehen**, auch wenn Leerfläche unter einer Spalte entsteht (angenommen von der Spec).
- Messfeld ist reiner Lesevorgang vor dem Setzen; kein Schreiben und Lesen im selben Frame (Layout-Thrashing), keine Schleife (Spaltenbreite ändert `cardWidth` nicht).

**Sichtverhalten.**
- **Keine sichtbaren Sprünge beim Bedienen:** Einstellungen auf-/zuklappen verschiebt Spalten nicht horizontal (Test: Spaltenbreite ±0 px, `.map`-Höhe ±0 px). Nur in der Rest-Spalte darf der Inhalt wachsen/schrumpfen (wie in v0.4.1).
- **Übergang:** **keine** Animation auf Spaltenbreite oder Bildhöhe (AC-275, kein `transition` auf `grid-template-columns`, `inline-size`, `block-size`); die einmalige Anpassung nach Anlass erfolgt hart, im selben Frame wie die Messung (`rAF`), nicht gleitend. `prefers-reduced-motion` ändert daher nichts. Nur das Bild blendet wie bisher mit `fade-in` 150 ms ein (bereits reduziert unter `prefers-reduced-motion`).
- **Anzeige beim Laden (Skelett, Leerzustand, Fehler, nicht verfügbar):** ohne Ausschnitt gilt 1:1 (`raw` = `null`), Spaltenbreite = `total/2` (innerhalb 1/3 bis 2/3, Nachbar ≥ 320 px), `H_ref` aus der Messung des Platzhalters; Skelett und fertige Karte teilen dieselben Spaltenvariablen. Beim ersten Ausschnitt **einmaliger harter Wechsel** auf `r × H_ref` (gleicher Frame, kein Gleiten), dabei Fokus unverändert. Vor der ersten Messung (SSR/erster Frame): Spuren `1fr 1fr`, ohne Sprung bis zur Messung (Messung im ersten `rAF`, vor dem ersten Malen des Ausschnitts; Skelett sichtbar, `aria-busy`).
- **Grenzen:** Gesamtbreite < 480 px: 1/3 gewinnt; 800 px bis ~1100 px: Nachbarklemme 320 px aktiv, Kartenspalte `total − 320`. „Höhe folgt Breite“ ist im Auto-Modus ohne Wirkung (AC-282); das Feld im Editor bleibt unverändert bedienbar, kein Zusatzhinweis.
- **Barrierefreiheit:** DOM-Reihenfolge unverändert (18e); keine Live-Ansage bei Neumessung; Spalten keine Tab-Stopps; Touch-Ziele und Kontraste unverändert.

## Offene Prüfpunkte (Sichtprüfung/E2E)
18f/18g: `clamped` pixelgleich zu v0.4.1 (Standard 320/600/1000 px); `follow` r = 1/2 bei 1000 px (Rahmen 2 × Breite, Seite scrollt), mit Höchsthöhe 400 px; `fill` bei `rows: 8` (504 px): nur `ha-card` scrollt, kein Doppel-Scroll mit der Seite, Tab zu verdeckter Taste scrollt sie in Sicht, `.map` ≥ 120 px; Masonry/Panel mit mitkopiertem `rows` bleibt `auto`; Skelett → Ausschnitt ohne Sprung außer dem einen harten Wechsel; „Automatisch“: Einstellungen auf-/zuklappen ändert Spaltenbreite und Bildhöhe um 0 px, Containerbreite/Kartenwechsel/Ausschnitt > 10 % messen neu, höchstens 2 Messdurchläufe je Anlass; 320–479 px Gesamtbreite 1/3; Hell/Dunkel, Scrollbar sichtbar in beiden.

18e: Geometrie-Baseline „Standard“ unverändert (320/600/1 000 px, hell/dunkel) nach dem Eingrenzen; Spaltenmaße je Anteil (Tabelle oben); Skelett → fertig ohne Höhen-/Breitensprung in Split (Dock in Rest-Spalte);
Tab-Reihenfolge bei „Karte rechts“; sehr lange Auftragsliste (20 Räume) in der Rest-Spalte; Split-Leerzustand 2/1 zu flach?; Hell/Dunkel, 320 px ohne Bildlauf.

18d: Banner genau einmal in allen drei Lagen (mit Karte, nur Bedienung, keines von beiden); Leerzustand nur Dock/nur Auftrag (de/en, 320 px,
hell/dunkel); Skelett-Kombinationen ohne Höhensprung zum fertigen Zustand; `role="status"` wird beim Erscheinen einmal angesagt.

Pixelvergleich „Standard“ vor/nach 18c (320, 480, 800 px); Screenreader-Regionenliste (4 Regionen, Überschriftenebenen h2 > h3 ohne Sprung);
`ha-form` verknüpft Helfertext des gesperrten Schalters per `aria-describedby`, sonst Rückfall; Fokus nach Sperren des Schalters;
Fehlertext am Zahlenfeld lesbar im Dunkelmodus; Aufklapper „Layout“ per Tastatur; Hinweis AC-284 nur bei Standard/Gestapelt.
