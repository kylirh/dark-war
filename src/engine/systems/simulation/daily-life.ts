/**
 * Daily life for any actor with an `agent` and an `occupation`.
 *
 * Each decision scores every goal, keeps the reasons for the losing ones, and
 * commits to one errand. Precedence is danger, conversation, a player's
 * request, helping a hurt friend, then the actor's own needs and routine.
 * An interrupted errand is set aside and picked up again once things settle.
 */

import {
  AgentActivity,
  AgentComponent,
  AgentDecisionScore,
  AgentGoal,
  CELL_CONFIG,
  Entity,
  EntityKind,
  GameState,
  Monster,
  MonsterType,
  OccupationComponent,
  Player,
} from "../../types";
import { getWorldTime, isHourWithin } from "../../core/world-clock";
import {
  ROUTINE_DEFS,
  RoutineBlockKind,
  RoutineDef,
  RoutineStops,
  SETTLER_CHATS,
} from "../../content/routine-defs";
import { SOCIAL_DEFS } from "../../content/social-defs";
import {
  deterministicChance,
  deterministicChoice,
  deterministicInt,
} from "../../utils/deterministic-roll";
import { idxFor } from "../../utils/helpers";
import { emitWorldTextCallout } from "../../utils/world-callouts";
import { selectAgentGoal } from "./agent-decisions";
import {
  IDLE_WANDER_SPEED,
  MONSTER_ALERT_DECAY,
  MONSTER_AI_UPDATE_INTERVAL,
  SIM_DT_MS,
  UTILITY_BOT_SPEED,
} from "./constants";
import {
  findNearestReachableRepairTarget,
  isRepairableCell,
  steerTowardGrid,
} from "./grid-steering";
import { absoluteHour, advanceNeeds } from "./needs";
import { hasClearLineOfSight, isSpeakerInConversation } from "./sim-helpers";

type Resident = Monster & {
  agent: AgentComponent;
  occupation: OccupationComponent;
};

/** Thresholds on the 0 to 100 need scales. */
const PECKISH = 75;
const FULL = 98;
const STARVING = 15;
const EXHAUSTED = 12;
const RESTED = 60;

/** Danger is noticed at one range and forgotten at a longer one. */
const DANGER_RANGE_TILES = 5;
const DANGER_CLEAR_RANGE_TILES = 8;
const DANGER_RANGE_ASLEEP_TILES = 2;

const HELP_RANGE_TILES = 10;
const HELP_KEEP_RANGE_TILES = 14;
const HURT_RATIO = 0.7;
const PATCHED_UP_RATIO = 0.9;
const HELP_INTERVAL_TICKS = 20;
const HELP_HEAL = 2;

const COMPANY_RANGE_TILES = 4;
const CHAT_INTERVAL_TICKS = 400;
const CHAT_REPLY_DELAY_TICKS = 80;
const SNORE_INTERVAL_TICKS = 160;
const SLEEP_HEAL_INTERVAL_TICKS = 40;

/** A walker that has not reached a new cell for this long gives up. */
const STUCK_TICKS = 100;
const RETRY_BASE_TICKS = 200;
const RETRY_MAX_TICKS = 3200;
const MAX_REMEMBERED_FAILURES = 8;

const RESUME_BONUS = 40;

/** Whether this actor lives by goals and a routine rather than combat AI. */
export function hasDailyLife(entity: Entity): entity is Resident {
  return (
    entity.kind === EntityKind.MONSTER && !!entity.agent && !!entity.occupation
  );
}

/** Whether an actor is in bed, as opposed to on the way there. */
export function isAsleep(entity: Entity): boolean {
  return (
    entity.agent?.currentGoal === "sleep" &&
    entity.agent.activity?.underway === true
  );
}

