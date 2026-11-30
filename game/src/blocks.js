// The seven block kinds of Skyfall Isles and the colour each face is painted with. There are no
// textures anywhere: a block is a unit cube whose faces are coloured, so vendoring three.js is the
// whole of the game's art budget.


export const BLOCK = {
  GRASS: 0,
  DIRT: 1,
  STONE: 2,
  WOOD: 3,
  LEAVES: 4,
  SKY_CRYSTAL: 5,
  CLOUD: 6,
};

/** Every block kind's name, in id order: handy for the check handle and for debugging. */
export const BLOCK_NAME = ['grass', 'dirt', 'stone', 'wood', 'leaves', 'sky-crystal', 'cloud'];

/** The blocks the player can build with, in hotbar order (keys 1 to 5). */
export const HOTBAR = [BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.WOOD, BLOCK.LEAVES];

/** The base colour of each kind, indexed by the block id above. */
export const BLOCK_COLOR = [
  0x74b45a, // grass
  0x8a6440, // dirt
  0x8d95a3, // stone
  0x7a5232, // wood
  0x5aa94f, // leaves
  0x8ce9ff, // sky-crystal
  0xeaf3ff, // cloud
];
