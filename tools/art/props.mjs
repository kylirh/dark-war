/** Scenery built from salvage: trees, furniture, wrecks and the boathouse. */
import {
  blob,
  c,
  flat,
  flip,
  GLOW,
  h,
  INK,
  pts,
  R,
  range,
  S,
  WHITE,
} from "./kit.mjs";

/** Drawings by name. */
export const PROPS = {};

function tree(r = "leaf", seed = 0) {
  let s = new S(104, 112);
  s.poly("44,70 58,70 60,98 70,107 54,103 50,109 46,103 32,107 42,97", "plum", {
    lo: 4,
  });
  s.line("50,84 64,74", "plum", 4);
  for (const [x, y, a, b] of pts(
    "30,58,24,19 74,60,24,19 52,66,24,17 38,38,24,20 68,38,24,20 52,24,24,18",
  )) {
    blob(s, x, y, a, b, r, 9, { lo: 5, hi: 2 });
  }
  let L = c(r, 0);
  let D = c(r, 2);
  for (const [x, y] of pts(
    "26,48 70,50 50,60 32,28 62,26 46,14 56,38 80,62 20,60 42,46",
  )) {
    s.px(
      [
        [x, y],
        [x + 1, y],
        [x + 2, y + 1],
        [x + 3, y + 1],
        [x + 5, y - 2],
        [x + 6, y - 1],
      ],
      L,
    );
    s.px(
      [
        [x + 6, y + 8],
        [x + 7, y + 8],
        [x + 8, y + 7],
      ],
      D,
    );
  }
  return s;
}

function fruit(s) {
  for (const [x, y] of pts("28,62 62,70 76,50 44,32 70,30 52,52")) {
    s.ell(x, y, x + 6, y + 6, "gold", { lo: 2 });
    s.px([[x + 3, y - 1]], c("plum"));
  }
  return s;
}

PROPS["boathouse"] = () => {
  let s = new S(156, 140);
  s.box(24, 70, 130, 130, "cream", 0, { lo: 5 });
  for (const y of [80, 90, 100, 110, 120]) {
    s.rect(24, y, 126, y, c("cream", 2));
  }
  s.box(24, 100, 52, 112, "mint", 0, { lo: 1 });
  s.box(98, 80, 126, 90, "pink", 0, { lo: 1 });
  s.box(88, 118, 112, 128, "sky", 0, { lo: 1 });
  for (const [x, y] of pts("26,102 50,110 100,82 124,88 90,120 110,126")) {
    s.px([[x, y]], INK);
  }
  s.box(64, 74, 88, 131, "coral", 2, { lo: 3 });
  s.rect(67, 78, 84, 83, WHITE);
  s.px(
    range(69, 83, 2).map((x) => [x, 80]),
    c("coral", 2),
  );
  for (const y of [87, 98, 109]) {
    for (const x of [67, 76]) {
      s.box(x, y, x + 7, y + 8, "window", 0, {
        lo: 1,
      });
    }
  }
  s.rect(84, 104, 85, 108, c("gold"));
  s.box(60, 130, 92, 135, "steel", 1, { lo: 2 });
  s.ell(32, 80, 54, 100, "steel", { lo: 2 });
  s.ell(35, 83, 51, 97, "window", { lo: 2 });
  s.rect(42, 83, 43, 97, c("steel", 2));
  s.rect(35, 89, 51, 90, c("steel", 2));
  s.box(100, 94, 122, 112, "wood", 1, { lo: 2 });
  s.rect(103, 97, 118, 108, h("ffdf7a"));
  s.rect(110, 97, 111, 108, c("wood", 1));
  s.rect(103, 97, 108, 98, h("fff3b0"));
  s.box(98, 111, 124, 117, "teal", 1, { lo: 2 });
  for (const x of [101, 107, 113, 119]) {
    s.ell(
      x - 2,
      105,
      x + 2,
      110,
      ["pink", "coral", "gold", "pink"][Math.floor(x / 6) % 4],
      { lo: 1 },
    );
  }
  let hull = s.mask((d) =>
    d.polygon("6,62 18,40 40,24 78,18 116,24 138,40 150,62 146,74 10,74"),
  );
  s.part(hull, "teal", { lo: 6, hi: 2 });
  for (const y of range(18, 76)) {
    for (const x of range(156)) {
      if (s.has(hull, x, y)) {
        let e = y + (x - 78) ** 2 / 260;
        if (46 < e && e < 56) {
          s.px([[x, y]], c("cream", x > 134 ? 2 : 1));
        }
        if ([38, 64, 76].includes(Math.trunc(e))) {
          s.px([[x, y]], c("teal", 2));
        }
      }
    }
  }
  s.line("14,46 40,25 78,18 116,25 142,46", "coral", 5, { lo: 2 });
  s.box(4, 68, 152, 76, "wood", 2, { lo: 3 });
  s.ell(70, 48, 86, 64, "brass", { lo: 2 });
  s.ell(73, 51, 83, 61, "window", { lo: 2 });
  s.box(106, 8, 118, 28, "steel", 1, { lo: 3 });
  s.ell(100, 0, 124, 14, "pink", { lo: 3 });
  s.line("124,8 130,4 131,1", "pink", 3);
  s.ell(108, -3, 116, 2, "gold", { lo: 1 });
  s.line("34,28 34,8", "iron", 2);
  for (const p of [
    pts("34,8 26,2 24,8"),
    pts("34,8 42,2 44,8"),
    pts("34,8 30,17 38,17"),
  ]) {
    s.poly(p, "gold", { lo: 1 });
  }
  s.ell(32, 6, 36, 10, "coral", { lo: 1 });
  s.part(
    s.mask((d) => [d.ellipse([8, 84, 28, 104]), d.cut([14, 90, 22, 98])]),
    "coral",
    { lo: 2 },
  );
  for (const [x, y] of pts("16,84 16,100 8,92 24,92")) {
    s.rect(x, y, x + 4, y + 4, WHITE);
  }
  s.line("136,112 144,84", "wood", 2);
  s.ell(141, 76, 147, 88, "gold", { lo: 1 });
  s.line("140,112 136,82", "wood", 2);
  s.ell(133, 74, 139, 86, "cream", { lo: 1 });
  s.box(130, 108, 146, 132, "violet", 3, { lo: 3 });
  s.rect(130, 114, 146, 115, c("gold"));
  s.rect(130, 125, 146, 126, c("gold"));
  return s;
};

