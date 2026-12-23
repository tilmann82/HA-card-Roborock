# Roborock Vacuum Card

Home-Assistant-Karte für Roborock-Saugroboter. Sie arbeitet mit der Core-Integration „Roborock“ von
Home Assistant und ist für den Roborock S8 MaxV Ultra ausgelegt.

## Die Roborock-Karte

Die Karte zeigt Kartenbild, Status, Akku, Fortschritt, Kartenwahl und die Steuerung (Start, Pause,
Stop, Zum Dock).

![Roborock-Karte im hellen Design: Kartenbild mit Roboterposition, Status „Docked“, Akku 80 %, Fortschritt 40 %, Kartenauswahl und die Tasten Start, Pause, Stop und Zum Dock](docs/images/roborock-card-light.png)

![Roborock-Karte im dunklen Design in Handybreite mit denselben Elementen](docs/images/roborock-card-dark.png)

## Funktionsumfang

- **v0.3:** Raumreinigung: Räume wählen, Reihenfolge per Tasten und Drag & Drop, Wiederholungen,
  Standardmodus- und Auftrags-Helfer (Plan geräteübergreifend teilen), Auftragsliste mit Zuständen,
  Stopp-Dialog, zusammenklappbarer Einstellungsbereich.
- **v0.2:** Kartenbild des Roboters mit Lade-, Leer- und Fehlerzustand, Kartenwahl bei mehreren Karten
  (während der Reinigung gesperrt), Anzeige des aktuellen Raums.
- **v0.1:** Status mit Akku, Reinigungsfortschritt und Roboterfehler; Steuerung mit Start/Fortsetzen,
  Pause, Stop und Zum Dock; Layout nach Kartenbreite, Hell/Dunkel über HA-Themes.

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
