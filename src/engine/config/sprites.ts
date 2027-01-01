/**
 * Sprite sheet layout: where each tile, item and actor sits in sprites.png.
 *
 * Tiles and items use the fixed cells listed here. Anything larger is packed by
 * `tools/gen-spritesheet.mjs`, which records its place in sprite-frames.json.
 */

import PACKED from "../../generated/sprite-frames.json";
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
import { normalizeBlobTransitionMask } from "../systems/terrain/terrain-transition-resolver";

export interface SpriteCoordinate {
  x: number;
  y: number;
}

export interface SpriteFrame {
  /** Size in atlas cells. */
  width: number;
  height: number;
  /** Size on screen, in world pixels. */
  renderWidth: number;
  renderHeight: number;
  anchorX: number;
  anchorY: number;
  depthOffset: number;
  /** Standing art throws its outline across the ground. */
  castsShadow: boolean;
}

export type WallMaterial = WallSet;

export type FacingDirection = "down" | "up" | "left" | "right";

export const SPRITE_SHEET_PATH = "assets/img/sprites.png";
export const SPRITE_SIZE = 32;
/** Height of the projected wall cap above its collision footprint. */
export const WALL_RISE_PX = 21;

/** Packed art as [column, row, columns wide, rows tall]. */
const packed = PACKED as unknown as Readonly<
  Record<string, readonly [number, number, number, number]>
>;

function cellOf(name: string, x: number = 0, y: number = 0): SpriteCoordinate {
  const [column, row] = packed[name];
  return { x: column + x, y: row + y };
}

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

/** Resolve a doorway in the adjoining wall's material and orientation. */
export function doorAutotileCoordinate(
  tile: TileType.DOOR_CLOSED | TileType.DOOR_OPEN | TileType.DOOR_LOCKED,
  material: WallMaterial,
  mask: number,
): SpriteCoordinate {
  const state =
    tile === TileType.DOOR_CLOSED
      ? "closed"
      : tile === TileType.DOOR_OPEN
        ? "open"
        : "locked";
  // Walls to the east or west mean the door is walked through north to south.
  const run = mask & 10 ? "across" : "along";
  return cellOf(`door_${material}_${run}_${state}`);
}

/** Position of each normalized eight-neighbor mask in a 47-tile rim sheet. */
const RIM_INDEX = new Uint8Array(256);
for (let mask = 0, next = 0; mask < 256; mask++)
  if (normalizeBlobTransitionMask(mask) === mask) RIM_INDEX[mask] = next++;

function rimCoordinate(sheet: string, blobMask: number): SpriteCoordinate {
  const index = RIM_INDEX[normalizeBlobTransitionMask(blobMask)];
  return cellOf(sheet, index & 15, index >> 4);
}

/** Resolve the meadow lip around a path from the cached ground mask. */
export function pathRimCoordinate(blobMask: number): SpriteCoordinate {
  return rimCoordinate("path_rims", blobMask);
}

/** Resolve the shoreline from the cached water mask. */
export function shoreCoordinate(blobMask: number): SpriteCoordinate {
  return rimCoordinate("shore_rims", blobMask);
}

/** Resolve the shelf where shallow water drops into deep. */
export function deepRimCoordinate(blobMask: number): SpriteCoordinate {
  return rimCoordinate("deep_rims", blobMask);
}

