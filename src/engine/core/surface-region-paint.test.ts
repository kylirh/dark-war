import { describe, expect, it } from "vitest";
import { TileType } from "../types";
import { planSurfaceRegions, SURFACE_REGION_LABELS } from "./surface-regions";
import { paintSurfaceRegions } from "./surface-region-paint";
import {
  createWorldPlaneFromTiles,
  FixtureType,
  GroundType,
  serializeWorldPlane,
  StructureType,
} from "./world-semantics";

function fixture(width: number, height: number) {
  return createWorldPlaneFromTiles(
    Array(width * height).fill(TileType.GRASS),
    width,
    height,
    undefined,
    { wraps: true },
  );
}

describe("surface region painting", () => {
  for (const [width, height] of [
    [128, 72],
    [256, 144],
  ] as const) {
    for (const seed of [1, 42, 9876]) {
      it(`paints deterministic regions on ${width}x${height} for seed ${seed}`, () => {
        const plan = planSurfaceRegions(seed, width, height);
        const plane = fixture(width, height);
        const duplicate = fixture(width, height);
        const mask = new Uint8Array(width * height);
        paintSurfaceRegions(plane, plan, mask);
        paintSurfaceRegions(duplicate, plan, mask);
        const result = JSON.stringify(serializeWorldPlane(plane));
        expect(JSON.stringify(serializeWorldPlane(duplicate))).toBe(result);
        const other = planSurfaceRegions(seed + 1, width, height);
        const varied = fixture(width, height);
        paintSurfaceRegions(varied, other, mask);
        expect(JSON.stringify(serializeWorldPlane(varied))).not.toBe(result);
        const grounds = new Map<string, Set<number>>();
        let resources = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const index = x + y * width;
            const region = plan.sample(x, y);
            if (!grounds.has(region)) grounds.set(region, new Set());
            grounds.get(region)!.add(plane.layers.ground[index]);
            if (region === "river") {
              expect(plane.layers.ground[index]).toBe(GroundType.WATER_RIVER);
            }
            if (
              plane.layers.structure[index] !== StructureType.NONE ||
              plane.layers.fixture[index] !== FixtureType.NONE
            ) {
              resources++;
              expect(
                [
                  [-1, 0],
                  [1, 0],
                  [0, -1],
                  [0, 1],
                ].some(([dx, dy]) =>
                  plane.passable(
                    (x + dx + width) % width,
                    (y + dy + height) % height,
                  ),
                ),
              ).toBe(true);
            }
          }
        }
        expect(resources).toBeGreaterThan(0);
        for (const label of SURFACE_REGION_LABELS)
          expect(grounds.has(label)).toBe(true);
        expect(grounds.get("forest")!.has(GroundType.GRASS)).toBe(true);
        expect(grounds.get("city")!.has(GroundType.ASPHALT)).toBe(true);
        expect(grounds.get("wasteland")!.has(GroundType.DIRT)).toBe(true);
        expect(grounds.get("ridge")!.has(GroundType.STONE)).toBe(true);
        expect(grounds.get("lake")!.has(GroundType.WATER_DEEP)).toBe(true);
        for (let y = 0; y < height; y++) {
          if (plan.sample(0, y) === "river") {
            expect(plan.sample(width, y)).toBe("river");
            expect(plane.layers.ground[y * width]).toBe(GroundType.WATER_RIVER);
          }
        }
      }, 15000);
    }
  }

  it("preserves all protected layers and rejects mismatches before writes", () => {
    const plane = fixture(128, 72);
    const plan = planSurfaceRegions(1, 128, 72);
    plane.editCell(0, 0, {
      ground: GroundType.STONE,
      structure: StructureType.TREE,
      fixture: FixtureType.LIGHT,
      elevation: 3,
      damage: 7,
    });
    const before = serializeWorldPlane(plane);
    expect(() => paintSurfaceRegions(plane, plan, new Uint8Array(1))).toThrow();
    expect(() =>
      paintSurfaceRegions(
        plane,
        planSurfaceRegions(1, 256, 144),
        new Uint8Array(128 * 72),
      ),
    ).toThrow();
    expect(serializeWorldPlane(plane)).toEqual(before);
    const mask = new Uint8Array(128 * 72);
    mask[0] = 1;
    paintSurfaceRegions(plane, plan, mask);
    for (const layer of [
      "ground",
      "structure",
      "fixture",
      "elevation",
      "damage",
    ] as const) {
      expect(plane.layers[layer][0]).toBe(before[layer][0]);
    }
  });
});
