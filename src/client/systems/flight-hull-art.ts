/** Six original hull silhouettes with readable cockpits, plates, and exhausts. */
import { Graphics } from "pixi.js";
import {
  FLIGHT_HARDPOINTS,
  HULLS,
  HullId,
} from "../../engine/flight/flight-content";

const OUTLINES: Readonly<Record<HullId, number[]>> = {
  retrowflex: [
    -13, -11, -8, -11, 1, -13, 6, -11, 11, -5, 16, -4, 20, 0, 16, 4, 11, 5, 6,
    11, 1, 13, -8, 11, -13, 11, -12, 4, -16, 3, -16, -3, -12, -4,
  ],
  vezrik: [
    -16, -13, -4, -15, 8, -14, 15, -9, 5, -8, 0, -5, 11, -4, 17, 0, 11, 4, 0, 5,
    5, 8, 15, 9, 8, 14, -4, 15, -16, 13, -10, 7, -11, 4, -15, 2, -15, -2, -11,
    -4, -10, -7,
  ],
  dromvok: [
    -18, -9, -13, -15, -4, -17, 7, -16, 12, -12, 12, -7, 18, -4, 19, 4, 12, 7,
    12, 12, 7, 16, -4, 17, -13, 15, -18, 9,
  ],
  tarkoz: [
    -15, -8, -9, -10, -7, -15, 4, -15, 11, -12, 17, -10, 17, -6, 10, -5, 20, 0,
    10, 5, 17, 6, 17, 10, 11, 12, 4, 15, -7, 15, -9, 10, -15, 8,
  ],
  avarren: [
    -14, -6, -8, -11, -5, -12, 5, -10, 12, -7, 23, -1, 23, 1, 12, 7, 5, 10, -5,
    12, -8, 11, -14, 6,
  ],
  vyssaro: [
    -20, -14, -9, -14, -5, -11, 5, -13, 11, -10, 10, -6, 17, -4, 22, 0, 17, 4,
    10, 6, 11, 10, 5, 13, -5, 11, -9, 14, -20, 14, -17, 7, -8, 5, -13, 3, -13,
    -3, -8, -5, -17, -7,
  ],
};

const PANELS: Readonly<Record<HullId, number[]>> = {
  retrowflex: [-9, -11, 1, -12, 6, -10, 10, -5, -6, -5],
  vezrik: [-12, -12, -4, -14, 7, -13, 11, -10, 3, -10, -6, -8],
  dromvok: [-13, -12, -5, -15, 7, -14, 10, -10, 10, -7, -12, -7],
  tarkoz: [-6, -13, 3, -13, 11, -10, 15, -9, 7, -7, -8, -8],
  avarren: [-12, -6, -5, -11, 6, -9, 14, -5, 19, -2, 1, -3],
  vyssaro: [-17, -12, -9, -12, -4, -9, 5, -11, 10, -10, 8, -7, -3, -6, -14, -8],
};

export function drawHull(hullId: HullId): Graphics {
  const hull = HULLS[hullId];
  const panel = PANELS[hullId];
  const [engine, port] = FLIGHT_HARDPOINTS[hullId].engine;
  const art = new Graphics()
    .poly(OUTLINES[hullId])
    .fill(hull.color)
    .poly(panel)
    .fill(0xe3d6b9)
    .poly(panel.map((value, index) => (index % 2 ? -value : value)))
    .fill({ color: 0x283a62, alpha: 0.32 })
    .poly([-12, -3, 6, -4, 14, 0, 6, 4, -12, 3])
    .fill(hull.accent)
    .poly([-4, -2, 5, -3, 9, 0, 4, 3, -4, 2])
    .fill(0x21475f)
    .rect(2, -2, 4, 2)
    .fill(0x8fdfdd)
    .rect(engine - 2, -port - 2, 7, 4)
    .rect(engine - 2, port - 2, 7, 4)
    .fill(0x333f5d)
    .rect(engine - 2, -port - 1, 3, 2)
    .rect(engine - 2, port - 1, 3, 2)
    .fill(0xffcc86);
  if (hullId === "dromvok")
    art.rect(-11, -7, 7, 3).rect(-11, 4, 7, 3).fill(0x414e6c);
  if (hullId === "tarkoz")
    art.rect(8, -10, 8, 2).rect(8, 8, 8, 2).fill(0xf4bf85);
  if (hullId === "vezrik")
    art.rect(-5, -12, 9, 1).rect(-5, 11, 9, 1).fill(0xcfe59d);
  return art;
}
