/** Native pixel panels for ground-anchored construction. All coordinates in pixels. */
import { encodePNG } from "./png.mjs";

export function constructionAtlas() {
  const width = 512,
    height = 512;
  const pixels = Buffer.alloc(width * height * 4);
  let ox = 0,
    oy = 0,
    flip = 0;
  function rect(x, y, w, h, c) {
    if (flip) x = flip - x - w;
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const p = ((j + oy) * width + i + ox) * 4;
        pixels[p] = c >> 16;
        pixels[p + 1] = (c >> 8) & 255;
        pixels[p + 2] = c & 255;
        pixels[p + 3] = 255;
      }
  }
  function oval(x, y, w, h, c) {
    for (let j = -h; j <= h; j++) {
      const r = Math.round(w * Math.sqrt(1 - (j * j) / (h * h)));
      rect(x - r, y + j, 2 * r + 1, 1, c);
    }
  }
  const shade = 0x344363,
    deep = 0x184563,
    blue = 0x35778b,
    teal = 0x28a9a6,
    mint = 0x8ce5c6,
    cream = 0xffedb5,
    gold = 0xffc051,
    clay = 0xca6046,
    coral = 0xf78955,
    wood = 0x995348;
  function glass(x, y, w, h) {
    rect(x - 2, y - 2, w + 4, h + 5, wood);
    rect(x, y, w, h, deep);
    rect(x + 1, y + 2, w - 2, h - 3, teal);
    rect(x + 1, y + 3, w - 2, 3, mint);
    rect(x + 3, y + 2, 3, h - 3, cream);
    rect(x - 3, y + h, w + 6, 2, gold);
  }
  function plant(x, y) {
    rect(x - 5, y, 11, 7, clay);
    rect(x - 6, y, 13, 3, coral);
    rect(x - 4, y + 3, 3, 3, gold);
    oval(x, y - 3, 6, 3, 0x22766a);
    oval(x - 3, y - 5, 4, 3, 0x83c957);
    oval(x + 3, y - 7, 3, 4, 0x4eb867);
    rect(x + 1, y - 10, 3, 3, 0xff86a2);
    rect(x - 4, y - 7, 3, 2, cream);
  }
  // Four elevations, with a mirrored set for asymmetric chimney and planting.
  for (let pose = 0; pose < 8; pose++) {
    const dir = pose % 4,
      side = dir % 2 === 1,
      w = side ? 80 : 112;
    ox = (pose % 4) * 112;
    oy = Math.floor(pose / 4) * 144;
    flip = pose >= 4 ? w : 0;
    const base = side ? 144 : 112,
      roof = base - 51;
    rect(9, roof - 14, w - 18, 64, shade);
    rect(10, roof, w - 20, 45, wood);
    for (let j = 0; j < 5; j++) {
      rect(11, roof + j * 8, w - 22, 7, j % 2 ? coral : 0xf49b60);
      rect(11, roof + j * 8, w - 22, 2, 0xffc478);
    }
    rect(w - 21, roof, 11, 43, clay);
    for (const x of [11, w - 17]) {
      rect(x, roof, 6, 47, wood);
      rect(x, roof, 3, 44, gold);
    }
    if (dir === 0) {
      glass(22, roof + 14, 13, 14);
      glass(76, roof + 14, 13, 14);
      rect(40, roof + 9, 32, 38, wood);
      rect(43, roof + 12, 26, 34, deep);
      rect(47, roof + 16, 18, 13, blue);
      rect(48, roof + 17, 15, 2, teal);
      rect(46, roof + 23, 3, 5, gold);
      rect(53, roof + 20, 8, 2, cream);
      rect(57, roof + 22, 2, 5, cream);
      rect(40, roof + 32, 32, 12, blue);
      rect(38, roof + 30, 36, 4, gold);
      rect(38, roof + 30, 36, 2, cream);
      rect(48, roof + 37, 15, 2, mint);
      rect(37, roof + 46, 38, 4, clay);
    } else {
      for (let x = 23; x < w - 29; x += 23) glass(x, roof + 14, 15, 17);
      if (side)
        rect((dir === 1) !== pose >= 4 ? 7 : w - 12, roof + 15, 5, 29, teal);
    }
    rect(5, roof - 2, w - 10, 11, deep);
    rect(3, roof, w - 6, 5, blue);
    const rows = side ? 10 : 6;
    for (let row = 0; row < rows; row++) {
      const inset = 3 + rows - row,
        y = roof - rows * 8 + row * 8;
      rect(inset, y, w - 2 * inset, 8, blue);
      for (let x = inset; x < w - inset; x += 15) {
        const len = Math.min(14, w - inset - x);
        rect(x, y, len, 7, (x + row) % 6 === 0 ? 0x4ac6b3 : teal);
        rect(x, y, len, 2, mint);
        rect(x, y + 2, 2, 4, 0x55cfbd);
      }
    }
    rect(9, roof - rows * 8 - 3, w - 18, 5, blue);
    rect(10, roof - rows * 8 - 3, w - 20, 2, cream);
    const chimney = roof - rows * 8 - 9;
    rect(19, chimney, 12, 20, clay);
    rect(20, chimney, 5, 18, coral);
    rect(17, chimney - 1, 16, 5, shade);
    rect(17, chimney - 2, 16, 2, gold);
    if (dir === 0) {
      rect(34, roof + 4, 44, 8, clay);
      for (let x = 34; x < 78; x += 6) {
        rect(x, roof + 3, 6, 7, x % 12 === 4 ? cream : coral);
        rect(x, roof + 10, 5, 3, x % 12 === 4 ? gold : clay);
      }
    }
    plant(19, base - 8);
    plant(w - 25, base - 10);
  }
  // Tower cap, repeating floors and lobby. Vertical joins share a cornice.
  ox = 0;
  oy = 288;
  flip = 0;
  rect(54, 1, 3, 46, blue);
  rect(57, 3, 25, 12, clay);
  rect(57, 3, 21, 9, coral);
  rect(57, 4, 8, 6, gold);
  rect(34, 36, 44, 25, blue);
  rect(36, 39, 39, 12, teal);
  rect(37, 40, 26, 4, mint);
  rect(16, 48, 80, 38, deep);
  rect(17, 48, 74, 34, blue);
  rect(19, 49, 49, 20, teal);
  for (let i = 0; i < 5; i++) glass(24 + i * 14, 55, 8, 14);
  rect(9, 76, 94, 22, blue);
  rect(9, 76, 90, 5, cream);
  rect(9, 81, 90, 5, gold);
  for (let floor = 0; floor < 2; floor++) {
    oy = 384 + floor * 64;
    rect(8, 0, 96, 64, deep);
    rect(9, 0, 84, 60, blue);
    rect(10, 0, 71, 58, 0x579ba3);
    for (let x = 12; x <= 92; x += 16) {
      rect(x, 1, 4, 60, gold);
      rect(x, 1, 2, 59, cream);
      if (x >= 92) break;
      for (let y = 8; y < 50; y += 24) {
        rect(x + 5, y, 10, 18, deep);
        rect(x + 6, y + 2, 8, 15, (x + y) % 5 ? teal : gold);
        rect(x + 6, y + 2, 8, 4, (x + y) % 5 ? mint : cream);
      }
    }
    rect(5, 0, 102, 7, shade);
    rect(4, 0, 104, 4, teal);
    rect(4, 0, 99, 2, mint);
    if (!floor) {
      rect(17, 52, 44, 9, deep);
      for (let x = 20; x < 61; x += 6) rect(x, 54, 2, 6, mint);
      plant(25, 48);
      plant(50, 47);
    } else {
      rect(32, 21, 47, 43, shade);
      rect(36, 24, 39, 37, teal);
      for (const x of [39, 57]) glass(x, 27, 13, 29);
      rect(25, 15, 61, 9, clay);
      rect(26, 15, 58, 5, coral);
      rect(26, 15, 58, 2, cream);
      rect(27, 60, 56, 4, gold);
      plant(18, 56);
      plant(91, 56);
    }
  }
  // Layered cedar with swept boughs, sunlit tips and clusters of copper cones.
  ox = 128;
  oy = 288;
  rect(69, 97, 23, 124, wood);
  rect(70, 112, 8, 108, clay);
  rect(71, 177, 4, 36, coral);
  rect(62, 216, 36, 6, wood);
  rect(59, 220, 14, 4, clay);
  rect(65, 216, 4, 5, coral);
  let seed = 761;
  const rand = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let layer = 0; layer < 6; layer++) {
    const y = 163 - layer * 25,
      span = 60 - layer * 9;
    oval(80, y - 10, span + 4, 23, deep);
    for (let x = -span; x <= span; x += 12) {
      const cy = y - Math.floor((x * x) / (span * 5)) - rand(6);
      oval(80 + x, cy, 15, 12, 0x175967);
      oval(79 + x, cy - 6, 14, 12, 0x248579);
      oval(76 + x, cy - 12, 10, 9, x < 12 ? 0x45ae80 : 0x289175);
      oval(72 + x, cy - 15, 6, 4, x < 12 ? 0x96d65d : 0x63b85d);
      if (rand(4) === 1) {
        oval(80 + x, cy + 7, 3, 5, wood);
        rect(78 + x, cy + 3, 3, 5, coral);
        rect(79 + x, cy + 3, 2, 2, gold);
      }
    }
  }
  oval(78, 19, 12, 16, 0x298274);
  oval(74, 14, 8, 12, 0x63b85d);
  oval(71, 11, 4, 7, 0xb5de6a);
  return encodePNG(width, height, pixels);
}
