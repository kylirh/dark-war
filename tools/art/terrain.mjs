/**
 * Ground, edges, walls and doors. Broad grounds are painted as one seamless
 * patch several tiles wide, so color pools cross tile borders. Edges are
 * separate transparent rims, cut from a smoothed copy of the neighborhood.
 */
import { blob, c, flat, h, INK, pts, random, range, S, WHITE } from "./kit.mjs";

const T = 32;
const [NORTH, EAST, SOUTH, WEST] = [1, 2, 4, 8];
const LIP = h("c9647c");

const smooth = (t) => t * t * (3 - 2 * t);

/** Value noise that wraps at w × height pixels. Returns 0 to 1. */
function torusNoise(w, height, cell, seed) {
  const next = random(seed);
  const cols = w / cell;
  const rows = height / cell;
  const grid = range(cols * rows).map(next);
  return (x, y) => {
    const gx = x / cell;
    const gy = y / cell;
    const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
    const [fx, fy] = [smooth(gx - ix), smooth(gy - iy)];
    const at = (a, b) =>
      grid[(((b % rows) + rows) % rows) * cols + (((a % cols) + cols) % cols)];
    const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
    const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return top * (1 - fy) + low * fy;
  };
}

/** Large soft pools of a ramp's three tones, seamless on all sides. */
function patch(columns, rows, name, seed, { light = 0.6, dark = 0.36 } = {}) {
  const s = new S(columns * T, rows * T);
  const broad = torusNoise(s.w, s.h, 64, seed);
  const middle = torusNoise(s.w, s.h, 32, seed + 1);
  const fine = torusNoise(s.w, s.h, 8, seed + 2);
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const v =
        broad(x, y) * 0.62 + middle(x, y) * 0.33 + (fine(x, y) - 0.5) * 0.09;
      s.put(x, y, c(name, v > light ? 0 : v < dark ? 2 : 1));
    }
  return s;
}

/** Scatter small stamps, wrapping them over the patch edges. */
function scatter(s, count, seed, stamps, key) {
  const next = random(seed);
  for (let i = 0; i < count; i++) {
    const rows = stamps[Math.floor(next() * stamps.length)];
    const [x, y] = [Math.floor(next() * s.w), Math.floor(next() * s.h)];
    const colors = typeof key === "function" ? key(next) : key;
    rows.forEach((row, j) =>
      [...row].forEach((letter, k) => {
        if (colors[letter]) s.put((x + k) % s.w, (y + j) % s.h, colors[letter]);
      }),
    );
  }
  return s;
}

const TUFTS = [
  ["...a....a..", ".a.b.a.ab..", ".ba.bb.b.a.", "..bbbbbbb..", "...ccccc..."],
  ["a...a....", ".b.ab.a..", ".bbbbb...", "..ccc...."],
  ["a..b..a", "ab.b.ab", ".bbbbb.", "..ccc.."],
  ["..a...", ".ab.b.", "a.bbb.", ".ccc.."],
  ["a...a", ".b.b.", ".ccc."],
];
const TUFT_COLORS = { a: h("ffb9a6"), b: h("c9647c"), c: h("a84c70") };
const CRUMBS = [
  [".aa..", "abbb.", ".ccc."],
  ["aab", ".cc"],
  ["aaaa.", ".cccc"],
];
const CRACKS = [
  ["a...", ".aaa", "...a"],
  ["aa..a", "..aa."],
];
const WAVES = [
  ["..aaaaaaa...", "aa.......aaa"],
  [".aaaa..", "a....aa"],
];

/** One flower, tinted by `petal`. */
const flowerKey = (petal, heart) => ({ a: petal, b: heart, d: c("leaf") });
const FLOWER = [".aa.", "abba", "abba", ".aa.", ".dd."];

function flowerDrifts(s, drifts, seed) {
  const next = random(seed);
  const palette = [
    [WHITE, c("gold")],
    [c("gold", 0), c("coral")],
    [c("violet"), c("gold", 0)],
    [c("paper"), c("gold")],
  ];
  const spread = () => (next() + next() + next()) / 1.5 - 1;
  for (let i = 0; i < drifts; i++) {
    const [cx, cy] = [next() * s.w, next() * s.h];
    const [petal, heart] = palette[Math.floor(next() * palette.length)];
    const key = flowerKey(petal, heart);
    for (let n = 0; n < 6; n++) {
      const x = Math.floor(cx + spread() * 34 + s.w);
      const y = Math.floor(cy + spread() * 16 + s.h);
      FLOWER.forEach((row, j) =>
        [...row].forEach((letter, k) => {
          if (key[letter]) s.put((x + k) % s.w, (y + j) % s.h, key[letter]);
        }),
      );
    }
  }
  return s;
}

