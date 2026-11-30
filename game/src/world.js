// Skyfall Isles' world, generated from one seed.
//
// A hub island sits on the play plane at y = 0. Islands float below it, and every one of them is
// echoed above, reflected exactly across y = 0 and turned upside down: same seed, same blocks, so
// the sky is the underside's twin. The hub touches the mirror line, so it is the one shape without
// a twin.
//
// Blocks are unit cubes in a sparse voxel map (packed coordinates -> block id). The map is cut into
// chunks and each chunk is baked into ONE merged BufferGeometry with hidden faces dropped, so a
// chunk costs a single draw call however many blocks it holds. Editing a block rewrites only the
// chunks that can see it.

import * as THREE from '../vendor/three.module.js';
import { BLOCK, BLOCK_COLOR } from './blocks.js';
import { CRYSTALS, SEED, WORLD } from './config.js';
import { fbm2, hash3, noise2, rngFrom } from './rng.js';

/** Coordinates are packed into one integer, 7 bits per axis, offset so negatives fit. */
const OFFSET = 64;
const pack = (x, y, z) => ((x + OFFSET) << 14) | ((z + OFFSET) << 7) | (y + OFFSET);
const unpackX = (k) => ((k >>> 14) & 127) - OFFSET;
const unpackZ = (k) => ((k >>> 7) & 127) - OFFSET;
const unpackY = (k) => (k & 127) - OFFSET;
const fits = (x, y, z) => x >= -OFFSET && x < OFFSET && z >= -OFFSET && z < OFFSET && y >= -OFFSET && y < OFFSET;

/** The six faces of a cube: outward normal, corners counter-clockwise seen from outside, and how
 *  much less light a face at that angle catches (a cheap stand-in for ambient occlusion). */
const FACES = [
  { n: [1, 0, 0], tint: 0.86, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], tint: 0.78, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], tint: 1.0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], tint: 0.72, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], tint: 0.92, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], tint: 0.74, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

const MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });


/**
 * Generate the world and return it: the baked meshes grouped under `group`, plus the queries and
 * edits the player, the HUD and the raycast need.
 */
