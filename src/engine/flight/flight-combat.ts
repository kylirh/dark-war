/** Host-authoritative flight AI, weapons, and swept projectile contacts. */
import { hitRock, inShippingLane, PRACTICE_ZONE } from "./flight-ecology";
import { maxShield } from "./flight-equipment";
import {
  FLIGHT_DOCKS,
  FLIGHT_HARDPOINTS,
  FLIGHT_WEAPONS,
  HULLS,
  MISSILE_GUIDANCE,
} from "./flight-content";
import {
  FLIGHT_IDLE,
  FLIGHT_STEP_SECONDS,
  FlightControls,
} from "./flight-controls";
import { FlightGrid, segmentCircleTime } from "./flight-grid";
import { flightRockGrid } from "./flight-world";
import type { FlightRock, FlightShip, FlightState } from "./flight-world";

const DT = FLIGHT_STEP_SECONDS;
const WARNING_STEPS = 48;
const SHIP_HIT_RADIUS = 15;

export interface FlightVitals {
  shield: number;
  armor: number;
  energy: number;
  heat: number;
  missiles: number;
  gunReady: number;
  missileReady: number;
  utilityReady: number;
  activeUntil: number;
  lockedSince?: number;
  lockId?: string;
  cloaked: boolean;
  utilityHeld: boolean;
  damagedAt: number;
  /** Shots fired so far, wrapping at 256, so no volley goes unheard. */
  gunShots: number;
  missileShots: number;
  mineShots: number;
  warningUntil: number;
  threats?: Record<string, { until: number; lastSeen: number }>;
}

export interface FlightProjectile {
  id: number;
  type: "bullet" | "missile" | "mine" | "plasma";
  ownerId: string;
  hostile: boolean;
  practice?: boolean;
  targetId?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  born: number;
  guidanceSpeed?: number;
  guidanceTurn?: number;
  expires: number;
}

const SHOT_COUNTERS = {
  bullet: "gunShots",
  plasma: "gunShots",
  missile: "missileShots",
  mine: "mineShots",
} as const;

/** Initialize ship damage and weapon state from the chosen hull. */
export function createFlightVitals(hull: FlightShip["hull"]): FlightVitals {
  return {
    shield: HULLS[hull].shield,
    armor: HULLS[hull].armor,
    energy: 100,
    heat: 0,
    missiles: 6,
    gunReady: 0,
    missileReady: 0,
    utilityReady: 0,
    activeUntil: 0,
    cloaked: false,
    utilityHeld: false,
    damagedAt: -600,
    gunShots: 0,
    missileShots: 0,
    mineShots: 0,
    warningUntil: 0,
  };
}