PROPS["drawer"] = (k = 0) => {
  let s = new S(34, 42);
  let r = ["wood", "mint", "pink", "violet"][k % 4];
  s.box(1, 12, 32, 30, "ink", 1, { lo: 0, hi: 0 });
  s.box(0, 10, 33, 32, r, 2, { lo: 2 });
  s.rect(3, 13, 30, 28, c("ink"));
  s.rect(4, 20, 29, 27, c("plum"));
  for (const [i, x] of [...[8, 17, 25].entries()]) {
    if (k % 2 === 0) {
      s.ell(x - 4, 9 - (i % 2) * 2, x + 4, 19, "leaf", { lo: 2 });
      s.ell(x - 1, 15, x + 3, 20, "coral", { lo: 1 });
    } else {
      s.line(
        [
          [x, 24],
          [x, 8 + (i % 2) * 3],
        ],
        "leaf",
        1,
      );
      s.poly(
        [
          [x, 18],
          [x - 4, 13],
          [x - 1, 20],
        ],
        "leaf",
        { lo: 0 },
      );
      s.poly(
        [
          [x, 18],
          [x + 5, 12],
          [x + 1, 20],
        ],
        "leaf",
        { lo: 0 },
      );
      s.ell(x - 3, 4 + (i % 2) * 3, x + 3, 10 + (i % 2) * 3, "gold", { lo: 1 });
      s.px([[x, 7 + (i % 2) * 3]], c("wood", 2));
    }
  }
  s.box(0, 26, 33, 40, r, 2, { lo: 3 });
  s.ell(13, 30, 19, 36, "gold", { lo: 1 });
  return s;
};

PROPS["teapotflower"] = () => {
  let s = new S(40, 52);
  s.line("18,34 18,14", "leaf", 2);
  s.poly("18,26 8,20 14,29", "leaf", { lo: 1 });
  s.poly("19,24 29,19 23,28", "leaf", { lo: 1 });
  for (const [x, y] of pts("18,2 25,7 23,15 13,15 11,7")) {
    s.ell(x - 4, y - 1, x + 4, y + 7, "pink", { lo: 2 });
  }
  s.ell(14, 7, 22, 15, "gold", { lo: 2 });
  s.line("28,38 35,34 37,29", "sky", 4);
  s.line("8,34 2,37 3,43 9,45", "sky", 2);
  s.ell(6, 30, 30, 49, "sky", { lo: 4, hi: 2 });
  s.box(10, 30, 26, 33, "cream", 1, { lo: 1 });
  for (const x of [12, 18, 24]) {
    s.px(
      [
        [x, 40],
        [x - 1, 41],
        [x + 1, 41],
        [x, 42],
      ],
      WHITE,
    );
  }
  return s;
};

PROPS["suitcases"] = () => {
  let s = new S(40, 42);
  s.box(2, 24, 37, 40, "wood", 3, { lo: 3 });
  s.rect(8, 24, 10, 40, c("brass", 0));
  s.rect(28, 24, 30, 40, c("brass", 0));
  s.box(15, 29, 23, 33, "cream", 0, { lo: 1 });
  s.box(5, 11, 34, 25, "teal", 3, { lo: 3 });
  s.rect(10, 11, 11, 25, c("cream"));
  s.rect(27, 11, 28, 25, c("cream"));
  s.ell(15, 14, 23, 22, "coral", { lo: 1 });
  s.line("15,11 15,7 24,7 24,11", "ink", 2);
  return s;
};

PROPS["lamp"] = () => {
  let s = new S(44, 84);
  s.box(12, 74, 24, 81, "ink", 2, { lo: 2 });
  s.line("18,76 18,12", "teal", 4);
  s.line("18,13 22,6 32,6 33,14", "teal", 3);
  s.box(14, 48, 22, 62, "steel", 3, { lo: 2 });
  s.rect(16, 51, 20, 54, c("gold"));
  s.rect(18, 56, 18, 58, INK);
  s.ell(28, 24, 38, 32, "lamp", { lo: 1 });
  s.part(
    s.mask((d) => d.dome([23, 12, 43, 36])),
    "coral",
    { lo: 3 },
  );
  for (const [x, y] of pts("28,18 32,17 36,18 30,21 34,21 38,21")) {
    s.px([[x, y]], c("gold", 0));
  }
  return s;
};

