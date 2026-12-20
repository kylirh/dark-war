/** Semantic construction catalog. Compile every allowed pose once at load time. */
import manifest from "../../generated/building-masks.json";
import { ItemType } from "../types";
import { wrapValue } from "../utils/wrap";

export interface BuildingPlacement {
  id: string;
  blueprint: string;
  rotation: number;
  x: number;
  y: number;
  version: number;
}

export interface Blueprint {
  key: string;
  name: string;
  material: ItemType;
  count: number;
  rotations: readonly number[];
}

export const MASK_VERSION = manifest.version;
export const BLUEPRINTS: readonly Blueprint[] = [
  {
    key: "shed",
    name: "Crafting shed",
    material: ItemType.TREE_ITEM,
    count: 2,
    rotations: [0, 1, 2, 3, 4, 5, 6, 7],
  },
  {
    key: "tower",
    name: "Sunrise tower",
    material: ItemType.BUILDING_BLOCK,
    count: 6,
    rotations: [0],
  },
  {
    key: "cedar",
    name: "Cloud cedar",
    material: ItemType.TREE_ITEM,
    count: 1,
    rotations: [0],
  },
];

interface Offset {
  x: number;
  y: number;
  solid: boolean;
  bench: boolean;
}
const poses = new Map<string, Offset[]>();
for (const { key, rotations } of BLUEPRINTS) {
  const mask = manifest.masks.find((m) => m.key === key);
  if (!mask) throw new Error("Missing building mask: " + key);
  for (const rotation of rotations) {
    const offsets = mask.offsets.map(([dx, dy, role]) => {
      let x = Number(dx),
        y = Number(dy);
      if (rotation >= 4) x = -x;
      for (let turn = 0; turn < rotation % 4; turn++) [x, y] = [-y, x];
      return { x, y, solid: role !== "approach", bench: role === "bench" };
    });
    poses.set(key + rotation, offsets);
  }
}

/** Return the transformed footprint, including the reserved approach. */
export function buildingOffsets(
  key: string,
  rotation: number,
): readonly Offset[] {
  const result = poses.get(key + rotation);
  if (!result)
    throw new Error("Unsupported building pose: " + key + " " + rotation);
  return result;
}

/** Dimensions in ground tiles, independent of the height of the artwork. */
export function buildingSize(
  key: string,
  rotation: number,
): { width: number; height: number } {
  const offsets = buildingOffsets(key, rotation);
  const xs = offsets.map((c) => c.x),
    ys = offsets.map((c) => c.y);
  return {
    width: Math.max(...xs) - Math.min(...xs) + 1,
    height: Math.max(...ys) - Math.min(...ys) + 1,
  };
}

/** Resolve authored offsets on the wrapped surface. */
export function buildingCells(
  placement: Pick<BuildingPlacement, "blueprint" | "rotation" | "x" | "y">,
  width: number,
  height: number,
): Offset[] {
  return buildingOffsets(placement.blueprint, placement.rotation).map(
    (cell) => ({
      ...cell,
      x: wrapValue(placement.x + cell.x, width),
      y: wrapValue(placement.y + cell.y, height),
    }),
  );
}
