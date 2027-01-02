/** Route geometry, local opponent behavior and disposable visitor matches. */
import { describe, expect, it } from "vitest";
import {
  playTabletopTurn,
  startTabletopGame,
  TabletopGame,
  tabletopResult,
} from "./tabletop-game";

function position(
  side: "you" | "marda",
  indices: number[],
): TabletopGame["tiles"] {
  return startTabletopGame(1).tiles.map((_, i) =>
    indices.includes(i) ? side : null,
  );
}

describe("Button Trails routes", () => {
  it("follows bends from either starting edge, only in the owner's direction", () => {
    const across = [10, 11, 6, 7, 8, 13, 14];
    const down = [2, 7, 8, 13, 18, 17, 22];
    expect(tabletopResult(position("you", across))).toBe("you");
    expect(tabletopResult(position("marda", down))).toBe("marda");
    expect(tabletopResult(position("you", down))).toBeNull();
    expect(tabletopResult(position("marda", across))).toBeNull();
  });

  it("rejects diagonals and steps across row boundaries", () => {
    const diagonal = [0, 6, 12, 18, 24];
    expect(tabletopResult(position("you", diagonal))).toBeNull();
    expect(tabletopResult(position("marda", diagonal))).toBeNull();
    expect(tabletopResult(position("marda", [4, 5, 10, 15, 20]))).toBeNull();
  });

  it("draws only on a full board without a route", () => {
    const tiles = startTabletopGame(1).tiles.map((_, i) =>
      i % 2 === 0 ? ("you" as const) : ("marda" as const),
    );
    expect(tabletopResult(tiles)).toBe("draw");
    tiles[11] = "you";
    tiles[13] = "you";
    expect(tabletopResult(tiles)).toBe("you");
  });
});

describe("Button Trails turns", () => {
  it("ignores invalid indices and occupied tiles without taking another turn", () => {
    const initial = startTabletopGame(1);
    const game = playTabletopTurn(initial, 0);
    expect(initial.tiles).toEqual(Array(25).fill(null));
    expect(game.tiles[0]).toBe("you");
    expect(game.tiles[game.lastReply!]).toBe("marda");
    expect(game.tiles.filter(Boolean)).toHaveLength(2);
    for (const index of [-1, 25, 1.5, NaN, Infinity, 0, game.lastReply!]) {
      expect(playTabletopTurn(game, index)).toBe(game);
    }
  });

  it("makes one legal seeded reply per nonterminal claim and replays after restart", () => {
    const play = (seed: number): TabletopGame => {
      let game = startTabletopGame(seed);
      for (const index of [0, 1, 2, 3]) {
        const before = game;
        game = playTabletopTurn(game, index);
        expect(game.tiles[index]).toBe("you");
        expect(before.tiles[game.lastReply!]).toBeNull();
        expect(game.tiles[game.lastReply!]).toBe("marda");
      }
      expect(game.lastReply).toBe(4);
      return game;
    };
    const game = play(1);
    const restart = startTabletopGame(game.seed);
    expect(restart.tiles).toEqual(Array(25).fill(null));
    expect(restart.lastReply).toBeNull();
    expect(restart.result).toBeNull();
    expect(play(restart.seed)).toEqual(game);
    expect(play(2).tiles).not.toEqual(game.tiles);
  });

  it("keeps two players' boards and seeded replies independent", () => {
    const first = startTabletopGame(1);
    const second = startTabletopGame(1);
    expect(first.tiles).not.toBe(second.tiles);
    const a = playTabletopTurn(first, 0);
    const b = playTabletopTurn(second, 3);
    expect(a.tiles[3]).toBeNull();
    expect(b.tiles[0]).toBeNull();
    expect(playTabletopTurn(a, 1)).toEqual(
      playTabletopTurn(playTabletopTurn(startTabletopGame(1), 0), 1),
    );
    expect(b.tiles.filter(Boolean)).toHaveLength(2);
  });

  it("stops before Marda can answer a winning claim", () => {
    const game = [1, 2, 3, 8, 0, 9].reduce(
      playTabletopTurn,
      startTabletopGame(1),
    );
    expect(game.result).toBe("you");
    expect(game.tiles.filter(Boolean)).toHaveLength(11);
    expect(playTabletopTurn(game, 5)).toBe(game);
  });

  it("locks a Marda win and a full-board draw", () => {
    const loss = [0, 1, 2, 3, 5, 6, 7, 8, 11].reduce(
      playTabletopTurn,
      startTabletopGame(0),
    );
    expect(loss.result).toBe("marda");
    expect(loss.tiles[12]).toBeNull();
    expect(playTabletopTurn(loss, 12)).toBe(loss);
    const draw = [0, 1, 2, 3, 5, 6, 8, 10, 14, 15, 16, 17, 21].reduce(
      playTabletopTurn,
      startTabletopGame(1),
    );
    expect(draw.result).toBe("draw");
    expect(draw.tiles).not.toContain(null);
    expect(playTabletopTurn(draw, 0)).toBe(draw);
  });
});
