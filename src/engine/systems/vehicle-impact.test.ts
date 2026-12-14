/** Repeated collisions, recovery and access to Marda's supplies. */
import { expect, it } from "vitest";
import { Game } from "../core/game";
import { WORKSHOP_BUILDER_ID } from "../core/actor-factory";
import { taurus } from "../entities/vehicle-entity";
import { EntityKind, TileType } from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { setStateTile } from "../utils/state-tiles";
import {
  startConversation,
  applyDialogueChoice,
} from "./simulation/conversation";
import { processEventQueue } from "./simulation/events";
import { moveTaurus } from "./vehicle-impact";
import { ensureMechanic } from "./vehicle-recovery";
import { interactCar, resetStuckCar, syncRiders } from "./vehicle-seats";

function setup() {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  const state = game.getState(),
    car = taurus(state)!;
  car.seats = [state.player.id];
  car.condition = 100;
  car.controls = { throttle: 1, steer: 0, brake: false };
  car.facingAngle = 0;
  setPositionFromGrid(car, 40, 57);
  car.velocityX = 480;
  syncRiders(state, car);
  return { state, car };
}
it("charges once per wall hit, breaks and requires a fresh repair", () => {
  const { state, car } = setup();
  setStateTile(state, 42, 57, TileType.WALL);
  for (let i = 0; i < 15; i++) moveTaurus(state, car, 0.05);
  expect(car.condition).toBe(75);
  expect(state.worldPlane.layers.damage[42 + 57 * 128]).toBe(5);
  car.controls = { ...car.controls, throttle: -1 };
  for (let i = 0; i < 5; i++) moveTaurus(state, car, 0.05);
  car.condition = 20;
  car.controls = { ...car.controls, throttle: 1 };
  car.velocityX = 480;
  for (let i = 0; i < 4; i++) moveTaurus(state, car, 0.05);
  expect(state.tiles.getTile(42, 57)).toBe(TileType.FLOOR);
  expect(car.condition).toBe(0);
  expect(car.seats).toEqual([]);
  expect(interactCar(state, state.player)).toContain("Marda");
  state.player.repairKit = true;
  expect(interactCar(state, state.player)).toContain("repaired");
  expect(state.player.repairKit).toBe(false);
});
it("damages Marda and restores her after a lethal hit", () => {
  const { state, car } = setup();
  const marda = state.entityManager.getById(WORKSHOP_BUILDER_ID)!;
  if (marda.kind !== EntityKind.MONSTER) throw Error();
  setPositionFromGrid(marda, 42, 57);
  marda.hp = 4;
  for (let i = 0; i < 3; i++) moveTaurus(state, car, 0.05);
  processEventQueue(state);
  expect(car.condition).toBe(75);
  expect(marda.hp).toBeLessThanOrEqual(0);
  ensureMechanic(state);
  expect(state.entityManager.getById(WORKSHOP_BUILDER_ID)).toMatchObject({
    name: "Marda",
    gridX: 15,
    gridY: 56,
  });
});
it("recovers the same broken car without fee, supplies or healing", () => {
  const { state, car } = setup();
  state.sim.nowTick = 300;
  expect(resetStuckCar(state)).toContain("empty");
  car.seats = [];
  car.velocityX = 0;
  car.condition = 0;
  expect(resetStuckCar(state)).toContain("returned");
  expect(taurus(state)).toBe(car);
  expect(car.condition).toBe(0);
});

it("charges condition but never breaks a protected tile", () => {
  const { state, car } = setup();
  setStateTile(state, 42, 57, TileType.HOLOWALL);
  for (let i = 0; i < 3; i++) moveTaurus(state, car, 0.05);
  expect(car.condition).toBe(75);
  expect(state.tiles.getTile(42, 57)).toBe(TileType.HOLOWALL);
  expect(state.worldPlane.layers.damage[42 + 57 * 128]).toBe(0);
});

it("never damages a walker approaching a stationary car with latched contacts", () => {
  const { state, car } = setup();
  setStateTile(state, 42, 57, TileType.WALL);
  for (let i = 0; i < 3; i++) moveTaurus(state, car, 0.05);
  expect(car.contacts.size).toBeGreaterThan(0);
  car.controls = { throttle: 0, steer: 0, brake: true };
  const marda = state.entityManager.getById(WORKSHOP_BUILDER_ID)!;
  if (marda.kind !== EntityKind.MONSTER) throw Error();
  const hp = marda.hp;
  marda.worldX = car.worldX - 30;
  marda.worldY = car.worldY;
  marda.velocityX = 200;
  moveTaurus(state, car, 0.05);
  processEventQueue(state);
  expect(marda.hp).toBe(hp);
  expect(car.condition).toBe(75);
});
it("keeps Marda's kit available after an impact she survives", () => {
  const { state, car } = setup();
  const marda = state.entityManager.getById(WORKSHOP_BUILDER_ID)!;
  if (marda.kind !== EntityKind.MONSTER) throw Error();
  setPositionFromGrid(marda, 42, 57);
  marda.hp = 12;
  for (let i = 0; i < 3; i++) moveTaurus(state, car, 0.05);
  processEventQueue(state);
  expect(marda.hp).toBeLessThan(12);
  expect(marda.hp).toBeGreaterThan(0);
  car.seats = [];
  setPositionFromGrid(state.player, 42, 58);
  expect(startConversation(state, state.player, marda)).toBe(true);
  applyDialogueChoice(state, state.player, "repair-kit", 1);
  expect(state.player.repairKit).toBe(true);
});
