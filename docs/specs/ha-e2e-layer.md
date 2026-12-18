# Spec: Wiederverwendbarer HA-E2E-Testlayer für Karten

- **Status:** zur Freigabe
- **Art:** Package
- **Datum:** 2026-12-14

> Hinweis: Diese Spec stammt aus dem Template vor der Aufteilung in zwei Templates. AC-45 bis AC-47
> (Grenztest) sind mit der Aufteilung gegenstandslos; der Grenztest entfällt.

## Problem

Karten aus `templates/ha-card` werden heute nur mit Unit- und Komponententests (happy-dom) geprüft.
Ob eine Karte in einem echten Home Assistant lädt, live aktualisiert, in der Kartenauswahl erscheint
und in Hell und Dunkel lesbar bleibt, prüft bisher niemand automatisch. Das bleibt Handarbeit an der
Dev-Instanz.

Im Testrepo `SW-Factory-test` gibt es für die Raumtemperatur-Karte einen ausgereiften E2E-Layer
(Quell-Spec `room-temperature-card-ha-e2e.md`, AC-1 bis AC-34, ADR 0004). Er hat Token-Schutz,
Vorbereitung und Aufräumen der Instanz und Harness-Tests. Er ist aber fest auf diese eine Karte
verdrahtet (Elementname, Ressource, Build-Datei, Entitäten, Ansichten, Suchtext). Ohne Übernahme
müsste jede neue Karte den Layer kopieren und von Hand anpassen. Dabei driften die Kopien
auseinander, und Fehler im Token-Schutz werden mehrfach gepflegt.

Später wird dieses Template in zwei eigenständige Repos aufgeteilt, eines für HA-Karten und eines
für Webapps. Beide bleiben pnpm-Monorepos. Ist der Layer quer über die Repo-Wurzel verteilt, wird
dieser Split teuer und fehleranfällig. Der Layer muss deshalb von Anfang an in ein reines HA-Repo
verschiebbar sein.

Grundlage: `docs/handover/ha-e2e-layer.md`.

## Nutzer & Kontext

- **Wer:** Entwickler und die Agenten der Factory (`test-engineer`, `implementer`, `reviewer`), die
  eine HA-Karte bauen oder abnehmen. Später zusätzlich, wer den Split der Templates durchführt.
- **Wo:** Entwicklungsrechner (macOS/Linux) mit Docker und der lokalen Testinstanz (`pnpm ha:up`).
- **Wie oft:** HA-Läufe manuell, typischerweise vor dem Review und vor der Abnahme einer Karte.
  Harness- und Grenztests laufen bei jedem `pnpm check` und in CI.

## Ziel & Erfolgskriterien

- Eine mit `pnpm new:card <name>` erzeugte Karte besitzt sofort einen lauffähigen HA-E2E-Lauf. Alle
  Standardprüfungen sind ohne Handarbeit grün. Einzige Ausnahme ist die Fokusprüfung, die sichtbar
  übersprungen wird (AC-1 bis AC-4).
- Der Mechanismus liegt einmal zentral im Monorepo. Kartenspezifisches steht in einer kleinen
  Konfiguration je Karte (AC-5 bis AC-7).
- Die Schutzeigenschaften der Quelle bleiben erhalten: Token-Schutz, Aufräumen, Isolation,
  Reproduzierbarkeit (AC-13 bis AC-24).
- Der Layer liegt vollständig im HA-Bereich. Er ist durch eine Bestandsliste und einen automatischen
  Grenztest als verschiebbar belegt (AC-44 bis AC-50).
- Abnahme: `pnpm check` grün (inklusive Harness- und Grenztests), danach zwei aufeinanderfolgende
  `pnpm test:ha`-Läufe mit der lokalen Karte `cards/demo` gegen eine eigene Testinstanz, beide grün
  mit identischem Ergebnis (AC-38).

## Umfang

### Enthalten (MVP)

- Zentraler, kartenunabhängiger Layer im Monorepo, vollständig im HA-Bereich. Inhalt: Runner mit
  Token-Maskierung, Guard, Preflight, HA-Client, Vorbereitung und Aufräumen, Fixtures, Hilfen für
  Darstellung, Render-Zählung und Kartenauswahl, Farbhilfen, Harness-Tests.
- Eine Konfiguration je Karte mit kartenspezifischen Angaben (siehe „Daten & Schnittstellen“).
- Erweiterung von `templates/ha-card`: Skript `test:ha`, ausgefüllte Konfiguration, Spec-Skelett mit
  allen Standardprüfungen. Diese sind Smoke, Live-Update, Kartenauswahl, Render-Zählung, Hell/Dunkel
  mit axe-Kontrast, Fokus, Breiten und Screenshots.
