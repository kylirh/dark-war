/**
 * Wasteland: one wide-open stretch of cracked ground inside a ring of mesas. An
 * old road crosses it, past roofless ruins and a few green oases. Everything
 * here is about distance, where the other areas are about walls.
 */

import { TileType } from "../types";
import { RandomNumberGenerator } from "../utils/rng";
import type {
  CellDressing,
  GeneratedDungeon,
  LevelAnchors,
  Rect,
} from "./dungeon-generator";
import { farFrom, LevelCanvas } from "./level-canvas";
import { FixtureType, GroundType } from "./world-semantics";

const MARGIN = 8;
const FEATURE_SPACING = 15;
const OASES = 3;
const RUINS = 6;
const MESAS = 7;

const BLOOM: CellDressing = {
  ground: GroundType.GRASS,
  fixture: FixtureType.FLOWERS,
};
const CRATE: CellDressing = { fixture: FixtureType.CRATE };
const GARDEN: CellDressing = {
  ground: GroundType.DIRT,
  fixture: FixtureType.GARDEN,
};

type Point = [number, number];

export function generateWasteland(
  width: number,
  height: number,
  rng: RandomNumberGenerator,
  anchors?: LevelAnchors,
): Omit<GeneratedDungeon, "floorVariant" | "wallSet"> {
  const canvas = new LevelCanvas(width, height);
  const start: Point = anchors?.upstairs ?? [MARGIN, MARGIN];
  const stairsDown = anchors?.downstairs ?? null;
  const stairs = stairsDown ? [start, stairsDown] : [start];

  canvas.fill({ x: 1, y: 1, w: width - 2, h: height - 2 }, TileType.FLOOR);
  drawRim(canvas, rng);
  drawScrub(canvas, rng);

  const taken: Point[] = [...stairs];
  const sites = (count: number): Point[] => {
    const found: Point[] = [];
    for (let attempt = 0; attempt < 200 && found.length < count; attempt++) {
      const x = MARGIN + 3 + rng.int(width - MARGIN * 2 - 6);
      const y = MARGIN + 2 + rng.int(height - MARGIN * 2 - 4);
      if (!farFrom(x, y, taken, FEATURE_SPACING)) continue;
      taken.push([x, y]);
      found.push([x, y]);
    }
    return found;
  };
  const oases = sites(OASES);
  const ruins = sites(RUINS);
  for (const [x, y] of sites(MESAS)) drawMesa(canvas, x, y, rng);
  drawBoulders(canvas, rng);
  drawRoad(canvas, start, [...ruins, ...oases], rng);
  const rooms = ruins.map(([x, y]) => drawRuin(canvas, x, y, rng));
  for (const [x, y] of oases) drawOasis(canvas, x, y, rng);

  for (const [x, y] of stairs)
    canvas.fill({ x: x - 2, y: y - 2, w: 5, h: 5 }, TileType.FLOOR);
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
    prefabs: [],
  };
}

/** Cliffs of uneven depth around the whole level. */
function drawRim(canvas: LevelCanvas, rng: RandomNumberGenerator): void {
  const { width, height } = canvas;
  const walk = (length: number, place: (at: number, depth: number) => void) => {
    let depth = 2;
    for (let at = 0; at < length; at++) {
      if (rng.chance(0.35))
        depth = Math.max(1, Math.min(5, depth + (rng.chance(0.5) ? 1 : -1)));
      place(at, depth);
    }
  };
  walk(width, (x, h) => canvas.fill({ x, y: 1, w: 1, h }, TileType.WALL));
  walk(width, (x, h) =>
    canvas.fill({ x, y: height - 1 - h, w: 1, h }, TileType.WALL),
  );
  walk(height, (y, w) => canvas.fill({ x: 1, y, w, h: 1 }, TileType.WALL));
  walk(height, (y, w) =>
    canvas.fill({ x: width - 1 - w, y, w, h: 1 }, TileType.WALL),
  );
}

/** Drifts of dry scrub, thicker toward the middle of each patch. */
function drawScrub(canvas: LevelCanvas, rng: RandomNumberGenerator): void {
  for (let patch = 0; patch < 26; patch++) {
    const cx = rng.int(canvas.width);
    const cy = rng.int(canvas.height);
    const radius = 2 + rng.int(4);
    for (let y = cy - radius; y <= cy + radius; y++)
      for (let x = cx - radius; x <= cx + radius; x++)
        if (
          canvas.get(x, y) === TileType.FLOOR &&
          rng.int(100) > (Math.hypot(x - cx, y - cy) / radius) * 90
        )
          canvas.set(x, y, TileType.WEEDS);
  }
}

