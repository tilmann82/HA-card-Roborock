# Roborock-Karte v0.3.2, Inkrement 14m: Auftragsanzeige (Gestaltungsvorgabe)

Grundlage: Leitfaden, ADR 0002, ADR 0006 Nachtrag v0.3.2 (V-4, V-5), Spec AC-85, 147, 152, 153, 158, 161, 162.
Bestand bleibt (Kopf, Pillen 13/600, Summary, Liste, Tokens `--rc-track`, `--rc-fill`, `--rc-accent`,
`--rc-job-muted`). Keine neuen interaktiven Elemente, keine neuen Touch-Ziele, keine Hex-Werte.

## 1. Wartezustand „Roboter startet …“ (AC-147, AC-161)
- Ort: `.job-summary`, anstelle von „aktiver Raum“ (es gibt keinen). Eine `.job-hint`-Zeile: Symbol `clockIcon`
  (16 px, neutral, `--rc-job-muted`) + Text 15/400 `--rc-job-muted`. Kein Spinner, kein Puls, keine Animation.
- Darunter wie gewohnt „0 von n erledigt“ (tabular-nums) und Balken mit `--progress: 0` (Balken bleibt leer,
  das ist der ehrliche Zustand). Ohne Plan: Hinweis „Auftrag nicht bekannt“ (Info) als zweite Hinweiszeile,
  keine Liste. Alle Zeilen „offen“, keine laufende Zeile, kein „unterwegs“.
- Keine Pille, keine Endzeit. `aria-busy` nicht setzen (das gilt nur für das Laden der Historie).
- Der Hinweis ist kein `role="alert"` und keine eigene Live-Region (AC-147: nicht angesagt).
- Der Hinweis verschwindet mit der ersten echten Raummeldung; die Summary-Höhe ändert sich dabei kaum
  (Hinweiszeile wird durch aktive Zeile 17/600 ersetzt, kein Sprung der Liste darunter erwartet; nicht animieren).

## 2. Pille „Lauf beendet“ (AC-153)
- Neue Art `data-kind="ended"` in `pills()` bei `phase === "ended"`; Text „Lauf beendet“ / „Run ended“.
- Neutral, bewusst unterscheidbar von Erfolg (Haken, `--rc-fill`-Tönung) und „Abgebrochen“ (Kreuz): Symbol
  Zielflagge/Flagge (neues `flagIcon`, 16 px, Strich-Stil wie die übrigen Icons; nicht Haken, nicht Kreuz).
- Farbe: Standard-Pillenfläche (Text-Farbe 6 % transparent), Text `--primary-text-color`, Symbol
  `--rc-job-muted`. Keine Akzent- oder Fehlerfarbe. Kontrast Text ≥ 4,5:1 hell/dunkel (Primärtext auf
  6-%-Tönung auf `--rc-track`; in der Sichtprüfung messen), Symbol ≥ 3:1.
- „Abgebrochen“ bleibt unverändert (ebenfalls neutral); die Unterscheidung läuft über Wort und Symbol.
- `forced-colors`: erbt die Regel für `.job-pill` (Canvas, 1 px CanvasText, Symbol CanvasText); Wort und Form
  tragen die Bedeutung, nichts hängt an Farbe.

## 3. Endzeit „Beendet am 23.12. um 19:42“ (AC-158, 159, 160, 162)
- Ort: eigene Zeile `<p class="job-end">` als erstes Kind der `.job-summary` bei Ergebnis, direkt unter dem
  Kopf (Titel + Pillen), vor „n von m erledigt“. Reihenfolge im DOM gleich der sichtbaren Reihenfolge: Titel,
  Pille(n), Endzeit, Fortschritt, Liste. Screenreader liest Pille und Endzeit hintereinander
  („Abgeschlossen“ … „Beendet am 23. Dezember um 19:42“); kein zusätzliches ARIA-Label nötig. Sinnvoll ist
  ein `<time datetime>` um die Angabe nur, wenn der Text dadurch unverändert gelesen wird; sonst reiner Text.
- Typografie: 15/400 (wie `.job-progress`), `--rc-job-muted`, `font-variant-numeric: tabular-nums`,
  `overflow-wrap: anywhere` für Notfälle, sonst normaler Umbruch an Leerzeichen (320 px: ein Satz läuft in
  zwei Zeilen, nichts wird abgeschnitten, kein horizontales Scrollen).
