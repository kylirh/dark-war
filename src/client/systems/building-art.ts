/** Grounded visual bounds for the native panels in construction.png. */
import { BLUEPRINTS, buildingOffsets } from "../../engine/content/buildings";
import type {
  BuildingArtLayout,
  BuildingArtPanel,
} from "./building-render-index";

const layouts = new Map<string, BuildingArtLayout>();
for (const { key, rotations } of BLUEPRINTS) {
  for (const rotation of rotations) {
    const solid = buildingOffsets(key, rotation).filter((c) => c.solid);
    const xs = solid.map((c) => c.x);
    const center = (Math.min(...xs) + Math.max(...xs) + 1) * 16;
    const bottom = (Math.max(...solid.map((c) => c.y)) + 1) * 32;
    const panels: BuildingArtPanel[] = [];
    let height = 0;
    const strip = (x: number, y: number, w: number, h: number): void => {
      panels.push({ x, y, w, h, top: height });
      height += h;
    };
    switch (key) {
      case "shed":
        strip(
          (rotation % 4) * 112,
          rotation >= 4 ? 144 : 0,
          rotation % 2 ? 80 : 112,
          rotation % 2 ? 144 : 112,
        );
        break;
      case "cedar":
        strip(128, 288, 160, 224);
        break;
      case "tower":
        strip(0, 288, 112, 96);
        for (let floor = 0; floor < 20; floor++) strip(0, 384, 112, 64);
        strip(0, 448, 112, 64);
        break;
      default:
        throw new Error("Missing artwork: " + key);
    }
    const width = panels[0].w;
    layouts.set(key + rotation, {
      width,
      height,
      panels,
      left: center - width / 2,
      bottom,
    });
  }
}

/** Return precomputed panel positions. No texture data lives in saves. */
export function buildingArt(
  blueprint: string,
  rotation: number,
): BuildingArtLayout {
  const layout = layouts.get(blueprint + rotation);
  if (!layout)
    throw new Error("Unknown artwork: " + blueprint + " " + rotation);
  return layout;
}
