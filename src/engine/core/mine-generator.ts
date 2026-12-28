/**
 * Xennon mine: ore rails run a loop of long haulage galleries through solid
 * rock, and short drifts lead off them into worked-out rooms held up by rock
 * pillars.
 */

import { TileType } from "../types";
import { RandomNumberGenerator } from "../utils/rng";
import type {
  CellDressing,
  GeneratedDungeon,
  LevelAnchors,
  PrefabSite,
  Rect,
} from "./dungeon-generator";
import { farFrom, LevelCanvas } from "./level-canvas";
import { FixtureType, GroundType } from "./world-semantics";

const GALLERY_WIDTH = 4;
const MARGIN = 6;
/** The survey camp prefab sits inside one room, off the rails. */
const CAMP = { key: "mine.survey-camp", w: 9, h: 7 } as const;

const CRATE: CellDressing = { fixture: FixtureType.CRATE };
const LOOSE_ROCK: CellDressing = { ground: GroundType.STONE };
const ORE_SEAM: CellDressing = { ground: GroundType.DIRT };

type Point = [number, number];
type Room = "pillars" | "ore" | "collapsed";

export function generateMine(
  width: number,
  height: number,
  rng: RandomNumberGenerator,
  anchors?: LevelAnchors,
): Omit<GeneratedDungeon, "floorVariant" | "wallSet"> {
  const canvas = new LevelCanvas(width, height);
  const start: Point = anchors?.upstairs ?? [MARGIN + 1, MARGIN + 1];
  const stairsDown: Point | null = anchors
    ? anchors.downstairs
    : [width - MARGIN - 2, height - MARGIN - 2];
  const stairs = stairsDown ? [start, stairsDown] : [start];

  // Gallery lines. The outer four always exist and form the haulage loop.
  const columns = lines(MARGIN, width - MARGIN - GALLERY_WIDTH, 3, rng);
  const rows = lines(MARGIN, height - MARGIN - GALLERY_WIDTH, 2, rng);
  const rails: Point[] = [];
  const lastRow = rows.length - 1;
  const lastColumn = columns.length - 1;
  rows.forEach((y, row) => {
    for (let column = 0; column < lastColumn; column++) {
      if (row > 0 && row < lastRow && rng.chance(0.3)) continue;
      const from = columns[column];
      const to = columns[column + 1] + GALLERY_WIDTH;
      canvas.fill(
        { x: from, y, w: to - from, h: GALLERY_WIDTH },
        TileType.FLOOR,
      );
      for (let x = from + 1; x < to - 2; x++) rails.push([x, y + 1]);
    }
  });
  columns.forEach((x, column) => {
    for (let row = 0; row < lastRow; row++) {
      if (column > 0 && column < lastColumn && rng.chance(0.3)) continue;
      const from = rows[row];
      const to = rows[row + 1] + GALLERY_WIDTH;
      canvas.fill(
        { x, y: from, w: GALLERY_WIDTH, h: to - from },
        TileType.FLOOR,
      );
      for (let y = from + 1; y < to - 2; y++) rails.push([x + 1, y]);
    }
  });

  const rooms: Rect[] = [];
  for (let row = 0; row < lastRow; row++) {
    for (let column = 0; column < lastColumn; column++) {
      const block = {
        x: columns[column] + GALLERY_WIDTH,
        y: rows[row] + GALLERY_WIDTH,
        w: columns[column + 1] - columns[column] - GALLERY_WIDTH,
        h: rows[row + 1] - rows[row] - GALLERY_WIDTH,
      };
      rooms.push(carveRoom(canvas, block, rng));
    }
  }
  roughen(canvas, rng);

  const camp = rooms
    .filter(
      (room) =>
        room.w >= CAMP.w + 2 &&
        room.h >= CAMP.h + 2 &&
        farFrom(room.x + room.w / 2, room.y + room.h / 2, stairs, 15),
    )
    .sort((a, b) => b.w * b.h - a.w * a.h)[0];
  for (const room of rooms) if (room !== camp) drawRoom(canvas, room, rng);

  const prefabs: PrefabSite[] = [];
  if (camp) {
    canvas.fill(camp, TileType.FLOOR);
    prefabs.push({
      key: CAMP.key,
      x: camp.x + Math.floor((camp.w - CAMP.w) / 2),
      y: camp.y + Math.floor((camp.h - CAMP.h) / 2),
    });
  }
  for (const [x, y] of stairs) {
    canvas.fill({ x: x - 2, y: y - 2, w: 5, h: 5 }, TileType.FLOOR);
    canvas.fill({ x: x - 1, y: y - 1, w: 3, h: 3 }, TileType.FLOOR, LOOSE_ROCK);
  }
  // Rails go down last, over open floor, and stop short of the stairs.
  for (const [x, y] of rails)
    if (farFrom(x, y, stairs, 3)) canvas.set(x, y, TileType.ASPHALT);
  canvas.set(...start, TileType.FLOOR);
  if (stairsDown) canvas.set(...stairsDown, TileType.STAIRS_DOWN);
  canvas.connect(start);

  return {
    map: canvas.map,
    dressing: canvas.dressing,
    width,
    height,
    start,
    stairsDown: stairsDown ?? start,
    rooms,
    prefabs,
  };
}

