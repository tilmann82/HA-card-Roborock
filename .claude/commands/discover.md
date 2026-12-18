---
description: Idee hinterfragen und Spec mit Akzeptanzkriterien erstellen
argument-hint: <Idee in ein, zwei Sätzen>
---

Kläre die folgende Idee im Interview, bevor irgendetwas gebaut wird:

1. Rufe den Subagent `requirements-interviewer` mit der Idee auf. Er analysiert sie und gibt Rückfragen zurück.
2. Stelle mir diese Fragen mit dem Tool AskUserQuestion (oder als nummerierte Liste), ohne sie zu beantworten
   oder abzuschwächen.
3. Setze denselben Subagent mit meinen Antworten fort. Wiederhole 2–3, bis er keine wesentlichen Fragen mehr hat.
4. Lass ihn die Spec unter `docs/specs/` schreiben und zeige mir die Zusammenfassung zur Freigabe.

Beginne nicht mit Lösungen, sondern mit Fragen.

Idee: $ARGUMENTS
