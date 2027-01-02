# Dark War Execution Roadmap

This is the canonical cross-branch roadmap. Every branch and coding agent should
use it together with `docs/TERRAIN-AND-WORLD.md`. Update milestone status and the
handoff ledger here when work lands. Do not create competing roadmap documents.
Visual work also follows `docs/ART-DIRECTION.md`.

Compatibility with unreleased saves, worlds, and network clients is not a goal.
Prefer the clean target design over migration scaffolding. Keep each branch
playable and validated, but allow deliberate save resets and protocol breaks.

## Status legend

- **NEXT** — approved next work; safe to pick up.
- **IN PROGRESS** — currently owned; coordinate before overlapping it.
- **PLANNED** — ordered but depends on earlier work.
- **DEFERRED** — intentionally outside the completed foundation program.
- **COMPLETE** — implemented and verified.

## Milestone 0 — Architecture record and slice specification

**Status: COMPLETE**

- Keep `docs/TERRAIN-AND-WORLD.md` authoritative.
- Specify the prototype scene and its semantic inputs.
- Establish naming conventions for semantic authoring keys.
- Define the baseline measurement protocol; capture measurements when the slice
  first renders in Milestone 1.

Exit: the slice can be built without reopening foundational architecture
questions.

## Milestone 1 — Isolated visual terrain slice

**Status: COMPLETE**

- Establish the cheerful rebuilding art direction, role palette, and repo-owned
  environment/character boards.
- Apply an initial palette and outline-removal pass to the legacy generated atlas
  so the playable game begins moving toward the target immediately.
- Author one cliff family, water edge, soft-ground blend, tree, bridge, stairs,
  and cave mouth.
- Render the fixed scene through a development-only resolver.
- Compare corner/dual-grid and blob/Wang approaches where they are candidates.
- Choose a resolver family per content category based on art cost and failure
  cases, not micro-performance.

Current prototype decision: use 16-state dual-grid transitions for soft,
non-blocking ground blends and canonical blob/mixed-Wang transitions for static
water shorelines. The runtime comparison remains available in the fixed scene
so authored art can be reevaluated without changing semantics.

Exit: the scene reads as the hopeful, outline-free Dark War direction, terrain
edits repair without seams, and tall drops do not scale draw work with height.

## Milestone 2 — Layered semantic storage

**Status: COMPLETE**

The production `WorldPlane` SoA container and centralized cell-semantics resolver
are implemented. Terrain-laboratory, dungeon, and outside levels use it
authoritatively. `GameState` and level snapshots no longer contain scalar maps.

The shared `GroundType`, `StructureType`, and `FixtureType` vocabulary now
classifies every current `TileType`, preserves meaningful bases such as grass
under trees and sidewalk under lights, and provides a tested conversion boundary
for existing procedural generators.

The outside generator now emits an authoritative `WorldPlane`. Runtime door,
building, mining, destruction, hole, repair, and damage mutations use one
canonical helper that updates semantic layers and physics invalidation. Depth
snapshots retain the same outside plane. Persistence and netcode serialize that
plane directly.

Dungeon generation now also converts immediately into authoritative layered
storage, including wall/door structures and stair fixtures. Fresh gameplay and
in-memory depth snapshots therefore use `WorldPlane` on every ordinary level.
Save files and multiplayer keyframes now contain the five plane layers, and
multiplayer deltas diff each layer independently. Protocol version 6 rejects old
clients, and legacy scalar saves are intentionally unsupported. Damage reads and
writes `WorldPlane.layers.damage` directly, with no duplicate runtime array.
Gameplay, pathfinding, client interaction, repair, AI, exploration, tests, and
level lifecycle all read through `TileSource`. `WorldPlane` retains only a
private resolved-tile cache for hot presentation reads; it cannot become gameplay
authority or be mutated externally.

- Structure-of-arrays plane storage is authoritative.
- Current tiles are classified into ground, structure, and fixture semantics.
- Passability, opacity, destructibility, and tile presentation are synthesized.
- Physics, FOV, renderer, simulation, pathfinding, and tests use `TileSource`.
- Superseded scalar map and damage fields are deleted.

