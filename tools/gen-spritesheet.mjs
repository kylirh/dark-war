/**
 * Generate Dark War's sprite atlas, the vehicle sheet and the packed-frame
 * table. All art is drawn in code by `tools/art/`; nothing is sampled.
 *
 *   node tools/gen-spritesheet.mjs
 *
 * Tiles and items sit in fixed cells that match src/engine/config/sprites.ts.
 * Anything taller or wider than a cell is packed into the free space, and its
 * place is written to src/generated/sprite-frames.json.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import { CREATURES } from "./art/creatures.mjs";
import { BLASTS, CROP_STAGES, ITEMS } from "./art/items.mjs";
import { c, h, range, S } from "./art/kit.mjs";
import { PROPS } from "./art/props.mjs";
import * as terrain from "./art/terrain.mjs";
import { TAURUS_SHEET } from "./art/vehicles.mjs";
import { darkWarIcon } from "./branding-art.mjs";
import { sheetPNG } from "./construction-art.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const IMAGES = join(ROOT, "app", "assets", "img");
const CELL = 32;
const COLUMNS = 16;
/** 4096 px, the largest texture every supported phone accepts. */
const ROWS = 128;

const atlas = new S(COLUMNS * CELL, ROWS * CELL);
const taken = new Uint8Array(COLUMNS * ROWS);

function claim(column, row, w, height) {
  for (const y of range(row, row + height))
    for (const x of range(column, column + w)) {
      const index = y * COLUMNS + x;
      if (taken[index]) throw new Error(`Atlas cell ${x},${y} is used twice`);
      taken[index] = 1;
    }
}

/** Put art in a fixed cell. */
function place(column, row, art) {
  claim(column, row, Math.ceil(art.w / CELL), Math.ceil(art.h / CELL));
  atlas.over(art, column * CELL, row * CELL);
}

function row(y, names, x = 0) {
  names.forEach((name, i) => {
    if (name) place(x + i, y, ITEMS[name]);
  });
}

// ---------- fixed cells ----------

for (const [x, variant] of [
  [1, 0],
  [8, 1],
  [9, 2],
])
  place(x, 0, terrain.carpet(variant));
place(4, 0, terrain.stairs(false));
place(5, 0, terrain.stairs(true));
place(13, 0, terrain.floorCracks());
place(14, 0, terrain.hole(0));

row(3, [
  "pistol",
  "ammo",
  "medkit",
  "keycard",
  "grenade",
  "land_mine",
  "land_mine_active",
  "ctdm",
  "powercell",
]);
row(5, [
  "butcher-knife",
  "laser-pistol",
  "gyrojet-smg",
  "gyrojet-shotgun",
  "macro-metal-sword",
  "vibra-sword",
  "jacket",
  "panic-button",
  "holowall",
  "bone",
  "cookie",
  "black-pill",
  "coin",
  "rock",
  "rubble",
  "trash",
]);
row(6, [
  "metal-scraps",
  "vending",
  "laser",
  "manipulator",
  "wall-block",
  "building-block",
  "fence-block",
  null,
  "door-item",
  "tree-item",
  "light-item",
  "pickaxe",
]);
row(43, [
  "hoe",
  "watering_can",
  "corn_seed",
  "potato_seed",
  "corn",
  "potato",
  "farm_dry",
  "farm_wet",
]);
const crops = ["corn", "potato"].flatMap((kind) =>
  CROP_STAGES.map((stage) => `farm_${kind}_${stage}`),
);
row(43, crops.slice(0, 8), 8);
row(44, crops.slice(8));
row(101, [
  ...["common", "epic", "legendary"].map((tier) => `jacket-${tier}`),
  ...["common", "epic", "legendary"].map((tier) => `hat-${tier}`),
]);
const WEAPONS = [
  "pistol",
  "laser-pistol",
  "gyrojet-smg",
  "gyrojet-shotgun",
  "butcher-knife",
  "macro-metal-sword",
  "vibra-sword",
];
row(
  102,
  ["epic", "legendary"].flatMap((tier) => WEAPONS.map((w) => `${w}-${tier}`)),
);

