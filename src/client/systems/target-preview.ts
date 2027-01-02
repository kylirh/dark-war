/**
 * Pure ground-play targeting preview decision engine.
 *
 * Produces one authoritative client-side preview from the player's actual
 * selection, Matter Manipulator state, wrapped world coordinates, and existing
 * simulation validation helpers. Never mutates game state, never alters command
 * authority, and never exposes unseen actors through fog of war.
 */

import { BLUEPRINTS, BuildingPlacement } from "../../engine/content/buildings";
import {
  isPlaceableItem,
  minedItemForTile,
} from "../../engine/content/block-defs";
import { WATERING_RANGE } from "../../engine/content/crop-defs";
import { ITEM_DEFS } from "../../engine/content/item-defs";
import {
  firingProfile,
  meleeProfile,
} from "../../engine/content/weapon-upgrades";
import { planeBelow } from "../../engine/core/area-regions";
import { tileIsPassable } from "../../engine/core/tile-source";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../../engine/core/world-semantics";
import { portalAt } from "../../engine/core/world-space";
import { seated } from "../../engine/entities/vehicle-entity";
import {
  BuildingPreview,
  dismantleProblem,
  previewBuilding,
  withinManipulatorReach,
} from "../../engine/systems/construction";
import { MELEE_ARC } from "../../engine/systems/simulation/constants";
import {
  getWaterTarget,
  inCropReach,
} from "../../engine/systems/simulation/farming";
import {
  findReadableMemorials,
  memorialYieldsToTile,
} from "../../engine/systems/simulation/memorials";
import { findReadableSign } from "../../engine/systems/simulation/signs";
import { normalizeAngle } from "../../engine/systems/simulation/sim-helpers";
import { canTalkTo } from "../../engine/systems/simulation/social";
import { protectRepairSite } from "../../engine/systems/vehicle-recovery";
import {
  CELL_CONFIG,
  Entity,
  EntityKind,
  FLOOR_MAX_DAMAGE,
  GameState,
  ItemType,
  Monster,
  Player,
  TileType,
  WeaponType,
} from "../../engine/types";
import { bresenhamLine } from "../../engine/utils/bresenham";
import { idxFor, inBoundsFor } from "../../engine/utils/helpers";
import { weaponTypeForItem } from "../../engine/utils/inventory";
import { findPath } from "../../engine/utils/pathfinding";
import { getStateDamageAtIndex } from "../../engine/utils/state-tiles";
import { wrapDelta, wrapValue } from "../../engine/utils/wrap";
import { findInteractionRoute } from "./click-interaction";
import { ManipulatorMode } from "./construction-tool";

export type TargetIntent =
  | "pistol"
  | "empty-move"
  | "empty-interact"
  | "pickaxe"
  | "watering"
  | "mm-mine"
  | "mm-build"
  | "mm-dismantle"
  | "use-item";

export type TargetStatus = "valid" | "blocked" | "empty" | "out-of-range";

export type TargetReticleShape =
  | "bullseye"
  | "move"
  | "interact"
  | "pickaxe"
  | "water"
  | "mine"
  | "build"
  | "dismantle";

export interface TargetTile {
  readonly x: number;
  readonly y: number;
}

export interface TargetWorldPoint {
  readonly x: number;
  readonly y: number;
}

export interface ViewportTransform {
  readonly canvasLeft: number;
  readonly canvasTop: number;
  readonly canvasCssWidth: number;
  readonly canvasCssHeight: number;
  readonly canvasBufferWidth: number;
  readonly canvasBufferHeight: number;
  readonly cameraLeft: number;
  readonly cameraTop: number;
  readonly zoom: number;
}

export interface TargetConstructionContext {
  readonly mode: ManipulatorMode;
  readonly blueprintKey?: string;
  readonly blueprintName?: string;
  readonly rotation?: number;
  /** Pre-validated preview for the hovered tile, when already computed. */
  readonly buildPreview?: BuildingPreview;
  readonly dismantlePreview?: BuildingPreview;
  readonly dismantlePlacement?: BuildingPlacement;
  readonly dismantleTile?: TargetTile;
}

export interface TargetPreviewInput {
  readonly state: GameState;
  readonly pointerWorld: TargetWorldPoint;
  readonly enabled: boolean;
  readonly matterManipulatorActive: boolean;
  readonly construction?: TargetConstructionContext;
  readonly shiftKey?: boolean;
}

export interface TargetPreview {
  readonly intent: TargetIntent;
  readonly shape: TargetReticleShape;
  readonly status: TargetStatus;
  /** Distinct non-color symbol for status so state never relies on hue alone. */
  readonly statusSymbol: string;
  /** Concise player-facing hint beside the reticle. */
  readonly label: string;
  /** CSS fallback cursor for the game canvas. */
  readonly cssCursor: string;
  readonly tile: TargetTile | null;
  readonly world: TargetWorldPoint;
  readonly action: string;
  readonly signature: string;
}

export const TARGET_STATUS_SYMBOLS: Readonly<Record<TargetStatus, string>> = {
  valid: "✓",
  blocked: "×",
  empty: "○",
  "out-of-range": "↗",
};

const VENDING_COST = 5;
const SHOTGUN_SHELL_COST = 4;
const CARDINAL_NEIGHBORS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

type Firearm =
  | WeaponType.PISTOL
  | WeaponType.SMG
  | WeaponType.SHOTGUN
  | WeaponType.LASER;

/** Convert a viewport client point to world pixels using the live camera and zoom. */
export function clientPointToWorld(
  clientX: number,
  clientY: number,
  view: ViewportTransform,
): TargetWorldPoint {
  const pixelScaleX =
    view.canvasCssWidth > 0 ? view.canvasBufferWidth / view.canvasCssWidth : 1;
  const pixelScaleY =
    view.canvasCssHeight > 0
      ? view.canvasBufferHeight / view.canvasCssHeight
      : 1;
  const canvasX = (clientX - view.canvasLeft) * pixelScaleX;
  const canvasY = (clientY - view.canvasTop) * pixelScaleY;
  const zoom = view.zoom > 0 ? view.zoom : 1;
  return {
    x: view.cameraLeft + canvasX / zoom,
    y: view.cameraTop + canvasY / zoom,
  };
}

