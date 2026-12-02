/** Tileless, platform-independent 60 Hz flight world. */
import type {
  FlightContract,
  FlightOutfitId,
  Freight,
} from "./flight-equipment";
import {
  ENCOUNTERS,
  courierInput,
  stepFlightServices,
  updateFlightEcology,
} from "./flight-ecology";
import {
  createFlightVitals,
  FlightProjectile,
  FlightVitals,
  raiderInput,
  stepFlightWeapons,
  stepProjectiles,
} from "./flight-combat";
import { FlightGrid } from "./flight-grid";
import { RandomNumberGenerator } from "../utils/rng";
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
  rockId?: number;
  integrity?: number;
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
  hostile?: boolean;
  npc?: "raider" | "sentry" | "skirmisher" | "courier";
  practice?: boolean;
  practiceHeld?: boolean;
  practiceWins?: number;
  practiceVitals?: FlightVitals;
  routeIndex?: number;
  respawnAt?: number;
  home?: FlightPoint;
  outfits?: FlightOutfitId[];
  freight?: Freight;
  missionFreight?: number;
  scanUntil?: number;
  waitingForWarning?: boolean;
  towAt?: number;
  contract?: FlightContract;
  vitals: FlightVitals;
}

export interface FlightSalvage extends FlightPoint {
  id: number;
  cargo: Freight;
  ownerId?: string;
  exclusiveUntil?: number;
  expires: number;
}

export interface FlightState {
  tick: number;
  width: number;
  height: number;
  seed?: number;
  ships: FlightShip[];
  rocks: FlightRock[];
  combat?: boolean;
  projectiles?: FlightProjectile[];
  nextProjectileId?: number;
  salvage?: FlightSalvage[];
  nextSalvageId?: number;
  nextRockId?: number;
  rockRevision?: number;
  replenishAt?: number;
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
    vitals: createFlightVitals(hull),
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
    rocks.push({ rockId: index + 1, x, y, radius, integrity: radius * 0.9 });
  }
  return {
    tick: 0,
    width: 16000,
    height: 12000,
    seed,
    combat: true,
    nextRockId: 151,
    ships: [
      {
        ...createFlightShip("raider:approach", "tarkoz", 4210, 7210, Math.PI),
        hostile: true,
        npc: "raider",
        home: { x: 4210, y: 7210 },
      },
      ...ENCOUNTERS.map(
        ({ id, hull, npc, x, y }): FlightShip => ({
          ...createFlightShip(id, hull, x, y, Math.PI),
          hostile: npc !== "courier",
          npc,
          home: { x, y },
        }),
      ),
    ],
    rocks,
  };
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
    Math.PI / 6,
    -Math.PI / 6,
    Math.PI / 2,
    -Math.PI / 2,
    (Math.PI * 5) / 6,
    (-Math.PI * 5) / 6,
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

const rockGrids = new WeakMap<
  FlightState,
  { grid: FlightGrid<FlightRock>; revision: number; rocks: FlightRock[] }
>();

/** Reuse the static collision grid until a rock is created or removed. */
export function flightRockGrid(state: FlightState): FlightGrid<FlightRock> {
  const revision = state.rockRevision ?? 0;
  const cached = rockGrids.get(state);
  if (cached && cached.revision === revision && cached.rocks === state.rocks)
    return cached.grid;
  const grid = new FlightGrid<FlightRock>();
  for (const rock of state.rocks)
    grid.insert(rock, rock.x, rock.y, rock.x, rock.y, rock.radius);
  rockGrids.set(state, { grid, revision, rocks: state.rocks });
  return grid;
}

