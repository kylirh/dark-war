/**
 * Sprite Configuration
 * Defines sprite sheet layout and coordinates for all game sprites
 * Uses Pixi.js for rendering with rich animation support
 */

import {
  TileType,
  MonsterType,
  ItemType,
  WallSet,
  Player,
  Rarity,
  RARITIES,
} from "../types";
import { isGear } from "../utils/equipment";
import {
  isUpgradeableWeapon,
  UPGRADEABLE_WEAPONS,
} from "../content/weapon-upgrades";

// Sprite coordinate interface
export interface SpriteCoordinate {
  x: number;
  y: number;
}

export type SpriteShadowSize = "none" | "small" | "medium" | "large" | "huge";

export interface SpriteFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  renderWidth: number;
  renderHeight: number;
  anchorX: number;
  anchorY: number;
  yOffset: number;
  depthOffset: number;
  shadow: SpriteShadowSize;
}

export type WallMaterial = WallSet;

export type FacingDirection = "down" | "up" | "left" | "right";

// Sprite sheet configuration
export const SPRITE_SHEET_PATH = "assets/img/sprites.png";
export const SPRITE_SIZE = 32;
/** Height of the projected wall cap above its collision footprint. */
export const WALL_RISE_PX = 21;

const WALL_AUTOTILE_BASE_ROWS: Record<string, number> = {
  [TileType.WALL]: 18,
  wall_damaged_1: 22,
  wall_damaged_2: 26,
  wall_wood: 30,
  wall_wood_damaged_1: 34,
  wall_wood_damaged_2: 38,
  wall_stone: 79,
  wall_stone_damaged_1: 83,
  wall_stone_damaged_2: 87,
  wall_greenhouse: 103,
  wall_greenhouse_damaged_1: 107,
  wall_greenhouse_damaged_2: 111,
  wall_regolith: 24,
  wall_regolith_damaged_1: 28,
  wall_regolith_damaged_2: 32,
  wall_sandstone: 79,
  wall_sandstone_damaged_1: 83,
  wall_sandstone_damaged_2: 87,
};
/** These families fill the atlas columns beside an older wall block. */
const RIGHT_HAND_WALLS = /^wall_(regolith|sandstone)/;

/** First of six door rows (closed, open, locked) for each wall material. */
const DOOR_AUTOTILE_BASE_ROWS: Record<WallMaterial, number> = {
  concrete: 45,
  wood: 51,
  stone: 91,
  greenhouse: 115,
  // Neither area is built with doors, so one a player hangs borrows a frame.
  regolith: 45,
  sandstone: 51,
};

const HOLE_AUTOTILE_ROW = 42;

/**
 * Resolve one of the 16 cardinal-neighbor wall variants.
 */
export function wallAutotileCoordinate(
  wallKey: string | number,
  mask: number,
): SpriteCoordinate {
  const baseRow = WALL_AUTOTILE_BASE_ROWS[String(wallKey)];
  if (baseRow === undefined) {
    return SPRITE_COORDS[wallKey];
  }
  const normalizedMask = mask & 15;
  return {
    x: (normalizedMask % 8) + (RIGHT_HAND_WALLS.test(String(wallKey)) ? 8 : 0),
    y: baseRow + Math.floor(normalizedMask / 8) * 2,
  };
}

/** Resolve a doorway in the adjoining wall's material and orientation. */
export function doorAutotileCoordinate(
  tile: TileType.DOOR_CLOSED | TileType.DOOR_OPEN | TileType.DOOR_LOCKED,
  material: WallMaterial,
  mask: number,
): SpriteCoordinate {
  const state =
    tile === TileType.DOOR_CLOSED ? 0 : tile === TileType.DOOR_OPEN ? 1 : 2;
  const baseRow = DOOR_AUTOTILE_BASE_ROWS[material];
  return { x: mask & 15, y: baseRow + state * 2 };
}

/** Resolve rails and posts from cardinal fence connectivity. */
export function fenceAutotileCoordinate(mask: number): SpriteCoordinate {
  return { x: mask & 15, y: 97 };
}

/** Resolve one of the 16 roof or facade edge combinations. */
export function buildingAutotileCoordinate(
  mask: number,
  facade: boolean,
): SpriteCoordinate {
  return { x: mask & 15, y: facade ? 58 : 57 };
}

/** Pack the four cardinal bits shared by ground and elevation masks. */
function cardinalBits(blobMask: number): number {
  return (
    (blobMask & 1) |
    ((blobMask >> 1) & 2) |
    ((blobMask >> 2) & 4) |
    ((blobMask >> 3) & 8)
  );
}

/** Resolve a path verge from the cached ground mask. */
export function pathCoordinate(blobMask: number): SpriteCoordinate {
  return { x: cardinalBits(blobMask), y: 75 };
}

