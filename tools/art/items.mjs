/**
 * Items and effects, 32 × 32. Every one is an ordinary household thing doing a
 * new job: the pistol is a hairdryer, the sword is an electric toothbrush.
 */
import { c, flat, GLOW, h, INK, pts, R, range, S, WHITE } from "./kit.mjs";

const draw = (paint, w = 32, height = w) => {
  const s = new S(w, height);
  paint(s);
  return s;
};

const weapons = {
  // Hairdryer.
  pistol: (s) => {
    s.poly("14,15 21,15 19,29 12,28", "ink", { lo: 2 });
    s.ell(9, 4, 25, 20, "pink", { lo: 3 });
    s.box(20, 7, 29, 16, "pink", 0, { lo: 2 });
    s.rect(28, 6, 30, 17, c("ink"));
    s.ell(13, 8, 20, 15, "cream", { lo: 1 });
  },
  // Torch with a coral switch.
  "laser-pistol": (s) => {
    s.poly("3,22 15,12 20,17 9,28", "teal", { lo: 3 });
    s.poly("14,12 20,5 28,13 21,19", "steel", { lo: 2 });
    s.poly("20,5 23,2 31,10 28,13", "lamp", { lo: 2 });
    s.box(10, 17, 13, 20, "coral", 1, { lo: 1 });
    s.px("6,24 8,26", c("teal", 2));
  },
  // Stapler.
  "gyrojet-smg": (s) => {
    s.box(3, 22, 29, 26, "ink", 2, { lo: 2 });
    s.poly("3,20 5,9 26,7 29,11 29,18", "coral", { lo: 3, hi: 2 });
    s.rect(8, 18, 28, 20, c("steel"));
    s.rect(8, 18, 28, 18, c("steel", 0));
    s.box(23, 20, 27, 23, "steel", 0, { lo: 1 });
    s.rect(9, 12, 18, 13, WHITE);
  },
  // Two trumpets taped together.
  "gyrojet-shotgun": (s) => {
    for (const y of [9, 17]) {
      s.box(2, y, 20, y + 4, "brass", 1, { lo: 2 });
      s.poly(
        [
          [18, y + 1],
          [29, y - 4],
          [29, y + 8],
          [18, y + 4],
        ],
        "gold",
        { lo: 2 },
      );
      s.rect(29, y - 4, 30, y + 8, c("gold", 0));
    }
    s.box(9, 7, 13, 23, "steel", 0, { lo: 1 });
    s.poly("3,20 8,20 7,29 2,28", "wood", { lo: 2 });
  },
  "butcher-knife": (s) => {
    s.line("4,28 12,20", "wood", 5);
    s.poly("9,18 22,3 30,10 16,24", "steel", { lo: 3 });
    s.ell(23, 8, 25, 10, "ink", { lo: 0, hi: 0 });
  },
  // Steel ruler with a cricket-bat grip.
  "macro-metal-sword": (s) => {
    s.poly("9,19 25,2 30,7 14,24", "steel", { lo: 2 });
    for (const i of range(6))
      s.px(
        [
          [14 + i * 3, 15 - i * 3],
          [15 + i * 3, 16 - i * 3],
        ],
        INK,
      );
    s.line("5,18 15,28", "coral", 4);
    s.line("3,30 9,24", "ink", 4);
  },
  // Electric toothbrush.
  "vibra-sword": (s) => {
    s.line("4,28 15,17", "violet", 7);
    s.line("15,17 25,7", "paper", 3);
    s.poly("21,5 25,1 31,7 27,11", "sky", { lo: 1 });
    s.px("20,6 21,8 23,10 25,12", WHITE);
    s.box(8, 22, 11, 25, "gold", 1, { lo: 1 });
    s.px("19,1 17,4 30,14 28,16", GLOW);
  },
};

