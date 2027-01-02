# Spec (Änderung, Fehlerbehebung): Roborock-Karte v0.4.3 – Letzter Auftrag zuverlässig anzeigen

> **Vermerk (2027-01-02):** in `docs/specs/roborock-card.md` eingearbeitet (v0.4.3), Abschnitt „Änderungen v0.4.3“,
> Teil B. Maßgeblich ist ab jetzt die Haupt-Spec; diese Datei bleibt als Entscheidungsverlauf erhalten.

- **Status:** Entwurf. F-1 bis F-5, A-4, E-5 und die Lauf-Ende-Erkennung über den Status-Sensor (S-1, S-2) sind
  entschieden (Nutzer, 2027-01-02; F-5 als Standard gesetzt, vom Nutzer nicht widersprochen). A-3 ist für den
  Fall „Rückfahrt mit `returning_home`“ aufgehoben (AC-345). Die mit [Vorschlag] gekennzeichneten Präzisierungen
  sind nicht bestätigt; der Nutzer kann bei der Abnahme widersprechen. Offen sind die Klärungsfragen K-8 und K-9,
  die Architekturfragen AF-2 bis AF-8 (ADR 0010) und das Gerätetest-Gate G-6. Nicht in
  `docs/specs/roborock-card.md` eingearbeitet.
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card.md`, den Entwürfen v0.3.2, v0.3.3, v0.4.1 und
  `docs/specs/roborock-card-v0.4.3-laufmodus-entwurf.md`)
- **Datum:** 2027-01-02
- **Version:** 0.4.3, gemeinsames Release mit der Spec „Laufmodus“ (Nutzerentscheidung, 2027-01-02). AC-297
  der Laufmodus-Spec hängt von dieser Spec ab. Der Dateiname bleibt `…-v0.4.x-…`. Die Lauf-Ende-Erkennung über
  den Status-Sensor (AC-342 bis AC-348) gehört in **Inkrement 21c** (Nutzerentscheidung).
- **Bezug:** `docs/specs/roborock-card.md` (AC-67, AC-71, AC-76, AC-78, AC-80, AC-142, AC-145, AC-147, AC-153 bis
  AC-155, AC-158/159, AC-164/165, AC-166), v0.3.3 (AC-177 bis AC-179), v0.4.1 (AC-224, AC-226), Laufmodus-Spec
  (AC-296, AC-297), ADR 0006 (Risiko 8, V-1 bis V-3, F-8, W-2/W-4), ADR 0010 (inkl. Nachtrag Gerätetest G-6 mit
  AC-Entwurf), `docs/architecture.md` Abschnitt Lauf-Erkennung

Kennzeichnung:

- **[Verbindlich]** = Entscheidung des Nutzers (2027-01-02).
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird.
  Nicht ausdrücklich bestätigt, siehe „Offene Punkte / Annahmen“.
- **[Vorschlag]** = Präzisierung des requirements-interviewers oder vom Hauptgespräch gesetzter Standard, dem
  Nutzer vorgelegt, aber nicht bestätigt. Der Nutzer kann bei der Abnahme widersprechen.
- **[Annahme]** = vom Nutzer als Annahme akzeptiert; steht unter „Offene Punkte / Annahmen“.
- **[Grenze]** = bekannte, bewusst hingenommene Einschränkung.
- **[Klärungsfrage]** = offen, vor der Umsetzung des betroffenen Teils mit dem Nutzer zu klären.
- **[Gate G-6]** = gilt erst, wenn der Gerätetest G-6 die Annahme bestätigt.

## Problem

Der Nutzer meldet: „Der letzte abgeschlossene Reinigungsauftrag wird nicht zuverlässig persistent angezeigt.“
Verlaufsdaten des Nutzers und eine Code-Analyse zeigen zwei Ursachen (Zeiten relativ zu T0, dem Schreiben des
Auftrags durch die Karte; Auftrag mit 3 Räumen und 2 Wiederholungen):

1. **Vorwäsche länger als 120 s:** Die Station wäscht den Mopp vor dem Start. Der Roboter meldet erst bei
   T+2:32 `cleaning`. Der Plan gilt heute nur bis 120 s nach dem Schreiben, also läuft der Lauf ohne Raumliste.
   Die Startfrist (AC-226) wartet dagegen bis zu 10 Minuten.
2. **Andocken mitten im Lauf:** Zur Zwischenwäsche fährt der Roboter im selben Auftrag dreimal zur Station
   (`returning` → `docked`, Wäsche etwa 4 Minuten, dann wieder `cleaning`). Heute beendet jedes `docked` den
   Lauf, und jedes folgende `cleaning` beginnt einen neuen Lauf ohne Plan, der das Ergebnis ersetzt. Nach dem
   Ende steht kein Auftrag mehr da: Nach dem Neuladen wird ein Ergebnis ohne Plan ausgeblendet (AC-155), live
   steht nur „Lauf beendet“ ohne Räume.

Folge: Gerade bei Geräten mit Moppwäsche sieht man den letzten Auftrag praktisch nie. Die Zusage „bis zum
nächsten Start sichtbar“ (AC-154/155, AC-297 der Laufmodus-Spec) gilt für diese Geräte nicht.

Ergänzung nach Gerätetest (ADR 0010, Nachtrag G-6): Das Wiederaufnahmefenster verzögert jedes Ergebnis um bis zu
6 Minuten. Am geprüften Gerät unterscheidet der Status-Sensor die letzte Rückfahrt (`returning_home`) von der
Rückfahrt zur Zwischenwäsche (`going_to_wash_the_mop`). Der Nutzer möchte das Lauf-Ende darüber sofort sehen.

## Nutzer & Kontext

Wie in `roborock-card.md`: Haushaltsmitglieder auf Handy, Wandtablet und Desktop, die oft nur beiläufig
hinschauen („Ist er fertig? Welche Räume hat er gemacht?“). Oft haben sie den Lauf nicht selbst gestartet,
öffnen die Karte auf einem anderen Gerät oder haben die Seite neu geladen. Geräte mit Station, die den Mopp vor
und während des Laufs wäscht oder zwischendurch nachlädt.

## Ziel & Erfolgskriterien

- **[Verbindlich]** Ein über die Karte gestarteter Auftrag behält seine Raumliste, auch wenn die Station vor dem
  Start bis zu 10 Minuten wäscht oder leert (F-1).
- **[Verbindlich]** Andocken mitten im Lauf (Zwischenwäsche, Nachladen) beendet den Lauf nicht, solange der
  Roboter innerhalb von 6 Minuten weiterreinigt. Erst danach gilt der Lauf als beendet (F-2).
- **[Verbindlich]** Meldet der Status-Sensor bei der Rückfahrt `returning_home`, endet der Lauf sofort beim
  Andocken, ohne Fenster; das Ergebnis erscheint sofort, während der Nacharbeit der Station mit kleinem Hinweis
  (S-1).
- **[Verbindlich]** Stopp oder „Zum Dock“ aus der Karte beenden den Lauf sofort, ohne Wiederaufnahmefenster
  (A-4).
- **[Verbindlich]** Ein neuer Start aus der Karte während einer Unterbrechung beendet den unterbrochenen Lauf
  und beginnt einen neuen Lauf mit dem neuen Plan (E-5).
- **[Verbindlich]** Während des Andockens zeigt die Karte den Lauf weiter als laufend, mit einem Zusatz wie
  „Wäscht Mopp“ oder „Lädt“. Die Raumliste bleibt unverändert (F-3).
- **[Verbindlich]** Das Ergebnis bleibt bis zum nächsten Start sichtbar, ohne Ablauf, auch nach Neuladen und auf
  einem zweiten Gerät (F-4).
- Messbar: Die Ereignisfolge aus den Verlaufsdaten des Nutzers (Prüfbeispiele unter AC-333 und AC-342) ergibt
  live und nach Neuladen genau einen Lauf mit Plan und am Ende dasselbe Ergebnis. Der Gerätetest G-6 bestätigt
  das am Gerät.

## Umfang

**Enthalten:**

- Gültigkeit des Plans bis zum Laufbeginn, höchstens 600 s nach dem Schreiben (AC-317 bis AC-320).
- Wiederaufnahmefenster nach `docked`: Fortsetzung statt neuer Lauf, Ende erst nach Ablauf (AC-321 bis AC-326).
- Sofortiges Ende nach Stopp bzw. „Zum Dock“ aus der Karte (AC-327).
- Neuer Start aus der Karte während einer Unterbrechung (AC-341).
- Anzeige während des Andockens mit Zusatztext de/en (AC-328 bis AC-331).
- Gleiches Verhalten im Verlaufs-Replay nach Neuladen bzw. auf anderem Gerät (AC-332 bis AC-334).
- Randfälle: Grenzwerte, Nichtverfügbarkeit, Vorwert-Frist, Plan-Verwerfung (AC-335 bis AC-340).
- Lauf-Ende über den Status-Sensor (`returning_home`), Hinweis während der Nacharbeit, Verhalten bei erneutem
  `cleaning`, Rückfall und Replay (AC-342 bis AC-348; Inkrement 21c).

**Nicht enthalten (Nicht-Ziele):**

- Fortschritt in m² oder Prozent.
- Anzeige pro Durchgang bzw. pro Wiederholung (der Plan bleibt eine Menge von Räumen; Wiederholungen sind keine
  eigene Runde).
- Ladestand oder Restzeit während des Nachladens.
- Dauer oder Anzahl der Zwischenwäschen im Ergebnis.
- Sichtbares Ergebnis für Läufe ohne Plan nach Neuladen (bleibt ausgeblendet, F-5, AC-334).
- Eine konfigurierbare Liste von Statuswerten für das Lauf-Ende; es gilt nur der belegte Wert `returning_home`.
- Änderungen an Steuerleiste, Startsperren oder dem Auftrags-Helfer-Format (ob AF-6 daran etwas ändern muss,
  entscheidet das ADR).

## Akzeptanzkriterien

Begriffe: **Laufbeginn** = erster Wechsel aus `docked`/`idle` nach `cleaning`, wenn kein Lauf aktiv oder
unterbrochen ist (AC-142, AC-145). **Unterbrechung** = ein aktiver Lauf, dessen Vacuum `docked` meldet, innerhalb
des Wiederaufnahmefensters. **Wiederaufnahmefenster** = 360 s ab dem Wechsel nach `docked` (benannte
Konstante). **Plan-Zeitpunkt** = `started_at` des Auftrags im Helfer. **Beenden aus der Karte** = erfolgreich
zurückgekehrter Aufruf von „Stopp“ oder „Zum Dock“ in dieser Kopie der Karte. **Neuer Start aus der Karte** =
erfolgreich zurückgekehrter Start-Aufruf (Raum- oder Ganz-Haus-Start, AC-41) in einer Kopie der Karte.
**Heimfahrt-Status** = der Status-Sensor meldete während des Vacuum-Zustands `returning`, der unmittelbar vor
`docked` lag, als letzten lesbaren Wert `returning_home`. **Nacharbeit** = Vacuum `docked` nach dem Lauf-Ende,
Status-Sensor meldet `washing_the_mop` oder `emptying_the_bin` (zu `charging` siehe K-9).

*Gültigkeit des Plans (Ursache 1)*

- **AC-317 [Verbindlich]:** Given der Helfer enthält einen gültigen Plan der ausgewählten Karte mit
  Plan-Zeitpunkt P, und zwischen P − 30 s und dem Laufbeginn begann kein anderer Lauf. When der Laufbeginn
  höchstens 600 s nach P eintritt (auch wenn die Station zuvor wäscht oder leert), Then wird der Plan diesem
  Lauf zugeordnet und die Raumliste erscheint. Prüfbeispiel: P = T0, Moppwäsche T+0:01 bis T+2:32, Laufbeginn
  T+2:32 (152 s) → Lauf mit Plan, 3 Räume.
- **AC-318 [Verbindlich]:** Given ein gültiger Plan mit Plan-Zeitpunkt P. When der Laufbeginn mehr als 600 s nach
  P eintritt, Then wird kein Plan zugeordnet (Rückfall nach AC-77/AC-78, Hinweis „Auftrag nicht bekannt“).
  Grenzwert nach AC-336.
- **AC-319 [Verbindlich]:** Given ein gültiger Plan mit Plan-Zeitpunkt P. When zwischen P − 30 s und dem
  betrachteten Laufbeginn ein anderer Lauf begann (z. B. Fremdstart per App, der endet, dann ein zweiter
  Laufbeginn), Then wird der Plan dem späteren Lauf nicht zugeordnet. Eine Fortsetzung nach AC-321 ist kein
  Laufbeginn und zählt hier nicht als anderer Lauf.
- **AC-320 [Festgelegt]:** Given ein eigener Start mit geschriebenem Helfer, die Startfrist nach AC-226 ist
  abgelaufen (Wartezustand beendet), aber noch keine 600 s seit P vergangen. When danach der Laufbeginn
  eintritt, Then wird der Plan nach AC-317 zugeordnet. Die übrigen Prüfungen nach AC-78 (Karte, Segmente,
  F-8) bleiben unverändert.

*Andocken mitten im Lauf (Ursache 2)*

- **AC-321 [Verbindlich]:** Given ein aktiver Lauf (mit oder ohne Plan), der nicht aus der Karte beendet wurde
  (AC-327), nicht nach AC-342 beendet ist und während dessen Unterbrechung kein neuer Start aus der Karte erfolgte
  (AC-341). When das Vacuum `docked` meldet (nach `returning` oder direkt) und innerhalb des
  Wiederaufnahmefensters wieder `cleaning` meldet, Then gilt das als Fortsetzung desselben Laufs: kein neuer
  Laufbeginn, kein Wechsel nach AC-145, die Zuordnung des Plans und die Status aller Zeilen bleiben erhalten,
  Laufbeginn und `started_at` der Anzeige bleiben die des ursprünglichen Laufs.
- **AC-322 [Verbindlich]:** Given ein Lauf ist unterbrochen. When das Wiederaufnahmefenster abläuft, ohne dass
  das Vacuum `cleaning` meldet, Then ist der Lauf beendet. Bewertet wird das Ende wie bisher anhand des Wechsels,
  mit dem die Unterbrechung begann: `returning` → `docked` ist ein reguläres Ende (AC-71, AC-76, AC-153,
  AC-177), `docked` ohne vorheriges `returning` ein Abbruch (AC-76, AC-153, AC-178). Ausnahme: Heimfahrt-Status
  (AC-342), dann gibt es keine Unterbrechung.
- **AC-323 [Vorschlag]:** Given ein Lauf endet nach AC-322. When das Ergebnis angezeigt wird, Then ist die
  Endzeit (AC-158/AC-159) der Zeitpunkt des letzten Wechsels nach `docked`, nicht der Ablauf des Fensters.
- **AC-324 [Verbindlich]:** Given ein Lauf ist unterbrochen. When die Karte angezeigt wird, Then erscheint bis
  zum Ablauf des Fensters noch kein Ergebnis („Abgeschlossen“, „Abgebrochen“, „Lauf beendet“) und keine Endzeit,
  sondern die Anzeige nach AC-328. Ausnahmen: Beenden aus der Karte (AC-327), neuer Start aus der Karte
  (AC-341).
- **AC-325 [Vorschlag]:** Given ein aktiver Lauf mit Plan, in dem alle Planräume besucht sind, und kein
  Heimfahrt-Status (sonst AC-342). When das Vacuum `returning` → `docked` meldet, Then gilt ebenfalls das
  Wiederaufnahmefenster; „Abgeschlossen“ erscheint erst nach dessen Ablauf (AC-322). Eine Vorwegnahme des Endes
  anhand der Raumliste gibt es nicht.
- **AC-326 [Annahme A-3, eingeschränkt durch AC-345]:** Given ein Lauf ist unterbrochen (also ohne
  Heimfahrt-Status, AC-342) und wurde nicht aus der Karte beendet. When er innerhalb des Fensters von außen (App,
  Taste, Automation) erneut gestartet wird und das Vacuum `cleaning` meldet, Then wird das als Fortsetzung nach
  AC-321 angezeigt, nicht als neuer Lauf. Das gilt nicht für einen neuen Start aus der Karte (AC-341) und nicht
  nach einer Rückfahrt mit Heimfahrt-Status (AC-345).
- **AC-327 [Verbindlich, A-4; Replay und andere Geräte: Grenze, AF-6]:** Given ein aktiver oder unterbrochener
  Lauf, und der Nutzer beendet ihn aus der Karte (Stopp oder „Zum Dock“). Then gilt auf dieser Kopie der Karte:
  - When der Aufruf während einer Unterbrechung erfolgreich zurückkehrt (Vacuum steht bereits `docked`), Then
    ist der Lauf sofort beendet; das Wiederaufnahmefenster entfällt.
  - When der Aufruf während `cleaning`, `paused`, `returning` oder `error` erfolgreich zurückkehrt, Then endet
    der Lauf mit dem nächsten Wechsel nach `docked` bzw. `idle` sofort, ohne Wiederaufnahmefenster.
  - Die Bewertung des Endes bleibt wie bisher (AC-76, AC-153, AC-177, AC-178): `returning` → `docked` ist ein
    reguläres Ende, jedes andere Ende ein Abbruch. Ein späteres `cleaning` ist ein neuer Laufbeginn
    (AC-317 bis AC-319), keine Fortsetzung.
  - **[Grenze, Annahme A-5]** Andere Kopien, andere Geräte und dieselbe Kopie nach dem Neuladen kennen den Aufruf
    nicht. Sie zeigen das Ende, sobald der Roboter einen Zustand meldet, der den Lauf nach den übrigen Regeln
    beendet (z. B. `idle` ohne vorheriges `docked`, AC-338, oder Heimfahrt-Status, AC-342), sonst spätestens
    nach Ablauf des Fensters (AC-322). Bis dahin zeigen sie die Unterbrechung nach AC-328. Das Ergebnis selbst
    (Zeilen, Status, Kennzeichnung) ist dasselbe; nur der Zeitpunkt des Erscheinens und gegebenenfalls die
    Endzeit können abweichen. Ob und wie das ohne geräteübergreifendes Signal behoben wird, klärt AF-6.

*Anzeige während der Unterbrechung*

- **AC-328 [Verbindlich]:** Given ein Lauf ist unterbrochen. When die Karte angezeigt wird, Then zeigt der
  Auftragsbereich den Lauf als laufend (dieselbe Kennzeichnung wie im Zustand `cleaning`), mit unveränderter
  Raumliste, Zeilenreihenfolge und Status, und zusätzlich einen Zusatztext nach AC-329.
- **AC-329 [Verbindlich: Zusatztext; Wortlaut: Vorschlag; Zuordnung: Gate G-6]:** Given ein Lauf ist
  unterbrochen und der Status-Sensor ist konfiguriert bzw. erkannt. When der Status-Sensor meldet, Then lautet
  der Zusatztext:

  | Status-Sensor | de | en |
  |---|---|---|
  | `washing_the_mop` | Wäscht Mopp | Washing mop |
  | `emptying_the_bin` | Leert Behälter | Emptying bin |
  | `charging` | Lädt | Charging |
  | jeder andere Wert, kein Status-Sensor, `unavailable`/`unknown` | An der Station | At the dock |

  Der Zusatztext wechselt mit dem Status-Sensor, ohne dass der Lauf endet. Welche Werte das Gerät beim
  Zwischenandocken tatsächlich meldet, prüft G-6; die Tabelle wird danach ergänzt, nicht ersetzt.
- **AC-330 [Festgelegt]:** Given ein Lauf ist unterbrochen. When der Raum-Sensor wechselt (die Station steht in
  einem Raum), Then zählt das nicht als Raummeldung: keine Zeile wird laufend oder erledigt, kein Durchgangsraum
  erscheint (Annahme A-2). Nach der Fortsetzung gilt die nächste Änderung des Raum-Sensors wieder als
  Raummeldung; ist der Raum unverändert, gilt der zuletzt laufende Raum weiter.
- **AC-331 [Festgelegt]:** Given ein Lauf ist unterbrochen. When die Karte angezeigt wird, Then ist der
  Zusatztext reiner Text ohne Tippziel, wird von Screenreadern als Teil des Laufstatus vorgelesen, ist nicht nur
  über Farbe unterscheidbar und wird bei `prefers-reduced-motion` nicht animiert. Er erscheint nicht in den
  Phasen `starting`, `paused` und nicht, solange das Vacuum nicht `docked` meldet; im Ergebnis nur als Hinweis
  zur Nacharbeit nach AC-343.

*Neuladen, zweites Gerät, Persistenz*

- **AC-332 [Verbindlich]:** Given ein Lauf mit einer oder mehreren Unterbrechungen. When die Oberfläche während
  des Laufs, während einer Unterbrechung oder nach dem Ende neu geladen oder die Karte auf einem anderen Gerät
  geöffnet wird, Then zeigt sie nach Abschluss des Ladens dasselbe wie eine Kopie, die den Lauf seit Laufbeginn
  live verfolgt hat: denselben Lauf (Fortsetzungen nach AC-321), dieselben Zeilen und Status, denselben
  Zusatztext bzw. dasselbe Ergebnis und dieselbe Endzeit (AC-67, AC-296). Ist das Fenster beim Laden bereits
  abgelaufen, erscheint sofort das Ergebnis; läuft es noch, die Unterbrechung mit der verbleibenden Frist.
  Ausnahme: ein aus der Karte beendeter Lauf (Grenze nach AC-327, AF-6). Für das Ende über den Heimfahrt-Status
  gilt AC-347.
- **AC-333 [Verbindlich]:** Given ein beendeter Lauf mit Plan nach AC-317/AC-321/AC-322 und seither kein neuer
  Laufbeginn. When die Oberfläche beliebig später neu geladen oder die Karte auf einem anderen Gerät geöffnet
  wird, Then erscheint sein Ergebnis nach AC-155 (ohne feste Zeitgrenze), unabhängig von der Zahl der
  Unterbrechungen. Es verschwindet erst mit dem nächsten Laufbeginn (AC-145, Ausnahme K-8/AC-344) bzw. auf dem
  startenden Gerät mit dem Start-Aufruf (AC-166). Prüfbeispiel ohne Status-Sensor (Daten des Nutzers): P = T0;
  Wäsche ab T+0:01; `cleaning` T+2:32; `returning` T+10:47, `docked` T+11:29, `cleaning` T+15:17; `returning`
  T+20:16, `docked` T+21:08, `cleaning` T+24:53; `returning` T+37:37, `docked` T+38:31, danach kein `cleaning`
  → genau ein Lauf mit Plan, Laufbeginn T+2:32, Ende mit Endzeit T+38:31 (AC-323), sichtbar ab T+44:31;
  dasselbe Ergebnis live, nach Neuladen am nächsten Tag und auf einem zweiten Gerät. Mit Status-Sensor siehe das
  Prüfbeispiel unter AC-342. Die Laufmodus-Spec (AC-297) verweist auf dieses AC.
- **AC-334 [Verbindlich, als Standard gesetzt F-5]:** Given ein Lauf ohne zugeordneten Plan (von außen
  gestartet) mit Unterbrechungen. When er live verfolgt wird, Then gelten AC-321 bis AC-331 (ein Lauf, am Ende
  ein Ergebnis nach AC-153). When die Oberfläche nach seinem Ende neu geladen oder ein anderes Gerät geöffnet
  wird, Then bleibt er wie bisher ausgeblendet (AC-154/AC-155, keine Auftragsanzeige, keine Fehlermeldung).

*Grenzwerte und Randfälle*

- **AC-335 [Vorschlag]:** Given ein Lauf ist unterbrochen seit Zeitpunkt D. When `cleaning` genau bei D + 360 s
  eintrifft, Then gilt das noch als Fortsetzung; bei D + 361 s und später ist der Lauf bereits beendet, und
  `cleaning` ist ein neuer Laufbeginn (Plan-Prüfung nach AC-317 bis AC-319). Das Ende wird ohne weiteres
  Ereignis sichtbar, spätestens wenige Sekunden nach D + 360 s.
- **AC-336 [Vorschlag]:** Given ein Plan mit Plan-Zeitpunkt P. When der Laufbeginn genau bei P + 600 s
  eintritt, Then wird der Plan zugeordnet; bei P + 601 s nicht. Die Toleranz von 30 s vor P (Uhrabweichung,
  AC-78) bleibt unverändert.
- **AC-337 [Festgelegt]:** Given ein Lauf ist unterbrochen. When das Vacuum zwischendurch `unavailable` oder
  `unknown` meldet oder die Verbindung zu HA kurz abbricht, Then ändert das nichts am Lauf (AC-142); das Fenster
  läuft nach Serverzeit weiter. Meldet das Vacuum danach `cleaning` innerhalb des Fensters, ist das eine
  Fortsetzung.
- **AC-338 [Festgelegt; Ausnahme `idle`: Vorschlag]:** Given ein Lauf ist unterbrochen. When das Vacuum `idle`,
  `returning`, `paused` oder `error` meldet, Then bleibt die Unterbrechung bestehen, solange das Fenster läuft,
  und der Zusatztext folgt AC-329 nur im Zustand `docked`. Ausnahme: Meldet ein aktiver Lauf `idle` ohne
  vorheriges `docked` (Stopp mitten im Raum), endet der Lauf wie bisher sofort (AC-76, AC-153).
- **AC-339 [Festgelegt]:** Given ein Lauf ist unterbrochen. When die Vorwert-Frist (AC-164/AC-165) noch läuft,
  Then ruht sie während der Unterbrechung wie bei Pause und Rückfahrt; die Zeit an der Station zählt nicht.
- **AC-340 [Gate G-6]:** Given ein aktiver Lauf mit Raumplan wird fortgesetzt (AC-321). When der Status-Sensor
  bei der Fortsetzung `cleaning` meldet, Then darf das den Plan nicht verwerfen, sofern G-6 zeigt, dass das Gerät
  diesen Wert beim Weiterreinigen eines Raumauftrags meldet. Die Regel F-8 (Ganz-Reinigung von außen verwirft den
  Plan) bleibt für echte Fremdstarts bestehen; die Abgrenzung legt das ADR fest (AF-4).

*Neuer Start während einer Unterbrechung*

- **AC-341 [Verbindlich, E-5; andere Geräte: Festgelegt, AF-7]:** Given ein Lauf (mit oder ohne Plan) ist
  unterbrochen, das Wiederaufnahmefenster läuft, und der Nutzer löst in einer Kopie der Karte einen neuen Start
  aus (Raum- oder Ganz-Haus-Start), der erfolgreich zurückkehrt und den Helfer mit einem neuen Plan
  (Plan-Zeitpunkt P2) beschreibt. Then gilt:
  - When der Start-Aufruf zurückkehrt, Then ist der unterbrochene Lauf beendet; die Fortsetzungsregel nach
    AC-321 und AC-326 gilt für ihn nicht mehr. Die startende Kopie zeigt sofort den Wartezustand des neuen
    Starts mit den neu gestarteten Räumen, alle „offen“ (AC-166); das Ergebnis des unterbrochenen Laufs ist
    nicht mehr sichtbar.
  - When das Vacuum danach `cleaning` meldet (auch innerhalb des früheren Fensters), Then ist das ein
    Laufbeginn nach AC-145, keine Fortsetzung. Der neue Plan wird nach AC-317 zugeordnet; der Laufbeginn des
    unterbrochenen Laufs liegt vor P2 − 30 s und verhindert die Zuordnung nach AC-319 nicht. Der neue Lauf
    zeigt die neue Raumliste ohne Status aus dem alten Lauf.
  - When die Oberfläche danach neu geladen oder die Karte auf einem anderen Gerät geöffnet wird bzw. ein
    anderes Gerät den Vorgang live verfolgt, Then zeigt sie ab dem Laufbeginn ebenfalls den neuen Lauf mit
    dem neuen Plan, nicht eine Fortsetzung des alten (AC-332). **[Festgelegt]** Erkennungsmerkmal auf anderen
    Geräten ist der während der Unterbrechung neu geschriebene Plan; die Umsetzbarkeit klärt AF-7.
  - **[Grenze]** Schreibt der Start keinen Helfer (kein Helfer konfiguriert oder Schreiben fehlgeschlagen),
    kennen andere Geräte und das Replay den neuen Start nicht; sie zeigen ein `cleaning` innerhalb des Fensters
    als Fortsetzung des alten Laufs (AC-321), die startende Kopie den neuen Lauf ohne Plan (AC-166, AC-78).
  - Prüfbeispiel: Lauf mit Plan A (Räume 1, 2), `returning` → `docked` bei D; bei D + 120 s neuer Start aus
    der Karte mit Plan B (Raum 3); `cleaning` bei D + 200 s → ein neuer Lauf mit Plan B (Raum 3 „offen“, dann
    laufend), kein Ergebnis von Plan A; dasselbe live auf einem zweiten Gerät und nach Neuladen.

*Lauf-Ende über den Status-Sensor (Inkrement 21c; Grundlage: AC-Entwurf ADR 0010, Nachtrag G-6)*

- **AC-342 [Verbindlich, S-1; Definition des Heimfahrt-Status: Festgelegt]:** Given ein aktiver, nicht
  unterbrochener Lauf (mit oder ohne Plan), der Status-Sensor ist konfiguriert bzw. erkannt, und es liegt ein
  Heimfahrt-Status vor (während der laufenden Rückfahrt `returning` zuletzt `returning_home`). When das Vacuum
  danach `docked` meldet, Then endet der Lauf sofort, ohne Wiederaufnahmefenster und ohne Unterbrechung. Er wird
  als reguläres Ende bewertet (`returning` → `docked`: AC-71, AC-76, AC-153, AC-177), die Endzeit ist der
  Zeitpunkt dieses `docked` (AC-158/AC-159). `returning_home` allein, ohne folgendes `docked`, beendet den Lauf
  nicht. Prüfbeispiel (Daten des Nutzers, mit Status): … 24:53 `cleaning`/`segment_cleaning`; 37:37
  `returning`/`returning_home`; 38:31 `docked`/`washing_the_mop` → Ergebnis „Abgeschlossen“ (alle Planräume
  besucht) sofort ab 38:31 mit Endzeit 38:31. Die beiden Rückfahrten mit `going_to_wash_the_mop` (10:47,
  20:16) bleiben Unterbrechungen nach AC-321.
- **AC-343 [Verbindlich, S-1; Wertauswahl: Vorschlag, K-9]:** Given ein Lauf ist nach AC-342 beendet und das
  Vacuum meldet weiterhin `docked`. When der Status-Sensor `washing_the_mop` oder `emptying_the_bin` meldet
  (Nacharbeit), Then zeigt die Karte sofort das Ergebnis (Kennzeichnung, Zeilen, Endzeit) und zusätzlich einen
  kleinen Hinweis mit dem Text aus der Tabelle in AC-329 („Wäscht Mopp“ / „Leert Behälter“). When der
  Status-Sensor einen anderen Wert meldet oder das Vacuum `docked` verlässt, Then verschwindet der Hinweis; das
  Ergebnis bleibt. Der Hinweis ist reiner Text ohne Tippziel, gehört für Screenreader zum Ergebnis, ist keine
  Live-Ansage je Wechsel und wird bei `prefers-reduced-motion` nicht animiert. Ob bei `charging` „Lädt“ erscheint,
  ist offen (K-9); bis zur Klärung erscheint bei `charging` kein Hinweis.
- **AC-344 [Verbindlich, S-2; Dauer der Anzeige: Klärungsfrage K-8, Vorschlag]:** Given ein Lauf ist nach AC-342
  beendet und sein Ergebnis wird angezeigt. When das Vacuum danach wieder `cleaning` meldet (z. B. Fortsetzung
  aus der App, Nachladen mitten im Lauf), Then bleibt der Lauf beendet: Es gibt keine Fortsetzung, und das
  Ergebnis des beendeten Laufs bleibt unverändert stehen. Das `cleaning` ist ein Laufbeginn eines neuen Laufs;
  ihm wird kein Plan zugeordnet, sofern nicht ein neu geschriebener Plan nach AC-317 bis AC-319 passt.
  - **[Klärungsfrage K-8]** Ab wann ersetzt der neue Lauf ohne Plan das Ergebnis? **[Vorschlag]** Es gilt die
    bestehende Ausblende-Regel für Läufe ohne Plan (AC-154/AC-155) schon live: Der neue Lauf ohne Plan
    erscheint nicht im Auftragsbereich, und das Ergebnis bleibt stehen, bis ein Lauf mit Plan beginnt (AC-145)
    oder auf dem startenden Gerät ein Start-Aufruf zurückkehrt (AC-166). Alternativen: (b) der neue Lauf
    ersetzt das Ergebnis, sobald er endet; (c) der neue Lauf ersetzt es bei der ersten echten Raummeldung.
  - Prüfbeispiel: Ergebnis „Abgeschlossen“ nach AC-342 um E; bei E + 120 s `cleaning` ohne neuen Plan → das
    Ergebnis bleibt stehen (weitere Anzeige nach K-8), es gibt keine Fortsetzung.
- **AC-345 [Verbindlich, S-2; hebt A-3 für diesen Fall auf]:** Given eine Rückfahrt mit Heimfahrt-Status endet
  mit `docked` (AC-342). When der Lauf innerhalb von 360 s von außen (App, Taste, Automation) erneut gestartet
  wird, Then gilt AC-326 nicht: Es gibt keine Fortsetzung, es gilt AC-344. AC-326 gilt unverändert nur noch für
  Unterbrechungen ohne Heimfahrt-Status.
- **AC-346 [Vorschlag, vom Hauptgespräch gesetzt]:** Given ein aktiver Lauf kehrt zur Station zurück. When kein
  Status-Sensor konfiguriert bzw. erkannt ist, der Status-Sensor während der Rückfahrt zuletzt `unavailable`
  oder `unknown` meldete, er einen anderen Wert als `returning_home` meldete (z. B. `going_to_wash_the_mop` oder
  einen Wert eines anderen Modells) oder nach `returning_home` noch vor `docked` einen anderen lesbaren Wert
  meldete, Then liegt kein Heimfahrt-Status vor, und es gelten das Wiederaufnahmefenster und AC-321 bis AC-326
  unverändert. Meldet das Vacuum nach `returning_home` statt `docked` wieder `cleaning` (Rückfahrt abgebrochen),
  läuft der Lauf normal weiter; der Heimfahrt-Status gilt erst für eine neue Rückfahrt wieder.
- **AC-347 [Vorschlag, vom Hauptgespräch gesetzt]:** Given ein Lauf endete nach AC-342 und der Status-Sensor
  ist im HA-Verlauf aufgezeichnet. When die Oberfläche danach (auch während der Nacharbeit oder nach einem
  neuen Lauf ohne Plan nach AC-344) neu geladen oder die Karte auf einem anderen Gerät geöffnet wird, Then
  ermittelt sie das Ende aus dem Verlauf des Status-Sensors mit derselben Regel und zeigt nach Abschluss des
  Ladens dasselbe wie eine Kopie, die live zugesehen hat: dasselbe Ergebnis, dieselbe Endzeit, denselben
  Hinweis zur Nacharbeit (AC-343) und dieselbe Anzeige nach K-8. Fehlt der Status-Sensor im Verlauf, gilt der
  Rückfall nach AC-346; die Abweichung zu einer Kopie, die live zusah, ist dann eine [Grenze].
- **AC-348 [Vorschlag, vom Hauptgespräch gesetzt]:** Given Vacuum und Status-Sensor melden in derselben Sekunde
  (am geprüften Gerät der Normalfall). When `returning_home` denselben Zeitstempel hat wie der Wechsel nach
  `returning` oder wie der folgende Wechsel nach `docked`, Then gilt `returning_home` als während dieser Rückfahrt
  gemeldet, und es liegt ein Heimfahrt-Status vor. Live, Neuladen und zweites Gerät ergeben dasselbe Ergebnis,
  unabhängig davon, in welcher Reihenfolge die Meldungen derselben Sekunde eintreffen oder im Verlauf stehen
  (heute ordnet die Karte bei gleicher Zeit Vacuum vor Status, `run-controller.ts:54-59`).

## Randfälle & Fehlerverhalten

- **Lauf aus der Karte beendet, kurz danach Fremdstart:** neuer Lauf, keine Fortsetzung (AC-327). Andere Geräte
  können ihn innerhalb des Fensters als Fortsetzung sehen (Grenze A-5, AF-6), außer bei Heimfahrt-Status
  (AC-342, AC-345).
- **Lauf von außen beendet (App, Taste), kurz danach Fremdstart:** Mit Heimfahrt-Status keine Fortsetzung
  (AC-345, AC-344). Ohne Heimfahrt-Status innerhalb von 360 s eine Fortsetzung (A-3, AC-326), danach ein neuer
  Lauf ohne Plan (AC-319). Das alte Ergebnis verschwindet dann nach AC-145.
- **Nachladen mitten im Lauf:** Meldet das Gerät dabei `returning_home`, endet der Lauf beim Andocken (AC-342),
  und die Fortsetzung nach dem Laden ist ein neuer Lauf (AC-344). Ohne `returning_home` überschreitet Nachladen
  das Fenster in der Regel ebenfalls. Beides ist eine [Grenze] (README); welcher Wert gemeldet wird, prüft G-6 (h).
- **Neuer Start aus der Karte während einer Unterbrechung:** neuer Lauf mit neuem Plan (AC-341).
- **Verlauf nicht lesbar (AC-80):** Der Rückfall bleibt; eine Unterbrechung, die vor dem Laden begann, ist nicht
  erkennbar. Die Karte zeigt, was live feststellbar ist, ohne Fehlermeldung.
- **Recorder-Aufbewahrung kürzer als der Lauf:** wie AC-155, zweiter Punkt (keine Auftragsanzeige).
- **Mehr als drei Unterbrechungen, sehr lange Läufe:** keine Obergrenze für die Zahl der Fortsetzungen.
- **Ganz-Haus-Plan:** dieselben Regeln; das Ende nach AC-177/AC-178 wird nach dem Fenster bzw. nach AC-342
  bewertet.
- **Wäsche länger als 6 Minuten:** Der Lauf endet nach 360 s; ein späteres `cleaning` ist ein neuer Lauf ohne
  Plan. Das ist eine bekannte Grenze (G-6 misst die tatsächlichen Wäschedauern).
- **Karten mit und ohne Status-Sensor:** Mit Sensor erscheint das Ergebnis sofort, ohne Sensor erst nach dem
  Fenster (AC-346). Bewusst hingenommen.
- **Seite im Hintergrund:** Das Ende wird spätestens beim nächsten Rendern nach Ablauf des Fensters sichtbar.

## Nicht-funktionale Anforderungen

- **Performance:** Keine zusätzliche periodische Abfrage des Geräts oder von HA; der Ablauf des Fensters darf
  einen lokalen Zeitpunkt nutzen. Das Verlaufsfenster wächst höchstens um die Laufdauer. Der Status-Sensor ist
  bereits Teil der Verlaufsabfrage; keine zusätzliche Abfrage.
- **Datenschutz:** Keine zusätzlichen personenbezogenen Daten, keine Namen.
- **Wartbarkeit:** Fenster (360 s), Plan-Höchstalter (600 s) und der Heimfahrt-Statuswert `returning_home` sind
  benannte Konstanten. Zusatztexte stehen in der bestehenden Übersetzungstabelle; unbekannte Statuswerte ergeben
  „An der Station“, nie den Rohwert.
- **Barrierefreiheit:** AC-331, AC-343.
- **Konsistenz:** Live, Neuladen und zweites Gerät ergeben dieselbe Anzeige (AC-332, AC-347, AC-348), mit den
  Grenzen aus AC-327 und AC-341.

## UI-Anforderungen

- Der Zusatztext ist Sekundärtext im Auftragskopf bzw. neben der Laufkennzeichnung, zurückhaltend:
  Systemschrift, semantische HA-Variablen, keine Hex-Werte, Hell und Dunkel gleichwertig. Die genaue Platzierung
  und ob die Zeile Platz reserviert, legt der ui-designer fest, ohne die Höhe des Kopfes zwischen Laufen und
  Unterbrechung springen zu lassen.
- Der Hinweis zur Nacharbeit im Ergebnis (AC-343) nutzt dieselbe Gestaltung wie der Zusatztext und lässt die
  Höhe des Kopfes beim Erscheinen und Verschwinden nicht springen. Schnelle Wechsel (z. B. Waschen → Leeren →
  Laden binnen Sekunden) werden nicht einzeln eingeblendet oder angesagt.
- Kein neues Tippziel, keine Animation beim Wechsel (höchstens eine kurze Überblendung, entfällt bei
  `prefers-reduced-motion`).
- Zustände: laufend, unterbrochen mit Zusatz, Ergebnis (mit oder ohne Hinweis zur Nacharbeit) nach
  Heimfahrt-Status, Fensterablauf bzw. Beenden aus der Karte; Leer- und Fehlerzustände unverändert.

## Offene Punkte / Annahmen

Entscheidungen des Nutzers (2027-01-02):

- **F-1 [Entschieden: d]:** Der Plan gilt, solange seit dem Schreiben kein anderer Lauf begann, höchstens 600 s
  ab Plan-Zeitpunkt (AC-317 bis AC-320).
- **F-2 [Entschieden: a]:** `docked` + Wiederaufnahmefenster 6 Minuten; Ende erst nach dem Fenster sichtbar
  (AC-321 bis AC-324), außer bei Heimfahrt-Status (S-1).
- **F-3 [Entschieden: a]:** Lauf bleibt „läuft“ mit Zusatz, Raumliste unverändert (AC-328 bis AC-331).
- **F-4 [Entschieden: a]:** Ergebnis bis zum nächsten Start, ohne Ablauf, auch nach Neuladen und auf zweitem
  Gerät (AC-332, AC-333).
- **F-5 [Als Standard gesetzt vom Hauptgespräch, vom Nutzer nicht widersprochen]:** Läufe ohne Plan bleiben nach
  Neuladen ausgeblendet (AC-334).
- **A-4 [Entschieden]:** Stopp und „Zum Dock“ aus der Karte beenden den Lauf sofort, ohne
  Wiederaufnahmefenster (AC-327).
- **E-5 [Entschieden: „Neuer Lauf mit neuem Plan“]** (Lücke aus ADR 0010): Ein neuer Start aus der Karte
  während einer Unterbrechung beendet den unterbrochenen Lauf und beginnt einen neuen Lauf mit dem neuen Plan
  (AC-341).
- **S-1 [Entschieden: Ende beim folgenden `docked`; Ergebnis sofort plus Hinweis]:** Nach `returning_home` endet
  der Lauf beim folgenden `docked`, nicht schon bei `returning_home`. Während der Nacharbeit erscheint das
  Ergebnis sofort mit kleinem Hinweis aus der Tabelle in AC-329 (AC-342, AC-343). Umsetzung in Inkrement 21c.
- **S-2 [Entschieden: Option c]:** Meldet der Roboter nach einem Ende über `returning_home` wieder `cleaning`,
  bleibt der Lauf beendet und sein Ergebnis stehen; das folgende `cleaning` ist ein neuer Lauf ohne Plan
  (AC-344, AC-345). Damit ist A-3 für diesen Fall aufgehoben.
- **Release [Entschieden]:** gemeinsam mit der Spec „Laufmodus“ als v0.4.3.

Klärungsfragen (vor der Umsetzung des betroffenen Teils in 21c):

- **K-8:** Ab wann ersetzt der neue Lauf ohne Plan nach AC-344 das stehende Ergebnis? Vorschlag: bestehende
  Ausblende-Regel für Läufe ohne Plan (AC-154/155) auch live, das Ergebnis bleibt bis zum nächsten Lauf mit Plan
  bzw. eigenen Start. Alternativen: beim Ende des neuen Laufs; bei seiner ersten echten Raummeldung. Folge des
  Vorschlags: Ein von außen gestarteter Lauf ohne Plan ist in diesem Fall live nicht sichtbar.
- **K-9:** Soll der Hinweis zur Nacharbeit (AC-343) auch bei `charging` „Lädt“ zeigen? Der Nutzer nannte „Lädt“
  als Beispiel; `charging` hält aber bis zum nächsten Start an, der Hinweis stünde dann dauerhaft unter dem
  Ergebnis. Vorschlag: kein Hinweis bei `charging`.

Annahmen (vom Nutzer akzeptiert, sichtbar gehalten):

- **A-1:** Wiederholungen (z. B. 2x) sind keine eigene Runde; der Plan bleibt eine Menge von Räumen.
- **A-2:** Raumwechsel während einer Unterbrechung sind kein Raumbesuch (AC-330).
- **A-3 (eingeschränkt):** Ein Neustart von außen innerhalb des Fensters wird als Fortsetzung angezeigt
  (AC-326), nicht mehr nach einer Rückfahrt mit Heimfahrt-Status (AC-345, S-2).
- **A-5 [Grenze]:** Ohne geräteübergreifendes Signal sehen andere Kopien, andere Geräte und das Replay nach dem
  Neuladen ein Beenden aus der Karte erst beim nächsten beendenden Zustandswechsel des Roboters (z. B. `idle`,
  AC-338, oder Heimfahrt-Status, AC-342) bzw. spätestens nach dem Fenster (AC-327). Ein Fremdstart innerhalb des
  Fensters kann dort als Fortsetzung erscheinen, auf der beendenden Kopie als neuer Lauf.
- **A-6 (Gerätebeleg, ungeprüft für andere Modelle):** `returning_home` kennzeichnet die letzte Rückfahrt; belegt
  nur für ein Modell und eine Firmware (zwei Läufe, ADR 0010 Nachtrag G-6). Ob Nachladen mitten im Lauf oder
  „Zum Dock“ aus der App ebenfalls `returning_home` melden, ist unbelegt.

Vorschläge (nicht bestätigt; der Nutzer kann bei der Abnahme widersprechen): Endzeit = letztes `docked`
(AC-323); Fenster auch bei vollständig besuchter Raumliste (AC-325); Grenzwerte inklusiv (AC-335, AC-336);
`idle` ohne vorheriges `docked` beendet sofort (AC-338); Wortlaut der Zusatztexte de/en (AC-329). Vom
Hauptgespräch gesetzte Standards: Rückfall auf das Fenster ohne Status-Sensor bzw. bei anderen Werten (AC-346);
Replay und zweites Gerät mit derselben Regel aus dem Statusverlauf (AC-347); Zeitgleichheit innerhalb derselben
Sekunde (AC-348). Festgelegt, nicht bestätigt: Andere Geräte erkennen den neuen Start nach AC-341 am neu
geschriebenen Plan; Definition des Heimfahrt-Status (letzter lesbarer Wert während der Rückfahrt).

Architekturfragen (für den architect, ADR 0010 bzw. Nachtrag):

- **AF-2 Ereignis- und Phasenmodell des Lauf-Reducers:** Unterbrechung als eigener Zustand mit Frist
  (`nextDeadline`-Vertrag) statt Ende bei `docked` (heute `core/run-reducer.ts:424-426`, `finish` `:300-317`);
  Bewertung des Endes aus dem Wechsel zu Beginn der Unterbrechung; Vorwert-Frist ruht (`trackCleaning`
  `:400-410`); Raummeldungen während der Unterbrechung ignorieren (`onRoom` `:435-443`). Sichtbarkeit der
  Unterbrechung im `RunView` und Zusammenspiel mit dem Laufmodus (Laufmodus-Spec AC-292: Werte bei Laufbeginn,
  nicht bei Fortsetzung).
- **AF-3 Plan-Höchstalter und Sperre „früherer Start“:** `MAX_PLAN_AGE_SECONDS` 120 → 600 (`:173`,
  `buildPlan` `:269-270`); die Sperre `:271` und `last_start` dürfen eine Fortsetzung nicht als früheren Start
  werten; Verhältnis zur Startfrist (`START_MAX_SECONDS` `:133`, `launchDeadline` `:166-170`).
- **AF-4 Plan-Verwerfung über Status `cleaning`** (`onStatus` `:469-473`, F-8): Abgrenzung zwischen Fremdstart
  einer Ganz-Reinigung und Statusmeldung beim Weiterreinigen (AC-340, G-6).
- **AF-5 Persistenz des Ergebnisses ohne Plan-Verlust:** Replay und Ausblendregel (`run-controller.ts:471-512`,
  `hidesReplayedResult`) müssen Fortsetzungen identisch zum Live-Pfad ergeben; Verlaufsfenster (`windowStart`
  `:450-456`) muss den ganzen Lauf inklusive Unterbrechungen abdecken; Fristablauf beim Laden (`:489-492`).
- **AF-6 Woher weiß ein Replay oder ein zweites Gerät vom Beenden aus der Karte?** Der Verlauf enthält nur
  Zustände, nicht die Karten-Aktion. Der Start hat ein vergleichbares Sitzungsereignis (eigener Start, nicht im
  Verlauf). Zu klären: Reicht die Grenze A-5, oder braucht es ein geräteübergreifendes Signal (z. B. im
  Auftrags-Helfer; berührt das Helfer-Format und das Nicht-Ziel oben)? Ohne Signal muss AC-327 auf die
  beendende Kopie in der laufenden Sitzung beschränkt bleiben.
- **AF-7 Neuer Start während einer Unterbrechung auf anderen Geräten und im Replay (AC-341):** Das startende
  Gerät kennt seinen Start-Aufruf (`launch`, `onLaunch` `core/run-reducer.ts:345-366` ignoriert ihn heute
  während eines aktiven Laufs, `:346`). Andere Geräte und das Replay sehen nur einen neuen Plan im Helfer
  während der Unterbrechung. Zu klären: ob ein Plan mit Plan-Zeitpunkt nach dem Beginn der Unterbrechung den
  unterbrochenen Lauf beenden darf, ohne dass der Nachlauf eines späten Plans (AC-141, `adoptLatePlan`
  `:483-498`) oder ein bloßes Neuschreiben ohne Start fälschlich einen neuen Lauf auslöst.
- **AF-8 Heimfahrt-Status und stehendes Ergebnis (AC-342 bis AC-348, 21c):** Laufflag aus `onStatus`
  (`:463-474`) während `returning`, zurückgesetzt durch `cleaning` oder einen anderen lesbaren Status vor
  `docked` (ADR 0010, Nachtrag G-6, Mechanismus `end_requested` aus AF-6). Reihenfolge gleicher Zeitstempel
  (`run-controller.ts:54-59`, AC-348). Nach K-8: Das Ergebnis eines beendeten Laufs muss einen folgenden Lauf
  ohne Plan live und im Replay überdauern; heute ersetzt jeder Laufbeginn den Lauf (`startRun` `:323-342`), und
  das Replay verwirft einen ausgeblendeten Lauf ohne Plan samt Vorgänger (`run-controller.ts:494-504`), sodass
  nach dem Neuladen nichts stünde.

- **G-6 (Gerätetest-Gate, teilweise geprüft, ADR 0010 Nachtrag):** Am Referenzgerät bzw. aus dem Verlauf des
  Status-Sensors des Nutzers zu prüfen: (a) ein Lauf mit mindestens 2 Zwischenwäschen (geprüft, positiv);
  (b) eine Vorwäsche über 2 Minuten (geprüft, positiv); (c) Neuladen nach dem Ende: dasselbe Ergebnis wie live
  (AC-333, AC-347); (d) zweites Gerät während einer Unterbrechung, während der Nacharbeit und nach dem Ende
  (AC-332, AC-343, AC-347); (e) ob Nachladen mitten im Lauf vorkommt und wie lange es dauert; (f) Stopp und
  „Zum Dock“ aus der Karte: welche Zustände und Statuswerte folgen, und was zeigt ein zweites Gerät (AC-327,
  A-5); (g) Endzeit gegenüber `last_clean_end` (AC-323). **Ergänzt für 21c:** (h) Nachladen mitten im Lauf:
  meldet der Status-Sensor dabei `returning_home` oder einen anderen Wert (AC-344, A-6); (i) „Zum Dock“ aus der
  App mitten im Lauf und Fortsetzung aus der App innerhalb von 6 Minuten: Statuswert der Rückfahrt und Anzeige
  (AC-345); (j) dieselben Fälle nach Neuladen und auf einem zweiten Gerät (AC-347). Der Nutzer kann dafür den
  Verlauf seines Status-Sensors liefern (ohne Namen). Fällt G-6 anders aus, werden AC-327, AC-329, AC-335,
  AC-340 bzw. AC-342 bis AC-345 nachgezogen.
- **Risiken:** (1) Ein Fenster von 6 Minuten verzögert die Ergebnisanzeige ohne Heimfahrt-Status um bis zu
  6 Minuten. (2) Meldet ein Gerät `returning_home` auch beim Nachladen oder zur Zwischenwäsche, endet der Lauf zu
  früh; die Fortsetzung wird ein Lauf ohne Plan (gemildert durch S-2: Das Ergebnis bleibt stehen, zeigt aber nur
  den Teil vor dem Nachladen). (3) Karten mit und ohne Status-Sensor zeigen das Ende unterschiedlich früh.

## Übersicht der Änderungen an bestehenden AC

| Art | AC | Änderung |
|---|---|---|
| Ändert sich | AC-78 | Plan-Höchstalter 600 s statt 120 s (AC-317, AC-318, AC-336) |
| Ändert sich | AC-76, AC-153, AC-177, AC-178 | `docked` beendet den Lauf erst nach dem Wiederaufnahmefenster (AC-322), außer nach Heimfahrt-Status (AC-342), Beenden aus der Karte (AC-327) oder neuem Start aus der Karte (AC-341) |
| Ändert sich | AC-142, AC-145 | `docked` → `cleaning` in einer Unterbrechung ist kein Laufbeginn (AC-321), außer nach neuem Start aus der Karte (AC-341); ein Laufbeginn ohne Plan nach AC-344 ersetzt das Ergebnis je nach K-8 nicht sofort |
| Ändert sich | AC-166 | gilt auch während einer Unterbrechung: der Start beendet den unterbrochenen Lauf (AC-341) |
| Präzisiert | AC-155, AC-67 | gilt auch für Läufe mit Unterbrechungen und für das Ende über den Heimfahrt-Status (AC-332, AC-333, AC-347); Grenzen nach AC-327 und AC-341 |
| Präzisiert | AC-158 | Endzeit = letztes `docked` (AC-323, Vorschlag; AC-342) |
| Präzisiert (intern) | AC-321, AC-322, AC-325 | gelten nicht nach Heimfahrt-Status (AC-342) bzw. nach neuem Start aus der Karte (AC-341) |
| Ändert sich (intern) | AC-326 (A-3) | aufgehoben für Rückfahrten mit Heimfahrt-Status: keine Fortsetzung, stattdessen AC-344 (AC-345) |
| Ändert sich (intern) | AC-331 | Hinweis zur Nacharbeit im Ergebnis zulässig (AC-343) |
| Unverändert | AC-154/155 für Läufe ohne Plan | ausgeblendet nach Neuladen (AC-334); live je nach K-8 (AC-344) |
| Neu | AC-317 bis AC-348 | diese Spec (AC-342 bis AC-348: Inkrement 21c) |
| Abhängig | Laufmodus-Spec AC-297 | stützt sich auf AC-333 und AC-347 |