/** Resolve the visible terrace faces from the cached elevation mask. */
export function terraceCoordinate(
  blobMask: number,
  tall: boolean,
): SpriteCoordinate {
  return { x: cardinalBits(blobMask), y: tall ? 78 : 77 };
}

/** Resolve the shoreline from its normalized (cardinal and corner) mask. */
export function shoreCoordinate(mask: number): SpriteCoordinate {
  return { x: mask & 15, y: 59 + (mask >> 4) };
}

/** Resolve the tiled curb around indoor basins from the cached shore mask. */
export function basinCurbCoordinate(blobMask: number): SpriteCoordinate {
  return { x: cardinalBits(blobMask), y: 121 };
}

/** Resolve ore rails from the cached ground mask. */
export function mineRailCoordinate(blobMask: number): SpriteCoordinate {
  const mask = cardinalBits(blobMask);
  return { x: 8 + (mask % 8), y: 105 + (mask >> 3) };
}

/**
 * Resolve one of the 16 cardinal-neighbor hole variants.
 */
export function holeAutotileCoordinate(mask: number): SpriteCoordinate {
  return { x: mask & 15, y: HOLE_AUTOTILE_ROW };
}

/**
 * Sprite sheet coordinate map
 * Layout: 512×160 (16×5 tiles at 32×32)
 * Row 0: Tiles
 * Row 1: Player
 * Row 2: Monsters/Entities
 * Row 3: Items
 */