- Anpassung der Template-Karte: Sie rendert nur noch, wenn sich für sie relevante Daten ändern, also
  ihre Konfiguration oder der Zustand ihrer Entität. Damit ist die Render-Zählung von Anfang an grün
  (AC-42).
- Die Harness-Tests laufen in `pnpm check` und in einer eigenen CI-Workflow-Datei für HA, ohne HA
  und ohne Token.
- Testinstanz fest auf HA 2026.12.2. Die zentrale `dev/homeassistant/config/configuration.yaml`
  bleibt die einzige Quelle der Demo-Entitäten.
- Ignore-Regeln für den HA-Bereich (Ergebnisordner aller Karten, `cards/demo/`) in einer eigenen
  `.gitignore` im HA-Bereich. Dazu `.env.example` mit Platzhaltern.
- Verschiebbarkeit:
  - Bestandsliste aller HA-Bestandteile des Repos, neue und vorhandene
  - automatischer Grenztest in `pnpm check`, der Querverweise zwischen HA-Bereich und
    Webapp-Bereich verbietet
  - Wurzel-Einträge, die dieser Layer braucht, sind auf ein Minimum beschränkt, markiert und gelistet
- Dokumentation: Einrichtung der Testinstanz und des Tokens, Ablauf eines Laufs, Regeln beim Lauf,
  Felder der Konfiguration und ein Kopierschritt für den Auszug einer einzelnen Karte in ein eigenes
  Repo.
- Lokale Entwicklungs- und Abnahmekarte `cards/demo`, aus dem Template erzeugt und nicht
  committet.

### Ausdrücklich nicht enthalten

- Der Split selbst in ein HA-Repo und ein Webapp-Repo und eine Probe-Verschiebung in ein leeres
  Verzeichnis.
- Umbau vorhandener HA-Bestandteile. `dev/homeassistant`, `scripts/deploy-card.mjs`,
  `release-card.yml`, `templates/ha-card`, die Root-Skripte `ha:up`/`ha:down` und die HA-Abschnitte
  in CLAUDE.md und im Designleitfaden bleiben, wo sie sind. Sie werden nur in die Bestandsliste
  aufgenommen. Ausnahmen sind ausdrücklich genannt: das Image festlegen (AC-39) und die
  Template-Erweiterung (AC-1, AC-42, AC-43).
- Ein gemeinsames Hilfspaket für Webapps, z. B. Farb- und Kontrasthilfen, axe-Helfer oder
  Token-Maskierung. Alles bleibt strikt HA-spezifisch.
- HA-Läufe (`test:ha`) in CI oder in `pnpm check`.
- Eine Tap-Aktion oder ein anderes fokussierbares Element in der Template-Karte.
- Automatischer Auszug einer Karte samt Layer in ein eigenes Repo (nur dokumentierter Kopierschritt).
- Nachrüsten bestehender Karten per Befehl (das Template enthält keine bestehenden Karten). Die
  Dokumentation nennt die nötigen Schritte.
- Kartenspezifische Prüfungen über die Standardprüfungen hinaus, z. B. die Zustandsprüfungen
  `unknown` und `abc` der Raumtemperatur-Karte. Sie bleiben Sache der jeweiligen Karten-Spec.
- Eigene Demo-Entitäten je Karte (z. B. Paket-YAML je Karte).
- Unterstützung anderer HA-Versionen als 2026.12.2 über eine Warnung hinaus.
- Pixelvergleich von Screenshots.
- Visueller Editor, VoiceOver und Wirkung von Tap-Aktionen in HA.
- Änderungen an Webapps (`apps/`, `templates/web-app`).

## Daten & Schnittstellen

- **Bereiche des Repos:**
  - **HA-Bereich:** `cards/`, `templates/ha-card`, `dev/homeassistant`, der Ort des Layers, die
    HA-Workflow-Dateien und HA-Skripte, die die Bestandsliste nennt.
  - **Webapp-Bereich:** `apps/` und `templates/web-app`.
  - **Gemeinsame Wurzel:** Repo-weite Werkzeugkonfiguration, z. B. Workspace-Definition,
    Biome-Konfiguration, TypeScript-Basiskonfiguration, Root-`package.json` und `ci.yml`. Beide
    Bereiche dürfen sie nutzen, dürfen aber nicht voneinander abhängen.
- **Bestandsliste der HA-Bestandteile:** eine Liste in der Dokumentation. Sie nennt jeden HA-Pfad
  und jeden HA-spezifischen Eintrag in gemeinsamen Wurzeldateien, mit kurzem Zweck. Sie ist die
  Grundlage für den späteren Split und für den Kopierschritt beim Auszug einer Karte.
- **Instanz:** HA 2026.12.2 aus `dev/homeassistant/docker-compose.yml` (Image fest auf diese
  Version, nicht `stable`). Erreichbar unter `HA_E2E_URL`. Anmeldung mit `HA_E2E_TOKEN`
  (langlebiges Token eines Admin-Nutzers `e2e`). Beide Werte stehen in `.env.local` im Repo-Root.
