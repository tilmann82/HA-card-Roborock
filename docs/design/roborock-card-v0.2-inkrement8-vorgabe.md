# Gestaltungsvorgabe: Roborock-Karte v0.2, Inkrement 8 (Kartenwahl, aktueller Raum)

Modus Vorgabe, kein Code. Grundlagen: `roborock-card-ui.md`, Vorgaben Inkrement 6 und 7, `src/ui/styles.ts`, AC-28 bis AC-31, rote Tests
`map-select-view.test.ts`, `core/map-select.test.ts`. Es gibt kein Mock-up; Entscheidung in der Linie des Designs. Nur HA-Variablen mit Fallback, keine neuen Hex-Werte.
Der DOM-Vertrag der Tests wird nicht angetastet (kein Widerspruch). Zusätzliche Klassen und Wrapper sind frei, solange `.map-select select`, `aria-describedby`, `role="alert"` und `.map` stehen bleiben.

## 1. Platz im Aufbau (keine Zeilenverschiebung)
- Wähler und Raumzeile bilden **einen** Block `.map-bar`, **Teil des Status-Kopfes** (letztes Kind im Kopf-Element, unter Titel/Metriken). Keine Überlagerung des Bildes (Bedienelement auf Karte verdeckt Grundriss, Kontrast wechselt je Bild).
- Folge: **Grid-Zeilen aus Inkrement 6/7 bleiben unverändert** (Karte 1 über beide Spalten, Kopf 2, Spur 3, Banner/Hinweis 4, Steuerung `2 / span 3`). Layout-Tests brauchen keine Anpassung. Kopf wird nur höher (Zeile 2 ist `auto`).
- Mobil: Karte, Kopf (Status, dann `.map-bar`), Spur, Steuerung. ≥ 800: `.map-bar` in Spalte 1 (halbe Breite), Select `inline-size: 100%`, `max-inline-size: 360px`.
- Reihenfolge im `.map-bar`: Raumzeile zuerst (Status-Information), darunter Wähler (Bedienung) mit seinem Hinweis. Abstand 12 zum Kopf, 8 innen.
- **Skeleton:** Platzhalter bekommt **keine** Reservierung. Das Vorhandensein hängt an der Konfiguration (Anzahl Karten, Raumwert) und ist erst mit `hass` bekannt; der Platzhalter erscheint nur vor `hass`. Ein Sprung entsteht nicht im laufenden Betrieb: Wähler, Raumzeile und Hinweise werden nie nachträglich geladen, sondern mit dem ersten echten Render gesetzt. Karte (`.map`) und Steuerung behalten ihre Platzhalterhöhe.
- Raumwechsel zur Laufzeit: Zeile erscheint/verschwindet ohne Animation, Höhe 28 px, der Block darunter rutscht (hinnehmbar, selten).

## 2. Select (nativ, gestylt)
- Wrapper `.map-select` (Flex-Spalte, Abstand 8): sichtbares `<label for>` „Karte“/„Map“ **über** dem Select, Footnote 13/500, `--secondary-text-color`; nur bei ≥ 2 Karten gerendert.
- `<select>`: `appearance: none; inline-size: 100%; min-block-size: 44px; padding: 10px 40px 10px 16px; border: 1px solid transparent; border-radius: 14px; background: var(--rc-track); color: var(--primary-text-color); font: inherit 17px`; Text `text-overflow: ellipsis`.
- Pfeil: Pseudoelement am Wrapper (zwei Rahmenkanten, 8 px, gedreht, `currentcolor`, rechts 16, `pointer-events: none`), keine SF-Symbole, kein Bitmap.
- Hover (nur `hover: hover`): Hintergrund 10 % Text statt 6 %. Fokus (`:focus-visible`): `outline: 3px solid var(--primary-color); outline-offset: 2px`.
- `prefers-contrast: more`: Rand `1px solid var(--primary-text-color)`. `forced-colors: active`: Rand `1px solid ButtonText`, Pfeil `ButtonText`, disabled `GrayText`; Fokus `outline-color: Highlight`.
- Die native Optionsliste (Popup) bleibt Systemdarstellung: ideal für Touch, Tastatur, Screenreader.

