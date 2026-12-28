/** Ground, growth and fittings for the park cave, Xennon mine and wasteland. */

const NORTH = 1;
const EAST = 2;
const SOUTH = 4;
const WEST = 8;

const CAVE = {
  floor: [77, 91, 96],
  light: [88, 103, 106],
  shade: [69, 82, 90],
};
const MOSS = {
  base: [66, 117, 104],
  light: [86, 143, 111],
  tip: [130, 178, 118],
  shade: [55, 99, 97],
};
const MINE = {
  floor: [92, 84, 111],
  light: [104, 96, 122],
  shade: [80, 73, 100],
  stone: [111, 104, 128],
  seam: [82, 82, 118],
};
const SAND = {
  base: [198, 146, 102],
  light: [214, 166, 116],
  shade: [180, 125, 93],
  crack: [161, 107, 88],
};

/** Several broad pebbled clusters, never evenly scattered grain. */
export function drawCaveGround(c, kind) {
  c.clear();
  c.rect(0, 0, 32, 32, CAVE.floor);
  if (kind === "pebbles") {
    for (const [x, y, w] of [
      [6, 9, 6],
      [13, 13, 4],
      [20, 22, 7],
    ]) {
      c.rect(x, y + 2, w, 2, CAVE.shade);
      c.rect(x, y, w, 2, [104, 118, 117]);
      c.rect(x + 1, y, w - 3, 1, [125, 137, 130]);
    }
    return;
  }
  // Flagstone laid by earlier campers.
  c.rect(1, 1, 30, 14, CAVE.light);
  c.rect(1, 17, 13, 14, CAVE.light);
  c.rect(16, 17, 15, 14, CAVE.light);
  c.rect(3, 2, 12, 1, [109, 122, 119]);
  c.rect(18, 18, 8, 1, [109, 122, 119]);
}

export function drawMoss(c, lush) {
  c.clear();
  c.rect(0, 0, 32, 32, MOSS.base);
  c.rect(4, 7, 11, 3, MOSS.light);
  c.rect(7, 5, 6, 2, MOSS.light);
  c.rect(18, 20, 10, 3, MOSS.shade);
  c.rect(21, 23, 8, 2, MOSS.shade);
  if (!lush) return;
  c.rect(17, 6, 9, 3, MOSS.light);
  c.rect(5, 21, 8, 3, MOSS.light);
  c.rect(8, 5, 3, 1, MOSS.tip);
  c.rect(19, 5, 4, 2, MOSS.tip);
  c.rect(6, 20, 4, 1, MOSS.tip);
}

/** A family of mushrooms that light the cave. */
export function drawGlowcaps(c) {
  const stem = [178, 206, 189];
  const cap = (x, y, w, h, base, light) => {
    c.rect(x + Math.floor(w / 2) - 1, y + h, 3, 27 - y - h, stem);
    c.rect(x + 1, y, w - 2, h, base);
    c.rect(x, y + 2, w, h - 2, base);
    c.rect(x + 2, y + 1, Math.max(2, w - 6), 2, light);
    c.rect(x + 1, y + h, w - 2, 1, [55, 128, 142]);
  };
  c.clear();
  c.rect(6, 26, 20, 3, [45, 70, 82, 130]);
  cap(5, 15, 9, 5, [68, 178, 172], [172, 240, 206]);
  cap(12, 8, 13, 7, [82, 203, 184], [202, 249, 214]);
  cap(21, 19, 7, 4, [162, 126, 204], [224, 192, 234]);
}

export function drawStalagmite(c) {
  c.clear();
  c.rect(5, 26, 23, 3, [43, 60, 76, 130]);
  const spire = (x, top, half, base) => {
    for (let y = top; y < base; y++) {
      const w = Math.max(1, Math.round(((y - top) / (base - top)) * half));
      c.rect(x - w, y, w, 1, [150, 158, 150]);
      c.rect(x, y, w, 1, [97, 111, 124]);
      if (w > 2) c.rect(x - w + 1, y, 1, 1, [184, 185, 164]);
    }
  };
  spire(20, 11, 7, 27);
  spire(11, 4, 7, 28);
  c.rect(5, 26, 6, 2, MOSS.light);
}

/** Crystals growing out of a cave wall. */
export function drawWallCrystal(c) {
  c.clear();
  for (const [x, y, w, h] of [
    [9, 16, 4, 10],
    [14, 12, 5, 14],
    [20, 18, 3, 8],
  ]) {
    c.rect(x, y + 1, w, h - 1, [126, 112, 194]);
    c.rect(x + 1, y, w - 2, 1, [203, 184, 235]);
    c.rect(x, y + 1, 2, h - 2, [180, 164, 224]);
    c.rect(x + w - 1, y + 3, 1, h - 3, [87, 86, 158]);
  }
}

