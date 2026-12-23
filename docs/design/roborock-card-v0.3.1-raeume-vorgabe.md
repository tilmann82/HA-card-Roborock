# Gestaltungsvorgabe: Roborock-Karte v0.3.1, Inkrement 14c (Räume ohne Reihenfolge)

Modus Vorgabe, kein Code. Grundlagen: Spec AC-36, AC-38, AC-124 bis AC-128, AC-144, Abschnitt „v0.3.1 Änderung“ (OE-1: gewählter Chip zeigt ein Häkchen statt der Nummer), `roborock-card-v0.3-raeume-vorgabe.md` (Abschnitte 2, 7 bis 9, 19 bis 24), Tests `rooms-set-selection.test.ts`. Die Auswahl ist eine Menge: nichts in der Oberfläche behauptet oder bietet eine Reihenfolge an. Nur bestehende Tokens (`--rc-accent`, `--rc-on-accent`, `--rc-track`, HA-Variablen), keine Hex-Werte außer den vorhandenen Fallbacks. Das vorhandene `checkIcon` (eigene Zeichnung, `.icon`) wird wiederverwendet, kein neues Symbol, keine Apple-Assets.

## 1. Aufbau des Raumblocks (DOM = Tab-Reihenfolge)
`.sechead` (Titel, rechts „n gewählt“ ab n ≥ 1) → `.rooms-chips` → `.rooms-settings` (Disclosure, 10c) → `.room-start` → `.room-error` / `.room-start-hint` / `.rooms-mode-notice`.
- **Entfällt:** Gruppe „Reihenfolge“ samt Caption, Liste, Chevron-Tasten, Griffe, Drop-Marker, Statusregion für „ist jetzt Position …“.
- **Nachrückend:** `.rooms-settings` steht direkt unter den Chips, Abstand oben 16 (vorher: 16 unter der Reihenfolge-Gruppe, die 16 darüber entfallen mit). Keine Leerfläche, kein Platzhalter für die frühere Liste; Auswahl ändern verschiebt darunter nichts mehr (kein Layoutsprung beim An-/Abwählen, vorher sprang alles unterhalb).
- Chip-Reihenfolge fest = Raumliste (Segmentreihenfolge der Karte), unabhängig von der Wahl; gewählte Chips springen nie nach vorn.

## 2. Chip: ungewählt und gewählt
- Außenmaße unverändert: `min-block-size: 44px`, Radius 22, `border: 2px solid transparent` (immer), Padding-inline 16, Gap 8. Höhe ändert sich beim Wählen nicht.
- **Ungewählt:** Tönung 6 % (`--rc-track`), Text `--primary-text-color` 16/500, kein Häkchen (Element fehlt, nicht nur versteckt).
- **Gewählt:** Tönung `color-mix(in srgb, var(--rc-accent) 16%, transparent)`, Rand `--rc-accent`, Text `--rc-accent` 16/600; davor (vor dem Namen) `<span class="room-chip-check" aria-hidden="true">` mit `checkIcon()`, Symbol 18 × 18 px (Box 18, `flex: none`), Farbe `currentColor` (= `--rc-accent`), Strichstärke wie `checkIcon`. Genau ein Häkchen je gewähltem Chip, nie eine Nummer, kein „×n“.
- Breite: der Chip wird beim Wählen um 18 + 8 = 26 px breiter (wie vorher mit Badge); die Höhe bleibt 44. Bewusst akzeptiert: bei Umbruch kann ein Chip die Zeile wechseln. Gegenmaßnahme nicht per Platzhalter (leere Lücke im ungewählten Chip wirkte unklar).
- Zustand nie nur über Farbe: Häkchen + Rand + Gewicht 600 + `aria-pressed`.
- Kontrast (Hell und Dunkel messen, nicht annehmen): Akzenttext/Häkchen auf 16-%-Tönung ≥ 4,5:1 (Text) bzw. ≥ 3:1 (Häkchen als Grafik), Rand ≥ 3:1 gegen Kartenhintergrund; sonst Text/Rand/Häkchen auf `--primary-text-color` zurückfallen lassen.
- `prefers-contrast: more`: gewählt Tönung 24 %, Rand 2 px `--primary-text-color`; ungewählt 1 px Rand (bestehend). `forced-colors: active`: gewählt Rand 3 px `Highlight`, Häkchen `Highlight` bzw. `currentColor` (kein Badge-Farbpaar mehr nötig).

