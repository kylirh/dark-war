/** Walkable, bounded ports built from Dark War's semantic terrain layers. */
import { FLIGHT_DOCKS, FlightDockId } from "../flight/flight-content";
import { SignPlacement, TileType } from "../types";
import type { AuthoredWorldPlaneData } from "./world-space-content";
import { UPPER_MINE_ADDRESS } from "./area-regions";
import { worldAddressKey, WorldPortal } from "./world-space";
import {
  createWorldPlaneFromTiles,
  FixtureType,
  GroundType,
  StructureType,
} from "./world-semantics";

export const JENIVICE_BRIDGE = [50, 15] as const;
/** The mine shaft in the western crater, also the stairs of its top level. */
export const XENNON_MINE_ENTRANCE = [11, 23] as const;

export const PORT_CONSOLES: Readonly<
  Record<FlightDockId, readonly [number, number]>
> = {
  baddlar: [15, 11],
  jenivice: [31, 22],
  xennon: [27, 22],
  lantern: [12, 8],
  switchyard: [12, 8],
};

const DOCK_BY_ADDRESS = new Map(
  (Object.keys(FLIGHT_DOCKS) as FlightDockId[]).map((dock) => [
    worldAddressKey(FLIGHT_DOCKS[dock].address),
    dock,
  ]),
);

/** Locate a known landing site by the same address used for walking and saving. */
export function flightDockFor(
  spaceId: string,
  planeId: string,
): FlightDockId | undefined {
  return DOCK_BY_ADDRESS.get(`${spaceId}/${planeId}`);
}

/** Author each location around a clear apron and a walkable loop. */
export function createFlightDestination(
  dock: Exclude<FlightDockId, "baddlar">,
): AuthoredWorldPlaneData {
  const jenivice = dock === "jenivice";
  const moon = dock === "xennon";
  const surface = jenivice || moon;
  const width = jenivice ? 64 : moon ? 56 : 25;
  const height = jenivice ? 48 : moon ? 44 : 19;
  const cx = Math.floor(width / 2);
  const start: [number, number] = [cx, surface ? height - 9 : height - 4];
  const address = FLIGHT_DOCKS[dock].address;
  const seed = {
    jenivice: 0x1e41,
    xennon: 0xe770,
    lantern: 0x1a47,
    switchyard: 0x517c,
  }[dock];
  const plane = createWorldPlaneFromTiles(
    Array.from({ length: width * height }, (_, index) => {
      const x = index % width;
      const y = Math.floor(index / width);
      return x === 0 || y === 0 || x === width - 1 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR;
    }),
    width,
    height,
    undefined,
    { variantSeed: seed },
  );
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const path =
        Math.abs(x - cx) <= 2 ||
        Math.abs(y - start[1]) <= 1 ||
        Math.abs(y - 15) <= 1 ||
        x === 8 ||
        x === width - 9;
      const pattern = (x * 43 + y * 67 + x * y * 3 + seed) % 71;
      if (jenivice) {
        const seam = cx + Math.sin(y / 6) * 3;
        const terrain =
          x < seam - 8
            ? GroundType.DIRT
            : x > seam + 8
              ? GroundType.STONE
              : GroundType.GRASS;
        const water =
          x === 47 + Math.round(Math.sin(y / 7) * 3) && y < start[1] - 1;
        plane.editCell(x, y, {
          ground: water
            ? GroundType.WATER_RIVER
            : path
              ? GroundType.PARK_PATH
              : terrain,
          structure:
            water && path
              ? StructureType.BRIDGE_HORIZONTAL
              : !path && !water && terrain === GroundType.GRASS && pattern < 6
                ? StructureType.TREE
                : StructureType.NONE,
          fixture:
            !path && !water && terrain === GroundType.GRASS && pattern > 66
              ? FixtureType.FLOWERS
              : FixtureType.NONE,
        });
      } else if (moon) {
        const crater =
          Math.hypot(x - 13, y - 24) < 6 ||
          Math.hypot(x - 41, y - 10) < 7 ||
          Math.hypot(x - 42, y - 30) < 6;
        plane.editCell(x, y, {
          ground: path
            ? GroundType.SIDEWALK
            : crater
              ? GroundType.DIRT
              : GroundType.STONE,
          structure:
            !path && crater && pattern < 10
              ? StructureType.RUBBLE
              : StructureType.NONE,
        });
      } else {
        plane.editCell(x, y, {
          ground: path || y === 8 ? GroundType.SIDEWALK : GroundType.FLOOR,
          fixture:
            (x === 3 || x === width - 4) && y % 4 === 0
              ? dock === "lantern"
                ? FixtureType.FLOWERS
                : FixtureType.CRATE
              : FixtureType.NONE,
        });
      }
    }
  }
  for (let y = start[1] - 2; y <= start[1] + 2; y++)
    for (let x = cx - 4; x <= cx + 4; x++)
      plane.editCell(x, y, {
        ground: GroundType.SIDEWALK,
        structure: StructureType.NONE,
      });
  const [consoleX, consoleY] = PORT_CONSOLES[dock];
  plane.editCell(consoleX, consoleY, {
    structure: StructureType.NONE,
    fixture: FixtureType.LIGHT,
  });
  const addSign = (name: string, x: number, y: number): SignPlacement => {
    plane.editCell(x, y, {
      structure: StructureType.NONE,
      fixture: FixtureType.LIGHT,
    });
    return { id: `${dock}:${name}`, definitionId: `spaceport.${name}`, x, y };
  };
  const portals: WorldPortal[] = [];
  const signs = [
    addSign("concourse", consoleX, consoleY),
    addSign(`market-${dock}`, consoleX + 3, consoleY),
  ];
  if (jenivice) {
    for (let y = 7; y <= 12; y++)
      for (let x = 27; x <= 36; x++)
        plane.editCell(x, y, {
          ground: GroundType.FLOOR,
          structure: StructureType.NONE,
          fixture: FixtureType.NONE,
        });
    plane.editCell(...JENIVICE_BRIDGE, {
      ground: GroundType.WATER_RIVER,
      structure: StructureType.NONE,
    });
    signs.push(
      addSign("meltwater-bridge", 49, 14),
      addSign("greenhouse", 32, 10),
      addSign("solar-relay", 8, 15),
      addSign("weather-beacon", 55, 15),
    );
  }
  if (moon) {
    for (let x = 4; x <= 12; x++)
      plane.editCell(x, 14, { ground: GroundType.ASPHALT });
    signs.push(addSign("moon-tram", 8, 15), addSign("moon-relay", 47, 15));
    const [mineX, mineY] = XENNON_MINE_ENTRANCE;
    for (let y = mineY - 1; y <= mineY + 2; y++)
      for (let x = 9; x <= mineX + 1; x++)
        plane.editCell(x, y, {
          ground: GroundType.SIDEWALK,
          structure: StructureType.NONE,
        });
    plane.editCell(mineX, mineY, {
      ground: GroundType.FLOOR,
      fixture: FixtureType.CAVE_MOUTH,
    });
    signs.push(addSign("moon-mine", mineX - 2, mineY + 2));
    portals.push({
      id: "xennon/surface:mine",
      kind: "cave-mouth",
      source: { ...address, x: mineX, y: mineY },
      destination: { ...UPPER_MINE_ADDRESS, entry: "stairs-up" },
    });
  }
  return {
    address,
    depth: 0,
    width,
    height,
    wallSet: "concrete",
    floorVariant: 1,
    start,
    stairsUp: start,
    stairsDown: start,
    worldPlane: plane,
    portals,
    signs,
  };
}
