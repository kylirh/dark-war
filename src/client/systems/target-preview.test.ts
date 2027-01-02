/**
 * Unit tests for live ground targeting preview decisions.
 *
 * Covers exact reach and just-beyond boundaries, obstruction, toroidal seam
 * crossings, zoom transforms, disabled states, FOV secrecy, rapid switching,
 * and parity between preview decisions and actual engine command outcomes.
 */

import { describe, expect, it } from "vitest";
import { BLUEPRINTS } from "../../engine/content/buildings";
import { WATERING_CAN_CAPACITY } from "../../engine/content/crop-defs";
import { WASTELAND_ADDRESS } from "../../engine/core/area-regions";
import { Game } from "../../engine/core/game";
import {
  FixtureType,
  GroundType,
  StructureType,
} from "../../engine/core/world-semantics";
import { ItemEntity } from "../../engine/entities/item-entity";
import { MonsterEntity } from "../../engine/entities/monster-entity";
import { taurus } from "../../engine/entities/vehicle-entity";
import { resolveCommand } from "../../engine/systems/simulation/commands";
import {
  CELL_CONFIG,
  CommandData,
  CommandType,
  EntityKind,
  GameState,
  INVENTORY_TOTAL_SLOTS,
  ItemType,
  MonsterType,
  TileType,
} from "../../engine/types";
import { idxFor, setPositionFromGrid } from "../../engine/utils/helpers";
import { addToInventory } from "../../engine/utils/inventory";
import {
  editStateCell,
  getStateDamageAtIndex,
} from "../../engine/utils/state-tiles";
import {
  clientPointToWorld,
  computeTargetPreview,
  TARGET_STATUS_SYMBOLS,
  TargetConstructionContext,
  TargetPreview,
  ViewportTransform,
} from "./target-preview";

function createSurfaceSandbox(): Game {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  const state = game.getState();
  state.options.fov = false;
  state.player.hasMatterManipulator = true;
  state.player.ammo = 10;
  state.player.wateringCanWater = WATERING_CAN_CAPACITY;
  setPositionFromGrid(state.player, 10, 10);

  state.entityManager.destroyWhere(
    (entity) =>
      entity.kind !== EntityKind.PLAYER && entity.kind !== EntityKind.VEHICLE,
  );
  state.signs = [];
  state.memorials = [];
  state.portals = [];
  state.playerStart = [64, 36];

  for (let x = 0; x < state.mapWidth; x++) {
    if (x > 35 && x < 120) continue;
    for (let y = 0; y < state.mapHeight; y++) {
      if (y > 22 && y < 68) continue;
      editStateCell(state, x, y, {
        ground: GroundType.GRASS,
        structure: StructureType.NONE,
        fixture: FixtureType.NONE,
        elevation: 0,
        damage: 0,
      });
    }
  }
  state.explored.clear();
  for (let i = 0; i < state.mapWidth * state.mapHeight; i++) {
    state.explored.add(i);
  }
  return game;
}

function tileCenter(x: number, y: number): { x: number; y: number } {
  return {
    x: x * CELL_CONFIG.w + CELL_CONFIG.w / 2,
    y: y * CELL_CONFIG.h + CELL_CONFIG.h / 2,
  };
}

function selectSlotItem(state: GameState, item: ItemType | null): void {
  state.player.selectedBarSlot = 0;
  state.player.inventorySlots[0] = { type: item };
}

function act(state: GameState, data: CommandData): void {
  resolveCommand(state, {
    id: crypto.randomUUID(),
    tick: state.sim.nowTick,
    actorId: state.player.id,
    type: data.type as CommandType,
    data,
    priority: 0,
    source: "PLAYER",
  });
}

describe("target-preview status symbols", () => {
  it("assigns a distinct non-empty symbol to every targeting status", () => {
    const statuses = ["valid", "blocked", "empty", "out-of-range"] as const;
    const symbols = statuses.map((status) => TARGET_STATUS_SYMBOLS[status]);
    expect(symbols.every((symbol) => symbol.length > 0)).toBe(true);
    expect(new Set(symbols).size).toBe(statuses.length);
  });
});

