/** Persistent spaceport ownership and coin transactions shared by both hosts. */
import { GameState, ItemType, Player } from "../types";
import { addToInventory, consumeItem } from "../utils/inventory";
import { HULL_PRICE, HULLS, HullId } from "./flight-content";
import { BADDLAR_TERMINAL, SHIPYARD_POSITION } from "../core/spaceport-world";

export interface PilotProgress {
  hulls: HullId[];
  salvageClaims: number[];
}

export const STARTER_COINS = 100;

function giveCoins(player: Player, amount: number): boolean {
  if (!addToInventory(player, ItemType.COIN)) return false;
  player.itemCounts[ItemType.COIN] =
    (player.itemCounts[ItemType.COIN] ?? 0) + amount;
  return true;
}

/** Grant one starter purse for a newly created player record. */
export function startPilot(player: Player): void {
  if (player.pilot) return;
  if (!giveCoins(player, STARTER_COINS)) return;
  player.pilot = { hulls: [], salvageClaims: [] };
}

/** Both hosts require a living actor to stand adjacent to the shipyard. */
export function atShipyard(state: GameState, player: Player): boolean {
  return (
    state.worldSpaceId === BADDLAR_TERMINAL.spaceId &&
    state.worldPlaneId === BADDLAR_TERMINAL.planeId &&
    player.hp > 0 &&
    Math.abs(player.gridX - SHIPYARD_POSITION[0]) +
      Math.abs(player.gridY - SHIPYARD_POSITION[1]) <=
      1
  );
}

/** Validate proximity and debit the actual ground inventory coin stack. */
export function buyHull(
  state: GameState,
  player: Player,
  hull: HullId,
): string {
  if (!atShipyard(state, player))
    return "Visit the Baddlar shipyard to buy a hull.";
  const pilot =
    player.pilot ?? (player.pilot = { hulls: [], salvageClaims: [] });
  if (pilot.hulls.includes(hull))
    return `Your hangar already has a ${HULLS[hull].name}.`;
  if ((player.itemCounts[ItemType.COIN] ?? 0) < HULL_PRICE)
    return `A hull costs ${HULL_PRICE} coins.`;
  consumeItem(player, ItemType.COIN, HULL_PRICE);
  pilot.hulls.push(hull);
  return `${HULLS[hull].name} is ready in your hangar.`;
}

/** Each pilot may withdraw one salvage purse from each marked floor. */
export function claimFacilityCache(state: GameState, player: Player): string {
  if (state.worldSpaceId !== "megacorp" || state.depth < 1 || state.depth > 5)
    return "There is no salvage cache here.";
  const pilot =
    player.pilot ?? (player.pilot = { hulls: [], salvageClaims: [] });
  if (pilot.salvageClaims.includes(state.depth))
    return "You already claimed this floor's salvage cache.";
  if (!giveCoins(player, HULL_PRICE))
    return "Free an inventory slot for the coins.";
  pilot.salvageClaims.push(state.depth);
  return `You collect ${HULL_PRICE} coins from the salvage cache.`;
}
