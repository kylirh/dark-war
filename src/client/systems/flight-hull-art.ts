/** Six original hull silhouettes, each built from a household object. */
import { Graphics } from "pixi.js";
import {
  FLIGHT_HARDPOINTS,
  HULLS,
  HullId,
} from "../../engine/flight/flight-content";

const PLUM = 0x3b2255;
const CREAM = 0xffe9c2;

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

/** The household object each hull is built from, drawn over the plating. */
function drawTrim(art: Graphics, hullId: HullId, accent: number): void {
  switch (hullId) {
    case "retrowflex": // A clothes iron, steam holes and all.
      for (const x of [-7, -2, 3])
        art.rect(x, -9, 2, 2).rect(x, 7, 2, 2).fill(PLUM);
      break;
    case "vezrik": // A folded umbrella.
      art
        .rect(-12, -11, 20, 1)
        .rect(-12, 10, 20, 1)
        .rect(-9, -7, 12, 1)
        .rect(-9, 6, 12, 1)
        .fill(accent);
      break;
    case "dromvok": // A strapped steamer trunk.
      art
        .rect(-11, -15, 3, 30)
        .rect(5, -15, 3, 30)
        .fill(accent)
        .rect(-11, -8, 3, 2)
        .rect(-11, 6, 3, 2)
        .rect(5, -8, 3, 2)
        .rect(5, 6, 3, 2)
        .fill(CREAM);
      break;
    case "tarkoz": // A two-slot toaster with the toast up.
      art
        .rect(4, -11, 10, 4)
        .rect(4, 7, 10, 4)
        .fill(0xffc95c)
        .rect(5, -10, 8, 2)
        .rect(5, 8, 8, 2)
        .fill(0xb8693f);
      break;
    case "avarren": // A sealed airmail envelope.
      for (const x of [-10, -4, 2])
        art.rect(x, -9, 3, 2).rect(x, 7, 3, 2).fill(accent);
      break;
    case "vyssaro": // A creased paper plane.
      art
        .poly([-17, -12, 10, -5, 8, -3, -17, -11])
        .poly([-17, 12, 10, 5, 8, 3, -17, 11])
        .fill(CREAM);
      break;
  }
}

/** Flat plum copy of a hull, cast on the paper sky behind the ship. */
export function drawHullShadow(hullId: HullId): Graphics {
  return new Graphics().poly(OUTLINES[hullId]).fill(0x1a1030);
}

export function drawHull(hullId: HullId): Graphics {
  const hull = HULLS[hullId];
  const panel = PANELS[hullId];
  const [engine, port] = FLIGHT_HARDPOINTS[hullId].engine;
  const art = new Graphics()
    .poly(OUTLINES[hullId])
    .fill(hull.color)
    .poly(panel)
    .fill({ color: CREAM, alpha: 0.45 })
    .poly(panel.map((value, index) => (index % 2 ? -value : value)))
    .fill({ color: PLUM, alpha: 0.3 });
  drawTrim(art, hullId, hull.accent);
  return art
    .poly([-12, -3, 6, -4, 14, 0, 6, 4, -12, 3])
    .fill(CREAM)
    .poly([-4, -2, 5, -3, 9, 0, 4, 3, -4, 2])
    .fill(PLUM)
    .rect(1, -2, 4, 2)
    .fill(0x8fd0e8)
    .rect(engine - 2, -port - 2, 7, 4)
    .rect(engine - 2, port - 2, 7, 4)
    .fill(PLUM)
    .rect(engine - 2, -port - 1, 3, 2)
    .rect(engine - 2, port - 1, 3, 2)
    .fill(0xffc95c);
}
