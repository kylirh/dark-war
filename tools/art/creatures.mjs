/**
 * Everyone in Dark War, drawn at game size. Each one is made out of something
 * else: the player wears a saucepan, the guard is a filing cabinet.
 */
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

/** Idle drawings by name. */
const DRAW = {};

function legs(s, x1, x2, y, ramp, step = 0, w = 5) {
  for (const [i, x] of [...[x1, x2].entries()]) {
    let up = (step === 1 && i === 0) || (step === 2 && i === 1) ? 2 : 0;
    s.box(x, y - up, x + w - 1, y + 6 - up, ramp, 1);
  }
}

function player(face, step) {
  let s = new S(48, 48);
  let b = step ? 1 : 0;
  let side = ["left", "right"].includes(face);
  if (side) {
    s.poly(
      [
        [17, 24 - b],
        [4, 21 + b],
        [7, 25 + b],
        [3, 29 + b],
        [17, 28 - b],
      ],
      "teal",
      { lo: 1 },
    );
    for (const [i, x] of [...[18, 25].entries()]) {
      let dx = { 0: 0, 1: [-3, 3][i], 2: [3, -3][i] }[step];
      s.box(
        x + dx,
        38 - (step && i === step - 1 ? 1 : 0),
        x + dx + 6,
        44,
        "iron",
        1,
      );
    }
    s.poly(
      [
        [18, 26 - b],
        [29, 26 - b],
        [33, 39 - b],
        [14, 39 - b],
      ],
      "gold",
      { lo: 3 },
    );
    s.rect(21, 35 - b, 26, 35 - b, c("gold", 2));
    s.px(
      [
        [23, 36 - b],
        [24, 36 - b],
      ],
      c("gold", 2),
    );
    s.box(21, 29 - b, 26, 36 - b, "gold", 1, { lo: 1 });
    s.ell(21, 34 - b, 26, 38 - b, "cream", { lo: 1 });
    s.ell(13, 12 - b, 33, 27 - b, "skinA", { lo: 2 });
    s.rect(27, 18 - b, 28, 21 - b, INK);
    s.px(
      [
        [31, 18 - b],
        [31, 19 - b],
        [31, 20 - b],
        [31, 21 - b],
      ],
      INK,
    );
    s.px(
      [
        [25, 23 - b],
        [26, 23 - b],
      ],
      c("pink"),
    );
    s.box(15, 24 - b, 29, 28 - b, "teal", 2, { lo: 1 });
    s.box(1, 5 - b, 15, 8 - b, "ink", 1, { lo: 1 });
    s.px(
      [
        [3, 6 - b],
        [4, 6 - b],
      ],
      c("cream"),
    );
    s.poly(
      [
        [15, 0 - b + 1],
        [30, 0 - b + 1],
        [34, 15 - b],
        [11, 15 - b],
      ],
      "coral",
      { lo: 3 },
    );
    s.rect(18, 4 - b, 19, 9 - b, WHITE);
    s.px(
      [
        [13, 7 - b],
        [15, 7 - b],
      ],
      c("steel", 0),
    );
    s.rect(17, 12 - b, 31, 12 - b, c("coral", 2));
    s.box(10, 14 - b, 35, 16 - b, "cream", 1, { lo: 1, hi: 0 });
    s.px(
      [
        [29, 9 - b],
        [30, 9 - b],
        [30, 10 - b],
      ],
      INK,
    );
    return face === "left" ? flip(s) : s;
  }
  if (face === "down") {
    legs(s, 17, 26, 38, "iron", step, 6);
    s.poly(
      [
        [17, 26 - b],
        [31, 26 - b],
        [35, 40 - b],
        [13, 40 - b],
      ],
      "gold",
      { lo: 3 },
    );
    s.rect(24, 29 - b, 24, 39 - b, c("gold", 2));
    s.px(
      [
        [22, 31 - b],
        [22, 35 - b],
      ],
      INK,
    );
    s.box(27, 32 - b, 31, 36 - b, "pink", 0, { lo: 1 });
    s.px(
      [
        [26, 33 - b],
        [32, 35 - b],
        [29, 31 - b],
        [28, 37 - b],
      ],
      WHITE,
    );
    s.box(11, 28 - b, 15, 35 - b, "gold", 2, { lo: 1 });
    s.box(33, 28 - b, 37, 35 - b, "gold", 2, { lo: 1 });
    s.ell(11, 33 - b, 15, 37 - b, "cream", { lo: 1 });
    s.ell(33, 33 - b, 37, 37 - b, "cream", { lo: 1 });
    s.ell(13, 11 - b, 35, 27 - b, "skinA", { lo: 2 });
    s.eyes(19, 28, 18 - b, 4);
    s.px(
      [
        [19, 18 - b],
        [28, 18 - b],
      ],
      c("steel", 0),
    );
    s.px(
      [
        [17, 23 - b],
        [18, 23 - b],
        [30, 23 - b],
        [31, 23 - b],
      ],
      c("coral"),
    );
    s.px(
      [
        [23, 23 - b],
        [24, 23 - b],
        [25, 23 - b],
      ],
      c("skinA", 2),
    );
    s.box(15, 25 - b, 33, 28 - b, "teal", 2, { lo: 1 });
    s.poly(
      [
        [15, 27 - b],
        [20, 27 - b],
        [18, 35 - b],
        [14, 34 - b],
      ],
      "teal",
      { lo: 1 },
    );
  } else {
    legs(s, 17, 26, 38, "iron", step, 6);
    s.poly(
      [
        [17, 26 - b],
        [31, 26 - b],
        [35, 40 - b],
        [13, 40 - b],
      ],
      "gold",
      { lo: 3 },
    );
    s.rect(24, 34 - b, 24, 39 - b, c("gold", 2));
    s.box(11, 28 - b, 15, 35 - b, "gold", 2, { lo: 1 });
    s.box(33, 28 - b, 37, 35 - b, "gold", 2, { lo: 1 });
    s.ell(11, 33 - b, 15, 37 - b, "cream", { lo: 1 });
    s.ell(33, 33 - b, 37, 37 - b, "cream", { lo: 1 });
    s.ell(13, 11 - b, 35, 27 - b, "ink", { lo: 0 });
    s.box(15, 24 - b, 33, 28 - b, "teal", 2, { lo: 1 });
    s.poly(
      [
        [25, 26 - b],
        [31, 26 - b],
        [33, 37 - b],
        [27, 36 - b],
      ],
      "teal",
      { lo: 1 },
    );
  }
  if (face === "down") {
    s.box(33, 4 - b, 46, 7 - b, "ink", 1, { lo: 1 });
    s.px(
      [
        [43, 5 - b],
        [44, 5 - b],
      ],
      c("cream"),
    );
  }
  s.poly(
    [
      [16, 1 - b],
      [32, 1 - b],
      [36, 15 - b],
      [12, 15 - b],
    ],
    "coral",
    { lo: 3 },
  );
  s.rect(18, 4 - b, 19, 9 - b, WHITE);
  s.px([[18, 11 - b]], WHITE);
  s.rect(15, 12 - b, 33, 12 - b, c("coral", 2));
  s.px(
    [
      [28, 5 - b],
      [29, 5 - b],
      [29, 6 - b],
    ],
    INK,
  );
  s.box(11, 14 - b, 37, 16 - b, "cream", 1, { lo: 1, hi: 0 });
  if (face === "up") {
    s.box(21, 4 - b, 26, 15 - b, "ink", 1, { lo: 1 });
    s.px(
      [
        [23, 12 - b],
        [24, 12 - b],
      ],
      c("cream"),
    );
  }
  return s;
}

