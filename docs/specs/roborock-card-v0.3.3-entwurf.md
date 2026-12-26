# Spec (Änderung): Roborock-Karte v0.3.3 – Auftragsliste bei „Start“ ohne Raumauswahl („Ganzes Haus“)

- **Status:** Entwurf. Die Entscheidungen OE-1 bis OE-5 hat der Nutzer am 2026-12-24 getroffen, die
  Längengrenze und den README-Hinweis am 2026-12-25. Die AC zum Laufende (AC-177 bis AC-179) bleiben
  **vorläufig**, bis der Gerätetest vorliegt (Gate G-1).
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card.md`, Stand v0.3.2)
- **Datum:** 2026-12-24 (ergänzt 2026-12-25)
- **Bezug:** `docs/specs/roborock-card.md` (AC-14, AC-64 bis AC-78, AC-116, AC-119, AC-127, AC-143 bis
  AC-166, Abschnitt „Änderungen v0.3.2“), Vorlage `docs/specs/roborock-card-v0.3.2-entwurf.md`, ADR 0006
  (N-3 Auftrags-Codec Format 1)

Kennzeichnung in diesem Dokument:

- **[Verbindlich]** = Entscheidung des Nutzers, nicht mehr zur Diskussion.
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird
  (steht unter „Offene Punkte / Annahmen“, solange der Nutzer es nicht ausdrücklich bestätigt).
- **[Vorgemerkt]** = vom Nutzer „wie empfohlen“ vorgemerkt (2026-12-25), aber noch nicht ausdrücklich
  bestätigt.
- **[Gate G-1]** = hängt vom Gerätetest ab. Wird erst danach endgültig formuliert und umgesetzt.

## Problem

Bis v0.3.2 ist „Start“ ohne Raumauswahl (ganzes Haus, `vacuum.start`) für die Auftragsanzeige ein
Blindflug. Die Karte schreibt keinen Auftrag in den Helfer. Sie zeigt keine Raumliste, sondern nur den
Rückfall: aktiver Raum, „Auftrag nicht bekannt“ (AC-77), am Ende „Lauf beendet“ (AC-153). Bei der
häufigsten Art zu reinigen sieht also niemand, welche Räume schon fertig sind und welche noch fehlen.
Das gilt auch nach „Ganze Reinigung starten“ im Dialog nach Stopp (AC-119).

Bekannte Grenzen der Datenlage (aus v0.3.2, Gerätetest 2026-12-23):

- „Aktueller Raum“ ist eine Stichprobe im Takt der Kartenabrufe (ca. 34–42 s). Kurz gereinigte Räume
  können ungemeldet bleiben, obwohl sie gereinigt wurden.
- Der Roboter folgt der Raum-Reihenfolge, die in der App gespeichert ist. Die Karte kennt diese
  Reihenfolge nicht.
- Bei einer Reinigung des ganzen Hauses werden nicht zwingend alle Räume gereinigt (Sperrzonen, in der
  App ausgeschlossene Räume, unerreichbare Räume). Die Karte erfährt davon nichts.

## Nutzer & Kontext

Wie in `roborock-card.md`: Haushaltsmitglieder auf Handy, Wandtablet und Desktop. Die Anzeige wird oft
nebenbei angesehen, oft auf einem anderen Gerät als dem, auf dem gestartet wurde. „Start“ ohne Auswahl ist
der typische Alltagsstart („einmal alles“).

## Ziel & Erfolgskriterien

- **[Verbindlich]** Löst der Nutzer in der Karte „Start“ ohne Raumauswahl aus, zeigt die Auftragsliste
  alle Räume der gewählten Karte. Die Räume sind am Anfang „offen“, der Plan ist als „Ganzes Haus“
  gekennzeichnet. Auf allen Geräten ist die Anzeige gleich (sofern ein Helfer konfiguriert ist).
- **[Verbindlich]** Die Zeilen sind sortiert wie in AC-150: läuft, dann offen, dann erledigt, innerhalb
  jeder Gruppe in Raumlisten-Reihenfolge. Die Karte behauptet keine Reihenfolge des Roboters.
- **[Verbindlich]** Läufe, die von außen gestartet werden (App, Taste am Gerät, Automation), bleiben ohne
  Plan, wie in v0.3.2.
- **[Verbindlich, Gate G-1]** Ein regulär beendeter Ganz-Haus-Lauf heißt „Lauf beendet“. Besuchte Räume
  sind „erledigt“. Nie gemeldete Räume erscheinen neutral als „nicht gemeldet“ und nie als Fehler oder
  „Abgebrochen“.
- Messbar: Diese Ereignisfolge lässt sich im Test nachstellen. Start ohne Auswahl mit Raumliste
  A, B, C, D, dann „Roboter startet …“ mit 4 Zeilen „offen“ und „0 von 4 erledigt“, dann die Meldungen C
  und A, dann die Reihenfolge A (läuft), B, D (offen), C (erledigt). Eine zweite Karte, die während des
  Laufs geöffnet wird, zeigt dieselben Zeilen.

## Umfang

## **Enthalten (v0.3.3):**

- Plan beim Start ohne Auswahl über die Karte (Starttaste und „Ganze Reinigung starten“ im Dialog nach
  AC-119): Auftrag mit allen Räumen der gewählten Karte in den Helfer, Start über den Laufverwalter,
  Wartezustand.
- Kennzeichnung „Ganzes Haus“ in der Auftragsanzeige (de/en), auch auf anderen Geräten und nach Neuladen.
- Sortierung wie AC-150. Längengrenze des Helfers wie AC-64, mit der bestehenden Grenzermittlung. Fehler
  beim Schreiben wie AC-66.
- README-Hinweis zur Länge des Helfers (AC-180).
- Ergebnis am Laufende für Ganz-Haus-Läufe, vorläufig, Gate G-1.

## **Ausdrücklich nicht enthalten:**

- Wiederholungen oder Modus je Raum (Backlog v0.4). Der Ganz-Haus-Plan trägt die Wiederholung 1 und den
  Standardmodus nach AC-116 wie bisher.
- Die Reihenfolge der App lesen, nachbilden oder in der Config pflegen (OE-3).
- In der Config Räume ausschließen, die beim ganzen Haus nicht erwartet werden (OE-2 Option C; Backlog,
  falls der Gerätetest dauerhaft ausgelassene Räume zeigt).
- Pläne für Läufe, die von außen gestartet werden. Keine Annahme „jeder Lauf ohne Plan ist ganzes Haus“
  (OE-4).
- „Fortsetzen“ aus `paused`: Es entsteht kein neuer Plan, der laufende Plan gilt weiter (wie bisher).
- Sperrzonen oder Ausschlüsse aus der App erkennen.
- Eine neue Regel zur Ermittlung der Längengrenze. Die bestehende gilt unverändert.

## Daten & Schnittstellen

| Bereich | Festlegung |
|---|---|
| Räume des Plans | Alle Räume der Raumliste der in der Karte gewählten Karte zum Zeitpunkt des Auslösens (dieselben wie die Raum-Chips), ohne Duplikate. |
| Auftrag (geteilt) | Text-Helfer wie bisher. Der Plan muss für andere Geräte und nach Neuladen als „Ganzes Haus“ erkennbar sein. Ob das Format 1 dafür ausreicht oder erweitert wird, entscheidet das ADR. Bestehende Inhalte in Format 1 bleiben gültig (AC-143). |
| Längengrenze | Unverändert gegenüber v0.3.2: Die Grenze ist das Attribut `max` des Helfers, höchstens 255 Zeichen. Fehlt `max`, gilt 100. Bei einem Auftrag von ca. 17 + 3 × n Zeichen (zweistellige IDs) reicht das bei `max` = 255 für rund 79 Räume, ohne `max` für rund 27 Räume. Reicht die Grenze nicht, gilt AC-64. |
| Start | `vacuum.start` wie bisher, mit Standardmodus nach AC-116. Den Plan schreibt die Karte vor bzw. während des Starts, wie in AC-65. |
| Ergebnis nach Neuladen | Wie AC-155. Quelle ist der Ganz-Haus-Plan im Helfer plus der Verlauf. |

## Akzeptanzkriterien

Neu sind AC-167 bis AC-180. AC-167 bis AC-176 und AC-180 hängen nicht vom Gerätetest ab. AC-177 bis
AC-179 sind vorläufig (Gate G-1). Die Änderungen an bestehenden AC stehen in der Übersicht am Ende.

*Plan-Start ohne Auswahl*

- **AC-167:** Given ein Auftrags-Helfer ist konfiguriert, die Raumliste der gewählten Karte ist geladen
  (n ≥ 1 Räume), keine Räume sind gewählt und das Vacuum ist `docked` oder `idle`. When der Nutzer
  „Start“ auslöst. Then setzt die Karte den Standardmodus nach AC-113/AC-116 und schreibt einen Auftrag mit
  allen n Räumen dieser Karte, gekennzeichnet als „Ganzes Haus“, mit Startzeitpunkt und Wiederholung 1 in
  den Helfer. Danach ruft sie `vacuum.start` genau einmal auf (AC-14 gilt). Die IDs stehen aufsteigend und
  ohne Duplikate (AC-143).
- **AC-168 [Vorgemerkt]:** Given die Bedingungen von AC-167, aber ohne konfigurierten Auftrags-Helfer. When
  der Nutzer „Start“ auslöst. Then startet die Reinigung wie in AC-116. Nur das startende Gerät zeigt bis
  zum Laufbeginn bzw. bis zum Ende der Startfrist (AC-166) den Wartezustand mit allen n Räumen „offen“ und
  der Kennzeichnung „Ganzes Haus“. Andere Geräte zeigen den Rückfall nach AC-77 (analog AC-166; siehe
  A-2).
- **AC-169:** Given der Nutzer löst „Start“ ohne Auswahl aus und der Start-Aufruf kehrt erfolgreich
  zurück. When die Karte angezeigt wird. Then gilt AC-166 sinngemäß: Ein altes Ergebnis verschwindet
  sofort. Die Karte zeigt den Wartezustand nach AC-147 mit „Roboter startet …“, allen n Räumen als „offen“,
  „0 von n erledigt“ und der Kennzeichnung „Ganzes Haus“. Bleibt der Laufbeginn innerhalb der Startfrist
  (90 s) aus, gilt AC-166 (keine zusätzliche Fehlermeldung über AC-90 hinaus). Scheitert der Aufruf, bleibt
  die vorherige Anzeige unverändert, und die Fehlermeldung erscheint wie bisher.
- **AC-170:** Given im Dialog nach Stopp (AC-119) wählt der Nutzer „Ganze Reinigung starten“. When der
  Start erfolgt. Then gelten AC-167 bis AC-169 wie für die Starttaste. Der folgende Lauf zeigt den
  Ganz-Haus-Plan und nicht mehr den Rückfall.
- **AC-171:** Given ein Startversuch ohne Auswahl wird nach AC-127 abgebrochen (Roboter nicht bereit) oder
  das Setzen des Modus scheitert nach AC-114. When die Karte danach angezeigt wird. Then wurde kein neuer
  Auftrag in den Helfer geschrieben bzw. der geschriebene Auftrag führt zu keiner Anzeige (es gibt keinen
  passenden Laufbeginn nach AC-78). Die vorherige Anzeige bleibt erhalten.
- **AC-172 [Vorgemerkt]:** Given die Raumliste der gewählten Karte ist nicht geladen, leer oder ihr Laden
  ist gescheitert (AC-90). When der Nutzer „Start“ ohne Auswahl auslöst. Then startet die Reinigung wie in
  AC-116. Die Karte schreibt keinen Auftrag und zeigt den Rückfall nach AC-77/AC-147 („Auftrag nicht
  bekannt“, keine Raumliste). Es gibt keine zusätzliche Fehlermeldung (siehe A-5).

*Anzeige und Teilen*

- **AC-173:** Given ein Lauf, dem ein Ganz-Haus-Plan nach AC-78 zugeordnet ist (auf dem startenden Gerät,
  auf einem anderen Gerät oder nach Neuladen). When die Auftragsanzeige angezeigt wird. Then trägt sie die
  sichtbare Kennzeichnung „Ganzes Haus“ (en: „Whole home“; Feinschliff durch den ui-designer). Die
  Kennzeichnung steht auch im zugänglichen Namen bzw. in der Überschrift der Liste. Die Zeilen und
  „x von n erledigt“ verhalten sich während des Laufs wie bei einem Raumplan (AC-68 bis AC-70, AC-73 bis
  AC-75, AC-146, AC-150 bis AC-152, AC-164, AC-165). Für Neuladen und zweite Geräte gelten AC-67 und
  AC-148. Ein Raumplan trägt diese Kennzeichnung nie, auch nicht, wenn alle Räume gewählt sind (OE-6).
- **AC-174:** Given ein Ganz-Haus-Plan mit Raumliste A, B, C, D. When nacheinander echte Raummeldungen für C
  und A eintreffen. Then lautet die Zeilenreihenfolge A (läuft), B, D (offen), C (erledigt), und „1 von 4
  erledigt“ wird angezeigt. Es gibt keine Nummern und keinen Text, der eine Reihenfolge behauptet (AC-144,
  AC-151).
- **AC-175:** Die Längengrenze ist das Attribut `max` des Helfers, höchstens 255 Zeichen. Fehlt `max`,
  gilt 100 (bestehende Regel, keine neue Logik).
  - Given ein Helfer mit `max` = 255 und eine Raumliste, deren Ganz-Haus-Auftrag zwischen 101 und 255
    Zeichen lang ist (z. B. 30 Räume). When der Nutzer „Start“ ohne Auswahl auslöst. Then schreibt die
    Karte den Auftrag, und es erscheint kein Hinweis „Helfer zu kurz“.
  - Given ein Helfer ohne Attribut `max` und dieselbe Raumliste. When der Nutzer „Start“ ohne Auswahl
    auslöst. Then gilt AC-64: Die Reinigung startet trotzdem, der Hinweis „Auftrag kann nicht geteilt
    werden (Helfer zu kurz)“ erscheint, und die Anzeige ist dieselbe wie ohne Helfer (AC-168).
  - Scheitert das Schreiben aus einem anderen Grund, gilt AC-66 entsprechend.
- **AC-176:** Given ein Lauf wurde von außen gestartet (App, Taste am Gerät, Automation) oder mit
  „Fortsetzen“ aus `paused` fortgesetzt. When die Karte angezeigt wird. Then gilt unverändert
  AC-77/AC-78/AC-153 (ohne neuen Plan) bzw. der laufende Plan gilt weiter. Die Karte nimmt nie von sich aus
  einen Ganz-Haus-Plan an.

*Dokumentation*

- **AC-180:** Given die Version v0.3.3 wird veröffentlicht. When ein Nutzer in `cards/roborock/README.md`
  den Abschnitt zum Auftrags-Helfer liest. Then steht dort (de, bei englischer README auch en): Die
  maximale Länge des Text-Helfers muss auf 255 Zeichen eingestellt werden, sonst gilt die HA-Standardlänge
  von 100 Zeichen. Das betrifft vor allem Aufträge für das ganze Haus mit vielen Räumen (bei 100 Zeichen
  rund 27 Räume, bei 255 rund 79). Ist der Helfer zu kurz, startet die Reinigung trotzdem, aber der
  Auftrag wird nicht geteilt.
- **AC-181 (v0.3.4, Befund Gerätetest 2026-12-26):** Given der Nutzer löst die Taste „Start“ aus (auch
  mit Ganz-Haus-Plan; der Raumstart über „Räume reinigen“ läuft nicht über den `ActionRunner` und kennt
  keinen Rückmeldungs-Hinweis) und der Roboter wechselt erst nach mehr als 20 s, aber innerhalb von 90 s in einen anderen
  Zustand (gemessen: 33 s). When die Karte auf die Zustandsänderung wartet. Then erscheint vor Ablauf
  der 90 s kein Hinweis „Keine Rückmeldung vom Gerät“ (AC-90); der Wartezustand „Roboter startet …“ bleibt.
  Bleibt die Zustandsänderung 90 s aus, gilt AC-90 wie bisher. Die Frist der übrigen Befehle (Pause, Stopp,
  Zum Dock, Kartenwahl) bleibt bei 20 s. Die 90 s sind eine benannte Konstante und entsprechen der
  Startfrist aus AC-166.

*Ergebnis am Laufende (vorläufig, Gate G-1)*

- **AC-177 [G-1 erledigt, 2026-12-26]:** Given ein Lauf mit Ganz-Haus-Plan endet über `returning` →
  `docked`. When die Karte angezeigt wird. Then gilt: Wurden alle Räume des Plans gemeldet, bleibt es beim
  bisherigen Ergebnis „Abgeschlossen“ (AC-76, im Gerätetest so gesehen: 7 von 7 erledigt). Wurde mindestens
  ein Raum nie gemeldet, lautet das Ergebnis „Lauf beendet“ (en: „Run ended“) mit der Kennzeichnung
  „Ganzes Haus“ und der Endzeit nach AC-158. Jeder besuchte Raum ist „erledigt“, auch der zuletzt
  laufende. Jeder nie gemeldete Raum hat den neutralen Status „nicht gemeldet“ (en: „not reported“). Das
  Ergebnis „Lauf beendet“ ist nie „Abgebrochen“ und zeigt keine Fehlerfarbe und kein Fehlersymbol.
  *(Gerätetest 2026-12-26: Der Sensor meldete alle 7 Räume, teils mehrfach. Der Fall „nie gemeldet“ kam
  nicht vor und ist nur durch Unit-Tests abgedeckt.)*
- **AC-178 [G-1 erledigt]:** Given ein Lauf mit Ganz-Haus-Plan endet anders (Stopp mit `idle`, `paused` →
  `docked`, `paused` → `idle`, `docked` ohne vorheriges `returning`). When die Karte angezeigt wird. Then
  lautet das Ergebnis „Abgebrochen“ wie bei AC-76. Besuchte Räume, die verlassen wurden, sind „erledigt“,
  der zuletzt laufende Raum bleibt „offen“, nie besuchte Räume bleiben „offen“ (entschieden: „offen“, nicht
  „nicht gemeldet“, weil der Lauf nicht regulär endete). Als regulär (AC-177) gelten auch „Zum Dock“ mitten
  im Lauf, `paused` → `returning` → `docked` und `unavailable` zwischen `returning` und `docked` (AC-142).
- **AC-179 [G-1 erledigt]:** Given ein Ergebnis nach AC-177/AC-178. When es angezeigt wird. Then stehen die
  Zeilen in dieser Reihenfolge: erledigt, dann offen bzw. nicht gemeldet, innerhalb jeder Gruppe in
  Raumlisten-Reihenfolge. Jeder Status ist zusätzlich zur Farbe durch Text bzw. Symbol unterscheidbar
  (AC-86). „Nicht gemeldet“ wird angesagt als „<Raum>, nicht gemeldet“. Das Ergebnis bleibt nach AC-154
  sichtbar und wird nach Neuladen bzw. auf anderen Geräten nach AC-155 gleich angezeigt.

## Randfälle & Fehlerverhalten

- Kartenwechsel: Der Plan gilt für die Karte, die beim Auslösen gewählt ist. Während des Laufs ist der
  Kartenwechsel gesperrt (AC-29). Wechselt der Nutzer die Karte zwischen dem Auslösen und dem Laufbeginn,
  gilt AC-78 (Plan einer anderen Karte, daher Rückfall).
- Wechselt die gewählte Karte in der Karte nicht die aktive Karte des Roboters (z. B. weil sie in der App
  umgestellt wurde), meldet der Sensor Räume, die nicht im Plan stehen. Dann gilt AC-74 („unterwegs“).
  Das ist eine bekannte Grenze, siehe Annahme A-3.
- Ein Raum wird zweimal gemeldet: AC-75 gilt (wieder „läuft“).
- Die Raumliste enthält einen Raum, den der Roboter nicht kennt: Bei `vacuum.start` gibt es keinen Fehler
  (anders als AC-117). Der Raum bleibt bis zum Ende „offen“ bzw. „nicht gemeldet“.
- Eine Karte mit nur einem Raum: Der Plan hat n = 1. Kennzeichnung und Verhalten bleiben gleich.
- Der Nutzer wählt alle Räume einzeln und startet mit „Räume reinigen“: Das ist ein Raumplan (AC-65,
  AC-76) und kein Ganz-Haus-Plan (OE-6).
- Ein Helfer mit `max` über 255: Es gilt 255 (bestehende Regel, AC-175).

## Nicht-funktionale Anforderungen

- Keine zusätzlichen Abrufe beim Gerät oder bei HA über das bisherige Maß hinaus. Die Raumliste ist beim
  Start ohnehin geladen.
- Barrierefreiheit wie in v0.3.2 (AC-86, AC-87, AC-152). Die Kennzeichnung „Ganzes Haus“ wird nicht als
  Live-Region angesagt.
- Rückwärtskompatibel: Helferinhalte von v0.3.0 bis v0.3.2 bleiben gültig. Eine ältere Kartenversion auf
  einem anderen Gerät darf an einem Ganz-Haus-Auftrag nicht abstürzen (AC-79).

## UI-Anforderungen

- Die Kennzeichnung „Ganzes Haus“ ist zurückhaltend und gehört zum Kopf der Auftragsanzeige, nicht zu
  jeder Zeile. Sie ist im Hell- und Dunkelmodus gleichwertig lesbar. Den Feinschliff macht der ui-designer
  nach der Gestaltungsvorgabe v0.3.
- Bei vielen Räumen (z. B. 15) bleibt die Liste ohne horizontales Scrollen (AC-84). In der kleinsten
  Größe gilt AC-85.
- „Nicht gemeldet“ (Gate G-1) bekommt ein neutrales Symbol: kein Häkchen, kein Warnsymbol, keine
  Fehlerfarbe.

## Übersicht: Ändert sich / Bleibt / Neu

| Kategorie | AC | Kurzbeschreibung |
|---|---|---|
| **Ändert sich** | AC-65 | gilt auch für den Start ohne Auswahl (Ganz-Haus-Auftrag, AC-167) |
| **Ändert sich** | AC-77 | Start ohne Auswahl über die Karte ist kein Fall für den Rückfall mehr (außer AC-168, AC-172, AC-175) |
| **Ändert sich** | AC-116 | Zwischen dem Moduswechsel und `vacuum.start` schreibt die Karte den Auftrag (AC-167) |
| **Ändert sich** | AC-119 | Satz „Nach ‚Ganze Reinigung starten‘ … Rückfall nach AC-77“ wird durch AC-170 ersetzt |
| **Ändert sich** | AC-147 | Wartezustand mit Ganz-Haus-Plan zeigt alle Räume „offen“ und die Kennzeichnung (AC-169) |
| **Ändert sich** | AC-166 | gilt auch für den Start ohne Auswahl (AC-169) |
| **Ändert sich (Gate G-1)** | AC-76, AC-86 | Ende eines Ganz-Haus-Laufs nach AC-177/AC-178; neuer Status „nicht gemeldet“ |
| **Bleibt** | AC-14, AC-64, AC-66, AC-78, AC-127, AC-143, AC-144, AC-150 bis AC-155, AC-153 (für Läufe ohne Plan) | Verhalten unverändert, gilt sinngemäß auch für Ganz-Haus-Pläne; AC-64 mit der bestehenden Grenzermittlung (AC-175) |
| **Neu** | AC-167 bis AC-181 | Plan-Start ohne Auswahl, Kennzeichnung, Sortierung, Längengrenze, Fremdstarts, README, Laufende (G-1 am 2026-12-26 erledigt), Startfrist 90 s (AC-181, v0.3.4) |
| **Entfällt** | – | kein AC entfällt vollständig |

## Gate G-1: Gerätetest „Start ohne Auswahl“ (Nutzer, in den nächsten Tagen)

Ablauf: einmal „Start“ ohne Auswahl mit dem Referenzgerät, dazu Verlauf von „Aktueller Raum“, Vacuum-Status
und Reinigungsprotokoll. Zu beantworten:

1. Welche Räume meldet der Sensor? Fehlen Räume, die tatsächlich gereinigt wurden (zu kurz für die
   Stichprobe)?
2. Werden Räume grundsätzlich nicht gereinigt (Sperrzonen, App-Ausschluss)? Wenn ja: bei jedem Lauf
   dieselben? (Entscheidet über das Backlog-Thema „Räume ausschließen“.)
3. Welche Reihenfolge hat der Roboter (App-Reihenfolge)? Kommt der Dock-Raum zuerst (Vorwert-Frist,
   AC-164)?
4. Laufende: Bleibt das Ende über `returning` → `docked` wie gemessen? Wird der zuletzt gereinigte Raum vor
   `returning` noch gemeldet?
5. Gibt es Meldungen von Bereichen ohne Raum bzw. von Fluren, die nicht in der Raumliste stehen
   („unterwegs“)?

Erst danach werden AC-177 bis AC-179 endgültig formuliert. Ebenso die Frage, ob bei vollständiger
Meldung aller Räume „Abgeschlossen“ statt „Lauf beendet“ erscheinen darf. AC-167 bis AC-176 und AC-180
hängen nicht vom Gerätetest ab und können vorher umgesetzt werden.

## Offene Punkte / Annahmen

Entscheidungen des Nutzers: OE-1 B (Laufende neutral, „nicht gemeldet“, Gate G-1), OE-2 A (alle Räume,
Kennzeichnung „Ganzes Haus“), OE-3 A (Raumlisten-Reihenfolge nach AC-150), OE-4 A (Starts von außen ohne
Plan), OE-5 A (Spec jetzt, Laufende per Gate), alle am 2026-12-24. Am 2026-12-25 dazu: Längengrenze aus
dem Attribut `max` (AC-175) und README-Hinweis (AC-180).

- **A-1 [G-1 erledigt, 2026-12-26]:** Wortlaut „Lauf beendet“ / „nicht gemeldet“ und Behandlung des zuletzt
  laufenden Raums am Ende (AC-177 bis AC-179) gelten endgültig; der Fall „nie gemeldet“ ist am Gerät nicht
  beobachtet worden (alle 7 Räume wurden gemeldet) und nur durch Unit-Tests abgedeckt.
- **A-2 [Vorgemerkt]:** Ohne Helfer zeigt nur das startende Gerät den Ganz-Haus-Wartezustand, analog
  AC-166 (AC-168). Andere Geräte zeigen den Rückfall.
- **A-3 [Festgelegt]:** Die in der Karte gewählte Karte entspricht der aktiven Karte des Roboters. Eine
  Abweichung wird nicht erkannt (Randfall „unterwegs“).
- **A-4 [Festgelegt]:** Wiederholung 1 und Standardmodus nach AC-116. Wiederholungen bzw. Modus je Raum
  bleiben im Backlog v0.4.
- **A-5 [Vorgemerkt]:** Ist die Raumliste beim Auslösen nicht geladen, startet die Karte ohne Plan
  (AC-172), statt zu warten oder den Start zu sperren.
- **A-6 [Verbindlich, 2026-12-25]:** Für die Längengrenze gilt die bestehende Regel (Attribut `max` des
  Helfers, höchstens 255, ohne `max` gilt 100). Es kommt keine neue Logik dazu. Tests prüfen beide Fälle
  (AC-175). Die README nennt die Einstellung (AC-180).
- **OE-6 [Vorgemerkt]:** Ein Raumplan, in dem alle Räume einzeln gewählt sind, gilt **nicht** als
  Ganz-Haus-Plan. Er bleibt ein Raumplan mit den Regeln von AC-76, weil der Nutzer ausdrücklich alle Räume
  beauftragt hat und `app_segment_clean` andere Ausschlüsse kennt als `vacuum.start` (AC-173).
- **Hinweis an den architect:** Format 1 kann einen Ganz-Haus-Plan heute nicht von einem Raumplan mit
  allen Räumen unterscheiden. Ob das über ein Feld im Format (z. B. Kennzeichen oder Format 2) oder auf
  anderem Weg gelöst wird, entscheidet das ADR, einschließlich der Abwärtskompatibilität nach AC-79/AC-143.
  Ein zusätzliches Kennzeichen verlängert den Auftrag um wenige Zeichen. Die Zahlen in AC-180 sind ggf.
  anzupassen.