export const SPRITE_COORDS: Record<string, SpriteCoordinate> = {
  wall_lamp: { x: 0, y: 76 },
  hydroponics_floor: { x: 8, y: 103 },
  hydroponics_floor_moss: { x: 9, y: 103 },
  hydroponics_floor_drain: { x: 10, y: 103 },
  grow_lamp: { x: 11, y: 103 },
  cave_pebbles: { x: 8, y: 104 },
  cave_moss: { x: 9, y: 104 },
  cave_moss_lush: { x: 10, y: 104 },
  mine_floor: { x: 11, y: 104 },
  mine_floor_grit: { x: 12, y: 104 },
  mine_floor_seam: { x: 13, y: 104 },
  mine_floor_stone: { x: 14, y: 104 },
  cave_flagstone: { x: 15, y: 104 },
  waste_ground: { x: 8, y: 107 },
  waste_ground_cracked: { x: 9, y: 107 },
  waste_ground_ripple: { x: 10, y: 107 },
  waste_scrub: { x: 11, y: 107 },
  waste_scrub_dense: { x: 12, y: 107 },
  waste_road: { x: 13, y: 107 },
  waste_road_cracked: { x: 14, y: 107 },
  glowcaps: { x: 8, y: 108 },
  stalagmite: { x: 9, y: 108 },
  wall_crystal: { x: 10, y: 108 },
  mine_ore: { x: 11, y: 108 },
  mine_lamp: { x: 12, y: 108 },
  mine_brace: { x: 13, y: 108 },
  waste_boulder: { x: 14, y: 108 },
  desert_bloom: { x: 15, y: 108 },
  mine_entrance: { x: 8, y: 109 },
  wall_vent: { x: 1, y: 76 },
  roof_skylight: { x: 2, y: 76 },
  roof_vent: { x: 3, y: 76 },
  cave_floor: { x: 4, y: 76 },
  workshop_floor: { x: 5, y: 76 },
  crafting_bench: { x: 14, y: 76 },
  [ItemType.GARDEN_CHOWDER]: { x: 15, y: 76 },
  hoe: { x: 0, y: 43 },
  watering_can: { x: 1, y: 43 },
  corn_seed: { x: 2, y: 43 },
  potato_seed: { x: 3, y: 43 },
  corn: { x: 4, y: 43 },
  potato: { x: 5, y: 43 },
  farm_dry: { x: 6, y: 43 },
  farm_wet: { x: 7, y: 43 },
  farm_corn_seed: { x: 8, y: 43 },
  farm_corn_seedling: { x: 9, y: 43 },
  farm_corn_small: { x: 10, y: 43 },
  farm_corn_medium: { x: 11, y: 43 },
  farm_corn_full: { x: 12, y: 43 },
  farm_corn_ripe: { x: 13, y: 43 },
  farm_corn_dead: { x: 14, y: 43 },
  farm_potato_seed: { x: 15, y: 43 },
  farm_potato_seedling: { x: 0, y: 44 },
  farm_potato_small: { x: 1, y: 44 },
  farm_potato_medium: { x: 2, y: 44 },
  farm_potato_full: { x: 3, y: 44 },
  farm_potato_ripe: { x: 4, y: 44 },
  farm_potato_dead: { x: 5, y: 44 },

  // ========================================
  // Row 0 - Tiles
  // ========================================
  [TileType.WALL]: { x: 0, y: 8 },
  wall_wood: { x: 1, y: 8 },
  [TileType.FLOOR]: { x: 1, y: 0 },
  [TileType.DOOR_CLOSED]: { x: 6, y: 8 },
  [TileType.DOOR_OPEN]: { x: 7, y: 8 },
  [TileType.DOOR_LOCKED]: { x: 8, y: 8 },
  [TileType.HOLE]: { x: 14, y: 0 },
  [TileType.STAIRS_UP]: { x: 4, y: 0 },
  [TileType.STAIRS_DOWN]: { x: 5, y: 0 },
  wall_damaged_1: { x: 2, y: 8 },
  wall_damaged_2: { x: 3, y: 8 },
  wall_wood_damaged_1: { x: 4, y: 8 },
  wall_wood_damaged_2: { x: 5, y: 8 },
  floor_damaged: { x: 13, y: 0 },
  hole: { x: 14, y: 0 },
  [TileType.ASPHALT]: { x: 0, y: 4 },
  asphalt_cracked: { x: 9, y: 9 },
  [TileType.SIDEWALK]: { x: 1, y: 4 },
  sidewalk_cracked: { x: 10, y: 9 },
  [TileType.GRASS]: { x: 2, y: 4 },
  grass_flowers: { x: 11, y: 9 },
  grass_blades: { x: 9, y: 8 },
  [TileType.WEEDS]: { x: 3, y: 4 },
  weeds_dense: { x: 12, y: 9 },
  weeds_blades: { x: 10, y: 8 },
  [TileType.PARK_PATH]: { x: 4, y: 4 },
  [TileType.TREE]: { x: 0, y: 10 },
  [TileType.BUILDING]: { x: 2, y: 10 },
  building_roof: { x: 5, y: 10 },
  [TileType.FENCE]: { x: 3, y: 10 },
  fence_horizontal: { x: 6, y: 10 },
  fence_vertical: { x: 7, y: 10 },
  [TileType.RUBBLE]: { x: 8, y: 4 },
  [TileType.HOLOWALL]: { x: 7, y: 6 },
  [TileType.LIGHT]: { x: 8, y: 10 }, // shares the streetlight sprite
  [TileType.WATER_SHALLOW]: { x: 4, y: 17 },
  [TileType.WATER_DEEP]: { x: 5, y: 17 },
  [TileType.WATER_RIVER]: { x: 15, y: 17 },
  megacorp_entrance: { x: 4, y: 10 },
  streetlight: { x: 8, y: 10 },
  terminal: { x: 9, y: 10 },
  crate: { x: 10, y: 10 },
  barrel: { x: 11, y: 10 },

  // Milestone 1 terrain laboratory.
  prototype_grass: { x: 0, y: 17 },
  prototype_grass_flowers: { x: 1, y: 17 },
  prototype_dirt: { x: 2, y: 17 },
  prototype_stone: { x: 3, y: 17 },
  prototype_water_shallow: { x: 4, y: 17 },
  prototype_water_deep: { x: 5, y: 17 },
  prototype_cliff_step: { x: 6, y: 17 },
  prototype_cliff_tall: { x: 7, y: 17 },
  prototype_cliff_edge_north: { x: 8, y: 17 },
  prototype_cliff_edge_east: { x: 9, y: 17 },
  prototype_cliff_edge_south: { x: 10, y: 17 },
  prototype_cliff_edge_west: { x: 11, y: 17 },
  prototype_grass_alt: { x: 12, y: 17 },
  prototype_dirt_alt: { x: 13, y: 17 },
  prototype_stone_alt: { x: 14, y: 17 },
  prototype_water_alt: { x: 15, y: 17 },
  prototype_bridge_horizontal: { x: 8, y: 18 },
  prototype_stairs: { x: 9, y: 18 },
  prototype_garden: { x: 10, y: 18 },
  prototype_flowers: { x: 11, y: 18 },
  prototype_workshop: { x: 8, y: 20 },
  prototype_cave_mouth: { x: 11, y: 20 },
  prototype_tree: { x: 13, y: 20 },

  // ========================================
  // Row 1 - Player
  // ========================================
  player: { x: 0, y: 1 },
  player_dead: { x: 1, y: 1 },
  player_walk_down_1: { x: 2, y: 1 },
  player_walk_down_2: { x: 3, y: 1 },
  player_walk_side_1: { x: 4, y: 1 },
  player_walk_side_2: { x: 5, y: 1 },
  player_walk_up_1: { x: 6, y: 1 },
  player_walk_up_2: { x: 7, y: 1 },

  // ========================================
  // Row 2 - Monsters/Entities
  // ========================================
  [MonsterType.TRI_CORNE]: { x: 0, y: 99 },
  [ItemType.TRI_CORNE_HAT]: { x: 6, y: 99 },
  ...Object.fromEntries(
    RARITIES.flatMap((rarity, index) => [
      [`${ItemType.MACROMETAL_JACKET}-${rarity}`, { x: index, y: 101 }],
      [
        `${ItemType.TRI_CORNE_HAT}-${rarity}`,
        { x: RARITIES.length + index, y: 101 },
      ],
    ]),
  ),
  [MonsterType.MUTANT]: { x: 0, y: 2 },
  [MonsterType.RAT]: { x: 1, y: 2 },
  [MonsterType.SKULKER]: { x: 1, y: 2 },
  [MonsterType.UTILITY_BOT]: { x: 10, y: 2 },
  utility_bot_walk_1: { x: 11, y: 2 },
  utility_bot_walk_2: { x: 12, y: 2 },
  bullet: { x: 2, y: 2 },
  explosion_1: { x: 3, y: 2 },
  explosion_2: { x: 4, y: 2 },
  explosion_3: { x: 5, y: 2 },
  mutant_walk_1: { x: 6, y: 2 },
  mutant_walk_2: { x: 7, y: 2 },
  rat_walk_1: { x: 8, y: 2 },
  rat_walk_2: { x: 9, y: 2 },

  // ========================================
  // Row 3 - Items
  // ========================================
  [ItemType.PISTOL]: { x: 0, y: 3 },
  ...Object.fromEntries(
    UPGRADEABLE_WEAPONS.flatMap((weapon, index) => [
      [`${weapon}-epic`, { x: index, y: 102 }],
      [
        `${weapon}-legendary`,
        { x: UPGRADEABLE_WEAPONS.length + index, y: 102 },
      ],
    ]),
  ),
  [ItemType.AMMO]: { x: 1, y: 3 },
  [ItemType.MEDKIT]: { x: 2, y: 3 },
  [ItemType.KEYCARD]: { x: 3, y: 3 },
  [ItemType.GRENADE]: { x: 4, y: 3 },
  [ItemType.LAND_MINE]: { x: 5, y: 3 },
  [ItemType.CTDM]: { x: 7, y: 3 },
  [ItemType.POWERCELL]: { x: 8, y: 3 },
  land_mine_active: { x: 6, y: 3 },

  // ========================================
  // Row 5/6 - New items (see tools/gen-spritesheet.mjs)
  // ========================================
  [ItemType.BUTCHER_KNIFE]: { x: 0, y: 5 },
  [ItemType.LASER_PISTOL]: { x: 1, y: 5 },
  [ItemType.GYROJET_SMG]: { x: 2, y: 5 },
  [ItemType.GYROJET_SHOTGUN]: { x: 3, y: 5 },
  [ItemType.MACRO_METAL_SWORD]: { x: 4, y: 5 },
  [ItemType.VIBRA_SWORD]: { x: 5, y: 5 },
  [ItemType.MACROMETAL_JACKET]: { x: 6, y: 5 },
  [ItemType.PANIC_BUTTON]: { x: 7, y: 5 },
  [ItemType.HOLOWALL]: { x: 8, y: 5 },
  [ItemType.BONE]: { x: 9, y: 5 },
  [ItemType.COOKIE]: { x: 10, y: 5 },
  [ItemType.BLACK_PILL]: { x: 11, y: 5 },
  [ItemType.COIN]: { x: 12, y: 5 },
  [ItemType.ROCK]: { x: 13, y: 5 },
  [ItemType.RUBBLE_CHUNK]: { x: 14, y: 5 },
  [ItemType.TRASH]: { x: 15, y: 5 },
  [ItemType.METAL_SCRAPS]: { x: 0, y: 6 },
  [ItemType.VENDING_MACHINE]: { x: 1, y: 6 },
  laser_bullet: { x: 2, y: 6 },
  [ItemType.MATTER_MANIPULATOR]: { x: 3, y: 6 },
  [ItemType.WALL_BLOCK]: { x: 4, y: 6 },
  [ItemType.BUILDING_BLOCK]: { x: 5, y: 6 },
  [ItemType.FENCE_BLOCK]: { x: 6, y: 6 },
  [ItemType.DOOR]: { x: 8, y: 6 },
  [ItemType.TREE_ITEM]: { x: 9, y: 6 },
  [ItemType.LIGHT_FIXTURE]: { x: 10, y: 6 },
  [ItemType.PICKAXE]: { x: 11, y: 6 },
  [ItemType.WATER]: { x: 4, y: 17 },

  // ========================================
  // Row 7 - New monsters
  // ========================================
  [MonsterType.GIANT_SPIDER]: { x: 0, y: 7 },
  giant_spider_walk_1: { x: 0, y: 16 },
  giant_spider_walk_2: { x: 1, y: 16 },
  [MonsterType.WILD_DOG]: { x: 1, y: 7 },
  wild_dog_walk_1: { x: 2, y: 16 },
  wild_dog_walk_2: { x: 3, y: 16 },
  [MonsterType.ICKY_LUMP]: { x: 2, y: 7 },
  icky_lump_walk_1: { x: 4, y: 16 },
  icky_lump_walk_2: { x: 5, y: 16 },
  [MonsterType.SNAGGLEPUSS]: { x: 3, y: 7 },
  // Workshop builder — placeholder art (reuses a humanoid cell) until a
  // dedicated settler sprite is authored.
  [MonsterType.WORKSHOP_BUILDER]: { x: 12, y: 16 },
  snagglepuss_walk_1: { x: 6, y: 16 },
  snagglepuss_walk_2: { x: 7, y: 16 },
  [MonsterType.FLUTTERBANG]: { x: 4, y: 7 },
  flutterbang_walk_1: { x: 8, y: 16 },
  flutterbang_walk_2: { x: 9, y: 16 },
  [MonsterType.MOPPET]: { x: 5, y: 7 },
  moppet_walk_1: { x: 10, y: 16 },
  moppet_walk_2: { x: 11, y: 16 },
  [MonsterType.CYBERCOP]: { x: 6, y: 7 },
  cybercop_walk_1: { x: 12, y: 16 },
  cybercop_walk_2: { x: 13, y: 16 },
  [MonsterType.ZYTH]: { x: 7, y: 7 },
  zyth_walk_1: { x: 14, y: 16 },
  zyth_walk_2: { x: 15, y: 16 },
  [MonsterType.TENTACULAR_HORROR]: { x: 8, y: 12 },
  tentacular_horror_walk_1: { x: 8, y: 12 },
  tentacular_horror_walk_2: { x: 0, y: 14 },
  [MonsterType.TERRORIST_COLLABORATOR]: { x: 9, y: 7 },
  terrorist_collaborator_walk_1: { x: 9, y: 7 },
  terrorist_collaborator_walk_2: { x: 4, y: 14 },
  [MonsterType.DREADNAUGHT]: { x: 10, y: 12 },
  dreadnaught_walk_1: { x: 10, y: 12 },
  dreadnaught_walk_2: { x: 2, y: 14 },
};

