# ADR 0002: Designsprache nach Apples Human Interface Guidelines

- **Status:** Abgelöst durch ADR 0005
- **Datum:** 2026-12-12

> Hinweis: Dieses Dokument stammt aus dem Template vor der Aufteilung in zwei Templates und bleibt
> inhaltlich unverändert. Für dieses Template gilt ADR 0005.

## Kontext

Alle Oberflächen sollen modern, ruhig und vertraut wirken und konsistent über Webapps und HA-Karten hinweg sein.

## Optionen

- **A: Apple HIG als Leitbild** – bewährte Muster, hohe Wiedererkennung, klare Regeln zu Typografie, Abständen,
  Touch-Zielen und Bewegung.
- **B: Material Design** – umfangreiches Komponentensystem, aber visuell lauter und stärker an Android/Google gebunden.
- **C: Eigenes System** – maximale Freiheit, aber hoher Pflegeaufwand und Inkonsistenzrisiko.

## Entscheidung

Option A als **Prinzipienwerk, nicht als Asset-Kopie**: Systemschrift-Stack, semantische Farb-Tokens, Inset-Grouped-Listen,
Materialien, federnde Kurzanimationen, 44-px-Touch-Ziele. Keine SF-Schriftdateien, Logos oder Symbole von Apple.
Details und Review-Checkliste: `docs/design/apple-design-principles.md`.

## Konsequenzen

- Webapps nutzen die Tokens aus `templates/web-app/src/index.css`; Komponenten enthalten keine Hex-Werte.
- HA-Karten bleiben HA-Theme-konform (Variablen statt Festwerte) und übernehmen nur die Prinzipien.
- Akzentfarbe ist gegenüber Systemblau abgedunkelt, damit Text- und Flächenkontrast WCAG AA erreichen.
- Der `ui-designer` und der `reviewer` prüfen gegen den Leitfaden.