- **Demo-Entitäten (zentral, `configuration.yaml`):** `input_number.demo_temperature`
  (Ausgangswert 21), `sensor.demo_raumtemperatur` (Template-Sensor, `device_class: temperature`) und
  `input_boolean.demo_light` (fremde Entität). Karten nennen in ihrer Konfiguration nur Entitäts-IDs.
- **Konfiguration je Karte** enthält mindestens:
  - Elementname bzw. Kartentyp (`custom:<name>-card`)
  - Build-Befehl und Build-Datei
  - Ressourcen-URL
  - Hauptentität und treibende Entität für Live-Update (mit Ausgangswert)
  - fremde Entität für die Render-Zählung
  - Angabe, ob die Karte per Tastatur fokussierbar ist
  - Karten des Test-Dashboards
  - Suchtext und erwarteter Name in der Kartenauswahl

  Ein generiertes Projekt bringt die Werte für die Template-Karte bereits ausgefüllt mit, als
  „nicht fokussierbar“.
- **Test-Dashboard je Karte:** eigener `url_path`, abgeleitet aus dem Kartennamen, mit den Ansichten
  für Karten und Breiten. So kommen sich Läufe verschiedener Karten nicht in die Quere.
- **Ressource je Karte:** Typ Modul, genau einmal vorhanden, liefert den aktuellen Build.
- **Besitz der Daten:** Die Instanz gehört dem Entwickler. Ein Lauf ändert nur das Dashboard, die
  Ressource und die Entitäten seiner Karte, die virtuelle Testentität sowie die Demo-Entitäten. Die
  Demo-Entitäten setzt er danach zurück.
- **Offline:** Ohne erreichbare Instanz bricht der Lauf ab (AC-10).

## Akzeptanzkriterien

### Gruppe A: Einbindung über das Template

- **AC-1:** Given ein sauberes Repo, When `pnpm new:card wetter` ausgeführt wird, Then enthält
  `cards/wetter` das Skript `test:ha`, eine ausgefüllte E2E-Konfiguration und ein Spec-Skelett mit
  allen Standardprüfungen aus Gruppe F. Ein Platzhalter `__NAME__`, `__CLASS__` oder `__TITLE__`
  bleibt nirgends stehen.
- **AC-2:** Given eine frisch erzeugte Karte und `pnpm install` ist gelaufen, When `pnpm check`
  ausgeführt wird, Then ist es grün, ohne dass an der Karte etwas von Hand geändert wurde.
- **AC-3:** Given eine frisch erzeugte Karte, eine laufende, onboarded Testinstanz und eine gültige
  `.env.local`, When `pnpm --filter ./cards/<name> test:ha` ausgeführt wird, Then sind AC-25 bis
  AC-32, AC-34 und AC-35 grün, ohne Handarbeit an der Karte. AC-33 ist als übersprungen mit
  Begründung ausgewiesen (AC-43), kein Test ist rot.
- **AC-4:** Given eine frisch erzeugte Karte, When man ihre Dateien durchsieht, Then enthält sie
  keine Kopie des Layer-Mechanismus. Gemeint sind Runner, Guard, Preflight, HA-Client und Fixtures.
  Sie nutzt den zentralen Layer.

### Gruppe B: Konfiguration je Karte

- **AC-5:** Given zwei Karten mit unterschiedlicher Konfiguration, When für jede `test:ha` läuft,
  Then verwendet jeder Lauf ausschließlich Elementname, Ressource, Build-Datei, Entitäten, Dashboard
  und Suchtext seiner eigenen Konfiguration. Kein Wert der Raumtemperatur-Karte ist im Layer
  hartkodiert.
- **AC-6:** Given eine Konfiguration, in der ein Pflichtfeld fehlt oder einen falschen Typ hat, When
  `test:ha` gestartet wird, Then bricht der Lauf vor jedem Zugriff auf die Instanz ab: Exit-Code
  ungleich 0, die Meldung nennt das Feld und die Konfigurationsdatei.
- **AC-7:** Given eine Konfiguration nennt eine Entitäts-ID, die es in der Instanz nicht gibt und die
  keine virtuelle Testentität ist, When der Lauf startet, Then bricht er vor dem ersten Test ab:
  Exit-Code ungleich 0, die Meldung nennt die Entitäts-ID und verweist auf `configuration.yaml`.

### Gruppe C: Einstieg und Abbruch

- **AC-8:** Given das Repo ist installiert, When `pnpm check`, `pnpm test`, `pnpm test:e2e` oder
  einer der CI-Workflows läuft, Then wird kein Test ausgeführt, der eine HA-Instanz braucht.
