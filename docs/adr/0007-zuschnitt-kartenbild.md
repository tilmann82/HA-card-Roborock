# ADR 0007: Zuschnitt des Kartenbilds (v0.2.2)

- **Status:** Vorgeschlagen
- **Datum:** 2026-12-22
- **Spec:** docs/specs/roborock-card.md, Abschnitt „v0.2.2 Ergänzung: Zuschnitt des Kartenbilds“ (AC-92 bis AC-101)
- **Bezug:** ADR 0006 (Entscheidung 1: Schichten `core`/`ha`/`ui`; Entscheidung 5: Layout per `@container`;
  Inkrement 7: Kartenbild), ADR 0005 (Designsprache)

## Warum ein eigener ADR statt eines Nachtrags zu 0006

ADR 0006 ist akzeptiert und umfasst bereits sechs Entscheidungen über alle Releases. Der Zuschnitt bringt drei
neue, zusammenhängende Entscheidungen (Berechnung, Darstellung, Verhältnis und Zustand) mit eigenen Optionen,
Risiken und Tests. Als Nachtrag würde 0006 unübersichtlich, und die Entscheidung ließe sich nicht getrennt
annehmen oder später ersetzen. ADR 0006 erhält nur einen Verweis in der Umsetzungsreihenfolge.

## Kontext

- Das Kartenbild der Integration hat einen vollständig transparenten Rand. Der Grundriss füllt die Bildfläche
  mit festem Verhältnis (4/3, 3/2, 2/1) nur zu etwa 63 % der Höhe.
- **Ist-Stand (v0.2.1):** `ui/map-view.ts` rendert ein `<img>` absolut in `.map` (`object-fit: contain`).
  `.map` trägt `aspect-ratio: var(--rc-map-ratio)`, ab 800 px `max-block-size: 360px`. `core/map-view-model.ts`
  liefert `kind` und `src` (mit Cache-Buster). Die Wurzel hält `mapLoad` und `mapSrc` und erfährt über
  `@load`/`@error` den Ladestand. Wechselt `src`, während schon ein Bild geladen war, bleibt `mapLoad` auf
  `loaded`: Der Browser zeigt das alte Bild, bis das neue fertig ist (HTML-Spezifikation: Die laufende Anfrage
  ersetzt die aktuelle erst, wenn sie vollständig geladen ist).
- **Treiber:** Der Ausschnitt wirkt nur in der Anzeige (AC-93). Es gibt keine zusätzliche Anfrage (AC-100). Das
  Bild erscheint erst mit fertigem Ausschnitt (AC-96), Folgebilder ohne sichtbaren Zwischenschritt (AC-98).
  Rückfall ohne Fehlermeldung (AC-97). Alternativtext und ARIA bleiben unverändert (AC-101). Richtwert: höchstens
  50 ms je Bild auf einem Mittelklasse-Handy.
- **Plattform:** Das Bild kommt von derselben HA-Instanz (`entity_picture` mit Token, relative URL). Die
  Bildpunkte sind deshalb lesbar, ein „tainted“ Canvas ist nur bei abweichendem Ursprung zu erwarten (Annahme der
  Spec). Ziel sind die aktuellen Browser des HA-Frontends sowie die WebViews der Companion-Apps (iOS: WKWebView,
  also Safari).
- **Geprüft:** `object-view-box` ist nur in Chromium stabil (seit 104). Safari hat es nur in der Technology
  Preview 251, Firefox gar nicht (Stand Dezember 2026). Container-Query-Einheiten (`cqw`/`cqh`) und `svh` gibt
  es in allen Zielbrowsern (Safari ab 16 bzw. 15.4).

## Entscheidung 1: Wo und wie der Ausschnitt berechnet wird

### Option 1A: Synchron im `load`-Handler auf dem bereits geladenen `<img>` per Hilfs-Canvas, Kernlogik rein

Bei `load` zeichnet ein Adapter das vorhandene `<img>` per `drawImage` auf ein Hilfs-Canvas (2D-Kontext mit
`willReadFrequently: true`) und liest `getImageData`. Eine reine Kernfunktion bestimmt aus dem Alphakanal den
Inhaltsbereich und daraus den Ausschnitt.

