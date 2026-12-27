# Spec (Änderung): Roborock-Karte v0.4.2 – Anpassbares Karten-Layout

- **Status:** Entwurf (Discover abgeschlossen 2026-12-27, Entscheidungen des Nutzers aus drei Fragerunden und
  dem Test des Mock-ups `docs/design/mockups/roborock-card/v0.4.2-layout.html` eingearbeitet). Punkte mit
  **[Annahme – Nutzer bestätigt?]** vor der Freigabe bestätigen.
- **Art:** HA-Karte (Änderungs-Spec zu `docs/specs/roborock-card-v0.4.1-entwurf.md`, Stand v0.4.1)
- **Datum:** 2026-12-27
- **Bezug:** `docs/specs/roborock-card-v0.4.0-entwurf.md` (Abschnitt „Ausblick v0.4.2“, Option C),
  `docs/specs/roborock-card-v0.4.1-entwurf.md` (Abschnitt „Ausblick v0.4.2“: Dock als vierter Bereich,
  AC-232 bis AC-240), `docs/specs/roborock-card.md` (AC-21, AC-22, AC-26, AC-27, AC-85, AC-94, AC-95, AC-98),
  ADR 0006 (Entscheidung 5 Layout, Risiko „mehrere Kopien teilen weder Auswahl noch Wartezustand“),
  ADR 0007 (Entscheidung 3: Verhältnis, Höhe, feste Rasterhöhe)

Kennzeichnung (wie v0.4.0 und v0.4.1):

- **[Verbindlich]** = Entscheidung des Nutzers, nicht mehr zur Diskussion.
- **[Festgelegt]** = vom requirements-interviewer präzisiert, damit eine Nutzerentscheidung prüfbar wird.
- **[Annahme – Nutzer bestätigt?]** = Arbeitsannahme; gilt vorläufig, vor der Abnahme bestätigen.
- **[Vorschlag, architect]** = fachlicher Vorschlag; der architect prüft die Umsetzbarkeit.

## Problem

1. **Festes Layout.** Die Karte zeigt immer alles (Karte, Auftrag, Bedienung, Dock) in einer festen
   Anordnung. Wer z. B. nur die Bedienung im Flur-Tablet und das Kartenbild groß daneben möchte, kann das
   heute nicht.
2. **Große Ränder um das Kartenbild.** Die Bildfläche nutzt immer die volle Breite und ist in der Höhe
   begrenzt (360 px ab 800 px, sonst 60 % der Fensterhöhe; Verhältnis begrenzt auf 1/2 bis 2/1). Grundrisse im
   Hochformat erscheinen dadurch schmal mit breiten Leerflächen links und rechts. Eine im Abschnitts-Raster
   fest eingestellte Kartenhöhe wird vom Kartenbild nicht genutzt (ADR 0007, bewusst offen gelassen).
3. **Mehrere Kopien sind heute sinnlos**, weil jede Kopie alles zeigt.

## Nutzer & Kontext

Besitzer eines Roborock-Saugers mit HA-Dashboard in der Abschnittsansicht (Sections): Wandtablet
(quer, 800 bis 1300 px), Handy (hochkant, 320 bis 430 px), Desktop. Die Einrichtung geschieht einmalig im
Karteneditor; die Bedienung täglich. Grundrisse sind je Wohnung hochkant, quer oder etwa quadratisch.

## Ziel & Erfolgskriterien

- Jeder der vier Bereiche lässt sich im Editor ein- und ausblenden; eine Kopie kann nur einzelne Bereiche
  zeigen. **[Verbindlich]**
- Es gibt eine Auswahl fester Anordnungsvorlagen und für die zweispaltigen Vorlagen wählbare Spaltenanteile
  einschließlich „Automatisch“. **[Verbindlich]**
- Für jede Grundriss-Klasse (hochkant, quer, quadratisch) gibt es eine Einstellung, mit der der sichtbare
  Ausschnitt mindestens 90 % der Bildfläche bedeckt, für hochkant auch bei automatischer Höhe
  (AC-261 bis AC-263, AC-281, AC-283). **[Festgelegt]**
- Bestehende Konfigurationen sehen ohne Änderung aus wie in v0.4.1 (AC-243).

Begriffe:

- **Bildfläche:** die Fläche, die die Karte für das Kartenbild reserviert (wie AC-94).
- **Abdeckung:** Anteil der Bildfläche, den der eingepasste Ausschnitt bedeckt. Bei Bildfläche B × H und
  Ausschnitt-Verhältnis r (Breite/Höhe) gilt: Abdeckung = min((B/H) / r, r / (B/H)).
- **Grundriss-Klassen [Festgelegt]:** hochkant r ≤ 3/4; quadratisch 3/4 < r < 4/3; quer r ≥ 4/3.
- **Containerbreite:** Breite der Karte selbst (nicht des Fensters), wie bisher für alle Breakpoints.
- **Automatische Höhe:** Die Karte hat im Abschnitts-Raster keine feste Zeilenzahl (Vorgabe).
  **Feste Rasterhöhe:** Der Nutzer hat in der Abschnittsansicht im Layout-Dialog der Karte (HA) eine feste
  Zeilenzahl eingestellt (Abschnitt „Abgrenzung“, AC-287).
- **Höhe folgt Breite:** neue Option; bei automatischer Höhe richtet sich die Höhe der Bildfläche nach ihrer
  Breite und dem Verhältnis des Ausschnitts, ohne die heutigen Höhen- und Verhältnisgrenzen (AC-278).
- **Referenzhöhe (Spaltenanteil „Automatisch“):** bei automatischer Höhe die Höhe der Nachbarspalte abzüglich
  Kopf und Fortschritt der Kartenspalte; bei fester Rasterhöhe die nach AC-260 verfügbare Bildflächenhöhe.

## Umfang

### Enthalten (MVP)

