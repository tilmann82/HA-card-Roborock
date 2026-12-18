# HA-E2E-Layer

Prüft eine Home-Assistant-Karte gegen eine echte HA-Testinstanz (ADR 0003, Spec `docs/specs/ha-e2e-layer.md`).

## Lauf starten

Im Ordner der Karte (`cards/<name>/`):

```bash
pnpm test:ha
```

Der Runner prüft zuerst die Konfiguration, dann das Modulformat der Karte (`"type": "module"` in ihrer `package.json`) und danach die Variablen und startet erst dann Playwright.

Screenshots der Darstellungsprüfung liegen danach im Kartenordner unter `ha-e2e-results/screenshots/`.

## Einrichten

1. Testinstanz starten: `pnpm ha:up`, dann `http://localhost:8123` öffnen.
2. Onboarding durchlaufen und dabei den Admin-Nutzer `e2e` anlegen. Für diesen Nutzer ein langlebiges Zugangstoken erzeugen.
3. `.env.example` nach `.env.local` im Repo-Root kopieren und ausfüllen:
   - `HA_E2E_URL`: nur der Origin, z. B. `http://localhost:8123`, kein Unterpfad.
   - `HA_E2E_TOKEN`: das Token des Nutzers `e2e`.
4. Die Karte braucht eine `ha-e2e.config.json` (Felder siehe unten).

## Regeln

- Nur eine Testinstanz verwenden, nie die produktive Home-Assistant-Instanz.
- Die Instanz während eines Laufs nicht bedienen: Der Layer legt Testentitäten an und räumt sie wieder auf.
- Der Arbeitsbaum muss sauber bleiben: Ein Lauf darf keine Dateien im Repo neu anlegen oder ändern, sonst schlägt er fehl.
- Das Token nie committen, nicht in Tests, Logs oder Screenshots schreiben. `.env.local` ist von git ignoriert, der Runner maskiert das Token in der Ausgabe und lässt den Lauf scheitern, wenn es trotzdem auftaucht.
- Restrisiko beim Token: Der Runner entfernt `DEBUG_FILE` aus der Umgebung von Playwright, weil Debug-Logs sonst Request-Header samt Token auf die Platte schreiben. Selbst gesetzte Playwright-Variablen mit freiem Ausgabepfad (z. B. `PLAYWRIGHT_HTML_OUTPUT_DIR` oder andere `PLAYWRIGHT_*`-Variablen) sieht die Dateiprüfung dagegen nicht. Solche Variablen beim Lauf nicht setzen.

## Konfiguration der Karte

`ha-e2e.config.json` im Kartenordner enthält `name`, `build`, `entities`, `focusable`, `dashboard` und `picker`:

- `name`: Name der Karte. Daraus leitet der Layer Element (`<name>-card`), Ressource und Dashboard (`e2e-<name>`) ab.
- `build.script`: Skript der Karte, das die Build-Datei erzeugt. Optional, Vorgabewert `deploy:dev`.
- `build.file`: Build-Datei relativ zum Kartenordner, endet auf `.js`. Optional, Vorgabewert `dist/<name>-card.js`.
- `entities.main`: Hauptentität, deren Zustand die Karte anzeigt.
- `entities.driver`: treibende Entität für das Live-Update mit den Feldern `id` (Entitäts-ID), `initial` (Ausgangswert), `changed` (geänderter Wert) und `expectedDisplay` (Text, den die Karte nach der Änderung zeigen muss).
- `entities.foreign`: fremde Entität für die Render-Zählung. Ändert sie sich, darf die Karte nicht neu rendern.
- `dashboard.cards`: Liste der Kartenkonfigurationen, die der Layer auf das Testdashboard legt.
- `picker.search`: Suchbegriff im Kartenauswahldialog von HA.
- `picker.name`: Name, unter dem die Karte im Kartenauswahldialog erscheint.

AC-27 prüft die Beschreibung nur im `window.customCards`-Eintrag, nicht in der Anzeige des Dialogs, weil HA 2026.12.2 die Beschreibung für Karten mit Live-Vorschau (`getStubConfig`) nicht im DOM zeigt (siehe Randfall „Beschreibung in der Kartenauswahl“ in `docs/specs/ha-e2e-layer.md`).

- `focusable`: ob die Karte ein fokussierbares Element hat (`true` oder `false`).

Für die Darstellung gilt:

- Jede Karte enthält die Klassen `.title` und `.value`, unabhängig von `focusable`. Mit ihnen prüft der Layer, dass Titel und Wert bei verschiedenen Breiten in der Karte bleiben.

Bei `false` entfällt die Fokusprüfung mit einem Hinweis. Bei `true` gilt:

- Der Fokusring nutzt die Farbe `--primary-text-color`, hat mindestens 3:1 Kontrast zum Kartenhintergrund und liegt mindestens 3 px nach innen (inset), damit er nicht abgeschnitten wird.

## Hinweise

- Selektoren der HA-Oberfläche hängen von der UI-Sprache ab. Unterstützt werden Deutsch und Englisch.
- Die package.json der Karte braucht `"type": "module"`. Karten ohne ES-Module (CommonJS) werden nicht unterstützt, der Runner bricht dann mit einer Meldung ab.

## Karte in ein eigenes Repo verschieben

Die Bestandteile stehen in `docs/ha-bestandsliste.md`. Kopierschritte:

1. Die Karte (`cards/<name>/`), das Paket `packages/ha-e2e/`, die Testinstanz `dev/homeassistant/`, `.env.example` und die Bereichs-`.gitignore`-Dateien kopieren.
2. Die Regeln `.env`, `.env.*` und `!.env.example` in die `.gitignore` des neuen Repos übernehmen. Sonst könnte `.env.local` mit dem Token eingecheckt werden.
3. Den Workflow `.github/workflows/ha-e2e.yml` kopieren.
4. Die Skripte `ha:up` und `ha:down` aus der Root-`package.json` übernehmen, ebenso das Skript `test:ha` der Karte.
5. Die Abhängigkeit `"@factory/ha-e2e": "workspace:*"` der Karte im neuen Repo auflösen: entweder dort ebenfalls einen pnpm-Workspace mit `packages/ha-e2e/` anlegen oder `workspace:` durch einen anderen Bezug ersetzen.
