# ADR 0008: Anpassbares Layout der Roborock-Karte (v0.4.2)

- **Status:** Angenommen (2026-12-28; R-1 vom Nutzer entschieden: Option a)
- **Datum:** 2026-12-27
- **Spec:** docs/specs/roborock-card-v0.4.2-entwurf.md (AC-243 bis AC-287, Abschnitt „Abgrenzung“)
- **Mock-up:** docs/design/mockups/roborock-card/v0.4.2-layout.html (Prüfhilfe, nicht Teil der Karte)
- **Bezug:** ADR 0006 (Entscheidung 2 Editor, Entscheidung 5 Layout, Risiko „Kopien teilen keinen Zustand“,
  `roborock-card.ts` als Wurzel), ADR 0007 (Entscheidung 2B Zuschnitt per CSS, Entscheidung 3 Verhältnis,
  Höhe, Reducer `nextFrame`), ADR 0005 (Designsprache)

## Warum ein eigener ADR statt eines Nachtrags zu 0006

ADR 0006 umfasst über 2 400 Zeilen. v0.4.2 bringt sieben zusammenhängende Entscheidungen (Schema, Editor,
Bereiche, Layout-Mechanik, Bildhöhe, Spaltenanteil „Automatisch“, Rasterhöhe) mit eigenen Optionen und
Risiken. Wie bei ADR 0007 bleibt die Entscheidung so getrennt annehm- und ersetzbar. ADR 0006 erhält Verweise
bei Entscheidung 2 und 5, ADR 0007 bei „Später teuer“.

## Kontext

### Ist-Stand (v0.4.1, Code gelesen)

- `ui/status-view.ts` rendert alle Teile als **flache Geschwister** in `section.view` (ein CSS-Grid):
  `map`, `.status-header` (Kopf inkl. `mapBar`), `.progress`, `.error-banner`, `.job`, `.controls`, `.rooms`,
  `.rooms-settings`, `.dock`. Der Stopp-Dialog liegt außerhalb von `ha-card`.
- `ui/styles.ts` ordnet ab 800 px Containerbreite per `@container (min-width: 800px)` und Kind-Selektoren
  (`.view:has(.controls:not(:empty)) > .status-header` usw.) mit festen Zeilennummern an. Alle
  `@container`-Regeln sind unbenannt und beziehen sich auf `ha-card` (`container-type: inline-size`); `.map`
  ist im Zustand `loading`/`ready` selbst ein Größen-Container (ADR 0007, Risiko 5).
- Bildfläche: `aspect-ratio: var(--rc-frame-ratio, var(--rc-map-ratio))`, `max-block-size: 60svh`, ab 800 px
  `360px`. `--rc-frame-ratio` kommt aus `frame.ratio` des Reducers `nextFrame` (begrenzt auf 1/2 bis 2/1,
  Schwelle 10 %). Das unbegrenzte Verhältnis des Ausschnitts steht als `--rc-crop-r` an `.map`.
- `getGridOptions()` liefert statisch `{ columns: 12, min_columns: 6, rows: "auto", min_rows: 2 }`.
- Editor: `getConfigForm()` mit statischem Schema (`editor-schema.ts`).
- `config.ts` akzeptiert die HA-Rahmenschlüssel `grid_options`, `layout_options`, `view_layout`, `visibility`
  und ignoriert sie.
- Datenabhängigkeiten: Das Kartenbild lädt, sobald `renderMap` ein `<img>` rendert. Der `RoomsLoader`
  (`get_maps`) liefert die Raumnamen **auch für die Auftragsliste** (`RunController.sync({ maps })`). Der
  Stopp-Dialog öffnet nur über `dispatchStart` der eigenen Start-Taste (`stopDialogOpen = true`). Das Banner
  nutzt `runController.view.error` (gemerkter Fehlertext).

### Geprüfte Plattformfakten (HA-Frontend, Zweig `dev`, abgerufen 2026-12-27)

| Fakt | Quelle | Folge |
|---|---|---|
| `LovelaceConfigForm.schema` ist `HaFormSchema[]` (statisch), keine Funktion der Daten. | `src/panels/lovelace/types.ts` | Bedingte Felder und gesperrte Schalter (AC-247, AC-248, AC-277, AC-284) sind mit `getConfigForm` nicht möglich. |
| `LovelaceGridOptions.rows?: number \| "auto"`. | `types.ts` | `"auto"` ist gültig (U-2 aus ADR 0006 damit belegt). |
| Layout-Dialog: Schalter „Recommended size“; ist er aus, erscheint „Fit content“ (`checked = rows === "auto"`). Ausschalten setzt eine Zahl (aus der Inhaltshöhe, begrenzt durch `min_rows`/`max_rows`) und speichert sie als `grid_options.rows` **in der Kartenkonfiguration**. | `editor/card-editor/hui-card-layout-editor.ts` | Mit Vorgabe `rows: "auto"` kann der Nutzer trotzdem eine feste Zeilenzahl einstellen. Die Doku-Aussage „with auto … can't be resized in height“ beschreibt nur die Vorgabe, nicht den Dialog. |
| `hui-grid-section` setzt `card.layout = "grid"`; Klasse `fit-rows` (feste Höhe `n · (56 + 8) − 8` px) nur, wenn `rows` eine Zahl ist; **kein `overflow`** an der Hülle, Inhalt größer als die feste Höhe ragt in die nächste Zeile. | `sections/hui-grid-section.ts` | Feste Höhe erkennbar; die Karte muss selbst dafür sorgen, dass alles erreichbar bleibt (AC-260). |
| `hui-card` reicht `layout` an das Kartenelement durch (Panel: `"panel"`), ruft `getGridOptions()` der **Instanz** bei jeder Abfrage auf (kein Cache). | `cards/hui-card.ts` | `getGridOptions` darf von der Konfiguration abhängen (AC-272). |
| `getConfigElement()` hat Vorrang vor `getConfigForm()`. | Community-Belege (siehe Quellen) | Eigenes Editor-Element ersetzt das Formular vollständig. |

Nicht geprüft: ab welcher HA-Version der Schalter „Fit content“ existiert (U-8, unten).

### Treiber

