// Skyfall Isles: boot the scene and run the whole loop — the title, the walk, the pause card, and
// one end card that reads as a win (all twelve crystals, and how long it took) or a game over.
// The screens are plain HTML over the canvas; the game itself is three verbs: walk and look, break
// and build with the hotbar, and flip gravity to walk the mirror world overhead.

import * as THREE from '../vendor/three.module.js';
import { BLOCK_NAME, HOTBAR } from './blocks.js';
import { CRYSTALS, GRAVITY_FLIP, PALETTE, PLAYER } from './config.js';
import { createHud } from './hud.js';
import { createPlayer } from './player.js';
import { createSky } from './sky.js';
import { createWorld } from './world.js';


const canvas = document.getElementById('view');
const title = document.getElementById('title');
const subtitle = title.querySelector('p');
const hudRoot = document.getElementById('hud');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayTime = document.getElementById('overlay-time');
const overlayBody = document.getElementById('overlay-body');
const overlayRestart = document.getElementById('overlay-restart');
const hud = createHud();

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.sky.horizon);
// Distance fog: the far islands wash out into the sky instead of ending in a hard edge.
scene.fog = new THREE.Fog(PALETTE.fog, PALETTE.fogNear, PALETTE.fogFar);

// No textures anywhere, so the sun and the sky's bounce are what give the blocks their shape.
const sun = new THREE.DirectionalLight(PALETTE.sun, 2.2);
sun.position.set(-40, 62, 26);
scene.add(sun);
// The sky's bounce, plus a weak light from below: the mirrored islands above are seen by their
// undersides, which the sun never reaches.
scene.add(new THREE.HemisphereLight(0xd8ecff, PALETTE.bounce, 1.35));
const bounce = new THREE.DirectionalLight(0xa8cdea, 1.05);
bounce.position.set(22, -48, -26);
scene.add(bounce);
scene.add(createSky(sun.position));

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 420);

let world = createWorld();
scene.add(world.group);

const player = createPlayer(camera, canvas, world);
player.update(0);

/** Which screen the game is on: title, playing, paused, won or lost. */
let phase = 'title';
/** Seconds spent playing this run. It only ticks while the game is playing. */
let elapsed = 0;
let last = performance.now();
let fps = 0;
/** Which hotbar slot is in hand. */
let selected = 0;

const forward = new THREE.Vector3();

