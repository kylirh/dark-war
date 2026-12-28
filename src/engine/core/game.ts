import { carSurface, overlapsCar } from "../systems/vehicle-motion";
import { recoverCar, syncRiders } from "../systems/vehicle-seats";
import { VehicleEntity, TAURUS_ID, taurus } from "../entities/vehicle-entity";
import {
  createFlightDestination,
  flightDockFor,
} from "./flight-destination-worlds";
import {
  BADDLAR_TERMINAL,
  createSpaceportTerminal,
  SPACEPORT_ENTRANCE,
} from "./spaceport-world";
import { startPilot } from "../flight/pilot-progress";
import { stairBoundaryFor, prepareFallLanding } from "./vertical-layout";
import { applyFallLandingDamage } from "../systems/simulation/falling";
import { holeDestinationFor, resolveWorldLanding } from "./world-transition";
import { isDebug } from "../utils/debug";

import {
  GameState,
  SimulationState,
  EntityKind,
  Entity,
  Monster,
  Player,
  MonsterType,
  Item,
  ItemType,
  TileType,
  SerializedState,
  ConversationView,
  MAP_WIDTH,
  MAP_HEIGHT,
  CELL_CONFIG,
  CarriedItem,
  MultiplayerMode,
  WallSet,
  LevelKind,
  SignPlacement,
  Memorial,
  SignView,
} from "../types";
import {
  createOutsideLevel,
  OUTSIDE_CAVE_MOUTH,
  spawnSurfaceTriCornes,
} from "./outside-level";
import { EntityManager } from "./entity-manager";
import { TileSource } from "./tile-source";
import { deepCloneSerializable } from "../utils/deep-clone";
import { RelationshipGraph } from "./relationship-graph";
import {
  buildConversationView,
  endConversation,
  serializeSocialFactsFor,
  loadSocialFacts,
} from "../systems/simulation/conversation";
import { generateDungeon } from "./dungeon-generator";
import { PlayerEntity } from "../entities/player-entity";
import { MonsterEntity } from "../entities/monster-entity";
import { MONSTER_DEFS } from "../content/monster-defs";
import { areaThemeFor, type AreaThemeDef } from "../content/area-theme-defs";
import { DUNGEON_WEAPON_DENSITIES } from "../content/weapon-upgrades";
import {
  isRankedItem,
  normalizeRarity,
  transferEquipment,
} from "../utils/equipment";
import { getWeaponForSlot } from "../utils/inventory";
import { ItemEntity } from "../entities/item-entity";
import { ExplosiveEntity } from "../entities/explosive-entity";
import { BulletEntity } from "../entities/bullet-entity";
import { RNG, RandomNumberGenerator } from "../utils/rng";
import { dist, setPositionFromGrid, setTileFor } from "../utils/helpers";
import { publishStoryMessage } from "../utils/story";
import { computeFOV, computeFOVFrom } from "../systems/fov";
import { isTileOccupiedByActor } from "../systems/simulation/sim-helpers";
import { GameEntity } from "../entities/game-entity";
import { SoundEffect } from "../content/sound-effects";
import { dropPlayerInventoryOnDeath } from "../utils/player-respawn";
import { recordMemorial } from "../systems/simulation/memorials";
import { WorldPlane } from "./world-plane";
import {
  createProgressionPortals,
  depthForWorldAddress,
  portalAt,
  WorldPortal,
  WorldPortalDestination,
  WorldAddress,
  worldAddressForDepth,
  worldAddressKey,
} from "./world-space";
import { createWorldClock, WorldClock } from "./world-clock";
import { createAreaLevel } from "./area-levels";
import { areaLevelFor, PARK_GROTTO_ADDRESS, planeBelow } from "./area-regions";
import {
  createParkGrotto,
  createWorkshopInterior,
  WORKSHOP_INTERIOR_ADDRESS,
} from "./world-space-content";
import {
  createWorldPlaneFromTiles,
  deserializeWorldPlane,
  serializeWorldPlane,
} from "./world-semantics";
import { validateSigns } from "./signs";
import { cloneMemorials, validateMemorials } from "./memorials";
import {
  applyTerrainPrototypeElevationEdit,
  createTerrainPrototypePlane,
  setTerrainPrototypeTransitionMode,
  TerrainPrototypeEditResult,
  TerrainPrototypeTransitionMode,
} from "../systems/terrain/terrain-prototype";

const EXPLORATION_COMPLETION_THRESHOLD = 0.9;
const MIN_COMPLETION_REACHABLE_TILES = 50;
// Bounded dungeon levels — large, generated in full up front.
const DUNGEON_WIDTH = 128;
const DUNGEON_HEIGHT = 96;
/** One emergency medkit every third offline dungeon level (1, 4, 7, ...). */
const OFFLINE_MEDKIT_LEVEL_INTERVAL = 3;
/** Multiplayer keeps one medkit per generated dungeon plane available. */
const ONLINE_MEDKITS_PER_DUNGEON_LEVEL = 1;

interface LevelSnapshot {
  depth: number;
  worldSpaceId: string;
  worldPlaneId: string;
  levelKind: LevelKind;
  mapWidth: number;
  mapHeight: number;
  floorVariant: number;
  wallSet: WallSet;
  explored: Set<number>;
  exploredByPlayer: Map<string, Set<number>>;
  entities: Entity[];
  stairsDown: [number, number];
  stairsUp: [number, number] | null;
  enhancedVision: boolean;
  worldPlane: WorldPlane;
  portals: WorldPortal[];
  signs: SignPlacement[];
  memorials: Memorial[];
  consumedSpawnMarkers: Set<string>;
}

/**
 * Remove the tile at `index` from a free-tile pool in O(1).
 *
 * Swaps the last element into the hole and pops, rather than splicing. The
 * pool is only ever sampled uniformly at random, so the reordering is
 * unobservable, while splice shifts every following element - O(n) per spawn
 * against a pool that holds one entry per walkable tile on the level.
 */
function removeFreeTileAt(pool: [number, number][], index: number): void {
  pool[index] = pool[pool.length - 1];
  pool.pop();
}

/** Story line for arriving on a MegaCorp floor. New themes introduce themselves. */
function arrivalMessage(depth: number): string {
  const theme = areaThemeFor("megacorp", depth);
  const message = `You descend into level ${depth}.`;
  return theme.arrival && depth === theme.minLevel
    ? `${message} ${theme.arrival}`
    : message;
}

/** Story line for walking or falling into a plane. */
function entryMessage(address: WorldAddress, depth: number): string {
  if (address.spaceId === WORKSHOP_INTERIOR_ADDRESS.spaceId)
    return "You enter the park workshop — part greenhouse, part community repair shop.";
  const area = areaLevelFor(address);
  if (area) {
    const theme = areaThemeFor(area.region, area.level);
    const message = `You reach ${area.name}.`;
    return theme.arrival && area.level === theme.minLevel
      ? `${message} ${theme.arrival}`
      : message;
  }
  if (address.spaceId === PARK_GROTTO_ADDRESS.spaceId)
    return "You enter the cool shelter of the park grotto.";
  return depth === 1
    ? "You enter the Megacorp research facility."
    : arrivalMessage(depth);
}

/** Story line for heading back toward the surface. */
function returnMessage(address: WorldAddress, depth: number): string {
  const area = areaLevelFor(address);
  if (area) return `You climb back to ${area.name}.`;
  if (address.spaceId === PARK_GROTTO_ADDRESS.spaceId)
    return "You climb back up to the park grotto.";
  if (address.spaceId === "xennon")
    return "You step back out under Xennon's black sky.";
  return depth === 0
    ? "You step back out into the abandoned city."
    : `You ascend to level ${depth}.`;
}

/**
 * Main state manager
 * Orchestrates all systems and manages state
 */
export class Game {
  private readonly accessibilityCache = new Map<
    string,
    {
      plane: WorldPlane;
      revision: number;
      reachable: Set<number>;
    }
  >();
  private state: GameState;
  private isDead = false;
  private levels = new Map<string, LevelSnapshot>();
  private multiplayerMode: MultiplayerMode;
  private localPlayerId?: string;
  private worldSeed: number;
  /** Owned here offline. A multiplayer room passes one clock to every plane. */
  private readonly clock: WorldClock;
  private readonly ownsClock: boolean;
  /** The last sign view received by an online client. */
  private lastSignView?: SignView;
  /** Items that fell through holes, by the address of the plane below. */
  private pendingDrops = new Map<string, CarriedItem[]>();

  /** Supply a shared world seed for deterministic generation across server planes. */
  constructor(options?: {
    mode?: MultiplayerMode;
    localPlayerId?: string;
    worldSeed?: number;
    clock?: WorldClock;
  }) {
    this.ownsClock = options?.clock === undefined;
    this.clock = options?.clock ?? createWorldClock();
    this.worldSeed = options?.worldSeed ?? RNG.int(0x40000000);
    this.multiplayerMode = options?.mode ?? "offline";
    this.localPlayerId = options?.localPlayerId;
    this.state = this.createInitialState();
  }

  /**
   * Fresh simulation state for a level that is starting from scratch.
   * `deserialize` reuses this for the run-local fields a save does not carry.
   */
  private createBaseSim(): SimulationState {
    return {
      nowTick: 0,
      mode: "REALTIME",
      timeScale: 0.85,
      targetTimeScale: 0.85,
      accumulatorMs: 0,
      lastFrameMs: performance.now(),
      pauseReasons: new Set<string>(),
    };
  }

  /**
   * The `GameState` fields that are identical for every freshly built level.
   * The return type names them explicitly, so a caller still has to supply
   * every remaining field of `GameState` itself.
   */
  private createBaseState(
    localPlayerId: string,
  ): Pick<
    GameState,
    | "story"
    | "options"
    | "effects"
    | "multiplayer"
    | "sim"
    | "clock"
    | "commandsByTick"
    | "eventQueue"
    | "shouldDescend"
    | "shouldAscend"
    | "descendTarget"
    | "changedTiles"
    | "holeCreatedTiles"
    | "pendingSounds"
    | "pendingAlerts"
    | "pendingCallouts"
  > {
    return {
      story: [],
      options: { fov: true, godMode: false },
      effects: [],
      multiplayer: {
        mode: this.multiplayerMode,
        localPlayerId,
      },
      sim: this.createBaseSim(),
      clock: this.clock,
      commandsByTick: new Map(),
      eventQueue: [],
      shouldDescend: false,
      shouldAscend: false,
      descendTarget: undefined,
      changedTiles: new Set<number>(),
      holeCreatedTiles: new Set<number>(),
      pendingSounds: [],
      pendingAlerts: [],
      pendingCallouts: [],
    };
  }