DRAW["marda"] = () => {
  let s = new S(48, 56);
  legs(s, 18, 25, 46, "wood", 0, 5);
  s.poly("18,29 30,29 33,48 15,48", "violet", { lo: 3 });
  s.rect(20, 29, 21, 34, c("violet", 0));
  s.rect(27, 29, 28, 34, c("violet", 0));
  s.box(20, 34, 28, 41, "violet", 1, { lo: 1 });
  s.px("22,36 24,37 26,36", c("gold"));
  s.line("16,32 13,41", "cream", 4);
  s.line("32,32 36,39", "cream", 4);
  s.ell(11, 39, 15, 43, "skinC", { lo: 1 });
  s.ell(34, 37, 38, 41, "skinC", { lo: 1 });
  s.line("37,24 37,47", "wood", 2);
  s.poly("33,20 41,20 41,26 37,28 33,26", "steel", { lo: 1 });
  s.ell(15, 15, 33, 31, "skinC", { lo: 2 });
  s.eyes(19, 27, 22, 4);
  s.px("22,28 23,29 24,29 25,28", c("cream"));
  s.ell(16, 26, 18, 28, "pink", { lo: 0, hi: 0 });
  s.ell(30, 26, 32, 28, "pink", { lo: 0, hi: 0 });
  s.poly("18,4 30,4 38,18 10,18", "gold", { lo: 3 });
  for (const x of [16, 24, 31]) {
    s.line(
      [
        [21 + Math.floor((x - 16) / 3), 5],
        [x, 17],
      ],
      flat(c("gold", 0)),
      1,
    );
  }
  s.rect(18, 3, 30, 4, c("coral"));
  s.rect(10, 18, 38, 19, c("coral"));
  for (const x of range(10, 39, 3)) {
    s.px(
      [
        [x, 20],
        [x, 21],
        [x + 1, 20],
      ],
      c("cream"),
    );
  }
  return s;
};

DRAW["bram"] = () => {
  let s = new S(48, 52);
  legs(s, 15, 27, 44, "ink", 0, 7);
  s.box(10, 26, 38, 46, "teal", 7, { lo: 3 });
  s.poly("16,30 32,30 34,46 14,46", "wood", { lo: 2 });
  s.rect(18, 38, 30, 38, c("wood", 2));
  s.box(20, 39, 28, 44, "wood", 1, { lo: 1 });
  s.box(7, 28, 13, 39, "teal", 3, { lo: 1 });
  s.box(35, 28, 41, 39, "teal", 3, { lo: 1 });
  s.ell(7, 37, 13, 42, "skinB", { lo: 1 });
  s.ell(35, 37, 41, 42, "skinB", { lo: 1 });
  s.ell(12, 11, 36, 32, "skinB", { lo: 2 });
  s.part(
    s.mask((d) =>
      d.polygon("11,20 15,24 33,24 37,20 36,33 31,40 24,43 17,40 12,33"),
    ),
    "coral",
    { lo: 3, hi: 2 },
  );
  for (const p of [
    pts("17,30 19,37"),
    pts("24,32 24,40"),
    pts("31,29 29,37"),
  ]) {
    s.line(p, flat(c("coral", 2)), 1);
  }
  s.rect(21, 29, 27, 30, INK);
  s.rect(22, 29, 26, 29, WHITE);
  s.eyes(17, 29, 19, 4);
  s.ell(20, 20, 28, 27, "pink", { lo: 2 });
  let m = s.mask((d) => d.dome([10, 3, 38, 31]));
  s.part(m, "cream", { lo: 2 });
  for (const x of range(10, 39)) {
    for (const y of range(3, 18)) {
      if (s.has(m, x, y) && Math.floor((y - 3) / 3) % 2 === 1) {
        s.px([[x, y]], c("coral", x > 33 ? 2 : 1));
      }
    }
  }
  s.box(9, 16, 39, 19, "teal", 1, { lo: 1 });
  s.ell(20, 0, 28, 7, "gold", { lo: 2 });
  return s;
};

