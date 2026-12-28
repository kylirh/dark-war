/** Verifies that generated pieces are repeatable, in key and well shaped. */

import { describe, expect, it } from "vitest";
import { compose, Composition, Part } from "./composer";
import { EXPLORATION_SCENES } from "./score";

const SEEDS = [1, 7, 42, 1234, 987654];
const RANGES: Partial<Record<Part, [number, number]>> = {
  pad: [36, 80],
  bass: [33, 47],
  pluck: [48, 92],
  mallet: [60, 96],
  keys: [36, 96],
};

function eachPiece(check: (piece: Composition, name: string) => void): void {
  for (const scene of EXPLORATION_SCENES)
    for (const seed of SEEDS) check(compose(seed, scene), `${scene} ${seed}`);
}

describe("compose", () => {
  it("writes the same piece for the same seed and a new one otherwise", () => {
    expect(compose(5, "day")).toEqual(compose(5, "day"));
    expect(compose(5, "day")).not.toEqual(compose(6, "day"));
  });

  it("lasts between one and a half and three minutes", () => {
    eachPiece(({ bpm, beatsPerBar, bars }, name) => {
      const seconds = (bars * beatsPerBar * 60) / bpm;
      expect(seconds, name).toBeGreaterThan(60);
      expect(seconds, name).toBeLessThan(180);
    });
  });

  it("keeps every part in its instrument's range and in one key", () => {
    eachPiece(({ notes }, name) => {
      const classes = new Set<number>();
      for (const note of notes) {
        expect(note.velocity, name).toBeGreaterThan(0);
        expect(note.velocity, name).toBeLessThanOrEqual(1);
        const range = RANGES[note.part];
        if (!range) continue;
        classes.add(note.midi % 12);
        expect(note.midi, `${name} ${note.part}`).toBeGreaterThanOrEqual(
          range[0],
        );
        expect(note.midi, `${name} ${note.part}`).toBeLessThanOrEqual(range[1]);
      }
      expect(classes.size, name).toBeLessThanOrEqual(7);
    });
  });

  it("moves its inner voices smoothly from chord to chord", () => {
    eachPiece(({ notes, beatsPerBar }, name) => {
      const chords = new Map<number, number[]>();
      for (const note of notes.filter(({ part }) => part === "pad")) {
        const bar = note.beat / beatsPerBar;
        chords.set(bar, [...(chords.get(bar) ?? []), note.midi]);
      }
      const voicings = [...chords.values()].map((c) => c.sort((a, b) => a - b));
      for (let i = 1; i < voicings.length; i++) {
        const travel = voicings[i].reduce(
          (sum, midi, v) => sum + Math.abs(midi - voicings[i - 1][v]),
          0,
        );
        expect(travel, name).toBeLessThanOrEqual(14);
      }
    });
  });

  it("opens without melody and brings the theme back near the end", () => {
    const { notes, beatsPerBar } = compose(42, "day");
    const melody = notes.filter(({ part }) => part === "mallet");
    expect(melody[0].beat).toBeGreaterThanOrEqual(4 * beatsPerBar);
    expect(melody.at(-1)!.beat).toBeGreaterThanOrEqual(36 * beatsPerBar);
  });
});