Exit: current gameplay works on the new semantic layers; type-checks and tests
pass; old save files are intentionally unsupported.

## Milestone 3 — Deterministic visual resolver

**Status: COMPLETE**

The production resolver derives typed-array caches for stable
coordinate hashes, same-ground connectivity, wall/hole masks, shoreline masks,
bounded cliff context, building roof/facade roles, and fence orientation.
Semantic edits refresh a clipped or wrapped 3×3 neighborhood, and both live and
preview renderers consume the cached classifications and deterministic variant
hashes. These caches are presentation-only and are rebuilt rather than
serialized. Production shoreline and cliff artwork lands with its semantic
gameplay in Milestone 5; extending the resolver with another content family is
now a data-oriented addition rather than renderer logic.

- Extend per-family rules for ground, shores, roads/rivers, cliffs,
  roofs, and decoration as their assets become available.
- Connect production shoreline and cliff artwork as those asset families land.

Exit: a one-cell semantic edit performs bounded work and produces deterministic,
seam-correct visuals offline and online.

## Milestone 4 — Aseprite and Tiled asset compiler

**Status: COMPLETE**

`assets-src/assets.json` now declares generated atlases and active Aseprite
families. `npm run gen:visual-assets` regenerates the main atlas, optionally
exports enabled Aseprite sources through its CLI, imports standard Tiled JSON,
and writes a deterministic runtime visual manifest. The compiler validates PNG
dimensions, atlas grids, supported resolvers, duplicate family masks, complete
16-mask cardinal sets, and Wang metadata. Its editor-independent contracts run
as part of `npm test`.

- Establish `assets-src/` as the home for committed authoring sources.
- Automate Aseprite atlas/metadata export.
- Import Tiled `.tsj` terrain and Wang metadata.
- Generate compact runtime manifests and validate every reference and mask.
- Keep generated outputs reproducible and clearly separated from source assets.

Exit: one documented command reproduces the prototype atlas and manifests from
committed sources.

## Milestone 5 — Elevation and static-water gameplay

**Status: COMPLETE**

Production planes now enforce directional elevation traversal: equal-height
neighbors connect normally, cliff edges receive thin constant-cost physics
boundaries, and one-step changes connect only through authored stairs. The same
contract drives command movement, AI searches, click-to-move pathfinding,
knockback, client prediction, and authoritative server physics.

The outside world contains deterministic signed terraces, a shallow/deep pond,
a directional static river outlet, and a bridge that preserves water beneath
it. Dedicated water tile classifications block movement without blocking sight
and leave room for later swimming without inheriting wall behavior. Cached shore, river,
and bounded cliff classifications drive cheerful water, edge, face, stair, and
shadow presentation. The Matter Manipulator raises and
lowers eligible clear terrain at the cursor with `[` and `]`; offline and online
commands mutate the same semantic layer, invalidate at most a 3×3 neighborhood,
and replicate through per-layer elevation deltas. Protocol version 7 introduced
the authoritative action; version 10 also introduced stable world and
portal identities plus the current player/item state. Holes now transition
through the same world-plane system.

- Add `Int16` elevation to world planes.
- Add elevation-aware collision, traversal, stairs/ramps, raising, and lowering.
- Add static shallow/deep/river water and shoreline behavior.
- Implement visible depressions, bounded tall cliffs, and chasm portal behavior.
- Update save/network formats directly; do not write legacy migrations.

Exit: terrain editing, save/load, and authoritative multiplayer agree on the new
state and presentation.

## Milestone 6 — WorldSpaces, WorldPlanes, and portals

**Status: COMPLETE**

Stable `WorldAddress` identities now drive the system: the surface is
`outside/surface`, facility levels are `megacorp/floor-N`, runtime snapshots and
saves carry both IDs, offline caches and the multiplayer server key worlds by
address, and clients require a keyframe when identity changes even if dimensions
and progression depth happen to match. Typed portal records own their source,
destination, entry policy, and transition kind. The park grotto round-trips
through a visible cave-mouth portal, and the park workshop now round-trips
through a door portal into a dedicated authored interior; MegaCorp floors remain
the progression building planes. Offline and authoritative
multiplayer transitions resolve the same portal contracts. Empty server planes
remain frozen and every client renders only its active plane.