/** Decide if a decision is due, then carry out the current goal for one step. */
export function steerDailyLife(state: GameState, actor: Resident): void {
  const { agent } = actor;
  const tick = state.sim.nowTick;
  const threat = findThreat(state, actor);
  const owner = followedPlayer(state, actor);
  const interrupt: AgentGoal | null = threat
    ? "flee"
    : isSpeakerInConversation(state, actor.id)
      ? "converse"
      : owner
        ? "follow"
        : null;

  if (interrupt !== hardInterruptOf(agent.currentGoal)) {
    agent.nextDecisionTick = tick;
  }
  if (tick >= agent.nextDecisionTick) {
    updateNeeds(state, actor);
    decide(state, actor, threat, interrupt);
  }

  switch (agent.currentGoal) {
    case "flee":
      if (threat) runFrom(state, actor, threat);
      else halt(actor);
      actor.alertLevel = Math.max(
        0,
        (actor.alertLevel ?? 0) - MONSTER_ALERT_DECAY,
      );
      return;
    case "follow":
      if (owner) walkWith(state, actor, owner);
      else halt(actor);
      return;
    case "help":
      helpAlly(state, actor);
      return;
    case "work":
    case "eat":
    case "sleep":
    case "socialize":
      pursueActivity(state, actor);
      return;
    case "converse":
      halt(actor);
      return;
    default:
      goHome(state, actor);
  }
}

// ─── Decisions ───────────────────────────────────────────────────────────────

function hardInterruptOf(goal: AgentGoal): AgentGoal | null {
  return goal === "flee" || goal === "converse" || goal === "follow"
    ? goal
    : null;
}

function goalOf(activity: AgentActivity): AgentGoal {
  return activity.kind === "repair" || activity.kind === "tend"
    ? "work"
    : activity.kind;
}

function decide(
  state: GameState,
  actor: Resident,
  threat: Entity | null,
  interrupt: AgentGoal | null,
): void {
  const { agent } = actor;
  const tick = state.sim.nowTick;
  const plans = new Map<AgentGoal, AgentActivity>();
  const candidates: AgentDecisionScore[] = [];
  const consider = (
    goal: AgentGoal,
    score: number,
    reason: string,
    activity?: AgentActivity,
  ): void => {
    if (activity) plans.set(goal, activity);
    const resuming =
      score > 0 && !interrupt && agent.suspended?.goal === goal && !!activity;
    candidates.push({
      goal,
      score: resuming ? score + RESUME_BONUS : score,
      reason: resuming ? `${reason}, resuming` : reason,
    });
  };

  consider(
    "flee",
    threat ? 1100 : -1,
    threat
      ? threat.id === actor.lastAttackerId
        ? "recent attacker"
        : "hostile nearby"
      : "no immediate threat",
  );
  const talking = isSpeakerInConversation(state, actor.id);
  consider(
    "converse",
    talking ? 1000 : -1,
    talking ? "active conversation" : "no conversation",
  );
  const following = !!followedPlayer(state, actor);
  consider(
    "follow",
    following ? 700 : -1,
    following ? "player asked them to follow" : "holding home",
  );
  if (interrupt) {
    for (const goal of ["help", "eat", "sleep", "socialize", "work"] as const) {
      consider(goal, -1, `set aside to ${interrupt}`);
    }
  } else if (!onHomePlane(state, actor)) {
    consider("work", -1, "away from home plane");
  } else {
    considerHelp(state, actor, consider);
    considerRoutine(state, actor, consider);
  }
  consider("idle", 10, "nothing pressing");

  const previous = agent.activity;
  const goal = selectAgentGoal(actor, tick, candidates);
  const plan = plans.get(goal);
  agent.threatId = goal === "flee" ? threat?.id : undefined;

  const isInterruption = goal === "help" || hardInterruptOf(goal) !== null;
  if (isInterruption) {
    if (previous && previous.kind !== "help") {
      agent.suspended = { goal: goalOf(previous), activity: { ...previous } };
    }
    if (goal === "flee" && previous) say(state, actor, "flee");
  } else {
    if (plan && agent.suspended?.goal === goal && plan.kind !== "sleep") {
      say(state, actor, "resume");
    }
    agent.suspended = undefined;
  }

  agent.activity =
    plan && previous && sameErrand(previous, plan) ? previous : plan;
}

