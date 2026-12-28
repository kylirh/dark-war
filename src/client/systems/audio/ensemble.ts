/** Performs compositions with synthesized instruments in one shared room. */

import { compose, Composition, Note, Part } from "./composer";
import { renderNote, renderRoom, SampledPart } from "./instruments";
import { ExplorationScene } from "./score";

interface Seat {
  gain: number;
  pan: number;
  /** Share of the sound sent to the room. */
  room: number;
}

/** A piece in progress: `beat` sounds at context time `at`. */
interface Performance {
  composition: Composition;
  next: number;
  beat: number;
  at: number;
}

const SEATS: Record<Part, Seat> = {
  pad: { gain: 0.05, pan: 0, room: 0.5 },
  bass: { gain: 0.34, pan: 0, room: 0.08 },
  pluck: { gain: 0.3, pan: -0.32, room: 0.3 },
  mallet: { gain: 0.36, pan: 0.22, room: 0.42 },
  keys: { gain: 0.24, pan: 0.12, room: 0.34 },
  brush: { gain: 0.1, pan: 0.3, room: 0.18 },
  shaker: { gain: 0.05, pan: -0.45, room: 0.12 },
};

/** Brings the ensemble level with the recorded tracks. */
const MAKEUP_GAIN = 1.8;
const LOOKAHEAD_SECONDS = 1.2;
const LEAD_IN_SECONDS = 0.25;
const RING_OUT_SECONDS = 3;
/** Each rendered pitch covers its neighbors by resampling. */
const PITCH_STEP = 3;

export class Ensemble {
  private readonly output: GainNode;
  private readonly seats = {} as Record<Part, AudioNode>;
  private readonly samples = new Map<string, AudioBuffer>();
  private piece?: Performance;
  private paused?: Performance;
  private rate = 1;
  private readonly sounding = new Set<AudioScheduledSourceNode>();

  constructor(
    private readonly context: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.output = context.createGain();
    const makeup = context.createGain();
    makeup.gain.value = MAKEUP_GAIN;
    this.output.connect(makeup).connect(destination);
    const room = context.createConvolver();
    const [left, right] = renderRoom(context.sampleRate);
    const tail = context.createBuffer(2, left.length, context.sampleRate);
    tail.getChannelData(0).set(left);
    tail.getChannelData(1).set(right);
    room.buffer = tail;
    room.connect(this.output);
    for (const part of Object.keys(SEATS) as Part[]) {
      const { gain, pan, room: wet } = SEATS[part];
      const level = context.createGain();
      level.gain.value = gain;
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      const send = context.createGain();
      send.gain.value = wet;
      level.connect(panner).connect(this.output);
      panner.connect(send).connect(room);
      this.seats[part] = level;
    }
  }

  /** The gain that fades the whole ensemble in and out. */
  public getOutput(): GainNode {
    return this.output;
  }

  public start(scene: ExplorationScene, seed: number): void {
    this.silence();
    this.paused = undefined;
    this.piece = {
      composition: compose(seed, scene),
      next: 0,
      beat: 0,
      at: this.context.currentTime + LEAD_IN_SECONDS,
    };
  }

  /** Stop playing but remember the place. */
  public pause(): void {
    if (!this.piece) return;
    const { piece } = this;
    const beat = this.beatNow(piece);
    this.paused = {
      ...piece,
      beat,
      next: piece.composition.notes.findIndex((note) => note.beat >= beat),
    };
    this.piece = undefined;
    this.silence();
  }

  /** Continue a paused piece. Returns false if there is nothing to continue. */
  public resume(): boolean {
    // A fade that has not finished yet: the piece is still running.
    if (this.piece) return true;
    if (!this.paused || this.paused.next < 0) return false;
    this.silence();
    this.piece = {
      ...this.paused,
      at: this.context.currentTime + LEAD_IN_SECONDS,
    };
    this.paused = undefined;
    return true;
  }

  /** Play slower or faster than written, from the next queued note on. */
  public setRate(rate: number): void {
    if (Math.abs(rate - this.rate) < 0.01) return;
    const { piece } = this;
    if (piece) {
      // Notes are queued ahead, so the new tempo starts from the last of them.
      const queued = piece.composition.notes[piece.next - 1];
      const beat = Math.max(this.beatNow(piece), queued?.beat ?? -Infinity);
      piece.at += (beat - piece.beat) * this.beatSeconds(piece);
      piece.beat = beat;
    }
    this.rate = rate;
  }

