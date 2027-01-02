/** Contract tests for the editor-independent asset compiler. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { compileTiledPrefab, compileTiledTileset } from "./asset-compiler.mjs";
import { decodePNG } from "./png.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "assets-src", "tilesets", "dark-war-terrain.tsj");
const allowedSemanticKeys = new Set(["ground.hole", "structure.wall"]);

test("compiles complete cardinal terrain families", () => {
  const manifest = compileTiledTileset(
    JSON.parse(readFileSync(source, "utf8")),
    source,
    root,
    allowedSemanticKeys,
  );
  assert.equal(manifest.variants.length, 32);
  assert.deepEqual(
    [...new Set(manifest.variants.map((variant) => variant.family))],
    ["hole.cardinal", "wall.concrete.cardinal"],
  );
});

test("rejects an incomplete cardinal family", () => {
  const tileset = JSON.parse(readFileSync(source, "utf8"));
  tileset.tiles = tileset.tiles.filter((tile) => {
    const properties = Object.fromEntries(
      tile.properties.map((property) => [property.name, property.value]),
    );
    return !(
      properties["darkwar.family"] === "hole.cardinal" &&
      properties["darkwar.mask"] === 15
    );
  });
  assert.throws(
    () => compileTiledTileset(tileset, source, root, allowedSemanticKeys),
    /hole\.cardinal missing masks 15/,
  );
});

test("rejects unknown gameplay semantics", () => {
  const tileset = JSON.parse(readFileSync(source, "utf8"));
  const property = tileset.tiles[0].properties.find(
    (candidate) => candidate.name === "darkwar.semanticKey",
  );
  property.value = "ground.not-real";
  assert.throws(
    () => compileTiledTileset(tileset, source, root, allowedSemanticKeys),
    /unknown semantic key ground\.not-real/,
  );
});

test("compiles semantic prefab layers and typed markers", () => {
  const prefabSource = join(
    root,
    "assets-src",
    "prefabs",
    "cave-rest-stop.tmj",
  );
  const registry = JSON.parse(
    readFileSync(join(root, "assets-src", "semantic-keys.json"), "utf8"),
  );
  const prefab = compileTiledPrefab(
    JSON.parse(readFileSync(prefabSource, "utf8")),
    prefabSource,
    root,
    new Set(registry.keys),
  );
  assert.equal(prefab.key, "cave.rest-stop");
  assert.equal(prefab.layers.ground.length, 120);
  assert.equal(prefab.layers.elevation.filter(Number.isInteger).length, 4);
  assert.deepEqual(
    prefab.markers.map((marker) => marker.kind),
    ["socket", "socket", "spawn", "portal", "require"],
  );
});

test("compiles readable sign markers without leaking editor tile ids", () => {
  const prefabSource = join(
    root,
    "assets-src",
    "prefabs",
    "settlement-workshop.tmj",
  );
  const registry = JSON.parse(
    readFileSync(join(root, "assets-src", "semantic-keys.json"), "utf8"),
  );
  const prefab = compileTiledPrefab(
    JSON.parse(readFileSync(prefabSource, "utf8")),
    prefabSource,
    root,
    new Set(registry.keys),
  );
  assert.deepEqual(
    prefab.markers.find((marker) => marker.kind === "sign"),
    {
      id: 4,
      kind: "sign",
      name: "workshop-notice",
      x: 4,
      y: 1,
      properties: { "darkwar.sign": "settlement.workshop-notice" },
    },
  );
});

test("wall caps and fascias meet across intact and damaged neighbors", () => {
  const atlas = decodePNG(
    readFileSync(join(root, "app/assets/img/sprites.png")),
  );
  const pixel = (row, mask, x, y) => {
    const atlasX = (mask % 8) * 32 + x;
    const atlasY = (row + (mask >> 3) * 2) * 32 + y;
    const index = (atlasY * atlas.width + atlasX) * 4;
    return atlas.data.subarray(index, index + 4);
  };

  for (const intact of [18, 30, 79]) {
    for (let wear = 0; wear < 3; wear++) {
      const damaged = intact + 4 * wear;
      for (const [east, west] of [
        [2, 8],
        [3, 9],
        [6, 12],
        [7, 13],
      ]) {
        for (let y = 0; y < 64; y++) {
          // Caps are plain, so they match across the join. Faces carry a
          // repeating pattern, so damage must leave its edge columns alone.
          const neighbor = y < 43 ? [east, 31] : [west, 0];
          assert.deepEqual(
            pixel(intact, neighbor[0], neighbor[1], y),
            pixel(damaged, west, 0, y),
          );
          assert.deepEqual(
            pixel(intact, east, 31, y),
            pixel(damaged, east, 31, y),
          );
        }
      }
      // The next cap starts precisely one cell lower. Its top row should meet
      // the last opaque row in the northern cap without an intervening face.
      for (let x = 3; x < 29; x++) {
        assert.equal(pixel(damaged, 4, x, 42)[3], 255);
        assert.equal(pixel(damaged, 4, x, 43)[3], 0);
        assert.equal(pixel(intact, 1, x, 11)[3], 255);
        assert.equal(pixel(intact, 0, x, 63)[3], 255);
      }
    }
  }
});

test("door art leaves a passage when open and retains the wall edges", () => {
  const atlas = decodePNG(
    readFileSync(join(root, "app/assets/img/sprites.png")),
  );
  const frames = JSON.parse(
    readFileSync(join(root, "src/generated/sprite-frames.json"), "utf8"),
  );
  const alpha = (door, x, y) => {
    const [column, row] = frames[door];
    return atlas.data[((row * 32 + y) * atlas.width + column * 32 + x) * 4 + 3];
  };
  const materials = Object.keys(frames)
    .map((key) => /^door_(.+)_across_closed$/.exec(key)?.[1])
    .filter(Boolean);
  assert.ok(materials.length >= 4);
  for (const material of materials) {
    const across = `door_${material}_across`;
    const along = `door_${material}_along`;
    assert.equal(alpha(`${across}_closed`, 15, 54), 255);
    assert.equal(alpha(`${across}_open`, 15, 54), 0);
    assert.equal(alpha(`${across}_open`, 0, 54), 255);
    assert.equal(alpha(`${across}_open`, 31, 54), 255);
    assert.equal(alpha(`${along}_closed`, 15, 42), 255);
    assert.equal(alpha(`${along}_open`, 15, 42), 0);
  }
});

import { compileBuildingMasks } from "./building-masks.mjs";
import { constructionAtlas } from "./construction-art.mjs";

test("construction masks and sprite panels match their reviewed sources", () => {
  const map = JSON.parse(
    readFileSync(join(root, "assets-src/construction.tmj"), "utf8"),
  );
  const masks = JSON.parse(
    readFileSync(join(root, "src/generated/building-masks.json"), "utf8"),
  );
  assert.deepEqual(compileBuildingMasks(map), masks.masks);
  assert.deepEqual(
    constructionAtlas(),
    readFileSync(join(root, "app/assets/img/construction.png")),
  );
  map.layers[0].objects.pop();
  assert.throws(() => compileBuildingMasks(map), /shed.*approach/);
  map.layers[0].objects[1].y = 0;
  assert.throws(() => compileBuildingMasks(map), /shed.*overlap/);
});

function cloneMap(map) {
  return JSON.parse(JSON.stringify(map));
}

function compactOrthogonalMap() {
  const tile = (id, name, x, y, width = 32, height = 32) => ({
    id,
    name,
    x,
    y,
    width,
    height,
    rotation: 0,
  });
  return {
    tilewidth: 32,
    tileheight: 32,
    orientation: "orthogonal",
    width: 4,
    height: 4,
    layers: [
      {
        name: "forge",
        objects: [
          tile(1, "solid", 0, 0, 96, 32),
          tile(2, "solid", 0, 32),
          tile(3, "bench", 32, 32),
          tile(4, "solid", 0, 64),
          tile(5, "approach", 32, 64),
        ],
      },
    ],
  };
}

test("rejects construction mask defects with the offending key", () => {
  const valid = compactOrthogonalMap();
  const cases = [
    {
      label: "duplicate names",
      tweak: (map) => {
        map.layers.push({ name: "forge", objects: [] });
      },
      diagnostic: /Mask forge: duplicate or empty key/,
    },
    {
      label: "missing pivot",
      tweak: (map) => {
        map.layers[0].objects[2].name = "solid";
      },
      diagnostic: /Mask forge: missing pivot/,
    },
    {
      label: "duplicate pivots",
      tweak: (map) => {
        map.layers[0].objects[1].name = "anchor";
      },
      diagnostic: /Mask forge: need exactly one single-cell pivot/,
    },
    {
      label: "out-of-bounds rectangle",
      tweak: (map) => {
        map.layers[0].objects[4].x = 128;
      },
      diagnostic: /Mask forge: invalid rectangle 5/,
    },
    {
      label: "misaligned rectangle",
      tweak: (map) => {
        map.layers[0].objects[4].x = 16;
      },
      diagnostic: /Mask forge: invalid rectangle 5/,
    },
    {
      label: "overlapping cells",
      tweak: (map) => {
        map.layers[0].objects[1].y = 0;
      },
      diagnostic: /Mask forge: overlap at 0,0/,
    },
    {
      label: "bench with only a diagonal approach",
      tweak: (map) => {
        map.layers[0].objects[4].x = 64;
      },
      diagnostic: /Mask forge: bench needs an adjacent approach/,
    },
  ];
  for (const { label, tweak, diagnostic } of cases) {
    const map = cloneMap(valid);
    tweak(map);
    assert.throws(() => compileBuildingMasks(map), diagnostic, label);
  }
});

test("compiles an asymmetric footprint to stable pivot-relative offsets", () => {
  const map = compactOrthogonalMap();
  const snapshot = cloneMap(map);
  const first = compileBuildingMasks(map);
  const second = compileBuildingMasks(map);
  assert.deepEqual(first, [
    {
      key: "forge",
      offsets: [
        [-1, -1, "solid"],
        [0, -1, "solid"],
        [1, -1, "solid"],
        [-1, 0, "solid"],
        [0, 0, "bench"],
        [-1, 1, "solid"],
        [0, 1, "approach"],
      ],
    },
  ]);
  assert.deepEqual(second, first);
  assert.deepEqual(map, snapshot);
});

test("packed actors have distinct artwork and transparent margins", () => {
  const atlas = decodePNG(
    readFileSync(join(root, "app/assets/img/sprites.png")),
  );
  const frames = JSON.parse(
    readFileSync(join(root, "src/generated/sprite-frames.json"), "utf8"),
  );
  const signatures = new Set();
  for (const name of [
    "player_down_0",
    "player_left_0",
    "player_right_0",
    "player_up_0",
    "marda",
    "bram",
    "moppet",
    "copier",
    "cybercop",
    "mutant",
    "rat",
    "zyth",
  ]) {
    const [col, row, w, h] = frames[name];
    const bytes = [];
    let opaque = 0;
    for (let y = 0; y < h * 32; y++) {
      const start = ((row * 32 + y) * atlas.width + col * 32) * 4;
      const line = atlas.data.subarray(start, start + w * 32 * 4);
      bytes.push(...line);
      for (let i = 3; i < line.length; i += 4) if (line[i]) opaque++;
    }
    assert.ok(
      opaque > 45 && opaque < w * h * 32 * 32,
      "invalid coverage for " + name,
    );
    const signature = Buffer.from(bytes).toString("base64");
    assert.ok(!signatures.has(signature), "duplicate art for " + name);
    signatures.add(signature);
  }
});
