/** Preserve access to the playtest's two repair locations. */
import {
  createWorkshopBuilder,
  WORKSHOP_BUILDER_ID,
} from "../core/actor-factory";
import { taurus, YARD } from "../entities/vehicle-entity";
import { GameState, EntityKind } from "../types";
import { findPath } from "../utils/pathfinding";
import { setPositionFromGrid } from "../utils/helpers";
import { overlapsCar } from "./vehicle-motion";
import { drySpot } from "./vehicle-seats";
import { endConversation } from "./simulation/conversation";

export function protectRepairSite(
  state: GameState,
  x: number,
  y: number,
): boolean {
  const car = taurus(state);
  if (!car) return false;
  if (overlapsCar(car, state.tiles, x * 32 + 16, y * 32 + 16, 16)) return true;
  const inYard = Math.abs(x - YARD.x) <= 1 && y >= 58 && y <= YARD.y + 2;
  return inYard || (x >= 14 && x <= 16 && y >= 56 && y <= 58);
}

export function ensureMechanic(state: GameState): void {
  const car = taurus(state);
  if (!car) return;
  const builder = state.entityManager.getById(WORKSHOP_BUILDER_ID);
  if (builder?.kind === EntityKind.MONSTER) {
    const lostOwner =
      builder.ownerId &&
      !state.players.some((p) => p.id === builder.ownerId && p.hp > 0);
    if (!lostOwner) {
      if (
        state.sim.nowTick % 40 ||
        (builder.gridX === 15 && builder.gridY === 56)
      )
        return;
      // Check terrain only. Temporary crowding and each player's fog must not move Marda.
      const cells = new Set<number>();
      for (let i = 0; i < state.mapWidth * state.mapHeight; i++) cells.add(i);
      if (
        findPath(
          15,
          56,
          builder.gridX,
          builder.gridY,
          state.tiles,
          cells,
          [],
          true,
        )
      )
        return;
    }
    builder.ownerId = undefined;
    builder.velocityX = builder.velocityY = 0;
    setPositionFromGrid(builder, ...drySpot(state, car, 15, 56));
    builder.physicsBody?.setPosition(builder.worldX, builder.worldY);
    return;
  }
  for (const [id, session] of state.conversations) {
    if (session.speakerId === WORKSHOP_BUILDER_ID) endConversation(state, id);
  }
  const replacement = createWorkshopBuilder(15, 56);
  setPositionFromGrid(replacement, ...drySpot(state, car, 15, 56));
  state.entityManager.spawn(replacement);
}