- Vorteile:
  - Keine zweite Anfrage, denn es werden die Bildpunkte des schon geladenen Elements verwendet (AC-100).
  - Die Berechnung läuft in derselben Aufgabe wie der Bildwechsel. Das HTML-Ereignis `load` wird in derselben
    Aufgabe ausgelöst, in der das neue Bild zur aktuellen Anfrage wird. Lits Update läuft als Microtask vor dem
    nächsten Zeichnen. Damit erscheint ein Folgebild nie mit dem alten Ausschnitt (AC-96, AC-98), ohne zweites
    `<img>`.
  - Die Bounding-Box ist eine reine Funktion auf `Uint8ClampedArray` und ohne DOM testbar.
  - Keine neue Abhängigkeit.
- Nachteile:
  - Blockiert den Hauptthread für die Dauer von Zeichnen, Lesen und Abtasten. Das ist bei üblichen Kartengrößen
    (unter 1 MP) im Bereich weniger Millisekunden, wird aber nicht automatisch gemessen.
  - Das Canvas ist in happy-dom nicht vorhanden. Der Adapter braucht deshalb einen Fake.
- Aufwand: S bis M.
- Risiko: gering. Sehr große Bilder werden durch herunterskaliertes Abtasten abgesichert (siehe Details).

### Option 1B: Asynchron per `createImageBitmap(img)` bzw. `OffscreenCanvas`, ggf. im Worker

- Vorteile: Dekodieren und Abtasten können den Hauptthread entlasten.
- Nachteile:
  - Zwischen `load` und Ergebnis liegt mindestens ein Frame. Das Folgebild wäre in dieser Zeit mit dem alten
    Ausschnitt sichtbar, was AC-98 verletzt. Um das zu vermeiden, bräuchte es ein zweites Element bzw. ein
    unsichtbares Vorladen, und die Wurzel müsste das alte Bild festhalten. Das widerspricht dem Zuschnitt aus
    Inkrement 7 (ein `<img>`, Browser hält das alte Bild).
  - Ein Worker bedeutet ein zusätzliches Bundle-Artefakt. Das ist bei einem Release-Asset als einzelne `.js`
    unhandlich (HACS).
- Aufwand: M bis L.
- Risiko: mittel (Timing, Lebenszyklus, Build).

### Option 1C: Bild selbst per `fetch` laden, `createImageBitmap(blob)` berechnen, dann `src = blob:`-URL setzen

- Vorteile: Der Ausschnitt ist vor der Anzeige bekannt, und es gibt genau eine Anfrage.
- Nachteile:
  - Ersetzt die bewährte Ladekette (`@load`/`@error`, Cache-Buster, Browser hält altes Bild) durch eigenen Code
    mit Abbruch, Fehlerpfaden und `revokeObjectURL`.
  - Die Blob-URL ist ein im Browser gehaltenes Bildobjekt. AC-93 ist damit nicht verletzt (flüchtig), wohl aber
    der Geist des Akzeptanzkriteriums.
- Aufwand: L.
- Risiko: mittel (Regressionen in AC-24 bis AC-27 und AC-32).

### Option 1D: Server- bzw. HA-seitig

Nicht möglich: Die Integration liefert das Bild fertig, und die Karte darf in HA nichts erzeugen oder
speichern (AC-93). Verworfen.

### Entscheidung

Gewählt: **1A.** Das ist die einfachste Lösung, die AC-96, AC-98 und AC-100 ohne zweites Element und ohne
zweite Anfrage erfüllt. 1B wird erst erwogen, wenn die Messung am echten Gerät den Richtwert von 50 ms reißt.

**Details:**

- **Abtasten:** Bis `MAX_SAMPLE_PIXELS` (Startwert 4 000 000, Konstante im Kern) wird in voller Auflösung
  abgetastet. Darüber wird mit einem ganzzahligen Faktor `k = ceil(sqrt(px / MAX))` verkleinert gezeichnet
  (Glättung an). Die gefundene Box wird je Seite um eine Abtastzelle (`k` Bildpunkte) erweitert, also
  konservativ.
- **Algorithmus:** Abtasten von außen nach innen: zuerst Zeilen oben und unten bis zum ersten Treffer, dann in
  diesem Zeilenband Spalten links und rechts. Ein Treffer ist Alpha größer 0. Das ist schneller als ein
  Vollscan, wenn der Inhalt groß ist.
