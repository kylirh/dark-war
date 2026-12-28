import type { PortAction } from "./flight/port-services";
import type { FlightState } from "./flight/flight-world";
import type { HullId } from "./flight/flight-content";
import type { PilotProgress } from "./flight/pilot-progress";
// Type-only imports: concrete classes live in core/. Imported as types so
// types.ts stays free of runtime dependencies.
import type { SoundEffect } from "./content/sound-effects";
import type { EntityManager } from "./core/entity-manager";
import type { TileSource } from "./core/tile-source";

// ========================================
// Tile Types and Definitions
// ========================================

export enum TileType {
  WALL = 0,
  FLOOR = 1,
  DOOR_CLOSED = 2,
  DOOR_OPEN = 3,
  DOOR_LOCKED = 4,
  STAIRS_DOWN = 5,
  STAIRS_UP = 6,
  HOLE = 7,
  ASPHALT = 8,
  SIDEWALK = 9,
  GRASS = 10,
  WEEDS = 11,
  PARK_PATH = 12,
  TREE = 13,
  BUILDING = 14,
  FENCE = 15,
  RUBBLE = 16,
  /** A wall deployed from a holowall item: solid, opaque, and indestructible. */
  HOLOWALL = 17,
  /** A streetlight fixture: walkable, casts a warm glow. Surface-only source. */
  LIGHT = 18,
  /** Static water terrain: blocks walking, remains transparent to sight. */
  WATER_SHALLOW = 19,
  WATER_DEEP = 20,
  WATER_RIVER = 21,
}

export interface TileDefinition {
  ch: string;
  color: string;
  bg: string;
  block: boolean;
  opaque: boolean;
}

// ========================================
// Entity Types
// ========================================

export enum EntityKind {
  VEHICLE = "vehicle",
  PLAYER = "player",
  MONSTER = "monster",
  BULLET = "bullet",
  ITEM = "item",
  EXPLOSIVE = "explosive",
}

export enum MonsterType {
  MUTANT = "mutant",
  RAT = "rat",
  SKULKER = "skulker",
  UTILITY_BOT = "utility-bot",
  // New creatures (see src/engine/content/monster-defs.ts for stats/behavior).
  GIANT_SPIDER = "giant-spider",
  WILD_DOG = "wild-dog",
  ICKY_LUMP = "icky-lump",
  SNAGGLEPUSS = "snagglepuss",
  FLUTTERBANG = "flutterbang",
  MOPPET = "moppet",
  CYBERCOP = "cybercop",
  ZYTH = "zyth",
  TRI_CORNE = "tri-corne",
  TENTACULAR_HORROR = "tentacular-horror",
  TERRORIST_COLLABORATOR = "terrorist-collaborator",
  DREADNAUGHT = "dreadnaught",
  // Peaceful settlement actor — non-combat; carries social/interactable state.
  WORKSHOP_BUILDER = "workshop-builder",
}

export enum ItemType {
  PISTOL = "pistol",
  AMMO = "ammo",
  MEDKIT = "medkit",
  KEYCARD = "keycard",
  GRENADE = "grenade",
  LAND_MINE = "land-mine",
  CTDM = "ctdm",
  POWERCELL = "powercell",
  // New items (see src/engine/content/item-defs.ts for metadata/behavior).
  BUTCHER_KNIFE = "butcher-knife",
  LASER_PISTOL = "laser-pistol",
  GYROJET_SMG = "gyrojet-smg",
  GYROJET_SHOTGUN = "gyrojet-shotgun",
  MACRO_METAL_SWORD = "macro-metal-sword",
  VIBRA_SWORD = "vibra-sword",
  HOE = "hoe",
  WATERING_CAN = "watering_can",
  CORN_SEED = "corn_seed",
  POTATO_SEED = "potato_seed",
  CORN = "corn",
  POTATO = "potato",
  GARDEN_CHOWDER = "garden-chowder",
  PICKAXE = "pickaxe",
  MACROMETAL_JACKET = "macrometal-jacket",
  TRI_CORNE_HAT = "tri-corne-hat",
  PANIC_BUTTON = "panic-button",
  HOLOWALL = "holowall",
  BONE = "bone",
  COOKIE = "cookie",
  BLACK_PILL = "black-pill",
  COIN = "coin",
  ROCK = "rock",
  RUBBLE_CHUNK = "rubble-chunk",
  TRASH = "trash",
  METAL_SCRAPS = "metal-scraps",
  VENDING_MACHINE = "vending-machine",
  /** Held tool that mines walls into placeable blocks and places them back. */
  MATTER_MANIPULATOR = "matter-manipulator",
  /** Placeable blocks/fixtures recovered by mining (see content/block-defs.ts). */
  WALL_BLOCK = "wall-block",
  BUILDING_BLOCK = "building-block",
  FENCE_BLOCK = "fence-block",
  DOOR = "door",
  TREE_ITEM = "tree-item",
  LIGHT_FIXTURE = "light-fixture",
  /** A captured static-water cell placed by the Matter Manipulator. */
  WATER = "water",
}

export enum WeaponType {
  MELEE = "melee",
  PISTOL = "pistol",
  GRENADE = "grenade",
  LAND_MINE = "land-mine",
  // New ranged firing modes.
  LASER = "laser",
  SMG = "smg",
  SHOTGUN = "shotgun",
}

export type MultiplayerMode = "offline" | "online";
export type LevelKind = "outside" | "dungeon";

interface MultiplayerState {
  mode: MultiplayerMode;
  localPlayerId: string;
}

// ========================================
// Entity Interfaces
// ========================================

// Note: Entity types now reference class instances from entity factories
// The x, y properties are getters that return gridX, gridY
// Actual entities extend GameObject with worldX, worldY as source of truth