- **AC-9:** Given `HA_E2E_URL` oder `HA_E2E_TOKEN` fehlt oder ist leer, When `test:ha` gestartet
  wird, Then bricht der Lauf vor dem ersten Test ab: Exit-Code ungleich 0, die Meldung nennt jede
  fehlende Variable und den Ort `.env.local`, aber keinen Variablenwert.
- **AC-10:** Given beide Variablen sind gesetzt, aber die Instanz ist nicht erreichbar, When
  `test:ha` gestartet wird, Then bricht der Lauf ab: Exit-Code ungleich 0, die Meldung nennt die URL
  und verweist auf `pnpm ha:up`.
- **AC-11:** Given die Instanz ist erreichbar, aber das Token wird abgelehnt oder gehört zu einem
  Nutzer ohne Admin-Rechte, When `test:ha` gestartet wird, Then bricht der Lauf ab: Exit-Code
  ungleich 0, die Meldung unterscheidet „Token ungültig“ von „Nutzer ist kein Admin“ und enthält das
  Token nicht.
- **AC-12:** Given die Instanz meldet eine andere Version als 2026.12.2, When der Lauf startet, Then
  nennt die Konsolenausgabe gefundene und erwartete Version als Warnung, und die Tests laufen weiter.

### Gruppe D: Vorbereitung der Instanz

- **AC-13:** Given eine onboarded Instanz ohne Test-Dashboard, Ressource und Testentität der Karte,
  When der Lauf startet, Then sind vor dem ersten Test Dashboard, Ressource und virtuelle
  Testentität so angelegt, wie die Konfiguration der Karte es beschreibt.
- **AC-14:** Given Dashboard und Ressource der Karte existieren bereits, auch mit abweichendem
  Inhalt, When der Lauf startet, Then entsprechen sie danach genau dem Sollzustand, und die
  Ressource der Karte gibt es genau einmal.
- **AC-15:** Given der Quellcode der Karte wurde seit dem letzten Lauf geändert, When der Lauf
  startet, Then lädt das Test-Dashboard den Build aus dem aktuellen Quellstand.
- **AC-16:** Given die Vorbereitung schlägt fehl, When der Lauf startet, Then bricht er ab: Exit-Code
  ungleich 0, die Meldung nennt den fehlgeschlagenen Schritt, und es laufen keine Tests mit
  unvollständigem Aufbau.
- **AC-17:** Given in der Instanz existieren Dashboard und Ressource einer anderen Karte, When
  `test:ha` für diese Karte läuft, Then sind Dashboard und Ressource der anderen Karte danach
  unverändert.

### Gruppe E: Aufräumen und Isolation

- **AC-18:** Given ein Test hat eine Demo-Entität geändert, When der Test endet, egal ob bestanden
  oder fehlgeschlagen, Then hat die Entität wieder ihren Zustand von vor dem Test.
- **AC-19:** Given der Lauf hat die virtuelle Testentität angelegt, When er endet, egal ob
  bestanden, fehlgeschlagen oder nach erfolgreicher Vorbereitung abgebrochen, Then existiert die
  Testentität nicht mehr.
- **AC-20:** Given mehrere HA-Tests einer Karte, When der Lauf ausgeführt wird, Then laufen sie
  nacheinander und nicht parallel.
- **AC-21:** Given ein vollständiger Lauf ist beendet, When derselbe Befehl ohne Codeänderung sofort
  noch einmal läuft, Then ist das Ergebnis jedes Tests gleich.

### Gruppe G: Schutz des Tokens

- **AC-22:** Given ein Lauf mit gültigem Token, auch mit fehlgeschlagenen Tests, When er endet, Then
  kommt der Wert von `HA_E2E_TOKEN` in der gesamten Konsolenausgabe nicht vor, auch nicht über
  Ausgabe-Chunk-Grenzen hinweg.
- **AC-23:** Given ein Lauf mit gültigem Token, auch mit fehlgeschlagenen Tests, When er endet, Then
  hat er keinen Trace, kein Video und keinen HTML-Report erzeugt. Keine Datei, die er im Repo erzeugt
  oder geändert hat, enthält den Token-Wert.
- **AC-24:** Given ein Lauf hat Dateien erzeugt (Fehler-Screenshots, Farbmodus-Screenshots,
  Ergebnisse), When danach `git status` ausgeführt wird, Then erscheint keine dieser Dateien als neu
  oder geändert. Das gilt für jede aus dem Template erzeugte Karte, ohne eigenen `.gitignore`-Eintrag.

### Gruppe F: Standardprüfungen je Karte

- **AC-25 (Smoke):** Given das Test-Dashboard der Karte ist geladen, When die Karte mit ihrer
  Hauptentität gerendert ist, Then ist das Element der Karte sichtbar, es gibt keine HA-Fehlerkarte,
  und der Zustand der Hauptentität erscheint in der Karte.
