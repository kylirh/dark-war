/** Plays sound effects, footsteps, ambience beds and continuous motors. */

import {
  SOUND_VARIANTS,
  SoundEffect,
} from "../../engine/content/sound-effects";
import { getAudioGraph, glide } from "./audio/audio-graph";
import { CuePlacement } from "./audio/cue-placement";
import { LoopVoice } from "./audio/loop-voice";
import { SampleBank } from "./audio/sample-bank";
import { mixFor } from "./audio/sound-mix";
import { TakePicker } from "./audio/take-picker";
import { AMBIENCE_BEDS, AmbienceBed, AmbienceLevels } from "./audio/ambience";
// Re-exported so callers need only one import to play a cue.
export { SoundEffect };

const MAX_VOICES = 40;
const TAURUS_TOP_SPEED = 480;

class SoundManager {
  private readonly bank = new SampleBank();
  private readonly takes = new TakePicker();
  private readonly lastPlayed = new Map<SoundEffect, number>();
  private readonly beds = new Map<AmbienceBed, LoopVoice>();
  private readonly taurus = new LoopVoice(
    this.bank,
    "car-engine-loop",
    "effects",
  );
  private readonly ship = new LoopVoice(
    this.bank,
    "ship-engine-loop",
    "effects",
  );
  private voices = 0;
  private volume = 0.5;

  /** Decode every effect up front so the first shot is not late. */
  public async preload(): Promise<void> {
    this.setVolume(this.volume);
    await this.bank.loadAll([
      ...Object.values(SOUND_VARIANTS).flat(),
      "car-engine-loop",
      "ship-engine-loop",
      ...AMBIENCE_BEDS,
    ]);
  }

  public play(effect: SoundEffect, placement?: Partial<CuePlacement>): void {
    const graph = getAudioGraph();
    const placedGain = placement?.gain ?? 1;
    // A suspended context would hold every cue and release them all at once.
    if (!graph || graph.context.state !== "running") return;
    if (placedGain <= 0.01 || this.volume <= 0 || this.voices >= MAX_VOICES)
      return;
    const mix = mixFor(effect);
    const now = performance.now();
    if (now - (this.lastPlayed.get(effect) ?? -Infinity) < mix.throttleMs)
      return;
    const buffer = this.bank.get(
      this.takes.pick(effect, SOUND_VARIANTS[effect]),
    );
    if (!buffer) return;
    this.lastPlayed.set(effect, now);

    const { context } = graph;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * mix.pitchSpread;
    const gain = context.createGain();
    gain.gain.value = placedGain * mix.gain * (0.92 + Math.random() * 0.08);
    const panner = context.createStereoPanner();
    panner.pan.value = placement?.pan ?? 0;
    source.connect(gain).connect(panner).connect(graph.effects);
    this.voices++;
    source.onended = () => {
      this.voices--;
      panner.disconnect();
    };
    source.start();
  }

  /** Hover-car motor; pass the speed while aboard, undefined otherwise. */
  public hoverMotor(speed?: number): void {
    if (speed === undefined) return this.taurus.update(0);
    const power = Math.min(1, speed / TAURUS_TOP_SPEED);
    this.taurus.update(0.35 + power * 0.45, 0.8 + power * 0.55);
  }

  /** Ship engine; pass thrust from 0 to 1 while flying, undefined otherwise. */
  public shipEngine(thrust?: number): void {
    if (thrust === undefined) return this.ship.update(0);
    this.ship.update(0.2 + thrust * 0.45, 0.85 + thrust * 0.3);
  }

  /** Crossfade the ambience beds toward the given levels. */
  public setAmbience(levels: AmbienceLevels): void {
    for (const bed of AMBIENCE_BEDS) {
      const level = levels[bed] ?? 0;
      let voice = this.beds.get(bed);
      if (!voice) {
        if (level === 0) continue;
        voice = new LoopVoice(this.bank, bed, "ambience");
        this.beds.set(bed, voice);
      }
      voice.update(level, 1, 2.5);
    }
  }

  /** Volume from 0 to 1 for effects and ambience. */
  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    const graph = getAudioGraph();
    if (!graph) return;
    glide(graph.effects.gain, this.volume, 0.05, graph.context);
    glide(graph.ambience.gain, this.volume, 0.05, graph.context);
  }

  public getVolume(): number {
    return this.volume;
  }
}

export const Sound = new SoundManager();