/** Authored social identity for an actor that can be talked to. */
export interface SocialComponent {
  /** Key into `SOCIAL_DEFS` for name, voice, and dialogue. */
  defId: string;
}

/** What the player may do when interacting with an actor. */
export type InteractAffordance = "talk";

export interface InteractableComponent {
  affordances: InteractAffordance[];
}

export type AgentGoal =
  | "idle"
  | "work"
  | "follow"
  | "flee"
  | "converse"
  | "companion"
  | "eat"
  | "sleep"
  | "socialize"
  | "help";

export interface AgentDecisionScore {
  goal: AgentGoal;
  score: number;
  reason: string;
}

/** One errand: go somewhere, then do something there until it is finished. */
export interface AgentActivity {
  kind: "repair" | "tend" | "eat" | "sleep" | "socialize" | "help";
  targetX: number;
  targetY: number;
  /** The actor being helped, for activities aimed at someone. */
  targetId?: string;
  /** Absent while still on the way. */
  underway?: boolean;
  /** Last cell reached and when, so a stuck walker can give up. */
  progress?: { cell: number; tick: number };
}

/** Bodily and social needs. Each runs from 0 (desperate) to 100 (content). */
export interface NeedsComponent {
  energy: number;
  food: number;
  company: number;
  /** World-clock time, in hours since day 0, that these values describe. */
  asOfHour: number;
}

/** Daily routine, authored in `ROUTINE_DEFS`. */
export interface RoutineComponent {
  defId: string;
}

/** Persisted, inspectable decision state for an entity that chooses actions. */
export interface AgentComponent {
  /** Advances only when this actor makes a new goal decision. */
  decisionEpoch: number;
  /** Earliest simulation tick at which the current goal may be reconsidered. */
  nextDecisionTick: number;
  currentGoal: AgentGoal;
  /** What the actor is doing about its goal, if the goal has a destination. */
  activity?: AgentActivity;
  /** Ordinary activity set aside by an interruption, to be picked up again. */
  suspended?: { goal: AgentGoal; activity: AgentActivity };
  /** Destinations that recently failed, with a growing wait before a retry. */
  blocked?: { key: string; attempts: number; retryTick: number }[];
  /** Entity this actor is currently running from. */
  threatId?: string;
  /** Last scored candidates, retained for the development inspector. */
  lastDecision?: {
    tick: number;
    selected: AgentGoal;
    candidates: AgentDecisionScore[];
  };
}

/** Stable authored work/home information; it does not change with stance. */
export interface OccupationComponent {
  type: "builder";
  home: {
    worldSpaceId: string;
    worldPlaneId: string;
    x: number;
    y: number;
  };
  workRadius: number;
}

/**
 * Durable, per-(player,speaker) narrative facts — met, one-time gifts, and
 * remembered dialogue choices. Kept per player (NOT on the entity, NOT inferred
 * from relationship numbers) so multiplayer players have independent histories.
 */
export interface SocialFacts {
  /** Boolean facts: "met", "receivedGear", and any authored fact names. */
  flags?: Record<string, boolean>;
  /** Remembered choices, keyed by dialogue node id → chosen choice id. */
  choices?: Record<string, string>;
  /** Free-form remembered strings (e.g. the name the player gave). */
  notes?: Record<string, string>;
}

/**
 * A live, server-authoritative conversation between one player and one speaker.
 * `availableChoices` are NOT stored here — they are derived from the dialogue
 * graph and current conditions each time the view is built.
 */
export interface ConversationSession {
  playerId: string;
  speakerId: string;
  dialogueId: string;
  nodeId: string;
  /** Bumped on every advance; commands carry the revision they expect. */
  revision: number;
}

export interface DialogueChoiceView {
  id: string;
  label: string;
}

/** The resolved conversation view for the local player (for the dialogue UI). */
export interface ConversationView {
  speakerId: string;
  speakerName: string;
  /** SPRITE_COORDS key used to draw the speaker portrait. */
  portraitKey: string;
  text: string;
  choices: DialogueChoiceView[];
  /** Show a response-free Next action instead of choice buttons. */
  canContinue: boolean;
  /** Whether this node accepts a typed free-text response. */
  allowFreeText: boolean;
  freeTextPrompt?: string;
  revision: number;
}

/** A stable, non-blocking sign placement on a world plane. */
export interface SignPlacement {
  /** Stable world-local identity used by saves and network deltas. */
  id: string;
  /** Key into the data-driven sign definition registry. */
  definitionId: string;
  /** Grid position of the sign's planted post or wall mount. */
  x: number;
  y: number;
}

/** The private presentation view opened by one player reading a sign. */
export interface SignView {
  id: string;
  title: string;
  text: string;
  /** Semantic artwork key for the client reader treatment. */
  artKey: string;
  activity?: "crafting" | "shipyard" | "flight-services";
  /** Present when the reader is showing the gravestones on one cell. */
  memorial?: { x: number; y: number; entries: MemorialEntryView[] };
}

/** One lasting, non-blocking gravestone. Holds public facts only. */
export interface Memorial {
  id: string;
  /** The remembered player, who alone may remove the stone. */
  playerId: string;
  name: string;
  cause: string;
  /** Grid position of the final death location on the owning plane. */
  x: number;
  y: number;
  /** Simulation tick of the death on the owning plane. */
  tick: number;
  /** Shared world clock at the death, which dates the stone. */
  clockTicks: number;
  depth: number;
  score: number;
}

export interface MemorialEntryView {
  id: string;
  name: string;
  text: string;
  /** Whether the reading player may remove this stone. */
  owned: boolean;
}

