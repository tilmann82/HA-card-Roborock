# Roborock Vacuum Card

Home-Assistant-Karte für Roborock-Saugroboter. Sie arbeitet mit der Core-Integration „Roborock“ von
Home Assistant und ist für den Roborock S8 MaxV Ultra ausgelegt.

## Die Roborock-Karte

Die Karte zeigt Kartenbild, Status, Akku, Fortschritt, Kartenwahl und die Steuerung (Start, Pause,
Stop, Zum Dock).

![Roborock-Karte im hellen Design: Kartenbild mit Roboterposition, Status „Docked“, Akku 80 %, Fortschritt 40 %, Kartenauswahl und die Tasten Start, Pause, Stop und Zum Dock](docs/images/roborock-card-light.png)

![Roborock-Karte im dunklen Design in Handybreite mit denselben Elementen](docs/images/roborock-card-dark.png)

## Das macht die Karte aus

- **Direkt mit der Core-Integration:** Es ist keine zusätzliche Integration nötig. Die Karte ordnet die
  Entitäten des Geräts automatisch zu, liest Räume und Kartenbild aus der Integration und lässt sich im
  Editor von Hand korrigieren.
- **Der Lauf im Blick:** Die Auftragsliste zeigt je Raum, ob er läuft, offen oder erledigt ist, mit
  Fortschritt. Auch ein Start für das ganze Haus füllt die Liste mit allen Räumen.
- **Gleicher Stand auf jedem Gerät:** Mit einem Auftrags-Helfer sehen alle Dashboards denselben Lauf.
- **Sicher bedienen:** Ein Stopp-Dialog, klare Sperrzustände (zum Beispiel die Wisch-Intensität im Lauf)
  und eine Startfrist, die auf den Status des Roboters achtet.
- **Dock im Griff:** Mopp-Trocknung, Moppwäsche, Staubentleerung und Kindersicherung lassen sich direkt in
  der Karte schalten.
- **Anpassbares Layout:** Bereiche ein- und ausblenden, Vorlagen mit Karte links oder rechts, Spaltenanteil
  nach dem Grundriss und eine Kartenhöhe, die zur Breite oder zur Rasterhöhe passt.
- **Zugänglich und theme-treu:** Bedienbar mit Tastatur und Screenreader, Hell und Dunkel über die
  Themes von Home Assistant, reduzierte Bewegung wird beachtet.

## Architektur

Wie die Karte technisch umgesetzt ist (Schichten, Datenfluss, Lauf-Erkennung, Auftrags-Helfer, Layout-System,
Tests, Grenzen), steht in der [Architekturdokumentation](docs/architecture.md). Die einzelnen Entscheidungen
sind als ADRs unter [docs/adr/](docs/adr/) festgehalten.

## Funktionsumfang

- **v0.3:** Raumreinigung: Räume wählen (die Reihenfolge bestimmt die Roborock-App), Wiederholungen für
  alle gewählten Räume, Standardmodus- und Auftrags-Helfer (Plan geräteübergreifend teilen),
  Auftragsliste mit Zuständen (enthalten / läuft / erledigt), Stopp-Dialog, zusammenklappbarer
  Einstellungsbereich.

- **v0.2:** Kartenbild des Roboters mit Lade-, Leer- und Fehlerzustand, Kartenwahl bei mehreren Karten
  (während der Reinigung gesperrt), Anzeige des aktuellen Raums.
- **v0.1:** Status mit Akku, Reinigungsfortschritt und Roboterfehler; Steuerung mit Start/Fortsetzen,
  Pause, Stop und Zum Dock; Layout nach Kartenbreite, Hell/Dunkel über HA-Themes.

### Änderungen in v0.3.1

Räume ohne Reihenfolge: Die Karte lässt keine Reihenfolge mehr festlegen (kein Drag & Drop, keine
Tasten) und zeigt in der Auftragsliste je Raum nur noch enthalten, läuft oder erledigt. Die Reihenfolge
bestimmt die Roborock-App; die Karte kann sie derzeit weder lesen noch setzen. Wiederholungen gelten für
alle gewählten Räume. Gespeicherte Aufträge aus v0.3.0 bleiben gültig. Bekannte Grenzen: siehe
„Bekannte Grenzen“ in der Kartendokumentation (`cards/roborock/README.md`).

### Änderungen in v0.3.2

Auftragsanzeige: Nach dem Start zeigt die Karte einen Wartehinweis, bis der Roboter loslegt, und am Ende
die Pille „Lauf beendet“. Das Ergebnis des letzten Laufs bleibt bis zum nächsten Lauf sichtbar, auch nach
dem Neuladen. Neu ist eine Endzeit-Zeile über die optionale Entität `entities.last_clean_end` (wird
automatisch erkannt). Die Auftragsliste sortiert sich mit kurzer Animation um. Bekannte Grenzen: siehe
„Bekannte Grenzen“ in der Kartendokumentation (`cards/roborock/README.md`).

