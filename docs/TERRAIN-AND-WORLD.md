# Terrain and World Architecture

This document is the authoritative design for Dark War's terrain, elevation,
world-space, prefab, and art-authoring work. It records accepted decisions and
the implementation sequence. If another document conflicts with this one, this
one wins for these systems.

## Product target

Dark War should support procedural and handcrafted terrain that can meet without
visible seams. Players can alter terrain, build structures, cross static rivers
and lakes, climb readable mountains, descend into canyons, and enter caves or
buildings. The presentation should remain a fast, legible, modern top-down
pixel-art game rather than becoming a voxel or fluid-simulation showcase.

The world is post-apocalyptic but the experience is optimistic: rebuilding,
gardening, crafting, community, and playful discovery are the visual and
gameplay defaults. Ruins provide raw material and history, not a permanent
grimdark grade. All visuals follow `docs/ART-DIRECTION.md`.

The game has no public compatibility obligations. During this work it is valid
to replace save and network formats, discard old saves, bump the multiplayer
protocol, and make disruptive internal changes. Do not spend implementation time
on legacy migrations, compatibility adapters intended only for old releases, or
dual-format persistence.

## Accepted architecture

### Semantic runtime data is authoritative

Gameplay stores what a cell _is_, never which atlas rectangle happens to draw it.
Tiled and Aseprite are build-time authoring inputs. Tiled global IDs, atlas
coordinates, generated visual variants, and editor-only layers must not appear in
authoritative saves or multiplayer state.

Authoring uses stable string keys such as `ground.grass` and `structure.wall`.
The asset compiler assigns compact runtime IDs and produces validated manifests.

### The world is 2D planes connected by portals

```text
World
└── WorldSpace
    └── WorldPlane
        ├── semantic tile layers
        ├── elevation
        ├── sparse special state
        ├── entities
        └── portals
```

- A `WorldSpace` is a coherent location: outside, MegaCorp facility, cave
  system, sewer, or building interior.
- A `WorldPlane` is one independently simulated 2D map: surface, basement,
  upper floor, or cave level.
- Doors, stairs, ladders, cave mouths, and holes are portals between planes.
- Normally only an occupied plane simulates, and the client renders only the
  local player's plane.
- This generalizes the original per-depth `LevelWorld` behavior without pushing a
  `z` coordinate through every physics, FOV, pathfinding, and rendering call.

This model is implemented in `world-space.ts`: snapshots, saves, deltas, and the
server use stable `WorldAddress` keys and typed `WorldPortal` records. The
surface, MegaCorp floors, and `caves/park-grotto` are independently generated
planes. The grotto cave mouth is the first non-depth portal and proves reversible
offline and multiplayer travel without adding a global z-axis.

Themed areas outside MegaCorp use the same addresses and portals:

- The grotto's rest stop has a tunnel to `caves/deep-grotto`, whose far exit
  comes out at `wasteland/red-flats`.
- The mine entrance on `xennon/surface` leads to `xennon-mine/upper-gallery` and
  then `xennon-mine/lower-gallery`.

`core/area-regions.ts` lists each area's region, level and danger, and the plane
below it. Seeds come from the region and level, never from visit order.

### Transition and landing policy

The progression stack shares one persisted world seed. Each floor's downstairs
is seeded randomly; the next floor's upstairs uses that exact coordinate.
Generation excavates stair rooms and connects them to the room/corridor network.
The fixed surface entrance at (16, 44) is floor one's upstairs. Anchors and
layouts are independent of visit order, online/offline mode, and save/load.

Hole falls retain the player's exact (x, y) on the plane below. Authored hole
portals may select another plane, but do not teleport a falling player to its
stairs. If the landing cell is solid, `core/vertical-layout.ts` excavates it and
connects it to the entry's accessible region; it does not move the player to a
nearby floor cell. A hole at the landing coordinate remains a hole and continues
the fall. The deep grotto, lower mine gallery and wasteland sit on bedrock: their
floors never break, and a hole there leads nowhere. Ordinary non-fall portal transitions retain metadata-based safe landing.

`Player.fallDistance` persists the number of floors crossed in an unbroken fall.
No damage is taken in the open shaft. On solid ground, impact deals
`HOLE_FALL_DAMAGE * fallDistance²`: 3 HP for one floor, 12 for two, 27 for three.
The counter then clears; a later separate fall starts at one floor. Movement
and actions cannot interrupt an in-progress fall. Both hosts cross at most one
plane per player per simulation tick, regardless of which planes are cached.
Lethal damage and death drops occur on the destination plane. Per-player
exploration and durable social facts remain on sleeping server planes.

Protocol version 16 carries the persisted fall state. Start a new game for the
new aligned layout; pre-change worlds and clients have no compatibility contract.

### Cells are compositional and stored as structures of arrays

A single `TileType` cannot represent grass under a tree, water under a bridge,
or a floor under a door. The target storage uses compact parallel arrays:

