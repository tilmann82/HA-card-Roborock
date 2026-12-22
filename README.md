# Software Factory

Template-Repository für **Home-Assistant-Karten**, entwickelt testgetrieben mit
Claude Code. Eine Agentenkette hinterfragt zuerst die Anforderungen, entwirft dann die Architektur
und setzt erst danach per TDD um.

## Schnellstart
Einrichtung des Template-Repos auf GitHub: siehe `docs/setup-template-repo.md`.


```bash
# 1. Auf GitHub: "Use this template" → neues Repo anlegen, klonen
corepack enable && pnpm install

# 2. Claude Code im Repo starten
claude

# 3. Idee hinterfragen lassen – nicht gleich bauen
/discover Eine Karte, die den Stromverbrauch meiner Räume zeigt
/architect docs/specs/stromverbrauch.md
/new-card stromverbrauch
/tdd docs/specs/stromverbrauch.md
/spec-review docs/specs/stromverbrauch.md
```

## Aufbau

| Pfad                 | Zweck                                                              |
| -------------------- | ------------------------------------------------------------------ |
| `cards/`             | Home-Assistant-Karten (Lit + TypeScript, Build als einzelne `.js`) |
| `packages/`          | Geteilter Code (erst anlegen, wenn er zweimal gebraucht wird)      |
| `templates/`         | Vorlagen für `pnpm new:card`                                       |
| `docs/specs/`        | Specs mit Akzeptanzkriterien (Ergebnis von `/discover`)            |
| `docs/adr/`          | Architekturentscheidungen (Ergebnis von `/architect`)              |
| `docs/design/`       | Designsprache (an Apples Human Interface Guidelines orientiert)    |
| `dev/homeassistant/` | Lokale HA-Testinstanz per Docker (`pnpm ha:up`)                    |
| `.claude/`           | Agenten, Slash-Commands, Berechtigungen und Hook                   |
| `CLAUDE.md`          | Verbindliche Arbeitsanweisungen für Claude Code                    |

## Die Agenten

| Agent                      | Aufgabe                                                           |
| -------------------------- | ----------------------------------------------------------------- |
| `requirements-interviewer` | Hinterfragt Problem, Nutzer, Umfang, Randfälle; schreibt die Spec |
| `architect`                | Wägt Optionen ab, schreibt den ADR, plant Inkremente              |
| `test-engineer`            | Schreibt fehlschlagende Tests aus den Akzeptanzkriterien (Rot)    |
| `implementer`              | Minimal bis Grün, dann Refactoring                                |
| `ui-designer`              | Moderne, barrierefreie UI, Design-Tokens, Dark Mode, Responsive   |
| `reviewer`                 | Unabhängiger Review gegen Spec und ADR, ändert keinen Code        |

Modelle: `opus` für Interviewer und Architekt, `sonnet` für Test-Engineer, Implementierer, UI-Designer und
Reviewer. Bei klaren Signalen (Agent meldet „unsicher"/„festgefahren", Tests bleiben rot, großer oder
sicherheitsrelevanter Diff) eskaliert das Hauptgespräch einen Agenten eine Stufe höher. Regeln: `CLAUDE.md`.

## Plugin `agent-skills`
Das Repo bindet [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (MIT) als Plugin ein
(`.claude/settings.json`). Es ergänzt unsere Agenten um Skills zu Spec, Planung, TDD, Review, Security,
Barrierefreiheit und Shipping. Zuordnung: siehe `CLAUDE.md`. Manuelle Installation:
`/plugin marketplace add addyosmani/agent-skills` und `/plugin install agent-skills@addy-agent-skills`.

## Sicherheitsprüfungen
- `pnpm audit` in der CI (und lokal per `pnpm audit`) prüft Abhängigkeiten auf bekannte Lücken.
- Dependabot hält Abhängigkeiten aktuell (npm-Updates und Action-Updates jeweils gruppiert).
- CodeQL ist vorbereitet, aber standardmäßig aus; einschalten mit der Actions-Variable `ENABLE_CODEQL = true`
  (kostenlos nur bei öffentlichen Repos).

## Sparsam arbeiten
- `.claude/settings.json` schaltet claude.ai-Connectors und die mitgelieferten Skills für dieses Projekt ab
  (`disableClaudeAiConnectors`, `disableBundledSkills`). Bei Bedarf dort wieder auf `false` setzen.
- Eigene MCP-Server und Plugins pro Projekt über `/mcp` und `/plugin` abschalten, persönliche Skills über `/skills`.
- Pro Inkrement eine neue Session starten. Weitere Regeln: Abschnitt „Sparsam arbeiten" in `CLAUDE.md`.

## Einmalig nach dem Anlegen des Repos

- Branch-Schutz bzw. Ruleset für `main`: CI (`check`) muss grün sein.
- Settings → Code security: Dependabot und Secret Scanning aktivieren.
- Vorlage anpassen: `CLAUDE.md`, ADR 0001 und `templates/` sind der Ort, um die Factory zu verändern.

## Hinweise

- Beim ersten `pnpm install` entsteht `pnpm-lock.yaml`. Bitte committen: CI installiert mit `--frozen-lockfile`
  und bricht ohne Lockfile ab.
- Pro Repo gehört genau eine Karte unter `cards/`; so lässt sich das Repo über HACS einbinden
  (Dashboard-Plugin). Prüfung der HACS-Struktur: `pnpm check:hacs`.

## Die Roborock-Karte

Die Karte zeigt Kartenbild, Status, Akku, Fortschritt, Kartenwahl und die Steuerung (Start, Pause,
Stop, Zum Dock).

![Roborock-Karte im hellen Design: Kartenbild mit Roboterposition, Status „Docked“, Akku 80 %, Fortschritt 40 %, Kartenauswahl und die Tasten Start, Pause, Stop und Zum Dock](docs/images/roborock-card-light.png)

![Roborock-Karte im dunklen Design in Handybreite mit denselben Elementen](docs/images/roborock-card-dark.png)

## Installation über HACS

Voraussetzung: Home Assistant ab Version 2026.12.0 und HACS.

1. In HACS oben rechts das Menü öffnen und *Benutzerdefinierte Repositories* wählen.
2. Die Adresse dieses Repos eintragen und als Kategorie **Dashboard** wählen.
3. Die Karte in HACS suchen und installieren (herunterladen).
4. Die Karte im Dashboard mit dem Typ `custom:roborock-card` einbinden.