- Generalize per-depth worlds into stable world-space and plane identities.
- Generalize stairs and hole falls into portal transitions.
- Support outside, building interiors, basements, upper floors, and cave planes.
- Freeze inactive planes and render only the local player's plane.

Exit: players can move independently among outside, building, and cave planes in
offline and multiplayer games.

## Milestone 7 — Semantic prefabs

**Status: COMPLETE**

The asset compiler now converts finite orthogonal Tiled `.tmj` maps into
editor-independent semantic prefab data. `stampSemanticPrefab` validates the
whole footprint and required surroundings before mutation; supports four
rotations and reflection; transforms socket directions; preserves spawn,
portal, and socket markers; and writes through `WorldPlane.editCell` for bounded
derived-state repair. The canonical cave rest stop is authored in Tiled and
stamped into the procedural park grotto, proving authored/procedural composition
through the same semantic and visual resolvers.

- Import Tiled `.tmj` content as semantic prefab stamps.
- Add rotations, reflections, portals, spawn markers, required surroundings,
  edge sockets, and deterministic boundary repair.
- Join handcrafted facilities and caves to procedural terrain through the same
  resolver used by ordinary world generation.

Exit: representative authored content joins procedural content without gameplay
or graphical seams.

## Milestone 8 — Content expansion

**Status: COMPLETE**

The foundation program now demonstrates repeated content creation rather than a
single laboratory: the production surface combines terraces, signed
depressions, a substantial city-park pond and river, a bridge, forest/city
families, a terraced portal grotto, and a Tiled-authored workshop/garden with an
independent interior; the cave combines
procedural chambers with a second transformed semantic-prefab family. Production
rendering supports the rebuilding structures and fixtures. Terrain shaping has
clear reach, occupancy, material, clearance, water, and ±12 elevation feedback.
`assets-src/AI-WORKFLOW.md` formalizes provenance, grid reconstruction, review,
and validation. This completes the terrain/world foundation; further biomes,
settlements, and activities are ordinary game-content work built on it.

- Ship production surface, water, elevation, cave, facility, and rebuilding
  content through the shared semantic pipeline.
- Ship player-facing terrain-editing constraints and feedback.
- Prove a second Tiled prefab family with workshop, garden, flowers, crate,
  socket, and spawn semantics.
- Formalize the AI-assisted concept, generator-code, cleanup, provenance, and
  validation workflow.

Exit: the system is productive for repeated content creation, not merely a
successful prototype.

Ongoing game-content work will add more biomes, settlements, NPC activities,
companions, upgrades, and non-combat animation polish without changing this
foundation.

## Spaceflight expansion

**Status: IMPLEMENTED ON MAIN**

