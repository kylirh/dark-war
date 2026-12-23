/**
 * Grid routing shared by every walking worker: a breadth-first next step toward
 * a cell, and a search for the nearest repair a walker can actually reach.
 */

import { GameState, Monster, TileType, CELL_CONFIG } from "../../types";
import { idxFor, inBoundsFor, EIGHT_WAY_DIRECTIONS } from "../../utils/helpers";
import {
  getStateDamageAtIndex,
  getStateTileAtIndex,
} from "../../utils/state-tiles";
import { UTILITY_BOT_SPEED } from "./constants";

/**
 * Reused BFS parent buffer, so a search costs no allocation.
 *
 * Grows to the largest map seen and is never released. The reset on every
 * handout is what makes reuse safe: a leftover entry from an earlier search —
 * or from another `Game` in the same process, since the multiplayer server
 * runs one per world plane — can never be read as visited. `-1` is unvisited
 * and `-2` marks the start, so an index of `0` stays usable as a real parent.
 *
 * Not reentrant: one search must finish before the next begins. Both callers
 * are plain synchronous loops, so that holds today — a BFS that came to call
 * back into another would silently corrupt both.
 */
let sharedBotNextStepParent: Int32Array | null = null;
function getSharedBotNextStepParent(size: number): Int32Array {
  if (!sharedBotNextStepParent || sharedBotNextStepParent.length < size) {
    sharedBotNextStepParent = new Int32Array(size);
  }
  sharedBotNextStepParent.fill(-1);
  return sharedBotNextStepParent;
}

/**
 * BFS to find the next grid step the utility bot should take toward (toX, toY).
 * Ignores FOV — the bot is omniscient.
 * If (toX, toY) is impassable, navigates to the nearest adjacent passable tile.
 * Returns null when already adjacent or no path exists.
 */
function botNextStep(
  state: GameState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): [number, number] | null {
  const { mapWidth: w, mapHeight: h, tiles } = state;

  // If target is impassable (or a hole), find the closest adjacent passable tile
  let goalX = toX,
    goalY = toY;
  if (!tiles.passable(toX, toY) || tiles.getTile(toX, toY) === TileType.HOLE) {
    let bestDsq = Infinity;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as [number, number][]) {
      const nx = toX + dx,
        ny = toY + dy;
      if (inBoundsFor(nx, ny, w, h) && tiles.passable(nx, ny)) {
        const dsq = (nx - fromX) ** 2 + (ny - fromY) ** 2;
        if (dsq < bestDsq) {
          bestDsq = dsq;
          goalX = nx;
          goalY = ny;
        }
      }
    }
    if (bestDsq === Infinity) return null;
  }

  if (fromX === goalX && fromY === goalY) return null;

  const startIdx = idxFor(fromX, fromY, w);
  const goalIdx = idxFor(goalX, goalY, w);
  const parent = getSharedBotNextStepParent(w * h);
  parent[startIdx] = -2; // use -2 as start marker so -1 can mean unvisited
  const queue: number[] = [startIdx];
  let queueHead = 0;

  let found = false;
  outer: while (queueHead < queue.length) {
    const cur = queue[queueHead++];
    const cx = cur % w,
      cy = Math.floor(cur / w);
    for (const [dx, dy] of EIGHT_WAY_DIRECTIONS) {
      const nx = cx + dx,
        ny = cy + dy;
      if (!inBoundsFor(nx, ny, w, h)) continue;
      const nIdx = idxFor(nx, ny, w);
      if (parent[nIdx] !== -1) continue;
      if (!tiles.passable(nx, ny)) continue;
      if (!tiles.canTraverse(cx, cy, nx, ny)) continue;
      if (tiles.getTile(nx, ny) === TileType.HOLE) continue;
      parent[nIdx] = cur;
      if (nIdx === goalIdx) {
        found = true;
        break outer;
      }
      queue.push(nIdx);
    }
  }

  if (!found) return null;

  // Trace back to the first step after start
  let cur = goalIdx;
  while (parent[cur] !== startIdx) {
    const p = parent[cur];
    // -1 is unvisited (no path reached the goal), -2 is the start itself.
    if (p === -1 || p === -2) return null;
    cur = p;
  }
  return [cur % w, Math.floor(cur / w)];
}

