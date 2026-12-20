import { spawnLooseItem } from "../../utils/drop-item";
import { ensureMechanic } from "../vehicle-recovery";
import { seated } from "../../entities/vehicle-entity";
import { tickPortDemand } from "../../flight/port-services";
import {
  GameState,
  EntityKind,
  Monster,
  MonsterType,
  Player,
  Item,
  ItemType,
  TileType,
  CELL_CONFIG,
  HOLE_FALL_DAMAGE,
  EventType,
  Command,
} from "../../types";
import { tickFarming } from "./farming";
import { idxFor } from "../../utils/helpers";
import { RNG } from "../../utils/rng";
import { wrapDelta } from "../../utils/wrap";
import { ITEM_DEFS } from "../../content/item-defs";
import { emitPlayerAlert } from "../../utils/player-alerts";
import { MONSTER_DEFS, isRangedMonster } from "../../content/monster-defs";
import { SoundEffect } from "../../content/sound-effects";
import { MonsterEntity } from "../../entities/monster-entity";
import { ItemEntity } from "../../entities/item-entity";
import {
  equippedMonsterWeaponItem,
  isAdaptiveWeaponMonster,
  isMonsterPrimaryWeapon,
  MONSTER_LASER_CHARGE_MAX,
  monsterWeaponScore,
} from "../../utils/monster-weapons";
import {
  MONSTER_AI_UPDATE_INTERVAL,
  MAX_COMMANDS_PER_TICK,
  FLEE_HP_RATIO,
  MONSTER_ITEM_PICKUP_CHANCE,
  SKULKER_MAX_BULLETS,
  REST_HEAL_INTERVAL_TICKS,
} from "./constants";
import {
  getAlivePlayers,
  canActorAct,
  pushEvent,
  positiveAmount,
  stopPlayerResting,
  isTileOccupiedByActor,
  haltDyingPlayer,
} from "./sim-helpers";
import { updateMonsterSteering, generateAICommands } from "./ai";
import { updateExplosives, updateEffects } from "./explosives";
import { processEventQueue } from "./events";
import {
  getCommandsForTick,
  clearCommandsForTick,
  cleanupOldCommands,
  resolveCommand,
} from "./commands";
import { updateConversationSessions } from "./conversation";

// ========================================
// Main Simulation Tick
// ========================================

export function stepSimulationTick(state: GameState): void {
  const tick = state.sim.nowTick;

  updateConversationSessions(state);

  // 0. Update monster steering behaviors every N ticks
  if (tick % MONSTER_AI_UPDATE_INTERVAL === 0) {
    updateMonsterSteering(state);
  }

  updateExplosives(state);
  updateEffects(state);

  // 1. Gather and resolve player commands first
  let playerCommands = getCommandsForTick(state, tick);

  sortCommandsDeterministically(playerCommands);

  // Resolve player commands
  for (const cmd of playerCommands) {
    if (!canActorAct(state, cmd.actorId, tick)) continue;
    resolveCommand(state, cmd);
  }

  processRestingPlayers(state, tick);

  // 2. Generate AI commands based on UPDATED state (after player moved)
  const aiCommands = generateAICommands(state, tick);

  sortCommandsDeterministically(aiCommands);

  // Discard the lowest-priority current intents under overload.
  if (aiCommands.length > MAX_COMMANDS_PER_TICK) {
    console.error(
      `Too many AI commands for tick ${tick}: ${aiCommands.length}`,
    );
    aiCommands.length = MAX_COMMANDS_PER_TICK;
  }

  // 3. Resolve AI commands
  for (const cmd of aiCommands) {
    if (!canActorAct(state, cmd.actorId, tick)) continue;
    resolveCommand(state, cmd);
  }
  // 3.5 Monsters can pick up items when overlapping them
  processMonsterItemPickups(state);
  // 3.6 Items within a magnetic radius drift to players and auto-collect
  processMagneticPickup(state);
  // 3.7 Passive creature abilities (breeding, regen)
  processMonsterAbilities(state);

  // 4. Process event queue until empty
  processEventQueue(state);

  // 4.5 Handle hole falling checks (player + monsters)
  processHoleFalls(state);
  processEventQueue(state);
  updateConversationSessions(state);

  // Death effects may be deferred, but physics and host transitions must never
  // act on a corpse, including deaths introduced by future mechanics.
  for (const entity of state.entities) {
    if (entity.kind === EntityKind.PLAYER && (entity as Player).hp <= 0) {
      haltDyingPlayer(state, entity as Player);
    } else if (
      entity.kind === EntityKind.MONSTER &&
      (entity as Monster).hp <= 0
    ) {
      entity.velocityX = 0;
      entity.velocityY = 0;
    }
  }

  ensureMechanic(state);
  // 5. Cleanup and increment
  clearCommandsForTick(state, tick);

  // 6. Periodically clean up old unexecuted commands to prevent memory leak
  if (tick % 100 === 0) {
    cleanupOldCommands(state, tick);
  }

  tickFarming(state);
  tickPortDemand(state);
  state.sim.nowTick++;
}

