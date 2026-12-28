/**
 * Writes a complete short piece of music from a seed.
 *
 * Pure: the same seed and mood always give the same notes. A piece states a
 * two-bar motif, varies it, answers it, rests, and brings it back, over a chord
 * progression whose inner voices move as little as possible.
 */

import { RandomNumberGenerator } from "../../../engine/utils/rng";
import { ExplorationScene } from "./score";

export type Part =
  | "pad"
  | "bass"
  | "pluck"
  | "mallet"
  | "keys"
  | "brush"
  | "shaker";

export interface Note {
  part: Part;
  /** Start and length in beats from the beginning of the piece. */
  beat: number;
  length: number;
  midi: number;
  /** 0 to 1. */
  velocity: number;
}

export interface Composition {
  bpm: number;
  beatsPerBar: number;
  bars: number;
  notes: Note[];
}

interface Mood {
  bpm: readonly [number, number];
  beatsPerBar: 3 | 4;
  /** Possible keys, as the MIDI note of the tonic around middle C. */
  tonics: readonly number[];
  /** Semitones above the tonic. */
  scale: readonly number[];
  /** Eight-bar progressions as scale degrees, one chord per bar. */
  progressions: readonly (readonly number[])[];
  lead: "mallet" | "keys" | "pluck";
  /** Plucked notes per beat in the accompaniment. */
  motion: 1 | 2;
  rhythm: "none" | "light" | "steady";
  /** Chance that a melody beat stays silent. */
  space: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

const MOODS: Record<ExplorationScene, Mood> = {
  day: {
    bpm: [88, 102],
    beatsPerBar: 4,
    tonics: [60, 62, 55, 57],
    scale: MAJOR,
    progressions: [
      [0, 4, 5, 3, 0, 4, 3, 4],
      [0, 3, 0, 4, 5, 3, 1, 4],
      [0, 2, 3, 0, 3, 0, 1, 4],
    ],
    lead: "mallet",
    motion: 2,
    rhythm: "light",
    space: 0.12,
  },
  golden: {
    bpm: [70, 80],
    beatsPerBar: 3,
    tonics: [64, 62, 57],
    scale: MAJOR,
    progressions: [
      [0, 5, 3, 4, 2, 5, 3, 4],
      [3, 0, 3, 5, 3, 0, 1, 4],
    ],
    lead: "keys",
    motion: 1,
    rhythm: "light",
    space: 0.18,
  },
  night: {
    bpm: [58, 68],
    beatsPerBar: 4,
    tonics: [57, 60, 53],
    scale: LYDIAN,
    progressions: [
      [0, 1, 0, 4, 0, 1, 5, 4],
      [0, 4, 1, 0, 5, 1, 0, 4],
    ],
    lead: "mallet",
    motion: 1,
    rhythm: "none",
    space: 0.34,
  },
  offices: {
    bpm: [80, 90],
    beatsPerBar: 4,
    tonics: [62, 57, 55],
    scale: DORIAN,
    progressions: [
      [0, 3, 0, 3, 5, 3, 0, 4],
      [0, 6, 3, 0, 0, 6, 3, 4],
    ],
    lead: "keys",
    motion: 2,
    rhythm: "steady",
    space: 0.22,
  },
  hydroponics: {
    bpm: [72, 84],
    beatsPerBar: 3,
    tonics: [59, 64, 57],
    scale: DORIAN,
    progressions: [
      [0, 3, 6, 3, 0, 3, 2, 4],
      [0, 2, 3, 6, 0, 2, 3, 4],
    ],
    lead: "mallet",
    motion: 2,
    rhythm: "none",
    space: 0.24,
  },
  flight: {
    bpm: [66, 76],
    beatsPerBar: 4,
    tonics: [58, 55, 60],
    scale: MINOR,
    progressions: [
      [0, 5, 2, 6, 0, 5, 3, 6],
      [5, 6, 0, 0, 5, 6, 2, 4],
    ],
    lead: "keys",
    motion: 2,
    rhythm: "none",
    space: 0.28,
  },
};

/** Which players join each eight-bar section, and which idea the lead plays. */
interface Section {
  parts: readonly Part[];
  lead: "rest" | "theme" | "variation" | "contrast";
}

const FORM: readonly Section[] = [
  { parts: ["pad", "pluck"], lead: "rest" },
  { parts: ["pad", "pluck", "bass", "shaker"], lead: "theme" },
  { parts: ["pad", "keys", "bass", "brush"], lead: "contrast" },
  {
    parts: ["pad", "pluck", "bass", "keys", "brush", "shaker"],
    lead: "variation",
  },
  { parts: ["pad", "pluck", "bass"], lead: "theme" },
];
/** The lowest pad voice stays here: above the bass, below the melody. */
const PAD_LOWEST = 45;
const PAD_HIGHEST_ROOT = 57;
const INTRO_BARS = 4;
const SECTION_BARS = 8;
/** Rhythms for one bar of melody, as [beat, length] in beats. */
const MELODY_RHYTHMS: Record<3 | 4, readonly (readonly [number, number])[][]> =
  {
    4: [
      [
        [0, 1.5],
        [1.5, 0.5],
        [2, 2],
      ],
      [
        [0, 1],
        [1, 1],
        [2, 0.5],
        [2.5, 1.5],
      ],
      [
        [0.5, 0.5],
        [1, 1.5],
        [2.5, 1.5],
      ],
      [
        [0, 3],
        [3, 1],
      ],
    ],
    3: [
      [
        [0, 2],
        [2, 1],
      ],
      [
        [0, 1],
        [1, 0.5],
        [1.5, 1.5],
      ],
      [
        [0, 1.5],
        [1.5, 1.5],
      ],
      [
        [0.5, 0.5],
        [1, 1],
        [2, 1],
      ],
    ],
  };

/** A melody idea: rhythm plus steps from one note to the next. */
interface Motif {
  bars: { rhythm: readonly (readonly [number, number])[]; steps: number[] }[];
}

export function compose(seed: number, scene: ExplorationScene): Composition {
  return new Composer(MOODS[scene], new RandomNumberGenerator(seed)).write();
}

class Composer {
  private readonly notes: Note[] = [];
  private readonly tonic: number;
  private readonly bpm: number;
  private readonly progression: readonly number[];
  private readonly contrast: readonly number[];
  private voicing: number[] = [];

