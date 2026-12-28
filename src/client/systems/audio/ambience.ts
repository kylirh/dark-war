/** Which background recordings belong to a place, and how loud each one is. */

import { facilityFloorForDepth } from "../../../engine/content/facility-floor-defs";
import { BADDLAR_TERMINAL } from "../../../engine/core/spaceport-world";
import { CAVE_ENTRY_ADDRESS } from "../../../engine/core/world-space-content";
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

const WATER_EARSHOT_TILES = 6;
const PHASE_BEDS: Record<DayPhase, AmbienceLevels> = {
  dawn: { "amb-day": 0.7, "amb-night": 0.25 },
  day: { "amb-day": 0.8 },
  dusk: { "amb-day": 0.3, "amb-night": 0.6 },
  night: { "amb-night": 0.9 },
};

/** Ambience for the local player's position on their current plane. */
export function ambienceFor(state: GameState): AmbienceLevels {
  const water = waterLevel(state);
  if (state.levelKind === "outside")
    return { ...PHASE_BEDS[getWorldTime(state).phase], "amb-water": water };
  const bed = indoorBed(state);
  return { [bed]: 0.8, "amb-water": water * 0.7 };
}

function indoorBed(state: GameState): AmbienceBed {
  switch (state.worldSpaceId) {
    case CAVE_ENTRY_ADDRESS.spaceId:
      return "amb-cave";
    case BADDLAR_TERMINAL.spaceId:
      return "amb-space";
    default:
      return state.depth > 0 &&
        facilityFloorForDepth(state.depth).id === "hydroponics"
        ? "amb-hydroponics"
        : "amb-office";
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