const others = {
  ammo: (s) => {
    for (const [x, y] of pts("5,9 15,6")) {
      s.box(x + 3, y - 2, x + 7, y, "steel", 0, { lo: 1 });
      s.box(x, y, x + 10, y + 19, "ink", 1, { lo: 2 });
      s.rect(x, y + 2, x + 10, y + 8, c("gold"));
      s.rect(x, y + 2, x + 1, y + 8, c("gold", 0));
    }
  },
  // Lunchbox with a plaster cross.
  medkit: (s) => {
    s.line("11,9 11,5 21,5 21,9", "ink", 3);
    s.box(3, 9, 29, 27, "sky", 4, { lo: 3, hi: 2 });
    s.rect(3, 17, 29, 17, c("sky", 2));
    s.box(8, 15, 24, 20, "skinB", 2, { lo: 1 });
    s.box(13, 10, 18, 25, "skinB", 2, { lo: 1 });
    s.px("15,16 17,16 15,18 17,18", c("skinB", 2));
  },
  // Punch-card for free coffee.
  keycard: (s) => {
    s.poly("3,12 25,5 29,19 7,26", "gold", { lo: 2, hi: 2 });
    s.poly("4,15 26,8 27,11 5,18", flat(c("coral")));
    s.px("10,22 14,21 18,20 22,18", INK);
    s.px("11,22 15,21 19,20 23,18", INK);
  },
  // Pineapple.
  grenade: (s) => {
    for (const p of ["16,12 9,3 15,7", "16,12 16,0 19,8", "16,12 24,3 21,9"])
      s.poly(p, "leaf", { lo: 1 });
    s.ell(7, 10, 25, 30, "gold", { lo: 4, hi: 2 });
    for (const i of range(4)) {
      s.line(
        [
          [9 + i * 4, 13],
          [15 + i * 3, 28],
        ],
        flat(c("gold", 2)),
        1,
      );
      s.line(
        [
          [23 - i * 4, 13],
          [17 - i * 3, 28],
        ],
        flat(c("gold", 2)),
        1,
      );
    }
    s.ell(23, 9, 30, 16, "steel", { lo: 1 });
    s.erase(25, 11, 28, 14);
  },
  // Pie tin with a button in the crust.
  land_mine: (s) => {
    s.ell(2, 17, 30, 28, "steel", { lo: 2 });
    s.ell(4, 13, 28, 24, "brass", { lo: 2, hi: 2 });
    for (const x of [7, 12, 18, 23])
      s.px(
        [
          [x, 21],
          [x + 1, 22],
        ],
        c("brass", 2),
      );
    s.ell(11, 10, 21, 18, "coral", { lo: 2 });
  },
  land_mine_active: (s) => {
    s.ell(2, 17, 30, 28, "steel", { lo: 2 });
    s.ell(4, 13, 28, 24, "brass", { lo: 2, hi: 2 });
    s.ell(11, 11, 21, 19, "lamp", { lo: 2 });
    for (const p of ["16,2 16,7", "6,5 9,9", "26,5 23,9"])
      s.line(p, flat(GLOW), 2);
  },
  // Snail-shaped egg timer.
  ctdm: (s) => {
    s.poly("3,26 27,26 30,19 26,17 24,22 6,22", "mint", { lo: 2 });
    s.line("27,18 29,12", "mint", 2);
    s.line("25,18 24,13", "mint", 2);
    s.px("29,11 30,11 24,12 23,12", INK);
    s.ell(4, 4, 24, 24, "violet", { lo: 3, hi: 2 });
    s.ell(8, 8, 20, 20, "cream", { lo: 1 });
    s.line("14,14 14,9", flat(INK), 2);
    s.line("14,14 18,16", flat(c("coral")), 2);
  },
  // Fizzy drink can.
  powercell: (s) => {
    s.box(8, 4, 24, 28, "violet", 3, { lo: 3, hi: 2 });
    s.rect(9, 5, 22, 6, c("steel", 0));
    s.rect(9, 27, 22, 28, c("steel"));
    s.poly("17,8 11,18 15,18 13,25 21,14 17,14", "gold", { lo: 1 });
    s.px("24,2 27,4 28,1", WHITE);
  },
  jacket: (s) => lifeJacket(s, "coral"),
  // Big red button on a biscuit tin.
  "panic-button": (s) => {
    s.box(3, 19, 29, 28, "cream", 3, { lo: 3 });
    s.rect(6, 24, 26, 25, c("teal"));
    s.ell(6, 8, 26, 23, "coral", { lo: 4, hi: 2 });
    s.rect(11, 12, 15, 13, WHITE);
  },
  // Pull-down projector screen.
  holowall: (s) => {
    s.box(2, 3, 30, 8, "violet", 2, { lo: 2 });
    s.box(5, 8, 27, 25, "sky", 0, { lo: 2 });
    s.line("8,20 18,10", flat(WHITE), 2);
    s.line("14,21 23,12", flat(c("sky", 0)), 1);
    s.rect(4, 25, 28, 26, c("violet", 2));
    s.line("16,27 16,30", "gold", 2);
  },
  bone: (s) => {
    s.line("9,23 23,9", "paper", 5);
    for (const [x, y] of pts("3,20 7,24 20,3 24,7"))
      s.ell(x, y, x + 6, y + 6, "paper", { lo: 1 });
  },
  cookie: (s) => {
    s.part(
      s.mask((d) => {
        d.ellipse([3, 4, 28, 28]);
        d.cut([20, -2, 34, 10]);
      }),
      "brass",
      { lo: 4, hi: 2 },
    );
    for (const [x, y] of pts("9,10 16,8 20,16 12,18 18,23 7,17"))
      s.box(x, y, x + 3, y + 2, "ink", 1, { lo: 1 });
  },
  // Liquorice sweet.
  "black-pill": (s) => {
    s.poly("2,11 9,15 2,21", "ink", { lo: 1 });
    s.poly("30,11 23,15 30,21", "ink", { lo: 1 });
    s.ell(7, 8, 25, 24, "ink", { lo: 3, hi: 2 });
    s.line("11,13 15,11", flat(WHITE), 2);
  },
  // Coat button.
  coin: (s) => {
    s.ell(4, 4, 27, 27, "gold", { lo: 3, hi: 2 });
    s.ell(8, 8, 23, 23, "gold", { lo: 0, hi: 1 });
    for (const x of [12, 17])
      for (const y of [12, 17]) s.rect(x, y, x + 2, y + 2, INK);
    s.line("13,13 18,18", flat(c("coral")), 1);
  },
  rock: (s) => {
    s.poly("3,26 5,14 13,6 23,8 29,18 28,26", "violet", { lo: 4, hi: 2 });
    s.poly("13,6 23,8 18,14 9,13", flat(c("violet", 0)));
    s.line("18,14 20,22", flat(c("violet", 2)), 1);
  },
  rubble: (s) => {
    s.box(3, 17, 15, 26, "coral", 1, { lo: 2 });
    s.box(16, 19, 28, 27, "wood", 1, { lo: 2 });
    s.poly("10,16 13,8 24,9 23,18", "cream", { lo: 2 });
    s.px("13,12 17,13 20,11", c("cream", 2));
  },
  // Banana skin and an apple core.
  trash: (s) => {
    s.poly("10,8 14,7 17,18 27,22 24,26 14,23 9,28 5,26 9,18", "gold", {
      lo: 2,
    });
    s.rect(10, 5, 13, 8, c("wood", 2));
    s.box(21, 8, 26, 18, "cream", 2, { lo: 1 });
    s.rect(19, 7, 28, 9, c("coral"));
    s.rect(19, 17, 28, 19, c("coral"));
    s.line("24,6 26,3", "wood", 2);
  },
  "metal-scraps": (s) => {
    s.poly("4,12 9,7 15,9 16,16 10,20 4,18", "steel", { lo: 2 });
    s.erase(9, 12, 11, 14);
    for (const i of range(5))
      s.line(
        [
          [19, 6 + i * 3],
          [27, 8 + i * 3],
        ],
        "brass",
        2,
      );
    s.line("7,27 21,24", "iron", 5);
    s.box(20, 21, 25, 28, "iron", 1, { lo: 1 });
  },
  vending: (s) => {
    s.box(5, 0, 27, 30, "coral", 3, { lo: 3, hi: 2 });
    s.box(8, 7, 19, 22, "glass", 1, { lo: 1 });
    s.rect(8, 2, 22, 4, WHITE);
    const snacks = ["gold", "teal", "pink", "violet", "gold", "leaf"];
    snacks.forEach((name, i) => {
      const [x, y] = [9 + (i % 3) * 4, 9 + Math.floor(i / 3) * 7];
      s.box(x, y, x + 2, y + 4, name, 0, { lo: 1 });
    });
    s.rect(8, 24, 19, 27, INK);
    s.box(21, 9, 24, 13, "cream", 0, { lo: 1 });
    s.px("22,16 24,16 22,18 24,18", c("gold", 0));
    s.rect(7, 30, 10, 31, INK);
    s.rect(22, 30, 25, 31, INK);
  },
  // Hand whisk with a lit bulb in its loops.
  manipulator: (s) => {
    s.line("4,28 13,19", "coral", 5);
    s.line("12,20 15,17", "steel", 4);
    s.ell(14, 3, 29, 18, "steel", { lo: 2 });
    s.ell(16, 5, 27, 16, "ink", { lo: 0, hi: 0 });
    s.ell(17, 6, 26, 15, flat(c("teal", 0)));
    s.ell(19, 8, 23, 12, flat(GLOW));
    s.line("14,18 29,3", flat(c("steel", 0)), 1);
    s.line("17,3 29,14", flat(c("steel")), 1);
  },
  "wall-block": (s) => {
    s.box(4, 9, 27, 28, "cream", 1, { lo: 3 });
    s.box(4, 4, 27, 12, "violet", 1, { lo: 1 });
    s.rect(4, 22, 25, 23, c("mint"));
    for (const x of [8, 14, 20]) s.rect(x, 13, x + 2, 21, h("f9cfa2"));
  },
  "building-block": (s) => {
    s.box(4, 13, 27, 28, "cream", 0, { lo: 2 });
    s.poly("1,14 8,3 24,3 30,14", "teal", { lo: 2, hi: 2 });
    s.box(11, 17, 20, 25, "window", 1, { lo: 2 });
    s.rect(15, 17, 16, 25, c("wood"));
  },
  "fence-block": (s) => {
    s.box(0, 11, 31, 14, "wood", 0, { lo: 1 });
    s.box(0, 20, 31, 23, "wood", 0, { lo: 1 });
    for (const x of [5, 20]) {
      s.box(x, 4, x + 6, 29, "cream", 2, { lo: 2 });
      s.rect(x, 8, x + 4, 9, c("coral"));
    }
  },
  "door-item": (s) => {
    s.box(7, 2, 25, 30, "cream", 2, { lo: 2 });
    s.box(9, 5, 23, 30, "coral", 0, { lo: 2 });
    s.box(12, 8, 20, 15, "window", 1, { lo: 1 });
    s.rect(20, 18, 21, 20, c("gold", 0));
  },
  // Sapling in a mug.
  "tree-item": (s) => {
    s.line("15,22 15,12", "plum", 3);
    s.ell(5, 2, 25, 17, "leaf", { lo: 3, hi: 2 });
    s.ell(8, 5, 12, 9, "gold", { lo: 1 });
    s.ell(17, 9, 21, 13, "gold", { lo: 1 });
    s.line("22,22 27,23 26,27 21,27", "sky", 2);
    s.box(8, 19, 22, 30, "sky", 2, { lo: 2 });
  },
  "light-item": (s) => {
    s.line("16,14 16,28", "teal", 3);
    s.box(10, 27, 22, 30, "ink", 1, { lo: 1 });
    s.ell(10, 9, 22, 17, "lamp", { lo: 2 });
    s.part(
      s.mask((d) => d.dome([5, 0, 27, 24])),
      "coral",
      { lo: 2 },
    );
    s.px("10,7 14,4 18,7 21,5", c("gold", 0));
  },
  pickaxe: (s) => {
    s.line("7,29 20,10", "wood", 4);
    s.poly("3,14 10,5 21,3 30,10 28,12 19,9 11,11", "teal", { lo: 2 });
  },
  // Hoe made from a garden rake handle and a fish slice.
  hoe: (s) => {
    s.line("5,29 21,8", "wood", 3);
    s.poly("17,4 25,2 31,11 25,14", "steel", { lo: 2 });
    s.px("23,7 25,9 26,7", INK);
  },
  // Rain boot with a spout at the toe.
  watering_can: (s) => {
    s.poly("8,3 19,3 19,17 28,21 28,28 8,28", "gold", { lo: 3 });
    s.rect(7, 3, 20, 5, c("cream"));
    s.rect(7, 28, 29, 29, c("wood", 2));
    s.px("29,18 31,20 30,15", c("sky"));
    s.line("6,6 2,10 4,16 8,17", "coral", 2);
  },
  corn_seed: (s) => seedPacket(s, "gold"),
  potato_seed: (s) => seedPacket(s, "brass"),
  corn: (s) => {
    s.ell(10, 2, 22, 27, "gold", { lo: 3, hi: 2 });
    for (const y of range(5, 25, 3))
      for (const x of range(12, 21, 3)) s.px([[x, y]], c("gold", 2));
    s.poly("4,14 13,20 15,31 9,29", "leaf", { lo: 2 });
    s.poly("28,13 19,20 16,31 23,29", "leaf", { lo: 2 });
  },
  potato: (s) => {
    s.ell(4, 10, 25, 27, "brass", { lo: 4, hi: 2 });
    s.px("11,16 18,15 20,20 9,21", c("brass", 2));
    s.ell(17, 4, 30, 16, "brass", { lo: 3 });
    s.line("23,5 26,1", "leaf", 2);
  },
  chowder: (s) => {
    s.line("21,12 29,3", "steel", 2);
    s.ell(2, 9, 29, 20, "coral", { lo: 1, hi: 2 });
    s.ell(5, 10, 26, 18, "gold", { lo: 0, hi: 0 });
    s.px("9,13 10,13 17,15 18,15", c("cream", 0));
    s.px("13,12 14,12 21,13 22,13", c("coral"));
    s.px("12,15 16,13 20,16", c("leaf"));
    s.poly("2,15 29,15 23,28 9,28", "coral", { lo: 3 });
    s.rect(7, 20, 22, 21, c("cream"));
    s.line("9,6 11,3 9,0", flat(WHITE), 1);
    s.line("15,6 17,3 15,0", flat(WHITE), 1);
  },
};