The [spaceflight design](SPACEFLIGHT.md) defines the world model, LAN pilot
persistence, gameplay, and verification gates. The
[implementation sequence](SPACEFLIGHT.md#implementation-sequence) owns the
detailed exits.

0. Added the offline Retrowflex practice arena.
1. Added the Baddlar hangar, starter purse, MegaCorp caches and resumable pilots.
2. Added offline flight saves, LAN authority, binary frames and mode transfers.
3. Added guns, missiles, hull utilities, raider warnings, skirmishes and rescue.
4. Connected the Jenivice surface, pilot-specific freight market, courier job and greenhouse repair.
5. Opened Xennon and both stations. Completed the six-hull roster, mining,
   salvage, outfitting, traffic, additional contracts and opt-in PvP practice.

The [implementation and validation log](reviews/2026-12-02-spaceflight-implementation.md)
records slice reviews, build checks, browser and Electron smoke results, the
32-flight-pilot mixed-room workload, and the scripted hull screening. Human
balance playtesting and public hosting follow the
[scaling plan](SPACEFLIGHT-SCALING.md).

## Surface vehicle expansion

**Status: IMPLEMENTED ON `main`**

The [surface vehicle playtest](VEHICLES.md) gives each Baddlar world one
shared hover-converted 1996 Ford Taurus. Get free repair supplies from Marda
by MegaCorp, fix the car in the salvage yard near the Park Workshop, then
drive freely. Up to four players can board at a stop. The first drives.
Impacts damage actors, destructible terrain and the car. A breakdown requires
another repair. The [playable slices](VEHICLES.md#implementation-sequence)
cover handling, offline play, crashes, shared LAN driving and polish.
The [implementation review](reviews/2026-12-14-vehicle-implementation.md)
records checks for each slice and the remaining player feedback goals.

## Surface construction

Integrated on `main` from `feature/construction`. The Matter
Manipulator supports shared terrain edits and construction, including a
walk-up crafting shed, tower and cedar. See the [controls](../README.md#building-with-the-matter-manipulator)
and [construction architecture](ARCHITECTURE.md#construction). Use fresh
saves and rooms with matching client and server versions.

Claude Code on Tethari contributed client and network work and reviewed the
combined implementation. Review fixes included vehicle impacts, transaction
preflight, approach access and reuse of the visual index. A usage limit
prevented a second review. Verification included crash and reload coverage,
room races and restore, Electron shed rotation, a browser camera pass above
the tower base and a two-browser WebSocket build and dismantle session.

## Deferred work

**Status: DEFERRED**

- Dynamic fluid simulation.
- General voxels or volumetric rendering.
- WFC.
- LDtk integration.
- Runtime AI-generated art. Opt-in NPC dialogue and goals are tracked in #501.
- Public-server operations and the arcade variant remain separate product work.

## Cross-branch coordination

Branches should own one narrow deliverable and avoid editing the same central
files without coordination. Before starting:

1. Read `AGENTS.md`, this roadmap, and `docs/TERRAIN-AND-WORLD.md`.
2. Check the handoff ledger below and current branches/PRs.
3. State the milestone and files the branch intends to own.
4. Add tests or validators with deterministic logic changes.
5. Update documentation in the same branch when behavior changes.
6. Add a handoff entry when the branch is ready to merge or transfer.

### Handoff ledger

| Milestones  | Branch/owner   | Scope                                                                                            | Status      | Notes                                                            |
| ----------- | -------------- | ------------------------------------------------------------------------------------------------ | ----------- | ---------------------------------------------------------------- |
| Integration | `main`         | Cut-paper art, touch controls, targeting, guide, callouts, lights and pool counters              | done        | Shared vehicle frames and atlas checks adapted from Roadside     |
| World plans | `main`         | Seeded region planner and [inactive-plane audit](INACTIVE-PLANES.md)                             | reviewed    | Runtime wiring and occupancy changes remain separate             |
| M0–M8       | `main`         | Complete terrain/world foundation program                                                        | done        | Tests, docs, and authoring sources                               |
| Product     | `main`         | Speech, living-world, browser, and gameplay work                                                 | done        | Integrated and reviewed through 2026-09-30                       |
| Maintenance | `main`         | November repository audit and branch cleanup                                                     | done        | See dated repository audit                                       |
| Reliability | `main`         | Issues #22/#21: shared safe landings and transition regressions                                  | done        | Offline saves and authoritative WebSocket coverage               |
| Controls    | `main`         | Complete keyboard bindings and extensible slash development commands                             | done        | Client/server type checks, full suite, build, browser smoke      |
| Farming     | `main`         | Issues #67/#68. Engine, client, sprite atlas, and multiplayer room persistence                   | implemented | Engine, asset and room checkpoint tests passed                   |
| Visuals     | Local worktree | Connected facility walls and doors, terrain and sprite atlas, HUD and icons                      | implemented | Native-grid seam tests and played-scene review                   |
| Workshop    | `main`         | Retire the #94 minigame and keeper, retain the crafting bench                                    | implemented | Protocol 34. Workshop save and multiplayer tests.                |
| Crafting    | Local worktree | #66: garden meals and salvage recipes at the Park Workshop bench                                 | implemented | Atomic transactions, save round-trip and multiplayer coverage    |
| Tri-corne   | Local worktree | Permanent surface tri-cornes with distance-based flight and a retaliation cooldown               | implemented | Sprite atlas, shared physics, and deterministic simulation tests |
| Controls    | Local worktree | Inventory and hotbar drag actions, plus right-click world interaction                            | implemented | Shared inventory commands and authoritative room replication     |
| Equipment   | Local worktree | Wearable gear, character preview, and three-tier bench progression                               | implemented | Shared simulation, inventory, sprite atlas, and multiplayer      |
| Surface     | Local worktree | Surface wildlife and weapon rarity recipes                                                       | implemented | Shared simulation, sprite variants, and combat tests             |
| Browser dev | `main`         | Live stylesheet updates and a tab-local checkpoint for offline reloads                           | implemented | Production browser and desktop builds use the standard save flow |
| Spaceflight | `main`         | [Ground and flight engine, combat, trade and co-op](#spaceflight-expansion)                      | implemented | Merged and validated with LAN smoke coverage.                    |
| Vehicles    | `main`         | [Shared hover Taurus driving playtest](#surface-vehicle-expansion)                               | implemented | [Slice reviews](reviews/2026-12-14-vehicle-implementation.md)    |
| Building    | `main`         | [Matter Manipulator and tall objects](#surface-construction)                                     | implemented | Suite, builds, Electron, browser and two-client LAN smoke        |
| LAN         | Local changes  | Open an active solo world to LAN, resume named checkpoints and hide unavailable hosting controls | implemented | Desktop host and browser guest, rollback and restore checks      |
| World clock | `main`         | #72: [shared date, day and night](WORLD-CLOCK.md) for every plane, saves and LAN                 | implemented | Protocol 35. City lighting, streetlights and clock display       |
| Settlers    | `main`         | Issues #79/#81: needs, daily routines, interruption, retries and mutual help                     | implemented | Protocol 37. Seeded day, reload and shared-room tests            |
| Next        | unassigned     | Ordinary game content and product expansion                                                      | open        | Build on the completed foundations                               |
| World       | `main`         | Issue #60: hydroponics decks, deep grotto, two-level Xennon mine and wasteland                   | implemented | Protocol 39. Multi-seed, loop, save and LAN reconnect tests      |

## Repository maintenance — 2026-11-21

The November audit resolves ADR 0001–0014, integrates useful daily-review PRs,
fixes concrete runtime defects, and retires reviewed stale branches. See
[`reviews/2026-11-21-repository-audit.md`](reviews/2026-11-21-repository-audit.md)
for decisions, PR dispositions, recovery location, and validation. Existing
GitHub product issues remain the implementation backlog; cleanup does not
reclassify unbuilt Alpha features as complete.

## Transition reliability — issues #22 and #21

`main` contains shared portal landing resolution, offline
Game transitions, authoritative multiplayer migration, and regression coverage.
Status: COMPLETE; validated with shared-policy, offline save/load, and real
WebSocket server regression tests. Routine maintenance in the same branch includes prior-run
Claude PRs in daily curation without allowing same-run self-merging.

## Vertical-world correction — 2026-11-21

`main` replaces the stairs-based hole landing assumption
with the owner's coordinate-aligned design: seeded matching stair anchors,
exact vertical landings with connected excavation, continuous stacked-hole
falls, destination impact damage, and persisted quadratic fall distance.
Status: COMPLETE; seeded generation, save/load, offline shaft, authoritative
multiplayer, and destination-death regression tests pass. Protocol version 16.

## Controls and development commands — 2026-11-21

Every game keyboard action is represented in the settings binding list, including
menu/dialogue controls, modifier chords, all hotbar slots, terrain shaping, and
command prompt controls. Conflicts swap bindings; text editing and OS controls
stay native. Development toggles and their preference gate are removed from both
settings surfaces. The slash prompt owns world input, reports parser/argument
errors, generates help/completion from a command registry, and supports bounded
history. God mode retains multiplayer authority; fog reveal is offline-only.
The console command opens Electron tools, and frame profiling reports bounded
interval samples. The README documents defaults, commands, and reading signs.
Validation: full suite (1,061 Vitest + 12 tooling tests), client/server type checks,
client/server build, and browser smoke of commands, errors, history, settings,
and remapped prompt/cancel keys. Native Electron console IPC is unchanged.
