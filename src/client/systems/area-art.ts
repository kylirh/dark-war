/** Which sprites dress each themed area. Presentation only. */

import { GroundType } from "../../engine/core/world-semantics";
import { mixWorldVisualHash } from "../../engine/systems/terrain/world-visual-resolver";
import { GameState, TileType, WallSet } from "../../engine/types";

interface Glow {
  readonly color: string;
  readonly scale: number;
}

interface Decoration {
  readonly key: string;
  readonly glow?: Glow;
}

/** Sprites with their share of cells, out of `GROUND_ROLLS`. */
type Variants = readonly (readonly [key: string, share: number])[];

interface AreaArt {
  /** Floor drawn under doors, stairs and holes. */
  readonly floor: string;
  /** Occasional alternatives. Anything not listed falls back to `floor`. */
  readonly ground: Partial<Record<GroundType, Variants>>;
  /** Draw rails over road cells. */
  readonly rails?: boolean;
  readonly flowers?: Decoration;
  readonly rubble?: string;
  /** Fittings on exposed wall faces, with their share out of `WALL_ROLLS`. */
  readonly fittings: readonly (Decoration & { readonly share: number })[];
}

const GROUND_ROLLS = 23;
const WALL_ROLLS = 11;

const GREENHOUSE: AreaArt = {
  floor: "hydroponics_floor",
  ground: {
    [GroundType.FLOOR]: [
      ["hydroponics_floor_drain", 1],
      ["hydroponics_floor_moss", 1],
    ],
    [GroundType.GRASS]: [[String(TileType.GRASS), GROUND_ROLLS]],
    [GroundType.WEEDS]: [[String(TileType.WEEDS), GROUND_ROLLS]],
    [GroundType.DIRT]: [["dirt", GROUND_ROLLS]],
  },
  // Grow lamps are frequent and violet, the deck's signature light.
  fittings: [
    {
      key: "grow_lamp",
      share: 3,
      glow: { color: "rgba(214, 140, 255, 0.3)", scale: 1 },
    },
  ],
};

const CAVE: AreaArt = {
  floor: "cave_floor",
  ground: {
    [GroundType.FLOOR]: [["cave_pebbles", 2]],
    [GroundType.STONE]: [["cave_flagstone", GROUND_ROLLS]],
    [GroundType.GRASS]: [
      ["cave_moss_lush", 7],
      ["cave_moss", GROUND_ROLLS],
    ],
    [GroundType.WEEDS]: [["cave_moss_lush", GROUND_ROLLS]],
  },
  flowers: {
    key: "glowcaps",
    glow: { color: "rgba(116, 240, 214, 0.3)", scale: 0.9 },
  },
  rubble: "stalagmite",
  fittings: [
    {
      key: "wall_crystal",
      share: 1,
      glow: { color: "rgba(176, 150, 255, 0.28)", scale: 0.8 },
    },
  ],
};

const MINE: AreaArt = {
  floor: "mine_floor",
  ground: {
    [GroundType.FLOOR]: [["mine_floor_grit", 4]],
    [GroundType.DIRT]: [["mine_floor_seam", GROUND_ROLLS]],
    [GroundType.STONE]: [["mine_floor_stone", GROUND_ROLLS]],
  },
  rails: true,
  rubble: "mine_ore",
  fittings: [
    {
      key: "mine_lamp",
      share: 2,
      glow: { color: "rgba(255, 196, 104, 0.32)", scale: 1 },
    },
    { key: "mine_brace", share: 3 },
  ],
};

const WASTELAND: AreaArt = {
  floor: "waste_ground",
  ground: {
    [GroundType.FLOOR]: [
      ["waste_ground_cracked", 3],
      ["waste_ground_ripple", 3],
    ],
    [GroundType.DIRT]: [["dirt", GROUND_ROLLS]],
    [GroundType.GRASS]: [[String(TileType.GRASS), GROUND_ROLLS]],
    [GroundType.WEEDS]: [
      ["waste_scrub_dense", 6],
      ["waste_scrub", GROUND_ROLLS],
    ],
    [GroundType.ASPHALT]: [
      ["waste_road_cracked", 4],
      ["waste_road", GROUND_ROLLS],
    ],
  },
  flowers: { key: "desert_bloom" },
  rubble: "boulder",
  fittings: [],
};

