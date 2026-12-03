/** Permanent surface population and individual tri-corne behavior. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Game } from "../../core/game";
import { ItemEntity } from "../../entities/item-entity";
import { MonsterEntity } from "../../entities/monster-entity";
import { PlayerEntity } from "../../entities/player-entity";
import {
  CELL_CONFIG,
  CommandType,
  EntityKind,
  EventData,
  EventType,
  GameState,
  ItemType,
  Monster,
  MonsterType,
  TileType,
} from "../../types";
import { transferEquipment } from "../../utils/equipment";
import { setPositionFromGrid } from "../../utils/helpers";
import { dropPlayerInventoryOnDeath } from "../../utils/player-respawn";
import { playerSpeed, PLAYER_BASE_SPEED } from "../../utils/player-stats";
import { RNG } from "../../utils/rng";
import { setStateTile } from "../../utils/state-tiles";
import { Physics } from "../physics";
import { generateAICommands, updateMonsterSteering } from "./ai";
import { resolveCommand } from "./commands";
import { TRI_CORNE_RAM_KNOCKBACK } from "./constants";
import { processEventQueue } from "./events";
import { pushEvent } from "./sim-helpers";
import { stepSimulationTick } from "./tick";

afterEach(() => vi.restoreAllMocks());

function triCornes(state: GameState): Monster[] {
  return state.entities.filter(
    (entity): entity is Monster =>
      entity.kind === EntityKind.MONSTER &&
      entity.type === MonsterType.TRI_CORNE,
  );
}

function field(): Game {
  const game = new Game({ worldSeed: 7 });
  game.reset(0);
  const state = game.getState();
  state.entityManager.destroyWhere(
    (entity) => entity.kind !== EntityKind.PLAYER,
  );
  for (let y = 58; y <= 71; y++) {
    for (let x = 3; x <= 24; x++) setStateTile(state, x, y, TileType.GRASS);
  }
  setPositionFromGrid(state.player, 20, 68);
  return game;
}

function animal(state: GameState, x: number, y: number): MonsterEntity {
  const monster = new MonsterEntity(x, y, MonsterType.TRI_CORNE, 0);
  monster.triCorne = { grazeReadyTick: 1000 };
  return state.entityManager.spawn(monster);
}

function hit(
  state: GameState,
  monster: Monster,
  amount: number,
  attack: "melee" | "projectile",
  fields: Partial<Extract<EventData, { type: "DAMAGE" }>> = {},
): void {
  pushEvent(state, {
    type: EventType.DAMAGE,
    data: {
      type: "DAMAGE",
      targetId: monster.id,
      amount,
      sourceId: state.player.id,
      attack,
      ...fields,
    },
  });
  processEventQueue(state);
}

function useSelectedItem(state: GameState): void {
  resolveCommand(state, {
    id: "use-active-item",
    tick: state.sim.nowTick,
    actorId: state.player.id,
    type: CommandType.USE_ITEM,
    data: { type: "USE_ITEM", dx: 0, dy: 0 },
    source: "PLAYER",
    priority: 1,
  });
}

describe("permanent tri-corne population", () => {
  it("starts with sixteen peaceful animals on grass outside and none on dungeon floors", () => {
    const game = new Game({ worldSeed: 7 });
    game.reset(0);
    const surface = game.getState();
    const herd = triCornes(surface);
    expect(herd).toHaveLength(16);
    expect(new Set(herd.map(({ id }) => id)).size).toBe(16);
    expect(
      Math.min(
        ...herd.map(({ gridX, gridY }) =>
          Math.hypot(
            gridX - surface.player.gridX,
            gridY - surface.player.gridY,
          ),
        ),
      ),
    ).toBeGreaterThan(8);
    expect(
      herd.every(
        ({ peaceful, gridX, gridY }) =>
          peaceful &&
          [TileType.GRASS, TileType.WEEDS].includes(
            surface.tiles.getTile(gridX, gridY),
          ),
      ),
    ).toBe(true);
    for (let floor = 1; floor <= 5; floor++) {
      game.descend();
      expect(game.getState().depth).toBe(floor);
      expect(triCornes(game.getState())).toHaveLength(0);
    }
    game.reset(8);
    expect(triCornes(game.getState())).toHaveLength(0);
  });

  it("keeps survivors after long absences, dungeon trips and saves without replacing losses", () => {
    const game = new Game();
    game.reset(0);
    const state = game.getState();
    const [lost] = triCornes(state);
    hit(state, lost, lost.hpMax, "projectile");
    const remaining = triCornes(state).map(({ id }) => id);
    expect(remaining).toHaveLength(15);
    setPositionFromGrid(state.player, 105, 10);
    state.sim.nowTick = 50000;
    stepSimulationTick(state);
    expect(triCornes(state).map(({ id }) => id)).toEqual(remaining);

    game.descend();
    game.deserialize(JSON.parse(JSON.stringify(game.serialize())));
    game.ascend();
    expect(triCornes(game.getState()).map(({ id }) => id)).toEqual(remaining);
    game.deserialize(JSON.parse(JSON.stringify(game.serialize())));
    expect(triCornes(game.getState()).map(({ id }) => id)).toEqual(remaining);
  });
});

describe("tri-corne behavior", () => {
  it("steps toward a short grazing target when its random timer allows it", () => {
    const state = field().getState();
    const first = animal(state, 7, 64);
    first.triCorne = {};
    vi.spyOn(RNG, "int").mockReturnValue(0);
    vi.spyOn(RNG, "chance").mockReturnValue(true);
    updateMonsterSteering(state);
    expect(first.triCorne.graze).toMatchObject({
      x: first.worldX + CELL_CONFIG.w,
      y: first.worldY,
    });
    expect(first.velocityX).toBeGreaterThan(0);
    expect(first.velocityX).toBeLessThan(60);
    expect(generateAICommands(state, state.sim.nowTick)).toHaveLength(0);
  });

  it("separates crowded animals and draws distinct visible groups together", () => {
    const state = field().getState();
    const west = animal(state, 10, 62);
    const east = animal(state, 15, 62);
    updateMonsterSteering(state);
    expect(west.velocityX).toBeGreaterThan(0);
    expect(east.velocityX).toBeLessThan(0);

    east.worldX = west.worldX + 29;
    updateMonsterSteering(state);
    expect(west.velocityX).toBeLessThan(0);
    expect(east.velocityX).toBeGreaterThan(0);

    east.worldX = west.worldX + 64;
    updateMonsterSteering(state);
    expect(west.velocityX).toBe(0);
    expect(east.velocityX).toBe(0);
  });

  it("can split around an approaching player and stops fleeing when safe", () => {
    const state = field().getState();
    const { player } = state;
    setPositionFromGrid(player, 12, 62);
    const west = animal(state, 11, 62);
    const east = animal(state, 13, 62);
    updateMonsterSteering(state);
    expect(west.velocityX).toBeLessThan(-200);
    expect(east.velocityX).toBeGreaterThan(200);
    expect(west.peaceful && east.peaceful).toBe(true);
    setPositionFromGrid(player, 20, 68);
    state.sim.nowTick = 15;
    west.worldX -= 45;
    east.worldX += 45;
    updateMonsterSteering(state);
    expect(west.triCorne?.flight).toBeUndefined();
    expect(east.triCorne?.flight).toBeUndefined();
    expect(west.velocityX).toBeGreaterThan(0);
    expect(east.velocityX).toBeLessThan(0);
  });

  it("starts avoiding a visible player at eight tiles and accelerates as they approach", () => {
    const state = field().getState();
    const first = animal(state, 8, 64);
    const speedAt = (x: number): number => {
      setPositionFromGrid(state.player, x, 64);
      updateMonsterSteering(state);
      return -first.velocityX;
    };
    expect(speedAt(17)).toBeCloseTo(0);
    const far = speedAt(16);
    const middle = speedAt(12);
    const close = speedAt(9);
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(25);
    expect(middle).toBeGreaterThan(far);
    expect(close).toBeGreaterThan(middle);
    expect(close).toBeGreaterThan(200);
  });

  it("shares and eventually clears anger after the last provoking hit", () => {
    const state = field().getState();
    const first = animal(state, 8, 64);
    const neighbor = animal(state, 11, 64);
    const otherSide = animal(state, 15, 64);
    hit(state, first, 1, "melee");
    const firstDeadline = first.triCorne!.hostileUntilTick!;
    expect(firstDeadline).toBeGreaterThan(400);
    expect(otherSide.triCorne!.hostileUntilTick).toBe(firstDeadline);
    state.sim.nowTick = firstDeadline - 10;
    hit(state, otherSide, 1, "melee");
    const latestDeadline = otherSide.triCorne!.hostileUntilTick!;
    expect(latestDeadline).toBeGreaterThan(firstDeadline);
    expect(first.triCorne!.hostileUntilTick).toBe(latestDeadline);

    state.sim.nowTick = latestDeadline - 1;
    updateMonsterSteering(state);
    expect(
      [first, neighbor, otherSide].every((animal) => !animal.peaceful),
    ).toBe(true);
    state.sim.nowTick = latestDeadline;
    updateMonsterSteering(state);
    expect(
      [first, neighbor, otherSide].every(
        (animal) =>
          animal.peaceful && !animal.lastAttackerId && animal.alertLevel === 0,
      ),
    ).toBe(true);
  });

  it("runs away from a close non-tri-corne creature without attacking it", () => {
    const state = field().getState();
    const first = animal(state, 12, 62);
    state.entityManager.spawn(new MonsterEntity(13, 62, MonsterType.RAT, 0));
    updateMonsterSteering(state);
    expect(first.velocityX).toBeLessThan(-200);
    expect(first.peaceful).toBe(true);
  });

  it("bolts along the incoming shot direction immediately and calms down after the escape", () => {
    const state = field().getState();
    const first = animal(state, 12, 62);
    // A ricochet can arrive from somewhere other than the shooter's position.
    hit(state, first, first.hpMax / 3 - 1, "projectile", {
      knockbackX: 10,
      knockbackY: 0,
    });
    expect(first.peaceful).toBe(true);
    expect(first.velocityX).toBeGreaterThan(200);
    expect(first.triCorne?.flight?.fromShot).toBe(true);
    state.sim.nowTick = first.triCorne!.flight!.untilTick;
    updateMonsterSteering(state);
    expect(first.triCorne?.flight).toBeUndefined();
    expect(Math.hypot(first.velocityX, first.velocityY)).toBeLessThan(60);
  });

  it.each(["melee", "projectile"] as const)(
    "turns hostile from a qualifying %s hit and rallies nearby animals",
    (attack) => {
      const state = field().getState();
      const first = animal(state, 11, 62);
      const nearby = animal(state, 14, 62);
      const distant = animal(state, 21, 62);
      hit(state, first, attack === "melee" ? 1 : first.hpMax / 3, attack);
      expect(first.peaceful).toBe(false);
      expect(nearby.peaceful).toBe(false);
      expect(nearby.lastAttackerId).toBe(state.player.id);
      expect(distant.peaceful).toBe(true);
    },
  );

  it("rams for 40% of maximum HP, knocks the player back 48 pixels, and keeps fighting at low HP", () => {
    const state = field().getState();
    const { player } = state;
    setPositionFromGrid(player, 12, 62);
    const first = animal(state, 11, 62);
    first.worldX = player.worldX - 24;
    first.hp = 2;
    hit(state, first, 1, "melee");
    const [ram] = generateAICommands(state, state.sim.nowTick);
    const startX = player.worldX;
    resolveCommand(state, ram);
    processEventQueue(state);
    expect(first.hp).toBe(1);
    expect(player.hp).toBe(player.hpMax * 0.6);
    expect(player.worldX - startX).toBe(TRI_CORNE_RAM_KNOCKBACK);
    expect(generateAICommands(state, state.sim.nowTick)).toHaveLength(0);
  });

  it("is neither hurt nor angered by a player walking into it", () => {
    const state = field().getState();
    const { player } = state;
    setPositionFromGrid(player, 20, 68);
    // Bare hands: a blocked move converts to a bump attack on anything else.
    player.inventorySlots[player.selectedBarSlot] = { type: null };
    const grazing = animal(state, 20, 67);

    resolveCommand(state, {
      id: "walk-into-animal",
      tick: state.sim.nowTick,
      actorId: player.id,
      type: CommandType.MOVE,
      data: { type: "MOVE", dx: 0, dy: -1 },
      priority: 0,
      source: "PLAYER",
    });
    processEventQueue(state);

    expect(grazing.hp).toBe(grazing.hpMax);
    expect(grazing.peaceful).toBe(true);
    expect(grazing.lastAttackerId).toBeUndefined();
    expect(triCornes(state).every((member) => member.peaceful)).toBe(true);
  });
});

describe("Tri-Corne Helm", () => {
  it("can be picked up, worn, saved, taken off, and recovered after death", () => {
    const game = field();
    const state = game.getState();
    const { player } = state;
    const helm = state.entityManager.spawn(
      new ItemEntity(player.gridX, player.gridY, ItemType.TRI_CORNE_HAT),
    );
    pushEvent(state, {
      type: EventType.PICKUP_ITEM,
      data: { type: "PICKUP_ITEM", actorId: player.id, itemId: helm.id },
    });
    processEventQueue(state);
    expect(state.entityManager.has(helm.id)).toBe(false);
    player.selectedBarSlot = player.inventorySlots.findIndex(
      (slot) => slot.type === ItemType.TRI_CORNE_HAT,
    );
    useSelectedItem(state);
    expect(playerSpeed(player)).toBeCloseTo(252);

    game.deserialize(JSON.parse(JSON.stringify(game.serialize())));
    const loaded = game.getState();
    expect(loaded.player.equipment?.helmet?.type).toBe(ItemType.TRI_CORNE_HAT);
    expect(
      transferEquipment(loaded.player, "helmet", loaded.player.selectedBarSlot),
    ).toBe(true);
    expect(playerSpeed(loaded.player)).toBe(PLAYER_BASE_SPEED);
    useSelectedItem(loaded);
    dropPlayerInventoryOnDeath(loaded, loaded.player);
    expect(loaded.player.equipment?.helmet).toBeUndefined();
    expect(
      loaded.entityManager.items.filter(
        ({ type }) => type === ItemType.TRI_CORNE_HAT,
      ),
    ).toHaveLength(1);
  });

  it("applies the same helmet bonus in authoritative movement and prediction", () => {
    const game = field();
    const state = game.getState();
    const { player } = state;
    const physics = new Physics();
    physics.initializeMap(state.tiles);
    const startingX = player.worldX;
    player.equipment = {
      helmet: { type: ItemType.TRI_CORNE_HAT, rarity: "common" },
    };
    player.velocityX = PLAYER_BASE_SPEED;
    physics.updatePhysics(state, 1 / 60);
    expect(player.worldX - startingX).toBeCloseTo(252 / 60);
    const serverX = player.worldX;
    player.worldX = startingX;
    physics.predictLocalMovement(state, player as PlayerEntity, 1 / 60);
    expect(player.worldX).toBeCloseTo(serverX);
  });
});
