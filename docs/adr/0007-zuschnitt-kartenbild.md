# ADR 0007: Zuschnitt des Kartenbilds (v0.2.2, Nachträge v0.2.3 und v0.2.4)

- **Status:** Entscheidungen 1 bis 3: umgesetzt mit v0.2.2, gelten unverändert weiter. Nachtrag v0.2.3
  (Entscheidungen 4 bis 6): umgesetzt mit v0.2.3. Nachtrag v0.2.4 (Entscheidung 7, Grenzwerte):
  Vorgeschlagen.
- **Datum:** 2026-12-22
- **Änderungsvermerk:** 2026-12-22, Nachtrag „Ausläufer-Erkennung (v0.2.3)“ am Ende ergänzt. Die
  Abschnitte bis „Umsetzungsreihenfolge“ sind inhaltlich unverändert. Wo der Nachtrag sie ergänzt, steht es
  im Nachtrag. 2026-12-22, Nachtrag „Grenzwerte der Ausläufer-Erkennung (v0.2.4)“ ergänzt: Er ersetzt die
  Werte der Konstanten `SPUR_THRESHOLD` und `SPUR_CAP` aus Entscheidung 5 und die davon abhängigen
  Zahlenbeispiele des Nachtrags v0.2.3. Algorithmus und Schnittstelle (Entscheidungen 4 und 5) bleiben.
- **Spec:** docs/specs/roborock-card.md, Abschnitt „v0.2.2 Ergänzung: Zuschnitt des Kartenbilds“ (AC-92 bis AC-101)
  und Abschnitt „v0.2.3/v0.2.4 Ergänzung: Dünne Ausläufer am Rand des Grundrisses“ (AC-102 bis AC-109)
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
- Anpassung der Bildfläche an eine feste Rasterhöhe (Umbau des Kartenlayouts). *(Umgesetzt mit v0.4.2,
  siehe ADR 0008, Z-5 und Z-6.)*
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

---

## Nachtrag: Ausläufer-Erkennung (v0.2.3)

### Kontext

- **Anlass:** Nutzerfeedback zu v0.2.2 mit echtem Grundriss. Dünne Ausläufer (Zacken, Lidar- oder Wandartefakte)
  vergrößern den Inhaltsbereich, sodass rechts und unten etwa 10 bis 15 % der Bildfläche an fast leere Streifen
  gehen.
- **Spec:** AC-102 bis AC-109 mit Begriffen und Werten:
  - Füllung je Spalte bzw. Zeile; Zackenschwelle = 2 % der Höchstfüllung, dünn heißt Füllung kleiner als diese.
  - Kappungsgrenze = 12 % des Inhaltsbereichs je Seite, abgerundet.
  - Plausibilitätsgrenze = 20 % der Fläche des Inhaltsbereichs.
  - Prüfbild P mit Erwartungswerten.
  - Die Werte sind Arbeitsstand; der Nutzer hat sie nicht einzeln bestätigt.
- **Ist-Stand (v0.2.2):**
  - `core/map-crop.ts` → `contentBounds(sample)`: Vollscan über alle Bildpunkte (nicht, wie unter
    Entscheidung 1 beschrieben, von außen nach innen). Bei `scale > 1` wird um eine Abtastzelle je Seite
    erweitert.
  - `cropFromBounds` (2 % Rand) und `nextFrame` (Schwelle 10 %) arbeiten auf dem Raster der Abtastung.
  - `roborock-card.ts` (`onMapLoad`) ruft `readAlpha` → `contentBounds` → `cropFromBounds` auf.
- **Treiber:**
  - Gleiches Ergebnis wie v0.2.2 ohne Ausläufer (AC-105).
  - Rückfall statt Fehler (AC-106).
  - Nie mehr abschneiden als in voller Auflösung (AC-107).
  - Richtwert 50 ms einschließlich Erkennung.
  - Keine neue Option (AC-109).
  - Keine neue Abhängigkeit.

### Entscheidung 4: Algorithmus der Ausläufer-Erkennung

#### Option 4A: Spalten- und Zeilenhistogramm mit Stopp an der ersten dichten Linie (Vorschlag der Spec)

Ein Durchlauf über die Abtastung zählt je Spalte und je Zeile die Bildpunkte mit Alpha > 0 (`Uint32Array` der
Länge `width` bzw. `height`). Aus den Histogrammen folgen:

- **Inhaltsbereich:** erste und letzte Spalte bzw. Zeile mit Füllung > 0. Das ist exakt die Box aus v0.2.2.
- **Höchstfüllung:** getrennt für Spalten und Zeilen. Die Zackenschwelle ist `0.02 · max` (Gleitkomma, nicht
  gerundet). Dünn heißt `fill < threshold` (streng kleiner).
- **Je Seite:**
  - Von der Kante des Inhaltsbereichs nach innen werden die dünnen Linien gezählt, bis zur ersten nicht dünnen.
    Füllung 0, also eine Lücke zwischen Splitter und Grundriss, gilt als dünn.
  - Kappung: `cap = floor(0.12 · Ausdehnung des Inhaltsbereichs)` in Abtastpixeln.
  - Entfernt wird `min(Anzahl, cap)`.
  - Die Spalte bzw. Zeile mit Höchstfüllung ist nie dünn. Deshalb stoppen die gegenüberliegenden Seiten
    spätestens dort und können sich nicht überlappen (AC-103).
