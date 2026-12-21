# Roborock-Karte v0.1, Inkrement 5: Gestaltungsvorgabe (Editor, Zeitgrenze-Hinweis)

Modus Vorgabe. Kein Code. Grundlagen: `editor-schema.test.ts`, AC-7/8/90, Vorgabe Inkrement 4 (Fehlerblock).

## 1. Editor (`getConfigForm`, ha-form)

**Was wir gestalten:** nur Schema-Reihenfolge, Texte (`computeLabel`, `computeHelper`) und den Aufklapper-Titel. Layout, Entity-Picker, Fokus, Tastatur,
Fehlerzustände der Felder und Dark Mode liefert HA (ha-form). Kein eigenes CSS, kein eigenes Editor-Element, keine Hex-Werte.

**Reihenfolge** (Hauptaufgabe zuerst, Selten-Gebrauchtes verborgen): 1. `entity` (Pflicht), 2. `name`, 3. `job_helper`, 4. `entities` (zugeklappt, `expandable`, kein `expanded: true`).
Rollenfelder darin in der Reihenfolge von `ROLES` (Status/Akku/Fehler/Fortschritt vor Karte/Modi/Dock/DND), nicht alphabetisch.

**Texte (nur Deutsch, fest, kein `hass.language`-Zweig):**

| Feld | Label | Hilfetext |
|---|---|---|
| entity | Staubsauger-Roboter | Wähle deinen Roborock-Saugroboter. Alles Weitere wird automatisch zugeordnet. |
| name | Name (optional) | Wird als Titel angezeigt. Leer lassen, um den Namen des Geräts zu verwenden. |
| job_helper | Auftrags-Speicher (optional) | Ein Textfeld-Helfer (input_text), in dem die Karte den letzten Auftrag merkt. Empfohlene maximale Länge: 255 Zeichen. |
| entities | Entitäten überschreiben | (kein Hilfetext) |
| Rollen | siehe unten | Leer lassen = automatisch erkannt. Wähle nur eine Entität, wenn die Zuordnung nicht passt. |

Rollen-Labels (Test: nicht der Rollenschlüssel, nicht leer): status „Status“, battery „Akkustand“, error „Fehlercode“, progress „Reinigungsfortschritt“,
current_room „Aktueller Raum“, selected_map „Gewählte Karte“, map_image „Kartenbild“, cleaning_mode „Reinigungsmodus“, mop_mode „Wischmodus“,
mop_intensity „Wischintensität“, dock_error „Station: Fehler“, dnd „Nicht stören“.
Hilfetext **jeder** Rolle enthält „automatisch“ (Test prüft battery; für alle gleich halten, damit „automatisch erkannt“ als Standard erkennbar ist).
Variation nur wo nötig, z. B. Fortschritt: „Leer lassen = automatisch erkannt.“ genügt überall; keine Entity-IDs, kein „Rolle“ in den Texten.
Der Aufklapper-Titel enthält „überschreib“ (Test, /überschreib/i): „Entitäten überschreiben“ erfüllt das.

**Unbekannte Felder:** `computeLabel` liefert für unbekannte Namen den Namen selbst als Rückfall (nie leer, nie `undefined`).

**Validierungsfehler im Editor:** ha-form blockiert nichts; `validateConfig` greift erst beim Rendern der Karte. Die vorhandenen deutschen Meldungen
(„Option 'entity' fehlt: bitte eine Staubsauger-Entität angeben, z. B. vacuum.robert“) bleiben unverändert und erscheinen im Vorschau-Fehlerblock der Karte.
Sie nennen den Fachbegriff „Option 'entity'“; das ist vertretbar, weil es der YAML-Schlüssel ist, den HA-Nutzer im Code-Editor sehen. Keine Änderung in diesem Inkrement.
Die Pflichtmarkierung am Feld „Staubsauger-Roboter“ setzt ha-form (`required`).

**Widersprüche/Hinweise:** (1) Test fordert „Pflicht nur entity“, Spec AC-8 sagt „Gerät wählen“: passt, ein Feld. (2) Die Test-Roll-Domains (`dock_error` = sensor, `dnd` = switch)
entsprechen der Auflösung; keine Abweichung. (3) Der in Inkrement 4 Abschnitt 3 vermerkte Kontrast-Hinweis im Editor ist **nicht** Teil dieses Inkrements (kein Schema-Test, ha-form kennt keinen freien Hinweis);
als Issue führen, nicht hier einbauen.

## 2. AC-90: „keine Rückmeldung“ im Fehlerblock

Derselbe Block wie AC-19: persistenter `role="alert"`-Container (genau einer, Test prüft Identität), `alertIcon` in `--error-color`, Text 15/500 in `--primary-text-color`,
12 % Tönung, Radius 14, ≥ 44 hoch, Einblenden 150 ms Opazität, kein Timer zum Ausblenden, keine Schließen-Taste, keine neue Komponente. Verschwindet wie bisher bei der nächsten Aktion oder Zustandsänderung.

| de | en |
|---|---|
| Keine Rückmeldung vom Gerät. Prüfe, ob der Roboter online ist, und versuche es erneut. | No response from the device. Check that the vacuum is online and try again. |

Begründung: nicht „fehlgeschlagen“ (der Befehl wurde evtl. gesendet, der Ausgang ist unbekannt); Handlungshinweis statt Schuldzuweisung. Matcht `/keine Rückmeldung/i` und `/no response/i`;
vor Ablauf bleibt der Container leer (Test fordert `""`). Der Spinner endet gleichzeitig, Tasten wieder normal; der Fokus bleibt auf der Taste (kein Fokus-Sprung zum Block, `role="alert"` sagt den Text an).

## 3. Barrierefreiheit Editor

ha-form liefert: `<label>`-Zuordnung über `computeLabel`, Pflichtmarkierung, Hilfetext per `computeHelper` als Beschreibung (aria-describedby im Feld), Tastatur im Picker, Fokusring,
Expander als Button mit `aria-expanded`. Wir sorgen für: nichtleere, eindeutige Labels (Rollen nie doppelt benannt); Hilfetexte kurz, ein bis zwei Sätze, ohne Info nur in Farbe/Symbol;
keine Platzhalter statt Label. Offen: Verhalten der Hilfetexte in älteren HA-Versionen (ältere `ha-form` zeigt `computeHelper` evtl. nicht) manuell im HA-Test prüfen.

## 4. Ladetimer-Reset (c)

Keine Gestaltung; der Konfigurationsfehler zeigt den vorhandenen Fehlerblock, kein Skeleton.