- Vier Bereiche mit fester Zuordnung der Inhalte (AC-245).
- Sichtbarkeit je Bereich, mindestens einer sichtbar (AC-244, AC-246, AC-247).
- Vier Vorlagen: „Standard“, „Gestapelt“, „Karte links“, „Karte rechts“ (AC-251 bis AC-256).
- Spaltenanteile 1:1, 3:2, 2:1 und „Automatisch“ für „Karte links“ und „Karte rechts“, Vorgabe 1:1
  (AC-257, AC-282, AC-283). **[Verbindlich]**
- Kartenbild eingepasst (unverzerrt, vollständig); automatische Höhe wie heute; bei fester Rasterhöhe füllt
  das Bild die verbleibende Höhe (AC-258 bis AC-260). **[Verbindlich]**
- Option „Höhe folgt Breite“ mit optionalem Feld „Höchsthöhe Kartenbild“ (AC-277 bis AC-281). **[Verbindlich]**
- Hinweis im Editor zur festen Rasterhöhe bei einspaltigen Vorlagen (AC-284).
- Verhalten von Kopien mit einzelnen Bereichen (AC-265 bis AC-271), Mindestbreite im Raster (AC-272).
- Rastergrößen-Angaben an HA und Verhalten außerhalb der Abschnittsansicht (AC-272, AC-286, AC-287).
- Barrierefreiheit: Regionen mit Überschrift, Fokus in sichtbarer Reihenfolge (AC-273 bis AC-275).
- README mit Vorlagen, Rezepten je Grundriss-Klasse und Grenzen (AC-276).

### Ausdrücklich nicht enthalten

- Freie Reihenfolge der Bereiche oder freie Zuordnung zu Spalten. Wer das will, nutzt mehrere Kopien in
  HA-Sections. **[Verbindlich]**
- Geteilter Zustand zwischen Kopien (Raumauswahl, Wartezustand, ausstehende Stärken). **[Verbindlich]**
- Weiteres Aufteilen von „Bedienung“ (Räume, Start, Einstellungen getrennt) oder von „Karte“ (Bild und
  Status getrennt).
- Füllen des Bildes mit Beschnitt, Zoom oder Verschieben im Kartenbild.
- Drehen des Kartenbilds um 90° und automatisches Zuschneiden der Ränder über den heutigen Zuschnitt hinaus
  (ADR 0007). **[Verbindlich, Backlog]**
- Freie Breitenangaben (Pixel/Prozent) für Spalten; feste Spaltenanteile außer 1:1, 3:2, 2:1 (z. B. 1:2).
  Schmale Kartenspalten liefert „Automatisch“ (AC-282).
- Ändern der festen Rasterhöhe durch die Karte selbst (die Höhe stellt der Nutzer im Layout-Dialog der Karte
  in HA ein).
- Unterschiedliche Vorlagen unter 800 px Containerbreite (alles einspaltig, AC-251).
- Änderungen am Zuschnitt-Algorithmus (ADR 0007).
- Animierter Übergang beim Wechsel der Vorlage oder der Spaltenbreite.

## Daten & Schnittstellen

- Keine neuen Entitäten oder Dienste. Alle Bereiche arbeiten mit den heutigen Rollen und Aufrufen.
- Neue Konfigurationsoptionen (Namen legt der architect fest): sichtbare Bereiche, Vorlage, Spaltenanteil,
  „Höhe folgt Breite“, „Höchsthöhe Kartenbild“. Fehlen sie, gelten die Vorgaben aus AC-243.
- Der Bereich „Auftrag“ zeigt Daten, die in HA liegen (Auftrags-Helfer, Saugerzustand, Verlauf). Darum
  funktioniert er auch in einer Kopie ohne „Bedienung“ (AC-271).
- Offline/Verbindungsverlust: unverändert je Bereich.

## Abgrenzung: Was die Karte einstellt und was Home Assistant bestimmt

Quelle: HA-Entwicklerdokumentation, Custom Card, Abschnitt „Sizing in sections view“. **[Festgelegt]**

| Einstellung | Wer bestimmt sie | Wo |
|---|---|---|
| Bereichsschalter, Anordnung, Spaltenanteil (inkl. „Automatisch“), „Höhe folgt Breite“, „Höchsthöhe Kartenbild“ | Karte | Karteneditor bzw. YAML der Karte (AC-248, AC-277) |
| Kartenbreite | HA | Breite der Dashboard-Spalte bzw. der Sections-Spalten; die Karte misst ihre eigene Breite (Containerbreite) und wählt danach ihre Breakpoints |
| Rasterhöhe | HA | Nur Abschnittsansicht, im Layout-Dialog der Karte. Section = 12 Spalten, Zeile 56 px hoch, 8 px Abstand (n Zeilen = 56 n + 8 (n − 1) px). Nur wirksam, wenn die Karte HA eine Zeilenzahl meldet; ohne diese Angabe (oder mit „auto“) ignoriert HA die Zeilen, die Höhe folgt dem Inhalt. Ohne jede Rasterangabe nimmt die Karte 12 Spalten und automatische Höhe |
| Hell/Dunkel | HA | Aktives Theme |

Nur Prüfhilfe im Mock-up `docs/design/mockups/roborock-card/v0.4.2-layout.html`, **nicht** Teil der Karte:
Bildladen, simulierte Fensterhöhe, Bereichsrahmen, Abdeckungs-Kennzahl.

Folgerungen:

- Masonry- und Panel-Ansicht kennen keine Rasterhöhe; dort gilt immer automatische Höhe bzw. „Höhe folgt
  Breite“ (AC-286).
- Die Karte meldet HA Spaltenzahl, Mindestspaltenzahl und Zeilen (AC-272); Spaltenwerte als Vielfache von 3.
- Eine feste Rasterhöhe und damit AC-260 und AC-263 wirken nur, wenn eine Zeilenzahl gesetzt ist (AC-287).

## Akzeptanzkriterien

Neu sind AC-243 bis AC-287. Änderungen an bestehenden AC stehen im Abschnitt „Änderungen gegenüber
bestehenden AC“.

### Gruppe A: Konfiguration und Editor

