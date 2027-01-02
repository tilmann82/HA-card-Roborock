# ADR 0009: Reinigungsmodus am Auftrag (v0.4.3)

- **Status:** Vorgeschlagen (Umsetzung der Quelle hängt am Gerätetest-Gate G-5)
- **Datum:** 2027-01-02
- **Spec:** docs/specs/roborock-card-v0.4.3-laufmodus-entwurf.md (AC-288 bis AC-316)
- **Bezug:** ADR 0006 (Entscheidung 2 und 3, V-3, W-1, X-2, X-3, X-8, X-9), ADR 0008 (Z-1, Z-2, Z-8),
  `docs/architecture.md` Abschnitte 4, 5, 8, 9, 12

## Kontext

Der Auftragskopf soll eine Textzeile mit dem Laufmodus zeigen: Reinigungsmodus, Saugstärke, Wisch-Modus und
Wisch-Intensität, keine Wiederholungen. Die Zeile ist sichtbar, solange der Auftrag selbst sichtbar ist. Es
gelten die Werte beim Laufbeginn (OP-2). Die Zeile lässt sich ausschalten und fehlt unter 320 px (OP-4).

Nutzerentscheidungen (2027-01-02), die hier gelten:

- OP-1 bis OP-4 wie in der Spec.
- **OP-5:** Die Rolle Wisch-Modus ist freigegeben.
- **OP-6 = C:** Fehlt die Option in einer bestehenden Konfiguration, ist sie aus. Neu hinzugefügte Karten
  (`getStubConfig`, also auch die Neuanlage über den Editor) bekommen sie eingeschaltet.
- Ein von außen gestarteter Lauf zeigt den Modus aus den Gerätewerten (AC-295).

Treiber und Randbedingungen aus dem Bestand:

- **Lauf-Erkennung** (architecture.md §8): Der reine Reducer `core/run-reducer.ts` bekommt Ereignisse mit
  HA-Serverzeit. Der `RunController` spielt nach dem Laden den Verlauf nach (`history_during_period`,
  `minimal_response`, `no_attributes`) und hängt danach Live-Ereignisse an. Dieselben Eingaben führen auf jedem
  Gerät zur selben Ansicht (AC-67). `RunView.started_at` ist der Laufbeginn in Serverzeit.
- **Auftrags-Helfer Format 1** (ADR 0006 Entscheidung 3, W-1): Die Grenze ist `min(max ?? 100, 255)`. Ein
  Raumplan braucht `16 + 3n` Zeichen, ein Ganz-Haus-Plan `18 + 3n`. Bei 255 Zeichen ist der Ganz-Haus-Plan mit
  79 Räumen **genau** voll. Der Parser ist streng: Ältere Karten lehnen jedes zusätzliche Feld ab und fallen auf
  die Anzeige ohne Plan zurück (W-1 B).
- **Select „Reinigungsmodus“ springt im Dock auf `vac_and_mop` zurück** (G-2). Live-Werte nach dem Laufende
  sagen also nichts über den beendeten Lauf.
- **Saugstärke** ist kein eigenes Select, sondern das Attribut `fan_speed` der Vacuum-Entität. Die heutige
  Verlaufsabfrage liefert keine Attribute (`no_attributes: true`). Mit `minimal_response` hätten nur die erste
  und die letzte Zeile Attribute.
- **Rolle `mop_mode`** gibt es schon: Sie wird erkannt (`core/roles.ts`, `RULES`: `select`, `translation_key`
  `mop_mode`, Vacuum-Gerät) und hat ein Editorfeld („Wischmodus“). Genutzt wird sie bisher nicht (ADR 0006
  X-2, X-8). In `config.ts` fehlt eine Domainprüfung für sie. Einen Override-Rückfall ohne Registry-Eintrag hat
  sie auch nicht; den gibt es nur für `mop_intensity` (X-9).
- **Kompaktklasse:** CSS-Container-Query unter 320 px Container- bzw. Spaltenbreite (ADR 0008, Z-4). Die
  Spalten eines Splits sind eigene unbenannte Container.
- **Editor-Texte und Konfigurationsfehler sind heute nur deutsch** (architecture.md §4, §13). AC-308 und
  AC-313 verlangen für die neue Option de/en.
- **Abhängigkeit, die hier nicht gelöst wird:** AC-297 (Ergebnis nach Neuladen) und die Zusage „bis zum nächsten
  Start“ gelten nur, soweit der beendete Auftrag selbst zuverlässig angezeigt wird. Der Fehler „letzter Auftrag
  nicht zuverlässig sichtbar“ wird separat analysiert. Dieses ADR bindet die Zeile an die bestehende
  Sichtbarkeit (`RunView.phase`). Die Regel V-3 bleibt unverändert: Ein beendeter Lauf ohne Plan, der erst im
  Verlauf auftaucht, wird ausgeblendet. Mit ihr verschwindet auch die Zeile (AC-298). Behebt die
  Fehleranalyse die Sichtbarkeit, erscheint die Zeile ohne weitere Änderung mit.

## Entscheidung 1 (AF-1): Herkunft des Laufmodus

### Option A: Gerätewerte, beim Laufbeginn eingefroren, nach Neuladen aus dem HA-Verlauf

Vier Teilwerte fließen als neuer Ereignistyp `mode` in den bestehenden Reducer: Reinigungsmodus, `fan_speed`,
Wisch-Modus und Wisch-Intensität. Beim Laufbeginn (`docked`/`idle` → `cleaning`) übernimmt der Lauf die zuletzt
bekannten Werte. Meldungen bis `MODE_SETTLE_SECONDS` nach dem Laufbeginn gelten noch, spätere ändern nichts.
Live kommen die Werte aus `hass.states`, nach dem Neuladen aus dem Verlauf (dasselbe Fenster wie heute).

- Vorteile: Ein Weg für eigene Starts und Starts von außen, also keine Widerspruchsregel. Das Helferformat
  bleibt, ältere Karten bleiben unberührt und AC-300 entfällt. Es gibt kein Längenproblem. Der Wert ist das,
  was das Gerät meldet, nicht das, was gesendet wurde. Die Regel sitzt im reinen Reducer, darum sind
  Live-Verfolgung und Neuladen gleich (AC-296). Bei einem Start aus einem Plan einer anderen Kopie passiert
  nichts Neues (AC-315).
- Nachteile: Die Korrektheit hängt an G-5, also daran, dass die Selects während `cleaning` den tatsächlichen
  Modus melden und das rechtzeitig tun. Die Saugstärke braucht einen **zweiten, parallelen Verlaufsabruf** mit
  Attributen, nur für die Vacuum-Entität. Sind die Entitäten vom Recorder ausgeschlossen oder ist der Verlauf
  schon gelöscht, fehlen nach dem Neuladen einzelne Teile (Abweichung von AC-296/AC-297 in diesem Fall; README).
- Aufwand: M (Reducer S, Controller M).
- Risiken: G-5 fällt negativ aus (siehe „Umgang mit G-5“). Die Datenmenge des Attributabrufs wächst mit dem
  Alter des Plans (Risiko 3).

### Option B: Auftrags-Helfer Formatversion 2 (eigene Starts) und Gerätewerte nur für Läufe von außen

