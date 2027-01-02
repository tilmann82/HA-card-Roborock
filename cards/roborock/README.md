# Roborock-Karte

Home-Assistant-Karte für Roborock-Staubsauger (Lit + TypeScript). Spec: `docs/specs/roborock-card.md`.

## Installation über HACS

1. In HACS unter _Dashboard_ das Repository als benutzerdefiniertes Repository (Kategorie _Dashboard_) hinzufügen.
2. Die Karte „Roborock“ installieren und Home Assistant neu laden.
3. Im Dashboard _Karte hinzufügen_ und „Roborock“ wählen. Die Ressource wird von HACS eingetragen.

## Konfiguration

```yaml
type: custom:roborock-card
entity: vacuum.robert
name: Optionaler Titel
entities: # optional: Rollen von Hand zuordnen
  status: sensor.robert_status
  battery: sensor.robert_battery
  progress: sensor.robert_progress
  error: sensor.robert_fehler
```

- `entity` (Pflicht): die `vacuum.*`-Entität des Roborock-Geräts.
- `name`: optionaler Titel.
- `entities`: optionale Überschreibungen je Rolle (`status`, `battery`, `error`, `progress`, `current_room`,
  `selected_map`, `map_image`, `cleaning_mode`, `mop_mode` (Wisch-Modus), `mop_intensity`, `dock_error`, `dnd`, `last_clean_end`, `dock_mop_drying`, `dock_mop_washing`, `dock_dust_emptying`, `dock_child_lock`). Ohne Angabe
  ordnet die Karte die Entitäten des Geräts automatisch zu (Hilfetext „automatisch“ im Editor).
- `cleaning_mode_helper`: optionale `input_select.*`-Entität mit dem Standard-Reinigungsmodus (siehe v0.3).
- `job_helper`: optionale `input_text.*`-Entität als Auftrags-Speicher (siehe v0.3).

- `areas`: sichtbare Bereiche `map`, `job`, `controls`, `dock` (je `true`/`false`, Standard alle sichtbar; mindestens
  ein Bereich bleibt sichtbar).
- `layout`: `standard` (Vorgabe), `stacked`, `map_left` oder `map_right` (siehe v0.4.2).
- `column_ratio`: `1-1`, `3-2`, `2-1` oder `auto` (Karte : Rest, nur in den Zwei-Spalten-Vorlagen).
- `map_height_follows_width`: `true` lässt die Kartenhöhe der verfügbaren Breite folgen (Standard `false`).
- `map_max_height`: Höchsthöhe des Kartenbilds in px (120 bis 4000).
- `show_job_mode`: `true` zeigt im Auftragskopf eine Zeile mit dem Reinigungsmodus des Laufs (siehe v0.4.3).
  Fehlt die Option, ist die Zeile aus; neu angelegte Karten erhalten `true`.

Der visuelle Editor bietet dieselben Felder; die Überschreibungen liegen im Aufklapper „Entitäten überschreiben“,
das Layout im Aufklapper „Layout“ (dort auch der Schalter „Reinigungsmodus am Auftrag anzeigen“, solange der
Bereich „Auftrag“ sichtbar ist).

## Funktionsumfang v0.4.3

Zusätzlich zu v0.4.2: **Reinigungsmodus am Auftrag** und **zuverlässigerer letzter Auftrag**.

- **Modus-Zeile:** Unter Titel und Statusanzeige des Auftrags steht eine Zeile mit dem Modus des Laufs, z. B.
  de `Saugen und Wischen · Saugstärke Turbo · Wischen Standard, Mittel`, en
  `Vacuum and mop · Suction Turbo · Mop Standard, Medium`. Die Zeile zeigt, was der Roboter beim Laufbeginn
  eingestellt hatte, und ändert sich danach nicht mehr, auch nicht, wenn du im Lauf andere Werte einstellst.
  Sie bleibt im Ergebnis stehen, bis der nächste Lauf beginnt, und erscheint auch nach dem Neuladen (mit Verlauf).
  Teile, die der Modus nicht braucht oder die sich nicht ermitteln lassen, fehlen.
- **Option `show_job_mode`:** Fehlt sie, ist die Zeile aus; neu angelegte Karten haben sie an. Im Editor gibt es
  den Schalter im Aufklapper „Layout“, solange der Bereich „Auftrag“ sichtbar ist. Unter 320 px Containerbreite
  zeigt die Karte keine Zeile.
