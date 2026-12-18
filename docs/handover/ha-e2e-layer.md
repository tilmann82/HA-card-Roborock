# Übergabe: HA-E2E-Testlayer in ein Template-Repo übernehmen

> Hinweis: Dieses Dokument stammt aus dem Template vor der Aufteilung in zwei Templates und bleibt
> inhaltlich unverändert.

Quelle (lokal, Stand Commit 842ca10): `/Users/tilmannzierz/Documents/GitHub/SW-Factory-test`
Alle Pfade unten sind relativ zu diesem Repo. Der Layer liegt in `cards/room-temperature/`.
Hintergrund: `docs/specs/room-temperature-card-ha-e2e.md` (AC-1 bis AC-34), `docs/adr/0004-ha-e2e-tests-raumtemperatur-karte.md` (inkl. Nachträge, Begründungen und Risiken), README-Abschnitt "E2E-Tests gegen echtes Home Assistant" in `cards/room-temperature/README.md`.

Ziel im Zielrepo: ein wiederverwendbarer Layer für beliebige HA-Karten (Lit + Vite), den eine Karte über eine kleine Konfiguration nutzt. Vorgehen des Zielrepos: erst Spec/ADR zur Aufteilung, dann testgetrieben umsetzen. Nicht nur kopieren: die Harness-Tests sind das Sicherheitsnetz, sie müssen nach der Übernahme grün sein.

## A. Unverändert übernehmen (generisch, kein Kartenbezug)

| Datei | Zweck |
|---|---|
| `e2e-ha/run.mjs` | Runner (`pnpm test:ha`): Preflight, Kindprozess, Maskierung, Signale, Guard, Teardown. Entfernt `DEBUG_FILE` aus der Kindumgebung. |
| `e2e-ha/redact.mjs` | Maskiert das Token in stdout/stderr (auch über Chunk-Grenzen). |
| `e2e-ha/guard.mjs` | Nachlauf-Prüfung: verbotene Artefakte (trace.zip u. ä.), Token in Dateien, `git status`-Vergleich. |
| `e2e-ha/support/env.ts` | Liest `HA_E2E_URL`, `HA_E2E_TOKEN` aus der Umgebung/`.env.local`. |
| `e2e-ha/support/preflight.ts`, `setup-preflight.ts` | Erreichbarkeit, Token (401/403), HA-Version, klare Meldungen. |
| `e2e-ha/support/ha-client.ts` | REST- und WebSocket-Client (`callWs` öffnet pro Aufruf eine Verbindung, Punkt H12 offen). |
| `e2e-ha/support/restore.ts` | `withRestore` (AggregateError bei Nicht-Error-Wurf) und Fixture-Grundlage. |
| `e2e-ha/support/cleanup.ts`, `teardown.ts`, `setup.ts` | Aufräumen und Setup-/Teardown-Ablauf. |
| `e2e-ha/support/fixtures.ts`, `ha-browser.ts` | Fixtures `haPage`, `openView`, `restore`; Anmeldung im Browser über `hassTokens`. |
| `e2e-ha/support/render-count.ts` | Rendering-Zählung von außen (WeakMap, Prototyp-Wrap). |
| `e2e-ha/support/appearance.ts` | axe-Kontrast (Hell/Dunkel), Fokusprüfung, Breitenkalibrierung, Overlay-Wartehelfer, Screenshots. Karten-Namen herauslösen. |
| `test-support/color.ts` | `parseRgb`, `parseAlpha`, `luminance`, `contrastRatio`. |
| `e2e-ha/harness/**` (alle) | Harness-Tests ohne HA (Fakes in `ha-fakes.ts`, `provision-fakes.ts`, `fixtures.ts`, `paths.ts`). Prüfen Schutz des Tokens, Aufräumen, Runner. |
| `e2e-ha/setup/ha.setup.ts`, `ha.teardown.ts` | Setup-/Teardown-Projekte. |
| `playwright.ha.config.ts` | Projekte `harness`, `ha-setup`, `ha`, `ha-teardown`; `workers: 1`, kein Trace/Video, Locale `de-DE`. |

## B. Parametrisieren (Mechanismus generisch, Inhalt kartenspezifisch)

Hartkodiert sind heute: Elementname `room-temperature-card`, `custom:room-temperature-card`, Ressource `/local/cards/room-temperature-card.js`, Build-Datei `dist/room-temperature-card.js`, Titel/Entitäten (`sensor.demo_raumtemperatur`, `input_number.demo_temperature`, `input_boolean.demo_light`), Ansichten (`karten`, `breite`), Kartenauswahl-Suchtext.
Betroffen: `support/deploy.ts`, `support/provision.ts`, `support/desired-state.ts`, `support/card-picker.ts`, `support/ha-browser.ts` (Selektor `room-temperature-card:visible, hui-error-card:visible` und Fehlermeldung), `support/appearance.ts`, `support/render-count.ts`.
Vorschlag: eine Konfigurationsdatei je Karte (z. B. `ha-e2e.config.ts`) mit Kartenname/Elementname, Build-Befehl und Build-Datei, Ressourcen-URL, Testentitäten, Ansichten/Kartenliste des Test-Dashboards, Suchtext und erwarteter Name in der Kartenauswahl. Die Support-Module lesen daraus statt Konstanten.

