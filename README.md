[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/0xDimzy/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/0xDimzy/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

# Skyfall Isles

<!-- (pass 2 — authorship marker, removed below) -->
A first-person voxel sandbox that runs in a desktop browser with nothing installed and nothing
A first-person voxel sandbox that runs in a desktop browser with nothing installed and nothing
fetched: the world is plain static files, three.js is vendored under `game/vendor/`, and there is no
build step.

The world is generated from one seed. A hub island sits on the play plane; eight islands float below
it, and every one of those is echoed above, reflected exactly across `y = 0` and turned upside down,
so the sky is the underside's twin. Press **F** and gravity turns over: the body falls up, the
camera rolls half a turn with it, and the mirrored islands overhead become somewhere to walk.

## Play it

```
node main.ts --serve
```

Then open <http://127.0.0.1:8080>. Click the title to lock the pointer.

| Control | What it does |
| --- | --- |
| **W A S D** / arrows | walk (the view rolls with gravity, so strafe follows the screen) |
| **mouse** | look around |
| **space** | jump (away from gravity, whichever way that is) |
| **F** | flip gravity, 3 second cooldown |
| **1–5** / wheel | pick grass, dirt, stone, wood, leaves |
| **left click** | break the block under the crosshair |
| **right click** | place the held block against the face under the crosshair |
| **R** | restart the run |
| **esc** | pause (click the title to resume) |

Falling out of the world — below the lowest island with normal gravity, or above the highest one
while flipped — costs one of your three lives and puts you back on the spawn island.

## The loop

The title screen says what the goal is and lists the controls; clicking it starts the clock. The
clock only runs while the game is playing, so a pause does not cost time.

Gather all twelve sky-crystals and the run ends on a **win** card with the time taken. Spend the
third life in the void and it ends on a **game over** card instead. Both cards offer a restart
button, and **R** restarts from anywhere but the title: the world is regenerated from the same seed,
the crystals come back, and lives and the clock reset.


## Gravity flip

`game/src/player.js` writes the vertical physics once along a direction `up`: normal gravity has up
as `+y` and the body stands on the ground below it; flipped, up is `-y` and the body hangs from the
ceiling above it. Jumping always pushes along up, falling always goes the other way, and the same
`gap` calculation decides when the body has arrived. Flipping rolls the camera by half a turn and
inverts the look and strafe axes, so the screen stays the right way up for the player.

A flip carries you the whole way: the island hanging over the hub is mirrored above it, so flipping
at the spawn drops you onto its underside — where four of the twelve sky-crystals hang.

Cloud blocks are soft pads. Landing on one at speed takes the edge off and gives a little back
instead of stopping dead, and the cloud pads are laid below the play plane so the mirror puts a
matching set above.

## World generation and editing

`game/src/world.js` builds the whole world in one pass from `SEED` in `game/src/config.js`:

1. The hub is an irregular disc — its coastline is noise sampled around the rim — with a domed top
   and a keel that tapers to a point underneath.
2. Eight islands are scattered in a seeded ring below the hub, each generated the same way, some
   with trees, plus one isle directly under the hub's airspace.
3. Every cell below the play plane that is not part of the hub is reflected across `y = 0` (a cell
   at `y` becomes `-y - 1`), which gives the upside-down islands above, from the same blocks.
4. Clouds are laid at three heights, and cloud pads near the hub, so they show up below and
   reflected above too.

Only seven block kinds exist — grass, dirt, stone, wood, leaves, sky-crystal and cloud — and there
are no textures: each is a unit cube with coloured faces.

Blocks live in a sparse voxel map (packed coordinates to block id). The map is cut into 16-block
chunks and each chunk is baked into **one merged `BufferGeometry`** with faces that touch another
block dropped, so a chunk costs a single draw call however many blocks it holds. Breaking or placing
rebuilds only the chunks that can see the change — the block's own chunk and its six neighbours.

| World API | What it is for |
| --- | --- |
| `raycast(origin, direction, max)` | Amanatides & Woo voxel walk; the first solid block and the face it hit |
| `blockAt` / `isSolid` | read a cell |
| `setBlock` / `removeBlock` | edit a cell and rebake what changed |
| `groundAt` / `ceilingAt` | the surface to stand on, in either gravity |
| `takeCrystal` | clear a crystal's blocks and rebake its chunks |

## Hand it in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` validates `game/` (the scorer's file and size caps, a module graph that closes over
`game/`, no network imports), copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` from `vendor/makefun-game.ts`. The dossier needs at least one real screenshot in
`screenshots/` (PNG or JPEG, the first by name is the cover), and the four renders there
(`01-title` through `04-win`) are of the game running; without any, the run reports the refusal and
exits 1.

Open `game/index.html` through the server rather than from the file system: browsers block ES
modules loaded from `file://`, and the page says so if it is opened that way.

## Layout

| Path | What it is |
| --- | --- |
| `game/index.html` | The page: canvas, HUD with hotbar and crosshair, title and end cards |
| `game/src/main.js` | Boot, sky/fog, the frame loop, the screens (title, pause, win, game over), breaking and placing |
| `game/src/world.js` | Seeded generation, the mirror, per-chunk merged meshes, raycast and edits |
| `game/src/rng.js` | Seeded generator and value noise (nothing uses `Math.random`) |
| `game/src/blocks.js` | The seven block kinds, their colours and the hotbar |
| `game/src/sky.js` | The gradient sky shader |
| `game/src/player.js` | Body and controls, in either gravity: walking, jumping, flipping, lives |
| `game/src/hud.js` | Crystals, lives, the gravity indicator and the hotbar |
| `game/src/config.js` | The seed, every tuning number and the palette |
| `game/vendor/three.module.js` | three.js r160, vendored (MIT, see its header) |
| `screenshots/` | Four real renders of the running game, named `01-title` to `04-win` |
| `DOSSIER.md` | What the game is, the gravity flip, controls and the goal |
| `main.ts` | Validation, hand-in and the local static server |
| `vendor/makefun-game.ts` | make.fun's dossier library, unchanged |

## Licence

MIT for this game. three.js is MIT and is vendored unmodified with its licence header intact.
