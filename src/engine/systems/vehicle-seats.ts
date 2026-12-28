/** Authoritative interaction, access checks and occupied player poses. */
import { VehicleEntity, taurus, YARD } from "../entities/vehicle-entity";
import { SoundEffect } from "../content/sound-effects";
import { queueWorldSound } from "../utils/sound-cues";
import { SIM_DT_MS } from "./simulation/constants";
import { EntityKind, GameState, Player, TileType } from "../types";
import { emitPlayerAlert } from "../utils/player-alerts";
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
  reserved: readonly [number, number][] = [],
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
      !reserved.some(([rx, ry]) => rx === x && ry === y) &&
      safeFoot(state, car, x, y)
    )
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

function timer(state: GameState, car: VehicleEntity): number {
  return state.multiplayer.mode === "online" ? car.hostTick : state.sim.nowTick;
}

/** Queued before the exit, which can move an abandoned car to the yard. */
function queueExitSound(state: GameState, car: VehicleEntity): void {
  const last = car.seats.length === 1;
  const effect = last ? SoundEffect.CAR_STOP : SoundEffect.CAR_DOOR;
  queueWorldSound(state, effect, car);
}

export function interactCar(state: GameState, player: Player): string {
  const car = taurus(state);
  if (!car || player.hp <= 0 || player.resting || player.fallDistance)
    return "Taurus unavailable.";
  if (car.seats.includes(player.id)) {
    if (!stopped(car)) {
      if (car.seats[0] === player.id || car.handingOver)
        return "Brake to a stop before exiting.";
      const start = car.requests.get(player.id);
      if (start === undefined) {
        car.requests.set(player.id, timer(state, car));
        emitPlayerAlert(state, "Passenger wants to get out. Please stop.", {
          audiencePlayerIds: [car.seats[0]],
        });
      } else if ((timer(state, car) - start) * SIM_DT_MS >= 10000) {
        queueExitSound(state, car);
        releaseRider(state, car, player);
        return "Exited safely.";
      }
      return "Stop requested. Interact again after ten seconds to exit safely.";
    }
    const exit =
      carSurface(car, state.tiles) > 0.55 && exitPosition(state, car);
    if (!exit) {
      const start = car.requests.get(player.id) ?? timer(state, car);
      car.requests.set(player.id, start);
      if ((timer(state, car) - start) * SIM_DT_MS < 5000)
        return "No dry exit. Wait five seconds and interact again to exit safely.";
    }
    queueExitSound(state, car);
    releaseRider(state, car, player, exit || undefined);
    return "Parked.";
  }
  if (!stopped(car)) return "Wait for the car to stop.";
  if (!inReach(state, player, car)) return "Move closer to the Taurus.";
  if (!car.condition) {
    if (!player.repairKit) return "Ask Marda by MegaCorp for a repair kit.";
    player.repairKit = false;
    car.condition = 100;
    car.contacts.clear();
    queueWorldSound(state, SoundEffect.CAR_REPAIR, car);
    return "Taurus repaired. Interact again to drive.";
  }
  if (car.seats.length >= 4) return "Car full.";
  if (car.seats.length) {
    car.seats.push(player.id);
    syncRiders(state, car);
    queueWorldSound(state, SoundEffect.CAR_DOOR, car);
    return "Hover Taurus · Passenger";
  }
  car.requests.clear();
  car.seats.push(player.id);
  car.generation++;
  car.controls = PARK;
  syncRiders(state, car);
  queueWorldSound(state, SoundEffect.CAR_START, car);
  return "Hover Taurus · Driver";
}

