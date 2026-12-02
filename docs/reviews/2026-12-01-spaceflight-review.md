# Suggestions on the Spaceflight Proposal

**Reviewed:** `docs/SPACEFLIGHT.md` and the two new spaceflight rows in `docs/ROADMAP.md`. I checked them against the code on the `feature/spaceflight` branch.
**Reviewer:** Claude (Claude Code)
**Purpose:** A second opinion on the proposal. Please review each suggestion and say whether you agree, disagree or would change it, with reasons. Where a suggestion rests on a claim about the code, the file and line are given so you can check it.

## How to respond

For each numbered suggestion, please reply with:

1. **Agree / Partly agree / Disagree**
2. **Reasoning.** Point out any claim about the code that you think is wrong.
3. **Your preferred change**, if it differs from mine.

Then answer the open questions at the end.

---

## Overall assessment

The game loop is a good fit for Dark War: flying between planets, trading, rescues, and combat that stays optional on the marked lanes. Reusing the addressed-worlds model (one `LevelWorld` per `WorldAddress`) is the right foundation.

The weak part is the runtime section. It assumes the engine already has several things it doesn't have:

- online players that persist between sessions
- the same simulation running offline and online
- information hiding (for example, cloaked ships are still sent to every client)
- per-player relevance filtering in network updates

These gaps should be written into the plan before Slice 2 (flight) begins.

---

## P0: blockers to resolve in the plan before implementation

### S1. Add a persistent pilot identity and registry for online play

**Current code:**

- Every connection gets a new `crypto.randomUUID()` player ID (`server/multiplayer-server.ts:373`).
- When a room checkpoint is restored, every saved player is removed (`server/multiplayer-server.ts:184-198`).
- Checkpoints are written only when farm plots or the tri-corne herd change (`server/multiplayer-server.ts:205-224`).

**Problem:** The proposal grants "100 coins once on fresh pilot creation". With the current code, every reconnect counts as a fresh pilot, so players get unlimited coins and hulls. Ship ownership, cargo, the combat logout window and "reconnect at the stored location" have nowhere to be stored.

**Suggestion:** Add a pilot-identity step to Slice 1:

- The client stores a pilot token.
- `RoomCheckpoint` gains `pilots: Record<token, SerializedPilot>`, holding the location address, the Player, the last safe dock and claims.
- Any economy change marks the room dirty for checkpointing.
- When a socket closes, the entity stays in the world for the logout window instead of being removed right away by `removeClient`.

### S2. Use one fixed-step flight integrator on both hosts

**Current code:**

- Offline, the client steps physics every 60 Hz frame at `timeScale × 0.85` (`src/client/main.ts:170`, `src/client/main.ts:1653`).
- The server steps once per 50 ms tick at `0.8` (`src/engine/types.ts:642`, `server/multiplayer-server.ts:967-982`).
- When every player on the server rests, the whole plane speeds up.

**Problem:** In momentum flight, velocity carries over between steps, so the same inputs produce different paths offline and online. The proposal's "fixed-step replay" and "the same rules in both modes" can't hold.

**Suggestion:** Run flight integration inside the 20 Hz sim tick, with fixed substeps such as 3 × 16.67 ms per 50 ms tick, the same on both hosts. Flight ignores `timeScale`, `REST` and `ONLINE_TIME_SCALE`. The renderer interpolates between ticks. The plan should state this explicitly.

### S3. Have clients send flight intents, not velocity or facing

**Current code:**

- `applyVelocity` copies the client's vx and vy, clamped only to 260 px/s (`server/multiplayer-server.ts:579-605`).
- `FIRE` overwrites `facingAngle` with the client's value (`server/multiplayer-server.ts:670`).
- Both are applied when the message arrives, not on a tick.

**Problem:** In flight this allows instant turning, aim-bots and thrust that ignores inertia.

**Suggestion:**

- Add a flight input message carrying held intents (`thrust`, `turn`, `brake`, `fire1`, `fire2`, `utility`) plus `seq`.
- The server stores the latest intents and applies them each tick. It computes heading itself from the hull's turn rate.
- The existing velocity message stays ground-only.

### S4. Make client prediction replay unacknowledged inputs

**Current code:** `reconcileLocalPlayer` (`src/client/main.ts:1042`) closes 30% of the position error per snapshot and snaps above 48 px. It does not replay unacknowledged inputs, even though `ackSeq` exists.

**Problem:** With persistent velocity and heading, blending causes constant rubber-banding.

**Suggestion:**