DRAW["toaster"] = () => {
  const up = 5;
  let s = new S(48, 48);
  s.line("8,39 4,36 6,31 3,27", "ink", 2);
  s.rect(1, 24, 5, 27, c("ink"));
  s.px("2,22 2,23 4,22 4,23", c("gold"));
  for (const x of [15, 28]) {
    s.box(x, 18 - up, x + 6, 28, "wood", 2, { lo: 1 });
    s.rect(x + 1, 19 - up, x + 4, 24, c("cream"));
  }
  s.ell(13, 38, 20, 45, "ink", { lo: 1 });
  s.ell(29, 38, 36, 45, "ink", { lo: 1 });
  s.px("16,41 32,41", c("gold"));
  s.box(8, 20, 40, 41, "mint", 7, { lo: 3 });
  s.rect(13, 22, 22, 23, c("ink"));
  s.rect(26, 22, 35, 23, c("ink"));
  s.box(12, 27, 36, 36, "ink", 3, { lo: 0, hi: 0 });
  s.eyes(17, 29, 29, 5, 3, GLOW);
  s.px("22,33 23,34 24,34 25,33", GLOW);
  s.rect(41, 26, 42, 34, c("steel", 2));
  s.box(41, 27, 45, 30, "coral", 1, { lo: 1 });
  s.rect(12, 38, 36, 38, c("mint", 0));
  return s;
};

DRAW["cybercop"] = () => {
  let s = new S(56, 64);
  for (const x of [16, 32]) {
    s.box(x, 54, x + 8, 61, "ink", 1, { lo: 1 });
  }
  s.box(12, 12, 44, 57, "steel", 2, { lo: 4 });
  s.box(22, 4, 34, 12, "coral", 4, { lo: 2 });
  s.rect(25, 6, 26, 9, WHITE);
  s.rect(20, 11, 36, 12, c("ink"));
  s.rect(15, 16, 41, 26, c("ink"));
  s.rect(18, 18, 23, 21, c("gold", 0));
  s.rect(33, 18, 38, 21, c("gold", 0));
  s.rect(21, 19, 22, 21, c("coral", 2));
  s.rect(34, 19, 35, 21, c("coral", 2));
  s.px(
    "20,18 21,18 22,18 23,18 22,19 23,19 33,18 34,18 35,18 36,18 33,19 34,19",
    c("ink"),
  );
  for (const [i, x] of [...range(17, 39, 6).entries()]) {
    s.poly(
      [
        [x, 27],
        [x + 4, 27],
        [x + 2, 23],
      ],
      "paper",
      { lo: 0, hi: 0 },
    );
  }
  s.box(13, 27, 43, 34, "steel", 1, { lo: 2 });
  s.rect(24, 30, 32, 31, c("ink"));
  for (const y of [36, 46]) {
    s.box(15, y, 41, y + 8, "steel", 1, { lo: 2 });
    s.rect(24, y + 4, 32, y + 5, c("ink"));
    s.rect(19, y + 2, 37, y + 2, c("steel", 0));
  }
  s.rect(18, 37, 23, 40, c("gold"));
  s.rect(19, 38, 22, 38, INK);
  s.line("44,30 51,34 50,42", "iron", 4);
  s.box(46, 41, 54, 45, "wood", 1, { lo: 1 });
  s.box(44, 46, 55, 49, "coral", 0, { lo: 1 });
  s.line("12,30 5,35 5,43", "iron", 4);
  s.ell(1, 41, 9, 48, "iron", { lo: 2 });
  return s;
};

DRAW["giant-spider"] = () => {
  let s = new S(64, 52);
  for (const p of [
    pts("28,30 12,18 4,44"),
    pts("28,32 18,26 13,48"),
    pts("30,30 22,14 16,20"),
    pts("36,30 52,18 60,44"),
    pts("36,32 46,26 51,48"),
    pts("34,30 44,14 50,22"),
  ]) {
    s.line(p, "iron", 2);
    let [x, y] = p[1];
    s.ell(x - 2, y - 2, x + 2, y + 2, "brass", { lo: 1 });
    [x, y] = p[2];
    s.rect(x - 2, y, x + 2, y + 1, c("ink"));
  }
  s.ell(21, 20, 43, 38, "iron", { lo: 3 });
  s.rect(25, 23, 27, 24, c("iron", 0));
  s.line("32,24 32,14", "iron", 3);
  s.poly("27,9 37,9 47,31 17,31", "coral", { lo: 4 });
  s.box(28, 5, 36, 10, "ink", 1, { lo: 1 });
  s.ell(17, 27, 47, 36, "lamp", { lo: 1 });
  s.eyes(25, 36, 29, 5, 3);
  s.px("25,29 36,29", WHITE);
  return s;
};

DRAW["wild-dog"] = () => {
  let s = new S(52, 44);
  s.line("12,26 3,7", "wood", 3);
  s.rect(1, 4, 5, 8, c("coral"));
  for (const x of [14, 20, 32, 38]) {
    s.box(x, 35, x + 4, 41, "cream", 1, { lo: 1 });
  }
  let m = s.mask((d) => [
    ...[d.rounded_rectangle([8, 17, 42, 37], 9)],
    ...range(8, 38, 4).map((x) =>
      d.polygon([
        [x, 30],
        [x + 5, 30],
        [x + 2 + ((x % 3) - 1), 41],
      ]),
    ),
  ]);
  s.part(m, "cream", { lo: 2 });
  for (const x of range(11, 40, 4)) {
    s.line(
      [
        [x, 20 + (x % 3)],
        [x - 1, 36 - (x % 5)],
      ],
      flat(c("cream", 2)),
      1,
    );
  }
  m = s.mask((d) => [
    ...[d.ellipse([27, 8, 49, 29])],
    ...[26, 30, 40, 44].map((x) =>
      d.polygon([
        [x, 20],
        [x + 5, 20],
        [x + 2, 32],
      ]),
    ),
  ]);
  s.part(m, "cream", { lo: 2 });
  for (const p of [pts("32,10 30,24"), pts("37,9 36,17"), pts("42,10 45,24")]) {
    s.line(p, flat(c("cream", 2)), 1);
  }
  s.box(40, 20, 47, 24, "ink", 2, { lo: 0 });
  s.px("41,20 42,20", c("ink", 0));
  s.rect(41, 26, 44, 30, c("pink"));
  s.px("44,30 44,29", c("pink", 2));
  s.rect(36, 18, 37, 20, INK);
  s.rect(26, 24, 31, 26, c("teal"));
  s.px("29,27 30,27 29,28", c("gold"));
  return s;
};

