# Anleitung: Spikes G-1 und G-3 am echten Roboter (vor v0.3 „Raumreinigung")

Ziel: Plattformverhalten klären, das nur am echten Gerät prüfbar ist. Die Ergebnisse bestimmen, wie die
Karte Räume ermittelt, Reinigungen startet und den Auftrag anzeigt. Grundlage: ADR 0006, Anhang
„Spike-Protokoll G-1 bis G-3“ (dort steht dieselbe Prüfliste in Kurzform).

**Dauer:** etwa 60 bis 90 Minuten, davon die meiste Zeit Warten auf den Roboter. Du brauchst keine
Spezialkenntnisse: alles läuft in den Entwicklerwerkzeugen von Home Assistant.

## Vorbereitung (5 Minuten)

- Der Roboter (`vacuum.robert`) steht am Dock, Akku mindestens 60 %, Wassertank und Staubbehälter in
  Ordnung. **Er fährt bei den Tests wirklich los.** Wähle am besten ein Zeitfenster, in dem niemand im
  Weg ist, und lass zwei kleine Räume zum Testen zu (z. B. Gästezimmer und ein weiterer).
- Öffne **Entwicklerwerkzeuge** (Einstellungen → Entwicklerwerkzeuge). Du brauchst die Reiter **Aktionen**,
  **Zustände** und **Vorlage**.
- Lege eine Notizdatei an (z. B. Notizen.app) und kopiere dort deine Ergebnisse hinein. Am Ende schickst
  du mir den Text und, wo angegeben, Screenshots. **Keine Tokens, Passwörter oder Zugangsdaten in die
  Notizen oder in Screenshots.**
- Für G-1b und G-1f brauchst du einen zweiten HA-Benutzer ohne Administratorrechte. Wenn du keinen hast:
  Einstellungen → Personen → Benutzer anlegen, „Administrator“ ausgeschaltet. Den kannst du danach wieder
  löschen.

---

## G-1: Räume und Segmentreinigung

### G-1a: Antwortform von `get_maps` (5 Minuten, Roboter bleibt am Dock)

Entwicklerwerkzeuge → **Aktionen** → oben auf **YAML-Modus** wechseln, einfügen und „Aktion ausführen“:

```yaml
action: roborock.get_maps
target:
  entity_id: vacuum.robert
```

Notiere die **komplette Antwort**. Wichtig sind: Wie ist die Antwort aufgebaut (ist sie nach Entität
geschlüsselt)? Welche Karten gibt es mit `flag` und `name`? Welche Räume (`rooms`) mit **ID und Name**?
Sind alle Räume benannt? Die Raum-ID brauchst du unten (z. B. 16 für das Gästezimmer).

### G-1e: Bild und Karte zuordnen (5 Minuten)

Schreibe für **jede** Karte drei Dinge auf:
1. die **Option** im Select „Ausgewählte Karte“ (Entwicklerwerkzeuge → Zustände → `select.robert_…`
   suchen, die Attribute `options` und den Zustand notieren),
2. den **`friendly_name`** der zugehörigen Image-Entität (in Zustände nach `image.robert` filtern),
3. den **`flag`** aus G-1a.

### G-1b: Aufruf aus dem Frontend (10 Minuten)

Öffne ein normales Dashboard (nicht die Entwicklerwerkzeuge), dann in Safari **Entwickler →
JavaScript-Konsole** (falls das Menü fehlt: Safari → Einstellungen → Erweitert → „Entwicklungsmenü
anzeigen“). Füge ein und bestätige mit Enter:

```js
await document.querySelector("home-assistant").hass.callService(
  "roborock", "get_maps", {}, { entity_id: "vacuum.robert" }, false, true)
```

Erwartet: ein Objekt mit `response`. **Mach das einmal als Administrator und einmal als der Benutzer
ohne Adminrechte** (anderen Browser oder privates Fenster nutzen). Notiere für beide: Antwort ja/nein,
Fehlermeldung wörtlich.

### G-1f: Geräte-Register für Nicht-Admins (3 Minuten)

Als **Benutzer ohne Adminrechte** in der Konsole:

```js
const h = document.querySelector("home-assistant").hass;
h.devices[h.entities["vacuum.robert"].device_id].identifiers
```

