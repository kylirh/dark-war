/** Turns movement into footsteps that match the ground underfoot. */

import { SoundEffect } from "../../../engine/content/sound-effects";
import { GroundType } from "../../../engine/core/world-semantics";
import { GameState } from "../../../engine/types";
import { wrapDelta, wrapValue } from "../../../engine/utils/wrap";

export type Surface = "floor" | "grass" | "dirt" | "stone" | "water";

const STRIDE_PX = 44;
/** A longer jump is a teleport, a respawn or a level change, not a step. */
const MAX_FRAME_TRAVEL_PX = 24;

const SURFACE_STEPS: Record<Surface, SoundEffect> = {
  floor: SoundEffect.STEP_FLOOR,
  grass: SoundEffect.STEP_GRASS,
  dirt: SoundEffect.STEP_DIRT,
  stone: SoundEffect.STEP_STONE,
  water: SoundEffect.SPLASH,
};

const GROUND_SURFACES: Partial<Record<GroundType, Surface>> = {
  [GroundType.GRASS]: "grass",
  [GroundType.WEEDS]: "grass",
  [GroundType.DIRT]: "dirt",
  [GroundType.PARK_PATH]: "dirt",
  [GroundType.STONE]: "stone",
  [GroundType.ASPHALT]: "stone",
  [GroundType.SIDEWALK]: "stone",
  [GroundType.WATER_SHALLOW]: "water",
  [GroundType.WATER_DEEP]: "water",
  [GroundType.WATER_RIVER]: "water",
};

export function surfaceAt(state: GameState, x: number, y: number): Surface {
  const plane = state.worldPlane;
  if (state.levelKind === "outside") {
    x = wrapValue(x, plane.width);
    y = wrapValue(y, plane.height);
  } else if (x < 0 || y < 0 || x >= plane.width || y >= plane.height)
    return "floor";
  const ground = plane.layers.ground[plane.indexFor(x, y)] as GroundType;
  return GROUND_SURFACES[ground] ?? "floor";
}

export interface Footstep {
  effect: SoundEffect;
  worldX: number;
  worldY: number;
}

/** Measures distance walked, so faster movement gives quicker steps. */
export class FootstepTracker {
  private readonly walkers = new Map<
    string,
    { x: number; y: number; travelX: number; travelY: number }
  >();

  /** Steps taken since the last call by living players who are on foot. */
  public update(state: GameState, riding: readonly string[]): Footstep[] {
    const steps: Footstep[] = [];
    const wraps = state.levelKind === "outside";
    const width = state.mapWidth * 32;
    const height = state.mapHeight * 32;
    const present = new Set<string>();
    for (const player of state.players) {
      if (player.hp <= 0 || riding.includes(player.id)) continue;
      present.add(player.id);
      const { worldX: x, worldY: y } = player;
      const walker = this.walkers.get(player.id);
      if (!walker) {
        this.walkers.set(player.id, { x, y, travelX: 0, travelY: 0 });
        continue;
      }
      const dx = wraps ? wrapDelta(walker.x, x, width) : x - walker.x;
      const dy = wraps ? wrapDelta(walker.y, y, height) : y - walker.y;
      walker.x = x;
      walker.y = y;
      if (Math.hypot(dx, dy) > MAX_FRAME_TRAVEL_PX) continue;
      // Net travel, so being jostled in place makes no steps.
      walker.travelX += dx;
      walker.travelY += dy;
      if (Math.hypot(walker.travelX, walker.travelY) < STRIDE_PX) continue;
      walker.travelX = walker.travelY = 0;
      const surface = surfaceAt(state, player.gridX, player.gridY);
      steps.push({ effect: SURFACE_STEPS[surface], worldX: x, worldY: y });
    }
    for (const id of this.walkers.keys())
      if (!present.has(id)) this.walkers.delete(id);
    return steps;
  }
}
