# ADR 0004: Stack des HA-Karten-Templates inklusive HACS-Auslieferung

- **Status:** Akzeptiert
- **Datum:** 2026-12-15
- **Spec:** docs/specs/template-split.md (liegt im Archiv des ursprünglichen Monorepos)

## Kontext

Dieses Template erzeugt Repos mit genau einer Home-Assistant-Karte. Jedes abgeleitete Repo soll
HACS-fähig sein (Kategorie `plugin`). Es löst ADR 0001 ab, der den gemeinsamen Stack des früheren
Monorepos beschrieb.

## Entscheidung

- **pnpm-Workspace** mit `cards/*` und `packages/*`: ein Toolchain-Stand, geteilte Konfiguration.
- **TypeScript strict**, kein `any`.
- **Karten:** Lit. Das ist der Standard im HA-Frontend, kleine Bundles, Web Components laufen ohne
  zusätzliche Laufzeit im Dashboard. Build als einzelne ES-Moduldatei mit Vite.
- **Tests:** Vitest (Unit/Komponente), HA-E2E-Layer nach ADR 0003. Testen vor Implementierung ist Pflicht.
- **Lint/Format:** Biome.
- **Eine Karte pro Repo:** HACS erwartet ein Plugin pro Repository. Das Repo bleibt dadurch
  HACS-fähig: `hacs.json` im Wurzelverzeichnis und ein Release-Asset `.js`. Der Generator
  `pnpm new:card` lehnt eine zweite Karte ab.
- **Strukturprüfung:** Das Node-Skript `scripts/check-hacs.mjs` (`pnpm check:hacs`) läuft als letzter
  Schritt von `pnpm check` und in der CI nach dem Build. Das gemeinsame Regelmodul
  `scripts/hacs-rules.mjs` nutzen Prüfung und Generator gemeinsam. Beide sind per Test abgesichert.
- **Release:** Der Workflow `release.yml` startet bei einem gepushten Tag `vX.Y.Z`. Eine Vorprüfung
  (`scripts/release-preflight.mjs`) kontrolliert Tag-Muster, Version, genau eine Karte und fehlende
  Platzhalter. Danach folgen `pnpm check` und ein Release mit genau einem `.js`-Asset.
- **Validierung in CI:** Der Workflow `hacs.yml` ruft `hacs/action` (Kategorie `plugin`, `brands`
  ignoriert, ohne Kommentare) auf. Ein Vorjob `gate` fragt ohne Checkout über die API ab, ob das Repo
  privat ist, ob eine Karte existiert und ob ein Release veröffentlicht wurde. Fehlt eine
  Voraussetzung, wird die Validierung mit sichtbarem Hinweis übersprungen statt rot. Mehr als eine
  Karte lässt den Workflow rot werden.
- **Härtung:** Alle Fremd-Actions sind mit 40-stelligem Commit-SHA und Versionskommentar gepinnt,
  Dependabot hält sie aktuell. Workflows setzen `permissions: {}`; Rechte gibt es nur dort, wo sie
  nötig sind (`contents: write` im Release-Job). Checkouts speichern keine Zugangsdaten, und in
  `run`-Zeilen stehen keine Ausdrücke aus `${{ }}`; Werte kommen über `env`.

## Konsequenzen

- Mehrere Karten in einem Repo sind nicht vorgesehen. Für weitere Karten wird ein weiteres Repo aus
  dem Template angelegt.
- Nutzer müssen für HACS selbst das Repo öffentlich stellen, Beschreibung, Topics und Issues setzen
  und den Rechteinhaber in `LICENSE` eintragen (siehe `docs/setup-template-repo.md`).
- `hacs/action` ist eine Docker-Action eines Dritten; das Risiko begrenzen SHA-Pin und fehlende Rechte.
- Neue Frameworks benötigen einen eigenen ADR.
