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

## Offene Prüfpunkte (Sichtprüfung/E2E)
18e: Geometrie-Baseline „Standard“ unverändert (320/600/1 000 px, hell/dunkel) nach dem Eingrenzen; Spaltenmaße je Anteil (Tabelle oben); Skelett → fertig ohne Höhen-/Breitensprung in Split (Dock in Rest-Spalte);
Tab-Reihenfolge bei „Karte rechts“; sehr lange Auftragsliste (20 Räume) in der Rest-Spalte; Split-Leerzustand 2/1 zu flach?; Hell/Dunkel, 320 px ohne Bildlauf.

18d: Banner genau einmal in allen drei Lagen (mit Karte, nur Bedienung, keines von beiden); Leerzustand nur Dock/nur Auftrag (de/en, 320 px,
hell/dunkel); Skelett-Kombinationen ohne Höhensprung zum fertigen Zustand; `role="status"` wird beim Erscheinen einmal angesagt.

Pixelvergleich „Standard“ vor/nach 18c (320, 480, 800 px); Screenreader-Regionenliste (4 Regionen, Überschriftenebenen h2 > h3 ohne Sprung);
`ha-form` verknüpft Helfertext des gesperrten Schalters per `aria-describedby`, sonst Rückfall; Fokus nach Sperren des Schalters;
Fehlertext am Zahlenfeld lesbar im Dunkelmodus; Aufklapper „Layout“ per Tastatur; Hinweis AC-284 nur bei Standard/Gestapelt.
