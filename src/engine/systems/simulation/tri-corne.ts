/** Individual grazing, flocking, flight and retaliation for surface tri-cornes. */
import { CREATURE_VOICES } from "../../content/creature-voices";
import { queueWorldSound } from "../../utils/sound-cues";
import { TRI_CORNE_MEADOW } from "../../content/tri-cornes";
import {
  CELL_CONFIG,
  Entity,
  EntityKind,
  EventData,
  GameState,
  Monster,
  MonsterType,
  Player,
  TileType,
} from "../../types";
import { RNG } from "../../utils/rng";
import { wrapDelta, wrapValue } from "../../utils/wrap";
import {
  SIM_DT_MS,
  TRI_CORNE_RAM_RANGE,
  TRI_CORNE_RAM_REACH,
  TRI_CORNE_RAM_SPEED,
} from "./constants";
import { canActorAct, hasClearLineOfSight } from "./sim-helpers";

const PERSONAL_SPACE = 51;
const HERD_SIGHT = CELL_CONFIG.w * 9;
const RALLY_RADIUS = CELL_CONFIG.w * 5;
const ACTOR_BUFFER = 44;
const PLAYER_BUFFER = CELL_CONFIG.w * 8;
const HOSTILITY_TICKS = 30_000 / SIM_DT_MS;
const SHOT_FLIGHT_TICKS = 32;
const FLIGHT_SPEED = 270;
const GRAZE_SPEED = 36;
const STEERING_ANGLES = [0, 1, -1, 2, -2] as const;

type Actor = Player | Monster;
type Point = Pick<Actor, "worldX" | "worldY">;
type Offset = { x: number; y: number };
type Damage = Extract<EventData, { type: "DAMAGE" }>;

function isLivingActor(entity: Entity | undefined): entity is Actor {
  return (
    entity !== undefined &&
    (entity.kind === EntityKind.PLAYER || entity.kind === EntityKind.MONSTER) &&
    entity.hp > 0
  );
}

function isTriCorne(entity: Entity): entity is Monster {
  return (
    entity.kind === EntityKind.MONSTER &&
    entity.type === MonsterType.TRI_CORNE &&
    entity.hp > 0
  );
}

export function triCorneOffset(
  state: GameState,
  from: Point,
  to: Point,
): Offset {
  if (state.levelKind !== "outside")
    return { x: to.worldX - from.worldX, y: to.worldY - from.worldY };
  return {
    x: wrapDelta(from.worldX, to.worldX, state.mapWidth * CELL_CONFIG.w),
    y: wrapDelta(from.worldY, to.worldY, state.mapHeight * CELL_CONFIG.h),
  };
}

function visibleOffset(
  state: GameState,
  from: Point,
  to: Point,
  radius: number,
): Offset | undefined {
  const offset = triCorneOffset(state, from, to);
  if (Math.hypot(offset.x, offset.y) > radius) return undefined;
  if (
    !hasClearLineOfSight(
      state.tiles,
      from.worldX,
      from.worldY,
      from.worldX + offset.x,
      from.worldY + offset.y,
      state.levelKind === "outside",
    )
  )
    return undefined;
  return offset;
}

function steer(
  state: GameState,
  monster: Monster,
  direction: Offset,
  speed: number,
): void {
  monster.velocityX = 0;
  monster.velocityY = 0;
  if (Math.hypot(direction.x, direction.y) < 0.01) return;

  const heading = Math.atan2(direction.y, direction.x);
  for (const offset of STEERING_ANGLES) {
    const angle = heading + (offset * Math.PI) / 4;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    const probeX = wrapValue(
      Math.floor((monster.worldX + x * 23) / CELL_CONFIG.w),
      state.mapWidth,
    );
    const probeY = wrapValue(
      Math.floor((monster.worldY + y * 23) / CELL_CONFIG.h),
      state.mapHeight,
    );
    if (state.tiles.getTile(probeX, probeY) === TileType.HOLE) continue;
    if (
      (probeX !== monster.gridX || probeY !== monster.gridY) &&
      !state.tiles.canTraverse(
        monster.gridX,
        monster.gridY,
        probeX,
        probeY,
        true,
      )
    )
      continue;
    monster.facingAngle = angle;
    monster.velocityX = x * speed;
    monster.velocityY = y * speed;
    return;
  }
}

function hostileTarget(state: GameState, monster: Monster): Actor | undefined {
  if (
    monster.peaceful ||
    (monster.triCorne?.hostileUntilTick ?? Infinity) <= state.sim.nowTick
  )
    return undefined;
  const attacker = monster.lastAttackerId
    ? state.entityManager.getById(monster.lastAttackerId)
    : undefined;
  if (isLivingActor(attacker)) return attacker;
  let nearest: Player | undefined;
  let bestDistance = HERD_SIGHT;
  for (const player of state.players) {
    if (player.hp <= 0) continue;
    const offset = visibleOffset(state, monster, player, bestDistance);
    if (!offset) continue;
    bestDistance = Math.hypot(offset.x, offset.y);
    nearest = player;
  }
  return nearest;
}