/** Seamless grounds: name to surface. Sizes in tiles are in sprites.ts. */
export const PATCHES = {
  meadow: flowerDrifts(
    scatter(patch(8, 8, "meadow", 11), 30, 12, TUFTS, TUFT_COLORS),
    7,
    13,
  ),
  sand: scatter(patch(8, 8, "sand", 21), 34, 22, CRUMBS, {
    a: h("fff3d6"),
    b: h("eabf8e"),
    c: h("d9a684"),
  }),
  road: scatter(
    patch(8, 8, "road", 31, { light: 0.64, dark: 0.3 }),
    9,
    32,
    CRACKS,
    { a: h("43335f") },
  ),
  shallow: scatter(patch(4, 4, "shallow", 41), 4, 42, WAVES, {
    a: h("9be8de"),
  }),
  deep: scatter(patch(4, 4, "deep", 51), 2, 52, WAVES, { a: h("63bccb") }),
  cave: scatter(patch(8, 8, "cave", 61), 21, 62, CRUMBS, {
    a: h("5f9fb4"),
    b: h("4a8aa4"),
    c: h("23506f"),
  }),
  moss: scatter(patch(4, 4, "moss", 71), 11, 72, TUFTS, {
    a: h("b5ecc0"),
    b: h("35908a"),
    c: h("2a7480"),
  }),
  mine: scatter(patch(8, 8, "mine", 81), 21, 82, CRUMBS, {
    a: h("c6b2d2"),
    b: h("b39cc4"),
    c: h("6b548a"),
  }),
  waste: scatter(patch(8, 8, "waste", 91), 21, 92, [...CRUMBS, ...CRACKS], {
    a: h("ffe3b8"),
    b: h("e59768"),
    c: h("d98560"),
  }),
};

// ---------- edges ----------

const BLOB = [
  [0, -1, 1],
  [1, -1, 2],
  [1, 0, 4],
  [1, 1, 8],
  [0, 1, 16],
  [-1, 1, 32],
  [-1, 0, 64],
  [-1, -1, 128],
];

/** The 47 neighbor masks whose corners touch two filled sides, ascending. */
export const BLOB_MASKS = range(256).filter((mask) =>
  [
    [2, 1, 4],
    [8, 4, 16],
    [32, 16, 64],
    [128, 64, 1],
  ].every(([corner, a, b]) => !(mask & corner) || (mask & a && mask & b)),
);

const wobble = torusNoise(T, T, 8, 5);

/**
 * How deep each pixel of the middle tile sits inside its own kind, 0 to 1,
 * with a one-tile margin. About 0.5 on a straight border.
 */
function depthField(mask) {
  const size = T * 3;
  const field = new Float32Array(size * size);
  const same = (x, y) => {
    const tx = Math.floor(x / T) - 1;
    const ty = Math.floor(y / T) - 1;
    if (tx === 0 && ty === 0) return 1;
    const near = BLOB.find(([dx, dy]) => dx === tx && dy === ty);
    return near && mask & near[2] ? 1 : 0;
  };
  for (let i = 0; i < field.length; i++)
    field[i] = same(i % size, Math.floor(i / size));
  // Three box blurs make a close match for a round one.
  const r = 5;
  for (let pass = 0; pass < 3; pass++)
    for (const step of [1, size]) {
      const from = field.slice();
      for (let i = 0; i < field.length; i++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const j = i + k * step;
          const sameRow =
            step !== 1 || Math.floor(j / size) === Math.floor(i / size);
          sum += j >= 0 && j < from.length && sameRow ? from[j] : from[i];
        }
        field[i] = sum / (2 * r + 1);
      }
    }
  const even = (x, y) => field[(y + T) * size + x + T];
  const depth = (x, y) => even(x, y) + (wobble(x + T, y + T) - 0.5) * 0.17;
  return Object.assign(depth, { even });
}

