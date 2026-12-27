# Roborock-Karte v0.4.0, Inkrement 16a: die eine Start-Taste (Gestaltungsvorgabe)

Grundlage: Leitfaden, ADR 0002, ADR 0006 X-1 (Zustandsmatrix `buildStartButton`), Spec AC-182 bis AC-192, AC-124/AC-127,
Mock-up `v0.4.0-bedienung.html` (freigegeben), Vorgaben 14u und v0.3.1. Keine neue Farbe, keine Hex-Werte außer den
vorhandenen Fallbacks. Wartezustand selbst ist 16b; hier nur Hook und Platz (Abschnitt 5).

## 1. Aufbau in `.controls` (Reihenfolge im DOM = Lesereihenfolge)
1. **Start-Taste** `button.primary` (genau eine in der Karte, AC-183), volle Breite, eigene Zeile.
2. **Hinweiszeile** `p.start-hint#start-hint` direkt darunter (nur wenn `hint` gesetzt), per `aria-describedby` an der Taste.
3. Bestehende Live-Regionen (`role="alert"` Fehler/„Keine Rückmeldung“/Modusfehler/„Neu laden“, `role="status"` Hinweis) folgen
   **unmittelbar unter der Taste** (AC-192), nicht mehr über den Tasten. Leere Regionen bleiben im DOM (kein Spalt, `.live:empty`).
   Ist eine Meldung sichtbar, steht ihre ID mit in `aria-describedby` (Reihenfolge: Hinweis, Meldung).
4. **`.buttons`** (3 Spalten) nur noch mit Pause, Stopp, Zum Dock. Weil die Start-Taste nicht mehr im Grid liegt, springt keine
   dieser Tasten, wenn sich die Beschriftung ändert oder umbricht; nur die Start-Zeile wird höher (AC-184). `.controls` bleibt
   `display:grid; gap:12px`.
Ohne START-Unterstützung bleibt der Bestandsfall (`model.notice` statt Tasten).

## 2. Texte (i18n-Schlüssel neu/umbenannt, de / en)
- `start_all`: „Alle Räume reinigen“ / „Clean all rooms“
- `start_selected`: „Ausgewählte Räume reinigen ({n})“ / „Clean selected rooms ({n})“ (auch n = 1; kein Singular)
- `action_resume`: „Fortsetzen“ / „Resume“ (vorhanden)
- Hinweise: „Auswahl gilt ab dem nächsten Start“ / „Selection applies to the next start“ (AC-187); Sperrgründe aus AC-124
  („Läuft bereits“, „Roboter meldet einen Fehler“, „Roboter nicht erreichbar“) unverändert wiederverwenden.
- Sichtbarer Text = zugänglicher Name: kein `aria-label`, Symbol `aria-hidden`. Kein Nicht-Umbruch-Leerzeichen vor „(n)“
  (würde den Namen-Vergleich in Tests/AT verfälschen); `text-wrap: balance` genügt.

## 3. Aussehen (Tokens)
- Fläche `--rc-accent`, Text `--rc-on-accent`. Beide Variablen **auch auf `.controls`** definieren (Formeln wie `.rooms`:
  `--rc-accent: color-mix(in srgb, var(--rc-fill) 60%, var(--primary-text-color, #1c1c1e))`, `--rc-on-accent:
  var(--card-background-color, #fff)`); sie erben sonst nicht in `.controls`. Kontrast Text/Fläche ≥ 4,5:1 (wie bewährtes
  `room-start`), hell und dunkel messen.
- Maße: `min-block-size: 56px` (≥ 44), Radius 14 px (wie `button`), Padding 10/16, Symbol 24 px, Gap 8, Schrift 17/600,
  `line-height: 22px`, Zahlen `font-variant-numeric: tabular-nums`. Anordnung Zeile (`flex-direction: row`), mittig.