AC-243 (v0.4.1-Konfigurationen unverändert, auch optisch), AC-251/AC-274 (Reihenfolge und Fokus = sichtbare
Reihenfolge), AC-260 (feste Rasterhöhe füllen, alles erreichbar), AC-267 (kein Bildabruf ohne „Karte“),
AC-282/AC-283 (Spaltenbreite ohne Rückkopplung), Wartbarkeit (Zuordnung Inhalt → Bereich an einer Stelle),
keine neue Abhängigkeit.

---

## Z-1 Konfigurationsschema und Rückwärtskompatibilität (AC-243, AC-246, AC-249, AC-280)

**Bereiche:**

- **A: Objekt `areas` mit vier optionalen Booleans** (`areas: { map, job, controls, dock }`, fehlender
  Schlüssel = sichtbar). Vorteile: AC-249 „unbekannter Bereichsname“ prüfbar; je Bereich ein Schalter im
  `ha-form` (verschachtelter Name, belegt in ADR 0006 U-6); YAML kurz (`areas: { dock: false }`). Nachteile:
  vier Schlüssel statt einer Liste. Aufwand S.
- **B: Liste `areas: [map, job]`.** Vorteile: kompakt. Nachteile: im Editor nur als Mehrfachauswahl
  (Kontrollkästchen) darstellbar, ein einzelner Eintrag lässt sich nicht sperren (AC-247); „fehlt“ und „leer“
  sind schwer zu unterscheiden. Verworfen.
- **C: Flache Schlüssel `show_map` …** Vorteile: einfach. Nachteile: „unbekannter Bereichsname“ wird zu
  „unbekannte Option“ (Meldung ohne gültige Bereichsnamen, AC-249 nur halb erfüllt). Verworfen.

**Entscheidung: A.** Vollständiges Schema:

```yaml
areas:                       # optional, Vorgabe: alle true
  map: true
  job: true
  controls: true
  dock: true
layout: standard             # standard | stacked | map_left | map_right (Vorgabe standard)
column_ratio: 1-1            # 1-1 | 3-2 | 2-1 | auto (Vorgabe 1-1; erste Zahl = Kartenspalte)
map_height_follows_width: false
map_max_height: 900          # optional, ganze Zahl 120 bis 4000, nur mit map_height_follows_width wirksam
```

- **Spaltenwerte mit Bindestrich statt Doppelpunkt:** YAML 1.1 (PyYAML, YAML-Dashboards in HA) liest
  `3:2` ohne Anführungszeichen als Sexagesimalzahl 182. Mit `3-2` gibt es keine Falle. Der Editor zeigt
  „1:1“, „3:2“, „2:1“, „Automatisch“ (AC-248).
- **Rückwärtskompatibilität (AC-243):** Fehlen alle neuen Schlüssel, ergibt `validateConfig` die Vorgaben;
  die Karte rendert dann denselben DOM-Pfad und dieselben Klassen wie v0.4.1 (Z-3 „Standard“).
- **Validierung (`config.ts`, Texte deutsch wie bisher):** unbekannter Schlüssel in `areas` → „Unbekannter
  Bereich in 'areas': x. Gültig: map, job, controls, dock“; Wert kein Boolean → Fehler; alle vier `false` →
  „Mindestens ein Bereich muss sichtbar sein“ (AC-246); unbekannte `layout`/`column_ratio` → Meldung mit
  falschem Wert und gültigen Werten (AC-249); `map_max_height` keine ganze Zahl oder außerhalb 120 bis 4000
  → Meldung mit Bereich (AC-249, AC-280); leeres Feld gilt wie bisher als nicht gesetzt (`isCleared`).
  `column_ratio` bei einspaltiger Vorlage und `map_max_height` bei ausgeschalteter Option sind kein Fehler
  (AC-249).
- **`grid_options` bleibt HA-Eigentum:** `config.ts` prüft es weiter nicht. Die Karte liest daraus nur
  `rows` (Zahl → feste Rasterhöhe, Z-6) und meldet dafür nie einen Fehler.
- Die normalisierte Konfiguration trägt aufgelöste Werte (`areas` vollständig), damit die Kernfunktionen
  keine Vorgaben kennen müssen.

## Z-2 Editor (AC-247, AC-248, AC-250, AC-277, AC-280, AC-284)

- **A: Eigenes Editor-Element `roborock-card-editor` (`getConfigElement`), das `ha-form` mit einem aus den
  Daten berechneten Schema rendert.** Das bisherige Schema aus `editor-schema.ts` wird zu
  `editorSchema(data)`: Entitätsfelder unverändert, dazu Aufklapper „Layout“ mit vier Bool-Schaltern
  (`disabled`, wenn nur dieser eine Bereich sichtbar ist), Auswahl „Anordnung“, „Spaltenanteil“ nur bei
  `map_left`/`map_right`, Schalter „Höhe folgt Breite“, Zahlenfeld „Höchsthöhe Kartenbild“ nur bei
  eingeschaltetem Schalter. Hinweise: Helfertext am gesperrten Schalter (AC-247), `ha-alert` unter dem Formular
  bei `standard`/`stacked` (AC-284), Feldfehler über `ha-form`-Eigenschaft `error` (AC-280); ein ungültiger
  Höchstwert wird **nicht** per `config-changed` weitergegeben (die Karte übernimmt ihn nicht). Alle anderen
  Änderungen gehen sofort per `config-changed` an HA, die Vorschau rendert ohne Neuladen (AC-250).
  Vorteile: erfüllt alle Editor-AC mit HA-eigenen Bausteinen (Theme, Barrierefreiheit der Felder), kein neues
  UI-Framework, Schema bleibt reine Funktion (unit-testbar). Nachteile: neues Element (~120 Zeilen),
  `getConfigForm` entfällt (ADR 0006 Entscheidung 2 teilweise ersetzt); `ha-form` muss beim Öffnen definiert
  sein (Risiko 3). Aufwand M.
- **B: `getConfigForm` behalten, alle Felder immer zeigen, Prüfung per `assertConfig`.** Vorteile: kein neues
  Element. Nachteile: kein gesperrter Schalter (AC-247), keine bedingten Felder (AC-248, AC-277), kein
  bedingter Hinweis (AC-284); `assertConfig` wirft und schaltet den Editor auf YAML. Verstößt gegen AC.
  Verworfen.
- **C: Vollständig eigenes Formular ohne `ha-form`.** Nachteile: Entitätsauswahl, Themes, Fokus und
  Beschriftungen selbst bauen; viel Code. Verworfen.