const singleCellBillboard = {
  width: 1,
  height: 1,
  renderWidth: 32,
  renderHeight: 32,
  anchorX: 0.5,
  anchorY: 1,
  yOffset: 0,
  depthOffset: 0,
};

const flatSprite = {
  width: 1,
  height: 1,
  renderWidth: 32,
  renderHeight: 32,
  anchorX: 0,
  anchorY: 0,
  yOffset: 0,
  depthOffset: 0,
  shadow: "none" as const,
};

const triCorneBillboard = {
  ...singleCellBillboard,
  width: 2,
  height: 2,
  renderWidth: 64,
  renderHeight: 64,
};

export const SPRITE_FRAMES: Record<string, Partial<SpriteFrame>> = {
  [MonsterType.TRI_CORNE]: { ...triCorneBillboard, shadow: "large" },
  farm_dry: flatSprite,
  farm_wet: flatSprite,
  [TileType.FLOOR]: flatSprite,
  [TileType.HOLE]: flatSprite,
  [TileType.ASPHALT]: flatSprite,
  [TileType.SIDEWALK]: flatSprite,
  [TileType.GRASS]: flatSprite,
  [TileType.WEEDS]: flatSprite,
  [TileType.PARK_PATH]: flatSprite,
  asphalt_cracked: flatSprite,
  sidewalk_cracked: flatSprite,
  grass_flowers: flatSprite,
  weeds_dense: flatSprite,
  floor_damaged: flatSprite,
  hole: flatSprite,

  [TileType.WALL]: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_wood: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_damaged_1: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_damaged_2: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_wood_damaged_1: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_wood_damaged_2: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  grass_blades: {
    ...singleCellBillboard,
    renderHeight: 24,
    depthOffset: -3,
    shadow: "none",
  },
  weeds_blades: {
    ...singleCellBillboard,
    renderHeight: 28,
    depthOffset: -3,
    shadow: "none",
  },
  [TileType.TREE]: {
    ...singleCellBillboard,
    width: 2,
    height: 3,
    renderWidth: 64,
    renderHeight: 96,
    depthOffset: 2,
    shadow: "large",
  },
  [TileType.BUILDING]: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "medium",
  },
  building_roof: flatSprite,
  building_facade: flatSprite,
  crafting_bench: { ...singleCellBillboard, shadow: "none" },
  roof_skylight: flatSprite,
  roof_vent: flatSprite,
  wall_lamp: { ...singleCellBillboard, shadow: "none" },
  wall_vent: { ...singleCellBillboard, shadow: "none" },
  grow_lamp: { ...singleCellBillboard, shadow: "none" },
  cave_floor: flatSprite,
  cave_pebbles: flatSprite,
  cave_moss: flatSprite,
  cave_moss_lush: flatSprite,
  cave_flagstone: flatSprite,
  mine_floor: flatSprite,
  mine_floor_grit: flatSprite,
  mine_floor_seam: flatSprite,
  mine_floor_stone: flatSprite,
  mine_rail: flatSprite,
  waste_ground: flatSprite,
  waste_ground_cracked: flatSprite,
  waste_ground_ripple: flatSprite,
  waste_scrub: flatSprite,
  waste_scrub_dense: flatSprite,
  waste_road: flatSprite,
  waste_road_cracked: flatSprite,
  glowcaps: { ...singleCellBillboard, shadow: "none" },
  stalagmite: { ...singleCellBillboard, shadow: "none" },
  wall_crystal: { ...singleCellBillboard, shadow: "none" },
  mine_ore: { ...singleCellBillboard, shadow: "none" },
  mine_lamp: { ...singleCellBillboard, shadow: "none" },
  mine_brace: { ...singleCellBillboard, shadow: "none" },
  waste_boulder: { ...singleCellBillboard, shadow: "none" },
  desert_bloom: { ...singleCellBillboard, shadow: "none" },
  mine_entrance: {
    ...singleCellBillboard,
    width: 2,
    height: 2,
    renderWidth: 64,
    renderHeight: 64,
    depthOffset: 1,
    shadow: "medium",
  },
  wall_regolith: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_sandstone: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  basin_curb: flatSprite,
  hydroponics_floor: flatSprite,
  hydroponics_floor_moss: flatSprite,
  hydroponics_floor_drain: flatSprite,
  wall_greenhouse: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_greenhouse_damaged_1: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  wall_greenhouse_damaged_2: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  shore: flatSprite,
  terrace: flatSprite,
  wall_stone: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  [TileType.FENCE]: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "small",
  },
  fence_horizontal: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "small",
  },
  fence_vertical: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "small",
  },
  [TileType.RUBBLE]: {
    ...singleCellBillboard,
    renderHeight: 28,
    shadow: "small",
  },
  [TileType.DOOR_CLOSED]: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  [TileType.DOOR_OPEN]: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  [TileType.DOOR_LOCKED]: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "none",
  },
  [TileType.STAIRS_DOWN]: flatSprite,
  [TileType.STAIRS_UP]: flatSprite,
  megacorp_entrance: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "medium",
  },
  streetlight: {
    ...singleCellBillboard,
    height: 2,
    renderHeight: 64,
    shadow: "small",
  },
  terminal: {
    ...singleCellBillboard,
    renderHeight: 36,
    shadow: "small",
  },
  crate: {
    ...singleCellBillboard,
    renderHeight: 28,
    shadow: "small",
  },
  barrel: {
    ...singleCellBillboard,
    renderHeight: 30,
    shadow: "small",
  },
  prototype_grass: flatSprite,
  prototype_grass_flowers: flatSprite,
  prototype_dirt: flatSprite,
  prototype_stone: flatSprite,
  prototype_water_shallow: flatSprite,
  prototype_water_deep: flatSprite,
  prototype_cliff_step: flatSprite,
  prototype_cliff_tall: flatSprite,
  prototype_cliff_edge_north: flatSprite,
  prototype_cliff_edge_east: flatSprite,
  prototype_cliff_edge_south: flatSprite,
  prototype_cliff_edge_west: flatSprite,
  prototype_grass_alt: flatSprite,
  prototype_dirt_alt: flatSprite,
  prototype_stone_alt: flatSprite,
  prototype_water_alt: flatSprite,
  prototype_bridge_horizontal: flatSprite,
  prototype_stairs: flatSprite,
  prototype_garden: flatSprite,
  prototype_flowers: {
    ...singleCellBillboard,
    renderHeight: 32,
    shadow: "none",
  },
  prototype_workshop: {
    ...singleCellBillboard,
    width: 3,
    height: 3,
    renderWidth: 96,
    renderHeight: 96,
    depthOffset: 3,
    shadow: "large",
  },
  prototype_cave_mouth: {
    ...singleCellBillboard,
    width: 2,
    height: 2,
    renderWidth: 64,
    renderHeight: 64,
    depthOffset: 1,
    shadow: "medium",
  },
  prototype_tree: {
    ...singleCellBillboard,
    width: 2,
    height: 3,
    renderWidth: 64,
    renderHeight: 96,
    depthOffset: 2,
    shadow: "large",
  },
  player: { ...singleCellBillboard, renderHeight: 40, shadow: "small" },
  player_dead: { ...singleCellBillboard, shadow: "small" },
  player_walk_down_1: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
  player_walk_down_2: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
  player_walk_side_1: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
  player_walk_side_2: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
  player_walk_up_1: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
  player_walk_up_2: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
  bullet: {
    width: 1,
    height: 1,
    renderWidth: 32,
    renderHeight: 32,
    anchorX: 0.5,
    anchorY: 0.5,
    yOffset: 0,
    depthOffset: 0,
    shadow: "none",
  },
  laser_bullet: {
    width: 1,
    height: 1,
    renderWidth: 32,
    renderHeight: 32,
    anchorX: 0.5,
    anchorY: 0.5,
    yOffset: 0,
    depthOffset: 0,
    shadow: "none",
  },
  explosion_1: {
    width: 1,
    height: 1,
    renderWidth: 48,
    renderHeight: 48,
    anchorX: 0.5,
    anchorY: 0.5,
    yOffset: 0,
    depthOffset: 20,
    shadow: "none",
  },
  explosion_2: {
    width: 1,
    height: 1,
    renderWidth: 56,
    renderHeight: 56,
    anchorX: 0.5,
    anchorY: 0.5,
    yOffset: 0,
    depthOffset: 20,
    shadow: "none",
  },
  explosion_3: {
    width: 1,
    height: 1,
    renderWidth: 64,
    renderHeight: 64,
    anchorX: 0.5,
    anchorY: 0.5,
    yOffset: 0,
    depthOffset: 20,
    shadow: "none",
  },

  [MonsterType.TENTACULAR_HORROR]: {
    ...singleCellBillboard,
    width: 2,
    height: 2,
    renderWidth: 64,
    renderHeight: 64,
    shadow: "huge",
  },
  [MonsterType.DREADNAUGHT]: {
    ...singleCellBillboard,
    width: 2,
    height: 2,
    renderWidth: 64,
    renderHeight: 64,
    shadow: "huge",
  },
  tentacular_horror_walk: {
    ...singleCellBillboard,
    width: 2,
    height: 2,
    renderWidth: 64,
    renderHeight: 64,
    shadow: "huge",
  },
  dreadnaught_walk: {
    ...singleCellBillboard,
    width: 2,
    height: 2,
    renderWidth: 64,
    renderHeight: 64,
    shadow: "huge",
  },
  [MonsterType.CYBERCOP]: {
    ...singleCellBillboard,
    renderHeight: 40,
    shadow: "small",
  },
};

