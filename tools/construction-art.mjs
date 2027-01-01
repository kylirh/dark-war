/**
 * Player-built structures in construction.png, drawn with the cut-paper kit.
 * `src/client/systems/building-art.ts` holds the matching panel positions.
 */
import { encodePNG } from "./png.mjs";
import { blob, c, flat, flip, INK, range, S, WHITE } from "./art/kit.mjs";

/** Cottage built from crates under an upturned boat. Facing 0 is the front. */
function cottage(facing) {
  const side = facing % 2 === 1;
  const w = side ? 80 : 112;
  const height = side ? 144 : 112;
  const s = new S(w, height);
  const eaves = height - 52;
  const right = w - 12;
  s.box(11, eaves, right, height - 3, "cream", 0, { lo: 4 });
  for (let y = eaves + 10; y < height - 6; y += 9)
    s.rect(11, y, right - 4, y, c("cream", 2));
  // Patches where planks ran out.
  s.box(11, height - 24, 30, height - 11, "mint", 0, { lo: 1 });
  s.box(right - 22, eaves + 9, right - 3, eaves + 18, "pink", 0, { lo: 1 });
  const windowAt = (x) => {
    s.box(x, eaves + 15, x + 17, eaves + 33, "wood", 1, { lo: 2 });
    s.box(x + 3, eaves + 18, x + 14, eaves + 29, "window", 0, { lo: 2 });
    s.rect(x + 8, eaves + 18, x + 9, eaves + 29, c("wood"));
    s.box(x - 2, eaves + 33, x + 19, eaves + 39, "teal", 1, { lo: 2 });
    ["pink", "gold", "coral"].forEach((name, i) =>
      s.ell(x + i * 6, eaves + 28, x + 5 + i * 6, eaves + 33, name, { lo: 1 }),
    );
  };
  if (facing === 0) {
    s.box(44, eaves + 6, 67, height - 2, "coral", 1, { lo: 3 });
    s.rect(47, eaves + 9, 63, eaves + 13, WHITE);
    for (const y of [eaves + 17, eaves + 28])
      for (const x of [47, 56])
        s.box(x, y, x + 7, y + 8, "window", 0, { lo: 1 });
    s.rect(63, eaves + 30, 64, eaves + 34, c("gold"));
    s.box(40, height - 5, 71, height - 1, "steel", 1, { lo: 2 });
    windowAt(18);
    windowAt(75);
  } else if (facing === 2) {
    windowAt(22);
    windowAt(48);
    windowAt(74);
  } else {
    windowAt(18);
    windowAt(44);
  }
  // Upturned hull. Seen end-on it runs away from the camera.
  const middle = w / 2;
  const top = side ? 14 : 20;
  const hull = s.mask((d) =>
    d.polygon([
      [2, eaves - 2],
      [side ? 5 : 10, eaves - 22],
      [side ? 12 : 26, top + 10],
      [middle, top],
      [w - (side ? 13 : 27), top + 10],
      [w - (side ? 6 : 11), eaves - 22],
      [w - 3, eaves - 2],
      [w - 5, eaves + 4],
      [4, eaves + 4],
    ]),
  );
  s.part(hull, "teal", { lo: 5, hi: 2 });
  for (const y of range(top, eaves + 5))
    for (const x of range(w)) {
      if (!s.has(hull, x, y)) continue;
      const row = y + (x - middle) ** 2 / (side ? 90 : 210);
      const band = side ? Math.floor(row) % 34 : row - top;
      if (band > 14 && band < 22) s.put(x, y, c("cream", x > w - 16 ? 2 : 1));
      else if (Math.floor(row) % 12 === 0) s.put(x, y, c("teal", 2));
    }
  s.box(1, eaves, w - 2, eaves + 7, "wood", 2, { lo: 3 });
  // Teapot chimney.
  s.box(w - 31, top - 2, w - 21, top + 14, "steel", 1, { lo: 3 });
  s.ell(w - 37, top - 13, w - 15, top, "pink", { lo: 3 });
  s.line(`${w - 15},${top - 6} ${w - 8},${top - 12}`, "pink", 3);
  s.ell(w - 29, top - 14, w - 23, top - 10, "gold", { lo: 1 });
  return s;
}