PROPS["rock"] = () => {
  let s = new S(38, 32);
  s.poly("3,28 6,14 16,6 27,8 35,19 35,28 28,31 8,31", "violet", {
    lo: 5,
    hi: 2,
  });
  s.poly("16,6 27,8 22,15 12,13", flat(c("violet", 0)));
  s.line("22,15 24,23", flat(c("violet", 2)), 1);
  return s;
};

PROPS["tv"] = () => {
  let s = new S(42, 42);
  s.line("18,12 10,2", "ink", 1);
  s.line("20,12 29,1", "ink", 1);
  s.box(3, 11, 38, 37, "wood", 4, { lo: 3 });
  s.box(7, 15, 28, 33, "ink", 4, { lo: 0, hi: 0 });
  s.poly("9,32 13,24 17,28 21,20 27,32", "leaf", { lo: 0 });
  s.ell(18, 16, 23, 21, "pink", { lo: 1 });
  s.px("33,18 33,22 33,23", c("gold"));
  s.rect(31, 27, 35, 31, c("wood", 2));
  s.rect(8, 38, 12, 40, c("ink"));
  s.rect(29, 38, 33, 40, c("ink"));
  return s;
};

PROPS["sign"] = () => {
  let s = new S(40, 44);
  s.line("20,20 20,42", "wood", 3);
  s.poly("3,6 32,4 38,12 32,21 4,20", "gold", { lo: 2 });
  s.rect(8, 10, 27, 11, c("wood", 2));
  s.rect(8, 14, 22, 15, c("wood", 2));
  return s;
};

PROPS["post"] = () => {
  let s = new S(12, 38);
  s.box(3, 4, 9, 36, "cream", 2, { lo: 2 });
  s.rect(3, 8, 8, 10, c("coral"));
  return s;
};

PROPS["rail"] = () => {
  let s = new S(34, 38);
  s.box(0, 13, 33, 17, "wood", 0, { lo: 1 });
  s.box(0, 23, 33, 27, "wood", 0, { lo: 1 });
  s.box(11, 4, 18, 36, "cream", 2, { lo: 2 });
  s.rect(11, 8, 16, 10, c("coral"));
  return s;
};

PROPS["railv"] = () => {
  let s = new S(34, 54);
  s.box(15, 2, 18, 53, "wood", 0, { lo: 1 });
  s.box(13, 18, 20, 52, "cream", 2, { lo: 2 });
  s.rect(13, 22, 18, 24, c("coral"));
  return s;
};

PROPS["washer"] = () => {
  let s = new S(38, 48);
  s.box(2, 6, 35, 45, "paper", 3, { lo: 4 });
  s.box(2, 6, 35, 14, "mint", 2, { lo: 1 });
  s.ell(6, 8, 10, 12, "coral", { lo: 1 });
  s.rect(14, 9, 26, 11, INK);
  s.ell(7, 18, 29, 40, "steel", { lo: 2 });
  s.ell(10, 21, 26, 37, "sky", { lo: 3 });
  s.line("13,31 17,28 23,32", flat(c("coral")), 3);
  return s;
};

PROPS["tyres"] = () => {
  let s = new S(40, 44);
  for (const y of [28, 18, 8]) {
    s.ell(3, y, 35, y + 13, "iron", { lo: 3 });
    s.ell(11, y + 2, 27, y + 8, "ink", { lo: 0, hi: 0 });
  }
  s.ell(11, 10, 27, 16, "plum", { lo: 0, hi: 0 });
  s.poly("14,12 9,2 18,10", "leaf", { lo: 1 });
  s.poly("20,12 22,0 25,11", "leaf", { lo: 1 });
  s.ell(18, 0, 25, 6, "coral", { lo: 1 });
  return s;
};

function van(r, r2, plant = false) {
  let s = new S(88, 56);
  s.ell(12, 38, 30, 54, "ink", { lo: 2 });
  s.ell(58, 38, 76, 54, "ink", { lo: 2 });
  s.ell(18, 43, 25, 50, "steel", { lo: 1 });
  s.ell(64, 43, 71, 50, "steel", { lo: 1 });
  s.box(4, 12, 78, 46, r, 8, { lo: 4, hi: 2 });
  s.box(66, 26, 85, 46, r, 4, { lo: 4 });
  s.part(s.on(s.mask((d) => d.rectangle([4, 32, 84, 35]))), r2, {
    lo: 0,
    hi: 0,
  });
  for (const x of [11, 27, 43]) {
    s.box(x, 17, x + 12, 27, "glass", 2, {
      lo: 2,
    });
  }
  s.poly("59,17 70,17 76,28 59,28", "glass", { lo: 1 });
  s.ell(80, 31, 86, 37, "gold", { lo: 1 });
  s.rect(2, 43, 86, 45, c("steel"));
  s.ell(12, 39, 30, 55, "ink", { lo: 2 });
  s.ell(58, 39, 76, 55, "ink", { lo: 2 });
  s.ell(18, 44, 24, 50, "steel", { lo: 1 });
  s.ell(64, 44, 70, 50, "steel", { lo: 1 });
  if (plant) {
    for (const x of [12, 24, 38, 52]) {
      s.ell(x - 7, 2, x + 8, 14, "leaf", { lo: 3 });
      s.ell(
        x - 2,
        2,
        x + 3,
        7,
        ["coral", "gold", "pink", "gold"][Math.floor(x / 12) % 4],
        { lo: 1 },
      );
    }
  }
  return s;
}

