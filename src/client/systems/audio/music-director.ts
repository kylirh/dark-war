/**
 * Decides what music plays. Pure: it is fed facts and a clock, and answers with
 * actions, so every rule here can be tested without audio.
 */

import { DayPhase } from "../../../engine/core/world-clock";
import {
  ExplorationScene,
  isExploration,
  MusicScene,
  SCENE_TRACKS,
  StingId,
} from "./score";

export type MusicPlace =
  | "menu"
  | "briefing"
  | "surface"
  | "offices"
  | "hydroponics"
  | "flight";

export interface MusicFacts {
  place: MusicPlace;
  phase: DayPhase;
  driving: boolean;
  dead: boolean;
  /** 0 is calm, 1 is certain danger. */
  danger: number;
  /** A boss or a crowd is fighting the player. */
  overwhelming: boolean;
}

export type MusicPiece =
  | { kind: "track"; id: string }
  | { kind: "ensemble"; scene: ExplorationScene };

export type MusicAction =
  | { type: "play"; piece: MusicPiece; fadeSeconds: number; resume: boolean }
  | { type: "stop"; fadeSeconds: number }
  | { type: "sting"; id: StingId };

type Danger = 0 | 1 | 2 | 3;

const TENSION_AT = 0.3;
const COMBAT_AT = 0.55;
/** How long danger must hold before the music rises, and how long it lingers. */
const RISE_SECONDS: Record<Danger, number> = { 0: 0, 1: 1.2, 2: 0.5, 3: 0.8 };
const FALL_SECONDS: Record<Danger, number> = { 0: 0, 1: 6, 2: 9, 3: 12 };
const DRIVE_SECONDS = 3;
const GAP_SECONDS = { min: 8, max: 22 };
const FIRST_GAP_SECONDS = 2;
const STING_SECONDS = 7;
const FADE = { intoDanger: 0.7, outOfDanger: 4, place: 3, driving: 2 };

const SURFACE_SCENES: Record<DayPhase, ExplorationScene> = {
  dawn: "golden",
  day: "day",
  dusk: "golden",
  night: "night",
};
const DANGER_SCENES: Record<Exclude<Danger, 0>, MusicScene> = {
  1: "tension",
  2: "combat",
  3: "boss",
};

export class MusicDirector {
  private scene?: MusicScene;
  private playing?: MusicPiece;
  /** While nothing plays, the time at which the next piece may begin. */
  private quietUntil = 0;
  private danger: Danger = 0;
  private dangerWanted: Danger = 0;
  private dangerChangingSince?: number;
  private drivingSince?: number;
  private phase?: DayPhase;
  private place?: MusicPlace;
  /** What exploration music a fight interrupted. */
  private interrupted?: { scene: MusicScene; piece: MusicPiece };
  private ensembleNext = false;
  private readonly bags = new Map<MusicScene, string[]>();
  private lastTrack?: string;

  constructor(
    private readonly random: () => number = Math.random,
    /** Turn off to leave only the recorded score. */
    private readonly useEnsemble = true,
  ) {}

  public getScene(): MusicScene | undefined {
    return this.scene;
  }

  public update(now: number, facts: MusicFacts): MusicAction[] {
    this.updateDanger(now, facts);
    this.updateDriving(now, facts);
    const actions: MusicAction[] = [];
    const next = this.chooseScene(now, facts);
    if (next !== this.scene) actions.push(...this.enterScene(now, next, facts));
    actions.push(...this.markDayChange(now, facts));
    this.place = facts.place;
    if (!this.playing && now >= this.quietUntil)
      actions.push(this.startNext(FIRST_GAP_SECONDS));
    return actions;
  }

  /** The player reports that a piece reached its end by itself. */
  public pieceEnded(now: number): void {
    this.playing = undefined;
    const { min, max } = GAP_SECONDS;
    const calm = !!this.scene && isExploration(this.scene);
    this.quietUntil = calm ? now + min + this.random() * (max - min) : now;
  }

  private updateDanger(now: number, facts: MusicFacts): void {
    const wanted = this.wantedDanger(facts);
    if (wanted === this.danger) {
      this.dangerChangingSince = undefined;
      return;
    }
    if (wanted !== this.dangerWanted) this.dangerChangingSince = now;
    this.dangerWanted = wanted;
    this.dangerChangingSince ??= now;
    const held = now - this.dangerChangingSince;
    const needed =
      wanted > this.danger ? RISE_SECONDS[wanted] : FALL_SECONDS[this.danger];
    if (held < needed) return;
    this.danger = wanted;
    this.dangerChangingSince = undefined;
  }

