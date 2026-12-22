import { describe, expect, it } from "vitest";
import { Game } from "../../engine/core/game";
import { TileType } from "../../engine/types";
import { setStateTile } from "../../engine/utils/state-tiles";
import { collectLamps } from "./ambient-light-layer";

const view = (x: number, y: number) => ({
  left: x * 32,
  top: y * 32,
  width: 32,
  height: 32,
});

function surface(lamp: [number, number]) {
  const game = new Game();
  game.reset(0);
  const state = game.getState();
  for (let y = 0; y < state.mapHeight; y++)
    for (let x = 0; x < state.mapWidth; x++)
      if (state.tiles.getTile(x, y) === TileType.LIGHT)
        setStateTile(state, x, y, TileType.SIDEWALK);
  setStateTile(state, ...lamp, TileType.LIGHT);
  state.explored.clear();
  state.visible.clear();
  return state;
}

describe("collectLamps", () => {
  it("never lights an unexplored lamp and dims a remembered one", () => {
    const state = surface([1, 1]);
    const index = 1 + state.mapWidth;
    expect(collectLamps(state, view(1, 1))).toEqual([]);
    state.explored.add(index);
    const [remembered] = collectLamps(state, view(1, 1));
    state.visible.add(index);
    const [seen] = collectLamps(state, view(1, 1));
    expect(remembered.strength).toBeLessThan(seen.strength);
  });

  it("reaches across the world seam in window coordinates", () => {
    const state = surface([0, 0]);
    state.options.fov = false;
    const lamps = collectLamps(
      state,
      view(state.mapWidth - 1, state.mapHeight - 1),
    );
    expect(lamps).toHaveLength(1);
    expect(lamps[0].worldX).toBe((state.mapWidth + 0.5) * 32);
    expect(lamps[0].worldY).toBeGreaterThan(state.mapHeight * 32);
  });
});
