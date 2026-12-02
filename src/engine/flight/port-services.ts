/** Deterministic per-pilot freight, market, and repair transactions. */
import { flightDockFor } from "../core/flight-destination-worlds";
import { FixtureType } from "../core/world-semantics";
import { GameState, ItemType, Player } from "../types";
import { consumeItem } from "../utils/inventory";
import { FlightDockId, HULLS } from "./flight-content";
import { giveCoins } from "./pilot-progress";

export const COMMODITIES = {
  filters: "Filter kits",
  cultures: "Jungle cultures",
  ceramics: "Lunar ceramics",
  seals: "Machine seals",
  ore: "Belt ore",
} as const;
export type CommodityId = keyof typeof COMMODITIES;
export type PortAction = {
  type: "PORT_SERVICE";
  signId: string;
  service: "buy" | "sell" | "accept" | "deliver" | "repair" | "survey";
  commodity?: CommodityId;
  total?: number;
};
export interface PortOption {
  label: string;
  action: PortAction;
  disabled?: boolean;
}

const MARKETS: Readonly<
  Record<
    FlightDockId,
    {
      buy: Partial<Record<CommodityId, number>>;
      sell: Partial<Record<CommodityId, readonly [number, number]>>;
    }
  >
> = {
  baddlar: {
    buy: { filters: 4, seals: 4 },
    sell: { cultures: [6, 10], ceramics: [7, 11] },
  },
  jenivice: { buy: { cultures: 5 }, sell: { filters: [5, 8] } },
  xennon: { buy: { ceramics: 6 }, sell: { seals: [6, 9] } },
  lantern: { buy: { seals: 5 }, sell: { cultures: [5, 7], ceramics: [6, 8] } },
  switchyard: { buy: { ceramics: 7 }, sell: { ore: [4, 8], seals: [5, 8] } },
};
const PREMIUM_LIMIT = 4;
const REFILL_TICKS = 1200;
const CARGO_IDS = Object.keys(COMMODITIES) as CommodityId[];

export function isPortAction(value: Partial<PortAction>): boolean {
  return (
    typeof value.signId === "string" &&
    /^[a-z:-]{1,64}$/.test(value.signId) &&
    (value.service === "buy" || value.service === "sell"
      ? typeof value.commodity === "string" &&
        CARGO_IDS.includes(value.commodity) &&
        typeof value.total === "number" &&
        Number.isSafeInteger(value.total) &&
        value.total >= 0
      : value.service === "accept" ||
        value.service === "deliver" ||
        value.service === "repair" ||
        value.service === "survey")
  );
}

export function cargoUnits(player: Player): number {
  return (
    Object.values(player.pilot?.cargo ?? {}).reduce(
      (sum, count) => sum + count,
      0,
    ) + (player.pilot?.courier === "en-route" ? 1 : 0)
  );
}

export function cargoCapacity(player: Player): number {
  const hull = player.pilot?.selectedHull ?? player.pilot?.hulls[0];
  return hull ? HULLS[hull].cargo : 0;
}

function premium(
  player: Player,
  dock: FlightDockId,
  commodity: CommodityId,
): number {
  return player.pilot?.demand?.[dock]?.[commodity] ?? PREMIUM_LIMIT;
}

/** Compute the displayed one-unit order and carry its total into the command. */
export function portOptions(player: Player, signId: string): PortOption[] {
  const pilot = player.pilot;
  if (!pilot || !pilot.hulls.length) return [];
  const [dock, station] = signId.split(":") as [FlightDockId, string];
  const choice = (
    service: PortAction["service"],
    label: string,
    commodity?: CommodityId,
    total?: number,
    disabled?: boolean,
  ): PortOption => ({
    label,
    action: { type: "PORT_SERVICE", signId, service, commodity, total },
    disabled,
  });
  if (station === "greenhouse")
    return [
      choice(
        "repair",
        pilot.greenhouseRepaired
          ? "Greenhouse pump restored"
          : "Restore the pump · 1 kit",
        undefined,
        undefined,
        pilot.greenhouseRepaired || !(pilot.cargo?.filters ?? 0),
      ),
    ];
  if (
    ["solar-relay", "weather-beacon", "moon-tram", "moon-relay"].includes(
      station,
    )
  )
    return [
      choice(
        "survey",
        "Record survey · 5 coins",
        undefined,
        undefined,
        pilot.surveyed?.includes(signId),
      ),
    ];
  if (station !== `market-${dock}` || !MARKETS[dock]) return [];
  const { buy, sell } = MARKETS[dock];
  const options: PortOption[] = [];
  if (dock === "baddlar" && !pilot.courier)
    options.push(
      choice(
        "accept",
        "Accept greenhouse delivery · free",
        undefined,
        undefined,
        cargoUnits(player) >= cargoCapacity(player),
      ),
    );
  if (dock === "jenivice" && pilot.courier === "en-route")
    options.push(choice("deliver", "Deliver filter kits · earn 20 coins"));
  for (const commodity of CARGO_IDS) {
    const cost = buy[commodity];
    if (cost !== undefined)
      options.push(
        choice(
          "buy",
          `Buy 1 ${COMMODITIES[commodity]} · ${cost} coins`,
          commodity,
          cost,
          cargoUnits(player) >= cargoCapacity(player) ||
            (player.itemCounts[ItemType.COIN] ?? 0) < cost,
        ),
      );
    const prices = sell[commodity];
    if (!prices) continue;
    const allowance = premium(player, dock, commodity);
    const total = allowance ? prices[1] : prices[0];
    options.push(
      choice(
        "sell",
        `Sell 1 ${COMMODITIES[commodity]} · ${total} coins (${allowance} premium left, base ${prices[0]})`,
        commodity,
        total,
        !(pilot.cargo?.[commodity] ?? 0),
      ),
    );
  }
  return options;
}