Die startende Karte schreibt die beim Start gültigen Werte mit in den Helfer, etwa
`2|<map>|<t>|<rep>|<ids>[|h]|<mode>,<fan>,<mop_mode>,<mop_int>`. Läufe von außen brauchen trotzdem Option A.

- Vorteile: Eigene Starts sind vom Recorder unabhängig und funktionieren auch, wenn G-5 für eigene Starts
  negativ ausfällt. Für eigene Starts braucht es keinen Attributabruf.
- Nachteile: Es gibt **zwei Quellen**. A wird für AC-295 ohnehin gebraucht, B kommt als zusätzlicher Code dazu.
  Nötig wird eine Widerspruchsregel (die App ändert den Modus zwischen Karten-Start und Laufbeginn), und alle
  Kopien müssen sie gleich anwenden. **Ältere Karten (v0.3.3 bis v0.4.2) verlieren die Raumanzeige** (strenger
  Parser → Rückfall ohne Plan). Das ist eine Verschlechterung für Haushalte mit einem Wandtablet, das eine alte
  Version zwischenspeichert. AC-300 ist nicht erfüllbar: Der Ganz-Haus-Plan mit 79 Räumen füllt 255 Zeichen
  schon ohne Modus, also muss der Modus bei Platzmangel wegfallen. Gesendete Werte sind nicht unbedingt die,
  mit denen das Gerät läuft.
- Aufwand: L (Codec, Längenlogik, Rücklesen, Widerspruchsregel, Kompatibilitätstests, dazu A).
- Risiken: Rückschritt bei älteren Karten, Sonderfälle an der Längengrenze.

### Option C: Kombination – B als Vorrang für eigene Starts, A als Ersatz

Wie B, aber mit der Regel „Helferwerte gewinnen, wenn der Plan zum Lauf gehört, sonst Gerätewerte“.

- Vorteile: Die größte Robustheit, wenn G-5 nur teilweise gilt.
- Nachteile: Der gesamte Aufwand von A und B. Im Widerspruchsfall zeigt die Karte gesendete statt gemeldete
  Werte. Der Rückschritt bei älteren Karten bleibt.
- Aufwand: L. Risiko: höchste Komplexität im Lauf-Kern, der ohnehin der schwierigste Teil der Karte ist.

### Entscheidung

**Gewählt: Option A.** Sie ist die einfachste Lösung, die alle Akzeptanzkriterien erfüllt. Läufe von außen
(AC-295) brauchen sie in jedem Fall. B und C hätten nur dann einen Vorteil, wenn G-5 für **eigene** Starts negativ
ausfällt. Dafür jetzt Code zu bauen wäre Vorrat und kostete ältere Karten die Raumanzeige. B bzw. C bleibt der
dokumentierte Rückfallpfad (siehe unten). Das Format 1 des Helfers bleibt unverändert, AC-300 ist gegenstandslos.

### Zeitpunkt und Einfrieren (OP-2, AC-292 bis AC-294)

- Der **Laufbeginn** ist derselbe Übergang wie in der Lauf-Erkennung (AC-142), also `started_at` des Laufs.
- **Einfrierregel (rein, deterministisch):** Ein Teilwert des Laufs ist der letzte gemeldete Wert mit
  Zeitstempel `≤ started_at + MODE_SETTLE_SECONDS`. Spätere Meldungen ändern die Zeile nicht, auch nicht
  `unavailable` (AC-299). Bei gleichem Zeitstempel wird `mode` vor `vacuum` sortiert (Rang wie `plan`), damit ein
  Wert aus derselben Sekunde wie der Laufbeginn zählt.
- Die **Konstante `MODE_SETTLE_SECONDS`** legt G-5 (d) fest. Vorläufig gilt **0**, das heißt die Werte unmittelbar
  beim Laufbeginn. Das passt zu eigenen Starts, denn die Karte setzt den Standardmodus **vor** dem Start
  (AC-113). Zeigt G-5 (d), dass die Selects bei Starts aus der App verspätet melden, wird die Konstante auf die
  gemessene Verzögerung plus Reserve gesetzt (Nachtrag). Folge für AC-292: Eine Änderung innerhalb dieses
  Fensters gilt dann noch als Startwert. Das klärt das Hauptgespräch nach G-5 mit dem Nutzer, siehe
  „Rückfragen“.
- Ein Teilwert `unavailable`/`unknown`/leer zum Einfrierzeitpunkt zählt als „nicht ermittelbar“ (AC-291). Er
  wird **nicht** durch einen älteren Wert ersetzt.
- **`starting`** (eigener Start, Lauf noch nicht begonnen) und **`none`** haben keinen Laufmodus (AC-294,
  AC-298). Ein neuer Lauf übernimmt nie den Modus des vorigen, weil der Schnappschuss am Laufobjekt hängt.
- **Option während des Laufs eingeschaltet:** Der Reducer verfolgt den Modus immer, unabhängig von der Option
  (AC-315). Die Zeile erscheint darum sofort mit dem Modus dieses Laufs.

### Werte nach Laufende und nach Neuladen (AC-293, AC-296, AC-297)

- Die drei Selects (Reinigungsmodus, Wisch-Modus, Wisch-Intensität) kommen **in die bestehende Verlaufsabfrage**.
  Ihr Zustand ist der Wert, `no_attributes` bleibt.
- **`fan_speed`:** Ein zweiter Abruf `loadAttributeHistory(hass, vacuum, start)` läuft **parallel** zum ersten,
  im selben Fenster, nur für die Vacuum-Entität, mit `minimal_response: false` und `no_attributes: false`. Er
  liefert `fan_speed` je Zeile (Zeit `last_updated`). Scheitert er, fehlt nur der Teil Saugstärke (AC-291), es
  gibt **keinen** Rückfall des ganzen Laufs. Die Lesbarkeitsprüfung (`readable`) bleibt unverändert.
- Fenster: wie heute, 60 s vor `min(Planbeginn, last_changed des Vacuum)`, Erweiterung um 6 h nur im aktiven Fall.
  Der Laufbeginn liegt damit in allen Fällen im Fenster, in denen der Auftrag angezeigt wird, und
  `include_start_time_state` liefert den Wert, der vorher galt.
- **Versteckte Ergebnisse** (`hidesReplayedResult`): Der Controller speist heute den letzten Wert je Typ neu ein.
  Für `mode` muss das der letzte Wert **je Teilwert** sein, sonst gehen drei der vier verloren.
- **Verlauf nicht lesbar (AC-80, `fallBack`):** Die Live-Werte gehen mit ihren Stempeln ein, bei Selects
  `last_changed`, bei `fan_speed` `last_updated` der Vacuum-Entität. Der Laufbeginn wird wie heute aus dem
  Live-Zustand erzeugt. Die Einfrierregel gilt unverändert: Ein Wert, dessen letzte Änderung nach dem Fenster
  liegt, ist „nicht ermittelbar“. So zeigt die Zeile, was live ermittelbar ist (Randfall der Spec).
- **Live-Ereignisse:** Für die Selects gilt wie bei den übrigen Rollen `state@last_changed`. Bei `fan_speed`
  entsteht ein Ereignis nur, wenn sich der **Wert** ändert, mit dem Stempel `last_updated`. Andere
  Attributänderungen der Vacuum-Entität erzeugen kein Ereignis.