**Entscheidung: A.** Die Zuordnung des Hinweises zum gesperrten Schalter (AC-247) erfolgt über den
Helfertext des Feldes; ob `ha-form` ihn per `aria-describedby` verknüpft, prüft der E2E-Lauf. Reicht das nicht,
zeigt das Element den Hinweis selbst unter der Gruppe mit `aria-describedby` auf den Schalter (Rückfall).

## Z-3 Bereiche, DOM-Struktur und Regionen (AC-244, AC-245, AC-273, AC-274)

**Zuordnung an einer Stelle:** `core/layout.ts` definiert `AREAS = ["map", "job", "controls", "dock"]` und die
Zuordnung der Bausteine (`map` = Kopf, Bild, Fortschritt; `job` = Auftragsliste; `controls` = Steuerung,
Räume, Einstellungen, Stopp-Dialog; `dock` = Dock-Kacheln). Das Banner ist ein eigener Baustein ohne Bereich.

**Struktur:**

- **A: Jede Region ist ein `<section aria-labelledby>` mit eigener Überschrift. In „Standard“ tragen die
  Regionen „Karte“ und „Bedienung“ `display: contents`**, sodass ihre Kinder wie in v0.4.1 Zellen des flachen
  Grids bleiben; die bestehende Platzierung gilt weiter (nur Selektoren angepasst). In den neuen Vorlagen sind
  Regionen echte Kästen. Vorteile: „Standard“ bleibt pixelgleich und fokusgleich (AC-243, AC-274), ein
  DOM-Muster für alle Vorlagen. Nachteile: `display: contents` hat in älteren WebKit-Versionen die Rolle aus
  dem Barrierebaum entfernt (Risiko 2, betrifft nur „Standard“, Rückfall = Stand v0.4.1 ohne Regionen).
  Aufwand M.
- **B: „Standard“ auf verschachtelte Kästen umbauen (Subgrid).** Nachteile: Die v0.4.1-Anordnung legt den
  Auftrag neben das Bild und die Bedienung neben den Kopf, also quer durch die Region „Karte“; das ginge nur mit
  zweiachsigem Subgrid und überlappenden Flächen. Hohe Regressionsgefahr für AC-243. Verworfen.
- **C: Flaches DOM, Regionen nur per ARIA (`aria-owns`).** Nachteile: unzuverlässig in Screenreadern, keine
  echte Gruppierung. Verworfen.

**Entscheidung: A.**

- **Überschriften (AC-273):** Jede Region beginnt mit einer `h2` und ist per `aria-labelledby` benannt
  („Karte“, „Auftrag“, „Bedienung“, „Dock“; i18n de/en). Für Karte, Auftrag und Bedienung ist sie nur für
  Screenreader sichtbar (`.visually-hidden`, absolut positioniert, belegt keine Grid-Zelle). Dock: Die
  bestehende Überschrift „Dock“ und das bestehende `section.dock` werden zur Region (keine verschachtelte
  zweite Region); Optik per Klasse unverändert. Die genauen Ebenen und Texte bestätigt der ui-designer.
- **Fokusreihenfolge = DOM-Reihenfolge (AC-274):** Die Karte rendert Regionen in sichtbarer Reihenfolge; es
  gibt keine CSS-`order`-Umstellung. Einzige Abhängigkeit von der Breite ist „Karte rechts“: ab 800 px steht die
  Kartenspalte im DOM **hinter** der Nachbarspalte, darunter davor. Dafür liefert der `ResizeObserver` auf `ha-card` (derselbe
  wie in Z-7, hier immer aktiv) die Breitenklasse `wide`; gerendert wird mit `repeat(columns, key)`, sodass Lit die beiden Spalten nur
  **verschiebt** (gleiches `<img>`, kein erneuter Bildabruf). Die sichtbare Lage setzt CSS unabhängig davon
  per `grid-column` (kein Flackern, bis der Beobachter meldet).
- **Banner (AC-265):** `bannerPlace(areas)`: mit „Karte“ direkt hinter der Region „Karte“ (Lage wie v0.4.1),
  sonst mit „Bedienung“ direkt vor ihr, sonst nicht gerendert.

## Z-4 Layout-Mechanik der Vorlagen (AC-251 bis AC-257, AC-259, AC-264, AC-275)

`planLayout({ layout, areas, wide })` (rein) liefert `kind: "standard" | "stack" | "split"`, `side`, und die
Spalten als geordnete Bausteinlisten. Regeln: `split` nur bei `map_left`/`map_right`, `wide`, „Karte“ und
mindestens ein weiterer Bereich sichtbar (sonst `stack`, AC-256); unter 800 px ist jede Vorlage einspaltig in
der Reihenfolge Karte, Auftrag, Bedienung, Dock (AC-251); „Standard“ bleibt `standard` bei jeder Breite.
`section.view` erhält `data-layout`, `data-side`, `data-height` (Z-6) als Attribute.

**CSS-Steuerung:**

- **A: Container-Queries wie bisher, Standard-Regeln eingegrenzt, Spalten als eigene Container.** `ha-card`
  wird benannter Container `rc-card`; alle bisherigen Platzierungsregeln ab 800 px werden auf
  `@container rc-card (min-width: 800px) { .view[data-layout="standard"] … }` eingegrenzt. In `split` stehen
  zwei Spalten-Kästen `.col-map` und `.col-rest` im Grid der `.view`
  (`grid-template-columns: minmax(0, 3fr) minmax(0, 2fr)` usw., gespiegelt bei `right`), jede mit
  `container-type: inline-size`. Die unbenannten `@container`-Regeln der Bereiche (Kompaktklasse, Dock-Raster,
  Moduszeile …) richten sich damit nach der **Spaltenbreite** statt nach der Kartenbreite. Vorteile: setzt
  ADR 0006 5A fort, kein JS für Breakpoints, Bereiche verhalten sich in schmalen Spalten wie in schmalen Karten
  (keine Überläufe, AC-275). Nachteile: einmaliges Eingrenzen der Standard-Regeln (Regressionsgefahr,
  abgesichert durch Geometrie-Baseline, Teststrategie). Aufwand M.
- **B: `ResizeObserver` setzt Größenklassen als Attribute, CSS fragt Attribute ab.** Nachteile: widerspricht
  ADR 0006 5A, Neurendern bei jeder Größenänderung, Bereiche in Spalten bräuchten eigene Messung. Verworfen.
