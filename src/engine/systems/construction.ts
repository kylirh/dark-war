/** Shared construction preview, authoritative placement and whole-object recovery. */
import { BLUEPRINTS, buildingCells, MASK_VERSION } from "../content/buildings";
import { itemName } from "../content/item-defs";
import { SoundEffect } from "../content/sound-effects";
import { queueTileSound } from "../utils/sound-cues";
import {
  FixtureType,
  GroundType,
  prepareBuilding,
  StructureType,
} from "../core/world-semantics";
import { Command, EntityKind, GameState, MonsterType, Player } from "../types";
import {
  addToInventory,
  canAddToInventory,
  consumeItem,
} from "../utils/inventory";
import { emitPlayerAlert } from "../utils/player-alerts";
import { editStateCell } from "../utils/state-tiles";
import { wrapDelta, wrapValue } from "../utils/wrap";
import { MATTER_MANIPULATOR_RANGE } from "./simulation/constants";
import { craftingIngredientCount } from "./simulation/crafting";
import { protectRepairSite } from "./vehicle-recovery";

interface PreviewCell {
  x: number;
  y: number;
  reason?: string;
}
export interface BuildingPreview {
  blueprint: string;
  rotation: number;
  x: number;
  y: number;
  cells: PreviewCell[];
  reason?: string;
}

/** Chebyshev reach across either surface seam, bounded indoors. */
export function withinManipulatorReach(
  state: GameState,
  player: Player,
  x: number,
  y: number,
): boolean {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !state.tiles.inBounds(x, y)
  )
    return false;
  const wraps = state.levelKind === "outside";
  return (
    Math.max(
      Math.abs(wrapDelta(player.gridX, x, wraps ? state.mapWidth : 0)),
      Math.abs(wrapDelta(player.gridY, y, wraps ? state.mapHeight : 0)),
    ) <= MATTER_MANIPULATOR_RANGE
  );
}

function visible(state: GameState, player: Player, index: number): boolean {
  return (
    !state.options.fov ||
    (state.visibilityByPlayer.get(player.id) ?? state.visible).has(index)
  );
}

/** Include actors partly inside a tile even when their centers are next door. */
function occupied(state: GameState, x: number, y: number): boolean {
  return state.entities.some((entity) => {
    if (entity.kind === EntityKind.BULLET || entity.kind === EntityKind.VEHICLE)
      return false;
    const dx = Math.max(
      0,
      Math.abs(wrapDelta(x * 32 + 16, entity.worldX, state.mapWidth * 32)) - 16,
    );
    const dy = Math.max(
      0,
      Math.abs(wrapDelta(y * 32 + 16, entity.worldY, state.mapHeight * 32)) -
        16,
    );
    const radius =
      entity.kind === EntityKind.PLAYER
        ? 8
        : entity.kind === EntityKind.MONSTER
          ? entity.type === MonsterType.TRI_CORNE
            ? 12
            : 7
          : 6;
    return dx * dx + dy * dy < radius * radius;
  });
}

function cellProblem(
  state: GameState,
  player: Player,
  x: number,
  y: number,
  elevation: number,
): string | undefined {
  const plane = state.worldPlane;
  const i = plane.indexFor(x, y);
  if (!visible(state, player, i)) return "Move closer to see the whole site.";
  if (plane.reservations.has(i)) return "Already reserved.";
  if (
    state.portals.some((p) => p.source.x === x && p.source.y === y) ||
    state.signs.some((s) => s.x === x && s.y === y) ||
    (state.playerStart[0] === x && state.playerStart[1] === y) ||
    protectRepairSite(state, x, y)
  )
    return "Keep access clear.";
  if (state.memorials.some((stone) => stone.x === x && stone.y === y))
    return "A gravestone stands here.";
  if (
    plane.layers.fixture[i] !== FixtureType.NONE ||
    plane.layers.structure[i] !== StructureType.NONE ||
    plane.plots.has(i)
  )
    return "Clear the site first.";
  if (
    !plane.passable(x, y) ||
    plane.layers.ground[i] === GroundType.HOLE ||
    plane.layers.damage[i]
  )
    return "Needs dry, intact ground.";
  if (plane.layers.elevation[i] !== elevation) return "Level the ground first.";
  if (occupied(state, x, y)) return "Something is in the way.";
  return undefined;
}

/** All walkable exits from a connected footprint must remain connected.
 * Stop as soon as the local perimeter and any approach have been reached.
 */
function preservesAccess(
  state: GameState,
  player: Player,
  cells: ReturnType<typeof buildingCells>,
): boolean {
  const plane = state.worldPlane;
  const blocked = new Set(
    cells.filter((c) => c.solid).map((c) => plane.indexFor(c.x, c.y)),
  );
  const exits = new Set<number>();
  const neighbors = (
    x: number,
    y: number,
    visit: (index: number) => void,
  ): void => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = wrapValue(x + dx, plane.width),
          ny = wrapValue(y + dy, plane.height);
        const index = plane.indexFor(nx, ny);
        if (!blocked.has(index) && plane.canTraverse(x, y, nx, ny, true))
          visit(index);
      }
  };
  for (const cell of cells) {
    if (cell.solid) neighbors(cell.x, cell.y, (i) => exits.add(i));
    else exits.add(plane.indexFor(cell.x, cell.y));
  }
  if (!exits.size) return false;
  const queue: number[] = [];
  const visit = (index: number): void => {
    blocked.add(index);
    exits.delete(index);
    queue.push(index);
  };
  visit(plane.indexFor(player.gridX, player.gridY));
  for (let i = 0; i < queue.length && exits.size; i++) {
    neighbors(
      queue[i] % plane.width,
      Math.floor(queue[i] / plane.width),
      visit,
    );
  }
  return !exits.size;
}

