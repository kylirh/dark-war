# Dark War Art Direction

This is the canonical visual and emotional contract for Dark War. Art, UI,
effects, animation, level dressing, and generated concepts must follow it. Read
it before changing visual assets. `docs/TERRAIN-AND-WORLD.md` remains canonical
for world behavior and storage; this document decides how that world feels.

## The promise

**Dark War is a cheerful rebuilding adventure set after the end of the world.**

The setting supplies strange ruins, salvaged technology, odd creatures, and
occasional danger. The player's everyday fantasy is making a place better:
exploring, repairing, planting, building, befriending, and turning discarded
things into a home. Combat creates contrast and excitement, but devastation is
not the game's default emotional register.

The title can remain dramatic. The picture should make the joke: this “dark
war” is full of rose meadows, turquoise ponds, eccentric neighbors, patched
workshops, and machines that used to be somebody's kitchen.

## The one idea

**Everybody and everything is made out of something else.** People rebuilt the
world from what was left in the cupboards, and it shows. The player wears a
saucepan for a helmet. Marda's hat is a lampshade. The dog is a toaster on legs,
the cybercop is a filing cabinet, the spider is a desk lamp. Pistols are hair
dryers, coins are buttons, crates are suitcases, and the sun is a sunflower.

When you design something new, start by asking which household object it used to
be. If the answer is “none”, the design is not finished. This is where the
game's personality comes from, so it outranks realism and genre convention.

## Visual pillars

1. **Cut paper.** Every form is a flat piece of colored paper: a few large
   shapes with hard edges. No outlines, gradients, dithering or anti-aliasing.
2. **Three tones per material.** Light, middle and dark, lit from the upper
   left. A fourth tone needs a reason.
3. **One long plum shadow.** Everything that stands up throws a single flat
   shadow to the lower right. It does the work outlines do in other games.
4. **Colors that disagree with reality.** Meadows are rose, trees are teal or
   orange, rock is violet, roads are aubergine. Never pick a color because that
   is the color of the thing.
5. **Silhouette is the joke.** The object someone is made from must read from
   the outline alone at 1×, in motion and in dim light.
6. **Reclaimed, not ruined.** Decay is paired with repair, plants, paint,
   banners, garden beds and visible signs of care.

The title logo and the intro artwork keep their own older style. They are the
exception, and nothing else should be matched to them.

## Camera, scale, and shape language

- The gameplay grid remains 32×32 pixels.
- The view is orthographic top-down with a readable three-quarter presentation,
  never an isometric diamond grid.
- Characters generally occupy a 32×32 footprint and may render roughly 32×40
  to 32×48. Heads and hands can be exaggerated for expression.
- Trees, cliffs, buildings, and large props may overhang multiple cells. Their
  grounded footprint and bottom-center anchor must remain unambiguous.
- Prefer rounded crowns, irregular organic edges, chunky steps, soft trapezoids,
  patched panels, and friendly asymmetry over severe boxes and razor edges.
- Silhouettes must work at 1× scale before texture, animation, or lighting is
  added.

## Palette system

Dark War uses a shared set of color roles rather than one enormous global
palette. A biome, season, interior, or time of day may shift the hues while
preserving those roles.

| Role                      | Color                                      |
| ------------------------- | ------------------------------------------ |
| Shadow and darkest ink    | plum `#3b2255`; never black                |
| Living ground             | rose `#e88d8f`                             |
| Trees and machinery       | teal `#1d8f8f`, with orange `#f0803f`      |
| Paths, beaches and floors | butter sand `#f9d9a4`                      |
| Water                     | turquoise `#4cc4c8`, deep blue `#2f9fba`   |
| Roads and rock            | aubergine `#5d4a7a`, violet `#9179a8`      |
| Attention and danger      | coral `#ee5547`                            |
| Reward and warm light     | gold `#f7a823`                             |
| Paper and highlights      | cream `#ffe9c2`; never pure white in areas |

Each material is one ramp of three: light, middle, dark. Shadows move toward
plum and lights toward cream; gray is not part of the game. The ramps live in
`R` in `tools/art/kit.mjs`, which is the source of truth. Add a ramp there
rather than a loose hex value in a sprite.

`assets-src/palettes/dark-war-terrain.gpl` holds the same colors for Aseprite
and GIMP.

## Pixel rendering

- Draw at game size, directly on the pixel grid. **Never paint or generate a
  large picture and shrink it.** That is how the previous art was made, and it
  turned to noise at 1×.
- Block the silhouette first, then the dark side, then the light side, then at
  most a few details.
- Ground is quiet: two or three close tones in large soft blobs, with sparse
  separate decals on top. Ground must never compete with a character.
- Single pixels are for eyes, glints and sparks.
- Keep one pixel size. Nearest-neighbor scaling and whole-number zoom only.
- Inspect at 1×, 2× and in motion.

## Light and atmosphere

- Light comes from the upper left everywhere, including on a turning spaceship.
- Cast shadows are real silhouettes, drawn by the shadow layer in flat plum at
  one strength. Do not paint a ground shadow into a sprite.
- Night is an indigo multiply over the whole scene. Lamps and windows cut
  stepped, hard-edged warm pools out of it. No soft glows.
- Dark areas stay colorful. Explored but unseen ground dims toward plum and
  keeps its hue.

## Terrain and elevation