function drawMesa(
  canvas: LevelCanvas,
  cx: number,
  cy: number,
  rng: RandomNumberGenerator,
): void {
  const lobes = 2 + rng.int(3);
  for (let lobe = 0; lobe < lobes; lobe++) {
    const x = cx + rng.int(7) - 3;
    const y = cy + rng.int(5) - 2;
    const w = 3 + rng.int(4);
    const h = 2 + rng.int(3);
    canvas.fill({ x: x - (w >> 1), y: y - (h >> 1), w, h }, TileType.WALL);
  }
}

function drawBoulders(canvas: LevelCanvas, rng: RandomNumberGenerator): void {
  for (let y = 2; y < canvas.height - 2; y += 2)
    for (let x = 2; x < canvas.width - 2; x += 2)
      if (canvas.get(x, y) === TileType.FLOOR && rng.chance(0.03))
        canvas.set(x, y, TileType.RUBBLE);
}

/** A three-lane road from the entrance past every landmark, nearest first. */
function drawRoad(
  canvas: LevelCanvas,
  start: Point,
  landmarks: readonly Point[],
  rng: RandomNumberGenerator,
): void {
  const left = [...landmarks];
  let [x, y] = start;
  const pave = (): void => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        // Sand has swallowed the odd slab.
        if (canvas.inside(x + dx, y + dy) && !rng.chance(0.06))
          canvas.set(x + dx, y + dy, TileType.ASPHALT);
  };
  while (left.length > 0) {
    left.sort(
      (a, b) => Math.hypot(b[0] - x, b[1] - y) - Math.hypot(a[0] - x, a[1] - y),
    );
    const [tx, ty] = left.pop()!;
    const horizontalFirst = rng.chance(0.5);
    for (const horizontal of [horizontalFirst, !horizontalFirst]) {
      while (horizontal ? x !== tx : y !== ty) {
        if (horizontal) x += Math.sign(tx - x);
        else y += Math.sign(ty - y);
        pave();
      }
    }
  }
}

/** Four broken walls, always open on two sides, sometimes with a garden in. */
function drawRuin(
  canvas: LevelCanvas,
  cx: number,
  cy: number,
  rng: RandomNumberGenerator,
): Rect {
  const w = 7 + rng.int(5);
  const h = 6 + rng.int(3);
  const room = { x: cx - (w >> 1), y: cy - (h >> 1), w, h };
  const planted = rng.chance(0.5);
  const sideways = rng.chance(0.5);
  for (let y = room.y; y < room.y + h; y++) {
    for (let x = room.x; x < room.x + w; x++) {
      const edgeX = x === room.x || x === room.x + w - 1;
      const edgeY = y === room.y || y === room.y + h - 1;
      if (!edgeX && !edgeY) {
        const bed = planted && (y - room.y) % 3 === 2 && x !== cx;
        canvas.set(
          x,
          y,
          TileType.FLOOR,
          bed ? GARDEN : rng.chance(0.06) ? CRATE : undefined,
        );
      } else {
        const gap = sideways
          ? edgeX && Math.abs(y - cy) <= 1
          : edgeY && Math.abs(x - cx) <= 1;
        canvas.set(
          x,
          y,
          gap || rng.chance(0.18) ? TileType.FLOOR : TileType.WALL,
        );
      }
    }
  }
  return room;
}

/** Water, grass, flowers and a few trees that somebody is looking after. */
function drawOasis(
  canvas: LevelCanvas,
  cx: number,
  cy: number,
  rng: RandomNumberGenerator,
): void {
  const rx = 3 + rng.int(2);
  const ry = 2 + rng.int(2);
  for (let y = cy - ry - 3; y <= cy + ry + 3; y++) {
    for (let x = cx - rx - 3; x <= cx + rx + 3; x++) {
      const reach = Math.hypot((x - cx) / rx, (y - cy) / ry);
      const bank = Math.hypot((x - cx) / (rx + 3), (y - cy) / (ry + 3));
      if (reach <= 0.5) canvas.set(x, y, TileType.WATER_DEEP);
      else if (reach <= 1.05) canvas.set(x, y, TileType.WATER_SHALLOW);
      else if (bank <= 1) {
        const lattice = x % 3 === 0 && y % 3 === 0;
        if (lattice && rng.chance(0.45)) canvas.set(x, y, TileType.TREE);
        else
          canvas.set(
            x,
            y,
            TileType.GRASS,
            rng.chance(0.16) ? BLOOM : undefined,
          );
      }
    }
  }
}