/** Life jacket, stuffed and strapped. */
function lifeJacket(s, name, buckle = "gold") {
  s.poly("5,5 12,3 15,9 17,9 20,3 27,5 30,17 27,28 5,28 2,17", name, {
    lo: 3,
    hi: 2,
  });
  s.rect(15, 8, 16, 28, c(name, 2));
  for (const y of [14, 21]) {
    s.rect(4, y, 27, y + 2, c("cream"));
    s.box(13, y - 1, 18, y + 3, buckle, 1, { lo: 1 });
  }
}

/** Helmet of three traffic cones on a colander. */
function coneHat(s, cone, bowl) {
  s.part(
    s.mask((d) => d.dome([3, 9, 28, 45])),
    bowl,
    { lo: 3, hi: 2 },
  );
  s.box(1, 25, 30, 28, "cream", 1, { lo: 1 });
  const spike = (x, top, base, w) => {
    s.poly(
      [
        [x, top],
        [x + w, base],
        [x - w, base],
      ],
      cone,
      { lo: 2 },
    );
    const band = Math.round((top + base) / 2);
    s.rect(x - 1, band, x + 1, band + 1, WHITE);
  };
  spike(6, 6, 18, 4);
  spike(25, 6, 18, 4);
  spike(15, 0, 14, 5);
}