export const FLOOR_VARIANTS: SpriteCoordinate[] = [
  SPRITE_COORDS[TileType.FLOOR],
  { x: 8, y: 0 },
  { x: 9, y: 0 },
  SPRITE_COORDS.hydroponics_floor,
];

export const EXPLOSION_FRAMES: SpriteCoordinate[] = [
  SPRITE_COORDS.explosion_1,
  SPRITE_COORDS.explosion_2,
  SPRITE_COORDS.explosion_3,
];

export const PLAYER_WALK_FRAMES: Record<FacingDirection, SpriteCoordinate[]> = {
  down: [SPRITE_COORDS.player_walk_down_1, SPRITE_COORDS.player_walk_down_2],
  up: [SPRITE_COORDS.player_walk_up_1, SPRITE_COORDS.player_walk_up_2],
  left: [SPRITE_COORDS.player_walk_side_2],
  right: [SPRITE_COORDS.player_walk_side_1],
};

export const PLAYER_IDLE_FRAMES: Record<FacingDirection, SpriteCoordinate> = {
  down: SPRITE_COORDS.player_walk_down_1,
  up: SPRITE_COORDS.player_walk_up_1,
  left: SPRITE_COORDS.player_walk_side_2,
  right: SPRITE_COORDS.player_walk_side_1,
};

