# Dark War authoring sources

This directory owns committed art and map-authoring sources. Runtime assets are
generated under `app/assets/`.

Read these in order before making art:

1. [`docs/ART-DIRECTION.md`](../docs/ART-DIRECTION.md) — canonical mood, color,
   rendering, character, environment, and AI-art rules.
2. [`STYLE.md`](STYLE.md) — short sprite checklist.
3. [`docs/TERRAIN-AND-WORLD.md`](../docs/TERRAIN-AND-WORLD.md) — semantic world,
   terrain, elevation, and authoring architecture.
4. [`PREFABS.md`](PREFABS.md) — exact Tiled map, layer, marker, and transform
   contract.
5. [`AI-WORKFLOW.md`](AI-WORKFLOW.md) — how AI may and may not be used for art.

Sprites are drawn in code under `tools/art/`, not in this directory.

Source types:

- `.tsj` — Tiled tileset and Wang/terrain metadata.
- `.tmj` — Tiled semantic maps and prefab stamps.
- `palettes/` — importable working palettes.
- `references/` — older boards and mood references, never production tiles.

Never use an editor tile ID or atlas coordinate as gameplay identity. Authoring
files use stable semantic keys documented in
`docs/prototypes/TERRAIN-SLICE.md`; `npm run gen:visual-assets` generates the
runtime manifests and validates image bounds, semantic families, masks, Wang
metadata, semantic prefab layers, transforms, requirements, and markers.

`legacy/dark-war.aseprite` is retained only as a record of the original art. The
atlas starts transparent, so unnamed and unused cells cannot ship accidentally.
The compiler can still export Aseprite sources listed in `assets.json` when
`aseprite` is on `PATH` or `ASEPRITE` points to the executable; none are active.

The standard authoring loop is:

1. Edit the drawing code in `tools/art/`, or a `.tsj` or `.tmj` here.
2. Run `npm run gen:visual-assets`.
3. Review `app/assets/img/sprites.png` and the game itself; prefab changes also
   regenerate `src/generated/semantic-prefabs.json`.
4. Run `npm test` before committing source and generated output together.