## 3. Zustände
| Zustand | Darstellung |
|---|---|
| Normal | wie oben |
| Wartend (`aria-busy="true"` am Select) | Pfeil durch Spinner 16 ersetzt (vorhandene Spinner-Optik, `currentcolor`), `cursor: progress`, Text bleibt voll lesbar. **Kein `disabled`** (Fokus bleibt, Lesegerät springt nicht); Doppelauslösen verhindert die Logik, nicht der Stil. Kein zusätzlicher Text |
| Gesperrt (`disabled` bei `cleaning`) | Hintergrund `color-mix(Text 3 %)`, Selecttext `--secondary-text-color`, Pfeil 50 %, `cursor: not-allowed`; Hinweis darunter als `.notice.info` mit **Schloss-Icon** (neu in `icons.ts`, `aria-hidden`), Text `--primary-text-color` 15/400 (nicht Farbe allein; Kontrast des Hinweistexts gegen die 6-%-Tönung messen ≥ 4,5:1, sonst Tönung auf 4 %). `<p id>` per `aria-describedby`, keine Live-Region (statisch, kein Doppelvorlesen) |
| Fehler / Zeitgrenze | `.notice` in Fehlerfarbe wie bei der Steuerung (Symbol + Text, 12 % Fehlertönung, Icon gemischt wie `.error-banner .icon`), `role="alert"` **nur wenn gefüllt**, unter dem Select; Select bleibt bedienbar, zeigt wieder die aktuelle Karte |
| Hinweis „Bild nicht eindeutig“ | `.notice.info` mit Info-Icon, statisch (kein `role`), unter dem Wähler bzw. unter der Raumzeile, wenn kein Wähler da ist |
| Select-Entität `unavailable` | siehe Frage 2 |

Reihenfolge der Meldungen unter dem Select, höchstens zwei sichtbar: Fehler vor Sperrhinweis vor Bild-Hinweis.

## 4. Raumzeile
- `<p class="current-room">`, Flex, Ausrichtung zentriert, Abstand 8, `min-block-size: 28px`: Icon 20 (Ortsmarke, `currentcolor`, `aria-hidden`, neu), Label „Aktueller Raum“ Footnote 13 `--secondary-text-color` (auf Kartenfläche, nicht getönt, Kontrast ≥ 4,5:1 prüfen; sonst `--primary-text-color`), Wert Body 17/600 `--primary-text-color`.
- Lange Namen: Wert `min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap` mit `title` = voller Name; unter 240 px Containerbreite Label über Wert gestapelt und Umbruch erlaubt (`overflow-wrap: anywhere`, bis 2 Zeilen). Der volle Name steht im Text, `title` nur als Zusatz.
- Kein Wert (leer, `unknown`, `unavailable`, `none`, Sensor fehlt): Zeile komplett nicht gerendert, kein Platz.
- Wertwechsel: kein Live-Region-Ansage (häufig, nicht kritisch); Einblenden aus, nur Text tauschen.

## 5. Texte
| Schlüssel | de | en |
|---|---|---|
| Label Select | `Karte` | `Map` |
| Raumlabel | `Aktueller Raum` | `Current room` |
| Sperre | `Kartenwechsel ist während der Reinigung gesperrt.` | `Changing the map is locked while cleaning.` |
| Fehler | `Kartenwechsel fehlgeschlagen. Bitte erneut versuchen.` | `Map change failed. Please try again.` |
| Zeitgrenze | `Keine Rückmeldung vom Gerät. Bitte Status prüfen.` | `No response from the device. Check its status.` |
| Mehrdeutig | `Bild nicht eindeutig: Es wird das erste Kartenbild gezeigt.` | `Image not unambiguous: showing the first map image.` |
Tests: de „Reinigung“, „fehlgeschlagen“, „Keine Rückmeldung“, „Bild nicht eindeutig“; en „cleaning“, „failed“, „No response“. Alle erfüllt. Hinweis: Das Testmuster en „Image not unambiguous“ prüfen; der Test nennt nur den de-Text sicher, en-Formulierung vom test-engineer abgleichen.

## 6. Barrierefreiheit
- `<label for>` ↔ `<select id>` (eindeutige id je Karteninstanz); Name „Karte“/„Map“. Kein redundantes `aria-label`.
- `aria-describedby` zeigt auf den Sperrhinweis (und bei Bild-Hinweis zusätzlich auf diesen). Fehler per `role="alert"` einmal, nie zusätzlich in einer `.live`-Region; leere Alerts nicht rendern.
- Raumzeile: normaler Text, keine Rolle. Touch-Ziel Select ≥ 44; Label ist nicht klickbar-relevant (nativ verknüpft).
- Reduced-motion: Spinner auf stehendes Symbol/Puls aus (wie vorhandener `@media`-Block), kein Einblenden. Dark Mode über Variablen ohne Sonderregel.

## 7. Offene Fragen (Nutzer entscheidet)
1. **Sperre bei `paused`/`returning`:** Vorschlag: nur `cleaning` sperren (Test-konform). Begründung: Karte wechseln ist nur in Ruhe/Dock sicher; bei Pause riskant, aber laut Spec ungeklärt. Empfehlung bis Entscheidung: nur `cleaning`.
2. **Select `unavailable`:** Vorschlag: Wähler sichtbar, `disabled`, Text `Kartenauswahl nicht verfügbar` (en `Map selection unavailable`) als Hinweis mit Info-Icon; Begründung: Entität existiert (AC-18 blendet nur bei fehlender Entität aus), Nutzer soll sehen warum.
3. **Aktueller Raum auch bei einer Karte:** getestet ja (Zeile unabhängig vom Wähler). Position im Status-Kopf statt als eigener Zeile: bestätigen.
4. **Spinner statt Pfeil:** im Wartezustand reicht dem Test `aria-busy`; die Optik ist Vorschlag.
