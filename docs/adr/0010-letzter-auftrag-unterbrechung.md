# ADR 0010: Letzter Auftrag zuverlässig anzeigen – Unterbrechung, Planalter, Ende aus der Karte (v0.4.x)

- **Status:** Angenommen (Nutzer 2027-01-02: E-5 und Release-Schnitt entschieden). Zusatztext-Tabelle und
  Fensterlänge werden durch das Gerätetest-Gate G-6 bestätigt, nicht blockiert.
- **Datum:** 2027-01-02
- **Spec:** docs/specs/roborock-card-v0.4.x-letzter-auftrag-entwurf.md (AC-317 bis AC-341)
- **Bezug:** ADR 0006 (Entscheidung 3, Risiko 8, V-1 bis V-3, F-8, W-2/W-4, Y-1), ADR 0009 (Inkremente 20c/20d,
  AC-292, AC-297), `docs/architecture.md` §8 Lauf-Erkennung

## Kontext

Zwei Ursachen lassen den letzten Auftrag verschwinden (Spec, Problem):

1. **Planalter 120 s** (`MAX_PLAN_AGE_SECONDS`, `run-reducer.ts:173`, Prüfung `:269-270`) ist kürzer als die
   Startfrist von 600 s (`START_MAX_SECONDS`, Y-1). Eine Vorwäsche über 2 Minuten führt zu einem Lauf ohne Plan.
2. **Jedes `docked` beendet den Lauf** (`onVacuum` `:424-426` → `finish` `:300-317`), und jedes folgende
   `cleaning` nach `docked` ist ein neuer Laufbeginn (`:419-420` → `startRun`) ohne Plan, weil
   `before_start`/`last_start` (`:271`) den ersten Lauf als „früheren Start“ werten. Das Ergebnis ohne Plan blendet
   der Controller nach dem Neuladen aus (`hidesReplayedResult`, V-3 Regel 1). Das ist ADR 0006 Risiko 8, jetzt
   durch die Verlaufsdaten des Nutzers belegt.

Verbindliche Nutzerentscheidungen (F-1 bis F-5, A-4): Plan gilt höchstens 600 s ab `started_at`, solange kein
anderer Lauf dazwischen begann. Nach `docked` gilt ein Wiederaufnahmefenster von 360 s, das Ende wird erst danach
sichtbar. Während der Unterbrechung läuft der Lauf mit Zusatztext weiter, die Raumliste bleibt. Das Ergebnis bleibt
bis zum nächsten Start sichtbar, auch nach dem Neuladen und auf anderen Geräten. Läufe ohne Plan bleiben nach dem
Neuladen ausgeblendet. Stopp und „Zum Dock“ aus der Karte beenden sofort (lokal, A-5 als Grenze).

Randbedingungen aus dem Bestand:

- Reducer rein und deterministisch, Zeit nur über `event.at`, Fristen über `nextDeadline` und **einen**
  Zeitgeber im Controller, der `clock` einspeist (V-2). Live und Nachspielen müssen dieselbe Folge ergeben (AC-67,
  AC-296, AC-332).
- Die **Endzeit** kommt nicht aus dem Reducer, sondern aus dem Sensor `last_clean_end`
  (`roborock-card.ts` `endText`, `core/end-time.ts`), geprüft gegen `RunView.started_at`. Sie ist auf allen Geräten
  gleich.
- Der Verlauf enthält nur Zustände, keine Karten-Aktionen. Der eigene Start ist deshalb ein Sitzungsereignis
  (`ownLaunch`), das beim Nachspielen erneut eingespeist wird.
- Helfer Format 1 bleibt (ADR 0009 hat Format 2 verworfen: strenger Parser älterer Karten, Längengrenze 255).
- Bestehende Tests: rund 78 Zusicherungen auf `completed`/`aborted`/`ended` in 17 Testdateien setzen voraus, dass
  `docked` sofort beendet. Sie ändern sich fachlich (Spec-Tabelle „Änderungen an bestehenden AC“).

## Entscheidung AF-2: Phasen- und Fristenmodell des Reducers

### Option A: Unterbrechung als Unterzustand des aktiven Laufs, Frist über `nextDeadline`

`Run` bekommt `suspended: { since: number; returned: boolean } | null`. `docked` auf einem aktiven Lauf ruft nicht
mehr `finish`, sondern setzt `suspended = { since: at, returned: previous === "returning" }`. Die Frist
`since + RESUME_WINDOW_SECONDS` geht in `nextDeadline` ein. `settle` beendet den Lauf bei Fristablauf mit
`finish(run, suspended.returned)`, also mit der Bewertung des Wechsels zu Beginn der Unterbrechung (AC-322).
`cleaning` während der Unterbrechung hebt sie auf (Fortsetzung, kein `startRun`).

- Vorteile: nutzt genau den vorhandenen Zeitmechanismus (V-2, Y-1); Nachspielen und Live sind gleich, weil der
  Controller nach dem Replay eine abgelaufene Frist sofort einspeist (`:489-492`). `finish` bleibt die einzige
  Stelle des Endergebnisses (W-4). Die Phase bleibt `running`, alle Leser von `phase` (Stopp-Dialog, Ansage,
  Endzeit, Laufmodus-Zeile) verhalten sich ohne eigene Regel richtig. Ein Lauf bleibt ein Lauf, also friert der
  Laufmodus nicht neu ein (ADR 0009 AC-292).
- Nachteile: Die Semantik „`docked` beendet“ ändert sich. Die betroffenen Tests brauchen einen `clock` bei
  `D + 360`. Das Ende erscheint bei jedem Lauf bis zu 6 Minuten später (Spec-Risiko, entschieden).
- Aufwand: M (Reducer S–M, Testmigration M).
- Risiken: Uhrversatz N-4 (siehe Risiken), Umfang der Testmigration.

### Option B: Ende sofort berechnen, Anzeige verzögern, bei Fortsetzung zurücknehmen

`docked` ruft `finish` wie heute, merkt aber `pending_until`. `selectRunView` zeigt bis dahin „läuft“. Kommt
`cleaning` im Fenster, wird das Ende zurückgenommen.

- Vorteile: Die Ende-Bewertung bleibt unverändert am Ereignis.
- Nachteile: `finish` öffnet den laufenden Raum wieder bzw. schließt ihn. Die Rücknahme braucht einen
  Schnappschuss des Laufs vor `finish`, also zwei Zustände je Lauf. Die Ansicht muss einen formal beendeten Lauf
  als laufend darstellen, und jeder `phase`-Leser muss das wissen. Verletzt die Invariante N-2 („kein Zurück nach
  `open` während des Laufs“) und W-4 („eine Stelle für das Ende“).
- Aufwand: M–L. Risiken: Inkonsistenzen zwischen Zustand und Ansicht.

### Option C: Vorfilter im Controller (`docked` zurückhalten, Paar `docked`/`cleaning` verwerfen)