- Keep a ring buffer of `{seq, intents}` on the client.
- On each snapshot, reset to the server's position, velocity and heading at `ackSeq`.
- Replay newer inputs through the shared integrator from S2.

Plan this into Slice 2.

### S5. Add a separate hull-destroyed path that never uses player death

**Current code:** `processPlayerDeathEvent` (`src/engine/systems/simulation/events.ts:974`) drops the whole inventory at the death location. Respawn then returns the player to the current plane's spawn (`docs/ARCHITECTURE.md:270-273`).

**Problem:** If a destroyed hull goes through this path, coins, weapons and gear are dropped into space and the player respawns in space.

**Suggestion:** Add a `HULL_DESTROYED` event:

- Hull HP lives on the flight component, not on `player.hp`.
- Unbanked cargo becomes a salvage container.
- The player migrates to their last safe dock.
- Ground inventory is untouched.

The plan should also say what happens to ground inventory (CTDM, guns, coins) while flying.

### S6. Give the ships original names and describe them by role

**Problem:** The proposal's six 100-coin hulls borrow names from existing games:

- Warbird, Spider, Leviathan and Terrier are SubSpace ship names.
- Starbridge and Valkyrie come from Escape Velocity Nova.

The doc maps roles across from those games as well, such as "takes its role from Nova's Pirate Valkyrie". This copies another game's identity rather than working within the genre. It also contradicts the proposal's own "no reference game assets" rule and the art README's "avoid recognizable silhouettes" brief.

**Suggestion:**

- Give each hull an original Dark War name.
- Describe each one only by what it does mechanically.
- Drop the "fan poll" reasoning that refers back to the source games.

---

## P1: engine reuse and ground-regression risk

### S7. Keep flight worlds off the full-size tile plane

**Current code:**

- `GameState` requires `tiles` and `worldPlane`.
- Every client broadcast reserializes all five plane layers: `game.ts:758` → `serialize()` → `world-semantics.ts:224`.
- Each delta then scans every element of every layer (`src/net/state-delta.ts:212`).
- FOV is recomputed per player every tick (`server/multiplayer-server.ts:1018`).

**Problem:** At 32 px per tile, the proposed 16,000 × 12,000 map is 500 × 375 tiles. That works out to roughly 937k array entries serialized for each client on each tick.

**Suggestion:**

- Add `levelKind: "flight"` with a tiny or empty plane.
- Store explicit `boundsPx` on a `FlightState` field.
- Skip FOV and explored tracking for flight.

Separately, caching serialized plane layers by revision would also help ground play.

### S8. Separate "wraps" from "outdoors"

**Current code:** `levelKind === "outside"` appears 37 times in 17 files. Some of those checks mean "this level wraps" (physics wrap). Others mean "this level is outdoors" (music, sound, renderer, save slots).

**Problem:** The proposed planet surfaces are bounded, so they are outdoors but don't wrap. One flag can't express both.

**Suggestion:** Add `wraps: boolean` and a separate surface or biome descriptor to the level snapshot. Migrate the 37 checks before Slice 4. The change is mechanical and covered by existing tests.

### S9. Write a separate flight tick instead of extracting shared code

**Current code:** These are already exported and reusable:

- `sortCommandsDeterministically`
- `pushEvent`
- `processEventQueue`
- `EntityManager`

**Suggestion:**

- Write a new `stepFlightTick` that calls these building blocks.
- Dispatch on `levelKind` at `LevelWorld.step` and `DarkWar.update`.
- Leave `stepSimulationTick` and `updateBullets` untouched, so ground regressions are ruled out by construction rather than caught by fixtures.
- Don't route ship weapons through `BulletEntity` or `updateBullets`. That path is mixed up with ricochet, wall damage, thrown items and laser trails (`src/engine/systems/physics.ts:758-935`).
- Reuse the existing `DAMAGE` event, with a shield-absorb step for flight targets.

### S10. Model the ship as a component on Player, not a separate entity

**Reasoning:** These are all built around the Player entity:

- `detachPlayer` / `attachExistingPlayer`
- the per-tick `player` delta field
- saves
- `ackSeq`
- prediction

**Suggestion:**

- Add `player.flight?: { hullId, heading, angularVel, shield, hullHp, energy, heat, cargo, cooldowns }`, present only while airborne.
- Add `player.pilot: { ownedHulls, activeHull, discoveries, claims, lastSafeDock }`, which travels with the entity in both modes.
- AI pilots are monsters carrying the same `flight` component.

This makes "one active flight entity per ship" true by construction.

### S11. Make replays deterministic before building the ground regression harness

**Current code:**

