# Extreme Kayak

An arcade downhill run in the browser with one craft that transforms for every
terrain: kayak down a river, launch off a waterfall and glide through rings,
carve a ski slope, race a banked bobsled chute, rollerblade a mountain road,
then jump into the ocean and surf the waves to the beach.

| Section | Mode | What's there |
| --- | --- | --- |
| River | Kayak | Rocks, buoy gates, rapids, log ramps |
| Sky | Glider | Rings, thermals, barrel rolls, a ridge to clear |
| Ski slope | Skis | Slalom flags, snow kickers, trees, carving |
| Ice chute | Bobsled | Banked turns that push you up the walls |
| Mountain road | Rollerblade (one inline row of wheels) | Boost pads, cones, guard rails, big final jump |
| Ocean | Surf | Rolling waves: carve down faces for speed, pop off crests for air |

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Steer · spin in the air | ← → / A D | Left stick / D-pad |
| Go faster · dive (glider) · frontflip (air) | ↑ / W | Stick up / RT |
| Brake · climb (glider) · backflip (air) | ↓ / S | Stick down / LT |
| Transform (picks the mode the terrain needs) | Space | A |
| Grab (air) · barrel roll (glider) | Q / E | LB / RB |
| Pause · restart · sound on/off | P or Esc · R · M | Start · Back |

## Scoring

- **Distance** – points for speed and distance.
- **Tricks** – spins, flips and grabs, scored when you land. Mixing trick types in one jump pays 1.5×. Land crooked and you **bail**, losing the tricks, your speed and your combo.
- **Gates, flags & rings** – river gates, slalom flags and rings in the sky.
- **Transforms & flow** – a **PERFECT** transform right off the waterfall, **PERFECT LANDING / SPLASHDOWN** when you switch less than 2 s before touching down, and **PERFECT SWITCH** at the snow→ice and ice→road lines. Chaining perfects builds **FLOW** for growing bonuses.
- **Style** – carving on snow, riding high on the bobsled walls, surfing down wave faces.
- **Time bonus** – finishing under 100 seconds.
- Bonuses raise the multiplier up to x4; hitting a rock, tree or cone resets it. The results screen shows the breakdown and a grade (S / A / B / C).
- Your best run is saved in the browser and replays as a ghost, also shown on the progress bar.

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
- `src/audio.js` – procedural WebAudio music, surface sounds and effects (no audio files needed)
