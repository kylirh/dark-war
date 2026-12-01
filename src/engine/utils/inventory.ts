import {
  INVENTORY_BAR_SIZE,
  INVENTORY_TOTAL_SLOTS,
  InventorySlot,
  ItemType,
  Player,
  Rarity,
  STACKABLE_ITEMS_SET,
  WeaponType,
} from "../types";
import { WATERING_CAN_CAPACITY } from "../content/crop-defs";
import { itemName } from "../content/item-defs";
import {
  isUpgradeableWeapon,
  WEAPON_UPGRADE_DETAILS,
} from "../content/weapon-upgrades";
import { isRankedItem, rarityName } from "./equipment";

/** Map an item to the WeaponType it equips (MELEE for non-weapons/melee gear). */
export function weaponTypeForItem(itemType: ItemType | null): WeaponType {
  switch (itemType) {
    case ItemType.PISTOL:
      return WeaponType.PISTOL;
    case ItemType.LASER_PISTOL:
      return WeaponType.LASER;
    case ItemType.GYROJET_SMG:
      return WeaponType.SMG;
    case ItemType.GYROJET_SHOTGUN:
      return WeaponType.SHOTGUN;
    case ItemType.GRENADE:
      return WeaponType.GRENADE;
    case ItemType.LAND_MINE:
      return WeaponType.LAND_MINE;
    default:
      return WeaponType.MELEE;
  }
}

export function isInventoryFull(player: Player): boolean {
  return player.inventorySlots.every((s) => s.type !== null);
}

export function canAddToInventory(player: Player, itemType: ItemType): boolean {
  if (STACKABLE_ITEMS_SET.has(itemType)) {
    return player.inventorySlots.some(
      (s) => s.type === itemType || s.type === null,
    );
  }
  if (isRankedItem(itemType))
    return player.inventorySlots.some((s) => s.type === null);
  // Non-stackable: need empty slot and not already owned
  const alreadyHave = player.inventorySlots.some((s) => s.type === itemType);
  if (alreadyHave) return false;
  return player.inventorySlots.some((s) => s.type === null);
}

export function addToInventory(
  player: Player,
  itemType: ItemType,
  avoidSlotIndex: number = -1,
  rarity: Rarity = "common",
): boolean {
  const firstEmptySlot = (): InventorySlot | undefined =>
    avoidSlotIndex >= 0
      ? player.inventorySlots.find(
          (slot, index) => slot.type === null && index !== avoidSlotIndex,
        )
      : player.inventorySlots.find((slot) => slot.type === null);

  if (STACKABLE_ITEMS_SET.has(itemType)) {
    // Stack into existing slot first
    const existing = player.inventorySlots.find((s) => s.type === itemType);
    if (existing) return true; // slot already present, count tracked by flat prop

    // Place in first empty slot
    const empty = firstEmptySlot();
    if (!empty) return false;
    empty.type = itemType;
    return true;
  }

  if (isRankedItem(itemType)) {
    const empty = firstEmptySlot();
    if (!empty) return false;
    empty.type = itemType;
    empty.rarity = rarity;
    return true;
  }

  // Non-stackable
  const alreadyHave = player.inventorySlots.some((s) => s.type === itemType);
  if (alreadyHave) {
    // Already have it — special handling per type done in events.ts
    return true;
  }
  const empty = firstEmptySlot();
  if (!empty) return false;
  empty.type = itemType;
  return true;
}

export function removeFromInventory(player: Player, itemType: ItemType): void {
  const slot = player.inventorySlots.find((s) => s.type === itemType);
  if (slot) {
    slot.type = null;
    delete slot.rarity;
  }
}

/**
 * Spend `amount` of a counted item, clearing the inventory slot once the count
 * reaches zero. A count that would go negative clears the slot rather than
 * leaving a negative tally behind, so callers may pass an amount they have not
 * separately bounds-checked.
 */
export function consumeItem(
  player: Player,
  itemType: ItemType,
  amount: number = 1,
): void {
  const remaining = (player.itemCounts[itemType] ?? 0) - amount;
  if (remaining <= 0) {
    delete player.itemCounts[itemType];
    removeFromInventory(player, itemType);
  } else {
    player.itemCounts[itemType] = remaining;
  }
}

