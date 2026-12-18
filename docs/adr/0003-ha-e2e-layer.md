# ADR 0003: Wiederverwendbarer HA-E2E-Testlayer als Workspace-Paket `packages/ha-e2e`

- **Status:** Akzeptiert
- **Datum:** 2026-12-14
- **Spec:** docs/specs/ha-e2e-layer.md
- **Quelle:** `SW-Factory-test`, ADR 0004 (E2E-Layer der Raumtemperatur-Karte inkl. Nachträge) und
  ADR 0005 im externen Projekt-Repo `SW-Factory-test` (Auszug in ein eigenes Repo; dieser ADR liegt
  nicht in diesem Template und ist nicht verlinkt), Übergabe `docs/handover/ha-e2e-layer.md`

> Hinweis: Dieses Dokument stammt aus dem Template vor der Aufteilung in zwei Templates und bleibt
> inhaltlich unverändert bis auf den Verweis auf ADR 0005, der als extern (Projekt-Repo
> `SW-Factory-test`) gekennzeichnet ist.

## Kontext

Der E2E-Layer der Quelle (ADR 0004) ist erprobt. Er schützt das Token, bereitet die Instanz vor und
räumt sie wieder auf, und er hat Harness-Tests. Fest verdrahtet ist er aber auf eine einzige Karte.
Die Spec verlangt:

- **Einmal zentral, je Karte nur Konfiguration (AC-4 bis AC-7).** Eine frisch erzeugte Karte ist ohne
  Handarbeit grün (AC-1 bis AC-3). Nur die Fokusprüfung wird sichtbar übersprungen (AC-43).
- **Schutzeigenschaften der Quelle bleiben erhalten (AC-13 bis AC-24).** Kein HA-Lauf in
  `pnpm check` und in CI (AC-8). Die Harness-Tests laufen dort aber (AC-36).
- **Verschiebbarkeit (AC-44 bis AC-50).** Der Layer liegt vollständig im HA-Bereich, eine
  Bestandsliste und ein Grenztest belegen das. Dazu kommen eine eigene CI-Datei, eine eigene
  `.gitignore` im HA-Bereich und möglichst wenige Einträge in der Wurzel. Playwright und axe stehen
  nicht in der Root-`package.json`.

Der Architekt hatte offene Punkte aus der Spec zu entscheiden:

- Ort und Form des Layers
- Ort der Harness-Tests
- ob CI einen Browser braucht
- Form der Konfiguration
- Umsetzung des Grenztests
- Format und Ort der Bestandsliste
- H12 der Quelle (`callWs` öffnet je Aufruf eine Verbindung)
- HA-Anteile in `.claude/`

Vier Zielkonflikte hat der Mensch am 2026-12-14 entschieden (siehe „Beantwortete Fragen“).

Befund im Repo:

- Der Workspace umfasst `apps/*`, `cards/*` und `packages/*`.
- Das Root-Skript `test` ist `pnpm -r --if-present test`. `ci.yml` ruft `lint`, `typecheck`, `test`
  und `build` einzeln auf, nicht `pnpm check`.
- Die Template-Karte rendert heute bei jedem neuen `hass`. Ihr Vitest-`include` ist auf
  `src/**/*.test.ts` begrenzt, Specs unter `e2e-ha/` sieht Vitest also nicht.
- Karten- und Webapp-Pakete tragen beide das Präfix `@factory/`.
- `scripts/deploy-card.mjs` kopiert nach `dev/homeassistant/config/www/cards`.

## Optionen

### 1. Ort und Form des Layers

**1A: Workspace-Paket `packages/ha-e2e` (`@factory/ha-e2e`).** Das Paket enthält:

- den Mechanismus
- eine eigene Playwright-Konfiguration
- das Bin `ha-e2e`

Karten binden es als `workspace:*`-Dev-Abhängigkeit ein.

- **Vorteile:**
  - Keine Änderung an `pnpm-workspace.yaml`.
  - Playwright und axe stehen nur im Paket.
  - Der Layer existiert genau einmal (AC-4).
  - Beim Auszug einer Karte ist er ein kopierbares Verzeichnis.
- **Nachteile:**
  - `packages/` wird ein gemischter Ordner: Gemeinsames und HA-Spezifisches liegen nebeneinander.
    Der Grenztest muss deshalb paketweise zuordnen.
  - Die Regel „nach `packages/` erst bei zweiter Nutzung“ ist erfüllt, weil jede Karte das Paket
    nutzt (Template und `cards/demo`).