- **AC-26 (Live-Update):** Given die Karte zeigt den Wert zur treibenden Entität im Ausgangswert,
  When der Test die treibende Entität über die HA-API auf einen anderen Wert setzt, Then zeigt die
  Karte innerhalb des Timeouts den neuen Wert, ohne Neuladen der Seite.
- **AC-27 (Kartenauswahl):** Given das Test-Dashboard ist im Bearbeitungsmodus, When der Test den
  Dialog „Karte hinzufügen“ öffnet und nach dem konfigurierten Suchtext (`picker.search`) sucht,
  Then ist die Karte im Dialog mit dem konfigurierten Namen sichtbar und über ihren zugänglichen
  Namen auswählbar, und der Eintrag der Karte in `window.customCards` enthält diesen Namen und eine
  nicht leere Beschreibung. Geprüft wird der Eintrag selbst, nicht die Anzeige der Beschreibung im
  Dialog (siehe Randfall „Beschreibung in der Kartenauswahl“).
- **AC-28 (Beispielkonfiguration):** Given die Karte ist im Dialog ausgewählt, When HA die
  Beispielkonfiguration aus `getStubConfig` erzeugt, Then zeigt die Vorschau die Karte ohne
  Fehlermeldung. Nach Abbruch des Dialogs ist die gespeicherte Dashboard-Konfiguration unverändert.
- **AC-29 (Render-Zählung, Gegenprobe):** Given die Karten sind fertig gerendert und die Zählung
  läuft von außen im Browser, ohne Hilfscode im Produktivcode der Karte, When der Test die treibende
  Entität ändert, Then hat mindestens die Karte zur Hauptentität erneut gerendert.
- **AC-30 (Render-Zählung, fremde Entität):** Given dieselbe Zählung, When der Test die fremde
  Entität umschaltet und HA die Änderung an das Frontend gemeldet hat, Then hat keine Instanz der
  Karte erneut gerendert. Die Prüfung ist im Spec-Skelett aktiv und wird nicht übersprungen.
- **AC-31 (Kontrast hell):** Given das Test-Dashboard mit Default-Theme und hellem Farbschema des
  Browsers, When die Karten gerendert sind, Then meldet die axe-Prüfung für den Bereich der Karten
  keinen Kontrastverstoß nach WCAG 2.1 AA.
- **AC-32 (Kontrast dunkel):** Given wie AC-31 mit dunklem Farbschema, When die Karten gerendert
  sind, Then meldet die Prüfung keinen Kontrastverstoß. Der Kartenhintergrund unterscheidet sich
  messbar vom hellen Modus, als Nachweis, dass das dunkle Theme greift.
- **AC-33 (Fokus):** Given eine Karte, die laut Konfiguration per Tastatur erreichbar ist, When sie
  im hellen und im dunklen Modus per Tastatur fokussiert wird, Then ist ein Fokusindikator innerhalb
  der echten `ha-card` sichtbar und nicht abgeschnitten.
- **AC-34 (Breiten):** Given das Test-Dashboard mit einer Ansicht, in der die Karte etwa 150 px, und
  einer, in der sie etwa 600 px breit ist, When die Karte mit langem Namen und Zahlenwert gerendert
  wird, Then läuft weder Titel noch Wert über die Karte hinaus, und der Wert ist nicht abgeschnitten.
- **AC-35 (Screenshots):** Given ein vollständiger Lauf, When er endet, Then liegt für Hell und
  Dunkel je ein Screenshot des Test-Dashboards in einem gitignorierten Ordner der Karte, den die
  Dokumentation nennt. Kein Test vergleicht die Screenshots automatisch.

### Gruppe H: Harness, Repo und Dokumentation

- **AC-36:** Given das Repo ohne `cards/demo` und ohne `.env.local`, When `pnpm check` läuft oder
  die HA-Workflow-Datei in CI läuft, Then laufen die Harness-Tests des Layers mit und sind grün. Sie
  decken mindestens ab: Maskierung, Guard, Runner (Argumente, Signale, Umgebung, Aufräumen),
  Preflight-Meldungen, Vorbereitung, Restore und Konfigurationsprüfung. Keiner davon kontaktiert eine
  HA-Instanz.
- **AC-37:** Given `cards/demo` existiert lokal und ein HA-Lauf hat Ergebnisse erzeugt, When
  `git status` ausgeführt wird, Then erscheinen weder `cards/demo` noch Ergebnisdateien. Die
  zuständigen Ignore-Regeln stehen in einer `.gitignore` im HA-Bereich, nicht in der
  Root-`.gitignore`. Der `git status`-Vergleich des Guards meldet deswegen keinen Fehler.