Der Controller hält `docked` bis zu 360 s zurück, live mit eigenem Timer, beim Replay mit Vorausschau.

- Vorteile: Der Reducer und seine Tests bleiben unverändert.
- Nachteile: Ein zweiter Zeitmechanismus neben `nextDeadline` (V-2 verworfen genau das). Live und Replay laufen
  über zwei Codepfade (Timer bzw. Vorausschau), und das gefährdet AC-332. Der Reducer sähe während der
  Unterbrechung `returning`, der Zusatztext (AC-329) bräuchte eine dritte Stelle. AC-327 und AC-330 müssten
  ebenfalls in den Controller.
- Aufwand: M. Risiken: hoch (Abweichung Live/Replay).

### Entscheidung AF-2

**Gewählt: Option A.** Sie ist die einfachste Lösung, die AC-321 bis AC-339 in der einen vorhandenen Regelstelle
erfüllt und die Live-/Replay-Gleichheit aus V-2 erbt.

Festlegungen (Reducer, `core/run-reducer.ts`):

1. **Konstante** `RESUME_WINDOW_SECONDS = 360` (exportiert wie `START_MAX_SECONDS`).
2. **Beginn:** `docked` auf aktivem, nicht unterbrochenem Lauf ohne `end_requested` → `suspended = { since: at,
   returned: previous === "returning" }`, `paused = false`, `trackCleaning(run, at, "docked")` schließt den
   `cleaning`-Abschnitt (Vorwert-Frist ruht, AC-339). `idle` auf aktivem, **nicht** unterbrochenem Lauf beendet wie
   bisher sofort (AC-338, Ausnahme).
3. **Fortsetzung:** `cleaning` bei gesetztem `suspended` → `suspended = null`, `resumed = true`,
   `trackCleaning` öffnet einen Abschnitt. Diese Prüfung steht in `onVacuum` **vor** der Laufbeginn-Prüfung und
   gilt unabhängig vom Vorzustand (auch `idle` → `cleaning`, falls ein Modell zwischendurch `idle` meldet). Kein
   `startRun`, darum bleiben `started`, `last_start`, Planzeilen, `whole_home` und der Laufmodus-Schnappschuss
   (ADR 0009) unverändert (AC-321, AC-326).
4. **Während der Unterbrechung:** `idle`, `returning`, `paused`, `error` ändern `suspended` nicht (AC-338); ein
   weiteres `docked` startet das Fenster **nicht** neu (das Fenster läuft ab dem `docked`, mit dem die
   Unterbrechung begann; beschränkt die Dauer deterministisch). `unavailable`/`unknown` bleiben übersprungen
   (AC-337). Raumwerte aktualisieren nur `room_now`, `onRoom` meldet nichts (AC-330). Nach der Fortsetzung gilt
   erst die nächste Änderung des Sensors als Meldung; der unveränderte Wert ist keine (bestehende Regel in
   `report`: gleicher Name wie `reported` ändert nichts).
5. **Ablauf (AC-322, AC-335):** `settle` beendet einen unterbrochenen Lauf vor einem Ereignis mit
   `at > since + RESUME_WINDOW_SECONDS`, bei Nicht-`vacuum`-Ereignissen (auch `clock`) schon bei `at ≥ …`.
   Damit zählt `cleaning` genau bei `D + 360` noch als Fortsetzung (Grenzwert inklusiv, analog zur
   Status-Ausnahme in `settle` für die Startfrist), und der `clock` des Controllers genau am Fristende beendet.
   Bewertung: `finish(run, suspended.returned)`. `hasOtherOpenRoom` ist zu diesem Zeitpunkt unverändert, weil
   Raummeldungen ruhten; AC-325 folgt ohne Sonderregel.
6. **`nextDeadline`** = frühester Wert aus Startfrist, Vorwert-Frist und Wiederaufnahmefrist (nicht mehr
   „Startfrist sonst Vorwert“). Vorwert-Frist und Unterbrechung schließen sich aus (`cleaning_since` ist `null`),
   Startfrist und Unterbrechung ebenfalls (siehe E-5).
7. **Endzeit (AC-323):** keine neue Reducer-Logik. Die Endzeit bleibt der Sensor `last_clean_end`. Er meldet das
   Ende des Geräteauftrags, also etwa das letzte `docked`. G-6 (g) prüft das. Während der Unterbrechung zeigt die
   Karte keine Endzeit, weil die Phase `running` ist (AC-324).
8. **`RunView.interruption`**: `"washing_the_mop" | "emptying_the_bin" | "charging" | "docked" | null`. Gesetzt
   nur bei unterbrochenem Lauf **und** Vacuum `docked` (AC-331, AC-338), aus `status_now` über die Liste
   `DOCK_NOTE_STATUSES` an genau einer Stelle im Reducer; jeder andere Wert, kein Sensor, `unavailable`/`unknown`
   → `"docked"` (AC-329, nie der Rohwert). Nach G-6 wird die Liste ergänzt, nicht ersetzt. Die Phase bleibt
   `running` (AC-328), `paused`, falls das Vacuum in der Unterbrechung `paused` meldet (Regel wie bisher).

## Entscheidung AF-3: Planalter und Sperre „früherer Start“

### Option A: Bezugspunkt `job.started_at` (P), Höchstalter 600 s, Sperre unverändert

`MAX_PLAN_AGE_SECONDS` 120 → 600 (exportiert). Die Sperre `before_start >= P − 30` (`:271`) bleibt. „Kein anderer
Lauf dazwischen“ ist automatisch erfüllt, weil eine Fortsetzung (AF-2 Punkt 3) `last_start` nicht setzt.

- Vorteile: geräteübergreifend (P steht im Helfer), eine Konstante, keine neue Regel. AC-320 folgt von selbst,
  weil `buildPlan` den Helfer prüft, nicht `launch`. Das Verlaufsfenster beginnt ohnehin bei P − 60 s (V-3).
- Nachteile: Das Restrisiko „Raumstart in der App kurz nach einem eigenen Auftrag erhält den alten Plan“ wächst
  von 120 s auf 600 s (nur, wenn der eigene Start nicht zu einem Lauf führte; F-8 fängt Ganz-Reinigungen bei
  Raumplänen ab).
- Aufwand: S.

### Option B: Bezugspunkt eigener `launch` mit dynamischer Startfrist

Der Plan gilt, solange die Startfrist (Y-1) läuft.

- Vorteile: kleineres Fehlzuordnungsfenster ohne Lebenszeichen.
- Nachteile: `launch` ist ein Sitzungsereignis; andere Geräte und das Neuladen kennen es nicht. Verletzt AC-317
  auf dem zweiten Gerät und AC-332/AC-333. AC-320 (Frist abgelaufen, Plan gilt trotzdem) wäre gebrochen.
- Aufwand: M.

### Entscheidung AF-3