/** Meadow growing over the border of a path. */
function pathRim(mask) {
  const s = new S(T, T);
  const depth = depthField(mask);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const d = depth(x, y);
      if (d < 0.6) s.put(x, y, c("meadow"));
      else if (d < 0.685) s.put(x, y, LIP);
      else if (depth(x - 2, y - 4) < 0.685) s.put(x, y, h("eabf8e"));
    }
  return s;
}

/** Meadow, a sandy bank and a shaded drop into the water. */
function shoreRim(mask) {
  const s = new S(T, T);
  const depth = depthField(mask);
  const wet = (x, y) => depth(x, y) >= 0.8;
  const inside = (x, y) => x >= -T && y >= -T;
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const d = depth(x, y);
      if (d < 0.57) s.put(x, y, c("meadow"));
      else if (d < 0.63) s.put(x, y, LIP);
      else if (d < 0.8) s.put(x, y, d < 0.67 ? c("cream", 0) : c("sand"));
      else {
        const drop = range(1, 9).find(
          (k) => inside(x, y - k) && !wet(x, y - k),
        );
        if (drop !== undefined)
          s.put(
            x,
            y,
            drop < 3
              ? LIP
              : drop < 7
                ? h("a5567c")
                : drop < 8
                  ? WHITE
                  : h("8fe4dc"),
          );
        else if (
          d > 0.9 &&
          d < 0.925 &&
          depth.even(x, y) < 0.95 &&
          (x * 3 + y * 5) % 23 < 15
        )
          s.put(x, y, h("a8ecdf"));
      }
    }
  return s;
}

/** Shallow water stepping down into deep. */
function deepRim(mask) {
  const s = new S(T, T);
  const depth = depthField(mask);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const d = depth(x, y);
      if (d < 0.66) s.put(x, y, c("shallow"));
      else if (d < 0.8) s.put(x, y, h("3aaebd"));
    }
  return s;
}

export const DEEP_RIMS = BLOB_MASKS.map(deepRim);
export const PATH_RIMS = BLOB_MASKS.map(pathRim);
export const SHORE_RIMS = BLOB_MASKS.map(shoreRim);

/** Meadow terrace: a lit lip, then a rose cliff on the lower side. */
export function terrace(mask, tall) {
  const s = new S(T, T);
  const drop = tall ? 14 : 8;
  if (mask & SOUTH) {
    s.rect(0, T - drop, 31, 31, h("a5567c"));
    s.rect(0, T - drop, 31, T - drop + 1, c("meadow", 0));
    s.rect(0, T - drop + 2, 31, T - drop + 3, LIP);
    s.rect(0, 30, 31, 31, c("plum", 2));
    for (const [x, w] of [
      [4, 5],
      [15, 3],
      [23, 6],
    ])
      s.rect(x, T - Math.floor(drop / 2), x + w, 29, h("8d4470"));
  }
  if (mask & NORTH) s.rect(0, 0, 31, 1, c("meadow", 0));
  if (mask & WEST) s.rect(0, 0, 1, 31, c("meadow", 0));
  if (mask & EAST) {
    s.rect(28, 0, 29, 31, LIP);
    s.rect(30, 0, 31, 31, h("8d4470"));
  }
  return s;
}

// ---------- walls ----------

const CAP_TOP = 11;
const FACE_TOP = CAP_TOP + T;
const WALL_BOTTOM = 63;

