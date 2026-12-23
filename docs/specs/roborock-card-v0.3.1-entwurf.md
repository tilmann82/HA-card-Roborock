# Spec (Änderung): Roborock-Karte v0.3.1 – Räume ohne Reihenfolge

- **Status:** freigegeben und in `docs/specs/roborock-card.md` eingearbeitet (2026-12-23; Hauptfassung,
  alle Empfehlungen OE-1 bis OE-7 einschließlich der Vorschläge a–d übernommen; die Rückfalloption bei
  AC-73 entfällt). Maßgeblich ist ab jetzt `roborock-card.md`.
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card.md`, Abschnitte v0.3)
- **Datum:** 2026-12-23
- **Bezug:** ADR 0006 (Entscheidung 3, F-4, Nachträge 10d, 12, 13), Gestaltungsvorgabe
  `docs/design/roborock-card-v0.3-raeume-vorgabe.md` (Abschnitte 7, 7.1, 7.2, 28, 28.1, 28.2, 31, 33)

Kennzeichnung in diesem Dokument:

- **[Verbindlich]** = Entscheidung des Nutzers, nicht mehr zur Diskussion.
- **[Vorschlag, zur Freigabe]** = vom Hauptgespräch vorgeschlagen, noch nicht freigegeben.
- **[Offene Entscheidung OE-n]** = hier neu aufgeworfen, mit Empfehlung (Abschnitt „Offene Entscheidungen“).

## Problem

Die Karte v0.3.0 lässt den Nutzer eine Reihenfolge der Räume festlegen (Positionszahlen an den Chips,
Liste „Reihenfolge“ mit Tasten und Drag & Drop) und zeigt im Auftrag eine Planreihenfolge („1, 2, 3“,
„Nächster: …“, „läuft abweichend von der Reihenfolge“). Gerätetests mit dem echten S8 MaxV Ultra (Debug-Logs)
zeigen, dass diese Reihenfolge **keine Wirkung** hat:

1. **Reihenfolge kommt aus der App.** Der Roboter reinigt in der in der Roborock-App gespeicherten
   „Ablauf“-Reihenfolge der Karte. `app_segment_clean` nimmt nur `segments` und `repeat`; die Reihenfolge der
   IDs im Befehl wird ignoriert (5 von 5 Läufen; Test 5 hat es mit geänderter App-Reihenfolge belegt). Die
   Karte kann die App-Reihenfolge weder lesen noch setzen (python-roborock kennt `get_clean_sequence`,
   ungeprüft; ein Setzbefehl ist nicht bekannt). Die Annahme aus Spike G-3b („Reihenfolge wird
   eingehalten“) ist damit widerlegt; sie beruhte vermutlich auf einem Zufallstreffer mit der App-Reihenfolge.
2. **„Aktueller Raum“ ist eine Stichprobe.** Der Sensor ändert sich nur im Takt der Kartenabrufe der
   Integration (ca. alle 34–42 s; erste Raummeldung ca. 47 s nach Start). Die 60-s-Durchfahrtsregel
   (AC-73, AC-77) ruht auf diesem unsicheren Grund. In Gerätetest 1 wurde das Bad nur 35 s gemeldet, blieb
   „offen“, und der Lauf galt zu Unrecht als „Abgebrochen“.
3. **Kein Ende-Signal.** HA liefert kein Signal, das reguläres Ende von Abbruch unterscheidet
   (Select-Reset und `returning`/`docked` sind identisch; `complete`/`finish_reason` stehen nur im
   Reinigungsprotokoll, nicht in einer Entität).

Folge heute: Die Karte verspricht Steuerbarkeit, die es nicht gibt, und zeigt in der Auftragsliste
systematisch falsche Hinweise („abweichend“, falscher „Nächster“, falsches „Abgebrochen“).

## Nutzer & Kontext

Unverändert gegenüber `roborock-card.md`: Haushaltsmitglieder auf Handy, Tablet und Desktop; Raumreinigung
gelegentlich, Auftragsanzeige auch für Betrachter, die nicht selbst gestartet haben.

## Ziel & Erfolgskriterien

- **[Verbindlich]** Keine Funktion und kein Text der Karte suggeriert mehr, man könne eine Reihenfolge der
  Räume festlegen oder die Karte kenne die Reihenfolge des Roboters. Man wählt eine **ungeordnete Menge** von
  Räumen.
- **[Verbindlich]** Die Auftragsliste bleibt und zeigt, welche Räume zum Auftrag gehören, welche erledigt sind
  und welcher gerade gereinigt wird, **ohne** Reihenfolge (keine Nummern, kein „Nächster“).
- **[Verbindlich]** Die Ende-Logik „erledigt bei Rückkehr“ bleibt in ihrer Grundform: kein Sonderfall „letzter
  Raum springt bei `returning` auf erledigt“, keine Heuristik über den Fortschrittswert.
- Messbar: Ein Lauf wie Gerätetest 1 (alle Planräume mindestens einmal gemeldet, reguläre Rückkehr) endet als
  „Abgeschlossen“ (nur mit Vorschlag a/b, siehe AC-73, AC-76).

## Umfang

## **Enthalten (v0.3.1):**

- Entfernen der Reihenfolge-Bedienung (Positionszahlen an Chips, Liste „Reihenfolge“, Tasten nach vorn/nach
  hinten, Drag & Drop) und aller reihenfolgebezogenen Anzeigen in der Auftragsliste.
- Feste, neutrale Anzeigereihenfolge der Auftragszeilen (Reihenfolge der Raumliste), unabhängig davon, in
  welcher Reihenfolge die IDs im Helfer oder im Befehl stehen.
- **[Vorschlag, zur Freigabe] (a)** 60-s-Regel streichen: Ein Planraum gilt als besucht, sobald „Aktueller
  Raum“ ihn mindestens einmal gemeldet hat.
- **[Vorschlag, zur Freigabe] (b)** Laufende nach `returning` → `docked`: „Abgeschlossen“, wenn alle
  Planräume besucht wurden, sonst „Abgebrochen“ mit den offenen Räumen.
- **[Vorschlag, zur Freigabe] (c)** Aussage „Roboter hält die Reihenfolge ein“ aus README, Spec und ADR
  entfernen; ehrlicher Hinweis, dass die Reihenfolge aus der Roborock-App kommt (Ort: siehe OE-4).
- Dokumentation (README, Spec, ADR-Nachtrag, Gestaltungsvorgabe), Version 0.3.1.

## **Ausdrücklich nicht enthalten:**

- Lesen oder Setzen der App-Reihenfolge (`get_clean_sequence` o. Ä.). **[Vorschlag, zur Freigabe] (d)** als
  Backlog-Eintrag „Spike: Reihenfolge aus der App lesen“ für eine spätere Version, ausdrücklich **nicht**
  v0.3.1.
- Unterscheidung von regulärem Ende und Abbruch über das Reinigungsprotokoll oder den Fortschrittssensor.
- Ein „letzter Raum wird bei `returning` erledigt“-Sonderfall.
- Neue Bedienelemente, neues Layout der Karte, Änderungen an Stopp-Dialog, Startsperren, Standardmodus,
  Einstellungsbereich (außer Platzierungsbeschreibung, AC-128), Kartenbild.
- Ein neues Helferformat oder eine Migration gespeicherter Helferinhalte.

## Daten & Schnittstellen

Änderungen gegenüber der Tabelle in `roborock-card.md`:

| Bereich | Neu (v0.3.1) |
|---|---|
| Raumreinigung | `vacuum.send_command` mit `app_segment_clean`, `segments` = Segment-IDs der gewählten Räume (Menge, aufsteigend sortiert; die Reihenfolge hat für den Roboter keine Bedeutung), `repeat` = Wiederholungen. Der Roboter reinigt in der in der Roborock-App hinterlegten Reihenfolge und wiederholt je Raum hintereinander. |
| Auftrag (geteilt) | Text-Helfer wie bisher, **Format 1 unverändert** (`1|<flag>|<epochSek>|<repeat>|<id>,<id>`). Die Karte schreibt die IDs aufsteigend sortiert; beim Lesen ist jede Reihenfolge gültig und ohne Bedeutung. |
| Abgeleiteter Ablauf | Verlauf von „Aktueller Raum“ wie bisher; der Sensor gilt als **Stichprobe** (Takt ca. 34–42 s), nicht als lückenlose Aufzeichnung. |

**Abwärtskompatibilität des Helfers:** Bereits gespeicherte Aufträge (von v0.3.0, IDs in Wahlreihenfolge)
bleiben gültig und werden gleich angezeigt wie sortiert geschriebene (AC-143). Eine Formatversion „2“ ist
nicht nötig, weil sich weder Felder noch Syntax ändern, nur die Bedeutung der ID-Reihenfolge entfällt.

**Mehrgeräte-Anzeige:** Alle Geräte mit v0.3.1 zeigen denselben Auftrag in derselben Zeilenreihenfolge
(Raumliste), unabhängig vom Helferinhalt (AC-67, AC-143). Ein Gerät mit zwischengespeicherter v0.3.0 zeigt
einen von v0.3.1 geschriebenen Auftrag mit Nummern in aufsteigender ID-Reihenfolge; das ist harmlos und
endet mit dem Neuladen der Karte (Annahme, kein eigenes AC).

## Übersicht: Entfällt / Ändert sich / Bleibt

| Kategorie | AC | Kurzbeschreibung |
|---|---|---|
| **Entfällt** | AC-37 | Reihenfolge ändern (Tasten) |
| **Entfällt** | AC-72 | „Nächster“ |
| **Entfällt** | AC-134 bis AC-139 | Drag & Drop der Reihenfolge |
| **Ändert sich** | AC-36 | Auswahl ohne Positionsanzeige |
| **Ändert sich** | AC-38 | Segmente als Menge, aufsteigend |
| **Ändert sich** | AC-65, AC-67 | Auftrag ohne Reihenfolge, gleiche Anzeige auf allen Geräten |
| **Ändert sich** | AC-68 | Auftragsliste ohne Nummern, Zeilen in Raumlisten-Reihenfolge |
| **Ändert sich** | AC-69 | „läuft“ für jeden offenen Planraum sofort (keine Plan-Nächster-Bedingung) |
| **Ändert sich** | AC-73 | Vorschlag (a): keine 60-s-Regel, kein Hinweis „abweichend“ |
| **Ändert sich** | AC-74 | „unterwegs“ nur noch für Räume außerhalb des Plans (und je nach OE-2 erledigte) |
| **Ändert sich** | AC-75 | erneute Meldung eines erledigten Raums: siehe OE-2 |
| **Ändert sich** | AC-71, AC-76 | Vorschlag (b): Abschluss = alle Planräume besucht; Abbruch sonst |
| **Ändert sich** | AC-77, AC-78, AC-80 | Rückfall ohne 60-s-Regel, Hinweis „Auftrag nicht bekannt“ statt „Reihenfolge nicht bekannt“ |
| **Ändert sich** | AC-84, AC-85, AC-86 | Liste ohne Nummern; kleinste Größe ohne „Nächster“; Screenreader-Text ohne Position |
| **Ändert sich** | AC-124, AC-125, AC-126 | nur Wortlaut: „Reihenfolge“/„Umordnung“ entfällt |
| **Ändert sich** | AC-128 | Platzierung „zwischen Raum-Chips und Räume reinigen“ |
| **Ändert sich** | AC-140, AC-141 | Zuordnung gleichnamiger Räume ohne Planreihenfolge; keine Verweildauern |
| **Neu** | AC-143 | Anzeige und Befehl unabhängig von der ID-Reihenfolge |
| **Neu** | AC-144 | Keine Reihenfolge-Elemente in der Karte (Negativprüfung) |
| **Bleibt** | AC-33 bis AC-35, AC-39 bis AC-41, AC-62 bis AC-64, AC-66, AC-70, AC-79, AC-81 bis AC-83, AC-87, AC-117 bis AC-123, AC-127, AC-129 bis AC-133, AC-142 | Räume wählen, Wiederholungen, Start, Startsperren, Helfer, Stopp-Dialog, Fehlertext, Einstellungsbereich, Lade-/Leer-/Nichtverfügbar-Zustände, Ansage des aktiven Raums |

## Akzeptanzkriterien

Bestehende Nummern bleiben erhalten; geänderte AC ersetzen den bisherigen Text samt Präzisierungen
vollständig. Entfallene AC werden in `roborock-card.md` als „entfallen (v0.3.1)“ markiert, nicht gelöscht.

### Entfallene AC

- **AC-37:** entfallen (v0.3.1). Grund: Die Reihenfolge der Segmente hat keine Wirkung (Problem, Punkt 1).
- **AC-72:** entfallen (v0.3.1). Grund: Ohne bekannte Reihenfolge gibt es keinen „Nächsten“.
- **AC-134 bis AC-139:** entfallen (v0.3.1). Grund: Ohne Reihenfolge-Liste kein Ziehen. Die Annahmen zu
  AC-134 bis AC-139 entfallen mit.

### Geänderte AC: Raumauswahl und Start

- **AC-36 (geändert):** Given eine Raumliste, When der Nutzer Räume an- und abwählt, Then ist der
  Auswahlzustand jedes Raums visuell (nicht nur über Farbe) und für Screenreader erkennbar (Chip mit
  `aria-pressed`), es wird **keine** Position, Nummer oder Reihenfolge der Auswahl angezeigt oder angesagt,
  und der zugängliche Name eines gewählten Chips ist der Raumname (ohne „Position n“). Die Raum-Chips
  behalten ihre Reihenfolge aus der Raumliste, unabhängig von der Reihenfolge des Antippens.
- **AC-38 (geändert):** Given ausgewählte Räume und Wiederholungen = n (1 bis 3), When der Nutzer „Räume
  reinigen“ auslöst, Then wird genau einmal `app_segment_clean` an die Vacuum-Entität gesendet, mit den
  Segment-IDs genau der ausgewählten Räume, jede ID genau einmal, aufsteigend sortiert, und n
  Wiederholungen. Given dieselben Räume wurden in unterschiedlicher Reihenfolge angetippt, Then ist der
  gesendete Aufruf identisch.
  *(Die Nachträge zu AC-124, AC-125 und zum Einstellungsbereich gelten unverändert.)*
- **AC-124 (Wortlaut geändert):** wie bisher, letzter Teilsatz: „… und die Auswahl und Wiederholungen
  bleiben unverändert.“ (statt „Auswahl, Reihenfolge und Wiederholungen“).
- **AC-125 (Wortlaut geändert):** wie bisher, gesperrt sind „die Raum-Chips, der Wiederholungsregler und
  ‚Räume reinigen‘“ (die „Umordnung“ entfällt).
- **AC-126 (Wortlaut geändert):** wie bisher; „(Reihenfolge der übrigen bleibt)“ entfällt, im Fehlerfall
  „bleiben Auswahl und Wiederholungen unverändert“.
- **AC-128 (Wortlaut geändert):** wie bisher, der Bereich „Einstellungen“ liegt „zwischen den Raum-Chips und
  ‚Räume reinigen‘“; in der Aufzählung der außerhalb liegenden Elemente entfällt „Reihenfolge-Liste“.

### Geänderte AC: Auftrag teilen

- **AC-65 (geändert):** Given ein Auftrags-Helfer ist konfiguriert, When der Nutzer eine Raumreinigung über
  die Karte startet, Then schreibt die Karte den Auftrag (Karte, Segment-IDs der gewählten Räume aufsteigend
  sortiert, Wiederholungen, Startzeitpunkt) im bisherigen Format in den Helfer, bevor bzw. während der Start
  gesendet wird.
- **AC-67 (geändert):** Given ein Lauf wurde auf Gerät A mit Helfer gestartet, When die Karte auf Gerät B
  geöffnet oder auf Gerät A neu geladen wird, Then zeigen beide dieselben Räume in derselben
  Zeilenreihenfolge (AC-68) mit denselben Status je Raum.

### Geänderte AC: Anzeige während des Laufs

Begriffe (ersetzen die bisherigen): **Plan** = die Menge der beim Start gewählten Räume samt Wiederholungen,
ohne Reihenfolge. **Besucht** = ein Planraum wurde seit Laufbeginn (einschließlich der Regel von AC-69)
mindestens einmal von „Aktueller Raum“ gemeldet. **Anzeigereihenfolge** = Reihenfolge der Räume in der
Raumliste der ausgewählten Karte (dieselbe wie bei den Raum-Chips).

- **AC-68 (geändert):** Given ein laufender Auftrag mit Plan, When die Karte angezeigt wird, Then erscheinen
  alle Planräume in Anzeigereihenfolge **ohne** Positionsnummer, je mit Status (offen, läuft, erledigt), dazu
  die Zusammenfassung „x von n erledigt“, der Fortschrittsbalken und der Gesamtfortschritt des Laufs aus dem
  Fortschrittssensor. Zeilen wechseln bei Statusänderungen nicht ihre Position.
- **AC-69 (geändert):** Given „Aktueller Raum“ nennt einen offenen Planraum, When die Karte angezeigt wird,
  Then hat genau dieser Raum sofort den Status „läuft“; ein zuvor laufender Planraum erhält „erledigt“
  (AC-70). Der zuletzt vor dem Laufbeginn gemeldete Raum gilt als zum Laufbeginn gemeldet (Dock steht im
  Raum, der Sensor ändert sich beim Start nicht); frühere Meldungen ändern nichts. Höchstens ein Raum hat
  „läuft“.
- **AC-73 (geändert) [Vorschlag (a), zur Freigabe]:** Given „Aktueller Raum“ nennt einen offenen Planraum,
  When die Meldung eintrifft, Then gilt der Raum ohne Mindestdauer als besucht und erhält „läuft“ (AC-69);
  es gibt keine Durchfahrts-Wartezeit für Planräume und keinen Hinweis „abweichend von der Reihenfolge“.
  Given eine Meldung dauerte nur einen Abruftakt (z. B. 35 s), When der Lauf weitergeht, Then bleibt der
  Raum besucht.
  *(Begründung: „Aktueller Raum“ ist eine Stichprobe im Takt von ca. 34–42 s; eine 60-s-Schwelle hält
  tatsächlich gereinigte Räume fälschlich offen (Gerätetest 1). In Kauf genommen: Eine erfasste Durchfahrt
  durch einen offenen Planraum macht ihn vorzeitig „läuft“/„erledigt“, siehe Risiken und OE-2.)*
  *Rückfalloption, falls (a) nicht freigegeben wird:* AC-73 bleibt mit 60-s-Regel, aber ohne den Bezug auf
  „nach Plan nächsten“ Raum und ohne Hinweis „abweichend“: Jeder offene Planraum wird erst nach 60 s
  ununterbrochener Meldung „läuft“.
- **AC-74 (geändert):** Given „Aktueller Raum“ nennt einen Raum, der nicht im Plan ist, When die Karte
  angezeigt wird, Then ändern sich die Status der Planräume nicht, der laufende Raum bleibt „läuft“, und der
  gemeldete Raum erscheint als „unterwegs: <Raum>“ (siehe UI-Auswirkungen). Gleiches gilt für einen
  „erledigten“ Planraum, sofern OE-2 nicht anders entschieden wird.
- **AC-75 (geändert):** Given ein Plan mit Wiederholungen n > 1, When der Roboter einen Raum n-mal
  hintereinander reinigt, Then behält der Raum „läuft“ über alle Durchgänge und wird erst „erledigt“, wenn
  ein anderer Planraum „läuft“ bzw. der Lauf nach AC-76 abgeschlossen wird. Given ein bereits „erledigter“
  Raum wird erneut gemeldet, Then gilt **[OE-2, Empfehlung Variante B]**: Er erhält wieder „läuft“, der
  bisher laufende Raum wird „erledigt“, und „x von n erledigt“ folgt dem (Variante A wäre: Durchfahrt nach
  AC-74, Status bleibt „erledigt“, wie in v0.3.0).
- **AC-71 (geändert):** Given ein Lauf endet über `returning` → `docked` und jeder Planraum ist besucht,
  When die Karte angezeigt wird, Then ist der zuletzt laufende Raum „erledigt“, alle Planräume sind
  „erledigt“, und die Anzeige ist als „Abgeschlossen“ gekennzeichnet; sie bleibt bis zum nächsten Lauf
  sichtbar.
- **AC-76 (geändert) [Vorschlag (b), zur Freigabe]:** Given ein Lauf endet, When die Karte angezeigt wird,
  Then gilt:
  - Ende über `returning` → `docked` und jeder Planraum besucht: „Abgeschlossen“ (AC-71).
  - Ende über `returning` → `docked` mit mindestens einem nie besuchten Planraum: „Abgebrochen“; die nie
    besuchten Räume bleiben „offen“, und auch der zuletzt laufende Raum bleibt „offen“.
  - Jedes andere Ende (Stopp mit `idle`, `paused` → `docked`, `paused` → `idle`, `docked` ohne
    vorheriges `returning`): „Abgebrochen“, der zuletzt laufende Raum bleibt „offen“.
  - Es wird nie ein „Nächster“ genannt. `error` allein beendet den Lauf nicht (AC-120); ein `error`, nach
    dem der Lauf fortgesetzt wird und regulär endet, verhindert „Abgeschlossen“ nicht.
  - Bekannte Grenzen (sichtbar unter „Offene Punkte“): „Zum Dock“, nachdem alle Planräume besucht wurden,
    erscheint als „Abgeschlossen“; ein Planraum, der kürzer als ein Abruftakt gereinigt und daher nie
    gemeldet wurde, führt zu „Abgebrochen“.
  *(Gegenüber v0.3.0 ist die Grundform unverändert: Abschluss nur über `returning` → `docked` ohne offene
  Räume. Neu ist nur, dass „offen“ nicht mehr an der 60-s-Regel und der Planreihenfolge hängt.)*

### Geänderte AC: Rückfall und Fremdstarts

- **AC-77 (geändert):** Given der Roboter reinigt und kein Plan ist dem Lauf zugeordnet (kein Helfer,
  Fremdstart, Helfer passt nicht), When die Karte angezeigt wird, Then zeigt sie den Rückfall: die seit
  Laufbeginn gemeldeten Räume, der aktuell gemeldete als „läuft“, wieder verlassene als „erledigt“, ohne
  Nummern, ohne „x von n“, ohne „Nächster“, mit dem Hinweis „Auftrag nicht bekannt“ (genauer Wortlaut
  ui-designer, OE-5). **[OE-3, Empfehlung: ohne 60-s-Regel]** Jeder gemeldete Raum erscheint, auch wenn er
  nur einen Abruftakt lang gemeldet wurde.
- **AC-78 (geändert):** unverändert bis auf den Verweis: „… nutzt sie den Rückfall nach AC-77 (Hinweis
  ‚Auftrag nicht bekannt‘) …“; Zuordnungsregel und Toleranzen bleiben.
- **AC-80 (geändert):** Given der Verlauf von „Aktueller Raum“ ist nicht abrufbar, When der Rückfall
  angezeigt wird, Then erscheint nur der aktive Raum mit dem Hinweis „Erledigte Räume: nicht ermittelt“;
  ein Plan wird nicht zugeordnet, der Hinweis „Auftrag nicht bekannt“ erscheint zusätzlich (wie bisher
  `order_unknown`, nur mit neuem Text).
- **AC-140 (geändert):** Given der Plan enthält mehrere Räume mit gleichem Namen X und „Aktueller Raum“
  meldet X, When die Karte angezeigt wird, Then gilt: Hat der laufende Raum den Namen X, bleibt er „läuft“;
  sonst erhält der erste offene Raum namens X in Anzeigereihenfolge „läuft“; gibt es keinen offenen, gilt
  für die erledigten Räume namens X die Regel von AC-75 (bei Variante B der erste in Anzeigereihenfolge).
  *(Bekannte Grenze bleibt: Zwei gleichnamige Räume hintereinander ändern „Aktueller Raum“ nicht; der zweite
  bleibt „offen“ und der Lauf endet dann nach AC-76 als „Abgebrochen“.)*
- **AC-141 (geändert):** wie bisher, ohne den Zusatz „Verweildauern nach den Zeitstempeln der Meldungen“:
  Passt der nachträglich erhaltene Plan, werden die Status je Raum aus allen seit Laufbeginn gemeldeten
  Räumen nachgezogen, mit demselben Ergebnis wie bei einer Karte, die den Lauf von Anfang an verfolgt hat.

### Geänderte AC: Größenklassen und Barrierefreiheit

- **AC-84 (geändert):** Given ein schmaler Container, When ein Lauf mit Plan angezeigt wird, Then erscheint
  der Plan als senkrechte Liste **ohne Nummern** ohne horizontales Scrollen; Given ein breiter Container,
  Then steht der Plan neben dem Kartenbild.
- **AC-85 (geändert):** Given eine sehr kleine Kartengröße im Abschnitts-Raster, When ein Lauf aktiv ist,
  Then zeigt die Karte mindestens den aktiven Raum und „x von n erledigt“ (kein „Nächster“).
- **AC-86 (geändert):** Given ein beliebiger Status je Raum, When er angezeigt wird, Then ist er zusätzlich
  zur Farbe durch Text bzw. Symbol unterscheidbar und für Screenreader als „<Raum>, <Status>“ lesbar (ohne
  „<Position> von <n>“, mit und ohne Plan gleich); Kontrast erfüllt WCAG AA in Hell und Dunkel.

### Neue AC

- **AC-143:** Given zwei Helferinhalte mit denselben Segment-IDs in unterschiedlicher Reihenfolge (z. B.
  `1|0|<t>|1|17,16` von v0.3.0 und `1|0|<t>|1|16,17`), When die Karte jeweils den passenden Lauf anzeigt,
  Then sind Zeilen, Zeilenreihenfolge, Status und Abschlussbewertung identisch, und beide Inhalte gelten als
  gültig (keine Fehlermeldung, kein Rückfall). Given die Karte schreibt einen Auftrag, Then stehen die IDs
  darin aufsteigend und ohne Duplikate.
- **AC-144:** Given die Karte zeigt den Raumbereich mit 0, 1 oder mehreren gewählten Räumen bzw. die
  Auftragsliste in einem beliebigen Zustand (läuft, pausiert, abgeschlossen, abgebrochen, Rückfall), When
  sie angezeigt wird, Then gibt es keine Liste „Reihenfolge“, keine Tasten „nach vorn/nach hinten“, keine
  Griffe zum Ziehen, keine Positionszahlen an Chips oder Zeilen, keine Angabe „Nächster“ und keinen Text,
  der eine Reihenfolge behauptet oder anbietet (de/en, sichtbar und in zugänglichen Namen bzw.
  Live-Regionen).

## Randfälle & Fehlerverhalten

- Erfasste Durchfahrt durch einen offenen Planraum: Der Raum wird vorzeitig „läuft“ und beim nächsten
  gemeldeten Planraum „erledigt“. Mit OE-2 Variante B wird er beim eigentlichen Reinigen wieder „läuft“.
- Dock steht in einem Planraum, der Roboter fährt zuerst in einen anderen Planraum: Der Dock-Raum ist ab
  Laufbeginn „läuft“ (AC-69) und wird beim Wechsel „erledigt“, obwohl er noch nicht gereinigt ist. Mit
  Variante B korrigiert sich das, sobald er wieder gemeldet wird.
- Planraum wird nie gemeldet (kürzer als ein Abruftakt gereinigt oder Sensor `unavailable`): Lauf endet als
  „Abgebrochen“ mit diesem Raum „offen“ (bekannte Grenze von AC-76).
- Helfer aus v0.3.0 mit unsortierten IDs: gültig, Anzeige nach AC-143.
- Helfer mit doppelter ID (nur von Hand möglich): Die Karte stürzt nicht ab; ob die ID einmal oder zweimal
  erscheint, entscheidet der architect (Empfehlung: einmal).
- Randfälle aus `roborock-card.md`, Abschnitt „Randfälle“: „Mehrere Planräume mit gleichem Namen: Zuordnung
  nach Planreihenfolge“ wird zu „nach Anzeigereihenfolge (AC-140)“.

## Nicht-funktionale Anforderungen

- **Performance:** Entfällt der 60-s-Zeitgeber (Vorschlag a), gibt es während eines Laufs keinen
  Zeitgeber mehr für Verweildauern; keine neue Abfrage, kein neuer Verlaufsabruf.
- **Datenschutz:** Der Helfer enthält Raum-IDs, Wiederholungen und Startzeitpunkt; „Reihenfolge“ entfällt
  aus der Beschreibung.
- **Barrierefreiheit:** Wegfall der Ziehgeste und der Umordnungs-Tasten verringert die Tab-Stopps
  (Chips → Einstellungen → Start). Gewählt-Zustand der Chips bleibt ohne Farbe erkennbar (OE-1).
- **Wartbarkeit:** Gegenstandslose Reihenfolge-Tests werden entfernt (begründet, siehe Anhang), keine
  verbleibende Prüfung wird abgeschwächt.

## UI-Auswirkungen

**Verschwindet:**

| Element | Ort | Begründung |
|---|---|---|
| Nummern-Badge an gewählten Chips, „Position n“ im zugänglichen Namen | Raum-Chips | suggeriert Reihenfolge; Ersatz siehe OE-1 |
| Gruppe „Reihenfolge“ mit Liste, Tasten nach vorn/nach hinten, Positionsansage | Raumbereich | Reihenfolge wirkungslos |
| Drag-Griffe, Drag & Drop, Einfügemarke, Anhebung | Raumbereich | wie oben |
| Positionszahlen der Zeilen | Auftragsliste | keine Reihenfolge bekannt |
| „Nächster: …“ | Auftragsliste, auch kleinste Größe | keine Reihenfolge bekannt |
| „<Raum> läuft abweichend von der Reihenfolge“ | Auftragsliste | ohne Planreihenfolge gegenstandslos |
| „Reihenfolge nicht bekannt“ | Auftragsliste (Rückfall) | ersetzt durch „Auftrag nicht bekannt“ (OE-5) |

**Bleibt:**

- Räume wählen (Chips, `aria-pressed`), Zähler „n gewählt“, Wiederholungen im Einstellungsbereich,
  „Räume reinigen“ mit allen Sperren (AC-124, AC-125, AC-127), Start-Fehlerzustände.
- Auftragsliste mit Status offen/läuft/erledigt (Symbol + Wort), aktive Raumzeile hervorgehoben,
  „x von n erledigt“, Fortschrittsbalken, Pillen „Abgeschlossen“/„Abgebrochen“/„nicht aktuell“,
  Ladezustand, Live-Ansage „Jetzt: <Raum>“ (AC-87).
- Stopp-Dialog (AC-119), Fehlertext „Unterbrochen“ (AC-120).
- **„unterwegs: <Raum>“ bleibt (Empfehlung).** Begründung: Die Zeile behauptet keine Reihenfolge, sondern
  gibt den zuletzt gemeldeten Raum wieder, wenn er nicht im Plan ist (z. B. Flur). Ohne sie stünde in der
  Zusammenfassung ein laufender Raum, während der Sensor etwas anderes meldet, was wie ein Fehler der Karte
  wirkt. Der Text ist kurz und erscheint nur bei Bedarf. Bei OE-2 Variante B tritt er seltener auf (nur
  noch für Räume außerhalb des Plans). Wenn der Nutzer eine ruhigere Liste bevorzugt, kann sie entfallen,
  ohne andere AC zu berühren.

**Zeilenreihenfolge der Auftragsliste:** Anzeigereihenfolge = Raumliste (beim Referenzgerät aufsteigende
Segment-ID, wie die Chips). Verworfen: Gruppierung nach Status (läuft oben, dann offen, dann erledigt), weil
Zeilen springen würden und das wieder eine Abfolge andeutet; alphabetisch, weil die Chips nicht alphabetisch
stehen und Liste und Chips sich sonst unterscheiden.

**ui-designer nötig für:** Gewählt-Optik der Chips ohne Zahl (OE-1), Abstände im Raumbereich nach Wegfall
der Reihenfolge-Gruppe, Zeilen der Auftragsliste ohne Nummernspalte (Einzug), kleinste Größe ohne „Nächster“,
Wortlaut des Rückfall-Hinweises (OE-5), Nachtrag zur Gestaltungsvorgabe (Abschnitte 7, 7.1, 7.2, 9, 10, 28,
28.1, 28.2, 31, 33 als „entfallen/geändert v0.3.1“ markieren). Sichtprüfung Hell/Dunkel und schmal/breit.

## Barrierefreiheit und Texte (i18n)

| Schlüssel | Änderung |
|---|---|
| `rooms_chip_position` | entfällt |
| `rooms_order_title` | entfällt |
| `rooms_move_earlier`, `rooms_move_later` | entfallen |
| `rooms_moved` | entfällt (samt Statusregion der Umordnung, sofern sie nichts anderes ansagt) |
| `job_next_label` | entfällt |
| `job_out_of_order` | entfällt |
| `job_order_unknown` | entfällt, ersetzt durch neuen Schlüssel (z. B. `job_plan_unknown`): de „Auftrag nicht bekannt“, en „Job not known“ (Vorschlag, OE-5) |
| `job_item_label` | geändert: „{room}, {status}“ (ohne `{pos} of {total}`); damit gleich `job_item_label_fallback`, der architect darf beide zusammenlegen |
| `job_passing` | bleibt (Empfehlung) |
| `job_progress`, `job_status_*`, `job_done_label`, `job_aborted_label`, `job_stale`, `job_done_unknown`, `job_active_announce` | bleiben |

Neue Texte nur, wenn OE-4 einen Hinweis in der Karte beschließt (Empfehlung: nein).

## Offene Punkte / Annahmen

- **Widerruf G-3b:** Die Spike-Aussage „Reihenfolge wird eingehalten“ ist widerlegt; in `roborock-card.md`
  (Offene Punkte G-3) und ADR 0006 (G-3b, F-4) als korrigiert vermerken.
- **Annahme entfällt** (bei Freigabe von a): „Durchfahrten dauern unter 60 Sekunden (AC-73, AC-77)“.
- **Annahme:** Der Abruftakt von „Aktueller Raum“ (ca. 34–42 s) gilt für das Referenzgerät; andere Geräte
  oder Integrationsversionen können abweichen.
- **Bekannte Grenzen (sichtbar dokumentieren):** „Zum Dock“ nach dem Besuch aller Planräume erscheint als
  „Abgeschlossen“; nie gemeldeter Planraum führt zu „Abgebrochen“; erfasste Durchfahrten können Planräume
  vorzeitig als besucht markieren.
- **Annahme:** Ein Gerät mit zwischengespeicherter v0.3.0 zeigt kurzzeitig Nummern; kein eigenes AC.
- **Backlog [Vorschlag (d), nicht v0.3.1]:** „Spike: Reihenfolge aus der App lesen und ggf. setzen“, siehe
  Abschnitt Dokumentation.
- Alle unter „Offene Entscheidungen“ genannten Punkte.

---

## Offene Entscheidungen (mit Empfehlung)

- **OE-1: Gewählt-Optik der Chips ohne Zahl.** Optionen: (A) Häkchen-Symbol an Stelle des Nummern-Badges,
  plus Rand, 600er-Schrift, `aria-pressed`; (B) nur Rand/Tönung/Schrift ohne Symbol. **Empfehlung A:**
  Zustand bleibt ohne Farbe erkennbar (bisher trug die Zahl diesen Teil), gleiche Außenmaße, kein Sprung.
  Umsetzung durch den ui-designer.
- **OE-2: Erneute Meldung eines erledigten Planraums.** (A) wie v0.3.0: Durchfahrt, bleibt „erledigt“.
  (B) Raum wird wieder „läuft“, der bisher laufende „erledigt“. **Empfehlung B:** Ohne 60-s-Regel werden
  erfasste Durchfahrten und der Dock-Raum häufiger vorzeitig „erledigt“; mit A zeigt die Karte danach
  minutenlang einen falschen aktiven Raum, während der Roboter den erledigten Raum tatsächlich reinigt.
  Preis von B: „x von n erledigt“ kann kurz um eins zurückgehen; die Ende-Logik (AC-76) bleibt unberührt,
  weil „besucht“ erhalten bleibt.
- **OE-3: 60-s-Regel auch im Rückfall streichen?** (A) streichen (jeder gemeldete Raum erscheint),
  (B) im Rückfall beibehalten. **Empfehlung A:** gleiche Regel mit und ohne Plan, kein Zeitgeber mehr,
  tatsächlich gereinigte, kurz gemeldete Räume fehlen nicht mehr. Preis: Durchfahrtsräume wie der Flur
  erscheinen im Rückfall als „erledigt“; der Hinweis „Auftrag nicht bekannt“ ordnet das ein.
- **OE-4: Hinweis „Reihenfolge kommt aus der Roborock-App“ in der Karte?** (A) kein Hinweis in der Karte,
  nur README „Bekannte Grenzen“ und Release-Notiz; (B) einmaliger, dezenter Satz unter den Raum-Chips,
  z. B. „Die Reihenfolge legt die Roborock-App fest.“; (C) Hinweis in der Auftragsliste. **Empfehlung A:**
  Ein dauerhafter Satz über etwas, das die Karte nicht beeinflusst, ist Rauschen (Zurückhaltung nach dem
  Designleitfaden) und lenkt den Blick gerade auf das Thema Reihenfolge; ohne Nummern und Ziehgriffe
  entsteht die Erwartung gar nicht erst. Wer aus v0.3.0 die Umordnung kennt, erfährt die Änderung aus der
  Release-Notiz. B wäre vertretbar, falls Nutzer in der Abnahme nach der Reihenfolge suchen; C ist
  abzulehnen, weil der Auftrag zur Laufzeit keine Handlung anbietet.
- **OE-5: Wortlaut des Rückfall-Hinweises.** Vorschlag de „Auftrag nicht bekannt“, en „Job not known“;
  Alternative mit Erklärung de „Auftrag nicht bekannt – Räume laut ‚Aktueller Raum‘“. **Empfehlung:**
  kurze Fassung, Feinschliff durch den ui-designer.
- **OE-6: Zeilenreihenfolge der Auftragsliste.** Empfehlung Raumlisten-Reihenfolge (siehe UI-Auswirkungen);
  zur Bestätigung durch den Nutzer.
- **OE-7: Freigabe der Vorschläge (a), (b), (c), (d).** Empfehlung: alle freigeben. (a) und (b) hängen
  zusammen; ohne (a) bleibt der Fehler aus Gerätetest 1 bestehen (Rückfalloption bei AC-73 beschrieben).

---

## Anhang (nicht normativ): Hinweise für architect und /tdd

Dieser Anhang benennt den realistischen Umfang im Bestand. Lösungsentscheidungen trifft der architect
(ADR-Nachtrag zu ADR 0006).

### Datenmodell und Codec

- `core/job-codec.ts`: Format 1 bleibt; `encodeJob` schreibt IDs aufsteigend und ohne Duplikate (neuer
  Test), `decodeJob` bleibt tolerant gegenüber jeder Reihenfolge (bestehende Tests bleiben). Kommentar
  „Segment ids in cleaning order“ wird zu „set of segment ids“.
- `core/room-selection.ts`: `toggleRoom` bleibt; `moveRoom`, `moveRoomTo`, `dropIndex`, `MoveDirection`
  entfallen. `buildSegmentCleanCall` sortiert die IDs (AC-38). Ob die Auswahl intern ein sortiertes Array
  bleibt, entscheidet der architect.

### Reducer (`core/run-reducer.ts`) und RunController

- **Entfällt:** `DWELL_SECONDS`, `settle()` samt Auswertung vor jedem Ereignis, Flag `out_of_order`,
  `notice: "out_of_order"`, `RunView.next`, `firstOpenIndex`-Bedingung in `onRoom` (jeder offene Planraum
  wird sofort befördert), Verweildauer in `visitsAfterLeaving` (bei OE-3 A).
- **Ändert sich:** `notice: "order_unknown"` → neuer Name (z. B. `plan_unknown`), gleiche Bedingung (kein
  Plan); `RoomRow.position` entfällt oder wird reiner Anzeigeindex ohne Bedeutung; Plan-Zeilen werden in
  Raumlisten-Reihenfolge gebildet statt in Helfer-Reihenfolge (AC-143); bei OE-2 B darf ein `done`-Raum
  wieder `running` werden, ein zusätzliches „besucht“-Merkmal je Zeile hält die Abschlussbewertung stabil.
- **Bleibt:** Laufbeginn/-ende, `unavailable`/`unknown`-Überbrückung (AC-142), Plan-Zuordnung mit
  Toleranzen (AC-78), später Plan mit Nachspielen (AC-141), Fehlertext (AC-120), `passing`, Status-Sensor
  `cleaning` (F-8). Abschlussregel „`returning` → `docked` ohne offene Zeile“ bleibt wörtlich; nur die
  Bedeutung von „offen“ ändert sich.
- **Rückfall bei nicht abrufbarem Verlauf:** unverändert (Laufbeginn aus Live-Zustand, kein Plan, Hinweis
  mit neuem Namen, „Erledigte Räume: nicht ermittelt“).
- **RunController (`run-controller.ts`):** Der Zeitgeber für die 60-s-Frist und die `tick`-Ereignisse
  entfallen mit (a). `SKEW_AHEAD_SECONDS = DWELL_SECONDS + 20` darf sich nicht still ändern: Wert 80 s als
  eigene Konstante beibehalten (Versatzkorrektur ist unabhängig von der Raumregel).

### UI-Dateien

- `ui/order-drag.ts`: entfällt; `roborock-card.ts`: `OrderDrag`, `onRoomDragStart`, `applyMove`,
  Fokus-Wiederherstellung nach Verschieben, `rooms_moved`-Ansage entfallen.
- `ui/rooms-view.ts`: `orderList` entfällt, Chip ohne Badge/Positionslabel (OE-1); `ui/icons.ts`:
  Griff- und Chevron-Symbole entfallen, falls nicht anderweitig genutzt; `ui/styles.ts`: `.room-order*`,
  Drag-Stile, `.job-next*`, Nummernspalte der `.job-list` entfallen.
- `ui/run-list-view.ts`: `job-next`, `out_of_order`-Hinweis, Positions-Label entfallen; Hinweistext neu;
  `<ol>` darf `<ul>` werden (Entscheidung ui-designer, Listensemantik mit `role="list"` bleibt).
- `i18n.ts`: Schlüssel laut Tabelle oben.

### Betroffene Tests (grob)

Grundsatz: Nur Tests löschen, deren geprüftes Verhalten laut dieser Spec entfällt; jede Änderung eines
bestehenden Tests verweist auf das geänderte AC. Keine verbleibende Zusicherung wird abgeschwächt.

| Datei | Maßnahme | Begründung |
|---|---|---|
| `src/core/room-selection-drag.test.ts` | löschen | AC-134 bis AC-139 entfallen |
| `src/rooms-order-drag.test.ts` | löschen | wie oben |
| `src/order-drag-styles.test.ts` | löschen | wie oben |
| `src/core/room-selection.test.ts` | `moveRoom`-Fälle löschen, Sortierung beim Aufruf ergänzen | AC-37 entfällt, AC-38 geändert |
| `src/rooms-selection-view.test.ts`, `src/rooms-selection-review.test.ts` | Reihenfolge-Liste und Chip-Positionen entfernen; Gewählt-Zustand, Sperren und Start bleiben; AC-144 ergänzen | AC-36, AC-37, AC-144 |
| `src/settings-disclosure.test.ts` | Positionsbezug „nach Reihenfolge-Liste“ anpassen | AC-128 |
| `src/job-start.test.ts`, `src/job-start-review.test.ts` | erwartete `segments` und Helfertext aufsteigend | AC-38, AC-65 |
| `src/core/job-codec.test.ts` | Sortierung/Duplikate beim Schreiben ergänzen | AC-143 |
| `src/core/run-reducer.test.ts`, `src/core/run-reducer-review.test.ts` | 60-s-, `out_of_order`- und `next`-Fälle löschen; neue Fälle: Planraum nach einer Meldung besucht, Gerätetest-1-Szenario „Abgeschlossen“, beliebige Besuchsreihenfolge, Helfer-Reihenfolge ohne Einfluss, OE-2 | AC-69, AC-73, AC-75, AC-76, AC-143 |
| `src/run-controller.test.ts` | Zeitgeber-Fälle der 60-s-Frist löschen; Versatzkorrektur (80 s) bleibt geprüft | AC-73 (a) |
| `src/run-list-view.test.ts`, `src/layout.test.ts` | „Nächster“, „abweichend“, Positions-Label löschen; neuer Hinweistext; kleinste Größe ohne „Nächster“ | AC-72, AC-85, AC-86 |
| `e2e-ha/rooms.spec.ts` | AC-36/AC-37-Tests ersetzen (Auswahl ohne Nummern), AC-38 mit sortierten Segmenten, AC-68 ohne Reihenfolge | AC-36, AC-37, AC-38, AC-68 |

### Dokumentation

- `README.md` und `cards/roborock/README.md`: „Reihenfolge per Tasten und Drag & Drop“ entfernen; Hinweis
  unter „Bekannte Grenzen“: „Die Reihenfolge der Räume legt die Roborock-App fest (Ablauf der Karte); die
  Karte kann sie weder lesen noch ändern.“ Den Satz „Lässt sich die Reihenfolge aus dem Verlauf nicht
  ermitteln …“ ersetzen durch den Rückfall „Auftrag nicht bekannt“. Nebenbei korrigieren: „Pro Raum lassen
  sich Wiederholungen einstellen“ ist falsch (Wiederholungen gelten für alle Räume). Grenzen aus AC-76
  aufnehmen.
- `docs/specs/roborock-card.md` (nach Freigabe): AC wie oben; Umfang v0.3, Ziel & Erfolgskriterien
  („geplante Räume in Reihenfolge … nächster Raum“), Datentabelle (Raumreinigung, Auftrag), Datenschutz,
  UI-Anforderungen („nummerierte Liste“, „Nächster“), Randfälle, Offene Punkte (G-3b widerrufen, 60-s-Annahme)
  anpassen; Nachtrag Drag & Drop als „entfallen (v0.3.1)“ markieren; Abschnitt v0.3.1 im Umfang ergänzen.
- **ADR 0006, Nachtrag v0.3.1 (architect):** G-3b korrigiert; F-4 (Reihenfolge-/Verweildauerregel)
  ersetzt; Nachtrag 10d (Drag & Drop) als zurückgenommen; Modulübersicht („Nächster, Abweichung“) und
  Teststrategie aktualisieren; Zeitgeber-Regel im Nachtrag Inkrement 13 anpassen; Risiko 5 neu bewerten.
- **Gestaltungsvorgabe:** Nachtrag v0.3.1 durch den ui-designer (siehe UI-Auswirkungen).
- **Spike-Anleitung (Backlog, Vorschlag d, nicht v0.3.1):** Ergänzung in `docs/spikes/` mit: Aufruf
  `vacuum.send_command` mit `command: get_clean_sequence` (ohne Parameter) an der Vacuum-Entität über die
  Entwicklerwerkzeuge, Debug-Logging der Roborock-Integration aktivieren, Antwort im Log notieren; Antwort
  nach zwei verschiedenen App-Reihenfolgen vergleichen; prüfen, ob ein Setzbefehl existiert
  (python-roborock-Quelltext, App-Verhalten). Ergebnis entscheidet, ob eine spätere Version die Reihenfolge
  wieder anzeigt (nur lesend) oder setzt. Bis dahin bleibt AC-144 gültig.

### Inkrement-Vorschlag für /tdd

| Nr. | Inhalt | AC | Größe | ui-designer |
|---|---|---|---|---|
| 15a | Kern: Auswahl als Menge, sortierter Aufruf, Codec schreibt sortiert, Raumlisten-Reihenfolge im Plan | AC-38, AC-65, AC-143 | klein | nein |
| 15b | Reducer und RunController: 60-s-Regel, `out_of_order`, `next`, Zeitgeber entfernen; Abschlussregel mit „besucht“; OE-2; Rückfall-Hinweis umbenannt | AC-69 bis AC-80, AC-140, AC-141 | mittel | nein |
| 15c | Raumbereich: Reihenfolge-Liste, Drag & Drop, Chip-Nummern entfernen; Gewählt-Optik nach OE-1; Einstellungsbereich-Platzierung | AC-36, AC-37, AC-124 bis AC-128, AC-134 bis AC-139, AC-144 | mittel (überwiegend Löschen) | ja (Vorgabe vor Rot, Sichtprüfung) |
| 15d | Auftragsliste: Nummern, „Nächster“, „abweichend“ entfernen, Texte und i18n, kleinste Größe | AC-68, AC-84 bis AC-86, AC-144 | klein bis mittel | ja (Sichtprüfung) |
| 15e | E2E-Anpassung, README, Version 0.3.1, Spec-/ADR-Nachträge | alle obigen | klein | nein |

Reihenfolge 15a → 15b → 15c/15d (unabhängig voneinander) → 15e. Abnahme des letzten Inkrements mit `opus`
(vollständiges Feature). Erwartete Netto-Änderung: deutlich mehr gelöschte als neue Zeilen; die
Eskalationsschwelle des Reviews (250 Zeilen Produktivcode) wird durch die Löschungen in 15c voraussichtlich
erreicht.

## Risiken

1. **Vorzeitig „erledigt“ ohne 60-s-Regel:** Erfasste Durchfahrten und der Dock-Raum werden früher als
   besucht gewertet. Gemildert durch OE-2 B (Rückkehr zu „läuft“). Rest: Ein vorzeitig besuchter Raum kann
   bei „Zum Dock“ zu „Abgeschlossen“ statt „Abgebrochen“ führen.
2. **Nie gemeldeter Planraum:** Sehr kleine Räume können zwischen zwei Abrufen vollständig gereinigt werden
   und führen zu „Abgebrochen“. Am Gerät mit dem kleinsten Raum prüfen.
3. **Funktionsabbau in einer Patch-Version:** Nutzer von v0.3.0 verlieren die (wirkungslose) Umordnung.
   Release-Notiz muss das klar sagen; Versionsnummer 0.3.1 ist Nutzerentscheidung.
4. **Abtakt des Sensors geräteabhängig:** Andere Modelle oder Integrationsversionen können anders takten;
   die Regel „einmal gemeldet“ ist davon weniger abhängig als die 60-s-Regel.
5. **Testabbau wird als Abschwächung missverstanden:** Jede Löschung im Review mit AC-Verweis begründen
   (Tabelle oben); Reviewer prüft, dass keine verbleibende Zusicherung entfällt.
6. **Gemischte Kartenversionen im Haushalt:** Zwischengespeicherte v0.3.0 zeigt Nummern; harmlos, nach
   Neuladen behoben.
