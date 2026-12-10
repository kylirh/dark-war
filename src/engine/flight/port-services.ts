/** Deterministic per-pilot freight, market, and repair transactions. */
import {
  canFitOutfit,
  FLIGHT_OUTFITS,
  FlightContract,
  FlightOutfitId,
  freightUnits,
  maxCargo,
} from "./flight-equipment";
import {
  flightDockFor,
  JENIVICE_BRIDGE,
} from "../core/flight-destination-worlds";
import { FixtureType, StructureType } from "../core/world-semantics";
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
  service:
    | "buy"
    | "sell"
    | "accept"
    | "deliver"
    | "repair"
    | "survey"
    | "fit"
    | "unfit"
    | "service"
    | "contract"
    | "claim"
    | "abandon"
    | "store"
    | "withdraw";
  commodity?: CommodityId;
  outfit?: FlightOutfitId;
  contract?: FlightContract["kind"];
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
const CONTRACTS: Readonly<
  Record<
    FlightContract["kind"],
    {
      from: FlightDockId;
      to: FlightDockId;
      label: string;
      target: number;
      pay: number;
      reserves?: boolean;
    }
  >
> = {
  freight: {
    from: "baddlar",
    to: "jenivice",
    label: "Greenhouse freight",
    target: 0,
    pay: 12,
    reserves: true,
  },
  passenger: {
    from: "xennon",
    to: "baddlar",
    label: "Barlow tram engineer",
    target: 0,
    pay: 12,
    reserves: true,
  },
  escort: {
    from: "lantern",
    to: "lantern",
    label: "Escort a courier for 8 seconds",
    target: 480,
    pay: 14,
  },
  salvage: {
    from: "switchyard",
    to: "switchyard",
    label: "Scoop 3 units of belt ore",
    target: 3,
    pay: 15,
  },
  survey: {
    from: "lantern",
    to: "lantern",
    label: "Scan near the training beacon",
    target: 1,
    pay: 9,
  },
};
const CONTRACT_IDS = Object.keys(CONTRACTS) as FlightContract["kind"][];
const OUTFIT_IDS = Object.keys(FLIGHT_OUTFITS) as FlightOutfitId[];
const PREMIUM_LIMIT = 4;
const REFILL_TICKS = 1200;
const CARGO_IDS = Object.keys(COMMODITIES) as CommodityId[];

export function isPortAction(value: Partial<PortAction>): boolean {
  if (typeof value.signId !== "string" || !/^[a-z:-]{1,64}$/.test(value.signId))
    return false;
  switch (value.service) {
    case "buy":
    case "sell":
      return (
        !!value.commodity &&
        CARGO_IDS.includes(value.commodity) &&
        typeof value.total === "number" &&
        Number.isSafeInteger(value.total) &&
        value.total >= 0
      );
    case "store":
    case "withdraw":
      return !!value.commodity && CARGO_IDS.includes(value.commodity);
    case "fit":
    case "unfit":
      return !!value.outfit && OUTFIT_IDS.includes(value.outfit);
    case "contract":
      return !!value.contract && CONTRACT_IDS.includes(value.contract);
    case "accept":
    case "deliver":
    case "repair":
    case "survey":
    case "service":
    case "claim":
    case "abandon":
      return true;
    default:
      return false;
  }
}

export function cargoUnits(player: Player): number {
  const pilot = player.pilot;
  return (
    freightUnits(pilot?.cargo) +
    Number(pilot?.courier === "en-route") +
    Number(
      pilot?.contract
        ? CONTRACTS[pilot.contract.kind].reserves === true
        : false,
    )
  );
}