PROPS["tubplanter"] = () => {
  let s = new S(52, 42);
  for (const [x, r] of [
    [10, "coral"],
    [20, "gold"],
    [31, "pink"],
    [41, "coral"],
  ]) {
    s.line(
      [
        [x, 24],
        [x, 10],
      ],
      "leaf",
      2,
    );
    s.ell(x - 4, 4, x + 4, 12, r, { lo: 2 });
  }
  for (const x of [8, 18, 28, 38]) {
    s.ell(x - 2, 14, x + 9, 26, "leaf", { lo: 3 });
  }
  s.box(4, 23, 47, 38, "cream", 7, { lo: 4, hi: 1 });
  s.box(1, 21, 50, 25, "cream", 2, { lo: 1 });
  s.rect(9, 38, 12, 40, c("brass"));
  s.rect(39, 38, 42, 40, c("brass"));
  return s;
};

PROPS["line"] = () => {
  let s = new S(150, 62);
  for (const x of [4, 144]) {
    s.line(
      [
        [x, 60],
        [x, 6],
      ],
      "wood",
      3,
    );
  }
  s.line("4,9 40,13 75,14 110,13 144,9", flat(c("paper")), 1);
  s.poly("18,11 40,13 38,36 20,35", "coral", { lo: 2 });
  s.poly("18,11 12,18 17,22 21,16", "coral", { lo: 1 });
  s.poly("40,13 46,20 41,24 37,17", "coral", { lo: 1 });
  s.poly("56,13 78,14 77,44 70,44 67,26 64,44 57,43", "sky", { lo: 2 });
  s.box(90, 14, 112, 40, "cream", 0, { lo: 2 });
  for (const y of range(17, 40, 6)) {
    s.rect(90, y, 110, y + 2, c("pink"));
  }
  s.poly("122,11 130,10 130,24 136,27 135,31 124,30", "gold", { lo: 2 });
  return s;
};

let I = {};

function it(n) {
  function d(f) {
    I[n] = f;
    return f;
  }
  return d;
}

function desk(s) {
  s.box(2, 18, 61, 28, "wood", 1, { lo: 2 });
  s.box(4, 28, 18, 44, "wood", 0, { lo: 2 });
  s.rect(9, 35, 13, 36, c("gold"));
  s.box(56, 28, 60, 44, "wood", 0, { lo: 1 });
  s.rect(19, 28, 55, 33, c("wood", 2));
  s.box(22, 0, 44, 16, "cream", 3, { lo: 3 });
  s.box(25, 3, 39, 12, "ink", 2, { lo: 0, hi: 0 });
  s.px("28,6 29,6 30,6 28,8 29,8 30,8 31,8 32,8 28,10 29,10", c("lime", 0));
  s.rect(29, 16, 37, 18, c("cream", 2));
  s.rect(6, 16, 16, 19, c("paper"));
  s.rect(7, 13, 15, 16, WHITE);
  s.box(50, 12, 55, 18, "coral", 0, { lo: 1 });
}

function chair(s) {
  s.line("14,20 14,30", "ink", 2);
  s.line("6,32 22,32", "ink", 2);
  s.box(5, 16, 23, 22, "coral", 2, { lo: 2 });
  s.box(6, 2, 22, 17, "coral", 3, { lo: 2 });
}

function cooler(s) {
  s.box(5, 2, 21, 22, "glass", 5, { lo: 3 });
  s.rect(8, 11, 18, 12, WHITE);
  s.ell(11, 13, 17, 18, "coral", { lo: 1 });
  s.poly("11,15 8,12 8,19", "coral", { lo: 0 });
  s.px([[15, 15]], INK);
  s.box(3, 21, 23, 46, "paper", 1, { lo: 3 });
  s.rect(8, 28, 11, 31, c("coral"));
  s.rect(14, 28, 17, 31, c("sky"));
}

function copier(s) {
  s.box(2, 14, 46, 46, "mint", 3, { lo: 4 });
  s.box(0, 8, 48, 16, "paper", 2, { lo: 3 });
  s.rect(8, 20, 26, 23, INK);
  s.box(6, 25, 32, 31, "paper", 0, { lo: 1 });
  s.box(36, 19, 43, 25, "ink", 1, { lo: 0, hi: 0 });
  s.rect(37, 21, 38, 22, c("coral"));
  s.rect(41, 21, 42, 22, c("lime"));
  s.poly("12,8 30,3 34,8", "paper", { lo: 0 });
}

function fern(s) {
  s.box(10, 26, 26, 40, "pink", 2, { lo: 3 });
  for (const p of [
    pts("18,26 10,12 2,14"),
    pts("18,26 14,6 8,2"),
    pts("18,26 20,4 26,0"),
    pts("18,26 27,10 34,13"),
    pts("18,26 28,18 35,24"),
    pts("18,26 8,18 1,24"),
  ]) {
    s.line(p, "leaf", 4, { lo: 1 });
  }
}

function cab(s) {
  s.box(1, 4, 25, 44, "steel", 1, { lo: 3 });
  for (const y of [7, 19, 31]) {
    s.box(3, y, 20, y + 10, "steel", 0, { lo: 1 });
    s.rect(9, y + 4, 15, y + 5, c("ink"));
  }
  s.ell(3, -2, 16, 6, "leaf", { lo: 2 });
}