- **AC-243 [Verbindlich]:** Given eine Konfiguration aus v0.4.1 ohne die neuen Optionen und automatische
  Höhe, When die Karte bei 320 px, 600 px und 1000 px Containerbreite dargestellt wird, Then sind alle vier
  Bereiche sichtbar, die Vorlage ist „Standard“, „Höhe folgt Breite“ ist aus, und Reihenfolge, Lage und Größen
  aller Elemente entsprechen v0.4.1; es erscheint kein Konfigurationsfehler.
- **AC-244 [Verbindlich]:** Given ein Bereich ist in der Konfiguration ausgeblendet, When die Karte
  dargestellt wird, Then erscheinen weder seine Inhalte noch seine Überschrift noch eine Leerfläche an seiner
  Stelle; die übrigen Bereiche rücken nach.
- **AC-245 [Verbindlich, Zuordnung Festgelegt]:** Given die Karte, When Bereiche ein- oder ausgeblendet
  werden, Then gehören die Inhalte fest zu diesen Bereichen:
  - **Karte:** Kopf (Gerätename, Status, Akku, aktueller Raum, Kartenauswahl), Kartenbild, Fortschritt.
  - **Auftrag:** Auftragsliste mit Raumfolge und Endzeit.
  - **Bedienung:** Start/Pause/Stop/Zum Dock, Start-Taste mit Hinweisen, Räume, Einstellungen,
    Stopp-Dialog.
  - **Dock:** Dock-Schalter (AC-232 bis AC-240).
  - Fehler-, Unterbrechungs- und Nicht-verfügbar-Meldungen des Saugers gehören zu keinem Bereich (AC-265).
- **AC-246 [Verbindlich]:** Given eine Konfiguration, in der alle vier Bereiche ausgeblendet sind, When die
  Karte die Konfiguration erhält, Then zeigt sie einen Konfigurationsfehler mit dem Text „Mindestens ein
  Bereich muss sichtbar sein“ und keine Bereiche.
- **AC-247 [Verbindlich]:** Given der Editor mit genau einem sichtbaren Bereich, When der Nutzer versucht,
  diesen abzuwählen, Then ist der Schalter gesperrt und ein Hinweis „Mindestens ein Bereich muss sichtbar
  sein“ ist sichtbar und dem Schalter zugeordnet; mit zwei oder mehr sichtbaren Bereichen ist jeder Schalter
  bedienbar.
- **AC-248 [Verbindlich, Darstellung Festgelegt]:** Given der Editor, When der Nutzer ihn öffnet, Then gibt
  es je Bereich einen Schalter (Karte, Auftrag, Bedienung, Dock), eine Auswahl „Anordnung“ mit „Standard“,
  „Gestapelt“, „Karte links“, „Karte rechts“ (Vorgabe „Standard“) und eine Auswahl „Spaltenanteil“ mit
  „1:1“, „3:2“, „2:1“, „Automatisch“ (Vorgabe „1:1“, erste Zahl = Kartenspalte). Die Auswahl „Spaltenanteil“
  erscheint nur bei „Karte links“ oder „Karte rechts“. Die Felder zur Bildhöhe beschreibt AC-277.
- **AC-249 [Festgelegt]:** Given eine YAML-Konfiguration mit unbekannter Vorlage, unbekanntem Spaltenanteil,
  unbekanntem Bereichsnamen oder einer Höchsthöhe außerhalb von AC-280, When die Karte die Konfiguration
  erhält, Then zeigt sie einen Konfigurationsfehler, der den falschen Wert und die gültigen Werte nennt. Ein
  gültiger Spaltenanteil bei „Standard“ oder „Gestapelt“ und eine Höchsthöhe bei ausgeschalteter Option
  „Höhe folgt Breite“ sind kein Fehler und bleiben ohne Wirkung.
- **AC-250 [Festgelegt]:** Given die Kartenvorschau im Editor, When der Nutzer Sichtbarkeit, Vorlage,
  Spaltenanteil, „Höhe folgt Breite“ oder „Höchsthöhe Kartenbild“ ändert, Then zeigt die Vorschau das neue
  Layout ohne Neuladen der Seite.
- **AC-277 [Verbindlich, Darstellung Festgelegt]:** Given der Editor, When der Nutzer ihn öffnet, Then gibt
  es einen Schalter „Höhe folgt Breite“ (Vorgabe aus) mit der Erklärung „Das Kartenbild wird so hoch, wie
  sein Seitenverhältnis bei der verfügbaren Breite braucht“. Nur bei eingeschaltetem Schalter erscheint das
  optionale Zahlenfeld „Höchsthöhe Kartenbild“ in px (leer = keine Grenze).
- **AC-280 [Festgelegt]:** Given das Feld „Höchsthöhe Kartenbild“, When der Nutzer einen Wert einträgt, Then
  sind ganze Zahlen von 120 bis 4000 gültig; andere Werte zeigt der Editor am Feld als Fehler mit dem
  gültigen Bereich an, und die Karte übernimmt sie nicht.
- **AC-284 [Festgelegt]:** Given der Editor mit der Vorlage „Gestapelt“ oder „Standard“, When der Nutzer sie
  auswählt, Then erscheint der Hinweis „Bei fester Höhe im Raster erhält das Kartenbild nur die Resthöhe.
  Für ein großes Kartenbild ‚Karte links‘ oder ‚Karte rechts‘ wählen oder ‚Höhe folgt Breite‘ mit
  automatischer Höhe nutzen.“; bei „Karte links“ und „Karte rechts“ erscheint er nicht.

### Gruppe B: Vorlagen und Breakpoints

- **AC-251 [Verbindlich]:** Given eine beliebige Vorlage und eine Containerbreite unter 800 px, When die
  Karte dargestellt wird, Then stehen die sichtbaren Bereiche einspaltig in der Reihenfolge Karte, Auftrag,
  Bedienung, Dock; bei „Standard“ ohne „Höhe folgt Breite“ ist die Darstellung identisch mit v0.4.1.
- **AC-252 [Verbindlich]:** Given die Vorlage „Standard“ und eine Containerbreite ab 800 px, When alle
  Bereiche sichtbar sind, Then entspricht die Anordnung v0.4.1 (Kartenbild oben über die volle Breite, Kopf
  und Fortschritt links, Bedienung rechts, Dock wie in v0.4.1). Sind Bereiche ausgeblendet, gilt AC-244.
