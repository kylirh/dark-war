/**
 * MegaCorp hydroponics deck: a regular grid of growing bays on wide aisles,
 * split by one canal concourse that runs the width of the level. Everything
 * about it is the opposite of the office floors' small rooms and corridors, so
 * the shape alone says how deep you are.
 *
 * Connectivity holds by construction. The aisles form one open grid, every
 * walled bay has an unlocked door onto them, and free-standing blockers sit on
 * an even lattice where no two can touch and pinch off a cell.
 */

import { TileType } from "../types";
import { idxFor, inBoundsFor } from "../utils/helpers";
import { RandomNumberGenerator } from "../utils/rng";
import type { CellDressing, GeneratedDungeon, Rect } from "./dungeon-generator";
import { FixtureType, GroundType } from "./world-semantics";

const AISLE = 4;
const CONCOURSE_HEIGHT = 8;
/** Walkway kept on each side of the canal. */
const QUAY = 3;
const TARGET_BAY_WIDTH = 19;
const TARGET_BAY_HEIGHT = 16;
const ANCHOR_CLEARANCE = 3;

type BayKind = "greenhouse" | "pump-room" | "orchard" | "overgrown" | "store";

const BAY_WEIGHTS: readonly (readonly [BayKind, number])[] = [
  ["greenhouse", 6],
  ["orchard", 2],
  ["overgrown", 2],
  ["pump-room", 2],
  ["store", 1],
];

const BED: CellDressing = {
  ground: GroundType.DIRT,
  fixture: FixtureType.GARDEN,
};
const BARE_BED: CellDressing = { ground: GroundType.DIRT };
const FLOWERS: CellDressing = { fixture: FixtureType.FLOWERS };
const CRATE: CellDressing = { fixture: FixtureType.CRATE };

/** Tile map plus dressing, where rewriting a tile always clears its dressing. */
class Deck {
  readonly map: TileType[];
  readonly dressing = new Map<number, CellDressing>();

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.map = new Array<TileType>(width * height).fill(TileType.WALL);
  }

  get(x: number, y: number): TileType {
    return inBoundsFor(x, y, this.width, this.height)
      ? this.map[idxFor(x, y, this.width)]
      : TileType.WALL;
  }

  /** Write one tile. The sealed border is never writable. */
  set(x: number, y: number, tile: TileType, dressing?: CellDressing): void {
    if (x < 1 || y < 1 || x >= this.width - 1 || y >= this.height - 1) return;
    const index = idxFor(x, y, this.width);
    this.map[index] = tile;
    if (dressing) this.dressing.set(index, dressing);
    else this.dressing.delete(index);
  }

  fill(rect: Rect, tile: TileType, dressing?: CellDressing): void {
    for (let y = rect.y; y < rect.y + rect.h; y++)
      for (let x = rect.x; x < rect.x + rect.w; x++)
        this.set(x, y, tile, dressing);
  }
}

interface Span {
  start: number;
  size: number;
}

/** Split `length` cells into bays separated and surrounded by aisles. */
function divide(start: number, length: number, target: number): Span[] {
  const count = Math.max(1, Math.round((length - AISLE) / (target + AISLE)));
  const available = length - AISLE * (count + 1);
  const spans: Span[] = [];
  let cursor = start + AISLE;
  for (let i = 0; i < count; i++) {
    // Spread the remainder so the grid always meets the far aisle exactly.
    const size =
      Math.floor((available * (i + 1)) / count) -
      Math.floor((available * i) / count);
    spans.push({ start: cursor, size });
    cursor += size + AISLE;
  }
  return spans;
}