const draw = (w, height, paint) => () => {
  const s = new S(w, height);
  paint(s);
  return s;
};

Object.assign(PROPS, {
  desk: draw(64, 48, desk),
  chair: draw(28, 36, chair),
  cooler: draw(26, 50, cooler),
  copier: draw(52, 50, copier),
  fern: draw(38, 44, fern),
  cabinet: draw(28, 48, cab),
  tree: () => fruit(tree("leaf")),
  tree_ember: () => tree("leaf2"),
  bus: () => van("gold", "cream", true),
  van: () => van("mint", "coral"),
  van_violet: () => van("violet", "pink"),
  drawer_mint: () => PROPS.drawer(1),
  drawer_pink: () => PROPS.drawer(2),
  drawer_violet: () => PROPS.drawer(3),
});

// ---------- area props ----------

/** Table lamps grown wild: glowing mushroom shades on twisted flex. */
PROPS.glowcaps = draw(32, 36, (s) => {
  s.line("16,34 15,16", "paper", 3);
  s.line("7,34 8,26", "paper", 2);
  s.line("26,34 25,28", "paper", 2);
  s.part(
    s.mask((d) => d.dome([4, 3, 27, 29])),
    "pink",
    { lo: 3, hi: 2 },
  );
  s.rect(4, 16, 27, 17, c("lamp", 0));
  s.px("10,9 15,6 20,10 12,13 22,14", c("gold", 0));
  s.part(
    s.mask((d) => d.dome([1, 19, 14, 33])),
    "gold",
    { lo: 2 },
  );
  s.part(
    s.mask((d) => d.dome([19, 22, 31, 34])),
    "gold",
    { lo: 2 },
  );
});
PROPS.stalagmite = draw(34, 40, (s) => {
  s.poly("15,2 19,2 27,37 6,37", "violet", { lo: 5, hi: 2 });
  s.poly("4,37 8,17 11,17 15,37", "violet", { lo: 3, hi: 1 });
  s.poly("22,37 27,23 29,23 32,37", "violet", { lo: 2, hi: 1 });
  s.rect(9, 33, 15, 37, c("moss"));
  s.rect(9, 33, 15, 33, c("moss", 0));
  s.px("16,12 20,20 14,24", c("violet", 2));
});
/** Chandelier drops wedged in the rock. */
PROPS.wall_crystal = draw(32, 32, (s) => {
  for (const [x, y, w, d] of pts("7,12,6,13 13,9,7,19 21,13,5,11"))
    s.poly(
      [
        [x + w / 2, y - 4],
        [x + w, y],
        [x + w / 2, y + d],
        [x, y],
      ],
      "sky",
      { lo: 2, hi: 2 },
    );
  s.px("15,8 9,12", WHITE);
});
PROPS.mine_ore = draw(36, 34, (s) => {
  s.poly("3,31 5,18 14,9 26,10 33,20 33,31", "lilac", { lo: 5, hi: 2 });
  for (const [x, y] of pts("8,18 17,12 20,22 11,26 27,18")) {
    s.ell(x, y, x + 6, y + 5, "brass", { lo: 2 });
    s.px([[x + 2, y + 1]], WHITE);
  }
});
/** Upside-down jam jar with a bulb in it. */
PROPS.mine_lamp = draw(32, 32, (s) => {
  s.rect(15, 6, 16, 10, c("ink"));
  s.box(11, 10, 20, 13, "coral", 1, { lo: 1 });
  s.box(9, 13, 22, 25, "lamp", 2, { lo: 2, hi: 2 });
  s.rect(15, 14, 16, 20, WHITE);
});
/** Pit prop made from a street sign and two bed posts. */
PROPS.mine_brace = draw(32, 32, (s) => {
  s.box(3, 14, 7, 31, "wood", 0, { lo: 2 });
  s.box(24, 14, 28, 31, "wood", 0, { lo: 2 });
  s.box(0, 11, 31, 17, "gold", 1, { lo: 2 });
  for (const x of [3, 11, 19, 27])
    s.poly(
      [
        [x, 16],
        [x + 3, 12],
        [x + 5, 12],
        [x + 2, 16],
      ],
      flat(INK),
    );
});
PROPS.grow_lamp = draw(32, 32, (s) => {
  s.rect(6, 7, 7, 11, c("steel", 2));
  s.rect(24, 7, 25, 11, c("steel", 2));
  s.box(3, 11, 28, 15, "violet", 1, { lo: 2 });
  s.rect(5, 16, 26, 18, c("pink", 0));
  s.rect(7, 17, 24, 17, WHITE);
});
PROPS.wall_lamp = draw(32, 32, (s) => {
  s.rect(4, 12, 27, 13, c("steel", 2));
  s.rect(5, 14, 26, 17, c("lamp", 0));
  s.rect(5, 17, 26, 17, c("lamp", 2));
});
/** Sheepish motivational poster and a memo, pinned where a vent used to be. */
PROPS.wall_vent = draw(32, 32, (s) => {
  s.box(3, 12, 17, 24, "coral", 0, { lo: 1, hi: 0 });
  s.rect(5, 14, 15, 22, c("pink", 0));
  s.px("8,16 12,16 8,17 12,17 7,19 8,20 9,20 10,20 11,20 12,20 13,19", INK);
  s.rect(21, 13, 28, 23, WHITE);
  s.rect(23, 16, 26, 16, INK);
  s.rect(23, 18, 25, 18, INK);
  s.rect(24, 12, 25, 13, c("coral"));
});
PROPS.boulder = draw(38, 34, (s) => {
  s.poly("2,31 4,16 13,6 27,7 35,18 35,31", "bluff", { lo: 5, hi: 2 });
  s.poly("13,6 27,7 23,14 9,14", flat(c("bluff", 0)));
  s.rect(5, 20, 29, 21, c("gold", 0));
  s.rect(5, 25, 29, 26, c("bluff", 2));
});
/** Pincushion cactus, pins and all. */
PROPS.desert_bloom = draw(32, 36, (s) => {
  s.ell(5, 12, 26, 33, "leaf", { lo: 4, hi: 2 });
  for (const x of [11, 16, 21])
    s.line(
      [
        [x, 13],
        [x + (x < 16 ? -2 : x > 16 ? 2 : 0), 32],
      ],
      flat(c("leaf", 2)),
      1,
    );
  for (const [x, y] of pts("8,18 13,21 19,17 23,23 15,28 9,26"))
    s.px(
      [
        [x, y],
        [x + 1, y - 1],
      ],
      WHITE,
    );
  s.ell(10, 4, 21, 14, "pink", { lo: 2 });
  s.ell(13, 6, 18, 10, "gold", { lo: 1 });
});

