/** Original arcade puzzle about bringing a neighborhood's garden lights back online. */

export const RELAY_WIDTH = 6;
export const RELAY_DIRECTIONS = [
  { bit: 1, opposite: 4, dx: 0, dy: -1, name: "north" },
  { bit: 2, opposite: 8, dx: 1, dy: 0, name: "east" },
  { bit: 4, opposite: 1, dx: 0, dy: 1, name: "south" },
  { bit: 8, opposite: 2, dx: -1, dy: 0, name: "west" },
] as const;

interface RelaySector {
  readonly name: string;
  readonly routes: readonly (readonly number[])[];
}

export const RELAY_SECTORS: readonly RelaySector[] = [
  {
    name: "Window Boxes",
    routes: [
      [18, 19, 20, 14, 8, 9, 10, 4],
      [20, 21, 27, 33, 34, 35],
      [10, 16, 17],
    ],
  },
  {
    name: "Rooftop Array",
    routes: [
      [30, 24, 25, 19, 13, 14, 8, 2],
      [13, 7, 6, 0],
      [14, 15, 16, 22, 28, 29],
      [25, 26, 32, 33, 34, 28],
    ],
  },
  {
    name: "After the Storm",
    routes: [
      [12, 13, 14, 20, 26, 27, 33, 34, 35],
      [14, 8, 7, 1, 2, 3, 9, 10, 4, 5],
      [20, 21, 15, 9],
      [21, 22, 28, 27],
      [22, 23, 17],
      [26, 25, 31, 30],
    ],
  },
];

export type RelayTileKind = "source" | "beacon" | "relay";

export interface RelayTile {
  readonly kind: RelayTileKind;
  readonly ports: number;
}

export interface RelayRun {
  readonly sector: number;
  readonly tiles: readonly (RelayTile | undefined)[];
  readonly movesLeft: number;
}

export interface RelayPower {
  readonly tiles: ReadonlySet<number>;
  readonly lit: number;
  readonly total: number;
}

function neighbor(index: number, dx: number, dy: number): number | undefined {
  const x = (index % RELAY_WIDTH) + dx;
  const y = Math.floor(index / RELAY_WIDTH) + dy;
  if (x < 0 || x >= RELAY_WIDTH || y < 0 || y >= RELAY_WIDTH) return undefined;
  return y * RELAY_WIDTH + x;
}

/** Rotate the four port bits in clockwise quarter turns. */
export function rotateRelayPorts(ports: number, turns: number): number {
  const clockwise = turns & 3;
  return ((ports << clockwise) | (ports >> (4 - clockwise))) & 15;
}

function sectorTiles(sector: RelaySector): (RelayTile | undefined)[] {
  const source = sector.routes[0][0];
  const ports = new Uint8Array(RELAY_WIDTH ** 2);
  for (const route of sector.routes) {
    for (let i = 1; i < route.length; i++) {
      const from = route[i - 1];
      const to = route[i];
      const direction = RELAY_DIRECTIONS.find(
        ({ dx, dy }) => neighbor(from, dx, dy) === to,
      );
      if (!direction)
        throw new Error(`Invalid arcade route from ${from} to ${to}`);
      ports[from] |= direction.bit;
      ports[to] |= direction.opposite;
    }
  }

  return Array.from(ports, (mask, index) => {
    if (!mask) return undefined;
    const kind =
      index === source
        ? "source"
        : (mask & (mask - 1)) === 0
          ? "beacon"
          : "relay";
    return { kind, ports: mask };
  });
}

/** Build a repeatable puzzle with enough charge for the authored solution. */
export function startRelaySector(sector: number): RelayRun {
  const solution = sectorTiles(RELAY_SECTORS[sector]);
  let charge = 7;
  const tiles = solution.map((tile, index) => {
    if (!tile || tile.kind !== "relay") return tile;
    const scramble = ((index * 13) ^ (index >> 1) ^ (sector + 1)) & 3;
    const ports = rotateRelayPorts(tile.ports, scramble);
    if (ports !== tile.ports) {
      const reachesSolutionInOneTurn =
        rotateRelayPorts(ports, 1) === tile.ports ||
        rotateRelayPorts(ports, -1) === tile.ports;
      charge += reachesSolutionInOneTurn ? 1 : 2;
    }
    return { ...tile, ports };
  });
  return { sector, tiles, movesLeft: charge };
}

/** Follow reciprocal connections from the source and count lit garden beacons. */
export function relayPower(tiles: RelayRun["tiles"]): RelayPower {
  const source = tiles.findIndex((tile) => tile?.kind === "source");
  const queue = [source];
  const powered = new Set(queue);
  let lit = 0;
  for (const index of queue) {
    const tile = tiles[index]!;
    if (tile.kind === "beacon") lit++;
    for (const direction of RELAY_DIRECTIONS) {
      if (!(tile.ports & direction.bit)) continue;
      const next = neighbor(index, direction.dx, direction.dy);
      if (next === undefined || powered.has(next)) continue;
      if (!((tiles[next]?.ports ?? 0) & direction.opposite)) continue;
      powered.add(next);
      queue.push(next);
    }
  }
  const total = tiles.filter((tile) => tile?.kind === "beacon").length;
  return { tiles: powered, lit, total };
}

/** Spend one unit rotating a relay. Fixed tiles and completed boards ignore input. */
export function turnRelay(
  run: RelayRun,
  index: number,
  direction: 1 | -1,
): RelayRun {
  const tile = run.tiles[index];
  if (tile?.kind !== "relay" || run.movesLeft === 0) return run;
  const power = relayPower(run.tiles);
  if (power.lit === power.total) return run;
  const ports = rotateRelayPorts(tile.ports, direction);
  if (ports === tile.ports) return run;
  const tiles = [...run.tiles];
  tiles[index] = { ...tile, ports };
  return { ...run, tiles, movesLeft: run.movesLeft - 1 };
}

/** Credit only a fully powered sector, with a bonus for unused charge. */
export function relayScore(run: RelayRun): number {
  const { lit, total } = relayPower(run.tiles);
  return lit === total ? 1000 + 25 * run.movesLeft : 0;
}