### Umgang mit dem Gerätetest-Gate G-5

G-5 läuft **vor** Inkrement 20c (Quelle). Die Inkremente 20a und 20b hängen nicht davon ab. Protokoll am
Referenzgerät, Ergebnis als Nachtrag in diesem ADR:

| Punkt | Prüfung | Erwartung für Option A |
|---|---|---|
| (a) | Eigener Raumstart mit Standardmodus `mop`: Verlauf der drei Selects und von `fan_speed` um den Laufbeginn | Während `cleaning` steht `mop` und die Wisch-Werte des Laufs an, kein Rücksprung vor dem Laufende |
| (b) | Ganz-Haus-Start | wie (a) |
| (c) | Start aus der App mit abweichendem Modus und abweichender Stärke | Die Selects zeigen die App-Werte während `cleaning` |
| (d) | Abstand zwischen dem `cleaning`-Stempel des Vacuum und dem Wechsel der Selects bzw. von `fan_speed` bei (a) bis (c) | ergibt `MODE_SETTLE_SECONDS` (0, wenn der Wechsel vor dem Laufbeginn liegt) |
| (e) | `history_during_period` mit Attributen: `fan_speed` in den Vacuum-Zeilen vorhanden; Selects aufgezeichnet | ja |
| (f) | `translation_key` des Wisch-Modus-Selects in der Registry | `mop_mode` |

**Rückfall je Ergebnis:**

- (d) mit Verzögerung: Konstante setzen, AC-292 nach Rückfrage präzisieren. Die Architektur bleibt.
- (c) negativ (App-Starts melden den tatsächlichen Modus nicht): AC-295 ist nicht erfüllbar. Die Spec muss
  nachgezogen werden, etwa „Läufe von außen ohne Zeile“. Über `/discover` mit dem Nutzer klären. Kein Wechsel
  der Quelle für eigene Starts.
- (a)/(b) negativ (auch eigene Starts melden falsch): ADR-Nachtrag mit Option C. Die Quelle sitzt hinter
  `RunView.mode`, darum bleiben Zeile, Option und Rendering (20a, 20b, 20e) unverändert.
- (e) negativ für `fan_speed`: Die Saugstärke fehlt nach dem Neuladen (AC-291). Als „Bekannte Grenze“ ins README,
  oder Nachtrag mit Option C, je nach Nutzerwunsch.
- (f) abweichend: einen Schlüssel in `RULES` ergänzen (Erweiterungspunkt).

## Entscheidung 2: Schalt-Option (Name, Form, Ort, Vorgabe)

### Optionen

- **A: Flacher Boolean `show_job_mode`** auf oberster Ebene. Im Editor steht er im Aufklapper „Layout“ direkt
  unter den Bereichs-Schaltern. Vorteile: einfachste Prüfung, passt zu `map_height_follows_width`, die Semantik
  der Bereichsprüfung bleibt unberührt. Nachteile: ein weiterer Schlüssel auf oberster Ebene. Aufwand S.
- **B: Schlüssel in `areas`** (`areas: { job: true, job_mode: true }`). Verworfen: Die Meldung „Unbekannter
  Bereich … Gültig: map, job, controls, dock“ und die Regel „alle `false` = Fehler“ (AC-246, AC-249) vermischen
  sich mit einem Nicht-Bereich. Der Editor sperrt den letzten sichtbaren Bereich (AC-247), und diese Sperre
  würde falsch zählen.
- **C: Neues Objekt `job: { show_mode: true }`.** Vorteile: Platz für spätere Auftragsoptionen. Nachteile:
  verschachtelte Prüfung und verschachteltes Editorfeld für einen einzigen Wert, also Vorrat. Verworfen.

### Entscheidung

**Gewählt: A, `show_job_mode`.**

```yaml
show_job_mode: true     # optional; fehlt = false (OP-6 C). Neue Karten erhalten true über getStubConfig.
```

- **Normalisierung:** `validateConfig` setzt einen fehlenden oder geleerten Wert (`isCleared`) auf `false`. Die
  Karte schreibt die Konfiguration nie um (AC-312).
- **Validierung (AC-313):** Ist der Wert kein Boolean, gibt es einen Fehler, der Option, falschen Wert und gültige
  Werte nennt. de: `Ungültiger Wert für 'show_job_mode': "ja". Gültig: true, false`, en: `Invalid value for
  'show_job_mode': "yes". Valid: true, false`. Die Sprache ist `hass?.language`. Fehlt sie (in `setConfig` oft
  noch kein `hass`), gilt `document.documentElement.lang` (setzt das HA-Frontend, **zu prüfen im E2E**), sonst
  Deutsch. Die bestehenden Meldungen bleiben deutsch (nicht Teil der Spec, siehe Konsequenzen).
- **`getStubConfig`:** Liefert immer `show_job_mode: true`, mit und ohne gefundene Vacuum-Entität. Die
  Neuanlage im Editor folgt daraus, denn HA öffnet den Editor mit der Stub-Konfiguration.
- **Editor (AC-308, AC-311, AC-314, AC-316):** Ein Feld `{ name: "show_job_mode", type: "boolean" }` steht in
  `layoutSchema` direkt hinter dem `areas`-Grid, **nur wenn der Bereich „Auftrag“ sichtbar ist**. Fehlt das
  Feld im Schema, bleibt der gespeicherte Wert in den Daten erhalten (das Element reicht die Daten unverändert
  durch, `ha-form` entfernt keine Schlüssel). Das prüft ein Komponententest, und das E2E bestätigt es. Das Label
  ist de „Reinigungsmodus am Auftrag anzeigen“, en „Show cleaning mode on job“. Dafür bekommen
  `computeLabel`/`editorForm` einen Sprachparameter, aber **nur für diesen Schlüssel** mit en-Text; die übrigen
  Editor-Texte bleiben deutsch. Tastatur, Label-Zuordnung, Zustand und Tippziel liefert der HA-Schalter in
  `ha-form`; das E2E prüft sie (AC-316). Änderungen gehen sofort per `config-changed` an HA, damit sich die
  Vorschau ohne Neuladen ändert (AC-311).
- Die Option wirkt **nur auf das Rendern** (AC-315). Reducer, Verlaufsabrufe und Startwege laufen unabhängig
  davon.

## Entscheidung 3: Rolle Wisch-Modus (OP-5)

- **Erkennung:** Sie bleibt, wie sie ist: `RULES.mop_mode` = `select`, `translation_key` `mop_mode`,
  Vacuum-Gerät, überschreibbar unter `entities.mop_mode` (AC-305). G-5 (f) bestätigt den Schlüssel.
- **Domainprüfung in `config.ts`** wie bei `mop_intensity`: `'entities.mop_mode' muss eine Entität vom Typ select
  sein, gefunden: …` (AC-305).
