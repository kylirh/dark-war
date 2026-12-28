# Audio direction and architecture

This is the plan and contract for music, ambience and sound effects. It follows
`docs/ART-DIRECTION.md`: hopeful, handmade and a little odd. Combat is contrast,
not the default mood. Nothing here may affect the simulation.

## What was wrong

- The score was all bare oscillators: drones, noise and short random notes. It
  had no themes or form, so every place sounded alike.
- One sound stood in for unrelated actions. A Taurus crash played a player
  grunt. Building, mining, tilling, clearing crops, shaping terrain and crafting
  all played the wall-repair clang. Planting and harvesting played a UI click.
  Refilling a watering can played a gun reload.
- Many events were silent: footsteps, most pickups, vending, boarding and
  breaking the Taurus, wall collapse, thrown-item impacts, robot deaths, player
  death, and most creatures.
- There was no ambience.

## Sound effects

- Existing files stay. New files come from ElevenLabs, several takes per cue.
- The engine queues a semantic ID (`SoundEffect.CAR_CRASH`). A pure table,
  `SOUND_VARIANTS`, says how many takes an ID has. The client picks the take,
  avoiding an immediate repeat, and adds slight pitch and gain variation. The
  numbered enum members (`LASER_SHOOT_1`...) migrate to this table, with their
  files unchanged, so choosing a take never draws simulation RNG. Predicted fire
  in `main.ts` and echo suppression in `game.ts` migrate in the same change.
- `PROTOCOL_VERSION` goes from 37 to 38, because cue IDs are wire vocabulary.
- Playback moves from cloned `<audio>` elements to decoded Web Audio buffers:
  lower latency, stereo panning, a limiter, a voice cap, and a short per-cue
  throttle so explosions and shotguns do not pile up.
- World cues carry a position. Private feedback (empty clicks, inventory, own
  pickups) carries `audiencePlayerIds`, filtered per player like callouts.
  Without one of these, everyone on the plane hears a cue at full volume.
- Per-creature alert and death voices live in a content table. Creatures
  that already have a voice keep it.
- Client-only presentation, never networked: footsteps by ground type, ambience
  beds (day birds, night insects, office hum, hydroponics, cave, space), a water
  bed by proximity, the Taurus motor loop, and UI clicks.

## Music

A mix of recorded and generative music, chosen by one director.

- **Recorded score.** Instrumental tracks, streamed and never fully decoded:
  menu, briefing, surface day (3), dawn/dusk, night (2), offices (2),
  hydroponics (2), tension, combat (2), heavy combat, driving, flight (2), death.
- **Generative ensemble.** New engine. A pure seeded composer writes real
  phrases: chord progressions with voice leading, a motif stated, varied and
  answered, and sections that add and remove players. Client instruments are
  physically modelled plucked strings, mallets, electric piano, pad, bass and
  brushes in a shared reverb. It plays between recorded tracks, in the mood and
  density of the current scene, so the world never loops one song. Recorded
  music lands first and must stand on its own if this layer is weak.
- **Director.** A pure state machine from game facts to a scene: place, time of
  day, vehicle, flight and threat. Danger rises quickly and falls slowly.
  Exploration music resumes where it stopped after a fight. Tracks come from a
  shuffled bag with no immediate repeats.
- **Breathing room.** Leave short gaps with only ambience between pieces.
- **Live response.** Time dilation slows and muffles the music. Low health
  narrows it. Pause softens it. Settings volume still controls everything.

## Boundaries

- `src/engine/content/`: IDs, variant counts, creature voices. Pure data.
- `src/client/systems/audio/`: context and buses, sample bank, footsteps,
  ambience, music director, composer, instruments, score player.
- `tools/audio/`: prompt manifest and the encoder that trims, levels and writes
  Ogg Opus. It runs in the repo's Electron, so no new dependency.
- Budget: about 28 MB of music at 96 kbps, streamed on demand; effects preload.

- Prove playback first: measure real output from the Electron `file://` page for
  `fetch` + `decodeAudioData` and for a routed media element before relying on
  them. If blocked, use a privileged asset protocol. Never disable web security.
- Resolve asset URLs against `document.baseURI`, so web subpaths work.

## Verification

- Unit tests: every ID and variant has a file, no orphan files, take selection,
  director hysteresis and resume, composer determinism and note ranges, surface
  mapping, corrected event-to-sound mappings, private cues.
- Measured checks: loudness, clipping, silence and loop seams for every file.
- The real Electron app and the web build must decode and play every file.

## Adding or replacing audio

1. Add the ID, kind and prompt to `tools/audio/manifest.json`.
2. Generate takes and save each as `<id>__<anything>.mp3` in a folder outside the
   repository.
3. Run `npx electron tools/audio/encode-audio.cjs <folder> --only=<id>`. It trims,
   levels, seams loops and writes `app/assets/sounds` or `app/assets/music`.
   Run it with `--check` to measure what ships.
4. For an effect, add the ID to `SoundEffect` and its take count to
   `SOUND_VARIANTS`. For music, add the track to `SCENE_TRACKS`.

Encoder levels: effects -12, steps -24, loops -22, ambience -28, music -18
(K-weighted, relative to full scale). Fine balance per cue is in
`sound-mix.ts`.
