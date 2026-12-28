/**
 * Synthesizes one struck or plucked note at a time into plain samples.
 *
 * Pure and deterministic. Each voice models how a real instrument loses energy:
 * high partials die first, and the attack has its own short noise.
 */

import { RandomNumberGenerator } from "../../../engine/utils/rng";

export type SampledPart =
  | "bass"
  | "pluck"
  | "mallet"
  | "keys"
  | "brush"
  | "shaker";

export function renderNote(
  part: SampledPart,
  midi: number,
  sampleRate: number,
): Float32Array {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  switch (part) {
    case "pluck":
      return pluck(frequency, sampleRate, midi);
    case "bass":
      return bass(frequency, sampleRate);
    case "mallet":
      return mallet(frequency, sampleRate);
    case "keys":
      return keys(frequency, sampleRate);
    case "brush":
      return noiseHit(sampleRate, 0.32, 0.09, 0.45);
    case "shaker":
      return noiseHit(sampleRate, 0.09, 0.022, 0.85);
  }
}

/** Karplus-Strong string: a noise burst circulating in a softening loop. */
function pluck(frequency: number, rate: number, seed: number): Float32Array {
  const output = new Float32Array(Math.floor(rate * 2.6));
  // The averaging filter adds half a sample of delay; the rest is fractional.
  const period = rate / frequency - 0.5;
  const whole = Math.floor(period);
  const fraction = period - whole;
  const line = new Float32Array(whole + 1);
  const rng = new RandomNumberGenerator(seed + 1);
  let smooth = 0;
  for (let i = 0; i < line.length; i++) {
    // A soft fingertip rather than a pick: dull the burst before it rings.
    smooth += (rng.float() * 2 - 1 - smooth) * 0.45;
    line[i] = smooth;
  }
  removeOffset(line);
  const loss = 0.5 ** (1 / (frequency * 0.55));
  let at = 0;
  let previous = 0;
  for (let i = 0; i < output.length; i++) {
    const next = (at + 1) % line.length;
    const delayed = line[at] * fraction + line[next] * (1 - fraction);
    // `line[at]` is the oldest sample; `next` is one step younger.
    output[i] = delayed;
    line[at] = (delayed + previous) * 0.5 * loss;
    previous = delayed;
    at = next;
  }
  return normalize(fadeOut(output, rate, 0.2));
}

/** Rounded upright-style bass with a quick, woody onset. */
function bass(frequency: number, rate: number): Float32Array {
  return partials(rate, 1.9, 0.006, [
    { frequency, level: 1, decay: 0.75 },
    { frequency: frequency * 2, level: 0.42, decay: 0.38 },
    { frequency: frequency * 3, level: 0.16, decay: 0.2 },
    { frequency: frequency * 4.02, level: 0.07, decay: 0.09 },
  ]);
}

/** Tuned wooden bar: the overtone ratios of a marimba and vibraphone. */
function mallet(frequency: number, rate: number): Float32Array {
  const damping = Math.min(1, 520 / frequency + 0.35);
  return partials(rate, 2.4, 0.0015, [
    { frequency, level: 1, decay: 0.72 * damping },
    { frequency: frequency * 1.003, level: 0.3, decay: 0.9 * damping },
    { frequency: frequency * 3.93, level: 0.22, decay: 0.11 },
    { frequency: frequency * 9.24, level: 0.06, decay: 0.03 },
  ]);
}

/** Electric piano: a tine whose bell tone fades into a warm fundamental. */
function keys(frequency: number, rate: number): Float32Array {
  const output = new Float32Array(Math.floor(rate * 2.8));
  const turn = (2 * Math.PI) / rate;
  for (let i = 0; i < output.length; i++) {
    const time = i / rate;
    const attack = Math.min(1, time / 0.003);
    const bite = 1.1 * Math.exp(-time / 0.28) + 0.18;
    const phase = turn * frequency * i;
    const tine = Math.sin(turn * frequency * 14 * i) * Math.exp(-time / 0.05);
    output[i] =
      attack *
      Math.exp(-time / 0.95) *
      (Math.sin(phase + bite * Math.sin(phase)) + tine * 0.06);
  }
  return normalize(fadeOut(output, rate, 0.3));
}

interface Partial {
  frequency: number;
  level: number;
  /** Seconds for this partial to fall to about a third. */
  decay: number;
}

function partials(
  rate: number,
  seconds: number,
  attackSeconds: number,
  parts: readonly Partial[],
): Float32Array {
  const output = new Float32Array(Math.floor(rate * seconds));
  for (const { frequency, level, decay } of parts) {
    if (frequency > rate * 0.45) continue;
    const turn = (2 * Math.PI * frequency) / rate;
    for (let i = 0; i < output.length; i++)
      output[i] += level * Math.sin(turn * i) * Math.exp(-i / rate / decay);
  }
  const attack = Math.max(1, attackSeconds * rate);
  for (let i = 0; i < attack; i++) output[i] *= i / attack;
  return normalize(fadeOut(output, rate, 0.15));
}

/** Brushed or shaken noise; `brightness` near 1 keeps only the hiss. */
function noiseHit(
  rate: number,
  seconds: number,
  decay: number,
  brightness: number,
): Float32Array {
  const output = new Float32Array(Math.floor(rate * seconds));
  const rng = new RandomNumberGenerator(97);
  let low = 0;
  for (let i = 0; i < output.length; i++) {
    const white = rng.float() * 2 - 1;
    low += (white - low) * 0.35;
    const swell = Math.min(1, i / (rate * 0.008));
    output[i] =
      swell * Math.exp(-i / rate / decay) * (white - low * brightness);
  }
  return normalize(fadeOut(output, rate, 0.01));
}

/** Stereo tail for the shared room: dense noise that darkens as it fades. */
export function renderRoom(sampleRate: number, seconds = 2.8): Float32Array[] {
  return [11, 23].map((seed) => {
    const output = new Float32Array(Math.floor(sampleRate * seconds));
    const rng = new RandomNumberGenerator(seed);
    let smooth = 0;
    for (let i = 0; i < output.length; i++) {
      const progress = i / output.length;
      const openness = 0.5 * (1 - progress) ** 2 + 0.05;
      smooth += (rng.float() * 2 - 1 - smooth) * openness;
      output[i] = smooth * Math.exp(-5.5 * progress);
    }
    return output;
  });
}

function removeOffset(samples: Float32Array): void {
  let sum = 0;
  for (const value of samples) sum += value;
  const mean = sum / samples.length;
  for (let i = 0; i < samples.length; i++) samples[i] -= mean;
}

function fadeOut(
  samples: Float32Array,
  rate: number,
  seconds: number,
): Float32Array {
  const length = Math.min(samples.length, Math.floor(rate * seconds));
  for (let i = 0; i < length; i++)
    samples[samples.length - 1 - i] *= i / length;
  return samples;
}

function normalize(samples: Float32Array): Float32Array {
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  if (peak > 0)
    for (let i = 0; i < samples.length; i++) samples[i] *= 0.9 / peak;
  return samples;
}