/** Mine head: a winding gear made from a bicycle wheel. */
PROPS.mine_entrance = draw(80, 92, (s) => {
  s.poly("3,88 8,56 20,42 60,42 72,56 77,88", "lilac", { lo: 6, hi: 2 });
  s.line("26,44 38,18", "wood", 4);
  s.line("54,44 42,18", "wood", 4);
  s.ell(22, 1, 58, 35, "steel", { lo: 2 });
  s.part(
    s.mask((d) => d.ellipse([26, 5, 54, 31])),
    flat(c("ink")),
  );
  for (const p of ["40,5 40,31", "27,18 53,18", "31,9 49,27", "49,9 31,27"])
    s.line(p, flat(c("steel", 0)), 1);
  s.ell(36, 14, 44, 22, "gold", { lo: 2 });
  s.box(18, 46, 62, 88, "ink", 0, { lo: 0, hi: 0 });
  for (let i = 0; i < 4; i++)
    s.rect(
      24 + i * 3,
      84 - i * 7,
      56 - i * 3,
      86 - i * 7,
      c("lilac", i > 1 ? 2 : 1),
    );
  s.box(13, 46, 20, 88, "wood", 1, { lo: 2 });
  s.box(60, 46, 67, 88, "wood", 1, { lo: 2 });
  s.box(9, 41, 71, 49, "gold", 2, { lo: 2 });
  for (const x of [14, 26, 38, 50, 62])
    s.poly(
      [
        [x - 3, 47],
        [x + 1, 43],
        [x + 5, 43],
        [x + 1, 47],
      ],
      flat(INK),
    );
  s.box(36, 50, 44, 58, "lamp", 2, { lo: 1 });
});

/** Cave mouth with boulder teeth and two lantern eyes. */
PROPS.cave_mouth = draw(84, 72, (s) => {
  s.poly("2,69 6,40 18,16 38,4 54,6 70,20 79,44 82,69", "violet", {
    lo: 8,
    hi: 2,
  });
  s.poly("18,16 38,4 54,6 46,18 26,22", flat(c("violet", 0)));
  s.part(
    s.mask((d) => d.dome([18, 28, 66, 108], 69)),
    "ink",
    { lo: 0, hi: 0, base: 2 },
  );
  s.part(
    s.mask((d) => d.dome([24, 36, 60, 110], 69)),
    flat(c("ink")),
  );
  for (const x of [22, 32, 44, 54])
    s.poly(
      [
        [x, 32 + Math.abs(x - 40) / 4],
        [x + 8, 32 + Math.abs(x - 36) / 4],
        [x + 4, 44],
      ],
      "violet",
      { lo: 2 },
    );
  for (const x of [20, 54]) {
    s.line(
      [
        [x + 5, 12],
        [x + 5, 18],
      ],
      flat(INK),
      1,
    );
    s.box(x, 18, x + 9, 28, "lamp", 2, { lo: 2 });
    s.rect(x, 17, x + 9, 18, c("ink"));
  }
  for (const [x, w] of [
    [4, 13],
    [36, 11],
    [66, 12],
  ]) {
    s.ell(x, 4 + Math.abs(x - 36), x + w, 11 + Math.abs(x - 36), "moss", {
      lo: 2,
    });
  }
});