- **AC-253 [Festgelegt]:** Given die Vorlage „Gestapelt“ und eine Containerbreite ab 800 px, When die Karte
  dargestellt wird, Then stehen die sichtbaren Bereiche einspaltig in der Reihenfolge Karte, Auftrag,
  Bedienung, Dock, und die Bildfläche nutzt die volle Breite.
- **AC-254 [Verbindlich, Reihenfolge Festgelegt]:** Given die Vorlage „Karte links“, eine Containerbreite ab
  800 px, „Karte“ und mindestens ein weiterer Bereich sichtbar, When die Karte dargestellt wird, Then steht der
  Bereich „Karte“ in der linken Spalte, und die übrigen sichtbaren Bereiche stehen in der rechten Spalte
  untereinander in der Reihenfolge Auftrag, Bedienung, Dock.
- **AC-255 [Verbindlich]:** Given die Vorlage „Karte rechts“, Then gilt AC-254 gespiegelt (Karte rechts,
  übrige Bereiche links).
- **AC-256 [Festgelegt]:** Given „Karte links“ oder „Karte rechts“ ab 800 px, When „Karte“ ausgeblendet ist
  oder nur „Karte“ sichtbar ist, Then ist die Darstellung einspaltig wie bei „Gestapelt“ (AC-253), ohne leere
  Spalte.
- **AC-257 [Verbindlich]:** Given „Karte links“ oder „Karte rechts“ ab 800 px mit zwei Spalten (AC-254),
  When der Spaltenanteil 1:1, 3:2 oder 2:1 eingestellt ist, Then stehen die Breiten von Kartenspalte und
  Nachbarspalte (ohne Abstand dazwischen) in diesem Verhältnis, mit höchstens 2 % Abweichung.
- **AC-282 [Verbindlich, Grenzen Festgelegt]:** Given „Karte links“ oder „Karte rechts“ ab 800 px mit zwei
  Spalten und Spaltenanteil „Automatisch“, When die Karte dargestellt wird, Then ist die Kartenspalte so breit,
  dass eine Bildfläche mit der Referenzhöhe das Verhältnis r des Ausschnitts hat (Breite = r × Referenzhöhe),
  begrenzt auf mindestens 1/3 und höchstens 2/3 der Breite beider Spalten ohne Abstand. Die Bildfläche ist so
  hoch wie die Referenzhöhe; „Höhe folgt Breite“ wirkt in diesem Fall nicht. Ohne angezeigten Ausschnitt (Laden,
  Leer-, Fehlerzustand) gilt 1:1.
- **AC-283 [Verbindlich, Stabilität Festgelegt]:** Given Spaltenanteil „Automatisch“, When das Kartenbild
  angezeigt wird, Then bestimmt die Karte die Spaltenbreite nur neu bei der ersten Darstellung eines
  Ausschnitts, bei einem Kartenwechsel, bei einer Änderung des Ausschnitts über der Schwelle aus AC-98, bei
  geänderter Containerbreite oder geänderter fester Rasterhöhe; Auf- und Zuklappen der Einstellungen, Laden der
  Räume, Meldungen oder Laufzustände ändern die Spaltenbreite nicht. Liegt der Wert aus AC-282 innerhalb der
  Grenzen, beträgt die Abdeckung mindestens 95 %.

### Gruppe C: Kartenbild und Größen

- **AC-258 [Verbindlich]:** Given eine beliebige Vorlage, Höhenart und Bildfläche, When ein Ausschnitt
  angezeigt wird, Then erscheint er vollständig, unverzerrt und zentriert in der Bildfläche (Einpassen,
  kein Beschnitt).
- **AC-259 [Verbindlich, Höchsthöhe der neuen Vorlagen Festgelegt]:** Given automatische Höhe, „Höhe folgt
  Breite“ aus und ein fester Spaltenanteil, When die Bildfläche bemessen wird, Then nutzt sie die volle Breite
  ihrer Spalte und hat das Verhältnis des Ausschnitts nach AC-94 (begrenzt auf 1/2 bis 2/1); ihre Höhe ist
  begrenzt bei „Standard“ nach AC-95 (unter 800 px 60 % der sichtbaren Fensterhöhe, ab 800 px 360 px), bei
  „Gestapelt“, „Karte links“ und „Karte rechts“ bei jeder Breite auf 60 % der sichtbaren Fensterhöhe.
- **AC-260 [Verbindlich, Grenzen Festgelegt]:** Given eine feste Rasterhöhe und eine beliebige Vorlage, When
  die Karte dargestellt wird, Then nimmt die Bildfläche die ganze Höhe ein, die in ihrer Spalte nach den
  übrigen Elementen bleibt. Dabei gelten weder die Höchsthöhen aus AC-259 und AC-279 noch die
  Verhältnisgrenzen aus AC-94, der Ausschnitt ist nach AC-258 eingepasst; die feste Rasterhöhe hat Vorrang vor
  „Höhe folgt Breite“. Die Bildfläche ist mindestens 120 px hoch. Alle Inhalte der übrigen Bereiche bleiben
  erreichbar und bedienbar (keine abgeschnittenen Tasten), auch wenn sie mehr Platz brauchen als die feste
  Höhe bietet.
- **AC-261 [Festgelegt, Grundriss quer]:** Given Fensterhöhe 900 px und automatische Höhe ohne „Höhe folgt
  Breite“, When ein Ausschnitt mit r = 2/1 bei „Gestapelt“ und 1000 px Containerbreite oder ein Ausschnitt mit
  r = 3/2 bei „Karte links“, Spaltenanteil 2:1 und 1000 px Containerbreite angezeigt wird, Then beträgt die
  Abdeckung mindestens 90 %.
- **AC-262 [Festgelegt, Grundriss quadratisch]:** Given Fensterhöhe 900 px und automatische Höhe ohne „Höhe
  folgt Breite“, When ein Ausschnitt mit r = 1 bei „Karte links“, Spaltenanteil 1:1 und 1000 px
  Containerbreite oder bei „Standard“ und 600 px Containerbreite angezeigt wird, Then beträgt die Abdeckung
  mindestens 90 %.
