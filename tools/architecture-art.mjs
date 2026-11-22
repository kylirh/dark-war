/** Native-grid artwork for connected wall caps, fascias, and door frames. */

const NORTH = 1;
const EAST = 2;
const SOUTH = 4;
const WEST = 8;
const CAP_TOP = 11;
const CAP_BOTTOM = CAP_TOP + 32;

const MATERIALS = {
  concrete: {
    cap: [45, 63, 79],
    bevel: [107, 144, 148],
    edge: [150, 174, 165],
    shade: [48, 68, 88],
    face: [78, 112, 123],
    inset: [70, 103, 117],
    base: [34, 55, 74],
    stripe: [113, 157, 150],
    patch: [184, 142, 96],
  },
  stone: {
    cap: [61, 70, 89],
    bevel: [145, 147, 143],
    edge: [182, 172, 146],
    shade: [73, 84, 107],
    face: [110, 118, 130],
    inset: [98, 104, 120],
    base: [53, 66, 90],
    stripe: [154, 148, 143],
    patch: [121, 150, 113],
  },
  wood: {
    cap: [113, 83, 76],
    bevel: [180, 136, 98],
    edge: [218, 173, 114],
    shade: [112, 75, 73],
    face: [161, 113, 81],
    inset: [151, 104, 79],
    base: [85, 61, 70],
    stripe: [204, 146, 96],
    patch: [104, 158, 139],
  },
};

/** Every cap occupies the same projected grid footprint. A face only appears along an exposed southern edge. */
export function drawConnectedWall(c, material, mask, damage = 0) {
  const p = MATERIALS[material];
  c.clear();
  c.rect(0, CAP_TOP, 32, 32, p.cap);
  if (!(mask & NORTH)) {
    c.rect(0, CAP_TOP, 32, 1, p.edge);
    c.rect(0, CAP_TOP + 1, 32, 2, p.bevel);
  }
  if (!(mask & WEST)) c.rect(0, CAP_TOP + 3, 2, 28, p.bevel);
  if (!(mask & EAST)) c.rect(30, CAP_TOP + 3, 2, 28, p.shade);
  if (!(mask & SOUTH)) {
    c.rect(0, CAP_BOTTOM - 2, 32, 2, p.bevel);
    c.rect(0, CAP_BOTTOM, 32, 1, p.edge);
    c.rect(0, CAP_BOTTOM + 1, 32, 1, p.shade);
    c.rect(0, CAP_BOTTOM + 2, 32, 19, p.face);
    c.rect(3, CAP_BOTTOM + 4, 25, 10, p.inset);
    c.rect(3, CAP_BOTTOM + 14, 25, 1, p.stripe);
    c.rect(0, 62, 32, 2, p.base);
    if (!(mask & EAST)) c.rect(30, CAP_BOTTOM + 1, 2, 18, p.shade);
    if (!(mask & WEST)) c.rect(0, CAP_BOTTOM + 1, 2, 18, p.stripe);
  }

  if (material === "stone" && !(mask & SOUTH)) {
    c.rect(0, CAP_BOTTOM + 3, 32, 17, p.face);
    c.rect(4, CAP_BOTTOM + 5, 11, 2, p.stripe);
    c.rect(7, CAP_BOTTOM + 7, 12, 2, p.stripe);
    c.rect(12, CAP_BOTTOM + 12, 11, 3, p.inset);
    c.rect(20, CAP_BOTTOM + 14, 8, 3, p.shade);
    c.rect(4, CAP_BOTTOM + 1, 7, 2, p.patch);
  }

  // Damage is painted into the material, clear of every shared edge.
  if (damage === 0) return;
  c.line(9, 29, 14, 34, p.shade);
  c.line(14, 34, 20, 34, p.shade);
  c.line(20, 34, 23, 38, p.base);
  c.rect(12, 35, 6, 1, p.bevel);
  if (damage === 1) return;
  c.line(14, 34, 11, 40, p.base);
  c.line(11, 40, 7, CAP_BOTTOM - 2, p.shade);
  c.line(19, 34, 22, 29, p.shade);
  c.rect(20, 38, 4, 2, p.patch);
  if (!(mask & SOUTH)) {
    c.rect(12, 54, 8, 5, p.base);
    c.rect(14, 55, 4, 2, p.patch);
  }
}