function seedPacket(s, fruit) {
  s.box(6, 4, 25, 28, "paper", 0, { lo: 3 });
  s.rect(6, 4, 24, 9, c("coral"));
  s.ell(10, 12, 20, 24, fruit, { lo: 2 });
  s.px("13,16 17,16", INK);
  s.rect(14, 19, 16, 19, INK);
  s.poly("15,13 11,10 16,11", "leaf", { lo: 0 });
}

/** Repaint a weapon in tier colors and add a glint. */
function tier(name, legendary) {
  const s = draw(weapons[name]);
  const mine = legendary
    ? { a: "gold", b: "paper", c: "coral" }
    : { a: "violet", b: "sky", c: "plum" };
  const swaps = [];
  const turn = (from, to) =>
    R[from].forEach((color, i) => swaps.push([color, R[to][i]]));
  for (const from of ["pink", "coral", "teal"]) turn(from, mine.a);
  for (const from of ["brass", "steel", "paper", "cream"]) turn(from, mine.b);
  for (const from of ["wood", "ink"]) turn(from, mine.c);
  if (legendary) turn("violet", "gold");
  else turn("gold", "sky");
  s.recolor(swaps);
  const glint = legendary ? pts("3,4 26,24") : pts("3,4");
  for (const [x, y] of glint) {
    s.rect(x - 2, y, x + 2, y, GLOW);
    s.rect(x, y - 2, x, y + 2, GLOW);
    s.px([[x, y]], WHITE);
  }
  return s;
}