export interface BaseEntity {
  id: string;
  kind: EntityKind;
  /**
   * Derived grid X coordinate.
   * Do not assign this; mutate {@link worldX} instead.
   */
  readonly gridX: number;
  /**
   * Derived grid Y coordinate.
   * Do not assign this; mutate {@link worldY} instead.
   */
  readonly gridY: number;
  nextActTick?: number;

  /**
   * Continuous world X coordinate in pixels.
   * This is the authoritative source of truth for entity position.
   */
  worldX: number;
  /**
   * Continuous world Y coordinate in pixels.
   * This is the authoritative source of truth for entity position.
   */
  worldY: number;
  prevWorldX: number;
  prevWorldY: number;

  // Velocity
  velocityX: number;
  velocityY: number;

  // Facing direction
  facingAngle: number;

  // Physics body (set and managed by physics system)
  physicsBody?: any; // Body from detect-collisions

  // Optional actor components (see docs/ACTORS-AND-SOCIAL-SYSTEMS.md). Absent on
  // ordinary entities; present on actors that participate socially.
  /** Authored social identity — present on talkable actors. */
  social?: SocialComponent;
  /** Interaction affordances — present on interactable actors. */
  interactable?: InteractableComponent;
  /** Optional goal/activity decision state. */
  agent?: AgentComponent;
  /** Stable authored job and home/work region. */
  occupation?: OccupationComponent;
  /** Tiredness, hunger and loneliness, for actors that feel them. */
  needs?: NeedsComponent;
  /** Reference to an authored daily routine. */
  routine?: RoutineComponent;
  /** Peaceful actors never initiate combat (civilians, won-over creatures). */
  peaceful?: boolean;
}

export const RARITIES = ["common", "epic", "legendary"] as const;
export type Rarity = (typeof RARITIES)[number];
export type GearType = ItemType.MACROMETAL_JACKET | ItemType.TRI_CORNE_HAT;
export type EquipmentSlot = "armor" | "helmet";

export interface GearItem {
  type: GearType;
  rarity: Rarity;
}

export interface InventorySlot {
  type: ItemType | null;
  rarity?: Rarity;
}

export const INVENTORY_BAR_SIZE = 12;
const INVENTORY_EXTENDED_ROWS = 2;
export const INVENTORY_TOTAL_SLOTS =
  INVENTORY_BAR_SIZE * (1 + INVENTORY_EXTENDED_ROWS); // 36

/**
 * Items that stack as a count instead of taking a unique inventory slot.
 *
 * Iterate this when order matters; use `STACKABLE_ITEMS_SET` for membership
 * tests. The set is derived from this array, so the two cannot drift.
 */
export const STACKABLE_ITEMS: ItemType[] = [
  ItemType.CORN_SEED,
  ItemType.POTATO_SEED,
  ItemType.CORN,
  ItemType.POTATO,
  ItemType.GARDEN_CHOWDER,
  ItemType.AMMO,
  ItemType.GRENADE,
  ItemType.LAND_MINE,
  ItemType.KEYCARD,
  ItemType.POWERCELL,
  ItemType.MEDKIT,
  // New stackable collectibles (counts tracked in Player.itemCounts).
  ItemType.BONE,
  ItemType.COOKIE,
  ItemType.COIN,
  ItemType.ROCK,
  ItemType.RUBBLE_CHUNK,
  ItemType.TRASH,
  ItemType.METAL_SCRAPS,
  ItemType.HOLOWALL,
  ItemType.WALL_BLOCK,
  ItemType.BUILDING_BLOCK,
  ItemType.FENCE_BLOCK,
  ItemType.DOOR,
  ItemType.TREE_ITEM,
  ItemType.LIGHT_FIXTURE,
  ItemType.WATER,
];

/** Membership-test view of {@link STACKABLE_ITEMS}. */
export const STACKABLE_ITEMS_SET: ReadonlySet<ItemType> = new Set<ItemType>(
  STACKABLE_ITEMS,
);

export interface Player extends BaseEntity {
  repairKit?: boolean;
  pilot?: PilotProgress;
  kind: EntityKind.PLAYER;
  /** Public multiplayer name, stamped by the authoritative server. */
  displayName?: string;
  hpMax: number;
  hp: number;
  /** Whether the player is currently resting and recovering health. */
  resting: boolean;
  /** Simulation tick at which the next resting heal should occur. */
  restNextHealTick?: number;
  sight: number;
  weapon: WeaponType;
  ammo: number;
  ammoReserve: number;
  keys: number;
  score: number;
  grenades: number;
  landMines: number;
  hasCTDM: boolean;
  ctdmEnabled: boolean;
  /** Whether the player has found the Matter Manipulator tool. */
  hasMatterManipulator: boolean;
  /** Whether the Matter Manipulator is currently equipped/active (F to toggle). */
  matterManipulatorActive: boolean;
  inventorySlots: InventorySlot[];
  selectedBarSlot: number;
  /** Counts for miscellaneous stackable items (coins, bones, rocks, ...). */
  wateringCanWater?: number;
  itemCounts: Partial<Record<ItemType, number>>;
  /** Innate flat damage reduction, before worn equipment. */
  armor: number;
  equipment?: Partial<Record<EquipmentSlot, GearItem>>;
  /** Laser weapon charge (drains per shot, refilled by power cells). */
  laserCharge: number;
  laserChargeMax: number;
  /** Panic-button charge (consumed on warp, refilled by power cells). */
  panicCharge: number;
  panicChargeMax: number;
  /** Runtime/save guard preventing duplicate death inventory drops. */
  inventoryDroppedOnDeath?: boolean;
  /** Floors crossed in the current unbroken fall; cleared on solid-ground impact. */
  fallDistance?: number;
  /** While `sim.nowTick < slowUntilTick`, the player moves at reduced speed. */
  slowUntilTick?: number;
  /** Cosmetic reload/recharge quips are suppressed until this simulation tick. */
  weaponReloadCalloutReadyTick?: number;
  /** Cosmetic depleted-weapon quips are suppressed until this simulation tick. */
  weaponDepletedCalloutReadyTick?: number;
}

