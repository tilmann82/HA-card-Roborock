# Spec (Änderung): Roborock-Karte v0.4.1 – Nacharbeiten aus dem Gerätetest und Dock-Schalter

- **Status:** Entwurf (Discover abgeschlossen 2026-12-27, Entscheidungen des Nutzers aus zwei Fragerunden
  eingearbeitet). Die zwei als **[Annahme – Nutzer bestätigt?]** markierten Punkte (Icons AC-233, Roboter
  `unavailable` AC-237) hat der Nutzer mit der Freigabe übernommen (2026-12-27). Rückfragen R-1 bis R-3 aus
  ADR 0006 (Nachtrag v0.4.1) am 2026-12-27 beantwortet: AC-229 angepasst, AC-242 neu, R-3 als Nicht-Ziel.
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card-v0.4.0-entwurf.md`, Stand v0.4.0)
- **Datum:** 2026-12-27
- **Bezug:** `docs/specs/roborock-card-v0.4.0-entwurf.md` (AC-182 bis AC-220, Abschnitt „Backlog v0.4.1“
  Punkte 1 bis 5), `docs/specs/roborock-card.md` (AC-90, AC-91, AC-112 bis AC-121, AC-129),
  `docs/specs/roborock-card-v0.3.2-entwurf.md` (AC-145 bis AC-147, AC-166),
  `docs/specs/roborock-card-v0.3.3-entwurf.md` (AC-181), ADR 0006 (Nachtrag W-4, V-1, X-1 bis X-9),
  Gestaltungsvorgabe `docs/design/roborock-card-v0.4.0-einstellungen-vorgabe.md`, Verlaufsdaten
  `history-12.csv` (Gerätetest 2026-12-27)

Kennzeichnung in diesem Dokument (wie v0.4.0):

- **[Verbindlich]** = Entscheidung des Nutzers, nicht mehr zur Diskussion.
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird
  (steht unter „Offene Punkte / Annahmen“).
- **[Annahme – Nutzer bestätigt?]** = Arbeitsannahme, die der Nutzer ausdrücklich nicht gewählt, aber auch
  nicht verworfen hat. Gilt vorläufig; vor der Abnahme bestätigen.
- **[Vorschlag, architect]** = fachlicher Vorschlag; der architect prüft die Umsetzbarkeit.

## Problem

1. **Unnötige Modus-Option.** Der Wähler „Standard-Reinigungsmodus“ bietet „Benutzerdefiniert“
   (`custom`) an. In diesem Modus lassen sich die Stärken nicht einstellen (AC-219), die Wahl hat für den
   Nutzer keinen Mehrwert.
2. **Doppelte Raumanzahl.** Bei gewählten Räumen steht die Zahl neben der Überschrift „Räume“
   („7 gewählt“) und zugleich an der Start-Taste („Ausgewählte Räume reinigen (7)“).
3. **Falsche Meldung „Keine Rückmeldung vom Gerät“.** Bei Modi mit Wischen wäscht der Roboter zuerst den
   Mopp. Befund 2026-12-27: Plan 08:43:31, Status `washing_the_mop` 08:43:32, `cleaning` erst 08:45:50
   (139 s). Die Startfrist (90 s) war abgelaufen, die Karte meldete einen Fehler, obwohl der Roboter
   arbeitete.
4. **Ungewollter Folgelauf.** Wird die Wisch-Intensität (laut Nutzer auch die Saugstärke) während eines
   Laufs geändert, startet der Roboter nach dem Lauf einen weiteren Lauf, den die Karte nicht ausgelöst
   hat (am Gerät getestet). Ursache liegt im Roboter bzw. in der Roborock-App; die Karte kann es nur
   verhindern, indem sie die Änderung nicht zulässt.
5. **Dock-Funktionen nur in der App.** Mopp-Trocknung, Moppwäsche, Staubentleerung und Kindersicherung
   des Docks sind als Schalter in HA vorhanden, aber nicht in der Karte bedienbar.

## Nutzer & Kontext

Wie in `roborock-card.md` und v0.4.0: Haushaltsmitglieder auf Handy, Wandtablet und Desktop. Dock-Schalter
ändert man selten (z. B. Mopp-Trocknung im Sommer aus, Kindersicherung bei Besuch an), dann aber ohne
Umweg über die App.

## Ziel & Erfolgskriterien

- **[Verbindlich]** „Benutzerdefiniert“ ist in der Karte nicht mehr wählbar; „Smart“ bleibt.
- **[Verbindlich]** Die Raumanzahl steht nur noch an der Start-Taste.
- **[Verbindlich]** Ein Start mit Moppwäsche oder Staubentleerung vor der Reinigung führt nicht mehr zu
  „Keine Rückmeldung vom Gerät“; ein hängender Start fällt spätestens nach 10 min zurück.
- **[Verbindlich]** Die Wisch-Intensität ist während eines Laufs gesperrt; die Saugstärke bleibt
  änderbar.
- **[Verbindlich]** Vier Dock-Schalter sind in einem eigenen, immer sichtbaren Bereich „Dock“ bedienbar.
- Messbar (im Test nachstellbar): Ereignisfolge des Befunds (Start, nach 1 s `washing_the_mop`, nach 139 s
  `cleaning`) erzeugt keine Meldung „Keine Rückmeldung“, und der Lauf beginnt regulär. Ohne Lebenszeichen
  und ohne Zustandsänderung erscheint nach 90 s weiterhin „Keine Rückmeldung“. Mit dauerhaftem
  `washing_the_mop` ohne `cleaning` fällt die Anzeige nach 10 min zurück. Während `cleaning` sendet eine
  Wahl der Wisch-Intensität nichts; eine Wahl der Saugstärke sendet nach 1 s genau einen Aufruf.
  Antippen der Kachel „Kindersicherung“ (Aus) löst genau einen Einschaltaufruf aus.

## Umfang

## **Enthalten (v0.4.1):**

- Option `custom` aus dem Wähler „Standard-Reinigungsmodus“ entfernt; Anzeige, falls der Helfer darauf
  steht.
- Zähler „n gewählt“ und Angabe „Alle Räume“ neben der Überschrift „Räume“ entfallen.
- Statusgesteuerte Startfrist: Moppwäsche und Staubentleerung nach dem Start gelten als Lebenszeichen,
  fester Höchstwert 10 min.
- Sperre der Wisch-Intensität während eines Laufs; ausstehender Wert wird beim Start sofort gesendet.
- Bereich „Dock“ mit bis zu vier Schaltern (Mopp-Trocknung, Moppwäsche, Staubentleerung,
  Kindersicherung), automatische Erkennung, vier optionale Editorfelder.
- README: alle Änderungen, insbesondere die Sperre der Wisch-Intensität im Lauf und ihr Grund.

## **Ausdrücklich nicht enthalten:**

- Sperre der Saugstärke im Lauf. **[Verbindlich]** Sie bleibt änderbar (siehe Annahme A-1).
- Eigene Standard-Helfer für Saugstärke und Wisch-Intensität, obwohl G-4 (a) zeigt, dass die
  Wisch-Intensität am Lauf-Ende zusammen mit dem Modus auf `extreme`/`vac_and_mop` zurückspringt. Das
  bleibt ein Hinweis in der README; eine eigene Spec folgt bei Bedarf.
- Ausgleich der Wirkung des Modus auf die Wisch-Intensität (Modus `vacuum` setzt sie auf `off`, G-4 b).
- Entfernen von `smart_mode` aus dem Wähler. **[Verbindlich]**
- Weitere Dock-Entitäten (z. B. Selects für Trocknungsdauer, Sensoren für Wassertank oder Beutel).
- Bestätigungsdialog für Dock-Schalter, auch für die Kindersicherung. **[Verbindlich]**
- Zusammenklappen des Bereichs „Dock“. **[Verbindlich]**
- Ein- und Ausblenden bzw. Anordnen von Bereichen im Editor (bleibt v0.4.2; dort wird „Dock“ ein eigener
  Bereich, siehe „Ausblick“).
- Änderungen am Auftrags-Codec (Format 1 bleibt).
- Beenden der Lauf-Erwartung durch „Stopp“ oder „Pause“ während eines Lebenszeichens. **[Verbindlich,
  2026-12-27, ADR 0006 R-3]** Startfrist, Wartezustand der Auftragsanzeige und Sperre der Wisch-Intensität
  folgen auch nach einem Stopp weiter AC-226 (Rückfall spätestens 90 s nach dem Ende des Lebenszeichens,
  höchstens 10 min nach dem Auslösen). Nachschärfen erst nach dem Gerätetest zu A-3.

## Daten & Schnittstellen

| Bereich | Festlegung |
|---|---|
| Modus-Optionen im Wähler | Wie AC-121: Helferoptionen, die auch Optionen des Selects „Reinigungsmodus“ sind, **ohne `custom`** (AC-221). |
| Status-Sensor | Bestehende Rolle. **Lebenszeichen** = der Sensor wechselt **nach dem Zeitpunkt des Auslösens** eines Starts durch diese Karte auf `washing_the_mop` oder `emptying_the_bin`. Derselbe Wert, der schon vor dem Auslösen anstand (z. B. Moppwäsche nach dem vorigen Lauf, 08:52:09 im Befund), ist kein Lebenszeichen. Unabhängig vom Reinigungsmodus. |
| Startfrist | Bisher 90 s (`START_TIMEOUT_MS`, AC-181; Lauffrist AC-166). Neu: Höchstwert **10 min** ab dem Auslösen als benannte Konstante (AC-226). |
| Lauf (für die Sperre der Wisch-Intensität) | Ab dem Auslösen eines Starts durch diese Karte bis zum Laufbeginn bzw. Scheitern oder Rückfall, sowie solange das Vacuum `cleaning`, `paused` oder `returning` meldet (AC-228). |
| Dock-Schalter (neu) | Vier neue optionale Rollen, je eine `switch`-Entität: **Mopp-Trocknung**, **Moppwäsche**, **Staubentleerung**, **Kindersicherung**. Referenzgerät: `switch.gastezimmer_robert_dock_mopp_trocknung`, `switch.gastezimmer_robert_dock_moppwasche`, `switch.gastezimmer_robert_dock_staubentleerung`, `switch.robert_dock_kindersicherung` (Namenspräfixe uneinheitlich, daher keine Erkennung über den Namen). Erkennung über das Gerät der Vacuum-Entität bzw. das zugehörige Dock-Gerät; überschreibbar im Schlüssel `entities` (YAML) bzw. in den Editorfeldern. Wie erkannt wird, legt das ADR fest. Schalten über `switch.turn_on` / `switch.turn_off`. |
| Offline / nicht verfügbar | Keine Zwischenspeicherung. Angezeigt wird der Zustand aus HA. |

## Akzeptanzkriterien

Neu sind AC-221 bis AC-242. Änderungen an bestehenden AC stehen im Abschnitt „Änderungen gegenüber
v0.4.0“.

*Modus „Benutzerdefiniert“ entfällt aus der Auswahl*

- **AC-221 [Verbindlich]:** Given der Standardmodus-Helfer und das Select „Reinigungsmodus“ enthalten
  beide die Option `custom`. When die Karte den Wähler „Standard-Reinigungsmodus“ anzeigt, Then bietet er
  `custom` nicht an (weder per Zeiger noch per Tastatur wählbar), und die Karte setzt den Helfer nie auf
  `custom`. Alle übrigen Optionen nach AC-121 bleiben, insbesondere `smart_mode`. Given nach dem Entfernen
  von `custom` bleibt keine Option übrig, Then gilt der Leerzustand nach AC-121.
- **AC-222 [Festgelegt]:** Given der Standardmodus-Helfer steht (von außen gesetzt) auf `custom`, und
  `custom` ist eine Option des Selects. When die Karte den Wähler anzeigt, Then zeigt er „Benutzerdefiniert“
  (en: „Custom“) lesbar als aktuellen Wert, ohne dass `custom` in der Liste wählbar ist, mit dem Hinweis „In
  der Karte nicht wählbar“ (en: „Not selectable in this card“), per `aria-describedby` zugeordnet. Ein
  Start setzt den Modus wie bisher nach AC-113/AC-116 auf `custom` (gültiger Standard; kein Sperren des
  Starts), und die Stärken sind nach AC-219 gesperrt. Wählt der Nutzer eine andere Option, verschwindet
  der Hinweis.

*Raumanzahl nur an der Start-Taste*

- **AC-223 [Verbindlich]:** Given die Raumliste ist geladen und 0, 1 oder n Räume sind gewählt. When die
  Karte den Raumbereich anzeigt, Then steht neben bzw. unter der Überschrift „Räume“ weder ein Zähler
  „n gewählt“ noch „Alle Räume“ (de/en, weder sichtbar noch im zugänglichen Namen noch in einer
  Live-Region). Die Start-Taste zeigt die Anzahl unverändert nach AC-182/AC-184. Screenreader erfahren die
  Auswahl über `aria-pressed` der Raum-Chips (AC-36) und den zugänglichen Namen der Start-Taste; es gibt
  kein zusätzliches `aria-live` für die Auswahl.

*Statusgesteuerte Startfrist*

- **AC-224 [Verbindlich]:** Given der Nutzer hat einen Start ausgelöst (beide Startarten), der Status-Sensor
  ist konfiguriert bzw. erkannt, und das Vacuum meldet noch `docked` oder `idle`. When der Status-Sensor
  nach dem Zeitpunkt des Auslösens auf `washing_the_mop` oder `emptying_the_bin` wechselt, Then gilt das
  als Rückmeldung des Geräts (Lebenszeichen): Es erscheint kein Hinweis „Keine Rückmeldung vom Gerät“
  (AC-90/AC-181), unabhängig vom Reinigungsmodus.
- **AC-225 [Verbindlich]:** Given ein Lebenszeichen nach AC-224 ist eingetreten. When die Karte die
  Bedienung anzeigt, Then endet der Wartezustand der Start-Taste nach AC-189 (Raum-Chips und
  „Wiederholungen“ folgen wieder AC-188 bzw. AC-91; die Taste ist nach AC-242 gesperrt, ein zweites
  Auslösen sendet keinen zweiten Start, solange der Lauf nach AC-226 erwartet wird), und „Pause“ und „Stopp“ sind bedienbar, auch wenn
  das Vacuum noch `docked` oder `idle` meldet. Statt „Roboter startet …“ zeigt der Wartezustand der
  Auftragsanzeige (AC-147) „Moppwäsche …“ (en: „Washing the mop …“) bzw. „Staubentleerung …“ (en:
  „Emptying the bin …“), solange der jeweilige Status anliegt, danach wieder „Roboter startet …“ bis zum
  Laufbeginn.
- **AC-226 [Verbindlich, Höchstwert; Rechenregel Festgelegt]:** Given ein Start wurde ausgelöst. When kein
  Laufbeginn (AC-145) eintritt, Then läuft die Startfrist ab zum früheren der beiden Zeitpunkte: (a) 10 min
  nach dem Auslösen (benannte Konstante), (b) 90 s nach dem Auslösen bzw., falls Lebenszeichen eingetreten
  sind, 90 s nach dem Ende des letzten Lebenszeichens (Wechsel weg von `washing_the_mop` bzw.
  `emptying_the_bin`); solange ein Lebenszeichen anliegt, läuft (b) nicht ab. Beim Ablauf gilt der
  Rückfall nach AC-166 (Anzeige ohne den Start, ohne Fehlermeldung); trat nie ein Lebenszeichen und nie
  eine Zustandsänderung ein, gilt zusätzlich AC-90 wie bisher. Beispiele: Befund (Lebenszeichen 1 s nach
  Start, `cleaning` nach 139 s) → regulärer Lauf; `washing_the_mop` endet nach 120 s, danach nichts → Ablauf
  bei 210 s; `washing_the_mop` hält 11 min an → Ablauf bei 10 min.
- **AC-227 [Festgelegt]:** Given der Status-Sensor steht beim Auslösen bereits auf `washing_the_mop` oder
  `emptying_the_bin` (z. B. Moppwäsche nach dem vorigen Lauf) und wechselt danach nicht. When die Karte die
  Startfrist bewertet, Then gilt das nicht als Lebenszeichen, und es gelten die 90 s nach AC-181/AC-189.
  Given kein Status-Sensor ist konfiguriert oder erkannt bzw. er ist `unavailable` oder `unknown`, Then
  verhält sich die Karte wie v0.4.0 (90 s).
- **AC-242 [Verbindlich, 2026-12-27, ADR 0006 R-2; präzisiert AC-225]:** Given ein Lebenszeichen nach
  AC-224 ist eingetreten, und der Lauf wird nach AC-226 noch erwartet. When die Karte die Start-Taste
  anzeigt, Then zeigt sie keinen Spinner und die Beschriftung nach der aktuellen Auswahl (AC-182/AC-184,
  nicht eingefroren), ist gesperrt (`aria-disabled="true"`, per Tastatur fokussierbar, Auslösen sendet
  nichts) und trägt den Hinweis „Start bereits ausgelöst“ (en: „Start already triggered“), per
  `aria-describedby` zugeordnet. Endet die Erwartung (Laufbeginn oder Ablauf nach AC-226), verschwindet der
  Hinweis ohne Neuladen, und die Taste folgt AC-188 bzw. AC-91.

*Wisch-Intensität im Lauf gesperrt*

- **AC-228 [Verbindlich]:** Given die Auswahl „Wisch-Intensität“ ist nach AC-196/AC-206 sichtbar. When ein
  Lauf besteht, d. h. (a) ab dem Auslösen eines Starts durch diese Karte (auch im Wartezustand nach
  AC-189 und während Lebenszeichen nach AC-224) bis zum Laufbeginn, zum Scheitern des Start-Aufrufs oder
  zum Ablauf der Startfrist nach AC-226, oder (b) solange das Vacuum `cleaning`, `paused` oder `returning`
  meldet (auch bei einem Lauf, den die Karte nicht gestartet hat), Then ist die Auswahl sichtbar, aber
  gesperrt (`aria-disabled="true"` an allen Segmenten, per Tastatur erreichbar wie AC-203, eine Wahl ändert
  weder Anzeige noch sendet sie), zeigt den aktuellen Wert aus HA und trägt den Hinweis „Im Lauf nicht
  änderbar“ (en: „Not adjustable during a run“), per `aria-describedby` zugeordnet. Eine Moppwäsche oder
  Staubentleerung nach dem Lauf (Vacuum `docked`) ist kein Lauf.
- **AC-229 [Festgelegt]:** Given die Sperre nach AC-228 besteht. When der Lauf endet (Vacuum `docked`,
  `idle` oder `error`, Start gescheitert oder Startfrist abgelaufen), Then ist die Auswahl ohne Neuladen
  wieder bedienbar (sofern nicht AC-199 oder AC-219 greift), und der Hinweis verschwindet. Treffen mehrere
  Gründe zu, gilt genau ein Hinweis in dieser Rangfolge **[Verbindlich, 2026-12-27, ADR 0006 R-1]**: „In
  diesem Modus nicht einstellbar“ (AC-219) vor „nicht verfügbar“ (AC-199) vor „Im Lauf nicht änderbar“
  (AC-228); AC-219 bleibt maßgeblich. Ein Fokus auf einem Segment bleibt
  beim Sperren erhalten (kein Fokusverlust).
- **AC-230 [Verbindlich, Rest Festgelegt]:** Given ein ausstehender Wert W der Wisch-Intensität
  (Sende-Verzögerung läuft). When der Nutzer einen Start in dieser Karte auslöst, Then sendet die Karte W
  sofort genau einmal per `select.select_option`, sofern W vom Zustand der Entität abweicht, und erst danach
  den Startbefehl (inklusive der vorgelagerten Schritte nach AC-113); die Sende-Verzögerung endet ohne
  weiteren Aufruf. Scheitert das Setzen, erscheint die Meldung nach AC-212, der Start wird trotzdem
  ausgeführt. Given ein ausstehender Wert W, When ein Lauf nach AC-228 (b) ohne Start durch diese Karte
  beginnt (z. B. Start aus der App), Then wird W ohne Senden verworfen (wie AC-214), und die Anzeige folgt
  dem Wert aus HA.
- **AC-231 [Verbindlich]:** Given ein Lauf nach AC-228. When der Nutzer die Saugstärke wählt, Then gilt
  unverändert AC-195, AC-200 und AC-211: Sie ist bedienbar und wird nach der Sende-Verzögerung gesendet. Ein
  ausstehender Wert der Saugstärke beim Start wird wie in v0.4.0 regulär nach Ablauf gesendet (AC-201).

*Bereich „Dock“*

- **AC-232 [Verbindlich]:** Given mindestens eine Dock-Rolle (Mopp-Trocknung, Moppwäsche, Staubentleerung,
  Kindersicherung) ist erkannt oder konfiguriert. When die Karte angezeigt wird, Then gibt es einen eigenen
  Bereich mit der sichtbaren Überschrift „Dock“ (en: „Dock“, als Überschrift für Screenreader auffindbar
  und dem Bereich per `aria-labelledby` zugeordnet), ganz unten in der Bedienung unterhalb des Bereichs
  „Einstellungen“ (bzw., wenn dieser nach AC-217 fehlt, an derselben Stelle). Der Bereich ist immer sichtbar
  und nicht zusammenklappbar, unabhängig davon, ob „Einstellungen“ auf- oder zugeklappt ist und ob die
  Raumliste geladen ist. Given keine Dock-Rolle ist erkannt oder konfiguriert, Then fehlt der Bereich samt
  Überschrift, ohne Hinweis und ohne Leerstelle.
- **AC-233 [Verbindlich; Icons am 2026-12-27 vom Nutzer im Mock-up `docs/design/mockups/roborock-card/v0.4.1-dock-icons.html` gewählt: Mopp-Trocknung = Variante A (Mopp mit Heißluft-Wellen), Moppwäsche = Variante A (Tropfen über Mopp), Staubentleerung = Variante B (Staubbehälter/Beutel mit Pfeil), Kindersicherung = Variante B (Schild mit Kinderfigur); eigene SVG-Icons]:** Given der Bereich „Dock“ wird angezeigt.
  When die Karte die Schalter darstellt, Then erscheint je vorhandener Rolle eine Kachel in der festen
  Reihenfolge Mopp-Trocknung, Moppwäsche, Staubentleerung, Kindersicherung, angeordnet in zwei Spalten (bei
  vier Kacheln 2 × 2; fehlende Kacheln lassen keine Lücke, die übrigen rücken in derselben Reihenfolge
  nach). Jede Kachel zeigt ein Icon, die Beschriftung „Mopp-Trocknung“ / „Moppwäsche“ / „Staubentleerung“ /
  „Kindersicherung“ (en: „Mop drying“ / „Mop washing“ / „Auto-empty“ / „Child lock“) und den Zustand als
  Text „An“ / „Aus“ (en: „On“ / „Off“). Icons **[Annahme – vom Nutzer mit der Freigabe übernommen]**: eigene Icons der Karte
  (Mopp mit Heißluft-Wellen, Tropfen über Mopp, Behälter mit Pfeil nach unten, Schloss), dekorativ (für
  Screenreader verborgen). Jede Kachel ist ein Bedienelement mit `role="switch"`, `aria-checked` nach dem
  Zustand der Entität und der Beschriftung als zugänglichem Namen; per Tab erreichbar, mit Leertaste und
  Eingabetaste umschaltbar.
- **AC-234 [Festgelegt]:** Given eine Kachel ist bedienbar und ihre Entität ist `off` bzw. `on`. When der
  Nutzer sie antippt, anklickt oder per Tastatur auslöst, Then ruft die Karte genau einmal `switch.turn_on`
  bzw. `switch.turn_off` für diese Entität auf, ohne Bestätigungsdialog (auch nicht bei der
  Kindersicherung). Die Anzeige (`aria-checked`, Text, Optik) folgt dem Zustand in HA; bis zur Antwort
  bleibt der bisherige Zustand stehen, und weiteres Auslösen derselben Kachel sendet nichts. Ändert sich
  der Zustand von außen (App, Automation), folgt die Kachel ohne Neuladen.
- **AC-235 [Verbindlich]:** Given die Karte hat einen Schaltaufruf gesendet. When der Aufruf scheitert,
  Then zeigt die Kachel den aktuellen Zustand aus HA, und an der Kachel erscheint die Meldung „Konnte nicht
  geschaltet werden“ (en: „Could not switch“), per `aria-describedby` zugeordnet und genau einmal über
  einen `aria-live="polite"`-Bereich angesagt, bis der Nutzer die Kachel erneut bedient. Keine
  automatische Wiederholung.
- **AC-236 [Verbindlich]:** Given eine Dock-Rolle ist konfiguriert, aber die Entität fehlt in HA, oder sie
  ist weder erkannt noch konfiguriert. When die Karte den Bereich „Dock“ anzeigt, Then fehlt diese Kachel
  (AC-233, keine Lücke). Given die Entität ist vorhanden, aber `unavailable` oder `unknown`, Then ist die
  Kachel sichtbar und gesperrt (`aria-disabled="true"`, per Tastatur erreichbar, Auslösen sendet nichts),
  zeigt statt „An“/„Aus“ den Text „Nicht verfügbar“ (en: „Unavailable“) und wird ohne Neuladen bedienbar,
  sobald die Entität wieder `on` oder `off` meldet.
- **AC-237 [Annahme – vom Nutzer mit der Freigabe übernommen]:** Given die Vacuum-Entität ist `unavailable` oder `unknown`. When
  die Karte den Bereich „Dock“ anzeigt, Then sind alle Kacheln gesperrt wie in AC-236 (sichtbar,
  `aria-disabled="true"`, Auslösen sendet nichts) und zeigen weiter ihren Zustand „An“/„Aus“ aus HA, mit dem
  gemeinsamen Hinweis „Roboter nicht verfügbar“ (en: „Robot unavailable“) unter der Überschrift „Dock“.
  Meldet die Vacuum-Entität wieder einen anderen Zustand, sind die Kacheln ohne Neuladen bedienbar.
- **AC-238 [Verbindlich]:** Given der visuelle Editor ist geöffnet. When der Nutzer die
  Entitäten-Zuordnung ansieht, Then gibt es vier optionale Felder „Mopp-Trocknung“, „Moppwäsche“,
  „Staubentleerung“, „Kindersicherung“, jeweils beschränkt auf `switch`; ein leeres Feld bedeutet
  automatische Erkennung, ein gesetztes Feld überschreibt sie. Given die automatische Erkennung findet eine
  Rolle nicht, Then fehlt nur deren Kachel (AC-236), ohne Fehlermeldung. Given eine Konfiguration, deren
  Dock-Rolle keine `switch`-Entität ist, When die Karte geladen wird, Then nennt eine verständliche
  Fehlermeldung die Option und den erwarteten Entitätstyp (wie AC-63/AC-198).
- **AC-239 [Verbindlich]:** Given das Vacuum ist in einem beliebigen Zustand außer `unavailable` /
  `unknown` (insbesondere `cleaning`, `paused`, `returning`, im Wartezustand nach AC-189 und während einer
  Moppwäsche). When der Nutzer eine Kachel auslöst, Then gilt AC-234 unverändert; der Bereich „Dock“ ist
  nicht von Laufsperren (AC-124, AC-125, AC-228) betroffen.
- **AC-240 [Verbindlich]:** Given der Bereich „Dock“ wird in Hell, Dunkel, bei 320 px Containerbreite, mit
  `forced-colors: active` bzw. `prefers-reduced-motion: reduce` angezeigt. When der Nutzer die Kacheln
  betrachtet und bedient, Then gilt: Touch-Ziel je Kachel mindestens 44 × 44 px; Zustand An gefüllt in der
  Akzentfarbe des Themes, Aus mit Rand, zusätzlich zum Text „An“/„Aus“ (nicht nur über Farbe erkennbar);
  sichtbarer Fokus; Kontrast von Text und Icon mindestens 4,5:1 bzw. 3:1; keine Beschriftung abgeschnitten
  (Zeilenumbruch erlaubt), kein waagrechtes Scrollen; nur HA-Theme-Variablen; Zustandswechsel ohne
  Animation oder höchstens 250 ms, bei `prefers-reduced-motion: reduce` ohne Animation.

*README*

- **AC-241:** Given die Version v0.4.1 wird veröffentlicht. When ein Nutzer `cards/roborock/README.md`
  liest, Then beschreibt sie: (1) dass „Benutzerdefiniert“ nicht wählbar ist; (2) dass die Wisch-Intensität
  während eines Laufs gesperrt ist, mit Grund (eine Änderung im Lauf kann am Gerät einen ungewollten
  Folgelauf auslösen) und Lauf-Definition, und dass die Saugstärke änderbar bleibt; (3) die statusgesteuerte
  Startfrist (Moppwäsche/Staubentleerung, Höchstwert 10 min); (4) den Bereich „Dock“ mit den vier
  Editorfeldern und der automatischen Erkennung; (5) unter „Bekannte Grenzen“: die Wisch-Intensität springt
  am Lauf-Ende mit dem Modus zurück (G-4 a), Modus „Nur Saugen“ setzt sie auf „Aus“ (G-4 b), und ob eine
  Änderung der Saugstärke im Lauf einen Folgelauf auslöst, ist ungeprüft (A-1).

## Änderungen gegenüber v0.4.0

| Art | AC / Entscheidung | Änderung |
|---|---|---|
| **Geändert** | **OE-4 A, AC-200** | Bisher: Stärken auch während der Reinigung änderbar (Ziel „auch während einer Reinigung“). Neu **[Verbindlich, 2026-12-27]**: gilt nur noch für die Saugstärke (AC-231). Die Wisch-Intensität ist während eines Laufs gesperrt (AC-228, AC-229); der Satz „Während des Wartezustands nach AC-189 bleiben die Auswahlen der Stärken bedienbar“ gilt nur noch für die Saugstärke. |
| Geändert | AC-201 | Ein ausstehender Wert der Wisch-Intensität wird beim Start sofort und vor dem Startbefehl gesendet (AC-230), nicht mehr „regulär nach Ablauf“. Für die Saugstärke unverändert. Randfall „Start während einer laufenden Sende-Verzögerung“ entsprechend. |
| Geändert | AC-205 | README ergänzt durch AC-241; der Hinweis „Stärken wirken auch während einer Reinigung“ gilt nur noch für die Saugstärke. |
| Geändert | AC-121 | Optionen ohne `custom` (AC-221); Anzeige des Helferwerts `custom` (AC-222). Zuordnungstabelle: Zeile `custom` bleibt (Gerät/Helfer kann `custom` melden, AC-219 gilt). |
| Geändert | AC-181, AC-189, AC-166 | Startfrist statusgesteuert: Lebenszeichen beendet den Wartezustand und gibt Pause/Stopp frei (AC-224, AC-225); Lauffrist nach AC-226 mit Höchstwert 10 min. Ohne Lebenszeichen bleiben 90 s (AC-227). |
| Geändert | AC-147 | Wartezustand zeigt „Moppwäsche …“ / „Staubentleerung …“ statt „Roboter startet …“, solange der Status anliegt (AC-225). |
| Geändert | AC-91 | „Pause“ und „Stopp“ bei `docked`/`idle` bedienbar, solange ein Lebenszeichen nach AC-224 vorliegt und der Lauf erwartet wird (AC-225). |
| Entfallen | Zähler „n gewählt“ / „Alle Räume“ (Raumbereich, seit v0.3.1) | Ersatzlos (AC-223). |
| Geändert | AC-210 | Unverändert innerhalb von „Einstellungen“; der Bereich „Dock“ folgt danach als eigener Bereich (AC-232). |
| Präzisiert | AC-225 | Start-Taste nach einem Lebenszeichen gesperrt mit Hinweis „Start bereits ausgelöst“ (AC-242, ADR 0006 R-2). |
| Neu | AC-221 bis AC-242 | Siehe oben. |

## Randfälle & Fehlerverhalten

- Moppwäsche nach dem Lauf (Vacuum `docked`, Status `washing_the_mop`): kein Lebenszeichen, kein Lauf,
  Wisch-Intensität bedienbar (AC-227, AC-228).
- Lebenszeichen, danach `charging` ohne `cleaning`: Ablauf 90 s nach Ende des Lebenszeichens, Rückfall
  nach AC-166 (AC-226).
- Nutzer stoppt während der Moppwäsche: „Stopp“ ist bedienbar (AC-225); ob das Gerät den Befehl in diesem
  Zustand annimmt, ist ungeprüft (A-3). Scheitert er, gilt die übliche Fehlermeldung der Bedienung.
- Start scheitert, während ein ausstehender Wert der Wisch-Intensität bereits gesendet wurde: Der Wert
  bleibt am Gerät (Nutzer hat ihn gewählt), die Sperre endet (AC-229).
- Laufbeginn aus der App während einer Sende-Verzögerung der Wisch-Intensität: Wert verworfen (AC-230).
- Wisch-Intensität springt am Lauf-Ende zurück (G-4 a): Die Anzeige folgt dem Wert aus HA; die Karte
  stellt nichts zurück.
- Zwei Karten: Jede sperrt die Wisch-Intensität nach dem Vacuum-Zustand (AC-228 b); nur die startende
  Karte sperrt bereits ab dem Auslösen (a).
- Dock-Schalter von außen umgeschaltet, während ein Aufruf läuft: Die Kachel folgt dem Zustand aus HA
  (AC-234).
- Kindersicherung an: Die Karte bedient den Roboter weiterhin über HA; die Kindersicherung betrifft nur
  die Tasten am Gerät (keine Sperre in der Karte).
- Nicht-Admins: ob sie `switch.turn_on/off` für die Dock-Schalter aufrufen dürfen, ist ungeprüft; im
  Fehlerfall gilt AC-235.
- Status-Sensor meldet Werte in anderer Schreibweise oder anderer Sprache: kein Lebenszeichen, Verhalten
  wie v0.4.0.

## Nicht-funktionale Anforderungen

- Keine neue Laufzeitabhängigkeit erwartet; Bundle-Zuwachs klein (vier Icons, ein Bereich).
- Ein Bedienvorgang an einer Dock-Kachel löst höchstens einen Dienstaufruf aus.
- Alle neuen Texte de/en.
- Barrierefreiheit nach AC-223, AC-229, AC-233, AC-235, AC-240; `prefers-reduced-motion` beachtet.
- Datenschutz: keine neuen Daten im Browser.
- Wartbarkeit: Höchstwert der Startfrist (10 min) und Nachlauf (90 s) als benannte Konstanten; Liste der
  Lebenszeichen-Status an genau einer Stelle.

## UI-Anforderungen

- Der `ui-designer` liefert vor der Umsetzung eine Gestaltungsvorgabe für den Bereich „Dock“ (Abstände zum
  Bereich „Einstellungen“, Überschrift, Kachelmaße, Icons, Zustände An/Aus/Nicht verfügbar/Fehler/gesperrt,
  Hell/Dunkel, 320 px, `forced-colors`). Grundlage: `docs/design/apple-design-principles.md`, ADR 0002,
  Tokens der Karte bzw. HA-Theme-Variablen.
- Der Hinweis „Im Lauf nicht änderbar“ sieht aus wie der Hinweis aus AC-219 (gleicher Stil, gleiche Stelle).
- Die Texte „Moppwäsche …“ / „Staubentleerung …“ ersetzen „Roboter startet …“ an derselben Stelle, ohne
  Springen.
- Der Raumbereich verliert den Zähler; die Überschrift „Räume“ steht allein (kein leerer Platzhalter).

## Ausblick v0.4.2

- In der anpassbaren Oberfläche (v0.4.0-Spec, Abschnitt „Ausblick v0.4.2“) wird **„Dock“ ein eigener,
  vierter Bereich** neben Karte, Auftrag und Bedienung (ein- und ausblendbar, anordenbar). v0.4.1 legt nur
  die feste Lage unter „Einstellungen“ fest.

## Offene Punkte / Annahmen

Entscheidungen des Nutzers (2026-12-27):

- **[Verbindlich]** Dock-Schalter in v0.4.1, als eigener, immer sichtbarer, nicht zusammenklappbarer
  Bereich „Dock“ ganz unten unter „Einstellungen“. Fehlende Entität → Kachel fehlt, keine → Bereich fehlt;
  `unavailable` → gesperrt „Nicht verfügbar“; Kindersicherung ohne Bestätigung; im Lauf bedienbar; Fehler →
  Zustand aus HA plus Meldung; Erkennung über das Gerät, im Editor überschreibbar, Rückfall nur
  Editorfelder; Beschriftungen Mopp-Trocknung, Moppwäsche, Staubentleerung, Kindersicherung.
- **[Verbindlich]** Startfrist: Höchstwert 10 min; Lebenszeichen nur `washing_the_mop` und
  `emptying_the_bin` nach dem Start, unabhängig vom Modus; Lebenszeichen beendet den Wartezustand und gibt
  Pause/Stopp frei; nur die Lauffrist wartet weiter auf `cleaning`; Anzeige „Moppwäsche“/„Staubentleerung“.
- **[Verbindlich]** Wisch-Intensität im Lauf gesperrt (Lauf-Definition AC-228, Text „Im Lauf nicht
  änderbar“); ausstehender Wert beim Start sofort vor dem Startbefehl gesendet; Saugstärke bleibt änderbar.
- **[Verbindlich]** `custom` immer aus dem Wähler gefiltert, `smart_mode` bleibt; Zähler neben „Räume“
  entfällt ersatzlos.

Vom Nutzer mit der Freigabe übernommen (2026-12-27):

- **[Annahme – vom Nutzer mit der Freigabe übernommen] Icons der Dock-Kacheln (AC-233):** eigene Icons der Karte (Mopp mit
  Heißluft-Wellen, Tropfen über Mopp, Behälter mit Pfeil nach unten, Schloss), wie im Backlog Punkt 5
  vorgeschlagen. Gegenvariante (in Runde 2 empfohlen, vom Nutzer nicht gewählt): Icons der Entitäten aus HA
  mit Ersatz-Icon.
- **[Annahme – vom Nutzer mit der Freigabe übernommen] Roboter `unavailable` (AC-237):** alle Dock-Kacheln gesperrt, Zustand
  bleibt sichtbar, gemeinsamer Hinweis. Gegenvariante (in Runde 2 empfohlen, vom Nutzer nicht gewählt): jede
  Kachel folgt nur ihrer eigenen Entität.

Weitere Annahmen:

- **A-1 [Annahme, am Gerät zu bestätigen]:** Eine Änderung der Saugstärke im Lauf löst keinen
  ungewollten Folgelauf aus. Der Nutzer berichtete, beide Änderungen verhielten sich „nicht
  unterschiedlich“; seine Entscheidung sperrt trotzdem nur die Wisch-Intensität. Zeigt der Gerätetest einen
  Folgelauf auch bei der Saugstärke, folgt eine Nacharbeit (Sperre analog AC-228).
- **A-2 [Festgelegt]:** „Nach dem Start“ heißt: Der Wechsel des Status-Sensors liegt zeitlich nach dem
  Auslösen in dieser Karte (vergleichbar mit der bestehenden Regel für `cleaning`, ADR 0006 W-1 ff.). Den
  Umgang mit Uhrversatz zwischen Browser und Server legt das ADR fest.
- **A-3 [Teilweise bestätigt, 2026-12-27, `history-12.csv`]:** Das Vacuum meldet während der Moppwäsche
  vor dem Start `docked` (08:41:19 bis 08:45:50, Status-Sensor `washing_the_mop` ab 08:43:32); der
  Text „Moppwäsche“ stammt vom Status-Sensor, nicht vom Vacuum-Zustand. Weiter am Gerät zu prüfen:
  `vacuum.pause` / `vacuum.stop` werden in diesem Zustand vom Gerät angenommen.
- **A-4 [Festgelegt, vom Nutzer mit der Freigabe übernommen]:** Rechenregel der Lauffrist (AC-226: 90 s Nachlauf nach dem letzten Lebenszeichen,
  höchstens 10 min ab Auslösen) und Rangfolge der Hinweise (AC-229) sind Präzisierungen des
  requirements-interviewers. Die Rangfolge der Hinweise ist nach ADR 0006 R-1 geändert (AC-229).
- **A-5 [Festgelegt]:** Englische Beschriftung „Auto-empty“ für Staubentleerung (Roborock-Begriff);
  Hinweis „In der Karte nicht wählbar“ für einen Helferwert `custom` (AC-222); Fehlermeldung „Konnte nicht
  geschaltet werden“ (AC-235); Hinweis „Roboter nicht verfügbar“ (AC-237).
- **A-6 [Festgelegt, vom Nutzer mit der Freigabe übernommen]:** Ein Helferwert `custom` sperrt den Start nicht (gültige Select-Option, AC-222).
- **A-7 [Festgelegt]:** Dock-Kacheln schalten ohne optimistische Anzeige; die Anzeige folgt dem Zustand in
  HA (AC-234).
- **G-1 [Bekannte Grenze, Review 17b/17c, nicht umgesetzt]:** Fällt der Status-Sensor während eines
  echten Lebenszeichens kurz auf `unavailable`/`unknown`, gilt das Zeichen als beendet; kehrt danach
  `washing_the_mop` zurück, wird das als Wiederverbindung verworfen (AC-227). Die Lauffrist endet dann
  90 s nach dem Ausfall, die Anzeige fällt auf „Roboter startet …“ zurück. Möglicher Fix (Backlog): Ein
  unlesbarer Wert beendet ein anliegendes Zeichen nicht; kehrt dasselbe Zeichen zurück, läuft es weiter.
- **SemVer-Hinweis:** Die Dock-Schalter sind eine neue Funktion; nach SemVer wäre v0.5.0 passend. Der
  Nutzer hat v0.4.1 entschieden (2026-12-27). Notiert, nicht blockierend; die anpassbare Oberfläche bleibt
  v0.4.2.

Für den architect:

- Erkennung der Dock-Schalter über das Gerät, auch wenn die Kindersicherung an einem eigenen Dock-Gerät
  hängt (abweichendes Namenspräfix); Rückfall nur Editorfelder (AC-238).
- Ort der statusgesteuerten Frist (`ActionRunner` `START_TIMEOUT_MS` und Lauffrist im `RunController`,
  ADR 0006 W-4, V-1, X-1) und Ablösung der bekannten Kopplung „Frist am Aktionsnamen“.
- Reihenfolge „ausstehenden Wert senden, dann Start“ (AC-230) im Zusammenspiel mit X-4 und AC-113.
