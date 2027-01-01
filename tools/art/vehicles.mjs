/** The Taurus, and the salvage yard it came from. */
import { c, flat, h, INK, pts, range, S, WHITE } from "./kit.mjs";

const TYRE = { lo: 2, hi: 1 };

/** The Taurus from above, nose to the right. */
export function taurusTop(state) {
  const s = new S(64, 64);
  const lit = state !== "wrecked";
  for (const [x, y] of pts("10,16 43,16 10,43 43,43"))
    s.box(x, y, x + 12, y + 5, lit ? "sky" : "iron", 2, TYRE);
  s.box(3, 19, 60, 45, "mint", 8, { lo: 4, hi: 2 });
  // Racing stripe cut from a beach towel.
  s.rect(5, 30, 58, 31, c("coral"));
  s.rect(5, 33, 58, 34, c("cream"));
  s.poly("39,22 48,25 48,39 39,42", "glass", { lo: 2, hi: 2 });
  s.poly("17,23 11,26 11,38 17,41", "glass", { lo: 2 });
  s.box(18, 22, 38, 42, "cream", 4, { lo: 3, hi: 2 });
  s.rect(18, 30, 36, 31, c("coral"));
  s.ell(23, 25, 33, 35, "gold", { lo: 2 });
  s.rect(25, 29, 31, 29, c("gold", 2));
  for (const y of [22, 39]) {
    s.box(56, y, 60, y + 4, lit ? "lamp" : "steel", 1, { lo: 1 });
    s.box(2, y, 5, y + 4, state === "braking" ? flat(h("fff3a0")) : "coral", 1);
  }
  if (state === "braking") {
    s.rect(0, 21, 1, 27, c("coral"));
    s.rect(0, 38, 1, 44, c("coral"));
  }
  if (!lit) {
    s.poly("47,21 55,23 52,30 45,28", "wood", { lo: 2 });
    s.line("40,26 46,33 42,38", flat(INK), 1);
    s.ell(8, 36, 17, 43, "leaf", { lo: 2 });
    s.ell(12, 35, 16, 39, "pink", { lo: 1 });
  }
  return s;
}

/** Hover shadow. The renderer sets its strength. */
export function taurusShadow() {
  const s = new S(64, 64);
  s.box(2, 18, 61, 46, flat(c("plum", 2)), 9);
  return s;
}

/** A dead car from the side, grown over. Two tiles wide, 48 pixels tall. */
export function wreck(body, stripe, kind, plant) {
  const s = new S(64, 48);
  const cabin = {
    car: "12,22 20,9 42,9 50,22",
    van: "5,22 7,7 48,7 56,22",
    pickup: "30,22 33,8 48,8 53,22",
  }[kind];
  s.poly(cabin, body, { lo: 3, hi: 2 });
  s.box(1, 20, 62, 40, body, 4, { lo: 4, hi: 2 });
  s.rect(2, 29, 58, 31, c(stripe));
  if (kind === "car") {
    s.poly("17,21 22,12 30,12 30,21", "glass", { lo: 2 });
    s.poly("33,21 33,12 40,12 45,21", "ink", { lo: 0, hi: 0 });
  } else if (kind === "van") {
    for (const x of [10, 22, 34])
      s.box(x, 11, x + 9, 20, x === 22 ? "ink" : "glass", 1, { lo: 2 });
    s.poly("46,11 49,11 54,20 46,20", "glass", { lo: 1 });
  } else {
    s.poly("36,21 37,12 46,12 49,21", "glass", { lo: 2 });
    s.rect(4, 18, 29, 20, c(body, 2));
  }
  s.ell(8, 32, 22, 46, "ink", { lo: 2 });
  s.ell(12, 36, 18, 42, "steel", { lo: 1 });
  // The far wheel went years ago. It sits on a crate now.
  s.box(42, 36, 55, 46, "wood", 1, { lo: 2 });
  s.rect(42, 40, 53, 40, c("wood", 2));
  s.ell(57, 23, 62, 28, "gold", { lo: 1 });
  const [x0, y0] = kind === "pickup" ? [6, 12] : [18, 3];
  for (const i of range(3)) {
    const x = x0 + i * 8;
    s.ell(x - 4, y0, x + 6, y0 + 8, "leaf", { lo: 2 });
    s.ell(x - 1, y0 - 1, x + 3, y0 + 3, plant[i % plant.length], { lo: 1 });
  }
  return s;
}

/** Two flattened cars and a mattress, stacked. */
export function stack() {
  const s = new S(64, 48);
  s.box(2, 33, 61, 46, "violet", 4, { lo: 3, hi: 2 });
  s.rect(10, 36, 44, 39, INK);
  s.box(4, 22, 58, 34, "coral", 4, { lo: 3, hi: 2 });
  s.rect(14, 25, 46, 28, INK);
  s.box(1, 13, 60, 22, "cream", 4, { lo: 2, hi: 2 });
  for (const x of range(6, 56, 8)) s.rect(x, 14, x + 2, 20, c("pink"));
  s.ell(50, 3, 62, 14, "pink", { lo: 2 });
  s.line("56,14 56,8", "leaf", 2);
  return s;
}

