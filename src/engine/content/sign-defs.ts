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
    text: "Community repair shop: tools, seeds, and sensible advice inside. Visit Everett’s Arcade in the southeast corner inside. Look for the gold marquee.",
    artKey: "workshop-notice",
  },
  "settlement.crafting-bench": {
    title: "Park Workshop Bench",
    text: "Cook the garden harvest on the stove or turn loose salvage into useful supplies.",
    artKey: "crafting_bench",
    activity: "crafting",
  },
  "settlement.beacon-relay": {
    title: "Everett’s Arcade",
    text: "A salvaged cabinet hums. Its little garden is waiting for daylight.",
    artKey: "arcade_cabinet",
    activity: "beacon-relay",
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