/** Heal resting players and wake them as soon as they reach full health. */
function processRestingPlayers(state: GameState, tick: number): void {
  for (const player of state.players) {
    if (!player.resting) continue;

    player.velocityX = 0;
    player.velocityY = 0;

    if (player.hp <= 0 || player.hp >= player.hpMax) {
      stopPlayerResting(state, player);
      continue;
    }

    const nextHealTick =
      player.restNextHealTick ?? tick + REST_HEAL_INTERVAL_TICKS;
    player.restNextHealTick = nextHealTick;
    if (tick < nextHealTick) continue;

    player.hp = Math.min(player.hpMax, player.hp + 1);
    player.restNextHealTick = tick + REST_HEAL_INTERVAL_TICKS;
    if (player.hp >= player.hpMax) {
      stopPlayerResting(state, player);
    }
  }
}

// ========================================
// Monster Item Pickup (Auto)
// ========================================

export function processMonsterItemPickups(state: GameState): void {
  // Copied out of the live index rather than iterated in place: adaptive-weapon
  // monsters spawn their dropped weapon mid-loop, which appends to the index.
  const items: Item[] = [];
  for (const item of state.entityManager.items) {
    if (ITEM_DEFS[item.type]?.collectible !== false) items.push(item);
  }
  if (items.length === 0) return;

  const monsters: Monster[] = [];
  for (const e of state.entities) {
    if (e.kind === EntityKind.MONSTER && (e as Monster).hp > 0) {
      monsters.push(e as Monster);
    }
  }
  if (monsters.length === 0) return;

  const PICKUP_RADIUS = 24;
  const MEDKIT_PICKUP_RADIUS = 48; // Desperate monsters grab medkits from further away
  const pickedItemIds = new Set<string>();

  for (const monster of monsters) {
    // Some creatures (wild dog, icky lump) never pick anything up.
    if (MONSTER_DEFS[monster.type]?.flags?.cannotCarryItems) continue;
    if (!monster.carriedItems) {
      monster.carriedItems = [];
    }
    const hpMax = monster.hpMax ?? monster.hp;
    const isFleeing = monster.hp <= hpMax * FLEE_HP_RATIO;

    for (const item of items) {
      if (pickedItemIds.has(item.id)) continue;
      let isOverlapping = false;
      const radius =
        item.type === ItemType.MEDKIT ? MEDKIT_PICKUP_RADIUS : PICKUP_RADIUS;

      if ("worldX" in monster && "worldX" in item) {
        const dx = item.worldX - monster.worldX;
        const dy = item.worldY - monster.worldY;
        isOverlapping = dx * dx + dy * dy <= radius * radius;
      } else {
        isOverlapping =
          item.gridX === monster.gridX && item.gridY === monster.gridY;
      }

      if (!isOverlapping) continue;

      if (!RNG.chance(MONSTER_ITEM_PICKUP_CHANCE)) continue;

      let picked = false;
      if (item.rarity && item.rarity !== "common") {
        // Higher-rank death drops keep their rank, even if a monster takes them.
        if (!item.deathDrop) continue;
        monster.carriedItems.push({ type: item.type, rarity: item.rarity });
        picked = true;
      } else if (
        isAdaptiveWeaponMonster(monster) &&
        isMonsterPrimaryWeapon(item.type)
      ) {
        const oldWeapon = equippedMonsterWeaponItem(monster);
        if (monsterWeaponScore(item.type) <= monsterWeaponScore(oldWeapon)) {
          continue;
        }

        const droppedWeapon = new ItemEntity(
          monster.gridX,
          monster.gridY,
          oldWeapon,
        );
        droppedWeapon.worldX = monster.worldX;
        droppedWeapon.worldY = monster.worldY;
        droppedWeapon.prevWorldX = monster.worldX;
        droppedWeapon.prevWorldY = monster.worldY;
        spawnLooseItem(state, droppedWeapon);

        monster.equippedWeapon = item.type;
        if (item.type === ItemType.LASER_PISTOL) {
          monster.laserCharge = MONSTER_LASER_CHARGE_MAX / 2;
        }
        picked = true;
      } else {
        switch (item.type) {
          case ItemType.MEDKIT:
            if (!isFleeing) continue;
            monster.hp = Math.min(
              hpMax,
              monster.hp + positiveAmount(item.heal, 20),
            );
            picked = true;
            break;
          case ItemType.GRENADE:
            monster.grenades += positiveAmount(item.amount, 1);
            picked = true;
            break;
          case ItemType.LAND_MINE:
            monster.landMines += positiveAmount(item.amount, 1);
            picked = true;
            break;
          case ItemType.AMMO:
            if (isRangedMonster(monster.type)) {
              // Ranged monsters reload directly from ammo pickups
              monster.bullets = Math.min(
                SKULKER_MAX_BULLETS,
                monster.bullets + positiveAmount(item.amount, 8),
              );
            } else {
              monster.carriedItems.push({
                type: ItemType.AMMO,
                amount: positiveAmount(item.amount, 8),
              });
            }
            picked = true;
            break;
          case ItemType.KEYCARD:
            monster.carriedItems.push({
              type: ItemType.KEYCARD,
            });
            picked = true;
            break;
          case ItemType.PISTOL:
            monster.carriedItems.push({
              type: ItemType.PISTOL,
            });
            picked = true;
            break;
          case ItemType.CTDM:
            monster.carriedItems.push({ type: ItemType.CTDM });
            picked = true;
            break;
          case ItemType.POWERCELL:
            if (
              isAdaptiveWeaponMonster(monster) &&
              equippedMonsterWeaponItem(monster) === ItemType.LASER_PISTOL
            ) {
              if ((monster.laserCharge ?? 0) >= MONSTER_LASER_CHARGE_MAX) {
                continue;
              }
              monster.laserCharge = MONSTER_LASER_CHARGE_MAX;
            } else {
              monster.carriedItems.push({
                type: ItemType.POWERCELL,
                amount: positiveAmount(item.amount, 25),
              });
            }
            picked = true;
            break;
          default:
            // Ordinary characters may carry any other dropped player item even
            // when that species has no bespoke use for it yet.
            if (!item.deathDrop) continue;
            monster.carriedItems.push({
              type: item.type,
              amount: item.amount,
              heal: item.heal,
              rarity: item.rarity,
            });
            picked = true;
            break;
        }
      }

      // Only consume the item if the monster actually picked it up. Item types
      // with no case above are left on the floor instead of being silently
      // destroyed.
      if (picked) pickedItemIds.add(item.id);
    }
  }

  if (pickedItemIds.size > 0) {
    state.entityManager.destroyByIds(pickedItemIds);
  }
}

