/**
 * The game's music: a recorded score with live, generated pieces in between.
 *
 * `MusicDirector` decides, `ScorePlayer` and `Ensemble` play, and this class
 * connects them to the game and shapes the sound to what the player feels.
 */

import {
  GameState,
  OFFLINE_TIME_SCALE,
  ONLINE_TIME_SCALE,
} from "../../engine/types";
import { getAudioGraph, glide } from "./audio/audio-graph";
import { Ensemble } from "./audio/ensemble";
import {
  MusicAction,
  MusicDirector,
  MusicFacts,
  MusicPlace,
} from "./audio/music-director";
import { musicFactsFor } from "./audio/music-facts";
import { StingId } from "./audio/score";
import { ramp, ScorePlayer } from "./audio/score-player";

const TICK_MS = 200;
/** In-game facts older than this mean the game is paused or in a dialogue. */
const PAUSED_AFTER_MS = 500;
const OPEN_FILTER_HZ = 19_000;
const LOW_HEALTH = 0.3;

const RESTING_FACTS: Omit<MusicFacts, "place"> = {
  phase: "day",
  driving: false,
  dead: false,
  danger: 0,
  overwhelming: false,
};

interface Players {
  filter: BiquadFilterNode;
  level: GainNode;
  score: ScorePlayer;
  stings: ScorePlayer;
  ensemble: Ensemble;
}

/** How the moment colors the music, each from 0 (none) to 1 (full). */
interface Feeling {
  slowed: number;
  hurt: number;
}

class MusicSystem {
  private readonly director = new MusicDirector();
  private facts?: MusicFacts;
  private factsAt = 0;
  private feeling: Feeling = { slowed: 0, hurt: 0 };
  private players?: Players;
  private timer?: number;
  private volume = 0.5;
  private ensemblePlaying = false;

  /** Begin playing whatever suits the current place. */
  public play(): void {
    if (this.timer !== undefined || typeof window === "undefined") return;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  /** Menus and the opening story, which run without a game state. */
  public setPlace(place: MusicPlace): void {
    this.feeling = { slowed: 0, hurt: 0 };
    this.setFacts({ ...RESTING_FACTS, place });
  }

  public updateForGameState(state: GameState): void {
    const { player, sim } = state;
    const normalScale =
      state.multiplayer.mode === "online"
        ? ONLINE_TIME_SCALE
        : OFFLINE_TIME_SCALE;
    this.feeling = {
      // Ordinary play already runs a little below real time.
      slowed: player.hp > 0 ? Math.max(0, 1 - sim.timeScale / normalScale) : 0,
      hurt:
        player.hp > 0
          ? Math.max(0, 1 - player.hp / player.hpMax / LOW_HEALTH)
          : 0,
    };
    this.setFacts(musicFactsFor(state));
  }

  public updateForFlight(danger: number): void {
    this.feeling = { slowed: 0, hurt: 0 };
    this.setFacts({ ...RESTING_FACTS, place: "flight", danger });
  }

  /** A short phrase over the music, for a moment worth marking. */
  public playSting(id: StingId): void {
    this.players?.stings.play(id, 0.05, false);
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    const graph = getAudioGraph();
    if (graph) glide(graph.music.gain, this.volume, 0.05, graph.context);
  }

  public getVolume(): number {
    return this.volume;
  }

  private setFacts(facts: MusicFacts): void {
    this.facts = facts;
    this.factsAt = performance.now();
  }

  private tick(): void {
    const graph = getAudioGraph();
    // Wait for the first gesture, so no piece is lost while audio is blocked.
    if (!graph || graph.context.state !== "running" || !this.facts) return;
    this.players ??= this.createPlayers();
    const now = graph.context.currentTime;
    for (const action of this.director.update(now, this.facts))
      this.perform(action);
    this.players.score.keepAlive();
    if (this.players.ensemble.update() && this.ensemblePlaying) {
      this.ensemblePlaying = false;
      this.director.pieceEnded(now);
    }
    this.shape();
  }

  private perform(action: MusicAction): void {
    const { score, ensemble } = this.players!;
    if (action.type === "sting") return this.playSting(action.id);
    if (this.ensemblePlaying) {
      this.ensemblePlaying = false;
      this.fadeEnsembleOut(action.fadeSeconds);
    }
    if (action.type === "stop") return score.stop(action.fadeSeconds);
    if (action.piece.kind === "track")
      return score.play(action.piece.id, action.fadeSeconds, action.resume);
    score.stop(action.fadeSeconds);
    if (!action.resume || !ensemble.resume())
      ensemble.start(action.piece.scene, Math.floor(Math.random() * 2 ** 31));
    ramp(ensemble.getOutput(), 1, action.resume ? action.fadeSeconds : 0.1);
    this.ensemblePlaying = true;
  }

  private fadeEnsembleOut(seconds: number): void {
    const { ensemble } = this.players!;
    ramp(ensemble.getOutput(), 0, seconds);
    window.setTimeout(() => {
      if (!this.ensemblePlaying) ensemble.pause();
    }, seconds * 1000);
  }

  /** Muffle for slowed time and wounds, and step back while paused. */
  private shape(): void {
    const { filter, level, score, ensemble } = this.players!;
    const { context } = filter;
    const inGame =
      this.facts?.place !== "menu" && this.facts?.place !== "briefing";
    const paused = inGame && performance.now() - this.factsAt > PAUSED_AFTER_MS;
    const { slowed, hurt } = this.feeling;
    const closed = Math.min(
      1,
      slowed * 0.75 + hurt * 0.45 + (paused ? 0.6 : 0),
    );
    // Equal steps on a pitch scale sound even; 19 kHz closes to about 600 Hz.
    glide(filter.frequency, OPEN_FILTER_HZ * 2 ** (-5 * closed), 0.6, context);
    glide(level.gain, paused ? 0.45 : 1, 0.6, context);
    const rate = 1 - slowed * 0.12;
    score.setRate(rate);
    ensemble.setRate(rate);
  }

  private createPlayers(): Players {
    const { context, music } = getAudioGraph()!;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = OPEN_FILTER_HZ;
    const level = context.createGain();
    filter.connect(level).connect(music);
    return {
      filter,
      level,
      score: new ScorePlayer(filter, () =>
        this.director.pieceEnded(context.currentTime),
      ),
      stings: new ScorePlayer(filter, () => {}),
      ensemble: new Ensemble(context, filter),
    };
  }
}

export const Music = new MusicSystem();