type Consider = (
  goal: AgentGoal,
  score: number,
  reason: string,
  activity?: AgentActivity,
) => void;

function considerHelp(
  state: GameState,
  actor: Resident,
  consider: Consider,
): void {
  if (isAsleep(actor)) {
    consider("help", -1, "asleep");
    return;
  }
  let rejection = "no ally in need";
  for (const ally of alliesOf(state, actor)) {
    const helping = actor.agent.activity?.targetId === ally.id;
    const hurt =
      ally.hp < ally.hpMax * (helping ? PATCHED_UP_RATIO : HURT_RATIO);
    if (!hurt) continue;
    const name = ally.name ?? "ally";
    const range = helping ? HELP_KEEP_RANGE_TILES : HELP_RANGE_TILES;
    if (!canPerceive(state, actor, ally, range)) {
      rejection = `cannot see ${name}`;
      continue;
    }
    const feelings = state.relationships.get(actor.id, ally.id);
    if (feelings.affinity < 0 || feelings.grievance >= 40) {
      rejection = `on bad terms with ${name}`;
      continue;
    }
    if (
      ally.agent?.currentGoal === "flee" ||
      nearestHostile(state, ally, DANGER_CLEAR_RANGE_TILES)
    ) {
      rejection = `too dangerous near ${name}`;
      continue;
    }
    if (isBlocked(actor, `help:${ally.id}`, state.sim.nowTick)) {
      rejection = `no open route to ${name}`;
      continue;
    }
    consider("help", 650, `${name} is hurt`, {
      kind: "help",
      targetX: ally.gridX,
      targetY: ally.gridY,
      targetId: ally.id,
    });
    return;
  }
  consider("help", -1, rejection);
}

function considerRoutine(
  state: GameState,
  actor: Resident,
  consider: Consider,
): void {
  const { needs, agent } = actor;
  const routine = routineOf(actor);
  const { hour } = getWorldTime(state);
  const block = routine ? blockAt(routine, hour) : "work";
  const eating = agent.currentGoal === "eat";

  if (routine && needs) {
    const table =
      block === "gather" ? routine.stops.supper : routine.stops.table;
    const mealtime = block === "meal" || block === "gather";
    if (needs.food < STARVING) {
      consider(
        "eat",
        630,
        "starving",
        restingPlace(state, actor, "eat", table),
      );
    } else if (
      (mealtime && needs.food < PECKISH) ||
      (eating && needs.food < FULL)
    ) {
      consider(
        "eat",
        580,
        mealtime ? "mealtime" : "finishing a meal",
        restingPlace(state, actor, "eat", table),
      );
    } else {
      consider("eat", -1, mealtime ? "already full" : "not mealtime");
    }

    const sleepingIn = isAsleep(actor) && needs.energy < RESTED;
    if (needs.energy < EXHAUSTED || sleepingIn) {
      consider(
        "sleep",
        620,
        sleepingIn ? "still worn out" : "exhausted",
        restingPlace(state, actor, "sleep", routine.stops.bed),
      );
    } else if (block === "sleep") {
      consider(
        "sleep",
        560,
        "bedtime",
        restingPlace(state, actor, "sleep", routine.stops.bed),
      );
    } else {
      consider("sleep", -1, "not bedtime");
    }

    const spot =
      block === "gather"
        ? openStop(state, actor, "socialize", routine.stops.supper)
        : null;
    if (spot) {
      consider("socialize", 540, "evening company", spot);
    } else {
      consider(
        "socialize",
        -1,
        block === "gather" ? "no open route to supper" : "not time to gather",
      );
    }
  }

  if (block !== "work") {
    consider("work", -1, "off shift");
    return;
  }
  const repair = repairErrand(state, actor);
  if (repair) {
    consider("work", 600, "reachable repair in work region", repair);
    return;
  }
  const rounds = routine?.stops.rounds;
  if (rounds) {
    const first = Math.floor(hour) % rounds.length;
    const round = openStop(state, actor, "tend", [
      ...rounds.slice(first),
      ...rounds.slice(0, first),
    ]);
    if (round) {
      consider("work", 300, "making the rounds", round);
      return;
    }
  }
  consider("work", -1, "no scheduled repair");
}

