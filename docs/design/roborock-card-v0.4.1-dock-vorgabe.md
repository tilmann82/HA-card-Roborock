# Gestaltungsvorgabe v0.4.1, Inkrement 17f: Bereich „Dock“ (Schalter-Kacheln)

Bezug: AC-232 bis AC-240; ADR 0006 Y-3; Mock-up `v0.4.1-dock-icons.html` (Auswahl: Mopp-Trocknung A, Moppwäsche A,
Staubentleerung B, Kindersicherung B). Nur Gestaltung; Klassennamen (`.dock`, `.dock-grid`, `.dock-tile`) sind Vorschläge.

## 1. Platz und Aufbau
- `section.dock[aria-labelledby=<id>]` als Geschwister **nach** `.rooms-settings` (bzw. an dessen Stelle, wenn er fehlt), Abstand 12 px
  allein vom Eltern-Raster, `margin-block: 0`. Immer offen, kein Toggle. Ohne Kachel wird die ganze Section nicht gerendert (keine Leerstelle).
- Überschrift `h3#<id>` „Dock“ (`dock_title`) im Stil `.sechead h3` (17/600, `--primary-text-color`), in einem `.sechead` wie „Räume“/Auftrag.
- Direkt darunter optional `p.dock-note` „Roboter nicht verfügbar“ (`dock_robot_unavailable`, AC-237): 13/1.35, 70 %-Mix Sekundärtext
  (≥ 4,5:1), `unavailableIcon` 16 px davor; per `aria-describedby` an die Section; entfällt sonst ganz.
- **Token-Falle:** `--rc-fill`, `--rc-accent`, `--rc-on-accent`, `--rc-track` auf `.dock` selbst setzen (gleiche Formeln wie `.rooms`
  bzw. `.rooms-settings`, am besten gemeinsamer Selektor), sonst fehlen Fokusring und Füllung außerhalb von `.rooms`.

## 2. Raster (Container-Query auf der Karte)
- `.dock-grid`: `display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr))`; Reihenfolge im DOM = Tab = Optik:
  Mopp-Trocknung, Moppwäsche, Staubentleerung, Kindersicherung; fehlende Kacheln rücken nach (kein Platzhalter).
- ≤ 239 px: **eine Spalte** (Kachel ≈ 200 px reicht für „Staubentleerung“ + Icon; zwei Spalten ergäben ≈ 90 px, Wörter brächen mitten).
- 240 bis 479 px (inkl. 320): zwei Spalten, Kachel vertikal (Icon oben, Text darunter); ab 480 px: zwei Spalten, Kachel horizontal
  (Icon links, Textblock rechts), `gap: 12px`. Breite Karten ändern nur Anordnung, nie die Spaltenzahl.
- Ungerade Anzahl (1 oder 3): die **letzte Kachel über die volle Breite** (`:last-child:nth-child(odd) { grid-column: 1 / -1 }`),
  statt einer halbleeren Zeile mit Loch; bei 1 Spalte irrelevant.

## 3. Kachel (`button.dock-tile`, `role="switch"`, `aria-checked`)
- `box-sizing: border-box; min-block-size: 64px` (vertikal) bzw. 56 px (horizontal), nie < 44 px; `padding: 12px; border: 2px solid; border-radius: 14px`
  (wie Inset-Gruppen); `text-align: start; cursor: pointer`; Inhalt `display:grid; gap:4px`.
- Icon 24 px (`.icon`, `aria-hidden`, `currentColor`, dekorativ). Beschriftung 15/600 (`dock_*`, `overflow-wrap: anywhere`, Umbruch erlaubt,
  nie Ellipse/`nowrap`). Zustandstext 13/500 darunter („An“/„Aus“ = `dock_state_on/off`), immer sichtbar, nicht nur Farbe.
- Zugänglicher Name = Beschriftung (`aria-labelledby` auf Beschriftung, Zustandstext nicht im Namen; `aria-checked` trägt den Zustand).
  Bei gesperrt-unverfügbar den Text „Nicht verfügbar“ per `aria-describedby`.
- **An:** Fläche `--rc-accent`, Rand `--rc-accent`, Text/Icon `--rc-on-accent` (≥ 4,5:1, Akzent-Mix wie Einstellungen).
- **Aus:** Fläche `--rc-track`, Rand 2 px 50 %-Mix `--primary-text-color` (≥ 3:1), Text `--primary-text-color`, Zustandstext 70 %-Mix.
- **Hover** (nur `(hover:hover)`): Aus 6 % Tint dazu, An 90 %-Mix mit Text; **Active** 10 %, ohne `transform`.
- **Fokus** (`:focus-visible`): `outline: 3px solid var(--rc-accent); outline-offset: -3px` (innen, kein Abschneiden); auf An-Fläche stattdessen
  Ring in `--rc-on-accent` mit zusätzlichem 1 px Innenring, damit er auf der Füllung sichtbar bleibt.
