/** Regression traces for the shared driving step. */
import { expect, it } from "vitest";
import { FlatTileSource } from "../core/tile-source";
import { TileType } from "../types";
import { driveCar, PARK, stopped } from "./vehicle-motion";

const road = new FlatTileSource(
  Array(128 * 72).fill(TileType.ASPHALT),
  128,
  72,
);
const start = {
  worldX: 80,
  worldY: 80,
  velocityX: 0,
  velocityY: 0,
  facingAngle: 0,
};
const forward = { throttle: 1, steer: 0, brake: false };
it("accelerates, brakes within three cells and reverses through the seam", () => {
  const car = { ...start };
  for (let i = 0; i < 84; i++) driveCar(car, forward, 1 / 60, road);
  expect(car.velocityX).toBe(480);
  const from = car.worldX;
  for (let i = 0; i < 25; i++) driveCar(car, PARK, 1 / 60, road);
  expect(stopped(car)).toBe(true);
  expect(car.worldX - from).toBeLessThan(96);
  for (let i = 0; i < 240; i++)
    driveCar(car, { ...forward, throttle: -1 }, 1 / 60, road);
  expect(car.worldX).toBeGreaterThan(3700);
});
it("crosses shallows but stops its nose at a wrapped wall", () => {
  const water = new FlatTileSource(
    Array(16 * 16).fill(TileType.WATER_SHALLOW),
    16,
    16,
  );
  water.setTile(0, 2, TileType.WALL);
  const car = { ...start, velocityX: 480 };
  driveCar(car, forward, 1 / 60, water);
  expect(car.velocityX).toBe(264);
  for (let i = 0; i < 120; i++) driveCar(car, forward, 1 / 60, water);
  expect(car.worldX).toBeLessThanOrEqual(488);
  expect(car.worldX).toBeGreaterThan(486);
  expect(stopped(car)).toBe(true);
});
it("drifts with lateral momentum then recovers grip", () => {
  const car = { ...start, velocityX: 400 };
  const slip = (): number =>
    Math.abs(
      car.velocityY * Math.cos(car.facingAngle) -
        car.velocityX * Math.sin(car.facingAngle),
    );
  for (let i = 0; i < 12; i++)
    driveCar(car, { ...PARK, steer: 1 }, 1 / 60, road);
  expect(slip()).toBeGreaterThan(100);
  for (let i = 0; i < 60; i++) driveCar(car, forward, 1 / 60, road);
  expect(slip()).toBeLessThan(10);
});