- **Aufwand:** M.
- **Risiken:**
  - Die Testdateien liegen außerhalb des Konfigurationsordners und werden über pnpm-Symlinks
    aufgelöst (siehe Risiko 1).

**1B: Neuer Bereich `ha/e2e` mit Eintrag `ha/*` in `pnpm-workspace.yaml`.**

- **Vorteile:** Ein klar erkennbarer HA-Ordner für den Split.
- **Nachteile:**
  - Ändert eine gemeinsame Wurzeldatei.
  - Führt einen neuen Top-Level-Begriff ein, während `dev/homeassistant` und `cards/` dort bleiben,
    wo sie sind.
- **Aufwand:** M.

**1C: Verzeichnis ohne Paket, das Karten per relativem Pfad einbinden (`../../ha-e2e/…`).**

- **Nachteile:**
  - Abhängigkeiten lassen sich aus dem Verzeichnis nicht auflösen.
  - Jede Karte bräuchte Playwright selbst. Dann drohen zwei Instanzen von `@playwright/test`.
  - Beim Auszug einer Karte brechen die Pfade.
- Verworfen.

**1D: Layer im Template, also Kopie in jeder Karte.** Verletzt AC-4. Verworfen.

### 2. Form der Konfiguration je Karte

**2A: `ha-e2e.config.json` im Kartenordner.** Ein reines JS-Modul `config.mjs` im Layer prüft sie
und meldet Feld und Datei. Das geschieht im Runner, bevor Playwright startet (AC-6).

- **Vorteile:**
  - Der Runner (`.mjs`) kann sie ohne TS-Laden lesen.
  - `new.mjs` ersetzt Platzhalter darin wie in jeder Textdatei.
  - Die Typen für TS-Code liefert JSDoc in `config.mjs` (checkJs).
- **Nachteile:** Keine Autovervollständigung beim Schreiben, die Prüfung meldet Fehler erst beim Start.
- **Aufwand:** S.

**2B: `ha-e2e.config.ts` mit `defineCardE2eConfig()`.**

- **Vorteile:** Typen beim Schreiben.
- **Nachteile:**
  - Der Runner kann TS nicht ohne Weiteres laden. Type-Stripping hängt von der genauen
    Node-22-Version ab, und `engines` erlaubt `>=22`.
  - Die Prüfung rückt deshalb erst ins Setup-Projekt.
- **Aufwand:** S–M.

### 3. Ort und Runner der Harness-Tests

**3A: `packages/ha-e2e/harness/`, weiterhin als Playwright-Projekt `harness`.** Das Paketskript
`test` = `playwright test -c playwright.ha.config.ts --project=harness`.

- **Vorteile:**
  - 1:1-Portierung des Sicherheitsnetzes.
  - `ha-setup` hängt weiter von `harness` ab.
  - Ohne Browser-Fixtures braucht Playwright keine installierten Browser.
- **Nachteile:** Ein zweiter Test-Runner neben Vitest im Repo.
- **Aufwand:** M (Portierung, Lösen der Kartenbindung).

**3B: Harness auf Vitest umschreiben.**

- **Vorteile:** Einheitlich mit dem Stack.
- **Nachteile:**
  - Alle Harness-Tests müssten umgeschrieben werden.
  - Die Abhängigkeit `ha-setup → harness` ginge verloren.
  - Das Sicherheitsnetz wird ausgerechnet beim Umzug angefasst.
- **Aufwand:** L.

### 4. Grenztest (AC-45 bis AC-47)

**4A: Textscan in der gemeinsamen Wurzel: `scripts/check-boundaries.mjs` mit
`scripts/check-boundaries.test.mjs` (`node --test`).** Geprüft werden alle Dateien aus
`git ls-files`, auch Markdown. Erkannt werden:

- relative Pfade (`./`, `../`), aufgelöst gegen den Ordner der Datei
- repo-relative Pfade mit Bereichspräfix
- Paketnamen aus `package.json` der Workspace-Pakete, zugeordnet über das Verzeichnis, nicht über
  das gemeinsame Präfix `@factory/`
- `workspace:`-Abhängigkeiten

URLs (`://`) zählen nicht. Die Bereiche kommen aus zwei Quellen: Der HA-Bereich steht in der
Bestandsliste, der Webapp-Bereich (`apps/`, `templates/web-app/`) fest im Skript.

- **Vorteile:**
  - Keine Abhängigkeit.
  - Erkennt auch Pfade in Skripten, YAML und Doku.
  - Die Bestandsliste ist die einzige Quelle für HA-Pfade.