export const MONSTER_WALK_FRAMES: Record<MonsterType, SpriteCoordinate[]> = {
  [MonsterType.TRI_CORNE]: [SPRITE_COORDS[MonsterType.TRI_CORNE]],
  [MonsterType.MUTANT]: [
    SPRITE_COORDS.mutant_walk_1,
    SPRITE_COORDS.mutant_walk_2,
  ],
  [MonsterType.RAT]: [SPRITE_COORDS.rat_walk_1, SPRITE_COORDS.rat_walk_2],
  [MonsterType.SKULKER]: [SPRITE_COORDS.rat_walk_1, SPRITE_COORDS.rat_walk_2],
  [MonsterType.UTILITY_BOT]: [
    SPRITE_COORDS.utility_bot_walk_1,
    SPRITE_COORDS.utility_bot_walk_2,
  ],
  [MonsterType.GIANT_SPIDER]: [
    SPRITE_COORDS.giant_spider_walk_1,
    SPRITE_COORDS.giant_spider_walk_2,
  ],
  [MonsterType.WILD_DOG]: [
    SPRITE_COORDS.wild_dog_walk_1,
    SPRITE_COORDS.wild_dog_walk_2,
  ],
  [MonsterType.ICKY_LUMP]: [
    SPRITE_COORDS.icky_lump_walk_1,
    SPRITE_COORDS.icky_lump_walk_2,
  ],
  [MonsterType.SNAGGLEPUSS]: [
    SPRITE_COORDS.snagglepuss_walk_1,
    SPRITE_COORDS.snagglepuss_walk_2,
  ],
  [MonsterType.FLUTTERBANG]: [
    SPRITE_COORDS.flutterbang_walk_1,
    SPRITE_COORDS.flutterbang_walk_2,
  ],
  [MonsterType.MOPPET]: [
    SPRITE_COORDS.moppet_walk_1,
    SPRITE_COORDS.moppet_walk_2,
  ],
  [MonsterType.CYBERCOP]: [
    SPRITE_COORDS.cybercop_walk_1,
    SPRITE_COORDS.cybercop_walk_2,
  ],
  [MonsterType.ZYTH]: [SPRITE_COORDS.zyth_walk_1, SPRITE_COORDS.zyth_walk_2],
  [MonsterType.TENTACULAR_HORROR]: [
    SPRITE_COORDS.tentacular_horror_walk_1,
    SPRITE_COORDS.tentacular_horror_walk_2,
  ],
  [MonsterType.TERRORIST_COLLABORATOR]: [
    SPRITE_COORDS.terrorist_collaborator_walk_1,
    SPRITE_COORDS.terrorist_collaborator_walk_2,
  ],
  [MonsterType.DREADNAUGHT]: [
    SPRITE_COORDS.dreadnaught_walk_1,
    SPRITE_COORDS.dreadnaught_walk_2,
  ],
  // Stationary settler — same placeholder cell for both frames.
  [MonsterType.WORKSHOP_BUILDER]: [
    SPRITE_COORDS[MonsterType.WORKSHOP_BUILDER],
    SPRITE_COORDS[MonsterType.WORKSHOP_BUILDER],
  ],
};