function routineOf(actor: Entity): RoutineDef | undefined {
  return actor.routine ? ROUTINE_DEFS[actor.routine.defId] : undefined;
}

function blockAt(routine: RoutineDef, hour: number): RoutineBlockKind {
  return (
    routine.blocks.find((block) => isHourWithin(hour, block.start, block.end))
      ?.kind ?? "leisure"
  );
}

function onHomePlane(state: GameState, actor: Resident): boolean {
  const { home } = actor.occupation;
  return (
    home.worldSpaceId === state.worldSpaceId &&
    home.worldPlaneId === state.worldPlaneId
  );
}

/** Stay with a repair already begun, else take the nearest one in the region. */
function repairErrand(
  state: GameState,
  actor: Resident,
): AgentActivity | undefined {
  const { agent, occupation } = actor;
  if (occupation.type !== "builder") return undefined;
  const accepts = (x: number, y: number): boolean =>
    Math.max(
      Math.abs(x - occupation.home.x),
      Math.abs(y - occupation.home.y),
    ) <= occupation.workRadius &&
    !isBlocked(actor, errandKey("repair", x, y), state.sim.nowTick);

  for (const begun of [agent.activity, agent.suspended?.activity]) {
    if (begun?.kind !== "repair") continue;
    const { targetX, targetY } = begun;
    if (
      accepts(targetX, targetY) &&
      isRepairableCell(state, idxFor(targetX, targetY, state.mapWidth))
    ) {
      return { kind: "repair", targetX, targetY };
    }
  }
  const found = findNearestReachableRepairTarget(
    state,
    actor.gridX,
    actor.gridY,
    accepts,
  );
  return found
    ? { kind: "repair", targetX: found[0], targetY: found[1] }
    : undefined;
}

// ─── Destinations that failed ────────────────────────────────────────────────

function errandKey(kind: AgentActivity["kind"], x: number, y: number): string {
  return `${kind}:${x},${y}`;
}

function keyOf(activity: AgentActivity): string {
  return activity.targetId
    ? `${activity.kind}:${activity.targetId}`
    : errandKey(activity.kind, activity.targetX, activity.targetY);
}

function sameErrand(a: AgentActivity, b: AgentActivity): boolean {
  return keyOf(a) === keyOf(b);
}

function isBlocked(actor: Resident, key: string, tick: number): boolean {
  return !!actor.agent.blocked?.some(
    (failure) => failure.key === key && tick < failure.retryTick,
  );
}

/** Give up on the current errand for a while and choose again at once. */
function abandon(state: GameState, actor: Resident): void {
  const { agent } = actor;
  const tick = state.sim.nowTick;
  if (agent.activity) {
    const key = keyOf(agent.activity);
    const failures = agent.blocked ?? [];
    const attempts =
      (failures.find((failure) => failure.key === key)?.attempts ?? 0) + 1;
    const wait = Math.min(
      RETRY_MAX_TICKS,
      RETRY_BASE_TICKS * 2 ** (attempts - 1),
    );
    agent.blocked = [
      ...failures.filter((failure) => failure.key !== key),
      { key, attempts, retryTick: tick + wait },
    ].slice(-MAX_REMEMBERED_FAILURES);
  }
  agent.activity = undefined;
  agent.nextDecisionTick = tick;
  halt(actor);
}

