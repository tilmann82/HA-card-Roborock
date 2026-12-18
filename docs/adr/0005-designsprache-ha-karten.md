# ADR 0005: Designsprache der HA-Karten nach Apples Human Interface Guidelines

- **Status:** Akzeptiert
- **Datum:** 2026-12-15

## Kontext

Karten sollen modern, ruhig und vertraut wirken und sich in jedes Home-Assistant-Theme einfügen. Der
Beschluss löst ADR 0002 ab, der die Designsprache für das frühere Monorepo festlegte.

## Entscheidung

Apple HIG als **Prinzipienwerk, nicht als Asset-Kopie**: Systemschrift-Stack, semantische Farben,
gruppierte Listen, federnde Kurzanimationen, 44-px-Touch-Ziele. Keine SF-Schriftdateien, Logos oder
Symbole von Apple. Details und Review-Checkliste: `docs/design/apple-design-principles.md`.

## Konsequenzen

- Karten bleiben HA-Theme-konform: Sie nutzen HA-Variablen (`--primary-color`,
  `--card-background-color` und weitere) statt Festwerte und übernehmen nur die Prinzipien.
- Hell und Dunkel sind gleichwertig; Kontrast erreicht WCAG AA.
- Der `ui-designer` und der `reviewer` prüfen gegen den Leitfaden.
