/** Shared hovercar integrator. Coordinates and velocities use world pixels. */
import {
  GroundType,
  FixtureType,
  StructureType,
} from "../core/world-semantics";
import { WorldPlane } from "../core/world-plane";
import { TileSource } from "../core/tile-source";
import { TileType } from "../types";
import { wrapDelta, wrapValue } from "../utils/wrap";

export interface DriveControls {
  throttle: number;
  steer: number;
  brake: boolean;
}

export interface CarPose {
  worldX: number;
  worldY: number;
  velocityX: number;
  velocityY: number;
  facingAngle: number;
}

export const PARK: DriveControls = { throttle: 0, steer: 0, brake: true };

export function stopped(car: CarPose): boolean {
  return car.velocityX === 0 && car.velocityY === 0;
}

/** Separating axes of the 48x24 oriented body and an axis-aligned obstacle. */
export function overlapsCar(
  car: CarPose,
  tiles: TileSource,
  x: number,
  y: number,
  halfSize: number,
): boolean {
  const dx = wrapDelta(car.worldX, x, tiles.width * 32);
  const dy = wrapDelta(car.worldY, y, tiles.height * 32);
  if (Math.abs(dx) > 27 + halfSize || Math.abs(dy) > 27 + halfSize)
    return false;
  const c = Math.cos(car.facingAngle);
  const s = Math.sin(car.facingAngle);
  const margin = halfSize * (Math.abs(c) + Math.abs(s));
  return (
    Math.abs(dx) < 24 * Math.abs(c) + 12 * Math.abs(s) + halfSize &&
    Math.abs(dy) < 24 * Math.abs(s) + 12 * Math.abs(c) + halfSize &&
    Math.abs(dx * c + dy * s) < 24 + margin &&
    Math.abs(dy * c - dx * s) < 12 + margin
  );
}

export function driveSurface(tile: TileType): number {
  switch (tile) {
    case TileType.WATER_SHALLOW:
      return 0.55;
    case TileType.WEEDS:
    case TileType.GRASS:
      return 0.7;
    case TileType.PARK_PATH:
    case TileType.RUBBLE:
      return 0.85;
    case TileType.FLOOR:
    case TileType.ASPHALT:
    case TileType.SIDEWALK:
    case TileType.DOOR_OPEN:
      return 1;
    default:
      return 0;
  }
}

/** Check every covered tile, including corners sweeping through a turn. */
export function carSurface(
  car: CarPose,
  tiles: TileSource,
  blocked?: (x: number, y: number) => void,
): number {
  const cx = Math.floor(car.worldX / 32);
  const cy = Math.floor(car.worldY / 32);
  let grip = 1;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const x = wrapValue(cx + dx, tiles.width);
      const y = wrapValue(cy + dy, tiles.height);
      if (!overlapsCar(car, tiles, x * 32 + 16, y * 32 + 16, 16)) continue;
      const tile = tiles.getTile(x, y);
      let factor = driveSurface(tile);
      if (tiles instanceof WorldPlane) {
        const index = tiles.indexFor(x, y);
        const { fixture, ground, structure } = tiles.layers;
        if (
          tiles.reservations.has(index) ||
          fixture[index] === FixtureType.STAIRS ||
          fixture[index] === FixtureType.GARDEN ||
          fixture[index] === FixtureType.CRATE
        )
          factor = 0;
        if (
          ground[index] === GroundType.DIRT &&
          structure[index] === StructureType.NONE &&
          factor
        )
          factor = 0.85;
      }
      if (
        factor &&
        tile !== TileType.WATER_SHALLOW &&
        (dx || dy) &&
        tiles.getTile(cx, cy) !== TileType.WATER_SHALLOW &&
        !tiles.canTraverse(cx, cy, x, y, true)
      )
        factor = 0;
      if (!factor) blocked?.(x, y);
      grip = Math.min(grip, factor);
    }
  }
  return grip;
}

function slow(value: number, amount: number): number {
  return Math.sign(value) * Math.max(0, Math.abs(value) - amount);
}

/** Hosts supply contact resolution. Prediction can use static terrain alone. */
export function driveCar(
  car: CarPose,
  input: DriveControls,
  dt: number,
  tiles: TileSource,
  obstructed: (candidate: CarPose) => boolean = (pose) =>
    !carSurface(pose, tiles),
): void {
  if (dt <= 0 || (stopped(car) && (!input.throttle || input.brake))) return;
  const grip = carSurface(car, tiles);
  const c = Math.cos(car.facingAngle);
  const s = Math.sin(car.facingAngle);
  let forward = car.velocityX * c + car.velocityY * s;
  let side = car.velocityY * c - car.velocityX * s;
  const drift = input.brake && input.steer !== 0 && Math.abs(forward) > 85;
  if (input.brake) forward = slow(forward, (drift ? 400 : 1350) * dt);
  else if (forward * input.throttle < 0) forward = slow(forward, 960 * dt);
  else if (input.throttle) forward += input.throttle * 350 * dt;
  else forward = slow(forward, 110 * dt);
  forward = Math.max(-160 * grip, Math.min(480 * grip, forward));
  side *= Math.exp(-dt * (drift ? 1.1 : 9 * grip));
  if (Math.abs(side) < 1) side = 0;
  const turn =
    input.steer *
    Math.sign(forward) *
    dt *
    Math.min(1, Math.abs(forward) / 45) *
    (drift ? 4.6 : 3.9 - (1.65 * Math.abs(forward)) / 480);
  car.velocityX = forward * c - side * s;
  car.velocityY = forward * s + side * c;
  // Limit even the fastest turning corner to two pixels per collision probe.
  const steps = Math.max(
    1,
    Math.ceil(
      (Math.hypot(car.velocityX, car.velocityY) * dt + 27 * Math.abs(turn)) / 2,
    ),
  );
  for (let i = 0; i < steps; i++) {
    const candidate = {
      worldX: wrapValue(
        car.worldX + (car.velocityX * dt) / steps,
        tiles.width * 32,
      ),
      worldY: wrapValue(
        car.worldY + (car.velocityY * dt) / steps,
        tiles.height * 32,
      ),
      facingAngle: car.facingAngle + turn / steps,
      velocityX: car.velocityX,
      velocityY: car.velocityY,
    };
    if (obstructed(candidate)) {
      car.velocityX = car.velocityY = 0;
      return;
    }
    Object.assign(car, candidate);
  }
}