export function createWorld(seed = SEED) {
  const cells = new Map();
  const tops = new Map(); // column key -> highest solid y in that column
  const hubKeys = new Set();
  const nodes = [];

  const rng = rngFrom(seed);
  const columnKey = (x, z) => ((x + OFFSET) << 7) | (z + OFFSET);

  function put(x, y, z, id, hub = false) {
    if (!fits(x, y, z)) return;
    const k = pack(x, y, z);
    cells.set(k, id);
    const ck = columnKey(x, z);
    const top = tops.get(ck);
    if (top === undefined || y > top) tops.set(ck, y);
    if (hub) hubKeys.add(k);
  }

  /** An island: an irregular disc with a domed top and a keel that tapers to a point underneath. */
  function island(cx, cz, radius, top, depth, salt, hub = false) {
    const reach = Math.ceil(radius * 1.2) + 1;
    for (let dx = -reach; dx <= reach; dx += 1) {
      for (let dz = -reach; dz <= reach; dz += 1) {
        const x = cx + dx;
        const z = cz + dz;
        const d = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        // The coastline is noise sampled around the rim, so it is ragged rather than a circle.
        const wobble = 0.76 + fbm2(Math.cos(angle) * 1.9 + 4.5, Math.sin(angle) * 1.9 + 4.5, salt, 3) * 0.46;
        const r = radius * wobble;
        if (d > r) continue;
        const u = d / r;
        const lift = (1 - u * u) * 1.2 + (noise2(x * 0.16, z * 0.16, salt + 31) - 0.5) * 2.2;
        const surface = top + Math.round(lift);
        const thickness = Math.max(2, Math.round(depth * (1 - u * u * 0.85)));
        for (let y = surface; y > surface - thickness; y -= 1) {
          const id = y === surface ? BLOCK.GRASS : y > surface - 3 ? BLOCK.DIRT : BLOCK.STONE;
          put(x, y, z, id, hub);
        }
      }
    }
  }

  /** A tree standing on whatever surface that column has: a wood trunk under a leaf blob. */
  function tree(x, z, height, hub) {
    const base = tops.get(columnKey(x, z));
    if (base === undefined) return;
    for (let i = 1; i <= height; i += 1) put(x, base + i, z, BLOCK.WOOD, hub);
    const crown = base + height;
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dy = -1; dy <= 2; dy += 1) {
          if (dx * dx + dz * dz + dy * dy * 1.7 > 5.6) continue;
          if (cells.has(pack(x + dx, crown + dy, z + dz))) continue;
          put(x + dx, crown + dy, z + dz, BLOCK.LEAVES, hub);
        }
      }
    }
  }

  /** A cloud: a flat puff, squashed along one axis and one or two blocks thick. */
  function cloud(cx, cy, cz, radius, salt) {
    const reach = Math.ceil(radius) + 1;
    for (let dx = -reach; dx <= reach; dx += 1) {
      for (let dz = -reach; dz <= reach; dz += 1) {
        const d = Math.hypot(dx, dz * 1.4);
        const r = radius * (0.72 + noise2((cx + dx) * 0.22, (cz + dz) * 0.22, salt) * 0.42);
        if (d > r) continue;
        const tall = noise2((cx + dx) * 0.3, (cz + dz) * 0.3, salt + 9) > 0.62 ? 2 : 1;
        for (let i = 0; i < tall; i += 1) put(cx + dx, cy + i, cz + dz, BLOCK.CLOUD);
      }
    }
  }

  // ---- the hub, where the player walks ----
  const hub = WORLD.hub;
  island(0, 0, hub.radius, hub.top, hub.depth, seed + 101, true);

  /** The nearest column around the spawn point with nothing standing on it: not a tree, not a
   *  crystal, so the player wakes on open ground rather than in a canopy. */
  function findSpawn() {
    const origin = { x: Math.round(WORLD.spawn.x), z: Math.round(WORLD.spawn.z) };
    for (let radius = 0; radius <= 9; radius += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        for (let dz = -radius; dz <= radius; dz += 1) {
          const x = origin.x + dx;
          const z = origin.z + dz;
          const top = tops.get(columnKey(x, z));
          if (top === undefined) continue;
          const id = cells.get(pack(x, top, z));
          if (id === BLOCK.LEAVES || id === BLOCK.WOOD || id === BLOCK.SKY_CRYSTAL) continue;
          if (cells.has(pack(x, top + 1, z))) continue;
          // Leave room around the head: no canopy one block overhead.
          if (cells.has(pack(x, top + 3, z)) || cells.has(pack(x, top + 4, z))) continue;
          return { x: x + 0.5, y: top + 1, z: z + 0.5 };
        }
      }
    }
    return { x: WORLD.spawn.x, y: 0, z: WORLD.spawn.z };
  }
  const spawn = findSpawn();

  // Trees stand on the hub, but never in the clearing the player wakes up in.
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 + rng() * 0.8;
    const dist = 7 + rng() * hub.radius * 0.5;
    const x = Math.round(Math.cos(angle) * dist);
    const z = Math.round(Math.sin(angle) * dist);
    if (Math.hypot(x + 0.5 - spawn.x, z + 0.5 - spawn.z) < 7) continue;
    tree(x, z, 3 + Math.floor(rng() * 3), true);
  }

  // Sky-crystals standing on the hub, spread out so finding them means exploring it.
  for (let i = 0; i < CRYSTALS.hub; i += 1) {
    let placed = null;
    for (let attempt = 0; attempt < 24 && placed === null; attempt += 1) {
      const angle = (i / CRYSTALS.hub) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const dist = 4 + rng() * (hub.radius - 5);
      const x = Math.round(Math.cos(angle) * dist);
      const z = Math.round(Math.sin(angle) * dist);
      const base = tops.get(columnKey(x, z));
      if (base === undefined) continue;
      if (Math.hypot(x + 0.5 - spawn.x, z + 0.5 - spawn.z) < 6) continue;
      if (cells.has(pack(x, base + 1, z)) || cells.has(pack(x, base + 2, z))) continue;
      const blocks = [];
      for (let h = 1; h <= 2; h += 1) {
        put(x, base + h, z, BLOCK.SKY_CRYSTAL, true);
        blocks.push([x, base + h, z]);
      }
      placed = { x: x + 0.5, y: base + 1.6, z: z + 0.5, blocks, taken: false, side: 1 };
      nodes.push(placed);
    }
  }

  // ---- the islands below, and their trees ----
  const isleCount = 8;
  for (let i = 0; i < isleCount; i += 1) {
    const angle = (i / isleCount) * Math.PI * 2 + rng() * 0.5;
    const dist = 30 + rng() * 12;
    const cx = Math.round(Math.cos(angle) * dist);
    const cz = Math.round(Math.sin(angle) * dist);
    const radius = 5.5 + rng() * 5;
    const top = Math.round(-9 - rng() * 22);
    const depth = 5 + rng() * 5;
    island(cx, cz, radius, top, depth, seed + 211 + i * 977);
    const trees = 1 + Math.floor(rng() * 3);
    for (let t = 0; t < trees; t += 1) {
      const a = rng() * Math.PI * 2;
      const d = rng() * radius * 0.6;
      tree(Math.round(cx + Math.cos(a) * d), Math.round(cz + Math.sin(a) * d), 3 + Math.floor(rng() * 3), false);
    }
  }

  // The isle that hangs almost directly over the hub: flipping gravity carries the player up to its
  // underside, so this is where the upside-down crystals live. It is mirrored like the rest, which
  // gives the hub its own ceiling.
  const overhead = { cx: 2, cz: 3, radius: 9, top: -19, depth: 6 };
  island(overhead.cx, overhead.cz, overhead.radius, overhead.top, overhead.depth, seed + 733);

  // ---- clouds, some far below and some hanging among the islands ----
  for (let i = 0; i < 16; i += 1) {
    const angle = rng() * Math.PI * 2;
    const dist = 20 + rng() * 26;
    const level = -8 - Math.floor(rng() * 3) * 13;
    cloud(Math.round(Math.cos(angle) * dist), level, Math.round(Math.sin(angle) * dist), 4 + rng() * 6, seed + 401 + i * 53);
  }

  // Cloud pads: soft landing spots in the sky near the hub. Laid below the play plane, so the
  // mirror gives every one of them a twin above: pads on both sides.
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2 + rng() * 0.7;
    const dist = 10 + rng() * 6;
    const level = -14 - Math.floor(rng() * 2) * 11;
    const px = Math.round(Math.cos(angle) * dist);
    const pz = Math.round(Math.sin(angle) * dist);
    // Keep the column over the spawn clear: a flip there must carry the player all the way to the
    // mirrored island, not stop on a pad halfway.
    if (Math.hypot(px - overhead.cx, pz - overhead.cz) < 7.5) continue;
    cloud(px, level, pz, 3 + rng() * 2, seed + 601 + i * 37);
  }

  // ---- the mirror: everything below the play plane, reflected across y = 0 ----
  const reflected = [];
  for (const [k, id] of cells) {
    if (hubKeys.has(k)) continue;
    const y = unpackY(k);
    if (y >= 0) continue;
    reflected.push([unpackX(k), -y - 1, unpackZ(k), id]);
  }
  for (const [x, y, z, id] of reflected) put(x, y, z, id, false);

  /** The lowest solid cell at or above `from` in that column (the underside of a mirrored island). */
  function lowestAbove(x, z, from) {
    const top = tops.get(columnKey(x, z));
    if (top === undefined) return null;
    for (let y = Math.max(-OFFSET, from); y <= top; y += 1) {
      if (cells.has(pack(x, y, z))) return y;
    }
    return null;
  }

  // Sky-crystals hanging from the mirrored isle overhead: the upside-down side's reward. They are
  // found up there rather than mirrored, because a reflection of a hub crystal would be out of reach.
  {
    const spots = [];
    for (let i = 0; i < CRYSTALS.mirror; i += 1) {
      const angle = (i / CRYSTALS.mirror) * Math.PI * 2 + 0.4;
      const dist = overhead.radius * (0.12 + (i % 2) * 0.2);
      const x = overhead.cx + Math.round(Math.cos(angle) * dist);
      const z = overhead.cz + Math.round(Math.sin(angle) * dist);
      const bottom = lowestAbove(x, z, 16);
      if (bottom === null) continue;
      if (spots.some(([sx, sz]) => sx === x && sz === z)) continue;
      spots.push([x, z, bottom]);
    }
    for (const [x, z, bottom] of spots) {
      const blocks = [];
      for (let h = 1; h <= 2; h += 1) {
        put(x, bottom - h, z, BLOCK.SKY_CRYSTAL, false);
        blocks.push([x, bottom - h, z]);
      }
      nodes.push({ x: x + 0.5, y: bottom - 1.5, z: z + 0.5, blocks, taken: false, side: -1 });
    }
  }

  // ---- bake: group the cells by chunk, then one merged mesh per chunk ----
  const CHUNK = WORLD.chunk;
  const nameOf = (x, y, z) => `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)},${Math.floor(z / CHUNK)}`;
  const chunkCells = new Map();
  for (const k of cells.keys()) {
    const name = nameOf(unpackX(k), unpackY(k), unpackZ(k));
    let bucket = chunkCells.get(name);
    if (!bucket) {
      bucket = [];
      chunkCells.set(name, bucket);
    }
    bucket.push(k);
  }

  const group = new THREE.Group();
  group.name = 'world';
  const meshes = new Map();

  function bake(keys) {
    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];
    const color = new THREE.Color();

    for (const k of keys) {
      const id = cells.get(k);
      if (id === undefined) continue; // taken since the chunk was listed
      const x = unpackX(k);
      const y = unpackY(k);
      const z = unpackZ(k);
      // Block-to-block colour noise: the only thing separating one cube from the next on a wide
      // flat surface, where every face shares a normal.
      const noise = hash3(x, y, z, seed);
      const shade = 0.84 + noise * 0.32;
      for (const face of FACES) {
        // A face is only worth paying for when the block next to it is empty.
        if (cells.has(pack(x + face.n[0], y + face.n[1], z + face.n[2]))) continue;
        color.setHex(BLOCK_COLOR[id]);
        color.setRGB(color.r * shade * (0.98 + noise * 0.04), color.g * shade * (1.0 - noise * 0.03), color.b * shade * (0.97 + noise * 0.06));
        color.multiplyScalar(face.tint);
        const start = positions.length / 3;
        for (const corner of face.corners) {
          positions.push(x + corner[0], y + corner[1], z + corner[2]);
          normals.push(face.n[0], face.n[1], face.n[2]);
          colors.push(color.r, color.g, color.b);
        }
        indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  /** Rebuild one chunk's merged mesh in place. */
  function refresh(name) {
    const geometry = bake(chunkCells.get(name) ?? []);
    const mesh = meshes.get(name);
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      return;
    }
    const created = new THREE.Mesh(geometry, MATERIAL);
    created.name = `chunk ${name}`;
    created.matrixAutoUpdate = false;
    meshes.set(name, created);
    group.add(created);
  }

  /** Rebuild the chunk holding a cell and its six neighbours: a face on either side may have
   *  appeared or disappeared. */
  function refreshAround(x, y, z) {
    const names = new Set([nameOf(x, y, z)]);
    for (const face of FACES) names.add(nameOf(x + face.n[0], y + face.n[1], z + face.n[2]));
    for (const name of names) refresh(name);
  }

  for (const name of chunkCells.keys()) refresh(name);

  /**
   * The surface to stand on under (x, z): the top of the solid stack at or just below the feet,
   * searched down from `feetY + reach`. Searched rather than read off the column's highest block,
   * because a mirrored island hangs over some columns and must never count as the ground.
   */
  function groundAt(x, z, feetY = 0, reach = 1.2) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const top = tops.get(columnKey(ix, iz));
    if (top === undefined) return null;
    for (let y = Math.min(top, Math.floor(feetY + reach)); y > -OFFSET; y -= 1) {
      if (!cells.has(pack(ix, y, iz))) continue;
      let surface = y;
      while (cells.has(pack(ix, surface + 1, iz))) surface += 1;
      return surface + 1;
    }
    return null;
  }

  /**
   * The ceiling to hang from under (x, z) when gravity is flipped: the bottom face of the lowest
   * solid stack at or just above `headY + reach`. That is the mirror image of `groundAt`.
   */
  function ceilingAt(x, z, headY = 0, reach = 1.2) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const top = tops.get(columnKey(ix, iz));
    if (top === undefined) return null;
    for (let y = Math.max(-OFFSET, Math.floor(headY - reach)); y <= top; y += 1) {
      if (!cells.has(pack(ix, y, iz))) continue;
      let bottom = y;
      while (cells.has(pack(ix, bottom - 1, iz))) bottom -= 1;
      return bottom;
    }
    return null;
  }

  /** The block id at a cell, or -1 for empty (or outside the world). */
  function blockAt(x, y, z) {
    if (!fits(x, y, z)) return -1;
    return cells.get(pack(x, y, z)) ?? -1;
  }

  function isSolid(x, y, z) {
    return blockAt(x, y, z) >= 0;
  }

  /** Put one block in the world, rebaking the chunks that can see it. */
  function setBlock(x, y, z, id) {
    if (!fits(x, y, z)) return false;
    const k = pack(x, y, z);
    if (cells.has(k)) return false;
    cells.set(k, id);
    const ck = columnKey(x, z);
    const top = tops.get(ck);
    if (top === undefined || y > top) tops.set(ck, y);
    const name = nameOf(x, y, z);
    let bucket = chunkCells.get(name);
    if (!bucket) {
      bucket = [];
      chunkCells.set(name, bucket);
    }
    bucket.push(k);
    refreshAround(x, y, z);
    return true;
  }

  /** Take one block out. A crystal block counts as taking the whole crystal. */
  function removeBlock(x, y, z) {
    const k = pack(x, y, z);
    const id = cells.get(k);
    if (id === undefined) return null;
    cells.delete(k);

    const ck = columnKey(x, z);
    if (tops.get(ck) === y) {
      let next = y - 1;
      while (next > -OFFSET && !cells.has(pack(x, next, z))) next -= 1;
      if (next > -OFFSET) tops.set(ck, next);
      else tops.delete(ck);
    }

    const name = nameOf(x, y, z);
    const bucket = chunkCells.get(name);
    if (bucket) {
      const at = bucket.indexOf(k);
      if (at >= 0) bucket.splice(at, 1);
    }

    let crystal = -1;
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].taken) continue;
      if (nodes[i].blocks.some(([bx, by, bz]) => bx === x && by === y && bz === z)) {
        crystal = i;
        break;
      }
    }
    if (crystal >= 0) takeCrystal(crystal);
    else refreshAround(x, y, z);
    return { id, crystal };
  }

  /** Walk a ray through the voxel grid (Amanatides & Woo) and report the first solid block it hits. */
  function raycast(origin, direction, maxDistance = 6) {
    let dx = direction.x;
    let dy = direction.y;
    let dz = direction.z;
    const length = Math.hypot(dx, dy, dz);
    if (length === 0) return null;
    dx /= length;
    dy /= length;
    dz /= length;

    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
    const tDeltaY = dy === 0 ? Infinity : Math.abs(1 / dy);
    const tDeltaZ = dz === 0 ? Infinity : Math.abs(1 / dz);
    let tMaxX = dx === 0 ? Infinity : (dx > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX;
    let tMaxY = dy === 0 ? Infinity : (dy > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY;
    let tMaxZ = dz === 0 ? Infinity : (dz > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let travelled = 0;

    for (let guard = 0; guard < 512 && travelled <= maxDistance; guard += 1) {
      if (fits(x, y, z)) {
        const id = cells.get(pack(x, y, z));
        if (id !== undefined) return { x, y, z, id, nx, ny, nz };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        travelled = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        travelled = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        travelled = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
    return null;
  }

  /** Take a crystal: clear its blocks, fix the surface under it and rebuild the chunks it touched. */
  function takeCrystal(index) {
    const node = nodes[index];
    if (!node || node.taken) return false;
    node.taken = true;
    const touched = new Set();
    for (const [x, y, z] of node.blocks) {
      const k = pack(x, y, z);
      cells.delete(k);
      touched.add(nameOf(x, y, z));
      const bucket = chunkCells.get(nameOf(x, y, z));
      if (bucket) {
        const at = bucket.indexOf(k);
        if (at >= 0) bucket.splice(at, 1);
      }
      const ck = columnKey(x, z);
      if (tops.get(ck) === y) {
        let next = y - 1;
        while (next > -OFFSET && !cells.has(pack(x, next, z))) next -= 1;
        if (next > -OFFSET) tops.set(ck, next);
        else tops.delete(ck);
      }
    }
    for (const name of touched) refresh(name);
    return true;
  }

  return {
    seed,
    group,
    crystals: nodes,
    spawn,
    groundAt,
    ceilingAt,
    blockAt,
    isSolid,
    setBlock,
    removeBlock,
    raycast,
    takeCrystal,
    stats: () => ({
      blocks: cells.size,
      chunks: meshes.size,
      crystalsLeft: nodes.filter((n) => !n.taken).length,
      crystalsUp: nodes.filter((n) => !n.taken && n.side < 0).length,
      triangles: renderTriangles(meshes),
    }),
  };
}

/** Triangles across every chunk mesh, for the check report. */
function renderTriangles(meshes) {
  let total = 0;
  for (const mesh of meshes.values()) total += (mesh.geometry.index?.count ?? 0) / 3;
  return total;
}
