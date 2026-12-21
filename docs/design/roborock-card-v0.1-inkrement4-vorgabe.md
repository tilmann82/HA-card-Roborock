# Gestaltungsvorgabe: Roborock-Karte v0.1, Inkrement 4 (Steuerung)

Grundlage: `roborock-card-ui.md`, `roborock-card-v0.1-inkrement3-vorgabe.md`, Mock-up `mockups/roborock-card/steuerung-status.html`,
rote Tests `controls-view.test.ts`. Nur HA-Variablen mit Fallback, keine Hex-Werte außer als Fallback. Inhalt kommt in `.controls` (`controls-slot`).

## 0. Konflikt Mock-up gegen Tests (Entscheidung)
Die Tests verlangen vier native Buttons in fester DOM-Reihenfolge Start, Pause, Stop, Zum Dock (AC-22), alle gleichzeitig vorhanden.
Das Mock-up (eine Hauptaktion, die zwischen Start/Pause/Fortsetzen wechselt) ist damit nicht umsetzbar, ohne Tab-Reihenfolge und
Bildreihenfolge auseinanderzuziehen (WCAG 2.4.3). Entscheidung: **Geometrie bleibt fest** (Slot 1 = Start bzw. Fortsetzen, groß), die
**Betonung wandert**: `data-emphasis` auf der sinnvollen Aktion (angedockt, pausiert, Leerlauf, Fehler: Start/Fortsetzen; reinigt: Pause).
Die betonte Taste ist gefüllt, alle anderen getönt. Nicht sinnvolle Aktionen sind deaktiviert (Produktlogik, AC-16). Kein Layoutsprung beim Statuswechsel.