- **C: Eigenes Grid je Vorlage ohne Spalten-Container.** Nachteile: Bereiche in einer 250-px-Spalte erhielten
  Regeln für 800-px-Karten (z. B. flache Dock-Kacheln, Moduszeile) → Überlauf. Verworfen.

**Entscheidung: A.** Ergänzend:

- **Höchsthöhe ohne „Höhe folgt Breite“ (AC-259):** `standard` behält `60svh`/`360px`; `stack` und `split`
  nutzen `60svh` bei jeder Breite.
- **Spaltenanteile (AC-257, AC-264):** `fr`-Werte mit `minmax(0, …)`, damit Inhalte das Verhältnis nicht
  verschieben; der Abstand liegt außerhalb der Spalten. Feste Anteile hängen nicht vom Ausschnitt ab (AC-264).
- **Folge für schmale Spalten:** Bei `2-1` ist die Nachbarspalte erst ab ca. 1 024 px Kartenbreite 320 px breit
  (bei `3-2` ab ca. 864 px). Darunter greift dort die Kompaktklasse aus AC-85 (u. a. Räume ausgeblendet). Das
  betrifft auch AC-261 (1 000 px, 2:1). **Rückfrage R-1.**
- **Kein Übergang** auf Spaltenbreiten, `grid-template-columns`, `aspect-ratio` und Höhen (AC-275, AC-285).

## Z-5 Kartenbild-Höhe (AC-258 bis AC-260, AC-263, AC-278, AC-279, AC-281, AC-285, AC-286)

**Bildmodus** `frameMode({ fixed, follow, split, ratio_auto })` (rein), Vorrang in dieser Reihenfolge:

1. `split` und `column_ratio: auto` → **Referenzhöhe** (Z-7); „Höhe folgt Breite“ wirkt nicht (AC-282).
2. Feste Rasterhöhe → **Füllen**: Bildfläche nimmt die Resthöhe ihrer Spalte, ohne Höchsthöhe und ohne
   Verhältnisgrenzen, mindestens 120 px (AC-260, AC-263).
3. „Höhe folgt Breite“ → **unbegrenztes Verhältnis** des Ausschnitts, Höhe höchstens `map_max_height`
   (AC-278, AC-279, AC-281).
4. Sonst → **wie v0.4.1**: begrenztes Verhältnis, Höchsthöhe nach Z-4 (AC-259).

Ohne angezeigten Ausschnitt bleibt in Modus 3 und 4 das Standardverhältnis (AC-285; ADR 0007 unverändert).
Eingepasst wird immer per ADR 0007 2B (`--rc-crop-*`, `contain`), unabhängig vom Modus (AC-258).

**Unbegrenztes Verhältnis mit Schwelle:**

- **A: Reducer `nextFrame` führt zusätzlich `raw` (unbegrenzt, gleiche 10-%-Schwelle, gleiche Reset-Regeln);
  `ratio` bleibt wie bisher begrenzt.** Vorteile: Modus 4 bleibt bit-gleich zu v0.4.1 (AC-243), Modus 1 und 3
  springen nicht bei kleinen Änderungen (AC-98, AC-283), alles rein testbar. Nachteile: ein Feld mehr im
  Zustand. Aufwand S.
- **B: In Modus 3 direkt `--rc-crop-r` verwenden (keine Schwelle).** Nachteile: jede Ausschnittschwankung
  ändert die Höhe (Springen, Rückwirkung auf „Automatisch“). Verworfen.
- **C: Nur noch `raw` speichern, Begrenzung in der Ansicht.** Nachteile: Schwellenvergleich auf anderem Wert als
  v0.4.1 → kleine Abweichungen in Modus 4 (AC-243). Verworfen.

**Entscheidung: A.** Die Ansicht setzt `--rc-frame-ratio` je Modus auf `ratio` oder `raw`; `data-frame`
(`clamped | follow | fill | reference`) an `.map` wählt Höchsthöhe und Füllregeln. `map_max_height` kommt als
`--rc-map-max` an `.map`.

**Füllen bei fester Rasterhöhe (Modus 2):** `:host` und `ha-card` erhalten `block-size: 100%`, `ha-card`
`overflow-y: auto` (Bildlauf **innerhalb** der Karte, weil HA die Höhe vorgibt und nicht abschneidet). In
`standard` bekommt die erste Grid-Zeile `minmax(120px, 1fr)`, in `stack` die Region „Karte“, in `split` die
`.col-map`; darin ist `.map` `flex: 1 1 0` mit `min-block-size: 120px`, `aspect-ratio: auto`,
`max-block-size: none`. Reicht die Höhe nicht, schrumpft das Bild bis 120 px, der Rest bleibt per Bildlauf
erreichbar (AC-260). Nur aktiv, wenn „Karte“ sichtbar ist.

## Z-6 Feste Rasterhöhe erkennen und `getGridOptions` (AC-272, AC-286, AC-287) – Zielkonflikt aufgelöst

**Befund:** Der vermutete Zielkonflikt besteht im aktuellen HA-Frontend nicht. `rows: "auto"` als Vorgabe
erfüllt AC-243/AC-272 (Karte wächst mit dem Inhalt); der Nutzer schaltet im Layout-Dialog „Empfohlene Größe“
und danach „Inhalt anpassen“ aus und erhält eine feste Zeilenzahl, die HA in `grid_options.rows` der
Kartenkonfiguration speichert und per `fit-rows` anwendet (AC-287).

**`getGridOptions`:**

- **A: Instanzmethode abhängig von der Konfiguration:** `{ columns: 12, rows: "auto", min_rows: 2,
  min_columns: minColumns(areas) }` mit 6, wenn „Karte“ oder „Bedienung“ sichtbar, sonst 3 (AC-272). Die
  statische Methode liefert die Vorgabe (alle Bereiche). Vorteile: genau die AC, kein Eingriff in die
  Höhe. Aufwand S.
- **B: `rows` als feste Zahl, abhängig von der Konfiguration.** Nachteile: bricht AC-243 (feste Höhe statt
  Inhaltshöhe). Verworfen.
- **C: `rows` weglassen.** Gleichwertig zu „auto“ (HA-Vorgabe), aber weniger ausdrücklich. Verworfen
  zugunsten von A.

**Erkennen der festen Höhe:**