- **Override ohne Registry-Eintrag:** Das ist der zweite Fall nach X-9. X-9 legt für diesen Fall fest, die Regel
  nach `core/roles.ts` zu verlegen. **Entscheidung:** `resolveRoles` übernimmt für die Rollen einer benannten
  Liste `OVERRIDE_WITHOUT_REGISTRY = ["mop_intensity", "mop_mode"]` einen Override, der in `hass.states`
  existiert, auch ohne Registry-Eintrag. Die Domain hat `config.ts` schon geprüft. Der Rückfall
  `mopIntensityId` in `roborock-card.ts` entfällt, die Tests zu AC-198 bleiben maßgeblich. Alternative: einen
  zweiten Rückfall in der Karte danebenlegen. Verworfen, weil X-9 genau das ausschließt und die
  Rollenauflösung an zwei Stellen läge.
- **Editor:** Das Feld gibt es schon. Die Beschriftung „Wischmodus“ wird zu „Wisch-Modus“ (Schreibweise wie
  „Wisch-Intensität“).
- **`shouldUpdate`** beobachtet zusätzlich `roles.mop_mode`. `fan_speed` kommt über die schon beobachtete
  Vacuum-Entität.
- **Bezeichnungen:** eigene Tabelle de/en in `core/strengths.ts` (`MOP_MODE_LABELS`, Werte laut Spec), Rückfall
  auf den lesbar aufbereiteten Rohwert. Das ist dieselbe Regel wie bei den Stärken (X-8).
- Die Karte **setzt** den Wisch-Modus nie (Spec „Nicht enthalten“).

## Entscheidung 4: Textzeile, Rendering, Skelett, Kompaktklasse

### Optionen zur Kompaktklasse (AC-307)

- **A: nur CSS.** Die Zeile und ihre Skelettzeile bekommen unter 320 px `display: none`, in derselben
  unbenannten Container-Query wie die übrige Kompaktklasse. Vorteile: Der Wechsel über die Schwelle braucht kein
  Neuladen und kein JS, und die Breite der Spalte gilt automatisch im Split. `display: none` nimmt die Zeile
  auch aus dem Barrierebaum, es wird also keine Höhe reserviert. Nachteile: Die Zeile steht im DOM
  (unsichtbar). Aufwand S.
- **B: JS-Breitenklasse aus dem `ResizeObserver`.** Verworfen: Der Beobachter misst die Kartenbreite, nicht die
  Spaltenbreite (Z-4). Das wäre eine zweite Breitenquelle neben CSS.

**Gewählt: A.**

### Zuschnitt der Zeile

- **Reine Funktion** `runModeLine(mode, labels, t)` in `core/run-mode.ts` (neu). Eingang ist
  `RunMode = { mode, fan, mop_mode, mop_intensity }` (je `string | null`), die Bezeichnung des Modus und der
  Übersetzer. Ausgang ist `{ text, spoken } | null`.
  - Relevante Teile je Modus (AC-289, AC-290): `vacuum` nur Saugstärke, `mop` nur Wisch-Modus und
    Wisch-Intensität, `custom`/`smart_mode` (`MODES_WITHOUT_STRENGTHS`) keine Teile. Für `vac_and_mop`, jede
    unbekannte Option und einen Modus `null` gelten alle (AC-291). Das erweitert `visibleStrengths` um den
    Wisch-Modus (gleiche Sichtbarkeit wie die Wisch-Intensität). `visibleStrengths` selbst bleibt unverändert.
  - Aufbau nach OP-1: `<Modus> · Saugstärke <x> · Wischen <y>, <z>` bzw. en `Suction`/`Mop`. Fehlende Teile fallen
    samt Trenner weg. Ohne Wisch-Modus heißt es „Wischen <z>“ (AC-306), ohne ermittelbaren Teil gibt es `null`
    (AC-291). Der Präfix steht je Gruppe nur einmal, es gibt keine Wiederholungen.
  - `spoken` schreibt aus: „Reinigungsmodus: …, Saugstärke: …, Wisch-Modus: …, Wisch-Intensität: …“ (AC-303).
  - **Bezeichnung des Modus:** dieselbe Quelle wie der Modus-Wähler (`modeLabels`: `formatEntityState` des
    Selects mit Option, sonst lesbarer Rohwert). So heißt der Modus in Wähler und Zeile gleich. Saugstärke und
    Wisch-Intensität nehmen die bestehenden Tabellen aus `core/strengths.ts`.
- **`RunView.mode: RunMode | null`** liefert der Reducer: `null` in `none`/`starting`, sonst der Schnappschuss des
  Laufs.
- **`ui/run-list-view.ts`:** `RunListState` bekommt `mode_line: { text, spoken } | null` und
  `reserve_mode_line: boolean`. Die Karte setzt `mode_line` nur bei `show_job_mode` und Inhalt. Sie rendert
  `<p class="job-mode">` direkt hinter `.job-head` und vor der Zusammenfassung, also unter Titel und Pillen und
  über den Raumzeilen (AC-288). Der sichtbare Text trägt `aria-hidden="true"`, daneben steht ein
  `.visually-hidden`-Span mit `spoken`. Die Zeile ist nicht fokussierbar und liegt **außerhalb** der bestehenden
  Live-Region (AC-303). Die Ansage (`announcement`) bleibt unverändert. Der Text bricht um, kein `nowrap`, keine
  Auslassungspunkte (AC-302). Es gibt keine Animation (reduced motion ist damit erfüllt). Ist die Option aus,
  erzeugt die Zeile **kein DOM** (AC-309, Geometrie wie v0.4.2).
- **Skelett (AC-301, AC-269):** Der Platzhalter der Auftragsliste und das Auftrags-Skelett der Karte
  (`ui/status-view.ts`) bekommen eine Skelettzeile `job-skeleton-mode`, genau wenn `reserve_mode_line` gilt.
  `reserve_mode_line = show_job_mode && expectsModeLine(sources)`: Mindestens eine Quelle existiert
  (Reinigungsmodus-Rolle, Feature `fan_speed`, Wisch-Modus- oder Wisch-Intensitäts-Rolle). Das ist eine
  Vorhersage. Ein Höhensprung bleibt nur in dem seltenen Fall möglich, dass trotz vorhandener Quellen kein
  einziger Teilwert ermittelbar ist (AC-291). Die Skelettzeile übernimmt die Zeilenhöhe der Textzeile und
  verschwindet unter 320 px per CSS wie die Zeile.
- **Nicht aktuell (AC-299):** keine eigene Kennzeichnung, die bestehende Pille „nicht aktuell“ gilt.
- Die Feinform (Schriftgrad, Farbe `--secondary-text-color`, Abstand, Trennzeichen) legt der ui-designer **vor
  Rot** fest. Kontrast mindestens 4,5:1 in Hell und Dunkel (AC-303).

## Modul- und Komponentenzuschnitt

