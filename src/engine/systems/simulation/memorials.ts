/**
 * Server-authoritative gravestones: one lasting record per player death.
 *
 * Memorials are independent of dropped loot, never affect collision, and stay
 * on their plane until the player they remember removes them.
 */

import {
  EntityKind,
  EventData,
  GameState,
  Memorial,
  MemorialEntryView,
  Monster,
  Player,
  SignView,
  TileType,
} from "../../types";
import { emitPlayerAlert } from "../../utils/player-alerts";
import { wrapDelta, wrapValue } from "../../utils/wrap";
import { getWorldTime } from "../../core/world-clock";

const UNNAMED_PLAYER = "An unnamed wanderer";

const EPITAPHS = [
  "The garden remembers.",
  "They left this place better than they found it.",
  "Gone ahead to scout a kinder road.",
  "Something green will grow here.",
  "Back soon, probably.",
] as const;

/** Describe the killing blow while its source can still be looked up. */
export function describeDeathCause(
  state: GameState,
  playerId: string,
  damage: Extract<EventData, { type: "DAMAGE" }>,
): string {
  if (damage.fromExplosion) return "Caught in an explosion";
  if (damage.sourceId === playerId) return "Undone by their own hand";
  const source = damage.sourceId
    ? state.entityManager.getById(damage.sourceId)
    : undefined;
  if (source?.kind === EntityKind.PLAYER) {
    return `Felled by ${(source as Player).displayName ?? "another wanderer"}`;
  }
  if (source?.kind === EntityKind.MONSTER) {
    const monster = source as Monster;
    return `Felled by ${monster.name ?? withArticle(monster.type)}`;
  }
  return damage.attack === "projectile"
    ? "Struck by a stray shot"
    : "Lost to an accident";
}

/** Raise a stone where the player fell. Call once per death. */
export function recordMemorial(
  state: GameState,
  player: Player,
  cause = "Cause unknown",
): Memorial {
  const tick = state.sim.nowTick;
  const base = `memorial:${player.id}:${tick}`;
  let id = base;
  for (let n = 2; state.memorials.some((stone) => stone.id === id); n++) {
    id = `${base}:${n}`;
  }
  const memorial: Memorial = {
    id,
    playerId: player.id,
    name: player.displayName ?? UNNAMED_PLAYER,
    cause,
    x: wrapValue(player.gridX, state.mapWidth),
    y: wrapValue(player.gridY, state.mapHeight),
    tick,
    clockTicks: state.clock.ticks,
    depth: state.depth,
    score: player.score,
  };
  state.memorials.push(memorial);
  refreshMemorialViews(state);
  return memorial;
}

/** Find the stones on a cell the player is beside or standing on and can see. */
export function findReadableMemorials(
  state: GameState,
  player: Player,
  x: number,
  y: number,
): Memorial[] {
  const wraps = state.levelKind === "outside";
  const targetX = wraps ? wrapValue(x, state.mapWidth) : x;
  const targetY = wraps ? wrapValue(y, state.mapHeight) : y;
  const deltaX = wraps
    ? wrapDelta(player.gridX, targetX, state.mapWidth)
    : targetX - player.gridX;
  const deltaY = wraps
    ? wrapDelta(player.gridY, targetY, state.mapHeight)
    : targetY - player.gridY;
  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) > 1) return [];
  if (state.options.fov) {
    const visible = state.visibilityByPlayer.get(player.id) ?? state.visible;
    if (!visible.has(targetX + targetY * state.mapWidth)) return [];
  }
  return memorialsAt(state, targetX, targetY);
}

/** Open the private reader for every stone on one cell. */
export function readMemorials(
  state: GameState,
  player: Player,
  x: number,
  y: number,
): boolean {
  const stones = findReadableMemorials(state, player, x, y);
  if (stones.length === 0) return false;
  state.activeSignViews.set(player.id, memorialView(stones, player.id));
  return true;
}

/** Remove one stone. Only the remembered player may, and only within reach. */
export function removeMemorial(
  state: GameState,
  player: Player,
  memorialId: string,
): boolean {
  const memorial = state.memorials.find(({ id }) => id === memorialId);
  if (
    !memorial ||
    memorial.playerId !== player.id ||
    player.hp <= 0 ||
    !findReadableMemorials(state, player, memorial.x, memorial.y).includes(
      memorial,
    )
  ) {
    return false;
  }
  state.memorials = state.memorials.filter((stone) => stone !== memorial);
  refreshMemorialViews(state);
  emitPlayerAlert(state, "You clear the gravestone away.", {
    audiencePlayerIds: [player.id],
  });
  return true;
}

/** Doors, stairs, and holes keep their own interaction when a stone overlaps. */
export function memorialYieldsToTile(tile: TileType): boolean {
  return (
    tile === TileType.DOOR_CLOSED ||
    tile === TileType.DOOR_OPEN ||
    tile === TileType.DOOR_LOCKED ||
    tile === TileType.STAIRS_DOWN ||
    tile === TileType.STAIRS_UP ||
    tile === TileType.HOLE
  );
}

function memorialsAt(state: GameState, x: number, y: number): Memorial[] {
  return state.memorials.filter((stone) => stone.x === x && stone.y === y);
}

/** Keep open readers accurate when a stone on their cell comes or goes. */
function refreshMemorialViews(state: GameState): void {
  for (const [playerId, view] of state.activeSignViews) {
    if (!view.memorial) continue;
    const stones = memorialsAt(state, view.memorial.x, view.memorial.y);
    if (stones.length > 0) {
      state.activeSignViews.set(playerId, memorialView(stones, playerId));
    } else {
      state.activeSignViews.delete(playerId);
    }
  }
}

function memorialView(stones: readonly Memorial[], readerId: string): SignView {
  const [{ x, y }] = stones;
  const entries = stones.map(
    (stone): MemorialEntryView => ({
      id: stone.id,
      name: stone.name,
      text: memorialText(stone),
      owned: stone.playerId === readerId,
    }),
  );
  return {
    id: entries.map((entry) => entry.id).join("|"),
    title: stones.length === 1 ? "Gravestone" : `${stones.length} Gravestones`,
    text: EPITAPHS[stones[0].tick % EPITAPHS.length],
    artKey: "gravestone",
    memorial: { x, y, entries },
  };
}

function memorialText(stone: Memorial): string {
  const { season, dayOfSeason, year } = getWorldTime({
    clock: { ticks: stone.clockTicks },
  });
  const date = `${season[0].toUpperCase()}${season.slice(1)} ${dayOfSeason}, year ${year}`;
  const place = stone.depth > 0 ? `Sublevel ${stone.depth}` : "The surface";
  return `${stone.cause}.\n${place} · ${date} · Score ${stone.score}`;
}

function withArticle(type: string): string {
  const name = type.replace(/_/g, " ");
  return `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}