  constructor(
    private readonly mood: Mood,
    private readonly rng: RandomNumberGenerator,
  ) {
    this.tonic = rng.choose([...mood.tonics]);
    this.bpm = mood.bpm[0] + rng.int(mood.bpm[1] - mood.bpm[0] + 1);
    this.progression = rng.choose([...mood.progressions]);
    // The middle section starts elsewhere, so the return feels like one.
    this.contrast = [...this.progression.slice(4), ...this.progression].slice(
      0,
      SECTION_BARS,
    );
  }

  public write(): Composition {
    const theme = this.motif();
    const contrast = this.motif();
    let bar = 0;
    for (const [index, section] of FORM.entries()) {
      const bars = index === 0 ? INTRO_BARS : SECTION_BARS;
      const chords =
        section.lead === "contrast" ? this.contrast : this.progression;
      this.accompany(section, chords, bar, bars);
      if (section.lead !== "rest")
        this.sing(
          section.lead === "contrast" ? contrast : theme,
          section.lead === "variation",
          chords,
          bar,
        );
      bar += bars;
    }
    this.finish(bar);
    return {
      bpm: this.bpm,
      beatsPerBar: this.mood.beatsPerBar,
      bars: bar + 2,
      notes: this.notes.sort((a, b) => a.beat - b.beat),
    };
  }

