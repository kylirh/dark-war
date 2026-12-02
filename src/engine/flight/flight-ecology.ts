/** Seeded traffic, asteroid deposits, recovery controls, and opt-in training. */
import { FLIGHT_DOCKS } from "./flight-content";
import { FLIGHT_IDLE, FlightControls } from "./flight-controls";
import { createFlightVitals, inProtectedAirspace } from "./flight-combat";
import { freightUnits, maxCargo } from "./flight-equipment";
import { RandomNumberGenerator } from "../utils/rng";
import type {
  FlightPoint,
  FlightRock,
  FlightShip,
  FlightState,
} from "./flight-world";

export const PRACTICE_ZONE = { x: 5950, y: 6530, radius: 450 };

export const TRAFFIC_ROUTES = [
  [FLIGHT_DOCKS.baddlar, FLIGHT_DOCKS.lantern, FLIGHT_DOCKS.jenivice],
  [FLIGHT_DOCKS.xennon, FLIGHT_DOCKS.switchyard],
] as const;

/** Freight routes offer a narrow corridor through active encounter space. */
export function inShippingLane(x: number, y: number): boolean {
  for (const route of TRAFFIC_ROUTES) {
    for (let index = 1; index < route.length; index++) {
      const from = route[index - 1];
      const to = route[index];
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const t = ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy);
      if (
        t >= 0 &&
        t <= 1 &&
        (x - from.x - t * dx) ** 2 + (y - from.y - t * dy) ** 2 <= 85 ** 2
      )
        return true;
    }
  }
  return false;
}

export const ENCOUNTERS = [
  { id: "sentry:debris", hull: "dromvok", npc: "sentry", x: 5650, y: 8580 },
  {
    id: "skirmisher:relay",
    hull: "vyssaro",
    npc: "skirmisher",
    x: 8000,
    y: 6450,
  },
  { id: "raider:ice", hull: "vezrik", npc: "raider", x: 10500, y: 4700 },
  { id: "courier:orchard", hull: "avarren", npc: "courier", x: 4020, y: 7200 },
  { id: "courier:tram", hull: "retrowflex", npc: "courier", x: 5600, y: 7850 },
] as const;