| Ort | Änderung |
|---|---|
| `src/types.ts`, `src/config.ts` | `show_job_mode` (Normalisierung, Prüfung de/en), Domainprüfung `entities.mop_mode`. |
| `src/config-language.ts` (neu, klein) oder in `i18n.ts` | Sprache für Konfigurationsfehler: `hass?.language` → `document.documentElement.lang` → de. |
| `src/editor-schema.ts`, `src/editor.ts` | Schalter im Layout-Aufklapper, nur mit „Auftrag“; Label de/en; „Wisch-Modus“. |
| `src/roborock-card.ts` | `getStubConfig` mit `show_job_mode: true`; `shouldUpdate` + `mop_mode`; `mopIntensityId` entfällt (Rollen aus `roles.ts`); `mode_line`/`reserve_mode_line` berechnen; Sources an `RunController` um Mode-Rollen erweitern. |
| `src/core/roles.ts` | `OVERRIDE_WITHOUT_REGISTRY`. |
| `src/core/strengths.ts` | `MOP_MODE_LABELS` de/en. |
| `src/core/run-mode.ts` (neu, rein) | `RunMode`, `runModeLine`, `expectsModeLine`, relevante Teile je Modus. |
| `src/core/run-reducer.ts` | Ereignis `mode` (`part`, `value`), `modeNow` im Zustand, Schnappschuss am Lauf mit Einfrierregel, `RunView.mode`, Konstante `MODE_SETTLE_SECONDS`. |
| `src/run-controller.ts` | Mode-Rollen im Abruf, paralleler Attributabruf, Live-Ereignisse inkl. `fan_speed`, `RANK` für `mode`, Teilwerte in `hidesReplayedResult` und `fallBack`. |
| `src/ha/history.ts` | `loadAttributeHistory(hass, entityId, start, attribute)`. |
| `src/ui/run-list-view.ts`, `src/ui/status-view.ts`, `src/ui/styles.ts` | Zeile, Skelettzeile, Kompakt-CSS. |
| `src/i18n.ts` | Präfixe, Vorlesetexte, Label und Fehlertext de/en. |

Keine neue Abhängigkeit. Nichts nach `packages/`, weil alles nur einmal gebraucht wird.

## Datenfluss und Zustand

- **`hass`-Entitäten (neu gelesen):** `select` Reinigungsmodus (`roles.cleaning_mode`), `select` Wisch-Modus
  (`roles.mop_mode`), `select` Wisch-Intensität (`roles.mop_intensity`), Attribut `fan_speed` des Ankers. Vor
  v0.4.3 wurden sie nur für die Einstellungen gelesen, jetzt auch für den Lauf.
- **Live:** Neues `hass` → `shouldUpdate` (jetzt auch mit `mop_mode`) → `RunController.sync` erzeugt
  `mode`-Ereignisse bei Änderung → Reducer → `RunView.mode` → `runModeLine` → `RunListState.mode_line` → Rendern.
- **Laden/Neuladen:** `load` holt zwei Abrufe parallel (Rollen inklusive Selects; Vacuum mit Attributen) →
  Nachspielen in einem frischen Reducer → gleiche Einfrierregel wie live (AC-296).
- **Zustand:** Teilwerte und Schnappschuss nur im Reducer-Zustand, der serialisierbar ist. Nichts wird
  gespeichert und nichts in den Helfer geschrieben, es gibt keinen Browserspeicher. Die Option steht nur in der
  Konfiguration.
- **Rollenwechsel:** Ändert sich eine Mode-Rolle, ändert sich der Schlüssel des Controllers und er lädt neu (wie
  bei den übrigen Rollen).

## Konsequenzen

**Einfacher:** eine Quelle für alle Läufe. Ältere Karten bleiben voll funktionsfähig. Die Zeile folgt der
Sichtbarkeit des Auftrags ohne eigene Regel. Die Quelle lässt sich hinter `RunView.mode` austauschen.

**Schwerer:** Der Reducer bekommt eine fünfte Eingabeart. Der Controller hat zwei Verlaufsabrufe. Die
Sprachregel für Konfigurationsfehler gilt nur für die neue Meldung, und das Editor-Label ist das einzige
englische. In englischer Oberfläche ist der Editor dadurch gemischtsprachig; die Übersetzung des ganzen Editors
steht im Backlog und ist nicht Teil dieser Spec.

**Beobachten:** Ergebnis von G-5, Größe des Attributabrufs bei alten Plänen, Recorder-Ausschlüsse bei Nutzern
(Issues).

**Erweiterungspunkte:** weitere Teilwerte (Ereignis `mode` mit neuem `part`, Teilregel in `run-mode.ts`), weitere
Modi ohne Teilwerte (`MODES_WITHOUT_STRENGTHS`), weitere `translation_key`s (`RULES`), Austausch der Quelle (Option C
als Nachtrag).

**Später teuer:** Modus je Raum (braucht Sequenzen bzw. Format 2 und raumweise Gerätewerte, G-2a/b). Ein
Verlauf früherer Läufe (die Karte speichert nichts). Option B/C nachträglich (Rückschritt bei älteren Karten,
Längengrenze). Eine Übersetzung aller Editor-Texte und Konfigurationsfehler.

## Risiken

1. **G-5 negativ:** falscher oder veralteter Modus bei Starts aus der App. Gegenmittel: Gate vor 20c,
   Rückfallpfade oben.
2. **Recorder ausgeschlossen oder Verlauf gelöscht:** Nach dem Neuladen fehlen Teile, die live sichtbar waren
   (AC-296/AC-297 nicht erfüllt). Gegenmittel: README „Bekannte Grenzen“, Empfehlung, die vier Werte
   aufzuzeichnen.
3. **Datenmenge des Attributabrufs:** Das Fenster beginnt beim Planbeginn ohne Obergrenze (V-3). Jede
   Attributänderung der Vacuum-Entität wird zur vollen Zeile. Gegenmittel, falls das E2E oder Nutzer
   Auffälligkeiten zeigen: den Abruf erst nach dem Nachspielen stellen, auf `[started_at − 60 s,
   started_at + MODE_SETTLE_SECONDS + 5 s]` begrenzen (`end_time`). Das kostet einen zusätzlichen Ladeschritt und
   kommt als Nachtrag.
4. **`MODE_SETTLE_SECONDS > 0` und AC-292:** Eine Änderung kurz nach dem Start gilt als Startwert (Rückfrage nach
   G-5).
5. **`document.documentElement.lang` in `setConfig`:** nicht belegt. Rückfall Deutsch, das E2E prüft es
   (AC-313).
6. **Skelett-Vorhersage:** Höhensprung, wenn trotz vorhandener Quellen kein Teilwert ermittelbar ist. Das ist
   selten und wird hingenommen.
7. **Abhängigkeit „letzter Auftrag“:** Solange der Fehler besteht, fehlt die Zeile in denselben Fällen wie der
   Auftrag. Sie ist kein eigener Fehler der Zeile (AC-297).

## Teststrategie