/** MegaCorp's front door: a revolving door under a permanent smile. */
PROPS.megacorp = draw(92, 108, (s) => {
  s.box(8, 20, 84, 104, "violet", 3, { lo: 5, hi: 2 });
  for (const x of [13, 69]) {
    for (const y of [44, 60, 76])
      s.box(x, y, x + 9, y + 10, "window", 0, { lo: 2 });
  }
  s.box(2, 34, 90, 40, "cream", 1, { lo: 2 });
  // Sign: a face that has been told to smile.
  s.ell(28, 0, 64, 36, "gold", { lo: 4, hi: 2 });
  s.eyes(38, 51, 11, 7, 3);
  s.part(
    s.mask((d) => {
      d.ellipse([36, 14, 56, 29]);
      d.cut([34, 8, 58, 23]);
    }),
    flat(INK),
  );
  s.rect(25, 42, 67, 49, c("coral"));
  s.art(
    28,
    43,
    [
      "a.a.aaa.aaa.aaa",
      "aaa.aa..a...a.a",
      "a.a.a...a.a.aaa",
      "a.a.aaa.aaa.a.a",
    ],
    { a: WHITE },
  );
  s.art(
    48,
    43,
    [
      "aaa.aaa.aaa.aaa",
      "a...a.a.a.a.a.a",
      "a...a.a.aa..aaa",
      "aaa.aaa.a.a.a..",
    ],
    {
      a: WHITE,
    },
  );
  // Revolving door.
  s.box(27, 51, 65, 104, "steel", 2, { lo: 3 });
  s.box(31, 55, 61, 101, "ink", 2, { lo: 0, hi: 0 });
  s.poly("46,55 61,58 61,99 46,101", "glass", { lo: 2 });
  s.poly("31,58 45,55 45,101 31,99", "glass", { lo: 2, base: 0 });
  s.rect(45, 53, 46, 102, c("steel", 0));
  s.rect(40, 74, 42, 82, c("gold"));
  s.rect(50, 74, 52, 82, c("gold"));
  s.box(20, 103, 72, 107, "coral", 1, { lo: 1 });
});

/** Ironing-board workbench. */
PROPS.bench = draw(40, 34, (s) => {
  s.line("10,16 28,32", "steel", 2);
  s.line("30,16 12,32", "steel", 2);
  s.poly("1,15 6,10 37,10 39,13 37,17 6,18", "sky", { lo: 2 });
  s.px("10,13 16,12 22,14 28,12 34,13", WHITE);
  s.box(8, 3, 14, 11, "coral", 1, { lo: 1 });
  s.line("10,3 9,0", "steel", 1);
  s.line("12,3 13,0", "gold", 1);
  s.box(22, 5, 33, 11, "wood", 1, { lo: 2 });
  s.rect(26, 7, 29, 8, c("gold"));
});

PROPS.barrel = draw(30, 34, (s) => {
  s.box(3, 4, 26, 32, "violet", 5, { lo: 4, hi: 2 });
  s.rect(3, 11, 26, 12, c("gold"));
  s.rect(3, 24, 26, 25, c("gold"));
  s.ell(5, 2, 24, 9, "sky", { lo: 1 });
});
PROPS.terminal = draw(34, 40, (s) => {
  s.box(4, 2, 29, 25, "cream", 3, { lo: 3 });
  s.box(7, 5, 24, 18, "ink", 2, { lo: 0, hi: 0 });
  s.px(
    "10,8 11,8 12,8 10,11 11,11 12,11 13,11 14,11 10,14 11,14",
    c("lime", 0),
  );
  s.box(1, 26, 32, 32, "cream", 1, { lo: 2 });
  for (const x of range(4, 28, 4)) s.rect(x, 28, x + 1, 29, c("cream", 2));
  s.box(8, 32, 25, 38, "wood", 0, { lo: 2 });
});

