/** Hull fitting limits and shared transfer of freight and condition. */
import type { Player } from "../types";
import { FlightDockId, HULLS, HullId } from "./flight-content";
import type { FlightShip, FlightState } from "./flight-world";
import type { CommodityId } from "./port-services";

export const FLIGHT_OUTFITS = {
  rack: { name: "Cargo rack", price: 15, load: 2 },
  sink: { name: "Heat sink", price: 18, load: 2 },
  scoop: { name: "Mining scoop", price: 12, load: 1 },
  scanner: { name: "Survey scanner", price: 12, load: 1 },
  shield: { name: "Shield reserve", price: 20, load: 3 },
  vanes: { name: "Steering vanes", price: 18, load: 2 },
} as const;
export type FlightOutfitId = keyof typeof FLIGHT_OUTFITS;
export const FLIGHT_OUTFIT_IDS = Object.keys(
  FLIGHT_OUTFITS,
) as FlightOutfitId[];
export type Freight = Partial<Record<CommodityId, number>>;

export interface FlightContract {
  kind: "freight" | "passenger" | "escort" | "salvage" | "survey";
  progress: number;
}
export interface ParkedHull {
  armor: number;
  shield: number;
}

const HULL_SLOTS: Readonly<Record<HullId, number>> = {
  retrowflex: 2,
  vezrik: 2,
  dromvok: 2,
  tarkoz: 2,
  avarren: 4,
  vyssaro: 3,
};

export function canFitOutfit(
  hull: HullId,
  fitted: readonly FlightOutfitId[],
  outfit: FlightOutfitId,
): boolean {
  return (
    !fitted.includes(outfit) &&
    fitted.length < HULL_SLOTS[hull] &&
    fitted.reduce<number>(
      (sum, id) => sum + FLIGHT_OUTFITS[id].load,
      FLIGHT_OUTFITS[outfit].load,
    ) <= 5
  );
}

export function maxCargo(
  hull: HullId,
  fitted: readonly FlightOutfitId[] = [],
): number {
  return HULLS[hull].cargo + (fitted.includes("rack") ? 3 : 0);
}

export function freightUnits(freight: Freight | undefined): number {
  return Object.values(freight ?? {}).reduce((sum, count) => sum + count, 0);
}

export function maxShield(ship: FlightShip): number {
  return HULLS[ship.hull].shield + (ship.outfits?.includes("shield") ? 14 : 0);
}

/** Airborne cargo is owned by the ship until the same pilot lands. */
export function loadFlightHull(
  ship: FlightShip,
  player: Player,
  port: FlightDockId,
): void {
  const pilot = player.pilot;
  if (!pilot) return;
  pilot.selectedHull = ship.hull;
  pilot.lastDock = port;
  ship.outfits = [...(pilot.outfits?.[ship.hull] ?? [])];
  ship.freight = pilot.cargo ?? {};
  ship.contract = pilot.contract ? { ...pilot.contract } : undefined;
  ship.missionFreight =
    Number(pilot.courier === "en-route") +
    Number(
      pilot.contract?.kind === "freight" ||
        pilot.contract?.kind === "passenger",
    );
  delete pilot.cargo;
  const condition = pilot.parked?.[ship.hull];
  if (condition) {
    ship.vitals.armor = Math.min(ship.vitals.armor, condition.armor);
    ship.vitals.shield = Math.min(maxShield(ship), condition.shield);
  } else ship.vitals.shield = maxShield(ship);
}

/** Rescue preserves licenses and fitted hardware. Normal docking banks freight. */
export function parkFlightHull(
  state: FlightState,
  ship: FlightShip,
  player: Player,
  port: FlightDockId,
  rescue: boolean,
): void {
  const pilot = player.pilot;
  if (!pilot) return;
  if (ship.practiceVitals) ship.vitals = ship.practiceVitals;
  ship.practiceVitals = undefined;
  ship.practice = false;
  pilot.lastDock = port;
  const parked = (pilot.parked ??= {});
  if (rescue) {
    delete pilot.contract;
    delete parked[ship.hull];
    if (freightUnits(ship.freight)) {
      const salvage = (state.salvage ??= []);
      const id = state.nextSalvageId ?? 1;
      const crate = {
        id,
        x: ship.x,
        y: ship.y,
        cargo: { ...ship.freight },
        ownerId: ship.id,
        exclusiveUntil: state.tick + 900,
        expires: state.tick + 3600,
      };
      const debris =
        salvage.length >= 128 ? salvage.findIndex((item) => !item.ownerId) : -1;
      if (debris >= 0) salvage.splice(debris, 1);
      if (salvage.length < 128) {
        state.nextSalvageId = id + 1;
        salvage.push(crate);
      } else {
        // The rescue tug returns freight when the field is full of owned wrecks.
        pilot.cargo = crate.cargo;
      }
    }
    if (pilot.courier === "en-route") delete pilot.courier;
  } else {
    pilot.cargo = ship.freight ?? {};
    pilot.contract = ship.contract;
    parked[ship.hull] = {
      armor: ship.vitals.armor,
      shield: ship.vitals.shield,
    };
  }
}