export function drawMineGround(c, kind) {
  c.clear();
  c.rect(0, 0, 32, 32, MINE.floor);
  if (kind === "grit") {
    c.rect(5, 6, 10, 2, MINE.light);
    c.rect(8, 8, 9, 2, MINE.light);
    c.rect(18, 21, 9, 2, MINE.shade);
    c.rect(21, 23, 7, 2, MINE.shade);
  } else if (kind === "seam") {
    // Ore dust with a few larger flecks.
    c.rect(2, 11, 20, 5, MINE.seam);
    c.rect(9, 16, 21, 5, MINE.seam);
    c.rect(6, 12, 3, 2, [112, 192, 194]);
    c.rect(18, 17, 4, 2, [94, 165, 180]);
    c.rect(25, 18, 2, 1, [174, 230, 210]);
  } else if (kind === "stone") {
    c.rect(3, 4, 12, 9, MINE.stone);
    c.rect(18, 9, 10, 8, MINE.stone);
    c.rect(8, 19, 14, 9, MINE.stone);
    c.rect(4, 4, 8, 1, [136, 127, 146]);
    c.rect(19, 9, 6, 1, [136, 127, 146]);
    c.rect(9, 19, 9, 1, [136, 127, 146]);
    c.rect(8, 28, 14, 1, MINE.shade);
    c.rect(3, 13, 12, 1, MINE.shade);
  }
}

/** Ore rails. Mask bits mark cardinal neighbors that are also rail. */
export function drawMineRail(c, mask) {
  const tie = [128, 91, 85];
  const tieLight = [158, 114, 92];
  const steel = [166, 184, 190];
  const steelShade = [70, 72, 100];
  const vertical = mask & (NORTH | SOUTH);
  const horizontal = mask & (EAST | WEST) || !vertical;
  c.clear();
  const left = mask & WEST || !vertical ? 0 : 8;
  const right = mask & EAST || !vertical ? 32 : 24;
  const top = mask & NORTH ? 0 : 8;
  const bottom = mask & SOUTH ? 32 : 24;
  if (horizontal)
    for (let x = 2; x < 32; x += 8)
      if (x >= left && x + 4 <= right) {
        c.rect(x, 5, 4, 22, tie);
        c.rect(x, 5, 4, 1, tieLight);
      }
  if (vertical)
    for (let y = 2; y < 32; y += 8)
      if (y >= top && y + 4 <= bottom) {
        c.rect(5, y, 22, 4, tie);
        c.rect(5, y, 22, 1, tieLight);
      }
  if (horizontal)
    for (const y of [9, 21]) {
      c.rect(left, y, right - left, 2, steel);
      c.rect(left, y + 2, right - left, 1, steelShade);
    }
  if (vertical)
    for (const x of [9, 21]) {
      c.rect(x, top, 2, bottom - top, steel);
      c.rect(x + 2, top, 1, bottom - top, steelShade);
    }
}

export function drawOre(c) {
  c.clear();
  c.rect(4, 26, 25, 3, [43, 44, 76, 130]);
  c.ellipse(16, 20, 12, 8, [92, 86, 120]);
  c.ellipse(13, 17, 8, 6, [128, 119, 146]);
  c.rect(8, 13, 8, 2, [158, 146, 162]);
  for (const [x, y, w, h] of [
    [10, 17, 5, 4],
    [18, 13, 4, 5],
    [21, 21, 5, 3],
  ]) {
    c.rect(x, y, w, h, [64, 156, 172]);
    c.rect(x, y, w - 1, h - 2, [134, 219, 205]);
    c.rect(x + 1, y, 1, 1, [221, 247, 214]);
  }
}

/** Caged work lamp bolted to the rock. */
export function drawMineLamp(c) {
  c.clear();
  c.rect(13, 12, 6, 3, [78, 78, 108]);
  c.rect(10, 15, 12, 9, [172, 105, 74]);
  c.rect(11, 16, 10, 7, [250, 201, 112]);
  c.rect(13, 17, 6, 4, [255, 239, 182]);
  c.rect(15, 15, 1, 9, [172, 105, 74]);
}

/** Painted pit prop with a cross beam. */
export function drawMineBrace(c) {
  const wood = [184, 129, 86];
  const light = [220, 170, 108];
  const shade = [126, 85, 82];
  c.clear();
  c.rect(1, 12, 30, 4, wood);
  c.rect(1, 12, 30, 1, light);
  c.rect(1, 16, 30, 1, shade);
  for (const x of [4, 24]) {
    c.rect(x, 17, 4, 14, wood);
    c.rect(x, 17, 1, 14, light);
    c.rect(x + 3, 17, 1, 14, shade);
  }
  c.rect(13, 13, 6, 2, [88, 170, 164]);
}

