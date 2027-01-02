/** Local rules for Jace's Button Trails. Tiles are numbered in row order. */
import { RandomNumberGenerator } from "../../engine/utils/rng";

export const BOARD_SIZE = 5;
type Side = "you" | "marda";
type Tile = Side | null;
type Result = Side | "draw" | null;

export interface TabletopGame {
  readonly seed: number;
  readonly tiles: readonly Tile[];
  readonly lastReply: number | null;
  readonly result: Result;
}

/** A fresh board also restarts the opponent's sequence. */
export function startTabletopGame(seed: number): TabletopGame {
  return {
    seed,
    tiles: Array<Tile>(BOARD_SIZE ** 2).fill(null),
    lastReply: null,
    result: null,
  };
}

/** One cardinal step, shared by route checks and keyboard navigation. */
export function neighbor(index: number, step: number): number | undefined {
  const next = index + step;
  if (next < 0 || next >= BOARD_SIZE ** 2) return undefined;
  if (Math.abs(step) === BOARD_SIZE) return next;
  if (
    Math.abs(step) !== 1 ||
    Math.floor(next / BOARD_SIZE) !== Math.floor(index / BOARD_SIZE)
  )
    return undefined;
  return next;
}

function hasRoute(tiles: readonly Tile[], side: Side): boolean {
  const frontier = new Set<number>();
  for (let i = 0; i < BOARD_SIZE; i++) {
    const start = side === "you" ? i * BOARD_SIZE : i;
    if (tiles[start] === side) frontier.add(start);
  }
  for (const index of frontier) {
    if (
      side === "you"
        ? index % BOARD_SIZE === BOARD_SIZE - 1
        : index >= BOARD_SIZE * (BOARD_SIZE - 1)
    ) {
      return true;
    }
    for (const step of [-1, 1, -BOARD_SIZE, BOARD_SIZE]) {
      const next = neighbor(index, step);
      if (next !== undefined && tiles[next] === side) frontier.add(next);
    }
  }
  return false;
}

/** Check routes before a draw, including on the last tile. */
export function tabletopResult(tiles: readonly Tile[]): Result {
  if (hasRoute(tiles, "you")) return "you";
  if (hasRoute(tiles, "marda")) return "marda";
  return tiles.includes(null) ? null : "draw";
}

/** Resolve a claim and, only if play continues, Marda's immediate reply. */
export function playTabletopTurn(
  game: TabletopGame,
  index: number,
): TabletopGame {
  if (game.result || !Number.isInteger(index) || game.tiles[index] !== null) {
    return game;
  }

  const tiles = [...game.tiles];
  tiles[index] = "you";
  const result = tabletopResult(tiles);
  if (result) return { ...game, tiles, result };

  const empty = tiles.flatMap((tile, i) => (tile === null ? [i] : []));
  // Key each roll by the turn so replaying a move needs no shared RNG state.
  const rng = new RandomNumberGenerator(
    game.seed + tiles.length - empty.length,
  );
  // Finish a route if possible, then block an immediate win.
  const winningTile = (side: Side): number | undefined =>
    empty.find((i) => {
      const trial = [...tiles];
      trial[i] = side;
      return hasRoute(trial, side);
    });
  const lastReply =
    winningTile("marda") ?? winningTile("you") ?? rng.choose(empty);
  tiles[lastReply] = "marda";
  return { ...game, tiles, lastReply, result: tabletopResult(tiles) };
}
