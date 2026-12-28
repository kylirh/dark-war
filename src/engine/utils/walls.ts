import { planeBelow } from "../core/area-regions";
import { protectRepairSite } from "../systems/vehicle-recovery";
import {
  FLOOR_MAX_DAMAGE,
  GameState,
  ItemType,
  TileType,
  WALL_MAX_DAMAGE,
} from "../types";
import { isWallLikeTile } from "../core/tile-source";
import { ItemEntity } from "../entities/item-entity";
import { SoundEffect } from "../content/sound-effects";
import { queueTileSound } from "./sound-cues";
import { RNG } from "./rng";
import { idxFor, inBoundsFor } from "./helpers";
import {
  getStateDamageAtIndex,
  getStateTileAtIndex,
  setStateDamageAtIndex,
  setStateTileAtIndex,
} from "./state-tiles";

/** A destroyed wall leaves rubble behind (and sometimes a throwable rock). */
function spawnRubble(state: GameState, x: number, y: number): void {
  // Some headless/test states have no entity manager — nothing to drop into.
  if (typeof state.entityManager?.spawn !== "function") return;
  state.entityManager.spawn(new ItemEntity(x, y, ItemType.RUBBLE_CHUNK));
  if (RNG.chance(0.35)) {
    state.entityManager.spawn(new ItemEntity(x, y, ItemType.ROCK));
  }
}

export function applyWallDamageAtIndex(
  state: GameState,
  tileIndex: number,
  amount: number,
): boolean {
  if (tileIndex < 0 || tileIndex >= state.mapWidth * state.mapHeight) {
    return false;
  }
  if (state.worldPlane?.reservations?.has(tileIndex)) return false;
  const width = state.mapWidth;
  const height = state.mapHeight;
  const x = tileIndex % width;
  const y = Math.floor(tileIndex / width);
  if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
    return false;
  }
  const tile = getStateTileAtIndex(state, tileIndex);
  // Holowalls are indestructible — no damage ever accrues. Callers that want to
  // surface "The holowall vibrates and shimmers." should check the tile first.
  if (tile === TileType.HOLOWALL) return false;
  const isFloor = tile === TileType.FLOOR;

  const isWallLike = isWallLikeTile(tile);

  if (!isWallLike && !isFloor) return false;
  // Bedrock has no plane below it, so its floor never wears through.
  if (
    isFloor &&
    planeBelow({ spaceId: state.worldSpaceId, planeId: state.worldPlaneId }) ===
      null
  )
    return false;

  const current = getStateDamageAtIndex(state, tileIndex);
  const maxDamage = isFloor ? FLOOR_MAX_DAMAGE : WALL_MAX_DAMAGE;
  const next = Math.min(maxDamage, current + amount);
  if (isFloor && next === maxDamage && protectRepairSite(state, x, y))
    return false;
  setStateDamageAtIndex(state, tileIndex, next);

  if (next >= maxDamage) {
    if (isFloor) {
      setStateTileAtIndex(state, tileIndex, TileType.HOLE);
      if (!state.holeCreatedTiles) {
        state.holeCreatedTiles = new Set();
      }
      state.holeCreatedTiles.add(tileIndex);
    } else {
      setStateTileAtIndex(state, tileIndex, TileType.FLOOR);
    }
    setStateDamageAtIndex(state, tileIndex, 0);
    queueTileSound(state, SoundEffect.WALL_CRUMBLE, x, y);
    if (isWallLike) {
      state.mapDirty = true;
      spawnRubble(state, x, y);
    }
    return true;
  }

  return true;
}

export function applyWallDamageAt(
  state: GameState,
  x: number,
  y: number,
  amount: number,
): boolean {
  if (!inBoundsFor(x, y, state.mapWidth, state.mapHeight)) return false;
  return applyWallDamageAtIndex(state, idxFor(x, y, state.mapWidth), amount);
}