- **AC-38 (Abnahme):** Given ein sauberer Arbeitsbaum, eine laufende Testinstanz 2026.12.2 und
  `cards/demo`, aus dem aktuellen Template erzeugt, When nacheinander `pnpm check` und zweimal
  `pnpm --filter ./cards/demo test:ha` ausgeführt werden, Then sind alle drei Läufe grün, und beide
  HA-Läufe haben je Test dasselbe Ergebnis. Übersprungen ist nur AC-33.
- **AC-39:** Given `dev/homeassistant/docker-compose.yml`, When man das Image liest, Then ist es fest
  auf die Version 2026.12.2 gesetzt.
- **AC-40:** Given die Dokumentation des Layers, When ein Entwickler ihr folgt, Then findet er:
  - die Einrichtung (Instanz starten, Onboarding, Nutzer `e2e`, Token, `.env.local`)
  - den Befehl für einen Lauf
  - die Regeln beim Lauf (nur Testinstanz, nicht bedienen, sauberer Arbeitsbaum)
  - die Felder der Konfiguration, inklusive wie man die Fokusprüfung aktiviert
  - die Schritte zum Kopieren des Layers beim Auszug einer einzelnen Karte in ein eigenes Repo,
    gestützt auf die Bestandsliste (AC-44)
- **AC-41:** Given das Repo, When nach `.env.example` gesucht wird, Then existiert sie mit leeren
  Platzhaltern für `HA_E2E_URL` und `HA_E2E_TOKEN` und steht in der Bestandsliste. `.env.local` ist
  gitignoriert.

### Gruppe I: Anpassung der Template-Karte

- **AC-42:** Given eine aus dem Template erzeugte Karte mit gesetzter Konfiguration und gerendertem
  Zustand, When `hass` ein neues Objekt erhält, in dem sich nur der Zustand einer fremden Entität
  geändert hat, Then rendert die Karte nicht erneut. Ändert sich der Zustand ihrer eigenen Entität
  oder ihre Konfiguration, rendert sie erneut und zeigt den neuen Stand. Das gilt im
  Komponententest und in echter HA (AC-29, AC-30).
- **AC-43:** Given eine aus dem Template erzeugte Karte, deren Konfiguration sie als nicht
  fokussierbar ausweist (Voreinstellung, keine Tap-Aktion), When `test:ha` läuft, Then wird die
  Fokusprüfung (AC-33) als übersprungen ausgewiesen, mit der Begründung „Karte hat kein
  fokussierbares Element“ im Testbericht. Sie gilt nicht als bestanden und nicht als rot. Wird die
  Karte in der Konfiguration als fokussierbar markiert, läuft AC-33 ohne weitere Änderung am
  Spec-Skelett.

### Gruppe J: Verschiebbarkeit in ein reines HA-Repo

- **AC-44 (Bestandsliste):** Given die Dokumentation, When man die Bestandsliste der
  HA-Bestandteile liest, Then nennt sie jeden Pfad des HA-Bereichs mit kurzem Zweck: Layer,
  `cards/`, `templates/ha-card`, `dev/homeassistant`, `scripts/deploy-card.mjs`, `release-card.yml`,
  HA-Workflow-Datei, `.gitignore` des HA-Bereichs und `.env.example`. Sie nennt außerdem jeden
  HA-spezifischen Eintrag in gemeinsamen Wurzeldateien, mindestens `ha:up`/`ha:down` in der
  Root-`package.json` und die HA-Abschnitte in CLAUDE.md und im Designleitfaden.
- **AC-45 (Grenztest, HA nach Web):** Given eine Datei im HA-Bereich importiert, referenziert oder
  liest einen Pfad im Webapp-Bereich (`apps/`, `templates/web-app`), When `pnpm check` läuft, Then
  schlägt es fehl, und die Meldung nennt die verweisende Datei und den Zielpfad.
- **AC-46 (Grenztest, Web nach HA):** Given eine Datei im Webapp-Bereich importiert, referenziert
  oder liest einen Pfad im HA-Bereich, When `pnpm check` läuft, Then schlägt es ebenso mit Nennung
  beider Pfade fehl.
- **AC-47 (Grenztest, Normalfall):** Given der Stand nach Umsetzung dieser Spec, inklusive einer
  frisch erzeugten Karte und einer frisch erzeugten Webapp, When `pnpm check` läuft, Then meldet der
  Grenztest keinen Verstoß.
- **AC-48 (Harness ohne Wurzelbindung):** Given die Harness-Tests des Layers, When man ihre Eingaben
  prüft, Then lesen sie weder die Root-`package.json` noch `.github/workflows/ci.yml`. Eine Änderung
  an einer dieser Dateien, die keinen HA-Eintrag betrifft, lässt die Harness-Tests unverändert grün.
- **AC-49 (eigene CI-Datei):** Given die CI-Konfiguration, When man sie durchsieht, Then laufen die
  Harness-Tests in einer eigenen Workflow-Datei für HA. `ci.yml` enthält keinen HA-spezifischen
  Schritt, der durch diese Spec hinzukommt.
