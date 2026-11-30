// Deterministic randomness. Nothing here touches Math.random: the same seed gives the same world on
// every machine and every reload, which is what makes the islands below line up with the mirrored
// islands above.


/** A seeded generator (mulberry32): each call returns the next value in [0, 1). */
export function rngFrom(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer avalanche, so integer coordinates can be hashed into a well-spread value. */
function mix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A stable value in [0, 1) for an (x, z, seed) lattice point. */
export function hash2(x, z, seed) {
  return mix(Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041)) / 4294967296;
}

/** A stable value in [0, 1) for an (x, y, z, seed) lattice point: block-to-block colour noise. */
export function hash3(x, y, z, seed) {
  return mix(Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2246822519) + Math.imul(seed | 0, 3266489917)) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth value noise over the (x, z) plane, in [0, 1). */
export function noise2(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fz = smooth(z - z0);
  const n00 = hash2(x0, z0, seed);
  const n10 = hash2(x0 + 1, z0, seed);
  const n01 = hash2(x0, z0 + 1, seed);
  const n11 = hash2(x0 + 1, z0 + 1, seed);
  const top = n00 + (n10 - n00) * fx;
  const bottom = n01 + (n11 - n01) * fx;
  return top + (bottom - top) * fz;
}

/** Layered noise: a few octaves of value noise, each finer and weaker, in [0, 1). */
export function fbm2(x, z, seed, octaves = 3) {
  let sum = 0;
  let amplitude = 0.5;
  let norm = 0;
  let frequency = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise2(x * frequency, z * frequency, seed + i * 101) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return sum / norm;
}