- **A: `layout === "grid"` (von `hui-grid-section` gesetzt) und `typeof config.grid_options?.rows ===
  "number"`.** Vorteile: nur in der Abschnittsansicht wirksam; ein in Masonry/Panel mitkopiertes
  `grid_options` bleibt ohne Wirkung (AC-286); kein Messen. Nachteile: `layout` als reaktive Eigenschaft der
  Karte nötig; hängt an einem nicht dokumentierten, aber seit Einführung der Abschnitte vorhandenen Feld.
  Aufwand S.
- **B: Nur `grid_options.rows`.** Nachteile: falsche Füllung in Masonry/Panel mit mitkopierter Konfiguration
  (Bild schrumpft auf 120 px). Verworfen.
- **C: Messen (Höhe des Elternelements per `ResizeObserver`).** Nachteile: JS, Rückkopplung mit der eigenen
  Höhe. Verworfen.

**Entscheidung: A und A.** `data-height="fixed" | "auto"` an `.view`. Panel- und Masonry-Ansicht: immer
`auto` (AC-286); ob die Panel-Ansicht eine Höhe vorgibt, spielt damit keine Rolle.

**U-8 (ungeprüft):** Ab welcher HA-Version der Layout-Dialog „Inhalt anpassen“ anbietet. Prüfung im E2E-Lauf
mit dem HA-Image des Repos (Karte mit `grid_options: { rows: 8 }` → Höhe 504 px, AC-287). In älteren Versionen
ist eine feste Höhe ggf. nur per YAML (`grid_options.rows`) einstellbar; das README nennt das. Ist sie dort gar
nicht wirksam, kommt die Frage an den Nutzer zurück (Mindestversion anheben oder AC-287 einschränken).

## Z-7 Spaltenanteil „Automatisch“ ohne Rückkopplung (AC-282, AC-283)

**Rechnung (rein, `autoColumn`):** `mapWidth = clamp(r · H_ref, total/3, 2·total/3)` mit `total` = Breite beider
Spalten ohne Abstand und `r` = `frame.raw`; die Bildfläche ist `H_ref` hoch. Ohne Ausschnitt 1:1.

**Referenzhöhe:** automatische Höhe: Höhe von `.col-rest` minus Kopf, Fortschritt und Abstände in `.col-map`;
feste Höhe: Innenhöhe von `.col-map` minus Kopf, Fortschritt und Abstände (= Füllhöhe nach Z-5). Mindestens
120 px.

- **A: `AutoColumnController` (ReactiveController) mit einem `ResizeObserver` nur auf `ha-card`, Neuberechnung
  nur bei Änderung eines Schlüssels** `{ frameKey (Bild-Entität + raw), cardWidth, fixedHeight }`, nicht bei
  Höhenänderungen des Inhalts. Messung über einen dünnen Adapter (`measureColumns(root)`), Ergebnis als
  `--rc-map-col` und `--rc-ref-h` per `styleMap`. Je Anlass höchstens **zwei** Messdurchläufe (der zweite
  korrigiert die durch die neue Spaltenbreite geänderte Nachbarhöhe einmal; danach Ruhe). Größenmeldungen werden
  per `requestAnimationFrame` gebündelt. Vorteile: erfüllt die Anlässe aus AC-283 wörtlich (Einstellungen,
  Räume, Meldungen ändern nur Inhaltshöhen → kein Anlass), keine Schleife (die Kartenbreite ändert sich durch
  die Spaltenbreite nicht; Höhenänderungen bei automatischer Höhe werden verworfen), Rechnung und Auslöselogik
  mit Fakes testbar. Nachteile: einziges Layout-JS der Karte; nach späteren Inhaltsänderungen kann Leerfläche
  unter einer Spalte entstehen (von der Spec angenommen). Aufwand M.
- **B: Reines CSS (`aspect-ratio` auf der Kartenspalte, Höhe per Grid-Stretch).** Nachteile: Die Breite hängt
  dann von der Höhe der Nachbarspalte ab, die von der Breite abhängt – zyklisch, Browser lösen das nicht stabil;
  keine Grenzen 1/3 bis 2/3 bei variabler Höhe. Verworfen.
- **C: Dauerhafte Beobachtung der Nachbarspalte.** Nachteile: verstößt gegen AC-283 (Springen beim Aufklappen).
  Verworfen.

**Entscheidung: A.** Der Beobachter meldet immer `wide` (Z-3, nur bei Wechsel über 800 px ein Neurendern);
Messung und Spaltenrechnung laufen nur bei `split` und `column_ratio: auto`.

## Z-8 Bereichsabhängige Funktionen (AC-265 bis AC-271), gegen den Code geprüft

| Funktion | Regel | Ort |
|---|---|---|
| Bildabruf (AC-267) | `renderMap`/`renderMapBar` nur mit „Karte“; ohne `<img>` kein Abruf. Modell (`updateMap`) darf weiterlaufen. Wird „Karte“ eingeblendet, startet das Bild als erstes Bild (Reset). | `roborock-card.ts` `render` |
| `get_maps` | Nur mit „Auftrag“ **oder** „Bedienung“ (die Auftragsliste braucht die Raumnamen, `RunController.sync({ maps })`); Parameter `enabled` des `RoomsLoader.sync` erweitern. | `updateRooms` |
| `RunController` | Läuft unabhängig von Bereichen (Banner braucht den gemerkten Fehlertext; Kosten: eine Verlaufsabfrage je Kopie). | unverändert |
| Stopp-Dialog (AC-266) | Öffnet nur über die eigene Start-Taste, die es ohne „Bedienung“ nicht gibt; zusätzlich `stopDialogOpen = false` in `setConfig`, wenn „Bedienung“ ausgeblendet wird, und Rendern nur mit „Bedienung“. | `setConfig`, `render` |
| Auftrag aus HA (AC-271) | Belegt: `RunController` liest Plan aus dem Auftrags-Helfer, Verlauf und Live-Ereignisse aus `hass`, Raumnamen aus `get_maps` – kein Zustand der startenden Kopie nötig. | unverändert |
| Kein geteilter Zustand (AC-270) | Auswahl, Wartezustand, Sender, `ActionRunner` sind Instanzfelder. Kein Start-Koordinator (ADR 0006 X-1 C bleibt ungenutzt). | unverändert |
| Leerzustand (AC-268) | `areaHasContent` je Bereich (Dock: `buildDock` ≠ `null`; Auftrag: Liste rendert etwas; Karte und Bedienung: immer, sobald der Sauger bekannt ist). Keiner → Hinweis mit Bereichsnamen und „Entitäten im Editor prüfen“. | `core/layout.ts`, `ui/layout-view.ts` |
| Laden/Nicht verfügbar (AC-269) | Skelett je sichtbarem Bereich (Bild/Kopf/Spur nur mit „Karte“, Steuerblock nur mit „Bedienung“, Dock wie bisher); alle sichtbar = v0.4.1-Skelett. | `ui/status-view.ts` |