  /**
   * Create initial game state
   */
  private createInitialState(): GameState {
    const player = new PlayerEntity(0, 0);
    const localPlayerId = this.localPlayerId ?? player.id;
    this.localPlayerId = localPlayerId;
    const explored = new Set<number>();
    const visibilityByPlayer = new Map<string, Set<number>>([
      [localPlayerId, new Set<number>()],
    ]);
    const exploredByPlayer = new Map<string, Set<number>>([
      [localPlayerId, explored],
    ]);

    const entities: Entity[] = [];
    const initialMap: TileType[] = new Array(MAP_WIDTH * MAP_HEIGHT).fill(
      TileType.WALL,
    );
    const worldPlane = createWorldPlaneFromTiles(
      initialMap,
      MAP_WIDTH,
      MAP_HEIGHT,
    );
    const initialAddress = worldAddressForDepth(0);

    return {
      depth: 0,
      simulationSeed: this.worldSeed,
      worldSpaceId: initialAddress.spaceId,
      worldPlaneId: initialAddress.planeId,
      levelKind: "outside",
      mapWidth: MAP_WIDTH,
      mapHeight: MAP_HEIGHT,
      floorVariant: 0,
      wallSet: "concrete",
      mapDirty: false,
      tiles: worldPlane,
      worldPlane,
      portals: createProgressionPortals(initialAddress, 0, [0, 0], null),
      signs: [],
      memorials: [],
      activeSignViews: new Map(),
      consumedSpawnMarkers: new Set(),
      visible: new Set(),
      explored,
      accessible: new Set(),
      enhancedVision: false,
      visibilityByPlayer,
      exploredByPlayer,
      entities,
      entityManager: new EntityManager(entities),
      relationships: new RelationshipGraph(),
      conversations: new Map(),
      playerSocialFacts: new Map(),
      players: [player],
      player,
      stairsDown: [0, 0],
      stairsUp: null,
      playerStart: [player.gridX, player.gridY],
      ...this.createBaseState(localPlayerId),
    };
  }

  /**
   * Initialize a new game or level
   */
  public reset(depth: number = 0): void {
    if (isDebug()) console.time("reset: total");
    this.lastConversationView = undefined;
    this.lastSignView = undefined;
    this.isDead = false;
    this.levels = new Map();
    if (this.ownsClock) Object.assign(this.clock, createWorldClock());
    const outside = depth === 0 ? createOutsideLevel() : null;
    const dungeonLevel = outside ? null : this.createDungeonLevel(depth);
    const dungeon = outside ?? dungeonLevel!;

    const player = new PlayerEntity(dungeon.start[0], dungeon.start[1]);
    if (depth === 0) player.equipGardeningKit();
    if (depth === 0 && this.multiplayerMode === "offline") startPilot(player);
    const localPlayerId = player.id;
    this.localPlayerId = localPlayerId;
    const explored = new Set<number>();
    const visibilityByPlayer = new Map<string, Set<number>>([
      [localPlayerId, new Set<number>()],
    ]);
    const exploredByPlayer = new Map<string, Set<number>>([
      [localPlayerId, explored],
    ]);

    const entities: Entity[] = [];
    const address = worldAddressForDepth(depth);

    this.state = {
      depth,
      simulationSeed: this.worldSeed,
      worldSpaceId: address.spaceId,
      worldPlaneId: address.planeId,
      levelKind: depth === 0 ? "outside" : "dungeon",
      mapWidth: dungeon.width,
      mapHeight: dungeon.height,
      floorVariant: dungeon.floorVariant,
      wallSet: dungeon.wallSet,
      mapDirty: false,
      tiles: outside?.worldPlane ?? dungeonLevel!.worldPlane,
      worldPlane: outside?.worldPlane ?? dungeonLevel!.worldPlane,
      portals: this.createPortalsForGeneratedLevel(
        address,
        depth,
        dungeon.stairsDown,
        dungeonLevel ? dungeonLevel.stairsUp : null,
        outside?.workshopDoor ?? null,
      ),
      signs:
        outside?.signs ??
        (depth <= 5
          ? this.facilityCacheSigns(dungeon.worldPlane, dungeon.start, depth)
          : []),
      memorials: [],
      activeSignViews: new Map(),
      consumedSpawnMarkers: outside?.consumedSpawnMarkers ?? new Set(),
      visible: new Set(),
      explored,
      accessible: new Set(),
      enhancedVision: false,
      visibilityByPlayer,
      exploredByPlayer,
      entities,
      entityManager: new EntityManager(entities),
      relationships: new RelationshipGraph(),
      conversations: new Map(),
      playerSocialFacts: new Map(),
      players: [player],
      player,
      stairsDown: dungeon.stairsDown,
      stairsUp: dungeonLevel ? dungeonLevel.stairsUp : null,
      playerStart: [dungeon.start[0], dungeon.start[1]],
      ...this.createBaseState(localPlayerId),
    };

    // Add player to entities
    this.state.entityManager.spawn(this.state.player);

    if (outside) {
      validateSigns(
        this.state.signs,
        this.state.mapWidth,
        this.state.mapHeight,
      );
      // The CTDM and Matter Manipulator are no longer world items — the workshop
      // builder hands them over in conversation — so nothing to filter here.
      this.state.entityManager.spawnAll(outside.entities);
      this.updateFOV();
      if (isDebug()) console.timeEnd("reset: total");
      return;
    }

    // Themed floors always use the full depth-aware tables. Online rooms build
    // every plane through reset, so they get the same residents and salvage.
    if (areaThemeFor("megacorp", depth).id !== "offices") {
      this.state.entityManager.spawnAll(
        this.spawnLevelEntities(dungeon.worldPlane, dungeon.start, depth),
      );
      this.addStory(arrivalMessage(depth));
      this.updateFOV();
      if (isDebug()) console.timeEnd("reset: total");
      return;
    }

    // Get free tiles once, upfront (optimized for performance)
    const freeTiles = this.getFreeTilesOptimized(dungeon.worldPlane);
    const floorTiles = freeTiles.length;

    // Spawn monsters
    let ratCount = 0;
    let mutantCount = 0;
    for (let i = 0; i < 30 && freeTiles.length > 0; i++) {
      const tileIndex = RNG.int(freeTiles.length);
      const [x, y] = freeTiles[tileIndex];

      if (dist([x, y], dungeon.start) > 8) {
        const roll = RNG.int(10);
        if (roll < 3) {
          this.state.entityManager.spawn(
            new MonsterEntity(x, y, MonsterType.RAT, depth),
          );
          ratCount++;
        } else if (roll < 5) {
          this.state.entityManager.spawn(
            new MonsterEntity(x, y, MonsterType.SKULKER, depth),
          );
        } else {
          this.state.entityManager.spawn(
            new MonsterEntity(x, y, MonsterType.MUTANT, depth),
          );
          mutantCount++;
        }
        removeFreeTileAt(freeTiles, tileIndex);
      }
    }
    if (isDebug())
      console.log(`Spawned ${ratCount} rats, ${mutantCount} mutants`);

    const spawnItems = (count: number, type: ItemType): void => {
      for (let i = 0; i < count && freeTiles.length > 0; i++) {
        const tileIndex = RNG.int(freeTiles.length);
        const [x, y] = freeTiles[tileIndex];
        this.state.entityManager.spawn(new ItemEntity(x, y, type));
        removeFreeTileAt(freeTiles, tileIndex);
      }
    };

    // Spawn items
    spawnItems(10, ItemType.AMMO);
    spawnItems(this.medkitSpawnCount(depth), ItemType.MEDKIT);
    spawnItems(3, ItemType.KEYCARD);
    spawnItems(4, ItemType.GRENADE);
    spawnItems(3, ItemType.LAND_MINE);
    spawnItems(2 + Math.floor(depth / 4), ItemType.POWERCELL);
    spawnItems(1, ItemType.PICKAXE);
    for (const [type, tilesPerDrop] of DUNGEON_WEAPON_DENSITIES) {
      spawnItems(Math.max(1, Math.round(floorTiles / tilesPerDrop)), type);
    }

    this.addStory(arrivalMessage(depth));

    this.updateFOV();
    if (isDebug()) console.timeEnd("reset: total");
  }

  /**
   * Replace the current level with the deterministic Milestone 1 terrain slice.
   * The compositional layers drive presentation while the generated scalar map
   * temporarily supplies collision to today's physics and pathfinding systems.
   */
  public loadTerrainPrototype(): void {
    const prototype = createTerrainPrototypePlane();
    const player = this.state.player;

    this.state.depth = 0;
    this.state.worldSpaceId = "development";
    this.state.worldPlaneId = "terrain-laboratory";
    this.state.levelKind = "dungeon";
    this.state.mapWidth = prototype.width;
    this.state.mapHeight = prototype.height;
    this.state.floorVariant = 0;
    this.state.wallSet = "wood";
    this.state.tiles = prototype.world;
    this.state.worldPlane = prototype.world;
    this.state.portals = [];
    this.state.signs = [];
    this.state.memorials = [];
    this.state.activeSignViews.clear();
    this.lastSignView = undefined;
    this.state.terrainPrototype = prototype;
    this.state.stairsDown = [31, 8];
    this.state.stairsUp = null;
    this.state.playerStart = [prototype.start[0], prototype.start[1]];
    this.state.options.fov = false;
    this.state.mapDirty = true;
    this.state.changedTiles = new Set();
    this.state.entityManager.replaceAll([player]);
    this.state.players = [player];
    setPositionFromGrid(player, prototype.start[0], prototype.start[1]);

    this.state.visible.clear();
    this.state.explored.clear();
    this.state.accessible.clear();
    this.updateFOV();
  }

  /** Edit prototype elevation and expose its bounded visual/physics footprint. */
  public editTerrainPrototypeElevation(
    x: number,
    y: number,
    delta: number,
  ): TerrainPrototypeEditResult | null {
    const prototype = this.state.terrainPrototype;
    if (!prototype) return null;

    const result = applyTerrainPrototypeElevationEdit(prototype, x, y, delta);
    if (!result) return null;
    for (const index of result.dirtyCellIndices) {
      this.state.changedTiles?.add(index);
    }
    return result;
  }

  /** Toggle the two candidate shoreline resolvers in the fixed test scene. */
  public toggleTerrainPrototypeTransitionMode(): TerrainPrototypeTransitionMode | null {
    const prototype = this.state.terrainPrototype;
    if (!prototype) return null;
    const nextMode =
      prototype.transitionMode === TerrainPrototypeTransitionMode.BLOB_47
        ? TerrainPrototypeTransitionMode.DUAL_GRID
        : TerrainPrototypeTransitionMode.BLOB_47;
    setTerrainPrototypeTransitionMode(prototype, nextMode);
    return nextMode;
  }

  /**
   * Get all walkable tiles (optimized - doesn't check entities)
   */
  private getFreeTilesOptimized(source: TileSource): [number, number][] {
    const tiles: [number, number][] = [];
    for (let y = 1; y < source.height - 1; y++) {
      for (let x = 1; x < source.width - 1; x++) {
        if (source.passable(x, y)) {
          tiles.push([x, y]);
        }
      }
    }
    return tiles;
  }