- **Hinweis für Bestandsnutzer:** Bei bestehenden Karten ist die Zeile nach dem Update aus, bis du
  `show_job_mode: true` setzt oder den Schalter im Editor einschaltest.
- **Neue Rolle Wisch-Modus** (`entities.mop_mode`, `select.*`): Die Karte erkennt sie automatisch; im Editor
  heißt das Feld „Wisch-Modus“, und du kannst die Entität von Hand zuordnen.
- **Fehlerbehebung „letzter Auftrag“:** Die Karte hält den letzten Auftrag auch dann, wenn der Roboter mitten im
  Lauf andockt (Moppwäsche, Staubentleerung). Während der Unterbrechung zeigt die Auftragsliste eine
  Hinweiszeile, z. B. „Wäscht Mopp“ oder „Leert Behälter“; meldet der Roboter kurz den Zustand „Lädt“, steht
  auch das dort. Setzt der Roboter die Reinigung innerhalb von 6 Minuten
  fort, läuft derselbe Auftrag weiter. Danach gilt der Lauf als beendet. Nachladen länger als 6 Minuten teilt
  den Lauf; der zweite Teil läuft ohne Plan. Meldet der Roboter auf dem Rückweg den
  Status „Rückfahrt“ (`returning_home`), endet der Lauf sofort beim Andocken.

## Funktionsumfang v0.4.2

Zusätzlich zu v0.4.1: **anpassbares Layout**. Ohne neue Optionen sieht die Karte aus wie in v0.4.1.

- **Inhalte der Bereiche:** _Karte_ = Kartenbild, Statuskopf (Zustand, Akku, Fortschritt) und Kartenauswahl;
  _Auftrag_ = Auftragsliste mit Fortschritt (nur während eines Laufs); _Bedienung_ = Start/Pause/Stopp/Dock-Taste,
  Räume und Einstellungen; _Dock_ = die Schalter des Docks.
- **Bereiche:** Karte, Auftrag, Bedienung und Dock lassen sich einzeln ausblenden. Ausgeblendete Bereiche
  verursachen keine Abfragen (kein Bild, kein `get_maps`, kein Stopp-Dialog ohne Bedienung). Ist ein sichtbarer
  Bereich leer, zeigt die Karte einen Hinweis statt einer Lücke.
- **Vorlagen:** `stacked` (alles untereinander), `map_left` und `map_right` (Karte links bzw. rechts, Rest in
  der zweiten Spalte). Unter 800 px Kartenbreite sind alle Vorlagen einspaltig. Die Nachbarspalte ist mindestens
  320 px breit; das gewählte Verhältnis gilt erst ab dieser Breite.
- **Spaltenanteil:** `1-1`, `3-2`, `2-1` oder `auto`. `auto` passt die Kartenspalte an das Seitenverhältnis des
  Grundrisses an (zwischen 1/3 und 2/3 der Breite) und rechnet nur bei geänderter Kartenbreite neu.
- **Kartenhöhe:** Mit fester Rasterhöhe (Sections-Ansicht, Zeilen im Layout-Dialog) füllt das Kartenbild den
  Rest der Höhe; passt der Inhalt nicht, scrollt die Karte in sich. Ohne feste Höhe folgt die Höhe der Breite
  (`map_height_follows_width: true`) oder bleibt wie bisher (Höchsthöhe 60 % der Fensterhöhe, in „Standard“
  360 px). `map_max_height` begrenzt zusätzlich.
- **Rezepte je Grundriss:**
  - _Hochkant:_ `layout: map_left`, `column_ratio: auto` (oder `1-1`), `map_height_follows_width: true`;
    alternativ mit fester Rasterhöhe (Zeilen im Layout-Dialog der Sections-Ansicht), dann füllt das Bild die Höhe.
  - _Quer:_ `layout: stacked` oder `standard`, Karte oben in voller Breite.
  - _Quadratisch:_ `layout: map_left` mit `column_ratio: 1-1`.
- **Feste Rasterhöhe:** Nutze sie nur mit „Karte links“ oder „Karte rechts“; bei „Gestapelt“ und „Standard“
  scrollt der Inhalt in der Karte, wenn er nicht in die Höhe passt.
