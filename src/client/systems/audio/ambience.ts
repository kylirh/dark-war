/** Which background recordings belong to a place, and how loud each one is. */

import { areaThemeFor } from "../../../engine/content/area-theme-defs";
import {
  PARK_GROTTO_ADDRESS,
  UPPER_MINE_ADDRESS,
  WASTELAND_ADDRESS,
} from "../../../engine/core/area-regions";
import { WORKSHOP_INTERIOR_ADDRESS } from "../../../engine/core/world-space-content";
import { DayPhase, getWorldTime } from "../../../engine/core/world-clock";
import { GameState } from "../../../engine/types";
import { surfaceAt } from "./footsteps";

export const AMBIENCE_BEDS = [
  "amb-day",
  "amb-night",
  "amb-water",
  "amb-office",
  "amb-hydroponics",
  "amb-cave",
  "amb-space",
] as const;
export type AmbienceBed = (typeof AMBIENCE_BEDS)[number];
export type AmbienceLevels = Partial<Record<AmbienceBed, number>>;

const MEGACORP = "megacorp";
const WATER_EARSHOT_TILES = 6;
const PHASE_BEDS: Record<DayPhase, AmbienceLevels> = {
  dawn: { "amb-day": 0.7, "amb-night": 0.25 },
  day: { "amb-day": 0.8 },
  dusk: { "amb-day": 0.3, "amb-night": 0.6 },
  night: { "amb-night": 0.9 },
};

/** Ambience for the local player's position on their current plane. */
export function ambienceFor(state: GameState): AmbienceLevels {
  return { ...placeBeds(state), "amb-water": waterLevel(state) };
}

function placeBeds(state: GameState): AmbienceLevels {
  switch (state.worldSpaceId) {
    case "outside":
      return PHASE_BEDS[getWorldTime(state).phase];
    // Dry open country: wind and insects, but few birds.
    case WASTELAND_ADDRESS.spaceId:
      return { "amb-day": 0.25, "amb-night": 0.4 };
    // Jenivice is an orchard moon with a sky of its own.
    case "jenivice":
      return { "amb-day": 0.6 };
    case PARK_GROTTO_ADDRESS.spaceId:
    case UPPER_MINE_ADDRESS.spaceId:
      return { "amb-cave": 0.8 };
    case MEGACORP:
      return areaThemeFor(MEGACORP, state.depth).id === "hydroponics"
        ? { "amb-hydroponics": 0.8 }
        : { "amb-office": 0.8 };
    case WORKSHOP_INTERIOR_ADDRESS.spaceId:
      return { "amb-office": 0.5 };
    // Terminals and docks among the stars.
    default:
      return { "amb-space": 0.7 };
  }
}

/** Louder the closer the nearest water is, silent past a few tiles. */
function waterLevel(state: GameState): number {
  const { gridX, gridY } = state.player;
  let nearest = Infinity;
  for (let dy = -WATER_EARSHOT_TILES; dy <= WATER_EARSHOT_TILES; dy++)
    for (let dx = -WATER_EARSHOT_TILES; dx <= WATER_EARSHOT_TILES; dx++)
      if (surfaceAt(state, gridX + dx, gridY + dy) === "water")
        nearest = Math.min(nearest, Math.hypot(dx, dy));
  return Math.max(0, 1 - nearest / (WATER_EARSHOT_TILES + 1));
}