/** Evenly spread gallery lines, with the inner ones nudged by the seed. */
function lines(
  from: number,
  to: number,
  spans: number,
  rng: RandomNumberGenerator,
): number[] {
  return Array.from({ length: spans + 1 }, (_, index) => {
    const even = Math.round(from + ((to - from) * index) / spans);
    return index === 0 || index === spans ? even : even + rng.int(7) - 3;
  });
}

/** Cut a room inside one block of rock and a drift from it to two galleries. */
function carveRoom(
  canvas: LevelCanvas,
  block: Rect,
  rng: RandomNumberGenerator,
): Rect {
  const w = Math.min(block.w - 4, 12 + rng.int(7));
  const h = Math.min(block.h - 4, 9 + rng.int(8));
  const room = {
    x: block.x + 2 + rng.int(block.w - w - 3),
    y: block.y + 2 + rng.int(block.h - h - 3),
    w,
    h,
  };
  canvas.fill(room, TileType.FLOOR);
  const alongX = room.x + 2 + rng.int(w - 5);
  const alongY = room.y + 2 + rng.int(h - 5);
  const drifts: Rect[] = [
    { x: alongX, y: block.y, w: 2, h: room.y - block.y },
    {
      x: room.x + w,
      y: alongY,
      w: block.x + block.w - room.x - w,
      h: 2,
    },
    { x: alongX, y: room.y + h, w: 2, h: block.y + block.h - room.y - h },
    { x: block.x, y: alongY, w: room.x - block.x, h: 2 },
  ];
  const first = rng.int(4);
  canvas.fill(drifts[first], TileType.FLOOR);
  canvas.fill(drifts[(first + 1 + rng.int(3)) % 4], TileType.FLOOR);
  return room;
}

/** Bite single cells out of the rock faces so nothing looks machined. */
function roughen(canvas: LevelCanvas, rng: RandomNumberGenerator): void {
  const before = canvas.map.slice();
  const open = (x: number, y: number): boolean =>
    before[x + y * canvas.width] === TileType.FLOOR;
  for (let y = 2; y < canvas.height - 2; y++)
    for (let x = 2; x < canvas.width - 2; x++)
      if (
        !open(x, y) &&
        (open(x - 1, y) ||
          open(x + 1, y) ||
          open(x, y - 1) ||
          open(x, y + 1)) &&
        rng.chance(0.18)
      )
        canvas.set(x, y, TileType.FLOOR);
}

function drawRoom(
  canvas: LevelCanvas,
  room: Rect,
  rng: RandomNumberGenerator,
): void {
  const roll = rng.int(10);
  const kind: Room = roll < 4 ? "pillars" : roll < 8 ? "ore" : "collapsed";
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const dx = x - room.x;
      const dy = y - room.y;
      const inner = dx > 0 && dy > 0 && dx < room.w - 1 && dy < room.h - 1;
      if (kind !== "collapsed" && inner && dx % 5 > 2 && dy % 5 > 2) {
        // Two-by-two pillars with three-cell lanes between them.
        canvas.set(x, y, TileType.WALL);
      } else if (kind === "ore") {
        const lattice = inner && dx % 2 === 1 && dy % 2 === 1;
        if (lattice && rng.chance(0.3))
          canvas.set(x, y, TileType.RUBBLE, ORE_SEAM);
        else if (rng.chance(0.3)) canvas.set(x, y, TileType.FLOOR, ORE_SEAM);
      } else if (kind === "collapsed") {
        const lattice = inner && dx % 2 === 1 && dy % 2 === 1;
        if (lattice && rng.chance(0.45)) canvas.set(x, y, TileType.RUBBLE);
        else if (rng.chance(0.4)) canvas.set(x, y, TileType.FLOOR, LOOSE_ROCK);
      } else if (rng.chance(0.03)) {
        canvas.set(x, y, TileType.FLOOR, CRATE);
      }
    }
  }
}