/** Steer an entity toward a grid cell using a BFS next-step. */
export function steerTowardGrid(
  state: GameState,
  monster: Monster,
  toGridX: number,
  toGridY: number,
  speed: number = UTILITY_BOT_SPEED,
): boolean {
  const step = botNextStep(
    state,
    monster.gridX,
    monster.gridY,
    toGridX,
    toGridY,
  );
  if (!step) {
    monster.velocityX = 0;
    monster.velocityY = 0;
    return false;
  }
  const [sx, sy] = step;
  const swx = sx * CELL_CONFIG.w + CELL_CONFIG.w / 2;
  const swy = sy * CELL_CONFIG.h + CELL_CONFIG.h / 2;
  const dx = swx - monster.worldX;
  const dy = swy - monster.worldY;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 2) {
    monster.velocityX = 0;
    monster.velocityY = 0;
  } else {
    monster.velocityX = (dx / d) * speed;
    monster.velocityY = (dy / d) * speed;
    monster.facingAngle = Math.atan2(dy, dx);
  }
  return true;
}

/** Reused BFS visited buffer. Same contract as the parent buffer above. */
let sharedFindNearestVisited: Uint8Array | null = null;
function getSharedFindNearestVisited(size: number): Uint8Array {
  if (!sharedFindNearestVisited || sharedFindNearestVisited.length < size) {
    sharedFindNearestVisited = new Uint8Array(size);
  }
  sharedFindNearestVisited.fill(0);
  return sharedFindNearestVisited;
}

/** Whether a worker could mend this cell: a hole, or a damaged floor or wall. */
export function isRepairableCell(state: GameState, index: number): boolean {
  const tile = getStateTileAtIndex(state, index);
  return (
    tile === TileType.HOLE ||
    ((tile === TileType.FLOOR ||
      tile === TileType.WALL ||
      tile === TileType.DOOR_CLOSED ||
      tile === TileType.DOOR_OPEN ||
      tile === TileType.DOOR_LOCKED) &&
      getStateDamageAtIndex(state, index) > 0)
  );
}

/**
 * BFS from the bot's position through passable non-hole tiles.
 * Returns the coordinates of the nearest repair target that is actually
 * reachable (has a traversable path to its neighbor). Omniscient — no FOV check.
 */
export function findNearestReachableRepairTarget(
  state: GameState,
  fromX: number,
  fromY: number,
  acceptsTarget: (x: number, y: number) => boolean = () => true,
): [number, number] | null {
  const { mapWidth: w, mapHeight: h, tiles } = state;

  const visited = getSharedFindNearestVisited(w * h);
  const queue: number[] = [];
  let queueHead = 0;
  const startIdx = idxFor(fromX, fromY, w);
  queue.push(startIdx);
  visited[startIdx] = 1;

  while (queueHead < queue.length) {
    const cur = queue[queueHead++];
    const cx = cur % w,
      cy = Math.floor(cur / w);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as [number, number][]) {
      const nx = cx + dx,
        ny = cy + dy;
      if (!inBoundsFor(nx, ny, w, h)) continue;
      const nIdx = idxFor(nx, ny, w);
      if (visited[nIdx] !== 0) continue;
      visited[nIdx] = 1;

      if (acceptsTarget(nx, ny) && isRepairableCell(state, nIdx))
        return [nx, ny];

      // Traverse through passable, non-hole floor tiles only
      if (
        tiles.canTraverse(cx, cy, nx, ny) &&
        tiles.getTile(nx, ny) !== TileType.HOLE
      ) {
        queue.push(nIdx);
      }
    }
  }

  return null;
}
