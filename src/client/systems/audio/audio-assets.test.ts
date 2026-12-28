/** Verifies that everything the game can play exists, and nothing stray does. */

import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SOUND_VARIANTS } from "../../../engine/content/sound-effects";
import { AMBIENCE_BEDS } from "./ambience";
import { SCENE_TRACKS } from "./score";

const ASSETS = resolve(process.cwd(), "app", "assets");
const STINGS = ["sting-dawn", "sting-nightfall", "sting-discovery"];

function missing(folder: string, stems: readonly string[]): string[] {
  return stems.filter((s) => !existsSync(resolve(ASSETS, folder, `${s}.ogg`)));
}

describe("audio assets", () => {
  it("has every take of every sound effect, loop and ambience bed", () => {
    const loops = ["car-engine-loop", "ship-engine-loop", ...AMBIENCE_BEDS];
    const effects = Object.values(SOUND_VARIANTS).flat();
    expect(missing("sounds", [...effects, ...loops])).toEqual([]);
  });

  it("plays every take that a numbered family has on disk", () => {
    const files = readdirSync(resolve(ASSETS, "sounds"));
    for (const [effect, takes] of Object.entries(SOUND_VARIANTS)) {
      const family = new RegExp(`^${effect}-\\d+\\.ogg$`);
      const onDisk = files.filter((file) => family.test(file));
      expect(takes.length, effect).toBeGreaterThanOrEqual(onDisk.length);
    }
  });

  it("has exactly the music the score names", () => {
    const score = new Set([...Object.values(SCENE_TRACKS).flat(), ...STINGS]);
    const onDisk = readdirSync(resolve(ASSETS, "music"))
      .filter((file) => file.endsWith(".ogg"))
      .map((file) => file.replace(".ogg", ""));
    expect(onDisk.sort()).toEqual([...score].sort());
  });

  it("contains no unconverted source audio", () => {
    for (const folder of ["sounds", "music"]) {
      const sources = readdirSync(resolve(ASSETS, folder)).filter((file) =>
        /\.(wav|mp3|m4a)$/i.test(file),
      );
      expect(sources).toEqual([]);
    }
  });
});
