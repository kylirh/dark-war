# Dark War sprite checklist

[`docs/ART-DIRECTION.md`](../docs/ART-DIRECTION.md) is the canonical direction.
This is the short version to keep open while drawing.

## Setup

- Gameplay cell: 32×32 pixels. People are drawn on a 64×64 frame, feet at the
  bottom center, and stand about 40 pixels tall.
- Code lives in `tools/art/`; colors are the ramps in `R` in `kit.mjs`.
- Draw at game size. Never shrink a larger picture.
- Light from the upper left. Shadows are added by the game, not the sprite.

## Order

1. Choose the household object it is made from.
2. Draw the silhouette. Check it at 1× before going on.
3. Shade each shape in three flat tones from one ramp.
4. Add one or two details that sell the object: a plug, a label, a handle.
5. Run `npm run gen:visual-assets` and look at it in the game, day and night.

## Done when

- the object reads from the silhouette;
- there are no outlines, gradients, soft edges or stray pixels;
- it stands out from the ground it will be on;
- the footprint and feet position are unambiguous;
- seams and every required mask pass validation.