export function generateHydroponicsDeck(
  width: number,
  height: number,
  rng: RandomNumberGenerator,
  anchors?: { upstairs: [number, number]; downstairs: [number, number] },
): Omit<GeneratedDungeon, "floorVariant" | "wallSet"> {
  const deck = new Deck(width, height);
  deck.fill({ x: 1, y: 1, w: width - 2, h: height - 2 }, TileType.FLOOR);

  const columns = divide(1, width - 2, TARGET_BAY_WIDTH + rng.int(5) - 2);
  const bandRoom = height - 2 - CONCOURSE_HEIGHT;
  const rowCount = Math.max(
    2,
    Math.round(bandRoom / (TARGET_BAY_HEIGHT + AISLE)),
  );
  // The concourse moves between rows, so floors share a style but not a map.
  const rowsAbove = 1 + rng.int(rowCount - 1);
  const above = Math.round((bandRoom * rowsAbove) / rowCount);
  const concourseY = 1 + above;
  const rows = [
    ...divide(1, above, TARGET_BAY_HEIGHT),
    ...divide(
      concourseY + CONCOURSE_HEIGHT,
      bandRoom - above,
      TARGET_BAY_HEIGHT,
    ),
  ];

  const bays: Rect[] = [];
  for (const row of rows) {
    for (const column of columns) {
      const bay = {
        x: column.start,
        y: row.start,
        w: column.size,
        h: row.size,
      };
      bays.push(bay);
      drawBay(deck, bay, pickBayKind(rng), rng);
    }
  }
  drawCanal(deck, columns, concourseY + QUAY);

  // Without anchors, use opposite corners of the outer aisle.
  const start = anchors?.upstairs ?? ([3, 3] as [number, number]);
  const stairsDown =
    anchors?.downstairs ?? ([width - 4, height - 4] as [number, number]);
  for (const point of [start, stairsDown]) {
    clearAnchor(deck, point, rows);
  }
  deck.set(start[0], start[1], TileType.FLOOR);
  deck.set(stairsDown[0], stairsDown[1], TileType.STAIRS_DOWN);

  return {
    map: deck.map,
    dressing: deck.dressing,
    width,
    height,
    start,
    stairsDown,
    rooms: bays,
  };
}

function pickBayKind(rng: RandomNumberGenerator): BayKind {
  const total = BAY_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.int(total);
  for (const [kind, weight] of BAY_WEIGHTS) {
    roll -= weight;
    if (roll < 0) return kind;
  }
  return "greenhouse";
}

/** Canal basins between the vertical aisles, which cross on open floor. */
function drawCanal(deck: Deck, columns: readonly Span[], y: number): void {
  const h = CONCOURSE_HEIGHT - QUAY * 2;
  for (const { start, size } of columns) {
    deck.fill({ x: start, y, w: size, h }, TileType.WATER_SHALLOW);
    // Planters mark each crossing without narrowing it.
    for (const x of [start - 1, start + size]) {
      deck.set(x, y - 1, TileType.FLOOR, FLOWERS);
      deck.set(x, y + h, TileType.FLOOR, FLOWERS);
    }
  }
}

function drawBay(
  deck: Deck,
  bay: Rect,
  kind: BayKind,
  rng: RandomNumberGenerator,
): void {
  if (kind === "orchard") {
    drawOrchard(deck, bay, rng);
    return;
  }
  drawBayWalls(deck, bay, rng);
  const inner = { x: bay.x + 1, y: bay.y + 1, w: bay.w - 2, h: bay.h - 2 };
  switch (kind) {
    case "greenhouse":
      drawBeds(deck, inner, rng);
      break;
    case "pump-room":
      drawBasin(deck, inner);
      break;
    case "overgrown":
      drawOvergrowth(deck, bay, inner, rng);
      break;
    case "store":
      drawStore(deck, inner, rng);
      break;
  }
}

/** Ring the bay and open two to four of its sides onto the aisles. */
function drawBayWalls(deck: Deck, bay: Rect, rng: RandomNumberGenerator): void {
  const right = bay.x + bay.w - 1;
  const bottom = bay.y + bay.h - 1;
  for (let x = bay.x; x <= right; x++) {
    deck.set(x, bay.y, TileType.WALL);
    deck.set(x, bottom, TileType.WALL);
  }
  for (let y = bay.y; y <= bottom; y++) {
    deck.set(bay.x, y, TileType.WALL);
    deck.set(right, y, TileType.WALL);
  }
  const midX = bay.x + Math.floor(bay.w / 2);
  const midY = bay.y + Math.floor(bay.h / 2);
  const doors: [number, number][] = [
    [midX, bay.y],
    [right, midY],
    [midX, bottom],
    [bay.x, midY],
  ];
  const first = rng.int(doors.length);
  // The first two are always usable. Extra ones may need a keycard.
  for (let i = 0; i < doors.length; i++) {
    const [x, y] = doors[(first + i * 2 + (i >> 1)) % doors.length];
    if (i < 2) {
      deck.set(
        x,
        y,
        rng.chance(0.25) ? TileType.DOOR_OPEN : TileType.DOOR_CLOSED,
      );
    } else if (rng.chance(0.4)) {
      deck.set(
        x,
        y,
        rng.chance(0.5) ? TileType.DOOR_LOCKED : TileType.DOOR_CLOSED,
      );
    }
  }
}

