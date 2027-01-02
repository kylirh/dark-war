/**
 * Paint a planned surface onto a matching fixture plane, without gameplay RNG.
 * Forest: grass and weeds with spaced harvestable trees. City: asphalt and
 * sidewalk with salvage rubble and lights. Wasteland: dirt and weeds with
 * salvage rubble. Ridge: stone and dirt with rubble. Lake: deep water, shallow
 * shore. River: narrow river water as planned.
 * Water blocks traversal; land stays at elevation zero. Trees and rubble may
 * obstruct movement, but their spaced placements leave adjacent approach cells.
 * Water is the only terrain hazard here; protected cells can interrupt any
 * feature. Land boundaries blend by at most one cell, never replacing river.
 */
import { SurfaceRegionLabel, SurfaceRegionPlan } from "./surface-regions";
import { WorldPlane } from "./world-plane";
import { FixtureType, GroundType, StructureType } from "./world-semantics";

function hash(seed: number, x: number, y: number): number {
  let value =
    seed ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

/** Paint every unprotected cell; the mask has one entry per plane cell. */
export function paintSurfaceRegions(
  plane: WorldPlane,
  plan: SurfaceRegionPlan,
  protectedMask: ArrayLike<number>,
): void {
  if (
    plane.width !== plan.width ||
    plane.height !== plan.height ||
    protectedMask.length !== plane.width * plane.height
  ) {
    throw new RangeError("Surface plan, plane and protected mask must match");
  }
  const neighbors = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;
  for (let y = 0; y < plane.height; y++) {
    for (let x = 0; x < plane.width; x++) {
      if (protectedMask[x + y * plane.width]) continue;
      const region = plan.sample(x, y);
      const adjacent = neighbors.map(([dx, dy]) => plan.sample(x + dx, y + dy));
      const interior = adjacent.every((label) => label === region);
      const random = hash(plan.seed, x, y);
      let palette: SurfaceRegionLabel = region;
      if (
        region !== "river" &&
        region !== "lake" &&
        !interior &&
        random % 4 === 0
      ) {
        const other = adjacent.find(
          (label) => label !== region && label !== "river" && label !== "lake",
        );
        if (other) palette = other;
      }
      let ground: GroundType;
      let structure = StructureType.NONE;
      let fixture = FixtureType.NONE;
      const resource = interior && x % 4 === 1 && y % 4 === 1;
      switch (palette) {
        case "forest":
          ground = random % 4 === 0 ? GroundType.WEEDS : GroundType.GRASS;
          if (resource && random % 3 !== 0) structure = StructureType.TREE;
          break;
        case "city":
          ground =
            x % 8 < 2 || y % 8 < 2 ? GroundType.SIDEWALK : GroundType.ASPHALT;
          if (resource && random % 3 === 0) structure = StructureType.RUBBLE;
          else if (resource && random % 3 === 1) fixture = FixtureType.LIGHT;
          break;
        case "wasteland":
          ground = random % 5 === 0 ? GroundType.WEEDS : GroundType.DIRT;
          if (resource && random % 2 === 0) structure = StructureType.RUBBLE;
          break;
        case "ridge":
          ground = random % 5 === 0 ? GroundType.DIRT : GroundType.STONE;
          if (resource && random % 3 === 0) structure = StructureType.RUBBLE;
          break;
        case "lake":
          ground = interior ? GroundType.WATER_DEEP : GroundType.WATER_SHALLOW;
          break;
        case "river":
          ground = GroundType.WATER_RIVER;
          break;
      }
      plane.editCell(x, y, {
        ground,
        structure,
        fixture,
        elevation: 0,
        damage: 0,
      });
    }
  }
}
