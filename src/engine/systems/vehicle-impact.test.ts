/** Repeated collisions, recovery and access to Marda's supplies. */
import { prepareBuilding } from "../core/world-semantics";
import { MASK_VERSION } from "../content/buildings";
import { expect, it } from "vitest";
import { Game } from "../core/game";
import { WORKSHOP_BUILDER_ID } from "../core/actor-factory";
import { taurus } from "../entities/vehicle-entity";
import { SoundEffect } from "../content/sound-effects";
import { EntityKind, FLOOR_MAX_DAMAGE, TileType } from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { setStateTile } from "../utils/state-tiles";
import { applyWallDamageAt } from "../utils/walls";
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
  return { game, state, car };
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
it("sounds like a car crash, not like an injured player", () => {
  const { state, car } = setup();
  setStateTile(state, 42, 57, TileType.WALL);
  state.pendingSounds.length = 0;
  for (let i = 0; i < 3; i++) moveTaurus(state, car, 0.05);
  const effects = state.pendingSounds.map((sound) => sound.effect);
  expect(effects).toContain(SoundEffect.CAR_CRASH_HEAVY);
  expect(effects).not.toContain(SoundEffect.PLAYER_HIT);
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

it("never opens a hole under the parked Taurus or at Marda's repair spot", () => {
  const { state, car } = setup();
  car.seats = [];
  car.velocityX = 0;
  // The yard interior is floor throughout, but the reserved lane is only
  // x 40-42. Parked at (38, 63) facing north the car is the sole thing
  // protecting that cell, and (37, 63) beside it is protected by nothing.
  car.facingAngle = -Math.PI / 2;
  setPositionFromGrid(car, 38, 63);
  const chipThrough = (x: number, y: number): boolean => {
    let broke = false;
    for (let i = 0; i < FLOOR_MAX_DAMAGE; i++)
      broke = applyWallDamageAt(state, x, y, 1);
    return broke;
  };
  for (const [x, y] of [
    [38, 63],
    [15, 56],
  ] as const) {
    expect(state.tiles.getTile(x, y)).toBe(TileType.FLOOR);
    // The last blow is refused, so the pickaxe path reports a miss.
    expect(chipThrough(x, y)).toBe(false);
    expect(state.tiles.getTile(x, y)).toBe(TileType.FLOOR);
    expect(state.holeCreatedTiles?.has(x + y * state.mapWidth) ?? false).toBe(
      false,
    );
  }
  // The same loop still breaks through one cell over, so this is the repair
  // site rule and not a refusal to damage yard floors at all.
  expect(chipThrough(37, 63)).toBe(true);
  expect(state.tiles.getTile(37, 63)).toBe(TileType.HOLE);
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

it.each([
  [90, 2, 1],
  [195, 10, 3],
  [410, 25, 6],
])(
  "hits a walking player at %i px/s while sparing occupants",
  (speed, loss, damage) => {
    const { game, state, car } = setup();
    const walker = game.addNetworkPlayer("walker"),
      passenger = game.addNetworkPlayer("passenger");
    car.seats.push(passenger.id);
    syncRiders(state, car);
    setPositionFromGrid(walker, 41, 57);
    walker.worldX += 1;
    const before = walker.hp,
      inside = passenger.hp;
    car.velocityX = speed;
    moveTaurus(state, car, 0.04);
    processEventQueue(state);
    expect(walker.hp).toBe(before - damage);
    expect(passenger.hp).toBe(inside);
    expect(car.condition).toBe(100 - loss);
  },
);
it("reserves four distinct dry landings when breaking down in a tight space", () => {
  const { game, state, car } = setup();
  for (const id of ["a", "b", "c"])
    car.seats.push(game.addNetworkPlayer(id).id);
  syncRiders(state, car);
  car.condition = 1;
  for (let x = 39; x <= 42; x++)
    for (const y of [56, 58]) setStateTile(state, x, y, TileType.WALL);
  setStateTile(state, 42, 57, TileType.WALL);
  for (let i = 0; i < 4; i++) moveTaurus(state, car, 0.05);
  expect(car.condition).toBe(0);
  expect(car.seats).toEqual([]);
  expect(car.gridY).toBe(63);
  expect(
    new Set(state.players.map((p) => p.gridX + p.gridY * state.mapWidth)).size,
  ).toBe(4);
  for (const p of state.players)
    expect(state.tiles.passable(p.gridX, p.gridY)).toBe(true);
});
it("returns Marda to the entrance if her route is cut off", () => {
  const { state } = setup();
  const marda = state.entityManager.getById(WORKSHOP_BUILDER_ID)!;
  setPositionFromGrid(marda, 40, 51);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      if (i || j) setStateTile(state, 40 + i, 51 + j, TileType.WALL);
  state.sim.nowTick = 40;
  ensureMechanic(state);
  expect([marda.gridX, marda.gridY]).toEqual([15, 56]);
});

it("keeps placed structures intact and reloadable after a crash", () => {
  const { game, state, car } = setup();
  const plane = state.worldPlane;
  setStateTile(state, 42, 57, TileType.BUILDING);
  prepareBuilding(
    plane,
    {
      blueprint: "cedar",
      x: 42,
      y: 57,
      rotation: 0,
      version: MASK_VERSION,
      id: "cedar-test",
    },
    "restore",
  )();
  for (let i = 0; i < 4; i++) moveTaurus(state, car, 0.05);
  expect(car.condition).toBe(75);
  expect(plane.layers.damage[plane.indexFor(42, 57)]).toBe(0);
  game.deserialize(game.serialize());
  expect(game.getState().worldPlane.reservations.get(42 + 57 * 128)?.id).toBe(
    "cedar-test",
  );
});