- **Plausibilität (AC-106):** Ist der Kernbereich leer, kleiner als 20 % der Fläche des Inhaltsbereichs oder
  nicht endlich, wird die v0.2.2-Box verwendet. Wegen Kappung und Höchstfüllungslinie bleiben rechnerisch
  mindestens 0,76² ≈ 58 %. Die Prüfung ist also eine reine Absicherung, wie die Spec annimmt.

Nachrechnung Prüfbild P (scale 1):

- Rechts sind 60 Spalten dünn (Füllung 3 < 12), die Kappung liegt bei `floor(0.12 · 660) = 79`. Der Kernbereich
  endet rechts bei 800.
- Die Zeilen sind nicht dünn.
- `cropFromBounds` liefert x 180 bis 820 und y 180 bis 820 (AC-102).
- Mit 150 px Zacke: `floor(0.12 · 750) = 90`, der Kernbereich endet bei 860 (AC-104).

- Vorteile:
  - Entspricht der Spec wörtlich. Die Erwartungswerte der ACs lassen sich ohne Interpretation nachrechnen.
  - Ein Durchlauf O(W·H) mit zwei Zählern je gefülltem Bildpunkt, danach O(W+H). Kaum teurer als der heutige
    Vollscan.
  - Ersetzt den bestehenden Scan, statt einen zweiten hinzuzufügen.
  - Rein, deterministisch und mit kleinen synthetischen Bildern testbar.
- Nachteile:
  - Bekannte Grenzen aus der Spec: Eine abgesetzte Linie parallel zur Kante bleibt (dichte Spalten), ein kleiner
    Randraum unter 2 % wird entfernt.
  - Ausläufer quer über die ganze Bildbreite (diagonal) erhöhen die Füllung vieler Spalten nur wenig und werden
    deshalb erkannt. Dicke Ausläufer über 2 % der Höchstfüllung dagegen nicht.
- Aufwand: S (etwa 60 bis 90 Zeilen Kern).
- Risiko: gering.

#### Option 4B: Perzentil-Zuschnitt (z. B. 1 % der gefüllten Bildpunkte je Seite verwerfen)

- Vorteile: sehr einfach, robust gegen einzelne Splitter.
- Nachteile:
  - Schneidet auch echten Inhalt ab, denn es gibt keinen Stopp an der ersten dichten Linie. Das widerspricht
    AC-103.
  - Ohne Ausläufer ist das Ergebnis nicht identisch mit v0.2.2 (AC-105 verletzt).
  - Die Erwartungswerte aus P sind nicht erreichbar.
- Aufwand: S. Risiko: hoch (Spec-Verstoß). Verworfen.

#### Option 4C: Morphologisches Öffnen (Erosion, dann Dilatation) der Alphamaske, danach Bounding-Box

- Vorteile: entfernt dünne Strukturen jeder Richtung, auch diagonale, unabhängig von der Kante.
- Nachteile:
  - Mehrere Durchläufe und eine Hilfsmaske (W·H Byte). Bei 4 MP gefährdet das den Richtwert von 50 ms.
  - Die Strukturelementgröße in Pixeln ist auflösungsabhängig und widerspricht der relativen Schwelle der Spec.
  - Entfernt auch dünne Innenwände bzw. Linien. Die Box bleibt nur dank des Grundrisses stabil, die Ergebnisse
    weichen aber von den AC-Beispielen ab.
  - Kappung und Plausibilität kämen zusätzlich dazu.
- Aufwand: M. Risiko: mittel (Laufzeit, Abweichung von AC-102 und AC-104). Verworfen.

#### Option 4D: Konturverfolgung bzw. Zusammenhangskomponenten (größte Komponente plus Nachbarn)

- Vorteile: könnte abgesetzte Splitter und Symbole als eigene Objekte erkennen (Grundlage für Option 6B).
- Nachteile:
  - Ausläufer hängen meist am Grundriss und sind damit Teil der größten Komponente; das eigentliche Problem
    bleibt ungelöst.
  - Union-Find bzw. Flood-Fill braucht Hilfsspeicher in Bildgröße und deutlich mehr Code.
- Aufwand: L. Risiko: mittel bis hoch. Verworfen.

#### Entscheidung

Gewählt: **4A.** Das ist die einfachste Option, sie erfüllt AC-102 bis AC-106 wörtlich und kostet keine
zusätzliche Laufzeit von Belang.

**Abtastung mit `scale > 1` (AC-107):**

- Füllung, Schwelle und Kappung werden auf dem abgetasteten Raster bestimmt, also in Zellen der Größe k × k
  (Vorgabe der Spec). Der Kernbereich ist eine Box im Zellraster. `cropFromBounds` rechnet wie bisher in
  Anteilen dieses Rasters, eine Rückrechnung in Originalpixel entfällt.