function forgetFailure(agent: AgentComponent, key: string): void {
  const remaining = agent.blocked?.filter((failure) => failure.key !== key);
  agent.blocked = remaining?.length ? remaining : undefined;
}

/** First stop in order of preference that is walkable and has not just failed. */
function openStop(
  state: GameState,
  actor: Resident,
  kind: AgentActivity["kind"],
  stops: RoutineStops,
): AgentActivity | null {
  for (const [targetX, targetY] of stops) {
    if (!state.tiles.passable(targetX, targetY)) continue;
    const key = errandKey(kind, targetX, targetY);
    if (isBlocked(actor, key, state.sim.nowTick)) continue;
    return { kind, targetX, targetY };
  }
  return null;
}

/** Like `openStop`, but a body can always eat or sleep where it stands. */
function restingPlace(
  state: GameState,
  actor: Resident,
  kind: "eat" | "sleep",
  stops: RoutineStops,
): AgentActivity {
  const current = actor.agent.activity;
  if (current?.kind === kind && current.underway) return { ...current };
  return (
    openStop(state, actor, kind, stops) ?? {
      kind,
      targetX: actor.gridX,
      targetY: actor.gridY,
    }
  );
}

// ─── Carrying out errands ────────────────────────────────────────────────────

function halt(actor: Monster): void {
  actor.velocityX = 0;
  actor.velocityY = 0;
}

function tilesApart(a: Entity, x: number, y: number): number {
  return Math.max(Math.abs(a.gridX - x), Math.abs(a.gridY - y));
}

function pursueActivity(state: GameState, actor: Resident): void {
  const { agent } = actor;
  const activity = agent.activity;
  if (!activity) {
    halt(actor);
    agent.nextDecisionTick = state.sim.nowTick;
    return;
  }
  const { targetX, targetY } = activity;

  if (activity.kind === "repair") {
    if (!isRepairableCell(state, idxFor(targetX, targetY, state.mapWidth))) {
      agent.activity = undefined;
      agent.nextDecisionTick = state.sim.nowTick;
      halt(actor);
      return;
    }
    const reach =
      Math.abs(targetX - actor.gridX) + Math.abs(targetY - actor.gridY);
    // The repair command itself is issued by the AI command pass.
    if (reach > 1) walkErrand(state, actor, activity);
    else arrive(state, actor, activity);
    return;
  }

  if (activity.underway && tilesApart(actor, targetX, targetY) > 1) {
    // Shoved out of place: walk back.
    activity.underway = undefined;
    activity.progress = undefined;
  }
  if (!activity.underway) {
    const there = actor.gridX === targetX && actor.gridY === targetY;
    if (!there || !settleOnCell(actor, targetX, targetY)) {
      if (!there) walkErrand(state, actor, activity);
      return;
    }
    arrive(state, actor, activity);
    return;
  }

  halt(actor);
  if (activity.kind === "sleep") sleepSoundly(state, actor);
  if (activity.kind === "socialize" || activity.kind === "eat") {
    enjoyCompany(state, actor);
  }
}

function arrive(
  state: GameState,
  actor: Resident,
  activity: AgentActivity,
): void {
  halt(actor);
  if (activity.underway) return;
  activity.underway = true;
  activity.progress = undefined;
  forgetFailure(actor.agent, keyOf(activity));
  if (activity.kind === "eat" || activity.kind === "sleep") {
    say(state, actor, activity.kind);
  } else if (
    activity.kind === "tend" &&
    deterministicChance(rollKey(state, actor, "tend-remark"), 0.4)
  ) {
    say(state, actor, "tend");
  }
}

