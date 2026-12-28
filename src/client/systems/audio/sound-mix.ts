/** Mix decisions per cue: level, how often it may repeat, and pitch spread. */

import { SoundEffect } from "../../../engine/content/sound-effects";

interface CueMix {
  /** Multiplier on the recording's own level. */
  gain?: number;
  /** Ignore repeats of this cue that arrive sooner than this. */
  throttleMs?: number;
  /** Random pitch change either way, as a fraction. */
  pitchSpread?: number;
}

const DEFAULT_MIX: Required<CueMix> = {
  gain: 1,
  throttleMs: 45,
  pitchSpread: 0.04,
};

/** Speech, tones and alarms sound wrong when their pitch wanders. */
const STEADY: CueMix = { pitchSpread: 0 };
const FOOTSTEP: CueMix = { throttleMs: 0, pitchSpread: 0.08 };

const CUE_MIX: Partial<Record<SoundEffect, CueMix>> = {
  [SoundEffect.CLICK]: STEADY,
  [SoundEffect.LEVEL_REVEAL]: STEADY,
  [SoundEffect.RECHARGE]: STEADY,
  [SoundEffect.PANIC_BUTTON]: STEADY,
  [SoundEffect.SNAGGLEPUSS_ACK]: STEADY,
  [SoundEffect.SNAGGLEPUSS_MUTTER]: STEADY,
  [SoundEffect.SNAGGLEPUSS_STEAL]: STEADY,
  [SoundEffect.DOOR_SCAN]: { ...STEADY, gain: 1.8 },
  [SoundEffect.DOOR_FIDDLE]: { gain: 1.8 },
  [SoundEffect.EAT]: { gain: 2 },
  [SoundEffect.EXPLOSION]: { throttleMs: 70 },
  [SoundEffect.WALL_CRUMBLE]: { gain: 0.8, throttleMs: 110 },
  [SoundEffect.BULLET_WALL]: { gain: 0.5, pitchSpread: 0.1 },
  [SoundEffect.THROWN_IMPACT]: { gain: 0.8, throttleMs: 90, pitchSpread: 0.1 },
  [SoundEffect.DRY_FIRE]: { gain: 0.6, throttleMs: 220 },
  [SoundEffect.LASER_EMPTY]: { gain: 0.6, throttleMs: 300, pitchSpread: 0 },
  [SoundEffect.DENIED]: { gain: 0.4, throttleMs: 300, pitchSpread: 0 },
  [SoundEffect.PICKUP_ITEM]: { gain: 0.5, throttleMs: 80 },
  [SoundEffect.PICKUP_METAL]: { gain: 0.45, throttleMs: 80 },
  [SoundEffect.PICKUP_TECH]: { gain: 0.45, throttleMs: 80, pitchSpread: 0 },
  [SoundEffect.PICKUP_WEAPON]: { gain: 0.55, throttleMs: 80 },
  [SoundEffect.MUTANT_ALERT]: { gain: 0.6, throttleMs: 250 },
  [SoundEffect.RAT_ALERT]: { gain: 0.35, throttleMs: 250 },
  [SoundEffect.SKULKER_ALERT]: { gain: 0.6, throttleMs: 250 },
  [SoundEffect.MOPPET_ALERT]: { gain: 0.45, throttleMs: 250 },
  [SoundEffect.ROBOT_ALERT]: { gain: 0.55, throttleMs: 250, pitchSpread: 0 },
  [SoundEffect.RAIDER_ALERT]: { gain: 0.6, throttleMs: 250 },
  [SoundEffect.UI_PRESS]: { gain: 0.3, pitchSpread: 0.02 },
  [SoundEffect.UI_OPEN]: { gain: 0.3, throttleMs: 150, pitchSpread: 0.02 },
  [SoundEffect.SHIP_WARNING]: { gain: 0.5, throttleMs: 900, pitchSpread: 0 },
  [SoundEffect.SHIP_GUN]: { gain: 0.45 },
  [SoundEffect.SHIP_MISSILE]: { gain: 0.6 },
  [SoundEffect.STEP_DIRT]: FOOTSTEP,
  [SoundEffect.STEP_FLOOR]: FOOTSTEP,
  [SoundEffect.STEP_GRASS]: FOOTSTEP,
  [SoundEffect.STEP_STONE]: FOOTSTEP,
};

export function mixFor(effect: SoundEffect): Required<CueMix> {
  return { ...DEFAULT_MIX, ...CUE_MIX[effect] };
}
