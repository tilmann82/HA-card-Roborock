# Spec (Änderung): Roborock-Karte v0.4.3 – Reinigungsmodus am Auftrag

> **Vermerk (2027-01-02):** in `docs/specs/roborock-card.md` eingearbeitet (v0.4.3), Abschnitt „Änderungen v0.4.3“,
> Teil A. Maßgeblich ist ab jetzt die Haupt-Spec; diese Datei bleibt als Entscheidungsverlauf erhalten.

- **Status:** Entwurf. OP-1 bis OP-6 sind entschieden (Nutzer, 2027-01-02). Die Architekturfrage (AF-1) ist in
  ADR 0009 entschieden; offen ist das Gerätetest-Gate (G-5). Nicht in
  `docs/specs/roborock-card.md` eingearbeitet.
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card.md` und den Entwürfen v0.4.0 bis v0.4.2)
- **Datum:** 2027-01-02
- **Version:** nominell 0.4.3. Die endgültige Nummer richtet sich nach der Reihenfolge mit der Fehlerbehebung
  „letzter Auftrag“.
- **Bezug:** `docs/specs/roborock-card.md` (Auftragsanzeige AC-62 ff., AC-67, AC-71, AC-85, AC-155),
  `docs/specs/roborock-card-v0.4.0-entwurf.md` (Bezeichnungen, Zuordnung Modus zu Auswahlen, AC-206),
  `docs/specs/roborock-card-v0.4.2-entwurf.md` (Bereiche und Editor AC-243 bis AC-250, AC-269, AC-271),
  ADR 0006 (Auftrags-Helfer, Erweiterungspunkt Formatversion 2), ADR 0008 (Layout-Optionen),
  `docs/architecture.md` Abschnitte 8 und 9

Kennzeichnung:

- **[Verbindlich]** = Entscheidung des Nutzers (2027-01-02).
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird.
  Nicht ausdrücklich bestätigt, siehe „Offene Punkte / Annahmen“.
- **[Gate G-5]** = gilt erst, wenn der Gerätetest G-5 die Annahme bestätigt.
- **[AF-1]** = hängt von der offenen Architekturentscheidung zur Herkunft der Information ab.

## Problem

Am Reinigungsauftrag sieht man heute nur, welche Räume dran sind und welchen Status sie haben. Womit gereinigt
wird oder wurde, zeigt die Karte nicht: nur Saugen, Saugen und Wischen oder nur Wischen, mit welcher Saugstärke,
welchem Wisch-Modus und welcher Wisch-Intensität. Nach dem Lauf lässt sich das auch am Gerät nicht mehr ablesen.
Das Select „Reinigungsmodus“ springt im Dock auf `vac_and_mop` zurück (G-2), und der Einstellungsbereich zeigt
den Modus für den **nächsten** Start. Heute muss man die Roborock-App öffnen oder sich merken, was man gewählt hat.

## Nutzer & Kontext

Wie in `roborock-card.md`: Haushaltsmitglieder auf Handy, Wandtablet und Desktop, die oft nur beiläufig
hinschauen („Wischt er gerade? Wurde vorhin auch gewischt?“). Oft haben sie nicht selbst gestartet, nutzen ein
anderes Gerät oder haben die Seite neu geladen.

## Ziel & Erfolgskriterien

- **[Verbindlich]** Der Auftragskopf zeigt in einer zusätzlichen Textzeile den Reinigungsmodus des Laufs mit
  Saugstärke, Wisch-Modus und Wisch-Intensität, **ohne** Wiederholungen. Beispiel: „Saugen und Wischen ·
  Saugstärke Ausgewogen · Wischen Standard, Intensiv“.
- **[Verbindlich]** Die Zeile ist genau so lange sichtbar wie der Auftrag selbst: während des Laufs und im
  Ergebnis, bis der nächste Lauf beginnt.
- **[Verbindlich]** Auch ein von außen gestarteter Lauf (App, Taste, Automation, ohne Plan) zeigt die Zeile,
  gefüllt aus den Gerätewerten.
- **[Verbindlich]** Der Kopf wird um diese eine Zeile höher. Platzhalter im Ladezustand und fertige Ansicht
  sind gleich hoch (Grundsatz aus AC-243 und AC-269).
- **[Verbindlich]** In der Kompaktklasse (kleinste Kartengröße, AC-85) erscheint die Zeile nicht.
- **[Verbindlich]** Die Zeile lässt sich in der Konfiguration der Karte ein- und ausschalten (Editor und YAML).
  Ist sie ausgeschaltet, entspricht das Layout v0.4.2.
- Messbar: Die Szenarien aus AC-288 bis AC-316 lassen sich in Tests als Ereignisfolge bzw. Konfiguration
  nachstellen. Eine Kopie, die nach dem Laufende neu geladen wurde, zeigt dieselbe Zeile wie die Kopie, die den
  Lauf live verfolgt hat.

## Umfang

## **Enthalten:**

- Textzeile „Laufmodus“ im Auftragskopf für laufende, pausierte und beendete Läufe, mit und ohne Plan,
  auch für Ganz-Haus-Pläne.
- Neue Rolle **Wisch-Modus** (Select des Geräts). Sie wird über das Gerät erkannt wie die übrigen Rollen und ist
  in YAML und im Editor überschreibbar. Bisher lag sie außerhalb von v0.4.0.
- Bezeichnungen für den Wisch-Modus (de/en).
- Ermitteln des Laufmodus je Lauf (Herkunft: AF-1). Alle Geräte zeigen ihn gleich, auch nach Neuladen, soweit
  der Auftrag selbst angezeigt wird.
- Ausblenden der Zeile in der Kompaktklasse (AC-307).
- Schalt-Option „Reinigungsmodus am Auftrag anzeigen“ in Editor und YAML, mit Validierung (AC-308 bis
  AC-316). Name und Form legt der architect fest.
- Gerätetest G-5 und Dokumentation (README, Spec, ADR-Nachtrag bzw. neues ADR, Gestaltungsvorgabe).

## **Ausdrücklich nicht enthalten:**

- **[Verbindlich]** Modus oder Einstellungen je Raum.
- **[Verbindlich]** Änderungen am Modus während des Laufs, weder als Bedienung noch als Anzeige von
  Zwischenständen (AC-292).
- **[Verbindlich]** Ein Verlauf früherer Läufe oder ihrer Modi.
- **[Verbindlich]** Bedienung über die Zeile. Sie ist reine Anzeige, ohne Tippziel und ohne Verknüpfung zum
  Einstellungsbereich.
- **[Verbindlich]** Wiederholungen in der Zeile.
- Behebung des Fehlers „letzter abgeschlossener Auftrag bleibt nicht zuverlässig sichtbar“. Er wird separat
  analysiert. Diese Spec koppelt die Zeile nur an die Sichtbarkeit des Auftrags (AC-298).
- Änderungen an Start, Startsperren, Standard-Reinigungsmodus, Einstellungsbereich, Stopp-Dialog und Kartenbild.
  Ausnahmen sind die neue Rolle und der neue Schalter im Editor.
- Setzen des Wisch-Modus durch die Karte.
- Eine eigene Höhenstufe für die Kompaktklasse.

## Daten & Schnittstellen

| Bereich | Festlegung |
|---|---|
| **Laufmodus** (Begriff) | Vier Teilwerte eines Laufs: Reinigungsmodus (Select „Reinigungsmodus“), Saugstärke (Vacuum-Attribut `fan_speed`), Wisch-Modus (Select „Wisch-Modus“, neue Rolle) und Wisch-Intensität (Select „Wisch-Intensität“). **[Verbindlich, OP-2]** Es gelten die Werte beim **Laufbeginn**, also beim Übergang `docked`/`idle` → `cleaning` (AC-142). Spätere Änderungen im Lauf ändern die Zeile nicht. |
| **Herkunft [AF-1, offen]** | Der Nutzer hat nicht entschieden; der architect wägt im ADR ab. **Option A, Gerätewerte:** Die Teilwerte kommen aus den Zuständen der Entitäten zum Laufbeginn. Nach Laufende bzw. Neuladen werden sie aus dem HA-Verlauf dieser Entitäten rekonstruiert, weil der Select im Dock zurückspringt (G-2). Das braucht G-5 und einen lesbaren Verlauf der Entitäten. **Option B, Auftrags-Helfer Formatversion 2:** Die startende Karte schreibt die beim Start gültigen Werte mit in den Helfer. Das ist eine Codec-Änderung mit der Längengrenze `min(max, 255)`. Format 1 muss lesbar bleiben; ältere Karten zeigen bei Format 2 den Rückfall ohne Plan. Läufe von außen schreiben keinen Helfer, Option B deckt sie also **nicht** ab; für sie bleibt Option A nötig (AC-295). Zulässig ist auch eine Kombination: B für eigene Starts, A für Läufe von außen, dazu eine Regel für Widersprüche. Die Anforderungen unten gelten unabhängig von der Herkunft. |
| Reinigungsmodus | Select „Reinigungsmodus“ (Rolle vorhanden). Optionen am Referenzgerät: `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`. |
| Saugstärke | `fan_speed` (vorhanden). Bezeichnungen aus v0.4.0, Tabelle „Bezeichnungen der Stärken“. |
| Wisch-Intensität | Rolle vorhanden (v0.4.0). Bezeichnungen aus v0.4.0. |
| Wisch-Modus (neu) | Select des Geräts. Optionen am Referenzgerät laut G-4 (d): `standard, deep, deep_plus, fast, smart_mode, custom`. Nur gelesen. Erkennung über das Gerät wie bei den übrigen Rollen, überschreibbar unter der neuen Rolle `mop_mode` im Schlüssel `entities` bzw. im Editorfeld „Wisch-Modus“ (beschränkt auf `select`). |
| Bezeichnungen Wisch-Modus **[Festgelegt]** | de/en: `standard` Standard/Standard, `deep` Tief/Deep, `deep_plus` Tief+/Deep+, `fast` Schnell/Fast, `smart_mode` Smart/Smart, `custom` Benutzerdefiniert/Custom. Jeder andere Wert erscheint als lesbar aufbereiteter Rohwert (wie AC-45). |
| Bezeichnungen Reinigungsmodus **[Verbindlich, OP-1]** | Aus v0.4.0: `vacuum` Nur Saugen, `vac_and_mop` Saugen und Wischen, `mop` Nur Wischen, `custom` Benutzerdefiniert, `smart_mode` Smart (de; en laut bestehender Tabelle der Karte). Unbekannte Optionen erscheinen als Rohwert. |
| Teilwerte je Modus **[Festgelegt]** | Analog zur Tabelle „Zuordnung Modus → sichtbare Auswahlen“ (AC-206): `vacuum` nur Saugstärke; `mop` nur Wisch-Modus und Wisch-Intensität; `vac_and_mop` und jede unbekannte Option alle drei. `custom` und `smart_mode` haben keine Teilwerte (OP-3), weil sie am Gerät nicht einstellbar sind (G-4 e). |
| Aufbau der Zeile **[Verbindlich, OP-1]** | `<Modus> · Saugstärke <Saugstärke> · Wischen <Wisch-Modus>, <Wisch-Intensität>` (en: `<Mode> · Suction <…> · Mop <…>, <…>`). Fehlende Teile entfallen samt Trenner. Die Präfixe verhindern Verwechslungen, weil es „Standard“ als Wisch-Modus und als Wisch-Intensität gibt. Die Feinform legt der ui-designer fest. |
| Kompaktklasse **[Verbindlich, OP-4; Schwelle Festgelegt]** | Bestehende Schwelle der Karte: Container- bzw. Spaltenbreite **unter 320 px** (Kompaktklasse, AC-85; `docs/architecture.md`, Abschnitt „Bekannte Grenzen“). Ab 320 px gilt die normale Darstellung. |
| Schalt-Option (neu) | Ein Wahrheitswert „Reinigungsmodus am Auftrag anzeigen“ in YAML und im Editor. **Name, Form und Ort legt der architect fest (ADR 0008 bzw. Nachtrag).** Unverbindlicher Vorschlag: ein Unterpunkt des Bereichs „Auftrag“ bei den Layout-Optionen aus v0.4.2. Standardwert: OP-6. Die Option wirkt nur auf die Anzeige der eigenen Kopie. |
| Offline / nicht verfügbar | Die Karte speichert nichts selbst zwischen: kein Browserspeicher und kein zusätzlicher Helfer, abgesehen von Format 2, falls AF-1 es so entscheidet. |

## Akzeptanzkriterien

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

- **AC-295 [Verbindlich, Gate G-5]:** Given ein von außen gestarteter Lauf (kein Plan, Rückfall nach AC-78).
  When der Auftrag angezeigt wird, Then zeigt die Zeile den Laufmodus aus den Gerätewerten beim Laufbeginn, nach
  denselben Regeln wie AC-288 bis AC-291.
- **AC-296 [Verbindlich]:** Given ein aktiver Lauf. When die Oberfläche neu geladen oder die Karte auf einem
  anderen Gerät geöffnet wird, Then zeigt die Zeile nach Abschluss des Ladens denselben Text wie eine Kopie, die
  den Lauf seit Laufbeginn live verfolgt (analog AC-67, AC-271).
- **AC-297 [Verbindlich, abhängig von der Fehlerbehebung „letzter Auftrag“]:** Given ein beendeter Lauf, dessen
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
- **AC-300 [AF-1, nur falls das ADR Formatversion 2 wählt]:** Given ein Helfer im Format 1 (ältere Karte) oder
  eine ältere Karte (v0.3.3 bis v0.4.2), die einen Helfer im neuen Format liest. When der Auftrag angezeigt
  wird, Then zeigt die neue Karte den Plan weiter korrekt an, und die Zeile folgt AC-295 bzw. AC-291. Die ältere
  Karte zeigt den Rückfall ohne Plan und stürzt nicht ab. Jede zulässige Raumauswahl, die in Format 1 passte,
  passt auch mit Laufmodus in den Helfer; andernfalls gilt der bestehende Hinweis „Helfer zu kurz“.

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

*Schalt-Option*

- **AC-308 [Verbindlich, Darstellung Festgelegt]:** Given der Editor. When der Nutzer ihn öffnet, Then gibt es
  einen beschrifteten Schalter „Reinigungsmodus am Auftrag anzeigen“ (en: „Show cleaning mode on job“). Sein
  Zustand entspricht der Konfiguration bzw. dem Standardwert (OP-6). Den Ort legt der architect fest;
  unverbindlicher Vorschlag: direkt beim Schalter des Bereichs „Auftrag“ (AC-248).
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
  und die Zeile folgt dem Standardwert aus OP-6. Die Karte schreibt die Konfiguration nicht von selbst um.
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

## Randfälle & Fehlerverhalten

- **Später Plan (Lauf beginnt vor dem Start-Rücklesen, AC-141):** Die Zeile richtet sich nach dem Laufbeginn,
  nicht nach dem Eintreffen des Plans (AC-292).
- **Widerspruch zwischen gesendeten und gemeldeten Werten:** Tritt nur bei einer Kombination nach AF-1 auf,
  z. B. wenn die App den Modus zwischen Karten-Start und Laufbeginn ändert. Die Regel legt das ADR fest; alle
  Kopien müssen dasselbe anzeigen (AC-296, AC-297).
- **Verlauf nicht lesbar (Rückfall AC-80):** Die Zeile zeigt, was live ermittelbar ist; sonst gilt AC-291.
- **Pausierter Lauf, Moppwäsche, Rückfahrt zum Dock:** Die Zeile bleibt unverändert (AC-292).
- **Ganz-Haus-Plan (`vacuum.start`):** Es gelten dieselben Regeln wie beim Raumplan.
- **Kleinste Kartengröße:** keine Zeile (AC-307).
- **Option wird während eines Laufs eingeschaltet:** Die Zeile erscheint mit dem Laufmodus dieses Laufs, nicht
  mit den aktuellen Gerätewerten (AC-292, AC-310).

## Nicht-funktionale Anforderungen

- **Datenschutz:** Keine zusätzlichen personenbezogenen Daten. Bei Option B stehen nur Optionswerte im Helfer,
  keine Namen.
- **Performance:** Keine zusätzliche periodische Abfrage. Zusätzliche Verlaufsabfragen (Option A) bleiben auf
  das bestehende Verlaufsfenster begrenzt.
- **Wartbarkeit:** Bezeichnungen stehen in der bestehenden Übersetzungstabelle. Optionen sind nie fest
  verdrahtet; unbekannte Werte erscheinen als Rohwert.
- **Barrierefreiheit:** AC-303 und AC-316. Bei `prefers-reduced-motion` wird die Zeile nicht animiert.

## UI-Anforderungen

- Sekundärtext im Auftragskopf, zurückhaltend: Systemschrift, semantische HA-Variablen, keine Hex-Werte, Hell
  und Dunkel gleichwertig. Keine Pills und keine Symbole, sofern der ui-designer nichts anderes begründet.
- Reine Anzeige ohne Tippziel. Die Gestaltungsvorgabe des ui-designers kommt vor Rot (wie bei früheren
  Inkrementen).
- Zustände: Laden (reservierte Zeile, AC-301), kein Inhalt (Zeile fehlt, AC-291), nicht aktuell (AC-299),
  Kompaktklasse und Option aus (keine Zeile, keine Reserve; AC-307, AC-309).
- Editor: Schalter mit Label de/en (AC-308, AC-316).

## Offene Punkte / Annahmen

- **AF-1 (Architektur, offen):** Herkunft des Laufmodus: Option A (Gerätewerte und HA-Verlauf), Option B
  (Helfer Formatversion 2) oder eine Kombination. Der Nutzer hat nicht entschieden; die Entscheidung trifft das
  ADR. Läufe von außen (AC-295) brauchen in jedem Fall Gerätewerte. Ebenfalls im ADR: Name, Form und Ort der
  Schalt-Option (AC-308).
- **G-5 (Gerätetest-Gate, neue Annahme, ungeprüft):** Während `cleaning` melden das Select
  „Reinigungsmodus“, `fan_speed`, das Select „Wisch-Modus“ und das Select „Wisch-Intensität“ die tatsächlich
  für den Lauf gültigen Werte, und zwar rechtzeitig zum Laufbeginn (bei eigenen Starts nach dem Setzen des
  Standardmodus, AC-113). Am Referenzgerät zu prüfen: (a) eigener Raumstart mit `mop`, (b) Ganz-Haus-Start,
  (c) Start aus der App mit abweichendem Modus, (d) Verzögerung der Zustände gegenüber dem Laufbeginn, (e) ob die
  Teilwerte im HA-Verlauf aufgezeichnet werden (Recorder, Attribut `fan_speed`). Fällt G-5 negativ aus, gelten
  AC-295 und Option A nicht wie formuliert, und die Spec muss nachgezogen werden.
- **Abhängigkeit von der Fehleranalyse „letzter Auftrag“:** AC-297 und damit die Zusage „bis zum nächsten
  Start“ greifen nur, soweit der beendete Auftrag selbst zuverlässig angezeigt wird. Die Behebung gehört nicht zu
  dieser Spec. Reihenfolge und Versionsnummer stimmt das Hauptgespräch ab.
- **OP-1 [Entschieden, Nutzer 2027-01-02]:** Bezeichnungen aus der bestehenden Tabelle („Saugen und
  Wischen“) und die Präfixe „Saugstärke“/„Wischen“ (AC-288).
- **OP-2 [Entschieden, Nutzer 2027-01-02]:** Es gelten die Werte beim Laufbeginn; Änderungen im Lauf ändern
  die Zeile nicht (AC-292).
- **OP-3 [Entschieden, Nutzer 2027-01-02]:** `custom`/`smart_mode` erscheinen nur als Modusbezeichnung
  (AC-290); in `starting` gibt es keine Zeile (AC-294).
- **OP-4 [Entschieden, Nutzer 2027-01-02]:** In der kleinsten Kartengröße erscheint die Zeile nicht. Prüfbare
  Schwelle ist die bestehende Kompaktklasse: Container- bzw. Spaltenbreite unter 320 px (AC-307). Eine
  Höhenstufe gibt es dafür bisher nicht; braucht der architect eine, ist das ein ADR-Nachtrag.
- **OP-5 [Entschieden, Nutzer 2027-01-02]:** Die Rolle Wisch-Modus ist neu (bisher außerhalb von v0.4.0); ihre
  Bezeichnungen stehen in der Tabelle oben.
- **OP-6 [Entschieden, Nutzer 2027-01-02: C]: Standardwert der Schalt-Option**, wenn die Konfiguration sie nicht
  nennt (AC-312).
  - **A, Standard an:** Die Zeile ist sofort auffindbar. Bestehende Dashboards werden aber um eine Zeile höher;
    bei fester Rasterhöhe kann in der Karte gescrollt werden müssen (ADR 0008, Risiko 7). AC-243 gilt dann nur
    mit der Ausnahme aus AC-302.
  - **B, Standard aus:** Bestehende Dashboards bleiben unverändert, AC-243 ist strikt erfüllt. Die Zeile muss
    man im Editor erst entdecken.
  - **C, fehlend = aus, neue Karten = an:** Die Vorschlagskonfiguration einer neu hinzugefügten Karte enthält
    die Option eingeschaltet. **Empfehlung**, weil sich kein bestehendes Dashboard ungefragt ändert
    (Rückwärtskompatibilität, AC-243, AC-309) und neue Nutzer das Feature trotzdem sofort sehen. Das README
    weist Bestandsnutzer auf die Option hin.