DRAW["rat"] = () => {
  let s = new S(48, 36);
  s.line("10,26 4,30 1,26 3,21", "pink", 2);
  for (const x of [14, 24, 33]) {
    s.box(x, 28, x + 4, 33, "pink", 1, { lo: 1 });
  }
  s.ell(26, 13, 45, 31, "plum", { lo: 2 });
  s.ell(28, 7, 35, 15, "pink", { lo: 1 });
  s.ell(36, 8, 42, 15, "pink", { lo: 1 });
  s.rect(37, 18, 38, 21, INK);
  s.px([[37, 18]], WHITE);
  s.rect(44, 23, 46, 25, c("coral"));
  s.rect(41, 28, 42, 30, WHITE);
  s.box(7, 9, 29, 30, "steel", 3, { lo: 3 });
  s.rect(11, 10, 25, 29, c("coral"));
  s.rect(11, 16, 25, 23, c("cream"));
  s.rect(23, 10, 25, 29, c("coral", 2));
  s.rect(23, 16, 25, 23, c("cream", 2));
  s.rect(11, 10, 12, 15, c("coral", 0));
  s.ell(15, 17, 20, 22, "gold", { lo: 1 });
  s.line("7,9 4,3 14,5", "steel", 3);
  return s;
};

DRAW["icky-lump"] = () => {
  let s = new S(44, 40);
  let j = [h("d8f59a"), h("8ed08a"), h("3f9480")];
  let m = s.mask((d) => [
    d.ellipse([6, 8, 38, 38]),
    d.rounded_rectangle([3, 26, 41, 38], 6),
  ]);
  s.part(m, j, { lo: 3, hi: 2 });
  let i = h("5fae86");
  s.line("12,30 12,23 16,23 16,31 14,31 14,26", flat(c("steel")), 1);
  s.rect(20, 25, 30, 26, INK);
  s.px("19,24 31,24", INK);
  s.rect(22, 25, 23, 26, WHITE);
  s.line("22,35 33,31", flat(c("gold")), 2);
  s.px("34,31 35,30", INK);
  s.px("21,35 20,35", c("pink"));
  s.ell(12, 13, 20, 22, "paper", { lo: 1, hi: 0 });
  s.ell(23, 11, 33, 21, "paper", { lo: 1, hi: 0 });
  s.rect(16, 16, 18, 19, INK);
  s.rect(27, 14, 30, 18, INK);
  s.px("16,16 27,14", WHITE);
  s.rect(10, 11, 11, 12, WHITE);
  return s;
};

DRAW["snagglepuss"] = () => {
  let s = new S(52, 48);
  s.ell(2, 14, 20, 34, "wood", { lo: 3 });
  s.rect(8, 11, 13, 14, c("wood"));
  s.rect(7, 14, 14, 15, c("coral"));
  s.box(6, 22, 11, 27, "cream", 0, { lo: 1 });
  s.px("7,23 9,25 10,23", INK);
  s.line("18,38 8,43 3,39", "violet", 4);
  s.ell(15, 24, 39, 45, "violet", { lo: 3 });
  for (const y of [29, 33, 37]) {
    s.rect(34, y, 37, y + 1, c("violet", 2));
  }
  s.box(19, 40, 25, 45, "violet", 2, { lo: 1 });
  s.box(30, 40, 36, 45, "violet", 2, { lo: 1 });
  s.poly("15,16 17,4 25,11", "violet", { lo: 1 });
  s.poly("31,11 41,3 42,17", "violet", { lo: 2 });
  s.poly("18,11 18,7 21,11", "pink", { lo: 0, hi: 0 });
  s.poly("36,11 39,7 39,12", "pink", { lo: 0, hi: 0 });
  s.ell(13, 9, 44, 31, "violet", { lo: 3 });
  s.box(14, 15, 43, 21, "ink", 3, { lo: 0, hi: 0 });
  s.ell(18, 14, 25, 21, "gold", { lo: 0, hi: 0 });
  s.ell(32, 14, 39, 21, "gold", { lo: 0, hi: 0 });
  s.rect(21, 15, 22, 20, INK);
  s.rect(35, 15, 36, 20, INK);
  s.rect(27, 22, 30, 23, c("pink"));
  s.rect(21, 26, 37, 26, c("violet", 2));
  s.px("20,25 38,25", c("violet", 2));
  s.poly("32,26 37,26 35,34", "paper", { lo: 1, hi: 0 });
  s.px("23,27 24,27 24,28", WHITE);
  return s;
};

