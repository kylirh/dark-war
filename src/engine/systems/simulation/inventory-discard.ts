/** Authoritative inventory discard and placement of deliberately tossed items. */
import { spawnLooseItem } from "../../utils/drop-item";
import { ItemEntity } from "../../entities/item-entity";
import {
  CELL_CONFIG,
  CommandData,
  GameState,
  ItemType,
  Player,
  STACKABLE_ITEMS_SET,
  TileType,
} from "../../types";
import { getSlotDisplayCount, getWeaponForSlot } from "../../utils/inventory";
import { wrapValue } from "../../utils/wrap";

type Discard = Extract<CommandData, { type: "DISCARD_ITEM" }>;

/** Discard the selected stack or equipment piece if it still matches the drag. */
export function discardInventoryItem(
  state: GameState,
  player: Player,
  action: Discard,
): void {
  const slot = player.inventorySlots[action.inventoryIndex];
  if (
    !slot?.type ||
    slot.type !== action.itemType ||
    (slot.rarity ?? "common") !== action.rarity
  )
    return;
  const { type, rarity } = slot;
  if (type === ItemType.CTDM || type === ItemType.MATTER_MANIPULATOR) return;

  const amount = STACKABLE_ITEMS_SET.has(type)
    ? (getSlotDisplayCount(player, action.inventoryIndex) ?? 0)
    : 1;
  switch (type) {
    case ItemType.AMMO:
      player.ammoReserve = 0;
      break;
    case ItemType.GRENADE:
      player.grenades = 0;
      break;
    case ItemType.LAND_MINE:
      player.landMines = 0;
      break;
    case ItemType.KEYCARD:
      player.keys = 0;
      break;
    default:
      if (STACKABLE_ITEMS_SET.has(type)) delete player.itemCounts[type];
  }
  player.inventorySlots[action.inventoryIndex] = { type: null };
  player.weapon = getWeaponForSlot(
    player.inventorySlots[player.selectedBarSlot],
  );

  if (action.destination !== "ground" || amount <= 0) return;
  const [x, y] = tossTile(state, player);
  const drop = new ItemEntity(x, y, type, amount);
  drop.amount = amount;
  drop.rarity = rarity;
  drop.manualPickup = true;
  spawnLooseItem(state, drop);
}

function tossTile(state: GameState, player: Player): [number, number] {
  const { tiles, mapWidth, mapHeight } = state;
  const wraps = state.levelKind === "outside";
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const angle = player.facingAngle + (turn * Math.PI) / 4;
    let x = player.gridX;
    let y = player.gridY;
    for (const distance of [16, 32, 48]) {
      let nextX = Math.floor(
        (player.worldX + Math.cos(angle) * distance) / CELL_CONFIG.w,
      );
      let nextY = Math.floor(
        (player.worldY + Math.sin(angle) * distance) / CELL_CONFIG.h,
      );
      if (wraps) {
        nextX = wrapValue(nextX, mapWidth);
        nextY = wrapValue(nextY, mapHeight);
      }
      if (nextX === x && nextY === y) continue;
      if (
        !tiles.canTraverse(x, y, nextX, nextY, wraps) ||
        state.worldPlane.reservations.has(
          state.worldPlane.indexFor(nextX, nextY),
        ) ||
        tiles.getTile(nextX, nextY) === TileType.HOLE
      )
        break;
      x = nextX;
      y = nextY;
    }
    if (x !== player.gridX || y !== player.gridY) return [x, y];
  }
  return [player.gridX, player.gridY];
}
