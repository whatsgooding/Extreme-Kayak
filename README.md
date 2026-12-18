# Extreme Kayak

An arcade downhill run in the browser: shred a river in a kayak, launch off a
waterfall, transform into a glider, fly through rings, then switch back for a
splashdown on the lake at the finish.

**Play:** https://whatsgooding.github.io/extreme-kayak/

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Steer | ← → / A D | Left stick / D-pad |
| Paddle hard (kayak) / dive (glider) | ↑ / W | Stick up / RT |
| Brake (kayak) / climb (glider) | ↓ / S | Stick down / LT |
| Transform kayak ⇄ glider (in the air) | Space | A |
| Barrel roll (glider) | Q / E | LB / RB |
| Restart | R | Start |

## Scoring

- Distance and speed earn points as you go.
- Gates (paddle between the buoys), ramp spins (hold ← → in the air) and rings add bonuses.
- Transform within half a second of leaving the waterfall for a **PERFECT** bonus.
- Switch back to kayak less than 2 seconds before hitting the lake for a **PERFECT SPLASHDOWN**.
- Each bonus raises the combo multiplier (up to x4). Hitting a rock resets it.
- Finishing under 75 seconds adds a time bonus.
- Your best run is saved in the browser and replays as a ghost.

## Development

```bash
npm install
npm run dev      # local dev server with hot reload
npm run build    # production build in dist/
```

Every push to `main` builds and deploys to GitHub Pages
(`.github/workflows/deploy.yml`). Pages must be set to **Source: GitHub Actions**
once in the repo's Settings → Pages.

## Code map

- `src/course.js` – the course: river path, terrain height, rocks, gates, ramps, rings, thermals
- `src/world.js` – builds the low-poly scene (terrain, water, waterfall, lake, trees, sky)
- `src/main.js` – game loop, kayak/glider physics, scoring, camera, HUD, ghost replay
- `src/models.js` – placeholder models for the craft and props
- `src/input.js` – keyboard and gamepad input
- `src/audio.js` – procedural WebAudio sound effects (no audio files needed)
