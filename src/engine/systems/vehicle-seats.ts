/** Authoritative interaction, access checks and occupied player poses. */
import { VehicleEntity, taurus } from "../entities/vehicle-entity";
import { EntityKind, GameState, Player, TileType } from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { wrapDelta, wrapValue } from "../utils/wrap";
import { carSurface, overlapsCar, PARK, stopped } from "./vehicle-motion";

/** Reach the nearest side of the body without reaching through a wall. */
export function inReach(
  state: GameState,
  player: Player,
  car: VehicleEntity,
): boolean {
  if (!overlapsCar(car, state.tiles, player.worldX, player.worldY, 32))
    return false;
  const dx = wrapDelta(player.worldX, car.worldX, state.mapWidth * 32);
  const dy = wrapDelta(player.worldY, car.worldY, state.mapHeight * 32);
  for (let i = 1; i < 8; i++) {
    const x = wrapValue(
      Math.floor((player.worldX + (dx * i) / 8) / 32),
      state.mapWidth,
    );
    const y = wrapValue(
      Math.floor((player.worldY + (dy * i) / 8) / 32),
      state.mapHeight,
    );
    if (
      !state.tiles.passable(x, y) ||
      state.tiles.getTile(x, y) === TileType.HOLE
    )
      return false;
  }
  return true;
}

export function exitPosition(
  state: GameState,
  car: VehicleEntity,
): [number, number] | undefined {
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
    [-1, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
  ]) {
    const x = wrapValue(car.gridX + dx, state.mapWidth);
    const y = wrapValue(car.gridY + dy, state.mapHeight);
    const tile = state.tiles.getTile(x, y);
    if (
      !state.tiles.canTraverse(car.gridX, car.gridY, x, y, true) ||
      [TileType.HOLE, TileType.STAIRS_DOWN, TileType.STAIRS_UP].includes(
        tile,
      ) ||
      overlapsCar(car, state.tiles, x * 32 + 16, y * 32 + 16, 8)
    )
      continue;
    if (
      state.entities.some(
        (e) =>
          (e.kind === EntityKind.MONSTER || e.kind === EntityKind.PLAYER) &&
          e.gridX === x &&
          e.gridY === y,
      )
    )
      continue;
    return [x, y];
  }
  return undefined;
}

export function syncRiders(state: GameState, car: VehicleEntity): void {
  for (const player of state.players) {
    if (!car.seats.includes(player.id)) continue;
    player.prevWorldX = car.prevWorldX;
    player.prevWorldY = car.prevWorldY;
    player.worldX = car.worldX;
    player.worldY = car.worldY;
    player.velocityX = player.velocityY = 0;
  }
}

export function interactCar(state: GameState, player: Player): string {
  const car = taurus(state);
  if (!car || player.hp <= 0 || player.resting || player.fallDistance)
    return "Taurus unavailable.";
  if (!stopped(car)) return "Wait for the car to stop.";
  if (car.seats.includes(player.id)) {
    const exit =
      carSurface(car, state.tiles) > 0.55 && exitPosition(state, car);
    if (!exit) return "No dry exit. Move to open ground.";
    car.seats = [];
    car.generation++;
    car.controls = PARK;
    setPositionFromGrid(player, ...exit);
    return "Parked.";
  }
  if (!inReach(state, player, car)) return "Move closer to the Taurus.";
  if (!car.condition) {
    if (!player.repairKit) return "Ask Marda by MegaCorp for a repair kit.";
    player.repairKit = false;
    car.condition = 100;
    return "Taurus repaired. Interact again to drive.";
  }
  if (car.seats.length) return "Driver seat occupied.";
  car.seats.push(player.id);
  car.generation++;
  car.controls = PARK;
  syncRiders(state, car);
  return "Hover Taurus · Driver";
}