- **Zwei Kopien in einem Abschnitt:** Karte und Bedienung lassen sich auf zwei Kopien verteilen, z. B.
  ```yaml
  - type: custom:roborock-card
    entity: vacuum.robert
    areas: { job: false, controls: false, dock: false }   # nur Karte
  - type: custom:roborock-card
    entity: vacuum.robert
    areas: { map: false }                                  # Auftrag, Bedienung, Dock
  ```
  Die Kopien teilen weder Raumauswahl noch Wartezustand: Eine Auswahl in der einen Kopie erscheint nicht in der
  anderen, und der Wartezustand nach „Start“ gilt nur in der Kopie, in der gestartet wurde.
- **Abgrenzung:** Die Karte bestimmt Vorlage, Spaltenanteil und Bildhöhe. Position, Breite und die Zahl der
  Zeilen im Dashboard bestimmt Home Assistant (Layout-Dialog der Sections-Ansicht).
- **Grenzen:** Das Drehen des Grundrisses und das automatische Zuschneiden leerer Ränder gibt es noch nicht.

## Funktionsumfang v0.4.1

Zusätzlich zu v0.4.0:

- **Modus „Benutzerdefiniert“ nicht wählbar:** Die Auswahl des Standard-Reinigungsmodus bietet ihn nicht
  mehr an. Steht der Helfer trotzdem auf „Benutzerdefiniert“, zeigt die Karte den Wert
  gesperrt mit dem Hinweis „In der Karte nicht wählbar“; der Start bleibt möglich. „Smart“ bleibt wählbar.
- **Raumzahl nur an der Start-Taste:** Die Zahl neben der Überschrift „Räume“ entfällt.
- **Statusgesteuerte Startfrist:** Beginnt der Roboter nach dem Start zuerst mit der Moppwäsche oder der
  Staubentleerung, erkennt die Karte das am Status-Sensor als Lebenszeichen. Der Wartezustand der
  Start-Taste endet dann, Pause und Stopp sind frei, die Taste ist gesperrt mit dem Hinweis „Start bereits
  ausgelöst“, und der Auftragsbereich zeigt „Moppwäsche …“ bzw. „Staubentleerung …“. Die Karte wartet danach
  auf den Reinigungsbeginn, insgesamt höchstens 10 Minuten (90 s nach dem Ende des letzten Lebenszeichens). Ohne
  Lebenszeichen bleibt es bei 90 s.
- **Wisch-Intensität im Lauf gesperrt:** Eine Änderung der Wisch-Intensität während der Reinigung kann am
  Gerät einen ungewollten zweiten Lauf auslösen. Deshalb ist sie ab dem Start (auch im Wartezustand und
  während Moppwäsche oder Entleerung nach dem Start) und solange der Roboter reinigt, pausiert oder
  zurückfährt gesperrt („Im Lauf nicht änderbar“). Die Saugstärke bleibt änderbar. Ein noch nicht gesendeter
  Wert der Wisch-Intensität wird beim Start zuerst gesendet, höchstens 5 Sekunden lang.
- **Bereich „Dock“:** Vier Schalter für Mopp-Trocknung, Moppwäsche, Staubentleerung und Kindersicherung,
  immer sichtbar unter den Einstellungen, auch im Lauf bedienbar. Die Karte erkennt die Schalter am
  Dock-Gerät (ersatzweise am Roboter) automatisch; im Editor lassen sie sich über die Felder
  `entities.dock_mop_drying`, `dock_mop_washing`, `dock_dust_emptying` und `dock_child_lock` (`switch.*`)
  von Hand zuordnen. Fehlende Schalter werden ausgeblendet; ohne jeden Schalter entfällt der Bereich. Die
  Anzeige folgt dem Zustand in Home Assistant (kein Vorgriff). Mopp-Trocknung, Moppwäsche und
  Staubentleerung sind Aktionsschalter: „An“ heißt, die Aktion läuft; das Dock schaltet sie selbst wieder
  aus. Ist der Roboter nicht verfügbar, sind alle Kacheln gesperrt.

## Funktionsumfang v0.4

Zusätzlich zu v0.3: **eine Start-Taste** sowie **Saugstärke** und **Wisch-Intensität**.

- Eine Start-Taste statt zwei Knöpfen: „Alle Räume reinigen“ (keine Auswahl), „Ausgewählte Räume reinigen
  (n)“ (Auswahl) oder „Fortsetzen“ (Roboter pausiert; eine geänderte Auswahl gilt erst ab dem nächsten
  Start). Wiederholungen wirken nur bei ausgewählten Räumen.
