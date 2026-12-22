# Gestaltungsvorgabe v0.2.2, Inkrement 8c: Zuschnitt des Kartenbilds (Anzeige)

Bezug: ADR 0007 (Entscheidung 2B und 3), Spec AC-92 bis AC-101, Vorgabe Inkrement 7. Nur Anzeige, keine neuen Elemente.

## Aufbau
- Unverändert: `.map` (Frame, `overflow: hidden`, `border-radius: 12px`, Hintergrund `--rc-track`) mit genau einem `<img>`.
- Die Ansicht setzt per `styleMap` am `.map`: `--rc-frame-ratio` (reine Zahl, z. B. `1.2`, kein `/`) und `--rc-crop-x/-y/-w/-h/-r`
  (reine Zahlen, Anteile 0..1), nur wenn ein Ausschnitt gilt. Zusätzlich `data-crop` am `.map` als CSS-Schalter
  (nur markup-seitig, kein ARIA); alternativ `.map[style*="--rc-crop-r"]`. Empfehlung: `data-crop`, robuster.
- Frame: `aspect-ratio: var(--rc-frame-ratio, var(--rc-map-ratio, 4 / 3));` (Test: Regex auf `.map`-Block).
  `--rc-frame-ratio` muss eine Zahl sein, damit der Fallback `4 / 3` bzw. `3 / 2` / `2 / 1` aus den Container-Regeln greift.

## Höhenbegrenzung
- `.map { max-block-size: 60svh; }` (Basis, unter 800 px). Im `@container (min-width: 800px)`-Block bleibt `.map { max-block-size: 360px; }`
  (überschreibt; `svh` nicht dort). Kein `dvh`/`vh` (Layoutsprung beim Scrollen).
- Bei begrenzter Höhe ist der Frame flacher als `r`; die Positionierung (unten) zentriert und beschneidet nie den Inhalt.

## Positionierung des `<img>` (nur mit `data-crop`)
```css
.map[data-state="loading"], .map[data-state="ready"] { container-type: size; } /* eine Regel, nur diese zwei Selektoren */
.map[data-crop] img {
  --rc-cw: min(100cqw, 100cqh * var(--rc-crop-r));
  --rc-ch: min(100cqh, 100cqw / var(--rc-crop-r));
  inline-size: calc(var(--rc-cw) / var(--rc-crop-w));
  block-size: calc(var(--rc-ch) / var(--rc-crop-h));
  inset: auto;
  left: calc((100cqw - var(--rc-cw)) / 2 - var(--rc-cw) * var(--rc-crop-x) / var(--rc-crop-w));
  inset-block-start: calc((100cqh - var(--rc-ch)) / 2 - var(--rc-ch) * var(--rc-crop-y) / var(--rc-crop-h));
  max-inline-size: none; object-fit: fill; /* das Bild ist exakt skaliert, nie verzerrt */
}
```
- Physisches `left` statt `inset-inline-start`: Die Bildkoordinaten laufen immer von der linken Kante, in RTL würde der Zuschnitt sonst gespiegelt.
- Das einfache `.map` (ohne `container-type`) bleibt Pflicht: Test verbietet `container-type` im `.map`-Block und in
  Selektoren mit `empty|unavailable|error`. Kommentar an der Regel: unbenannter Container, `.map-hint` steht nur ohne Bild.
- Inhalt bleibt vollständig und unverzerrt innerhalb des Frames, auch bei fester Rasterhöhe (Frame behält Breite/Verhältnis).

## Zustände
- `loading` (erstes Bild): Bild `opacity: 0`, Puls-Hintergrund unverändert, **keine** Crop-Properties, Standardverhältnis.
- `ready`: Zustand und Properties wechseln im selben Render (AC-96); Einblenden bleibt `opacity` 200 ms (bestehend).
- Fallback ohne Crop (AC-97): kein `data-crop`, keine Properties: Regeln v0.2.1 (`inset: 0`, `object-fit: contain`), keine Meldung.
- Folgebild (AC-98): altes Bild und alter Ausschnitt bleiben `ready`, bis das neue geladen und gemessen ist; Wechsel ohne Übergang.
- `empty`, `error`, `unavailable`: keine Crop-Properties, kein `data-crop`, Standardverhältnis; Meldungen zentriert wie bisher.

## Hintergrund und Kontrast
- Randfläche = `--rc-track` (6 % Text auf transparent), kein neues Token, hell/dunkel automatisch. Der Zuschnitt ändert den
  Kontrast des Grundrisses nicht; Texte (`.map-title`, `.map-hint`) bleiben unverändert (≥ 4,5:1).
- `prefers-contrast: more` / `forced-colors`: bestehender 1px-Rahmen am `.map` bleibt; die Rechnung nutzt `cqw/cqh` (Inhaltsbox), Abweichung ≤ 2 px, unkritisch.

## Layout und Skeleton
- Ab 800 px bleibt `.map` Zeile 1 über beide Spalten (`grid-column: 1 / -1; grid-row: 1`); nichts an den Zeilen 2 und 3 ändern.
- `.skeleton.map-block` behält `aspect-ratio: var(--rc-map-ratio, 4 / 3)` und `max-block-size: 360px` ab 800 px; zusätzlich
  `max-block-size: 60svh` darunter, damit Skeleton und Karte gleich hoch sind. Beim ersten Bild ist `loading` im Standardverhältnis,
  also gleich dem Skeleton: kein Sprung. Ein Verhältniswechsel bei `ready` ist die einzige erlaubte Höhenänderung (AC-94).

## Bewegung und Barrierefreiheit
- Keine `transition` auf `aspect-ratio`, `inline-size`, `block-size`, `inset*`, `width`, `height`, `all` (Test). Bestehende
  `opacity`-Transition bleibt und ist in `prefers-reduced-motion` bereits `none`.
- ARIA, `alt`, Fokus, Rollen unverändert (AC-101): kein `role`, kein `aria-*` am Bild, `aria-busy` nur im `loading`.
- Sichtprüfung nach Umsetzung: Chromium und Safari, 360/600/900 px, hell/dunkel, kein Zwischenbild bei Folgebildern.
