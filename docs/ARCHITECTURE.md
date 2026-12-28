# Dark War Architecture

This document describes the current Dark War architecture. Detailed terrain decisions live in
[`TERRAIN-AND-WORLD.md`](TERRAIN-AND-WORLD.md); ordered work and branch handoffs
live in [`ROADMAP.md`](ROADMAP.md).

Architecture supports the cheerful rebuilding direction recorded in
[`ART-DIRECTION.md`](ART-DIRECTION.md). Presentation must preserve its
outline-free, color-rich, atmospherically lit pixel language; engine semantics
should support building, cultivation, repair, and community as first-class
activities rather than assuming all terrain change is destruction.

## Runtime boundaries

```text
src/engine/   deterministic platform-independent simulation
src/client/   Pixi rendering, browser UI, input, and sound
src/net/      shared client protocol and state-delta codec
server/       authoritative WebSocket host
electron/     desktop shell, embedded server, and LAN discovery
apps/         build-variant homes and documentation
```

`src/engine` must not import Pixi, DOM APIs, Electron, `ws`, Node modules, or
platform globals. `src/engine-purity.test.ts` enforces this boundary. The same
engine runs offline, in the Electron client, and on the authoritative server.

The existing source roots are the package boundaries. Moving them into npm
workspaces is not an active roadmap item; it would be a packaging change rather
than a prerequisite for the world work.

## Core runtime

- `Game` owns `GameState`, generation, level transitions, FOV refresh, and
  serialization.
- `GameLoop` uses a fixed timestep with interpolated presentation.
- Simulation is a deterministic command/event pipeline under
  `src/engine/systems/simulation/`.
- Physics uses continuous world-pixel positions and `detect-collisions`.
- `EntityManager` exclusively owns entity spawn/removal lifecycle.
- The Pixi renderer draws a camera-sized tile window rather than the whole map.

Entity `worldX` and `worldY` values are authoritative. `gridX` and `gridY` are
read-only derived coordinates and must never be assigned.

## Current world implementation

Fresh outside, dungeon, and terrain-laboratory levels now use authoritative
`WorldPlane` storage. They own aligned semantic typed arrays and resolve gameplay
properties directly from those layers. Runtime tile mutations flow through
`utils/state-tiles.ts`. Save files,
multiplayer keyframes, and multiplayer deltas now serialize all five semantic
layers directly. Runtime damage also uses the plane layer exclusively; there is
no duplicate damage array. Legacy scalar saves and clients are intentionally
rejected.

All runtime tile reads use `state.tiles`, including AI, commands/events, repair,
pathfinding, exploration, client interaction, physics, FOV, and rendering.
`GameState` and level snapshots have no scalar map or damage fields.

Each production plane also owns a derived `WorldVisualState`. It caches
deterministic coordinate hashes and per-family neighborhood classifications in
typed arrays. Canonical semantic writes refresh at most a 3×3 neighborhood
(wrapped outside, clipped in dungeons). The cache is never serialized and never
feeds simulation; it can always be rebuilt from semantic layers.

`core/world-semantics.ts` owns the shared ground/structure/fixture IDs, stable
authoring keys, complete current-tile classification, and the conversion boundary
used by scalar-layout procedural generators before runtime.

The server owns one `LevelWorld` per stable `WorldAddress`. Players migrate
independently through typed doors, stairs, ladders, cave mouths, and holes.
Unoccupied planes do not simulate. The surface, numbered MegaCorp floors, the
park grotto cave, park workshop interior, Baddlar terminal, Jenivice and
Xennon surfaces, and both station concourses are the current ground spaces.

The Baddlar system uses a separate tileless flight state. Offline and LAN play
call the same 60 Hz flight simulation for motion, weapons, and encounters.
Boarding transfers control and carried freight to a hull. Landing returns
control to the ground actor at the selected port. Hull ownership and pilot
progress persist across both modes. See
[ADR 0015](adr/0015-ground-and-flight-worlds.md).

## Approved world direction

The scalar runtime representation has been replaced by this structure:

```text
World
└── WorldSpace                 outside, facility, cave system
    └── WorldPlane             surface, floor, basement, cave level
        ├── ground layer       compact semantic IDs
        ├── structure layer
        ├── fixture layer
        ├── elevation          signed Int16
        ├── damage
        ├── sparse state
        ├── entities
        └── portals
```