## 1. Aufbau
`<div class="controls" role="group" aria-label="Steuerung|Controls">` enthält in dieser Reihenfolge: optional Fehlerhinweis oder Hinweis (oben),
dann `<div class="buttons">` (Grid, Abstand 8) mit vier `<button type="button">`: Start/Fortsetzen (Klasse `primary`), Pause, Stop, Zum Dock.
Jede Taste: Icon 24 (Hauptaktion) bzw. 20 (sekundär) + `<span class="label">`. Der Name entsteht aus dem Text, kein `aria-label` nötig.
Bereichsabstand im Slot 12. Radius 14, Hauptaktion Höhe 56 (Label 17/600), Sekundärtasten Höhe 56 (Icon über Label 13/600, Abstand 4,
damit „Zum Dock" auch bei 90 px Breite passt, kein Umbruch: `white-space: nowrap`, `text-overflow: ellipsis`).

| Container | Anordnung der `.buttons` |
|---|---|
| < 320 | Start volle Breite (Icon + Label); Pause/Stop/Dock als 3 Spalten nur Icon, Label `visually-hidden` (bleibt im DOM und im Namen, AC-85) |
| 320 bis 479 | Start volle Breite; darunter 3 Spalten (1fr) Icon über Label |
| 480 bis 799 | eine Zeile `2fr 1fr 1fr 1fr`, Start Icon neben Label |
| ≥ 800 | `.controls` steht rechts (vorhandene 2-Spalten-Regel `:has(.controls:not(:empty))`), `.buttons`: Start volle Breite, darunter 3 Spalten; `align-self: center` |

## 2. Zustände je Taste
- **Standard:** sekundär = `color-mix(in srgb, var(--primary-color,#0a64c8) 12%, transparent)`, Text und Icon `--primary-text-color` (nicht Akzent: #03a9f4 auf
  Weiß hat nur 2,6:1). Betont = Füllung `--primary-color`, Text siehe 3.
- **Hover** (nur `@media (hover: hover)`): Tönung 18 %; betont: `color-mix(in srgb, var(--primary-color) 88%, var(--primary-text-color))`.
- **Aktiv/gedrückt:** `transform: scale(.97)`, Tönung 24 %; Übergang 150 ms `cubic-bezier(.32,.72,0,1)`.
- **Fokus** `:focus-visible`: `outline: 3px solid var(--primary-text-color,#1c1c1e); outline-offset: 2px` (Akzent erreicht als Fokusring keine 3:1,
  daher Textfarbe; weicht bewusst vom globalen Ring ab).
- **Deaktiviert:** natives `disabled`; Fläche `color-mix(in srgb, var(--primary-text-color) 4%, transparent)`, Icon/Label `color-mix(in srgb, var(--primary-text-color) 38%, transparent)`,
  **1 px gestrichelter Rand** `--divider-color` (Formänderung, nicht nur Farbe), `cursor: not-allowed`, kein Hover/Scale. Betonte, aber deaktivierte Taste verliert die Füllung.
- **Warten** (nach Auslösen, bis Zustandswechsel oder Zeitgrenze): die ausgelöste Taste `aria-busy="true"` **sofort** (Tests prüfen ohne Zeitvorlauf) und
  `aria-disabled="true"` (nicht `disabled`, Fokus bleibt); weitere Auslösung wird blockiert (Logik). Icon wird durch Ring-Spinner gleicher Größe ersetzt, Label bleibt, Maße unverändert.
  Spinner per CSS `animation-delay`/Einblenden erst nach 150 ms, damit schnelle Antworten nicht flackern; **keine Mindestdauer** für `aria-busy` (der Wartezustand muss
  sofort enden, sobald sich der Zustand ändert). Übrige Tasten bleiben unverändert. Ein unsichtbares `role="status"` im Slot sagt „Befehl wird gesendet …" / „Sending command …" an.
  Reduzierte Bewegung: Ring statisch (Dreiviertelkreis), Label bleibt Hinweis.
- **Fehlerrückmeldung** (AC-19): ein Block oben im Slot, `role="alert"` (genau eins), Stil wie `.notice` (Tönung 12 % `--error-color`, Radius 14, Mindesthöhe 44, Padding 12/16):
  `alertIcon` in `--error-color` + Text 15/500 in `--primary-text-color` (Kontrast ≥ 4,5:1). Bleibt sichtbar bis zur nächsten Aktion oder bis sich der Zustand ändert, **kein Timer**
  (Lesezeit nicht begrenzen) und **keine Schließen-Taste** (hielte die Tastenzahl 4 ein, weniger Tabstopps). Das Einblenden verschiebt den Inhalt darunter; das ist nach einer
  Nutzeraktion vertretbar, Einblenden mit Opazität 150 ms, keine Höhenanimation. Roboterfehler-Banner aus Inkrement 3 bleibt getrennt darüber.
- **Hinweis bei fehlenden `supported_features`** (AC-13): statt `.buttons` ein neutraler Hinweis (Info-Icon in `--secondary-text-color`, Text 15 in `--secondary-text-color`,
  Fläche 6 % Text, Radius 14, ≥ 44 hoch), **kein** `role` alert/status (statisch), keine Warnfarbe. Keine Tasten, kein Platzhalter-Rechteck.
- **Laden/Nicht verfügbar:** Laden: kein Slot-Inhalt (Skeleton aus Inkrement 3 trägt). Nicht verfügbar: alle vier Tasten deaktiviert, Hinweiszeile liefert die Status-Ansicht.

## 3. Akzentkontrast (Entscheidung)
Gerechnet (WCAG 2.x, relative Leuchtdichte), Text weiß (`--text-primary-color` meist #fff):
- Karten-Fallback #0a64c8: **5,7:1** (ok).
- HA-Standard #03a9f4 (hell wie dunkel): **2,6:1** (fällt durch; schwarzer Text hätte 8,0:1).
- Sehr heller Akzent, z. B. Amber #ffc107: **1,6:1** (schwarz 12,9:1); #90caf9 ähnlich.
Weißer Text ist als alleinige Regel nicht tragfähig, Standard-HA fällt durch. **Empfehlung (CSS, ohne Hex):**
1. Basis: `color: var(--text-primary-color, #fff)` auf `background: var(--primary-color, #0a64c8)`.
2. Progressive Absicherung: `@supports (color: contrast-color(red)) { .primary[data-emphasis] { color: contrast-color(var(--primary-color)); } }`.
   `contrast-color()` wählt Schwarz/Weiß mit dem besseren Kontrast, trifft aber in einem Mittelton-Bereich (um 4:1 beidseitig) ebenfalls keine 4,5:1; es löst die genannten Fälle.
   Wo es nicht unterstützt wird, gilt Schritt 1 (Browser-Unterstützung vor Einbau prüfen, nur als Verbesserung).
3. Verbindlicher Rückfall (Logik, **nicht Inkrement 4**, sondern Editor-Inkrement/Issue): wenn der berechnete Kontrast `--text-primary-color` zu `--primary-color` < 4,5:1 (Vorschlag der UI-Doku: < 3:1
   als Warnschwelle im Editor), setzt die Karte `data-low-contrast` und die betonte Taste wird zur getönten Variante mit `--primary-text-color` und 2 px Rand in `--primary-text-color`. Reines CSS kann den Kontrast nicht messen.
Betonte Taste: Label 17/600 zählt als normaler Text, also gilt 4,5:1. Icons ≥ 3:1.

## 4. Barrierefreiheit
- Native `<button type="button">`: Enter und Leertaste ohne Zusatzcode. Tab-Reihenfolge = DOM = Bild: Start, Pause, Stop, Zum Dock. Keine `tabindex`-Werte.
- Namen: Start/Fortsetzen, Pause, Stop, Zum Dock aus dem Label; deaktivierte Tasten werden vom Screenreader als nicht verfügbar angesagt (AC-16).
- Touch-Ziel ≥ 44 px: alle Tasten 56 (Slot 1 breit), Spalten nie unter ~88 px bei 288 px Innenbreite; Kompakt: Icon-Tasten 56 hoch, ≥ 88 breit.
- `prefers-reduced-motion: reduce`: kein `scale`, keine Spinner-Rotation, Übergänge aus. `prefers-contrast: more`: 1 px Rand `--primary-text-color` an Tasten
  (deaktiviert gestrichelt `--secondary-text-color`), keine Transparenz-Tönung allein als Abgrenzung.
- Symbole ergänzen Text, tragen nie allein die Bedeutung. Icons `aria-hidden="true"`.
- Neue Icons in `cards/roborock/src/ui/icons.ts` (Material Design Icons, Apache-2.0 wie vorhandene): `playIcon` (Start, Fortsetzen), `pauseIcon`, `stopIcon`, `homeIcon` (Zum Dock),
  `infoIcon` (Hinweis), `spinnerIcon` (Ring, Rotation per CSS). Vorhanden: `alertIcon`.

## 5. Texte (de/en, i18n nach `hass.language`, Rückfall de)
| Schlüssel | de | en |
|---|---|---|
| Start | Start | Start |
| Fortsetzen (pausiert) | Fortsetzen | Resume |
| Pause | Pause | Pause |
| Stop | Stop | Stop |
| Zum Dock | Zum Dock | Return to dock |
| Gruppe | Steuerung | Controls |
| Wartend (unsichtbar) | Befehl wird gesendet … | Sending command … |
| Fehler | „{Aktion}“ ist fehlgeschlagen. Prüfe die Verbindung und versuche es erneut. | “{action}” failed. Check the connection and try again. |
| Hinweis | Steuerung nicht verfügbar: Der Roboter meldet keine unterstützten Funktionen. | Controls unavailable: the vacuum reports no supported features. |

Testabgleich: Namen passen zu `/^start/i`, `/^pause/i`, `/^stop/i`, `/dock/i`; „Return to dock“ enthält kein „Zum Dock“ (Test fordert das so); Hinweis enthält „Steuer“.
**Risiken:** (a) Im Zustand pausiert heißt Slot 1 „Fortsetzen“/„Resume“ und passt nicht auf `/^start/i`; die roten Tests nutzen nur angedockt, reinigt und nicht verfügbar,
Fixture-Standardzustand bitte prüfen (`hassForControls()` ohne Argument bei AC-22). Bei Konflikt ersatzweise `aria-label="Start"` belassen und nur sichtbares Label ändern ist **nicht** zulässig
(Label-in-Name, WCAG 2.5.3); dann Test anpassen statt Name. (b) Fehlertext darf `/steueraktion|steuerung nicht/i` nicht enthalten, solange `supported_features` vorhanden ist: tut er nicht.
(c) Die Gruppen-`aria-label` „Steuerung“ ist kein Text im DOM-Inhalt; falls `deepText` Attribute einliest, bleibt die Negativprüfung trotzdem grün.

## Gestalterische Empfehlung Wartezeit
Spinner erst nach 150 ms sichtbar; keine Mindestanzeigedauer. Die Zeitgrenze (Test: ≤ 60 s) ist Produktlogik; gestalterisch sinnvoll wären 15 bis 30 s, danach Wartezustand
beenden und den Fehlerhinweis „keine Rückmeldung“ zeigen.
