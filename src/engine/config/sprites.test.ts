/**
 * Tests for autotile sprite coordinate selection.
 */

import { describe, expect, it } from "vitest";
import { ItemType, TileType } from "../types";
import {
  basinCurbCoordinate,
  doorAutotileCoordinate,
  holeAutotileCoordinate,
  PLAYER_IDLE_FRAMES,
  PLAYER_WALK_FRAMES,
  SPRITE_COORDS,
  wallAutotileCoordinate,
} from "./sprites";

describe("autotile sprite coordinates", () => {
  it("packs all concrete wall masks into the concrete atlas rows", () => {
    expect(wallAutotileCoordinate(TileType.WALL, 0)).toEqual({
      x: 0,
      y: 18,
    });
    expect(wallAutotileCoordinate(TileType.WALL, 15)).toEqual({
      x: 7,
      y: 20,
    });
  });

  it("keeps damage and material families in separate atlas rows", () => {
    expect(wallAutotileCoordinate("wall_damaged_2", 9)).toEqual({
      x: 1,
      y: 28,
    });
    expect(wallAutotileCoordinate("wall_wood_damaged_1", 6)).toEqual({
      x: 6,
      y: 34,
    });
  });

  it("gives the greenhouse material its own wall, door and curb rows", () => {
    expect(wallAutotileCoordinate("wall_greenhouse_damaged_2", 15)).toEqual({
      x: 7,
      y: 113,
    });
    expect(
      doorAutotileCoordinate(TileType.DOOR_LOCKED, "greenhouse", 10),
    ).toEqual({ x: 10, y: 119 });
    // North, east, south and west blob bits pack into the four mask columns.
    expect(basinCurbCoordinate(1 | 4 | 16 | 64)).toEqual({ x: 15, y: 121 });
  });

  it("maps every hole mask across one atlas row", () => {
    expect(holeAutotileCoordinate(0)).toEqual({ x: 0, y: 42 });
    expect(holeAutotileCoordinate(15)).toEqual({ x: 15, y: 42 });
  });

  it("maps each horizontal direction to its stable directional drawing", () => {
    expect(PLAYER_WALK_FRAMES.left).toEqual([SPRITE_COORDS.player_walk_side_2]);
    expect(PLAYER_WALK_FRAMES.right).toEqual([
      SPRITE_COORDS.player_walk_side_1,
    ]);
    expect(PLAYER_IDLE_FRAMES.left).toEqual(SPRITE_COORDS.player_walk_side_2);
    expect(PLAYER_IDLE_FRAMES.right).toEqual(SPRITE_COORDS.player_walk_side_1);
  });

  it("provides an atlas frame for the pickaxe", () => {
    expect(SPRITE_COORDS[ItemType.PICKAXE]).toEqual({ x: 11, y: 6 });
  });
});