/** cap: [flat top, inner edge, bright edge]; face paints a 32 × 21 strip. */
const WALLS = {
  // Cheerful office wallpaper over a mint dado.
  concrete: {
    cap: ["3b2a5c", "5a4488", "8f7ac0"],
    door: "coral",
    frame: "cream",
    face(s, y) {
      s.rect(0, y, 31, y + 20, h("ffdcb0"));
      for (let x = 4; x < T; x += 8) s.rect(x, y, x + 3, y + 12, h("f9cfa2"));
      s.rect(0, y + 13, 31, y + 13, c("mint", 0));
      s.rect(0, y + 14, 31, y + 18, c("mint"));
      s.rect(0, y + 19, 31, y + 20, c("mint", 2));
    },
  },
  // Painted boards from four different sheds.
  wood: {
    cap: ["8a4650", "a95f55", "e8a06a"],
    door: "teal",
    frame: "cream",
    face(s, y) {
      const boards = ["cream", "cream", "pink", "cream", "mint", "cream"];
      boards.forEach((name, i) => {
        const x = Math.round((i * T) / 6);
        const end = Math.round(((i + 1) * T) / 6) - 1;
        s.rect(x, y, end, y + 20, c(name));
        s.rect(x, y, x, y + 20, c(name, 0));
        s.rect(end, y, end, y + 20, c(name, 2));
      });
      s.rect(0, y + 4, 31, y + 5, c("wood"));
      s.rect(0, y + 18, 31, y + 20, c("wood", 2));
    },
  },
  // Violet cave rock with moss hanging over the lip.
  stone: {
    cap: ["27346a", "3a4a8c", "6f7cc8"],
    door: "wood",
    frame: "brass",
    face(s, y) {
      s.rect(0, y, 31, y + 20, c("violet"));
      s.poly(
        [
          [0, y + 20],
          [0, y + 9],
          [7, y + 4],
          [13, y + 20],
        ],
        flat(h("6a4db4")),
      );
      s.poly(
        [
          [7, y + 4],
          [13, y + 20],
          [20, y + 20],
          [14, y + 7],
        ],
        flat(h("5a3fa0")),
      );
      s.poly(
        [
          [17, y + 20],
          [22, y + 6],
          [29, y + 12],
          [31, y + 20],
        ],
        flat(h("9378dc")),
      );
      s.poly(
        [
          [22, y + 6],
          [26, y + 3],
          [31, y + 9],
          [29, y + 12],
        ],
        flat(c("violet", 0)),
      );
      s.rect(0, y + 19, 31, y + 20, c("violet", 2));
      for (const [x, w, d] of [
        [0, 5, 3],
        [9, 7, 5],
        [19, 4, 2],
        [26, 5, 4],
      ]) {
        s.rect(x, y, x + w, y + d, c("moss"));
        s.rect(x, y, x + w, y, c("moss", 0));
        s.rect(x + 1, y + d + 1, x + w - 1, y + d + 1, c("moss", 2));
      }
    },
  },
  // Cut lilac rock with a brass seam.
  regolith: {
    cap: ["453668", "5f4d88", "a893c8"],
    door: "coral",
    frame: "wood",
    face(s, y) {
      s.rect(0, y, 31, y + 20, h("a893c8"));
      s.rect(0, y, 31, y + 3, h("bda8d8"));
      s.line(
        [
          [0, y + 9],
          [9, y + 6],
          [18, y + 11],
          [31, y + 9],
        ],
        flat(c("brass")),
        3,
      );
      s.line(
        [
          [0, y + 8],
          [9, y + 5],
          [18, y + 10],
          [31, y + 8],
        ],
        flat(c("gold", 0)),
        1,
      );
      s.rect(0, y + 15, 31, y + 20, h("8a74b0"));
      s.rect(5, y + 15, 13, y + 16, h("bda8d8"));
      s.rect(21, y + 13, 27, y + 14, h("bda8d8"));
      s.rect(0, y + 19, 31, y + 20, c("lilac", 2));
    },
  },
  // Striped mesa.
  sandstone: {
    cap: ["f08a62", "ffad80", "ffd9a8"],
    door: "teal",
    frame: "cream",
    face(s, y) {
      const bands = [
        ["ffad80", 3],
        ["ee5f50", 4],
        ["ffc08c", 2],
        ["e0524f", 5],
        ["f78a62", 3],
        ["b8435a", 4],
      ];
      let top = y;
      for (const [color, rows] of bands) {
        s.rect(0, top, 31, top + rows - 1, h(color));
        top += rows;
      }
      s.rect(7, y + 3, 8, y + 8, h("c9485a"));
      s.rect(24, y + 9, 25, y + 15, h("a93a55"));
      s.rect(14, y + 14, 20, y + 14, h("ffc08c"));
    },
  },
  // Old window frames glazed with whatever fitted.
  greenhouse: {
    cap: ["2f7f86", "52a8a2", "c9f0dc"],
    door: "mint",
    frame: "paper",
    face(s, y) {
      s.rect(0, y, 31, y + 20, c("paper"));
      s.rect(0, y + 19, 31, y + 20, c("mint", 2));
      for (const [x, glass] of [
        [2, "glass"],
        [18, "sky"],
      ]) {
        s.rect(x, y + 3, x + 11, y + 15, c(glass));
        s.poly(
          [
            [x, y + 11],
            [x + 7, y + 3],
            [x + 10, y + 3],
            [x, y + 14],
          ],
          flat(c(glass, 0)),
        );
        s.ell(x - 1, y + 10, x + 5, y + 16, "leaf", { lo: 2 });
        s.ell(x + 5, y + 8, x + 12, y + 16, "leaf", { lo: 2 });
        s.px(
          [
            [x + 3, y + 9],
            [x + 4, y + 9],
            [x + 9, y + 7],
          ],
          c("coral"),
        );
        s.rect(x, y + 16, x + 11, y + 18, c("paper"));
        s.rect(x, y + 3, x + 11, y + 3, c(glass, 2));
      }
      s.rect(15, y, 16, y + 18, c("paper", 2));
    },
  },
};