/** Resolve world pixels to a tile, wrapping across seams on toroidal planes. */
export function worldPointToTile(
  state: GameState,
  worldX: number,
  worldY: number,
): TargetTile | null {
  if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) return null;
  let x = Math.floor(worldX / CELL_CONFIG.w);
  let y = Math.floor(worldY / CELL_CONFIG.h);
  if (state.levelKind === "outside") {
    x = wrapValue(x, state.mapWidth);
    y = wrapValue(y, state.mapHeight);
  }
  if (!inBoundsFor(x, y, state.mapWidth, state.mapHeight)) return null;
  return { x, y };
}

/** Compute the single live targeting preview decision for ground play. */
export function computeTargetPreview(
  input: TargetPreviewInput,
): TargetPreview | null {
  const { state, pointerWorld, enabled, matterManipulatorActive } = input;
  if (!enabled) return null;

  const player = state.player;
  if (
    !player ||
    player.hp <= 0 ||
    player.resting ||
    (player.fallDistance ?? 0) > 0 ||
    seated(state, player.id)
  ) {
    return null;
  }

  const tile = worldPointToTile(state, pointerWorld.x, pointerWorld.y);
  if (!tile) return null;

  const wraps = state.levelKind === "outside";
  const worldW = state.mapWidth * CELL_CONFIG.w;
  const worldH = state.mapHeight * CELL_CONFIG.h;
  const dxPx = wraps
    ? wrapDelta(player.worldX, pointerWorld.x, worldW)
    : pointerWorld.x - player.worldX;
  const dyPx = wraps
    ? wrapDelta(player.worldY, pointerWorld.y, worldH)
    : pointerWorld.y - player.worldY;
  const distPx = Math.hypot(dxPx, dyPx);
  const aimAngle = Math.atan2(dyPx, dxPx);
  const dxTile = wraps
    ? wrapDelta(player.gridX, tile.x, state.mapWidth)
    : tile.x - player.gridX;
  const dyTile = wraps
    ? wrapDelta(player.gridY, tile.y, state.mapHeight)
    : tile.y - player.gridY;

  if (matterManipulatorActive && player.hasMatterManipulator) {
    const mode = input.construction?.mode ?? "mine";
    if (mode === "build") {
      return evaluateManipulatorBuild(
        state,
        player,
        tile,
        pointerWorld,
        input.construction,
      );
    }
    if (mode === "dismantle") {
      return evaluateManipulatorDismantle(
        state,
        player,
        tile,
        pointerWorld,
        input.construction,
      );
    }
    if (input.shiftKey) {
      return evaluateManipulatorPlace(state, player, tile, pointerWorld);
    }
    return evaluateManipulatorMine(state, player, tile, pointerWorld);
  }

  const slot = player.inventorySlots[player.selectedBarSlot] ?? null;
  const selectedItem = slot?.type ?? null;
  const rarity = slot?.rarity ?? "common";

  if (selectedItem === null) {
    return evaluateEmptyHand(state, player, tile, pointerWorld, dxTile, dyTile);
  }

  if (selectedItem === ItemType.WATERING_CAN) {
    return evaluateWateringCan(
      state,
      player,
      tile,
      pointerWorld,
      dxTile,
      dyTile,
    );
  }

  if (selectedItem === ItemType.PICKAXE) {
    return evaluatePickaxe(
      state,
      player,
      tile,
      pointerWorld,
      dxTile,
      dyTile,
      aimAngle,
    );
  }

  const weapon = weaponTypeForItem(selectedItem);
  if (isFirearm(weapon)) {
    return evaluateFirearm(
      state,
      player,
      tile,
      pointerWorld,
      weapon,
      rarity,
      dxPx,
      dyPx,
      distPx,
    );
  }

  return evaluateOtherItem(
    state,
    player,
    selectedItem,
    rarity,
    tile,
    pointerWorld,
    dxTile,
    dyTile,
    distPx,
    aimAngle,
  );
}

function makePreview(
  intent: TargetIntent,
  shape: TargetReticleShape,
  status: TargetStatus,
  label: string,
  cssCursor: string,
  tile: TargetTile | null,
  world: TargetWorldPoint,
  action: string,
): TargetPreview {
  const statusSymbol = TARGET_STATUS_SYMBOLS[status];
  const tileKey = tile ? `${tile.x},${tile.y}` : "none";
  const parts = [intent, shape, status, label, cssCursor, tileKey, action];
  return {
    intent,
    shape,
    status,
    statusSymbol,
    label,
    cssCursor,
    tile,
    world,
    action,
    signature: parts.join("|"),
  };
}

function isFirearm(weapon: WeaponType): weapon is Firearm {
  return (
    weapon === WeaponType.PISTOL ||
    weapon === WeaponType.SMG ||
    weapon === WeaponType.SHOTGUN ||
    weapon === WeaponType.LASER
  );
}

function isTileVisible(
  state: GameState,
  player: Player,
  index: number,
): boolean {
  if (!state.options.fov) return true;
  const visible = state.visibilityByPlayer?.get(player.id) ?? state.visible;
  return visible.has(index);
}

function isTileExplored(state: GameState, index: number): boolean {
  if (!state.options.fov) return true;
  return state.explored.has(index);
}

function visibleEntitiesForPreview(state: GameState, player: Player): Entity[] {
  if (!state.options.fov) return state.entities;
  return state.entities.filter(
    (entity) =>
      entity.id === player.id ||
      isTileVisible(
        state,
        player,
        idxFor(entity.gridX, entity.gridY, state.mapWidth),
      ),
  );
}

