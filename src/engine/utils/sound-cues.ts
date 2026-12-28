/** Queues sound cues that are either heard in the world or by one player. */

import { SoundEffect } from "../content/sound-effects";
import { CELL_CONFIG, GameState, SoundCue } from "../types";

interface WorldPoint {
  worldX: number;
  worldY: number;
}

/** Everyone in earshot hears this, quieter and panned with distance. */
export function queueWorldSound(
  state: GameState,
  effect: SoundEffect,
  at: WorldPoint,
  options: Partial<SoundCue> = {},
): void {
  // Some focused test states carry no presentation queues.
  state.pendingSounds?.push({
    effect,
    worldX: at.worldX,
    worldY: at.worldY,
    ...options,
  });
}

/** World sound at the center of a map cell. */
export function queueTileSound(
  state: GameState,
  effect: SoundEffect,
  x: number,
  y: number,
): void {
  queueWorldSound(state, effect, {
    worldX: (x + 0.5) * CELL_CONFIG.w,
    worldY: (y + 0.5) * CELL_CONFIG.h,
  });
}

/** Feedback only the acting player should hear, such as an empty click. */
export function queuePrivateSound(
  state: GameState,
  effect: SoundEffect,
  playerId: string,
): void {
  state.pendingSounds?.push({ effect, audiencePlayerIds: [playerId] });
}
