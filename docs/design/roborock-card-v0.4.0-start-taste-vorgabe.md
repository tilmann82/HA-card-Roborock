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