DRAW["flutterbang"] = (flap = 0) => {
  let s = new S(56, 48);
  for (const f of [0, 1]) {
    let t = new S(56, 48);
    // Wing tips move with the beat; the roots stay on the shoulders.
    const tip = (points) =>
      pts(points).map(([x, y]) => [x, x < 15 ? y + flap : y]);
    t.poly(tip("24,20 6,4 1,14 5,24 22,26"), "paper", { lo: 2 });
    t.poly(tip("23,26 6,27 8,37 22,31"), "paper", { lo: 2 });
    t.line(tip("20,20 7,9"), flat(c("coral", 0)), 1);
    t.line(tip("20,23 5,18"), flat(c("sky")), 1);
    t.line(tip("20,28 10,32"), flat(c("sky")), 1);
    t.px(tip("9,13 10,14 9,15 8,14"), c("coral"));
    if (f) {
      t = flip(t);
    }
    s.over(t);
  }
  s.line("21,38 18,44", "ink", 3);
  s.line("35,38 38,44", "ink", 3);
  s.ell(15, 7, 26, 17, "brass", { lo: 2 });
  s.ell(30, 7, 41, 17, "brass", { lo: 2 });
  s.rect(27, 5, 28, 11, c("ink"));
  s.box(25, 3, 30, 6, "coral", 1, { lo: 1 });
  s.ell(14, 12, 42, 40, "coral", { lo: 3 });
  s.ell(18, 16, 38, 36, "cream", { lo: 0, hi: 0 });
  for (const p of pts("28,17 28,34 19,26 36,26")) {
    s.px([p, [p[0] + 1, p[1]]], c("ink"));
  }
  s.eyes(23, 31, 21, 5);
  s.poly("21,19 26,21 26,20 21,18", "ink", { lo: 0, hi: 0 });
  s.poly("30,21 35,18 35,19 30,22", "ink", { lo: 0, hi: 0 });
  s.px("25,30 26,29 27,30 28,29 29,30 30,29 31,30", INK);
  return s;
};

DRAW["moppet"] = () => {
  let s = new S(52, 44);
  for (const x of [12, 19, 29, 35]) {
    s.box(x, 33, x + 5, 41, "sky", 1, { lo: 2 });
  }
  s.line("8,24 4,22 3,26 6,27", "sky", 2);
  s.ell(7, 9, 41, 38, "sky", { lo: 4, hi: 2 });
  s.rect(17, 11, 26, 12, INK);
  s.ell(18, 2, 26, 10, "gold", { lo: 1 });
  s.rect(17, 11, 26, 12, INK);
  s.px("21,5 23,5 21,7 23,7", c("gold", 2));
  s.poly("28,13 32,5 37,13", "sky", { lo: 1 });
  s.poly("37,13 43,7 43,16", "sky", { lo: 1 });
  s.box(28, 15, 45, 21, "ink", 2, { lo: 0, hi: 0 });
  s.poly("28,16 22,13 23,18 20,21 28,20", "ink", { lo: 0, hi: 0 });
  s.rect(32, 16, 34, 19, WHITE);
  s.rect(40, 16, 42, 19, WHITE);
  s.rect(33, 17, 34, 19, INK);
  s.rect(41, 17, 42, 19, INK);
  s.ell(36, 21, 47, 30, "sky", { lo: 2 });
  s.rect(40, 24, 40, 26, c("sky", 2));
  s.rect(43, 24, 43, 26, c("sky", 2));
  s.line("12,20 15,24 13,27 17,31", flat(c("sky", 2)), 1);
  for (const [x, y] of pts("13,15 24,24 16,33 33,31")) {
    s.px(
      [
        [x, y - 1],
        [x - 1, y],
        [x + 1, y],
        [x, y + 1],
      ],
      WHITE,
    );
    s.px([[x, y]], c("gold"));
  }
  return s;
};

DRAW["mutant"] = () => {
  let s = new S(48, 56);
  for (const x of [16, 27]) {
    s.box(x, 46, x + 5, 53, "ink", 1, { lo: 1 });
  }
  s.box(5, 20, 11, 33, "teal", 3, { lo: 2 });
  s.box(5, 28, 18, 33, "teal", 2, { lo: 2 });
  s.box(37, 15, 43, 29, "teal", 3, { lo: 2 });
  s.box(30, 24, 43, 29, "teal", 2, { lo: 2 });
  s.box(13, 4, 35, 42, "teal", 11, { lo: 4, hi: 2 });
  for (const [x, ys] of [
    [19, [8, 16, 30]],
    [29, [7, 31, 36]],
    [23, [5, 29]],
    [16, [22]],
  ]) {
    for (const y of ys) {
      s.px(
        [
          [x, y],
          [x, y + 1],
        ],
        c("cream"),
      );
    }
  }
  s.px("7,24 40,19 41,24", c("cream"));
  s.ell(21, 0, 29, 7, "pink", { lo: 1 });
  s.px("24,2 25,3", c("gold"));
  s.rect(18, 14, 23, 19, c("paper"));
  s.rect(27, 13, 33, 19, c("paper"));
  s.rect(20, 16, 22, 19, INK);
  s.rect(28, 16, 30, 19, INK);
  s.rect(18, 13, 23, 14, c("teal", 2));
  s.rect(27, 12, 33, 13, c("teal", 2));
  s.rect(21, 23, 30, 24, INK);
  s.px("23,23 28,23", WHITE);
  s.poly("14,29 23,29 25,32 27,29 34,29 34,34 14,34", "paper", { lo: 1 });
  s.poly("23,30 27,30 26,33 28,41 25,45 22,41 24,33", "coral", { lo: 1 });
  s.poly("12,38 22,38 22,42 28,42 28,38 36,38 33,50 15,50", "wood", { lo: 3 });
  s.box(10, 36, 21, 40, "wood", 1, { lo: 1 });
  s.box(29, 36, 38, 40, "wood", 1, { lo: 1 });
  return s;
};

