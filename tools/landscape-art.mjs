/** Original 32-pixel terrain with shared edge colors and directional light. */

const MEADOW = [87, 143, 96];
const GRASS_SHADE = [74, 127, 88];
const GRASS_LIGHT = [104, 157, 99];
const OCHRE = [172, 137, 92];
const DIRT_SHADE = [156, 118, 86];
const DIRT_LIGHT = [189, 150, 102];
const PAVING = [158, 157, 137];
const PAVING_SHADOW = [139, 145, 129];
const PAVING_LIGHT = [170, 168, 143];
const ROAD = [83, 103, 113];
const ROAD_SHADE = [73, 93, 105];
const ROAD_LIGHT = [91, 111, 119];
const WATER = [43, 144, 153];
const WATER_DEEP = [32, 117, 139];

export function drawGround(c, material, variant = 0) {
  c.clear();
  switch (material) {
    case "grass":
    case "weeds":
      c.rect(0, 0, 32, 32, MEADOW);
      if (variant) {
        c.rect(5, 8, 9, 2, GRASS_LIGHT);
        c.rect(8, 10, 8, 2, GRASS_LIGHT);
        c.rect(20, 21, 8, 3, GRASS_SHADE);
        c.rect(16, 23, 8, 2, GRASS_SHADE);
        c.rect(7, 6, 2, 4, [125, 167, 102]);
        c.rect(10, 5, 2, 3, [125, 167, 102]);
        c.rect(22, 20, 3, 2, [113, 163, 107]);
        c.rect(24, 19, 4, 1, [113, 163, 107]);
      }
      if (variant === 2) {
        c.rect(6, 6, 3, 2, [249, 190, 156]);
        c.rect(10, 4, 2, 2, [235, 164, 175]);
        c.put(7, 6, [249, 227, 156]);
        c.rect(22, 20, 2, 2, [228, 196, 128]);
      }
      break;
    case "soil":
      c.rect(0, 0, 32, 32, OCHRE);
      c.rect(7, 8, 10, 2, DIRT_LIGHT);
      c.rect(4, 10, 6, 2, DIRT_LIGHT);
      c.rect(17, 21, 8, 2, DIRT_SHADE);
      c.rect(21, 19, 6, 2, DIRT_SHADE);
      if (variant) {
        c.rect(7, 25, 4, 2, DIRT_SHADE);
        c.rect(24, 7, 3, 1, DIRT_LIGHT);
      }
      break;
    case "paving":
      c.rect(0, 0, 32, 32, PAVING);
      c.rect(0, 0, 32, 1, PAVING_SHADOW);
      c.rect(0, 16, 32, 1, PAVING_SHADOW);
      c.rect(0, 0, 1, 16, PAVING_SHADOW);
      c.rect(16, 16, 1, 16, PAVING_SHADOW);
      c.rect(2, 1, 15, 1, PAVING_LIGHT);
      c.rect(18, 17, 12, 1, PAVING_LIGHT);
      if (variant) {
        c.line(10, 3, 14, 10, PAVING_SHADOW);
        c.line(14, 10, 22, 11, PAVING_SHADOW);
        c.rect(14, 10, 3, 2, GRASS_SHADE);
      }
      break;
    case "road":
      c.rect(0, 0, 32, 32, ROAD);
      c.rect(5, 10, 9, 1, ROAD_LIGHT);
      c.rect(17, 21, 6, 1, ROAD_SHADE);
      if (variant) {
        c.line(4, 16, 9, 18, ROAD_SHADE);
        c.line(9, 18, 15, 14, ROAD_SHADE);
        c.line(15, 14, 24, 15, ROAD_SHADE);
        c.rect(10, 17, 3, 2, [112, 127, 99]);
      }
      break;
    case "water":
    case "deepWater": {
      const deep = material === "deepWater";
      c.rect(0, 0, 32, 32, deep ? WATER_DEEP : WATER);
      if (variant) {
        c.rect(4, 9, 11, 1, [75, 171, 171]);
        c.rect(8, 10, 13, 1, [58, 158, 160]);
        c.rect(17, 23, 8, 1, [55, 154, 158]);
        c.rect(23, 22, 4, 1, [83, 180, 174]);
      }
      break;
    }
  }
}