- **Auf Seiten ohne Entfernung** bleibt die Erweiterung um eine Zelle aus v0.2.2. Dadurch ist das Ergebnis ohne
  Ausläufer identisch mit v0.2.2 (AC-105).
- **Seiten, die an einer dichten Linie stoppen**, werden nicht zusätzlich erweitert. Begründung:
  - Die Zelle, die die erste dichte Originalspalte enthält, ist selbst dicht. Eine Spalte mit Füllung ≥ 2 ×
    Schwelle belegt mindestens `ceil(F/k)` Zellen, die Höchstfüllung schrumpft ebenfalls um etwa k.
  - Damit liegt die Kante höchstens k − 1 Pixel außerhalb des Ergebnisses in voller Auflösung, nie innerhalb.
  - Glättung beim Verkleinern macht Nachbarzellen nur voller, nie leerer. Sie verschiebt also nur nach außen.
  - Eine zusätzliche Zelle würde die Grenze „höchstens k“ aus AC-107 reißen.
- **Seiten, die an der Kappung stoppen**, geben eine Zelle zurück (`trim − 1`). Begründung: Die Kappung im
  Zellraster rundet zweimal ab, und die Ausdehnung im Zellraster kann um eine Zelle größer sein. Ohne Rückgabe
  könnte um bis zu etwa 1 + 0,24·k Pixel mehr abgeschnitten werden als in voller Auflösung. Hier gilt „nur nach
  außen“ sicher; die Abweichung liegt bei höchstens 2k Pixeln.
  - **Auslegung der Spec:** AC-107 nennt die Grenze k für Ausläufer und Grundrisskanten. Für die Kappungskante
    liest dieser ADR nur „nie mehr abschneiden“ als verbindlich. Der Reviewer prüft diese Auslegung. Praktisch
    betrifft k > 1 nur Bilder über 4 MP.
- **Unit-Tests** prüfen AC-107 mit einem per Box-Filter (Zellmittel) selbst verkleinerten Prüfbild. Das Verhalten
  des Browser-Filters (bilinear, ggf. Pixel auslassend) wird nicht in Vitest geprüft, siehe Risiken.

**Laufzeit:**

- Ein Durchlauf über `data` (Schritt 4, Alpha bei Index +3). Je gefülltem Bildpunkt werden zwei Zähler erhöht,
  danach folgen vier lineare Läufe über die Histogramme.
- Bei 4 MP (Obergrenze der Abtastung) sind etwa 4 Mio. Iterationen zu erwarten, im Bereich weniger bis etwa
  15 ms auf einem Mittelklasse-Handy. Zusammen mit `drawImage` und `getImageData` liegt das innerhalb des
  Richtwerts von 50 ms.
- Keine Hilfsmaske, Speicher O(W+H).
- Messung in der Sichtprüfung wie bei v0.2.2. Gegenmittel bei Überschreitung bleibt `MAX_SAMPLE_PIXELS`.

### Entscheidung 5: Schnittstelle im Kern

#### Option 5A: `contentBounds` intern erweitern, Signatur und Verdrahtung unverändert

- Vorteile: kein Eingriff in `roborock-card.ts`, keine neue öffentliche Funktion.
- Nachteile:
  - Der Name `contentBounds` bezeichnet in der Spec den Inhaltsbereich. Dass er künftig den Kernbereich liefert,
    widerspricht dem Begriff.
  - Der Rückfall auf die v0.2.2-Box (AC-106) wäre nicht mehr als eigene Funktion vorhanden und nicht getrennt
    prüfbar.
  - Bestehende Tests beschreiben AC-92-Verhalten, das sich stillschweigend ändern würde. Die heutigen Fälle
    bestehen zwar zufällig weiter (keine dünnen Linien), ihre Aussage stimmt aber nicht mehr.
- Aufwand: S. Risiko: gering, aber schlechte Lesbarkeit.

#### Option 5B: neue reine Funktion `coreBounds(sample): Bounds | null` neben `contentBounds`

- `coreBounds` macht einen Histogramm-Durchlauf und liefert den Kernbereich oder, im Rückfall, die v0.2.2-Box.
  `null` nur, wenn kein Bildpunkt Alpha > 0 hat (AC-97 unverändert).
- `contentBounds` behält Signatur, Semantik und Tests. Intern nutzt es denselben Histogramm-Scan
  (`fillProfile(sample)` → `{ cols, rows }`, modulintern), damit es nur eine Scan-Implementierung gibt.
- Zusätzlich exportiert als eigener, kleiner Vertrag: `acceptCore(content, core): Bounds` liefert `core`, wenn er
  plausibel ist, sonst `content` (AC-106). Er wird separat getestet, weil der Fall über Bilddaten praktisch
  nicht erreichbar ist (Annahme der Spec).
- Konstanten im Kern: `SPUR_THRESHOLD = 0.02`, `SPUR_CAP = 0.12`, `MIN_CORE_AREA = 0.2`.
- Verdrahtung: In `roborock-card.ts` (`onMapLoad`) wird `contentBounds` durch `coreBounds` ersetzt (Import und
  ein Aufruf). `map-pixels.ts`, `cropFromBounds`, `nextFrame`, View-Model, Ansicht und CSS bleiben unverändert.