/** A dry footprint clear of the car and of other actors, including across seams. */
export function safeFoot(
  state: GameState,
  car: VehicleEntity,
  x: number,
  y: number,
  clearance = 9,
): boolean {
  if (
    !state.tiles.passable(x, y) ||
    state.portals.some(({ source }) => source.x === x && source.y === y) ||
    [TileType.HOLE, TileType.STAIRS_UP, TileType.STAIRS_DOWN].includes(
      state.tiles.getTile(x, y),
    )
  )
    return false;
  const wx = x * 32 + 16,
    wy = y * 32 + 16;
  if (overlapsCar(car, state.tiles, wx, wy, clearance)) return false;
  return !state.entities.some(
    (e) =>
      (e.kind === EntityKind.MONSTER || e.kind === EntityKind.PLAYER) &&
      Math.abs(wrapDelta(wx, e.worldX, state.mapWidth * 32)) < 20 &&
      Math.abs(wrapDelta(wy, e.worldY, state.mapHeight * 32)) < 20,
  );
}

/** Resolve a forced exit, death drop or emergency landing on dry ground. */
export function drySpot(
  state: GameState,
  car: VehicleEntity,
  cx: number,
  cy: number,
  clearance = 9,
): [number, number] {
  for (
    let radius = 0;
    radius <= Math.max(state.mapWidth, state.mapHeight) / 2;
    radius++
  ) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const x = wrapValue(cx + dx, state.mapWidth),
          y = wrapValue(cy + dy, state.mapHeight);
        if (!stopped(car)) {
          const rx = wrapDelta(car.worldX, x * 32 + 16, state.mapWidth * 32),
            ry = wrapDelta(car.worldY, y * 32 + 16, state.mapHeight * 32);
          if (rx * car.velocityX + ry * car.velocityY > 0) continue;
        }
        if (safeFoot(state, car, x, y, clearance)) return [x, y];
      }
    }
  }
  throw new Error("No safe landing on Baddlar");
}

/** Reuse the existing car, including any damage. */
export function recoverCar(state: GameState, car: VehicleEntity): void {
  car.velocityX = car.velocityY = 0;
  car.facingAngle = -Math.PI / 2;
  setPositionFromGrid(car, YARD.x, YARD.y);
  car.contacts.clear();
  car.controls = PARK;
  car.generation++;
  car.requests.clear();
  car.handingOver = false;
  car.parkedSince = timer(state, car);
  for (const actor of state.entities) {
    if (
      (actor.kind === EntityKind.PLAYER || actor.kind === EntityKind.MONSTER) &&
      !car.seats.includes(actor.id) &&
      overlapsCar(car, state.tiles, actor.worldX, actor.worldY, 12)
    ) {
      setPositionFromGrid(actor, ...drySpot(state, car, YARD.x, YARD.y, 13));
      actor.physicsBody?.setPosition(actor.worldX, actor.worldY);
    }
  }
  syncRiders(state, car);
}

export function releaseRider(
  state: GameState,
  car: VehicleEntity,
  player: Player,
  exit?: [number, number],
): void {
  const index = car.seats.indexOf(player.id);
  if (index < 0) return;
  car.seats.splice(index, 1);
  car.requests.delete(player.id);
  if (index === 0) {
    car.controls = PARK;
    car.handingOver = car.seats.length > 0 && !stopped(car);
    car.generation++;
  }
  player.velocityX = player.velocityY = 0;
  setPositionFromGrid(
    player,
    ...(exit ??
      drySpot(state, car, car.gridX, car.gridY, stopped(car) ? 9 : 44)),
  );
  if (!car.seats.length) {
    car.handingOver = false;
    car.velocityX = car.velocityY = 0;
    car.parkedSince = timer(state, car);
    if (
      carSurface(car, state.tiles) <= 0.55 ||
      (!inReach(state, player, car) && !exitPosition(state, car))
    )
      recoverCar(state, car);
  }
}

export function resetStuckCar(state: GameState): string {
  const car = taurus(state);
  if (!car) return "Return to Baddlar first.";
  if (
    car.seats.length ||
    !stopped(car) ||
    (timer(state, car) - car.parkedSince) * SIM_DT_MS < 10000
  )
    return "Leave the Taurus empty and stopped for ten seconds.";
  recoverCar(state, car);
  return "Taurus returned to the salvage yard.";
}