- Hover (nur `@media (hover:hover)`) und gedrückt: Fläche Richtung Primärtext mischen (90 % / 85 %), nie Richtung Text;
  gedrückt zusätzlich `scale(.97)`, 150 ms `cubic-bezier(.32,.72,0,1)` (Bestand).
- Der Bestandsstil `data-emphasis` für Start entfällt; die Taste ist immer die primäre Fläche.
- Umbruch: `button.primary .label { white-space: normal; overflow-wrap: anywhere; text-align: center; overflow: visible;
  text-overflow: clip }` (überschreibt das `nowrap`/Ellipsis von `button .label`). Bei 239/320 px bis zu 3 Zeilen, nie
  abgeschnitten, kein Horizontalscroll; `min-width: 0`.
- Hinweiszeile: 13 px/1.35, Farbe `color-mix(in srgb, var(--secondary-text-color,#5c5c60) 60%, var(--primary-text-color,#1c1c1e))`
  (≥ 4,5:1 auf Kartenfläche), `margin: -4px 16px 0` (rückt an die Taste, eingerückt unter den Radius), `overflow-wrap: anywhere`,
  kein Symbol, kein Rot. „Neu laden“ in der Fehlermeldung (AC-117): Taste ≥ 44 px hoch, Bestandsstil `rooms-reload`.

## 4. Zustände
| Zustand | Markup | Look |
|---|---|---|
| bedienbar | normal | Akzentfläche |
| nativ gesperrt (n = 0; `cleaning`, `unavailable`, `unknown`) | `disabled` | Bestand `button:disabled` (gestrichelter 1-px-Rand, Tint 4 %, Text 66 %); aus dem Tab-Ring; kein Hinweis nötig außer bei `unavailable` („Roboter nicht erreichbar“) |
| fachlich gesperrt (n ≥ 1 bei `cleaning`/`returning`/`error`/`unavailable`/`unknown`) | `aria-disabled="true"`, fokussierbar, Auslösen sendet nichts, `aria-describedby="start-hint"` | Tint 12 % Primärtext, Text wie Hinweisfarbe, `cursor: default`, kein Press-Effekt |
| Fortsetzen (`paused`) | normal; mit Auswahl `aria-describedby` auf „Auswahl gilt ab dem nächsten Start“ | Akzentfläche |
| Wartezeit | siehe 5 | Akzentfläche, Spinner |
| Fokus | `button:focus-visible` (Bestand, 3 px `--primary-text-color`, Abstand 2 px) | nicht abschneiden: `.controls` ohne `overflow:hidden` |
Raumliste lädt, leer oder Fehler (AC-191): Taste zeigt unverändert „Alle Räume reinigen“ und ist bedienbar.

## 5. Hook für Inkrement 16b (Wartezustand)
- Symbolplatz: das erste Kind der Taste (24 px, `.icon`); 16a rendert `playIcon`, 16b tauscht gegen `spinnerIcon` (gleiche Größe,
  Breite bleibt gleich, Beschriftung ruckelt nicht). Spinner läuft 900 ms linear (Bestand `.spinner`).
- Stil-Haken ist `button.primary[aria-busy="true"]`: volle Akzentfarbe (**keine** `opacity`, sonst fällt der Kontrast),
  `cursor: progress`, zusätzlich `aria-disabled="true"`, Beschriftung eingefroren. Die verdeckte Ansage „Wird gesendet“ liegt im
  `role="status"` (Bestand). Nichts davon in 16a verdrahten.

## 6. Bereich „Räume“
- Keine Taste, kein `.room-start-hint`; CSS für `button.room-start*`, `.room-start-hint` und deren Einträge in
  `prefers-reduced-motion` und `forced-colors` entfernen.
- Der Raumbereich endet mit den Chips (bzw. Leer-/Fehlerblock `.rooms-empty`, unverändert) und dem Bereich „Einstellungen“;
  Leerzustand bekommt keinen neuen Text und keine Taste (Aufgabe: Auswahl). Chips bleiben ≥ 44 px.

