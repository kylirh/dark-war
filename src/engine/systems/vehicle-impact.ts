/** Host-only contact effects for the surface Taurus. */
import { VehicleEntity } from "../entities/vehicle-entity";
import {
  EntityKind,
  EventType,
  GameState,
  MonsterType,
  TileType,
  WALL_MAX_DAMAGE,
} from "../types";
import { minedItemForTile } from "../content/block-defs";
import { SoundEffect } from "../content/sound-effects";
import { queueTileSound, queueWorldSound } from "../utils/sound-cues";
import { StructureType, FixtureType } from "../core/world-semantics";
import { applyWallDamageAt } from "../utils/walls";
import { editStateCell, setStateDamageAtIndex } from "../utils/state-tiles";
import { emitPlayerAlert } from "../utils/player-alerts";
import { wrapDelta } from "../utils/wrap";
import { pushEvent } from "./simulation/sim-helpers";
import {
  CarPose,
  carSurface,
  driveCar,
  overlapsCar,
  stopped,
} from "./vehicle-motion";
import { exitPosition, recoverCar, releaseRider } from "./vehicle-seats";

/** Impact recording for each condition loss a contact can cause. */
const CRASH_SOUNDS: Partial<Record<number, SoundEffect>> = {
  2: SoundEffect.CAR_CRASH_LIGHT,
  10: SoundEffect.CAR_CRASH,
  25: SoundEffect.CAR_CRASH_HEAVY,
};
const CRASH_EARSHOT_PX = 32 * 28;

/** Metal for lamps and fences, wood for trees, rubble for buildings. */
function breakSound(tile: TileType): SoundEffect {
  if (tile === TileType.TREE) return SoundEffect.WOOD_BREAK;
  if (tile === TileType.BUILDING) return SoundEffect.WALL_CRUMBLE;
  return SoundEffect.METAL_BREAK;
}

function hitStructure(
  state: GameState,
  x: number,
  y: number,
  amount: number,
): void {
  if (state.portals.some(({ source }) => source.x === x && source.y === y))
    return;
  const index = state.worldPlane.indexFor(x, y);
  if (state.worldPlane.reservations.has(index)) return;
  const tile = state.tiles.getTile(x, y);
  const layers = state.worldPlane.layers;
  if (
    layers.structure[index] === StructureType.WALL ||
    tile === TileType.DOOR_CLOSED ||
    tile === TileType.DOOR_LOCKED
  ) {
    applyWallDamageAt(state, x, y, amount);
  } else if (
    minedItemForTile(tile) !== null &&
    [TileType.BUILDING, TileType.FENCE, TileType.TREE, TileType.LIGHT].includes(
      tile,
    )
  ) {
    const damage = layers.damage[index] + amount;
    if (damage < WALL_MAX_DAMAGE) setStateDamageAtIndex(state, index, damage);
    else {
      editStateCell(state, x, y, {
        ...(tile === TileType.LIGHT
          ? { fixture: FixtureType.NONE }
          : { structure: StructureType.NONE }),
        damage: 0,
      });
      queueTileSound(state, breakSound(tile), x, y);
      state.mapDirty = true;
    }
  }
}

/** Estimate closing velocity on the nearest face including corner rotation. */
function closingSpeed(
  state: GameState,
  car: VehicleEntity,
  pose: CarPose,
  x: number,
  y: number,
  vx: number,
  vy: number,
): number {
  const dx = wrapDelta(car.worldX, x, state.mapWidth * 32),
    dy = wrapDelta(car.worldY, y, state.mapHeight * 32);
  const c = Math.cos(pose.facingAngle),
    s = Math.sin(pose.facingAngle);
  const along = dx * c + dy * s,
    across = dy * c - dx * s;
  const speedX = pose.velocityX - vx,
    speedY = pose.velocityY - vy;
  const speed =
    Math.abs(along) - 24 > Math.abs(across) - 12
      ? (speedX * c + speedY * s) * Math.sign(along)
      : (speedY * c - speedX * s) * Math.sign(across);
  const travel = Math.hypot(
    wrapDelta(car.worldX, pose.worldX, state.mapWidth * 32),
    wrapDelta(car.worldY, pose.worldY, state.mapHeight * 32),
  );
  const spin =
    travel > 0
      ? (Math.abs(wrapDelta(car.facingAngle, pose.facingAngle, Math.PI * 2)) *
          Math.hypot(pose.velocityX, pose.velocityY)) /
        travel
      : 0;
  return Math.max(0, speed + spin * 12);
}

