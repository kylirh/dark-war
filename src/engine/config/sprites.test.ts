/**
 * Tests for autotile sprite coordinate selection.
 */

import { describe, expect, it } from "vitest";
import { ItemType, TileType } from "../types";
import {
  basinCurbCoordinate,
  doorAutotileCoordinate,
  holeAutotileCoordinate,
  playerSpriteKey,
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
    ).toEqual(SPRITE_COORDS.door_greenhouse_across_locked);
    // North, east, south and west blob bits pack into the four mask columns.
    expect(basinCurbCoordinate(1 | 4 | 16 | 64)).toEqual({ x: 15, y: 121 });
  });

  it("maps every hole mask across one atlas row", () => {
    expect(holeAutotileCoordinate(0)).toEqual({ x: 0, y: 42 });
    expect(holeAutotileCoordinate(15)).toEqual({ x: 15, y: 42 });
  });

  it("gives both walking strides their own frame", () => {
    for (const direction of ["down", "up", "left", "right"] as const)
      expect(SPRITE_COORDS[playerSpriteKey(direction, 1)]).not.toEqual(
        SPRITE_COORDS[playerSpriteKey(direction, 2)],
      );
  });

  it("provides an atlas frame for the pickaxe", () => {
    expect(SPRITE_COORDS[ItemType.PICKAXE]).toEqual({ x: 11, y: 6 });
  });
});