The physical layout is a structure of typed arrays, not an object per cell.
Collision, opacity, destructibility, and visuals are synthesized from semantic
layers. WorldPlanes remain 2D; portals generalize today's stairs and hole-fall
transitions. Static water is terrain, not a fluid simulation.
Resolved gameplay flags are cached in compact arrays on each `WorldPlane`, so
per-tick FOV and pathfinding do not allocate semantic cell objects. The local
reachable-region flood fill is likewise cached per player until the plane's
semantic revision invalidates it.

This was a deliberate breaking rewrite. There is no requirement to load old saves
or communicate with old clients. The layered serialization and delta conversion
bumped `PROTOCOL_VERSION`; version 10 introduced the revised player/item shape,
stable world identities, portals, and authoritative terrain-shaping actions.
The superseded scalar runtime fields have been deleted. Protocol version 11 adds
the current actor components, private conversation/social state, relationship
edges, persisted decision state, and consumed spawn-marker ledgers.
Protocol version 12 adds explicit death-screen respawn requests and current-plane
death inventory drops. Version 16 adds persisted multi-floor fall distance.
The persisted simulation seed also seeds the shared vertical world layout:
consecutive progression floors align their stairs, and hole falls retain exact
coordinates, accumulating quadratic damage until solid-ground impact.

Destructive hand-tool behavior is capability-specific: ordinary melee affects
actors only, the Pickaxe damages ordinary wall and floor cells over repeated
hits, and the Matter Manipulator restores its full fixture/block mining and
placement behavior—including holowall removal and placement—without converting
floor cells into holes.

## Cultivation

Cultivated soil is sparse semantic state on its owning `WorldPlane`. Each plot
stores moisture and an optional crop with growth stage, dry time, and harvest
count. The authoritative simulation advances the plane's cultivation clock only
while that plane ticks. A ripe crop waits indefinitely for harvest. The first
crop set has standard quality and returns ordinary inventory items for consumption
and future recipes.

Protocol version 17 introduced sparse plot state and the cultivation clock
in plane snapshots and deltas. Room checkpoints now capture ground worlds,
flight state, and resumable pilots in the same revision. A worker encodes
and atomically replaces the room file. A reconnecting pilot with the same
credential resumes the saved ground or flight actor.

## Actors, relationships, and conversation

Social actors remain ordinary entities with optional orthogonal `social`,
`interactable`, `agent`, and `occupation` components. There is no separate NPC
entity kind. Stable occupations describe authored roles; allegiance is derived
from world-level relationship edges rather than from the role.

The relationship graph stores directional `{ affinity, fear, grievance }` edges.
Conversation sessions and social facts are keyed by player and speaker. Offline
conversation pauses the local simulation with a guaranteed resume path; online
conversation leaves the shared world running while the authoritative server
rejects that player's unrelated movement and action commands. Two players may
talk to the same speaker independently, and snapshots expose only the receiving
player's conversation view and private facts.

