/**
 * Isolated seeded surface region planner.
 *
 * Builds a toroidal label plan from an explicit seed, width, and height.
 * Sampling wraps on both axes. This module writes no tiles, mutates no
 * game state, and never draws from the shared gameplay `RNG`.
 *
 * Land centers occupy the inner halves of separate jittered 3×2 cells.
 * The sixth cell supplies the river anchor's x coordinate. Its y follows
 * the meander between rows, clear of land seeds on both supported sizes.
 * A multi-source flood fill uses wrapped four-way distance around the
 * river. Equal distances favor the earlier label in SURFACE_REGION_LABELS.
 */
import { RandomNumberGenerator } from "../utils/rng";
import { wrapValue } from "../utils/wrap";

export const SURFACE_REGION_LABELS = [
  "forest",
  "city",
  "wasteland",
  "ridge",
  "lake",
  "river",
] as const;

export type SurfaceRegionLabel = (typeof SURFACE_REGION_LABELS)[number];

export interface SurfaceRegionCenter {
  readonly label: SurfaceRegionLabel;
  readonly x: number;
  readonly y: number;
}

export interface SurfaceRegionPlan {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly centers: readonly SurfaceRegionCenter[];
  sample(x: number, y: number): SurfaceRegionLabel;
}

const LATTICE_COLS = 3;
const LATTICE_ROWS = 2;
/** Domain salt so this planner never shares a stream with gameplay seeds. */
const REGION_RNG_SALT = 0x51f15e5d;

/**
 * Plan forest, city, wasteland, ridge, lake, and river labels for a torus.
 * Each cell is visited at most once. Sampling takes constant time.
 */
export function planSurfaceRegions(
  seed: number,
  width: number,
  height: number,
): SurfaceRegionPlan {
  if (!((width === 128 && height === 72) || (width === 256 && height === 144)))
    throw new RangeError("Expected a 128×72 or 256×144 surface.");
  const rng = new RandomNumberGenerator(mixRegionSeed(seed, width, height));
  const riverY = buildRiverCenterline(rng, width, height);
  const centers = placeCenters(rng, width, height).map((center) =>
    center.label === "river" ? { ...center, y: riverY[center.x] } : center,
  );
  const labels = new Array<SurfaceRegionLabel>(width * height);
  for (let x = 0; x < width; x++) {
    const a = riverY[x],
      b = riverY[(x + 1) % width];
    for (let y = Math.min(a, b); y <= Math.max(a, b); y++)
      labels[y * width + x] = "river";
  }
  const queue = new Uint32Array(width * height);
  let end = 0;
  function claim(cell: number, label: SurfaceRegionLabel): void {
    if (labels[cell] !== undefined) return;
    labels[cell] = label;
    queue[end++] = cell;
  }
  for (const label of SURFACE_REGION_LABELS) {
    if (label === "river") continue;
    const center = centers.find((c) => c.label === label)!;
    claim(center.y * width + center.x, label);
  }
  for (let i = 0; i < end; i++) {
    const cell = queue[i],
      x = cell % width,
      row = cell - x,
      label = labels[cell];
    claim(row + wrapValue(x - 1, width), label);
    claim(row + wrapValue(x + 1, width), label);
    claim(wrapValue(cell - width, labels.length), label);
    claim(wrapValue(cell + width, labels.length), label);
  }
  return {
    seed,
    width,
    height,
    centers,
    sample(x: number, y: number): SurfaceRegionLabel {
      return labels[
        wrapValue(Math.floor(y), height) * width +
          wrapValue(Math.floor(x), width)
      ];
    },
  };
}

function mixRegionSeed(seed: number, width: number, height: number): number {
  return (
    (seed ^
      REGION_RNG_SALT ^
      Math.imul(width, 0x9e3779b1) ^
      Math.imul(height, 0x85ebca6b)) >>>
    0
  );
}

function placeCenters(
  rng: RandomNumberGenerator,
  width: number,
  height: number,
): SurfaceRegionCenter[] {
  const labels = shuffleLabels(rng);
  const cellW = width / LATTICE_COLS;
  const cellH = height / LATTICE_ROWS;
  const centers: SurfaceRegionCenter[] = [];

  for (let row = 0; row < LATTICE_ROWS; row++) {
    for (let col = 0; col < LATTICE_COLS; col++) {
      const x = Math.floor(
        col * cellW + cellW * 0.25 + rng.float() * cellW * 0.5,
      );
      const y = Math.floor(
        row * cellH + cellH * 0.25 + rng.float() * cellH * 0.5,
      );
      centers.push({
        label: labels[row * LATTICE_COLS + col],
        x,
        y,
      });
    }
  }

  return centers;
}

function shuffleLabels(rng: RandomNumberGenerator): SurfaceRegionLabel[] {
  const labels = [...SURFACE_REGION_LABELS];
  for (let i = labels.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const swap = labels[i];
    labels[i] = labels[j];
    labels[j] = swap;
  }
  return labels;
}

function buildRiverCenterline(
  rng: RandomNumberGenerator,
  width: number,
  height: number,
): Int16Array {
  const amplitude = Math.max(3, Math.floor(height / 16));
  const amplitude2 = Math.max(1, Math.floor(amplitude / 2));
  const baseY = height / 2;
  const freq = 2 + rng.int(2);
  const phase = rng.float() * Math.PI * 2;
  const phase2 = rng.float() * Math.PI * 2;
  const riverY = new Int16Array(width);

  for (let x = 0; x < width; x++) {
    const t = (Math.PI * 2 * x) / width;
    const y =
      baseY +
      amplitude * Math.sin(t * freq + phase) +
      amplitude2 * Math.sin(t * freq * 2 + phase2);
    riverY[x] = Math.round(y);
  }

  return riverY;
}
