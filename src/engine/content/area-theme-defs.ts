import { ItemType, MonsterType, WallSet } from "../types";

/**
 * Data-driven area themes. A theme picks the layout generator, the wall and
 * floor art, and how the shared spawn tables are bent, so an area is
 * recognizable by its shape, colors, residents and salvage. Add a theme here,
 * then teach `generateDungeon` its layout.
 */

/** A place with its own family of levels. New biomes start with a region. */
export type AreaRegion = "megacorp" | "park-cave" | "xennon-mine" | "wasteland";

export type AreaThemeId =
  | "offices"
  | "hydroponics"
  | "park-cave"
  | "xennon-mine"
  | "wasteland";

export interface AreaLoot {
  readonly type: ItemType;
  /** Populated floor tiles per drop, matching the shared item densities. */
  readonly tilesPerDrop: number;
  readonly amount?: number;
}

export interface AreaThemeDef {
  readonly id: AreaThemeId;
  readonly region: AreaRegion;
  /** First level of the region that uses this theme. The deepest match wins. */
  readonly minLevel: number;
  /** Fixed art, or undefined to let the generator roll per level. */
  readonly wallSet?: WallSet;
  readonly floorVariant?: number;
  /** Share of open floor that counts toward spawns. Open plans need less. */
  readonly spawnDensity: number;
  /** Multiplies pooled monster weights. Unlisted monsters keep theirs. */
  readonly monsterWeights: Partial<Record<MonsterType, number>>;
  /** Utility bots guaranteed on the level, beyond the usual coin flip. */
  readonly caretakerBots: number;
  /** Whether keycards, vending machines and other MegaCorp stock turn up. */
  readonly facilityStock: boolean;
  /** Salvage added to the shared item table. */
  readonly loot: readonly AreaLoot[];
  /** Story line shown when a player first reaches the theme. */
  readonly arrival?: string;
}

const OFFICES: AreaThemeDef = {
  id: "offices",
  region: "megacorp",
  minLevel: 1,
  spawnDensity: 1,
  monsterWeights: {},
  caretakerBots: 0,
  facilityStock: true,
  loot: [],
};

const HYDROPONICS: AreaThemeDef = {
  id: "hydroponics",
  region: "megacorp",
  minLevel: 4,
  wallSet: "greenhouse",
  floorVariant: 3,
  spawnDensity: 0.4,
  // Damp, lit and overgrown: things that like gardens moved in, and the
  // security staff mostly did not follow.
  monsterWeights: {
    [MonsterType.ICKY_LUMP]: 2,
    [MonsterType.MOPPET]: 3,
    [MonsterType.FLUTTERBANG]: 1.5,
    [MonsterType.GIANT_SPIDER]: 1.5,
    [MonsterType.MUTANT]: 0.6,
    [MonsterType.SKULKER]: 0.5,
    [MonsterType.CYBERCOP]: 0.5,
  },
  caretakerBots: 2,
  facilityStock: true,
  loot: [
    { type: ItemType.CORN, tilesPerDrop: 700 },
    { type: ItemType.POTATO, tilesPerDrop: 900 },
    { type: ItemType.CORN_SEED, tilesPerDrop: 500, amount: 3 },
    { type: ItemType.POTATO_SEED, tilesPerDrop: 500, amount: 3 },
    { type: ItemType.WATERING_CAN, tilesPerDrop: 3500 },
    { type: ItemType.HOE, tilesPerDrop: 3500 },
  ],
  arrival:
    "Warm, green air drifts up. MegaCorp's hydroponics deck is still growing.",
};

