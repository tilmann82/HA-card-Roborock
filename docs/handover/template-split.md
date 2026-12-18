# Abschlussbericht: Aufteilung des Template-Repos

Stand: 17.12.2026. Dieser Bericht gehört zu `ha-card-factory-template`. Das Schwester-Template
`web-app-factory-template` hat eine eigene Fassung mit demselben Aufbau.

## Ergebnis

- Das ursprüngliche Template-Repo ist in zwei eigenständige, private Template-Repos auf GitHub aufgeteilt:
  `ha-card-factory-template` (dieses Repo) und `web-app-factory-template`.
- Beide sind als Template markiert, die CI auf `main` ist grün.
- Das Ursprungsrepo ist archiviert und dient nur noch als Nachschlagewerk: Spec `template-split`,
  ADR 0004 und der Abnahmetest.

## Vorgehen

- Zwölf Inkremente, getrieben von einer Spec mit 45 Akzeptanzkriterien und ADR 0004.
- Export per `git archive` von `main` in zwei frische Repos mit eigener Historie, danach Bereinigung.
- Auf dieser Seite gilt die Ein-Karten-Regel (genau eine Karte pro Repo) samt HACS-Pflichten. Sie stehen
  in `CLAUDE.md` und in `docs/setup-template-repo.md`.
- Geteilte Dateien bleiben byte-gleich. `pnpm compare:shared` prüft sie anhand von
  `scripts/shared-files.txt` gegen das Schwester-Template.
- Lokale Abnahme zuerst, GitHub-Anlage erst nach Einzelbestätigung je Repo.

## Was die Abnahme gefunden hat

- Die Zustandstests des Templates wurden in abgeleiteten Repos rot, sobald eine Karte angelegt war.
  Sie prüfen jetzt nur noch, was auch im abgeleiteten Repo gilt.
- Nach dem Generator fehlte ein zweites `pnpm install` in Spec und Doku. Das neue Workspace-Paket hat
  sonst keine Abhängigkeiten und Typen.
- `pnpm install` änderte das Lockfile, weil die lokale, git-ignorierte Beispielkarte `cards/demo` als
  Workspace-Paket mitgezählt wird. Die Spec nimmt das jetzt aus (AC-26).
- Das Review (nicht die Abnahme) fand, dass der Kartentyp-Platzhalter in der README nach dem
  Generatorlauf `custom:custom:<name>-card` ergeben hätte. Das ist behoben, und ein Test läuft jetzt den
  Generator gegen die echte README.

## Spec-Änderungen im Verlauf

- AC-3 und AC-7: Die Suche arbeitet mit ganzen Wörtern statt mit Teilstrings, wo Zufallstreffer drohten.
- AC-9, AC-24 und AC-25: Nach dem Generator steht ein erneutes `pnpm install` vor `pnpm check`.
- AC-26: Ausnahme für die Lockfile-Änderung durch die lokale Beispielkarte.

## Sicherheit

- CVE-2026-111497 (Brotli-Decoder in Node.js, Hinweis vom 21.10.2026): `engines.node` ist
  `^22.23.4 || ^24.22.1 || >=26.12.1`.
- Dependabot ignoriert Major-Updates von `@types/node`, damit die Typen zur Node-Linie passen.

## Eskalationen und Reviews

Nach `CLAUDE.md` lief der Reviewer bei Änderungen an CI und Release mit Opus. Die Unsicherheitsmeldungen
des Implementers lagen an defekten Tests und Lücken in der Spec, nicht an der Modellstärke.

## Lehren

- Bei viel Ausgabe `process.exitCode` setzen statt `process.exit` aufrufen, sonst gehen Daten verloren.
- Tests für den Template-Zustand müssen auch im abgeleiteten Repo grün sein.
- Keine zwei Läufe gleichzeitig im selben Repo.
- Die Suchen aus AC-3 und AC-7 treffen auch geteilte Testdateien. Begriffe in Tests daher erst zur
  Laufzeit zusammensetzen.
- Den Abnahmefall mit generierter Karte früh testen, nicht erst am Ende.

## Offen zu Händen des Maintainers

- GitHub-Einstellungen: Beschreibung, Topics, Rulesets, Secret Scanning und die Variable `ENABLE_CODEQL`.
  Die Schritte stehen in `docs/setup-template-repo.md`.
- Ein einzelner Dependabot-Dienstlauf auf `main` ist fehlgeschlagen. Die Ursache ist nicht aufgeklärt.
- `LICENSE` enthält noch einen Platzhalter für den Rechteinhaber. `pnpm check` meldet nur einen Hinweis.
  Er ist im ersten Kartenprojekt zu ersetzen.
- Nach einem Wechsel der Node-Linie `engines` prüfen und anpassen.
- Die echte HACS-Einbindung in Home Assistant belegt erst das erste Kartenprojekt. Das ist eine
  bestätigte Annahme, keine geprüfte Tatsache.
- `.env.local` mit den Zugangsdaten der Testinstanz existiert nur lokal und wird nie committet.
- Die HACS-Pflichten stehen in `CLAUDE.md` und in der Einrichtungsanleitung.
