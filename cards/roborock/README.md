# **TITLE**

Home-Assistant-Karte (Lit + TypeScript). Spec: `docs/specs/roborock.md`.

## Entwickeln

```bash
pnpm --filter ./cards/roborock test:watch   # TDD-Schleife
pnpm --filter ./cards/roborock deploy:dev   # bauen und nach dev/homeassistant/config/www/cards kopieren
pnpm ha:up                                  # lokale HA-Instanz auf http://localhost:8123
```

In der Dev-Instanz einmalig unter _Einstellungen → Dashboards → Ressourcen_ die Ressource
`/local/cards/roborock-card.js` (Typ: JavaScript-Modul) hinzufügen.

> **Bekannte Einschränkung bis Inkrement 6:** `ha-e2e.config.json` enthält noch Gerüstwerte
> (`sensor.demo_raumtemperatur`). Die Karte lehnt sie ab (AC-2), daher scheitert `pnpm test:ha` bis dahin.
> Die E2E-Konfiguration mit Roborock-Entitäten folgt laut ADR 0006 in Inkrement 6.

## Verwenden

```yaml
type: custom:roborock-card
entity: sensor.temperatur
name: Optionaler Titel
```

## Release

Tag `card-roborock-v1.0.0` pushen → GitHub Action baut und hängt `roborock-card.js` ans Release an.