- **AC-263 [Festgelegt, Grundriss hochkant, feste Höhe]:** Given eine Kopie, die nur „Karte“ zeigt, mit
  480 px Containerbreite und einer festen Rasterhöhe, bei der die Bildfläche nach AC-260 900 px hoch ist, When
  ein Ausschnitt mit r = 1/2 angezeigt wird, Then ist der Ausschnitt 900 px hoch und die Abdeckung beträgt
  mindestens 90 %. Bei r = 1/3 und einer Bildflächenhöhe von 1400 px beträgt die Abdeckung ebenfalls
  mindestens 90 % (keine Verhältnisgrenze bei fester Rasterhöhe).
- **AC-264 [Festgelegt]:** Given „Karte links“ oder „Karte rechts“ ab 800 px mit festem Spaltenanteil, When der
  Nutzer die Karte wechselt oder sich das Verhältnis des Ausschnitts ändert, Then ändern sich die
  Spaltenbreiten nicht; nur die Höhe der Bildfläche passt sich nach AC-259, AC-260 bzw. AC-278 an. Für
  „Automatisch“ gilt AC-283.
- **AC-278 [Verbindlich]:** Given automatische Höhe, „Höhe folgt Breite“ an und keine Höchsthöhe, When die
  Bildfläche in einer beliebigen Vorlage bemessen wird (bei „Karte links“/„Karte rechts“ mit festem
  Spaltenanteil), Then nutzt sie die volle Breite ihrer Spalte und ist so hoch, dass sie genau das Verhältnis r
  des Ausschnitts hat; die Höchsthöhen 360 px und 60 % der Fensterhöhe sowie die Verhältnisgrenzen 1/2 bis 2/1
  gelten nicht. Die Abdeckung beträgt 100 % (Toleranz 1 %).
- **AC-279 [Verbindlich]:** Given automatische Höhe, „Höhe folgt Breite“ an und eine Höchsthöhe h, When die
  Bildfläche nach AC-278 höher als h wäre, Then ist sie h hoch, der Ausschnitt ist nach AC-258 eingepasst, und
  die Bildfläche behält die volle Spaltenbreite.
- **AC-281 [Verbindlich, Grundriss hochkant, automatische Höhe]:** Given automatische Höhe, „Höhe folgt
  Breite“ an ohne Höchsthöhe, „Karte links“, Spaltenanteil 1:1, 1000 px Containerbreite und Fensterhöhe
  900 px, When ein Ausschnitt mit r = 1/2 angezeigt wird, Then ist die Bildfläche doppelt so hoch wie breit
  (auch höher als 60 % der Fensterhöhe) und die Abdeckung beträgt mindestens 99 %; die Seite lässt sich bis
  zum unteren Ende der Karte scrollen.
- **AC-285 [Festgelegt]:** Given „Höhe folgt Breite“ an, When kein Ausschnitt angezeigt wird (Laden, kein
  Bild, Fehler, nicht verfügbar), Then behält die Bildfläche die Größe nach AC-259 mit dem Standardverhältnis;
  beim ersten Ausschnitt wechselt sie ohne Animation auf die Größe nach AC-278/AC-279.
- **AC-286 [Festgelegt]:** Given die Karte in einer Masonry- oder Panel-Ansicht (keine Rasterhöhe), When sie
  dargestellt wird, Then gilt immer automatische Höhe: Die Bildfläche folgt AC-259, mit „Höhe folgt Breite“
  AC-278/AC-279, bei Spaltenanteil „Automatisch“ AC-282 mit der Referenzhöhe für automatische Höhe; AC-260
  greift nicht, es erscheint kein Konfigurationsfehler, und Breakpoints richten sich nach der Containerbreite.
- **AC-287 [Festgelegt]:** Given die Abschnittsansicht, When der Nutzer im Layout-Dialog der Karte eine Höhe
  von n Zeilen einstellt, Then ist die Karte 56 n + 8 (n − 1) px hoch (z. B. n = 8 → 504 px) und die Bildfläche
  folgt AC-260; When keine Zeilenzahl gesetzt ist (Höhe automatisch), Then gilt automatische Höhe
  (AC-259, AC-278 bis AC-282) und die Karte wächst mit ihrem Inhalt.

### Gruppe D: Kopien mit einzelnen Bereichen

- **AC-265 [Verbindlich, Lage Festgelegt]:** Given eine Fehler-, Unterbrechungs- oder Nicht-verfügbar-Meldung
  des Saugers, When die Kopie „Karte“ zeigt, Then erscheint die Meldung genau einmal an der Stelle wie in
  v0.4.1; When die Kopie „Karte“ nicht, aber „Bedienung“ zeigt, Then erscheint sie genau einmal direkt über
  der Bedienung; When die Kopie weder „Karte“ noch „Bedienung“ zeigt, Then erscheint sie nicht.
- **AC-266 [Verbindlich]:** Given eine Kopie ohne „Bedienung“, When der Sauger einen Zustand hat, in dem
  v0.4.1 den Stopp-Dialog anbietet, Then öffnet diese Kopie keinen Stopp-Dialog; eine Kopie mit „Bedienung“
  verhält sich wie in v0.4.1.
- **AC-267 [Festgelegt]:** Given eine Kopie ohne „Karte“, When sie dargestellt wird oder sich das Kartenbild
  in HA ändert, Then lädt sie das Kartenbild nicht.
- **AC-268 [Festgelegt]:** Given eine Kopie, deren sichtbare Bereiche alle nichts zeigen können (z. B. nur
  „Dock“, aber keine Dock-Entität gefunden oder eingetragen), When sie dargestellt wird, Then zeigt sie einen
  Leerzustand mit dem Namen des Bereichs und dem Hinweis, die Entitäten im Editor zu prüfen, statt einer leeren
  Karte.