  private wantedDanger({ danger, overwhelming }: MusicFacts): Danger {
    if (danger >= COMBAT_AT) return overwhelming ? 3 : 2;
    // A fight in progress is kept alive by any remaining danger.
    if (danger >= TENSION_AT) return this.danger >= 2 ? this.danger : 1;
    return 0;
  }

  private updateDriving(now: number, facts: MusicFacts): void {
    if (facts.driving) this.drivingSince ??= now;
    else this.drivingSince = undefined;
  }

  private chooseScene(now: number, facts: MusicFacts): MusicScene {
    if (facts.place === "menu" || facts.place === "briefing")
      return facts.place;
    if (facts.dead) return "fallen";
    if (this.danger > 0) return DANGER_SCENES[this.danger as 1 | 2 | 3];
    if (
      this.drivingSince !== undefined &&
      now - this.drivingSince >= DRIVE_SECONDS
    )
      return "driving";
    if (facts.place === "surface") return SURFACE_SCENES[facts.phase];
    return facts.place;
  }

  private enterScene(
    now: number,
    scene: MusicScene,
    facts: MusicFacts,
  ): MusicAction[] {
    const previous = this.scene;
    this.scene = scene;
    const calmBefore = !!previous && isExploration(previous);
    const calmNow = isExploration(scene);
    const samePlace = this.place === facts.place;

    // Daylight fades slowly: let the current piece finish on its own.
    if (calmBefore && calmNow && samePlace) return [];

    if (calmBefore && !calmNow && this.playing && previous)
      this.interrupted = { scene: previous, piece: this.playing };
    if (calmNow) {
      const { interrupted } = this;
      this.interrupted = undefined;
      if (interrupted?.scene === scene) {
        this.playing = interrupted.piece;
        return [
          {
            type: "play",
            piece: interrupted.piece,
            fadeSeconds: FADE.outOfDanger,
            resume: true,
          },
        ];
      }
      const wasPlaying = this.playing;
      this.playing = undefined;
      this.quietUntil = now + FIRST_GAP_SECONDS;
      return wasPlaying
        ? [{ type: "stop", fadeSeconds: previous ? FADE.place : 0 }]
        : [];
    }
    const dangerous =
      scene === "tension" || scene === "combat" || scene === "boss";
    return [this.startNext(dangerous ? FADE.intoDanger : FADE.driving)];
  }

  /** A short phrase greets the morning and the night, if nothing is playing. */
  private markDayChange(now: number, facts: MusicFacts): MusicAction[] {
    const before = this.phase;
    this.phase = facts.phase;
    if (!before || before === facts.phase || facts.place !== "surface")
      return [];
    const id: StingId | undefined =
      facts.phase === "dawn"
        ? "sting-dawn"
        : facts.phase === "night"
          ? "sting-nightfall"
          : undefined;
    if (!id || this.playing || !this.scene || !isExploration(this.scene))
      return [];
    this.quietUntil = Math.max(this.quietUntil, now + STING_SECONDS);
    return [{ type: "sting", id }];
  }

  private startNext(fadeSeconds: number): MusicAction {
    const scene = this.scene!;
    let piece: MusicPiece;
    if (this.useEnsemble && this.ensembleNext && isExploration(scene)) {
      piece = { kind: "ensemble", scene };
      this.ensembleNext = false;
    } else {
      piece = { kind: "track", id: this.drawTrack(scene) };
      if (isExploration(scene)) this.ensembleNext = true;
    }
    this.playing = piece;
    return { type: "play", piece, fadeSeconds, resume: false };
  }

  /** Every track of a scene plays once before any repeats. */
  private drawTrack(scene: MusicScene): string {
    let bag = this.bags.get(scene);
    if (!bag?.length) {
      bag = [...SCENE_TRACKS[scene]];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Tracks are drawn from the end; do not open with the one just heard.
      if (bag.length > 1 && bag.at(-1) === this.lastTrack) bag.reverse();
      this.bags.set(scene, bag);
    }
    this.lastTrack = bag.pop()!;
    return this.lastTrack;
  }
}
