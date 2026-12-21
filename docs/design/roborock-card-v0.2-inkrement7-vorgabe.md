# Gestaltungsvorgabe: Roborock-Karte v0.2, Inkrement 7 (Kartenbild)

Modus Vorgabe, kein Code. Grundlagen: `roborock-card-ui.md` (Hero: Karte oben), Vorgaben v0.1 Inkrement 4 und 6, `src/ui/styles.ts`, AC-24 bis AC-27, AC-32,
rote Tests `map-view.test.ts`, `core/map-view-model.test.ts`, `layout.test.ts` (`.map`). Nur HA-Variablen mit Fallback, keine neuen Hex-Werte.

## 0. Widerspruch zu `layout.test.ts` (test-engineer muss anpassen)
Das Kartenbild steht ab 800 px **über beiden Spalten** (Hero, volle Breite). Alle Zeilen darunter rücken um eine nach unten. Die Tests in "banner and notice next to the controls" fixieren
heute Zeile 1 bis 3 und passen dann nicht mehr: Banner/Hinweis `grid-row: 3` wird `4`; Steuerung `1 / span 3` wird `2 / span 3`, ohne Banner `1 / span 2` wird `2 / span 2`;
Kopf und Spur rücken auf Zeile 2 und 3. Der Platzhalter folgt (Abschnitt 5). Sonst kein Widerspruch: `:has(> .error-banner)`/`:has(> .notice)`-Muster, "kein `span 3` per verschachteltem `:has`",
`.placeholder` über `1 / -1` bleiben gültig. DOM-Vertrag aus den Tests (`.map`, `data-state`, `aria-busy`, dasselbe `<img>`, `role="status"` im Fehler) wird nicht angetastet.
Fallback ohne Teständerung (schlechter): Karte in Zeile 4 unter Status und Steuerung; widerspricht dem freigegebenen Entwurf "Karte oben".

## 1. Position
`.map` ist das **erste Kind von `.view`** (vor Kopf, Spur, Fehlerblock, Steuerung); Lesereihenfolge = Bildreihenfolge.
- **Mobil und < 800:** einspaltig: Karte, Status (Kopf, Spur), Fehler/Hinweis, Steuerung. Abstand 16 wie bisher.
- **≥ 800:** `.map { grid-column: 1 / -1; grid-row: 1 }`. Darunter wie Inkrement 6, jeweils eine Zeile weiter: Kopf Spalte 1 Zeile 2, Spur Spalte 1 Zeile 3, Steuerung Spalte 2 Zeile 2 `span 2`
  (mit Banner/Hinweis `span 3`, dieser Spalte 1 Zeile 4). Die `:has(> …)`-Regeln bleiben, nur die Zahlen ändern sich. Ohne Steuerung (leerer Slot) einspaltig, Karte oben.
- Das Layout "Karte links 1,25fr, Status/Steuerung rechts" aus `roborock-card-ui.md` kommt erst mit v0.3 (Raumchips). Für v0.2 reicht die volle Breite mit Höhenkappe.

## 2. Fläche, Seitenverhältnis, kein Sprung
- `.map`: `position: relative; overflow: hidden; border-radius: 12px; inline-size: 100%`, `aspect-ratio` aus `--rc-map-ratio`: < 480 **4 / 3**, 480 bis 799 **3 / 2**, ≥ 800 **2 / 1** mit `max-block-size: 360px`
  (die Höhenkappe bricht das Verhältnis bewusst; `.map` bleibt volle Breite, Bild zentriert). Das Verhältnis liegt am **Rahmen**, nie am Bild, in allen fünf Zuständen gleich.
- `.map img`: `position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: contain; object-position: center; display: block`. Anderes Bildformat: Letterbox, nie beschneiden, nie strecken.
- Fläche: `--rc-track` (6 % Text); PNG bleibt transparent. Kein Rand, kein Schatten (Rand nur bei `prefers-contrast`/`forced-colors`, Abschnitt 6).
- Der Platzhalter der Gesamtkarte bekommt als erstes Kind einen `.skeleton.map-block` mit **derselben** `--rc-map-ratio`-Regel (Variable am Container gesetzt, nicht doppelt gepflegt). Ladezustand und fertiger Zustand: gleiche Höhe.