export interface TriCorneBehavior {
  hostileUntilTick?: number;
  grazeReadyTick?: number;
  graze?: { x: number; y: number; untilTick: number };
  flight?: { x: number; y: number; untilTick: number; fromShot?: boolean };
}

export interface Monster extends BaseEntity {
  kind: EntityKind.MONSTER;
  type: MonsterType;
  hpMax: number;
  hp: number;
  dmg: number;
  /** Persisted grazing and escape behavior of the permanent surface herd. */
  triCorne?: TriCorneBehavior;
  grenades: number;
  landMines: number;
  bullets: number;
  /** Primary weapon equipped by weapon-adaptive monsters. */
  equippedWeapon?: ItemType;
  /** Remaining charge for an equipped laser pistol. */
  laserCharge?: number;
  carriedItems: CarriedItem[];
  alertLevel?: number;
  lastKnownPlayerX?: number;
  lastKnownPlayerY?: number;
  lastAttackerId?: string;
  /** Befriended (e.g. a dog given a bone): fights for and follows its owner. */
  friendly?: boolean;
  /** Player id this creature is loyal to (when friendly). */
  ownerId?: string;
  /** Player-given name (shown in the log for a friendly pet's actions). */
  name?: string;
  /** Current pursuit target used to pace Wild Dog vocalizations. */
  dogVocalTargetId?: string;
  /** Simulation tick of this Wild Dog's most recent vocalization. */
  lastDogVocalTick?: number;
  /** Last time this creature voiced noticing a player. */
  lastAlertVoiceTick?: number;
  /** Simulation tick of this friendly dog's most recent whimper. */
  lastDogWhimperTick?: number;
  /** Simulation tick of this Snagglepuss's most recent ambient mutter. */
  lastSnagglepussMutterTick?: number;
  /** Whether this Giant Spider was within ambient-audio range last update. */
  spiderAmbienceNearby?: boolean;
  /** Simulation tick of this Giant Spider's most recent ambient sound. */
  lastSpiderAmbienceTick?: number;
  /** Whether this Icky Lump was approaching within audio range last update. */
  ickyLumpMovementNearby?: boolean;
  /** Simulation tick of this Icky Lump's most recent movement sound. */
  lastIckyLumpMovementTick?: number;
  /** Simulation tick when this Dreadnaught should next emit ambience. */
  nextDreadnaughtAmbienceTick?: number;
  /** Simulation tick when this Flutterbang should next emit ambience. */
  nextFlutterbangAmbienceTick?: number;
  /** A thief (snagglepuss/moppet) that grabbed loot is now running away. */
  fleeing?: boolean;
  /** Player this thief most recently stole from. */
  fleeingFromPlayerId?: string;
}

export interface CarriedItem {
  type: ItemType;
  rarity?: Rarity;
  amount?: number;
  heal?: number;
}

export interface Item extends BaseEntity {
  kind: EntityKind.ITEM;
  type: ItemType;
  rarity?: Rarity;
  name: string;
  amount?: number;
  heal?: number;
  /** Whether this item was created from a player's death inventory. */
  deathDrop?: boolean;
  /** Deliberately tossed by a player and collected only on request. */
  manualPickup?: boolean;
}

export type ProjectileType = "bullet" | "laser";

export interface BeamPoint {
  x: number;
  y: number;
}

export interface Bullet extends BaseEntity {
  kind: EntityKind.BULLET;
  damage: number;
  ownerId: string;
  maxDistance: number;
  traveledDistance: number;
  fuseSeconds: number;
  ricochetCount: number;
  maxRicochets: number;
  ownerGraceSeconds: number;
  projectileType?: ProjectileType;
  trailPoints?: BeamPoint[];
}

export interface Explosive extends BaseEntity {
  kind: EntityKind.EXPLOSIVE;
  type: ItemType.GRENADE | ItemType.LAND_MINE;
  armed: boolean;
  fuseTicks?: number;
  ownerId?: string;
  ignoreOwnerTicks?: number;
  targetWorldX?: number;
  targetWorldY?: number;
  landingWorldX?: number;
  landingWorldY?: number;
  hasLanded: boolean;
  landingBounceCooldownTicks: number;
  ricochetCount: number;
}

export interface Effect {
  id: string;
  type: "explosion" | "spark" | "hit_flash" | "laser_beam" | "water_splash";
  worldX: number;
  worldY: number;
  ageTicks: number;
  durationTicks: number;
  velocityX?: number;
  velocityY?: number;
  entityId?: string;
  beamPoints?: BeamPoint[];
}

export type Entity =
  | import("./entities/vehicle-entity").VehicleEntity
  | Player
  | Monster
  | Item
  | Bullet
  | Explosive;

/** A sound queued by the simulation, optionally positioned in the game world. */
export interface SoundCue {
  effect: SoundEffect;
  worldX?: number;
  worldY?: number;
  sourceId?: string;
  /** When set, only these players hear the cue. */
  audiencePlayerIds?: string[];
  /** Overrides the normal 18-tile spatial-audio falloff distance. */
  maxDistancePx?: number;
  /** Volume retained at and beyond maxDistancePx, from 0 to 1. */
  minimumVolumeScale?: number;
}

/** Visual emphasis used when several world callouts compete for screen space. */
export type WorldCalloutPriority = "ambient" | "normal" | "urgent";

/** Semantic reaction artwork selected by the presentation layer. */
export type WorldReactionId = "gasp" | "pow" | "surprise" | "heart";

