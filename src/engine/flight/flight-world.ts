import { RandomNumberGenerator } from "../utils/rng";
/** Tileless, platform-independent 60 Hz flight world. */
import { FLIGHT_DOCKS, FlightDockId, HULLS, HullId } from "./flight-content";
import {
  FLIGHT_IDLE,
  FLIGHT_STEP_SECONDS,
  FlightControls,
} from "./flight-controls";

export interface FlightPoint {
  x: number;
  y: number;
}

export interface FlightRock extends FlightPoint {
  radius: number;
}

export interface FlightShip extends FlightPoint {
  id: string;
  hull: HullId;
  vx: number;
  vy: number;
  heading: number;
  previousX: number;
  previousY: number;
  previousHeading: number;
  thrusting: -1 | 0 | 1;
}

export interface FlightState {
  tick: number;
  width: number;
  height: number;
  seed?: number;
  ships: FlightShip[];
  rocks: FlightRock[];
}

export const SHIP_RADIUS = 15;
export const PRACTICE_BEACON = { x: 780, y: 380, radius: 52 };
const TAU = 2 * Math.PI;

/** Spawn a ship at rest with its presentation history initialized. */
export function createFlightShip(
  id: string,
  hull: HullId,
  x: number,
  y: number,
  heading = 0,
): FlightShip {
  return {
    id,
    hull,
    x,
    y,
    heading,
    vx: 0,
    vy: 0,
    previousX: x,
    previousY: y,
    previousHeading: heading,
    thrusting: 0,
  };
}

/** Create the practice course used to evaluate braking and camera motion. */
export function createFlightPractice(): FlightState {
  return {
    tick: 0,
    width: 1700,
    height: 1100,
    ships: [createFlightShip("practice", "retrowflex", 430, 645, -Math.PI / 4)],
    rocks: [
      { x: 540, y: 537, radius: 33 },
      { x: 675, y: 461, radius: 39 },
      { x: 990, y: 388, radius: 55 },
      { x: 1120, y: 650, radius: 46 },
      { x: 760, y: 790, radius: 31 },
    ],
  };
}

/** Create the bounded Baddlar system from its persistent world seed. */
export function createFlightSystem(seed: number): FlightState {
  const random = new RandomNumberGenerator(seed);
  const rocks: FlightRock[] = [];
  for (let index = 0; index < 150; index++) {
    const x = 2100 + random.int(11900);
    const y = 2400 + random.int(7900);
    const radius = 12 + random.int(45);
    if (
      Object.values(FLIGHT_DOCKS).some(
        (dock) => Math.hypot(dock.x - x, dock.y - y) < 480,
      )
    )
      continue;
    if (
      rocks.some(
        (rock) =>
          Math.hypot(rock.x - x, rock.y - y) < rock.radius + radius + 28,
      )
    )
      continue;
    rocks.push({ x, y, radius });
  }
  return { tick: 0, width: 16000, height: 12000, seed, ships: [], rocks };
}

/** Position an owned hull at a clear outbound point. */
export function launchFlightShip(
  state: FlightState,
  id: string,
  hull: HullId,
  from: FlightDockId,
): FlightShip | undefined {
  if (state.ships.some((ship) => ship.id === id)) return undefined;
  const dock = FLIGHT_DOCKS[from];
  for (const heading of [
    0,
    Math.PI / 3,
    -Math.PI / 3,
    Math.PI,
    (Math.PI * 2) / 3,
    (-Math.PI * 2) / 3,
  ]) {
    const x = dock.x + Math.cos(heading) * (dock.radius + 45);
    const y = dock.y + Math.sin(heading) * (dock.radius + 45);
    if (
      state.ships.some(
        (ship) => Math.hypot(ship.x - x, ship.y - y) < SHIP_RADIUS * 3,
      )
    )
      continue;
    if (
      state.rocks.some(
        (rock) =>
          Math.hypot(rock.x - x, rock.y - y) < rock.radius + SHIP_RADIUS,
      )
    )
      continue;
    const ship = createFlightShip(id, hull, x, y, heading);
    state.ships.push(ship);
    return ship;
  }
  return undefined;
}

/** Step exactly one simulation frame from authoritative held intents. */
export function stepFlight(
  state: FlightState,
  inputs: ReadonlyMap<string, FlightControls>,
): void {
  for (const ship of state.ships)
    stepFlightShip(state, ship, inputs.get(ship.id) ?? FLIGHT_IDLE);
  state.tick++;
}

/** Integrate one ship, shared by authoritative stepping and local prediction. */
export function stepFlightShip(
  state: FlightState,
  ship: FlightShip,
  intent: FlightControls,
): void {
  ship.previousX = ship.x;
  ship.previousY = ship.y;
  ship.previousHeading = ship.heading;
  const hull = HULLS[ship.hull];
  ship.heading =
    (ship.heading + intent.turn * hull.turn * FLIGHT_STEP_SECONDS + TAU) % TAU;
  ship.thrusting = intent.brake ? 0 : intent.thrust;
  if (intent.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    const fraction =
      speed > 0 ? Math.max(0, 1 - (310 * FLIGHT_STEP_SECONDS) / speed) : 0;
    ship.vx *= fraction;
    ship.vy *= fraction;
  } else {
    const impulse =
      ship.thrusting *
      hull.thrust *
      FLIGHT_STEP_SECONDS *
      (ship.thrusting < 0 ? 0.58 : 1);
    ship.vx += Math.cos(ship.heading) * impulse;
    ship.vy += Math.sin(ship.heading) * impulse;
  }
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > hull.speed) {
    ship.vx *= hull.speed / speed;
    ship.vy *= hull.speed / speed;
  }
  ship.x += ship.vx * FLIGHT_STEP_SECONDS;
  ship.y += ship.vy * FLIGHT_STEP_SECONDS;
  keepInside(ship, state);
  for (const rock of state.rocks) resolveRockContact(ship, rock);
  keepInside(ship, state);
}

function keepInside(ship: FlightShip, state: FlightState): void {
  const x = Math.max(SHIP_RADIUS, Math.min(state.width - SHIP_RADIUS, ship.x));
  const y = Math.max(SHIP_RADIUS, Math.min(state.height - SHIP_RADIUS, ship.y));
  if (x !== ship.x) ship.vx *= -0.35;
  if (y !== ship.y) ship.vy *= -0.35;
  ship.x = x;
  ship.y = y;
}

function resolveRockContact(ship: FlightShip, rock: FlightRock): void {
  const dx = ship.x - rock.x;
  const dy = ship.y - rock.y;
  const distance = Math.hypot(dx, dy);
  const clearance = rock.radius + SHIP_RADIUS;
  if (distance >= clearance) return;
  const nx = distance > 0 ? dx / distance : 1;
  const ny = distance > 0 ? dy / distance : 0;
  ship.x = rock.x + nx * clearance;
  ship.y = rock.y + ny * clearance;
  const approach = ship.vx * nx + ship.vy * ny;
  if (approach < 0) {
    ship.vx -= 1.45 * approach * nx;
    ship.vy -= 1.45 * approach * ny;
  }
}

/** A landing is safe only inside the dock radius at low relative speed. */
export function canDock(ship: FlightShip, dock: FlightRock): boolean {
  return (
    Math.hypot(ship.x - dock.x, ship.y - dock.y) <= dock.radius &&
    Math.hypot(ship.vx, ship.vy) <= 32
  );
}
