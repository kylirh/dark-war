/** Layout, travel and persistence contracts for the areas outside MegaCorp. */
import { beforeEach, describe, expect, it } from "vitest";
import { areaThemeFor } from "../content/area-theme-defs";
import { stepSimulationTick } from "../systems/simulation/tick";
import {
  EntityKind,
  FLOOR_MAX_DAMAGE,
  Item,
  ItemType,
  Monster,
  MonsterType,
  TileType,
} from "../types";
import { setPositionFromGrid } from "../utils/helpers";
import { RNG } from "../utils/rng";
import { applyWallDamageAt } from "../utils/walls";
import { createAreaLevel, type AreaLevelData } from "./area-levels";
import {
  AREA_LEVELS,
  areaLevelFor,
  DEEP_GROTTO_ADDRESS,
  LOWER_MINE_ADDRESS,
  PARK_GROTTO_ADDRESS,
  UPPER_MINE_ADDRESS,
  WASTELAND_ADDRESS,
  XENNON_SURFACE_ADDRESS,
} from "./area-regions";
import { XENNON_MINE_ENTRANCE } from "./flight-destination-worlds";
import { Game } from "./game";
import { FixtureType, GroundType } from "./world-semantics";
import { GROTTO_TUNNEL } from "./world-space-content";
import { type WorldAddress, worldAddressKey } from "./world-space";

const level = (address: WorldAddress, seed: number): AreaLevelData =>
  createAreaLevel(areaLevelFor(address)!, seed);