/** Hand-painted yard sign. */
export function yardSign() {
  const s = new S(64, 48);
  for (const x of [8, 52]) s.box(x, 30, x + 4, 46, "wood", 0, { lo: 1 });
  s.box(1, 10, 62, 33, "coral", 3, { lo: 3, hi: 2 });
  const letters = {
    S: ["aaa", "a..", "aaa", "..a", "aaa"],
    A: ["aaa", "a.a", "aaa", "a.a", "a.a"],
    L: ["a..", "a..", "a..", "a..", "aaa"],
    V: ["a.a", "a.a", "a.a", "a.a", ".a."],
    G: ["aaa", "a..", "a.a", "a.a", "aaa"],
    E: ["aaa", "a..", "aa.", "a..", "aaa"],
  };
  [..."SALVAGE"].forEach((letter, i) =>
    letters[letter].forEach((row, j) =>
      [...row].forEach((cell, k) => {
        if (cell !== "a") return;
        const [x, y] = [5 + i * 8 + k * 2, 16 + j * 2];
        s.rect(x, y, x + 1, y + 1, WHITE);
      }),
    ),
  );
  s.ell(54, 4, 63, 13, "gold", { lo: 2 });
  return s;
}

/** Junk piles that fill one cell of the yard. */
export const JUNK = [
  (s) => {
    for (const y of [20, 12, 4]) {
      s.ell(3, y, 28, y + 10, "iron", { lo: 3 });
      s.ell(10, y + 2, 21, y + 6, "ink", { lo: 0, hi: 0 });
    }
    s.ell(11, 0, 20, 8, "leaf", { lo: 2 });
  },
  (s) => {
    s.box(2, 6, 29, 30, "paper", 3, { lo: 3 });
    s.rect(4, 8, 27, 11, c("mint"));
    s.ell(7, 13, 23, 28, "steel", { lo: 2 });
    s.ell(10, 16, 20, 25, "sky", { lo: 2 });
  },
  (s) => {
    s.box(2, 8, 29, 29, "wood", 3, { lo: 3 });
    s.box(5, 11, 22, 25, "ink", 3, { lo: 0, hi: 0 });
    s.poly("7,24 11,17 14,20 17,15 21,24", "leaf", { lo: 0 });
    s.line("14,8 9,1", flat(INK), 1);
    s.line("16,8 22,0", flat(INK), 1);
    s.px("26,13 26,17", c("gold", 0));
  },
  (s) => {
    s.box(3, 14, 28, 30, "coral", 2, { lo: 3 });
    s.box(8, 4, 24, 15, "teal", 2, { lo: 2 });
    s.rect(3, 21, 26, 22, c("cream"));
    s.rect(14, 4, 16, 14, c("gold"));
  },
].map((paint) => {
  const s = new S(32, 32);
  paint(s);
  return s;
});

/** Loose nuts, buttons and bottle tops on the ground. */
export const SCRAPS = range(4).map((i) => {
  const s = new S(32, 32);
  const names = ["gold", "steel", "coral", "sky", "violet"];
  for (const k of range(4)) {
    const x = 3 + ((i * 11 + k * 9) % 25);
    const y = 3 + ((i * 7 + k * 13) % 25);
    s.ell(x, y, x + 3, y + 2, names[(i + k) % names.length], { lo: 1 });
  }
  return s;
});

/** Foam trail behind the floating car. */
export function wake() {
  const s = new S(64, 32);
  for (const [x, y, w] of pts(
    "2,8,8 15,10,8 30,12,7 44,13,6 2,23,8 15,21,8 30,19,7 44,18,6",
  ))
    s.rect(x, y, x + w, y, c("shallow", 0));
  for (const [x, y] of pts("8,5 24,8 8,26 24,23 52,15"))
    s.rect(x, y, x + 2, y + 1, WHITE);
  return s;
}

/** Every piece as [surface, x, y] in taurus.png, 256 × 288. */
export const TAURUS_SHEET = [
  [taurusTop("wrecked"), 0, 0],
  [taurusTop("driving"), 64, 0],
  [taurusTop("braking"), 128, 0],
  [taurusShadow(), 192, 0],
  [wreck("gold", "cream", "van", ["coral", "gold", "pink"]), 0, 64],
  [wreck("mint", "coral", "car", ["pink", "gold"]), 64, 64],
  [wreck("violet", "pink", "van", ["gold", "cream"]), 128, 64],
  [wreck("sky", "cream", "car", ["coral", "pink"]), 192, 64],
  [wreck("coral", "cream", "car", ["gold", "pink"]), 0, 112],
  [wreck("teal", "gold", "van", ["pink", "coral"]), 64, 112],
  [wreck("pink", "violet", "car", ["gold", "cream"]), 128, 112],
  [wreck("cream", "teal", "van", ["coral", "violet"]), 192, 112],
  [stack(), 0, 160],
  [wreck("coral", "cream", "pickup", ["gold", "pink"]), 64, 160],
  [yardSign(), 128, 160],
  ...JUNK.map((art, i) => [art, i * 32, 208]),
  ...SCRAPS.map((art, i) => [art, 128 + i * 32, 208]),
  [wake(), 0, 240],
];
