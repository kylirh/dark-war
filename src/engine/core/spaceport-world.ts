/** Baddlar terminal layout and stable portal locations. */
import type { AuthoredWorldPlaneData } from "./world-space-content";
import { WorldAddress } from "./world-space";
import { createWorldPlaneFromTiles, FixtureType } from "./world-semantics";
import { TileType } from "../types";

export const BADDLAR_TERMINAL: WorldAddress = {
  spaceId: "baddlar-spaceport",
  planeId: "terminal",
};
export const SPACEPORT_ENTRANCE = [11, 29] as const;
export const SHIPYARD_POSITION = [15, 11] as const;

/** The terminal has a public showroom and six clearly separated hangar bays. */
export function createSpaceportTerminal(): AuthoredWorldPlaneData {
  const width = 32;
  const height = 24;
  const start: [number, number] = [15, 21];
  const map = Array<TileType>(width * height).fill(TileType.WALL);
  for (let row = 1; row < height - 1; row++) {
    for (let column = 1; column < width - 1; column++)
      map[row * width + column] = TileType.FLOOR;
  }
  map[start[1] * width + start[0]] = TileType.STAIRS_UP;
  const plane = createWorldPlaneFromTiles(map, width, height, undefined, {
    variantSeed: 0xbadd,
  });
  for (const x of [4, 8, 12, 19, 23, 27]) {
    plane.editCell(x, 5, { fixture: FixtureType.CRATE });
    plane.editCell(x, 7, { fixture: FixtureType.FLOWERS });
  }
  return {
    address: BADDLAR_TERMINAL,
    depth: 0,
    width,
    height,
    floorVariant: 1,
    wallSet: "concrete",
    start,
    stairsUp: start,
    stairsDown: start,
    worldPlane: plane,
    signs: [
      {
        id: "baddlar:market-baddlar",
        definitionId: "spaceport.market-baddlar",
        x: 18,
        y: 11,
      },
      {
        id: "baddlar-spaceport/terminal:shipyard",
        definitionId: "spaceport.shipyard",
        x: SHIPYARD_POSITION[0],
        y: SHIPYARD_POSITION[1],
      },
    ],
    portals: [
      {
        id: "baddlar-spaceport/terminal:exit",
        kind: "door",
        source: { ...BADDLAR_TERMINAL, x: start[0], y: start[1] },
        destination: {
          spaceId: "outside",
          planeId: "surface",
          entry: "start",
          x: SPACEPORT_ENTRANCE[0],
          y: SPACEPORT_ENTRANCE[1] + 1,
        },
      },
    ],
  };
}