- Vorteile:
  - Die Begriffe der Spec (Inhaltsbereich und Kernbereich) bilden sich 1:1 im Code ab.
  - Die v0.2.2-Tests bleiben gültig.
  - AC-105 ist direkt prüfbar als `coreBounds(s)` gleich `contentBounds(s)`.
- Nachteile: Die Verdrahtung ändert sich um eine Zeile; es gibt eine öffentliche Funktion mehr.
- Aufwand: S. Risiko: gering.

#### Option 5C: Parameter `contentBounds(sample, { trimSpurs: true })`

- Nachteile: ein Boolean-Schalter für zwei Semantiken in einer Funktion. Er lädt zu einer späteren
  Konfigurationsoption ein, die die Spec für v0.2.3 ausschließt (AC-109). Verworfen.

#### Entscheidung

Gewählt: **5B.** Die Verdrahtung ändert sich minimal (ein Bezeichner), die Begriffe bleiben sauber, und
Rückfall sowie Gleichheit mit v0.2.2 sind direkt testbar. AC-109 (Schwelle 10 %, keine Anfrage, keine Option)
folgt ohne weitere Änderung, weil `nextFrame` und die Ladekette unberührt bleiben.

### Entscheidung 6: Roboter- und Dock-Symbol (AC-108)

#### Option 6A: Kein Sonderfall, Schutz nur über die Füllung (Arbeitsstand der Spec)

- Ein Symbol, dessen Spalten bzw. Zeilen die Zackenschwelle erreichen, stoppt das Entfernen. Symbol und
  Ausläufer bis zum Grundriss bleiben sichtbar.
- Ein schmaleres Symbol in einem dünnen Randbereich darf abgeschnitten werden.
- Beispiel: Bei einer Höchstfüllung von 600 px liegt die Schwelle bei 12 px. Übliche Symbole sind größer.
- Aufwand: keiner, das Verhalten folgt aus 4A. Risiko: gering bis mittel, abhängig von Symbolgröße und
  Bildauflösung der Integration.

#### Option 6B: Symbole schützen (nur beschrieben, nicht umzusetzen)

Mögliche Wege:

- (a) **Position aus HA:** Die Karte liest Roboter- und Dock-Koordinaten aus Attributen und rechnet sie in
  Bildpunkte um. Die Image-Entität der Integration liefert dafür nach heutigem Kenntnisstand keine verlässlichen
  Attribute. Das wäre ein neuer Datenpfad mit Kalibrierung und gehört in eine eigene Spec.
- (b) **Erkennung im Bild:** über Farbe (Symbolfarben des Renderers) oder über Form, also eine kompakte
  Komponente über N px wie in 4D.
- Aufwand: M bis L. Hilfsspeicher in Bildgröße, mehr Code, Laufzeit nahe am Richtwert.
- Risiko: hoch.
  - Farben und Formen hängen von der Version der Integration ab und brechen still.
  - Fehlerkennung schützt auch Splitter und hebt die Wirkung von 4A auf.
  - Neue Testbilder je Renderer-Version.

#### Entscheidung

**6A** als Arbeitsstand der Spec. **6B wird nicht umgesetzt.**

**Rückfrage an den Nutzer (über das Hauptgespräch):** Darf ein Roboter- oder Dock-Symbol, das schmaler als die
Zackenschwelle in einem dünnen Randbereich liegt, abgeschnitten werden?

- **Ja (Arbeitsstand):** 6A, kein Mehraufwand.
- **Nein:** eine eigene Spec-Ergänzung für 6B mit Klärung der Datenquelle. Das wäre nicht Teil von v0.2.3.

Die Sichtprüfung am echten Grundriss liefert die Entscheidungsgrundlage, ob das Symbol dort sichtbar bleibt.

### Betroffene Dateien

| Datei | Änderung |
|---|---|
| `src/core/map-crop.ts` | `fillProfile` (intern, ein Durchlauf), `contentBounds` auf Basis von `fillProfile` (gleiches Ergebnis), neu `coreBounds`, `acceptCore`, Konstanten `SPUR_THRESHOLD`, `SPUR_CAP`, `MIN_CORE_AREA`. |
| `src/core/map-crop.test.ts` | Neue Fälle nach Teststrategie, bestehende Fälle unverändert. |
| `src/roborock-card.ts` | `onMapLoad`: `contentBounds` → `coreBounds` (Import und Aufruf). |
| `src/map-crop-view.test.ts` | Ein Fall mit Fake-Sample mit Ausläufer: Crop-Properties zeigen den Kernbereich, `readAlpha` einmal, `src` unverändert (AC-109). |
| `dev/homeassistant/config/www/robert-map-margin.svg` | Um zwei dünne Ausläufer ergänzt (Vorschlag siehe Teststrategie). |
| `e2e-ha/roborock.spec.ts` | Zuschnitt-Prüfungen um Ausläufer ergänzt. |
| `package.json` der Karte, `README`/Changelog | Version 0.2.3 (letztes Inkrement). |

