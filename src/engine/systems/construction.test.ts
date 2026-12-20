/** End-to-end surface edits through the same commands used by both hosts. */
import { describe, expect, it } from "vitest";
import { spawnLooseItem } from "../utils/drop-item";
import { ItemEntity } from "../entities/item-entity";
import { Game } from "../core/game";
import { buildingCells, BLUEPRINTS, MASK_VERSION } from "../content/buildings";
import {
  CommandData,
  CommandType,
  EntityKind,
  ItemType,
  TileType,
} from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { addToInventory } from "../utils/inventory";
import { applyWallDamageAt } from "../utils/walls";
import { editStateCell } from "../utils/state-tiles";
import {
  GroundType,
  FixtureType,
  StructureType,
} from "../core/world-semantics";
import { enqueueCommand, resolveCommand } from "./simulation/commands";
import { useFarmItem } from "./simulation/farming";
import { previewBuilding, withinManipulatorReach } from "./construction";
import { findReadableSign } from "./simulation/signs";

function setup(): Game {
  const game = new Game({ mode: "offline" });
  game.reset(0);
  const s = game.getState();
  s.options.fov = false;
  s.player.hasMatterManipulator = true;
  setPositionFromGrid(s.player, 0, 4);
  s.entityManager.destroyWhere(
    (e) =>
      e.kind !== EntityKind.PLAYER &&
      e.kind !== EntityKind.VEHICLE &&
      (e.gridX < 7 || e.gridX > 120),
  );
  for (let x = -6; x <= 6; x++)
    for (let y = -6; y <= 6; y++)
      editStateCell(s, (x + 128) % 128, (y + 72) % 72, {
        ground: GroundType.GRASS,
        fixture: FixtureType.NONE,
        structure: StructureType.NONE,
        elevation: 0,
        damage: 0,
      });
  for (const material of [ItemType.TREE_ITEM, ItemType.BUILDING_BLOCK]) {
    addToInventory(s.player, material);
    s.player.itemCounts[material] = 6;
  }
  return game;
}
function act(game: Game, data: CommandData): void {
  const s = game.getState();
  resolveCommand(s, {
    data,
    type: data.type as CommandType,
    id: crypto.randomUUID(),
    source: "PLAYER",
    actorId: s.player.id,
    priority: 0,
    tick: s.sim.nowTick,
  });
}
const build = {
  type: "BUILD",
  tileX: 0,
  tileY: 0,
  rotation: 0,
  blueprint: "shed",
} as const;
describe("Matter Manipulator construction", () => {
  it("compiles each allowed pose to a distinct set of cells on a wrapped plane", () => {
    for (const b of BLUEPRINTS)
      for (const rotation of b.rotations) {
        const cells = buildingCells(
          { blueprint: b.key, rotation, x: 0, y: 0 },
          128,
          72,
        );
        expect(new Set(cells.map((c) => c.x + 128 * c.y)).size).toBe(
          cells.length,
        );
        expect(
          cells.every((c) => c.x >= 0 && c.x < 128 && c.y >= 0 && c.y < 72),
        ).toBe(true);
        if (b.key === "shed")
          expect(cells.filter((c) => !c.solid)).toHaveLength(1);
      }
  });
  it("marks only conflicting cells, with no partial spending or terrain changes", () => {
    const game = setup(),
      s = game.getState();
    editStateCell(s, 127, 71, { ground: GroundType.WATER_SHALLOW });
    editStateCell(s, 1, 0, { elevation: 1 });
    const snapshot = game.serialize().plane;
    const preview = previewBuilding(s, s.player, "shed", 0, 0, 0);
    expect(preview.cells.filter((c) => c.reason)).toHaveLength(2);
    act(game, build);
    expect(game.serialize().plane).toEqual(snapshot);
    expect(s.player.itemCounts[ItemType.TREE_ITEM]).toBe(6);
  });
  it("rechecks occupancy on click, including an actor straddling the edge", () => {
    const game = setup(),
      s = game.getState();
    expect(
      previewBuilding(s, s.player, "shed", 0, 0, 0).reason,
    ).toBeUndefined();
    s.player.worldY = 65;
    act(game, build);
    expect(s.worldPlane.buildings.size).toBe(0);
  });
  it("reserves the approach, provides a bench, survives saves and refunds only once", () => {
    const game = setup(),
      s = game.getState();
    act(game, build);
    expect(s.worldPlane.reservations.size).toBe(7);
    expect(s.tiles.passable(0, 1)).toBe(true);
    expect(s.tiles.passable(127, 71)).toBe(false);
    expect(s.player.itemCounts[ItemType.TREE_ITEM]).toBe(4);
    expect(applyWallDamageAt(s, 1, 1, 100)).toBe(false);
    for (const data of [
      { type: "MINE", tileX: 127, tileY: 71 },
      { type: "SHAPE_TERRAIN", tileX: 0, tileY: 1, delta: 1 },
      { type: "PLACE_BLOCK", tileX: 0, tileY: 1, itemType: ItemType.TREE_ITEM },
    ] as const)
      act(game, data);
    expect(s.worldPlane.layers.elevation[128]).toBe(0);
    expect(s.tiles.getTile(127, 71)).toBe(TileType.BUILDING);
    expect(s.tiles.getTile(0, 1)).toBe(TileType.GRASS);
    setPositionFromGrid(s.player, 0, 2);
    useFarmItem(s, s.player, ItemType.HOE, 0, 1);
    expect(s.worldPlane.plots.has(128)).toBe(false);
    const saved = game.serialize();
    const restored = new Game({ mode: "offline" });
    restored.deserialize(saved);
    const r = restored.getState();
    expect(r.worldPlane.reservations.size).toBe(7);
    setPositionFromGrid(r.player, 0, 1);
    r.options.fov = false;
    const sign = findReadableSign(r, r.player, 0, 0);
    expect(sign?.definitionId).toBe("settlement.crafting-shed");
    const remove = {
      type: "DISMANTLE",
      tileX: 127,
      tileY: 71,
      buildingId: sign!.id,
    } as const;
    act(restored, remove);
    act(restored, remove);
    expect(r.worldPlane.reservations.size).toBe(0);
    expect(r.signs.some((s) => s.id === sign!.id)).toBe(false);
    expect(r.tiles.getTile(127, 71)).toBe(TileType.GRASS);
    expect(r.player.itemCounts[ItemType.TREE_ITEM]).toBe(6);
    saved.plane.buildings![0].version = MASK_VERSION + 1;
    expect(() => restored.deserialize(saved)).toThrow(/building/);
  });
  it("retains sleeping structures across portal travel and saves", () => {
    const game = setup();
    act(game, { ...build, blueprint: "tower" });
    game.descend();
    const saved = game.serialize();
    game.deserialize(saved);
    game.ascend();
    expect(game.getState().worldPlane.reservations.size).toBe(9);
  });
  it("rejects unseen, unowned, unreachable and invalid poses", () => {
    const game = setup(),
      s = game.getState();
    expect(withinManipulatorReach(s, s.player, 127, 71)).toBe(true);
    expect(withinManipulatorReach(s, s.player, 128, 71)).toBe(false);
    expect(
      previewBuilding(s, s.player, "shed", 0, 7, 0).cells.every(
        (c) => !!c.reason,
      ),
    ).toBe(true);
    s.options.fov = true;
    s.visibilityByPlayer.set(s.player.id, new Set());
    act(game, build);
    s.options.fov = false;
    act(game, { ...build, rotation: 9 });
    s.player.hasMatterManipulator = false;
    act(game, build);
    s.player.hasMatterManipulator = true;
    s.player.itemCounts[ItemType.TREE_ITEM] = 1;
    act(game, build);
    expect(s.worldPlane.buildings.size).toBe(0);
  });
});