## Modul- und Komponentenzuschnitt

| Ort | Änderung |
|---|---|
| `src/types.ts`, `src/config.ts` | `Area`, `LayoutName`, `ColumnRatio`; Schema und Prüfung nach Z-1. |
| `src/core/layout.ts` (neu, rein) | `AREAS`, `planLayout`, `bannerPlace`, `minColumns`, `frameMode`, `autoColumn`, `areaHasContent`. Einzige Stelle der Zuordnung Inhalt → Bereich und der Vorlagenregeln. |
| `src/core/map-crop.ts` | `FrameState.raw` mit Schwelle und Reset (Z-5 A). |
| `src/ui/layout-view.ts` (neu) | Rendert Regionen (`section`, Überschrift), Spalten (`repeat` mit Schlüssel), Banner-Platz, Leerzustand aus einem `LayoutPlan` und den Slots. Entlastet `roborock-card.ts` (ADR 0006 Risiko 5). |
| `src/ui/status-view.ts` | Slots je Bereich, Skelett je Bereich; ruft `layout-view`. |
| `src/ui/map-view.ts` | `data-frame`, `--rc-frame-ratio` je Modus, `--rc-map-max`. |
| `src/ui/styles.ts` | Benannter Container `rc-card`, Eingrenzung der Standard-Regeln, `stack`/`split`, Spalten-Container, Füllregeln, `display: contents` nur in `standard`. |
| `src/auto-column.ts` (neu), `src/layout-measure.ts` (neu, Adapter) | Z-7. |
| `src/editor.ts` (neu), `src/editor-schema.ts` | Z-2: Element und `editorSchema(data)`; `getConfigForm` entfällt. |
| `src/roborock-card.ts` | `layout`-Eigenschaft, `getGridOptions` je Instanz, Bereichs-Gating (Z-8), Verdrahtung Controller und Plan. |
| `src/i18n.ts` | Regionsnamen, Editor-Beschriftungen, Hinweise, Leerzustand, Fehlermeldungen. |

Keine neue Abhängigkeit (Lit `repeat`/`styleMap` sind Teil von Lit). Nichts nach `packages/` (einmalige
Nutzung).

## Datenfluss und Zustand

- **Konfiguration → Plan:** `setConfig` → `validateConfig` (normalisiert) → in `willUpdate`
  `planLayout({ layout, areas, wide })` und `frameMode(...)`; `fixed` aus `layout`-Eigenschaft und
  `grid_options.rows`. Keine neuen `hass`-Entitäten; `shouldUpdate` bleibt (Konfigurations- und
  `layout`-Änderungen rendern ohnehin).
- **Breite:** CSS-Container-Queries (Darstellung); zusätzlich `wide` (≥ 800 px) aus dem `ResizeObserver` des
  Layout-Beobachters nur für die DOM-Reihenfolge bei `map_right` und für Z-7. Ohne Beobachter-Meldung gilt
  `wide = false` (sichtbare Lage stimmt trotzdem, Z-3).
- **Bild:** unverändert `image.*` → `toMapReading` → `buildMapViewModel` → `<img>` (nur mit „Karte“) →
  `load` → `readAlpha` → `nextFrame` (`ratio`, neu `raw`) → `--rc-frame-ratio`; bei „Automatisch“ zusätzlich →
  `AutoColumnController` → `--rc-map-col`, `--rc-ref-h`.
- **Zustand neu:** `raw` im Frame-Reducer; `wide`, letzter Messschlüssel und Ergebnis im Controller; nichts
  gespeichert, nichts zwischen Kopien geteilt.

## Konsequenzen

**Einfacher:** Mehrere Kopien mit einzelnen Bereichen; neue Vorlagen sind ein Eintrag in `planLayout` plus CSS
für `data-layout`; die feste Rasterhöhe wird endlich genutzt (Lücke aus ADR 0007 geschlossen).

**Schwerer:** Die Karte hat erstmals Layout-JS (Z-7, `wide`); CSS hat zwei Container-Ebenen (Karte, Spalte);
das Editor-Element muss mit HA-Versionen Schritt halten.

**Erweiterungspunkte:** weitere Vorlagen (`planLayout`), weitere Anteile (`fr`-Tabelle), weitere Bereiche
(`AREAS`), Messdurchläufe in Z-7 (Konstante).

**Später teuer:** freie Reihenfolge oder freie Spaltenzuordnung (bricht „DOM = sichtbare Reihenfolge“ ohne
`reading-flow` in allen Zielbrowsern); geteilter Zustand zwischen Kopien (Start-Koordinator, ADR 0006 X-1 C);
Aufteilen von „Bedienung“ (Startlogik hängt an Räumen und Einstellungen derselben Instanz); Drehen des Bildes
(Backlog: betrifft `raw`, `autoColumn` und die Zuschnitt-CSS gleichzeitig).

## Risiken

1. **U-8 HA-Version:** „Inhalt anpassen“ fehlt in älteren Frontends → feste Höhe nur per YAML. Gegenmittel:
   E2E-Prüfung, README; ggf. Rückfrage.
2. **`display: contents` und Barrierebaum (WebKit):** In älteren Safari-/WKWebView-Versionen können die Regionen
   „Karte“ und „Bedienung“ in „Standard“ fehlen. Folge: Stand v0.4.1 (kein Funktionsverlust). Gegenmittel:
   Barrierebaum im E2E (Chromium) und manuell mit VoiceOver prüfen.
3. **`ha-form` beim Öffnen nicht definiert:** Das Element wartet per `customElements.whenDefined("ha-form")`
   und zeigt bis dahin nichts; E2E öffnet den Editor in echter HA.