function isWaterGround(ground: GroundType): boolean {
  return (
    ground === GroundType.WATER_SHALLOW ||
    ground === GroundType.WATER_DEEP ||
    ground === GroundType.WATER_RIVER
  );
}

function hasClearShotLine(
  state: GameState,
  player: Player,
  dxPx: number,
  dyPx: number,
): boolean {
  const wraps = state.levelKind === "outside";
  const startX = player.gridX;
  const startY = player.gridY;
  const endX = Math.floor((player.worldX + dxPx) / CELL_CONFIG.w);
  const endY = Math.floor((player.worldY + dyPx) / CELL_CONFIG.h);

  return bresenhamLine(startX, startY, endX, endY, (x, y) => {
    if ((x === startX && y === startY) || (x === endX && y === endY)) {
      return true;
    }
    const cx = wraps ? wrapValue(x, state.mapWidth) : x;
    const cy = wraps ? wrapValue(y, state.mapHeight) : y;
    if (!state.tiles.inBounds(cx, cy)) return false;
    return !state.tiles.opaque(cx, cy);
  });
}

function findVisibleMeleeTarget(
  state: GameState,
  player: Player,
  aimAngle: number,
  reach: number,
): Monster | null {
  const wraps = state.levelKind === "outside";
  const worldW = state.mapWidth * CELL_CONFIG.w;
  const worldH = state.mapHeight * CELL_CONFIG.h;

  let best: Monster | null = null;
  let bestDistance = Infinity;

  for (const entity of state.entities) {
    if (entity.kind !== EntityKind.MONSTER) continue;
    const monster = entity as Monster;
    if (monster.hp <= 0) continue;
    const index = idxFor(monster.gridX, monster.gridY, state.mapWidth);
    if (!isTileVisible(state, player, index)) continue;

    const dx = wraps
      ? wrapDelta(player.worldX, monster.worldX, worldW)
      : monster.worldX - player.worldX;
    const dy = wraps
      ? wrapDelta(player.worldY, monster.worldY, worldH)
      : monster.worldY - player.worldY;
    const distance = Math.hypot(dx, dy);
    if (distance > reach) continue;

    if (
      reach > CELL_CONFIG.w * 1.5 &&
      !hasClearShotLine(state, player, dx, dy)
    ) {
      continue;
    }

    const angleTo = Math.atan2(dy, dx);
    const delta = Math.abs(normalizeAngle(angleTo - aimAngle));
    if (delta > MELEE_ARC / 2) continue;

    if (distance < bestDistance) {
      bestDistance = distance;
      best = monster;
    }
  }

  return best;
}

