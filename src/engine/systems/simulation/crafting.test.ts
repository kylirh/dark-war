/** Transactional inventory, station access, and save boundaries for the workshop bench. */
import { describe, expect, it } from "vitest";
import { Game } from "../../core/game";
import { ItemEntity } from "../../entities/item-entity";
import { signViewFor } from "../../content/sign-defs";
import { ItemType, Player, RARITIES } from "../../types";
import { setPositionFromGrid } from "../../utils/helpers";
import { GEAR_TYPES, transferEquipment } from "../../utils/equipment";
import { addToInventory } from "../../utils/inventory";
import { craftAtBench } from "./crafting";

function benchGame(): Game {
  const game = new Game({ mode: "offline", worldSeed: 314 });
  game.reset(0);
  game.getState().pendingPortalId = "outside/surface:park-workshop";
  game.descend();
  const state = game.getState();
  const bench = state.signs.find(
    (sign) => sign.definitionId === "settlement.crafting-bench",
  )!;
  setPositionFromGrid(state.player, bench.x, bench.y + 1);
  state.options.fov = false;
  state.activeSignViews.set(state.player.id, signViewFor(bench)!);
  return game;
}

function give(player: Player, type: ItemType, count: number): void {
  expect(addToInventory(player, type)).toBe(true);
  player.itemCounts[type] = count;
}

