# Production sprite boards

These transparent boards are reviewed production inputs for
`tools/gen-spritesheet.mjs`. The generator isolates each dominant silhouette, removes keyed magenta fringes,
and nearest-neighbor samples the resulting props, characters, and equipment onto
Dark War's grid. The artwork can cross an implied board-cell boundary without
pulling pieces of another sprite into a frame. Runtime never loads these boards.

The wall, floor, roof, shoreline, path, terrace, and boardwalk pixels are authored
on the native grid in `tools/architecture-art.mjs` and `tools/landscape-art.mjs`.
`npm run gen:visual-assets` rebuilds the complete gameplay atlas and verifies the
Tiled metadata.

## Provenance

- Generated 2026-07-29 with OpenAI's built-in image-generation tool.
- Direction references:
  - `assets-src/references/art-direction/environment-concept.png`
  - `assets-src/references/art-direction/character-concept.png`
- Flat magenta was removed by `tools/remove-chroma.mjs`.
- The generated atlas, native-scale silhouettes, animation identity, transparent
  bounds, and terrain crops were reviewed before promotion.

## Environment prompt

> Create a strict 6×4 orthographic pixel-art board containing grass, flower
> grass, dirt, stone, reclaimed asphalt, sidewalk, shallow and deep turquoise
> water, bridge, cliffs, ruin and wood walls, doors, stairs, cave, tree,
> streetlight, terminal, crate, barrel, garden, and workshop. Use polished
> outline-free painterly clusters, a limited vibrant palette, warm upper-left
> light, cool teal/plum shadows, identical scale and camera, and a perfectly
> flat magenta background. No labels, borders, black outlines, UI, watermark,
> or photorealism.

## Character and icon prompt

> Create a strict 6×4 pixel-art board with a consistent teal-and-mustard player
> builder animation family, friendly dog, utility robot, mushroom person,
> beetle mutant, rat, fluttering bug, slime, reclaimed security robot, pistol,
> matter manipulator, medkit, battery, keycard, coin, crate, and potted flower.
> Use cheerful expressive silhouettes, outline-free clusters, warm upper-left
> light, limited shared color ramps, and a perfectly flat magenta background.
> No labels, scenery, gore, military realism, watermark, or black outlines.

## Supplemental prompt

> Create a strict 6×4 supplemental board with paired animation poses for a
> friendly green mutant, orange catlike mutant, cybercop robot, crystal alien,
> turquoise garden-tentacle creature, and human scavenger, followed by cohesive
> knife, laser gun, gyrojet weapons, swords, repaired armor, panic button, bone,
> cookie, rock, and vending machine assets. Match the same cheerful,
> outline-free, cluster-rendered palette and lighting on a flat magenta
> background.

## Board contract

- `environment-board.png`: six columns × four rows of terrain and props.
- `characters-board.png`: six columns × four rows of primary actors and icons.
- `supplemental-board.png`: six columns × four rows of remaining actors and
  equipment.

Do not reorder cells without updating `tools/gen-spritesheet.mjs`. If a source
is repainted in Aseprite, preserve its cell assignment until the generated
manifest replaces coordinate coupling.

## Tri-corne board

`tri-corne-board.png` was generated on 2026-11-22 with OpenAI's built-in image
generation tool. In reading order, the 2×2 board contains the real tri-corne,
the chestnut disguise, the dapple-gray disguise, and the hat item. The atlas
generator trims each transparent silhouette, applies a limited palette, and
samples it onto the native pixel grid.

