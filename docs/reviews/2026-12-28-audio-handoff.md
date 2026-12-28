# Audio overhaul handoff

Read this to take over the work. The design is `docs/AUDIO.md`. Branch:
`feat/immersive-audio`. Update the checklist in the same commit as the work.

## Owner's request (December 28, 2026)

- Improve the music and the sounds. The current music is bland, so redo all of
  it. Keep the generative idea, and add multiple tracks: static, dynamic or both.
- Keep every existing sound. Add what is missing, with several variants where
  that makes sense. Fix reuse that makes no sense, such as the Taurus crash
  playing the player's injury grunt.
- Generate audio with the owner's ElevenLabs subscription.
- Agree the plan with Codex, implement it, then have Codex review the result. If
  usage runs out, use Gemini or Grok locally (`grok` is installed, `gemini` is
  not on the PATH).
- The owner is away. Use judgment, finish everything, and merge and push once it
  is good and has been reviewed. The dark factory is optional and not in use.

## State of agreement

Codex reviewed the first draft and asked for changes. Accepted: migrate numbered
IDs to semantic IDs, bump the protocol, position or audience on every cue, prove
`file://` playback first, recorded music before generative, reuse unused files.
One difference: the generative ensemble stays in this delivery, after the
recorded score, because the owner asked to keep generative music.
Codex has since agreed to the revised plan.

## Checklist

- [x] Audit the current audio and draft the plan
- [x] First Codex plan review
- [x] Codex confirms the revised plan (agreed, no blockers)
- [x] Prove Electron playback and Ogg Opus encoding
- [x] Generate effects, ambience and music
- [x] Encode, level and check every file
- [x] Migrate IDs, protocol 38, audience filter
- [x] New playback layer, footsteps, ambience, motor, UI
- [x] Fix the event mappings below
- [x] Music director and recorded score
- [x] Generative ensemble
- [x] Tests, type-check, `npm run build:ts`, real-app check
- [ ] Codex code review and fixes (first round fixed, second round pending)
- [ ] Pull request, green CI, merge

## Event mappings to fix

Paths are relative to `src/`. Line numbers are from commit 8161bbf9.

| Event                                          | Site                                                   | Today                           | Target                                       |
| ---------------------------------------------- | ------------------------------------------------------ | ------------------------------- | -------------------------------------------- |
| Taurus impact                                  | `engine/systems/vehicle-impact.ts:198`                 | player grunt                    | crash: light, medium, heavy, and a breakdown |
| Taurus repaired, boarded, left                 | `engine/systems/vehicle-seats.ts:127`                  | silent                          | repair, door, power up and down              |
| Build, dismantle                               | `engine/systems/construction.ts:329`                   | wall repair                     | build, dismantle                             |
| Mine, place block, shape terrain               | `engine/systems/simulation/commands.ts:1308,1377,1435` | wall repair                     | mine, place, earth                           |
| Empty gun                                      | `commands.ts:824,847,872`                              | silent                          | dry fire                                     |
| Depleted laser, panic button charging          | `commands.ts:905,1643`                                 | UI click, heard by all          | laser empty, denied, private                 |
| Laser recharge                                 | `commands.ts:1740`                                     | gun reload                      | recharge                                     |
| Vending                                        | `commands.ts`, `buyFromVending`                        | silent                          | existing `vending-*` files                   |
| Refill can, water, till, clear, plant, harvest | `engine/systems/simulation/farming.ts:160-312`         | reload, repair, click           | one cue each                                 |
| Craft                                          | `engine/systems/simulation/crafting.ts:137`            | wall repair                     | craft                                        |
| Pickups other than coins                       | `engine/systems/simulation/events.ts:965`              | silent                          | pickup by item category                      |
| Monster deaths, robots included                | `events.ts:566`                                        | shared or silent                | per creature                                 |
| Creature alerts                                | `engine/systems/simulation/ai.ts`                      | most silent                     | per creature                                 |
| Player death                                   | `events.ts`, `processPlayerDeathEvent`                 | silent                          | death cue                                    |
| Wall collapse, structure hit                   | `engine/utils/walls.ts`, `vehicle-impact.ts`           | silent                          | crumble, wood, metal                         |
| Ship warning, guns, missile                    | `client/systems/flight-session.ts:473-484`             | door scan, laser take 1, throw  | flight cues                                  |
| Ship collision                                 | `engine/flight/flight-world.ts:385`                    | silent                          | hull impact                                  |
| Flight music                                   | `client/main.ts:1997`                                  | returns before the music update | drive the flight scene                       |

## Working notes

- ElevenLabs is reached through its connector. Flow: `jRyHghV1edpLtZTq6VNQ`.
  Models: `eleven_text_to_sound_v3` and `eleven_music_v2_5`. Set
  `model_parameters` `duration_seconds`, plus `loop` for beds and `instrumental`
  for music. An effect call returns four takes for about 30 credits. Music costs
  12.5 credits a second. The plan had 90,000 credits, none spent yet. Never repeat
  a call to retry: it charges again.
- The machine has no ffmpeg, and `afconvert` cannot write Ogg. The plan is to
  encode Opus with WebCodecs inside the repo's Electron.
- CI runs `npm run type-check`, `npm test` and `npm run build:ts`.
