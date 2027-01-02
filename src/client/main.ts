import {
  findInteractionRoute,
  type ClickInteraction,
} from "./systems/click-interaction";
import {
  computeTargetPreview,
  TargetConstructionContext,
  TargetPreview,
} from "./systems/target-preview";
import { TargetReticle } from "./systems/target-reticle";
import { validFlightSave } from "../engine/flight/flight-save";
import {
  loadFlightHull,
  maxCargo,
  parkFlightHull,
} from "../engine/flight/flight-equipment";
import { cargoUnits } from "../engine/flight/port-services";
import {
  FlightDockId,
  FLIGHT_DOCKS,
  HullId,
} from "../engine/flight/flight-content";
import { atFlightPort } from "../engine/flight/pilot-progress";
import { FlightSession } from "./systems/flight-session";
import {
  createFlightPractice,
  createFlightSystem,
  FlightState,
  launchFlightShip,
  PRACTICE_BEACON,
} from "../engine/flight/flight-world";
import { InventoryDiscard } from "./systems/inventory-drag";
import { canTalkTo } from "../engine/systems/simulation/social";
import { ITEM_DEFS } from "../engine/content/item-defs";
import {
  getWaterTarget,
  inCropReach,
} from "../engine/systems/simulation/farming";
import { CommandPrompt } from "./systems/command-prompt";
import { DevelopmentCommands } from "./systems/development-commands";
import { wrapDelta } from "../engine/utils/wrap";
import { portalAt } from "../engine/core/world-space";
import { findReadableSign } from "../engine/systems/simulation/signs";
import {
  findReadableMemorials,
  memorialYieldsToTile,
} from "../engine/systems/simulation/memorials";
import { FrameProfiler } from "./systems/frame-profiler";
import {
  takeDevelopmentCheckpoint,
  writeDevelopmentCheckpoint,
} from "./systems/development-checkpoint";
import { Game } from "../engine/core/game";
import { GameLoop } from "../engine/core/game-loop";
import { isDebug, setDebug, toggleDebug } from "../engine/utils/debug";
import { GameEntity } from "../engine/entities/game-entity";
import { taurus, seated, TAURUS_ID } from "../engine/entities/vehicle-entity";
import { driveCar, DriveControls } from "../engine/systems/vehicle-motion";
import { inReach, syncRiders } from "../engine/systems/vehicle-seats";
import { InputCallbacks, InputHandler } from "./systems/input";
import { PLAYER_BASE_SPEED } from "../engine/utils/player-stats";
import { MouseTracker } from "./systems/mouse-tracker";
import { Music } from "./systems/music";
import { Physics } from "../engine/systems/physics";
import { TileSource } from "../engine/core/tile-source";
import {
  BuildKeyAction,
  KeyBindingAction,
  UserPreferences,
  keyCodeToLabel,
  loadPreferences,
  savePreferences,
} from "./systems/preferences";
import { Renderer } from "./systems/renderer";
import { MotionSmoother } from "./systems/motion-smoother";
import { isTouchDevice } from "./systems/touch-device";
import {
  TouchControls,
  type TouchButton,
  type TouchHost,
  type TouchTarget,
} from "./systems/touch-controls";
import { driveToward, steerToward } from "./systems/touch-steering";
import { WorldMap } from "./systems/world-map";
import { stepSimulationTick } from "../engine/systems/simulation/tick";
import {
  advanceWorldClock,
  DayPhase,
  getWorldTime,
  PHASE_START_HOURS,
  setWorldTime,
} from "../engine/core/world-clock";
import {
  enqueueCommand,
  resolveCommand,
} from "../engine/systems/simulation/commands";
import {
  SIM_DT_MS,
  REST_TIME_SCALE,
} from "../engine/systems/simulation/constants";
import {
  BLUEPRINTS,
  BuildingPlacement,
  buildingCells,
  buildingSize,
} from "../engine/content/buildings";
import {
  BuildingPreview,
  previewBuilding,
  withinManipulatorReach,
  dismantleProblem,
} from "../engine/systems/construction";
import { craftingIngredientCount } from "../engine/systems/simulation/crafting";
import {
  BuildPaletteInputs,
  ConstructionTool,
  buildPaletteView,
} from "./systems/construction-tool";
import { BuildPalette } from "./systems/build-palette";
import { Sound, SoundEffect } from "./systems/sound";
import { ambienceFor } from "./systems/audio/ambience";
import { placeCue } from "./systems/audio/cue-placement";
import { FootstepTracker } from "./systems/audio/footsteps";
import { installUiSounds } from "./systems/audio/ui-sounds";
import { TitleScreen } from "./systems/title-screen";
import { IntroStory } from "./systems/intro-story";
import { GameMenu } from "./systems/game-menu";
import { RetroWindowChrome } from "./systems/retro-window-chrome";
import {
  SaveSlotDialog,
  createSaveSlotRecord,
  deleteSaveSlot,
  hasSavedGame,
  readMostRecentSaveSlot,
  readSaveSlot,
  writeSaveSlot,
} from "./systems/save-slots";
import { UI } from "./systems/ui";
import { InventoryBar } from "./systems/inventory-bar";
import { HudLayout } from "./systems/hud-layout";
import { FirstPlayTour } from "./systems/first-play-tour";
import { CharacterModal, ModalTab } from "./systems/character-modal";
import {
  CELL_CONFIG,
  CommandData,
  CommandType,
  EntityKind,
  GameState,
  INVENTORY_TOTAL_SLOTS,
  INVENTORY_BAR_SIZE,
  ItemType,
  MonsterType,
  MultiplayerMode,
  PlayerAlert,
  Player,
  REAL_TIME_SPEED,
  SoundCue,
  SLOWMO_SCALE,
  TileType,
  TIME_SCALE_TRANSITION_SPEED,
  WeaponType,
  WorldCallout,
} from "../engine/types";
import {
  getWeaponForSlot,
  swapInventorySlots,
} from "../engine/utils/inventory";
import {
  isPlaceableItem,
  minedItemForTile,
} from "../engine/content/block-defs";
import { itemName } from "../engine/content/item-defs";
import { idxFor, inBoundsFor } from "../engine/utils/helpers";

function weaponToItemType(weapon: WeaponType): ItemType | null {
  switch (weapon) {
    case WeaponType.PISTOL:
      return ItemType.PISTOL;
    case WeaponType.GRENADE:
      return ItemType.GRENADE;
    case WeaponType.LAND_MINE:
      return ItemType.LAND_MINE;
    default:
      return null;
  }
}
import {
  MultiplayerConfig,
  getMultiplayerConfigFromUrl,
} from "../engine/utils/multiplayer";
import { findPathToClosestReachable } from "../engine/utils/pathfinding";
import { nearestWrappedImage, wrapValue } from "../engine/utils/wrap";
import { MultiplayerClient } from "../net/multiplayer-client";
import { NetworkAction, networkWorldKey } from "../net/protocol";
import {
  emitWorldTextCallout,
  sanitizeWorldCalloutText,
} from "../engine/utils/world-callouts";
import { CalloutComposer, PlayerCalloutKind } from "./systems/callout-composer";
import { WorldCalloutManager } from "./systems/world-callout-manager";
import { DialoguePanel, DialoguePanelHandlers } from "./systems/dialogue-panel";
import { SignReader, SignReaderHandlers } from "./systems/sign-reader";

/**
 * Dark War - Main Entry Point
 *
 * Modern roguelike remake of Mission Thunderbolt (1992)
 * Features:
 * - Continuous fluid movement with physics-based collision
 * - CTDM threat-based time dilation in offline play
 * - Grid-based destructible terrain and holes
 * - Mouse aiming and shooting
 *
 * Architecture:
 * - 60Hz fixed timestep physics via GameLoop
 * - Event-driven simulation system
 * - Entity-Component pattern with continuous coordinates
 */

/** Matter Manipulator edits shared by offline commands and online actions. */
type WorldEditData = Extract<
  CommandData,
  { type: "MINE" | "PLACE_BLOCK" | "SHAPE_TERRAIN" | "BUILD" | "DISMANTLE" }
>;

/** What a construction-mode click would do at the cursor right now. */
type ConstructionTarget =
  | { kind: "none" }
  | { kind: "build"; preview: BuildingPreview }
  | {
      kind: "dismantle";
      preview: BuildingPreview;
      placement: BuildingPlacement;
      tileX: number;
      tileY: number;
    };

/** Delay before the initial or reset camera recenter runs. */
const INITIAL_CAMERA_CENTER_DELAY_MS = 700;

/** Delay before recentering after a level transition. */
const LEVEL_TRANSITION_CAMERA_DELAY_MS = 50;

/** Ambience changes slowly, so it is recomputed a few times a second. */
const AMBIENCE_INTERVAL_MS = 250;

/** Minimum delay between repeated online-unavailable log messages. */
const ONLINE_ACTION_UNAVAILABLE_LOG_THROTTLE_MS = 1000;

/** The minimum accumulated deltaY to trigger the scroll wheel. Tunes the scroll wheel's sensitivity. */
const SCROLL_WHEEL_DELTA_THRESHOLD = 50; // Minimum accumulated deltaY to trigger the scroll wheel. Tunes the scroll wheel's sensitivity.

/** The delay between allowed scroll wheel changes. Tunes the scroll wheel's sensitivity. */
const SCROLL_WHEEL_THROTTLE_MS = 200; //

// Time scale constants
const REAL_TIME_SCALE = 0.85; // Slightly slowed "real-time" — full speed before/without CTDM

// Client-side prediction (online mode)
// How much of the residual error between the predicted and server-authoritative
// local-player position to correct per snapshot. Small enough to stay smooth,
// large enough that drift decays within a few snapshots once the player stops.
const PREDICTION_CORRECTION = 0.3;
// Above this gap (px) we stop trusting prediction and snap to the server: a
// teleport, a hole-fall, a respawn, or a major desync. ~1.5 tiles.
const PREDICTION_HARD_SNAP_PX = 48;

// Matter Manipulator: how long a lightning "zap" lingers on a mined tile (ms).
const MM_ZAP_DURATION_MS = 260;

// CTDM time dilation constants
const CTDM_IDLE_SCALE = 0.35; // Timescale when CTDM is active but no threat detected

declare const __DARK_WAR_BROWSER_DEV__: boolean;
const BROWSER_DEVELOPMENT =
  typeof __DARK_WAR_BROWSER_DEV__ !== "undefined" && __DARK_WAR_BROWSER_DEV__;

type InitialGameMode = "new" | "load";

interface DarkWarApplication {
  dispose(): void;
}

interface DarkWarOptions {
  initialGame?: InitialGameMode;
  initialLoadSlot?: number;
  developmentGame?: Game;
  /** Launch the deterministic Milestone 1 visual terrain fixture. */
  terrainPrototype?: boolean;
  /** Pre-connected multiplayer client (bypasses URL-param based connection). */
  multiplayerClient?: MultiplayerClient;
  /** Player name for UI display when using a pre-connected client. */
  playerName?: string;
}

interface DiscoveredServer {
  ip: string;
  port: number;
  name: string;
  host: string;
  players: number;
  maxPlayers: number;
  phase: "lobby" | "playing";
}

// Global reference to save system and Electron IPC bridge
declare global {
  interface Window {
    native?: {
      // Save / load
      saveList: () => Promise<{
        ok: boolean;
        saves: Array<{ slot: number; data: string }>;
        error?: string;
      }>;
      saveWriteSlot: (
        slot: number,
        data: string,
      ) => Promise<{ ok: boolean; error?: string }>;
      saveReadSlot: (
        slot: number,
      ) => Promise<{ ok: boolean; data?: string | null; error?: string }>;
      saveDeleteSlot: (
        slot: number,
      ) => Promise<{ ok: boolean; error?: string }>;
      // Game menu callbacks
      onNewGame: (callback: () => void) => void;
      onSaveGame: (callback: () => void) => void;
      onLoadGame: (callback: () => void) => void;
      onSoundSettings: (callback: () => void) => void;
      onAboutGame: (callback: () => void) => void;
      // Window control
      closeWindow: () => void;
      minimizeWindow: () => void;
      toggleMaximize: () => void;
      toggleFullscreen: () => void;
      setDevToolsEnabled: (enabled: boolean) => Promise<boolean>;
      getWindowBounds: () => Promise<{
        x: number;
        y: number;
        width: number;
        height: number;
      } | null>;
      setWindowBounds: (bounds: {
        x: number;
        y: number;
        width: number;
        height: number;
      }) => void;
      setGameWindowOpaque: () => Promise<boolean>;
      onEnterFullscreen: (callback: () => void) => void;
      onLeaveFullscreen: (callback: () => void) => void;
      // Multiplayer: server lifecycle
      canHostLan?: boolean;
      serverConfirmImport: () => Promise<boolean>;
      serverStart: (
        port?: number,
        name?: string,
        transfer?: { state: ReturnType<Game["serialize"]>; credential: string },
        resume?: boolean,
      ) => Promise<{ ok: boolean; port?: number; error?: string }>;
      serverStop: () => Promise<{ ok: boolean; error?: string }>;
      serverGetLocalIps: () => Promise<string[]>;
      // Multiplayer: LAN discovery
      discoveryStartBroadcast: (info: {
        name: string;
        host: string;
        wsPort: number;
        players?: number;
        maxPlayers?: number;
        phase?: string;
      }) => Promise<{ ok: boolean; error?: string }>;
      discoveryUpdateBroadcast: (
        info: Partial<{
          name: string;
          host: string;
          wsPort: number;
          players: number;
          maxPlayers: number;
          phase: string;
        }>,
      ) => Promise<{ ok: boolean }>;
      discoveryStopBroadcast: () => Promise<{ ok: boolean }>;
      discoveryStartListen: () => Promise<{ ok: boolean; error?: string }>;
      discoveryStopListen: () => Promise<{ ok: boolean }>;
      discoveryGetServers: () => Promise<DiscoveredServer[]>;
    };
    darkWarApp?: DarkWarApplication;
    /** Console affordance: `toggleDebug()` from devtools to flip debug logging. */
    toggleDebug?: (value?: boolean) => boolean;
  }
}

/** Build-time debug seed, inlined by Vite's `define` (see vite.config.ts). */
declare const __DARK_WAR_DEBUG__: boolean | undefined;

/**
 * Seed the engine debug flag from the build env and expose a console toggle.
 *
 * Platform wiring lives here rather than in `engine/utils/debug.ts` so the
 * engine module stays free of `window` and build-tool globals and remains
 * loadable by the headless server. See docs/ARCHITECTURE.md.
 */
function initDebugFlag(): void {
  setDebug(
    typeof __DARK_WAR_DEBUG__ !== "undefined" && __DARK_WAR_DEBUG__ === true,
  );
  window.toggleDebug = (value?: boolean): boolean => {
    if (typeof value === "boolean") {
      setDebug(value);
      return value;
    }
    return toggleDebug();
  };
}

initDebugFlag();

/**
 * The main game application
 */
class DarkWar {
  private game: Game;
  private gameLoop: GameLoop;
  private physics: Physics;
  private mouseTracker: MouseTracker;
  private renderer: Renderer;
  private readonly motion = new MotionSmoother();
  /** The blend of the last frame, for redraws outside the game loop. */
  private lastAlpha = 1;
  /** Present on phones and tablets, where there is no mouse or keyboard. */
  private touch?: TouchControls;
  private touchDrive?: DriveControls;
  /** Where the player last walked, for using an item without aiming it. */
  private touchFacing = Math.PI / 2;
  private flight: FlightSession | null = null;
  private offlineFlightWorld?: FlightState;
  private worldMap: WorldMap;
  private ui: UI;
  private dialoguePanel: DialoguePanel;
  private signReader: SignReader;
  private commandPrompt: CommandPrompt;
  private readonly frameProfiler = new FrameProfiler();
  private readonly dialogueHandlers: DialoguePanelHandlers = {
    onChoice: (choiceId, expectedRevision) =>
      this.sendDialogueChoice(choiceId, undefined, expectedRevision),
    onFreeText: (text, expectedRevision) =>
      this.sendDialogueChoice("__freeText", text, expectedRevision),
    onLeave: (expectedRevision) => this.sendDialogueLeave(expectedRevision),
  };
  private inventoryBar: InventoryBar;
  private hudLayout: HudLayout;
  private firstPlayTour: FirstPlayTour;
  private characterModal: CharacterModal;
  private gameMenu: GameMenu;
  private saveSlotDialog: SaveSlotDialog;
  private calloutComposer: CalloutComposer;
  private readonly worldCalloutManager = new WorldCalloutManager();
  private preferences: UserPreferences;
  private inputHandler: InputHandler;
  private playerActedThisTick: boolean = false;
  private autoMovePath: [number, number][] | null = null;
  private autoMovePathIndex: number = 0;
  private autoMoveInteraction: ClickInteraction | null = null;
  private autoMoveHarvestTarget: { gridX: number; gridY: number } | null = null;
  private autoMoveHoleTarget: { gridX: number; gridY: number } | null = null;
  private autoMoveStairsTarget: {
    gridX: number;
    gridY: number;
    direction: "up" | "down";
  } | null = null;
  private currentThreatLevel: number = 0; // Last computed CTDM threat (0–1), shared between update/render
  private lastWheelTime: number = 0; // Track last weapon cycle time
  private wheelDeltaAccumulator: number = 0; // Accumulate wheel delta
  private lastPlayerHp?: number;
  private multiplayerMode: MultiplayerMode;
  private multiplayerConfig: MultiplayerConfig;
  private multiplayerClient: MultiplayerClient | null = null;
  private onlineConnected: boolean = false;
  // ── Client-side prediction (online mode, local player only) ──
  // Latest movement input from this client, applied to the predicted local
  // player each frame so input feels instant regardless of round-trip time.
  private localInputVx: number = 0;
  private localInputVy: number = 0;
  // True once the first authoritative snapshot has arrived, so we don't predict
  // against a not-yet-initialized world right after connecting.
  private hasOnlineSnapshot: boolean = false;
  // Snapshot-interpolation buffers for remote entities (online). Per entity id,
  // a short history of (time, x, y) server samples; rendered ~100ms in the past
  // so motion between 20Hz snapshots is smooth instead of snapping.
  private static readonly INTERP_DELAY_MS = 100;
  private readonly entityInterp = new Map<
    string,
    { t: number; x: number; y: number }[]
  >();
  private readonly entityDisplay = new Map<string, { x: number; y: number }>();
  // The TileSource the online prediction physics world was last built for.
  // When the server sends a new/changed level this differs, triggering a
  // rebuild of wall colliders for prediction.
  private predictionTilesRef: TileSource | null = null;
  private gameCanvas: HTMLCanvasElement | null = null;
  // Matter Manipulator interaction state (mining, building, dismantling).
  private readonly constructionTool = new ConstructionTool(BLUEPRINTS);
  private buildPalette: BuildPalette;
  // Online the tool is a purely local toggle; snapshots never carry it.
  private mmOnlineActive = false;
  // World/plane the tool mode was chosen on; any change cancels building.
  private mmWorldKey: string | null = null;
  // Latest validated build preview or dismantle target under the cursor.
  private mmTarget: ConstructionTarget = { kind: "none" };
  // Cache key for mmTarget plus a counter bumped by every online snapshot.
  private mmPreviewKey = "";
  private mmSnapshotSerial = 0;
  private mmMouseDown = false;
  private mmLastMinedIdx: number | null = null;
  private targetReticle: TargetReticle | null = null;
  private pointerOverCanvas = false;
  private pointerClient: { x: number; y: number } | null = null;
  private windowFocused = true;
  private shiftKeyDown = false;
  private lastTargetWorldKey: string | null = null;
  private lastEmptyHandKey = "";
  private lastEmptyHandPreview: TargetPreview | null = null;
  private restRenderFrame = 0;
  private mmZaps: { tileX: number; tileY: number; untilMs: number }[] = [];
  private newGameButton: HTMLElement | null = null;
  private respawnButton: HTMLElement | null = null;
  private introStory: IntroStory | null = null;
  private lastOnlineUnavailableLogAt: number = 0;
  private hasStartedGameLoop: boolean = false;
  private dialogueWasOpen = false;
  private signReaderWasOpen = false;
  private readonly signReaderHandlers: SignReaderHandlers = {
    onPortService: (action) => {
      if (this.isOnlineMode()) this.dispatchOnlineAction(action);
      else this.runOfflinePlayerCommand(CommandType.PORT_SERVICE, action);
    },
    onBoardHull: (hull) => {
      if (this.isOnlineMode()) {
        this.signReaderHandlers.onClose();
        this.multiplayerClient?.boardHull(hull);
      } else this.boardOfflineHull(hull);
    },
    onBuyHull: (hull) => {
      const action = { type: "BUY_HULL", hull } as const;
      if (this.isOnlineMode()) this.dispatchOnlineAction(action);
      else this.runOfflinePlayerCommand(CommandType.BUY_HULL, action);
    },
    onCraft: (recipeId) => {
      const action = { type: "CRAFT", recipeId } as const;
      if (this.isOnlineMode()) this.dispatchOnlineAction(action);
      else this.runOfflinePlayerCommand(CommandType.CRAFT, action);
    },
    onRemoveMemorial: (memorialId) => {
      const action = { type: "REMOVE_MEMORIAL", memorialId } as const;
      if (this.isOnlineMode()) this.dispatchOnlineAction(action);
      else this.runOfflinePlayerCommand(CommandType.REMOVE_MEMORIAL, action);
    },
    onClose: () => {
      this.game.clearSignView();
      if (this.isOnlineMode()) {
        this.sendOnlineAction({ type: "SIGN_CLOSE" });
      }
    },
  };
  private readonly onCanvasClick = (): void => {
    if (this.isDialogueActive()) return;
    this.handleMouseFire();
  };
  private readonly onCanvasMouseDown = (event: MouseEvent): void => {
    this.windowFocused = true;
    this.pointerOverCanvas = true;
    this.pointerClient = { x: event.clientX, y: event.clientY };
    this.shiftKeyDown = event.shiftKey;
    if (this.isDialogueActive()) {
      event.preventDefault();
      return;
    }
    // Left button starts press-drag mining while the Matter Manipulator is on.
    if (event.button !== 0 || !this.isMatterManipulatorActive()) return;
    event.preventDefault();
    if (this.constructionTool.isConstructing) {
      // One deliberate click per building; never mines, places, or fires.
      this.mmMouseDown = false;
      this.commitConstructionAtCursor(event.clientX, event.clientY);
      return;
    }
    if (event.shiftKey) {
      const world = this.mouseTracker.worldFromClientPoint(
        event.clientX,
        event.clientY,
      );
      this.handlePlaceBlock(world.x, world.y);
      return;
    }
    this.mmMouseDown = true;
    this.mmLastMinedIdx = null;
    this.tryMineAtCursor();
  };
  private readonly onWindowMouseUp = (event: MouseEvent): void => {
    if (event.button !== 0) return;
    this.mmMouseDown = false;
    this.mmLastMinedIdx = null;
  };
  private readonly onCanvasMouseMove = (event: MouseEvent): void => {
    this.pointerOverCanvas = true;
    this.pointerClient = { x: event.clientX, y: event.clientY };
    this.shiftKeyDown = event.shiftKey;
  };
  private readonly onCanvasMouseEnter = (event: MouseEvent): void => {
    this.pointerOverCanvas = true;
    this.pointerClient = { x: event.clientX, y: event.clientY };
    this.shiftKeyDown = event.shiftKey;
  };
  private readonly onCanvasMouseLeave = (): void => {
    this.pointerOverCanvas = false;
    this.pointerClient = null;
    this.clearTargetingPreview();
  };
  private readonly onWindowBlur = (): void => {
    this.windowFocused = false;
    this.pointerOverCanvas = false;
    this.pointerClient = null;
    this.shiftKeyDown = false;
    this.mmMouseDown = false;
    this.mmLastMinedIdx = null;
    this.clearTargetingPreview();
  };
  private readonly onWindowFocus = (): void => {
    this.windowFocused = true;
  };
  private readonly onDocumentVisibilityChange = (): void => {
    if (document.hidden) {
      this.pointerOverCanvas = false;
      this.pointerClient = null;
      this.shiftKeyDown = false;
      this.mmMouseDown = false;
      this.mmLastMinedIdx = null;
      this.clearTargetingPreview();
    }
  };
  private readonly onWindowKeyModifier = (event: KeyboardEvent): void => {
    if (event.key !== "Shift") return;
    const next = event.type === "keydown";
    if (next !== this.shiftKeyDown) {
      this.shiftKeyDown = next;
      this.invalidateTargetingPreview();
    }
  };
  private readonly onCanvasContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (this.isDialogueActive()) return;
    // Right click backs out of build/dismantle mode before it moves anyone.
    if (this.cancelConstructionMode()) return;

