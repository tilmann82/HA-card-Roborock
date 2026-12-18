---
description: Unabhängiger Review des aktuellen Stands gegen Spec und ADR
argument-hint: [Spec-Pfad]
---

Nutze den Subagent `reviewer`, um den aktuellen Stand (`git diff` gegen `main`) gegen die Spec
`$ARGUMENTS` und die zugehörigen ADRs zu prüfen. Führe `pnpm check` aus und berichte nach
Blocker / Wichtig / Hinweis.
