import { spawnLooseItem } from "../../utils/drop-item";
import { resolveConstruction, withinManipulatorReach } from "../construction";
import { seated, TAURUS_ID } from "../../entities/vehicle-entity";
import { protectRepairSite } from "../vehicle-recovery";
import { interactCar, resetStuckCar } from "../vehicle-seats";
import { runPortService } from "../../flight/port-services";
import { buyHull, claimFacilityCache } from "../../flight/pilot-progress";
import { wrapDelta, wrapValue } from "../../utils/wrap";
import { discardInventoryItem } from "./inventory-discard";
import { triCorneOffset, triCorneRamTarget } from "./tri-corne";
import {
  GameState,
  Command,
  CommandType,
  EventType,
  Entity,
  EntityKind,
  Monster,
  MonsterType,
  Player,
  TileType,
  ItemType,
  WeaponType,
  CELL_CONFIG,
} from "../../types";
import { inBoundsFor, idxFor } from "../../utils/helpers";
import {
  editStateCell,
  setStateDamageAtIndex,
  setStateTile,
} from "../../utils/state-tiles";
import { applyWallDamageAt } from "../../utils/walls";
import { applyRepairAt } from "../../utils/repair";
import {
  canAddToInventory,
  consumeItem,
  removeFromInventory,
  weaponTypeForItem,
} from "../../utils/inventory";
import { gearSlot, transferEquipment } from "../../utils/equipment";
import { PLAYER_BASE_SPEED } from "../../utils/player-stats";
import { firingProfile, meleeProfile } from "../../content/weapon-upgrades";
import { MONSTER_DEFS } from "../../content/monster-defs";
import { ITEM_DEFS, itemName } from "../../content/item-defs";
import { canTalkTo, findTalkTarget, resolveTalk } from "./social";
import {
  hasDialogue,
  startConversation,
  applyDialogueChoice,
  leaveConversation,
} from "./conversation";
import { isWonOver } from "../../core/relationship-graph";
import { minedItemForTile, placedTileForItem } from "../../content/block-defs";
import { tileIsPassable } from "../../core/tile-source";
import { ItemEntity } from "../../entities/item-entity";
import { RNG } from "../../utils/rng";
import { SoundEffect } from "../../content/sound-effects";
import {
  PlayerWeaponCalloutSituation,
  selectPlayerWeaponCallout,
} from "../../content/player-weapon-callouts";
import { emitWorldTextCallout } from "../../utils/world-callouts";
import {
  clearCropWithPickaxe,
  harvestCrop,
  refillWateringCan,
  removeCrop,
  useFarmItem,
} from "./farming";
import { emitPlayerAlert } from "../../utils/player-alerts";
import { craftAtBench } from "./crafting";
import { findReadableSign } from "./signs";
import {
  memorialYieldsToTile,
  readMemorials,
  removeMemorial,
} from "./memorials";
import { BulletEntity } from "../../entities/bullet-entity";
import { ExplosiveEntity } from "../../entities/explosive-entity";
import {
  depthForWorldAddress,
  portalAt,
  WorldPortal,
} from "../../core/world-space";
import { areaLevelFor } from "../../core/area-regions";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../../core/world-semantics";
import {
  equippedMonsterWeaponType,
  isAdaptiveWeaponMonster,
  MONSTER_LASER_SHOT_COST,
  MONSTER_SHOTGUN_AMMO_COST,
  monsterMeleeDamage,
} from "../../utils/monster-weapons";
import {
  SIM_DT_MS,
  GRENADE_FUSE_TICKS,
  EXPLOSIVE_OWNER_GRACE_TICKS,
  MELEE_KNOCKBACK_DISTANCE,
  TRI_CORNE_RAM_KNOCKBACK,
  SKULKER_SHOT_VARIANCE,
  SKULKER_BULLET_SPEED,
  SKULKER_SHOOT_MAX_RANGE_PX,
  MAX_EDITABLE_ELEVATION,
  MIN_EDITABLE_ELEVATION,
  REST_HEAL_INTERVAL_TICKS,
  REST_TIME_SCALE,
} from "./constants";
import {
  pushEvent,
  getActionCost,
  directionFromAngle,
  findMeleeTarget,
  getClosestPlayer,
  hasRestThreat,
  areAllLivingPlayersResting,
  stopPlayerResting,
  isTileOccupiedByActor,
  haltDyingPlayer,
} from "./sim-helpers";

// ========================================
// Command Management
// ========================================

const THROW_SOUNDS = [
  SoundEffect.THROW_1,
  SoundEffect.THROW_2,
  SoundEffect.THROW_3,
  SoundEffect.THROW_4,
  SoundEffect.THROW_5,
];
const RELOAD_CALLOUT_COOLDOWN_TICKS = Math.ceil(30_000 / SIM_DT_MS);
const DEPLETED_CALLOUT_COOLDOWN_TICKS = Math.ceil(10_000 / SIM_DT_MS);

function activePlayerItem(player: Player): ItemType | null {
  return player.inventorySlots[player.selectedBarSlot]?.type ?? null;
}

function playerCanMelee(player: Player): boolean {
  const active = activePlayerItem(player);
  return active === null || ITEM_DEFS[active]?.category === "weapon-melee";
}

function queuePlayerThrowSound(state: GameState, player: Player): void {
  state.pendingSounds.push({
    effect: RNG.choose(THROW_SOUNDS),
    sourceId: player.id,
  });
}

function maybeEmitPlayerWeaponCallout(
  state: GameState,
  player: Player,
  weapon: WeaponType,
  situation: PlayerWeaponCalloutSituation,
  commandId: string,
): void {
  const readyTick =
    situation === "reloaded"
      ? (player.weaponReloadCalloutReadyTick ?? 0)
      : (player.weaponDepletedCalloutReadyTick ?? 0);
  if (state.sim.nowTick < readyTick) return;

  const line = selectPlayerWeaponCallout(weapon, situation, commandId);
  if (!line) return;
  if (situation === "reloaded") {
    player.weaponReloadCalloutReadyTick =
      state.sim.nowTick + RELOAD_CALLOUT_COOLDOWN_TICKS;
  } else {
    player.weaponDepletedCalloutReadyTick =
      state.sim.nowTick + DEPLETED_CALLOUT_COOLDOWN_TICKS;
  }
  emitWorldTextCallout(state, {
    kind: line.kind,
    text: line.text,
    speakerId: player.id,
  });
}

const WORLD_EDITS = new Set([
  CommandType.MINE,
  CommandType.PLACE_BLOCK,
  CommandType.SHAPE_TERRAIN,
  CommandType.BUILD,
  CommandType.DISMANTLE,
]);

export function enqueueCommand(
  state: GameState,
  cmd: Omit<Command, "id">,
): void {
  const fullCmd: Command = { ...cmd, id: crypto.randomUUID() };

  // Keep discrete edits in order at one action per tick. Reserve a short
  // queue for bursty drag input and actions that arrive during the drag.
  if (state.sim.mode === "REALTIME" && fullCmd.source === "PLAYER") {
    const editing = WORLD_EDITS.has(cmd.type);
    while (true) {
      const pending = state.commandsByTick.get(fullCmd.tick);
      const index = pending?.findIndex((c) => c.actorId === cmd.actorId) ?? -1;
      if (!pending || index < 0) break;
      if (!editing && !WORLD_EDITS.has(pending[index].type)) {
        pending[index] = fullCmd;
        return;
      }
      if (fullCmd.tick - cmd.tick >= 7) {
        alertMsg(
          state,
          "Action queue full. Try again in a moment.",
          cmd.actorId,
        );
        return;
      }
      fullCmd.tick++;
    }
  }
  const pending = state.commandsByTick.get(fullCmd.tick);
  if (pending) pending.push(fullCmd);
  else state.commandsByTick.set(fullCmd.tick, [fullCmd]);
}

export function getCommandsForTick(state: GameState, tick: number): Command[] {
  return state.commandsByTick.get(tick) || [];
}

export function clearCommandsForTick(state: GameState, tick: number): void {
  state.commandsByTick.delete(tick);
}

/**
 * Clean up old commands that are in the past and will never execute
 */
export function cleanupOldCommands(
  state: GameState,
  currentTick: number,
): void {
  const keysToDelete: number[] = [];

  for (const tick of state.commandsByTick.keys()) {
    // Delete commands older than 50 ticks ago
    if (tick < currentTick - 50) {
      keysToDelete.push(tick);
    }
  }

  for (const tick of keysToDelete) {
    state.commandsByTick.delete(tick);
  }
}

// ========================================
// Command Resolution
// ========================================