/** A lifted cap, plus a face wherever the south side is open. */
export function wall(material, mask, damage = 0) {
  const { cap, face } = WALLS[material];
  const s = new S(T, T * 2);
  const [top, edge, rim] = cap.map(h);
  s.rect(0, CAP_TOP, 31, FACE_TOP - 1, top);
  const open = (side) => !(mask & side);
  for (const [inset, width, color] of [
    [0, 4, edge],
    [0, 1, rim],
  ]) {
    if (open(NORTH)) s.rect(0, CAP_TOP + inset, 31, CAP_TOP + width, color);
    if (open(WEST)) s.rect(inset, CAP_TOP, width, FACE_TOP - 1, color);
    if (open(EAST)) s.rect(31 - width, CAP_TOP, 31, FACE_TOP - 1, color);
    if (open(SOUTH)) s.rect(0, FACE_TOP - 1 - width, 31, FACE_TOP - 1, color);
  }
  if (open(SOUTH)) face(s, FACE_TOP);
  if (damage > 0) chip(s, material, open(SOUTH), damage);
  return s;
}

/** Damage stays clear of shared edges so neighbors still line up. */
function chip(s, material, faced, damage) {
  const cap = WALLS[material].cap.map(h);
  s.line("9,20 13,26 19,25 23,32", flat(INK), 1);
  s.line("10,20 14,25 20,24", flat(cap[2]), 1);
  if (faced) s.line("8,46 12,52 10,57 15,60", flat(INK), 1);
  if (damage < 2) return;
  s.poly("12,23 20,20 25,27 21,34 14,33", flat(INK));
  s.line("12,23 20,20 25,27", flat(cap[2]), 1);
  if (!faced) return;
  s.poly("11,48 20,46 24,54 20,61 12,60", flat(INK));
  s.line("11,48 20,46 24,54", flat(cap[2]), 1);
  s.box(7, 58, 13, 63, flat(cap[1]), 1);
  s.box(18, 59, 23, 63, flat(cap[2]), 1);
}

/**
 * Door in a wall run. `across` is true when the wall runs west to east, so the
 * door faces the camera and stands a little taller than the wall.
 */
export function door(material, across, state) {
  const { cap, frame, door: leaf } = WALLS[material];
  const s = new S(T, T * 2);
  const [top, edge, rim] = cap.map(h);
  const shut = state !== "open";
  if (across) {
    s.rect(0, CAP_TOP, 31, 30, top);
    s.rect(0, CAP_TOP, 31, CAP_TOP + 4, edge);
    s.rect(0, CAP_TOP, 31, CAP_TOP + 1, rim);
    s.box(0, 22, 4, WALL_BOTTOM, frame, 0, { lo: 1 });
    s.box(27, 22, 31, WALL_BOTTOM, frame, 0, { lo: 1 });
    s.box(0, 21, 31, 26, frame, 1, { lo: 2 });
    if (!shut) {
      // The leaf folds back against the right-hand post.
      s.poly("23,27 27,27 27,63 23,60", leaf, { lo: 1 });
      return s;
    }
    s.box(5, 27, 26, 62, leaf, 0, { lo: 2 });
    s.box(9, 31, 22, 42, "window", 1, { lo: 2 });
    s.rect(15, 31, 16, 42, c(leaf));
    s.box(9, 47, 22, 57, leaf, 1, { lo: 1, hi: 0 });
    s.rect(9, 47, 22, 47, c(leaf, 2));
    s.rect(23, 45, 24, 48, c("gold", 0));
    s.rect(5, 62, 26, 63, c(leaf, 2));
    if (state === "locked") padlock(s, 11, 42);
    return s;
  }
  // Side-on: the end of the wall above, and the leaf seen along its edge.
  s.rect(0, CAP_TOP, 31, 15, top);
  s.rect(0, 14, 31, 15, rim);
  WALLS[material].face(s, 16);
  s.erase(0, 37, 31, 63);
  if (!shut) {
    s.box(20, 17, 30, 36, leaf, 0, { lo: 2 });
    s.rect(22, 27, 22, 29, c("gold", 0));
    return s;
  }
  s.box(12, 10, 19, 44, leaf, 1, { lo: 3 });
  s.rect(12, 10, 19, 13, c(leaf, 0));
  s.rect(13, 28, 14, 31, c("gold", 0));
  if (state === "locked") padlock(s, 10, 22);
  return s;
}