- **Gesperrt** (`aria-disabled="true"`, **kein** `disabled`, bleibt per Tab erreichbar, Auslösen ohne Wirkung): Text/Icon 60 %-Mix statt Opacity,
  `cursor: not-allowed`, Hover/Active aus. Nicht verfügbar (AC-236): Rand gestrichelt, Fläche `--rc-track`, Zustandstext **„Nicht verfügbar“**
  (`dock_unavailable`). Roboter nicht verfügbar (AC-237): Kachel zeigt weiter „An“/„Aus“ im gedämpften Stil, An behält 2 px Rand `--rc-accent`
  mit Karten-Fläche (Gewählt-Look wie `.segmented`), damit der Zustand erkennbar bleibt.
- **Wartend** (nach Auslösen, bis HA antwortet; AC-234): `aria-busy="true"`, weiterhin der alte Zustand sichtbar; `spinnerIcon` 16 px in der
  oberen rechten Ecke (absolut, 12 px Abstand), `cursor: progress`; erneutes Auslösen sendet nichts (kein `aria-disabled`, damit kein Sprung der Optik).
- **Fehler** (AC-235): `p.dock-error` **unter der Kachel** im selben Raster-Eintrag (`div.dock-item`: Zeile 1 Kachel `1fr`, Zeile 2 Meldung; Nachbarkachel
  der Zeile bleibt gleich hoch), Text „Konnte nicht geschaltet werden“ (`dock_failed`) 13/1.35 mit `alertIcon` 16 px, Farbe `--error-color` (Fallback `#b3261e`)
  zu 70 % mit `--primary-text-color` gemischt (≥ 4,5:1). Kachel per `aria-describedby` darauf. Ansage genau einmal über **eine** dauerhaft vorhandene,
  visuell verborgene Live-Region `div.dock-live[aria-live="polite"]` je Section (nicht die Meldung selbst, eingefügte Live-Regionen werden unzuverlässig angesagt).
  Meldung verschwindet bei erneuter Bedienung. Kachel zeigt unverändert den HA-Zustand.

## 4. Icons (`ui/icons.ts`, eigene Inline-SVG, `strokeIcon`-Rahmen: 24er Raster, `stroke="currentColor"`, `fill="none"`, runde Enden;
Strichstärke wie im Mock-up `.icon`, sonst 2). Pfade 1:1 aus dem Mock-up:
- `dockMopDryingIcon` (dry-A): `M7 9c-1.5-1.6 1.5-2.4 0-4M12 9c-1.5-1.6 1.5-2.4 0-4M17 9c-1.5-1.6 1.5-2.4 0-4`, rect x4 y12.5 w16 h4.5 rx2.25, `M7.5 17v3.5M12 17v3.5M16.5 17v3.5`.
- `dockMopWashingIcon` (wash-A): `M12 2.5c2.2 2.6 3.5 4.2 3.5 6a3.5 3.5 0 0 1-7 0c0-1.8 1.3-3.4 3.5-6Z`, rect x4 y13.5 w16 h4.5 rx2.25, `M7.5 18v3M12 18v3M16.5 18v3`.
- `dockDustEmptyingIcon` (dust-B): drei gefüllte Kreise (cx 8.5/12/15.5, cy 4.5/3/4.5, r 1.1; `fill: currentColor; stroke: none`),
  `M6.5 8h11l1.5 11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z`, `M12 11v6M9.5 14.5l2.5 2.5 2.5-2.5`.
- `dockChildLockIcon` (lock-B): `M12 2.5l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6Z`, circle cx12 cy9.5 r1.7, `M9.3 16v-2.2a2.7 2.7 0 0 1 5.4 0V16`.
  Das Kinder-Schild ist bei 24 px grenzwertig: Sichtprüfung bei 100 % und 200 % Zoom; Text „Kindersicherung“ trägt die Bedeutung, Icon bleibt dekorativ.

## 5. Bewegung, Kontrast, Anpassungen
- Übergang `background-color`, `border-color`, `color` 150 ms ease-out; `prefers-reduced-motion: reduce`: keine Übergänge, Spinner ohne Rotation (statischer Bogen).
- `forced-colors: active`: An `forced-color-adjust: none; background: Highlight; color: HighlightText; border-color: Highlight`; Aus 2 px `CanvasText`;
  gesperrt `GrayText` (Rand und Text), Fokus `outline-color: CanvasText`; Meldung `CanvasText` (Symbol + Text tragen die Bedeutung).
- `prefers-contrast: more`: Aus-Rand und Zustandstext 100 % `--primary-text-color`; gesperrt Text 75 %.
- Hell/Dunkel nur über HA-Variablen mit Fallback (`--primary-color`, `--primary-text-color`, `--card-background-color`, `--error-color`); keine Hex-Werte außer Fallbacks.

## Offene Prüfpunkte (Sichtprüfung)
239/320/480 px (Spaltenwechsel, Umbruch „Staubentleerung“), 1/2/3/4 Kacheln, Fokusring auf An-Fläche, Hell/Dunkel, forced-colors, gesperrt vs. wartend
unterscheidbar, Fehlermeldung ohne Höhensprung der Nachbarkachel, Kindersicherungs-Icon bei 24 px.