/** Stop at the first obstructed substep. Damage each contacted target once. */
export function moveTaurus(
  state: GameState,
  car: VehicleEntity,
  dt: number,
): void {
  if (
    !car.condition ||
    !car.seats.length ||
    (!car.contacts.size &&
      stopped(car) &&
      (!car.controls.throttle || car.controls.brake))
  )
    return;
  const wasStopped = stopped(car);
  const actors = state.entities
    .filter(
      (e) =>
        (e.kind === EntityKind.MONSTER || e.kind === EntityKind.PLAYER) &&
        e.hp > 0 &&
        !car.seats.includes(e.id),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const contacts = new Set<string>();
  let loss = 0;
  function hit(key: string, speed: number): number {
    contacts.add(key);
    if (car.contacts.has(key) || speed <= 0) return 0;
    const band = speed > 300 ? 2 : speed > 120 ? 1 : 0;
    loss = Math.max(loss, [2, 10, 25][band]);
    return band + 1;
  }
  driveCar(car, car.controls, dt, state.tiles, (pose) => {
    carSurface(pose, state.tiles, (x, y) => {
      const band = hit(
        "tile:" + state.worldPlane.indexFor(x, y),
        closingSpeed(state, car, pose, x * 32 + 16, y * 32 + 16, 0, 0),
      );
      if (band) hitStructure(state, x, y, [0, 1, 3, 5][band]);
    });
    for (const actor of actors) {
      const radius =
        actor.kind === EntityKind.MONSTER &&
        actor.type === MonsterType.TRI_CORNE
          ? 12
          : 8;
      if (!overlapsCar(pose, state.tiles, actor.worldX, actor.worldY, radius))
        continue;
      if (!closingSpeed(state, car, pose, actor.worldX, actor.worldY, 0, 0))
        continue;
      const speed = closingSpeed(
        state,
        car,
        pose,
        actor.worldX,
        actor.worldY,
        actor.velocityX,
        actor.velocityY,
      );
      if (speed <= 0) continue;
      const band = hit(actor.id, speed);
      if (band)
        pushEvent(state, {
          type: EventType.DAMAGE,
          data: {
            type: "DAMAGE",
            targetId: actor.id,
            sourceId: car.seats[0],
            amount: [0, 1, 3, 6][band],
            knockbackX: pose.velocityX,
            knockbackY: pose.velocityY,
            knockbackDistance: 8,
          },
        });
    }
    return contacts.size > 0;
  });
  // A two-pixel sweep can stop just shy of contact. Require real separation
  // before another nudge into the same obstacle can inflict damage.
  for (const key of car.contacts) {
    const actor = state.entityManager.getById(key);
    const index = Number(key.slice(5));
    const x = actor?.worldX ?? (index % state.mapWidth) * 32 + 16;
    const y = actor?.worldY ?? Math.floor(index / state.mapWidth) * 32 + 16;
    if (!overlapsCar(car, state.tiles, x, y, actor ? 15 : 19))
      car.contacts.delete(key);
  }
  if (stopped(car) !== wasStopped) car.requests.clear();
  if (stopped(car) && car.handingOver) {
    car.handingOver = false;
    car.generation++;
  }
  if (stopped(car) && contacts.size) {
    for (const key of contacts) car.contacts.add(key);
  }
  if (!loss) return;
  car.condition = Math.max(0, car.condition - loss);
  const crash = CRASH_SOUNDS[loss] ?? SoundEffect.CAR_CRASH;
  queueWorldSound(state, crash, car, { maxDistancePx: CRASH_EARSHOT_PX });
  if (car.condition) return;
  queueWorldSound(state, SoundEffect.CAR_BREAKDOWN, car);
  emitPlayerAlert(state, "Taurus broken. Get a repair kit from Marda.", {
    audiencePlayerIds: [...car.seats],
  });
  const riders = state.players.filter((p) => car.seats.includes(p.id));
  const exits: [number, number][] = [];
  if (carSurface(car, state.tiles) > 0.55) {
    while (exits.length < riders.length) {
      const position = exitPosition(state, car, exits);
      if (!position) break;
      exits.push(position);
    }
  }
  if (exits.length < riders.length) {
    recoverCar(state, car);
    exits.length = 0;
  }
  for (const [i, player] of riders.entries()) {
    releaseRider(state, car, player, exits[i] ?? exitPosition(state, car));
  }
}
