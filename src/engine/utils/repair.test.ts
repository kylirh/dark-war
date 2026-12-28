import { describe, it, expect } from "vitest";
import { GameState, TileType } from "../types";
import { applyRepairAt } from "./repair";
import { idxFor } from "./helpers";
import { createWorldPlaneFromTiles } from "../core/world-semantics";
import {
  getStateDamageAtIndex,
  getStateTileAtIndex,
  setStateDamageAtIndex,
  setStateTileAtIndex,
} from "./state-tiles";

const W = 7;
const H = 7;

function fakeState(): GameState {
  const map = new Array(W * H).fill(TileType.FLOOR);
  const worldPlane = createWorldPlaneFromTiles(map, W, H);
  return {
    mapWidth: W,
    mapHeight: H,
    tiles: worldPlane,
    worldPlane,
    mapDirty: false,
  } as unknown as GameState;
}

describe("applyRepairAt", () => {
  it("fills a hole back to floor", () => {
    const state = fakeState();
    const i = idxFor(3, 3, W);
    setStateTileAtIndex(state, i, TileType.HOLE);
    expect(applyRepairAt(state, 3, 3)).toBe("hole");
    expect(getStateTileAtIndex(state, i)).toBe(TileType.FLOOR);
    expect(state.mapDirty).toBe(true);
  });

  it("reduces damage on a damaged tile without fully repairing in one step", () => {
    const state = fakeState();
    const i = idxFor(3, 3, W);
    setStateTileAtIndex(state, i, TileType.WALL);
    setStateDamageAtIndex(state, i, 9);
    expect(applyRepairAt(state, 3, 3)).toBe("damaged");
    expect(getStateDamageAtIndex(state, i)).toBe(6); // repairs by 3
    expect(state.mapDirty).toBe(false); // not fully repaired
  });

  it("marks mapDirty when a wall is fully repaired", () => {
    const state = fakeState();
    const i = idxFor(3, 3, W);
    setStateTileAtIndex(state, i, TileType.WALL);
    setStateDamageAtIndex(state, i, 2);
    expect(applyRepairAt(state, 3, 3)).toBe("damaged");
    expect(getStateDamageAtIndex(state, i)).toBe(0);
    expect(state.mapDirty).toBe(true);
  });

  it("returns false for undamaged tiles and out of bounds", () => {
    const state = fakeState();
    expect(applyRepairAt(state, 3, 3)).toBe(false); // floor, no damage
    expect(applyRepairAt(state, -1, 3)).toBe(false);
  });
});