    const world = this.mouseTracker.worldFromClientPoint(
      event.clientX,
      event.clientY,
    );
    const tile = this.cursorTileFromWorld(world.x, world.y);
    if (tile) this.triggerRightClickMove(tile.tileX, tile.tileY);
  };
  private readonly onCanvasWheel = (event: WheelEvent): void => {
    event.preventDefault();
    if (this.isDialogueActive()) return;

    const now = performance.now();
    const timeSinceLastSwitch = now - this.lastWheelTime;

    this.wheelDeltaAccumulator += event.deltaY;

    if (
      timeSinceLastSwitch >= SCROLL_WHEEL_THROTTLE_MS &&
      Math.abs(this.wheelDeltaAccumulator) >= SCROLL_WHEEL_DELTA_THRESHOLD
    ) {
      const direction = this.wheelDeltaAccumulator > 0 ? 1 : -1;
      // In build mode the wheel browses blueprints instead of the hotbar.
      if (
        this.isMatterManipulatorActive() &&
        this.constructionTool.mode === "build"
      ) {
        this.constructionTool.cycleBlueprint(direction);
        this.invalidateTargetingPreview();
      } else {
        this.handleCycleSlot(direction);
      }
      this.lastWheelTime = now;
      this.wheelDeltaAccumulator = 0;
    }
  };
  private readonly onNewGameButtonClick = (): void => {
    this.handleNewGame();
  };
  private readonly onRespawnButtonClick = (): void => {
    this.handleRespawn();
  };

  private checkpointBeforeReload?: () => void;

  constructor(options: DarkWarOptions = {}) {
    if (isDebug()) console.time("Game initialization");
    this.preferences = loadPreferences();
    this.applyPreferences(false);
    if (isDebug()) console.time("Create Game instance");

    if (options.multiplayerClient) {
      // Pre-connected online mode: client was set up before DarkWar was created
      this.multiplayerMode = "online";
      this.multiplayerConfig = {
        mode: "online",
        serverUrl: "",
        roomId: "default",
        playerName: options.playerName ?? "Player",
      };
      this.multiplayerClient = options.multiplayerClient;
      this.onlineConnected = true;
    } else {
      this.multiplayerConfig = getMultiplayerConfigFromUrl();
      this.multiplayerMode = this.multiplayerConfig.mode;
    }

    this.game =
      options.developmentGame ?? new Game({ mode: this.multiplayerMode });
    if (isDebug()) console.timeEnd("Create Game instance");

    if (isDebug()) console.time("Create Physics");
    this.physics = new Physics();
    if (isDebug()) console.timeEnd("Create Physics");

    if (isDebug()) console.time("Create MouseTracker");
    this.mouseTracker = new MouseTracker("game");
    if (isDebug()) console.timeEnd("Create MouseTracker");

    if (isDebug()) console.time("Create Renderer");
    this.renderer = new Renderer("game", this.preferences.zoom);
    this.renderer.setMotion(this.motion);
    if (isDebug()) console.timeEnd("Create Renderer");

    this.worldMap = new WorldMap({
      onPanToWorld: (worldX, worldY) => {
        if (this.isLocalPlayerDead() || this.isDialogueActive()) return;
        this.renderer.panCameraToWorld(worldX, worldY);
        this.render();
      },
      onInteractionStart: () => this.renderer.setMapInteractionActive(true),
      onInteractionEnd: () => this.renderer.setMapInteractionActive(false),
    });

    this.calloutComposer = new CalloutComposer({
      onSubmit: (kind, text) => this.handlePlayerCallout(kind, text),
      onClose: () => this.inputHandler?.resetKeys(),
    });

    if (isDebug()) console.time("Create UI");
    this.ui = new UI();
    this.dialoguePanel = new DialoguePanel();
    this.signReader = new SignReader();
    this.commandPrompt = new CommandPrompt(
      this.createDevelopmentCommands(),
      () => this.inputHandler?.resetKeys(),
    );
    if (isDebug()) console.timeEnd("Create UI");

    this.inventoryBar = new InventoryBar();
    this.buildPalette = new BuildPalette({
      onSelectMode: (mode) => {
        if (!this.isMatterManipulatorActive()) return;
        this.constructionTool.setMode(mode);
        this.mmMouseDown = false;
        this.invalidateTargetingPreview();
      },
      onSelectBlueprint: (key) => {
        if (this.isMatterManipulatorActive()) {
          this.constructionTool.selectBlueprint(key);
          this.invalidateTargetingPreview();
        }
      },
    });
    this.hudLayout = new HudLayout();
    this.firstPlayTour = new FirstPlayTour({
      keyBindings: this.preferences.keyBindings,
    });
    this.inventoryBar.onSlotClick = (idx) => {
      if (!this.isDialogueActive()) this.handleSelectInventorySlot(idx);
    };

    this.characterModal = new CharacterModal({
      preferences: this.preferences,
      onPreferencesChange: (prefs) => this.handlePreferencesChange(prefs),
      canShare: () => this.canShareWorld(),
      onShare:
        window.native?.canHostLan && !this.isOnlineMode()
          ? (name, host) => this.shareWorld(name, host)
          : undefined,
    });
    this.characterModal.onClose = () => this.handleCharacterModalClose();
    const swap = (from: number, to: number): void =>
      this.handleInventorySwap(from, to);
    this.inventoryBar.onInventorySwap = swap;
    this.characterModal.onInventorySwap = swap;
    this.inventoryBar.onInventoryDiscard = this.handleInventoryDiscard;
    this.characterModal.onInventoryDiscard = this.handleInventoryDiscard;
    this.characterModal.onEquipmentChange = (slot, inventoryIndex) => {
      const action = { type: "EQUIPMENT", slot, inventoryIndex } as const;
      if (this.isOnlineMode()) {
        this.dispatchOnlineAction(action);
        return;
      }
      const state = this.game.getState();
      resolveCommand(state, {
        id: crypto.randomUUID(),
        tick: state.sim.nowTick,
        actorId: state.player.id,
        type: CommandType.EQUIPMENT,
        data: action,
        priority: 0,
        source: "PLAYER",
      });
      this.consumePendingAlerts(state);
      this.characterModal.renderInventory(state.player);
    };
    this.characterModal.onNewGame = () => this.handleNewGame();
    this.characterModal.onResetTaurus = () => {
      if (this.isOnlineMode()) {
        const car = taurus(this.game.getState());
        if (car)
          this.dispatchOnlineAction({
            type: "CAR",
            operation: "reset",
            generation: car.generation,
          });
        else this.ui.showAlert("Return to Baddlar first.");
      } else
        this.runOfflinePlayerCommand(CommandType.INTERACT, {
          type: "INTERACT",
          targetId: TAURUS_ID,
          resetCar: true,
          x: 0,
          y: 0,
        });
    };
    this.characterModal.onSave = () => this.handleSave();
    this.characterModal.onLoad = () => this.handleLoad();
    this.characterModal.onQuit = () => this.handleQuit();

    if (isDebug()) console.time("Create GameLoop");
    this.gameLoop = new GameLoop(
      {
        update: (dt) => this.update(dt),
        render: (alpha) => this.render(alpha),
      },
      1000 / 60, // 60Hz physics
    );
    if (isDebug()) console.timeEnd("Create GameLoop");

    // Dialog and menu bridge
    this.gameMenu = new GameMenu({
      pausesGame: false,
      allowSaveLoad: !this.isOnlineMode(),
      preferences: this.preferences,
      onModalStateChange: (hasOpenModal) =>
        this.handleModalStateChange(hasOpenModal),
      onPreferencesChange: (preferences) =>
        this.handlePreferencesChange(preferences),
      onContinue: () => this.gameMenu.closePauseMenu(true),
      onNewGame: () => this.handleNewGame(),
      onSave: () => this.handleSave(),
      onLoad: () => this.handleLoad(),
      onQuit: () => this.handleQuit(),
    });
    this.saveSlotDialog = new SaveSlotDialog({
      onOpenChange: (isOpen) => this.handleModalStateChange(isOpen),
      onSaveSlot: (slot) => this.saveGameToSlot(slot),
      onLoadSlot: (slot) => this.loadGameFromSlot(slot),
      onDeleteSlot: (slot) => this.deleteGameSaveSlot(slot),
    });

    // Preload sounds asynchronously (don't block startup)
    this.initializeSounds();

    // Setup input callbacks
    const callbacks: InputCallbacks = {
      onUpdateVelocity: (vx, vy) => this.handleUpdateVelocity(vx, vy),
      onFire: (dx, dy) => this.handleFire(dx, dy),
      onInteract: (dx, dy) => this.handleInteract(dx, dy),
      onOpenCalloutComposer: (kind) => this.openCalloutComposer(kind),
      onPickup: () => this.handlePickup(),
      onWait: () => this.handleWait(),
      onReload: () => this.handleReload(),
      onToggleCTDM: () => this.handleToggleCTDM(),
      onToggleMatterManipulator: () => this.handleToggleMatterManipulator(),
      onBuildAction: (action) => this.handleBuildAction(action),
      onCancelBuild: () => this.cancelConstructionMode(),
      onPrototypeLower: () => this.handlePrototypeElevationEdit("lower"),
      onPrototypeRaise: () => this.handlePrototypeElevationEdit("raise"),
      onOpenCommandPrompt: () => this.openCommandPrompt(),
      onResumePause: (reason) => this.game.resumeFromPause(reason),
      onNewGame: () => this.handleNewGame(),
      onSave: () => this.handleSave(),
      onLoad: () => this.handleLoad(),
      onSelectWeapon: (slot) => this.handleSelectWeapon(slot),
      onSelectInventorySlot: (idx) => this.handleSelectInventorySlot(idx),
      onOpenInventory: (tab) => this.handleOpenInventory(tab),
      onCycleSlot: (dir) => this.handleCycleSlot(dir),
    };

    this.inputHandler = new InputHandler(
      callbacks,
      () => this.preferences,
      () => this.isDialogueActive(),
    );

    // Setup click-to-move
    this.setupClickToMove();

    // Setup game over overlay actions
    this.newGameButton = document.getElementById("new-game-button");
    if (this.newGameButton) {
      this.newGameButton.addEventListener("click", this.onNewGameButtonClick);
    }
    this.respawnButton = document.getElementById("respawn-button");
    if (this.respawnButton) {
      this.respawnButton.addEventListener("click", this.onRespawnButtonClick);
    }

    // Setup native menu handlers for Electron
    this.setupNativeMenuHandlers();

    if (this.multiplayerMode === "online") {
      if (options.multiplayerClient) {
        // Pre-connected: just wire up callbacks and start rendering
        this.setupOnlineClientCallbacks(options.multiplayerClient);
        this.ui.showAlert("Multiplayer game starting...");
        this.finishInitialGameStartup();
      } else {
        // URL-param based connection (legacy / dev mode). Startup clears alerts,
        // so finish it first or an immediately refused address goes unexplained.
        this.finishInitialGameStartup();
        this.ui.showAlert(
          `Connecting to ${this.multiplayerConfig.serverUrl} (${this.multiplayerConfig.roomId})...`,
        );
        this.connectToMultiplayer();
      }
    } else {
      if (BROWSER_DEVELOPMENT) {
        this.checkpointBeforeReload = () => {
          if (this.hasStartedGameLoop) writeDevelopmentCheckpoint(this.game);
        };
        window.addEventListener("pagehide", this.checkpointBeforeReload);
      }
      if (options.developmentGame) {
        this.syncOfflineDeathState(this.game.getState());
        this.finishInitialGameStartup(false);
      } else if (options.initialGame === "load") {
        this.loadInitialSavedGame(options.initialLoadSlot);
      } else {
        if (isDebug()) console.time("Start new game");
        this.game.reset(0);
        if (options.terrainPrototype) {
          this.game.loadTerrainPrototype();
        }
        if (isDebug()) console.timeEnd("Start new game");
        this.finishInitialGameStartup();
      }
    }
    if (isDebug()) console.timeEnd("Game initialization");
  }

  private async loadInitialSavedGame(slot?: number): Promise<void> {
    if (isDebug()) console.time("Load saved game");
    const didLoad =
      typeof slot === "number"
        ? await this.loadGameFromSlot(slot, { quiet: true })
        : await this.loadMostRecentGame({ quiet: true });
    if (!didLoad) {
      this.game.reset(0);
      this.ui.showAlert("No save found. Starting a new game.");
    }
    if (isDebug()) console.timeEnd("Load saved game");
    this.finishInitialGameStartup();
  }

  private finishInitialGameStartup(showOpeningAlert = true): void {
    if (this.hasStartedGameLoop) {
      return;
    }
    this.hasStartedGameLoop = true;
    if (showOpeningAlert) this.showOpeningAlert();
    if (isDebug()) console.time("First render");
    this.render();
    if (isDebug()) console.timeEnd("First render");

    this.reinitializePhysicsForCurrentState();

    // Center on player initially (after first render)
    this.centerOnPlayerSoon(INITIAL_CAMERA_CENTER_DELAY_MS);

    const state = this.game.getState();
    Music.updateForGameState(state);
    this.gameLoop.start();
  }

  /**
   * Initialize and preload sound effects
   */
  private async initializeSounds(): Promise<void> {
    try {
      await Sound.preload();
      if (isDebug()) console.log("✓ Sound effects loaded");
    } catch (error) {
      console.warn("Failed to preload sounds:", error);
    }
  }

  /**
   * Setup native menu event handlers for Electron
   */
  private setupNativeMenuHandlers(): void {
    if (window.native?.onNewGame) {
      window.native.onNewGame(() => this.handleNewGame());
    }
    if (window.native?.onSaveGame) {
      window.native.onSaveGame(() => this.handleSave());
    }
    if (window.native?.onLoadGame) {
      window.native.onLoadGame(() => this.handleLoad());
    }
    if (window.native?.onSoundSettings) {
      window.native.onSoundSettings(() => this.handleOpenInventory("settings"));
    }
    if (window.native?.onAboutGame) {
      window.native.onAboutGame(() => this.gameMenu.openAboutDialog());
    }
  }

  private isOnlineMode(): boolean {
    return this.multiplayerMode === "online";
  }

  private openingLan = false;

  private canShareWorld(): boolean {
    const state = this.game.getState();
    return (
      !!window.native?.canHostLan &&
      !this.isOnlineMode() &&
      !this.openingLan &&
      !this.flight &&
      !this.introStory &&
      !state.terrainPrototype &&
      !this.isLocalPlayerDead() &&
      !seated(state, state.player.id) &&
      !state.pendingPortalId &&
      !state.player.fallDistance
    );
  }

  /** Keep the solo game paused and intact until the server returns our own world. */
  private async shareWorld(name: string, host: string): Promise<void> {
    const native = window.native;
    if (!native || !this.canShareWorld())
      throw new Error("This world cannot be shared right now.");
    const serverUrl = "ws://127.0.0.1:7777";
    const client = new MultiplayerClient(serverUrl, "default", host);
    const credential = client.localHostCredential();
    if (!credential) throw new Error("Pilot storage is unavailable.");
    this.openingLan = true;
    let started = false;
    try {
      const state = this.game.serialize();
      if (this.offlineFlightWorld)
        state.offlineFlight = { world: this.offlineFlightWorld };
      const result = await native.serverStart(7777, name, {
        state,
        credential,
      });
      if (!result.ok)
        throw new Error(result.error || "Could not start LAN server.");
      started = true;
      const first = await new Promise<ReturnType<Game["serialize"]>>(
        (resolve, reject) => {
          const timer = window.setTimeout(
            () => reject(new Error("Host connection timed out.")),
            10000,
          );
          const fail = (message: string): void => {
            window.clearTimeout(timer);
            reject(new Error(message));
          };
          client.onError(fail);
          client.onDisconnected(() => fail("Host disconnected."));
          client.onConnected((id, _room, isHost) => {
            if (!isHost || id !== state.player.id) {
              fail("Could not resume your pilot.");
              return;
            }
            client.requestStartGame();
          });
          client.onState((snapshot) => {
            window.clearTimeout(timer);
            resolve(snapshot);
          });
          client.connect();
        },
      );
      if (
        first.player.id !== state.player.id ||
        first.simulationSeed !== state.simulationSeed
      )
        throw new Error("The server returned a different world.");
      const online = new Game({ mode: "online" });
      online.deserialize(first);
      if (!(await native.serverConfirmImport()) || !client.getLocalPlayerId())
        throw new Error("Could not save the shared world.");

      this.cancelAutoMove();
      this.clearTargetingPreview();
      this.inputHandler.resetKeys();
      this.mmOnlineActive = state.player.matterManipulatorActive;
      this.game = online;
      this.multiplayerMode = "online";
      this.multiplayerConfig = {
        mode: "online",
        serverUrl,
        roomId: "default",
        playerName: host,
      };
      this.multiplayerClient = client;
      this.offlineFlightWorld = undefined;
      this.onlineConnected = true;
      this.setupOnlineClientCallbacks(client);
      this.applyOnlineState(first);
      this.gameLoop.resume();
    } catch (error) {
      client.disconnect();
      if (started) await native.serverStop();
      throw error;
    } finally {
      this.openingLan = false;
    }
    client.onLobbyUpdate((update) => {
      void native.discoveryUpdateBroadcast({
        players: update.players.length,
        phase: update.phase,
      });
    });
    void native
      .discoveryStartBroadcast({
        name,
        host,
        wsPort: 7777,
        players: 1,
        maxPlayers: 4,
        phase: "playing",
      })
      .then((result) => {
        if (!result.ok)
          this.ui.showAlert("LAN discovery unavailable. Join by address.");
      })
      .catch(() =>
        this.ui.showAlert("LAN discovery unavailable. Join by address."),
      );
    void native
      .serverGetLocalIps()
      .catch(() => [])
      .then((ips) =>
        this.ui.showAlert(
          "Open to LAN · " +
            name +
            " · " +
            (ips[0] ?? "local network") +
            ":7777",
        ),
      );
  }

  private handleQuit(): void {
    if (window.native?.closeWindow) {
      window.native.closeWindow();
      return;
    }

    window.close();
  }

  private handlePreferencesChange(preferences: UserPreferences): void {
    this.flight?.updatePreferences(preferences);
    this.preferences = {
      ...preferences,
      keyBindings: { ...preferences.keyBindings },
    };
    savePreferences(this.preferences);
    this.applyPreferences();
    // Both settings surfaces must use the latest preferences before editing.
    this.characterModal.setPreferences(this.preferences);
    this.inventoryBar.setPreferences(this.preferences);
    this.gameMenu.setPreferences(this.preferences);
    this.syncFirstPlayTour();
  }

  private applyPreferences(applyScale: boolean = true): void {
    Sound.setVolume(this.preferences.sfxVolume);
    Music.setVolume(this.preferences.musicVolume);
    document.documentElement.dataset.theme = this.preferences.theme;

    if (applyScale && this.renderer) {
      this.setScale(this.preferences.zoom);
    }
  }

  private handleModalStateChange(hasOpenModal: boolean): void {
    const parentMenuIsOpen = this.characterModal.isOpen();
    if (hasOpenModal || parentMenuIsOpen) {
      this.clearTargetingPreview();
    }
    if (this.isOnlineMode()) {
      this.syncFirstPlayTour();
      return;
    }

    // Save/load dialogs can sit on top of the Character modal's Game panel.
    // When the secondary dialog closes, keep the parent menu modal and the
    // pause state alive so the next Escape backs out of the parent menu rather
    // than resuming gameplay immediately.
    if (hasOpenModal || parentMenuIsOpen) {
      if (parentMenuIsOpen) document.body.classList.add("imb-modal-open");
      this.cancelAutoMove();
      this.inputHandler?.resetKeys();
      this.gameLoop.pause();
      this.syncFirstPlayTour();
      return;
    }

    this.inputHandler?.resetKeys();
    this.gameLoop.resume();
    this.syncFirstPlayTour();
  }

  private isLocalPlayerDead(): boolean {
    if (this.isOnlineMode()) {
      return this.game.getState().player.hp <= 0;
    }
    return this.game.isPlayerDead();
  }

  private connectToMultiplayer(): void {
    this.multiplayerClient = new MultiplayerClient(
      this.multiplayerConfig.serverUrl,
      this.multiplayerConfig.roomId,
      this.multiplayerConfig.playerName,
    );
    this.setupOnlineClientCallbacks(this.multiplayerClient);
    this.multiplayerClient.connect();
  }

  private setupOnlineClientCallbacks(client: MultiplayerClient): void {
    client.onConnected((playerId, roomId, _isHost) => {
      this.onlineConnected = true;
      this.hasOnlineSnapshot = false;
      this.predictionTilesRef = null;
      this.ui.showAlert(
        `Connected as ${playerId.slice(0, 8)} in room ${roomId}.`,
      );
      this.render();
    });

    client.onState((serializedState, keyframe) => {
      if (keyframe) this.pendingDrives = [];
      if (this.flight) {
        this.disposeFlight();
        this.hasOnlineSnapshot = false;
        this.predictionTilesRef = null;
        this.entityDisplay.clear();
        this.entityInterp.clear();
      }
      this.applyOnlineState(serializedState);
    });
    client.onFlight((mode, frame, visible) => {
      if (this.flight?.epoch !== mode.epoch) {
        this.disposeFlight();
        this.clearTargetingPreview();
        this.signReader.update(undefined, this.signReaderHandlers);
        if (!visible.some((ship) => ship.id === mode.actorId)) return;
        const world: FlightState = {
          tick: frame.tick,
          width: mode.width,
          height: mode.height,
          rocks: mode.rocks,
          ships: visible,
        };
        this.flight = new FlightSession(
          world,
          mode.actorId,
          FLIGHT_DOCKS.baddlar,
          (dock) => {
            if (dock) client.landFlight(mode.epoch, dock);
          },
          false,
          () => this.gameMenu.openPauseMenu(),
          (samples) => client.sendFlightInputs(mode.epoch, samples),
          mode.epoch,
        );
      }
      if (frame.baseSeq === 0) this.flight?.updateRocks(mode.rocks);
      this.flight?.reconcile(frame.tick, frame.ack, visible);
    });

    client.onFlightObjects((message) => {
      if (message.clockTicks !== undefined)
        this.game.getState().clock.ticks = message.clockTicks;
      this.flight?.updateObjects(message);
    });

    client.onDisconnected(() => {
      this.disposeFlight();
      this.clearTargetingPreview();
      this.onlineConnected = false;
      this.hasOnlineSnapshot = false;
      this.syncDialoguePanel();
      this.ui.showAlert("Disconnected from multiplayer server.");
      this.render();
    });

    client.onError((message) => {
      this.ui.showAlert(message);
      this.render();
    });
  }

  private applyOnlineState(
    serializedState: ReturnType<Game["serialize"]>,
  ): void {
    this.consumeSerializedAlerts(serializedState.alerts ?? []);
    // Play any sounds queued by the server before deserializing
    if (serializedState.sounds && serializedState.sounds.length > 0) {
      for (const cue of serializedState.sounds) {
        this.playSoundCue(
          cue,
          serializedState.player,
          serializedState.levelKind ?? "dungeon",
          serializedState.plane.width,
          serializedState.plane.height,
        );
      }
    }
    if (serializedState.callouts && serializedState.callouts.length > 0) {
      const accepted = this.worldCalloutManager.ingest(
        serializedState.callouts,
        performance.now(),
      );
      for (const callout of accepted) {
        if (
          callout.speakerId === serializedState.multiplayer.localPlayerId &&
          callout.kind !== "reaction"
        ) {
          this.calloutComposer.announce(callout.kind, callout.text);
        }
      }
    }

    // Capture the predicted local-player position before the authoritative
    // state overwrites it, so we can reconcile rather than hard-snap.
    const previousPlayer = this.game.getState().player;
    const before = taurus(this.game.getState());
    const mounted = previousPlayer && before?.seats.includes(previousPlayer.id);
    const hadPrediction =
      this.onlineConnected && previousPlayer != null && previousPlayer.hp > 0;
    const predictedX = previousPlayer?.worldX;
    const predictedY = previousPlayer?.worldY;

    this.game.deserialize(serializedState);
    const state = this.game.getState();
    const player = state.player;
    // The manipulator toggle is local in co-op; reapply it over each snapshot
    // so the HUD and overlay agree with what this client will send.
    if (!player.hasMatterManipulator) this.mmOnlineActive = false;
    player.matterManipulatorActive = this.mmOnlineActive;
    this.mmSnapshotSerial++;

    const car = taurus(state);
    const aboard = car?.seats.includes(player.id);
    if (
      !!mounted !== !!aboard ||
      (aboard && before?.generation !== car?.generation)
    ) {
      this.inputHandler.resetKeys();
      this.cancelAutoMove();
      this.localInputVx = this.localInputVy = 0;
    }
    if (
      !car ||
      !aboard ||
      car.generation !== before?.generation ||
      car.seats[0] !== player.id ||
      car.handingOver
    ) {
      this.pendingDrives = [];
      if (car?.generation !== before?.generation) {
        this.entityInterp.delete(TAURUS_ID);
        this.entityDisplay.delete(TAURUS_ID);
      }
    } else {
      const ack = this.multiplayerClient?.getLastAckedSeq() ?? 0;
      this.pendingDrives = this.pendingDrives.filter(
        (sample) => sample.seq > ack,
      );
      for (const sample of this.pendingDrives)
        driveCar(car, sample.input, sample.dt, state.tiles);
      syncRiders(state, car);
    }
    if (
      !mounted &&
      !aboard &&
      hadPrediction &&
      this.hasOnlineSnapshot &&
      predictedX !== undefined &&
      predictedY !== undefined &&
      player.hp > 0
    ) {
      this.reconcileLocalPlayer(player, predictedX, predictedY);
      // Keep moving under the latest local input, not the server's older echo.
      player.velocityX = this.localInputVx;
      player.velocityY = this.localInputVy;
    }

    this.syncGameOverOverlay(player.hp <= 0);

    this.lastPlayerHp = player.hp;
    this.recordEntitySnapshots(state);
    this.interpolateRemoteEntities(state);

    this.hasOnlineSnapshot = true;
    this.render();
  }

  /** Record this snapshot's server positions for remote-entity interpolation. */
  private recordEntitySnapshots(state: ReturnType<Game["getState"]>): void {
    const now = performance.now();
    const live = new Set<string>();
    for (const e of state.entities) {
      if (!("worldX" in e)) continue;
      live.add(e.id);
      let buf = this.entityInterp.get(e.id);
      if (!buf) {
        buf = [];
        this.entityInterp.set(e.id, buf);
      }
      buf.push({
        t: now,
        x: (e as GameEntity).worldX,
        y: (e as GameEntity).worldY,
      });
      if (buf.length > 6) buf.shift();
    }
    for (const id of [...this.entityInterp.keys()]) {
      if (!live.has(id)) {
        this.entityInterp.delete(id);
        this.entityDisplay.delete(id);
      }
    }
  }

  /**
   * Place each remote entity at its interpolated position ~100ms in the past so
   * it glides between 20Hz server snapshots. The local player is skipped (it is
   * predicted), and entities without enough history fall back to the raw server
   * position. Called every frame and on each snapshot.
   */
  private interpolateRemoteEntities(state: ReturnType<Game["getState"]>): void {
    const localId = state.player?.id;
    const renderTime = performance.now() - DarkWar.INTERP_DELAY_MS;

    for (const e of state.entities) {
      if (!("worldX" in e) || e.id === localId) continue;
      if (
        e.kind === EntityKind.VEHICLE &&
        e.seats[0] === localId &&
        !e.handingOver
      )
        continue;
      const buf = this.entityInterp.get(e.id);
      if (!buf || buf.length < 2) continue;

      // Newer than our buffered window → leave at the latest server position.
      if (renderTime >= buf[buf.length - 1].t) continue;

      let s0 = buf[0];
      let s1 = buf[buf.length - 1];
      for (let i = 0; i < buf.length - 1; i++) {
        if (buf[i].t <= renderTime && renderTime <= buf[i + 1].t) {
          s0 = buf[i];
          s1 = buf[i + 1];
          break;
        }
      }
      const span = s1.t - s0.t;
      const a = span > 0 ? (renderTime - s0.t) / span : 0;
      const across = state.levelKind === "outside";
      const ix =
        s0.x +
        (across ? wrapDelta(s0.x, s1.x, state.mapWidth * 32) : s1.x - s0.x) *
          Math.max(0, a);
      const iy =
        s0.y +
        (across ? wrapDelta(s0.y, s1.y, state.mapHeight * 32) : s1.y - s0.y) *
          Math.max(0, a);

      const ent = e as GameEntity;
      const prev = this.entityDisplay.get(e.id) ?? { x: ix, y: iy };
      ent.prevWorldX = prev.x;
      ent.prevWorldY = prev.y;
      ent.worldX = ix;
      ent.worldY = iy;
      this.entityDisplay.set(e.id, { x: ix, y: iy });
    }
    const car = taurus(state);
    if (car) syncRiders(state, car);
  }

  /**
   * Reconcile the predicted local-player position with the server's
   * authoritative one. On a small error we keep most of the prediction and
   * ease out the residual (so steady-state drift decays without the player
   * being yanked); on a large error — teleport, hole-fall, respawn — we accept
   * the server position outright. `player` arrives already at the server pos.
   */
  private reconcileLocalPlayer(
    player: Player,
    predictedX: number,
    predictedY: number,
  ): void {
    const serverX = player.worldX;
    const serverY = player.worldY;
    const errorX = predictedX - serverX;
    const errorY = predictedY - serverY;
    const distance = Math.hypot(errorX, errorY);

    if (distance > PREDICTION_HARD_SNAP_PX) {
      // Accept the server position (player is already there). Reset
      // interpolation so we don't render a streak across the jump.
      player.prevWorldX = serverX;
      player.prevWorldY = serverY;
      return;
    }

    const correctedX = serverX + errorX * (1 - PREDICTION_CORRECTION);
    const correctedY = serverY + errorY * (1 - PREDICTION_CORRECTION);
    player.worldX = correctedX;
    player.worldY = correctedY;
    player.prevWorldX = correctedX;
    player.prevWorldY = correctedY;
  }

  /**
   * Advance the predicted local player one frame under the latest local input
   * so movement feels instant. Only the local player is predicted; all other
   * entities come straight from the server. The server stays authoritative and
   * corrections arrive via reconcileLocalPlayer().
   */
  private predictLocalPlayer(
    state: ReturnType<Game["getState"]>,
    dt: number,
  ): void {
    const player = state.player;
    if (!player || player.hp <= 0) return;

    if (player.resting) {
      this.localInputVx = 0;
      this.localInputVy = 0;
      player.velocityX = 0;
      player.velocityY = 0;
      return;
    }

    this.ensurePredictionWorld(state);

    player.velocityX = this.localInputVx;
    player.velocityY = this.localInputVy;

    const scaledDt = dt * (state.sim.timeScale ?? 1);
    this.physics.predictLocalMovement(
      state,
      player as unknown as GameEntity,
      scaledDt,
    );
  }

  /**
   * Ensure the prediction physics world matches the current level. The map
   * reference changes whenever the server sends a new or modified map (level
   * transition, destructible walls), at which point we rebuild wall colliders
   * and drop any stale entity bodies — prediction only needs walls plus the
   * local player's own body (recreated on demand).
   */
  private ensurePredictionWorld(state: ReturnType<Game["getState"]>): void {
    if (this.predictionTilesRef === state.tiles) return;
    this.physics.initializeMap(state.tiles);
    this.physics.clearEntityBodies();
    this.predictionTilesRef = state.tiles;
  }

  private syncGameOverOverlay(isDead: boolean): void {
    const gameOverOverlay = document.getElementById("game-over-overlay");
    if (!gameOverOverlay) {
      return;
    }

    const wasVisible = gameOverOverlay.classList.contains("visible");

    if (isDead) {
      gameOverOverlay.classList.add("visible");
      if (!wasVisible) {
        document.getElementById("respawn-button")?.focus();
      }
    } else {
      gameOverOverlay.classList.remove("visible");
      if (wasVisible) {
        document.getElementById("game")?.focus();
      }
    }
    this.syncFirstPlayTour();
  }

  private syncOfflineDeathState(state: ReturnType<Game["getState"]>): void {
    this.game.updateDeathStatus();
    this.syncGameOverOverlay(state.player.hp <= 0);
  }

  private playPendingSounds(state: ReturnType<Game["getState"]>): void {
    const player = state.player;
    for (const pending of state.pendingSounds) {
      this.playSoundCue(
        pending,
        player,
        state.levelKind,
        state.mapWidth,
        state.mapHeight,
      );
    }
    state.pendingSounds.length = 0;
  }

  private consumePendingCallouts(
    state: ReturnType<Game["getState"]>,
  ): WorldCallout[] {
    if (state.pendingCallouts.length === 0) return [];
    const accepted = this.worldCalloutManager.ingest(
      state.pendingCallouts,
      performance.now(),
    );
    state.pendingCallouts.length = 0;
    return accepted;
  }

  private consumePendingAlerts(state: ReturnType<Game["getState"]>): void {
    if (state.pendingAlerts.length === 0) return;
    this.consumeSerializedAlerts(state.pendingAlerts);
    state.pendingAlerts.length = 0;
  }

  private consumeSerializedAlerts(alerts: PlayerAlert[]): void {
    if (alerts.length > 0) {
      this.renderer.centerOnPlayer(this.game.getState().player, false);
    }
    for (const alert of alerts) {
      this.ui.showAlert(alert.message, alert.durationMs);
    }
  }

  private playSoundCue(
    cue: SoundCue,
    listener: Player,
    levelKind: "outside" | "dungeon",
    mapWidth: number,
    mapHeight: number,
  ): void {
    Sound.play(
      cue.effect,
      placeCue(cue, {
        worldX: listener.worldX,
        worldY: listener.worldY,
        levelKind,
        mapWidthPx: mapWidth * CELL_CONFIG.w,
        mapHeightPx: mapHeight * CELL_CONFIG.h,
      }),
    );
    if (cue.effect === SoundEffect.LEVEL_REVEAL)
      Music.playSting("sting-discovery");
  }

  private finalizeImmediateOfflineAction(
    state: ReturnType<Game["getState"]>,
  ): void {
    this.playPendingSounds(state);
    this.consumePendingAlerts(state);
    this.consumePendingCallouts(state);
    this.game.updateFOV();
    this.syncOfflineDeathState(state);
  }

  private runOfflinePlayerCommand(
    type: CommandType,
    data: CommandData,
    options: {
      tick?: number;
      resumeTime?: boolean;
      executeImmediately?: boolean;
    } = {},
  ): ReturnType<Game["getState"]> {
    const state = this.game.getState();

    if ((options.resumeTime ?? true) && !state.player.resting) {
      state.sim.targetTimeScale = REAL_TIME_SCALE;
    }

    enqueueCommand(state, {
      tick: options.tick ?? state.sim.nowTick,
      actorId: state.player.id,
      type,
      data,
      priority: 0,
      source: "PLAYER",
    });

    this.playerActedThisTick = true;

    if (options.executeImmediately ?? true) {
      stepSimulationTick(state);
      this.finalizeImmediateOfflineAction(state);
    }

    return state;
  }

  /** Resolve dialogue while the offline world remains completely paused. */
  private runOfflineDialogueCommand(
    type: CommandType.DIALOGUE_CHOICE | CommandType.DIALOGUE_LEAVE,
    data: CommandData,
  ): void {
    const state = this.game.getState();
    resolveCommand(state, {
      id: crypto.randomUUID(),
      tick: state.sim.nowTick,
      actorId: state.player.id,
      type,
      data,
      priority: 0,
      source: "PLAYER",
    });
    this.finalizeImmediateOfflineAction(state);
  }

  private reinitializePhysicsForCurrentState(): void {
    this.motion.reset();
    this.physics.rebuildAll(this.game.getState());
  }

  private centerOnPlayerSoon(delayMs: number): void {
    setTimeout(() => {
      const state = this.game.getState();
      this.renderer.centerOnPlayer(state.player, false);
    }, delayMs);
  }

  private reportOnlineActionUnavailable(): void {
    const now = performance.now();
    if (
      now - this.lastOnlineUnavailableLogAt <
      ONLINE_ACTION_UNAVAILABLE_LOG_THROTTLE_MS
    ) {
      return;
    }

    this.lastOnlineUnavailableLogAt = now;
    this.ui.showAlert("Multiplayer action unavailable while disconnected.");
    this.render();
  }

  private getReadyOnlineClient(): MultiplayerClient | null {
    if (
      !this.isOnlineMode() ||
      !this.multiplayerClient ||
      !this.onlineConnected
    ) {
      return null;
    }

    return this.multiplayerClient;
  }

  private sendOnlineAction(action: NetworkAction): boolean {
    const client = this.getReadyOnlineClient();
    if (!client) {
      return false;
    }

    client.sendAction(action);
    return true;
  }

  private dispatchOnlineAction(action: NetworkAction): boolean {
    const sent = this.sendOnlineAction(action);
    if (sent) {
      this.playerActedThisTick = true;
    } else {
      this.reportOnlineActionUnavailable();
    }
    return sent;
  }

  private selectOnlineWeapon(slot: number): boolean {
    const client = this.getReadyOnlineClient();
    if (!client) {
      this.reportOnlineActionUnavailable();
      return false;
    }

    client.selectWeapon(slot);
    return true;
  }

  private requestOnlineNewGame(): boolean {
    const client = this.getReadyOnlineClient();
    if (!client) {
      this.reportOnlineActionUnavailable();
      return false;
    }

    client.requestNewGame();
    return true;
  }

  /**
   * Setup click-to-move functionality
   */
  private setupClickToMove(): void {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    if (!canvas) {
      console.error("Canvas not found for click-to-move");
      return;
    }

    this.gameCanvas = canvas;
    if (isTouchDevice()) {
      this.renderer.setCameraUnclamped(true);
      this.touch = new TouchControls(canvas, this.createTouchHost());
    }
    this.targetReticle = new TargetReticle(canvas);

    canvas.addEventListener("click", this.onCanvasClick);
    canvas.addEventListener("contextmenu", this.onCanvasContextMenu);
    canvas.addEventListener("wheel", this.onCanvasWheel, { passive: false });
    canvas.addEventListener("mousedown", this.onCanvasMouseDown);
    canvas.addEventListener("mousemove", this.onCanvasMouseMove);
    canvas.addEventListener("mouseenter", this.onCanvasMouseEnter);
    canvas.addEventListener("mouseleave", this.onCanvasMouseLeave);
    // Listen on window for mouseup so releasing off-canvas still ends mining.
    window.addEventListener("mouseup", this.onWindowMouseUp);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("focus", this.onWindowFocus);
    window.addEventListener("keydown", this.onWindowKeyModifier);
    window.addEventListener("keyup", this.onWindowKeyModifier);
    document.addEventListener(
      "visibilitychange",
      this.onDocumentVisibilityChange,
    );
  }

  /** What touches and on-screen buttons do in each situation. */
  private createTouchHost(): TouchHost {
    return {
      isActive: () =>
        this.hasStartedGameLoop &&
        this.gameLoop.isRunning() &&
        (this.flight !== null || !this.isDialogueActive()) &&
        !this.isLocalPlayerDead() &&
        !this.characterModal.isOpen() &&
        !document.body.classList.contains("imb-modal-open") &&
        !document.body.classList.contains("world-callout-composing"),
      targetAt: (x, y) => this.touchTargetAt(x, y),
      steer: (point) => this.touchSteer(point),
      zoom: (step) => {
        const zoom = Math.max(1, Math.min(3, this.preferences.zoom + step));
        if (zoom !== this.preferences.zoom)
          this.handlePreferencesChange({ ...this.preferences, zoom });
      },
      buttons: () =>
        this.flight
          ? this.flightTouchButtons(this.flight)
          : this.groundTouchButtons(),
    };
  }

  private touchTargetAt(clientX: number, clientY: number): TouchTarget {
    const nothing: TouchTarget = { kind: "ground", act: () => {} };
    const state = this.game.getState();
    const { player } = state;
    if (this.flight || seated(state, player.id)) return nothing;
    if (player.resting) return { kind: "tap", act: () => this.handleWait() };

    const world = this.mouseTracker.worldFromClientPoint(clientX, clientY);
    const tile = this.cursorTileFromWorld(world.x, world.y);
    if (!tile) return nothing;
    const { tileX, tileY } = tile;
    const aim = (): void => this.mouseTracker.aimAtWorld(world.x, world.y);

    if (this.isMatterManipulatorActive()) {
      const tool = this.touchManipulatorTarget(world, tile, clientX, clientY);
      if (tool) return tool;
    }

    const enemy = this.touchEnemyNear(world.x, world.y, 26);
    if (enemy && this.selectAttackItem())
      return {
        kind: "repeat",
        act: () => this.attackByTouch(enemy.id),
        persists: () => {
          const target = this.game.getState().entityManager.getById(enemy.id);
          return !!target && this.isTouchEnemy(target);
        },
      };

    const index = idxFor(tileX, tileY, state.mapWidth);
    const known = !state.options.fov || state.explored.has(index);
    const held = player.inventorySlots[player.selectedBarSlot]?.type ?? null;
    const tileType = state.tiles.getTile(tileX, tileY);
    const near = inCropReach(state, player, tileX, tileY);
    if (
      held === ItemType.PICKAXE &&
      known &&
      minedItemForTile(tileType) !== null &&
      this.touchOffset(world.x, world.y).distance < CELL_CONFIG.w * 2
    )
      return {
        kind: "repeat",
        act: () => {
          aim();
          this.handleFire(0, 0);
        },
      };

    const walk = (x: number, y: number): (() => void) => {
      return () => this.triggerRightClickMove(x, y);
    };
    // Someone is as tall as two tiles, so a touch on the head counts too.
    const person = state.entities.find((entity) => {
      if (entity.id === player.id || !canTalkTo(entity)) return false;
      if (
        state.options.fov &&
        !state.visible.has(idxFor(entity.gridX, entity.gridY, state.mapWidth))
      )
        return false;
      const offset = this.touchOffset(world.x, world.y, entity);
      return Math.abs(offset.x) < 18 && offset.y > -40 && offset.y < 18;
    });
    if (person) return { kind: "tap", act: walk(person.gridX, person.gridY) };

    const car = taurus(state);
    if (car && inReach(state, player, car)) {
      const offset = this.touchOffset(world.x, world.y, car);
      if (offset.distance < 28)
        return { kind: "tap", act: () => this.handleInteract(0, 0) };
    }

    const crop = state.worldPlane.plots.get(index)?.crop;
    const waters =
      held === ItemType.WATERING_CAN &&
      getWaterTarget(state, player, tileX, tileY) !== "blocked";
    const gardens =
      near &&
      (held === ItemType.HOE ||
        held === ItemType.CORN_SEED ||
        held === ItemType.POTATO_SEED);
    if (crop?.stage !== "ripe" && (waters || gardens))
      return {
        kind: "tap",
        act: () => {
          aim();
          this.handleFire(0, 0);
        },
      };

    const isObject =
      known &&
      (crop !== undefined ||
        tileType === TileType.DOOR_CLOSED ||
        tileType === TileType.DOOR_OPEN ||
        tileType === TileType.DOOR_LOCKED ||
        state.signs.some((sign) => sign.x === tileX && sign.y === tileY) ||
        state.memorials.some((one) => one.x === tileX && one.y === tileY) ||
        state.entityManager.items.some(
          (item) => item.gridX === tileX && item.gridY === tileY,
        ));
    return { kind: isObject ? "tap" : "ground", act: walk(tileX, tileY) };
  }

  /** Mining, placing and building. Undefined leaves the touch to walking. */
  private touchManipulatorTarget(
    world: { x: number; y: number },
    tile: { tileX: number; tileY: number },
    clientX: number,
    clientY: number,
  ): TouchTarget | undefined {
    const { tileX, tileY } = tile;
    const aim = (): void => this.mouseTracker.aimAtWorld(world.x, world.y);
    if (this.constructionTool.isConstructing) {
      return {
        kind: "tap",
        act: () => {
          // The first tap shows the plan there and a second one builds it.
          const shown = this.mouseTracker.getWorldPosition();
          const plan = this.cursorTileFromWorld(shown.x, shown.y);
          aim();
          if (plan?.tileX === tileX && plan.tileY === tileY)
            this.commitConstructionAtCursor(clientX, clientY);
        },
      };
    }
    if (!this.tileInManipulatorReach(tileX, tileY)) return undefined;
    const state = this.game.getState();
    const index = idxFor(tileX, tileY, state.mapWidth);
    if (
      minedItemForTile(state.tiles.getTile(tileX, tileY)) !== null ||
      state.worldPlane.plots.get(index)?.crop
    )
      return {
        kind: "repeat",
        act: () => {
          aim();
          this.mmLastMinedIdx = null;
          this.tryMineAtCursor();
        },
      };
    const { player } = state;
    const held = player.inventorySlots[player.selectedBarSlot]?.type;
    if (held && isPlaceableItem(held) && (player.itemCounts[held] ?? 0) > 0)
      return {
        kind: "tap",
        act: () => {
          aim();
          this.handlePlaceBlock(world.x, world.y);
        },
      };
    return undefined;
  }

  /** Offset of a world point from an actor, the short way round. */
  private touchOffset(
    worldX: number,
    worldY: number,
    from: { worldX: number; worldY: number } = this.game.getState().player,
  ): { x: number; y: number; distance: number } {
    const state = this.game.getState();
    const wraps = state.levelKind === "outside";
    const x = wraps
      ? wrapDelta(from.worldX, worldX, state.mapWidth * CELL_CONFIG.w)
      : worldX - from.worldX;
    const y = wraps
      ? wrapDelta(from.worldY, worldY, state.mapHeight * CELL_CONFIG.h)
      : worldY - from.worldY;
    return { x, y, distance: Math.hypot(x, y) };
  }

  /** Whether an entity is a living enemy the player can see. */
  private isTouchEnemy(entity: GameState["entities"][number]): boolean {
    const state = this.game.getState();
    return (
      entity.kind === EntityKind.MONSTER &&
      entity.hp > 0 &&
      !entity.friendly &&
      !entity.peaceful &&
      !canTalkTo(entity) &&
      (!state.options.fov ||
        state.visible.has(idxFor(entity.gridX, entity.gridY, state.mapWidth)))
    );
  }

  /** The closest visible enemy within `radius` world pixels of a point. */
  private touchEnemyNear(
    worldX: number,
    worldY: number,
    radius: number,
  ): { id: string; worldX: number; worldY: number } | undefined {
    const state = this.game.getState();
    let closest: GameState["entities"][number] | undefined;
    let best = radius;
    for (const entity of state.entities) {
      if (!this.isTouchEnemy(entity)) continue;
      const { distance } = this.touchOffset(worldX, worldY, entity);
      if (distance > best) continue;
      best = distance;
      closest = entity;
    }
    return closest;
  }

  /** Make sure something to fight with is in hand, switching if needed. */
  private selectAttackItem(): boolean {
    const { player } = this.game.getState();
    const isWeapon = (slot: number): boolean => {
      const type = player.inventorySlots[slot]?.type;
      return !!type && ITEM_DEFS[type].category.startsWith("weapon");
    };
    if (isWeapon(player.selectedBarSlot)) return true;
    for (let slot = 0; slot < INVENTORY_BAR_SIZE; slot++) {
      if (!isWeapon(slot)) continue;
      this.handleSelectInventorySlot(slot);
      return true;
    }
    // With nothing better, bare hands still work.
    return !player.inventorySlots[player.selectedBarSlot]?.type;
  }

  private attackByTouch(id: string): void {
    const target = this.game.getState().entityManager.getById(id);
    if (!target) return;
    const { x, y } = this.touchOffset(target.worldX, target.worldY);
    this.aimFromPlayer(x, y);
    this.handleFire(0, 0);
  }

  private aimFromPlayer(dx: number, dy: number): void {
    const { player } = this.game.getState();
    this.touchFacing = Math.atan2(dy, dx);
    this.mouseTracker.aimAtWorld(player.worldX + dx, player.worldY + dy);
  }

  /** Use the selected item on the nearest enemy, or straight ahead. */
  private useSelectedByTouch(): void {
    const { player } = this.game.getState();
    const held = player.inventorySlots[player.selectedBarSlot]?.type;
    const category = held ? ITEM_DEFS[held].category : "weapon-melee";
    const attacks = category.startsWith("weapon") || category === "throwable";
    const enemy = attacks
      ? this.touchEnemyNear(
          player.worldX,
          player.worldY,
          category === "weapon-melee" ? CELL_CONFIG.w * 2 : CELL_CONFIG.w * 12,
        )
      : undefined;
    if (enemy) {
      this.attackByTouch(enemy.id);
      return;
    }
    this.aimFromPlayer(
      Math.cos(this.touchFacing) * CELL_CONFIG.w,
      Math.sin(this.touchFacing) * CELL_CONFIG.w,
    );
    this.handleFire(0, 0);
  }

  private touchSteer(point: { x: number; y: number } | undefined): void {
    this.touchDrive = undefined;
    const rect = this.gameCanvas?.getBoundingClientRect();
    if (this.flight) {
      this.flight.touchSteer(
        point && rect
          ? {
              x: point.x - rect.left - rect.width / 2,
              y: point.y - rect.top - rect.height / 2,
            }
          : undefined,
      );
      return;
    }
    const state = this.game.getState();
    const { player } = state;
    const car = taurus(state);
    if (car?.seats.includes(player.id)) {
      if (!point || car.seats[0] !== player.id) return;
      const world = this.mouseTracker.worldFromClientPoint(point.x, point.y);
      const { x, y } = this.touchOffset(world.x, world.y, car);
      this.touchDrive = driveToward(x, y, car.facingAngle);
      return;
    }
    let velocity = { vx: 0, vy: 0 };
    if (point) {
      const world = this.mouseTracker.worldFromClientPoint(point.x, point.y);
      const { x, y } = this.touchOffset(world.x, world.y);
      velocity = steerToward(x, y, PLAYER_BASE_SPEED);
    }
    const { vx, vy } = velocity;
    // Every online call is a message to the server.
    if (
      this.isOnlineMode() &&
      vx === this.localInputVx &&
      vy === this.localInputVy
    )
      return;
    this.handleUpdateVelocity(vx, vy);
  }

  private groundTouchButtons(): TouchButton[] {
    const state = this.game.getState();
    const { player } = state;
    const buttons: TouchButton[] = [];
    const add = (
      id: string,
      label: string,
      press: () => void,
      extra: Partial<TouchButton> = {},
    ): void => void buttons.push({ id, label, press, ...extra });

    if (player.velocityX || player.velocityY)
      this.touchFacing = Math.atan2(player.velocityY, player.velocityX);

    add("bag", "Bag", () => this.handleOpenInventory("inventory"));
    if (this.isOnlineMode())
      // An iPhone opens its keyboard only when a finger lifts.
      buttons.push({
        id: "say",
        label: "Say",
        tap: () => this.openCalloutComposer("speech"),
      });
    const car = taurus(state);
    const aboard = car?.seats.includes(player.id) ?? false;
    if (aboard) {
      add("car", "Exit", () => this.handleInteract(0, 0), { big: true });
      return buttons;
    }
    add("rest", player.resting ? "Wake" : "Rest", () => this.handleWait(), {
      on: player.resting,
    });
    if (player.resting) return buttons;

    if (player.hasCTDM && !this.isOnlineMode())
      add("slow", "Slow time", () => this.handleToggleCTDM(), {
        on: player.ctdmEnabled,
      });
    if (player.hasMatterManipulator) {
      const active = this.isMatterManipulatorActive();
      add("build", "Build", () => this.handleToggleMatterManipulator(), {
        on: active,
      });
      if (active && this.constructionTool.mode === "build")
        add("rotate", "Rotate", () => this.handleBuildAction("buildRotate"));
      if (active && !this.constructionTool.isConstructing) {
        const shape = (direction: "lower" | "raise") => (): void => {
          this.aimFromPlayer(
            Math.cos(this.touchFacing) * CELL_CONFIG.w,
            Math.sin(this.touchFacing) * CELL_CONFIG.w,
          );
          this.handlePrototypeElevationEdit(direction);
        };
        add("lower", "Dig", shape("lower"));
        add("raise", "Raise", shape("raise"));
      }
    }
    if (
      player.ammoReserve > 0 &&
      (player.weapon === WeaponType.PISTOL ||
        player.weapon === WeaponType.SMG ||
        player.weapon === WeaponType.SHOTGUN)
    )
      add("reload", "Reload", () => this.handleReload());

    if (car && inReach(state, player, car) && car.seats.length < 4)
      add(
        "car",
        !car.condition ? "Repair" : car.seats.length ? "Ride" : "Drive",
        () => this.handleInteract(0, 0),
        { big: true },
      );
    const held = player.inventorySlots[player.selectedBarSlot]?.type;
    const category = held ? ITEM_DEFS[held].category : "weapon-melee";
    const weapon = category.startsWith("weapon");
    add(
      "use",
      category === "weapon-ranged"
        ? "Fire"
        : category === "weapon-melee"
          ? "Hit"
          : category === "throwable"
            ? "Throw"
            : "Use",
      () => this.useSelectedByTouch(),
      {
        big: true,
        repeat: weapon,
        icon: held
          ? this.inventoryBar.getSlotIcon(player.selectedBarSlot)
          : null,
      },
    );
    return buttons;
  }

  private flightTouchButtons(flight: FlightSession): TouchButton[] {
    const button = (
      id: KeyBindingAction,
      label: string,
      extra: Partial<TouchButton> = {},
    ): TouchButton => ({
      id,
      label,
      press: () => flight.touchButton(id, true),
      release: () => flight.touchButton(id, false),
      ...extra,
    });
    const buttons = [button("flightBrake", "Brake", { big: true })];
    if (!flight.practice)
      buttons.push(
        button("flightMissile", "Missile", { big: true }),
        button("flightGuns", "Guns", { big: true }),
        button("flightCruise", "Cruise", { on: flight.isCruising() }),
        button("flightUtility", "Ability"),
        button("flightScan", "Scan"),
        button("flightScoop", "Scoop"),
        button("flightTow", "Tow"),
        button("flightPractice", "Practice"),
        button("flightChart", "Chart"),
      );
    buttons.push(button("gameMenu", flight.practice ? "Leave" : "Menu"));
    return buttons;
  }

  private triggerRightClickMove(tileX: number, tileY: number): void {
    if (seated(this.game.getState(), this.game.getState().player.id)) return;
    const state = this.game.getState();
    if (this.isLocalPlayerDead()) return;
    this.stopAutoMove(state);

    const index = idxFor(tileX, tileY, state.mapWidth);
    const visible = !state.options.fov || state.visible.has(index);
    const npc =
      visible &&
      state.entities.find(
        (entity) =>
          entity.id !== state.player.id &&
          entity.gridX === tileX &&
          entity.gridY === tileY &&
          canTalkTo(entity),
      );
    const sign =
      (visible || state.explored.has(index)) &&
      state.signs.find(
        (candidate) => candidate.x === tileX && candidate.y === tileY,
      );
    const item =
      visible &&
      state.entityManager.items.find(
        (entity) =>
          entity.gridX === tileX &&
          entity.gridY === tileY &&
          (entity.type === ItemType.VENDING_MACHINE ||
            ITEM_DEFS[entity.type]?.collectible !== false),
      );
    const target = { gridX: tileX, gridY: tileY };

    if (npc) {
      this.approachClickedTarget(state, { ...target, kind: "npc", id: npc.id });
      return;
    }
    if (sign) {
      this.approachClickedTarget(state, {
        ...target,
        kind: "sign",
        id: sign.id,
      });
      return;
    }

    const tileType = state.tiles.getTile(tileX, tileY);
    // An undiscovered door is treated like any other unknown cell, so a click
    // cannot give it away.
    const isDoor =
      (visible || state.explored.has(index)) &&
      (tileType === TileType.DOOR_CLOSED ||
        tileType === TileType.DOOR_OPEN ||
        tileType === TileType.DOOR_LOCKED);
    if (isDoor || (item && item.type === ItemType.VENDING_MACHINE)) {
      this.approachClickedTarget(state, { ...target, kind: "fixture" });
      return;
    }

    const hasCrop = Boolean(state.worldPlane.plots.get(index)?.crop);
    if (hasCrop && inCropReach(state, state.player, tileX, tileY)) {
      this.handleHarvest(tileX, tileY);
      return;
    }

    const isHole = tileType === TileType.HOLE;
    const stairs =
      tileType === TileType.STAIRS_DOWN
        ? "down"
        : tileType === TileType.STAIRS_UP
          ? "up"
          : null;
    if (state.player.gridX === tileX && state.player.gridY === tileY) {
      if (isHole) {
        this.executeHoleJump(tileX, tileY);
        return;
      }
      if (stairs) {
        if (stairs === "down") this.handleDescend();
        else this.handleAscend();
        return;
      }
    }

    if (item && !isHole && !stairs && !hasCrop) {
      this.approachClickedTarget(state, {
        ...target,
        kind: "pickup",
        id: item.id,
      });
      return;
    }
    // Remaining loot, crops, doors, and stairs on the cell all come first.
    const portal = portalAt(
      state.portals,
      { spaceId: state.worldSpaceId, planeId: state.worldPlaneId },
      tileX,
      tileY,
    );
    if (
      (visible || state.explored.has(index)) &&
      !hasCrop &&
      !portal &&
      !memorialYieldsToTile(tileType) &&
      state.memorials.some((stone) => stone.x === tileX && stone.y === tileY)
    ) {
      this.approachClickedTarget(state, { ...target, kind: "memorial" });
      return;
    }
    const path = findPathToClosestReachable(
      state.player.gridX,
      state.player.gridY,
      tileX,
      tileY,
      state.tiles,
      state.explored,
      state.entities,
      state.levelKind === "outside",
    );
    if (!path || path.length <= 1) return;
    this.startAutoMove(state, path);
    if (hasCrop) this.autoMoveHarvestTarget = target;
    if (isHole) this.autoMoveHoleTarget = target;
    if (stairs) this.autoMoveStairsTarget = { ...target, direction: stairs };
  }

  /**
   * Start a clicked interaction, or say so when there is no way to it. Later
   * re-routes call `approachInteraction` directly, so one click never alerts
   * more than once.
   */
  private approachClickedTarget(
    state: GameState,
    target: ClickInteraction,
  ): void {
    if (!this.approachInteraction(state, target)) {
      this.ui.showAlert("You can't find a way to reach that.");
    }
  }

  /** Interact now if in reach, else walk there. False when no route exists. */
  private approachInteraction(
    state: GameState,
    target: ClickInteraction,
  ): boolean {
    const { player, mapWidth, mapHeight } = state;
    const { gridX, gridY, kind, id } = target;
    const wraps = state.levelKind === "outside";
    const dx = wraps
      ? wrapDelta(player.gridX, gridX, mapWidth)
      : gridX - player.gridX;
    const dy = wraps
      ? wrapDelta(player.gridY, gridY, mapHeight)
      : gridY - player.gridY;
    const inReach =
      kind === "fixture"
        ? Math.abs(dx) + Math.abs(dy) === 1
        : Math.max(Math.abs(dx), Math.abs(dy)) <= 1;
    if (
      kind !== "pickup" &&
      inReach &&
      (kind !== "sign" || findReadableSign(state, player, gridX, gridY)) &&
      (kind !== "memorial" ||
        findReadableMemorials(state, player, gridX, gridY).length > 0)
    ) {
      this.handleInteractAt(gridX, gridY, id);
      return true;
    }

    const path = findInteractionRoute(state, target);
    if (!path) return false;
    this.autoMoveInteraction = target;
    this.startAutoMove(state, path);
    return true;
  }

  private startAutoMove(state: GameState, path: [number, number][]): void {
    this.autoMovePath = path;
    this.autoMovePathIndex = path.length > 1 ? 1 : 0;
    state.sim.targetTimeScale = REAL_TIME_SCALE;
    this.renderer.requestPlayerCameraFollow(state.player);
  }

  /**
   * Handle mouse-based firing
   */
  private handleMouseFire(): void {
    if (this.isDialogueActive()) return;
    // While the Matter Manipulator is active, left mouse mines via press-and-
    // drag (see the mousedown/move handlers), so the click itself does not fire.
    if (this.isMatterManipulatorActive()) return;
    // Fire with mouse aiming (dx/dy will be ignored)
    this.handleFire(0, 0);
  }

  /**
   * When a pet becomes friendly (offline), pop a modal to name it and record the
   * name on the creature. Online keeps the default name (the prompt would need a
   * server round-trip). The native prompt pauses the loop while open.
   */
  private handlePendingDogNaming(state: ReturnType<Game["getState"]>): void {
    const id = state.pendingDogNaming;
    if (!id) return;
    state.pendingDogNaming = undefined; // clear first to avoid re-prompting
    if (this.isOnlineMode()) return;
    const dog = state.entities.find((e) => e.id === id) as
      | { name?: string }
      | undefined;
    if (!dog) return;
    if (typeof window === "undefined" || typeof window.prompt !== "function") {
      return;
    }
    const entered = window.prompt("Your new dog! What's its name?", "Rex");
    const name = entered?.trim().slice(0, 20);
    if (name) {
      dog.name = name;
      this.game.addStory(`You name your new dog ${name}.`);
    }
  }

  /**
   * Update game logic at fixed timestep (called by GameLoop)
   */
  private update(dt: number): void {
    if (this.flight) {
      this.flight.step();
      Music.updateForFlight(this.flight.getDanger());
      if (!this.isOnlineMode() && !this.flight.practice) {
        advanceWorldClock(
          this.game.getState().clock,
          dt * REAL_TIME_SCALE * 1000,
        );
      }
      if (
        !this.isOnlineMode() &&
        (this.flight.destroyed || this.flight.towReady) &&
        !this.flight.practice
      ) {
        const pilot = this.game.getState().player.pilot;
        this.landOfflineFlight(
          this.flight.actorId,
          pilot?.lastDock &&
            Object.prototype.hasOwnProperty.call(FLIGHT_DOCKS, pilot.lastDock)
            ? pilot.lastDock
            : "baddlar",
          this.flight.destroyed,
        );
      }
      return;
    }
    const state = this.game.getState();
    const isDead = this.isLocalPlayerDead();
    this.motion.capture(state.entities);

    // Freeze the offline world while a conversation is open. Dialogue commands
    // still process (they step the sim directly); the world resumes the instant
    // the conversation ends and getConversationView() goes empty — a guaranteed
    // clear path independent of any pause bookkeeping.
    if (
      !this.isOnlineMode() &&
      (this.game.getConversationView() || this.game.getSignView())
    ) {
      state.sim.timeScale = 0;
      state.sim.targetTimeScale = 0;
      return;
    }

    // A newly befriended pet awaits a name (offline): prompt for one. The native
    // prompt blocks the loop, which naturally pauses the game while it's open.
    this.handlePendingDogNaming(state);

    // Keep the mouse tracker in sync with the renderer's windowed camera so
    // canvas→world conversion (used for aiming) stays accurate as it follows.
    this.syncMouseTrackerForState(state);

    if (this.isOnlineMode()) {
      if (!this.onlineConnected) {
        state.sim.targetTimeScale = 0;
      } else if (this.hasOnlineSnapshot) {
        // Advance click-to-move first so the steering velocity it sets feeds
        // this frame's prediction and gets sent to the server.
        const car = taurus(state);
        if (!car?.seats.includes(state.player.id)) {
          this.updateAutoMove(state);
          this.predictLocalPlayer(state, dt);
        } else if (car.seats[0] === state.player.id && !car.handingOver) {
          const client = this.getReadyOnlineClient();
          if (client) {
            const input = this.driveInput();
            let sample = this.pendingDrives.at(-1);
            if (
              !sample ||
              sample.elapsed >= 0.05 - 1e-6 ||
              input.brake !== sample.input.brake ||
              input.throttle !== sample.input.throttle ||
              input.steer !== sample.input.steer
            ) {
              const seq = client.sendAction({
                type: "DRIVE",
                generation: car.generation,
                ...input,
              });
              sample = { seq, input, dt: 0, elapsed: 0 };
              this.pendingDrives.push(sample);
              if (this.pendingDrives.length > 12) this.pendingDrives.shift();
            }
            const scaled = dt * state.sim.timeScale;
            sample.elapsed += dt;
            sample.dt += scaled;
            car.prevWorldX = car.worldX;
            car.prevWorldY = car.worldY;
            driveCar(car, input, scaled, state.tiles);
          }
        }
        // Glide remote entities between snapshots.
        this.interpolateRemoteEntities(state);
      }
      Music.updateForGameState(state);
      if (this.playerActedThisTick) {
        this.playerActedThisTick = false;
      }
      return;
    }

    this.updateAutoMove(state);

    // Smooth time scale transitions
    const timeDiff = state.sim.targetTimeScale - state.sim.timeScale;
    if (Math.abs(timeDiff) > 0.001) {
      // Interpolate toward target
      if (timeDiff > 0) {
        state.sim.timeScale = Math.min(
          state.sim.timeScale + TIME_SCALE_TRANSITION_SPEED,
          state.sim.targetTimeScale,
        );
      } else {
        state.sim.timeScale = Math.max(
          state.sim.timeScale - TIME_SCALE_TRANSITION_SPEED,
          state.sim.targetTimeScale,
        );
      }
    } else {
      // Snap to target when close enough
      state.sim.timeScale = state.sim.targetTimeScale;
    }

    // Apply time scaling to deltaTime
    const scaledDt = dt * state.sim.timeScale * REAL_TIME_SPEED;

    const car = taurus(state);
    if (car?.seats[0] === state.player.id) car.controls = this.driveInput();
    // Update physics (smooth movement with time scaling)
    this.physics.updatePhysics(state, scaledDt);

    // Update bullets
    this.physics.updateBullets(state, scaledDt);

    // Update explosives
    this.physics.updateExplosives(state);

    // Rebuild colliders immediately if walls were destroyed (outside sim tick)
    // This prevents players from colliding with invisible walls when bullets
    // destroy walls during real-time physics updates
    if (state.mapDirty) {
      state.mapDirty = false;
      this.physics.initializeMap(state.tiles);
    }

    // Rest and CTDM scale the calendar with the rest of the offline world.
    advanceWorldClock(state.clock, scaledDt * 1000);

    // Advance simulation ticks with time scaling
    state.sim.accumulatorMs += scaledDt * 1000;
    while (state.sim.accumulatorMs >= SIM_DT_MS) {
      stepSimulationTick(state);
      this.game.harvestFallenItems();
      this.playPendingSounds(state);
      this.consumePendingAlerts(state);
      this.consumePendingCallouts(state);
      state.sim.accumulatorMs -= SIM_DT_MS;
      this.game.updateFOV();

      // Update physics for any tiles that changed (e.g., doors opening/closing)
      if (state.changedTiles && state.changedTiles.size > 0) {
        for (const tileIndex of state.changedTiles) {
          const x = tileIndex % state.mapWidth;
          const y = Math.floor(tileIndex / state.mapWidth);
          this.physics.updateTile(state.tiles, x, y);
        }
        state.changedTiles.clear();
      }

      this.syncOfflineDeathState(state);

      // Check for descend flag
      if (state.shouldDescend) {
        state.shouldDescend = false;
        this.game.descend();

        this.reinitializePhysicsForCurrentState();

        this.centerOnPlayerSoon(LEVEL_TRANSITION_CAMERA_DELAY_MS);
      }

      if (state.shouldAscend) {
        state.shouldAscend = false;
        this.game.ascend();

        this.reinitializePhysicsForCurrentState();

        this.centerOnPlayerSoon(LEVEL_TRANSITION_CAMERA_DELAY_MS);
      }
    }

    if (
      typeof this.lastPlayerHp === "number" &&
      state.player.hp < this.lastPlayerHp &&
      this.autoMovePath
    ) {
      this.stopAutoMove(state);
    }
    this.lastPlayerHp = state.player.hp;

    // Check if player has stopped moving
    const player = state.player;
    const playerMoving =
      Math.abs(player.velocityX) > 0.1 || Math.abs(player.velocityY) > 0.1;

    // Compute CTDM threat level when the device is active
    this.currentThreatLevel =
      player.hasCTDM && player.ctdmEnabled ? this.computeThreatLevel(state) : 0;
    Music.updateForGameState(state);

    // Update target time scale based on CTDM status and threat
    if (isDead) {
      state.sim.targetTimeScale = REAL_TIME_SCALE;
    } else if (player.resting) {
      // Resting deliberately bypasses CTDM; the accelerated pace is the rest
      // mechanic, including when the player owns an active CTDM device.
      state.sim.targetTimeScale = REST_TIME_SCALE;
    } else if (playerMoving || this.playerActedThisTick) {
      // Moving or acted: real-time.
      state.sim.targetTimeScale = REAL_TIME_SCALE;
    } else if (player.hasCTDM && player.ctdmEnabled) {
      // CTDM active and stationary: threat-based time dilation
      const threat = this.currentThreatLevel;
      state.sim.targetTimeScale =
        SLOWMO_SCALE + (1 - threat) * (CTDM_IDLE_SCALE - SLOWMO_SCALE);
    } else {
      // No CTDM, or manually disabled: real-time.
      state.sim.targetTimeScale = REAL_TIME_SCALE;
    }

    // Reset flag at end of update
    if (this.playerActedThisTick) {
      this.playerActedThisTick = false;
    }
  }

  /**
   * Render game at variable framerate with interpolation (called by GameLoop)
   */
  private pendingDrives: {
    seq: number;
    input: DriveControls;
    elapsed: number;
    dt: number;
  }[] = [];
  private readonly vehicleHint = document.createElement("div");
  private readonly footsteps = new FootstepTracker();
  private nextAmbienceAt = 0;

  /** Footsteps and ambience are local: nothing about them is networked. */
  private updateSoundscape(state: ReturnType<Game["getState"]>): void {
    const riding = taurus(state)?.seats ?? [];
    for (const step of this.footsteps.update(state, riding))
      this.playSoundCue(
        step,
        state.player,
        state.levelKind,
        state.mapWidth,
        state.mapHeight,
      );
    const now = performance.now();
    if (now < this.nextAmbienceAt) return;
    this.nextAmbienceAt = now + AMBIENCE_INTERVAL_MS;
    Sound.setAmbience(ambienceFor(state));
  }

  /** Keys drive the car, or a finger does. A lifted finger brakes. */
  private driveInput(): DriveControls {
    if (this.touchDrive) return this.touchDrive;
    const keys = this.inputHandler.driveControls();
    return this.touch && !keys.throttle && !keys.steer
      ? { ...keys, brake: true }
      : keys;
  }

  private render(alpha = this.lastAlpha): void {
    this.lastAlpha = alpha;
    this.frameProfiler.frame(performance.now());
    this.touch?.update(performance.now());
    this.vehicleHint.hidden = true;
    if (this.flight) {
      this.clearTargetingPreview();
      this.syncFirstPlayTour();
      Sound.hoverMotor();
      Sound.shipEngine(
        this.gameLoop.isRunning() ? this.flight.getThrust() : undefined,
      );
      Sound.setAmbience({ "amb-space": 0.7 });
      this.renderer.renderFlight(this.flight, alpha);
      // Ground placement and health do not apply to a pilot in space.
      this.hudLayout.update(null);
      this.ui.clearCriticalHealth();
      // The clock stays on screen and keeps running during a flight.
      this.ui.updateClock(this.game.getState());
      return;
    }
    const state = this.game.getState();
    const car = taurus(state);
    Sound.shipEngine();
    this.updateSoundscape(state);
    const showCar =
      !this.characterModal.isOpen() &&
      !this.isDialogueActive() &&
      state.player.hp > 0;
    const motorOn =
      showCar &&
      this.gameLoop.isRunning() &&
      (!this.isOnlineMode() || this.hasOnlineSnapshot) &&
      !!car?.seats.includes(state.player.id);
    Sound.hoverMotor(
      motorOn && car ? Math.hypot(car.velocityX, car.velocityY) : undefined,
    );
    if (
      car &&
      showCar &&
      !this.touch &&
      (car.seats.includes(state.player.id) || inReach(state, state.player, car))
    ) {
      if (!this.vehicleHint.isConnected) {
        this.vehicleHint.style.cssText =
          "position:fixed;bottom:18%;left:50%;transform:translateX(-50%);background:#ffe9c2;color:#3b2255;box-shadow:3px 3px 0 #3b2255;padding:7px 13px;border-radius:5px;font:600 14px system-ui;pointer-events:none;z-index:12";
        document.body.append(this.vehicleHint);
      }
      this.vehicleHint.hidden = false;
      const driving = car.seats.includes(state.player.id);
      const label = driving
        ? (car.handingOver
            ? "Braking"
            : car.seats[0] === state.player.id
              ? "Driver"
              : "Passenger") +
          " · " +
          car.seats.length +
          "/4 · " +
          Math.round(Math.hypot(car.velocityX, car.velocityY)) +
          " px/s · " +
          (car.seats[0] === state.player.id
            ? "Brake [" +
              this.preferences.keyBindings.vehicleBrake.replace("Key", "") +
              "] · Exit"
            : car.velocityX || car.velocityY
              ? "Ask to stop"
              : "Exit")
        : car.condition
          ? car.velocityX || car.velocityY
            ? "Wait for a stop"
            : car.seats.length >= 4
              ? "Car full"
              : car.seats.length
                ? "Ride"
                : "Drive"
          : "Repair";
      this.vehicleHint.textContent =
        "Taurus · " +
        car.condition +
        "% · " +
        label +
        " [" +
        this.preferences.keyBindings.interact.replace("Key", "") +
        "]";
    }
    if (!this.isOnlineMode()) this.consumePendingAlerts(state);
    const isDead = this.isLocalPlayerDead();

    if (state.player.resting && !isDead) {
      this.clearTargetingPreview();
      this.restRenderFrame = (this.restRenderFrame + 1) % 4;
      if (this.restRenderFrame !== 0) return;
    } else {
      this.restRenderFrame = 0;
    }

    this.syncDialoguePanel();
    this.syncSignReader();
    this.syncFirstPlayTour();
    this.syncMouseTrackerForState(state);
    this.updateMatterManipulator();
    this.updateTargetingPreview(state);
    this.worldCalloutManager.setWorld(state.worldSpaceId, state.worldPlaneId);
    this.motion.setBlend(
      alpha,
      state.levelKind === "outside"
        ? {
            width: state.mapWidth * CELL_CONFIG.w,
            height: state.mapHeight * CELL_CONFIG.h,
          }
        : undefined,
    );
    this.renderer.render(
      state,
      isDead,
      this.worldCalloutManager.getActive(performance.now()),
    );
    this.worldMap.render(
      state,
      this.renderer.getCameraTopLeft(),
      this.renderer.getViewWorldSize(),
    );
    this.ui.updateStats(state.player);
    this.ui.updateClock(state);
    this.inventoryBar.update(state.player);
    // On a phone the player stays in the middle, clear of every panel, and
    // measuring the panels each frame would be wasted work.
    if (!this.touch)
      this.hudLayout.update(this.renderer.getPlayerScreenRect(state));
    if (this.characterModal.isOpen()) {
      this.characterModal.renderInventory(state.player);
    }
  }

  private isDialogueActive(): boolean {
    return (
      this.flight !== null ||
      this.commandPrompt?.isOpen() === true ||
      this.game.getConversationView() !== undefined ||
      this.dialoguePanel?.isOpen() === true ||
      this.game.getSignView() !== undefined ||
      this.signReader?.isOpen() === true
    );
  }

  private isFirstPlayTourEligible(): boolean {
    return (
      this.hasStartedGameLoop &&
      !this.isOnlineMode() &&
      this.flight === null &&
      this.introStory === null &&
      !this.isLocalPlayerDead() &&
      !this.isDialogueActive() &&
      !this.characterModal.isOpen() &&
      !document.body.classList.contains("imb-modal-open") &&
      !document.body.classList.contains("title-screen-active") &&
      !document.body.classList.contains("main-menu-active") &&
      !document.body.classList.contains("intro-story-active") &&
      !document.body.classList.contains("startup-loading") &&
      !document.body.classList.contains("world-callout-composing")
    );
  }

  private syncFirstPlayTour(): void {
    this.firstPlayTour.sync({
      visible: this.isFirstPlayTourEligible(),
      keyBindings: this.preferences.keyBindings,
    });
  }

  /** Keep presentation, focus, movement, and input ownership in lockstep. */
  private syncDialoguePanel(): void {
    const view =
      this.isOnlineMode() && (!this.onlineConnected || !this.hasOnlineSnapshot)
        ? undefined
        : this.game.getConversationView();
    this.dialoguePanel.update(view, this.dialogueHandlers);
    const isOpen = view !== undefined;

    if (isOpen && !this.dialogueWasOpen) {
      const state = this.game.getState();
      this.stopAutoMove(state);
      this.clearTargetingPreview();
      this.mmMouseDown = false;
      this.mmLastMinedIdx = null;
      this.inputHandler?.resetKeys();
    } else if (!isOpen && this.dialogueWasOpen) {
      this.inputHandler?.resetKeys();
    }
    this.dialogueWasOpen = isOpen;
  }

  /** Keep the sign reader and world input ownership synchronized. */
  private syncSignReader(): void {
    const view = this.game.getSignView();
    if (view?.activity && this.isLocalPlayerDead()) {
      this.signReaderHandlers.onClose();
      this.signReader.update(undefined, this.signReaderHandlers);
      return;
    }
    this.signReader.update(
      view,
      this.signReaderHandlers,
      this.game.getState().player,
    );
    const isOpen = view !== undefined;

    if (isOpen && !this.signReaderWasOpen) {
      const state = this.game.getState();
      this.stopAutoMove(state);
      this.clearTargetingPreview();
      this.mmMouseDown = false;
      this.mmLastMinedIdx = null;
      this.inputHandler?.resetKeys();
    } else if (!isOpen && this.signReaderWasOpen) {
      this.inputHandler?.resetKeys();
    }
    this.signReaderWasOpen = isOpen;
  }

  /**
   * Handle velocity updates from WASD input
   */
  private openCalloutComposer(kind: PlayerCalloutKind): void {
    if (this.isLocalPlayerDead() || this.characterModal.isOpen()) return;
    this.cancelAutoMove();
    this.clearTargetingPreview();
    this.inputHandler.resetKeys();
    if (this.isOnlineMode()) this.setOnlineMoveIntent(0, 0);
    this.calloutComposer.open(kind);
  }

  private handlePlayerCallout(kind: PlayerCalloutKind, rawText: string): void {
    const text = sanitizeWorldCalloutText(rawText);
    if (text.length === 0) return;

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "SPEAK", kind, text });
      return;
    }

    const state = this.game.getState();
    const accepted = emitWorldTextCallout(state, {
      kind,
      text,
      speakerId: state.player.id,
    });
    if (!accepted) return;
    const displayedCallouts = this.consumePendingCallouts(state);
    if (displayedCallouts.some((callout) => callout.id === accepted.id)) {
      this.calloutComposer.announce(kind, accepted.text);
    }
  }

  private handleUpdateVelocity(vx: number, vy: number): void {
    const state = this.game.getState();
    if (seated(state, state.player.id)) {
      this.renderer.requestPlayerCameraFollow(state.player);
      this.localInputVx = this.localInputVy = 0;
      return;
    }
    const player = state.player;

    if (player.resting) {
      player.velocityX = 0;
      player.velocityY = 0;
      this.localInputVx = 0;
      this.localInputVy = 0;
      return;
    }

    if (this.isOnlineMode()) {
      if (!this.onlineConnected) {
        player.velocityX = 0;
        player.velocityY = 0;
        return;
      }
      if (this.isLocalPlayerDead()) return;
      if (vx !== 0 || vy !== 0) {
        this.renderer.requestPlayerCameraFollow(player);
      }
      player.velocityX = vx;
      player.velocityY = vy;
      this.localInputVx = vx;
      this.localInputVy = vy;
      const client = this.getReadyOnlineClient();
      if (!client) {
        player.velocityX = 0;
        player.velocityY = 0;
        this.localInputVx = 0;
        this.localInputVy = 0;
        return;
      }
      client.sendVelocity(vx, vy);
      if (vx !== 0 || vy !== 0) {
        this.cancelAutoMove();
      }
      return;
    }

    // Don't allow movement if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    // Set player velocity directly
    if (vx !== 0 || vy !== 0) {
      this.renderer.requestPlayerCameraFollow(player);
    }
    player.velocityX = vx;
    player.velocityY = vy;

    // If player is moving, resume time
    if (vx !== 0 || vy !== 0) {
      state.sim.targetTimeScale = REAL_TIME_SCALE;
      this.playerActedThisTick = true;
      this.cancelAutoMove();
    }
  }

  /**
   * Cancel automatic movement
   */
  private cancelAutoMove(): void {
    this.autoMovePath = null;
    this.autoMovePathIndex = 0;
    this.clearAutoMoveTargets();
  }

  private clearAutoMoveTargets(): void {
    this.autoMoveHarvestTarget = null;
    this.autoMoveInteraction = null;
    this.autoMoveHoleTarget = null;
    this.autoMoveStairsTarget = null;
  }

  private stopAutoMove(state: ReturnType<Game["getState"]>): void {
    this.cancelAutoMove();
    const player = state.player;
    player.velocityX = 0;
    player.velocityY = 0;
    if (this.isOnlineMode()) this.setOnlineMoveIntent(0, 0);
  }

  /**
   * Apply a movement intent for the local player in online mode: predict it
   * locally and forward it to the authoritative server. Only re-sends when the
   * velocity changes meaningfully so click-to-move doesn't flood the socket.
   */
  private setOnlineMoveIntent(vx: number, vy: number): void {
    const changed =
      Math.abs(vx - this.localInputVx) > 1 ||
      Math.abs(vy - this.localInputVy) > 1;
    const player = this.game.getState().player;
    player.velocityX = vx;
    player.velocityY = vy;
    this.localInputVx = vx;
    this.localInputVy = vy;
    if (changed) this.getReadyOnlineClient()?.sendVelocity(vx, vy);
  }

  private updateAutoMove(state: ReturnType<Game["getState"]>): void {
    if (seated(state, state.player.id)) {
      this.cancelAutoMove();
      return;
    }
    if (!this.autoMovePath || this.autoMovePath.length === 0) {
      return;
    }

    if (this.isLocalPlayerDead()) {
      this.stopAutoMove(state);
      return;
    }

    const interaction = this.autoMoveInteraction;
    if (interaction?.kind === "npc" && interaction.id) {
      const npc = state.entityManager.getById(interaction.id);
      if (!npc || !canTalkTo(npc)) {
        this.stopAutoMove(state);
        return;
      }
      if (npc.gridX !== interaction.gridX || npc.gridY !== interaction.gridY) {
        this.stopAutoMove(state);
        this.approachInteraction(state, {
          ...interaction,
          gridX: npc.gridX,
          gridY: npc.gridY,
        });
        return;
      }
    }
    const player = state.player;
    const wraps = state.levelKind === "outside";
    const worldWidth = state.mapWidth * CELL_CONFIG.w;
    const worldHeight = state.mapHeight * CELL_CONFIG.h;

    const [targetX, targetY] = this.autoMovePath[this.autoMovePathIndex];
    const rawTargetWorldX = targetX * CELL_CONFIG.w + CELL_CONFIG.w / 2;
    const rawTargetWorldY = targetY * CELL_CONFIG.h + CELL_CONFIG.h / 2;
    const targetWorldX = wraps
      ? nearestWrappedImage(rawTargetWorldX, player.worldX, worldWidth)
      : rawTargetWorldX;
    const targetWorldY = wraps
      ? nearestWrappedImage(rawTargetWorldY, player.worldY, worldHeight)
      : rawTargetWorldY;

    const dx = targetWorldX - player.worldX;
    const dy = targetWorldY - player.worldY;
    const distance = Math.hypot(dx, dy);

    // Use larger threshold to prevent oscillation (about 1/4 of a tile)
    if (distance <= 8) {
      // Offline we own the position and can snap to the waypoint; online the
      // server is authoritative, so just advance and let prediction carry us.
      if (!this.isOnlineMode()) {
        player.worldX = wraps
          ? wrapValue(targetWorldX, worldWidth)
          : targetWorldX;
        player.worldY = wraps
          ? wrapValue(targetWorldY, worldHeight)
          : targetWorldY;
        player.velocityX = 0;
        player.velocityY = 0;
      }
      this.autoMovePathIndex++;

      if (
        !this.autoMovePath ||
        this.autoMovePathIndex >= this.autoMovePath.length
      ) {
        const interactionTarget = this.autoMoveInteraction;
        const harvestTarget = this.autoMoveHarvestTarget;
        const holeTarget = this.autoMoveHoleTarget;
        const stairsTarget = this.autoMoveStairsTarget;
        this.clearAutoMoveTargets();
        if (harvestTarget)
          this.handleHarvest(harvestTarget.gridX, harvestTarget.gridY);
        this.autoMovePath = null;
        let queuedHoleJump = false;

        if (interactionTarget) {
          if (this.isOnlineMode()) this.setOnlineMoveIntent(0, 0);
          if (interactionTarget.kind === "pickup") {
            this.handlePickup(interactionTarget.id);
          } else {
            this.approachInteraction(state, interactionTarget);
          }
          return;
        }

        if (
          holeTarget &&
          holeTarget.gridX === player.gridX &&
          holeTarget.gridY === player.gridY
        ) {
          const holeTile =
            state.tiles.getTile(holeTarget.gridX, holeTarget.gridY) ===
            TileType.HOLE;
          // Online the server drops the player once they're on the hole tile;
          // offline we queue the deliberate hole jump locally.
          if (holeTile && !this.isOnlineMode()) {
            this.queueHoleJump(holeTarget.gridX, holeTarget.gridY);
            this.playerActedThisTick = true;
            queuedHoleJump = true;
          }
        }

        if (
          stairsTarget &&
          stairsTarget.gridX === player.gridX &&
          stairsTarget.gridY === player.gridY
        ) {
          if (stairsTarget.direction === "down") {
            this.handleDescend();
          } else {
            this.handleAscend();
          }
        }

        if (queuedHoleJump) {
          state.sim.targetTimeScale = REAL_TIME_SCALE;
        }

        // Arrived: stop the player on the server too.
        if (this.isOnlineMode()) this.setOnlineMoveIntent(0, 0);
      }
      return;
    }

    // Slow down when approaching waypoint to prevent overshooting
    const speed = PLAYER_BASE_SPEED;
    const approachDistance = 16; // Start slowing within half a tile
    const speedMultiplier = Math.min(1, distance / approachDistance);

    const vx = (dx / distance) * speed * speedMultiplier;
    const vy = (dy / distance) * speed * speedMultiplier;
    player.facingAngle = Math.atan2(dy, dx);

    if (this.isOnlineMode()) {
      this.renderer.requestPlayerCameraFollow(player);
      this.setOnlineMoveIntent(vx, vy);
    } else {
      this.renderer.requestPlayerCameraFollow(player);
      player.velocityX = vx;
      player.velocityY = vy;
    }
  }

  /**
   * Handle firing weapon
   */
  private handleFire(dx: number, dy: number): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();

    const state = this.game.getState();
    const player = state.player;

    if (this.isOnlineMode()) {
      let facingAngle: number | undefined;
      facingAngle = this.mouseTracker.getAngleFrom(
        player.worldX,
        player.worldY,
      );
      const target = this.mouseTracker.getWorldPosition();
      if (facingAngle !== undefined) player.facingAngle = facingAngle;
      // Predict the shot's audio locally so firing feels instant; the server
      // suppresses its echo of our own shoot sound to avoid doubling. The bullet
      // and hit resolution stay server-authoritative.
      const usesAmmo =
        player.weapon === WeaponType.PISTOL ||
        player.weapon === WeaponType.SMG ||
        player.weapon === WeaponType.SHOTGUN;
      const usesLaser = player.weapon === WeaponType.LASER;
      const emitsLaser =
        usesLaser ||
        (player.weapon === WeaponType.PISTOL &&
          player.inventorySlots[player.selectedBarSlot]?.rarity ===
            "legendary");
      const hasWeaponAmmo =
        player.weapon === WeaponType.SHOTGUN
          ? player.ammo >= 4
          : usesAmmo && player.ammo > 0;
      if (hasWeaponAmmo || (usesLaser && player.laserCharge > 0)) {
        const predictedSound = emitsLaser
          ? SoundEffect.LASER_SHOOT
          : player.weapon === WeaponType.SMG
            ? SoundEffect.SMG_SHOOT
            : player.weapon === WeaponType.SHOTGUN
              ? SoundEffect.SHOTGUN_BLAST
              : SoundEffect.SHOOT;
        Sound.play(predictedSound);
      }
      this.dispatchOnlineAction({
        type: "USE_ITEM",
        dx,
        dy,
        facingAngle,
        targetWorldX: target.x,
        targetWorldY: target.y,
      });
      return;
    }

    // Set player's facing angle based on mouse position for bullet direction
    const angle = this.mouseTracker.getAngleFrom(player.worldX, player.worldY);
    player.facingAngle = angle;

    this.runOfflinePlayerCommand(CommandType.USE_ITEM, {
      type: "USE_ITEM",
      dx,
      dy,
      targetWorldX: this.mouseTracker.getWorldPosition().x,
      targetWorldY: this.mouseTracker.getWorldPosition().y,
    });
  }

  private handleSelectWeapon(slot: number): void {
    const state = this.game.getState();
    const player = state.player;
    let weapon: WeaponType | null = null;

    if (slot === 1) weapon = WeaponType.MELEE;
    if (slot === 2) weapon = WeaponType.PISTOL;
    if (slot === 3) weapon = WeaponType.GRENADE;
    if (slot === 4) weapon = WeaponType.LAND_MINE;

    if (!weapon) return;

    if (this.isOnlineMode()) {
      this.selectOnlineWeaponByType(weapon);
      return;
    }

    // Try to find the slot in the inventory bar that holds this weapon type
    const weaponItemType = weaponToItemType(weapon);
    if (weaponItemType !== null) {
      const barSlot = player.inventorySlots
        .slice(0, INVENTORY_BAR_SIZE)
        .findIndex((s) => s.type === weaponItemType);
      if (barSlot >= 0) {
        player.selectedBarSlot = barSlot;
      }
    } else {
      // Melee: find first empty bar slot or just keep current
    }

    player.weapon = weapon;
    this.invalidateTargetingPreview();
    this.ui.showAlert(`Weapon set: ${weapon}.`);
  }

  /**
   * Online: select the inventory bar slot that holds the given weapon (so the
   * authoritative server resolves the weapon from the player's real inventory).
   */
  private selectOnlineWeaponByType(weapon: WeaponType): void {
    const player = this.game.getState().player;
    const barSlot = player.inventorySlots
      .slice(0, INVENTORY_BAR_SIZE)
      .findIndex((s) => getWeaponForSlot(s) === weapon);
    if (barSlot >= 0) this.handleSelectInventorySlot(barSlot);
  }

  private handleInventorySwap(from: number, to: number): void {
    if (
      from === to ||
      !Number.isInteger(to) ||
      to < 0 ||
      to >= INVENTORY_TOTAL_SLOTS ||
      this.isDialogueActive() ||
      this.isLocalPlayerDead()
    )
      return;
    const { player } = this.game.getState();
    swapInventorySlots(player, from, to);
    player.weapon = getWeaponForSlot(
      player.inventorySlots[player.selectedBarSlot],
    );
    this.invalidateTargetingPreview();
    if (this.isOnlineMode())
      this.getReadyOnlineClient()?.swapInventory(from, to);
    this.inventoryBar.update(player);
    this.characterModal.renderInventory(player);
  }

  private readonly handleInventoryDiscard: InventoryDiscard = (
    item,
    destination,
  ) => {
    if (this.isDialogueActive() || this.isLocalPlayerDead()) return;
    if (
      item.type === ItemType.CTDM ||
      item.type === ItemType.MATTER_MANIPULATOR
    ) {
      this.ui.showAlert("Installed devices stay with your character.");
      return;
    }
    const action = {
      type: "DISCARD_ITEM",
      inventoryIndex: item.index,
      itemType: item.type,
      rarity: item.rarity,
      destination,
    } as const;
    if (this.isOnlineMode()) {
      this.dispatchOnlineAction(action);
      return;
    }
    const state = this.game.getState();
    resolveCommand(state, {
      id: crypto.randomUUID(),
      tick: state.sim.nowTick,
      actorId: state.player.id,
      type: CommandType.DISCARD_ITEM,
      data: action,
      priority: 0,
      source: "PLAYER",
    });
    this.inventoryBar.update(state.player);
    this.characterModal.renderInventory(state.player);
    this.invalidateTargetingPreview();
  };

  private handleSelectInventorySlot(slotIndex: number): void {
    if (slotIndex < 0 || slotIndex >= INVENTORY_BAR_SIZE) return;

    const state = this.game.getState();
    const player = state.player;

    // Apply locally for an instant response; the server is authoritative over
    // selectedBarSlot/weapon and confirms (or corrects) on the next snapshot.
    player.selectedBarSlot = slotIndex;
    player.weapon = getWeaponForSlot(player.inventorySlots[slotIndex]);
    this.invalidateTargetingPreview();

    if (this.isOnlineMode()) {
      this.selectOnlineWeapon(slotIndex);
    }
  }

  private handleCycleSlot(direction: number): void {
    const state = this.game.getState();
    const player = state.player;
    const next =
      (player.selectedBarSlot + direction + INVENTORY_BAR_SIZE) %
      INVENTORY_BAR_SIZE;
    this.handleSelectInventorySlot(next);
  }

  private handleOpenInventory(tab: ModalTab): void {
    const state = this.game.getState();

    if (this.characterModal.isOpen()) {
      if (this.characterModal.currentTab === tab) {
        // Same tab pressed again → close
        this.characterModal.close();
      } else {
        // Different tab → switch
        this.characterModal.open(tab, state.player);
      }
      return;
    }

    if (!this.isOnlineMode()) {
      this.gameLoop.pause();
    }
    this.clearTargetingPreview();
    this.inputHandler.resetKeys();
    this.vehicleHint.hidden = true;
    Sound.hoverMotor();
    Sound.play(SoundEffect.UI_OPEN);
    this.inventoryBar.setVisible(false);
    this.characterModal.open(tab, state.player);
    this.syncFirstPlayTour();
  }

  private handleCharacterModalClose(): void {
    this.inventoryBar.setVisible(true);
    if (!this.isOnlineMode()) {
      this.gameLoop.resume();
    }
    this.syncFirstPlayTour();
  }

  /**
   * Handle wait/rest
   */
  private handleWait(): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();
    this.inputHandler?.resetKeys();
    this.localInputVx = 0;
    this.localInputVy = 0;

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "WAIT" });
      return;
    }

    this.runOfflinePlayerCommand(CommandType.WAIT, { type: "WAIT" });
  }

  private queueHoleJump(tileX: number, tileY: number): void {
    const state = this.game.getState();
    if (!state.holeCreatedTiles) {
      state.holeCreatedTiles = new Set();
    }
    state.holeCreatedTiles.add(idxFor(tileX, tileY, state.mapWidth));
  }

  private executeHoleJump(tileX: number, tileY: number): void {
    if (this.isLocalPlayerDead()) {
      return;
    }

    if (this.isOnlineMode()) {
      // Online: holes are server-authoritative. Standing on a hole tile makes
      // the server drop just this player to the next level, so there's nothing
      // to do here beyond letting movement carry the player onto it.
      return;
    }

    const state = this.game.getState();
    this.queueHoleJump(tileX, tileY);

    // Resume time when player acts
    state.sim.targetTimeScale = REAL_TIME_SCALE;
    this.playerActedThisTick = true;

    // Execute immediately
    stepSimulationTick(state);

    this.finalizeImmediateOfflineAction(state);
  }

  /**
   * Handle door interaction
   */
  private sendDialogueChoice(
    choiceId: string,
    freeText: string | undefined,
    expectedRevision: number,
  ): void {
    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({
        type: "DIALOGUE_CHOICE",
        choiceId,
        freeText,
        expectedRevision,
      });
      return;
    }
    this.runOfflineDialogueCommand(CommandType.DIALOGUE_CHOICE, {
      type: "DIALOGUE_CHOICE",
      choiceId,
      freeText,
      expectedRevision,
    });
  }

  private sendDialogueLeave(expectedRevision: number): void {
    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "DIALOGUE_LEAVE", expectedRevision });
      return;
    }
    this.runOfflineDialogueCommand(CommandType.DIALOGUE_LEAVE, {
      type: "DIALOGUE_LEAVE",
      expectedRevision,
    });
  }

  private handleInteract(dx: number, dy: number): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();

    const ground = this.game.getState();
    const car = taurus(ground);
    if (
      car &&
      (seated(ground, ground.player.id) || inReach(ground, ground.player, car))
    ) {
      this.inputHandler.resetKeys();
      if (this.isOnlineMode()) {
        this.dispatchOnlineAction({
          type: "CAR",
          operation: car.seats.includes(ground.player.id)
            ? "exit"
            : car.condition
              ? "board"
              : "repair",
          generation: car.generation,
        });
        return;
      }
      this.runOfflinePlayerCommand(CommandType.INTERACT, {
        type: "INTERACT",
        targetId: TAURUS_ID,
        x: car.gridX,
        y: car.gridY,
      });
      this.inputHandler.resetKeys();
      return;
    }
    // Show prompt if no direction given
    if (dx === 0 && dy === 0) {
      this.ui.showAlert("Which direction?");
      return;
    }

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "INTERACT", dx, dy });
      return;
    }

    const state = this.game.getState();
    const player = state.player;

    const targetX = player.gridX + dx;
    const targetY = player.gridY + dy;

    this.runOfflinePlayerCommand(CommandType.INTERACT, {
      type: "INTERACT",
      x: targetX,
      y: targetY,
    });
  }

  private handleInteractAt(x: number, y: number, targetId?: string): void {
    this.cancelAutoMove();
    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "INTERACT_AT", x, y, targetId });
      return;
    }
    this.runOfflinePlayerCommand(CommandType.INTERACT, {
      type: "INTERACT",
      x,
      y,
      targetId,
      exact: true,
    });
  }

  private handleHarvest(tileX: number, tileY: number): void {
    if (this.isLocalPlayerDead()) return;
    const action = { type: "HARVEST", tileX, tileY } as const;
    if (this.isOnlineMode()) this.dispatchOnlineAction(action);
    else this.runOfflinePlayerCommand(CommandType.HARVEST, action);
  }

  /** Pick up items at the player's location. */
  private handlePickup(itemId?: string): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "PICKUP", itemId });
      return;
    }

    this.runOfflinePlayerCommand(CommandType.PICKUP, {
      type: "PICKUP",
      itemId,
    });
  }

  /**
   * Handle reload
   */
  private handleReload(): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "RELOAD" });
      return;
    }

    this.runOfflinePlayerCommand(CommandType.RELOAD, { type: "RELOAD" });
  }

  /**
   * Handle descending stairs
   */
  private handleDescend(): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "DESCEND" });
      return;
    }

    const currentState = this.game.getState();
    const state = this.runOfflinePlayerCommand(
      CommandType.DESCEND,
      { type: "DESCEND" },
      {
        tick:
          currentState.sim.mode === "PLANNING"
            ? currentState.sim.nowTick
            : currentState.sim.nowTick + 1,
        resumeTime: false,
        executeImmediately: currentState.sim.mode === "PLANNING",
      },
    );

    if (state.sim.mode === "PLANNING") {
      if (state.shouldDescend) {
        state.shouldDescend = false;
        this.game.descend();
        // Center on player after level transition
        this.centerOnPlayerSoon(LEVEL_TRANSITION_CAMERA_DELAY_MS);
      }
    }
  }

  /**
   * Handle ascending stairs
   */
  private handleAscend(): void {
    // Don't allow actions if player is dead
    if (this.isLocalPlayerDead()) {
      return;
    }

    this.cancelAutoMove();

    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "ASCEND" });
      return;
    }

    const currentState = this.game.getState();
    const state = this.runOfflinePlayerCommand(
      CommandType.ASCEND,
      { type: "ASCEND" },
      {
        tick:
          currentState.sim.mode === "PLANNING"
            ? currentState.sim.nowTick
            : currentState.sim.nowTick + 1,
        resumeTime: false,
        executeImmediately: currentState.sim.mode === "PLANNING",
      },
    );

    if (state.sim.mode === "PLANNING") {
      if (state.shouldAscend) {
        state.shouldAscend = false;
        this.game.ascend();
        // Center on player after level transition
        this.centerOnPlayerSoon(LEVEL_TRANSITION_CAMERA_DELAY_MS);
      }
    }
  }

  /** Open commands after stopping all continuous world actions. */
  private disposeFlight(): void {
    this.flight?.dispose();
    this.flight = null;
    this.inputHandler?.resetKeys();
  }

  private boardOfflineHull(hull: HullId): void {
    const state = this.game.getState();
    if (this.isOnlineMode()) {
      this.ui.showAlert("Launch is available offline.");
      return;
    }
    const from = atFlightPort(state, state.player);
    const pilot = state.player.pilot;
    if (
      this.flight ||
      seated(state, state.player.id) ||
      !from ||
      !pilot?.hulls.includes(hull) ||
      cargoUnits(state.player) > maxCargo(hull, pilot.outfits?.[hull])
    )
      return;
    this.offlineFlightWorld ??= createFlightSystem(state.simulationSeed);
    const ship = launchFlightShip(
      this.offlineFlightWorld,
      state.player.id,
      hull,
      from,
    );
    if (!ship) {
      this.ui.showAlert("The outbound lane is obstructed.");
      return;
    }
    loadFlightHull(ship, state.player, from);
    this.signReaderHandlers.onClose();
    this.signReader.update(undefined, this.signReaderHandlers);
    this.cancelAutoMove();
    this.openOfflineFlight(this.offlineFlightWorld, ship.id);
  }

  private openOfflineFlight(world: FlightState, actorId: string): void {
    this.clearTargetingPreview();
    this.flight = new FlightSession(
      world,
      actorId,
      FLIGHT_DOCKS.baddlar,
      (dock) => {
        if (dock) this.landOfflineFlight(actorId, dock);
      },
      false,
      () => this.gameMenu.openPauseMenu(),
    );
    this.inputHandler.resetKeys();
    this.syncFirstPlayTour();
  }

  private landOfflineFlight(
    actorId: string,
    id: FlightDockId,
    rescue = false,
  ): void {
    const dock = FLIGHT_DOCKS[id];
    const world = this.offlineFlightWorld;
    const ship = world?.ships.find((actor) => actor.id === actorId);
    if (!this.game.visitGroundWorld({ ...dock.address, entry: "start" })) {
      if (id !== "baddlar") this.landOfflineFlight(actorId, "baddlar", rescue);
      else if (ship && !rescue) ship.towAt = undefined;
      return;
    }
    const player = this.game.getState().player;
    if (ship && world) parkFlightHull(world, ship, player, id, rescue);
    if (this.offlineFlightWorld)
      this.offlineFlightWorld.ships = this.offlineFlightWorld.ships.filter(
        (ship) => ship.id !== actorId,
      );
    this.disposeFlight();
    this.clearTargetingPreview();
    this.reinitializePhysicsForCurrentState();
    this.renderer.centerOnPlayer(player, false);
    this.ui.showAlert(
      rescue
        ? `A rescue tug returned you to ${dock.name}. Your hull license is safe.`
        : `Landed at ${dock.name}.`,
    );
  }

  private openCommandPrompt(): void {
    if (this.characterModal.isOpen()) return;
    this.cancelAutoMove();
    this.clearTargetingPreview();
    this.inputHandler.resetKeys();
    this.mmMouseDown = false;
    this.mmLastMinedIdx = null;
    if (this.isOnlineMode()) this.setOnlineMoveIntent(0, 0);
    this.commandPrompt.open();
  }

  /** Register commands here; help, completion and validation use this metadata. */
  private createDevelopmentCommands(): DevelopmentCommands {
    const switches = ["on", "off", "toggle"];
    const enabled = (argument: string, current: boolean): boolean =>
      argument === "toggle" ? !current : argument === "on";
    return new DevelopmentCommands([
      {
        name: "flight",
        arguments: ["practice"],
        defaultArgument: "practice",
        description: "Fly the Retrowflex practice course offline.",
        run: () => {
          if (this.isOnlineMode() || this.isLocalPlayerDead())
            return "Flight practice requires a living offline pilot.";
          this.commandPrompt.close();
          this.inputHandler.resetKeys();
          const state = createFlightPractice();
          this.flight = new FlightSession(
            state,
            state.ships[0].id,
            PRACTICE_BEACON,
            () => {
              this.flight?.dispose();
              this.flight = null;
              this.inputHandler.resetKeys();
            },
            true,
          );
          return "Flight practice started. Escape returns to the ground sandbox.";
        },
      },
      {
        name: "godmode",
        arguments: switches,
        defaultArgument: "toggle",
        description:
          "Enable or disable invulnerability (server-authoritative online).",
        run: (argument) => {
          const current = this.game.getState().options.godMode;
          const target = enabled(argument, current);
          if (target === current)
            return `God mode is already ${target ? "on" : "off"}.`;
          this.handleToggleGodMode();
          return this.isOnlineMode()
            ? `Requested god mode ${target ? "on" : "off"}; awaiting server confirmation.`
            : `God mode ${target ? "on" : "off"}.`;
        },
      },
      {
        name: "fog",
        arguments: switches,
        defaultArgument: "toggle",
        description: "Toggle fog of war; off reveals the level. Offline only.",
        run: (argument) => {
          if (this.isOnlineMode())
            return "Fog is controlled by the multiplayer server; /fog is available offline only.";
          const current = this.game.getState().options.fov;
          const target = enabled(argument, current);
          if (target !== current) this.game.toggleFOV();
          return `Fog of war ${target ? "on" : "off"}.`;
        },
      },
      {
        name: "time",
        arguments: Object.keys(PHASE_START_HOURS),
        description:
          "Skip ahead to the next dawn, day, dusk or night. Offline only.",
        run: (argument) => {
          if (this.isOnlineMode())
            return "The multiplayer server keeps the time; /time is available offline only.";
          const state = this.game.getState();
          const { day, hour } = getWorldTime(state);
          // One hour in, where the phase has its full colors.
          const target = PHASE_START_HOURS[argument as DayPhase] + 1;
          setWorldTime(state.clock, target > hour ? day : day + 1, target);
          return `Skipped ahead to ${argument}.`;
        },
      },
      {
        name: "debug",
        arguments: switches,
        defaultArgument: "toggle",
        description: "Enable verbose diagnostic logging.",
        run: (argument) => {
          setDebug(enabled(argument, isDebug()));
          return `Debug logging ${isDebug() ? "on" : "off"}.`;
        },
      },
      {
        name: "console",
        arguments: ["open", "close"],
        defaultArgument: "open",
        description: "Open or close Electron developer tools.",
        run: async (argument) => {
          if (!window.native?.setDevToolsEnabled)
            return "The in-app developer console is available in Electron. In a browser, open Developer Tools from the browser menu.";
          const success = await window.native.setDevToolsEnabled(
            argument === "open",
          );
          if (!success)
            return "The developer console could not be changed for this window.";
          return `Developer console ${argument === "open" ? "opened" : "closed"}.`;
        },
      },
      {
        name: "profile",
        arguments: ["start", "stop", "status"],
        description: "Measure frame intervals (mean, p95 and average FPS).",
        run: (argument) => this.frameProfiler.command(argument),
      },
      {
        name: "transitions",
        arguments: ["toggle"],
        defaultArgument: "toggle",
        description:
          "Switch terrain transition comparison in the terrain prototype.",
        run: () =>
          this.handlePrototypeTransitionToggle()
            ? "Terrain transition comparison toggled."
            : "This command requires the offline terrain prototype (npm run dev:terrain).",
      },
    ]);
  }

  /** Raise/lower the terrain below the active cursor. */
  private handlePrototypeElevationEdit(direction: "lower" | "raise"): boolean {
    const state = this.game.getState();
    if (state.terrainPrototype) {
      const world = this.mouseTracker.getWorldPosition();
      const tile = this.cursorTileFromWorld(world.x, world.y);
      if (!tile) return false;
      this.game.editTerrainPrototypeElevation(
        tile.tileX,
        tile.tileY,
        direction === "lower" ? -1 : 1,
      );
      return true;
    }
    // Terrain shaping is a mining-mode tool; build modes keep the ground still.
    if (
      !this.isMatterManipulatorActive() ||
      this.constructionTool.isConstructing ||
      this.isLocalPlayerDead()
    )
      return false;
    const world = this.mouseTracker.getWorldPosition();
    const tile = this.cursorTileFromWorld(world.x, world.y);
    if (!tile || !this.tileInManipulatorReach(tile.tileX, tile.tileY)) {
      return false;
    }
    this.cancelAutoMove();
    this.sendWorldEdit({
      type: "SHAPE_TERRAIN",
      tileX: tile.tileX,
      tileY: tile.tileY,
      delta: direction === "lower" ? -1 : 1,
    });
    return true;
  }

  /**
   * Send a Matter Manipulator world edit. Offline it runs immediately as a
   * player command; online the same payload is stamped with the plane key so
   * the server drops edits aimed at a plane this player has since left.
   */
  private sendWorldEdit(data: WorldEditData): void {
    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({
        ...data,
        worldKey: networkWorldKey(this.game.getState()),
      });
      return;
    }
    this.runOfflinePlayerCommand(CommandType[data.type], data);
  }

  /** Toggle the shoreline resolver comparison without changing semantics. */
  private handlePrototypeTransitionToggle(): boolean {
    if (this.isOnlineMode()) return false;
    return this.game.toggleTerrainPrototypeTransitionMode() !== null;
  }

  /**
   * Handle God Mode toggle
   */
  private handleToggleGodMode(): void {
    if (this.isOnlineMode()) {
      this.dispatchOnlineAction({ type: "TOGGLE_GOD_MODE" });
      return;
    }

    this.game.toggleGodMode();
  }

  /**
   * Toggle the CTDM device on/off (C key)
   */
  private handleToggleCTDM(): void {
    if (this.isOnlineMode()) return;
    const state = this.game.getState();
    const player = state.player;
    if (!player.hasCTDM) return;
    player.ctdmEnabled = !player.ctdmEnabled;
    const statusMsg = player.ctdmEnabled ? "CTDM enabled." : "CTDM disabled.";
    this.ui.showAlert(statusMsg);
  }

  /**
   * Toggle the Matter Manipulator tool on/off (F key). While active, left-click
   * mines walls into placeable blocks, Shift-click places them, and the build
   * palette switches to placing or dismantling whole buildings. Online the
   * toggle is local to this client and survives every snapshot.
   */
  private handleToggleMatterManipulator(): void {
    const player = this.game.getState().player;
    if (!player.hasMatterManipulator) {
      this.ui.showAlert("You don't have a Matter Manipulator.");
      return;
    }
    if (this.isOnlineMode()) this.mmOnlineActive = !this.mmOnlineActive;
    player.matterManipulatorActive = this.isOnlineMode()
      ? this.mmOnlineActive
      : !player.matterManipulatorActive;
    if (!player.matterManipulatorActive) this.resetConstruction();
    this.invalidateTargetingPreview();
    const keys = this.preferences.keyBindings;
    this.ui.showAlert(
      player.matterManipulatorActive && this.touch
        ? "Matter Manipulator active. Touch a wall to mine it, or open ground to place the selected block."
        : player.matterManipulatorActive
          ? `Matter Manipulator active — drag to mine, Shift-click to place, ${keyCodeToLabel(keys.lowerTerrain)} / ${keyCodeToLabel(keys.raiseTerrain)} shape terrain, ${keyCodeToLabel(keys.buildMode)} to build.`
          : "Matter Manipulator stowed.",
    );
  }

  /** Route a Matter Manipulator shortcut; false lets the key fall through. */
  private handleBuildAction(action: BuildKeyAction): boolean {
    if (!this.isMatterManipulatorActive() || this.isLocalPlayerDead())
      return false;
    const tool = this.constructionTool;
    if (action === "buildMode") {
      tool.cycleMode();
      this.mmMouseDown = false;
      this.mmLastMinedIdx = null;
      this.invalidateTargetingPreview();
      return true;
    }
    if (tool.mode !== "build") return false;
    if (action === "buildRotate") tool.rotate();
    else tool.cycleBlueprint(action === "buildNext" ? 1 : -1);
    this.invalidateTargetingPreview();
    return true;
  }

  /** Leave build/dismantle mode (Escape, right click). */
  private cancelConstructionMode(): boolean {
    if (!this.constructionTool.cancel()) return false;
    this.mmTarget = { kind: "none" };
    this.invalidateTargetingPreview();
    return true;
  }

  /** Forget construction state on stow, death, and world transitions. */
  private resetConstruction(): void {
    this.constructionTool.reset();
    this.mmTarget = { kind: "none" };
    this.mmPreviewKey = "";
    this.mmMouseDown = false;
    this.mmLastMinedIdx = null;
    this.invalidateTargetingPreview();
  }

  /** Validate what a build/dismantle click would do on `tile`. */
  private computeConstructionTarget(tile: {
    tileX: number;
    tileY: number;
  }): ConstructionTarget {
    const state = this.game.getState();
    const player = state.player;
    const tool = this.constructionTool;
    if (tool.mode === "build") {
      const blueprint = tool.blueprint;
      if (!blueprint) return { kind: "none" };
      return {
        kind: "build",
        preview: previewBuilding(
          state,
          player,
          blueprint.key,
          tool.rotation,
          tile.tileX,
          tile.tileY,
        ),
      };
    }
    if (tool.mode !== "dismantle") return { kind: "none" };
    const plane = state.worldPlane;
    const index = plane.indexFor(tile.tileX, tile.tileY);
    const placement = plane.reservations.get(index);
    if (!placement) return { kind: "none" };
    const reason = dismantleProblem(
      state,
      player,
      tile.tileX,
      tile.tileY,
      placement.id,
    );
    if (state.options.fov && !state.explored.has(index))
      return { kind: "none" };
    const cells = buildingCells(placement, plane.width, plane.height).map(
      (cell) => ({ x: cell.x, y: cell.y, reason }),
    );
    return {
      kind: "dismantle",
      placement,
      tileX: tile.tileX,
      tileY: tile.tileY,
      preview: {
        blueprint: placement.blueprint,
        rotation: placement.rotation,
        x: placement.x,
        y: placement.y,
        cells,
        reason,
      },
    };
  }

  /** Single left click in build/dismantle mode: commit or explain why not. */
  private commitConstructionAtCursor(clientX: number, clientY: number): void {
    if (this.isLocalPlayerDead()) return;
    const world = this.mouseTracker.worldFromClientPoint(clientX, clientY);
    const tile = this.cursorTileFromWorld(world.x, world.y);
    if (!tile) return;
    const target = this.computeConstructionTarget(tile);
    this.mmTarget = target;
    this.mmPreviewKey = "";
    if (target.kind === "none") {
      this.ui.showAlert(
        this.constructionTool.mode === "build"
          ? "No blueprint selected."
          : "Point at a building to dismantle it.",
      );
      return;
    }
    if (target.preview.reason) {
      this.ui.showAlert(target.preview.reason);
      return;
    }
    this.cancelAutoMove();
    if (target.kind === "build") {
      this.sendWorldEdit({
        type: "BUILD",
        tileX: target.preview.x,
        tileY: target.preview.y,
        blueprint: target.preview.blueprint,
        rotation: target.preview.rotation,
      });
    } else {
      this.sendWorldEdit({
        type: "DISMANTLE",
        tileX: target.tileX,
        tileY: target.tileY,
        buildingId: target.placement.id,
      });
    }
    const untilMs = performance.now() + MM_ZAP_DURATION_MS;
    for (const cell of target.preview.cells) {
      this.mmZaps.push({ tileX: cell.x, tileY: cell.y, untilMs });
    }
  }

  /** Palette status for the cursor's current build/dismantle target. */
  private constructionPaletteTarget(): BuildPaletteInputs["target"] {
    const target = this.mmTarget;
    if (target.kind === "none") return { kind: "none" };
    if (target.preview.reason) {
      return { kind: "blocked", reason: target.preview.reason };
    }
    const spec = BLUEPRINTS.find(
      (entry) => entry.key === target.preview.blueprint,
    );
    const name = spec?.name ?? "building";
    const verb = this.touch ? "Tap again" : "Click";
    if (target.kind === "build") {
      return { kind: "ready", label: `${verb} to build the ${name}.` };
    }
    return {
      kind: "ready",
      label: spec
        ? `${verb} to dismantle the ${name} — refunds ${spec.count} × ${itemName(spec.material)}.`
        : `${verb} to dismantle the ${name}.`,
    };
  }

  /** Translate a world position to a tile, wrapping on toroidal levels. */
  private cursorTileFromWorld(
    worldX: number,
    worldY: number,
  ): { tileX: number; tileY: number } | null {
    const state = this.game.getState();
    let tileX = Math.floor(worldX / CELL_CONFIG.w);
    let tileY = Math.floor(worldY / CELL_CONFIG.h);
    if (state.levelKind === "outside") {
      tileX = ((tileX % state.mapWidth) + state.mapWidth) % state.mapWidth;
      tileY = ((tileY % state.mapHeight) + state.mapHeight) % state.mapHeight;
    }
    if (!inBoundsFor(tileX, tileY, state.mapWidth, state.mapHeight))
      return null;
    return { tileX, tileY };
  }

  /** Whether the local player has the tool out (local toggle when online). */
  private isMatterManipulatorEquipped(): boolean {
    const player = this.game.getState().player;
    const enabled = this.isOnlineMode()
      ? this.mmOnlineActive
      : player.matterManipulatorActive;
    return player.hasMatterManipulator && enabled;
  }

  /** Whether the tool is out and world clicks belong to it right now. */
  private isMatterManipulatorActive(): boolean {
    const state = this.game.getState();
    return (
      !this.isDialogueActive() &&
      this.isMatterManipulatorEquipped() &&
      !state.player.resting &&
      !this.isLocalPlayerDead() &&
      !seated(state, state.player.id)
    );
  }

  /** Reach check shared with the engine (wraps across the surface seam). */
  private tileInManipulatorReach(tileX: number, tileY: number): boolean {
    const state = this.game.getState();
    return withinManipulatorReach(state, state.player, tileX, tileY);
  }

  /**
   * Shift-click with the Matter Manipulator: place whatever is selected in the
   * inventory. Non-placeable selections are rejected with a log message.
   */
  private handlePlaceBlock(worldX: number, worldY: number): void {
    if (this.isLocalPlayerDead()) return;
    const state = this.game.getState();
    const player = state.player;
    const selected =
      player.inventorySlots[player.selectedBarSlot]?.type ?? null;
    if (!selected) {
      this.ui.showAlert("Select something to place first.");
      return;
    }
    if (!isPlaceableItem(selected)) {
      this.ui.showAlert(
        `You can't place the ${itemName(selected)} with the Matter Manipulator.`,
      );
      return;
    }
    if ((player.itemCounts[selected] ?? 0) <= 0) {
      this.ui.showAlert(`No ${itemName(selected)} left to place.`);
      return;
    }
    const tile = this.cursorTileFromWorld(worldX, worldY);
    if (!tile) return;
    this.cancelAutoMove();
    this.sendWorldEdit({
      type: "PLACE_BLOCK",
      tileX: tile.tileX,
      tileY: tile.tileY,
      itemType: selected,
    });
  }

  /**
   * Mine the tile currently under the cursor if it's a fresh, in-range fixture.
   * Called on mousedown and every frame while the button is held (press-drag),
   * so a swipe carves a swath. Each mined tile registers a lightning "zap".
   */
  private tryMineAtCursor(): void {
    if (this.isLocalPlayerDead()) return;
    const world = this.mouseTracker.getWorldPosition();
    const tile = this.cursorTileFromWorld(world.x, world.y);
    if (!tile) return;
    if (!this.tileInManipulatorReach(tile.tileX, tile.tileY)) return;
    const state = this.game.getState();
    const idx = idxFor(tile.tileX, tile.tileY, state.mapWidth);
    if (idx === this.mmLastMinedIdx) return; // already handled this tile
    this.mmLastMinedIdx = idx;

    const t = state.tiles.getTile(tile.tileX, tile.tileY);
    // Skip non-minable terrain silently to avoid log spam while dragging.
    if (minedItemForTile(t) === null && !state.worldPlane.plots.get(idx)?.crop)
      return;

    this.cancelAutoMove();
    this.sendWorldEdit({
      type: "MINE",
      tileX: tile.tileX,
      tileY: tile.tileY,
    });
    this.mmZaps.push({
      tileX: tile.tileX,
      tileY: tile.tileY,
      untilMs: performance.now() + MM_ZAP_DURATION_MS,
    });
  }

  /**
   * Per-frame Matter Manipulator upkeep: continue press-drag mining and hand
   * the renderer the highlight + lightning overlay.
   */
  private updateMatterManipulator(): void {
    const state = this.game.getState();
    // Any plane change (stairs, portals, holes, new game, load) or death backs
    // out of build/dismantle so a stale preview never commits elsewhere.
    const worldKey = networkWorldKey(state);
    if (worldKey !== this.mmWorldKey) {
      this.mmWorldKey = worldKey;
      this.resetConstruction();
    }
    if (
      !this.isMatterManipulatorEquipped() ||
      (this.constructionTool.isConstructing && this.isLocalPlayerDead())
    ) {
      if (this.constructionTool.isConstructing) this.resetConstruction();
    }
    const active = this.isMatterManipulatorActive();

    if (!active) {
      this.mmMouseDown = false;
      this.mmLastMinedIdx = null;
      this.mmZaps.length = 0;
      this.mmTarget = { kind: "none" };
      this.mmPreviewKey = "";
      this.renderer.setMatterManipulatorOverlay(null);
      this.buildPalette.update(null);
      return;
    }

    if (this.mmMouseDown && !this.constructionTool.isConstructing) {
      this.tryMineAtCursor();
    }

    const now = performance.now();
    this.mmZaps = this.mmZaps.filter((z) => z.untilMs > now);

    const world = this.mouseTracker.getWorldPosition();
    const tile = this.cursorTileFromWorld(world.x, world.y);
    const inRange =
      tile !== null && this.tileInManipulatorReach(tile.tileX, tile.tileY);
    this.refreshConstructionTarget(tile);
    this.renderer.setMatterManipulatorOverlay({
      active: true,
      cursorTileX: tile?.tileX ?? 0,
      cursorTileY: tile?.tileY ?? 0,
      hasCursorTile: tile !== null,
      inRange,
      zapTiles: this.mmZaps.map((z) => ({ tileX: z.tileX, tileY: z.tileY })),
      dismantling: this.mmTarget.kind === "dismantle",
      preview:
        this.mmTarget.kind === "none" ? undefined : this.mmTarget.preview,
    });

    const keys = this.preferences.keyBindings;
    const player = state.player;
    this.buildPalette.update(
      buildPaletteView({
        tool: this.constructionTool,
        size: buildingSize,
        materialCount: (item) => craftingIngredientCount(player, item),
        materialName: itemName,
        keys: {
          mode: keyCodeToLabel(keys.buildMode),
          rotate: keyCodeToLabel(keys.buildRotate),
          previous: keyCodeToLabel(keys.buildPrevious),
          next: keyCodeToLabel(keys.buildNext),
          cancel: keyCodeToLabel(keys.gameMenu),
        },
        target: this.constructionPaletteTarget(),
      }),
    );
  }

  /**
   * Re-validate the hovered build/dismantle target only when something it
   * depends on changed: the tile, tool selection, sim tick, or a snapshot.
   * Preview validation includes an entrance path search, so skipping
   * unchanged frames keeps the overlay cheap.
   */
  private refreshConstructionTarget(
    tile: { tileX: number; tileY: number } | null,
  ): void {
    const tool = this.constructionTool;
    if (!tile || !tool.isConstructing) {
      this.mmTarget = { kind: "none" };
      this.mmPreviewKey = "";
      return;
    }
    const state = this.game.getState();
    const key = [
      tile.tileX,
      tile.tileY,
      tool.mode,
      tool.blueprint?.key,
      tool.rotation,
      state.sim.nowTick,
      this.mmSnapshotSerial,
    ].join("|");
    if (key === this.mmPreviewKey) return;
    this.mmPreviewKey = key;
    this.mmTarget = this.computeConstructionTarget(tile);
  }

  private syncMouseTrackerForState(state: GameState): void {
    this.mouseTracker.setScale(this.renderer.getScale());
    const camTopLeft = this.renderer.getCameraTopLeft();
    this.mouseTracker.setCameraTopLeft(camTopLeft.x, camTopLeft.y);
    this.mouseTracker.setWorldWrap(
      state.levelKind === "outside",
      state.mapWidth * CELL_CONFIG.w,
      state.mapHeight * CELL_CONFIG.h,
    );
  }

  private invalidateTargetingPreview(): void {
    this.lastEmptyHandKey = "";
    this.lastEmptyHandPreview = null;
  }

  private clearTargetingPreview(): void {
    this.invalidateTargetingPreview();
    this.targetReticle?.clear();
  }

  private isTargetingPreviewEnabled(state: GameState): boolean {
    return (
      this.pointerOverCanvas &&
      this.pointerClient !== null &&
      this.windowFocused &&
      !document.hidden &&
      this.flight === null &&
      this.introStory === null &&
      !this.characterModal.isOpen() &&
      !this.isDialogueActive() &&
      !document.body.classList.contains("imb-modal-open") &&
      !document.body.classList.contains("world-callout-composing") &&
      this.gameLoop.isRunning() &&
      !this.isLocalPlayerDead() &&
      !state.player.resting &&
      !(state.player.fallDistance ?? 0) &&
      !seated(state, state.player.id) &&
      (!this.isOnlineMode() || (this.onlineConnected && this.hasOnlineSnapshot))
    );
  }

  private buildTargetConstructionContext(): TargetConstructionContext {
    const tool = this.constructionTool;
    const blueprint = tool.blueprint;
    return {
      mode: tool.mode,
      blueprintKey: blueprint?.key,
      blueprintName: blueprint?.name,
      rotation: tool.rotation,
      buildPreview:
        this.mmTarget.kind === "build" ? this.mmTarget.preview : undefined,
      dismantlePreview:
        this.mmTarget.kind === "dismantle" ? this.mmTarget.preview : undefined,
      dismantlePlacement:
        this.mmTarget.kind === "dismantle"
          ? this.mmTarget.placement
          : undefined,
      dismantleTile:
        this.mmTarget.kind === "dismantle"
          ? { x: this.mmTarget.tileX, y: this.mmTarget.tileY }
          : undefined,
    };
  }

  private updateTargetingPreview(state: GameState): void {
    if (!this.targetReticle) return;

    const worldKey = networkWorldKey(state);
    if (worldKey !== this.lastTargetWorldKey) {
      this.lastTargetWorldKey = worldKey;
      this.clearTargetingPreview();
    }

    if (!this.isTargetingPreviewEnabled(state) || !this.pointerClient) {
      this.clearTargetingPreview();
      return;
    }

    const pointerWorld = this.mouseTracker.worldFromClientPoint(
      this.pointerClient.x,
      this.pointerClient.y,
    );
    const mmActive = this.isMatterManipulatorActive();
    const player = state.player;
    const selectedItem =
      player.inventorySlots[player.selectedBarSlot]?.type ?? null;
    const tile = this.cursorTileFromWorld(pointerWorld.x, pointerWorld.y);

    let preview: TargetPreview | null;
    if (!mmActive && selectedItem === null && tile) {
      const cacheKey = [
        worldKey,
        tile.tileX,
        tile.tileY,
        player.gridX,
        player.gridY,
        Math.round(player.worldX / 4),
        Math.round(player.worldY / 4),
        player.keys,
        player.itemCounts[ItemType.COIN] ?? 0,
        state.worldPlane.semanticRevision,
        state.explored.size,
        state.visible.size,
        state.sim.nowTick,
        this.mmSnapshotSerial,
        state.entities.length,
        state.signs.length,
        state.memorials.length,
      ].join("|");
      if (cacheKey === this.lastEmptyHandKey) {
        preview = this.lastEmptyHandPreview;
      } else {
        preview = computeTargetPreview({
          state,
          pointerWorld,
          enabled: true,
          matterManipulatorActive: false,
          shiftKey: this.shiftKeyDown,
        });
        this.lastEmptyHandKey = cacheKey;
        this.lastEmptyHandPreview = preview;
      }
    } else {
      this.invalidateTargetingPreview();
      preview = computeTargetPreview({
        state,
        pointerWorld,
        enabled: true,
        matterManipulatorActive: mmActive,
        construction: mmActive
          ? this.buildTargetConstructionContext()
          : undefined,
        shiftKey: this.shiftKeyDown,
      });
    }

    this.targetReticle.update(preview, this.pointerClient);
  }

  /**
   * Compute a 0–1 threat level from visible monsters and incoming bullets.
   * Higher values produce stronger time dilation when the player is stationary.
   */
  private computeThreatLevel(state: ReturnType<Game["getState"]>): number {
    const player = state.player;
    const sightPx = player.sight * CELL_CONFIG.w;
    const sightPxSq = sightPx * sightPx;
    const bulletDangerSq = CELL_CONFIG.w * 5 * (CELL_CONFIG.w * 5);
    let maxThreat = 0;

    for (const entity of state.entities) {
      if (entity.kind === EntityKind.MONSTER) {
        if (
          entity.hp <= 0 ||
          (entity.type === MonsterType.TRI_CORNE && entity.peaceful)
        )
          continue;
        if (
          !state.visible.has(idxFor(entity.gridX, entity.gridY, state.mapWidth))
        ) {
          continue;
        }

        const dx = entity.worldX - player.worldX;
        const dy = entity.worldY - player.worldY;
        const distSq = dx * dx + dy * dy;
        if (distSq > sightPxSq) continue;

        const proximity = 1 - Math.sqrt(distSq) / sightPx;
        const alerted = (entity.alertLevel ?? 0) > 10;
        const threat = proximity * (alerted ? 1.0 : 0.5);
        if (threat > maxThreat) maxThreat = threat;
      } else if (entity.kind === EntityKind.BULLET) {
        if (entity.ownerId === player.id) continue;
        const dx = entity.worldX - player.worldX;
        const dy = entity.worldY - player.worldY;
        if (dx * dx + dy * dy < bulletDangerSq) {
          maxThreat = Math.max(maxThreat, 0.95);
        }
      }
    }

    return Math.min(1, maxThreat);
  }

  /**
   * Handle new game
   */
  private handleNewGame(): void {
    if (this.openingLan) return;
    if (this.isOnlineMode()) {
      // Reset input state to prevent phantom movement after new game in multiplayer
      this.inputHandler.resetKeys();
      this.requestOnlineNewGame();
      return;
    }

    this.showIntroBeforeNewGame();
  }

  /** Respawn only from the visible death screen, preserving the current world. */
  private handleRespawn(): void {
    if (!this.isLocalPlayerDead()) return;

    this.cancelAutoMove();
    this.inputHandler.resetKeys();
    this.localInputVx = 0;
    this.localInputVy = 0;

    if (this.isOnlineMode()) {
      this.multiplayerClient?.requestRespawn();
      return;
    }

    if (!this.game.respawnPlayer()) return;
    this.syncGameOverOverlay(false);
    this.reinitializePhysicsForCurrentState();
    this.lastPlayerHp = this.game.getState().player.hp;
    this.render();
    this.centerOnPlayerSoon(LEVEL_TRANSITION_CAMERA_DELAY_MS);
  }

  private showIntroBeforeNewGame(): void {
    if (this.introStory) return;
    this.cancelAutoMove();
    this.clearTargetingPreview();
    this.inputHandler.resetKeys();
    this.gameLoop.pause();
    this.introStory = new IntroStory(() => {
      this.introStory = null;
      this.startNewSinglePlayerGame();
      this.gameLoop.resume();
    });
    this.syncFirstPlayTour();
  }

  private startNewSinglePlayerGame(): void {
    this.worldCalloutManager.clear();
    this.clearTargetingPreview();
    this.disposeFlight();
    this.offlineFlightWorld = undefined;
    this.game.reset(0);
    this.showOpeningAlert();

    this.syncGameOverOverlay(false);
    this.reinitializePhysicsForCurrentState();

    this.render();
    // Center on player after new game starts
    this.centerOnPlayerSoon(INITIAL_CAMERA_CENTER_DELAY_MS);
    this.lastPlayerHp = this.game.getState().player.hp;
  }

  /**
   * Handle save game
   */
  private handleSave(): void {
    if (this.openingLan) return;
    if (this.isOnlineMode()) {
      this.ui.showAlert("Save is disabled in online multiplayer.");
      this.render();
      return;
    }

    this.cancelAutoMove();
    this.clearTargetingPreview();
    this.inputHandler.resetKeys();
    this.gameMenu.closePauseMenu(true);
    this.saveSlotDialog.open("save").catch(() => {
      this.ui.showAlert("Unable to open save slots.");
      this.render();
    });
  }

  /**
   * Handle load game
   */
  private async handleLoad(): Promise<void> {
    if (this.openingLan) return;
    if (this.isOnlineMode()) {
      this.ui.showAlert("Load is disabled in online multiplayer.");
      this.render();
      return;
    }

    this.cancelAutoMove();
    this.clearTargetingPreview();
    this.inputHandler.resetKeys();
    this.gameMenu.closePauseMenu(true);
    this.saveSlotDialog.open("load").catch(() => {
      this.ui.showAlert("Unable to open save slots.");
      this.render();
    });
  }

  /**
   * Save the current game to a selected slot.
   */
  private async saveGameToSlot(slot: number): Promise<boolean> {
    try {
      this.render();
      const state = this.game.serialize();
      const active = this.flight && !this.flight.practice ? this.flight : null;
      const serializedState = {
        ...state,
        callouts: [],
        ...(this.offlineFlightWorld && {
          offlineFlight: {
            world: structuredClone(this.offlineFlightWorld),
            actorId: active?.actorId,
          },
        }),
      };
      const screenshotDataUrl = active
        ? await this.renderer.captureFlightSnapshot(active)
        : await this.renderer.capturePlayerSnapshot(this.game.getState(), 4);
      const record = createSaveSlotRecord(
        slot,
        serializedState,
        screenshotDataUrl,
      );
      await writeSaveSlot(slot, record);
      this.ui.showAlert(`Game saved to slot ${slot + 1}.`);
      this.render();
      return true;
    } catch (error) {
      console.error("Failed to save game:", error);
      // The save dialog is still open over the alerts, so it shows the reason.
      throw error;
    }
  }

  /**
   * Load game from a selected slot.
   */
  private async loadGameFromSlot(
    slot: number,
    options: { quiet?: boolean } = {},
  ): Promise<boolean> {
    if (this.isOnlineMode()) {
      return false;
    }

    try {
      const record = await readSaveSlot(slot);
      if (!record) return false;
      const loaded = new Game({ mode: "offline" });
      loaded.deserialize(record.state);
      const flight = record.state.offlineFlight;
      if (
        flight &&
        (!validFlightSave(flight.world) ||
          (flight.actorId !== undefined &&
            (loaded.getState().player.id !== flight.actorId ||
              !flight.world.ships.some(
                (ship) => ship.id === flight.actorId && !ship.npc,
              ))))
      )
        throw new Error("Invalid flight save");
      this.worldCalloutManager.clear();
      this.clearTargetingPreview();
      this.disposeFlight();
      this.game = loaded;
      this.offlineFlightWorld = record.state.offlineFlight?.world;
      const actorId = record.state.offlineFlight?.actorId;
      if (
        actorId &&
        this.offlineFlightWorld?.ships.some((ship) => ship.id === actorId)
      ) {
        this.openOfflineFlight(this.offlineFlightWorld, actorId);
      }
      this.reinitializePhysicsForCurrentState();
      this.syncGameOverOverlay(this.game.getState().player.hp <= 0);
      this.render();
      this.centerOnPlayerSoon(LEVEL_TRANSITION_CAMERA_DELAY_MS);
      this.lastPlayerHp = this.game.getState().player.hp;
      if (!options.quiet) {
        this.ui.showAlert(`Game loaded from slot ${slot + 1}.`);
        this.render();
      }
      return true;
    } catch (error) {
      console.error("Failed to load save:", error);
      if (!options.quiet) {
        this.ui.showAlert("Failed to load game.");
        this.render();
      }
      return false;
    }
  }

  private async loadMostRecentGame(
    options: { quiet?: boolean } = {},
  ): Promise<boolean> {
    try {
      const record = await readMostRecentSaveSlot();
      if (!record) return false;
      return this.loadGameFromSlot(record.slot, options);
    } catch (error) {
      console.error("Failed to load save:", error);
      return false;
    }
  }

  private async deleteGameSaveSlot(slot: number): Promise<boolean> {
    try {
      await deleteSaveSlot(slot);
      this.ui.showAlert(`Deleted save slot ${slot + 1}.`);
      this.render();
      return true;
    } catch (error) {
      console.error("Failed to delete save:", error);
      this.ui.showAlert("Failed to delete save.");
      this.render();
      return false;
    }
  }

  /**
   * Set the rendering scale
   */
  public setScale(scale: number): void {
    this.renderer.setScale(scale);
    const state = this.game.getState();
    this.renderer.render(state, this.isLocalPlayerDead());
    this.renderer.centerOnPlayer(state.player, false);
    this.syncMouseTrackerForState(state);
    this.invalidateTargetingPreview();
  }

  public dispose(): void {
    if (BROWSER_DEVELOPMENT && this.checkpointBeforeReload) {
      window.removeEventListener("pagehide", this.checkpointBeforeReload);
    }
    Sound.hoverMotor();
    Sound.shipEngine();
    Sound.setAmbience({});
    this.vehicleHint.remove();
    this.gameLoop.stop();
    this.flight?.dispose();
    this.flight = null;
    this.cancelAutoMove();
    this.gameMenu.dispose();
    this.dialoguePanel.dispose();
    this.signReader.dispose();
    this.commandPrompt.dispose();
    this.firstPlayTour.dispose();
    this.renderer.disposeLighting();
    this.inputHandler.dispose();
    this.mouseTracker.destroy();
    this.worldMap.dispose();
    this.hudLayout.dispose();
    this.touch?.dispose();
    this.multiplayerClient?.disconnect();

    if (this.gameCanvas) {
      this.gameCanvas.removeEventListener("click", this.onCanvasClick);
      this.gameCanvas.removeEventListener(
        "contextmenu",
        this.onCanvasContextMenu,
      );
      this.gameCanvas.removeEventListener("wheel", this.onCanvasWheel);
      this.gameCanvas.removeEventListener("mousedown", this.onCanvasMouseDown);
      this.gameCanvas.removeEventListener("mousemove", this.onCanvasMouseMove);
      this.gameCanvas.removeEventListener(
        "mouseenter",
        this.onCanvasMouseEnter,
      );
      this.gameCanvas.removeEventListener(
        "mouseleave",
        this.onCanvasMouseLeave,
      );
      window.removeEventListener("mouseup", this.onWindowMouseUp);
      window.removeEventListener("blur", this.onWindowBlur);
      window.removeEventListener("focus", this.onWindowFocus);
      window.removeEventListener("keydown", this.onWindowKeyModifier);
      window.removeEventListener("keyup", this.onWindowKeyModifier);
      document.removeEventListener(
        "visibilitychange",
        this.onDocumentVisibilityChange,
      );
      this.targetReticle?.dispose();
      this.targetReticle = null;
      this.gameCanvas = null;
    }

    if (this.newGameButton) {
      this.newGameButton.removeEventListener(
        "click",
        this.onNewGameButtonClick,
      );
      this.newGameButton = null;
    }

    if (this.respawnButton) {
      this.respawnButton.removeEventListener(
        "click",
        this.onRespawnButtonClick,
      );
      this.respawnButton = null;
    }

    this.introStory?.dispose();
    this.introStory = null;
    this.ui.dispose();
    this.saveSlotDialog.dispose();
    this.characterModal.close();
    this.characterModal.dispose();
    this.inventoryBar.dispose();
    this.buildPalette.dispose();
  }

  /** Show the opening line as a transient alert for a fresh game context. */
  private showOpeningAlert(): void {
    this.ui.clearAlerts();
    this.ui.showAlert("The city is quiet. Megacorp awaits to the northeast.");
  }
}