const PARK_CAVE: AreaThemeDef = {
  id: "park-cave",
  region: "park-cave",
  minLevel: 1,
  wallSet: "stone",
  floorVariant: 0,
  spawnDensity: 0.5,
  // Burrowers and scavengers. Nobody down here ever worked for MegaCorp.
  monsterWeights: {
    [MonsterType.GIANT_SPIDER]: 2,
    [MonsterType.ICKY_LUMP]: 1.5,
    [MonsterType.RAT]: 1.5,
    [MonsterType.WILD_DOG]: 0.5,
    [MonsterType.MUTANT]: 0,
    [MonsterType.SKULKER]: 0,
  },
  caretakerBots: 0,
  facilityStock: false,
  loot: [
    { type: ItemType.ROCK, tilesPerDrop: 400, amount: 3 },
    { type: ItemType.BONE, tilesPerDrop: 700 },
    { type: ItemType.POTATO, tilesPerDrop: 900 },
    { type: ItemType.POTATO_SEED, tilesPerDrop: 800, amount: 2 },
  ],
  arrival: "The tunnel opens into a cavern lit by pools and glowcaps.",
};

const XENNON_MINE: AreaThemeDef = {
  id: "xennon-mine",
  region: "xennon-mine",
  minLevel: 1,
  wallSet: "regolith",
  floorVariant: 0,
  spawnDensity: 0.5,
  // Machines still keep the shift. Earth's animals never made the trip.
  monsterWeights: {
    [MonsterType.ZYTH]: 3,
    [MonsterType.FLUTTERBANG]: 1.5,
    [MonsterType.SNAGGLEPUSS]: 0.5,
    [MonsterType.CYBERCOP]: 0.5,
    [MonsterType.MUTANT]: 0,
    [MonsterType.WILD_DOG]: 0,
    [MonsterType.RAT]: 0,
    [MonsterType.GIANT_SPIDER]: 0,
  },
  caretakerBots: 2,
  facilityStock: false,
  loot: [
    { type: ItemType.METAL_SCRAPS, tilesPerDrop: 300, amount: 2 },
    { type: ItemType.ROCK, tilesPerDrop: 350, amount: 4 },
    { type: ItemType.PICKAXE, tilesPerDrop: 1200 },
    { type: ItemType.POWERCELL, tilesPerDrop: 1500 },
  ],
  arrival: "Work lamps flicker on along the ore rails. The mine is still warm.",
};

const WASTELAND: AreaThemeDef = {
  id: "wasteland",
  region: "wasteland",
  minLevel: 1,
  wallSet: "sandstone",
  floorVariant: 0,
  spawnDensity: 0.25,
  monsterWeights: {
    [MonsterType.WILD_DOG]: 3,
    [MonsterType.SNAGGLEPUSS]: 2,
    [MonsterType.MUTANT]: 0.5,
    [MonsterType.SKULKER]: 0.5,
    [MonsterType.MOPPET]: 0.5,
    [MonsterType.ICKY_LUMP]: 0,
  },
  caretakerBots: 0,
  facilityStock: false,
  loot: [
    { type: ItemType.METAL_SCRAPS, tilesPerDrop: 450, amount: 2 },
    { type: ItemType.TRASH, tilesPerDrop: 500 },
    { type: ItemType.BONE, tilesPerDrop: 600 },
    { type: ItemType.CORN_SEED, tilesPerDrop: 700, amount: 3 },
    { type: ItemType.WATERING_CAN, tilesPerDrop: 1500 },
  ],
  arrival:
    "Warm wind, red mesas and a cracked road. Somebody has been watering the oasis.",
};

/** Ordered shallow to deep within each region. */
export const AREA_THEME_DEFS: readonly AreaThemeDef[] = [
  OFFICES,
  HYDROPONICS,
  PARK_CAVE,
  XENNON_MINE,
  WASTELAND,
];

/** The theme for a region's level, stable across seeds and visit order. */
export function areaThemeFor(region: AreaRegion, level: number): AreaThemeDef {
  let match = AREA_THEME_DEFS.find((def) => def.region === region);
  if (!match) throw new Error(`Region has no theme: ${region}`);
  for (const def of AREA_THEME_DEFS) {
    if (def.region === region && level >= def.minLevel) match = def;
  }
  return match;
}