/** Tower cap: a dresser's top drawer under a washing-line flagpole. */
function towerCap() {
  const s = new S(112, 96);
  s.line("55,2 55,46", "wood", 3);
  s.poly("57,3 84,7 76,12 84,18 57,16", "coral", { lo: 2 });
  s.rect(60, 8, 66, 11, WHITE);
  s.box(30, 38, 80, 62, "violet", 3, { lo: 3, hi: 2 });
  s.ell(46, 42, 64, 58, "cream", { lo: 2 });
  s.line("55,50 55,45", flat(INK), 1);
  s.line("55,50 59,52", flat(c("coral")), 1);
  s.box(16, 58, 95, 88, "mint", 2, { lo: 4, hi: 2 });
  for (const x of [22, 40, 58, 76])
    s.box(x, 64, x + 11, 78, "window", 1, { lo: 2 });
  s.box(5, 82, 106, 95, "wood", 2, { lo: 3, hi: 2 });
  return s;
}

/** One storey, as a pulled-out drawer. Repeats, so its edges line up. */
function towerFloor(lobby) {
  const s = new S(112, 64);
  s.rect(8, 0, 103, 63, c("plum", 2));
  s.box(10, 2, 101, 59, lobby ? "coral" : "teal", 2, { lo: 4, hi: 2 });
  s.rect(6, 60, 105, 63, c("wood"));
  s.rect(6, 60, 105, 60, c("wood", 0));
  if (!lobby) {
    for (const x of [17, 42, 67])
      s.box(x, 9, x + 17, 31, "window", 1, { lo: 3 });
    for (const x of [25, 50, 75]) s.rect(x, 9, x + 1, 31, c("teal"));
    s.ell(51, 41, 61, 51, "gold", { lo: 2 });
    // Somebody's laundry.
    s.line("14,37 97,37", flat(c("paper")), 1);
    s.poly("20,37 32,37 31,49 21,49", "pink", { lo: 1 });
    s.poly("72,37 86,37 84,51 80,51 79,43 78,51 74,51", "sky", { lo: 1 });
    return s;
  }
  s.box(30, 6, 81, 14, "cream", 1, { lo: 2 });
  for (const x of range(36, 78, 6)) s.rect(x, 9, x + 2, 10, c("coral", 2));
  s.box(36, 18, 75, 62, "ink", 1, { lo: 0, hi: 0 });
  s.box(39, 21, 54, 61, "glass", 0, { lo: 2 });
  s.box(57, 21, 72, 61, "glass", 0, { lo: 2 });
  s.rect(51, 38, 52, 45, c("gold"));
  s.rect(59, 38, 60, 45, c("gold"));
  for (const x of [16, 84]) {
    s.ell(x - 2, 30, x + 14, 48, "leaf", { lo: 3, hi: 2 });
    s.box(x, 46, x + 12, 59, "gold", 1, { lo: 3 });
  }
  return s;
}

/** Giant cedar grown in tiers like stacked parasols. */
function cedar() {
  const s = new S(160, 224);
  s.poly(
    "70,150 90,150 93,206 106,221 86,216 80,222 74,216 54,221 67,206",
    "plum",
    {
      lo: 6,
    },
  );
  const tiers = [
    [150, 72, 26],
    [120, 62, 25],
    [92, 52, 24],
    [65, 41, 22],
    [40, 29, 19],
    [20, 16, 16],
  ];
  for (const [y, rx, ry] of tiers) {
    blob(s, 80, y, rx, ry, "leaf", 15, { lo: 6, hi: 2 });
    for (const t of [-0.62, -0.2, 0.3, 0.7]) {
      const x = Math.round(80 + rx * t);
      s.px(
        [
          [x, y - 5],
          [x + 1, y - 5],
          [x + 2, y - 4],
          [x + 3, y - 4],
          [x + 5, y - 7],
        ],
        c("leaf", 0),
      );
    }
    // Paper lanterns hang from each tier.
    for (const t of [-0.75, 0.05, 0.72]) {
      const x = Math.round(80 + rx * t);
      s.ell(x - 3, y + ry - 9, x + 3, y + ry - 2, t > 0.5 ? "coral" : "gold", {
        lo: 2,
      });
    }
  }
  return s;
}

/** Encode a sheet of [surface, x, y] placements. */
export function sheetPNG(width, height, placements) {
  const sheet = new S(width, height);
  for (const [art, x, y] of placements) sheet.over(art, x, y);
  return encodePNG(width, height, Buffer.from(sheet.a.buffer));
}

export function constructionAtlas() {
  const poses = range(8).map((pose) => {
    const art = cottage(pose % 4);
    return [
      pose >= 4 ? flip(art) : art,
      (pose % 4) * 112,
      Math.floor(pose / 4) * 144,
    ];
  });
  return sheetPNG(512, 512, [
    ...poses,
    [towerCap(), 0, 288],
    [towerFloor(false), 0, 384],
    [towerFloor(true), 0, 448],
    [cedar(), 128, 288],
  ]);
}
