# Christmas Slot Wars

A mobile-friendly, luck-driven Christmas army battler built with Phaser 3 + Vite.

## Requirements
- Node.js 20 or newer
- npm

## Run locally
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
npm run preview
```

## GitHub Pages
Set the Vite base path to the repository name when building:
```bash
BASE_PATH=/YOUR-REPOSITORY-NAME/ npm run build
```
Deploy the contents of `dist/` to GitHub Pages. The repository must have Pages enabled.

For a GitHub Actions deployment, configure Pages in repository Settings, then use an Actions workflow that installs dependencies, runs the build with the correct `BASE_PATH`, and uploads `dist/`.

## Controls
- **SPIN**: roll the slot machine and deploy the selected creature.
- **AUTO**: automatically spin and deploy when the cooldown is ready.
- **RESET**: restart the battle.
- On desktop, Space spins; A toggles auto-spin; R resets.
- The battle runs automatically after units spawn.

## Current scope
This is a complete playable foundation with original procedural placeholder character art. It intentionally does not claim to contain final sprite animations or the complete 20-character art roster. Replace the placeholder renderer/assets once approved art is ready.

## Project structure
- `src/scenes/` Phaser scenes
- `src/entities/` unit model and battlefield rendering
- `src/systems/` slot machine and battle orchestration
- `src/data/` unit roster and balance values
- `tests/` basic data validation

## Safety / handoff
No external services, API keys, backend, or runtime network calls are required beyond loading Phaser through npm at build time. Do not overwrite any existing game repository until this project has been reviewed and tested.