**Gewählt: Option A.** Nur A ist geräteübergreifend. Die Grenzwerte sind inklusiv wie heute (`age > 600` lehnt ab,
AC-336). Die 30-s-Toleranz bleibt. `MAX_PLAN_AGE_SECONDS` bleibt eine eigene Konstante mit Kommentar zur
Beziehung zu `START_MAX_SECONDS` (gleicher Wert, andere Bedeutung: P statt `launch.at`).

## Entscheidung AF-4: Plan-Verwerfung über Status `cleaning` (F-8, AC-340)

### Option A: F-8 im Lauf nur bis zur ersten Unterbrechung

`onStatus` (`:469-473`) verwirft den Raumplan nur, wenn `run.suspended === null && !run.resumed`. Die Prüfung in
`buildPlan` (Status `cleaning` zwischen P und Laufbeginn) bleibt unverändert.

- Vorteile: Der Zweck von F-8 (Status-Sensor meldet die Ganz-Reinigung kurz nach dem Laufbeginn) bleibt erhalten.
  Eine Statusmeldung beim Weiterreinigen kann den Plan nicht mehr verwerfen, gleich was G-6 zeigt. Keine neue
  Zeitkonstante, deterministisch.
- Nachteile: Ein Fremdstart einer Ganz-Reinigung innerhalb des Fensters behält den alten Plan. Das ist durch A-3
  (Fortsetzung) ohnehin so gewollt.
- Aufwand: S.

### Option B: F-8 nur in einem festen Zeitfenster nach dem Laufbeginn (z. B. 60 s)

- Vorteile: unabhängig von Unterbrechungen.
- Nachteile: neue Konstante ohne Messgrundlage; verwirft bei verspäteter Statusmeldung je nach Takt doch oder
  verpasst F-8-Fälle.

### Option C: unverändert lassen und auf G-6 warten

- Nachteile: Fällt G-6 so aus, dass das Gerät beim Weiterreinigen `cleaning` meldet, verliert jeder Lauf mit
  Zwischenwäsche den Plan. Das Gate würde die Umsetzung blockieren.

### Entscheidung AF-4

**Gewählt: Option A**, ohne auf G-6 zu warten. Sie ist in beiden Ausgängen von G-6 richtig: Eine Fortsetzung ist
kein Fremdstart (AC-321). G-6 bestätigt nur, ob der Fall praktisch vorkommt. Der Reducer-Vertrag im
Kopfkommentar wird entsprechend ergänzt.

## Entscheidung AF-5: Replay, Ausblendregel, Verlaufsfenster

### Option A: V-3 beibehalten, Replay-Frist robust, Erweiterung auch für „kürzlich angedockt“

- **Ausblendregel** (`hidesReplayedResult`) bleibt unverändert: Ein beendeter Lauf **mit** Planzeilen wird gezeigt,
  einer ohne ausgeblendet (AC-333, AC-334). Die Ursache des Fehlers lag im Reducer, nicht in der Regel.
- **Fristen nach dem Replay** (`:489-492`): statt eines einzelnen `clock` eine Schleife „solange `nextDeadline` ≤
  `serverNow()`, `clock` zum Fristende einspeisen“, begrenzt auf 3 Durchläufe. Heute überlappen sich die Fristen
  nicht (AF-2 Punkt 6); die Schleife sichert das gegen spätere Fristen ab.
- **Fenster** bleibt `min(P, last_changed Vacuum) − 60 s` ohne Obergrenze. Nach dem Ende eines Laufs mit Plan ist P
  früher als das letzte `docked`, also deckt das Fenster den ganzen Lauf mit allen Unterbrechungen ab (Prüfbeispiel
  AC-333). Die Datenmenge wächst nicht gegenüber V-3 (NFA).
- **Erweiterung um 6 h** (`runMissing`) zusätzlich, wenn das Vacuum `docked` ist, sein `last_changed` höchstens
  `RESUME_WINDOW_SECONDS` zurückliegt und das Replay keinen Lauf zeigt. Das deckt das Öffnen während der
  Unterbrechung eines Laufs **ohne** Plan ab (AC-332, AC-334 „live“), bei dem das Fenster sonst erst beim letzten
  `docked` begänne.

- Vorteile: kleinste Änderung, ein Nachspielpfad. AC-333 ohne feste Zeitgrenze bis zur Recorder-Aufbewahrung.
- Nachteile: In den ersten 6 Minuten nach jedem Andocken ohne Plan kostet das Öffnen einen zweiten Abruf.
- Aufwand: S.

### Option B: Ergebnis speichern (Helfer-Feld, Browserspeicher)

- Verworfen: Die Spec schließt Änderungen am Helferformat aus (Nicht-Ziele), Browserspeicher ist nicht
  geräteübergreifend, und ADR 0006 V-3 D hat das bereits abgelehnt.

### Option C: Fenster immer ab `last_changed − (RESUME_WINDOW + Reserve)`

- Verworfen: Ein Lauf dauert beliebig lange; der Laufbeginn läge oft außerhalb.

### Entscheidung AF-5

**Gewählt: Option A.** Bekannte Grenzen (README, 21f): (1) Recorder-Aufbewahrung kürzer als die Zeit seit dem
Laufbeginn → keine Auftragsanzeige (AC-155, zweiter Punkt). (2) **Helfer überschrieben ohne neuen Lauf** (Start aus
der Karte gescheitert oder sofort verworfen): Das alte Ergebnis ist live weiter sichtbar, nach dem Neuladen aber
nicht mehr rekonstruierbar, weil der Helfer nur einen Auftrag hält (Format 1).

## Entscheidung AF-6: Stopp und „Zum Dock“ geräteübergreifend

### Option A: lokal in der Sitzung (Grenze A-5)

Neues Reducer-Ereignis `{ type: "card_end", at }`. Die Karte meldet es über `runController.endFromCard()` nach
erfolgreicher Rückkehr von `stop` oder `return_home` (Steuerleiste `onAction` und Stopp-Dialog `onStopDialogDock`);
`pause` zählt nicht. Der Controller hält das letzte Ereignis wie `ownLaunch` im Speicher (`ownEnd`), speist es nach
jedem Replay erneut ein und verwirft es bei `reset`. Reducer: Bei unterbrochenem Lauf sofort
`finish(run, suspended.returned)`; bei aktivem Lauf `end_requested = true`, und das nächste `docked`/`idle` beendet
sofort ohne Fenster mit der bisherigen Bewertung. Ohne aktiven Lauf: keine Wirkung. Ein späteres `cleaning` ist
ein neuer Laufbeginn (AC-327).

- Vorteile: kein Formatwechsel, ältere Karten unberührt, klein, gleiche Technik wie `launch`.
- Nachteile: Andere Geräte und das Neuladen sehen das Ende erst beim nächsten beendenden Wechsel bzw. nach dem
  Fenster (A-5). Ein Fremdstart im Fenster kann dort als Fortsetzung erscheinen.