/** Dish-brush weeds and grass. */
PROPS.grass_blades = draw(32, 20, (s) => {
  s.poly("15,18 8,7 13,13", "leaf2", { lo: 1 });
  s.poly("15,18 15,3 18,13", "leaf2", { lo: 1 });
  s.poly("16,18 24,8 19,16", "leaf2", { lo: 1 });
});
PROPS.weeds_blades = draw(32, 34, (s) => {
  for (const [x, top, name] of [
    [8, 9, "pink"],
    [16, 3, "violet"],
    [24, 11, "gold"],
  ]) {
    s.line(
      [
        [x, top + 4],
        [16 + (x - 16) / 2, 32],
      ],
      "leaf",
      2,
    );
    s.box(x - 2, top, x + 3, top + 10, name, 2, { lo: 2 });
  }
  s.poly("15,32 5,23 9,31", "leaf", { lo: 1 });
  s.poly("17,32 28,24 23,31", "leaf", { lo: 1 });
});
/** Low weed mat, laid over the meadow. */
PROPS.weeds_few = draw(32, 32, (s) => {
  const mat = { b: c("leaf"), d: c("leaf", 2) };
  s.art(
    13,
    17,
    ["..b..b..", "b.b.bb.b", ".bb.b.b.", "..bbbb..", "...dd..."],
    mat,
  );
  s.art(25, 4, ["..b..", "b.b.b", ".bbb.", "..d.."], mat);
});
PROPS.weeds = draw(32, 32, (s) => {
  const mat = { a: h("ffb9a6"), b: c("leaf"), d: c("leaf", 2) };
  const tuft = ["..b..b..", "b.b.bb.b", ".bb.b.b.", "..bbbb..", "...dd..."];
  s.art(3, 5, tuft, mat);
  s.art(19, 12, tuft, mat);
  s.art(7, 21, tuft, mat);
});
PROPS.weeds_dense = draw(32, 32, (s) => {
  s.over(PROPS.weeds());
  const tuft = ["..b...", "b.b.b.", ".bbb..", "..d..."];
  for (const [x, y] of pts("13,2 24,4 1,14 23,23 15,26"))
    s.art(x, y, tuft, { b: c("leaf", 0), d: c("leaf", 2) });
  s.px("5,5 21,12 9,21 26,24", c("gold", 0));
});
PROPS.scrub = draw(32, 32, (s) => {
  const tuft = ["..b..a..", "a.b.ab.a", ".ab.b.b.", "..bbbb..", "...dd..."];
  const key = { a: c("lime", 0), b: c("lime"), d: c("lime", 2) };
  s.art(4, 6, tuft, key);
  s.art(18, 19, tuft, key);
});
PROPS.scrub_dense = draw(32, 32, (s) => {
  s.over(PROPS.scrub());
  s.over(PROPS.scrub(), 12, -4);
  s.over(PROPS.scrub(), -3, 9);
});
PROPS.pebbles = draw(32, 32, (s) => {
  for (const [x, y, w] of pts("5,8,6 13,12,4 20,21,7"))
    s.ell(x, y, x + w, y + 4, "sky", { lo: 1 });
});
PROPS.flagstones = draw(32, 32, (s) => {
  for (const [x0, y0, x1, y1] of pts("1,1,30,14 1,17,13,30 16,17,30,30"))
    s.box(x0, y0, x1, y1, "sky", 3, { lo: 2, base: 1 });
  s.recolor([
    [c("sky", 0), h("7fb4c8")],
    [c("sky"), h("5f9ab4")],
    [c("sky", 2), h("47809e")],
  ]);
});
PROPS.ore_seam = draw(32, 32, (s) => {
  s.line("0,14 9,11 20,17 31,14", flat(c("brass")), 4);
  s.line("0,13 9,10 20,16 31,13", flat(c("gold", 0)), 1);
  for (const [x, y] of pts("6,5 23,24 13,24"))
    s.ell(x, y, x + 3, y + 2, "gold", { lo: 1 });
});
PROPS.mine_grit = draw(32, 32, (s) => {
  for (const [x, y, w] of pts("5,6,5 18,10,7 9,21,6 23,24,4"))
    s.ell(x, y, x + w, y + 3, "lilac", { lo: 1 });
});
PROPS.mine_slabs = draw(32, 32, (s) => {
  for (const [x0, y0, x1, y1] of pts("2,3,15,13 18,6,30,17 6,17,20,28"))
    s.box(x0, y0, x1, y1, "lilac", 3, { lo: 2 });
});
PROPS.waste_cracks = draw(32, 32, (s) => {
  const line = flat(h("d98560"));
  s.line("2,7 11,11 14,19 25,23 30,21", line, 1);
  s.line("11,11 20,6", line, 1);
  s.line("3,8 11,12", flat(c("waste", 0)), 1);
});
PROPS.waste_ripple = draw(32, 32, (s) => {
  for (const [x, y] of pts("3,8 14,14 5,23")) {
    s.line(
      [
        [x, y],
        [x + 5, y - 2],
        [x + 13, y],
      ],
      flat(c("waste", 0)),
      2,
    );
    s.line(
      [
        [x + 2, y + 2],
        [x + 13, y + 2],
      ],
      flat(h("d98560")),
      1,
    );
  }
});
PROPS.road_crack = draw(32, 32, (s) => {
  s.line("3,16 9,19 15,14 24,16 28,12", flat(h("43335f")), 1);
  s.line("9,19 11,25", flat(h("43335f")), 1);
  s.ell(20, 20, 27, 24, flat(c("leaf", 2)));
  s.ell(20, 19, 26, 22, flat(c("leaf")));
});
/** Scattered petals for the flowery cells. */
PROPS.petals = draw(32, 32, (s) => {
  const flower = [".aa.", "abba", "abba", ".aa.", ".dd."];
  const leaf = c("leaf");
  for (const [x, y, name] of [
    [4, 5, "cream"],
    [14, 2, "gold"],
    [22, 9, "cream"],
    [9, 15, "violet"],
    [19, 20, "cream"],
    [26, 24, "gold"],
    [3, 24, "violet"],
  ])
    s.art(x, y, flower, { a: c(name, 0), b: c("gold"), d: leaf });
});
PROPS.skylight = draw(32, 32, (s) => {
  s.box(4, 6, 28, 25, "cream", 2, { lo: 2 });
  s.box(7, 9, 25, 22, "glass", 0, { lo: 2, hi: 2 });
  s.rect(15, 9, 16, 22, c("cream"));
});
/** Rooftop satellite dish made from a wok. */
PROPS.roof_dish = draw(32, 32, (s) => {
  s.rect(15, 18, 17, 27, c("ink"));
  s.box(10, 26, 22, 28, "ink", 1, { lo: 1 });
  s.ell(5, 4, 25, 21, "steel", { lo: 3, hi: 2 });
  s.ell(9, 7, 21, 17, "iron", { lo: 0, hi: 0 });
  s.line("15,12 25,5", "coral", 2);
});
/** Headstone with a dented saucepan set on top. */
PROPS.gravestone = draw(32, 40, (s) => {
  s.box(6, 13, 26, 37, "lilac", 7, { lo: 4, hi: 2 });
  s.rect(10, 23, 20, 24, c("lilac", 2));
  s.rect(10, 27, 17, 28, c("lilac", 2));
  s.poly("9,4 22,4 24,14 7,14", "coral", { lo: 2 });
  s.box(5, 13, 26, 15, "cream", 1, { lo: 1, hi: 0 });
  s.box(23, 6, 31, 8, "ink", 1, { lo: 1 });
  s.ell(2, 32, 12, 39, "leaf", { lo: 2 });
  s.ell(20, 33, 30, 39, "leaf", { lo: 2 });
});