Unverändert: `map-pixels.ts`, `map-view-model.ts`, `ui/map-view.ts`, `ui/styles.ts` und der Editor.
`hass`-Datenfluss unverändert. Keine neue Abhängigkeit, nichts nach `packages/`.

### Teststrategie (Nachtrag)

| Schicht | Prüft | Werkzeug |
|---|---|---|
| Unit (`map-crop.test.ts`) | **AC-102:** Prüfbild P (1000 × 1000, Helfer `sampleOf`) → `coreBounds` = {200, 200, 800, 800}; `cropFromBounds` → x 0,18 bis 0,82 und y 0,18 bis 0,82, `r` = 1. Je ein Ausläufer links, oben und unten (Spiegelungen von P), damit jede Seite einzeln geprüft ist. **AC-103:** dünne Lücke bzw. Türdurchgang zwischen zwei dichten Blöcken bleibt; zwei getrennte Räume bleiben beide; Splitter mit transparenter Lücke vor dem Grundriss wird entfernt. **AC-104:** P mit 150 px Zacke → rechts 860; gleichzeitig ein kurzer Ausläufer oben, der unabhängig voll entfernt wird. **AC-105:** voll gefüllt, Rechteck, 1 px breit, 1 px hoch, einzelner Bildpunkt sowie die bestehenden v0.2.2-Fälle → `coreBounds(s)` gleich `contentBounds(s)`; Grenzfall Füllung genau gleich der Schwelle gilt als nicht dünn. **AC-106:** `acceptCore` mit leerem Kern, Kern unter 20 %, genau 20 % (bleibt), nicht endlichen Werten → Inhaltsbereich; vollständig transparent → `coreBounds` `null`. **AC-107:** P (bzw. P mit 150 px Zacke) per Box-Filter auf k = 2 und k = 3 verkleinert, `scale` = k: Kernkanten · k weichen je Seite höchstens k (Dichtestopp) bzw. 2k (Kappung) vom Ergebnis in voller Auflösung ab, nie nach innen. **AC-108:** Ausläufer mit 20 × 20-Block am Ende bleibt samt Ausläufer; Block, dessen Spalten unter der Schwelle bleiben, wird entfernt. | Vitest |
| Komponente (`map-crop-view.test.ts`) | Fake-`readAlpha` liefert ein kleines P-artiges Sample: Crop-Properties entsprechen dem Kernbereich. Folgebild, in dem der Ausläufer die Schwelle über- bzw. unterschreitet: `--rc-frame-ratio` bleibt innerhalb von 10 %. Kein zusätzlicher `readAlpha`-Aufruf, `src` und `<img>` unverändert (AC-109). | Vitest, happy-dom |
| HA-E2E | `robert-map-margin.svg` (400 × 800, Inhalt 120 × 400 bei (140, 200)) erhält rechts einen Ausläufer von 2 px Höhe und 15 px Länge (Füllung 2 < 8; Kappung `floor(0.12 · 135)` = 16 ≥ 15) und unten einen von 1 px Breite und 40 px Länge (Füllung 1 < 2,4; Kappung `floor(0.12 · 440)` = 52), mit `shape-rendering="crispEdges"` auf ganzen Koordinaten. Die 8d-Prüfungen müssen **unverändert** grün bleiben, denn der Kernbereich ist der bisherige Inhalt (AC-102, AC-105). Zusätzlich liegen die Ausläuferenden außerhalb der Bildfläche. Die genauen Maße legt der `test-engineer` fest. | `@factory/ha-e2e` |
| Sichtprüfung | Synthetisches Bild aus dem E2E in Chromium und Safari (360, 600 und 900 px, hell und dunkel). Abnahme durch den Nutzer an **seinem echten Grundriss** (liegt nicht im Repo, wird nicht eingecheckt): Gewinn rechts und unten, Roboter und Dock sichtbar (Grundlage für die Rückfrage zu 6B), Dauer im Performance-Panel am Mittelklasse-Handy. | manuell |

**Bewusst nicht getestet:**

- Der Filter des Browsers beim Verkleinern über 4 MP.
- Die Dauer als automatischer Test.
- Pixelvergleiche.
- Das echte Kartenbild des Nutzers als Testdatei (Datenschutz, nicht im Repo).

### Risiken (Nachtrag)

1. **Werte nicht bestätigt** (2 %, 12 %, 20 %). Am echten Grundriss kann die Kappung zu knapp sein: Sehr lange
   Ausläufer bleiben teilweise (AC-104, bekannt). Gegenmittel: Konstanten im Kern anpassen, nach Spec-Änderung.
2. **Pixel auslassender Verkleinerungsfilter** (k ≥ 3, niedrige Glättungsqualität) könnte eine schmale dichte
   Linie verlieren. Dann würde mehr abgeschnitten als in voller Auflösung (AC-107). Betrifft nur Bilder über
   4 MP, und die Grundrissfläche selbst ist breit. Restrisiko akzeptiert. Gegenmittel bei Befund:
   `imageSmoothingQuality = "high"` im Adapter (eigene Änderung mit Test).
