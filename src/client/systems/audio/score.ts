/** The recorded score: every track, and the scenes that draw from it. */

export type MusicScene =
  | "menu"
  | "briefing"
  | "day"
  | "golden"
  | "night"
  | "offices"
  | "hydroponics"
  | "driving"
  | "flight"
  | "tension"
  | "combat"
  | "boss"
  | "fallen";

export const STING_IDS = [
  "sting-dawn",
  "sting-nightfall",
  "sting-discovery",
] as const;
export type StingId = (typeof STING_IDS)[number];

/** Calm scenes leave silence between pieces and invite the live ensemble. */
export const EXPLORATION_SCENES = [
  "day",
  "golden",
  "night",
  "offices",
  "hydroponics",
  "flight",
] as const satisfies readonly MusicScene[];
export type ExplorationScene = (typeof EXPLORATION_SCENES)[number];

export const SCENE_TRACKS: Record<MusicScene, readonly string[]> = {
  menu: ["main-theme"],
  briefing: ["briefing"],
  day: ["day-1", "day-2", "day-3", "main-theme"],
  golden: ["golden-hour", "day-2"],
  night: ["night-1", "night-2"],
  offices: ["office-1", "office-2"],
  hydroponics: ["hydroponics-1", "hydroponics-2"],
  driving: ["driving-1"],
  flight: ["flight-1", "flight-2"],
  tension: ["tension-1"],
  combat: ["combat-1", "combat-2"],
  boss: ["boss-1"],
  fallen: ["fallen"],
};

export function isExploration(scene: MusicScene): scene is ExplorationScene {
  return (EXPLORATION_SCENES as readonly MusicScene[]).includes(scene);
}
