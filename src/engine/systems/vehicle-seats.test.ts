/** The actual surface, conversation, repair command and offline slot. */
import { expect, it } from "vitest";
import { Game } from "../core/game";
import { WORKSHOP_BUILDER_ID } from "../core/actor-factory";
import { taurus, TAURUS_ID, VehicleEntity } from "../entities/vehicle-entity";
import { CommandType, EntityKind, SerializedState } from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { Physics } from "./physics";
import { resolveCommand } from "./simulation/commands";
import {
  startConversation,
  applyDialogueChoice,
  leaveConversation,
} from "./simulation/conversation";
import { interactCar } from "./vehicle-seats";

it("offers a repeatable kit and one driveable car across offline saves", () => {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  const state = game.getState();
  const player = state.player;
  const car = taurus(state)!;
  const marda = state.entityManager.getById(WORKSHOP_BUILDER_ID)!;
  setPositionFromGrid(player, 40, 63);
  expect(interactCar(state, player)).toContain("Marda");
  setPositionFromGrid(player, marda.gridX, marda.gridY + 1);
  expect(startConversation(state, player, marda)).toBe(true);
  applyDialogueChoice(state, player, "repair-kit", 1);
  expect(player.repairKit).toBe(true);
  leaveConversation(state, player, 2);
  setPositionFromGrid(player, 40, 63);
  const interact = (): void =>
    resolveCommand(state, {
      id: "board",
      actorId: player.id,
      type: CommandType.INTERACT,
      source: "PLAYER",
      tick: 0,
      priority: 0,
      data: { type: "INTERACT", x: 41, y: 63, targetId: TAURUS_ID },
    });
  interact();
  expect(car.condition).toBe(100);
  expect(car.seats).toEqual([]);
  expect(player.repairKit).toBe(false);
  interact();
  expect(car.seats).toEqual([player.id]);
  const physics = new Physics();
  physics.rebuildAll(state);
  car.controls = { throttle: 1, brake: false, steer: 0 };
  for (let i = 0; i < 60; i++) physics.updatePhysics(state, 1 / 60);
  expect(car.gridY).toBeLessThan(59);
  expect(player.worldY).toBe(car.worldY);
  expect(player.physicsBody).toBeUndefined();
  player.repairKit = true;
  const loaded = new Game({ mode: "offline" });
  loaded.deserialize(JSON.parse(JSON.stringify(game.serialize())));
  const restored = loaded.getState();
  expect(
    restored.entities.filter((e) => e.kind === EntityKind.VEHICLE),
  ).toHaveLength(1);
  expect(restored.player.repairKit).toBe(true);
  expect(taurus(restored)?.velocityY).toBe(0);
  expect(interactCar(restored, restored.player)).toBe("Parked.");
  expect(taurus(restored)?.seats).toEqual([]);
});

it("rejects a save carrying a second Taurus or an overfull one", () => {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  const save = (): SerializedState =>
    JSON.parse(JSON.stringify(game.serialize())) as SerializedState;
  const carIn = (slot: SerializedState): VehicleEntity => {
    const car = slot.entities.find((e) => e.id === TAURUS_ID);
    if (car?.kind !== EntityKind.VEHICLE) throw Error("no Taurus in the save");
    return car;
  };
  const clean = save();
  expect(() => new Game({ mode: "offline" }).deserialize(clean)).not.toThrow();

  const twinned = save();
  twinned.entities.push(JSON.parse(JSON.stringify(carIn(twinned))));
  expect(() => new Game({ mode: "offline" }).deserialize(twinned)).toThrow(
    "Invalid Taurus save",
  );

  const overfull = save();
  carIn(overfull).seats = ["a", "b", "c", "d", "e"];
  expect(() => new Game({ mode: "offline" }).deserialize(overfull)).toThrow(
    "Invalid Taurus save",
  );
});

it("will not board or repair the Taurus from across the surface", () => {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  const state = game.getState();
  const player = state.player;
  const car = taurus(state)!;
  player.repairKit = true;
  setPositionFromGrid(player, 20, 20);
  expect(interactCar(state, player)).toBe("Move closer to the Taurus.");
  // The kit is still in hand and the car is still broken.
  expect(player.repairKit).toBe(true);
  expect(car.condition).toBe(0);
  setPositionFromGrid(player, 40, 63);
  expect(interactCar(state, player)).toContain("repaired");
  expect(player.repairKit).toBe(false);
});

it("allows a passenger to leave after a sustained stop request without taking the wheel", () => {
  const game = new Game({ mode: "online" });
  game.reset(0);
  const s = game.getState(),
    car = taurus(s)!;
  const passenger = game.addNetworkPlayer("passenger");
  car.condition = 100;
  car.seats = [s.player.id, passenger.id];
  car.velocityY = -100;
  expect(interactCar(s, passenger)).toContain("Stop requested");
  for (let i = 0; i < 199; i++) car.advanceInput(0.05);
  s.sim.nowTick += 500;
  expect(interactCar(s, passenger)).toContain("Stop requested");
  car.advanceInput(0.05);
  expect(interactCar(s, passenger)).toContain("Exited safely");
  expect(car.seats).toEqual([s.player.id]);
  expect(car.velocityY).toBe(-100);
});