class MainMenuApp implements DarkWarApplication {
  private readonly gameMenu: GameMenu;
  private readonly saveSlotDialog: SaveSlotDialog;
  private readonly backdrop: HTMLElement;
  private introStory: IntroStory | null = null;
  private preferences: UserPreferences;
  private continueEnabled = false;
  private disposed = false;

  // Multiplayer state
  private mpClient: MultiplayerClient | null = null;
  private mpIsHosting = false;
  private mpPlayerName = "Player";

  constructor(
    private readonly startGame: (
      mode: InitialGameMode,
      loadSlot?: number,
    ) => void,
    private readonly startOnlineGame: (
      client: MultiplayerClient,
      playerName: string,
    ) => void,
  ) {
    this.preferences = loadPreferences();
    this.applyPreferences();

    this.backdrop = document.createElement("div");
    this.backdrop.className = "main-menu-backdrop";
    this.backdrop.style.setProperty(
      "--main-menu-art",
      'url("../img/main.webp")',
    );
    document.body.appendChild(this.backdrop);
    document.body.classList.add("main-menu-active");

    this.gameMenu = new GameMenu({
      pausesGame: false,
      allowPauseMenuClose: false,
      canContinue: false,
      mainMenuPresentation: true,
      preferences: this.preferences,
      onPreferencesChange: (preferences) =>
        this.handlePreferencesChange(preferences),
      onNewGame: () => this.launchGame("new"),
      onContinue: () => this.openLoadDialog(),
      onQuit: () => this.handleQuit(),
      // Multiplayer callbacks
      onMultiplayerHost: (gameName, playerName, resume) =>
        this.handleMultiplayerHost(gameName, playerName, resume),
      onMultiplayerJoin: (serverUrl, playerName) =>
        this.handleMultiplayerJoin(serverUrl, playerName),
      onMultiplayerStartGame: () => this.handleMultiplayerStartGame(),
      onMultiplayerLeaveLobby: () => this.handleMultiplayerLeave(),
      onMultiplayerGetServers: () => this.handleGetServers(),
      onMultiplayerStartDiscovery: () => this.handleStartDiscovery(),
      onMultiplayerStopDiscovery: () => this.handleStopDiscovery(),
    });
    this.saveSlotDialog = new SaveSlotDialog({
      onOpenChange: (isOpen) => {
        if (!isOpen && !this.disposed) {
          this.gameMenu.openPauseMenu();
        }
      },
      onLoadSlot: (slot) => {
        if (this.disposed) return Promise.resolve(false);
        this.startGame("load", slot);
        return Promise.resolve(true);
      },
      onDeleteSlot: async (slot) => {
        await deleteSaveSlot(slot);
        await this.refreshContinueEnabled();
        return true;
      },
    });

    this.setupNativeMenuHandlers();
    Music.setPlace("menu");
    Music.play();
    this.gameMenu.openPauseMenu();
    this.refreshContinueEnabled().catch(() => {});
  }

