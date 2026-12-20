# Roborock-Karte: Design-Richtung

Status: Entwürfe vom Nutzer freigegeben (2026-12-20), Eingabe für die ADR. Mock-ups: `docs/design/mockups/roborock-card/` (direkt im Browser
öffnen; Umschalter für Zustand und Hell/Dunkel, drei Größenklassen nebeneinander). Grundlage:
`apple-design-principles.md`.

## Entscheidungen (vom Nutzer vorgegeben)
- **Hero:** Kartenbild groß oben, darunter Status, Steuerung, Räume/Auftrag.
- **Luftig:** Touch-Ziele ≥ 44 px (Chips 44, Listenzeilen 52, Hauptaktion 56), Ränder 16/20/24 px.
- **Eine Hauptaktion:** gefüllte Taste wechselt Start / Pause / Fortsetzen (mit Raumauswahl: „2 Räume reinigen").
  Stop und Zum Dock sind getönte Sekundärtasten daneben; nicht sinnvolle Aktionen `disabled` (AC-16).
- **Raumstatus zurückhaltend:** läuft = Akzent (Tönung, halbfett, ● Läuft); erledigt = gedämpft mit ✓;
  offen = neutral, ○ Offen. „Nächster" als kleines Textetikett. Status immer Symbol + Text (AC-86).

## Tokens (nur HA-Variablen, mit Fallback)
| Rolle | Variable (Fallback) |
|---|---|
| Akzent / Text darauf | `--primary-color` (#0a64c8) / `--text-primary-color` (#fff) |
| Text, Text sekundär | `--primary-text-color`, `--secondary-text-color` |
| Fläche, Trennlinie | `--card-background-color`, `--divider-color` |
| Fehler | `--error-color` (#c62828) |
| Radius | `--ha-card-border-radius` (16 px); innen 14 (Listen, Tasten), 12 (Karte), 22 (Chips) |
Abgeleitet per `color-mix`: Fläche eingelassen = 6 % Text; Akzent-Tönung = 12 bis 16 % Akzent. Keine Hex-Werte
in Komponenten. Typo: Systemschrift, Title 28 (Status), Headline 17, Body 17, Subhead 15, Footnote 13; nur
Gewichte 500/600/700 sparsam, Zahlen `tabular-nums`. Material (Blur) nur für das Badge „Nicht aktuell" auf der Karte.
Bewegung: 200 bis 250 ms, `cubic-bezier(.32,.72,0,1)`, Tastendruck `scale(.97)`; bei reduzierter Bewegung aus.

## Layout je Größenklasse (Container-Breite der Karte, `@container`)
| Klasse | Breite | Aufbau |
|---|---|---|
| Kompakt | < 320 | Nur Kurzfassung: aktiver Raum, „x von n erledigt", Nächster; Hauptaktion + Icons ohne Text (AC-85) |
| Schmal | 320 bis 479 | Einspaltig: Karte, Status, Hauptaktion (volle Breite), Stop/Dock 2-spaltig, Chips bzw. Auftragsliste |
| Mittel | 480 bis 799 | Einspaltig, Karte volle Breite, Steuerung eine Zeile (Haupt 2fr, Stop 1fr, Dock 1fr) |
| Breit | ≥ 800 | Zwei Spalten: Karte links (1,25fr); rechts Status, Steuerung, Plan/Chips (AC-84) |
v0.1 hat noch kein Kartenbild: Status links, Steuerung rechts (breit), sonst gestapelt.
Einstellungen: Gruppen „Saugen" und „Wischen" untereinander, ab 800 nebeneinander.

## Zustände
- **Steuerung:** angedockt, reinigt, pausiert, Fehler (Banner mit Titel + Handlungshinweis, `role="alert"`),
  nicht verfügbar (Hinweis, alles gesperrt), laden (Skeleton mit fester Fläche).
- **Auftrag:** Auswahl (Chips mit Reihenfolge-Nummer), läuft, abweichend (Textwarnung, AC-73), abgeschlossen,
  abgebrochen (kein „Nächster", Unterbrechungsstelle benannt), Rückfall ohne Plan („Reihenfolge nicht bekannt",
  ohne Nummern), Rückfall ohne Verlauf (nur aktiver Raum), nicht aktuell (Badge + Hinweiszeile), laden.
- **Einstellungen:** normal, nur Saugen (Wisch-Intensität deaktiviert + Erklärung), unbekannter Wert (Rohwert
  kursiv wählbar), eine Entität nicht verfügbar (nur diese gesperrt), Saugstärke ausgeblendet, laden.

## A11y-Hinweise
- Chips `aria-pressed`; Auftragsliste `<ol>`, Zeile mit Label „<Raum>, <Status>, <i> von <n>" (AC-86).
- Fortschritt `role="progressbar"` mit Wert; Statuswechsel des aktiven Raums über `aria-live="polite"`, nicht je
  Prozentschritt (AC-87). Optionsgruppen `radiogroup`/`radio` mit Pfeiltasten; Aufklapper `aria-expanded`.
- Sichtbarer Fokusring 3 px Akzent; Kompakt-Tasten behalten `aria-label`. Kontrast der Fallbacks ≥ 4,5:1,
  Fehlertext auf Tönung ≥ 4,5:1 (Hell #c62828, Dunkel #ff8a80). `prefers-contrast: more` verstärkt den Rand.

## Designfragen (mit der Freigabe der Entwürfe übernommen; die Mock-ups setzen jeweils die Empfehlung um)
1. **Kontrast des Akzents:** HA-Standard `--primary-color` (#03a9f4) trägt weißen Text nur mit ~2,6:1.
   Empfehlung: Text auf gefülltem Akzent über `--text-primary-color`; im Editor Hinweis, wenn das Theme zu hell
   ist, und Primärtaste ab Kontrast < 3:1 auf getönte Variante mit Akzenttext zurückfallen lassen.
2. **Fehlerzustand und Hauptaktion:** Soll „Start" im Fehlerfall aktiv bleiben? Empfehlung: aktiv lassen
   (Nutzer behebt den Fehler und startet erneut), Fehlerbanner direkt darüber; HA liefert keinen Fehler-Reset.
3. **Saugstärke (8 Optionen):** Kacheln (2/4 Spalten) statt Dropdown. Empfehlung: Kacheln, da alles auf einen
   Blick wählbar ist; Fallback auf native `<select>`, falls der Roboter > 8 Werte meldet.
4. **Einstellungen im Hauptbild:** einklappbar unter der Steuerung (Standard: eingeklappt) oder eigene
   Nebenansicht? Empfehlung: einklappbar, eingeklappt, damit die Hauptansicht eine Aufgabe behält.