export const MONSTER_IDLE_FRAMES: Record<MonsterType, SpriteCoordinate> = {
  [MonsterType.TRI_CORNE]: SPRITE_COORDS[MonsterType.TRI_CORNE],
  [MonsterType.WORKSHOP_BUILDER]: SPRITE_COORDS[MonsterType.WORKSHOP_BUILDER],
  [MonsterType.MUTANT]: SPRITE_COORDS[MonsterType.MUTANT],
  [MonsterType.RAT]: SPRITE_COORDS[MonsterType.RAT],
  [MonsterType.SKULKER]: SPRITE_COORDS[MonsterType.RAT],
  [MonsterType.UTILITY_BOT]: SPRITE_COORDS[MonsterType.UTILITY_BOT],
  [MonsterType.GIANT_SPIDER]: SPRITE_COORDS[MonsterType.GIANT_SPIDER],
  [MonsterType.WILD_DOG]: SPRITE_COORDS[MonsterType.WILD_DOG],
  [MonsterType.ICKY_LUMP]: SPRITE_COORDS[MonsterType.ICKY_LUMP],
  [MonsterType.SNAGGLEPUSS]: SPRITE_COORDS[MonsterType.SNAGGLEPUSS],
  [MonsterType.FLUTTERBANG]: SPRITE_COORDS[MonsterType.FLUTTERBANG],
  [MonsterType.MOPPET]: SPRITE_COORDS[MonsterType.MOPPET],
  [MonsterType.CYBERCOP]: SPRITE_COORDS[MonsterType.CYBERCOP],
  [MonsterType.ZYTH]: SPRITE_COORDS[MonsterType.ZYTH],
  [MonsterType.TENTACULAR_HORROR]: SPRITE_COORDS[MonsterType.TENTACULAR_HORROR],
  [MonsterType.TERRORIST_COLLABORATOR]:
    SPRITE_COORDS[MonsterType.TERRORIST_COLLABORATOR],
  [MonsterType.DREADNAUGHT]: SPRITE_COORDS[MonsterType.DREADNAUGHT],
};

