# AI-assisted art

The rule is short: **AI may write drawing code; it may not supply pixels.**

Dark War's first modern sprites were image-generator boards sampled down to the
grid. They came out noisy and generic, and were replaced. The current art is code
that places flat shapes on the 32-pixel grid from a shared palette.

## Working loop

1. Read `docs/ART-DIRECTION.md` and `STYLE.md`.
2. Say which household object the sprite is made from before drawing anything.
3. Write it in `tools/art/` with the kit's shapes and ramps.
4. Render it, enlarge the result, and look at it. Then look at it at 1× in the
   game beside its neighbors. Expect to redraw it a few times.
5. Run `npm run gen:visual-assets`, `npm test` and `npm run type-check`.

## Reject

- anything sampled, traced or shrunk from a generated image;
- outlines, gradients, soft edges, single-pixel noise, or colors outside the
  shared ramps;
- designs that are not made from anything;
- unreadable silhouettes, wrong light direction, broken seams;
- copied characters or branding, or a living artist's exact style.

Concept images may be kept under `references/` with the prompt, tool and date.