- **Ausschnitt:** Inhaltsbereich plus 2 % der Bildbreite links und rechts und 2 % der Bildhöhe oben und unten,
  auf die Bildgrenzen begrenzt (AC-92). Ergebnis als Anteile `{x, y, w, h}` in 0..1 plus das Verhältnis des
  Ausschnitts in Bildpunkten `r = (w·W)/(h·H)`.
- **Fehlerfälle → `null` → Rückfall (AC-97):**
  - `getContext` liefert `null` (z. B. happy-dom).
  - `getImageData` wirft (`SecurityError` bei tainted Canvas, Speicher).
  - `naturalWidth` bzw. `naturalHeight` ist 0.
  - Kein Bildpunkt mit Alpha größer 0.

  Der Adapter fängt alle Ausnahmen ab und protokolliert nichts (keine Konsole im Produktivbetrieb).
- **Speicher (AC-93):** Ein Hilfs-Canvas auf Modulebene wird wiederverwendet und nach jedem Lesen auf
  `width = height = 0` gesetzt. So bleibt kein Bildinhalt im Speicher, und es wird nichts gespeichert.

## Entscheidung 2: Wie der Ausschnitt angezeigt wird, ohne das Bild zu verändern

### Option 2A: `object-view-box: inset(...)`

- Vorteile: eine Zeile CSS, das Bild bleibt unverändert.
- Nachteile: nur in Chromium stabil. In Safari und damit in der iOS-Companion-App sowie in Firefox fehlt es.
  Allein nicht tragfähig. Als Fortschrittsstufe mit `@supports` gäbe es zwei Darstellungswege mit doppeltem
  Testaufwand.
- Risiko: hoch (Plattformlücke). Verworfen, ggf. später als Vereinfachung, sobald Safari stabil nachzieht.

### Option 2B: `<img>` per CSS-Rechnung in der Bildfläche positionieren (Container-Einheiten, Custom Properties)

`.map` wird, solange sie ein Bild enthält (`data-state` `loading` oder `ready`), zu einem Größen-Container
(`container-type: size`). Die Ansicht setzt am `.map`-Element nur Custom Properties: `--rc-crop-x`, `-y`, `-w`,
`-h` (Anteile) und `--rc-crop-r` (Verhältnis des Ausschnitts). CSS rechnet daraus:

```css
/* Displayed crop: the largest rect with ratio --rc-crop-r that fits into the frame (contain). */
--rc-cw: min(100cqw, 100cqh * var(--rc-crop-r));
--rc-ch: min(100cqh, 100cqw / var(--rc-crop-r));
/* The img is scaled so that the crop has exactly that size, then shifted and centered. */
inline-size: calc(var(--rc-cw) / var(--rc-crop-w));
block-size:  calc(var(--rc-ch) / var(--rc-crop-h));
left: calc((100cqw - var(--rc-cw)) / 2 - var(--rc-cw) * var(--rc-crop-x) / var(--rc-crop-w));
inset-block-start:  calc((100cqh - var(--rc-ch)) / 2 - var(--rc-ch) * var(--rc-crop-y) / var(--rc-crop-h));
```

Die Verschiebung nutzt bewusst das physische `left`: Das Bild hat Pixelkoordinaten ab der linken Kante, daher würde `inset-inline-start` in RTL-Layouts den Zuschnitt spiegeln.

`.map` hat bereits `overflow: hidden` und schneidet den Rest ab. Das Ergebnis ist unverzerrt und zentriert, und
das gilt unabhängig davon, ob die Bildfläche durch Höhenbegrenzung ein anderes Verhältnis als `r` hat (AC-94,
AC-95).

- Vorteile:
  - Dasselbe `<img>` mit derselben Quelle, keine Bildveränderung (AC-93), kein neues Element, kein neuer Fokus,
    Alternativtext und ARIA unverändert (AC-101).
  - Reines CSS: keine Messung der Kartengröße, kein Neurendern bei Größenänderung (passt zu ADR 0006, 5A).
  - Ohne Crop-Properties greifen die bisherigen Regeln (`inset: 0`, `object-fit: contain`). Der Rückfall
    (AC-97) ist damit wörtlich der Stand v0.2.1.
