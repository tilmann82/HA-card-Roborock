---
description: Nächstes Inkrement testgetrieben umsetzen (Rot → Grün → Refactoring → Sichtprüfung → Review)
argument-hint: <Spec-Pfad> [Inkrement]
---

Setze das nächste Inkrement für `$ARGUMENTS` testgetrieben um. Du koordinierst nur: Schreibe selbst
weder Produktiv- noch Testcode, sondern delegiere jede Änderung an den zuständigen Subagent.

**UI-Prüfung (vor Schritt 1):** Das Inkrement betrifft die Oberfläche, wenn es `render()`, Styles oder
Templates einer Karte, `.tsx`-Komponenten, CSS oder sichtbare Zustände (laden, leer, Fehler, nicht
verfügbar) einer App ändert oder neu anlegt. Im Zweifel gilt es als betroffen.

1. Subagent `test-engineer`: schreibt fehlschlagende Tests zu den betroffenen Akzeptanzkriterien und
   bestätigt, dass sie aus dem richtigen Grund rot sind.
2. Wenn UI betroffen: Subagent `ui-designer` im Modus **Vorgabe** – kurze Gestaltungsvorgabe (Aufbau,
   Zustände, Tokens/Theme-Variablen, Typografie, Abstände, Barrierefreiheit), kein Code.
3. Subagent `implementer`: setzt Tests und ggf. die Gestaltungsvorgabe um, minimal bis grün, dann
   Refactoring, danach `pnpm check`.
4. Wenn UI betroffen: Subagent `ui-designer` im Modus **Sichtprüfung** – prüft das Ergebnis gegen Vorgabe
   und Design-Leitfaden und korrigiert nur Gestaltungsdetails, ohne Logik oder Tests zu ändern.
5. Subagent `reviewer`: unabhängiger Review.
6. Befunde der Stufe Blocker oder Wichtig gehen zurück an den zuständigen Subagent:
   Tests → `test-engineer`, Code → `implementer`, Gestaltung → `ui-designer`.
   Danach erneut `reviewer`. Höchstens zwei solche Runden; bleibt etwas offen, lege es mir zur Entscheidung vor.

7. Berichte kurz: umgesetzte Akzeptanzkriterien, ob UI betroffen war (mit Begründung, falls nicht),
   welche Agenten eskaliert wurden und warum, Testergebnis von `pnpm check`, Urteil des Reviewers,
   offene Punkte. Schlage einen Commit vor, führe ihn aber erst nach meiner Zustimmung aus.

**Eskalation:** Wende bei jedem Agent-Aufruf die Regeln aus „Modelle und Eskalation" in `CLAUDE.md` an:
Bei einem der dort genannten Signale denselben Agenten mit dem Parameter `model` eine Stufe höher erneut
aufrufen. Prüfe vor Schritt 5 anhand der Kriterien in `CLAUDE.md` (Diff ohne Lockfile), ob der Reviewer direkt mit
`opus` starten muss, und nenne im Bericht das ausschlaggebende Kriterium.