/** Fit the frame to the actual wall run and keep each adjoining seam intact. */
export function drawConnectedDoor(c, material, mask, state) {
  drawConnectedWall(c, material, mask);
  const p = MATERIALS[material];
  const acrossX = Number(Boolean(mask & EAST)) + Number(Boolean(mask & WEST));
  const acrossY = Number(Boolean(mask & NORTH)) + Number(Boolean(mask & SOUTH));
  const open = state === "open";
  const signal = state === "locked" ? [249, 154, 110] : [164, 228, 190];
  const door = [43, 116, 125];
  const doorLight = [65, 148, 145];
  const doorShade = [36, 81, 101];

  if (acrossY > acrossX) {
    const start = CAP_TOP + 7;
    const end = CAP_BOTTOM - 7;
    for (let y = start; y < end; y++) {
      for (let x = 0; x < 32; x++) c.erase(x, y);
    }
    c.rect(0, start - 2, 32, 2, p.edge);
    c.rect(0, end, 32, 2, p.bevel);
    c.rect(0, end + 2, 32, 2, p.shade);
    if (!open) {
      c.rect(12, start, 8, end - start, doorShade);
      c.rect(12, start, 5, end - start, door);
      c.rect(12, start + 1, 2, end - start - 2, doorLight);
      c.rect(14, start + 6, 3, 4, signal);
    }
    return;
  }

  const faceTop = CAP_BOTTOM - 2;
  const faceBottom = mask & SOUTH ? CAP_BOTTOM : 64;
  if (open) {
    for (let y = CAP_TOP + 4; y < faceBottom; y++) {
      for (let x = 6; x < 26; x++) c.erase(x, y);
    }
    c.rect(6, CAP_TOP + 3, 20, 1, p.edge);
    c.rect(6, CAP_TOP + 4, 2, faceBottom - CAP_TOP - 4, p.shade);
    c.rect(24, CAP_TOP + 4, 2, faceBottom - CAP_TOP - 4, p.bevel);
    c.rect(8, faceBottom - 2, 16, 2, p.base);
    c.rect(9, faceBottom - 2, 14, 1, p.bevel);
  } else {
    const height = faceBottom - faceTop;
    c.rect(5, faceTop, 22, height, p.shade);
    c.rect(6, faceTop, 20, 2, p.edge);
    if (height > 4) {
      c.rect(7, faceTop + 3, 8, height - 5, door);
      c.rect(16, faceTop + 3, 9, height - 5, door);
      c.rect(8, faceTop + 4, 5, 5, doorLight);
      c.rect(17, faceTop + 4, 7, 5, doorLight);
      c.rect(9, faceTop + 13, 4, 2, p.stripe);
      c.rect(18, faceTop + 13, 4, 2, signal);
    }
  }
  c.rect(26, faceTop - 5, 3, 4, p.base);
  c.rect(26, faceTop - 4, 2, 2, signal);
}

/** Low-contrast walkable flooring for the three facility palettes. */
export function drawFacilityFloor(c, variant) {
  const families = [
    [
      [49, 70, 81],
      [52, 75, 85],
      [46, 66, 79],
      [57, 78, 88],
    ],
    [
      [59, 65, 83],
      [63, 69, 87],
      [54, 60, 79],
      [68, 74, 91],
    ],
    [
      [53, 71, 74],
      [57, 76, 78],
      [49, 67, 71],
      [63, 81, 81],
    ],
  ];
  const [base, plate, groove, bevel] = families[variant];
  c.clear();
  c.rect(0, 0, 32, 32, base);
  c.rect(1, 1, 31, 31, plate);
  c.rect(1, 16, 31, 1, groove);
  c.rect(20, 1, 1, 15, groove);
  c.rect(8, 17, 1, 15, groove);
  c.rect(0, 0, 32, 1, groove);
  c.rect(0, 0, 1, 32, groove);
  c.rect(3, 2, 8, 1, bevel);
  c.rect(23, 17, 6, 1, bevel);
}

/** Recessed stairwell with a striped threshold and contrasting travel marker. */
export function drawFacilityStairs(c, down) {
  const lip = [114, 153, 151];
  const rim = [54, 87, 103];
  const shade = [28, 51, 68];
  const amber = [230, 176, 101];
  c.clear();
  c.rect(4, 3, 24, 26, rim);
  c.rect(5, 4, 22, 1, lip);
  c.rect(6, 6, 20, 20, shade);
  for (let step = 0; step < 5; step++) {
    const y = 7 + step * 4;
    const value = down ? 1 - step * 0.15 : 0.4 + step * 0.15;
    c.rect(
      8,
      y,
      16,
      2,
      lip.map((channel) => Math.round(channel * value)),
    );
    c.rect(6, y, 2, 2, rim);
    c.rect(24, y, 2, 2, rim);
  }
  const thresholdY = down ? 26 : 4;
  for (let x = 6; x < 26; x += 5) c.rect(x, thresholdY, 3, 2, amber);
}

/** Fixtures painted within the exposed face of the connected wall. */
export function drawWallFixture(c, lamp) {
  c.clear();
  const housing = [44, 69, 88];
  if (lamp) {
    c.rect(9, 16, 14, 8, housing);
    c.rect(10, 16, 12, 1, [132, 164, 155]);
    c.rect(11, 18, 10, 3, [225, 172, 103]);
    c.rect(12, 18, 8, 2, [250, 220, 148]);
    c.put(9, 21, [100, 138, 145]);
  } else {
    c.rect(11, 20, 11, 7, housing);
    c.rect(12, 21, 9, 1, [132, 161, 152]);
    c.rect(12, 23, 9, 1, [97, 130, 136]);
    c.rect(12, 25, 9, 1, [82, 113, 125]);
  }
}

/** Subtle cave and workshop flooring with textures distinct from the facility. */
export function drawInteriorFloor(c, stone) {
  c.clear();
  if (stone) {
    c.rect(0, 0, 32, 32, [77, 91, 96]);
    c.rect(4, 8, 12, 2, [81, 95, 99]);
    c.rect(7, 10, 12, 2, [81, 95, 99]);
    c.rect(19, 23, 8, 2, [74, 88, 94]);
    c.rect(21, 21, 6, 2, [74, 88, 94]);
  } else {
    c.rect(0, 0, 32, 32, [130, 106, 88]);
    c.rect(0, 0, 32, 1, [110, 85, 77]);
    c.rect(0, 16, 32, 1, [110, 85, 77]);
    c.rect(9, 1, 1, 15, [110, 85, 77]);
    c.rect(23, 17, 1, 15, [110, 85, 77]);
    c.rect(11, 3, 14, 1, [146, 120, 94]);
    c.rect(5, 19, 8, 1, [146, 120, 94]);
  }
}