export function getSlotDisplayCount(
  player: Player,
  slotIndex: number,
): number | null {
  const slot = player.inventorySlots[slotIndex];
  if (!slot?.type) return null;
  switch (slot.type) {
    case ItemType.WATERING_CAN:
      return player.wateringCanWater ?? WATERING_CAN_CAPACITY;
    case ItemType.PISTOL:
      return player.ammo;
    case ItemType.AMMO:
      return player.ammoReserve;
    case ItemType.GRENADE:
      return player.grenades;
    case ItemType.LAND_MINE:
      return player.landMines;
    case ItemType.KEYCARD:
      return player.keys;
    case ItemType.CTDM:
      return null; // permanent device: no count or power meter
    case ItemType.POWERCELL:
      return player.itemCounts[ItemType.POWERCELL] ?? null;
    default:
      // Misc stackable collectibles track their count in itemCounts.
      if (STACKABLE_ITEMS_SET.has(slot.type)) {
        return player.itemCounts[slot.type] ?? 0;
      }
      return null;
  }
}

export function getWeaponForSlot(slot: InventorySlot | null): WeaponType {
  return weaponTypeForItem(slot?.type ?? null);
}

export function getSlotLabel(
  itemType: ItemType | null,
  rarity?: Rarity,
): string {
  if (itemType && rarity && isRankedItem(itemType))
    return `${rarityName(rarity)} ${itemName(itemType)}`;
  if (!itemType) return "";
  switch (itemType) {
    case ItemType.PISTOL:
      return "Pistol";
    case ItemType.AMMO:
      return "Ammo";
    case ItemType.MEDKIT:
      return "Medkit";
    case ItemType.KEYCARD:
      return "Keycard";
    case ItemType.GRENADE:
      return "Grenade";
    case ItemType.LAND_MINE:
      return "Land Mine";
    case ItemType.CTDM:
      return "CTDM Module";
    case ItemType.POWERCELL:
      return "Powercell";
    default:
      return itemName(itemType);
  }
}

export function getSlotActions(
  itemType: ItemType | null,
  rarity: Rarity = "common",
): string[] {
  if (!itemType) return [];
  if (rarity !== "common" && isUpgradeableWeapon(itemType)) {
    return [WEAPON_UPGRADE_DETAILS[itemType][rarity === "epic" ? 0 : 1]];
  }
  switch (itemType) {
    case ItemType.PISTOL:
      return ["Select (click)", "Reload (R)"];
    case ItemType.AMMO:
      return ["Used for reload (R)"];
    case ItemType.MEDKIT:
      return ["Use to heal (double-click)"];
    case ItemType.KEYCARD:
      return ["Opens locked doors (O)"];
    case ItemType.GRENADE:
      return ["Select (click)", "Throw (left-click)"];
    case ItemType.LAND_MINE:
      return ["Select (click)", "Place (left-click)"];
    case ItemType.CTDM:
      return ["Toggle time dilation (C)"];
    case ItemType.POWERCELL:
      return ["Recharges lasers and energy gear"];
    case ItemType.TRI_CORNE_HAT:
    case ItemType.MACROMETAL_JACKET:
      return ["Equip from Character inventory or use from the hotbar"];
    default:
      return [];
  }
}

/** Returns 0–11 hot-bar key label for a slot index */
export function getSlotKeyLabel(slotIndex: number): string {
  const labels = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];
  return labels[slotIndex] ?? "";
}

export function swapInventorySlots(player: Player, a: number, b: number): void {
  if (a < 0 || a >= INVENTORY_TOTAL_SLOTS) return;
  if (b < 0 || b >= INVENTORY_TOTAL_SLOTS) return;
  const tmp = player.inventorySlots[a];
  player.inventorySlots[a] = player.inventorySlots[b];
  player.inventorySlots[b] = tmp;
}

export function moveInventorySlot(
  player: Player,
  fromIndex: number,
  toIndex: number,
): void {
  if (fromIndex < 0 || fromIndex >= INVENTORY_TOTAL_SLOTS) return;
  if (toIndex < 0 || toIndex >= INVENTORY_TOTAL_SLOTS) return;
  const fromSlot = player.inventorySlots[fromIndex];
  if (fromSlot.type === null) return;
  swapInventorySlots(player, fromIndex, toIndex);

  // If the selected bar slot was involved, keep weapon in sync
  if (fromIndex < INVENTORY_BAR_SIZE || toIndex < INVENTORY_BAR_SIZE) {
    // Caller is responsible for updating player.weapon after this
  }
}
