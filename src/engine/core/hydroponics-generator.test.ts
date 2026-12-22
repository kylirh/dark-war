import { beforeEach, describe, expect, it } from "vitest";
import { facilityFloorForDepth } from "../content/facility-floor-defs";
import { EntityKind, Item, ItemType, MonsterType, TileType } from "../types";
import { RandomNumberGenerator, RNG } from "../utils/rng";
import { generateDungeon, GeneratedDungeon } from "./dungeon-generator";
import { Game } from "./game";
import { stairBoundaryFor } from "./vertical-layout";
import { FixtureType, GroundType } from "./world-semantics";

const W = 128;
const H = 96;
const DEPTH = 4;

function deck(seed: number, depth = DEPTH): GeneratedDungeon {
  return generateDungeon(W, H, depth, new RandomNumberGenerator(seed), {
    upstairs: stairBoundaryFor(seed, depth - 1, W, H),
    downstairs: stairBoundaryFor(seed, depth, W, H),
  });
}

const BLOCKING = new Set([
  TileType.WALL,
  TileType.TREE,
  TileType.RUBBLE,
  TileType.WATER_SHALLOW,
  TileType.WATER_DEEP,
]);

/** Cells a player without a keycard can walk to from the up-stairs. */
function walkable(d: GeneratedDungeon): Set<number> {
  const seen = new Set<number>([d.start[0] + d.start[1] * W]);
  const queue = [...seen];
  while (queue.length > 0) {
    const index = queue.pop()!;
    for (const next of [index - 1, index + 1, index - W, index + W]) {
      if (seen.has(next)) continue;
      const tile = d.map[next];
      if (BLOCKING.has(tile) || tile === TileType.DOOR_LOCKED) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

describe("hydroponics deck", () => {
  it("starts at level four and keeps the office floors above it", () => {
    expect([1, 2, 3].map((d) => facilityFloorForDepth(d).id)).toEqual([
      "offices",
      "offices",
      "offices",
    ]);
    expect([4, 5, 12].map((d) => facilityFloorForDepth(d).id)).toEqual([
      "hydroponics",
      "hydroponics",
      "hydroponics",
    ]);
    expect(deck(1, 3).wallSet).not.toBe("greenhouse");
    expect(deck(1, 4).wallSet).toBe("greenhouse");
  });

  it("reaches the stairs and every open cell without a keycard", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const d = deck(seed, DEPTH + (seed % 5));
      const reached = walkable(d);
      expect(
        reached.has(d.stairsDown[0] + d.stairsDown[1] * W),
        `stairs, seed ${seed}`,
      ).toBe(true);
      const stranded = d.map.findIndex(
        (tile, index) =>
          !BLOCKING.has(tile) &&
          tile !== TileType.DOOR_LOCKED &&
          !reached.has(index),
      );
      expect(stranded, `stranded cell, seed ${seed}`).toBe(-1);
    }
  });

  it("seals the border and keeps the requested stair coordinates", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const d = deck(seed);
      for (let x = 0; x < W; x++) {
        expect(d.map[x]).toBe(TileType.WALL);
        expect(d.map[x + (H - 1) * W]).toBe(TileType.WALL);
      }
      for (let y = 0; y < H; y++) {
        expect(d.map[y * W]).toBe(TileType.WALL);
        expect(d.map[W - 1 + y * W]).toBe(TileType.WALL);
      }
      expect(d.start).toEqual(stairBoundaryFor(seed, DEPTH - 1, W, H));
      expect(d.stairsDown).toEqual(stairBoundaryFor(seed, DEPTH, W, H));
      expect(d.map[d.stairsDown[0] + d.stairsDown[1] * W]).toBe(
        TileType.STAIRS_DOWN,
      );
    }
  });

  it("is deterministic and varies between seeds", () => {
    expect(deck(9)).toEqual(deck(9));
    expect(deck(9).map).not.toEqual(deck(10).map);
  });

  it("only dresses walkable ground, never water, walls or stairs", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const d = deck(seed);
      for (const index of d.dressing.keys())
        expect([TileType.FLOOR, TileType.GRASS]).toContain(d.map[index]);
    }
  });

  it("works without anchors and on smaller maps", () => {
    const d = generateDungeon(96, 72, DEPTH, new RandomNumberGenerator(3));
    expect(d.map).toHaveLength(96 * 72);
    expect(d.map[d.stairsDown[0] + d.stairsDown[1] * 96]).toBe(
      TileType.STAIRS_DOWN,
    );
  });
});

describe("hydroponics floor in play", () => {
  beforeEach(() => RNG.reseed(4242));

  it.each(["offline", "online"] as const)(
    "has garden salvage, caretakers and real beds in %s worlds",
    (mode) => {
      const game = new Game({ mode, worldSeed: 77 });
      game.reset(DEPTH);
      const state = game.getState();
      const { fixture, ground } = state.worldPlane.layers;
      expect(fixture.includes(FixtureType.GARDEN)).toBe(true);
      expect(ground.includes(GroundType.WATER_SHALLOW)).toBe(true);
      const types = state.entities.flatMap((entity) =>
        entity.kind === EntityKind.MONSTER ? [entity.type] : [],
      );
      expect(
        types.filter((type) => type === MonsterType.UTILITY_BOT).length,
      ).toBeGreaterThanOrEqual(1);
      expect(types).toContain(MonsterType.MOPPET);
      expect(
        state.entities.some(
          (entity) =>
            entity.kind === EntityKind.ITEM &&
            (entity as Item).type === ItemType.CORN_SEED,
        ),
      ).toBe(true);
    },
  );

  it("builds the same deck by stairs or directly, and survives a save", () => {
    const direct = new Game({ mode: "offline", worldSeed: 77 });
    direct.reset(DEPTH);
    const walked = new Game({ mode: "offline", worldSeed: 77 });
    walked.reset(DEPTH - 1);
    walked.descend();
    const layers = direct.getState().worldPlane.layers;
    expect(walked.getState().worldPlane.layers).toEqual(layers);
    expect(walked.getState().wallSet).toBe("greenhouse");

    const x = walked.getState().player.gridX;
    const y = walked.getState().player.gridY - 1;
    walked.getState().worldPlane.setTile(x, y, TileType.HOLOWALL);
    const restored = new Game({ mode: "offline" });
    restored.deserialize(JSON.parse(JSON.stringify(walked.serialize())));
    expect(restored.getState().wallSet).toBe("greenhouse");
    expect(restored.getState().worldPlane.layers).toEqual(
      walked.getState().worldPlane.layers,
    );

    // Leaving and coming back keeps the edit too.
    restored.ascend();
    restored.descend();
    expect(restored.getState().worldPlane.getTile(x, y)).toBe(
      TileType.HOLOWALL,
    );
  });
});