- **AC-269 [Festgelegt]:** Given eine Kopie mit einzelnen Bereichen, When der Sauger lädt oder nicht verfügbar
  ist, Then zeigt jeder sichtbare Bereich seinen Lade- bzw. Nicht-verfügbar-Zustand wie in v0.4.1, und
  Platzhalter erscheinen nur für sichtbare Bereiche.
- **AC-270 [Verbindlich]:** Given zwei Kopien, die beide „Bedienung“ zeigen, When der Nutzer in Kopie A Räume
  auswählt oder einen Start auslöst, Then zeigt Kopie B weder die Auswahl noch den Wartezustand von A; die
  Schalt- und Statusanzeigen beider Kopien folgen dem Zustand in HA.
- **AC-271 [Festgelegt]:** Given Kopie A zeigt nur „Bedienung“, Kopie B nur „Auftrag“, When in A ein Lauf mit
  ausgewählten Räumen gestartet wird, Then zeigt B den Auftrag mit denselben Räumen, sobald HA die Daten meldet,
  ohne Neuladen.
- **AC-272 [Verbindlich, Werte Festgelegt]:** Given ein Abschnitts-Raster, When HA die Rastergrößen der Karte
  abfragt (`getGridOptions`), Then meldet die Karte Spaltenzahl 12, Zeilen „automatisch“ als Vorgabe (die
  Karte wächst mit ihrem Inhalt) und Mindestspaltenzahl 6, wenn „Karte“ oder „Bedienung“ sichtbar ist, sonst
  3; alle Spaltenangaben sind Vielfache von 3. Die Angabe zu den Zeilen ist so gewählt, dass der Nutzer im
  Layout-Dialog trotzdem eine feste Zeilenzahl einstellen kann (AC-287).

### Gruppe E: Barrierefreiheit und Darstellung

- **AC-273 [Verbindlich]:** Given ein sichtbarer Bereich, When ein Screenreader die Karte liest, Then ist der
  Bereich eine eigene Region mit dem Namen „Karte“, „Auftrag“, „Bedienung“ bzw. „Dock“ und beginnt mit einer
  Überschrift. Wo v0.4.1 keine sichtbare Überschrift zeigt, ist sie nur für Screenreader vorhanden, damit
  „Standard“ optisch unverändert bleibt (AC-243).
- **AC-274 [Verbindlich, Regel Festgelegt]:** Given „Gestapelt“, „Karte links“ oder „Karte rechts“, When der
  Nutzer mit Tab navigiert, Then folgt der Fokus der sichtbaren Reihenfolge: Spalte für Spalte von links nach
  rechts, innerhalb einer Spalte von oben nach unten; einspaltig von oben nach unten. Bei „Standard“ bleibt die
  Fokusreihenfolge wie in v0.4.1.
- **AC-275 [Festgelegt]:** Given jede Vorlage mit allen Bereichen und mit einzelnen Bereichen, When sie in Hell
  und Dunkel bei 320 px, 600 px, 800 px und 1000 px Containerbreite dargestellt wird, Then gibt es keine
  Überlappung, keinen horizontalen Bildlauf, keine abgeschnittenen Bedienelemente; Touch-Ziele bleiben
  mindestens 44 px, Kontraste unverändert; der Wechsel der Vorlage und der Spaltenbreite erfolgt ohne Animation.
- **AC-276:** Given die Version v0.4.2 wird veröffentlicht, When ein Nutzer `cards/roborock/README.md` liest,
  Then findet er die Bereiche und ihre Inhalte, die vier Vorlagen mit Spaltenanteilen einschließlich
  „Automatisch“, die Option „Höhe folgt Breite“ mit „Höchsthöhe Kartenbild“, je ein Rezept für Grundrisse
  hochkant (z. B. „Karte links“ mit „Höhe folgt Breite“ oder feste Rasterhöhe), quer und quadratisch, die
  Empfehlung, feste Rasterhöhe nur mit „Karte links“/„Karte rechts“ zu nutzen, ein Beispiel mit zwei Kopien in
  einem Abschnitt sowie die Grenze „Kopien teilen weder Raumauswahl noch Wartezustand“.

## Änderungen gegenüber bestehenden AC

| Art | AC | Änderung |
|---|---|---|
| Präzisiert | AC-21 | Standard- und Mindestgrößen nach AC-272. |
| Präzisiert | AC-94 | Gilt bei automatischer Höhe ohne „Höhe folgt Breite“; bei fester Rasterhöhe gilt AC-260, mit „Höhe folgt Breite“ AC-278/AC-279, bei „Automatisch“ AC-282 (jeweils keine Verhältnisgrenzen). „Volle verfügbare Breite“ heißt bei zweispaltigen Vorlagen: volle Breite der Kartenspalte. |
| Präzisiert | AC-95 | Gilt für „Standard“ bei automatischer Höhe ohne „Höhe folgt Breite“; neue Vorlagen nach AC-259, feste Rasterhöhe nach AC-260, „Höhe folgt Breite“ nach AC-278/AC-279. |
| Präzisiert | AC-22 | Fokusreihenfolge der neuen Vorlagen nach AC-274. |
| Präzisiert | AC-232 bis AC-240 | Der Bereich „Dock“ ist ein- und ausblendbar; seine Lage folgt der Vorlage. |
| Neu | AC-243 bis AC-287 | Siehe oben. |

## Randfälle & Fehlerverhalten

- Alle Bereiche ausgeblendet: Konfigurationsfehler (AC-246); im Editor nicht erreichbar (AC-247).
- Unbekannte Werte in YAML, Höchsthöhe außerhalb 120 bis 4000: Konfigurationsfehler mit gültigen Werten
  (AC-249, AC-280).
- Spaltenanteil ohne zweispaltige Vorlage, Höchsthöhe ohne „Höhe folgt Breite“: ohne Wirkung, kein Fehler
  (AC-249).
