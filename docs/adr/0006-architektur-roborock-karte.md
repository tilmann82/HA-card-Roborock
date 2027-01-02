# ADR 0006: Architektur der Roborock-Karte (Struktur, Erkennung, Auftrags-Helfer, Spikes, Layout, Tests)

- **Status:** Akzeptiert
- **Datum:** 2026-12-20
- **Spec:** docs/specs/roborock-card.md
- **Design:** docs/design/roborock-card-ui.md (Mock-ups unter docs/design/mockups/roborock-card/)
- **Bezug:** ADR 0003 (HA-E2E-Layer), ADR 0004 (Stack, HACS), ADR 0005 (Designsprache)

## Kontext

Die Spec beschreibt eine einzige Karte für Roborock-Geräte der Core-Integration, ausgeliefert in fünf
Releases (v0.1 bis v0.5). Diese Anforderungen treiben die Architektur:

- **Automatische Erkennung** aller Rollen ausgehend von der Vacuum-Entität, jede Rolle im Editor
  überschreibbar (AC-6 bis AC-8). Das Dock ist ein eigenes Gerät.
- **Bedienelemente nach Fähigkeiten** (`supported_features`, Optionslisten), nie fest verdrahtet
  (AC-11 bis AC-13, AC-44 bis AC-48).
- **Geteilter Reinigungsauftrag** über einen optionalen `input_text`-Helfer, geräteübergreifend gleich
  dargestellt (AC-62 bis AC-87). Ohne Helfer gilt ein Rückfall aus dem Verlauf von „Aktueller Raum“.
- **Spike-Gates** G-1 bis G-3 klären Plattformverhalten, das nur am echten Gerät prüfbar ist.
- **Responsives Layout nach Containerbreite** mit vier Größenklassen (Design: < 320, 320–479,
  480–799, ≥ 800 px) und Größenangaben für das Abschnitts-Raster (AC-20, AC-21, AC-84, AC-85).
- **Wartbarkeit:** Jede Release-Stufe ist einzeln testbar, gegen ein simuliertes HA ohne echte Tokens.
- **Stack (ADR 0004):** Lit, TypeScript strict, Vite, Vitest, Biome; neue Abhängigkeiten nur mit
  Begründung; genau eine Karte unter `cards/`.

### Geprüfte Plattformfakten (Quellcode HA Core und Frontend, Stand `dev`, 2026-12-20)

| Fakt | Quelle | Folge |
|---|---|---|
| `roborock.get_maps` ist mit `SupportsResponse.ONLY` registriert. V1 liefert `{"maps": [{flag, name, rooms: {segment_id: name}}]}`. | `roborock/services.py`, `roborock/vacuum.py` | Räume per Service-Aufruf mit Antwort. |
| `app_segment_clean` erwartet `params: [{segments: [...], repeat: 1–3}]`. | HA-Doku Roborock | Format für AC-38. |
| `vacuum/get_segments` (Websocket) ist **admin-only** und verlangt `CLEAN_AREA`. | `vacuum/websocket.py` | Taugt nicht als allgemeine Raumquelle. |
| Das Frontend-Objekt `hass` hat `entities` (mit `device_id`, `platform`, `translation_key`) und `devices` (Typ mit `identifiers`, `via_device_id`, `name`). | Frontend `types.ts`, `entity_registry.ts`, `device_registry.ts` | Erkennung ohne eigenen Websocket-Aufruf. |
| `hass.callService(domain, service, data, target, notifyOnError, returnResponse)` liefert `{context, response}`. | Frontend `types.ts` | `get_maps` aus der Karte aufrufbar. |
| Dock-Gerät: Identifier `(roborock, "<duid>_dock")`, Name `"<Gerätename> Dock"`, **kein `via_device`**. Vacuum-Gerät: Identifier `(roborock, "<duid>")`. | `roborock/coordinator.py`, `roborock/models.py` | Die Zuordnung zum Dock läuft über den Identifier. |
| Translation-Keys (V1): Sensoren `status`, `vacuum_error`, `clean_percent`, `current_room`, `dock_error`, `*_time_left`, `cleaning_time`, `total_cleaning_*`; Akku ohne Key, nur `device_class: battery`. Selects: `selected_map`, `cleaning_mode`, `mop_mode`, `mop_intensity`. Q7 nutzt `q7_status`. | `roborock/sensor.py`, `roborock/select.py` | Rollen per `translation_key`. |
| V1 legt **je Karte eine Image-Entität** an, ohne `translation_key`; ihr Name ist der Kartenname bzw. `Map <flag>`. Die Optionen des Selects „Ausgewählte Karte“ sind ebenfalls Kartennamen. | `roborock/image.py`, `roborock/select.py` | Bild und Karte lassen sich nur über den Namen zuordnen. |
| `input_text`: Vorgabe `max = 100`, Obergrenze 255. `set_value` mit unzulässiger Länge **wirft keinen Fehler**, sondern loggt nur eine Warnung und lässt den Wert unverändert. | `input_text/__init__.py`, `input_text/entity.py` | Die Karte muss die Länge vor dem Schreiben selbst prüfen. |
| Verlauf: Websocket `history/history_during_period` mit `entity_ids`, `start_time`, `minimal_response`, `no_attributes`; komprimierte Schlüssel `s`, `lc`, `lu`. | Frontend `data/history.ts` | Eine Abfrage je Lauf. |
| `getGridOptions()`: `columns`, `rows`, `min_columns`, `max_columns`, `min_rows`, `max_rows`; 12-Spalten-Raster. | contributors.home-assistant.io, Custom Card | Größenangaben für AC-21. |
| `getConfigForm()` wird vom Karteneditor genutzt, wenn **kein** `getConfigElement()` existiert. Selektoren erlauben `filter: [{integration, domain}]`. | Community-Belege (Issues und PRs, siehe Quellen); nicht in der offiziellen Doku gefunden | Formular-Editor ohne eigenes Element. |

### Ungeprüfte Annahmen (ausdrücklich offen)

- **U-1:** `hass.devices[...].identifiers` ist auch für **Nicht-Admin-Nutzer** befüllt. Der Typ sagt ja,
  der Zugriff wurde nicht geprüft. Prüfung: Spike G-1f.
  **Ergebnis G-1f (2026-12-22):** `identifiers` = `[["roborock","<id>"]]` im Frontend verfügbar, der
  Geräte-Lookup funktioniert. Ob der Test als Nicht-Admin lief, ist unbekannt (Nutzer, 2026-12-22).
  Der Namens-Rückfall für das Dock bleibt deshalb vorerst bestehen. **Annahme für die Abnahme:** als
  Nicht-Admin prüfen; ist das Register befüllt, kann der Rückfall entfallen.
- **U-2:** `getGridOptions` akzeptiert `rows: "auto"`. Prüfung: Inkrement 6, im E2E-Lauf.
- **U-3:** Dock-Aktionen (Absaugen, Wischpad waschen, Trocknen) sind **Buttons** (Spec) oder
  **Switches** (HA-Doku nennt Switches). Keine Festlegung jetzt; Prüfung vor v0.5, Spec bei Bedarf
  anpassen (Entscheidung des Nutzers).
- **U-4:** `get_maps` liefert die Antwort im Frontend unter dem Schlüssel der Entität
  (`response["vacuum.robert"].maps`) oder direkt (`response.maps`). Die Karte akzeptiert beides; die
  genaue Form klärt G-1a.
  **Ergebnis G-1a (2026-12-22):** Die Antwort enthält `maps: [{flag, name, rooms}]` mit `rooms` als
  Objekt `{"<id>": "<Name>"}` (IDs als Zeichenketten). Ob sie im Frontend zusätzlich unter dem
  Entitätsschlüssel steht, ist nicht vermerkt; der Parser akzeptiert weiter beide Formen.
- **U-5:** `input_text` stellt `max` als Zustandsattribut bereit (die Attributkonstanten `ATTR_MAX` und
  `ATTR_MIN` existieren, die Ausgabe am Helfer ist nicht geprüft). Prüfung: Spike G-3f.
  **Ergebnis G-3f (2026-12-22):** Helfer mit `max: 255` angelegt; Werte über 255 Zeichen verwirft HA
  still (kein Fehler, alter Wert bleibt); Nicht-Admins dürfen schreiben. Ob `max` als Attribut sichtbar
  ist, ist nicht vermerkt; der Rückfall 100 bleibt, zusätzlich gilt die harte Grenze 255 und das
  Rücklesen nach dem Schreiben (Nachtrag, Folge F-5).
- **U-6:** `ha-form` unterstützt `type: "expandable"` mit verschachteltem Namen (für `entities.*`).
  Rückfall: flache Schlüssel (siehe Entscheidung 2). Stand Inkrement 5: Das Schema folgt der
  `ha-form`-Konvention (Review bestätigt die Form, nicht das Verhalten in echter HA); die Prüfung
  in HA erfolgt im E2E-Lauf von Inkrement 6 (Aufklapper, Hilfetexte in `computeHelper`, Leeren eines Feldes).
  **Ergebnis Inkrement 6 (E2E, HA 2026.12):** belegt ist, dass der Aufklapper „Entitäten überschreiben"
  sich öffnet, die Hilfetexte aus `computeHelper` erscheinen, das Feld „Akkustand" nach „Löschen" leer
  ist (`status` bleibt erhalten), die Karte in der Editor-Vorschau weiter rendert (keine
  `hui-error-card`) und ein Abbruch die Dashboard-Konfiguration unverändert lässt. Nicht automatisiert
  belegt: dass nach dem Speichern die gespeicherte Konfiguration den Schlüssel nicht mehr enthält und
  der Auswahlablauf (andere Entität wählen); Letzteres decken Unit-Tests ab. Kein Rückfall nötig.
