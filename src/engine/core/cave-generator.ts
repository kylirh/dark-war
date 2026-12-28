/**
 * Park cave: rounded chambers strung together by winding tunnels, with pools,
 * moss and glowcaps. There is not a straight wall or a door in it.
 */

import { TileType } from "../types";
import { RandomNumberGenerator } from "../utils/rng";
import {
  connectionEdges,
  type CellDressing,
  type GeneratedDungeon,
  type LevelAnchors,
  type PrefabSite,
} from "./dungeon-generator";
import { farFrom, LevelCanvas } from "./level-canvas";
import { FixtureType, GroundType } from "./world-semantics";

const CHAMBER_SPACING = 13;
const MARGIN = 9;
/** Rest-stop prefab, with a walkable ring so both doorways stay open. */
const REST_STOP = { key: "cave.rest-stop", w: 12, h: 10 } as const;

const GLOWCAPS: CellDressing = { fixture: FixtureType.FLOWERS };
const MOSSY_GLOWCAPS: CellDressing = {
  ground: GroundType.GRASS,
  fixture: FixtureType.FLOWERS,
};

type Point = [number, number];

export function generateCave(
  width: number,
  height: number,
  rng: RandomNumberGenerator,
  anchors?: LevelAnchors,
): Omit<GeneratedDungeon, "floorVariant" | "wallSet"> {
  const canvas = new LevelCanvas(width, height);
  const start: Point = anchors?.upstairs ?? [MARGIN, MARGIN];
  const stairsDown: Point | null = anchors
    ? anchors.downstairs
    : [width - MARGIN - 1, height - MARGIN - 1];
  const stairs = stairsDown ? [start, stairsDown] : [start];

  const chambers = scatterChambers(width, height, stairs, rng);
  const rest = pickRestStop(chambers, stairs, width, height);
  chambers.forEach(([x, y], index) => {
    const small = index < stairs.length;
    carveChamber(
      canvas,
      x,
      y,
      small ? 4 : 5 + rng.int(4),
      small ? 4 : 4 + rng.int(3),
      rng,
    );
  });
  for (const [a, b] of connectionEdges(chambers, rng))
    carveTunnel(canvas, chambers[a], chambers[b], rng);
  smooth(canvas);

  chambers.forEach(([x, y], index) => {
    if (index < stairs.length || chambers[index] === rest) return;
    if (rng.chance(0.4)) drawPool(canvas, x, y, rng);
    else if (rng.chance(0.6)) drawMoss(canvas, x, y, rng);
  });
  scatterDetail(canvas, stairs, rng);

  const prefabs: PrefabSite[] = [];
  if (rest) {
    const x = rest[0] - REST_STOP.w / 2;
    const y = rest[1] - REST_STOP.h / 2;
    canvas.fill(
      { x: x - 2, y: y - 2, w: REST_STOP.w + 4, h: REST_STOP.h + 4 },
      TileType.FLOOR,
    );
    prefabs.push({ key: REST_STOP.key, x, y });
  }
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
    rooms: chambers.map(([x, y]) => ({ x: x - 4, y: y - 4, w: 9, h: 9 })),
    prefabs,
  };
}

/** Stairs come first, then as many evenly spaced chambers as fit. */
function scatterChambers(
  width: number,
  height: number,
  stairs: readonly Point[],
  rng: RandomNumberGenerator,
): Point[] {
  const points: Point[] = stairs.map(([x, y]) => [x, y]);
  for (let attempt = 0; attempt < 400; attempt++) {
    const x = MARGIN + rng.int(width - MARGIN * 2);
    const y = MARGIN + rng.int(height - MARGIN * 2);
    if (farFrom(x, y, points, CHAMBER_SPACING)) points.push([x, y]);
  }
  return points;
}

/** The chamber with the most room around it, if one clears both stairs. */
function pickRestStop(
  chambers: readonly Point[],
  stairs: readonly Point[],
  width: number,
  height: number,
): Point | undefined {
  const middle: Point = [width / 2, height / 2];
  return chambers
    .slice(stairs.length)
    .filter(
      ([x, y]) =>
        x >= REST_STOP.w &&
        y >= REST_STOP.h &&
        x < width - REST_STOP.w &&
        y < height - REST_STOP.h &&
        farFrom(x, y, stairs, 16),
    )
    .sort(
      (a, b) =>
        Math.hypot(a[0] - middle[0], a[1] - middle[1]) -
        Math.hypot(b[0] - middle[0], b[1] - middle[1]),
    )[0];
}

