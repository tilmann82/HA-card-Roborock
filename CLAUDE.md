# Software Factory – Arbeitsanweisungen für Claude Code

pnpm-Workspace zur Entwicklung einer **Home-Assistant-Karte** (`cards/`) und
**geteilter Pakete** (`packages/`). Pro Repo gibt es genau eine Karte, damit das Repo HACS-fähig bleibt
(Dashboard-Plugin: `hacs.json`, ein Release-Asset `.js`). Der Mensch gibt Ziele vor, du steuerst den Weg
dorthin über die Agenten in `.claude/agents/`.

## HACS-Pflichten

- **Genau eine Karte** unter `cards/`; weitere Karten gehören in ein eigenes Repo.
- **`hacs.json` und `LICENSE`** liegen im Wurzelverzeichnis. `pnpm new:card` ersetzt die Platzhalter in
  `hacs.json`; den Rechteinhaber in `LICENSE` trägt der Mensch ein.
- **Strukturprüfung:** `pnpm check:hacs` (letzter Schritt von `pnpm check`, nach dem Build).
- **Release:** Tag `vX.Y.Z` (zur `version` der Karte passend) pushen. `release.yml` prüft Tag, Version,
  Karte und Platzhalter, baut die Karte und hängt genau ein `.js`-Asset an das Release.
- **Validierung:** `hacs.yml` prüft mit `hacs/action`; sie wird übersprungen, solange das Repo privat ist,
  keine Karte oder kein Release existiert.

## Sprache

Kommunikation, Specs, ADRs und Commit-Texte auf **Deutsch**. Code, Bezeichner und
Test-Beschreibungen auf Englisch.

## Der Ablauf (immer in dieser Reihenfolge)

1. **Discover** (`/discover`) – Agent `requirements-interviewer`. Bevor irgendetwas gebaut wird,
   werden Anforderungen hinterfragt: Problem, Nutzer, Erfolgskriterien, Randfälle, Nicht-Ziele.
   Ergebnis: `docs/specs/<slug>.md` mit prüfbaren Akzeptanzkriterien (Given/When/Then).
2. **Architect** (`/architect`) – Agent `architect`. Mindestens zwei Optionen mit Trade-offs,
   Empfehlung, Risiken. Ergebnis: `docs/adr/NNNN-<titel>.md`.
3. **Test first** (`/tdd`) – Agent `test-engineer` schreibt fehlschlagende Tests aus den
   Akzeptanzkriterien (**rot**). Danach Agent `implementer` bis **grün**, dann Refactoring.
4. **UI** – Agent `ui-designer` bei jeder sichtbaren Oberfläche (Design-Tokens, Responsive,
   Dark Mode, Barrierefreiheit).
5. **Review** (`/spec-review`) – Agent `reviewer` prüft gegen Spec, ADR und Qualitätsregeln.

**Das Hauptgespräch koordiniert nur:** Es ruft die Agenten auf, stellt Rückfragen und berichtet, schreibt aber
selbst keinen Produktiv- oder Testcode. Befunde aus dem Review gehen an den zuständigen Agenten zurück.

Überspringe keinen Schritt, auch nicht bei „kleinen" Dingen. Ist die Anforderung unklar,
frage nach, statt zu raten. Stelle Fragen gebündelt (max. 5 pro Runde), nach Wichtigkeit sortiert.

## Plugin `agent-skills` (addyosmani/agent-skills)
Ergänzende Skills, Personas und Commands, vorkonfiguriert in `.claude/settings.json`
(Claude Code fragt beim ersten Öffnen des Ordners nach der Installation; sonst manuell:
`/plugin marketplace add addyosmani/agent-skills`, dann `/plugin install agent-skills@addy-agent-skills`).
Rangfolge: **Unsere Kette und Regeln (diese Datei, Specs, ADRs, Designleitfaden) gelten zuerst**, die Skills
liefern Methodik innerhalb der jeweiligen Stufe.

| Unsere Stufe | Ergänzende Plugin-Skills | Zusätzliche Plugin-Commands |
|---|---|---|
| `/discover` | interview-me, idea-refine, spec-driven-development | `/agent-skills:spec` |
| `/architect` | planning-and-task-breakdown, documentation-and-adrs, api-and-interface-design | `/agent-skills:plan` |
| `/tdd` | test-driven-development, incremental-implementation, debugging-and-error-recovery | `/agent-skills:build`, `/agent-skills:test` |
| UI | frontend-ui-engineering, accessibility-engineering | `/agent-skills:a11y` |
| `/spec-review` | code-review-and-quality, security-and-hardening | `/agent-skills:review`, `/agent-skills:code-simplify` |
| Abschluss | ci-cd-and-automation, git-workflow-and-versioning | `/agent-skills:ship`, `/agent-skills:webperf` |

Unser Review heißt bewusst `/spec-review`, weil `/review` in Claude Code bereits ein eingebauter Alias ist.
Plugin-Commands ruft man mit Präfix `/agent-skills:…` auf.

## Modelle und Eskalation
Standardmodelle (Frontmatter `model:` in `.claude/agents/`):

| Agent | Standard | Begründung |
|---|---|---|
| `requirements-interviewer`, `architect` | `opus` | selten, bestimmen die Qualität aller Folgeschritte |
| `test-engineer`, `implementer`, `ui-designer`, `reviewer` | `sonnet` | klar umrissene, häufige Arbeit |

**Eskalation:** Ruft das Hauptgespräch einen Agenten wegen eines der folgenden Signale erneut auf, übergibt
es beim Agent-Aufruf den Parameter `model` **eine Stufe höher** (`haiku` → `sonnet` → `opus`) und nennt im
Auftrag kurz, was beim vorigen Versuch schiefging. Signale:

- Der Agent meldet `Status: unsicher` oder `Status: festgefahren`.
- `implementer`: Tests sind nach zwei Versuchen weiterhin rot, oder er ändert wiederholt dieselbe Stelle.
- `test-engineer`: Der Reviewer meldet zum zweiten Mal Befunde zu denselben Tests.
- `reviewer`: mehr als 250 geänderte Zeilen **Produktivcode** – ohne Tests, Lockfile und Doku:
  `git diff --shortstat HEAD -- . ':(exclude)pnpm-lock.yaml' ':(exclude)**/*.test.*' ':(exclude)**/*.spec.*' ':(exclude)**/e2e/**' ':(exclude)docs/**'`
  plus die Zeilen neuer Produktivdateien aus `git status --short`. Außerdem bei Änderungen an
  Authentifizierung, Secrets, CI-Workflows oder **Laufzeit**-Abhängigkeiten
  (`dependencies`; reine `devDependencies` für Tests zählen nicht), oder nach Runde 2 sind noch Blocker offen.
  Die Abnahme eines vollständigen Features (letztes Inkrement einer Spec) läuft immer mit `opus`.
- Der Nutzer verlangt es ausdrücklich (z. B. „mit Opus").

Eskaliert wird höchstens bis `opus`. Erwähne jede Eskalation mit Grund im Abschlussbericht.

## Designsprache

Oberflächen orientieren sich an Apples Human Interface Guidelines (Klarheit, Zurückhaltung, Tiefe).
Verbindlich: `docs/design/apple-design-principles.md` und ADR 0002. Kurzfassung: Systemschrift,
semantische Tokens statt Hex-Werten, gruppierte Listen, Touch-Ziele ≥ 44 px, Materialien sparsam,
kurze federnde Animationen, Hell/Dunkel gleichwertig. Keine Apple-Assets oder -Marken verwenden.
HA-Karten bleiben theme-konform (HA-Variablen), übernehmen nur die Prinzipien.

## Befehle

```bash
pnpm install            # Abhängigkeiten
pnpm new:card <name>    # neue HA-Karte aus templates/ha-card
pnpm install            # danach erneut: die neue Karte braucht ihre Abhängigkeiten und Typen, dann pnpm check
pnpm dev                # Dev-Server aller Projekte
pnpm test               # Unit-/Komponententests (Vitest)
pnpm --filter ./cards/<name> test:ha   # HA-E2E-Layer je Karte
pnpm lint / lint:fix    # Biome
pnpm check              # lint + typecheck + test + build + check:hacs (vor jedem Commit)
pnpm check:hacs         # HACS-Strukturprüfung (nach dem Build)
pnpm ha:up              # lokale Home-Assistant-Testinstanz (Docker)
```

## Stack

- **Sprache:** TypeScript (strict), Node 22, pnpm-Workspace
- **HA-Karten:** Lit + TypeScript, Build als einzelne ES-Moduldatei mit Vite, Tests mit Vitest
- **Qualität:** Biome (Lint + Format), CodeQL, Dependabot
- Neue Abhängigkeiten nur mit Begründung (bei größeren per ADR).

## Sparsam arbeiten
- **Kurze Berichte:** Agenten berichten in höchstens 15 Zeilen (Ergebnis, Befunde, Status). Ausführliches
  gehört in Dateien (Spec, ADR, Tests) oder wird nur auf Nachfrage geliefert. Kein Wiederholen von Code
  oder Testausgaben im Bericht.
- **Gezielt testen:** Während der Arbeit nur die betroffene Testdatei ausführen, z. B.
  `pnpm --filter ./cards/<name> exec vitest run src/<datei>.test.ts`. `pnpm check` läuft einmal am Ende
  des Schritts. Testausgaben nicht vollständig zitieren, nur Fehlschläge.
- **Gezielt lesen:** Nur Dateien öffnen, die für den Auftrag nötig sind; Spec und ADR gezielt nach der
  betroffenen AC durchsuchen statt komplett zu lesen, wenn sie lang sind.

## Qualitätsregeln

- Kein Produktivcode ohne vorher fehlschlagenden Test.
- Tests prüfen Verhalten, nicht Implementierungsdetails. Keine Snapshot-Tests als Ersatz für Assertions.
- Kein `any`, keine auskommentierten Codeblöcke, keine TODOs ohne Issue.
- Barrierefreiheit ist Pflicht: Kontrast, Tastaturbedienung, Labels, `prefers-reduced-motion`.
- UI: Design-Tokens statt Hartkodiertes, mobil zuerst, Light/Dark, klare Leerzustände,
  Ladezustände und Fehlerzustände; Review-Checkliste im Design-Leitfaden.
- HA-Karten: nutzen `--primary-color`, `--card-background-color` & Co. (Theme-fähig), liefern
  `getConfigElement`/`getStubConfig`, registrieren sich in `window.customCards`, validieren die Config
  mit verständlichen Fehlermeldungen.

## Was du nicht tust
- Keine Dateien über die Shell anlegen oder ändern (`cat >`, `echo >`, `sed -i` …). Immer die Werkzeuge
  Write/Edit verwenden, damit Formatierung, Änderungsverlauf und Review greifen.

- Keine Secrets committen, keine echten HA-Tokens in Tests.
- Keine Architekturentscheidung ohne ADR.
- Keine Features außerhalb der Spec. Neue Ideen → Spec ergänzen oder Issue anlegen.
