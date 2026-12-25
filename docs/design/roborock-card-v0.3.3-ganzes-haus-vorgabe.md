# Roborock-Karte v0.3.3, Inkrement 14s: Plan „Ganzes Haus“ (Gestaltungsvorgabe)

Grundlage: Leitfaden, ADR 0002, ADR 0006 Nachtrag v0.3.3 (W-2, W-3), Spec AC-66, 168, 169, 170, 173, 174.
Bestand bleibt (Auftragsbereich, Pillen, Summary, Zeilen, Tokens `--rc-job-muted`, `--rc-track`).
Keine neuen interaktiven Elemente, keine Hex-Werte außer den vorhandenen Fallbacks, kein neues Icon.

## 1. Kennzeichnung „Ganzes Haus“ (AC-173, AC-174, AC-169)
- Ort: neutrale Pille als **erstes** Kind von `.job-pills` (`data-kind="scope"`), nur wenn `view.whole_home`.
  Kein Raumplan trägt sie. Gilt in jeder Phase (Wartezustand, läuft, Ergebnis, Ende, „nicht aktuell“),
  auf allen Geräten und nach Neuladen, weil sie nur aus `RunView.whole_home` entsteht. Im Ladezustand
  (Skeleton) wie alle Pillen nicht gerendert.
- Text: de „Ganzes Haus“, en „Whole home“ (Key `job_whole_home`). Kein Icon (Text trägt die Bedeutung),
  Stil wie `.job-pill` Standard: 13/600, Fläche Primärtext 6 % transparent, Text `--primary-text-color`.
  Keine Akzent-, Fehler- oder Erfolgsfarbe; kein Symbol, das nach Warnung oder Fortschritt aussieht.
- Keine Reihenfolgeaussage: kein „als Nächstes“, keine Nummern, kein „zuerst/danach“, keine Untertitel wie
  „alle Räume nacheinander“. Zeilen bleiben „<Raum>, offen/läuft/erledigt“; Reihenfolge nur durch DOM (AC-174).
- A11y: Region `aria-label` = „Reinigungsauftrag, Ganzes Haus“ (Key `job_title_whole_home`, Fill
  `{title}, {scope}`), sichtbarer Text ist im Namen enthalten (WCAG 2.5.3). Die Pille bleibt zusätzlich normaler
  Text in Lesereihenfolge Titel, Kennzeichnung, Ergebnis-Pille, Endzeit. Keine Live-Ansage der Kennzeichnung.
- Umbruch: `.job-head` bricht bereits um; die Kennzeichnung steht vor Ergebnis-/„nicht aktuell“-Pillen, ein
  Pillenumbruch darf auf zwei Zeilen laufen. ≤ 319 (Titel ausgeblendet): Pille bleibt sichtbar (trägt dort die
  Information), Vorrang: Kennzeichnung, Ergebnis-Pille. ≤ 239: Pillen unter der Überschrift, umbrechen,
  `overflow-wrap: anywhere`, nichts abschneiden, kein Horizontalscroll.
- Kontrast: Primärtext auf 6-%-Tönung auf `--rc-track` ≥ 4,5:1 hell/dunkel (in Sichtprüfung messen).
  `forced-colors`: erbt die `.job-pill`-Regel (Canvas, 1 px CanvasText); `prefers-contrast: more`: unverändert.
- Bewegung: keine. Erscheinen der Pille nach Wartezustand/Neuladen nicht animieren.

## 2. Hinweis „Auftrag nicht geteilt“ (AC-66, AC-168, AC-175)
- Wortlaut unverändert: de „Auftrag konnte nicht geteilt werden“ / „Auftrag kann nicht geteilt werden (Helfer zu
  kurz)“; en „Job could not be shared“ / „Job cannot be shared (helper too short)“. Kein Imperativ, kein
  „Fehler“, keine Schuldzuweisung; die Reinigung läuft ja.
- Darstellung: `.notice.info` (Info-Symbol `infoIcon`, Text 15/400 `--primary-text-color`, Symbol
  `--secondary-text-color`, Fläche Primärtext 6 %), **nicht** `alertIcon`, **nicht** Fehlerstil. Position:
  in `.controls` direkt unter dem (leeren) Fehlerbereich, über den Tasten; Grid-Gap 12 px.
- Technik (Gestaltungsvorgabe für den Implementierer): `ControlsState` erhält ein eigenes Feld `hint:
  string | null`; `controlsHint` läuft **nicht** mehr durch `modeError`/`failureText`. Eigene Live-Region
  `<div class="live" role="status">` (polite, atomic) bleibt immer im DOM (leer, `.live:empty` ohne Platz) und
  enthält bei Hinweis `<div class="notice info">…</div>`. Der bestehende `role="alert"`-Bereich bleibt
  ausschließlich echten Fehlern. Hinweis wird einmal höflich angesagt, nicht unterbrechend.
- Lebensdauer wie bisher (verschwindet mit der nächsten Aktion); kein Schließen-Knopf, keine Tastenfalle,
  kein Fokus-Umzug. Hinweis und Fehler dürfen gleichzeitig stehen (Fehler zuerst).
- Umbruch: Text bricht an Leerzeichen, `overflow-wrap: anywhere`; Symbol 20 px oben ausgerichtet bei
  mehrzeiligem Text (`align-items: flex-start` ab ≤ 319, sonst center wie `.controls .notice`).
- `forced-colors`: erbt Rahmen 1 px CanvasText und Symbol CanvasText (bestehende `.notice`-Regel).
  `reduced-motion`: bestehendes `fade-in 150 ms` der Controls entfällt dort bereits; Hinweis ohne eigene Animation.

## 3. Wartezustand und Zeilen mit Ganz-Haus-Plan (AC-168, AC-169, AC-170)
- Unverändert nach 14m: Hinweis „Roboter startet …“, „0 von n erledigt“, leerer Balken, alle Zeilen „offen“,
  dazu die Pille nach 1. Beim Dialog nach Stopp (AC-170) keine zusätzliche Gestaltung; Dialog-Bedingung nur Logik.
- Fällt der Plan weg (kein Helfer, Hinweis aus 2, Rückfall AC-77): keine Pille, nur „Auftrag nicht bekannt“.

## 4. Querschnitt
- Touch-Ziele: nichts Neues interaktiv; Tasten bleiben ≥ 44 px. Tokens: nur Theme-Variablen und vorhandene
  `--rc-*`. Hell/Dunkel gleichwertig über Theme. Abstände aus der Skala (4/8/12/16).

## 5. Offen für die Sichtprüfung
Kontrast der Pille und des Hinweises (hell/dunkel), Pillenumbruch bei 320/239 px mit zwei bis drei Pillen,
Region-Name enthält die Kennzeichnung, Hinweis wird als Status (nicht Alert) angesagt, `forced-colors`.
