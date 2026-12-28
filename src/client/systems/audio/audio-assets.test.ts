/** Guards recordings the general asset reference test cannot judge. */

import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SOUND_VARIANTS } from "../../../engine/content/sound-effects";

const ASSETS = resolve(process.cwd(), "app", "assets");

describe("audio assets", () => {
  it("plays every take that a numbered family has on disk", () => {
    const files = readdirSync(resolve(ASSETS, "sounds"));
    for (const [effect, takes] of Object.entries(SOUND_VARIANTS)) {
      const family = new RegExp(`^${effect}-\\d+\\.ogg$`);
      const onDisk = files.filter((file) => family.test(file));
      expect(takes.length, effect).toBeGreaterThanOrEqual(onDisk.length);
    }
  });
});