- Nachteile:
  - `container-type: size` auf `.map` macht `.map` für unbenannte `@container`-Regeln seiner Nachfahren zum
    nächstgelegenen Container. Betroffen wäre heute nur `.map-hint`, und die steht nur in Zuständen ohne Bild.
    Deshalb gilt `container-type` nur für `data-state` `loading` bzw. `ready`.
  - In happy-dom ist die Rechnung nicht prüfbar, nur die gesetzten Properties.
- Aufwand: S.
- Risiko: gering.

### Option 2C: Darstellung im `<canvas>` statt `<img>`

- Nachteile: neues Element mit eigener Rolle und eigenem Alternativtext (bricht AC-101 und Inkrement 7). Der
  Canvas hält ein Abbild, was dem Geist von AC-93 widerspricht. Hinzu kommen Neuzeichnen bei Größenänderung und
  Unschärfe bei DPR. Verworfen.

### Option 2D: Hülle mit `transform: scale() translate()` um das `<img>`

- Vorteile: funktioniert überall.
- Nachteile: Ein zusätzliches Element verändert den DOM-Pfad aus Inkrement 7. Die Prozentangaben von
  `translate` beziehen sich auf das eigene Element, und `object-fit: contain` verschiebt den Inhalt je nach
  Rahmenverhältnis. Die Rechnung wird damit von der Rahmengröße abhängig und braucht JS-Messung
  (`ResizeObserver`, in ADR 0006 unter 5B verworfen).
- Aufwand: M. Verworfen zugunsten von 2B.

### Entscheidung

Gewählt: **2B.** Die Werte der Custom Properties berechnet der Kern (Entscheidung 3). Die Ansicht schreibt sie
per `styleMap` an `.map`. Beim ersten Bild bleibt `data-state="loading"` (Bild unsichtbar), bis Laden **und**
Ausschnitt fertig sind. Erst dann wechselt der Zustand gemeinsam mit den Properties auf `ready` (AC-96). Der
Wechsel des Verhältnisses erfolgt ohne Übergang: Für `aspect-ratio`, die Höhe und die Crop-Properties wird
keine `transition` gesetzt (AC-101).

## Entscheidung 3: Seitenverhältnis, Höhenbegrenzung und Zustandshaltung

### Verhältnis und Höhe (CSS)

- `.map { aspect-ratio: var(--rc-frame-ratio, var(--rc-map-ratio, 4 / 3)); }`. `--rc-frame-ratio` setzt die
  Ansicht nur, wenn ein Ausschnitt angezeigt wird bzw. wurde. Leer-, Fehler- und Nicht-verfügbar-Zustände sowie
  das Skelett behalten das Standardverhältnis (Annahmen der Spec).
- **Grenzen 1/2 bis 2/1 (AC-94):** Sie werden im Kern begrenzt, nicht in CSS, damit Schwelle und Test auf
  demselben Wert arbeiten.
- **Höhe:** Ab 800 px bleibt `max-block-size: 360px` (bestehende Regel). Darunter gilt neu
  `.map { max-block-size: 60svh; }` (AC-95).

  Optionen zur Einheit:
  - **`svh`** (kleinste sichtbare Fensterhöhe, Browserleisten eingeblendet): stabil beim Scrollen. Gewählt.
  - **`dvh`:** folgt dem Ein- und Ausblenden der mobilen Browserleiste. Die Bildfläche würde beim Scrollen ihre
    Höhe ändern (Layoutsprung). Verworfen.
  - **`vh`:** auf iOS die größte Höhe. Die Steuertasten könnten unter der Leiste liegen, was das Ziel der
    Annahme verfehlt. Verworfen.

  Wird die Höhe begrenzt, wird die Bildfläche flacher als `r`. Die Darstellung nach 2B bleibt trotzdem
  vollständig, unverzerrt und zentriert (Leerfläche links und rechts).
- **Feste Kartenhöhe aus dem Abschnitts-Raster:** `getGridOptions` liefert `rows: "auto"` (ADR 0006). Setzt der
  Nutzer feste Zeilen, wird die Bildfläche in v0.2.2 nicht an die Rasterhöhe angepasst, sie behält Breite,
  Verhältnis und Höchsthöhe wie bisher. Der Ausschnitt bleibt innerhalb der Bildfläche vollständig und
  unverzerrt, das deckt die Annahme der Spec ab. Eine Anpassung an die Rasterhöhe wäre ein Umbau des
  Kartenlayouts (Flex-Spalte über die ganze Karte) und gehört nicht in v0.2.2. Wie es tatsächlich aussieht,
  zeigt die Sichtprüfung.

