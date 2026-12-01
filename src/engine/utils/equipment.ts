/** Equipment identity, item rarity and slot transfers shared by both simulation hosts. */
import { isUpgradeableWeapon } from "../content/weapon-upgrades";
import {
  EquipmentSlot,
  GearItem,
  GearType,
  InventorySlot,
  ItemType,
  Player,
  Rarity,
  RARITIES,
} from "../types";

export const GEAR_TYPES: readonly GearType[] = [
  ItemType.MACROMETAL_JACKET,
  ItemType.TRI_CORNE_HAT,
];

export function isGear(type: ItemType | null): type is GearType {
  return type === ItemType.MACROMETAL_JACKET || type === ItemType.TRI_CORNE_HAT;
}

/** Weapons and wearable gear are stored as individual instances. */
export function isRankedItem(type: ItemType | null): boolean {
  return isGear(type) || isUpgradeableWeapon(type);
}

export function gearSlot(type: GearType): EquipmentSlot {
  return type === ItemType.MACROMETAL_JACKET ? "armor" : "helmet";
}

export function gearIn(slot: InventorySlot | undefined): GearItem | undefined {
  return slot && isGear(slot.type)
    ? { type: slot.type, rarity: slot.rarity ?? "common" }
    : undefined;
}

/** Map equipment from older saves to the three current tiers. */
export function normalizeRarity(rarity?: string): Rarity {
  if (rarity === "legendary" || rarity === "mythic") return "legendary";
  if (rarity === "epic" || rarity === "rare") return "epic";
  return "common";
}

export function rarityLevel(rarity: Rarity = "common"): number {
  return Math.max(0, RARITIES.indexOf(rarity));
}

export function rarityName(rarity: Rarity): string {
  return rarity[0].toUpperCase() + rarity.slice(1);
}

/** Exchange a matching inventory slot with a worn item. Pass null to stow it. */
export function transferEquipment(
  player: Player,
  slot: EquipmentSlot,
  inventoryIndex: number | null,
): boolean {
  if (player.hp <= 0 || (player.fallDistance ?? 0) > 0) return false;
  const equipped = player.equipment?.[slot];
  const index =
    inventoryIndex ??
    player.inventorySlots.findIndex((entry) => entry.type === null);
  const target = player.inventorySlots[index];
  if (!target) return false;

  const gear = gearIn(target);
  if (target.type !== null && (!gear || gearSlot(gear.type) !== slot))
    return false;
  if (!gear && !equipped) return false;

  player.inventorySlots[index] = equipped ?? { type: null };
  player.equipment = { ...player.equipment, [slot]: gear };
  return true;
}