| Schicht | Inhalt |
|---|---|
| Unit (Kern) | `runModeLine` als Tabelle: alle Modi × Teilwerte fehlend/unbekannt, de/en, `spoken` (AC-288 bis AC-291, AC-303 Text, AC-304, AC-306). `expectsModeLine`. `MOP_MODE_LABELS` mit Rohwert-Rückfall. Reducer: Einfrierregel (Änderung nach Laufbeginn ignoriert, AC-292), gleicher Stempel wie Laufbeginn zählt, `unavailable` beim Start → Teil fehlt, danach unverändert (AC-299), Ende und Rücksprung auf `vac_and_mop` im Dock (AC-293), neuer Lauf ersetzt, `starting` ohne Modus (AC-294), Modus `null` bei `none`. `validateConfig`: fehlt/geleert → `false`, `true`/`false`, ungültig mit de/en-Text (AC-312, AC-313), `entities.mop_mode` nicht `select` (AC-305). `resolveRoles`: Override ohne Registry für `mop_mode`/`mop_intensity`, andere Rollen unverändert. `editorSchema`: Schalter nur mit „Auftrag“, Label de/en (AC-308, AC-314). |
| Unit (Controller) | Fake-Verlauf mit Select-Zeilen und Attributzeilen: Neuladen aktiv und beendet ergibt denselben Modus wie live (AC-296, AC-297); Attributabruf scheitert → nur Saugstärke fehlt; Fallback-Pfad; versteckte Ergebnisse behalten alle vier Teilwerte; `fan_speed`-Ereignis nur bei Wertänderung; Lauf von außen (AC-295). |
| Komponente (happy-dom, Fake-`hass`) | Zeile unter Kopf und über der Liste (AC-288), kein DOM bei Option aus (AC-309), keine Zeile bei `none`/ausgeblendetem Bereich (AC-298), Skelettzeile genau bei `reserve_mode_line` (AC-301), Zeile außerhalb der Live-Region, nicht fokussierbar, keine neue Ansage (AC-303), zwei Kopien mit unterschiedlicher Option (AC-315), `getStubConfig` mit `true`, Editor: Umschalten → `config-changed`, gespeicherter Wert bleibt bei ausgeblendetem „Auftrag“ (AC-311, AC-314), `shouldUpdate` bei Änderung des Wisch-Modus. |
| E2E (`e2e-ha/`, Chromium) | Geometrie-Baseline v0.4.1/v0.4.2 mit fehlender bzw. ausgeschalteter Option unverändert (AC-309). Mit Option: gleiche Höhe von Platzhalter und fertiger Ansicht bei 320/600/1 000 px (AC-301); längster Text de/en ohne Abschneiden und ohne waagrechten Bildlauf, nur der Kopf wächst (AC-302); 319/240 px keine Zeile und keine Reserve, Wechsel über die Schwelle ohne Neuladen (AC-307); Neuladen während und nach dem Lauf zeigt denselben Text (AC-296, AC-297 im Normalfall); Editor in echter HA: Schalter per Tastatur, Label, Zustand, Tippziel ≥ 44 px, Vorschau ohne Neuladen (AC-308, AC-311, AC-316); Fehlertext in englischer Oberfläche (AC-313, Risiko 5); Kontrast in Hell und Dunkel (AC-303). |
| Gerätetest | G-5 (a) bis (f), manuell, Ergebnis als Nachtrag. |
| Bewusst nicht | Echte Recorder-Aufzeichnung und Verzögerungen des Roborock-Geräts automatisiert (nur G-5 manuell); Korrektheit der HA-Übersetzungen der Modusoptionen; Pixelvergleiche; WebKit-Barrierebaum automatisiert; AC-300 (gegenstandslos, Format 1 bleibt); Behebung „letzter Auftrag“. |

## Umsetzungsreihenfolge

Richtwert für den Produktivcode je Inkrement: 50–300 Zeilen. Jedes Inkrement durchläuft `/tdd` und `/spec-review`.

| Nr. | Inhalt | AC | Abhängig von | ui-designer | Reviewer |
|---|---|---|---|---|---|
| 20-G5 | Gerätetest G-5 (a) bis (f) am Referenzgerät, Nachtrag in diesem ADR (`MODE_SETTLE_SECONDS`, Rückfall) | Gate für AC-292, AC-295 | – | nein | – |
| 20a | Konfiguration und Rolle: `show_job_mode` (Normalisierung, Prüfung de/en, Sprache), `getStubConfig`, Editor-Schalter im Layout-Aufklapper nur mit „Auftrag“, Label de/en, „Wisch-Modus“; `entities.mop_mode` Domainprüfung; `OVERRIDE_WITHOUT_REGISTRY` in `roles.ts` (ersetzt `mopIntensityId`); `shouldUpdate` + `mop_mode` | AC-305, AC-308, AC-312, AC-313, AC-314 (Editor-Teil von AC-311, AC-316) | – | kurz (Lage, Wortlaut des Schalters) | `sonnet` |
| 20b | `core/run-mode.ts` (`runModeLine`, `expectsModeLine`) und `MOP_MODE_LABELS`, nur Unit | AC-289, AC-290, AC-291, AC-304, AC-306, Text von AC-288 und AC-303 | – | nein (Trennzeichen aus der Vorgabe von 20e nachziehen, falls abweichend) | `sonnet` |
| 20c | Reducer: Ereignis `mode`, Schnappschuss, Einfrierregel, `RunView.mode` | AC-292, AC-293, AC-294, AC-299 (Kern) | **G-5** | nein | `sonnet` |
| 20d | Controller und Verlauf: Mode-Rollen im Abruf, paralleler Attributabruf `fan_speed`, Live-Ereignisse, `RANK`, versteckte Ergebnisse, Fallback | AC-295, AC-296, AC-297 (Normalfall), AC-315 | 20c | nein | `sonnet`; `opus`, falls mehr als 250 Zeilen |
| 20e | Rendering: Zeile im Auftragskopf, `mode_line`/`reserve_mode_line`, Skelettzeile (Liste und Karten-Skelett), Kompakt-CSS, Barrierefreiheit | AC-288, AC-298, AC-301, AC-302, AC-303, AC-307, AC-309, AC-310, AC-311 | 20a, 20b, 20c | **ja, Gestaltungsvorgabe vor Rot** (Hell/Dunkel, 320/600/1 000 px, Kompaktklasse) | `sonnet` |
| 20f | E2E nach Tabelle, README (Option, OP-6-Hinweis für Bestandsnutzer, Bekannte Grenzen: Recorder, G-5), `docs/architecture.md` (Rollen, Reducer, Verlauf, Schema), Version | alle, E2E zu AC-296 bis AC-316 | 20a bis 20e | nein | **immer `opus`** (Abnahme der Spec) |

Reihenfolge: 20-G5, 20a und 20b parallel → 20c → 20d → 20e → 20f. Blockierend ist nur G-5 vor 20c. Fällt G-5
negativ aus, halten 20c/20d an, und das Hauptgespräch klärt den Rückfall (Spec bzw. Nachtrag Option C). 20a und
20b bleiben gültig. UI betreffen 20a (Editor, kurz) und 20e (Vorgabe vor Rot).

## Rückfragen

Keine blockierende. Nach G-5, nur wenn (d) eine Verzögerung zeigt: Darf eine Änderung innerhalb von
`MODE_SETTLE_SECONDS` nach dem Laufbeginn noch als Startwert gelten (Präzisierung von AC-292), oder sollen Starts
aus der App bei verspäteter Meldung lieber den älteren Wert zeigen?

## Nachtrag Gerätetest (2027-01-02) – Teilergebnis G-5

**Geltung:** Teilergebnis für **ein** Gerät und **eine** Firmware (Roborock S8 MaxV Ultra, Core-Integration
Roborock). Grundlage sind zwei vom Nutzer gelieferte, anonymisierte Verlaufsauszüge; Zeiten relativ. Andere
Modelle und Firmwarestände sind nicht belegt. Der Text oben bleibt unverändert; dieser Nachtrag ergänzt ihn.

**Daten (verdichtet):**