interface WorldCalloutBase {
  id: string;
  speakerId?: string;
  worldX: number;
  worldY: number;
  priority: WorldCalloutPriority;
  /** When present, only these players should receive the callout. */
  audiencePlayerIds?: string[];
}

export interface WorldTextCallout extends WorldCalloutBase {
  kind: "speech" | "thought";
  text: string;
}

export interface WorldReactionCallout extends WorldCalloutBase {
  kind: "reaction";
  reactionId: WorldReactionId;
}

/** Ephemeral, world-anchored presentation emitted by simulation or players. */
export type WorldCallout = WorldTextCallout | WorldReactionCallout;

/** Short, screen-anchored feedback emitted for one or more players. */
export interface PlayerAlert {
  message: string;
  durationMs?: number;
  /** When present, only these players should receive the alert. */
  audiencePlayerIds?: string[];
}

// ========================================
// Simulation System (NEW)
// ========================================

// Time scaling constants
export const SLOWMO_SCALE = 0.05; // 5% speed during slowdown
export const REAL_TIME_SPEED = 1.0; // 100% base speed for real-time
export const TIME_SCALE_TRANSITION_SPEED = 0.05; // Interpolation speed per frame
// Multiplayer runs at a fixed, slightly-relaxed real-time pace (no CTDM).
export const ONLINE_TIME_SCALE = 0.8;
/** Offline speed whenever the CTDM is not slowing time. */
export const OFFLINE_TIME_SCALE = 0.85;

export interface SimulationState {
  nowTick: number;
  mode: "PLANNING" | "REALTIME";
  timeScale: number; // Current time scale (0.01 to 1.0)
  targetTimeScale: number; // Desired time scale for smooth transitions
  accumulatorMs: number;
  lastFrameMs: number;
  pauseReasons: Set<string>;
}

export enum CommandType {
  MOVE = "MOVE",
  MELEE = "MELEE",
  FIRE = "FIRE",
  WAIT = "WAIT",
  PICKUP = "PICKUP",
  INTERACT = "INTERACT",
  RELOAD = "RELOAD",
  DESCEND = "DESCEND",
  ASCEND = "ASCEND",
  REPAIR = "REPAIR",
  /** Left-click: use whatever item is active (fire, eat, throw, place, ...). */
  USE_ITEM = "USE_ITEM",
  /** Matter Manipulator: mine the targeted wall back into a placeable block. */
  BUILD = "BUILD",
  DISMANTLE = "DISMANTLE",
  MINE = "MINE",
  /** Matter Manipulator: place a wall block from the inventory at a tile. */
  PLACE_BLOCK = "PLACE_BLOCK",
  /** Matter Manipulator: raise or lower one semantic terrain cell. */
  HARVEST = "HARVEST",
  CRAFT = "CRAFT",
  REMOVE_MEMORIAL = "REMOVE_MEMORIAL",
  BUY_HULL = "BUY_HULL",
  PORT_SERVICE = "PORT_SERVICE",
  EQUIPMENT = "EQUIPMENT",
  DISCARD_ITEM = "DISCARD_ITEM",
  SHAPE_TERRAIN = "SHAPE_TERRAIN",
  /** Pick a dialogue choice (or submit free text) in the active conversation. */
  DIALOGUE_CHOICE = "DIALOGUE_CHOICE",
  /** Leave the active conversation. */
  DIALOGUE_LEAVE = "DIALOGUE_LEAVE",
}

export interface Command {
  id: string;
  tick: number;
  actorId: string;
  type: CommandType;
  data: CommandData;
  priority: number;
  source: "PLAYER" | "AI" | "SYSTEM";
}

export type CommandData =
  | { type: "MOVE"; dx: number; dy: number }
  | { type: "MELEE"; targetId: string }
  | {
      type: "FIRE";
      dx: number;
      dy: number;
      weapon?: WeaponType;
      targetWorldX?: number;
      targetWorldY?: number;
    }
  | { type: "WAIT" }
  | { type: "PICKUP"; itemId?: string }
  | {
      type: "INTERACT";
      x: number;
      y: number;
      targetId?: string;
      resetCar?: boolean;
      exact?: boolean;
    }
  | { type: "RELOAD" }
  | { type: "DESCEND" }
  | { type: "ASCEND" }
  | { type: "REPAIR"; x: number; y: number }
  | {
      type: "USE_ITEM";
      dx: number;
      dy: number;
      targetWorldX?: number;
      targetWorldY?: number;
    }
  | {
      type: "BUILD";
      tileX: number;
      tileY: number;
      blueprint: string;
      rotation: number;
    }
  | { type: "DISMANTLE"; tileX: number; tileY: number; buildingId: string }
  | { type: "MINE"; tileX: number; tileY: number }
  | { type: "PLACE_BLOCK"; tileX: number; tileY: number; itemType: ItemType }
  | { type: "HARVEST"; tileX: number; tileY: number }
  | { type: "CRAFT"; recipeId: string }
  | { type: "REMOVE_MEMORIAL"; memorialId: string }
  | { type: "BUY_HULL"; hull: HullId }
  | PortAction
  | { type: "EQUIPMENT"; slot: EquipmentSlot; inventoryIndex: number | null }
  | {
      type: "DISCARD_ITEM";
      inventoryIndex: number;
      itemType: ItemType;
      rarity: Rarity;
      destination: "ground" | "trash";
    }
  | { type: "SHAPE_TERRAIN"; tileX: number; tileY: number; delta: -1 | 1 }
  | {
      type: "DIALOGUE_CHOICE";
      choiceId: string;
      freeText?: string;
      expectedRevision: number;
    }
  | { type: "DIALOGUE_LEAVE"; expectedRevision: number };