function distance(a: FlightPoint, b: FlightPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function addOre(state: FlightState, point: FlightPoint, amount: number): void {
  const salvage = (state.salvage ??= []);
  if (salvage.length >= 128) return;
  const id = state.nextSalvageId ?? 1;
  state.nextSalvageId = id + 1;
  salvage.push({
    id,
    x: point.x,
    y: point.y,
    cargo: { ore: amount },
    expires: state.tick + 3600,
  });
}

/** A destroyed asteroid yields ore and up to two collidable fragments. */
export function hitRock(
  state: FlightState,
  rock: FlightRock,
  damage: number,
): void {
  if (
    rock.integrity === undefined ||
    (state.rocks.length > 180 && rock.radius >= 27)
  )
    return;
  rock.integrity -= damage;
  if (rock.integrity > 0) return;
  const index = state.rocks.indexOf(rock);
  if (index < 0) return;
  state.rocks.splice(index, 1);
  state.rockRevision = (state.rockRevision ?? 0) + 1;
  addOre(state, rock, rock.radius >= 27 ? 3 : 1);
  if (rock.radius < 27) return;
  for (const side of [-1, 1]) {
    const id = state.nextRockId ?? 151;
    state.nextRockId = id + 1;
    const radius = Math.round(rock.radius * 0.35);
    state.rocks.push({
      rockId: id,
      radius,
      integrity: radius * 0.9,
      x: rock.x + side * (radius + 3),
      y: rock.y + side * 7,
    });
  }
}

function canTow(state: FlightState, ship: FlightShip): boolean {
  return (
    !ship.practice &&
    state.tick - ship.vitals.damagedAt > 360 &&
    state.tick >= ship.vitals.warningUntil &&
    !state.ships.some(
      (other) =>
        other.hostile && other.vitals.armor > 0 && distance(ship, other) < 600,
    )
  );
}

/** A queued tow can be interrupted until the authoritative transfer commits. */
export function flightTowReady(state: FlightState, ship: FlightShip): boolean {
  return (
    ship.towAt !== undefined && state.tick >= ship.towAt && canTow(state, ship)
  );
}

function stepTraining(
  state: FlightState,
  ship: FlightShip,
  input: FlightControls,
): void {
  const inside = distance(ship, PRACTICE_ZONE) <= PRACTICE_ZONE.radius;
  const toggle = input.practice === true && !ship.practiceHeld;
  ship.practiceHeld = input.practice === true;
  if (ship.practice && (!inside || toggle)) {
    ship.practice = false;
    if (ship.practiceVitals) ship.vitals = ship.practiceVitals;
    ship.practiceVitals = undefined;
  } else if (
    inside &&
    toggle &&
    !ship.practice &&
    state.tick >= ship.vitals.warningUntil &&
    state.tick - ship.vitals.damagedAt > 180
  ) {
    ship.towAt = undefined;
    ship.practiceVitals = ship.vitals;
    ship.vitals = createFlightVitals(ship.hull);
    ship.practice = true;
  }
}

/** Apply optional piloting services with local sensor and hold constraints. */
export function stepFlightServices(
  state: FlightState,
  ship: FlightShip,
  input: FlightControls,
): void {
  stepTraining(state, ship, input);
  if (ship.practice) return;
  if (
    ship.contract?.kind === "escort" &&
    ship.contract.progress < 480 &&
    state.ships.some(
      (other) =>
        other.npc === "courier" &&
        other.vitals.armor > 0 &&
        distance(ship, other) < 330,
    )
  )
    ship.contract.progress++;
  if (
    ship.contract?.kind === "survey" &&
    input.scan &&
    distance(ship, PRACTICE_ZONE) < 1100
  )
    ship.contract.progress = 1;
  if (input.scan)
    ship.scanUntil =
      state.tick + (ship.outfits?.includes("scanner") ? 360 : 150);
  if (input.tow || ship.towAt !== undefined) {
    if (!canTow(state, ship) || input.primary || input.secondary)
      ship.towAt = undefined;
    else if (input.tow) ship.towAt ??= state.tick + 180;
  }
  if (!input.scoop || Math.hypot(ship.vx, ship.vy) > 52) return;
  const upgraded = ship.outfits?.includes("scoop");
  const crate = state.salvage?.find(
    (item) =>
      distance(ship, item) < (upgraded ? 90 : 45) &&
      (!item.ownerId ||
        item.ownerId === ship.id ||
        state.tick >= (item.exclusiveUntil ?? 0)),
  );
  if (!crate) return;
  const cargo = (ship.freight ??= {});
  let free =
    maxCargo(ship.hull, ship.outfits) -
    freightUnits(cargo) -
    (ship.missionFreight ?? 0);
  if (free <= 0) return;
  for (const commodity of Object.keys(crate.cargo) as (keyof typeof cargo)[]) {
    const amount = Math.min(free, crate.cargo[commodity] ?? 0);
    cargo[commodity] = (cargo[commodity] ?? 0) + amount;
    crate.cargo[commodity] = (crate.cargo[commodity] ?? 0) - amount;
    free -= amount;
    if (commodity === "ore" && ship.contract?.kind === "salvage")
      ship.contract.progress += amount;
  }
  if (freightUnits(crate.cargo) === 0 && state.salvage)
    state.salvage = state.salvage.filter((item) => item !== crate);
}

/** Friendly trade traffic uses the same steering and braking as a player. */
export function courierInput(
  state: FlightState,
  ship: FlightShip,
): FlightControls {
  const route = TRAFFIC_ROUTES[ship.id.endsWith("tram") ? 1 : 0];
  const index = ship.routeIndex ?? 1;
  const goal = route[index % route.length];
  const target = { x: goal.x + 170, y: goal.y - 185 };
  if (distance(ship, target) < 110) ship.routeIndex = index + 1;
  const wanted = Math.atan2(target.y - ship.y, target.x - ship.x);
  const turn = Math.atan2(
    Math.sin(wanted - ship.heading),
    Math.cos(wanted - ship.heading),
  );
  if (ship.vitals.armor <= 0 || state.tick < 45) return FLIGHT_IDLE;
  return {
    turn: Math.abs(turn) < 0.06 ? 0 : turn > 0 ? 1 : -1,
    thrust: Math.abs(turn) < 0.6 ? 1 : 0,
    brake: Math.abs(turn) > 1.2,
  };
}

/** Replenish lightly populated belts and return defeated NPCs after a quiet window. */
export function updateFlightEcology(state: FlightState): void {
  if (state.salvage?.some((crate) => state.tick >= crate.expires))
    state.salvage = state.salvage.filter((crate) => state.tick < crate.expires);
  const pilots = state.ships.filter((ship) => !ship.npc);
  for (const ship of state.ships) {
    if (!ship.npc || !ship.home || ship.vitals.armor > 0) continue;
    if (!ship.respawnAt) {
      ship.respawnAt = state.tick + 3600;
      if (ship.hostile) addOre(state, ship, 2);
    }
    if (
      state.tick < ship.respawnAt ||
      pilots.some((pilot) => distance(pilot, ship.home!) < 390)
    )
      continue;
    ship.vitals = createFlightVitals(ship.hull);
    ship.x = ship.previousX = ship.home.x;
    ship.y = ship.previousY = ship.home.y;
    ship.vx = ship.vy = 0;
    ship.respawnAt = undefined;
  }
  if (state.replenishAt === undefined) state.replenishAt = state.tick + 7200;
  if (state.seed === undefined || state.tick < state.replenishAt) return;
  state.replenishAt = state.tick + 7200;
  const rng = new RandomNumberGenerator(state.seed ^ state.tick);
  const target = Math.min(135, state.rocks.length + 8);
  for (let trial = 0; trial < 24 && state.rocks.length < target; trial++) {
    const point = { x: 2100 + rng.int(11900), y: 2400 + rng.int(7900) };
    const radius = 17 + rng.int(40);
    if (
      inProtectedAirspace(point.x, point.y) ||
      Object.values(FLIGHT_DOCKS).some((dock) => distance(point, dock) < 480) ||
      pilots.some((pilot) => distance(pilot, point) < 850) ||
      state.rocks.some(
        (rock) => distance(rock, point) < rock.radius + radius + 25,
      )
    )
      continue;
    const id = state.nextRockId ?? 151;
    state.nextRockId = id + 1;
    state.rocks.push({ ...point, rockId: id, radius, integrity: radius * 0.9 });
    state.rockRevision = (state.rockRevision ?? 0) + 1;
  }
}