export function drawTuft(c, wide) {
  c.clear();
  const shadow = [62, 113, 89];
  const leaf = [124, 166, 98];
  const light = [153, 182, 104];
  c.ellipse(15, 27, wide ? 8 : 5, 2, [43, 99, 79, 100]);
  c.line(15, 27, 11, 20, shadow);
  c.line(16, 27, 17, 18, leaf);
  c.line(17, 25, 20, 23, light);
  c.line(14, 24, 11, 20, leaf);
  if (wide) {
    c.line(12, 26, 8, 22, light);
    c.line(20, 27, 24, 20, leaf);
    c.line(20, 27, 25, 24, shadow);
  }
}

export function drawRoof(c, mask, facade) {
  const cap = [71, 112, 118];
  const trim = [115, 152, 144];
  const shadow = [53, 91, 106];
  c.clear();
  c.rect(0, 0, 32, 32, cap);
  // Accents are narrow and very low contrast on broad roof expanses.
  c.rect(0, 9, 32, 1, [67, 108, 114]);
  c.rect(0, 25, 32, 1, [67, 108, 114]);
  if (!(mask & 1)) {
    c.rect(0, 0, 32, 2, trim);
    c.rect(0, 2, 32, 2, [91, 135, 132]);
  }
  if (facade) {
    c.rect(0, 6, 32, 2, trim);
    c.rect(0, 8, 32, 3, shadow);
    c.rect(0, 11, 32, 18, [122, 134, 125]);
    c.rect(0, 13, 32, 1, [179, 163, 126]);
    c.rect(4, 16, 24, 10, [46, 81, 99]);
    c.rect(5, 17, 22, 6, [78, 132, 135]);
    c.rect(8, 18, 6, 4, [226, 187, 107]);
    c.rect(16, 17, 2, 9, [55, 91, 101]);
    c.rect(0, 29, 32, 3, shadow);
  }
  if (!(mask & 8)) c.rect(0, 3, 2, 29, trim);
  if (!(mask & 2)) c.rect(30, 3, 2, 29, shadow);
}

const SHORES = [
  [1, 4, 2],
  [4, 16, 8],
  [16, 64, 32],
  [64, 1, 128],
];
const EDGE_PROFILE = [
  3, 3, 3, 3, 3, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 3, 3, 3, 3,
  3, 3, 3, 3, 3, 3,
];

/** Paint stepped sand and a shaded lip from the same blob mask used in play. */
export function drawShore(c, mask) {
  c.clear();
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const distances = [y, 31 - x, 31 - y, x];
      const along = [x, y, x, y];
      let lip = -1;
      for (let side = 0; side < 4; side++) {
        const [edge, next, corner] = SHORES[side];
        const dist = distances[side];
        if (!(mask & edge))
          lip = Math.max(lip, EDGE_PROFILE[along[side]] - dist);
        if (mask & edge && mask & next && !(mask & corner)) {
          lip = Math.max(lip, 5 - dist - distances[(side + 1) % 4]);
        }
      }
      if (lip >= 3) c.put(x, y, [159, 153, 108]);
      else if (lip === 2) c.put(x, y, [194, 179, 123]);
      else if (lip === 1) c.put(x, y, [102, 179, 158]);
      else if (lip === 0) c.put(x, y, [70, 162, 153]);
    }
  }
}

/** Open boardwalk with edge-to-edge boards in the direction of travel. */
export function drawBoardwalk(c) {
  c.clear();
  c.rect(0, 3, 32, 26, [36, 106, 121, 130]);
  c.rect(0, 6, 32, 19, [117, 77, 65]);
  for (let x = 0; x < 32; x += 8) {
    c.rect(x, 7, 7, 17, [181, 128, 84]);
    c.rect(x, 7, 1, 17, [216, 157, 98]);
    c.rect(x + 2, 19, 4, 1, [169, 113, 81]);
    c.put(x + 3, 10, [119, 83, 68]);
  }
  c.rect(0, 5, 32, 2, [217, 170, 112]);
  c.rect(0, 24, 32, 2, [156, 101, 73]);
}