- Aufwand: S.

### Option B: Ende-Markierung im Auftrags-Helfer (Format 2 oder Zusatzfeld)

- Vorteile: geräteübergreifend und im Verlauf sichtbar (Helfer-`last_changed`).
- Nachteile: Ältere Karten (v0.3.3 bis v0.4.2) lehnen jedes zusätzliche Feld ab und verlieren die Raumanzeige
  (ADR 0009, W-1 B). Ein Ganz-Haus-Plan mit 79 Räumen füllt 255 Zeichen schon. Ein zweiter Schreibzugriff auf den
  Helfer bei jedem Stopp, Fehlerfälle bei Nicht-Admins (ADR 0006 Risiko 9). Das widerspricht dem Nicht-Ziel der
  Spec und der Entscheidung in ADR 0009.
- Aufwand: L.

### Option C: Kontext der Zustandsänderung aus dem Logbuch (`context_service` `vacuum.stop`/`return_to_base`)

- Vorteile: kein Helferformat.
- Nachteile: zusätzlicher Abruf (Logbuch statt Verlauf), Recorder-abhängig, und er erfasst **jeden**
  HA-Dienstaufruf (Automationen, andere Dashboards), nicht „aus der Karte“. Das wäre eine Spec-Änderung. Die
  Verfügbarkeit der Kontextfelder ist nicht geprüft.
- Aufwand: M–L.

### Entscheidung AF-6

**Gewählt: Option A.** AC-327 gilt für die beendende Kopie in der laufenden Sitzung; A-5 ist die dokumentierte
Grenze. Das Ergebnis selbst (Zeilen, Status, Kennzeichnung, Endzeit aus dem Sensor) ist auf allen Geräten gleich,
nur der Zeitpunkt des Erscheinens weicht ab. Option C ist Erweiterungspunkt, falls Nutzer die Verzögerung auf
zweiten Geräten melden.

## Entscheidung E-5: Eigener Start während einer Unterbrechung (AC-341, Nutzer 2027-01-02)

Die Spec regelt nicht, was passiert, wenn der Nutzer während einer Unterbrechung **aus der Karte** einen neuen
Auftrag startet (z. B. Lauf von außen beendet, 3 Minuten später neuer Raumstart). Wörtlich nach AC-321/AC-326 wäre
das eine Fortsetzung, und der neue Plan ginge verloren. Das widerspricht AC-317. Vorgeschlagene Regel, die ohne
Formatwechsel geräteübergreifend wirkt:

- **Lokal:** `launch` bei unterbrochenem Lauf beendet ihn zuerst (`finish(run, suspended.returned)`) und zeigt dann
  `starting` (heute ignoriert `onLaunch` einen aktiven Lauf).
- **Andere Geräte und Replay:** Ein `plan`-Ereignis mit **neuem** Auftrag (`started_at` ungleich dem bisherigen
  Helfer-Auftrag und `≥ suspended.since − 30 s`) beendet den unterbrochenen Lauf ebenso. Das nächste `cleaning` ist
  dann ein Laufbeginn mit Planprüfung nach AC-317.

**Entschieden (Nutzer 2027-01-02):** Ein neuer Start aus der Karte im Fenster beendet den unterbrochenen Lauf
und beginnt einen neuen Lauf mit dem neuen Plan (Spec AC-341). Konsequenz: Der Reducer-Teil (`onLaunch` und
`plan` bei gesetztem `suspended`) gehört zu 21b; der Controller-Teil (eigener `launch` und neuer Helfer im Replay
bzw. auf dem zweiten Gerät ergeben dasselbe Ende und denselben neuen Lauf) wird in 21d geprüft.

## Entscheidung AF-7: Neuer Start während einer Unterbrechung auf anderen Geräten und im Replay (AC-341)

Nachtrag 2027-01-02 zum aktualisierten Spec-Entwurf (AC-341, E-5). Präzisiert den zweiten Punkt von E-5 oben.

**Befund im Bestand:**

- Der Reducer verarbeitet `plan` heute als „Helfer übernehmen, dann `adoptLatePlan`“ (`run-reducer.ts:529-533`,
  `:483-498`). `adoptLatePlan` wirkt nur auf einen aktiven Lauf **ohne** Plan und nur mit einem Auftrag, den
  `buildPlan` für diesen Lauf annimmt (`-30 ≤ started − started_at`, AC-141).
- Ein `plan`-Ereignis entsteht nicht nur beim Schreiben des Helfers, sondern bei **jeder** Änderung der Signatur
  aus Helfertext, gewählter Karte und Raumliste (`run-controller.ts:384-402`): Kartenwechsel, nachgeladene Karten
  (`get_maps`) oder ein Neustart von HA (neues `last_changed` des Helfers) erzeugen ein `plan` mit **demselben**
  Auftrag. Ein Neuschreiben mit identischem Text ändert den Zustand nicht und erzeugt kein Ereignis.
- Im Replay gibt es genau **ein** `plan`-Ereignis, datiert auf `last_changed` des Helfers, mit dem aktuellen
  Inhalt (`:483-484`, `:394`). Der „bisherige Helfer-Auftrag“ aus E-5 ist dort unbekannt (`machine.helper` ist vor
  diesem Ereignis `null`). Ein Vergleich „ungleich dem bisherigen Auftrag“ allein trägt deshalb nicht.
- Die Karte schreibt den Helfer **vor** dem Start-Aufruf (`roborock-card.ts` `shareJob` → `send`); `started_at`
  ist die Browserzeit beim Tippen (P2).

### Option A: Zeitkriterium am Auftrag im Ereignis `plan`, nur bei gesetztem `suspended`

Ein `plan`-Ereignis beendet den unterbrochenen Lauf mit `finish(run, suspended.returned)` und übernimmt danach
den Helfer, wenn **alle** Bedingungen gelten:

1. `run.suspended !== null` (nur in der Unterbrechung; im aktiven, nicht unterbrochenen Lauf bleibt `plan`
   unverändert),
2. `event.job !== null`,
3. `event.job.started_at ≥ suspended.since − MAX_PLAN_LEAD_SECONDS` (Auftrag während der Unterbrechung
   geschrieben, 30 s Uhrtoleranz wie AC-78),
4. `event.job.started_at > run.started + MAX_PLAN_LEAD_SECONDS` (Auftrag ist für diesen Lauf **kein** später Plan:
   `buildPlan` würde ihn mit `age < −30` ablehnen).

Sonst gilt der bisherige Pfad (Helfer übernehmen, `adoptLatePlan`). Die Karten-Übereinstimmung (`map_flag`) zählt
für das Ende nicht: Auch ein Start auf einer anderen Karte ist ein neuer Start; ob der neue Lauf Zeilen bekommt,
entscheidet wie bisher `buildPlan` beim Laufbeginn.

