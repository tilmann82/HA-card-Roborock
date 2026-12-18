# Anleitung: Aus dem Zip ein Template-Repo auf GitHub machen

Voraussetzungen: Git, Node 22 und ein GitHub-Konto. Optional die GitHub-CLI (`gh`).
Mindestversionen wegen CVE-2026-111497 (Brotli-Decoder in Node.js, Node-Hinweis vom 21.10.2026): Node 22 ab 22.23.4, Node 24 ab 24.22.1, Node 26 ab 26.12.1; ältere Versionen nicht verwenden.

Hinweis: `pnpm check:hacs` und der Generator (`pnpm new:card`) brauchen ein Git-Repository. Ein ZIP-Export
ohne `.git` meldet „Kein Git-Repository gefunden“; nach dem Entpacken des ZIP einmal `git init` ausführen.

## 1. Zip entpacken
`ha-card-factory-template.zip` entpacken. Es entsteht der Ordner `ha-card-factory-template/`. Bei
Bedarf umbenennen und in VSCodium öffnen (`codium .`).

## 2. Abhängigkeiten installieren und prüfen
```bash
corepack enable        # aktiviert pnpm; ggf. mit Admin-Rechten (sudo) ausführen
pnpm install           # erzeugt pnpm-lock.yaml
pnpm check             # Lint, Typecheck, Tests, Build – muss fehlerfrei durchlaufen
```
Fehlt `corepack` (ab Node 25 nicht mehr mitgeliefert): `npm install -g corepack` oder `npm install -g pnpm`.

## 3. Git-Repository anlegen
```bash
git init -b main
git add .
git commit -m "chore: initial ha card factory template"
```
`pnpm-lock.yaml` muss mit im Commit sein: Die CI installiert mit `--frozen-lockfile` und bricht ohne ihn ab.

## 4. Repo auf GitHub anlegen und hochladen
**Per CLI (ein Schritt):**
```bash
gh repo create ha-card-factory-template --private --source=. --remote=origin --push
```

**Per Browser:** Auf github.com *New repository*, Name wählen, *Private* oder *Public*. **Keine** README,
`.gitignore` oder Lizenz hinzufügen lassen. Dann:
```bash
git remote add origin https://github.com/<dein-name>/ha-card-factory-template.git
git push -u origin main
```

## 4b. Optional: SHA-256 statt SHA-1
**SHA-256 (Public Preview seit 12/2026):** Optional, derzeit nicht empfohlen (VSCodium < 1.150). Lokal mit
`git init -b main --object-format=sha256` anlegen; der Hash-Algorithmus auf GitHub muss dazu passen und
ist nicht nachträglich änderbar. `gh repo create` kennt dafür noch keine Option, daher per API:
```bash
gh auth login
gh api user/repos -f name=ha-card-factory-template -F private=true -f hash_algorithm=sha256
git remote add origin https://github.com/<dein-name>/ha-card-factory-template.git
git push -u origin main
```
Voraussetzungen: Git ≥ 2.30, VSCodium ≥ 1.150, in Workflows `actions/checkout` ≥ 6.0.3.


## 5. Als Template markieren
*Settings → General* → **Template repository** anhaken, oder `gh repo edit --template`.
Danach zeigt die Repo-Seite den Button *Use this template*.