- Im aufgeklappten Einstellungsbereich stehen, in dieser Reihenfolge: Standard-Reinigungsmodus,
  **Saugstärke**, **Wisch-Intensität**, Wiederholungen.
- Saugstärke und Wisch-Intensität wirken direkt am Gerät (nicht über einen Standard-Helfer) und lassen sich
  auch während einer Reinigung ändern. Die Karte sendet den Wert etwa eine Sekunde nach der letzten Wahl
  einmal; bei mehreren Antipp-Schritten zählt nur der letzte.
- Sichtbarkeit nach Reinigungsmodus: „Nur Saugen“ zeigt nur die Saugstärke, „Nur Wischen“ nur die
  Wisch-Intensität, „Saugen und Wischen“ beide. In „Benutzerdefiniert“ und „Smart“ sind beide gesperrt.
- Die Wisch-Intensität nutzt eine `select`-Entität. Sie wird automatisch erkannt oder im Editor im Feld
  „Wisch-Intensität“ zugeordnet (`entities.mop_intensity`).

## Funktionsumfang v0.3

Zusätzlich zu v0.2: **Raumreinigung**.

- Räume wählen (ohne Reihenfolge festzulegen). Wiederholungen gelten für alle gewählten Räume.
- Auftragsliste mit Zuständen je Raum (enthalten / läuft / erledigt) und Gesamtstatus „Abgeschlossen“ oder
  „Abgebrochen“.
- Stopp-Dialog: Er erscheint nicht vor dem Abbruch, sondern wenn nach einem gestoppten Raumlauf (Zustand
  `idle`, Plan vorhanden) die Start-Taste („Alle Räume reinigen“) gedrückt wird. Auswahl: „Ganze Reinigung
  starten“ oder „Zum Dock“.
- Zusammenklappbarer Einstellungsbereich für Modus und Wiederholungen.
- Standardmodus über den Helfer `cleaning_mode_helper`: Die Karte liest und setzt ihn.
- Geräteübergreifendes Teilen des Plans über den Helfer `job_helper`: Der Plan liegt als Text im Helfer,
  sodass jedes Gerät denselben Auftrag zeigt.
- Seit v0.3.2: Das Ergebnis des letzten Laufs bleibt bis zum nächsten Lauf sichtbar, auch nach dem Neuladen
  der Seite (mit Plan im Helfer).
- Seit v0.3.2: Eine Endzeit-Zeile zeigt, wann der letzte Lauf endete. Sie nutzt die neue optionale Entität
  `entities.last_clean_end` (Zeitstempel-Sensor „Letztes Reinigungsende“). Die Karte erkennt sie automatisch;
  bei Bedarf lässt sie sich von Hand zuordnen:

```yaml
type: custom:roborock-card
entity: vacuum.robert
entities:
  last_clean_end: sensor.robert_last_clean_end
```

- Seit v0.3.3: Ein Start ohne Raumauswahl füllt die Auftragsliste mit allen Räumen der gewählten Karte
  („Ganzes Haus“). Die Liste trägt eine Kennzeichnung, ist wie bei gewählten Räumen sortiert und kennt
  kein „als Nächstes“.

### Helfer einrichten

Beide Helfer sind optional und werden unter _Einstellungen → Geräte & Dienste → Helfer_ angelegt.

```yaml
type: custom:roborock-card
entity: vacuum.robert
cleaning_mode_helper: input_select.roborock_modus
job_helper: input_text.roborock_auftrag
```

1. `input_select` (`cleaning_mode_helper`) mit den Optionen des Selects „Reinigungsmodus“ deines Geräts,
   beim Referenzgerät z. B. `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`.
2. `input_text` (`job_helper`) mit der maximalen Länge **255** Zeichen (Höchstwert in Home Assistant).
   Die maximale Länge muss ausdrücklich auf 255 eingestellt werden, sonst gilt die Standardlänge von 100
   Zeichen. Das betrifft vor allem Aufträge für das ganze Haus mit vielen Räumen: Ein solcher Auftrag braucht
   etwa 18 + 3 × n Zeichen (n = Anzahl der Räume), also bei 255 Zeichen rund 79 Räume, bei 100 Zeichen
   rund 27. Ist der Helfer zu kurz, startet die Reinigung trotzdem, die Karte zeigt den Hinweis „Helfer zu
   kurz“, und der Auftrag wird nicht geteilt: Die Anzeige erscheint nur auf dem startenden Gerät.