/** A pull-down screen pretending to be a wall. */
const mirage = new S(CELL, CELL);
mirage.box(0, 0, 31, 31, "sky", 0, { lo: 2, hi: 2 });
for (const y of range(4, 30, 5)) mirage.rect(2, y, 29, y, c("sky", 0));
mirage.line("6,24 22,8", "paper", 2);
place(7, 6, mirage);

const SLABS = ["walk", "steel"].flatMap((name) =>
  [1, 0, 2].map((tone) => {
    const slab = terrain.slab(
      name,
      tone,
      name === "walk" ? "d9a9a6" : "7f86b4",
    );
    return name === "walk"
      ? slab
      : slab.recolor([
          [c("steel", 0), h("c3c8e2")],
          [c("steel"), h("b2b9da")],
          [c("steel", 2), h("a3a9d0")],
        ]);
  }),
);
SLABS.forEach((slab, i) => place(i, 4, slab));
// Cells Tiled shows as the semantic palette.
const firstCell = (name) => {
  const s = new S(CELL, CELL);
  return s.over(terrain.PATCHES[name]);
};
place(8, 4, ITEMS.rubble);
place(10, 4, firstCell("meadow"));

const WALL_BLOCKS = [
  ["concrete", 0, 18],
  ["wood", 0, 30],
  ["stone", 0, 79],
  ["greenhouse", 0, 103],
  ["regolith", 8, 24],
  ["sandstone", 8, 79],
];
for (const [material, x, y] of WALL_BLOCKS)
  for (const damage of range(3))
    for (const mask of range(16))
      place(
        x + (mask % 8),
        y + damage * 4 + Math.floor(mask / 8) * 2,
        terrain.wall(material, mask, damage),
      );

for (const mask of range(16)) {
  place(mask, 42, terrain.hole(mask));
  place(mask, 57, terrain.roof(mask, false));
  place(mask, 58, terrain.roof(mask, true));
  place(mask, 77, terrain.terrace(mask, false));
  place(mask, 78, terrain.terrace(mask, true));
  place(mask, 97, terrain.fence(mask));
  place(mask, 121, terrain.basinRim(mask));
  place(8 + (mask % 8), 105 + Math.floor(mask / 8), terrain.rail(mask));
}

// ---------- packed sprites ----------

const frames = {};

/** First free spot, scanning down the sheet. */
function pack(name, w, height) {
  for (const y of range(ROWS - height + 1))
    for (const x of range(COLUMNS - w + 1)) {
      const free = range(height).every((j) =>
        range(w).every((i) => !taken[(y + j) * COLUMNS + x + i]),
      );
      if (!free) continue;
      claim(x, y, w, height);
      frames[name] = [x, y, w, height];
      return [x * CELL, y * CELL];
    }
  throw new Error(`The atlas is full: no room for ${name}`);
}

/** Flat art that fills whole cells. */
const packed = [];
const sheet = (name, art) =>
  packed.push({
    name,
    art,
    w: art.w / CELL,
    height: art.h / CELL,
    dx: 0,
    dy: 0,
  });

/** Standing art: the drawing's center line and feet keep their place. */
function billboard(name, art) {
  const [left, top, right, bottom] = art.bounds();
  const reach = Math.max(art.w / 2 - left, right + 1 - art.w / 2);
  const w = Math.ceil((reach * 2) / CELL);
  const height = Math.ceil((bottom + 1 - top) / CELL);
  packed.push({
    name,
    art,
    w,
    height,
    dx: Math.floor((w * CELL - art.w) / 2),
    dy: height * CELL - bottom - 1,
  });
}