/** mm:ss.t, for the win screen. */
function clock(seconds) {
  const whole = Math.max(0, seconds);
  const minutes = Math.floor(whole / 60);
  const secs = Math.floor(whole % 60);
  const tenths = Math.floor((whole * 10) % 10);
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function paint() {
  renderer.render(scene, camera);
}

/** What the crosshair is on: the first block within reach, with the face it was hit by. */
function aim() {
  camera.getWorldDirection(forward);
  return world.raycast(camera.position, forward, PLAYER.reach);
}

/** Does a block at (x, y, z) sit where the body is? */
function insideBody(x, y, z) {
  const body = player.position();
  const feet = body.y;
  const head = body.y + PLAYER.bodyHeight;
  if (y + 1 <= feet + 0.02 || y >= head - 0.02) return false;
  return Math.abs(x + 0.5 - body.x) < 0.82 && Math.abs(z + 0.5 - body.z) < 0.82;
}

/** Left click: break the block under the crosshair. */
function breakBlock() {
  const hit = aim();
  if (!hit) return null;
  const result = world.removeBlock(hit.x, hit.y, hit.z);
  if (result && result.crystal >= 0) player.state.crystals += 1;
  return result;
}

/** Right click: put the held block against the face under the crosshair. */
function placeBlock() {
  const hit = aim();
  if (!hit) return null;
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (world.isSolid(x, y, z)) return null;
  if (insideBody(x, y, z)) return null;
  const id = HOTBAR[selected];
  return world.setBlock(x, y, z, id) ? { x, y, z, id } : null;
}

/** Walk into a crystal and it is yours: the blocks go, its chunk is rebaked. */
function collectCrystals() {
  const body = player.position();
  for (let i = 0; i < world.crystals.length; i += 1) {
    const node = world.crystals[i];
    if (node.taken) continue;
    const dx = node.x - body.x;
    const dy = node.y - (body.y + 0.9);
    const dz = node.z - body.z;
    if (dx * dx + dy * dy + dz * dz > CRYSTALS.pickup * CRYSTALS.pickup) continue;
    if (world.takeCrystal(i)) player.state.crystals += 1;
  }
}

function selectSlot(index) {
  if (!Number.isInteger(index) || index < 0 || index >= HOTBAR.length) return selected;
  selected = index;
  hud.update(player.state, CRYSTALS.count, selected);
  return selected;
}

function lockPointer() {
  // The pointer lock is a nicety, not a requirement: a browser that refuses it (or an automated
  // tab without a user gesture) must not throw, and the walk still works from the keyboard.
  try {
    const lock = canvas.requestPointerLock?.();
    if (lock && typeof lock.catch === 'function') lock.catch(() => {});
  } catch {
    /* no pointer lock here; the game plays on */
  }
}

function releasePointer() {
  try {
    document.exitPointerLock?.();
  } catch {
    /* nothing held */
  }
}

/** Start walking, or come back from a pause. Does nothing once the run is over. */
function play() {
  if (phase === 'won' || phase === 'lost') return;
  if (phase === 'title') elapsed = 0;
  subtitle.textContent = 'click to resume';
  phase = 'playing';
  title.classList.add('hidden');
  overlay.classList.add('hidden');
  hudRoot.classList.remove('hidden');
  document.body.dataset.phase = phase;
  last = performance.now();
  lockPointer();
}

function pause() {
  if (phase !== 'playing') return;
  phase = 'paused';
  subtitle.textContent = 'click to resume';
  title.classList.remove('hidden');
  hudRoot.classList.add('hidden');
  document.body.dataset.phase = phase;
  releasePointer();
}

/** The run is over: hold the world still and show the end card. */
function finish(kind) {
  if (phase !== 'playing') return;
  phase = kind;
  releasePointer();
  hudRoot.classList.add('hidden');
  title.classList.add('hidden');
  overlay.classList.remove('hidden');
  document.body.dataset.phase = phase;
  if (kind === 'won') {
    overlayTitle.textContent = 'SKY RESTORED';
    overlayTime.textContent = clock(elapsed);
    overlayTime.hidden = false;
    overlayBody.textContent = `all ${CRYSTALS.count} sky-crystals · time taken`;
    overlayRestart.textContent = 'play again (R)';
  } else {
    overlayTitle.textContent = 'GAME OVER';
    overlayTime.textContent = '';
    overlayTime.hidden = true;
    overlayBody.textContent = `${player.state.crystals}/${CRYSTALS.count} crystals · out of lives`;
    overlayRestart.textContent = 'try again (R)';
  }
  hud.update(player.state, CRYSTALS.count, selected);
  paint();
}

/** Did the window just score a win or spend its last life? */
function checkOutcome() {
  if (phase !== 'playing') return;
  if (player.state.crystals >= CRYSTALS.count) finish('won');
  else if (player.state.dead) finish('lost');
}

/** Throw the run away and build a fresh world from the same seed. */
function restart() {
  scene.remove(world.group);
  for (const child of world.group.children) child.geometry?.dispose();
  world = createWorld();
  scene.add(world.group);
  player.setWorld(world);
  player.reset();
  player.update(0);
  selectSlot(0);
  elapsed = 0;
  phase = 'playing';
  title.classList.add('hidden');
  overlay.classList.add('hidden');
  hudRoot.classList.remove('hidden');
  subtitle.textContent = 'click to resume';
  document.body.dataset.phase = phase;
  last = performance.now();
  hud.update(player.state, CRYSTALS.count, selected);
  paint();
  lockPointer();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (dt > 0) fps = fps === 0 ? 1 / dt : fps * 0.9 + (1 / dt) * 0.1;
  if (phase === 'playing') {
    elapsed += dt;
    player.update(dt);
    collectCrystals();
    checkOutcome();
  }
  hud.update(player.state, CRYSTALS.count, selected);
  paint();
}

title.addEventListener('click', play);
title.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') play();
});
overlayRestart.addEventListener('click', (event) => {
  event.stopPropagation();
  restart();
});
// Losing the pointer (Esc in most browsers, or the user clicking away) pauses instead of letting
// the body walk on unseen.
document.addEventListener('pointerlockchange', () => {
  if (phase === 'playing' && document.pointerLockElement !== canvas) pause();
});

