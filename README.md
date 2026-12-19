# Extreme Kayak

An arcade downhill run in the browser with one craft that transforms for every
terrain: kayak down a river, launch off a waterfall and glide through rings,
land on skis and carve a snowy slope, switch to wheels for a winding mountain
road, then jump off the end and splash down in the lake at the finish.

| Section | Mode | What's there |
| --- | --- | --- |
| River | Kayak | Rocks, buoy gates, rapids, log ramps |
| Valley | Glider | Rings, thermals, a ridge to clear |
| Ski slope | Skis | Slalom flags, snow kickers, trees |
| Mountain road | Wheels | Boost pads, cones, guard rails, big final jump |
| Lake | Kayak | Finish arch |

**Play:** https://whatsgooding.github.io/Extreme-Kayak/

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Steer | ← → / A D | Left stick / D-pad |
| Go faster / dive (glider) | ↑ / W | Stick up / RT |
| Brake / climb (glider) | ↓ / S | Stick down / LT |
| Transform (one button: picks the mode the terrain needs) | Space | A |
| Barrel roll (glider) | Q / E | LB / RB |
| Restart | R | Start |

## Scoring

- Distance and speed earn points as you go.
- Gates (paddle between the buoys), ramp spins (hold ← → in the air) and rings add bonuses.
- Transform within half a second of leaving the waterfall for a **PERFECT** bonus.
- Switch to the right ground mode less than 2 seconds before touching down for a **PERFECT LANDING** (or **SPLASHDOWN**).
- Switch to wheels within a few metres of where the snow meets the road for a **PERFECT SWITCH**.
- Riding in the wrong mode (skis on asphalt, wheels on snow) slows you right down.
- Carving hard on the snow earns extra points.
- Each bonus raises the combo multiplier (up to x4). Hitting a rock resets it.
- Finishing under 95 seconds adds a time bonus.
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

- `src/course.js` – the course: sections, track path and heights, terrain, obstacles, gates, ramps, boosts, rings, thermals
- `src/world.js` – builds the low-poly scene (terrain, water, waterfall, road, lake, trees, sky)
- `src/main.js` – game loop, physics for each mode, scoring, camera, HUD, ghost replay
- `src/models.js` – placeholder models for the craft and props
- `src/input.js` – keyboard and gamepad input
- `src/audio.js` – procedural WebAudio sound effects (no audio files needed)