/** Drawings by name. Weapon tiers are `<weapon>-epic` and `-legendary`. */
export const ITEMS = {};
for (const [name, paint] of Object.entries({ ...weapons, ...others }))
  ITEMS[name] = draw(paint);
for (const name of Object.keys(weapons)) {
  ITEMS[`${name}-epic`] = tier(name, false);
  ITEMS[`${name}-legendary`] = tier(name, true);
}
ITEMS["jacket-common"] = ITEMS.jacket;
ITEMS["jacket-epic"] = draw((s) => lifeJacket(s, "violet", "sky"));
ITEMS["jacket-legendary"] = draw((s) => lifeJacket(s, "gold", "coral"));
ITEMS["hat-common"] = draw((s) => coneHat(s, "gold", "steel"));
ITEMS["hat-epic"] = draw((s) => coneHat(s, "sky", "violet"));
ITEMS["hat-legendary"] = draw((s) => coneHat(s, "coral", "gold"));

// ---------- crops ----------

/** Crop stages on their own, feet at the bottom of the tile. */
function crop(kind, stage) {
  return draw((s) => {
    const corn = kind === "corn";
    const grow = { seedling: 7, small: 13, medium: 19, full: 25, ripe: 26 }[
      stage
    ];
    if (stage === "seed") {
      for (const [x, y] of pts("9,20 16,23 22,19"))
        s.ell(x, y, x + 3, y + 2, corn ? "gold" : "brass", { lo: 1 });
      return;
    }
    if (stage === "dead") {
      s.line("15,28 15,16 21,12", "wood", 2);
      s.line("15,20 9,17 7,21", "wood", 2);
      s.poly("21,12 26,14 23,18", "plum", { lo: 1 });
      return;
    }
    const top = 29 - grow;
    if (corn) {
      s.line(
        [
          [15, 29],
          [15, top],
        ],
        "leaf",
        3,
      );
      for (let y = 26, side = 1; y > top + 2; y -= 5, side = -side) {
        const reach = Math.min(11, 4 + grow / 3);
        s.poly(
          [
            [15, y],
            [15 + side * reach, y - 6],
            [15 + side * (reach - 3), y - 1],
          ],
          "leaf",
          { lo: 1 },
        );
      }
      if (stage === "full") s.ell(17, 9, 22, 18, "lime", { lo: 1 });
      if (stage === "ripe") {
        s.ell(17, 7, 23, 19, "gold", { lo: 2 });
        s.ell(7, 12, 12, 21, "gold", { lo: 2 });
        s.line("15,3 12,0", "gold", 2);
        s.line("15,3 18,0", "gold", 2);
      }
      return;
    }
    const spread = 3 + grow / 3;
    for (const [dx, lift] of [
      [-0.8, 0.45],
      [0.8, 0.45],
      [0, 0.75],
    ]) {
      const x = 15 + dx * spread;
      const y = 27 - lift * Math.min(grow, 20);
      s.line(
        [
          [15, 29],
          [x, y],
        ],
        "leaf",
        2,
      );
      const r = 2 + grow / 5;
      s.ell(x - r, y - r * 0.8, x + r, y + r * 0.8, "leaf", { lo: 2 });
    }
    if (stage === "full" || stage === "ripe")
      for (const [x, y] of pts("8,14 15,7 22,13"))
        s.box(x, y, x + 2, y + 2, "pink", 1, { lo: 0 });
    if (stage === "ripe")
      for (const [x, y] of pts("5,24 20,25 12,26"))
        s.ell(x, y, x + 7, y + 5, "brass", { lo: 2 });
  });
}

