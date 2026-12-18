---
description: Architekturoptionen abwägen und ADR schreiben
argument-hint: <Pfad zur Spec, z. B. docs/specs/wetter-karte.md>
---

Rufe den Subagent `architect` für die Spec `$ARGUMENTS` auf. Er stellt mindestens zwei Optionen gegenüber
und gibt eine Empfehlung ab. Gibt es echte Zielkonflikte, lege sie mir mit AskUserQuestion zur Entscheidung
vor und setze den Subagent mit meiner Antwort fort. Erst danach legt er den ADR in `docs/adr/` an.
