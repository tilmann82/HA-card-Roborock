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

---

# 14d Auftragsliste (ohne Nummern, ohne „Nächster“)

Modus Vorgabe, kein Code. Grundlagen: Spec AC-68, AC-84 bis AC-86, AC-144, Vorgabe v0.3 Abschnitte 28 bis 29, Tests `run-list-view-unordered.test.ts`. Nur bestehende Tokens (`--rc-accent`, `--rc-fill`, `--rc-track`, `--rc-job-muted`, HA-Variablen), keine neuen Icons, keine Apple-Assets. Der Bereich erzählt „was ist wo“, nie „was kommt wann“: Zeilen = Raumliste, Status wechselt in der Zeile, nichts springt.

## 9. Aufbau und Zeile
- **Markup:** `<ul class="job-list" role="list">` (role bleibt: `list-style: none` entzieht Safari/VoiceOver die Listensemantik). `?data-plan` am `<ul>` entfällt, wenn nur der Zähler es nutzte (per Suche prüfen). Leere Liste (z. B. Rückfall ohne Zeilen): `<ul>` nicht rendern, nie ein leeres Rechteck.
- **Zeile (`li.job-row`, DOM = Leserichtung):** [Statussymbol 20 px, links] [Raumname, `flex: 1`] [Statuswort, rechts]. Das Symbol ersetzt die Nummernspalte: feste Box 20 × 20 (`flex: none`), damit alle Namen links bündig starten; Name beginnt bei 16 + 20 + 12 = 48 px. Neues Teil-Markup: `<span class="job-row-icon" aria-hidden="true">` vor `.job-row-name`; `.job-row-status` (Symbol plus Wort) wird zu `.job-row-word` allein. `aria-label` am `li` bleibt `„<Raum>, <Status>“` (kein „x von n“); Kinder tragen kein eigenes Label.
- **Maße:** `min-block-size: 48px`, Padding 8 × 16, Gap 12, Haarlinie `--divider-color` zwischen Zeilen unverändert (volle Breite, bewusst kein Einzug: weniger Code, kein Kontrastrisiko). Name 16/500 `--primary-text-color`, `overflow-wrap: anywhere`, kein Abschneiden. Wort 13/600, `--rc-job-muted`, `white-space: nowrap`, `tabular-nums`. Zeilen sind keine Schaltflächen: kein Hover, kein Zeiger, kein Fokus.
- **Reihenfolge:** Zeilenreihenfolge = Raumliste, stabil (`repeat` mit Schlüssel bleibt). Keine Umsortierung nach Status.

## 10. Status (Symbol + Wort, nie nur Farbe)
| Status | Symbol (`circleIcon` usw.) | Wort | Zeile |
|---|---|---|---|
| offen | hohler Kreis, `--secondary-text-color` | offen | neutral |
| läuft | Kreis mit Punkt, `--rc-accent` | läuft (`--primary-text-color`) | Tönung `--rc-accent` 12 %, Name 600 |
| erledigt | Kreis mit Haken, `--rc-fill` | erledigt | neutral, Name unverändert (keine Verblassung, kein Durchstreichen) |
- Laufende Zeile hebt sich über **vier** Merkmale ab: Symbolform, Tönung, Namensgewicht 600, Wort in Primärfarbe. `prefers-contrast: more`: zusätzlich 2 px Rand links `--primary-text-color`; `forced-colors`: 3 px `Highlight`, Symbole `CanvasText` (bestehende Regeln auf `.job-row[data-status="running"]` bleiben, nur Selektoren `.job-row-status .icon` auf `.job-row-icon .icon` bzw. `.job-row .icon` anpassen).
- Kontrast messen (Hell/Dunkel): Wort `--rc-job-muted` auf `--rc-track` und auf der 12-%-Akzenttönung ≥ 4,5:1; Symbole ≥ 3:1.