export const CROP_STAGES = [
  "seed",
  "seedling",
  "small",
  "medium",
  "full",
  "ripe",
  "dead",
];
for (const kind of ["corn", "potato"])
  for (const stage of CROP_STAGES)
    ITEMS[`farm_${kind}_${stage}`] = crop(kind, stage);

/** Tilled soil, dry or watered. */
for (const [name, tones] of [
  ["farm_dry", ["b8746a", "9c5a5c", "d79a7c"]],
  ["farm_wet", ["7f4a62", "653653", "9a5f78"]],
])
  ITEMS[name] = draw((s) => {
    const [soil, furrow, crest] = tones.map(h);
    s.box(0, 0, 31, 31, flat(soil), 3, { lo: 0, hi: 0 });
    for (const y of [5, 13, 21, 29]) {
      s.rect(2, y, 29, y + 1, furrow);
      s.rect(2, y - 3, 29, y - 3, crest);
    }
  });

// ---------- effects ----------

ITEMS.bullet = draw((s) => {
  s.rect(4, 15, 17, 16, c("gold", 0));
  s.rect(9, 14, 20, 17, c("lamp", 0));
  s.poly("18,11 21,14 27,15 21,18 18,21 19,16", "gold", { lo: 1 });
});
ITEMS.laser = draw((s) => {
  s.rect(3, 14, 28, 17, c("teal", 0));
  s.rect(5, 15, 28, 16, WHITE);
});