/** Ease onto the middle of the current cell. Returns true once there. */
function settleOnCell(actor: Monster, gridX: number, gridY: number): boolean {
  const dx = (gridX + 0.5) * CELL_CONFIG.w - actor.worldX;
  const dy = (gridY + 0.5) * CELL_CONFIG.h - actor.worldY;
  const distance = Math.hypot(dx, dy);
  if (distance < 5) return true;
  const stepSeconds = (MONSTER_AI_UPDATE_INTERVAL * SIM_DT_MS) / 1000;
  const speed = Math.min(IDLE_WANDER_SPEED, distance / stepSeconds);
  actor.velocityX = (dx / distance) * speed;
  actor.velocityY = (dy / distance) * speed;
  return false;
}

/** Take one step toward an errand, abandoning it when there is no way on. */
function walkErrand(
  state: GameState,
  actor: Resident,
  activity: AgentActivity,
): void {
  const tick = state.sim.nowTick;
  const { targetX, targetY } = activity;
  const cell = idxFor(actor.gridX, actor.gridY, state.mapWidth);
  if (activity.progress?.cell !== cell) {
    activity.progress = { cell, tick };
  } else if (tick - activity.progress.tick > STUCK_TICKS) {
    // Someone is standing on the spot: next to it is good enough.
    if (activity.kind !== "repair" && tilesApart(actor, targetX, targetY) <= 1)
      arrive(state, actor, activity);
    else abandon(state, actor);
    return;
  }
  if (!steerTowardGrid(state, actor, targetX, targetY, IDLE_WANDER_SPEED)) {
    abandon(state, actor);
  }
}

function goHome(state: GameState, actor: Resident): void {
  const { home } = actor.occupation;
  if (onHomePlane(state, actor) && tilesApart(actor, home.x, home.y) > 1) {
    steerTowardGrid(state, actor, home.x, home.y, IDLE_WANDER_SPEED);
  } else {
    halt(actor);
  }
}

function followedPlayer(state: GameState, actor: Monster): Player | null {
  const owner = actor.ownerId
    ? state.entityManager.getById(actor.ownerId)
    : undefined;
  return owner?.kind === EntityKind.PLAYER ? owner : null;
}

function walkWith(state: GameState, actor: Monster, owner: Player): void {
  const distance = Math.hypot(
    owner.worldX - actor.worldX,
    owner.worldY - actor.worldY,
  );
  if (distance > CELL_CONFIG.w * 2.5) {
    steerTowardGrid(state, actor, owner.gridX, owner.gridY, IDLE_WANDER_SPEED);
  } else {
    halt(actor);
  }
}

// ─── Danger ──────────────────────────────────────────────────────────────────

/** A recent attacker, or a hostile creature close enough to worry about. */
function findThreat(state: GameState, actor: Resident): Entity | null {
  if ((actor.alertLevel ?? 0) > 0 && actor.lastAttackerId) {
    const attacker = state.entityManager.getById(actor.lastAttackerId);
    if (attacker) return attacker;
    actor.alertLevel = 0;
  }
  // Known danger is not forgotten just because it stepped behind a wall.
  const known = actor.agent.threatId
    ? state.entityManager.getById(actor.agent.threatId)
    : undefined;
  if (
    known?.kind === EntityKind.MONSTER &&
    isHostileCreature(known) &&
    Math.hypot(known.worldX - actor.worldX, known.worldY - actor.worldY) <=
      DANGER_CLEAR_RANGE_TILES * CELL_CONFIG.w
  ) {
    return known;
  }
  return nearestHostile(
    state,
    actor,
    isAsleep(actor) ? DANGER_RANGE_ASLEEP_TILES : DANGER_RANGE_TILES,
  );
}

function isHostileCreature(other: Monster): boolean {
  return (
    other.hp > 0 &&
    !other.peaceful &&
    !other.friendly &&
    !other.ownerId &&
    !other.occupation &&
    other.type !== MonsterType.UTILITY_BOT &&
    other.type !== MonsterType.SNAGGLEPUSS
  );
}

