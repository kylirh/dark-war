/** Builds a themed level outside MegaCorp from its address and the world seed. */

import { areaThemeFor, type AreaThemeDef } from "../content/area-theme-defs";
import { Entity, TileType } from "../types";
import { RandomNumberGenerator } from "../utils/rng";
import {
  AREA_HEIGHT,
  AREA_WIDTH,
  type AreaLevel,
  areaSeed,
  areaStairsDown,
  DEEP_GROTTO_ADDRESS,
  LOWER_MINE_ADDRESS,
  PARK_GROTTO_ADDRESS,
  UPPER_MINE_ADDRESS,
  WASTELAND_ADDRESS,
  XENNON_SURFACE_ADDRESS,
} from "./area-regions";
import { generateDungeon } from "./dungeon-generator";
import { XENNON_MINE_ENTRANCE } from "./flight-destination-worlds";
import { spawnPrefabMarkers } from "./prefab-spawns";
import { semanticPrefab, stampSemanticPrefab } from "./semantic-prefab";
import {
  type AuthoredWorldPlaneData,
  GROTTO_TUNNEL,
} from "./world-space-content";
import { createWorldPlaneFromTiles } from "./world-semantics";
import {
  WorldAddress,
  worldAddressKey,
  WorldPortal,
  WorldPortalDestination,
} from "./world-space";

export interface AreaLevelData extends AuthoredWorldPlaneData {
  readonly theme: AreaThemeDef;
  readonly entities: Entity[];
  /** Seeded for this level's residents and salvage. */
  readonly spawnRng: RandomNumberGenerator;
}

interface AreaLink {
  /** Shared by both sides, so stairs line up between planes. */
  readonly up: (worldSeed: number) => [number, number];
  readonly parent: WorldPortalDestination;
  readonly next?: WorldAddress;
}

const at = (
  address: WorldAddress,
  [x, y]: readonly [number, number],
): WorldPortalDestination => ({ ...address, entry: "start", x, y });

const deepExit = (seed: number): [number, number] =>
  areaStairsDown(seed, "park-cave", 1, GROTTO_TUNNEL);
const mineShaft = (seed: number): [number, number] =>
  areaStairsDown(seed, "xennon-mine", 1, XENNON_MINE_ENTRANCE);

const LINKS: Readonly<Record<string, AreaLink>> = {
  [worldAddressKey(DEEP_GROTTO_ADDRESS)]: {
    up: () => [...GROTTO_TUNNEL],
    parent: at(PARK_GROTTO_ADDRESS, GROTTO_TUNNEL),
    // The cave's far side comes out in the wasteland.
    next: WASTELAND_ADDRESS,
  },
  [worldAddressKey(WASTELAND_ADDRESS)]: {
    up: deepExit,
    parent: { ...DEEP_GROTTO_ADDRESS, entry: "stairs-down" },
  },
  [worldAddressKey(UPPER_MINE_ADDRESS)]: {
    up: () => [...XENNON_MINE_ENTRANCE],
    parent: at(XENNON_SURFACE_ADDRESS, XENNON_MINE_ENTRANCE),
    next: LOWER_MINE_ADDRESS,
  },
  [worldAddressKey(LOWER_MINE_ADDRESS)]: {
    up: mineShaft,
    parent: { ...UPPER_MINE_ADDRESS, entry: "stairs-down" },
  },
};

export function createAreaLevel(
  area: AreaLevel,
  worldSeed: number,
): AreaLevelData {
  const { address, region, level, depth } = area;
  const key = worldAddressKey(address);
  const link = LINKS[key];
  const seed = areaSeed(worldSeed, region, level);
  const upstairs = link.up(worldSeed);
  const generated = generateDungeon(
    AREA_WIDTH,
    AREA_HEIGHT,
    level,
    new RandomNumberGenerator(seed),
    {
      upstairs,
      downstairs: link.next
        ? areaStairsDown(worldSeed, region, level, upstairs)
        : null,
    },
    region,
  );
  const { width, height, map, start, stairsDown } = generated;
  map[start[0] + start[1] * width] = TileType.STAIRS_UP;
  const worldPlane = createWorldPlaneFromTiles(map, width, height, undefined, {
    // Matches the seed a restored save resolves its visuals with.
    variantSeed: depth,
  });
  for (const [index, cell] of generated.dressing)
    worldPlane.editCell(index % width, Math.floor(index / width), cell);
  // Portal markers belong to the authored grotto, so only spawns are used here.
  const entities = generated.prefabs.flatMap(({ key: prefab, x, y }) =>
    spawnPrefabMarkers(
      stampSemanticPrefab(worldPlane, semanticPrefab(prefab), x, y).markers,
      depth,
    ),
  );

  const portals: WorldPortal[] = [
    {
      id: `${key}:stairs-up`,
      kind: "stairs",
      source: { ...address, x: start[0], y: start[1] },
      destination: link.parent,
    },
  ];
  if (link.next) {
    portals.push({
      id: `${key}:stairs-down`,
      kind: "stairs",
      source: { ...address, x: stairsDown[0], y: stairsDown[1] },
      destination: { ...link.next, entry: "stairs-up" },
    });
  }
  return {
    address,
    depth,
    width,
    height,
    floorVariant: generated.floorVariant,
    wallSet: generated.wallSet,
    start,
    stairsUp: start,
    stairsDown,
    worldPlane,
    portals,
    signs: [],
    theme: areaThemeFor(region, level),
    entities,
    spawnRng: new RandomNumberGenerator(seed ^ 0x5fa3b1),
  };
}