- **Nachteile:** Heuristisch, Fehlalarme sind möglich. Sie werden durch Umformulieren behoben,
  nicht durch Ausnahmen.
- **Aufwand:** M.

**4B: Importgraph (TS-Compiler-API oder `dependency-cruiser`).**

- **Nachteile:**
  - Neue Abhängigkeit.
  - Übersieht Pfade in Skripten, YAML und Markdown, AC-45 verlangt aber „referenziert oder liest“.
- Verworfen.

**4C: Nur `workspace:`-Abhängigkeiten in `package.json` prüfen.** Übersieht relative Pfade.
Verworfen.

**Ort des Tests:** Er liest beide Bereiche. Läge er im HA-Bereich, verstieße er selbst gegen
AC-45. Deshalb liegt er in der gemeinsamen Wurzel.

### 5. Bestandsliste

**5A: `docs/ha-bestandsliste.md`.** Eine Tabelle mit den Spalten Pfad | Art (Bereich/Wurzeleintrag)
| Zweck. Sie liegt im gemeinsamen `docs/` und wird vom Grenztest maschinell gelesen. Die
Betriebsdoku des Layers (AC-40) steht in `packages/ha-e2e/README.md` und wandert mit dem Layer.

**5B: Bestandsliste in der Layer-README.** Die Liste umfasst aber mehr als den Layer, etwa `cards/`
und `dev/homeassistant`. Außerdem soll ein Skript in der Wurzel sie lesen. Verworfen.

### 6. H12: eine WebSocket-Verbindung je `callWs`

**6A: Beibehalten, hinter der Schnittstelle `HaClient` gekapselt.** Je Lauf gibt es etwa zehn
WS-Aufrufe (Setup, Kartenauswahl). Einfach, erprobt, Aufwand 0.

**6B: Sitzung mit einer Verbindung je Lauf (Lebenszyklus, Wiederverbindung).** Mehr Code und mehr
Fehlerfälle, ohne messbaren Nutzen. Verworfen.

## Entscheidung

Gewählt: **1A, 2A, 3A, 4A, 5A, 6A**. Dazu kommen die Antworten des Menschen zu Skelett, Agenten und
Markdown (siehe unten). Keine neue Abhängigkeit außer der Übernahme von `@playwright/test` und
`@axe-core/playwright` aus der Quelle, und zwar nur in `packages/ha-e2e`.

Die Mechanik der Quelle (ADR 0004) gilt unverändert weiter. Das betrifft:

- Option 1-i: `process.loadEnvFile`
- 2A mit 2-i: `hassTokens` und Wrapper mit Maskierung
- 3A mit 3-i: eigener Client, `deploy:dev` und Vergleich des Rohtexts
- 4A: Prototyp-Wrap von `render`
- 5-i, 5-iii und 5-vi: Farbschema, Panel-Ansicht `breite`, axe mit `fromShadowDom`
- 8B: Projekte `harness`, `ha-setup`, `ha`, `ha-teardown`
- alle Nachträge: Prozessgruppe, Teardown-Lauf nach Signal, `git status -uall`, Allowlist der
  Argumente, `DEBUG_FILE`

Dieser ADR regelt nur, was sich durch die Verallgemeinerung und die Verschiebbarkeit ändert.

### Modulzuschnitt