/** Apply a valid nearby order once to coins, freight, demand, and repair state. */
export function runPortService(
  state: GameState,
  player: Player,
  action: PortAction,
): string {
  const sign = state.signs.find(({ id }) => id === action.signId);
  const dock = flightDockFor(state.worldSpaceId, state.worldPlaneId);
  const pilot = player.pilot;
  if (
    !sign ||
    !dock ||
    !sign.id.startsWith(`${dock}:`) ||
    !pilot ||
    player.hp <= 0 ||
    Math.abs(player.gridX - sign.x) + Math.abs(player.gridY - sign.y) > 1
  )
    return "Stand beside the service desk to use it.";
  const option = portOptions(player, action.signId).find(
    ({ action: order }) =>
      order.service === action.service && order.commodity === action.commodity,
  );
  if (!option || option.disabled) return "This order is unavailable.";
  if (option.action.total !== action.total)
    return "The posted total changed. Review the updated order.";
  const cargo = pilot.cargo ?? (pilot.cargo = {});
  const commodity = action.commodity;
  if (action.service === "buy" && commodity && action.total) {
    consumeItem(player, ItemType.COIN, action.total);
    cargo[commodity] = (cargo[commodity] ?? 0) + 1;
    return `Loaded one unit of ${COMMODITIES[commodity]}.`;
  }
  if (action.service === "sell" && commodity && action.total) {
    if (!giveCoins(player, action.total))
      return "Free an inventory slot for the coins.";
    cargo[commodity] = (cargo[commodity] ?? 0) - 1;
    const demand = (pilot.demand ??= {});
    const portDemand = (demand[dock] ??= {});
    portDemand[commodity] = Math.max(0, premium(player, dock, commodity) - 1);
    return `Sold one unit of ${COMMODITIES[commodity]} for ${action.total} coins.`;
  }
  if (action.service === "accept") {
    pilot.courier = "en-route";
    return "Freight loaded. Deliver it to the Sidofanikk Exchange on Jenivice.";
  }
  if (action.service === "deliver") {
    if (!giveCoins(player, 20)) return "Free an inventory slot for the payout.";
    pilot.courier = "delivered";
    cargo.filters = (cargo.filters ?? 0) + 1;
    return "Delivery complete. The greenhouse crew left one filter kit for the pump.";
  }
  if (action.service === "repair") {
    cargo.filters = (cargo.filters ?? 0) - 1;
    pilot.greenhouseRepaired = true;
    for (const x of [28, 30, 34, 36])
      state.worldPlane.editCell(x, 9, { fixture: FixtureType.FLOWERS });
    return "The pump is running and the greenhouse is irrigated.";
  }
  if (action.service === "survey") {
    if (!giveCoins(player, 5))
      return "Free an inventory slot for the survey fee.";
    (pilot.surveyed ??= []).push(sign.id);
    return "Survey recorded. You earned 5 coins.";
  }
  return "This service is unavailable.";
}

interface DemandClock {
  dock: FlightDockId;
  progress: number;
}
const clocks = new WeakMap<Player, DemandClock>();

/** Refill only while this pilot occupies a trading port, in simulation time. */
export function tickPortDemand(state: GameState): void {
  const dock = flightDockFor(state.worldSpaceId, state.worldPlaneId);
  for (const player of state.players) {
    if (!dock || player.hp <= 0) {
      clocks.delete(player);
      continue;
    }
    const allowances = player.pilot?.demand?.[dock];
    if (!allowances) continue;
    const old = clocks.get(player);
    const clock = old?.dock === dock ? old : { dock, progress: 0 };
    clocks.set(player, clock);
    if (++clock.progress < REFILL_TICKS) continue;
    clock.progress = 0;
    for (const commodity of CARGO_IDS) {
      const amount = allowances[commodity];
      if (amount !== undefined && amount < PREMIUM_LIMIT)
        allowances[commodity] = amount + 1;
    }
  }
}
