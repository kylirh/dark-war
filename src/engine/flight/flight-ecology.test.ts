/** Salvage custody, fittings, and opt-in combat cannot leak into normal play. */
import { HULLS } from "./flight-content";
import { expect, it } from "vitest";
import { Game } from "../core/game";
import { createFlightShip, FlightState, stepFlight } from "./flight-world";
import {
  canFitOutfit,
  loadFlightHull,
  maxCargo,
  parkFlightHull,
} from "./flight-equipment";
import { hitRock, PRACTICE_ZONE } from "./flight-ecology";
import { FLIGHT_IDLE } from "./flight-controls";
import { stepProjectiles } from "./flight-combat";

function world(): FlightState {
  return {
    width: 16000,
    height: 12000,
    tick: 600,
    rocks: [],
    ships: [],
    combat: true,
  };
}

it("splits a mined rock and banks the ore through the same hull transfer", () => {
  const state = world();
  const asteroid = { x: 500, y: 700, radius: 32, integrity: 12 };
  state.rocks.push(asteroid);
  hitRock(state, asteroid, 13);
  expect(state.rocks).toHaveLength(2);
  expect(state.rockRevision).toBe(1);
  const player = new Game().getState().player;
  player.pilot = { hulls: ["dromvok"], salvageClaims: [], cargo: { seals: 2 } };
  const ship = createFlightShip(player.id, "dromvok", 500, 739);
  loadFlightHull(ship, player, "xennon");
  expect(player.pilot.cargo).toBeUndefined();
  state.ships.push(ship);
  stepFlight(state, new Map([[ship.id, { ...FLIGHT_IDLE, scoop: true }]]));
  expect(state.salvage).toEqual([]);
  parkFlightHull(state, ship, player, "switchyard", false);
  expect(player.pilot.cargo).toEqual({ seals: 2, ore: 3 });
  expect(player.pilot.lastDock).toBe("switchyard");
});

it("creates a wreck on rescue without taking ground health or owned fittings", () => {
  const game = new Game();
  const state = world();
  const player = game.getState().player;
  player.pilot = {
    hulls: ["avarren"],
    salvageClaims: [],
    cargo: { ore: 4 },
    outfits: { avarren: ["scoop"] },
  };
  const ship = createFlightShip(player.id, "avarren", 1000, 1010);
  const beforeHp = player.hp;
  loadFlightHull(ship, player, "jenivice");
  ship.vitals.armor = 0;
  parkFlightHull(state, ship, player, "jenivice", true);
  expect(player.hp).toBe(beforeHp);
  expect(player.pilot.cargo).toBeUndefined();
  expect(player.pilot.outfits).toEqual({ avarren: ["scoop"] });
  expect(state.salvage).toHaveLength(1);
  expect(state.salvage?.[0].cargo).toEqual({ ore: 4 });
});

it("reserves a rescue wreck for its owner until the exclusive window closes", () => {
  const state = world();
  const owner = createFlightShip("a", "vezrik", 1000, 1010);
  const finder = createFlightShip("b", "vezrik", 1000, 1030);
  state.ships.push(owner, finder);
  state.salvage = [
    {
      id: 1,
      x: 1000,
      y: 1040,
      cargo: { ore: 4 },
      ownerId: owner.id,
      exclusiveUntil: 1500,
      expires: 9000,
    },
  ];
  const scooping = new Map([[finder.id, { ...FLIGHT_IDLE, scoop: true }]]);

  stepFlight(state, scooping);
  expect(finder.freight).toBeUndefined();
  expect(state.salvage).toHaveLength(1);

  state.tick = 1500;
  stepFlight(state, scooping);
  expect(finder.freight).toEqual({ ore: 4 });
  expect(state.salvage).toEqual([]);
});

it("keeps practice damage and aft weapons out of normal PvE", () => {
  const state = world();
  const { x, y } = PRACTICE_ZONE;
  const pilot = createFlightShip("a", "retrowflex", x - 60, y);
  const bystander = createFlightShip("b", "vyssaro", x + 40, y);
  pilot.vitals.armor = 39;
  state.ships.push(pilot, bystander);
  const training = { ...FLIGHT_IDLE, practice: true };
  stepFlight(state, new Map([[pilot.id, training]]));
  expect(pilot.practice).toBe(true);
  expect(pilot.vitals.armor).toBe(HULLS.retrowflex.armor);
  state.projectiles = [
    {
      id: 5,
      type: "bullet",
      ownerId: pilot.id,
      hostile: false,
      practice: true,
      x: x + 20,
      y,
      vx: 750,
      vy: 0,
      damage: 99,
      born: 0,
      expires: 900,
    },
  ];
  stepProjectiles(state);
  expect(bystander.vitals.shield).toBe(HULLS.vyssaro.shield);
  pilot.x = x + PRACTICE_ZONE.radius + 10;
  stepFlight(state, new Map([[pilot.id, FLIGHT_IDLE]]));
  expect(pilot.practice).toBe(false);
  expect(pilot.vitals.armor).toBe(39);
});

it("enforces slots and a fitting budget while preserving freight specializations", () => {
  expect(canFitOutfit("retrowflex", ["rack", "scoop"], "scanner")).toBe(false);
  expect(canFitOutfit("avarren", ["rack", "scoop"], "scanner")).toBe(true);
  expect(canFitOutfit("avarren", ["shield", "sink"], "scanner")).toBe(false);
  expect(maxCargo("avarren", ["rack"])).toBeLessThan(maxCargo("dromvok"));
});

it("retains real hull condition when a pilot leaves practice during a transfer", () => {
  const state = world();
  const pilot = new Game().getState().player;
  pilot.pilot = { hulls: ["retrowflex"], salvageClaims: [] };
  const ship = createFlightShip(
    pilot.id,
    "retrowflex",
    PRACTICE_ZONE.x,
    PRACTICE_ZONE.y,
  );
  const groundedArmor = ship.vitals.armor - 15;
  ship.vitals.armor = groundedArmor;
  ship.towAt = state.tick + 50;
  state.ships.push(ship);
  stepFlight(state, new Map([[ship.id, { ...FLIGHT_IDLE, practice: true }]]));
  expect(ship.practice).toBe(true);
  expect(ship.towAt).toBeUndefined();
  expect(ship.vitals.armor).toBeGreaterThan(groundedArmor);
  parkFlightHull(state, ship, pilot, "baddlar", false);
  expect(pilot.pilot.parked?.retrowflex?.armor).toBe(groundedArmor);
});