/** Paper bursts: a star, a puff and a shower of confetti. */
function star(s, cx, cy, outer, inner, points, name) {
  const corners = range(points * 2).map((i) => {
    const r = i % 2 ? inner : outer;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });
  s.poly(corners, name, { lo: 2, hi: 0 });
}
export const BLASTS = [
  draw((s) => {
    star(s, 31, 31, 22, 11, 8, "gold");
    star(s, 31, 31, 14, 8, 8, "lamp");
    s.ell(26, 26, 36, 36, flat(WHITE));
  }, 64),
  draw((s) => {
    star(s, 31, 31, 31, 19, 9, "coral");
    star(s, 31, 31, 23, 14, 9, "gold");
    star(s, 31, 31, 13, 8, 7, "lamp");
  }, 64),
  draw((s) => {
    for (const [x, y, r] of pts("15,19,9 43,14,8 50,38,9 26,46,10 11,38,6"))
      s.ell(x - r, y - r, x + r, y + r, "cream", { lo: 3 });
    const bits = ["coral", "gold", "teal", "pink", "violet", "sky"];
    for (const i of range(18)) {
      const angle = i * 2.4;
      const r = 12 + ((i * 7) % 18);
      const x = Math.round(31 + r * Math.cos(angle));
      const y = Math.round(31 + r * Math.sin(angle));
      s.rect(x, y, x + 2, y + (i % 2), c(bits[i % bits.length]));
    }
  }, 64),
];