3. Beim Referenzgerät wurde beobachtet, dass Nutzer ohne Administratorrechte die Helfer beschreiben können
   (Dienste `input_select.select_option` und `input_text.set_value`); das ist keine allgemeine Zusicherung.
   Sind die Dienste gesperrt, lässt sich der Plan dort nicht speichern.

### Bekannte Grenzen

- Den Fortschritt je Raum rekonstruiert die Karte aus dem Verlauf (History) und Live-Ereignissen. Dabei kann
  ein Zeitversatz entstehen, etwa bei Lücken im Update-Strom; Zustände erscheinen dann etwas verzögert.
- Die Reihenfolge der Räume bestimmt die Roborock-App (Ablauf in der App, gilt für die Reinigung per
  Karte). Die Karte kann sie derzeit weder lesen noch setzen und zeigt die Räume ohne Reihenfolge.
- Der Raum-Sensor ist eine Stichprobe: Bei sehr kurzen Aufenthalten kann die Erkennung „besucht“ fehlen.
  Sehr kurz gemeldete Räume können dann fehlen, und der Lauf kann als „Abgebrochen“ erscheinen.
- Durchfahrten können Räume des Plans vorzeitig als besucht markieren.
- „x von n erledigt“ kann kurz um eins zurückgehen: Meldet das Gerät einen bereits erledigten Raum erneut,
  steht er wieder auf „läuft“.
- Home Assistant liefert kein Endesignal: Ein Abbruch im letzten Raum kann wie ein reguläres Ende aussehen.
- Das Gerät springt am Laufende immer auf `vac_and_mop` zurück; die Karte setzt den Standardmodus vor
  jedem Start.
- Ein Start, während der Verlauf noch lädt (direkt nach dem Öffnen), startet nach einem gestoppten
  Raumlauf ohne Dialog als Ganzreinigung.

Grenzen ab v0.3.2:

- Läuft die Uhr des Browsers 15–80 s vor, läuft die Vorwert-Frist (85 s) live zu früh ab. Auch ein Neuladen
  der Seite heilt das nicht (ADR 0006, Risiko 2).
- Der Wartezustand geht beim Neuladen der Seite innerhalb der 90-s-Startfrist verloren. Ein anderes Gerät
  sieht den Wechsel dann erst mit Laufbeginn.
- Ohne Auftrags-Helfer (`job_helper`) bzw. ohne Plan gibt es keine Raumliste, und nach dem Neuladen zeigt
  die Karte keine Ergebnisanzeige.
- Die Sortierung der Auftragsliste zeigt keine Reihenfolge des Roboters; er folgt der Reihenfolge der App.
- Die Frist von 85 s und die Startfrist von 90 s sind Schätzungen und werden am Gerät bestätigt.

Grenzen ab v0.3.3:

- Fremdstarts (Roborock-App, Taste am Gerät, Automation) und „Fortsetzen“ bleiben ohne Plan.
- Die Karten v0.3.0 bis v0.3.2 zeigen bei einem Ganz-Haus-Auftrag im Helfer den Rückfall (keine
  Raumliste), aber keinen Absturz.
- Seit v0.3.4: Ein Ganz-Haus-Lauf, bei dem alle Räume gemeldet wurden, endet als „Abgeschlossen“. Wurde
  ein Raum nie gemeldet (nicht gereinigt oder zu kurz besucht), endet er als „Lauf beendet“, der Raum
  zeigt „nicht gemeldet“. „Erledigt“ heißt „vom Sensor gemeldet“, nicht „gründlich gereinigt“: Der Roboter
  fährt Räume mehrfach an und reinigt nicht Raum für Raum. Der Fall „nie gemeldet“ ist am Gerät noch nicht
  beobachtet worden.
- Seit v0.3.4: Die Taste „Start“ wartet 90 s auf die Zustandsänderung des Roboters (vorher 20 s).
- Restrisiko: Startet jemand innerhalb von 120 s nach einem eigenen Ganz-Haus-Auftrag in der App eine
  Raumreinigung, kann sie dem alten Plan zugeordnet werden.

Grenzen ab v0.4.3:

- Das Fortsetzungsfenster beträgt 6 Minuten ab dem ersten Andocken; danach gilt der Lauf als beendet.
- Eine Mopp-Wäsche, die länger als 6 Minuten dauert, beendet den Lauf zu früh.
- Das Ende über den Heimfahrt-Status `returning_home` ist am Referenzgerät (S8 MaxV Ultra) belegt; andere Modelle
  können den Status anders melden, dann kann der Lauf zu früh oder erst nach dem Fenster enden (Annahme A-6).
- Ohne Status-Sensor erscheint das Ergebnis erst nach bis zu 6 Minuten; Karten mit und ohne Sensor zeigen das Ende
  unterschiedlich früh.
- Endet ein Lauf über das Fenster und folgt danach ein Lauf ohne Plan, ersetzt dieser das Ergebnis; nach dem
  Ende über den Heimfahrt-Status bleibt das Ergebnis dagegen stehen.
- Am Gerät noch nicht geprüft (Gerätetest G-6): Neuladen mitten im Lauf, Öffnen auf einem zweiten Gerät
  einschließlich Zeitversatz, Stopp bzw. „Zum Dock“ aus der App und der Vergleich der Endzeit mit „Letztes
  Reinigungsende“.
- „Stopp“ und „Zum Dock“ aus der Karte beenden den Lauf sofort; andere Geräte und nach dem Neuladen
  geöffnete Seiten kennen den Aufruf nicht. Sie sehen das Ende, sobald der Roboter einen Zustand meldet, der den
  Lauf beendet (etwa den Heimfahrt-Status `returning_home`), sonst erst nach Ablauf des Fensters.
- Startest du in der App, während eine Unterbrechung läuft, beendet das den alten Lauf erst, wenn der neue
  Auftrag erkannt wird.
- Schließt du Entitäten vom Recorder aus, fehlt der Verlauf: Der Lauf fällt nach dem Neuladen auf den Rückfall
  ohne Plan zurück.
- Überschreibt eine andere Automation oder Integration den Auftrags-Helfer, geht der Plan verloren.
- Ein Plan wird nur angenommen, wenn er höchstens 10 Minuten vor dem Laufbeginn angelegt wurde.
- Der Live-Timer der Karte darf um bis zu 5 Sekunden vom Gerät abweichen.
- Die Modus-Zeile erscheint nur, wenn mindestens eine Modus-Entität (Reinigungsmodus, Wisch-Modus,
  Wischintensität) vorhanden ist. Geräte mit nur dem Attribut der Saugstärke bekommen keine Zeile.
- Die Modus-Zeile ist am Gerät geprüft für den Raumstart aus der Karte und für den Start aus der App
  (Reinigungsmodus, Wischintensität). Nicht geprüft sind: Start ohne Raumauswahl (Ganzes Haus), eine in der
  App abweichend gewählte Saugstärke, App-Start mit Wischen und Zwischenwäsche sowie raumindividuelle Modi.
- Ohne Verlauf (Recorder) zeigt die Karte einen laufenden Lauf nach dem Neuladen ohne Modus.
- Die Reserve für die Modus-Zeile im Ergebnis, solange der Roboter andockt, lässt eine leere Zeile stehen.

Grenzen ab v0.4.1:

- Die Wisch-Intensität springt am Lauf-Ende zusammen mit dem Reinigungsmodus auf einen Gerätewert zurück
  (am Referenzgerät: `extreme` und „Saugen und Wischen“). Die Karte hat dafür keinen Standard-Helfer.
- Der Modus „Nur Saugen“ setzt die Wisch-Intensität am Gerät auf „Aus“. Die Karte sendet beim Start den
  Wert der Wisch-Intensität vor dem Modus; setzt der Moduswechsel sie zurück, geht der gewählte Wert
  verloren.
- Ob eine Änderung der Saugstärke im Lauf einen Folgelauf auslöst, ist am Gerät nicht geprüft. Die Karte
  lässt sie im Lauf zu.
- Ob Pause und Stopp während der Moppwäsche vor dem Start vom Roboter angenommen werden, ist ungeprüft.
- Fällt der Status-Sensor während der Moppwäsche kurz auf „nicht verfügbar“, endet die Lauffrist 90 s nach
  dem Ausfall, und die Anzeige fällt auf „Roboter startet …“ zurück.
