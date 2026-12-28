/** Every recording the game loads by a computed path, relative to `assets/`. */

import { SOUND_VARIANTS } from "../../../engine/content/sound-effects";
import { AMBIENCE_BEDS } from "./ambience";
import { SCENE_TRACKS, STING_IDS } from "./score";

export const TAURUS_LOOP = "car-engine-loop";
export const SHIP_LOOP = "ship-engine-loop";

/** Short recordings, decoded up front. */
export const SOUND_FILES: readonly string[] = [
  ...Object.values(SOUND_VARIANTS).flat(),
  TAURUS_LOOP,
  SHIP_LOOP,
  ...AMBIENCE_BEDS,
];

/** Long recordings, streamed. */
export const MUSIC_FILES: readonly string[] = [
  ...Object.values(SCENE_TRACKS).flat(),
  ...STING_IDS,
];