  // ── Multiplayer handlers ───────────────────────────────────────────────────────

  private async handleMultiplayerHost(
    gameName: string,
    playerName: string,
    resume: boolean,
  ): Promise<void> {
    if (this.disposed) return;
    this.mpPlayerName = playerName;
    this.mpIsHosting = true;

    try {
      // Start embedded server
      const result = await window.native?.serverStart(
        7777,
        gameName,
        undefined,
        resume,
      );
      if (!result?.ok) {
        this.mpIsHosting = false;
        this.gameMenu.setMultiplayerStatusMessage(
          `Failed to start server: ${result?.error ?? "Unknown error"}`,
        );
        return;
      }

      const port = result.port ?? 7777;

      // Start UDP broadcast so others can discover us
      await window.native?.discoveryStartBroadcast({
        name: gameName,
        host: playerName,
        wsPort: port,
        players: 0,
        maxPlayers: 4,
        phase: "lobby",
      });

      // Connect as first player
      this.connectMultiplayerClient(
        `ws://127.0.0.1:${port}`,
        "default",
        playerName,
      );
      this.gameMenu.setMultiplayerConnectionState("connecting");
    } catch (err) {
      this.gameMenu.setMultiplayerStatusMessage(
        `Error: ${err instanceof Error ? err.message : String(err)}`,
      );
      this.mpIsHosting = false;
    }
  }

