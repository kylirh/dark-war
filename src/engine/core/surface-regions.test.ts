/** Verify toroidal connectivity, seed variation and RNG isolation. */
import { describe, it, expect } from "vitest";
import { RNG } from "../utils/rng";
import {
  planSurfaceRegions,
  SURFACE_REGION_LABELS,
  type SurfaceRegionLabel,
  type SurfaceRegionPlan,
} from "./surface-regions";

const SEEDS = [1, 56, 2026] as const;
const SIZES = [
  [128, 72],
  [256, 144],
] as const;

function collectLabels(plan: SurfaceRegionPlan): Set<SurfaceRegionLabel> {
  const labels = new Set<SurfaceRegionLabel>();
  for (let y = 0; y < plan.height; y++) {
    for (let x = 0; x < plan.width; x++) {
      labels.add(plan.sample(x, y));
    }
  }
  return labels;
}

function fingerprint(plan: SurfaceRegionPlan): string {
  const parts: string[] = [];
  for (let y = 0; y < plan.height; y++) {
    for (let x = 0; x < plan.width; x++) {
      parts.push(plan.sample(x, y));
    }
  }
  return parts.join(",");
}

function differingCells(a: SurfaceRegionPlan, b: SurfaceRegionPlan): number {
  let count = 0;
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (a.sample(x, y) !== b.sample(x, y)) count++;
    }
  }
  return count;
}

function riverCells(plan: SurfaceRegionPlan): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  for (let y = 0; y < plan.height; y++) {
    for (let x = 0; x < plan.width; x++) {
      if (plan.sample(x, y) === "river") cells.push([x, y]);
    }
  }
  return cells;
}

function componentSize(
  plan: SurfaceRegionPlan,
  start: readonly [number, number],
): number {
  const key = (x: number, y: number): number => x + y * plan.width;
  const visited = new Set<number>([key(start[0], start[1])]);
  const queue: Array<[number, number]> = [[start[0], start[1]]];

  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = (x + dx + plan.width) % plan.width;
      const ny = (y + dy + plan.height) % plan.height;
      const id = key(nx, ny);
      if (visited.has(id)) continue;
      if (plan.sample(nx, ny) !== plan.sample(...start)) continue;
      visited.add(id);
      queue.push([nx, ny]);
    }
  }

  return visited.size;
}

describe("planSurfaceRegions", () => {
  for (const [width, height] of SIZES) {
    for (const seed of SEEDS) {
      it(`places all six labels for seed ${seed} on ${width}x${height}`, () => {
        const plan = planSurfaceRegions(seed, width, height);
        const labels = collectLabels(plan);
        expect(plan.width).toBe(width);
        expect(plan.height).toBe(height);
        expect(plan.centers).toHaveLength(6);
        let covered = 0;
        for (const { x, y, label } of plan.centers) {
          expect(plan.sample(x, y)).toBe(label);
          covered += componentSize(plan, [x, y]);
        }
        expect(covered).toBe(width * height);
        expect([...labels].sort()).toEqual([...SURFACE_REGION_LABELS].sort());
      });

      it(`repeats seed ${seed} on ${width}x${height}`, () => {
        const a = planSurfaceRegions(seed, width, height);
        const b = planSurfaceRegions(seed, width, height);
        expect(fingerprint(a)).toBe(fingerprint(b));
        expect(a.centers).toEqual(b.centers);
      });

      it(`samples periodically across both seams for seed ${seed} on ${width}x${height}`, () => {
        const plan = planSurfaceRegions(seed, width, height);
        for (let y = 0; y < height; y++) {
          expect(plan.sample(-1, y)).toBe(plan.sample(width - 1, y));
          expect(plan.sample(width, y)).toBe(plan.sample(0, y));
        }
        for (let x = 0; x < width; x++) {
          expect(plan.sample(x, -1)).toBe(plan.sample(x, height - 1));
          expect(plan.sample(x, height)).toBe(plan.sample(x, 0));
        }
      });

      it(`keeps a connected seam-crossing river for seed ${seed} on ${width}x${height}`, () => {
        const plan = planSurfaceRegions(seed, width, height);
        const cells = riverCells(plan);
        expect(cells.length).toBeGreaterThan(width);
        expect(cells.length).toBeLessThan(width * 6);
        expect(cells.some(([x]) => x === 0)).toBe(true);
        expect(cells.some(([x]) => x === width - 1)).toBe(true);
        expect(componentSize(plan, cells[0])).toBe(cells.length);
      });
    }

    it(`varies meaningfully across seeds on ${width}x${height}`, () => {
      const plans = SEEDS.map((seed) =>
        planSurfaceRegions(seed, width, height),
      );
      const prints = plans.map(fingerprint);
      expect(new Set(prints).size).toBe(SEEDS.length);
      const area = width * height;
      expect(differingCells(plans[0], plans[1])).toBeGreaterThan(area * 0.2);
      expect(differingCells(plans[1], plans[2])).toBeGreaterThan(area * 0.2);
      expect(differingCells(plans[0], plans[2])).toBeGreaterThan(area * 0.2);
    });
  }

  it("does not consume the shared gameplay RNG", () => {
    RNG.reseed(99);
    const first = RNG.int(1000);
    const second = RNG.int(1000);
    RNG.reseed(99);
    expect(RNG.int(1000)).toBe(first);
    planSurfaceRegions(56, 128, 72);
    planSurfaceRegions(2026, 256, 144);
    expect(RNG.int(1000)).toBe(second);
  });
});