/** Two-cell mine head: braced opening, warm lamp and a winding wheel. */
export function drawMineEntrance(c) {
  const wood = [184, 129, 86];
  const light = [224, 176, 114];
  const shade = [118, 80, 84];
  c.clear();
  c.ellipse(32, 45, 30, 18, [104, 96, 124]);
  c.ellipse(28, 40, 23, 15, [134, 125, 150]);
  c.rect(15, 28, 18, 2, [168, 155, 170]);
  c.rect(0, 58, 64, 6, [0, 0, 0, 0]);
  // Shaft.
  c.rect(18, 34, 28, 28, [58, 50, 88]);
  c.rect(21, 37, 22, 25, [38, 36, 70]);
  for (let step = 0; step < 4; step++)
    c.rect(22 + step, 58 - step * 5, 20 - step * 2, 2, [120, 112, 142]);
  // Frame.
  for (const x of [14, 45]) {
    c.rect(x, 31, 5, 32, wood);
    c.rect(x, 31, 1, 32, light);
    c.rect(x + 4, 31, 1, 32, shade);
  }
  c.rect(11, 28, 42, 5, wood);
  c.rect(11, 28, 42, 1, light);
  c.rect(11, 33, 42, 1, shade);
  // Winding wheel on its stand.
  c.rect(24, 16, 3, 12, shade);
  c.rect(37, 16, 3, 12, shade);
  c.disc(32, 13, 10, [72, 150, 156]);
  c.disc(32, 13, 7, [104, 96, 124]);
  c.rect(31, 4, 2, 18, [136, 206, 194]);
  c.rect(23, 12, 18, 2, [136, 206, 194]);
  c.disc(32, 13, 2, [238, 206, 134]);
  // Lamp under the lintel.
  c.rect(29, 33, 6, 5, [250, 201, 112]);
  c.rect(30, 34, 4, 2, [255, 239, 182]);
}

export function drawWasteGround(c, kind) {
  c.clear();
  c.rect(0, 0, 32, 32, SAND.base);
  if (kind === "plain") return;
  if (kind === "cracked") {
    c.line(3, 7, 11, 11, SAND.crack);
    c.line(11, 11, 14, 19, SAND.crack);
    c.line(14, 19, 25, 23, SAND.crack);
    c.line(11, 11, 20, 7, SAND.crack);
    c.rect(4, 8, 7, 1, SAND.light);
    c.rect(15, 21, 6, 1, SAND.light);
    return;
  }
  if (kind === "ripple") {
    c.rect(4, 8, 14, 2, SAND.light);
    c.rect(9, 10, 14, 1, SAND.shade);
    c.rect(12, 21, 14, 2, SAND.light);
    c.rect(6, 23, 14, 1, SAND.shade);
    return;
  }
  // Dry scrub in two or three tufts.
  const tufts =
    kind === "dense"
      ? [
          [5, 8],
          [17, 5],
          [11, 19],
          [22, 20],
        ]
      : [
          [7, 9],
          [19, 20],
        ];
  for (const [x, y] of tufts) {
    c.rect(x - 1, y + 5, 9, 2, SAND.shade);
    c.rect(x, y + 2, 7, 4, [150, 142, 86]);
    c.rect(x + 1, y, 2, 3, [186, 176, 100]);
    c.rect(x + 4, y + 1, 2, 2, [186, 176, 100]);
    c.rect(x + 3, y + 3, 1, 3, [116, 122, 84]);
  }
}

/** Sun-bleached asphalt, with a surviving lane mark on the cracked variant. */
export function drawWasteRoad(c, cracked) {
  c.clear();
  c.rect(0, 0, 32, 32, [139, 122, 122]);
  c.rect(4, 6, 12, 2, [150, 133, 129]);
  c.rect(17, 23, 11, 2, [127, 111, 116]);
  if (!cracked) return;
  c.line(2, 20, 10, 16, [104, 91, 105]);
  c.line(10, 16, 16, 21, [104, 91, 105]);
  c.line(16, 21, 28, 17, [104, 91, 105]);
  c.rect(20, 7, 8, 4, SAND.base);
  c.rect(22, 11, 4, 1, SAND.base);
}

export function drawBoulder(c) {
  c.clear();
  c.rect(4, 26, 25, 3, [121, 72, 82, 130]);
  c.ellipse(16, 19, 12, 9, [171, 101, 82]);
  c.ellipse(14, 16, 9, 7, [207, 137, 97]);
  c.rect(8, 11, 9, 2, [236, 180, 122]);
  c.rect(6, 19, 19, 1, [148, 84, 80]);
  c.rect(20, 23, 6, 3, [138, 146, 88]);
}

/** Barrel cactus with a coral bloom. */
export function drawDesertBloom(c) {
  c.clear();
  c.rect(7, 26, 18, 3, [121, 98, 82, 120]);
  c.ellipse(16, 20, 8, 8, [70, 140, 112]);
  c.ellipse(14, 18, 5, 6, [104, 172, 118]);
  for (const x of [12, 16, 20]) c.rect(x, 14, 1, 12, [52, 112, 104]);
  c.rect(12, 9, 8, 4, [240, 128, 106]);
  c.rect(14, 7, 4, 3, [250, 176, 134]);
  c.rect(15, 9, 2, 2, [252, 226, 150]);
}