3. **Schwankender Ausschnitt** bei Folgebildern um die Schwelle. Die Bildfläche bleibt durch AC-98 ruhig, die
   Lage des Ausschnitts kann springen. Wird in der Sichtprüfung beobachtet.
4. **Abgeschnittenes schmales Symbol** (AC-108), siehe Rückfrage zu Entscheidung 6.
5. **Auslegung AC-107 an der Kappungskante** (≤ 2k statt ≤ k, nur nach außen), siehe Entscheidung 4.

### Erweiterungspunkte und später Teures

- Die Konstanten sind die einzigen Stellschrauben. Eine Konfigurationsoption ist laut Spec offen und nicht Teil
  von v0.2.3. Sie wäre über einen Parameter von `coreBounds` anschließbar, ohne den Algorithmus zu ändern.
- **Teuer** wäre ein Symbolschutz nach 6B (Datenquelle, Bildanalyse) oder ein Wechsel zu 4C bzw. 4D (Laufzeit,
  Hilfsspeicher).

### Umsetzungsreihenfolge (Nachtrag)

- **8e – Kern und Verdrahtung:**
  - `fillProfile`, `coreBounds`, `acceptCore`, `contentBounds` auf gemeinsamem Scan, Umstellung in `onMapLoad`,
    Komponentenfall.
  - Abgedeckt: AC-102 bis AC-108 (Logik) und AC-109 (Komponente).
  - Etwa 200 bis 300 Zeilen mit Tests.
- **8f – E2E und Abnahme:**
  - Testbild mit Ausläufern, E2E-Ergänzung, Sichtprüfung (`ui-designer`).
  - Abnahme am echten Grundriss durch den Nutzer und Antwort auf die Rückfrage zu 6B.
  - Version 0.2.3.
  - Abnahme-Review mit `opus`. **→ Release v0.2.3**

---

## Nachtrag: Grenzwerte der Ausläufer-Erkennung (v0.2.4)

### Kontext

- **Anlass:** Abnahme von v0.2.3 am echten Grundriss des Nutzers. Die Ausläufer werden kaum entfernt.
- **Messung** (Diagnose am Original, nicht im Repo): 1468 × 1824 px, Deckkraft nur 0 oder 255, `scale` = 1,
  Höchstfüllung 1076 px je Spalte und 696 px je Zeile.
  - Rechts: Die ersten etwa 120 Spalten vom Rand sind zu 0,4 bis 4,1 % der Höchstfüllung gefüllt (Ausläufer
    etwa 16,9 % der Inhaltsbreite). Ab Spalte 120 springt die Füllung auf 36 %.
  - Unten: Die ersten 85 bis 90 Zeilen sind zu 1,1 bis 5,2 % gefüllt, danach mindestens 37 %.
  - Links: eine Randspalte mit 4,5 %, danach 70 %. Oben: Der Rand beginnt bei 20 %.
- **Wirkung gemessen:**

  | Schwelle / Kappung | rechts entfernt | unten entfernt |
  |---|---|---|
  | 2 % / 12 % (v0.2.3) | 24 px | 16 px |
  | 5 % / 12 % | 85 px | 56 px |
  | 10 % / 20 % | 116 px | 84 px |

  Mit 10 %/20 % umfasst der Kernbereich etwa 592 × 1060 px, das sind etwa 74 % der Fläche des
  Inhaltsbereichs, weit über der Plausibilitätsgrenze von 20 %.
- **Ursache:** Die Ausläufer sind stärker gefüllt (bis 5,2 %) als von der Spec angenommen (unter 2 %), und der
  Ausläufer rechts ist länger als die Kappung von 12 %. Beide Werte begrenzen also gleichzeitig.

### Entscheidung 7: Werte von `SPUR_THRESHOLD` und `SPUR_CAP`

#### Option 7A: Nur die Konstanten anheben (10 % / 20 %), Verfahren unverändert

- Vorteile:
  - Zwei Zahlen im Kern, kein neuer Code, keine neue Schnittstelle. Die Begriffe und Beispiele der Spec
    bleiben nachrechenbar.
  - Am gemessenen Grundriss mit deutlichem Abstand: Schwelle 10 % liegt etwa doppelt so hoch wie der
    stärkste Ausläufer (5,2 %) und weit unter der Grundrisskante rechts und unten (ab 36 %). Kappung 20 %
    deckt den Ausläufer rechts (16,9 %) mit Reserve.
- Nachteile:
  - Nur an einem Grundriss gemessen. Schmale oder kleine Räume, Nischen und Erker am Rand unter 10 % der
    Höchstfüllung werden innerhalb der Kappung entfernt (bekannte Grenze, Spec).
  - Symbole (AC-108) stoppen das Entfernen erst ab 10 % der Höchstfüllung, am echten Grundriss etwa 108 px
    hoch bzw. 70 px breit. Übliche Symbole in einem dünnen Randbereich werden damit abgeschnitten.
- Aufwand: XS (Konstanten, Kommentar, Testerwartungen). Risiko: gering bis mittel (Übertragbarkeit).

#### Option 7B: Zurückhaltender anheben (5 % / 12 % bzw. 5 % / 20 %)