/** Cells an unequipped player can walk to, optionally with one cell closed. */
function walkable(data: AreaLevelData, closed = -1): Set<number> {
  const { worldPlane: plane, width, start } = data;
  const first = start[0] + start[1] * width;
  const seen = new Set([first]);
  const queue = [first];
  while (queue.length > 0) {
    const index = queue.pop()!;
    const x = index % width;
    const y = Math.floor(index / width);
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      const next = nx + ny * width;
      if (
        next === closed ||
        seen.has(next) ||
        !plane.passable(nx, ny) ||
        !plane.canTraverse(x, y, nx, ny)
      )
        continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

function go(game: Game, portalId: string, how: "descend" | "ascend"): void {
  const state = game.getState();
  const portal = state.portals.find(({ id }) => id === portalId);
  if (!portal) throw new Error(`Missing portal ${portalId}`);
  setPositionFromGrid(state.player, portal.source.x, portal.source.y);
  state.pendingPortalId = portalId;
  game[how]();
}

const where = (game: Game): string => {
  const { worldSpaceId, worldPlaneId } = game.getState();
  return `${worldSpaceId}/${worldPlaneId}`;
};

describe.each(AREA_LEVELS.map((area) => [area.name, area] as const))(
  "%s layout",
  (_name, area) => {
    // Builds sixty levels, so allow for a busy machine.
    it(
      "connects every open cell and both stairs on many seeds",
      { timeout: 20_000 },
      () => {
        for (let seed = 1; seed <= 60; seed++) {
          const data = createAreaLevel(area, seed);
          const { worldPlane: plane, width, height } = data;
          const reached = walkable(data);
          expect(plane.getTile(...data.start)).toBe(TileType.STAIRS_UP);
          expect(
            reached.has(data.stairsDown[0] + data.stairsDown[1] * width),
            `stairs, seed ${seed}`,
          ).toBe(true);
          let open = 0;
          const stranded: string[] = [];
          for (let index = 0; index < width * height; index++) {
            const x = index % width;
            const y = Math.floor(index / width);
            // The rest stop's fire pit is sunk below its floor on purpose.
            if (!plane.passable(x, y) || plane.layers.elevation[index] !== 0)
              continue;
            open++;
            if (!reached.has(index)) stranded.push(`${x},${y}`);
          }
          expect(stranded, `seed ${seed}`).toEqual([]);
          expect(open, `open ground, seed ${seed}`).toBeGreaterThan(900);
        }
      },
    );

    it("has a loop to walk", () => {
      for (let seed = 1; seed <= 12; seed++) {
        const data = createAreaLevel(area, seed);
        const all = walkable(data).size;
        // Closing any one of these cells must not cut the level in half.
        const cells = [...walkable(data)].filter((_, i) => i % 199 === 0);
        const survivors = cells.filter(
          (cell) => walkable(data, cell).size > all * 0.6,
        );
        expect(survivors.length, `seed ${seed}`).toBeGreaterThan(
          cells.length * 0.8,
        );
      }
    });

    it("seals the border", () => {
      for (let seed = 1; seed <= 20; seed++) {
        const {
          worldPlane: plane,
          width,
          height,
        } = createAreaLevel(area, seed);
        const border = Array.from({ length: width * height }, (_, i) => i)
          .map((index) => [index % width, Math.floor(index / width)] as const)
          .filter(
            ([x, y]) =>
              x === 0 || y === 0 || x === width - 1 || y === height - 1,
          );
        expect(
          border.filter(([x, y]) => plane.getTile(x, y) !== TileType.WALL),
        ).toEqual([]);
      }
    });

    it("is deterministic and varies between seeds", () => {
      const first = createAreaLevel(area, 9).worldPlane.layers;
      expect(createAreaLevel(area, 9).worldPlane.layers).toEqual(first);
      expect(createAreaLevel(area, 10).worldPlane.layers).not.toEqual(first);
    });
  },
);

describe("area levels", () => {
  beforeEach(() => RNG.reseed(4242));

  it("lines stairs up between neighboring planes", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const cave = level(DEEP_GROTTO_ADDRESS, seed);
      const mine = level(UPPER_MINE_ADDRESS, seed);
      expect(cave.start).toEqual([...GROTTO_TUNNEL]);
      expect(level(WASTELAND_ADDRESS, seed).start).toEqual(cave.stairsDown);
      expect(mine.start).toEqual([...XENNON_MINE_ENTRANCE]);
      expect(level(LOWER_MINE_ADDRESS, seed).start).toEqual(mine.stairsDown);
    }
  });

  it("gives each region its own look, ground and prefab", () => {
    const cave = level(DEEP_GROTTO_ADDRESS, 3);
    const mine = level(UPPER_MINE_ADDRESS, 3);
    const flats = level(WASTELAND_ADDRESS, 3);
    expect([cave.wallSet, mine.wallSet, flats.wallSet]).toEqual([
      "stone",
      "regolith",
      "sandstone",
    ]);
    expect(cave.worldPlane.layers.ground).toContain(GroundType.WATER_DEEP);
    expect(cave.worldPlane.layers.fixture).toContain(FixtureType.FLOWERS);
    expect(mine.worldPlane.layers.ground).toContain(GroundType.ASPHALT);
    expect(mine.worldPlane.layers.fixture).toContain(FixtureType.GARDEN);
    expect(flats.worldPlane.layers.ground).toContain(GroundType.GRASS);
    // Prefab spawn markers put the camp's tools down.
    expect(
      mine.entities.some(
        (entity) => (entity as Item).type === ItemType.PICKAXE,
      ),
    ).toBe(true);
  });

  it.each(["offline", "online"] as const)(
    "spawns themed residents and salvage in %s worlds, whatever came before",
    (mode) => {
      const summary = (address: WorldAddress, warmup: number): string[] => {
        RNG.reseed(warmup);
        const game = new Game({ mode, worldSeed: 77 });
        game.resetToWorld(address);
        return game
          .getState()
          .entities.filter(({ kind }) => kind !== EntityKind.PLAYER)
          .map((e) => {
            const { type, amount, bullets, grenades, landMines } = e as Item &
              Monster;
            const load = [amount, bullets, grenades, landMines].join("/");
            return `${type}@${e.gridX},${e.gridY}:${load}`;
          });
      };
      for (const { address, region, level: number } of AREA_LEVELS) {
        const found = summary(address, 1);
        expect(summary(address, 2)).toEqual(found);
        const types = new Set(found.map((entry) => entry.split("@")[0]));
        const theme = areaThemeFor(region, number);
        for (const { type } of theme.loot) expect(types).toContain(type);
        for (const [type, weight] of Object.entries(theme.monsterWeights))
          if (weight === 0) expect(types).not.toContain(type);
        for (const type of [ItemType.VENDING_MACHINE, ItemType.KEYCARD])
          expect(types).not.toContain(type);
        if (theme.caretakerBots > 0)
          expect(types).toContain(MonsterType.UTILITY_BOT);
      }
    },
  );

  it("walks from the park to the wasteland and back, keeping edits", () => {
    let game = new Game({ mode: "offline", worldSeed: 77 });
    game.reset(0);
    go(game, "outside/surface:park-grotto", "descend");
    go(game, "caves/park-grotto:tunnel", "descend");
    expect(where(game)).toBe(worldAddressKey(DEEP_GROTTO_ADDRESS));
    const { player } = game.getState();
    expect([player.gridX, player.gridY]).toEqual([...GROTTO_TUNNEL]);
    const mark: [number, number] = [player.gridX + 1, player.gridY];
    game.getState().worldPlane.setTile(...mark, TileType.HOLOWALL);

    go(game, "caves/deep-grotto:stairs-down", "descend");
    expect(where(game)).toBe(worldAddressKey(WASTELAND_ADDRESS));
    const saved = JSON.parse(JSON.stringify(game.serialize()));
    game = new Game({ mode: "offline" });
    game.deserialize(saved);
    expect(game.getState().wallSet).toBe("sandstone");

    go(game, "wasteland/red-flats:stairs-up", "ascend");
    expect(where(game)).toBe(worldAddressKey(DEEP_GROTTO_ADDRESS));
    expect(game.getState().worldPlane.getTile(...mark)).toBe(TileType.HOLOWALL);
    go(game, "caves/deep-grotto:stairs-up", "ascend");
    expect(where(game)).toBe(worldAddressKey(PARK_GROTTO_ADDRESS));
    go(game, "caves/park-grotto:exit", "ascend");
    expect(where(game)).toBe("outside/surface");
  });

  it("walks both mine levels and returns to the moon", () => {
    let game = new Game({ mode: "offline", worldSeed: 77 });
    game.resetToWorld(XENNON_SURFACE_ADDRESS);
    go(game, "xennon/surface:mine", "descend");
    expect(where(game)).toBe(worldAddressKey(UPPER_MINE_ADDRESS));
    go(game, "xennon-mine/upper-gallery:stairs-down", "descend");
    expect(where(game)).toBe(worldAddressKey(LOWER_MINE_ADDRESS));
    const { player } = game.getState();
    const mark: [number, number] = [player.gridX + 1, player.gridY];
    game.getState().worldPlane.setTile(...mark, TileType.HOLOWALL);
    const saved = JSON.parse(JSON.stringify(game.serialize()));
    game = new Game({ mode: "offline" });
    game.deserialize(saved);
    go(game, "xennon-mine/lower-gallery:stairs-up", "ascend");
    go(game, "xennon-mine/upper-gallery:stairs-down", "descend");
    expect(game.getState().worldPlane.getTile(...mark)).toBe(TileType.HOLOWALL);
    go(game, "xennon-mine/lower-gallery:stairs-up", "ascend");
    go(game, "xennon-mine/upper-gallery:stairs-up", "ascend");
    expect(where(game)).toBe("xennon/surface");
    const back = game.getState().player;
    expect([back.gridX, back.gridY]).toEqual([...XENNON_MINE_ENTRANCE]);
  });

  it("builds the same level whichever order planes are visited in", () => {
    const direct = new Game({ mode: "offline", worldSeed: 5 });
    direct.resetToWorld(LOWER_MINE_ADDRESS);
    const walked = new Game({ mode: "offline", worldSeed: 5 });
    walked.resetToWorld(XENNON_SURFACE_ADDRESS);
    go(walked, "xennon/surface:mine", "descend");
    go(walked, "xennon-mine/upper-gallery:stairs-down", "descend");
    expect(walked.getState().worldPlane.layers).toEqual(
      direct.getState().worldPlane.layers,
    );
  });

  it.each([
    [PARK_GROTTO_ADDRESS, [14, 16], DEEP_GROTTO_ADDRESS],
    [XENNON_SURFACE_ADDRESS, [40, 30], UPPER_MINE_ADDRESS],
    [UPPER_MINE_ADDRESS, [70, 50], LOWER_MINE_ADDRESS],
  ] as const satisfies readonly (readonly [
    WorldAddress,
    readonly [number, number],
    WorldAddress,
  ])[])("drops from %o straight down through a hole", (from, [x, y], to) => {
    const game = new Game({ mode: "offline", worldSeed: 8 });
    game.resetToWorld(from);
    const state = game.getState();
    state.worldPlane.setTile(x, y, TileType.HOLE);
    state.entityManager.destroyWhere(({ id }) => id !== state.player.id);
    setPositionFromGrid(state.player, x, y);
    stepSimulationTick(state);
    game.descend();
    expect(where(game)).toBe(worldAddressKey(to));
    expect([state.player.gridX, state.player.gridY]).toEqual([x, y]);
    expect(state.tiles.passable(x, y)).toBe(true);
  });

  it("delivers items dropped down a hole to the plane below it", () => {
    const game = new Game({ mode: "offline", worldSeed: 8 });
    game.resetToWorld(XENNON_SURFACE_ADDRESS);
    game.getState().itemsFellThrough = [{ type: ItemType.GARDEN_CHOWDER }];
    game.harvestFallenItems();
    go(game, "xennon/surface:mine", "descend");
    expect(
      game
        .getState()
        .entities.some((e) => (e as Item).type === ItemType.GARDEN_CHOWDER),
    ).toBe(true);
  });

  it.each([DEEP_GROTTO_ADDRESS, LOWER_MINE_ADDRESS, WASTELAND_ADDRESS])(
    "never wears through the bedrock of %o",
    (address) => {
      const game = new Game({ mode: "offline", worldSeed: 8 });
      game.resetToWorld(address);
      const state = game.getState();
      const { gridX, gridY } = state.player;
      expect(state.worldPlane.getTile(gridX + 1, gridY)).toBe(TileType.FLOOR);
      expect(applyWallDamageAt(state, gridX + 1, gridY, FLOOR_MAX_DAMAGE)).toBe(
        false,
      );
      expect(state.worldPlane.getTile(gridX + 1, gridY)).toBe(TileType.FLOOR);
    },
  );

  it("teleports a panicking player up their own shaft, not into MegaCorp", () => {
    const game = new Game({ mode: "offline", worldSeed: 8 });
    game.resetToWorld(XENNON_SURFACE_ADDRESS);
    go(game, "xennon/surface:mine", "descend");
    game.ascend();
    expect(where(game)).toBe("xennon/surface");
  });
});