function nearestHostile(
  state: GameState,
  actor: Monster,
  rangeTiles: number,
): Monster | null {
  let nearest: Monster | null = null;
  let nearestDistance = Infinity;
  for (const other of state.entities) {
    if (other.kind !== EntityKind.MONSTER || other.id === actor.id) continue;
    if (!isHostileCreature(other)) continue;
    const distance = Math.hypot(
      other.worldX - actor.worldX,
      other.worldY - actor.worldY,
    );
    if (distance >= nearestDistance) continue;
    if (!canPerceive(state, actor, other, rangeTiles)) continue;
    nearest = other;
    nearestDistance = distance;
  }
  return nearest;
}

function canPerceive(
  state: GameState,
  actor: Entity,
  other: Entity,
  rangeTiles: number,
): boolean {
  return (
    Math.hypot(other.worldX - actor.worldX, other.worldY - actor.worldY) <=
      rangeTiles * CELL_CONFIG.w &&
    hasClearLineOfSight(
      state.tiles,
      actor.worldX,
      actor.worldY,
      other.worldX,
      other.worldY,
    )
  );
}

/** Run to whichever neighbouring cell is open and furthest from the threat. */
function runFrom(state: GameState, actor: Monster, threat: Entity): void {
  const { tiles } = state;
  let best: [number, number] | null = null;
  let bestDistance = -Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = actor.gridX + dx;
      const y = actor.gridY + dy;
      if (!tiles.inBounds(x, y) || !tiles.passable(x, y)) continue;
      if (!tiles.canTraverse(actor.gridX, actor.gridY, x, y)) continue;
      const worldX = (x + 0.5) * CELL_CONFIG.w;
      const worldY = (y + 0.5) * CELL_CONFIG.h;
      const distance = Math.hypot(
        worldX - threat.worldX,
        worldY - threat.worldY,
      );
      if (distance <= bestDistance) continue;
      bestDistance = distance;
      best = [worldX, worldY];
    }
  }
  if (!best) {
    halt(actor);
    return;
  }
  const angle = Math.atan2(best[1] - actor.worldY, best[0] - actor.worldX);
  actor.velocityX = Math.cos(angle) * UTILITY_BOT_SPEED;
  actor.velocityY = Math.sin(angle) * UTILITY_BOT_SPEED;
  actor.facingAngle = angle;
}

// ─── Each other ──────────────────────────────────────────────────────────────

function factionOf(entity: Entity): string | undefined {
  return entity.social && SOCIAL_DEFS[entity.social.defId]?.faction;
}

function alliesOf(state: GameState, actor: Entity): Monster[] {
  const faction = factionOf(actor);
  if (!faction) return [];
  return state.entities.filter(
    (other): other is Monster =>
      other.kind === EntityKind.MONSTER &&
      other.id !== actor.id &&
      other.hp > 0 &&
      factionOf(other) === faction,
  );
}

function helpAlly(state: GameState, actor: Resident): void {
  const activity = actor.agent.activity;
  const ally = activity?.targetId
    ? state.entityManager.getById(activity.targetId)
    : undefined;
  if (!activity || ally?.kind !== EntityKind.MONSTER || ally.hp <= 0) {
    // They left, or are beyond help.
    actor.agent.activity = undefined;
    actor.agent.nextDecisionTick = state.sim.nowTick;
    halt(actor);
    return;
  }
  activity.targetX = ally.gridX;
  activity.targetY = ally.gridY;
  if (tilesApart(actor, ally.gridX, ally.gridY) > 1) {
    walkErrand(state, actor, activity);
    return;
  }
  face(actor, ally);
  if (!activity.underway) {
    arrive(state, actor, activity);
    say(state, actor, "help");
    state.relationships.adjust(ally.id, actor.id, { affinity: 5 });
    state.relationships.adjust(actor.id, ally.id, { affinity: 2 });
  }
  halt(actor);
  if (state.sim.nowTick % HELP_INTERVAL_TICKS === 0) {
    ally.hp = Math.min(ally.hpMax, ally.hp + HELP_HEAL);
  }
}