export function cargoCapacity(player: Player): number {
  const pilot = player.pilot;
  const hull = pilot?.selectedHull ?? pilot?.hulls[0];
  return hull ? maxCargo(hull, pilot?.outfits?.[hull]) : 0;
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
  if (station === "meltwater-bridge" || station === "moon-tram") {
    const bridge = station === "meltwater-bridge";
    const item = bridge ? "ceramics" : "seals";
    const repaired = pilot.surfaceRepairs?.includes(signId);
    return [
      choice(
        "repair",
        repaired
          ? "Restored"
          : `Restore ${bridge ? "meltwater bridge" : "mining tram"} · 1 ${COMMODITIES[item]}`,
        undefined,
        undefined,
        repaired || !(pilot.cargo?.[item] ?? 0),
      ),
    ];
  }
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
  // "moon-tram" is deliberately absent: it is a seal repair, claimed by the
  // first branch above, which returns before this one can be reached.
  if (["solar-relay", "weather-beacon", "moon-relay"].includes(station))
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
  if (dock === "baddlar") {
    for (const commodity of CARGO_IDS) {
      const carried = pilot.cargo?.[commodity] ?? 0;
      const stored = pilot.locker?.[commodity] ?? 0;
      if (carried)
        options.push(
          choice(
            "store",
            `Store ${COMMODITIES[commodity]} in locker (${carried} aboard)`,
            commodity,
            undefined,
            freightUnits(pilot.locker) + carried > 128,
          ),
        );
      if (stored)
        options.push(
          choice(
            "withdraw",
            `Withdraw ${COMMODITIES[commodity]} (${stored} stored)`,
            commodity,
            undefined,
            cargoUnits(player) >= cargoCapacity(player),
          ),
        );
    }
  }
  if (pilot.contract) {
    const contract = CONTRACTS[pilot.contract.kind];
    if (dock === contract.to)
      options.push(
        choice(
          "claim",
          `Complete ${contract.label} · ${contract.pay} coins`,
          undefined,
          undefined,
          pilot.contract.progress < contract.target,
        ),
      );
    options.push(choice("abandon", "Abandon current contract"));
  } else {
    for (const id of CONTRACT_IDS) {
      const contract = CONTRACTS[id];
      if (
        contract.from !== dock ||
        (id === "freight" && pilot.courier !== "delivered")
      )
        continue;
      const offer = choice(
        "contract",
        `${contract.label} · ${contract.pay} coins`,
        undefined,
        undefined,
        contract.reserves && cargoUnits(player) >= cargoCapacity(player),
      );
      offer.action.contract = id;
      options.push(offer);
    }
  }
  const hull = pilot.selectedHull ?? pilot.hulls[0];
  if (pilot.parked?.[hull])
    options.push(choice("service", `Service ${HULLS[hull].name} · free`));
  if (dock === "lantern" || dock === "switchyard") {
    const fitted = pilot.outfits?.[hull] ?? [];
    for (const id of OUTFIT_IDS) {
      const outfit = FLIGHT_OUTFITS[id];
      const equipped = fitted.includes(id);
      const option = choice(
        equipped ? "unfit" : "fit",
        equipped
          ? `Remove ${outfit.name} · refund ${Math.floor(outfit.price / 2)}`
          : `Fit ${outfit.name} · ${outfit.price} coins`,
        undefined,
        undefined,
        equipped
          ? id === "rack" && cargoUnits(player) > maxCargo(hull)
          : !canFitOutfit(hull, fitted, id) ||
              (player.itemCounts[ItemType.COIN] ?? 0) < outfit.price,
      );
      option.action.outfit = id;
      options.push(option);
    }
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
      order.service === action.service &&
      order.commodity === action.commodity &&
      order.outfit === action.outfit &&
      order.contract === action.contract,
  );
  if (!option || option.disabled) return "This order is unavailable.";
  if (option.action.total !== action.total)
    return "The posted total changed. Review the updated order.";
  const cargo = pilot.cargo ?? (pilot.cargo = {});
  const commodity = action.commodity;
  if (
    commodity &&
    (action.service === "store" || action.service === "withdraw")
  ) {
    const locker = (pilot.locker ??= {});
    const stored = locker[commodity] ?? 0;
    const carried = cargo[commodity] ?? 0;
    const delta =
      action.service === "store"
        ? -carried
        : Math.min(stored, cargoCapacity(player) - cargoUnits(player));
    cargo[commodity] = carried + delta;
    locker[commodity] = stored - delta;
    return delta > 0
      ? "Freight withdrawn from the locker."
      : "Freight stored at Baddlar.";
  }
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
  if (action.service === "repair" && !sign.id.endsWith(":greenhouse")) {
    const bridge = sign.id.endsWith(":meltwater-bridge");
    const commodity = bridge ? "ceramics" : "seals";
    cargo[commodity] = (cargo[commodity] ?? 0) - 1;
    (pilot.surfaceRepairs ??= []).push(sign.id);
    if (bridge) {
      state.worldPlane.editCell(...JENIVICE_BRIDGE, {
        structure: StructureType.BRIDGE_HORIZONTAL,
      });
      state.mapDirty = true;
    } else {
      for (const x of [5, 8, 11])
        state.worldPlane.editCell(x, 14, { fixture: FixtureType.LIGHT });
    }
    return bridge
      ? "The meltwater bridge is open."
      : "The tram signal lights are running.";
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
  const hull = pilot.selectedHull ?? pilot.hulls[0];
  if (action.service === "service") {
    delete pilot.parked?.[hull];
    return "Shields and hull restored. Missiles replenished.";
  }
  if (action.service === "contract" && action.contract) {
    pilot.contract = { kind: action.contract, progress: 0 };
    return `${CONTRACTS[action.contract].label} accepted.`;
  }
  if (action.service === "claim" && pilot.contract) {
    const contract = CONTRACTS[pilot.contract.kind];
    if (!giveCoins(player, contract.pay))
      return "Free an inventory slot for the payout.";
    delete pilot.contract;
    return `Contract complete. You earned ${contract.pay} coins.`;
  }
  if (action.service === "abandon") {
    delete pilot.contract;
    return "Contract abandoned.";
  }
  if (
    action.outfit &&
    (action.service === "fit" || action.service === "unfit")
  ) {
    const outfits = (pilot.outfits ??= {});
    const fitted = (outfits[hull] ??= []);
    const outfit = FLIGHT_OUTFITS[action.outfit];
    if (action.service === "fit") {
      consumeItem(player, ItemType.COIN, outfit.price);
      fitted.push(action.outfit);
      return `${outfit.name} fitted to ${HULLS[hull].name}.`;
    }
    if (!giveCoins(player, Math.floor(outfit.price / 2)))
      return "Free an inventory slot for the refund.";
    outfits[hull] = fitted.filter((id) => id !== action.outfit);
    return `${outfit.name} removed.`;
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
