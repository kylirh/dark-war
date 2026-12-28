/** Data-driven environmental sign content for authored and generated worlds. */

import { SignView } from "../types";

export interface SignDefinition {
  readonly title: string;
  readonly text: string;
  /** Semantic artwork family consumed by presentation, never gameplay. */
  readonly artKey: string;
  readonly activity?: SignView["activity"];
}

export const SIGN_DEFS: Readonly<Record<string, SignDefinition>> = {
  "spaceport.wayfinding": {
    title: "Baddlar Spaceport",
    text: "Follow the west side of MegaCorp north to the crossing. The spaceport entrance is at the south end of the block across the street.",
    artKey: "park-wayfinding",
  },
  "spaceport.entrance": {
    title: "Baddlar Spaceport",
    text: "Stand on the marked entrance tile and use Descend to enter the terminal.",
    artKey: "park-wayfinding",
  },
  "spaceport.shipyard": {
    title: "Baddlar Shipyard",
    text: "Every hull costs 100 coins. Recover salvage at caches near the entrance stairs on the first five MegaCorp floors.",
    artKey: "workshop-notice",
    activity: "shipyard",
  },
  "spaceport.concourse": {
    title: "Launch Console",
    text: "Board an owned hull. Flight controls and approach guidance are available at launch.",
    artKey: "workshop-notice",
    activity: "shipyard",
  },
  "spaceport.market-baddlar": {
    title: "Baddlar Freight Desk",
    text: "The greenhouse on Jenivice needs filter kits. The first courier run has no deposit.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.market-jenivice": {
    title: "Sidofanikk Exchange",
    text: "Trade cultures and drop off freight for the greenhouse.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.market-xennon": {
    title: "Xennon Airlock Exchange",
    text: "Surface suits are issued automatically. Local ceramics and machine seals keep the tram working.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.market-lantern": {
    title: "Lantern Relay Service Desk",
    text: "Refuel, repair, and fit out your ship along the safe route.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.market-switchyard": {
    title: "Switchyard Salvage Exchange",
    text: "Bring ore from the belt or outfit a hull for a longer survey.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.greenhouse": {
    title: "Sidofanikk Greenhouse",
    text: "The pump needs one filter kit. Deliver the courier parcel or bring a kit from Baddlar.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.meltwater-bridge": {
    title: "Meltwater Crossing",
    text: "A ceramic deck panel from Xennon would restore this shortcut. The raised return trail remains open.",
    artKey: "park-wayfinding",
    activity: "flight-services",
  },
  "spaceport.solar-relay": {
    title: "Twilight Solar Relay",
    text: "The solar array follows Jenivice’s long day. Its western trail leads back to the landing pad.",
    artKey: "park-wayfinding",
    activity: "flight-services",
  },
  "spaceport.weather-beacon": {
    title: "Meltwater Weather Beacon",
    text: "The meltwater channel marks the edge of the cold side. Follow the raised path south to the port.",
    artKey: "park-wayfinding",
    activity: "flight-services",
  },
  "spaceport.moon-tram": {
    title: "Xennon Mining Tram",
    text: "The tram follows the inner crater rim. A machine seal would restore the signal lights.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },
  "spaceport.moon-mine": {
    title: "Xennon Mine",
    text: "Upper and lower galleries, open to all. The survey camp keeps a spare pickaxe. Follow the ore rails and they will bring you back around.",
    artKey: "park-wayfinding",
  },
  "spaceport.moon-relay": {
    title: "Xennon Signal Relay",
    text: "A clear line of sight to Baddlar keeps the mining outpost in touch with home.",
    artKey: "workshop-notice",
    activity: "flight-services",
  },

  "spaceport.salvage-cache": {
    title: "MegaCorp Salvage Cache",
    text: "One purse is reserved for each pilot.",
    artKey: "workshop-notice",
  },

  "surface.park-welcome": {
    title: "Civic Park",
    text: "Welcome back, builder. The paths may be cracked, but they still lead somewhere good. Keep what can be repaired, plant what can grow, and leave a light on for the next traveler.",
    artKey: "park-wayfinding",
  },
  "settlement.workshop-notice": {
    title: "Workshop Notice",
    text: "Community repair shop: tools, seeds, and sensible advice inside. Bring your harvest or salvage to the crafting bench.",
    artKey: "workshop-notice",
  },
  "settlement.crafting-shed": {
    title: "Crafting Shed",
    text: "Turn the garden harvest and salvaged materials into useful supplies.",
    artKey: "crafting_bench",
    activity: "crafting",
  },
  "settlement.crafting-bench": {
    title: "Park Workshop Bench",
    text: "Cook the garden harvest on the stove or turn loose salvage into useful supplies.",
    artKey: "crafting_bench",
    activity: "crafting",
  },
};

/** Resolve authored sign content without coupling world state to UI markup. */
export function signViewFor(
  placement: SignPlacementLike,
): SignView | undefined {
  const definition = SIGN_DEFS[placement.definitionId];
  if (!definition) return undefined;
  return {
    id: placement.id,
    title: definition.title,
    text: definition.text,
    artKey: definition.artKey,
    ...(definition.activity ? { activity: definition.activity } : {}),
  };
}

interface SignPlacementLike {
  id: string;
  definitionId: string;
}