### Zustandshaltung (Schwelle AC-98, Kartenwechsel AC-99, Rückfall)

**Option 3A: Reiner Reducer im Kern, Zustand als Feld in der Wurzel** (wie `mapLoad` und `mapSrc` heute)

- Vorteile: Die gesamte Regel (Ladezustand, Schwelle 10 %, Kartenwechsel, Rückfall bei Folgebild) ist eine reine
  Funktion mit Tabellentests. Die Wurzel ruft sie nur in `onMapLoad` und `onMapError` auf. Das bestehende Muster
  bleibt.
- Nachteile: Die Wurzel wächst um ein Feld und wenige Zeilen.
- Aufwand: S.

**Option 3B: `MapCropController` (Lit `ReactiveController`) kapselt Pixel-Adapter, Zustand und `requestUpdate`**

- Vorteile: Die Wurzel bleibt schlanker, und Kartenbild-Logik ist an einer Stelle gebündelt.
- Nachteile: Der Ladestand (`mapLoad`, `mapSrc`) liegt heute in der Wurzel. Ihn in den Controller zu verschieben
  ist ein Refactoring außerhalb der ACs. Teilt man ihn auf, gibt es zwei Zustandsorte für ein Bild. Der
  Controller ist nur über die Komponente testbar, die Logik im Reducer wäre ohnehin rein.
- Aufwand: M.

**Gewählt: 3A.** Die Regeln des Reducers:

- **Eingabe:** `state` = `{ ratio: number | null, imageKey: string | null }` (angezeigtes Verhältnis R und die
  Image-Entität, zu der es gehört), dazu das Ereignis `measured(imageKey, crop | null)`.
- **Erstes Bild bzw. `state.ratio === null`:**
  - Mit Ausschnitt gilt R = begrenztes `r`.
  - Ohne Ausschnitt gilt R = `null`, also Standardverhältnis und volles Bild (AC-97).
- **Gleiche Image-Entität (Folgebild, AC-98):**
  - Mit Ausschnitt: R bleibt, wenn `|r' − R| / R ≤ 0.10`, sonst R = `r'`. Der Ausschnitt ist immer der neue.
  - Ohne Ausschnitt: R bleibt, volles Bild ohne Crop-Properties in Bildfläche R (Annahme der Spec).
- **Andere Image-Entität (AC-99):** R = begrenztes `r'` ohne Schwelle. Ohne Ausschnitt ist R = `null`.
- **`imageKey`** ist die Entitäts-ID des angezeigten Bildes. Je Karte gibt es eine Image-Entität (ADR 0006,
  Plattformfakten), deshalb ist ein Entitätswechsel ein Kartenwechsel. Bei festgelegtem `map_image` bleibt die
  Entität gleich, ein Kartenwechsel wird dann wie ein Folgebild behandelt. Das ist hinnehmbar, weil die
  Festlegung ohnehin ein festes Bild erzwingt.
- **Leer, Fehler, Nicht verfügbar:** setzen den Zustand zurück (`ratio = null`). Das nächste Bild ist wieder ein
  „erstes Bild“.

## Modulzuschnitt und betroffene Dateien