export enum EventType {
  DAMAGE = "DAMAGE",
  DEATH = "DEATH",
  EXPLOSION = "EXPLOSION",
  MESSAGE = "MESSAGE",
  DOOR_OPEN = "DOOR_OPEN",
  PICKUP_ITEM = "PICKUP_ITEM",
  PLAYER_DEATH = "PLAYER_DEATH",
  NPC_TALK = "NPC_TALK",
  SIGN_READ = "SIGN_READ",
}

export interface GameEvent {
  id: string;
  type: EventType;
  data: EventData;
  cause?: string;
  depth: number;
}

export type EventData =
  | {
      type: "DAMAGE";
      targetId: string;
      amount: number;
      sourceId?: string;
      fromExplosion?: boolean;
      suppressHitSound?: boolean;
      attack?: "melee" | "projectile";
      knockbackX?: number;
      knockbackY?: number;
      knockbackDistance?: number;
    }
  | {
      type: "DEATH";
      entityId: string;
      fromExplosion?: boolean;
      sourceId?: string;
    }
  | { type: "EXPLOSION"; x: number; y: number; radius: number; damage: number }
  | { type: "MESSAGE"; message: string }
  | { type: "DOOR_OPEN"; x: number; y: number }
  | { type: "PICKUP_ITEM"; actorId: string; itemId: string }
  | { type: "PLAYER_DEATH"; playerId: string; deathCause?: string }
  | { type: "NPC_TALK"; npcId: string; message: string }
  | { type: "SIGN_READ"; playerId: string; signId: string };

// ========================================
// Map and Room Types
// ========================================

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DungeonData {
  map: TileType[];
  width: number;
  height: number;
  floorVariant: number;
  wallSet: WallSet;
  start: [number, number];
  stairsDown: [number, number];
  rooms: Room[];
}

// ========================================
// Game State
// ========================================

export interface GameState {
  depth: number;
  worldSpaceId: string;
  worldPlaneId: string;
  levelKind: LevelKind;
  mapWidth: number;
  mapHeight: number;
  floorVariant: number;
  wallSet: WallSet;
  /** Durable per-game seed for deterministic keyed rolls (never changes). */
  simulationSeed: number;
  mapDirty: boolean;
  /**
   * Canonical tile accessor. Generated levels expose their WorldPlane here.
   * Do not reintroduce scalar runtime maps or editor IDs as gameplay state.
   *
   * Reads go through this field. **Writes go through the helpers in
   * `utils/state-tiles.ts`** — `setStateTile`, `setStateTileAtIndex` and
   * `editStateCell` — because each one records the touched index in
   * {@link GameState.changedTiles}, which both hosts that step the simulation
   * (the client loop and the multiplayer server) drain every tick to reconcile
   * the affected colliders through `Physics.updateTile`. Calling `setTile` on
   * this source directly changes the tile but leaves the collider stale, so a
   * destroyed wall keeps blocking and a newly placed one stays walkable. Only
   * convention enforces this; all nine runtime write sites use a helper today.
   * Generators write to the plane directly, which is safe because they run
   * before `Physics.rebuildAll` builds the colliders for the new level.
   */
  tiles: TileSource;
  /** Authoritative compositional storage for the active world plane. */
  worldPlane: import("./core/world-plane").WorldPlane;
  portals: import("./core/world-space").WorldPortal[];
  /** Sparse authored/generated signs; signs never alter tile collision. */
  signs: SignPlacement[];
  /** Lasting gravestones on this plane, independent of dropped loot. */
  memorials: Memorial[];
  /** Runtime-only sign reader views keyed by player id. */
  activeSignViews: Map<string, SignView>;
  visible: Set<number>;
  explored: Set<number>;
  accessible: Set<number>;
  enhancedVision: boolean;
  visibilityByPlayer: Map<string, Set<number>>;
  exploredByPlayer: Map<string, Set<number>>;
  /**
   * The active simulation entity array. Read freely; never mutate it here.
   *
   * Adds and removes go through {@link entityManager} — `push`, `splice`,
   * `filter`, or reassignment desync the id/item lookup indexes, the physics
   * bodies `Physics.syncEntityBodies` reconciles from spawn/remove diffs, and
   * the per-entity network deltas built from the same diffs.
   */
  entities: Entity[];
  /**
   * Owns entity add/remove and lifecycle tracking. Shares its array with
   * {@link entities} above (same reference, mutated in place). Runtime-only —
   * never serialized.
   */
  entityManager: EntityManager;
  /** World-level relationship store (per-pair affinity/fear/grievance). */
  relationships: import("./core/relationship-graph").RelationshipGraph;
  /** Active conversations, keyed by player id (one per player). */
  conversations: Map<string, ConversationSession>;
  /** Durable per-(player,speaker) narrative facts. */
  playerSocialFacts: Map<string, Map<string, SocialFacts>>;
  /** Stable prefab/authored spawn markers already consumed on this plane. */
  consumedSpawnMarkers: Set<string>;
  players: Player[];
  player: Player;
  stairsDown: [number, number];
  stairsUp: [number, number] | null;
  // Where a fresh player enters this level (same tile single-player starts on).
  // Network players spawn here so multiplayer matches single-player placement.
  playerStart: [number, number];
  story: string[];
  options: {
    fov: boolean;
    godMode: boolean;
  };
  effects: Effect[];
  multiplayer: MultiplayerState;
  // NEW: Simulation system
  sim: SimulationState;
  /** Date and time shared by every plane. Read it with `getWorldTime`. */
  clock: import("./core/world-clock").WorldClock;
  commandsByTick: Map<number, Command[]>;
  eventQueue: GameEvent[];
  /**
   * Offline-only intent flag signaling that a descent is pending for the local
   * player, set either by the descend command resolver or by a hole fall
   * (`triggerPlayerFall`).
   *
   * This is an intra-tick routing signal, not persistent state. The offline host
   * (`main.ts`) reads and clears this after the tick to execute the transition.
   * It is aborted (cleared) if the player dies during the same tick to prevent
   * warping a corpse, and the multiplayer server explicitly clears it because
   * it handles per-player migration differently.
   *
   * It also acts as an intra-tick guard in `processHoleFalls` to prevent
   * falling while a transition is already pending.
   */
  shouldDescend: boolean;
  /**
   * Offline-only intent flag signaling that an ascent is pending for the local
   * player, set by the ascend command resolver.
   *
   * Shares {@link GameState.shouldDescend}'s lifecycle — cleared by the offline
   * host after the tick, cleared on player death, and cleared every tick by the
   * multiplayer server — but has no intra-tick reader.
   */
  shouldAscend: boolean;
  /**
   * Grid coordinates of the source hole and exact vertical landing on the lower
   * plane. Solid landing terrain is excavated and connected rather than
   * relocating the player to stairs. Damage is applied after solid-ground impact.
   *
   * Set only by the hole-fall path (`triggerPlayerFall`); a descent through a
   * portal clears it instead, so it is absent for ordinary stair transitions.
   * Consumed and cleared by `Game.descend()`, and cleared on player death.
   * Unlike {@link GameState.shouldDescend}, the multiplayer server does **not**
   * clear it — inert there only because nothing on the server reads it. See
   * `docs/adr/0011-engine-to-host-transition-signals.md`.
   */
  descendTarget?: [number, number];
  /**
   * Portal the pending offline transition should travel through, set by both the
   * descend and ascend command resolvers.
   *
   * Consumed and cleared by `Game.descend()` / `Game.ascend()`, and cleared on
   * player death. Unlike {@link GameState.shouldDescend}, the multiplayer server
   * does **not** clear it — inert there only because nothing on the server reads
   * it. See `docs/adr/0011-engine-to-host-transition-signals.md`.
   */
  pendingPortalId?: string;
  /** Transient topology changes awaiting physics-collider synchronization. */
  changedTiles?: Set<number>;
  holeCreatedTiles?: Set<number>; // Track newly created holes for fall-through checks
  /** Sound effects queued during simulation for local or network playback. */
  pendingSounds: SoundCue[];
  /** Ephemeral screen alerts awaiting local presentation or network delivery. */
  pendingAlerts: PlayerAlert[];
  /** Ephemeral world callouts awaiting local presentation or network broadcast. */
  pendingCallouts: WorldCallout[];
  /** Development-only visual slice; never serialized into production saves. */
  terrainPrototype?: import("./systems/terrain/terrain-prototype").TerrainPrototypePlane;
  /**
   * Transient: id of a pet that just became friendly and is awaiting a name.
   * The client shows a naming modal (and pauses) when this is set, then clears
   * it. Not serialized.
   */
  pendingDogNaming?: string;
  /**
   * Transient: items that fell through a hole this tick. The Game harvests these
   * and deposits them onto the level below. Not serialized.
   */
  itemsFellThrough?: CarriedItem[];
}