export function resolveCommand(state: GameState, cmd: Command): void {
  // Ignore player commands if dead
  if (cmd.source === "PLAYER") {
    const player = state.entities.find(
      (e) => e.id === cmd.actorId && e.kind === EntityKind.PLAYER,
    ) as Player | undefined;
    if (player && player.hp <= 0) return;
    if (
      player &&
      seated(state, player.id) &&
      !(cmd.data.type === "INTERACT" && cmd.data.targetId === TAURUS_ID)
    )
      return;
    if (
      player &&
      state.conversations.has(player.id) &&
      cmd.type !== CommandType.DIALOGUE_CHOICE &&
      cmd.type !== CommandType.DIALOGUE_LEAVE
    ) {
      return;
    }
    // A resting player's non-WAIT commands are dropped, and dropping them
    // deliberately leaves `resting` set: issuing one is not a way to wake up.
    // Rest ends only by re-issuing WAIT (`resolveWaitCommand` below toggles it
    // off), by taking damage (`events.ts`, which also applies
    // `REST_DAMAGE_MULTIPLIER`), by reaching full or zero health
    // (`processRestingPlayers` in `tick.ts`), or by leaving the level — portal
    // transitions and multiplayer world migration clear it in `game.ts`.
    // Whether an action *should* interrupt rest is a product decision, not a
    // defect; do not change this early return into a cancel without one.
    if (
      player?.resting &&
      cmd.type !== CommandType.WAIT &&
      cmd.type !== CommandType.EQUIPMENT &&
      cmd.type !== CommandType.DISCARD_ITEM
    )
      return;
  }

  let commandExecuted = true;

  switch (cmd.type) {
    case CommandType.MOVE:
      commandExecuted = resolveMoveCommand(state, cmd);
      break;
    case CommandType.MELEE:
      resolveMeleeCommand(state, cmd);
      break;
    case CommandType.FIRE:
      resolveFireCommand(state, cmd);
      break;
    case CommandType.USE_ITEM:
      resolveUseItemCommand(state, cmd);
      break;
    case CommandType.RELOAD:
      resolveReloadCommand(state, cmd);
      break;
    case CommandType.PICKUP:
      resolvePickupCommand(state, cmd);
      break;
    case CommandType.INTERACT:
      resolveInteractCommand(state, cmd);
      break;
    case CommandType.DESCEND:
      resolveDescendCommand(state, cmd);
      break;
    case CommandType.ASCEND:
      resolveAscendCommand(state, cmd);
      break;
    case CommandType.REPAIR:
      resolveRepairCommand(state, cmd);
      break;
    case CommandType.BUILD:
    case CommandType.DISMANTLE:
      commandExecuted = resolveConstruction(state, cmd);
      break;
    case CommandType.MINE:
      resolveMineCommand(state, cmd);
      break;
    case CommandType.PLACE_BLOCK:
      resolvePlaceBlockCommand(state, cmd);
      break;
    case CommandType.EQUIPMENT: {
      const actor = state.entityManager.getById(cmd.actorId);
      if (actor?.kind === EntityKind.PLAYER && cmd.data.type === "EQUIPMENT") {
        if (transferEquipment(actor, cmd.data.slot, cmd.data.inventoryIndex)) {
          actor.weapon = weaponTypeForItem(activePlayerItem(actor));
        } else {
          alertMsg(
            state,
            "Use an open inventory slot or matching gear.",
            actor.id,
          );
        }
      }
      commandExecuted = false;
      break;
    }
    case CommandType.DISCARD_ITEM: {
      const actor = state.entityManager.getById(cmd.actorId);
      if (
        actor?.kind === EntityKind.PLAYER &&
        cmd.data.type === "DISCARD_ITEM" &&
        !(actor.fallDistance ?? 0)
      ) {
        discardInventoryItem(state, actor, cmd.data);
      }
      commandExecuted = false;
      break;
    }
    case CommandType.PORT_SERVICE: {
      const actor = state.entityManager.getById(cmd.actorId);
      if (actor?.kind === EntityKind.PLAYER && cmd.data.type === "PORT_SERVICE")
        alertMsg(
          state,
          runPortService(state, actor as Player, cmd.data),
          actor.id,
        );
      commandExecuted = false;
      break;
    }
    case CommandType.BUY_HULL: {
      const actor = state.entityManager.getById(cmd.actorId);
      if (actor?.kind === EntityKind.PLAYER && cmd.data.type === "BUY_HULL") {
        alertMsg(
          state,
          buyHull(state, actor as Player, cmd.data.hull),
          actor.id,
        );
      }
      commandExecuted = false;
      break;
    }
    case CommandType.CRAFT: {
      const actor = state.entityManager.getById(cmd.actorId);
      commandExecuted =
        actor?.kind === EntityKind.PLAYER &&
        cmd.data.type === "CRAFT" &&
        craftAtBench(state, actor as Player, cmd.data.recipeId);
      break;
    }
    case CommandType.REMOVE_MEMORIAL: {
      const actor = state.entityManager.getById(cmd.actorId);
      commandExecuted =
        actor?.kind === EntityKind.PLAYER &&
        cmd.data.type === "REMOVE_MEMORIAL" &&
        removeMemorial(state, actor as Player, cmd.data.memorialId);
      break;
    }
    case CommandType.HARVEST: {
      const actor = state.entityManager.getById(cmd.actorId);
      if (actor?.kind === EntityKind.PLAYER && cmd.data.type === "HARVEST") {
        harvestCrop(state, actor as Player, cmd.data.tileX, cmd.data.tileY);
      }
      break;
    }
    case CommandType.SHAPE_TERRAIN:
      resolveShapeTerrainCommand(state, cmd);
      break;
    case CommandType.DIALOGUE_CHOICE:
      resolveDialogueChoiceCommand(state, cmd);
      commandExecuted = false;
      break;
    case CommandType.DIALOGUE_LEAVE:
      resolveDialogueLeaveCommand(state, cmd);
      commandExecuted = false;
      break;
    case CommandType.WAIT:
      commandExecuted = resolveWaitCommand(state, cmd);
      break;
  }

  // Set cooldown only if command was successfully executed
  if (commandExecuted) {
    const actor = state.entityManager.getById(cmd.actorId);
    if (actor) {
      actor.nextActTick = state.sim.nowTick + getActionCost(state, cmd, actor);
    }
  }
}

/** Toggle resting through the existing WAIT command entry point. */
function resolveWaitCommand(state: GameState, cmd: Command): boolean {
  const player = state.entities.find(
    (entity): entity is Player =>
      entity.id === cmd.actorId && entity.kind === EntityKind.PLAYER,
  );
  if (!player) return false;

  if (player.resting) {
    stopPlayerResting(state, player);
    return true;
  }

  if (player.hp >= player.hpMax) {
    alertMsg(state, "You are already fully healed.", player.id);
    return false;
  }

  if (hasRestThreat(state, player)) {
    alertMsg(state, "You cannot rest while an enemy is nearby.", player.id);
    return false;
  }

  player.resting = true;
  player.restNextHealTick = state.sim.nowTick + REST_HEAL_INTERVAL_TICKS;
  player.velocityX = 0;
  player.velocityY = 0;
  if (state.multiplayer.mode === "offline") {
    state.sim.targetTimeScale = REST_TIME_SCALE;
  } else if (areAllLivingPlayersResting(state)) {
    state.sim.targetTimeScale = REST_TIME_SCALE;
  }
  return true;
}

// ========================================
// Move Command
// ========================================

function resolveMoveCommand(state: GameState, cmd: Command): boolean {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor) return false;

  const data = cmd.data as { type: "MOVE"; dx: number; dy: number };
  const nx = actor.gridX + data.dx;
  const ny = actor.gridY + data.dy;

  // Check bounds
  if (nx < 0 || nx >= state.mapWidth || ny < 0 || ny >= state.mapHeight) {
    return false;
  }

  // Check passability
  if (!state.tiles.canTraverse(actor.gridX, actor.gridY, nx, ny)) {
    return false;
  }

  // Entity blocking. One pass: the first player or monster standing on the
  // target tile wins, and failing that the first monster within melee range of
  // it (continuous movement means a monster can overlap the tile without its
  // grid cell matching). Scanning entities in order — rather than players as a
  // group first — preserves the original precedence: when a monster and a
  // player share the target tile, whichever was spawned earlier blocks, and a
  // monster blocking converts the move into a melee attack below.
  const checkContinuous = actor.kind === EntityKind.PLAYER && "worldX" in actor;
  const targetWorldX = nx * CELL_CONFIG.w + CELL_CONFIG.w / 2;
  const targetWorldY = ny * CELL_CONFIG.h + CELL_CONFIG.h / 2;
  const MELEE_RANGE_SQ = CELL_CONFIG.w * CELL_CONFIG.w; // One tile range, squared

  let blocker: Entity | undefined;
  let nearbyMonster: Entity | undefined;

  const entities = state.entities;
  for (let i = 0, len = entities.length; i < len; i++) {
    const entity = entities[i];
    const isMonster = entity.kind === EntityKind.MONSTER;
    if (!isMonster && entity.kind !== EntityKind.PLAYER) continue;

    if (entity.gridX === nx && entity.gridY === ny) {
      blocker = entity;
      break;
    }

    if (checkContinuous && isMonster && !nearbyMonster && "worldX" in entity) {
      const dx = entity.worldX - targetWorldX;
      const dy = entity.worldY - targetWorldY;
      if (dx * dx + dy * dy < MELEE_RANGE_SQ) nearbyMonster = entity;
    }
  }

  blocker ??= nearbyMonster;

  if (blocker) {
    // Don't attack your own friendly pets by walking into them.
    if (
      actor.kind === EntityKind.PLAYER &&
      blocker.kind === EntityKind.MONSTER &&
      (blocker as Monster).friendly
    ) {
      return false;
    }
    // If player trying to move into monster, convert to melee attack
    if (
      actor.kind === EntityKind.PLAYER &&
      blocker.kind === EntityKind.MONSTER
    ) {
      if (
        (blocker.type === MonsterType.TRI_CORNE && blocker.peaceful) ||
        !playerCanMelee(actor as Player)
      )
        return false;
      pushEvent(state, {
        type: EventType.DAMAGE,
        data: {
          type: "DAMAGE",
          targetId: blocker.id,
          amount: 1,
          attack: "melee",
          sourceId: actor.id,
          knockbackX: blocker.worldX - actor.worldX,
          knockbackY: blocker.worldY - actor.worldY,
          knockbackDistance: MELEE_KNOCKBACK_DISTANCE,
        },
      });
      return true;
    }
    return false;
  }

  // Move succeeds - set velocity for smooth pixel-based movement
  if ("worldX" in actor) {
    const targetWorldX = nx * CELL_CONFIG.w + CELL_CONFIG.w / 2;
    const targetWorldY = ny * CELL_CONFIG.h + CELL_CONFIG.h / 2;

    // Calculate direction and set velocity
    const dx = targetWorldX - actor.worldX;
    const dy = targetWorldY - actor.worldY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > 0) {
      const speed = PLAYER_BASE_SPEED;
      actor.velocityX = (dx / dist) * speed;
      actor.velocityY = (dy / dist) * speed;

      // Update facing angle
      actor.facingAngle = Math.atan2(dy, dx);
    }
  }
  return true;
}