// Break and build. Buttons, not pointer-lock state, decide: a browser without a lock still plays.
document.addEventListener('mousedown', (event) => {
  if (phase !== 'playing') return;
  if (event.button === 0) breakBlock();
  else if (event.button === 2) placeBlock();
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    if (phase === 'playing') pause();
    else if (phase === 'paused') play();
    return;
  }
  if (event.code === 'KeyR') {
    if (phase !== 'title') restart();
    return;
  }
  if (phase !== 'playing') return;
  if (event.code === 'KeyF') {
    if (player.flipGravity()) hud.update(player.state, CRYSTALS.count, selected);
    return;
  }
  if (event.code.startsWith('Digit')) {
    const index = Number(event.code.slice(5)) - 1;
    if (index >= 0 && index < HOTBAR.length) selectSlot(index);
  }
});

window.addEventListener(
  'wheel',
  (event) => {
    if (phase !== 'playing') return;
    const step = event.deltaY > 0 ? 1 : -1;
    selectSlot((selected + step + HOTBAR.length) % HOTBAR.length);
  },
  { passive: true },
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  paint();
});

requestAnimationFrame(frame);

// A small handle on the running game, so a check can read where the camera is, step the world by
// hand (a background tab throttles requestAnimationFrame), see which screen is up, and restart.
window.__skyfall = {
  ready: true,
  revision: THREE.REVISION,
  seed: world.seed,
  play,
  pause,
  restart,
  phase: () => phase,
  time: () => +elapsed.toFixed(2),
  paused: () => phase !== 'playing',
  screens: () => ({
    title: !title.classList.contains('hidden'),
    subtitle: subtitle.textContent,
    hud: !hudRoot.classList.contains('hidden'),
    overlay: !overlay.classList.contains('hidden'),
    overlayTitle: overlayTitle.textContent,
    overlayTime: overlayTime.hidden ? '' : overlayTime.textContent,
    overlayBody: overlayBody.textContent,
    action: overlayRestart.textContent,
  }),
  crystals: () => world.crystals.map((node) => ({ x: node.x, y: node.y, z: node.z, taken: node.taken, side: node.side })),
  stats: () => ({
    ...world.stats(),
    ...player.state,
    phase,
    time: +elapsed.toFixed(2),
    slot: selected,
    held: BLOCK_NAME[HOTBAR[selected]],
    nextFlipIn: +player.state.cooldown.toFixed(2),
    cooldown: GRAVITY_FLIP.cooldown,
    fps: Math.round(fps),
    drawCalls: renderer.info.render.calls,
    pose: {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      yaw: player.look.yaw,
      pitch: player.look.pitch,
    },
  }),
  tick(dt = 1 / 60, steps = 1) {
    for (let i = 0; i < steps; i += 1) {
      if (phase !== 'playing') break;
      elapsed += dt;
      player.update(dt);
      collectCrystals();
      checkOutcome();
    }
    hud.update(player.state, CRYSTALS.count, selected);
    paint();
    return renderer.info.render.calls;
  },
  hold: (code, on = true) => player.hold(code, on),
  look: (yaw, pitch) => {
    player.setLook(yaw, pitch);
    player.update(0);
  },
  teleport: (x, z) => player.teleport(x, z),
  respawn: () => player.respawn(),
  flip: () => player.flipGravity(),
  select: (index) => selectSlot(index),
  probe: () => aim(),
  blockAt: (x, y, z) => world.blockAt(x, y, z),
  breakBlock,
  placeBlock,
};