## 3. Zustände (`data-state`)
| Zustand | Darstellung |
|---|---|
| `loading` | Fläche pulsiert wie `.skeleton` (Deckkraft 1 zu 0,55 zu 1, 1,6 s); `<img>` bleibt im DOM mit `opacity: 0`; `aria-busy="true"`. Reduced-motion: statisch, Deckkraft 0,8 |
| `ready` | `<img>` `opacity: 1`, Einblenden 200 ms (`cubic-bezier(.32,.72,0,1)`), Reduced-motion: ohne |
| `empty` / `unavailable` | zentriert, Spalte, Abstand 8: Icon 32 (Karte/Faltplan, `currentcolor`, `aria-hidden`, neu in `icons.ts`, keine SF-Symbole), Titel 15/600 `--primary-text-color`, Zusatz 13 `--secondary-text-color`; kein `<img>`, keine Rolle |
| `error` | gleiche Optik mit Warnsymbol; Inhalt in `<div role="status">` (höflich, kein `alert`: Karte ist nicht kritisch, AC-27) |
- **Wichtig (Aktualisierung AC-25):** Das Skeleton gilt nur für das **erste** Laden. Ein Folgebild (neue Roboterposition, wenige Sekunden Takt) muss ohne Rückfall auf `loading` das alte Bild stehen lassen,
  sonst flackert die Karte. Umsetzung im View-Model/Render, nicht im CSS (offen, siehe 7).
- Text immer mit Symbol, nie nur Farbe. Texte umbrechen (`overflow-wrap: anywhere`), < 240 px Containerbreite entfällt der Zusatztext (Titel + Icon bleiben).

## 4. Texte und Alt
| Schlüssel | de | en |
|---|---|---|
| Alt | `Karte von {Gerät}` | `Map of {device}` |
| empty | `Keine Karte verfügbar` / `Für diesen Roboter wurde keine Kartenentität gefunden.` | `No map available` / `No map entity was found for this vacuum.` |
| unavailable | `Karte nicht verfügbar` / `Die Karte antwortet nicht.` | `Map unavailable` / `The map is not responding.` |
| error | `Karte konnte nicht geladen werden` / `Beim nächsten Update wird es erneut versucht.` | `Couldn't load the map` / `It will be retried on the next update.` |
Gerät = derselbe Name wie im Kartentitel (Anzeigename, nie die Entity-ID). Die Tests prüfen "Karte"/"map", "nicht verfügbar", Alt mit Gerätename; die Formulierungen oben erfüllen das.

## 5. Gesamtkarte, Raster, Höhe
- Gesamthöhe wächst um Karte + Abstand 16: Schmal ca. 216 + 16, Mittel 480 px breit ca. 320 + 16, Breit 360 + 24. Karten unter dem Dashboard rücken nach (hinzunehmen wie bisher).
- `getGridOptions`: **`rows: "auto"` und `min_rows: 2` bleiben**; Inhalt ist immer höher als der Boden. `min_columns: 6` bleibt: bei ca. 150 bis 220 px Breite (Kompakt) ist die Karte klein, aber noch erkennbar.
- Placeholder ≥ 800: `.map-block` `grid-column: 1 / -1; grid-row: 1`, Kopf/Spur Spalte 1 Zeile 2 und 3, `.controls-block` Spalte 2 Zeile 2 `span 2`.
- Fehler- oder Leerzustand der Karte blockiert nichts: Steuerung, Status und Banner bleiben unverändert (AC-27).

## 6. Barrierefreiheit
- Kontrast: Titel `--primary-text-color` auf 6-%-Tönung (≥ 4,5:1), Zusatz `--secondary-text-color` auf derselben Tönung nachmessen (HA hell nahe 4,2:1, Risiko wie beim Info-Hinweis): Zusatztext notfalls `--primary-text-color`, Weight 400. Icon 3:1.
- `prefers-contrast: more`: `.map { border: 1px solid var(--primary-text-color) }`. `forced-colors: active`: `.map { border: 1px solid CanvasText }`, Icon `CanvasText`, Skeleton ohne Hintergrund (Rand trägt).
- Bild nicht interaktiv: kein Fokusziel, kein `tabindex`, kein Klick/Hover-Effekt (`cursor: default`); Alt beschreibt, ohne Positionsdaten. Während `aria-busy` kein zusätzlicher Lesertext.
- Reduced-motion: Puls und Einblenden aus (in den vorhandenen `@media`-Block aufnehmen).

## 7. Offene Fragen
1. Volle Fläche auch bei `empty`/`unavailable`/`error` (empfohlen: kein Sprung vom Skeleton, aber auf dem Handy 216 px Leerraum) oder flacherer Rahmen (z. B. 16 / 5)? Test verlangt `aspect-ratio` je Zustand nur am `.map`.
2. Folgebild ohne `loading`-Rückfall: View-Model/Implementer muss das festlegen (siehe 3); kein Test erzwingt es bisher (nur "Bild bleibt definiert").
3. Reale Bildformate der Roborock-Karte in HA prüfen (U-2 in der Sichtprüfung); ggf. Verhältnisse 4/3, 3/2, 2/1 anpassen.
4. Karte oben schiebt die Steuerung mobil unter die erste Bildschirmhöhe (ca. 520 px bis zu den Tasten): akzeptiert (Hero-Entscheid), Gegenvorschlag nur bei Nutzerrückmeldung.