Erwartet etwa `[["roborock","<duid>"]]`. Notiere das Ergebnis. Die `<duid>` kannst du durch `…`
ersetzen.

### G-1c: Wiederholungen wirken (20 Minuten, Roboter fährt)

Wähle einen **kleinen** Raum mit der ID aus G-1a (hier als Beispiel `16`). Entwicklerwerkzeuge →
Aktionen (YAML-Modus):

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

Beobachte: Fährt der Roboter den Raum **zweimal** (App-Verlauf, Dauer der Reinigung, Fahrspur)? Notiere
Startzeit, Endzeit und deinen Eindruck. Danach: Zum Dock schicken.

### G-1d: Fehlerfall (5 Minuten)

Gleicher Aufruf mit einer **nicht existierenden** Raum-ID:

```yaml
action: vacuum.send_command
target:
  entity_id: vacuum.robert
data:
  command: app_segment_clean
  params:
    - segments: [9999]
      repeat: 1
```

Notiere: Meldet HA einen Fehler (wörtlich), oder passiert still nichts, oder fährt der Roboter los?
Falls er losfährt: sofort zum Dock schicken.

---

## G-3: Auftrag und Lauf

Für G-3 startest du einen **Lauf mit zwei Räumen** und beobachtest ihn. Praktisch ist die Seite
**Verlauf** (Seitenleiste): wähle dort `vacuum.robert`, den **Status**-Sensor und den Sensor
**„Aktueller Raum“**, damit du die Abfolge hinterher als Grafik hast. Mach davon am Ende einen Screenshot.

### G-3a: Auftragsdaten (während eines Laufs, 5 Minuten)

Starte einen Lauf mit zwei Räumen (siehe G-3b) und öffne währenddessen Entwicklerwerkzeuge → **Vorlage**:

```
{{ states.vacuum.robert.attributes }}
{% for s in states.sensor | selectattr('entity_id', 'search', 'robert') %}
{{ s.entity_id }} = {{ s.state }}
{% endfor %}
```

Kopiere die Ausgabe in deine Notizen (eine Momentaufnahme genügt, besser zwei im Abstand von einigen
Minuten). Frage: Enthält irgendein Attribut die **Raumliste des Auftrags**?

### G-3b: Reihenfolge (15 bis 30 Minuten, Roboter fährt)

Sende zwei Räume in **untypischer Reihenfolge** (Raum-IDs aus G-1a; B vor A):

```yaml
action: vacuum.send_command
target:
  entity_id: vacuum.robert
data:
  command: app_segment_clean
  params:
    - segments: [17, 16]
      repeat: 1
```

Notiere, **in welcher Reihenfolge** der Roboter die Räume tatsächlich reinigt (Sensor „Aktueller Raum“
im Verlauf). Gibt es in der Roborock-App eine Einstellung zur Reihenfolge (z. B. „Reinigungsreihenfolge“
oder „Optimierte Route“)? Wenn ja: Name und Wert notieren.

### G-3c: Wiederholungen bei zwei Räumen (15 bis 30 Minuten)

Gleich, mit `repeat: 2`:

```yaml
action: vacuum.send_command
target:
  entity_id: vacuum.robert
data:
  command: app_segment_clean
  params:
    - segments: [16, 17]
      repeat: 2
```

Notiere: Fährt er **A, A, B, B** oder **A, B, A, B**? (Sensor „Aktueller Raum“ im Verlauf.)

### G-3d: Durchfahrten und Namen

Aus den Läufen von G-3b/c (Verlauf-Screenshot genügt):
- Erscheinen **Durchfahrtsräume** (Räume, die er nur passiert) im Sensor „Aktueller Raum“, und wie lange?
- Stimmen die Werte des Sensors (Zustand **und** Attribut `options`) **exakt** mit den Raumnamen aus
  G-1a überein (Groß-/Kleinschreibung, Umlaute, Leerzeichen)? Notiere Abweichungen wörtlich.

### G-3e: Zustandsfolgen (30 Minuten, Roboter fährt kurz)

Für **jeden** der folgenden Fälle den Verlauf des **Vacuum-Zustands** und des **Status-Sensors** festhalten
(Verlauf-Seite, Zeitstempel). Starte jeweils einen kurzen Lauf in einem kleinen Raum:

1. **Reguläres Ende:** Lauf bis zum Ende, Rückkehr zum Dock.
2. **Stop aus HA:** Lauf starten, nach etwa einer Minute `vacuum.stop` (Karte oder Entwicklerwerkzeuge).
3. **„Zum Dock“ mitten im Lauf:** `vacuum.return_to_base` nach etwa einer Minute.
4. **Fehler:** Roboter während des Laufs kurz anheben (Räder frei) und wieder hinstellen oder warten, bis
   er einen Fehler meldet. Fehlermeldung im Sensor „Fehler“ notieren.
5. **Pause und Fortsetzen:** `vacuum.pause`, eine Minute warten, dann `vacuum.start`.

Außerdem: **Wie viele Sekunden** vergehen vom Aufruf `app_segment_clean` bis der Vacuum-Zustand auf
`cleaning` wechselt? (Mehrfach messen, Mittelwert und Maximum notieren; das bestimmt die Toleranz von
120 s.)

### G-3f: Text-Helfer (10 Minuten, Roboter bleibt am Dock)

Einstellungen → Geräte & Dienste → **Helfer** → Helfer erstellen → **Text**:
- Name: `Robert Auftrag`, **Maximale Länge: 255** (Entität `input_text.robert_auftrag`).

Dann:
1. In **Zustände** die Entität öffnen: Ist `max` als Attribut sichtbar (Wert 255)?
2. Entwicklerwerkzeuge → Aktionen (YAML-Modus), mit einem **300 Zeichen langen** Text (z. B. 300-mal
   `a`):
   ```yaml
   action: input_text.set_value
   target:
     entity_id: input_text.robert_auftrag
   data:
     value: "aaaaaaaaaa…"   # 300 Zeichen
   ```
   Erwartet: Fehler oder unveränderter Wert? Notiere die Fehlermeldung wörtlich.
3. Kann der **Benutzer ohne Adminrechte** den Wert schreiben (Karte bzw. Konsole mit
   `document.querySelector("home-assistant").hass.callService("input_text", "set_value", { value: "x" }, { entity_id: "input_text.robert_auftrag" })`)?

Den Helfer kannst du danach behalten; die Karte nutzt ihn später.

---

## Ergebnisbogen (zum Kopieren und Ausfüllen)

```
G-1a get_maps: Antwortform ______ | Karten (flag/name): ______ | Räume (ID=Name): ______ | alle benannt: ja/nein
G-1b Admin: ok/Fehler ______ | Nicht-Admin: ok/Fehler ______
G-1c repeat 2 wirksam: ja/nein | Dauer ______ | Eindruck ______
G-1d segments [9999]: Fehler ______ / still / Roboter fuhr los
G-1e Karte ↔ Bild: Option ______ | friendly_name ______ | flag ______ (je Karte)
G-1f identifiers (Nicht-Admin): ______
G-3a Attribute mit Raumliste: ja/nein, welches ______
G-3b Reihenfolge der Fahrt: ______ | App-Einstellung dazu: ______
G-3c repeat 2 bei zwei Räumen: AABB / ABAB / anders ______
G-3d Durchfahrtsräume im Sensor: ja/nein, wie lange ______ | Namen exakt gleich: ja/nein, Abweichungen ______
G-3e Zustandsfolgen: Ende ______ | Stop ______ | Zum Dock ______ | Fehler ______ | Pause ______
G-3e Zeit bis cleaning (s): Mittel ______ | Max ______
G-3f max sichtbar: ja/nein | 300 Zeichen: ______ | Nicht-Admin schreibt: ja/nein
```

## Rückgabe

Schick mir den ausgefüllten Bogen als Text, dazu Screenshots der Verlauf-Seite aus G-3b/c/e und die
komplette Antwort von G-1a. **Ohne Tokens, ohne Zugangsdaten.** Ich lasse daraus den Nachtrag
„Spike-Ergebnisse“ im ADR 0006 schreiben und die Spec für v0.3 präzisieren (AC-41, AC-73 bis AC-75).

**Du musst nicht alles auf einmal machen.** Reihenfolge nach Nutzen: G-1a, G-1e, G-1b/f, G-1c/d, dann
G-3. Schon G-1a und G-1b erlauben den Start der Umsetzung; G-3 wird erst bei der Auftragsanzeige
gebraucht.
