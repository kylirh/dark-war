/** Equipment-slot transfer rules and the protection worn gear grants. */
import { describe, expect, it } from "vitest";
import { PlayerEntity } from "../entities/player-entity";
import { ItemType, Player, Rarity, RARITIES } from "../types";
import { transferEquipment } from "./equipment";
import { playerArmor } from "./player-stats";

function barePlayer(): Player {
  const player: Player = new PlayerEntity(1, 1);
  player.inventorySlots = player.inventorySlots.map(() => ({ type: null }));
  player.equipment = {};
  player.armor = 0;
  return player;
}

const JACKET = { type: ItemType.MACROMETAL_JACKET, rarity: "epic" } as const;
const HAT = { type: ItemType.TRI_CORNE_HAT, rarity: "common" } as const;

describe("transferEquipment", () => {
  it("refuses an inventory slot that does not hold gear for that slot", () => {
    const player = barePlayer();
    player.inventorySlots[0] = { type: ItemType.PISTOL, rarity: "epic" };
    player.inventorySlots[1] = { ...HAT };
    player.equipment = { armor: { ...JACKET } };

    // A weapon is not gear; a helm is gear for the other slot. The network
    // EQUIPMENT action only bounds-checks the index, so this is the only gate.
    expect(transferEquipment(player, "armor", 0)).toBe(false);
    expect(transferEquipment(player, "armor", 1)).toBe(false);
    expect(transferEquipment(player, "helmet", 0)).toBe(false);

    expect(player.inventorySlots[0]).toEqual({
      type: ItemType.PISTOL,
      rarity: "epic",
    });
    expect(player.inventorySlots[1]).toEqual({ ...HAT });
    expect(player.equipment).toEqual({ armor: { ...JACKET } });

    // The slot that does match still equips, so the gate is not blanket.
    expect(transferEquipment(player, "helmet", 1)).toBe(true);
    expect(player.equipment.helmet).toEqual({ ...HAT });
    expect(player.inventorySlots[1]).toEqual({ type: null });
  });

  it("refuses to dress a dead or falling player", () => {
    for (const broken of [{ hp: 0 }, { fallDistance: 2 }]) {
      const player = barePlayer();
      player.inventorySlots[0] = { ...JACKET };
      Object.assign(player, broken);

      expect(transferEquipment(player, "armor", 0)).toBe(false);
      expect(player.equipment).toEqual({});
      expect(player.inventorySlots[0]).toEqual({ ...JACKET });
    }
  });
});

describe("playerArmor", () => {
  it("adds the helmet's protection on top of innate armor and the jacket", () => {
    const player = barePlayer();
    expect(playerArmor(player)).toBe(0);

    player.armor = 1;
    player.equipment = { armor: { ...JACKET } };
    const withoutHelmet = playerArmor(player);
    expect(withoutHelmet).toBeGreaterThan(1);

    let previous = withoutHelmet;
    for (const rarity of RARITIES as readonly Rarity[]) {
      player.equipment = {
        armor: { ...JACKET },
        helmet: { type: ItemType.TRI_CORNE_HAT, rarity },
      };
      const protection = playerArmor(player);
      expect(protection).toBeGreaterThan(previous);
      previous = protection;
    }
  });
});