/** Resolve the visible terrace faces from the cached elevation mask. */
export function terraceCoordinate(
  blobMask: number,
  tall: boolean,
): SpriteCoordinate {
  return { x: cardinalBits(blobMask), y: tall ? 78 : 77 };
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

/** Resolve one of the 16 cardinal-neighbor hole variants. */
export function holeAutotileCoordinate(mask: number): SpriteCoordinate {
  return { x: mask & 15, y: HOLE_AUTOTILE_ROW };
}

// ---------- ground ----------

/** Paintings that repeat over several tiles, so the grid does not show. */
type Patch =
  | "meadow"
  | "sand"
  | "road"
  | "shallow"
  | "deep"
  | "cave"
  | "moss"
  | "mine"
  | "waste";

const PATCH_CELLS: ReadonlyMap<Patch, readonly SpriteCoordinate[]> = new Map(
  (
    [
      "meadow",
      "sand",
      "road",
      "shallow",
      "deep",
      "cave",
      "moss",
      "mine",
      "waste",
    ] as const
  ).map((patch) => {
    const size = packed[`ground_${patch}`][2];
    return [
      patch,
      Array.from({ length: size * size }, (_, i) =>
        cellOf(`ground_${patch}`, i % size, Math.floor(i / size)),
      ),
    ];
  }),
);

/** A ground key is a patch, or a few whole tiles, under an optional decal. */
interface GroundArt {
  readonly patch?: Patch;
  readonly tiles?: readonly SpriteCoordinate[];
  readonly decal?: SpriteCoordinate;
}

const decal = (patch: Patch, name: string): GroundArt => ({
  patch,
  decal: cellOf(name),
});
const PAVING: GroundArt = {
  tiles: [0, 0, 1, 0, 2].map((x) => ({ x, y: 4 })),
};

const GROUND_ART: Readonly<Record<string, GroundArt>> = {
  [TileType.GRASS]: { patch: "meadow" },
  grass_flowers: decal("meadow", "petals"),
  [TileType.WEEDS]: decal("meadow", "weeds"),
  weeds_few: decal("meadow", "weeds_few"),
  weeds_dense: decal("meadow", "weeds_dense"),
  [TileType.PARK_PATH]: { patch: "sand" },
  [TileType.ASPHALT]: { patch: "road" },
  asphalt_cracked: decal("road", "road_crack"),
  [TileType.SIDEWALK]: PAVING,
  sidewalk_cracked: { ...PAVING, decal: cellOf("road_crack") },
  dirt: { patch: "sand" },
  stone: { tiles: [3, 3, 4, 5].map((x) => ({ x, y: 4 })) },
  [TileType.WATER_SHALLOW]: { patch: "shallow" },
  [TileType.WATER_DEEP]: { patch: "deep" },
  [TileType.WATER_RIVER]: { patch: "shallow" },
  cave_floor: { patch: "cave" },
  cave_pebbles: decal("cave", "pebbles"),
  cave_flagstone: decal("cave", "flagstones"),
  cave_moss: { patch: "moss" },
  cave_moss_lush: decal("moss", "pebbles"),
  mine_floor: { patch: "mine" },
  mine_floor_grit: decal("mine", "mine_grit"),
  mine_floor_seam: decal("mine", "ore_seam"),
  mine_floor_stone: decal("mine", "mine_slabs"),
  waste_ground: { patch: "waste" },
  waste_ground_cracked: decal("waste", "waste_cracks"),
  waste_ground_ripple: decal("waste", "waste_ripple"),
  waste_scrub: decal("waste", "scrub"),
  waste_scrub_dense: decal("waste", "scrub_dense"),
  waste_road: { patch: "road" },
  waste_road_cracked: decal("road", "road_crack"),
};

/** The ground cell for a map position. Keys without patch art use one cell. */
export function groundCoordinate(
  key: string | number,
  mapX: number,
  mapY: number,
): SpriteCoordinate | undefined {
  const art = GROUND_ART[key];
  if (art?.patch) {
    const cells = PATCH_CELLS.get(art.patch)!;
    const last = cells.length === 64 ? 7 : 3;
    return cells[(mapY & last) * (last + 1) + (mapX & last)];
  }
  if (art?.tiles) return art.tiles[(mapX * 7 + mapY * 3) % art.tiles.length];
  return SPRITE_COORDS[key];
}

/** Transparent detail drawn over the ground, such as weeds or cracks. */
export function groundDecal(
  key: string | number,
): SpriteCoordinate | undefined {
  return GROUND_ART[key]?.decal;
}

// ---------- named cells ----------

/** Packed art that keeps its own name as the sprite key. */
const PACKED_COORDS = Object.fromEntries(
  Object.keys(packed).map((name) => [name, cellOf(name)]),
);

export const SPRITE_COORDS: Record<string, SpriteCoordinate> = {
  ...PACKED_COORDS,

  // Tiles
  [TileType.WALL]: { x: 0, y: 18 },
  [TileType.FLOOR]: { x: 1, y: 0 },
  [TileType.STAIRS_UP]: { x: 4, y: 0 },
  [TileType.STAIRS_DOWN]: { x: 5, y: 0 },
  [TileType.HOLE]: { x: 14, y: 0 },
  hole: { x: 14, y: 0 },
  floor_damaged: { x: 13, y: 0 },
  [TileType.HOLOWALL]: { x: 7, y: 6 },
  workshop_floor: cellOf("floorboards"),
  bridge: cellOf("boardwalk"),

  // Farming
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

  // Items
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
  ...Object.fromEntries(
    RARITIES.flatMap((rarity, index) => [
      [`${ItemType.MACROMETAL_JACKET}-${rarity}`, { x: index, y: 101 }],
      [
        `${ItemType.TRI_CORNE_HAT}-${rarity}`,
        { x: RARITIES.length + index, y: 101 },
      ],
    ]),
  ),
  [ItemType.TRI_CORNE_HAT]: { x: 3, y: 101 },
  [ItemType.GARDEN_CHOWDER]: cellOf("chowder"),
  [ItemType.WATER]: cellOf("ground_shallow"),

  // Scenery drawn under a tile's own key
  [TileType.TREE]: cellOf("tree"),
  [TileType.LIGHT]: cellOf("lamp"),
  [TileType.RUBBLE]: cellOf("rockpile"),
  crafting_bench: cellOf("bench"),

  // Actors
  player: cellOf("player_down_0"),
  [MonsterType.TRI_CORNE]: cellOf("tri-corne"),
  [MonsterType.UTILITY_BOT]: cellOf("toaster"),
  [MonsterType.WORKSHOP_BUILDER]: cellOf("marda"),
};

// ---------- frames ----------

const FLAT: SpriteFrame = {
  width: 1,
  height: 1,
  renderWidth: 32,
  renderHeight: 32,
  anchorX: 0,
  anchorY: 0,
  depthOffset: 0,
  castsShadow: false,
};

/** Art that stands on its bottom edge, centered on the tile. */
const standing = (
  width: number = 1,
  height: number = 1,
  castsShadow: boolean = true,
): SpriteFrame => ({
  width,
  height,
  renderWidth: width * SPRITE_SIZE,
  renderHeight: height * SPRITE_SIZE,
  anchorX: 0.5,
  anchorY: 1,
  depthOffset: 0,
  castsShadow,
});

const standingLike = (name: string, castsShadow: boolean = true) =>
  standing(packed[name][2], packed[name][3], castsShadow);

/** Centered on a point, for things in the air. */
const floating = (width: number = 1, depthOffset: number = 0): SpriteFrame => ({
  ...standing(width, width, false),
  anchorY: 0.5,
  depthOffset,
});

/** Hung on a wall face, or too low to throw a shadow. */
const UNLIT = [
  "wall_lamp",
  "wall_vent",
  "wall_crystal",
  "grow_lamp",
  "mine_lamp",
  "mine_brace",
  "grass_blades",
  "weeds_blades",
];
const WALL_FRAME = standing(1, 2, false);

/** Frames for upright art. Any other key is flat ground. */
export const SPRITE_FRAMES: Readonly<Record<string, SpriteFrame>> = {
  ...Object.fromEntries(
    Object.keys(packed)
      .filter((name) => !/^(ground|door)_|_rims$/.test(name))
      .map((name) => [name, standingLike(name, !UNLIT.includes(name))]),
  ),
  ...Object.fromEntries(
    [
      TileType.WALL,
      "wall_wood",
      "wall_stone",
      "wall_greenhouse",
      "wall_regolith",
      "wall_sandstone",
      TileType.DOOR_CLOSED,
      TileType.DOOR_OPEN,
      TileType.DOOR_LOCKED,
    ].map((key) => [key, WALL_FRAME]),
  ),
  ...Object.fromEntries(
    [
      ...Object.values(ItemType),
      ...Object.keys(SPRITE_COORDS).filter((key) =>
        /^farm_(corn|potato)_|-(common|epic|legendary)$/.test(key),
      ),
    ].map((key) => [key, standing()]),
  ),
  ...Object.fromEntries(
    Object.values(MonsterType)
      .filter((type) => packed[type])
      .map((type) => [type, standingLike(type)]),
  ),
  [TileType.FENCE]: standing(1, 2),
  [TileType.HOLOWALL]: standing(1, 1, false),
  [TileType.TREE]: { ...standingLike("tree"), depthOffset: 2 },
  tree_ember: { ...standingLike("tree_ember"), depthOffset: 2 },
  boathouse: { ...standingLike("boathouse"), depthOffset: 3 },
  cave_mouth: { ...standingLike("cave_mouth"), depthOffset: 1 },
  mine_entrance: { ...standingLike("mine_entrance"), depthOffset: 1 },
  [TileType.LIGHT]: standingLike("lamp"),
  [TileType.RUBBLE]: standingLike("rockpile"),
  crafting_bench: standingLike("bench"),
  player: standingLike("player_down_0"),
  [MonsterType.UTILITY_BOT]: standingLike("toaster"),
  [MonsterType.WORKSHOP_BUILDER]: standingLike("marda"),
  land_mine_active: standing(),
  bullet: floating(),
  laser_bullet: floating(),
  explosion_1: floating(2, 20),
  explosion_2: floating(2, 20),
  explosion_3: floating(2, 20),
};

/** Frame for a key. Anything not listed is one flat cell of ground. */
export function spriteFrame(key: string | number): SpriteFrame {
  return SPRITE_FRAMES[key] ?? FLAT;
}

export const FLOOR_VARIANTS: SpriteCoordinate[] = [
  SPRITE_COORDS[TileType.FLOOR],
  { x: 8, y: 0 },
  { x: 9, y: 0 },
  SPRITE_COORDS.hydroponics_floor,
];

export const EXPLOSION_FRAME_COUNT = 3;

/** Walk pose 0 stands still; 1 and 2 are the two steps. */
export function playerSpriteKey(
  facing: FacingDirection,
  pose: 0 | 1 | 2,
): string {
  return `player_${facing}_${pose}`;
}

/** Art that faces the camera head-on and never mirrors. */
const FRONT_FACING: ReadonlySet<string> = new Set([
  MonsterType.MUTANT,
  MonsterType.GIANT_SPIDER,
  MonsterType.ICKY_LUMP,
  MonsterType.FLUTTERBANG,
  MonsterType.CYBERCOP,
  MonsterType.ZYTH,
  MonsterType.DREADNAUGHT,
  MonsterType.TENTACULAR_HORROR,
  MonsterType.WORKSHOP_BUILDER,
]);

/** Side-on creatures mirror to face where they are going. */
export function monsterFacesSideways(type: MonsterType): boolean {
  return !FRONT_FACING.has(type);
}

/** The drawing for a creature. Settlers of one type are told apart by role. */
export function monsterSpriteKey(
  type: MonsterType,
  pose: 0 | 1 | 2,
  socialId?: string,
): string {
  const base =
    type === MonsterType.WORKSHOP_BUILDER
      ? socialId === "settler.park-builder"
        ? "bram"
        : "marda"
      : type === MonsterType.UTILITY_BOT
        ? "toaster"
        : type;
  if (pose === 0) return base;
  const step = `${base}_${pose}`;
  return packed[step] ? step : base;
}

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
      width: armor.rarity === "legendary" ? 28 : 26,
      height: armor.rarity === "legendary" ? 20 : 19,
      bottom: 7,
    });
  }
  if (helmet) {
    layers.push({
      key: itemSpriteKey(helmet.type, helmet.rarity),
      width: helmet.rarity === "legendary" ? 23 : 19,
      height: helmet.rarity === "legendary" ? 23 : 19,
      bottom: helmet.rarity === "common" ? 34 : 32,
    });
  }
  return layers;
}
