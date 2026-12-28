import { describe, expect, it } from "vitest";
import { FlatTileSource } from "../../engine/core/tile-source";
import { PlayerEntity } from "../../engine/entities/player-entity";
import { TileType, type GameState } from "../../engine/types";
import { findInteractionRoute } from "./click-interaction";

const WIDTH = 7;
const HEIGHT = 5;

/** A fully explored room. `#` is wall, `+` a closed door, `@` the player. */
function scene(rows: string[], levelKind: GameState["levelKind"] = "dungeon") {
  const cells = rows.join("");
  const at = cells.indexOf("@");
  const player = new PlayerEntity(at % WIDTH, Math.floor(at / WIDTH));
  const map = [...cells].map((cell) =>
    cell === "#"
      ? TileType.WALL
      : cell === "+"
        ? TileType.DOOR_CLOSED
        : TileType.FLOOR,
  );
  return {
    player,
    entities: [player],
    tiles: new FlatTileSource(map, WIDTH, HEIGHT),
    explored: new Set(map.keys()),
    mapWidth: WIDTH,
    mapHeight: HEIGHT,
    levelKind,
  } as unknown as GameState;
}

const split = ["#######", "#..#..#", "#@.#..#", "#..#..#", "#######"];
const open = ["#######", "#.....#", "#@....#", "#.....#", "#######"];

describe("findInteractionRoute", () => {
  it("stops beside a person and on top of an item", () => {
    const target = { gridX: 4, gridY: 2 };
    const beside = findInteractionRoute(scene(open), {
      ...target,
      kind: "npc",
    });
    const onTop = findInteractionRoute(scene(open), {
      ...target,
      kind: "pickup",
    });
    expect(beside?.at(-1)?.[0]).toBe(3);
    expect(onTop?.at(-1)).toEqual([4, 2]);
  });

  it.each(["npc", "sign", "fixture", "pickup", "memorial"] as const)(
    "finds no route to a walled-off %s",
    (kind) => {
      expect(
        findInteractionRoute(scene(split), { kind, gridX: 5, gridY: 2 }),
      ).toBeNull();
    },
  );

  it("treats an item in the player's own cell as reachable", () => {
    expect(
      findInteractionRoute(scene(split), {
        kind: "pickup",
        gridX: 1,
        gridY: 2,
      }),
    ).toEqual([[1, 2]]);
  });

  it("does not count a door's corner as a way to it", () => {
    // Only the cell diagonally up and left of the door can be reached.
    const rows = ["#######", "#@.#..#", "###+..#", "#..#..#", "#######"];
    const target = { gridX: 3, gridY: 2 };
    expect(
      findInteractionRoute(scene(rows), { ...target, kind: "fixture" }),
    ).toBeNull();
    expect(
      findInteractionRoute(scene(rows), { ...target, kind: "npc" }),
    ).toEqual([
      [1, 1],
      [2, 1],
    ]);
  });

  it("crosses the world's seam only on wrapping levels", () => {
    // The only way past the wall is left, around the edge of the world.
    const rows = ["#######", "#######", "@..#...", "#######", "#######"];
    const target = { kind: "pickup", gridX: 5, gridY: 2 } as const;
    expect(findInteractionRoute(scene(rows, "outside"), target)).toEqual([
      [0, 2],
      [6, 2],
      [5, 2],
    ]);
    expect(findInteractionRoute(scene(rows), target)).toBeNull();
  });
});