| Datei | Änderung |
|---|---|
| `src/core/map-crop.ts` (neu) | Rein, ohne DOM: `contentBounds(sample)` (Alpha-Scan, Abtastzelle), `cropFromBounds(bounds, W, H)` (2 % Rand, Begrenzung), `clampRatio(r)`, Reducer `nextFrame(state, event)`, `cropStyle(crop)` (Anteile → Werte der Custom Properties). Konstanten: Rand 0.02, Grenzen 0.5/2, Schwelle 0.10, `MAX_SAMPLE_PIXELS`. |
| `src/map-pixels.ts` (neu) | Browser-Adapter neben `loading-timeout.ts`: `readAlpha(img): AlphaSample \| null` mit Hilfs-Canvas, Herunterskalieren und Abfangen aller Fehler. Einzige Stelle mit Canvas-Zugriff. |
| `src/core/map-view-model.ts` | Ergänzt um `frame: { ratio: number \| null; crop: Crop \| null }`. `kind: "ready"` erst, wenn geladen **und** gemessen. |
| `src/roborock-card.ts` | Feld `mapFrame`. `onMapLoad(event)` liest `event.target` über `readAlpha` aus, rechnet mit `cropFromBounds` und ruft `nextFrame` auf. Bei Leer, Fehler oder Nicht verfügbar wird zurückgesetzt. Kein `hass`-Zugriff im Adapter. |
| `src/ui/map-view.ts` | `styleMap` mit `--rc-frame-ratio` und `--rc-crop-*` an `.map`. Das `<img>` (Attribute, `alt`) bleibt unverändert. |
| `src/ui/styles.ts` | `aspect-ratio` mit `--rc-frame-ratio`, `container-type: size` nur bei `data-state` `loading` bzw. `ready`, Positionsregeln nach 2B, `max-block-size: 60svh` unter 800 px. Keine `transition` auf Größe bzw. Lage. |

`hass`-Datenfluss unverändert: `image.*` → `toMapReading` → `buildMapViewModel` → `src`. Neu ist nur der
Rückkanal `load`-Ereignis → Pixel-Adapter → Reducer → View-Model. Keine neue Abhängigkeit, nichts nach
`packages/` (einmalige Nutzung).

## Konsequenzen

**Einfacher:** Die gesamte Regel liegt in reinen Funktionen. Die Darstellung ist reines CSS ohne Messung der
Kartengröße. Der Rückfall ist der unveränderte Stand v0.2.1.

**Schwerer:** Die Berechnung blockiert den Hauptthread kurz. Die Korrektheit der CSS-Rechnung ist nur im Browser
prüfbar.

**Beobachten:**
- Dauer der Berechnung bei echten Kartenbildern (Größe des Bildes der Integration unbekannt).
- Schwankung des Ausschnitts durch Roboter und Ladestation am Rand (die Schwelle dämpft nur das Verhältnis, nicht
  die Lage).
- Unterstützung von `object-view-box` in Safari (mögliche Vereinfachung).

**Erweiterungspunkte:**
- Konstanten im Kern (Rand, Grenzen, Schwelle, Höhenanteil in CSS).
- Ein manueller Zoom ist ausdrücklich Nicht-Ziel, wäre aber über dieselben Custom Properties anschließbar.

**Später teuer:**
- Anpassung der Bildfläche an eine feste Rasterhöhe (Umbau des Kartenlayouts).
- Berechnung im Worker (Build-Artefakt, HACS-Einzeldatei).
- Abhängigkeit vom Timing „`load` und Bildwechsel in derselben Aufgabe“: Wer die Bildquelle künftig asynchron
  setzt (z. B. per `decode()`), muss das Zwischenbild neu absichern.

## Risiken

1. **Richtwert 50 ms gerissen** (sehr große Bilder, langsame Geräte). Gegenmittel: `MAX_SAMPLE_PIXELS` senken
   (stärker herunterskalieren). Erst danach 1B.
2. **Herunterskaliertes Abtasten verliert einen einzelnen, fast transparenten Bildpunkt** (Mittelung rundet auf
   Alpha 0). Das betrifft nur Bilder über `MAX_SAMPLE_PIXELS`. Der Rand von 2 % ist deutlich größer als eine
   Abtastzelle. Das Restrisiko ist akzeptiert.
3. **Tainted Canvas** bei abweichendem Ursprung (z. B. externe URL per Überschreibung). Gegenmittel: AC-97,
   Rückfall ohne Meldung.
4. **Zwischenbild bei Folgebildern**, falls ein Browser zwischen Bildwechsel und `load` zeichnet. Das
   widerspräche der HTML-Spezifikation. Gegenmittel: Sichtprüfung in Chromium und Safari. Falls nötig, wird das
   Bild bis zur Messung per `opacity` gehalten (nur als Rückfall, nicht vorab).
5. **Unbenannte Container-Queries** greifen auf `.map` statt `ha-card`, falls künftig Elemente mit
   `@container`-Regeln in die Bildfläche kommen. Gegenmittel: Kommentar an der Regel. Bei Bedarf wird der
   Karten-Container benannt.

## Teststrategie

