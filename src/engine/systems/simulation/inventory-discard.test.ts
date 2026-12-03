/** Inventory discard goes through the same authoritative commands as live play. */
import { describe, expect, it } from "vitest";
import { Game } from "../../core/game";
import { ItemEntity } from "../../entities/item-entity";
import {
  CommandData,
  CommandType,
  GameState,
  ItemType,
  WeaponType,
} from "../../types";
import { setPositionFromGrid } from "../../utils/helpers";
import { getSlotDisplayCount } from "../../utils/inventory";
import { resolveCommand } from "./commands";
import { processEventQueue } from "./events";
import { stepSimulationTick } from "./tick";

function run(state: GameState, type: CommandType, data: CommandData): void {
  resolveCommand(state, {
    id: "inventory-action",
    source: "PLAYER",
    priority: 0,
    tick: state.sim.nowTick,
    actorId: state.player.id,
    type,
    data,
  });
  processEventQueue(state);
}

function playableState(): GameState {
  const game = new Game();
  game.reset(0);
  const state = game.getState();
  state.entityManager.destroyWhere((entity) => entity.id !== state.player.id);
  state.player.inventorySlots = state.player.inventorySlots.map(() => ({
    type: null,
  }));
  return state;
}

describe("inventory discard", () => {
  it("tosses a whole stack without automatic pickup and allows targeted recovery", () => {
    const state = playableState();
    const { player } = state;
    player.inventorySlots[0] = { type: ItemType.POWERCELL };
    player.itemCounts[ItemType.POWERCELL] = 3;
    run(state, CommandType.DISCARD_ITEM, {
      type: "DISCARD_ITEM",
      inventoryIndex: 0,
      itemType: ItemType.POWERCELL,
      rarity: "common",
      destination: "ground",
    });
    const [tossed] = state.entityManager.items;
    expect(tossed).toMatchObject({
      type: ItemType.POWERCELL,
      amount: 3,
      manualPickup: true,
    });
    expect(
      Math.hypot(tossed.worldX - player.worldX, tossed.worldY - player.worldY),
    ).toBeGreaterThan(0);
    expect(player.inventorySlots[0].type).toBeNull();
    expect(player.itemCounts[ItemType.POWERCELL]).toBeUndefined();

    setPositionFromGrid(player, tossed.gridX, tossed.gridY);
    stepSimulationTick(state);
    expect(state.entityManager.getById(tossed.id)).toBe(tossed);
    const second = new ItemEntity(tossed.gridX, tossed.gridY, ItemType.COIN, 2);
    second.manualPickup = true;
    state.entityManager.spawn(second);
    run(state, CommandType.PICKUP, { type: "PICKUP", itemId: tossed.id });
    expect(state.entityManager.items).toEqual([second]);
    expect(player.itemCounts[ItemType.POWERCELL]).toBe(3);
  });

  it("ignores a stale drag and destroys matching gear without producing loot", () => {
    const state = playableState();
    const { player } = state;
    player.inventorySlots[0] = { type: ItemType.PISTOL, rarity: "epic" };
    player.selectedBarSlot = 0;
    player.weapon = WeaponType.PISTOL;
    const discard = {
      type: "DISCARD_ITEM",
      inventoryIndex: 0,
      itemType: ItemType.PISTOL,
      rarity: "common",
      destination: "trash",
    } as const;
    run(state, CommandType.DISCARD_ITEM, discard);
    expect(player.inventorySlots[0]).toEqual({
      type: ItemType.PISTOL,
      rarity: "epic",
    });
    run(state, CommandType.DISCARD_ITEM, { ...discard, rarity: "epic" });
    expect(player.inventorySlots[0].type).toBeNull();
    expect(player.weapon).toBe(WeaponType.MELEE);
    expect(state.entityManager.items).toHaveLength(0);
  });

  it("tosses nothing to the ground when the ammo slot has been reloaded dry", () => {
    const state = playableState();
    const { player } = state;
    player.inventorySlots[0] = { type: ItemType.PISTOL, rarity: "common" };
    player.selectedBarSlot = 0;
    player.weapon = WeaponType.PISTOL;
    player.inventorySlots[1] = { type: ItemType.AMMO };
    player.ammo = 0;
    player.ammoReserve = 6;

    // Reloading drains the reserve without clearing the slot, so a zero-count
    // AMMO slot is a reachable state, not a contrived one.
    run(state, CommandType.RELOAD, { type: "RELOAD" });
    expect(player.ammo).toBe(6);
    expect(player.ammoReserve).toBe(0);
    expect(player.inventorySlots[1].type).toBe(ItemType.AMMO);
    expect(getSlotDisplayCount(player, 1)).toBe(0);

    run(state, CommandType.DISCARD_ITEM, {
      type: "DISCARD_ITEM",
      inventoryIndex: 1,
      itemType: ItemType.AMMO,
      rarity: "common",
      destination: "ground",
    });

    // A ground drop of this empty stack would carry amount 0, which the pickup
    // path reads back through positiveAmount(0, 24) as a free box of 24 — so
    // the slot must vanish without leaving an entity behind.
    expect(player.inventorySlots[1].type).toBeNull();
    expect(state.entityManager.items).toHaveLength(0);
    expect(player.ammoReserve).toBe(0);
  });

  it("keeps installed devices and preserves dropped gear rarity", () => {
    const state = playableState();
    const { player } = state;
    player.inventorySlots[0] = { type: ItemType.MATTER_MANIPULATOR };
    player.inventorySlots[1] = {
      type: ItemType.TRI_CORNE_HAT,
      rarity: "legendary",
    };
    run(state, CommandType.DISCARD_ITEM, {
      type: "DISCARD_ITEM",
      inventoryIndex: 0,
      itemType: ItemType.MATTER_MANIPULATOR,
      rarity: "common",
      destination: "trash",
    });
    run(state, CommandType.DISCARD_ITEM, {
      type: "DISCARD_ITEM",
      inventoryIndex: 1,
      itemType: ItemType.TRI_CORNE_HAT,
      rarity: "legendary",
      destination: "ground",
    });
    expect(player.inventorySlots[0].type).toBe(ItemType.MATTER_MANIPULATOR);
    expect(state.entityManager.items).toEqual([
      expect.objectContaining({
        type: ItemType.TRI_CORNE_HAT,
        rarity: "legendary",
      }),
    ]);
  });
});