- Fehlt sie (AC-159/160/161): das Element wird nicht gerendert. Kein Platzhalter, kein Leerraum; der Gap
  (4 px) der Summary entsteht nur zwischen vorhandenen Kindern. Erscheint sie später (Sensor aktualisiert),
  schiebt sie den Inhalt einmal nach unten; nicht animieren.
- Kleinste Größe (≤ 319, AC-85/162): Pille hat Vorrang. Reihenfolge bei Platzmangel: Pille, dann Endzeit
  (darf in zwei Zeilen umbrechen oder entfallen, z. B. per `display: none` ab ≤ 239), dann „n von m erledigt“.

## 4. Umsortierung läuft → offen → erledigt (AC-150, AC-152)
- Das DOM wird in der sichtbaren Reihenfolge gerendert (bestehendes `repeat` mit Schlüssel `segment_id ?? name`,
  Knoten bleiben erhalten und werden verschoben; Fokus bleibt). Keine CSS-`order`, keine rein visuelle Umordnung.
- Bewegung nur bei `prefers-reduced-motion: no-preference`: FLIP je Zeile über `transform: translateY`
  (Animation 200 ms `ease-out`, Obergrenze 300 ms); bei `reduce` oder fehlender Unterstützung springen die
  Zeilen sofort. Kein Fade, kein Skalieren, kein Federn. Liste behält ihre Gesamthöhe (gleiche Zeilenzahl,
  gleiche Höhe), `overflow` der Liste bleibt, damit Zeilen beim Verschieben nicht ausserhalb sichtbar werden
  (breit: interner Scroll; beim Umsortieren nicht automatisch scrollen, außer der bestehenden Regel
  `block: "nearest"` für die laufende Zeile).
- Mehr als ein Statuswechsel im selben Render: eine gemeinsame Animation, keine Kaskade (kein Stagger).
- Live-Region: unverändert genau eine (`role="status"`, polite, atomic), Text nur beim Wechsel des aktiven
  Raums (AC-87). Keine zusätzliche Zusammenfassungs-Live-Region „x von n erledigt“: Sie würde bei jedem
  Statuswechsel sprechen, was AC-152 ausschließt („nicht jeder Statuswechsel“) und mit dem Raumwechsel
  doppelt ansagt. Die Umordnung selbst wird nicht angesagt. Der Fortschritt steht als normaler Text
  „n von m erledigt“ für die lineare Lesereihenfolge bereit.
- Die Zeilen tragen weiterhin `aria-label` „<Raum>, <Status>“; keine Positionswörter (AC-144/151).

## 5. Kompakt und kleinste Größe (AC-85)
- ≤ 319: Liste, Titel und Balken ausgeblendet (bestehend). Im Wartezustand bleibt der Hinweis „Roboter
  startet …“ **statt** des aktiven Raums, plus „0 von n erledigt“ (Padding 12); die Hinweiszeile darf
  umbrechen. Bei Ergebnis: Pille, ggf. Endzeit, „n von m erledigt“ (siehe 3).
- ≤ 239: 15/400, umbrechen, Symbole bleiben 16 px, nichts abschneiden. Pillen umbrechen unter die Überschrift
  (bestehend).

## 6. Hochkontrast und Kontrastmodi
- `forced-colors`: neue Elemente nutzen nur Systemfarben; `.job-hint .icon` und das neue Flaggen-Symbol
  `CanvasText`; der leere Balken behält seine Umrandung bzw. bleibt Dekoration (`aria-hidden`).
  Hinweis- und Endzeit-Text erben `CanvasText` (kein `--rc-job-muted` in diesem Modus).
- `prefers-contrast: more`: `--rc-job-muted` für Hinweis und Endzeit auf `--primary-text-color` setzen.

## 7. Offen für die Sichtprüfung
Kontraste (Pille „Lauf beendet“, Endzeit, Wartehinweis; hell/dunkel), Umbruch der Endzeit bei 320/239 px,
kein Layoutsprung beim Wechsel Wartezustand → erste Meldung, FLIP nur bei `no-preference`, Fokus bleibt
beim Umsortieren, `forced-colors`-Ansicht.