  private handleMultiplayerJoin(serverUrl: string, playerName: string): void {
    if (this.disposed) return;
    this.mpPlayerName = playerName;
    this.mpIsHosting = false;
    // Set first: connecting can fail synchronously and report its own status.
    this.gameMenu.setMultiplayerConnectionState("connecting");
    this.connectMultiplayerClient(serverUrl, "default", playerName);
  }

  private handleMultiplayerStartGame(): void {
    this.mpClient?.requestStartGame();
  }

  private async handleMultiplayerLeave(): Promise<void> {
    if (this.mpClient) {
      this.mpClient.disconnect();
      this.mpClient = null;
    }

    if (this.mpIsHosting) {
      this.mpIsHosting = false;
      await window.native?.discoveryStopBroadcast();
      await window.native?.serverStop();
    }

    this.gameMenu.setMultiplayerConnectionState("disconnected");
  }

  private async handleGetServers(): Promise<DiscoveredServer[]> {
    try {
      return (await window.native?.discoveryGetServers()) ?? [];
    } catch {
      return [];
    }
  }

  private handleStartDiscovery(): void {
    window.native?.discoveryStartListen().catch(() => {});
  }

  private handleStopDiscovery(): void {
    window.native?.discoveryStopListen().catch(() => {});
  }

  private connectMultiplayerClient(
    serverUrl: string,
    roomId: string,
    playerName: string,
  ): void {
    // Disconnect any existing client
    if (this.mpClient) {
      this.mpClient.disconnect();
    }

    const client = new MultiplayerClient(serverUrl, roomId, playerName);
    let reached = false;
    let lastError = "Disconnected from server.";

    client.onConnected((_playerId, _roomId, isHost) => {
      if (this.disposed) {
        client.disconnect();
        return;
      }
      reached = true;
      this.gameMenu.setMultiplayerConnectionState("lobby");
      this.gameMenu.setPlayerName(playerName);
      void isHost;
    });

    client.onLobbyUpdate((update) => {
      if (this.disposed) return;
      const myId = client.getLocalPlayerId();
      const isHost = update.players.find((p) => p.id === myId)?.isHost ?? false;

      // Update discovery broadcast with current player count
      if (this.mpIsHosting) {
        window.native
          ?.discoveryUpdateBroadcast({
            players: update.players.length,
            phase: update.phase,
          })
          .catch(() => {});
      }

      this.gameMenu.updateLobbyState(update.players, isHost, update.phase);

      // If game started, transition to online play
      if (update.phase === "playing") {
        this.launchOnlineGame(client);
      }
    });

    client.onDisconnected((retrying) => {
      if (this.disposed) return;
      // Keep the reference: the client retries on its own, and only a tracked
      // client can be cancelled by leaving or by joining another address.
      if (this.mpClient === client) {
        this.gameMenu.setMultiplayerConnectionState("disconnected");
        this.gameMenu.setMultiplayerStatusMessage(
          !retrying
            ? lastError
            : reached
              ? "Disconnected from server. Reconnecting..."
              : `Could not reach ${serverUrl}. Still trying...`,
        );
      }
    });

    client.onError((message) => {
      if (this.disposed) return;
      lastError = message;
      this.gameMenu.setMultiplayerStatusMessage(message);
    });

    this.mpClient = client;
    client.connect();
  }

