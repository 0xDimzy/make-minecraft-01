// Every number that shapes Skyfall Isles in one place. One block is the unit of length (a block is
// a unit cube), the world is measured in blocks, and seconds are the unit of time.


/** The one seed the whole world is generated from: islands, trees, clouds and crystals. */
export const SEED = 20261130;

export const WORLD = {
  seed: SEED,
  /** Blocks along each edge of a chunk. A chunk bakes into one merged mesh, so this trades draw
   *  calls for triangles: 16 keeps both small. */
  chunk: 16,
  /** The island the player stands on: its top block row, its radius and how far its keel reaches. */
  hub: { radius: 16, top: -1, depth: 9 },
  /** Falling past this height costs a life when gravity is normal. It is below every island. */
  voidY: -58,
  /** Rising past this height costs a life when gravity is flipped. It is above every island. */
  spaceTop: 58,
  /** Where the player wakes up: the nearest clear column to this point on the hub's surface. */
  spawn: { x: 0.5, z: 6.5 },
};

/** Player body and feel. `step` is the tallest ledge that can be walked up without jumping. */
export const PLAYER = {
  eye: 1.62,
  /** How tall the body is: the head must clear this much, in either gravity. */
  bodyHeight: 1.8,
  speed: 5.4,
  accel: 14,
  gravity: 24,
  hop: 7.6,
  fallMax: 30,
  step: 1.2,
  /** How far away a block can be broken or placed, in blocks. */
  reach: 6,
};

/** Mouse look: radians of turn per pixel, and how far the head tilts. */
export const LOOK = { sensitivity: 0.0022, pitchMax: Math.PI / 2 - 0.02 };

/** Lives on the hub; falling out of the world spends one. */
export const LIVES = 3;

/** The twelve sky-crystals: eight on the hub, four hanging from the mirrored islands above. */
export const CRYSTALS = { count: 12, hub: 8, mirror: 4, pickup: 2.4 };

/** Flipping gravity is a commitment: the cooldown is in seconds. */
export const GRAVITY_FLIP = { cooldown: 3 };

/** Sky gradient, distance fog and light. */
export const PALETTE = {
  sky: { zenith: 0x1d4f96, horizon: 0xb9e2fb, below: 0x101b2c },
  fog: 0xa9cde8,
  fogNear: 46,
  fogFar: 158,
  sun: 0xfff3da,
  bounce: 0x6b7f9c,
};