  /** Open floor to scatter things on. Sunken prefab floors cannot be reached. */
  private getLevelGroundTiles(source: WorldPlane): [number, number][] {
    return this.getFreeTilesOptimized(source).filter(
      ([x, y]) => source.layers.elevation[source.indexFor(x, y)] === 0,
    );
  }

  /**
   * Balance medkit availability by game mode. Offline placement still uses
   * the seeded level-generation RNG, so a given generation seed produces the
   * same rare pickup locations. Online planes keep one source available so a
   * shared group is not permanently punished by a single player taking it.
   */
  private medkitSpawnCount(depth: number): number {
    if (depth <= 0) return 0;
    if (this.multiplayerMode === "online") {
      return ONLINE_MEDKITS_PER_DUNGEON_LEVEL;
    }
    return depth % OFFLINE_MEDKIT_LEVEL_INTERVAL === 1 ? 1 : 0;
  }

  public addStory(message: string): void {
    publishStoryMessage(this.state, message);
  }

  /**
   * Update field of view
   */
  public updateFOV(): void {
    const playerId = this.state.multiplayer.localPlayerId;
    this.updateFOVForPlayer(playerId);
  }

  public updateFOVForPlayer(playerId: string): void {
    const player = this.getPlayerById(playerId);
    if (!player) return;

    let explored = this.state.exploredByPlayer.get(playerId);
    if (!explored) {
      explored = new Set<number>();
      this.state.exploredByPlayer.set(playerId, explored);
    }

    const isLocalPlayer = playerId === this.state.multiplayer.localPlayerId;
    const playerIndex =
      player.gridX + player.gridY * this.state.worldPlane.width;
    const cachedAccessibility = this.accessibilityCache.get(playerId);
    const accessible =
      cachedAccessibility?.plane === this.state.worldPlane &&
      cachedAccessibility.revision === this.state.worldPlane.semanticRevision &&
      cachedAccessibility.reachable.has(playerIndex)
        ? cachedAccessibility.reachable
        : this.computeReachablePassableTiles(player.gridX, player.gridY);
    this.accessibilityCache.set(playerId, {
      plane: this.state.worldPlane,
      revision: this.state.worldPlane.semanticRevision,
      reachable: accessible,
    });
    const wraps = this.state.levelKind === "outside";
    let visible = computeFOV(this.state.tiles, player, explored, wraps);

    if (this.checkExplorationCompletion(explored, accessible)) {
      explored = this.completeLevelExploration(player);
      visible = computeFOV(this.state.tiles, player, explored, wraps);
    }

    this.state.visibilityByPlayer.set(playerId, visible);

    if (isLocalPlayer) {
      this.state.visible = visible;
      this.state.explored = explored;
      this.state.accessible = accessible;
    }
  }

  /** Snapshot a live pilot without retaining a collider or mutable state references. */
  public serializePilot(player: Player): Player {
    return this.stripRuntimeEntityState(player) as Player;
  }

  /** Attach the ground actor saved by the room checkpoint. */
  public resumeNetworkPlayer(saved: Player): void {
    const position = this.getGridPositionFromSerialized(saved);
    const [player] = this.hydratePlayers([saved], this.state.depth);
    this.attachExistingPlayer(player, position);
  }

  public addNetworkPlayer(playerId: string): Player {
    const existingPlayer = this.getPlayerById(playerId);
    if (existingPlayer) {
      if (!this.state.exploredByPlayer.has(playerId)) {
        this.state.exploredByPlayer.set(playerId, new Set<number>());
      }
      if (!this.state.visibilityByPlayer.has(playerId)) {
        this.state.visibilityByPlayer.set(playerId, new Set<number>());
      }
      return existingPlayer;
    }

    // Spawn at the level's entry tile — the same place single-player starts —
    // so multiplayer placement matches single-player.
    const reference: [number, number] = [
      this.state.playerStart[0],
      this.state.playerStart[1],
    ];
    const [spawnX, spawnY] = this.findSpawnTile(reference);

    const player = new PlayerEntity(spawnX, spawnY);
    if (this.state.depth === 0) {
      player.equipGardeningKit();
      startPilot(player);
    }
    player.id = playerId;
    player.nextActTick = this.state.sim.nowTick;

    this.state.players.push(player);
    this.state.entityManager.spawn(player);
    this.state.exploredByPlayer.set(playerId, new Set<number>());
    this.state.visibilityByPlayer.set(playerId, new Set<number>());

    this.updateFOVForPlayer(playerId);
    return player;
  }

  /**
   * Detach an existing player entity from this world without destroying it, so
   * it can be re-attached to another world (level) with its stats intact.
   * Used by the multiplayer server to move a player between per-depth worlds.
   */
  public detachPlayer(playerId: string): Player | null {
    const player = this.getPlayerById(playerId);
    if (!player) return null;
    player.resting = false;
    player.restNextHealTick = undefined;
    player.velocityX = 0;
    player.velocityY = 0;
    this.state.players = this.state.players.filter((p) => p.id !== playerId);
    this.state.entityManager.destroy(playerId);
    // Discard queued drag edits before a plane goes to sleep.
    for (const [tick, commands] of this.state.commandsByTick) {
      this.state.commandsByTick.set(
        tick,
        commands.filter((c) => c.actorId !== playerId),
      );
    }
    endConversation(this.state, playerId);
    this.state.activeSignViews.delete(playerId);
    this.accessibilityCache.delete(playerId);
    // Durable discovery and social facts stay on the sleeping plane for return visits.
    this.state.visibilityByPlayer.delete(playerId);
    if (this.state.player?.id === playerId) {
      this.state.player = this.state.players[0] ?? this.state.player;
    }
    return player;
  }

  /**
   * Attach a pre-existing player entity (carried over from another world) at a
   * grid position, restoring this player's exploration on this level and giving it a new body.
   * Exact landings preserve validated fall coordinates, including open shafts.
   */
  public attachExistingPlayer(
    player: Player,
    position: [number, number],
    exactLanding: boolean = false,
  ): void {
    const [spawnX, spawnY] = exactLanding
      ? position
      : this.findSpawnTile(position);
    setPositionFromGrid(player, spawnX, spawnY);
    player.resting = false;
    player.restNextHealTick = undefined;
    player.velocityX = 0;
    player.velocityY = 0;
    player.nextActTick = this.state.sim.nowTick;
    player.physicsBody = undefined;
    this.state.players.push(player);
    this.state.entityManager.spawn(player);
    if (!this.state.exploredByPlayer.has(player.id)) {
      this.state.exploredByPlayer.set(player.id, new Set<number>());
    }
    this.state.visibilityByPlayer.set(player.id, new Set<number>());
    this.updateFOVForPlayer(player.id);
  }

  public removeNetworkPlayer(playerId: string): void {
    const removedPlayer = this.getPlayerById(playerId);
    if (!removedPlayer) return;

    this.state.players = this.state.players.filter(
      (player) => player.id !== playerId,
    );
    this.state.entityManager.destroy(playerId);
    this.state.activeSignViews.delete(playerId);
    this.state.exploredByPlayer.delete(playerId);
    this.state.visibilityByPlayer.delete(playerId);

    const fallbackPlayer = this.state.players[0];

    if (this.state.player.id === playerId) {
      this.state.player = fallbackPlayer ?? removedPlayer;
    }

    if (this.state.multiplayer.localPlayerId === playerId) {
      this.state.multiplayer.localPlayerId =
        fallbackPlayer?.id ?? removedPlayer.id;
      this.localPlayerId = this.state.multiplayer.localPlayerId;
      this.syncLocalExploredState();
    }
  }

  /** Last conversation view received over the network (online rendering). */
  private lastConversationView?: ConversationView;

  /** Return the local player's currently open contextual sign, if any. */
  public getSignView(): SignView | undefined {
    if (this.state.multiplayer.mode === "online") {
      return this.lastSignView;
    }
    return this.state.activeSignViews.get(this.state.multiplayer.localPlayerId);
  }

  /** Close a sign reader locally or clear one player's server-side view. */
  public clearSignView(playerId = this.state.multiplayer.localPlayerId): void {
    this.state.activeSignViews.delete(playerId);
    if (playerId === this.state.multiplayer.localPlayerId) {
      this.lastSignView = undefined;
    }
  }

  /** The local player's active conversation view, or undefined if none. */
  public getConversationView(): ConversationView | undefined {
    if (this.state.multiplayer.mode === "online") {
      return this.lastConversationView;
    }
    return buildConversationView(
      this.state,
      this.state.multiplayer.localPlayerId,
    );
  }

  public serializeForPlayer(playerId: string): SerializedState {
    const state = this.serialize();
    const player = this.getPlayerById(playerId);
    if (player) {
      state.player = this.stripRuntimeEntityState(player) as Player;
    }
    const explored = this.state.exploredByPlayer.get(playerId);
    if (explored) {
      state.explored = Array.from(explored);
    }
    state.multiplayer = {
      mode: this.state.multiplayer.mode,
      localPlayerId: playerId,
    };
    // Per-player private social state: this player's conversation view,
    // narrative facts, and relationship edges only — never another player's.
    state.conversation = buildConversationView(this.state, playerId);
    state.activeSign = this.state.activeSignViews.get(playerId);
    state.socialFacts = serializeSocialFactsFor(this.state, playerId);
    state.relationships = state.relationships.filter(
      (edge) => edge.source === playerId || edge.target === playerId,
    );
    // Drop this player's own shoot sound — their client predicts it locally on
    // fire, so echoing it back would double up the audio.
    state.sounds = this.state.pendingSounds
      .filter(
        (s) =>
          !(
            (s.effect === SoundEffect.SHOOT ||
              s.effect === SoundEffect.LASER_SHOOT_1 ||
              s.effect === SoundEffect.LASER_SHOOT_2 ||
              s.effect === SoundEffect.LASER_SHOOT_3 ||
              s.effect === SoundEffect.LASER_SHOOT_4 ||
              s.effect === SoundEffect.SMG_SHOOT_1 ||
              s.effect === SoundEffect.SMG_SHOOT_2 ||
              s.effect === SoundEffect.SHOTGUN_BLAST_1 ||
              s.effect === SoundEffect.SHOTGUN_BLAST_2 ||
              s.effect === SoundEffect.SHOTGUN_BLAST_3) &&
            s.sourceId === playerId
          ),
      )
      .map(({ sourceId: _sourceId, ...sound }) => sound);
    state.callouts = this.state.pendingCallouts.filter(
      (callout) =>
        !callout.audiencePlayerIds ||
        callout.audiencePlayerIds.includes(playerId),
    );
    state.alerts = this.state.pendingAlerts.filter(
      (alert) =>
        !alert.audiencePlayerIds || alert.audiencePlayerIds.includes(playerId),
    );
    return state;
  }