4. **Regression „Standard“ durch das Eingrenzen der CSS-Regeln (AC-243):** Gegenmittel: vor dem Umbau eine
   Geometrie-Baseline von v0.4.1 (Rechtecke aller Bausteine bei 320, 600, 1 000 px, hell/dunkel) als E2E-Erwartung
   festhalten.
5. **Schmale Spalten (R-1):** Kompaktklasse in der Nachbarspalte bei `2-1`/`3-2`/„Automatisch“ unter ca.
   1 024 px.
6. **„Automatisch“:** Restfläche nach späteren Inhaltsänderungen (angenommen); `ResizeObserver`-Warnung „loop
   limit“, falls Messung und Stilsetzen im selben Callback die beobachtete Größe ändern – Gegenmittel:
   `requestAnimationFrame`, Höhenänderungen bei automatischer Höhe verwerfen.
7. **Bildlauf innerhalb der Karte bei fester Höhe:** verschachteltes Scrollen auf Touch-Geräten; Gegenmittel:
   Empfehlung im Editor-Hinweis (AC-284) und README, kein `overscroll-behavior: contain` (Seite soll weiter
   scrollen).

## Rückfragen an den Nutzer

- **R-1 Schmale Nachbarspalte (Z-4, betrifft AC-257, AC-261, AC-275, AC-282) — ENTSCHIEDEN am 2026-12-28: Option (a),
  Mindestbreite 320 px für die Nachbarspalte; das Verhältnis gilt erst ab dieser Breite.** Bei 2:1 ist die Spalte neben dem
  Kartenbild unter ca. 1 024 px Kartenbreite schmaler als 320 px (3:2: unter ca. 864 px; „Automatisch“ an der
  Obergrenze 2/3 ebenso). Dort gilt heute die Kompaktklasse (AC-85: Räume ausgeblendet, Symboltasten). Optionen:
  - **(a) Mindestbreite 320 px für die Nachbarspalte (Empfehlung):** Alle Bedienelemente bleiben; das Verhältnis
    aus AC-257 bzw. die Obergrenze aus AC-282 gilt nur, solange die Nachbarspalte mindestens 320 px breit ist
    (z. B. 1 000 px, 2:1 → 616 zu 320 statt 624 zu 312). AC-261 bleibt erfüllt.
  - **(b) Kompaktklasse in der Spalte zulassen:** AC-257 wörtlich; Räume fehlen bei 2:1 bis ca. 1 024 px.
  - **(c) Kompaktschwelle innerhalb von Spalten senken** (Räume auch unter 320 px zeigen): Gestaltungsänderung an
    AC-85, Vorgabe des ui-designers nötig.

## Teststrategie

| Schicht | Inhalt |
|---|---|
| Unit (Kern) | `validateConfig`: Vorgaben ohne neue Schlüssel (AC-243), alle Fehlertexte (AC-246, AC-249, AC-280 inkl. 119/120/4000/4001/1.5/""), Wirkungslosigkeit von `column_ratio`/`map_max_height` (AC-249). `planLayout` als Tabelle über Vorlage × Bereichsmengen × `wide` (AC-251 bis AC-256, AC-274-Reihenfolge, `map_right` breit/schmal). `bannerPlace` (AC-265). `minColumns` (AC-272). `frameMode` Vorrangtabelle (AC-260 vor AC-278, AC-282 vor allem, AC-286 ohne `layout="grid"`). `autoColumn`: Grenzen 1/3 und 2/3, ohne Ausschnitt 1:1, Abdeckung ≥ 95 % innerhalb der Grenzen (AC-282, AC-283). `nextFrame.raw`: Schwelle, Kartenwechsel, Reset; `ratio` unverändert gegenüber v0.4.1 (AC-243). `areaHasContent` (AC-268). `editorSchema(data)`: gesperrter Schalter, bedingte Felder (AC-247, AC-248, AC-277). |
| Unit (Controller) | `AutoColumnController` mit Fake-`ResizeObserver` und Fake-Messung: Neuberechnung genau bei erstem Ausschnitt, Kartenwechsel, `raw` über Schwelle, Breitenänderung, Änderung der festen Höhe; **keine** bei Höhenänderung durch Inhalt (Einstellungen, Räume, Meldungen); höchstens zwei Durchläufe je Anlass; Trennen bei anderer Vorlage (AC-283). |
| Komponente (happy-dom, Fake-`hass`) | Regionen mit Namen und erster Überschrift (AC-273); ausgeblendete Bereiche ohne DOM (AC-244); kein `<img>` ohne „Karte“ (AC-267); kein `get_maps` ohne „Auftrag“/„Bedienung“; kein Stopp-Dialog ohne „Bedienung“, auch nach Umschalten bei offenem Dialog (AC-266); Banner genau einmal an der richtigen Stelle (AC-265); Leerzustand (AC-268); Skelett je Bereich (AC-269); zwei Instanzen ohne geteilte Auswahl (AC-270); Kopie nur „Auftrag“ zeigt Plan aus Helfer (AC-271); DOM-Reihenfolge je Vorlage, `map_right` mit `wide` verschiebt dasselbe `<img>`-Element (AC-274); `data-layout`/`data-height`/`data-frame`; `getGridOptions` je Konfiguration (AC-272); Editor-Element: `config-changed` bei Änderungen, nicht bei ungültiger Höchsthöhe, Feldfehler, Hinweis AC-284 (AC-250, AC-280, AC-284). |
| E2E (`e2e-ha/`, Chromium) | **Geometrie-Baseline v0.4.1** (vor dem CSS-Umbau aufgenommen) gegen „Standard“ ohne neue Optionen bei 320/600/1 000 px (AC-243, AC-252). Vorlagen bei 800/1 000 px: Spaltenverhältnis ± 2 % (AC-257), einspaltig unter 800 px (AC-251), kein waagrechter Bildlauf, Touch-Ziele ≥ 44 px (AC-275). Abdeckung aus `getBoundingClientRect` von Bild und Bildfläche mit Testbildern r = 2, 3/2, 1, 1/2, 1/3 (AC-261 bis AC-263, AC-278, AC-279, AC-281, Fensterhöhe 900 px). `grid_options.rows: 8` in der Abschnittsansicht → 504 px, Bild füllt, Steuerung per Bildlauf erreichbar (AC-260, AC-287, U-8). „Automatisch“: Spaltenbreite bleibt beim Aufklappen der Einstellungen gleich (AC-283). Masonry-Ansicht mit mitkopiertem `grid_options` → automatische Höhe (AC-286). Editor in echter HA: Schalter gesperrt mit Hinweis, Feldfehler, Vorschau ändert sich (AC-247, AC-250, AC-280). Barrierebaum: vier Regionen (AC-273). Tab-Reihenfolge je Vorlage (AC-274). |
| Sichtprüfung | Hell/Dunkel, `forced-colors`, Safari/iOS (Regionen mit VoiceOver, Risiko 2), Touch-Scrollen bei fester Höhe (Risiko 7), Panel-Ansicht. |
| Bewusst nicht | Layout-Rechnung in happy-dom (kein Layout; nur Attribute und Fakes); Pixelvergleiche; HA-Versionen außer dem Repo-Image (nur U-8 dokumentiert); WebKit-Barrierebaum automatisiert. |