  private launchOnlineGame(client: MultiplayerClient): void {
    if (this.disposed) return;
    const playerName = this.mpPlayerName;
    // Stop discovery listening (we're in a game now)
    window.native?.discoveryStopListen().catch(() => {});
    // Null these out BEFORE startOnlineGame calls dispose() on us.
    // dispose() would otherwise disconnect the client and stop the server,
    // but DarkWar needs both to keep running.
    this.mpClient = null;
    this.mpIsHosting = false;
    this.startOnlineGame(client, playerName);
  }

  // ── Standard handlers ────────────────────────────────────────────────────────

  private setupNativeMenuHandlers(): void {
    window.native?.onNewGame?.(() => {
      if (!this.disposed) this.launchGame("new");
    });
    window.native?.onLoadGame?.(() => {
      if (!this.disposed && this.continueEnabled) this.openLoadDialog();
    });
    window.native?.onSoundSettings?.(() => {
      if (!this.disposed) this.gameMenu.openSoundDialog();
    });
    window.native?.onAboutGame?.(() => {
      if (!this.disposed) this.gameMenu.openAboutDialog();
    });
  }

  private handlePreferencesChange(preferences: UserPreferences): void {
    this.preferences = {
      ...preferences,
      keyBindings: { ...preferences.keyBindings },
    };
    savePreferences(this.preferences);
    this.applyPreferences();
  }