  /**
   * Toggle FOV option
   */
  public toggleFOV(): void {
    this.state.options.fov = !this.state.options.fov;
    // When toggling, recompute FOV to update visibility
    this.updateFOV();
  }

  /**
   * Toggle God Mode for debugging.
   */
  public toggleGodMode(): void {
    this.state.options.godMode = !this.state.options.godMode;
  }

  /**
   * Resume from a specific pause reason (e.g., NPC dialog, death screen)
   * When all pause reasons are cleared, game unpauses automatically
   */
  public resumeFromPause(reason: string): void {
    this.state.sim.pauseReasons.delete(reason);
    if (this.state.sim.pauseReasons.size === 0) {
      this.state.sim.targetTimeScale = 1.0;
    }
  }

  private saveCurrentLevelSnapshot(): void {
    const currentDepth = this.state.depth;
    const snapshot: LevelSnapshot = {
      depth: currentDepth,
      worldSpaceId: this.state.worldSpaceId,
      worldPlaneId: this.state.worldPlaneId,
      levelKind: this.state.levelKind,
      mapWidth: this.state.mapWidth,
      mapHeight: this.state.mapHeight,
      floorVariant: this.state.floorVariant,
      wallSet: this.state.wallSet,
      explored: new Set(this.state.explored),
      exploredByPlayer: this.cloneExploredByPlayerMap(
        this.state.exploredByPlayer,
      ),
      entities: this.state.entities.filter(
        (entity) => entity.kind !== EntityKind.PLAYER,
      ),
      stairsDown: this.state.stairsDown,
      stairsUp: this.state.stairsUp,
      enhancedVision: this.state.enhancedVision,
      worldPlane: this.state.worldPlane,
      portals: this.state.portals.map((portal) => ({
        ...portal,
        source: { ...portal.source },
        destination: { ...portal.destination },
      })),
      signs: this.state.signs.map((sign) => ({ ...sign })),
      memorials: cloneMemorials(this.state.memorials),
      consumedSpawnMarkers: new Set(this.state.consumedSpawnMarkers),
    };
    this.levels.set(
      worldAddressKey({
        spaceId: snapshot.worldSpaceId,
        planeId: snapshot.worldPlaneId,
      }),
      snapshot,
    );
  }

  /**
   * Rebuild the canonical tile accessor after the backing map array or its
   * dimensions are swapped during level transitions.
   */
  private refreshTileSource(): void {
    this.state.tiles = this.state.worldPlane;
  }

  private applyLevelSnapshot(
    snapshot: LevelSnapshot,
    playerEntry: [number, number],
  ): void {
    this.state.depth = snapshot.depth;
    this.state.playerStart = [playerEntry[0], playerEntry[1]];
    this.state.worldSpaceId = snapshot.worldSpaceId;
    this.state.worldPlaneId = snapshot.worldPlaneId;
    this.state.levelKind = snapshot.levelKind;
    this.state.mapWidth = snapshot.mapWidth;
    this.state.mapHeight = snapshot.mapHeight;
    this.state.floorVariant = snapshot.floorVariant;
    this.state.wallSet = snapshot.wallSet;
    this.state.worldPlane = snapshot.worldPlane;
    this.state.portals = snapshot.portals.map((portal) => ({
      ...portal,
      source: { ...portal.source },
      destination: { ...portal.destination },
    }));
    validateSigns(snapshot.signs, snapshot.mapWidth, snapshot.mapHeight);
    this.state.signs = snapshot.signs.map((sign) => ({ ...sign }));
    this.state.memorials = cloneMemorials(snapshot.memorials);
    this.state.activeSignViews.clear();
    this.lastSignView = undefined;
    this.state.consumedSpawnMarkers = new Set(snapshot.consumedSpawnMarkers);
    this.refreshTileSource();
    this.state.explored = new Set(snapshot.explored);
    this.state.exploredByPlayer = this.cloneExploredByPlayerMap(
      snapshot.exploredByPlayer,
    );
    for (const player of this.state.players) {
      if (!this.state.exploredByPlayer.has(player.id)) {
        this.state.exploredByPlayer.set(player.id, new Set(snapshot.explored));
      }
    }
    this.state.visibilityByPlayer = new Map();
    this.state.visible.clear();
    this.state.accessible.clear();
    this.state.stairsDown = snapshot.stairsDown;
    this.state.stairsUp = snapshot.stairsUp;
    this.state.enhancedVision = snapshot.enhancedVision;

    for (const player of this.state.players) {
      setPositionFromGrid(
        player as PlayerEntity,
        playerEntry[0],
        playerEntry[1],
      );
      player.resting = false;
      player.restNextHealTick = undefined;
      player.velocityX = 0;
      player.velocityY = 0;
      player.nextActTick = this.state.sim.nowTick;
    }

    this.state.entityManager.replaceAll([
      ...this.state.players,
      ...snapshot.entities,
    ]);
    this.syncLocalExploredState();
    this.normalizeCurrentCompletedExploration();
  }

  /**
   * Generate a fresh bounded dungeon level in full, up front, with the entry
   * marked as up-stairs so the player can climb back out.
   */
  private createDungeonLevel(depth: number): {
    width: number;
    height: number;
    floorVariant: number;
    wallSet: WallSet;
    start: [number, number];
    stairsDown: [number, number];
    stairsUp: [number, number];
    worldPlane: WorldPlane;
  } {
    const seed = (this.worldSeed ^ Math.imul(depth, 0x85ebca6b)) >>> 0;
    const d = generateDungeon(
      DUNGEON_WIDTH,
      DUNGEON_HEIGHT,
      depth,
      new RandomNumberGenerator(seed),
      {
        upstairs: stairBoundaryFor(
          this.worldSeed,
          depth - 1,
          DUNGEON_WIDTH,
          DUNGEON_HEIGHT,
        ),
        downstairs: stairBoundaryFor(
          this.worldSeed,
          depth,
          DUNGEON_WIDTH,
          DUNGEON_HEIGHT,
        ),
      },
    );
    setTileFor(d.map, d.start[0], d.start[1], d.width, TileType.STAIRS_UP);
    const worldPlane = createWorldPlaneFromTiles(
      d.map,
      d.width,
      d.height,
      undefined,
      { variantSeed: depth },
    );
    for (const [index, cell] of d.dressing) {
      worldPlane.editCell(index % d.width, Math.floor(index / d.width), cell);
    }
    return {
      width: d.width,
      height: d.height,
      floorVariant: d.floorVariant,
      wallSet: d.wallSet,
      start: d.start,
      stairsDown: d.stairsDown,
      stairsUp: [d.start[0], d.start[1]],
      worldPlane,
    };
  }

