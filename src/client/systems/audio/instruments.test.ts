/** Verifies that synthesized notes are in tune, bounded and die away. */

import { describe, expect, it } from "vitest";
import { renderNote, renderRoom, SampledPart } from "./instruments";

const RATE = 48_000;
const PARTS: SampledPart[] = [
  "bass",
  "pluck",
  "mallet",
  "keys",
  "brush",
  "shaker",
];

/** Strength of one frequency over a stretch of the note's body. */
function strength(samples: Float32Array, frequency: number): number {
  let real = 0;
  let imaginary = 0;
  for (let i = 4800; i < 28_800; i++) {
    const phase = (2 * Math.PI * frequency * i) / RATE;
    real += samples[i] * Math.cos(phase);
    imaginary += samples[i] * Math.sin(phase);
  }
  return Math.hypot(real, imaginary);
}

function energy(samples: Float32Array): number {
  return samples.reduce((sum, value) => sum + value * value, 0);
}

describe("renderNote", () => {
  it("never clips, and ends in silence", () => {
    for (const part of PARTS) {
      const samples = renderNote(part, 60, RATE);
      const peak = samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
      expect(peak, part).toBeCloseTo(0.9, 2);
      expect(Math.abs(samples[samples.length - 1]), part).toBeLessThan(0.01);
      const half = samples.length / 2;
      expect(energy(samples.subarray(half)), part).toBeLessThan(
        energy(samples.subarray(0, half)) * 0.3,
      );
    }
  });

  it("is in tune to within about ten cents", () => {
    for (const part of ["bass", "pluck", "mallet", "keys"] as const)
      for (const midi of [45, 57, 69, 81]) {
        const target = 440 * 2 ** ((midi - 69) / 12);
        const samples = renderNote(part, midi, RATE);
        let best = 0;
        let bestCents = -100;
        for (let cents = -40; cents <= 40; cents += 2) {
          const level = strength(samples, target * 2 ** (cents / 1200));
          if (level > best) [best, bestCents] = [level, cents];
        }
        expect(Math.abs(bestCents), `${part} ${midi}`).toBeLessThanOrEqual(10);
      }
  });
});

describe("renderRoom", () => {
  it("gives each ear a different fading tail", () => {
    const [left, right] = renderRoom(8000);
    expect(left).not.toEqual(right);
    expect(energy(left.subarray(left.length / 2))).toBeLessThan(
      energy(left) * 0.05,
    );
  });
});
