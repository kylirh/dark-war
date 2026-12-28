/** Verifies scheduling, tempo and resuming with a recorded fake context. */

import { describe, expect, it } from "vitest";
import { compose } from "./composer";
import { Ensemble } from "./ensemble";

/** Accepts any node call; only the clock and source start times matter. */
function fakeContext() {
  const starts: number[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    setTargetAtTime() {},
  });
  const node = () => ({
    gain: param(),
    pan: param(),
    frequency: param(),
    detune: param(),
    playbackRate: param(),
    connect: (next: unknown) => next,
    disconnect() {},
    start: (at: number) => void starts.push(at),
    stop() {},
  });
  const context = {
    currentTime: 0,
    sampleRate: 8000,
    createGain: node,
    createConvolver: node,
    createStereoPanner: node,
    createBiquadFilter: node,
    createBufferSource: node,
    createOscillator: node,
    createBuffer: (_: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    }),
  };
  return { context, starts };
}

function rehearsal() {
  const { context, starts } = fakeContext();
  const ensemble = new Ensemble(
    context as unknown as BaseAudioContext,
    {} as AudioNode,
  );
  const advance = (seconds: number): boolean => {
    let ended = false;
    for (let t = 0; t < seconds; t += 0.2) {
      context.currentTime += 0.2;
      ended = ensemble.update() || ended;
    }
    return ended;
  };
  return { ensemble, starts, advance, context };
}

describe("Ensemble", () => {
  it("plays every note and then reports the end once", () => {
    const { ensemble, starts, advance } = rehearsal();
    ensemble.start("day", 3);
    ensemble.update();
    const { notes } = compose(3, "day");
    const voices = notes.reduce(
      (n, { part }) => n + (part === "pad" ? 2 : 1),
      0,
    );
    expect(advance(150)).toBe(true);
    expect(starts).toHaveLength(voices);
    expect(advance(5)).toBe(false);
  });

  it("continues an interrupted piece instead of starting over", () => {
    const whole = rehearsal();
    whole.ensemble.start("day", 3);
    whole.advance(150);
    const { ensemble, starts, advance } = rehearsal();
    ensemble.start("day", 3);
    advance(40);
    ensemble.pause();
    const heard = starts.length;
    advance(20);
    expect(starts).toHaveLength(heard);
    expect(ensemble.resume()).toBe(true);
    advance(150);
    // Only the notes already queued at the pause may sound twice.
    expect(starts.length).toBeGreaterThanOrEqual(whole.starts.length);
    expect(starts.length).toBeLessThan(whole.starts.length + 40);
    expect(ensemble.resume()).toBe(false);
  });

  it("slows down without skipping or repeating notes", () => {
    const { ensemble, starts, advance } = rehearsal();
    ensemble.start("night", 7);
    advance(30);
    ensemble.setRate(0.88);
    advance(200);
    const notes = compose(7, "night").notes;
    const voices = notes.reduce(
      (n, { part }) => n + (part === "pad" ? 2 : 1),
      0,
    );
    expect(starts).toHaveLength(voices);
  });
});
