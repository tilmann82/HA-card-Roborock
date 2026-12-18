# **TITLE**

Home-Assistant-Karte (Lit + TypeScript). Spec: `docs/specs/__NAME__.md`.

## Entwickeln

```bash
pnpm --filter ./cards/__NAME__ test:watch   # TDD-Schleife
pnpm --filter ./cards/__NAME__ deploy:dev   # bauen und nach dev/homeassistant/config/www/cards kopieren
pnpm ha:up                                  # lokale HA-Instanz auf http://localhost:8123
```

In der Dev-Instanz einmalig unter _Einstellungen → Dashboards → Ressourcen_ die Ressource
`/local/cards/__NAME__-card.js` (Typ: JavaScript-Modul) hinzufügen.

## Verwenden

```yaml
type: custom:__NAME__-card
entity: sensor.temperatur
name: Optionaler Titel
```

## Release

Tag `card-__NAME__-v1.0.0` pushen → GitHub Action baut und hängt `__NAME__-card.js` ans Release an.