export function drawFence(c, mask) {
  c.clear();
  const shade = [111, 79, 71];
  const wood = [182, 134, 92];
  const light = [219, 172, 111];
  if (mask & 1) {
    c.rect(15, 15, 3, 24, shade);
    c.rect(15, 15, 1, 24, wood);
  }
  if (mask & 4) {
    c.rect(15, 39, 3, 8, shade);
    c.rect(15, 39, 1, 8, wood);
  }
  const left = mask & 8 ? 0 : 13;
  const right = mask & 2 ? 32 : 19;
  if (mask & 10) {
    for (const y of [39, 51]) {
      c.rect(left, y, right - left, 5, shade);
      c.rect(left, y, right - left, 2, wood);
    }
  }
  c.rect(13, 34, 6, 27, shade);
  c.rect(13, 34, 4, 24, wood);
  c.rect(13, 34, 6, 2, light);
  c.put(15, 43, [245, 201, 126]);
}

/** A softened, earth-and-grass edge for paths through parkland. */
export function drawParkPath(c, mask) {
  drawGround(c, "soil");
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const distances = [y, 31 - x, 31 - y, x];
      const along = [x, y, x, y];
      let verge = -1;
      for (let side = 0; side < 4; side++) {
        if (!(mask & (1 << side))) {
          verge = Math.max(verge, EDGE_PROFILE[along[side]] - distances[side]);
        }
      }
      if (verge >= 2) c.put(x, y, MEADOW);
      else if (verge >= 0) c.put(x, y, [141, 144, 97]);
    }
  }
}

/** Native roof details for vents, skylights, and patched panels. */
export function drawRoofDetail(c, variant) {
  c.clear();
  if (variant === 0) {
    c.rect(5, 10, 25, 15, [46, 85, 100]);
    c.rect(3, 7, 25, 15, [135, 162, 148]);
    c.rect(4, 8, 23, 13, [85, 151, 146]);
    c.rect(6, 9, 7, 2, [148, 186, 158]);
    c.rect(15, 8, 1, 13, [63, 119, 127]);
    c.rect(17, 16, 8, 2, [121, 175, 158]);
  } else {
    c.rect(10, 11, 17, 15, [46, 85, 100]);
    c.rect(8, 8, 17, 15, [98, 136, 135]);
    c.rect(9, 9, 15, 2, [136, 160, 148]);
    for (let y = 12; y <= 19; y += 3) c.rect(11, y, 11, 1, [61, 99, 112]);
  }
}

/** Terrace lip and shaded rock, with identical edge profiles across a run. */
export function drawTerrace(c, mask, tall) {
  c.clear();
  const top = [194, 154, 107];
  const rock = [154, 109, 91];
  const shade = [106, 80, 85];
  const depth = tall ? 12 : 7;
  if (mask & 1) {
    c.rect(0, 0, 32, 1, shade);
    c.rect(0, 1, 32, 2, top);
  }
  if (mask & 2) {
    c.rect(30, 0, 2, 32, shade);
    c.rect(29, 0, 1, 32, rock);
  }
  if (mask & 8) {
    c.rect(0, 0, 1, 32, shade);
    c.rect(1, 0, 2, 32, top);
  }
  if (mask & 4) {
    c.rect(0, 32 - depth, 32, depth, rock);
    c.rect(0, 32 - depth, 32, 2, top);
    c.rect(0, 30, 32, 2, shade);
    c.rect(6, 29, 9, 1, top);
    c.rect(21, 28, 7, 2, shade);
    if (tall) {
      c.rect(9, 24, 2, 5, shade);
      c.rect(23, 22, 3, 5, top);
    }
  }
}