- Die Schlüssel der Dock-Schalter (`translation_key`) sind gegen HA Core geprüft, am eigenen Gerät aber nur
  beim Referenzgerät beobachtet. Werden Schalter nicht erkannt, helfen die Editorfelder.

Grenzen ab v0.4.0:

- Wie sich der Reinigungsmodus beim Setzen auf die Stärken auswirkt: siehe „Grenzen ab v0.4.1“.
- Eine Änderung der Saugstärke während des Laufs wirkt laut Nutzerbeobachtung am Gerät sofort; die der
  Wisch-Intensität ist ab v0.4.1 im Lauf gesperrt.
- In den Modi „Benutzerdefiniert“ und „Smart“ sind Saugstärke und Wisch-Intensität nicht einstellbar; die
  Karte zeigt sie gesperrt mit Hinweis.
- Pseudo-Werte der Geräteliste (`off`, `smart_mode`, `custom`) werden nicht zur Auswahl angeboten.
- „Wiederholungen“ gelten nur für ausgewählte Räume; bei „Alle Räume reinigen“ sind sie nicht wirksam.
- Bei „Fortsetzen“ gilt eine geänderte Raumauswahl erst ab dem nächsten Start.

Seit v0.4.0:

- Eine Start-Taste mit dynamischem Text („Alle Räume reinigen“ / „Ausgewählte Räume reinigen (n)“ /
  „Fortsetzen“); der Knopf „Räume reinigen“ entfällt.
- Neue Rolle `entities.mop_intensity` (optional, `select.*`) für die Wisch-Intensität. Die Saugstärke wird
  aus den Attributen der Staubsauger-Entität gelesen.

## Funktionsumfang v0.2

Zusätzlich zu v0.1:

- Kartenbild des Roboters mit Alternativtext und Live-Update; mit Lade-, Leer-, „nicht verfügbar“- und
  Fehlerzustand (beim nächsten Update wird erneut geladen).
- Kartenwahl bei mehreren Karten über die Auswahl „Karte“. Während der Reinigung (Zustand `cleaning`) ist
  der Kartenwechsel gesperrt, mit Hinweis. Fehlschläge und ausbleibende Rückmeldung werden gemeldet.
- Anzeige des aktuellen Raums (Rolle `current_room`).
- Zuordnung per `entities`-Überschreibung über die Rollen `map_image` (Kartenbild), `selected_map`
  (Kartenauswahl) und `current_room`.
- Findet die automatische Zuordnung mehrere passende Kartenbilder, zeigt die Karte das erste und meldet
  „Bild nicht eindeutig“. Mit der Überschreibung `map_image` legst du das Bild fest.

```yaml
entities:
  map_image: image.robert_karte_1
  selected_map: select.robert_karte
  current_room: sensor.robert_aktueller_raum
```

## Funktionsumfang v0.1

- Statusanzeige mit Akku, Reinigungsfortschritt und Roboterfehler.
- Steuerung: Start/Fortsetzen, Pause, Stop, Zum Dock. Nicht verfügbare Aktionen sind gesperrt.
- Hinweis, wenn der Roboter nach einem Befehl nicht reagiert.
- Layout nach Kartenbreite (Container Queries: unter 320 px nur Icons, ab 480 px breiter, ab 800 px zweispaltig), Hell/Dunkel über HA-Themes,
  `prefers-reduced-motion` und `prefers-contrast`.
- Dashboard-Raster: 12 Spalten (mindestens 6), Höhe automatisch.

## Entwickeln

```bash
pnpm --filter ./cards/roborock test:watch   # TDD-Schleife
pnpm --filter ./cards/roborock deploy:dev   # bauen und nach dev/homeassistant/config/www/cards kopieren
pnpm ha:up                                  # lokale HA-Instanz auf http://localhost:8123
pnpm --filter ./cards/roborock test:ha      # HA-E2E-Tests (braucht die laufende Instanz)
```

In der Dev-Instanz einmalig unter _Einstellungen → Dashboards → Ressourcen_ die Ressource
`/local/cards/roborock-card.js` (Typ: JavaScript-Modul) hinzufügen. Die E2E-Konfiguration
(`ha-e2e.config.json`) nutzt die Template-Entitäten aus `dev/homeassistant/config/configuration.yaml`.

## Release

Tag `vX.Y.Z` (passend zur `version` der Karte) pushen. Die GitHub Action baut und hängt
`roborock-card.js` ans Release an.
