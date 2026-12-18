# Bestandsliste der Home-Assistant-Bestandteile

Diese Liste ist die einzige Quelle für den HA-Bereich (ADR 0003, AC-44).

- **Bereich:** Pfad gehört vollständig zu HA. Er verweist nicht auf Bestandteile
  außerhalb von HA.
- **Wurzeleintrag:** gemeinsame Datei mit einzelnen HA-spezifischen Stellen. Sie zählt nicht zum
  HA-Bereich.

Pfade stehen in Backticks, Verzeichnisse enden auf `/`. Ein neues Paket unter `packages/` wird hier
aufgenommen, wenn es zu HA gehört (Prüfung im Review).

| Pfad | Art | Zweck |
| --- | --- | --- |
| `packages/ha-e2e/` | Bereich | E2E-Layer gegen eine echte HA-Testinstanz (Harness, Runner, Guard) |
| `cards/` | Bereich | Home-Assistant-Karten, je Karte ein Paket |
| `cards/.gitignore` | Bereich | Ignorierte Build- und Laufzeitdateien der Karten |
| `templates/ha-card/` | Bereich | Vorlage für neue Karten (`pnpm new:card`) |
| `dev/homeassistant/` | Bereich | Lokale HA-Testinstanz (Docker Compose und Konfiguration) |
| `scripts/deploy-card.mjs` | Bereich | Deployt eine gebaute Karte in die HA-Testinstanz |
| `.github/workflows/release.yml` | Bereich | Release-Workflow für die Karte (Vorprüfung, Build, Release mit einem Asset) |
| `scripts/release-preflight.mjs` | Bereich | Release-Vorprüfung: Tag-Muster, Version, genau eine Karte, keine Platzhalter |
| `.github/workflows/hacs.yml` | Bereich | HACS-Validierung mit `hacs/action`; wird übersprungen bei privatem Repo, ohne Karte oder ohne Release |
| `scripts/check-hacs.mjs` | Bereich | HACS-Strukturprüfung (`pnpm check:hacs`) |
| `scripts/hacs-rules.mjs` | Bereich | Gemeinsames Regelmodul für `check-hacs` und den Generator |
| `scripts/check-hacs.test.mjs` | Bereich | Tests der Strukturprüfung |
| `scripts/hacs-rules.test.mjs` | Bereich | Tests des Regelmoduls |
| `scripts/release-preflight.test.mjs` | Bereich | Tests der Release-Vorprüfung |
| `scripts/release-workflow.test.mjs` | Bereich | Strukturtests des Release-Workflows |
| `scripts/hacs-workflow.test.mjs` | Bereich | Strukturtests des Validierungs-Workflows |
| `scripts/hacs-docs.test.mjs` | Bereich | Prüft die HACS-Doku, die Bestandsliste und ADR 0004 |
| `hacs.json` | Bereich | HACS-Manifest (Name, Dateiname, Mindestversion von Home Assistant) |
| `LICENSE` | Bereich | Lizenz mit Platzhalter für den Rechteinhaber (Pflicht für HACS) |
| `.github/workflows/ha-e2e.yml` | Bereich | CI-Workflow des HA-E2E-Layers |
| `packages/ha-e2e/.gitignore` | Bereich | Ignorierte Laufzeitartefakte des Layers |
| `.env.example` | Wurzeleintrag | Vorlage für die HA-Zugangsdaten der E2E-Läufe (`HA_E2E_URL`, `HA_E2E_TOKEN`); wird nach `.env.local` im Repo-Root kopiert, das nicht eingecheckt wird |
| `package.json` | Wurzeleintrag | Skripte `ha:up` und `ha:down` für die lokale HA-Testinstanz, `new:card` zum Anlegen einer Karte |
| `.gitignore` | Wurzeleintrag | Einträge unter dem Kommentar zur HA-Testinstanz (`dev/homeassistant/config/`) sowie die Regeln `.env`, `.env.*` und `!.env.example`, die `.env.local` ignorieren und `.env.example` einchecken |
| `CLAUDE.md` | Wurzeleintrag | HA-Karten-Abschnitte: Stack, Qualitätsregeln, Befehle `new:card` und `ha:up` |
| `docs/design/apple-design-principles.md` | Wurzeleintrag | Abschnitt zu HA-Karten und Theme-Variablen |
| `.claude/agents/architect.md` | Wurzeleintrag | Hinweis zum Datenfluss bei HA-Karten (`hass`-Entitäten) |
| `.claude/agents/test-engineer.md` | Wurzeleintrag | Hinweis zum `hass`-Objekt als Test-Double |
| `.claude/agents/ui-designer.md` | Wurzeleintrag | Beschreibung sowie Hinweise zu HA-Theme-Variablen, Container-Queries und Dark Mode |
| `.claude/commands/new-card.md` | Wurzeleintrag | Ganzer Befehl zum Anlegen einer HA-Karte |
| `README.md` | Wurzeleintrag | Erwähnung von HA-Karten und `cards/` in Überblick und Befehlen |
| `scripts/compare-shared.mjs` | Wurzeleintrag | Manueller Vergleich der gemeinsamen Dateien mit dem Schwester-Repo (`compare:shared`) |
| `scripts/compare-shared.test.mjs` | Wurzeleintrag | Tests des Vergleichsskripts |
| `scripts/shared-files.txt` | Wurzeleintrag | Liste der in beiden Template-Repos identischen Dateien |
| `scripts/new.mjs` | Wurzeleintrag | Generator für neue Karten (`new:card`) |
| `scripts/new-card.test.mjs` | Wurzeleintrag | Tests des Generators für die Einbindung neuer Karten in den HA-E2E-Layer |
| `scripts/ha-setup-files.test.mjs` | Wurzeleintrag | Prüft die Dateien des HA-Setups (Image-Pin, `.env.example`, Ignore-Regeln, Bestandsliste) |
| `pnpm-workspace.yaml` | Wurzeleintrag | Workspace-Muster `cards/*` für die Karten |
| `.github/ISSUE_TEMPLATE/feature.yml` | Wurzeleintrag | Auswahloption „HA-Karte“ für Feature-Wünsche |
| `docs/specs/_template.md` | Wurzeleintrag | Spec-Vorlage mit der Art „HA-Karte“ |
| `docs/adr/0001-stack.md` | Wurzeleintrag | Stack-Entscheidung für HA-Karten (Lit) |
| `docs/adr/0002-design-sprache.md` | Wurzeleintrag | Designsprache für HA-Karten (Theme-Variablen) |
| `docs/handover/ha-e2e-layer.md` | Wurzeleintrag | Übergabe zum HA-E2E-Layer |
