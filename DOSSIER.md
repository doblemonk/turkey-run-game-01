# Dossier — Turkey Trot: The Great Thanksgiving Escape

**Entry for make.fun — "Make the best turkey escape game" (turkey-run-game-01)**
**Repository:** https://github.com/doblemonk/turkey-run-game-01

## What it is

A turkey escape game that runs in a desktop browser from static files.
Thanksgiving is coming and you are the main course: a turkey sprints
through a farmyard at dawn, chased by the farmer, dodging the oven and
the carving knife, grabbing corn on the way to the forest 1500 m away.

Everything is drawn in code on a 960×540 canvas — no images, no fonts,
no audio files, no network requests of any kind. Sound is synthesized
with WebAudio. The game is original: its own name, art, sounds and rules.

## How to run

```sh
node main.ts
```

`main.ts` (Node 22, run as-is) copies the game from `game/` into `out/`
and writes a deterministic build manifest (`out/BUILD.txt`). Then open
`out/index.html` in a desktop browser. Two runs produce identical files.

## Files

| File | What it is |
| --- | --- |
| `main.ts` | Entrypoint the grader runs: deterministic build, `game/` → `out/` |
| `game/index.html` | Page: canvas, on-screen buttons, control hints |
| `game/style.css` | Page styling (local only) |
| `game/game.js` | The whole game: states, physics, spawning, collisions, drawing, sound |
| `screenshots/title.png` | Title screen |
| `screenshots/gameplay.png` | A run in play, HUD visible |
| `screenshots/caught.png` | End screen: caught by the farmer |
| `screenshots/escaped.png` | End screen: escaped to the forest |
| `README.md` | Overview + how to play |
| `DOSSIER.md` | This file |
| `LICENSE` | MIT |

## Controls (keyboard AND mouse)

| Input | Action |
| --- | --- |
| Space / ↑ / W / click / tap on the game | Jump — press again mid-air for a double flap |
| ↓ / S | Dive down fast |
| ← / → (A / D) | Slow down / sprint |
| Enter | Start from the title screen |
| R | Restart (on the end screens, or mid-run) |
| P | Pause / resume |
| M | Mute / unmute |
| On-screen buttons | Start, Play again, Pause, Mute — all clickable |

## Rules

- **Goal:** reach the forest at **1500 m** → **ESCAPED!**
- **Lives:** 3 hearts. Hitting an obstacle costs one life and lets the
  farmer close in (the FARMER bar, bottom left). At 0 lives — or when
  the farmer catches up — the run ends **CAUGHT!**
- **Obstacles:** fences and pumpkins (low, jump them), hay bales
  (medium, jump them), the **oven** (tall and hot, needs a full jump),
  and the **swinging cleaver** (hangs at head height — stay on the
  ground, do not jump into it).
- **Pickups:** corn **+10** points, golden feather **+50**, pumpkin
  pie **+1 life** (and pushes the farmer back a little).
- **Score:** distance in metres + corn × 10 + feathers × 50.
- **Difficulty:** speed and obstacle density rise with distance;
  sprinting (→) is faster but riskier, slowing down (←) buys time.
- **End screens:** both CAUGHT and ESCAPED show the final score,
  distance, corn and feathers, with a restart (R or the button).

## Screenshots

All four are real captures of this game running in a desktop browser:

1. `screenshots/title.png` — title screen: name, story, controls.
2. `screenshots/gameplay.png` — mid-run: turkey jumping an obstacle,
   HUD showing score, distance to the forest, 3 lives, farmer bar.
3. `screenshots/caught.png` — CAUGHT! end screen with final stats.
4. `screenshots/escaped.png` — ESCAPED! end screen with final stats.

## Notes for testing

- `?screen=title|playing|caught|escaped` opens the game straight onto
  that screen (preview shortcut for screenshots and testing; it only
  picks the opening screen and never touches the score).
- No console errors and no network requests when played: verified with
  a headless browser (keyboard + mouse driven, restart tested).