## 3. Zustände und Bewegung
- Hover (nur `@media (hover: hover)`): ungewählt 6 → 10 %, gewählt 16 → 22 %. Active: `scale(.97)`, 150 ms. Fokus: `:focus-visible` 3 px Ring `--rc-accent`, Versatz 2, auch am gewählten Chip sichtbar (Ring außerhalb des 2-px-Rands). Touch-Ziel 44 px Höhe, Chips Breite ≥ 44 px (Name plus 32 Padding erfüllt es).
- Häkchen erscheint mit Opacity 0 → 1 und `scale(.6 → 1)`, **150 ms** `ease-out` (Keyframes ersetzen `badge-in`); Abwählen ohne Animation. Hintergrund/Farbe 200 ms wie bestehend.
- `prefers-reduced-motion: reduce`: Häkchen sofort sichtbar (`animation: none`), kein `scale` beim Drücken, `transition: none`.
- Stale (`.view[data-stale]`): Chips wie bisher gedämpft; Häkchen folgt der Textfarbe.

## 4. Leer- und Randzustände
- Keine Räume / Fehler / Laden: unverändert (`.rooms-empty`, drei Platzhalter-Chips); kein Häkchen, `.rooms-settings` nicht gerendert.
- Räume ohne Auswahl: kein Zähler, keine Häkchen, `.room-start` `aria-disabled="true"` (neutral, 10) wie bisher; Klick ohne Wirkung, Fokus bleibt. Kein erklärender Zusatztext zur Reihenfolge (AC-144, Hinweis nur im README).
- Sperrgründe (AC-124 bis AC-126): Chips behalten Aussehen; Hinweis weiter außerhalb des Panels, ohne Reihenfolge-Wörter.

## 5. Barrierefreiheit
- Chip bleibt `<button type="button" aria-pressed>`; zugänglicher Name = Raumname (kein `aria-label` oder ein identischer; WCAG 2.5.3). Häkchen `aria-hidden="true"`, `focusable="false"`; die Auswahl liest der Screenreader über „gedrückt/nicht gedrückt“ plus „n gewählt“ im Kopf (ohne Live-Region).
- Keine Statusregion mehr im Auswahlbereich (nur die vorhandene des Starts bzw. der Fehler-Alert bleiben). Keine Texte mit Position/Reihenfolge, auch nicht für Screenreader (AC-144).

## 6. Container-Breiten (@container, keine neuen Breakpoints)
- Kompakt (< 320): `.rooms` ausgeblendet. Schmal (320 bis 479): Chips umbrechen, ein sehr langer Name wird auf zwei Zeilen begrenzt (`line-clamp: 2`), Chip wächst in der Höhe; Häkchen oben links ausgerichtet bzw. zentriert zur ersten Zeile (`align-self: center` genügt, da `min-block-size` 44). Mittel/Breit unverändert; kleinste Chipbreite bei 320 px: ein Chip passt immer in die Zeile (`max-inline-size: 100%`).

## 7. Zu entfernen (nur bei sonst ungenutzten Symbolen; per Suche prüfen)
- **Stile** in `ui/styles.ts`: `.room-chip-badge` (Basis, Reduced-Motion, forced-colors, Keyframes `badge-in`), `.room-order-title`, `.room-order`, `.room-order li` (alle Varianten, `::before`-Zähler), `.room-order-name`, `.room-order button` (inkl. `aria-disabled`), `.room-order-wrap`, `.room-order [data-drag-handle]` (alle Zustände), `li[data-dragging]`, `li[data-settling]`, `[data-drop-marker]` (+ `::before`), die `.room-order*`-Einträge in `prefers-contrast` und `forced-colors`. Neu: `.room-chip-check` samt Keyframes `check-in` (Reduced Motion: aus).
- **Icons** in `ui/icons.ts`: `dragHandleIcon`, `chevronUpIcon` entfernen (nur in `rooms-view.ts` benutzt); `chevronDownIcon` zuvor auf weitere Nutzung prüfen (Disclosure-Chevron), nur dann behalten. `checkIcon` bleibt (Lauf-Liste, neu Chip).
- **i18n** (`i18n.ts`, de und en): `rooms_chip_position`, `rooms_order_title`, `rooms_move_earlier`, `rooms_move_later`, `rooms_moved`. Behalten: `rooms_selected_count`, `rooms_repeats_title`, `rooms_start*`, `rooms_reload*`.
- Die zugehörige Logik (`applyMove`, Drag-Controller, Statusregion) ist Sache des `implementer`, nicht dieser Vorgabe.

## 8. Offen für die Sichtprüfung
Gemessene Kontraste (Chip gewählt Hell/Dunkel, Häkchen, Rand, `prefers-contrast`, `forced-colors`); Umbruchverhalten beim Wachsen um 26 px bei 320 px; Fokusring am gewählten Chip; Abstand `.rooms-settings` unter den Chips ohne Auswahl und mit Auswahl identisch.
