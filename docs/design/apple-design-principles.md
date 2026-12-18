# Design-Leitfaden: an Apples Human Interface Guidelines orientiert

Verbindlich für alle Oberflächen der Factory (HA-Karten). Der `ui-designer` und der
`reviewer` prüfen dagegen. Grundlage sind die öffentlichen Apple Human Interface Guidelines
(developer.apple.com/design/human-interface-guidelines). Im Zweifel dort nachlesen.

## Leitgedanken

1. **Klarheit (Clarity):** Text ist lesbar, Icons sind eindeutig, Funktion ist auf einen Blick erkennbar.
2. **Zurückhaltung (Deference):** Die UI tritt hinter den Inhalt. Wenig Rahmen, wenig Farbe, kein Ornament.
3. **Tiefe (Depth):** Ebenen, Transparenz und Bewegung erklären Zusammenhänge, sie dekorieren nicht.
4. **Konsistenz:** Gleiche Dinge sehen gleich aus und verhalten sich gleich. Vertraute Muster vor Neuerfindung.
5. **Direkte Manipulation & Feedback:** Jede Eingabe bekommt sofort sichtbare Rückmeldung.

## Typografie

- Systemschrift: `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`.
  **Keine** SF-Schriftdateien einbinden (Lizenz); der Fontstack greift auf Apple-Geräten automatisch.
- Stufen (Web): Large Title 34/41 bold · Title 1 28/34 · Title 2 22/28 · Headline 17/22 semibold ·
  Body 17/22 · Callout 16/21 · Subhead 15/20 · Footnote 13/18 · Caption 12/16.
- Große negative Laufweite bei großen Titeln (`tracking-tight`), Zahlen mit `tabular-nums`.
- Maximal zwei Gewichte pro Ansicht. Hierarchie über Größe und Gewicht, nicht über Farbe.
- Dynamic Type respektieren: Größen in `rem`, nie in festen `px` für Fließtext.

## Farbe

- **Semantische Farben** statt fester Werte: `bg`, `surface`, `label`, `label-secondary`, `separator`, `accent`.
- Eine einzige Akzentfarbe, sparsam für Interaktives. Status (Erfolg/Warnung/Fehler) nie nur über Farbe.
- Hell/Dunkel gleichwertig gestalten. Dunkel ist kein invertiertes Hell: Flächen heben sich über
  Helligkeitsstufen ab (`bg` < `surface` < `surface-elevated`).
- Kontrast: Text ≥ 4,5:1, große Schrift und UI-Elemente ≥ 3:1. Der Akzent für Text und gefüllte Flächen
  ist deshalb dunkler gewählt als Apples Systemblau.

## Layout & Abstände

- Raster 4 pt; Standardränder 16 px (mobil) bis 20–24 px (breit). Lesebreite begrenzen (~680 px).
- Safe Areas beachten (`env(safe-area-inset-*)`), `100dvh` statt `100vh`.
- **Gruppierte Listen** (Inset Grouped): Karten mit 12–20 px Radius, Zeilen ≥ 44 px, feine Trennlinien
  eingerückt, keine Schatten außer sehr dezent.
- Ausrichtung großzügig, Weißraum ist Gestaltungsmittel.

## Bedienelemente

- **Touch-Ziele ≥ 44×44 px**, auch wenn das Element optisch kleiner ist (unsichtbare Trefferfläche).
- Ein primäres Steuerelement pro Ansicht (gefüllt), Sekundäres als Text oder Tint.
- Schalter: `role="switch"` mit sichtbarem Namen; Segmented Controls für 2–4 gleichrangige Optionen.
- Destruktive Aktionen rot und mit Bestätigung. Rückgängig machen ist besser als Rückfragen.
- Beschriftungen sind Verben („Speichern", nicht „OK").

## Materialien & Tiefe

- Leiste und Overlays als **Material**: halbtransparente Fläche + `backdrop-filter: blur(20px) saturate(180%)`;
  Fallback auf deckende Fläche, wenn `backdrop-filter` fehlt oder `prefers-reduced-transparency` gesetzt ist.
- Ebenen über Fläche und Schatten sehr zurückhaltend abgrenzen, nie mehr als drei Ebenen.

## Bewegung

- Kurz und zweckgebunden: 200–350 ms, Kurve `cubic-bezier(0.32, 0.72, 0, 1)` (federnd, ohne Überschwingen).
- Bewegung erklärt Beziehungen (woher kommt etwas, wohin geht es). Kein Selbstzweck.
- `prefers-reduced-motion`: auf Überblenden reduzieren.

## Icons & Bildsprache

- Linienstärke und Größe einheitlich (Icon-Satz mit durchgängigem Stil, z. B. Lucide oder Phosphor).
- **Keine** Apple-Logos, SF Symbols-Dateien oder Marken in der Oberfläche. Wir orientieren uns an
  Prinzipien, wir kopieren keine Assets.

## Barrierefreiheit (Pflicht)

Semantisches HTML, Tastaturbedienung mit sichtbarem Fokusring, Labels für alle Controls, Kontrast wie oben,
`prefers-reduced-motion`, `prefers-contrast`, Zoom auf 200 % ohne Verlust, Screenreader-Reihenfolge = Leserichtung.

## Home-Assistant-Karten

Karten müssen zum aktiven HA-Theme passen. Deshalb: **keine festen Farben und Schriften**, sondern die
HA-Variablen (`--primary-text-color`, `--secondary-text-color`, `--card-background-color`, `--divider-color`,
`--ha-card-border-radius`). Die Apple-Prinzipien wirken hier über Hierarchie, Weißraum, Typografie-Stufen,
Touch-Ziele und Zustände, nicht über eigene Farbwelten.

## Checkliste für den Review

- [ ] Hierarchie auf einen Blick erkennbar (ein Hauptelement)?
- [ ] Nur semantische Farben/Tokens, keine Hex-Werte in Komponenten?
- [ ] Hell und Dunkel geprüft? Kontrast gemessen?
- [ ] Alle Touch-Ziele ≥ 44 px, Fokus sichtbar, Tastatur komplett?
- [ ] Laden-, Leer- und Fehlerzustand gestaltet?
- [ ] Animationen kurz, zweckgebunden, reduzierbar?
- [ ] Mobil (320 px) und breit geprüft, Safe Areas beachtet?
