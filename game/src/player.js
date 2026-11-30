// The player's body and its controls: WASD walks, the mouse looks around while the pointer is
// locked, and gravity pulls the body either down or — once flipped — up.
//
// The vertical physics are written once, along a direction `up`: with normal gravity up is +y and
// the body stands on the ground below it; flipped, up is -y and the body hangs from the ceiling
// above it. Jumping always pushes along up, "falling" always goes the other way, and the camera
// rolls half a turn so the world reads the right way up whichever side you are on.

import * as THREE from '../vendor/three.module.js';
import { BLOCK } from './blocks.js';
import { GRAVITY_FLIP, LIVES, LOOK, PLAYER, WORLD } from './config.js';


const KEY_FORWARD = ['KeyW', 'ArrowUp'];
const KEY_BACK = ['KeyS', 'ArrowDown'];
const KEY_LEFT = ['KeyA', 'ArrowLeft'];
const KEY_RIGHT = ['KeyD', 'ArrowRight'];

const BODY_HEIGHT = PLAYER.bodyHeight;

/**
 * A player standing on the hub, looking across it. `body` is the position of the feet; the camera
 * sits PLAYER.eye above it.
 */
export function createPlayer(camera, canvas, world) {
  // A restart swaps in a freshly generated world, so every query goes through this reference.
  let worldRef = world;
  const body = new THREE.Vector3(worldRef.spawn.x, worldRef.spawn.y, worldRef.spawn.z);
  const velocity = new THREE.Vector3();
  const held = new Set();
  const look = { yaw: Math.PI, pitch: -0.05 };
  const wish = new THREE.Vector3();
  const state = { lives: LIVES, crystals: 0, grounded: true, falls: 0, vy: 0, flip: false, cooldown: 0, flips: 0, dead: false };
  let roll = 0;

  camera.rotation.order = 'YXZ';

  const onKeyDown = (event) => {
    if (event.code === 'Space') event.preventDefault();
    held.add(event.code);
  };
  const onKeyUp = (event) => held.delete(event.code);
  const onBlur = () => held.clear();

  const onMouseMove = (event) => {
    if (document.pointerLockElement !== canvas) return;
    // With the camera rolled half a turn, screen-right is world-left and screen-up is world-down.
    const invert = state.flip ? -1 : 1;
    look.yaw -= invert * event.movementX * LOOK.sensitivity;
    look.pitch -= invert * event.movementY * LOOK.sensitivity;
    look.pitch = Math.max(-LOOK.pitchMax, Math.min(LOOK.pitchMax, look.pitch));
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);

  const anyHeld = (keys) => keys.some((key) => held.has(key));

  /** The direction the body's "up" points along: away from gravity. */
  function up() {
    return state.flip ? -1 : 1;
  }

  /**
   * The height the feet rest at in the current gravity, or null when there is nothing to stand on:
   * the ground below when normal, the ceiling above when flipped.
   */
  function support(x, z, feet) {
    if (!state.flip) return worldRef.groundAt(x, z, feet, PLAYER.step);
    const ceiling = worldRef.ceilingAt(x, z, feet + BODY_HEIGHT, PLAYER.step);
    return ceiling === null ? null : ceiling - BODY_HEIGHT;
  }

  /** A wall: the surface at (x, z) is more than one step away along up. */
  function wallAt(x, z) {
    const s = support(x, z, body.y);
    if (s === null) return false;
    return state.flip ? s < body.y - PLAYER.step : s > body.y + PLAYER.step;
  }

  /** Put the body back on the spawn island, upright, still, and with normal gravity. */
  function respawn() {
    const y = worldRef.groundAt(worldRef.spawn.x, worldRef.spawn.z, worldRef.spawn.y, PLAYER.step);
    body.set(worldRef.spawn.x, y === null ? worldRef.spawn.y : y, worldRef.spawn.z);
    velocity.set(0, 0, 0);
    look.yaw = Math.PI;
    look.pitch = -0.05;
    state.grounded = true;
    state.vy = 0;
    state.flip = false;
    roll = 0;
  }

  /** Flip which way gravity pulls. Refused while the cooldown is running. */
  function flipGravity() {
    if (state.cooldown > 0) return false;
    state.flip = !state.flip;
    state.cooldown = GRAVITY_FLIP.cooldown;
    state.grounded = false;
    state.flips += 1;
    return true;
  }

  /** Land on a surface: clouds give, stone does not. */
  function land(surface) {
    body.y = surface;
    const id = state.flip
      ? worldRef.blockAt(Math.floor(body.x), Math.round(surface + BODY_HEIGHT), Math.floor(body.z))
      : worldRef.blockAt(Math.floor(body.x), Math.round(surface) - 1, Math.floor(body.z));
    const impact = velocity.y;
    if (id === BLOCK.CLOUD && Math.abs(impact) > 6) {
      // A cloud is a soft pad: it takes the edge off the fall and gives a little back.
      velocity.y = -impact * 0.28;
      state.grounded = false;
      return;
    }
    velocity.y = 0;
    state.grounded = true;
  }

  /** Advance the body by dt seconds: walk, fall, land, and let the camera follow. */
  function update(dt) {
    if (state.cooldown > 0) state.cooldown = Math.max(0, state.cooldown - dt);
    const away = up();

    const forward = Number(anyHeld(KEY_FORWARD)) - Number(anyHeld(KEY_BACK));
    const strafe = (Number(anyHeld(KEY_RIGHT)) - Number(anyHeld(KEY_LEFT))) * (state.flip ? -1 : 1);
    const sin = Math.sin(look.yaw);
    const cos = Math.cos(look.yaw);

    // Forward in this yaw is (-sin, -cos) on the ground plane; right is (cos, -sin).
    wish.set(-sin * forward + cos * strafe, 0, -cos * forward - sin * strafe);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(PLAYER.speed);

    // Ease the horizontal velocity toward the wish, so starts and stops are not instant.
    const blend = Math.min(1, PLAYER.accel * dt);
    velocity.x += (wish.x - velocity.x) * blend;
    velocity.z += (wish.z - velocity.z) * blend;

    // Gravity pulls away from up, and the jump pushes along it.
    velocity.y -= away * PLAYER.gravity * dt;
    velocity.y = Math.max(-PLAYER.fallMax, Math.min(PLAYER.fallMax, velocity.y));
    if (state.grounded && held.has('Space')) {
      velocity.y = away * PLAYER.hop;
      state.grounded = false;
    }

    // Move one axis at a time, so a wall on one side does not cancel movement along the other.
    if (!wallAt(body.x + velocity.x * dt, body.z)) body.x += velocity.x * dt;
    else velocity.x = 0;
    if (!wallAt(body.x, body.z + velocity.z * dt)) body.z += velocity.z * dt;
    else velocity.z = 0;

    const before = body.y;
    body.y += velocity.y * dt;

    const surface = support(body.x, body.z, before);
    if (surface !== null) {
      // How far the surface still is, measured along up: positive while it is still ahead.
      const gap = (body.y - surface) * away;
      if (gap <= 0) {
        land(surface);
      } else if (state.grounded && gap <= PLAYER.step) {
        body.y = surface;
        velocity.y = 0;
        state.grounded = true;
      } else {
        state.grounded = false;
      }
    } else {
      state.grounded = false;
    }

    // Out of the world: below it when normal, above it when flipped. One life, back to spawn — and
    // on the third fall the body is spent, which the game loop turns into a game over.
    if (state.flip ? body.y > WORLD.spaceTop : body.y < WORLD.voidY) {
      state.falls += 1;
      state.lives = Math.max(0, state.lives - 1);
      state.dead = state.lives === 0;
      respawn();
    }

    // The camera turns over as gravity does.
    const rollTarget = state.flip ? Math.PI : 0;
    if (dt > 0) roll += (rollTarget - roll) * Math.min(1, 10 * dt);

    state.vy = velocity.y;
    camera.position.set(body.x, body.y + PLAYER.eye, body.z);
    camera.rotation.set(look.pitch, look.yaw, roll);
  }

  /** Where the body stands, for anything that wants to follow it. */
  function position() {
    return body;
  }

  /** Drop the body onto the surface at (x, z): used by the check handle to move around. */
  function teleport(x, z) {
    const ground = support(x, z, body.y);
    body.set(x, ground === null ? body.y : ground, z);
    velocity.set(0, 0, 0);
    state.grounded = ground !== null;
    state.vy = 0;
  }

  return {
    update,
    position,
    teleport,
    respawn,
    flipGravity,
    /** Swap in a freshly generated world, as a restart does. */
    setWorld(next) {
      worldRef = next;
    },
    /** Back to a clean run: three lives, no crystals, upright on the spawn island. */
    reset() {
      state.lives = LIVES;
      state.crystals = 0;
      state.falls = 0;
      state.flips = 0;
      state.cooldown = 0;
      state.dead = false;
      respawn();
    },
    /** Turn the head: used by the check handle to look at the sky or the isles below. */
    setLook(yaw, pitch) {
      look.yaw = yaw;
      look.pitch = Math.max(-LOOK.pitchMax, Math.min(LOOK.pitchMax, pitch));
    },
    look,
    state,
    velocity,
    /** Hold a key as if it were pressed, so a check can walk without a keyboard. */
    hold(code, on = true) {
      if (on) held.add(code);
      else held.delete(code);
    },
  };
}