- **U-2 Ergebnis Inkrement 6:** teilweise belegt. Der E2E-Lauf liest `getGridOptions()` der Karteninstanz
  und prüft, dass HA mit `rows: "auto"` keine Fehlerkarte zeigt; der Rückfall (`rows` weglassen) ist
  damit nicht nötig. Wie die Karte in der Sections-Ansicht tatsächlich angeordnet wird (Höhe, Raster),
  beurteilt nur die Sichtprüfung, nicht ein Test. Der Ladetimer-Reset (gültige Konfiguration nach
  Konfigurationsfehler zeigt zuerst „Lädt") ist in der echten HA bestätigt.
- **U-7:** `hass.connected` meldet eine unterbrochene Verbindung (Offline-Verhalten der Spec).
  Rückfall: nur `unavailable` je Entität auswerten.

## Entscheidung 1: Komponentenstruktur

### Optionen

**1A: Monolith.** Ein LitElement mit Hilfsfunktionen in derselben Datei.
- Vorteile: am wenigsten Dateien, schnell für v0.1.
- Nachteile: Ab v0.3 (Lauf-Auswertung, Sequenzen) wird die Datei unübersichtlich. Logik ist nur über
  das DOM testbar, Tests werden langsam und spröde.
- Aufwand: S für v0.1, wachsend bis XL.
- Risiko: Refactoring mitten im Projekt.

**1B: Reiner Kern, dünner HA-Adapter, Lit-Ansichten mit View-Models.** Kein Store.
- Vorteile: Die Kernlogik (Flags, Erkennung, Codec, Lauf-Auswertung, Sequenzer) sind reine Funktionen
  mit Referenzdaten. Ansichten sind dumm und erhalten fertige Werte. Async-Ressourcen (Räume, Verlauf,
  laufende Aktionen) laufen über Lits eingebaute `ReactiveController`, ohne neue Abhängigkeit.
- Nachteile: mehr Dateien; Disziplin nötig, damit keine HA-Aufrufe in Ansichten landen.
- Aufwand: M.
- Risiko: gering.

**1C: Store-Bibliothek** (z. B. `@lit/context`, MobX, nanostores).
- Vorteile: zentraler Zustand.
- Nachteile: neue Laufzeitabhängigkeit ohne Bedarf. `hass` ist bereits eine unveränderliche Quelle, die
  HA bei jeder Änderung neu setzt.
- Aufwand: M.
- Risiko: Bundle wächst, Doppelzustand.

### Entscheidung

Gewählt: **1B.** Kein neues Paket unter `packages/`: Es gibt genau eine Karte, nichts wird zweimal
gebraucht. `@factory/ha-e2e` bleibt die einzige Paketnutzung.

### Modulzuschnitt (`cards/roborock/`, erzeugt mit `pnpm new:card roborock`, Element `roborock-card`)

| Ort | Verantwortung |
|---|---|
| `src/index.ts` | Registrierung des Elements und Eintrag in `window.customCards` (Name, Beschreibung, `preview: true`). |
| `src/roborock-card.ts` | Wurzel: `setConfig`, `hass`, `getStubConfig`, `getConfigForm`, `getGridOptions`, `getCardSize`. Löst Rollen auf, baut View-Models, verteilt Ereignisse an Controller. `shouldUpdate` rendert nur bei Änderung einer **aufgelösten** Entität (Verallgemeinerung des Template-Musters). |
| `src/config.ts` | Validierung mit verständlichen Meldungen (AC-1 bis AC-3, AC-63). |
| `src/editor-schema.ts` | Schema für `getConfigForm` mit Hilfetexten. |
| `src/core/features.ts` | Feature-Flags als Bitmaske, unbekannte Bits ignorieren (AC-11 bis AC-13). |
| `src/core/roles.ts` | Rollenauflösung aus `hass.entities`, `hass.devices`, `hass.states` plus Überschreibungen (Entscheidung 2). |
| `src/core/actions.ts` | Sichtbarkeit (Flags) und Aktivierung (Zustand) je Aktion, Hauptaktion Start, Pause oder Fortsetzen (AC-14 bis AC-17). |
| `src/core/format.ts` | `unknown`/leer → „–“, Rohwerte lesbar, Einheiten. |
| `src/core/rooms.ts` | `get_maps`-Antwort → `{flag, name, rooms[]}`; Zuordnung Bild ↔ Karte (v0.2/v0.3). |
| `src/core/job-codec.ts` | Kodieren und Dekodieren des Auftrags, Längenprüfung (Entscheidung 3). |
| `src/core/run-correlation.ts` | Gehört der Plan zum Lauf? Lauf-Grenzen aus dem Verlauf. |
| `src/core/run-tracker.ts` | Reiner Reducer: Plan oder kein Plan plus Ereignisfolge → Status je Raum, Nächster, Abweichung, Abschluss oder Abbruch (AC-68 bis AC-80). |
| `src/core/settings.ts` | Optionen und Bezeichnungen für Saugstärke und Selects, Abhängigkeiten (AC-42 bis AC-50). |
| `src/core/sequencer.ts` | Zustandsautomat der Einzelläufe (v0.4, AC-52/53). |
| `src/core/maintenance.ts` | Restzeiten, „fällig“, Statistik (v0.5). |
| `src/ha/services.ts` | Dünne Hüllen um `hass.callService`: Vacuum-Aktionen, `send_command`, `select_option`, `set_fan_speed`, `input_text.set_value`, später Switch und Button. |
| `src/ha/maps.ts`, `src/ha/history.ts` | `get_maps` mit `returnResponse`; `history/history_during_period` über `hass.callWS`. |
| `src/controllers/*.ts` | `ActionController` (Wartezustand, Schutz gegen Doppelauslösung, Fehlerrückmeldung, AC-19), `RoomsController` (Laden bei Bedarf, Kartenwechsel, Neu laden), `RunController` (Helfer lesen, Verlauf einmal laden, danach Live-Ereignisse anhängen), `SequenceController` (v0.4). |
| `src/ui/*.ts` | Ansichten ohne `hass`: `status-header`, `error-banner`, `control-bar`, `map-view`, `room-picker`, `job-list`, `settings-panel`, `maintenance-panel`, `styles.ts` (Tokens nach Design). Kommunikation nach oben über `CustomEvent`s. Elementnamen mit Präfix `roborock-card-`, Registrierung geschützt gegen doppeltes `define`. |
| `src/i18n.ts` | Eigene Texte der Karte (de und en; Sprache aus `hass.language`, bekannte Sprache ungleich de ergibt en; solange kein `hass` vorliegt, gilt de – Nachtrag aus dem Review von Inkrement 3). Zustände und Optionen lokalisiert über `hass.formatEntityState` bzw. `hass.formatEntityAttributeValue`; fehlt eine Übersetzung, wird der Rohwert lesbar angezeigt. |

**Abhängigkeiten:** keine neuen. Die Umordnung (AC-37) läuft über Auf/Ab-Tasten statt einer
Drag-and-Drop-Bibliothek. Das ist per Tastatur bedienbar und erfüllt die 44-px-Touch-Ziele.

## Entscheidung 2: Entitätserkennung und Editor

### Optionen

**2A: `hass.entities`, `hass.devices` und `hass.states` (synchron, live).**
- Vorteile: Die Daten liegen bereits im Frontend und sind ohne eigene Abfrage aktuell. Sie enthalten
  `platform` und `translation_key`, die Erkennung ist damit sprachunabhängig.
- Nachteile: Anzeigedaten ohne `unique_id` und `original_name`. Für Nicht-Admins ungeprüft (U-1).
- Aufwand: S.

**2B: Websocket `config/entity_registry/list` und `config/device_registry/list`.**
- Vorteile: vollständige Einträge.
- Nachteile: zusätzliche asynchrone Ladephase, eigener Cache und keine Live-Aktualisierung. Der
  Admin-Zugriff ist ungeprüft.
- Aufwand: M.

**2C: Heuristik über Entitäts-IDs und Namen** (`sensor.<gerät>_battery`).
- Vorteile: keine Registerdaten nötig.
- Nachteile: Umbenennen und andere Sprachen brechen die Erkennung, und fremde Geräte können getroffen
  werden. Das widerspricht dem Randfall „niemals fremde Entitäten“.
- Aufwand: S.
- Risiko: hoch.

### Entscheidung

*(Ab v0.4.2 teilweise ersetzt durch ADR 0008, Z-2: Editor als eigenes Element mit `ha-form` und
datenabhängigem Schema statt `getConfigForm`; Entitätsfelder und Erkennung bleiben.)*

Gewählt: **2A.** Ankerpunkt der Konfiguration ist die Vacuum-Entität (`entity`), nicht eine
Geräte-ID. Das Gerät ergibt sich aus `hass.entities[entity].device_id`. Damit gibt es nur einen
Pflichtwert, und die Startkonfiguration (AC-4) braucht nur `entity`.

**Konfiguration:**

```yaml
type: custom:roborock-card
entity: vacuum.robert              # Pflicht, Domäne vacuum
entities:                          # optional, Überschreibung je Rolle
  battery: sensor.robert_akku
job_helper: input_text.robert_auftrag   # optional, Domäne input_text (AC-62, AC-63)
cleaning_mode_helper: input_select.robert_standardmodus  # optional, ab v0.3 (Entscheidung 7, AC-112 bis AC-116, AC-121)
```

Rollen: `status`, `battery`, `error`, `progress`, `current_room`, `selected_map`, `map_image`,
`cleaning_mode`, `mop_mode`, `mop_intensity` sowie ab v0.5 Verbrauchsmaterial, Statistik, `dock_error`
und `dnd`. Unbekannte Schlüssel oder falsche Typen führen zu einer Meldung mit Optionsnamen (AC-3).

**Algorithmus** (reine Funktion, deterministisch):

1. Vacuum-Gerät `V` = `device_id` der Entität. Fehlt die Entität: Konfigurationsfehler mit Hinweis
   auf den Editor (Randfall „entfernt oder umbenannt“).
2. `duid` = zweiter Wert des Identifiers `["roborock", …]` von `V`. Dock-Gerät `D` = das Gerät mit dem
   Identifier `["roborock", duid + "_dock"]`. Rückfall bei fehlenden Identifiern (U-1): Gerät, dessen
   `name` gleich `V.name + " Dock"` ist und das dieselben `config_entries` hat. Gibt es kein Dock, fehlen
   die Dock-Bereiche ohne Meldung.
3. Kandidaten sind Entitäten mit `device_id ∈ {V, D}` und `platform === "roborock"`. Andere Geräte werden
   nie betrachtet.
4. Die Rolle ergibt sich aus Domäne und `translation_key`, mit einer Liste von Schlüsseln je Rolle
   (z. B. `status` ← `status`, `q7_status`). Ausnahme Akku: Domäne `sensor` plus
   `hass.states[id].attributes.device_class === "battery"`. Bei mehreren Treffern gewinnt die
   alphabetisch erste Entitäts-ID.
5. Überschreibungen gewinnen immer. Existiert die überschriebene Entität nicht, entfällt der Bereich
   mit Hinweis statt eines Absturzes (AC-18).
6. Kartenbilder sind alle `image`-Entitäten von `V`. Das Bild zur ausgewählten Karte ist der Name, der
   dem Select-Zustand entspricht (`friendly_name` endet auf `" " + Kartenname` bzw. ist gleich dem
   Kartennamen). Gibt es nur ein Bild, wird es direkt genommen; ohne Treffer das erste Bild mit
   Hinweis. Die Überschreibung `map_image` erzwingt ein festes Bild.

**Editor:** `getConfigForm()` statt eines eigenen Editor-Elements.

- **Feld `entity`:** Entitätsselektor mit `filter: [{integration: "roborock", domain: "vacuum"}]`
  (AC-8; „Gerät bzw. Vacuum-Entität“ ist damit erfüllt, die Vorschau aktualisiert HA selbst).
- **Aufklapper „Erkannte Entitäten überschreiben“:** je Rolle ein Selektor mit Filter `integration`
  und `domain`. Leer bedeutet automatisch (Hilfetext); eine gesetzte Überschreibung bleibt in der
  Konfiguration (AC-7).
- **Feld `job_helper`:** Entitätsselektor auf `input_text` mit Hilfetext (Zweck, einmal anlegen,
  `max` auf 255 empfohlen) (AC-62).
- **Rückfall bei U-6:** flache Schlüssel `<rolle>_entity` statt `entities.<rolle>`. Das wäre ein
  Nachtrag zu diesem ADR.
- **Verworfen:** ein eigenes Editor-Element, das erkannte Werte anzeigt. Mehr Code, und `ha-form`
  wird nachgeladen; die ACs verlangen die Anzeige erkannter Werte nicht.

## Entscheidung 3: Teilen des Auftrags über `input_text`

### Optionen

**3A: Kompaktes Textformat nur mit IDs:** `1|<mapFlag>|<epochSek>|<repeat>|<id>,<id>,…`
(Beispiel `1|0|1766230000|2|16,17,18,19`, 28 Zeichen).
- Vorteile: passt in die Vorgabe `max = 100`, auch bei 20 Räumen und mehr. Die Versionsnummer steht
  vorn. Keine personenbezogenen Namen im Helfer.
- Nachteile: Der Betrachter braucht die Raumnamen aus `get_maps`. Er lädt sie ohnehin für die Chips;
  scheitert das, erscheint „Raum 16“.
- Aufwand: S.

**3B: JSON mit Namen** (`{"v":1,"m":0,"t":…,"r":2,"s":[[16,"Küche"],…]}`).
- Vorteile: in sich geschlossen.
- Nachteile: Schon bei 4 bis 6 Räumen über 100 Zeichen, der Nutzer muss `max` erhöhen. Ab etwa 12
  Räumen reichen auch 255 Zeichen nicht.
- Aufwand: S.

**3C: Mehrere Helfer oder ein anderer Speicher** (z. B. `input_select`, Attribute).
- Nachteile: mehr Einrichtung, außerhalb der Spec. Verworfen.

### Entscheidung

Gewählt: **3A.**

- **Dekodierung:** streng. Falsche Version, Feldanzahl, Zahlen, leere Liste oder Repeat außerhalb
  1–3 ergeben „ungültig“ und damit den Rückfall ohne Absturz (AC-79).
- **Länge (AC-64):** Vor dem Start wird `kodiert.length` gegen `attributes.max` des Helfers geprüft
  (fehlt das Attribut: 100, siehe U-5). Passt der Text nicht, wird nicht geschrieben, sondern trotzdem
  gestartet, mit Hinweis „Auftrag kann nicht geteilt werden (Helfer zu kurz)“. Grund: HA verwirft zu
  lange Werte stumm (bestätigt durch G-3f). Ergänzt durch den Nachtrag (F-5): Grenze ist
  `min(attributes.max ?? 100, 255)`, nach dem Schreiben wird der Helferzustand zurückgelesen.
- **Reihenfolge (AC-65, AC-66):** erst `input_text.set_value`, dann `app_segment_clean`. Ein
  fehlgeschlagener Schreibaufruf blockiert den Start nicht und erzeugt einen Hinweis.
- **Zuordnung zu einem Lauf (AC-78):** Ein Lauf beginnt beim ersten Wechsel aus `docked`/`idle` nach
  `cleaning`. `paused` und `returning` gehören zum Lauf. Er endet bei `docked` oder `idle`, falls
  zuvor `cleaning` war. Ein Plan gehört zum Lauf, wenn gilt:
  - `−30 s ≤ start_lauf − t_plan ≤ 120 s` (Toleranz für Cloud-Latenz und vorgehende Browseruhr;
    korrigiert nach Review Inkrement 12, die frühere Formel war vertauscht),
  - `mapFlag` entspricht der ausgewählten Karte,
  - und kein anderer Laufbeginn liegt in `[t_plan − 30 s, start_lauf)`.
  Sonst gilt der Rückfall (Fremdstart über App oder Automation, veralteter Plan).
- **Verlauf:** eine Abfrage `history/history_during_period` für `[vacuum, current_room]` mit
  `minimal_response` und `no_attributes`, Start bei `min(t_plan, last_changed des Vacuum) − 60 s`.
  Findet sich kein Laufbeginn im Fenster, wird es einmalig um 6 h erweitert. Danach werden Ereignisse
  live aus `hass` angehängt, ohne neue Abfrage. Schlägt der Verlauf fehl: AC-80.
- **Status je Raum:** Der Reducer in `run-tracker.ts` erzeugt ihn aus Plan und Ereignisfolge. Gleiche
  Eingaben auf Gerät A und B ergeben gleiche Ausgaben (AC-67). Den Abschluss bestimmt die
  Ereignisfolge:
  - „Abgeschlossen“: Der Lauf endet über `returning` → `docked` ohne `error`/`idle`.
  - „Abgebrochen“: alle anderen Enden. Die genauen Zustandsfolgen klärt G-3e.
  - **Präzisiert durch G-3e (Nachtrag, F-3):** `error` beendet den Lauf nicht (folgt nach ca. 1 s
    `paused`); `idle` nach Stopp beendet ihn als „Abgebrochen“; `returning` → `docked` mit noch offenen
    Planräumen gilt ebenfalls als „Abgebrochen“.
- **Gleichzeitige Starts:** Es gilt der zuletzt geschriebene Plan; die Anzeige folgt dem Helfer.
- **Erweiterungspunkt:** Formatversion `2` für Sequenzen aus v0.4 (siehe Entscheidung 4,
  Sequenzer); Version 1 bleibt lesbar.

## Entscheidung 4: Spike-Gates G-1 bis G-3 und Einzelläufe

### Optionen zum Zeitpunkt der Spikes

**4A: Alle Spikes vorab.**
- Nachteile: blockiert v0.1 und v0.2, obwohl diese nichts davon brauchen.

**4B: Spikes kurz vor dem jeweiligen Release, als Protokoll am echten Gerät.** Die Rückfälle liegen
hinter Adapter-Schnittstellen (`ha/maps.ts`, `core/run-tracker.ts`, `core/sequencer.ts`).
- Vorteile: Nichts wird blockiert, Ergebnisse fließen genau dort ein, wo sie gebraucht werden.
- Nachteile: Spätere Präzisierung der ACs ist möglich.

**4C: Spiken während der Implementierung.**
- Nachteile: Tests würden gegen Vermutungen geschrieben. Widerspricht „Test first gegen ACs“.

### Entscheidung

Gewählt: **4B.**

- **G-1 und G-3:** laufen parallel zu v0.2 und sind vor Inkrement 9 abgeschlossen.
  **Stand 2026-12-22: erledigt** (Ergebnisse im Nachtrag „Spike-Ergebnisse“ unter dem Anhang; offen
  bleiben nur der Mehrkartenfall von G-1e und „Zum Dock“ mitten im Lauf aus G-3e).
- **G-2:** vor Inkrement 17 („je Raum“ in v0.4). **Stand 2026-12-22: teilweise.** Belegt ist, dass
  `app_segment_clean` nur `segments` und `repeat` annimmt und der Reinigungsmodus nur für einen Lauf
  gilt; G-2a/G-2b (raumweise Werte) sind offen.
- **Durchführung:** Der Nutzer führt das Protokoll im Anhang am echten Gerät aus. Die Ergebnisse
  stehen als Nachtrag in diesem ADR, betroffene ACs werden in der Spec präzisiert.

**Rückfälle:**
- **G-1, Räume nicht aus der Karte abrufbar:** `vacuum/get_segments` nur für Admins (Hinweis für
  andere Nutzer). Geht auch das nicht, braucht es einen Spec-Nachtrag (z. B. Räume in der
  Konfiguration).
- **G-1, `repeat` wirkungslos:** Der Wiederholungsregler entfällt (Spec-Nachtrag). *(Nicht eingetreten:
  `repeat` wirkt, G-3c.)*
- **G-3a, Integration liefert die Raumliste des Auftrags:** Sie ergänzt den Helfer, auch für
  Fremdstarts.
- **G-3b, Roboter ändert die Reihenfolge:** AC-73 bleibt („abweichend“), der Leerzustand der Chips
  erklärt die App-Einstellung.
- **G-3c und G-3d:** Die Regeln für AC-75 und die Namenszuordnung werden präzisiert.
- **G-2, nicht in einem Lauf möglich** (erwartet): Einzelläufe nach AC-52/53.

**Einzelläufe (AC-52/53), Entscheidung des Nutzers vom 2026-12-20: Option (a).**

- **Wer steuert:** Die Karte auf dem **startenden Gerät** steuert die Folge. Ein `SequenceController`
  setzt die Einstellungen, startet den Raum, wartet auf das Laufende und startet den nächsten Raum.
- **Hinweis:** Sichtbar während der Folge: „Diese Ansicht geöffnet lassen, bis alle Räume erledigt
  sind“.
- **Andere Geräte:** zeigen nur an, über den Helfer (Format 2 mit Kennzeichen „Folge“).
- **Abbruch:** Stop, Fehler oder Schließen des Tabs. Danach startet die Karte keine weiteren Räume,
  ausgelassene Räume bleiben „offen“ bzw. werden benannt (AC-53).
- **Verworfen:** (b) HA-Skript oder Blueprint (zusätzliche Einrichtung) und (c) Verzicht auf
  Einstellungen je Raum.

## Entscheidung 5: Responsives Layout

### Optionen

**5A: `@container` auf `ha-card` (`container-type: inline-size`), nur CSS.** Breakpoints 320, 480 und
800 px wie im Design.
- Vorteile: richtet sich nach der Kartenbreite (Spec), ohne JS und ohne Neurendern. Das Template nutzt
  es bereits (`cqi`).
- Nachteile: In happy-dom nicht prüfbar.

**5B: `ResizeObserver` plus Größenklasse als Attribut.**
- Vorteile: in Vitest testbar.
- Nachteile: JS-Logik, Neurendern bei jeder Größenänderung, Flackern beim ersten Rendern.

**5C: Media-Queries.**
- Nachteile: fragen die Fenster-, nicht die Kartenbreite ab. Widerspricht der Spec. Verworfen.

### Entscheidung

*(Ab v0.4.2 ergänzt durch ADR 0008: Vorlagen, Spalten-Container, benannter Container `rc-card`,
`getGridOptions` je Instanz mit `min_columns` nach Bereichen, `rows: "auto"` belegt.)*

Gewählt: **5A.**

- **Kompaktklasse (< 320 px):** blendet per CSS auf die Kurzfassung (AC-85) und Symboltasten mit
  `aria-label` um.
- **Ab v0.2:** reserviert das Kartenbild die Fläche über `aspect-ratio` (AC-26).
- **`getGridOptions()`:** `{ columns: 12, min_columns: 6, rows: "auto", min_rows: 2 }`. Bei
  ungültigem `rows: "auto"` (U-2) wird `rows` weggelassen, das ist die HA-Vorgabe.
- **`min_columns: 6`:** entspricht etwa 250 px und ist damit die Kompaktklasse. Schmaler ist nicht
  sinnvoll bedienbar.

## Entscheidung 6: Teststrategie und Mock-HA

### Optionen zum Mock-HA

**6A: YAML-Template-Entitäten in `dev/homeassistant/config/configuration.yaml`, Karte im E2E mit
vollständigen Überschreibungen (`entities:`).**
- Vorteile: kein neuer Code außerhalb des Stacks, passt zu ADR 0003.
- Nachteile: Die Entitäten haben `platform: template`. Erkennung, `get_maps` und Segmentreinigung sind
  im E2E nicht prüfbar.

**6B: Fake-Integration `roborock` in Python unter `custom_components`.**
- Vorteile: höhere Treue.
- Nachteile: neue Sprache, überschreibt die Core-Integration in der Dev-Instanz, eigener
  Wartungsaufwand.

### Entscheidung (Nutzer, 2026-12-20)

Gewählt: **6A**, ergänzt durch eine **Abnahme am echten Gerät je Release** (Checkliste in der
Abnahme-Runde des Reviews).

| Schicht | Prüft | Werkzeug |
|---|---|---|
| Unit (Kern) | Flags inkl. 30524 und fehlendem Attribut; Rollenauflösung mit Fixture der Register von `robert`, zweitem Gerät und fehlendem Dock; Codec inkl. Länge, Version und ungültiger Daten; Zuordnung Plan ↔ Lauf; Reducer mit simulierten Verläufen (Reihenfolge, Abweichung, Durchfahrt, Wiederholung, Pause, Stop, Fehler, ohne Verlauf); `get_maps`-Parser (beide Antwortformen, U-4); Einstellungen inkl. unbekannter Werte; Sequenzer | Vitest |
| Komponente | Wurzelkarte und Ansichten in happy-dom mit Fake-`hass` (`callService`/`callWS` als Spies): sichtbare Texte, Rollen, `aria-*`, deaktivierte Tasten, genau ein Aufruf je Aktion, Fehlerrückmeldung, Ladezustände, `aria-live` | Vitest |
| HA-E2E | Laden in echter HA 2026.12.2, Kartenwähler, Live-Update, Theme hell und dunkel, Kontrast, Fokus, Breiten (Größenklassen), Editor-Vorschau. Die Karte nutzt Überschreibungen auf Template-Entitäten: `vacuum.robert` (Template-Vacuum, Zustand aus `input_select`), Template-Sensoren für Status, Akku, Fortschritt, Fehler und aktuellen Raum, Template-Select für die Karte, Template-Image mit lokaler Datei unter `/local/`, `input_text.robert_auftrag` (max 255) | `@factory/ha-e2e` (ADR 0003) |
| Abnahme am echten Gerät | Erkennung ohne Überschreibung, Räume, Segmentreinigung, Auftrag auf zwei Geräten | manuell je Release |

**Bewusst nicht getestet:**
- Container-Queries in Vitest (nur E2E-Breiten).
- Pixelvergleiche.
- Die echte Roborock-Cloud.
- Exakt `supported_features = 30524` im E2E (das Template-Vacuum leitet Flags aus den Aktionen ab;
  30524 deckt der Unit-Test ab).
- VoiceOver (manuell).

## Konsequenzen

**Einfacher:**
- Die Kernlogik ist schnell und deterministisch testbar.
- Neue Modelle (Q7, Q10) brauchen meist nur weitere Translation-Keys in der Rollentabelle.
- Der Auftrag passt in einen Standardhelfer.

**Schwerer:**
- Die Zuordnung Bild ↔ Karte hängt an Namen; Umbenennen in der App kann sie stören. Gegenmittel: der
  Rückfall „einziges Bild“ und die Überschreibung `map_image`.
- Einzelläufe hängen an einem offenen Tab.
- Die E2E-Tests decken die Erkennung nicht ab; das übernimmt die manuelle Abnahme.

**Beobachten:**
- Änderungen der Translation-Keys der Integration.
- Uhrabweichung zwischen Browsern (Toleranzfenster).
- Größe der Verlaufsabfrage bei langen Läufen.

**Erweiterungspunkte:**
- Rollentabelle (neue Keys und Rollen).
- Formatversion des Auftrags.
- Raumquelle hinter `ha/maps.ts`.
- Weitere Ansichten unter `src/ui/`.

**Später teuer:**
- Mehrere Roboter je Karte (Konfiguration und Zustand sind auf ein Gerät zugeschnitten).
- Tippen aufs Kartenbild (bräuchte Raumgrenzen, die `get_maps` nicht liefert).
- Ein Server-seitiger Sequenzer.

## Risiken

1. **G-1 scheitert für Nicht-Admins oder liefert keine Antwort im Frontend.** Gegenmittel:
   Adapter-Rückfall `vacuum/get_segments` (nur Admin) und Spec-Nachtrag.
2. **U-1 (Identifier für Nicht-Admins).** Gegenmittel: Namens-Rückfall für das Dock.
3. **Mehrdeutige Rollen bei künftigen Integrations-Versionen.** Gegenmittel: deterministische Wahl,
   Überschreibung im Editor.
4. **Fehlzuordnung Plan ↔ Lauf** bei sehr langsamem Start (> 120 s). Gegenmittel: Toleranz nach G-3
   nachjustieren.
5. **„Aktueller Raum“ bei Durchfahrten** (G-3d): Ein Raum kann fälschlich als erledigt gelten. Das ist
   als Annahme der Spec akzeptiert. *Nach G-3: Durchfahrten sind belegt; gemildert durch die
   Reihenfolgeregel und die Verweildauer (Nachtrag, F-4).*
7. **Moduswechsel nicht rechtzeitig wirksam** (Entscheidung 7): Ein kurzer Abstand zwischen
   `select_option` und Start ist ungeprüft (im Spike ca. 10 s). Gegenmittel: Start erst nach bestätigtem
   Select-Zustand; E2E und Abnahme prüfen den kurzen Abstand.
8. **Mopp-Waschen mitten im Lauf** (`vac_and_mop`): Ob das Vacuum dabei kurz `docked` meldet und damit
   den Lauf scheinbar beendet, ist ungeprüft. Gegenmittel: in der Abnahme beobachten; falls ja, die
   Laufgrenze zusätzlich am Status-Sensor festmachen (Nachtrag zu diesem ADR). Umsetzung und Gerätetest:
   siehe ADR 0010 (Unterbrechung des Laufs, Fortsetzungsfenster 360 s, Ende über den Heimfahrt-Status).
9. **Nicht-Admins dürfen den Standardmodus-Helfer nicht schreiben** (`input_select.select_option`,
   ungeprüft). Gegenmittel: Schreibfehler als Meldung, der Wert bleibt (AC-121); der Start mit dem
   bestehenden Standard funktioniert weiter. Prüfung in der Abnahme.
6. **U-3 (Dock-Aktionen):** Die v0.5-Planung kann sich ändern.

## Umsetzungsreihenfolge

Jedes Inkrement durchläuft `/tdd` und `/spec-review`. Release-Grenzen sind fett.

**v0.1 Steuerung & Status**
1. Gerüst per `pnpm new:card roborock`, Config-Validierung, `getStubConfig` (erste
   Roborock-Vacuum-Entität), `customCards` (AC-1 bis AC-5, AC-63 nur Validierungsteil).
2. Rollenauflösung im Kern mit Fixtures (AC-6, AC-18 Logik, Randfälle „mehrere Geräte“, „kein Dock“).
3. Status-Ansicht: Status, Akku, Fortschritt, Fehlerbanner, nicht verfügbar (AC-9, AC-10, AC-17, AC-18).
4. Steuerung: Flags, Aktivierung, Aufrufe, Wartezustand, Fehlerrückmeldung, Tastatur (AC-11 bis AC-16,
   AC-19, AC-22). Aus dem Review von Inkrement 3: `canBecomeBattery` (Rollen-Cache) ist an die
   Akku-Regel in `core/roles.ts` gekoppelt; bei deren Änderung mitführen, Hinweis im Code ergänzen.
5. Editor über `getConfigForm` mit Überschreibungen (AC-7, AC-8). Aus dem Review von Inkrement 3:
   Ladetimer bei Konfigurationsfehler zurücksetzen, damit nach korrigierter Config ohne Zustand
   zunächst der Ladezustand und nicht sofort „Nicht verfügbar“ erscheint. Umgesetzt (Review Inkr. 5):
   Die Entitäts-Auswahl der Rollenfelder im Editor ist auf die Integration `roborock` gefiltert;
   Überschreibungen auf andere Entitäten (z. B. Template-Sensoren im E2E) sind nur per YAML möglich,
   `validateConfig` akzeptiert sie. Geleerte Editor-Felder (`""` oder `undefined`) gelten als nicht gesetzt.
6. Layout `@container`, `getGridOptions`, E2E-Entitäten und `ha-e2e.config.json`, Theme und Kontrast
   (AC-20, AC-21, AC-23; U-2 prüfen). Aus dem Review von Inkrement 3: im Browser prüfen
   (`prefers-reduced-motion`, `prefers-contrast`, gemessener Kontrast), `--error-color` als Symbol
   mit mindestens 3:1 in dunklen Themes absichern, Skeleton der Kennzahlen verfeinern. Aus dem Review
   von Inkrement 4: Der Text auf der gefüllten Hauptaktion nutzt `contrast-color()` (nur in
   `@supports`); bei Akzentfarben im Mittelton bleibt der Kontrast unter 4,5:1. Ein Editor-Hinweis oder
   eine Akzent-Option ist zurückgestellt (Entscheidung des Nutzers, kein Teil von v0.1); in der
   Theme-Abnahme hier prüfen, ob der Mangel in den gängigen Themes auftritt, und ggf. ein Issue anlegen.
   **→ Release v0.1**

**v0.2 Karte** (parallel: Spike G-1 und G-3 durch den Nutzer)
7. Kartenbild: Anzeige, Alternativtext, Live-Update, Laden, leer oder Fehler, keine
   Positionsabfrage (AC-24 bis AC-27, AC-32).
8. Kartenwahl, Zuordnung Bild ↔ Karte, Sperre während der Reinigung, aktueller Raum (AC-28 bis
   AC-31). **→ Release v0.2**

   Stand Release v0.2: Inkremente 7 und 8 sind umgesetzt. Offen bzw. ungeprüft:
   - E2E Inkrement 7 (AC-24 bis AC-32): lief grün. E2E Inkrement 8 (AC-28 bis AC-30): **nicht gelaufen**
     (Docker hing).
   - Namenszuordnung nach Regel 6 nicht am echten Gerät geprüft (U-1).
   - Nutzerfragen offen: Soll die Kartenwahl-Sperre auch bei `paused` und `returning` gelten? Wie
     verhält sich ein `unavailable`-Select?
   - Mehrdeutigkeit „Karte 1“ vs. „<Gerät> Map 1“: Der ADR enthält keine Vorrangregel.

   **v0.2.2 Zuschnitt des Kartenbilds (AC-92 bis AC-101):** Entscheidungen und Inkremente 8b bis 8d in
   ADR 0007 (`docs/adr/0007-zuschnitt-kartenbild.md`).

**v0.3 Raumreinigung** (nach dem Nachtrag G-1 und G-3)
9. Räume laden (`get_maps`), Chips, Leerzustand, Neu laden, Kartenwechsel, Flag SEND_COMMAND,
   Kartenzuordnung über `Map <flag>` (AC-33 bis AC-35, AC-40; Nachtrag F-1). Zeitgrenze 20 s für
   `get_maps` mit Verwerfen verspäteter Antworten und Fokus/`aria-live` nach Neu laden (AC-122, AC-123;
   Nachtrag aus dem Review von Inkrement 9). Die Zeitgrenze liegt im Lader neben dem Aufruf, nicht in
   `src/ha/maps.ts`; verspätete Antworten werden über eine Anfragekennung verworfen.
10. Auswahl, Reihenfolge, Wiederholungen, Start, Zurücksetzen, Fehlerfall ungültiger Raum (AC-36 bis
    AC-39, AC-41, AC-117). Nachtrag aus dem Review von Inkrement 10: Startsperre nach Roboterzustand
    (nur `docked`/`idle` startbar, Hinweis mit Grund), Sperre der Auswahl während des Start-Aufrufs statt
    Vergleich „unveränderte Auswahl“, Auswahl bleibt bei gescheitertem Neu laden (AC-124 bis AC-126). Die
    Zustandsregel gehört als reine Funktion nach `src/core/room-selection.ts`, nicht in die Ansicht.
10b. Standard-Reinigungsmodus über `input_select`-Helfer: Konfiguration und Editor, Wähler, Setzen und
    Bestätigen vor dem Start (Räume und Start-Taste), Rückfälle und Fehlerfälle (AC-112 bis AC-116,
    AC-121; Entscheidung 7). *(Nachtrag 2026-12-22, aus v0.4 vorgezogen.)*
11. Auftrags-Codec, Helferfeld im Editor, Schreiben vor dem Start, Längen- und Fehlerfall, Rücklesen
    (AC-62 bis AC-66, AC-118).
10c. Bereich „Einstellungen“ im Raumbereich: Wiederholungen und Standardmodus-Wähler zusammenklappbar,
    Zusammenfassung, Warnhinweis in der Kopfzeile, Zustand in `localStorage` (AC-128 bis AC-133;
    Nachtrag „Einstellungsbereich“). *(Nachtrag 2026-12-22; Nummer nach dem Bezug zu 10/10b, umgesetzt
    nach 11, weil 11 bereits begonnen ist und denselben Startpfad in `rooms-view` berührt.)*
10d. Drag & Drop der Reihenfolge-Liste über einen Griff mit Pointer Events, Tasten bleiben (AC-134 bis
    AC-139; Nachtrag „Drag & Drop der Reihenfolge“). *(Nachtrag 2026-12-22; unabhängig von 12 bis 14,
    umzusetzen nach dem laufenden Inkrement 12 und vor Release v0.3.)*
12. Lauf-Reducer und Zuordnung Plan ↔ Lauf, nur Kern, mit Reihenfolge- und Verweildauerregel und den
    Laufenden aus G-3e (AC-68 bis AC-76, AC-78, AC-79; nach Review ergänzt AC-140 bis AC-142 und der
    Reducer-Teil von AC-141, siehe F-9).
13. `RunController`: Verlauf laden (inkl. Fehler-Sensor), Rückfall, Live-Ereignisse, geräteübergreifend,
    gemerkter Fehlertext (AC-67, AC-77, AC-80, AC-83, AC-120; Ereignisse seit Laufbeginn an den Reducer,
    AC-141, F-9).
14. Auftragsliste: Größenklassen, Lade- und Leerzustände, Barrierefreiheit, Dialog nach Stopp (AC-81,
    AC-82, AC-84 bis AC-87, AC-119). **→ Release v0.3**

**v0.3.1 Räume ohne Reihenfolge:** Inkremente 14a bis 14e im Nachtrag v0.3.1 (vor v0.4).
**→ Release v0.3.1**

**v0.4 Reinigungseinstellungen**
15. Selects Reinigungsmodus, Wisch-Modus, Wisch-Intensität mit Abhängigkeiten (AC-42, AC-43, AC-49,
    AC-50). Der Reinigungsmodus wird dort als „Modus für den nächsten Start“ geführt, vorbelegt mit dem
    Standardmodus (Entscheidung 7); ob Wisch-Modus und -Intensität ebenfalls nach dem Lauf zurückspringen,
    klärt der Rest von G-2.
16. Saugstärke aus `fan_speed_list` (AC-44 bis AC-48). *(Danach Spike G-2.)*
17. Einstellungen je Raum: entweder in einem Lauf (AC-51) oder Sequenzer im Kern plus
    `SequenceController` mit Hinweis „geöffnet lassen“ (AC-52, AC-53); Auftragsformat 2.
    **→ Release v0.4**

**v0.5 Wartung & Komfort** (vorher U-3 klären, Spec ggf. anpassen)
18. Verbrauchsmaterial, Statistik, Wartungshinweis, Einklappen (AC-54 bis AC-56, AC-61).
19. Dock-Zustände, Dock-Aktionen, DND (AC-57 bis AC-60). **→ Release v0.5**

## Anhang: Spike-Protokoll G-1 bis G-3

Ausführung durch den Nutzer am echten Gerät (`vacuum.robert`), in den Entwicklerwerkzeugen unter
Aktionen bzw. Zustände. Raum-IDs aus G-1a einsetzen. Die Ergebnisse trägt der Architekt als Nachtrag
„Spike-Ergebnisse“ unter diesem Anhang ein (je Punkt: Ergebnis, Folge für ACs).

**G-1 Räume und Segmentreinigung (vor Inkrement 9)**

- **G-1a Antwortform von `get_maps`:** Ist die Antwort nach Entität geschlüsselt? Stimmen `flag`,
  `name` und `rooms` (U-4)? Sind alle Räume benannt?
  ```yaml
  action: roborock.get_maps
  target:
    entity_id: vacuum.robert
  ```
- **G-1b Aufruf aus dem Frontend:** In der Browser-Konsole eines Dashboards ausführen, einmal als
  Admin und einmal als Nicht-Admin. Erwartet: ein Objekt mit `response`.
  ```js
  await document.querySelector("home-assistant").hass.callService(
    "roborock", "get_maps", {}, { entity_id: "vacuum.robert" }, false, true)
  ```
- **G-1c Wiederholungen wirksam:** Werden zwei Durchgänge gefahren (App-Verlauf bzw. Dauer)?
  ```yaml
  action: vacuum.send_command
  target:
    entity_id: vacuum.robert
  data:
    command: app_segment_clean
    params:
      - segments: [16]
        repeat: 2
  ```
- **G-1d Fehlerfall:** `segments: [9999]` senden. Wirft der Aufruf einen Fehler oder bleibt er still?
  Das ist relevant für AC-41.
- **G-1e Bild ↔ Karte:** Für jede Karte notieren: Select-Option, `friendly_name` der Image-Entität und
  `flag` aus G-1a.
- **G-1f Register für Nicht-Admins (U-1):** In der Konsole als Nicht-Admin ausführen. Erwartet:
  `[["roborock","<duid>"]]`.
  ```js
  const h = document.querySelector("home-assistant").hass;
  h.devices[h.entities["vacuum.robert"].device_id].identifiers
  ```

**G-2 Einstellungen je Raum (vor Inkrement 17)**

- **G-2a Raumweise Einstellungen der App:** In der App raumweise Einstellungen hinterlegen, dann
  `vacuum.set_fan_speed` mit `custom` und `app_segment_clean` für zwei Räume aufrufen. Nutzt der
  Roboter die raumweisen Werte der App?
- **G-2b Befehle zum Setzen je Raum:** Nimmt `vacuum.send_command` Befehle zum Setzen raumweiser
  Einstellungen an (z. B. `get_customize_clean_mode`; ungeprüft, ob die Integration sie durchreicht)?
  Antwort und Wirkung notieren.
- **G-2c Ergebnis:** Entweder (1) in einem Lauf möglich (AC-51) oder (2) Einzelläufe (AC-52). Zu (2)
  zusätzlich messen: Dauer von `docked` nach `cleaning` und die Zustandsfolge zwischen zwei
  Einzelläufen.

**G-3 Auftrag und Lauf (vor Inkrement 12)**

- **G-3a Auftragsdaten:** Während einer Segmentreinigung alle Attribute von `vacuum.robert` und den
  Sensoren Status, Fortschritt und „Aktueller Raum“ notieren. Enthält ein Attribut die Raumliste des
  Auftrags?
- **G-3b Reihenfolge:** `segments` in untypischer Reihenfolge senden (z. B. [C, A, B]) und den Verlauf
  von „Aktueller Raum“ notieren. Gibt es eine App-Einstellung zur Reihenfolge?
- **G-3c Wiederholungen:** Zwei Räume mit `repeat: 2`. Fährt der Roboter A, A, B, B oder A, B, A, B?
- **G-3d Durchfahrten und Namen:** Erscheinen Durchfahrtsräume in „Aktueller Raum“, und wie lange?
  Stimmen die Werte des Sensors (Zustand und `options`) exakt mit den Namen aus G-1a überein?
- **G-3e Zustandsfolgen:** Vacuum-Zustand und Status-Sensor jeweils für reguläres Ende, „Stop“ aus HA,
  „Zum Dock“ mitten im Lauf, Fehler (z. B. Roboter anheben) und Pause/Fortsetzen. Grundlage für die
  Erkennung von „Abgeschlossen“ und „Abgebrochen“ und für die Toleranz von 120 s (Zeit vom Aufruf bis
  `cleaning`).
- **G-3f Helfer:** `input_text.robert_auftrag` mit `max: 255` anlegen. Ist `max` als Attribut
  sichtbar (U-5)? Was passiert bei `input_text.set_value` mit 300 Zeichen (Erwartung: kein Fehler,
  Wert unverändert)? Darf ein Nicht-Admin schreiben?

## Nachtrag: Spike-Ergebnisse G-1 und G-3 (echter Roboter `vacuum.robert`, 2026-12-22)

Durchgeführt vom Nutzer nach `docs/spikes/anleitung-g1-g3.md`. G-1 und G-3 gelten als **erledigt**,
G-2 als **teilweise** (siehe Entscheidung 4). Spec-Präzisierungen: AC-41, AC-73 bis AC-77 sowie neu
AC-112 bis AC-121. Nutzerentscheidungen vom 2026-12-22 sind in Entscheidung 7 und F-8 eingearbeitet.

### Ergebnisse je Punkt

| Punkt | Ergebnis | Folge |
|---|---|---|
| G-1a | `get_maps` liefert `maps: [{flag: 0, name: "", rooms: {"16": "Esszimmer", …, "22": "Küche"}}]` (7 Räume, alle benannt). Kartenname leer. | Parser liest `rooms` als Objekt mit Zeichenketten-IDs (F-1). |
| G-1b | `get_maps` und `app_segment_clean` funktionieren mit und ohne Admin. | Kein Rückfall auf `vacuum/get_segments` nötig. Risiko 1 entfällt. |
| G-1c | `repeat` wirkt (siehe G-3c). | Wiederholungsregler bleibt (AC-38). |
| G-1d | `segments: [9999]`: Der Aufruf schlägt sichtbar mit Fehler fehl (Text nicht erfasst). | Fehlerpfad von AC-41 ist erreichbar; AC-117 (F-6). |
| G-1e | Select „Ausgewählte Karte“ hat nur „Map 0“. Nur eine Karte vorhanden. | Zuordnung Karte ↔ `flag` über `Map <flag>` (F-1); Mehrkartenfall ungeprüft. |
| G-1f | `identifiers` = `[["roborock","<id>"]]` im Frontend; Entitäts-IDs tragen ein Bereichspräfix (`select.gastezimmer_robert_reinigungsmodus`, `input_text.gastezimmer_robert_auftrag`). | Bestätigt Entscheidung 2A: Zuordnung nie über Namensmuster. |
| G-2 (Teil) | `app_segment_clean` nimmt nur `segments` und `repeat`. Select „Reinigungsmodus“ (`vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`) wirkt auf den Lauf und springt am Laufende (`returning` bzw. nach Stopp `idle`) **immer** auf `vac_and_mop` zurück (4 von 4 Läufen). Saugstärke/Wisch-Intensität je Raum: nicht geprüft. | Entscheidung 7 (Standardmodus); G-2a/G-2b bleiben vor Inkrement 17 offen. |
| G-3a | Vacuum-Attribute nur `fan_speed`, `fan_speed_list`, `friendly_name`, `supported_features`; keine Auftrags- oder Raumliste. | Helfer bleibt einzige Quelle des Plans; Rückfall für Fremdstarts bleibt (AC-77/78). |
| G-3b | Reihenfolge = Reihenfolge der `segments`-Liste. *(Widerlegt, siehe Nachtrag v0.3.1, B-1.)* | Abweichungen sind fast immer Durchfahrten (F-4). |
| G-3c | `repeat: 2` bei `[22, 19]` → 22, 22, 19, 19 (je Raum hintereinander). | Ein Raum bleibt über alle Durchgänge „läuft“; kein Wiedereintritt nötig (AC-75). |
| G-3d | „Aktueller Raum“ meldet auch Durchfahrtsräume. Werte entsprechen exakt den Namen aus `get_maps`. Dauer der Durchfahrten nicht gemessen. | Namenszuordnung exakt; Verweildauer-Regel (F-4). |
| G-3e | Ende: `cleaning` → `returning` → `docked`. Stopp → `idle`; danach startet `vacuum.start` eine **ganze** Reinigung (`sensor.robert_status` = `cleaning` statt `segment_cleaning`), keine Fortsetzung. Pause → `paused`, Fortsetzen sofort `cleaning`. Fehler: `error` nur ca. 1 s, dann `paused`; Fehlersensor (z. B. `wheels_suspended`) wird bei `paused` wieder `none`. Dock-Aktivitäten (`washing_the_mop`, `emptying_the_bin`, `charging`) nur im Status-Sensor, Vacuum bleibt `docked`. Zeit Befehl → `cleaning` unter wenigen Sekunden. „Zum Dock“ mitten im Lauf: nicht berichtet. | F-3, F-7, F-8; Toleranz 120 s und Zeitgrenze 20 s (AC-90) bleiben. |
| G-3f | Siehe U-5. | F-5. |

### Folgen für die Entscheidungen

- **F-1 Zuordnung Karte ↔ Räume (Entscheidung 2, `core/rooms.ts`):** Ist `name` leer, gilt der
  Kartenname `Map <flag>`, wie ihn Select und Image-Entität bereits nutzen (Plattformfakt Zeile
  „je Karte eine Image-Entität“). Die Räume der ausgewählten Karte stammen aus dem Eintrag, dessen
  (abgeleiteter) Name dem Select-Zustand entspricht; enthält `maps` genau einen Eintrag, wird dieser
  genommen. Ohne Treffer: Leerzustand nach AC-34. Der Mehrkartenfall ist eine Annahme und wird beim
  ersten Nutzer mit zwei Karten geprüft.
- **F-2 Auftragsteilung (Entscheidung 3):** bleibt 3A. G-3a liefert keine Auftragsdaten, der Helfer ist
  weiterhin die einzige geteilte Quelle. Das Format bleibt bei Version 1; der Reinigungsmodus wird
  **nicht** aufgenommen (nicht von ACs verlangt; späterer Erweiterungspunkt über Version 2).
- **F-3 Zustandsmodell des Laufs (Entscheidung 3, `run-correlation.ts`, `run-tracker.ts`):**
  - Laufbeginn unverändert: erster Wechsel aus `docked`/`idle` nach `cleaning`.
  - `error` und `paused` gehören zum Lauf; `error` beendet ihn nicht.
  - Laufende `idle` (Stopp) → „Abgebrochen“.
  - Laufende `returning` → `docked`: Der zuletzt aktive Planraum wird „erledigt“. Sind danach alle
    Planräume erledigt → „Abgeschlossen“, sonst „Abgebrochen“ (deckt „Zum Dock“ mitten im Lauf ab,
    ohne dass G-3e dazu ein Ergebnis braucht). *(Geändert durch F-9: Bei „Abgebrochen“ bleibt der
    laufende Raum „offen“.)*
  - Ein Start nach Stopp ist ein **neuer** Lauf; die bestehende Regel „kein anderer Laufbeginn zwischen
    `t_plan` und `start_lauf`“ verhindert, dass der alte Plan zugeordnet wird. Die Anzeige zeigt dafür den
    Rückfall (AC-119).
  - Dock-Aktivitäten werden für den Lauf nicht ausgewertet (Vacuum bleibt `docked`).
- **F-4 Reihenfolge, Durchfahrten, Wiederholungen (Reducer):** *(Überholt ab v0.3.1, ersetzt durch
  Nachtrag v0.3.1, N-2.)*
  - Ein Planraum wird „läuft“, wenn er der nächste offene Raum in Planreihenfolge ist. Ein anderer
    offener Planraum wird nur dann „läuft“ (mit Hinweis „abweichend von der Reihenfolge“), wenn
    „Aktueller Raum“ ihn **mindestens 60 s** ununterbrochen meldet; vorher gilt er als Durchfahrt
    („unterwegs: <Raum>“, AC-74). Die 60 s sind eine Annahme (Dauer der Durchfahrten nicht gemessen).
  - Ein bereits „erledigter“ Raum wird nicht wieder aktiv; erneutes Melden ist eine Durchfahrt
    (Wiederholungen laufen je Raum hintereinander, G-3c).
  - Der Reducer bleibt rein: Er erhält zusätzlich `now`, damit die Verweildauer auch ohne neues Ereignis
    bewertet wird. Der `RunController` löst dafür höchstens einen Zeitgeber je laufender Durchfahrt aus
    (keine periodische Abfrage).
  - Rückfall (AC-77): Gleiche Verweildauer-Regel; kürzer gemeldete Räume erscheinen nicht als „erledigt“.
- **F-5 Helfer schreiben (Entscheidung 3):** Grenze `min(attributes.max ?? 100, 255)`; zu lang → nicht
  schreiben, Hinweis nach AC-64. Nach erfolgreichem `input_text.set_value` prüft die Karte bis zu 5 s,
  ob der Helferzustand dem geschriebenen Text entspricht; sonst Hinweis „Auftrag konnte nicht geteilt
  werden“ und Rückfall (AC-118). Das Rücklesen blockiert den Start nicht.
- **F-6 Startfehler (AC-41, AC-117):** Wirft `app_segment_clean`, bleibt die Auswahl erhalten, die
  Meldung empfiehlt „Räume neu laden“. Hat die Karte für diesen Start bereits in den Helfer geschrieben,
  leert sie ihn (best effort), damit ein Fremdstart innerhalb der Toleranz den Plan nicht übernimmt.
- **F-7 Fehlertext merken (AC-120):** Der Fehler steht nur ca. 1 s im Sensor. Die Karte merkt sich den
  letzten Fehlerwert ungleich `none` innerhalb des Laufs (live) und lädt beim Öffnen während `paused`
  den Fehler-Sensor in derselben Verlaufsabfrage mit (drittes `entity_id`, keine zusätzliche Abfrage).
  Der gemerkte Text gilt, bis das Vacuum `paused` verlässt.
- **F-8 Stopp, dann Start (AC-119, Nutzerentscheidung 2026-12-22):** Drückt der Nutzer nach einem
  gestoppten Raumlauf im Zustand `idle` auf „Start“, öffnet die Karte einen Dialog mit zwei Aktionen. Die
  erste startet eine ganze Reinigung über `vacuum.start` mit Standardmodus (AC-116). Der Nutzer nennt sie
  „Fortsetzen“; die Beschriftung lautet „Ganze Reinigung starten“, weil das Gerät die Räume nicht
  fortsetzt (G-3e). Die zweite heißt „Zum Dock“ (`vacuum.return_to_base`). Escape bzw. Schließen löst
  nichts aus. Umgesetzt mit dem nativen `<dialog>` (Fokusfalle, Escape) bzw. `ha-dialog`, ohne neue
  Abhängigkeit; Ort `ui/confirm-dialog.ts`. Die Beschriftung bestätigt der Nutzer in der Abnahme. Eine
  Funktion „Restliche Räume reinigen“ ist nicht Teil der Spec (Idee für ein Issue).
- **F-9 Präzisierungen nach Review Inkrement 12 (2026-12-22, `run-reducer.ts`):**
  - Zeitfenster (AC-78): `t_plan` = `started_at` (Sekunden, Browseruhr), `start_lauf` vom HA-Server.
    Regel `−30 s ≤ start_lauf − t_plan ≤ 120 s`, kein anderer Laufbeginn in `[t_plan − 30 s, start_lauf)`.
  - Abbruch (AC-76, ersetzt den Teil „zuletzt aktiver Planraum wird erledigt“ in F-3): Bei jedem Abbruch
    bleibt der laufende Raum „offen“. Nur `returning` → `docked` ohne weitere offene Planräume schließt
    ihn als „erledigt“ („Abgeschlossen“). Grenze: „Zum Dock“ im letzten Planraum wirkt wie ein reguläres
    Ende.
  - Fehlertext (AC-120, ergänzt F-7): sichtbar nur in `error`/`paused`; Verlassen löscht ihn, ein neuer
    Fehler ersetzt ihn.
  - Gleichnamige Planräume (AC-140): Zuordnung nach Planreihenfolge (laufender Raum, sonst nächster
    offener, sonst erster offener mit 60-s-Regel, sonst Durchfahrt).
  - Später Plan (AC-141): Der Reducer bleibt eine reine Funktion von Plan, Ereignisfolge und `now`; trifft
    der Plan nach dem Laufbeginn ein, wird er gegen den letzten Laufbeginn geprüft und die Ereignisfolge
    seit Laufbeginn neu angewendet (Verweildauern aus Ereigniszeitstempeln). **Vertragspflicht für den
    `RunController` (Inkrement 13):** Er liefert dem Reducer alle Vacuum- und Raum-Ereignisse seit dem
    Laufbeginn (Verlauf plus live angehängte), nicht erst ab Eintreffen des Plans, und den Plan, sobald
    der Helfer gelesen ist. Ohne bekannten Laufbeginn keine Planzuordnung (AC-80).
  - Vorgängerzustand (AC-142): `unavailable`/`unknown` werden bei Laufbeginn, Laufende und `returning` →
    `docked` übersprungen; der letzte bekannte andere Zustand zählt.
  - Raum vor dem Laufbeginn (AC-69, AC-73, AC-74; ersetzt das bisherige Verwerfen als „Dock-Rest“): Der
    zuletzt vor dem Laufbeginn gemeldete Raum gilt beim Laufbeginn als gemeldet, Verweildauer ab
    Laufbeginn. Nach Plan nächster offener Raum: sofort „läuft“; anderer offener Planraum: 60-s-Regel;
    sonst Durchfahrt. Ältere Meldungen ändern nichts. **Ergänzung der Vertragspflicht:** Der
    `RunController` liefert zusätzlich die letzte Raum-Meldung vor dem Laufbeginn (bzw. den Raumzustand
    zum Laufbeginn aus dem Verlauf).
  - Pause (AC-73, ergänzt F-3): `paused` → `returning` beendet die Phase „pausiert“. Pausenzeit zählt zur
    60-s-Verweildauer (bewusst akzeptiert; Risiko nur bei langer Pause in einem Durchfahrtsraum).

## Entscheidung 7: Standard-Reinigungsmodus (Nachtrag 2026-12-22)

**Kontext:** Das Select „Reinigungsmodus“ springt nach jedem Lauf auf `vac_and_mop` zurück (G-2 Teil).
Wer z. B. nur saugen will, müsste den Modus vor jedem Start neu setzen. Der Nutzer stuft „Standard-
Reinigungsmodus setzen“ als wichtig ein und zieht es aus v0.4 nach v0.3 vor, mindestens für die
Raumreinigung. Die Spec verlangt: Die Karte speichert nichts außerhalb ihrer Konfiguration und der
optionalen, vom Nutzer angelegten Helfer.

### Optionen

**7A: Kartenkonfiguration `default_cleaning_mode`** (Editor-Feld mit den Optionen des Selects).
- Vorteile: keine zusätzliche Einrichtung; liegt in der serverseitig gespeicherten Dashboard-
  Konfiguration und gilt damit auf allen Geräten gleich; je Karteninstanz verschieden möglich; einfach
  zu testen (reine Konfiguration).
- Nachteile: Ändern nur über den Karteneditor, also in der Regel nur durch Admins; ein Wechsel „heute
  mal wischen“ geht erst mit der Laufauswahl in v0.4.
- Aufwand: S. Risiko: gering.

**7B: Vom Nutzer angelegter Helfer (`input_select`) als Standardquelle.**
- Vorteile: zur Laufzeit von jedem Nutzer und von Automationen änderbar.
- Nachteile: zweiter Helfer zur Einrichtung; Optionen müssen von Hand mit dem Select übereinstimmen
  (Tippfehler führen zu Laufzeitfehlern); weitere Rolle, Validierung, Editorfeld. Mehr Aufwand, ohne
  dass eine AC Laufzeitänderung verlangt.
- Aufwand: M. Risiko: mittel (Abweichung der Optionen).

**7C: Gerätelokaler Speicher (`localStorage`).** Verworfen: verletzt „speichert nichts außerhalb der
Konfiguration“, unterscheidet sich je Gerät.

**7D: Modus im Auftrags-Helfer.** Verworfen: Der Helfer beschreibt einen Lauf, keinen Standard; er wird
bei jedem Start überschrieben.

### Entscheidung (Nutzer, 2026-12-22)

Gewählt: **7B**, entgegen der Empfehlung 7A. Grund: Der Standard soll zur Laufzeit von jedem Nutzer und
von Automationen änderbar sein, nicht nur im Karteneditor. Die Mehrkosten (zweiter Helfer, Abgleich der
Optionen) nimmt der Nutzer in Kauf. Der Schlüssel `default_cleaning_mode` aus dem Entwurf entfällt.

- **Konfiguration:** `cleaning_mode_helper: input_select.<name>` (optional), analog zu `job_helper`. Der
  Helfer gehört zu keinem Gerät und wird deshalb **nicht erkannt**, sondern im Editor ausgewählt
  (Entitätsselektor mit `domain: input_select`). Der Hilfetext nennt Zweck, einmalige Anlage und die
  Optionswerte, die der Helfer haben muss: genau die Optionen des Selects der Rolle `cleaning_mode`
  (am Referenzgerät `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode`). Eine andere Domäne ergibt
  eine Konfigurationsmeldung nach dem Muster von AC-63 (AC-112).
- **Standardwert:** Zustand des Helfers. Gültig ist er nur, wenn er eine Option des Selects
  „Reinigungsmodus“ ist.
- **Anzeigen und Ändern in der Karte:** Im Bereich Raumreinigung zeigt ein Wähler „Standard-
  Reinigungsmodus“ den Helferwert, lokalisiert über die Bezeichnungen des Selects. Angeboten werden nur
  Helferoptionen, die auch Select-Optionen sind. Eine Auswahl ruft `input_select.select_option` am
  Helfer auf (AC-121). Ob Nicht-Admins das dürfen, ist ungeprüft (Annahme für die Abnahme, Risiko 9).
- **Ablauf beim Start** (Raumreinigung und Start-Taste aus `docked`/`idle`, AC-113 und AC-116):
  (1) Weicht der Select-Zustand vom gültigen Standard ab, ruft die Karte `select.select_option` auf.
  (2) Sie wartet, bis der Select-Zustand den Wert zeigt, höchstens 10 s. (3) Erst dann folgen bei einer
  Raumreinigung das Schreiben des Auftrags (Entscheidung 3) und `app_segment_clean`, bei der Start-Taste
  `vacuum.start`. Schlägt (1) fehl oder bleibt (2) aus, sendet die Karte **keinen** Start und meldet den
  Fehler (AC-114, Nutzerentscheidung). Beim „Fortsetzen“ aus `paused` wird das Select nie berührt.
- **Rückfälle:**
  - Kein Helfer konfiguriert: Das Select bleibt unberührt, das Gerät entscheidet (AC-115). Der Wähler
    fehlt.
  - Helfer konfiguriert, aber nicht vorhanden, `unavailable` oder `unknown`: Das Select bleibt
    unberührt, und **vor** dem Start ist ein Hinweis „Standard-Reinigungsmodus nicht verfügbar – das Gerät
    entscheidet“ sichtbar. Es gibt keine stille Abweichung, der Start ist nicht gesperrt (AC-115).
  - Helferwert ist keine Option des Selects, oder das Select fehlt bzw. ist `unavailable`: kein Start,
    Meldung mit dem Wert (AC-114).
  - Keine einzige Helferoption ist eine Select-Option: Leerzustand des Wählers mit dem Hinweis, die
    Optionen des Helfers anzupassen (AC-121).
- **Orte:** `config.ts` und `editor-schema.ts` (neues Feld), `core/default-mode.ts` (reine Funktion:
  Helfer- und Select-Zustand → gültiger Standard, Rückfall oder Fehler), `core/start-plan.ts` (reine
  Schrittfolge), `ActionController` (Ausführung, Wartezustand), `ui/room-picker` (Wähler).
  `ha/services.ts` bekommt zusätzlich `input_select.select_option`. Neue Abhängigkeiten: keine.
- **Folge für v0.4:** AC-42/43 setzen den Reinigungsmodus nicht dauerhaft, sondern wählen den „Modus für
  den nächsten Start“, vorbelegt mit dem Standard aus dem Helfer. Die Karte setzt ihn nach demselben
  Ablauf.
- **Teuer später:** Ein Standard je Raum oder je Karte (Flag) passt nicht in einen einzelnen
  `input_select`. Das bräuchte mehrere Helfer oder ein anderes Format.

### Teststrategie (Nachtrag)

| Schicht | Inhalt |
|---|---|
| Unit | `default-mode`: kein Helfer, Helfer fehlt/`unavailable`, Wert keine Select-Option, Schnittmenge leer; `start-plan`: Reihenfolge Moduswechsel → Bestätigung → Helfer → Start, Zeitgrenze 10 s, Abbruchpfade; Reducer mit Durchfahrt < 60 s und ≥ 60 s, Wiederholungen AABB, Laufenden `idle`, `returning`→`docked` mit offenen Räumen, `error`→`paused`; `rooms` mit leerem Kartennamen; Codec-Grenze 255. |
| Komponente | Editorfeld Helfer und Konfigurationsmeldung; Wähler Standardmodus inkl. Leerzustand und Schreibfehler (AC-121); Rückfall-Hinweis AC-115; Fehlermeldungen AC-114/117; Rücklese-Hinweis AC-118; Dialog AC-119 (Fokus, Escape, Tastatur, keine Aktion ohne Wahl); gemerkter Fehlertext AC-120 (Fake-`hass` mit Zustandsfolgen). |
| E2E (HA-Layer) | Echter `input_select`-Helfer im Test-HA; geprüft wird, dass vor `send_command` bzw. `vacuum.start` genau ein `select_option` erfolgt und der Dialog nach Stopp per Tastatur bedienbar ist. Den Select-Rücksprung simuliert der Mock. |
| Bewusst nicht automatisiert | Wirkung des Modus am Gerät, kurzer Abstand Select → Start, Schreibrecht von Nicht-Admins auf `input_select`, Mehrkartenfall, Mopp-Waschen mitten im Lauf: Abnahme am echten Gerät. |

## Nachtrag: Einstellungsbereich (Inkrement 10c, 2026-12-22)

**Kontext:** Nutzerentscheidung: Wiederholungen (AC-38) und Standardmodus-Wähler (AC-121) wandern in
einen zusammenklappbaren Bereich „Einstellungen“, standardmäßig zu, mit Zusammenfassung in der Kopfzeile;
der Auf-/Zu-Zustand wird je Gerät im Browser gemerkt (Spec AC-128 bis AC-133). Das ist eine UI-Änderung
ohne neue Daten- oder Aufrufwege. Neu ist nur das Speichern einer Ansichtspräferenz.

*Stand nach Review (2026-12-22):* Die Speicherfunktion greift direkt auf `globalThis.localStorage` zu
(statt ein `Storage | undefined` zu injizieren); die Tests ersetzen den Speicher global. Der E2E-Fall
(Bereich aufklappen, Seite neu laden, Bereich bleibt offen) und die Raumreinigungs-E2E (Räume laden,
auswählen, Start, Helfer, Standardmodus) sind für das Release v0.3 als eigenes Inkrement „E2E v0.3“
vorgesehen, nicht Teil von 10c.

### Optionen für den Auf-/Zu-Zustand

- **A: Nur im Speicher der Komponente.** Einfachst, aber nach jedem Neuladen wieder zu; widerspricht dem
  Nutzerwunsch. Verworfen.
- **B: Kartenkonfiguration (`settings_expanded`).** Verworfen: Konfiguration ist serverseitig, gilt für
  alle Geräte und Nutzer und ist nur im Editor (in der Regel nur von Admins) änderbar. Ein Umschalten
  in der Ansicht dürfte die Dashboard-Konfiguration nicht schreiben, und ein Handy soll zu, ein Tablet
  offen bleiben dürfen.
- **C: Helfer.** Verworfen: würde einen dritten Helfer für eine reine Darstellungsfrage verlangen und den
  Zustand für alle Betrachter gleichzeitig umschalten.
- **D: `localStorage` je Vacuum-Entität.** Gewählt.

### Entscheidung

**D.** Schlüssel `roborock-card:settings-open:<vacuum-entity_id>`, Wert `"1"` (offen) oder `"0"` (zu);
jeder andere Wert, fehlender Speicher oder eine Ausnahme beim Lesen/Schreiben ergibt „zu“ bzw. ein
Umschalten nur für die Sitzung, ohne Meldung (AC-133).

**Abgrenzung zu Entscheidung 7C:** 7C verwarf `localStorage` für den Standardmodus, weil der ein
fachlicher Zustand ist, der jeden Start beeinflusst und auf allen Geräten gleich sein muss. Der Auf-/Zu-
Zustand ist dagegen eine Ansichtspräferenz: Er wirkt auf keine Aktion, sein Verlust ist folgenlos (Rückfall
„zu“), und eine Abweichung je Gerät ist gewollt. Er ist deshalb **keine Konfiguration** und fällt nicht
unter „speichert nichts außerhalb der Konfiguration“ (Spec, Daten & Schnittstellen, Nachtrag). Es werden
keine Entitätswerte, Raumdaten oder Kennungen außer der Entitäts-ID im Schlüssel abgelegt.

**Fehler bei zugeklapptem Bereich:** Warnhinweis in der Kopfzeile statt automatischem Aufklappen
(Begründung in AC-131); Startfehler bleiben außerhalb bei der Start-Taste (AC-132).

### Zuschnitt

| Ort | Verantwortung |
|---|---|
| `src/core/settings-summary.ts` (neu, rein) | Wiederholungen und Ergebnis von `default-mode` → Zusammenfassung (`n×`, Modus oder Warnzustand). Kein DOM, kein `hass`. |
| `src/settings-disclosure-store.ts` (neu) | `read(entityId)`/`write(entityId, open)` über ein injiziertes `Storage \| undefined`; fängt alle Ausnahmen ab. |
| `src/ui/rooms-view.ts` | Kopfzeilen-Schaltfläche, `aria-expanded`/`aria-controls`, Inhaltsbereich mit `hidden`, bestehende Regler und Wähler unverändert hineinverschoben. |
| `src/ui/styles.ts`, `src/i18n.ts` | Kurze Höhen-/Drehanimation mit `prefers-reduced-motion`-Abschaltung; Texte „Einstellungen“, „Standardmodus prüfen“ (de/en). |

Datenfluss: Die Kopfzeile liest dieselben Werte wie Regler und Wähler (Auswahlzustand der Karte,
Helfer- und Select-Zustand aus `hass.states` über `default-mode`); neue Entitäten oder Aufrufe gibt es
nicht. Der Auf-/Zu-Zustand ist lokaler Zustand der Karte, beim ersten Rendern aus dem Speicher gelesen und
bei jedem Umschalten geschrieben. Neue Abhängigkeiten: keine (natives `<button>` + `hidden`, kein
`<details>`, weil `aria-controls`, Animation und gesteuertes Wiederherstellen damit einfacher prüfbar sind).

### Teststrategie

| Schicht | Inhalt |
|---|---|
| Unit | `settings-summary`: ohne Helfer, Helfer nicht verfügbar, gültiger Modus, ungültiger Wert, leere Schnittmenge, Schreibfehler; Store: fehlender Speicher, werfendes `getItem`/`setItem`, unlesbarer Wert, getrennte Schlüssel je Entität. |
| Komponente | Standard zu, `aria-expanded`/`aria-controls`, Fokus bleibt nach Enter/Leertaste, zugeklappte Inhalte nicht fokussierbar, Zusammenfassung folgt Helfer- und Wiederholungsänderung, Warnhinweis ohne Auto-Aufklappen, AC-114-Meldung außerhalb, Wiederherstellen aus gefälschtem `Storage`, AC-125-Sperre im Bereich. |
| E2E (HA-Layer) | Einmal: aufklappen, Seite neu laden, Bereich bleibt offen. |
| Bewusst nicht automatisiert | Animationsverlauf und Reduced-Motion-Optik (Sichtprüfung), Verhalten im privaten Modus echter Browser. |

**Teuer später:** Mit v0.4 wächst die Zusammenfassung (Wisch-Modus, Intensität, Saugstärke); ihre Kürzung
auf schmalen Breiten ist dann Aufgabe des UI-Entwurfs. Ein Zustand je Karteninstanz statt je Entität
bräuchte eine stabile Instanzkennung, die HA nicht liefert.

## Nachtrag: Drag & Drop der Reihenfolge (Inkrement 10d, 2026-12-22)

*(Zurückgenommen ab v0.3.1, siehe Nachtrag v0.3.1, N-1.)*

**Kontext:** Nutzerwunsch: Die Reihenfolge-Liste (AC-37) soll zusätzlich per Ziehen umsortierbar sein
(Spec AC-134 bis AC-139). Reine UI-Erweiterung: keine neuen Entitäten, Aufrufe oder Daten; das Ergebnis
ist dieselbe `RoomSelection` wie bei den Tasten. Die Tasten bleiben als Alternative ohne Ziehbewegung
(WCAG 2.5.7) und als Tastatur-/Screenreader-Weg.

### Optionen

- **A: Eigene Umsetzung mit Pointer Events.** Ein Ereignismodell für Maus, Touch und Stift;
  `setPointerCapture` liefert Bewegung und Loslassen auch außerhalb des Griffs; `touch-action: none` nur
  am Griff lässt das Scrollen der Karte sonst unberührt. Aufwand gering (Liste mit wenigen Einträgen,
  nur senkrecht, keine Container-Wechsel). Risiko: Randfälle (Abbruch, zweiter Zeiger) selbst abdecken,
  durch AC-137 und Tests begrenzt.
- **B: HTML5 Drag and Drop (`draggable`, `dragstart`/`drop`).** Verworfen: auf Touch-Geräten (HA
  Companion App, Tablets an der Wand) uneinheitlich bis nicht unterstützt, Auslösung nur über langes
  Drücken, Vorschaubild kaum stilbar, Ereignisse aus dem Shadow DOM umständlich; in happy-dom schlecht
  testbar.
- **C: Bibliothek (z. B. SortableJS).** Verworfen: neue Laufzeitabhängigkeit mit mehreren zehn KB im
  einzigen Release-Asset für eine Liste von wenigen Einträgen; manipuliert das DOM selbst und kollidiert
  mit Lits `repeat`-Rendering (DOM und Zustand laufen auseinander); Bibliotheken auf Basis von HTML5-DnD
  erben die Probleme von B.

### Entscheidung

**A.** Keine neue Abhängigkeit. Der Zustand während des Ziehens ist flüchtiger Ansichtszustand der
Karte; die Auswahl ändert sich erst beim Loslassen und dann über denselben Weg wie die Tasten
(`changeSelection` mit Ansage `rooms_moved`). Visuell: angehobener Eintrag folgt dem Zeiger, eine
Einfügemarke zeigt das Ziel; die übrigen Einträge verschieben sich nicht (keine Layoutmessung je Frame,
einfacher prüfbar). Die Mittelpunkte der Einträge werden beim Ziehbeginn relativ zur Liste gemessen,
die Lage der Liste bei jeder Bewegung neu gelesen (verträgt Scrollen per Mausrad während des Ziehens).

### Zuschnitt

| Ort | Verantwortung |
|---|---|
| `src/core/room-selection.ts` | Neu, rein: `moveRoomTo(selection, id, index): number[]` (Index wird auf `0..n-1` begrenzt; nicht ausgewählte ID oder gleicher Index ergibt eine unveränderte Kopie) und `dropIndex(midpoints: readonly number[], from: number, y: number): number` (Anzahl der Einträge `j ≠ from` mit Mitte `< y`, also der Endindex nach dem Verschieben). Kein DOM. |
| `src/ui/order-drag.ts` (neu) | Als Lit-`ReactiveController` (`OrderDrag`): Zustandsmaschine `idle → pressed → dragging` je Zeiger-ID, Schwelle 4 px. Zeigererfassung (`setPointerCapture`) schon beim Pointerdown, damit ein Loslassen außerhalb des Griffs ihn erreicht; eine Bewegung mit `buttons === 0` beendet Druck oder Ziehen ohne Ablegen. Escape-Listener in der Capture-Phase mit `stopPropagation`, nur während des Ziehens (schließt keinen umgebenden Dialog). `pointercancel`/`lostpointercapture` → Abbruch. Optionen: `isLocked()` und `onDrop(id, index)` (nur bei geänderter Position); der Ansichtszustand (`view`) kommt vom Controller. Die Einträge werden direkt im DOM gemessen (`getBoundingClientRect`, Mittelpunkte relativ zur Liste), die Listenlage bei jeder Bewegung neu gelesen. Das Zurückgleiten endet per `transitionend` oder Timer (220 ms), je nachdem, was zuerst eintritt. |
| `src/ui/rooms-view.ts` | Griff je Eintrag (nur bei ≥ 2 Einträgen, `aria-hidden`, kein `tabindex`), Klassen für angehoben/gesperrt, Einfügemarke aus dem übergebenen Ziehzustand. Tasten unverändert. |
| `src/roborock-card.ts` | Hält den Ziehzustand, sperrt bei `startingRooms`, bricht ab bei Änderung von Auswahl, Raumliste oder Startbeginn (AC-137, AC-138), Commit über `moveRoomTo` + `changeSelection`. |
| `src/ui/styles.ts` | Griff ≥ 44 px, `touch-action: none` nur am Griff, Anhebung über bestehende Tiefen-Tokens, Einfügemarke in `--primary-color`, Übergang ≤ 200 ms mit `prefers-reduced-motion`-Abschaltung. Keine neuen i18n-Texte. |

### Teststrategie

| Schicht | Inhalt |
|---|---|
| Unit | `moveRoomTo`: nach vorn, nach hinten, an die Ränder, Index außerhalb, unbekannte ID, gleicher Index. `dropIndex`: oberhalb/unterhalb aller, genau auf einer Mitte, Ausgangseintrag wird nicht mitgezählt. |
| Komponente (happy-dom) | Synthetische `PointerEvent`s am Griff mit vorgegebenen Rechtecken: Schwelle, Commit mit Reihenfolge, Chip-Positionen und Ansage, gleicher Platz ohne Ansage, Escape/`pointercancel`, zweiter Zeiger ignoriert, Sperre und Abbruch bei AC-125, Abbruch bei Auswahländerung, Griff fehlt bei einem Raum, Griff `aria-hidden` und nicht fokussierbar, Start nach Ziehen sendet die neue Reihenfolge. |
| E2E (HA-Layer) | Einmal im Inkrement „E2E v0.3“: zwei Räume per Maus umsortieren, Start-Aufruf enthält die neue Reihenfolge. |
| Bewusst nicht automatisiert | Touch auf echten Geräten (iOS/Android Companion App), Scrollverhalten neben dem Griff, Animationsverlauf und Reduced Motion: Sichtprüfung durch `ui-designer`. |

**Teuer später:** Automatisches Scrollen am Rand, Ziehen in einem Raster (z. B. Chips) oder zwischen
Listen würde die reine Senkrecht-Logik von `dropIndex` sprengen; dann wäre eine Bibliothek erneut
abzuwägen (neuer ADR-Nachtrag).

## Nachtrag: Inkrement 13: RunController (2026-12-22)

- **Ort (Ist-Stand):** `cards/roborock/src/run-controller.ts` statt `src/controllers/`; History-Zugriff in
  `src/ha/history.ts`. Der Modulzuschnitt in Entscheidung 1 gilt insoweit als überholt.
- **History-Abfrage:** WebSocket `history/history_during_period` mit `start_time`, `entity_ids` (Vacuum,
  Raum-, Status- und Fehler-Sensor; den Status-Sensor zusätzlich wegen F-8), `minimal_response: true`,
  `no_attributes: true`, `significant_changes_only: false`, `include_start_time_state` auf Standard
  (`true`). Die Antwort ist komprimiert: `s`, `lu`, `lc?` (`lc` nur, wenn ≠ `lu`). Zeitbasis
  ist `lc ?? lu` in Sekunden (gegen die HA-Core-Doku geprüft).
- **Fenster:** `min(planAt, vacuumAt) − 60 s`. `planAt` zählt nur, wenn es höchstens 120 s vor
  `last_changed` des Vacuum liegt. Ist ein Lauf aktiv, aber kein Laufbeginn sichtbar, wird das Fenster
  einmalig um 6 h erweitert. **Offen (Inkrement 14 / AC-81):** Lädt die Karte nach dem Laufende neu,
  zeigt sie den abgeschlossenen Lauf nicht mehr, weil das Fenster erst bei `last_changed` des Andockens
  beginnt.
- **Zeit-Versatz Browser/Server:** Zeitbasis ist `last_changed`. Versatz = Minimum von
  (Browserzeit − `last_changed`) über alle Zustände. Geht der Browser nach, wird ab 15 s korrigiert. Geht
  er vor, wird nur aus live eintreffenden Zustandswechseln korrigiert (nicht aus Erstzuständen, sonst
  gälte deren Alter als Versatz), und erst ab 80 s (DWELL + 20 s). Bekannte Grenze: Liegt der Vorlauf des
  Browsers zwischen 15 und 80 s, bleibt er unkorrigiert. Reset bei Entitätswechsel und Trennen/Verbinden
  der Karte (nicht beim Abbruch der HA-Verbindung). Behoben in Inkrement 13a: Ein Live-Wert fließt nur
  in die Versatzschätzung ein, wenn der vorige `sync` höchstens 30 s (Browseruhr) zurückliegt, sodass
  eine Lücke im Update-Strom (Tab im Hintergrund, Ruhezustand) keinen falschen Versatz erzeugt. Schonfrist:
  Nach einer erkannten Lücke (>30 s Abstand) zählen Live-Werte weitere 30 s (Browseruhr) nicht, weil
  verspätet gemeldete Änderungen sonst als Versatz erschienen; `reset` setzt Lücken-Zustand zurück.
  Bekannte Grenze: In ruhigen Installationen mit `sync`-Abständen >30 s wird ein Browser-Vorlauf >80 s nie
  korrigiert (konservativ). Ein live
  geänderter Plan wird mit dem neuesten Stempel von Helfer bzw. Kartenauswahl datiert (höchstens die
  korrigierte Browseruhr, mindestens der letzte Ereigniszeitpunkt) und hebt `lastAt` nicht mehr in die
  Zukunft. Weitere bekannte Grenze (Review Inkrement 13, Runde 3, für die Abnahme am Gerät
  beobachten): Geht der Browser nach und sind alle Erstzustände alt, wird erst ab dem ersten
  Live-Wechsel korrigiert.
- **Zeitgeber:** nur bei offenem Planraum und zukünftiger Frist (F-4), keine periodische Abfrage.
- **Ohne lesbare History:** Der Laufbeginn wird aus dem Live-Zustand gebildet, der Plan wird nicht
  zugeordnet, Hinweis `order_unknown`.

## Nachtrag: Offene Punkte nach Inkrement 14 (2026-12-23)

Nicht entschieden, zur Klärung mit dem Auftraggeber (keine Änderung ohne Spec-Anpassung):

- **AC-71/81/67:** Eine nach dem Laufende neu geladene Karte zeigt den abgeschlossenen Lauf nicht mehr
  (Verlaufsfenster beginnt beim Andocken).
- **AC-82:** Bei `docked` und ladendem Verlauf erscheint kein Platzhalter (die Fläche springt beim Laden).
- **AC-119:** Der Stopp-Dialog erscheint nur bei `idle`, Phase `aborted` und vorhandenem Plan. Offen:
  Raumlauf ohne Auftrags-Helfer (kein Plan), Fehler-Abbruch mit Ende in `idle`; außerdem startet ein Start
  während `history === "loading"` (direkt nach dem Öffnen der Karte) ohne Dialog als Ganzreinigung.
- **AC-120:** Bei `paused` ohne abrufbaren Verlauf erscheint kein „Unterbrochen“, weil es sich dann nicht von
  einer normalen Pause unterscheiden lässt.
- **AC-84:** Breites Layout teilt Karte und Auftrag 1fr/1fr (statt 3fr/2fr); Alternative: Auftrag in der
  rechten Spalte unter der Steuerung. Sichtprüfung im Browser und HA-E2E stehen aus.

## Nachtrag: v0.3.1 – Räume ohne Reihenfolge (2026-12-23)

- **Status:** angenommen (Grundlage: vom Nutzer freigegebener Entwurf
  `docs/specs/roborock-card-v0.3.1-entwurf.md`, OE-1 bis OE-7 nach Empfehlung, Vorschläge a bis d).
  Normativ sind die AC in `docs/specs/roborock-card.md` nach Einarbeitung des Entwurfs.
- **Warum ein Nachtrag und keine neue ADR:** Es ändert sich keine Grundentscheidung (Struktur, Helfer
  Format 1, Reducer als reine Funktion, RunController), sondern die Semantik von F-4 und Teile von 10d,
  F-9 und Inkrement 13. Ein Nachtrag hält die Kette an einem Ort nachvollziehbar.

### Kontext: Belege aus den Gerätetests (S8 MaxV Ultra, Debug-Logs, Dezember 2026)

| Beleg | Befund | Folge |
|---|---|---|
| B-1 Reihenfolge | Der Roboter reinigt in der „Ablauf“-Reihenfolge, die in der Roborock-App für die Karte hinterlegt ist. `app_segment_clean` wertet nur die **Menge** `segments` und `repeat` aus; die ID-Reihenfolge im Befehl wird ignoriert (5 von 5 Läufen, Test 5 mit geänderter App-Reihenfolge). Lesen oder Setzen der App-Reihenfolge ist der Karte nicht möglich. | Spike-Ergebnis G-3b ist **widerlegt** (vermutlich Zufallstreffer mit der App-Reihenfolge). Jede Reihenfolge-Bedienung und -Anzeige der Karte ist wirkungslos bzw. falsch. |
| B-2 Raum-Sensor | „Aktueller Raum“ ändert sich nur im Takt der Kartenabrufe der Integration (ca. 34–42 s, erste Meldung ca. 47 s nach Start). Er ist eine **Stichprobe**, keine lückenlose Aufzeichnung. | Eine Mindestdauer von 60 s ist mit dem Takt nicht messbar (Gerätetest 1: Bad 35 s gemeldet, blieb „offen“, Lauf zu Unrecht „Abgebrochen“). |
| B-3 Ende | Kein HA-Signal unterscheidet reguläres Ende von Abbruch: Select-Reset und `returning` → `docked` sind identisch. `complete`/`finish_reason` stehen nur im Reinigungsprotokoll, nicht in einer Entität. | Abschlussregel bleibt `returning` → `docked` ohne offenen Planraum; keine Heuristik über Fortschritt oder letzten Raum. |

### Überholte Aussagen in diesem ADR

Die folgenden Stellen gelten ab v0.3.1 als **überholt** und werden durch diesen Nachtrag ersetzt (Text
bleibt zur Nachvollziehbarkeit stehen):

- **Entscheidung 1, Modulzuschnitt:** `run-tracker.ts` „… Nächster, Abweichung …“ (Ist: `run-reducer.ts`,
  ohne Nächster und Abweichung) und „Abhängigkeiten: Die Umordnung (AC-37) läuft über Auf/Ab-Tasten“.
- **Entscheidung 4, Rückfall G-3b** („AC-73 bleibt (‚abweichend‘)“) und **Spike-Ergebnis G-3b**
  („Reihenfolge = Reihenfolge der `segments`-Liste“): widerlegt durch B-1.
- **Entscheidung 6 und Entscheidung 7, Teststrategie:** Reducer-Fälle „Reihenfolge, Abweichung“ sowie
  „Durchfahrt < 60 s und ≥ 60 s“.
- **Risiko 5:** Milderung „durch die Reihenfolgeregel und die Verweildauer“; neue Bewertung unten.
- **F-4** vollständig (Planreihenfolge, 60-s-Regel, „erledigter Raum wird nicht wieder aktiv“, `now` und
  Zeitgeber, Verweildauer im Rückfall).
- **F-9:** „Gleichnamige Planräume: Zuordnung nach Planreihenfolge … 60-s-Regel“, „Raum vor dem
  Laufbeginn: … nach Plan nächster offener Raum sofort, anderer 60-s-Regel“, „Pause zählt zur
  60-s-Verweildauer“, „Später Plan: … Verweildauern aus Ereigniszeitstempeln“. Gültig bleiben
  Zeitfenster, Abbruch (laufender Raum bleibt „offen“), Fehlertext, Vertragspflichten des RunControllers
  und AC-142.
- **Nachtrag „Drag & Drop der Reihenfolge“ (10d)** vollständig zurückgenommen, ebenso Inkrement 10
  „Reihenfolge“ und Inkrement 12 „Reihenfolge- und Verweildauerregel“ in der Umsetzungsreihenfolge.
- **Nachtrag Inkrement 13:** „erst ab 80 s (DWELL + 20 s)“ (Wert bleibt, Herleitung entfällt, siehe
  N-4), „Zeitgeber: nur bei offenem Planraum und zukünftiger Frist (F-4)“ (entfällt), Hinweis
  `order_unknown` (umbenannt, N-2).
- **Entscheidung 3, Status je Raum** und Kommentar im Codec „Segment ids in cleaning order“: Die
  Segmentliste ist eine Menge (N-3).

### N-1 Reihenfolge-Bedienung: entfernen statt umdeuten

- **A: Vollständig entfernen** (Reihenfolge-Liste, Tasten, `OrderDrag`, `moveRoom`/`moveRoomTo`/
  `dropIndex`/`MoveDirection`, Chip-Nummern, zugehörige Stile, Symbole, i18n-Schlüssel und Tests).
  Vorteile: Karte verspricht nichts, was sie nicht hält; weniger Code, weniger Tab-Stopps. Nachteile:
  Funktionsabbau in einer Patch-Version (Release-Notiz). Aufwand mittel, überwiegend Löschen.
- **B: Bedienung behalten, Hinweis „Reihenfolge legt die App fest“.** Verworfen: widersprüchlich (Bedienung
  ohne Wirkung), verletzt das verbindliche Ziel der Spec.
- **C: Code ruhend hinter einem Schalter behalten**, bis der Spike (N-6) Klarheit bringt. Verworfen:
  Code auf Vorrat, tote Tests; die Git-Historie und Nachtrag 10d genügen als Vorlage.

**Entscheidung: A.** Gewählt-Optik der Chips nach OE-1 (Häkchen statt Zahl, `aria-pressed`, gleiche
Außenmaße), Umsetzung durch `ui-designer`. Kein Hinweis in der Karte (OE-4 A); README „Bekannte Grenzen“
und Release-Notiz erklären die App-Reihenfolge. Risiko: Nutzer suchen die Umordnung; Gegenmittel
Release-Notiz, OE-4 B als Rückweg ohne Architekturänderung.

### N-2 Reducer: „besucht“ ohne 60-s-Regel, Variante B

Regel (AC-69, AC-73 bis AC-76, AC-140): Jede Meldung eines Planraums macht ihn sofort „läuft“, der bisher
laufende wird „erledigt“. Ein „erledigter“ Planraum, der erneut gemeldet wird, wird wieder „läuft“
(Variante B). Räume außerhalb des Plans sind `passing`. Abschluss: `returning` → `docked` und kein
Planraum „offen“; sonst „Abgebrochen“, der laufende Raum wird „offen“ (F-9 bleibt).

Optionen für die Abbildung von „besucht“:

- **A: Aus dem Status ableiten.** Invariante: Während eines aktiven Laufs kehrt keine Zeile nach „offen“
  zurück (`open → running ↔ done`). Damit gilt „offen“ ⇔ „nie besucht“, und die bestehende Regel
  `hasOtherOpenRoom` bewertet den Abschluss unverändert. Erst `finish` setzt bei Abbruch den laufenden
  Raum auf „offen“, also nach der Bewertung. Vorteile: kein neues Feld, Abschlussregel wörtlich wie
  bisher, kleiner Diff. Nachteil: Die Invariante ist implizit. Risiko: Eine spätere Änderung, die eine
  Zeile während des Laufs auf „offen“ zurücksetzt, verfälscht den Abschluss; Gegenmittel: eigener
  Reducer-Test „erledigt → läuft → erledigt, dann `returning` → `docked` = Abgeschlossen“ und ein
  Kommentar an `promote`.
- **B: Eigenes Merkmal `visited` je Planzeile** (Vorschlag im Entwurf-Anhang). Vorteile: explizit,
  unabhängig von künftigen Statusregeln. Nachteile: zweite Wahrheit neben dem Status, die konsistent
  gehalten werden muss (Spätplan-Nachspielen, Abbruch); mehr Code und Tests ohne heutigen Mehrwert.

**Entscheidung: A.** B wird erst nötig, wenn ein Planraum während des Laufs wieder „offen“ werden soll
(z. B. Lesen der App-Reihenfolge, N-6); das ist dann ein lokaler Umbau im Reducer.

Folgen im Reducer (`core/run-reducer.ts`):

- **Entfällt:** `DWELL_SECONDS`, `settle()` (auch vor jedem Ereignis und beim Spätplan-Nachspielen),
  `firstOpenIndex`-Bedingung, `out_of_order`, `RunView.next`, `notice: "out_of_order"`, das Ereignis
  `tick` (aus `RunEvent` entfernt, keine externen Nutzer), Verweildauer in `visitsAfterLeaving`. Der
  Reducer ist rein ereignisgetrieben; `selectRunView` braucht kein `now`.
- **`resolveIndex` (AC-140):** gemeldeter Name → laufende Zeile dieses Namens, sonst erste offene, sonst
  erste erledigte, jeweils in Anzeigereihenfolge; sonst `passing`.
- **`notice`:** nur noch `"plan_unknown" | null` (gleiche Bedingung wie bisher `order_unknown`: kein
  Plan). i18n-Schlüssel `job_plan_unknown` ersetzt `job_order_unknown` (Wortlaut OE-5).
- **`RoomRow.position`:** entfällt (Option „reiner Anzeigeindex“ verworfen: ein Feld, das niemand
  anzeigen darf, lädt zum Wiedereinbau der Nummern ein). Die Ansicht nimmt `segment_id ?? name` als
  Schlüssel; `job_item_label` und `job_item_label_fallback` werden zu einem Schlüssel „{room}, {status}“.
- **Rückfall ohne Plan (AC-77, OE-3 A):** Jeder gemeldete Raum erscheint, in der Reihenfolge der ersten
  Meldung (zeitlich, ohne Nummern; Zeilen springen nicht). Der aktuell gemeldete Raum ist „läuft“, auch
  wenn er schon einmal verlassen wurde (dieselbe Variante-B-Logik wie mit Plan; bisher erschien ein
  erneut gemeldeter Raum dort weiter als „erledigt“). *Hinweis an die Spec-Einarbeitung: Das ist die
  wörtliche Lesart von AC-77 („der aktuell gemeldete als läuft“).*
- **Bleibt:** Laufbeginn/-ende, AC-142-Überbrückung, Planzuordnung mit Toleranzen (AC-78), Spätplan mit
  Nachspielen des Logs (AC-141, jetzt nur noch `onRoom` je Meldung), Raum vor Laufbeginn (AC-69, jetzt
  ohne Sonderregel: gilt als Meldung zum Laufbeginn), Fehlertext, Status-Sensor `cleaning` (F-8).

**Risiken:** (1) Erfasste Durchfahrten und der Dock-Raum werden früher „läuft“/„erledigt“; mit B
korrigiert sich der aktive Raum bei der nächsten Meldung. Rest: Ein vorzeitig besuchter Raum macht „Zum
Dock“ zu „Abgeschlossen“. (2) Ein nie gemeldeter Planraum (kürzer als ein Abruftakt) führt zu
„Abgebrochen“. (3) „x von n erledigt“ kann bei B kurz um eins sinken. Alle drei sind als bekannte Grenzen
der Spec akzeptiert (AC-76) und im README zu nennen.

**Risiko 5 neu bewertet:** Durchfahrten sind nicht mehr gemildert, sondern bewusst in Kauf genommen
(siehe oben); die Abhängigkeit vom Abruftakt ist geringer als bei der 60-s-Regel.

### N-3 Auftrags-Codec und Auswahl: Menge in Format 1

- **A: Format 1 unverändert, kanonische Menge an den Grenzen.** `encodeJob` schreibt die IDs aufsteigend
  und ohne Duplikate; `decodeJob` akzeptiert jede Reihenfolge (v0.3.0-Helfer bleiben gültig, AC-143) und
  liefert die Segmente ebenfalls aufsteigend und ohne Duplikate (Helfer mit doppelter ID von Hand: ID
  einmal, kein Rückfall). `Job.segments` hat damit die Invariante „aufsteigend, eindeutig“. Vorteile:
  keine Migration, keine neue Version, alte und neue Karten lesen einander. Nachteil: v0.3.0-Karten im
  Cache zeigen v0.3.1-Aufträge mit Nummern in ID-Reihenfolge (harmlos, endet mit Neuladen).
- **B: Formatversion 2 mit Mengen-Semantik.** Verworfen: Felder und Syntax ändern sich nicht; eine neue
  Version würde v0.3.0-Karten im Haushalt den Auftrag entziehen (strenger Parser) und bindet die für v0.4
  reservierte Version 2 (Sequenzen).
- **C: Codec unverändert, Sortierung nur in der Anzeige.** Verworfen: Der Helfer schriebe weiter die
  Antippreihenfolge, AC-65/AC-143 verlangen aufsteigend; die Mengen-Semantik läge verstreut.

**Entscheidung: A.** Die Sortierung liegt in **einer** reinen Hilfsfunktion (z. B. `canonicalSegments`
in `core/job-codec.ts`), die auch `buildSegmentCleanCall` nutzt (AC-38: identischer Aufruf unabhängig von
der Antippreihenfolge). `toggleRoom` bleibt; die Auswahl ist intern ein `number[]` ohne Bedeutung der
Reihenfolge (Option „Auswahl immer sortiert halten“ verworfen: zweite Stelle mit derselben Regel, die
Grenzen sind ohnehin zu sortieren). Das Rücklesen des Helfers (F-5) vergleicht mit dem kodierten Text und
bleibt unverändert.

### N-4 Zeitversatz-Grenzwert im RunController

`SKEW_AHEAD_SECONDS` war als `DWELL_SECONDS + 20` (80 s) hergeleitet; mit N-2 entfällt `DWELL_SECONDS`
samt Zeitgeber (`advance`-Timer, `tick`, `TIMER_MARGIN_MS`, `roomAt` soweit nur dafür genutzt).

- **A: Eigene Konstante mit unverändertem Wert 80 s.** Vorteile: keine stille Verhaltensänderung, die
  bestehenden Versatztests bleiben gültig; Begründung neu: deutlich über einem Abruftakt des Raum-Sensors
  (≤ 42 s) plus Zustellverzögerung, damit verspätet zugestellte Live-Wechsel nicht als Vorlauf gelten.
  Nachteil: Die bekannte Lücke (Vorlauf 15–80 s bleibt unkorrigiert) bleibt.
- **B: Neuen Wert festlegen** (z. B. 60 s oder an den Abruftakt gekoppelt). Verworfen für v0.3.1: kein
  Beleg aus Gerätetests, ändert geprüftes Verhalten in einem Release, das nur die Reihenfolge betrifft.
- **C: Vorlauf-Korrektur vereinheitlichen** (Schwelle 15 s wie beim Nachgehen). Verworfen: genau das
  Fehlverhalten, das die getrennte Schwelle verhindert (Alter verspäteter Live-Werte als Versatz).

**Entscheidung: A.** Kommentar ohne Bezug auf die Verweildauer. Ohne 60-s-Regel wirkt ein unkorrigierter
Vorlauf nur noch auf die Planzuordnung (Fenster −30 s/+120 s), das Risiko sinkt.

### N-5 Anzeigereihenfolge der Auftragsliste

- **A: Im Reducer, Planzeilen in Raumlisten-Reihenfolge.** `buildPlan` iteriert `helper.rooms` und nimmt
  die Räume, deren ID im Auftrag steht; jede Auftrags-ID muss weiterhin in der Raumliste vorkommen, sonst
  kein Plan (wie bisher). Vorteile: Liste, kleinste Größe, Screenreader-Text und Spätplan sehen dieselbe
  Ordnung; Geräte mit unterschiedlichem Helferinhalt zeigen dasselbe (AC-67, AC-143); Duplikate fallen
  von selbst weg. Die Raumliste ist durch `core/rooms.ts` bereits nach Segment-ID sortiert, also identisch
  mit der Chip-Reihenfolge.
- **B: In der Ansicht sortieren.** Verworfen: jede Ansicht müsste sortieren, der Reducer lieferte eine
  Ordnung mit verborgener Bedeutung.
- **C: Helferreihenfolge** (Ist-Stand). Verworfen: AC-143.

**Entscheidung: A.** Nicht auf die Codec-Sortierung verlassen (die Raumliste ist die fachliche Quelle;
ändert sich ihre Sortierung, folgt die Liste den Chips).

### N-6 Zukunftspfad: Spike „Reihenfolge aus der App lesen/setzen“ (nicht v0.3.1, nicht entschieden)

Backlog für eine spätere Version. Ablauf laut Entwurf: `vacuum.send_command` mit `command:
get_clean_sequence` über die Entwicklerwerkzeuge, Antwort im Debug-Log der Integration, Vergleich nach
zwei App-Reihenfolgen; Suche nach einem Setzbefehl (python-roborock, App-Verhalten).

Architektonisch offen und vom Spike mitzuklären: `vacuum.send_command` liefert nach den geprüften
Plattformfakten **keine Antwort an das Frontend** (nur `roborock.get_maps` ist mit `SupportsResponse`
registriert). Selbst ein funktionierender Lesebefehl wäre für die Karte also nur über einen neuen
Kanal nutzbar, etwa einen Service mit Antwort oder eine Entität in der Integration (Upstream-Beitrag).
Mögliche spätere Optionen: (a) nur lesen und die App-Reihenfolge im Auftrag anzeigen, (b) lesen und
setzen, (c) dauerhaft ohne Reihenfolge. Jede davon braucht eine Spec-Änderung und einen eigenen
Nachtrag; (a) und (b) heben AC-144 auf und würden N-2 B (`visited`-Merkmal) wahrscheinlich nötig
machen. Bis dahin gilt AC-144.

### Modulzuschnitt (Änderungen)

| Ort | Änderung |
|---|---|
| `src/core/job-codec.ts` | `canonicalSegments`; `encodeJob`/`decodeJob` kanonisch (N-3). |
| `src/core/room-selection.ts` | `moveRoom`, `moveRoomTo`, `dropIndex`, `MoveDirection` entfallen; `buildSegmentCleanCall` sortiert über `canonicalSegments`. |
| `src/core/run-reducer.ts` | N-2, N-5; `RunView` ohne `next`, `position`, `out_of_order`. |
| `src/run-controller.ts` | Zeitgeber und `tick` entfallen; `SKEW_AHEAD_SECONDS = 80` eigenständig (N-4). |
| `src/ui/order-drag.ts` | entfällt. |
| `src/roborock-card.ts`, `src/ui/rooms-view.ts` | Reihenfolge-Liste, Drag-Anbindung, `rooms_moved`-Ansage, Fokus nach Verschieben, Chip-Badge entfallen; Häkchen nach OE-1. |
| `src/ui/run-list-view.ts` | „Nächster“, „abweichend“, Positions-Label entfallen; Hinweis `plan_unknown`; Liste ohne Nummernspalte (`<ol>`/`<ul>` entscheidet `ui-designer`, `role="list"` bleibt). |
| `src/ui/styles.ts`, `src/ui/icons.ts`, `src/i18n.ts` | Reihenfolge-, Drag- und `job-next`-Stile, ungenutzte Symbole und Schlüssel laut Spec entfallen. |

**Datenfluss:** unverändert (Helfer, Vacuum, Raum-, Status- und Fehler-Sensor über `hass` und eine
Verlaufsabfrage). Es entfällt nur der Zeitgeber; Updates kommen ausschließlich über `hass`-Änderungen.

### Teststrategie (Änderungen)

| Schicht | Inhalt |
|---|---|
| Unit | Codec: Schreiben sortiert/ohne Duplikate, Lesen beliebiger Reihenfolge und doppelter ID; `buildSegmentCleanCall` identisch bei unterschiedlicher Antippreihenfolge. Reducer: Planraum nach einer Meldung besucht (35 s), Gerätetest-1-Szenario „Abgeschlossen“, beliebige Besuchsreihenfolge, Helferreihenfolge ohne Einfluss (AC-143), Variante B inkl. Abschluss nach „erledigt → läuft“, AC-140 mit erledigten Gleichnamigen, Rückfall ohne Mindestdauer und mit erneut gemeldetem Raum, Spätplan-Nachspielen. RunController: kein Zeitgeber mehr; Versatzkorrektur weiterhin erst ab 80 s. |
| Komponente | Keine Reihenfolge-Elemente in Raumbereich und Auftragsliste in allen Zuständen (AC-144, de/en, inkl. zugänglicher Namen und Live-Regionen); Chip-Name ohne Position; Zeilen in Raumlisten-Reihenfolge ohne Nummern. |
| E2E (HA-Layer) | `rooms.spec.ts`: Auswahl ohne Nummern, Start mit aufsteigenden `segments` unabhängig von der Antippreihenfolge, Auftragsliste ohne Reihenfolge. |
| Bewusst nicht | Tatsächliche Reinigungsreihenfolge des Roboters (App-gesteuert, außerhalb der Karte); Abruftakt des Sensors (Gerät). |

Gelöscht werden nur Tests, deren Verhalten laut Spec entfällt (Tabelle im Entwurf-Anhang); jede
Löschung im Review mit AC-Verweis.

### Inkremente v0.3.1

Die Nummern 14a bis 14e bezeichnen v0.3.1 (Nachfolger von Inkrement 14, vor v0.4); das v0.4-Inkrement 15
(Selects) behält seine Nummer. Entscheidung des Nutzers: v0.3.1 bleibt ein eigenes Release, nur die Nummern
wurden von 15a–e auf 14a–e geändert, damit sie nicht mit dem v0.4-Inkrement 15 kollidieren. Gegenüber dem
Entwurf-Anhang korrigiert: Die Änderung des `RunView`-Vertrags (14b) bricht `run-list-view.ts` und dessen
Tests; die zwingend nötigen Anpassungen der Ansicht gehören deshalb in 14b, damit `pnpm check` grün
bleibt. 14d ist danach reine Gestaltung. E2E-Fälle, die durch 14c rot würden, passt 14c selbst an.

| Nr. | Inhalt | AC | Abhängig von | ui-designer |
|---|---|---|---|---|
| 14a | Kern Menge: `canonicalSegments`, Codec schreibt/liest kanonisch, sortierter Start-Aufruf, Planzeilen in Raumlisten-Reihenfolge (N-3, N-5) | AC-38, AC-65, AC-143 | – | nein |
| 14b | Reducer und RunController: 60-s-Regel, `settle`, `tick`, Zeitgeber, `out_of_order`, `next`, `position` entfernen; Variante B; Rückfall ohne Mindestdauer; `plan_unknown`; `SKEW_AHEAD_SECONDS` eigenständig; mechanische Anpassung von `run-list-view.ts` (Label ohne Position, Hinweis neu, „Nächster“/„abweichend“ entfernt) | AC-69 bis AC-80, AC-72 (entfällt), AC-140, AC-141 | 14a | nein |
| 14c | Raumbereich: Reihenfolge-Liste, Tasten, `OrderDrag`, Chip-Nummern entfernen; Häkchen nach OE-1; Platzierung Einstellungsbereich; E2E AC-37/Drag entfernen bzw. ersetzen | AC-36, AC-37, AC-124 bis AC-128, AC-134 bis AC-139, AC-144 (Raumbereich) | 14a (parallel zu 14b möglich, gemeinsame Datei `i18n.ts`) | ja (Vorgabe vor Rot, Sichtprüfung) |
| 14d | Auftragsliste gestalten: ohne Nummernspalte, Einzug, kleinste Größe ohne „Nächster“, Screenreader-Text, i18n-Bereinigung | AC-68, AC-84 bis AC-86, AC-144 (Auftragsliste) | 14b | ja (Sichtprüfung) |
| 14e | E2E Auftragsliste und sortierte Segmente, README (Bekannte Grenzen, App-Reihenfolge, Wiederholungen gelten für alle Räume), Version 0.3.1, Spike-Anleitung im Backlog | alle obigen | 14a bis 14d | nein |

Empfohlene Reihenfolge: 14a → 14b → 14c → 14d → 14e. Review mit `opus` bei 14c (Löschumfang über der
250-Zeilen-Schwelle wahrscheinlich) und bei 14e (Abnahme des vollständigen Features).

**Teuer später:** Lesen oder Setzen der App-Reihenfolge (N-6) braucht einen neuen Datenkanal aus der
Integration, eine Spec-Änderung und das explizite `visited`-Merkmal. Eine echte Ende-Erkennung (B-3)
ebenso nur über eine neue Entität bzw. einen Service der Integration.

## Nachtrag: v0.3.2 – Lauf-Anzeige: Verwerfen, Wartezustand, Sortierung, Ergebnis nach Neuladen, Endzeit (2026-12-23)

- **Status:** angenommen (Grundlage: vom Nutzer freigegebener Entwurf
  `docs/specs/roborock-card-v0.3.2-entwurf.md`, OE-1 bis OE-4 entschieden am 2026-12-23). Normativ sind
  die AC in `docs/specs/roborock-card.md` nach Einarbeitung des Entwurfs (AC-145 bis AC-166, geänderte
  AC-67 bis AC-85 und AC-140).
- **Warum ein Nachtrag:** Grundentscheidungen bleiben (Reducer als reine Funktion, ein `RunController`,
  Helfer Format 1, Rollen über das Gerät). Es ändern sich die Vorwert-Regel aus N-2, die Darstellung des
  Rückfalls, die Zeilenreihenfolge aus N-5 (nur in der Anzeige), das Verlaufsfenster aus Nachtrag 13,
  und es kommt eine Rolle hinzu.
- **Plattformfakt geprüft (HA Core `roborock/sensor.py`, Zweig `dev`, 2026-12-23):** Die Integration
  liefert zwei Zeitstempel-Sensoren je Gerät, `last_clean_start` und `last_clean_end` (beide
  `device_class: timestamp`, `translation_key` gleich dem Schlüssel, Quelle `last_clean_record`). Die
  Gerätklasse allein ist also **nicht eindeutig**; das Merkmal ist `translation_key: last_clean_end`.
  Am Referenzgerät in der Abnahme zu bestätigen.

### Überholte Aussagen in diesem ADR

Text bleibt stehen, gilt ab v0.3.2 als ersetzt:

- **N-2, „Bleibt“:** „Raum vor Laufbeginn (AC-69, jetzt ohne Sonderregel: gilt als Meldung zum
  Laufbeginn)“ → V-2. **N-2, „Entfällt“:** „das Ereignis `tick` … Der Reducer ist rein
  ereignisgetrieben“ → V-2 (neues Ereignis `clock`, eng begrenzt). **N-2, Rückfall ohne Plan (OE-3 A):**
  Zeilen aus `visits` → V-1 (keine Raumliste).
- **N-5** gilt nur noch für die Ordnung der Planzeilen **im Zustand** (Grundlage von AC-140); die
  Anzeigereihenfolge regelt V-4.
- **Nachtrag v0.3.1, Datenfluss:** „Es entfällt nur der Zeitgeber; Updates kommen ausschließlich über
  `hass`-Änderungen“ und Kommentar im `RunController` „there is no timer“ → V-2.
- **Nachtrag Inkrement 13, Fenster** (Plan zählt nur, wenn ≤ 120 s vor `last_changed` des Vacuum) und
  **Offene Punkte nach Inkrement 14, AC-71/81/67** → V-3 (gelöst). **AC-82** (kein Platzhalter bei
  `docked`) ist durch die Spec-Annahme zu AC-155 als gewollt festgehalten.

### V-1 Laufwechsel, Wartezustand und Startfrist (AC-145, AC-147, AC-153, AC-161, AC-166)

Der Laufwechsel auf anderen Geräten (AC-145) ist schon heute erfüllt: `startRun` ersetzt den alten `run`
vollständig. Offen sind der Wartezustand, das Verwerfen auf dem startenden Gerät **vor** dem Laufbeginn
und das Zurückfallen nach der Startfrist.

- **A: Absicht als Reducer-Ereignis `launch`.** Die Karte meldet nach erfolgreicher Rückkehr des
  Start-Aufrufs (AC-41) über den Controller `{ type: "launch", at, job, rooms }` (`job` = geschriebener
  Auftrag oder `null`, wenn der Helfer nicht geschrieben wurde; `at` = korrigierte Serverzeit). Der
  Reducer merkt sich `launch` mit Frist `at + START_GRACE_SECONDS` (90 s). Solange `launch` gesetzt und
  kein Lauf aktiv ist, liefert `selectRunView` den Wartezustand mit den Zeilen aus `job`/`rooms` (alle
  „offen“, Aufbau über dieselbe Hilfsfunktion wie `buildPlan`, ohne Alters- und Statusprüfung) bzw. ohne
  Liste mit `plan_unknown`. `startRun` löscht `launch` (danach gilt AC-78 unverändert); ein `clock`-
  Ereignis nach Fristende löscht es ebenfalls, dann erscheint wieder der alte Zustand (das alte `run` wird
  bis zum Laufbeginn **nicht** überschrieben, nur verdeckt). Vorteile: eine Wahrheit für die Ansicht,
  Startfrist und Vorwert-Frist teilen sich einen Zeitmechanismus (V-2), alles als Ereignisfolge
  testbar. Nachteile: Der Reducer bekommt ein nicht aus HA beobachtetes Ereignis; der Controller muss
  `launch` beim Nachspielen des Verlaufs erneut einspeisen. Aufwand klein bis mittel.
- **B: Überlagerung im `RunController`.** Der Controller hält `pendingLaunch` samt Zeitgeber und setzt
  über eine reine Funktion eine Warteansicht über `selectRunView`. Vorteile: Reducer bleibt rein „HA-
  beobachtet“. Nachteile: zwei Zeitmechanismen (Startfrist im Controller, Vorwert-Frist über den
  Reducer), Ende der Überlagerung muss den Laufbeginn aus der Ansicht erraten; Regeln liegen verteilt.
- **C: Überlagerung in der Karte** (`roborock-card.ts` tauscht `view` vor `renderRunList`). Verworfen:
  Logik in der Komponente, schwer testbar, kollidiert mit Ansage und Stopp-Dialog, die `view` lesen.

**Entscheidung: A.** Ein gescheiterter Start-Aufruf meldet kein `launch` (altes Ergebnis bleibt). Neue
Phasen in `RunPhase`: `"starting"` (nur `launch`, Roboter noch nicht im Lauf; der Stopp-Dialog und andere
Leser von `phase` werten ihn nicht als Lauf) und `"ended"` (Ende ohne Plan über `returning` → `docked`,
AC-153; jedes andere Ende ohne Plan bleibt `"aborted"`). Neues Feld `RunView.waiting: boolean` (Phase
`starting`, oder Lauf aktiv ohne echte Raummeldung). Die Endzeit hängt an `phase ∈ {completed, aborted,
ended}`; `starting` und aktive Phasen zeigen keine (AC-161).

**Rückfall ohne Plan (AC-77, AC-80):** `rowsOf` liefert ohne Plan **keine** Zeilen; `current` ist ohne Plan
der zuletzt echt gemeldete Raum (`reported`), nicht mehr eine „läuft“-Zeile. `visits` entfällt als
Anzeigequelle; `log` bleibt für das Nachziehen des Plans (AC-141, AC-163). Der Hinweis
`job_done_unknown` entfällt.

### V-2 Vorwert und Vorwert-Frist im reinen Reducer (AC-69, AC-74, AC-76, AC-146, AC-148, AC-149, AC-163 bis AC-165)

Zustand je Lauf: `prior` (Vorwert oder `null`), `prior_open` (Vorwert noch nicht entschieden),
`cleaning_since` (Beginn des aktuellen `cleaning`-Abschnitts oder `null`) und `cleaning_spent`
(angesammelte Sekunden). Die Frist endet bei `cleaning_since + PRIOR_GRACE_SECONDS − cleaning_spent`
(nur solange `cleaning_since` gesetzt ist). Pause, Fehler und `returning` schließen den Abschnitt
(AC-165). Ein Raumwert `≠ prior` und `≠ null` vor Fristende ist die erste echte Meldung und schließt den
Vorwert endgültig aus; `null`/`unknown`/`unavailable` und der unveränderte Vorwert ändern nichts.
Wichtig: Der Vorwert kommt aus einem neuen Feld „Raumwert jetzt“ (letzter normalisierter Sensorwert,
unabhängig vom Lauf); das heutige `last_room` wird beim Laufende auf `null` gesetzt und verlöre so den
Wert, den der Sensor nach dem Andocken behält (Ursache von Problem 2 und Voraussetzung für den
Dock-Raum-Fall).

- **A: Zeit als Ereignis.** Neues Ereignis `{ type: "clock", at }` und eine reine Funktion
  `nextDeadline(state): number | null` (früheste von Vorwert-Frist und Startfrist). Vor jedem Ereignis
  mit `at ≥ Fristende` wertet der Reducer den Vorwert **zum Fristende** als Meldung (eine einzige,
  einmalige Prüfung je Lauf, kein allgemeines `settle`). Dadurch liefern Live-Verfolgung, Neuladen und
  zweites Gerät dieselbe Folge (AC-148, AC-165): Beim Nachspielen genügt das nächste Verlaufsereignis
  nach dem Fristende, live das `clock`-Ereignis des Controllers. Vorteile: Reducer bleibt rein und
  deterministisch, Prüfbeispiele aus AC-164/AC-165 sind reine Ereignisfolgen. Nachteile: ein Zeitgeber
  im Controller kehrt zurück. Aufwand mittel.
- **B: Controller erzeugt bei Fristablauf ein künstliches `room`-Ereignis mit dem Vorwert.** Verworfen:
  Der Reducer würde den unveränderten Vorwert als „keine Änderung“ verwerfen (Sonderkennzeichen nötig);
  Pause-Anrechnung und Wartezustand müsste der Controller nachbauen, auch beim Nachspielen des Verlaufs.
- **C: `now` als Parameter von `selectRunView`.** Verworfen: Der gewertete Vorwert hat Folgen im Zustand
  (er wird später „erledigt“, zählt für „Abgeschlossen“); eine reine Projektion kann das nicht abbilden.

**Entscheidung: A.** Benannte Konstanten im Reducer: `PRIOR_GRACE_SECONDS = 85`,
`START_GRACE_SECONDS = 90`. Der Controller hält **höchstens einen** Zeitgeber für `nextDeadline`
(Serverzeit, umgerechnet über `serverNow()`), speist beim Auslösen `{ type: "clock", at: deadline }`
ein (genau das Fristende, kein Sicherheitsabstand nötig, weil der Reducer zum Fristende wertet und
`lastAt` so nicht über Serverstempel hinaus wächst), stellt ihn nach jedem `feed`/`replay` neu und räumt
ihn bei `reset`/`hostDisconnected` ab. Nach dem Nachspielen speist er das `clock`-Ereignis nur dann
sofort ein, wenn `nextDeadline` ≤ jetzt (`serverNow()`) ist (Karte nach Fristende geöffnet, Sensor
unverändert, AC-165); sonst stellt er den Zeitgeber.

**Verhältnis zu `tick`/`DWELL_SECONDS` aus v0.3.1:** Dort galt eine Mindestdauer für **jeden**
Raumwechsel, gemessen an einer Stichprobe, die das nicht hergibt (B-2). `clock` dient hier nur zwei
festen Fristen (Vorwert einmal je Lauf, Startfrist einmal je Start); Raumwechsel bleiben ohne
Mindestdauer (AC-73). Bewusst ein neuer Name statt `tick` und keine Wiederverwendung der alten
Konstante, damit niemand die 60-s-Regel „wiederherstellt“.

**Ohne Verlauf (AC-149):** `fallBack` synthetisiert den Laufbeginn heute aus `last_changed` des Vacuum;
ein Raumwert mit älterem Stempel würde dann zum Vorwert. Der Controller speist den Raumwert deshalb mit
`at = max(Raumstempel, synthetischer Laufbeginn)` **nach** dem Laufbeginn ein, damit er als echte
Meldung gilt. Hat die Karte den Laufbeginn live gesehen, gilt V-2 unverändert ab dort.

### V-3 Ergebnis nach Neuladen: Verlaufsfenster ab Planbeginn (AC-67, AC-71, AC-81, AC-154, AC-155)

- **A: Ein Abruf, Fenster ab `started_at` des Helfers ohne Obergrenze.** `windowStart` =
  `min(planAt, vacuumAt) − WINDOW_LEAD_SECONDS` (60 s), sobald der Helfer einen lesbaren Auftrag hält;
  die 120-s-Plausibilitätsgrenze für das Fenster entfällt (die Zuordnung prüft AC-78 im Reducer
  unverändert). 60 s Vorlauf decken die AC-78-Toleranz (Laufbeginn bis 30 s vor `started_at`) und
  liefern über `include_start_time_state` den Sensorwert zum Laufbeginn (Vorwert). Abfrage weiter mit
  `minimal_response` und `no_attributes`. Vorteile: kein zusätzlicher Abruf, kleinste Änderung
  (`windowStart` und Kommentar), dieselbe Nachspiel-Logik für aktiv und beendet. Nachteile: Datenmenge
  wächst mit dem Planalter.
- **B: Zweiter, gezielter Abruf nur im Ruhezustand** (erst Normalfenster; zeigt es keinen Lauf und hält
  der Helfer einen Plan, ein zweiter Abruf ab Planbeginn). Vorteile: im aktiven Fall unverändert.
  Nachteile: zwei Ladeschritte, zusätzlicher Zustand im Controller, gleiche Datenmenge im Ruhefall.
- **C: Feste Obergrenze (z. B. 7 Tage).** Verworfen: Die Spec verlangt ausdrücklich keine feste Grenze.
  **D: Ergebnis speichern** (Helfer, Browser): von der Spec ausgeschlossen.

**Entscheidung: A.** Dazu zwei Regeln im Controller:

1. **Ergebnis ohne Plan nur live (AC-154, AC-155):** Liefert das Nachspielen des Verlaufs einen beendeten
   Lauf ohne Plan (Fremdstart, Plan gehört nicht zum letzten Lauf, später Plan nach Laufende), blendet der
   Controller ihn aus (Ansicht `none`, bis ein neuer Lauf beginnt). Ein live beobachtetes Ende bleibt
   sichtbar. Ohne diese Regel zeigte das breitere Fenster nach dem Neuladen fremde Läufe als „Lauf
   beendet“.
2. **Recorder kürzer als das Planalter:** Fehlt der Laufbeginn im Verlauf, findet der Reducer keinen Lauf
   und die Ansicht bleibt `none` (AC-81); ist der Verlauf gar nicht lesbar, gilt `fallBack` (AC-80). Eine
   eigene Erkennung „unvollständig“ ist nicht nötig.

`WIDEN_SECONDS` (6 h) bleibt nur für den aktiven Fall ohne sichtbaren Laufbeginn (Fremdstart ohne Plan,
Plan nicht lesbar); im Ruhezustand wird nicht erweitert. Neues Feld `RunView.started_at` (Serverzeit des
Laufbeginns oder `null`) für AC-159.

**Wechselwirkung mit dem Zeitversatz-Code (nicht aufräumen, Spec):** `started_at` stammt aus der
Browseruhr des startenden Geräts; ein Vorlauf bis ca. 30 s fängt der 60-s-Vorlauf des Fensters wie bisher
ab. Neu wirkt der **unkorrigierte Browser-Vorlauf von 15 bis 80 s** (Nachtrag 13, N-4) auf die
Vorwert-Frist: Der Zeitgeber feuert um diesen Betrag zu früh, der Vorwert kann live vor der ersten echten
Meldung (ca. 47 s) gewertet werden, und eine danach eintreffende Meldung wird hinter das Fristende
einsortiert. **Auch Neuladen heilt das nicht:** Nach dem Nachspielen vergleicht der Controller
`nextDeadline` mit `serverNow()`, und das ist bei nicht korrigiertem Vorlauf zu spät (Beispiel: Server bei
T+30, Browser bei T+90 → das Fristende T+85 gilt als erreicht, `clock` wird sofort eingespeist; eine
echte Meldung bei T+47 sortiert sich dahinter ein, entgegen dem AC-164-Beispiel „Gästezimmer erscheint
zu keinem Zeitpunkt“). Startfrist analog bis zu 80 s zu früh. Bewertung siehe Risiken.

### V-4 Sortierung der Auftragsliste (AC-68, AC-140, AC-150 bis AC-152)

- **A: In `selectRunView`.** Stabile Sortierung der Zeilen nach Rang (`running` 0, `open` 1, `done` 2);
  der Zustand behält die Planzeilen in Raumlisten-Reihenfolge (N-5), daher ist die Sortierung innerhalb
  der Gruppen automatisch nach Raumliste. `resolveIndex` arbeitet weiter auf dem Zustand und hängt damit
  nicht von der Sortierung ab (AC-140). Vorteile: Liste, kleinste Größe, zugängliche Namen und alle
  Geräte sehen dieselbe Ordnung (AC-151); reine Funktion, einfach testbar.
- **B: In `run-list-view.ts`.** Verworfen aus demselben Grund wie N-5 B (jede Ansicht sortiert selbst).
- **C: Zeilen im Zustand umordnen.** Verworfen: verfälscht AC-140 (Gleichnamige je nach Status) und das
  Nachziehen des Plans.

**Entscheidung: A.** A11y: Die Liste bleibt ein `repeat` mit Schlüssel `segment_id ?? name`, sodass Lit
Knoten verschiebt statt neu erzeugt; DOM-Reihenfolge = sichtbare Reihenfolge (keine CSS-`order`,
kein Grid-Platzieren). Die Zeilen sind nicht fokussierbar, Fokus geht also nicht verloren. Die
Live-Region bleibt ein Knoten und sagt nur den Wechsel des aktiven Raums an (AC-87), nicht die Umordnung
und nicht den Wartezustand (AC-147). Eine Umordnungs-Animation ist optional: falls der `ui-designer` sie
will, per Web Animations API (FLIP, ≤ 300 ms, keine neue Abhängigkeit) und abgeschaltet bei
`prefers-reduced-motion: reduce`; sonst sofort.

### V-5 Rolle `last_clean_end` und Anzeige der Endzeit (AC-156 bis AC-162)

- **A: Neue Rolle nach bestehendem Muster.** `ROLES` erhält `last_clean_end`; Regel in `core/roles.ts`
  `{ domain: "sensor", translation_key: "last_clean_end" }` auf dem Vacuum-Gerät (nie ein anderes Gerät,
  AC-156); Editorfeld über `ROLE_DOMAIN`/`ROLE_LABEL` („Letztes Reinigungsende“, Auswahl auf `sensor` und
  Integration `roborock`, wie die anderen Rollen); YAML-Validierung über das generische
  `validateEntities` (nennt `entities.last_clean_end` und den erwarteten Wert, AC-157). Vorteile: kein
  neuer Mechanismus, Überschreibung und „geleertes Feld = nicht gesetzt“ gelten automatisch.
- **B: Erkennung über `device_class: timestamp`.** Verworfen: `last_clean_start` hat dieselbe Gerätklasse
  (Plattformfakt oben), Treffer wäre zufällig.
- **C: Endzeit aus dem Verlauf (Zeitpunkt `returning`).** Verworfen: Die Spec verlangt den Gerätesensor;
  der Verlauf kennt nur die HA-Sicht.

**Entscheidung: A.** Anzeige-Logik getrennt in zwei reine Teile:

- `core/end-time.ts`: `endTimeOf(state, startedAt): number | null` – nur ISO-Zeitstempel **mit**
  Zeitzonenangabe (`Z` oder `±hh:mm`), sonst `null` (AC-160); `null`, wenn `startedAt` fehlt oder
  `E < B` (AC-159). Keine Toleranz (Spec-Annahme). Die Phase prüft der Aufrufer (AC-161).
- Formatierung (`ui/` oder `i18n.ts`): `Intl.DateTimeFormat` mit `hass.locale.language`,
  `hass.locale.time_format` (`12`/`24`/Sprache/System) und Zeitzone nach `hass.locale.time_zone`
  (`server` → `hass.config.time_zone`, sonst Browser); Jahr nur, wenn es in dieser Zeitzone vom aktuellen
  abweicht (AC-158). Der `Hass`-Typ in `types.ts` wird um `locale` und `config.time_zone` ergänzt (beide
  optional, Rückfall: Sprache der Karte, Browserzeitzone). Keine neue Abhängigkeit.

Der Endzeit-Sensor ist **nicht** Teil der Verlaufsabfrage und nicht von `roleIds` (sonst startete der
Controller bei seiner Zuordnung neu); er wird live aus `hass.states` gelesen. Das reicht auch nach dem
Neuladen, weil nur der letzte Wert zählt und B aus dem Verlauf kommt.

### Modulzuschnitt (Änderungen)

| Ort | Änderung |
|---|---|
| `src/core/run-reducer.ts` | Ereignisse `clock`, `launch`; `nextDeadline`; Vorwert und Frist (V-2); Phasen `starting`, `ended`; `RunView.waiting`, `RunView.started_at`; Rückfall ohne Zeilen; Sortierung in `selectRunView` (V-4); Konstanten `PRIOR_GRACE_SECONDS`, `START_GRACE_SECONDS`; Vertragskommentar neu. |
| `src/run-controller.ts` | ein Zeitgeber für `nextDeadline`; `launch(job, rooms)`, Wiedereinspeisen beim Nachspielen; `windowStart` ab Planbeginn; Ausblenden nachgespielter Ergebnisse ohne Plan; Raumwert in `fallBack` nach dem Laufbeginn. Zeitversatz-Code unverändert. |
| `src/roborock-card.ts` | ruft nach erfolgreichem Start-Aufruf `runController.launch(...)`; reicht Endzeit und Locale an die Auftragsanzeige. |
| `src/core/roles.ts`, `src/types.ts`, `src/editor-schema.ts` | Rolle `last_clean_end`; `Hass.locale`, `Hass.config`. |
| `src/core/end-time.ts` (neu) | Endzeit-Regel (V-5). |
| `src/ui/run-list-view.ts`, `src/ui/styles.ts`, `src/ui/icons.ts`, `src/i18n.ts` | Wartehinweis, Pille „Lauf beendet“ mit neutralem Symbol, Endzeitzeile, kleinste Größe; Schlüssel laut Spec (`job_done_unknown` entfällt). |

`packages/` bleibt unberührt (nichts wird zweimal gebraucht).

### Datenfluss und Zustand (Änderungen)

`hass`-Updates → `RunController.sync` → Ereignisse (Vacuum, Raum, Status, Fehler, Plan) → Reducer.
Neu: (1) `clock` aus dem einen Zeitgeber, (2) `launch` aus der Karte nach dem Start-Aufruf, (3) Verlauf
einmal je Laden ab `min(Planbeginn, letzte Vacuum-Änderung) − 60 s`, (4) Endzeit-Sensor live aus
`hass.states` außerhalb des Reducers. Die Ansicht entsteht weiter nur aus `selectRunView` plus
`endTimeOf`.

### Teststrategie (Änderungen)

| Schicht | Inhalt |
|---|---|
| Unit (Reducer) | Prüfbeispiele AC-164 (Dock-Raum zuerst, Wechsel vor Fristablauf, kurzer Lauf), AC-165 (30 s + Pause + 55 s; Ende über `returning` vor Fristende), AC-146 (X → Y → X, X → `unavailable` → X, Vorwert „kein Raum“), Vorwert nach Laufende des Vorlaufs erhalten, Frist beim Nachspielen ohne `clock` (Ereignis nach Fristende), AC-163 (Spätplan im Wartezustand, Frist nicht neu), AC-153 („Lauf beendet“ nur über `returning` → `docked`), AC-77 ohne Zeilen, AC-150/AC-151 (Beispiel aus der Spec, unterschiedliche Helferreihenfolge), AC-140 unabhängig von der Sortierung, `launch` (Wartezustand, `startRun` löscht, Fristende stellt alten Zustand her), `nextDeadline`. Bestehende Tests der alten Vorwert-Regel und „erledigt“ im Rückfall werden mit AC-Verweis angepasst. |
| Unit (sonst) | `endTimeOf` (ohne Zeitzone, leer, `unavailable`, E < B, E = B, B unbekannt); Formatierung (de/en, 12/24 h, Zeitzone Server/lokal, Jahreswechsel); Rollenauflösung `last_clean_end` (nicht `last_clean_start`, nicht anderes Gerät, Überschreibung); Config-Fehlertext. |
| Komponente/Controller | Fake-Timer: Zeitgeber feuert zum Fristende und genau einmal, wird bei Trennen abgeräumt; Neuladen nach Fristende wertet sofort; Fenster ab Planbeginn (Abfrageparameter), Ergebnis nach Neuladen gleich live (AC-155-Beispiel inkl. Fremdstart), Ergebnis ohne Plan nur live; `fallBack`-Reihenfolge (AC-149); `launch` mit Startfrist 90 s und gescheitertem Start. Ansicht: Wartehinweis ohne Live-Ansage, Pille „Lauf beendet“ mit Text und Symbol, Endzeit nur bei Ergebnis, DOM-Reihenfolge nach Statuswechsel (Knoten bleibt erhalten), de/en. |
| E2E (HA-Layer) | Wartezustand nach Start, Endzeit beim Ergebnis, Ergebnis nach Neuladen der Seite (Template-Entitäten mit Verlauf). |
| Bewusst nicht | Tatsächlicher Abruftakt des Sensors und Verzögerung der Endzeit am Gerät (Abnahme am Gerät); Recorder-Aufbewahrung; Umordnungs-Animation über Zeitverlauf hinaus (nur: aus bei reduzierter Bewegung). |

### Risiken

1. **Vorwert-Frist am Takt des Referenzgeräts (85 s):** Bei trägerem Kartenabruf wird ein Vorwert-Planraum
   fälschlich „läuft“ (bekannte Grenze der Spec). Gegenmittel: benannte Konstante, Abnahme am Gerät.
2. **Unkorrigierter Browser-Vorlauf 15–80 s** lässt Vorwert- und Startfrist zu früh ablaufen, live
   **und nach Neuladen** (V-3, Wechselwirkung): Der Vorwert kann vor der ersten echten Meldung gewertet
   werden, sodass ein alter Raum doch erscheint. Ursache ist der nicht korrigierte Versatz; im Code ohne
   Umbau der Versatzkorrektur kaum zu vermeiden. Bewertung: bekannte Grenze (README); der
   Zeitversatz-Code bleibt unverändert, die Behebung gehört zum Backlog-Punkt „Zeitversatz aufräumen“, den
   die Spec ausschließt.
3. **Datenmenge bei altem Plan:** Vier Entitäten, nur Zustandswechsel ohne Attribute; grob 50–100 Zeilen je
   Lauf, bei Standard-Aufbewahrung (10 Tage) wenige tausend Zeilen. Akzeptabel; die Recorder-Aufbewahrung
   begrenzt nach oben.
4. **Neues Nicht-HA-Ereignis `launch` im Reducer:** muss beim Nachspielen erhalten bleiben. Gegenmittel:
   Controller-Test „Start während des Verlaufsabrufs“.
5. **Ausblenden nachgespielter Ergebnisse ohne Plan** ist eine zweite Regel neben dem Reducer. Gegenmittel:
   eine benannte Methode im Controller, Test mit dem Fremdstart-Beispiel aus AC-155.
6. **Rolle per `translation_key`:** Benennt die Integration den Schlüssel um, entfällt die Endzeit still
   (AC-160); YAML-Überschreibung bleibt als Rückweg.

### Inkremente v0.3.2

Die Nummern 14f bis 14n bezeichnen v0.3.2. Sie setzen die v0.3.1-Reihe 14a–14e fort, damit sie nicht mit
dem v0.4-Inkrement 15 (Selects) kollidieren (Entscheidung des Hauptgesprächs im Sinne der v0.3.1-Umbenennung;
ursprünglich als 15a–15i geplant). Jede Änderung am `RunView`-Vertrag passt
die betroffene Ansicht im selben Inkrement mechanisch an, damit `pnpm check` grün bleibt.

| Nr. | Inhalt | AC | Abhängig von | ui-designer |
|---|---|---|---|---|
| 14f | Reducer: „Raumwert jetzt“, Vorwert, Vorwert-Frist mit Pausen, `clock`, `nextDeadline`, `waiting` (V-2) | AC-69, AC-74, AC-76 (besucht), AC-146, AC-164, AC-165 (Reducer), AC-163 | – | nein |
| 14g | Reducer: Rückfall ohne Zeilen, `current` aus Meldung, Phase `ended`, `started_at`, Sortierung in `selectRunView`; mechanische Anpassung `run-list-view.ts` (Rückfallzeilen, `job_done_unknown` weg) | AC-68, AC-77, AC-80, AC-140, AC-150, AC-151, AC-153 (Reducer) | 14f | nein |
| 14h | Reducer: `launch`, Phase `starting`, Startfrist (V-1) | AC-145, AC-166 (Reducer) | 14f | nein |
| 14i | Controller: ein Zeitgeber für `nextDeadline`, sofortiges `clock` nach Nachspielen, `fallBack`-Reihenfolge | AC-148, AC-149, AC-164/AC-165 (live und Neuladen) | 14f | nein |
| 14j | Controller und Karte: `launch` nach erfolgreichem Start-Aufruf, Wiedereinspeisen beim Nachspielen, gescheiterter Start ohne Wirkung | AC-166, AC-161 (Wartezustand) | 14h, 14i | nein |
| 14k | Controller: Fenster ab Planbeginn, Ausblenden nachgespielter Ergebnisse ohne Plan, `WIDEN_SECONDS` nur aktiv | AC-67, AC-71, AC-81, AC-154, AC-155 | 14g, 14i | nein |
| 14l | Rolle `last_clean_end` (Rollen, Editor, Config, `Hass`-Typ), `endTimeOf`, Formatierung | AC-156, AC-157, AC-159, AC-160 | – (parallel möglich) | nein |
| 14m | Auftragsanzeige: Wartehinweis, Pille „Lauf beendet“, Endzeitzeile, kleinste Größe, DOM-Reihenfolge, optionale Animation, i18n | AC-85, AC-147, AC-152, AC-153 (UI), AC-158, AC-161, AC-162 | 14g, 14j, 14l | ja (Vorgabe vor Rot, Sichtprüfung Hell/Dunkel) |
| 14n | E2E (Wartezustand, Endzeit, Neuladen), README „Bekannte Grenzen“ (inkl. Risiko 2), Gestaltungsvorgabe-Nachtrag, Version 0.3.2 | alle obigen | 14f bis 14m | nein |

Empfohlene Reihenfolge: 14f → 14g → 14h → 14i → 14j → 14k → 14l → 14m → 14n (14l kann jederzeit vor 14m
laufen). Review mit `opus` bei 14n (Abnahme des vollständigen Features); 14i/14k wegen Zeitgeber und
Verlaufslogik aufmerksam prüfen.

**Teuer später:** Eine echte Abschluss-/Abbruch-Erkennung (`complete`/`finish_reason`) braucht weiterhin
eine neue Entität der Integration. Weitere Fristen sollten über `nextDeadline` laufen, nicht über
zusätzliche Zeitgeber. Eine Speicherung von Ergebnissen ohne Plan erforderte einen neuen Helfer und eine
Spec-Änderung.

## Nachtrag: v0.3.3 – Plan „Ganzes Haus“ beim Start ohne Auswahl (2026-12-25)

- **Status:** angenommen für W-1 bis W-3 (AC-167 bis AC-176, AC-180). W-4 (Laufende, AC-177 bis AC-179)
  ist **vorbereitet, nicht entschieden**, bis der Gerätetest G-1 der Spec vorliegt (Achtung: G-1 der
  v0.3.3-Spec ist nicht der Spike G-1 aus Entscheidung 4).
- **Spec:** `docs/specs/roborock-card-v0.3.3-entwurf.md` (vom Nutzer freigegeben; A-2, A-5 und OE-6 als
  empfohlen bestätigt).
- **Warum ein Nachtrag:** Reducer als reine Funktion, ein `RunController`, `launch`/Startfrist (V-1),
  Sortierung (V-4) und die Grenzermittlung (F-5) bleiben. Neu sind ein Kennzeichen im Auftrag, eine
  Ausnahme von der Status-Regel F-8 und ein zweiter Startweg, der einen Auftrag schreibt.
- **Befund im Code (entscheidend für W-2):** Der Reducer verwirft heute jeden Plan, sobald der
  Status-Sensor `cleaning` meldet (`buildPlan`: `cleaning_status_at >= job.started_at`; `onStatus`:
  `plan: null`). Genau das meldet das Gerät bei `vacuum.start` (G-3e). Ohne Änderung fiele jeder
  Ganz-Haus-Plan sofort in den Rückfall.

### Überholte Aussagen in diesem ADR

Text bleibt stehen, gilt ab v0.3.3 als ersetzt bzw. ergänzt:

- **Entscheidung 3, Dekodierung** („falsche … Feldanzahl … ergeben ‚ungültig‘“): Gültig sind 5 Felder
  (Raumplan) oder 6 Felder mit Kennzeichen `h` (W-1).
- **F-8 bzw. Reducer-Vertrag** („the status sensor did not report `cleaning`“): gilt nur noch für
  Raumpläne (W-2).
- **V-1** („`job` = geschriebener Auftrag oder `null`, wenn der Helfer nicht geschrieben wurde“): Beim
  Start ohne Auswahl übergibt die Karte den Ganz-Haus-Auftrag auch ungeschrieben, nur zur Anzeige im
  Wartezustand (W-3, AC-168). Für Raumstarts bleibt es bei `null` (AC-166).
- **Spec AC-119 / Karte** (Dialog bei `phase === "aborted" && has_plan`): zusätzlich `!whole_home` (W-3).

### W-1 Kennzeichnung „Ganzes Haus“ im Auftrag (AC-167, AC-173, AC-175, AC-180, AC-143, AC-79)

Rahmen: `input_text`, Grenze `min(max ?? 100, 255)`; Format 1 kann einen Ganz-Haus-Plan nicht von einem
Raumplan mit allen Räumen unterscheiden; OE-6 verlangt genau diese Unterscheidung.

- **A: Kein Kennzeichen, Ableitung** („Plan enthält alle Räume der Karte = Ganzes Haus“). Vorteile: kein
  Formatwechsel, keine Zeichen mehr. Nachteile: widerspricht OE-6/AC-173 (Raumplan mit allen Räumen trüge
  die Kennzeichnung); hängt von der Raumliste des lesenden Geräts ab (nach Neuladen der Räume kippt die
  Kennzeichnung). **Verworfen.**
- **B: Optionales sechstes Feld `h` in Format 1:** `1|<map_flag>|<started_at>|1|<ids>|h`. Fünf Felder
  bleiben ein Raumplan (alle Inhalte v0.3.0 bis v0.3.2 gültig, AC-143), sechs Felder nur mit exakt `h`,
  sonst ungültig (streng wie bisher). Vorteile: kleinste Änderung, Version 2 bleibt für v0.4-Sequenzen
  frei, F-5-Rücklesen unverändert (Textvergleich). Nachteile: Eine v0.3.0- bis v0.3.2-Karte lehnt den
  Text ab (strenger Parser, 6 Felder) und zeigt den Rückfall „Auftrag nicht bekannt“ – kein Absturz
  (AC-79, NFA erfüllt). Länge +2 Zeichen. Aufwand S.
- **C: Neue Formatversion** (z. B. `3|…`). Gleiche Abwärtswirkung wie B, bindet aber eine Versionsnummer
  für ein einziges Bit und macht die Versionsfolge zu v0.4 unklar. **Verworfen.**
- **D: Platzhalter statt IDs** (`1|0|<t>|1|*`). Vorteile: konstante Länge, nie „Helfer zu kurz“.
  Nachteile: widerspricht AC-167 („Auftrag mit allen n Räumen“), AC-175 (zweiter Fall erwartet den
  Hinweis) und der Spec-Festlegung „Räume zum Zeitpunkt des Auslösens“; der Lesende müsste die Raumliste
  einsetzen. **Verworfen** (wäre eine Spec-Änderung).

**Entscheidung: B.** Abwärtsvergleich: Auch ohne Kennzeichen (A) zeigte eine v0.3.2-Karte keinen
Ganz-Haus-Plan, weil ihre F-8-Regel ihn beim Status `cleaning` verwirft (ggf. nach kurzem Aufflackern
der Liste); B fällt dort sauber und sofort in den Rückfall. Ältere Karten im Haushalt verlieren also
nichts, was sie vorher konnten.

**Schnittstelle (`core/job-codec.ts`):** `Job` erhält `whole_home?: boolean`. `encodeJob` hängt `|h` genau
bei `whole_home === true` an; `decodeJob` setzt `whole_home: true` nur beim Kennzeichen und lässt das Feld
sonst weg (bestehende Gleichheitstests bleiben gültig). Wiederholung im Ganz-Haus-Auftrag immer 1 (A-4);
ein Text mit `h` und anderer Wiederholung ist trotzdem gültig (Lesen bleibt tolerant wie bei der
Reihenfolge, Schreiben ist kanonisch). Keine neue Längenlogik: `checkJobLength` unverändert (A-6).

**Länge:** Raumplan exakt `16 + 3n` Zeichen (Kartenflag einstellig, Zeitstempel 10 Stellen, zweistellige
IDs), Ganz-Haus-Plan `18 + 3n`. Bei 100 Zeichen passen n ≤ 27 (99 Zeichen), bei 255 n ≤ 79 (255
Zeichen). **Die Zahlen in AC-180 (rund 27 bzw. 79) bleiben gültig**; die Spec-Angabe „ca. 17 + 3n“ ist
für den Ganz-Haus-Auftrag um ein Zeichen zu knapp, ohne Folgen für die genannten Raumzahlen. Tests prüfen
die Grenzen 27/28 bei fehlendem `max` und 79/80 bei `max` = 255.

### W-2 Reducer und Ansicht (AC-167, AC-169, AC-173, AC-174, AC-176)

- **A: Kennzeichen durchreichen, F-8 nur für Raumpläne.** `buildPlan` und `openRows` übernehmen
  `job.whole_home` in den Lauf (`Run.whole_home`) bzw. in `Machine.launch`; `RunView.whole_home: boolean`
  (Wartezustand, Lauf, Ergebnis; `false` ohne Plan). Die Status-Regel (`cleaning_status_at` in
  `buildPlan`, Verwerfen in `onStatus`) gilt nur für Raumpläne. Sortierung, Zählung, Vorwert, Spätplan
  und Zuordnung nach AC-78 bleiben unverändert und gelten damit automatisch (AC-150 über V-4, AC-174).
  Vorteile: eine Wahrheit für alle Geräte und das Nachspielen (der Plan kommt wie bisher als
  `plan`-Ereignis aus dem Helfer, AC-67/AC-148/AC-155); kleiner Eingriff. Nachteile: Ein Fremdstart per App
  als Raumreinigung innerhalb von 120 s nach einem eigenen Ganz-Haus-Auftrag würde als Ganzes Haus
  angezeigt (Spiegelfall zu F-8; selten, siehe Risiken). Aufwand S.
- **B: Kennzeichnung im Controller über die Ansicht legen** (Helfer lesen, `view` dekorieren). Verworfen:
  zweite Regelstelle; die F-8-Ausnahme muss ohnehin in den Reducer, sonst gibt es keinen Plan.
- **C: Ganz-Haus-Lauf als Rückfall mit synthetischen Zeilen aus der Raumliste.** Verworfen: verletzt
  AC-176 („nie von sich aus ein Ganz-Haus-Plan“) und wäre auf anderen Geräten nicht gleich.

**Entscheidung: A.** Ergänzend, ausdrücklich **nicht** umgesetzt: die Spiegelregel „Ganz-Haus-Plan beim
Status `segment_cleaning` verwerfen“ (nicht in der Spec; Erweiterungspunkt, falls die Abnahme den
Spiegelfall zeigt). AC-176: Läufe ohne passenden Auftrag bleiben ohne Plan, `whole_home` ist dann
`false`; „Fortsetzen“ aus `paused` erzeugt kein `launch` (unverändert).

### W-3 Ablauf beim Start ohne Auswahl (AC-167 bis AC-172, AC-175, AC-170, AC-119)

Ablauf (Starttaste und „Ganze Reinigung starten“ im Dialog nutzen denselben Weg `startWholeHome`):

1. Sperre und Moduswahl wie bisher (`ModeStartRunner`, AC-113/AC-116). Scheitert der Modus (AC-114) oder
   ist der Roboter bei der Bestätigung nicht bereit (AC-127), wird **nichts** geschrieben (AC-171).
2. Auftrag bilden aus der Raumliste der gewählten Karte (dieselbe Quelle wie die Chips, nur bei
   `rooms.state === "rooms"` und n ≥ 1): `{ map_flag, started_at: jetzt, repeat: 1, segments: alle,
   whole_home: true }`. Sonst kein Auftrag (AC-172).
3. Teilen über dieselbe Schreiblogik wie beim Raumstart: Helfer fehlt (AC-168) → nicht schreiben, kein
   Hinweis; Helfer `unavailable`/`unknown` oder Helfer-Entität fehlt oder Auftrag nicht kodierbar → Hinweis `job_not_shared`;
   `checkJobLength` scheitert → Hinweis `job_too_long` (AC-175); sonst `input_text.set_value`, Rücklesen
   (F-5). Schreibfehler → Hinweis `job_not_shared` (AC-66), außer der Roboter ist inzwischen nicht bereit.
4. Unmittelbar vor dem Aufruf erneut `startBlockReason` prüfen; nicht bereit → kein `vacuum.start`,
   geschriebenen Helfer leeren, Meldung „Start abgebrochen …“ in `.controls` (AC-127, AC-171).
5. `vacuum.start` genau einmal (AC-14) über `actionRunner.trigger("start", …)`, damit Rückmeldung,
   Zeitgrenze (AC-90) und Fehleranzeige wie bisher bleiben. Schreibfehler lassen den Trigger nie scheitern;
   nur die Ablehnung von `vacuum.start` tut das.
6. Erfolg → `runController.launch(job, rooms)`: mit Ganz-Haus-Auftrag, **auch wenn er nicht geschrieben
   wurde** (AC-168, AC-175: Wartezustand nur auf diesem Gerät; der Reducer baut den Lauf beim Laufbeginn
   ausschließlich aus dem Helfer, die `launch`-Zeilen sind reine Anzeige); ohne Auftrag (AC-172)
   `launch(null, [])` → Wartezustand „Auftrag nicht bekannt“. Fehler → Helfer leeren (wie AC-117),
   vorherige Anzeige bleibt, Fehlermeldung wie bisher (AC-169).

Dialog nach Stopp (AC-119/AC-170): `onStopDialogStartAll` ruft weiter `startWholeHome`, damit gilt der
Plan ohne Zusatzcode. Die Dialog-Bedingung in `onAction` wird `phase === "aborted" && has_plan &&
!whole_home`: Nach einem gestoppten **Ganz-Haus**-Lauf erscheint kein Dialog (AC-119 verlangt ihn nur nach
einem Raumlauf; sein Text „setzt die Raumreinigung nicht fort“ wäre dort falsch), „Start“ startet direkt
einen neuen Ganz-Haus-Plan. Ohne diese Bedingung würde v0.3.3 AC-119 brechen, weil Ganz-Haus-Läufe jetzt
`has_plan` tragen.

Optionen für den Zuschnitt in der Karte:

- **A: Schreibschritt des Raumstarts parametrisieren** (`launchRoomsStart`/`afterJobWrite`/`releaseJob`
  zu einem gemeinsamen Schritt „Auftrag teilen“ mit Ergebnis `written | not_shared | too_long |
  no_helper | blocked`, Hinweisziel `rooms` oder `controls`). Vorteile: eine Stelle für AC-64/AC-66/
  AC-117/AC-127/F-5, kein neues Modul, bestehende Raumstart-Tests sichern das Refactoring ab. Nachteile:
  `roborock-card.ts` wächst weiter; der Raumstart arbeitet mit Rückrufen und `startRun`, der Ganz-Haus-
  Start mit `actionRunner` – der gemeinsame Schritt muss beide Abbruchmarken respektieren. Aufwand M.
- **B: Eigener `JobStartRunner` (ReactiveController)** für Schreiben, Rücklesen, Freigeben und erneute
  Bereitschaftsprüfung, von beiden Starts genutzt. Vorteile: kleinere Karte, isoliert testbar. Nachteile:
  verschiebt in v0.3.2 frisch geprüfte Logik samt Lebenszyklus (Trennen, Kartenwechsel) in einem
  Patch-Release; höheres Regressionsrisiko. Aufwand M–L.
- **C: Auftrag erst nach erfolgreichem `vacuum.start` schreiben** (Spätplan, AC-141/AC-163). Vorteile: kein
  Schreiben bei abgebrochenem Start. Nachteile: widerspricht der geänderten AC-116 („zwischen Moduswechsel
  und `vacuum.start`“) und AC-167; andere Geräte sähen den Plan später. **Verworfen.**
- **D: Zweiter, kopierter Schreibweg für das Ganze Haus.** Verworfen: doppelte Fehlerregeln.

**Entscheidung: A**, Parametrisierung im Refactoring-Schritt des Inkrements 14q (Raumstart-Tests bleiben
grün, keine Verhaltensänderung am Raumstart). B ist der Erweiterungspunkt, sobald v0.4 (Sequenzen) einen
dritten Startweg bringt. Abbruchmarke des Ganz-Haus-Starts: eigener Zähler; ein Kartenwechsel nach dem
Auslösen bricht ihn nicht ab (Spec-Randfall: AC-78 führt dann zum Rückfall). Neuer Zustand
`controlsHint` (Werte wie `roomsHint`, Anzeige in `.controls`, Platzierung durch den ui-designer); er
verschwindet mit der nächsten Aktion an der Steuerung.

### W-4 Laufende bei Ganz-Haus-Plänen (AC-177 bis AC-179, Gate G-1) – vorbereitet, nicht entschieden

Bis G-1 gilt für Ganz-Haus-Läufe das bestehende Ende nach AC-76 (alle Räume besucht und `returning` →
`docked` = „Abgeschlossen“, sonst „Abgebrochen“). Das ist bei einem Ganz-Haus-Lauf mit nie gemeldeten
Räumen meist „Abgebrochen“ und deshalb **nicht release-fähig** (siehe Rückfrage im Bericht).

- **A: Nur vorbereiten.** `Run.whole_home` liegt ab 14p im Zustand; `finish(run, completes)` bleibt die
  einzige Stelle der Endbewertung; `rowsOf` die einzige Stelle der Sortierung (AC-179 verlangt am Ende eine
  andere Gruppenfolge als AC-150: erledigt zuerst). Nach G-1 kommen ein Zweig in `finish` für
  `whole_home`, ggf. `RowStatus` `"not_reported"` (TypeScript-Vollständigkeitsprüfung zeigt alle Leser:
  `SORT_RANK`, `run-list-view.ts`, Ansage) und eine phasenabhängige Rangfolge in `rowsOf`.
- **B: Vorläufige Umsetzung jetzt** nach dem Spec-Wortlaut, hinter Konstanten. Verworfen: Die Spec erklärt
  AC-177 bis AC-179 ausdrücklich für nicht umsetzbar; Nacharbeit an Reducer, UI und Tests wahrscheinlich.
- **C: Ganz-Haus-Ende bis G-1 wie „ohne Plan“ behandeln** („Lauf beendet“ ohne Zeilen). Verworfen: nimmt
  AC-177 vorweg und verletzt AC-173 (Zeilen gelten bis zum Ende).

**Entscheidung: A.** Nach G-1 folgt ein kurzer Nachtrag W-4 mit Entscheidung und Zuschnitt von 14u.

#### Nachtrag W-4 (v0.3.4, 2026-12-26): Entscheidung nach Gerätetest G-1

Gerätetest 2026-12-26: Der Sensor „Aktueller Raum“ meldete alle 7 Räume, teils mehrfach (Durchfahrten); die
Karte zeigte „Abgeschlossen“. Entscheidung (Option A, wie vorbereitet):

- `finish(run, returned)` bleibt die einzige Stelle der Endbewertung und unterscheidet `whole_home`:
  Ende über `returning` → `docked`: alle Räume gemeldet → `completed` („Abgeschlossen“, unverändert);
  sonst `ended` („Lauf beendet“), besuchte Räume `done`, nie gemeldete `unreported`. Jedes andere Ende
  bleibt `aborted`. Raumpläne und Läufe ohne Plan unverändert.
- Neuer `RowStatus` `"unreported"` (de „nicht gemeldet“, en „not reported“, neutral, kein Fehlerstil).
- `rowsOf` bleibt die einzige Stelle der Sortierung: im Ergebnis eines Ganz-Haus-Plans (`ended`,
  `aborted`) erledigt zuerst, dann offen bzw. nicht gemeldet; sonst laufend, offen, erledigt.
- AC-181: Eigene benannte Frist `START_TIMEOUT_MS = 90_000` im `ActionRunner` nur für die Aktion
  „start“ (gemessene Startverzögerung 33 s gegen 20 s `ACTION_TIMEOUT_MS`); übrige Befehle und
  Kartenwahl bleiben bei 20 s. Folge: Antwortet der Roboter auf Start gar nicht, sind Pause und Stopp
  bis zu 90 s gesperrt (bewusst akzeptiert). Bekannte Kopplung: Die Frist hängt am Aktionsnamen
  „start“ und gälte auch für eine Kartenoption gleichen Namens (Backlog: Frist als Parameter).
- Randfälle, die als regulär gelten (Ende über `returning` → `docked`): „Zum Dock“ mitten im Lauf,
  `paused` → `returning` → `docked`, `unavailable` zwischen `returning` und `docked` (AC-142).

### Modulzuschnitt (Änderungen)

| Ort | Änderung |
|---|---|
| `src/core/job-codec.ts` | `Job.whole_home?`, sechstes Feld `h` beim Kodieren/Dekodieren (W-1). |
| `src/core/run-reducer.ts` | `Run.whole_home`, `launch.whole_home`, `RunView.whole_home`; F-8-Regel nur für Raumpläne; Vertragskommentar (W-2). Nach G-1: `finish`, `rowsOf`, ggf. `RowStatus` (W-4). |
| `src/roborock-card.ts` | Ganz-Haus-Auftrag bilden, gemeinsamer Schritt „Auftrag teilen“, erneute Bereitschaftsprüfung, `launch` nach `vacuum.start`, `controlsHint`, Dialog-Bedingung (W-3). |
| `src/ui/run-list-view.ts`, `src/ui/controls-view.ts`, `src/ui/styles.ts`, `src/i18n.ts` | Kennzeichnung „Ganzes Haus“/„Whole home“ im Kopf und im zugänglichen Namen der Liste (keine Live-Region); Hinweise `job_too_long`/`job_not_shared` in `.controls`. |
| `src/run-controller.ts` | keine Änderung (Signatur `launch(job, rooms)` reicht). |
| `cards/roborock/README.md` | Abschnitt Auftrags-Helfer: `max` = 255, sonst 100; rund 27 bzw. 79 Räume (AC-180). |

`packages/` bleibt unberührt. Keine neue Abhängigkeit.

### Datenfluss und Zustand (Änderungen)

Gelesene `hass`-Entitäten wie v0.3.2: Vacuum, „Aktueller Raum“, Status-Sensor, Fehler-Sensor, Select
„Ausgewählte Karte“, Auftrags-Helfer (`state`, `attributes.max`), Modus-Select/-Helfer; die Raumliste
stammt aus dem bereits geladenen `get_maps`-Ergebnis (kein zusätzlicher Abruf, NFA). Startendes Gerät:
Klick → Modus → `input_text.set_value` (Ganz-Haus-Text) → `vacuum.start` → `launch` (Wartezustand mit
`whole_home`). Alle Geräte: Helferänderung → `plan`-Ereignis (dekodiert inkl. `whole_home`) → Laufbeginn
`docked`/`idle` → `cleaning` → `buildPlan` (AC-78, ohne F-8-Verwerfen) → `selectRunView`. Neuladen:
unverändert V-3 (Fenster ab `started_at` des Helfers).

### Teststrategie (Änderungen)

| Schicht | Inhalt |
|---|---|
| Unit (Codec) | Rundreise mit `h`; v0.3.0–v0.3.2-Texte unverändert dekodiert (ohne `whole_home`-Schlüssel); ungültig: sechstes Feld ≠ `h`, sieben Felder, leeres sechstes Feld; IDs aufsteigend/eindeutig auch mit `h` (AC-143); Längengrenzen 27/28 ohne `max`, 79/80 bei `max` = 255, `max` > 255 (AC-175). |
| Unit (Reducer) | Messbares Beispiel der Spec (A, B, C, D; C und A gemeldet → A, B, D, C; „1 von 4“) als Ereignisfolge (AC-174); Status `cleaning` vor und nach dem Laufbeginn verwirft den Ganz-Haus-Plan **nicht**, den Raumplan weiterhin (F-8); `whole_home` in Wartezustand, Lauf und Ergebnis, `false` im Rückfall; Raumplan mit allen Räumen ohne Kennzeichnung (OE-6); `launch`-Zeilen gehen nicht in den Lauf über, wenn der Helfer einen anderen Inhalt hat (AC-168); Fremdstart ohne Auftrag bleibt Rückfall (AC-176). |
| Komponente (Karte) | Reihenfolge Modus → Schreiben → `vacuum.start` genau einmal (AC-167, Aufrufprotokoll des Fake-`hass`); kein Schreiben bei Modusfehler/AC-127 (AC-171); ohne Helfer, Helfer zu kurz, Helfer `unavailable`, Schreibfehler (AC-168, AC-175, AC-66) jeweils mit Wartezustand nur lokal; Raumliste nicht geladen/leer/Fehler → kein Schreiben, „Auftrag nicht bekannt“ (AC-172); `vacuum.start` scheitert → Helfer geleert, alte Anzeige bleibt (AC-169); Dialog „Ganze Reinigung starten“ schreibt den Plan (AC-170); kein Dialog nach gestopptem Ganz-Haus-Lauf, weiterhin nach gestopptem Raumlauf (AC-119). Ansicht: Kennzeichnung sichtbar und im zugänglichen Namen, nicht in einer Live-Region, nie bei Raumplan; keine Nummern/Reihenfolgetexte (AC-144); 15 Räume ohne horizontales Scrollen (AC-84), de/en. |
| E2E (HA-Layer, `e2e-ha/`) | (1) Start ohne Auswahl mit Helfer `max` = 255: Helfer enthält `…|h`, Wartezustand mit allen Räumen und „Ganzes Haus“; (2) zweite Seite/Neuladen während des Laufs zeigt dieselben Zeilen und die Kennzeichnung (AC-173, Messbarkeits-Beispiel der Spec); (3) Helfer ohne `max` mit vielen Räumen: Hinweis „Helfer zu kurz“, Start trotzdem (AC-175). Nach G-1: Ende und Neuladen nach Ende (AC-177 bis AC-179). |
| Bewusst nicht | Tatsächliche Raumauswahl des Geräts beim ganzen Haus (Sperrzonen, App-Ausschlüsse, Reihenfolge) – Gerätetest G-1; Verhalten von v0.3.2-Karten im Cache (nur „kein Absturz“, per Codec-Test des alten Parsers nicht nachstellbar; Begründung W-1); README-Inhalt über eine Textprüfung hinaus. |

### Risiken

1. **Gemischte Kartenversionen:** v0.3.0–v0.3.2-Karten zeigen Ganz-Haus-Läufe als Rückfall (W-1). Bewertung:
   gewollt (NFA verlangt nur „kein Absturz“); README-Hinweis „alle Geräte neu laden“.
2. **Spiegelfall zu F-8:** App-Raumstart kurz nach eigenem Ganz-Haus-Auftrag erscheint als Ganzes Haus mit
   offenen Räumen. Selten; Erweiterungspunkt in W-2.
3. **Zwischenstand vor G-1:** Ganz-Haus-Läufe enden bis 14u nach AC-76 (meist „Abgebrochen“ mit
   Fehlerfarbe) – widerspricht dem verbindlichen Ziel „nie als Fehler“. Gegenmittel: Version 0.3.3 erst
   mit 14u (Rückfrage).
4. **Lokaler Wartezustand ohne geteilten Auftrag (AC-168, AC-175):** Die Liste erscheint bis zum
   Laufbeginn und weicht danach dem Rückfall. Für den Nutzer ein sichtbarer Wechsel; von der Spec so
   gewollt (A-2). Test stellt sicher, dass `launch`-Zeilen nie in den Lauf übergehen.
5. **Raumliste anderer Geräte abweichend** (Räume neu geladen, Karte in der App geändert): `openRows`
   verlangt jedes Segment in der Raumliste, sonst Rückfall (wie bei Raumplänen).
6. **Gemeinsamer Schreibschritt (W-3 A):** Refactoring berührt den Raumstart. Gegenmittel: Parametrisierung
   nur im Refactoring-Schritt, bestehende Raumstart-Tests unverändert grün.

### Inkremente v0.3.3

Nummern 14p ff. setzen die v0.3.x-Reihe fort (v0.4-Inkrement 15 bleibt unberührt). Jede Änderung am
`RunView`-Vertrag passt die betroffene Ansicht im selben Inkrement mechanisch an.

| Nr. | Inhalt | AC | Abhängig von | ui-designer |
|---|---|---|---|---|
| 14p | Codec (`whole_home`, Feld `h`, Längengrenzen) und Reducer (`Run.whole_home`, `RunView.whole_home`, F-8 nur für Raumpläne) | AC-143 (mit `h`), AC-167 (Format), AC-173 (Reducer), AC-174, AC-175 (Grenzen), AC-176 | – | nein |
| 14q | Karte: Ganz-Haus-Start mit Helfer (Modus → Schreiben → Bereitschaft → `vacuum.start` → `launch`), Abbruch und Fehler; Refactoring „Auftrag teilen“ | AC-167, AC-169, AC-171 | 14p | nein |
| 14r | Karte: ohne Helfer, Helfer zu kurz/nicht verfügbar/Schreibfehler, Raumliste nicht geladen; Dialog „Ganze Reinigung starten“, Dialog-Bedingung `!whole_home` | AC-168, AC-170, AC-172, AC-175, AC-119 (erhalten) | 14q | nein |
| 14s | Anzeige: Kennzeichnung „Ganzes Haus“ im Kopf und zugänglichen Namen, Hinweise in `.controls`, i18n de/en, 15 Räume/kleinste Größe | AC-173 (UI), AC-174 (keine Reihenfolgetexte), AC-175 (Hinweis sichtbar), AC-84/AC-85 | 14p, 14r | ja (Vorgabe vor Rot, Sichtprüfung Hell/Dunkel) |
| 14t | E2E (1)–(3), README Auftrags-Helfer (AC-180) und „Bekannte Grenzen“ (gemischte Versionen) | AC-180, AC-173/AC-175 (E2E) | 14p–14s | nein |
| 14u | **Nach G-1:** Laufende Ganzes Haus (`finish`, Sortierung am Ende, ggf. „nicht gemeldet“ inkl. Symbol), E2E Ende/Neuladen, Version 0.3.3 | AC-177 bis AC-179 | 14t, Gate G-1, Nachtrag W-4 | ja |

Reihenfolge: 14p → 14q → 14r → 14s → 14t → (G-1) → 14u. 14q/14r wegen Schreib- und Abbruchpfaden
aufmerksam prüfen; Abnahme mit `opus` beim letzten Inkrement der Spec (14u, bzw. 14t, falls der Nutzer
eine Freigabe vor G-1 wählt).

**Teuer später:** Eine dritte Startart (v0.4-Sequenzen, Format 2) sollte den Schreibschritt in einen
`JobStartRunner` ziehen (W-3 B). Weitere Plan-Arten nicht über weitere Kennzeichen in Format 1, sondern über
Format 2. Räume für das ganze Haus auszuschließen (OE-2 C) bräuchte Config und eine Ausschlussliste im
Auftrag – die Länge wird dann knapp.

## Nachtrag: v0.4.0 – Eine Start-Taste, Saugstärke und Wisch-Intensität (2026-12-26)

- **Status:** angenommen (X-1 bis X-8; Rückfragen vom Nutzer am 2026-12-26 entschieden, X-7; G-4 d/e
  eingearbeitet, X-8; OE-7 entschieden: A). Kein offenes Abnahme-Gate; G-4 (a) bis (c) ist eine
  Nachprüfung am Gerät nach Release v0.4.0 (Nutzerentscheidung 2026-12-27).
- **Spec:** `docs/specs/roborock-card-v0.4.0-entwurf.md` (AC-182 bis AC-216, freigegeben 2026-12-26),
  Mock-up `docs/design/mockups/roborock-card/v0.4.0-bedienung.html`.
- **Warum ein Nachtrag:** Reducer, `RunController`, Auftrags-Codec, `ModeStartRunner`, gemeinsamer Schritt
  „Auftrag teilen“ (W-3 A) und `SettingsDisclosure` bleiben. Neu sind die Zusammenführung zweier
  Start-Auslöser, zwei Geräte-Einstellungen mit Sende-Verzögerung und ein gemeinsames Bedienelement.
- **Befunde im Code (entscheidend):**
  1. Die Rolle `mop_intensity` (Select, `translation_key` `mop_intensity`) gibt es seit v0.1 in
     `core/roles.ts`, `types.ts` (`ROLES`) und im Editor (`editor-schema.ts`, Filter `select`). Die
     Config-Prüfung (`config.ts`) prüft bei `entities` aber nur „enthält einen Punkt“, nicht die Domain.
  2. Der Raumstart sendet `app_segment_clean` direkt (`sendRoomsStart`) und gibt die Sperre frei, sobald
     der **Aufruf** zurückkehrt; danach verwirft er die Auswahl. Der Ganz-Haus-Start läuft über
     `actionRunner.trigger("start")` und bleibt bis zur **Zustandsänderung** (höchstens 90 s, AC-181) im
     Wartezustand. Mit nur noch einer Taste stünde nach einem Raumstart sofort „Alle Räume reinigen“
     bedienbar da, während der Roboter noch `docked` meldet (gemessene Startverzögerung bis 33 s, W-4):
     Ein Doppeltipp startete dann das ganze Haus. Das entscheidet X-1.
  3. `shouldUpdate` rendert nur bei Änderungen beobachteter Entitäten neu; die Wisch-Intensität muss in
     diese Liste (sonst folgt die Anzeige dem Gerät nicht).
  4. Der Einstellungsbereich wird heute nur im Zustand `rooms` der Raumliste gerendert (in
     `rooms-view.ts`, vor „Räume reinigen“), Reihenfolge Wiederholungen → Modus. AC-210 verlangt Modus →
     Saugstärke → Wisch-Intensität → Wiederholungen.
  5. Der Wähler „Standard-Reinigungsmodus“ ist im Code ein natives `<select>`, die Spec nennt ihn
     „Kachelauswahl“, das Mock-up zeichnet Kacheln (Rückfrage 1).

### Überholte Aussagen in diesem ADR

- **Umsetzungsreihenfolge, Punkte 15 bis 17** (v0.4: Selects inkl. Wisch-Modus, Saugstärke, Einstellungen
  je Raum, Sequenzen/Format 2): ersetzt durch die Inkremente 16a bis 16g unten. Wisch-Modus und
  Einstellungen je Raum entfallen für v0.4.0 (Spec, „Nicht enthalten“); Format 2 wird nicht gebraucht.
- **W-3, „B ist der Erweiterungspunkt, sobald v0.4 (Sequenzen) einen dritten Startweg bringt“:** v0.4.0
  bringt keinen dritten Startweg; der `JobStartRunner` bleibt Erweiterungspunkt (X-1).
- **Nachtrag Einstellungsbereich (10c), „v0.4 erweitert die Zusammenfassung“:** entfällt (AC-202).
- **W-4, AC-181 („Frist nur für den Ganz-Haus-Start“):** Die 90-s-Frist gilt ab v0.4.0 für jeden Start über
  die eine Taste (X-1).

### X-1 Eine Start-Taste: Zusammenführung der Startwege (AC-182 bis AC-192)

- **A: Nur den Auslöser zusammenführen.** Die Taste in `.controls` ruft je nach Auswahl `onRoomsStart`
  oder `startWholeHome`; beide Ausführungswege bleiben wie sie sind. Vorteile: kleinster Eingriff, kein
  Verhaltenswechsel am Raumstart. Nachteile: Befund 2 – nach erfolgreichem Raumaufruf ist die Taste sofort
  wieder frei und trägt „Alle Räume reinigen“; Doppelstart-Gefahr. Zwei Sperrlogiken an einer Taste
  (`starting` vs. `actionRunner.pending`), zwei Fehlerbilder. Aufwand S. **Verworfen** (Risiko).
- **B: Auslöser zusammenführen und den letzten Sendeschritt beider Wege über den `ActionRunner` führen.**
  `sendRoomsStart` ruft `callSegmentClean` innerhalb von `actionRunner.trigger("start", …)`, genau wie
  `sendWholeHomeStart` `vacuum.start`. Vorbereitung (Modus, Auftrag teilen, Bereitschaftsprüfung)
  bleibt getrennt und unverändert. Vorteile: eine Wartezustands- und Sperrquelle für die Taste; die
  90-s-Frist (AC-181) und „Keine Rückmeldung“ (AC-90) gelten für beide Startarten; kein Doppelstart, weil
  die Taste bis zur Zustandsänderung wartet. Nachteile: Raumstart erhält eine Zeitgrenze, die er vorher
  nicht hatte (neu: „Keine Rückmeldung“ nach 90 s ohne Zustandswechsel); der Fehler des Raumaufrufs muss
  die allgemeine Meldung „Aktion fehlgeschlagen“ durch die Raum-Meldung mit „Neu laden“ (AC-117) ersetzen.
  Aufwand M.
- **C: Eigener `StartCoordinator`/`JobStartRunner` (ReactiveController)** für beide Wege samt
  Schreiben, Rücklesen, Bereitschaft und Senden (W-3 B). Vorteile: kleinere Karte, isoliert testbar.
  Nachteile: verschiebt frisch abgenommene Pfade (v0.3.3/v0.3.4) samt Lebenszyklus; größtes
  Regressionsrisiko ohne fachlichen Gewinn in v0.4.0. Aufwand L.

**Entscheidung: B.** C bleibt Erweiterungspunkt.

**Beschriftung und Zustandsmatrix** als reine Funktion `buildStartButton` (`core/start-button.ts`), Eingang:
Anzahl gewählter Räume n, Vacuum-Zustand, START-Feature, Wartezustand, eingefrorene Beschriftung.
Ausgang: `label` (`all` | `selected(n)` | `resume`), `intent` (`whole_home` | `rooms` | `resume` | `plain` |
`null`), `disabled` (nativ, nur n = 0 nach AC-91), `aria_disabled`, `hint` (Schlüssel oder `null`).

| Vacuum-Zustand | n = 0 | n ≥ 1 |
|---|---|---|
| `docked`, `idle` | „Alle Räume reinigen“, bedienbar → `whole_home` (bzw. Stopp-Dialog, s. u.) | „Ausgewählte Räume reinigen (n)“, bedienbar → `rooms` |
| `paused` | „Fortsetzen“ → `resume` (`vacuum.start`, kein Modus, kein Plan, AC-116) | „Fortsetzen“ → `resume`, Hinweis „Auswahl gilt ab dem nächsten Start“ per `aria-describedby` (AC-187) |
| `returning`, `error` | „Alle Räume reinigen“, bedienbar → `plain` (`vacuum.start` ohne Modus/Plan, wie v0.3.4, AC-91) | „Ausgewählte Räume reinigen (n)“, `aria-disabled`, Hinweis „Läuft bereits“ bzw. „Roboter meldet einen Fehler“ (AC-188/AC-124) |
| `cleaning` | „Alle Räume reinigen“, nativ `disabled` (AC-91) | wie oben, Hinweis „Läuft bereits“ |
| `unavailable`, `unknown`, `null` | „Alle Räume reinigen“, nativ `disabled` | wie oben, Hinweis „Roboter nicht erreichbar“ |
| Wartezustand (beliebig) | eingefrorene Beschriftung, `aria-busy`, `aria-disabled` (AC-189) | dito |

- **Wartezustand** (AC-189) = `startLocked` (Modus, Helfer schreiben, Aufruf läuft) **oder**
  `actionRunner.pending === "start"`. In dieser Zeit sind Taste, Raum-Chips und Wiederholungen gesperrt;
  die Beschriftung beim Auslösen wird als `startLabel` in der Karte gespeichert und bis zum Ende des
  Wartezustands verwendet. Festlegung: Die Sperre der Chips reicht bis zur Zustandsänderung bzw. Frist
  (nicht nur bis zur Rückkehr des Aufrufs), sonst könnte die Beschriftung im Wartezustand wechseln.
  Bei erfolgreichem Raumaufruf wird die Auswahl wie bisher verworfen (AC-41); die Taste zeigt bis zur
  Zustandsänderung die eingefrorene Beschriftung mit Spinner.
- **AC-127** gilt unverändert für beide Wege (Prüfung in `ModeStartRunner.confirm`, `afterJobWrite`,
  Ablehnungspfad von `shareJob`); zusätzlich prüft `onStart` vor dem Auslösen `buildStartButton`.
- **Stopp-Dialog** (AC-119/AC-190): Bedingung wird `n === 0 && idle && phase === "aborted" && has_plan &&
  !whole_home`. Mit Auswahl startet die Taste direkt die Räume.
- **Meldungen** (AC-192): `roomsHint` und `controlsHint` werden zu einem `startHint`; `startFailed`
  (AC-117, mit „Neu laden“), Modusfehler beider Quellen (`ModeStartRunner`, `StartSource` bleibt intern für
  das Verwerfen beim Kartenwechsel), AC-115-Hinweis, Sperrhinweis und AC-187-Hinweis stehen an der einen
  Taste in `.controls`. Hat der Raumaufruf versagt, ersetzt `startFailed` die allgemeine Meldung des
  `ActionRunner` (eine Meldung, nicht zwei).
- **Layout** (AC-184): Start-Taste in eigener Zeile über Pause/Stopp/Zum Dock (wie Mock-up); damit springt
  keine andere Taste, wenn die Beschriftung breiter wird. Umbruch der Beschriftung erlaubt, kein
  Abschneiden.
- **AC-191:** Ohne geladene Raumliste ist n = 0 (die Auswahl ist ohnehin leer bzw. wird nicht gezeigt);
  `launchWholeHome` behandelt den Rückfall bereits (AC-172).
- **Folge für AC-181:** `START_TIMEOUT_MS` gilt jetzt für beide Startarten (gewollt). Die bekannte Kopplung
  an den Aktionsnamen „start“ bleibt (Backlog).

### X-2 Saugstärke und Wisch-Intensität: Erkennung und Setzen (AC-194 bis AC-199, AC-201)

**Erkennung der Wisch-Intensität**

- **A: Bestehende Rolle `mop_intensity`** (Domain `select`, `translation_key` `mop_intensity`, Plattform
  `roborock`, auf dem Vacuum-Gerät), überschreibbar per `entities.mop_intensity`. Vorteile: bereits
  implementiert und getestet; gleiche Regel wie alle Rollen (Entscheidung 2); Editorfeld existiert.
  Nachteile: Mock-Entitäten der Testinstanz sind keine `roborock`-Plattform (E2E nur per Überschreibung).
- **B: Heuristik über Optionen** (Select mit Optionen wie `off`/`mild`/`intense`). Verworfen: rät, bricht
  bei anderen Geräten und Sprachen.
- **C: Nur Konfiguration.** Verworfen: widerspricht „Erkennung über das Gerät“.

**Entscheidung: A.** Ergänzungen: (1) `config.ts` prüft für `entities.mop_intensity` die Domain `select`
mit der Meldung nach AC-63 (`'entities.mop_intensity' muss eine Entität vom Typ select sein, gefunden: …`).
Die übrigen Rollen bleiben ohne Domainprüfung, damit bestehende Configs nicht brechen (Erweiterungspunkt:
`ROLE_DOMAIN` aus `editor-schema.ts` nach `types.ts` ziehen und für alle Rollen prüfen – dann eigener
Hinweis im Changelog). (2) Editor-Beschriftung „Wischintensität“ → „Wisch-Intensität“ (AC-198).
(3) `shouldUpdate` beobachtet `roles.mop_intensity` (Befund 3). Die Rolle `mop_mode` bleibt ungenutzt.

**Saugstärke:** keine Rolle; Attribute `fan_speed`, `fan_speed_list` der Vacuum-Entität, Flag FAN_SPEED (32)
in `core/features.ts` (`fan_speed: boolean`). Bezeichnungen:

- **A: Eigene Tabelle de/en** für bekannte Werte (Referenzliste AC-44: `quiet`, `balanced`, `turbo`,
  `max`, `max_plus`, `off`, `smart_mode`, `custom`, dazu bekannte Roborock-Werte wie `gentle`, `standard`,
  `strong`, `auto`, `silent`, `medium`), Rückfall lesbar aufbereiteter Rohwert (AC-45). Vorteile:
  deterministisch, in Vitest prüfbar, entspricht dem Wortlaut „de/en“. Nachteile: Bezeichnungen können
  von der HA-Oberfläche abweichen; Pflege bei neuen Werten.
- **B: HA-Formatter `formatEntityAttributeValue`.** Vorteile: alle Sprachen, wie in HA. Nachteile:
  nicht im `Hass`-Ausschnitt, „unübersetzt“ ist nicht erkennbar (liefert immer einen Text), Template-/
  Mock-Vacuum ohne Übersetzungen.

**Entscheidung: A** für die Saugstärke. ~~Die Wisch-Intensität nutzt dagegen `formatEntityState`~~
*(ersetzt durch X-8, 2026-12-27):* Auch die Wisch-Intensität nutzt eine eigene Tabelle de/en mit
Rohwert-Rückfall (gleiche Regel für beide Stärken, deterministisch testbar; Optionen jetzt aus G-4 d
bekannt).

**Setzen:** `ha/services.ts` erhält `callFanSpeed(hass, entityId, fanSpeed)` →
`vacuum.set_fan_speed { entity_id, fan_speed }`; die Wisch-Intensität nutzt `callSelectOption`. Keine
Stärke wird beim Start gesetzt (AC-201): Die Startwege berühren die Sender nicht; ein ausstehender Wert
läuft regulär ab.

### X-3 Maßgeblicher Modus und Sichtbarkeit (AC-206 bis AC-209)

Reine Funktion `governingMode` in `core/strengths.ts`, Eingang wie `DefaultModeInput` plus Vacuum-Zustand:

- Vacuum `cleaning`, `paused`, `returning`: Zustand des Selects „Reinigungsmodus“, sofern nutzbar
  (nicht fehlend/`unavailable`/`unknown`), sonst `null`.
- Alle anderen Zustände (`docked`, `idle`, `error`, **festgelegt auch** `unavailable`/`unknown`/`null`):
  Helferwert, wenn der Helfer konfiguriert, nutzbar und sein Wert eine Select-Option ist; sonst
  Select-Zustand (nutzbar); sonst `null`.
- `visibleStrengths(mode)`: Saugstärke außer bei `mop`, Wisch-Intensität außer bei `vacuum`; `null` und
  jeder andere Wert → beide (AC-207, Tabelle der Spec). Unbekannte Optionen sind damit automatisch abgedeckt.

Optionen: **A** reine Funktion im Kern, von der Karte in `willUpdate` aufgerufen (Vorteile: tabellarisch
testbar, eine Regelstelle; Nachteile: keine). **B** Ableitung in der Ansicht (verworfen: Regel im UI,
Flush-Auslöser beim Ausblenden bräuchte die Karte ohnehin). **Entscheidung: A.**

- Ausgeblendet heißt: nicht gerendert (kein `hidden`-Platzhalter), damit weder Tab noch Screenreader sie
  finden (AC-206). Übergang ohne Animation (AC-208 erlaubt das; ruhigste und einfachste Lösung).
- **Fokus** (AC-209): Die Karte merkt sich vor jedem Update, ob der Fokus in einer Segment-Auswahl der
  Stärken liegt (`data-choice="fan"|"mop"`). Ist diese nach dem Update nicht mehr verbunden, fokussiert
  `updated()` den Modus-Wähler, sonst die Kopfzeilen-Schaltfläche „Einstellungen“. Keine Live-Ansage.
- Wechselt eine Auswahl von sichtbar zu ausgeblendet, löst die Karte den Flush ihres Senders aus (AC-215).

### X-4 Sende-Verzögerung: Ort, Aufräumen, Flush (AC-211 bis AC-216)

- **A: Ein `StrengthSender` (ReactiveController) je Auswahl** in `strength-sender.ts`, mit injizierter
  Sendefunktion. Zustand: `pending` (ausstehender Wert), Timer, `inflight` (gesendeter Wert bis zur
  Rückkehr), `error`, Laufzähler. API: `choose(value)`, `sync({ device, available, options })`,
  `flush()`, `discard()`, `get shown`, `get error`; `hostDisconnected()` → `flush()`. Vorteile: gleiches
  Muster wie `ActionRunner`/`ModeStartRunner`; Lebenszyklus kommt von Lit; mit Fake-Timern vollständig
  unit-testbar; zwei Instanzen laufen unabhängig (AC-211). Nachteile: ein weiteres Modul. Aufwand M.
- **B: Entprellung im Bedienelement** (die Segment-Auswahl sendet verzögert). Verworfen: Sendelogik,
  AC-213/214 und Flush beim Entfernen gehörten dann ins UI; die Karte sähe den ausstehenden Wert nicht.
- **C: Timer-Felder direkt in der Karte.** Verworfen: doppelte Logik für zwei Auswahlen, Karte wächst
  weiter, Aufräumen verteilt sich auf `disconnectedCallback`, `setConfig` und `willUpdate`.

**Entscheidung: A.** Konstante `STRENGTH_SEND_DELAY_MS = 1000`.

Regeln im Sender:

1. `choose(W)`: `pending = W`, Fehler löschen, Timer neu starten (AC-211). Anzeige = `pending`.
2. Ablauf bzw. `flush()`: Timer stoppen; ist `pending` ≠ aktueller Gerätewert und verfügbar und in den
   Optionen → genau ein Aufruf, `inflight = W`; sonst nichts (AC-211 „wieder Gerätewert“, AC-213).
   `pending = null`.
3. `sync`: Gerät `unavailable`/`unknown` → `discard()` (AC-214); `pending` nicht mehr in den Optionen →
   verwerfen (Randfall Liste ändert sich). Externe Wertänderung lässt `pending` unberührt (AC-213).
4. Aufruf scheitert, oder Gerät wird während `inflight` nicht verfügbar → `error = true`, Anzeige folgt
   dem Gerätewert (AC-212). Nur der jüngste Aufruf meldet (Laufzähler). Keine Wiederholung.
5. Anzeige: `pending ?? inflight ?? device`. `inflight` endet mit der Rückkehr des Aufrufs; danach folgt
   die Anzeige dem Attribut, auch wenn das Gerät etwas anderes meldet (AC-212). Mögliches kurzes
   Zurückspringen, falls HA den neuen Zustand erst nach der Rückkehr meldet (Risiko 3).
6. `error` endet mit `choose` oder wenn die Auswahl ausgeblendet wird (die Karte ruft `clearError`).

**Flush-Auslöser in der Karte** (AC-215): Zuklappen des Bereichs (`onSettingsToggle`, nur beim
Schließen), Wechsel sichtbar → ausgeblendet (X-3), Entfernen der Karte (`hostDisconnected`).
Wechsel der Vacuum-Entität in `setConfig`: `discard()` (Festlegung; der Wert gehörte zum alten Gerät).

**Ist Senden beim Entfernen zuverlässig?** Bewertung:

- **Entfernen innerhalb der HA-Oberfläche** (Ansicht wechseln, Bearbeitungsdialog schließen, Navigation):
  zuverlässig. `disconnectedCallback`/`hostDisconnected` laufen synchron beim Entfernen aus dem DOM;
  `hass.callService` schickt die Nachricht über die WebSocket-Verbindung des HA-Frontends, die nicht an die
  Karte gebunden ist und offen bleibt. Die Antwort wird ignoriert (keine Fehleranzeige an einer entfernten
  Karte, AC-215 „ohne Fehlermeldung“).
- **Seite schließen oder neu laden:** Browser rufen `disconnectedCallback` beim Entladen nicht
  verlässlich auf; der Wert geht verloren → „verwerfen“ wie in der Spec. Kein `beforeunload`-Handler
  (würde den Nutzer mit einem Dialog stören bzw. könnte nicht zuverlässig senden).
- **Verbindung getrennt:** Die Karte sendet nur bei `hass.connected !== false` (Feld wird im
  `Hass`-Ausschnitt ergänzt), sonst verwerfen.
- **Kurzes Trennen und Wiederanhängen** (HA verschiebt Karten z. B. im Bearbeitungsmodus): sendet früher als
  nach 1 s – unschädlich, weiterhin genau ein Aufruf.

Ergebnis: **AC-215 ist umsetzbar wie vorgeschlagen**; die Spec sollte nur präzisieren „Seite schließen/neu
laden = verwerfen; Wechsel der Vacuum-Entität = verwerfen“. Keine Abweichung, die den Nutzer betrifft.

**Ansagen** (AC-216): Die Segment-Auswahl nutzt nur `role="radio"`/`aria-checked`; je Auswahl ein dauerhaft
gerenderter, anfangs leerer `aria-live="polite"`-Bereich für die Fehlermeldung, der Auswahl per
`aria-describedby` zugeordnet. Senden und Erfolg bleiben stumm.

### X-5 Komponenten- und Modulzuschnitt

| Ort | Änderung |
|---|---|
| `src/core/start-button.ts` (neu) | `buildStartButton`: Beschriftung, Absicht, Sperren, Hinweis (X-1-Matrix). Rein. |
| `src/core/strengths.ts` (neu) | `governingMode`, `visibleStrengths`, `buildFanSpeedChoice` (Optionen, Bezeichnungsschlüssel, gewählt/außerhalb, AC-44 bis AC-46), `buildMopIntensityChoice`. Rein. |
| `src/core/features.ts` | Flag `fan_speed` (32). |
| `src/strength-sender.ts` (neu) | `StrengthSender` (X-4), `STRENGTH_SEND_DELAY_MS`. |
| `src/ha/strength-input.ts` (neu) | `hass` → neutrale Eingänge (Vacuum-Attribute, Select der Wisch-Intensität). |
| `src/ha/services.ts` | `callFanSpeed`. |
| `src/ui/segmented-choice.ts` (neu) | Eine Segment-Auswahl für Saugstärke, Wisch-Intensität, Wiederholungen (AC-203): Radiogroup, Roving-Tabindex, zyklische Pfeiltasten, Umbruch statt Kürzen, Fehler-Live-Bereich, Hinweis per `aria-describedby`. |
| `src/ui/settings-view.ts` (neu) | Aus `rooms-view.ts` herausgelöst: Kopfzeile/Zusammenfassung (unverändert AC-129/AC-202), Modus-Wähler, Saugstärke, Wisch-Intensität, Wiederholungen mit Hinweis (AC-193), Reihenfolge AC-210. |
| `src/ui/rooms-view.ts` | Nur noch Überschrift, Chips, Lade-/Leer-/Fehlerblöcke; „Räume reinigen“, Startmeldungen und Einstellungen entfallen. |
| `src/ui/controls-view.ts` | Start-Taste nach `StartButtonModel` (dynamischer Text, eigener Zeile, Hinweise per `aria-describedby`, Raum-Fehler mit „Neu laden“). |
| `src/roborock-card.ts` | `onStart`-Verteilung nach `intent`, `startLabel`, Sendeschritt Raumstart über `ActionRunner`, ein `startHint`, Dialog-Bedingung, zwei `StrengthSender`, Flush-Auslöser, Fokus AC-209, `shouldUpdate` + `mop_intensity`. |
| `src/config.ts`, `src/editor-schema.ts`, `src/types.ts` | Domainprüfung `mop_intensity`; Beschriftung; `Hass.connected?`. |
| `src/i18n.ts`, `src/ui/styles.ts` | Neue Texte de/en (Taste, Hinweise, Stärken, Fehler); `rooms_start` entfällt. |
| `cards/roborock/README.md` | AC-205. |

`packages/` bleibt unberührt (Segment-Auswahl wird nur in dieser Karte gebraucht). Keine neue Abhängigkeit.

**Datenfluss und Zustand.** Neu gelesene `hass`-Daten: Vacuum-Attribute `fan_speed`, `fan_speed_list`,
`supported_features` (bereits beobachtet, Anker); Select der Rolle `mop_intensity` (`state`,
`attributes.options`, neu in `shouldUpdate`); Modus-Select und -Helfer (bereits beobachtet). `willUpdate`:
`governingMode` → Sichtbarkeit → bei Wechsel sichtbar→ausgeblendet `flush` + `clearError`; beide Sender
`sync`. Wahl im UI → `sender.choose` → Neuzeichnen mit `shown` → nach 1 s Ruhe ein Dienstaufruf → HA
meldet den neuen Zustand über `hass` → Anzeige folgt. Lokaler Zustand: nur ausstehender/gesendeter Wert und
Fehler je Sender (nicht gespeichert, NFA Datenschutz); Start-Taste: `startLabel` während des Wartezustands.

### X-6 Rückwärtskompatibilität

- **Config:** keine neuen oder entfernten Schlüssel; `entities.mop_intensity` war bereits gültig. Neu
  abgelehnt wird nur eine `mop_intensity`-Überschreibung, die keine `select`-Entität ist (vorher
  wirkungslos akzeptiert) – mit verständlicher Meldung.
- **Helfer:** Auftrags- und Standardmodus-Helfer unverändert; `localStorage` (AC-133) unverändert.
- **Auftrags-Codec:** unverändert (Format 1, Kennzeichen `h`); keine Folgen für gemischte Kartenversionen.
- **Verhalten:** Raumstart hat neu die 90-s-Frist und „Keine Rückmeldung“ (X-1 B); Taste „Räume
  reinigen“ und ihre CSS-Klasse `room-start` entfallen (Test-Selektoren werden umgestellt).

### Teststrategie (v0.4.0)

| Schicht | Inhalt |
|---|---|
| Unit (Kern) | `buildStartButton` tabellarisch: alle Zustände der Matrix × n ∈ {0, 1, 3} × Wartezustand; Wortlaut n = 1 (AC-182); `paused` mit/ohne Auswahl (AC-187). `governingMode`/`visibleStrengths`: Dock vs. Lauf, Helfer ungültig/fehlt/nicht verfügbar, Select fehlt (AC-206, AC-207, Randfall `vac_and_mop` im Lauf bei Helfer `vacuum`). `buildFanSpeedChoice`: Referenzliste AC-44, unbekannter Wert (AC-45), Wert außerhalb/leer (AC-46), ohne FAN_SPEED/leere Liste (AC-48). Config: Domainfehler `mop_intensity` (AC-198). |
| Unit (Controller) | `StrengthSender` mit Fake-Timern: Dreifachwahl → genau ein Aufruf mit letztem Wert ≥ 1 s nach der letzten Wahl (AC-211); zurück zum Gerätewert → kein Aufruf; externe Änderung während Verzögerung (AC-213); `unavailable` → verworfen (AC-214); Liste ohne `pending` → verworfen; Fehler und `unavailable` im Flug → `error`, Anzeige Gerätewert, veralteter Fehler stumm (AC-212); `flush`, `hostDisconnected` mit/ohne `connected` (AC-215); zwei Instanzen unabhängig. |
| Komponente (Karte, Fake-`hass`) | Eine Taste, kein `room-start` (AC-183); Text und zugänglicher Name folgen der Auswahl (AC-184); Aufrufprotokoll: n = 0 → genau ein `vacuum.start`, kein `app_segment_clean` (AC-185); n = 2, r = 2 → genau ein `app_segment_clean` (AC-186); Wartezustand bis Zustandsänderung, eingefrorene Beschriftung, Chips/Wiederholungen gesperrt, kein Doppelstart nach erfolgreichem Raumaufruf (AC-189, Befund 2); Dialog nur ohne Auswahl (AC-190); Meldungen an der Taste per `aria-describedby`, „Neu laden“ erhalten (AC-192); Wiederholungs-Hinweis (AC-193). Einstellungen: Reihenfolge (AC-210), Segment-Auswahl Tastatur/Tab/zugeklappt (AC-203), Wahl → `set_fan_speed`/`select_option` nach 1 s (AC-195, AC-197), auch im Lauf und im Start-Wartezustand (AC-200), Start sendet keine Stärke (AC-201), Kopfzeile unverändert (AC-202), Ein-/Ausblenden nach Modus inkl. Fokus (AC-208, AC-209), gesperrt bei `unavailable` (AC-199), Flush beim Zuklappen/Ausblenden/Entfernen (AC-215), Fehler-Live-Bereich (AC-212, AC-216), Neuzeichnen bei Änderung der Wisch-Intensität (Befund 3). |
| E2E (`e2e-ha/`) | (1) Beschriftung n = 0/2 und Aufrufe (`vacuum.start` bzw. `app_segment_clean` am Mock); (2) Saugstärke dreimal schnell → genau ein `set_fan_speed` mit letztem Wert; (3) Helfer `vacuum` → nur Saugstärke, Wahl `mop` → nur Wisch-Intensität; (4) Layout im echten Browser: 320 px → Saugstärke genau zwei Zeilen (AC-203), Steuertasten springen nicht bei breiterer Beschriftung (AC-184); (5) Zuklappen sendet sofort (AC-215). |
| Bewusst nicht | Wirkung am echten Gerät (G-4 a–e), Verhalten in `custom`/`smart_mode`; Senden bei Seiten-Entladen und getrennter Verbindung im echten Browser (nur Unit); Rechte von Nicht-Admins; README über eine Textprüfung hinaus. |

**Mock-Erweiterungen** (`dev/homeassistant/config/`, nur Testinstanz, erfundene Daten):

- `custom_components/roborock_mock/vacuum.py`: `MockVacuum` erhält `VacuumEntityFeature.FAN_SPEED`,
  `fan_speed_list` = Referenzliste AC-44 (8 Werte), `fan_speed` = `balanced`, `async_set_fan_speed`
  protokolliert in einem Attribut `fan_speed_calls` (Liste) und setzt `fan_speed`; `reset` leert es.
- `__init__.py`: Testdienst `roborock_mock.set_fan_speed` (externe Änderung ohne Protokoll, für AC-213
  bei Bedarf).
- `configuration.yaml`: `input_select.robert_wischintensitaet` (Optionen wie Referenzgerät G-4 d: `off`,
  `mild`, `standard`, `intense`, `extreme`, `smart_mode`, `custom`; `initial` `mild`), Template-Select
  `select.robert_wischintensitaet`, der ihn spiegelt und beim Setzen zusätzlich `counter.robert_wisch_aufrufe`
  erhöht (Nachweis „genau ein Aufruf“). Modus-Helfer und -Select erhalten **zusätzlich** die Rohoptionen
  des Referenzgeräts `vacuum`, `vac_and_mop`, `mop`, `custom`, `smart_mode` (bestehende Optionen und
  `initial` bleiben, damit vorhandene Tests grün bleiben). `fan_speed_list` des `MockVacuum` = Referenzliste
  (G-4 d bestätigt AC-44). Die Karte bekommt im E2E `entities.mop_intensity` als Überschreibung (Template ist keine
  `roborock`-Plattform).

### Risiken

1. **Raumstart mit Frist (X-1 B):** Neue Meldung „Keine Rückmeldung“, wenn der Roboter nach erfolgreichem
   `app_segment_clean` 90 s nicht wechselt. Gewollt; Komponententest deckt es ab.
2. **Testumbau:** rund 17 Test- und E2E-Dateien nutzen `room-start`/„Räume reinigen“. Gegenmittel:
   gemeinsamer Test-Helfer für die Start-Taste im ersten Inkrement; Umstellung mechanisch, ohne geänderte
   Erwartungen außer den von der Spec geänderten.
3. **Kurzes Zurückspringen der Anzeige** nach erfolgreichem Aufruf, falls HA den Zustand erst danach meldet.
   Erweiterungspunkt: `inflight` bis zur nächsten Attributänderung halten (mit Obergrenze). Erst ändern,
   wenn die Abnahme es zeigt.
4. **G-4 (a)–(c) erst nach Release geprüft:** v0.4.0 erscheint mit ungeprüften Annahmen (README „Bekannte
   Grenzen“). Springen die Stärken nach dem Lauf zurück, folgt eine Spec v0.4.x mit Standard-Helfern; `StrengthSender`
   und `strengths.ts` bleiben, AC-201 entfällt dann. Die Zeilen `custom`/`smart_mode`/`mop_after_vacuum`
   der Sichtbarkeitstabelle sind eine Zeile in `visibleStrengths`.
5. **Größe von `roborock-card.ts`** (heute ~1170 Zeilen) wächst trotz herausgelöster Ansichten. Erweiterungspunkt
   C aus X-1 (Start-Koordinator) bei der nächsten Startart oder für v0.4.2 (mehrere Kopien teilen Auswahl
   und Wartezustand).

### Inkremente v0.4.0

Nummern 16a ff. (die alten Planpunkte 15 bis 17 sind überholt). Produktivcode-Richtwert je Inkrement
150–300 Zeilen; Testumbau zählt nach CLAUDE.md nicht zur Reviewer-Schwelle.

| Nr. | Inhalt | AC | Abhängig von | ui-designer | Reviewer |
|---|---|---|---|---|---|
| 16a | `core/start-button.ts`; Start-Taste in `.controls` mit dynamischem Text, Verteilung nach `intent`, Raumstart-Sendeschritt über `ActionRunner`, „Räume reinigen“ entfernt, Dialog nur ohne Auswahl; Test-Helfer und Selektor-Umbau | AC-182, AC-183, AC-184 (Text/Name), AC-185, AC-186, AC-190 | – | ja (Taste in eigener Zeile) | Startpfade: bei > 250 Zeilen Produktivcode `opus` |
| 16b | Wartezustand mit eingefrorener Beschriftung und Chip-/Wiederholungssperre, Sperrmatrix inkl. `paused`-Hinweis, Meldungen an die eine Taste (`startHint`, Raum-Fehler mit „Neu laden“), AC-191, Wiederholungs-Hinweis | AC-187, AC-188, AC-189, AC-191, AC-192, AC-193 | 16a | ja | Startpfade: `opus` bei Schwelle |
| 16c | `ui/segmented-choice.ts`, `ui/settings-view.ts` (herausgelöst, unabhängig von der Raumliste gerendert, X-7), Wiederholungen als Segment-Auswahl, Reihenfolge | AC-203 (ohne Stärken), AC-210, AC-202, AC-217, AC-218 | 16b | ja (Vorgabe vor Rot, Hell/Dunkel, 320 px) | `sonnet` |
| 16d | `features.ts` FAN_SPEED, `core/strengths.ts` (Modelle, `governingMode`, `visibleStrengths`), `StrengthSender` – nur Kern/Controller, Unit-Tests | AC-194/AC-196 (Modell), AC-206, AC-207, AC-211, AC-213, AC-214, AC-212 (Logik), AC-215 (API) | – (parallel zu 16a–c möglich) | nein | `sonnet` |
| 16e | Saugstärke in der Karte: Anzeige, `callFanSpeed`, Sender-Verdrahtung, Flush beim Zuklappen/Entfernen, Fehleranzeige mit Live-Bereich, Sperre bei `unavailable` | AC-194, AC-195, AC-199 (Saugstärke), AC-200, AC-201, AC-212, AC-215, AC-216 | 16c, 16d | ja (Sichtprüfung) | `sonnet`, `opus` bei Schwelle |
| 16f | Wisch-Intensität: Domainprüfung, Editor-Beschriftung, `shouldUpdate`, Anzeige/Setzen; Sichtbarkeit nach Modus in der Karte, Flush beim Ausblenden, Fokus | AC-196, AC-197, AC-198, AC-199 (Wisch), AC-206 bis AC-209 | 16e | ja | `sonnet`, `opus` bei Schwelle |
| 16g | Mock-Erweiterungen, E2E (1)–(5), README inkl. „Bekannte Grenzen“ G-4 (a)–(c), Version 0.4.0 | AC-205, E2E zu AC-184, AC-185, AC-186, AC-195, AC-203, AC-206, AC-211, AC-215 | 16a–16f | nein | **immer `opus`** (Abnahme der Spec); kein Gerät-Gate, G-4 (a)–(c) als Nachprüfung nach Release |

Reihenfolge: 16a → 16b → 16c → (16d parallel möglich) → 16e → 16f → 16g → Release v0.4.0 →
Nachprüfung G-4 (a)–(c) am Gerät (Änderungen in v0.4.x). 16a/16b berühren
Start- und Schreibpfade: Reviewer achtet auf unveränderte Raumstart-Fehlerregeln (AC-41, AC-117, AC-127)
und darauf, dass bestehende Tests nur mechanisch umgestellt werden.

**Teuer später:** Mehrere Kartenkopien mit getrennten Bereichen (anpassbare Oberfläche, nominell v0.4.2) teilen weder Auswahl noch
Wartezustand noch ausstehende Stärken – das bräuchte einen geteilten Zustand außerhalb des Elements (z. B.
je Vacuum ein Modul-Singleton) und den Start-Koordinator (X-1 C). Standard-Helfer für Stärken (falls G-4 a
„springt zurück“ zeigt) verdoppeln die Logik von Entscheidung 7 je Stärke; dann `ModeStartRunner` zu einem
allgemeinen „Vor-Start-Einstellungen“-Schritt verallgemeinern statt kopieren.

### X-7 Entscheidungen des Nutzers zu den Rückfragen (2026-12-26)

1. **Standard-Reinigungsmodus bleibt ein natives `<select>`** (AC-121, Darstellung unverändert). Die
   Spec heißt ihn jetzt „Wähler“; das Mock-up zeigt an dieser Stelle Kacheln und bleibt unverändert, die
   Karte behält das Auswahlfeld. Folge: `settings-view.ts` übernimmt `modePicker` aus `rooms-view.ts`
   ohne Änderung der Darstellung; der Fokus-Rückfall nach AC-209 zielt auf das `<select>`.
2. **Einstellungsbereich unabhängig von der Raumliste** (Spec AC-217, AC-218): `settings-view.ts` wird von
   der Karte direkt unter dem Raumbereich gerendert (nicht mehr aus `rooms-view.ts`), wenn mindestens ein
   Element vorhanden ist (Modus-Wähler bzw. dessen Leer-/Hinweiszustand, Saugstärke, Wisch-Intensität,
   Wiederholungen); sonst fehlt der Bereich samt Kopfzeile. „Wiederholungen“ erscheinen nur bei
   Raumliste im Zustand `rooms` (während eines Neuladens: zuletzt gezeigter Zustand `roomsSettled`, damit
   nichts springt). Die Zusammenfassung der Kopfzeile ohne Raumliste: nur der Modus-Teil nach AC-129; ohne
   Modus-Teil zeigt sie nichts (keine „n×“-Angabe ohne Wiederholungen). `SettingsDisclosure` bleibt je
   Vacuum (AC-133). Zuschnitt in 16c: Herauslösen und eigenständiges Rendern; 16c erhält zusätzlich
   AC-217/AC-218.

### X-8 Gerätetest G-4 (d) und (e) (Referenzgerät S8 MaxV Ultra, Core-Integration, 2026-12-27)

**Befund:** `fan_speed_list` = Referenzliste AC-44; Wisch-Intensität `off, mild, standard, intense,
extreme, smart_mode, custom`; Reinigungsmodus `vacuum, vac_and_mop, mop, custom, smart_mode`;
`mop_after_vacuum` nicht angeboten; in `custom`/`smart_mode` sind die Stärken am Gerät nicht einstellbar.
Wisch-Modus-Select vorhanden, bleibt außerhalb v0.4.0 (Rolle `mop_mode` ungenutzt).

**Sperre in `custom`/`smart_mode` (Spec AC-219):**

- **A: Regel nach maßgeblichem Modus.** `strengthLock(mode)` in `core/strengths.ts` liefert `"mode"` für
  `custom`/`smart_mode` (benannte Liste `MODES_WITHOUT_STRENGTHS`). Beide Auswahlen sichtbar, gesperrt,
  Hinweis „In diesem Modus nicht einstellbar“; Vorrang vor „nicht verfügbar“ (AC-199). Vorteile: wirkt auch
  für die Saugstärke, die als Vacuum-Attribut nie `unavailable` wird; im Dock bereits nach dem
  Standardmodus (der nächste Start läuft in diesem Modus); eine Regelstelle neben `visibleStrengths`.
  Nachteile: feste Modusliste (bei anderen Geräten ggf. ergänzen).
- **B: Nur nach Entitätszustand** (`unavailable` → AC-199). Verworfen: greift für die Saugstärke nicht und
  im Dock nicht, wenn das Select noch `vac_and_mop` zeigt (G-2), obwohl der Helfer `smart_mode` vorgibt.
- **C: Ausblenden wie irrelevante Stärken.** Verworfen: Die Stärken sind nicht irrelevant, sondern vom
  Gerät gesteuert; der Hinweis erklärt das, Ausblenden ließe den Nutzer raten.

**Entscheidung: A.** Beim Übergang in die Sperre ruft die Karte `sender.discard()` und `clearError()`
(kein Flush, das Gerät nähme den Wert nicht an). `sync` des Senders bekommt dazu `locked: boolean`; eine
Wahl bei Sperre wird ignoriert.

**Bezeichnungen:** eigene Tabelle de/en für beide Stärken (Spec „Bezeichnungen der Stärken“), Rückfall
Rohwert (AC-45).

**Pseudo-Optionen `off`/`smart_mode`/`custom` in den Segment-Auswahlen – entschieden: A (Nutzer,
2026-12-27, Spec OE-7, AC-220).** **A: ausblenden** (benannte Liste `PSEUDO_STRENGTH_OPTIONS` in `core/strengths.ts`,
ein Filter in `buildFanSpeedChoice`/`buildMopIntensityChoice`; ein aktueller Gerätewert aus dieser Liste
wird als „außerhalb der Optionen“ angezeigt). Begründung: Diese Werte schalten am Gerät faktisch den
Reinigungsmodus um (Saugstärke `off` ≈ „Nur Wischen“, Wisch `off` ≈ „Nur Saugen“, `smart_mode`/`custom`
sperren die Stärken), kollidieren mit dem Standardmodus-Helfer (Entscheidung 7) und ließen im Lauf die
Sichtbarkeit (X-3) und die Sperre (oben) unmittelbar nach der eigenen Wahl kippen. Alternative **B**
(alle wählbar) braucht keinen Code, erbt aber diese Effekte. Aufwand S. Umsetzung: Filter in 16d
(Kern, Unit-Tests: Referenzliste → 5 bzw. 4 Segmente, aktueller Wert `off` → kein Segment gewählt,
Bezeichnung „Aus“ neben der Beschriftung, Liste nur aus Pseudo-Optionen → Auswahl fehlt); `StrengthSender`
nimmt nur Werte aus den gefilterten Optionen an (`sync` erhält die gefilterte Liste). E2E (16g): AC-203 mit
höchstens zwei Zeilen bei 320 px für 5 bzw. 4 Segmente.

**Nachprüfung am Gerät nach Release v0.4.0 (kein Abnahme-Gate, Nutzerentscheidung 2026-12-27):** G-4 (a)
Rücksprung nach dem Lauf, (b) Einfluss des Modus-Setzens, (c) Wirkung während des Laufs. v0.4.0 nennt sie
in der README als ungeprüfte Annahmen; AC-200/AC-201 gelten vorläufig; Änderungen kommen in v0.4.x (bei
Rücksprung Standard-Helfer, siehe „Teuer später“). Inkremente: AC-219 und AC-220 (Filter) in 16d (Kern) sowie 16e/16f (Karte).

### X-9 Override der Wisch-Intensität ohne Registry-Eintrag (Review 16f, 2026-12-27)

**Sachverhalt:** X-7 sieht vor, dass die Karte nur `roles.mop_intensity` beobachtet. AC-196/AC-198 verlangen,
dass ein im Editor gesetztes `entities.mop_intensity` (Domain `select`) auch ohne Registry-Eintrag wirkt;
`resolveRoles` führt solche Overrides als `invalid_overrides` (Rolle `null`).

- **A: Fallback in der Karte.** `mopIntensityId` in `roborock-card.ts` nimmt `roles.mop_intensity`, sonst
  `config.entities.mop_intensity`, sofern `config.ts` die Domain `select` geprüft hat. Vorteile: bereits
  umgesetzt und durch AC-198-Tests abgedeckt; `core/roles.ts` bleibt rollenneutral. Nachteil: eine Regel
  zur Rollenauflösung liegt außerhalb von `core/roles.ts`.
- **B: Ausnahme in `resolveRoles`.** Rolle `mop_intensity` akzeptiert Overrides ohne Registry. Nachteile:
  rollenspezifischer Sonderfall im sonst einheitlichen Override-Pfad, `roles.ts` kennt keine Zustände/Domains
  und müsste die Domainprüfung doppeln; Tests in `core/roles.test.ts` (Override-Fälle, Zeilen ~120–132)
  wären zu ergänzen. Kein fachlicher Mehrwert.

**Entscheidung: A.** Sicherheit identisch: Die Karte ruft nur `select.select_option` mit Werten aus den
`options` der Entität auf, Rechte prüft HA. `invalid_overrides` bleibt für `mop_intensity` gesetzt; die Karte wertet
das Feld derzeit nicht aus (bei späterer Auswertung `mop_intensity` mit Fallback ausnehmen). Tests: AC-198 bleibt maßgeblich
(Karten-Ebene); `core/roles.test.ts` unverändert. Wird ein zweiter Override-Fallback nötig, die Regel nach
`core/roles.ts` verlegen (dann B für alle betroffenen Rollen).

## Nachtrag: v0.4.1 – Startfrist nach Status, Wisch-Intensität im Lauf, Bereich „Dock“ (2026-12-27)

- **Status:** angenommen. Rückfragen R-1 bis R-3 vom Nutzer am 2026-12-27 nach Empfehlung beantwortet
  (unten); Spec um AC-242 ergänzt.
- **Spec:** `docs/specs/roborock-card-v0.4.1-entwurf.md` (AC-221 bis AC-241, freigegeben 2026-12-27;
  A-1 bis A-7 sind Arbeitsannahmen), Backlog v0.4.1 in `roborock-card-v0.4.0-entwurf.md`, Verlaufsdaten
  `history-12.csv` (Plan 08:43:31, Status `washing_the_mop` 08:43:32, `vacuum.robert` `docked` bis
  `cleaning` 08:45:50).
- **Kennung:** Y-1 ff. („V“ ist seit v0.3.2 vergeben), Inkremente 17a ff.
- **Befunde im Code (entscheidend):**
  1. Heute gibt es **zwei** 90-s-Fristen für einen Start: `START_TIMEOUT_MS` im `ActionRunner` (Browser-Timer
     ab dem Sendeschritt; steuert Wartezustand der Taste, Sperre von Pause/Stopp und „Keine Rückmeldung“,
     AC-90/AC-181) und `START_GRACE_SECONDS` im Reducer (Ereignis `launch`, Serverzeit ab der Rückkehr des
     Aufrufs; steuert Phase `starting`, Anzeige „Roboter startet …“ und Rückfall AC-166). Dazu vergisst der
     `RunController` sein `ownLaunch` nach `launch.at + START_GRACE_SECONDS`.
  2. Der Reducer bekommt Status-Sensor-Ereignisse bereits (`status`), wertet aber nur `cleaning` aus. Live-
     Ereignisse werden in Ankunftsreihenfolge eingespeist und auf `lastAt` angehoben (`feed`), beim
     Nachspielen nach `at` sortiert.
  3. `StrengthSender.flush()` sendet „fire and forget“ (`void this.run`); eine Reihenfolge „erst Wert, dann
     Start“ ist so nicht herstellbar. `sync({ locked: true })` löscht außerdem `inFlight` und den Fehler –
     für eine Laufsperre, die genau in dem Moment beginnt, in dem der ausstehende Wert gesendet wird, falsch.
  4. Alle vier Dock-Schalter hängen in HA Core (`roborock/switch.py`, V1-Geräte wie S8 MaxV Ultra) am
     **Dock-Gerät** (`is_dock_entity=True`): `translation_key` `mop_drying`, `mop_washing`, `dust_emptying`
     (`DOCK_SWITCH_DESCRIPTIONS`) und `child_lock` (`SWITCH_DESCRIPTIONS`). Das abweichende Präfix
     `switch.robert_dock_kindersicherung` ist eine Folge der Entity-ID-Vergabe, nicht eines anderen Geräts.
     `findDock` (Kennung `<duid>_dock`, ohne Kennungen Name „<Vacuum> Dock“) und `on_dock` gibt es bereits.
  5. Beifund (nicht v0.4.1): Die Rolle `dnd` sucht `translation_key` `do_not_disturb`; HA Core nennt ihn
     `dnd_switch`. Die Rolle wird derzeit nicht angezeigt → Issue anlegen, nicht in diesem Release ändern.

### Y-1 Statusgesteuerte Startfrist (AC-224 bis AC-227)

**Wo sitzt die Regel?**

- **A: Reiner Reducer als einzige Regelstelle, `ActionRunner` nur noch freigeben.** Das bestehende
  `launch` des Reducers (V-1) erhält die Lebenszeichen-Logik und die neue Frist; `nextDeadline` liefert sie,
  der `RunController` stellt seinen einen Timer darauf (wie heute). Der `ActionRunner` behält seine 90 s
  (ohne Lebenszeichen gilt AC-90 unverändert) und bekommt eine generische Methode `release(action)`, die
  ein Warten ohne `timedOut` beendet; die Karte ruft sie, sobald `RunView.start_alive` gilt. Vorteile: eine
  Regelstelle, als Ereignisfolge mit Zeitstempeln testbar (Beispiele aus AC-226 wörtlich als Tests);
  derselbe Zeitmechanismus wie Startfrist und Vorwert-Frist (V-2); Nachspielen nach Neuladen der Maps
  liefert dasselbe Ergebnis; `ActionRunner` bleibt statusneutral. Nachteile: Reducer und Controller wachsen
  leicht; Fristen in Serverzeit erben die bekannte Versatzlücke (N-4, s. Risiken). Aufwand M.
- **B: Eigener `StartWatch`-Controller in Browserzeit** (reiner Kern `core/start-window.ts` + Timer), der
  Lebenszeichen und Frist berechnet und dem Reducer das Ende per neuem Ereignis `launch_end` meldet.
  Vorteile: frei von Uhrversatz. Nachteile: dritte Zeitquelle neben `ActionRunner` und Reducer; der Reducer
  verliert seine eigene Startfrist (V-1-Vertrag ändert sich), das Nachspielen braucht zusätzlich das
  Ende-Ereignis; Regeln verteilt auf drei Stellen. Aufwand M–L.
- **C: `ActionRunner` verlängert `START_TIMEOUT_MS` nach Status.** Verworfen: Der generische Runner
  (auch Kartenwahl) müsste Status-Sensor und Lebenszeichen kennen; die Anzeige-Frist im Reducer bliebe bei
  90 s, d. h. „Roboter startet …“ fiele trotzdem nach 90 s zurück (AC-226 verletzt) – zwei Regelstellen.

**Entscheidung: A.**

**Lebenszeichen und Zeitbasis (A-2).** Ein Lebenszeichen wird **nicht** über einen Zeitstempelvergleich
„Status-`last_changed` > Auslösezeit“ erkannt, sondern über Reihenfolge und Ausgangswert – damit ist es
unabhängig vom Uhrversatz:

1. Die Karte liest beim **Auslösen** (Tippen, vor Modus, Helfer und Aufruf) den Zustand des Status-Sensors
   und übergibt ihn mit `runController.launch(job, rooms, status_before)`; das Ereignis wird
   `{ type: "launch", at, job, rooms, status_before }` (auch im gespeicherten `ownLaunch`).
2. Der Reducer führt `status_now` (letzter Status-Wert, unabhängig vom Lauf). Beim `launch`: Ist `status_now`
   ein Lebenszeichen-Status **und** ≠ `status_before`, gilt das Lebenszeichen ab `launch.at` (der Wechsel
   lag zwischen Auslösen und Rückkehr des Aufrufs oder ist beim Nachspielen vor `launch` einsortiert).
3. Während `launch` gesetzt ist: ein `status`-Ereignis mit Wert aus `START_SIGN_STATUSES` und ≠ vorigem
   `status_now` setzt `launch.sign = Wert`, `launch.alive = true`; jeder andere Wert (auch `unavailable`,
   `unknown`, andere Schreibweise) bei gesetztem `sign` beendet es: `sign = null`, `sign_end = at`.
4. AC-227 folgt daraus: Steht der Sensor schon vor dem Auslösen auf `washing_the_mop` und wechselt nicht,
   gibt es kein Ereignis und `status_now === status_before` → kein Lebenszeichen, 90 s. Ohne Status-Sensor
   kommt nie ein `status`-Ereignis → v0.4.0-Verhalten.

`START_SIGN_STATUSES = ["washing_the_mop", "emptying_the_bin"]` steht nur in `core/run-reducer.ts` (NFA
„Liste an genau einer Stelle“); die Ansicht bekommt nur den Wert.

**Rechenregel (AC-226, A-4)** als reine Funktion `launchDeadline(launch)` in `core/run-reducer.ts`:

- `sign !== null` → `launch.at + START_MAX_SECONDS` (600, neue benannte Konstante);
- sonst `min(launch.at + START_MAX_SECONDS, (sign_end ?? launch.at) + START_GRACE_SECONDS)` (90 s bleiben
  die Konstante für den Nachlauf).

`nextDeadline` und `settle` verwenden `launchDeadline` statt `launch.at + START_GRACE_SECONDS`. Bezugspunkt
bleibt `launch.at` (Rückkehr des Aufrufs, wie V-1); die Abweichung zum Tippen beträgt die Dauer von Modus,
Helfer und Aufruf (wenige Sekunden) und war schon in v0.4.0 so. Beispiele: Befund → `cleaning` nach 139 s
startet den Lauf (`startRun` löscht `launch`); Lebenszeichen endet bei 120 s → Ablauf 210 s; Lebenszeichen
hält 11 min → Ablauf 600 s.

**`RunView`** erhält `start_sign: "washing_the_mop" | "emptying_the_bin" | null` (anliegendes
Lebenszeichen, nur in Phase `starting`) und `start_alive: boolean` (seit dem Auslösen trat eines ein). Der
**`RunController`** vergisst `ownLaunch` nicht mehr nach `START_GRACE_SECONDS`, sondern wenn der Reducer
keinen `launch` mehr hält (Laufbeginn oder `launchDeadline` erreicht), spätestens nach
`START_MAX_SECONDS` (Obergrenze für das Nachspielen).

**Freigabe in der Karte (AC-225).** In `willUpdate`: `phase === "starting" && start_alive` →
`actionRunner.release("start")` (Timer weg, kein `timedOut`, also kein „Keine Rückmeldung“). Damit endet
`startWaiting`, die Beschriftung taut auf, Chips und „Wiederholungen“ folgen wieder der Matrix.

- `buildControls` erhält `start_alive: boolean`: Pause und Stopp zusätzlich bei `docked`/`idle` bedienbar.
  `actionsLocked` (AC-189) bleibt unverändert, denn er greift nur bis zur Rückkehr des Aufrufs, und ohne
  Rückkehr gibt es kein `launch` und damit kein `start_alive`.
- `buildStartButton` erhält `start_expected: boolean` (= `phase === "starting" && start_alive`): `intent`
  ist dann `null` (kein zweiter Start). Darstellung nach **R-2** (entschieden): ohne Spinner, aktuelle
  Beschriftung, `aria_disabled: true`, `hint` = neuer Schlüssel `start_hint_already_started` („Start bereits
  ausgelöst“ / „Start already triggered“), Spec AC-242.
- Auftragsanzeige: In Phase `starting` zeigt `run-list-view.ts` bei `start_sign` „Moppwäsche …“ bzw.
  „Staubentleerung …“ an der Stelle von „Roboter startet …“ (gleiches Element, nur der Text wechselt).
- `ActionRunner.trigger` bekommt die Frist als Parameter (`timeoutMs`, Standard `ACTION_TIMEOUT_MS`); beide
  Start-Sendeschritte übergeben `START_TIMEOUT_MS`. Damit entfällt die Kopplung an den Aktionsnamen
  „start“ (Backlog aus W-4).

**Risiken Y-1.** (1) Fristen in Serverzeit: Bei einem nicht korrigierten Vorlauf der Browseruhr (15 bis 80 s,
N-4) liegt `launch.at` zu spät, `sign_end` (Server-`last_changed`) korrekt; der Nachlauf von 90 s kann sich
um diesen Betrag verkürzen. Innerhalb von ±15 s höchstens 15 s Fehler. Akzeptiert wie N-4. (2) Kehrt der
Start-Aufruf nicht zurück, während der Roboter schon den Mopp wäscht, gibt es kein `launch` und damit kein
Lebenszeichen; nach 90 s erscheint AC-90 (v0.4.0-Verhalten, Dienstaufrufe kehren in der Praxis in
Sekunden zurück). (3) Ein Lebenszeichen zwischen dem Ablauf des `ActionRunner` (ab Sendeschritt) und dem der
Reducer-Frist (ab Rückkehr) ist möglich, aber nur in einem Fenster von der Dauer des Aufrufs: AC-90 wurde dann
schon gezeigt. (4) Pause/Stopp im Zustand `docked` während der Moppwäsche (A-3 offen): Wechselt das Vacuum
darauf nicht, endet das Warten des `ActionRunner` nach 20 s mit „Keine Rückmeldung“. Nach **R-3**
(entschieden) beendet Stopp die Erwartung des Laufs nicht; Frist und Wisch-Sperre folgen weiter AC-226.

### Y-2 Wisch-Intensität im Lauf gesperrt (AC-228 bis AC-231)

**Definition „Lauf“** als reine Funktion `inRun({ vacuum_state, start_expected })` in `core/strengths.ts`:
`true`, wenn `vacuum_state ∈ {cleaning, paused, returning}` (b) oder die Karte einen eigenen Start erwartet
(a). Die Karte setzt `start_expected = startWaiting || runView.phase === "starting"`: `startWaiting` deckt
die Zeit vom Tippen bis zur Rückkehr bzw. bis zum Ablauf des `ActionRunner` ab, `starting` die Zeit nach der
Rückkehr bis Laufbeginn oder `launchDeadline` (Y-1). Ein gescheiterter Aufruf erzeugt kein `launch` →
Sperre endet. Moppwäsche nach dem Lauf (`docked`, kein eigener `launch`) ist kein Lauf.

**Sperrgrund und Rangfolge** als reine Funktion `strengthLock({ unavailable, mode_locked, in_run })` →
`"unavailable" | "mode" | "run" | null`, ersetzt die zwei Booleans an `settings-view.ts`; die Saugstärke
übergibt immer `in_run: false` (AC-231). Rangfolge nach **R-1** (entschieden): `"mode"` vor
`"unavailable"` vor `"run"` (AC-219 maßgeblich, AC-229 angepasst).

**Senden vor dem Start (AC-230):**

- **A: `StrengthSender.flushNow(): Promise<void>` und eigener Sperrgrund „Lauf“ im Sender.** `flushNow`
  nimmt den ausstehenden Wert synchron (Timer weg, `pending → inFlight`), sendet nur, wenn er vom
  Gerätewert abweicht, und löst nach der Rückkehr auf; es wird nie verworfen (Fehler setzt wie heute
  `error`, AC-212). `sync` erhält statt `locked: boolean` den Grund `lock: "mode" | "run" | null`: `"mode"`
  wie bisher (verwerfen, Fehler löschen); `"run"` verwirft nur `pending` (AC-230 zweiter Teil, Lauf aus der
  App) und lässt `inFlight` und `error` stehen. In `onStart` in dieser Reihenfolge: Intent prüfen →
  `const sent = mopSender.flushNow()` (synchron vor jeder Sperre) → neues Flag `strengthFlushing` (Teil von
  `startLocked`, also sofort Wartezustand und Laufsperre, kein Doppelstart) → `await sent` → bestehende
  Startkette unverändert (Modus, Helfer, AC-127-Prüfung, Aufruf). Scheitert das Setzen, läuft der Start
  trotzdem. Die Saugstärke wird nicht angefasst (AC-231, AC-201). Vorteile: kleinster Eingriff, Reihenfolge
  garantiert, Sender bleibt mit Fake-Timern prüfbar. Nachteile: `onStart` wird asynchron um einen Schritt
  länger; ein weiteres Flag in `startLocked`. Aufwand S–M.
- **B: Schritt „Vor-Start-Einstellungen“ in `ModeStartRunner`** (in X-4 „Teuer später“ angedacht).
  Vorteile: alle Vor-Start-Schritte an einer Stelle. Nachteile: verallgemeinert einen abgenommenen Pfad für
  einen einzigen Wert; mehr Regressionsrisiko. Erst sinnvoll, wenn Standard-Helfer für Stärken kommen.
- **C: `flush()` ohne Warten, dann sofort starten.** Verworfen: Die Reihenfolge der Ausführung in HA ist
  nicht garantiert (Dienste laufen nebenläufig), AC-230 verlangt „erst danach“.

**Entscheidung: A.** Beim Eintritt in die Laufsperre ruft die Karte keinen `flush` (anders als beim
Ausblenden, AC-215): Nur der eigene Start sendet, alles andere wird verworfen.

**Risiko Y-2.** Der Modus wird **nach** dem Wert gesetzt (Spec: W vor den Schritten nach AC-113). Setzt das
Gerät beim Moduswechsel die Wisch-Intensität zurück (G-4 b), geht W verloren. Das steht nicht im Widerspruch
zur Spec, ist aber in der README unter „Bekannte Grenzen“ zu nennen; Gerätetest nach Release.

### Y-3 Bereich „Dock“ (AC-232 bis AC-240)

**Geprüft am 2026-12-27 (Review 17e) gegen den Quellcode von HA Core,
`homeassistant/components/roborock/switch.py` (Branch `dev`):** Die `translation_key` `child_lock`,
`dust_emptying`, `mop_washing` und `mop_drying` existieren. `child_lock` ist ein Dock-Schalter
(`is_dock_entity=True`); `dust_emptying`, `mop_washing`, `mop_drying` sind `RoborockDockSwitch`, ebenfalls
am Dock-Gerät (`dock_device_info`). Diese drei sind Aktionsschalter: Das Dock beendet die Aktion selbst,
der Schalter geht dann von allein auf „aus“ (die Kachel zeigt „An“ = läuft). Beifund: Der Schlüssel des
Nicht-stören-Schalters heißt `dnd_switch` (Issue #10). Nicht geprüft: der `translation_key` am Gerät des
Nutzers (Registry-Export), und ob die Entitäten dort wie erwartet am selben Dock-Gerät hängen.

**Erkennung:**

- **A: Vier neue Rollen im bestehenden Rollenmechanismus.** `types.ts` `ROLES` und `core/roles.ts` `RULES`
  um `dock_mop_drying` (`mop_drying`), `dock_mop_washing` (`mop_washing`), `dock_dust_emptying`
  (`dust_emptying`), `dock_child_lock` (`child_lock`) ergänzen, alle `domain: "switch"`, Plattform
  `roborock`, `on_dock: true`. Neu in `RoleRule`: `fallback_vacuum: true` für diese vier – findet sich auf
  dem Dock-Gerät nichts (oder gibt es kein Dock-Gerät), wird auf dem Vacuum-Gerät gesucht (deckt Modelle ab,
  bei denen z. B. `child_lock` am Roboter hängt). Vorteile: gleiche Regel wie alle Rollen (Entscheidung 2),
  `findDock` inkl. Rückfall für Nicht-Admins wiederverwendet, Editorfelder und Overrides kommen fast
  kostenlos. Nachteile: `ROLES` wächst auf 17; abweichende `translation_key` anderer Modellreihen (z. B.
  Q10 `dust_collection`) bleiben unerkannt (Override hilft). Aufwand S.
- **B: Erkennung über Namen/Entity-ID-Präfix.** Verworfen (Spec: Präfixe uneinheitlich).
- **C: Alle `switch`-Entitäten des Dock-Geräts anzeigen.** Verworfen: bringt fremde Schalter (z. B.
  `status_indicator`), keine feste Reihenfolge und Beschriftung nach AC-233.

**Entscheidung: A.**

**Overrides und „Entität fehlt“ (AC-236, AC-238).** `config.ts` prüft für die vier Schlüssel die Domain
`switch` (neue Schlüssel, keine Rückwärtsfolgen; Meldung wie AC-63/AC-198). Wie bei X-9 soll ein
überschriebener Schalter auch ohne Registry-Eintrag wirken. Mit dem zweiten Fall dieser Art zieht die Regel
in den Kern, aber nicht in `resolveRoles` (der keine Zustände kennt), sondern in die neue reine Funktion
`dockTiles` in `core/dock.ts`: `entity_id = override ?? role`, Kachel nur, wenn die Entität in
`hass.states` existiert. `mop_intensity` bleibt bei X-9 A (kein Umbau ohne Not).

**Schalten:**

- **A: Kleiner `DockSwitcher` (ReactiveController) in `dock-switcher.ts`.** Je Rolle `pending` (bis zur
  Rückkehr des Aufrufs, A-7: keine optimistische Anzeige) und `failed`; `toggle(role, entityId, state)`
  ruft genau einmal `switch.turn_on`/`turn_off` (`callSwitch` in `ha/services.ts`), ignoriert Auslösen bei
  `pending`, Laufzähler je Rolle gegen veraltete Antworten, `failed` endet mit dem nächsten `toggle`;
  `reset()` beim Wechsel der Vacuum-Entität, `hostDisconnected` → `reset`. Vorteile: Muster wie
  `ActionRunner`/`StrengthSender`, Kacheln unabhängig voneinander (AC-234 „dieselbe Kachel“), voll
  unit-testbar. Aufwand S.
- **B: `ActionRunner` je Kachel.** Verworfen: wartet auf einen Vacuum-Zustandswechsel mit 20-s-Frist und
  „Keine Rückmeldung“ – andere Semantik als AC-234/AC-235.
- **C: Felder in der Karte.** Verworfen: `roborock-card.ts` (> 1400 Zeilen) wächst weiter, Logik nur über
  Komponententests prüfbar.

**Entscheidung: A.**

**Modell und Ansicht.** `core/dock.ts` → `buildDock({ tiles, vacuum_state, pending, failed })` liefert
`null` (kein Bereich, AC-232) oder `{ robot_unavailable, tiles: [{ role, label, state: "on" | "off" |
"unavailable", disabled, pending, error }] }` in fester Reihenfolge (AC-233). Gesperrt ist eine Kachel bei
eigener Entität `unavailable`/`unknown` (Text „Nicht verfügbar“, AC-236) oder bei Vacuum
`unavailable`/`unknown` (Zustand bleibt sichtbar, gemeinsamer Hinweis, AC-237 – Annahme, bei Gegenvariante
eine Zeile in `buildDock`). Laufsperren fließen bewusst nicht ein (AC-239). `ui/dock-view.ts`
(`renderDock`) rendert `<section aria-labelledby>` mit Überschrift, Raster mit zwei Spalten, je Kachel ein
`<button role="switch" aria-checked>` (Leertaste/Eingabetaste nativ), `aria-disabled` statt `disabled`,
`aria-describedby` auf die Fehlermeldung, ein dauerhaft gerenderter `aria-live="polite"`-Bereich für die
Fehlermeldung. Icons als eigene SVG-Pfade in `ui/icons.ts` (`aria-hidden`, Annahme AC-233; bei
Gegenvariante `ha-state-icon` statt Pfad, Modell unverändert). Die Karte rendert den Bereich nach
`settings-view` an derselben Stelle, unabhängig von Raumliste und Auf/Zu (AC-232). `shouldUpdate` beobachtet
die vier Entitäten. Gestaltung, Maße, Zustände: Vorgabe des ui-designers vor Rot (Spec, UI-Anforderungen).

### Y-4 Modus `custom` und Raumzahl (AC-221 bis AC-223)

**`custom` im Wähler.** Benannte Liste `UNSELECTABLE_MODES = ["custom"]` in `core/default-mode.ts`;
`buildModePicker` filtert sie aus `options` (Leerzustand nach AC-121, wenn nichts übrig bleibt) und liefert
bei Helferwert `custom` (gültige Select-Option) zusätzlich `unselectable_value: "custom"`.
`resolveDefaultMode` bleibt unverändert, damit ein Start weiter `custom` setzt (AC-222, A-6).

- **A: `<option value="custom" disabled selected>` im nativen `<select>`** plus Hinweis per
  `aria-describedby`. Vorteile: Browser zeigen eine deaktivierte, gewählte Option als aktuellen Wert und
  lassen sie weder per Zeiger noch per Tastatur wählen; Darstellung bleibt nach X-7 ein natives `<select>`.
  Nachteile: Screenreader sagen „nicht verfügbar“ bzw. „abgeblendet“ zusätzlich an (unschädlich, deckt sich
  mit dem Hinweis). Aufwand S.
- **B: Wert als Text neben einem `<select>` ohne Auswahl.** Verworfen: zwei Anzeigen für einen Wert, ein
  `<select>` ohne gewählte Option zeigt je nach Browser die erste Option an (irreführend).

**Entscheidung: A.** **Raumzahl (AC-223):** Zähler `rooms-count` und Text `rooms_selected_count` entfallen
ersatzlos aus `rooms-view.ts`/`i18n.ts`; keine Architekturfrage.

### Modulzuschnitt (v0.4.1)

| Ort | Änderung |
|---|---|
| `src/core/run-reducer.ts` | `status_now`, `launch.status_before`/`sign`/`alive`/`sign_end`, `START_SIGN_STATUSES`, `START_MAX_SECONDS`, `launchDeadline`, `RunView.start_sign`/`start_alive`. |
| `src/run-controller.ts` | `launch(job, rooms, status_before)`; `ownLaunch` lebt so lange wie der Reducer-`launch`, höchstens `START_MAX_SECONDS`. |
| `src/action-runner.ts` | `trigger(..., timeoutMs)`, `release(action)`; Namenskopplung „start“ entfällt. |
| `src/core/actions.ts`, `src/core/start-button.ts` | `start_alive` bzw. `start_expected` als Eingang. |
| `src/core/strengths.ts`, `src/strength-sender.ts` | `inRun`, `strengthLock`; `flushNow`, `sync({ lock })`. |
| `src/core/default-mode.ts`, `src/ui/settings-view.ts` | `UNSELECTABLE_MODES`, `unselectable_value`; Sperrgrund statt zwei Booleans, Hinweis „Im Lauf nicht änderbar“. |
| `src/types.ts`, `src/core/roles.ts`, `src/config.ts`, `src/editor-schema.ts` | Vier Dock-Rollen, `fallback_vacuum`, Domainprüfung `switch`, vier Editorfelder. |
| `src/core/dock.ts`, `src/dock-switcher.ts`, `src/ha/services.ts` (neu bzw. `callSwitch`) | Dock-Modell, Schalt-Controller. |
| `src/ui/dock-view.ts` (neu), `src/ui/icons.ts`, `src/ui/styles.ts`, `src/ui/run-list-view.ts`, `src/ui/rooms-view.ts`, `src/i18n.ts` | Bereich „Dock“, vier Icons, Texte de/en, Status-Text im Wartezustand, Zähler entfernt. |
| `src/roborock-card.ts` | `status_before` beim Tippen, `release`, `strengthFlushing` und Reihenfolge in `onStart`, Laufsperre, Dock-Verdrahtung, `shouldUpdate`. |

`packages/` bleibt unberührt (nichts wird zweimal gebraucht). Keine neue Abhängigkeit.

**Datenfluss.** Neu gelesen: Zustand des Status-Sensors beim Tippen (Karte) und als `status`-Ereignis
(Controller, schon vorhanden); `state` der vier Dock-Schalter (neu in `shouldUpdate`). Status-Ereignis →
Reducer (`launch.sign`) → `RunView` → Karte: `release`, Pause/Stopp, Start-Taste, Text, Laufsperre;
`nextDeadline` → ein Timer im Controller → `clock` → Rückfall. Dock: Tippen → `DockSwitcher.toggle` → ein
Dienstaufruf → HA meldet den neuen Zustand über `hass` → Kachel folgt; lokal nur `pending`/`failed` je
Rolle, nichts gespeichert.

### Teststrategie (v0.4.1)

| Schicht | Inhalt |
|---|---|
| Unit (Kern) | Reducer als Ereignisfolgen: Befund (`launch` mit `status_before` `charging`, +1 s `washing_the_mop`, +139 s `cleaning` → Lauf, kein Rückfall); Ende des Lebenszeichens bei 120 s → Ablauf genau bei 210 s; 11 min Lebenszeichen → Ablauf 600 s; `status_before` = `washing_the_mop` ohne Wechsel → 90 s (AC-227); Wechsel vor `launch` (Status zwischen Tippen und Rückkehr, auch beim Nachspielen sortiert) zählt; `emptying_the_bin`, `unavailable` beendet Lebenszeichen; ohne Status-Ereignisse wie v0.4.0. `inRun`/`strengthLock` tabellarisch inkl. Rangfolge. `buildModePicker` mit `custom`. `resolveRoles`: vier Dock-Rollen am Dock, Rückfall Vacuum-Gerät, ohne Kennungen über den Namen. `dockTiles`/`buildDock`: Reihenfolge, fehlende Entität, `unavailable`, Vacuum `unavailable`. Config: Domainfehler `switch`. |
| Unit (Controller) | `ActionRunner`: `release` ohne `timedOut`, Frist als Parameter. `RunController`: Timer auf verlängerte Frist, `ownLaunch` über 90 s hinaus erhalten, nach Ablauf vergessen (Fake-Timer). `StrengthSender`: `flushNow` sendet einmal bzw. nicht bei gleichem Wert, löst nach Rückkehr auf, Fehler setzt `error`; `lock: "run"` verwirft `pending`, lässt `inFlight`/`error`. `DockSwitcher`: genau ein Aufruf, Doppeltipp ignoriert, Fehler bis zum nächsten Tippen, veraltete Antwort stumm. |
| Komponente (Karte, Fake-`hass`, Fake-Timer) | AC-224/AC-225: Befundfolge → kein „Keine Rückmeldung“, Taste frei, Pause/Stopp bei `docked` bedienbar, „Moppwäsche …“, zweites Tippen ohne Aufruf; AC-226 Rückfall bei 10 min ohne Meldung; AC-227. AC-228 bis AC-231: Sperre ab Tippen bis Laufende, Hinweis per `aria-describedby`, Fokus bleibt; Aufrufprotokoll: `select_option` vor `vacuum.start`/`app_segment_clean`, Fehler → AC-212 und Start trotzdem; Saugstärke im Lauf sendet nach 1 s. AC-221 bis AC-223. AC-232 bis AC-239: Bereich, Reihenfolge, `role="switch"`, Aufrufe, Fehler-Live-Bereich, Sperren. |
| E2E (`e2e-ha/`) | Mock: vier Template-Switches mit `unique_id` als Overrides (keine `roborock`-Plattform), Modus-Optionen mit `custom` (vorhanden). (1) Dock-Kachel tippen → Schalter wechselt; 320 px zwei Spalten ohne waagrechtes Scrollen, `forced-colors`-Sichtprüfung; (2) `custom` im Wähler nicht wählbar; (3) Vacuum `cleaning` → Wisch-Intensität gesperrt, Saugstärke sendet. |
| Bewusst nicht | Startfrist im E2E (Minuten-Zeitabläufe, vollständig mit Fake-Timern abgedeckt); Annahme von Pause/Stopp während der Moppwäsche am Gerät (A-3), Folgelauf bei Saugstärke (A-1), Rücksetzen von W durch den Modus (Y-2) – Gerätetests nach Release; Rechte von Nicht-Admins für `switch.turn_on`; Erkennung bei anderen Modellreihen. |

### Rückfragen an den Nutzer (beantwortet am 2026-12-27, jeweils nach Empfehlung)

- **R-1 Rangfolge der Hinweise (Widerspruch AC-229 ↔ AC-219/X-8):** AC-229 setzte „nicht verfügbar“ vor
  „In diesem Modus nicht einstellbar“; AC-219 (v0.4.0, umgesetzt) lässt den Modus-Hinweis „nicht
  verfügbar“ ersetzen. **Entschieden (a):** AC-219 bleibt maßgeblich, Rangfolge Modus → nicht verfügbar →
  Lauf; AC-229 in der Spec angepasst. Verworfen (b): Rangfolge nach AC-229.
- **R-2 Start-Taste nach einem Lebenszeichen (AC-225):** **Entschieden (a):** Taste ohne Spinner, aufgetaute
  Beschriftung, `aria-disabled` mit Hinweis „Start bereits ausgelöst“ (en: „Start already triggered“), per
  `aria-describedby`; Spec AC-242. Verworfen (b): bedienbar aussehen, Tippen still ignorieren.
- **R-3 Stopp während der Moppwäsche:** **Entschieden:** Stopp beendet die Erwartung des Laufs nicht; es gilt
  weiter AC-226 (Rückfall bis zu 90 s nach dem Ende des Lebenszeichens, höchstens 10 min). In der Spec als
  Nicht-Ziel vermerkt; Nachschärfen nur nach Gerätetest (A-3).

### Inkremente v0.4.1

Produktivcode-Richtwert je Inkrement 50–300 Zeilen.

| Nr. | Inhalt | AC | Abhängig von | ui-designer | Reviewer |
|---|---|---|---|---|---|
| 17a | `UNSELECTABLE_MODES`, `<option disabled selected>` mit Hinweis; Zähler im Raumbereich entfernt | AC-221, AC-222, AC-223 | – | kurz (Hinweis wie AC-219) | `sonnet` |
| 17b | Kern und Controller der Startfrist: Reducer (`status_now`, Lebenszeichen, `launchDeadline`, `RunView`-Felder), `RunController` (`status_before`, `ownLaunch`), `ActionRunner` (`timeoutMs`, `release`) – nur Unit-Tests | AC-226, AC-227, AC-224 (Logik) | – | nein | Startpfade: `opus` bei Schwelle |
| 17c | Startfrist in der Karte: `status_before` beim Tippen, `release`, `buildControls`/`buildStartButton`, Text im Wartezustand | AC-224, AC-225, AC-242, AC-226/AC-227 (Komponente) | 17b | ja (Textwechsel ohne Springen, gesperrte Taste mit Hinweis nach R-2) | Startpfade: `opus` bei Schwelle |
| 17d | Laufsperre der Wisch-Intensität: `inRun`, `strengthLock`, Sender `lock`/`flushNow`, Reihenfolge in `onStart` | AC-228, AC-229 (Rangfolge nach R-1), AC-230, AC-231 | 17c | ja (Hinweis wie AC-219) | Startpfade: `opus` bei Schwelle |
| 17e | Dock-Kern: vier Rollen inkl. `fallback_vacuum`, Domainprüfung, Editorfelder, `core/dock.ts`, `DockSwitcher`, `callSwitch` – Unit-Tests | AC-238, AC-236/AC-237 (Logik), AC-234/AC-235 (Controller) | – (parallel zu 17b–17d) | nein | `sonnet` |
| 17f | Bereich „Dock“ in der Karte: `ui/dock-view.ts`, Icons, Styles, Verdrahtung, `shouldUpdate` | AC-232 bis AC-237, AC-239, AC-240 | 17e; Gestaltungsvorgabe vor Rot | **ja, Vorgabe vor Rot** (Hell/Dunkel, 320 px, `forced-colors`) | `sonnet`, `opus` bei Schwelle |
| 17g | Mock-Erweiterungen, E2E (1)–(3), README (AC-241 inkl. Y-2-Grenze), Version 0.4.1 | AC-241, E2E zu AC-221, AC-228, AC-233, AC-240 | 17a–17f | nein | **immer `opus`** (Abnahme der Spec) |

Reihenfolge: 17a → 17b → 17c → 17d, parallel 17e → 17f; danach 17g → Release v0.4.1 → Gerätetests
A-1, A-3, Y-2. R-1 bis R-3 sind beantwortet (2026-12-27); keine Rückfrage blockiert mehr. Icons (AC-233)
und AC-237 hat der Nutzer mit der Freigabe übernommen.

**Teuer später:** Der Bereich „Dock“ als eigener Bereich der anpassbaren Oberfläche (v0.4.2) ist billig,
weil `buildDock`/`renderDock` schon getrennt sind. Teuer bleiben mehrere Kartenkopien: Laufsperre und
Lebenszeichen hängen am eigenen `launch` und am `ActionRunner` dieser Instanz (siehe „Teuer später“
v0.4.0, Start-Koordinator X-1 C). Eine Sperre der Saugstärke (falls A-1 scheitert) kostet nur
`in_run` für die zweite Auswahl. Weitere Lebenszeichen-Status sind ein Eintrag in `START_SIGN_STATUSES`.

## Quellen

- HA Core: `roborock/vacuum.py`, `roborock/services.py`, `roborock/sensor.py`, `roborock/select.py`,
  `roborock/image.py`, `roborock/entity.py`, `roborock/coordinator.py`, `roborock/models.py`,
  `vacuum/websocket.py`, `input_text/__init__.py`, `input_text/entity.py` (GitHub
  `home-assistant/core`, Zweig `dev`, abgerufen 2026-12-20).
- HA Frontend: `src/types.ts`, `src/data/entity/entity_registry.ts`,
  `src/data/device/device_registry.ts`, `src/data/history.ts` (GitHub `home-assistant/frontend`,
  Zweig `dev`).
- HA Core `roborock/switch.py` (Zweig `dev`, abgerufen 2026-12-27): Dock-Schalter und `translation_key`
  (Nachtrag v0.4.1, Befund 4).
- https://www.home-assistant.io/integrations/roborock/ und
  https://contributors.home-assistant.io/frontend/custom-ui/card/
- `getConfigForm`: Community-Belege, z. B. https://github.com/tinkerologie/ha-unraid/issues/395
  (nicht offiziell dokumentiert gefunden).