it("does not wall off a one-cell path to an existing approach", () => {
  const game = setup(),
    s = game.getState();
  act(game, build);
  for (const x of [127, 1])
    for (const y of [1, 2]) {
      editStateCell(s, x, y, { structure: StructureType.WALL });
    }
  const preview = previewBuilding(s, s.player, "cedar", 0, 0, 2);
  expect(preview.reason).toContain("path");
});

it("allows recovery from a partially visible building, preserving spawn on load", () => {
  const game = setup(),
    s = game.getState();
  act(game, build);
  const id = s.worldPlane.buildings.keys().next().value!;
  s.options.fov = true;
  s.visibilityByPlayer.set(s.player.id, new Set([127]));
  const remove = {
    type: "DISMANTLE",
    buildingId: id,
    tileX: 0,
    tileY: 0,
  } as const;
  act(game, remove);
  expect(s.worldPlane.buildings.size).toBe(0);
  game.deserialize(game.serialize());
  expect(game.getState().playerStart).toEqual(s.playerStart);
});

it("queues a non-edit action behind a drag without replacing either", () => {
  const s = setup().getState();
  s.sim.mode = "REALTIME";
  const tick = s.sim.nowTick;
  const base = {
    actorId: s.player.id,
    tick,
    priority: 0,
    source: "PLAYER",
  } as const;
  for (const x of [1, 2])
    enqueueCommand(s, {
      ...base,
      type: CommandType.MINE,
      data: { type: "MINE", tileX: x, tileY: 0 },
    });
  enqueueCommand(s, {
    ...base,
    type: CommandType.RELOAD,
    data: { type: "RELOAD" },
  });
  expect(
    [0, 1, 2].map((i) => s.commandsByTick.get(tick + i)?.[0].type),
  ).toEqual(["MINE", "MINE", "RELOAD"]);
});

it("keeps loose loot off the workbench and the reserved approach", () => {
  const game = setup(),
    s = game.getState();
  act(game, build);
  for (const y of [0, 1]) {
    const item = new ItemEntity(0, y, ItemType.ROCK);
    spawnLooseItem(s, item);
    expect(
      s.worldPlane.reservations.has(
        s.worldPlane.indexFor(item.gridX, item.gridY),
      ),
    ).toBe(false);
    expect(s.tiles.passable(item.gridX, item.gridY)).toBe(true);
  }
});
