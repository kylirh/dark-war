/** Shared construction preview, authoritative placement and whole-object recovery. */
import { BLUEPRINTS, buildingCells, MASK_VERSION } from "../content/buildings";
import { itemName } from "../content/item-defs";
import { SoundEffect } from "../content/sound-effects";
import {
  FixtureType,
  GroundType,
  registerBuilding,
  StructureType,
} from "../core/world-semantics";
import { Command, EntityKind, GameState, MonsterType, Player } from "../types";
import { addToInventory, consumeItem } from "../utils/inventory";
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

/** Search from the new entrance with the proposed solid cells already blocked. */
function canReachEntrance(
  state: GameState,
  player: Player,
  cells: ReturnType<typeof buildingCells>,
): boolean {
  const approach = cells.find((c) => !c.solid);
  if (!approach) return true;
  const plane = state.worldPlane;
  const visited = new Set(
    cells.filter((c) => c.solid).map((c) => plane.indexFor(c.x, c.y)),
  );
  const queue = [plane.indexFor(approach.x, approach.y)];
  visited.add(queue[0]);
  for (let i = 0; i < queue.length; i++) {
    const x = queue[i] % plane.width,
      y = Math.floor(queue[i] / plane.width);
    if (x === player.gridX && y === player.gridY) return true;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const nx = wrapValue(x + dx, plane.width),
          ny = wrapValue(y + dy, plane.height);
        const index = plane.indexFor(nx, ny);
        if (visited.has(index) || !plane.canTraverse(x, y, nx, ny, true))
          continue;
        visited.add(index);
        queue.push(index);
      }
  }
  return false;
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
    !canReachEntrance(state, player, cells)
  ) {
    for (const cell of result.cells)
      cell.reason = "Leave a path to the entrance.";
  }
  result.reason = result.cells.find((c) => c.reason)?.reason;
  return result;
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
    consumeItem(player, spec.material, spec.count);
    for (const cell of buildingCells(placement, plane.width, plane.height)) {
      if (cell.solid)
        editStateCell(state, cell.x, cell.y, {
          structure: StructureType.BUILDING,
        });
      if (cell.bench)
        state.signs.push({
          id: placement.id,
          definitionId: "settlement.crafting-bench",
          x: cell.x,
          y: cell.y,
        });
    }
    registerBuilding(plane, placement);
    notify(spec.name + " built.");
  } else {
    const index = plane.indexFor(x, y);
    const placement = plane.reservations.get(index);
    if (
      !placement ||
      placement.id !== data.buildingId ||
      !withinManipulatorReach(state, player, x, y) ||
      !visible(state, player, index)
    ) {
      notify("Target a nearby visible structure.");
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
    plane.buildingRevision++;
    state.signs = state.signs.filter((s) => s.id !== placement.id);
    for (const [id, view] of state.activeSignViews)
      if (view.id === placement.id) state.activeSignViews.delete(id);
    notify(spec.name + " dismantled. Materials returned.");
  }
  state.pendingSounds.push({ effect: SoundEffect.REPAIR });
  state.mapDirty = true;
  return true;
}
