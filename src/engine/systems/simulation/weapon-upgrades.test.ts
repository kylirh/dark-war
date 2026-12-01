/** Rarity affects the actions the player actually takes. */
import { describe, expect, it } from "vitest";
import { Game } from "../../core/game";
import { signViewFor } from "../../content/sign-defs";
import { MonsterEntity } from "../../entities/monster-entity";
import {
  CommandType,
  EntityKind,
  GameState,
  ItemType,
  MonsterType,
  RARITIES,
  TileType,
} from "../../types";
import { setPositionFromGrid } from "../../utils/helpers";
import { addToInventory } from "../../utils/inventory";
import { setStateTile } from "../../utils/state-tiles";
import { resolveCommand } from "./commands";
import { craftAtBench } from "./crafting";
import { processEventQueue } from "./events";
import { clearMonsters } from "./test-utils";

function use(state: GameState): void {
  resolveCommand(state, {
    id: "weapon-test",
    tick: state.sim.nowTick,
    actorId: state.player.id,
    type: CommandType.USE_ITEM,
    data: { type: "USE_ITEM", dx: 1, dy: 0 },
    priority: 0,
    source: "PLAYER",
  });
}

describe("weapon rarity", () => {
  it.each([
    ItemType.PISTOL,
    ItemType.GYROJET_SMG,
    ItemType.GYROJET_SHOTGUN,
    ItemType.LASER_PISTOL,
  ])("%s increases damage and range at each tier", (type) => {
    const shots = RARITIES.map((rarity) => {
      const game = new Game();
      game.reset(1);
      const state = game.getState();
      state.player.inventorySlots[0] = { type, rarity };
      state.player.selectedBarSlot = 0;
      state.player.ammo = 12;
      state.player.laserCharge = 50;
      use(state);
      const projectiles = state.entities.filter(
        (entity) => entity.kind === EntityKind.BULLET,
      );
      expect(projectiles.length).toBeGreaterThan(0);
      return {
        damage: projectiles.reduce(
          (sum, projectile) => sum + projectile.damage,
          0,
        ),
        range: projectiles[0].maxDistance,
        projectile: projectiles[0].projectileType,
        ammo: state.player.ammo,
        charge: state.player.laserCharge,
      };
    });
    expect(shots[1].damage).toBeGreaterThan(shots[0].damage);
    expect(shots[2].damage).toBeGreaterThan(shots[1].damage);
    expect(shots[1].range).toBeGreaterThan(shots[0].range);
    expect(shots[2].range).toBeGreaterThan(shots[1].range);
    if (type === ItemType.PISTOL) {
      expect(shots.map(({ projectile }) => projectile)).toEqual([
        "bullet",
        "bullet",
        "laser",
      ]);
      expect(shots[2]).toMatchObject({ ammo: 11, charge: 50 });
    }
  });

  it.each([
    ItemType.BUTCHER_KNIFE,
    ItemType.MACRO_METAL_SWORD,
    ItemType.VIBRA_SWORD,
  ])("%s gains both reach and damage at higher ranks", (type) => {
    const game = new Game();
    game.reset(1);
    clearMonsters(game);
    const state = game.getState();
    const { player } = state;
    setPositionFromGrid(player, 24, 24);
    setStateTile(state, 24, 24, TileType.FLOOR);
    setStateTile(state, 25, 24, TileType.FLOOR);
    setStateTile(state, 26, 24, TileType.FLOOR);
    const monster = new MonsterEntity(25, 24, MonsterType.TRI_CORNE, 3);
    state.entityManager.spawn(monster);
    player.facingAngle = 0;
    player.selectedBarSlot = 0;
    const damage = (offset: number): number[] =>
      RARITIES.map((rarity) => {
        monster.hp = monster.hpMax;
        monster.worldX = player.worldX + offset;
        monster.worldY = player.worldY;
        player.inventorySlots[0] = { type, rarity };
        use(state);
        processEventQueue(state);
        return monster.hpMax - monster.hp;
      });
    const close = damage(35);
    expect(close[1]).toBeGreaterThan(close[0]);
    expect(close[2]).toBeGreaterThan(close[1]);
    const far = damage(51);
    expect(far[0]).toBe(0);
    expect(far[1]).toBe(close[1]);
    expect(far[2]).toBe(close[2]);
  });

  it("combines only two matching weapon copies at the workshop", () => {
    const game = new Game();
    game.reset(0);
    game.getState().pendingPortalId = "outside/surface:park-workshop";
    game.descend();
    const state = game.getState();
    const { player } = state;
    const bench = state.signs.find(
      ({ definitionId }) => definitionId === "settlement.crafting-bench",
    )!;
    setPositionFromGrid(player, bench.x, bench.y + 1);
    state.options.fov = false;
    state.activeSignViews.set(player.id, signViewFor(bench)!);
    player.inventorySlots = player.inventorySlots.map(() => ({ type: null }));
    addToInventory(player, ItemType.PISTOL);
    addToInventory(player, ItemType.PISTOL, -1, "epic");
    expect(craftAtBench(state, player, "pistol-epic")).toBe(false);
    addToInventory(player, ItemType.PISTOL);
    expect(craftAtBench(state, player, "pistol-epic")).toBe(true);
    expect(craftAtBench(state, player, "pistol-legendary")).toBe(true);
    expect(
      player.inventorySlots.filter(({ type }) => type === ItemType.PISTOL),
    ).toEqual([{ type: ItemType.PISTOL, rarity: "legendary" }]);
  });
});