  private facilityCacheSigns(
    plane: WorldPlane,
    start: [number, number],
    depth: number,
  ): SignPlacement[] {
    if (depth < 1 || depth > 5) return [];
    const cache = [
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 0],
    ]
      .map(([dx, dy]) => ({ x: start[0] + dx, y: start[1] + dy }))
      .find(({ x, y }) => plane.passable(x, y));
    return cache
      ? [
          {
            ...cache,
            id: `megacorp:cache:${depth}`,
            definitionId: "spaceport.salvage-cache",
          },
        ]
      : [];
  }

  private buildNewLevel(depth: number): LevelSnapshot {
    const level = this.createDungeonLevel(depth);
    const address = worldAddressForDepth(depth);

    return {
      depth,
      worldSpaceId: address.spaceId,
      worldPlaneId: address.planeId,
      levelKind: "dungeon",
      mapWidth: level.width,
      mapHeight: level.height,
      floorVariant: level.floorVariant,
      wallSet: level.wallSet,
      explored: new Set(),
      exploredByPlayer: new Map(
        this.state.players.map((player) => [player.id, new Set<number>()]),
      ),
      entities: this.spawnLevelEntities(level.worldPlane, level.start, depth),
      stairsDown: level.stairsDown,
      stairsUp: level.stairsUp,
      enhancedVision: false,
      worldPlane: level.worldPlane,
      portals: createProgressionPortals(
        address,
        depth,
        level.stairsDown,
        level.stairsUp,
      ),
      signs: this.facilityCacheSigns(level.worldPlane, level.start, depth),
      memorials: [],
      consumedSpawnMarkers: new Set(),
    };
  }

  /** Build any known plane from its stable semantic address. */
  private buildWorld(address: {
    spaceId: string;
    planeId: string;
  }): LevelSnapshot {
    const progressionDepth = depthForWorldAddress(address);
    if (progressionDepth !== null) return this.buildNewLevel(progressionDepth);
    const key = worldAddressKey(address);
    const area = areaLevelFor(address);
    const areaLevel = area && createAreaLevel(area, this.worldSeed);
    const isWorkshop = key === worldAddressKey(WORKSHOP_INTERIOR_ADDRESS);
    const dock = flightDockFor(address.spaceId, address.planeId);
    const plane =
      areaLevel ??
      (key === worldAddressKey(PARK_GROTTO_ADDRESS)
        ? createParkGrotto()
        : isWorkshop
          ? createWorkshopInterior()
          : dock === "baddlar"
            ? createSpaceportTerminal()
            : dock
              ? createFlightDestination(dock)
              : undefined);
    if (plane) {
      return {
        depth: plane.depth,
        worldSpaceId: plane.address.spaceId,
        worldPlaneId: plane.address.planeId,
        levelKind: "dungeon",
        mapWidth: plane.width,
        mapHeight: plane.height,
        floorVariant: plane.floorVariant,
        wallSet: plane.wallSet,
        explored: new Set(),
        exploredByPlayer: new Map(
          this.state.players.map((player) => [player.id, new Set<number>()]),
        ),
        entities: [
          ...(plane.entities ?? []),
          ...(areaLevel
            ? this.spawnLevelEntities(
                areaLevel.worldPlane,
                areaLevel.start,
                areaLevel.depth,
                areaLevel.theme,
                areaLevel.spawnRng,
              )
            : []),
        ],
        stairsDown: plane.stairsDown,
        stairsUp: plane.stairsUp,
        enhancedVision: false,
        worldPlane: plane.worldPlane,
        portals: plane.portals,
        signs: plane.signs,
        memorials: [],
        consumedSpawnMarkers: new Set(),
      };
    }
    throw new Error(`Unknown world plane: ${worldAddressKey(address)}`);
  }

  /** Reset directly into one independently addressable plane. */
  public resetToWorld(address: { spaceId: string; planeId: string }): void {
    const progressionDepth = depthForWorldAddress(address);
    if (progressionDepth !== null) {
      this.reset(progressionDepth);
      return;
    }
    this.reset(0);
    this.levels.clear();
    const snapshot = this.buildWorld(address);
    this.applyLevelSnapshot(snapshot, snapshot.stairsUp ?? snapshot.stairsDown);
    if (areaLevelFor(address))
      this.addStory(entryMessage(address, snapshot.depth));
    this.updateFOV();
  }

  private createPortalsForGeneratedLevel(
    address: { spaceId: string; planeId: string },
    depth: number,
    stairsDown: readonly [number, number],
    stairsUp: readonly [number, number] | null,
    workshopDoor: readonly [number, number] | null,
  ): WorldPortal[] {
    const portals = createProgressionPortals(
      address,
      depth,
      stairsDown,
      stairsUp,
    );
    if (depth === 0) {
      portals.push({
        id: "outside/surface:spaceport",
        kind: "door",
        source: {
          ...address,
          x: SPACEPORT_ENTRANCE[0],
          y: SPACEPORT_ENTRANCE[1],
        },
        destination: { ...BADDLAR_TERMINAL, entry: "start" },
      });
      portals.push({
        id: "outside/surface:park-grotto",
        kind: "cave-mouth",
        source: {
          ...address,
          x: OUTSIDE_CAVE_MOUTH[0],
          y: OUTSIDE_CAVE_MOUTH[1],
        },
        destination: { ...PARK_GROTTO_ADDRESS, entry: "start" },
      });
      if (workshopDoor) {
        portals.push({
          id: "outside/surface:park-workshop",
          kind: "door",
          source: {
            ...address,
            x: workshopDoor[0],
            y: workshopDoor[1],
          },
          destination: { ...WORKSHOP_INTERIOR_ADDRESS, entry: "start" },
        });
      }
    }
    return portals;
  }

  private spawnLevelEntities(
    source: WorldPlane,
    start: [number, number],
    depth: number,
    theme: AreaThemeDef = areaThemeFor("megacorp", depth),
    rng: RandomNumberGenerator = RNG,
  ): Entity[] {
    const entities: Entity[] = [];
    const freeTiles = this.getLevelGroundTiles(source);
    // Density scales with the amount of open floor so big levels feel populated
    // rather than empty. (~one monster per 70 floor tiles, plus a depth bump.)
    const floorTiles = freeTiles.length * theme.spawnDensity;
    const per = (n: number) => Math.max(1, Math.round(floorTiles / n));

    // Spawn monsters from a depth-gated weighted table (see content/monster-defs).
    const monsterCount = per(70) + depth;
    const pool = (
      Object.entries(MONSTER_DEFS) as [
        MonsterType,
        (typeof MONSTER_DEFS)[MonsterType],
      ][]
    )
      .filter(([, d]) => d.weight > 0 && depth >= d.minDepth)
      .map(
        // Tenths keep theme multipliers exact under the integer roll.
        ([type, d]) =>
          [
            type,
            Math.round(d.weight * (theme.monsterWeights[type] ?? 1) * 10),
          ] as const,
      );
    const totalWeight = pool.reduce((sum, [, weight]) => sum + weight, 0);
    const pickType = (): MonsterType => {
      let r = rng.int(Math.max(1, totalWeight));
      for (const [type, weight] of pool) {
        r -= weight;
        if (r < 0) return type;
      }
      return MonsterType.MUTANT;
    };

    if (pool.length > 0) {
      for (let i = 0; i < monsterCount && freeTiles.length > 0; i++) {
        const tileIndex = rng.int(freeTiles.length);
        const [x, y] = freeTiles[tileIndex];
        if (dist([x, y], start) > 8) {
          entities.push(new MonsterEntity(x, y, pickType(), depth, rng));
          removeFreeTileAt(freeTiles, tileIndex);
        }
      }
    }

    // Mini-bosses: at most one of each eligible type, deep and far from start.
    for (const [type, def] of Object.entries(MONSTER_DEFS) as [
      MonsterType,
      (typeof MONSTER_DEFS)[MonsterType],
    ][]) {
      if (!def.miniboss || depth < def.minDepth) continue;
      if (!rng.chance(0.5)) continue;
      for (let attempt = 0; attempt < 20 && freeTiles.length > 0; attempt++) {
        const tileIndex = rng.int(freeTiles.length);
        const [x, y] = freeTiles[tileIndex];
        if (dist([x, y], start) > 14) {
          entities.push(new MonsterEntity(x, y, type, depth, rng));
          removeFreeTileAt(freeTiles, tileIndex);
          break;
        }
      }
    }

    // Spawn items
    const spawnItems = (
      count: number,
      type: ItemType,
      amount?: number,
    ): void => {
      for (let i = 0; i < count && freeTiles.length > 0; i++) {
        const tileIndex = rng.int(freeTiles.length);
        const [x, y] = freeTiles[tileIndex];
        entities.push(new ItemEntity(x, y, type, amount, rng));
        removeFreeTileAt(freeTiles, tileIndex);
      }
    };

    spawnItems(per(260), ItemType.AMMO);
    spawnItems(this.medkitSpawnCount(depth), ItemType.MEDKIT);
    const stock = theme.facilityStock;
    if (stock) spawnItems(per(900), ItemType.KEYCARD);
    spawnItems(per(650), ItemType.GRENADE);
    if (stock) spawnItems(per(900), ItemType.LAND_MINE);
    spawnItems(2 + Math.floor(depth / 4), ItemType.POWERCELL);

    // New consumables / economy / clutter.
    spawnItems(per(420), ItemType.COIN);
    if (stock) spawnItems(per(800), ItemType.COOKIE);
    if (stock) spawnItems(per(1200), ItemType.TRASH);
    spawnItems(per(1400), ItemType.ROCK, 3);

    // A vending machine or two per floor (sells random items for coins).
    if (stock) spawnItems(rng.chance(0.6) ? 1 : 0, ItemType.VENDING_MACHINE);

    // Weapons and equipment found while exploring.
    for (const [type, tilesPerDrop] of DUNGEON_WEAPON_DENSITIES) {
      spawnItems(per(tilesPerDrop), type);
    }
    spawnItems(per(1400), ItemType.PICKAXE);
    if (stock) spawnItems(per(2200), ItemType.MACROMETAL_JACKET);
    if (stock) spawnItems(per(1800), ItemType.PANIC_BUTTON);
    if (stock) spawnItems(per(1500), ItemType.HOLOWALL);

    for (const { type, tilesPerDrop, amount } of theme.loot) {
      spawnItems(per(tilesPerDrop), type, amount);
    }

    // Spawn utility bots far from start: a coin flip, plus theme caretakers.
    const botCount = theme.caretakerBots + Number(rng.chance(0.5));
    for (let bot = 0; bot < botCount; bot++) {
      for (let attempt = 0; attempt < 20 && freeTiles.length > 0; attempt++) {
        const tileIndex = rng.int(freeTiles.length);
        const [x, y] = freeTiles[tileIndex];
        if (dist([x, y], start) > 10) {
          entities.push(
            new MonsterEntity(x, y, MonsterType.UTILITY_BOT, depth, rng),
          );
          removeFreeTileAt(freeTiles, tileIndex);
          break;
        }
      }
    }

    return entities.filter(
      (entity) =>
        !(
          depth > 0 &&
          entity.kind === EntityKind.ITEM &&
          (entity as Item).type === ItemType.CTDM
        ),
    );
  }

  private pluckNearbyUtilityBots(): MonsterEntity[] {
    const player = this.state.player;
    const bots = this.state.entities.filter((e) => {
      if (e.kind !== EntityKind.MONSTER) return false;
      const m = e as MonsterEntity;
      if (m.type !== MonsterType.UTILITY_BOT) return false;
      const dx = m.gridX - player.gridX;
      const dy = m.gridY - player.gridY;
      return Math.abs(dx) + Math.abs(dy) <= 4;
    }) as MonsterEntity[];

    if (bots.length > 0) {
      const botIds = new Set(bots.map((b) => b.id));
      this.state.entityManager.destroyByIds(botIds);
    }
    return bots;
  }

  /**
   * Descend to next level (called after tick completes with descend flag)
   */
  /**
   * Drain items that fell through holes this tick into the pending-drops queue
   * for the level below. Called after each offline simulation step.
   */
  public harvestFallenItems(): void {
    const fell = this.state.itemsFellThrough;
    if (!fell || fell.length === 0) return;
    this.state.itemsFellThrough = [];
    const below = planeBelow({
      spaceId: this.state.worldSpaceId,
      planeId: this.state.worldPlaneId,
    });
    if (below === null) return;
    const key = worldAddressKey(
      below ?? worldAddressForDepth(this.state.depth + 1),
    );
    const list = this.pendingDrops.get(key) ?? [];
    for (const drop of fell) list.push(drop);
    this.pendingDrops.set(key, list);
  }

  /** Scatter any pending fallen-items onto a level snapshot's open floor. */
  private injectPendingDrops(snapshot: LevelSnapshot): void {
    const key = worldAddressKey({
      spaceId: snapshot.worldSpaceId,
      planeId: snapshot.worldPlaneId,
    });
    const pending = this.pendingDrops.get(key);
    if (!pending || pending.length === 0) return;
    const freeTiles = this.getLevelGroundTiles(snapshot.worldPlane);
    for (const drop of pending) {
      if (freeTiles.length === 0) break;
      const i = RNG.int(freeTiles.length);
      const [x, y] = freeTiles[i];
      const item = new ItemEntity(x, y, drop.type, drop.amount);
      if (typeof drop.heal === "number") item.heal = drop.heal;
      item.rarity = drop.rarity;
      snapshot.entities.push(item);
      removeFreeTileAt(freeTiles, i);
    }
    this.pendingDrops.delete(key);
  }

  public descend(): void {
    const fallPosition = this.state.descendTarget;
    const portal = this.state.pendingPortalId
      ? this.state.portals.find(
          (candidate) => candidate.id === this.state.pendingPortalId,
        )
      : undefined;
    const destination: WorldPortalDestination | null = fallPosition
      ? holeDestinationFor(this.state, fallPosition)
      : (portal?.destination ?? {
          ...worldAddressForDepth(this.state.depth + 1),
          entry: "stairs-up",
        });
    if (!destination) return;
    const existingLevel = this.levels.get(worldAddressKey(destination));
    const snapshot = existingLevel ?? this.buildWorld(destination);
    const landingPosition = fallPosition
      ? prepareFallLanding(
          snapshot.worldPlane,
          fallPosition,
          snapshot.stairsUp ?? snapshot.stairsDown,
        )
        ? fallPosition
        : null
      : this.resolveLevelLanding(snapshot, destination);
    if (!landingPosition) return;
    const followingBots = fallPosition ? [] : this.pluckNearbyUtilityBots();
    this.saveCurrentLevelSnapshot();
    this.injectPendingDrops(snapshot);

    this.applyLevelSnapshot(snapshot, landingPosition);
    this.state.pendingPortalId = undefined;
    this.state.descendTarget = undefined;
    if (fallPosition) {
      this.state.player.fallDistance =
        (this.state.player.fallDistance ?? 0) + 1;
      applyFallLandingDamage(this.state, this.state.player);
    }

    for (const bot of followingBots) {
      setPositionFromGrid(bot, landingPosition[0], landingPosition[1]);
      this.state.entityManager.spawn(bot);
    }

    this.updateFOV();
    this.addStory(entryMessage(destination, snapshot.depth));
  }

  private wayUp(): WorldPortal | undefined {
    const { stairsUp, worldSpaceId, worldPlaneId, portals } = this.state;
    if (!stairsUp) return undefined;
    const address = { spaceId: worldSpaceId, planeId: worldPlaneId };
    return portalAt(portals, address, ...stairsUp) ?? undefined;
  }

  /**
   * Ascend to previous level (called after tick completes with ascend flag)
   */
  public ascend(): void {
    // A panic teleport has no portal, so it leaves by this plane's own stairs.
    const portal = this.state.pendingPortalId
      ? this.state.portals.find(
          (candidate) => candidate.id === this.state.pendingPortalId,
        )
      : this.wayUp();
    this.state.pendingPortalId = undefined;
    if (!portal && this.state.depth <= 0) return;
    const destination: WorldPortalDestination = portal?.destination ?? {
      ...worldAddressForDepth(this.state.depth - 1),
      entry: "stairs-down",
    };
    const snapshot = this.levels.get(worldAddressKey(destination));
    if (!snapshot) return;

    const landingPosition = this.resolveLevelLanding(snapshot, destination);
    if (!landingPosition) return;
    const followingBots = this.pluckNearbyUtilityBots();
    this.saveCurrentLevelSnapshot();

    this.applyLevelSnapshot(snapshot, landingPosition);
    this.state.pendingPortalId = undefined;

    const landingPos = landingPosition;
    if (landingPos) {
      for (const bot of followingBots) {
        setPositionFromGrid(bot, landingPos[0], landingPos[1]);
        this.state.entityManager.spawn(bot);
      }
    }
    this.updateFOV();
    this.addStory(returnMessage(destination, snapshot.depth));
  }

  /** Land the offline actor at a validated ground destination. */
  public visitGroundWorld(destination: WorldPortalDestination): boolean {
    this.saveCurrentLevelSnapshot();
    const snapshot =
      this.levels.get(worldAddressKey(destination)) ??
      this.buildWorld(destination);
    const landing = this.resolveLevelLanding(snapshot, destination);
    if (!landing) return false;
    this.applyLevelSnapshot(snapshot, landing);
    this.updateFOV();
    return true;
  }

  /** Resolve a snapshot landing before mutating the current world's occupants. */
  private resolveLevelLanding(
    snapshot: LevelSnapshot,
    destination: WorldPortalDestination,
  ): [number, number] | null {
    return resolveWorldLanding(
      {
        tiles: snapshot.worldPlane,
        stairsUp: snapshot.stairsUp,
        stairsDown: snapshot.stairsDown,
        start: snapshot.stairsUp ?? snapshot.stairsDown,
        wraps: snapshot.levelKind === "outside",
      },
      destination,
      [this.state.player.gridX, this.state.player.gridY],
      (x, y) =>
        snapshot.entities.some(
          (entity) =>
            (entity.kind === EntityKind.MONSTER ||
              entity.kind === EntityKind.PLAYER) &&
            entity.gridX === x &&
            entity.gridY === y,
        ),
    );
  }

  /**
   * Get current game state
   */
  public getState(): GameState {
    return this.state;
  }

  /**
   * Check if player is dead
   */
  public isPlayerDead(): boolean {
    return this.isDead;
  }

  /**
   * Update death status based on player HP
   * Returns true if player just died this check (for UI layer to handle)
   */
  public updateDeathStatus(): boolean {
    if (this.state.options.godMode) {
      return false;
    }

    if (this.state.player.hp <= 0 && !this.isDead) {
      this.isDead = true;

      if (!this.state.player.inventoryDroppedOnDeath) {
        dropPlayerInventoryOnDeath(this.state, this.state.player);
      }

      // Stop player movement immediately
      const player = this.state.player;
      if ("velocityX" in player && "velocityY" in player) {
        (player as any).velocityX = 0;
        (player as any).velocityY = 0;
      }

      // Keep the post-death board simulation running in real time.
      this.state.sim.targetTimeScale = 1.0;

      return true; // Signal that death just occurred
    }
    return false;
  }

  /**
   * Serialize game state for saving
   */
  public serialize(): SerializedState {
    const levels = Array.from(this.levels.values()).map((snapshot) => {
      if (!snapshot.worldPlane) {
        throw new Error("Cannot serialize level without a world plane");
      }
      return {
        depth: snapshot.depth,
        worldSpaceId: snapshot.worldSpaceId,
        worldPlaneId: snapshot.worldPlaneId,
        levelKind: snapshot.levelKind,
        plane: serializeWorldPlane(snapshot.worldPlane),
        floorVariant: snapshot.floorVariant,
        wallSet: snapshot.wallSet,
        stairsDown: snapshot.stairsDown,
        stairsUp: snapshot.stairsUp,
        explored: Array.from(snapshot.explored),
        exploredByPlayer: this.serializeExploredByPlayer(
          snapshot.exploredByPlayer,
        ),
        entities: snapshot.entities.map((entity) =>
          this.stripRuntimeEntityState(entity),
        ),
        enhancedVision: snapshot.enhancedVision,
        portals: snapshot.portals,
        signs: snapshot.signs.map((sign) => ({ ...sign })),
        memorials: cloneMemorials(snapshot.memorials),
        consumedSpawnMarkers: Array.from(snapshot.consumedSpawnMarkers).sort(),
      };
    });

    const exploredByPlayer: Record<string, number[]> = {};
    for (const [playerId, explored] of this.state.exploredByPlayer.entries()) {
      exploredByPlayer[playerId] = Array.from(explored);
    }

    if (!this.state.worldPlane) {
      throw new Error("Cannot serialize game without a world plane");
    }

    return {
      depth: this.state.depth,
      worldSpaceId: this.state.worldSpaceId,
      worldPlaneId: this.state.worldPlaneId,
      levelKind: this.state.levelKind,
      simulationSeed: this.state.simulationSeed,
      plane: serializeWorldPlane(this.state.worldPlane),
      portals: this.state.portals,
      signs: this.state.signs.map((sign) => ({ ...sign })),
      memorials: cloneMemorials(this.state.memorials),
      playerStart: [...this.state.playerStart],
      floorVariant: this.state.floorVariant,
      wallSet: this.state.wallSet,
      stairsDown: this.state.stairsDown,
      stairsUp: this.state.stairsUp,
      player: this.stripRuntimeEntityState(this.state.player) as Player,
      players: this.state.players.map(
        (player) => this.stripRuntimeEntityState(player) as Player,
      ),
      entities: this.state.entities
        .filter((entity) => entity.kind !== EntityKind.PLAYER)
        .map((entity) => this.stripRuntimeEntityState(entity)),
      explored: Array.from(this.state.explored),
      enhancedVision: this.state.enhancedVision,
      godMode: this.state.options.godMode,
      exploredByPlayer,
      story: this.state.story.slice(0, 50),
      relationships: this.state.relationships.serialize(),
      // Active sessions are transient and are only attached to authoritative
      // per-player network snapshots by serializeForPlayer().
      conversation: undefined,
      socialFacts: serializeSocialFactsFor(
        this.state,
        this.state.multiplayer.localPlayerId,
      ),
      consumedSpawnMarkers: Array.from(this.state.consumedSpawnMarkers).sort(),
      levels,
      multiplayer: this.state.multiplayer,
      clock: { ticks: this.clock.ticks },
      sim: {
        nowTick: this.state.sim.nowTick,
        mode: this.state.sim.mode,
        timeScale: this.state.sim.timeScale,
        targetTimeScale: this.state.sim.targetTimeScale,
      },
      sounds: this.state.pendingSounds.map(
        ({ sourceId: _sourceId, ...sound }) => sound,
      ),
      // Alerts are transient presentation state and must never be persisted in
      // a save. Online per-player snapshots attach the live queue below.
      alerts: [],
      callouts: this.state.pendingCallouts.map((callout) => ({
        ...callout,
        audiencePlayerIds: callout.audiencePlayerIds
          ? [...callout.audiencePlayerIds]
          : undefined,
      })),
      effects: this.state.effects,
    };
  }

  /**
   * Load game state from serialized data
   */
  public deserialize(data: SerializedState): void {
    if (!data.plane) {
      throw new Error("Invalid save: missing world plane");
    }
    if (
      !Array.isArray(data.playerStart) ||
      data.playerStart.length !== 2 ||
      !data.playerStart.every(Number.isSafeInteger)
    )
      throw new Error("Invalid save: missing player start. Start a new world.");
    this.worldSeed = data.simulationSeed;
    if (this.ownsClock) {
      Object.assign(this.clock, createWorldClock(data.clock?.ticks));
    }
    // The active conversation view is per-player transient presentation state.
    this.lastConversationView = data.conversation;
    this.lastSignView =
      this.multiplayerMode === "online" ? data.activeSign : undefined;
    if (!Array.isArray(data.players) || data.players.length === 0) {
      throw new Error("Invalid save: missing player data");
    }
    const serializedPlayers = data.players;
    const serializedEntities = data.entities;
    const exploredTiles = data.explored;
    const address = {
      spaceId: data.worldSpaceId,
      planeId: data.worldPlaneId,
    };
    const worldPlane = deserializeWorldPlane(data.plane, {
      wraps: data.levelKind === "outside",
      variantSeed: data.depth,
    });
    const mapWidth = worldPlane.width;
    const mapHeight = worldPlane.height;
    const signs = data.signs ?? [];
    validateSigns(signs, mapWidth, mapHeight);
    const memorials = data.memorials ?? [];
    validateMemorials(memorials, mapWidth, mapHeight);
    const players = this.hydratePlayers(serializedPlayers, data.depth);
    const localPlayerId = data.multiplayer.localPlayerId;
    this.localPlayerId = localPlayerId;
    const player =
      players.find((candidate) => candidate.id === localPlayerId) ?? players[0];

    const nonPlayerEntities = serializedEntities.filter(
      (entity) => entity.kind !== EntityKind.PLAYER,
    );
    const consumedSpawnMarkers = new Set(data.consumedSpawnMarkers);
    const entities: Entity[] = [
      ...players,
      ...this.hydrateEntities(nonPlayerEntities, data.depth, data.levelKind),
    ];
    if (data.levelKind === "outside")
      spawnSurfaceTriCornes(entities, consumedSpawnMarkers);

    const exploredByPlayer = this.deserializeExploredByPlayer(
      data.exploredByPlayer,
    );
    if (!exploredByPlayer.has(localPlayerId)) {
      exploredByPlayer.set(localPlayerId, new Set(exploredTiles));
    }
    const visibilityByPlayer = new Map<string, Set<number>>();

    this.state = {
      depth: data.depth,
      worldSpaceId: address.spaceId,
      worldPlaneId: address.planeId,
      levelKind: data.levelKind,
      simulationSeed: data.simulationSeed,
      mapWidth,
      mapHeight,
      floorVariant: data.floorVariant,
      wallSet: data.wallSet,
      mapDirty: false,
      tiles: worldPlane,
      worldPlane,
      portals: data.portals,
      signs: signs.map((sign) => ({ ...sign })),
      memorials: cloneMemorials(memorials),
      activeSignViews:
        this.multiplayerMode === "online" && data.activeSign
          ? new Map([[localPlayerId, { ...data.activeSign }]])
          : new Map(),
      stairsDown: data.stairsDown,
      stairsUp: data.stairsUp,
      playerStart: [...data.playerStart],
      visible: new Set(),
      explored: new Set(exploredTiles),
      accessible: new Set(),
      enhancedVision: data.enhancedVision,
      visibilityByPlayer,
      exploredByPlayer,
      entities,
      entityManager: new EntityManager(entities),
      relationships: RelationshipGraph.deserialize(data.relationships),
      conversations: new Map(),
      playerSocialFacts: loadSocialFacts(
        data.socialFacts ? { [localPlayerId]: data.socialFacts } : undefined,
      ),
      consumedSpawnMarkers,
      players,
      player,
      ...this.createBaseState(localPlayerId),
      story: data.story,
      options: { fov: true, godMode: data.godMode },
      effects: data.effects,
      multiplayer: {
        mode: this.multiplayerMode,
        localPlayerId,
      },
      sim: {
        ...this.createBaseSim(),
        nowTick: data.sim.nowTick,
        mode: data.sim.mode,
        timeScale: data.sim.timeScale,
        targetTimeScale: data.sim.targetTimeScale,
      },
    };

    this.levels = new Map();
    for (const level of data.levels) {
      const levelAddress = {
        spaceId: level.worldSpaceId,
        planeId: level.worldPlaneId,
      };
      const levelPlane = deserializeWorldPlane(level.plane, {
        wraps: level.levelKind === "outside",
        variantSeed: level.depth,
      });
      const signs = level.signs ?? [];
      validateSigns(signs, levelPlane.width, levelPlane.height);
      const memorials = level.memorials ?? [];
      validateMemorials(memorials, levelPlane.width, levelPlane.height);
      const consumedSpawnMarkers = new Set(level.consumedSpawnMarkers);
      const entities = this.hydrateEntities(
        level.entities,
        level.depth,
        level.levelKind,
      );
      if (level.levelKind === "outside")
        spawnSurfaceTriCornes(entities, consumedSpawnMarkers);
      this.levels.set(worldAddressKey(levelAddress), {
        depth: level.depth,
        worldSpaceId: levelAddress.spaceId,
        worldPlaneId: levelAddress.planeId,
        levelKind: level.levelKind,
        mapWidth: levelPlane.width,
        mapHeight: levelPlane.height,
        floorVariant: level.floorVariant,
        wallSet: level.wallSet,
        stairsDown: level.stairsDown,
        stairsUp: level.stairsUp,
        explored: new Set(level.explored),
        exploredByPlayer: this.deserializeExploredByPlayer(
          level.exploredByPlayer,
        ),
        entities,
        enhancedVision: level.enhancedVision,
        worldPlane: levelPlane,
        portals: level.portals,
        signs: signs.map((sign) => ({ ...sign })),
        memorials: cloneMemorials(memorials),
        consumedSpawnMarkers,
      });
    }

    const car = taurus(this.state);
    if (car && this.multiplayerMode === "offline") {
      if (car.seats[0] !== this.state.player.id || this.state.player.hp <= 0)
        car.seats = [];
      if (!carSurface(car, this.state.tiles)) recoverCar(this.state, car);
      if (car.seats.length) syncRiders(this.state, car);
    }
    this.isDead = false;
    this.normalizeCurrentCompletedExploration();
    this.updateFOV();
  }

  private hydratePlayers(players: Player[], _depth: number): Player[] {
    return players.map((player) => {
      if (player instanceof PlayerEntity) {
        return player;
      }
      const [gridX, gridY] = this.getGridPositionFromSerialized(player);
      const p = new PlayerEntity(gridX, gridY);
      const { triCorneHatEquipped, ...saved } = player as Player & {
        triCorneHatEquipped?: boolean;
      };
      Object.assign(p, saved);
      p.inventorySlots = saved.inventorySlots.map((slot) =>
        isRankedItem(slot.type)
          ? { ...slot, rarity: normalizeRarity(slot.rarity) }
          : slot,
      );
      if (saved.equipment) {
        const { armor, helmet } = saved.equipment;
        p.equipment = {
          ...(armor && {
            armor: { ...armor, rarity: normalizeRarity(armor.rarity) },
          }),
          ...(helmet && {
            helmet: { ...helmet, rarity: normalizeRarity(helmet.rarity) },
          }),
        };
      }
      if (saved.equipment === undefined) {
        // Earlier saves granted the jacket's protection at pickup and kept the
        // worn hat in the backpack. Resolve both into the wearable model.
        const jacket = p.inventorySlots.findIndex(
          (slot) => slot.type === ItemType.MACROMETAL_JACKET,
        );
        if (jacket >= 0 && p.armor === 3) {
          p.armor = 0;
          transferEquipment(p, "armor", jacket);
        }
        if (triCorneHatEquipped) {
          const hat = p.inventorySlots.findIndex(
            (slot) => slot.type === ItemType.TRI_CORNE_HAT,
          );
          if (hat >= 0) transferEquipment(p, "helmet", hat);
        }
        if (
          (jacket >= 0 && p.armor === 0 && p.equipment.armor) ||
          p.equipment.helmet
        ) {
          p.weapon = getWeaponForSlot(p.inventorySlots[p.selectedBarSlot]);
        }
      }
      this.syncWorldPosition(p, player);
      return p;
    });
  }

  private hydrateEntities(
    entities: Entity[],
    depth: number,
    levelKind: LevelKind,
  ): Entity[] {
    const hydrated: Entity[] = [];
    let foundCar = false;
    for (const entity of entities) {
      if (entity.kind === EntityKind.VEHICLE) {
        if (
          foundCar ||
          levelKind !== "outside" ||
          entity.id !== TAURUS_ID ||
          !Array.isArray(entity.seats) ||
          entity.seats.length > 4 ||
          new Set(entity.seats).size !== entity.seats.length ||
          entity.seats.some((id) => typeof id !== "string") ||
          !Number.isSafeInteger(entity.generation) ||
          ![
            entity.worldX,
            entity.worldY,
            entity.facingAngle,
            entity.velocityX,
            entity.velocityY,
            entity.condition,
          ].every(Number.isFinite) ||
          entity.condition < 0 ||
          entity.condition > 100
        )
          throw new Error("Invalid Taurus save");
        foundCar = true;
        const car = Object.assign(new VehicleEntity(), entity, {
          seats: [...entity.seats],
        });
        if (this.multiplayerMode === "offline") {
          car.velocityX = car.velocityY = 0;
          car.seats = car.condition > 0 ? car.seats.slice(0, 1) : [];
        }
        hydrated.push(car);
        continue;
      }
      if (
        entity.kind === EntityKind.MONSTER &&
        ((entity.type as string) === "tri-corne-horse" ||
          (entity.type === MonsterType.TRI_CORNE &&
            (levelKind !== "outside" || !entity.triCorne)))
      )
        continue;
      if (
        entity.kind === EntityKind.MONSTER &&
        !(entity instanceof MonsterEntity)
      ) {
        const [gridX, gridY] = this.getGridPositionFromSerialized(entity);
        const savedType = (entity as Monster).type;
        const monsterType = Object.values(MonsterType).includes(savedType)
          ? savedType
          : MonsterType.MUTANT;
        const monster = new MonsterEntity(gridX, gridY, monsterType, depth);
        Object.assign(monster, entity);
        if (typeof monster.hpMax !== "number") {
          monster.hpMax = Math.max(monster.hp, 1);
        }
        monster.carriedItems = (monster.carriedItems ?? []).map((item) =>
          isRankedItem(item.type)
            ? { ...item, rarity: normalizeRarity(item.rarity) }
            : item,
        );
        if (
          (monster.type === MonsterType.ZYTH ||
            monster.type === MonsterType.TERRORIST_COLLABORATOR) &&
          !monster.equippedWeapon
        ) {
          monster.equippedWeapon = ItemType.PISTOL;
        }
        this.syncWorldPosition(monster, entity);
        hydrated.push(monster);
      } else if (
        entity.kind === EntityKind.MONSTER &&
        entity instanceof MonsterEntity
      ) {
        if (typeof entity.hpMax !== "number") {
          entity.hpMax = Math.max(entity.hp, 1);
        }
        if (!entity.carriedItems) {
          entity.carriedItems = [];
        }
        if (
          (entity.type === MonsterType.ZYTH ||
            entity.type === MonsterType.TERRORIST_COLLABORATOR) &&
          !entity.equippedWeapon
        ) {
          entity.equippedWeapon = ItemType.PISTOL;
        }
        this.syncWorldPosition(entity, entity);
        hydrated.push(entity);
      } else if (
        entity.kind === EntityKind.ITEM &&
        !(entity instanceof ItemEntity)
      ) {
        const [gridX, gridY] = this.getGridPositionFromSerialized(entity);
        const item = new ItemEntity(
          gridX,
          gridY,
          (entity as Item).type,
          (entity as Item).amount,
        );
        Object.assign(item, entity);
        if (isRankedItem(item.type)) item.rarity = normalizeRarity(item.rarity);
        this.syncWorldPosition(item, entity);
        hydrated.push(item);
      } else if (
        entity.kind === EntityKind.ITEM &&
        entity instanceof ItemEntity
      ) {
        this.syncWorldPosition(entity, entity);
        hydrated.push(entity);
      } else if (
        entity.kind === EntityKind.EXPLOSIVE &&
        !(entity instanceof ExplosiveEntity)
      ) {
        const explosive = new ExplosiveEntity(
          (entity as any).worldX,
          (entity as any).worldY,
          (entity as any).type,
          (entity as any).armed,
          (entity as any).fuseTicks,
        );
        Object.assign(explosive, entity);
        this.syncWorldPosition(explosive, entity);
        hydrated.push(explosive);
      } else if (
        entity.kind === EntityKind.EXPLOSIVE &&
        entity instanceof ExplosiveEntity
      ) {
        this.syncWorldPosition(entity, entity);
        hydrated.push(entity);
      } else if (
        entity.kind === EntityKind.BULLET &&
        !(entity instanceof BulletEntity)
      ) {
        const bullet = new BulletEntity(
          (entity as any).worldX || 0,
          (entity as any).worldY || 0,
          (entity as any).velocityX || 0,
          (entity as any).velocityY || 0,
          (entity as any).damage || 0,
          (entity as any).ownerId || "",
          (entity as any).maxDistance || 640,
        );
        Object.assign(bullet, entity);
        this.syncWorldPosition(bullet, entity);
        hydrated.push(bullet);
      } else if (
        entity.kind === EntityKind.BULLET &&
        entity instanceof BulletEntity
      ) {
        this.syncWorldPosition(entity, entity);
        hydrated.push(entity);
      } else {
        hydrated.push(entity);
      }
    }
    return hydrated;
  }

  public getPlayerById(playerId: string): Player | undefined {
    return this.state.players.find((player) => player.id === playerId);
  }

  /**
   * Respawn a dead player at this world's beginning spawn point. The active
   * plane, terrain, and per-player exploration remain untouched.
   */
  public respawnPlayer(
    playerId: string = this.state.multiplayer.localPlayerId,
  ): boolean {
    const player = this.getPlayerById(playerId);
    if (!player || player.hp > 0) return false;

    if (!player.inventoryDroppedOnDeath) {
      // The death event is still queued behind a saturated tick. Settle the
      // death here; the late event then sees a living player and does nothing.
      const pending = this.state.eventQueue.find(
        ({ data }) =>
          data.type === "PLAYER_DEATH" && data.playerId === playerId,
      )?.data;
      recordMemorial(
        this.state,
        player,
        pending?.type === "PLAYER_DEATH" ? pending.deathCause : undefined,
      );
      dropPlayerInventoryOnDeath(this.state, player);
    }

    endConversation(this.state, playerId);
    (player as PlayerEntity).resetForRespawn();

    const [spawnX, spawnY] = this.findSpawnTile(
      this.state.playerStart,
      playerId,
    );
    setPositionFromGrid(player, spawnX, spawnY);
    player.velocityX = 0;
    player.velocityY = 0;
    player.nextActTick = this.state.sim.nowTick;
    player.physicsBody = undefined;

    this.accessibilityCache.delete(playerId);
    this.state.sim.targetTimeScale = 0.85;
    this.isDead = false;
    this.updateFOVForPlayer(playerId);
    this.addStory("You wake up at the beginning of this world.");
    return true;
  }

  private stripRuntimeEntityState(entity: Entity): Entity {
    const plain = { ...(entity as object) } as Record<string, unknown>;
    delete plain.physicsBody;
    // Deep-copy so the serialized DTO shares NO mutable references with live
    // state. A delta baseline retains this object; if a nested field
    // (carriedItems, social components, ...) were shared, in-place mutation
    // would silently alter the baseline and the change would vanish from the
    // diff, desyncing clients. Deliberate structural clone — not a lossy
    // JSON round-trip.
    return deepCloneSerializable(plain) as unknown as Entity;
  }

  private cloneExploredByPlayerMap(
    source: Map<string, Set<number>>,
  ): Map<string, Set<number>> {
    const clone = new Map<string, Set<number>>();
    for (const [playerId, explored] of source.entries()) {
      clone.set(playerId, new Set(explored));
    }
    return clone;
  }

  private serializeExploredByPlayer(
    source: Map<string, Set<number>>,
  ): Record<string, number[]> {
    const serialized: Record<string, number[]> = {};
    for (const [playerId, explored] of source.entries()) {
      serialized[playerId] = Array.from(explored);
    }
    return serialized;
  }

  private deserializeExploredByPlayer(
    source?: Record<string, number[]>,
  ): Map<string, Set<number>> {
    const exploredByPlayer = new Map<string, Set<number>>();
    if (!source) {
      return exploredByPlayer;
    }

    for (const [playerId, explored] of Object.entries(source)) {
      exploredByPlayer.set(
        playerId,
        new Set(Array.isArray(explored) ? explored : []),
      );
    }

    return exploredByPlayer;
  }

  private checkExplorationCompletion(
    explored: Set<number>,
    reachable: Set<number>,
  ): boolean {
    if (this.state.enhancedVision) {
      return false;
    }

    const reachableCount = reachable.size;
    if (reachableCount < MIN_COMPLETION_REACHABLE_TILES) return false;

    let exploredAccessibleCount = 0;
    for (const index of reachable) {
      if (explored.has(index)) {
        exploredAccessibleCount += 1;
      }
    }

    if (
      exploredAccessibleCount / reachableCount <
      EXPLORATION_COMPLETION_THRESHOLD
    ) {
      return false;
    }

    this.state.enhancedVision = true;
    this.addStory("Level successfully explored!");
    this.state.pendingSounds.push({ effect: SoundEffect.LEVEL_REVEAL });
    return true;
  }

  private normalizeCurrentCompletedExploration(): void {
    if (!this.state.enhancedVision) return;

    const player = this.state.player;
    const explored =
      this.state.exploredByPlayer.get(this.state.multiplayer.localPlayerId) ??
      this.state.explored;

    if (!this.state.tiles.passable(player.gridX, player.gridY)) {
      return;
    }

    const reachable = this.computeReachablePassableTiles(
      player.gridX,
      player.gridY,
    );
    if (reachable.size === 0) return;

    const completed = this.computeCompletedExploration(player, reachable);
    if (this.includesAllExploredTiles(explored, completed)) {
      return;
    }

    this.applyCompletedExploration(completed);
  }

  private completeLevelExploration(player: Player): Set<number> {
    const reachable = this.computeReachablePassableTiles(
      player.gridX,
      player.gridY,
    );
    const completed = this.computeCompletedExploration(player, reachable);
    return this.applyCompletedExploration(completed);
  }

  private computeCompletedExploration(
    player: Player,
    reachable: Set<number>,
  ): Set<number> {
    const completed = new Set<number>();

    for (const index of reachable) {
      const x = index % this.state.mapWidth;
      const y = Math.floor(index / this.state.mapWidth);
      const visibleFromTile = computeFOVFrom(
        this.state.tiles,
        x,
        y,
        player.sight,
        this.state.levelKind === "outside",
      );
      for (const visibleIndex of visibleFromTile) {
        completed.add(visibleIndex);
      }
    }

    return completed;
  }

  private applyCompletedExploration(completed: Set<number>): Set<number> {
    for (const player of this.state.players) {
      this.state.exploredByPlayer.set(player.id, new Set(completed));
    }

    const localPlayerId = this.state.multiplayer.localPlayerId;
    let localExplored = this.state.exploredByPlayer.get(localPlayerId);
    if (!localExplored) {
      localExplored = new Set(completed);
      this.state.exploredByPlayer.set(localPlayerId, localExplored);
    }
    this.state.explored = localExplored;

    return localExplored;
  }

  private includesAllExploredTiles(
    explored: Set<number>,
    completed: Set<number>,
  ): boolean {
    for (const index of completed) {
      if (!explored.has(index)) return false;
    }
    return true;
  }

  private computeReachablePassableTiles(
    startX: number,
    startY: number,
  ): Set<number> {
    const reachable = new Set<number>();
    if (!this.state.tiles.passable(startX, startY)) {
      return reachable;
    }

    const queue: Array<[number, number]> = [[startX, startY]];

    let head = 0;
    while (head < queue.length) {
      const [x, y] = queue[head++];
      if (
        x < 0 ||
        y < 0 ||
        x >= this.state.mapWidth ||
        y >= this.state.mapHeight
      )
        continue;

      const index = x + y * this.state.mapWidth;
      if (reachable.has(index)) continue;
      if (!this.state.tiles.passable(x, y)) {
        continue;
      }

      reachable.add(index);
      queue.push([x + 1, y]);
      queue.push([x - 1, y]);
      queue.push([x, y + 1]);
      queue.push([x, y - 1]);
    }

    return reachable;
  }

  private findSpawnTile(
    preferred: [number, number],
    ignoredActorId?: string,
  ): [number, number] {
    const visited = new Set<number>();
    const queue: [number, number][] = [];
    const enqueue = (x: number, y: number) => {
      if (
        x < 0 ||
        y < 0 ||
        x >= this.state.mapWidth ||
        y >= this.state.mapHeight
      )
        return;
      const index = x + y * this.state.mapWidth;
      if (visited.has(index)) return;
      visited.add(index);
      queue.push([x, y]);
    };

    const vehicle = taurus(this.state);
    enqueue(preferred[0], preferred[1]);
    let head = 0;
    while (head < queue.length) {
      const [x, y] = queue[head++];
      if (
        this.state.tiles.passable(x, y) &&
        (!vehicle ||
          (!overlapsCar(
            vehicle,
            this.state.tiles,
            x * 32 + 16,
            y * 32 + 16,
            9,
          ) &&
            this.state.tiles.getTile(x, y) !== TileType.HOLE)) &&
        !isTileOccupiedByActor(this.state, x, y, ignoredActorId)
      ) {
        return [x, y];
      }
      enqueue(x + 1, y);
      enqueue(x - 1, y);
      enqueue(x, y + 1);
      enqueue(x, y - 1);
    }

    return [preferred[0], preferred[1]];
  }

  private syncLocalExploredState(): void {
    const localPlayerId = this.state.multiplayer.localPlayerId;
    let explored = this.state.exploredByPlayer.get(localPlayerId);
    if (!explored) {
      explored = new Set<number>();
      this.state.exploredByPlayer.set(localPlayerId, explored);
    }
    this.state.explored = explored;
  }

  private getGridPositionFromSerialized(entity: {
    worldX?: number;
    worldY?: number;
    gridX?: number;
    gridY?: number;
  }): [number, number] {
    if (
      typeof entity.worldX === "number" &&
      typeof entity.worldY === "number"
    ) {
      return [
        Math.floor(entity.worldX / CELL_CONFIG.w),
        Math.floor(entity.worldY / CELL_CONFIG.h),
      ];
    }
    if (typeof entity.gridX === "number" && typeof entity.gridY === "number") {
      return [entity.gridX, entity.gridY];
    }
    return [0, 0];
  }

  private syncWorldPosition(
    entity: GameEntity,
    source: {
      worldX?: number;
      worldY?: number;
      prevWorldX?: number;
      prevWorldY?: number;
    },
  ): void {
    if (typeof source.worldX === "number") {
      entity.worldX = source.worldX;
    }
    if (typeof source.worldY === "number") {
      entity.worldY = source.worldY;
    }
    entity.prevWorldX =
      typeof source.prevWorldX === "number" ? source.prevWorldX : entity.worldX;
    entity.prevWorldY =
      typeof source.prevWorldY === "number" ? source.prevWorldY : entity.worldY;
  }
}