  private applyPreferences(): void {
    Sound.setVolume(this.preferences.sfxVolume);
    Music.setVolume(this.preferences.musicVolume);
    document.documentElement.dataset.theme = this.preferences.theme;
  }

  private async refreshContinueEnabled(): Promise<void> {
    const hasSave = await this.hasSavedGame();
    if (this.disposed) return;
    this.continueEnabled = hasSave;
    this.gameMenu.setContinueEnabled(hasSave);
  }

  private async hasSavedGame(): Promise<boolean> {
    try {
      return await hasSavedGame();
    } catch {
      return false;
    }
  }

  private openLoadDialog(): void {
    if (!this.continueEnabled) return;
    this.gameMenu.closePauseMenu(true);
    this.saveSlotDialog.open("load").catch(() => {});
  }

  private launchGame(mode: InitialGameMode): void {
    if (this.disposed) return;
    if (mode === "load" && !this.continueEnabled) return;
    if (mode === "new") {
      this.showIntroBeforeLaunch();
      return;
    }
    this.openLoadDialog();
  }

  private showIntroBeforeLaunch(): void {
    if (this.introStory) return;
    this.introStory = new IntroStory(() => {
      this.introStory = null;
      if (this.disposed) return;
      this.startGame("new");
    });
  }

  private handleQuit(): void {
    if (window.native?.closeWindow) {
      window.native.closeWindow();
      return;
    }
    window.close();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.mpClient) {
      this.mpClient.disconnect();
      this.mpClient = null;
    }
    if (this.mpIsHosting) {
      window.native?.discoveryStopBroadcast().catch(() => {});
      window.native?.serverStop().catch(() => {});
      this.mpIsHosting = false;
    }
    window.native?.discoveryStopListen().catch(() => {});
    this.introStory?.dispose();
    this.introStory = null;
    this.saveSlotDialog.dispose();
    this.gameMenu.dispose();
    this.backdrop.remove();
    document.body.classList.remove("main-menu-active");
  }
}

