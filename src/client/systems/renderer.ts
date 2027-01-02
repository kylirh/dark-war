import {
  AREA_GROUND_TILES,
  areaArtFor,
  areaGroundKey,
  worldGroundTint,
  caveMouthKey,
  CRATE_KEY,
  flowerKey,
  gardenKey,
  rubbleKey,
  treeKey,
  WALL_LIGHTS,
  wallFittingFor,
} from "./area-art";
import { WRECKS } from "../../engine/core/salvage-yard";
import { taurusFrameX } from "./taurus-frame";
import { taurus } from "../../engine/entities/vehicle-entity";
import { FlightSession } from "./flight-session";
import { SIGN_DEFS } from "../../engine/content/sign-defs";
import { isAsleep } from "../../engine/systems/simulation/daily-life";
import { getWaterTarget } from "../../engine/systems/simulation/farming";
import {
  WebGLRenderer,
  Container,
  Graphics,
  Sprite,
  Texture,
  Assets,
  Rectangle,
} from "pixi.js";
import {
  BeamPoint,
  GameState,
  EntityKind,
  ItemType,
  CELL_CONFIG,
  TileType,
  MonsterType,
  FLOOR_DAMAGE_THRESHOLDS,
  WALL_DAMAGE_THRESHOLDS,
} from "../../engine/types";
import {
  SPRITE_SIZE,
  itemSpriteKey,
  wornEquipmentLayers,
  WALL_RISE_PX,
  SPRITE_COORDS,
  FLOOR_VARIANTS,
  EXPLOSION_FRAME_COUNT,
  groundCoordinate,
  groundDecal,
  monsterFacesSideways,
  monsterSpriteKey,
  playerSpriteKey,
  spriteFrame,
  FacingDirection,
  SpriteCoordinate,
  WallMaterial,
  SpriteFrame,
  SPRITE_FRAMES,
  buildingAutotileCoordinate,
  doorAutotileCoordinate,
  fenceAutotileCoordinate,
  holeAutotileCoordinate,
  basinCurbCoordinate,
  deepRimCoordinate,
  mineRailCoordinate,
  shoreCoordinate,
  pathRimCoordinate,
  terraceCoordinate,
  wallAutotileCoordinate,
} from "../../engine/config/sprites";
import { wrapValue, nearestWrappedImage } from "../../engine/utils/wrap";
import {
  AUTOTILE_SOUTH,
  cardinalAutotileMask,
} from "../../engine/utils/autotile";
import { getStateDamageAtIndex } from "../../engine/utils/state-tiles";
import {
  hashWorldVisualCoordinate,
  mixWorldVisualHash,
  ResolvedBuildingPart,
  ResolvedCliffMagnitude,
} from "../../engine/systems/terrain/world-visual-resolver";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../../engine/core/world-semantics";
import {
  PrototypeCliffVisual,
  PrototypeGround,
  PrototypeGroundVisual,
  PrototypeStructure,
  TerrainPrototypeTransitionMode,
} from "../../engine/systems/terrain/terrain-prototype";
import {
  ELEVATION_EAST,
  ELEVATION_NORTH,
  ELEVATION_SOUTH,
  ELEVATION_WEST,
} from "../../engine/systems/terrain/elevation-resolver";
import { resolveBlobTransitionMask } from "../../engine/systems/terrain/terrain-transition-resolver";
import { WorldCalloutView } from "./world-callout-manager";
import { AnchoredWorldCallout, WorldCalloutLayer } from "./world-callout-layer";
import type { ScreenRect } from "./hud-panel-placement";
import type { MotionSmoother } from "./motion-smoother";
import {
  DUAL_GRID_NORTH_EAST,
  DUAL_GRID_NORTH_WEST,
  DUAL_GRID_SOUTH_EAST,
  DUAL_GRID_SOUTH_WEST,
  TRANSITION_EAST,
  TRANSITION_NORTH,
  TRANSITION_NORTH_EAST,
  TRANSITION_NORTH_WEST,
  TRANSITION_SOUTH,
  TRANSITION_SOUTH_EAST,
  TRANSITION_SOUTH_WEST,
  TRANSITION_WEST,
} from "../../engine/systems/terrain/terrain-transition-resolver";
import { buildingCells } from "../../engine/content/buildings";
import type { BuildingPreview } from "../../engine/systems/construction";
import { getWorldTime } from "../../engine/core/world-clock";
import { AmbientLightLayer } from "./ambient-light-layer";
import { CAST_X, CAST_Y, ShadowLayer, shadowSheet } from "./shadow-layer";
import { buildingArt } from "./building-art";
import { lampStrength } from "./daylight";
import {
  BuildingArtLayout,
  BuildingRenderIndex,
  BuildingRenderInstance,
  OcclusionActor,
  buildingOccludesActor,
  legacyTileWindowPadding,
  visibleBuildingPanels,
} from "./building-render-index";

/** Step, pass, other step, pass. */
const WALK_CYCLE = [1, 0, 2, 0] as const;

/** Painted height of a person, for centering one who is lying down. */
const SLEEPER_HEIGHT = 44;

type RenderFrame = SpriteFrame & SpriteCoordinate;

/** Cells off the map count as deep, so a lake can run past the edge. */
function isDeepWater(
  state: GameState,
  wraps: boolean,
  x: number,
  y: number,
): boolean {
  const { mapWidth, mapHeight } = state;
  if (wraps) {
    x = wrapValue(x, mapWidth);
    y = wrapValue(y, mapHeight);
  } else if (x < 0 || y < 0 || x >= mapWidth || y >= mapHeight) return true;
  return (
    state.worldPlane.layers.ground[x + y * mapWidth] === GroundType.WATER_DEEP
  );
}

const CARDINAL_STEPS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** What shows through unexplored ground and remembered places. */
const NIGHT_BACKDROP = 0x241a3d;
/** Tall buildings shade the ground only this far up, in world pixels. */
const BUILDING_SHADOW_HEIGHT = 176;
/** Glow texture size. Each of its pixels covers two world pixels. */
const GLOW_SIZE = 48;
/** Reach of the solid shade beside walls and city blocks. */
const BLOCK_SHADOW = 11;

/** One bloom appears per death on the cell, as [left, top, color]. */
const GRAVESTONE_BLOOMS: ReadonlyArray<readonly [number, number, number]> = [
  [7, 9, 0xee5547],
  [-13, 9, 0xf9a826],
  [0, 11, 0x7d57c1],
  [-7, 12, 0xff8fb1],
  [12, 11, 0xf9a826],
];

/** Camera window shared by the building and construction-preview passes. */
interface BuildingViewWindow {
  /** Window top-left in (unwrapped) world px. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** World → screen translation (screen = world + offset). */
  offsetX: number;
  offsetY: number;
  worldW: number;
  worldH: number;
  wraps: boolean;
  centerX: number;
  centerY: number;
}

/**
 * Extra tiles walked beyond the camera window so legacy billboards (96px
 * trees, the workshop) anchored just outside the view are never clipped.
 * Derived from the frame table; placed buildings use their own visual index.
 */
const LEGACY_TILE_PADDING = legacyTileWindowPadding(
  Object.values(SPRITE_FRAMES),
  CELL_CONFIG.w,
  CELL_CONFIG.h,
);

/** Alpha a placed building fades to while it hides the player or a visible actor. */
const BUILDING_OCCLUSION_ALPHA = 0.38;
/** How quickly the camera swings to look ahead of a moving car. */
const LEAD_EASE_MS = 100;
/** Time constant (ms) for easing building occlusion fades in and out. */
const BUILDING_FADE_MS = 90;
/** Remembered-but-not-currently-visible world art alpha. */
const REMEMBERED_ALPHA = 0.45;

/** Client-only Matter Manipulator overlay: cursor highlight + mining lightning. */
export interface MatterManipulatorOverlay {
  active: boolean;
  cursorTileX: number;
  cursorTileY: number;
  hasCursorTile: boolean;
  inRange: boolean;
  zapTiles: { tileX: number; tileY: number }[];
  /** Construction placement preview; replaces the cyan cursor while set. */
  preview?: BuildingPreview;
  dismantling?: boolean;
}

/** Opt-in sprite/graphics pool counters for one Renderer. */
export interface RendererPoolDiagnostics {
  readonly enabled: boolean;
  readonly spriteAcquisitions: number;
  readonly spriteMisses: number;
  readonly graphicsAcquisitions: number;
  readonly graphicsMisses: number;
  readonly childDestroys: number;
  readonly spritesReturned: number;
  readonly graphicsReturned: number;
}

/** Enable, disable, or zero this Renderer's pool diagnostics. */
export interface RendererPoolDiagnosticsControl {
  enabled?: boolean;
  reset?: boolean;
}

/**
 * Handles rendering the game using Pixi.js
 */
export class Renderer {
  private salvageSheet?: Texture;
  private readonly salvageFrames = new Map<number, Texture>();
  private constructionSheet?: Texture;
  private constructionImage?: HTMLImageElement;
  private readonly constructionFrames = new Map<number, Texture>();
  private readonly buildingIndex = new BuildingRenderIndex(
    CELL_CONFIG.w,
    CELL_CONFIG.h,
  );
  private readonly buildingInstances: BuildingRenderInstance[] = [];
  /** Eased per-placement occlusion alpha; absent means fully opaque. */
  private readonly buildingFade = new Map<string, number>();
  private lastBuildingFadeMs?: number;
  private previousCondition?: number;
  private readonly reduceMotion =
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Cache native pixel crops. Each half of a wreck has independent fog and damage. */
  private salvageFrame(x: number, y: number, w = 32, h = 32): Texture {
    const key = y * 256 + x;
    let frame = this.salvageFrames.get(key);
    if (!frame) {
      frame = new Texture({
        source: this.salvageSheet!.source,
        frame: new Rectangle(x, y, w, h),
      });
      this.salvageFrames.set(key, frame);
    }
    return frame;
  }

  /** The plum outline that matches a crop of any art sheet. */
  private outlineOf(art: Texture): Texture | undefined {
    const cached = this.outlines.get(art);
    if (cached) return cached;
    const sheet = this.shadowSheets.get(art.source);
    if (!sheet) return undefined;
    const outline = new Texture({ source: sheet.source, frame: art.frame });
    this.outlines.set(art, outline);
    return outline;
  }

  /** Throw a sprite's outline over the ground from a point at its feet. */
  private castShadow(
    art: Texture,
    feetX: number,
    feetY: number,
    alpha: number = 1,
    scaleX: number = 1,
  ): void {
    const outline = this.outlineOf(art);
    if (outline) this.shadows.cast(outline, feetX, feetY, alpha, scaleX);
  }

  /** Cached nearest-filtered crop of the construction atlas (pixel rect). */
  private constructionFrame(
    x: number,
    y: number,
    w: number,
    h: number,
  ): Texture | null {
    if (!this.constructionSheet) return null;
    // Four 13-bit pixel fields, exact below 2^53 (atlas edges < 8192px).
    const key = x + y * 8192 + w * 67108864 + h * 549755813888;
    let frame = this.constructionFrames.get(key);
    if (!frame) {
      frame = new Texture({
        source: this.constructionSheet.source,
        frame: new Rectangle(x, y, w, h),
      });
      this.constructionFrames.set(key, frame);
    }
    return frame;
  }

  /**
   * True when a BUILDING structure cell belongs to a player placement, whose
   * art is drawn by the building pass instead of the legacy autotile.
   */
  private isPlacedBuildingCell(state: GameState, tileIndex: number): boolean {
    return state.worldPlane.reservations.has(tileIndex);
  }

  /** Ground sprite key beneath a placed building (layer-driven, not tile type). */
  private underlyingGroundKey(ground: GroundType): string | TileType | null {
    switch (ground) {
      case GroundType.GRASS:
        return TileType.GRASS;
      case GroundType.WEEDS:
        return TileType.WEEDS;
      case GroundType.PARK_PATH:
        return TileType.PARK_PATH;
      case GroundType.ASPHALT:
        return TileType.ASPHALT;
      case GroundType.SIDEWALK:
        return TileType.SIDEWALK;
      case GroundType.DIRT:
        return "dirt";
      case GroundType.STONE:
        return "stone";
      default:
        return null;
    }
  }