describe("Park Workshop crafting", () => {
  it("turns one full set of ingredients into one output and persists through a save", () => {
    const game = benchGame();
    const state = game.getState();
    give(state.player, ItemType.CORN, 1);
    give(state.player, ItemType.POTATO, 1);

    expect(craftAtBench(state, state.player, "garden-chowder")).toBe(true);
    expect(state.player.itemCounts[ItemType.GARDEN_CHOWDER]).toBe(1);
    expect(
      state.player.inventorySlots.some(
        (slot) => slot.type === ItemType.CORN || slot.type === ItemType.POTATO,
      ),
    ).toBe(false);
    expect(craftAtBench(state, state.player, "garden-chowder")).toBe(false);

    const restored = new Game({ mode: "offline" });
    restored.deserialize(game.serialize());
    expect(restored.getState().player.itemCounts[ItemType.GARDEN_CHOWDER]).toBe(
      1,
    );
    expect(restored.getState().signs).toEqual(state.signs);
    expect(restored.getSignView()).toBeUndefined();
  });

  it("rejects a missing ingredient without losing earlier inputs", () => {
    const state = benchGame().getState();
    give(state.player, ItemType.METAL_SCRAPS, 1);
    const before = structuredClone(state.player.itemCounts);
    expect(craftAtBench(state, state.player, "scavenged-lantern")).toBe(false);
    expect(state.player.itemCounts).toEqual(before);
    expect(state.pendingAlerts.at(-1)?.message).toContain("Rock");
  });

  it("rejects full inventory atomically but can use a slot emptied by the recipe", () => {
    const state = benchGame().getState();
    const player = state.player;
    for (const slot of player.inventorySlots) slot.type = ItemType.COIN;
    player.inventorySlots[0].type = ItemType.ROCK;
    player.itemCounts[ItemType.ROCK] = 3;
    expect(craftAtBench(state, player, "stone-edging")).toBe(false);
    expect(player.itemCounts[ItemType.ROCK]).toBe(3);
    expect(player.inventorySlots[0].type).toBe(ItemType.ROCK);

    player.itemCounts[ItemType.ROCK] = 2;
    expect(craftAtBench(state, player, "stone-edging")).toBe(true);
    expect(player.inventorySlots[0].type).toBe(ItemType.WALL_BLOCK);
  });

  it.each(GEAR_TYPES)(
    "combines two matching %s at every tier through Legendary",
    (type) => {
      const game = benchGame();
      const state = game.getState();
      const { player } = state;
      for (let tier = 0; tier < RARITIES.length - 1; tier++) {
        const input = RARITIES[tier];
        const output = RARITIES[tier + 1];
        if (tier === 0)
          expect(addToInventory(player, type, -1, input)).toBe(true);
        expect(addToInventory(player, type, -1, input)).toBe(true);
        expect(craftAtBench(state, player, `${type}-${output}`)).toBe(true);
        expect(
          player.inventorySlots.filter((slot) => slot.type === type),
        ).toEqual([{ type, rarity: output }]);
      }
      game.deserialize(JSON.parse(JSON.stringify(game.serialize())));
      expect(game.getState().player.inventorySlots).toContainEqual({
        type,
        rarity: "legendary",
      });
    },
  );

  it("normalizes previous gear tiers in backpack, equipment and floor drops", () => {
    const game = benchGame();
    const drop = new ItemEntity(5, 5, ItemType.TRI_CORNE_HAT);
    game.getState().entityManager.spawn(drop);
    const data = JSON.parse(JSON.stringify(game.serialize()));
    data.players[0].inventorySlots[7] = {
      type: ItemType.MACROMETAL_JACKET,
      rarity: "uncommon",
    };
    data.players[0].equipment = {
      helmet: { type: ItemType.TRI_CORNE_HAT, rarity: "mythic" },
    };
    const item = data.entities.find(({ id }: { id: string }) => id === drop.id);
    item.rarity = "rare";
    game.deserialize(data);
    const state = game.getState();
    expect(state.player.inventorySlots[7]).toEqual({
      type: ItemType.MACROMETAL_JACKET,
      rarity: "common",
    });
    expect(state.player.equipment?.helmet?.rarity).toBe("legendary");
    expect(state.entityManager.getById(drop.id)).toMatchObject({
      rarity: "epic",
    });
  });

  it("leaves worn gear and mismatched rarities out of the recipe", () => {
    const state = benchGame().getState();
    const { player } = state;
    const type = ItemType.TRI_CORNE_HAT;
    expect(addToInventory(player, type)).toBe(true);
    const index = player.inventorySlots.findIndex((slot) => slot.type === type);
    expect(transferEquipment(player, "helmet", index)).toBe(true);
    expect(addToInventory(player, type)).toBe(true);
    expect(addToInventory(player, type, -1, "epic")).toBe(true);
    const before = structuredClone(player.inventorySlots);
    expect(craftAtBench(state, player, "tri-corne-hat-epic")).toBe(false);
    expect(player.inventorySlots).toEqual(before);
    expect(player.equipment?.helmet).toEqual({ type, rarity: "common" });
  });

  it("makes a Common helm from salvage without a template", () => {
    const state = benchGame().getState();
    const { player } = state;
    give(player, ItemType.ROCK, 1);
    give(player, ItemType.METAL_SCRAPS, 1);
    expect(craftAtBench(state, player, "tri-corne-hat")).toBe(true);
    expect(player.equipment?.helmet).toBeUndefined();
    expect(player.itemCounts[ItemType.ROCK]).toBeUndefined();
    expect(player.itemCounts[ItemType.METAL_SCRAPS]).toBeUndefined();
    expect(player.inventorySlots).toContainEqual({
      type: ItemType.TRI_CORNE_HAT,
      rarity: "common",
    });
  });

  it("rejects an unknown recipe and a stale or closed bench without mutation", () => {
    const state = benchGame().getState();
    const player = state.player;
    give(player, ItemType.ROCK, 2);
    expect(craftAtBench(state, player, "hasOwnProperty")).toBe(false);
    setPositionFromGrid(player, player.gridX, player.gridY + 3);
    expect(craftAtBench(state, player, "stone-edging")).toBe(false);
    state.activeSignViews.clear();
    expect(craftAtBench(state, player, "stone-edging")).toBe(false);
    expect(player.itemCounts[ItemType.ROCK]).toBe(2);
    expect(player.itemCounts[ItemType.WALL_BLOCK]).toBeUndefined();
  });
});