> Stylized concept for Dark War game pixel sprites. Transparent background.
> Four isolated separate equal grid quadrants 2x2, large blank gutters. Top
> left: one large sturdy cheerful unicorn, facing down-right in three-quarter
> overhead RPG perspective, muted rosy pink coat and colorful dusty blue mane.
> Precisely THREE twisted ice-cream spiral unicorn horns, a pair swooping from
> either side of the head like bull horns and the third projecting from the
> end of its snout like a rhinoceros. Top right: one very ordinary dull brown
> horse, same angle, with a visibly crooked gray old Viking-style helmet with
> three subtly fake spiral unicorn horns attached. Bottom left: similar
> ordinary dull gray dappled horse with crooked horned helmet. Bottom right:
> standalone crooked grey Viking helmet with three spiral unicorn horns item
> icon. No circles, ground shadows, labels or visible grid. Outline-free chunky
> pixel clusters, simple clear silhouettes and limited carefully chosen palette
> readable at 32 pixels; authentic low resolution game sprite art, crisp square
> pixels.

## Equipment board

`equipment-board.png` was generated on 2026-11-22 with OpenAI's built-in image
generation tool. The atlas samples the olive powered chest plate from this
2×2 board for Legendary Macrometal Armor.

> Original Dark War game art concept, isolated 2x2 sprites on transparent
> background with large blank gutters, chunky outline-free pixel clusters,
> 32px orthographic three-quarter view. Top left an original reclaimed
> olive-green sci-fi powered chest armor with angular layered shoulders, brass
> fasteners, turquoise accents and cream side panels. Top right its matching
> angular helmet with an amber visor and offset turquoise ear piece, original
> silhouette. Bottom left a ridiculous full-head rubber horse unicorn mask with
> dusty pink muzzle, blue mane and exactly three striped curling horns, two on
> the sides and one on the snout. Bottom right humble macrometal protective gray
> jacket with stitched turquoise collar. Playful modern pixel art, simple clean
> silhouettes, no text, grid or shadows.

## Three-tier equipment board

`equipment-tiers-board.png` was generated on 2026-11-22 with OpenAI's built-in
image generation tool. In reading order the atlas uses the four quadrants for
Common armor, Epic armor, Epic helm, and Legendary helm. The Common helm uses
the crooked original tri-corne hat, sampled into a rusted palette.

> Original Dark War game sprite concept board, strict 2x2 layout with wide
> gutters and genuine transparency, no text, no shadows. Each object isolated,
> centered inside its own quadrant. Top left: flimsy salvage body armor, thin
> rusty reddish-brown mismatched metal plates loosely bolted onto a dark canvas
> vest, cloth visible, clear gaps and asymmetric shoulder, front-facing. Top
> right: refurbished substantial steel and teal body armor vest, clean
> symmetrical broad plated shoulders and repaired brass rivets, front-facing.
> Bottom left: refurbished steel old Viking helmet, held even and straight with
> three straight spiral faux unicorn horns, two sides and one tall in the
> middle, centered front-facing and symmetric. Bottom right: comical full-head
> rubber horse unicorn mask facing three-quarter left, dusty pink head and blue
> mane, precisely three STRAIGHT tapering spiral striped horns: one from each
> side above the ears, and one rising forward from its snout, all visibly
> straight along their length with painted spiral stripes. Big clean clusters,
> limited palettes, playful outline-free chunky pixel art that reads at 32px,
> original designs.

## Hover Taurus and salvage yard

The original pixel artwork in `taurus.aseprite` uses a 32 px grid. The brief
was a faded sea-green 1996 family sedan on four recessed hover pods, a coral
replacement panel, rounded glass, warm highlights and cool shadows among
stripped cars and scrap. The sheet includes centered pivot, door and pod
slices. Row zero holds 64 × 64 broken, running, braking and contact shadow
frames with the nose east. The next rows hold wreck halves, scrap, the sign,
wake, stacks and litter. The bottom eight heading studies are for reference.
Runtime uses nearest-neighbor rotation to track the continuous collision body.

Export the whole sheet with
`aseprite -b assets-src/production/taurus.aseprite --save-as app/assets/img/taurus.png`
and run `npm run gen:visual-assets` to validate the atlas. The committed PNG
keeps builds independent of an Aseprite installation.