function padlock(s, x, y) {
  s.line(
    [
      [x + 2, y + 3],
      [x + 2, y],
      [x + 8, y],
      [x + 8, y + 3],
    ],
    "steel",
    2,
  );
  s.box(x, y + 3, x + 10, y + 11, "gold", 1, { lo: 2 });
  s.rect(x + 4, y + 6, x + 5, y + 8, INK);
}

/** Overlay for a hole: a torn rim with the floor below out of sight. */
export function hole(mask) {
  const s = new S(T, T);
  const deep = [h("1c1030"), h("2b1a3d")];
  s.rect(0, 0, 31, 31, deep[0]);
  const jag = [3, 4, 4, 3, 2, 2, 3, 5];
  for (let i = 0; i < T; i++) {
    const j = jag[Math.floor(i / 2) % 8];
    if (!(mask & NORTH)) {
      s.erase(i, 0, i, j - 1);
      s.rect(i, j, i, j, c("ink", 0));
      s.rect(i, j + 1, i, j + 7, c("plum", 2));
      s.rect(i, j + 8, i, j + 11, deep[1]);
    }
    if (!(mask & WEST)) s.erase(0, i, j - 1, i);
    if (!(mask & EAST)) s.erase(T - j, i, 31, i);
    if (!(mask & SOUTH)) s.erase(i, T - j, i, 31);
  }
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const solid = (a, b) =>
        a < 0 || b < 0 || a >= T || b >= T || s.a[(b * T + a) * 4 + 3];
      if (!s.a[(y * T + x) * 4 + 3]) continue;
      if (!solid(x - 1, y)) s.put(x, y, c("plum"));
      if (!solid(x, y + 1) || !solid(x + 1, y)) s.put(x, y, c("plum", 0));
    }
  return s;
}

// ---------- single ground tiles ----------

/** Office carpet tiles with a gold dot where four meet. */
export function carpet(variant) {
  const [a, b, dot] = [
    ["3f8f94", "46999a", "f2c46a"],
    ["c65a72", "d2687c", "ffd766"],
    ["6a55ac", "7560b8", "ffc9c6"],
  ][variant].map(h);
  const s = new S(T, T);
  for (const y of [0, 16])
    for (const x of [0, 16]) s.rect(x, y, x + 15, y + 15, (x + y) % 32 ? a : b);
  s.rect(15, 15, 16, 16, dot);
  s.px("14,15 14,16 17,15 17,16 15,14 16,14 15,17 16,17", dot);
  return s;
}

/** Paving slab. Each tone is a separate slab. */
export function slab(name, tone, joint) {
  const s = new S(T, T);
  s.rect(0, 0, 31, 31, c(name, tone));
  s.rect(0, 0, 31, 0, h(joint));
  s.rect(0, 0, 0, 31, h(joint));
  return s;
}

/** Floorboards, each a full tile wide with staggered ends. */
export function boards(name) {
  const s = new S(T, T);
  for (const [row, seam] of [
    [0, 10],
    [1, 24],
    [2, 4],
    [3, 18],
  ]) {
    const y = row * 8;
    s.rect(0, y, 31, y + 7, c(name, row === 1 ? 0 : 1));
    s.rect(0, y + 7, 31, y + 7, c(name, 2));
    s.rect(seam, y, seam, y + 7, c(name, 2));
    s.px(
      [
        [seam - 2, y + 3],
        [seam + 2, y + 3],
      ],
      c(name, 2),
    );
  }
  return s;
}

