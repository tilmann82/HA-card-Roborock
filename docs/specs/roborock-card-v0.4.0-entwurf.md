# Spec (Änderung): Roborock-Karte v0.4.0 – Eine Start-Taste und Saug-/Wischstärke

- **Status:** Vom Nutzer freigegeben (2026-12-26): Entscheidungen OE-1 bis OE-6 sowie Konzept und Mock-up
  `docs/design/mockups/roborock-card/v0.4.0-bedienung.html`. Kein offenes Abnahme-Gate mehr (OE-7 entschieden: A); G-4 (a) bis (c) ist eine Nachprüfung am Gerät
  nach Release v0.4.0 (Nutzerentscheidung 2026-12-27); G-4 (d)/(e) sind
  eingearbeitet (2026-12-27).
  Die als **[Festgelegt]** markierten Annahmen gelten mit der Freigabe als bestätigt, sofern der Nutzer
  nichts anderes sagt. **[Vorschlag, architect]** markiert Punkte, deren Machbarkeit das ADR bestätigt.
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card.md`, Stand v0.3.4)
- **Datum:** 2026-12-26
- **Bezug:** `docs/specs/roborock-card.md` (AC-12, AC-14, AC-16, AC-34, AC-38 bis AC-53, AC-91,
  AC-112 bis AC-133, Backlog v0.4), `docs/specs/roborock-card-v0.3.3-entwurf.md` (AC-167 bis AC-181),
  ADR 0006, Mock-up `docs/design/mockups/roborock-card/v0.4.0-bedienung.html` (freigegebenes Konzept)

Kennzeichnung in diesem Dokument:

- **[Verbindlich]** = Entscheidung des Nutzers, nicht mehr zur Diskussion.
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird
  (steht unter „Offene Punkte / Annahmen“).
- **[Vorschlag, architect]** = fachlicher Vorschlag des requirements-interviewers; der architect prüft
  die Umsetzbarkeit und meldet Abweichungen zurück.
- **[Gate G-4]** = hängt vom Gerätetest des Nutzers ab; (a) bis (c) werden nach Release v0.4.0
  nachgeprüft, bis dahin gilt die Festlegung vorläufig.

## Problem

1. **Zwei Start-Tasten.** Bis v0.3.4 gibt es „Start“ (ganzes Haus) in der Bedienung und „Räume
   reinigen“ unter den Raum-Chips. Beide starten eine Reinigung, unterscheiden sich aber nur durch die
   Raumauswahl. Die Oberfläche ist dadurch doppelt, und man muss wissen, welche Taste wann gilt.
2. **Keine Saug- und Wischstärke.** Wer leiser saugen oder weniger Wasser auftragen will, muss in die
   Roborock-App wechseln. Die Karte bietet bisher nur den Standard-Reinigungsmodus (AC-121) und die
   Wiederholungen (AC-38).

## Nutzer & Kontext

Wie in `roborock-card.md`: Haushaltsmitglieder auf Handy, Wandtablet und Desktop. Gestartet wird meist
mit einem Tipp („einmal alles“ oder „nur Küche und Flur“). Stärken ändert man gelegentlich, z. B.
abends leiser oder bei empfindlichen Böden weniger Wasser, auch während einer laufenden Reinigung.

## Ziel & Erfolgskriterien

- **[Verbindlich]** Die Taste „Räume reinigen“ entfällt. Die Karte hat genau eine Start-Taste mit
  dynamischem Text: ohne Auswahl „Alle Räume reinigen“ (en: „Clean all rooms“), mit Auswahl
  „Ausgewählte Räume reinigen (n)“ (en: „Clean selected rooms (n)“), n = Anzahl der gewählten Räume.
- **[Verbindlich]** Saugstärke und Wisch-Intensität lassen sich in der Karte global und direkt am Gerät
  einstellen, auch während einer Reinigung.
- **[Verbindlich]** Angezeigt werden nur die Stärken, die für den maßgeblichen Reinigungsmodus relevant
  sind (bei „Nur Saugen“ nur die Saugstärke, bei „Nur Wischen“ nur die Wisch-Intensität, bei „Saugen und
  Wischen“ beide).
- **[Verbindlich]** Darstellung und Bedienung wie im freigegebenen Mock-up
  `docs/design/mockups/roborock-card/v0.4.0-bedienung.html`. Bei Abweichungen zwischen Mock-up und AC
  gelten die AC.
- Messbar (im Test nachstellbar): Ohne Auswahl löst die Taste genau einen `vacuum.start` aus (mit
  Ganz-Haus-Plan). Mit den Räumen A und C und 2 Wiederholungen zeigt sie „Ausgewählte Räume reinigen
  (2)“ und löst genau ein `app_segment_clean` mit den Segmenten A und C und `repeat` = 2 aus. Die Wahl
  „leise“ führt nach der Sende-Verzögerung zu genau einem Aufruf `vacuum.set_fan_speed` mit `quiet`;
  dreimal schnell hintereinander gewechselt führt ebenfalls zu genau einem Aufruf mit dem letzten Wert.
  Mit Modus `vacuum` ist nur die Auswahl „Saugstärke“ vorhanden.

## Umfang

## **Enthalten (v0.4.0):**

- Eine Start-Taste mit dynamischer Beschriftung samt Raumanzahl. Die Taste „Räume reinigen“ entfällt.
- Wiederholungen wirken nur bei Auswahl. Ohne Auswahl erscheint ein Hinweis.
- Stopp-Dialog (AC-119) nur ohne Auswahl.
- Saugstärke (Vacuum-Attribute) und Wisch-Intensität (Select des Geräts) im Bereich „Einstellungen“,
  global, wirken direkt am Gerät; sichtbar je nach maßgeblichem Reinigungsmodus.
- Einheitliches Bedienelement „Segment-Auswahl“ für Saugstärke, Wisch-Intensität und Wiederholungen
  (AC-203). Der Wiederholungsregler aus v0.3 wird dadurch ersetzt (Verhalten nach AC-38 unverändert).
- Sende-Verzögerung (Entprellung) für Saugstärke und Wisch-Intensität (AC-211 bis AC-216).
- Erkennung der Wisch-Intensität über das Gerät, mit Überschreiben in der Konfiguration bzw. im Editor.
- README: neue Bedienung und neue Einstellungen.

## **Ausdrücklich nicht enthalten:**

- **Modus oder Einstellungen je Raum.** **[Verbindlich]** Der Punkt ist verworfen (2026-12-26), auch in
  der Roborock-App nicht möglich. AC-51 bis AC-53 entfallen. Der Backlog-Eintrag „danach je Raum“ wird
  gestrichen. Es gibt keine Einzelläufe nacheinander.
- Wiederholungen je Raum.
- Wisch-Modus (Route, z. B. „standard/deep“). AC-42 gilt nur für die Wisch-Intensität. Der Wisch-Modus
  bleibt ohne Version im Backlog.
- Stärken in der Zusammenfassung der Kopfzeile „Einstellungen“. **[Verbindlich]** (OE-3 B): Die
  Kopfzeile bleibt wie in AC-129.
- Änderung des Wählers „Standard-Reinigungsmodus“ (AC-121 bleibt, inklusive Darstellung als natives
  Auswahlfeld und ohne Sende-Verzögerung). **[Verbindlich, 2026-12-26]** Das Mock-up zeigt an dieser Stelle
  eine Kachelauswahl; die Karte behält das Auswahlfeld (das Mock-up wird nicht geändert).
- Sende-Verzögerung für Wiederholungen: Sie lösen keinen Dienstaufruf aus (der Wert ist lokal in der Karte
  und wird erst beim Start gesendet) und wirken daher sofort.
- Eigene Standard-Helfer für Saugstärke und Wisch-Intensität. Sie kommen nur, wenn die Nachprüfung
  G-4 (a) nach Release zeigt, dass das Gerät die Werte nach dem Lauf zurücksetzt (dann Spec v0.4.x).
- Die Karte setzt Stärken nie selbst vor dem Start. Sie setzt sie nur, wenn der Nutzer sie wählt.
- Ausgeblendete Stärken werden nicht verändert oder zurückgesetzt; ihr Wert am Gerät bleibt erhalten
  (Ausnahme: ein noch ausstehender Wert nach AC-215).
- Änderungen am Auftrags-Codec (Format 1 bleibt unverändert).
- Anpassbare Oberfläche (nominell v0.4.2, siehe „Ausblick“; v0.4.1 bleibt für Nacharbeiten aus G-4 frei).

## Daten & Schnittstellen

| Bereich | Festlegung |
|---|---|
| Start ohne Auswahl | `vacuum.start` wie bisher beim Start ohne Auswahl (AC-116, AC-167 bis AC-172, AC-181): Standardmodus, Ganz-Haus-Plan, Wiederholung 1. |
| Start mit Auswahl | `vacuum.send_command` mit `app_segment_clean` wie in AC-38 (Segmente aufsteigend, `repeat`), Standardmodus nach AC-113. |
| Saugstärke | Vacuum-Attribute `fan_speed` und `fan_speed_list`; setzen über `vacuum.set_fan_speed`. Nur wenn `supported_features` FAN_SPEED (32) enthält (AC-48). |
| Wisch-Intensität | Select-Entität des Geräts (neue Rolle **Wisch-Intensität**). Erkennung über das Gerät wie die übrigen Rollen, überschreibbar im Schlüssel `entities` (YAML) bzw. im Editorfeld „Wisch-Intensität“. Optionen aus dem Attribut `options` der Entität, nie fest verdrahtet. Setzen über `select.select_option`. Wie erkannt wird, legt das ADR fest. |
| Sende-Verzögerung (neu) | Benannte Konstante, **1 s** Ruhe nach der letzten Wahl einer Stärke, bevor die Karte genau einen Aufruf mit dem zuletzt gewählten Wert sendet (OE-6 C). Je Auswahl (Saugstärke, Wisch-Intensität) unabhängig. **Ausstehender Wert** = gewählt, aber noch nicht gesendet. |
| Maßgeblicher Reinigungsmodus (neu) | Bestimmt, welche Stärken sichtbar sind (AC-206). **[Festgelegt]** Vacuum `docked`, `idle` oder `error`: der gültige Standard M aus dem Standardmodus-Helfer (AC-112), sonst der Zustand des Selects „Reinigungsmodus“. Vacuum `cleaning`, `paused` oder `returning`: der Zustand des Selects „Reinigungsmodus“ (Modus des laufenden Laufs). Begründung: Im Dock springt das Select auf `vac_and_mop` zurück (G-2), maßgeblich für den nächsten Start ist aber der Helfer. |
| Auftrag (geteilt) | Unverändert (Format 1). |
| Offline / nicht verfügbar | Kein Zwischenspeichern in der Karte über die Sende-Verzögerung hinaus. Angezeigt wird der Zustand aus HA bzw. während der Sende-Verzögerung der ausstehende Wert. |

**Zuordnung Modus → sichtbare Auswahlen** (Optionen des Selects „Reinigungsmodus“; Referenzgerät
S8 MaxV Ultra laut G-4 (d): `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`; weitere Optionen der
Integration auf anderen Geräten möglich):

**Gerätedaten G-4 (d), Referenzgerät (2026-12-27):** `fan_speed_list` = `quiet, balanced, turbo, max,
max_plus, off, smart_mode, custom` (entspricht AC-44); Select „Wisch-Intensität“ `options` = `off, mild,
standard, intense, extreme, smart_mode, custom`. Das Select „Wisch-Modus“ (`standard, deep, deep_plus,
fast, smart_mode, custom`) existiert, bleibt aber außerhalb von v0.4.0.

**Bezeichnungen der Stärken [Festgelegt]** (eigene Tabelle der Karte, de/en; jeder andere Wert erscheint
als lesbar aufbereiteter Rohwert, AC-45): Saugstärke `quiet` Leise/Quiet, `balanced` Ausgewogen/Balanced,
`turbo` Turbo/Turbo, `max` Max/Max, `max_plus` Max+/Max+, `off` Aus/Off, `smart_mode` Smart/Smart,
`custom` Benutzerdefiniert/Custom. Wisch-Intensität `off` Aus/Off, `mild` Mild/Mild, `standard`
Standard/Standard, `intense` Intensiv/Intense, `extreme` Extrem/Extreme, `smart_mode` Smart/Smart,
`custom` Benutzerdefiniert/Custom. `off`, `smart_mode` und `custom` erscheinen nicht als Segmente,
ihre Bezeichnung nur als aktueller Wert neben der Beschriftung (AC-220, OE-7 A).

| Modus (Option) | Bezeichnung (de) | Saugstärke | Wisch-Intensität | Status |
|---|---|---|---|---|
| `vacuum` | Nur Saugen | sichtbar | ausgeblendet | [Verbindlich] |
| `mop` | Nur Wischen | ausgeblendet | sichtbar | [Verbindlich] |
| `vac_and_mop` | Saugen und Wischen | sichtbar | sichtbar | [Verbindlich] |
| `custom` | Benutzerdefiniert | sichtbar, **gesperrt** (AC-219) | sichtbar, **gesperrt** (AC-219) | [Festgelegt], G-4 (e): am Gerät nicht einstellbar |
| `smart_mode` | Smart (SmartPlan) | sichtbar, **gesperrt** (AC-219) | sichtbar, **gesperrt** (AC-219) | [Festgelegt], G-4 (e): am Gerät nicht einstellbar |
| jede andere, der Karte unbekannte Option (z. B. `mop_after_vacuum`, vom Referenzgerät nicht angeboten, G-4 e) | Rohwert | sichtbar | sichtbar | [Festgelegt] |
| kein Modus ermittelbar (Select fehlt, `unavailable`, `unknown`, kein gültiger Standard und kein Select-Zustand) | – | sichtbar | sichtbar | [Verbindlich] |

Die Tabelle gilt nur für Auswahlen, die nach AC-194/AC-196/AC-199 überhaupt angezeigt würden (Entität
bzw. FAN_SPEED vorhanden).

## Akzeptanzkriterien

Neu sind AC-182 bis AC-220 (AC-204 entfallen). Änderungen an bestehenden AC stehen in der Übersicht am
Ende.

*Eine Start-Taste*

- **AC-182:** Given die Vacuum-Entität unterstützt START und ist `docked` oder `idle`. When kein Raum
  ausgewählt ist, Then zeigt die einzige Start-Taste „Alle Räume reinigen“ (en: „Clean all rooms“). When
  n ≥ 1 Räume ausgewählt sind, Then zeigt sie „Ausgewählte Räume reinigen (n)“ (en: „Clean selected
  rooms (n)“), z. B. „Ausgewählte Räume reinigen (3)“; auch bei n = 1 bleibt der Wortlaut gleich, nur
  die Zahl ändert sich.
- **AC-183:** Given die Karte zeigt den Raumbereich (AC-33) oder dessen Leer- oder Fehlerzustand (AC-34).
  When die Karte angezeigt wird, Then gibt es keine Taste „Räume reinigen“ mehr. Die Karte hat genau eine
  Start-Taste im Bereich Bedienung.
- **AC-184:** Given der Nutzer wählt einen Raum ab bzw. hinzu. When sich die Anzahl der gewählten Räume
  ändert, Then wechselt die Beschriftung sofort und ohne Neuladen (z. B. von „Ausgewählte Räume reinigen
  (2)“ zu „(3)“ bzw. bei 0 zu „Alle Räume reinigen“). Der zugängliche Name der Taste ist gleich dem
  sichtbaren Text. Die Breite der Taste darf sich ändern, die anderen Steuertasten springen aber nicht in
  eine andere Zeile, solange die Container-Breite gleich bleibt. Der Text wird nie abgeschnitten; ein
  Zeilenumbruch auf Handybreite ist erlaubt.
- **AC-185:** Given kein Raum ist ausgewählt und das Vacuum ist `docked` oder `idle`. When der Nutzer
  „Alle Räume reinigen“ auslöst, Then verhält sich die Karte wie beim Start ohne Auswahl in v0.3.4:
  Standardmodus nach AC-116, Ganz-Haus-Plan nach AC-167 bis AC-172, genau ein `vacuum.start`, Startfrist
  nach AC-181. Es wird kein `app_segment_clean` gesendet.
- **AC-186:** Given n ≥ 1 Räume sind ausgewählt, Wiederholungen = r und das Vacuum ist `docked` oder
  `idle`. When der Nutzer „Ausgewählte Räume reinigen (n)“ auslöst, Then setzt die Karte den Standardmodus
  nach AC-113/AC-114, sendet genau ein `app_segment_clean` nach AC-38 mit genau den gewählten Räumen und r
  Wiederholungen, schreibt den Auftrag nach AC-65/AC-118, und das Ergebnis folgt AC-41/AC-117. Es wird kein
  `vacuum.start` gesendet.
- **AC-187 [Verbindlich, OE-2 A]:** Given das Vacuum ist `paused`. When die Karte angezeigt wird, Then
  zeigt die Taste „Fortsetzen“ (wie bisher), unabhängig von einer Auswahl. Auslösen ruft `vacuum.start`
  auf, ohne das Select „Reinigungsmodus“ zu verändern (AC-116), und ohne neuen Plan. Eine bestehende
  Auswahl bleibt erhalten und wird nicht gesendet. Ist mindestens ein Raum ausgewählt, steht an der Taste
  der Hinweis „Auswahl gilt ab dem nächsten Start“ (en: „Selection applies to the next start“), per
  `aria-describedby` zugeordnet. Ohne Auswahl erscheint der Hinweis nicht.
- **AC-188 [Verbindlich, OE-2 A]:** Given n ≥ 1 Räume sind ausgewählt und das Vacuum ist `cleaning`,
  `returning`, `error`, `unavailable` oder `unknown`. When die Karte angezeigt wird, Then zeigt die Taste
  „Ausgewählte Räume reinigen (n)“ und ist nach AC-124 gesperrt (`aria-disabled="true"`, per Tastatur
  fokussierbar, Auslösen sendet nichts), mit dem Hinweis aus AC-124. Wechselt der Zustand nach `docked`
  oder `idle`, ist die Taste ohne weitere Nutzeraktion bedienbar. Given kein Raum ist ausgewählt, Then
  gilt für „Alle Räume reinigen“ die Tabelle in AC-91 unverändert (bedienbar bei `docked`, `idle`,
  `error`, `returning`).
- **AC-189:** Given der Nutzer hat die Start-Taste ausgelöst. When der Start-Aufruf einschließlich der
  vorgelagerten Schritte noch nicht zurückgekehrt ist, Then sind die Taste, die Raum-Chips und die
  Auswahl „Wiederholungen“ nach AC-125 gesperrt. Die Taste zeigt den Wartezustand und behält die
  Beschriftung, die beim Auslösen galt. Ein zweites Auslösen sendet nichts. Die Prüfung des Zustands
  unmittelbar vor dem Absenden (AC-127) gilt für beide Startarten.
  *(Präzisierung ADR 0006 X-1, 2026-12-26):* Der Wartezustand endet für **beide** Startarten erst, wenn
  sich der Zustand der Vacuum-Entität ändert, der Aufruf scheitert oder die Startfrist nach AC-181 (90 s)
  abläuft; bis dahin bleiben Taste, Chips und „Wiederholungen“ gesperrt und die Beschriftung eingefroren.
  Given ein Raumstart ist erfolgreich zurückgekehrt (Auswahl nach AC-41 verworfen) und das Vacuum meldet
  noch `docked`, When der Nutzer die Taste erneut antippt (Doppeltipp), Then sendet die Karte nichts
  (insbesondere kein `vacuum.start` für alle Räume). Ändert sich der Zustand innerhalb von 90 s nicht,
  erscheint wie beim Start ohne Auswahl die Meldung „Keine Rückmeldung“ (AC-90/AC-181), jetzt auch beim
  Raumstart.
- **AC-190:** Given ein Raumlauf wurde gestoppt (Anzeige „Abgebrochen“, Vacuum `idle`). When kein Raum
  ausgewählt ist und der Nutzer „Alle Räume reinigen“ auslöst, Then öffnet sich der Dialog nach AC-119
  unverändert. When mindestens ein Raum ausgewählt ist und der Nutzer „Ausgewählte Räume reinigen (n)“
  auslöst, Then öffnet sich kein Dialog, und die Karte startet die gewählten Räume nach AC-186.
- **AC-191:** Given der Raumbereich ist im Leer- oder Fehlerzustand (AC-34) oder die Räume laden noch.
  When die Karte angezeigt wird, Then zeigt die Taste „Alle Räume reinigen“ und verhält sich bei Auslösen
  nach AC-172 (Start ohne Plan bzw. Rückfall).
- **AC-192:** Given eine Meldung oder ein Sperrhinweis zum Start entsteht (AC-114, AC-115, AC-117,
  AC-124, AC-127, AC-132, AC-187). When die Karte angezeigt wird, Then steht die Meldung an der einzigen
  Start-Taste, ist ohne Aufklappen der Einstellungen lesbar und der Taste per `aria-describedby`
  zugeordnet. Meldungen, die das Neuladen der Räume anbieten (AC-117), behalten die Aktion „Neu laden“.

*Wiederholungen ohne Auswahl*

- **AC-193:** Given kein Raum ist ausgewählt. When der Bereich „Einstellungen“ aufgeklappt ist, Then
  bleibt die Auswahl „Wiederholungen“ (Segment-Auswahl nach AC-203 mit den Optionen 1×, 2×, 3×) sichtbar
  und bedienbar, ihr Wert bleibt erhalten, und ein Hinweis „Wiederholungen gelten nur für ausgewählte
  Räume“ (en: „Repeats apply to selected rooms only“) steht an der Auswahl und ist ihr per
  `aria-describedby` zugeordnet. Given mindestens ein Raum ist ausgewählt, Then ist der Hinweis nicht
  sichtbar. Given „Alle Räume reinigen“ wird ausgelöst, Then wird der Wert nicht gesendet (Ganz-Haus-Plan
  mit Wiederholung 1) und nicht zurückgesetzt. Eine Wahl der Wiederholungen gilt sofort (ohne
  Sende-Verzögerung) und löst keinen Dienstaufruf aus.

*Saugstärke*

- **AC-194:** Given die Vacuum-Entität unterstützt FAN_SPEED, `fan_speed_list` ist nicht leer und der
  maßgebliche Modus blendet die Saugstärke nicht aus (AC-206). When der Bereich „Einstellungen“
  aufgeklappt ist, Then zeigt eine beschriftete Segment-Auswahl „Saugstärke“ (en: „Suction power“) nach
  AC-203 genau die Optionen aus `fan_speed_list` ohne die Pseudo-Optionen `off`, `smart_mode` und
  `custom` (AC-220) in deren Reihenfolge, je Option ein Segment mit
  lokalisierter Bezeichnung (de/en), und das Segment von `fan_speed` ist als gewählt markiert
  (`aria-checked="true"`). AC-44 bis AC-46 gelten (AC-44 mit der Referenzliste: angeboten werden die fünf
  Segmente `quiet, balanced, turbo, max, max_plus`) (unbekannte Werte als lesbar aufbereiteter Rohwert;
  steht `fan_speed` nicht in der Liste oder ist leer, ist kein Segment gewählt und der aktuelle Wert
  erscheint lesbar bzw. als „–“ neben der Beschriftung, ohne Fehler). Ohne FAN_SPEED oder mit leerer
  Liste ist die Auswahl ausgeblendet (AC-48).
- **AC-195:** Given die Auswahl „Saugstärke“ ist bedienbar. When der Nutzer einen Wert W wählt und danach
  die Sende-Verzögerung ohne weitere Wahl abläuft, Then ruft die Karte genau einmal
  `vacuum.set_fan_speed` mit W für die konfigurierte Vacuum-Entität auf, sofern W vom Gerätewert
  `fan_speed` abweicht, und die Anzeige folgt danach dem Attribut `fan_speed`. Entspricht W dem
  Gerätewert, wird nichts gesendet. Mehrfache Wahl, Fehlschlag und Sonderfälle regeln AC-211 bis AC-216.

*Wisch-Intensität*

- **AC-196:** Given eine Entität der Rolle Wisch-Intensität ist erkannt oder konfiguriert und verfügbar,
  und der maßgebliche Modus blendet sie nicht aus (AC-206). When der Bereich „Einstellungen“ aufgeklappt
  ist, Then zeigt eine beschriftete Segment-Auswahl „Wisch-Intensität“ (en: „Mop intensity“) nach AC-203
  genau die Optionen der Entität ohne die Pseudo-Optionen `off`, `smart_mode` und `custom` (AC-220) in
  deren Reihenfolge, je Option ein Segment, lokalisiert nach der Tabelle
  „Bezeichnungen der Stärken“ (de/en; geändert nach G-4 d, vorher „wie im Select des Geräts“), und das
  Segment des aktuellen Zustands ist als gewählt markiert. Unbekannte Werte erscheinen
  als lesbarer Rohwert; liegt der Zustand außerhalb der Optionen, ist kein Segment gewählt und der Wert
  erscheint lesbar bzw. als „–“ neben der Beschriftung, ohne Fehler.
- **AC-197:** Given die Auswahl „Wisch-Intensität“ ist bedienbar. When der Nutzer einen Wert W wählt und
  danach die Sende-Verzögerung ohne weitere Wahl abläuft, Then ruft die Karte genau einmal
  `select.select_option` mit W an dieser Entität auf, sofern W vom Zustand der Entität abweicht, und die
  Anzeige folgt danach deren Zustand. Entspricht W dem Zustand, wird nichts gesendet. Mehrfache Wahl,
  Fehlschlag und Sonderfälle regeln AC-211 bis AC-216.
- **AC-198:** Given der visuelle Editor ist geöffnet. When der Nutzer die Entitäten-Zuordnung ansieht, Then
  gibt es ein optionales Feld „Wisch-Intensität“, beschränkt auf `select`. Given eine Konfiguration, deren
  Wisch-Intensität keine `select`-Entität ist, When die Karte geladen wird, Then nennt eine verständliche
  Fehlermeldung die Option und den erwarteten Entitätstyp (wie AC-63).

*Gemeinsame Regeln der Stärken und Bedienelemente*

- **AC-199:** Given die Entität der Wisch-Intensität ist weder erkannt noch konfiguriert bzw. die
  Saugstärke ist nach AC-48 nicht verfügbar. When die Einstellungen angezeigt werden, Then fehlt nur die
  betroffene Auswahl, ohne Hinweis und ohne Einfluss auf die übrigen Bedienelemente. Given die Entität ist
  `unavailable` oder `unknown` bzw. die Vacuum-Entität ist `unavailable` oder `unknown`, und der
  maßgebliche Modus blendet die Auswahl nicht aus, Then wird sie gesperrt angezeigt
  (`aria-disabled="true"` an allen Segmenten) mit dem Hinweis „nicht verfügbar“ (de/en) (AC-50).
- **AC-200 [Verbindlich, OE-4 A]:** Given das Vacuum ist `docked`, `idle`, `cleaning`, `paused`,
  `returning` oder `error` und die Auswahl ist sichtbar. When der Nutzer eine Stärke wählt, Then wird sie
  nach der Sende-Verzögerung nach AC-195 bzw. AC-197 gesetzt, auch während einer laufenden Reinigung.
  Während des Wartezustands nach AC-189 bleiben die Auswahlen der Stärken bedienbar.
- **AC-201:** Given der Nutzer löst einen Start aus (beide Startarten). When die Karte den Start
  ausführt, Then sendet sie weder `vacuum.set_fan_speed` noch `select.select_option` an die
  Wisch-Intensität, außer ein vom Nutzer gewählter, noch ausstehender Wert wird nach AC-211 regulär
  gesendet. Die Stärken ändert die Karte nur auf ausdrückliche Wahl des Nutzers. **[Gate G-4, gilt
  vorläufig; Nachprüfung (a)/(b) nach Release v0.4.0]**
- **AC-202 [Verbindlich, OE-3 B]:** Given der Bereich „Einstellungen“ ist zu- oder aufgeklappt. When die
  Karte die Kopfzeile anzeigt, Then entspricht die Zusammenfassung unverändert AC-129 („n×“ bzw. „n×,
  <Modus>“) und enthält weder Saugstärke noch Wisch-Intensität, weder im sichtbaren Text noch im
  zugänglichen Namen. Die Stärken sind nur bei aufgeklapptem Bereich sichtbar. Ein Fehler nach AC-212
  ändert die Kopfzeile nicht.
- **AC-203 (Segment-Auswahl):** Given die Auswahlen „Saugstärke“, „Wisch-Intensität“ und
  „Wiederholungen“. When die Karte sie anzeigt und der Nutzer sie mit Zeiger, Tastatur oder Screenreader
  bedient, Then gilt für alle drei dasselbe Bedienelement:
  - Container mit `role="radiogroup"`, per `aria-labelledby` mit der sichtbaren Beschriftung verbunden;
    je Option ein Segment mit `role="radio"` und `aria-checked`, genau ein Segment gewählt (Ausnahme:
    Wert außerhalb der Optionen, AC-194/AC-196).
  - Genau ein Segment je Gruppe ist per Tab erreichbar (das gewählte, sonst das erste). Pfeiltasten
    (links/rechts und oben/unten) bewegen Fokus **und** Wahl zyklisch zum nächsten bzw. vorigen Segment
    (übliches Radio-Muster); Tippen, Klicken oder Leertaste wählen das Segment. Die Anzeige
    (`aria-checked`, optische Markierung) folgt jeder Wahl sofort. **[Verbindlich, OE-6 C]** Bei
    Saugstärke und Wisch-Intensität wird erst nach der Sende-Verzögerung gesendet (AC-211); bei
    Wiederholungen gilt die Wahl sofort (AC-193).
  - Jedes Segment hat ein Touch-Ziel von mindestens 44 × 44 px, sichtbaren Fokus und einen nicht nur über
    Farbe erkennbaren gewählten Zustand; HA-Theme-Variablen in Hell und Dunkel.
  - Reicht die Breite nicht, brechen die Segmente in weitere Zeilen um; keine Bezeichnung wird
    abgeschnitten oder mit „…“ gekürzt, kein waagrechtes Scrollen. Bei 320 px Containerbreite belegt die
    Saugstärke mit der Referenzliste (AC-44, nach AC-220 fünf Segmente) bzw. die Wisch-Intensität mit den
    Optionen des Referenzgeräts (nach AC-220 vier Segmente `mild, standard, intense, extreme`) jeweils
    höchstens zwei Zeilen (geändert nach OE-7, vorher „8 Optionen, genau zwei Zeilen“).
  - Bei zugeklapptem Bereich sind die Segmente weder per Tab erreichbar noch für Screenreader auffindbar
    (AC-130).
  - Der Wähler „Standard-Reinigungsmodus“ ist **keine** Segment-Auswahl; er bleibt das bisherige native
    Auswahlfeld nach AC-121 (das Mock-up zeigt hier Kacheln; es gilt das Auswahlfeld).
- **AC-204:** entfallen (ersetzt durch AC-206 bis AC-209, Nutzerentscheidung OE-5 vom 2026-12-26).
- **AC-205:** Given die Version v0.4.0 wird veröffentlicht. When ein Nutzer `cards/roborock/README.md`
  liest, Then beschreibt sie die eine Start-Taste (beide Beschriftungen samt Raumanzahl, Wiederholungen nur
  bei Auswahl, „Fortsetzen“ bei Pause), die Auswahlen Saugstärke und Wisch-Intensität mit dem Hinweis,
  dass sie direkt und dauerhaft am Gerät wirken, auch während einer Reinigung, und erst etwa 1 Sekunde
  nach der letzten Wahl gesendet werden, die Zuordnung Modus → sichtbare Auswahlen sowie das Editorfeld
  „Wisch-Intensität“. Zusätzlich nennt sie im Abschnitt „Bekannte Grenzen“ die am Gerät noch ungeprüften
  Punkte G-4 (a) bis (c): ob die Stärken nach einem Lauf erhalten bleiben, ob das Setzen des
  Standardmodus vor dem Start sie verändert, und ob eine Änderung während der Reinigung sofort wirkt
  (Nachprüfung nach Release, Änderungen ggf. in v0.4.x).

*Sichtbarkeit der Stärken nach Reinigungsmodus (OE-5, Nutzerentscheidung 2026-12-26)*

- **AC-206 [Verbindlich]:** Given beide Auswahlen wären nach AC-194/AC-196 vorhanden und der maßgebliche
  Modus (Daten & Schnittstellen) ist M. When der Bereich „Einstellungen“ aufgeklappt ist, Then gilt die
  Tabelle „Zuordnung Modus → sichtbare Auswahlen“: bei M = `vacuum` ist nur „Saugstärke“ vorhanden, bei
  M = `mop` nur „Wisch-Intensität“, bei M = `vac_and_mop` beide; bei jedem anderen bekannten oder
  unbekannten Wert beide. Eine ausgeblendete Auswahl ist nicht nur gesperrt, sondern fehlt: Sie ist nicht
  sichtbar, nicht per Tab erreichbar und für Screenreader nicht auffindbar; es bleibt keine Leerstelle und
  kein Platzhalter.
- **AC-207 [Verbindlich]:** Given der maßgebliche Modus ist nicht ermittelbar (kein Standardmodus-Helfer
  konfiguriert bzw. Helfer nicht verfügbar oder ungültig, und das Select „Reinigungsmodus“ fehlt, ist
  `unavailable` oder `unknown`). When der Bereich „Einstellungen“ aufgeklappt ist, Then sind beide
  Auswahlen vorhanden (soweit nach AC-194/AC-196/AC-199 möglich), ohne zusätzlichen Hinweis.
- **AC-208:** Given der Bereich „Einstellungen“ ist aufgeklappt. When sich der maßgebliche Modus ändert
  (Wahl im Wähler „Standard-Reinigungsmodus“ nach AC-121, Änderung des Helfers außerhalb der Karte,
  Laufbeginn oder Laufende mit anderem Select-Zustand), Then passt sich die Menge der Auswahlen ohne
  Neuladen und ohne Aufklappen/Zuklappen an; die Reihenfolge nach AC-210 bleibt erhalten. Die Werte am
  Gerät werden dabei nicht verändert (kein Dienstaufruf; Ausnahme: ein ausstehender Wert nach AC-215).
  Eine wieder eingeblendete Auswahl zeigt den aktuellen Wert aus HA. Der Übergang ist ohne Animation oder
  höchstens 250 ms lang; bei `prefers-reduced-motion: reduce` ohne Animation.
- **AC-209 [Festgelegt]:** Given der Fokus liegt auf einem Segment einer Auswahl. When diese Auswahl nach
  AC-208 ausgeblendet wird, Then geht der Fokus ohne Wertänderung auf den Wähler „Standard-Reinigungsmodus“
  bzw., falls nicht vorhanden, auf die Kopfzeilen-Schaltfläche „Einstellungen“; er geht nicht verloren
  (nicht auf `body`). Das Ein- oder Ausblenden wird nicht zusätzlich per `aria-live` angesagt.

*Reihenfolge im Einstellungsbereich (Mock-up, freigegeben 2026-12-26)*

- **AC-210 [Verbindlich]:** Given der Bereich „Einstellungen“ ist aufgeklappt. When die Karte ihn
  anzeigt, Then stehen die vorhandenen Bedienelemente in dieser Reihenfolge, sowohl optisch als auch in
  der Tab- und Lesereihenfolge: (1) „Standard-Reinigungsmodus“ (Wähler, AC-121), (2) „Saugstärke“,
  (3) „Wisch-Intensität“, (4) „Wiederholungen“. Fehlende oder ausgeblendete Elemente (AC-115, AC-199,
  AC-206) lassen keine Lücke; die übrigen behalten ihre relative Reihenfolge.

*Einstellungen unabhängig von der Raumliste (Nutzerentscheidung 2026-12-26)*

- **AC-217 [Verbindlich]:** Given die Raumliste ist nicht geladen (Raumbereich ausgeblendet mangels
  SEND_COMMAND, leer, fehlerhaft oder lädt noch, AC-34/AC-35), und mindestens eines der Elemente
  „Standard-Reinigungsmodus“ (AC-121, inklusive Leer- und Hinweiszustand), „Saugstärke“ (AC-194) oder
  „Wisch-Intensität“ (AC-196) ist vorhanden. When die Karte angezeigt wird, Then erscheint der Bereich
  „Einstellungen“ (Kopfzeile mit Auf-/Zuklappen nach AC-128 bis AC-133) unterhalb des Raumbereichs bzw.,
  ohne Raumbereich, an derselben Stelle der Bedienung, und die vorhandenen Elemente sind nach AC-210
  bedienbar. Given keines dieser Elemente und keine Raumliste ist vorhanden, Then fehlt der Bereich samt
  Kopfzeile, ohne Hinweis.
- **AC-218 [Verbindlich]:** Given die Raumliste ist nicht geladen (wie AC-217). When der Bereich
  „Einstellungen“ aufgeklappt ist, Then fehlt die Auswahl „Wiederholungen“ samt Hinweis nach AC-193 (keine
  Lücke, AC-210), und die Zusammenfassung der Kopfzeile enthält nur den Modus-Teil nach AC-129 (ohne
  „n×“); ohne Modus-Teil ist die Zusammenfassung leer. Given die Raumliste wird geladen bzw. neu geladen,
  When das Laden mit Räumen endet, Then erscheint „Wiederholungen“ mit dem bisherigen Wert; während eines
  Neuladens bleibt der zuletzt gezeigte Zustand stehen (kein Springen).

*Stärken in den Modi `custom` und `smart_mode` (Gerätetest G-4 e, 2026-12-27)*

- **AC-219 [Festgelegt]:** Given der maßgebliche Modus ist `custom` oder `smart_mode`, und die Auswahl
  „Saugstärke“ bzw. „Wisch-Intensität“ wäre nach AC-194/AC-196 vorhanden. When der Bereich „Einstellungen“
  aufgeklappt ist, Then ist die Auswahl sichtbar, aber gesperrt (`aria-disabled="true"` an allen
  Segmenten, per Tastatur erreichbar wie AC-203, eine Wahl ändert weder Anzeige noch sendet sie), zeigt den
  Gerätewert nach AC-194/AC-196 (bzw. „–“, wenn die Entität `unavailable` ist) und trägt den Hinweis „In
  diesem Modus nicht einstellbar“ (en: „Not adjustable in this mode“), per `aria-describedby` zugeordnet.
  Der Hinweis gilt nur für diese beiden Modi und ersetzt dort den Hinweis „nicht verfügbar“ aus AC-199;
  in allen anderen Modi gilt bei `unavailable`/`unknown` weiter AC-199. Die Sperre folgt dem Modus, nicht
  dem Entitätszustand (die Saugstärke ist ein Attribut der Vacuum-Entität und wird nicht `unavailable`).
  Ein ausstehender Wert wird beim Wechsel in einen dieser Modi ohne Senden verworfen (wie AC-214), eine
  Fehlermeldung nach AC-212 verschwindet. Wechselt der Modus zurück, ist die Auswahl ohne Neuladen
  bedienbar (AC-208).
- **AC-220 [Verbindlich, OE-7 A, 2026-12-27]:** Given `fan_speed_list` bzw. die Optionen der
  Wisch-Intensität enthalten `off`, `smart_mode` oder `custom`. When die Karte die Auswahl „Saugstärke“
  bzw. „Wisch-Intensität“ anzeigt, Then gibt es für diese drei Werte kein Segment; sie sind weder per
  Zeiger noch per Tastatur (Pfeiltasten überspringen sie) wählbar, und die Karte sendet sie nie. Alle
  übrigen gemeldeten Optionen erscheinen dynamisch (AC-45). Given das Gerät meldet einen dieser drei Werte
  als aktuellen Wert (z. B. Wisch-Intensität `off`), Then ist kein Segment gewählt (Tab erreicht das erste
  Segment, AC-203), und der Wert erscheint mit seiner Bezeichnung (z. B. „Aus“) neben der Beschriftung,
  ohne Fehler. Given nach dem Filtern bleibt keine Option übrig, Then gilt die Auswahl als nicht vorhanden
  (wie AC-48 bzw. AC-199 „fehlt“). Ein ausstehender Wert kann nie einer dieser drei Werte sein.

*Sende-Verzögerung der Stärken (OE-6 C, Nutzerentscheidung 2026-12-26)*

- **AC-211 [Verbindlich]:** Given die Auswahl „Saugstärke“ zeigt den Gerätewert `balanced` und
  `fan_speed_list` = `quiet, balanced, turbo, max, …`. When der Nutzer innerhalb von weniger als 1 s je
  Schritt nacheinander `turbo`, `max` und `quiet` wählt (per Pfeiltaste, Tippen oder Klick) und danach
  1 s lang nichts mehr wählt, Then zeigt die Auswahl jeden gewählten Wert sofort an, und die Karte ruft
  `vacuum.set_fan_speed` genau einmal auf, mit `quiet`, frühestens 1 s nach der letzten Wahl. Jede neue
  Wahl startet die Sende-Verzögerung neu. Wählt der Nutzer innerhalb der Sende-Verzögerung wieder den
  Gerätewert, wird nichts gesendet. Gleiches gilt für die Wisch-Intensität mit `select.select_option`.
  Die Sende-Verzögerungen von Saugstärke und Wisch-Intensität laufen unabhängig voneinander.
- **AC-212:** Given die Karte hat nach AC-211 einen Wert W gesendet. When der Aufruf scheitert oder die
  Entität danach nicht verfügbar ist, Then kehrt die Anzeige zum aktuellen Gerätewert zurück, und eine
  Fehlermeldung „Saugstärke konnte nicht gesetzt werden“ (en: „Could not set suction power“) bzw.
  „Wisch-Intensität konnte nicht gesetzt werden“ (en: „Could not set mop intensity“) erscheint im Bereich
  an der betroffenen Auswahl, per `aria-describedby` zugeordnet, bis der Nutzer diese Auswahl erneut
  bedient oder die Auswahl ausgeblendet wird. Es gibt keine automatische Wiederholung des Aufrufs. Given
  der Aufruf kehrt ohne Fehler zurück, Then folgt die Anzeige dem Gerätewert aus HA, auch wenn das Gerät
  einen anderen Wert als W meldet.
- **AC-213 [Festgelegt]:** Given ein ausstehender Wert W (Sende-Verzögerung läuft). When sich der
  Gerätewert in dieser Zeit von außen ändert (App, Automation, anderes Gerät), Then zeigt die Auswahl
  weiterhin W, und nach Ablauf der Sende-Verzögerung sendet die Karte W genau einmal, sofern W vom dann
  aktuellen Gerätewert abweicht. Begründung: Die jüngste ausdrückliche Wahl des Nutzers an dieser Karte
  gilt; danach folgt die Anzeige wieder dem Gerät.
- **AC-214 [Festgelegt]:** Given ein ausstehender Wert. When die Vacuum-Entität bzw. die Entität der
  Wisch-Intensität vor Ablauf der Sende-Verzögerung `unavailable` oder `unknown` wird, Then sendet die
  Karte nicht, verwirft den ausstehenden Wert, sperrt die Auswahl nach AC-199 und zeigt den Gerätewert,
  sobald er wieder verfügbar ist.
- **AC-215 [Festgelegt, Machbarkeit im ADR 0006 X-4 bestätigt]:** Given ein ausstehender Wert W. When der Nutzer den Bereich
  „Einstellungen“ zuklappt, die Auswahl nach AC-206 ausgeblendet wird oder die Karte von der Seite
  entfernt wird (Wechsel der Dashboard-Ansicht, Schließen des Bearbeitungsdialogs, Navigation in HA),
  Then sendet die Karte W sofort genau einmal (ohne den Rest der Sende-Verzögerung abzuwarten), sofern W
  vom Gerätewert abweicht und die Verbindung zu HA besteht. Kann nicht mehr gesendet werden (Seite wird
  geschlossen oder neu geladen, Verbindung getrennt), wird W verworfen, ohne Fehlermeldung; nach dem
  erneuten Anzeigen zeigt die Karte den Gerätewert. Begründung: Der Nutzer hat W ausdrücklich gewählt und
  sieht ihn angezeigt; stilles Verwerfen beim Zuklappen widerspräche dem, was er gesehen hat. Das
  sofortige Senden hält zugleich die Regel „genau ein Aufruf“ ein. Der architect prüft, ob das Senden
  beim Entfernen der Karte zuverlässig möglich ist; ist es das nicht, gilt dort Verwerfen und die
  Abweichung wird in der Spec nachgetragen.
  *(Präzisierung nach ADR 0006 X-4):* Entfernen innerhalb der HA-Oberfläche (Ansicht wechseln,
  Bearbeitungsdialog schließen, Navigation in HA) sendet W sofort; die Antwort wird nicht angezeigt.
  Schließen oder Neuladen der Seite verwirft W (der Browser meldet das Entfernen dabei nicht
  verlässlich). Meldet HA die Verbindung als getrennt, wird W verworfen. Wechselt die konfigurierte
  Vacuum-Entität, wird W ohne Senden verworfen.
- **AC-216 [Festgelegt]:** Given der Nutzer wählt mit Pfeiltasten nacheinander mehrere Werte einer
  Auswahl. When ein Screenreader aktiv ist, Then wird je Wahl nur das neu fokussierte, gewählte Segment
  einmal angesagt (Name und Zustand „ausgewählt“ über `role="radio"`/`aria-checked`, ohne zusätzliche
  `aria-live`-Ansage). Das Absenden nach der Sende-Verzögerung und der Erfolg werden nicht angesagt. Nur
  eine Fehlermeldung nach AC-212 wird genau einmal über einen `aria-live="polite"`-Bereich angesagt.

## Randfälle & Fehlerverhalten

- Auswahl ändert sich während eines Laufs: Die Beschriftung folgt der Auswahl samt Anzahl. Die Taste
  bleibt nach AC-188 gesperrt bzw. zeigt bei `paused` „Fortsetzen“ mit Hinweis (AC-187).
- Kartenwechsel verwirft die Auswahl (AC-40): Die Taste zeigt danach „Alle Räume reinigen“.
- Neu laden entfernt fehlende Räume aus der Auswahl (AC-126): Die Anzahl in der Beschriftung folgt.
- Ein gescheiterter Start mit Auswahl behält die Auswahl (AC-41). Die Taste zeigt weiter „Ausgewählte
  Räume reinigen (n)“.
- `fan_speed_list` ändert sich zur Laufzeit (z. B. nach einem Firmware-Update): Die Auswahl zeigt die neue
  Liste ohne Neuladen. Ist ein ausstehender Wert nicht mehr in der Liste, wird er verworfen (nicht
  gesendet), und die Anzeige folgt dem Gerätewert.
- Sehr viele Optionen oder lange Bezeichnungen: Die Segment-Auswahl bricht in weitere Zeilen um
  (AC-203), statt abzuschneiden.
- Schnelles Blättern mit Pfeiltasten: genau ein Aufruf mit dem letzten Wert (AC-211).
- Start während einer laufenden Sende-Verzögerung: Der Start wartet nicht auf die Stärke; der ausstehende
  Wert wird regulär nach Ablauf gesendet (AC-201, AC-211).
- Stärke wird außerhalb der Karte geändert (App, Automation, Moduswechsel durch die Karte vor dem Start):
  Ohne ausstehenden Wert folgt die Anzeige dem Zustand in HA; mit ausstehendem Wert gilt AC-213. Die
  Karte setzt den vorherigen Wert nicht zurück.
- Der Moduswechsel vor dem Start (AC-113) kann am Gerät die Stärken verändern (z. B. Wasser aus bei „nur
  Saugen“). Die Karte gleicht das nicht aus. Ob das vorkommt, klärt die Nachprüfung G-4 (b) nach Release.
- Laufende Reinigung im Modus `vac_and_mop`, Helfer steht auf `vacuum`: Während des Laufs sind beide
  Auswahlen sichtbar (Select maßgeblich); nach Rückkehr ins Dock nur noch „Saugstärke“ (Helfer
  maßgeblich).
- Fehlermeldung nach AC-212 an einer Auswahl, die danach ausgeblendet wird: Die Meldung verschwindet
  mit der Auswahl.
- Helferwert ungültig (keine Option des Selects, AC-121): Maßgeblich ist der Zustand des Selects; ist auch
  dieser nicht ermittelbar, gilt AC-207.
- Zwei Karten (oder Geräte) ändern dieselbe Stärke fast gleichzeitig: Jede sendet ihren letzten Wert; es
  gilt, was das Gerät zuletzt übernimmt. Beide Anzeigen folgen danach dem Gerätewert.
- Nicht-Admins: ob sie `vacuum.set_fan_speed` und `select.select_option` aufrufen dürfen, ist ungeprüft.
  Bei Fehlern gilt AC-212.

## Nicht-funktionale Anforderungen

- Keine neue Laufzeitabhängigkeit erwartet. Bundle-Zuwachs klein halten.
- Ein Bedienvorgang an einer Auswahl löst höchstens einen Dienstaufruf aus; schnelle Folgen von
  Wahlen werden über die Sende-Verzögerung (1 s, benannte Konstante) zu genau einem Aufruf
  zusammengefasst (AC-211).
- Alle neuen Texte de/en. Barrierefreiheit nach AC-203, AC-209, AC-210 und AC-216,
  `prefers-reduced-motion` wie AC-130.
- Datenschutz: keine neuen Daten im Browser (AC-133 bleibt die einzige Ablage); ausstehende Werte werden
  nicht gespeichert.

## UI-Anforderungen

- Verbindliche Vorlage ist das freigegebene Mock-up
  `docs/design/mockups/roborock-card/v0.4.0-bedienung.html` (Zustände, Hinweise, Hell/Dunkel). Bei
  Abweichungen gelten die AC; insbesondere sendet das Mock-up bei jeder Pfeiltaste sofort, verbindlich
  ist dagegen die Sende-Verzögerung nach AC-211.
- Die Start-Taste ist die Primäraktion der Bedienung. Ihre Beschriftung wird nie abgeschnitten, ein
  Zeilenumbruch auf Handybreite ist erlaubt (AC-184).
- Reihenfolge im aufgeklappten Bereich „Einstellungen“: Standard-Reinigungsmodus, Saugstärke,
  Wisch-Intensität, Wiederholungen (AC-210). Saugstärke, Wisch-Intensität und Wiederholungen sind
  Segment-Auswahlen (AC-203), der Standard-Reinigungsmodus bleibt der Wähler als natives Auswahlfeld
  (AC-121; abweichend vom Mock-up, das Kacheln zeigt). Zustände
  (nicht verfügbar, Fehler) wie AC-121. Ein ausstehender Wert sieht aus wie ein gewählter Wert (keine
  eigene Lade-Anzeige). Die Kopfzeile bleibt unverändert (AC-202). Das Ein- und Ausblenden je Modus soll
  ruhig wirken (kein Springen der übrigen Elemente über das Nötige hinaus).
- Hell und Dunkel gleichwertig, nur HA-Theme-Variablen.

## Backlog v0.4.1 (Nutzerwünsche nach Release v0.4.0, 2026-12-27; noch ohne AC, nicht umgesetzt)

Vor der Umsetzung klären/spezifizieren (Discover), zusammen mit den Befunden aus dem Gerätetest G-4 a–c:

1. **Reinigungsmodus „Benutzerdefiniert“ (`custom`) entfällt aus der Auswahl.** Begründung des Nutzers: Die
   Auswahl hat keinen Mehrwert. Zu klären: Der Modus bleibt als Anzeigewert erhalten, wenn das Gerät ihn
   meldet (AC-219: Stärken gesperrt); gilt das auch für „Smart“? Auswirkungen auf Standardmodus-Helfer
   (Optionen) und Tests.
2. **Doppelte Anzahl entfällt:** Bei gewählten Räumen steht die Zahl zugleich neben der Überschrift „Räume“
   („7 gewählt“) und an der Start-Taste („Ausgewählte Räume reinigen (7)“). Die Zahl neben „Räume“ entfällt;
   die Start-Taste behält sie (AC-182 ff.). Zu klären: Screenreader-Ansage der Auswahl (`aria-live`) und
   die Anzeige „Alle Räume“ ohne Auswahl.

3. **(Präzisiert 2026-12-27 nach Verlaufsdaten `history-12.csv`: statusgesteuert statt längerer Frist.)**
   Befund: Plan im Helfer 08:43:31, Status `washing_the_mop` 08:43:32, `cleaning` erst 08:45:50 (139 s).
   Der Status-Sensor liefert das Lebenszeichen deterministisch; die Startfrist läuft nicht ab, solange der
   Status NACH dem Start `washing_the_mop` oder `emptying_the_bin` ist (Achtung: beide kommen auch NACH
   dem Lauf vor, z. B. 08:52:09; nur Statuswechsel nach dem Startzeitpunkt zählen), mit festem Höchstwert
   (Vorschlag 10 min) gegen Hänger. Die ursprüngliche Beobachtung folgt.
   **Startfrist bei Modi mit Wischen verlängern.** Beobachtung des Nutzers (Gerätetest v0.4.0, 2026-12-27,
   Modus „Saugen und Wischen“, Start mit „Alle Räume reinigen“): Der Roboter wäscht zu Beginn den Mopp
   (Status „Moppwäsche“) und meldet erst danach `cleaning`. Die Karte zeigte währenddessen nach der
   Startfrist (90 s, `START_TIMEOUT_MS`) „Keine Rückmeldung vom Gerät“. Soll: Bei einem Reinigungsmodus mit
   Wischen (`vac_and_mop`, `mop`) ist die Frist bis zum Beginn der Reinigung länger. Zu klären: Dauer (am
   Gerät messen), ob der Status „Moppwäsche“ (Status-Sensor) als Lebenszeichen gilt und die Frist
   verlängert oder zurücksetzt (robuster als eine feste Zahl), und welcher Modus maßgeblich ist (Modus
   des Geräts bzw. Standardmodus-Helfer zum Startzeitpunkt, vgl. `governingMode`). Betrifft
   `action-runner.ts` (`START_TIMEOUT_MS`), `RunController` (Startfrist) und ADR W-4.

4. **Wisch-Intensität im Lauf ändern löst evtl. einen zweiten Lauf aus (ungeklärt).** Beobachtung des
   Nutzers (2026-12-27): Wisch-Intensität im Lauf umgestellt (08:47:16) und Saugstärke (08:47:09,
   08:48:39); nach dem Lauf folgte ab 08:56:38 ohne neuen Plan ein weiterer Lauf (kein Kartenstart). Ob
   Wisch-Intensität oder Saugstärke ursächlich ist, ist aus den Daten nicht zu trennen. Vorgehen: zuerst
   kontrollierter Gerätetest (zwei Läufe, je nur eine der beiden Änderungen), dann entscheiden: Hinweis
   im Lauf oder Sperre nur für den Verursacher. Weitere Befunde aus `history-12.csv` für G-4: (a) Die
   Wisch-Intensität springt am Lauf-Ende (`returning`) zusammen mit dem Modus auf `extreme`/`vac_and_mop`
   zurück; (b) das Setzen des Modus `vacuum` setzt die Wisch-Intensität im selben Moment auf `off`
   (der Modus beeinflusst die Intensität); Saugstärke dazu ungeprüft (Sensor lief erst ab 08:42).
5. **Dock-Schalter in der Karte (neues Feature, Discover nötig).** Wunsch des Nutzers: vier Schalter
   `switch.gastezimmer_robert_dock_mopp_trocknung`, `..._dock_moppwasche`, `..._dock_staubentleerung`,
   `switch.robert_dock_kindersicherung`. Gestaltungsvorschlag: Gruppe „Dock“ im aufgeklappten
   Einstellungsbereich unter „Wiederholungen“, 2×2 Kacheln (Icon, Beschriftung, Text An/Aus,
   `role="switch"`, ≥ 44 px, An gefüllt in Akzentfarbe, Aus mit Rand); eigene SVG-Icons: Mopp mit
   Heißluft-Wellen, Tropfen über Mopp, Behälter mit Pfeil nach unten, Schloss; vier optionale
   Editorfelder mit automatischer Erkennung und Überschreibung (Namenspräfixe uneinheitlich). Version
   offen (v0.4.1 oder später).

## Ausblick v0.4.2: Anpassbare Oberfläche (noch ohne AC; vorher als v0.4.1 geführt)

**[Verbindlich]** Nutzerentscheidung 2026-12-26, Option C: Im Editor lässt sich jeder Bereich ein- und
ausblenden, und es gibt eine Auswahl der Anordnung. Zusätzlich kann eine Karte nur einzelne Bereiche
zeigen, damit mehrere Kopien in HA-Sections frei angeordnet werden können. „Einstellungen“ bleibt Teil
der Bedienung. Bereiche: **Karte** (Kartenbild, Status, Akku, aktueller Raum, Fortschritt), **Auftrag**,
**Bedienung** (Start/Pause/Stop/Zum Dock, Räume, Einstellungen).

Offene Fragen für das Discover von v0.4.2:

- Welche Anordnungen zur Auswahl (z. B. Karte links, rechts oder oben; Auftrag über oder unter der
  Bedienung)? Ist die Reihenfolge frei oder gibt es feste Vorlagen?
- Ab welcher Breite wird alles einspaltig, und in welcher Reihenfolge?
- Was zeigt eine Karte, wenn alle Bereiche ausgeblendet sind (Konfigurationsfehler oder Leerzustand)?
- Teilen sich mehrere Kopien Auswahl und Wartezustand (z. B. Räume in Kopie A gewählt, Start in Kopie B)?
  Das ist bei getrennten Bereichen „Bedienung“ und „Auftrag“ unkritisch, bei getrennten Räumen und
  Start-Taste nicht.
- Standardwerte (heutiges Layout als Vorgabe?), Rückwärtskompatibilität bestehender YAML-Configs,
  `getGridOptions` je Bereichskombination.
- Barrierefreiheit: Überschriften und Landmarken je Bereich, Fokusreihenfolge bei geänderter Anordnung.

## Übersicht der Änderungen an bestehenden AC

| Art | AC | Änderung |
|---|---|---|
| Entfallen | AC-51, AC-52, AC-53 | Einstellungen je Raum und Einzelläufe verworfen (Nutzerentscheidung 2026-12-26). |
| Entfallen | AC-39 | Die Taste „Räume reinigen“ entfällt. Ohne Auswahl startet die eine Start-Taste alle Räume (AC-182, AC-185). |
| Geändert | AC-38 | Verhalten unverändert (1 bis 3 Wiederholungen); Bedienelement ist statt des Reglers die Segment-Auswahl „Wiederholungen“ (AC-193, AC-203). |
| Geändert | AC-42, AC-43 | Nur noch Wisch-Intensität (Reinigungsmodus über AC-121, Wisch-Modus nicht enthalten). Ersetzt durch AC-196/AC-197. |
| Geändert | AC-44, AC-47 | Darstellung als Segment-Auswahl (AC-194, AC-203); AC-47 präzisiert durch AC-195 und die Sende-Verzögerung (AC-211 bis AC-216). |
| Geändert | AC-49 | Präzisiert: Irrelevante Einstellungen werden ausgeblendet (nicht deaktiviert), nach der Zuordnung Modus → sichtbare Auswahlen. Ersetzt durch AC-206 bis AC-209. |
| Wortlaut | AC-38, AC-113, AC-124, AC-125, AC-127, AC-128, AC-132 | „Räume reinigen“ wird zu „Start-Taste mit Auswahl (‚Ausgewählte Räume reinigen (n)‘)“; „Wiederholungsregler“ wird zu „Auswahl ‚Wiederholungen‘“. AC-128: Der Bereich „Einstellungen“ liegt nicht mehr vor „Räume reinigen“, sondern unter den Raum-Chips; seine Lage gegenüber der Start-Taste zeigt das Mock-up. Inhalt und Reihenfolge des Bereichs nach AC-210. |
| Wortlaut | AC-14, AC-116, AC-119, AC-167 | „Start“ wird zu „Alle Räume reinigen“ (Start-Taste ohne Auswahl). |
| Unverändert | AC-121, AC-129 | Wähler „Standard-Reinigungsmodus“ bleibt natives Auswahlfeld (AC-121, ohne Sende-Verzögerung; Mock-up zeigt Kacheln, es gilt das Auswahlfeld). Die Zusammenfassung der Kopfzeile bleibt wie bisher, ohne Stärken (AC-202). Der Hinweis in den Annahmen zu AC-128 bis AC-133 („v0.4 erweitert die Zusammenfassung“) entfällt. |
| Neu/Geändert | AC-219, AC-196, Zuordnungstabelle | Nach G-4 (d)/(e), 2026-12-27: `custom`/`smart_mode` sperren die Stärken mit Hinweis (AC-219); `mop_after_vacuum` als unbekannte Option; Bezeichnungen der Stärken aus eigener Tabelle (AC-196). OE-7 A: Pseudo-Optionen ausgeblendet (AC-220; AC-194, AC-196, AC-203, AC-44 angepasst). |
| Neu | AC-217, AC-218 | Einstellungsbereich unabhängig von der Raumliste; „Wiederholungen“ nur mit geladener Raumliste (Nutzerentscheidung 2026-12-26, ADR 0006 X-7). Präzisiert: AC-189 (Wartezustand bis Zustandsänderung bzw. 90 s, Doppeltipp), AC-215 (Senden beim Entfernen, ADR X-4). |
| Neu | AC-182 bis AC-216 (AC-204 entfallen) | Eine Start-Taste mit Raumanzahl, Fortsetzen mit Hinweis, Wiederholungen ohne Auswahl, Saugstärke, Wisch-Intensität, Segment-Auswahl, Sichtbarkeit nach Modus, Reihenfolge, Sende-Verzögerung, README. |
| Backlog | Abschnitt „v0.4 Reinigungseinstellungen“ | „danach je Raum“ und Gate G-2 (Rest) gestrichen. |

## Offene Punkte / Annahmen

Entscheidungen des Nutzers (2026-12-26):

- **OE-1 A [Verbindlich]:** Raumanzahl in der Beschriftung, „Ausgewählte Räume reinigen (n)“ (AC-182).
- **OE-2 A [Verbindlich]:** Bei `paused` „Fortsetzen“ mit Hinweis „Auswahl gilt ab dem nächsten Start“,
  sonst gesperrt wie AC-124 (AC-187, AC-188).
- **OE-3 B [Verbindlich]:** Stärken nicht in der Kopfzeile, nur aufgeklappt sichtbar (AC-202).
- **OE-4 A [Verbindlich]:** Stärken auch während der Reinigung änderbar, wirken sofort (AC-200).
- **OE-5 [Verbindlich]:** Nur die für den Modus relevanten Stärken werden angezeigt; irrelevante sind
  ausgeblendet, nicht gesperrt. Unbekannter oder nicht verfügbarer Modus: beide sichtbar (AC-206 bis
  AC-209).
- **OE-6 C [Verbindlich]:** Anzeige wählt bei Pfeiltaste, Tippen oder Klick sofort mit; gesendet wird nach
  1 s Ruhe genau einmal der letzte Wert (Saugstärke, Wisch-Intensität). Wiederholungen lösen keinen
  Aufruf aus und gelten ohne Verzögerung (AC-193, AC-203, AC-211 bis AC-216).
- **Konzept/Mock-up [Verbindlich]:** Reihenfolge Standard-Reinigungsmodus, Saugstärke, Wisch-Intensität,
  Wiederholungen (AC-210); Segment-Auswahl für Saugstärke, Wisch-Intensität und Wiederholungen (AC-203).

- **Nachentscheidungen [Verbindlich] (2026-12-26, nach ADR-Rückfragen):** (1) Der Wähler
  „Standard-Reinigungsmodus“ bleibt ein natives Auswahlfeld (AC-121), auch wenn das Mock-up Kacheln zeigt.
  (2) Der Bereich „Einstellungen“ erscheint unabhängig von der Raumliste; „Wiederholungen“ nur bei
  geladener Raumliste (AC-217, AC-218).

Nichts mehr offen vor der Abnahme. G-4 (a) bis (c) folgt als Nachprüfung am Gerät nach Release v0.4.0.

- **OE-7 A [Verbindlich, entschieden 2026-12-27]: Pseudo-Optionen ausgeblendet (AC-220).** Abwägung zur
  Nachvollziehbarkeit: `fan_speed_list` enthält
  `off`, `smart_mode`, `custom`, die Wisch-Intensität `off`, `smart_mode`, `custom`. Am Gerät entsprechen
  sie Reinigungsmodi (Saugstärke `off` ≈ „Nur Wischen“, Wisch-Intensität `off` ≈ „Nur Saugen“,
  `smart_mode`/`custom` ≈ gleichnamige Modi, die laut G-4 (e) die Stärken sperren). **A (Empfehlung):** Die
  Karte blendet diese drei Werte in beiden Segment-Auswahlen aus (benannte Liste in der Karte, alle
  anderen gemeldeten Optionen bleiben dynamisch, AC-45). Meldet das Gerät einen dieser Werte als aktuellen
  Wert, gilt der Fall „Wert außerhalb der Optionen“ (kein Segment gewählt, Bezeichnung neben der
  Beschriftung, AC-194/AC-196). Folgen: AC-194/AC-196 „genau die Optionen“ werden zu „die Optionen ohne
  `off`, `smart_mode`, `custom`“; AC-203 nach Vorbehalt. **B:** Alle gemeldeten Optionen wählbar (Wortlaut
  heute). Dann kann eine Wahl der Stärke den Reinigungsmodus des Geräts umschalten, im Lauf die
  Sichtbarkeit nach AC-206 kippen und dem Standardmodus-Helfer widersprechen.
- **Gate G-4 (Gerätetest durch den Nutzer):** (d) und (e) liegen vor (2026-12-27, Referenzgerät S8 MaxV
  Ultra, Core-Integration): Optionen und Bezeichnungen siehe „Daten & Schnittstellen“; `mop_after_vacuum`
  wird nicht angeboten; in `custom` und `smart_mode` sind die Stärken am Gerät nicht einstellbar
  (AC-219). **(a) bis (c) sind kein Abnahme-Gate mehr [Verbindlich, Nutzerentscheidung 2026-12-27],
  sondern „Nachprüfung am Gerät nach Release v0.4.0“:** (a) Rücksprung von Saugstärke und
  Wisch-Intensität nach einem Lauf; (b) Einfluss des Modus-Setzens vor dem Start (AC-113) auf die Stärken;
  (c) Wirkung einer Änderung während einer laufenden Reinigung (AC-200). v0.4.0 nennt sie in der README als
  ungeprüfte Annahmen bzw. Grenzen (AC-205). AC-200 und AC-201 gelten vorläufig. Springen die Werte zurück
  (a), folgt eine Spec v0.4.x mit Standard-Helfern (analog AC-112 ff.); AC-201 gilt dann nicht mehr. Andere
  nötige Änderungen aus (b)/(c) kommen ebenfalls in v0.4.x.

Für den architect:

- **AC-215 (erledigt):** Machbarkeit in ADR 0006 X-4 bestätigt; Präzisierungen (Seite schließen/neu laden,
  getrennte Verbindung, Wechsel der Vacuum-Entität = verwerfen) stehen in AC-215.

Annahmen (mit der Freigabe bestätigt, sofern der Nutzer nichts anderes sagt):

- **[Festgelegt]** Maßgeblicher Modus im Dock bzw. im Leerlauf ist der gültige Standard aus dem Helfer,
  während eines Laufs der Zustand des Selects (Daten & Schnittstellen).
- **[Festgelegt]** Unbekannte Modus-Optionen (z. B. `mop_after_vacuum`) zeigen beide Auswahlen
  bedienbar; `custom` und `smart_mode` zeigen beide gesperrt mit Hinweis (AC-219, nach G-4 e).
- **[Festgelegt]** Fokus beim Ausblenden der fokussierten Auswahl geht auf den Wähler
  „Standard-Reinigungsmodus“ bzw. die Kopfzeile; keine `aria-live`-Ansage (AC-209).
- **[Festgelegt]** Externe Änderung während der Sende-Verzögerung: Die Wahl des Nutzers gilt (AC-213);
  Entität wird nicht verfügbar: Wert verworfen (AC-214).
- **[Festgelegt]** Screenreader: je Wahl eine Ansage über das Radio-Muster, kein zusätzliches
  `aria-live` außer für Fehler (AC-216).
- **[Festgelegt]** Die Auswahl „Wiederholungen“ bleibt ohne Raumauswahl bedienbar (nicht gesperrt),
  damit man die Wiederholungen vor der Raumwahl einstellen kann (AC-193).
- **[Festgelegt]** Bei n = 1 bleibt der Wortlaut „Ausgewählte Räume reinigen (1)“ (keine Singularform),
  damit die Taste beim Antippen weiterer Räume nicht den Wortlaut wechselt (AC-182).
- **[Festgelegt]** Die Beschriftungen im Stopp-Dialog (AC-119, „Ganze Reinigung starten“) bleiben
  unverändert.
- **[Festgelegt]** Die Wisch-Intensität ist am Gerät eine Select-Entität mit Optionen im Attribut
  `options`. Die Saugstärke hat keine eigene Select-Entität (Haupt-Spec, Daten & Schnittstellen).
- **Annahme:** Nicht-Admins dürfen `vacuum.set_fan_speed` und `select.select_option` aufrufen. Das wird
  in der Abnahme geprüft. Im Fehlerfall gilt AC-212.