- Vorteile: rein und deterministisch, kein neuer Zustand, kein neues Ereignis, kein Formatwechsel. Wirkt live
  (zweites Gerät), im Replay (auch mit der AF-5-Erweiterung „kürzlich angedockt“) und auf der startenden Kopie
  gleich, weil alle nur den Helfer-Zeitpunkt P2 sehen. Bedingung 4 macht die Regel **disjunkt** zu `adoptLatePlan`
  (AC-141): Jeder Auftrag, den `buildPlan` dem laufenden Lauf noch zuordnen könnte, beendet ihn nicht. Bedingung 3
  schließt alle Wiederholungen des alten Auftrags aus (Kartenwechsel, Raumliste, HA-Neustart), weil dessen
  `started_at` vor dem Laufbeginn bzw. höchstens 30 s danach liegt. Bedingung 4 garantiert zugleich, dass die
  Sperre „früherer Start“ (`before_start = run.started < P2 − 30`, `:271`) den neuen Plan beim folgenden Laufbeginn
  nicht blockiert (AC-341, zweiter Punkt).
- Nachteile: Ein Helfer, der während der Unterbrechung geschrieben wird, ohne dass ein Lauf folgt (Start aus der
  Karte gescheitert, Helfer danach per `releaseJob` zurückgesetzt), beendet den unterbrochenen Lauf trotzdem, auch
  auf der startenden Kopie (das `plan`-Ereignis kommt live vor der Fehlermeldung). Uhrversatz > 30 s zwischen
  Browser (P2) und Server (`since`) verhindert das Ende auf anderen Geräten (Risiko 7).
- Aufwand: S (eine Verzweigung in `reduce`/`plan`, eine Hilfsfunktion `endsBySuspendedPlan`).

### Option B: Unterscheidung nur über die Unterbrechung (jedes `plan` mit Auftrag beendet)

- Vorteile: trivial.
- Nachteile: Kartenwechsel, nachgeladene Karten oder ein HA-Neustart während der Stationsphase beenden den Lauf
  fälschlich; die folgende Fortsetzung wird ein neuer Lauf ohne Plan. Bricht AC-321 und AC-332. Verworfen.

### Option C: Plan-Identität am Lauf (`Run.job_at` = `started_at` des zugeordneten Auftrags) und Vergleich

Der Lauf merkt sich den Auftrag, mit dem er begann; ein `plan` mit anderem `started_at` beendet ihn.

- Vorteile: explizit, unabhängig von Zeitvergleichen.
- Nachteile: Ein Lauf **ohne** Plan (AC-341 „mit oder ohne Plan“) hat keine Identität, also beendet ihn jede
  Wiederholung des alten Auftrags. Im Replay nach überschriebenem Helfer (AF-5 Grenze 2) hat auch der Lauf mit
  Plan keine. Braucht zusätzlich die Zeitbedingungen aus A, also neuer Zustand ohne Gewinn. Verworfen.

### Option D: eigenes Ereignis `card_start` bzw. Markierung im Helfer

- Lokal ist `card_start` dasselbe wie `launch` (das E-5 bereits verwendet), für andere Geräte wirkungslos, weil
  Sitzungsereignisse nicht im Verlauf stehen. Eine Markierung im Helfer wäre ein Formatwechsel (ADR 0009, Nicht-Ziel
  der Spec). Verworfen, aus denselben Gründen wie AF-6 Option B.

### Entscheidung AF-7

**Gewählt: Option A.** Sie ist die einzige Variante ohne neuen Zustand, die geräteübergreifend wirkt und
nachweisbar nicht mit AC-141 kollidiert. Festlegungen:

1. Die Prüfung steht in `reduce` im Fall `plan` **vor** dem Übernehmen des Helfers und vor `adoptLatePlan`. Nach
   dem Ende ist der Lauf inaktiv, `adoptLatePlan` bleibt wirkungslos; der Helfer wird übernommen und steht dem
   nächsten `startRun` zur Verfügung.
2. Das folgende `cleaning` ist ein Laufbeginn (`previous` ist `docked` bzw. `idle`; AF-2 Punkt 3 greift nicht, weil
   kein aktiver Lauf mehr unterbrochen ist) mit Planprüfung nach AC-317.
3. **Startende Kopie:** `onLaunch` beendet wie in E-5 festgelegt. Reihenfolge `plan` vor `launch` (üblich, weil der
   Helfer vor dem Aufruf geschrieben wird) und `launch` vor `plan` ergeben dasselbe: Wer zuerst kommt, beendet;
   das zweite Ereignis trifft keinen unterbrochenen Lauf mehr. Im Replay der startenden Kopie gilt dasselbe
   (`ownLaunch` mit `RANK` 6 nach `plan`).
4. **Ohne Helfer** (nicht konfiguriert oder Schreiben gescheitert) beendet nur `launch` auf der startenden Kopie;
   andere Geräte und das Replay ohne `ownLaunch` zeigen eine Fortsetzung (dokumentierte Grenze AC-341, README 21f).
5. **Ergebnis des alten Laufs auf anderen Geräten:** Live ist zwischen P2 und dem Laufbeginn das Ergebnis des
   unterbrochenen Laufs sichtbar (AC-324 Ausnahme), im Replay ist es ausgeblendet, weil der Helfer überschrieben ist
   und der Lauf keine Planzeilen hat (AF-5 Grenze 2, `hidesReplayedResult`). Ab dem Laufbeginn zeigen alle den neuen
   Lauf (AC-341, dritter Punkt). Der Unterschied vor dem Laufbeginn liegt außerhalb von AC-341 und wird hingenommen.
6. Replay-Fenster: Nach dem Laufbeginn liegt es ab `min(P2, last_changed) − 60 s`, der alte Lauf liegt meist
   außerhalb und der neue Lauf entsteht ohne die Regel. Die Regel wirkt im Replay vor allem bei der
   AF-5-Erweiterung „kürzlich angedockt“ (Öffnen während der Unterbrechung nach P2) und bei Läufen, deren
   Unterbrechung weniger als 60 s vor P2 begann.

**Abgleich AF-6:** AF-7 ändert `card_end` nicht. Ein Start aus der Karte nach einem Beenden aus der Karte trifft
lokal keinen aktiven Lauf mehr (AC-327); auf anderen Geräten, die das Beenden nicht kennen (A-5), erkennt die Regel
A den neuen Start am Helfer wie bei jeder anderen Unterbrechung. Die Grenze A-5 betrifft damit nur noch
**Fremdstarts** (App, Taste, Automation) im Fenster, nicht Starts aus der Karte mit Helfer. Das widerspricht der
Spec nicht (A-5 spricht von Fremdstarts).

**Gültigkeit bestehender AC:**

- **AC-141** (später Plan) bleibt unverändert gültig: Bedingung 4 schließt jeden Auftrag aus, den `adoptLatePlan`
  übernehmen könnte; im aktiven, nicht unterbrochenen Lauf greift die Regel nie.