describe("pistol bullseye preview", () => {
  it("handles reach, obstruction, and empty ammo", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, ItemType.PISTOL);
    state.player.ammo = 3;

    const exactReach = computeTargetPreview({
      state,
      pointerWorld: { x: state.player.worldX + 640, y: state.player.worldY },
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(exactReach).toMatchObject({
      intent: "pistol",
      shape: "bullseye",
      status: "valid",
      statusSymbol: TARGET_STATUS_SYMBOLS.valid,
      label: "Fire",
    });

    const justBeyond = computeTargetPreview({
      state,
      pointerWorld: { x: state.player.worldX + 641, y: state.player.worldY },
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(justBeyond).toMatchObject({
      intent: "pistol",
      shape: "bullseye",
      status: "out-of-range",
      statusSymbol: TARGET_STATUS_SYMBOLS["out-of-range"],
      label: "Out of range",
    });

    editStateCell(state, 13, 10, { structure: StructureType.WALL });
    const blocked = computeTargetPreview({
      state,
      pointerWorld: tileCenter(16, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(blocked).toMatchObject({
      intent: "pistol",
      shape: "bullseye",
      status: "blocked",
      statusSymbol: TARGET_STATUS_SYMBOLS.blocked,
      label: "Blocked",
    });

    state.player.ammo = 0;
    const empty = computeTargetPreview({
      state,
      pointerWorld: tileCenter(12, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(empty).toMatchObject({
      intent: "pistol",
      shape: "bullseye",
      status: "empty",
      statusSymbol: TARGET_STATUS_SYMBOLS.empty,
      label: "No ammo",
    });

    // Compare preview and actual outcome when ammo is empty vs loaded.
    const bulletsBefore = state.entities.filter(
      (entity) => entity.kind === EntityKind.BULLET,
    ).length;
    state.player.facingAngle = 0;
    act(state, {
      type: "USE_ITEM",
      dx: 1,
      dy: 0,
      targetWorldX: tileCenter(12, 10).x,
      targetWorldY: tileCenter(12, 10).y,
    });
    expect(
      state.entities.filter((entity) => entity.kind === EntityKind.BULLET),
    ).toHaveLength(bulletsBefore);

    state.player.ammo = 2;
    act(state, {
      type: "USE_ITEM",
      dx: 1,
      dy: 0,
      targetWorldX: tileCenter(12, 10).x,
      targetWorldY: tileCenter(12, 10).y,
    });
    expect(
      state.entities.filter((entity) => entity.kind === EntityKind.BULLET),
    ).toHaveLength(bulletsBefore + 1);
    expect(state.player.ammo).toBe(1);
  });

  it("wraps pistol range and obstruction across the seam", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, ItemType.PISTOL);
    setPositionFromGrid(state.player, 1, 10);

    const acrossClear = computeTargetPreview({
      state,
      pointerWorld: tileCenter(126, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(acrossClear?.status).toBe("valid");

    editStateCell(state, 127, 10, { structure: StructureType.WALL });
    const acrossWall = computeTargetPreview({
      state,
      pointerWorld: tileCenter(126, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(acrossWall?.status).toBe("blocked");
  });
});

describe("empty-hand move and interaction preview", () => {
  it("reports move, here, talk, pickup, and locked doors", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, null);

    const here = computeTargetPreview({
      state,
      pointerWorld: tileCenter(10, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(here).toMatchObject({
      intent: "empty-move",
      shape: "move",
      status: "empty",
      label: "Here",
    });

    const move = computeTargetPreview({
      state,
      pointerWorld: tileCenter(13, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(move).toMatchObject({
      intent: "empty-move",
      shape: "move",
      status: "valid",
      label: "Move",
    });

    const npc = new MonsterEntity(12, 10, MonsterType.WORKSHOP_BUILDER, 0);
    npc.social = { defId: "marda" };
    npc.interactable = { affordances: ["talk"] };
    state.entityManager.spawn(npc);

    const talk = computeTargetPreview({
      state,
      pointerWorld: tileCenter(12, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(talk).toMatchObject({
      intent: "empty-interact",
      shape: "interact",
      status: "valid",
      label: "Talk",
    });

    const loot = new ItemEntity(11, 10, ItemType.COIN);
    state.entityManager.spawn(loot);
    const pickup = computeTargetPreview({
      state,
      pointerWorld: tileCenter(11, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(pickup).toMatchObject({
      intent: "empty-interact",
      shape: "interact",
      status: "valid",
      label: "Take",
    });

    editStateCell(state, 10, 11, { structure: StructureType.DOOR_LOCKED });
    state.player.keys = 0;
    const locked = computeTargetPreview({
      state,
      pointerWorld: tileCenter(10, 11),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(locked).toMatchObject({
      intent: "empty-interact",
      status: "blocked",
      label: "Locked",
    });

    // Compare locked door preview with actual interact outcome.
    act(state, { type: "INTERACT", x: 10, y: 11 });
    expect(state.tiles.getTile(10, 11)).toBe(TileType.DOOR_LOCKED);

    state.player.keys = 1;
    const unlockable = computeTargetPreview({
      state,
      pointerWorld: tileCenter(10, 11),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(unlockable).toMatchObject({
      intent: "empty-interact",
      status: "valid",
      label: "Unlock",
    });
  });

  it("never exposes unseen actors in fog or corridors", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, null);
    state.options.fov = true;
    state.visible.clear();
    state.visibilityByPlayer.set(state.player.id, state.visible);

    // Reveal a 1-tile corridor; put an unseen monster in the middle cell.
    for (let x = 9; x <= 14; x++) {
      editStateCell(state, x, 9, { structure: StructureType.WALL });
      editStateCell(state, x, 11, { structure: StructureType.WALL });
    }
    state.visible.add(idxFor(10, 10, state.mapWidth));
    state.visible.add(idxFor(11, 10, state.mapWidth));

    const hiddenNpc = new MonsterEntity(
      12,
      10,
      MonsterType.WORKSHOP_BUILDER,
      0,
    );
    hiddenNpc.social = { defId: "marda" };
    hiddenNpc.interactable = { affordances: ["talk"] };
    state.entityManager.spawn(hiddenNpc);

    const onHiddenNpc = computeTargetPreview({
      state,
      pointerWorld: tileCenter(12, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(onHiddenNpc?.intent).toBe("empty-move");
    expect(onHiddenNpc?.label).not.toBe("Talk");

    const behindHiddenMonster = computeTargetPreview({
      state,
      pointerWorld: tileCenter(13, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(behindHiddenMonster).toMatchObject({
      intent: "empty-move",
      status: "valid",
      label: "Move",
    });
  });

  it("paths empty-hand moves across the outside world seam", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, null);
    setPositionFromGrid(state.player, 0, 10);

    const across = computeTargetPreview({
      state,
      pointerWorld: tileCenter(127, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(across).toMatchObject({
      intent: "empty-move",
      status: "valid",
      label: "Move",
    });
  });
});

describe("pickaxe preview", () => {
  it("matches reach, holowall, bedrock, and actual outcomes", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, ItemType.PICKAXE);

    editStateCell(state, 11, 10, { structure: StructureType.WALL });
    editStateCell(state, 12, 10, { structure: StructureType.WALL });
    editStateCell(state, 9, 10, { structure: StructureType.HOLOWALL });

    const adjacentWall = computeTargetPreview({
      state,
      pointerWorld: tileCenter(11, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(adjacentWall).toMatchObject({
      intent: "pickaxe",
      shape: "pickaxe",
      status: "valid",
      label: "Chip wall",
    });

    const beyondWall = computeTargetPreview({
      state,
      pointerWorld: tileCenter(12, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(beyondWall).toMatchObject({
      intent: "pickaxe",
      status: "out-of-range",
      label: "Out of range",
    });

    const holowall = computeTargetPreview({
      state,
      pointerWorld: tileCenter(9, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(holowall).toMatchObject({
      intent: "pickaxe",
      status: "blocked",
      label: "Holowall",
    });

    const emptyGrass = computeTargetPreview({
      state,
      pointerWorld: tileCenter(10, 11),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(emptyGrass).toMatchObject({
      intent: "pickaxe",
      status: "empty",
      label: "Nothing to dig",
    });

    // Compare preview and actual outcomes: chipping wall succeeds, holowall does not.
    const wallIdx = idxFor(11, 10, state.mapWidth);
    const holoIdx = idxFor(9, 10, state.mapWidth);
    state.player.facingAngle = 0;
    act(state, {
      type: "USE_ITEM",
      dx: 1,
      dy: 0,
      targetWorldX: tileCenter(11, 10).x,
      targetWorldY: tileCenter(11, 10).y,
    });
    expect(getStateDamageAtIndex(state, wallIdx)).toBe(1);

    state.player.facingAngle = Math.PI;
    act(state, {
      type: "USE_ITEM",
      dx: -1,
      dy: 0,
      targetWorldX: tileCenter(9, 10).x,
      targetWorldY: tileCenter(9, 10).y,
    });
    expect(getStateDamageAtIndex(state, holoIdx)).toBe(0);

    // Bedrock floor cannot be dug.
    editStateCell(state, 10, 9, { ground: GroundType.FLOOR });
    state.worldSpaceId = WASTELAND_ADDRESS.spaceId;
    state.worldPlaneId = WASTELAND_ADDRESS.planeId;
    const bedrock = computeTargetPreview({
      state,
      pointerWorld: tileCenter(10, 9),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(bedrock).toMatchObject({
      intent: "pickaxe",
      status: "blocked",
      label: "Bedrock",
    });
  });

  it("wraps pickaxe crop clearing across the seam", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, ItemType.PICKAXE);
    setPositionFromGrid(state.player, 0, 10);

    const cropIdx = idxFor(127, 10, state.mapWidth);
    state.worldPlane.plots.set(cropIdx, {
      wetSeconds: 0,
      crop: {
        kind: "corn",
        stage: "dead",
        growthSeconds: 0,
        drySeconds: 40,
        harvests: 0,
      },
    });

    const preview = computeTargetPreview({
      state,
      pointerWorld: tileCenter(127, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(preview).toMatchObject({
      intent: "pickaxe",
      status: "valid",
      label: "Clear crop",
    });

    state.player.facingAngle = Math.PI;
    act(state, {
      type: "USE_ITEM",
      dx: -1,
      dy: 0,
      targetWorldX: tileCenter(127, 10).x,
      targetWorldY: tileCenter(127, 10).y,
    });
    expect(state.worldPlane.plots.get(cropIdx)?.crop).toBeUndefined();
  });
});

describe("watering can preview", () => {
  it("checks range, refill, empty can, obstruction, and seam", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, ItemType.WATERING_CAN);

    const exactIdx = idxFor(16, 10, state.mapWidth); // dx=6, dy=0 -> 36 <= 36
    const beyondIdx = idxFor(16, 11, state.mapWidth); // dx=6, dy=1 -> 37 > 36
    state.worldPlane.plots.set(exactIdx, { wetSeconds: 0 });
    state.worldPlane.plots.set(beyondIdx, { wetSeconds: 0 });

    const exact = computeTargetPreview({
      state,
      pointerWorld: tileCenter(16, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(exact).toMatchObject({
      intent: "watering",
      shape: "water",
      status: "valid",
      label: "Water",
      cssCursor: "crosshair",
    });

    const beyond = computeTargetPreview({
      state,
      pointerWorld: tileCenter(16, 11),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(beyond).toMatchObject({
      intent: "watering",
      status: "out-of-range",
      label: "Out of range",
      cssCursor: "not-allowed",
    });

    // Compare actual pour on exact reach vs just beyond.
    act(state, {
      type: "USE_ITEM",
      dx: 0,
      dy: 0,
      targetWorldX: tileCenter(16, 10).x,
      targetWorldY: tileCenter(16, 10).y,
    });
    expect(state.worldPlane.plots.get(exactIdx)?.wetSeconds).toBeGreaterThan(0);

    act(state, {
      type: "USE_ITEM",
      dx: 0,
      dy: 0,
      targetWorldX: tileCenter(16, 11).x,
      targetWorldY: tileCenter(16, 11).y,
    });
    expect(state.worldPlane.plots.get(beyondIdx)?.wetSeconds).toBe(0);

    // Wall obstruction along pour path.
    editStateCell(state, 13, 10, { structure: StructureType.WALL });
    const obstructed = computeTargetPreview({
      state,
      pointerWorld: tileCenter(16, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(obstructed).toMatchObject({
      intent: "watering",
      status: "blocked",
      label: "Blocked",
    });
    editStateCell(state, 13, 10, { structure: StructureType.NONE });

    // Empty watering can.
    state.player.wateringCanWater = 0;
    const empty = computeTargetPreview({
      state,
      pointerWorld: tileCenter(16, 10),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(empty).toMatchObject({
      intent: "watering",
      status: "empty",
      label: "Can empty",
      cssCursor: "no-drop",
    });

    // Refill adjacent vs diagonal water.
    editStateCell(state, 10, 9, { ground: GroundType.WATER_SHALLOW });
    editStateCell(state, 11, 9, { ground: GroundType.WATER_SHALLOW });
    const refill = computeTargetPreview({
      state,
      pointerWorld: tileCenter(10, 9),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(refill).toMatchObject({
      intent: "watering",
      status: "valid",
      label: "Refill",
      cssCursor: "copy",
    });
    const diagonalWater = computeTargetPreview({
      state,
      pointerWorld: tileCenter(11, 9),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(diagonalWater).toMatchObject({
      intent: "watering",
      status: "out-of-range",
      label: "Out of range",
    });

    act(state, {
      type: "USE_ITEM",
      dx: 0,
      dy: 0,
      targetWorldX: tileCenter(10, 9).x,
      targetWorldY: tileCenter(10, 9).y,
    });
    expect(state.player.wateringCanWater).toBe(WATERING_CAN_CAPACITY);

    // Seam crossing pour on outside world.
    setPositionFromGrid(state.player, 1, 20);
    const seamPlotIdx = idxFor(126, 20, state.mapWidth);
    state.worldPlane.plots.set(seamPlotIdx, { wetSeconds: 0 });
    const seamPreview = computeTargetPreview({
      state,
      pointerWorld: tileCenter(126, 20),
      enabled: true,
      matterManipulatorActive: false,
    });
    expect(seamPreview).toMatchObject({
      intent: "watering",
      status: "valid",
      label: "Water",
    });
  });
});

describe("Matter Manipulator mine, build, and dismantle previews", () => {
  it("matches reach, empty ground, and actual mine outcomes", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    editStateCell(state, 16, 10, { structure: StructureType.WALL }); // dx=6
    editStateCell(state, 17, 10, { structure: StructureType.WALL }); // dx=7

    const exact = computeTargetPreview({
      state,
      pointerWorld: tileCenter(16, 10),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "mine" },
    });
    expect(exact).toMatchObject({
      intent: "mm-mine",
      shape: "mine",
      status: "valid",
      label: "Mine",
    });

    const beyond = computeTargetPreview({
      state,
      pointerWorld: tileCenter(17, 10),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "mine" },
    });
    expect(beyond).toMatchObject({
      intent: "mm-mine",
      status: "out-of-range",
      label: "Out of range",
    });

    const empty = computeTargetPreview({
      state,
      pointerWorld: tileCenter(12, 10),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "mine" },
    });
    expect(empty).toMatchObject({
      intent: "mm-mine",
      status: "empty",
      label: "Nothing to mine",
    });

    act(state, { type: "MINE", tileX: 16, tileY: 10 });
    expect(state.tiles.getTile(16, 10)).toBe(TileType.FLOOR);
    act(state, { type: "MINE", tileX: 17, tileY: 10 });
    expect(state.tiles.getTile(17, 10)).toBe(TileType.WALL);
  });

  it("validates build and dismantle across seams", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    setPositionFromGrid(state.player, 0, 4);
    addToInventory(state.player, ItemType.TREE_ITEM);
    state.player.itemCounts[ItemType.TREE_ITEM] = 4;

    const shed = BLUEPRINTS.find((entry) => entry.key === "shed")!;
    const buildCtx: TargetConstructionContext = {
      mode: "build",
      blueprintKey: shed.key,
      blueprintName: shed.name,
      rotation: 0,
    };

    // Anchor at (0, 0) wraps footprint onto (127, 71), distance 4 <= 6.
    const seamBuild = computeTargetPreview({
      state,
      pointerWorld: tileCenter(0, 0),
      enabled: true,
      matterManipulatorActive: true,
      construction: buildCtx,
    });
    expect(seamBuild).toMatchObject({
      intent: "mm-build",
      shape: "build",
      status: "valid",
    });

    // Exact reach (Chebyshev 6) vs just beyond (Chebyshev 7).
    const exactReachBuild = computeTargetPreview({
      state,
      pointerWorld: tileCenter(6, 4),
      enabled: true,
      matterManipulatorActive: true,
      construction: buildCtx,
    });
    expect(exactReachBuild?.status).toBe("valid");

    const beyondBuild = computeTargetPreview({
      state,
      pointerWorld: tileCenter(7, 4),
      enabled: true,
      matterManipulatorActive: true,
      construction: buildCtx,
    });
    expect(beyondBuild).toMatchObject({
      intent: "mm-build",
      status: "out-of-range",
      label: "Out of range",
    });

    // Missing materials -> empty status.
    state.player.itemCounts[ItemType.TREE_ITEM] = 1;
    const lackingMaterials = computeTargetPreview({
      state,
      pointerWorld: tileCenter(0, 0),
      enabled: true,
      matterManipulatorActive: true,
      construction: buildCtx,
    });
    expect(lackingMaterials).toMatchObject({
      intent: "mm-build",
      status: "empty",
    });

    // Restore materials, obstruct one wrapped footprint cell -> blocked.
    state.player.itemCounts[ItemType.TREE_ITEM] = 4;
    editStateCell(state, 127, 71, { ground: GroundType.WATER_SHALLOW });
    const blockedBuild = computeTargetPreview({
      state,
      pointerWorld: tileCenter(0, 0),
      enabled: true,
      matterManipulatorActive: true,
      construction: buildCtx,
    });
    expect(blockedBuild).toMatchObject({
      intent: "mm-build",
      status: "blocked",
    });
    act(state, {
      type: "BUILD",
      tileX: 0,
      tileY: 0,
      blueprint: shed.key,
      rotation: 0,
    });
    expect(state.worldPlane.buildings.size).toBe(0);

    // Clear water -> valid preview and successful build.
    editStateCell(state, 127, 71, { ground: GroundType.GRASS });
    act(state, {
      type: "BUILD",
      tileX: 0,
      tileY: 0,
      blueprint: shed.key,
      rotation: 0,
    });
    expect(state.worldPlane.buildings.size).toBe(1);

    // Mining a reserved building cell reports blocked ("Use Dismantle").
    const mineReserved = computeTargetPreview({
      state,
      pointerWorld: tileCenter(127, 71),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "mine" },
    });
    expect(mineReserved).toMatchObject({
      intent: "mm-mine",
      status: "blocked",
      label: "Use Dismantle",
    });

    // Dismantle on empty grass -> empty; on wrapped cell (127, 71) -> valid.
    const dismantleEmpty = computeTargetPreview({
      state,
      pointerWorld: tileCenter(4, 4),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "dismantle" },
    });
    expect(dismantleEmpty).toMatchObject({
      intent: "mm-dismantle",
      shape: "dismantle",
      status: "empty",
      label: "No building",
    });

    const dismantleValid = computeTargetPreview({
      state,
      pointerWorld: tileCenter(127, 71),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "dismantle" },
    });
    expect(dismantleValid).toMatchObject({
      intent: "mm-dismantle",
      shape: "dismantle",
      status: "valid",
      label: "Dismantle",
    });

    // Full inventory blocks dismantle when material slot is absent.
    delete state.player.itemCounts[ItemType.TREE_ITEM];
    for (let i = 0; i < INVENTORY_TOTAL_SLOTS; i++) {
      state.player.inventorySlots[i] = { type: ItemType.PISTOL };
    }
    const dismantleFull = computeTargetPreview({
      state,
      pointerWorld: tileCenter(127, 71),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "dismantle" },
    });
    expect(dismantleFull).toMatchObject({
      intent: "mm-dismantle",
      status: "blocked",
      label: "Pack full",
    });

    // Open a slot and compare dismantle preview with actual dismantle outcome.
    state.player.inventorySlots[0] = { type: null };
    const placement = state.worldPlane.reservations.get(
      state.worldPlane.indexFor(127, 71),
    )!;
    act(state, {
      type: "DISMANTLE",
      tileX: 127,
      tileY: 71,
      buildingId: placement.id,
    });
    expect(state.worldPlane.buildings.size).toBe(0);

    // Dismantle out of reach when player steps far away from a placed tower.
    addToInventory(state.player, ItemType.TREE_ITEM);
    state.player.itemCounts[ItemType.TREE_ITEM] = 4;
    act(state, {
      type: "BUILD",
      tileX: 0,
      tileY: 0,
      blueprint: shed.key,
      rotation: 0,
    });
    setPositionFromGrid(state.player, 10, 0);
    const dismantleFar = computeTargetPreview({
      state,
      pointerWorld: tileCenter(0, 0),
      enabled: true,
      matterManipulatorActive: true,
      construction: { mode: "dismantle" },
    });
    expect(dismantleFar).toMatchObject({
      intent: "mm-dismantle",
      status: "out-of-range",
      label: "Out of range",
    });
  });
});

describe("zoom transforms, disabled states, and rapid switching", () => {
  it("resolves screen coordinates across 1x, 2x, and 3x zoom levels", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    editStateCell(state, 16, 10, { structure: StructureType.WALL }); // +6 tiles
    editStateCell(state, 13, 10, { structure: StructureType.WALL }); // +3 tiles
    editStateCell(state, 11, 10, { structure: StructureType.WALL }); // +1 tile

    const baseView = (zoom: number): ViewportTransform => ({
      canvasLeft: 20,
      canvasTop: 10,
      canvasCssWidth: 800,
      canvasCssHeight: 600,
      canvasBufferWidth: 800,
      canvasBufferHeight: 600,
      cameraLeft: state.player.worldX - 400 / zoom,
      cameraTop: state.player.worldY - 300 / zoom,
      zoom,
    });

    // 192px right of player on screen: 6 tiles at 1x, 3 tiles at 2x, 2 tiles at 3x.
    const point1x = clientPointToWorld(420 + 192, 310, baseView(1));
    const point1xBeyond = clientPointToWorld(420 + 224, 310, baseView(1));
    const point2x = clientPointToWorld(420 + 192, 310, baseView(2));
    const point3xReach = clientPointToWorld(420 + 96, 310, baseView(3));
    const point3xBeyond = clientPointToWorld(420 + 192, 310, baseView(3));

    expect(
      computeTargetPreview({
        state,
        pointerWorld: point1x,
        enabled: true,
        matterManipulatorActive: true,
        construction: { mode: "mine" },
      }),
    ).toMatchObject({ status: "valid", tile: { x: 16, y: 10 } });

    expect(
      computeTargetPreview({
        state,
        pointerWorld: point1xBeyond,
        enabled: true,
        matterManipulatorActive: true,
        construction: { mode: "mine" },
      }),
    ).toMatchObject({ status: "out-of-range", tile: { x: 17, y: 10 } });

    expect(
      computeTargetPreview({
        state,
        pointerWorld: point2x,
        enabled: true,
        matterManipulatorActive: true,
        construction: { mode: "mine" },
      }),
    ).toMatchObject({ status: "valid", tile: { x: 13, y: 10 } });

    selectSlotItem(state, ItemType.PICKAXE);
    expect(
      computeTargetPreview({
        state,
        pointerWorld: point3xReach,
        enabled: true,
        matterManipulatorActive: false,
      }),
    ).toMatchObject({ status: "valid", tile: { x: 11, y: 10 } });

    expect(
      computeTargetPreview({
        state,
        pointerWorld: point3xBeyond,
        enabled: true,
        matterManipulatorActive: false,
      }),
    ).toMatchObject({ status: "out-of-range", tile: { x: 12, y: 10 } });
  });

  it("returns null in all disabled states and outside bounded levels", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    selectSlotItem(state, ItemType.PISTOL);
    const point = tileCenter(12, 10);

    expect(
      computeTargetPreview({
        state,
        pointerWorld: point,
        enabled: false,
        matterManipulatorActive: false,
      }),
    ).toBeNull();

    state.player.resting = true;
    expect(
      computeTargetPreview({
        state,
        pointerWorld: point,
        enabled: true,
        matterManipulatorActive: false,
      }),
    ).toBeNull();
    state.player.resting = false;

    state.player.fallDistance = 1;
    expect(
      computeTargetPreview({
        state,
        pointerWorld: point,
        enabled: true,
        matterManipulatorActive: false,
      }),
    ).toBeNull();
    state.player.fallDistance = 0;

    state.player.hp = 0;
    expect(
      computeTargetPreview({
        state,
        pointerWorld: point,
        enabled: true,
        matterManipulatorActive: false,
      }),
    ).toBeNull();
    state.player.hp = state.player.hpMax;

    const car = taurus(state);
    if (car) {
      car.seats.push(state.player.id);
      expect(
        computeTargetPreview({
          state,
          pointerWorld: point,
          enabled: true,
          matterManipulatorActive: false,
        }),
      ).toBeNull();
      car.seats.length = 0;
    }

    state.levelKind = "dungeon";
    expect(
      computeTargetPreview({
        state,
        pointerWorld: { x: -32, y: 100 },
        enabled: true,
        matterManipulatorActive: false,
      }),
    ).toBeNull();
  });

  it("updates cleanly on rapid tool and mode switching", () => {
    const game = createSurfaceSandbox();
    const state = game.getState();
    const target = tileCenter(11, 10);
    editStateCell(state, 11, 10, { structure: StructureType.WALL });
    addToInventory(state.player, ItemType.TREE_ITEM);
    state.player.itemCounts[ItemType.TREE_ITEM] = 4;

    const sequence: Array<() => TargetPreview | null> = [
      () => {
        selectSlotItem(state, ItemType.PISTOL);
        return computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: false,
        });
      },
      () => {
        selectSlotItem(state, null);
        return computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: false,
        });
      },
      () => {
        selectSlotItem(state, ItemType.PICKAXE);
        return computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: false,
        });
      },
      () => {
        selectSlotItem(state, ItemType.WATERING_CAN);
        return computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: false,
        });
      },
      () =>
        computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: true,
          construction: { mode: "mine" },
        }),
      () =>
        computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: true,
          construction: {
            mode: "build",
            blueprintKey: "shed",
            blueprintName: "Crafting shed",
            rotation: 0,
          },
        }),
      () =>
        computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: true,
          matterManipulatorActive: true,
          construction: { mode: "dismantle" },
        }),
      () =>
        computeTargetPreview({
          state,
          pointerWorld: target,
          enabled: false,
          matterManipulatorActive: true,
          construction: { mode: "dismantle" },
        }),
    ];

    const results = sequence.map((step) => step());
    expect(results.slice(0, 7).map((item) => item?.intent)).toEqual([
      "pistol",
      "empty-move",
      "pickaxe",
      "watering",
      "mm-mine",
      "mm-build",
      "mm-dismantle",
    ]);
    expect(results[7]).toBeNull();
  });
});
