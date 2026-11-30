# Skyfall Isles — dossier

## What it is

A first-person voxel sandbox in the browser, about 62k triangles across 164 chunks, generated from one
seed and played with nothing installed. There is no build step, no network request and no texture
download: three.js is vendored under `game/vendor/`, every block is a coloured cube, and the whole
island world is baked into one merged mesh per 16-block chunk.

A hub island floats on the play plane over open sky. Eight smaller islands hang below it, and every
cell below the plane is reflected across `y = 0` and turned upside down, so the sky holds the exact
underside of the world beneath — the same islands, from the same blocks, upside down.

## The gravity-flip twist

**F** turns gravity over, with a three-second cooldown shown in the HUD.

- The body's physics are written once along a direction `up`: normal gravity has `up = +y`, flipped
  has `up = -y`. Jumping always pushes along `up`; falling always goes the other way.
- The camera rolls half a turn and look/strafe invert, so the world reads the right way up from
  whichever side you are on.
- Flipping under the hub drops you onto the underside of the mirrored island hanging above it, where
  four of the crystals wait. Flipping over open sky carries you up and out of the world, and costs a
  life.
- Cloud blocks are soft pads on both sides: land on one fast and it gives some speed back instead of
  stopping you dead.

So the isles above are not scenery: they are the playable mirror of the isles below, reached by
flipping gravity or by building a stair of blocks up to them.

## Controls

| Control | Action |
| --- | --- |
| W A S D / arrows | walk (strafe follows the screen, so it flips with gravity) |
| mouse | look |
| space | jump (away from gravity) |
| F | flip gravity (3 s cooldown) |
| 1–5 / wheel | grass, dirt, stone, wood, leaves |
| left click | break the block under the crosshair |
| right click | place the held block on the face under the crosshair |
| esc | pause (click the title to resume) |
| R | restart the run |

## How the goal works

Twelve sky-crystals are scattered through the world: **eight on the islands below, four on the
underside of the mirror world above**, so reaching all of them needs both a flip and some building.
Walk into a crystal and it is collected; the HUD counts it.

Collect all twelve and the run ends on a **SKY RESTORED** card with the time taken and a
**play again (R)** button. You have three lives — falling out of the world below, or rising out of it
while flipped, spends one and returns you to the spawn island. Lose the third and the card reads
**GAME OVER**, with the same restart. Restarting rebuilds the world from the same seed: crystals,
lives and the clock all reset. The clock only runs while you are playing, so pausing costs no time.

## The screenshots

`01-title.jpg` – `04-win.jpg` are real renders of this code, captured in desktop Chrome (1440×900,
D3D11 WebGL) from the game running at `http://127.0.0.1:8091`, not mock-ups:

1. the title screen with the goal and controls;
2. the normal side mid-build, blocks placed with right-click, HUD and hotbar up;
3. gravity flipped, standing under the mirrored island with the world below and the sky-crystal in
   the ceiling above;
4. the win screen after all twelve crystals.

## Offline

`game/` is self-contained. Served by `node main.ts --serve` it makes no requests outside that folder
— the page loads `index.html`, `src/*.js` and `vendor/three.module.js` and nothing else — so it runs
with the network disconnected. There are no CDNs, fonts, analytics or remote assets.