| Ort | Verantwortung |
|---|---|
| `packages/ha-e2e/package.json` | `@factory/ha-e2e`, privat. Bin `ha-e2e` → `bin/run.mjs`. Skript `test` (Harness). `dependencies`: `@playwright/test`, `@axe-core/playwright`, damit Karten sie transitiv bekommen. Das ist nur Testwerkzeug, keine Laufzeitabhängigkeit einer Karte. |
| `bin/run.mjs`, `src/redact.mjs`, `src/guard.mjs` | Runner, Maskierung, Nachkontrolle, portiert aus der Quelle. Repo-Wurzel über `git rev-parse --show-toplevel`, Kartenordner = `process.cwd()`. |
| `src/config.mjs` (JSDoc-Typen in config.mjs, checkJs) | Liest und prüft `ha-e2e.config.json`. Leitet ab: Dashboard `e2e-<name>`, Ressource `/local/cards/<name>-card.js`, Build-Datei (Vorgabe `dist/<name>-card.js`, überschreibbar über `build.file`), Element `<name>-card`. |
| `playwright.ha.config.ts` | Eine Konfiguration für alle Karten. `testDir` von `ha` = `<Kartenordner>/e2e-ha`, `harness` = `packages/ha-e2e/harness`, `outputDir` = `<Kartenordner>/ha-e2e-results/artifacts`. Kartenordner und Marker kommen vom Runner über die Umgebung. |
| `src/env.ts`, `preflight.ts`, `ha-client.ts`, `provision.ts`, `cleanup.ts`, `restore.ts`, `desired-state.ts` | Wie in der Quelle, aber der Sollzustand wird aus der Kartenkonfiguration berechnet. Neu ist die Entitätsprüfung (AC-7) nach dem Preflight. |
| `src/ha-internals/` (`card-picker.ts`, Teile von `ha-browser.ts`/`appearance.ts`) | Kapselt HA-Interna: Editor-Selektor, deutsche Labels, `#ha-launch-screen`, `lovelace/config`. |
| `src/fixtures.ts`, `index.ts` | Exportiert `test`, `expect` und Fixtures (`ha`, `haPage`, `openView`, `restore`, `cardConfig`) sowie Hilfen für Smoke, Render-Zählung, Darstellung und Kartenauswahl. Karten importieren nur von hier, damit es genau eine Playwright-Instanz gibt. |
| `src/color.ts` | Farbhilfen, HA-spezifisch, kein gemeinsames Paket. |
| `harness/**` | Harness-Tests ohne HA und ohne Browser-Fixtures. Pfade beziehen sich auf das Paket bzw. ein temporäres Fixture-Repo, nicht auf Root-`package.json` oder `ci.yml` (AC-48). |
| `README.md` | Einrichtung, Befehl, Regeln, Felder der Konfiguration, Kopierschritt beim Auszug, Restrisiko `DEBUG_FILE`/Playwright-Variablen (AC-40). |
| `templates/ha-card/ha-e2e.config.json` | Ausgefüllte Konfiguration mit `focusable: false` (Felder siehe unten). |
| `templates/ha-card/e2e-ha/standard.spec.ts` | Ein ausformulierter `test()` je AC-25 bis AC-35, jeweils wenige Zeilen mit Layer-Hilfen. AC-33 mit `test.skip(!focusable, "Karte hat kein fokussierbares Element")`. |
| `templates/ha-card/package.json`, `tsconfig.json` | `"test:ha": "ha-e2e"`, Dev-Abhängigkeit `@factory/ha-e2e: workspace:*`. `tsconfig` schließt `e2e-ha` ein. |
| `templates/ha-card/src/__NAME__-card.ts` | `shouldUpdate`: rendert nur bei Änderung von `_config` oder bei neuer Referenz von `hass.states[entity]` (AC-42). |
| `cards/.gitignore` | `demo/`, `*/ha-e2e-results/` (AC-24, AC-37). |
| `.github/workflows/ha-e2e.yml` | Harness-Tests und Kartentests ohne HA, ohne Token, ohne `playwright install`. Pfadfilter auf den HA-Bereich (AC-49). |
| `scripts/check-boundaries.mjs` (+ Test) | Grenztest in der gemeinsamen Wurzel. Eingehängt im Root-Skript `test` als `node --test scripts/*.test.mjs && pnpm -r --if-present test`. Läuft damit in `pnpm check` und über `pnpm test` in `ci.yml`, ohne neuen Schritt dort. |
| `docs/ha-bestandsliste.md` | Bestandsliste nach 5A (AC-44). |
| `.env.example` (Wurzel) | Leere `HA_E2E_URL=`, `HA_E2E_TOKEN=`. Die Ausnahme in der Root-`.gitignore` besteht schon (AC-41). |
| `dev/homeassistant/docker-compose.yml` | Image `ghcr.io/home-assistant/home-assistant:2026.12.2` (AC-39). |

**Felder von `ha-e2e.config.json`:**