// ========================================
// Serialized Save State
// ========================================

export interface SerializedState {
  playerStart: [number, number];
  /** Offline host flight layer and controlled actor, if the pilot is airborne. */
  offlineFlight?: { world: FlightState; actorId?: string };
  depth: number;
  worldSpaceId: string;
  worldPlaneId: string;
  levelKind: LevelKind;
  /** Durable per-game seed for deterministic keyed rolls. */
  simulationSeed: number;
  plane: SerializedWorldPlane;
  portals: import("./core/world-space").WorldPortal[];
  /** Shared sign placements on the active world plane. */
  signs: SignPlacement[];
  memorials: Memorial[];
  floorVariant: number;
  wallSet: WallSet;
  stairsDown: [number, number];
  stairsUp: [number, number] | null;
  player: Player;
  players: Player[];
  entities: Entity[];
  explored: number[];
  enhancedVision: boolean;
  godMode: boolean;
  exploredByPlayer: Record<string, number[]>;
  story: string[];
  relationships: import("./core/relationship-graph").SerializedRelationship[];
  /**
   * The LOCAL player's active conversation view, if any. Per-player: a full
   * serialize includes none; `serializeForPlayer` fills in only that player's.
   */
  conversation?: ConversationView;
  /** The local player's transient sign reader view, never part of saves. */
  activeSign?: SignView;
  /** The LOCAL player's social facts (per speaker). Per-player and private. */
  socialFacts?: Record<string, SocialFacts>;
  /** Stable spawn provenance already consumed on the active plane. */
  consumedSpawnMarkers: string[];
  levels: SerializedLevelState[];
  multiplayer: {
    mode: MultiplayerMode;
    localPlayerId: string;
  };
  /** Shared world clock in whole ticks. See `core/world-clock.ts`. */
  clock: { ticks: number };
  // NEW: Save simulation state
  sim: {
    nowTick: number;
    mode: "PLANNING" | "REALTIME";
    timeScale: number;
    targetTimeScale: number;
  };
  sounds: SoundCue[]; // Sound effects to play on receiving client
  alerts: PlayerAlert[]; // Ephemeral screen alerts for this snapshot only
  callouts: WorldCallout[]; // Ephemeral world callouts for this snapshot only
  effects: Effect[]; // Visual effects (explosions, etc.)
}

export interface SerializedLevelState {
  depth: number;
  worldSpaceId: string;
  worldPlaneId: string;
  levelKind: LevelKind;
  plane: SerializedWorldPlane;
  portals: import("./core/world-space").WorldPortal[];
  signs: SignPlacement[];
  memorials: Memorial[];
  floorVariant: number;
  wallSet: WallSet;
  stairsDown: [number, number];
  stairsUp: [number, number] | null;
  explored: number[];
  exploredByPlayer: Record<string, number[]>;
  entities: Entity[];
  consumedSpawnMarkers: string[];
  enhancedVision: boolean;
}