- Zweispaltige Vorlage ohne „Karte“ oder nur mit „Karte“: einspaltig (AC-256).
- Feste Rasterhöhe zu klein: Bildfläche mindestens 120 px, übrige Inhalte bleiben erreichbar (AC-260).
- Feste Rasterhöhe bei „Gestapelt“/„Standard“: Bild erhält nur die Resthöhe; Hinweis im Editor (AC-284).
- Masonry- oder Panel-Ansicht: keine Rasterhöhe, immer automatische Höhe bzw. „Höhe folgt Breite“ (AC-286).
- „Automatisch“ bei sehr hohem oder sehr flachem Grundriss: Spaltenbreite an der Grenze 1/3 bzw. 2/3,
  Ausschnitt eingepasst (AC-282); ohne Ausschnitt 1:1.
- „Höhe folgt Breite“ ohne Höchsthöhe bei sehr schmalen Grundrissen: Bildfläche kann höher als das Fenster
  werden; die Karte bleibt scrollbar (AC-281). Abhilfe: Höchsthöhe setzen (AC-279).
- Kein Kartenbild, Bild nicht verfügbar oder Ladefehler: Leer- und Fehlerzustände wie bisher (AC-27), in der
  Bildfläche nach AC-259/AC-260/AC-285; Leer- und Fehlerzustände behalten das Standardverhältnis (ADR 0007).
- Kopie mit Bereichen ohne darstellbaren Inhalt: Leerzustand (AC-268).
- Zwei Kopien mit „Bedienung“: unabhängig (AC-270), im README dokumentiert (AC-276).
- Sauger nicht verfügbar oder lädt: je sichtbarem Bereich wie bisher (AC-269); Meldung nach AC-265.

## Nicht-funktionale Anforderungen

- **Performance:** Ausgeblendete Bereiche erzeugen keine Darstellungsarbeit; ohne „Karte“ kein Bildabruf
  (AC-267). Mehrere Kopien dürfen sich nicht gegenseitig verlangsamen. „Automatisch“ darf kein wiederholtes
  Hin- und Herspringen der Spaltenbreite erzeugen (AC-283).
- **Rückwärtskompatibilität:** v0.4.1-Konfigurationen ohne Änderung (AC-243).
- **Barrierefreiheit:** AC-273 bis AC-275; `prefers-reduced-motion` beachtet.
- **Wartbarkeit:** Die Zuordnung Inhalt → Bereich ist an einer Stelle definiert; neue Vorlagen sollen ohne
  Änderung der Bereichsinhalte möglich sein.
- **Datenschutz:** unverändert (keine neuen Daten).

## UI-Anforderungen

- Theme-konform, Designleitfaden und ADR 0002; Bereiche als ruhige Gruppen, keine zusätzlichen Rahmen um
  jeden Bereich, wenn „Standard“ heute keine zeigt.
- Leerzustand (AC-268) und Konfigurationsfehler (AC-246, AC-249) in verständlicher Sprache.
- Editor: Schalter für Bereiche als gruppierte Liste, darunter „Anordnung“, „Spaltenanteil“, „Höhe folgt
  Breite“ mit „Höchsthöhe Kartenbild“; gesperrter Schalter mit Hinweis (AC-247), Hinweis zur festen
  Rasterhöhe (AC-284). Der ui-designer liefert eine Vorgabe vor der Umsetzung (Vorlagen bei 800 px und
  1000 px, Hell/Dunkel, Hochkant-Rezepte).
- Das Mock-up `docs/design/mockups/roborock-card/v0.4.2-layout.html` wird später um „Höhe folgt Breite“,
  „Höchsthöhe Kartenbild“ und Spaltenanteil „Automatisch“ erweitert (nicht Teil dieses Discover-Schritts).

## Offene Punkte / Annahmen

Entscheidungen des Nutzers (2026-12-27):

- **[Verbindlich]** Feste Vorlagen statt freier Reihenfolge; Bereiche Karte, Auftrag, Bedienung, Dock
  ein- und ausblendbar; Kopf gehört zu „Karte“; Meldungen in jeder Kopie mit „Karte“ oder „Bedienung“;
  Stopp-Dialog zu „Bedienung“; einspaltig unter 800 px; kein geteilter Zustand, Grenze im README;
  Standard = heutiges Layout; Konfigurationsfehler, wenn alle Bereiche aus sind; letzter Bereich im Editor
  nicht abwählbar; Regionen mit Überschrift; Fokus in sichtbarer Reihenfolge; Mindestbreite je Bereichen.
- **[Verbindlich]** Kartenbild eingepasst (unverzerrt, vollständig); Höhe automatisch wie heute, bei fester
  Rasterhöhe füllt das Bild die verbleibende Höhe; Spaltenanteile 1:1, 3:2, 2:1, Vorgabe 1:1.
- **[Verbindlich]** Ziel: Grundrisse hochkant, quer und quadratisch gut darstellbar, ohne große ungenutzte
  Ränder. Eine feste Messgrenze hat der Nutzer nicht vorgegeben.
- **[Verbindlich, nach Test des Mock-ups]** „Karte links“ mit fester Rasterhöhe und 3:2 erfüllt Hochformat
  (99 % Abdeckung). Zusätzlich: (A) „Höhe folgt Breite“ bei automatischer Höhe ohne 360-px-/60-%-Grenze und
  ohne Klammer 1/2 bis 2/1, begrenzt nur durch „Höchsthöhe Kartenbild“; (B) Spaltenanteil „Automatisch“ mit
  Ober- und Untergrenze. 90°-Drehen und automatisches Zuschneiden der Ränder kommen ins Backlog.

Präzisierungen und Annahmen:

- **[Annahme – Nutzer bestätigt?] Grenzwert 90 % Abdeckung** für die Referenz-AC mit festen Anteilen
  (AC-261 bis AC-263), 95 % für „Automatisch“ innerhalb der Grenzen (AC-283), 99 % für „Höhe folgt Breite“
  (AC-281). Begründung: Bei 90 % bleiben z. B. bei 1000 px Breite höchstens 50 px Leerfläche je Seite; mit den
  neuen Optionen ist eine nahezu vollständige Abdeckung erreichbar. Referenzumgebung: Fensterhöhe 900 px.