### Änderungen in v0.3.3

Ganzes Haus: Ein Start ohne Raumauswahl füllt die Auftragsliste mit allen Räumen der gewählten Karte,
mit Kennzeichnung und gleicher Sortierung wie bei gewählten Räumen. Der Auftrags-Helfer (`input_text`)
muss auf höchstens 255 Zeichen Länge eingestellt werden (sonst gilt 100): bei 255 etwa 79 Räume, bei 100
etwa 27. Ist der Helfer zu kurz, erscheint „Helfer zu kurz“ und die Anzeige nur auf dem startenden Gerät.
Bekannte Grenzen: siehe „Bekannte Grenzen“ in der Kartendokumentation (`cards/roborock/README.md`).

### Änderungen in v0.3.4

Laufende bei „Ganzes Haus“: Wurden alle Räume gemeldet, zeigt die Karte „Abgeschlossen“. Wurde ein Raum nie
gemeldet, steht dort „Lauf beendet“ und der Raum zeigt neutral „nicht gemeldet“ (kein Fehler). Im
Ergebnis stehen erledigte Räume zuerst. Außerdem wartet die Taste „Start“ jetzt 90 Sekunden auf den
Roboter, bevor „Keine Rückmeldung vom Gerät“ erscheint (vorher 20 Sekunden, das war bei langsam startenden
Robotern zu kurz).

### Änderungen in v0.4.0

Eine Start-Taste: Der Knopf „Räume reinigen“ entfällt. Die Taste „Start“ zeigt „Alle Räume reinigen“, wenn
keine Räume gewählt sind, und „Ausgewählte Räume reinigen (n)“, wenn Räume gewählt sind; bei pausiertem
Roboter heißt sie „Fortsetzen“. Im Einstellungsbereich gibt es neu die **Saugstärke** und die
**Wisch-Intensität** (je nach Reinigungsmodus sichtbar; Änderungen werden nach einer Sekunde Ruhe einmal
gesendet), außerdem ist die Reihenfolge Modus, Saugstärke, Wisch-Intensität, Wiederholungen. Die Wisch-Intensität
braucht eine `select`-Entität (wird automatisch erkannt oder im Editor zugeordnet). Bekannte Grenzen: siehe
„Bekannte Grenzen“ in der Kartendokumentation (`cards/roborock/README.md`).

### Änderungen in v0.4.3

Der Auftrag zeigt auf Wunsch eine Zeile mit dem Reinigungsmodus des Laufs (Option `show_job_mode`; bei
bestehenden Karten aus, bei neu angelegten an; Schalter im Editor-Aufklapper „Layout“). Neue Rolle „Wisch-Modus“.
Der letzte Auftrag bleibt bei Unterbrechungen durch Moppwäsche oder Staubentleerung erhalten (Fenster 6 Minuten).
Bekannte Grenzen: siehe „Bekannte Grenzen“ in der Kartendokumentation (`cards/roborock/README.md`).

### Änderungen in v0.4.2

Anpassbares Layout: Bereiche (Karte, Auftrag, Bedienung, Dock) einzeln ausblendbar, Vorlagen „Gestapelt“,
„Karte links“ und „Karte rechts“ (ab 800 px Kartenbreite, sonst einspaltig), Spaltenanteil 1:1, 3:2, 2:1 oder
automatisch nach dem Seitenverhältnis des Grundrisses, Kartenhöhe folgt der Breite (optional, mit Höchsthöhe)
oder füllt die feste Rasterhöhe. Ohne neue Optionen bleibt die Karte wie in v0.4.1. Einstellung im Editor
(Aufklapper „Layout“) oder per YAML: siehe Kartendokumentation (`cards/roborock/README.md`).

Details je Version: [cards/roborock/README.md](cards/roborock/README.md).

## Installation über HACS

Voraussetzung: Home Assistant ab Version 2026.12.0 und HACS.

1. In HACS oben rechts das Menü öffnen und *Benutzerdefinierte Repositories* wählen.
2. Die Adresse dieses Repos eintragen und als Kategorie **Dashboard** wählen.
3. Die Karte in HACS suchen und installieren (herunterladen).
4. Die Karte im Dashboard mit dem Typ `custom:roborock-card` einbinden.

## Konfiguration

Pflicht ist die `vacuum.*`-Entität des Roborock-Geräts; die übrigen Entitäten ordnet die Karte automatisch
zu und lassen sich bei Bedarf überschreiben. Alle Optionen mit Beispiel stehen in
[cards/roborock/README.md](cards/roborock/README.md#konfiguration). Der visuelle Editor bietet dieselben Felder.

## Fehler und Wünsche

Probleme und Ideen bitte als Issue im GitHub-Repository melden.

## Entwicklung

Die Karte entsteht testgetrieben mit einer Agentenkette (Software Factory). Aufbau, Ablauf und Hinweise
für Entwickler: [docs/entwicklung.md](docs/entwicklung.md).