- Ground is a calm supporting field of large quiet patches, not visual static.
- Soft borders between grass, dirt, sand, and moss should feel organic and
  slightly irregular while remaining resolver-safe.
- Water is bright, inviting, and static in simulation. Animation may suggest
  current, ripples, falls, or reflected light.
- Cliffs are authored hero assets. Coral bluffs and violet stone faces use clear
  ledges, colored crevices, small vegetation breaks, and bounded shadows.
- Elevation must read from top shape, vertical face, overlap, and shadow—not from
  black contour bands or explanatory UI.
- Ruins should be softened by moss, flowers, painted repairs, paths, bridges,
  gardens, and reused stone.
- Each biome needs quiet traversal tiles as well as landmark-rich tiles. Do not
  make every cell a focal point.

## Architecture, props, and building

Homes and workshops are the emotional anchors of the game. They should feel
hand-built, adaptable, colorful, and worth improving.

- Use warm materials, patched roofs, painted panels, cloth awnings, rounded
  machinery, plants, lights, signs, and personal clutter.
- Salvage should look ingenious rather than desperate. A mismatched part is an
  opportunity for color and character.
- Construction states should remain satisfying: clear foundations, cheerful
  scaffolds, visible upgrades, and tidy completed silhouettes.
- MegaCorp spaces may begin cooler and more geometric, but habitation introduces
  warm light, improvised color, plants, graffiti, and human-scale additions.
- Weapons and hazards remain readable without dominating peaceful scenes.

## Characters and creatures

- Use compact bodies, expressive heads and hands, readable tools, and distinct
  color blocking.
- Separate faces, hair, clothing, and equipment with hue/value changes instead
  of black outlines.
- Idle, work, friendship, pet, and celebration animations are as important as
  combat animation.
- Robots are appliances or office furniture. Hostile ones are funny or strange
  before they are intimidating.
- Wildlife is made of objects too: cushions, traffic cones, party hats.
- Mutants and wildlife favor charming oddity, bold shape language, and readable
  behavior over gore or body horror.
- Human designs emphasize builders, scavengers, growers, technicians, cooks,
  travelers, and neighbors. Military language is an accent, not the population's
  default wardrobe.

## Effects and UI

- Effects use bold clusters, short readable timing, and palette-connected light.
- Dust, leaves, petals, repair sparks, planting feedback, construction pops, and
  friendly emotes should make non-combat actions feel excellent.
- Damage effects can be punchy without persistent gore or soot swallowing the
  palette.
- UI is paper too: cream cards with plum text and a hard plum drop shadow,
  teal trays, coral for the selected thing, and hearts for health. Use the
  tokens at the top of `app/assets/css/styles.css`.
- Spaceflight follows the same rules: planets are cut paper with a shadow, and
  every ship is a household object.
- Status colors must remain accessible and must not rely on hue alone.

## What to avoid

- universal black outlines;
- gray-brown grimdark scenes and permanent nighttime grading;
- realistic gore, suffering as decoration, or oppressive decay without signs of
  agency;
- generic military silhouettes, tactical clutter, and weapon-first compositions;
- green grass, gray rock, brown wood, and any other color chosen by default;
- noisy grass, rock, or corrosion made from evenly scattered pixels;
- generic fantasy or sci-fi designs that are not made from anything;
- smooth vector curves, blurry scaling, airbrushed gradients, and mixed pixel
  resolutions;
- copying a reference game's character, tile, palette, building, or composition;
- generated or painted pictures shrunk into sprites.

## Asset workflow

All sprites are drawn in code with the small shape kit in `tools/art/`:

- `kit.mjs`: color ramps, shapes lit in three tones, seeded randomness.
- `creatures.mjs`, `items.mjs`, `props.mjs`, `terrain.mjs`, `vehicles.mjs`: the
  drawings. Placed buildings are in `tools/construction-art.mjs`.
- `tools/gen-spritesheet.mjs`: packs everything into
  `app/assets/img/sprites.png` and records sizes in
  `src/generated/sprite-frames.json`.

To add or change a sprite:

1. Decide its footprint and which object it is made from.
2. Draw it in the matching file, from `R` ramps, at game size.
3. Run `npm run gen:visual-assets`. It validates bounds, seams and metadata.
4. Look at it in the game, by day and night, at 1× and 2×.
5. Commit the drawing code and the generated files together.

Larger sprites are packed automatically. Only tiles and items have fixed cells.
Tiled authors terrain metadata and semantic prefabs; it does not become the
runtime world model.

## AI-assisted art

- AI may write the drawing code. That works because the code places shapes on
  the grid from a fixed palette, and a person can read and change it.
- AI image generators may be used for mood and ideas only. Their output never
  goes into the atlas, even after cleanup or downsampling.
- Record the prompt beside any generated concept kept in `references/`.
- Never generate art at runtime.

## Review checklist

An asset is ready when the answer to all applicable questions is yes:

- Can you say what household object it is made from, and can a stranger see it?
- Is the silhouette readable at 1× without an outline?
- Is it three flat tones per material, all from the shared ramps?
- Is it lit from the upper left, with no shadow painted into the sprite?
- Does it stand out from the rose meadow, the sand and the road?
- Does the gameplay footprint remain obvious despite overhang?
- Does terrain tile without visible seams or a repeating pattern?
- Does it make the world feel hopeful, playful or intriguingly strange?

## Older direction boards

The boards in `assets-src/references/art-direction/` predate this style. They
are kept for history and are not targets.