- **AC-142** (`unavailable`/`unknown` ändert nichts) bleibt gültig; die Regel hängt nur am `plan`-Ereignis.
- **AC-145** (Laufbeginn ersetzt das alte Ergebnis) bleibt gültig und ist der Mechanismus für den neuen Lauf; die
  Änderung aus der Spec-Tabelle (Fortsetzung in der Unterbrechung, außer AC-341) wird genau durch AF-2 Punkt 3 plus
  diese Regel umgesetzt.

**Auswirkung auf die Inkremente:**

- **21b** (Reducer, AC-341 Reducer-Teil): zusätzlich zur `onLaunch`-Änderung die Regel A. Tests (Unit, Reducer):
  Prüfbeispiel AC-341 wörtlich (Plan A Räume 1, 2; `returning` → `docked` bei D; `plan` B bei D + 120; `cleaning`
  bei D + 200 → neuer Lauf mit Raum 3 „offen“, keine Zeile aus A); `launch` in der Unterbrechung → `starting` mit den
  Zeilen von B, danach `cleaning` → Lauf mit B; beide Reihenfolgen `plan`/`launch` ergeben dieselbe Ansicht;
  `plan` mit **demselben** Auftrag in der Unterbrechung (Kartenwechsel, Raumliste) → keine Wirkung, `cleaning` ist
  Fortsetzung (AC-321); `plan` mit altem Auftrag, datiert in der Unterbrechung (HA-Neustart) → Fortsetzung;
  `plan` mit `job: null` → Fortsetzung; Grenzwerte Bedingung 3 (`since − 30` beendet, `since − 31` nicht) und
  Bedingung 4 (kurzer Lauf: Auftrag mit `started_at = run.started + 30` beendet nicht, ein Lauf ohne Plan übernimmt
  ihn als späten Plan nach AC-141); `plan` mit neuem Auftrag im aktiven, nicht unterbrochenen Lauf → unverändertes
  Verhalten; Lauf **ohne** Plan in der Unterbrechung wird ebenso beendet. Bestehende Tests zu AC-141, AC-142 und
  AC-145 bleiben ohne Änderung der Erwartungen grün (Reviewer prüft das).
- **21d** (Controller, AC-341 Controller-Teil): zweites Gerät live (Helferwechsel in der Unterbrechung → Ende →
  `cleaning` → Lauf B); Neuladen nach dem Laufbeginn → Lauf B; Neuladen in der Unterbrechung nach P2 (Erweiterung
  „kürzlich angedockt“) → alter Lauf beendet und ausgeblendet, danach live Lauf B; startende Kopie nach Replay mit
  `ownLaunch` → dieselbe Ansicht wie live; ohne Helfer: startende Kopie Lauf ohne Plan, zweites Gerät Fortsetzung
  (Grenze). Keine neue Controller-Logik nötig; 21d prüft nur das Zusammenspiel.
- Umfang 21b wächst um etwa 15 bis 25 Zeilen Produktivcode; der Schnitt bleibt.

## Modul- und Komponentenzuschnitt

| Ort | Änderung |
|---|---|
| `src/core/run-reducer.ts` | `RESUME_WINDOW_SECONDS`, `MAX_PLAN_AGE_SECONDS = 600` (exportiert); `Run.suspended`, `Run.resumed`, `Run.end_requested`; `onVacuum` (Unterbrechung, Fortsetzung vor Laufbeginn-Prüfung); `settle` (Ablauf, Grenzwertregel); `nextDeadline` (Minimum dreier Fristen); `onRoom` (keine Meldung in Unterbrechung); `onStatus` (F-8 nur vor erster Unterbrechung); `onLaunch` und `plan` (E-5); Ereignis `card_end`; `RunView.interruption`, `DOCK_NOTE_STATUSES`; Vertragskommentar. |
| `src/run-controller.ts` | `endFromCard()`, `ownEnd` (Wiedereinspeisen im Replay und `fallBack`, Abräumen bei `reset`); `RANK` für `card_end` (nach `launch`, Reihenfolge ist für das Ergebnis gleichgültig); Fristschleife nach dem Replay; `runMissing` mit „kürzlich angedockt“; Klassenkommentar. |
| `src/roborock-card.ts` | Nach erfolgreichem `stop`/`return_home` (`onAction`, `onStopDialogDock`) `runController.endFromCard()`; `interruption` an `RunListState` durchreichen. |
| `src/ui/run-list-view.ts`, `src/ui/styles.ts` | Zusatztext im Auftragskopf, ohne Höhensprung (Vorgabe ui-designer). |
| `src/i18n.ts` | vier Texte de/en (AC-329). |

Keine neue Abhängigkeit, nichts nach `packages/`.

## Datenfluss und Zustand

- **`hass`-Entitäten:** unverändert Vacuum, Raum-Sensor, Status-Sensor, Fehler-Sensor, Auftrags-Helfer,
  Karten-Select, `last_clean_end`. Der Status-Sensor liefert jetzt zusätzlich den Zusatztext.
- **Live:** `hass` → `RunController.sync` → `vacuum`-Ereignis `docked` → Reducer setzt `suspended` →
  `nextDeadline` = `since + 360` → Controller stellt seinen einen Timer → entweder `cleaning` (Fortsetzung) oder
  `clock` am Fristende → `finish` → `selectRunView` → Ergebnis. Stopp/„Zum Dock“ aus der Karte → `card_end`.
- **Neuladen/zweites Gerät:** Verlauf ab `P − 60 s` → frischer Reducer → dieselben Ereignisse → abgelaufene Frist
  sofort per `clock`, laufende Frist per Timer (AC-332).
- **Zustand:** nur im serialisierbaren Reducer-Zustand; `ownEnd` und `ownLaunch` im Controller-Speicher. Nichts im
  Helfer, nichts im Browser.

## Abhängigkeit zur Laufmodus-Umsetzung (ADR 0009, 20c/20d)

Beide ändern Reducer und Controller. **Reihenfolge: diese Fehlerbehebung (21a–21d) vor 20c/20d.** Gründe: AC-297
hängt von AC-333 ab; 20c ist ohnehin durch G-5 blockiert; die Testmigration (Ende nach Fenster) fände sonst zweimal
statt, weil 20c-Tests auf der alten Ende-Semantik entstünden.

Berührungspunkte und wie Konflikte vermieden werden:

| Stelle | 21 (dieses ADR) | 20c/20d (ADR 0009) | Regel |
|---|---|---|---|
| `startRun` | unverändert; Fortsetzung läuft nicht hindurch | Schnappschuss `mode` | 20c hängt den Schnappschuss nur an `startRun`; keine Neubewertung bei Fortsetzung (AC-292). |
| `RunView` | `interruption` | `mode` | additiv. |
| `RANK` | `card_end` | `mode` | additiv; `mode` bleibt auf Rang von `plan`. |
| `hidesReplayedResult` | unverändert | Wiedereinspeisen je Teilwert | 20d ändert nur den Wiedereinspeise-Teil. |
| `windowStart`/`runMissing` | „kürzlich angedockt“ | Attributabruf im selben Fenster | 20d übernimmt Start und Erweiterung unverändert. |
| ADR 0009 Kontext „Abhängigkeit“ | löst sie | – | Nachtrag in ADR 0009 nicht nötig; Verweis in 21f. |