/** Two-deep planting beds in rows, with an irrigation trench through the middle. */
function drawBeds(deck: Deck, inner: Rect, rng: RandomNumberGenerator): void {
  const midX = inner.x + Math.floor(inner.w / 2);
  const midY = inner.y + Math.floor(inner.h / 2);
  for (let y = inner.y + 1; y < inner.y + inner.h - 1; y++) {
    for (let x = inner.x + 1; x < inner.x + inner.w - 1; x++) {
      // A cross path lines up with the doors.
      if (Math.abs(x - midX) <= 1) continue;
      const fromMiddle = Math.abs(y - midY);
      if (fromMiddle === 0) {
        if (x > inner.x + 1 && x < inner.x + inner.w - 2)
          deck.set(x, y, TileType.WATER_SHALLOW);
      } else if (fromMiddle % 3 !== 1) {
        const roll = rng.int(10);
        deck.set(
          x,
          y,
          TileType.FLOOR,
          roll < 7 ? BED : roll < 9 ? BARE_BED : FLOWERS,
        );
      }
    }
  }
}

/** One deep basin with a wide walkway and stacked supplies in the corners. */
function drawBasin(deck: Deck, inner: Rect): void {
  deck.fill(
    { x: inner.x + 3, y: inner.y + 3, w: inner.w - 6, h: inner.h - 6 },
    TileType.WATER_DEEP,
  );
  const right = inner.x + inner.w - 1;
  const bottom = inner.y + inner.h - 1;
  for (const x of [inner.x, right])
    for (const y of [inner.y, bottom]) deck.set(x, y, TileType.FLOOR, CRATE);
}

/** An unwalled grove, open to the aisles on every side. */
function drawOrchard(deck: Deck, bay: Rect, rng: RandomNumberGenerator): void {
  for (let y = bay.y; y < bay.y + bay.h; y++) {
    for (let x = bay.x; x < bay.x + bay.w; x++) {
      const dx = x - bay.x;
      const dy = y - bay.y;
      if (dx % 4 === 2 && dy % 4 === 2) deck.set(x, y, TileType.TREE);
      else
        deck.set(
          x,
          y,
          TileType.GRASS,
          rng.chance(0.05)
            ? { ground: GroundType.GRASS, fixture: FixtureType.FLOWERS }
            : undefined,
        );
    }
  }
}

/** A greenhouse the plants won: broken walls, weeds and fallen masonry. */
function drawOvergrowth(
  deck: Deck,
  bay: Rect,
  inner: Rect,
  rng: RandomNumberGenerator,
): void {
  for (let y = bay.y; y < bay.y + bay.h; y++) {
    for (let x = bay.x; x < bay.x + bay.w; x++) {
      if (deck.get(x, y) === TileType.WALL && rng.chance(0.3))
        deck.set(x, y, TileType.WEEDS);
    }
  }
  for (let y = inner.y; y < inner.y + inner.h; y++) {
    for (let x = inner.x; x < inner.x + inner.w; x++) {
      const onLattice =
        (x - inner.x) % 2 === 1 &&
        (y - inner.y) % 2 === 1 &&
        x < inner.x + inner.w - 1 &&
        y < inner.y + inner.h - 1;
      if (onLattice && rng.chance(0.14))
        deck.set(x, y, rng.chance(0.4) ? TileType.TREE : TileType.RUBBLE);
      else if (rng.chance(0.85)) deck.set(x, y, TileType.WEEDS);
      else if (rng.chance(0.6)) deck.set(x, y, TileType.GRASS);
    }
  }
}

/** Seed store: crate racks with walking room between them. */
function drawStore(deck: Deck, inner: Rect, rng: RandomNumberGenerator): void {
  for (let y = inner.y + 1; y < inner.y + inner.h - 1; y += 3) {
    for (let x = inner.x + 1; x < inner.x + inner.w - 1; x++) {
      if ((x - inner.x) % 6 !== 0 && rng.chance(0.8))
        deck.set(x, y, TileType.FLOOR, CRATE);
    }
  }
}

/** Give a stair a landing, then a straight passage to the nearest aisle. */
function clearAnchor(
  deck: Deck,
  [x, y]: [number, number],
  rows: readonly Span[],
): void {
  deck.fill(
    {
      x: x - ANCHOR_CLEARANCE,
      y: y - ANCHOR_CLEARANCE,
      w: ANCHOR_CLEARANCE * 2 + 1,
      h: ANCHOR_CLEARANCE * 2 + 1,
    },
    TileType.FLOOR,
  );
  // Aisle rows directly above and below every bay are always open floor.
  const aisle = rows
    .flatMap((row) => [row.start - 1, row.start + row.size])
    .reduce((best, candidate) =>
      Math.abs(candidate - y) < Math.abs(best - y) ? candidate : best,
    );
  const step = Math.sign(aisle - y);
  for (let cy = y; cy !== aisle; cy += step) deck.set(x, cy, TileType.FLOOR);
}