```typescript
interface WorldPlaneLayers {
  ground: Uint16Array;
  structure: Uint16Array;
  fixture: Uint16Array;
  elevation: Int16Array;
  damage: Uint8Array;
}
```

`src/engine/core/world-plane.ts` implements the accepted storage. `WorldPlane` owns
these aligned arrays, centralizes the cell resolver for tile projection,
passability, opacity, and destructibility, and implements `TileSource` directly.
Terrain laboratory, outside, and dungeon levels are authoritative consumers.
There is no `GameState` scalar map or derived collision cache.

`src/engine/core/world-semantics.ts` defines the initial compact runtime
vocabulary and dotted authoring-key correspondence. It exhaustively classifies
the current scalar tile vocabulary and can convert generator output into a
writable authoritative plane. This conversion is an implementation boundary for
current generators, not a save-format compatibility mechanism.

The outside generator is the first production world migrated through that
boundary. `GameState.worldPlane` owns its semantics, `state.tiles` references the
plane directly, and `utils/state-tiles.ts` is the required runtime mutation path.
Renderer and simulation reads use `state.tiles` directly.

`src/engine/systems/terrain/world-visual-resolver.ts` is the production
presentation boundary. It derives deterministic coordinate hashes, ground,
wall, hole, shore, river, elevation, building, and fence classifications into
typed arrays. A semantic edit invalidates only its clipped or wrapped 3×3
dependency neighborhood. Live and preview presentation consume the cached
classifications; semantic edits never ask the renderer to reinterpret gameplay.

The bounded dungeon generator now crosses the same boundary immediately after
layout generation and stair placement. All freshly generated gameplay planes
are therefore layered. Saves and multiplayer payloads serialize the five layers
directly; multiplayer deltas send changed indices per layer. Old scalar saves
and protocol versions are not supported. Damage is read and written directly on
`WorldPlane.layers.damage`; no parallel scalar fields remain.

This interface is illustrative; fields may change when the visual slice proves
what is required. The durable decisions are compositional semantic layers,
typed-array storage, and sparse records for exceptional state. A `WorldCell`
may be exposed as a convenient view, but hot paths must not allocate an object
per cell. `WorldPlane` therefore caches its resolved tile plus compact passable,
opaque, and destructible flags. FOV, collision, and pathfinding query those
arrays directly; only explicit semantic inspection constructs a cell view.

Use compact layers for common grid-aligned state that affects terrain,
navigation, collision, or neighboring visuals: ground, walls, fences, trees,
bridges, doors, lamps, and damage. Use entities for things that move, tick
independently, have AI or inventory, live off-grid, or require an independent
lifecycle. Sparse fixture records can hold uncommon interaction state without
turning every fixture into an entity.

### Elevation is discrete, signed, and visually bounded

Elevation is stored in an `Int16Array`. It can represent tall mountains and deep
canyons, including negative elevations, but ordinary authored terrain should use
readable terraces. Most neighboring cells should differ by zero or one step.

- Neighboring elevation differences create cliff boundaries.
- Ramps, stairs, ladders, or climbing points permit traversal.
- Broad mountains use nested terraces.
- A visible canyon floor is lower terrain on the same plane.
- A bottomless hole or cave entrance is a portal to another plane.
- Large sheer drops use a constant-cost tall-cliff or chasm treatment; rendering
  work must not grow linearly with the numeric height difference.

Cliff pixels are deliberately hand-authored. Their placement is still automatic:
the visual resolver selects tops, faces, corners, stairs, and shadows from local
elevation and terrain relationships.

### Water is static terrain

Water is semantic ground or surface data with movement and presentation rules.
It may distinguish shallow, deep, river, polluted, or other useful categories
and may carry a visual flow direction. There is no pressure, volume, spreading,
flooding, evaporation, or per-tick fluid simulation unless a future gameplay
decision explicitly adds it.

Production currently includes shallow, deep, and directional river ground.
These resolve to dedicated water tile classifications rather than masquerading
as walls. Water blocks walking but never blocks sight; a compositional bridge
restores movement while preserving the water ground beneath it. The Matter
Manipulator captures it as Water and replaces it as shallow water. This keeps a
future swim capability independent from wall rules. River connectivity,
shoreline topology, and glints are derived presentation; no water work runs
during simulation ticks.

### Visuals are derived by rule family

There is no universal autotiler.

| Visual family                   | Resolver                                     |
| ------------------------------- | -------------------------------------------- |
| Soft ground transitions         | Corner or dual-grid Wang rules               |
| Walls and fences                | Four-cardinal connectivity                   |
| Shores and irregular boundaries | Eight-neighbor/blob or mixed Wang rules      |
| Roads and rivers                | Directional connectivity                     |
| Cliffs                          | Elevation differences plus authored topology |
| Roofs                           | Enclosure and region-boundary rules          |
| Cracks, grass, rubble           | Deterministic decoration rules               |

