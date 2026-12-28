/** Streams recorded tracks from disk and crossfades between them. */

import { audioAssetUrl, getAudioGraph } from "./audio-graph";

interface Deck {
  id: string;
  element: HTMLAudioElement;
  gain: GainNode;
}

/** Positions older than this start over instead of resuming. */
const RESUME_WITHIN_MS = 5 * 60 * 1000;

export class ScorePlayer {
  private current?: Deck;
  private readonly fading = new Set<Deck>();
  private readonly places = new Map<string, { at: number; seconds: number }>();
  private rate = 1;

  /** `output` is the shared music filter; `onEnded` fires at a natural end. */
  constructor(
    private readonly output: AudioNode,
    private readonly onEnded: () => void,
  ) {}

  public play(id: string, fadeSeconds: number, resume: boolean): void {
    this.stop(fadeSeconds);
    const deck = this.openDeck(id);
    if (!deck) return;
    this.current = deck;
    const place = this.places.get(id);
    if (resume && place && Date.now() - place.at < RESUME_WITHIN_MS)
      deck.element.currentTime = place.seconds;
    ramp(deck.gain, 1, fadeSeconds);
    this.start(deck);
  }

  public stop(fadeSeconds: number): void {
    const deck = this.current;
    if (!deck) return;
    this.current = undefined;
    this.places.set(deck.id, {
      at: Date.now(),
      seconds: deck.element.currentTime,
    });
    this.fading.add(deck);
    ramp(deck.gain, 0, fadeSeconds);
    window.setTimeout(() => this.closeDeck(deck), fadeSeconds * 1000 + 80);
  }

  /** Autoplay rules can refuse the first start, so keep asking. */
  public keepAlive(): void {
    if (this.current?.element.paused && !this.current.element.ended)
      this.start(this.current);
  }

  /** Slower playback lowers the pitch too, like a tape being dragged. */
  public setRate(rate: number): void {
    if (Math.abs(rate - this.rate) < 0.002) return;
    this.rate = rate;
    if (this.current) this.current.element.playbackRate = rate;
  }

  private start(deck: Deck): void {
    // The page is waiting for a gesture; `keepAlive` retries.
    deck.element.play().catch(() => {});
  }

  private openDeck(id: string): Deck | undefined {
    const graph = getAudioGraph();
    if (!graph) return undefined;
    const element = new Audio(audioAssetUrl(`music/${id}`));
    element.preservesPitch = false;
    element.playbackRate = this.rate;
    const gain = graph.context.createGain();
    gain.gain.value = 0;
    graph.context
      .createMediaElementSource(element)
      .connect(gain)
      .connect(this.output);
    const deck: Deck = { id, element, gain };
    const finish = (): void => {
      if (this.current !== deck) return;
      this.current = undefined;
      this.places.delete(id);
      this.closeDeck(deck);
      this.onEnded();
    };
    element.addEventListener("ended", finish);
    element.addEventListener("error", () => {
      if (this.current !== deck) return;
      console.warn(`Could not play music: ${id}`, element.error);
      finish();
    });
    return deck;
  }

  private closeDeck(deck: Deck): void {
    this.fading.delete(deck);
    deck.element.pause();
    deck.element.removeAttribute("src");
    deck.element.load();
    deck.gain.disconnect();
  }
}

export function ramp(gain: GainNode, value: number, seconds: number): void {
  const { currentTime } = gain.context;
  gain.gain.cancelScheduledValues(currentTime);
  gain.gain.setValueAtTime(gain.gain.value, currentTime);
  gain.gain.linearRampToValueAtTime(
    value,
    currentTime + Math.max(0.02, seconds),
  );
}