DRAW["skulker"] = () => {
  let s = new S(48, 52);
  for (const x of [17, 27]) {
    s.box(x, 43, x + 4, 49, "coral", 1, { lo: 1 });
    s.rect(x, 48, x + 6, 49, c("cream"));
  }
  s.poly("10,20 38,20 35,45 13,45", "iron", { lo: 4 });
  for (const x of [16, 21, 27, 32]) {
    s.line(
      [
        [x, 24],
        [x + (x < 24 ? 1 : -1), 43],
      ],
      flat(x < 24 ? c("iron", 0) : c("iron", 2)),
      1,
    );
  }
  s.rect(11, 16, 37, 22, c("ink", 2));
  s.ell(15, 15, 21, 21, "gold", { lo: 0, hi: 0 });
  s.ell(25, 15, 31, 21, "gold", { lo: 0, hi: 0 });
  s.rect(19, 16, 20, 20, INK);
  s.rect(29, 16, 30, 20, INK);
  s.poly("6,15 40,7 42,12 8,20", "steel", { lo: 2 });
  s.poly("10,13 20,4 32,3 37,8", "steel", { lo: 1 });
  s.line("20,4 20,0 27,-1 28,3", "ink", 2);
  s.line("37,28 44,24 43,17", "iron", 4);
  s.ell(39, 9, 47, 18, "teal", { lo: 2 });
  s.poly("41,9 45,9 43,5", "lime", { lo: 0 });
  s.line("11,28 5,33", "iron", 4);
  s.poly("12,38 20,35 18,41", "gold", { lo: 1 });
  return s;
};

DRAW["zyth"] = () => {
  let s = new S(48, 58);
  for (const x of [17, 26]) {
    s.box(x, 48, x + 5, 55, "brass", 1, { lo: 1 });
  }
  s.poly("17,28 31,28 38,51 10,51", "plum", { lo: 4 });
  s.rect(24, 31, 24, 50, c("plum", 2));
  s.px("21,35 21,41 21,47", c("gold"));
  s.poly("16,27 24,35 18,38 12,31", "plum", { lo: 1, base: 1 });
  s.poly("32,27 24,35 30,38 36,31", "plum", { lo: 1 });
  s.line("13,33 8,43", "plum", 5);
  s.line("35,33 42,38", "plum", 5);
  s.box(40, 34, 46, 41, "mint", 1, { lo: 1 });
  s.rect(46, 36, 47, 37, c("coral"));
  s.box(41, 31, 44, 34, "coral", 0, { lo: 1 });
  let g = "glass";
  s.ell(9, 3, 39, 31, g, { lo: 3, hi: 2 });
  s.ell(11, 11, 37, 29, [h("58b8d4"), h("3fa0c8"), h("2f78ac")], {
    lo: 2,
    hi: 0,
  });
  s.box(15, 1, 33, 5, g, 2, { lo: 1 });
  s.box(15, 28, 33, 31, "brass", 1, { lo: 1 });
  s.poly("17,20 10,14 11,26", "coral", { lo: 1 });
  s.ell(15, 13, 33, 26, "coral", { lo: 2 });
  s.poly("21,14 25,9 28,14", "coral", { lo: 1 });
  s.ell(25, 15, 31, 21, "paper", { lo: 0, hi: 0 });
  s.rect(28, 17, 29, 19, INK);
  s.px("32,22 31,23", INK);
  s.rect(20, 16, 20, 23, c("cream"));
  s.rect(21, 15, 21, 23, c("cream"));
  s.px("35,14 34,11 35,9", WHITE);
  s.rect(13, 8, 14, 13, WHITE);
  return s;
};

DRAW["tri-corne"] = () => {
  let s = new S(84, 60);
  for (const x of [16, 26, 46, 56]) {
    s.box(x, 46, x + 7, 57, "ink", 1, { lo: 2 });
  }
  let m = s.mask((d) => [
    ...[d.rounded_rectangle([8, 16, 64, 46], 14)],
    ...range(8, 60, 6).map((x) =>
      d.polygon([
        [x, 38],
        [x + 8, 38],
        [x + 4, 54 - (x % 3) * 2],
      ]),
    ),
  ]);
  s.part(m, "violet", { lo: 4, hi: 2 });
  for (const [i, [x, r]] of [
    ...[
      [18, "pink"],
      [27, "cream"],
      [36, "gold"],
      [45, "cream"],
    ].entries(),
  ]) {
    for (const y of range(16, 52)) {
      for (const xx of range(x, x + 4)) {
        if (s.has(m, xx + (Math.floor(y / 4) % 2), y)) {
          s.px([[xx + (Math.floor(y / 4) % 2), y]], c(r, y > 40 ? 2 : 1));
        }
      }
    }
  }
  s.line("9,26 3,34 5,44", "violet", 3);
  s.ell(2, 42, 8, 49, "teal", { lo: 1 });
  s.ell(50, 18, 80, 46, "violet", { lo: 4, hi: 2 });
  function cone(points) {
    let m = s.poly(points, "gold", { lo: 2 });
    let ys = pts(points).map((p) => p[1]);
    let [a, b] = [Math.min(...ys), Math.max(...ys)];
    for (const y of range(a, b + 1)) {
      let t = (y - a) / (b - a);
      if ((0.3 < t && t < 0.5) || (0.7 < t && t < 0.88)) {
        s.px(
          range(s.w)
            .filter((x) => s.has(m, x, y))
            .map((x) => [x, y]),
          WHITE,
        );
      }
    }
  }
  s.box(50, 17, 62, 20, "gold", 1, { lo: 1 });
  cone("56,2 60,18 52,18");
  s.box(68, 16, 80, 19, "gold", 1, { lo: 1 });
  cone("75,1 78,17 70,17");
  s.ell(66, 33, 83, 48, "cream", { lo: 2 });
  s.rect(71, 38, 72, 40, c("wood", 2));
  s.rect(78, 38, 79, 40, c("wood", 2));
  s.rect(71, 44, 79, 44, c("wood", 2));
  cone("76,19 81,34 70,34");
  s.rect(61, 26, 64, 30, INK);
  s.px([[61, 26]], WHITE);
  s.rect(59, 23, 65, 24, c("violet", 2));
  return s;
};

