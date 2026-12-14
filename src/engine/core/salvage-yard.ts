/** Semantic salvage-yard layout. Each pair of scrap cells shares one wreck. */
import { WorldPlane } from "./world-plane";
import { FixtureType, GroundType, StructureType } from "./world-semantics";

export const WRECKS = [
  [36, 61],
  [36, 62],
  [36, 65],
  [39, 66],
  [43, 61],
  [44, 64],
  [44, 66],
] as const;
export function stampSalvageYard(plane: WorldPlane): void {
  for (let y = 59; y <= 68; y++) {
    for (let x = 35; x <= 46; x++) {
      const gate = y === 59 && x >= 39 && x <= 43;
      const edge = x === 35 || x === 46 || y === 59 || y === 68;
      plane.editCell(x, y, {
        ground: GroundType.DIRT,
        structure: edge && !gate ? StructureType.FENCE : StructureType.NONE,
        fixture: FixtureType.NONE,
      });
    }
  }
  for (const [x, y] of WRECKS) {
    for (const column of [x, x + 1])
      plane.editCell(column, y, { structure: StructureType.BUILDING });
  }
  for (const [x, y] of [
    [38, 60],
    [45, 62],
    [38, 65],
    [43, 67],
    [36, 64],
    [44, 60],
  ]) {
    plane.editCell(x, y, { structure: StructureType.RUBBLE });
  }
}
