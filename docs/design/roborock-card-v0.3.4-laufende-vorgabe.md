# Roborock-Karte v0.3.4, Inkrement 14u: Ergebnis „Lauf beendet“ mit nie gemeldeten Räumen (Gestaltungsvorgabe)

Grundlage: Leitfaden, ADR 0002, Vorgabe 14s, Spec AC-177 bis AC-179, AC-86, AC-158.
Bestand bleibt (Auftragsbereich, Pillen, Summary, Zeilen, `--rc-job-muted`, `--rc-track`). Keine
interaktiven Elemente, keine Hex-Werte außer vorhandenen Fallbacks, keine neue Farbe.

## 1. Zeilenstatus `unreported` (AC-177, AC-179, AC-86)
- Markup wie die anderen Zeilen: `data-status="unreported"`, Wort `job_status_unreported` (de „nicht gemeldet“,
  en „not reported“), `aria-label` „<Raum>, nicht gemeldet“ über `job_item_label`. Zeile 48 px, nicht fokussierbar.
- **Symbol** `circleMinusIcon` (neu in `icons.ts`, `strokeIcon` wie `circleIcon`): Ring `<circle cx="12" cy="12" r="9"/>`
  plus waagerechter Strich `<path d="M8 12h8"/>`. Formunterschied ohne Farbe: offen = leerer Ring, läuft = Ring mit
  Punkt, erledigt = gefüllter Kreis mit Haken, nicht gemeldet = Ring mit Strich („ohne Angabe“). Kein Kreuz,
  kein Ausrufezeichen, kein Warndreieck. `aria-hidden` über `.job-row-icon` (vorhanden).
- **Farben** (nur Bestand): Symbol und Wort `var(--rc-job-muted)`, Name bleibt `--primary-text-color` (Gewicht 500,
  nicht 600). Keine Zeilenfläche, kein Akzent, kein `--error-color`/`--warning-color`, kein Rot/Orange. Die Zeile
  wirkt bewusst ruhiger als „offen“ (Symbol dort `--secondary-text-color`), aber nie blasser als 4,5:1.
- Kontrast: Wort 13/600 auf `--rc-track` ≥ 4,5:1 (gleiche Paarung wie bestehendes `.job-row-word`), Symbol ≥ 3:1
  (WCAG 1.4.11), hell und dunkel in der Sichtprüfung messen.
- `forced-colors`: `.job-row[data-status] .icon` greift bereits (CanvasText); Selektor muss nicht erweitert werden,
  der Strich im Symbol bleibt als Form erhalten. Wort `CanvasText` nicht nötig (Text erbt Systemfarbe).
- Bewegung: keine; bestehender 200-ms-Farbübergang genügt, kein Einblenden der Zeilen.

## 2. Ergebnis-Pille „Lauf beendet“ (AC-177, AC-158)
- Bestand genügt: `data-kind="ended"`, `flagIcon`, Text `job_ended_label` (de „Lauf beendet“, en „Run ended“).
  Fläche 6 % Primärtext, Text `--primary-text-color`, Symbol `--rc-job-muted`. Kein `aborted`-Kreuz, kein
  Erfolgsgrün (`done`), kein Fehlersymbol, kein `role="alert"`.
- Reihenfolge in `.job-pills`: Titel, **„Ganzes Haus“**, **„Lauf beendet“**, ggf. „nicht aktuell“; danach in der
  Summary die Endzeit. Der Wortlaut „Abgebrochen“/„Abgeschlossen“ erscheint nirgends.
- Umbruch: `.job-pills` ist `flex-wrap` mit 8 px Abstand. 320 px: beide Pillen in einer Zeile oder umbrechend,
  nie abgeschnitten. ≤ 239 px: untereinander, `overflow-wrap: anywhere`, kein Horizontalscroll. Pille 24 px hoch,
  nicht schrumpfend unter Textbreite des Symbols (Symbol 16 px bleibt).
- `forced-colors`: erbt Canvas und 1 px CanvasText; Symbol CanvasText (Regel vorhanden).

## 3. Gruppierung (AC-179)
- **Keine neue Überschrift, keine Trennlinie, kein Abschnitt.** Eine einzige gruppierte Inset-Liste in der Reihenfolge der
  View (erledigte zuerst, dann nicht gemeldete); die Reihenfolge trägt der DOM, die Zeilentrennung bleibt 1 px
  `--divider-color`. Begründung: zusätzliche Kopfzeilen erzeugten Struktur ohne Nutzen bei meist 1 bis 3 Räumen und
  würden eine Reihenfolgeaussage über das Ganz-Haus-Muster hinaus machen; Wort und Symbol je Zeile genügen.
- Fortschritt unverändert „2 von 4 erledigt“ mit Balken 50 %; die nicht gemeldeten Räume zählen nicht als erledigt,
  der Balken färbt sich nicht abschließend voll und nicht rot.

## 4. A11y und Sichtprüfung
- Region „Reinigungsauftrag, Ganzes Haus“ bleibt; keine Live-Ansage beim Wechsel zu „Lauf beendet“ (Ergebnis ist
  Zustand, kein Ereignis; Ansage nur wie bisher bei Raumwechsel).
- Offen für die Sichtprüfung: Kontrast Wort/Symbol hell/dunkel, Unterscheidbarkeit der drei Symbole in Graustufen
  bei 20 px, Pillenumbruch bei 320/239 px, `forced-colors`, `prefers-contrast: more`.