DRAW["tentacular-horror"] = () => {
  let s = new S(96, 88);
  function tent(path, w = 7) {
    const points = pts(path).slice(1);
    const r = Math.floor(w / 2);
    s.line(path, "teal", w, { lo: 2 });
    for (const [x, y] of points)
      s.ell(x - r, y - r, x + r, y + r, "teal", { lo: 2 });
    points.slice(1).forEach(([x, y], i) => {
      const mx = Math.floor((x + points[i][0]) / 2);
      const my = Math.floor((y + points[i][1]) / 2);
      s.rect(mx, my, mx + 1, my + 1, c("pink", 0));
    });
  }
  tent("26,50 14,36 8,24 14,13 22,15");
  tent("68,50 82,38 88,24 80,12 72,16");
  s.line("22,15 22,3", "wood", 3);
  s.box(16, 1, 28, 6, "cream", 1, { lo: 2 });
  s.ell(26, 10, 70, 62, "teal", { lo: 6, hi: 3 });
  s.ell(36, 20, 60, 42, "paper", { lo: 2, hi: 0 });
  s.ell(43, 24, 57, 38, "gold", { lo: 2 });
  s.rect(48, 27, 52, 35, INK);
  s.px("46,27 47,27 46,28", WHITE);
  s.part(
    s.mask((d) => d.dome([34, 17, 62, 44], 24)),
    "teal",
    { lo: 0, hi: 2 },
  );
  s.ell(32, 8, 38, 13, "mint", { lo: 1 });
  s.ell(60, 12, 65, 17, "mint", { lo: 1 });
  s.ell(41, 4, 46, 9, "mint", { lo: 1 });
  for (const x of [18, 68]) {
    s.poly(
      [
        [x, 74],
        [x + 10, 74],
        [x + 8, 82],
        [x + 12, 86],
        [x - 2, 86],
        [x + 2, 82],
      ],
      "brass",
      { lo: 2 },
    );
  }
  s.part(
    s.mask((d) => [
      d.rounded_rectangle([10, 50, 86, 80], 16),
      d.rectangle([10, 50, 86, 58]),
    ]),
    "cream",
    { lo: 5, hi: 2 },
  );
  s.box(6, 46, 90, 53, "cream", 3, { lo: 2 });
  for (const [x, y, r] of pts(
    "20,46,6 30,43,5 40,47,5 66,45,6 76,47,5 56,47,4",
  )) {
    s.ell(x - r, y - r, x + r, y + r, "paper", { lo: 1, hi: 0 });
  }
  tent("36,50 30,62 36,72 46,70", 6);
  tent("64,50 72,62 66,74", 6);
  s.ell(70, 34, 84, 44, "gold", { lo: 2 });
  s.ell(76, 26, 85, 36, "gold", { lo: 1 });
  s.rect(85, 31, 88, 32, c("coral"));
  s.rect(81, 29, 82, 31, INK);
  return s;
};

DRAW["dreadnaught"] = () => {
  let s = new S(96, 96);
  for (const x of [20, 58]) {
    s.box(x, 74, x + 16, 92, "ink", 3, { lo: 3 });
    s.box(x - 4, 86, x + 20, 93, "iron", 2, { lo: 2 });
  }
  s.box(62, 2, 72, 24, "iron", 1, { lo: 3 });
  s.box(58, 0, 76, 6, "ink", 1, { lo: 2 });
  s.line("16,40 6,54 8,68", "iron", 9);
  s.ell(1, 62, 17, 78, "ink", { lo: 3 });
  s.line("80,40 90,52 86,64", "iron", 9);
  s.ell(76, 58, 95, 76, "steel", { lo: 3 });
  s.ell(80, 61, 91, 72, "ink", { lo: 0, hi: 0 });
  s.box(14, 22, 82, 78, "teal", 6, { lo: 6, hi: 2 });
  s.box(10, 18, 86, 28, "iron", 2, { lo: 3 });
  s.ell(20, 12, 38, 20, "ink", { lo: 1 });
  s.rect(24, 6, 33, 13, c("coral"));
  s.box(20, 7, 38, 17, "coral", 3, { lo: 2 });
  s.box(26, 4, 32, 7, "cream", 1, { lo: 1 });
  for (const x of [22, 33, 62, 73]) {
    s.ell(x - 4, 31, x + 4, 39, "cream", { lo: 1 });
    s.rect(x, 31, x, 35, c("ink"));
  }
  s.ell(40, 29, 56, 41, "paper", { lo: 1 });
  s.line("48,37 53,33", flat(c("coral")), 2);
  let F = [h("fff6a8"), h("ffb02e"), h("f0603c")];
  s.box(20, 43, 76, 72, "ink", 5, { lo: 0, hi: 0 });
  s.poly("25,70 28,54 35,60 40,48 48,58 55,46 61,59 68,52 71,70", F, {
    lo: 0,
    hi: 2,
    base: 1,
  });
  s.poly("34,70 38,62 48,64 55,60 62,70", F, { lo: 0, hi: 0, base: 0 });
  for (const x of range(24, 73, 8)) {
    s.poly(
      [
        [x, 43],
        [x + 7, 43],
        [x + 3, 50],
      ],
      "paper",
      { lo: 1, hi: 0 },
    );
  }
  for (const x of range(28, 69, 8)) {
    s.poly(
      [
        [x, 72],
        [x + 7, 72],
        [x + 4, 66],
      ],
      "paper",
      { lo: 0, hi: 0 },
    );
  }
  s.box(20, 74, 76, 77, "brass", 1, { lo: 1 });
  return s;
};