function angleDifference(to: number, from: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function inProtectedAirspace(x: number, y: number): boolean {
  return Object.values(FLIGHT_DOCKS).some(
    (dock) => Math.hypot(dock.x - x, dock.y - y) < dock.radius + 85,
  );
}

function canSense(
  observer: FlightShip,
  target: FlightShip,
  distance: number,
): boolean {
  return (
    observer !== target &&
    target.vitals.armor > 0 &&
    combatOpponents(observer, target) &&
    (!target.vitals.cloaked || distance < 95)
  );
}

function combatOpponents(observer: FlightShip, target: FlightShip): boolean {
  if (observer.practice || target.practice)
    return observer.practice === true && target.practice === true;
  return (observer.hostile === true) !== (target.hostile === true);
}

function warnPilot(
  state: FlightState,
  target: FlightShip,
  source: string,
): number {
  const threats = target.vitals.threats ?? (target.vitals.threats = {});
  const previous = Object.prototype.hasOwnProperty.call(threats, source)
    ? threats[source]
    : undefined;
  const until =
    !previous ||
    state.tick - previous.lastSeen > 360 ||
    target.waitingForWarning
      ? state.tick + WARNING_STEPS
      : previous.until;
  if (previous) {
    previous.until = until;
    previous.lastSeen = state.tick;
  } else threats[source] = { until, lastSeen: state.tick };
  target.vitals.warningUntil = Math.max(target.vitals.warningUntil, until);
  return until;
}

/** Choose steering and weapon intent using the same controls as a player. */
export function raiderInput(
  state: FlightState,
  actor: FlightShip,
): FlightControls {
  if (actor.vitals.armor <= 0 || inProtectedAirspace(actor.x, actor.y))
    return { ...FLIGHT_IDLE, brake: true };
  const target = state.ships.find((ship) => {
    const distance = Math.hypot(ship.x - actor.x, ship.y - actor.y);
    return (
      distance < 590 &&
      canSense(actor, ship, distance) &&
      !inProtectedAirspace(ship.x, ship.y) &&
      !inShippingLane(ship.x, ship.y)
    );
  });
  if (!target) {
    const home = actor.home;
    if (home && Math.hypot(actor.x - home.x, actor.y - home.y) > 110) {
      const angle = angleDifference(
        Math.atan2(home.y - actor.y, home.x - actor.x),
        actor.heading,
      );
      return {
        turn: Math.abs(angle) < 0.05 ? 0 : angle > 0 ? 1 : -1,
        thrust: Math.abs(angle) < 0.6 ? 1 : 0,
        brake: Math.abs(angle) > 1.2,
      };
    }
    return { ...FLIGHT_IDLE, brake: true };
  }
  const warningUntil = warnPilot(state, target, actor.id);
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const range = Math.hypot(dx, dy);
  const fleeing =
    actor.vitals.armor < 15 || (actor.npc === "skirmisher" && range < 220);
  const preferred =
    actor.npc === "skirmisher" ? 380 : actor.npc === "sentry" ? 295 : 235;
  const aim = angleDifference(
    Math.atan2(dy + target.vy * 0.25, dx + target.vx * 0.25) +
      (fleeing ? Math.PI : 0),
    actor.heading,
  );
  const aligned = Math.abs(aim) < 0.23 && range < 510;
  const cover =
    aligned &&
    [...flightRockGrid(state).query(actor.x, actor.y, target.x, target.y)].some(
      (rock) =>
        segmentCircleTime(
          actor.x - rock.x,
          actor.y - rock.y,
          target.x - rock.x,
          target.y - rock.y,
          rock.radius,
        ) !== Infinity,
    );
  const armed = !fleeing && warningUntil <= state.tick && !cover;
  return {
    turn:
      Math.abs(aim) <= HULLS[actor.hull].turn * DT * 0.5 ? 0 : aim > 0 ? 1 : -1,
    thrust: fleeing || (range > preferred && Math.abs(aim) < 1.1) ? 1 : 0,
    brake: !fleeing && range < preferred - 25,
    primary: armed && Math.abs(aim) < 0.13 && range < 385,
    secondary: armed && Math.abs(aim) < 0.23 && range < 510,
  };
}

function spawnProjectile(
  state: FlightState,
  ship: FlightShip,
  type: FlightProjectile["type"],
  damage: number,
  speed: number,
  lateral = 0,
  targetId?: string,
): void {
  const dx = Math.cos(ship.heading);
  const dy = Math.sin(ship.heading);
  const mounts = FLIGHT_HARDPOINTS[ship.hull];
  const [forward, port] =
    type === "missile"
      ? mounts.missile
      : type === "mine"
        ? [-21, 0]
        : mounts.gun;
  const offset = type === "missile" ? port : lateral;
  const projectile: FlightProjectile = {
    id: state.nextProjectileId ?? 1,
    type,
    ownerId: ship.id,
    hostile: ship.hostile === true,
    practice: ship.practice === true,
    targetId,
    ...(type === "missile" && {
      guidanceSpeed: speed,
      guidanceTurn: MISSILE_GUIDANCE[ship.hull][1],
    }),
    x: ship.x + dx * forward - dy * offset,
    y: ship.y + dy * forward + dx * offset,
    vx: dx * speed + ship.vx * (type === "mine" ? 0 : 0.65),
    vy: dy * speed + ship.vy * (type === "mine" ? 0 : 0.65),
    damage,
    born: state.tick,
    expires:
      state.tick + (type === "mine" ? 600 : type === "missile" ? 120 : 90),
  };
  const shots = state.projectiles ?? (state.projectiles = []);
  if (shots.length >= 1024) return;
  state.nextProjectileId = projectile.id + 1;
  shots.push(projectile);
  const counter = SHOT_COUNTERS[type];
  ship.vitals[counter] = (ship.vitals[counter] + 1) & 0xff;
}

/** Update resources in a fixed order and fire eligible actions from hardpoints. */
export function stepFlightWeapons(
  state: FlightState,
  ship: FlightShip,
  input: FlightControls,
): void {
  const vitals = ship.vitals;
  if (vitals.armor <= 0) return;
  const { tick } = state;
  const weapon = FLIGHT_WEAPONS[ship.hull];
  vitals.energy = Math.min(100, vitals.energy + 0.25);
  vitals.heat = Math.max(
    0,
    vitals.heat - (ship.outfits?.includes("sink") ? 0.64 : 0.45),
  );
  if (ship.hull === "vyssaro" && vitals.activeUntil > tick) {
    vitals.heat += 0.82;
    if (vitals.heat >= 100) vitals.activeUntil = tick;
  }
  if (tick - vitals.damagedAt > 160 && vitals.activeUntil <= tick) {
    vitals.shield = Math.min(
      maxShield(ship),
      vitals.shield + (ship.hull === "retrowflex" ? 0.19 : 0.12),
    );
  }
  if (vitals.cloaked) {
    vitals.energy = Math.max(0, vitals.energy - 0.55);
    if (vitals.energy === 0 || inProtectedAirspace(ship.x, ship.y))
      vitals.cloaked = false;
  }
  const activate =
    input.utility &&
    !vitals.utilityHeld &&
    tick >= vitals.utilityReady &&
    vitals.energy >= 20;
  vitals.utilityHeld = input.utility === true;
  if (activate && !inProtectedAirspace(ship.x, ship.y)) {
    vitals.energy -= 20;
    vitals.utilityReady = tick + 210;
    if (ship.hull === "vezrik") vitals.cloaked = !vitals.cloaked;
    else if (ship.hull === "dromvok") {
      if (input.brake) spawnProjectile(state, ship, "mine", 38, 0);
      else spawnProjectile(state, ship, "plasma", 34, 235);
    } else {
      vitals.activeUntil = tick + (ship.hull === "tarkoz" ? 95 : 72);
    }
  }
  if (inProtectedAirspace(ship.x, ship.y)) {
    vitals.lockId = undefined;
    vitals.lockedSince = undefined;
    vitals.threats = undefined;
    vitals.warningUntil = 0;
    return;
  }
  if (
    (state.projectiles?.length ?? 0) <=
      (ship.hull === "tarkoz" ? 1022 : 1023) &&
    input.primary &&
    tick >= vitals.gunReady &&
    vitals.energy >= weapon.energy &&
    vitals.heat <= 88
  ) {
    if (ship.hull === "tarkoz") {
      spawnProjectile(
        state,
        ship,
        "bullet",
        weapon.bullet,
        weapon.bulletSpeed,
        -FLIGHT_HARDPOINTS[ship.hull].gun[1],
      );
      spawnProjectile(
        state,
        ship,
        "bullet",
        weapon.bullet,
        weapon.bulletSpeed,
        FLIGHT_HARDPOINTS[ship.hull].gun[1],
      );
    } else
      spawnProjectile(state, ship, "bullet", weapon.bullet, weapon.bulletSpeed);
    vitals.energy -= weapon.energy;
    vitals.heat += ship.hull === "tarkoz" ? 16 : 9;
    vitals.gunReady =
      tick +
      (ship.hull === "tarkoz" && vitals.activeUntil > tick
        ? 8
        : weapon.cadence);
    vitals.cloaked = false;
  }
  const target = input.secondary
    ? state.ships.find((actor) => {
        const distance = Math.hypot(actor.x - ship.x, actor.y - ship.y);
        const offset = angleDifference(
          Math.atan2(actor.y - ship.y, actor.x - ship.x),
          ship.heading,
        );
        return (
          distance < 620 &&
          canSense(ship, actor, distance) &&
          Math.abs(offset) < 0.36
        );
      })
    : undefined;
  if (!target || target.id !== vitals.lockId) {
    vitals.lockId = target?.id;
    vitals.lockedSince = target ? tick : undefined;
  }
  if (
    (state.projectiles?.length ?? 0) < 1024 &&
    target &&
    tick - (vitals.lockedSince ?? tick) >= 30 &&
    tick >= vitals.missileReady &&
    vitals.missiles > 0 &&
    vitals.energy >= 16 &&
    vitals.heat <= 84
  ) {
    spawnProjectile(
      state,
      ship,
      "missile",
      weapon.missile,
      MISSILE_GUIDANCE[ship.hull][0],
      0,
      target.id,
    );
    vitals.missiles--;
    vitals.energy -= 16;
    vitals.heat += 13;
    vitals.missileReady = tick + (ship.hull === "dromvok" ? 148 : 110);
    vitals.cloaked = false;
  }
}

function applyFlightDamage(
  state: FlightState,
  ship: FlightShip,
  projectile: FlightProjectile,
): void {
  const vitals = ship.vitals;
  const direction = angleDifference(
    Math.atan2(projectile.y - ship.y, projectile.x - ship.x),
    ship.heading,
  );
  const braced =
    ship.hull === "retrowflex" &&
    vitals.activeUntil > state.tick &&
    Math.abs(direction) < Math.PI / 3;
  let damage = projectile.damage * (braced ? 0.72 : 1);
  const shieldDamage = Math.min(vitals.shield, damage);
  vitals.shield -= shieldDamage;
  damage -= shieldDamage;
  vitals.armor = Math.max(0, vitals.armor - damage);
  vitals.damagedAt = state.tick;
  vitals.cloaked = false;
}

/** Resolve earliest relative-motion contacts on the authoritative simulation. */
export function stepProjectiles(state: FlightState): void {
  if (!state.projectiles?.length) return;
  const grid = new FlightGrid<FlightShip>();
  const rocks = flightRockGrid(state);
  for (const ship of state.ships)
    grid.insert(
      ship,
      ship.previousX,
      ship.previousY,
      ship.x,
      ship.y,
      SHIP_HIT_RADIUS,
    );
  state.projectiles = state.projectiles.filter((shot) => {
    if (state.tick >= shot.expires) return false;
    if (shot.targetId) {
      const target = state.ships.find(
        (actor) =>
          actor.id === shot.targetId &&
          !actor.vitals.cloaked &&
          actor.vitals.armor > 0,
      );
      if (target) {
        const direction = Math.atan2(shot.vy, shot.vx);
        const offset = angleDifference(
          Math.atan2(target.y - shot.y, target.x - shot.x),
          direction,
        );
        const turn = shot.guidanceTurn ?? 0.055;
        const speed = shot.guidanceSpeed ?? 360;
        const heading = direction + Math.max(-turn, Math.min(turn, offset));
        shot.vx = Math.cos(heading) * speed;
        shot.vy = Math.sin(heading) * speed;
      } else shot.targetId = undefined;
    }
    const x = shot.x + shot.vx * DT;
    const y = shot.y + shot.vy * DT;
    if (x < 0 || y < 0 || x > state.width || y > state.height) return false;
    let impact = Infinity;
    let hit: FlightShip | undefined;
    let asteroid: FlightRock | undefined;
    for (const body of rocks.query(shot.x, shot.y, x, y)) {
      if (body.integrity !== undefined && body.integrity <= 0) continue;
      const contact = segmentCircleTime(
        shot.x - body.x,
        shot.y - body.y,
        x - body.x,
        y - body.y,
        body.radius,
      );
      if (contact <= impact) {
        impact = contact;
        hit = undefined;
        asteroid = body;
      }
    }
    for (const body of grid.query(shot.x, shot.y, x, y)) {
      if (
        body.id === shot.ownerId ||
        (shot.practice
          ? !body.practice
          : body.practice || (body.hostile === true) === shot.hostile) ||
        body.vitals.armor <= 0 ||
        inProtectedAirspace(body.x, body.y) ||
        (shot.type === "mine" && state.tick - shot.born < 36)
      )
        continue;
      const contact = segmentCircleTime(
        shot.x - body.previousX,
        shot.y - body.previousY,
        x - body.x,
        y - body.y,
        SHIP_HIT_RADIUS,
      );
      if (contact < impact || (contact === impact && hit && body.id < hit.id)) {
        impact = contact;
        hit = body;
        asteroid = undefined;
      }
    }
    if (impact !== Infinity) {
      if (asteroid && !shot.practice) hitRock(state, asteroid, shot.damage);
      const damage = (body: FlightShip, factor = 1): void => {
        if (shot.hostile && inShippingLane(body.x, body.y)) return;
        if (shot.hostile && state.tick < warnPilot(state, body, shot.ownerId))
          return;
        applyFlightDamage(
          state,
          body,
          factor === 1 ? shot : { ...shot, damage: shot.damage * factor },
        );
        if (body.practice && body.vitals.armor <= 0) {
          const scorer = state.ships.find(
            (actor) => actor.id === shot.ownerId && actor.practice,
          );
          if (scorer) scorer.practiceWins = (scorer.practiceWins ?? 0) + 1;
          body.vitals = createFlightVitals(body.hull);
          body.x = body.previousX = PRACTICE_ZONE.x - 195;
          body.y = body.previousY = PRACTICE_ZONE.y + (state.tick % 97);
          body.vx = body.vy = 0;
        }
      };
      if (hit) damage(hit);
      if (
        shot.type === "plasma" ||
        shot.type === "mine" ||
        shot.type === "missile"
      ) {
        const atX = shot.x + (x - shot.x) * impact;
        const atY = shot.y + (y - shot.y) * impact;
        const radius = shot.type === "mine" ? 55 : 38;
        for (const body of grid.query(atX, atY, atX, atY, radius)) {
          if (
            hit === body ||
            body.id === shot.ownerId ||
            body.vitals.armor <= 0 ||
            inProtectedAirspace(body.x, body.y) ||
            (shot.practice
              ? !body.practice
              : body.practice || (body.hostile === true) === shot.hostile)
          )
            continue;
          const distance = Math.hypot(body.x - atX, body.y - atY);
          if (distance < radius) damage(body, 0.7 * (1 - distance / radius));
        }
      }
      return false;
    }
    shot.x = x;
    shot.y = y;
    return true;
  });
}