- **Lauf 1** (Start aus der Karte, Helfer geschrieben bei L1; 2 Räume, 3 Wiederholungen): Innerhalb von ≤ 30 ms
  nach dem Helfer-Schreiben wechselt der Reinigungsmodus-Select `vac_and_mop` → `vacuum` und die Saugstärke
  `turbo` → `balanced` (die Karte setzt den Standardmodus vor dem Start, AC-113). Vacuum `cleaning` bei L1 + 0:32.
  Beim Lauf-Ende (L1 + 48:17, Vacuum `returning`, Status `returning_home`) springen im selben Moment Select und
  Saugstärke auf die Werte vor dem Lauf zurück (`vac_and_mop`, `turbo`).
- **Lauf 2** (Start aus der Karte, 3 Räume, 2 Wiederholungen, 14 min nach Ende von Lauf 1): Die Werte standen
  schon vor dem Start auf dem Ausgangswert dieses Laufs (Saugstärke vom Nutzer 35 s vorher gesetzt, Select
  unverändert). Keine Änderung im ganzen Lauf sichtbar, ein Rücksprung wäre hier also nicht erkennbar gewesen.

**Bewertung je Punkt:**

| Punkt | Ergebnis | Belegt | Nicht belegt |
|---|---|---|---|
| (a) | **positiv (Teil)** | Eigener Raumstart, Standardmodus `vacuum` (nicht `mop`): Während `cleaning` stehen die Werte des Laufs an, kein Rücksprung vor dem Laufende. Der Rücksprung kommt **gleichzeitig mit `returning` am Lauf-Ende**, also innerhalb des Laufs nach ADR 0010 (der Lauf endet erst nach dem Fenster). | Standardmodus `mop` bzw. `vac_and_mop` mit abweichenden Wisch-Werten; ob der Rücksprung auch bei Zwischen-Rückfahrten (`going_to_wash_the_mop`) auftritt (Lauf 2 konnte ihn nicht zeigen). |
| (b) | offen | – | Ganz-Haus-Start. |
| (c) | offen | – | Start aus der App (Lauf von außen, AC-295) mit abweichendem Modus und abweichender Stärke; ebenso Raum-individuelle Modi der App, die den Select mitten im Lauf wechseln könnten. |
| (d) | **0 s für eigene Starts** | Der Wechsel liegt **vor** dem Laufbeginn (≈ 0 s nach dem Helfer-Schreiben, 32 s vor `cleaning`; mit Vorwäsche wäre der Abstand noch größer). | Verzögerung bei App-Starts (hängt an (c)). |
| (e) | teilweise | Die Selects und die Saugstärke sind im Verlauf aufgezeichnet (die Auszüge stammen daraus). | Ob die Saugstärke aus dem Attribut `fan_speed` der Vacuum-Zeilen (`history_during_period` mit Attributen) stammt oder aus einer eigenen Entität, nennt der Auszug nicht. |
| (f) | offen | – | `translation_key` des Wisch-Modus-Selects. |

**Folgen für die Entscheidung:**

1. **`MODE_SETTLE_SECONDS` bleibt 0.** Für eigene Starts ist das belegt. Ein Wert > 0 brächte keinen Gewinn und
   würde bei späteren Änderungen Risiko 4 auslösen. Die Rückfrage „Rückfragen“ oben entfällt, solange (c)/(d) für
   App-Starts keine Verzögerung zeigen.
2. **Einfrierregel bestätigt und notwendig.** Der Rücksprung bei `returning` liegt **innerhalb** des Laufs
   (ADR 0010: Ende erst `docked` + 360 s). Ohne Einfrieren zum Laufbeginn zeigte die Zeile am Ende den Wert
   *nach* dem Lauf. Live und im Replay gilt deshalb ausschließlich „letzter Wert mit Stempel ≤ `started_at`“; das ist
   bereits die Regel oben. Der Prüfpunkt „Ende und Rücksprung auf `vac_and_mop` im Dock (AC-293)“ der
   Teststrategie wird konkretisiert: Rücksprung **gleichzeitig mit `returning`** (selber Zeitstempel wie der
   Vacuum-Wechsel) und bei Zwischen-Rückfahrten (ADR 0010 Fortsetzung) ändert die Zeile nicht.
3. **Keine Neubewertung bei Fortsetzung** (ADR 0010, Tabelle „Berührungspunkte“, `startRun`) ist durch den
   Rücksprung zusätzlich begründet: Springt das Gerät bei einer Zwischenwäsche zurück, darf das den Laufmodus nicht
   ändern.
4. **Fallback-Pfad (Verlauf nicht lesbar):** Nach dem Lauf stehen live die zurückgesprungenen Werte mit einem
   `last_changed` nach dem Laufbeginn an; nach der Regel oben sind sie „nicht ermittelbar“ (AC-291), nicht falsch.
   Das ist gewollt und wird in 20d als Testfall mit genau dieser Folge geprüft.

**Gate-Status für 20c:** G-5 ist **für eigene Raumstarts erfüllt**; 20c (Reducer, AC-292 bis AC-294, AC-299) darf
beginnen, sobald 21a bis 21d stehen (ADR 0010). **AC-295 (Läufe von außen) bleibt ungeprüft**; 20d darf den Pfad
bauen und testen, die Abnahme 20f braucht aber (c)/(d). Fehlende Prüffälle und Rückfall laut Tabelle oben:

- (c)/(d) App-Start mit abweichenden Werten: negativ → AC-295 über `/discover` nachziehen; Verzögerung →
  Konstante und Rückfrage zu AC-292.
- (a) mit Standardmodus `mop`/`vac_and_mop` und Wisch-Werten, Lauf mit Zwischenwäsche **und** vom Ausgangswert
  abweichenden Werten (zeigt, ob der Rücksprung auch bei Zwischen-Rückfahrten kommt); negativ → Option C.
- (b) Ganz-Haus-Start; negativ → Option C.
- (e) Quelle der Saugstärke im Verlauf; `fan_speed` fehlt → README-Grenze oder Option C.
- (f) Registry-Schlüssel; abweichend → `RULES` ergänzen.

### Ergebnis G-5 (f) (Nutzer, 2027-01-02)

**positiv.** Am Referenzgerät (S8 MaxV Ultra, Core-Integration Roborock) tragen die Selects dieser Rolle die
`translation_key`-Werte `cleaning_mode` (Reinigungsmodus), `mop_mode` (Wisch-Modus) und `mop_intensity`
(Wischintensität); dazu kommen `dust_collection_mode` und `selected_map`. Der erwartete Schlüssel `mop_mode`
stimmt, `RULES` braucht keine Ergänzung. Die Entitäts-IDs gehören dem Gerät des Nutzers und stehen bewusst nicht
im Repo.

### Ergebnis G-5 (e) (Nutzer, 2027-01-02)