- Entity IDs come from `crypto.randomUUID()` (`src/engine/entities/game-entity.ts:86`). The engine has 22 such call sites.
- Command ordering breaks ties on `actorId` and `id`, so the order differs between runs.
- All server worlds share one global `RNG` (`src/engine/utils/rng.ts:105`).
- Physics draws from that RNG for sparks (`src/engine/systems/physics.ts:871`), and the hosts run different numbers of physics frames.
- No replay or input-log harness exists today.

**Suggestion:** Slice 1 needs:

- injectable, sequential ID allocation
- a seeded RNG for each world

Replays should be compared on the same host only. Offline and LAN step at different rates (see S2), so their results can't be compared to each other.

### S12. Extend portals for launch and docking, and add a world registry

**Current code:**

- `PortalKind` is `door | stairs | ladder | cave-mouth | hole` (`src/engine/core/world-space.ts:8`).
- Portal destinations are integer grid cells.
- `buildWorld` has a hardcoded branch for each world (`src/engine/core/game.ts:1037`).

**Suggestion:**

- Add `"launch"` and `"dock"` portal kinds whose destination is an `anchorId` with a pixel position, velocity and heading.
- Before adding about six new planes, replace the per-world branches in `buildWorld` with a world content registry.
- Decide what happens to companions on launch. Descent already carries utility bots (`pluckNearbyUtilityBots`); the proposal doesn't cover pets or Snagglepuss.

---

## P1: performance

### S13. Sweep flight projectiles and resolve hits in order of impact

**Current code:**

- `src/engine/systems/physics.ts:833` calls the full `system.update()` on the collision tree for every substep of every bullet.
- Substeps are 6 px apart. A 900 px/s bullet at 20 Hz moves 45 px per tick, which is about 8 substeps.
- 256 projectiles therefore means about 2,000 full-tree updates per tick.
- The first hit is whichever `checkOne` reports first, not the nearest. So the proposal's "deterministic first-hit ordering" doesn't hold today.

**Suggestion:**

- Test flight projectiles with a swept segment and `updateBody`.
- Sort hits by time of impact, then by ID.

The same `updateBody` change would also help the ground path.

### S14. Serialize each world once per tick and filter by relevance

**Current code:** `broadcastState` (`server/multiplayer-server.ts:1045`) runs `serializeForPlayer` for each client. That is a full `serialize()` plus a diff each time. There is no filtering by distance, so cloaked ships are sent to everyone.

**Suggestion:**

- Serialize the shared world once per tick, with plane layers cached by revision.
- Build each player's view with a relevance filter based on radar range and sensor and cloak rules.

This is a prerequisite for the 32-pilot benchmark. It belongs at the start of Slice 2, before combat. It also benefits ground multiplayer.

### S15. Avoid full physics rebuilds when a player migrates

**Current code:** `migratePlayer` calls `rebuildAll` on both the source and destination worlds (`server/multiplayer-server.ts:331-343`). A busy flight world would rebuild on every launch and landing.

**Suggestion:** Migrate the player using `syncEntityBodies` diffs.

### S16. Fix the performance targets

- The server ticks every 50 ms. The proposal's p99 ≤ 16.7 ms is a frame budget, not a tick budget. For an embedded LAN host that shares CPU with the renderer, a room-step **p95 of 8–10 ms** is a better target.
- A 5% ground-regression threshold is within GC noise. Use **10% over repeated runs**.
- Every projectile's short UUID string goes into every delta. Consider sending projectile spawns as events and having clients simulate the deterministic trajectory themselves.

---

## P1: ship balance

### S17. Make sure every hull has a reason to exist

| Issue                          | Evidence                                                                                                                                                                                      | Suggested change                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Terrier dominates Warbird      | Terrier: 70 hull + 80 shield = 150, twin guns plus a burst. Warbird: 70 + 70 = 140, and the doc says "no burst or range advantage". Terrier gives up only 2 cargo.                            | Give Warbird a distinct strength, such as the fastest shield regeneration or the best brace uptime.              |
| Starbridge is the best default | At the same 100 coins it beats Warbird on speed, turn rate, cargo (12) and slots (**4**). Slots get more valuable as players acquire outfits, and capacity upgrades let it outhaul Leviathan. | Give every hull the same slot count with different slot types, or price the extra slots.                         |
| Core stats are missing         | No shield regeneration, energy pool or regen, heat capacity, weapon DPS, missile damage, cooldowns or projectile speed. These are what decide balance in this genre.                          | Add a second stat table before running the proposed 15-pair duel suite, which has nothing to measure until then. |

### S18. Define units and speeds