Agent goals are chosen on a slow cadence with stateless keyed rolls, a persisted
per-actor decision epoch, and retained candidate-score breakdowns for inspection.
Settlers use the existing pathfinding and repair executors inside an authored
work region, and `needs` plus `routine` components give them meals, bedtimes and
company on the shared world clock. See
[daily life](ACTORS-AND-SOCIAL-SYSTEMS.md#daily-life-needs-routines-and-friendship). Snagglepuss uses relationship-aware hostility, bargaining, recruitment,
companion, theft, and betrayal activities without changing its physical entity
type.

Prefab actors are created through a consumed-marker ledger keyed by world
address, prefab instance identity, and marker id. The ledger persists on active
and sleeping planes, so death, recruitment, migration, or absence cannot cause a
marker to spawn the actor again.

## Surface tri-cornes

The meadow south of Megacorp starts with sixteen tri-cornes. The surface's
spawn-marker ledger creates them once per world and preserves losses across
travel and saves. Each animal picks short grazing steps, keeps space between
itself and nearby herd mates, and moves toward visible companions. Approaching
actors can scatter individual animals. Bullet and laser hits trigger immediate
flight away from the incoming shot.

A melee hit or a projectile hit leaving two-thirds health or less turns a
tri-corne hostile permanently. Hostility spreads between nearby herd mates
through line of sight. A ram takes 40% of a player's maximum health, with an
eight-HP minimum before normal modifiers, and can push them back 48 world
pixels on clear ground. Protocol 24 carries the surface population and
persisted grazing and flight state.

## Wearable equipment

The Character inventory has dedicated armor and helmet slots and previews worn
gear. Equipping moves an item out of the backpack. Pickups default to Common,
and each gear copy occupies its own inventory slot. Worn Macrometal Armor and the Tri-Corne Helm
set flat damage reduction, the armor can reduce blast damage, and the
helm adds movement speed. The simulation and client prediction share
the speed calculation. Floor items and death drops preserve rarity.

The Park Workshop bench combines two backpack pieces of the same type and
rarity into one piece of the next rarity. Ranks are Common, Epic, and
Legendary. Common armor and Tri-Corne Helms can be fabricated at the bench.
Legendary Macrometal Armor absorbs 14 HP of an ordinary hit under the existing
armor minimum and 55% of blast damage. Protocol 22 carries the three ranks.

## Weapon rarity

The Park Workshop uses the same Common, Epic, and Legendary tiers for the
four firearms and three blades. Weapon copies have independent rarity in
backpack slots, and a common copy can be fabricated from scraps after finding
the weapon. High-tier drops retain their rarity through saves and deaths.

Weapon profiles describe damage, reach, and shot behavior. The Legendary
Gyrojet Pistol uses its ordinary ammo to fire a short-range laser pulse. The
Laser Pistol stays power-cell driven and gains stronger, longer beams with
additional ricochets. The SMG tightens its spread, the shotgun adds pellets,
and blades gain reach and damage. Protocol 23 includes surface herd state and
the weapon ranks used by both hosts.

## Workshop crafting

The Park Workshop bench is a semantic world interaction. The host confirms an
open, visible, adjacent bench and a registered recipe, then stages inventory
changes before committing a batch. Invalid requests leave counts and slots
untouched, and a batch can use a slot freed by spending its last ingredient.
Recipes have no timer or random yield.
Protocol 19 carries crafting actions. The host rejects replayed crafting
action sequence numbers. Bench placement and crafted items use
existing world and inventory persistence. Bench views are transient.

## Player-facing alerts

Short transient player messages belong to the client presentation layer. The
DOM alert overlay in `src/client/systems/alert-manager.ts` sits in the
lower-left corner, passes pointer input through to the game canvas, and
uses wall-clock durations (five seconds by default). It retains at most six
messages in oldest-to-newest order; a new message evicts the oldest, and every
dismissal receives a short stepped fade. Simulation systems queue ephemeral
`pendingAlerts` with optional per-player audiences; online snapshots include
only the local player's alerts, while deserialization and saves discard the
queue. Narrative events retain the engine's story history and announce each
new entry through the same alert queue. The docked slash command panel shows
only command input and output.

## Floating HUD placement

`src/client/systems/hud-layout.ts` keeps the floating HUD off the local player.
Health, inventory and clock move between the top and bottom edges as one group.
The critical health warning, build palette, discovered-world map and alerts are
optional panels. Each lists preferred anchors in `FLOATING_PANELS`, starting with its CSS home, and
stacks clear of whatever was placed before it. Add a journal or another panel by
adding an entry there. `hud-panel-placement.ts` holds the DOM-free geometry: a
panel leaves within 12px of the player and only enters a spot with 20px of
clearance, so it cannot oscillate. A panel never moves while it is pressed and
never moves under the pointer, so clicks and aim stay where the player put them.

## Authoring boundary

Aseprite sources and Tiled tilesets/maps are authoring inputs. A build-time asset
compiler produces atlases, visual manifests, and semantic prefabs. Editor tile
IDs and atlas coordinates never become gameplay state. Runtime edits pass through
deterministic per-family visual resolvers and update bounded dirty neighborhoods.
Compiled prefabs support validated requirements, rotations/reflection, edge
sockets, spawn and portal markers, and deterministic `WorldPlane` stamping. The
Tiled-authored cave rest stop is composed into a procedurally carved cave as the
reference integration.

## Multiplayer

Online play is server-authoritative and always real-time. Clients send monotonic
input sequence numbers; server snapshots acknowledge the highest processed
sequence. Movement-only client prediction is reconciled against authoritative
snapshots. Firing and hits remain server-authoritative.

State broadcasts use keyframes and deltas. Protocol 31 introduced the flight
stream in binary snapshots with per-pilot transfer epochs and deltas based on
the last queued frame. Boarding a ship switches the client to the flight stream.
Landing switches it back to ground snapshots. The host rejects mismatched
protocol versions.

Protocol 32 adds `CAR` interactions and `DRIVE` controls to the ground stream.
The shared Taurus is a `VehicleEntity` on Baddlar. Its ordered seats, control
generation, condition and pose travel in ground snapshots. The driver predicts
motion. The host validates seat changes, repairs and impacts, and brakes on
input timeout. After a room restart, riders resume on foot and the car keeps
its condition. See [surface vehicles](VEHICLES.md).

Protocol 33 carries world-addressed mining, block placement, terrain shaping,
building and dismantling requests. Clients preview locally. The host checks the
sequence and plane, then validates each command against live terrain, access,
occupancy and inventory before committing. Snapshots carry the spawn and
versioned placement records. Deltas reuse the placement list until it changes.
Start new worlds with matching clients and host.

Protocol 34 removes the workshop minigame from sign activities. The crafting
bench remains a private interaction in the shared workshop.

Protocol 36 adds plane-owned `memorials`, the public player `displayName`, and
the owner-only `REMOVE_MEMORIAL` action.

### Sharing a desktop solo world

The Game tab exposes Open to LAN only with the desktop hosting capability and
an eligible offline ground actor. An embedded server receives a private IPC
copy of the current save and the local pilot credential. It converts visited
planes into separate room worlds, preferring live edits over cached copies.
The host slot remains reserved and simulation stays frozen until the renderer
validates its first snapshot and confirms the initial checkpoint. The host
then switches to authoritative play and advertises the room. Failed startup
keeps the solo session available. The shared name selects a separate save
directory on the host. Guests continue to use the default wire room.
No save upload message or new network protocol is involved.

### Construction

Edit the footprint groups in `assets-src/construction.tmj` and regenerate
with `npm run gen:visual-assets`. The compiler resolves anchors, solid cells,
bench cells and walkable approaches. The catalog precomputes allowed poses.
`WorldPlane` reconstructs reservations from placement records on load.
The shared rules in `src/engine/systems/construction.ts` measure reach to
the anchor and check the complete wrapped footprint before spending materials.

The renderer indexes visual bounds independently of ground occupancy. It
queries wrapped images intersecting the viewport, selects visible panels and
sorts by ground contact. This keeps a roof on screen after the base scrolls
out of view. Tall art fades over visible actors. The index survives unchanged
LAN placement lists.

Simulated worlds are keyed by world-space and plane identity. Empty planes
remain frozen; players may occupy different planes and migrate independently.
Death does not reset a world: ordinary inventory becomes persistent item entities
at the death position, while CTDM and Matter Manipulator ownership is retained
without dropping either device. A respawn request returns the dead player to the
current plane's beginning spawn and preserves that player's explored state.

Each player death also leaves one gravestone, recorded in `state.memorials` by
`src/engine/systems/simulation/memorials.ts`. It is separate from the loot, so it
remains after collection, on sleeping planes, and through saves and room
restarts. A stone holds only the name, cause, place, plane tick, world date, and score. It never
blocks movement, and doors, stairs, holes, crops, and loot on its cell keep
their own interaction. Stones on one cell are read together. Only the remembered
player can remove one, after confirming. Building on a marked cell is refused.

## Build variants

| Variant           | Status              | Host                | Join                      |
| ----------------- | ------------------- | ------------------- | ------------------------- |
| Electron desktop  | Working             | Embedded LAN server | LAN/manual server         |
| Headless server   | Working             | Authoritative rooms | n/a                       |
| Static web client | Working             | No                  | Manual `ws`/`wss` address |
| Arcade cabinet    | Scaffolded/deferred | TBD                 | TBD                       |

Browsers cannot host or perform UDP LAN discovery. A web client may join a
reachable LAN server by address and should use `wss://` when served over HTTPS.

The static web client is deployed to GitHub Pages at https://darkwar.kylir.com
on every commit to `main` (`.github/workflows/deploy-web.yml`). The deployed page
is HTTPS, so multiplayer there needs a `wss://` address; there is no public
server yet. `src/net/server-address.ts` turns typed addresses into WebSocket
URLs: a bare host means `ws://` on port 7777, and `wss://` defaults to port 443.
On an HTTPS page an insecure non-loopback address is refused with an explanation
before any connection is attempted.

## Validation

- `npm run type-check` checks client and server TypeScript.
- `npm test` covers deterministic engine, map, lifecycle, and network logic.
- `src/engine-purity.test.ts` guards platform boundaries.
- World changes require focused resolver, storage, physics/FOV, serialization,
  and multiplayer tests.
- Each branch must leave the game playable. Breaking formats are allowed;
  broken builds and half-converted runtime paths are not.