  private motif(): Motif {
    const rhythms = MELODY_RHYTHMS[this.mood.beatsPerBar];
    const bars = [0, 1].map(() => {
      const rhythm = this.rng.choose([...rhythms]);
      const steps = rhythm.map(() => this.rng.choose([-2, -1, -1, 1, 1, 2]));
      return { rhythm, steps };
    });
    return { bars };
  }

  /** MIDI note for a scale degree; degrees past 6 continue into the octave. */
  private pitch(degree: number): number {
    const { scale } = this.mood;
    const octave = Math.floor(degree / scale.length);
    return this.tonic + scale[degree - octave * scale.length] + octave * 12;
  }

  private accompany(
    section: Section,
    chords: readonly number[],
    startBar: number,
    bars: number,
  ): void {
    const { beatsPerBar } = this.mood;
    const has = (part: Part): boolean => section.parts.includes(part);
    for (let i = 0; i < bars; i++) {
      const beat = (startBar + i) * beatsPerBar;
      const chord = chords[i % chords.length];
      this.voicing = this.leadVoices(chord);
      if (has("pad"))
        for (const midi of this.voicing)
          this.add("pad", beat, beatsPerBar + 0.25, midi, 0.5);
      if (has("bass")) this.bassLine(chord, beat);
      if (has("pluck")) this.pluckPattern(beat);
      if (has("keys")) this.compChords(beat);
      this.percussion(section, beat, i === bars - 1);
    }
  }

  /** Pick the inversion that moves least from the chord before it. */
  private leadVoices(chord: number): number[] {
    const tones = [0, 2, 4, 6].map((step) => this.pitch(chord + step));
    const candidates: number[][] = [];
    for (let inversion = -12; inversion <= 8; inversion++) {
      // Each inversion lifts the lowest remaining tone by an octave.
      const voices = tones
        .map((tone, i) => tone + 12 * Math.floor((inversion + 3 - i) / 4))
        .sort((a, b) => a - b);
      if (voices[0] >= PAD_LOWEST && voices[0] <= PAD_HIGHEST_ROOT)
        candidates.push(voices);
    }
    const center = this.voicing.length ? this.voicing : [48, 53, 57, 62];
    const travel = (notes: number[]): number =>
      notes.reduce((sum, note, i) => sum + Math.abs(note - center[i]), 0);
    return candidates.reduce((best, next) =>
      travel(next) < travel(best) ? next : best,
    );
  }

  private bassLine(chord: number, beat: number): void {
    const { beatsPerBar } = this.mood;
    const fold = (midi: number): number => {
      while (midi > 47) midi -= 12;
      while (midi < 33) midi += 12;
      return midi;
    };
    const root = fold(this.pitch(chord));
    const fifth = fold(this.pitch(chord + 4));
    this.add("bass", beat, beatsPerBar === 4 ? 2 : 1.8, root, 0.8);
    if (beatsPerBar === 4 && this.rng.chance(0.7))
      this.add("bass", beat + 2, 1.5, this.rng.choose([root, fifth]), 0.62);
    else if (this.rng.chance(0.4)) this.add("bass", beat + 2, 0.9, fifth, 0.55);
  }

  /** A rolling pattern over the current chord, accented on the beat. */
  private pluckPattern(beat: number): void {
    const { beatsPerBar, motion } = this.mood;
    const order = [0, 2, 1, 3, 2, 1, 3, 2];
    for (let i = 0; i < beatsPerBar * motion; i++) {
      if (i > 0 && this.rng.chance(0.14)) continue;
      const midi = this.voicing[order[i % order.length]] + 12;
      const accent = i === 0 ? 0.66 : i % motion === 0 ? 0.5 : 0.38;
      this.add(
        "pluck",
        beat + i / motion,
        1.5,
        midi,
        accent + this.rng.float() * 0.08,
      );
    }
  }