An edit changes semantic state, updates collision/opacity when needed, marks a
bounded neighborhood dirty, reclassifies local relationships, and resolves new
visual layers. Visual variation should normally be derived from a stable hash of
the world seed, world/plane identity, coordinates, and rule ID. Persist an
explicit variation only when authored or gameplay-significant.

### Handcrafted and procedural content share one representation

Tiled maps compile into semantic prefab stamps, not rendered runtime maps.
Prefabs may contain semantic layers, elevation, portals, spawn markers, rotation
rules, required surroundings, and edge/socket contracts. Procedural generation
places the same semantics. Both pass through the same runtime visual resolver;
that shared resolver is what removes seams.

Portal coordinates belong to authored prefab markers. Runtime world portals are
derived from each marker and the stamp origin, so moving an entrance in Tiled
cannot leave behind a disconnected hardcoded transition.

Begin with deterministic sockets and boundary repair. Wave Function Collapse and
LDtk are explicitly deferred until a demonstrated content problem justifies the
extra toolchain and debugging cost.

## Authoring pipeline

- **Aseprite** is the source of truth for pixel tiles, sprites, palettes,
  animation tags, layers, slices, and pivots. Commit reviewed `.aseprite` files.
- **Tiled `.tsj`** files author tile metadata and Wang/terrain relationships.
- **Tiled `.tmj`** files author rooms, interiors, landmarks, and prefab stamps.
- **Photoshop** is useful for concepts, paintovers, large illustrations, and
  source textures, but final grid-aligned pixel work belongs in Aseprite.
- **AI** may create concepts, controlled variants, and deterministic drawing or
  validation code. Generated images become reviewed source material; AI does not
  generate runtime terrain on demand.

The operational rules, provenance fields, rejection criteria, and validation
loop are in `assets-src/AI-WORKFLOW.md`. The Tiled schema is documented in
`assets-src/PREFABS.md`.

Art uses an outline-free, cluster-based pixel language with limited vibrant
palettes, colored shadows, and atmospheric light. Aseprite production work must
follow `assets-src/STYLE.md`; retained AI concepts preserve prompt provenance
and are reconstructed on the gameplay grid before export.

The target build flow is:

```text
assets-src/**/*.aseprite
assets-src/**/*.tsj
assets-src/**/*.tmj
          ↓
asset compiler and validators
          ↓
generated atlas + visual manifest + semantic prefabs
```

The implemented visual half of this flow is `npm run gen:visual-assets`. Its
source registry is `assets-src/assets.json`, standard Tiled tilesets live under
`assets-src/tilesets/`, and its deterministic output is
`app/assets/data/visual-manifest.json`. Active Aseprite families export when the
CLI is installed; disabled legacy sources never silently affect the build.

Validation must reject duplicate semantic keys, missing required masks, invalid
atlas rectangles, unknown gameplay semantics, unsupported terrain combinations,
and broken animation metadata.

## Prototype slice

The first visual scene must include:

- at least three ordinary elevation terraces;
- one unusually tall escarpment to prove bounded rendering;
- cliff tops, faces, inner corners, outer corners, and stairs or a ramp;
- grass, dirt, and rock transitions;
- trees over grass;
- a river entering a lake;
- a bridge;
- a visible canyon or depression;
- a cave-mouth portal into a small interior plane;
- one terrain-lowering edit and one terrain-raising edit.
- one small repaired homestead/workshop with a garden or active build site;
- visible signs of cultivation, reuse, and ordinary non-combat life.

The slice succeeds when elevation reads without explanatory UI, lighting and
shadows consistently communicate height, edits repair nearby visuals without
seams, layers compose correctly, tall drops have bounded rendering cost, and the
result looks like Dark War rather than a generic tile-engine demo.

## Performance constraints

- Editor formats are compiled before shipping and add no steady-state runtime
  work.
- Common semantic layers use typed arrays and compact runtime IDs.
- Visual changes recompute dirty neighborhoods, never the entire map.
- Large height differences have constant-bounded visual cost.
- Rendering remains camera-windowed and preserves atlas batching.
- Inactive planes do not simulate.
- Tiled, Aseprite, and semantic-property parsing never happens in a render loop.

An `Int16Array` elevation layer costs 24 KiB for a 128×96 dungeon and 18 KiB for
the current 128×72 outside map.

## Validation strategy

- Pure resolver unit tests cover all required connectivity masks and elevation
  relationships.
- Tile-layer tests cover synthesized passability, opacity, and destruction.
- Asset validation runs in the normal build/test workflow.
- Fixed prototype scenes support visual inspection and later screenshot tests.
- Multiplayer tests verify that authoritative semantic edits produce identical
  client state.
- Performance checks compare a fixed camera scene before and after the new
  resolver and reject full-map work on a single-cell edit.

## Non-goals for this program

- Compatibility with old saves, worlds, or network clients.
- A general voxel engine.
- Dynamic fluid simulation.
- Simultaneous multi-plane rendering.
- WFC as foundational generation infrastructure.
- A second level editor before Tiled has been proven insufficient.
- Runtime-generated AI art.
- A grim, militarized, combat-first visual identity.