## 7. Bewegung, Kontrast, High-Contrast
- Beschriftungswechsel sofort, keine Überblendung (AC-184); `.controls`-Einblenden bleibt 150 ms. `prefers-reduced-motion`:
  `button.primary` `transition: none`, `:active` ohne `transform`, Spinner ohne Drehung (Bestand).
- `forced-colors: active`: `button.primary { border: 2px solid ButtonText }`; gesperrt (`aria-disabled`, nicht busy):
  `color: GrayText; border-color: GrayText`; Fokus `outline: 3px solid Highlight`. Fläche und Text kommen vom System.
- `prefers-contrast: more`: Rand 1 px `currentColor` zusätzlich zur Fläche.

## 8. Offen für die Sichtprüfung
Kontrast Text/Fläche und Hinweisfarbe hell/dunkel (mit Theme-Primärfarben hell/gelb/dunkelblau), Umbruch „Ausgewählte Räume
reinigen (3)“ bei 239/320/480 px ohne Sprung von Pause/Stopp/Zum Dock, Fokusring sichtbar, gesperrte Taste per Tastatur
erreichbar und still, forced-colors, Reduced Motion.

---

# Inkrement 16b: Wartezustand, Meldungen an der Taste (Gestaltungsvorgabe)

Grundlage: Spec AC-189, AC-191 bis AC-193, AC-115, ADR 0006 X-1, Abschnitte 1, 3, 5, 7 oben. Keine neue Farbe; Tests:
`start-button-waiting.test.ts`, `start-button-messages.test.ts`. Nichts aus 16a ändern, nur ergänzen.

## 9. Wartezustand der Taste (AC-189)
- Markup: `button.primary[aria-busy="true"][aria-disabled="true"]` (nie natives `disabled`, bleibt im Tab-Ring), `span.spinner` als **erstes
  Kind** im 24-px-Symbolplatz (ersetzt `playIcon`, gleiche Box, Label verschiebt sich nicht). Beschriftung eingefroren (Stand beim Druck).
- Spinner: 24 px, 2.5 px Ring in `currentColor` (Text `--rc-on-accent`), Segment 25 % deckend, Rest 30 % Alpha; Drehung 900 ms
  `linear infinite` (Bestand `.spinner`). `prefers-reduced-motion: reduce`: keine Drehung; stattdessen statischer Ring mit sanftem
  Opazitätswechsel (1,6 s, Segment 100 % ↔ 55 %) oder, wenn ruhiger gewünscht, drei statische Punkte „…“; Entscheidung: statischer Ring
  mit Segment, **ohne** Animation (ADR-konform, die Beschriftung + `aria-busy` tragen die Information).
- Stil: volle Akzentfläche und `--rc-on-accent`, **kein** `opacity`, kein Tint; `cursor: progress`; kein Hover-/Press-Effekt
  (`transform: none`); Fokusring bleibt (Abschnitt 4). Ansage „Wird gesendet“ bleibt im `role="status"`.

## 10. Gesperrte Chips und Wiederholungen im Wartezustand
- `aria-disabled="true"` an jedem `.room-chip` und jedem `[role="radio"]` der Wiederholungen; Elemente **bleiben fokussierbar**
  (kein `disabled`, kein `tabindex=-1`), Tippen/Enter/Pfeiltaste ändert nichts.
- Look: Inhalt auf 60 % Alpha der Textfarbe mischen (`color-mix`, **nicht** `opacity` auf dem Element), Fläche unverändert, gewählter
  Zustand bleibt erkennbar (Häkchen/Füllung bleiben, nur abgeblendet). Text-Kontrast ≥ 4,5:1 ist für inaktive Bedienelemente nicht
  gefordert, Zustand muss aber ohne Farbe erkennbar bleiben (Häkchen). `cursor: progress`, kein Hover. Fokusring wie sonst.