## Umsetzungsreihenfolge

Produktivcode-Richtwert je Inkrement 50–300 Zeilen. Jedes Inkrement durchläuft `/tdd` und `/spec-review`.

| Nr. | Inhalt | AC | Abhängig von | ui-designer | Reviewer |
|---|---|---|---|---|---|
| 18a | Schema und Prüfung (`config.ts`, `types.ts`), `core/layout.ts` (`planLayout`, `bannerPlace`, `minColumns`, `frameMode`, `autoColumn`, `areaHasContent`), `getGridOptions` je Instanz – nur Unit | AC-243 (Konfiguration), AC-246, AC-249, AC-272, Logik von AC-251 bis AC-256, AC-265, AC-282 | – | nein | `sonnet` |
| 18b | Editor-Element mit `editorSchema(data)`, Hinweise, Feldfehler; `getConfigForm` entfernen | AC-247, AC-248, AC-250, AC-277, AC-280, AC-284 | 18a | kurz (Gruppierung, Wortlaut) | `sonnet` |
| 18c | **Geometrie-Baseline v0.4.1 (E2E) zuerst**; Regionen und Überschriften, `display: contents` in „Standard“, Bereichs-Gating (Bild, `get_maps`, Stopp-Dialog), `ui/layout-view.ts` | AC-243, AC-244, AC-245, AC-266, AC-267, AC-270, AC-271, AC-273 | 18a | ja (Regionsüberschriften) | `sonnet`, `opus` bei Schwelle |
| 18d | Banner-Platz, Leerzustand, Skelett je Bereich | AC-265, AC-268, AC-269 | 18c | ja (Leerzustand) | `sonnet` |
| 18e | Vorlagen `stack`/`split` mit festen Anteilen: benannter Container, Eingrenzung der Standard-Regeln, Spalten-Container, DOM-Reihenfolge mit `wide`, Höchsthöhe 60svh (Lösung R-1 einarbeiten; **Pflicht aus Review 18a:** die 320-px-Mindestbreite der Nachbarspalte gilt auch bei festen Anteilen, per CSS-Klemmung, z. B. `minmax(320px, …)`, mit E2E-Test AC-257 bei 1 000 px und 2:1 → 616 : 320; `autoColumn` bei Gesamtbreite unter 480 px: Untergrenze Gesamtbreite/3 gewinnt, getestet in 18a; **Pflicht aus Review 18d:** im Layout „split“ liegt das Ladeskelett in `.layout-column`-Containern; die Skelett-Selektoren `.placeholder .map-block` usw. brauchen dort Regeln (z. B. `.placeholder .layout-column { display: contents }` oder eigene Grid-Regeln) und die Höhe des Auftrags-Skeletts im `.job`-Wrapper ist gegen den fertigen Zustand zu prüfen (AC-269, kein Höhensprung); Test/E2E dafür) | AC-251 bis AC-257, AC-259, AC-264, AC-274, AC-275 | 18c, **R-1 beantwortet**, Gestaltungsvorgabe vor Rot | **ja, Vorgabe vor Rot** (800/1 000 px, Hell/Dunkel) | `sonnet`, `opus` bei Schwelle |
| 18f | Bildhöhe: `nextFrame.raw`, „Höhe folgt Breite“, Höchsthöhe, feste Rasterhöhe (`layout`-Eigenschaft, Füllen, Bildlauf in der Karte; **Annahme aus der Gestaltungsvorgabe, vom Hauptgespräch wegen der Tastaturpflicht (CLAUDE.md, WCAG 2.1.1) übernommen:** `ha-card` bekommt bei festem Bildlauf `tabindex="0"` und `role="region"`, wenn nur „Karte“ sichtbar ist; im Abnahme-Review prüfen) | AC-258, AC-260, AC-263, AC-278, AC-279, AC-281, AC-285, AC-286, AC-287 | 18e | ja (Bildlauf, Mindesthöhe) | `sonnet` |
| 18g | „Automatisch“: `AutoColumnController`, Mess-Adapter | AC-282, AC-283 | 18f | kurz | `sonnet` |
| 18h | E2E nach Tabelle (inkl. AC-261, AC-262, U-8), README (Vorlagen, Rezepte je Grundriss, Grenzen, zwei Kopien), Mock-up-Erweiterung nur falls vom ui-designer gewünscht, Version 0.4.2 | AC-276, E2E zu AC-243 bis AC-287 | 18a–18g | nein | **immer `opus`** (Abnahme der Spec) |

Reihenfolge: 18a → 18b und 18c (parallel möglich) → 18d → 18e → 18f → 18g → 18h → Release v0.4.2.
Blockierend nur R-1 vor 18e.

## Quellen

- HA-Frontend (GitHub `home-assistant/frontend`, Zweig `dev`, abgerufen 2026-12-27):
  `src/panels/lovelace/types.ts` (`LovelaceConfigForm`, `LovelaceGridOptions`),
  `src/panels/lovelace/editor/card-editor/hui-card-layout-editor.ts` (Schalter „Fit content“, Speichern in
  `grid_options`), `src/panels/lovelace/sections/hui-grid-section.ts` (`card.layout = "grid"`, `fit-rows`, kein
  `overflow`), `src/panels/lovelace/cards/hui-card.ts` (`layout`, `getElementGridOptions`).
- https://contributors.home-assistant.io/frontend/custom-ui/card/ („Sizing in sections view“).
- `getConfigElement` vor `getConfigForm`: https://github.com/tinkerologie/ha-unraid/issues/395 (Community, nicht
  offiziell dokumentiert).