/** Return the current target when a hostile tri-corne can land a ram. */
export function triCorneRamTarget(
  state: GameState,
  monster: Monster,
): Actor | undefined {
  const target = hostileTarget(state, monster);
  return target && visibleOffset(state, monster, target, TRI_CORNE_RAM_REACH)
    ? target
    : undefined;
}

function steerHostile(state: GameState, monster: Monster): void {
  const target = hostileTarget(state, monster);
  if (!target || !canActorAct(state, monster.id, state.sim.nowTick)) {
    steer(state, monster, { x: 0, y: 0 }, 0);
    return;
  }
  const offset = triCorneOffset(state, monster, target);
  const distance = Math.hypot(offset.x, offset.y);
  if (
    distance <= TRI_CORNE_RAM_REACH &&
    visibleOffset(state, monster, target, TRI_CORNE_RAM_REACH)
  ) {
    steer(state, monster, { x: 0, y: 0 }, 0);
    return;
  }
  steer(
    state,
    monster,
    offset,
    distance <= TRI_CORNE_RAM_RANGE ? TRI_CORNE_RAM_SPEED : 195,
  );
}

function becomeHostile(
  monster: Monster,
  attackerId: string | undefined,
  untilTick: number,
): void {
  monster.peaceful = false;
  monster.alertLevel = 100;
  monster.lastAttackerId = attackerId;
  monster.triCorne = { hostileUntilTick: untilTick };
}

/** Propagate hostility only through nearby tri-cornes on the same side of cover. */
function rallyHerd(state: GameState, herd: Monster[]): void {
  const tick = state.sim.nowTick;
  for (const member of herd) {
    if (member.peaceful) continue;
    const behavior = (member.triCorne ??= {});
    behavior.hostileUntilTick ??= tick + HOSTILITY_TICKS;
    if (behavior.hostileUntilTick <= tick) {
      member.peaceful = true;
      member.alertLevel = 0;
      member.lastAttackerId = undefined;
      member.triCorne = {};
    }
  }
  const hostile = herd.filter((member) => !member.peaceful);
  hostile.sort(
    (a, b) => b.triCorne!.hostileUntilTick! - a.triCorne!.hostileUntilTick!,
  );
  for (const member of hostile) {
    const untilTick = member.triCorne!.hostileUntilTick!;
    for (const neighbor of herd) {
      if (
        (neighbor.triCorne?.hostileUntilTick ?? 0) >= untilTick ||
        !visibleOffset(state, member, neighbor, RALLY_RADIUS)
      )
        continue;
      becomeHostile(neighbor, member.lastAttackerId, untilTick);
      hostile.push(neighbor);
    }
  }
}

/** React in the damage tick, before the next scheduled steering pass. */
export function reactToTriCorneDamage(
  state: GameState,
  monster: Monster,
  damage: Damage,
): void {
  if (monster.hp <= 0) return;
  if (
    !monster.peaceful ||
    damage.attack === "melee" ||
    (damage.attack === "projectile" && monster.hp * 3 <= monster.hpMax * 2)
  ) {
    if (monster.peaceful)
      queueWorldSound(state, CREATURE_VOICES[monster.type].alert!, monster);
    becomeHostile(
      monster,
      damage.sourceId ?? monster.lastAttackerId,
      state.sim.nowTick + HOSTILITY_TICKS,
    );
    const herd = state.entities.filter(isTriCorne);
    rallyHerd(state, herd);
    for (const member of herd)
      if (!member.peaceful) steerHostile(state, member);
    return;
  }

  const source = damage.sourceId
    ? state.entityManager.getById(damage.sourceId)
    : undefined;
  const away = source
    ? triCorneOffset(state, source, monster)
    : { x: Math.cos(monster.facingAngle), y: Math.sin(monster.facingAngle) };
  const direction =
    Math.hypot(damage.knockbackX ?? 0, damage.knockbackY ?? 0) > 0
      ? { x: damage.knockbackX ?? 0, y: damage.knockbackY ?? 0 }
      : away;
  const behavior = (monster.triCorne ??= {});
  behavior.graze = undefined;
  behavior.flight = {
    ...direction,
    untilTick: state.sim.nowTick + SHOT_FLIGHT_TICKS,
    fromShot: true,
  };
  steer(state, monster, direction, FLIGHT_SPEED);
}