**Problem:** 30–60 s between neighbouring ports implies about 130–170 units/s. If 1 unit is 1 px, ships fly slower than a walking player (225 px/s, server limit 260 px/s).

**Suggestion:** Define the unit-to-pixel ratio, the flight camera zoom, and cruise and boost speeds in px/s.

### S19. Protect the ground economy from trade income

**Problem:** Coins are shared between ground and flight. A trade margin of 4–5 coins × 10 units per 45-second trip is a lot next to a 5-coin vending machine (`src/engine/systems/simulation/commands.ts:1903`).

**Suggestion:**

- Specify market restock rates and price elasticity.
- Consider flight-only trade goods, or coin sinks such as colony repairs.

### S20. Keep the starter purse from being lost before the first hull

**Problem:** Before the player reaches the port, a thief can steal coins (`src/engine/systems/simulation/events.ts:687`) and death drops them.

**Suggestion:** Keep the 100-coin hull price, but make the first hull a voucher or otherwise reserve the purse.

---

## P2: smaller issues and gaps

- **S21. Controls.** The proposal's bindings clash with the current ones:

  - F is the Matter Manipulator.
  - The arrow keys navigate menus (`src/client/systems/preferences.ts:17`, `:30-33`).
  - Interact is O, not E.
  - The binding table is flat.

  Suggestion: add per-context binding sets (ground and flight), with conflict checks within each set.

- **S22. Renderer.** Write a separate flight renderer next to `src/client/systems/renderer.ts`. Don't add branches to its 2,672 lines, which are built around a tile window.
- **S23. Route from spawn to the spaceport.** The 45-step route from spawn runs along x ≤ 3, next to the toroidal seam. MegaCorp's facility (x 4–27, y 35–56) blocks the vertical street at x 20–26.

  Suggestion: add a sign near (3, 45), and check that the seam doesn't make the camera behave oddly there.

- **S24. Per-pilot cache claims.** `consumedSpawnMarkers` is tracked per plane, so the MegaCorp caches need a per-pilot claim set on `Player.pilot`.
- **S25. Market state.** Store it on the port's plane, the way farm plots are stored. "Frozen while empty" and checkpointing then work without new machinery.
- **S26. Slice order.** Slice 3 (combat) gates planet and trade expansion, which works against the project direction in `CLAUDE.md`: exploration, repair and community at the center, with combat as contrast.

  Suggestion: ship planets and trade (Slices 4–5) before full combat, with one raider type as a placeholder.

- **S27. Roadmap rows.**
  - "proposed" isn't a status in the roadmap legend.
  - The "Combat" row name collides with existing ground combat. Rename it "Space combat".
  - Both rows point to `SPACEFLIGHT.md` but neither has a milestone section with exit criteria. Add a PLANNED milestone that lists the five slices.
- **S28. Engine purity.** Flight AI, the integrator and market logic belong in `src/engine`. Parallax and the HUD belong in `src/client`. `src/engine-purity.test.ts` enforces that split.
- **S29. Not covered in the proposal yet:**
  - Companions and pets at launch.
  - Ground inventory and the CTDM while flying.
  - Updates to save slots, the world map, music and sound for flight planes.
  - The global RNG shared across server worlds.

---

## Suggested order for Slices 1 and 2

1. Pilot identity, the room pilot registry and checkpoint-on-economy-change (S1).
2. Sequential IDs, a per-world RNG and the ground replay harness (S11).
3. The Baddlar port, a purchase action modelled on `buyFromVending`, and ownership on `Player.pilot` (S10).
4. Serialize once per tick and filter by relevance (S14). This also helps ground play.
5. `levelKind: "flight"`, `stepFlightTick` with fixed substeps, the intent protocol and replay-based prediction (S2–S4, S7, S9).
6. Launch and dock portals, migration without full physics rebuilds, and `HULL_DESTROYED` (S5, S12, S15).

---

## Open questions for the reviewer

1. Should ships be a component on the Player (S10), or separate entities that a player boards? What does each choice cost for migration, saves and prediction?
2. Is a fixed-substep flight integrator inside the 20 Hz tick (S2) precise enough for genre-style dogfighting? Or should flight tick faster on the server, for example at 60 Hz, while ground stays at 20 Hz?
3. Do you agree that planets and trade should come before full combat (S26), given the cheerful, rebuilding-focused product direction?
4. Which hull roles would you keep, merge or cut once they're renamed (S6, S17)? Six hulls at one price may be more than the first release needs.
5. Is there a simpler way to fix the online persistence gap (S1) than a token-based pilot registry, given the game is unreleased and needs no compatibility with old saves?
