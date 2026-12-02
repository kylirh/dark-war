/** Persistent spaceport ownership and coin transactions shared by both hosts. */
import type {
  FlightContract,
  FlightOutfitId,
  ParkedHull,
} from "./flight-equipment";
import type { CommodityId } from "./port-services";
import { GameState, ItemType, Player } from "../types";
import { addToInventory, consumeItem } from "../utils/inventory";
import { FlightDockId, HULL_PRICE, HULLS, HullId } from "./flight-content";
import {
  flightDockFor,
  PORT_CONSOLES,
} from "../core/flight-destination-worlds";

export interface PilotProgress {
  hulls: HullId[];
  salvageClaims: number[];
  lastDock?: FlightDockId;
  selectedHull?: HullId;
  cargo?: Partial<Record<CommodityId, number>>;
  locker?: Partial<Record<CommodityId, number>>;
  demand?: Partial<Record<FlightDockId, Partial<Record<CommodityId, number>>>>;
  courier?: "en-route" | "delivered";
  greenhouseRepaired?: boolean;
  surfaceRepairs?: string[];
  surveyed?: string[];
  outfits?: Partial<Record<HullId, FlightOutfitId[]>>;
  parked?: Partial<Record<HullId, ParkedHull>>;
  contract?: FlightContract;
}

export const STARTER_COINS = 100;

export function giveCoins(player: Player, amount: number): boolean {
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
  return atFlightPort(state, player) === "baddlar";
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
  pilot.selectedHull ??= hull;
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

/** Validate the shared launch console beside each landed pilot. */
export function atFlightPort(
  state: GameState,
  player: Player,
): FlightDockId | undefined {
  const dock = flightDockFor(state.worldSpaceId, state.worldPlaneId);
  if (!dock || player.hp <= 0) return undefined;
  const [x, y] = PORT_CONSOLES[dock];
  return Math.abs(player.gridX - x) + Math.abs(player.gridY - y) <= 1
    ? dock
    : undefined;
}
