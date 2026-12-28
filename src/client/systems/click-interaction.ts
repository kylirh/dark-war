/** Route finding for a clicked person, sign, fixture, item or gravestone. */

import { EntityKind, TileType, type GameState } from "../../engine/types";
import { EIGHT_WAY_DIRECTIONS } from "../../engine/utils/helpers";
import { findPath } from "../../engine/utils/pathfinding";
import { wrapValue } from "../../engine/utils/wrap";

export type ClickInteraction = {
  kind: "sign" | "npc" | "fixture" | "pickup" | "memorial";
  gridX: number;
  gridY: number;
  id?: string;
};

/**
 * Shortest route to a cell the target can be used from, or null when there is
 * none. Items are collected from their own cell, fixtures from a side, and
 * everything else from any neighboring cell.
 */
export function findInteractionRoute(
  state: GameState,
  target: ClickInteraction,
): [number, number][] | null {
  const { player, tiles, mapWidth, mapHeight } = state;
  const { gridX, gridY, kind } = target;
  const wraps = state.levelKind === "outside";

  let path: [number, number][] | null = null;
  const offsets = kind === "pickup" ? [[0, 0]] : EIGHT_WAY_DIRECTIONS;
  for (const [ox, oy] of offsets) {
    if (kind === "fixture" && Math.abs(ox) + Math.abs(oy) !== 1) continue;
    const x = wraps ? wrapValue(gridX + ox, mapWidth) : gridX + ox;
    const y = wraps ? wrapValue(gridY + oy, mapHeight) : gridY + oy;
    if (
      !tiles.passable(x, y) ||
      tiles.getTile(x, y) === TileType.HOLE ||
      state.entities.some(
        (entity) =>
          entity.kind === EntityKind.MONSTER &&
          entity.gridX === x &&
          entity.gridY === y,
      )
    )
      continue;
    // findPath reports no route to the cell it starts from. An item there only
    // needs a step to the middle of the cell, which is within pickup range.
    if (kind === "pickup" && player.gridX === x && player.gridY === y) {
      return [[x, y]];
    }
    const route = findPath(
      player.gridX,
      player.gridY,
      x,
      y,
      tiles,
      state.explored,
      state.entities,
      wraps,
    );
    if (route && (!path || route.length < path.length)) path = route;
  }
  return path;
}