## 6. CI prüfen
Unter *Actions* muss **CI** (Job `check`) grün sein. Der Job `check` prüft zusätzlich mit `pnpm audit`
die Abhängigkeiten auf bekannte Sicherheitslücken (Stufe „high" und höher).

Weitere Workflows: **HA E2E Layer** (`ha-e2e.yml`) prüft das Paket `packages/ha-e2e` und läuft nur bei
Änderungen daran. **Release HA Card** (`release.yml`) prüft bei jedem gepushten Tag zuerst Tag, Version, Karte und
Platzhalter, baut dann die Karte und hängt genau die gebaute Datei an ein GitHub-Release.
**HACS Validation** (`hacs.yml`) prüft mit `hacs/action`, ob das Repo für HACS taugt. Sie wird
übersprungen (mit Hinweis), solange das Repo privat ist, keine Karte existiert oder noch kein Release
veröffentlicht wurde.

**CodeQL** ist standardmäßig ausgeschaltet und erscheint als übersprungen. Grund: Bei privaten Repos
braucht CodeQL das kostenpflichtige GitHub Code Security, ohne das jeder Lauf rot wird. Bei öffentlichen
Repos ist es kostenlos. Einschalten: *Settings → Secrets and variables → Actions → Variables →
New repository variable*, Name `ENABLE_CODEQL`, Wert `true`.

## 7. Schutz und Sicherheit (pro neuem Projekt-Repo)
Neue Repos aus dem Template übernehmen **keine** Einstellungen, nur Dateien. Daher in jedem Projekt-Repo:
1. *Settings → Rules → Rulesets → New branch ruleset*: Ziel `main`, *Require a pull request* und
   *Require status checks to pass* mit dem Check `check`. CodeQL nicht als Pflicht-Check eintragen,
   solange es ausgeschaltet ist.
   Hinweis: Bei **privaten** Repos setzt das einen kostenpflichtigen Plan (z. B. GitHub Pro) voraus;
   bei öffentlichen Repos ist es kostenlos.
2. *Settings → Code security*: Dependabot alerts und security updates aktivieren (kostenlos).
   Dependabot fasst Updates der GitHub Actions zu einem gemeinsamen PR zusammen.
   Secret Scanning ist für öffentliche Repos kostenlos, für private Repos kostenpflichtig.

## 8. Mit einem Testprojekt prüfen
1. *Use this template → Create a new repository*, z. B. `test-factory`, klonen, `pnpm install`.
2. `claude` starten. Beim ersten Öffnen dem Ordner vertrauen und die Installation des Plugins
   `agent-skills` bestätigen (sonst: `/plugin marketplace add addyosmani/agent-skills` und
   `/plugin install agent-skills@addy-agent-skills`).
3. Claude fragen: „Welche Subagents und Slash-Commands gibt es in diesem Projekt?" Es sollten die sechs
   Agenten aus `.claude/agents/` und die Commands aus `.claude/commands/` genannt werden.
   (Der frühere Befehl `/agents` existiert nicht mehr.)
4. `/discover Eine Karte, die die Temperatur eines Raums zeigt` ausprobieren. Claude sollte erst
   Rückfragen stellen und dann eine Spec unter `docs/specs/` anlegen.
5. Testrepo danach löschen.

## 9. Ablauf im Projekt
`/discover` → `/architect` → `/new-card` → `/tdd` → `/spec-review`
Nach dem Generator (`pnpm new:card <name>`) erneut `pnpm install` ausführen: Die neue Karte braucht ihre
Abhängigkeiten und Typen, sonst bricht der Typecheck. Erst danach `pnpm check`.
(Unser Review heißt `/spec-review`, weil `/review` in Claude Code bereits belegt ist.)

## 10. Projekt-Repo für HACS freigeben
Gilt für jedes Repo, das aus dem Template entstanden ist und genau eine Karte enthält:
1. Repo **öffentlich** stellen (*Settings → General → Danger Zone → Change visibility*).
2. Eine **Beschreibung** eintragen (Zahnrad neben *About*).
3. **Topics** setzen, zum Beispiel `home-assistant`, `hacs`, `lovelace`, `custom-card`.
4. **Issues** aktivieren (*Settings → General → Features*).
5. Die **Platzhalter** ersetzen: `pnpm new:card` setzt sie in `hacs.json` und im README (danach erneut `pnpm install`, die neue Karte braucht ihre Abhängigkeiten und Typen). In `LICENSE`
   den Rechteinhaber (Name und Jahr) eintragen. `pnpm check:hacs` meldet, was noch fehlt.
6. **Release:** `pnpm check` ausführen, dann den Tag setzen und pushen:
   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
   `X.Y.Z` entspricht der `version` in `cards/<name>/package.json`. `release.yml` erzeugt das Release.
7. Danach läuft die Validierung `hacs.yml` (bei Push, Pull Request, wöchentlich und manuell). Sie ist
   erst grün aussagekräftig, wenn Repo öffentlich, Karte und Release vorhanden sind.
   Der Vorjob gate wertet jeden Abfragefehlschlag der GitHub-API (404, 5xx, Ratenlimit) als „keine
   Karte“ bzw. „kein Release“ und überspringt die Validierung sichtbar, statt rot zu werden. Ein
   übersprungener Lauf heißt daher nicht automatisch, dass die HACS-Anforderungen erfüllt sind; dann den
   Lauf später erneut starten (Workflow `hacs.yml` per `workflow_dispatch`).

## 11. Template später ändern
Änderungen im Template-Repo committen. **Bestehende Projekte erhalten sie nicht automatisch**;
bei Bedarf von Hand übernehmen.

Dateien, die in beiden Template-Repos identisch sein sollen, stehen in `scripts/shared-files.txt`.
Prüfe sie von Hand, nach jeder Änderung an einer gelisteten Datei:
`pnpm compare:shared <Pfad-zum-Schwester-Repo>` bzw. `node scripts/compare-shared.mjs <Pfad-zum-Schwester-Repo>`.
Die Prüfung läuft weder in `pnpm check` noch in CI.