const rims = (list) => {
  const s = new S(COLUMNS * CELL, 3 * CELL);
  list.forEach((rim, i) =>
    s.over(rim, (i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL),
  );
  return s;
};
sheet("path_rims", rims(terrain.PATH_RIMS));
sheet("deep_rims", rims(terrain.DEEP_RIMS));
sheet("shore_rims", rims(terrain.SHORE_RIMS));
for (const [name, art] of Object.entries(terrain.PATCHES))
  sheet(`ground_${name}`, art);
sheet("hydroponics_floor", terrain.checkTile());
sheet("hydroponics_floor_moss", terrain.checkTile("moss"));
sheet("hydroponics_floor_drain", terrain.checkTile("drain"));
sheet("floorboards", terrain.boards("wood"));
sheet("boardwalk", terrain.boardwalk());
const steps = new S(CELL, CELL);
for (const y of range(0, 32, 8)) {
  steps.rect(0, y, 31, y + 7, c("walk", 1));
  steps.rect(0, y, 31, y + 1, c("walk", 0));
  steps.rect(0, y + 6, 31, y + 7, c("plum", 0));
}
sheet("steps", steps);
for (const material of Object.values(WALL_BLOCKS).map(([name]) => name))
  for (const state of ["closed", "open", "locked"]) {
    sheet(
      `door_${material}_across_${state}`,
      terrain.door(material, true, state),
    );
    sheet(
      `door_${material}_along_${state}`,
      terrain.door(material, false, state),
    );
  }
BLASTS.forEach((art, i) => sheet(`explosion_${i + 1}`, art));
sheet("bullet", ITEMS.bullet);
sheet("chowder", ITEMS.chowder);

/** Flat overlays and wall fittings keep their exact cell position. */
const OVERLAYS = [
  "weeds_few",
  "weeds",
  "weeds_dense",
  "scrub",
  "scrub_dense",
  "pebbles",
  "flagstones",
  "ore_seam",
  "mine_grit",
  "mine_slabs",
  "waste_cracks",
  "waste_ripple",
  "road_crack",
  "petals",
  "skylight",
  "roof_dish",
  "wall_lamp",
  "wall_vent",
  "wall_crystal",
  "grow_lamp",
  "mine_lamp",
  "mine_brace",
];
for (const name of OVERLAYS) sheet(name, PROPS[name]());

const SCENERY = [
  "tree",
  "tree_ember",
  "boathouse",
  "drawer",
  "drawer_mint",
  "drawer_pink",
  "drawer_violet",
  "teapotflower",
  "tubplanter",
  "suitcases",
  "lamp",
  "rock",
  "tv",
  "sign",
  "washer",
  "tyres",
  "desk",
  "cabinet",
  "copier",
  "cooler",
  "fern",
  "glowcaps",
  "stalagmite",
  "mine_ore",
  "boulder",
  "desert_bloom",
  "mine_entrance",
  "cave_mouth",
  "megacorp",
  "grass_blades",
  "weeds_blades",
  "gravestone",
  "bench",
];
// "rock" is also an item, which owns that key.
for (const name of SCENERY)
  billboard(name === "rock" ? "rockpile" : name, PROPS[name]());
for (const [name, art] of Object.entries(CREATURES)) billboard(name, art);

packed.sort(
  (a, b) => b.height * b.w - a.height * a.w || a.name.localeCompare(b.name),
);
for (const { name, art, w, height, dx, dy } of packed) {
  const [x, y] = pack(name, w, height);
  atlas.over(art, x + dx, y + dy);
}

writeFileSync(
  join(ROOT, "src", "generated", "sprite-frames.json"),
  await format(
    JSON.stringify(
      Object.fromEntries(
        Object.entries(frames).sort(([a], [b]) => a.localeCompare(b)),
      ),
    ),
    { parser: "json" },
  ),
);
writeFileSync(join(IMAGES, "favicon.png"), darkWarIcon());
writeFileSync(
  join(IMAGES, "sprites.png"),
  sheetPNG(atlas.w, atlas.h, [[atlas, 0, 0]]),
);
writeFileSync(join(IMAGES, "taurus.png"), sheetPNG(256, 288, TAURUS_SHEET));
const used = taken.reduce((sum, v) => sum + v, 0);
console.log(
  `sprites: ${atlas.w}x${atlas.h}, ${used} of ${taken.length} cells, ${packed.length} packed`,
);