/** Hydroponics tile floor: pale mint checks. */
export function checkTile(extra) {
  const s = new S(T, T);
  for (const y of [0, 16])
    for (const x of [0, 16])
      s.rect(x, y, x + 15, y + 15, c("tiles", (x + y) % 32 ? 1 : 0));
  s.rect(0, 15, 31, 15, c("tiles", 2));
  s.rect(0, 31, 31, 31, c("tiles", 2));
  s.rect(15, 0, 15, 31, c("tiles", 2));
  s.rect(31, 0, 31, 31, c("tiles", 2));
  if (extra === "drain") {
    s.ell(8, 8, 23, 23, "steel", { lo: 2 });
    for (const y of [12, 15, 18]) s.rect(12, y, 19, y, INK);
  }
  if (extra === "moss") {
    blob(s, 9, 22, 7, 5, "moss", 7, { lo: 2, hi: 1 });
    blob(s, 20, 11, 5, 4, "moss", 7, { lo: 2, hi: 1 });
    s.px("8,19 20,9 22,12", c("gold", 0));
  }
  return s;
}

/** Flat stairs. Down sinks into ink; up climbs into light. */
export function stairs(down) {
  const s = new S(T, T);
  s.box(1, 1, 30, 30, "cream", 2, { lo: 2 });
  s.rect(4, 4, 27, 27, INK);
  for (let i = 0; i < 5; i++) {
    const y = 4 + i * 5;
    const step = down ? 4 - i : i;
    const color = [
      c("ink", 0),
      c("plum"),
      c("coral", 2),
      c("coral"),
      c("coral", 0),
    ][step];
    s.rect(4, y, 27, y + 3, color);
    s.rect(4, y, 27, y, step > 2 ? c("gold", 0) : c("plum", 0));
  }
  const arrow = down
    ? ["a...a", "aa.aa", ".aaa.", "..a.."]
    : ["..a..", ".aaa.", "aa.aa", "a...a"];
  s.box(11, 11, 21, 20, "paper", 2, { lo: 1 });
  s.art(14, 14, arrow, { a: c("coral") });
  return s;
}

/** Cracked-floor overlay. */
export function floorCracks() {
  const s = new S(T, T);
  s.line("5,9 11,13 14,20 22,22 27,27", flat(c("plum", 2)), 1);
  s.line("14,20 9,25", flat(c("plum", 2)), 1);
  s.line("11,13 19,8 24,10", flat(c("plum", 2)), 1);
  s.line("6,9 12,13", flat(c("paper", 2)), 1);
  s.box(19, 14, 22, 17, "plum", 1, { lo: 1 });
  s.box(7, 18, 9, 20, "plum", 1, { lo: 1 });
  return s;
}

/** Rails on railway sleepers. Bits mark neighbors that are also rail. */
export function rail(mask) {
  const s = new S(T, T);
  const vertical = mask & (NORTH | SOUTH);
  const horizontal = mask & (EAST | WEST) || !vertical;
  const left = mask & WEST || !vertical ? 0 : 8;
  const right = mask & EAST || !vertical ? 31 : 23;
  const top = mask & NORTH ? 0 : 8;
  const bottom = mask & SOUTH ? 31 : 23;
  if (horizontal)
    for (let x = 2; x < T; x += 8)
      if (x >= left && x + 4 <= right)
        s.box(x, 5, x + 4, 27, "wood", 0, { lo: 1 });
  if (vertical)
    for (let y = 2; y < T; y += 8)
      if (y >= top && y + 4 <= bottom)
        s.box(5, y, 27, y + 4, "wood", 0, { lo: 1 });
  if (horizontal)
    for (const y of [9, 21]) {
      s.rect(left, y, right, y + 1, c("steel", 0));
      s.rect(left, y + 2, right, y + 2, c("steel", 2));
    }
  if (vertical)
    for (const x of [9, 21]) {
      s.rect(x, top, x + 1, bottom, c("steel", 0));
      s.rect(x + 2, top, x + 2, bottom, c("steel", 2));
    }
  return s;
}

/** Tub rim around an indoor basin. Bits mark neighbors that are also water. */
export function basinRim(mask) {
  const s = new S(T, T);
  if (!(mask & NORTH)) {
    s.rect(0, 0, 31, 4, c("paper"));
    s.rect(0, 0, 31, 0, c("paper", 0));
    s.rect(0, 5, 31, 9, c("mint", 2));
    s.rect(0, 10, 31, 10, WHITE);
  }
  if (!(mask & SOUTH)) {
    s.rect(0, 27, 31, 31, c("paper"));
    s.rect(0, 27, 31, 27, c("paper", 0));
    s.rect(0, 31, 31, 31, c("paper", 2));
  }
  if (!(mask & WEST)) {
    s.rect(0, 0, 4, 31, c("paper"));
    s.rect(0, 0, 0, 31, c("paper", 0));
    s.rect(4, 5, 4, 27, c("paper", 2));
  }
  if (!(mask & EAST)) {
    s.rect(27, 0, 31, 31, c("paper"));
    s.rect(27, 5, 27, 27, c("paper", 0));
    s.rect(31, 0, 31, 31, c("paper", 2));
  }
  return s;
}