// ========================================
// Melee Command
// ========================================

function resolveMeleeCommand(state: GameState, cmd: Command): void {
  const attacker = state.entityManager.getById(cmd.actorId);
  if (!attacker) return;

  const data = cmd.data as { type: "MELEE"; targetId: string };
  const target = state.entityManager.getById(data.targetId);
  if (!target) return;
  if (
    attacker.kind === EntityKind.PLAYER &&
    !playerCanMelee(attacker as Player)
  ) {
    return;
  }
  if (
    attacker.kind === EntityKind.MONSTER &&
    target.kind === EntityKind.MONSTER &&
    (attacker as Monster).type === MonsterType.ICKY_LUMP &&
    (target as Monster).type === MonsterType.ICKY_LUMP
  ) {
    return;
  }

  const isRam =
    attacker.kind === EntityKind.MONSTER &&
    attacker.type === MonsterType.TRI_CORNE;
  const offset = isRam
    ? triCorneOffset(state, attacker, target)
    : {
        x: target.worldX - attacker.worldX,
        y: target.worldY - attacker.worldY,
      };
  if (isRam) {
    if (triCorneRamTarget(state, attacker)?.id !== target.id) return;
  } else if (Math.hypot(offset.x, offset.y) > CELL_CONFIG.w * 1.5) {
    return;
  }

  // Determine damage
  let damage = 1;
  if (attacker.kind === EntityKind.MONSTER) {
    const monster = attacker as Monster;
    damage = isAdaptiveWeaponMonster(monster)
      ? monsterMeleeDamage(monster)
      : monster.dmg;
    // Multi-hit creatures (tentacular horror) strike several times at once.
    const multiHit = MONSTER_DEFS[monster.type]?.flags?.multiHit ?? 1;
    if (multiHit > 1) damage *= multiHit;
    if (isRam) {
      if (target.kind === EntityKind.PLAYER)
        damage = Math.max(monster.dmg, target.hpMax * 0.4);
      monster.velocityX = 0;
      monster.velocityY = 0;
    }

    if (monster.type === MonsterType.ICKY_LUMP) {
      const ickyLumpHitSounds = [
        SoundEffect.ICKY_LUMP_HIT_1,
        SoundEffect.ICKY_LUMP_HIT_2,
        SoundEffect.ICKY_LUMP_HIT_3,
      ];
      state.pendingSounds.push({
        effect: ickyLumpHitSounds[RNG.int(ickyLumpHitSounds.length)],
        worldX: monster.worldX,
        worldY: monster.worldY,
      });
    }
  }

  pushEvent(state, {
    type: EventType.DAMAGE,
    data: {
      type: "DAMAGE",
      targetId: target.id,
      amount: damage,
      sourceId: attacker.id,
      attack: "melee",
      knockbackX: offset.x,
      knockbackY: offset.y,
      knockbackDistance: isRam
        ? TRI_CORNE_RAM_KNOCKBACK
        : MELEE_KNOCKBACK_DISTANCE,
    },
  });
}

// ========================================
// Fire Command - Spawns bullet entities
// ========================================