## C. Kartenspezifisch (bleibt in der jeweiligen Karte, im Template nur als Beispiel/Skelett)

`e2e-ha/live-update.spec.ts`, `states.spec.ts`, `render-count.spec.ts`, `card-picker.spec.ts`, `appearance.spec.ts`, `preflight.spec.ts`, `provision.spec.ts`, `restore.spec.ts` (Specs mit AC-Bezug auf die Raumtemperatur-Karte; `preflight`/`provision`/`restore` sind eher Layer-Tests und gehören zu A). Im Template: eine Smoke-Spec (Karte erscheint, Wert wird gerendert) als Ausgangspunkt für neue Karten.

## D. Umgebung und Repo-Wurzel (nicht im Kartenordner)

- `scripts/deploy-card.mjs`: kopiert `dist/*.js` nach `dev/homeassistant/config/www/cards`. Karten-Skript `deploy:dev` = `vite build && node ../../scripts/deploy-card.mjs`.
- `dev/homeassistant/docker-compose.yml` und `config/configuration.yaml` (Demo-Entitäten `input_boolean.demo_light`, `input_number.demo_temperature` 21 °C, Template-Sensor `sensor.demo_raumtemperatur`). Root-Skripte `ha:up`, `ha:down`.
- `.gitignore`-Einträge: `cards/<karte>/ha-e2e-results/`, `.env`, `.env.*`, `!.env.example`, `dev/homeassistant/config/*` mit Ausnahmen `.gitkeep` und `configuration.yaml`. `.env.example` mit Platzhaltern für `HA_E2E_URL` und `HA_E2E_TOKEN`, ohne echte Werte.
- Karten-`package.json`: Skript `"test:ha": "node e2e-ha/run.mjs"`; devDependencies `@playwright/test` (^1.66), `@axe-core/playwright` (^4.14); TypeScript strict; `tsconfig.json` muss `test-support` einschließen.
- README-Abschnitt "E2E-Tests gegen echtes Home Assistant" (Einrichtung: Instanz starten, Onboarding, Nutzer `e2e`, langlebiges Token, `.env.local` im Repo-Root, Regeln beim Lauf).

## E. Zu beachten (Vorgaben und Risiken)

- Sicherheit: Token nie ausgeben, schreiben oder committen. Kein Trace, Video, HTML-Report. `DEBUG_FILE` wird entfernt; Restrisiko: andere selbst gesetzte Playwright-Variablen mit freiem Ausgabepfad sieht der Dateiscan nicht (ADR 0004, Nachtrag 12).
- Nur gegen eine reine Testinstanz laufen lassen, nie gegen produktive HA. Nicht Teil von CI.
- `workers: 1` ist Voraussetzung. Instanz während des Laufs nicht bedienen. Arbeitsbaum vor dem Lauf sauber halten (git-status-Vergleich).
- Abhängigkeit von HA-Interna (Version 2026.12.2 getestet): `.cm-content` im Karten-Editor, deutsche Labels im Kartenauswahldialog, `#ha-launch-screen`, `lovelace/config`. Diese Teile (`card-picker.ts`, Teile von `ha-browser.ts`/`appearance.ts`) getrennt halten, damit ein HA-Update nur dort bricht.
- Offene Punkte: H12 (`callWs` eine Verbindung pro Aufruf); kein echter Lauf mit ungültigem Token (nur durch Preflight-Tests belegt); Locale-Test prüft nur die Konfiguration; Pixelvergleich am Fokusring nur in zwei aufeinanderfolgenden Läufen belegt.
- Abnahmekriterium der Übernahme: im Zielrepo `pnpm check` grün, Harness-Tests (`--project=harness`) grün, danach zwei Läufe `pnpm test:ha` hintereinander mit identischem Ergebnis gegen eine eigene Testinstanz (Referenz hier: 579 Tests, beide Läufe grün).
- Projektregeln des Quellrepos, die mitgenommen werden sollten: kein `any`, keine auskommentierten Blöcke, Biome, Testbeschreibungen Englisch, Doku Deutsch, Änderungen an Dateien nur über Write/Edit, Architekturentscheidung (Aufteilung Paket vs. Template-Verzeichnis) per ADR.