/**
 * City buildings, one tile at a time. Roofs are patched quilts of tar and
 * bunting; the southern row is a shopfront.
 */
export function roof(mask, facade) {
  const s = new S(T, T);
  s.rect(0, 0, 31, 31, c("teal"));
  for (const y of [7, 15, 23, 31]) s.rect(0, y, 31, y, h("1a8084"));
  for (const [x, y] of pts("7,0 23,8 11,16 27,24"))
    s.rect(x, y, x, y + 7, h("1a8084"));
  if (!(mask & NORTH)) {
    s.rect(0, 0, 31, 3, c("coral"));
    s.rect(0, 0, 31, 0, c("coral", 0));
    s.rect(0, 4, 31, 4, c("teal", 2));
  }
  if (facade) {
    // Striped awning, then a lit window over painted boards.
    for (let x = 0; x < T; x += 8) {
      s.rect(x, 3, x + 3, 9, c("coral"));
      s.rect(x + 4, 3, x + 7, 9, c("cream"));
      s.rect(x, 10, x + 2, 10, c("coral", 2));
      s.rect(x + 4, 10, x + 6, 10, c("cream", 2));
    }
    s.rect(0, 3, 31, 3, c("paper", 0));
    s.rect(0, 11, 31, 31, c("cream"));
    s.rect(0, 11, 31, 12, c("cream", 2));
    s.box(5, 14, 26, 25, "window", 0, { lo: 2 });
    s.rect(15, 14, 16, 25, c("wood"));
    s.rect(4, 26, 27, 27, c("wood"));
    s.rect(0, 29, 31, 31, c("mint", 2));
    s.rect(0, 29, 31, 29, c("mint"));
  }
  if (!(mask & WEST)) {
    s.rect(0, 0, 2, facade ? 10 : 31, c("coral"));
    s.rect(0, 0, 0, facade ? 10 : 31, c("coral", 0));
    if (facade) s.rect(0, 11, 1, 31, c("paper", 0));
  }
  if (!(mask & EAST)) {
    s.rect(29, 0, 31, facade ? 10 : 31, c("coral", 2));
    if (facade) s.rect(29, 11, 31, 31, c("cream", 2));
  }
  return s;
}

/** Pier of old doors laid flat over the water. */
export function boardwalk() {
  const s = new S(T, T);
  s.rect(0, 26, 31, 29, c("sky", 2));
  const leaves = ["coral", "cream", "teal", "gold"];
  leaves.forEach((name, i) => {
    const x = i * 8;
    s.rect(x, 4, x + 7, 24, c(name));
    s.rect(x, 4, x, 24, c(name, 0));
    s.rect(x + 7, 4, x + 7, 24, c(name, 2));
    s.rect(x + 2, 8, x + 5, 12, c(name, 2));
    s.rect(x + 2, 16, x + 5, 20, c(name, 2));
  });
  s.rect(0, 3, 31, 4, c("wood", 0));
  s.rect(0, 24, 31, 26, c("wood", 2));
  return s;
}

/** Old rails and milk-white posts, joined to matching neighbors. */
export function fence(mask) {
  const s = new S(T, T * 2);
  const arm = (x0, y0, x1, y1) =>
    s.box(x0, y0, x1, y1, "wood", 0, { lo: 1, hi: 1 });
  if (mask & NORTH) arm(14, 8, 17, 36);
  const left = mask & WEST ? 0 : 13;
  const right = mask & EAST ? 31 : 18;
  if (mask & (EAST | WEST))
    for (const y of [38, 48]) arm(left, y, right, y + 4);
  if (mask & SOUTH) arm(14, 44, 17, 63);
  s.box(12, 29, 19, 61, "cream", 2, { lo: 2 });
  s.rect(12, 33, 17, 35, c("coral"));
  return s;
}