function resolveFireCommand(state: GameState, cmd: Command): void {
  const shooter = state.entityManager.getById(cmd.actorId);
  if (!shooter) return;

  const data = cmd.data as {
    type: "FIRE";
    dx: number;
    dy: number;
    weapon?: WeaponType;
    targetWorldX?: number;
    targetWorldY?: number;
  };
  const weaponOverride = data.weapon;

  if (shooter.kind === EntityKind.PLAYER) {
    const player = shooter as Player;
    if (!("worldX" in player) || !("facingAngle" in player)) return;

    const angle = player.facingAngle;
    const weapon = weaponOverride ?? player.weapon;

    const activeSlot = player.inventorySlots[player.selectedBarSlot];
    const meleeWeapon = activeSlot?.type ?? null;
    const rarity =
      weaponTypeForItem(meleeWeapon) === weapon
        ? (activeSlot?.rarity ?? "common")
        : "common";
    const blade = meleeProfile(meleeWeapon, rarity);
    const launchShot = (
      aim: number,
      shot: ReturnType<typeof firingProfile>,
    ): void => {
      const MUZZLE_OFFSET = 16;
      state.entityManager.spawn(
        new BulletEntity(
          player.worldX + Math.cos(aim) * MUZZLE_OFFSET,
          player.worldY + Math.sin(aim) * MUZZLE_OFFSET,
          Math.cos(aim) * shot.speed,
          Math.sin(aim) * shot.speed,
          shot.damage,
          player.id,
          shot.range,
          shot.laser ? 0.65 : 2,
          shot.ricochets ?? 1,
          shot.laser ? 0.03 : 0.08,
          shot.laser ? "laser" : "bullet",
        ),
      );
    };
    const laserSound = (): SoundEffect =>
      RNG.choose([
        SoundEffect.LASER_SHOOT_1,
        SoundEffect.LASER_SHOOT_2,
        SoundEffect.LASER_SHOOT_3,
        SoundEffect.LASER_SHOOT_4,
      ]);

    switch (weapon) {
      case WeaponType.MELEE: {
        if (!playerCanMelee(player)) return;
        if (meleeWeapon === ItemType.VIBRA_SWORD) {
          const vibraSwordSounds = [
            SoundEffect.VIBRA_SWORD_1,
            SoundEffect.VIBRA_SWORD_2,
            SoundEffect.VIBRA_SWORD_3,
            SoundEffect.VIBRA_SWORD_4,
            SoundEffect.VIBRA_SWORD_5,
            SoundEffect.VIBRA_SWORD_6,
            SoundEffect.VIBRA_SWORD_7,
          ];
          state.pendingSounds.push({
            effect: vibraSwordSounds[RNG.int(vibraSwordSounds.length)],
          });
        } else if (meleeWeapon === ItemType.MACRO_METAL_SWORD) {
          const macroMetalSwordSounds = [
            SoundEffect.MACRO_METAL_SWORD_1,
            SoundEffect.MACRO_METAL_SWORD_2,
          ];
          state.pendingSounds.push({
            effect: RNG.choose(macroMetalSwordSounds),
          });
        }
        const target = findMeleeTarget(state, player, angle, blade.reach);
        if (!target) {
          if (meleeWeapon === ItemType.PICKAXE) {
            const dx = Math.round(Math.cos(angle));
            const dy = Math.round(Math.sin(angle));
            const targetX = player.gridX + dx;
            const targetY = player.gridY + dy;
            if (clearCropWithPickaxe(state, player, targetX, targetY)) return;
            const targetTile = state.tiles.getTile(targetX, targetY);
            if (targetTile === TileType.HOLOWALL) {
              alertMsg(
                state,
                "The pickaxe cannot affect the holowall.",
                player.id,
              );
              return;
            }
            if (
              (targetTile === TileType.WALL || targetTile === TileType.FLOOR) &&
              applyWallDamageAt(state, targetX, targetY, 1)
            ) {
              msg(
                state,
                targetTile === TileType.WALL
                  ? "You chip the wall with the pickaxe."
                  : "You chip the floor with the pickaxe.",
                cmd.id,
              );
              return;
            }
          }
          state.pendingSounds.push({ effect: SoundEffect.MISS });
          return;
        }

        pushEvent(state, {
          type: EventType.DAMAGE,
          data: {
            type: "DAMAGE",
            targetId: target.id,
            amount: blade.damage,
            attack: "melee",
            sourceId: player.id,
            knockbackX: target.worldX - player.worldX,
            knockbackY: target.worldY - player.worldY,
            knockbackDistance: MELEE_KNOCKBACK_DISTANCE,
          },
        });
        return;
      }
      case WeaponType.PISTOL: {
        if (player.ammo <= 0) {
          maybeEmitPlayerWeaponCallout(
            state,
            player,
            WeaponType.PISTOL,
            "depleted",
            cmd.id,
          );
          alertMsg(state, "*click* Out of ammo!", player.id);
          return;
        }

        player.ammo--;
        const shot = firingProfile(WeaponType.PISTOL, rarity);
        state.pendingSounds.push({
          effect: shot.laser ? laserSound() : SoundEffect.SHOOT,
          sourceId: player.id,
        });
        launchShot(angle, shot);
        return;
      }
      case WeaponType.SMG: {
        // Spray and pray: fast (client auto-repeats), light, with a little spread.
        if (player.ammo <= 0) {
          maybeEmitPlayerWeaponCallout(
            state,
            player,
            WeaponType.SMG,
            "depleted",
            cmd.id,
          );
          alertMsg(state, "*click* Out of ammo!", player.id);
          return;
        }
        player.ammo--;
        const smgSounds = [SoundEffect.SMG_SHOOT_1, SoundEffect.SMG_SHOOT_2];
        state.pendingSounds.push({
          effect: smgSounds[RNG.int(smgSounds.length)],
          sourceId: player.id,
        });
        const shot = firingProfile(WeaponType.SMG, rarity);
        const spread = ((RNG.int(11) - 5) / 5) * (shot.spread ?? 0);
        launchShot(angle + spread, shot);
        return;
      }
      case WeaponType.SHOTGUN: {
        // One loud blast of pellets; eats ammo fast and has shorter range.
        const SHELL_COST = 4; // a full shell is four rounds
        if (player.ammo < SHELL_COST) {
          maybeEmitPlayerWeaponCallout(
            state,
            player,
            WeaponType.SHOTGUN,
            "depleted",
            cmd.id,
          );
          alertMsg(state, "*click* Out of shells!", player.id);
          return;
        }
        const shot = firingProfile(WeaponType.SHOTGUN, rarity);
        const pellets = shot.pellets ?? 6;
        const spread = shot.spread ?? 0.42;
        player.ammo -= SHELL_COST; // heavy ammo use
        const shotgunSounds = [
          SoundEffect.SHOTGUN_BLAST_1,
          SoundEffect.SHOTGUN_BLAST_2,
          SoundEffect.SHOTGUN_BLAST_3,
        ];
        state.pendingSounds.push({
          effect: shotgunSounds[RNG.int(shotgunSounds.length)],
          sourceId: player.id,
        });
        for (let i = 0; i < pellets; i++) {
          const t = i / (pellets - 1) - 0.5;
          launchShot(angle + t * spread, shot);
        }
        return;
      }
      case WeaponType.LASER: {
        // Charge-powered beam: much faster than a ballistic round and able to
        // reflect from at most two surfaces without losing speed.
        if (player.laserCharge <= 0) {
          maybeEmitPlayerWeaponCallout(
            state,
            player,
            WeaponType.LASER,
            "depleted",
            cmd.id,
          );
          state.pendingSounds.push({
            effect: SoundEffect.CLICK,
            sourceId: player.id,
          });
          alertMsg(state, "Laser depleted — insert a power cell.", player.id);
          return;
        }
        player.laserCharge = Math.max(0, player.laserCharge - 5);
        state.pendingSounds.push({ effect: laserSound(), sourceId: player.id });
        launchShot(angle, firingProfile(WeaponType.LASER, rarity));
        return;
      }
      case WeaponType.GRENADE: {
        if (player.grenades <= 0) {
          alertMsg(state, "No grenades left!", player.id);
          return;
        }

        player.grenades--;
        const THROW_SPEED = 360;
        const grenade = new ExplosiveEntity(
          player.worldX,
          player.worldY,
          ItemType.GRENADE,
          true,
          GRENADE_FUSE_TICKS,
          player.id,
          EXPLOSIVE_OWNER_GRACE_TICKS,
        );
        grenade.velocityX = Math.cos(angle) * THROW_SPEED;
        grenade.velocityY = Math.sin(angle) * THROW_SPEED;
        if (
          typeof data.targetWorldX === "number" &&
          typeof data.targetWorldY === "number"
        ) {
          const targetGridX = Math.max(
            0,
            Math.min(
              state.mapWidth - 1,
              Math.floor(data.targetWorldX / CELL_CONFIG.w),
            ),
          );
          const targetGridY = Math.max(
            0,
            Math.min(
              state.mapHeight - 1,
              Math.floor(data.targetWorldY / CELL_CONFIG.h),
            ),
          );
          grenade.targetWorldX =
            targetGridX * CELL_CONFIG.w + CELL_CONFIG.w / 2;
          grenade.targetWorldY =
            targetGridY * CELL_CONFIG.h + CELL_CONFIG.h / 2;
        }
        grenade.worldX += grenade.velocityX * (SIM_DT_MS / 1000);
        grenade.worldY += grenade.velocityY * (SIM_DT_MS / 1000);
        state.entityManager.spawn(grenade);
        queuePlayerThrowSound(state, player);
        return;
      }
      case WeaponType.LAND_MINE: {
        if (player.landMines <= 0) {
          alertMsg(state, "No land mines left!", player.id);
          return;
        }

        const [dx, dy] = directionFromAngle(angle);
        const targetX = player.gridX + dx;
        const targetY = player.gridY + dy;
        const canPlace = state.tiles.passable(targetX, targetY);
        const placeX = canPlace ? targetX : player.gridX;
        const placeY = canPlace ? targetY : player.gridY;

        player.landMines--;
        const mine = new ExplosiveEntity(
          placeX * CELL_CONFIG.w + CELL_CONFIG.w / 2,
          placeY * CELL_CONFIG.h + CELL_CONFIG.h / 2,
          ItemType.LAND_MINE,
          true,
          undefined,
          player.id,
          EXPLOSIVE_OWNER_GRACE_TICKS,
        );
        state.entityManager.spawn(mine);
        return;
      }
      default:
        return;
    }
  }

  if (shooter.kind === EntityKind.MONSTER) {
    const monster = shooter as Monster;
    if (!("worldX" in monster) || !("worldY" in monster)) return;
    const target = getClosestPlayer(state, monster);
    if (!target) return;

    const dx = target.worldX - monster.worldX;
    const dy = target.worldY - monster.worldY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance === 0) return;

    const equippedWeapon = equippedMonsterWeaponType(monster);
    const weapon = weaponOverride ?? equippedWeapon;
    if (
      isAdaptiveWeaponMonster(monster) &&
      weapon !== WeaponType.GRENADE &&
      weapon !== WeaponType.LAND_MINE &&
      weapon !== equippedWeapon
    ) {
      return;
    }

    const launchMonsterBullet = (
      aim: number,
      damage: number,
      speed: number,
      maxDistance: number,
    ): void => {
      const muzzleOffset = 16;
      state.entityManager.spawn(
        new BulletEntity(
          monster.worldX + Math.cos(aim) * muzzleOffset,
          monster.worldY + Math.sin(aim) * muzzleOffset,
          Math.cos(aim) * speed,
          Math.sin(aim) * speed,
          damage,
          monster.id,
          maxDistance,
        ),
      );
    };

    switch (weapon) {
      case WeaponType.GRENADE: {
        if (monster.grenades <= 0) return;

        const THROW_SPEED = 320;
        const leadTime = distance / THROW_SPEED;
        const targetVelocityX = target.velocityX ?? 0;
        const targetVelocityY = target.velocityY ?? 0;
        const predictedX = target.worldX + targetVelocityX * leadTime;
        const predictedY = target.worldY + targetVelocityY * leadTime;
        const angle = Math.atan2(
          predictedY - monster.worldY,
          predictedX - monster.worldX,
        );

        monster.grenades--;
        const grenade = new ExplosiveEntity(
          monster.worldX,
          monster.worldY,
          ItemType.GRENADE,
          true,
          GRENADE_FUSE_TICKS,
          monster.id,
          EXPLOSIVE_OWNER_GRACE_TICKS,
        );
        grenade.velocityX = Math.cos(angle) * THROW_SPEED;
        grenade.velocityY = Math.sin(angle) * THROW_SPEED;
        grenade.worldX += grenade.velocityX * (SIM_DT_MS / 1000);
        grenade.worldY += grenade.velocityY * (SIM_DT_MS / 1000);
        state.entityManager.spawn(grenade);
        return;
      }
      case WeaponType.LAND_MINE: {
        if (monster.landMines <= 0) return;
        monster.landMines--;
        const mine = new ExplosiveEntity(
          monster.worldX,
          monster.worldY,
          ItemType.LAND_MINE,
          true,
          undefined,
          monster.id,
          EXPLOSIVE_OWNER_GRACE_TICKS,
        );
        state.entityManager.spawn(mine);
        return;
      }
      case WeaponType.PISTOL: {
        if (monster.bullets <= 0) return;

        const baseAngle = Math.atan2(dy, dx);
        const variance = ((RNG.int(100) - 50) / 50) * SKULKER_SHOT_VARIANCE;
        const angle = baseAngle + variance;

        monster.bullets--;
        launchMonsterBullet(
          angle,
          1,
          SKULKER_BULLET_SPEED,
          SKULKER_SHOOT_MAX_RANGE_PX,
        );
        state.pendingSounds.push({
          effect: SoundEffect.SHOOT,
          worldX: monster.worldX,
          worldY: monster.worldY,
        });
        return;
      }
      case WeaponType.SMG: {
        if (monster.bullets <= 0) return;
        monster.bullets--;
        const angle = Math.atan2(dy, dx) + (RNG.int(11) - 5) * 0.012;
        launchMonsterBullet(angle, 2, 640, 560);
        const smgSounds = [SoundEffect.SMG_SHOOT_1, SoundEffect.SMG_SHOOT_2];
        state.pendingSounds.push({
          effect: smgSounds[RNG.int(smgSounds.length)],
          worldX: monster.worldX,
          worldY: monster.worldY,
        });
        return;
      }
      case WeaponType.SHOTGUN: {
        if (monster.bullets < MONSTER_SHOTGUN_AMMO_COST) return;
        monster.bullets -= MONSTER_SHOTGUN_AMMO_COST;
        const pellets = 6;
        const spread = 0.42;
        const baseAngle = Math.atan2(dy, dx);
        for (let i = 0; i < pellets; i++) {
          const offset = i / (pellets - 1) - 0.5;
          launchMonsterBullet(baseAngle + offset * spread, 2, 560, 360);
        }
        const shotgunSounds = [
          SoundEffect.SHOTGUN_BLAST_1,
          SoundEffect.SHOTGUN_BLAST_2,
          SoundEffect.SHOTGUN_BLAST_3,
        ];
        state.pendingSounds.push({
          effect: shotgunSounds[RNG.int(shotgunSounds.length)],
          worldX: monster.worldX,
          worldY: monster.worldY,
        });
        return;
      }
      case WeaponType.LASER: {
        if ((monster.laserCharge ?? 0) < MONSTER_LASER_SHOT_COST) return;
        monster.laserCharge =
          (monster.laserCharge ?? 0) - MONSTER_LASER_SHOT_COST;
        const angle = Math.atan2(dy, dx);
        const muzzleOffset = 16;
        const speed = 3600;
        state.entityManager.spawn(
          new BulletEntity(
            monster.worldX + Math.cos(angle) * muzzleOffset,
            monster.worldY + Math.sin(angle) * muzzleOffset,
            Math.cos(angle) * speed,
            Math.sin(angle) * speed,
            4,
            monster.id,
            1536,
            0.65,
            2,
            0.03,
            "laser",
          ),
        );
        const laserSounds = [
          SoundEffect.LASER_SHOOT_1,
          SoundEffect.LASER_SHOOT_2,
          SoundEffect.LASER_SHOOT_3,
          SoundEffect.LASER_SHOOT_4,
        ];
        state.pendingSounds.push({
          effect: laserSounds[RNG.int(laserSounds.length)],
          worldX: monster.worldX,
          worldY: monster.worldY,
        });
        return;
      }
      default:
        return;
    }
  }
}

