# Spec: Roborock-Karte (Steuerung, Karte, Räume, Einstellungen, Wartung)

- **Status:** Entwurf
- **Art:** HA-Karte
- **Datum:** 2026-12-20
- **Letzte Änderung:** 2027-01-02, v0.4.3 „Reinigungsmodus am Auftrag“ und „Letzter Auftrag zuverlässig
  anzeigen“ (Änderungs-Specs `docs/specs/roborock-card-v0.4.3-laufmodus-entwurf.md` und
  `docs/specs/roborock-card-v0.4.x-letzter-auftrag-entwurf.md`; Abschnitt „Änderungen v0.4.3“). Davor:
  2026-12-23, v0.3.2 „Laufwechsel, Wartezustand, Sortierung, Ergebniszeit“ (Änderungs-Spec
  `docs/specs/roborock-card-v0.3.2-entwurf.md`, vom Nutzer freigegeben; Abschnitt „Änderungen v0.3.2“). Davor:
  2026-12-23, v0.3.1 „Räume ohne Reihenfolge“ (Änderungs-Spec `docs/specs/roborock-card-v0.3.1-entwurf.md`, vom
  Nutzer freigegeben; Abschnitt „v0.3.1 Änderung“)

## Problem

Roborock-Saugroboter (Referenzgerät: S8 MaxV Ultra „Robert" mit Dock „Robert Dock") sind über die
Core-Roborock-Integration in Home Assistant eingebunden. Die Entitäten (Vacuum, Selects, Sensoren,
Buttons, Kartenbild) sind auf viele Einzelkarten verteilt; Raumreinigung erfordert heute manuelle
Aktionsaufrufe mit Segment-IDs. Wartungs- und Dock-Zustände sind nur verstreut sichtbar. Wer nicht selbst
gestartet hat, kann nicht nachvollziehen, welche Räume ein laufender Auftrag umfasst und wie weit er ist.
Ohne eigene Karte bleibt die Bedienung zersplittert oder läuft über die Roborock-App außerhalb von HA.

Bestehende HACS-Karten (z. B. roborock-vacuum-map-card, xiaomi-vacuum-map-card) wurden geprüft; der
Nutzer entscheidet sich bewusst für eine komplett eigene Karte über alle Releases, die der
Designsprache des Projekts folgt.

## Nutzer & Kontext

- Haushaltsmitglieder mit Zugriff auf das HA-Dashboard, auch solche, die den Lauf nicht selbst
  gestartet haben (zweiter Betrachter auf einem anderen Gerät).
- Geräte: Handy (Hochformat, schmal), Tablet, Laptop/Desktop. Die Karte passt sich der verfügbaren
  **Containerbreite** an, nicht der Fenstergröße.
- Nutzung: mehrmals täglich kurz (Status ansehen, Start/Dock), gelegentlich gezielt (Raumreinigung,
  Einstellungen), selten (Wartung).

## Ziel & Erfolgskriterien

- Alle täglichen Aktionen (Status, Start/Pause/Stop/Dock, Raumreinigung) sind von einer Karte aus mit
  höchstens drei Interaktionen erreichbar.
- Die Karte funktioniert für beliebige Roborock-Geräte der Core-Integration ohne manuelle
  Entitätszuordnung (automatische Erkennung), sofern die Entitäten existieren.
- Bedienelemente richten sich nach den tatsächlich gemeldeten Fähigkeiten des Geräts (Feature-Flags,
  Optionslisten), nicht nach fest verdrahteten Annahmen über ein Modell.
- Jeder Betrachter sieht während einer über die Karte gestarteten Raumreinigung (bei eingerichtetem
  Helfer) dieselben Angaben: geplante Räume, aktiver Raum, erledigte Räume.
  *(Geändert v0.3.1: ohne Reihenfolge und ohne „nächster Raum“. Keine Funktion und kein Text der Karte
  suggeriert, man könne eine Reihenfolge der Räume festlegen oder die Karte kenne die Reihenfolge des
  Roboters; gewählt wird eine ungeordnete Menge von Räumen. Messbar: Ein Lauf wie Gerätetest 1 (alle
  Planräume mindestens einmal gemeldet, reguläre Rückkehr) endet als „Abgeschlossen“.)*
- Fehlende oder nicht verfügbare Entitäten führen nie zu einer leeren oder abgestürzten Karte, sondern
  zu verständlichen Hinweisen bzw. ausgeblendeten Bereichen.
- Jedes Release ist einzeln nutzbar und durch die Akzeptanzkriterien seines Abschnitts abgedeckt.

## Umfang

## **Enthalten (MVP):**

Auslieferung in fünf Releases; v0.1 ist das MVP.

- **v0.1 Steuerung & Status:** Konfigurationsprüfung, visueller Editor, Geräteauswahl mit automatischer
  Entitätserkennung und Überschreibung im Editor, Anzeige von Status/Akku/Fehler/Reinigungsfortschritt,
  Aktionen Start/Pause/Stop/zum Dock (nur wenn vom Gerät unterstützt), Ladezustand der Karte
  (AC-88/89), responsives Grundlayout nach Containerbreite, Größenangaben für das Abschnitts-Raster des
  Dashboards.
- **v0.2 Karte:** Anzeige des von HA erzeugten Kartenbilds (inkl. darin gezeichneter Roboterposition),
  Wechsel der ausgewählten Karte, Anzeige des aktuellen Raums.
  Nachtrag **v0.2.2:** automatischer Zuschnitt des vollständig transparenten Bildrandes und an das
  zugeschnittene Bild angepasstes Seitenverhältnis der Bildfläche (AC-92 bis AC-101).
  Nachtrag **v0.2.3:** Beim Zuschnitt bleiben dünne Ausläufer am Rand des Grundrisses (Zacken, Lidar- oder
  Wandartefakte) unberücksichtigt, damit sie den Ausschnitt nicht unnötig vergrößern (AC-102 bis AC-109).
  Nachtrag **v0.2.4:** Grenzwerte der Ausläufer-Erkennung nach Messung am echten Grundriss angepasst
  (Zackenschwelle 10 %, Kappungsgrenze 20 %; AC-102 bis AC-109).
  Nachtrag **v0.2.5:** Kartenwechsel auch bei `paused` und `returning` gesperrt (AC-29), deaktivierter
  Kartenwähler bei nicht verfügbarem Select (AC-110), Beschreibungstext im Kartenwähler auf den
  ausgelieferten Umfang begrenzt (AC-111).
- **v0.3 Raumreinigung:** Raumliste/Chips neben dem Kartenbild (kein Tippen aufs Bild), Mehrfachauswahl,
  Reihenfolge, Wiederholungen, Start der Roborock-Segmentreinigung. Dazu die **Auftragsanzeige**
  (AC-62 ff.): Plan des laufenden Auftrags in Reihenfolge, Status je Raum (offen, läuft, erledigt),
  nächster Raum, Gesamtfortschritt; geräteübergreifend über einen optionalen Text-Helfer, ohne Helfer
  bzw. bei Fremdstarts abgeleitet aus dem Verlauf von „Aktueller Raum".
  Nachtrag **2026-12-22 (Spike G-1/G-3):** **Standard-Reinigungsmodus** der Karte, den sie vor jedem Start
  einer Raumreinigung am Select „Reinigungsmodus“ setzt, weil das Gerät nach jedem Lauf auf
  `vac_and_mop` zurückspringt (aus v0.4 vorgezogen; AC-112 bis AC-116). Dazu Fehlerfall ungültiger Raum
  (AC-117), Rücklesen des Helfers (AC-118), Dialog nach Stopp „Ganze Reinigung starten“/„Zum Dock“
  (AC-119) und gemerkter Fehlertext nach `error` → `paused` (AC-120). Der Standardmodus liegt in einem
  vom Nutzer angelegten `input_select`-Helfer, ist in der Karte änderbar (AC-121) und gilt auch für die
  Start-Taste aus `docked`/`idle`.
  *(Geändert v0.3.1: „Reihenfolge“, „Plan in Reihenfolge“ und „nächster Raum“ entfallen, siehe unten.)*
- **v0.3.1 Räume ohne Reihenfolge (Patch-Release, Nutzerentscheidung 2026-12-23):** Gerätetests haben
  gezeigt, dass die in der Karte festgelegte Reihenfolge keine Wirkung hat (Abschnitt „v0.3.1 Änderung“).
  Enthalten: Entfernen der Reihenfolge-Bedienung (Positionszahlen an Chips, Liste „Reihenfolge“, Tasten
  nach vorn/nach hinten, Drag & Drop) und aller reihenfolgebezogenen Anzeigen der Auftragsliste
  (Nummern, „Nächster“, „abweichend von der Reihenfolge“); gewählter Chip mit Häkchen statt Zahl; feste,
  neutrale Zeilenreihenfolge der Auftragsliste (Reihenfolge der Raumliste); 60-s-Regel gestrichen, mit
  und ohne Plan (ein Raum gilt als besucht, sobald „Aktueller Raum“ ihn einmal gemeldet hat); Abschluss
  nach `returning` → `docked`, wenn alle Planräume besucht wurden, sonst „Abgebrochen“; ein erneut
  gemeldeter erledigter Planraum wird wieder „läuft“; Rückfall-Hinweis „Auftrag nicht bekannt“. Die
  Aussage „der Roboter hält die Reihenfolge ein“ entfällt aus README, Spec und ADR. Kein Hinweistext zur
  Reihenfolge in der Karte; der Hinweis „Die Reihenfolge der Räume legt die Roborock-App fest“ steht nur
  in README („Bekannte Grenzen“) und Release-Notiz. Dazu Dokumentation (README, Spec, ADR-Nachtrag,
  Gestaltungsvorgabe) und Version 0.3.1. Betroffene AC: AC-36 bis AC-38, AC-65, AC-67 bis AC-78, AC-80,
  AC-84 bis AC-86, AC-124 bis AC-126, AC-128, AC-134 bis AC-141, neu AC-143 und AC-144.
- **v0.3.2 Laufwechsel, Wartezustand, Sortierung, Ergebniszeit (Patch-Release, Nutzerentscheidung
  2026-12-23):** Gerätetest mit dem Referenzgerät (Abschnitt „Änderungen v0.3.2“). Enthalten: Laufwechsel
  (Verwerfen des alten Laufs, startendes Gerät beim Start-Aufruf, sonst beim Laufbeginn); Vorwert-Regel mit
  Frist (Vorwert-Frist 85 s); Wartezustand „Roboter startet …“ (de/en); Sortierung der Auftragsliste nach
  Status (ersetzt die feste Raumlisten-Reihenfolge aus v0.3.1); Rückfall ohne Raumliste, Ende ohne Plan als
  „Lauf beendet“; Ergebnis bleibt bis zum nächsten Laufbeginn, auch nach Neuladen und auf anderen Geräten
  (bei Plan im Helfer); neue Rolle „Letztes Reinigungsende“ (Erkennung über das Gerät, Überschreibung im
  Editor und in YAML, Anzeige des Endzeitpunkts beim Ergebnis); Dokumentation (README „Bekannte Grenzen“,
  Spec, ADR-Nachtrag, Gestaltungsvorgabe) und Version 0.3.2. Betroffene AC: AC-67 bis AC-69, AC-71, AC-74,
  AC-76, AC-77, AC-80, AC-81, AC-85, AC-140, neu AC-145 bis AC-166.
- **v0.3.3 bis v0.4.2:** in den Änderungs-Specs `docs/specs/roborock-card-v0.3.3-entwurf.md`,
  `…-v0.4.0-entwurf.md`, `…-v0.4.1-entwurf.md` und `…-v0.4.2-entwurf.md` (AC-167 bis AC-287); in diese Datei
  noch nicht eingearbeitet.
- **v0.4.3 Reinigungsmodus am Auftrag und letzter Auftrag zuverlässig (Release, Nutzerentscheidungen
  2027-01-02; Abschnitt „Änderungen v0.4.3“):** Teil A: Textzeile „Laufmodus“ im Auftragskopf (Reinigungsmodus,
  Saugstärke, Wisch-Modus, Wisch-Intensität des Laufs, eingefroren beim Laufbeginn, aus den Gerätewerten, auch
  bei Läufen von außen und nach Neuladen), neue Rolle Wisch-Modus, Ausblenden in der Kompaktklasse,
  Schalt-Option `show_job_mode` (fehlt = aus, neue Karten = an). Teil B: Plan gilt bis 600 s nach dem Schreiben,
  Wiederaufnahmefenster 360 s nach `docked` (Zwischenwäsche beendet den Lauf nicht), Zusatztext während der
  Unterbrechung, sofortiges Ende nach Stopp bzw. „Zum Dock“ aus der Karte (lokal), neuer Start während einer
  Unterbrechung, sofortiges Lauf-Ende über den Heimfahrt-Status `returning_home` mit Hinweis zur Nacharbeit und
  stehendem Ergebnis; gleiches Verhalten nach Neuladen und auf anderen Geräten. Dazu Gerätetests G-5 und G-6,
  Dokumentation (README, Spec, ADR 0009 und 0010, Gestaltungsvorgabe) und Version 0.4.3. Betroffene AC: AC-67,
  AC-76, AC-78, AC-142, AC-145, AC-153, AC-155, AC-158, AC-166, AC-177, AC-178, AC-243, AC-269, neu AC-288 bis
  AC-348.
- **Backlog, spätere Version (nicht v0.3.1): Spike „Reihenfolge aus der App lesen und ggf. setzen“.**
  Prüfen, ob `vacuum.send_command` mit `get_clean_sequence` (ohne Parameter) die in der Roborock-App
  gespeicherte Ablauf-Reihenfolge liefert (Antwort im Debug-Log der Integration, Vergleich nach zwei
  verschiedenen App-Reihenfolgen) und ob ein Setzbefehl existiert. Das Ergebnis entscheidet, ob eine
  spätere Version die Reihenfolge wieder anzeigt (nur lesend) oder setzt; bis dahin gilt AC-144.
  Hinweis: `get_clean_sequence` über `vacuum.send_command` ist kein Rückkanal (die Antwort erreicht den
  Aufrufer nicht); für das Lesen ist ein neuer Weg aus der Integration nötig.
- **Backlog, Aufräumarbeit:** wirkungslosen Zeitversatz-Code im RunController entfernen (`skew`, `minAge`,
  `minLiveAge`, `serverNow`, `lastSyncAt`, `gapUntil`, `MAX_SYNC_GAP_SECONDS`, `GAP_GRACE_SECONDS`); braucht
  einen ADR-Nachtrag zu N-4.
- **Issue-Kandidat:** Ohne Plan zeigt eine Meldung „Raum null/unavailable“ alle Zeilen als „erledigt“ (AC-83).
- **v0.4 Reinigungseinstellungen:** Reinigungsmodus, Saugstärke (Optionen aus dem Gerät gelesen),
  Wisch-Modus, Wisch-Intensität; zuerst global, danach je Raum (abhängig von Spike-Gate G-2). Der
  Reinigungsmodus gilt am Gerät nur für einen Lauf; in v0.4 wählt der Nutzer daher den „Modus für den
  nächsten Start“ (vorbelegt mit dem Standardmodus aus v0.3), nicht eine dauerhafte Einstellung.
- **v0.5 Wartung & Komfort:** Verbrauchsmaterial-Restlaufzeiten, Reinigungsstatistik, Dock-Zustände
  (lesend), Dock-Aktionen (Absaugen, Wischpad waschen, Trocknen), Bitte nicht stören (Anzeige und
  Umschalten, soweit als Entität vorhanden).
- **Eigenes Feature nach v0.3 (Idee, noch nicht spezifiziert, Einordnung vor oder nach v0.4/v0.5 offen):
  Anordnung der Karten-Blöcke durch den Nutzer.** Im Bearbeitungsmodus des Dashboards soll der Nutzer die
  Blöcke der Karte (Kartenbild, Status, Steuerung, Räume, Auftrag) selbst in Breite und Höhe arrangieren
  können. Ansätze zur Klärung in `/discover`: (a) Layout-Einstellungen im visuellen Editor (Reihenfolge,
  Sichtbarkeit, Größenanteil je Block, gespeichert in der Konfiguration), (b) direktes Ziehen und Skalieren
  auf der Karte mit Layout-Editor. Offene Fragen: ob und wie HA einer Karte den Bearbeitungsmodus des
  Dashboards mitteilt, Verhalten bei schmalen Breiten (Container-Queries), Mindestgrößen (Touch-Ziele
  ≥ 44 px), Tastaturbedienung und Barrierefreiheit der Anordnung. Vorhanden ist heute `getGridOptions` für
  die Größe der ganzen Karte im Sections-Dashboard.

## **Ausdrücklich nicht enthalten:**

- Kartenbearbeitung (Räume teilen/zusammenlegen, No-Go-Zonen, virtuelle Wände).
- Raumauswahl durch Tippen auf das Kartenbild; Zonenreinigung; Fahren zu einer Position.
- Live-Koordinaten des Roboters über die Positionsabfrage der Integration (Cloud-Diagnoseaufruf).
- Fortschritt in Prozent je Raum (liefert die Integration nicht; keine Schätzung über Flächenanteile).
- Automatisches Anlegen des Text-Helfers durch die Karte (legt der Nutzer einmalig selbst an).
- Dock-Einstellungen (z. B. Absaugintervall, Trocknungsdauer konfigurieren).
- Zeitpläne und Routinen-Buttons der Roborock-App.
- Reinigung über HA-Bereiche (`vacuum.clean_area`), auch wenn das Gerät die Fähigkeit meldet.
- Roboter orten (Locate) und Spot-Reinigung (vom Referenzgerät gemeldet, aber nicht gewünscht; siehe
  Offene Punkte).
- Unterstützung anderer Integrationen als der Core-Roborock-Integration (z. B. Xiaomi Miio, Forks).
- Mehrere Roboter in einer Karteninstanz (je Roboter eine Karte).
- Zum Zuschnitt (v0.2.2): Zoomen, Verschieben oder Drehen des Kartenbilds, manuell einstellbarer
  Ausschnitt oder Konfigurationsoption dafür, Bearbeiten oder Speichern des Bildes.
- Zur Ausläufer-Erkennung (v0.2.3): Konfigurationsoption zum Ein- oder Ausschalten bzw. zum Einstellen der
  Schwellen, manuelles Festlegen ignorierter Bereiche, Erkennen von Roboter- oder Dock-Symbolen im Bild,
  Entfernen von Artefakten im Inneren des Grundrisses, Glätten oder Retuschieren des Bildes.
- Zu v0.3.1: Lesen oder Setzen der App-Reihenfolge (Backlog-Spike, spätere Version); Unterscheidung von
  regulärem Ende und Abbruch über das Reinigungsprotokoll oder den Fortschrittssensor; ein Sonderfall
  „letzter Raum wird bei `returning` erledigt“; neue Bedienelemente oder neues Layout der Karte;
  Änderungen an Stopp-Dialog, Startsperren, Standardmodus, Einstellungsbereich (außer Platzierung,
  AC-128) und Kartenbild; ein neues Helferformat oder eine Migration gespeicherter Helferinhalte; ein
  Hinweistext zur Reihenfolge in der Karte.
- Zu v0.3.2: Jede Reihenfolge-Funktion oder -Aussage (keine Nummern, kein „Nächster“; AC-144 gilt weiter;
  die Sortierung nach Status ist keine Reihenfolge-Aussage); Spike „Reihenfolge aus der App lesen“ (bleibt
  Backlog); Aufräumen oder Umbau der Zeitversatz-Korrektur (Browser-/Serveruhr) im Lauf-Controller;
  Wiedereinführung einer Verweildauer für Raumwechsel (60-s-Regel bleibt gestrichen, die Vorwert-Frist gilt
  ausschließlich für den Vorwert); Auswertung von `complete`/`finish_reason` des Reinigungsprotokolls (keine
  Entität vorhanden); relative Zeitangaben („vor 2 Stunden“), Startzeit oder Dauer des Laufs,
  Reinigungsfläche; Ergebnis eines Laufs ohne Plan nach Neuladen, eigene Speicherung des Ergebnisses (neuer
  Helfer, Browserspeicher); neue interaktive Elemente, neues Layout der Karte; Änderungen an Start,
  Startsperren, Stopp-Dialog, Helferformat, Einstellungsbereich, Kartenbild.
- Zu v0.4.3: Modus oder Einstellungen je Raum; Änderungen am Modus während des Laufs (weder Bedienung noch
  Anzeige von Zwischenständen); Verlauf früherer Läufe oder ihrer Modi; Bedienung über die Laufmodus-Zeile
  (reine Anzeige); Wiederholungen in der Zeile; Setzen des Wisch-Modus durch die Karte; eigene Höhenstufe für die
  Kompaktklasse; Fortschritt in m² oder Prozent; Anzeige je Durchgang bzw. Wiederholung; Ladestand oder Restzeit
  während des Nachladens; Dauer oder Anzahl der Zwischenwäschen im Ergebnis; sichtbares Ergebnis für Läufe ohne
  Plan nach Neuladen; konfigurierbare Liste von Statuswerten für das Lauf-Ende; Änderungen an Steuerleiste,
  Start, Startsperren, Standard-Reinigungsmodus, Einstellungsbereich, Stopp-Dialog, Kartenbild und am Format des
  Auftrags-Helfers (bleibt Format 1). Ausnahmen: neue Rolle Wisch-Modus und Schalter `show_job_mode` im Editor.

## Daten & Schnittstellen

Alle Daten stammen aus dem HA-Zustand; die Karte speichert nichts außerhalb ihrer Konfiguration und der
optionalen, vom Nutzer angelegten Helfer (Text-Helfer für den Auftrag, ab v0.3 `input_select` für den
Standard-Reinigungsmodus).
*(Nachtrag Einstellungsbereich, Inkrement 10c: Einzige Ausnahme ist eine reine Ansichtspräferenz im
Browser, nämlich ob der Bereich „Einstellungen“ auf- oder zugeklappt ist (AC-133). Sie ist kein
fachlicher Zustand, wirkt auf keine Aktion und darf je Gerät abweichen.)*