- Sperre fällt sofort mit Ende des Wartezustands; kein Übergang (Abschnitt 7). Stärken-Auswahlen bleiben bedienbar (Spec Z. 271).

## 11. Meldungszeile unter der Taste (AC-192)
- Reihenfolge im DOM und in `aria-describedby`: (1) `p.start-hint#start-hint`, (2) Meldung (`.live`: `role="alert"` Fehler,
  `role="status"` Status/Hinweis). Alle Hinweise aus AC-114/115/117/124/127/132/187 stehen hier, nie im Raumbereich.
- Fehler: Fläche `color-mix(in srgb, var(--error-color,#d1242f) 12%, var(--card-background-color,#fff))`, Text Primärtext (≥ 4,5:1),
  links Warnsymbol 20 px (`aria-hidden`) in `--error-color`, Radius 12 px, Padding 10/12, 14 px/1.4. Status: gleiche Form,
  Tint Primärtext 6 %, Infosymbol; Symbol und Text tragen die Bedeutung, nicht Farbe allein.
- „Neu laden“: `button.rooms-reload`, `min-block-size: 44px`, volle Zeilenbreite unter dem Text bei ≤ 320 px, sonst rechtsbündig in der
  Zeile; sichtbarer Text = Name.
- Kein Layoutsprung: Regionen bleiben im DOM, `.live:empty { display:none }` (Grid-Gap 12 px entsteht nur mit Inhalt). Die Taste
  selbst bewegt sich nie, nur der Inhalt darunter wächst. Umbruch: `overflow-wrap: anywhere`, `min-width: 0`, Flex-Zeile
  wird bei 239/320 px (Container-Query) zur Spalte: Symbol + Text, darunter die Taste.

## 12. Hinweis „Wiederholungen gelten nur für ausgewählte Räume“ (AC-193)
- `p.repeat-note` unmittelbar unter der Segment-Auswahl, nur im Bereich „Einstellungen“ und nur ohne Auswahl; per `aria-describedby` an
  die radiogroup. 13 px/1.35, Farbe wie Hinweiszeile (60 % Sekundär/Primär ≥ 4,5:1), links bündig mit der Gruppe, `margin-block-start: 4px`,
  kein Symbol, kein Rot, `overflow-wrap: anywhere`. Auswahl selbst bleibt voll bedienbar (kein Abdimmen).

## 13. Verlegter AC-115-Hinweis (`.rooms-mode-notice`)
- Steht in `.controls` unter der Hinweiszeile/Meldung als `role="status"`, an der Taste per `aria-describedby`. Aussehen wie der
  Status in Abschnitt 11 (Infosymbol, Tint 6 %), nicht als Fehler, kein Rot; Text unverändert. Im Raumbereich entfallen Markup und CSS.

## 14. forced-colors / prefers-contrast für die neuen Elemente
- `forced-colors: active`: Spinner `border-color: ButtonText` (Ring) bzw. `CanvasText`, Segment `Highlight`; busy-Taste behält 2-px-
  `ButtonText`-Rand (nicht GrayText); gesperrte Chips/Radios `color: GrayText; border-color: GrayText`, gewählt zusätzlich Häkchen;
  Meldungen: `border: 1px solid CanvasText`, Fehler `border-width: 2px`, Symbole `forced-color-adjust: auto`; Fokus `3px solid Highlight`.
- `prefers-contrast: more`: Meldungen und `repeat-note` Text auf 100 % Primärtext, Meldungsrand 1 px `currentColor`; Spinner-Ring 3 px.

## 15. Offen für die Sichtprüfung
Spinner-Größe/Position ohne Label-Sprung, Kontrast busy-Taste hell/dunkel, Chips gesperrt sichtbar gewählt, Meldungen bei 239/320 px
ohne Layoutsprung der Taste, „Neu laden“ ≥ 44 px, Reduced Motion, forced-colors.
