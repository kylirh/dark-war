# Unassigned sounds

Finished recordings with no cue in the game yet. They stay out of
`app/assets/sounds/` so the shipped builds carry only sounds that play.

To use one, move it to `app/assets/sounds/` and add its file name to
`src/engine/content/sound-effects.ts`. `src/asset-references.test.ts` fails
when only one of those is done.
