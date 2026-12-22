import { beforeEach, describe, expect, it } from "vitest";
import { Game } from "../../core/game";
import { MonsterEntity } from "../../entities/monster-entity";
import { PlayerEntity } from "../../entities/player-entity";
import {
  CommandData,
  CommandType,
  EntityKind,
  EventType,
  GameState,
  HOLE_FALL_DAMAGE,
  ItemType,
  MonsterType,
  Player,
  TileType,
} from "../../types";
import { setPositionFromGrid } from "../../utils/helpers";
import { RNG } from "../../utils/rng";
import { setStateTile } from "../../utils/state-tiles";
import { resolveCommand } from "./commands";
import { processEventQueue } from "./events";
import { applyFallLandingDamage } from "./falling";
import { pushEvent } from "./sim-helpers";

function start(depth = 1): { game: Game; state: GameState; player: Player } {
  const game = new Game({ mode: "offline", worldSeed: 17 });
  game.reset(depth);
  const state = game.getState();
  state.entityManager.destroyWhere(({ kind }) => kind !== EntityKind.PLAYER);
  state.options.fov = false;
  // Stand on open floor away from the stairs.
  const { x, y } = openCell(state);
  setPositionFromGrid(state.player, x, y);
  return { game, state, player: state.player };
}

/** A walkable cell whose right-hand neighbor is walkable, plain floor too. */
function openCell(state: GameState): { x: number; y: number } {
  const plain = (x: number, y: number): boolean =>
    state.tiles.getTile(x, y) === TileType.FLOOR &&
    !state.signs.some(
      (sign) => Math.abs(sign.x - x) + Math.abs(sign.y - y) < 3,
    );
  for (let y = 2; y < state.mapHeight - 2; y++)
    for (let x = 2; x < state.mapWidth - 2; x++)
      if (plain(x, y) && plain(x + 1, y)) return { x, y };
  throw new Error("Expected open floor");
}

function kill(state: GameState, player: Player, sourceId?: string): void {
  pushEvent(state, {
    type: EventType.DAMAGE,
    data: { type: "DAMAGE", targetId: player.id, amount: 9999, sourceId },
  });
  processEventQueue(state);
}

function act(
  state: GameState,
  actor: Player,
  type: CommandType,
  data: CommandData,
): void {
  resolveCommand(state, {
    id: "test",
    tick: state.sim.nowTick,
    actorId: actor.id,
    type,
    data,
    priority: 0,
    source: "PLAYER",
  });
  processEventQueue(state);
}

function read(state: GameState, actor: Player, x: number, y: number): void {
  act(state, actor, CommandType.INTERACT, { type: "INTERACT", x, y });
}

function remove(state: GameState, actor: Player, memorialId: string): void {
  act(state, actor, CommandType.REMOVE_MEMORIAL, {
    type: "REMOVE_MEMORIAL",
    memorialId,
  });
}

