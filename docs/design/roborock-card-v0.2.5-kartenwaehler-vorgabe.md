# Gestaltungsvorgabe: Roborock-Karte v0.2.5 (Kartenwähler: nicht verfügbar, erweiterte Sperre)

Modus Vorgabe, kein Code. Grundlagen: Vorgabe Inkrement 8, Spec AC-28 bis AC-31, AC-110, Abschnitt „v0.2.5 Ergänzung“, `ui/map-select-view.ts`, `.map-bar`-Styles. Nur Bestehendes wiederverwenden; keine neuen Hex-Werte, keine neuen Icons.

## 1. Nicht verfügbar (AC-110)
- Gleicher Block `.map-select` (Label „Karte“, Select 44 px, Pfeil) wie sonst: **gleiche Höhe und Position, kein Layoutsprung** zwischen bedienbar, gesperrt und nicht verfügbar. Das `<select>` ist `disabled`.
- Angezeigter Wert: genau **eine** Option `–` (value `""`, `selected`); die Optionsliste (auch veraltete oder leere) wird in diesem Zustand nicht gerendert. Kein leeres Rechteck.
- Optik = vorhandene Disabled-Optik der Sperre (`.map-select select:disabled`: Text 3 %, `--secondary-text-color`, Pfeil 50 %, `not-allowed`). Keine zweite Variante.
- Kontrast: `--secondary-text-color` auf der 3-%-Tönung ≥ 4,5:1 messen (hell und dunkel). Fällt es durch, `--primary-text-color` mit `opacity` vermeiden (senkt Kontrast); stattdessen Disabled-Text für beide Zustände auf `--primary-text-color` und nur Hintergrund/Pfeil abdunkeln. Der Platzhalter „–“ trägt die Aussage nie allein, der Hinweis erklärt sie.
- Hinweis: `.notice.info` mit **`infoIcon`** (nicht Schloss: Ursache ist Technik, keine Absicht), Text „Kartenauswahl nicht verfügbar“ / „Map selection unavailable“, 15/400 `--primary-text-color`, Icon 20 `--secondary-text-color`, `<p id>`, statisch, **kein `role="alert"`**, keine Live-Region. Abstand 8 unter dem Select (wie bisher).

## 2. Zusammentreffen Sperre + nicht verfügbar
- Der Wähler bleibt unverändert disabled mit „–“. Es erscheinen **zwei getrennte Hinweise** (Schloss-Zeile, Info-Zeile), nicht zu einem Satz verschmolzen: jeder Satz bleibt einzeln übersetzbar, testbar und beim Wegfall der Ursache einzeln entfernbar.
- Reihenfolge: Sperre, nicht verfügbar, Fehler, Bild-Hinweis; **höchstens zwei sichtbar**; „nicht verfügbar“ bleibt dadurch immer sichtbar. Folge: bei Sperre + nicht verfügbar ist der Bild-Hinweis verdrängt (nicht schlimm, Wähler ohnehin nicht nutzbar). Ein Fehler gibt es hier nicht (Wähler ist nicht bedienbar), daher fallen die Plätze nie auseinander.
- `aria-describedby` am Select: beide IDs, getrennt durch Leerzeichen, Reihenfolge wie die sichtbare (Sperre vor nicht verfügbar). Eindeutige IDs `${idBase}-locked` und `${idBase}-unavailable`; Kind für die ID-Bildung braucht eine neue Art `unavailable` in `Notice`.
- Sperre ohne verfügbares Select: nur Schloss-Hinweis, wie bisher. Sperrtext bleibt „Kartenwechsel ist während der Reinigung gesperrt.“ auch bei `paused`/`returning` (Spec-Annahme, unverändert).

## 3. Raumzeile „Aktueller Raum“
- Unabhängig vom Wähler (AC-30): bleibt über dem Wähler, wird nicht ausgeblendet oder grau, wenn das Select nicht verfügbar ist. Fehlt der Wert, entfällt die Zeile komplett (kein Platz). Existiert nur ein nicht verfügbares Select ohne Raum, besteht `.map-bar` aus Wähler + Hinweis.

## 4. Barrierefreiheit und Sonderfälle
- `<label for>` bleibt „Karte“/„Map“; `disabled` macht den Zustand für Screenreader erkennbar, Hinweis per `aria-describedby`. Keine neue Rolle, kein `aria-disabled` zusätzlich.
- Touch-Ziel Select ≥ 44 px (unverändert); Hinweiszeilen nicht interaktiv. Tastatur: disabled-Select nicht fokussierbar (nativ, akzeptiert, Hinweistext bleibt lesbar).
- Dark/Light über HA-Variablen ohne Sonderregel. `prefers-contrast: more`: bestehende Ränder (Select und `.notice.info` mit `--primary-text-color`) gelten auch hier. `forced-colors: active`: Select `GrayText` (vorhanden), Hinweis mit `CanvasText`-Rand; Icons `CanvasText`, nichts nur über Hintergrund.
- Reduced motion: keine neue Animation; der Wechsel zwischen Zuständen erfolgt ohne Übergang.

## 5. Texte (neu)
| Schlüssel | de | en |
|---|---|---|
| `map_select_unavailable` | `Kartenauswahl nicht verfügbar` | `Map selection unavailable` |
| Platzhalter | `–` (U+2013) | `–` |

Offen: Kontrastmessung (Punkt 1) erst am gerenderten Ergebnis in der Sichtprüfung.