/** Validate without mutating inventory, terrain or the placement index. */
export function previewBuilding(
  state: GameState,
  player: Player,
  blueprint: string,
  rotation: number,
  x: number,
  y: number,
): BuildingPreview {
  const result: BuildingPreview = { blueprint, rotation, x, y, cells: [] };
  const spec = BLUEPRINTS.find(
    (b) => b.key === blueprint && b.rotations.includes(rotation),
  );
  if (!spec) return { ...result, reason: "Unknown building or orientation." };
  const plane = state.worldPlane;
  const cells = buildingCells(result, plane.width, plane.height);
  const elevation = plane.layers.elevation[plane.indexFor(x, y)];
  let reason: string | undefined;
  if (!player.hasMatterManipulator) reason = "Equip a Matter Manipulator.";
  else if (state.levelKind !== "outside") reason = "Build outdoors.";
  else if (!withinManipulatorReach(state, player, x, y))
    reason = "That's out of reach.";
  else if (craftingIngredientCount(player, spec.material) < spec.count)
    reason = `Need ${spec.count} × ${itemName(spec.material)}.`;
  result.cells = cells.map(({ x, y }) => ({
    x,
    y,
    reason: reason ?? cellProblem(state, player, x, y, elevation),
  }));
  if (
    !result.cells.some((c) => c.reason) &&
    !preservesAccess(state, player, cells)
  ) {
    for (const cell of result.cells)
      cell.reason = "Leave a path around the building.";
  }
  result.reason = result.cells.find((c) => c.reason)?.reason;
  return result;
}

/** A player can target the whole object when any solid part is visible. */
export function dismantleProblem(
  state: GameState,
  player: Player,
  x: number,
  y: number,
  buildingId: string,
): string | undefined {
  const plane = state.worldPlane;
  const placement = plane.reservations.get(plane.indexFor(x, y));
  if (!placement || placement.id !== buildingId)
    return "Target a nearby structure.";
  if (!withinManipulatorReach(state, player, x, y))
    return "That's out of reach.";
  if (
    !buildingCells(placement, plane.width, plane.height).some(
      (c) => c.solid && visible(state, player, plane.indexFor(c.x, c.y)),
    )
  )
    return "Move closer to see it.";
  const spec = BLUEPRINTS.find((b) => b.key === placement.blueprint)!;
  if (!canAddToInventory(player, spec.material))
    return "Make room for the recovered materials.";
  return undefined;
}

/** Resolve in command order. No mutation occurs until all requirements pass. */
export function resolveConstruction(state: GameState, cmd: Command): boolean {
  const player = state.entityManager.getById(cmd.actorId);
  const data = cmd.data;
  if (
    player?.kind !== EntityKind.PLAYER ||
    !player.hasMatterManipulator ||
    (data.type !== "BUILD" && data.type !== "DISMANTLE")
  )
    return false;
  const notify = (message: string): void => {
    emitPlayerAlert(state, message, { audiencePlayerIds: [player.id] });
  };
  const { tileX: x, tileY: y } = data;
  const plane = state.worldPlane;
  if (data.type === "BUILD") {
    const preview = previewBuilding(
      state,
      player,
      data.blueprint,
      data.rotation,
      x,
      y,
    );
    if (preview.reason) {
      notify(preview.reason);
      return false;
    }
    const spec = BLUEPRINTS.find((b) => b.key === data.blueprint)!;
    const placement = {
      id: cmd.id,
      blueprint: spec.key,
      x,
      y,
      rotation: data.rotation,
      version: MASK_VERSION,
    };
    if (plane.buildings.has(placement.id)) return false;
    const commit = prepareBuilding(plane, placement, "place");
    consumeItem(player, spec.material, spec.count);
    for (const cell of buildingCells(placement, plane.width, plane.height)) {
      if (cell.solid)
        editStateCell(state, cell.x, cell.y, {
          structure: StructureType.BUILDING,
        });
      if (cell.bench)
        state.signs.push({
          id: placement.id,
          definitionId: "settlement.crafting-shed",
          x: cell.x,
          y: cell.y,
        });
    }
    commit();
    queueTileSound(state, SoundEffect.BUILD_STRUCTURE, x, y);
    notify(spec.name + " built.");
  } else {
    const index = plane.indexFor(x, y);
    const placement = plane.reservations.get(index);
    const problem = dismantleProblem(state, player, x, y, data.buildingId);
    if (!placement || problem) {
      notify(problem ?? "Target a nearby structure.");
      return false;
    }
    const spec = BLUEPRINTS.find((b) => b.key === placement.blueprint)!;
    if (!addToInventory(player, spec.material)) {
      notify("Make room for the recovered materials.");
      return false;
    }
    player.itemCounts[spec.material] =
      (player.itemCounts[spec.material] ?? 0) + spec.count;
    for (const cell of buildingCells(placement, plane.width, plane.height)) {
      plane.reservations.delete(plane.indexFor(cell.x, cell.y));
      if (cell.solid)
        editStateCell(state, cell.x, cell.y, { structure: StructureType.NONE });
    }
    plane.buildings.delete(placement.id);
    plane.buildingSnapshot = undefined;
    plane.buildingRevision++;
    state.signs = state.signs.filter((s) => s.id !== placement.id);
    for (const [id, view] of state.activeSignViews)
      if (view.id === placement.id) state.activeSignViews.delete(id);
    queueTileSound(state, SoundEffect.DISMANTLE, x, y);
    notify(spec.name + " dismantled. Materials returned.");
  }
  state.mapDirty = true;
  return true;
}