- Vorteile: weniger Risiko für schmale Randräume und Symbole.
- Nachteile: Gemessen entfernt 5 %/12 % rechts nur 85 von etwa 120 px und unten 56 von etwa 88 px. Die
  Spitzen der Ausläufer (bis 5,2 %) und die Kappung begrenzen weiter. Das Ziel aus dem Nutzerfeedback wird
  verfehlt.
- Aufwand: XS. Risiko: gering, aber Wirkung unzureichend. Verworfen.

#### Option 7C: Lauflängen-Bewertung statt Füllung (längster zusammenhängender Lauf je Spalte bzw. Zeile)

- Idee: Eine Linie gilt als dünn, wenn ihr längster Lauf gefüllter Bildpunkte kurz ist, unabhängig davon,
  wie viele Bildpunkte sie insgesamt enthält. Das würde Ausläufer erkennen, deren Spalten durch mehrere
  kurze Stücke eine hohe Füllung erreichen, und dicke Symbole besser von verstreuten Artefakten trennen.
- Nachteile:
  - Ein neuer Begriff in der Spec, neue Erwartungswerte für alle ACs und Prüfbilder, mehr Code im Scan
    (Laufzähler je Spalte), Neubewertung von AC-107 (Verkleinern verbindet bzw. trennt Läufe).
  - Für den gemessenen Grundriss nicht nötig: Die Füllung trennt dort Ausläufer (bis 5,2 %) und Grundriss
    (ab 20 %) bereits klar.
- Aufwand: M. Risiko: mittel. **Zurückgestellt:** erst, wenn weitere echte Grundrisse zeigen, dass die
  Füllung allein Ausläufer und Räume nicht trennt. Dann mit eigener Spec-Ergänzung.

#### Entscheidung

Gewählt: **7A** (Maintainer-Entscheidung für v0.2.4). Die Konstanten in `src/core/map-crop.ts`:

- `SPUR_THRESHOLD = 10` (bisher 50). Die Konstante bleibt der Nenner des Anteils (1/10 = 10 % der
  Höchstfüllung), damit der Vergleich ganzzahlig bleibt: dünn heißt `10 * fill < max`. Füllung genau
  gleich 10 % ist nicht dünn (wie bisher). Der Kommentar an der Konstante nennt 10 %.
- `SPUR_CAP = 20` (bisher 12), Prozent der Ausdehnung des Inhaltsbereichs je Seite:
  `cap = floor(extent * 20 / 100)`.
- `MIN_CORE_AREA = 5` (20 %) unverändert. Wegen der Kappung bleiben rechnerisch mindestens 0,6² = 36 % der
  Fläche des Inhaltsbereichs; die Prüfung bleibt eine reine Absicherung.

**Abtastung mit `scale > 1` (AC-107):** unverändert nach Entscheidung 4 (Dichtestopp ohne Erweiterung,
Kappungsstopp mit `trim − 1`). Die Abschätzung an der Kappungskante wird zu etwa 1 + 0,40·k Pixel möglicher
Überschneidung ohne Rückgabe (bisher 1 + 0,24·k); mit Rückgabe einer Zelle gilt weiter „nur nach außen,
höchstens 2k“. Die Voraussetzung für die Grenze k am Dichtestopp (Grundrisskante mindestens doppelt so voll
wie die Schwelle, also jetzt 20 %) erfüllt der gemessene Grundriss an den Seiten mit Ausläufern (36 % bzw.
37 %). Betrifft weiterhin nur Bilder über 4 MP; der gemessene Grundriss (2,7 MP) wird in voller Auflösung
abgetastet.

**Unverändert:** Algorithmus 4A, Schnittstelle 5B (`coreBounds`, `acceptCore`, `contentBounds`), Verdrahtung,
Ansicht, CSS, `hass`-Datenfluss. Keine neue Abhängigkeit, keine Konfigurationsoption (AC-109).

### Zahlenbeispiele neu (Prüfbild P, `scale` = 1)

- Höchstfüllung der Spalten 600, Schwelle 60, Zackenfüllung 3 (dünn). Kappung rechts `floor(0,20 · 660)` =
  132 ≥ 60, Kernbereich endet bei 800, Ausschnitt x und y 0,18 bis 0,82, `r` = 1 (AC-102, unverändert).
- AC-104: Die 150-px-Zacke aus v0.2.3 liegt jetzt mit Kappung `floor(0,20 · 750)` = 150 vollständig in der
  Kappung und wird ganz entfernt. Neues Beispiel: Zacke 200 px bis zum Bildrand, Inhaltsbereich 200 bis 1000,
  Kappung 160, Kernbereich endet bei 840.
- E2E-Bild `robert-map-margin.svg`: Spalten-Höchstfüllung 440, Schwelle 44 > Füllung 2 des rechten
  Ausläufers; Kappung rechts `floor(0,20 · 135)` = 27 ≥ 15. Zeilen-Höchstfüllung 135, Schwelle 13,5 >
  Füllung 1 des unteren Ausläufers; Kappung unten `floor(0,20 · 440)` = 88 ≥ 40. Beide werden weiter
  vollständig entfernt, die 8f-Prüfungen bleiben gültig.

