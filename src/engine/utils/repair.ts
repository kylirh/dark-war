import { GameState, TileType } from "../types";
import { isWallLikeTile } from "../core/tile-source";
import { idxFor, inBoundsFor } from "./helpers";
import {
  getStateDamageAtIndex,
  getStateTileAtIndex,
  setStateDamageAtIndex,
  setStateTileAtIndex,
} from "./state-tiles";

export function applyRepairAt(
  state: GameState,
  x: number,
  y: number,
): "hole" | "damaged" | false {
  if (!inBoundsFor(x, y, state.mapWidth, state.mapHeight)) return false;
  const tileIndex = idxFor(x, y, state.mapWidth);
  const tile = getStateTileAtIndex(state, tileIndex);

  if (tile === TileType.HOLE) {
    setStateTileAtIndex(state, tileIndex, TileType.FLOOR);
    setStateDamageAtIndex(state, tileIndex, 0);
    state.mapDirty = true;
    return "hole";
  }

  const damage = getStateDamageAtIndex(state, tileIndex);
  if (damage <= 0) return false;

  const isWallLike = isWallLikeTile(tile);
  const isFloor = tile === TileType.FLOOR;

  if (!isWallLike && !isFloor) return false;

  const repairAmount = 3;
  const newDamage = Math.max(0, damage - repairAmount);
  setStateDamageAtIndex(state, tileIndex, newDamage);

  // If we fully repaired a wall-like tile, update mapDirty so physics syncs
  if (isWallLike && newDamage === 0) {
    state.mapDirty = true;
  }

  return "damaged";
}