| Schicht | Prüft | Werkzeug |
|---|---|---|
| Unit (Kern, `map-crop.test.ts`) | Synthetische `Uint8ClampedArray`: transparenter Rand, Inhalt bis zur Kante, Halbtransparenz (Alpha 1 zählt), vollständig transparent → `null`, einzelner Punkt in der Ecke (Roboter), Abtastzelle k > 1 konservativ. Rand 2 % und Begrenzung auf das Bild (AC-92). `clampRatio` an 1/2 und 2/1 (AC-94). Reducer als Tabelle: erstes Bild, Folgebild innerhalb und außerhalb von 10 % (genau 10 % bleibt), Kartenwechsel ohne Schwelle, Rückfall beim ersten Bild bzw. beim Folgebild, Reset nach Leer oder Fehler (AC-96 bis AC-99). `cropStyle` liefert erwartete Anteile. | Vitest |
| Unit (`map-view-model.test.ts`) | `ready` erst nach Laden und Messung. Zuvor `loading` im Standardverhältnis (AC-96). | Vitest |
| Komponente (`map-view.test.ts`, Karte) | `map-pixels` per `vi.mock` als Fake (liefert Sample, `null` bzw. wirft). Nach `load`: Custom Properties an `.map` gesetzt, `data-state` erst dann `ready`. Rückfall ohne Properties und ohne Fehlermeldung, Karte bedienbar (AC-97). Folgebild: Properties wechseln, `--rc-frame-ratio` bleibt innerhalb der Schwelle. Dasselbe `<img>`-Element (Identität) und unveränderte `src` (AC-93, AC-100). `alt`, Rollen, ARIA, keine neuen fokussierbaren Elemente (AC-101). Der echte Adapter in happy-dom liefert `null` (kein Canvas), also Rückfall. | Vitest, happy-dom |
| HA-E2E | Template-Image mit transparentem Rand unter `/local/` (Testbild aus dem Nutzer-Screenshot nachgebaut, keine echten Daten): `getBoundingClientRect` des `<img>` gegen die Bildfläche, sodass der Inhalt vollständig innen liegt und das Verhältnis passt. Breiten 360, 600 und 900 px. Netzwerk: genau eine Bildanfrage je Zustand (AC-100). | `@factory/ha-e2e` |
| Sichtprüfung | Chromium und Safari bzw. iOS: kein Zwischenbild bei Folgebildern, Höhe 60 % unter 800 px, 360 px darüber, hell und dunkel, reduzierte Bewegung. Dauer der Berechnung im Performance-Panel am Mittelklasse-Handy. | manuell |

**Bewusst nicht getestet:** die CSS-Rechnung in Vitest (happy-dom rechnet kein Layout), Pixelvergleiche, die
Dauer als automatischer Test (instabil). Das echte Canvas in Vitest wird nicht getestet: Es kommt keine neue
Abhängigkeit wie `canvas` bzw. `node-canvas` dazu, denn der Adapter ist dünn und wird im E2E echt ausgeführt.

## Umsetzungsreihenfolge

Jedes Inkrement durchläuft `/tdd` und `/spec-review`. Nummerierung schließt an ADR 0006 an (Zusatz „b“, da v0.3
mit Inkrement 9 beginnt).

- **8b – Kern des Zuschnitts:** `core/map-crop.ts` mit Bounding-Box, Rand, Begrenzung, Abtastzelle, Reducer
  einschließlich Schwelle und Kartenwechsel (AC-92, AC-94, AC-98, AC-99, nur Logik). Nur Unit-Tests, etwa 150
  bis 250 Zeilen mit Tests.
- **8c – Anzeige und Verdrahtung:**
  - `map-pixels.ts`, View-Model-Erweiterung, Wurzel, `map-view.ts` und CSS nach 2B einschließlich `60svh`.
  - Abgedeckt: AC-93, AC-95, AC-96, AC-97, AC-100, AC-101 sowie die sichtbare Seite von AC-92, AC-94, AC-98 und
    AC-99.
  - Komponententests mit Fake-Adapter, danach `ui-designer` und Sichtprüfung.
- **8d – E2E und Abnahme:** Testbild mit transparentem Rand im Mock-HA, E2E-Prüfungen nach Tabelle, Messung der
  Dauer am echten Gerät. **→ Release v0.2.2**