// ========================================
// Magnetic Auto-Pickup
// ========================================

export const MAGNET_RADIUS = 72; // items within this drift toward the player
export const MAGNET_COLLECT_RADIUS = 20; // and are collected within this
export const MAGNET_PULL_PX = 7; // per tick

/**
 * Pull loose items toward nearby players and auto-collect them. Machines (e.g.
 * vending machines) are excluded. Wrap-aware on the toroidal outside world.
 */
function processMagneticPickup(state: GameState): void {
  const players = getAlivePlayers(state).filter((p) => !seated(state, p.id));
  if (players.length === 0) return;
  const wraps = state.levelKind === "outside";
  const worldW = state.mapWidth * CELL_CONFIG.w;
  const worldH = state.mapHeight * CELL_CONFIG.h;

  const collected = new Set<string>();
  for (const itm of state.entityManager.items) {
    if (itm.manualPickup || ITEM_DEFS[itm.type]?.collectible === false)
      continue;
    if (ITEM_DEFS[itm.type]?.category === "machine") continue;
    if (collected.has(itm.id)) continue;

    // Nearest player (wrapped distance on the torus).
    let best: Player | null = null;
    let bestDx = 0;
    let bestDy = 0;
    let bestDist = Infinity;
    for (const player of players) {
      const dx = wraps
        ? wrapDelta(itm.worldX, player.worldX, worldW)
        : player.worldX - itm.worldX;
      const dy = wraps
        ? wrapDelta(itm.worldY, player.worldY, worldH)
        : player.worldY - itm.worldY;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        bestDx = dx;
        bestDy = dy;
        best = player;
      }
    }
    if (!best || bestDist > MAGNET_RADIUS) continue;

    if (bestDist <= MAGNET_COLLECT_RADIUS) {
      pushEvent(state, {
        type: EventType.PICKUP_ITEM,
        data: { type: "PICKUP_ITEM", actorId: best.id, itemId: itm.id },
      });
      collected.add(itm.id);
      continue;
    }

    // Drift toward the player.
    const step = Math.min(MAGNET_PULL_PX, bestDist);
    itm.worldX += (bestDx / bestDist) * step;
    itm.worldY += (bestDy / bestDist) * step;
    if (wraps) {
      itm.worldX = ((itm.worldX % worldW) + worldW) % worldW;
      itm.worldY = ((itm.worldY % worldH) + worldH) % worldH;
    }
    itm.prevWorldX = itm.worldX;
    itm.prevWorldY = itm.worldY;
    itm.physicsBody?.setPosition(itm.worldX, itm.worldY);
  }
}