// Initialize game when DOM is ready
const createDarkWarApp = (): void => {
  window.darkWarApp?.dispose();

  const savedPreferences = loadPreferences();
  Sound.setVolume(savedPreferences.sfxVolume);
  Music.setVolume(savedPreferences.musicVolume);

  // Hundreds of small sounds would hold up the title picture on a phone, so
  // they wait until the page has everything it shows.
  const preloadSounds = (): void => void Sound.preload().catch(() => {});
  if (document.readyState === "complete") preloadSounds();
  else window.addEventListener("load", preloadSounds, { once: true });
  installUiSounds();
  const retroWindowChrome = new RetroWindowChrome();

  // Show the title screen first — nothing else initialises until dismissed.
  // Both html and body get the class so both transparent overrides fire.
  const shouldSkipTitle = new URLSearchParams(window.location.search).has(
    "skipTitle",
  );
  const shouldShowMenu = new URLSearchParams(window.location.search).has(
    "showMenu",
  );
  const shouldShowTerrainPrototype = new URLSearchParams(
    window.location.search,
  ).has("terrainPrototype");

  const startGame = (
    mode: InitialGameMode = "new",
    loadSlot?: number,
    developmentGame?: Game,
  ): void => {
    window.darkWarApp?.dispose();
    Music.setPlace("surface");
    Music.play();
    window.darkWarApp = new DarkWar({
      initialGame: mode,
      initialLoadSlot: loadSlot,
      developmentGame,
      terrainPrototype: shouldShowTerrainPrototype && mode === "new",
    });
  };

  const startOnlineGame = (
    client: MultiplayerClient,
    playerName: string,
  ): void => {
    window.darkWarApp?.dispose();
    Music.setPlace("surface");
    Music.play();
    window.darkWarApp = new DarkWar({ multiplayerClient: client, playerName });
  };

  const showMainMenu = (): void => {
    window.darkWarApp?.dispose();
    window.darkWarApp = new MainMenuApp(startGame, startOnlineGame);
    document.body.classList.remove("startup-loading");
  };

  const developmentGame =
    BROWSER_DEVELOPMENT && getMultiplayerConfigFromUrl().mode === "offline"
      ? takeDevelopmentCheckpoint()
      : undefined;
  if (developmentGame || shouldSkipTitle) {
    document.documentElement.classList.remove("title-screen-active");
    document.body.classList.remove("title-screen-active");
    retroWindowChrome.showGameChrome();
    if (!developmentGame && shouldShowMenu) {
      showMainMenu();
    } else {
      startGame("new", undefined, developmentGame);
      document.body.classList.remove("startup-loading");
    }
    return;
  }

  document.documentElement.classList.add("title-screen-active");
  document.body.classList.add("title-screen-active");
  new TitleScreen(() => {
    retroWindowChrome.transitionFromIntro().then((didCreateGameWindow) => {
      if (didCreateGameWindow) return;
      showMainMenu();
    });
  });
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    createDarkWarApp();
  });
} else {
  createDarkWarApp();
}