/** Someone awake, settled and near enough to talk to. */
function companionOf(state: GameState, actor: Resident): Monster | null {
  return (
    alliesOf(state, actor).find(
      (ally) =>
        (ally.agent?.currentGoal === "socialize" ||
          ally.agent?.currentGoal === "eat") &&
        ally.agent.activity?.underway === true &&
        canPerceive(state, actor, ally, COMPANY_RANGE_TILES),
    ) ?? null
  );
}

function face(actor: Monster, other: Entity): void {
  actor.facingAngle = Math.atan2(
    other.worldY - actor.worldY,
    other.worldX - actor.worldX,
  );
}

function enjoyCompany(state: GameState, actor: Resident): void {
  const friend = companionOf(state, actor);
  if (!friend) return;
  face(actor, friend);

  const mine = actor.social?.defId;
  const theirs = friend.social?.defId;
  const chats = SETTLER_CHATS.filter(
    ([first, second]) =>
      (first.who === mine && second.who === theirs) ||
      (first.who === theirs && second.who === mine),
  );
  if (chats.length === 0) return;
  // Both sides work out the same exchange from the same key, so neither has to
  // tell the other what is being said. Stepping through the list avoids repeats.
  const tick = state.sim.nowTick;
  const first = deterministicInt(
    {
      simulationSeed: state.simulationSeed,
      actorStableId: [actor.id, friend.id].sort().join("|"),
      decisionEpoch: getWorldTime(state).day,
      purpose: "small-talk",
    },
    chats.length,
  );
  const chat =
    chats[(first + Math.floor(tick / CHAT_INTERVAL_TICKS)) % chats.length];
  const turn = chat[0].who === mine ? 0 : 1;
  if (tick % CHAT_INTERVAL_TICKS !== turn * CHAT_REPLY_DELAY_TICKS) return;
  speak(state, actor, "speech", chat[turn].text);
  state.relationships.adjust(actor.id, friend.id, { affinity: 1 });
}

// ─── Body and voice ──────────────────────────────────────────────────────────

function updateNeeds(state: GameState, actor: Resident): void {
  if (!actor.needs) return;
  const { activity, currentGoal } = actor.agent;
  const settled = activity?.underway === true;
  advanceNeeds(actor.needs, absoluteHour(getWorldTime(state)), {
    sleeping: settled && currentGoal === "sleep",
    eating: settled && currentGoal === "eat",
    inCompany:
      (currentGoal === "converse" ||
        (settled && (currentGoal === "socialize" || currentGoal === "eat"))) &&
      (currentGoal === "converse" || companionOf(state, actor) !== null),
  });
}

function sleepSoundly(state: GameState, actor: Resident): void {
  const tick = state.sim.nowTick;
  if (tick % SLEEP_HEAL_INTERVAL_TICKS === 0) {
    actor.hp = Math.min(actor.hpMax, actor.hp + 1);
  }
  if (tick % SNORE_INTERVAL_TICKS === 0) {
    speak(state, actor, "thought", "Zzz...");
  }
}

function rollKey(state: GameState, actor: Resident, purpose: string) {
  return {
    simulationSeed: state.simulationSeed,
    actorStableId: actor.id,
    decisionEpoch: actor.agent.decisionEpoch,
    purpose,
  };
}

function say(
  state: GameState,
  actor: Resident,
  occasion: Exclude<keyof RoutineDef["lines"], "groggy">,
): void {
  const lines = routineOf(actor)?.lines[occasion];
  if (!lines?.length) return;
  speak(
    state,
    actor,
    occasion === "flee" || occasion === "help" ? "speech" : "thought",
    deterministicChoice(rollKey(state, actor, `line:${occasion}`), lines),
  );
}

function speak(
  state: GameState,
  actor: Monster,
  kind: "speech" | "thought",
  text: string,
): void {
  emitWorldTextCallout(state, {
    kind,
    text,
    speakerId: actor.id,
    priority: "ambient",
  });
}