DRAW["terrorist-collaborator"] = () => {
  let s = new S(56, 64);
  for (const x of [20, 31]) {
    s.box(x, 50, x + 5, 61, "iron", 0, { lo: 2 });
    s.rect(x - 1, 60, x + 6, 61, INK);
  }
  s.poly("17,28 39,28 41,53 15,53", "violet", { lo: 4 });
  s.poly("24,28 32,28 28,42", "paper", { lo: 0 });
  s.poly("27,29 30,29 31,39 28,43 26,39", "gold", { lo: 1 });
  s.line("17,31 9,40 13,48", "violet", 5);
  s.ell(10, 45, 16, 51, "cream", { lo: 1 });
  s.line("39,31 47,37 49,30", "violet", 5);
  s.box(44, 21, 53, 31, "wood", 0, { lo: 1 });
  s.rect(46, 24, 51, 29, c("paper"));
  s.rect(47, 25, 50, 25, INK);
  s.rect(47, 27, 49, 27, INK);
  s.poly("20,10 20,24 6,30 6,3", "coral", { lo: 3 });
  s.ell(2, 2, 10, 31, "cream", { lo: 1 });
  s.ell(4, 6, 8, 27, "ink", { lo: 0, hi: 0 });
  s.box(19, 8, 36, 26, "cream", 4, { lo: 3 });
  s.rect(34, 13, 40, 21, c("ink"));
  s.eyes(23, 29, 14, 4);
  s.px("22,12 23,12 24,13 25,13 31,12 30,12 29,13", INK);
  return s;
};

/** The player, flat on their back with the saucepan rolled away. */
function playerDown() {
  const s = new S(56, 32);
  s.box(8, 20, 30, 29, "gold", 4, { lo: 2 });
  s.box(2, 19, 9, 23, "iron", 1, { lo: 1 });
  s.box(2, 26, 9, 30, "iron", 1, { lo: 1 });
  s.ell(14, 15, 19, 20, "cream", { lo: 1 });
  s.ell(26, 12, 42, 30, "skinA", { lo: 2 });
  s.box(25, 15, 29, 29, "teal", 2, { lo: 1 });
  for (const y of [16, 23]) s.art(33, y, ["a.a", ".a.", "a.a"], { a: INK });
  s.px("39,20 39,21 39,22", INK);
  s.poly("45,17 54,14 55,30 45,28", "coral", { lo: 2 });
  s.box(43, 15, 45, 30, "cream", 1, { lo: 1, hi: 0 });
  s.rect(48, 18, 52, 18, WHITE);
  s.box(48, 8, 51, 15, "ink", 1, { lo: 1 });
  return s;
}

/**
 * One walk pose. The body above `top` lifts a pixel and the listed columns,
 * which are legs, lift two.
 */
function stride(s, top, lifted) {
  const out = new S(s.w, s.h);
  const copy = (x, from, to) => {
    const i = (from * s.w + x) * 4;
    if (from < s.h && s.a[i + 3]) out.put(x, to, s.a.slice(i, i + 3));
  };
  for (let x = 0; x < s.w; x++) {
    const up = lifted.some(([a, b]) => x >= a && x <= b) ? 2 : 0;
    for (let y = s.h - 1; y >= top; y--) copy(x, y, y - up);
    for (let y = top; y >= 0; y--) copy(x, y, Math.max(0, y - 1));
  }
  return out;
}

/** Stretch the whole drawing to a new size, standing on the same spot. */
function squash(s, scaleX, scaleY) {
  const out = new S(s.w, s.h);
  const [left, top, right, bottom] = s.bounds();
  const middle = (left + right) / 2;
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const sx = Math.round(middle + (x - middle) / scaleX);
      const sy = Math.round(bottom + (y - bottom) / scaleY);
      if (sx < left || sx > right || sy < top || sy > bottom) continue;
      const i = (sy * s.w + sx) * 4;
      if (s.a[i + 3]) out.put(x, y, s.a.slice(i, i + 3));
    }
  return out;
}

/** Leg columns for each creature: [first leg row, left step, right step]. */
const GAITS = {
  marda: [46, [[17, 23]], [[24, 31]]],
  bram: [45, [[14, 23]], [[25, 35]]],
  toaster: [41, [[13, 21]], [[29, 37]]],
  cybercop: [55, [[15, 26]], [[31, 42]]],
  "giant-spider": [
    38,
    [
      [2, 8],
      [49, 54],
    ],
    [
      [10, 17],
      [56, 62],
    ],
  ],
  "wild-dog": [
    39,
    [
      [13, 18],
      [32, 36],
    ],
    [
      [20, 25],
      [38, 43],
    ],
  ],
  rat: [30, [[13, 19]], [[23, 30]]],
  snagglepuss: [41, [[18, 26]], [[29, 37]]],
  moppet: [
    38,
    [
      [11, 18],
      [28, 34],
    ],
    [
      [19, 25],
      [35, 42],
    ],
  ],
  mutant: [50, [[15, 22]], [[26, 33]]],
  skulker: [45, [[16, 24]], [[26, 34]]],
  zyth: [51, [[16, 23]], [[25, 32]]],
  "tri-corne": [
    50,
    [
      [15, 24],
      [45, 54],
    ],
    [
      [25, 34],
      [55, 64],
    ],
  ],
  dreadnaught: [80, [[14, 44]], [[52, 84]]],
  "terrorist-collaborator": [54, [[18, 26]], [[30, 38]]],
};

/** Every pose by name: `marda`, `marda_1`, `marda_2` and so on. */
export const CREATURES = {};

for (const face of ["down", "up", "left", "right"])
  for (const step of [0, 1, 2])
    CREATURES[`player_${face}_${step}`] = player(face, step);
CREATURES.player_dead = playerDown();

for (const [name, draw] of Object.entries(DRAW)) {
  const idle = draw();
  CREATURES[name] = idle;
  const gait = GAITS[name];
  if (gait) {
    CREATURES[`${name}_1`] = stride(idle, gait[0], gait[1]);
    CREATURES[`${name}_2`] = stride(idle, gait[0], gait[2]);
  }
}
CREATURES["icky-lump_1"] = squash(CREATURES["icky-lump"], 1.06, 0.88);
CREATURES["icky-lump_2"] = squash(CREATURES["icky-lump"], 0.92, 1.05);
CREATURES["tentacular-horror_1"] = squash(
  CREATURES["tentacular-horror"],
  1.02,
  0.97,
);
CREATURES.flutterbang_1 = DRAW.flutterbang(5);
CREATURES.flutterbang_2 = DRAW.flutterbang(-3);
