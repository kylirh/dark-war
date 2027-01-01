/**
 * Draws actors between physics steps.
 *
 * Physics runs at a fixed 60 Hz but a screen refreshes on its own schedule, so
 * some frames see two steps and some see none. Drawing raw positions turns that
 * into visible judder. This remembers where everything was before the latest
 * step and blends toward where it is now. It never changes game state.
 */
import { Entity } from "../../engine/types";
import { wrapDelta } from "../../engine/utils/wrap";

/** A longer step is a teleport, stairs or a respawn, and must not be drawn as a slide. */
const MAX_STEP_PX = 48;

export interface Point {
  x: number;
  y: number;
}

/** The level size in pixels when its edges wrap. */
export interface WrapSpan {
  width: number;
  height: number;
}

interface Sample extends Point {
  step: number;
}

export class MotionSmoother {
  private readonly before = new Map<string, Sample>();
  private step = 0;
  private alpha = 1;
  private span: WrapSpan | undefined;

  /** Call right before each physics step. */
  public capture(entities: readonly Entity[]): void {
    this.step++;
    for (const { id, worldX, worldY } of entities) {
      const sample = this.before.get(id);
      if (sample) {
        sample.x = worldX;
        sample.y = worldY;
        sample.step = this.step;
      } else {
        this.before.set(id, { x: worldX, y: worldY, step: this.step });
      }
    }
    if (this.before.size > entities.length * 2 + 32)
      for (const [id, sample] of this.before)
        if (sample.step !== this.step) this.before.delete(id);
  }

  /** How far the next frame sits between the last two steps, from 0 to 1. */
  public setBlend(alpha: number, span?: WrapSpan): void {
    this.alpha = Math.max(0, Math.min(1, alpha));
    this.span = span;
  }

  /** Forget the past after a level change or any other jump. */
  public reset(): void {
    this.before.clear();
  }

  /** Where to draw an actor in this frame. May lie just outside a wrapped edge. */
  public position(entity: {
    id: string;
    worldX: number;
    worldY: number;
  }): Point {
    const { id, worldX: x, worldY: y } = entity;
    const sample = this.before.get(id);
    if (!sample || sample.step !== this.step) return { x, y };
    const dx = this.span
      ? wrapDelta(sample.x, x, this.span.width)
      : x - sample.x;
    const dy = this.span
      ? wrapDelta(sample.y, y, this.span.height)
      : y - sample.y;
    if (Math.abs(dx) > MAX_STEP_PX || Math.abs(dy) > MAX_STEP_PX)
      return { x, y };
    const behind = 1 - this.alpha;
    return { x: x - dx * behind, y: y - dy * behind };
  }
}
