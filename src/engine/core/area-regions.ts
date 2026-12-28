/** Addresses, order and danger of the themed levels outside MegaCorp. */

import type { AreaRegion } from "../content/area-theme-defs";
import { RandomNumberGenerator } from "../utils/rng";
import { WorldAddress, worldAddressKey } from "./world-space";

/** Themed levels share one size, so any hole above them lands in bounds. */
export const AREA_WIDTH = 96;
export const AREA_HEIGHT = 72;
/** Shortest walk, in tiles, between the two stairs of a level. */
const STAIR_SPACING = 36;
const STAIR_MARGIN = 7;

export interface AreaLevel {
  readonly address: WorldAddress;
  readonly region: AreaRegion;
  /** One-based position in the region. */
  readonly level: number;
  /** Danger on the same scale as MegaCorp floors. */
  readonly depth: number;
  readonly name: string;
}

export const PARK_GROTTO_ADDRESS: WorldAddress = {
  spaceId: "caves",
  planeId: "park-grotto",
};
export const DEEP_GROTTO_ADDRESS: WorldAddress = {
  spaceId: "caves",
  planeId: "deep-grotto",
};
export const XENNON_SURFACE_ADDRESS: WorldAddress = {
  spaceId: "xennon",
  planeId: "surface",
};
export const UPPER_MINE_ADDRESS: WorldAddress = {
  spaceId: "xennon-mine",
  planeId: "upper-gallery",
};
export const LOWER_MINE_ADDRESS: WorldAddress = {
  spaceId: "xennon-mine",
  planeId: "lower-gallery",
};
export const WASTELAND_ADDRESS: WorldAddress = {
  spaceId: "wasteland",
  planeId: "red-flats",
};

export const AREA_LEVELS: readonly AreaLevel[] = [
  {
    address: DEEP_GROTTO_ADDRESS,
    region: "park-cave",
    level: 1,
    depth: 2,
    name: "Deep Grotto",
  },
  {
    address: UPPER_MINE_ADDRESS,
    region: "xennon-mine",
    level: 1,
    depth: 3,
    name: "Xennon Mine, Upper Gallery",
  },
  {
    address: LOWER_MINE_ADDRESS,
    region: "xennon-mine",
    level: 2,
    depth: 4,
    name: "Xennon Mine, Lower Gallery",
  },
  {
    address: WASTELAND_ADDRESS,
    region: "wasteland",
    level: 1,
    depth: 3,
    name: "Red Flats",
  },
];

const LEVELS_BY_KEY = new Map(
  AREA_LEVELS.map((level) => [worldAddressKey(level.address), level]),
);

/** Where a broken floor leads. `null` is bedrock, which never breaks. */
const BELOW = new Map<string, WorldAddress | null>([
  [worldAddressKey(PARK_GROTTO_ADDRESS), DEEP_GROTTO_ADDRESS],
  [worldAddressKey(DEEP_GROTTO_ADDRESS), null],
  [worldAddressKey(XENNON_SURFACE_ADDRESS), UPPER_MINE_ADDRESS],
  [worldAddressKey(UPPER_MINE_ADDRESS), LOWER_MINE_ADDRESS],
  [worldAddressKey(LOWER_MINE_ADDRESS), null],
  [worldAddressKey(WASTELAND_ADDRESS), null],
]);

export function areaLevelFor(address: WorldAddress): AreaLevel | undefined {
  return LEVELS_BY_KEY.get(worldAddressKey(address));
}

/** The plane under an address, `null` over bedrock, `undefined` if unlisted. */
export function planeBelow(
  address: WorldAddress,
): WorldAddress | null | undefined {
  return BELOW.get(worldAddressKey(address));
}

/** Stable per-region seed, so visit order never changes a level. */
export function areaSeed(
  worldSeed: number,
  region: AreaRegion,
  level: number,
): number {
  let hash = 0x811c9dc5;
  for (const char of `${region}:${level}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  return (worldSeed ^ hash) >>> 0;
}

/** Seeded way down from a level, kept well away from its way up. */
export function areaStairsDown(
  worldSeed: number,
  region: AreaRegion,
  level: number,
  stairsUp: readonly [number, number],
): [number, number] {
  const rng = new RandomNumberGenerator(
    areaSeed(worldSeed, region, level) ^ 0x57a125,
  );
  let best: [number, number] = [STAIR_MARGIN, STAIR_MARGIN];
  let bestDistance = -1;
  for (let attempt = 0; attempt < 24; attempt++) {
    const x = STAIR_MARGIN + rng.int(AREA_WIDTH - STAIR_MARGIN * 2);
    const y = STAIR_MARGIN + rng.int(AREA_HEIGHT - STAIR_MARGIN * 2);
    const distance = Math.abs(x - stairsUp[0]) + Math.abs(y - stairsUp[1]);
    if (distance >= STAIR_SPACING) return [x, y];
    if (distance > bestDistance) {
      best = [x, y];
      bestDistance = distance;
    }
  }
  return best;
}
