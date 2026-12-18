---
description: Neue Home-Assistant-Karte anlegen (nach /discover und /architect)
argument-hint: <kebab-case-name>
---

Lege mit `pnpm new:card $ARGUMENTS` das Gerüst aus `templates/ha-card` an. Prüfe, dass zu der Karte
eine Spec in `docs/specs/` und ein ADR existieren; falls nicht, stoppe und starte mit `/discover`.
Führe danach `pnpm install` und `pnpm --filter ./cards/$ARGUMENTS test` aus und berichte.
