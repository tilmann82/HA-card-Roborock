# Spec (Änderung): Roborock-Karte v0.3.2 – Laufwechsel, Wartezustand, Sortierung, Ergebniszeit

Status: in docs/specs/roborock-card.md eingearbeitet

- **Status:** Entwurf, alle Entscheidungen getroffen (Nutzerentscheidung 2026-12-23 zu OE-1 bis OE-4);
  bereit zur Einarbeitung in `docs/specs/roborock-card.md`
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card.md`, Abschnitte v0.3 und v0.3.1)
- **Datum:** 2026-12-23
- **Bezug:** `docs/specs/roborock-card.md` (Auftragsanzeige AC-62 bis AC-87, AC-140 bis AC-144, Abschnitt
  „v0.3.1 Änderung“), ADR 0006 (Entscheidung 3, Nachträge N-2, 13, v0.3.1), Gestaltungsvorgabe
  `docs/design/roborock-card-v0.3-raeume-vorgabe.md`

Kennzeichnung in diesem Dokument:

- **[Verbindlich]** = Entscheidung des Nutzers (2026-12-23), nicht mehr zur Diskussion.
- **[Festgelegt]** = vom requirements-interviewer präzisiert, um eine Nutzerentscheidung prüfbar zu machen
  (sichtbar unter „Offene Punkte / Annahmen“, falls nicht ausdrücklich bestätigt).

## Problem

Gerätetest mit dem Referenzgerät am 2026-12-23:

1. **Falsches „Abgeschlossen“ ohne Plan.** Ein Lauf um 18:27 (43 s; im Reinigungsprotokoll `complete 0`,
   `finish_reason 60` = Abbruch) erschien in der Karte als „Abgeschlossen“ mit „Auftrag nicht bekannt“, und
   alle gemeldeten Räume standen auf „erledigt“. Ursache: Im Rückfall (AC-77) wird jeder verlassene Raum
   „erledigt“, und ein Ende über `returning` → `docked` gilt ohne offene Planzeilen als Abschluss (AC-76).
   Ohne Plan hat die Karte aber gar keine Grundlage für „erledigt“ oder „Abgeschlossen“.
2. **Alter Raum im neuen Lauf.** Beim nächsten Start (19:33:30, Auftrag Bad und Küche) zeigte die Karte
   zuerst noch den alten Lauf, danach „unterwegs: Gästezimmer“. Gästezimmer war der alte Wert des Sensors
   „Aktueller Raum“, der erst ca. 47 s nach dem Start überschrieben wird. AC-69 wertet den letzten vor dem
   Laufbeginn gemeldeten Raum sofort als „zum Laufbeginn gemeldet“; diese Annahme ist widerlegt: Der
   Sensor behält nach dem Andocken den zuletzt gereinigten Raum, nicht zwingend den Dock-Raum.
3. **Zeitlicher Ablauf am Gerät** (Grundlage der Regeln unten): ca. 30 s von `app_segment_clean` bis zur
   Raumreinigung (Zustand 18); „Aktueller Raum“ ist eine Stichprobe im Takt der Kartenabrufe der
   Integration (Zyklus ca. 34–42 s), erste Raummeldung ca. 47 s nach dem Start. Am Ende: `returning` ca.
   16 s nach dem Protokollende, das Protokoll erscheint kurz nach `returning`, `docked` ca. 2 min später.
4. **Ergebnis ohne Zeitbezug und nicht dauerhaft.** Ein Ergebnis („Abgeschlossen“/„Abgebrochen“) verrät
   nicht, von wann es ist. Nach einem Neuladen der Oberfläche oder auf einem anderen Gerät ist es im Zustand
   `docked` in der Regel ganz verschwunden: Der Verlauf wird nur ab kurz vor der letzten Zustandsänderung
   des Roboters gelesen, der Laufbeginn liegt dann davor (Ist-Stand laut Code; AC-67, AC-71 und AC-81 lassen
   diesen Fall bisher offen).
5. **Liste schwer zu überblicken.** Bei vielen Räumen muss man den laufenden Raum in der festen
   Raumlisten-Reihenfolge suchen.

## Nutzer & Kontext

Unverändert gegenüber `roborock-card.md`: Haushaltsmitglieder auf Handy, Wandtablet und Desktop; die
Auftragsanzeige wird oft beiläufig angesehen („Ist der Roboter fertig? Seit wann?“), auch von Personen, die
nicht selbst gestartet haben, und häufig auf einem anderen Gerät als dem, das gestartet hat.

## Ziel & Erfolgskriterien

- **[Verbindlich]** Ein neuer Lauf zeigt nie Räume, Status oder Ergebnis des vorherigen Laufs. Auf dem
  startenden Gerät verschwindet das alte Ergebnis sofort nach dem Start-Aufruf, auf anderen Geräten mit
  dem Laufbeginn.
- **[Verbindlich]** Bis zur ersten echten Raummeldung des neuen Laufs steht „Roboter startet …“, alle
  Planräume sind „offen“; kein „unterwegs: <alter Raum>“.
- **[Verbindlich]** Der Vorwert von „Aktueller Raum“ zählt, sobald sich der Sensor ändert oder nachdem er
  zwei Aktualisierungszyklen lang unverändert blieb (Dock-Raum zuerst gereinigt).
- **[Verbindlich]** Laufender Raum oben, dann offene, dann erledigte Räume.
- **[Verbindlich]** Ohne bekannten Plan keine Raumliste, keine „erledigt“-Zeilen und kein „Abgeschlossen“;
  reguläres Ende heißt dann „Lauf beendet“.
- **[Verbindlich]** Das Ergebnis des letzten Laufs bleibt sichtbar, bis ein neuer Lauf beginnt; nach
  Neuladen bzw. auf anderen Geräten, solange der Auftrags-Helfer den Plan dieses Laufs hält.
- **[Verbindlich]** Neben dem Ergebnis steht, wann der Lauf endete (Sensor „Letztes Reinigungsende“).
- Messbar: Die Szenarien des Gerätetests (Problem 1 und 2) und der Dock-Raum-Fall lassen sich als
  Ereignisfolge in Tests nachstellen: „Lauf beendet“ ohne Zeilen; „Roboter startet …“ mit Bad und Küche
  „offen“ und ohne „Gästezimmer“; Dock-Raum nach Fristablauf „läuft“ und Lauf „Abgeschlossen“. Eine nach
  Laufende neu geladene Karte zeigt dasselbe Ergebnis wie die Karte, die den Lauf live verfolgt hat.

## Umfang

## **Enthalten (v0.3.2):**

- Laufwechsel: Verwerfen des alten Laufs (startendes Gerät beim Start-Aufruf, sonst beim Laufbeginn).
- Vorwert-Regel mit Frist (Vorwert-Frist, AC-146, AC-164, AC-165).
- Wartezustand „Roboter startet …“ (de/en).
- Sortierung der Auftragsliste nach Status (ersetzt die feste Raumlisten-Reihenfolge aus v0.3.1).
- Rückfall ohne Raumliste, Ende ohne Plan als „Lauf beendet“.
- Ergebnis bleibt bis zum nächsten Laufbeginn, auch nach Neuladen und auf anderen Geräten (bei Plan im
  Helfer).
- Neue Rolle „Letztes Reinigungsende“: Erkennung über das Gerät, Überschreibung im Editor und in YAML,
  Anzeige des Endzeitpunkts beim Ergebnis.
- Dokumentation (README „Bekannte Grenzen“, Spec, ADR-Nachtrag, Gestaltungsvorgabe), Version 0.3.2.

## **Ausdrücklich nicht enthalten:**

- Jede Reihenfolge-Funktion oder -Aussage (keine Nummern, kein „Nächster“; AC-144 gilt weiter). Die
  Sortierung nach Status ist keine Reihenfolge-Aussage.
- Spike „Reihenfolge aus der App lesen“ (bleibt Backlog aus v0.3.1).
- Aufräumen oder Umbau der Zeitversatz-Korrektur (Browser-/Serveruhr) im Lauf-Controller.
- Wiedereinführung einer Verweildauer für Raumwechsel (60-s-Regel bleibt gestrichen); die Vorwert-Frist
  gilt ausschließlich für den Vorwert.
- Auswertung von `complete`/`finish_reason` des Reinigungsprotokolls (keine Entität vorhanden); die
  Unterscheidung Abschluss/Abbruch bleibt bei der Regel von AC-76.
- Relative Zeitangaben („vor 2 Stunden“), Startzeit oder Dauer des Laufs, Reinigungsfläche.
- Ergebnis eines Laufs ohne Plan nach Neuladen; eigene Speicherung des Ergebnisses (neuer Helfer,
  Browserspeicher).
- Neue interaktive Elemente, neues Layout der Karte.
- Änderungen an Start, Startsperren, Stopp-Dialog, Helferformat, Einstellungsbereich, Kartenbild.

## Daten & Schnittstellen

| Bereich | Neu bzw. geändert (v0.3.2) |
|---|---|
| Aktueller Raum | **Vorwert** = Wert des Sensors zum Laufbeginn. Er zählt nicht sofort, sondern erst bei einem Wertwechsel (dann zählt der neue Wert) oder nach Ablauf der **Vorwert-Frist** (dann zählt der Vorwert selbst). Ersetzt die Regel „zuletzt vor dem Laufbeginn gemeldeter Raum gilt als zum Laufbeginn gemeldet“ (AC-69). |
| Vorwert-Frist (neu) | Benannte Konstante, **85 s** reine Reinigungszeit ab Laufbeginn (≈ 2 Aktualisierungszyklen des Sensors à ca. 34–42 s, plus Sicherheitsabstand). Laufbeginn = Wechsel der Vacuum-Entität aus `docked`/`idle` nach `cleaning` (AC-142). Nicht die frühere 60-s-Regel. |
| Startfrist (neu) | Benannte Konstante, **90 s** ab erfolgreicher Rückkehr des eigenen Start-Aufrufs; bleibt der Laufbeginn so lange aus, kehrt das startende Gerät zur vorherigen Anzeige zurück (AC-166). |
| Letztes Reinigungsende (neu) | Sensor des Geräts mit Gerätklasse Zeitstempel (Referenz: `sensor.robert_letztes_reinigungsende`, Gerät „Robert“). Nur gelesen. Erkennung über das Gerät wie die übrigen Rollen; überschreibbar unter der neuen Rolle `last_clean_end` im bestehenden Schlüssel `entities` (YAML) bzw. im Editorfeld „Letztes Reinigungsende“. Wert wird nach Laufende vom Gerät aktualisiert (ca. 15 s nach `returning`). |
| Ergebnis nach Neuladen | Quellen: Auftrags-Helfer (in HA dauerhaft gespeichert, enthält den Startzeitpunkt des Plans) und HA-Verlauf (Vacuum, „Aktueller Raum“, Status, Fehler) ab dem Startzeitpunkt des Plans. Keine feste Zeitgrenze: zurückgeschaut wird so weit, wie der Plan alt ist. Datenmenge begrenzt wie bisher (nur Zustandswechsel, ohne Attribute). Ohne Plan im Helfer keine Rekonstruktion. Die Mechanik legt das ADR fest. |
| Helfer | unverändert (Format 1). |

## Übersicht: Ändert sich / Bleibt / Neu

| Kategorie | AC | Kurzbeschreibung |
|---|---|---|
| **Ändert sich** | AC-67 | gilt auch für einen beendeten Lauf (Ergebnis auf Gerät B bzw. nach Neuladen) |
| **Ändert sich** | AC-68 | Zeilen nach Status sortiert statt fester Position |
| **Ändert sich** | AC-69 | Vorwert zählt erst bei Wertwechsel oder nach Ablauf der Vorwert-Frist |
| **Ändert sich** | AC-71 | Ergebnis bleibt bis zum nächsten Laufbeginn, auch nach Neuladen (AC-155) |
| **Ändert sich** | AC-74 | Vorwert erscheint vor Fristablauf nie als „unterwegs“ |
| **Ändert sich** | AC-76 | Ende ohne Plan: „Lauf beendet“ statt „Abgeschlossen“ (AC-153) |
| **Ändert sich** | AC-77 | Rückfall ohne Raumliste und ohne „erledigt“ |
| **Ändert sich** | AC-80 | Hinweis „Erledigte Räume: nicht ermittelt“ entfällt |
| **Ändert sich** | AC-81 | Leerzustand nur, wenn kein Ergebnis eines letzten Laufs bekannt oder rekonstruierbar ist |
| **Ändert sich** | AC-85 | Kleinste Größe zeigt im Wartezustand „Roboter startet …“ |
| **Ändert sich** | AC-140 | Bezug „Anzeigereihenfolge“ wird „Raumlisten-Reihenfolge“ (Verhalten gleich) |
| **Neu** | AC-145 bis AC-166 | Laufwechsel, Vorwert-Frist, Wartezustand, Sortierung, Ende ohne Plan, Ergebnis nach Neuladen, Endzeit, Startfrist |
| **Bleibt** | AC-62 bis AC-66, AC-70, AC-73, AC-75, AC-78, AC-79, AC-82, AC-83, AC-84, AC-86, AC-87, AC-141 bis AC-144 | inhaltlich unverändert; Verweise auf AC-69/AC-77 lesen sich mit der neuen Fassung |
| **Entfällt** | – | kein AC entfällt vollständig |

Außerdem zurückgenommen bzw. neu gefasst: die Anzeige-Entscheidung v0.3.1 „Gruppierung nach Status
verworfen“, der Randfall „Dock steht in einem Planraum … ist ab Laufbeginn ‚läuft‘“ und die Aussage in den
nicht-funktionalen Anforderungen „ab v0.3.1 gibt es während eines Laufs keinen Zeitgeber mehr“ (siehe
Hinweis zur Zeitregel).

## Hinweis: Wiedereinführung einer Zeitregel

v0.3.1 hat die 60-s-Durchfahrtsregel bewusst entfernt, weil „Aktueller Raum“ nur eine Stichprobe ist.
Die Vorwert-Frist führt **wieder eine Zeitregel** ein, aber eng begrenzt:

- Sie gilt nur für den Vorwert, nur einmal je Lauf und nur, solange noch keine echte Raummeldung kam.
  Raumwechsel während des Laufs bleiben ohne Mindestdauer (AC-73 unverändert).
- Sie braucht, anders als bisher, einen Zeitgeber in der Karte (höchstens einer je Lauf, nur bis zum
  Fristende oder zur ersten echten Meldung).
- Sie beruht auf dem am Referenzgerät gemessenen Takt (34–42 s). Andere Geräte oder Integrationsversionen
  können anders takten; der Wert ist deshalb eine benannte Konstante.

## Akzeptanzkriterien

Bestehende Nummern bleiben; geänderte AC ersetzen den bisherigen Text vollständig. Neue AC ab AC-145.

Begriffe (ergänzen bzw. ersetzen die Begriffe der Auftragsanzeige):
**Raumlisten-Reihenfolge** = Reihenfolge der Räume in der Raumliste der ausgewählten Karte (wie die
Raum-Chips; beim Referenzgerät aufsteigende Segment-ID). Eine Auswahlreihenfolge gibt es seit v0.3.1 nicht
(die Auswahl ist eine Menge). **Anzeigereihenfolge** (geändert) = Reihenfolge der Zeilen nach AC-150.
**Vorwert** = Wert von „Aktueller Raum“ zum Laufbeginn. **Vorwert-Frist** = 85 s Zeit im Zustand
`cleaning` ab Laufbeginn (AC-164, AC-165). **Echte Raummeldung** = (a) ein Raumwert nach dem Laufbeginn,
der sich vom Vorwert bzw. vom zuletzt gemeldeten Raumwert unterscheidet, oder (b) der Vorwert selbst,
wenn die Vorwert-Frist abläuft, ohne dass sich der Wert geändert hat (AC-146). **Wartezustand** = Lauf
aktiv, noch keine echte Raummeldung. **Ergebnis** = Anzeige eines beendeten Laufs („Abgeschlossen“,
„Abgebrochen“ oder „Lauf beendet“). **Endzeit** = Wert des Sensors „Letztes Reinigungsende“.

### Geänderte AC

- **AC-67 (geändert v0.3.2):** Given ein Lauf wurde auf Gerät A mit Helfer gestartet, When die Karte auf
  Gerät B geöffnet oder auf Gerät A neu geladen wird, während der Lauf aktiv ist **oder nachdem er beendet
  wurde und noch kein neuer Lauf begann**, Then zeigen beide dieselben Räume in derselben Zeilenreihenfolge
  (AC-150) mit denselben Status je Raum und, nach Laufende, dasselbe Ergebnis (Bedingungen nach Laufende:
  AC-155).
- **AC-68 (geändert v0.3.2):** Given ein Lauf mit Plan, When die Karte angezeigt wird, Then erscheinen alle
  Planräume ohne Positionsnummer in Anzeigereihenfolge (AC-150), je mit Status (offen, läuft, erledigt),
  dazu „x von n erledigt“, der Fortschrittsbalken und der Gesamtfortschritt aus dem Fortschrittssensor.
  Ändert sich ein Status, nimmt die Zeile die Position nach AC-150 ein.
- **AC-69 (geändert v0.3.2):** Given eine echte Raummeldung (AC-146) nennt einen offenen Planraum, When die
  Karte angezeigt wird, Then hat genau dieser Raum sofort „läuft“ und gilt als besucht; ein zuvor laufender
  Planraum erhält „erledigt“ (AC-70). Vor Ablauf der Vorwert-Frist macht der Vorwert keinen Raum „läuft“,
  „besucht“ oder „unterwegs“. Höchstens ein Raum hat „läuft“.
- **AC-71 (geändert v0.3.2):** Given ein Lauf mit Plan endet über `returning` → `docked` und jeder Planraum
  ist besucht, When die Karte angezeigt wird, Then sind alle Planräume „erledigt“ und das Ergebnis lautet
  „Abgeschlossen“; es bleibt nach AC-154 sichtbar, bis ein neuer Lauf beginnt, und wird nach Neuladen bzw.
  auf einem anderen Gerät nach AC-155 gleich angezeigt.
- **AC-74 (geändert v0.3.2):** Given eine echte Raummeldung nennt einen Raum, der nicht im Plan ist, When
  die Karte angezeigt wird, Then ändern sich die Status der Planräume nicht, der laufende Raum bleibt
  „läuft“, und der gemeldete Raum erscheint als „unterwegs: <Raum>“. Vor Ablauf der Vorwert-Frist erscheint
  der Vorwert nie als „unterwegs“. Für erneut gemeldete „erledigte“ Planräume gilt AC-75. Raumnamen aus
  Sensor und `get_maps` stimmen exakt überein (G-3d).
- **AC-76 (geändert v0.3.2):** wie bisher für Läufe **mit** Plan (Abgeschlossen nach AC-71; „Abgebrochen“
  bei nie besuchtem Planraum oder jedem anderen Ende; `error` allein beendet nicht; bekannte Grenzen
  unverändert). „Besucht“ schließt einen nach Fristablauf gewerteten Vorwert ein (AC-164); ein Vorwert,
  dessen Frist bis zum Laufende nicht abgelaufen ist, gilt nicht als besucht. Für Läufe **ohne** Plan gilt
  AC-153.
- **AC-77 (geändert v0.3.2):** Given der Roboter reinigt und kein Plan ist dem Lauf zugeordnet (kein
  Helfer, Fremdstart, Helfer passt nicht), When die Karte angezeigt wird, Then zeigt sie den zuletzt echt
  gemeldeten Raum als aktiven Raum, den Hinweis „Auftrag nicht bekannt“ und **keine** Raumliste; kein Raum
  erscheint als „erledigt“, es gibt kein „x von n“ und keinen Fortschrittsbalken der Räume (der
  Gesamtfortschritt aus dem Fortschrittssensor bleibt, sofern er angezeigt wird). Vor der ersten echten
  Raummeldung gilt AC-147.
- **AC-80 (geändert v0.3.2):** Given der Verlauf von „Aktueller Raum“ ist nicht abrufbar, When ein aktiver
  Lauf angezeigt wird, Then gilt AC-77 mit dem Hinweis „Auftrag nicht bekannt“; ein Plan wird nicht
  zugeordnet; der Hinweis „Erledigte Räume: nicht ermittelt“ entfällt (ohne Raumliste gegenstandslos). Für
  den Vorwert gilt AC-149; nach Laufende gilt AC-155.
- **AC-81 (geändert v0.3.2):** Given kein Lauf ist aktiv und kein Ergebnis eines letzten Laufs ist bekannt
  (weder live verfolgt noch nach AC-155 rekonstruierbar), When die Karte angezeigt wird, Then ist die
  Auftragsanzeige ausgeblendet, ohne Fehlermeldung.
- **AC-85 (geändert v0.3.2):** Given eine sehr kleine Kartengröße im Abschnitts-Raster, When ein Lauf aktiv
  ist, Then zeigt die Karte mindestens den aktiven Raum und, mit Plan, „x von n erledigt“; im Wartezustand
  statt des aktiven Raums „Roboter startet …“ (kein „Nächster“).
- **AC-140 (Wortlaut geändert v0.3.2):** wie bisher, „in Anzeigereihenfolge“ wird jeweils „in
  Raumlisten-Reihenfolge“. Die Zuordnung gleichnamiger Räume hängt nicht von der Sortierung nach AC-150 ab.

### Neue AC: Laufwechsel

- **AC-145:** Given die Karte zeigt ein Ergebnis oder einen Lauf, When ein neuer Laufbeginn eintritt
  (Wechsel aus `docked`/`idle` nach `cleaning`, AC-142), Then sind ab diesem Zustand Zeilen, Status,
  Ergebnis-Kennzeichnung, Hinweise und Endzeit des vorherigen Laufs nicht mehr sichtbar, und es wird
  ausschließlich der neue Lauf angezeigt (bis zur ersten echten Raummeldung im Wartezustand, AC-147). Es
  gibt keinen Zwischenzustand, in dem Teile beider Läufe gleichzeitig erscheinen.
- **AC-166 (startendes Gerät):** Given die Karte zeigt ein Ergebnis und der Nutzer startet auf diesem Gerät
  eine Raumreinigung, When der Start-Aufruf erfolgreich zurückkehrt (AC-41), Then verschwindet das alte
  Ergebnis sofort, und die Karte zeigt den Wartezustand nach AC-147 mit den gestarteten Räumen (alle
  „offen“; ohne geschriebenen Helfer ohne Raumliste mit „Auftrag nicht bekannt“). Andere Geräte wechseln
  erst beim Laufbeginn (AC-145). Tritt der Laufbeginn ein, gilt der normale Lauf (Plan-Zuordnung nach
  AC-78). Bleibt der Laufbeginn innerhalb der Startfrist (90 s) aus, zeigt das startende Gerät wieder die
  Anzeige, die sich ohne den Start ergäbe (in der Regel das vorherige Ergebnis), ohne Fehlermeldung über
  AC-90 hinaus. Scheitert der Start-Aufruf, bleibt das alte Ergebnis unverändert sichtbar.

### Neue AC: Vorwert und Vorwert-Frist

- **AC-146:** Given „Aktueller Raum“ hat zum Laufbeginn den Wert X (Planraum, Raum außerhalb des Plans oder
  kein Raum), When der Lauf beginnt und der Sensor X behält, Then gilt X bis zum Ablauf der Vorwert-Frist
  weder als „läuft“ noch als „unterwegs: X“ noch als besucht, und die Karte bleibt im Wartezustand. When
  der Sensor vor Fristablauf einen Raum Y ≠ X meldet, Then ist Y sofort die erste echte Raummeldung
  (AC-69 bzw. AC-74), und X wird auch später nicht rückwirkend gewertet. When der Sensor später wieder X
  meldet (z. B. X → Y → X), Then ist dieses X eine echte Raummeldung. Zwischenwerte `unavailable`,
  `unknown` oder leer sind keine Raummeldungen und keine Wertwechsel: X → `unavailable` → X ist keine echte
  Raummeldung und hält die Frist nicht an. Ist X „kein Raum“ (leer, `unknown`, `unavailable`), gibt es
  keinen Vorwert, der nach Fristablauf zählen könnte; der Wartezustand endet dann erst mit einer echten
  Raummeldung oder dem Laufende.
- **AC-164 (Fristablauf):** Given der Vorwert X ist ein Raum und der Sensor bleibt ab Laufbeginn
  unverändert, When die Vorwert-Frist (85 s im Zustand `cleaning`) abläuft, Then ist X zu diesem Zeitpunkt
  eine echte Raummeldung, ohne dass ein weiteres Sensorereignis nötig ist (spätestens ca. 2 s nach
  Fristende sichtbar): Ist X ein offener Planraum, erhält er „läuft“ und gilt als besucht (AC-69); ist X
  nicht im Plan, erscheint „unterwegs: X“ (AC-74); ohne Plan wird X aktiver Raum (AC-77). Der Wartezustand
  endet damit. Prüfbeispiele:
  - Dock-Raum zuerst: Plan Bad, Küche; Vorwert Bad; Laufbeginn 10:00:00, Sensor bleibt „Bad“ → bis 10:01:25
    „Roboter startet …“, Bad und Küche „offen“; ab 10:01:25 Bad „läuft“; Sensor meldet um 10:06 „Küche“ →
    Bad „erledigt“, Küche „läuft“; Ende über `returning` → `docked` → „Abgeschlossen“.
  - Wechsel vor Fristablauf (Gerätetest): Plan Bad, Küche; Vorwert Gästezimmer; Sensor meldet 47 s nach
    Laufbeginn „Bad“ → ab da Bad „läuft“; „Gästezimmer“ erscheint zu keinem Zeitpunkt.
  - Kurzer Lauf: Lauf endet nach 43 s ohne Wertwechsel → X wird nie gewertet; mit Plan „Abgebrochen“, alle
    Planräume „offen“.
- **AC-165 (Pause und Neuladen in der Frist):** Given die Vorwert-Frist läuft, When der Roboter `paused`
  oder `error` meldet, Then ruht die Frist und läuft mit der Rückkehr nach `cleaning` mit der verbleibenden
  Zeit weiter (Beispiel: 30 s `cleaning`, 5 min `paused`, dann `cleaning` → X zählt nach weiteren 55 s
  `cleaning`, falls der Sensor bis dahin unverändert bleibt). Endet der Lauf vor Fristablauf (auch über
  `returning`), wird X nicht gewertet. Given die Karte wird während der Frist neu geladen oder auf einem
  zweiten Gerät geöffnet, When der Verlauf lesbar ist, Then rechnet sie die bereits verstrichene Zeit im
  Zustand `cleaning` seit dem Laufbeginn aus dem Verlauf an und wertet X zum selben Zeitpunkt wie eine Karte,
  die den Lauf von Anfang an verfolgt hat; ist die Frist beim Öffnen bereits abgelaufen, gilt X als zum
  Fristende gemeldet (gleiche Status wie live).
- **AC-147 (Wartezustand):** Given ein Lauf ist aktiv und es gab noch keine echte Raummeldung, When die
  Auftragsanzeige angezeigt wird, Then erscheint der Hinweis „Roboter startet …“ (en: „Robot is starting …“;
  Feinschliff ui-designer); mit Plan stehen alle Planräume als „offen“ mit „0 von n erledigt“; ohne Plan
  erscheinen zusätzlich „Auftrag nicht bekannt“ und keine Raumliste. Es gibt keine Zeile „unterwegs“ und
  keinen aktiven Raum. Der Wartezustand endet mit der ersten echten Raummeldung (einschließlich
  Fristablauf, AC-164) oder mit dem Laufende (dann gilt das Ergebnis nach AC-76 bzw. AC-153). Pause im
  Wartezustand beendet ihn nicht (AC-165). Der Wartezustand selbst wird nicht per Live-Region angesagt; die
  erste echte Raummeldung wird nach AC-87 angesagt.
- **AC-148:** Given ein Lauf ist aktiv, When die Karte während des Laufs neu geladen oder auf einem zweiten
  Gerät geöffnet wird (vor bzw. nach der ersten echten Raummeldung), Then zeigt sie denselben Zustand wie
  eine Karte, die den Lauf vom Laufbeginn an verfolgt hat: vor der ersten echten Meldung den Wartezustand,
  danach dieselben Zeilen und Status (Vorwert aus dem Verlauf = Wert zum Laufbeginn; Frist nach AC-165).
- **AC-149:** Given der Verlauf ist nicht abrufbar (AC-80), When die Karte einen aktiven Lauf anzeigt, Then
  gilt: Hat die Karte den Laufbeginn live beobachtet, ist der Vorwert der Sensorwert in diesem Moment und
  AC-146, AC-164 und AC-165 gelten ab dort. Hat sie ihn nicht beobachtet (Karte mitten im Lauf geöffnet),
  gilt der beim Öffnen vorhandene Wert als echte Raummeldung (bekannte Grenze: er kann noch vom vorherigen
  Lauf stammen, wenn der Lauf jünger als ca. 50 s ist).
- **AC-163:** Given ein Lauf ist im Wartezustand und der passende Plan trifft erst danach ein (AC-141),
  When die Karte ihn übernimmt, Then erscheinen alle Planräume „offen“, der Hinweis „Roboter startet …“
  bleibt bis zur ersten echten Raummeldung, und die Vorwert-Frist läuft unverändert ab Laufbeginn (sie
  beginnt nicht mit dem Eintreffen des Plans neu). Beim Nachziehen nach der ersten echten Meldung (AC-141)
  wird der Vorwert genauso gewertet wie bei einer Karte, die den Plan von Anfang an hatte.

### Neue AC: Sortierung der Auftragsliste

- **AC-150:** Given eine Auftragsliste mit Zeilen (Lauf oder Ergebnis mit Plan), When sie angezeigt wird,
  Then stehen zuerst die Zeile mit „läuft“ (höchstens eine), dann alle „offen“-Zeilen, dann alle
  „erledigt“-Zeilen; innerhalb jeder Gruppe in Raumlisten-Reihenfolge. Beispiel Raumliste A, B, C, D, Plan
  A, B, D: B läuft, A erledigt, D offen → B, D, A. Wechselt B zu „erledigt“ und D zu „läuft“ → D, A, B.
- **AC-151:** Given zwei Karten zeigen denselben Lauf mit Helferinhalten in unterschiedlicher ID-Reihenfolge
  (AC-143) oder auf verschiedenen Geräten (AC-67), When sie angezeigt werden, Then ist die Zeilenreihenfolge
  identisch. Die Sortierung erzeugt weder Nummern noch Texte wie „zuerst“, „als Nächstes“ oder „danach“
  (AC-144 gilt).
- **AC-152:** Given eine Zeile wechselt durch einen Statuswechsel ihre Position, When ein Screenreader die
  Liste liest, Then entspricht die Reihenfolge im DOM der sichtbaren Reihenfolge (keine rein visuelle
  Umordnung); angesagt wird weiterhin nur der Wechsel des aktiven Raums (AC-87), nicht die Umordnung und
  nicht jeder einzelne Statuswechsel; liegt der Fokus in der Auftragsanzeige, geht er durch die Umordnung
  nicht verloren. Ist die Umordnung animiert, dauert sie höchstens ca. 300 ms und entfällt bei
  `prefers-reduced-motion: reduce` (Zeilen stehen sofort an der neuen Position).

### Neue AC: Ende ohne Plan und Ergebnis

- **AC-153:** Given ein Lauf ohne zugeordneten Plan (Rückfall), When er über `returning` → `docked` endet,
  Then lautet das Ergebnis „Lauf beendet“ (en: „Run ended“), mit dem Hinweis „Auftrag nicht bekannt“, ohne
  Raumliste und nie „Abgeschlossen“. When er anders endet (Stopp mit `idle`, `paused` → `docked`,
  `paused` → `idle`, `docked` ohne vorheriges `returning`), Then lautet es „Abgebrochen“ wie bei AC-76.
  Gerätetest-Szenario (Problem 1): 43-s-Lauf ohne Plan, Ende über `returning` → `docked` → „Lauf beendet“,
  keine Zeile „erledigt“. Das Ergebnis ist zusätzlich zur Farbe durch Text und Symbol unterscheidbar
  (Symbol neutral, nicht das Häkchen von „Abgeschlossen“).
- **AC-154:** Given ein Lauf ist beendet und die Karte zeigt sein Ergebnis, When der Roboter danach
  `docked`, `idle` oder lädt, der Status- oder Fortschrittssensor wechselt, ein Teilbereich der Karte lädt
  oder die Verbindung zu HA kurz unterbrochen und wiederhergestellt wird, Then bleibt das Ergebnis
  (Zeilen, Kennzeichnung, Endzeit nach AC-158) sichtbar; es verschwindet erst mit dem nächsten Laufbeginn
  (AC-145) bzw. auf dem startenden Gerät mit dem Start-Aufruf (AC-166). Das gilt auch für ein Ergebnis
  ohne Plan („Lauf beendet“), solange die Karte nicht neu geladen wird.
- **AC-155 (Ergebnis nach Neuladen bzw. auf anderem Gerät):** Given kein Lauf ist aktiv, der letzte Lauf
  ist beendet und seither begann kein neuer, When die Oberfläche neu geladen oder die Karte auf einem
  anderen Gerät geöffnet wird, Then gilt nach Abschluss des Ladens:
  - **Plan im Helfer, Verlauf lesbar:** Enthält der Auftrags-Helfer einen Plan der ausgewählten Karte und
    zeigt der Verlauf ab dem Startzeitpunkt des Plans einen Laufbeginn, der nach AC-78 zu diesem Plan
    gehört, sowie danach ein Laufende und keinen weiteren Laufbeginn, Then zeigt die Karte dasselbe
    Ergebnis wie eine Karte, die den Lauf live verfolgt hat (gleiche Zeilen, Status, Zeilenreihenfolge,
    Kennzeichnung „Abgeschlossen“ bzw. „Abgebrochen“; Vorwert-Frist nach AC-165; Endzeit nach AC-158/
    AC-159). Es gibt keine feste Zeitgrenze: Das gilt unabhängig vom Alter des Plans.
  - **Plan im Helfer, Verlauf nicht lesbar oder unvollständig** (z. B. Recorder-Aufbewahrung kürzer als das
    Planalter, Entitäten vom Recorder ausgeschlossen): Es gilt der bestehende Rückfall nach AC-80, also wird
    kein Plan zugeordnet; da Laufbeginn und Laufende nicht feststellbar sind, erscheint im Zustand
    `docked`/`idle` keine Auftragsanzeige (AC-81), keine Fehlermeldung.
  - **Kein Plan im Helfer** (leer, ungültig, nicht konfiguriert, andere Karte) **oder der Plan gehört
    nicht zum letzten Lauf** (z. B. danach ein Fremdstart): keine Auftragsanzeige (AC-81), keine
    Fehlermeldung, kein Ergebnis eines älteren Laufs.
  - Während des Ladens erscheint kein Ergebnis eines anderen Laufs und keine Fehlermeldung.
  - Prüfbeispiele: Lauf mit Plan Bad, Küche, Start 19:33:30, `docked` 19:44; Neuladen am nächsten Tag
    um 08:00 im Zustand `docked` → dasselbe Ergebnis wie live. Danach Fremdstart per App mit Ende 09:30,
    Helfer unverändert; Neuladen um 10:00 → keine Auftragsanzeige.

### Neue AC: Endzeit („Letztes Reinigungsende“)

- **AC-156:** Given ein Roborock-Gerät mit einem Sensor „Letztes Reinigungsende“ (Gerätklasse Zeitstempel),
  When nur das Gerät bzw. die Vacuum-Entität konfiguriert ist, Then ordnet die Karte diesen Sensor der
  Rolle „Letztes Reinigungsende“ zu, nie einen Sensor eines anderen Geräts. Given der Nutzer wählt im
  visuellen Editor im Feld „Letztes Reinigungsende“ (Auswahl auf Sensoren beschränkt) eine andere Entität
  oder trägt in YAML `entities: { last_clean_end: sensor.<id> }` ein, Then verwendet die Karte diese
  Entität und die Überschreibung bleibt in der Konfiguration erhalten (wie AC-7). Ein geleertes Feld gilt
  als nicht gesetzt (Erkennung greift wieder).
- **AC-157:** Given die YAML-Konfiguration enthält `entities.last_clean_end` mit einem Wert, der keine
  Entitäts-ID ist (z. B. `abc`) oder kein Text ist, When die Karte geladen wird, Then nennt eine
  verständliche Fehlermeldung die Option `entities.last_clean_end` und den erwarteten Wert (Entitäts-ID
  eines Sensors, z. B. `sensor.robert_letztes_reinigungsende`). Given die Entität existiert nicht oder ist
  kein Zeitstempel, Then erscheint keine Fehlermeldung, die Endzeit entfällt (AC-160).
- **AC-158:** Given ein Ergebnis wird angezeigt und die Endzeit ist gültig und plausibel (AC-159), When die
  Karte angezeigt wird, Then steht beim Ergebnis der Text „Beendet am <Datum> um <Uhrzeit>“ (en: „Ended on
  <date> at <time>“), z. B. „Beendet am 23.12. um 19:42“: Datum mit Tag und Monat, das Jahr nur, wenn es
  vom aktuellen Jahr abweicht; Sprache, Datums-/Uhrzeitformat (12/24 h) und Zeitzone folgen den
  Einstellungen des HA-Nutzerprofils (wie die HA-Oberfläche selbst). Die Angabe ist absolut; es gibt
  keine relative Angabe und keine laufende Aktualisierung. Sie ist reiner Text (kein neues interaktives
  Element), erfüllt WCAG AA in Hell und Dunkel und wird von Screenreadern zusammen mit dem Ergebnis gelesen
  (z. B. „Abgeschlossen, beendet am 23. Dezember um 19:42“).
- **AC-159:** Given ein beendeter Lauf mit Laufbeginn B, When die Endzeit E früher als B ist (Wert eines
  früheren Laufs, Sensor noch nicht aktualisiert), Then erscheint keine Endzeit; When der Sensor danach
  einen Wert E ≥ B meldet, Then erscheint sie ohne weitere Nutzeraktion. Beispiel: Laufbeginn 19:33:30,
  Sensor zeigt beim Andocken noch 18:28 → keine Zeile; nach Aktualisierung auf 19:42 → „Beendet am 23.12.
  um 19:42“. Ist B unbekannt (z. B. Verlauf nicht abrufbar und Laufbeginn nicht live beobachtet), erscheint
  keine Endzeit. Nach Neuladen (AC-155) gilt dieselbe Regel mit dem aus dem Verlauf bestimmten B.
- **AC-160:** Given die Rolle „Letztes Reinigungsende“ ist nicht zugeordnet, die Entität fehlt, ihr Zustand
  ist `unavailable` oder `unknown`, oder der Wert ist kein Zeitstempel mit Zeitzonenangabe (z. B.
  `2026-12-23T19:42:00` ohne Versatz, leerer Text, beliebiger Text), When ein Ergebnis angezeigt wird, Then
  entfällt die Endzeit ohne Fehlermeldung und ohne Platzhalter („–“, „unknown“); das Ergebnis selbst
  bleibt unverändert sichtbar.
- **AC-161:** Given ein Lauf ist aktiv (einschließlich Wartezustand und Pause) oder das startende Gerät
  zeigt den Wartezustand nach AC-166, When die Karte angezeigt wird, Then erscheint keine Endzeit, auch
  wenn der Sensor einen Wert hat.
- **AC-162:** Given ein Ergebnis mit Endzeit in der kleinsten Kartengröße (AC-85), When der Platz nicht für
  beide reicht, Then hat die Ergebnis-Kennzeichnung Vorrang; die Endzeit darf entfallen oder umbrechen, ohne
  horizontales Scrollen und ohne abgeschnittene Wörter.

## Randfälle & Fehlerverhalten

- **Dock steht in einem Planraum, der Roboter reinigt ihn zuerst** (neu gefasst v0.3.2): Der Sensor behält
  den Vorwert; nach 85 s `cleaning` wird der Raum „läuft“ und besucht (AC-164), der Lauf kann
  „Abgeschlossen“ enden.
- **Vorwert ist ein Planraum, den der Roboter nicht zuerst reinigt** (z. B. Gästezimmer aus dem Vorlauf
  liegt im neuen Plan): Der Sensor wechselt im Regelfall nach ca. 47 s auf den tatsächlichen Raum, also vor
  Fristablauf, und der Vorwert zählt nicht. Bekannte Grenze: Kommt die erste Aktualisierung des Sensors
  später als 85 s (z. B. träger Kartenabruf), wird der Vorwert fälschlich „läuft“ und besucht; er wird beim
  Wechsel „erledigt“ und kann zu „Abgeschlossen“ statt „Abgebrochen“ beitragen.
- **Pause während der Frist:** Frist ruht (AC-165). **Neuladen während der Frist:** verstrichene
  Reinigungszeit wird angerechnet (AC-165); ohne Verlauf AC-149.
- **Sensor „Aktueller Raum“ `unavailable` während der Frist:** Frist läuft weiter; kehrt der Sensor mit dem
  Vorwert zurück, ist das kein Wertwechsel (AC-146); zusätzlich „nicht aktuell“ (AC-83). Ist er bei
  Fristablauf noch `unavailable`, zählt der Vorwert als letzter bekannter Raum (Annahme).
- **Sehr kurzer Lauf ohne echte Raummeldung** (z. B. 43 s): Wartezustand bis zum Ende; mit Plan „Abgebrochen“
  mit allen Planräumen „offen“, ohne Plan „Lauf beendet“ bzw. „Abgebrochen“ nach AC-153.
- **Start auf diesem Gerät, Laufbeginn bleibt aus:** nach 90 s wieder die vorherige Anzeige (AC-166).
  Die Startfrist ist bewusst länger als die 20 s von AC-90, weil der Roboter ca. 30 s bis zur Raumreinigung
  braucht; der Hinweis aus AC-90 bleibt davon unberührt.
- **Neuladen mitten im Lauf:** AC-148. **Neuladen nach Laufende:** AC-155.
- **Sehr alter Plan im Helfer:** Verlauf wird ab dem Startzeitpunkt des Plans gelesen, Datenmenge begrenzt
  wie bisher (nur Zustandswechsel, ohne Attribute); es gibt keine feste Zeitgrenze (AC-155).
- **Recorder-Aufbewahrung kürzer als das Planalter:** Rückfall nach AC-80, im Ruhezustand keine Anzeige
  (AC-155).
- **Plan trifft später ein:** im Wartezustand AC-163; nach der ersten echten Meldung AC-141. Nach dem
  Laufende eintreffende Pläne ändern ein Ergebnis nicht.
- **Helfer nach Laufende von Hand geändert oder durch einen gescheiterten Start überschrieben:** Gehört der
  Helferinhalt nicht mehr zum letzten Lauf (AC-78), zeigt eine neu geladene Karte nichts (AC-155); eine
  bereits angezeigte Karte behält ihr Ergebnis (AC-154).
- **Lauf ohne Plan:** Ergebnis „Lauf beendet“ live sichtbar bis zum nächsten Lauf (AC-154), nach Neuladen
  nicht mehr (AC-155).
- **Endzeit-Sensor `unavailable`, `unknown`, fehlend, ohne Zeitzone:** AC-160.
- **Endzeit aus einem früheren Lauf:** AC-159. Endzeit in der Zukunft (Uhr des Geräts vorgehend): wird
  angezeigt, wenn ≥ Laufbeginn (Annahme, kein Sonderfall).
- **Abbruch ohne neues Protokoll:** Aktualisiert das Gerät die Endzeit nach einem Abbruch nicht, bleibt die
  Endzeit weg (AC-159), das Ergebnis „Abgebrochen“ bleibt.
- **Zwei Läufe kurz hintereinander:** Der zweite Laufbeginn verwirft den ersten sofort (AC-145); eine noch
  nicht aktualisierte Endzeit des ersten Laufs erscheint nie beim zweiten (AC-159).

## Nicht-funktionale Anforderungen

- **Performance:** Höchstens ein Zeitgeber je Lauf für die Vorwert-Frist (nur bis Fristende oder erste
  echte Meldung) und einer für die Startfrist auf dem startenden Gerät; sonst keine Zeitgeber (keine
  relative Zeit). Für AC-155 höchstens ein zusätzlicher Verlaufsabruf je Laden der Karte, ab dem
  Startzeitpunkt des Plans, nur Zustandswechsel ohne Attribute; keine periodische Abfrage. Ersetzt die
  Aussage „ab v0.3.1 kein Zeitgeber während eines Laufs“.
- **Datenschutz:** Keine neuen Daten außerhalb von HA; die Endzeit ist eine vorhandene Geräteentität; kein
  Speichern im Browser.
- **Barrierefreiheit:** AC-152 (DOM-Reihenfolge, keine Ansageflut, reduzierte Bewegung), AC-158 (Endzeit
  lesbar, Kontrast), AC-153 (Ergebnis nicht nur über Farbe), AC-147 (Wartezustand ohne eigene Ansage).
- **Wartbarkeit:** Vorwert-Frist und Startfrist sind benannte Konstanten (keine Wiederverwendung der
  früheren 60-s-Konstante). Tests, die die alte Vorwert-Regel (AC-69) oder „erledigt“ im Rückfall prüfen,
  werden mit Verweis auf das geänderte AC angepasst; keine verbleibende Zusicherung wird abgeschwächt. Die
  Prüfbeispiele aus AC-155, AC-164 und AC-165 werden als Ereignisfolgen in Tests aufgenommen.

## UI-Anforderungen

- Wartezustand: ruhiger Hinweis mit neutralem Symbol im Kopf der Auftragsanzeige, keine blinkende
  Animation; Zeilen „offen“ wie gewohnt.
- Ergebnis „Lauf beendet“: neue neutrale Pille neben „Abgeschlossen“/„Abgebrochen“, eigenes Symbol.
- Endzeit: sekundäre Textzeile bzw. Ergänzung beim Ergebnis, Systemschrift, sekundäre Textfarbe aus dem
  HA-Theme; Platzierung entscheidet der ui-designer (Kopfbereich unter den Pillen oder Zusammenfassung).
- Sortierung: Umordnung optional kurz animiert (AC-152), sonst sofort.
- ui-designer nötig für: Wortlaut und Symbol von „Roboter startet …“ und „Lauf beendet“, Platzierung der
  Endzeit in schmal/breit/kleinster Größe, Animation der Umordnung, Nachtrag zur Gestaltungsvorgabe.
  Sichtprüfung Hell/Dunkel.

## Barrierefreiheit und Texte (i18n)

| Schlüssel (Vorschlag) | de | en |
|---|---|---|
| neu: Wartezustand | „Roboter startet …“ | „Robot is starting …“ |
| neu: Ergebnis ohne Plan | „Lauf beendet“ | „Run ended“ |
| neu: Endzeit | „Beendet am {date} um {time}“ | „Ended on {date} at {time}“ |
| neu: Editor-Rolle | „Letztes Reinigungsende“ | „Last clean end“ |
| entfällt: `job_done_unknown` | – | – |
| bleiben | `job_done_label`, `job_aborted_label`, `job_plan_unknown`, `job_passing`, `job_active_announce`, `job_status_*`, `job_progress` | |

## Offene Punkte / Annahmen

Keine offenen Entscheidungen. Getroffen (Nutzer 2026-12-23): Vorwert zählt bei Wertwechsel oder nach
zwei Aktualisierungszyklen; keine Raumliste ohne Plan; altes Ergebnis verschwindet auf dem startenden Gerät
sofort nach dem Start-Aufruf; Rückblick nach Neuladen so weit, wie der Plan im Helfer alt ist, ohne Plan
keine Anzeige.

- **[Festgelegt] Vorwert-Frist = 85 s** reine Zeit im Zustand `cleaning` ab Laufbeginn (2 Zyklen à max.
  ca. 42 s, aufgerundet). Pause/Fehler halten sie an (AC-165). Zur Bestätigung in der Abnahme am Gerät.
- **[Festgelegt] Startfrist = 90 s** (AC-166), länger als die beobachteten ca. 30 s bis zur Raumreinigung.
- **[Festgelegt]** Ist „Aktueller Raum“ bei Fristablauf `unavailable`, zählt der Vorwert als letzter
  bekannter Raum.
- **Annahme:** Die Core-Integration stellt „Letztes Reinigungsende“ als Sensor des Geräts mit Gerätklasse
  Zeitstempel und einem eindeutigen Erkennungsmerkmal bereit (Referenz `sensor.robert_letztes_reinigungsende`);
  das genaue Merkmal prüft der architect am Referenzgerät. Werte stehen in HA als Zeitstempel mit
  Zeitzone (UTC).
- **Annahme:** Uhr des Geräts (Endzeit) und Serveruhr (Laufbeginn) weichen um deutlich weniger als die
  kürzeste Laufdauer voneinander ab; deshalb keine Toleranz in AC-159.
- **Annahme:** Ein unveränderter Sensorwert erzeugt in HA keinen erkennbaren neuen Eintrag; deshalb ersetzt
  die Vorwert-Frist das „erneute Melden“ desselben Werts.
- **Annahme:** Im Zustand `docked`/`idle` zeigt die Karte während des Ladens (AC-155) keinen Platzhalter
  (sonst stünde auf jeder ruhenden Karte kurz ein leerer Platzhalter); das Ergebnis erscheint nach dem
  Laden mit einmaligem Layoutwechsel. Zur Bestätigung durch den ui-designer.
- **Risiko:** Ein sehr alter Plan (Wochen) führt zu einem größeren Verlaufsabruf beim Laden; begrenzt durch
  „nur Zustandswechsel, ohne Attribute“ und die Recorder-Aufbewahrung (Standard 10 Tage).
- **Rücknahme:** Anzeige-Entscheidung v0.3.1 „Gruppierung nach Status verworfen“ wird durch
  Nutzerentscheidung 2026-12-23 ersetzt (AC-150).
- **Bekannte Grenzen (README):** Vorwert-Planraum bei verspäteter erster Sensoraktualisierung (> 85 s);
  Karte ohne Verlauf mitten im Lauf geöffnet (AC-149); Endzeit fehlt, solange das Gerät sie nicht
  aktualisiert; Lauf ohne Plan nach Neuladen nicht mehr sichtbar; Ergebnis nach Neuladen nur, solange der
  Verlauf bis zum Planstart reicht.
- **Backlog (nicht v0.3.2):** Spike „Reihenfolge aus der App lesen“ (aus v0.3.1); Aufräumen der
  Zeitversatz-Korrektur; ggf. Auswertung des Reinigungsprotokolls (`complete`/`finish_reason`), falls die
  Integration es künftig als Entität bereitstellt (würde „Lauf beendet“ und die Grenzen von AC-76 schärfen).

---

## Anhang (nicht normativ): Hinweise für architect und /tdd

Lösungsentscheidungen trifft der architect (ADR-0006-Nachtrag v0.3.2).

- **Reducer (`core/run-reducer.ts`):** `startRun` ruft heute `onRoom` mit `last_room` auf (Vorwert gilt
  sofort als Meldung, AC-69 alt), der Vertragskommentar verlangt „last room reported before the run start
  counts as reported at the run start“ → Vorwert merken, Frist über Zeit im Zustand `cleaning` (Zeit kommt
  weiter nur über `event.at`; Fristablauf als Ereignis, z. B. `tick`, vom Controller); Wartezustand im
  View; Rückfall ohne `visits` als Zeilen, `log` für das Nachziehen (AC-141) bleibt; `finish` ohne Plan:
  neue Phase für „Lauf beendet“ statt `completed`; Sortierung stabil nach Raumliste.
- **Controller (`run-controller.ts`):** braucht wieder einen Zeitgeber (Vorwert-Frist), v0.3.1 hatte ihn
  entfernt. `windowStart` beginnt 60 s vor der letzten Vacuum-Änderung und wird nur bei aktivem Roboter
  erweitert → nach Laufende liegt der Laufbeginn vor dem Fenster (Lücke von AC-67, AC-71, AC-81). Für
  AC-155 im Zustand `docked`/`idle` ab Planzeit des Helfers lesen (minus Vorlauf für den Vorwert),
  weiterhin ohne Attribute. Zeitversatz-Logik nicht anfassen.
- **Karte (`roborock-card.ts`):** AC-166 verbindet Start-Aufruf und Auftragsanzeige (Wartezustand bis
  Laufbeginn oder Startfrist).
- **Rollen/Editor/Config:** neue Rolle `last_clean_end` in `ROLES`, Erkennung in `core/roles.ts`, Feld in
  `editor-schema.ts`, Validierung über das bestehende `entities`-Schema (AC-157).
- **UI (`ui/run-list-view.ts`):** Wartehinweis, Pille „Lauf beendet“, Endzeitzeile, sortierte `repeat`-Liste
  (Schlüssel je Zeile bleibt, damit Knoten verschoben statt neu erzeugt werden; DOM = Anzeige).
- **Inkrement-Vorschlag:** 16a Reducer (Vorwert, Frist, Wartezustand, Rückfall, „Lauf beendet“) → 16b
  Controller (Frist-Zeitgeber, Ergebnis nach Neuladen) → 16c Karte: Startfrist (AC-166) → 16d Rolle und
  Config „Letztes Reinigungsende“ → 16e UI (Wartehinweis, Sortierung, Pille, Endzeit; ui-designer) → 16f
  E2E, README, Version 0.3.2, Spec-/ADR-Nachträge. Abnahme des letzten Inkrements mit `opus`.