- **AC-50 (minimale Wurzel-Einträge):** Given der Diff dieser Spec gegenüber `main`, When man die
  Änderungen an gemeinsamen Wurzeldateien betrachtet (z. B. Root-`package.json`, Root-`.gitignore`,
  `pnpm-workspace.yaml`), Then ist jede HA-bezogene Änderung dort durch einen Kommentar oder eine
  eindeutige Benennung als HA-spezifisch erkennbar und in der Bestandsliste aufgeführt. Die
  Dev-Abhängigkeiten des Layers (Playwright, axe) stehen nicht in der Root-`package.json`.

## Randfälle & Fehlerverhalten

- **Zugangsdaten oder Konfiguration fehlerhaft:** Das führt immer zu einem roten Abbruch mit
  verständlicher Meldung (AC-6, AC-7, AC-9 bis AC-11). Es wird nie still übersprungen.
- **Abweichende HA-Version:** Nur Warnung (AC-12). HA-interne Abhängigkeiten liegen getrennt, sodass
  ein HA-Update nur dort bricht: Editor-Selektor, deutsche Labels im Kartenauswahldialog,
  Startbildschirm, `lovelace/config`.
- **Beschreibung in der Kartenauswahl:** HA 2026.12.2 zeigt die Beschreibung aus
  `window.customCards` im Dialog „Karte hinzufügen“ nur für Einträge ohne Live-Vorschau an. Eine
  Karte mit `getStubConfig` (Pflicht laut CLAUDE.md, siehe AC-28) erhält eine Vorschau, und die
  Beschreibung erscheint dann nicht im DOM. AC-27 prüft deshalb den sichtbaren Namen im Dialog und
  die Beschreibung nur im Eintrag selbst. Ändert eine spätere HA-Version dieses Verhalten, bleibt
  AC-27 unverändert gültig.
- **Altlasten früherer Läufe:** Nach hartem Abbruch, z. B. Strg+C während der Vorbereitung, stellt
  der nächste Lauf den Sollzustand trotzdem her (AC-14) und räumt danach auf.
- **Karte nicht gebaut oder Ressource nicht ladbar:** Die Tests schlagen mit einem Hinweis auf
  Build oder Ressource fehl, nicht nur mit einem Timeout.
- **Langsame Instanz:** Kurz nach `pnpm ha:up` warten die Tests auf sichtbare Zustände mit
  begrenztem Timeout. Feste Wartezeiten gibt es nicht.
- **Karte ohne Tastaturbedienung:** Die Fokusprüfung wird sichtbar übersprungen (AC-43).
- **Karte als fokussierbar markiert, aber ohne fokussierbares Element:** AC-33 ist rot und meldet,
  dass kein Element den Fokus erhalten hat. Es wird nicht stillschweigend übersprungen.
- **Kartenname mit `-card`-Endung:** `pnpm new:card wetter-card` erzeugt eine gültige Konfiguration
  ohne doppeltes `-card` (bestehende Logik von `new:card`).
- **Arbeitsbaum nicht sauber:** Der Guard vergleicht `git status` vor und nach dem Lauf. Fremde
  Änderungen, die vor dem Lauf bestanden, führen nicht zu einem Fehlalarm. Neue nicht ignorierte
  Dateien schon.
- **Neuer HA-Bestandteil ohne Listeneintrag:** Der Grenztest erkennt nur Querverweise, nicht eine
  unvollständige Bestandsliste. Die Pflege der Liste prüft der Review.
- **Gemeinsame Wurzeldateien:** Verweise aus einem Bereich auf gemeinsame Werkzeugkonfiguration
  (z. B. TypeScript-Basiskonfiguration) sind keine Grenzverletzung.
- **Nutzer bedient die Instanz während des Laufs:** Das wird nicht abgefangen. Die Dokumentation
  weist darauf hin.
- **Produktive HA-Instanz in `HA_E2E_URL`:** Das wird nicht technisch verhindert. Die Dokumentation
  verbietet es ausdrücklich.

## Nicht-funktionale Anforderungen

- **Sicherheit:**
  - Das Token wird nie ausgegeben, geschrieben oder committet.
  - `DEBUG_FILE` wird aus der Kindumgebung entfernt.
  - Kein Trace, kein Video, kein HTML-Report.
  - Restrisiko aus ADR 0004 der Quelle (Nachtrag 12) wird dokumentiert: selbst gesetzte
    Playwright-Variablen mit freiem Ausgabepfad.
- **Stabilität:** Keine festen Wartezeiten und lokal keine automatischen Wiederholungen. Zwei Läufe
  liefern dasselbe Ergebnis.