// ========================================
// Reload Command
// ========================================

function msg(state: GameState, message: string, cause?: string): void {
  pushEvent(state, {
    type: EventType.MESSAGE,
    data: { type: "MESSAGE", message },
    cause,
  });
}

function alertMsg(state: GameState, message: string, playerId: string): void {
  emitPlayerAlert(state, message, { audiencePlayerIds: [playerId] });
}

/**
 * Eating a cookie near a wild Snagglepuss improves that player's relationship.
 * A won-over creature may then be recruited through its conversation.
 */
function befriendNearbySnagglepuss(state: GameState, player: Player): void {
  const RANGE = CELL_CONFIG.w * 4;
  let nearest: Monster | null = null;
  let nearestDistSq = Infinity;
  for (const entity of state.entities) {
    if (entity.kind !== EntityKind.MONSTER) continue;
    const monster = entity as Monster;
    if (monster.type !== MonsterType.SNAGGLEPUSS || monster.friendly) continue;
    const dx = monster.worldX - player.worldX;
    const dy = monster.worldY - player.worldY;
    const distSq = dx * dx + dy * dy;
    if (distSq > RANGE * RANGE || distSq >= nearestDistSq) continue;
    nearest = monster;
    nearestDistSq = distSq;
  }
  if (!nearest) return;

  // A cookie warms the nearest snagglepuss toward this player and eases its
  // wariness. Winning over is graded (roughly two cookies), not a coin flip,
  // and is authoritative in the relationship graph rather than a raw boolean.
  const rel = state.relationships.adjust(player.id, nearest.id, {
    affinity: 45,
    fear: -20,
    grievance: -15,
  });
  state.pendingSounds.push({
    effect: SoundEffect.SNAGGLEPUSS_ACK,
    worldX: nearest.worldX,
    worldY: nearest.worldY,
  });
  if (isWonOver(rel)) {
    nearest.fleeing = false;
    nearest.fleeingFromPlayerId = undefined;
    msg(
      state,
      "The snagglepuss chirrups warmly. It trusts you now; talk to it if you want it to come along.",
    );
  } else {
    msg(
      state,
      "The snagglepuss snatches the cookie and studies you, tail twitching. Not quite convinced — yet.",
    );
  }
}

/**
 * Matter Manipulator — mine the targeted fixture or structure back into its
 * placeable item. Ground terrain is unaffected.
 */
function resolveMineCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;
  const player = actor as Player;
  if (cmd.data.type !== "MINE") return;
  if (!player.hasMatterManipulator) return;
  const { tileX, tileY } = cmd.data;

  if (
    !inBoundsFor(tileX, tileY, state.mapWidth, state.mapHeight) ||
    !withinManipulatorReach(state, player, tileX, tileY)
  ) {
    alertMsg(state, "That's out of reach.", player.id);
    return;
  }

  if (
    state.worldPlane.reservations.has(state.worldPlane.indexFor(tileX, tileY))
  ) {
    alertMsg(state, "Use Dismantle to recover the whole structure.", player.id);
    return;
  }
  if (removeCrop(state, tileX, tileY)) return;
  const tile = state.tiles.getTile(tileX, tileY);
  const structure = state.worldPlane.layers.structure[
    state.worldPlane.indexFor(tileX, tileY)
  ] as StructureType;
  if (
    structure === StructureType.WORKSHOP ||
    structure === StructureType.WORKSHOP_FOOTPRINT
  ) {
    alertMsg(
      state,
      "The workshop is a permanent part of the settlement.",
      player.id,
    );
    return;
  }
  if (protectRepairSite(state, tileX, tileY)) {
    alertMsg(state, "Keep the Taurus and repair route clear.", player.id);
    return;
  }
  const dropped = minedItemForTile(tile);
  if (dropped === null) {
    alertMsg(state, "There's nothing to mine there.", player.id);
    return;
  }

  const idx = idxFor(tileX, tileY, state.mapWidth);
  setStateTile(state, tileX, tileY, TileType.FLOOR);
  setStateDamageAtIndex(state, idx, 0);
  state.mapDirty = true;

  // The mined material drops in-place as a pickup — it is NOT auto-collected.
  if (typeof state.entityManager?.spawn === "function") {
    state.entityManager.spawn(new ItemEntity(tileX, tileY, dropped));
  }
  state.pendingSounds.push({ effect: SoundEffect.REPAIR });
  msg(state, `You mine loose a ${itemName(dropped)}.`, cmd.id);
}

/**
 * Matter Manipulator — place a wall block from the inventory on open ground.
 * Works on every level so the player can mix wall styles freely.
 */
function resolvePlaceBlockCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;
  const player = actor as Player;
  if (cmd.data.type !== "PLACE_BLOCK") return;
  if (!player.hasMatterManipulator) return;
  const { tileX, tileY, itemType } = cmd.data;

  const tileType = placedTileForItem(itemType);
  if (tileType === null) {
    alertMsg(state, `You can't place the ${itemName(itemType)}.`, player.id);
    return;
  }
  if ((player.itemCounts[itemType] ?? 0) <= 0) {
    alertMsg(state, `No ${itemName(itemType)} left to place.`, player.id);
    return;
  }
  if (
    !inBoundsFor(tileX, tileY, state.mapWidth, state.mapHeight) ||
    !withinManipulatorReach(state, player, tileX, tileY)
  ) {
    alertMsg(state, "That's out of reach.", player.id);
    return;
  }

  // Only build on open, walkable ground — never overwrite walls, doors,
  // stairs, or holes.
  const existing = state.tiles.getTile(tileX, tileY);
  const cellIndex = state.worldPlane.indexFor(tileX, tileY);
  const buildable =
    !state.worldPlane.reservations.has(cellIndex) &&
    !state.worldPlane.plots.has(cellIndex) &&
    state.worldPlane.layers.fixture[cellIndex] === FixtureType.NONE &&
    !state.signs.some((sign) => sign.x === tileX && sign.y === tileY) &&
    !state.memorials.some((stone) => stone.x === tileX && stone.y === tileY) &&
    tileIsPassable(existing) &&
    existing !== TileType.HOLE &&
    existing !== TileType.STAIRS_UP &&
    existing !== TileType.STAIRS_DOWN &&
    existing !== TileType.DOOR_OPEN;
  if (!buildable) {
    alertMsg(state, "You can't build there.", player.id);
    return;
  }

  if (protectRepairSite(state, tileX, tileY)) {
    alertMsg(state, "Keep the Taurus and repair route clear.", player.id);
    return;
  }
  const occupied = isTileOccupiedByActor(state, tileX, tileY);
  if (occupied) {
    alertMsg(state, "Something's in the way.", player.id);
    return;
  }

  const idx = idxFor(tileX, tileY, state.mapWidth);
  setStateTile(state, tileX, tileY, tileType);
  setStateDamageAtIndex(state, idx, 0);
  state.mapDirty = true;

  consumeItem(player, itemType);
  state.pendingSounds.push({ effect: SoundEffect.REPAIR });
  msg(state, `You place a ${itemName(itemType)}.`, cmd.id);
}

function resolveShapeTerrainCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;
  const player = actor as Player;
  if (cmd.data.type !== "SHAPE_TERRAIN") return;
  if (!player.hasMatterManipulator) return;
  const { tileX, tileY, delta } = cmd.data;
  if (
    !state.worldPlane.inBounds(tileX, tileY) ||
    !withinManipulatorReach(state, player, tileX, tileY)
  ) {
    alertMsg(state, "That's out of reach.", player.id);
    return;
  }
  const index = state.worldPlane.indexFor(tileX, tileY);
  const ground = state.worldPlane.layers.ground[index] as GroundType;
  const structure = state.worldPlane.layers.structure[index] as StructureType;
  const fixture = state.worldPlane.layers.fixture[index] as FixtureType;
  const shapeableGround =
    ground === GroundType.GRASS ||
    ground === GroundType.WEEDS ||
    ground === GroundType.DIRT ||
    ground === GroundType.STONE ||
    ground === GroundType.FLOOR;
  if (
    state.worldPlane.reservations.has(index) ||
    !shapeableGround ||
    structure !== StructureType.NONE ||
    fixture !== FixtureType.NONE
  ) {
    alertMsg(state, "Clear this cell before shaping its terrain.", player.id);
    return;
  }
  if (protectRepairSite(state, tileX, tileY)) {
    alertMsg(state, "Keep the Taurus and repair route clear.", player.id);
    return;
  }
  const occupied = isTileOccupiedByActor(state, tileX, tileY);
  if (occupied) {
    alertMsg(state, "Something's in the way.", player.id);
    return;
  }

  const previous = state.worldPlane.layers.elevation[index];
  const next = previous + delta;
  if (next < MIN_EDITABLE_ELEVATION || next > MAX_EDITABLE_ELEVATION) {
    alertMsg(
      state,
      `Terrain shaping is limited to ${MIN_EDITABLE_ELEVATION} through ${MAX_EDITABLE_ELEVATION}.`,
      player.id,
    );
    return;
  }
  editStateCell(state, tileX, tileY, { elevation: next });
  state.pendingSounds.push({ effect: SoundEffect.REPAIR });
  msg(
    state,
    `You ${delta > 0 ? "raise" : "lower"} the terrain to ${next}.`,
    cmd.id,
  );
}

/**
 * Left-click "use the active item". Weapons/grenades/mines/melee fall through to
 * the firing logic; consumables and gear have bespoke effects.
 */
function resolveUseItemCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;
  const player = actor as Player;
  const active = player.inventorySlots[player.selectedBarSlot]?.type ?? null;

  if (cmd.data.type !== "USE_ITEM") return;
  const tileX = Math.floor(
    (cmd.data.targetWorldX ?? player.worldX) / CELL_CONFIG.w,
  );
  const tileY = Math.floor(
    (cmd.data.targetWorldY ?? player.worldY) / CELL_CONFIG.h,
  );
  if (
    active === ItemType.PICKAXE &&
    clearCropWithPickaxe(state, player, tileX, tileY)
  )
    return;

  switch (active) {
    case ItemType.TRI_CORNE_HAT:
    case ItemType.MACROMETAL_JACKET:
      if (transferEquipment(player, gearSlot(active), player.selectedBarSlot)) {
        player.weapon = weaponTypeForItem(activePlayerItem(player));
        alertMsg(state, `You equip the ${itemName(active)}.`, player.id);
      }
      return;
    case ItemType.MATTER_MANIPULATOR:
      if (
        state.multiplayer.mode === "online" &&
        player.hasMatterManipulator &&
        withinManipulatorReach(state, player, tileX, tileY) &&
        removeCrop(state, tileX, tileY)
      )
        return;
      alertMsg(state, "Aim at a nearby crop to clear it.", player.id);
      return;
    case ItemType.HOE:
    case ItemType.WATERING_CAN:
    case ItemType.CORN_SEED:
    case ItemType.POTATO_SEED:
      useFarmItem(state, player, active, tileX, tileY);
      return;
    case ItemType.CORN:
    case ItemType.GARDEN_CHOWDER:
    case ItemType.POTATO: {
      if (!(player.itemCounts[active] ?? 0)) return;
      if (player.hp >= player.hpMax) {
        alertMsg(state, "You're already at full health.", player.id);
        return;
      }
      const healed = Math.min(
        player.hpMax - player.hp,
        ITEM_DEFS[active].healAmount ?? 0,
      );
      player.hp += healed;
      consumeItem(player, active);
      state.pendingSounds.push({ effect: SoundEffect.EAT_1 });
      alertMsg(
        state,
        `You eat ${itemName(active).toLowerCase()}. +${healed} HP`,
        player.id,
      );
      return;
    }
    case ItemType.MEDKIT: {
      if ((player.itemCounts[ItemType.MEDKIT] ?? 0) <= 0) {
        alertMsg(state, "No medkits left.", player.id);
        return;
      }
      if (player.hp >= player.hpMax) {
        alertMsg(state, "You're already at full health.", player.id);
        return;
      }
      const heal = ITEM_DEFS[ItemType.MEDKIT].healAmount ?? 0;
      player.hp = Math.min(player.hpMax, player.hp + heal);
      consumeItem(player, ItemType.MEDKIT);
      const healSounds = [SoundEffect.HEAL_1, SoundEffect.HEAL_2];
      state.pendingSounds.push({
        effect: healSounds[RNG.int(healSounds.length)],
      });
      alertMsg(state, `You patch yourself up. +${heal} HP`, player.id);
      return;
    }
    case ItemType.COOKIE: {
      if ((player.itemCounts[ItemType.COOKIE] ?? 0) <= 0) {
        alertMsg(state, "No cookies left.", player.id);
        return;
      }
      const heal = 6;
      player.hp = Math.min(player.hpMax, player.hp + heal);
      consumeItem(player, ItemType.COOKIE);
      const eatSounds = [SoundEffect.EAT_1, SoundEffect.EAT_2];
      state.pendingSounds.push({
        effect: eatSounds[RNG.int(eatSounds.length)],
      });
      alertMsg(state, `You eat a cookie. +${heal} HP`, player.id);
      // The aroma can win over a nearby snagglepuss.
      befriendNearbySnagglepuss(state, player);
      return;
    }
    case ItemType.BLACK_PILL: {
      removeFromInventory(player, ItemType.BLACK_PILL);
      player.hp = 0;
      haltDyingPlayer(state, player);
      alertMsg(
        state,
        "You swallow the black pill. Everything goes dark...",
        player.id,
      );
      pushEvent(state, {
        type: EventType.PLAYER_DEATH,
        data: {
          type: "PLAYER_DEATH",
          playerId: player.id,
          deathCause: "Swallowed a black pill",
        },
        cause: cmd.id,
      });
      return;
    }
    case ItemType.POWERCELL: {
      if ((player.itemCounts[ItemType.POWERCELL] ?? 0) <= 0) {
        alertMsg(state, "No power cells left.", player.id);
        return;
      }
      consumeItem(player, ItemType.POWERCELL);
      // A cell is spent entirely to top off your energy gear.
      player.laserCharge = player.laserChargeMax;
      player.panicCharge = player.panicChargeMax;
      state.pendingSounds.push({ effect: SoundEffect.RECHARGE });
      alertMsg(
        state,
        "Power cell spent — energy gear fully charged.",
        player.id,
      );
      return;
    }
    case ItemType.BONE:
    case ItemType.ROCK: {
      if ((player.itemCounts[active] ?? 0) <= 0) {
        alertMsg(state, "Nothing left to throw.", player.id);
        return;
      }
      const THROW_SPEED = 340;
      const MUZZLE = 16;
      const angle = player.facingAngle;
      const thrown = new BulletEntity(
        player.worldX + Math.cos(angle) * MUZZLE,
        player.worldY + Math.sin(angle) * MUZZLE,
        Math.cos(angle) * THROW_SPEED,
        Math.sin(angle) * THROW_SPEED,
        active === ItemType.ROCK ? 3 : 2, // rocks hit a little harder
        player.id,
        2000, // generous max range; friction stops it first
        6, // fuse seconds
        0, // no ricochet count; thrown items bounce in physics
      );
      thrown.thrownItem = active;
      state.entityManager.spawn(thrown);
      consumeItem(player, active);
      queuePlayerThrowSound(state, player);
      return;
    }
    case ItemType.HOLOWALL: {
      if ((player.itemCounts[ItemType.HOLOWALL] ?? 0) <= 0) {
        alertMsg(state, "No holowalls left.", player.id);
        return;
      }
      const angle = player.facingAngle;
      const tx = player.gridX + Math.round(Math.cos(angle));
      const ty = player.gridY + Math.round(Math.sin(angle));
      if (!inBoundsFor(tx, ty, state.mapWidth, state.mapHeight)) {
        alertMsg(state, "You can't place that there.", player.id);
        return;
      }
      if (state.tiles.getTile(tx, ty) !== TileType.FLOOR) {
        alertMsg(state, "The holowall needs open floor.", player.id);
        return;
      }
      const occupied =
        state.worldPlane.reservations.has(state.worldPlane.indexFor(tx, ty)) ||
        protectRepairSite(state, tx, ty) ||
        isTileOccupiedByActor(state, tx, ty);
      if (occupied) {
        alertMsg(state, "Something's in the way.", player.id);
        return;
      }
      setStateTile(state, tx, ty, TileType.HOLOWALL);
      state.mapDirty = true;
      consumeItem(player, ItemType.HOLOWALL);
      state.pendingSounds.push({ effect: SoundEffect.PLACE_WALL });
      return;
    }
    case ItemType.PANIC_BUTTON: {
      if (player.panicCharge < player.panicChargeMax) {
        state.pendingSounds.push({
          effect: SoundEffect.CLICK,
          sourceId: player.id,
        });
        alertMsg(
          state,
          "The panic button is still charging — feed it a power cell.",
          player.id,
        );
        return;
      }
      if (state.multiplayer?.mode === "online") {
        alertMsg(
          state,
          "The teleporter sparks but co-op warp isn't wired yet.",
          player.id,
        );
        return;
      }
      if (state.depth <= 0) {
        alertMsg(state, "You're already at the surface.", player.id);
        return;
      }
      player.panicCharge = 0;
      state.shouldAscend = true; // warp one level toward the entrance
      state.pendingSounds.push({ effect: SoundEffect.PANIC_BUTTON });
      alertMsg(
        state,
        "PANIC! The teleporter yanks you toward safety!",
        player.id,
      );
      return;
    }
    default: {
      const category = active === null ? null : ITEM_DEFS[active]?.category;
      if (
        active !== null &&
        category !== "weapon-melee" &&
        category !== "weapon-ranged" &&
        category !== "throwable"
      ) {
        alertMsg(
          state,
          `You can't attack with the ${itemName(active)}.`,
          player.id,
        );
        return;
      }
      // Weapons, grenades, mines, melee, or empty hands → fire/attack.
      resolveFireCommand(state, {
        ...cmd,
        type: CommandType.FIRE,
        data: {
          type: "FIRE",
          dx: (cmd.data as { dx?: number }).dx ?? 0,
          dy: (cmd.data as { dy?: number }).dy ?? 0,
          weapon: weaponTypeForItem(active),
          targetWorldX: (cmd.data as { targetWorldX?: number }).targetWorldX,
          targetWorldY: (cmd.data as { targetWorldY?: number }).targetWorldY,
        },
      });
      return;
    }
  }
}

function resolveReloadCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;

  const player = actor as Player;
  const active = player.inventorySlots[player.selectedBarSlot]?.type ?? null;

  if (active === ItemType.WATERING_CAN) {
    refillWateringCan(state, player);
    return;
  }

  // Laser pistol: reload with a power cell.
  if (active === ItemType.LASER_PISTOL || player.weapon === WeaponType.LASER) {
    if (player.laserCharge >= player.laserChargeMax) {
      alertMsg(state, "Laser already fully charged.", player.id);
      return;
    }
    if ((player.itemCounts[ItemType.POWERCELL] ?? 0) <= 0) {
      maybeEmitPlayerWeaponCallout(
        state,
        player,
        WeaponType.LASER,
        "depleted",
        cmd.id,
      );
      alertMsg(state, "No power cells to charge the laser.", player.id);
      return;
    }
    consumeItem(player, ItemType.POWERCELL);
    player.laserCharge = player.laserChargeMax;
    state.pendingSounds.push({ effect: SoundEffect.RELOAD });
    maybeEmitPlayerWeaponCallout(
      state,
      player,
      WeaponType.LASER,
      "reloaded",
      cmd.id,
    );
    return;
  }

  // Gyrojet firearms: refill the magazine from reserve ammo.
  const usesAmmo =
    player.weapon === WeaponType.PISTOL ||
    player.weapon === WeaponType.SMG ||
    player.weapon === WeaponType.SHOTGUN;
  if (!usesAmmo) {
    alertMsg(state, "Nothing to reload.", player.id);
    return;
  }

  const magSize =
    player.weapon === WeaponType.SMG
      ? 30
      : player.weapon === WeaponType.SHOTGUN
        ? 8
        : 12;
  const needed = Math.max(0, magSize - player.ammo);
  if (needed === 0) {
    alertMsg(state, "Magazine already full.", player.id);
    return;
  }
  if (player.ammoReserve <= 0) {
    maybeEmitPlayerWeaponCallout(
      state,
      player,
      player.weapon,
      "depleted",
      cmd.id,
    );
    alertMsg(state, "You're out of ammo!", player.id);
    return;
  }
  const take = Math.min(needed, player.ammoReserve);
  player.ammo += take;
  player.ammoReserve -= take;

  state.pendingSounds.push({ effect: SoundEffect.RELOAD });
  maybeEmitPlayerWeaponCallout(
    state,
    player,
    player.weapon,
    "reloaded",
    cmd.id,
  );
}

// ========================================
// Pickup Command
// ========================================

function resolvePickupCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;

  const itemId = cmd.data.type === "PICKUP" ? cmd.data.itemId : undefined;
  const wraps = state.levelKind === "outside";

  // Find items within pickup radius (24px for continuous movement)
  const PICKUP_RADIUS = 24;
  const PICKUP_RADIUS_SQ = PICKUP_RADIUS * PICKUP_RADIUS;
  const itemsNearby: Entity[] = [];

  const items = state.entityManager.items;
  for (let i = 0; i < items.length; i++) {
    const e = items[i];
    if ((itemId && e.id !== itemId) || ITEM_DEFS[e.type]?.collectible === false)
      continue;

    // Use continuous coordinates if available
    if ("worldX" in actor && "worldX" in e) {
      const dx = wraps
        ? wrapDelta(actor.worldX, e.worldX, state.mapWidth * CELL_CONFIG.w)
        : e.worldX - actor.worldX;
      const dy = wraps
        ? wrapDelta(actor.worldY, e.worldY, state.mapHeight * CELL_CONFIG.h)
        : e.worldY - actor.worldY;
      const distSq = dx * dx + dy * dy;
      if (distSq <= PICKUP_RADIUS_SQ) {
        itemsNearby.push(e as unknown as Entity);
      }
    } else if (e.gridX === actor.gridX && e.gridY === actor.gridY) {
      // Fallback to grid coordinates
      itemsNearby.push(e as unknown as Entity);
    }
  }

  const player = actor as Player;

  for (const item of itemsNearby) {
    const worldItem = item as { type: ItemType };
    // Powercells retain their existing full-pack behavior; medkits are capped
    // emergency resources and must respect the normal inventory path.
    const bypassCheck = worldItem.type === ItemType.POWERCELL;

    if (!bypassCheck && !canAddToInventory(player, worldItem.type)) {
      continue;
    }

    pushEvent(state, {
      type: EventType.PICKUP_ITEM,
      data: { type: "PICKUP_ITEM", actorId: actor.id, itemId: item.id },
    });
  }
}

// ========================================
// Interact Command (Open Doors)
// ========================================

function resolveDialogueChoiceCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;
  const data = cmd.data as {
    type: "DIALOGUE_CHOICE";
    choiceId: string;
    freeText?: string;
    expectedRevision: number;
  };
  applyDialogueChoice(
    state,
    actor as Player,
    data.choiceId,
    data.expectedRevision,
    data.freeText,
  );
}

function resolveDialogueLeaveCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return;
  const data = cmd.data as { type: "DIALOGUE_LEAVE"; expectedRevision: number };
  leaveConversation(state, actor as Player, data.expectedRevision);
}

function resolveInteractCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor) return;

  if (cmd.data.type !== "INTERACT") return;
  const { exact, targetId } = cmd.data;
  if (targetId === TAURUS_ID && actor.kind === EntityKind.PLAYER) {
    if (state.multiplayer.mode === "offline")
      alertMsg(
        state,
        cmd.data.resetCar ? resetStuckCar(state) : interactCar(state, actor),
        actor.id,
      );
    return;
  }
  const wraps = state.levelKind === "outside";
  const x = wraps ? wrapValue(cmd.data.x, state.mapWidth) : cmd.data.x;
  const y = wraps ? wrapValue(cmd.data.y, state.mapHeight) : cmd.data.y;
  const dx = wraps
    ? wrapDelta(actor.gridX, x, state.mapWidth)
    : x - actor.gridX;
  const dy = wraps
    ? wrapDelta(actor.gridY, y, state.mapHeight)
    : y - actor.gridY;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > 1) return;
  const tile = state.tiles.getTile(x, y);

  // An explicit target takes priority over talk fallback to an adjacent actor.
  const readableSign = findReadableSign(state, actor, x, y);
  const sign = !targetId || readableSign?.id === targetId ? readableSign : null;
  const selected = targetId ? state.entityManager.getById(targetId) : undefined;
  const selectedAtTile =
    selected &&
    selected.id !== actor.id &&
    selected.gridX === x &&
    selected.gridY === y &&
    canTalkTo(selected);
  const talkTarget = exact
    ? selectedAtTile
      ? selected
      : null
    : findTalkTarget(state, actor, x, y);
  if (
    talkTarget &&
    (!sign || (talkTarget.gridX === sign.x && talkTarget.gridY === sign.y))
  ) {
    // Actors with an authored dialogue open the full conversation panel;
    // others just say a one-off line.
    if (actor.kind === EntityKind.PLAYER && hasDialogue(talkTarget)) {
      startConversation(state, actor as Player, talkTarget);
    } else {
      resolveTalk(state, actor, talkTarget);
    }
    return;
  }

  if (sign) {
    if (
      sign.definitionId === "spaceport.salvage-cache" &&
      actor.kind === EntityKind.PLAYER
    ) {
      alertMsg(state, claimFacilityCache(state, actor as Player), actor.id);
      return;
    }
    pushEvent(state, {
      type: EventType.SIGN_READ,
      data: { type: "SIGN_READ", playerId: actor.id, signId: sign.id },
    });
    return;
  }

  const player = actor.kind === EntityKind.PLAYER ? (actor as Player) : null;
  // `entityManager.items` holds exactly the ITEM-kind entities, so scanning it
  // skips every monster, bullet and player on the level.
  const machine =
    player &&
    state.entityManager.items.find(
      (e) =>
        e.type === ItemType.VENDING_MACHINE && e.gridX === x && e.gridY === y,
    );
  if (
    player &&
    !targetId &&
    !machine &&
    !memorialYieldsToTile(tile) &&
    readMemorials(state, player, x, y)
  )
    return;

  if (targetId || (exact && Math.abs(dx) + Math.abs(dy) !== 1)) return;
  if (tile === TileType.DOOR_CLOSED || tile === TileType.DOOR_OPEN) {
    // Toggle door open/closed
    pushEvent(state, {
      type: EventType.DOOR_OPEN,
      data: { type: "DOOR_OPEN", x, y },
    });
  } else if (tile === TileType.DOOR_LOCKED) {
    if (actor.kind === EntityKind.PLAYER && (actor as Player).keys > 0) {
      state.pendingSounds.push({
        effect: SoundEffect.DOOR_SCAN,
        worldX: x * CELL_CONFIG.w + CELL_CONFIG.w / 2,
        worldY: y * CELL_CONFIG.h + CELL_CONFIG.h / 2,
      });
      (actor as Player).keys--;
      state.pendingSounds.push({
        effect: SoundEffect.DOOR_UNLOCK,
        worldX: x * CELL_CONFIG.w + CELL_CONFIG.w / 2,
        worldY: y * CELL_CONFIG.h + CELL_CONFIG.h / 2,
      });
      pushEvent(state, {
        type: EventType.DOOR_OPEN,
        data: { type: "DOOR_OPEN", x, y },
      });
    } else {
      const doorFiddleSounds = [
        SoundEffect.DOOR_FIDDLE_1,
        SoundEffect.DOOR_FIDDLE_2,
      ];
      state.pendingSounds.push({
        effect: doorFiddleSounds[RNG.int(doorFiddleSounds.length)],
        worldX: x * CELL_CONFIG.w + CELL_CONFIG.w / 2,
        worldY: y * CELL_CONFIG.h + CELL_CONFIG.h / 2,
      });
      alertMsg(state, "The door is locked.", actor.id);
    }
  } else if (player && !machine && !exact) {
    // Nothing that way: read a stone underfoot, which is how one that shares a
    // cell with a door or stairs stays readable.
    readMemorials(state, player, player.gridX, player.gridY);
  }

  // Interacting toward a vending machine buys a random item for coins.
  if (player && machine) buyFromVending(state, player);
}

const VENDING_COST = 5;
const VENDING_STOCK: ItemType[] = [
  ItemType.AMMO,
  ItemType.MEDKIT,
  ItemType.GRENADE,
  ItemType.COOKIE,
  ItemType.POWERCELL,
  ItemType.KEYCARD,
  ItemType.ROCK,
];

/** Spend coins for a random item; the drop is auto-collected by the magnet. */
function buyFromVending(state: GameState, player: Player): void {
  const coins = player.itemCounts[ItemType.COIN] ?? 0;
  if (coins < VENDING_COST) {
    alertMsg(
      state,
      `The vending machine wants ${VENDING_COST} coins.`,
      player.id,
    );
    return;
  }
  consumeItem(player, ItemType.COIN, VENDING_COST);
  const type = VENDING_STOCK[RNG.int(VENDING_STOCK.length)];
  // Dispense at the player's feet; the magnetic pickup collects it next tick.
  const item = new ItemEntity(player.gridX, player.gridY, type);
  item.worldX = player.worldX;
  item.worldY = player.worldY;
  spawnLooseItem(state, item);
  alertMsg(state, `The machine dispenses a ${itemName(type)}.`, player.id);
}

// ========================================
// Repair Command (Utility Bot)
// ========================================

function resolveRepairCommand(state: GameState, cmd: Command): void {
  const actor = state.entityManager.getById(cmd.actorId);
  if (
    !actor ||
    actor.kind !== EntityKind.MONSTER ||
    ((actor as Monster).type !== MonsterType.UTILITY_BOT &&
      actor.occupation?.type !== "builder")
  ) {
    return;
  }
  const data = cmd.data as { type: "REPAIR"; x: number; y: number };
  const result = applyRepairAt(state, data.x, data.y);
  if (!result) return;

  const isBuilder = actor.occupation?.type === "builder";
  // Marda's authored work should be audible; utility bots remain restrained.
  if (isBuilder || RNG.chance(0.2)) {
    const worldX = data.x * CELL_CONFIG.w + CELL_CONFIG.w / 2;
    const worldY = data.y * CELL_CONFIG.h + CELL_CONFIG.h / 2;
    state.pendingSounds.push({
      effect: result === "hole" ? SoundEffect.REPAIR_HOLE : SoundEffect.REPAIR,
      worldX,
      worldY,
    });
  }

  pushEvent(state, {
    type: EventType.MESSAGE,
    data: {
      type: "MESSAGE",
      message:
        result === "hole"
          ? isBuilder
            ? `${actor.name ?? "The builder"} patches the hole.`
            : "Utility bot patches the hole."
          : isBuilder
            ? `${actor.name ?? "The builder"} repairs the damage.`
            : "Utility bot repairs the damage.",
    },
  });
}

// ========================================
// Descend Command
// ========================================

/**
 * Resolves the portal the commanding player is standing on, alerting them when
 * there is none. Shared by the descend and ascend commands, which differ only
 * in the state flags they set afterwards.
 */
function getTransitionPortal(
  state: GameState,
  cmd: Command,
): WorldPortal | null {
  const actor = state.entityManager.getById(cmd.actorId);
  if (!actor || actor.kind !== EntityKind.PLAYER) return null;

  const player = actor as Player;
  const portal = portalAt(
    state.portals,
    { spaceId: state.worldSpaceId, planeId: state.worldPlaneId },
    player.gridX,
    player.gridY,
    ["stairs", "ladder", "cave-mouth", "door"],
  );
  if (!portal) {
    alertMsg(state, "No stairs here.", player.id);
    return null;
  }

  // A portal that changes depth may only be used in its own direction, so
  // pressing ascend on a downward staircase does not carry the player deeper.
  // Portals into spaces that have no depth of their own (caves, interiors) and
  // portals that stay on the current depth are lateral, and stay usable from
  // either command.
  // Themed areas have no global depth, so there the stairs' own tile decides.
  const destinationDepth = depthForWorldAddress(portal.destination);
  const themedArea =
    areaLevelFor(portal.source) ?? areaLevelFor(portal.destination);
  if (
    themedArea ||
    (destinationDepth !== null && destinationDepth !== state.depth)
  ) {
    const portalGoesDeeper = themedArea
      ? state.tiles.getTile(player.gridX, player.gridY) === TileType.STAIRS_DOWN
      : destinationDepth! > state.depth;
    const commandGoesDeeper = cmd.type === CommandType.DESCEND;
    if (portalGoesDeeper !== commandGoesDeeper) {
      alertMsg(state, "No stairs here.", player.id);
      return null;
    }
  }

  return portal;
}

function resolveDescendCommand(state: GameState, cmd: Command): void {
  const portal = getTransitionPortal(state, cmd);
  if (!portal) return;

  // Trigger level change (handled by Game.ts after tick completes)
  // Set flag for Game.ts to handle
  state.descendTarget = undefined;
  state.pendingPortalId = portal.id;
  state.shouldDescend = true;
}

// ========================================
// Ascend Command
// ========================================

function resolveAscendCommand(state: GameState, cmd: Command): void {
  const portal = getTransitionPortal(state, cmd);
  if (!portal) return;

  state.pendingPortalId = portal.id;
  state.shouldAscend = true;
}