| Bereich | Quelle (Core-Roborock, Gerät + Dock) | Release |
|---|---|---|
| Steuerung, Zustand | Vacuum-Entität (Zustand, `supported_features`) | v0.1 |
| Status-Text, Akku, Fehler, Fortschritt | Sensoren Status, Akku, Fehler, Reinigungsfortschritt (Akku nicht als Vacuum-Attribut) | v0.1 |
| Kartenbild | Image-Entität(en) je Karte (z. B. „Map 0") | v0.2 |
| Kartenwahl | Select „Ausgewählte Karte" | v0.2 |
| Aktueller Raum | Sensor „Aktueller Raum" | v0.2 |
| Räume (ID, Name) | Aktion `roborock.get_maps` (liefert Antwortdaten `maps: [{flag, name, rooms: {"<id>": "<Name>"}}]`; nur für die ausgewählte Karte aktuell; Räume müssen in der App benannt sein; leerer Kartenname entspricht der Select-Option `Map <flag>`) | v0.3 |
| Raumreinigung | Aktion `vacuum.send_command` mit `app_segment_clean`, `segments` = Segment-IDs der gewählten Räume (Menge, aufsteigend sortiert; die Reihenfolge hat für den Roboter keine Bedeutung), `repeat` = Wiederholungen (nur diese beiden Parameter). Der Roboter reinigt in der in der Roborock-App hinterlegten Reihenfolge und wiederholt je Raum hintereinander. *(Geändert v0.3.1)* | v0.3 |
| Standard-Reinigungsmodus | Optionaler `input_select`-Helfer, vom Nutzer angelegt, im Editor gewählt (ADR 0006, Entscheidung 7B); gesetzt über Select „Reinigungsmodus“ vor jedem Start aus `docked`/`idle` | v0.3 |
| Auftrag (geteilt) | Optionaler Text-Helfer (`input_text`), vom Nutzer angelegt; die Karte schreibt beim Start den Auftrag hinein (Karte, Segment-IDs der gewählten Räume, Wiederholungen, Startzeitpunkt). Format 1 unverändert (`1|<flag>|<epochSek>|<repeat>|<id>,<id>`); ab v0.3.1 schreibt die Karte die IDs aufsteigend sortiert, beim Lesen ist jede Reihenfolge gültig und ohne Bedeutung (AC-143). Bereits gespeicherte Aufträge aus v0.3.0 bleiben gültig, keine neue Formatversion. *(Geändert v0.3.1)* | v0.3 |
| Abgeleiteter Ablauf | Verlauf des Sensors „Aktueller Raum" seit Beginn des Laufs; Sensoren Status, Reinigungsfortschritt. Ab v0.3.1 gilt der Sensor als **Stichprobe** (Takt ca. 34–42 s), nicht als lückenlose Aufzeichnung. | v0.3 |
| Aktueller Raum: Vorwert (neu v0.3.2) | **Vorwert** = Wert des Sensors zum Laufbeginn. Er zählt nicht sofort, sondern erst bei einem Wertwechsel (dann zählt der neue Wert) oder nach Ablauf der **Vorwert-Frist** (dann zählt der Vorwert selbst). Ersetzt die Regel „zuletzt vor dem Laufbeginn gemeldeter Raum gilt als zum Laufbeginn gemeldet“ (AC-69). | v0.3.2 |
| Vorwert-Frist (neu v0.3.2) | Benannte Konstante, **85 s** reine Reinigungszeit ab Laufbeginn (≈ 2 Aktualisierungszyklen des Sensors à ca. 34–42 s, plus Sicherheitsabstand). Laufbeginn = Wechsel der Vacuum-Entität aus `docked`/`idle` nach `cleaning` (AC-142). Nicht die frühere 60-s-Regel. | v0.3.2 |
| Startfrist (neu v0.3.2) | Benannte Konstante, **90 s** ab erfolgreicher Rückkehr des eigenen Start-Aufrufs; bleibt der Laufbeginn so lange aus, kehrt das startende Gerät zur vorherigen Anzeige zurück (AC-166). | v0.3.2 |
| Letztes Reinigungsende (neu v0.3.2) | Sensor des Geräts mit Gerätklasse Zeitstempel (Referenz: `sensor.robert_letztes_reinigungsende`, Gerät „Robert“). Nur gelesen. Erkennung über das Gerät wie die übrigen Rollen; überschreibbar unter der neuen Rolle `last_clean_end` im bestehenden Schlüssel `entities` (YAML) bzw. im Editorfeld „Letztes Reinigungsende“. Wert wird nach Laufende vom Gerät aktualisiert (ca. 15 s nach `returning`). | v0.3.2 |
| Ergebnis nach Neuladen (neu v0.3.2) | Quellen: Auftrags-Helfer (in HA dauerhaft gespeichert, enthält den Startzeitpunkt des Plans) und HA-Verlauf (Vacuum, „Aktueller Raum“, Status, Fehler) ab dem Startzeitpunkt des Plans. Keine feste Zeitgrenze: zurückgeschaut wird so weit, wie der Plan alt ist. Datenmenge begrenzt wie bisher (nur Zustandswechsel, ohne Attribute). Ohne Plan im Helfer keine Rekonstruktion. Die Mechanik legt das ADR fest. Helfer: unverändert (Format 1). | v0.3.2 |
| Laufmodus (neu v0.4.3) | Vier Teilwerte eines Laufs: Select „Reinigungsmodus“, Vacuum-Attribut `fan_speed`, Select „Wisch-Modus“, Select „Wisch-Intensität“. Es gelten die Werte beim Laufbeginn (AC-142); spätere Änderungen wirken nicht. Herkunft (ADR 0009, Option A): Gerätewerte; nach Laufende bzw. Neuladen aus dem HA-Verlauf dieser Entitäten (Saugstärke aus dem Attribut der Vacuum-Entität). Keine eigene Speicherung, Helfer unverändert (Format 1). | v0.4.3 |
| Wisch-Modus (neue Rolle, v0.4.3) | Select des Geräts, nur gelesen. Erkennung über das Gerät (Registry-Schlüssel `mop_mode`, am Referenzgerät bestätigt), überschreibbar unter der Rolle `mop_mode` im Schlüssel `entities` (YAML) bzw. im Editorfeld „Wisch-Modus“ (nur `select`). Bezeichnungen de/en siehe Abschnitt „Änderungen v0.4.3“. | v0.4.3 |
| Option `show_job_mode` (neu v0.4.3) | Wahrheitswert auf oberster Ebene: Laufmodus-Zeile im Auftragskopf anzeigen. Fehlt = aus (bestehende Dashboards unverändert); die Vorschlagskonfiguration neuer Karten enthält `true`. Editor: Schalter „Reinigungsmodus am Auftrag anzeigen“ / „Show cleaning mode on job“ im Aufklapper „Layout“ unter den Bereichs-Schaltern, nur solange der Bereich „Auftrag“ sichtbar ist. Ungültiger Wert: Konfigurationsfehler de/en mit Option, Wert und gültigen Werten. Wirkt nur auf die Anzeige der eigenen Kopie. | v0.4.3 |
| Plan-Höchstalter (geändert v0.4.3) | Benannte Konstante, **600 s** ab Plan-Zeitpunkt (statt 120 s), inklusiv; Toleranz 30 s vor dem Plan-Zeitpunkt unverändert (ADR 0010, AF-3). | v0.4.3 |
| Wiederaufnahmefenster (neu v0.4.3) | Benannte Konstante, **360 s** ab dem Wechsel nach `docked`; `cleaning` innerhalb des Fensters ist eine Fortsetzung, danach ist der Lauf beendet (ADR 0010, AF-2; Größe nach Gerätetest G-6 a beibehalten). | v0.4.3 |
| Heimfahrt-Status (neu v0.4.3) | Sensor „Status“ (Rolle vorhanden) meldet während der Rückfahrt zuletzt `returning_home`: das folgende `docked` beendet den Lauf sofort. Meldungen von Vacuum und Status innerhalb von **1 s** gelten als gleichzeitig (ADR 0010, AF-8). Ohne Sensor oder bei anderen Werten gilt das Fenster. | v0.4.3 |
| Zustände der Auftragsanzeige (neu v0.4.3) | **Unterbrechung** (Lauf läuft weiter, Zusatztext nach Status: „Wäscht Mopp“, „Leert Behälter“, „Lädt“, sonst „An der Station“); **Ergebnis mit Hinweis zur Nacharbeit** (nur nach Heimfahrt-Ende, bei `washing_the_mop`/`emptying_the_bin`); **stehendes Ergebnis** (bleibt bei einem folgenden Lauf ohne Plan sichtbar, AC-344). | v0.4.3 |
| Endzeit (präzisiert v0.4.3) | Beim Ende über den Heimfahrt-Status der Zeitpunkt dieses `docked`; sonst wie bisher der Sensor „Letztes Reinigungsende“ (ADR 0010, AF-2 Punkt 7 und AF-8 Punkt 8). | v0.4.3 |
| Saugstärke | Vacuum-Attribute `fan_speed` (aktuell) und `fan_speed_list` (Optionen); keine eigene Select-Entität | v0.4 |
| Reinigungseinstellungen | Selects Reinigungsmodus (gilt am Gerät nur für einen Lauf), Wisch-Modus, Wisch-Intensität | v0.4 |
| Wartung | Sensoren Verbrauchsmaterial (Restzeiten), Zeiten/Statistik; Dock-Sensoren; Dock-Buttons; DND-Switch | v0.5 |

**Fähigkeiten (Feature-Flags):** Die Karte wertet `supported_features` der Vacuum-Entität gegen die
HA-Vacuum-Feature-Flags aus: PAUSE = 4, STOP = 8, RETURN_HOME = 16, FAN_SPEED = 32, SEND_COMMAND = 256,
LOCATE = 512, CLEAN_SPOT = 1024, MAP = 2048, STATE = 4096, START = 8192, CLEAN_AREA = 16384.
Referenzgerät `vacuum.robert` meldet 30524 = PAUSE, STOP, RETURN_HOME, FAN_SPEED, SEND_COMMAND, LOCATE,
CLEAN_SPOT, STATE, START, CLEAN_AREA (nicht MAP). Davon nutzt die Karte START, PAUSE, STOP, RETURN_HOME
(v0.1), SEND_COMMAND (v0.3) und FAN_SPEED (v0.4). CLEAN_AREA wird bewusst nicht genutzt.

**Referenzdaten `vacuum.robert`:** Zustand `docked`, `fan_speed` = `balanced`, `fan_speed_list` =
`quiet, balanced, turbo, max, max_plus, off, smart_mode, custom`. Sie dienen als Testdaten für das
simulierte HA.

**Entitätserkennung:** Ausgangspunkt ist ein gewähltes Gerät bzw. eine Vacuum-Entität. Zugehörige
Entitäten (auch die des Docks) werden über die Geräte-/Entitätsregistrierung ermittelt. Jede erkannte
Rolle ist im Editor überschreibbar. Geräte ohne bestimmte Entitäten (andere Modelle) erhalten die
betreffenden Bereiche nicht. Der Auftrags-Helfer gehört zu keinem Gerät und wird daher nicht erkannt,
sondern im Editor optional ausgewählt.

**Offline-Verhalten:** Ist die Verbindung zu HA unterbrochen oder sind Entitäten `unavailable`, zeigt
die Karte den letzten bekannten Zustand als nicht verfügbar gekennzeichnet und sperrt Aktionen. Liegt
beim Seitenaufbau oder Wiederverbinden noch gar kein Zustand vor, gilt der Ladezustand (AC-88/89).

## Akzeptanzkriterien

### v0.1 Steuerung & Status

Ladezustand der gesamten Karte: siehe **AC-88** und **AC-89** (hinten angehängt, gehören zu v0.1).

- **AC-1:** Given eine Konfiguration ohne Gerät und ohne Vacuum-Entität, When die Karte geladen wird,
  Then zeigt HA eine verständliche Fehlermeldung, die die fehlende Angabe benennt.
- **AC-2:** Given eine Konfiguration mit einer Entität, die keine Vacuum-Entität ist, When die Karte
  geladen wird, Then erscheint eine Fehlermeldung, die den erwarteten Entitätstyp nennt.
- **AC-3:** Given eine Konfiguration mit unbekannten Optionen oder falschen Werttypen, When die Karte
  geladen wird, Then nennt die Fehlermeldung die betroffene Option. *Annahme:* Rahmenschlüssel von
  Home Assistant (`grid_options`, `layout_options`, `view_layout`, `visibility`) sind immer erlaubt und
  akzeptiert und ignoriert (Home Assistant wertet sie selbst aus); nur eigene unbekannte Optionen (z. B. Tippfehler) werden abgelehnt.
- **AC-4:** Given die Karte wird im Dashboard-Kartenwähler hinzugefügt, When eine Roborock-Vacuum-Entität
  existiert, Then wird eine Startkonfiguration mit dieser Entität vorgeschlagen und die Karte ist ohne
  weitere Eingaben funktionsfähig.
- **AC-5:** Given die Karte ist im Kartenwähler registriert, When der Nutzer den Kartenwähler öffnet,
  Then erscheint die Karte mit Name, Beschreibung und Vorschau. *(Wortlaut der Beschreibung ab v0.2.5:
  AC-111.)*
- **AC-6:** Given ein Roborock-Gerät mit Vacuum-, Sensor-, Select-, Image- und Dock-Entitäten, When nur
  das Gerät bzw. die Vacuum-Entität konfiguriert ist, Then ordnet die Karte Status, Akku, Fehler und
  Fortschritt automatisch den Entitäten dieses Geräts zu.
- **AC-7:** Given eine automatisch erkannte Rolle (z. B. Akku), When der Nutzer im visuellen Editor eine
  andere Entität für diese Rolle wählt, Then verwendet die Karte die gewählte Entität und die
  Überschreibung bleibt in der Konfiguration erhalten.
- **AC-8:** Given der visuelle Editor ist geöffnet, When der Nutzer ein Gerät wählt, Then ist die Auswahl
  auf Roborock-Geräte bzw. Vacuum-Entitäten eingeschränkt und die Vorschau aktualisiert sich sofort.
- **AC-9:** Given der Roboter reinigt, When die Karte angezeigt wird, Then sind Status (lokalisiert),
  Akkustand in Prozent und Reinigungsfortschritt in Prozent sichtbar.
- **AC-10:** Given der Fehlersensor meldet einen Fehler (nicht „kein Fehler"), When die Karte angezeigt
  wird, Then erscheint ein deutlich hervorgehobener Fehlerhinweis mit dem Fehlertext; ohne Fehler ist
  kein Fehlerbereich sichtbar.
- **AC-11:** Given `supported_features` = 30524 (START, PAUSE, STOP, RETURN_HOME gesetzt), When die Karte
  angezeigt wird, Then sind die Aktionen Start, Pause, Stop und Zum Dock vorhanden.
- **AC-12:** Given `supported_features` enthält eines der Flags START, PAUSE, STOP oder RETURN_HOME nicht,
  When die Karte angezeigt wird, Then ist genau die zugehörige Aktion ausgeblendet; die übrigen bleiben.
- **AC-13:** Given `supported_features` enthält Flags, die die Karte nicht kennt, oder fehlt ganz, When die
  Karte angezeigt wird, Then werden unbekannte Flags ignoriert bzw. bei fehlendem Attribut keine
  Steueraktionen angeboten und ein Hinweis angezeigt, ohne Absturz.
- **AC-14:** Given der Roboter ist angedockt, When der Nutzer „Start" auslöst, Then wird die Startaktion
  für die konfigurierte Vacuum-Entität genau einmal aufgerufen.
- **AC-15:** Given der Roboter reinigt, When der Nutzer „Pause", „Stop" oder „Zum Dock" auslöst, Then wird
  die jeweils passende Vacuum-Aktion aufgerufen.
- **AC-16:** Given ein Zustand, in dem eine unterstützte Aktion nicht sinnvoll ist (z. B. Pause bei
  angedocktem Roboter), When die Karte angezeigt wird, Then ist diese Aktion deaktiviert und als solche
  für Screenreader erkennbar.
- **AC-17:** Given die Vacuum-Entität ist `unavailable`, When die Karte angezeigt wird, Then zeigt sie
  einen Nicht-verfügbar-Zustand und alle Steueraktionen sind deaktiviert.
- **AC-18:** Given eine optionale Rolle (z. B. Fortschritt) wurde nicht gefunden, When die Karte
  angezeigt wird, Then fehlt nur dieser Bereich, die übrige Karte funktioniert.
- **AC-19:** Given ein Aktionsaufruf schlägt fehl, When der Nutzer eine Aktion auslöst, Then erhält er
  eine verständliche Rückmeldung und die Karte bleibt bedienbar.
- **AC-20:** Given die Karte steht in einem schmalen Container (Handybreite), When sie gerendert wird,
  Then sind alle Inhalte ohne horizontales Scrollen einspaltig erreichbar; Given ein breiter Container
  (Tablet/Desktop), Then nutzt sie ein mehrspaltiges Layout.
- **AC-21:** Given ein Dashboard mit Abschnitts-Raster, When die Karte platziert wird, Then liefert sie
  sinnvolle Standard- und Mindestgrößen.
- **AC-22:** Given Tastaturbedienung, When der Nutzer mit Tab navigiert, Then sind alle Aktionen
  erreichbar, haben sichtbaren Fokus und zugängliche Namen; Touch-Ziele sind mindestens 44 px groß.
- **AC-23:** Given helles oder dunkles HA-Theme, When die Karte angezeigt wird, Then übernimmt sie die
  Theme-Farben und erreicht ausreichenden Kontrast (WCAG AA) in beiden Modi.

### v0.2 Karte

- **AC-24:** Given eine erkannte Image-Entität für die ausgewählte Karte, When die Karte angezeigt wird,
  Then ist das Kartenbild sichtbar und hat einen beschreibenden Alternativtext.
- **AC-25:** Given das Kartenbild wird von HA aktualisiert (z. B. neue Roboterposition), When sich der
  Zustand der Image-Entität ändert, Then zeigt die Karte das neue Bild ohne Neuladen der Seite.
- **AC-26:** Given das Kartenbild lädt noch, When die Karte angezeigt wird, Then ist ein Ladezustand mit
  reservierter Fläche sichtbar (kein Layoutsprung).
- **AC-27:** Given keine Image-Entität vorhanden oder `unavailable`, When die Karte angezeigt wird, Then
  erscheint ein klarer Leer-/Fehlerzustand statt eines defekten Bildes, und die Steuerung bleibt nutzbar.
- **AC-28:** Given mehrere Karten im Select „Ausgewählte Karte", When der Nutzer eine andere Karte wählt,
  Then wird die Select-Option gesetzt und anschließend das Bild der neuen Karte angezeigt. *(Select
  `unavailable` oder `unknown` ab v0.2.5: AC-110.)*
- **AC-29 (präzisiert in v0.2.5):** Given der Vacuum-Zustand ist `cleaning`, `paused` oder `returning`
  (laufender Reinigungsauftrag), When der Nutzer die Karte wechseln will, Then ist der Wechsel gesperrt
  (Wähler deaktiviert) und ein Hinweis erklärt warum; der Hinweis ist per `aria-describedby` mit dem Wähler
  verknüpft. In allen anderen Zuständen ist der Wechsel nicht durch diese Regel gesperrt. *(Bis v0.2.4 nur
  bei `cleaning`.)*
- **AC-30:** Given der Sensor „Aktueller Raum" hat einen Wert, When die Karte angezeigt wird, Then wird
  der Raumname angezeigt; ist er leer oder unbekannt, wird der Bereich ausgeblendet.
- **AC-31:** Given mehrere Image-Entitäten (je Karte eine), When die ausgewählte Karte wechselt, Then
  zeigt die Karte das Bild, das zur ausgewählten Karte gehört.
- **AC-32:** Given die Karte läuft über längere Zeit, When der Roboter reinigt, Then fragt sie die
  Roboterposition nicht selbst ab; die Position stammt ausschließlich aus dem Kartenbild.
- **Annahmen zu AC-24 bis AC-27 (Review Inkrement 7, ohne Nutzerentscheidung als Arbeitsstand
  übernommen):** Ein Folgebild (neuer Zustand der Image-Entität) ersetzt das angezeigte Bild ohne
  Rückfall auf den Ladezustand. Schlägt das Laden eines Bildes fehl, zeigt die Karte den Fehlerzustand
  statt des zuletzt guten Bildes; ein neuer Zustand der Image-Entität startet einen neuen Versuch. Eine
  Zeitgrenze für das Laden gibt es nicht (kommt weder `load` noch `error`, bleibt der Ladezustand).
- **Annahmen zu AC-28 bis AC-31 (Review Inkrement 8; Sperre und nicht verfügbares Select in v0.2.5 vom
  Nutzer entschieden):**
  Der Kartenwechsel ist in den Vacuum-Zuständen `cleaning`, `paused` und `returning` gesperrt (AC-29, ab
  v0.2.5; bis v0.2.4 nur bei `cleaning`). Die Kartenauswahl erscheint erst ab zwei Optionen des Selects;
  bei einem verfügbaren Select mit weniger als zwei Optionen wird kein Wähler gezeigt. Ist das Select
  vorhanden, aber `unavailable` oder `unknown`, gilt ab v0.2.5 AC-110 (deaktivierter Wähler mit Hinweis,
  außer bei genau einer Option: dann kein Wähler); wurde gar kein
  Select gefunden, wird weiterhin kein Wähler gezeigt. Die Zeile „Aktueller
  Raum“ steht im Status-Kopf und fehlt bei leerem, `unknown`, `unavailable` oder `none` Wert. Das Bild zur
  Karte folgt der ADR-Regel 6 (Namen); bei mehreren Bildern ohne Treffer zeigt die Karte das erste Bild mit
  dem Hinweis „Bild nicht eindeutig“.

### v0.3 Raumreinigung

- **AC-33:** Given ein Roboter mit benannten Räumen auf der ausgewählten Karte, When die Karte angezeigt
  wird, Then erscheint neben/unter dem Kartenbild eine Liste auswählbarer Räume (Chips) mit ihren Namen;
  Tippen auf das Kartenbild wählt keinen Raum.
- **AC-34:** Given die Raumdaten konnten nicht geladen werden oder es gibt keine benannten Räume, When die
  Karte angezeigt wird, Then erscheint ein erklärender Leerzustand (inkl. Hinweis, Räume in der
  Roborock-App zu benennen) und eine Möglichkeit, erneut zu laden.
- **AC-35:** Given `supported_features` enthält SEND_COMMAND nicht, When die Karte angezeigt wird, Then
  ist der Bereich Raumreinigung ausgeblendet.
- **AC-36 (geändert v0.3.1):** Given eine Raumliste, When der Nutzer Räume an- und abwählt, Then ist der
  Auswahlzustand jedes Raums visuell (nicht nur über Farbe; ein gewählter Chip zeigt ein Häkchen an
  Stelle der früheren Positionszahl) und für Screenreader erkennbar (Chip mit `aria-pressed`), es wird
  **keine** Position, Nummer oder Reihenfolge der Auswahl angezeigt oder angesagt, und der zugängliche
  Name eines gewählten Chips ist der Raumname (ohne „Position n“). Die Raum-Chips behalten ihre
  Reihenfolge aus der Raumliste, unabhängig von der Reihenfolge des Antippens.
- **AC-37:** entfallen (v0.3.1). Grund: Die Reihenfolge der Segmente hat keine Wirkung, der Roboter
  reinigt in der Reihenfolge der Roborock-App (Abschnitt „v0.3.1 Änderung“). Der Nachtrag Inkrement 10d
  (Drag & Drop, AC-134 bis AC-139) entfällt mit.
- **AC-38 (geändert v0.3.1):** Given ausgewählte Räume und Wiederholungen = n (1 bis 3), When der Nutzer
  „Räume reinigen“ auslöst, Then wird genau einmal `app_segment_clean` an die Vacuum-Entität gesendet,
  mit den Segment-IDs genau der ausgewählten Räume, jede ID genau einmal, aufsteigend sortiert, und n
  Wiederholungen. Given dieselben Räume wurden in unterschiedlicher Reihenfolge angetippt, Then ist der
  gesendete Aufruf identisch.
  *(Nachtrag Review Inkrement 10: gilt nur, wenn der Roboter in `docked` oder `idle` ist; sonst AC-124.
  Während der Aufruf läuft, gilt AC-125.)*
  *(Nachtrag Einstellungsbereich, Inkrement 10c: inhaltlich unverändert gültig; der Wiederholungsregler
  liegt ab 10c im zusammenklappbaren Bereich „Einstellungen“, AC-128 bis AC-133.)*
- **AC-39:** Given kein Raum ist ausgewählt, When die Karte angezeigt wird, Then ist „Räume reinigen"
  deaktiviert.
  *(Nachtrag Review Inkrement 10: weitere Sperrgründe bei vorhandener Auswahl siehe AC-124.)*
- **AC-40:** Given der Nutzer wechselt die ausgewählte Karte, When die neue Karte aktiv ist, Then wird die
  Raumliste neu geladen und eine bestehende Auswahl verworfen.
  *(Präzisiert nach dem Review von Inkrement 9: Ein Wechsel des Karten-Selects nach `unavailable` oder
  `unknown` zählt nicht als Kartenwechsel und löst kein erneutes `get_maps` aus; Raumliste und Auswahl
  bleiben unverändert. Erst ein neuer gültiger Kartenwert, der vom zuletzt geladenen abweicht, gilt als
  Wechsel.)*
- **AC-41:** Given eine Raumreinigung wurde gestartet, When der Start erfolgreich war, Then wird die
  Auswahl zurückgesetzt und der Status zeigt die laufende Reinigung; bei Fehler bleibt die Auswahl
  erhalten und eine Fehlermeldung erscheint.
  *(Präzisiert nach G-1d: „Erfolgreich“ heißt, der Aufruf `app_segment_clean` kehrt ohne Fehler zurück;
  „Fehler“ heißt, der Aufruf wirft (z. B. ungültige Segment-ID, AC-117) oder ein vorgelagerter Schritt
  scheitert (Moduswechsel, AC-114). Nach erfolgreichem Aufruf gilt für das Ausbleiben von `cleaning` die
  Zeitgrenze von AC-90; die Auswahl ist dann bereits zurückgesetzt.)*

*Nachtrag aus dem Review von Inkrement 9: Zeitgrenze und Barrierefreiheit beim Laden der Räume*

- **AC-122:** Given die Karte hat `roborock.get_maps` aufgerufen (erstes Laden, Neu laden oder
  Kartenwechsel) und die Antwort bleibt 20 Sekunden lang aus (analog AC-90), When die Zeitgrenze abläuft,
  Then endet der Ladezustand, der Raumbereich zeigt den Fehlerzustand von AC-34 mit „Neu laden“, und eine
  danach eintreffende Antwort oder ein danach eintreffender Fehler dieses Aufrufs wird verworfen (ändert
  weder Raumliste noch Zustand). Trifft die Antwort vor Ablauf ein, erscheint kein Fehler. Ebenso wird die
  Antwort eines älteren Aufrufs verworfen, sobald ein neuerer Aufruf gestartet wurde.
- **AC-123:** Given der Raumbereich zeigt den Fehler- oder Leerzustand von AC-34, When der Nutzer „Neu
  laden“ auslöst und das Laden endet (erfolgreich, mit Fehler oder nach AC-122), Then liegt der Fokus auf
  der Überschrift des Raumbereichs (programmatisch fokussierbar, `tabindex="-1"`), und ein erneuter Fehler
  wird über einen `aria-live="polite"`-Bereich angesagt. Beim ersten Laden ohne Nutzeraktion wird der
  Fokus nicht verschoben.

*Nachtrag aus dem Review von Inkrement 10: Startsperre nach Roboterzustand, Sperre während des Starts,
Auswahl bei gescheitertem Neu laden (Nutzerentscheidung 2026-12-22)*

- **AC-124 (Wortlaut geändert v0.3.1):** Given mindestens ein Raum ist ausgewählt, When der Zustand der Vacuum-Entität `cleaning`,
  `paused`, `returning`, `error`, `unavailable` oder `unknown` ist, Then ist „Räume reinigen“ gesperrt
  (`aria-disabled="true"`, bleibt per Tastatur fokussierbar, Auslösen sendet keinen Aufruf), ein kurzer
  Hinweis nennt den Grund (z. B. „Läuft bereits“ bei `cleaning`/`paused`/`returning`, „Roboter meldet einen Fehler“
  bei `error`, „Roboter nicht erreichbar“ bei `unavailable`/`unknown`) und ist der Taste per
  `aria-describedby` zugeordnet, und die Auswahl und Wiederholungen bleiben unverändert.
  Wechselt der Zustand nach `docked` oder `idle`, ist die Taste ohne weitere Nutzeraktion bedienbar und
  der Hinweis verschwindet.
- **AC-125 (Wortlaut geändert v0.3.1):** Given der Nutzer hat „Räume reinigen“ ausgelöst, When der
  Start-Aufruf (einschließlich vorgelagerter Schritte) noch nicht zurückgekehrt ist, Then sind die
  Raum-Chips, der Wiederholungsregler und „Räume reinigen“ gesperrt (`aria-disabled="true"`, Änderungsversuche ändern den
  Zustand nicht, ein zweites Auslösen sendet keinen weiteren Aufruf), und die Taste zeigt einen
  Wartezustand; nach Rückkehr gilt AC-41 für genau die beim Auslösen bestehende Auswahl.
  *(Begründung: Sperren statt „Erfolg löscht nur unveränderte Auswahl“, weil der Nutzer sonst eine
  Auswahl ändern könnte, die gar nicht mehr gestartet wird, und weil die Sperre ohne Vergleichslogik
  auskommt; die Wartezeit ist kurz und durch AC-90 begrenzt.)*
- **AC-126 (Wortlaut geändert v0.3.1):** Given ein Start ist gescheitert (AC-41, AC-117) und die Auswahl
  ist erhalten, When der Nutzer die Räume neu lädt, Then gilt: Endet das Laden erfolgreich, werden nur
  ausgewählte Segment-IDs, die in der neuen Raumliste fehlen, aus der Auswahl entfernt; endet es mit
  Fehler oder nach der Zeitgrenze (AC-122), bleiben Auswahl und Wiederholungen unverändert.

### v0.4 Reinigungseinstellungen

- **AC-42:** Given Selects für Reinigungsmodus, Wisch-Modus und Wisch-Intensität existieren, When der
  Nutzer den Einstellungsbereich öffnet, Then werden die aktuellen Werte und alle verfügbaren Optionen
  lokalisiert angezeigt.
- **AC-43:** Given der Nutzer wählt eine andere Option, When die Auswahl bestätigt ist, Then wird genau
  diese Option an der zugehörigen Entität gesetzt und die Anzeige folgt dem neuen Zustand.
  *(Hinweis nach G-2 Teil, 2026-12-22: Für den Reinigungsmodus gilt AC-43 nur bis zum nächsten Start, weil
  die Karte vor jedem Start den Standardmodus setzt (AC-113) und das Gerät nach dem Lauf zurückspringt.
  AC-42/43 werden für den Reinigungsmodus vor Inkrement 15 als „Modus für den nächsten Start“
  umformuliert; ob Wisch-Modus und Wisch-Intensität ebenfalls zurückspringen, klärt der Rest von G-2.)*
- **AC-44:** Given `fan_speed_list` = `quiet, balanced, turbo, max, max_plus, off, smart_mode, custom` und
  `fan_speed` = `balanced`, When der Einstellungsbereich angezeigt wird, Then werden genau diese acht
  Optionen in dieser Reihenfolge mit lesbaren Bezeichnungen angeboten und `balanced` ist als aktuell
  markiert.
- **AC-45:** Given `fan_speed_list` enthält einen Wert, für den die Karte keine Bezeichnung kennt, When der
  Einstellungsbereich angezeigt wird, Then erscheint der Wert lesbar aufbereitet (Rohwert) und ist
  wählbar; die Optionen sind nie fest verdrahtet.
- **AC-46:** Given `fan_speed` hat einen Wert, der nicht in `fan_speed_list` steht, oder ist leer, When der
  Einstellungsbereich angezeigt wird, Then wird der aktuelle Wert dennoch lesbar bzw. als „–" angezeigt,
  ohne Fehler.
- **AC-47:** Given der Nutzer wählt eine Saugstärke, When die Auswahl bestätigt ist, Then wird die
  Saugstärke der Vacuum-Entität auf genau diesen Wert gesetzt.
- **AC-48:** Given `supported_features` enthält FAN_SPEED nicht oder `fan_speed_list` fehlt bzw. ist leer,
  When der Einstellungsbereich angezeigt wird, Then ist die Saugstärke ausgeblendet.
- **AC-49:** Given eine Einstellung ist für den aktuellen Reinigungsmodus irrelevant (z. B.
  Wisch-Intensität bei „nur Saugen"), When der Einstellungsbereich angezeigt wird, Then ist sie
  deaktiviert oder ausgeblendet. *(Annahme, siehe Offene Punkte)*
- **AC-50:** Given eine Einstellungsentität fehlt oder ist `unavailable`, When der Bereich angezeigt wird,
  Then fehlt bzw. sperrt nur dieses Bedienelement.
- **AC-51:** Given Spike-Gate G-2 hat ergeben, dass Einstellungen je Raum in einem Lauf möglich sind, When
  der Nutzer für ausgewählte Räume unterschiedliche Einstellungen festlegt und startet, Then wird jeder
  Raum mit seinen Einstellungen gereinigt.
- **AC-52:** Given Spike-Gate G-2 hat ergeben, dass dies nicht in einem Lauf möglich ist, When der Nutzer
  Räume mit unterschiedlichen Einstellungen startet, Then führt die Karte nacheinander Einzelläufe aus
  (Einstellungen setzen, Raum reinigen, auf Abschluss warten, nächster Raum) und zeigt an, welcher Raum
  gerade an der Reihe ist.
- **AC-53:** Given eine Folge von Einzelläufen (AC-52) läuft, When der Nutzer Stop auslöst oder ein Fehler
  auftritt, Then werden keine weiteren Einzelläufe gestartet und der Nutzer sieht, welche Räume
  ausgelassen wurden.

### v0.5 Wartung & Komfort

- **AC-54:** Given Verbrauchsmaterial-Sensoren (z. B. Hauptbürste, Seitenbürste, Filter, Sensoren), When
  der Wartungsbereich angezeigt wird, Then erscheint je Material die Restlaufzeit in verständlicher
  Einheit.
- **AC-55:** Given ein Verbrauchsmaterial hat keine Restlaufzeit mehr (≤ 0), When der Wartungsbereich
  angezeigt wird, Then ist es als fällig hervorgehoben und die Hauptansicht zeigt einen Wartungshinweis.
- **AC-56:** Given Statistik-Sensoren (z. B. letzte/gesamte Reinigungsdauer, Fläche, Anzahl), When der
  Wartungsbereich angezeigt wird, Then werden die vorhandenen Werte mit Einheit angezeigt.
- **AC-57:** Given Dock-Sensoren (z. B. Dock-Status, Wassertanks, Staubbeutel, Dock-Fehler), When der
  Dock-Bereich angezeigt wird, Then werden die Zustände lesend angezeigt; ein Dock-Fehler ist
  hervorgehoben.
- **AC-58:** Given Dock-Buttons (Absaugen, Wischpad waschen, Trocknen) existieren und der Roboter ist
  angedockt, When der Nutzer eine Dock-Aktion auslöst, Then wird genau der zugehörige Button gedrückt
  und eine Bestätigung angezeigt.
- **AC-59:** Given der Roboter ist nicht angedockt, When der Dock-Bereich angezeigt wird, Then sind
  Dock-Aktionen deaktiviert mit Hinweis.
- **AC-60:** Given eine „Bitte nicht stören"-Entität existiert, When der Nutzer sie umschaltet, Then wird
  ihr Zustand geändert und der neue Zustand angezeigt; fehlt sie, ist der Bereich ausgeblendet.
- **AC-61:** Given der Wartungsbereich ist eingeklappt bzw. in einer Nebenansicht, When die Karte
  angezeigt wird, Then bleibt die Hauptansicht kompakt; der Bereich ist mit höchstens einer Interaktion
  erreichbar.

### v0.3 Ergänzung: Auftragsanzeige (Status je Raum; ab v0.3.1 ohne Reihenfolge)

Begriffe (Plan, Besucht und Anzeigereihenfolge geändert bzw. neu in v0.3.1): **Plan** = die Menge der beim
Start gewählten Räume samt Wiederholungen, ohne Reihenfolge. **Besucht** = ein Planraum wurde seit
Laufbeginn (einschließlich der Regel von AC-69) mindestens einmal von „Aktueller Raum“ gemeldet.
**Anzeigereihenfolge** = Reihenfolge der Räume in der Raumliste der ausgewählten Karte (dieselbe wie bei
den Raum-Chips). *(Geändert v0.3.2: Diese Reihenfolge heißt jetzt **Raumlisten-Reihenfolge**;
**Anzeigereihenfolge** = Reihenfolge der Zeilen nach AC-150. Weitere Begriffe v0.3.2: Vorwert,
Vorwert-Frist, echte Raummeldung, Wartezustand, Ergebnis, Endzeit; siehe Abschnitt „Änderungen v0.3.2“.)*
**Lauf** = der
Zeitraum vom Wechsel in einen reinigenden Zustand bis zur Rückkehr ins Dock bzw. zum Ende. **Status je
Raum** = offen, läuft oder erledigt. **Rückfall** = Anzeige ohne Plan, abgeleitet aus dem Verlauf von
„Aktueller Raum" seit Beginn des Laufs.

*Konfiguration und Editor*

- **AC-62:** Given der visuelle Editor ist geöffnet, When der Nutzer den Abschnitt Raumreinigung ansieht,
  Then gibt es ein optionales Feld „Auftrags-Helfer", dessen Auswahl auf Text-Helfer beschränkt ist, mit
  einem kurzen Hinweis, wozu er dient und dass er einmalig in HA angelegt werden muss.
- **AC-63:** Given eine Konfiguration, deren Auftrags-Helfer keine Text-Helfer-Entität ist, When die Karte
  geladen wird, Then nennt eine verständliche Fehlermeldung die Option und den erwarteten Entitätstyp.
- **AC-64:** Given ein Auftrags-Helfer, dessen maximale Länge für den zu startenden Auftrag nicht
  ausreicht, When der Nutzer die Räume auswählt bzw. startet, Then startet die Reinigung trotzdem, die
  Karte zeigt einen Hinweis „Auftrag kann nicht geteilt werden (Helfer zu kurz)" und nutzt den Rückfall.

*Start und Teilen*

- **AC-65 (geändert v0.3.1):** Given ein Auftrags-Helfer ist konfiguriert, When der Nutzer eine
  Raumreinigung über die Karte startet, Then schreibt die Karte den Auftrag (Karte, Segment-IDs der
  gewählten Räume aufsteigend sortiert, Wiederholungen, Startzeitpunkt) im bisherigen Format in den
  Helfer, bevor bzw. während der Start gesendet wird.
- **AC-66:** Given das Schreiben in den Helfer schlägt fehl, When der Nutzer startet, Then wird die
  Reinigung trotzdem gestartet, ein Hinweis nennt den Grund und die Anzeige nutzt den Rückfall.
- **AC-67 (geändert v0.3.2):** Given ein Lauf wurde auf Gerät A mit Helfer gestartet, When die Karte auf
  Gerät B geöffnet oder auf Gerät A neu geladen wird, während der Lauf aktiv ist **oder nachdem er beendet
  wurde und noch kein neuer Lauf begann**, Then zeigen beide dieselben Räume in derselben Zeilenreihenfolge
  (AC-150) mit denselben Status je Raum und, nach Laufende, dasselbe Ergebnis (Bedingungen nach Laufende:
  AC-155). *(Zuvor geändert v0.3.1)*

*Anzeige während des Laufs*

- **AC-68 (geändert v0.3.2):** Given ein Lauf mit Plan, When die Karte angezeigt wird, Then erscheinen alle
  Planräume ohne Positionsnummer in Anzeigereihenfolge (AC-150), je mit Status (offen, läuft, erledigt),
  dazu „x von n erledigt“, der Fortschrittsbalken und der Gesamtfortschritt aus dem Fortschrittssensor.
  Ändert sich ein Status, nimmt die Zeile die Position nach AC-150 ein. *(Zuvor geändert v0.3.1: ohne
  Nummern; „Zeilen wechseln bei Statusänderungen nicht ihre Position“ entfällt in v0.3.2.)*
- **AC-69 (geändert v0.3.2):** Given eine echte Raummeldung (AC-146) nennt einen offenen Planraum, When die
  Karte angezeigt wird, Then hat genau dieser Raum sofort „läuft“ und gilt als besucht; ein zuvor laufender
  Planraum erhält „erledigt“ (AC-70). Vor Ablauf der Vorwert-Frist macht der Vorwert keinen Raum „läuft“,
  „besucht“ oder „unterwegs“. Höchstens ein Raum hat „läuft“.
- **AC-70:** Given ein geplanter Raum hatte den Status „läuft", When „Aktueller Raum" zu einem anderen
  geplanten Raum wechselt, Then erhält der verlassene Raum den Status „erledigt".
- **AC-71 (geändert v0.3.2):** Given ein Lauf mit Plan endet über `returning` → `docked` und jeder
  Planraum ist besucht, When die Karte angezeigt wird, Then sind alle Planräume „erledigt“ und das Ergebnis
  lautet „Abgeschlossen“; es bleibt nach AC-154 sichtbar, bis ein neuer Lauf beginnt, und wird nach
  Neuladen bzw. auf einem anderen Gerät nach AC-155 gleich angezeigt.
- **AC-72:** entfallen (v0.3.1). Grund: Ohne bekannte Reihenfolge gibt es keinen „Nächsten“.
- **AC-73 (geändert v0.3.1):** Given „Aktueller Raum“ nennt einen offenen Planraum, When die Meldung
  eintrifft, Then gilt der Raum ohne Mindestdauer als besucht und erhält „läuft“ (AC-69); es gibt keine
  Durchfahrts-Wartezeit für Planräume und keinen Hinweis „abweichend von der Reihenfolge“. Given eine
  Meldung dauerte nur einen Abruftakt (z. B. 35 s), When der Lauf weitergeht, Then bleibt der Raum
  besucht.
  *(Begründung: „Aktueller Raum“ ist eine Stichprobe im Takt von ca. 34–42 s; eine 60-s-Schwelle hält
  tatsächlich gereinigte Räume fälschlich offen (Gerätetest 1). In Kauf genommen: Eine erfasste
  Durchfahrt durch einen offenen Planraum macht ihn vorzeitig „läuft“ bzw. „erledigt“; AC-75 korrigiert
  das, sobald der Raum erneut gemeldet wird.)*
- **AC-74 (geändert v0.3.2):** Given eine echte Raummeldung nennt einen Raum, der nicht im Plan ist, When
  die Karte angezeigt wird, Then ändern sich die Status der Planräume nicht, der laufende Raum bleibt
  „läuft“, und der gemeldete Raum erscheint als „unterwegs: <Raum>“. Vor Ablauf der Vorwert-Frist erscheint
  der Vorwert nie als „unterwegs“. Für erneut gemeldete „erledigte“ Planräume gilt AC-75. Raumnamen aus
  Sensor und `get_maps` stimmen exakt überein (G-3d).
- **AC-75 (geändert v0.3.1):** Given ein Plan mit Wiederholungen n > 1, When der Roboter einen Raum n-mal
  hintereinander reinigt, Then behält der Raum „läuft“ über alle Durchgänge und wird erst „erledigt“,
  wenn ein anderer Planraum „läuft“ bzw. der Lauf nach AC-76 abgeschlossen wird (G-3c: `repeat: 2` bei
  zwei Räumen ergibt je Raum zwei Durchgänge hintereinander). Given ein bereits „erledigter“ Planraum wird
  erneut gemeldet, When die Meldung eintrifft, Then erhält er wieder „läuft“, der bisher laufende Raum
  wird „erledigt“, und „x von n erledigt“ folgt dem (kann dabei um eins zurückgehen); der Raum bleibt
  besucht.
- **AC-76 (geändert v0.3.2):** wie bisher (v0.3.1, unten) für Läufe **mit** Plan (Abgeschlossen nach AC-71;
  „Abgebrochen“ bei nie besuchtem Planraum oder jedem anderen Ende; `error` allein beendet nicht; bekannte
  Grenzen unverändert). „Besucht“ schließt einen nach Fristablauf gewerteten Vorwert ein (AC-164); ein
  Vorwert, dessen Frist bis zum Laufende nicht abgelaufen ist, gilt nicht als besucht. Für Läufe **ohne**
  Plan gilt AC-153. Wortlaut v0.3.1: Given ein Lauf endet, When die Karte angezeigt wird, Then gilt:
  - Ende über `returning` → `docked` und jeder Planraum besucht: „Abgeschlossen“ (AC-71).
  - Ende über `returning` → `docked` mit mindestens einem nie besuchten Planraum: „Abgebrochen“; die nie
    besuchten Räume bleiben „offen“, und auch der zuletzt laufende Raum bleibt „offen“.
  - Jedes andere Ende (Stopp mit `idle`, `paused` → `docked`, `paused` → `idle`, `docked` ohne
    vorheriges `returning`): „Abgebrochen“, der zuletzt laufende Raum bleibt „offen“.
  - Es wird nie ein „Nächster“ genannt. `error` allein beendet den Lauf nicht (AC-120); ein `error`, nach
    dem der Lauf fortgesetzt wird und regulär endet, verhindert „Abgeschlossen“ nicht.
  - Bekannte Grenzen (siehe Offene Punkte): „Zum Dock“, nachdem alle Planräume besucht wurden, erscheint
    als „Abgeschlossen“; ein Planraum, der kürzer als ein Abruftakt gereinigt und daher nie gemeldet
    wurde, führt zu „Abgebrochen“.
  *(Gegenüber v0.3.0 ist die Grundform unverändert: Abschluss nur über `returning` → `docked` ohne offene
  Räume, kein Sonderfall „letzter Raum wird bei `returning` erledigt“, keine Heuristik über den
  Fortschrittswert. Neu ist nur, dass „offen“ nicht mehr an der 60-s-Regel und der Planreihenfolge
  hängt.)*

*Rückfall und Fremdstarts*

- **AC-77 (geändert v0.3.2):** Given der Roboter reinigt und kein Plan ist dem Lauf zugeordnet (kein
  Helfer, Fremdstart, Helfer passt nicht), When die Karte angezeigt wird, Then zeigt sie den zuletzt echt
  gemeldeten Raum als aktiven Raum, den Hinweis „Auftrag nicht bekannt“ und **keine** Raumliste; kein Raum
  erscheint als „erledigt“, es gibt kein „x von n“ und keinen Fortschrittsbalken der Räume (der
  Gesamtfortschritt aus dem Fortschrittssensor bleibt, sofern er angezeigt wird). Vor der ersten echten
  Raummeldung gilt AC-147. *(Zuvor v0.3.1: Rückfall mit gemeldeten Räumen als Zeilen; Hinweis „Auftrag
  nicht bekannt“, en: „Job not known“, Feinschliff des Wortlauts durch den ui-designer.)*
- **AC-78 (Verweis geändert v0.3.1):** Given ein Helfer ist konfiguriert, aber sein Inhalt gehört nicht zum aktuellen Lauf (leer,
  Startzeitpunkt vor einem früheren Lauf, anderer Karte zugeordnet, oder der Lauf wurde über die
  Roborock-App bzw. eine Automation gestartet), When die Karte angezeigt wird, Then nutzt sie den
  Rückfall nach AC-77 (Hinweis „Auftrag nicht bekannt“) und zeigt keinen veralteten Plan.
  *(Präzisiert nach Review Inkrement 12: Der Startzeitpunkt im Helfer stammt von der Uhr des startenden
  Browsers, der Laufbeginn (erster Wechsel aus `docked`/`idle` nach `cleaning`, AC-142) vom HA-Server. Der
  Plan gehört zum Lauf, wenn `−30 s ≤ Laufbeginn − Startzeitpunkt ≤ 120 s` gilt (bis 120 s Verzögerung des
  Starts, bis 30 s vorgehende Browseruhr), die Karte im Helfer der ausgewählten Karte entspricht und kein
  anderer Laufbeginn im Bereich `[Startzeitpunkt − 30 s, Laufbeginn)` liegt, mit derselben Toleranz von
  30 s. Ein Plan wird also höchstens dem ersten passenden Laufbeginn zugeordnet.)*
- **AC-79:** Given der Helfer enthält ungültige oder fremde Daten, When die Karte angezeigt wird, Then
  stürzt sie nicht ab, nutzt den Rückfall und überschreibt den Helfer erst beim nächsten eigenen Start.
- **AC-80 (geändert v0.3.2):** Given der Verlauf von „Aktueller Raum“ ist nicht abrufbar, When ein aktiver
  Lauf angezeigt wird, Then gilt AC-77 mit dem Hinweis „Auftrag nicht bekannt“; ein Plan wird nicht
  zugeordnet; der Hinweis „Erledigte Räume: nicht ermittelt“ entfällt (ohne Raumliste gegenstandslos). Für
  den Vorwert gilt AC-149; nach Laufende gilt AC-155.

*Leer-, Lade- und Nichtverfügbar-Zustände*

- **AC-81 (geändert v0.3.2):** Given kein Lauf ist aktiv und kein Ergebnis eines letzten Laufs ist bekannt
  (weder live verfolgt noch nach AC-155 rekonstruierbar), When die Karte angezeigt wird, Then ist die
  Auftragsanzeige ausgeblendet, ohne Fehlermeldung.
- **AC-82:** Given Plan oder Verlauf werden noch geladen, When die Karte angezeigt wird, Then ist ein
  Ladezustand mit reservierter Fläche sichtbar.
- **AC-83:** Given der Sensor „Aktueller Raum" oder der Helfer ist `unavailable`, When ein Lauf aktiv ist,
  Then zeigt die Karte den letzten bekannten Stand als nicht aktuell gekennzeichnet bzw. nutzt den
  Rückfall; die Steuerung bleibt nutzbar.

*Größenklassen und Barrierefreiheit*

- **AC-84 (geändert v0.3.1):** Given ein schmaler Container, When ein Lauf mit Plan angezeigt wird, Then
  erscheint der Plan als senkrechte Liste **ohne Nummern** ohne horizontales Scrollen; Given ein breiter
  Container, Then steht der Plan neben dem Kartenbild.
- **AC-85 (geändert v0.3.2):** Given eine sehr kleine Kartengröße im Abschnitts-Raster, When ein Lauf aktiv
  ist, Then zeigt die Karte mindestens den aktiven Raum und, mit Plan, „x von n erledigt“; im Wartezustand
  statt des aktiven Raums „Roboter startet …“ (kein „Nächster“).
- **AC-86 (geändert v0.3.1):** Given ein beliebiger Status je Raum, When er angezeigt wird, Then ist er
  zusätzlich zur Farbe durch Text bzw. Symbol unterscheidbar und für Screenreader als „<Raum>, <Status>“
  lesbar (ohne „<Position> von <n>“, mit und ohne Plan gleich); Kontrast erfüllt WCAG AA in Hell und
  Dunkel.
- **AC-87:** Given ein Raum wechselt seinen Status, When ein Screenreader aktiv ist, Then wird der Wechsel
  des aktiven Raums höflich angesagt, ohne bei jeder Fortschrittsänderung erneut anzusagen; Animationen
  entfallen bei reduzierter Bewegung.

### v0.1 Ergänzung: Ladezustand der Karte

Abgrenzung: AC-88/89 betreffen die gesamte Karte, solange noch **kein** Zustand vorliegt. AC-17 gilt,
sobald ein Zustand vorliegt und `unavailable` lautet (dann sofort, ohne Wartezeit). AC-26 und AC-82
betreffen nur Teilbereiche (Kartenbild bzw. Auftragsanzeige), während die übrige Karte bereits Daten hat.

- **AC-88:** Given die HA-Verbindungsdaten oder der Zustand der Vacuum-Entität liegen noch nicht vor
  (Seitenaufbau, Wiederverbinden), When die Karte angezeigt wird, Then erscheint ein Platzhalter mit
  reservierter Fläche (kein Layoutsprung beim Wechsel zum Inhalt), der für Hilfstechnologien als
  „wird geladen" gekennzeichnet ist (`aria-busy`), ohne Fehlermeldung und ohne Steueraktionen; bei
  `prefers-reduced-motion` ist der Platzhalter unbewegt.
- **AC-89:** Given der Platzhalter aus AC-88 wird seit mehr als 10 Sekunden angezeigt, When weiterhin kein
  Zustand der Vacuum-Entität vorliegt, Then wechselt die Karte in den Nicht-verfügbar-Zustand nach AC-17
  (Steueraktionen deaktiviert, Lade-Kennzeichnung entfernt); trifft der Zustand später ein, zeigt die
  Karte ohne Neuladen den regulären Inhalt.

### v0.1 Ergänzung: Zeitgrenze einer Steueraktion

- **AC-90:** Given der Nutzer löst eine Steueraktion aus (Start/Fortsetzen, Pause, Stop, Zum Dock) und der
  Zustand der Vacuum-Entität ändert sich 20 Sekunden lang nicht, When die Zeitgrenze abläuft, Then endet
  der Wartezustand, die Karte zeigt dieselbe Fehlerrückmeldung wie bei AC-19 mit dem Hinweis „keine
  Rückmeldung vom Gerät“ (de/en) und die Steuertasten sind wieder bedienbar. Trifft der Zustandswechsel
  vor Ablauf ein, erscheint kein Hinweis. (Nachtrag aus dem Review von Inkrement 4, bestätigt durch den
  Nutzer.)

### v0.1 Ergänzung: Aktivierung der Steuertasten

- **AC-91:** Given die Vacuum-Entität unterstützt eine Aktion (Feature-Bits), When die Karte den Zustand
  der Entität auswertet, Then ist die Taste genau in den folgenden Zuständen bedienbar, sonst deaktiviert
  (nicht unterstützte Aktionen werden gar nicht angezeigt). Ohne Zustand (`unknown`, `unavailable`,
  nicht vorhanden) sind alle Tasten deaktiviert.

  | Taste | Bedienbar bei Zustand |
  |---|---|
  | Start / Fortsetzen | `docked`, `idle`, `paused`, `error`, `returning` |
  | Pause | `cleaning`, `returning` |
  | Stop | `cleaning`, `paused`, `returning` |
  | Zum Dock | `cleaning`, `paused`, `idle`, `error` |

  Das Label der Starttaste lautet im Zustand `paused` „Fortsetzen“, sonst „Start“. Hervorgehoben wird
  „Pause“, wenn sie bedienbar ist, sonst „Start“, sonst keine Taste. (Nachtrag: bisher als Annahme im Code
  umgesetzt, vom Nutzer als Spezifikation bestätigt; am echten Gerät in der Abnahme zu prüfen.)

### v0.2.2 Ergänzung: Zuschnitt des Kartenbilds

Anlass: Echtbetrieb v0.2.0 (Nutzer-Screenshot). Das Kartenbild der Integration hat einen vollständig
transparenten Rand; der hochformatige Grundriss füllt die Bildfläche mit festem Seitenverhältnis
(4/3, 3/2, 2/1 je Größenklasse) nur zu etwa 63 % der Höhe. Entscheidung des Nutzers: automatischer
Zuschnitt in v0.2.2.

Begriffe: **Inhaltsbereich** = kleinstes achsenparalleles Rechteck, das alle nicht vollständig
transparenten Bildpunkte (Deckkraft > 0) des Bildes enthält. **Ausschnitt** = Inhaltsbereich zuzüglich
Sicherheitsrand, auf die Bildgrenzen begrenzt. **Bildfläche** = die Fläche des Kartenbilds in der Karte
(bisher mit festem Seitenverhältnis). **Verhältnis** = Breite geteilt durch Höhe. **Standardverhältnis** =
das bisherige feste Verhältnis der jeweiligen Größenklasse (Stand v0.2.1).

- **AC-92:** Given ein geladenes Kartenbild mit vollständig transparentem Rand, When der Ausschnitt
  berechnet ist, Then zeigt die Bildfläche genau den Ausschnitt: den Inhaltsbereich, links und rechts um
  je 2 % der Bildbreite, oben und unten um je 2 % der Bildhöhe erweitert und auf die Bildgrenzen
  begrenzt; kein nicht vollständig transparenter Bildpunkt liegt außerhalb der Anzeige.
  *(Ab v0.2.3 tritt an die Stelle des Inhaltsbereichs der Kernbereich nach AC-102; der Halbsatz „kein
  nicht vollständig transparenter Bildpunkt liegt außerhalb der Anzeige" gilt dann für den Kernbereich.
  Der Sicherheitsrand von 2 % bleibt unverändert. Ohne dünne Randbereiche und im Rückfall nach AC-106 gilt
  AC-92 wörtlich.)*
- **AC-93:** Given ein Ausschnitt wird angezeigt, When die Karte das Bild darstellt, Then bleiben
  Bildquelle und Bildinhalt unverändert: Die Karte erzeugt, schreibt oder speichert kein verändertes Bild
  und keinen Ausschnitt (weder in HA noch dauerhaft im Browser); der Zuschnitt wirkt nur in der Anzeige.
- **AC-94:** Given ein berechneter Ausschnitt mit Verhältnis r, When die Bildfläche dargestellt wird, Then
  hat sie das Verhältnis r, begrenzt auf den Bereich 1/2 bis 2/1 (r < 1/2 ergibt 1/2, r > 2/1 ergibt 2/1);
  der Ausschnitt erscheint vollständig, unverzerrt und zentriert, bei Begrenzung mit Leerfläche an zwei
  gegenüberliegenden Seiten. Die Bildfläche nutzt weiterhin die volle verfügbare Breite.
- **AC-95:** Given ein Container unter 800 px Breite, When die Bildfläche nach AC-94 höher wäre als 60 %
  der Höhe des sichtbaren Browserfensters, Then ist ihre Höhe auf diesen Wert begrenzt und der Ausschnitt
  bleibt vollständig, unverzerrt und zentriert sichtbar; Given ein Container ab 800 px Breite, Then gilt
  unverändert die bestehende Höchsthöhe der Bildfläche von 360 px.
- **AC-96:** Given das Kartenbild lädt oder sein Ausschnitt ist noch nicht berechnet und es wurde noch
  kein Bild angezeigt, When die Karte angezeigt wird, Then zeigt die Bildfläche den Ladezustand nach AC-26
  im Standardverhältnis, und das Bild erscheint erst zusammen mit seinem Ausschnitt und dem daraus
  folgenden Verhältnis (kein sichtbarer Zwischenschritt „ungeschnittenes Bild, dann Ausschnitt").
- **AC-97:** Given der Ausschnitt kann nicht ermittelt werden (Bildpunkte nicht lesbar, Bild ohne einen
  einzigen nicht vollständig transparenten Bildpunkt oder sonstiger Fehler bei der Berechnung), When das
  Bild geladen ist, Then zeigt die Karte das vollständige Bild wie in v0.2.1 (Standardverhältnis,
  unverzerrt, zentriert), ohne Fehlermeldung, ohne Absturz, und die übrige Karte bleibt bedienbar.
- **AC-98:** Given ein Bild mit Ausschnitt wird in einer Bildfläche mit Verhältnis R angezeigt, When ein
  Folgebild derselben Karte (neuer Zustand der Image-Entität, z. B. neues `last_updated`) geladen ist,
  Then wird der Ausschnitt für das Folgebild neu berechnet; weicht dessen begrenztes Verhältnis um
  höchstens 10 % (relativ zu R) ab, behält die Bildfläche R und zeigt den neuen Ausschnitt darin
  unverzerrt und zentriert; erst bei größerer Abweichung übernimmt sie das neue Verhältnis. Bis zur
  fertigen Berechnung bleibt das vorige Bild mit seinem Ausschnitt sichtbar (kein Rückfall auf den
  Ladezustand).
- **AC-99:** Given die ausgewählte Karte wechselt (Bild einer anderen Image-Entität bzw. anderer Karte),
  When das neue Bild und sein Ausschnitt bereit sind, Then übernimmt die Bildfläche das Verhältnis des
  neuen Ausschnitts ohne Schwelle nach AC-98 (Grenzen nach AC-94/95 gelten weiter).
- **AC-100:** Given ein neuer Zustand der Image-Entität, When die Karte Bild und Ausschnitt darstellt,
  Then entsteht für den Zuschnitt keine zusätzliche Netzwerkanfrage: Das Bild wird nicht häufiger
  angefordert als in v0.2.1 ohne Zuschnitt, und AC-32 gilt unverändert.
- **AC-101:** Given ein zugeschnittenes Bild oder ein Bild im Rückfall nach AC-97, When die Karte
  angezeigt wird, Then sind Alternativtext, Rollen und ARIA-Attribute des Kartenbilds dieselben wie in
  v0.2.1, der Zuschnitt fügt keine fokussierbaren Elemente hinzu, und ein Wechsel des Verhältnisses der
  Bildfläche erfolgt ohne Animation.
- **Annahmen zu AC-92 bis AC-101 (Arbeitsstand, vom Nutzer nicht einzeln bestätigt):**
  Grenzwerte: Sicherheitsrand 2 % je Kantenlänge, Verhältnis zwischen 1/2 und 2/1, Höhenbegrenzung unter
  800 px Containerbreite auf 60 % der Höhe des sichtbaren Browserfensters (Ziel: Auf dem Handy bleiben
  Status und Steuertasten bei einer oben platzierten Karte ohne Scrollen erreichbar), Schwelle für
  Folgebilder 10 %. „Vollständig transparent" heißt Deckkraft 0; halbtransparente Bildpunkte (z. B.
  Kantenglättung) zählen zum Inhalt. Der Zuschnitt wird je Bild neu berechnet; verglichen wird stets mit
  dem aktuell angezeigten Verhältnis R, sodass sich kleine Abweichungen nicht unbemerkt aufsummieren.
  Schlägt der Zuschnitt bei einem Folgebild fehl, während bereits ein Ausschnitt angezeigt wurde, behält
  die Bildfläche R und zeigt das vollständige Folgebild unverzerrt darin (kein Sprung auf das
  Standardverhältnis). Der erste Übergang vom Ladezustand (Standardverhältnis) zum zugeschnittenen Bild
  darf die Höhe der Bildfläche einmalig ändern; das gilt als Wechsel vom Lade- zum Inhaltszustand, nicht
  als Layoutsprung im Sinne von AC-26. Leer-, Fehler- und Nicht-verfügbar-Zustände (AC-27) behalten das
  Standardverhältnis. Die Berechnung darf die Bedienung nicht spürbar blockieren (Richtwert: höchstens
  50 ms je Bild auf einem Mittelklasse-Handy); das Verfahren legt der Architect fest.

### v0.2.3/v0.2.4 Ergänzung: Dünne Ausläufer am Rand des Grundrisses

Anlass: Nutzerfeedback zu v0.2.2 mit echtem Roborock-Grundriss. Dünne Ausläufer am Rand (Zacken, Lidar-
oder Wandartefakte) vergrößern den Inhaltsbereich; rechts und unten gehen dadurch etwa 10 bis 15 % der
Bildfläche an fast leere Streifen verloren. Gewünscht: Beim Zuschnitt werden Spalten und Zeilen am Rand
ignoriert, in denen nur sehr wenige nicht vollständig transparente Bildpunkte stehen.

Nachtrag **v0.2.4 (Parameteranpassung):** Die Werte aus v0.2.3 (Zackenschwelle 2 %, Kappungsgrenze 12 %)
wirkten am echten Grundriss des Nutzers kaum (rechts 24 px, unten 16 px entfernt), weil dessen Ausläufer
3 bis 5 % der Höchstfüllung erreichen und rechts etwa 17 % der Inhaltsbreite einnehmen. Ab v0.2.4 gelten
Zackenschwelle 10 % und Kappungsgrenze 20 %. Arbeitsstand, an echtem Grundriss gemessen: 10 %/20 %
(Messwerte siehe Annahmen zu AC-102 bis AC-109 und ADR 0007, Nachtrag v0.2.4). Verfahren, Begriffe und
Plausibilitätsgrenze bleiben unverändert.

Begriffe (ergänzend zu v0.2.2): **Füllung** einer Spalte bzw. Zeile = Anzahl ihrer nicht vollständig
transparenten Bildpunkte (Deckkraft > 0), gezählt über die ganze Bildhöhe bzw. Bildbreite.
**Höchstfüllung** = größte Füllung aller Spalten (für Spalten) bzw. aller Zeilen (für Zeilen).
**Zackenschwelle** = 10 % der jeweiligen Höchstfüllung (v0.2.3: 2 %). **Dünn** = Füllung kleiner als die
Zackenschwelle; Füllung genau gleich der Zackenschwelle ist nicht dünn.
**Dünner Randbereich** = die zusammenhängende Folge dünner Spalten bzw. Zeilen, die an einer Kante des
Inhaltsbereichs beginnt und nach innen bis vor die erste nicht dünne Spalte bzw. Zeile reicht.
**Kappungsgrenze** = 20 % (v0.2.3: 12 %) der Breite (für links und rechts) bzw. der Höhe (für oben und
unten) des Inhaltsbereichs, abgerundet auf ganze Bildpunkte. **Kernbereich** = Inhaltsbereich, an jeder der vier
Seiten unabhängig um ihren dünnen Randbereich verkleinert, je Seite höchstens um die Kappungsgrenze.
Spalten und Zeilen werden unabhängig voneinander bewertet (die Füllung einer Spalte hängt nicht davon ab,
ob Zeilen entfernt werden, und umgekehrt).

Prüfbild P (für die Beispiele): 1000 × 1000 px, vollständig transparent bis auf ein gefülltes Quadrat mit
den Kanten x = 200 bis 800 und y = 200 bis 800 (600 px) und eine 3 px hohe, gefüllte Zacke, die von der
rechten Quadratkante 60 px nach rechts reicht (bis x = 860). Inhaltsbereich: x = 200 bis 860, y = 200 bis
800; Höchstfüllung der Spalten 600, Zackenschwelle 60, Füllung der Zackenspalten 3; Kappungsgrenze rechts
132 px (20 % von 660 px).

- **AC-102:** Given ein Kartenbild, dessen Inhaltsbereich an mindestens einer Seite einen dünnen
  Randbereich hat, When der Ausschnitt berechnet ist, Then zeigt die Bildfläche den Kernbereich, links und
  rechts um je 2 % der Bildbreite, oben und unten um je 2 % der Bildhöhe erweitert und auf die
  Bildgrenzen begrenzt (Sicherheitsrand wie AC-92); alle Bildpunkte des Kernbereichs sind sichtbar.
  Beispiel: Für Prüfbild P reicht der Ausschnitt waagerecht von x = 180 bis x = 820 und senkrecht von
  y = 180 bis y = 820 (statt bis x = 880 nach v0.2.2); das Verhältnis ist 1/1.
- **AC-103:** Given ein Rand des Inhaltsbereichs, When der dünne Randbereich ermittelt wird, Then endet das
  Entfernen an der ersten nicht dünnen Spalte bzw. Zeile von außen; sie und alles weiter innen bleiben
  sichtbar. Dünne Spalten oder Zeilen, die zwischen nicht dünnen liegen (z. B. Türdurchgang, Flur,
  transparente Lücke zwischen zwei getrennten Räumen), werden nie entfernt. Beispiel: Zwei getrennte
  Räume, deren Spalten und Zeilen jeweils die Zackenschwelle erreichen, erscheinen beide vollständig.
- **AC-104:** Given ein dünner Randbereich ist breiter als die Kappungsgrenze dieser Seite (Beispiel:
  Prüfbild P mit einer Zacke von 200 px statt 60 px, die bis zum rechten Bildrand reicht, Inhaltsbereich
  x = 200 bis 1000, Kappungsgrenze 160 px), When der Ausschnitt berechnet ist, Then wird auf dieser Seite
  genau um die Kappungsgrenze verkleinert (Kernbereich endet rechts bei x = 840) und der übrige Teil des
  Ausläufers bleibt sichtbar; die anderen Seiten werden davon unabhängig bewertet. *(Eine Zacke von 150 px
  wie im Beispiel von v0.2.3 liegt mit Kappungsgrenze 150 px jetzt vollständig innerhalb der Kappung und
  wird ganz entfernt.)*
- **AC-105:** Given ein Kartenbild ohne dünnen Randbereich (z. B. Bild vollständig gefüllt, gefülltes
  Rechteck, 1 px breiter oder 1 px hoher Inhalt, einzelner Bildpunkt, Grundriss ohne Ausläufer), When der
  Ausschnitt berechnet ist, Then ist er identisch mit dem Ausschnitt nach v0.2.2 (AC-92).
- **AC-106:** Given der Inhaltsbereich ist ermittelt, aber der Kernbereich ist leer, umfasst weniger als
  20 % der Fläche des Inhaltsbereichs oder seine Ermittlung scheitert, When der Ausschnitt berechnet
  wird, Then zeigt die Karte den Ausschnitt nach v0.2.2 (AC-92, ohne Ausläufer-Erkennung), ohne
  Fehlermeldung und ohne Absturz; Given schon der Inhaltsbereich ist nicht ermittelbar, Then gilt AC-97.
- **AC-107:** Given ein Kartenbild über 4 Megapixel, das für die Berechnung verkleinert abgetastet wird
  (Verkleinerungsfaktor k > 1 nach ADR 0007), When der Ausschnitt berechnet ist, Then werden Füllung,
  Zackenschwelle und Kappungsgrenze auf dem abgetasteten Bild bestimmt; für Ausläufer, deren Füllung
  höchstens halb so groß wie die Zackenschwelle ist, und für Grundrisskanten, deren Füllung mindestens
  doppelt so groß ist, weicht jede Kante des Kernbereichs um höchstens k Bildpunkte (eine Abtastzelle)
  vom Ergebnis in voller Auflösung ab, und zwar nur nach außen (nie wird mehr abgeschnitten als in voller
  Auflösung). An einer Kappungskante gilt eine Toleranz von bis zu 2k Bildpunkten nach außen; verbindlich
  bleibt, dass nie mehr abgeschnitten wird als bei voller Auflösung.
- **AC-108:** Given am äußeren Ende eines Ausläufers liegt ein gezeichnetes Symbol (z. B. Roboter oder
  Ladestation), dessen Spalten bzw. Zeilen die Zackenschwelle erreichen, When der Ausschnitt berechnet
  ist, Then endet das Entfernen am Symbol: Symbol und Ausläufer zwischen Symbol und Grundriss bleiben
  sichtbar. Given ein Symbol oder ein Teil davon liegt in einem dünnen Randbereich (seine Spalten bzw.
  Zeilen bleiben unter der Zackenschwelle), Then darf dieser Teil abgeschnitten werden *(Annahme, siehe
  Annahmen zu AC-102 bis AC-109 und Offene Punkte)*.
- **AC-109:** Given ein Ausschnitt nach AC-102 bis AC-106, When die Karte ihn darstellt, Then gelten AC-93
  bis AC-101 unverändert für diesen Ausschnitt; insbesondere ändert ein Folgebild, in dem ein Ausläufer
  die Zackenschwelle über- oder unterschreitet, das Verhältnis der Bildfläche nur bei einer Abweichung
  von mehr als 10 % (AC-98), die Erkennung löst keine zusätzliche Netzwerkanfrage aus (AC-100), und es gibt
  weder eine neue Einstellung im visuellen Editor noch eine neue Konfigurationsoption.
- **Annahmen zu AC-102 bis AC-109 (Arbeitsstand, an echtem Grundriss gemessen: 10 %/20 %; Maintainer-
  Entscheidung für v0.2.4, Prüfung an weiteren echten Grundrissen offen):**
  - *Messung am echten Grundriss (v0.2.4):* Kartenbild 1468 × 1824 px, Deckkraft nur 0 oder 255,
    Abtastung in voller Auflösung. Rechts sind die ersten etwa 120 Spalten vom Rand nur zu 0,4 bis 4,1 %
    der Höchstfüllung gefüllt (Ausläufer etwa 16,9 % der Inhaltsbreite), danach springt die Füllung auf
    36 %. Unten sind die ersten 85 bis 90 Zeilen zu 1,1 bis 5,2 % gefüllt, danach mindestens 37 %. Links
    folgt auf eine Randspalte mit 4,5 % sofort 70 %, oben beginnt der Rand bei 20 %. Wirkung: 2 %/12 %
    entfernt rechts 24 px und unten 16 px, 5 %/12 % rechts 85 px und unten 56 px, 10 %/20 % rechts 116 px
    und unten 84 px (Kernbereich etwa 74 % der Fläche des Inhaltsbereichs).
  - *Zackenschwelle 10 % der Höchstfüllung:* relativ statt absolut, damit sie unabhängig von Bildgröße und
    Auflösung wirkt. Sie liegt mit Abstand über den gemessenen Ausläufern (bis 5,2 %) und deutlich unter
    der Füllung des eigentlichen Grundrisses am Rand (ab 20 %, im Regelfall ab 36 %).
  - *Kappungsgrenze 20 % je Seite:* deckt den gemessenen Ausläufer rechts (etwa 17 % der Inhaltsbreite) ab
    und schützt weiter vor Verlust echten Inhalts, falls ein Grundriss am Rand nur schmal ausläuft.
    Bezugsgröße ist bewusst der Inhaltsbereich und nicht das ganze Bild, weil der transparente Rand je
    Integration und Karte stark schwankt und eine Bild-bezogene Grenze bei viel Rand zu viel Inhalt
    abschneiden könnte. Noch längere Ausläufer bleiben teilweise sichtbar (AC-104).
  - *Bekannte Grenze der Werte ab v0.2.4:* Schmale oder kleine Räume, Nischen und Erker am Rand, deren
    Spalten bzw. Zeilen unter 10 % der Höchstfüllung bleiben, werden innerhalb der Kappungsgrenze wie ein
    Ausläufer entfernt und damit stärker beschnitten als mit den Werten von v0.2.3. Beispiel echter
    Grundriss: Bei einer Höchstfüllung von 1076 px je Spalte gilt eine Spalte mit weniger als 108 gefüllten
    Bildpunkten als dünn. Die Werte sind nur an einem Grundriss gemessen; die Prüfung an weiteren echten
    Grundrissen ist offen (siehe Offene Punkte).
  - *Plausibilitätsgrenze 20 % (unverändert):* Wegen der Kappungsgrenze bleibt im Normalfall mindestens
    etwa 36 % (0,6 × 0,6) der Fläche des Inhaltsbereichs erhalten; die 20 %-Grenze ist daher weiterhin eine
    reine Absicherung gegen Fehler in der Berechnung und im Regelfall nur durch gezielt herbeigeführte
    Fehler prüfbar.
  - Halbtransparente Bildpunkte zählen wie in v0.2.2 zur Füllung.
  - Zu Roboter und Ladestation: Die Karte erkennt keine Symbole im Bild; sie sind nur über ihre Füllung
    geschützt (AC-108). Mit der Zackenschwelle von 10 % muss ein Symbol deutlich größer sein als in v0.2.3,
    um das Entfernen zu stoppen (Prüfbild P: 60 px; echter Grundriss: etwa 108 px hoch an der linken und
    rechten bzw. 70 px breit an der oberen und unteren Seite, bei Höchstfüllung 1076 px je Spalte und
    696 px je Zeile). Übliche Symbole sind kleiner; ein Symbol in einem dünnen Randbereich innerhalb der
    Kappungsgrenze wird daher ab v0.2.4 im Regelfall abgeschnitten. Liegt es am Grundriss oder in einer
    dichten Spalte bzw. Zeile, bleibt es sichtbar. Das wird vorläufig in Kauf genommen (Entscheidung des
    Nutzers ausstehend, siehe Offene Punkte).
  - Der Richtwert von höchstens 50 ms je Bild (Annahmen zu AC-92 bis AC-101) gilt einschließlich der
    Ausläufer-Erkennung.

### v0.2.5 Ergänzung: Kartenwähler und Beschreibung im Kartenwähler

Anlass: Nutzerentscheidungen nach v0.2.4. Die Sperre des Kartenwechsels ist in AC-29 präzisiert (gilt jetzt
bei `cleaning`, `paused` und `returning`). Neu sind AC-110 (Select nicht verfügbar) und AC-111
(Beschreibungstext).

**Hinweis zur Zustandstabelle:** Die Tabelle in AC-91 regelt nur die Steuertasten und bleibt unverändert.
Für den Kartenwähler gilt nach AC-29, AC-110 und den Annahmen zu AC-28 bis AC-31:

| Lage | Kartenwähler |
|---|---|
| Kein Select „Ausgewählte Karte“ gefunden | nicht angezeigt |
| Select verfügbar mit weniger als zwei Optionen | nicht angezeigt |
| Select `unavailable`/`unknown` mit genau einer Option | nicht angezeigt |
| Select `unavailable`/`unknown`, Optionsliste fehlt, leer oder mindestens zwei Einträge | deaktiviert, Platzhalter, Hinweis „Kartenauswahl nicht verfügbar“ (AC-110) |
| Select verfügbar, mindestens zwei Optionen, Vacuum `cleaning`/`paused`/`returning` | deaktiviert, Sperrhinweis (AC-29) |
| Select verfügbar, mindestens zwei Optionen, sonstiger Vacuum-Zustand | bedienbar (AC-28) |

- **AC-110:** Given die Select-Entität „Ausgewählte Karte“ ist gefunden, ihr Zustand ist `unavailable` oder
  `unknown`, und ihre Optionsliste fehlt, ist leer oder enthält mindestens zwei Einträge, When die Karte
  angezeigt wird, Then erscheint der Kartenwähler deaktiviert mit dem Platzhalter „–“ als angezeigtem Wert
  und dem Hinweis „Kartenauswahl nicht verfügbar“ (de; en: „Map selection unavailable“). Der Hinweis ist per
  `aria-describedby` mit dem Wähler verknüpft und wird nicht als `role="alert"` angesagt; der Wähler ist für
  Screenreader als deaktiviert erkennbar und löst keine Aktion aus. Enthält die Optionsliste genau einen
  Eintrag, bleibt der Wähler ausgeblendet; wurde die Select-Entität gar nicht gefunden, wird kein Wähler
  gezeigt. Wird das Select wieder verfügbar, folgt der Wähler ohne Neuladen AC-28 bzw. AC-29.
- **AC-111:** Given die Karte ist in `window.customCards` registriert, When der Nutzer den Kartenwähler des
  Dashboards öffnet, Then lautet die Beschreibung der Karte „Status, Steuerung und Karte eines
  Roborock-Saugroboters“; sie nennt keine noch nicht ausgelieferten Funktionen (z. B. Räume oder
  Reinigungsaufträge). Name und Vorschau bleiben unverändert (AC-5).
- **Annahmen zu AC-29, AC-110 und AC-111 (Arbeitsstand v0.2.5):**
  - Der bestehende Sperrhinweis („Kartenwechsel ist während der Reinigung gesperrt.“ / „Changing the map is
    locked while cleaning.“) bleibt unverändert und gilt auch für `paused` und `returning`, da der
    Reinigungsauftrag dort noch läuft.
  - Treffen Sperre (AC-29) und nicht verfügbares Select (AC-110) zusammen, ist der Wähler deaktiviert und
    beide Hinweise sind per `aria-describedby` verknüpft.
  - Für die Sperre zählt nur der Zustand der Vacuum-Entität; ist sie selbst `unavailable` oder `unknown`,
    greift AC-29 nicht (Verhalten des Wählers dort unverändert gegenüber v0.2.4).
  - Die Beschreibung ist nicht lokalisiert (wie bisher ein fester deutscher Text) und wird mit späteren
    Releases an den dann ausgelieferten Umfang angepasst.

### v0.3 Ergänzung: Ergebnisse der Spikes G-1/G-3 (2026-12-22)

Anlass: Spikes am echten Roboter (ADR 0006, Nachtrag „Spike-Ergebnisse“ und Entscheidung 7). Das Select
„Reinigungsmodus“ (Optionen am Referenzgerät: `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`) wirkt
nur für einen Lauf und springt am Laufende immer auf `vac_and_mop` zurück. Den Standardmodus speichert ein
vom Nutzer angelegter Helfer `input_select` (**Standardmodus-Helfer**, Nutzerentscheidung 2026-12-22,
ADR 0006 Entscheidung 7B), damit jeder Nutzer und jede Automation ihn zur Laufzeit ändern kann. Der
Helfer gehört zu keinem Gerät, wird nicht erkannt, sondern im Editor gewählt (analog zum Auftrags-Helfer).
Seine Optionen sollen genau die Optionen des Selects „Reinigungsmodus“ sein. **Gültiger Standard** M =
Zustand des Helfers, sofern er eine Option des Selects ist.

*Standard-Reinigungsmodus*

- **AC-112:** Given der visuelle Editor ist geöffnet, When der Nutzer den Abschnitt Raumreinigung
  ansieht, Then gibt es ein optionales Feld „Standardmodus-Helfer“, dessen Auswahl auf `input_select`
  beschränkt ist, mit einem statischen Hilfetext (de/en): Die Karte setzt den Helferwert vor jedem Start
  als Reinigungsmodus; der Helfer wird einmalig in HA angelegt, und seine Optionen müssen den Optionen des
  Geräte-Selects „Reinigungsmodus“ entsprechen (z. B. `vacuum`, `vac_and_mop`, `mop`). Given eine
  Konfiguration, deren Standardmodus-Helfer keine `input_select`-Entität ist, When die Karte geladen wird,
  Then nennt eine verständliche Fehlermeldung die Option und den erwarteten Entitätstyp (wie AC-63).
  *(Nachtrag Review Inkrement 10b: Der Hilfetext nennt nicht die tatsächlichen Optionen des erkannten
  Selects, weil der visuelle Editor (`getConfigForm`, statisch) keinen Zugriff auf die Geräte-Optionen hat.
  Die Prüfung gegen die tatsächlichen Optionen erfolgt zur Laufzeit in der Karte: Ein ungültiger
  Helferwert wird im Wähler mit Warnhinweis angezeigt (AC-121) und verhindert den Start (AC-114).)*
- **AC-113:** Given ein gültiger Standard M, das Select „Reinigungsmodus“ ist verfügbar, When der Nutzer
  „Räume reinigen“ auslöst, Then setzt die Karte das Select genau einmal auf M, sofern sein Zustand von M
  abweicht, wartet, bis der Zustand M zeigt (höchstens 10 Sekunden), und sendet erst danach genau einmal
  `app_segment_clean`; zeigt das Select bereits M, wird kein `select_option` gesendet. Während dieser
  Schritte ist „Räume reinigen“ im Wartezustand und gegen Doppelauslösung geschützt.
- **AC-114:** Given ein Standardmodus-Helfer ist konfiguriert und verfügbar, When der Nutzer startet
  (Räume oder Start-Taste nach AC-116) und das Setzen scheitert – Aufruf wirft, das Select zeigt M nach
  10 Sekunden nicht, der Helferwert ist keine Option des Selects, oder das Select fehlt bzw. ist
  `unavailable` –, Then sendet die Karte keinen Start, eine Raumauswahl bleibt erhalten und eine
  Fehlermeldung nennt den Grund, z. B. „Reinigungsmodus konnte nicht gesetzt werden“ bzw.
  „Standard-Reinigungsmodus <Wert> ist am Gerät nicht verfügbar“ (de/en). *(Nutzerentscheidung.)*
- **AC-115:** Given kein Standardmodus-Helfer ist konfiguriert, When der Nutzer startet, Then sendet die
  Karte kein `select_option` an das Select „Reinigungsmodus“ (das Gerät nutzt seinen aktuellen Modus) und
  zeigt keinen Wähler nach AC-121. Given ein Helfer ist konfiguriert, aber nicht vorhanden, `unavailable`
  oder `unknown`, When die Karte angezeigt wird, Then ist **vor** dem Start im Bereich Raumreinigung der
  Hinweis „Standard-Reinigungsmodus nicht verfügbar – das Gerät entscheidet“ (de/en) sichtbar; When der
  Nutzer startet, Then wird ohne `select_option` gestartet (Rückfall), nicht gesperrt.
- **AC-116:** Given ein gültiger Standard M und das Vacuum ist `docked` oder `idle`, When der Nutzer
  „Start“ (ganze Reinigung) auslöst, Then setzt die Karte M nach AC-113/114 und ruft erst danach
  `vacuum.start` auf; Rückfälle nach AC-115. Given das Vacuum ist `paused`, When der Nutzer „Fortsetzen“
  auslöst, Then wird das Select nie verändert. *(Nutzerentscheidung 2026-12-22.)*

*Start, Helfer und Laufende*

- **AC-117:** Given die Raumliste enthält eine Segment-ID, die das Gerät nicht kennt (z. B. Karte in der
  App geändert), When der Nutzer startet und `app_segment_clean` mit Fehler zurückkehrt, Then bleibt die
  Auswahl erhalten, eine Fehlermeldung „Raumreinigung konnte nicht gestartet werden“ mit der Möglichkeit,
  die Räume neu zu laden, erscheint, und ein für diesen Start bereits geschriebener Auftrags-Helfer wird
  geleert, damit kein Lauf diesen Plan übernimmt.
- **AC-118:** Given ein Auftrags-Helfer ist konfiguriert, When die Karte den Auftrag schreiben will, Then
  prüft sie die Länge gegen die Höchstlänge des Helfers (Attribut `max`, ohne Attribut 100, nie mehr als
  255 Zeichen) und schreibt bei Überschreitung nicht (AC-64); nach dem Schreiben prüft sie höchstens
  5 Sekunden lang, ob der Helfer genau den geschriebenen Text enthält, und zeigt sonst den Hinweis
  „Auftrag konnte nicht geteilt werden“ und nutzt den Rückfall (wie AC-66). Der Start der Reinigung wird
  dadurch weder verzögert noch wiederholt.
- **AC-119:** Given ein Raumlauf wurde gestoppt (Anzeige „Abgebrochen“, Vacuum `idle`), When der Nutzer
  „Start“ auslöst, Then sendet die Karte zunächst nichts, sondern öffnet einen modalen Dialog mit dem Text
  „Der Roboter setzt die Raumreinigung nicht fort. Ein Start beginnt eine Reinigung der ganzen Wohnung.“
  und genau zwei Aktionen: „Ganze Reinigung starten“ (sendet `vacuum.start`, mit Standardmodus nach
  AC-116) und „Zum Dock“ (sendet `vacuum.return_to_base`) (de/en). Der Dialog ist beschriftet
  (`aria-labelledby`), der Fokus liegt beim Öffnen auf „Zum Dock“, bleibt im Dialog und kehrt beim
  Schließen zur Starttaste zurück; beide Aktionen sind per Tastatur auslösbar und mindestens 44 px hoch.
  Escape, Schließen oder Tippen außerhalb lösen keine Aktion aus. Nach „Ganze Reinigung starten“ wird der
  folgende Lauf ohne den alten Plan angezeigt (Rückfall nach AC-77). Der Dialog erscheint nur im Zustand
  `idle` nach einem gestoppten Raumlauf, nicht bei `docked` oder ohne vorherigen Raumlauf.
  *(Nutzerentscheidung 2026-12-22: Dialog „Fortsetzen“/„Zum Dock“. Weil das Gerät nach einem Stopp nur eine
  ganze Reinigung startet (G-3e), heißt die erste Aktion „Ganze Reinigung starten“ statt „Fortsetzen“,
  damit niemand eine Fortsetzung der Raumliste erwartet. Die Beschriftung bestätigt der Nutzer in der
  Abnahme.)*
- **AC-120:** Given während eines Laufs meldete das Vacuum `error` und der Fehler-Sensor einen Wert F
  (z. B. `wheels_suspended`), danach `paused` und der Fehler-Sensor wieder `none`, When die Karte im
  Zustand `paused` angezeigt wird, Then zeigt das Fehlerbanner F lokalisiert mit dem Zusatz
  „Unterbrochen“, bis das Vacuum `paused` verlässt. Given die Karte wird erst nach dem Fehler im Zustand
  `paused` geöffnet, Then ermittelt sie F aus dem Verlauf des Fehler-Sensors seit Laufbeginn; ist der
  Verlauf nicht abrufbar, zeigt sie „Unterbrochen“ ohne Fehlertext, ohne Absturz.
  *(Präzisiert nach Review Inkrement 12: Der gemerkte Fehlertext wird nur angezeigt, solange das Vacuum
  `error` oder `paused` meldet. Wechselt es in einen anderen Zustand (z. B. Fortsetzen mit `cleaning`),
  wird der Text gelöscht; nach Abbruch oder Ende des Laufs erscheint er nicht mehr in der Ansicht. Ein
  späterer Fehler im selben Lauf ersetzt den Text. `unavailable`/`unknown` zwischendurch gelten nicht als
  Verlassen von `paused` (wie AC-142).)*

*Standardmodus in der Karte ändern*

- **AC-121:** Given ein verfügbarer Standardmodus-Helfer ist konfiguriert, When die Karte den Bereich
  Raumreinigung anzeigt, Then zeigt ein beschrifteter Wähler „Standard-Reinigungsmodus“ den Helferwert mit
  der lokalisierten Bezeichnung des Selects „Reinigungsmodus“ und bietet genau die Helferoptionen an, die
  auch Optionen des Selects sind; When der Nutzer eine Option wählt, Then ruft die Karte genau einmal
  `input_select.select_option` am Helfer auf und die Anzeige folgt dem neuen Helferzustand; schlägt der
  Aufruf fehl, bleibt der bisherige Wert angezeigt und eine Fehlermeldung erscheint. Given keine
  Helferoption ist eine Option des Selects, Then zeigt der Wähler einen Leerzustand mit dem Hinweis, die
  Optionen des Helfers an die Optionen des Reinigungsmodus anzupassen. Steht der Helfer auf einem Wert, der
  keine Select-Option ist, zeigt der Wähler diesen Wert lesbar mit Warnhinweis (Start dann nach AC-114
  gesperrt). Der Wähler ist per Tastatur bedienbar, hat ein Touch-Ziel von mindestens 44 px und ist
  während `cleaning`, `paused` und `returning` weiterhin bedienbar (wirkt ab dem nächsten Start).
  *(Nachtrag Einstellungsbereich, Inkrement 10c: inhaltlich unverändert gültig; der Wähler samt
  Leerzustand, Warnhinweis und Fehlermeldung liegt ab 10c im zusammenklappbaren Bereich „Einstellungen“.
  Wie Warnungen und Fehler bei zugeklapptem Bereich sichtbar bleiben, regelt AC-131.)*

*Nachtrag aus dem Review von Inkrement 10b: Zustandswechsel während des Moduswechsels, gegenseitige
Sperre der Start-Aktionen*

- **AC-127:** Given der Nutzer hat „Räume reinigen“ oder „Start“ ausgelöst und die Karte wartet nach
  AC-113/AC-116 auf den Moduswechsel (höchstens 10 Sekunden), When die Vacuum-Entität in dieser Zeit
  anderweitig (z. B. per App, Automation oder Taste am Gerät) in `cleaning`, `paused`, `returning`,
  `error` oder `unavailable` wechselt, Then prüft die Karte den Zustand unmittelbar vor dem Absenden
  erneut, sendet weder `app_segment_clean` noch `vacuum.start`, eine Raumauswahl bleibt erhalten und eine
  kurze Meldung „Start abgebrochen: Roboter ist nicht bereit“ (en: „Start cancelled: robot is not
  ready“) erscheint als Hinweis in `.rooms` bzw. `.controls`. Given eine der beiden
  Start-Aktionen („Räume reinigen“ oder „Start“) ist im Wartezustand (AC-113, AC-125), When der Nutzer die
  jeweils andere Taste ansieht oder auslöst, Then sind beide Tasten gesperrt (`aria-disabled="true"`,
  bleiben per Tastatur fokussierbar, Auslösen sendet keinen Aufruf), bis der laufende Startversuch
  zurückgekehrt ist.
- **Annahmen zu AC-112 bis AC-121 (Arbeitsstand 2026-12-22):**
  - Speicherort ist ein `input_select`-Helfer (Nutzerentscheidung). Ob Nicht-Admins
    `input_select.select_option` aufrufen dürfen, ist ungeprüft; Prüfung in der Abnahme (ADR 0006,
    Risiko 9). Schlägt es fehl, gilt der Fehlerpfad von AC-121, Starts mit dem bestehenden Standard
    funktionieren weiter.
  - Fehlt der Helfer oder ist er nicht verfügbar, wird ohne Moduswechsel gestartet (Rückfall mit vorher
    sichtbarem Hinweis, AC-115). Ist dagegen der Helferwert ungültig oder scheitert der Moduswechsel, wird
    nicht gestartet (AC-114).
  - Die Beschriftung „Ganze Reinigung starten“ im Dialog nach Stopp (AC-119) bestätigt der Nutzer in der
    Abnahme.
  - Die Wartezeit von höchstens 10 Sekunden zwischen Moduswechsel und Start ist Arbeitsstand; im Spike
    lagen ca. 10 Sekunden dazwischen, ein kürzerer Abstand ist ungeprüft.
  - Bei fehlgeschlagenem Moduswechsel wird nicht gestartet (Schutz vor unbeabsichtigtem Wischen).
  - Die Wirkung des Modus auf Saugstärke und Wisch-Intensität je Raum ist offen (Rest von G-2).

### Nachtrag: Einstellungsbereich (v0.3, Inkrement 10c, Nutzerentscheidung 2026-12-22)

Anlass: Der Raumbereich wirkt mit Chips, Reihenfolge-Liste (entfällt ab v0.3.1), Wiederholungen,
Standardmodus-Wähler und Start-Taste unruhig. Wiederholungen (AC-38) und Standardmodus-Wähler (AC-121) wandern in einen
zusammenklappbaren Bereich **„Einstellungen“** (en: „Settings“). Ihr Verhalten bleibt unverändert, nur die
Platzierung ändert sich. Ab v0.4 kommen Wisch-Modus, Wisch-Intensität und Saugstärke (AC-42 bis AC-48) in
denselben Bereich. Muster: Disclosure (Schaltfläche mit `aria-expanded`/`aria-controls`), kein Akkordeon,
kein Dialog.

- **AC-128 (Wortlaut geändert v0.3.1):** Given der Raumbereich zeigt Räume (AC-33) und für diese Karte und
  Vacuum-Entität ist kein Auf-/Zu-Zustand gemerkt, When die Karte angezeigt wird, Then liegt zwischen den
  Raum-Chips und „Räume reinigen“ ein Bereich „Einstellungen“, der **zugeklappt** ist; er enthält den
  Wiederholungsregler und, sofern AC-121 einen Wähler vorsieht, den Wähler „Standard-Reinigungsmodus“.
  Raum-Chips, „Räume reinigen“, „Neu laden“ sowie die Hinweise und Meldungen nach
  AC-114, AC-115, AC-117, AC-124 und AC-127 liegen außerhalb des Bereichs und sind ohne Aufklappen
  sichtbar. Im Leer- oder Fehlerzustand nach AC-34 erscheint der Bereich nicht.
- **AC-129:** Given der Bereich ist zu- oder aufgeklappt, When die Karte ihn anzeigt, Then zeigt seine
  Kopfzeile neben „Einstellungen“ eine Zusammenfassung der aktuellen Werte: mit gültigem Wähler „n×,
  <Modus>“ (z. B. „1×, Nur Saugen“; Modus lokalisiert wie im Wähler), ohne Wähler (kein Helfer
  konfiguriert oder Helfer nicht verfügbar, AC-115) nur „n×“. Die Zusammenfassung folgt jeder Änderung
  ohne Neuladen, auch wenn der Helfer außerhalb der Karte geändert wird oder die Wiederholungen nach
  einem erfolgreichen Start zurückgesetzt werden (AC-41); sie ist Teil des sichtbaren Textes und des
  zugänglichen Namens der Kopfzeilen-Schaltfläche.
- **AC-130:** Given der Bereich wird angezeigt, When der Nutzer die Kopfzeile per Zeiger, Enter oder
  Leertaste auslöst, Then klappt der Bereich auf bzw. zu, und es gilt: Die Kopfzeile ist eine native
  Schaltfläche (`<button type="button">`) mit `aria-expanded="true|false"` und `aria-controls` auf die
  `id` des Inhaltsbereichs, mindestens 44 px hoch, mit sichtbarem Fokus; der Fokus bleibt nach dem
  Umschalten auf der Schaltfläche; zugeklappte Inhalte sind weder per Tab erreichbar noch für
  Screenreader auffindbar; ein Richtungssymbol ist `aria-hidden` und trägt keine Information allein.
  Das Umschalten ist auch während eines Laufs und während des Wartezustands nach AC-125 möglich; die
  Sperren von AC-125 für den Wiederholungsregler gelten im Bereich unverändert. Die Animation des Auf-
  und Zuklappens dauert höchstens 250 ms; bei `prefers-reduced-motion: reduce` wechselt der Bereich ohne
  Animation. Das Wiederherstellen eines gemerkten Zustands beim ersten Anzeigen erfolgt immer ohne
  Animation.
- **AC-131:** Given der Bereich ist zugeklappt, When im Bereich eine Warnung oder ein Fehler vorliegt
  (Helferwert ist keine Select-Option, Leerzustand des Wählers ohne passende Optionen oder gescheiterter
  Aufruf `input_select.select_option`, jeweils AC-121), Then zeigt die Kopfzeile anstelle des Modus in der
  Zusammenfassung einen Warnhinweis mit Symbol und Text „Standardmodus prüfen“ (en: „Check default
  mode“), z. B. „1×, ⚠ Standardmodus prüfen“; der Hinweis ist Teil des zugänglichen Namens, nicht nur
  über Farbe erkennbar und verschwindet, sobald die Ursache entfällt. Der Bereich klappt **nicht**
  automatisch auf, der gemerkte Zustand bleibt unverändert. Beim Aufklappen sind Warnhinweis bzw.
  Fehlermeldung im Bereich wie nach AC-121 sichtbar.
  *(Begründung: Automatisches Aufklappen verändert ohne Nutzeraktion die Kartenhöhe und verschiebt
  Kartenbild und Start-Taste, überschreibt die gemerkte Wahl und kann bei schwankendem Helferzustand
  flattern. Der Hinweis in der Kopfzeile ist immer sichtbar und wird beim Fokussieren angesagt; ein
  dadurch verhinderter Start wird zusätzlich außerhalb an der Start-Taste erklärt (AC-132).)*
- **AC-132:** Given der Bereich ist zu- oder aufgeklappt, When ein Start nach AC-114 scheitert (z. B.
  ungültiger Helferwert, Moduswechsel gescheitert), Then erscheint die Fehlermeldung von AC-114 wie bisher
  außerhalb des Bereichs bei „Räume reinigen“ und ist ohne Aufklappen lesbar; der Auf-/Zu-Zustand ändert
  sich dadurch nicht. Ebenso bleiben die Sperrhinweise nach AC-124 und AC-127 außerhalb und der Taste per
  `aria-describedby` zugeordnet.
- **AC-133:** Given der Nutzer hat den Bereich auf- oder zugeklappt, When die Karte im selben Browser neu
  angezeigt wird (Neuladen der Seite, Wechsel des Dashboards, erneutes Verbinden), Then zeigt sie den
  zuletzt gewählten Zustand für diese Vacuum-Entität; der Zustand liegt in `localStorage` unter einem
  Schlüssel je Karte und Vacuum-Entität (Präfix `roborock-card:`, Inhalt nur offen/zu), andere
  Vacuum-Entitäten haben einen eigenen Zustand. Given `localStorage` ist nicht verfügbar, wirft beim Lesen
  oder Schreiben (z. B. privater Modus, gesperrter Speicher) oder enthält einen unlesbaren Wert, When die
  Karte angezeigt wird oder der Nutzer umschaltet, Then ist der Bereich zugeklappt bzw. schaltet für die
  laufende Sitzung um, ohne Fehlermeldung und ohne Absturz. Weitere Daten legt die Karte im Browser nicht
  ab.
- **Annahmen zu AC-128 bis AC-133:**
  - Zwei Karten mit derselben Vacuum-Entität im selben Browser teilen sich den Zustand (Schlüssel je
    Karte und Entität, eine Karteninstanz hat keine stabile eigene Kennung). Als unkritisch angenommen.
  - Ein Warnhinweis, der bei zugeklapptem Bereich neu entsteht (z. B. Helfer wird außerhalb der Karte auf
    einen ungültigen Wert gesetzt), wird nicht zusätzlich per `aria-live` angesagt; AC-132 erklärt ihn
    spätestens beim Start.
  - v0.4 (AC-42 bis AC-48) erweitert die Zusammenfassung um weitere Werte; ihre Kürzung bei schmaler
    Breite klärt der UI-Entwurf von v0.4.

### Nachtrag: Drag & Drop der Reihenfolge (v0.3, Inkrement 10d) – entfallen (v0.3.1)

Der Nachtrag ist mit v0.3.1 zurückgenommen: Ohne Reihenfolge-Liste gibt es nichts zu ziehen (Abschnitt
„v0.3.1 Änderung“). Der bisherige Wortlaut steht in der Versionsgeschichte (Stand v0.3.0).

- **AC-134:** entfallen (v0.3.1). Grund: Ohne Reihenfolge-Liste kein Griff zum Ziehen.
- **AC-135:** entfallen (v0.3.1). Grund: Ohne Reihenfolge-Liste kein Ziehen.
- **AC-136:** entfallen (v0.3.1). Grund: Ohne Reihenfolge-Liste kein Loslassen an einer Zielposition.
- **AC-137:** entfallen (v0.3.1). Grund: Ohne Ziehen kein Abbruch des Ziehens.
- **AC-138:** entfallen (v0.3.1). Grund: Ohne Ziehen keine Sperre des Ziehens während des Starts.
- **AC-139:** entfallen (v0.3.1). Grund: Ohne Ziehen keine Zieh-Animation.
- **Annahmen zu AC-134 bis AC-139:** entfallen (v0.3.1) mit den AC.

*Lauf-Zuordnung, Randfälle (Präzisiert nach Review Inkrement 12)*

- **AC-140 (Wortlaut geändert v0.3.2):** Given der Plan enthält mehrere Räume mit gleichem Namen X und
  „Aktueller Raum“ meldet X, When die Karte angezeigt wird, Then gilt: Hat der laufende Raum den Namen X,
  bleibt er „läuft“; sonst erhält der erste offene Raum namens X in Raumlisten-Reihenfolge „läuft“; gibt es
  keinen offenen, gilt für die erledigten Räume namens X die Regel von AC-75 für den ersten in
  Raumlisten-Reihenfolge. Die Zuordnung gleichnamiger Räume hängt nicht von der Sortierung nach AC-150 ab.
  *(Bekannte Grenze: Zwei gleichnamige Räume hintereinander ändern „Aktueller Raum“ nicht; der zweite
  bleibt „offen“, und der Lauf endet dann nach AC-76 als „Abgebrochen“.)*
- **AC-141 (geändert v0.3.1):** Given ein Lauf ist aktiv und der Plan liegt erst nach dem Laufbeginn vor
  (z. B. Karte wird mitten im Lauf geöffnet; der Helfer steht nicht im Verlauf), When die Karte den Plan
  erhält, Then prüft sie ihn gegen den letzten bekannten Laufbeginn mit denselben Regeln wie AC-78. Passt
  er, gilt er für den aktiven Lauf, und die Status je Raum werden aus allen seit Laufbeginn gemeldeten
  Räumen nachgezogen, mit demselben Ergebnis wie bei einer Karte, die den Lauf von Anfang an verfolgt hat
  (AC-67). Passt er nicht, gilt der Rückfall (AC-77). Ist der Laufbeginn unbekannt (Verlauf nicht
  abrufbar), wird kein Plan zugeordnet, es gilt AC-80.
- **AC-142:** Given das Vacuum meldet zwischen zwei Zuständen `unavailable` oder `unknown` (z. B.
  `docked` → `unavailable` → `cleaning`), When Laufbeginn, Laufende oder der Wechsel `returning` →
  `docked` bestimmt werden, Then zählt als Vorgänger der letzte bekannte Zustand ohne
  `unavailable`/`unknown`; der Laufbeginn ist der Zeitpunkt des Wechsels nach `cleaning`. Ein solcher
  Zwischenzustand beendet weder den Lauf noch ändert er Status je Raum.

### v0.3.1 Änderung: Räume ohne Reihenfolge (Nutzerentscheidung 2026-12-23)

Grundlage: freigegebene Änderungs-Spec `docs/specs/roborock-card-v0.3.1-entwurf.md` (Hauptfassung, alle
Empfehlungen OE-1 bis OE-7 übernommen). Geänderte AC sind oben an ihrer Stelle mit „(geändert v0.3.1)“
bzw. „(Wortlaut geändert v0.3.1)“ ersetzt, entfallene mit „entfallen (v0.3.1)“ markiert: entfallen
AC-37, AC-72, AC-134 bis AC-139; geändert AC-36, AC-38, AC-65, AC-67 bis AC-69, AC-71, AC-73 bis AC-78,
AC-80, AC-84 bis AC-86, AC-124 bis AC-126, AC-128, AC-140, AC-141. Unverändert gelten insbesondere
AC-33 bis AC-35, AC-39 bis AC-41, AC-62 bis AC-64, AC-66, AC-70, AC-79, AC-81 bis AC-83, AC-87,
AC-117 bis AC-123, AC-127, AC-129 bis AC-133 und AC-142.

*Nachtrag Gerätetests mit dem Referenzgerät (Debug-Logs, 2026-12-23)*

- **Reihenfolge kommt aus der Roborock-App.** Der Roboter reinigt in der in der App gespeicherten
  „Ablauf“-Reihenfolge der Karte. `app_segment_clean` nimmt nur `segments` und `repeat`; die Reihenfolge
  der IDs im Befehl wird ignoriert (5 von 5 Läufen; Test 5 mit geänderter App-Reihenfolge belegt es). Die
  Karte kann die App-Reihenfolge weder lesen noch setzen. Die Spike-Aussage G-3b („Reihenfolge wird
  eingehalten“) ist widerlegt.
- **„Aktueller Raum“ ist eine Stichprobe.** Der Sensor ändert sich nur im Takt der Kartenabrufe der
  Integration, ca. alle 34–42 s (erste Raummeldung ca. 47 s nach Start). In Gerätetest 1 wurde das Bad
  nur 35 s gemeldet, blieb unter der 60-s-Regel „offen“, und der Lauf galt zu Unrecht als „Abgebrochen“.
- **Kein Ende-Signal in HA.** Kein Zustand unterscheidet reguläres Ende von Abbruch (Zurücksetzen des
  Selects und `returning`/`docked` sind identisch). Das Reinigungsprotokoll des Geräts enthält
  `complete`/`finish_reason`, die Integration stellt sie aber nicht als Entität bereit.

*Neue AC*

- **AC-143:** Given zwei Helferinhalte mit denselben Segment-IDs in unterschiedlicher Reihenfolge (z. B.
  `1|0|<t>|1|17,16` von v0.3.0 und `1|0|<t>|1|16,17`), When die Karte jeweils den passenden Lauf anzeigt,
  Then sind Zeilen, Zeilenreihenfolge, Status und Abschlussbewertung identisch, und beide Inhalte gelten
  als gültig (keine Fehlermeldung, kein Rückfall). Given die Karte schreibt einen Auftrag, Then stehen die
  IDs darin aufsteigend und ohne Duplikate.
- **AC-144:** Given die Karte zeigt den Raumbereich mit 0, 1 oder mehreren gewählten Räumen bzw. die
  Auftragsliste in einem beliebigen Zustand (läuft, pausiert, abgeschlossen, abgebrochen, Rückfall), When
  sie angezeigt wird, Then gibt es keine Liste „Reihenfolge“, keine Tasten „nach vorn/nach hinten“, keine
  Griffe zum Ziehen, keine Positionszahlen an Chips oder Zeilen, keine Angabe „Nächster“ und keinen Text,
  der eine Reihenfolge behauptet oder anbietet (de/en, sichtbar und in zugänglichen Namen bzw.
  Live-Regionen).

*Anzeige-Entscheidungen v0.3.1 (Nutzerentscheidung)*

- Zeilenreihenfolge der Auftragsliste = Reihenfolge der Raumliste (wie die Chips); verworfen sind
  Gruppierung nach Status (Zeilen springen, deutet eine Abfolge an) und alphabetische Sortierung (Liste und
  Chips würden sich unterscheiden). *(Zurückgenommen in v0.3.2: Die Gruppierung nach Status ist durch
  Nutzerentscheidung 2026-12-23 wieder eingeführt, siehe AC-150; die Raumlisten-Reihenfolge gilt nur noch
  innerhalb einer Statusgruppe.)*
- „unterwegs: <Raum>“ bleibt für gemeldete Räume außerhalb des Plans (AC-74).
- Kein Hinweis zur Reihenfolge in der Karte; der Hinweis steht nur in README („Bekannte Grenzen“) und
  Release-Notiz.
- Mehrgeräte-Anzeige: Alle Geräte mit v0.3.1 zeigen denselben Auftrag in derselben Zeilenreihenfolge,
  unabhängig vom Helferinhalt (AC-67, AC-143).

### Änderungen v0.3.2: Laufwechsel, Wartezustand, Sortierung, Ergebniszeit (Nutzerentscheidung 2026-12-23)

Grundlage: freigegebene Änderungs-Spec `docs/specs/roborock-card-v0.3.2-entwurf.md` (alle Entscheidungen
OE-1 bis OE-4 vom Nutzer am 2026-12-23 getroffen). Geänderte AC sind oben an ihrer Stelle mit „(geändert
v0.3.2)“ bzw. „(Wortlaut geändert v0.3.2)“ ersetzt: AC-67 bis AC-69, AC-71, AC-74, AC-76, AC-77, AC-80,
AC-81, AC-85, AC-140. Neu sind AC-145 bis AC-166 (unten). Unverändert gelten AC-62 bis AC-66, AC-70, AC-73,
AC-75, AC-78, AC-79, AC-82 bis AC-84, AC-86, AC-87, AC-141 bis AC-144; Verweise auf AC-69 und AC-77 lesen
sich mit der neuen Fassung. Kein AC entfällt vollständig.

Kennzeichnung im Entwurf: **[Verbindlich]** = Entscheidung des Nutzers (2026-12-23), nicht mehr zur
Diskussion; **[Festgelegt]** = vom requirements-interviewer präzisiert, um eine Nutzerentscheidung prüfbar
zu machen.

*Hintergrund: Gerätetest mit dem Referenzgerät am 2026-12-23*

1. **Falsches „Abgeschlossen“ ohne Plan.** Ein Lauf um 18:27 (43 s; im Reinigungsprotokoll `complete 0`,
   `finish_reason 60` = Abbruch) erschien in der Karte als „Abgeschlossen“ mit „Auftrag nicht bekannt“, und
   alle gemeldeten Räume standen auf „erledigt“. Ursache: Im Rückfall (AC-77) wurde jeder verlassene Raum
   „erledigt“, und ein Ende über `returning` → `docked` galt ohne offene Planzeilen als Abschluss (AC-76).
   Ohne Plan hat die Karte aber gar keine Grundlage für „erledigt“ oder „Abgeschlossen“.
2. **Alter Raum im neuen Lauf.** Beim nächsten Start (19:33:30, Auftrag Bad und Küche) zeigte die Karte
   zuerst noch den alten Lauf, danach „unterwegs: Gästezimmer“. Gästezimmer war der alte Wert des Sensors
   „Aktueller Raum“, der erst ca. 47 s nach dem Start überschrieben wird. AC-69 (v0.3.1) wertete den
   letzten vor dem Laufbeginn gemeldeten Raum sofort als „zum Laufbeginn gemeldet“; diese Annahme ist
   widerlegt: Der Sensor behält nach dem Andocken den zuletzt gereinigten Raum, nicht zwingend den
   Dock-Raum.
3. **Zeitlicher Ablauf am Gerät:** ca. 30 s von `app_segment_clean` bis zur Raumreinigung (Zustand 18);
   „Aktueller Raum“ ist eine Stichprobe im Takt der Kartenabrufe der Integration (Zyklus ca. 34–42 s),
   erste Raummeldung ca. 47 s nach dem Start. Am Ende: `returning` ca. 16 s nach dem Protokollende, das
   Protokoll erscheint kurz nach `returning`, `docked` ca. 2 min später.
4. **Ergebnis ohne Zeitbezug und nicht dauerhaft.** Ein Ergebnis („Abgeschlossen“/„Abgebrochen“) verrät
   nicht, von wann es ist. Nach einem Neuladen der Oberfläche oder auf einem anderen Gerät ist es im
   Zustand `docked` in der Regel ganz verschwunden: Der Verlauf wird nur ab kurz vor der letzten
   Zustandsänderung des Roboters gelesen, der Laufbeginn liegt dann davor (Ist-Stand laut Code; AC-67,
   AC-71 und AC-81 ließen diesen Fall bisher offen).
5. **Liste schwer zu überblicken.** Bei vielen Räumen muss man den laufenden Raum in der festen
   Raumlisten-Reihenfolge suchen.

*Entscheidungen und Erfolgskriterien (Nutzerentscheidung 2026-12-23)*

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

*Übersicht: Ändert sich / Bleibt / Neu*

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
| **Bleibt** | AC-62 bis AC-66, AC-70, AC-73, AC-75, AC-78, AC-79, AC-82 bis AC-84, AC-86, AC-87, AC-141 bis AC-144 | inhaltlich unverändert; Verweise auf AC-69/AC-77 lesen sich mit der neuen Fassung |
| **Entfällt** | – | kein AC entfällt vollständig |

Außerdem zurückgenommen bzw. neu gefasst: die Anzeige-Entscheidung v0.3.1 „Gruppierung nach Status
verworfen“ (zurückgenommen, siehe AC-150), der Randfall „Dock steht in einem Planraum … ist ab Laufbeginn
‚läuft‘“ und die Aussage in den nicht-funktionalen Anforderungen „ab v0.3.1 gibt es während eines Laufs
keinen Zeitgeber mehr“ (siehe Hinweis zur Zeitregel).

*Hinweis: Wiedereinführung einer Zeitregel*

v0.3.1 hat die 60-s-Durchfahrtsregel bewusst entfernt, weil „Aktueller Raum“ nur eine Stichprobe ist. Die
Vorwert-Frist führt **wieder eine Zeitregel** ein, aber eng begrenzt:

- Sie gilt nur für den Vorwert, nur einmal je Lauf und nur, solange noch keine echte Raummeldung kam.
  Raumwechsel während des Laufs bleiben ohne Mindestdauer (AC-73 unverändert).
- Sie braucht, anders als bisher, einen Zeitgeber in der Karte (höchstens einer je Lauf, nur bis zum
  Fristende oder zur ersten echten Meldung).
- Sie beruht auf dem am Referenzgerät gemessenen Takt (34–42 s). Andere Geräte oder Integrationsversionen
  können anders takten; der Wert ist deshalb eine benannte Konstante.

*Konstanten zur Abnahme am Gerät:* Vorwert-Frist **85 s** (reine Zeit im Zustand `cleaning` ab Laufbeginn;
2 Zyklen à max. ca. 42 s, aufgerundet) und Startfrist **90 s** (länger als die beobachteten ca. 30 s bis
zur Raumreinigung) sind **[Festgelegt]**, nicht vom Nutzer ausdrücklich bestätigt. Beide werden in der
Abnahme am Gerät bestätigt bzw. angepasst.

*Begriffe (ergänzen bzw. ersetzen die Begriffe der Auftragsanzeige)*

**Raumlisten-Reihenfolge** = Reihenfolge der Räume in der Raumliste der ausgewählten Karte (wie die
Raum-Chips; beim Referenzgerät aufsteigende Segment-ID). Eine Auswahlreihenfolge gibt es seit v0.3.1 nicht
(die Auswahl ist eine Menge). **Anzeigereihenfolge** (geändert) = Reihenfolge der Zeilen nach AC-150.
**Vorwert** = Wert von „Aktueller Raum“ zum Laufbeginn. **Vorwert-Frist** = 85 s Zeit im Zustand
`cleaning` ab Laufbeginn (AC-164, AC-165). **Echte Raummeldung** = (a) ein Raumwert nach dem Laufbeginn,
der sich vom Vorwert bzw. vom zuletzt gemeldeten Raumwert unterscheidet, oder (b) der Vorwert selbst, wenn
die Vorwert-Frist abläuft, ohne dass sich der Wert geändert hat (AC-146). **Wartezustand** = Lauf aktiv,
noch keine echte Raummeldung. **Ergebnis** = Anzeige eines beendeten Laufs („Abgeschlossen“,
„Abgebrochen“ oder „Lauf beendet“). **Endzeit** = Wert des Sensors „Letztes Reinigungsende“.

*Neue AC: Laufwechsel*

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

*Neue AC: Vorwert und Vorwert-Frist*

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
  Zustand `cleaning` seit dem Laufbeginn aus dem Verlauf an und wertet X zum selben Zeitpunkt wie eine
  Karte, die den Lauf von Anfang an verfolgt hat; ist die Frist beim Öffnen bereits abgelaufen, gilt X als
  zum Fristende gemeldet (gleiche Status wie live).
- **AC-147 (Wartezustand):** Given ein Lauf ist aktiv und es gab noch keine echte Raummeldung, When die
  Auftragsanzeige angezeigt wird, Then erscheint der Hinweis „Roboter startet …“ (en: „Robot is starting
  …“; Feinschliff ui-designer); mit Plan stehen alle Planräume als „offen“ mit „0 von n erledigt“; ohne
  Plan erscheinen zusätzlich „Auftrag nicht bekannt“ und keine Raumliste. Es gibt keine Zeile „unterwegs“
  und keinen aktiven Raum. Der Wartezustand endet mit der ersten echten Raummeldung (einschließlich
  Fristablauf, AC-164) oder mit dem Laufende (dann gilt das Ergebnis nach AC-76 bzw. AC-153). Pause im
  Wartezustand beendet ihn nicht (AC-165). Der Wartezustand selbst wird nicht per Live-Region angesagt;
  die erste echte Raummeldung wird nach AC-87 angesagt.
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

*Neue AC: Sortierung der Auftragsliste*

- **AC-150:** Given eine Auftragsliste mit Zeilen (Lauf oder Ergebnis mit Plan), When sie angezeigt wird,
  Then stehen zuerst die Zeile mit „läuft“ (höchstens eine), dann alle „offen“-Zeilen, dann alle
  „erledigt“-Zeilen; innerhalb jeder Gruppe in Raumlisten-Reihenfolge. Beispiel Raumliste A, B, C, D, Plan
  A, B, D: B läuft, A erledigt, D offen → B, D, A. Wechselt B zu „erledigt“ und D zu „läuft“ → D, A, B.
- **AC-151:** Given zwei Karten zeigen denselben Lauf mit Helferinhalten in unterschiedlicher
  ID-Reihenfolge (AC-143) oder auf verschiedenen Geräten (AC-67), When sie angezeigt werden, Then ist die
  Zeilenreihenfolge identisch. Die Sortierung erzeugt weder Nummern noch Texte wie „zuerst“, „als
  Nächstes“ oder „danach“ (AC-144 gilt).
- **AC-152:** Given eine Zeile wechselt durch einen Statuswechsel ihre Position, When ein Screenreader die
  Liste liest, Then entspricht die Reihenfolge im DOM der sichtbaren Reihenfolge (keine rein visuelle
  Umordnung); angesagt wird weiterhin nur der Wechsel des aktiven Raums (AC-87), nicht die Umordnung und
  nicht jeder einzelne Statuswechsel; liegt der Fokus in der Auftragsanzeige, geht er durch die Umordnung
  nicht verloren. Ist die Umordnung animiert, dauert sie höchstens ca. 300 ms und entfällt bei
  `prefers-reduced-motion: reduce` (Zeilen stehen sofort an der neuen Position).

*Neue AC: Ende ohne Plan und Ergebnis*

- **AC-153:** Given ein Lauf ohne zugeordneten Plan (Rückfall), When er über `returning` → `docked` endet,
  Then lautet das Ergebnis „Lauf beendet“ (en: „Run ended“), mit dem Hinweis „Auftrag nicht bekannt“, ohne
  Raumliste und nie „Abgeschlossen“. When er anders endet (Stopp mit `idle`, `paused` → `docked`,
  `paused` → `idle`, `docked` ohne vorheriges `returning`), Then lautet es „Abgebrochen“ wie bei AC-76.
  Gerätetest-Szenario (Problem 1): 43-s-Lauf ohne Plan, Ende über `returning` → `docked` → „Lauf
  beendet“, keine Zeile „erledigt“. Das Ergebnis ist zusätzlich zur Farbe durch Text und Symbol
  unterscheidbar (Symbol neutral, nicht das Häkchen von „Abgeschlossen“).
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
    Kennzeichnung „Abgeschlossen“ bzw. „Abgebrochen“; Vorwert-Frist nach AC-165; Endzeit nach
    AC-158/AC-159). Es gibt keine feste Zeitgrenze: Das gilt unabhängig vom Alter des Plans.
  - **Plan im Helfer, Verlauf nicht lesbar oder unvollständig** (z. B. Recorder-Aufbewahrung kürzer als
    das Planalter, Entitäten vom Recorder ausgeschlossen): Es gilt der bestehende Rückfall nach AC-80,
    also wird kein Plan zugeordnet; da Laufbeginn und Laufende nicht feststellbar sind, erscheint im
    Zustand `docked`/`idle` keine Auftragsanzeige (AC-81), keine Fehlermeldung.
  - **Kein Plan im Helfer** (leer, ungültig, nicht konfiguriert, andere Karte) **oder der Plan gehört
    nicht zum letzten Lauf** (z. B. danach ein Fremdstart): keine Auftragsanzeige (AC-81), keine
    Fehlermeldung, kein Ergebnis eines älteren Laufs.
  - Während des Ladens erscheint kein Ergebnis eines anderen Laufs und keine Fehlermeldung.
  - Prüfbeispiele: Lauf mit Plan Bad, Küche, Start 19:33:30, `docked` 19:44; Neuladen am nächsten Tag um
    08:00 im Zustand `docked` → dasselbe Ergebnis wie live. Danach Fremdstart per App mit Ende 09:30,
    Helfer unverändert; Neuladen um 10:00 → keine Auftragsanzeige.

*Neue AC: Endzeit („Letztes Reinigungsende“)*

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
  Einstellungen des HA-Nutzerprofils (wie die HA-Oberfläche selbst). Die Angabe ist absolut; es gibt keine
  relative Angabe und keine laufende Aktualisierung. Sie ist reiner Text (kein neues interaktives
  Element), erfüllt WCAG AA in Hell und Dunkel und wird von Screenreadern zusammen mit dem Ergebnis
  gelesen (z. B. „Abgeschlossen, beendet am 23. Dezember um 19:42“).
- **AC-159:** Given ein beendeter Lauf mit Laufbeginn B, When die Endzeit E früher als B ist (Wert eines
  früheren Laufs, Sensor noch nicht aktualisiert), Then erscheint keine Endzeit; When der Sensor danach
  einen Wert E ≥ B meldet, Then erscheint sie ohne weitere Nutzeraktion. Beispiel: Laufbeginn 19:33:30,
  Sensor zeigt beim Andocken noch 18:28 → keine Zeile; nach Aktualisierung auf 19:42 → „Beendet am 23.12.
  um 19:42“. Ist B unbekannt (z. B. Verlauf nicht abrufbar und Laufbeginn nicht live beobachtet),
  erscheint keine Endzeit. Nach Neuladen (AC-155) gilt dieselbe Regel mit dem aus dem Verlauf bestimmten B.
- **AC-160:** Given die Rolle „Letztes Reinigungsende“ ist nicht zugeordnet, die Entität fehlt, ihr
  Zustand ist `unavailable` oder `unknown`, oder der Wert ist kein Zeitstempel mit Zeitzonenangabe (z. B.
  `2026-12-23T19:42:00` ohne Versatz, leerer Text, beliebiger Text), When ein Ergebnis angezeigt wird,
  Then entfällt die Endzeit ohne Fehlermeldung und ohne Platzhalter („–“, „unknown“); das Ergebnis selbst
  bleibt unverändert sichtbar.
- **AC-161:** Given ein Lauf ist aktiv (einschließlich Wartezustand und Pause) oder das startende Gerät
  zeigt den Wartezustand nach AC-166, When die Karte angezeigt wird, Then erscheint keine Endzeit, auch
  wenn der Sensor einen Wert hat.
- **AC-162:** Given ein Ergebnis mit Endzeit in der kleinsten Kartengröße (AC-85), When der Platz nicht für
  beide reicht, Then hat die Ergebnis-Kennzeichnung Vorrang; die Endzeit darf entfallen oder umbrechen,
  ohne horizontales Scrollen und ohne abgeschnittene Wörter.

*Anzeige-Entscheidungen, Texte und Annahmen v0.3.2*

- Wartezustand: ruhiger Hinweis mit neutralem Symbol im Kopf der Auftragsanzeige, keine blinkende
  Animation; Zeilen „offen“ wie gewohnt. Ergebnis „Lauf beendet“: neue neutrale Pille neben
  „Abgeschlossen“/„Abgebrochen“, eigenes Symbol. Endzeit: sekundäre Textzeile bzw. Ergänzung beim
  Ergebnis, Systemschrift, sekundäre Textfarbe aus dem HA-Theme; Platzierung entscheidet der ui-designer
  (Kopfbereich unter den Pillen oder Zusammenfassung). Sortierung: Umordnung optional kurz animiert
  (AC-152), sonst sofort. ui-designer nötig für: Wortlaut und Symbol von „Roboter startet …“ und „Lauf
  beendet“, Platzierung der Endzeit in schmal/breit/kleinster Größe, Animation der Umordnung, Nachtrag zur
  Gestaltungsvorgabe; Sichtprüfung Hell/Dunkel.
- Texte (i18n): neu Wartezustand „Roboter startet …“ / „Robot is starting …“; neu Ergebnis ohne Plan
  „Lauf beendet“ / „Run ended“; neu Endzeit „Beendet am {date} um {time}“ / „Ended on {date} at {time}“;
  neu Editor-Rolle „Letztes Reinigungsende“ / „Last clean end“; entfällt `job_done_unknown`; bleiben
  `job_done_label`, `job_aborted_label`, `job_plan_unknown`, `job_passing`, `job_active_announce`,
  `job_status_*`, `job_progress`. Schlüssel sind Vorschläge.
- **Rücknahme:** Anzeige-Entscheidung v0.3.1 „Gruppierung nach Status verworfen“ wird durch
  Nutzerentscheidung 2026-12-23 ersetzt (AC-150).
- **Annahme:** Die Core-Integration stellt „Letztes Reinigungsende“ als Sensor des Geräts mit Gerätklasse
  Zeitstempel und einem eindeutigen Erkennungsmerkmal bereit (Referenz
  `sensor.robert_letztes_reinigungsende`); das genaue Merkmal prüft der architect am Referenzgerät. Werte
  stehen in HA als Zeitstempel mit Zeitzone (UTC).
- **Annahme:** Uhr des Geräts (Endzeit) und Serveruhr (Laufbeginn) weichen um deutlich weniger als die
  kürzeste Laufdauer voneinander ab; deshalb keine Toleranz in AC-159.
- **Annahme:** Ein unveränderter Sensorwert erzeugt in HA keinen erkennbaren neuen Eintrag; deshalb
  ersetzt die Vorwert-Frist das „erneute Melden“ desselben Werts.
- **Annahme:** Im Zustand `docked`/`idle` zeigt die Karte während des Ladens (AC-155) keinen Platzhalter
  (sonst stünde auf jeder ruhenden Karte kurz ein leerer Platzhalter); das Ergebnis erscheint nach dem
  Laden mit einmaligem Layoutwechsel. Zur Bestätigung durch den ui-designer.
- **[Festgelegt]** Ist „Aktueller Raum“ bei Fristablauf `unavailable`, zählt der Vorwert als letzter
  bekannter Raum.
- **Risiko:** Ein sehr alter Plan (Wochen) führt zu einem größeren Verlaufsabruf beim Laden; begrenzt
  durch „nur Zustandswechsel, ohne Attribute“ und die Recorder-Aufbewahrung (Standard 10 Tage).
- **Bekannte Grenzen (README):** Vorwert-Planraum bei verspäteter erster Sensoraktualisierung (> 85 s);
  Karte ohne Verlauf mitten im Lauf geöffnet (AC-149); Endzeit fehlt, solange das Gerät sie nicht
  aktualisiert; Lauf ohne Plan nach Neuladen nicht mehr sichtbar; Ergebnis nach Neuladen nur, solange der
  Verlauf bis zum Planstart reicht.
- **Backlog (nicht v0.3.2):** Spike „Reihenfolge aus der App lesen“ (aus v0.3.1); Aufräumen der
  Zeitversatz-Korrektur (siehe Backlog, Aufräumarbeit); ggf. Auswertung des Reinigungsprotokolls
  (`complete`/`finish_reason`), falls die Integration es künftig als Entität bereitstellt (würde „Lauf
  beendet“ und die Grenzen von AC-76 schärfen).
- **Inkrement-Vorschlag (nicht normativ, Anhang des Entwurfs):** 16a Reducer (Vorwert, Frist,
  Wartezustand, Rückfall, „Lauf beendet“) → 16b Controller (Frist-Zeitgeber, Ergebnis nach Neuladen) →
  16c Karte: Startfrist (AC-166) → 16d Rolle und Config „Letztes Reinigungsende“ → 16e UI (Wartehinweis,
  Sortierung, Pille, Endzeit; ui-designer) → 16f E2E, README, Version 0.3.2, Spec-/ADR-Nachträge.
  Abnahme des letzten Inkrements mit `opus`. Lösungsentscheidungen trifft der architect (ADR-0006-Nachtrag
  v0.3.2).

### Änderungen v0.4.3: Reinigungsmodus am Auftrag und letzter Auftrag zuverlässig (Nutzerentscheidungen 2027-01-02)

Grundlage: die Änderungs-Specs `docs/specs/roborock-card-v0.4.3-laufmodus-entwurf.md` (Teil A, AC-288 bis
AC-316; OP-1 bis OP-6 vom Nutzer entschieden) und `docs/specs/roborock-card-v0.4.x-letzter-auftrag-entwurf.md`
(Teil B, AC-317 bis AC-348; F-1 bis F-5, A-4, E-5, S-1, S-2 entschieden; K-8, K-9 und die Vorschläge zu AC-323,
AC-325, AC-329, AC-335, AC-336, AC-338, AC-346 bis AC-348 vom Nutzer nicht widersprochen und damit übernommen).
Architektur: ADR 0009 (Laufmodus) und ADR 0010 (letzter Auftrag), jeweils mit Nachträgen zu den Gerätetests G-5
und G-6. Beide Teile bilden gemeinsam das Release v0.4.3. Die Akzeptanzkriterien sind inhaltlich aus den
Entwürfen übernommen; angepasst sind nur Kennzeichnungen und durch ADRs entschiedene Offen-Hinweise.

*Hinweis zum Bezug:* AC-167 bis AC-287 (v0.3.3 bis v0.4.2) stehen noch in den Änderungs-Specs
`docs/specs/roborock-card-v0.3.3-entwurf.md`, `…-v0.4.0-entwurf.md`, `…-v0.4.1-entwurf.md` und
`…-v0.4.2-entwurf.md`. Verweise wie AC-177, AC-178, AC-206, AC-224, AC-226, AC-243 bis AC-250, AC-269 und AC-271
beziehen sich auf diese Entwürfe.

Kennzeichnung in diesem Abschnitt:

- **[Verbindlich]** = Entscheidung des Nutzers (2027-01-02).
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird; nicht
  ausdrücklich bestätigt (siehe „Offene Punkte / Annahmen“).
- **[Übernommen]** = Vorschlag des Entwurfs bzw. vom Hauptgespräch gesetzter Standard, dem der Nutzer nicht
  widersprochen hat.
- **[Annahme]** = vom Nutzer als Annahme akzeptiert. **[Grenze]** = bekannte, bewusst hingenommene Einschränkung.
- **[Entschieden ADR …]** = ehemals offener Hinweis des Entwurfs, durch das genannte ADR entschieden.
- **[am Gerät nicht geprüft: …]** = gilt, ist aber für den genannten Fall durch G-5 nicht am Referenzgerät belegt.
- **[Gate G-6, offen: …]** = gilt; der genannte Teil des Gerätetests G-6 steht noch aus. Fällt er anders aus,
  wird das AC nachgezogen.

**Stand der Gerätetests (Referenzgerät S8 MaxV Ultra, eine Firmware):**

- **G-5 (ADR 0009, Nachträge):** belegt für eigene Raumstarts (Läufe 1 bis 3, auch Modus `mop` mit
  Zwischenwäsche) und für einen Start aus der App mit Saugen (Lauf 4): Die Teilwerte stehen vor dem Laufbeginn
  an, Verzögerung 0 s; der Rücksprung der Werte nach dem Lauf kommt zu wechselnden Zeitpunkten und ändert die
  Zeile wegen des Einfrierens beim Laufbeginn nicht; `fan_speed` steht im HA-Verlauf; der Registry-Schlüssel
  `mop_mode` stimmt. **Am Gerät nicht geprüft:** Ganz-Haus-Start (G-5 b), Start aus der App mit Wischen bzw.
  Zwischenwäsche, in der App abweichend gewählte Saugstärke, raumindividuelle Modi der App.
- **G-6 (ADR 0010, Nachtrag):** belegt: Zwischenwäschen (225 s und 228 s, Fenster 360 s bleibt), Vorwäsche
  (Laufbeginn 152 s nach dem Plan-Zeitpunkt), Statuswerte an der Station (`washing_the_mop`, `emptying_the_bin`,
  `charging`), `segment_cleaning` beim Weiterreinigen, `returning_home` nur bei der letzten Rückfahrt.
  **Offen:** Nachladen mitten im Lauf (e, h), „Zum Dock“ aus App bzw. Karte und Stopp (f, i), Neuladen und
  zweites Gerät einschließlich Versatz zwischen Vacuum- und Statusmeldung bzw. zwischen Geräten (c, d, j),
  Endzeit gegenüber „Letztes Reinigungsende“ (g).

#### Teil A: Reinigungsmodus am Auftrag (AC-288 bis AC-316)

*Problem:* Am Reinigungsauftrag sieht man nur, welche Räume dran sind und welchen Status sie haben, nicht womit
gereinigt wird oder wurde (Modus, Saugstärke, Wisch-Modus, Wisch-Intensität). Nach dem Lauf lässt sich das auch am
Gerät nicht mehr ablesen, weil das Select „Reinigungsmodus“ zurückspringt (G-2) und der Einstellungsbereich den
Modus für den **nächsten** Start zeigt.

*Ziele [Verbindlich]:* Eine zusätzliche Textzeile im Auftragskopf zeigt den Reinigungsmodus des Laufs mit
Saugstärke, Wisch-Modus und Wisch-Intensität, ohne Wiederholungen (Beispiel „Saugen und Wischen · Saugstärke
Ausgewogen · Wischen Standard, Intensiv“). Sie ist genau so lange sichtbar wie der Auftrag (während des Laufs und
im Ergebnis bis zum nächsten Laufbeginn), auch bei Läufen von außen (aus den Gerätewerten). Der Kopf wird um diese
eine Zeile höher; Platzhalter und fertige Ansicht sind gleich hoch. In der Kompaktklasse erscheint die Zeile
nicht. Sie ist in Editor und YAML abschaltbar; ausgeschaltet entspricht das Layout v0.4.2. Messbar: Eine nach dem
Laufende neu geladene Kopie zeigt dieselbe Zeile wie eine Kopie, die den Lauf live verfolgt hat.

*Festlegungen:*

| Bereich | Festlegung |
|---|---|
| **Laufmodus** (Begriff) | Vier Teilwerte eines Laufs: Reinigungsmodus (Select „Reinigungsmodus“), Saugstärke (Vacuum-Attribut `fan_speed`), Wisch-Modus (Select „Wisch-Modus“, neue Rolle) und Wisch-Intensität (Select „Wisch-Intensität“). **[Verbindlich, OP-2]** Es gelten die Werte beim **Laufbeginn** (Übergang `docked`/`idle` → `cleaning`, AC-142). Spätere Änderungen im Lauf ändern die Zeile nicht. |
| **Herkunft [Entschieden ADR 0009, Entscheidung 1: Option A]** | Gerätewerte: Die Teilwerte kommen aus den Zuständen der Entitäten zum Laufbeginn (letzter gemeldeter Wert bis einschließlich Laufbeginn; Einschwingzeit 0 s, durch G-5 d belegt). Nach Laufende bzw. Neuladen werden sie aus dem HA-Verlauf dieser Entitäten rekonstruiert. Der Auftrags-Helfer bleibt im Format 1; ein Format 2 gibt es nicht (AC-300 gegenstandslos). Ist ein Teilwert zum Laufbeginn nicht ermittelbar, wird er nicht durch einen älteren Wert ersetzt (AC-291). |
| Reinigungsmodus | Select „Reinigungsmodus“ (Rolle vorhanden). Optionen am Referenzgerät: `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`. |
| Saugstärke | `fan_speed` (vorhanden). Bezeichnungen aus v0.4.0, Tabelle „Bezeichnungen der Stärken“. |
| Wisch-Intensität | Rolle vorhanden (v0.4.0). Bezeichnungen aus v0.4.0. |
| Wisch-Modus (neu) | Select des Geräts. Optionen am Referenzgerät laut G-4 (d): `standard, deep, deep_plus, fast, smart_mode, custom`. Nur gelesen. Erkennung über das Gerät wie bei den übrigen Rollen (Registry-Schlüssel `mop_mode`, G-5 f), überschreibbar unter der Rolle `mop_mode` im Schlüssel `entities` bzw. im Editorfeld „Wisch-Modus“ (beschränkt auf `select`). |
| Bezeichnungen Wisch-Modus **[Festgelegt]** | de/en: `standard` Standard/Standard, `deep` Tief/Deep, `deep_plus` Tief+/Deep+, `fast` Schnell/Fast, `smart_mode` Smart/Smart, `custom` Benutzerdefiniert/Custom. Jeder andere Wert erscheint als lesbar aufbereiteter Rohwert (wie AC-45). |
| Bezeichnungen Reinigungsmodus **[Verbindlich, OP-1]** | Aus v0.4.0: `vacuum` Nur Saugen, `vac_and_mop` Saugen und Wischen, `mop` Nur Wischen, `custom` Benutzerdefiniert, `smart_mode` Smart (de; en laut bestehender Tabelle der Karte). Unbekannte Optionen erscheinen als Rohwert. |
| Teilwerte je Modus **[Festgelegt]** | Analog zur Tabelle „Zuordnung Modus → sichtbare Auswahlen“ (AC-206): `vacuum` nur Saugstärke; `mop` nur Wisch-Modus und Wisch-Intensität; `vac_and_mop` und jede unbekannte Option alle drei. `custom` und `smart_mode` haben keine Teilwerte (OP-3), weil sie am Gerät nicht einstellbar sind (G-4 e). |
| Aufbau der Zeile **[Verbindlich, OP-1]** | `<Modus> · Saugstärke <Saugstärke> · Wischen <Wisch-Modus>, <Wisch-Intensität>` (en: `<Mode> · Suction <…> · Mop <…>, <…>`). Fehlende Teile entfallen samt Trenner. Die Präfixe verhindern Verwechslungen, weil es „Standard“ als Wisch-Modus und als Wisch-Intensität gibt. Die Feinform legt der ui-designer fest. |
| Kompaktklasse **[Verbindlich, OP-4; Schwelle Festgelegt]** | Bestehende Schwelle der Karte: Container- bzw. Spaltenbreite **unter 320 px** (Kompaktklasse, AC-85). Ab 320 px gilt die normale Darstellung. |
| Schalt-Option **`show_job_mode`** **[Entschieden ADR 0009, Entscheidung 2; Standardwert OP-6 C]** | Wahrheitswert auf oberster Ebene der Konfiguration. Fehlt er, gilt **aus**; die Vorschlagskonfiguration einer neu hinzugefügten Karte enthält ihn **eingeschaltet**. Editor: Schalter „Reinigungsmodus am Auftrag anzeigen“ / „Show cleaning mode on job“ im Aufklapper „Layout“ direkt unter den Bereichs-Schaltern, nur sichtbar, solange der Bereich „Auftrag“ sichtbar ist. Wirkt nur auf die Anzeige der eigenen Kopie. |
| Offline / nicht verfügbar | Die Karte speichert nichts selbst zwischen: kein Browserspeicher, kein zusätzlicher Helfer. |

Die Nummern setzen die bisherigen fort (zuletzt AC-287). „Auftrag angezeigt“ heißt: Der Auftragsbereich zeigt
einen Lauf in der Phase `running`, `paused`, `completed`, `aborted` oder `ended`. AC-288 bis AC-306 gelten bei
eingeschalteter Option (AC-310) und ab 320 px Container- bzw. Spaltenbreite (AC-307).

*Inhalt der Zeile*

- **AC-288 [Verbindlich]:** Given ein aktiver Lauf (`running`) mit dem Laufmodus `vac_and_mop`, Saugstärke
  `balanced`, Wisch-Modus `standard` und Wisch-Intensität `intense`. When der Auftrag angezeigt wird, Then steht
  im Auftragskopf genau eine Zeile „Saugen und Wischen · Saugstärke Ausgewogen · Wischen Standard, Intensiv“,
  unterhalb von Titel und Pillen und oberhalb der Raumzeilen. Die Zeile enthält keine Wiederholungen.
- **AC-289 [Festgelegt]:** Given der Laufmodus ist `vacuum`. When der Auftrag angezeigt wird, Then enthält die
  Zeile nur Modus und Saugstärke, z. B. „Nur Saugen · Saugstärke Turbo“. Given der Laufmodus ist `mop`, Then
  enthält sie nur Modus, Wisch-Modus und Wisch-Intensität, z. B. „Nur Wischen · Wischen Tief, Mild“. Given eine
  der Karte unbekannte Modus-Option, Then erscheint der Modus als Rohwert, gefolgt von allen verfügbaren
  Teilwerten.
- **AC-290 [Verbindlich, OP-3]:** Given der Laufmodus ist `custom` oder `smart_mode`. When der Auftrag angezeigt
  wird, Then enthält die Zeile nur die Modusbezeichnung („Benutzerdefiniert“ bzw. „Smart“), ohne Teilwerte.
- **AC-291 [Festgelegt]:** Given ein Teilwert ist für den Lauf nicht ermittelbar (Entität fehlt, war
  `unavailable` oder `unknown`, Wert leer). When der Auftrag angezeigt wird, Then entfällt nur dieser Teil samt
  Trenner. Ein unbekannter Wert erscheint lesbar aufbereitet als Rohwert. Ist der Modus nicht ermittelbar,
  beginnt die Zeile mit dem ersten ermittelbaren Teilwert, und alle Teilwerte gelten als relevant. Ist kein
  Teilwert ermittelbar, fehlt die Zeile ganz, ohne Leerfläche und ohne Fehlermeldung.

*Zeitlicher Bezug*

- **AC-292 [Verbindlich, OP-2]:** Given ein Lauf begann mit Saugstärke `balanced`. When die Saugstärke während
  des Laufs geändert wird (in der Karte, in der App oder per Automation), Then zeigt die Zeile weiterhin
  „Saugstärke Ausgewogen“. Dasselbe gilt für die übrigen Teilwerte.
- **AC-293 [Verbindlich]:** Given ein Lauf mit dem Laufmodus `mop` ist beendet (`completed`, `aborted` oder
  `ended`), seither hat kein neuer Lauf begonnen, und das Select „Reinigungsmodus“ steht inzwischen auf
  `vac_and_mop` (G-2). When der Auftrag angezeigt wird, Then zeigt die Zeile den Laufmodus des beendeten Laufs
  („Nur Wischen …“), nicht die aktuellen Gerätewerte.
- **AC-294 [Verbindlich; `starting` nach OP-3]:** Given das Ergebnis eines Laufs mit dem Laufmodus A wird
  angezeigt. When ein neuer Lauf mit dem Laufmodus B beginnt, Then zeigt die Zeile B, und A erscheint zu keinem
  Zeitpunkt des neuen Laufs. In der Phase `starting` (eigener Start, Lauf noch nicht begonnen) zeigt der Kopf
  keine Zeile des vorherigen Laufs.

*Herkunft und Geräte*

- **AC-295 [Verbindlich; G-5 am Gerät belegt für den App-Start mit Saugen; am Gerät nicht geprüft:
  Ganz-Haus-Start, App-Start mit Wischen bzw. Zwischenwäsche, in der App abweichend gewählte Saugstärke]:**
  Given ein von außen gestarteter Lauf (kein Plan, Rückfall nach AC-78). When der Auftrag angezeigt wird, Then
  zeigt die Zeile den Laufmodus aus den Gerätewerten beim Laufbeginn, nach denselben Regeln wie AC-288 bis
  AC-291.
- **AC-296 [Verbindlich]:** Given ein aktiver Lauf. When die Oberfläche neu geladen oder die Karte auf einem
  anderen Gerät geöffnet wird, Then zeigt die Zeile nach Abschluss des Ladens denselben Text wie eine Kopie, die
  den Lauf seit Laufbeginn live verfolgt (analog AC-67, AC-271).
- **AC-297 [Verbindlich; stützt sich auf AC-333 und AC-347 aus Teil B]:** Given ein beendeter Lauf, dessen
  Ergebnis nach Neuladen bzw. auf einem anderen Gerät nach AC-155 angezeigt wird. When der Auftrag angezeigt
  wird, Then zeigt die Zeile denselben Text wie eine Kopie, die den Lauf live verfolgt hat.
- **AC-298 [Verbindlich]:** Given der Auftragsbereich zeigt keinen Auftrag: Phase `none`, ausgeblendetes
  Ergebnis nach AC-155 oder Bereich „Auftrag“ in der Konfiguration ausgeblendet. When die Karte dargestellt
  wird, Then erscheint die Zeile nirgends in der Karte. Die Zeile ist genau dann sichtbar, wenn ein Auftrag
  angezeigt wird, die Option eingeschaltet ist, die Breite nicht in der Kompaktklasse liegt und AC-291 einen
  Inhalt ergibt.
- **AC-299 [Festgelegt]:** Given ein angezeigter Auftrag, und Vacuum, Raum oder Helfer werden `unavailable`
  (Zustand „nicht aktuell“, AC-83). When der Auftrag angezeigt wird, Then bleibt die Zeile mit dem zuletzt
  ermittelten Laufmodus stehen. Die bestehende Kennzeichnung „nicht aktuell“ gilt auch für sie; eine eigene
  Kennzeichnung gibt es nicht.
- **AC-300 [gegenstandslos, Entschieden ADR 0009: Option A, der Helfer bleibt im Format 1]:** Given ein Helfer
  im Format 1 (ältere Karte) oder eine ältere Karte (v0.3.3 bis v0.4.2), die einen Helfer im neuen Format liest.
  When der Auftrag angezeigt wird, Then zeigt die neue Karte den Plan weiter korrekt an, und die Zeile folgt
  AC-295 bzw. AC-291. Die ältere Karte zeigt den Rückfall ohne Plan und stürzt nicht ab. Jede zulässige
  Raumauswahl, die in Format 1 passte, passt auch mit Laufmodus in den Helfer; andernfalls gilt der bestehende
  Hinweis „Helfer zu kurz“.

*Darstellung und Barrierefreiheit*

- **AC-301 [Verbindlich]:** Given der Auftragsbereich lädt (Verlauf bzw. Laufmodus noch nicht ermittelt), und
  die fertige Ansicht enthält eine Zeile. When von Platzhalter zu fertiger Ansicht gewechselt wird, Then sind
  beide bei 320 px, 600 px und 1000 px Containerbreite gleich hoch. Der Platzhalter reserviert die Zeile.
- **AC-302 [Festgelegt]:** Given die Zeile hat den längsten Inhalt nach AC-288 (de und en). When die Karte bei
  320 px, 600 px und 1000 px Containerbreite dargestellt wird, Then ist der Text vollständig lesbar, ohne
  Abschneiden, Auslassungspunkte oder waagerechtes Scrollen; bei Platzmangel bricht er um. Reihenfolge, Lage
  und Größe der übrigen Elemente ändern sich nicht, nur der Auftragskopf bekommt die zusätzliche Zeile. Das ist
  die einzige zulässige Abweichung von AC-243, und sie gilt nur bei eingeschalteter Option.
- **AC-303 [Festgelegt]:** Given die Zeile wird angezeigt. When ein Screenreader den Auftragsbereich liest,
  Then ist sie als Teil der Auftragsregion mit ausgeschriebenen Bezeichnungen vorlesbar („Reinigungsmodus:
  Saugen und Wischen, Saugstärke: Ausgewogen, Wisch-Modus: Standard, Wisch-Intensität: Intensiv“). Sie ist nicht
  fokussierbar, keine Live-Region und löst keine Ansage aus. Der Textkontrast beträgt in Hell und Dunkel
  mindestens 4,5:1.
- **AC-304 [Verbindlich]:** Given die Oberflächensprache ist Englisch. When die Zeile angezeigt wird, Then
  sind alle Bezeichnungen und Präfixe englisch, z. B. „Vacuum and mop · Suction Balanced · Mop Standard,
  Intense“.

*Rolle Wisch-Modus*

- **AC-305 [Festgelegt]:** Given das Gerät hat ein Select „Wisch-Modus“. When die Karte ohne Überschreibung
  geladen wird, Then wird es als Rolle Wisch-Modus erkannt. Given eine Überschreibung unter `entities.mop_mode`
  bzw. im Editorfeld „Wisch-Modus“ mit einer `select`-Entität, Then gilt diese. Given eine Überschreibung, die
  keine `select`-Entität ist, Then nennt eine verständliche Fehlermeldung das Feld und den erwarteten Typ.
- **AC-306 [Festgelegt]:** Given es gibt weder ein erkanntes noch ein konfiguriertes Select „Wisch-Modus“. When
  der Auftrag angezeigt wird, Then entfällt nur der Teil Wisch-Modus (Beispiel „Wischen Intensiv“), und es
  erscheint keine Fehlermeldung.

*Kompaktklasse (OP-4, entschieden)*

- **AC-307 [Verbindlich, Schwelle Festgelegt]:** Given ein Auftrag wird angezeigt, und die Option ist
  eingeschaltet. When die Karte bei einer Container- bzw. Spaltenbreite unter 320 px dargestellt wird
  (Kompaktklasse, AC-85; geprüft z. B. bei 319 px und 240 px), Then erscheint die Zeile nicht, und weder
  Auftragskopf noch Platzhalter reservieren Höhe für sie. Bei 320 px gelten AC-288 bis AC-302. Wechselt die
  Breite über die Schwelle (z. B. beim Drehen des Tablets), erscheint bzw. verschwindet die Zeile ohne
  Neuladen.

*Schalt-Option `show_job_mode`*

- **AC-308 [Verbindlich, Darstellung Festgelegt; Ort Entschieden ADR 0009, Entscheidung 2]:** Given der Editor.
  When der Nutzer ihn öffnet, Then gibt es einen beschrifteten Schalter „Reinigungsmodus am Auftrag anzeigen“
  (en: „Show cleaning mode on job“). Sein Zustand entspricht der Konfiguration bzw. dem Standardwert (OP-6 C:
  fehlt = aus). Ort: im Aufklapper „Layout“ direkt unter den Bereichs-Schaltern, beim Schalter des Bereichs
  „Auftrag“ (AC-248).
- **AC-309 [Verbindlich]:** Given die Option ist ausgeschaltet. When ein Auftrag in beliebiger Phase und bei
  beliebiger Breite angezeigt wird oder der Auftragsbereich lädt, Then erscheint die Zeile nicht, und weder
  Auftragskopf noch Platzhalter reservieren Höhe für sie. Reihenfolge, Lage und Größen aller Elemente
  entsprechen v0.4.2; AC-243 und AC-269 sind ohne die Ausnahme aus AC-302 erfüllt.
- **AC-310 [Verbindlich]:** Given die Option ist eingeschaltet. When ein Auftrag angezeigt wird, Then gelten
  AC-288 bis AC-307.
- **AC-311 [Festgelegt]:** Given die Kartenvorschau im Editor zeigt einen Auftrag. When der Nutzer den Schalter
  umlegt, Then erscheint bzw. verschwindet die Zeile in der Vorschau ohne Neuladen der Seite (analog AC-250).
- **AC-312 [Verbindlich]:** Given eine gespeicherte Konfiguration aus v0.4.2 oder älter ohne die neue Option.
  When die Karte sie erhält, Then erscheint kein Konfigurationsfehler, alle übrigen Optionen wirken unverändert,
  und die Zeile folgt dem Standardwert aus OP-6 C (fehlt = aus). Die Karte schreibt die Konfiguration nicht von
  selbst um.
- **AC-313 [Festgelegt]:** Given eine YAML-Konfiguration, in der die Option einen ungültigen Wert hat (z. B.
  Text oder Zahl statt ein/aus). When die Karte die Konfiguration erhält, Then zeigt sie in der
  Oberflächensprache (de/en) einen Konfigurationsfehler, der die Option, den falschen Wert und die gültigen
  Werte nennt (analog AC-249).
- **AC-314 [Festgelegt]:** Given der Bereich „Auftrag“ ist ausgeblendet (AC-244). When der Editor angezeigt
  wird, Then ist der Schalter nicht sichtbar bzw. nicht bedienbar, und sein gespeicherter Wert bleibt erhalten.
  Wird der Bereich wieder eingeblendet, gilt der gespeicherte Wert.
- **AC-315 [Festgelegt]:** Given zwei Kopien der Karte, A mit ein- und B mit ausgeschalteter Option. When in B
  ein Lauf gestartet wird, Then zeigt A die Zeile mit demselben Inhalt, als wäre in A gestartet worden. Die
  Option beeinflusst weder Start noch Startsperren noch den geteilten Auftrag, nur die Anzeige der eigenen
  Kopie.
- **AC-316 [Verbindlich]:** Given der Schalter im Editor. When er per Tastatur oder Screenreader bedient wird,
  Then ist er fokussierbar und umschaltbar, hat ein zugeordnetes Label und einen vorlesbaren Zustand (an/aus),
  und sein Tippziel misst mindestens 44 px.

*Randfälle Teil A*

- **Später Plan (Lauf beginnt vor dem Start-Rücklesen, AC-141):** Die Zeile richtet sich nach dem Laufbeginn,
  nicht nach dem Eintreffen des Plans (AC-292).
- **Widerspruch zwischen gesendeten und gemeldeten Werten:** entfällt, weil ADR 0009 nur Gerätewerte verwendet
  (Option A); alle Kopien zeigen dasselbe (AC-296, AC-297).
- **Verlauf nicht lesbar (Rückfall AC-80):** Die Zeile zeigt, was live ermittelbar ist; sonst gilt AC-291.
- **Pausierter Lauf, Moppwäsche, Rückfahrt zum Dock, Fortsetzung nach einer Unterbrechung (Teil B):** Die Zeile
  bleibt unverändert (AC-292). Der Rücksprung der Gerätewerte nach dem Lauf ändert sie nicht (G-5).
- **Ganz-Haus-Plan (`vacuum.start`):** Es gelten dieselben Regeln wie beim Raumplan. [am Gerät nicht geprüft:
  Ganz-Haus-Start, G-5 b]
- **Kleinste Kartengröße:** keine Zeile (AC-307).
- **Option wird während eines Laufs eingeschaltet:** Die Zeile erscheint mit dem Laufmodus dieses Laufs, nicht
  mit den aktuellen Gerätewerten (AC-292, AC-310).

#### Teil B: Letzter Auftrag zuverlässig anzeigen (AC-317 bis AC-348)

*Problem:* „Der letzte abgeschlossene Reinigungsauftrag wird nicht zuverlässig persistent angezeigt.“ Zwei
Ursachen (Verlaufsdaten des Nutzers, Zeiten relativ zu T0 = Schreiben des Auftrags): (1) **Vorwäsche länger als
120 s:** Der Roboter meldet erst bei T+2:32 `cleaning`, der Plan galt nur 120 s, der Lauf lief ohne Raumliste.
(2) **Andocken mitten im Lauf:** Zur Zwischenwäsche fährt der Roboter im selben Auftrag mehrmals zur Station;
bisher beendete jedes `docked` den Lauf, und jedes folgende `cleaning` begann einen neuen Lauf ohne Plan, der das
Ergebnis ersetzte. Gerade bei Geräten mit Moppwäsche sah man den letzten Auftrag praktisch nie. Nach G-6
unterscheidet der Status-Sensor die letzte Rückfahrt (`returning_home`) von der Rückfahrt zur Zwischenwäsche
(`going_to_wash_the_mop`); darüber soll das Lauf-Ende sofort erscheinen.

*Ziele [Verbindlich]:* Ein aus der Karte gestarteter Auftrag behält seine Raumliste, auch wenn die Station vor dem
Start bis zu 10 Minuten wäscht oder leert (F-1). Andocken mitten im Lauf beendet den Lauf nicht, solange der
Roboter innerhalb von 6 Minuten weiterreinigt (F-2). Meldet der Status-Sensor bei der Rückfahrt `returning_home`,
endet der Lauf sofort beim Andocken; das Ergebnis erscheint sofort, während der Nacharbeit mit kleinem Hinweis
(S-1). Stopp oder „Zum Dock“ aus der Karte beenden sofort (A-4). Ein neuer Start aus der Karte während einer
Unterbrechung beendet den unterbrochenen Lauf und beginnt einen neuen mit dem neuen Plan (E-5). Während des
Andockens läuft der Lauf mit Zusatz wie „Wäscht Mopp“ weiter, die Raumliste bleibt (F-3). Das Ergebnis bleibt bis
zum nächsten Start sichtbar, auch nach Neuladen und auf einem zweiten Gerät (F-4). Messbar: Die Ereignisfolgen der
Prüfbeispiele zu AC-333 und AC-342 ergeben live und nach Neuladen genau einen Lauf mit Plan und dasselbe Ergebnis.

*Festlegungen [Entschieden ADR 0010]:* Plan-Höchstalter **600 s** ab Plan-Zeitpunkt, Toleranz 30 s davor
unverändert (AF-3); Wiederaufnahmefenster **360 s** ab dem Wechsel nach `docked`, ein weiteres `docked` in der
Unterbrechung startet es nicht neu (AF-2; Größe nach G-6 a beibehalten); Plan-Verwerfung über den Status
`cleaning` (F-8) im Lauf nur bis zur ersten Unterbrechung (AF-4); Ergebnis nach Neuladen über die bestehende
Ausblende-Regel, kein Speichern des Ergebnisses (AF-5); Stopp bzw. „Zum Dock“ aus der Karte wirken nur lokal in der
beendenden Kopie und Sitzung, A-5 bleibt dokumentierte Grenze (AF-6); ein neuer Start während einer Unterbrechung
wird auf anderen Geräten am neu geschriebenen Plan erkannt (AF-7); Lauf-Ende über den Heimfahrt-Status
(`returning_home`) mit Gleichzeitigkeits-Toleranz **1 s**, stehendes Ergebnis über folgende Läufe ohne Plan,
Endzeit des Heimfahrt-Endes aus dem `docked` (AF-8). Fenster, Plan-Höchstalter, Toleranz und der Statuswert
`returning_home` sind benannte Konstanten.

Begriffe: **Laufbeginn** = erster Wechsel aus `docked`/`idle` nach `cleaning`, wenn kein Lauf aktiv oder
unterbrochen ist (AC-142, AC-145). **Unterbrechung** = ein aktiver Lauf, dessen Vacuum `docked` meldet, innerhalb
des Wiederaufnahmefensters. **Wiederaufnahmefenster** = 360 s ab dem Wechsel nach `docked` (benannte
Konstante). **Plan-Zeitpunkt** = `started_at` des Auftrags im Helfer. **Beenden aus der Karte** = erfolgreich
zurückgekehrter Aufruf von „Stopp“ oder „Zum Dock“ in dieser Kopie der Karte. **Neuer Start aus der Karte** =
erfolgreich zurückgekehrter Start-Aufruf (Raum- oder Ganz-Haus-Start, AC-41) in einer Kopie der Karte.
**Heimfahrt-Status** = der Status-Sensor meldete während des Vacuum-Zustands `returning`, der unmittelbar vor
`docked` lag, als letzten lesbaren Wert `returning_home`. **Nacharbeit** = Vacuum `docked` nach dem Lauf-Ende,
Status-Sensor meldet `washing_the_mop` oder `emptying_the_bin` (`charging` zählt nicht, K-9).

*Gültigkeit des Plans (Ursache 1)*

- **AC-317 [Verbindlich]:** Given der Helfer enthält einen gültigen Plan der ausgewählten Karte mit
  Plan-Zeitpunkt P, und zwischen P − 30 s und dem Laufbeginn begann kein anderer Lauf. When der Laufbeginn
  höchstens 600 s nach P eintritt (auch wenn die Station zuvor wäscht oder leert), Then wird der Plan diesem
  Lauf zugeordnet und die Raumliste erscheint. Prüfbeispiel: P = T0, Moppwäsche T+0:01 bis T+2:32, Laufbeginn
  T+2:32 (152 s) → Lauf mit Plan, 3 Räume. (Am Referenzgerät belegt, G-6 b.)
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
- **AC-323 [Übernommen; Gate G-6, offen: (g) Endzeit gegenüber „Letztes Reinigungsende“]:** Given ein Lauf
  endet nach AC-322. When das Ergebnis angezeigt wird, Then ist die Endzeit (AC-158/AC-159) der Zeitpunkt des
  letzten Wechsels nach `docked`, nicht der Ablauf des Fensters.
- **AC-324 [Verbindlich]:** Given ein Lauf ist unterbrochen. When die Karte angezeigt wird, Then erscheint bis
  zum Ablauf des Fensters noch kein Ergebnis („Abgeschlossen“, „Abgebrochen“, „Lauf beendet“) und keine Endzeit,
  sondern die Anzeige nach AC-328. Ausnahmen: Beenden aus der Karte (AC-327), neuer Start aus der Karte
  (AC-341).
- **AC-325 [Übernommen]:** Given ein aktiver Lauf mit Plan, in dem alle Planräume besucht sind, und kein
  Heimfahrt-Status (sonst AC-342). When das Vacuum `returning` → `docked` meldet, Then gilt ebenfalls das
  Wiederaufnahmefenster; „Abgeschlossen“ erscheint erst nach dessen Ablauf (AC-322). Eine Vorwegnahme des Endes
  anhand der Raumliste gibt es nicht.
- **AC-326 [Annahme A-3, eingeschränkt durch AC-345]:** Given ein Lauf ist unterbrochen (also ohne
  Heimfahrt-Status, AC-342) und wurde nicht aus der Karte beendet. When er innerhalb des Fensters von außen (App,
  Taste, Automation) erneut gestartet wird und das Vacuum `cleaning` meldet, Then wird das als Fortsetzung nach
  AC-321 angezeigt, nicht als neuer Lauf. Das gilt nicht für einen neuen Start aus der Karte (AC-341) und nicht
  nach einer Rückfahrt mit Heimfahrt-Status (AC-345).
- **AC-327 [Verbindlich, A-4; Replay und andere Geräte: Grenze, Entschieden ADR 0010 AF-6; Gate G-6, offen: (f)
  Folgezustände nach Stopp bzw. „Zum Dock“ aus der Karte und Anzeige auf einem zweiten Gerät]:** Given ein aktiver
  oder unterbrochener Lauf, und der Nutzer beendet ihn aus der Karte (Stopp oder „Zum Dock“). Then gilt auf dieser
  Kopie der Karte:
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
    Endzeit können abweichen. Entschieden (ADR 0010, AF-6): Es gibt kein geräteübergreifendes Signal; das
    Beenden wirkt nur in der beendenden Kopie in der laufenden Sitzung. `pause` zählt nicht als Beenden.

*Anzeige während der Unterbrechung*

- **AC-328 [Verbindlich]:** Given ein Lauf ist unterbrochen. When die Karte angezeigt wird, Then zeigt der
  Auftragsbereich den Lauf als laufend (dieselbe Kennzeichnung wie im Zustand `cleaning`), mit unveränderter
  Raumliste, Zeilenreihenfolge und Status, und zusätzlich einen Zusatztext nach AC-329.
- **AC-329 [Verbindlich: Zusatztext; Wortlaut: Übernommen; Zuordnung: am Referenzgerät belegt, G-6 (a'')]:**
  Given ein Lauf ist unterbrochen und der Status-Sensor ist konfiguriert bzw. erkannt. When der Status-Sensor
  meldet, Then lautet der Zusatztext:

  | Status-Sensor | de | en |
  |---|---|---|
  | `washing_the_mop` | Wäscht Mopp | Washing mop |
  | `emptying_the_bin` | Leert Behälter | Emptying bin |
  | `charging` | Lädt | Charging |
  | jeder andere Wert, kein Status-Sensor, `unavailable`/`unknown` | An der Station | At the dock |

  Der Zusatztext wechselt mit dem Status-Sensor, ohne dass der Lauf endet. Am Referenzgerät kommen an der Station
  nur `washing_the_mop`, `emptying_the_bin` und `charging` vor (G-6 a''); für andere Modelle wird die Tabelle bei
  Bedarf ergänzt, nicht ersetzt.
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

- **AC-332 [Verbindlich; Gate G-6, offen: (c) Neuladen, (d) zweites Gerät, (j) Versatz zwischen Geräten]:**
  Given ein Lauf mit einer oder mehreren Unterbrechungen. When die Oberfläche während des Laufs, während einer
  Unterbrechung oder nach dem Ende neu geladen oder die Karte auf einem anderen Gerät geöffnet wird, Then zeigt
  sie nach Abschluss des Ladens dasselbe wie eine Kopie, die den Lauf seit Laufbeginn live verfolgt hat:
  denselben Lauf (Fortsetzungen nach AC-321), dieselben Zeilen und Status, denselben Zusatztext bzw. dasselbe
  Ergebnis und dieselbe Endzeit (AC-67, AC-296). Ist das Fenster beim Laden bereits abgelaufen, erscheint sofort
  das Ergebnis; läuft es noch, die Unterbrechung mit der verbleibenden Frist. Ausnahme: ein aus der Karte
  beendeter Lauf (Grenze nach AC-327, ADR 0010 AF-6). Für das Ende über den Heimfahrt-Status gilt AC-347.
- **AC-333 [Verbindlich]:** Given ein beendeter Lauf mit Plan nach AC-317/AC-321/AC-322 und seither kein neuer
  Laufbeginn. When die Oberfläche beliebig später neu geladen oder die Karte auf einem anderen Gerät geöffnet
  wird, Then erscheint sein Ergebnis nach AC-155 (ohne feste Zeitgrenze), unabhängig von der Zahl der
  Unterbrechungen. Es verschwindet erst mit dem nächsten Laufbeginn (AC-145, Ausnahme K-8/AC-344) bzw. auf dem
  startenden Gerät mit dem Start-Aufruf (AC-166). Prüfbeispiel ohne Status-Sensor (Daten des Nutzers): P = T0;
  Wäsche ab T+0:01; `cleaning` T+2:32; `returning` T+10:47, `docked` T+11:29, `cleaning` T+15:17; `returning`
  T+20:16, `docked` T+21:08, `cleaning` T+24:53; `returning` T+37:37, `docked` T+38:31, danach kein `cleaning`
  → genau ein Lauf mit Plan, Laufbeginn T+2:32, Ende mit Endzeit T+38:31 (AC-323), sichtbar ab T+44:31;
  dasselbe Ergebnis live, nach Neuladen am nächsten Tag und auf einem zweiten Gerät. Mit Status-Sensor siehe das
  Prüfbeispiel unter AC-342. AC-297 (Teil A) verweist auf dieses AC.
- **AC-334 [Verbindlich, als Standard gesetzt F-5]:** Given ein Lauf ohne zugeordneten Plan (von außen
  gestartet) mit Unterbrechungen. When er live verfolgt wird, Then gelten AC-321 bis AC-331 (ein Lauf, am Ende
  ein Ergebnis nach AC-153). When die Oberfläche nach seinem Ende neu geladen oder ein anderes Gerät geöffnet
  wird, Then bleibt er wie bisher ausgeblendet (AC-154/AC-155, keine Auftragsanzeige, keine Fehlermeldung).

*Grenzwerte und Randfälle*

- **AC-335 [Übernommen; Fenstergröße nach G-6 (a) beibehalten]:** Given ein Lauf ist unterbrochen seit Zeitpunkt
  D. When `cleaning` genau bei D + 360 s eintrifft, Then gilt das noch als Fortsetzung; bei D + 361 s und später
  ist der Lauf bereits beendet, und `cleaning` ist ein neuer Laufbeginn (Plan-Prüfung nach AC-317 bis AC-319).
  Das Ende wird ohne weiteres Ereignis sichtbar, spätestens wenige Sekunden nach D + 360 s.
- **AC-336 [Übernommen]:** Given ein Plan mit Plan-Zeitpunkt P. When der Laufbeginn genau bei P + 600 s
  eintritt, Then wird der Plan zugeordnet; bei P + 601 s nicht. Die Toleranz von 30 s vor P (Uhrabweichung,
  AC-78) bleibt unverändert.
- **AC-337 [Festgelegt]:** Given ein Lauf ist unterbrochen. When das Vacuum zwischendurch `unavailable` oder
  `unknown` meldet oder die Verbindung zu HA kurz abbricht, Then ändert das nichts am Lauf (AC-142); das Fenster
  läuft nach Serverzeit weiter. Meldet das Vacuum danach `cleaning` innerhalb des Fensters, ist das eine
  Fortsetzung.
- **AC-338 [Festgelegt; Ausnahme `idle`: Übernommen]:** Given ein Lauf ist unterbrochen. When das Vacuum `idle`,
  `returning`, `paused` oder `error` meldet, Then bleibt die Unterbrechung bestehen, solange das Fenster läuft,
  und der Zusatztext folgt AC-329 nur im Zustand `docked`. Ausnahme: Meldet ein aktiver Lauf `idle` ohne
  vorheriges `docked` (Stopp mitten im Raum), endet der Lauf wie bisher sofort (AC-76, AC-153).
- **AC-339 [Festgelegt]:** Given ein Lauf ist unterbrochen. When die Vorwert-Frist (AC-164/AC-165) noch läuft,
  Then ruht sie während der Unterbrechung wie bei Pause und Rückfahrt; die Zeit an der Station zählt nicht.
- **AC-340 [Festgelegt; Entschieden ADR 0010 AF-4; am Referenzgerät belegt, G-6 (a')]:** Given ein aktiver Lauf
  mit Raumplan wird fortgesetzt (AC-321). When der Status-Sensor bei der Fortsetzung `cleaning` meldet, Then darf
  das den Plan nicht verwerfen. Die Regel F-8 (Ganz-Reinigung von außen verwirft den Plan) bleibt für echte
  Fremdstarts bestehen; Abgrenzung (ADR 0010, AF-4): Die Plan-Verwerfung über den Status wirkt im Lauf nur bis
  zur ersten Unterbrechung. (G-6 a': Das Referenzgerät meldet beim Weiterreinigen `segment_cleaning`, nie
  `cleaning`; die Regel schützt modellunabhängig.)

*Neuer Start während einer Unterbrechung*

- **AC-341 [Verbindlich, E-5; andere Geräte: Festgelegt, Entschieden ADR 0010 AF-7]:** Given ein Lauf (mit oder
  ohne Plan) ist unterbrochen, das Wiederaufnahmefenster läuft, und der Nutzer löst in einer Kopie der Karte einen
  neuen Start aus (Raum- oder Ganz-Haus-Start), der erfolgreich zurückkehrt und den Helfer mit einem neuen Plan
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
    Geräten ist der während der Unterbrechung neu geschriebene Plan (ADR 0010, AF-7).
  - **[Grenze]** Schreibt der Start keinen Helfer (kein Helfer konfiguriert oder Schreiben fehlgeschlagen),
    kennen andere Geräte und das Replay den neuen Start nicht; sie zeigen ein `cleaning` innerhalb des Fensters
    als Fortsetzung des alten Laufs (AC-321), die startende Kopie den neuen Lauf ohne Plan (AC-166, AC-78).
  - Prüfbeispiel: Lauf mit Plan A (Räume 1, 2), `returning` → `docked` bei D; bei D + 120 s neuer Start aus
    der Karte mit Plan B (Raum 3); `cleaning` bei D + 200 s → ein neuer Lauf mit Plan B (Raum 3 „offen“, dann
    laufend), kein Ergebnis von Plan A; dasselbe live auf einem zweiten Gerät und nach Neuladen.

*Lauf-Ende über den Status-Sensor (Entschieden ADR 0010, AF-8)*

- **AC-342 [Verbindlich, S-1; Definition des Heimfahrt-Status: Festgelegt; am Referenzgerät belegt (G-6, zwei
  Läufe); Gate G-6, offen: (h) Statuswert beim Nachladen mitten im Lauf]:** Given ein aktiver, nicht
  unterbrochener Lauf (mit oder ohne Plan), der Status-Sensor ist konfiguriert bzw. erkannt, und es liegt ein
  Heimfahrt-Status vor (während der laufenden Rückfahrt `returning` zuletzt `returning_home`). When das Vacuum
  danach `docked` meldet, Then endet der Lauf sofort, ohne Wiederaufnahmefenster und ohne Unterbrechung. Er wird
  als reguläres Ende bewertet (`returning` → `docked`: AC-71, AC-76, AC-153, AC-177), die Endzeit ist der
  Zeitpunkt dieses `docked` (AC-158/AC-159). `returning_home` allein, ohne folgendes `docked`, beendet den Lauf
  nicht. Prüfbeispiel (Daten des Nutzers, mit Status): … 24:53 `cleaning`/`segment_cleaning`; 37:37
  `returning`/`returning_home`; 38:31 `docked`/`washing_the_mop` → Ergebnis „Abgeschlossen“ (alle Planräume
  besucht) sofort ab 38:31 mit Endzeit 38:31. Die beiden Rückfahrten mit `going_to_wash_the_mop` (10:47,
  20:16) bleiben Unterbrechungen nach AC-321.
- **AC-343 [Verbindlich, S-1; Wertauswahl: Übernommen, K-9]:** Given ein Lauf ist nach AC-342 beendet und das
  Vacuum meldet weiterhin `docked`. When der Status-Sensor `washing_the_mop` oder `emptying_the_bin` meldet
  (Nacharbeit), Then zeigt die Karte sofort das Ergebnis (Kennzeichnung, Zeilen, Endzeit) und zusätzlich einen
  kleinen Hinweis mit dem Text aus der Tabelle in AC-329 („Wäscht Mopp“ / „Leert Behälter“). When der
  Status-Sensor einen anderen Wert meldet oder das Vacuum `docked` verlässt, Then verschwindet der Hinweis; das
  Ergebnis bleibt. Der Hinweis ist reiner Text ohne Tippziel, gehört für Screenreader zum Ergebnis, ist keine
  Live-Ansage je Wechsel und wird bei `prefers-reduced-motion` nicht animiert. Bei `charging` erscheint kein
  Hinweis (K-9).
- **AC-344 [Verbindlich, S-2; Dauer der Anzeige: K-8, Übernommen]:** Given ein Lauf ist nach AC-342 beendet und
  sein Ergebnis wird angezeigt. When das Vacuum danach wieder `cleaning` meldet (z. B. Fortsetzung aus der App,
  Nachladen mitten im Lauf), Then bleibt der Lauf beendet: Es gibt keine Fortsetzung, und das Ergebnis des
  beendeten Laufs bleibt unverändert stehen. Das `cleaning` ist ein Laufbeginn eines neuen Laufs; ihm wird kein
  Plan zugeordnet, sofern nicht ein neu geschriebener Plan nach AC-317 bis AC-319 passt.
  - **K-8 (übernommen):** Es gilt die bestehende Ausblende-Regel für Läufe ohne Plan (AC-154/AC-155) schon live:
    Der neue Lauf ohne Plan erscheint nicht im Auftragsbereich, und das Ergebnis bleibt stehen, bis ein Lauf mit
    Plan beginnt (AC-145) oder auf dem startenden Gerät ein Start-Aufruf zurückkehrt (AC-166).
  - Prüfbeispiel: Ergebnis „Abgeschlossen“ nach AC-342 um E; bei E + 120 s `cleaning` ohne neuen Plan → das
    Ergebnis bleibt stehen, der neue Lauf ohne Plan erscheint nicht (K-8), es gibt keine Fortsetzung.
- **AC-345 [Verbindlich, S-2; hebt A-3 für diesen Fall auf; Gate G-6, offen: (i) Statuswert bei „Zum Dock“ aus
  der App bzw. der Karte]:** Given eine Rückfahrt mit Heimfahrt-Status endet mit `docked` (AC-342). When der
  Lauf innerhalb von 360 s von außen (App, Taste, Automation) erneut gestartet wird, Then gilt AC-326 nicht: Es
  gibt keine Fortsetzung, es gilt AC-344. AC-326 gilt unverändert nur noch für Unterbrechungen ohne
  Heimfahrt-Status.
- **AC-346 [Übernommen, vom Hauptgespräch gesetzt]:** Given ein aktiver Lauf kehrt zur Station zurück. When kein
  Status-Sensor konfiguriert bzw. erkannt ist, der Status-Sensor während der Rückfahrt zuletzt `unavailable`
  oder `unknown` meldete, er einen anderen Wert als `returning_home` meldete (z. B. `going_to_wash_the_mop` oder
  einen Wert eines anderen Modells) oder nach `returning_home` noch vor `docked` einen anderen lesbaren Wert
  meldete, Then liegt kein Heimfahrt-Status vor, und es gelten das Wiederaufnahmefenster und AC-321 bis AC-326
  unverändert. Meldet das Vacuum nach `returning_home` statt `docked` wieder `cleaning` (Rückfahrt abgebrochen),
  läuft der Lauf normal weiter; der Heimfahrt-Status gilt erst für eine neue Rückfahrt wieder.
- **AC-347 [Übernommen, vom Hauptgespräch gesetzt; Gate G-6, offen: (c), (d), (j) Neuladen, zweites Gerät,
  Versatz zwischen Geräten]:** Given ein Lauf endete nach AC-342 und der Status-Sensor ist im HA-Verlauf
  aufgezeichnet. When die Oberfläche danach (auch während der Nacharbeit oder nach einem neuen Lauf ohne Plan
  nach AC-344) neu geladen oder die Karte auf einem anderen Gerät geöffnet wird, Then ermittelt sie das Ende aus
  dem Verlauf des Status-Sensors mit derselben Regel und zeigt nach Abschluss des Ladens dasselbe wie eine Kopie,
  die live zugesehen hat: dasselbe Ergebnis, dieselbe Endzeit, denselben Hinweis zur Nacharbeit (AC-343) und
  dieselbe Anzeige nach K-8. Fehlt der Status-Sensor im Verlauf, gilt der Rückfall nach AC-346; die Abweichung
  zu einer Kopie, die live zusah, ist dann eine [Grenze].
- **AC-348 [Übernommen, vom Hauptgespräch gesetzt; Toleranz 1 s Entschieden ADR 0010 AF-8; Gate G-6, offen:
  (j) Versatz zwischen Vacuum- und Statusmeldung bzw. zwischen Geräten]:** Given Vacuum und Status-Sensor melden
  in derselben Sekunde (am geprüften Gerät der Normalfall). When `returning_home` denselben Zeitstempel hat wie
  der Wechsel nach `returning` oder wie der folgende Wechsel nach `docked`, Then gilt `returning_home` als
  während dieser Rückfahrt gemeldet, und es liegt ein Heimfahrt-Status vor. Live, Neuladen und zweites Gerät
  ergeben dasselbe Ergebnis, unabhängig davon, in welcher Reihenfolge die Meldungen derselben Sekunde eintreffen
  oder im Verlauf stehen (bisher ordnete die Karte bei gleicher Zeit Vacuum vor Status).

*Randfälle Teil B*

- **Lauf aus der Karte beendet, kurz danach Fremdstart:** neuer Lauf, keine Fortsetzung (AC-327). Andere Geräte
  können ihn innerhalb des Fensters als Fortsetzung sehen (Grenze A-5, ADR 0010 AF-6), außer bei
  Heimfahrt-Status (AC-342, AC-345). [Gate G-6, offen: (f)]
- **Lauf von außen beendet (App, Taste), kurz danach Fremdstart:** Mit Heimfahrt-Status keine Fortsetzung
  (AC-345, AC-344). Ohne Heimfahrt-Status innerhalb von 360 s eine Fortsetzung (A-3, AC-326), danach ein neuer
  Lauf ohne Plan (AC-319). Das alte Ergebnis verschwindet dann nach AC-145.
- **Nachladen mitten im Lauf [Grenze; Gate G-6, offen: (e), (h)]:** Meldet das Gerät dabei `returning_home`,
  endet der Lauf beim Andocken (AC-342), und die Fortsetzung nach dem Laden ist ein neuer Lauf (AC-344). Ohne
  `returning_home` überschreitet Nachladen das Fenster in der Regel ebenfalls. Beides ist eine bekannte Grenze
  (README).
- **Neuer Start aus der Karte während einer Unterbrechung:** neuer Lauf mit neuem Plan (AC-341).
- **Verlauf nicht lesbar (AC-80):** Der Rückfall bleibt; eine Unterbrechung, die vor dem Laden begann, ist nicht
  erkennbar. Die Karte zeigt, was live feststellbar ist, ohne Fehlermeldung.
- **Recorder-Aufbewahrung kürzer als der Lauf:** wie AC-155, zweiter Punkt (keine Auftragsanzeige).
- **Helfer überschrieben ohne neuen Lauf [Grenze, ADR 0010 AF-5]:** Das alte Ergebnis ist live weiter sichtbar,
  nach dem Neuladen aber nicht mehr rekonstruierbar, weil der Helfer nur einen Auftrag hält.
- **Mehr als drei Unterbrechungen, sehr lange Läufe:** keine Obergrenze für die Zahl der Fortsetzungen.
- **Ganz-Haus-Plan:** dieselben Regeln; das Ende nach AC-177/AC-178 wird nach dem Fenster bzw. nach AC-342
  bewertet.
- **Wäsche länger als 6 Minuten [Grenze]:** Der Lauf endet nach 360 s; ein späteres `cleaning` ist ein neuer Lauf
  ohne Plan. Gemessen: 225 s und 228 s (G-6 a); ob stärkere Wascheinstellungen länger brauchen, ist nicht belegt.
- **Karten mit und ohne Status-Sensor:** Mit Sensor erscheint das Ergebnis sofort, ohne Sensor erst nach dem
  Fenster (AC-346). Bewusst hingenommen. Ebenso: Nach dem Fenster-Ende ersetzt ein Lauf ohne Plan das Ergebnis
  (AC-145), nach dem Heimfahrt-Ende nicht (AC-344).
- **Seite im Hintergrund:** Das Ende wird spätestens beim nächsten Rendern nach Ablauf des Fensters sichtbar.

#### Gemeinsam für v0.4.3: Nicht-funktional, UI, Änderungen an bestehenden AC

*Nicht-funktionale Anforderungen*

- **Datenschutz:** Keine zusätzlichen personenbezogenen Daten, keine Namen; der Helfer bleibt unverändert
  (Format 1).
- **Performance:** Keine zusätzliche periodische Abfrage des Geräts oder von HA; der Ablauf des Fensters darf
  einen lokalen Zeitpunkt nutzen. Zusätzliche Verlaufsabfragen für den Laufmodus bleiben auf das bestehende
  Verlaufsfenster begrenzt; dieses wächst höchstens um die Laufdauer. Der Status-Sensor ist bereits Teil der
  Verlaufsabfrage.
- **Wartbarkeit:** Bezeichnungen und Zusatztexte stehen in der bestehenden Übersetzungstabelle. Optionen sind nie
  fest verdrahtet; unbekannte Modus- und Stärkewerte erscheinen als Rohwert, unbekannte Statuswerte als „An der
  Station“ (nie als Rohwert). Fenster (360 s), Plan-Höchstalter (600 s), Toleranz (1 s) und der Statuswert
  `returning_home` sind benannte Konstanten.
- **Barrierefreiheit:** AC-303, AC-316, AC-331, AC-343. Bei `prefers-reduced-motion` wird nichts animiert.
- **Konsistenz:** Live, Neuladen und zweites Gerät ergeben dieselbe Anzeige (AC-296, AC-297, AC-332, AC-347,
  AC-348), mit den Grenzen aus AC-327 und AC-341.

*UI-Anforderungen*

- Laufmodus-Zeile: Sekundärtext im Auftragskopf, zurückhaltend, Systemschrift, semantische HA-Variablen, keine
  Hex-Werte, Hell und Dunkel gleichwertig; keine Pills, keine Symbole, reine Anzeige ohne Tippziel. Die
  Gestaltungsvorgabe des ui-designers kommt vor Rot.
- Zusatztext in der Unterbrechung und Hinweis zur Nacharbeit: dieselbe zurückhaltende Gestaltung, ohne die Höhe
  des Kopfes zwischen Laufen, Unterbrechung und Ergebnis springen zu lassen. Schnelle Wechsel (z. B. Waschen →
  Leeren → Laden binnen Sekunden) werden nicht einzeln eingeblendet oder angesagt. Kein neues Tippziel, keine
  Animation beim Wechsel (höchstens eine kurze Überblendung, entfällt bei `prefers-reduced-motion`).
- Zustände der Auftragsanzeige: laufend; **unterbrochen mit Zusatztext (neu)**; Ergebnis nach Heimfahrt-Status
  (**mit oder ohne Hinweis zur Nacharbeit, neu**), nach Fensterablauf bzw. nach Beenden aus der Karte;
  **stehendes Ergebnis** bei einem folgenden Lauf ohne Plan (**neu**, AC-344). Laufmodus-Zeile: Laden
  (reservierte Zeile, AC-301), kein Inhalt (Zeile fehlt, AC-291), nicht aktuell (AC-299), Kompaktklasse und
  Option aus (keine Zeile, keine Reserve; AC-307, AC-309). Leer- und Fehlerzustände unverändert.
- Editor: Schalter `show_job_mode` mit Label de/en (AC-308, AC-316); Editorfeld „Wisch-Modus“ (Schreibweise wie
  „Wisch-Intensität“).

*Übersicht der Änderungen an bestehenden AC (v0.4.3)*

Die bestehenden AC oben sind nicht umgeschrieben; sie gelten mit den folgenden Änderungen.

| Art | AC | Änderung |
|---|---|---|
| Ändert sich | AC-78 | Plan-Höchstalter 600 s statt 120 s (AC-317, AC-318, AC-336) |
| Ändert sich | AC-76, AC-153, AC-177, AC-178 | `docked` beendet den Lauf erst nach dem Wiederaufnahmefenster (AC-322), außer nach Heimfahrt-Status (AC-342), Beenden aus der Karte (AC-327) oder neuem Start aus der Karte (AC-341) |
| Ändert sich | AC-142, AC-145 | `docked` → `cleaning` in einer Unterbrechung ist kein Laufbeginn (AC-321), außer nach neuem Start aus der Karte (AC-341); ein Laufbeginn ohne Plan nach AC-344 ersetzt das Ergebnis nicht (K-8) |
| Ändert sich | AC-166 | gilt auch während einer Unterbrechung: der Start beendet den unterbrochenen Lauf (AC-341) |
| Präzisiert | AC-155, AC-67 | gilt auch für Läufe mit Unterbrechungen und für das Ende über den Heimfahrt-Status (AC-332, AC-333, AC-347); Grenzen nach AC-327 und AC-341 |
| Präzisiert | AC-158 | Endzeit = letztes `docked` (AC-323; AC-342) |
| Ändert sich | AC-243, AC-269 | einzige Ausnahme: die Laufmodus-Zeile bei eingeschalteter Option (AC-302); bei ausgeschalteter Option unverändert (AC-309) |
| Ändert sich | Editor (v0.4.2) | neuer Schalter `show_job_mode` (AC-308 bis AC-316); Rolle Wisch-Modus überschreibbar (AC-305) |
| Präzisiert (intern) | AC-321, AC-322, AC-325 | gelten nicht nach Heimfahrt-Status (AC-342) bzw. nach neuem Start aus der Karte (AC-341) |
| Ändert sich (intern) | AC-326 (A-3) | aufgehoben für Rückfahrten mit Heimfahrt-Status: keine Fortsetzung, stattdessen AC-344 (AC-345) |
| Ändert sich (intern) | AC-331 | Hinweis zur Nacharbeit im Ergebnis zulässig (AC-343) |
| Unverändert | AC-154/155 für Läufe ohne Plan | ausgeblendet nach Neuladen (AC-334); live nach einem Heimfahrt-Ende ebenfalls (AC-344, K-8) |
| Neu | AC-288 bis AC-348 | Teil A (AC-288 bis AC-316) und Teil B (AC-317 bis AC-348) |
| Abhängig | AC-297 | stützt sich auf AC-333 und AC-347 |

## Randfälle & Fehlerverhalten

- Gerät hat keine Dock-Entitäten (anderes Modell): Dock-Bereiche entfallen ohne Fehlermeldung.
- Gerät wurde aus HA entfernt oder umbenannt: Karte zeigt Konfigurationsfehler mit Hinweis auf den Editor.
- Mehrere Roborock-Geräte: Erkennung ordnet nur Entitäten des gewählten Geräts zu, niemals fremde.
- Sensoren melden `unknown`: Wert wird als „–" bzw. ausgeblendet dargestellt, nie als „unknown".
- Langsame Verbindung: Aktionen zeigen einen kurzen Wartezustand; Doppelauslösung ist verhindert.
- Seitenaufbau oder Wiederverbinden ohne Zustand: Platzhalter, nach 10 Sekunden „Nicht verfügbar"
  (AC-88/89).
- Raumdaten nur für die ausgewählte Karte verfügbar: nach Kartenwechsel neu laden (AC-40).
- Select „Ausgewählte Karte“ `unavailable` oder `unknown`: deaktivierter Wähler mit Hinweis, außer bei genau
  einer bekannten Option oder fehlender Entität (AC-110).
- Räume ohne Namen in der App erscheinen nicht (Integrationsverhalten); Leerzustand erklärt das.
- Feature-Flags ändern sich zur Laufzeit (z. B. nach Integrations-Update): Bedienelemente folgen dem
  aktuellen Wert ohne Neuladen.
- Zwei Betrachter starten fast gleichzeitig: Der zuletzt geschriebene Plan im Helfer gilt; die Anzeige
  folgt dem Helferinhalt.
- Pause während des Laufs: Status je Raum bleibt erhalten, der aktive Raum bleibt „läuft".
- Fehler während des Laufs: `error` nur ca. 1 Sekunde, danach `paused`; der Fehlertext bleibt gemerkt
  (AC-120), der Lauf endet nicht.
- Stopp, dann Start: Das Gerät beginnt eine vollständige Reinigung, keine Fortsetzung der Räume; die Karte
  fragt vorher per Dialog „Ganze Reinigung starten“/„Zum Dock“ (AC-119).
- Reinigungsmodus springt nach jedem Lauf auf `vac_and_mop` zurück: Die Karte setzt vor dem Start den
  Standardmodus aus dem Helfer (AC-113, AC-116); ohne Helfer oder bei nicht verfügbarem Helfer entscheidet
  das Gerät (AC-115), bei ungültigem Helferwert wird nicht gestartet (AC-114).
- Mehrere Karten (Flags) mit leerem Namen: Zuordnung über `Map <flag>`; nur mit einer Karte geprüft.
- Raumnamen im Sensor „Aktueller Raum" weichen von den Namen aus der Raumliste ab: Zuordnung nur bei
  eindeutiger Übereinstimmung, sonst Behandlung wie AC-74. Mehrere Planräume mit gleichem Namen: Zuordnung
  nach Raumlisten-Reihenfolge (AC-140, geändert v0.3.1, Wortlaut geändert v0.3.2).
- Erfasste Durchfahrt durch einen offenen Planraum (ab v0.3.1): Der Raum wird vorzeitig „läuft“ und beim
  nächsten gemeldeten Planraum „erledigt“; beim eigentlichen Reinigen wird er wieder „läuft“ (AC-75).
- Dock steht in einem Planraum, der Roboter fährt zuerst in einen anderen Planraum (v0.3.1; ab v0.3.2
  neu gefasst, siehe die beiden folgenden Fälle): Die Aussage „Der Dock-Raum ist ab Laufbeginn ‚läuft‘“
  gilt nicht mehr; der Vorwert zählt erst bei Wertwechsel oder nach Fristablauf (AC-146, AC-164).
- Dock steht in einem Planraum, der Roboter reinigt ihn zuerst (neu gefasst v0.3.2): Der Sensor behält
  den Vorwert; nach 85 s `cleaning` wird der Raum „läuft“ und besucht (AC-164), der Lauf kann
  „Abgeschlossen“ enden.
- Vorwert ist ein Planraum, den der Roboter nicht zuerst reinigt (z. B. Gästezimmer aus dem Vorlauf liegt
  im neuen Plan; neu v0.3.2): Der Sensor wechselt im Regelfall nach ca. 47 s auf den tatsächlichen Raum,
  also vor Fristablauf, und der Vorwert zählt nicht. Bekannte Grenze: Kommt die erste Aktualisierung des
  Sensors später als 85 s (z. B. träger Kartenabruf), wird der Vorwert fälschlich „läuft“ und besucht; er
  wird beim Wechsel „erledigt“ und kann zu „Abgeschlossen“ statt „Abgebrochen“ beitragen.
- Pause während der Vorwert-Frist (neu v0.3.2): Frist ruht (AC-165). Neuladen während der Frist:
  verstrichene Reinigungszeit wird angerechnet (AC-165); ohne Verlauf AC-149.
- Sensor „Aktueller Raum“ `unavailable` während der Frist (neu v0.3.2): Frist läuft weiter; kehrt der
  Sensor mit dem Vorwert zurück, ist das kein Wertwechsel (AC-146); zusätzlich „nicht aktuell“ (AC-83). Ist
  er bei Fristablauf noch `unavailable`, zählt der Vorwert als letzter bekannter Raum (Annahme).
- Sehr kurzer Lauf ohne echte Raummeldung, z. B. 43 s (neu v0.3.2): Wartezustand bis zum Ende; mit Plan
  „Abgebrochen“ mit allen Planräumen „offen“, ohne Plan „Lauf beendet“ bzw. „Abgebrochen“ nach AC-153.
- Start auf diesem Gerät, Laufbeginn bleibt aus (neu v0.3.2): nach 90 s wieder die vorherige Anzeige
  (AC-166). Die Startfrist ist bewusst länger als die 20 s von AC-90, weil der Roboter ca. 30 s bis zur
  Raumreinigung braucht; der Hinweis aus AC-90 bleibt davon unberührt.
- Neuladen mitten im Lauf: AC-148. Neuladen nach Laufende: AC-155 (neu v0.3.2).
- Sehr alter Plan im Helfer (neu v0.3.2): Verlauf wird ab dem Startzeitpunkt des Plans gelesen, Datenmenge
  begrenzt wie bisher (nur Zustandswechsel, ohne Attribute); es gibt keine feste Zeitgrenze (AC-155).
- Recorder-Aufbewahrung kürzer als das Planalter (neu v0.3.2): Rückfall nach AC-80, im Ruhezustand keine
  Anzeige (AC-155).
- Plan trifft später ein (neu v0.3.2): im Wartezustand AC-163; nach der ersten echten Meldung AC-141. Nach
  dem Laufende eintreffende Pläne ändern ein Ergebnis nicht.
- Helfer nach Laufende von Hand geändert oder durch einen gescheiterten Start überschrieben (neu v0.3.2):
  Gehört der Helferinhalt nicht mehr zum letzten Lauf (AC-78), zeigt eine neu geladene Karte nichts
  (AC-155); eine bereits angezeigte Karte behält ihr Ergebnis (AC-154).
- Lauf ohne Plan (neu v0.3.2): Ergebnis „Lauf beendet“ live sichtbar bis zum nächsten Lauf (AC-154), nach
  Neuladen nicht mehr (AC-155).
- Endzeit-Sensor `unavailable`, `unknown`, fehlend, ohne Zeitzone (neu v0.3.2): AC-160. Endzeit aus einem
  früheren Lauf: AC-159. Endzeit in der Zukunft (Uhr des Geräts vorgehend): wird angezeigt, wenn ≥
  Laufbeginn (Annahme, kein Sonderfall).
- Abbruch ohne neues Protokoll (neu v0.3.2): Aktualisiert das Gerät die Endzeit nach einem Abbruch nicht,
  bleibt die Endzeit weg (AC-159), das Ergebnis „Abgebrochen“ bleibt.
- Zwei Läufe kurz hintereinander (neu v0.3.2): Der zweite Laufbeginn verwirft den ersten sofort (AC-145);
  eine noch nicht aktualisierte Endzeit des ersten Laufs erscheint nie beim zweiten (AC-159).
- Planraum wird nie gemeldet (kürzer als ein Abruftakt gereinigt oder Sensor `unavailable`): Der Lauf
  endet als „Abgebrochen“ mit diesem Raum „offen“ (bekannte Grenze von AC-76).
- Helfer aus v0.3.0 mit unsortierten IDs: gültig, Anzeige nach AC-143.
- Helfer mit doppelter ID (nur von Hand möglich): Die Karte stürzt nicht ab; ob die ID einmal oder zweimal
  erscheint, entscheidet der architect (Empfehlung: einmal).
- Gerät mit zwischengespeicherter v0.3.0 im selben Haushalt: zeigt einen von v0.3.1 geschriebenen Auftrag
  mit Nummern in aufsteigender ID-Reihenfolge; harmlos, endet mit dem Neuladen der Karte.
- Sprache: Zustände und Optionen werden über die HA-Übersetzungen lokalisiert; fehlt eine Übersetzung,
  wird der Rohwert lesbar angezeigt.
- Kartenbild ohne transparenten Rand (Inhalt reicht bis an die Kanten): Ausschnitt = ganzes Bild,
  Verhältnis = Bildverhältnis, begrenzt nach AC-94/95; ab v0.2.3 können dünne Randbereiche an den Kanten
  dennoch entfallen (AC-102).
- Kartenbild vollständig transparent oder Bildpunkte nicht lesbar: Rückfall auf die Anzeige wie in
  v0.2.1 (AC-97).
- Sehr schmaler oder sehr flacher Grundriss (Verhältnis außerhalb 1/2 bis 2/1): Bildfläche an der Grenze,
  Ausschnitt vollständig mit Leerfläche an zwei Seiten (AC-94).
- Roboter oder Ladestation am Rand des Grundrisses bzw. außerhalb: Bis v0.2.2 Teil des Inhaltsbereichs und
  nie abgeschnitten (AC-92). Ab v0.2.3 sichtbar, solange ihr Symbol die Zackenschwelle erreicht (AC-108);
  liegt ein schmaleres Symbol in einem dünnen Randbereich, kann es abgeschnitten werden (Annahme). Mit der
  Zackenschwelle von 10 % ab v0.2.4 trifft das übliche Symbolgrößen im Regelfall. Der
  Ausschnitt kann zwischen Folgebildern leicht schwanken, die Bildfläche bleibt nach AC-98 ruhig.
- Ausläufer länger als die Kappungsgrenze: wird nur bis zur Kappungsgrenze entfernt, der Rest bleibt
  sichtbar (AC-104).
- Dünne Linie parallel zu einer Kante, abgesetzt neben dem Grundriss (z. B. senkrechte Wand- oder
  Lidarlinie rechts daneben): Ihre Spalten sind dicht gefüllt, sie gilt daher nicht als Ausläufer und
  bleibt mit dem Zwischenraum sichtbar (bekannte Grenze von v0.2.3).
- Kleiner oder schmaler Raum, Nische oder Erker am Rand, dessen Spalten bzw. Zeilen unter 10 % der
  Höchstfüllung bleiben (v0.2.3: 2 %) und der innerhalb der Kappungsgrenze liegt: wird wie ein Ausläufer
  entfernt (bekannte Grenze ab v0.2.4; am gemessenen Grundriss liegt der Grundriss am Rand bei mindestens
  20 %, Prüfung an weiteren echten Grundrissen offen).
- Folgebilder, in denen ein Ausläufer mal knapp über, mal knapp unter der Zackenschwelle liegt: Der
  Ausschnitt schwankt, die Bildfläche bleibt nach AC-98 ruhig (AC-109).
- Feste Kartenhöhe aus dem Abschnitts-Raster: Der Ausschnitt bleibt vollständig und unverzerrt im
  verfügbaren Platz sichtbar (Annahme; Umsetzung klärt der Architect).

## Nicht-funktionale Anforderungen

- **Performance:** Keine periodischen Abfragen der Cloud; Daten folgen dem HA-Zustand. Raumdaten werden
  nur bei Bedarf geladen (Anzeige, Kartenwechsel, manuelles Neuladen). Der Verlauf von „Aktueller Raum"
  wird nur für den laufenden Lauf und nur bei Bedarf geladen. Die Karte bleibt auch auf
  Mittelklasse-Handys flüssig. Ab v0.3.1 gibt es während eines Laufs keinen Zeitgeber für Verweildauern
  mehr; keine neue Abfrage, kein neuer Verlaufsabruf. *(Ersetzt in v0.3.2: Höchstens ein Zeitgeber je Lauf
  für die Vorwert-Frist, nur bis Fristende oder erste echte Meldung, und einer für die Startfrist auf dem
  startenden Gerät; sonst keine Zeitgeber, keine relative Zeit. Für AC-155 höchstens ein zusätzlicher
  Verlaufsabruf je Laden der Karte, ab dem Startzeitpunkt des Plans, nur Zustandswechsel ohne Attribute;
  keine periodische Abfrage.)*
- **Datenschutz:** Keine Daten verlassen HA; keine externen Ressourcen (Schriften, Bilder, Tracking). Der
  Auftrags-Helfer enthält nur Raum-IDs, Wiederholungen und Startzeitpunkt (ab v0.3.1 ohne Bedeutung einer
  Reihenfolge); er ist für alle HA-Nutzer sichtbar, was gewollt ist.
- **Barrierefreiheit:** Tastaturbedienung, zugängliche Namen, Fokus sichtbar, Kontrast WCAG AA,
  `prefers-reduced-motion` respektiert, Zustände nicht nur über Farbe vermittelt. Ab v0.3.1 entfallen
  Ziehgeste und Umordnungs-Tasten (weniger Tab-Stopps: Chips → Einstellungen → Start); der
  Gewählt-Zustand der Chips bleibt über das Häkchen ohne Farbe erkennbar.
- **Wartbarkeit (v0.3.1):** Gegenstandslose Reihenfolge-Tests werden nur mit Verweis auf das entfallene
  bzw. geänderte AC entfernt; keine verbleibende Prüfung wird abgeschwächt.
- **Datenschutz (v0.3.2):** Keine neuen Daten außerhalb von HA; die Endzeit ist eine vorhandene
  Geräteentität; kein Speichern im Browser.
- **Barrierefreiheit (v0.3.2):** AC-152 (DOM-Reihenfolge, keine Ansageflut, reduzierte Bewegung), AC-158
  (Endzeit lesbar, Kontrast), AC-153 (Ergebnis nicht nur über Farbe), AC-147 (Wartezustand ohne eigene
  Ansage).
- **Wartbarkeit (v0.3.2):** Vorwert-Frist und Startfrist sind benannte Konstanten (keine Wiederverwendung
  der früheren 60-s-Konstante). Tests, die die alte Vorwert-Regel (AC-69) oder „erledigt“ im Rückfall
  prüfen, werden mit Verweis auf das geänderte AC angepasst; keine verbleibende Zusicherung wird
  abgeschwächt. Die Prüfbeispiele aus AC-155, AC-164 und AC-165 werden als Ereignisfolgen in Tests
  aufgenommen.
- **Wartbarkeit:** Jede Release-Stufe ist einzeln testbar; Tests laufen gegen ein simuliertes HA
  (Mock-HA, `pnpm ha:up`) mit den Referenzdaten von `vacuum.robert` sowie simulierten Verläufen von
  „Aktueller Raum" und Helferinhalten, ohne echte Tokens oder Geräte.
- **Kompatibilität:** HA ab 2026.3 (Annahme, siehe Offene Punkte); Auslieferung als HACS-Dashboard-Plugin.

## UI-Anforderungen

- Designsprache nach `docs/design/apple-design-principles.md` und ADR 0002/0005: ruhig, gruppierte
  Bereiche, klare Hierarchie (Status oben, Hauptaktion prominent), HA-Theme-Variablen statt fester Farben.
- Hauptansicht: Status, Akku, Fortschritt, Fehler, Steueraktionen; ab v0.2 Kartenbild; ab v0.3 Raumchips
  und während eines Laufs die Auftragsanzeige anstelle bzw. oberhalb der Raumauswahl.
  Einstellungen und Wartung in klar getrennten, einklappbaren Gruppen bzw. Nebenansichten.
- Auftragsanzeige: Liste ohne Nummern nach Art einer gruppierten Liste, Zeilen in Reihenfolge der
  Raumliste; Status je Raum mit Symbol und Text (offen, läuft, erledigt), aktiver Raum hervorgehoben;
  kein „Nächster“ (geändert v0.3.1). *(Geändert v0.3.2: Zeilen nach Status sortiert, läuft, offen,
  erledigt, innerhalb der Gruppe in Raumlisten-Reihenfolge (AC-150); Wartezustand „Roboter startet …“,
  Ergebnis „Lauf beendet“ und Endzeit, siehe Abschnitt „Änderungen v0.3.2“.)*
- Raum-Chips (ab v0.3.1): gewählter Chip mit Häkchen statt Positionszahl, keine Reihenfolge-Liste.
- Zustände: Laden (Platzhalter mit fester Fläche), Leer (erklärender Text), Fehler (hervorgehoben,
  mit Handlungshinweis), Nicht verfügbar (gedämpft, Aktionen gesperrt).
- Hell/Dunkel gleichwertig; kurze, dezente Animationen, bei reduzierter Bewegung abgeschaltet.

## Offene Punkte / Annahmen

- **Spike-Gate G-1 (vor v0.3):** Liefert `roborock.get_maps` aus der Karte heraus zuverlässig Raum-IDs
  und -Namen (Aktionsantwort im Frontend), und ist `app_segment_clean` mit Wiederholungen beim S8 MaxV
  Ultra wirksam? Ergebnis in einem ADR festhalten. Raumgrenzen werden ausdrücklich nicht benötigt.
  **Erledigt (2026-12-22, ADR 0006 Nachtrag):** ja, auch für Nicht-Admins; Wiederholungen wirken;
  ungültige Segment-IDs lassen den Aufruf fehlschlagen. Offen: Mehrkartenfall (nur „Map 0“ vorhanden).
- **Spike-Gate G-2 (vor Teil „je Raum" in v0.4):** Sind Einstellungen je Raum in einem Lauf über die
  Core-Integration möglich? Bestätigte Annahme: vermutlich nein → Rückfall auf nacheinander laufende
  Einzelläufe (AC-52/53). **Teilweise (2026-12-22):** `app_segment_clean` nimmt nur Segmente und
  Wiederholungen an; der Reinigungsmodus gilt nur für einen Lauf. Raumweise Werte (G-2a/b) offen.
- **Spike-Gate G-3 (vor Auftragsanzeige in v0.3):** (a) Liefert eine Entität bzw. ein Attribut der
  Core-Integration die Raumliste des laufenden Auftrags? Falls ja, ersetzt bzw. ergänzt sie den Helfer
  auch für Fremdstarts. (b) Hält der Roboter die gesendete Reihenfolge ein oder optimiert er selbst
  (ggf. abhängig von einer App-Einstellung)? (c) Wie verhalten sich Wiederholungen (Raum für Raum oder
  ganzer Durchgang erneut)? (d) Wie zuverlässig ist „Aktueller Raum" bei Durchfahrten, und stimmen seine
  Werte mit den Raumnamen aus `get_maps` überein? Ergebnis in einem ADR; AC-73 bis AC-75 werden danach
  ggf. präzisiert. **Erledigt (2026-12-22):** (a) nein, Helfer bleibt; (b) Reihenfolge wird eingehalten;
  (c) je Raum hintereinander; (d) Durchfahrten erscheinen, Namen stimmen exakt. AC-73 bis AC-77
  präzisiert, neu AC-117 bis AC-120.
  **Korrigiert (2026-12-23, v0.3.1):** (b) ist widerlegt. Die Reihenfolge kommt aus der Roborock-App, die
  Reihenfolge im Befehl wird ignoriert; der Spike-Befund beruhte vermutlich auf einem Zufallstreffer mit
  der App-Reihenfolge (Abschnitt „v0.3.1 Änderung“).
- **Bestätigt (Nutzerentscheidung 2026-12-22):** Standard-Reinigungsmodus in einem `input_select`-Helfer
  (AC-112, AC-121); er gilt für Raumreinigung und Start aus `docked`/`idle`, nie beim Fortsetzen
  (AC-113, AC-116); scheitert der Moduswechsel, wird nicht gestartet (AC-114); nach Stopp fragt ein Dialog
  (AC-119).
- **Zur Abnahme:** Beschriftung „Ganze Reinigung starten“ (AC-119); Schreibrecht von Nicht-Admins auf
  den `input_select`-Helfer (AC-121); Geräte-Register für Nicht-Admins (G-1f/U-1, bis dahin bleibt der
  Namens-Rückfall für das Dock).
- **Annahme entfallen (v0.3.1):** „Durchfahrten dauern unter 60 Sekunden (AC-73, AC-77)“; die 60-s-Regel
  ist gestrichen.
- **Bestätigt (Nutzerentscheidung 2026-12-23, v0.3.1):** Häkchen statt Zahl am gewählten Chip; erneut
  gemeldeter erledigter Planraum wird wieder „läuft“; keine 60-s-Regel, auch ohne Plan; kein Hinweistext
  zur Reihenfolge in der Karte (nur README und Release-Notiz); Rückfall-Hinweis „Auftrag nicht bekannt“;
  Auftragsliste in Reihenfolge der Raumliste; Abschluss nur, wenn alle Planräume besucht wurden;
  Versionsnummer 0.3.1.
- **Annahme (v0.3.1):** Der Abruftakt von „Aktueller Raum“ (ca. 34–42 s) gilt für das Referenzgerät;
  andere Geräte oder Integrationsversionen können abweichen.
- **Bestätigt (Nutzerentscheidung 2026-12-23, v0.3.2):** Vorwert zählt bei Wertwechsel oder nach zwei
  Aktualisierungszyklen; keine Raumliste ohne Plan; altes Ergebnis verschwindet auf dem startenden Gerät
  sofort nach dem Start-Aufruf; Rückblick nach Neuladen so weit, wie der Plan im Helfer alt ist, ohne Plan
  keine Anzeige; Versionsnummer 0.3.2. Keine offenen Entscheidungen.
- **Zur Abnahme am Gerät (v0.3.2):** Vorwert-Frist **85 s** (reine Zeit im Zustand `cleaning` ab
  Laufbeginn) und Startfrist **90 s** (AC-166) sind festgelegt, nicht ausdrücklich bestätigt; Bestätigung
  bzw. Anpassung am Referenzgerät. Ebenso Platzhalterfreies Laden im Ruhezustand (AC-155, ui-designer).
- **Offen (architect, v0.3.2):** Das genaue Erkennungsmerkmal des Sensors „Letztes Reinigungsende“ am
  Referenzgerät (AC-156) sowie die Mechanik für das Ergebnis nach Neuladen (AC-155).
- **Bestätigt (Nutzerentscheidungen 2027-01-02, v0.4.3):** OP-1 bis OP-6 (Teil A; OP-6 C: `show_job_mode` fehlt =
  aus, neue Karten = an), F-1 bis F-5, A-4, E-5, S-1, S-2 (Teil B); gemeinsames Release v0.4.3. Vom Nutzer nicht
  widersprochen und übernommen: K-8 (Lauf ohne Plan nach einem Heimfahrt-Ende bleibt auch live ausgeblendet, das
  Ergebnis bleibt stehen), K-9 (kein Hinweis bei `charging`), Endzeit = letztes `docked` (AC-323), Fenster auch
  bei vollständig besuchter Raumliste (AC-325), Grenzwerte inklusiv (AC-335, AC-336), `idle` ohne vorheriges
  `docked` beendet sofort (AC-338), Wortlaut der Zusatztexte (AC-329), Rückfall auf das Fenster (AC-346),
  dieselbe Regel im Replay (AC-347), Meldungen derselben Sekunde (AC-348).
- **Entschieden (ADR 0009, 0010):** Herkunft des Laufmodus aus den Gerätewerten, Helfer bleibt Format 1
  (AF-1 Option A); Schalt-Option `show_job_mode` (Entscheidung 2); Unterbrechung mit Fenster 360 s (AF-2);
  Plan-Höchstalter 600 s (AF-3); Plan-Verwerfung über den Status nur bis zur ersten Unterbrechung (AF-4); Replay
  und Ausblende-Regel unverändert (AF-5); Stopp/„Zum Dock“ aus der Karte lokal, Grenze A-5 (AF-6); neuer Start
  während einer Unterbrechung über den neu geschriebenen Plan (AF-7); Lauf-Ende über `returning_home` mit 1 s
  Toleranz und stehendem Ergebnis (AF-8).
- **[Festgelegt] (v0.4.3, nicht ausdrücklich bestätigt):** Bezeichnungen des Wisch-Modus, Teilwerte je Modus,
  Kompaktschwelle 320 px, AC-289, AC-291, AC-299, AC-302, AC-303, AC-305, AC-306, AC-311, AC-313 bis AC-315
  (Teil A); AC-320, AC-330, AC-331, AC-337 bis AC-340, Erkennung des neuen Starts am neu geschriebenen Plan
  (AC-341), Definition des Heimfahrt-Status (AC-342) (Teil B).
- **Annahmen (v0.4.3, vom Nutzer akzeptiert):** A-1 Wiederholungen sind keine eigene Runde; A-2 Raumwechsel
  während einer Unterbrechung sind kein Raumbesuch (AC-330); A-3 (eingeschränkt) Neustart von außen im Fenster
  ist eine Fortsetzung (AC-326), nicht nach einer Rückfahrt mit Heimfahrt-Status (AC-345); A-5 [Grenze] ein
  Beenden aus der Karte sehen andere Kopien erst beim nächsten beendenden Zustandswechsel bzw. nach dem Fenster
  (AC-327); A-6 `returning_home` kennzeichnet die letzte Rückfahrt, belegt nur für ein Modell und eine Firmware.
- **Am Gerät nicht geprüft (G-5, v0.4.3):** Ganz-Haus-Start (G-5 b; ohne Nachholen vor der Abnahme README-Grenze
  „Modus bei Start ohne Raumauswahl am Gerät noch nicht geprüft“, negativ → ADR 0009 Option C); Start aus der App
  mit Wischen bzw. Zwischenwäsche; in der App abweichend gewählte Saugstärke; raumindividuelle Modi der App.
- **Gate G-6, offen (v0.4.3):** (c) Neuladen und (d) zweites Gerät während Unterbrechung, Nacharbeit und nach dem
  Ende; (e)/(h) Nachladen mitten im Lauf (Vorkommen, Dauer, Statuswert); (f)/(i) Stopp und „Zum Dock“ aus der
  Karte bzw. der App (Folgezustände, Statuswert, Anzeige auf zweitem Gerät); (g) Endzeit gegenüber „Letztes
  Reinigungsende“; (j) Versatz zwischen Vacuum- und Statusmeldung und zwischen Geräten. Fällt G-6 anders aus,
  werden AC-323, AC-327, AC-332, AC-342, AC-345, AC-347 bzw. AC-348 nachgezogen.
- **Risiken (v0.4.3):** Ergebnis ohne Heimfahrt-Status bis zu 6 Minuten verzögert; ein Modell, das
  `returning_home` auch beim Nachladen oder zur Zwischenwäsche meldet, beendet den Lauf zu früh; Karten mit und
  ohne Status-Sensor zeigen das Ende unterschiedlich früh; Bestands-Dashboards sehen die Laufmodus-Zeile erst nach
  Einschalten der Option (README-Hinweis).
- **Bekannte Grenzen (v0.4.3, README):** Laufmodus braucht den HA-Verlauf (Recorder) der Mode-Entitäten;
  Wiederaufnahmefenster verzögert das Ende ohne Heimfahrt-Status; Nachladen bzw. Wäsche über 6 Minuten teilt den
  Lauf; Grenze A-5 nach Stopp aus der Karte; Helfer überschrieben ohne neuen Lauf; Plan-Höchstalter 600 s;
  Modellabhängigkeit von `returning_home`; unterschiedliches Verhalten von Fenster-Ende und Heimfahrt-Ende bei
  einem folgenden Lauf ohne Plan.
- **Bekannte Grenzen (v0.3.1, in README dokumentieren):** „Zum Dock“ nach dem Besuch aller Planräume
  erscheint als „Abgeschlossen“; ein nie gemeldeter Planraum führt zu „Abgebrochen“; erfasste Durchfahrten
  können Planräume vorzeitig als besucht markieren; „x von n erledigt“ kann kurz um eins zurückgehen
  (AC-75).
- **Offen (architect, v0.3.1):** Darstellung einer doppelten ID in einem von Hand geschriebenen Helfer
  (Empfehlung: einmal).
- **Zur Abnahme (v0.3.1):** Am Gerät mit dem kleinsten Raum prüfen, ob er mindestens einmal gemeldet wird.
- **Erledigt (v0.4.3, G-6 a):** Beim Mopp-Waschen mitten im Lauf meldet das Referenzgerät `returning` →
  `docked` → `cleaning` (Stationsphase 225 s bzw. 228 s); behandelt als Unterbrechung mit
  Wiederaufnahmefenster (AC-321 ff., ADR 0010).
- **Bestätigt:** Saugstärke hängt an `fan_speed`/`fan_speed_list` der Vacuum-Entität (Attribute von
  `vacuum.robert`); keine eigene Select-Entität.
- **Bestätigt:** Auftrag wird über einen vom Nutzer angelegten Text-Helfer geteilt; ohne Helfer und bei
  Fremdstarts gilt der Rückfall ohne „Nächster"; Status je Raum nur offen/läuft/erledigt plus
  Gesamtfortschritt.
- **Bestätigt:** Ladezustand der Karte mit Wechsel auf „Nicht verfügbar" nach 10 Sekunden (AC-88/89).
- **Bestätigt:** Automatischer Zuschnitt des transparenten Kartenbildrandes in v0.2.2 (AC-92 bis AC-101).
- **Annahme:** Grenzwerte des Zuschnitts (2 % Sicherheitsrand, Verhältnis 1/2 bis 2/1, Höhenbegrenzung
  60 % der Fensterhöhe unter 800 px Containerbreite, Schwelle 10 % für Folgebilder) und das Verhalten im
  Rückfall sind Arbeitsstand; Details siehe Annahmen zu AC-92 bis AC-101. Prüfung am echten Gerät in der
  Abnahme (Referenz: Nutzer-Screenshot v0.2.0).
- **Bestätigt:** In v0.2.3 bleiben dünne Ausläufer am Rand des Grundrisses beim Zuschnitt unberücksichtigt
  (Nutzerfeedback zu v0.2.2, AC-102 bis AC-109).
- **Annahme (v0.2.4, Maintainer-Entscheidung):** Grenzwerte der Ausläufer-Erkennung ab v0.2.4:
  Zackenschwelle 10 % der Höchstfüllung, Kappungsgrenze 20 % je Seite bezogen auf den Inhaltsbereich,
  Plausibilitätsgrenze 20 % (unverändert). Arbeitsstand, an echtem Grundriss gemessen: 10 %/20 %; die
  Werte von v0.2.3 (2 %/12 %) wirkten dort kaum. Begründung und Messwerte siehe Annahmen zu AC-102 bis
  AC-109.
- **Bestätigt (v0.2.5, Nutzerentscheidung):** Kartenwechsel bei `cleaning`, `paused` und `returning`
  gesperrt (AC-29); bei `unavailable`/`unknown` des Selects deaktivierter Wähler mit Hinweis (AC-110);
  Beschreibung im Kartenwähler nur mit ausgeliefertem Umfang (AC-111).
- **Offen:** Prüfung der Werte 10 %/20 % an weiteren echten Grundrissen, insbesondere mit schmalen oder
  kleinen Räumen am Rand (bekannte Grenze: können stärker beschnitten werden).
- **Zurückgestellt (Issue #5):** Roboter- oder Ladestationssymbole, die in einem dünnen Randbereich liegen
  und schmaler als die Zackenschwelle sind, können abgeschnitten werden (AC-108, Arbeitsstand: in Kauf
  genommen). Ab v0.2.4 betrifft das wegen der Zackenschwelle von 10 % übliche Symbolgrößen. Ein Symbolschutz
  (ADR 0007, Entscheidung 6B) wird nach dem Abschluss des vollständigen Featuresets (v0.5) angegangen.
- **Offen, nicht Teil von v0.2.3:** Konfigurationsoption für die Ausläufer-Erkennung (Ein/Aus oder
  Schwellen). Bei Bedarf als eigene Spec-Ergänzung bzw. Issue.
- **Annahme:** Die Bildpunkte des Kartenbilds sind für die Karte lesbar, weil das Bild von derselben
  HA-Instanz kommt; ist das nicht der Fall (z. B. abweichender Ursprung), greift AC-97.
- **Annahme:** Ein Text-Helfer hat eine begrenzte Länge (in HA höchstens 255 Zeichen); bei vielen Räumen
  reicht sie ggf. nicht (AC-64). Die kompakte Darstellung des Auftrags klärt der Architect.
- **Annahme:** Ein Lauf beginnt mit dem Wechsel in einen reinigenden Zustand; ein Plan gehört zum Lauf,
  wenn sein Startzeitpunkt kurz vor diesem Wechsel liegt. Toleranz klärt der Architect.
- **Annahme:** „Erledigt" wird aus dem Verlassen eines Raums abgeleitet; ein Raum, der nur kurz betreten
  wird, kann fälschlich als erledigt gelten (siehe G-3 d).
- **Annahme:** Ein Kartenbild enthält bereits die Roboterposition; „live" heißt: Aktualisierung im Takt
  der Integration, keine eigenen Positionsabfragen. Das Referenzgerät meldet das Flag MAP nicht; das
  Kartenbild kommt ohnehin aus der Image-Entität.
- **Annahme:** Abhängigkeiten zwischen Einstellungen (AC-49) und die Wirkung von `smart_mode`/`custom`
  (überschreiben sie andere Einstellungen?) ergeben sich aus der Integration; Klärung durch den Architect.
- **Annahme:** Locate und Spot-Reinigung werden trotz gemeldeter Fähigkeit nicht angeboten; vom Nutzer
  nicht ausdrücklich bestätigt.
- **Annahme:** Mindest-HA-Version 2026.3; vom Nutzer nicht ausdrücklich bestätigt.
- **Annahme:** Wiederholungen 1 bis 3, wie in der Roborock-App üblich. (Wirksamkeit von `repeat` am
  Gerät bestätigt, G-1c/G-3c.)
- Zwei Routinen-Buttons sind beim Nutzer nicht verfügbar; Routinen sind ohnehin nicht im Umfang.