  /** Queue the notes that are due soon. Returns true once the piece is over. */
  public update(horizonSeconds = LOOKAHEAD_SECONDS): boolean {
    const { piece } = this;
    if (!piece) return false;
    const { notes } = piece.composition;
    const { currentTime } = this.context;
    const beatSeconds = this.beatSeconds(piece);
    for (; piece.next < notes.length; piece.next++) {
      const note = notes[piece.next];
      const at = piece.at + (note.beat - piece.beat) * beatSeconds;
      if (at > currentTime + horizonSeconds) return false;
      // The page can sleep past a note; skipping beats playing a burst.
      if (at >= currentTime) this.perform(note, at, beatSeconds);
    }
    const last = notes[notes.length - 1];
    const end = piece.at + (last.beat + last.length - piece.beat) * beatSeconds;
    if (currentTime < end + RING_OUT_SECONDS) return false;
    this.piece = undefined;
    return true;
  }

  private silence(): void {
    for (const source of this.sounding) source.stop();
    this.sounding.clear();
  }

  private beatSeconds({ composition }: Performance): number {
    return 60 / (composition.bpm * this.rate);
  }

  private beatNow(piece: Performance): number {
    const elapsed = this.context.currentTime - piece.at;
    return piece.beat + elapsed / this.beatSeconds(piece);
  }

  private perform(note: Note, at: number, beatSeconds: number): void {
    const seconds = note.length * beatSeconds;
    if (note.part === "pad") this.performPad(note, at, seconds);
    else this.performSample(note.part, note, at, seconds);
  }

  private performSample(
    part: SampledPart,
    note: Note,
    at: number,
    seconds: number,
  ): void {
    const base = Math.round(note.midi / PITCH_STEP) * PITCH_STEP;
    const source = this.context.createBufferSource();
    source.buffer = this.sample(part, base);
    source.playbackRate.value = 2 ** ((note.midi - base) / 12);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(note.velocity ** 1.4, at);
    // Lift the damper gently after the written length.
    gain.gain.setTargetAtTime(0, at + seconds, 0.22);
    source.connect(gain).connect(this.seats[part]);
    this.track(source, gain);
    source.start(at);
    source.stop(at + seconds + 1.4);
  }

  /** Two softly detuned voices behind a filter that opens and closes. */
  private performPad(note: Note, at: number, seconds: number): void {
    const filter = this.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, at);
    filter.frequency.linearRampToValueAtTime(1150, at + seconds * 0.5);
    filter.frequency.linearRampToValueAtTime(480, at + seconds);
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(note.velocity, at + seconds * 0.35);
    gain.gain.setValueAtTime(note.velocity, at + seconds * 0.7);
    gain.gain.linearRampToValueAtTime(0, at + seconds + 0.8);
    filter.connect(gain).connect(this.seats.pad);
    for (const cents of [-6, 6]) {
      const voice = this.context.createOscillator();
      voice.type = "sawtooth";
      voice.frequency.value = 440 * 2 ** ((note.midi - 69) / 12);
      voice.detune.value = cents;
      voice.connect(filter);
      this.track(voice, cents > 0 ? gain : undefined);
      voice.start(at);
      voice.stop(at + seconds + 0.85);
    }
  }

  private track(source: AudioScheduledSourceNode, release?: AudioNode): void {
    this.sounding.add(source);
    source.onended = () => {
      this.sounding.delete(source);
      source.disconnect();
      release?.disconnect();
    };
  }

  private sample(part: SampledPart, midi: number): AudioBuffer {
    const key = `${part}:${midi}`;
    let buffer = this.samples.get(key);
    if (!buffer) {
      const { sampleRate } = this.context;
      const samples = renderNote(part, midi, sampleRate);
      buffer = this.context.createBuffer(1, samples.length, sampleRate);
      buffer.getChannelData(0).set(samples);
      this.samples.set(key, buffer);
    }
    return buffer;
  }
}