// ========================================
// Passive Creature Abilities
// ========================================

const ICKY_LUMP_REPRODUCTION_CHANCE = 0.0005;

/**
 * Passive per-tick monster behavior driven by `MONSTER_DEFS` flags:
 * - `selfHeals`: slow HP regeneration (moppet).
 * - `breeds`: independently spawns a copy in an adjacent open tile (icky lump)
 *   until the accessible area is full.
 */
export function processMonsterAbilities(state: GameState): void {
  const monsters = state.entities.filter(
    (e): e is Monster => e.kind === EntityKind.MONSTER && e.hp > 0,
  );

  // Self-healing creatures regenerate slowly.
  if (state.sim.nowTick % 20 === 0) {
    for (const m of monsters) {
      if (MONSTER_DEFS[m.type]?.flags?.selfHeals && m.hp < m.hpMax) {
        m.hp = Math.min(m.hpMax, m.hp + 1);
      }
    }
  }

  // Breeding (icky lumps).
  const breeders = monsters.filter((m) => MONSTER_DEFS[m.type]?.flags?.breeds);
  if (breeders.length === 0) return;
  for (const lump of breeders) {
    if (!RNG.chance(ICKY_LUMP_REPRODUCTION_CHANCE)) continue;

    // Try the four neighbours for an open, unoccupied tile.
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const [dx, dy] = dirs[RNG.int(dirs.length)];
    const nx = lump.gridX + dx;
    const ny = lump.gridY + dy;
    if (!state.tiles.canTraverse(lump.gridX, lump.gridY, nx, ny)) {
      continue;
    }
    if (state.worldPlane.reservations.has(state.worldPlane.indexFor(nx, ny)))
      continue;
    const occupied = isTileOccupiedByActor(state, nx, ny);
    if (occupied) continue;

    state.entityManager.spawn(
      new MonsterEntity(nx, ny, lump.type, state.depth),
    );
  }
}

// ========================================
// Hole Falls (Player + Monsters + Items)
// ========================================