**positiv.** `history/history_during_period` mit Attributen (`no_attributes: false`) liefert `fan_speed` in den
Zeilen des Vacuum (Auszug über sechs Stunden, zwei Läufe, Zeiten hier weggelassen). Die Saugstärke kommt aus dem
Attribut des Vacuum; ein eigener Sensor ist nicht nötig (der `…saugstarke`-Sensor im Export des Nutzers ist ein
eigenes Template). Der Wert eines Laufs steht **in der `cleaning`-Zeile selbst**; vor dem Laufbeginn gab es keine
eigene Zeile mit nur geänderter Saugstärke. Das stützt die Regel „letzter Wert mit Stempel ≤ `started_at`“, wenn die
Zeile des Laufbeginns mitgezählt wird (Gleichstempel, vgl. Controller-`RANK`, 20d).
**Auswertung Lauf 2** (Start aus der Karte, Nutzer-Auskunft; Verlauf aller Mode-Entitäten liegt vor): Der
Saugstärke-Wert stand 35 s vor dem Helfer-Schreiben (vom Nutzer gesetzt), Reinigungsmodus und Wischintensität
standen schon auf den Werten des Laufs (keine Änderung beim Helfer-Schreiben nötig). Während des Laufs inklusive
zweier Zwischenwäschen (`going_to_wash_the_mop`) und beim Lauf-Ende (`returning_home`) änderte sich **keiner** der
vier Werte. Das erklärt das „fehlende“ Zurückspringen: Zurück springen nur Werte, die der **Lauf** selbst gesetzt
hatte (Lauf 1, gleichzeitig mit `returning_home`); vom Nutzer vorher gesetzte Werte bleiben. Die Einfrierregel
liefert für beide Läufe das richtige Ergebnis (Lauf 1: Saugen, Wischintensität aus, ausgewogen; Lauf 2: Saugen und
Wischen, intensiv, ausgewogen). (d) gilt damit erneut: 0 s für eigene Starts (alle Wechsel von Lauf 1 ≤ 30 ms nach
dem Helfer-Schreiben). Die Selects des Wisch-Modus blieben in beiden Läufen unverändert (`standard`).
**Weiterhin offen:** (b) Ganz-Haus-Start, (c)/(d) Start aus der App, (a) erweitert: Lauf mit Zwischenwäsche **und**
einem vom Lauf selbst gesetzten abweichenden Modus (zeigt, ob der Rücksprung auch bei Zwischenfahrten kommt).

**Ergebnis (a) erweitert (Lauf 3, Nutzer, 2027-01-02, Start aus der Karte, Modus `mop` abweichend vom Ausgangswert
`vac_and_mop`, 2 Räume, eine Zwischenwäsche):** Reinigungsmodus (`vac_and_mop` → `mop`) und Saugstärke (→ `off`)
wechselten ≈ 25 ms **vor** dem Helfer-Schreiben (Abstand zum `cleaning`-Stempel ≈ 150 s, Vorwäsche ≈ 2 min); die
Wischintensität hatte der Nutzer vorher selbst gesetzt und blieb. Bei der **Zwischenfahrt**
(`going_to_wash_the_mop`) und beim **Lauf-Ende** (`returning_home`) gab es **keinen** Rücksprung. Der Rücksprung
(`mop` → `vac_and_mop`, `off` → `balanced`, also auf die Werte vor dem Lauf) kam erst **≈ 4 min nach dem letzten
`docked`**, ≈ 1 s vor dem Status `charging`, also am Ende der Nacharbeit der Station (Mopp-Wäsche). Bei Lauf 1
(kein Wischen, keine Nacharbeit mit Wäsche) kam er dagegen gleichzeitig mit `returning_home`. **Folge:** Der
Zeitpunkt des Rücksprungs ist nicht festgelegt; die Einfrierregel (letzter Wert mit Stempel ≤ `started_at`) ist
davon unabhängig und liefert für alle drei Läufe das richtige Ergebnis (Lauf 3: „Nur Wischen“). Zwischenfahrten
lösen keinen Rücksprung aus (positiv). Im Modus `mop` bleibt die Saugstärke `off` unberücksichtigt (Zeilenregel
AC-206/AC-288: `mop` zeigt keine Saugstärke).

**Ergebnis (c)/(d) (Lauf 4, Nutzer, 2027-01-02, Start aus der App, nur Saugen, kein Helfer-Schreiben, also Lauf
ohne Plan):** Reinigungsmodus (`vac_and_mop` → `vacuum`) und Wischintensität (`standard` → `off`) wechselten in
derselben Millisekunde **≈ 14 s vor** dem `cleaning`-Stempel des Vacuum, also vor dem Laufbeginn. Beim Lauf-Ende
sprangen beide ≈ 3 ms vor `returning` (Status `returning_home`) auf die Werte vor dem Lauf zurück; es folgte keine
Mopp-Wäsche (wie Lauf 1). **(c) positiv** für Reinigungsmodus und Wischintensität: Die Selects zeigen bei einem
App-Start die Werte des Laufs. **(d): 0 s** auch für App-Starts (Wechsel vor dem Laufbeginn), `MODE_SETTLE_SECONDS`
bleibt 0. AC-295 (Läufe von außen) ist damit für diesen Fall belegt. **Nicht belegt:** eine in der App abweichend
gewählte Saugstärke (sie blieb `balanced`), ein App-Start mit Wischen und Zwischenwäsche, Raum-individuelle Modi der
App. Offen bleibt außerdem (b) Ganz-Haus-Start.

**Entscheidung zu (b) (Nutzer, 2027-01-02):** Der Ganz-Haus-Test ist **kein Blocker** für die Entwicklung (20d, 20e);
die Quelle sitzt hinter `RunView.mode`. Er wird vor der Abnahme 20f nachgeholt, sobald der Nutzer einen Ganz-Haus-Lauf
hat. Fehlt er bis dahin, geht das Release mit der README-Grenze „Modus bei Start ohne Raumauswahl am Gerät noch nicht
geprüft“ hinaus; fällt er negativ aus, gilt Option C (siehe „Rückfall je Ergebnis“).

### Festlegungen aus Inkrement 20d (Review, 2027-01-02)

1. **Rückfall ohne lesbaren Verlauf:** Mode-Werte zählen nur, wenn das Vacuum `cleaning` meldet (dann ist das
   `last_changed` der Laufbeginn). In jedem anderen Zustand (`returning`, `paused`, `error`, `docked`) sind alle
   Teilwerte „nicht ermittelbar“ (null). Grund: Ein Wert vor dem synthetischen Laufstart lässt sich nicht von einem
   mitten im Lauf geänderten unterscheiden; null ist besser als eine falsche Anzeige (AC-291). Das verschärft
   Folge 4 oben.
2. **Fehlt `fan_speed` in einer Zeile** (oder ist das Vacuum `unavailable`), bleibt der ältere Wert stehen; es
   entsteht kein Ereignis. Live und im Replay gleich. Das ist eine bewusste Regel und keine Ableitung von null.
3. **Ohne jede Mode-Rolle** (Reinigungsmodus, Wisch-Modus, Wischintensität fehlen alle) gibt es keinen
   Attributabruf und keine Live-Erfassung von `fan_speed`; der Modus bleibt null und es bleibt bei einem Abruf wie
   bisher (AC-315).
4. **Verdrahtung:** Die Karte (`roborock-card.ts`) übergibt die Mode-Rollen erst in 20e an den Controller.
5. **Gleichstempel, Live:** Ein Mode-Ereignis, das live erst nach dem Vacuum-Ereignis desselben Stempels eintrifft,
   zählt erst für den nächsten Lauf; im Replay sortiert `RANK` es davor. Für eigene Starts unkritisch (Wechsel ≈ 32 s
   vor `cleaning`), für App-Starts hängt es an G-5 (c)/(d).