/** Atlas key used for inventory icons, floor drops and worn equipment. */
export function itemSpriteKey(
  type: ItemType,
  rarity: Rarity = "common",
): string {
  return isGear(type) || (rarity !== "common" && isUpgradeableWeapon(type))
    ? `${type}-${rarity}`
    : type;
}

export interface EquipmentSpriteLayer {
  key: string;
  width: number;
  height: number;
  bottom: number;
}

/** Worn sprite layers, positioned relative to the character's feet. */
export function wornEquipmentLayers(player: Player): EquipmentSpriteLayer[] {
  const armor = player.equipment?.armor;
  const helmet = player.equipment?.helmet;
  const layers: EquipmentSpriteLayer[] = [];
  if (armor) {
    layers.push({
      key: itemSpriteKey(armor.type, armor.rarity),
      width: armor.rarity === "legendary" ? 30 : 26,
      height: armor.rarity === "legendary" ? 23 : 20,
      bottom: 9,
    });
  }
  if (helmet) {
    layers.push({
      key: itemSpriteKey(helmet.type, helmet.rarity),
      width: helmet.rarity === "legendary" ? 23 : 19,
      height: helmet.rarity === "legendary" ? 23 : 19,
      bottom: helmet.rarity === "common" ? 28 : 23,
    });
  }
  return layers;
}
