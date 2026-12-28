/**
 * Drawing surface shared by the themed level generators: a scalar tile map plus
 * dressing, a border that can never be opened, and a final pass that joins any
 * open ground a layout happened to cut off.
 */

import { TILE_DEFINITIONS, TileType } from "../types";
import { idxFor, inBoundsFor } from "../utils/helpers";
import type { CellDressing, Rect } from "./dungeon-generator";

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Rewriting a tile always clears its dressing. */
export class LevelCanvas {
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

  /** Whether a cell lies inside the sealed border. */
  inside(x: number, y: number): boolean {
    return x >= 1 && y >= 1 && x < this.width - 1 && y < this.height - 1;
  }

  /** Write one tile. The sealed border is never writable. */
  set(x: number, y: number, tile: TileType, dressing?: CellDressing): void {
    if (!this.inside(x, y)) return;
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

  /** Whether a player can walk here without a tool or a keycard. */
  walkable(index: number): boolean {
    const tile = this.map[index];
    return tile === TileType.DOOR_CLOSED || !TILE_DEFINITIONS[tile].block;
  }

  /**
   * Make every open cell reachable from `start`. Pockets smaller than
   * `minPocket` are filled in, and larger ones get the shortest passage that
   * opens the fewest blocked cells.
   */
  connect(start: readonly [number, number], minPocket = 12): void {
    const reached = new Uint8Array(this.map.length);
    this.flood(idxFor(start[0], start[1], this.width), reached);
    for (let index = 0; index < this.map.length; index++) {
      if (reached[index] || !this.walkable(index)) continue;
      const pocket = this.flood(index, new Uint8Array(this.map.length));
      if (pocket.length < minPocket) {
        for (const cell of pocket)
          this.set(
            cell % this.width,
            Math.floor(cell / this.width),
            TileType.WALL,
          );
        continue;
      }
      this.tunnel(pocket, reached);
      this.flood(index, reached);
    }
  }

  /** Mark and return the walkable region around one cell. */
  private flood(from: number, seen: Uint8Array): number[] {
    if (seen[from]) return [];
    seen[from] = 1;
    const cells = [from];
    for (let head = 0; head < cells.length; head++) {
      for (const next of this.neighbors(cells[head])) {
        if (seen[next] || !this.walkable(next)) continue;
        seen[next] = 1;
        cells.push(next);
      }
    }
    return cells;
  }

  private neighbors(index: number): number[] {
    const x = index % this.width;
    const y = Math.floor(index / this.width);
    return STEPS.filter(([dx, dy]) => this.inside(x + dx, y + dy)).map(
      ([dx, dy]) => idxFor(x + dx, y + dy, this.width),
    );
  }

  /** Zero-one search from a pocket to reached ground, then open that path. */
  private tunnel(pocket: readonly number[], reached: Uint8Array): void {
    const cost = new Int32Array(this.map.length).fill(-1);
    const parent = new Int32Array(this.map.length).fill(-1);
    let layer = [...pocket];
    for (const cell of layer) cost[cell] = 0;
    for (let price = 0; layer.length > 0; price++) {
      const nextLayer: number[] = [];
      for (let head = 0; head < layer.length; head++) {
        const cell = layer[head];
        if (cost[cell] !== price) continue;
        if (reached[cell]) {
          for (let step = cell; step !== -1; step = parent[step])
            if (!this.walkable(step))
              this.set(
                step % this.width,
                Math.floor(step / this.width),
                TileType.FLOOR,
              );
          return;
        }
        for (const next of this.neighbors(cell)) {
          const open = this.walkable(next);
          const nextCost = price + Number(!open);
          if (cost[next] !== -1 && cost[next] <= nextCost) continue;
          cost[next] = nextCost;
          parent[next] = cell;
          (open ? layer : nextLayer).push(next);
        }
      }
      layer = nextLayer;
    }
  }
}

/** Euclidean spacing helper for scattering features apart from each other. */
export function farFrom(
  x: number,
  y: number,
  points: readonly (readonly [number, number])[],
  distance: number,
): boolean {
  return points.every(([px, py]) => Math.hypot(x - px, y - py) >= distance);
}