- **Wartbarkeit:**
  - Der Mechanismus existiert genau einmal im Repo, vollständig im HA-Bereich.
  - Der Sollzustand der Instanz je Karte ist an einer Stelle beschrieben.
  - HA-interne Abhängigkeiten sind gekapselt.
  - Jeder Test nennt die AC, die er abdeckt.
- **Verschiebbarkeit:** Der spätere Split in ein HA-Repo soll im Wesentlichen aus dem Kopieren der
  gelisteten Pfade und Wurzel-Einträge bestehen, ohne Codeänderung am Layer (Ziel, über AC-44 bis
  AC-50 abgesichert, nicht durch Probe-Verschiebung belegt).
- **Abhängigkeiten:** Keine neue Laufzeitabhängigkeit der Karten. Neue Dev-Abhängigkeiten nur mit
  Begründung im ADR (Quelle: Playwright, axe für Playwright), nur im HA-Bereich.
- **Qualitätsregeln:** kein `any`, keine Snapshot-Assertions, keine auskommentierten Blöcke, Biome,
  Testbeschreibungen auf Englisch, Doku auf Deutsch.
- **Laufzeit:** Ein HA-Lauf für eine Karte dauert höchstens etwa 2 Minuten (Richtwert). Harness-
  und Grenztests verlängern `pnpm check` nur moderat (Richtwert unter 1 Minute).
- **Kosten:** keine. Alles läuft lokal bzw. in der bestehenden CI.

## UI-Anforderungen

Keine eigene Oberfläche. Die Darstellungsprüfungen (AC-31 bis AC-35) sichern die Vorgaben aus
CLAUDE.md und dem Designleitfaden für Karten ab: Kontrast in Hell und Dunkel, sichtbarer Fokus,
kein Überlauf. Die Anpassung der Template-Karte (AC-42) ändert ihr Aussehen nicht. Konsolenmeldungen
sind deutsch, knapp und nennen die nächste Handlung.

## Offene Punkte / Annahmen

- **Bestätigt durch den Nutzer:**
  - Abnahme mit `cards/demo` (AC-38). Eine frische Karte besteht die Standardprüfungen ohne
    Handarbeit (AC-3). `cards/demo` ist gitignoriert. Kein HA-Lauf in CI.
  - Die Template-Karte rendert nur bei relevanten Änderungen. Die Render-Zählung ist von Anfang an
    grün (AC-30, AC-42).
  - Die Template-Karte bekommt keine Tap-Aktion. Die Fokusprüfung wird sichtbar übersprungen
    (AC-43).
  - Split später in zwei eigenständige pnpm-Monorepos, HA-Karten und Webapps. Der Split ist nicht
    Teil dieser Spec.
  - Verschiebbarkeit über Bestandsliste und Grenztest, ohne Probe-Verschiebung. Der Bestand wird
    nicht umgebaut. So wenig Wurzel-Kopplung wie möglich, eigene HA-Workflow-Datei und eigene
    `.gitignore` im HA-Bereich.
  - Kein gemeinsames Hilfspaket für Webapps.
  - Der Layer bleibt zentral im Monorepo. Beim Auszug einer einzelnen Karte gibt es einen
    dokumentierten Kopierschritt.
  - AC-27 prüft die Beschreibung im Eintrag von `window.customCards`, nicht in der Anzeige des
    Dialogs (Befund aus dem echten Lauf gegen HA 2026.12.2, siehe Randfall „Beschreibung in der
    Kartenauswahl“).
- **Annahme (nicht ausdrücklich bestätigt):** Die axe-Prüfung gilt für eine frische Karte in Hell
  und Dunkel ohne Anpassung als bestanden, weil die Karte nur HA-Theme-Variablen nutzt. Stellt der
  Architekt etwas anderes fest, ist die Template-Karte anzupassen, nicht das Kriterium.
- **Annahme:** `.env.local` bleibt im Repo-Root (Bestand der Quelle). Sie und `.env.example` sind
  gelistete Wurzel-Einträge. Liegt `.env.example` nach Entscheidung des Architekten im HA-Bereich,
  gilt AC-41 entsprechend.
- **Offen für den Architekten (keine Anforderungsfragen):**
  - Form und Ort des Layers innerhalb des HA-Bereichs (z. B. Workspace-Paket)
  - Ort der Harness-Tests
  - ob die HA-Workflow-Datei einen Browser braucht
  - Form der Konfiguration
  - Umsetzung des Grenztests (Erkennung von Importen, Pfadangaben und Skriptverweisen)
  - Format und Ort der Bestandsliste
  - Umgang mit H12 der Quelle (`callWs` öffnet je Aufruf eine Verbindung)
- **Übernommene offene Punkte der Quelle:** Ein echter Lauf mit ungültigem Token ist nur durch
  Preflight-Tests belegt. Der Locale-Test prüft nur die Konfiguration. Der Pixelvergleich am
  Fokusring ist nur in zwei aufeinanderfolgenden Läufen belegt.