  /**
   * Ground under a tree, fence or heap outdoors. Generated ones all report
   * grass, so one that stands in a street takes the surface around it.
   */
  private blockedGroundKey(
    state: GameState,
    wraps: boolean,
    x: number,
    y: number,
  ): string | TileType {
    const { mapWidth: width, mapHeight: height, worldPlane } = state;
    const { ground, structure } = worldPlane.layers;
    const own = ground[x + y * width] as GroundType;
    if (own !== GroundType.GRASS)
      return this.underlyingGroundKey(own) ?? TileType.GRASS;
    let paved: GroundType | undefined;
    for (const [dx, dy] of CARDINAL_STEPS) {
      let nx = x;
      let ny = y;
      // Step over neighbors that are blocked too.
      for (let step = 0; step < 3; step++) {
        nx = wraps ? wrapValue(nx + dx, width) : nx + dx;
        ny = wraps ? wrapValue(ny + dy, height) : ny + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) break;
        if (structure[nx + ny * width] !== StructureType.NONE) continue;
        const near = ground[nx + ny * width] as GroundType;
        if (
          near === GroundType.ASPHALT ||
          near === GroundType.SIDEWALK ||
          near === GroundType.PARK_PATH ||
          near === GroundType.DIRT ||
          near === GroundType.STONE
        ) {
          if (paved === near) return this.underlyingGroundKey(near)!;
          paved ??= near;
        }
        break;
      }
    }
    return TileType.GRASS;
  }

  private pixi: WebGLRenderer;
  private stage: Container;
  private readonly canvas: HTMLCanvasElement;
  private mapContainer: Container;
  private readonly shadowContainer = new Container();
  private entityContainer: Container;
  private ambientLight?: AmbientLightLayer;

  /** Release the offscreen light pass when leaving play. */
  public disposeLighting(): void {
    this.ambientLight?.dispose();
    this.ambientLight = undefined;
  }
  private worldCalloutContainer: Container;
  private worldCalloutLayer: WorldCalloutLayer;
  private mmOverlay: MatterManipulatorOverlay | null = null;
  private spriteSheet?: Texture;
  private spriteSheetImage?: HTMLImageElement;
  private textureCache: Map<number, Texture> = new Map();
  private shadows: ShadowLayer;
  private readonly shadowSheets = new Map<Texture["source"], Texture>();
  private readonly outlines = new Map<Texture, Texture>();
  private glowTextureCache: Map<string, Texture> = new Map();
  private spritePool: Sprite[] = [];
  private graphicsPool: Graphics[] = [];
  private poolDiagnosticsEnabled = false;
  private poolSpriteAcquisitions = 0;
  private poolSpriteMisses = 0;
  private poolGraphicsAcquisitions = 0;
  private poolGraphicsMisses = 0;
  private poolChildDestroys = 0;
  private poolSpritesReturned = 0;
  private poolGraphicsReturned = 0;
  private ready: boolean = false;
  private pendingRender?: {
    state: GameState;
    isDead: boolean;
    callouts: readonly WorldCalloutView[];
  };
  private viewportElement?: HTMLElement;
  private scale: number = 1.0; // Configurable scale factor
  private cameraWorldX: number = 0; // Camera center (world px), smooth-followed
  private cameraWorldY: number = 0;
  private cameraMode: "player" | "map" = "player";
  private mapInteractionActive = false;
  private camLeftWorld: number = 0; // Window top-left (world px), after clamping
  private camTopWorld: number = 0;
  private lastRenderedPlayerHp?: number;
  private wasPlayerMoving = false;
  /** How far the camera looks ahead of a moving car (world px). */
  private leadX = 0;
  private leadY = 0;
  private lastLeadMs = 0;
  /** Where to draw actors between physics steps. Raw positions by default. */
  private motion?: MotionSmoother;
  private cameraUnclamped = false;
  private pendingCameraAttention = false;
  private playerFacing: FacingDirection = "down";
  private shakeIntensity: number = 0;
  private resizeObserver?: ResizeObserver;
  private resizeDebounceTimer?: ReturnType<typeof setTimeout>;

  constructor(canvasId: string, initialScale: number = 1.0) {
    this.scale = initialScale;
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    if (!canvas) {
      throw new Error(`Canvas element with id "${canvasId}" not found`);
    }
    this.canvas = canvas;

    // Get the viewport element (parent with scrolling)
    this.viewportElement = canvas.parentElement || undefined;

    // Drive WebGL directly instead of going through Application. Application
    // pulls in autoDetectRenderer (and with it the whole WebGPU backend) and
    // starts a second ticker that re-draws on its own RAF, out of phase with
    // the game loop. This game already owns its loop and only ever wants WebGL.
    this.pixi = new WebGLRenderer();
    this.stage = new Container();

    // Initialize containers
    this.mapContainer = new Container();
    this.shadows = new ShadowLayer(this.shadowContainer);
    this.entityContainer = new Container();
    this.entityContainer.sortableChildren = true;
    this.worldCalloutContainer = new Container();
    this.worldCalloutLayer = new WorldCalloutLayer(this.worldCalloutContainer);

    // Initialize app asynchronously
    this.initAsync(canvas);
  }

  /**
   * Initialize Pixi.js application and load sprite sheet
   */
  private async initAsync(canvas: HTMLCanvasElement): Promise<void> {
    // Windowed rendering: the canvas is sized to the visible viewport (not the
    // whole map). Each frame we draw only the tiles in a window around the
    // camera, so the world can be arbitrarily large — and can wrap (level 0)
    // — without a giant canvas or DOM scrolling.
    const { width: canvasWidth, height: canvasHeight } =
      this.computeViewportPixels();

    // Initialize the renderer
    try {
      await this.pixi.init({
        canvas,
        width: canvasWidth,
        height: canvasHeight,
        backgroundColor: NIGHT_BACKDROP,
        antialias: false, // Disable antialiasing for sharp pixels
        roundPixels: true, // Ensure pixel-perfect rendering
      });
    } catch (error) {
      console.error("Failed to start WebGL:", error);
      if (document.querySelector(".graphics-unavailable")) return;
      const notice = document.createElement("div");
      notice.className = "graphics-unavailable";
      notice.setAttribute("role", "alert");
      notice.textContent =
        "Dark War needs WebGL to draw the world, and this browser has it " +
        "turned off. Turn on graphics acceleration in the browser's settings, " +
        "or try another browser.";
      canvas.after(notice);
      return;
    }

    // Scale the stage to render at configured scale
    this.stage.scale.set(this.scale);

    // Add containers to stage
    this.stage.addChild(this.mapContainer);
    this.stage.addChild(this.shadowContainer);
    this.stage.addChild(this.entityContainer);
    this.ambientLight = new AmbientLightLayer(this.stage);
    this.stage.addChild(this.worldCalloutContainer);

    const spriteSheetUrl = "./assets/img/sprites.png?v=cut-paper";
    try {
      this.spriteSheet = await Assets.load<Texture>(spriteSheetUrl);
      if (this.spriteSheet?.source) {
        this.spriteSheet.source.scaleMode = "nearest";
      }
      this.spriteSheetImage = await this.loadSpriteSheetImage(spriteSheetUrl);
      this.shadowSheets.set(
        this.spriteSheet.source,
        shadowSheet(this.spriteSheetImage),
      );
      this.salvageSheet = await Assets.load<Texture>("./assets/img/taurus.png");
      this.salvageSheet.source.scaleMode = "nearest";
      this.shadowSheets.set(
        this.salvageSheet.source,
        shadowSheet(await this.loadSpriteSheetImage("./assets/img/taurus.png")),
      );
    } catch (error) {
      console.error("Failed to load sprite sheet:", error);
    }
    try {
      this.constructionSheet = await Assets.load<Texture>(
        "./assets/img/construction.png",
      );
      this.constructionSheet.source.scaleMode = "nearest";
      this.constructionImage = await this.loadSpriteSheetImage(
        "./assets/img/construction.png",
      );
      this.shadowSheets.set(
        this.constructionSheet.source,
        shadowSheet(this.constructionImage),
      );
    } catch (error) {
      console.error("Failed to load construction art:", error);
    } finally {
      this.ready = true;
      this.observeViewportResize();

      if (this.pendingRender) {
        this.render(
          this.pendingRender.state,
          this.pendingRender.isDead,
          this.pendingRender.callouts,
        );
        this.pendingRender = undefined;
      }
    }
  }

  /**
   * Resize the drawing buffer when the viewport settles after a window resize.
   * Debounced so a live drag-resize doesn't reallocate the WebGL buffer on every
   * frame (which janked the main thread and could leave the OS cursor stuck in
   * resize mode). The CSS keeps the canvas filled during the drag.
   */
  private observeViewportResize(): void {
    if (this.resizeObserver || !this.viewportElement) return;
    if (typeof ResizeObserver === "undefined") return;
    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeDebounceTimer) clearTimeout(this.resizeDebounceTimer);
      this.resizeDebounceTimer = setTimeout(() => this.resizeToViewport(), 120);
    });
    this.resizeObserver.observe(this.viewportElement);
  }

  private loadSpriteSheetImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Failed to load ${src}`));
      image.src = src;
    });
  }

  /**
   * Set the zoom factor. The canvas stays sized to the viewport; a larger scale
   * just shows fewer (bigger) world tiles in the same window.
   */
  public setScale(newScale: number): void {
    this.scale = newScale;
    this.stage.scale.set(this.scale);
    this.resizeToViewport();
  }

  /**
   * Feed the per-frame Matter Manipulator overlay (cursor highlight + mining
   * lightning). Pass null to clear it. Drawn during the next `render()`.
   */
  public setMatterManipulatorOverlay(
    overlay: MatterManipulatorOverlay | null,
  ): void {
    this.mmOverlay = overlay;
  }

  /**
   * Enable, disable, or reset opt-in pool diagnostics for this Renderer.
   * Counting is off by default and adds no per-frame allocations or logs.
   *
   * Measurement example:
   * ```ts
   * renderer.setPoolDiagnostics({ enabled: true, reset: true });
   * renderer.render(state, false);
   * const sample = renderer.snapshotPoolDiagnostics();
   * // sample.spriteMisses is cold-pool Sprite construction since the reset.
   * ```
   */
  public setPoolDiagnostics(control: RendererPoolDiagnosticsControl): void {
    const wasEnabled = this.poolDiagnosticsEnabled === true;
    if (control.reset === true || (control.enabled === true && !wasEnabled)) {
      this.resetPoolDiagnosticCounters();
    }
    if (control.enabled !== undefined) {
      this.poolDiagnosticsEnabled = control.enabled;
    }
  }

  /**
   * Copy the current pool counters. The returned object is frozen and is not
   * updated by later acquire or release traffic.
   */
  public snapshotPoolDiagnostics(): RendererPoolDiagnostics {
    return Object.freeze({
      enabled: this.poolDiagnosticsEnabled === true,
      spriteAcquisitions: this.poolSpriteAcquisitions ?? 0,
      spriteMisses: this.poolSpriteMisses ?? 0,
      graphicsAcquisitions: this.poolGraphicsAcquisitions ?? 0,
      graphicsMisses: this.poolGraphicsMisses ?? 0,
      childDestroys: this.poolChildDestroys ?? 0,
      spritesReturned: this.poolSpritesReturned ?? 0,
      graphicsReturned: this.poolGraphicsReturned ?? 0,
    });
  }

  private resetPoolDiagnosticCounters(): void {
    this.poolSpriteAcquisitions = 0;
    this.poolSpriteMisses = 0;
    this.poolGraphicsAcquisitions = 0;
    this.poolGraphicsMisses = 0;
    this.poolChildDestroys = 0;
    this.poolSpritesReturned = 0;
    this.poolGraphicsReturned = 0;
  }

  /**
   * The canvas's pixel dimensions, matched to the visible viewport element.
   * Falls back to a reasonable default before the DOM has laid out.
   */
  private computeViewportPixels(): { width: number; height: number } {
    const el = this.viewportElement;
    const cssWidth = el && el.clientWidth > 0 ? el.clientWidth : 960;
    const cssHeight = el && el.clientHeight > 0 ? el.clientHeight : 640;
    return {
      width: Math.max(1, Math.floor(cssWidth)),
      height: Math.max(1, Math.floor(cssHeight)),
    };
  }

  /**
   * Resize the Pixi canvas to fill the viewport if its size has changed
   * (window resize, panel toggles). Cheap no-op when nothing moved.
   */
  private resizeToViewport(): void {
    if (!this.ready) return;
    const { width, height } = this.computeViewportPixels();
    if (this.pixi.width === width && this.pixi.height === height) {
      return;
    }
    this.pixi.resize(width, height);
  }

  /** The visible window size in world pixels (canvas pixels / zoom). */
  public getViewWorldSize(): { viewW: number; viewH: number } {
    if (!this.ready) {
      const { width, height } = this.computeViewportPixels();
      return {
        viewW: width / this.scale,
        viewH: height / this.scale,
      };
    }
    return {
      viewW: this.pixi.width / this.scale,
      viewH: this.pixi.height / this.scale,
    };
  }

  /** Draw actors smoothly between physics steps. */
  public setMotion(motion: MotionSmoother): void {
    this.motion = motion;
  }

  /**
   * Keep the player centered even at a map edge. Phones need this, because a
   * player in a corner would end up under the on-screen controls.
   */
  public setCameraUnclamped(unclamped: boolean): void {
    this.cameraUnclamped = unclamped;
  }

  private drawnPosition(entity: {
    id: string;
    worldX: number;
    worldY: number;
  }): { x: number; y: number } {
    return (
      this.motion?.position(entity) ?? { x: entity.worldX, y: entity.worldY }
    );
  }

  /** Round a world coordinate to a whole canvas pixel. */
  private snap(value: number): number {
    return Math.round(value * this.scale) / this.scale;
  }

  /**
   * Clamp a camera window's top-left so it never reveals past a bounded map's
   * edge. If the map is smaller than the window, centre it instead.
   */
  private clampCamera(topLeft: number, world: number, view: number): number {
    if (world <= view) return (world - view) / 2;
    return Math.max(0, Math.min(topLeft, world - view));
  }

  /**
   * On a wrapping world, pick the image of a world coordinate nearest the camera
   * centre so entities/effects near the seam draw on the side the camera faces.
   * On bounded worlds this is the identity.
   */
  private wrapImage(
    value: number,
    center: number,
    span: number,
    wraps: boolean,
  ): number {
    return wraps ? nearestWrappedImage(value, center, span) : value;
  }

  /**
   * Get current scale factor
   */
  public getScale(): number {
    return this.scale;
  }

  /** Temporarily move the gameplay camera to a point selected on the map. */
  public panCameraToWorld(worldX: number, worldY: number): void {
    this.cameraMode = "map";
    this.cameraWorldX = worldX;
    this.cameraWorldY = worldY;
  }

  /** Keep deliberate map dragging from being overridden by player movement. */
  public setMapInteractionActive(active: boolean): void {
    this.mapInteractionActive = active;
  }

  /**
   * Return the gameplay camera to the player when movement begins outside an
   * active map drag. Input and click-to-move call this at their movement
   * boundary so camera focus does not depend on a transient render delta.
   */
  public requestPlayerCameraFollow(player: {
    worldX?: number;
    worldY?: number;
    gridX: number;
    gridY: number;
  }): void {
    if (this.cameraMode !== "map" || this.mapInteractionActive) return;

    const playerWorldX =
      typeof player.worldX === "number"
        ? player.worldX
        : player.gridX * CELL_CONFIG.w + CELL_CONFIG.w / 2;
    const playerWorldY =
      typeof player.worldY === "number"
        ? player.worldY
        : player.gridY * CELL_CONFIG.h + CELL_CONFIG.h / 2;
    this.cameraMode = "player";
    this.cameraWorldX = playerWorldX;
    this.cameraWorldY = playerWorldY;
  }

  /**
   * Capture a cropped bitmap around the local player for save slot previews.
   */
  public async capturePlayerSnapshot(
    state: GameState,
    radiusTiles: number = 4,
  ): Promise<string | null> {
    if (!this.ready || !this.canvas) return null;

    const player = state.player;
    const playerWorldX =
      typeof player.worldX === "number"
        ? player.worldX
        : player.gridX * CELL_CONFIG.w + CELL_CONFIG.w / 2;
    const playerWorldY =
      typeof player.worldY === "number"
        ? player.worldY
        : player.gridY * CELL_CONFIG.h + CELL_CONFIG.h / 2;
    const radiusPx = radiusTiles * CELL_CONFIG.w;
    const cropSize = (radiusTiles * 2 + 1) * CELL_CONFIG.w * this.scale;
    const cropX = (CELL_CONFIG.padX + playerWorldX - radiusPx) * this.scale;
    const cropY = (CELL_CONFIG.padY + playerWorldY - radiusPx) * this.scale;

    const sourceX = Math.max(0, Math.min(cropX, this.canvas.width - cropSize));
    const sourceY = Math.max(0, Math.min(cropY, this.canvas.height - cropSize));
    const sourceWidth = Math.min(cropSize, this.canvas.width - sourceX);
    const sourceHeight = Math.min(cropSize, this.canvas.height - sourceY);

    if (sourceWidth <= 0 || sourceHeight <= 0) return null;

    const renderedPreview = this.capturePlayerSnapshotFromSprites(
      state,
      radiusTiles,
    );
    if (renderedPreview) return renderedPreview;

    return this.capturePlayerSnapshotFromRenderer(
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
    );
  }

  /**
   * Fallback capture: re-renders the stage into a render texture.
   *
   * This deliberately does not read back the live WebGL canvas. Doing that
   * would need `preserveDrawingBuffer: true` on the renderer, which keeps the
   * drawing buffer alive between frames and costs on every frame of play, for
   * the sake of a path only ever taken when the sprite-sheet preview is
   * unavailable. `extract` re-renders on demand instead, so it works with the
   * buffer discarded as usual.
   */
  private capturePlayerSnapshotFromRenderer(
    sourceX: number,
    sourceY: number,
    sourceWidth: number,
    sourceHeight: number,
  ): string | null {
    try {
      const extractedCanvas = this.pixi.extract.canvas({
        target: this.stage,
        frame: new Rectangle(sourceX, sourceY, sourceWidth, sourceHeight),
        resolution: 1,
        clearColor: NIGHT_BACKDROP,
      });
      return this.canvasToPreviewDataUrl(extractedCanvas as HTMLCanvasElement);
    } catch {
      return null;
    }
  }

  private canvasToPreviewDataUrl(
    sourceCanvas: HTMLCanvasElement,
  ): string | null {
    const preview = document.createElement("canvas");
    preview.width = 320;
    preview.height = 320;
    const context = preview.getContext("2d");
    if (!context) return null;
    context.imageSmoothingEnabled = false;
    context.fillStyle = "#241a3d";
    context.fillRect(0, 0, preview.width, preview.height);
    context.drawImage(
      sourceCanvas,
      0,
      0,
      sourceCanvas.width,
      sourceCanvas.height,
      0,
      0,
      preview.width,
      preview.height,
    );
    return preview.toDataURL("image/png");
  }

  private capturePlayerSnapshotFromSprites(
    state: GameState,
    radiusTiles: number,
  ): string | null {
    if (!this.spriteSheetImage) return null;

    const tileCount = radiusTiles * 2 + 1;
    const sourceSize = tileCount * CELL_CONFIG.w;
    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = sourceSize;
    sourceCanvas.height = sourceSize;
    const context = sourceCanvas.getContext("2d");
    if (!context) return null;

    context.imageSmoothingEnabled = false;
    context.fillStyle = "#241a3d";
    context.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);

    const player = state.player;
    const minGridX = player.gridX - radiusTiles;
    const minGridY = player.gridY - radiusTiles;
    const usingShadowFov = state.options.fov;

    for (let y = 0; y < tileCount; y++) {
      for (let x = 0; x < tileCount; x++) {
        const mapX = minGridX + x;
        const mapY = minGridY + y;
        if (
          mapX < 0 ||
          mapY < 0 ||
          mapX >= state.mapWidth ||
          mapY >= state.mapHeight
        ) {
          continue;
        }

        const tileIndex = mapX + mapY * state.mapWidth;
        const isRevealed = usingShadowFov
          ? state.explored.has(tileIndex)
          : true;
        if (!isRevealed) continue;

        const isVisible = usingShadowFov
          ? state.enhancedVision
            ? state.explored.has(tileIndex)
            : state.visible.has(tileIndex)
          : true;
        const alpha = !isVisible && usingShadowFov ? 0.45 : 1;
        const tileType = state.tiles.getTile(mapX, mapY);
        const screenX = x * CELL_CONFIG.w;
        const screenY = y * CELL_CONFIG.h;

        this.drawTilePreviewSprites(
          context,
          tileType,
          state,
          tileIndex,
          mapX,
          mapY,
          screenX,
          screenY,
          alpha,
        );
      }
    }

    if (this.constructionImage && state.worldPlane.buildings.size) {
      const left = minGridX * CELL_CONFIG.w,
        top = minGridY * CELL_CONFIG.h;
      this.buildingIndex.sync(
        state.worldPlane,
        state.mapWidth,
        state.mapHeight,
        buildingArt,
        buildingCells,
      );
      const copies = this.buildingIndex.query(
        left,
        top,
        sourceSize,
        sourceSize,
        state.mapWidth * CELL_CONFIG.w,
        state.mapHeight * CELL_CONFIG.h,
        state.levelKind === "outside",
      );
      for (const { entry, shiftX, shiftY } of copies) {
        if (
          usingShadowFov &&
          !entry.cellIndices.some((i) => state.explored.has(i))
        )
          continue;
        context.globalAlpha =
          usingShadowFov &&
          !state.enhancedVision &&
          !entry.cellIndices.some((i) => state.visible.has(i))
            ? 0.45
            : 1;
        const y = entry.top + shiftY;
        for (const panel of visibleBuildingPanels(
          entry.art,
          y,
          top,
          top + sourceSize,
        )) {
          context.drawImage(
            this.constructionImage,
            panel.x,
            panel.y,
            panel.w,
            panel.h,
            entry.left + shiftX - left,
            y + panel.top - top,
            panel.w,
            panel.h,
          );
        }
      }
      context.globalAlpha = 1;
    }
    const sortedEntities = state.entities
      .filter(
        (entity) =>
          entity.kind !== EntityKind.PLAYER || entity.id !== player.id,
      )
      .sort((a, b) => {
        const aIsItem = a.kind === EntityKind.ITEM ? 1 : 0;
        const bIsItem = b.kind === EntityKind.ITEM ? 1 : 0;
        const aIsExplosive = a.kind === EntityKind.EXPLOSIVE ? 1 : 0;
        const bIsExplosive = b.kind === EntityKind.EXPLOSIVE ? 1 : 0;
        return bIsItem + bIsExplosive - (aIsItem + aIsExplosive);
      });

    for (const entity of sortedEntities) {
      if (
        entity.gridX < minGridX ||
        entity.gridY < minGridY ||
        entity.gridX >= minGridX + tileCount ||
        entity.gridY >= minGridY + tileCount
      ) {
        continue;
      }
      const tileIndex = entity.gridX + entity.gridY * state.mapWidth;
      const shouldRenderEntity = usingShadowFov
        ? state.enhancedVision
          ? state.explored.has(tileIndex)
          : state.visible.has(tileIndex)
        : true;
      if (!shouldRenderEntity) continue;

      const frameKey = this.previewEntityKey(entity);
      if (frameKey === undefined) continue;
      this.drawPreviewSprite(
        context,
        SPRITE_COORDS[frameKey],
        entity.worldX - minGridX * CELL_CONFIG.w,
        entity.worldY - minGridY * CELL_CONFIG.h + CELL_CONFIG.h / 2,
        1,
        frameKey,
      );
    }

    const playerKey =
      player.hp <= 0 ? "player_dead" : playerSpriteKey(this.playerFacing, 0);
    this.drawPreviewSprite(
      context,
      SPRITE_COORDS[playerKey],
      player.worldX - minGridX * CELL_CONFIG.w,
      player.worldY - minGridY * CELL_CONFIG.h + CELL_CONFIG.h / 2,
      1,
      playerKey,
    );

    return this.canvasToPreviewDataUrl(sourceCanvas);
  }

  private floorCoordinate(state: GameState): SpriteCoordinate {
    const art = areaArtFor(state.wallSet);
    if (art) return SPRITE_COORDS[art.floor];
    if (state.worldSpaceId === "settlement")
      return SPRITE_COORDS.workshop_floor;
    return FLOOR_VARIANTS[state.floorVariant] ?? SPRITE_COORDS[TileType.FLOOR];
  }

  private partitionFrame(
    state: GameState,
    tile:
      | TileType.WALL
      | TileType.DOOR_CLOSED
      | TileType.DOOR_OPEN
      | TileType.DOOR_LOCKED,
    tileIndex: number,
    damage: number,
  ): { key: string | TileType; coord: SpriteCoordinate } {
    const material: WallMaterial =
      state.worldSpaceId === "megacorp" && state.wallSet !== "greenhouse"
        ? "concrete"
        : state.wallSet;
    const mask = state.worldPlane.visuals?.layers.wallMask[tileIndex] ?? 0;
    if (tile !== TileType.WALL) {
      return { key: tile, coord: doorAutotileCoordinate(tile, material, mask) };
    }
    const family = material === "concrete" ? "wall" : `wall_${material}`;
    const stage =
      damage >= WALL_DAMAGE_THRESHOLDS[1]
        ? 2
        : Number(damage >= WALL_DAMAGE_THRESHOLDS[0]);
    const textureKey =
      stage > 0
        ? `${family}_damaged_${stage}`
        : family === "wall"
          ? TileType.WALL
          : family;
    // Damage changes the artwork, never the frame, so one key covers a family.
    const key = family === "wall" ? TileType.WALL : family;
    return { key, coord: wallAutotileCoordinate(textureKey, mask) };
  }

  private drawTilePreviewSprites(
    context: CanvasRenderingContext2D,
    tileType: TileType,
    state: GameState,
    tileIndex: number,
    mapX: number,
    mapY: number,
    screenX: number,
    screenY: number,
    alpha: number,
  ): void {
    const floorCoord = this.floorCoordinate(state);
    const art = areaArtFor(state.wallSet);
    const damage = getStateDamageAtIndex(state, tileIndex);
    const fixture = state.worldPlane.layers.fixture[tileIndex] as FixtureType;
    const structure = state.worldPlane.layers.structure[
      tileIndex
    ] as StructureType;
    let baseCoord: { x: number; y: number } | null = null;
    let overlayCoord: { x: number; y: number } | null = null;
    let tileCoord: SpriteCoordinate | null = null;
    let frameKey: string | TileType | undefined;

    if (tileType === TileType.FLOOR) {
      baseCoord = floorCoord;
      if (damage >= FLOOR_DAMAGE_THRESHOLDS[0]) {
        overlayCoord = SPRITE_COORDS.floor_damaged;
      }
    } else if (tileType === TileType.HOLE) {
      baseCoord = floorCoord;
      const holeMask =
        state.worldPlane.visuals?.layers.holeMask[tileIndex] ??
        cardinalAutotileMask(
          mapX,
          mapY,
          (x, y) =>
            x >= 0 &&
            y >= 0 &&
            x < state.mapWidth &&
            y < state.mapHeight &&
            state.tiles.getTile(x, y) === TileType.HOLE,
        );
      overlayCoord = holeAutotileCoordinate(holeMask);
    }

    const needsFloorBase =
      tileType === TileType.DOOR_CLOSED ||
      tileType === TileType.DOOR_OPEN ||
      tileType === TileType.DOOR_LOCKED ||
      tileType === TileType.STAIRS_DOWN ||
      tileType === TileType.STAIRS_UP;

    if (needsFloorBase) {
      this.drawPreviewSprite(
        context,
        structure === StructureType.WORKSHOP_FOOTPRINT
          ? groundCoordinate(TileType.GRASS, mapX, mapY)!
          : floorCoord,
        screenX,
        screenY,
        alpha,
        TileType.FLOOR,
      );
      tileCoord =
        fixture === FixtureType.CAVE_MOUTH
          ? SPRITE_COORDS[caveMouthKey(state)]
          : structure === StructureType.WORKSHOP_FOOTPRINT
            ? null
            : state.levelKind === "outside" && tileType === TileType.STAIRS_DOWN
              ? SPRITE_COORDS.megacorp
              : SPRITE_COORDS[tileType];
    } else if (structure === StructureType.WORKSHOP) {
      baseCoord = groundCoordinate(TileType.GRASS, mapX, mapY)!;
      tileCoord = SPRITE_COORDS.boathouse;
    } else if (structure === StructureType.WORKSHOP_FOOTPRINT) {
      baseCoord = groundCoordinate(TileType.GRASS, mapX, mapY)!;
    } else if (tileType === TileType.WALL) {
      const wall = this.partitionFrame(state, tileType, tileIndex, damage);
      tileCoord = wall.coord;
      frameKey = wall.key;
    } else if (
      tileType === TileType.BUILDING &&
      this.isPlacedBuildingCell(state, tileIndex)
    ) {
      const groundKey = this.underlyingGroundKey(
        state.worldPlane.layers.ground[tileIndex] as GroundType,
      );
      baseCoord =
        groundKey === null
          ? floorCoord
          : (groundCoordinate(groundKey, mapX, mapY) ?? null);
    } else if (tileType === TileType.BUILDING) {
      const mask =
        state.worldPlane.visuals?.layers.buildingMask[tileIndex] ?? 0;
      const facade =
        state.worldPlane.visuals?.layers.buildingPart[tileIndex] !==
        ResolvedBuildingPart.ROOF;
      tileCoord = buildingAutotileCoordinate(mask, facade);
      frameKey = facade ? "building_facade" : "building_roof";
    } else if (tileType === TileType.FENCE) {
      const mask = state.worldPlane.visuals?.layers.fenceMask[tileIndex] ?? 0;
      tileCoord = fenceAutotileCoordinate(mask);
    } else if (art && AREA_GROUND_TILES.has(tileType)) {
      const ground = state.worldPlane.layers.ground[tileIndex] as GroundType;
      const hash =
        state.worldPlane.visuals?.layers.coordinateHash[tileIndex] ?? 0;
      const key = areaGroundKey(art, ground, hash);
      baseCoord = groundCoordinate(key, mapX, mapY) ?? null;
      overlayCoord = groundDecal(key) ?? null;
      if (art.rails && ground === GroundType.ASPHALT)
        overlayCoord = mineRailCoordinate(
          state.worldPlane.visuals?.layers.groundMask[tileIndex] ?? 0,
        );
    } else if (tileType === TileType.RUBBLE || tileType === TileType.TREE) {
      const hash =
        state.worldPlane.visuals?.layers.coordinateHash[tileIndex] ?? 0;
      baseCoord =
        state.levelKind === "outside"
          ? groundCoordinate(TileType.GRASS, mapX, mapY)!
          : floorCoord;
      frameKey =
        tileType === TileType.TREE ? treeKey(hash) : rubbleKey(state, hash);
      tileCoord = SPRITE_COORDS[frameKey];
    } else if (tileType === TileType.LIGHT) {
      baseCoord = groundCoordinate(TileType.SIDEWALK, mapX, mapY)!;
      tileCoord = SPRITE_COORDS[tileType];
    } else if (tileType === TileType.HOLOWALL) {
      baseCoord = floorCoord;
      tileCoord = SPRITE_COORDS[tileType];
    } else if (tileType !== TileType.FLOOR && tileType !== TileType.HOLE) {
      baseCoord = groundCoordinate(tileType, mapX, mapY) ?? null;
      overlayCoord =
        tileType === TileType.PARK_PATH
          ? pathRimCoordinate(
              state.worldPlane.visuals?.layers.groundMask[tileIndex] ?? 255,
            )
          : (groundDecal(tileType) ?? null);
    }

    if (baseCoord)
      this.drawPreviewSprite(
        context,
        baseCoord,
        screenX,
        screenY,
        alpha,
        tileType === TileType.FLOOR ? TileType.FLOOR : undefined,
      );
    if (overlayCoord) {
      this.drawPreviewSprite(
        context,
        overlayCoord,
        screenX,
        screenY,
        alpha,
        tileType === TileType.HOLE ? "hole" : undefined,
      );
    }
    if (tileCoord) {
      const isDoor =
        tileType === TileType.DOOR_CLOSED ||
        tileType === TileType.DOOR_OPEN ||
        tileType === TileType.DOOR_LOCKED;
      if (isDoor)
        tileCoord = this.partitionFrame(
          state,
          tileType,
          tileIndex,
          damage,
        ).coord;
      const isFlatTile =
        tileType === TileType.BUILDING ||
        tileType === TileType.STAIRS_UP ||
        (tileType === TileType.STAIRS_DOWN &&
          state.levelKind !== "outside" &&
          fixture !== FixtureType.CAVE_MOUTH);
      const verticalKey =
        frameKey ??
        (structure === StructureType.WORKSHOP
          ? "boathouse"
          : fixture === FixtureType.CAVE_MOUTH
            ? caveMouthKey(state)
            : state.levelKind === "outside" && tileType === TileType.STAIRS_DOWN
              ? "megacorp"
              : tileType);
      this.drawPreviewSprite(
        context,
        tileCoord,
        isFlatTile ? screenX : screenX + CELL_CONFIG.w / 2,
        isFlatTile ? screenY : screenY + CELL_CONFIG.h,
        alpha,
        verticalKey,
      );
    }
  }

  private previewEntityKey(
    entity: GameState["entities"][number],
  ): string | undefined {
    if (entity.kind === EntityKind.MONSTER)
      return monsterSpriteKey(entity.type, 0, entity.social?.defId);
    if (entity.kind === EntityKind.ITEM)
      return itemSpriteKey(entity.type, entity.rarity);
    if (entity.kind === EntityKind.EXPLOSIVE)
      return entity.type === ItemType.LAND_MINE && entity.armed
        ? "land_mine_active"
        : entity.type;
    if (entity.kind === EntityKind.BULLET)
      return (entity as { thrownItem?: ItemType }).thrownItem ?? "bullet";
    if (entity.kind === EntityKind.PLAYER)
      return entity.hp <= 0
        ? "player_dead"
        : playerSpriteKey(this.playerFacing, 0);
    return undefined;
  }

  private drawPreviewSprite(
    context: CanvasRenderingContext2D,
    coord: { x: number; y: number },
    screenX: number,
    screenY: number,
    alpha: number = 1,
    frameKey?: string | number,
  ): void {
    if (!this.spriteSheetImage) return;
    const frame = this.resolveFrame(coord, frameKey);
    const destX =
      frame.anchorX === 0
        ? screenX
        : screenX - frame.renderWidth * frame.anchorX;
    const destY =
      frame.anchorY === 0
        ? screenY
        : screenY - frame.renderHeight * frame.anchorY;
    context.save();
    context.globalAlpha = alpha;
    context.drawImage(
      this.spriteSheetImage,
      frame.x * SPRITE_SIZE,
      frame.y * SPRITE_SIZE,
      frame.width * SPRITE_SIZE,
      frame.height * SPRITE_SIZE,
      Math.round(destX),
      Math.round(destY),
      frame.renderWidth,
      frame.renderHeight,
    );
    context.restore();
  }

  private resolveFrame(
    coord: SpriteCoordinate,
    frameKey: string | number = "",
  ): RenderFrame {
    return { ...spriteFrame(frameKey), x: coord.x, y: coord.y };
  }

  private resolveFrameForKey(frameKey: string | number): RenderFrame | null {
    const coord = SPRITE_COORDS[frameKey];
    if (!coord) return null;
    return this.resolveFrame(coord, frameKey);
  }

  /**
   * Textures are cached to prevent memory leaks
   */
  private getTexture(
    x: number,
    y: number,
    width: number = 1,
    height: number = 1,
  ): Texture | null {
    if (!this.spriteSheet) return null;

    // Packed as four 13-bit fields (2^13 / 2^26 / 2^39) rather than a
    // `${x},${y},${width},${height}` string: this runs once per sprite per
    // frame, so the key is the allocation. Correct only while every field
    // stays under 8192, which holds because these are sprite-sheet grid
    // coordinates and spans from `SPRITE_COORDS`, not pixels. The widest
    // packed value is ~2^52, still an exact integer.
    const key = x + y * 8192 + width * 67108864 + height * 549755813888;

    // Return cached texture if available
    const cached = this.textureCache.get(key);
    if (cached !== undefined) {
      return cached;
    }

    // Create new texture and cache it
    const texture = new Texture({
      source: this.spriteSheet.source,
      frame: new Rectangle(
        x * SPRITE_SIZE,
        y * SPRITE_SIZE,
        width * SPRITE_SIZE,
        height * SPRITE_SIZE,
      ),
    });

    this.textureCache.set(key, texture);
    return texture;
  }

  private createSpriteFromFrame(
    frame: RenderFrame,
    screenX: number,
    screenY: number,
  ): Sprite | null {
    const texture = this.getTexture(
      frame.x,
      frame.y,
      frame.width,
      frame.height,
    );
    if (!texture) return null;

    const sprite = this.acquireSprite(texture);
    sprite.x = screenX;
    sprite.y = screenY;

    // Pixi's width/height setters exist to derive `scale` from the texture's
    // original size, so setting scale directly skips that bookkeeping. Divide
    // by `orig`, which is what those setters use: it currently aliases `frame`
    // (Texture defaults `orig` to `frame`), but the two diverge as soon as a
    // trimmed atlas frame appears, and only `orig` stays correct then.
    const originalWidth = texture.orig.width;
    const originalHeight = texture.orig.height;
    if (
      frame.renderWidth !== originalWidth ||
      frame.renderHeight !== originalHeight
    ) {
      sprite.scale.set(
        frame.renderWidth / originalWidth,
        frame.renderHeight / originalHeight,
      );
    }

    if (frame.anchorX !== 0 || frame.anchorY !== 0) {
      sprite.anchor.set(frame.anchorX, frame.anchorY);
    }

    return sprite;
  }

  /**
   * Take a sprite from the per-frame pool, or make one. Pooled sprites were
   * already reset to Pixi's defaults by `destroyFrameChildren` when they were
   * released, and a freshly constructed one starts at those defaults, so a
   * sprite handed out here always reads as scale 1, anchor (0, 0), rotation 0,
   * alpha 1, tint white, zIndex 0. Callers rely on that to skip writes that
   * would be no-ops. Anything new that mutates a pooled sprite must be reset
   * in `destroyFrameChildren`, or it leaks across frames.
   */
  private acquireSprite(texture: Texture): Sprite {
    const sprite = this.spritePool.pop();
    if (this.poolDiagnosticsEnabled) {
      this.poolSpriteAcquisitions += 1;
      if (!sprite) this.poolSpriteMisses += 1;
    }
    if (!sprite) return new Sprite(texture);

    sprite.texture = texture;
    return sprite;
  }

  /**
   * Draw one mossy gravestone per occupied cell. Each further death on the
   * cell adds a bloom instead of stacking stones.
   */
  private renderMemorials(
    state: GameState,
    view: BuildingViewWindow,
    alphaForCell: (index: number) => number,
  ): void {
    if (state.memorials.length === 0) return;
    const deathsByCell = new Map<number, number>();
    for (const { x, y } of state.memorials) {
      const index = x + y * state.mapWidth;
      deathsByCell.set(index, (deathsByCell.get(index) ?? 0) + 1);
    }
    for (const [index, deaths] of deathsByCell) {
      const alpha = alphaForCell(index);
      if (alpha === 0) continue;
      const cellX = index % state.mapWidth;
      const cellY = Math.floor(index / state.mapWidth);
      const worldX = this.wrapImage(
        (cellX + 0.5) * CELL_CONFIG.w,
        view.centerX,
        view.worldW,
        view.wraps,
      );
      const worldY = this.wrapImage(
        (cellY + 0.5) * CELL_CONFIG.h,
        view.centerY,
        view.worldH,
        view.wraps,
      );
      const x = Math.round(view.offsetX + worldX);
      const y = Math.round(view.offsetY + worldY);
      if (
        x < -CELL_CONFIG.w ||
        y < -CELL_CONFIG.h ||
        x > view.width + CELL_CONFIG.w ||
        y > view.height + CELL_CONFIG.h
      ) {
        continue;
      }
      const stone = this.resolveFrameForKey("gravestone");
      const sprite =
        stone && this.createSpriteFromFrame(stone, x, y + CELL_CONFIG.h / 2);
      if (!sprite) continue;
      this.castShadow(sprite.texture, x, y + CELL_CONFIG.h / 2, alpha);
      sprite.alpha = alpha;
      sprite.zIndex = worldY;
      this.entityContainer.addChild(sprite);
      const graphic = this.acquireGraphics();
      for (const [left, top, color] of GRAVESTONE_BLOOMS.slice(0, deaths)) {
        graphic.rect(x + left, y + top, 4, 4).fill({ color, alpha });
        graphic
          .rect(x + left + 1, y + top + 1, 2, 2)
          .fill({ color: 0xffe9a8, alpha });
      }
      // Sort behind anyone standing on the cell, since the stone never blocks.
      graphic.zIndex = worldY;
      this.entityContainer.addChild(graphic);
    }
  }

  /**
   * Take a graphics object from the per-frame pool, or make one. `clear()`
   * drops the previous frame's path instructions. `alpha` and `zIndex` are the
   * only other properties this renderer writes on a graphics, and
   * `destroyFrameChildren` restores both on release. Anything new that mutates
   * a pooled graphics must be reset there, or it leaks across frames.
   */
  private acquireGraphics(): Graphics {
    const g = this.graphicsPool.pop();
    if (this.poolDiagnosticsEnabled) {
      this.poolGraphicsAcquisitions += 1;
      if (!g) this.poolGraphicsMisses += 1;
    }
    if (!g) return new Graphics();

    g.clear();
    return g;
  }

  /** Three flat rings of light, drawn on the pixel grid. */
  private getGlowTexture(color: string): Texture | null {
    const cached = this.glowTextureCache.get(color);
    if (cached !== undefined) {
      return cached;
    }

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = GLOW_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = color;
    for (const radius of [1, 0.66, 0.36]) {
      const reach = (GLOW_SIZE / 2) * radius;
      for (let y = 0; y < GLOW_SIZE; y++) {
        const offset = y + 0.5 - GLOW_SIZE / 2;
        if (Math.abs(offset) >= reach) continue;
        const half = Math.round(Math.sqrt(reach * reach - offset * offset));
        context.globalAlpha = 0.5;
        context.fillRect(GLOW_SIZE / 2 - half, y, half * 2, 1);
      }
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.glowTextureCache.set(color, texture);
    return texture;
  }

  private addGlow(
    container: Container,
    color: string,
    screenX: number,
    screenY: number,
    zIndex: number,
    scale: number = 1,
  ): void {
    const texture = this.getGlowTexture(color);
    if (!texture) return;

    const glow = this.acquireSprite(texture);
    glow.anchor.set(0.5, 0.5);
    glow.x = screenX;
    glow.y = screenY;
    glow.scale.set(scale * 2);
    glow.zIndex = zIndex - 0.25;

    container.addChild(glow);
  }

  private getNowMs(): number {
    if (typeof performance !== "undefined" && performance.now) {
      return performance.now();
    }
    return Date.now();
  }

  private isEntityMoving(entity: {
    velocityX?: number;
    velocityY?: number;
    worldX?: number;
    worldY?: number;
    prevWorldX?: number;
    prevWorldY?: number;
  }): boolean {
    const velocityX = entity.velocityX ?? 0;
    const velocityY = entity.velocityY ?? 0;
    if (Math.abs(velocityX) > 0.05 || Math.abs(velocityY) > 0.05) {
      return true;
    }
    if (
      typeof entity.worldX === "number" &&
      typeof entity.worldY === "number" &&
      typeof entity.prevWorldX === "number" &&
      typeof entity.prevWorldY === "number"
    ) {
      const dx = entity.worldX - entity.prevWorldX;
      const dy = entity.worldY - entity.prevWorldY;
      return Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05;
    }
    return false;
  }

  private getEntityDirection(entity: {
    velocityX?: number;
    velocityY?: number;
    worldX?: number;
    worldY?: number;
    prevWorldX?: number;
    prevWorldY?: number;
  }): FacingDirection {
    const velocityX =
      typeof entity.velocityX === "number" ? entity.velocityX : 0;
    const velocityY =
      typeof entity.velocityY === "number" ? entity.velocityY : 0;
    if (Math.abs(velocityX) > 0.05 || Math.abs(velocityY) > 0.05) {
      if (Math.abs(velocityX) >= Math.abs(velocityY)) {
        return velocityX >= 0 ? "right" : "left";
      }
      return velocityY >= 0 ? "down" : "up";
    }
    if (
      typeof entity.worldX === "number" &&
      typeof entity.worldY === "number" &&
      typeof entity.prevWorldX === "number" &&
      typeof entity.prevWorldY === "number"
    ) {
      const dx = entity.worldX - entity.prevWorldX;
      const dy = entity.worldY - entity.prevWorldY;
      if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.05) {
        return dx >= 0 ? "right" : "left";
      }
      if (Math.abs(dy) > 0.05) {
        return dy >= 0 ? "down" : "up";
      }
    }
    return this.playerFacing;
  }

  private getWalkFrameIndex(
    nowMs: number,
    frameCount: number,
    speedMs: number,
    offsetMs: number = 0,
  ): number {
    if (frameCount <= 1) return 0;
    return Math.floor((nowMs + offsetMs) / speedMs) % frameCount;
  }

  /**
   * Render the entire game state with interpolation
   * @param state Game state
   * @param isDead Whether player is dead
   */
  public render(
    state: GameState,
    isDead: boolean = false,
    callouts: readonly WorldCalloutView[] = [],
  ): void {
    if (!this.ready) {
      // Store state to render once ready
      this.pendingRender = { state, isDead, callouts };
      return;
    }

    const {
      visible,
      explored,
      enhancedVision,
      entities,
      player,
      options,
      effects,
    } = state;
    const nowMs = this.getNowMs();
    const usingShadowFov = options.fov;

    const car = taurus(state);
    const aboard = car?.seats.includes(player.id);
    if (
      aboard &&
      car &&
      !this.reduceMotion &&
      car.condition < (this.previousCondition ?? 0)
    )
      this.shakeIntensity = Math.max(this.shakeIntensity, 3);
    this.previousCondition = car?.condition;
    // Screen shake — triggered by new explosion effects (ageTicks=0 = fresh this sim tick)
    const hasNewExplosion = effects.some(
      (e) => e.type === "explosion" && e.ageTicks === 0,
    );
    if (hasNewExplosion) {
      this.shakeIntensity = Math.max(this.shakeIntensity, 6);
    }
    this.shakeIntensity *= 0.86;
    if (this.shakeIntensity < 0.3) this.shakeIntensity = 0;
    this.stage.x =
      this.shakeIntensity > 0
        ? Math.round((Math.random() - 0.5) * this.shakeIntensity * this.scale)
        : 0;
    this.stage.y =
      this.shakeIntensity > 0
        ? Math.round((Math.random() - 0.5) * this.shakeIntensity * this.scale)
        : 0;

    // ----- Camera (windowed; wrap-aware on the toroidal outside world) -----
    const wraps = state.levelKind === "outside";
    const worldW = state.mapWidth * CELL_CONFIG.w;
    const worldH = state.mapHeight * CELL_CONFIG.h;

    if ("worldX" in player) {
      const lead = aboard && !this.reduceMotion ? 0.16 : 0;
      const ease =
        1 - Math.exp(-Math.min(100, nowMs - this.lastLeadMs) / LEAD_EASE_MS);
      this.lastLeadMs = nowMs;
      this.leadX += ((car?.velocityX ?? 0) * lead - this.leadX) * ease;
      this.leadY += ((car?.velocityY ?? 0) * lead - this.leadY) * ease;
      const drawn = this.drawnPosition(player);
      const targetX = drawn.x + this.leadX;
      const targetY = drawn.y + this.leadY;
      const playerWasHit =
        this.lastRenderedPlayerHp !== undefined &&
        player.hp < this.lastRenderedPlayerHp;
      const playerIsMoving = this.isEntityMoving(player);
      const playerStartedMoving = playerIsMoving && !this.wasPlayerMoving;
      this.wasPlayerMoving = playerIsMoving;
      if (this.mapInteractionActive && playerWasHit) {
        this.pendingCameraAttention = true;
      }
      if (
        this.cameraMode === "map" &&
        !this.mapInteractionActive &&
        (playerWasHit || playerStartedMoving || this.pendingCameraAttention)
      ) {
        this.cameraMode = "player";
        this.cameraWorldX = targetX;
        this.cameraWorldY = targetY;
        this.pendingCameraAttention = false;
      }

      if (this.cameraMode === "player") {
        // Locked to the player. A camera that trails behind makes the player
        // shift against the screen by a pixel whenever the two round apart.
        this.cameraWorldX = wraps ? wrapValue(targetX, worldW) : targetX;
        this.cameraWorldY = wraps ? wrapValue(targetY, worldH) : targetY;
      }
    }

    // Clear previous frame
    this.destroyFrameChildren(this.mapContainer);
    this.destroyFrameChildren(this.entityContainer);
    this.shadows.begin();

    // Window top-left in world pixels. Bounded levels clamp so the camera never
    // shows past the map edge; the wrapping world is free (the seam is hidden by
    // wrapped tile lookups below).
    const { viewW, viewH } = this.getViewWorldSize();
    // Whole device pixels on both sides of the subtraction keep the player on
    // exactly the same pixels while the world scrolls underneath.
    let camLeft = this.snap(this.cameraWorldX) - this.snap(viewW / 2);
    let camTop = this.snap(this.cameraWorldY) - this.snap(viewH / 2);
    if (!wraps && !this.cameraUnclamped) {
      camLeft = this.clampCamera(camLeft, worldW, viewW);
      camTop = this.clampCamera(camTop, worldH, viewH);
    }
    // Snap the shared origin in device pixels. Adjacent sprites must sample
    // opposite sides of the same edge even while the camera is interpolating.
    camLeft = this.snap(camLeft);
    camTop = this.snap(camTop);
    // Remember the window origin so the mouse tracker can map canvas → world.
    this.camLeftWorld = camLeft;
    this.camTopWorld = camTop;
    // A world position X maps to screen position (offsetX + X). Entities and
    // effects reuse these offsets directly below.
    const offsetX = -camLeft;
    const offsetY = -camTop;
    const camCenterX = this.cameraWorldX;
    const camCenterY = this.cameraWorldY;

    // ----- Tiles: only the cells inside the camera window -----
    // Padded by the measured overhang of legacy billboards so a tall tree or
    // the workshop anchored just past an edge still paints into view.
    const startCol =
      Math.floor(camLeft / CELL_CONFIG.w) - LEGACY_TILE_PADDING.left;
    const endCol =
      Math.floor((camLeft + viewW) / CELL_CONFIG.w) + LEGACY_TILE_PADDING.right;
    const startRow =
      Math.floor(camTop / CELL_CONFIG.h) - LEGACY_TILE_PADDING.top;
    const endRow =
      Math.floor((camTop + viewH) / CELL_CONFIG.h) + LEGACY_TILE_PADDING.bottom;

    const areaArt = areaArtFor(state.wallSet);
    const floorCoord = this.floorCoordinate(state);
    const worldVisualLayers = state.worldPlane.visuals?.layers;

    const tileAtWindow = (x: number, y: number): TileType | null => {
      let mx = x;
      let my = y;
      if (wraps) {
        mx = wrapValue(x, state.mapWidth);
        my = wrapValue(y, state.mapHeight);
      } else if (
        x < 0 ||
        y < 0 ||
        x >= state.mapWidth ||
        y >= state.mapHeight
      ) {
        return null;
      }
      return state.tiles.getTile(mx, my);
    };

    for (let tileY = startRow; tileY <= endRow; tileY++) {
      for (let tileX = startCol; tileX <= endCol; tileX++) {
        // Map coords (wrapped on the torus); screen coords use the unwrapped
        // window coords so the row/column stays contiguous on screen.
        let mx = tileX;
        let my = tileY;
        if (wraps) {
          mx = wrapValue(tileX, state.mapWidth);
          my = wrapValue(tileY, state.mapHeight);
        } else if (
          tileX < 0 ||
          tileY < 0 ||
          tileX >= state.mapWidth ||
          tileY >= state.mapHeight
        ) {
          continue;
        }

        const tileIndex = mx + my * state.mapWidth;
        const coordinateHash =
          worldVisualLayers?.coordinateHash[tileIndex] ??
          hashWorldVisualCoordinate(mx, my, state.depth);
        const isRevealed = usingShadowFov ? explored.has(tileIndex) : true;
        const isVisible = usingShadowFov
          ? enhancedVision
            ? explored.has(tileIndex)
            : visible.has(tileIndex)
          : true;
        const tileType = state.tiles.getTile(mx, my);
        const productionGround = state.worldPlane.layers.ground[
          tileIndex
        ] as GroundType;
        const productionStructure = state.worldPlane.layers.structure[
          tileIndex
        ] as StructureType;
        const productionFixture = state.worldPlane.layers.fixture[
          tileIndex
        ] as FixtureType;
        const isProductionWater =
          productionGround === GroundType.WATER_SHALLOW ||
          productionGround === GroundType.WATER_DEEP ||
          productionGround === GroundType.WATER_RIVER;

        if (!isRevealed) continue;

        const screenX = offsetX + tileX * CELL_CONFIG.w;
        const screenY = offsetY + tileY * CELL_CONFIG.h;
        const tileBaselineX = screenX + CELL_CONFIG.w / 2;
        const tileBaselineY = screenY + CELL_CONFIG.h;
        const tileSortY = tileY * CELL_CONFIG.h + CELL_CONFIG.h;

        const damage = getStateDamageAtIndex(state, tileIndex);

        const applyFovAlpha = (sprite: Sprite): void => {
          if (!isVisible && usingShadowFov) {
            sprite.alpha = 0.45;
          }
        };

        const placeGround = (coord: SpriteCoordinate, color?: number): void => {
          const texture = this.getTexture(coord.x, coord.y);
          if (!texture) return;
          const sprite = this.acquireSprite(texture);
          sprite.x = screenX;
          sprite.y = screenY;
          applyFovAlpha(sprite);
          const tint =
            color ?? worldGroundTint(state.worldSpaceId, productionGround);
          if (tint !== undefined) sprite.tint = tint;
          this.mapContainer.addChild(sprite);
        };

        const renderGround = (
          key: string | number,
          coordOverride?: SpriteCoordinate,
        ): void => {
          const coord = coordOverride ?? groundCoordinate(key, mx, my);
          if (!coord) return;
          placeGround(coord);
          const decal = coordOverride ? undefined : groundDecal(key);
          if (decal) placeGround(decal);
        };

        const renderPathRim = (): void => {
          const mask = worldVisualLayers?.groundMask[tileIndex] ?? 255;
          if (mask !== 255) placeGround(pathRimCoordinate(mask));
        };

        const areaGround = areaArt
          ? areaGroundKey(areaArt, productionGround, coordinateHash)
          : undefined;
        const renderAreaGround = (): void => {
          // Dressed cells resolve to FLOOR, so read the ground layer itself.
          renderGround(areaGround ?? TileType.FLOOR);
          if (areaArt?.rails && productionGround === GroundType.ASPHALT)
            renderGround(
              "mine_rail",
              mineRailCoordinate(worldVisualLayers?.groundMask[tileIndex] ?? 0),
            );
        };

        const renderDepthTile = (
          key: string | number,
          coordOverride?: { x: number; y: number },
          depthOffset: number = 0,
          glow?: { color: string; scale: number },
        ): void => {
          const coord = coordOverride ?? SPRITE_COORDS[key];
          if (!coord) return;
          const frame = this.resolveFrame(coord, key);
          const sortY = tileSortY + frame.depthOffset + depthOffset;
          if (glow && isVisible) {
            this.addGlow(
              this.entityContainer,
              glow.color,
              tileBaselineX,
              tileBaselineY -
                frame.renderHeight * (WALL_LIGHTS.has(key) ? 0.16 : 0.55),
              sortY,
              glow.scale,
            );
          }
          const sprite = this.createSpriteFromFrame(
            frame,
            tileBaselineX,
            tileBaselineY,
          );
          if (!sprite) return;
          applyFovAlpha(sprite);
          if (frame.castsShadow)
            this.castShadow(
              sprite.texture,
              tileBaselineX,
              tileBaselineY,
              sprite.alpha,
            );
          sprite.zIndex = sortY;
          this.entityContainer.addChild(sprite);
        };

        const renderDecoration = (
          key: string | number,
          depthOffset: number = 0,
          glow?: { color: string; scale: number },
        ): void => {
          renderDepthTile(key, undefined, depthOffset, glow);
        };

        const prototype = state.terrainPrototype;
        if (prototype) {
          const prototypeIndex = mx + my * prototype.width;
          const groundKeyByVisual: Record<
            PrototypeGroundVisual,
            string | TileType
          > = {
            [PrototypeGroundVisual.GRASS]: TileType.GRASS,
            [PrototypeGroundVisual.GRASS_ALT]: TileType.GRASS,
            [PrototypeGroundVisual.GRASS_FLOWERS]: "grass_flowers",
            [PrototypeGroundVisual.DIRT]: "dirt",
            [PrototypeGroundVisual.DIRT_ALT]: "dirt",
            [PrototypeGroundVisual.STONE]: "stone",
            [PrototypeGroundVisual.STONE_ALT]: "stone",
            [PrototypeGroundVisual.WATER_SHALLOW]: TileType.WATER_SHALLOW,
            [PrototypeGroundVisual.WATER_SHALLOW_ALT]: TileType.WATER_SHALLOW,
            [PrototypeGroundVisual.WATER_DEEP]: TileType.WATER_DEEP,
          };
          renderGround(
            groundKeyByVisual[
              prototype.visuals.ground[prototypeIndex] as PrototypeGroundVisual
            ],
          );

          // A lower cell directly south of a higher terrace carries the visible
          // face. Arbitrary height differences collapse to one bounded sprite.
          const cliffVisual = prototype.visuals.cliff[
            prototypeIndex
          ] as PrototypeCliffVisual;
          const cliffEdgeMask = prototype.visuals.cliffEdgeMask[prototypeIndex];
          if (cliffVisual !== PrototypeCliffVisual.NONE) {
            // The south bit selects the face of a terrace.
            renderGround(
              "terrace",
              terraceCoordinate(16, cliffVisual === PrototypeCliffVisual.TALL),
            );
          } else if (cliffEdgeMask) {
            const edges =
              (cliffEdgeMask & ELEVATION_NORTH ? 1 : 0) |
              (cliffEdgeMask & ELEVATION_EAST ? 4 : 0) |
              (cliffEdgeMask & ELEVATION_SOUTH ? 16 : 0) |
              (cliffEdgeMask & ELEVATION_WEST ? 64 : 0);
            renderGround("terrace", terraceCoordinate(edges, false));
          }

          const prototypeStructure = prototype.structure[prototypeIndex];
          if (prototypeStructure === PrototypeStructure.TREE) {
            renderDecoration(TileType.TREE);
          } else if (
            prototypeStructure === PrototypeStructure.BRIDGE_HORIZONTAL
          ) {
            renderGround("bridge");
          } else if (prototypeStructure === PrototypeStructure.STAIRS) {
            renderGround("steps");
          } else if (prototypeStructure === PrototypeStructure.GARDEN) {
            renderDecoration(gardenKey(coordinateHash));
          } else if (prototypeStructure === PrototypeStructure.FLOWERS) {
            renderDecoration(flowerKey(coordinateHash));
          } else if (prototypeStructure === PrototypeStructure.CRATE) {
            renderDecoration(CRATE_KEY);
          } else if (prototypeStructure === PrototypeStructure.WORKSHOP) {
            renderDecoration("boathouse");
          } else if (prototypeStructure === PrototypeStructure.CAVE_MOUTH) {
            renderDecoration("cave_mouth");
          }
          const isDirty =
            prototype.editFeedback.dirtyCellIndices.has(prototypeIndex);
          if (isDirty) {
            const isEdited =
              prototype.editFeedback.editedCellIndex === prototypeIndex;
            const fixtureColor = 0x5de2c2;
            const highlight = this.acquireGraphics();
            highlight
              .rect(screenX, screenY, CELL_CONFIG.w, CELL_CONFIG.h)
              .fill({
                color: isEdited ? 0xffd166 : fixtureColor,
                alpha: isDirty ? 0.16 : 0.06,
              })
              .stroke({
                color: isEdited ? 0xfff1a8 : fixtureColor,
                width: isEdited ? 2 : 1,
                alpha: isEdited ? 0.95 : isDirty ? 0.5 : 0.8,
              });
            highlight.zIndex = tileSortY + 0.5;
            this.entityContainer.addChild(highlight);
          }
          continue;
        }

        if (
          tileType === TileType.BUILDING &&
          this.isPlacedBuildingCell(state, tileIndex)
        ) {
          // Placed construction: keep the authored ground and let the
          // building pass draw the multi-panel art over it.
          const groundKey = this.underlyingGroundKey(productionGround);
          if (groundKey === TileType.PARK_PATH) {
            renderGround(TileType.PARK_PATH);
            renderPathRim();
          } else if (groundKey === null) {
            renderGround(TileType.FLOOR, floorCoord);
          } else {
            renderGround(groundKey);
          }
          continue;
        }

        const yard =
          car &&
          this.salvageSheet &&
          mx >= 35 &&
          mx <= 46 &&
          my >= 59 &&
          my <= 68;
        const wreck =
          yard && tileType === TileType.BUILDING
            ? WRECKS.findIndex(
                ([x, y]) => y === my && (x === mx || x + 1 === mx),
              )
            : -1;
        if (
          yard &&
          (wreck >= 0 ||
            tileType === TileType.RUBBLE ||
            (my === 59 &&
              (mx === 37 || mx === 38) &&
              tileType === TileType.FENCE))
        ) {
          renderGround("dirt");
          const extra = wreck === 1 || wreck === 6 ? 0 : wreck === 5 ? 1 : -1;
          const frame =
            wreck >= 0
              ? this.salvageFrame(
                  (extra >= 0 ? extra : wreck % 4) * 64 +
                    (mx - WRECKS[wreck][0]) * 32,
                  extra >= 0 ? 160 : 64 + 48 * Math.floor(wreck / 4),
                  32,
                  48,
                )
              : tileType === TileType.RUBBLE
                ? this.salvageFrame(((mx + my * 2) % 4) * 32, 208)
                : this.salvageFrame(128 + (mx - 37) * 32, 160, 32, 48);
          const part = this.acquireSprite(frame);
          part.position.set(
            screenX,
            screenY + CELL_CONFIG.h - frame.frame.height,
          );
          this.castShadow(
            frame,
            tileBaselineX,
            tileBaselineY,
            isVisible ? 1 : REMEMBERED_ALPHA,
          );
          part.zIndex = tileSortY;
          if (damage) part.tint = 0xc59c85;
          applyFovAlpha(part);
          this.entityContainer.addChild(part);
        } else if (
          yard &&
          tileType === TileType.FLOOR &&
          productionGround === GroundType.DIRT
        ) {
          renderGround("dirt");
          if (Math.abs(mx - 41) > 1 && coordinateHash % 3 !== 0) {
            const scrap = this.acquireSprite(
              this.salvageFrame(128 + 32 * (coordinateHash % 4), 208),
            );
            scrap.position.set(screenX, screenY);
            applyFovAlpha(scrap);
            this.mapContainer.addChild(scrap);
          }
        } else if (isProductionWater) {
          renderGround(
            productionGround === GroundType.WATER_DEEP
              ? TileType.WATER_DEEP
              : TileType.WATER_SHALLOW,
          );
          if (productionStructure === StructureType.BRIDGE_HORIZONTAL) {
            renderGround("bridge");
          } else {
            const shoreMask = worldVisualLayers?.shoreMask[tileIndex] ?? 255;
            if (state.wallSet === "greenhouse")
              renderGround("basin_curb", basinCurbCoordinate(shoreMask));
            else if (shoreMask !== 255)
              renderGround("shore", shoreCoordinate(shoreMask));
            else if (productionGround === GroundType.WATER_DEEP) {
              const shelf = resolveBlobTransitionMask(mx, my, (x, y) =>
                isDeepWater(state, wraps, x, y),
              );
              if (shelf !== 255) placeGround(deepRimCoordinate(shelf));
            }
          }
        } else if (areaGround && AREA_GROUND_TILES.has(tileType)) {
          renderAreaGround();
          if (damage >= FLOOR_DAMAGE_THRESHOLDS[0])
            renderGround("floor_damaged");
        } else if (tileType === TileType.FLOOR) {
          // Dressed cells read as floor, whatever they stand on.
          const ground = this.underlyingGroundKey(productionGround);
          if (ground === null) renderGround(TileType.FLOOR, floorCoord);
          else renderGround(ground);
          if (damage >= FLOOR_DAMAGE_THRESHOLDS[0]) {
            renderGround("floor_damaged");
          }
        } else if (tileType === TileType.HOLE) {
          renderGround(TileType.FLOOR, floorCoord);
          const holeMask =
            worldVisualLayers?.holeMask[tileIndex] ??
            cardinalAutotileMask(
              tileX,
              tileY,
              (x, y) => tileAtWindow(x, y) === TileType.HOLE,
            );
          renderGround("hole", holeAutotileCoordinate(holeMask));
        } else if (tileType === TileType.GRASS) {
          const meadow = mixWorldVisualHash(coordinateHash, 3) % 19;
          renderGround(meadow === 0 ? "grass_flowers" : TileType.GRASS);
          if (mixWorldVisualHash(coordinateHash, 7) % 13 === 0)
            renderDepthTile("grass_blades");
        } else if (tileType === TileType.PARK_PATH) {
          renderGround(TileType.PARK_PATH);
          renderPathRim();
        } else if (tileType === TileType.WEEDS) {
          const growth = mixWorldVisualHash(coordinateHash, 4) % 8;
          renderGround(
            growth === 0
              ? "weeds_dense"
              : growth < 3
                ? TileType.WEEDS
                : growth < 6
                  ? "weeds_few"
                  : TileType.GRASS,
          );
          if (mixWorldVisualHash(coordinateHash, 8) % 7 === 0)
            renderDepthTile("weeds_blades");
        } else if (tileType === TileType.ASPHALT) {
          renderGround(
            mixWorldVisualHash(coordinateHash, 5) % 29 === 0
              ? "asphalt_cracked"
              : TileType.ASPHALT,
          );
        } else if (tileType === TileType.SIDEWALK) {
          renderGround(
            mixWorldVisualHash(coordinateHash, 6) % 17 === 0
              ? "sidewalk_cracked"
              : TileType.SIDEWALK,
          );
        } else if (tileType === TileType.LIGHT) {
          // A streetlight fixture: a paved base, the lamppost, and a warm glow.
          renderGround(TileType.SIDEWALK);
          // City lamps switch off by day. Indoor ones stay lit.
          renderDecoration(
            "lamp",
            1,
            wraps && lampStrength(getWorldTime(state).hour) === 0
              ? undefined
              : { color: "rgba(255, 214, 112, 0.32)", scale: 0.95 },
          );
        } else if (
          tileType === TileType.DOOR_CLOSED ||
          tileType === TileType.DOOR_OPEN ||
          tileType === TileType.DOOR_LOCKED ||
          tileType === TileType.STAIRS_DOWN ||
          tileType === TileType.STAIRS_UP
        ) {
          if (productionStructure === StructureType.WORKSHOP_FOOTPRINT) {
            renderGround(TileType.GRASS);
          } else {
            renderGround(TileType.FLOOR, floorCoord);
          }
          if (productionFixture === FixtureType.CAVE_MOUTH) {
            renderDepthTile(caveMouthKey(state));
          } else if (productionStructure === StructureType.WORKSHOP_FOOTPRINT) {
            // The workshop billboard already contains its visible doorway.
          } else if (
            state.levelKind === "outside" &&
            tileType === TileType.STAIRS_DOWN
          ) {
            renderDepthTile("megacorp");
          } else if (
            tileType === TileType.DOOR_CLOSED ||
            tileType === TileType.DOOR_OPEN ||
            tileType === TileType.DOOR_LOCKED
          ) {
            const door = this.partitionFrame(
              state,
              tileType,
              tileIndex,
              damage,
            );
            renderDepthTile(door.key, door.coord);
          } else {
            renderGround(tileType);
          }
        } else if (productionStructure === StructureType.WORKSHOP) {
          renderGround(TileType.GRASS);
          renderDepthTile("boathouse");
        } else if (productionStructure === StructureType.WORKSHOP_FOOTPRINT) {
          renderGround(TileType.GRASS);
        } else if (tileType === TileType.WALL) {
          const wall = this.partitionFrame(state, tileType, tileIndex, damage);
          if (areaArt) {
            // A doorway to the south rises over this cell, so its opening needs
            // floor behind it. Dark office floors hide the gap.
            const below = tileAtWindow(tileX, tileY + 1);
            if (
              below === TileType.DOOR_CLOSED ||
              below === TileType.DOOR_OPEN ||
              below === TileType.DOOR_LOCKED
            )
              renderGround(TileType.FLOOR, floorCoord);
          }
          renderDepthTile(wall.key, wall.coord);
          this.shadows.block(
            screenX + BLOCK_SHADOW,
            screenY + BLOCK_SHADOW - 16,
            CELL_CONFIG.w,
            CELL_CONFIG.h + 12,
            isVisible ? 1 : REMEMBERED_ALPHA,
          );
          if (
            damage === 0 &&
            ((worldVisualLayers?.wallMask[tileIndex] ?? 0) & AUTOTILE_SOUTH) ===
              0
          ) {
            const fitting = wallFittingFor(
              state,
              mixWorldVisualHash(coordinateHash, 27),
            );
            if (fitting) renderDecoration(fitting.key, 0.1, fitting.glow);
          }
        } else if (tileType === TileType.HOLOWALL) {
          renderGround(TileType.FLOOR, floorCoord);
          renderDepthTile(TileType.HOLOWALL);
        } else if (
          tileType === TileType.TREE ||
          tileType === TileType.BUILDING ||
          tileType === TileType.FENCE ||
          tileType === TileType.RUBBLE
        ) {
          if (tileType === TileType.BUILDING) {
            const mask = worldVisualLayers?.buildingMask[tileIndex] ?? 0;
            const facade =
              worldVisualLayers?.buildingPart[tileIndex] !==
              ResolvedBuildingPart.ROOF;
            renderGround(
              facade ? "building_facade" : "building_roof",
              buildingAutotileCoordinate(mask, facade),
            );
            this.shadeBuildingEdges(
              mask,
              screenX,
              screenY,
              isVisible ? 1 : REMEMBERED_ALPHA,
            );
            if (mask === 15) {
              const detail = mixWorldVisualHash(coordinateHash, 41) % 31;
              if (detail === 0) renderGround("skylight");
              else if (detail === 1) renderGround("roof_dish");
            }
          } else if (tileType === TileType.FENCE) {
            renderGround(this.blockedGroundKey(state, wraps, mx, my));
            const mask = worldVisualLayers?.fenceMask[tileIndex] ?? 0;
            renderDepthTile(TileType.FENCE, fenceAutotileCoordinate(mask));
          } else {
            if (tileType === TileType.TREE || state.levelKind === "outside") {
              renderGround(this.blockedGroundKey(state, wraps, mx, my));
            } else {
              renderGround(
                areaGround ?? TileType.FLOOR,
                areaGround ? undefined : floorCoord,
              );
            }
            renderDepthTile(
              tileType === TileType.RUBBLE
                ? rubbleKey(state, coordinateHash)
                : treeKey(coordinateHash),
            );
          }
        } else {
          renderGround(tileType);
        }

        if (productionFixture === FixtureType.STAIRS && !isProductionWater) {
          renderGround("steps");
        } else if (productionFixture === FixtureType.GARDEN) {
          renderDepthTile(gardenKey(coordinateHash));
        } else if (productionFixture === FixtureType.CRATE) {
          renderDepthTile(CRATE_KEY);
        } else if (productionFixture === FixtureType.FLOWERS) {
          renderDepthTile(
            areaArt?.flowers?.key ?? flowerKey(coordinateHash),
            undefined,
            0,
            areaArt?.flowers?.glow,
          );
        }

        const plot = state.worldPlane.plots.get(tileIndex);
        if (plot) {
          renderGround(plot.wetSeconds > 0 ? "farm_wet" : "farm_dry");
          if (plot.crop)
            renderDepthTile(`farm_${plot.crop.kind}_${plot.crop.stage}`);
        }
        if (
          isVisible &&
          !this.mmOverlay?.active &&
          state.player.inventorySlots[state.player.selectedBarSlot]?.type ===
            ItemType.WATERING_CAN &&
          (plot || isProductionWater)
        ) {
          const target = getWaterTarget(
            state,
            state.player,
            tileIndex % state.mapWidth,
            Math.floor(tileIndex / state.mapWidth),
          );
          if (target === "pour" || target === "refill" || target === "empty") {
            const outline = this.acquireGraphics();
            outline.rect(screenX + 1, screenY + 1, 30, 30).stroke({
              width: 1,
              color: target === "empty" ? 0xffc578 : 0x76f8dc,
              alpha: 0.85,
            });
            this.mapContainer.addChild(outline);
          }
        }

        const lowerMask = worldVisualLayers?.lowerElevationMask[tileIndex] ?? 0;
        if (lowerMask & 0x55) {
          const tall =
            worldVisualLayers?.cliffMagnitude[tileIndex] ===
            ResolvedCliffMagnitude.TALL;
          const coord = terraceCoordinate(lowerMask, tall);
          // The cliff art is meadow rose. Rock areas cool it down.
          const rock =
            state.wallSet === "stone" || state.wallSet === "regolith";
          placeGround(coord, rock ? 0x8fa6e8 : undefined);
        }
      }
    }

    // Development-only shoreline comparison. Both candidates consume the same
    // cached semantic water field; only their display lattice and art burden
    // differ. Keeping this pass separate prevents presentation from leaking
    // back into authoritative ground IDs.
    const terrainPrototype = state.terrainPrototype;
    if (terrainPrototype) {
      for (let tileY = startRow; tileY <= endRow; tileY++) {
        for (let tileX = startCol; tileX <= endCol; tileX++) {
          if (
            tileX < 0 ||
            tileY < 0 ||
            tileX >= terrainPrototype.width ||
            tileY >= terrainPrototype.height
          ) {
            continue;
          }
          const index = tileX + tileY * terrainPrototype.width;
          const mask = terrainPrototype.visuals.shoreMask[index];
          const screenX = offsetX + tileX * CELL_CONFIG.w;
          const screenY = offsetY + tileY * CELL_CONFIG.h;

          if (
            terrainPrototype.transitionMode ===
            TerrainPrototypeTransitionMode.DUAL_GRID
          ) {
            if (mask === 0 || mask === 15) continue;
            const bridgeAt = (x: number, y: number): boolean =>
              x >= 0 &&
              y >= 0 &&
              x < terrainPrototype.width &&
              y < terrainPrototype.height &&
              terrainPrototype.structure[x + y * terrainPrototype.width] ===
                PrototypeStructure.BRIDGE_HORIZONTAL;
            if (
              bridgeAt(tileX - 1, tileY - 1) ||
              bridgeAt(tileX, tileY - 1) ||
              bridgeAt(tileX, tileY) ||
              bridgeAt(tileX - 1, tileY)
            ) {
              continue;
            }
            const transition = this.acquireGraphics();
            const drawQuadrant = (bit: number, x: number, y: number): void => {
              if (!(mask & bit)) return;
              transition.rect(screenX - 16 + x, screenY - 16 + y, 16, 16);
            };
            drawQuadrant(DUAL_GRID_NORTH_WEST, 0, 0);
            drawQuadrant(DUAL_GRID_NORTH_EAST, 16, 0);
            drawQuadrant(DUAL_GRID_SOUTH_EAST, 16, 16);
            drawQuadrant(DUAL_GRID_SOUTH_WEST, 0, 16);
            transition.fill({ color: 0x1fb8b4, alpha: 0.92 });
            transition
              .rect(screenX - 13, screenY - 13, 6, 2)
              .rect(screenX + 5, screenY + 9, 8, 2)
              .fill({ color: 0x86e7df, alpha: 0.7 });
            this.mapContainer.addChild(transition);
            continue;
          }

          const ground = terrainPrototype.ground[index] as PrototypeGround;
          const isWater =
            ground === PrototypeGround.WATER_SHALLOW ||
            ground === PrototypeGround.WATER_DEEP;
          if (
            !isWater ||
            terrainPrototype.structure[index] ===
              PrototypeStructure.BRIDGE_HORIZONTAL
          ) {
            continue;
          }
          const shore = this.acquireGraphics();
          if (!(mask & TRANSITION_NORTH)) {
            shore.rect(screenX, screenY, 32, 4);
          }
          if (!(mask & TRANSITION_EAST)) {
            shore.rect(screenX + 28, screenY, 4, 32);
          }
          if (!(mask & TRANSITION_SOUTH)) {
            shore.rect(screenX, screenY + 28, 32, 4);
          }
          if (!(mask & TRANSITION_WEST)) {
            shore.rect(screenX, screenY, 4, 32);
          }
          shore.fill({ color: 0x86e7df, alpha: 0.95 });
          if (
            mask & TRANSITION_NORTH &&
            mask & TRANSITION_EAST &&
            !(mask & TRANSITION_NORTH_EAST)
          ) {
            shore.rect(screenX + 25, screenY, 7, 7);
          }
          if (
            mask & TRANSITION_EAST &&
            mask & TRANSITION_SOUTH &&
            !(mask & TRANSITION_SOUTH_EAST)
          ) {
            shore.rect(screenX + 25, screenY + 25, 7, 7);
          }
          if (
            mask & TRANSITION_SOUTH &&
            mask & TRANSITION_WEST &&
            !(mask & TRANSITION_SOUTH_WEST)
          ) {
            shore.rect(screenX, screenY + 25, 7, 7);
          }
          if (
            mask & TRANSITION_WEST &&
            mask & TRANSITION_NORTH &&
            !(mask & TRANSITION_NORTH_WEST)
          ) {
            shore.rect(screenX, screenY, 7, 7);
          }
          shore.fill({ color: 0x5de2d1, alpha: 0.9 });
          this.mapContainer.addChild(shore);
        }
      }
    }

    const buildingView: BuildingViewWindow = {
      left: camLeft,
      top: camTop,
      width: viewW,
      height: viewH,
      offsetX,
      offsetY,
      worldW,
      worldH,
      wraps,
      centerX: camCenterX,
      centerY: camCenterY,
    };
    this.renderPlacedBuildings(state, buildingView, nowMs, car?.seats);

    const getEntityScreenPosition = (entity: GameState["entities"][number]) => {
      if ("worldX" in entity) {
        const drawn = this.drawnPosition(entity);
        const worldX = this.snap(
          this.wrapImage(drawn.x, camCenterX, worldW, wraps),
        );
        const worldY = this.snap(
          this.wrapImage(drawn.y, camCenterY, worldH, wraps),
        );
        return {
          screenX: offsetX + worldX,
          screenY: offsetY + worldY,
          sortY: worldY + CELL_CONFIG.h / 2,
        };
      }
      const worldX = (entity as any).x * CELL_CONFIG.w + CELL_CONFIG.w / 2;
      const worldY = (entity as any).y * CELL_CONFIG.h + CELL_CONFIG.h / 2;
      return {
        screenX: offsetX + worldX,
        screenY: offsetY + worldY,
        sortY: worldY + CELL_CONFIG.h / 2,
      };
    };

    // Signs are sparse world fixtures rather than entities: they share the
    // world visibility rules but never participate in collision or depth
    // simulation. One generic board/post treatment keeps their content fully
    // data-driven while making them discoverable in authored scenes.
    for (const sign of state.signs) {
      if (state.worldPlane.buildings.has(sign.id)) continue;
      const tileIndex = sign.x + sign.y * state.mapWidth;
      const isRevealed = usingShadowFov ? explored.has(tileIndex) : true;
      const isVisible = usingShadowFov
        ? enhancedVision
          ? explored.has(tileIndex)
          : visible.has(tileIndex)
        : true;
      if (!isRevealed) continue;

      const worldX = this.wrapImage(
        sign.x * CELL_CONFIG.w + CELL_CONFIG.w / 2,
        camCenterX,
        worldW,
        wraps,
      );
      const worldY = this.wrapImage(
        sign.y * CELL_CONFIG.h + CELL_CONFIG.h / 2,
        camCenterY,
        worldH,
        wraps,
      );
      const screenX = offsetX + worldX;
      const screenY = offsetY + worldY;
      if (
        screenX < -CELL_CONFIG.w ||
        screenY < -CELL_CONFIG.h * 2 ||
        screenX > viewW + CELL_CONFIG.w ||
        screenY > viewH + CELL_CONFIG.h
      ) {
        continue;
      }

      const alpha = !isVisible && usingShadowFov ? 0.45 : 1;
      const signArt = SIGN_DEFS[sign.definitionId]?.artKey;
      const frame = this.resolveFrameForKey(
        signArt === "crafting_bench" ? signArt : "sign",
      );
      const feetY = screenY + CELL_CONFIG.h / 2;
      const sprite = frame && this.createSpriteFromFrame(frame, screenX, feetY);
      if (!sprite) continue;
      this.castShadow(sprite.texture, screenX, feetY, alpha);
      sprite.alpha = alpha;
      sprite.zIndex = worldY + CELL_CONFIG.h / 2;
      this.entityContainer.addChild(sprite);
    }

    this.renderMemorials(state, buildingView, (index) => {
      if (!usingShadowFov) return 1;
      if (!explored.has(index)) return 0;
      return enhancedVision || visible.has(index) ? 1 : 0.45;
    });

    const playerFrameKey = (
      moving: boolean,
      facing: FacingDirection,
      dead: boolean,
      offsetMs: number = 0,
    ): string => {
      if (dead) return "player_dead";
      const pose = moving
        ? WALK_CYCLE[this.getWalkFrameIndex(nowMs, 4, 110, offsetMs)]
        : 0;
      return playerSpriteKey(facing, pose);
    };

    const renderLaserPath = (
      points: BeamPoint[],
      beamAlpha: number,
      zIndex: number,
    ): void => {
      if (points.length < 2) return;
      const drawPath = (graphics: Graphics): void => {
        const first = points[0];
        graphics.moveTo(
          offsetX + this.wrapImage(first.x, camCenterX, worldW, wraps),
          offsetY + this.wrapImage(first.y, camCenterY, worldH, wraps),
        );
        for (let i = 1; i < points.length; i++) {
          const point = points[i];
          graphics.lineTo(
            offsetX + this.wrapImage(point.x, camCenterX, worldW, wraps),
            offsetY + this.wrapImage(point.y, camCenterY, worldH, wraps),
          );
        }
      };

      const glow = this.acquireGraphics();
      drawPath(glow);
      glow.stroke({ color: 0x22d3ff, width: 8, alpha: beamAlpha * 0.24 });
      glow.zIndex = zIndex;
      this.entityContainer.addChild(glow);

      const beam = this.acquireGraphics();
      drawPath(beam);
      beam.stroke({ color: 0x63f4ff, width: 3, alpha: beamAlpha });
      beam.zIndex = zIndex + 0.1;
      this.entityContainer.addChild(beam);

      const core = this.acquireGraphics();
      drawPath(core);
      core.stroke({ color: 0xffffff, width: 1, alpha: beamAlpha });
      core.zIndex = zIndex + 0.2;
      this.entityContainer.addChild(core);
    };

    const renderDepthEntity = (
      entity: GameState["entities"][number],
      forceDead: boolean = false,
    ): void => {
      if (!("gridX" in entity) || !("gridY" in entity)) return;

      const tileIndex = entity.gridX + entity.gridY * state.mapWidth;
      const shouldRenderEntity = usingShadowFov
        ? enhancedVision
          ? explored.has(tileIndex)
          : visible.has(tileIndex)
        : true;
      if (!shouldRenderEntity) return;

      if (car?.seats.includes(entity.id)) return;
      const { screenX, screenY, sortY } = getEntityScreenPosition(entity);
      if (entity.kind === EntityKind.VEHICLE) {
        if (!this.salvageSheet) return;
        const speed = Math.hypot(entity.velocityX, entity.velocityY);
        const angle = entity.facingAngle;
        const afloat =
          state.tiles.getTile(entity.gridX, entity.gridY) ===
          TileType.WATER_SHALLOW;
        const shadow = this.acquireSprite(this.salvageFrame(192, 0, 64, 64));
        shadow.anchor.set(0.5);
        shadow.position.set(screenX + 7, screenY + 8);
        shadow.rotation = angle;
        shadow.alpha = 0.42;
        shadow.zIndex = sortY + 10;
        this.entityContainer.addChild(shadow);
        if (afloat && speed > 30 && !this.reduceMotion) {
          const wake = this.acquireSprite(this.salvageFrame(0, 240, 64, 32));
          wake.anchor.set(0.5);
          wake.rotation = Math.atan2(entity.velocityY, entity.velocityX);
          wake.position.set(
            screenX - (entity.velocityX * 36) / speed,
            screenY - (entity.velocityY * 36) / speed,
          );
          wake.alpha = 0.7 + 0.15 * Math.sin(nowMs / 95);
          wake.zIndex = sortY + 9;
          this.entityContainer.addChild(wake);
        }
        const body = this.acquireSprite(
          this.salvageFrame(
            taurusFrameX(!!entity.condition, entity.braking, speed),
            0,
            64,
            64,
          ),
        );
        const lift = entity.condition
          ? 4 + (this.reduceMotion ? 0 : Math.round(Math.sin(nowMs / 310)))
          : 0;
        body.anchor.set(0.5);
        body.position.set(screenX, screenY - lift);
        body.rotation = angle;
        body.zIndex = sortY + 12;
        if (entity.condition)
          this.addGlow(
            this.entityContainer,
            "rgba(82, 246, 239, 0.32)",
            screenX,
            screenY + 4,
            sortY + 11,
            0.75,
          );
        this.entityContainer.addChild(body);
        return;
      }
      const baselineY =
        entity.kind === EntityKind.BULLET
          ? screenY
          : screenY + CELL_CONFIG.h / 2;
      let frame: RenderFrame | null = null;
      let facing: FacingDirection | null = null;
      let mirrored = false;
      const isTriCorne =
        entity.kind === EntityKind.MONSTER &&
        entity.type === MonsterType.TRI_CORNE;

      if (entity.kind === EntityKind.MONSTER && "type" in entity) {
        const pose = this.isEntityMoving(entity)
          ? WALK_CYCLE[this.getWalkFrameIndex(nowMs, 4, 130)]
          : 0;
        frame = this.resolveFrameForKey(
          monsterSpriteKey(entity.type, pose, entity.social?.defId),
        );
        mirrored =
          monsterFacesSideways(entity.type) &&
          Math.cos(entity.facingAngle ?? 0) < -0.01;
      } else if (entity.kind === EntityKind.PLAYER) {
        const dead = forceDead || entity.hp <= 0;
        const moving = this.isEntityMoving(entity);
        facing = this.getEntityDirection(entity);
        frame = this.resolveFrameForKey(
          playerFrameKey(moving, facing, dead, 41),
        );
      } else if (
        (entity.kind === EntityKind.ITEM ||
          entity.kind === EntityKind.EXPLOSIVE) &&
        "type" in entity
      ) {
        if (
          entity.kind === EntityKind.EXPLOSIVE &&
          entity.type === ItemType.LAND_MINE &&
          "armed" in entity &&
          entity.armed
        ) {
          frame = this.resolveFrameForKey("land_mine_active");
        } else {
          frame = this.resolveFrameForKey(
            entity.kind === EntityKind.ITEM
              ? itemSpriteKey(entity.type, entity.rarity)
              : entity.type,
          );
        }
      } else if (entity.kind === EntityKind.BULLET) {
        const projectile = entity as {
          projectileType?: "bullet" | "laser";
          trailPoints?: BeamPoint[];
          thrownItem?: ItemType;
          worldX: number;
          worldY: number;
        };
        if (projectile.projectileType === "laser") {
          renderLaserPath(
            [
              ...(projectile.trailPoints ?? []),
              { x: projectile.worldX, y: projectile.worldY },
            ],
            1,
            sortY + 14,
          );
          return;
        }
        const thrown = projectile.thrownItem;
        frame = this.resolveFrameForKey(thrown ?? "bullet");
      }

      if (!frame) return;

      const zIndex = sortY + frame.depthOffset;
      const sprite = this.createSpriteFromFrame(frame, screenX, baselineY);
      if (!sprite) return;
      sprite.zIndex = zIndex;

      if (entity.kind === EntityKind.BULLET && "facingAngle" in entity) {
        sprite.rotation = (entity as any).facingAngle;
      } else if (
        entity.kind === EntityKind.MONSTER &&
        (entity as any).type === MonsterType.CYBERCOP
      ) {
        sprite.alpha = 0.22;
      } else if (isAsleep(entity)) {
        // Lie down: tip the standing sprite over, centred on the same cell.
        sprite.rotation = -Math.PI / 2;
        sprite.x += SLEEPER_HEIGHT / 2;
        sprite.y -= CELL_CONFIG.h / 2;
      }

      if (mirrored) sprite.scale.x *= -1;
      if (frame.castsShadow && sprite.rotation === 0)
        this.castShadow(
          sprite.texture,
          screenX,
          baselineY - 1,
          sprite.alpha,
          sprite.scale.x,
        );
      if (isTriCorne) {
        if (this.isEntityMoving(entity)) {
          const runner =
            entity.kind === EntityKind.MONSTER &&
            (!entity.peaceful || entity.triCorne?.flight !== undefined);
          const phase = entity.id.charCodeAt(entity.id.length - 1) * 23;
          sprite.y -=
            this.getWalkFrameIndex(nowMs, 2, runner ? 110 : 180, phase) * 2;
        }
      }

      const hasHitFlash = effects.some(
        (e) => e.type === "hit_flash" && e.entityId === entity.id,
      );
      if (hasHitFlash) {
        sprite.tint = 0xff3333;
      }

      if (
        entity.kind === EntityKind.PLAYER &&
        entity.id === player.id &&
        !forceDead
      ) {
        const frontY = entity.gridY + 1;
        const frontIndex =
          entity.gridX + wrapValue(frontY, state.mapHeight) * state.mapWidth;
        const frontWall = tileAtWindow(entity.gridX, frontY) === TileType.WALL;
        const wallOverlapsPlayer =
          (entity.worldY % CELL_CONFIG.h) + CELL_CONFIG.h / 2 + WALL_RISE_PX >
          CELL_CONFIG.h;
        if (
          frontWall &&
          wallOverlapsPlayer &&
          (!usingShadowFov || explored.has(frontIndex))
        ) {
          // Let the player track their character behind the cutaway wall.
          // Keep the normal depth-sorted sprite so unobstructed pixels stay solid.
          const silhouette = this.createSpriteFromFrame(
            frame,
            screenX,
            baselineY,
          );
          if (silhouette) {
            silhouette.alpha = 0.56;
            silhouette.tint = 0xbfe4dd;
            silhouette.zIndex = sortY + CELL_CONFIG.h * 2;
            this.entityContainer.addChild(silhouette);
          }
        }
      }

      this.entityContainer.addChild(sprite);
      if (entity.kind === EntityKind.PLAYER && entity.hp > 0 && !forceDead) {
        for (const layer of wornEquipmentLayers(entity)) {
          const worn = this.resolveFrameForKey(layer.key);
          if (!worn) continue;
          worn.renderWidth = layer.width;
          worn.renderHeight = layer.height;
          const wornSprite = this.createSpriteFromFrame(
            worn,
            screenX,
            sprite.y - layer.bottom,
          );
          if (!wornSprite) continue;
          wornSprite.zIndex = zIndex;
          wornSprite.tint = sprite.tint;
          this.entityContainer.addChild(wornSprite);
        }
      }
    };

    for (const entity of entities) {
      if (entity.kind !== EntityKind.PLAYER || entity.id !== player.id) {
        renderDepthEntity(entity);
      }
    }

    // Render effects into the same depth pass so tall walls can occlude them.
    for (const effect of effects) {
      const screenX =
        offsetX + this.wrapImage(effect.worldX, camCenterX, worldW, wraps);
      const screenY =
        offsetY + this.wrapImage(effect.worldY, camCenterY, worldH, wraps);
      const sortY = this.wrapImage(effect.worldY, camCenterY, worldH, wraps);

      if (effect.type === "water_splash") {
        const progress = effect.ageTicks / effect.durationTicks;
        const splash = this.acquireGraphics();
        for (let i = 0; i < 7; i++) {
          const angle = (i * Math.PI * 2) / 7;
          const radius = 4 + progress * 10;
          splash.rect(
            Math.round(screenX + Math.cos(angle) * radius),
            Math.round(
              screenY +
                Math.sin(angle) * radius -
                Math.sin(progress * Math.PI) * 9,
            ),
            2,
            3,
          );
        }
        splash.fill({ color: 0x91efed, alpha: 1 - progress });
        splash.zIndex = sortY + 17;
        this.entityContainer.addChild(splash);
        const actor = state.entityManager.getById(effect.entityId ?? "");
        const canFrame = this.resolveFrameForKey(ItemType.WATERING_CAN);
        if (actor && canFrame) {
          const actorX = this.wrapImage(
            actor.worldX,
            camCenterX,
            worldW,
            wraps,
          );
          const actorY = this.wrapImage(
            actor.worldY,
            camCenterY,
            worldH,
            wraps,
          );
          const facing = screenX >= offsetX + actorX ? 1 : -1;
          const can = this.createSpriteFromFrame(
            canFrame,
            offsetX + actorX + facing * 12,
            offsetY + actorY + 8,
          );
          if (can) {
            can.scale.set(-facing * 0.6, 0.6);
            can.rotation = facing * Math.sin(progress * Math.PI) * 0.55;
            can.zIndex = actorY + 10;
            this.entityContainer.addChild(can);
          }
        }
      } else if (effect.type === "laser_beam") {
        renderLaserPath(
          effect.beamPoints ?? [],
          Math.max(0, 1 - effect.ageTicks / effect.durationTicks),
          sortY + 14,
        );
      } else if (effect.type === "explosion") {
        const frameIndex = Math.min(
          EXPLOSION_FRAME_COUNT - 1,
          Math.floor(
            (effect.ageTicks / effect.durationTicks) * EXPLOSION_FRAME_COUNT,
          ),
        );
        const frame = this.resolveFrameForKey(`explosion_${frameIndex + 1}`);
        if (!frame) continue;
        const sprite = this.createSpriteFromFrame(frame, screenX, screenY);
        if (sprite) {
          sprite.zIndex = sortY + frame.depthOffset;
          this.entityContainer.addChild(sprite);
        }
      } else if (effect.type === "spark") {
        const frame = this.resolveFrameForKey("bullet");
        if (!frame) continue;
        const sprite = this.createSpriteFromFrame(frame, screenX, screenY);
        if (sprite) {
          sprite.scale.set(0.5);
          sprite.alpha = 1 - effect.ageTicks / effect.durationTicks;
          sprite.zIndex = sortY + 12;
          this.entityContainer.addChild(sprite);
        }
      }
    }

    // Matter Manipulator overlay: hover highlight (in-range only) + mining
    // lightning. Client-only; drawn above tiles/entities.
    if (this.mmOverlay?.active) {
      const tileTopLeftScreen = (tx: number, ty: number) => {
        const cx = tx * CELL_CONFIG.w + CELL_CONFIG.w / 2;
        const cy = ty * CELL_CONFIG.h + CELL_CONFIG.h / 2;
        return {
          sx:
            offsetX +
            this.wrapImage(cx, camCenterX, worldW, wraps) -
            CELL_CONFIG.w / 2,
          sy:
            offsetY +
            this.wrapImage(cy, camCenterY, worldH, wraps) -
            CELL_CONFIG.h / 2,
        };
      };

      if (
        this.mmOverlay.hasCursorTile &&
        this.mmOverlay.inRange &&
        !this.mmOverlay.preview
      ) {
        const { sx, sy } = tileTopLeftScreen(
          this.mmOverlay.cursorTileX,
          this.mmOverlay.cursorTileY,
        );
        const pulse = 0.22 + 0.14 * Math.sin(nowMs / 150);
        const hi = this.acquireGraphics();
        hi.rect(sx, sy, CELL_CONFIG.w, CELL_CONFIG.h)
          .fill({ color: 0x00e7ee, alpha: pulse })
          .stroke({ color: 0x9ffcff, width: 2, alpha: 0.9 });
        hi.zIndex = 1_000_000;
        this.entityContainer.addChild(hi);
      }

      for (const zap of this.mmOverlay.zapTiles) {
        const { sx, sy } = tileTopLeftScreen(zap.tileX, zap.tileY);
        const bolt = this.buildLightning(sx, sy, nowMs);
        bolt.zIndex = 1_000_001;
        this.entityContainer.addChild(bolt);
      }
    }
    if (this.mmOverlay?.preview) {
      this.renderBuildingPreview(this.mmOverlay.preview, buildingView);
    }

    const playerMoving = this.isEntityMoving(player);
    if (playerMoving) {
      this.playerFacing = this.getEntityDirection(player);
    }
    renderDepthEntity(player, isDead);

    const anchoredCallouts: AnchoredWorldCallout[] = [];
    for (const callout of callouts) {
      const speakerId = callout.callout.speakerId;
      const speaker = speakerId
        ? state.entityManager.getById(speakerId)
        : undefined;
      let anchorX: number;
      let anchorY: number;
      let gridX: number;
      let gridY: number;

      if (speaker) {
        const position = getEntityScreenPosition(speaker);
        anchorX = position.screenX;
        anchorY = position.screenY - CELL_CONFIG.h / 2;
        gridX = speaker.gridX;
        gridY = speaker.gridY;
      } else {
        const anchorWorldX = this.wrapImage(
          callout.callout.worldX,
          camCenterX,
          worldW,
          wraps,
        );
        const anchorWorldY = this.wrapImage(
          callout.callout.worldY,
          camCenterY,
          worldH,
          wraps,
        );
        anchorX = offsetX + anchorWorldX;
        anchorY = offsetY + anchorWorldY - CELL_CONFIG.h / 2;
        gridX = Math.floor(callout.callout.worldX / CELL_CONFIG.w);
        gridY = Math.floor(callout.callout.worldY / CELL_CONFIG.h);
      }

      if (wraps) {
        gridX = wrapValue(gridX, state.mapWidth);
        gridY = wrapValue(gridY, state.mapHeight);
      }
      if (
        gridX < 0 ||
        gridY < 0 ||
        gridX >= state.mapWidth ||
        gridY >= state.mapHeight
      ) {
        continue;
      }
      const tileIndex = gridX + gridY * state.mapWidth;
      const visibleToPlayer = usingShadowFov
        ? enhancedVision
          ? explored.has(tileIndex)
          : visible.has(tileIndex)
        : true;
      if (!visibleToPlayer) continue;

      anchoredCallouts.push({ ...callout, anchorX, anchorY });
    }
    this.worldCalloutLayer.render(anchoredCallouts, viewW, viewH, this.scale);
    this.lastRenderedPlayerHp = player.hp;

    this.ambientLight?.render(this.pixi, state, {
      left: camLeft,
      top: camTop,
      width: viewW,
      height: viewH,
    });

    this.shadows.render(this.pixi, viewW, viewH, offsetX, offsetY);

    // The scene graph is now current for this frame — draw it. Application's
    // ticker used to do this on its own RAF; doing it here means exactly one
    // draw per game frame, of a fully updated scene.
    this.pixi.render(this.stage);
  }

  /** Render a centered preview of the flight scene for a save slot. */
  public async captureFlightSnapshot(
    session: FlightSession,
  ): Promise<string | null> {
    if (!this.ready) return null;
    const width = this.pixi.screen.width;
    const height = this.pixi.screen.height;
    const size = Math.min(width, height, 320);
    try {
      const canvas = this.pixi.extract.canvas({
        target: session.view.stage,
        frame: new Rectangle(
          (width - size) / 2,
          (height - size) / 2,
          size,
          size,
        ),
      });
      return this.canvasToPreviewDataUrl(canvas as HTMLCanvasElement);
    } catch {
      return null;
    }
  }

  /** Render the flight view through the existing WebGL context. */
  public renderFlight(session: FlightSession, alpha: number): void {
    if (!this.ready) return;
    session.render(this.pixi.screen.width, this.pixi.screen.height, alpha);
    this.pixi.render(session.view.stage);
  }

  /**
   * Draw player-placed buildings. Candidates come from the visual-bounds index
   * (so a tall roof whose base is off-screen still draws), wrapped copies are
   * shifted onto the camera's side of the seam, and only atlas panels whose
   * rows reach the viewport are emitted as pooled sprites. Each building sorts
   * at its base line, and fades while it hides the local player or an actor
   * the player can currently see (never for hidden actors, so fading cannot
   * leak positions through FOV).
   */
  private renderPlacedBuildings(
    state: GameState,
    view: BuildingViewWindow,
    nowMs: number,
    seated: readonly string[] | undefined,
  ): void {
    this.buildingIndex.sync(
      state.worldPlane,
      state.mapWidth,
      state.mapHeight,
      buildingArt,
      buildingCells,
    );
    const instances = this.buildingIndex.query(
      view.left,
      view.top,
      view.width,
      view.height,
      view.worldW,
      view.worldH,
      view.wraps,
      this.buildingInstances,
    );
    if (instances.length === 0) {
      this.buildingFade.clear();
      this.lastBuildingFadeMs = nowMs;
      return;
    }

    const usingShadowFov = state.options.fov;
    const { explored, visible, enhancedVision } = state;
    const canSee = (index: number): boolean =>
      !usingShadowFov ||
      (enhancedVision ? explored.has(index) : visible.has(index));

    // Actors whose silhouettes a building may hide. Only those the player can
    // see right now qualify; the local player always does.
    const actors: OcclusionActor[] = [];
    for (const entity of state.entities) {
      const local = entity.id === state.player.id;
      if (
        entity.kind !== EntityKind.PLAYER &&
        entity.kind !== EntityKind.MONSTER &&
        entity.kind !== EntityKind.VEHICLE
      ) {
        continue;
      }
      if (seated?.includes(entity.id)) continue;
      if (!local && !canSee(entity.gridX + entity.gridY * state.mapWidth)) {
        continue;
      }
      const vehicle = entity.kind === EntityKind.VEHICLE;
      actors.push({
        x: this.wrapImage(entity.worldX, view.centerX, view.worldW, view.wraps),
        feetY:
          this.wrapImage(entity.worldY, view.centerY, view.worldH, view.wraps) +
          CELL_CONFIG.h / 2,
        halfWidth: vehicle ? 32 : 12,
        height: vehicle ? 56 : 40,
      });
    }
    if (
      !state.entities.includes(state.player) &&
      !seated?.includes(state.player.id)
    ) {
      actors.push({
        x: this.wrapImage(
          state.player.worldX,
          view.centerX,
          view.worldW,
          view.wraps,
        ),
        feetY:
          this.wrapImage(
            state.player.worldY,
            view.centerY,
            view.worldH,
            view.wraps,
          ) +
          CELL_CONFIG.h / 2,
        halfWidth: 12,
        height: 40,
      });
    }

    // Resolve occlusion per placement id (any wrapped copy counts), then ease.
    const occluded = new Set<string>();
    const drawn = new Set<string>();
    for (const { entry, shiftX, shiftY } of instances) {
      drawn.add(entry.placement.id);
      const left = entry.left + shiftX;
      const right = entry.right + shiftX;
      const top = entry.top + shiftY;
      const depth = entry.depthY + shiftY;
      if (
        actors.some((actor) =>
          buildingOccludesActor(left, top, right, depth, actor),
        )
      ) {
        occluded.add(entry.placement.id);
      }
    }
    const dt =
      this.lastBuildingFadeMs === undefined
        ? 0
        : Math.max(0, nowMs - this.lastBuildingFadeMs);
    this.lastBuildingFadeMs = nowMs;
    const ease = this.reduceMotion ? 1 : 1 - Math.exp(-dt / BUILDING_FADE_MS);
    for (const id of drawn) {
      const target = occluded.has(id) ? BUILDING_OCCLUSION_ALPHA : 1;
      const current = this.buildingFade.get(id) ?? 1;
      const next = current + (target - current) * ease;
      if (Math.abs(next - 1) < 0.01 && target === 1) {
        this.buildingFade.delete(id);
      } else {
        this.buildingFade.set(id, next);
      }
    }
    for (const id of this.buildingFade.keys()) {
      if (!drawn.has(id)) this.buildingFade.delete(id);
    }

    const viewBottom = view.top + view.height;
    for (const { entry, shiftX, shiftY } of instances) {
      let revealed = !usingShadowFov;
      let lit = !usingShadowFov;
      if (usingShadowFov) {
        const cells =
          entry.cellIndices.length > 0
            ? entry.cellIndices
            : [entry.placement.x + entry.placement.y * state.mapWidth];
        for (const index of cells) {
          if (explored.has(index)) revealed = true;
          if (canSee(index)) lit = true;
          if (revealed && lit) break;
        }
      }
      if (!revealed) continue;

      const alpha =
        (lit ? 1 : REMEMBERED_ALPHA) *
        (this.buildingFade.get(entry.placement.id) ?? 1);
      const imageTop = entry.top + shiftY;
      const screenLeft = view.offsetX + entry.left + shiftX;
      const screenTop = view.offsetY + imageTop;
      const zIndex = entry.depthY + shiftY + entry.tieBreak;
      const base = view.offsetY + entry.depthY + shiftY;
      this.castBuildingShadow(entry.art, screenLeft, base, alpha);
      if (!this.constructionSheet) {
        const placeholder = this.acquireGraphics();
        placeholder
          .rect(screenLeft, screenTop, entry.art.width, entry.art.height)
          .fill({ color: 0xd9895b, alpha: 0.85 });
        placeholder.alpha = alpha;
        placeholder.zIndex = zIndex;
        this.entityContainer.addChild(placeholder);
        continue;
      }
      for (const panel of visibleBuildingPanels(
        entry.art,
        imageTop,
        view.top,
        viewBottom,
      )) {
        const texture = this.constructionFrame(
          panel.x,
          panel.y,
          panel.w,
          panel.h,
        );
        if (!texture) continue;
        const sprite = this.acquireSprite(texture);
        sprite.position.set(screenLeft, screenTop + panel.top);
        if (alpha !== 1) sprite.alpha = alpha;
        sprite.zIndex = zIndex;
        this.entityContainer.addChild(sprite);
      }
    }
  }

  /** Shade beside the lower storeys, one outline per panel. */
  private castBuildingShadow(
    art: BuildingArtLayout,
    left: number,
    base: number,
    alpha: number,
  ): void {
    for (let i = art.panels.length - 1; i >= 0; i--) {
      const panel = art.panels[i];
      const rise = art.height - panel.top - panel.h;
      if (rise >= BUILDING_SHADOW_HEIGHT) return;
      const texture = this.constructionFrame(
        panel.x,
        panel.y,
        panel.w,
        panel.h,
      );
      if (!texture) return;
      this.castShadow(
        texture,
        left + panel.w / 2 + rise * CAST_X,
        base + rise * CAST_Y,
        alpha,
      );
    }
  }

  /**
   * Shade the ground beside a city block. Its roof is drawn with the ground, so
   * only edges that face open cells get a strip. Mask bits are N, E, S, W.
   */
  private shadeBuildingEdges(
    mask: number,
    x: number,
    y: number,
    alpha: number,
  ): void {
    const { w, h } = CELL_CONFIG;
    const reach = BLOCK_SHADOW;
    const top = mask & 1 ? 0 : reach;
    const left = mask & 8 ? 0 : reach;
    const openEast = !(mask & 2);
    const openSouth = !(mask & 4);
    if (openEast) this.shadows.block(x + w, y + top, reach, h - top, alpha);
    if (openSouth) this.shadows.block(x + left, y + h, w - left, reach, alpha);
    if (openEast && openSouth)
      this.shadows.block(x + w, y + h, reach, reach, alpha);
  }

  /**
   * Construction placement preview: a translucent footprint grid above the
   * terrain (40% green for usable cells, 40% red plus hatching for blocked
   * ones) and a faint ghost of the building art. Wrap-aware at the seam.
   */
  private renderBuildingPreview(
    preview: BuildingPreview,
    view: BuildingViewWindow,
  ): void {
    const tileTopLeft = (tx: number, ty: number) => ({
      sx:
        view.offsetX +
        this.wrapImage(
          tx * CELL_CONFIG.w + CELL_CONFIG.w / 2,
          view.centerX,
          view.worldW,
          view.wraps,
        ) -
        CELL_CONFIG.w / 2,
      sy:
        view.offsetY +
        this.wrapImage(
          ty * CELL_CONFIG.h + CELL_CONFIG.h / 2,
          view.centerY,
          view.worldH,
          view.wraps,
        ) -
        CELL_CONFIG.h / 2,
    });
    const valid = preview.reason === undefined;
    const removing = this.mmOverlay?.dismantling;
    // A placement-wide failure (reach, materials) with no per-cell culprit
    // marks the whole footprint blocked so the reason is never invisible.
    const wholeBlocked =
      !valid && !preview.cells.some((cell) => cell.reason !== undefined);

    const grid = this.acquireGraphics();
    const hatch = this.acquireGraphics();
    let hatched = false;
    const w = CELL_CONFIG.w;
    const h = CELL_CONFIG.h;
    for (const cell of preview.cells) {
      const blocked = wholeBlocked || cell.reason !== undefined;
      const { sx, sy } = tileTopLeft(cell.x, cell.y);
      grid.rect(sx, sy, w, h).fill({
        color: blocked ? 0xff372e : removing ? 0xffba40 : 0x18eb62,
        alpha: 0.44,
      });
      grid
        .rect(sx + 0.5, sy + 0.5, w - 1, h - 1)
        .stroke({ color: blocked ? 0xffc2b8 : 0xc6f7d4, width: 1, alpha: 0.6 });
      if (!blocked) continue;
      hatched = true;
      for (let t = 8; t < w + h; t += 8) {
        hatch
          .moveTo(sx + Math.max(0, t - h), sy + Math.min(t, h))
          .lineTo(sx + Math.min(t, w), sy + Math.max(0, t - w));
      }
    }
    if (hatched) hatch.stroke({ color: 0xfff0ea, width: 1, alpha: 0.7 });
    // Keep every conflict legible even on an opaque obstacle or tall roof.
    grid.zIndex = 1_000_000;
    hatch.zIndex = 1_000_001;
    this.entityContainer.addChild(grid);
    this.entityContainer.addChild(hatch);
    if (removing) return;

    if (!this.constructionSheet) return;
    const art: BuildingArtLayout = buildingArt(
      preview.blueprint,
      preview.rotation,
    );
    const anchor = tileTopLeft(preview.x, preview.y);
    const screenLeft = anchor.sx + art.left;
    const screenTop = anchor.sy + art.bottom - art.height;
    for (const panel of visibleBuildingPanels(art, screenTop, 0, view.height)) {
      const texture = this.constructionFrame(
        panel.x,
        panel.y,
        panel.w,
        panel.h,
      );
      if (!texture) continue;
      const ghost = this.acquireSprite(texture);
      ghost.position.set(screenLeft, screenTop + panel.top);
      ghost.alpha = 0.35;
      ghost.tint = valid ? 0xd4ffe0 : 0xffb0a4;
      ghost.zIndex = 999_999;
      this.entityContainer.addChild(ghost);
    }
  }

  /**
   * A crackling electric bolt drawn across a tile — a few jagged polylines that
   * re-randomize each frame so the effect flickers like arcing electricity.
   */
  private buildLightning(sx: number, sy: number, nowMs: number): Graphics {
    const g = this.acquireGraphics();
    const w = CELL_CONFIG.w;
    const h = CELL_CONFIG.h;
    const cx = sx + w / 2;
    const cy = sy + h / 2;
    const boltCount = 3;
    const segments = 4;
    const jitter = 5;

    // Precompute the jagged points so the glow and core strokes trace the same
    // path (they'd diverge if we re-rolled the random jitter for each stroke).
    const bolts: { x: number; y: number }[][] = [];
    for (let b = 0; b < boltCount; b++) {
      const angle = (b / boltCount) * Math.PI * 2 + nowMs / 90;
      const startX = cx + Math.cos(angle) * (w / 2);
      const startY = cy + Math.sin(angle) * (h / 2);
      const endX = cx - Math.cos(angle) * (w / 2);
      const endY = cy - Math.sin(angle) * (h / 2);
      const pts = [{ x: startX, y: startY }];
      for (let s = 1; s < segments; s++) {
        const t = s / segments;
        pts.push({
          x: startX + (endX - startX) * t + (Math.random() - 0.5) * jitter * 2,
          y: startY + (endY - startY) * t + (Math.random() - 0.5) * jitter * 2,
        });
      }
      pts.push({ x: endX, y: endY });
      bolts.push(pts);
    }

    const tracePath = (): void => {
      for (const pts of bolts) {
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      }
    };

    // Wide translucent glow underlay, then a bright thin core.
    tracePath();
    g.stroke({ color: 0x00e7ee, width: 3, alpha: 0.5 });
    tracePath();
    g.stroke({ color: 0xd8ffff, width: 1.25, alpha: 0.95 });
    return g;
  }

  /**
   * Snap (or, when smoothing, leave) the windowed camera on the player. With
   * windowed rendering the camera follows the player every frame inside
   * `render()`, so this is only used on level transitions / new games to jump
   * the camera instantly rather than panning across the level. The `smooth`
   * flag is kept for call-site compatibility; smoothing happens in `render()`.
   */
  public centerOnPlayer(
    player: { gridX: number; gridY: number; worldX?: number; worldY?: number },
    smooth: boolean = true,
  ): void {
    const playerWorldX =
      typeof player.worldX === "number"
        ? player.worldX
        : player.gridX * CELL_CONFIG.w + CELL_CONFIG.w / 2;
    const playerWorldY =
      typeof player.worldY === "number"
        ? player.worldY
        : player.gridY * CELL_CONFIG.h + CELL_CONFIG.h / 2;

    this.cameraMode = "player";
    if (!smooth) {
      // Hard snap (level change / respawn) so the camera doesn't sweep.
      this.cameraWorldX = playerWorldX;
      this.cameraWorldY = playerWorldY;
    }
  }

  /**
   * Release transient display objects allocated for the previous frame.
   *
   * This is the single point at which pooled objects re-enter the pools, and
   * therefore the single point at which they are reset to Pixi's defaults.
   * Resetting on release rather than on acquisition lets `acquireSprite` and
   * `createSpriteFromFrame` treat a handed-out object as already default and
   * skip the writes that would be no-ops; that only holds while this stays the
   * only `spritePool`/`graphicsPool` push site.
   */
  private destroyFrameChildren(container: Container): void {
    const children = container.removeChildren();
    for (const child of children) {
      if (child instanceof Sprite) {
        child.scale.set(1);
        child.anchor.set(0, 0);
        child.rotation = 0;
        child.alpha = 1;
        child.tint = 0xffffff;
        child.zIndex = 0;
        this.spritePool.push(child);
        if (this.poolDiagnosticsEnabled) this.poolSpritesReturned += 1;
      } else if (child instanceof Graphics) {
        child.alpha = 1;
        child.zIndex = 0;
        this.graphicsPool.push(child);
        if (this.poolDiagnosticsEnabled) this.poolGraphicsReturned += 1;
      } else {
        child.destroy({ children: true, context: true });
        if (this.poolDiagnosticsEnabled) this.poolChildDestroys += 1;
      }
    }
  }

  /**
   * The world-pixel coordinate of the camera window's top-left corner, so the
   * mouse tracker can convert canvas pixels to world coordinates.
   */
  public getCameraTopLeft(): { x: number; y: number } {
    return { x: this.camLeftWorld, y: this.camTopWorld };
  }

  /**
   * Return the local player's current screen-space bounds for HUD layout.
   * Uses the same nearest wrapped image as entity rendering at a toroidal seam.
   */
  public getPlayerScreenRect(state: GameState): ScreenRect | null {
    if (!this.ready) return null;

    const canvasRect = this.canvas.getBoundingClientRect();
    if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;

    const { viewW, viewH } = this.getViewWorldSize();
    const wraps = state.levelKind === "outside";
    const worldW = state.mapWidth * CELL_CONFIG.w;
    const worldH = state.mapHeight * CELL_CONFIG.h;
    const playerX = wraps
      ? nearestWrappedImage(state.player.worldX, this.cameraWorldX, worldW)
      : state.player.worldX;
    const playerY = wraps
      ? nearestWrappedImage(state.player.worldY, this.cameraWorldY, worldH)
      : state.player.worldY;
    const centerX =
      canvasRect.left +
      ((playerX - this.camLeftWorld) / viewW) * canvasRect.width;
    const centerY =
      canvasRect.top +
      ((playerY - this.camTopWorld) / viewH) * canvasRect.height;
    const width = (CELL_CONFIG.w / viewW) * canvasRect.width;
    const height = (CELL_CONFIG.h / viewH) * canvasRect.height;

    return {
      left: centerX - width / 2,
      top: centerY - height / 2,
      right: centerX + width / 2,
      bottom: centerY + height / 2,
    };
  }
}