function evaluateFirearm(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
  weapon: Firearm,
  rarity: "common" | "epic" | "legendary",
  dxPx: number,
  dyPx: number,
  distPx: number,
): TargetPreview {
  if (weapon === WeaponType.LASER) {
    if (player.laserCharge <= 0) {
      return makePreview(
        "pistol",
        "bullseye",
        "empty",
        "No charge",
        "no-drop",
        tile,
        world,
        "empty-ammo",
      );
    }
  } else if (weapon === WeaponType.SHOTGUN) {
    if (player.ammo < SHOTGUN_SHELL_COST) {
      return makePreview(
        "pistol",
        "bullseye",
        "empty",
        "No shells",
        "no-drop",
        tile,
        world,
        "empty-ammo",
      );
    }
  } else if (player.ammo <= 0) {
    return makePreview(
      "pistol",
      "bullseye",
      "empty",
      "No ammo",
      "no-drop",
      tile,
      world,
      "empty-ammo",
    );
  }

  const profile = firingProfile(weapon, rarity);
  if (distPx > profile.range) {
    return makePreview(
      "pistol",
      "bullseye",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  if (!hasClearShotLine(state, player, dxPx, dyPx)) {
    return makePreview(
      "pistol",
      "bullseye",
      "blocked",
      "Blocked",
      "not-allowed",
      tile,
      world,
      "blocked-shot",
    );
  }

  return makePreview(
    "pistol",
    "bullseye",
    "valid",
    "Fire",
    "crosshair",
    tile,
    world,
    "fire",
  );
}

function evaluateWateringCan(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
  dxTile: number,
  dyTile: number,
): TargetPreview {
  const index = idxFor(tile.x, tile.y, state.mapWidth);
  const explored = isTileExplored(state, index);

  if (!explored) {
    const outOfRange =
      dxTile * dxTile + dyTile * dyTile > WATERING_RANGE * WATERING_RANGE;
    return makePreview(
      "watering",
      "water",
      outOfRange ? "out-of-range" : "blocked",
      outOfRange ? "Out of range" : "Unexplored",
      "not-allowed",
      tile,
      world,
      outOfRange ? "out-of-range" : "blocked",
    );
  }

  const target = getWaterTarget(state, player, tile.x, tile.y);
  if (target === "refill") {
    return makePreview(
      "watering",
      "water",
      "valid",
      "Refill",
      "copy",
      tile,
      world,
      "refill",
    );
  }
  if (target === "pour") {
    return makePreview(
      "watering",
      "water",
      "valid",
      "Water",
      "crosshair",
      tile,
      world,
      "pour",
    );
  }
  if (target === "empty") {
    return makePreview(
      "watering",
      "water",
      "empty",
      "Can empty",
      "no-drop",
      tile,
      world,
      "empty-can",
    );
  }

  const ground = state.worldPlane?.layers.ground[index] as
    | GroundType
    | undefined;
  if (ground !== undefined && isWaterGround(ground)) {
    return makePreview(
      "watering",
      "water",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "refill-out-of-range",
    );
  }

  if (dxTile * dxTile + dyTile * dyTile > WATERING_RANGE * WATERING_RANGE) {
    return makePreview(
      "watering",
      "water",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  const plot = state.worldPlane?.plots.get(index);
  if (!plot) {
    return makePreview(
      "watering",
      "water",
      "blocked",
      "No tilled plot",
      "not-allowed",
      tile,
      world,
      "no-plot",
    );
  }
  if (plot.crop?.stage === "dead") {
    return makePreview(
      "watering",
      "water",
      "blocked",
      "Dead crop",
      "not-allowed",
      tile,
      world,
      "dead-crop",
    );
  }

  return makePreview(
    "watering",
    "water",
    "blocked",
    "Blocked",
    "not-allowed",
    tile,
    world,
    "blocked",
  );
}

function evaluatePickaxe(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
  dxTile: number,
  dyTile: number,
  aimAngle: number,
): TargetPreview {
  const reach = meleeProfile(ItemType.PICKAXE, "common").reach;
  const meleeTarget = findVisibleMeleeTarget(state, player, aimAngle, reach);
  if (
    meleeTarget &&
    meleeTarget.gridX === tile.x &&
    meleeTarget.gridY === tile.y
  ) {
    return makePreview(
      "pickaxe",
      "pickaxe",
      "valid",
      "Strike",
      "crosshair",
      tile,
      world,
      "melee",
    );
  }

  const chebyshev = Math.max(Math.abs(dxTile), Math.abs(dyTile));
  if (chebyshev > 1) {
    return makePreview(
      "pickaxe",
      "pickaxe",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  const index = idxFor(tile.x, tile.y, state.mapWidth);
  const explored = isTileExplored(state, index);

  if (explored && state.worldPlane?.plots.get(index)?.crop) {
    if (inCropReach(state, player, tile.x, tile.y)) {
      return makePreview(
        "pickaxe",
        "pickaxe",
        "valid",
        "Clear crop",
        "crosshair",
        tile,
        world,
        "clear-crop",
      );
    }
    return makePreview(
      "pickaxe",
      "pickaxe",
      "blocked",
      "Blocked",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  if (chebyshev === 0) {
    return makePreview(
      "pickaxe",
      "pickaxe",
      "empty",
      "Nothing to dig",
      "default",
      tile,
      world,
      "empty",
    );
  }

  if (!explored) {
    return makePreview(
      "pickaxe",
      "pickaxe",
      "blocked",
      "Unexplored",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  const tileType = state.tiles.getTile(tile.x, tile.y);
  if (tileType === TileType.HOLOWALL) {
    return makePreview(
      "pickaxe",
      "pickaxe",
      "blocked",
      "Holowall",
      "not-allowed",
      tile,
      world,
      "holowall",
    );
  }

  if (tileType === TileType.WALL || tileType === TileType.FLOOR) {
    const isBorder =
      tile.x === 0 ||
      tile.y === 0 ||
      tile.x === state.mapWidth - 1 ||
      tile.y === state.mapHeight - 1;
    if (isBorder || state.worldPlane?.reservations.has(index)) {
      return makePreview(
        "pickaxe",
        "pickaxe",
        "blocked",
        "Blocked",
        "not-allowed",
        tile,
        world,
        "blocked",
      );
    }

    if (tileType === TileType.FLOOR) {
      const below = planeBelow({
        spaceId: state.worldSpaceId,
        planeId: state.worldPlaneId,
      });
      if (below === null) {
        return makePreview(
          "pickaxe",
          "pickaxe",
          "blocked",
          "Bedrock",
          "not-allowed",
          tile,
          world,
          "bedrock",
        );
      }
      const damage = getStateDamageAtIndex(state, index);
      if (
        damage + 1 >= FLOOR_MAX_DAMAGE &&
        protectRepairSite(state, tile.x, tile.y)
      ) {
        return makePreview(
          "pickaxe",
          "pickaxe",
          "blocked",
          "Protected",
          "not-allowed",
          tile,
          world,
          "protected",
        );
      }
      return makePreview(
        "pickaxe",
        "pickaxe",
        "valid",
        "Dig floor",
        "crosshair",
        tile,
        world,
        "dig-floor",
      );
    }

    return makePreview(
      "pickaxe",
      "pickaxe",
      "valid",
      "Chip wall",
      "crosshair",
      tile,
      world,
      "chip-wall",
    );
  }

  return makePreview(
    "pickaxe",
    "pickaxe",
    "empty",
    "Nothing to dig",
    "default",
    tile,
    world,
    "empty",
  );
}

function evaluateManipulatorMine(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
): TargetPreview {
  if (!withinManipulatorReach(state, player, tile.x, tile.y)) {
    return makePreview(
      "mm-mine",
      "mine",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  const index = idxFor(tile.x, tile.y, state.mapWidth);
  if (!isTileExplored(state, index)) {
    return makePreview(
      "mm-mine",
      "mine",
      "blocked",
      "Unexplored",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  if (state.worldPlane?.reservations.has(index)) {
    return makePreview(
      "mm-mine",
      "mine",
      "blocked",
      "Use Dismantle",
      "not-allowed",
      tile,
      world,
      "use-dismantle",
    );
  }

  if (state.worldPlane?.plots.get(index)?.crop) {
    return makePreview(
      "mm-mine",
      "mine",
      "valid",
      "Clear crop",
      "crosshair",
      tile,
      world,
      "clear-crop",
    );
  }

  const structure = state.worldPlane?.layers.structure[index] as
    | StructureType
    | undefined;
  if (
    structure === StructureType.WORKSHOP ||
    structure === StructureType.WORKSHOP_FOOTPRINT
  ) {
    return makePreview(
      "mm-mine",
      "mine",
      "blocked",
      "Permanent",
      "not-allowed",
      tile,
      world,
      "permanent",
    );
  }

  if (protectRepairSite(state, tile.x, tile.y)) {
    return makePreview(
      "mm-mine",
      "mine",
      "blocked",
      "Protected",
      "not-allowed",
      tile,
      world,
      "protected",
    );
  }

  const tileType = state.tiles.getTile(tile.x, tile.y);
  if (minedItemForTile(tileType) !== null) {
    return makePreview(
      "mm-mine",
      "mine",
      "valid",
      "Mine",
      "crosshair",
      tile,
      world,
      "mine",
    );
  }

  return makePreview(
    "mm-mine",
    "mine",
    "empty",
    "Nothing to mine",
    "default",
    tile,
    world,
    "empty",
  );
}

function evaluateManipulatorPlace(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
): TargetPreview {
  const selected = player.inventorySlots[player.selectedBarSlot]?.type ?? null;
  if (!selected) {
    return makePreview(
      "mm-mine",
      "build",
      "empty",
      "Select block",
      "no-drop",
      tile,
      world,
      "empty-selection",
    );
  }
  if (!isPlaceableItem(selected)) {
    return makePreview(
      "mm-mine",
      "build",
      "blocked",
      "Not placeable",
      "not-allowed",
      tile,
      world,
      "not-placeable",
    );
  }
  if ((player.itemCounts[selected] ?? 0) <= 0) {
    return makePreview(
      "mm-mine",
      "build",
      "empty",
      "None left",
      "no-drop",
      tile,
      world,
      "empty-material",
    );
  }
  if (!withinManipulatorReach(state, player, tile.x, tile.y)) {
    return makePreview(
      "mm-mine",
      "build",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  const index = idxFor(tile.x, tile.y, state.mapWidth);
  if (!isTileExplored(state, index)) {
    return makePreview(
      "mm-mine",
      "build",
      "blocked",
      "Unexplored",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  const existing = state.tiles.getTile(tile.x, tile.y);
  const fixture = state.worldPlane?.layers.fixture[index] ?? FixtureType.NONE;
  const buildable =
    !state.worldPlane?.reservations.has(index) &&
    !state.worldPlane?.plots.has(index) &&
    fixture === FixtureType.NONE &&
    !state.signs.some((sign) => sign.x === tile.x && sign.y === tile.y) &&
    !state.memorials.some(
      (stone) => stone.x === tile.x && stone.y === tile.y,
    ) &&
    tileIsPassable(existing) &&
    existing !== TileType.HOLE &&
    existing !== TileType.STAIRS_UP &&
    existing !== TileType.STAIRS_DOWN &&
    existing !== TileType.DOOR_OPEN;

  const visibleOccupant = state.entities.some(
    (entity) =>
      (entity.kind === EntityKind.PLAYER ||
        entity.kind === EntityKind.MONSTER) &&
      entity.gridX === tile.x &&
      entity.gridY === tile.y &&
      (entity.id === player.id || isTileVisible(state, player, index)),
  );

  if (
    !buildable ||
    protectRepairSite(state, tile.x, tile.y) ||
    visibleOccupant
  ) {
    return makePreview(
      "mm-mine",
      "build",
      "blocked",
      "Blocked",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  return makePreview(
    "mm-mine",
    "build",
    "valid",
    "Place",
    "cell",
    tile,
    world,
    "place-block",
  );
}

function shortBuildReason(reason: string): string {
  if (reason === "Build outdoors.") return "Outdoors only";
  if (reason === "Move closer to see the whole site.") return "Unseen site";
  if (reason === "Already reserved.") return "Reserved";
  if (reason === "Keep access clear.") return "Keep clear";
  if (reason === "A gravestone stands here.") return "Gravestone";
  if (reason === "Clear the site first.") return "Clear site";
  if (reason === "Needs dry, intact ground.") return "Dry ground";
  if (reason === "Level the ground first.") return "Level ground";
  if (reason === "Something is in the way.") return "Obstructed";
  if (reason === "Leave a path around the building.") return "Blocks path";
  return "Blocked";
}

function evaluateManipulatorBuild(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
  construction?: TargetConstructionContext,
): TargetPreview {
  const blueprintKey = construction?.blueprintKey;
  if (!blueprintKey) {
    return makePreview(
      "mm-build",
      "build",
      "empty",
      "No blueprint",
      "no-drop",
      tile,
      world,
      "no-blueprint",
    );
  }

  const rotation = construction?.rotation ?? 0;
  const cached = construction?.buildPreview;
  const preview =
    cached &&
    cached.blueprint === blueprintKey &&
    cached.rotation === rotation &&
    cached.x === tile.x &&
    cached.y === tile.y
      ? cached
      : previewBuilding(state, player, blueprintKey, rotation, tile.x, tile.y);

  if (!preview.reason) {
    const specName =
      construction?.blueprintName ??
      BLUEPRINTS.find((entry) => entry.key === blueprintKey)?.name;
    return makePreview(
      "mm-build",
      "build",
      "valid",
      specName ? `Build ${specName}` : "Build",
      "cell",
      tile,
      world,
      "build",
    );
  }

  if (preview.reason === "That's out of reach.") {
    return makePreview(
      "mm-build",
      "build",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  if (preview.reason.startsWith("Need ")) {
    return makePreview(
      "mm-build",
      "build",
      "empty",
      preview.reason.replace(/\.$/, ""),
      "no-drop",
      tile,
      world,
      "missing-materials",
    );
  }

  return makePreview(
    "mm-build",
    "build",
    "blocked",
    shortBuildReason(preview.reason),
    "not-allowed",
    tile,
    world,
    "blocked",
  );
}

function evaluateManipulatorDismantle(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
  construction?: TargetConstructionContext,
): TargetPreview {
  const index = idxFor(tile.x, tile.y, state.mapWidth);
  const inReach = withinManipulatorReach(state, player, tile.x, tile.y);

  if (!isTileExplored(state, index)) {
    return makePreview(
      "mm-dismantle",
      "dismantle",
      inReach ? "empty" : "out-of-range",
      inReach ? "No building" : "Out of range",
      inReach ? "default" : "not-allowed",
      tile,
      world,
      inReach ? "no-building" : "out-of-range",
    );
  }

  const cachedPlacement =
    construction?.dismantleTile &&
    construction.dismantleTile.x === tile.x &&
    construction.dismantleTile.y === tile.y
      ? construction.dismantlePlacement
      : undefined;
  const placement =
    cachedPlacement ?? state.worldPlane?.reservations.get(index);

  if (!placement) {
    return makePreview(
      "mm-dismantle",
      "dismantle",
      inReach ? "empty" : "out-of-range",
      inReach ? "No building" : "Out of range",
      inReach ? "default" : "not-allowed",
      tile,
      world,
      inReach ? "no-building" : "out-of-range",
    );
  }

  const reason =
    cachedPlacement && construction?.dismantlePreview
      ? construction.dismantlePreview.reason
      : dismantleProblem(state, player, tile.x, tile.y, placement.id);

  if (!reason) {
    return makePreview(
      "mm-dismantle",
      "dismantle",
      "valid",
      "Dismantle",
      "crosshair",
      tile,
      world,
      "dismantle",
    );
  }

  if (reason === "That's out of reach.") {
    return makePreview(
      "mm-dismantle",
      "dismantle",
      "out-of-range",
      "Out of range",
      "not-allowed",
      tile,
      world,
      "out-of-range",
    );
  }

  if (reason === "Move closer to see it.") {
    return makePreview(
      "mm-dismantle",
      "dismantle",
      "blocked",
      "Move closer",
      "not-allowed",
      tile,
      world,
      "unseen",
    );
  }

  if (reason === "Make room for the recovered materials.") {
    return makePreview(
      "mm-dismantle",
      "dismantle",
      "blocked",
      "Pack full",
      "not-allowed",
      tile,
      world,
      "pack-full",
    );
  }

  return makePreview(
    "mm-dismantle",
    "dismantle",
    "blocked",
    "Blocked",
    "not-allowed",
    tile,
    world,
    "blocked",
  );
}

function evaluateEmptyHand(
  state: GameState,
  player: Player,
  tile: TargetTile,
  world: TargetWorldPoint,
  dxTile: number,
  dyTile: number,
): TargetPreview {
  const index = idxFor(tile.x, tile.y, state.mapWidth);
  const visible = isTileVisible(state, player, index);
  const explored = isTileExplored(state, index);
  const wraps = state.levelKind === "outside";
  const previewEntities = visibleEntitiesForPreview(state, player);
  const previewState: GameState = { ...state, entities: previewEntities };

  const npc = visible
    ? state.entities.find(
        (entity) =>
          entity.id !== player.id &&
          entity.gridX === tile.x &&
          entity.gridY === tile.y &&
          canTalkTo(entity),
      )
    : undefined;
  if (npc) {
    const adjacent = Math.max(Math.abs(dxTile), Math.abs(dyTile)) <= 1;
    const reachable =
      adjacent ||
      findInteractionRoute(previewState, {
        kind: "npc",
        gridX: tile.x,
        gridY: tile.y,
        id: npc.id,
      }) !== null;
    return makePreview(
      "empty-interact",
      "interact",
      reachable ? "valid" : "blocked",
      reachable ? "Talk" : "Blocked",
      reachable ? "pointer" : "not-allowed",
      tile,
      world,
      "talk",
    );
  }

  const sign =
    visible || explored
      ? state.signs.find(
          (candidate) => candidate.x === tile.x && candidate.y === tile.y,
        )
      : undefined;
  if (sign) {
    const reachable =
      findReadableSign(state, player, tile.x, tile.y) !== null ||
      findInteractionRoute(previewState, {
        kind: "sign",
        gridX: tile.x,
        gridY: tile.y,
        id: sign.id,
      }) !== null;
    return makePreview(
      "empty-interact",
      "interact",
      reachable ? "valid" : "blocked",
      reachable ? "Read" : "Blocked",
      reachable ? "pointer" : "not-allowed",
      tile,
      world,
      "sign",
    );
  }

  const tileType = state.tiles.getTile(tile.x, tile.y);
  const isDoor =
    (visible || explored) &&
    (tileType === TileType.DOOR_CLOSED ||
      tileType === TileType.DOOR_OPEN ||
      tileType === TileType.DOOR_LOCKED);
  const items = state.entityManager?.items ?? [];
  const vending = visible
    ? items.find(
        (entity) =>
          entity.gridX === tile.x &&
          entity.gridY === tile.y &&
          entity.type === ItemType.VENDING_MACHINE,
      )
    : undefined;
  if (isDoor || vending) {
    const adjacent = Math.abs(dxTile) + Math.abs(dyTile) === 1;
    const reachable =
      adjacent ||
      findInteractionRoute(previewState, {
        kind: "fixture",
        gridX: tile.x,
        gridY: tile.y,
      }) !== null;
    if (!reachable) {
      return makePreview(
        "empty-interact",
        "interact",
        "blocked",
        "Blocked",
        "not-allowed",
        tile,
        world,
        isDoor ? "door" : "vending",
      );
    }
    if (isDoor && tileType === TileType.DOOR_LOCKED && player.keys <= 0) {
      return makePreview(
        "empty-interact",
        "interact",
        "blocked",
        "Locked",
        "not-allowed",
        tile,
        world,
        "door-locked",
      );
    }
    if (vending && (player.itemCounts[ItemType.COIN] ?? 0) < VENDING_COST) {
      return makePreview(
        "empty-interact",
        "interact",
        "empty",
        "Need coins",
        "no-drop",
        tile,
        world,
        "vending-empty",
      );
    }
    const label = vending
      ? "Buy"
      : tileType === TileType.DOOR_OPEN
        ? "Close"
        : tileType === TileType.DOOR_LOCKED
          ? "Unlock"
          : "Open";
    return makePreview(
      "empty-interact",
      "interact",
      "valid",
      label,
      "pointer",
      tile,
      world,
      vending ? "vending" : "door",
    );
  }

  const crop =
    visible || explored ? state.worldPlane?.plots.get(index)?.crop : undefined;
  if (crop) {
    const reachable =
      inCropReach(state, player, tile.x, tile.y) ||
      findPath(
        player.gridX,
        player.gridY,
        tile.x,
        tile.y,
        state.tiles,
        state.explored,
        previewEntities,
        wraps,
      ) !== null;
    if (!reachable) {
      return makePreview(
        "empty-interact",
        "interact",
        "blocked",
        "Blocked",
        "not-allowed",
        tile,
        world,
        "harvest",
      );
    }
    if (crop.stage === "ripe") {
      return makePreview(
        "empty-interact",
        "interact",
        "valid",
        "Harvest",
        "pointer",
        tile,
        world,
        "harvest",
      );
    }
    return makePreview(
      "empty-interact",
      "interact",
      "blocked",
      crop.stage === "dead" ? "Dead crop" : "Growing",
      "not-allowed",
      tile,
      world,
      "harvest-unready",
    );
  }

  const isHole = (visible || explored) && tileType === TileType.HOLE;
  const isStairsDown =
    (visible || explored) && tileType === TileType.STAIRS_DOWN;
  const isStairsUp = (visible || explored) && tileType === TileType.STAIRS_UP;
  if (isHole || isStairsDown || isStairsUp) {
    const onTile = player.gridX === tile.x && player.gridY === tile.y;
    const reachable =
      onTile ||
      findPath(
        player.gridX,
        player.gridY,
        tile.x,
        tile.y,
        state.tiles,
        state.explored,
        previewEntities,
        wraps,
      ) !== null;
    const label = isHole ? "Jump" : isStairsDown ? "Descend" : "Ascend";
    return makePreview(
      "empty-interact",
      "interact",
      reachable ? "valid" : "blocked",
      reachable ? label : "Blocked",
      reachable ? "pointer" : "not-allowed",
      tile,
      world,
      isHole ? "hole" : isStairsDown ? "descend" : "ascend",
    );
  }

  const item = visible
    ? items.find(
        (entity) =>
          entity.gridX === tile.x &&
          entity.gridY === tile.y &&
          entity.type !== ItemType.VENDING_MACHINE &&
          ITEM_DEFS[entity.type]?.collectible !== false,
      )
    : undefined;
  if (item) {
    const reachable =
      findInteractionRoute(previewState, {
        kind: "pickup",
        gridX: tile.x,
        gridY: tile.y,
        id: item.id,
      }) !== null;
    return makePreview(
      "empty-interact",
      "interact",
      reachable ? "valid" : "blocked",
      reachable ? "Take" : "Blocked",
      reachable ? "pointer" : "not-allowed",
      tile,
      world,
      "pickup",
    );
  }

  const portal = portalAt(
    state.portals,
    { spaceId: state.worldSpaceId, planeId: state.worldPlaneId },
    tile.x,
    tile.y,
  );
  if (
    (visible || explored) &&
    !portal &&
    !memorialYieldsToTile(tileType) &&
    state.memorials.some((stone) => stone.x === tile.x && stone.y === tile.y)
  ) {
    const reachable =
      findReadableMemorials(state, player, tile.x, tile.y).length > 0 ||
      findInteractionRoute(previewState, {
        kind: "memorial",
        gridX: tile.x,
        gridY: tile.y,
      }) !== null;
    return makePreview(
      "empty-interact",
      "interact",
      reachable ? "valid" : "blocked",
      reachable ? "Read" : "Blocked",
      reachable ? "pointer" : "not-allowed",
      tile,
      world,
      "memorial",
    );
  }

  const hostile = visible
    ? state.entities.find(
        (entity) =>
          entity.kind === EntityKind.MONSTER &&
          entity.hp > 0 &&
          entity.gridX === tile.x &&
          entity.gridY === tile.y &&
          !entity.friendly,
      )
    : undefined;
  if (hostile) {
    const worldW = state.mapWidth * CELL_CONFIG.w;
    const worldH = state.mapHeight * CELL_CONFIG.h;
    const mdx = wraps
      ? wrapDelta(player.worldX, hostile.worldX, worldW)
      : hostile.worldX - player.worldX;
    const mdy = wraps
      ? wrapDelta(player.worldY, hostile.worldY, worldH)
      : hostile.worldY - player.worldY;
    const inReach = Math.hypot(mdx, mdy) <= meleeProfile(null, "common").reach;
    return makePreview(
      "empty-interact",
      "interact",
      inReach ? "valid" : "out-of-range",
      inReach ? "Strike" : "Out of range",
      inReach ? "crosshair" : "not-allowed",
      tile,
      world,
      "melee",
    );
  }

  if (player.gridX === tile.x && player.gridY === tile.y) {
    return makePreview(
      "empty-move",
      "move",
      "empty",
      "Here",
      "default",
      tile,
      world,
      "here",
    );
  }

  if (!explored) {
    return makePreview(
      "empty-move",
      "move",
      "blocked",
      "Unexplored",
      "not-allowed",
      tile,
      world,
      "unexplored",
    );
  }

  if (!state.tiles.passable(tile.x, tile.y)) {
    return makePreview(
      "empty-move",
      "move",
      "blocked",
      "Blocked",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  const route = findPath(
    player.gridX,
    player.gridY,
    tile.x,
    tile.y,
    state.tiles,
    state.explored,
    previewEntities,
    wraps,
  );
  if (!route) {
    return makePreview(
      "empty-move",
      "move",
      "blocked",
      "Blocked",
      "not-allowed",
      tile,
      world,
      "unreachable",
    );
  }

  return makePreview(
    "empty-move",
    "move",
    "valid",
    "Move",
    "pointer",
    tile,
    world,
    "move",
  );
}

function isCultivableSoil(state: GameState, index: number): boolean {
  const plane = state.worldPlane;
  if (!plane || plane.reservations.has(index)) return false;
  const { layers, width, height } = plane;
  const ground = layers.ground[index] as GroundType;
  if (
    ground !== GroundType.GRASS &&
    ground !== GroundType.DIRT &&
    ground !== GroundType.WEEDS
  ) {
    return false;
  }
  if (
    layers.structure[index] !== StructureType.NONE ||
    (layers.fixture[index] !== FixtureType.NONE &&
      layers.fixture[index] !== FixtureType.GARDEN)
  ) {
    return false;
  }
  const x = index % width;
  const y = Math.floor(index / width);
  const wraps = state.levelKind === "outside";
  return CARDINAL_NEIGHBORS.every(([dx, dy]) => {
    const nx = wraps ? wrapValue(x + dx, width) : x + dx;
    const ny = wraps ? wrapValue(y + dy, height) : y + dy;
    if (!plane.inBounds(nx, ny)) return false;
    return layers.elevation[plane.indexFor(nx, ny)] === layers.elevation[index];
  });
}

function evaluateOtherItem(
  state: GameState,
  player: Player,
  selectedItem: ItemType,
  rarity: "common" | "epic" | "legendary",
  tile: TargetTile,
  world: TargetWorldPoint,
  dxTile: number,
  dyTile: number,
  distPx: number,
  aimAngle: number,
): TargetPreview {
  const index = idxFor(tile.x, tile.y, state.mapWidth);
  const explored = isTileExplored(state, index);

  if (selectedItem === ItemType.HOE) {
    if (Math.max(Math.abs(dxTile), Math.abs(dyTile)) > 1) {
      return makePreview(
        "use-item",
        "pickaxe",
        "out-of-range",
        "Out of range",
        "not-allowed",
        tile,
        world,
        "out-of-range",
      );
    }
    if (!explored || !inCropReach(state, player, tile.x, tile.y)) {
      return makePreview(
        "use-item",
        "pickaxe",
        "blocked",
        "Blocked",
        "not-allowed",
        tile,
        world,
        "blocked",
      );
    }
    const plot = state.worldPlane?.plots.get(index);
    if (plot?.crop) {
      return makePreview(
        "use-item",
        "pickaxe",
        "valid",
        "Clear crop",
        "crosshair",
        tile,
        world,
        "clear-crop",
      );
    }
    if (!isCultivableSoil(state, index)) {
      return makePreview(
        "use-item",
        "pickaxe",
        "blocked",
        "Cannot till",
        "not-allowed",
        tile,
        world,
        "blocked",
      );
    }
    if (plot) {
      return makePreview(
        "use-item",
        "pickaxe",
        "empty",
        "Already tilled",
        "default",
        tile,
        world,
        "already-tilled",
      );
    }
    return makePreview(
      "use-item",
      "pickaxe",
      "valid",
      "Till",
      "crosshair",
      tile,
      world,
      "till",
    );
  }

  if (
    selectedItem === ItemType.CORN_SEED ||
    selectedItem === ItemType.POTATO_SEED
  ) {
    if ((player.itemCounts[selectedItem] ?? 0) <= 0) {
      return makePreview(
        "use-item",
        "interact",
        "empty",
        "No seeds",
        "no-drop",
        tile,
        world,
        "empty",
      );
    }
    if (Math.max(Math.abs(dxTile), Math.abs(dyTile)) > 1) {
      return makePreview(
        "use-item",
        "interact",
        "out-of-range",
        "Out of range",
        "not-allowed",
        tile,
        world,
        "out-of-range",
      );
    }
    const plot = explored ? state.worldPlane?.plots.get(index) : undefined;
    if (
      plot &&
      !plot.crop &&
      isCultivableSoil(state, index) &&
      inCropReach(state, player, tile.x, tile.y)
    ) {
      return makePreview(
        "use-item",
        "interact",
        "valid",
        "Plant",
        "crosshair",
        tile,
        world,
        "plant",
      );
    }
    return makePreview(
      "use-item",
      "interact",
      "blocked",
      "Need empty plot",
      "not-allowed",
      tile,
      world,
      "blocked",
    );
  }

  if (ITEM_DEFS[selectedItem]?.category === "weapon-melee") {
    const reach = meleeProfile(selectedItem, rarity).reach;
    if (findVisibleMeleeTarget(state, player, aimAngle, reach)) {
      return makePreview(
        "use-item",
        "interact",
        "valid",
        "Strike",
        "crosshair",
        tile,
        world,
        "melee",
      );
    }
    if (distPx > reach) {
      return makePreview(
        "use-item",
        "interact",
        "out-of-range",
        "Out of range",
        "not-allowed",
        tile,
        world,
        "out-of-range",
      );
    }
    return makePreview(
      "use-item",
      "interact",
      "empty",
      "No target",
      "default",
      tile,
      world,
      "empty",
    );
  }

  if (selectedItem === ItemType.GRENADE) {
    if (player.grenades <= 0) {
      return makePreview(
        "use-item",
        "bullseye",
        "empty",
        "No grenades",
        "no-drop",
        tile,
        world,
        "empty",
      );
    }
    return makePreview(
      "use-item",
      "bullseye",
      "valid",
      "Throw",
      "crosshair",
      tile,
      world,
      "throw",
    );
  }

  if (selectedItem === ItemType.LAND_MINE) {
    if (player.landMines <= 0) {
      return makePreview(
        "use-item",
        "interact",
        "empty",
        "No mines",
        "no-drop",
        tile,
        world,
        "empty",
      );
    }
    return makePreview(
      "use-item",
      "interact",
      "valid",
      "Place mine",
      "cell",
      tile,
      world,
      "place-mine",
    );
  }

  if (selectedItem === ItemType.ROCK || selectedItem === ItemType.BONE) {
    if ((player.itemCounts[selectedItem] ?? 0) <= 0) {
      return makePreview(
        "use-item",
        "bullseye",
        "empty",
        "None left",
        "no-drop",
        tile,
        world,
        "empty",
      );
    }
    return makePreview(
      "use-item",
      "bullseye",
      "valid",
      "Throw",
      "crosshair",
      tile,
      world,
      "throw",
    );
  }

  return evaluateEmptyHand(state, player, tile, world, dxTile, dyTile);
}