describe("gravestones", () => {
  beforeEach(() => RNG.reseed(424242));

  it("records one public, non-blocking stone even with empty pockets", () => {
    const { state, player } = start();
    player.displayName = "Ada";
    player.score = 40;
    player.inventorySlots = player.inventorySlots.map(() => ({ type: null }));
    player.itemCounts = {};
    player.ammo = player.ammoReserve = player.grenades = 0;
    player.keys = player.landMines = 0;
    state.sim.nowTick = 77;
    const rat = new MonsterEntity(
      player.gridX + 1,
      player.gridY,
      MonsterType.RAT,
      1,
    );
    state.entityManager.spawn(rat);
    const { gridX: x, gridY: y } = player;

    kill(state, player, rat.id);
    kill(state, player, rat.id);

    expect(state.entityManager.items).toHaveLength(0);
    expect(state.memorials).toEqual([
      {
        id: `memorial:${player.id}:77`,
        playerId: player.id,
        name: "Ada",
        cause: "Felled by a rat",
        x,
        y,
        tick: 77,
        clockTicks: state.clock.ticks,
        depth: 1,
        score: 40,
      },
    ]);
    expect(state.tiles.passable(x, y)).toBe(true);
  });

  it("marks a fatal fall on the landing plane", () => {
    const { state, player } = start(2);
    player.hp = HOLE_FALL_DAMAGE;
    player.fallDistance = 1;
    applyFallLandingDamage(state, player);
    processEventQueue(state);
    expect(state.memorials).toMatchObject([
      { cause: "Fell 1 floor", depth: 2, x: player.gridX, y: player.gridY },
    ]);
  });

  it("names the black pill, and never records a death that god mode stops", () => {
    const { state, player } = start();
    state.options.godMode = true;
    kill(state, player);
    expect(state.memorials).toHaveLength(0);

    player.inventorySlots[0] = { type: ItemType.BLACK_PILL };
    player.selectedBarSlot = 0;
    act(state, player, CommandType.USE_ITEM, {
      type: "USE_ITEM",
      dx: 1,
      dy: 0,
    });
    expect(state.memorials).toMatchObject([
      { cause: "Swallowed a black pill" },
    ]);
  });

  it("settles one stone when the player respawns ahead of a deferred event", () => {
    const { game, state, player } = start(2);
    const { gridX: x, gridY: y } = player;
    player.hp = HOLE_FALL_DAMAGE;
    player.fallDistance = 1;
    applyFallLandingDamage(state, player);

    expect(game.respawnPlayer()).toBe(true);
    processEventQueue(state);

    expect(state.memorials).toMatchObject([{ x, y, cause: "Fell 1 floor" }]);
    expect(player.hp).toBeGreaterThan(0);
    expect(player.inventoryDroppedOnDeath).toBe(false);
  });

  it("groups repeated deaths on one cell and outlives the loot", () => {
    const { game, state, player } = start();
    const { gridX: x, gridY: y } = player;
    for (let death = 0; death < 2; death++) {
      setPositionFromGrid(player, x, y);
      kill(state, player);
      game.respawnPlayer();
    }
    state.entityManager.destroyWhere(({ kind }) => kind === EntityKind.ITEM);
    setPositionFromGrid(player, x + 1, y);
    read(state, player, x, y);

    const view = game.getSignView();
    expect(view?.title).toBe("2 Gravestones");
    expect(view?.memorial?.entries[0].text).toContain("Spring 1, year 1");
    expect(view?.memorial?.entries.map((entry) => entry.owned)).toEqual([
      true,
      true,
    ]);
    expect(new Set(state.memorials.map(({ id }) => id)).size).toBe(2);
  });

  it("survives save and load on active and sleeping planes", () => {
    const { game, state, player } = start();
    kill(state, player);
    game.respawnPlayer();
    const stones = structuredClone(state.memorials);

    const reloaded = new Game({ mode: "offline" });
    reloaded.deserialize(JSON.parse(JSON.stringify(game.serialize())));
    expect(reloaded.getState().memorials).toEqual(stones);

    reloaded.descend();
    expect(reloaded.getState().memorials).toEqual([]);
    const asleep = new Game({ mode: "offline" });
    asleep.deserialize(JSON.parse(JSON.stringify(reloaded.serialize())));
    asleep.ascend();
    expect(asleep.getState().depth).toBe(1);
    expect(asleep.getState().memorials).toEqual(stones);
  });

  it("rejects a stone outside its plane", () => {
    const { game, state, player } = start();
    kill(state, player);
    const save = game.serialize();
    save.memorials[0].x = state.mapWidth;
    expect(() => new Game().deserialize(save)).toThrow("outside the world");
  });

  it("only lets the remembered player remove a stone, and updates open readers", () => {
    const { game, state, player } = start();
    const { gridX: x, gridY: y } = player;
    kill(state, player);
    game.respawnPlayer();
    setPositionFromGrid(player, x + 1, y);
    const visitor = new PlayerEntity(x + 1, y);
    state.players.push(visitor);
    state.entityManager.spawn(visitor);
    const [{ id }] = state.memorials;

    read(state, visitor, x, y);
    read(state, player, x, y);
    expect(
      state.activeSignViews.get(visitor.id)?.memorial?.entries[0].owned,
    ).toBe(false);

    remove(state, visitor, id);
    expect(state.memorials).toHaveLength(1);

    setPositionFromGrid(player, x + 5, y);
    remove(state, player, id);
    expect(state.memorials).toHaveLength(1);

    setPositionFromGrid(player, x + 1, y);
    remove(state, player, id);
    expect(state.memorials).toHaveLength(0);
    expect(state.activeSignViews.size).toBe(0);
  });

  it("leaves a door usable and stays readable from underfoot", () => {
    const { game, state, player } = start();
    const { gridX: x, gridY: y } = player;
    kill(state, player);
    game.respawnPlayer();
    setStateTile(state, x, y, TileType.DOOR_OPEN);
    setPositionFromGrid(player, x + 1, y);

    read(state, player, x, y);
    expect(state.tiles.getTile(x, y)).toBe(TileType.DOOR_CLOSED);
    expect(game.getSignView()).toBeUndefined();

    read(state, player, x, y);
    setPositionFromGrid(player, x, y);
    read(state, player, x + 1, y);
    expect(game.getSignView()?.title).toBe("Gravestone");
  });

  it("releases a reader held open by someone who dies", () => {
    const { game, state, player } = start();
    const { gridX: x, gridY: y } = player;
    kill(state, player);
    game.respawnPlayer();
    setPositionFromGrid(player, x + 1, y);
    read(state, player, x, y);
    expect(game.getSignView()).toBeDefined();
    kill(state, player);
    expect(game.getSignView()).toBeUndefined();
  });
});
