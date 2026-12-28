/** A seamless, continuously running recording whose level and pitch can glide. */

import { getAudioGraph, glide } from "./audio-graph";
import { SampleBank } from "./sample-bank";

/** Looped files carry this much wrapped audio on each end (see tools/audio). */
const LOOP_PAD_SECONDS = 0.1;
const STOP_AFTER_MS = 4000;

export class LoopVoice {
  private source?: AudioBufferSourceNode;
  private gain?: GainNode;
  private level = 0;
  private stopTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly bank: SampleBank,
    private readonly file: string,
    private readonly bus: "effects" | "ambience",
  ) {}

  /** Call with the wanted level; the voice starts and stops itself. */
  public update(level: number, rate = 1, glideSeconds = 0.3): void {
    const graph = getAudioGraph();
    if (!graph) return;
    const { context } = graph;
    if (level > 0 && !this.source && !this.start()) return;
    if (!this.source || !this.gain) return;
    if (Math.abs(level - this.level) > 0.004 || (level === 0 && this.level)) {
      glide(this.gain.gain, level, glideSeconds, context);
      this.level = level;
      // A timer, because nothing calls update once the game is left.
      clearTimeout(this.stopTimer);
      if (level === 0)
        this.stopTimer = setTimeout(() => this.stop(), STOP_AFTER_MS);
    }
    glide(this.source.playbackRate, rate, 0.2, context);
  }

  private start(): boolean {
    const graph = getAudioGraph();
    const buffer = this.bank.get(this.file);
    if (!graph || !buffer) return false;
    this.source = graph.context.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.source.loopStart = LOOP_PAD_SECONDS;
    this.source.loopEnd = buffer.duration - LOOP_PAD_SECONDS;
    this.gain = graph.context.createGain();
    this.gain.gain.value = 0;
    this.level = 0;
    this.source.connect(this.gain).connect(graph[this.bus]);
    this.source.start(0, LOOP_PAD_SECONDS);
    return true;
  }

  private stop(): void {
    this.source?.stop();
    this.source?.disconnect();
    this.gain?.disconnect();
    this.source = undefined;
    this.gain = undefined;
  }
}
