import { ItemType, MonsterType, WallSet } from "../types";

/**
 * Data-driven MegaCorp floor themes. A theme picks the layout generator, the
 * wall and floor art, and how the shared spawn tables are bent, so a floor is
 * recognizable by its shape, colors, residents and salvage. Add a theme here,
 * then teach `generateDungeon` its layout.
 */

export type FacilityFloorId = "offices" | "hydroponics";

export interface FacilityFloorLoot {
  readonly type: ItemType;
  /** Populated floor tiles per drop, matching the shared item densities. */
  readonly tilesPerDrop: number;
  readonly amount?: number;
}

export interface FacilityFloorDef {
  readonly id: FacilityFloorId;
  /** First depth that uses this theme. The deepest match wins. */
  readonly minDepth: number;
  /** Fixed art, or undefined to let the generator roll per level. */
  readonly wallSet?: WallSet;
  readonly floorVariant?: number;
  /** Share of open floor that counts toward spawns. Open plans need less. */
  readonly spawnDensity: number;
  /** Multiplies pooled monster weights. Unlisted monsters keep theirs. */
  readonly monsterWeights: Partial<Record<MonsterType, number>>;
  /** Utility bots guaranteed on the floor, beyond the usual coin flip. */
  readonly caretakerBots: number;
  /** Salvage added to the shared item table. */
  readonly loot: readonly FacilityFloorLoot[];
  /** Story line shown when a player arrives, after the level number. */
  readonly arrival?: string;
}

const OFFICES: FacilityFloorDef = {
  id: "offices",
  minDepth: 1,
  spawnDensity: 1,
  monsterWeights: {},
  caretakerBots: 0,
  loot: [],
};

const HYDROPONICS: FacilityFloorDef = {
  id: "hydroponics",
  minDepth: 4,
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

/** Ordered shallow to deep. */
export const FACILITY_FLOOR_DEFS: readonly FacilityFloorDef[] = [
  OFFICES,
  HYDROPONICS,
];

/** The theme for a MegaCorp depth, stable across seeds and visit order. */
export function facilityFloorForDepth(depth: number): FacilityFloorDef {
  let match = OFFICES;
  for (const def of FACILITY_FLOOR_DEFS) {
    if (depth >= def.minDepth) match = def;
  }
  return match;
}
