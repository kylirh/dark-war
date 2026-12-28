/** Verifies spatial attenuation and panning, including the outside seam. */

import { describe, expect, it } from "vitest";
import { Listener, placeCue } from "./cue-placement";

const DUNGEON: Listener = {
  worldX: 0,
  worldY: 0,
  levelKind: "dungeon",
  mapWidthPx: 1000,
  mapHeightPx: 1000,
};

describe("placeCue", () => {
  it("fades positioned sounds with distance", () => {
    const cue = { worldX: 50, worldY: 0, maxDistancePx: 100 };
    expect(placeCue(cue, DUNGEON).gain).toBeCloseTo(0.5);
  });

  it("reaches 18 tiles by default", () => {
    expect(placeCue({ worldX: 288, worldY: 0 }, DUNGEON).gain).toBeCloseTo(0.5);
  });

  it("uses the shortest path across the outside seam", () => {
    const listener: Listener = {
      ...DUNGEON,
      worldX: 10,
      levelKind: "outside",
    };
    const cue = { worldX: 990, worldY: 0, maxDistancePx: 100 };
    const outside = placeCue(cue, listener);
    expect(outside.gain).toBeCloseTo(0.8);
    expect(outside.pan).toBeLessThan(0);
    const inside = placeCue(cue, { ...listener, levelKind: "dungeon" });
    expect(inside.gain).toBeCloseTo(0);
    expect(inside.pan).toBeGreaterThan(0);
  });

  it("keeps a minimum level, bounded from 0 to 1", () => {
    const far = { worldX: 900, worldY: 0, maxDistancePx: 100 };
    const gain = (minimumVolumeScale: number): number =>
      placeCue({ ...far, minimumVolumeScale }, DUNGEON).gain;
    expect(gain(0.6)).toBeCloseTo(0.6);
    expect(gain(-0.5)).toBeCloseTo(0);
    expect(gain(1.5)).toBeCloseTo(1);
  });

  it("treats a non-positive range as one pixel", () => {
    const cue = { worldX: 1, worldY: 0, maxDistancePx: 0 };
    expect(placeCue(cue, DUNGEON).gain).toBeCloseTo(0);
  });

  it("plays unpositioned sounds centered at full level", () => {
    const centered = { gain: 1, pan: 0 };
    expect(placeCue({}, DUNGEON)).toEqual(centered);
    expect(placeCue({ worldX: 5 }, DUNGEON)).toEqual(centered);
    expect(placeCue({ worldY: 5 }, DUNGEON)).toEqual(centered);
  });
});