## Gerätetest-Gate G-6

G-6 blockiert **keine** Umsetzung (Fenster und Planalter sind Nutzerentscheidungen, AF-4 ist unabhängig vom
Ausgang). Es muss vor der Abnahme 21f vorliegen. Protokoll als Nachtrag in diesem ADR:

| Punkt | Prüfung | Erwartung | Rückfall, wenn abweichend |
|---|---|---|---|
| (a) | Lauf mit ≥ 2 Zwischenwäschen: Vacuum-Folge, Statuswerte, Dauer je Stationsphase | `returning` → `docked` → `cleaning`, Dauer < 360 s | Längere Wäschen: Rückfrage an den Nutzer zur Konstante (Spec AC-335 nachziehen); `idle` zwischendurch ist durch AF-2 Punkt 3 abgedeckt. |
| (a') | Status-Sensor beim Weiterreinigen | `segment_cleaning` o. Ä. | `cleaning`: durch AF-4 bereits abgedeckt, nur Vertragstest ergänzen. |
| (a'') | Statuswerte an der Station | Werte aus AC-329 | Weitere Werte in `DOCK_NOTE_STATUSES` und i18n ergänzen (Spec AC-329 ergänzen, nicht ersetzen). |
| (b) | Vorwäsche > 120 s vor dem Laufbeginn | Laufbeginn ≤ 600 s nach P | > 600 s: bekannte Grenze (README). |
| (c), (d) | Neuladen nach dem Ende, zweites Gerät während der Unterbrechung und danach | wie live | Abweichung = Fehler, zurück an `/tdd`. |
| (e) | Nachladen mitten im Lauf | kommt vor und < 360 s, oder kommt nicht vor | > 360 s: wie (a). |
| (f) | Stopp und „Zum Dock“ aus der Karte: Folgezustände, Anzeige auf zweitem Gerät | Stopp → `idle` (sofort auf allen Geräten), „Zum Dock“ → `returning` → `docked` (andere Geräte nach dem Fenster, A-5) | Bestätigt A-5; README-Text anpassen. |
| (g) | `last_clean_end` bei Zwischenwäsche und beim Ende | ändert sich erst beim Auftragsende, etwa = letztes `docked` | Ändert er sich bei jeder Wäsche: unschädlich (Anzeige erst nach dem Ende). Bleibt er hinter dem Ende zurück: AC-323 als Grenze, oder Nachtrag „Endzeit aus `suspended.since`“ (`RunView.ended_at`). |

## Konsequenzen

**Einfacher:** Der Lauf entspricht dem Geräteauftrag, die Zusage „bis zum nächsten Start“ gilt auch für Geräte mit
Moppwäsche, und AC-297 der Laufmodus-Spec wird ohne weitere Änderung erfüllbar.

**Schwerer:** Der Reducer hat eine dritte Frist und zwei neue Laufflags. Jedes Ende erscheint bis zu 6 Minuten
später. Die Testmigration betrifft viele bestehende Dateien.

**Beobachten:** Ergebnis von G-6, Meldungen über „Ergebnis erscheint spät“ und über Unterschiede zwischen Geräten
nach Stopp (A-5).

**Erweiterungspunkte:** weitere Stationsstatus (`DOCK_NOTE_STATUSES`); Fensterlänge als Konstante; Logbuch-Kontext
(AF-6 C); `RunView.ended_at` aus dem Reducer (G-6 g).

**Später teuer:** ein geräteübergreifendes Ende-Signal (Format 2, siehe ADR 0009); Anzeige pro Durchgang oder
Zwischenwäsche (Nicht-Ziel); ein Verlauf früherer Läufe.

## Risiken

1. **Verzögertes Ende (entschieden):** bis zu 360 s nach jedem regulären oder von außen beendeten Lauf, auch ohne
   Moppwäsche. Gegenmittel: Stopp/„Zum Dock“ aus der Karte sofort; README.
2. **Wäsche oder Nachladen > 360 s:** Lauf zerfällt in zwei, der zweite ohne Plan (G-6 a/e).
3. **Planalter 600 s:** Raumstart aus der App bis 10 Minuten nach einem eigenen, nicht angelaufenen Auftrag kann
   den alten Plan erhalten. Selten, hingenommen; README aktualisiert die Angabe „120 s“.
4. **Uhrversatz N-4:** Bei nicht korrigiertem Browser-Vorlauf von 15 bis 80 s feuert der Timer entsprechend zu früh.
   Ein `cleaning` in den letzten ≤ 80 s des Fensters erscheint live als neuer Lauf, nach dem Neuladen als
   Fortsetzung (das Replay heilt es, weil das echte `cleaning` aus dem Verlauf vor dem `clock` einsortiert wird).
   Hingenommen wie N-4.
5. **Testmigration schwächt Tests:** Der Reviewer prüft, dass migrierte Tests nur den Fensterablauf ergänzen und
   keine Erwartungen ändern, außer den in der Spec-Tabelle genannten (AC-76, AC-142, AC-145, AC-153, AC-177,
   AC-178).
6. **A-5:** Ende nach Stopp aus der Karte erscheint auf anderen Geräten später; Fremdstart im Fenster dort als
   Fortsetzung.
7. **E-5 über den Helfer:** Ein neuer Auftrag, dessen `started_at` wegen Uhrversatz mehr als 30 s vor dem
   Beginn der Unterbrechung liegt, beendet sie auf anderen Geräten nicht (dort Fortsetzung bis zum Fenster).
8. **AF-7 bei gescheitertem Start:** Schreibt die Karte den Helfer während einer Unterbrechung und scheitert der
   Start-Aufruf, ist der unterbrochene Lauf auf allen Geräten beendet (auch auf der startenden Kopie). Ein späteres
   `cleaning` ist ein neuer Lauf, nach `releaseJob` ohne Plan. Selten (aktiver Nutzerwunsch nach einem neuen
   Auftrag), hingenommen; README-Grenze in 21f zusammen mit AF-5 Grenze 2.

## Teststrategie

| Schicht | Inhalt |
|---|---|
| Unit (Reducer) | Prüfbeispiel AC-333 wörtlich als Ereignisfolge (ein Lauf, Plan, `completed`/`aborted` erst nach `D + 360`); AC-317/AC-336 (152 s, 600 s, 601 s), AC-318, AC-319 (Fremdlauf dazwischen), AC-320 (Startfrist abgelaufen, Plan gilt); AC-321 (Zeilenstatus, `started_at` bleiben), AC-322 (Bewertung aus `returning` bzw. direktem `docked`), AC-325, AC-326, AC-335 (`cleaning` bei `D + 360` Fortsetzung, `D + 361` neuer Lauf; `clock` am Fristende beendet), AC-337 (`unavailable` im Fenster), AC-338 (`idle`/`returning`/`paused`/`error` im Fenster; `idle` ohne `docked` beendet sofort; `idle` → `cleaning` im Fenster ist Fortsetzung), AC-339 (Vorwert-Frist ruht), AC-330 (Raumwechsel im Fenster kein Besuch, danach nächste Änderung zählt), AC-340 (Status `cleaning` nach Fortsetzung verwirft nicht, vor erster Unterbrechung weiterhin F-8), `interruption` je Statuswert inkl. Rohwert-Rückfall und nur bei `docked` (AC-329, AC-331), `card_end` in Unterbrechung und im aktiven Lauf (AC-327), E-5, `nextDeadline` in allen Kombinationen. |
| Unit (Controller) | Fake-Verlauf mit den Nutzerdaten: Neuladen während `cleaning`, während einer Unterbrechung (verbleibende Frist, Timer) und am nächsten Tag ergibt dieselbe Ansicht wie live (AC-332, AC-333); Lauf ohne Plan: live Ergebnis, nach Neuladen ausgeblendet, während Unterbrechung sichtbar (AC-334, Erweiterung „kürzlich angedockt“); `ownEnd` überlebt ein Replay (Warten auf Räume); Fristschleife. |
| Komponente (happy-dom) | Zusatztext je Status de/en, kein Tippziel, Teil des Laufstatus für Screenreader, nicht in `starting`/`paused`/Ergebnis (AC-328, AC-329, AC-331); Stopp bzw. „Zum Dock“ erfolgreich → sofort Ergebnis, gescheitert → kein Ende (AC-327); keine Höhenänderung des Kopfes zwischen laufend und unterbrochen (DOM-Struktur, Maß im E2E). |
| E2E (`e2e-ha/`) | Mock-Verlauf mit Unterbrechungen: Neuladen nach dem Ende zeigt den Auftrag (AC-333); Kopfhöhe laufend/unterbrochen bei 320/600/1 000 px, Kontrast Hell/Dunkel, `prefers-reduced-motion` (AC-331, UI-Anforderungen). |
| Gerätetest | G-6 (a) bis (g), manuell, Nachtrag in diesem ADR. |
| Bewusst nicht | Echte Stationsdauern automatisiert; Uhrversatz-Randfälle über N-4 hinaus; geräteübergreifendes Ende nach Stopp (Grenze A-5); Recorder-Aufbewahrung; Pixelvergleiche. |

## Umsetzungsreihenfolge

Richtwert 50–300 Zeilen Produktivcode je Inkrement; jedes durchläuft `/tdd` und `/spec-review`. Testmigration
gehört in das Inkrement, das die Semantik ändert.

| Nr. | Inhalt | AC | Abhängig | ui-designer | Modell (Tests/Impl./Review) |
|---|---|---|---|---|---|
| 21-G6 | Gerätetest G-6 (a) bis (g), Nachtrag hier | Gate für Abnahme 21f | – | nein | – |
| 21a | Planalter 600 s (AF-3), Grenzwerte, Migration der 120-s-Tests | AC-317, AC-318, AC-319, AC-320, AC-336 | – | nein | sonnet/sonnet/sonnet |
| 21b | Reducer-Kern Unterbrechung: `suspended`, Fortsetzung, Ablauf über `nextDeadline`/`settle`, Bewertung, Räume ruhen, Vorwert ruht, neuer Start im Fenster beendet (E-5, `onLaunch`/`plan`); Migration der Reducer-Tests (Fensterablauf ergänzen) | AC-321, AC-322, AC-324, AC-325, AC-326, AC-330, AC-335, AC-337, AC-338, AC-339, AC-341 (Reducer) | 21a | nein | sonnet/sonnet/**opus** (Kern, hohe Regressionsgefahr) |
| 21c | Reducer-Ergänzungen: `RunView.interruption` + `DOCK_NOTE_STATUSES`, `card_end`, F-8-Abgrenzung (AF-4) | AC-327 (Reducer), AC-329 (Zuordnung), AC-331 (nur `docked`), AC-340 | 21b | nein | sonnet/sonnet/sonnet |
| 21d | Controller und Karte: `endFromCard`/`ownEnd`, Aufrufe nach Stopp/„Zum Dock“, Fristschleife, `runMissing` „kürzlich angedockt“; Migration der Controller-Tests; Nutzerdaten-Replay; E-5 live, im Replay und auf zweitem Gerät | AC-327 (lokal), AC-332, AC-333, AC-334, AC-341 (Controller) | 21c | nein | sonnet/sonnet/sonnet (opus ab 250 Zeilen) |
| 21e | UI: Zusatztext im Auftragskopf, i18n de/en, Barrierefreiheit, kein Höhensprung | AC-328, AC-329 (Text), AC-331 | 21c | **ja, Vorgabe vor Rot** | sonnet/sonnet/sonnet |
| 21f | E2E, README (Grenzen: Fenster, A-5, Wäsche > 6 min, Recorder, Helfer überschrieben, Planalter), `docs/architecture.md` §8 (Phasendiagramm, Fristen, Plan-Zuordnung), Verweis in ADR 0006 Risiko 8, Spec in `roborock-card.md` einarbeiten | alle, Abnahme | 21a–21e, G-6 | nein | **Abnahme opus** |

Danach ADR 0009: 20-G5 → 20c → 20d → 20e → 20f (Abnahme opus). 21e und 20e ändern beide den Auftragskopf; 20e
übernimmt die Vorgabe aus 21e (Reihenfolge Zusatztext/Moduszeile legt der ui-designer in 20e fest).

**Release-Schnitt (entschieden, Nutzer 2027-01-02):** Fehlerbehebung (dieses ADR) und Laufmodus (ADR 0009)
erscheinen **gemeinsam als v0.4.3**. Grund: `main` enthält bereits 20a/20b (Editor-Schalter ohne Wirkung bis 20e).
Ein vorgezogenes Fehlerbehebungs-Release bräuchte einen Release-Zweig mit Rosinenpicken oder den Rückbau von 20a.
Die Versionsanhebung und der Tag folgen nach 20f, nicht schon nach 21f.

## Rückfragen

Keine offen. Release-Schnitt und E-5 sind am 2027-01-02 vom Nutzer entschieden. AF-7 ist eine technische
Umsetzungsentscheidung innerhalb von E-5/AC-341 (Nachtrag 2027-01-02), keine Nutzerfrage. Im Spec-Entwurf kann
AF-7 als geklärt markiert werden (Verweis auf diesen Abschnitt).