const AREA_ART: Partial<Record<WallSet, AreaArt>> = {
  greenhouse: GREENHOUSE,
  stone: CAVE,
  regolith: MINE,
  sandstone: WASTELAND,
};

/** Wall fittings that glow from the face, not from the middle of the sprite. */
export const WALL_LIGHTS: ReadonlySet<string | number> = new Set([
  "wall_lamp",
  "grow_lamp",
  "mine_lamp",
  "wall_crystal",
]);

/** Open tiles whose look comes from the area, not from the surface. */
export const AREA_GROUND_TILES: ReadonlySet<TileType> = new Set([
  TileType.FLOOR,
  TileType.GRASS,
  TileType.WEEDS,
  TileType.ASPHALT,
]);

export function areaArtFor(wallSet: WallSet): AreaArt | undefined {
  return AREA_ART[wallSet];
}

export function areaGroundKey(
  art: AreaArt,
  ground: GroundType,
  coordinateHash: number,
): string {
  let roll = mixWorldVisualHash(coordinateHash, 29) % GROUND_ROLLS;
  for (const [key, share] of art.ground[ground] ?? []) {
    roll -= share;
    if (roll < 0) return key;
  }
  return art.floor;
}

/** The fitting on one exposed wall face, if it has one. */
export function wallFittingFor(
  state: Pick<GameState, "wallSet" | "worldSpaceId">,
  hash: number,
): Decoration | undefined {
  let roll = hash % WALL_ROLLS;
  const art = areaArtFor(state.wallSet);
  if (art) {
    for (const fitting of art.fittings) {
      roll -= fitting.share;
      if (roll < 0) return fitting;
    }
    return undefined;
  }
  if (state.worldSpaceId !== "megacorp") return undefined;
  if (roll === 0)
    return {
      key: "wall_lamp",
      glow: { color: "rgba(255, 193, 107, 0.22)", scale: 0.86 },
    };
  return roll === 1 ? { key: "wall_vent" } : undefined;
}

/** A cave mouth on the moon is the head of the mine. */
export function caveMouthKey(state: Pick<GameState, "worldSpaceId">): string {
  return state.worldSpaceId === "xennon" ? "mine_entrance" : "cave_mouth";
}

const pick = (keys: readonly string[], hash: number, salt: number): string =>
  keys[mixWorldVisualHash(hash, salt) % keys.length];

/** One tree in four has turned to ember. */
export function treeKey(hash: number): string {
  return pick(["tree", "tree", "tree", "tree_ember"], hash, 51);
}

/** Blocked cells hold whatever that kind of place leaves lying around. */
export function rubbleKey(
  state: Pick<GameState, "wallSet" | "worldSpaceId">,
  hash: number,
): string {
  const art = areaArtFor(state.wallSet);
  if (art?.rubble) return art.rubble;
  if (state.worldSpaceId === "megacorp")
    return pick(["cabinet", "copier", "cooler", "fern", "desk"], hash, 53);
  return pick(["rockpile", "rockpile", "tv", "washer", "tyres"], hash, 55);
}

/** Dresser drawers make the best raised beds. */
export function gardenKey(hash: number): string {
  return pick(
    ["drawer", "drawer_mint", "drawer_pink", "drawer_violet"],
    hash,
    57,
  );
}

export function flowerKey(hash: number): string {
  return pick(["teapotflower", "teapotflower", "tubplanter"], hash, 59);
}

/** Stored goods travel in luggage. */
export const CRATE_KEY = "suitcases";

/** Ground tint for worlds that borrow the settlement's surfaces. */
export function worldGroundTint(
  worldSpaceId: GameState["worldSpaceId"],
  ground: GroundType,
): number | undefined {
  if (worldSpaceId === "jenivice") {
    if (ground === GroundType.STONE) return 0xb9d8ff;
    if (ground === GroundType.DIRT) return 0xffcc94;
    if (ground === GroundType.GRASS) return 0xc9b8ff;
  }
  if (worldSpaceId === "xennon" && ground !== GroundType.SIDEWALK)
    return 0xd2c6ee;
  return undefined;
}