/** A lumpy oval whose rim wobbles with two seeded waves. */
function carveChamber(
  canvas: LevelCanvas,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rng: RandomNumberGenerator,
): void {
  const phaseA = rng.int(628) / 100;
  const phaseB = rng.int(628) / 100;
  for (let y = cy - ry - 2; y <= cy + ry + 2; y++) {
    for (let x = cx - rx - 2; x <= cx + rx + 2; x++) {
      const angle = Math.atan2(y - cy, x - cx);
      const rim =
        1 +
        0.16 * Math.sin(angle * 3 + phaseA) +
        0.1 * Math.sin(angle * 5 + phaseB);
      if (Math.hypot((x - cx) / rx, (y - cy) / ry) <= rim)
        canvas.set(x, y, TileType.FLOOR);
    }
  }
}

/** Walk toward the target with sideways drift, three cells wide. */
function carveTunnel(
  canvas: LevelCanvas,
  from: Point,
  to: Point,
  rng: RandomNumberGenerator,
): void {
  let [x, y] = from;
  while (x !== to[0] || y !== to[1]) {
    const dx = to[0] - x;
    const dy = to[1] - y;
    const alongX = rng.int(Math.abs(dx) + Math.abs(dy)) < Math.abs(dx);
    if (rng.chance(0.25)) {
      // Drift stays inside the border, so the walk always has room to return.
      if (alongX)
        y += y > 3 && (y >= canvas.height - 4 || rng.chance(0.5)) ? -1 : 1;
      else x += x > 3 && (x >= canvas.width - 4 || rng.chance(0.5)) ? -1 : 1;
    } else if (alongX) x += Math.sign(dx);
    else y += Math.sign(dy);
    canvas.fill({ x: x - 1, y: y - 1, w: 3, h: 3 }, TileType.FLOOR);
  }
}

/** Wear away single-cell spurs and fill single-cell nicks. */
function smooth(canvas: LevelCanvas): void {
  const before = canvas.map.slice();
  for (let y = 1; y < canvas.height - 1; y++) {
    for (let x = 1; x < canvas.width - 1; x++) {
      let walls = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (before[x + dx + (y + dy) * canvas.width] === TileType.WALL)
            walls++;
      const index = x + y * canvas.width;
      if (before[index] === TileType.WALL && walls <= 3)
        canvas.set(x, y, TileType.FLOOR);
      else if (before[index] === TileType.FLOOR && walls >= 7)
        canvas.set(x, y, TileType.WALL);
    }
  }
}

/** Deep water in a shallow rim, with moss and glowcaps along the bank. */
function drawPool(
  canvas: LevelCanvas,
  cx: number,
  cy: number,
  rng: RandomNumberGenerator,
): void {
  const rx = 2 + rng.int(3);
  const ry = 2 + rng.int(2);
  for (let y = cy - ry - 2; y <= cy + ry + 2; y++) {
    for (let x = cx - rx - 2; x <= cx + rx + 2; x++) {
      if (canvas.get(x, y) !== TileType.FLOOR) continue;
      const reach = Math.hypot((x - cx) / (rx + 0.4), (y - cy) / (ry + 0.4));
      if (reach <= 0.55) canvas.set(x, y, TileType.WATER_DEEP);
      else if (reach <= 1) canvas.set(x, y, TileType.WATER_SHALLOW);
      else if (rng.chance(0.75))
        canvas.set(
          x,
          y,
          TileType.GRASS,
          rng.chance(0.18) ? MOSSY_GLOWCAPS : undefined,
        );
    }
  }
}

function drawMoss(
  canvas: LevelCanvas,
  cx: number,
  cy: number,
  rng: RandomNumberGenerator,
): void {
  const radius = 3 + rng.int(3);
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      const reach = Math.hypot(x - cx, y - cy) / radius;
      if (canvas.get(x, y) !== TileType.FLOOR || reach > 1) continue;
      if (reach < 0.5 || rng.chance(0.6))
        canvas.set(
          x,
          y,
          rng.chance(0.3) ? TileType.WEEDS : TileType.GRASS,
          undefined,
        );
      if (rng.chance(0.08)) canvas.set(x, y, TileType.GRASS, MOSSY_GLOWCAPS);
    }
  }
}

/** Stalagmites on an even lattice, where no two can touch, and lone glowcaps. */
function scatterDetail(
  canvas: LevelCanvas,
  stairs: readonly Point[],
  rng: RandomNumberGenerator,
): void {
  for (let y = 2; y < canvas.height - 2; y++) {
    for (let x = 2; x < canvas.width - 2; x++) {
      if (canvas.get(x, y) !== TileType.FLOOR || !farFrom(x, y, stairs, 5))
        continue;
      if (x % 2 === 0 && y % 2 === 0 && rng.chance(0.08))
        canvas.set(x, y, TileType.RUBBLE);
      else if (rng.chance(0.015)) canvas.set(x, y, TileType.FLOOR, GLOWCAPS);
    }
  }
}