function processHoleFalls(state: GameState): void {
  if (state.shouldDescend) {
    if (state.holeCreatedTiles && state.holeCreatedTiles.size > 0) {
      state.holeCreatedTiles.clear();
    }
    return;
  }

  const holeCreatedTiles = state.holeCreatedTiles;
  const holeCreated = holeCreatedTiles && holeCreatedTiles.size > 0;

  // In online play the multiplayer server owns player hole-falls (it migrates
  // the individual player between per-depth worlds), so skip them here to avoid
  // warping the whole party and double-applying fall damage. Monsters still fall.
  const online = state.multiplayer?.mode === "online";

  const players = getAlivePlayers(state).filter((p) => !seated(state, p.id));
  if (!online) {
    for (const player of players) {
      const playerTileIndex = idxFor(
        player.gridX,
        player.gridY,
        state.mapWidth,
      );
      if (
        holeCreatedTiles?.has(playerTileIndex) ||
        state.tiles.getTile(player.gridX, player.gridY) === TileType.HOLE
      ) {
        triggerPlayerFall(state, player);
        break;
      }
    }
  }

  const monsters = state.entities.filter(
    (e): e is Monster => e.kind === EntityKind.MONSTER && e.hp > 0,
  );

  for (const monster of monsters) {
    if (monster.type === MonsterType.TRI_CORNE) continue;
    const monsterTileIndex = idxFor(
      monster.gridX,
      monster.gridY,
      state.mapWidth,
    );

    if (holeCreated && holeCreatedTiles?.has(monsterTileIndex)) {
      triggerMonsterFall(state, monster);
      continue;
    }

    const tile = state.tiles.getTile(monster.gridX, monster.gridY);
    if (tile !== TileType.HOLE) continue;

    const movedOntoHole =
      Math.floor(monster.prevWorldX / CELL_CONFIG.w) !== monster.gridX ||
      Math.floor(monster.prevWorldY / CELL_CONFIG.h) !== monster.gridY;

    if (movedOntoHole && RNG.chance(0.5)) {
      triggerMonsterFall(state, monster);
    }
  }

  // Loose items resting on a hole fall through to the level below. Offline, the
  // Game harvests `itemsFellThrough` after the tick and deposits them on the next
  // depth. (Online's per-depth worlds don't share state, so items just drop.)
  const offline = state.multiplayer?.mode !== "online";
  const fallenItemIds = new Set<string>();
  for (const item of state.entityManager.items) {
    const tile = state.tiles.getTile(item.gridX, item.gridY);
    if (tile !== TileType.HOLE) continue;
    fallenItemIds.add(item.id);
    if (offline) {
      if (!state.itemsFellThrough) state.itemsFellThrough = [];
      state.itemsFellThrough.push({
        type: item.type,
        amount: item.amount,
        heal: item.heal,
        rarity: item.rarity,
      });
    }
  }
  if (fallenItemIds.size > 0) {
    state.entityManager.destroyByIds(fallenItemIds);
  }

  if (holeCreatedTiles && holeCreatedTiles.size > 0) {
    holeCreatedTiles.clear();
  }
}

function triggerPlayerFall(state: GameState, player: Player): void {
  state.descendTarget = [player.gridX, player.gridY];
  state.shouldDescend = true;
  state.pendingSounds.push({
    effect: SoundEffect.FALL_DOWN,
    worldX: player.worldX,
    worldY: player.worldY,
  });

  emitPlayerAlert(state, "You fall through the floor!", {
    audiencePlayerIds: [player.id],
  });
}

function triggerMonsterFall(state: GameState, monster: Monster): void {
  pushEvent(state, {
    type: EventType.DAMAGE,
    data: {
      type: "DAMAGE",
      targetId: monster.id,
      amount: HOLE_FALL_DAMAGE,
    },
  });

  state.entityManager.destroy(monster.id);
}

/**
 * Order commands so a tick resolves identically on every client and replay.
 *
 * Highest `priority` first, then `actorId`, then `id` — the last two are not
 * cosmetic tie-breaks. Commands arrive in map-iteration and entity order, so
 * without a total order two peers can resolve the same tick in different
 * sequences and consume the shared RNG differently.
 */
export function sortCommandsDeterministically(commands: Command[]): void {
  commands.sort((a, b) => {
    if (a.priority !== b.priority) return b.priority - a.priority;
    if (a.actorId !== b.actorId) return a.actorId.localeCompare(b.actorId);
    return a.id.localeCompare(b.id);
  });
}