- **[Annahme – Nutzer bestätigt?] „Standard“ passt sich bei fester Rasterhöhe mit an** (AC-260 gilt für alle
  Vorlagen). Begründung: Bei automatischer Höhe (Vorgabe) ändert sich nichts (AC-243); wer heute eine feste
  Höhe eingestellt hat, sah bisher ein nicht angepasstes Bild (Lücke aus ADR 0007). Weil das Bild bei
  einspaltigen Vorlagen nur die Resthöhe erhält, empfiehlt der Editor dort keine feste Rasterhöhe (AC-284).
  Ausgrauen ist nicht möglich, da die Rasterhöhe im Layout-Dialog der Karte von HA (nur Abschnittsansicht)
  eingestellt wird, nicht im Karteneditor.
- **[Annahme – Nutzer bestätigt?] Hochkant-Grundrisse:** gelöst durch „Höhe folgt Breite“ (automatische Höhe,
  AC-281), Spaltenanteil „Automatisch“ (AC-282) oder feste Rasterhöhe (AC-263). Ein fester Anteil „1:2“
  entfällt damit (ersetzt die frühere Annahme „nur über feste Rasterhöhe“).
- **[Annahme – Nutzer bestätigt?] Vorgabe „Höhe folgt Breite“ = aus**, damit „Standard“ und alle bestehenden
  Konfigurationen wie v0.4.1 bleiben (AC-243). Die Höchsthöhe ist nur bei eingeschalteter Option wirksam,
  leer bedeutet keine Grenze; gültig 120 bis 4000 px (Untergrenze = Mindesthöhe aus AC-260, Obergrenze schützt
  vor Tippfehlern). Alternative: nur ein Feld „Höchsthöhe“, dessen Eintrag die Option einschaltet (verworfen,
  weil „ohne Grenze“ dann nicht ausdrückbar wäre).
- **[Annahme – Nutzer bestätigt?] Grenzen für „Automatisch“:** Kartenspalte 1/3 bis 2/3 der Breite beider
  Spalten; Neuberechnung nur bei den Ereignissen aus AC-283, damit die Spalten beim Bedienen (Einstellungen
  aufklappen, Räume laden) nicht springen. Folge: Ändert sich die Höhe der Nachbarspalte später stark, kann
  Leerfläche entstehen, bis eines dieser Ereignisse eintritt. Bei „Automatisch“ ist „Höhe folgt Breite“ ohne
  Wirkung, weil die Höhe von der Nachbarspalte kommt.
- **[Annahme – Nutzer bestätigt?] Masonry- und Panel-Ansicht (AC-286):** Dort gibt es keine Rasterhöhe; die
  Karte verhält sich wie bei automatischer Höhe. Wer in diesen Ansichten ein großes Kartenbild will, nutzt
  „Höhe folgt Breite“. Ob die Panel-Ansicht der Karte eine feste Höhe (z. B. Fensterhöhe) vorgibt, prüft der
  architect; die Spec setzt automatische Höhe voraus.
- **[Vorschlag, architect] Zielkonflikt Zeilenangabe (AC-272, AC-287):** Laut HA-Dokumentation ist eine Karte
  mit Zeilen „auto“ (Vorgabe) so hoch wie ihr Inhalt und in der Höhe **nicht** verstellbar; ohne gemeldete
  Zeilen ignoriert HA die Zeilen. Eine feste Zahl als Vorgabe würde dagegen AC-243 (automatische Höhe wie
  v0.4.1) brechen. Der architect klärt gegen HA-Core/-Frontend, wie automatische Höhe als Vorgabe und eine vom
  Nutzer eingestellte feste Zeilenzahl zusammen möglich sind (z. B. Angabe der Zeilen in der Kartenkonfiguration
  durch HA, Mindest-/Höchstzeilen). Ist beides nicht gleichzeitig möglich, kommt die Entscheidung an den
  Nutzer zurück (Vorgabe automatisch ohne feste Rasterhöhe oder feste Vorgabehöhe).
- **[Festgelegt]** Neue Vorlagen begrenzen die automatische Höhe ohne „Höhe folgt Breite“ auf 60 % der
  Fensterhöhe statt 360 px (AC-259). Verhältnisgrenzen 1/2 bis 2/1 bleiben in diesem Fall unverändert.
- **[Festgelegt]** Reihenfolge der Bereiche in allen Vorlagen Karte, Auftrag, Bedienung, Dock (die Frage
  „Auftrag über oder unter der Bedienung“ aus v0.4.0 entfällt mit den festen Vorlagen).
- **[Festgelegt]** Lage der Meldungen ohne „Karte“ direkt über der Bedienung (AC-265); Leerzustand nach
  AC-268; Mindesthöhe der Bildfläche 120 px; Wortlaut der Editor-Hinweise (AC-247, AC-277, AC-284).
- **[Vorschlag, architect]** Prüfen, wie HA eine feste Rasterhöhe an die Karte gibt und was bei Inhalten
  größer als die feste Höhe geschieht (Karte wächst oder Bildlauf innerhalb der Karte), damit AC-260
  „alle Inhalte erreichbar“ erfüllt ist. Ebenso, ob AC-271 mit den heutigen Daten im Auftrags-Helfer ohne
  Zustand der startenden Kopie gilt, und wie die Referenzhöhe für „Automatisch“ ohne Rückkopplung
  (Spaltenbreite ändert Höhe der Nachbarspalte) gemessen wird.
- **[Vorschlag, architect]** Erweiterungspunkt Start-Koordinator (ADR 0006, X-1 C) wird nicht benötigt, da
  kein geteilter Zustand verlangt ist; die Größe von `roborock-card.ts` (ADR 0006, Risiko 5) beim Aufteilen in
  Bereiche berücksichtigen.

## Backlog (nicht v0.4.2)

- Kartenbild um 90° drehen (z. B. Hochformat-Grundriss quer darstellen). **[Verbindlich, Nutzer 2026-12-27]**
- Automatisches Zuschneiden der Ränder über den heutigen Zuschnitt (ADR 0007) hinaus.
  **[Verbindlich, Nutzer 2026-12-27]**
- Mock-up `v0.4.2-layout.html` um die neuen Optionen erweitern (vor dem UI-Schritt).
