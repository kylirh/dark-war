/** Verifies footsteps by distance and by ground. */

import { describe, expect, it } from "vitest";
import { SoundEffect } from "../../../engine/content/sound-effects";
import { Game } from "../../../engine/core/game";
import { GroundType } from "../../../engine/core/world-semantics";
import { editStateCell } from "../../../engine/utils/state-tiles";
import { Footstep, FootstepTracker } from "./footsteps";

function walker() {
  const game = new Game({ mode: "offline" });
  game.reset(1);
  const state = game.getState();
  const tracker = new FootstepTracker();
  tracker.update(state, []);
  const move = (dx: number, riding: string[] = []): Footstep[] => {
    state.player.worldX += dx;
    return tracker.update(state, riding);
  };
  return { state, move };
}

describe("FootstepTracker", () => {
  it("steps once per stride", () => {
    const { move } = walker();
    const steps = Array.from({ length: 45 }, () => move(2)).flat();
    expect(steps).toHaveLength(2);
  });

  it("is silent while jostled in place, riding, or teleported", () => {
    const { state, move } = walker();
    const jostle = Array.from({ length: 60 }, (_, i) => move(i % 2 ? 6 : -6));
    expect(jostle.flat()).toEqual([]);
    expect(move(400)).toEqual([]);
    const ride = Array.from({ length: 20 }, () => move(6, [state.player.id]));
    expect(ride.flat()).toEqual([]);
  });

  it("matches the ground", () => {
    const { state, move } = walker();
    const { gridX, gridY } = state.player;
    for (let x = gridX; x < gridX + 4; x++)
      editStateCell(state, x, gridY, { ground: GroundType.GRASS });
    const steps = Array.from({ length: 30 }, () => move(2)).flat();
    expect(steps[0].effect).toBe(SoundEffect.STEP_GRASS);
  });
});
