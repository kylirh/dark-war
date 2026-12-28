/** Where a world sound sits for one listener: how loud and how far left. */

import { LevelKind, SoundCue } from "../../../engine/types";
import { wrapDelta } from "../../../engine/utils/wrap";

const DEFAULT_MAX_SOUND_DISTANCE_PX = 32 * 18;
/** Distance to the side at which a sound is panned as far as it goes. */
const FULL_PAN_DISTANCE_PX = 32 * 12;
const MAX_PAN = 0.75;

export interface Listener {
  worldX: number;
  worldY: number;
  levelKind: LevelKind;
  mapWidthPx: number;
  mapHeightPx: number;
}

export type PositionedCue = Omit<SoundCue, "effect">;

export interface CuePlacement {
  gain: number;
  pan: number;
}

/** Uses the shortest path, so sounds carry across the outside world's seam. */
export function placeCue(cue: PositionedCue, listener: Listener): CuePlacement {
  if (cue.worldX === undefined || cue.worldY === undefined)
    return { gain: 1, pan: 0 };
  const wraps = listener.levelKind === "outside";
  const dx = wraps
    ? wrapDelta(listener.worldX, cue.worldX, listener.mapWidthPx)
    : cue.worldX - listener.worldX;
  const dy = wraps
    ? wrapDelta(listener.worldY, cue.worldY, listener.mapHeightPx)
    : cue.worldY - listener.worldY;
  const range = Math.max(1, cue.maxDistancePx ?? DEFAULT_MAX_SOUND_DISTANCE_PX);
  const floor = Math.max(0, Math.min(1, cue.minimumVolumeScale ?? 0));
  const distance = Math.min(1, Math.hypot(dx, dy) / range);
  const side = Math.max(-1, Math.min(1, dx / FULL_PAN_DISTANCE_PX));
  return { gain: 1 - distance * (1 - floor), pan: side * MAX_PAN };
}