## 11. Kopf und Zusammenfassung (Reihenfolge unverändert)
1. `.job-head`: Überschrift 17/600 links, `.job-pills` rechts (Abgeschlossen mit Haken, Abgebrochen mit Kreuz, „nicht aktuell“ mit Uhr; 13/600, Padding 4 × 8, Radius 12). Umbruch unter die Überschrift bei Platzmangel (bestehend `flex-wrap`).
2. `.job-summary`: aktiver Raum („Kreis mit Punkt“ + Name 17/600; entfällt nach Ende) → „n von m erledigt“ 15/400 `--rc-job-muted`, `tabular-nums` → Balken 4 px (`aria-hidden`, nur mit Plan, `--progress` aus done/total) → Hinweise je eine Zeile (Icon 16 + 15/400): „unterwegs: <Raum>“ (Pfeil), „Auftrag nicht bekannt“ (Info), „Erledigte Räume: nicht ermittelt“ (Info). Kein „x von n“ und kein Balken im Rückfall. Hinweise sind keine Fehlerflächen, kein `role="alert"`.
3. Ohne aktiven Raum und ohne Hinweise darf `.job-summary` nicht leer stehen bleiben (Gap): nur rendern, wenn Inhalt vorhanden.

## 12. Größen (@container, keine neuen Breakpoints)
- **Breit (≥ 800):** Liste neben der Karte, scrollt intern (bestehend, `.job-list` mit `overflow-y: auto`); aktive Zeile per `block: "nearest"` sichtbar. **Mittel/schmal (320 bis 799):** volle Breite, kein Innenscroll, Namen umbrechen, Wort bleibt rechts und sichtbar.
- **Sehr klein (≤ 319, AC-85):** `.job-list`, Titel und Balken ausgeblendet; bleiben: aktiver Raum und „n von m erledigt“ (Padding 12), sonst nichts. **Kein „Nächster“.** Ist kein Raum aktiv (Ende/Rückfall), steht nur „n von m erledigt“ bzw. der Hinweis. ≤ 239: 15/400, umbrechen, nichts abschneiden (bestehend). Der Kommentar „active room, progress and next room“ in `styles.ts` ist auf „active room and progress“ zu ändern.

## 13. Zustände, Bewegung, Barrierefreiheit
- **Laden:** `aria-busy`, Überschrift plus Platzhalter (drei Zeilen à 48 px, eine Summary-Zeile), statisch ohne Animation (unverändert). **Leer (kein Lauf):** Bereich nicht gerendert (AC-81). **Abgeschlossen/Abgebrochen/nicht aktuell:** nur Pille, Zeilen unverändert. Fehler gehören ins `.error-banner`, nicht in den Bereich.
- Bewegung: Statuswechsel Symbol-Farbe und Hintergrund 200 ms `ease-out`; `prefers-reduced-motion: reduce` sofort (bestehend). Keine neue Animation.
- Live-Region unverändert: genau ein `role="status"`, Text „Jetzt: <Raum>“ nur bei Wechsel des aktiven Raums. Region heißt „Reinigungsauftrag“. Keine Wörter zu Reihenfolge/Position/Nächster sichtbar, in Namen oder Regionen (AC-144).

## 14. Zu entfernen (per Suche prüfen, nur ungenutzte Symbole)
- **Stile `ui/styles.ts`:** `.job-next` (aus der Sammelregel `.job-progress, .job-next, .job-hint`), `.job-next-name`; `counter-reset: job-position` (`.job-list`), `counter-increment: job-position` (`.job-row`), die ganze Regel `.job-list[data-plan] .job-row::before` (Nummer, 22 px Spalte); `.job-row-status` samt `.job-row-status .icon` (ersetzt durch `.job-row-icon`/`.job-row-word`); Selektor `.job-row-status .icon` in der Reduced-Motion-Regel. Der Kommentar in 12 wird angepasst.
- **i18n:** `job_next`, `job_out_of_order`, `job_order_unknown` sind in `i18n.ts` bereits entfallen (Suche bestätigte keine Treffer); `job_item_label` bleibt ohne Position. Nichts weiter zu löschen.
- **Offen für die Sichtprüfung:** gemessene Kontraste (Wort und Symbole, Hell/Dunkel, Tönung), Umbruch langer Namen bei 320 px, Bündigkeit der Namen, Aussehen bei ≤ 319 und ≤ 239, `prefers-contrast`/`forced-colors` an der laufenden Zeile.