/** Step exactly one simulation frame from authoritative held intents. */
export function stepFlight(
  state: FlightState,
  inputs: ReadonlyMap<string, FlightControls>,
): void {
  const rocks = state.rocks.length > 16 ? flightRockGrid(state) : undefined;
  for (const ship of state.ships) {
    if (ship.vitals.armor <= 0 && !ship.practice) continue;
    const control =
      ship.npc === "courier"
        ? courierInput(state, ship)
        : ship.hostile
          ? raiderInput(state, ship)
          : (inputs.get(ship.id) ?? FLIGHT_IDLE);
    if (state.combat && !ship.npc) stepFlightServices(state, ship, control);
    stepFlightShip(state, ship, control, rocks, true);
    if (state.combat) stepFlightWeapons(state, ship, control);
  }
  if (state.combat) {
    stepProjectiles(state);
    updateFlightEcology(state);
  }
  state.tick++;
}

/** Integrate one ship, shared by authoritative stepping and local prediction. */
export function stepFlightShip(
  state: FlightState,
  ship: FlightShip,
  intent: FlightControls,
  rocks?: FlightGrid<FlightRock>,
  authoritative = false,
): void {
  ship.previousX = ship.x;
  ship.previousY = ship.y;
  ship.previousHeading = ship.heading;
  const hull = HULLS[ship.hull];
  const active = ship.vitals.activeUntil > state.tick;
  const turnRate =
    active && ship.hull === "retrowflex" ? hull.turn * 0.65 : hull.turn;
  const steering = ship.outfits?.includes("vanes")
    ? 1.12
    : ship.outfits?.includes("rack")
      ? 0.94
      : 1;
  const maxSpeed =
    active && ship.hull === "vyssaro" ? hull.speed * 1.34 : hull.speed;
  if (active && ship.hull === "avarren") {
    const lateralX = -Math.sin(ship.heading);
    const lateralY = Math.cos(ship.heading);
    const lateralSpeed = ship.vx * lateralX + ship.vy * lateralY;
    ship.vx -= lateralX * lateralSpeed * 0.1;
    ship.vy -= lateralY * lateralSpeed * 0.1;
  }
  ship.heading =
    (ship.heading +
      intent.turn * turnRate * steering * FLIGHT_STEP_SECONDS +
      TAU) %
    TAU;
  ship.thrusting = intent.brake ? 0 : intent.thrust;
  if (intent.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    const fraction =
      speed > 0
        ? Math.max(
            0,
            1 -
              ((ship.hull === "dromvok" ? 235 : 310) * FLIGHT_STEP_SECONDS) /
                speed,
          )
        : 0;
    ship.vx *= fraction;
    ship.vy *= fraction;
  } else {
    const impulse =
      ship.thrusting *
      hull.thrust *
      FLIGHT_STEP_SECONDS *
      (ship.thrusting < 0 ? (ship.hull === "tarkoz" ? 0.47 : 0.58) : 1) *
      (active && ship.hull === "avarren" ? 0.55 : 1);
    ship.vx += Math.cos(ship.heading) * impulse;
    ship.vy += Math.sin(ship.heading) * impulse;
  }
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > maxSpeed) {
    ship.vx *= maxSpeed / speed;
    ship.vy *= maxSpeed / speed;
  }
  ship.x += ship.vx * FLIGHT_STEP_SECONDS;
  ship.y += ship.vy * FLIGHT_STEP_SECONDS;
  keepInside(ship, state);
  const candidates =
    rocks ?? (state.rocks.length > 16 ? flightRockGrid(state) : undefined);
  for (const rock of candidates?.query(
    ship.previousX,
    ship.previousY,
    ship.x,
    ship.y,
    SHIP_RADIUS,
  ) ?? state.rocks)
    resolveRockContact(
      ship,
      rock,
      authoritative && state.combat && !ship.practice ? state.tick : undefined,
    );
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

function resolveRockContact(
  ship: FlightShip,
  rock: FlightRock,
  damageTick?: number,
): void {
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
  if (approach < -75 && damageTick !== undefined) {
    const damage = (-approach - 75) * 0.13;
    const shield = Math.min(ship.vitals.shield, damage);
    ship.vitals.shield -= shield;
    ship.vitals.armor = Math.max(0, ship.vitals.armor - damage + shield);
    ship.vitals.damagedAt = damageTick;
    ship.vitals.cloaked = false;
  }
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