### Konsequenzen und Risiken (Nachtrag v0.2.4)

1. **Übertragbarkeit:** Werte an einem Grundriss gemessen. Schmale bzw. kleine Randräume unter 10 % werden
   innerhalb von 20 % je Seite entfernt. Gegenmittel: weitere echte Grundrisse in der Abnahme; bei Befund
   Konstanten nach Spec-Änderung anpassen oder Option 7C aufgreifen.
2. **Symbole (AC-108):** Die Rückfrage zu Entscheidung 6 gewinnt an Gewicht, weil übliche Symbole jetzt
   unter der Schwelle liegen. 6A bleibt Arbeitsstand.
3. **Schwankung zwischen Folgebildern** bleibt durch AC-98 gedämpft; die größere Kappung kann den Sprung der
   Lage vergrößern. Beobachtung in der Sichtprüfung.

### Umsetzungsreihenfolge (Nachtrag v0.2.4)

- **8g – Grenzwerte, Tests und Release (ein Inkrement):**
  - Testerwartungen an 10 %/20 % anpassen (rot), dann Konstanten und Kommentar ändern (grün).
  - Optional verschärft der `test-engineer` das E2E-Bild um einen Ausläufer, dessen Füllung zwischen 2 % und
    10 % liegt, damit die neuen Werte auch im Browser belegt sind.
  - Abgedeckt: AC-102 bis AC-109 mit neuen Zahlen. Etwa 50 bis 120 Zeilen, überwiegend Tests.
  - Abnahme am echten Grundriss durch den Nutzer, Version 0.2.4, Abnahme-Review mit `opus`.
    **→ Release v0.2.4**

## Nachtrag: Mock der Roborock-Integration für die E2E-Prüfung von v0.3

**Anlass:** Raumreinigung, Einstellungsbereich und Auftragsliste (v0.3) brauchen ein Vacuum mit
SEND_COMMAND und die Antwortaktion `roborock.get_maps`. Beides können Template-Entitäten nicht liefern; die
Testinstanz hat keine Roborock-Integration (und keinen Zugang zu einem echten Gerät).

**Optionen:**

- **A (gewählt): eigene Mini-Integration `roborock_mock`** unter `dev/homeassistant/config/custom_components/`
  (Python, keine Abhängigkeiten, keine Config-Entry). Sie stellt `vacuum.ruby` mit START, PAUSE, STOP,
  RETURN_HOME und SEND_COMMAND bereit, registriert `roborock.get_maps` (Antwortaktion, erfundene Karten
  „Erdgeschoss“ und „Obergeschoss“ mit Räumen) und zwei Steueraktionen für die Tests
  (`roborock_mock.set_state`, `roborock_mock.reset`). Aufgerufene `send_command`-Befehle zeichnet sie im
  Attribut `commands` auf (mit dem Stand des Select „Reinigungsmodus“ zum Zeitpunkt des Befehls). Karten-Select,
  Raum-Sensor, Auftrags-Helfer und Reinigungsmodus bleiben Template-/Helfer-Entitäten in `configuration.yaml`.
  Vorteil: die Karte läuft echt gegen echte Aktionen, Verlauf und Websocket. Nachteil: Python-Code im Repo,
  einmaliger Neustart des Containers nach Änderungen an der Integration.
- **B: Template-/Skript-Simulation allein.** Verworfen: Ein Template-Vacuum hat kein SEND_COMMAND, und die
  Aktion `roborock.get_maps` lässt sich in YAML nicht in der Domäne `roborock` anlegen.
- **C: Mock-Karte ohne HA** (Komponententests). Deckt den Zusammenhang aus Websocket, Verlauf und Registry nicht ab.

**Folgen:** `.gitignore` nimmt `custom_components/` auf (ohne `__pycache__`); die Integration wird mit
`roborock_mock:` in `configuration.yaml` geladen. Sie gehört nicht zum Release (HACS prüft nur das Wurzelverzeichnis
und `dist`). Die Spec `cards/roborock/e2e-ha/rooms.spec.ts` hängt die Karte mit dem echten `hass` des HA-Frontends
selbst in die Seite, statt das gemeinsame Testdashboard zu ändern; so bleiben die bestehenden Prüfungen
unverändert. Der Lauf löscht vor jedem Test den Verlauf von `vacuum.ruby` und `sensor.robert_raum`
(`recorder.purge_entities`), weil der Lauf-Reducer einen Plan ablehnt, wenn kurz zuvor ein anderer Lauf begann.

**Grenzen (Review E2E v0.3):** Diese E2E-Tests laufen nur lokal (`pnpm ha:up`, danach
`pnpm --filter ./cards/roborock test:ha`), nicht in der CI: `ha-e2e.yml` führt nur den Harness-Test aus. Ein
Docker-Job in der CI wäre ein späteres Vorhaben. Bekannte Kleinigkeiten ohne Blocker: `recorder.purge_entities`
wirkt asynchron (das Warten auf neue Verlaufszeilen beruht auf der Reihenfolge der Recorder-Warteschlange);
das Attribut `commands` des Mocks wächst bis zum `reset`.