  private compChords(beat: number): void {
    const offbeat = this.rng.chance(0.5) ? 1.5 : 1;
    for (const at of [0, offbeat])
      for (const midi of this.voicing.slice(1))
        this.add(
          "keys",
          beat + at,
          at === 0 ? 0.9 : 1.4,
          midi,
          at === 0 ? 0.36 : 0.28,
        );
  }

  private percussion(section: Section, beat: number, fill: boolean): void {
    const { rhythm, beatsPerBar } = this.mood;
    if (rhythm === "none") return;
    if (section.parts.includes("shaker"))
      for (let i = 0; i < beatsPerBar * 2; i++)
        this.add("shaker", beat + i / 2, 0.2, 60, i % 2 ? 0.34 : 0.2);
    if (!section.parts.includes("brush")) return;
    for (let i = 1; i < beatsPerBar; i += 2)
      this.add("brush", beat + i, 0.4, 60, 0.5);
    if (rhythm === "steady" || fill)
      this.add("brush", beat + beatsPerBar - 0.5, 0.3, 60, 0.28);
  }

  /** Eight bars of melody: idea, echo, idea climbing, and a settling answer. */
  private sing(
    motif: Motif,
    varied: boolean,
    chords: readonly number[],
    startBar: number,
  ): void {
    const { beatsPerBar, space } = this.mood;
    // One octave above the tonic, on whichever chord tone is nearest.
    let degree = 7 + this.rng.choose([0, 2, 4]);
    for (let bar = 0; bar < SECTION_BARS; bar++) {
      const idea = motif.bars[bar % 2];
      const answering = bar >= 6;
      const lift = bar === 4 || bar === 5 ? 1 : 0;
      const beat = (startBar + bar) * beatsPerBar;
      const chord = chords[bar % chords.length];
      if (bar === SECTION_BARS - 1) {
        const last = this.nearestChordTone(degree, chord);
        this.lead(beat, beatsPerBar, last, 0.6);
        return;
      }
      idea.rhythm.forEach(([at, length], i) => {
        const strong = Number.isInteger(at) && at % 2 === 0;
        if (!strong && this.rng.chance(space)) return;
        const step = answering ? -Math.abs(idea.steps[i]) : idea.steps[i];
        degree = clamp(degree + step + (i === 0 ? lift : 0), 5, 15);
        if (strong) degree = this.nearestChordTone(degree, chord);
        const velocity = (strong ? 0.72 : 0.56) + this.rng.float() * 0.08;
        this.lead(beat + at, length, degree, velocity);
        if (varied && length >= 1.5 && this.rng.chance(0.5))
          this.lead(beat + at + length - 0.5, 0.5, degree + 1, 0.42);
      });
    }
  }

  private lead(
    beat: number,
    length: number,
    degree: number,
    velocity: number,
  ): void {
    this.add(this.mood.lead, beat, length, this.pitch(degree), velocity);
  }

  private nearestChordTone(degree: number, chord: number): number {
    for (const offset of [0, -1, 1, -2, 2]) {
      const step = (((degree + offset - chord) % 7) + 7) % 7;
      if (step === 0 || step === 2 || step === 4) return degree + offset;
    }
    return degree;
  }

  /** Land on the tonic chord and let it ring. */
  private finish(bar: number): void {
    const { beatsPerBar } = this.mood;
    const beat = bar * beatsPerBar;
    this.voicing = this.leadVoices(0);
    for (const midi of this.voicing)
      this.add("pad", beat, beatsPerBar * 1.5, midi, 0.5);
    this.voicing.forEach((midi, i) =>
      this.add("pluck", beat + i * 0.12, 3, midi + 12, 0.5),
    );
    this.bassLine(0, beat);
    this.lead(beat, beatsPerBar, 7, 0.55);
  }

  private add(
    part: Part,
    beat: number,
    length: number,
    midi: number,
    velocity: number,
  ): void {
    this.notes.push({ part, beat, length, midi, velocity });
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}
