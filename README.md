# Coral Alembic

A React + Vite 2D underwater environmental simulation adventure. Explore four distinct ocean regions, collect restoration supplies, revive coral colonies and improve reef health.

## Game structure

The game contains **exactly four playable levels**:

1. **Coral Discovery** — restore a shallow reef.
2. **Reef Restoration** — restore a wider reef while managing supplies.
3. **Ocean Survival** — restore coral and collect pearls in the deep.
4. **The Final Expedition** — revive the central sanctuary.

Completing a level unlocks the next. Level four is the final level; there is no fifth level or separate game mode.

## Features

- React interface and Vite development/build workflow
- Canvas-rendered underwater world with swimming, fish, bubbles and sea grass
- Keyboard movement (WASD or arrow keys), swim boost (`Shift`), and nearby interaction (`E` / `Space`)
- Coral restoration, supply collection, pearl collection, Reef Resonance streak combos, and ecosystem health
- Score, par-time speed bonuses, fastest clear times, and performance-based star ratings
- Four-level progression, 3-level master volume control, and LocalStorage save data
- Pause, restart, replay and final victory screens
- Responsive desktop and mobile layouts

## Run locally

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

Create and preview a production build:

```bash
npm run build
npm run preview
```

## Controls

| Key | Action |
| --- | --- |
| W / A / S / D or arrow keys | Swim |
| Shift (while swimming) | Swim boost |
| E / Space | Interact with a nearby coral or object |
| M | Mute / unmute sound |
| R | Restart current level |
| Esc | Pause / navigate back |

Collect glowing shells for supplies, then approach damaged coral and interact to restore it. In levels three and four, collect pearls as an additional mission objective. Use **Check mission** when the objectives and reef-health requirement are met.

## Project structure

```
src/
  game/WorldCanvas.jsx   Canvas renderer and keyboard gameplay
  levels.js              Four level configurations
  App.jsx                Screens, progression, scoring and persistence
  main.jsx               React entry point
  styles.css             Responsive visual system
```

Progress is stored in browser LocalStorage under `coral-alembic-progress-v1`. Use **Start a fresh expedition** on the victory screen to clear progress.

## Quality notes

Run `npm test` and `npm run build` before deployment. The game uses custom Canvas drawing and CSS artwork; no third-party image assets are required.
