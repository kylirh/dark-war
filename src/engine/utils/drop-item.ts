/** Keep loose items off reserved foundations and walk-up service cells. */
import { resolveWorldLanding } from "../core/world-transition";
import { ItemEntity } from "../entities/item-entity";
import { GameState } from "../types";
import { setPositionFromGrid } from "./helpers";
import { wrapValue } from "./wrap";

/** Keep exact drop coordinates except when they intersect a constructed site. */
export function spawnLooseItem(state: GameState, item: ItemEntity): void {
  const plane = state.worldPlane;
  if (plane?.reservations?.size) {
    const x = wrapValue(item.gridX, plane.width),
      y = wrapValue(item.gridY, plane.height);
    if (plane.reservations.has(plane.indexFor(x, y))) {
      const landing = resolveWorldLanding(
        {
          tiles: plane,
          wraps: true,
          start: state.playerStart,
          stairsUp: state.stairsUp,
          stairsDown: state.stairsDown,
        },
        {
          spaceId: state.worldSpaceId,
          planeId: state.worldPlaneId,
          entry: "same",
        },
        [x, y],
        (tx, ty) => plane.reservations.has(plane.indexFor(tx, ty)),
      );
      if (landing) setPositionFromGrid(item, ...landing);
    }
  }
  state.entityManager.spawn(item);
}