export type CropKind = "corn" | "potato";

/** Sparse cultivated soil and crop state, independent of visual frames. */
export interface FarmPlot {
  wetSeconds: number;
  crop?: {
    kind: CropKind;
    stage: "seed" | "seedling" | "small" | "medium" | "full" | "ripe" | "dead";
    growthSeconds: number;
    drySeconds: number;
    harvests: number;
  };
}

export interface SerializedWorldPlane {
  buildings?: import("./content/buildings").BuildingPlacement[];
  plots?: Array<[number, FarmPlot]>;
  farmSubsecondTicks?: number;
  width: number;
  height: number;
  ground: number[];
  structure: number[];
  fixture: number[];
  elevation: number[];
  damage: number[];
}

// ========================================
// Constants
// ========================================

export const MAP_WIDTH = 64;
export const MAP_HEIGHT = 36;
export const OUTSIDE_MAP_WIDTH = 128;
export const OUTSIDE_MAP_HEIGHT = 72;

export type WallSet =
  | "concrete"
  | "wood"
  | "greenhouse"
  | "stone"
  | "regolith"
  | "sandstone";

/**
 * Cumulative damage thresholds (in hits) that drive tile rendering states.
 *
 * - 0–2: no visible damage
 * - 3–5: light damage (first damaged sprite/overlay)
 * - 6–8: heavy damage (second, more damaged sprite/overlay)
 *
 * Values at or above *_MAX_DAMAGE should be treated as fully destroyed.
 */
export const WALL_DAMAGE_THRESHOLDS = [3, 6];
export const WALL_MAX_DAMAGE = 9;
export const FLOOR_DAMAGE_THRESHOLDS = [3, 6];
export const FLOOR_MAX_DAMAGE = 9;
export const HOLE_FALL_DAMAGE = 3;

export const CELL_CONFIG = {
  w: 32,
  h: 32,
  padX: 16,
  padY: 16,
};

export const TILE_DEFINITIONS: Record<TileType, TileDefinition> = {
  [TileType.WALL]: {
    ch: "#",
    color: "#2b3342",
    bg: "#0b0e12",
    block: true,
    opaque: true,
  },
  [TileType.FLOOR]: {
    ch: "·",
    color: "#2c89c9",
    bg: "#0b0e12",
    block: false,
    opaque: false,
  },
  [TileType.DOOR_CLOSED]: {
    ch: "+",
    color: "#caa472",
    bg: "#0b0e12",
    block: true,
    opaque: true,
  },
  [TileType.DOOR_OPEN]: {
    ch: "/",
    color: "#caa472",
    bg: "#0b0e12",
    block: false,
    opaque: false,
  },
  [TileType.DOOR_LOCKED]: {
    ch: "×",
    color: "#d08770",
    bg: "#0b0e12",
    block: true,
    opaque: true,
  },
  [TileType.STAIRS_DOWN]: {
    ch: ">",
    color: "#7bd88f",
    bg: "#0b0e12",
    block: false,
    opaque: false,
  },
  [TileType.STAIRS_UP]: {
    ch: "<",
    color: "#7bd88f",
    bg: "#0b0e12",
    block: false,
    opaque: false,
  },
  [TileType.HOLE]: {
    ch: "O",
    color: "#14171d",
    bg: "#0b0e12",
    block: false,
    opaque: false,
  },
  [TileType.ASPHALT]: {
    ch: ".",
    color: "#3b3f46",
    bg: "#16191e",
    block: false,
    opaque: false,
  },
  [TileType.SIDEWALK]: {
    ch: ".",
    color: "#8a8d83",
    bg: "#2c302d",
    block: false,
    opaque: false,
  },
  [TileType.GRASS]: {
    ch: ",",
    color: "#4f7b43",
    bg: "#1d2b1d",
    block: false,
    opaque: false,
  },
  [TileType.WEEDS]: {
    ch: '"',
    color: "#6f9b4f",
    bg: "#21321f",
    block: false,
    opaque: false,
  },
  [TileType.PARK_PATH]: {
    ch: ".",
    color: "#736d59",
    bg: "#2d2a22",
    block: false,
    opaque: false,
  },
  [TileType.TREE]: {
    ch: "T",
    color: "#496f34",
    bg: "#182316",
    block: true,
    opaque: true,
  },
  [TileType.BUILDING]: {
    ch: "#",
    color: "#586070",
    bg: "#171a20",
    block: true,
    opaque: true,
  },
  [TileType.FENCE]: {
    ch: "|",
    color: "#737b7f",
    bg: "#171a20",
    block: true,
    opaque: false,
  },
  [TileType.RUBBLE]: {
    ch: "%",
    color: "#6b6259",
    bg: "#211f1c",
    block: true,
    opaque: false,
  },
  [TileType.HOLOWALL]: {
    ch: "#",
    color: "#5fe7e7",
    bg: "#0b2a2c",
    block: true,
    opaque: true,
  },
  [TileType.LIGHT]: {
    ch: "!",
    color: "#ffd670",
    bg: "#2c302d",
    block: false,
    opaque: false,
  },
  [TileType.WATER_SHALLOW]: {
    ch: "~",
    color: "#58c7d8",
    bg: "#174e69",
    block: true,
    opaque: false,
  },
  [TileType.WATER_DEEP]: {
    ch: "≈",
    color: "#3da8c7",
    bg: "#123b59",
    block: true,
    opaque: false,
  },
  [TileType.WATER_RIVER]: {
    ch: "~",
    color: "#6bd8df",
    bg: "#174e69",
    block: true,
    opaque: false,
  },
};