function steerPeaceful(
  state: GameState,
  monster: Monster,
  herd: Monster[],
  actors: Actor[],
): void {
  const behavior = (monster.triCorne ??= {});
  const tick = state.sim.nowTick;
  const shotFlight = behavior.flight;
  if (shotFlight?.fromShot && tick < shotFlight.untilTick) {
    steer(state, monster, shotFlight, FLIGHT_SPEED);
    return;
  }
  behavior.flight = undefined;

  let escape: Offset | undefined;
  let escapeSpeed = 0;
  for (const actor of actors) {
    const isPlayer = actor.kind === EntityKind.PLAYER;
    const offset = visibleOffset(
      state,
      monster,
      actor,
      isPlayer ? PLAYER_BUFFER : ACTOR_BUFFER,
    );
    if (!offset) continue;
    const distance = Math.hypot(offset.x, offset.y);
    const urgency = Math.min(
      1,
      (PLAYER_BUFFER - distance) / (PLAYER_BUFFER - ACTOR_BUFFER),
    );
    const speed = isPlayer
      ? 14 + (FLIGHT_SPEED - 14) * urgency ** 2
      : FLIGHT_SPEED;
    if (speed <= escapeSpeed) continue;
    escapeSpeed = speed;
    escape =
      distance > 0
        ? { x: -offset.x, y: -offset.y }
        : {
            x: Math.cos(monster.facingAngle),
            y: Math.sin(monster.facingAngle),
          };
  }
  if (escape) {
    behavior.graze = undefined;
    behavior.grazeReadyTick = tick + 20;
    steer(state, monster, escape, escapeSpeed);
    return;
  }

  const separation = { x: 0, y: 0 };
  const cohesion = { x: 0, y: 0 };
  let otherCount = 0;
  for (const neighbor of herd) {
    if (neighbor === monster) continue;
    const offset = visibleOffset(state, monster, neighbor, HERD_SIGHT);
    if (!offset) continue;
    const distance = Math.hypot(offset.x, offset.y);
    if (distance > 0 && distance < PERSONAL_SPACE) {
      const weight = (PERSONAL_SPACE - distance) / distance;
      separation.x -= offset.x * weight;
      separation.y -= offset.y * weight;
    }
    cohesion.x += offset.x;
    cohesion.y += offset.y;
    otherCount++;
  }
  const home = triCorneOffset(state, monster, {
    worldX: (TRI_CORNE_MEADOW.x + 0.5) * CELL_CONFIG.w,
    worldY: (TRI_CORNE_MEADOW.y + 0.5) * CELL_CONFIG.h,
  });
  const distanceHome = Math.hypot(home.x, home.y);

  if (Math.hypot(separation.x, separation.y) > 2) {
    steer(state, monster, separation, GRAZE_SPEED);
    return;
  }

  const herdDistance =
    otherCount > 0 ? Math.hypot(cohesion.x, cohesion.y) / otherCount : 0;
  if (herdDistance > 95) {
    steer(state, monster, cohesion, GRAZE_SPEED);
    return;
  }
  if (distanceHome > (otherCount > 0 ? 10 : 4) * CELL_CONFIG.w) {
    steer(state, monster, home, GRAZE_SPEED);
    return;
  }

  if (behavior.graze) {
    const { x, y, untilTick } = behavior.graze;
    const direction = triCorneOffset(state, monster, { worldX: x, worldY: y });
    if (tick < untilTick && Math.hypot(direction.x, direction.y) > 6) {
      steer(state, monster, direction, GRAZE_SPEED);
      return;
    }
    behavior.graze = undefined;
  }
  if (tick >= (behavior.grazeReadyTick ?? 0)) {
    behavior.grazeReadyTick = tick + 35 + RNG.int(75);
    if (RNG.chance(0.7)) {
      const angle = (RNG.int(8) * Math.PI) / 4;
      const direction = { x: Math.cos(angle), y: Math.sin(angle) };
      const x = monster.worldX + direction.x * CELL_CONFIG.w;
      const y = monster.worldY + direction.y * CELL_CONFIG.h;
      const tile = state.tiles.getTile(
        wrapValue(Math.floor(x / CELL_CONFIG.w), state.mapWidth),
        wrapValue(Math.floor(y / CELL_CONFIG.h), state.mapHeight),
      );
      if (tile === TileType.GRASS || tile === TileType.WEEDS) {
        behavior.graze = { x, y, untilTick: tick + 22 };
        steer(state, monster, direction, GRAZE_SPEED);
        return;
      }
    }
  }
  steer(state, monster, { x: 0, y: 0 }, 0);
}

/** Steer living individuals independently so a disturbance can split the herd. */
export function updateTriCorneSteering(state: GameState): void {
  if (state.levelKind !== "outside") return;
  const herd = state.entities.filter(isTriCorne);
  if (herd.length === 0) return;
  const actors = state.entities.filter(
    (entity): entity is Actor => isLivingActor(entity) && !isTriCorne(entity),
  );
  rallyHerd(state, herd);
  for (const monster of herd) {
    if (monster.peaceful) steerPeaceful(state, monster, herd, actors);
    else steerHostile(state, monster);
  }
}