- `name`: Kebab-Name, daraus abgeleitet Elementname, Kartentyp, Dashboard und Ressource
- `build`: `build.script`, Vorgabe `deploy:dev`, und `build.file`, Vorgabe `dist/<name>-card.js`.
  Beide optional. *Nachtrag (Inkrement 2):* Die Vorgabe entspricht der Build-Ausgabe des Templates
  (`vite.config.ts`: `fileName` `<name>-card.js`, `outDir` `dist`; `scripts/deploy-card.mjs` kopiert
  `dist/*.js` nach `www/cards/`). Damit passt sie ohne Eingabe zur abgeleiteten Ressource. Der Override
  ist für Karten mit eigenem `build.script` gedacht und muss ein relativer Pfad innerhalb des
  Kartenordners mit Endung `.js` sein, sonst bricht die Konfigurationsprüfung mit Feldname ab. Die
  Ressourcen-URL bleibt abgeleitet; wer `build.file` überschreibt, muss die Datei selbst unter
  `/local/cards/<name>-card.js` bereitstellen. Die Spec („Build-Datei" als Konfigurationsinhalt) ist
  damit erfüllt, wie bei Elementname und Ressource, die ebenfalls aus `name` abgeleitet werden.
- `entities.main`
- `entities.driver`: ID, Ausgangswert, Änderungswert und erwartete Anzeige
- `entities.foreign`
- `focusable`
- `dashboard.cards`: Lovelace-Kartenkonfigurationen der Ansicht `karten`. Die Ansicht `breite` wird
  aus `entities.main` und einem langen Namen erzeugt.
- `picker.search`
- `picker.name`

Die Template-Werte:

- `sensor.demo_raumtemperatur` als Hauptentität
- `input_number.demo_temperature`, Ausgangswert 21, als treibende Entität
- `input_boolean.demo_light` als fremde Entität

**Isolation zwischen Karten (AC-17):** Die Vorbereitung fasst nur Dashboard und Ressource mit der
eigenen abgeleiteten URL an. Die virtuelle Testentität heißt `sensor.e2e_<name_mit_unterstrich>`.

### Datenfluss und Zustand

Ein Lauf geht so durch die Schichten:

1. `pnpm --filter ./cards/<x> test:ha` startet `ha-e2e` mit dem Kartenordner als `cwd`.
2. Der Runner lädt `<Wurzel>/.env.local`, prüft die Variablen (AC-9) und die Konfiguration (AC-6)
   und merkt sich `git status`.
3. Er startet Playwright mit der Layer-Konfiguration und der Umgebung `HA_E2E_RUNNER`,
   `HA_E2E_CARD_DIR`. Die Ausgabe läuft durch den Maskierer.
4. Playwright führt die Projekte in dieser Reihenfolge aus: `harness` → `ha-setup` (Preflight,
   Entitätsprüfung, `deploy:dev`, Rohtext-Vergleich, Ressource, Dashboard, Testentität) → `ha`
   (Specs der Karte) → `ha-teardown`.
5. Danach folgt die Nachkontrolle des Runners.

Die Seiten im Browser:

- Das HA-Frontend erhält Zustände über die eigene `subscribe_entities`-Verbindung und setzt ein
  neues `hass` auf die Karten.
- Die Tests lesen nur öffentliche Werte: Text, Rollen, Styles, `hass` und `updateComplete`.

Zustand entsteht nur in HA. Fixtures und Teardown setzen ihn zurück.

### Grenztest im Einzelnen

- **HA-Bereich:** alle Pfade mit Art „Bereich“ aus `docs/ha-bestandsliste.md`.
- **Webapp-Bereich:** `apps/` und `templates/web-app/`.
- **Gemeinsame Wurzel:** alles andere, darunter `docs/`, `.claude/`, `CLAUDE.md`, `scripts/new.mjs`
  und die Root-Konfigurationen. Sie darf auf beide Bereiche zeigen.
- **Verstoß:** Eine Datei in Bereich X enthält einen Verweis, der in Bereich Y auflöst. Die Meldung
  nennt Datei, Zeile und Ziel.
- **Markdown zählt mit (Entscheidung des Menschen).** Doku im HA-Bereich erwähnt `apps/` deshalb
  nicht, sondern spricht allgemein von „Webapps“.
- **Pfade mit `./` (Nachtrag Inkrement 4):** In `.yml`, `.yaml` und `.md` gilt ein Pfad mit `./`
  zusätzlich als repo-relativ (nicht nur relativ zur Datei), weil Befehle und Konfigurationen dort
  vom Repo-Wurzelverzeichnis aus formuliert sind (z. B. `working-directory: ./apps/x`,
  Compose-Volumes). In Code-Dateien gilt `./x` nur relativ zur Datei.

### `.claude/`

Bestand, kein Umbau. Die HA-spezifischen Stellen kommen als Wurzeleinträge in die Bestandsliste:

- `architect.md`, Z. 21
- `test-engineer.md`, Z. 31
- `ui-designer.md`, Beschreibung und Abschnitte zu HA-Theme-Variablen und Dark Mode
- `commands/new-card.md`, ganz

## Konsequenzen

**Einfacher:**

- Jede neue Karte hat sofort einen HA-Lauf.
- Fehler im Token-Schutz werden an einer Stelle behoben.
- Der Split besteht im Wesentlichen aus dem Kopieren der gelisteten Pfade.

**Schwerer:**

- `packages/` ist gemischt. Für jedes neue Paket ist zu entscheiden, ob es in die Bestandsliste
  gehört. Das prüft der Review, nicht der Grenztest.
- Zwei Test-Runner (Vitest und Playwright-Harness).
- Die Harness-Tests laufen in CI doppelt, in `ci.yml` über `pnpm test` und in `ha-e2e.yml`. Das sind
  unter einer Minute.
- Der Grenztest ist streng, auch für Markdown.

**Später teuer:**

- **Neue HA-Version:** Nur `src/ha-internals/`, `EXPECTED_HA_VERSION` und das Image-Tag ändern sich.
- **Eigene Demo-Entitäten je Karte:** Dafür müsste `configuration.yaml` aufgeteilt werden.
- **HA-Läufe in CI:** Dafür wären Instanz, Onboarding und Token in CI nötig.

**Erweiterungspunkte:**

- weitere Felder der Konfiguration
- weitere Layer-Hilfen, die Karten-Specs über die Standardprüfungen hinaus aufrufen

### Risiken

1. **Transpilierung über pnpm-Symlinks.** Die Specs der Karte liegen außerhalb des Ordners der
   Playwright-Konfiguration. Sie importieren TS-Quellen von `@factory/ha-e2e`, die über
   `cards/<x>/node_modules/@factory/ha-e2e` (Symlink) erreicht werden. Playwright transpiliert TS
   nur außerhalb von `node_modules` und entscheidet nach Pfad. Ob es den aufgelösten Realpfad
   `packages/ha-e2e/src` verwendet, ist nicht belegt.
   - Weitere Gefahr: zwei Modulinstanzen von `@playwright/test` mit der Meldung „Requiring
     @playwright/test second time“. Ursache wäre, dass Karte und Layer das Paket über verschiedene
     Pfade auflösen.
   - **Gegenmittel:**
     - Inkrement 1 enthält einen Harness-Test als Spike: eine Fixture-Karte im temporären Ordner,
       die über einen Symlink `test` aus dem Layer importiert, läuft mit `--list` durch.
     - Karten haben keine eigene Abhängigkeit auf `@playwright/test`.
   - **Rückfall, falls der Spike scheitert:** den Layer als vorgebautes JS ausliefern (`tsc` →
     `dist/`, `exports` darauf) oder die Specs über den Realpfad einbinden. Beides wäre ein Nachtrag
     zu diesem ADR.
2. **Fehlalarme im Grenztest** (Textscan). Gegenmittel: Tests mit Positiv- und Negativfällen und
   die Ausnahme für URLs. Eine Allowlist gibt es nur mit Begründung im Skript und Review.
3. **HA-Interna** (`hassTokens`, Dialoge, deutsche Labels) brechen bei Updates. Gegenmittel: feste
   Version 2026.12.2, Kapselung und eine Warnung bei abweichender Version (AC-12).
4. **Restrisiko der Quelle (Nachtrag 12):** Selbst gesetzte Playwright-Variablen mit freiem
   Ausgabepfad sieht der Dateiscan nicht. Das wird in der README dokumentiert.
5. **Kontrast der Template-Karte in echter HA** (Annahme der Spec). Schlägt AC-31 oder AC-32 fehl,
   wird die Template-Karte angepasst, nicht das Kriterium.
6. **Doppelte Ressourcen- oder Dashboardnamen** bei Karten mit ähnlichem Namen. Ausgeschlossen, weil
   alles aus dem eindeutigen Kartenordnernamen abgeleitet wird.
7. **H12 (akzeptiert):** Eine WebSocket-Verbindung je Aufruf ist bei etwa zehn Aufrufen je Lauf
   unkritisch. Steigt die Zahl deutlich, ist das ein neuer ADR-Nachtrag.

## Teststrategie

- **Unit und Harness (Playwright-Projekt `harness`, ohne HA, ohne Browser):**
  - Maskierung, auch über Chunk-Grenzen
  - Guard (Artefakte, Token in Dateien, `git status`)
  - Runner: Argumente, Signale, Umgebung, `DEBUG_FILE`, Teardown nach Abbruch
  - Konfigurationsprüfung (AC-6)
  - Preflight-Meldungen (AC-9 bis AC-12)
  - Provision und Restore gegen Fakes (AC-13 bis AC-19)
  - Entitätsprüfung (AC-7)
  - Ableitungen aus der Konfiguration (AC-5)
  - Spike zur Auflösung über Symlinks
- **Grenztest (`node --test`):** temporäre Fixture-Repos für HA→Web, Web→HA, Markdown und URL sowie
  ein Lauf gegen das echte Repo (AC-45 bis AC-47).
- **Komponente (Vitest, Template-Karte):** Render-Verhalten von `shouldUpdate` bei fremder Entität,
  eigener Entität und Konfiguration (AC-42).
- **Template-Erzeugung:** Ein Test erzeugt eine Karte in ein temporäres Repo und prüft Dateien,
  fehlende Platzhalter und die Konfiguration (AC-1, AC-4). Das gilt auch für `wetter-card`.
- **HA-E2E (manuell, `pnpm --filter ./cards/demo test:ha`):** AC-25 bis AC-35, Abnahme AC-38 mit
  zwei Läufen.
- **Bewusst nicht getestet:**
  - Pixelvergleich der Screenshots
  - visueller Editor, VoiceOver, Wirkung von Tap-Aktionen
  - Vollständigkeit der Bestandsliste (Review)
  - echter Lauf mit ungültigem Token (nur Preflight-Tests, übernommen)
  - Inhalt von Workflow-Dateien über Strukturprüfungen hinaus

## Umsetzungsreihenfolge

Jedes Inkrement läuft durch `/tdd` und anschließend durch das Review. Portierter Code der Quelle
macht einzelne Diffs größer als 300 Zeilen. Der Review konzentriert sich dort auf die Änderungen
gegenüber der Quelle.

1. **Paketgerüst, Runner, Maskierung, Guard, Harness-Grundlage, CI.**
   - Umfang: `packages/ha-e2e`, `ha-e2e.yml`, `cards/.gitignore`, Spike zur Auflösung über Symlinks
     (Risiko 1).
   - ACs: AC-8, AC-9, AC-22, AC-23, AC-24, AC-36 (Teil), AC-48, AC-49.
2. **Konfiguration, Env, Preflight.** `config.mjs`, Ableitungen, Meldungen. ACs: AC-5, AC-6,
   AC-10, AC-11, AC-12.
3. **HA-Client, Sollzustand aus der Konfiguration, Provision, Restore, Setup- und
   Teardown-Projekte.** ACs: AC-7, AC-13 bis AC-21.
   - *Nachtrag (Inkrement 3):* `checkEntities` prüft auch die Entitäts-IDs aus `dashboard.cards`
     mit (Entscheidung des Menschen zu AC-7). `restoreState` und `cleanupTestState` führen bei
     Teilfehlern alle Schritte aus und werfen am Ende einen `AggregateError`.
4. **Grenztest und Bestandsliste.** `scripts/check-boundaries.mjs`, Root-Skript `test`,
   `docs/ha-bestandsliste.md`. ACs: AC-44 bis AC-47, AC-50.
   - *Hinweis:* Backslash-Pfade werden zu `/` normalisiert. Groß-/Kleinschreibung bleibt bewusst
     case-sensitiv (POSIX). Unlesbare getrackte Dateien werden übersprungen.
5. **Template-Karte `shouldUpdate`.** ACs: AC-42 (Komponententeil).
   - *Nachtrag (Inkrement 4):* Kleiner Folgeschritt zu Inkrement 4 (AC-44, AC-50): Der
     Vollständigkeitsscan in `scripts/check-boundaries.mjs` sucht zusätzlich nach
     `ha-e2e|deploy-card|\bhass\b|HA-Theme`. Erst `test-engineer` (rot), dann `implementer`;
     neue Treffer werden bei Bedarf in `docs/ha-bestandsliste.md` ergänzt.
6. **Template-Einbindung, Smoke, Live-Update.**
   - Umfang: `test:ha`, Konfiguration, Skelett mit Fixtures `haPage` und `openView`, Test der
     Erzeugung.
   - ACs: AC-1, AC-2, AC-4, AC-25, AC-26.
   - *Nachtrag (Inkrement 3):* Hier entsteht auch die Fixture `restore` (`fixtures.ts`, nutzt
     `withRestore` aus `src/restore.ts`). AC-18 ist bis dahin nur auf Bibliotheksebene belegt und
     wird in diesem Inkrement erneut abgenommen.
   - *Nachtrag (Inkrement 4):* `withRestore` hängt den `AggregateError` bisher unmaskiert als
     `cause` an. Er wird über `mask.ts` maskiert, damit kein Token durchsickert (per Test belegen).
     Außerdem erkennt `entity-check.ts` Entitäts-IDs nur in Kleinbuchstaben. Das gewünschte
     Verhalten bei Großbuchstaben wird geklärt und per Test festgehalten.
7. **Kartenauswahl und Render-Zählung.** ACs: AC-27 bis AC-30, AC-42 (in echter HA).
8. **Darstellung.** Kontrast hell und dunkel, Fokus übersprungen bzw. aktiv, Breiten, Screenshots.
   ACs: AC-31 bis AC-35, AC-43.
   - *Nachtrag (Inkrement 8):* Neue Vorgabe: Der Layer setzt `"type": "module"` in der
     `package.json` der Karte voraus, weil `appearance.ts` und `index.ts` gemeinsam geladen
     werden und CommonJS-Karten daran scheitern. `bin/run.mjs` prüft das nach der
     Konfigurationsprüfung und vor den Variablen (`modulePackageProblem`) und bricht mit deutscher
     Meldung ohne Token ab, Playwright startet nicht. Fehlende oder kaputte `package.json` erhält
     eine eigene Meldung. Die Spec bleibt unverletzt: AC-2/AC-3 betreffen nur Karten aus dem
     Template, und das hat `"type": "module"`. Randfall-Ergänzung ohne neues AC.
9. **Image, `.env.example`, Doku, Abnahme.** Image-Tag, README des Layers, Abnahme mit `cards/demo`
   (Review mit `opus`). ACs: AC-3, AC-37 bis AC-41.
   - *Nachtrag (Inkrement 4):* AC-47 wird gezielt für eine über `new:card` frisch erzeugte Karte
     geprüft (Test über `scripts/new.mjs`). Die `./`-Zusatzregel des Grenztests wird auf
     Fehlalarme geprüft (je ein Test für Treffer und Nicht-Treffer). Der Test der Zeilennummern
     wird gegen Portangaben wie `localhost:8123` abgesichert. `.env.example` entsteht hier.
   - *Nachtrag (Inkrement 9):* Die zentrale `configuration.yaml` liegt in `dev/homeassistant/config`
     (laut Spec Z. 67/121 einzige Quelle der Demo-Entitäten) und ist vorhanden. Kein Handlungsbedarf.
   - *Nachtrag (Abnahme gegen echte HA, Inkrement 9):* (1) AC-27 angepasst (Entscheidung des Menschen):
     HA 2026.12.2 zeigt die customCards-Beschreibung im Picker nur für Einträge ohne Live-Vorschau,
     Karten mit `getStubConfig` bekommen eine Vorschau. Geprüft werden: Name sichtbar bzw. Kachel über
     den zugänglichen Namen (`getByRole("button", { name })`) sowie Name und nicht leere Beschreibung
     im customCards-Eintrag. Der Picker öffnet auf dem Tab „By entity“, `openCardPicker` wählt den
     zweiten Tab per Position (sprachunabhängig). (2) Render-Zähler: HA 2026.12 lädt ein Polyfill für
     Scoped Custom Element Registries. `customElements.whenDefined` liefert einen Wrapper-Konstruktor,
     `customElements.get` die echte Klasse, daher wickelt `installRenderCounter` den Prototyp von
     `customElements.get(element)` ein. Risiko: Künftige HA-Versionen können das ändern, der Pin auf
     2026.12.2 fängt das ab.

## Beantwortete Fragen (Entscheidungen des Menschen, 2026-12-14)

1. **Ort des Layers:** `packages/ha-e2e` (1A), nicht `ha/e2e` mit Workspace-Eintrag.
2. **Spec-Skelett:** ein ausformulierter `test()` je AC mit Layer-Hilfen, kein generierendes
   `defineStandardChecks()`.
3. **`.claude/`:** HA-Stellen nur in die Bestandsliste, keine Änderung an den Agenten.
4. **Grenztest:** streng, auch Markdown im HA- bzw. Webapp-Bereich zählt.
5. Die übrigen Empfehlungen gelten ohne Einwand: JSON-Konfiguration, Harness im Paket, kein Browser
   in CI, `ha-e2e.yml`, Grenztest in `scripts/`, Bestandsliste in `docs/`, H12 akzeptiert,
   Inkrementplan.
