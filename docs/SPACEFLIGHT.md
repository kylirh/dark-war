# Dark War spaceflight

**Status** The playable single-player and LAN release is on `main`. The
[implementation log](reviews/2026-12-02-spaceflight-implementation.md)
records what shipped and the remaining validation. The implementation
sequence and tuning proposals below record the design decisions. Each hull
costs 100 coins.

See the [latest review decisions](reviews/2026-12-02-spaceflight-reference-review-response.md),
[reference projects](reviews/2026-12-01-spaceflight-reference-projects.md),
[world architecture decision](adr/0015-ground-and-flight-worlds.md), and
[scaling plan](SPACEFLIGHT-SCALING.md).

## The first trip

Start at the usual Baddlar spawn with 100 coins. Follow the spaceport signs past
MegaCorp, walk into the terminal, and spend those coins on any of six ships.
Inspect the ship at its hangar bay, board it, and launch into Baddlar orbit.
A free delivery from the terminal gives the player a reason to fly to Jenivice.
They can take the marked shipping lane, make a detour to salvage an asteroid, or
hail a passing freighter. Approach the Jenivice beacon, brake, request landing,
and step out onto the surface. On the ground, deliver the cargo, fix a greenhouse
pump or hike toward the ice shelf, and walk back to the pad to relaunch. The same
ship carries home any cargo, discoveries, and field supplies. Repeat the loop
through Xennon, trade for a different outfit, or return to MegaCorp for coins and
buy another ship outright.

Exploring and trading should be viable indefinitely with combat optional on the
marked shipping lanes. The asteroid belt and its wrecks offer riskier shortcuts
and higher-value salvage. The system has one star, three landable worlds (Baddlar, Jenivice, and
Baddlar’s moon Xennon), and two stations. Travel is continuous. All
destinations are reachable by thrust.

## Baddlar spaceport and ownership

- Replace the existing non-enterable 14×8 building at origin `(3, 22)` in
  `outside-level.ts`. Put the south-facing door at about `(11, 29)`, across the
  east–west street from MegaCorp. The starting tile is `(12, 58)` and the facility
  stairs are `(16, 44)`. The current generated surface has a 45-step cardinal
  route from the spawn to the proposed sidewalk approach at `(11, 30)` without
  using a wrap seam. It passes through `(3, 45)`. Place a sign next to that path
  and another near the spawn. Check two-way traversal and the camera near the
  seam after stamping the new port. Keep its footprint within the old block and
  preserve the facility entrance and public streets.
- Stamp a compact **32×24 terminal** at `baddlar-spaceport/terminal`. A reversible
  door connects it to `outside/surface`. A single showroom screen lists all
  hulls with handling, cargo, special ability, and purchase state. Six numbered
  bays show the actual ships. The terminal also has a market, service bench,
  job board, and training beacon. Buying and boarding are separate actions.
- Each hull costs **100 coins**, and the starter stack is **100 coins** using
  `ItemType.COIN` and the actual inventory slot/count rules. Grant it once on
  fresh pilot creation in both game modes. Regular ground purchases still spend
  the same coins. Owned hulls come with a free basic loadout. A pilot can own one
  of each model, and only one ship can be active. Switch hulls at the Baddlar
  hangar, with a cargo overflow check and a free storage locker. A purchase
  deducts coins and registers ownership atomically. Repeated requests resolve
  against existing ownership and cannot charge twice. In LAN play, the
  durable pilot identity is established before issuing the starter stack.
- Keep ordinary MegaCorp loot. Add five deterministic, one-time 100-coin
  salvage caches across the early facility floors so collecting all six hulls
  is feasible through MegaCorp alone. Put the first on a reachable floor-one
  route. Use per-pilot claim tracking in shared rooms so another player cannot
  exhaust the route. Key each claim by a stable cache ID on the pilot. Award
  the coins and save the claim together. A full inventory leaves the claim
  available for retry.
- Keep the first walking route safe from ambushes and post a repeatable town
  delivery job that pays in ground coins. This gives pilots who spend or lose
  the starting stack a recovery route alongside MegaCorp salvage. Respawn
  never grants another starter stack. The landing-practice circuit and first
  space courier contract require no additional payment.

## Six ships, each with guns and missiles

The terminal lists **Retrowflex, Vezrik, Dromvok, Tarkoz, Avarren, and
Vyssaro**. The
[fleet redraw](../assets-src/references/spaceflight/fleet-redraw.png) reads left
to right, top to bottom in table order. The showroom card shows each ship's
role and practical weakness.

| Ship       | Bullets and missiles                                                                                             | Signature ability and counterplay                                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retrowflex | A forgiving single pulse cannon and a standard tracking missile.                                                 | **Shield brace.** Absorbs more frontal damage and favors sustained engagements with efficient cannon fire and fast out-of-brace shield recovery. Bracing slows turning and pauses recharge. Flanking or waiting out the brace creates an opening.                                   |
| Vezrik     | Low-output burst bullets and a light tracking missile.                                                           | **Cloak.** Conceals the ship from distant radar and breaks new lock attempts. It drains shared energy, and firing, taking damage or docking reveals the ship. Close sensors can still find it. Small cargo hold and low hull protection make missed escapes costly.                 |
| Dromvok    | Slow, hard-hitting cannon bullets and a heavy tracking missile.                                                  | **Ordnance bay.** Switch between a visible, arming mine and a slow plasma bomb on a shared utility cooldown. Both can be avoided in open space. The heavy hull turns, brakes, and accelerates slowly.                                                                               |
| Tarkoz     | Twin parallel bullets and a single standard missile. Lining up both hardpoints rewards attacks on broad targets. | **Linked burst.** Briefly raises the twin-gun firing rate, building heat quickly and leaving a recovery window. The wide hull and weak reverse thrust punish close pursuit.                                                                                                         |
| Avarren    | Precise single bullets and a medium tracking missile.                                                            | **Vector brake.** Rapidly sheds lateral drift at an energy cost and temporarily limits forward thrust. Flexible outfit capacity supports specialist builds within a shared power budget. Light armor and average default damage give opponents a clear edge in a straight exchange. |
| Vyssaro    | A quick bullet volley and a fast, less agile tracking missile.                                                   | **Afterburner.** Reaches the highest straight-line speed in short bursts. Boost and gunfire compete for heat headroom. Wide turns, long stops and modest shields make repeated head-on passes risky.                                                                                |

Every hull has a brake, target scanner, basic scoop, cargo hold, and equal
docking rights. All six cost 100 coins and include a usable baseline loadout.
Every hull can complete the tutorial, land on every world, and win a basic
skirmish. Slots control outfit compatibility. Active outfits also draw on a
shared power and fitted-mass allowance. Avarren's extra slots favor flexibility
within that allowance. Cargo upgrades respect a hull-specific hard cap, so
Dromvok retains a freight niche even when other ships are fully outfitted.

These are prototype inputs. Normalize speed, thrust and turn to the Retrowflex,
and keep shield and hull totals separate so a short shield brace does not also
maximize attrition. Test handling before locking in stat curves.

| Ship       | Top speed | Thrust | Turn | Shield / hull | Cargo units | Outfit slots |
| ---------- | --------: | -----: | ---: | ------------: | ----------: | -----------: |
| Retrowflex |      1.00 |   1.00 | 1.00 |       70 / 70 |          10 |            2 |
| Vezrik     |      1.10 |   1.08 | 1.20 |       45 / 50 |           6 |            2 |
| Dromvok    |      0.76 |   0.69 | 0.72 |      85 / 100 |          18 |            2 |
| Tarkoz     |      0.93 |   0.89 | 0.94 |       70 / 80 |           8 |            2 |
| Avarren    |      1.05 |   1.02 | 1.28 |       55 / 60 |          12 |            4 |
| Vyssaro    |      1.15 |   1.18 | 0.82 |       55 / 65 |           7 |            3 |

Vyssaro can briefly boost beyond its normal speed cap. Limit boost duration and
frequency through energy use and heat buildup. Add shared data definitions for
shield recharge rate and delay, capacitor capacity and regeneration, heat
capacity and dissipation, bullet damage, cadence, spread and speed, and missile
damage, speed, turn limit, lock time and cooldown. Record sustained bullet DPS
with heat and energy applied. Measure these for Retrowflex and the raider in
the combat proof. Fill the other hull rows before running the 15-pair suite.

## The Baddlar system

| Destination       | From space                                                                                                                                                                      | Walkable site and reason to visit                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Baddlar**       | Teal oceans, clouds, green valleys, scorched urban belts and ash plumes. The established surface represents one part of the planet.                                             | Land at the original city terminal. The shipyard, rebuilding depot, and MegaCorp connect the two sides of the game.                                                                                                                                                                                                                                                                               |
| **Jenivice**      | Nearly tidally locked. An amber desert faces the star for most of its slow cycle, with lavender ice on the cold side. A green jungle ring follows the long-lived twilight belt. | **64×48** bounded surface. A central jungle spaceport with a greenhouse and trade stall. West trail over ochre shelves to a solar relay. East trail along a meltwater channel, a repairable bridge, and blue ice to a weather beacon. Bring a Baddlar filter kit to restore the greenhouse pump. Later, use parts from Xennon to upgrade it. All trails lead back to an always-usable launch pad. |
| **Xennon**        | Baddlar’s small, metal-rich moon. Gray-violet regolith, overlapping craters and hard shadows surround the mining outpost.                                                       | **56×44** bounded surface. Land on a tiny automated apron with a sealed airlock and basic market. Walk crater rims past an old mining tram to a signal relay and a salvage pocket. Use an automatically issued, unlimited surface suit. The sealed port and landing equipment are the only warm accents.                                                                                          |
| **Lantern Relay** | Repair station on the safe Baddlar–Jenivice route.                                                                                                                              | Compact dock concourse with rescue berths, transponders, entry outfitting, and escort jobs.                                                                                                                                                                                                                                                                                                       |
| **Switchyard**    | Salvage station on the edge of Xennon's debris belt.                                                                                                                            | Compact dock concourse with ore buyers, mining gear, and a co-op salvage contract.                                                                                                                                                                                                                                                                                                                |

The [world concept board](../assets-src/references/spaceflight/world-concepts.png)
shows the three landable bodies and initial spaceport studies. The flight
chart connects these route anchors.

```mermaid
flowchart LR
    B[Baddlar] <--> L[Lantern Relay]
    L <--> J[Jenivice]
    B <--> X[Xennon]
    X <--> S[Switchyard]
    J -. Belt shortcut .- S
```

| Ground layout | First route                                                         | Alternate route                                                                                       |
| ------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Jenivice      | Pad → terminal → greenhouse → solar relay → canopy trail → pad      | Greenhouse → meltwater channel → repairable bridge → weather beacon → pad via the raised return trail |
| Xennon        | Pad → airlock → inner crater rim → mining tram → signal relay → pad | Airlock → outer rim switchbacks → salvage pocket → tram through a repairable shortcut                 |

Land at a visible approach marker outside each world's disk. The player selects
the beacon, slows to the posted approach speed, and uses the same contextual
interaction as docking. The prompt explains whether distance, speed, or an
obstruction is blocking landing. A brief approach animation leads to the port
on foot.
Launching from that port puts the same ship at a clear outbound marker with
modest outward velocity and a short protected corridor.

Prototype one bounded **16,000×12,000-unit** flight map. Use a fixed chart
with Xennon close to Baddlar and a three-zone Jenivice disk oriented toward
the star. Reference points for the first travel timing pass, measured in
flight world units:

| Marker                 |      X |     Y |
| ---------------------- | -----: | ----: |
| Star                   |  7,800 | 1,200 |
| Baddlar approach       |  3,600 | 7,400 |
| Xennon approach        |  5,100 | 8,100 |
| Switchyard approach    |  6,400 | 7,900 |
| Lantern Relay approach |  7,400 | 5,700 |
| Jenivice approach      | 11,400 | 4,000 |

Start at 160–220 world units per second for supported cruise fits. The long
Baddlar–Jenivice run spans about 8,500 units, or roughly 39–53 seconds at
cruise before acceleration and docking. Xennon is a short side trip. At the
initial camera scale of one logical pixel per flight unit, evaluate actual
screen motion and stopping distance. Report cruise and boost speed, turn
rate, and braking distance from each hull's tested configuration. An outer
beacon line marks the return boundary. Port exclusion zones, belt edges,
traffic, and distress beacons make the routes readable.

## Flight, combat, and discovery

- **Flight.** Rotate left/right and thrust forward/reverse using rebindable
  flight actions. Use arrows for rotation and thrust by default. Map Space to
  primary fire, F to secondary fire, Shift to brake, and reuse Interact for
  launch and landing (O by default). Maintain separate ground, flight, and
  modal binding contexts. Check conflicts only where contexts overlap, clear
  held actions on a context switch, and show the active bindings in training.
  Momentum persists on release. Provide speed caps, assisted retro-brake,
  optional hold-to-thrust, and safe-lane cruise that disengages on damage,
  input override, or entering an approach zone. The HUD shows heading and
  velocity direction when they differ.
- **Bullets.** Spawn the bullet at the authoritative simulation hardpoint.
  Draw the muzzle flash at the interpolated presentation socket. Both use
  the same hull metadata. Bullets inherit a tuned portion of shooter velocity and use
  swept collision, finite lifetime and deterministic first-hit ordering.
  The cockpit shows cooldown, energy and heat. Hold primary to repeat at
  the weapon's cadence.
- **Missiles.** Secondary fire launches from a separate hardpoint. Start with
  a short lock on a selected, visible contact within the launcher cone.
  Missiles turn at a capped rate, can be outmaneuvered or blocked by rocks,
  and coast briefly after losing a lock before expiring. A shot spends one
  round only on a validated launch. Give each stock hull an initial six
  rounds and free replenishment to that basic allotment at ports. Limit
  guided damage with lock time, launch cooldown and warning cues. Reserve
  the utility slot for the hull's signature ability. Keep mine and bomb
  arming, splash and team rules consistent with the shared damage pipeline.
- **Enemy pilots.** Prove combat with one raider that closes and strafes.
  Add a sentry drone that guards a beacon and warns before firing, and a
  missile skirmisher that holds range and retreats when pressured, in the
  full roster. Use the same flight intents,
  equipment definitions, cooldowns, sensors, damage, and collision as for
  players. Decisions follow patrol, warn, engage, evade, and disengage states.
  Aim using bounded turn rates and estimated target velocity. Budget decisions
  at staggered intervals while steering and projectiles advance every tick.
  Raiders cannot see cloaked contacts outside detection rules, fire through
  an asteroid, or pursue into a port's protective envelope.
- **Brief skirmishes.** Seed encounters near salvage sites or triggered distress
  calls. Start most fights with 1–3 hostiles and aim for 20–60 seconds from
  first contact to victory or a clean escape. Telegraph the threat before it
  closes. End the encounter on withdrawal, surrender, defeat or player escape,
  and offer a brief recovery window before spawning another contact. Rewards
  come from protecting traffic, recovering cargo or salvaging wrecks, with
  co-op credit granted once. Leave marked lanes, approaches and new-pilot
  space free of surprise encounters. The training beacon provides repeatable
  fights without persistent losses.
- **Warning before NPC harm.** On first hostile contact, start a per-pilot,
  per-threat warning window (prototype 0.8 seconds). Show a radar marker
  or directional cue, a visible windup where applicable, and a distinct
  sound. Queue the offline presentation cue, or admit it to that LAN
  recipient's outbound stream, before starting the response window. The server blocks hostile NPC damage during
  this window, including shots already in flight when a pilot arrives.
  Treat missile lock or imminent fire as a separate readable cue. Re-arm
  the warning for a newly revealed threat or new engagement. Existing
  engagements keep their warning state through ordinary interest-tier
  changes. Test this with offscreen threats, cloak, and overlapping arrivals.
  Navigation hazards retain their own visible collision cues.

- **Asteroids and salvage.** Use visible collision shapes, impact damage that
  scales with closing speed, and deflection on shallow hits. Larger rocks break
  into a bounded number of hazardous fragments that release recoverable ore.
  A scanner reveals deposits, a basic scoop works at low relative speed, and an
  optional mining outfit improves yield. Stable seeded fields replenish on
  simulation timers away from pilots and never in protected approaches.
- **Navigation and radar.** Include target cycling, bearings and distance,
  radar, a system chart, dock status, and an off-screen target arrow. Show the
  target's relative speed while landing. Traffic and station hails convey local
  conditions. A short lights-and-buoys practice run teaches brake, radar, dock,
  and emergency tow, with a skip option.
- **Risk and rescue.** A destroyed hull triggers a rescue to the last safe port
  (Baddlar as fallback) and a free basic replacement for the same hull license.
  A hull loss leaves ground HP, inventory, coins, pilot progress, and owned
  outfits intact. Move unbanked cargo to one recoverable wreck with a
  simulation-time expiry. Contracts can be abandoned or
  accepted again if their freight is lost. Docked hulls and protected lanes
  prevent a recovery spiral. A voluntary emergency tow moves the pilot to a safe
  port with a delay and preserves cargo. An active engagement blocks voluntary
  tow until sustained escape or defeat. Space cruise and flight never require
  consumable fuel.
- **Multiplayer play.** Shared encounters, escort work, rescue beacons,
  protected docking, and a practice-zone challenge bring pilots together.
  PvE is the default. PvP requires a clearly marked practice zone and
  explicit opt-in, with no persistent cargo stakes in that zone. Assign mission
  contributions independently of who lands a final hit. Provide text and icon
  flight feedback with rebindable controls, reduced parallax, and a reduced-flash
  option.

## Trading and ground progression

Commodity cargo uses its own hold and trades for the same coins as ground
items. Post local buy and sell prices and keep an ordinary local spread.
Each pilot has a favorable-sale allowance per port and commodity. Start
with four premium units per pilot, refilling one per 60 occupied port
simulation seconds while that pilot is eligible to trade there. Empty
ports stay frozen. Favorable demand is individual, so a friend's trade
does not consume it. Show remaining allowance and both price tiers.
Additional units sell for the posted base price. Use settlement repairs
to activate authored price bands.

Validate a trade against the pilot's authorized location, funds, cargo
space, allowance, and displayed total. Refresh the price prompt if a
settlement event or that pilot's own order changes the total. Apply all
changes to the pilot's coins, hold and allowance as one simulation action.
Use the existing room revision for persistence.

Prototype purchase time and coins per minute for MegaCorp, courier jobs,
and optimized trade in solo and shared rooms. Group trade can aggregate
the same earnings each participant could earn individually. Tune premiums,
allowance refill and optional expenses using per-pilot and group coin
generation. Consider account-wide limits only if playtests show an economy
problem that rate and price tuning leaves unresolved.

| Commodity       | Example buy → premium sell | Why it matters                        |
| --------------- | -------------------------- | ------------------------------------- |
| Filter kits     | Baddlar 4 → Jenivice 8     | Surface rebuilding parts              |
| Jungle cultures | Jenivice 5 → Baddlar 10    | Greenhouse and park workshop supplies |
| Lunar ceramics  | Xennon 6 → Baddlar 11      | Terminal repairs and outfitting       |
| Machine seals   | Baddlar 4 → Xennon 9       | Airlock maintenance and tram repair   |

Prototype a 20-coin first delivery and repeatable freight, passenger, escort,
salvage, and survey contracts. Stage the first Jenivice repair with supplies
from Baddlar so the route is complete before Xennon ships. Keep at least one
posted job that needs no cargo purchase or combat. Mission cargo gets a reserved hold allocation, clear
destination and failure state, and a payout issued once. Stations offer basic
free repairs and paid capacity upgrades, heat sinks, mining scoops, scanners,
and shield or handling modifications with real slot tradeoffs. Ground quests
can change station services or local prices and supply recipes for the Park
Workshop. Use one-time discovery deals and salvage claims where rewards count
toward ground progression.

After those loops earn their place, consider a comms-driven rescue and
boarding mission for a disabled ship, a hirable escort that follows across the
system, and a station bulletin that evolves with colony repairs. Each would add
something to the existing routes without expanding the map.

## Runtime and content boundaries

### World kinds and ground reuse

Use the current world-address routing for every location. Keep
`outside/surface` and MegaCorp's depth mapping. Register
`baddlar-spaceport/terminal`, `jenivice/surface`, `xennon/surface`,
`lantern-relay/concourse`, and `switchyard/concourse` as ground worlds.
Add `system/flight` as a sibling `FlightWorld` with `FlightState`,
its own serializer and delta payload. The host uses a tagged world handle.
Ground handling keeps `Game` and `Physics`. The proposed boundary is recorded in
[ADR 0015](adr/0015-ground-and-flight-worlds.md).

- **Ground** owns the layered `WorldPlane`, tile queries, FOV, explored
  cells, pathfinding, ground physics, and current time scaling. Make
  bounded/wrapped topology explicit and independent of outdoor/indoor
  presentation, biome and Baddlar-specific spawning. Resolve each
  `levelKind === "outside"` caller by purpose as bounded surfaces arrive.
- **Flight** owns continuous bounds, authored anchors, dynamic entities,
  sensor state, and a persisted world-local gameplay RNG and entity ID
  sequence. Give cosmetics their own random stream. The runtime,
  checkpoint and network representations use an explicit ground/flight
  discriminator. Only the ground variant contains tile data, FOV and
  explored cells. Pilot chart discoveries persist separately.
- **Shared engine.** Dispatch to an explicit ground or flight step from
  the existing host update paths. Start with existing ground tick,
  physics and damage consequences intact. Reuse `EntityManager` and its
  lifecycle diffs, deterministic command ordering, pure geometry,
  and the damage intent shape where contracts agree. If both world kinds
  need the queue mechanics, extract the mechanics around typed handlers.
  The existing ground event handlers expect ground `GameState`.
  Keep ground ricochet, tile impact and item throws in their current path.
  Give ship bullets, missiles, mines and plasma a common flight lifecycle
  with configurable guidance, arming, hit masks and blast behavior.
  Share movement and targeting rules between player and NPC ships.
- **Integration points.** Start from
  [Game and world loading](../src/engine/core/game.ts),
  [world addresses and portals](../src/engine/core/world-space.ts),
  [the ground physics and projectile path](../src/engine/systems/physics.ts),
  [client host dispatch](../src/client/main.ts), and
  [LAN host dispatch](../server/multiplayer-server.ts). Use a small
  address-to-builder table as locations accumulate. Reuse snapshot/delta,
  atlas and renderer infrastructure where it serves both modes. Keep
  pure simulation in `src/engine` and platform I/O, networking hosts,
  Pixi, audio, and HUD at their existing boundaries.

### Pilot identity and ownership

The active ground Player and flight Ship are mutually exclusive. The
pilot record binds identity and a world address to the controlled actor.
Runtime ownership moves at transfer commit. A durable checkpoint captures
the current owner as data for restoration.

| Mutable state                                                                 | Walking                                             | Flying                                            | Disconnected or suspended                                                                  |
| ----------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Ground HP, inventory and coins                                                | Live Player, including while aboard a station       | Parked ground snapshot in the pilot record        | Parked ground snapshot after detaching the Player                                          |
| Active hull HP, shield, ammo, heat, capacitor, cooldowns and cargo            | Docked hull record                                  | Live Ship                                         | Live Ship during the combat logout window, then suspended hull snapshot                    |
| Pose and collision membership                                                 | Live Player in the ground world                     | Live Ship in the flight world                     | No collider after suspension. Persist the saved location and flight pose where applicable. |
| Other hulls, licenses, fittings, chart discoveries, claims and contract state | Pilot and owned-hull records                        | Pilot and owned-hull records                      | Pilot and owned-hull records                                                               |
| Control and location binding                                                  | Pilot record points at the ground actor and address | Pilot record points at the ship actor and address | Pilot record points at a parked or suspended resume location                               |

A ship reads a derived fit while flying. The owned-hull record owns the
fittings. Use one fit calculation for upgrades and for any cargo or license
changes that affect effective stats. Job reservations are contract metadata; actual mission freight
lives in the same authoritative hold as other cargo. Once an actor is live,
clear the detached copy of its mutable fields. On transfer, rescue, and
restore, assert one runtime owner per field, one controlled actor for an
attached pilot, and one collider in the destination world. A suspended
pilot has zero controlled actors and colliders.

### Saves, transactions, and resume

**Offline.** Retain the existing desktop and browser save-slot entry
points. The versioned slot holds one implicit pilot with no resume
credential. Store the mode, controlled actor or dock reference, hull
ownership, and visited world snapshots. Once flight has been visited,
retain its step tick, actors, projectiles, gameplay RNG and ID cursor
when saving from either mode.
The stored live actor state supplies any fields it owns in the table.
Allow mid-flight saves at a completed step. Defer a save requested during
a transfer until it commits or fails. Persist gameplay timers and input-free
world state. Load with held controls, presentation history, and UI context
reset. Restore the world kind and actor before drawing the HUD.

**LAN identity.** Use one stable pilot ID and one opaque resume credential
per server and canonical room ID. Generate and store the credential before
the first join in desktop preferences or in the browser's origin storage,
keyed by normalized endpoint and room. Commit a server-side verifier and
starter grant together. Retain the named room and save directory across
restarts. A retried first join uses the same credential and existing pilot
record. Allow one active connection per pilot. Provide
explicit forget/new-pilot actions. Lost-credential recovery is a trusted
host operation if added later. Arcade is outside the LAN rollout. Public
browser play requires a reachable TLS endpoint and a working `wss:` join
flow.

**LAN storage.** Start with one complete, versioned room snapshot per
checkpoint. Capture every known ground and flight world, all attached
and suspended pilots, credential verifiers, claims, allowances, and shared
settlement flags at the same completed room boundary. Persist it through
the existing versioned file pattern. Capture stable state on the host and
move JSON encoding and temporary-file replacement to a single ordered
worker. Keep one write in flight and coalesce the next newer capture.
Measure capture time and writer lag separately.

- Keep the natural unique keys for first pilot creation, hull ownership,
  cache claims and contract completion. Sequenced requests suppress
  repeats within a live connection. After reconnect, reload the
  authoritative keyframe and transaction state before accepting a new
  one-shot action. Pending orders from the previous connection expire.
- Save periodically and on clean exit. Request an early coalesced snapshot
  for a starter grant, purchase, cache claim or completed payout (target
  capture within one second in normal load). An immediate UI result can
  say that a change is pending save. Confirm it as saved only after the
  writer reports a revision containing it. On write failure keep the prior
  complete checkpoint and report the pending or failed save.
- After a process crash, restore the newest complete revision and roll
  back newer in-memory changes together. A purchase and the ground pickup
  that funded it share the same snapshot, as do a ship loss and its wreck.
  Reconnecting clients rebuild from that revision. This accepts rollback
  since the last successful checkpoint. The single-host design uses
  coherent snapshots and session sequencing; durable operation records
  are a later requirement for operations that cross independent commits.
- On disconnect, clear controls. Preserve an actively engaged ship for a
  short simulation-time logout window (prototype 15 seconds). Keep that
  world active for the window if the last client leaves. Then suspend the
  ship and capture its last canonical pose in the next revision. Resume
  reattaches an exposed ship or restores a suspended ship once. A saved
  hull loss resumes at the rescue berth.

### Launch, landing, and rescue

Use typed transfer endpoints. A ground endpoint names a portal and safe
grid cell. A flight endpoint names an anchor with position, initial velocity
and heading. Keep existing walking portals and hole-fall behavior. Each
launch or landing resolves and reserves a clear destination before removing
the source actor. A commit updates the actor, control mode, location and
docking state at the same simulation boundary. A blocked destination leaves
the source usable and releases the reservation. Source removal and
destination insertion use entity lifecycle diffs. Full collider rebuilds
remain appropriate for world hydration. Save only completed transfer states.
A restart yields the last complete saved state, with exactly one active
actor and no duplicate ship or cargo.

On transfer, advance a per-session transfer epoch and clear held controls,
prediction history, sensor, audio and camera state. Force a destination
keyframe and discard older inputs and snapshots for that pilot. Ground
inventory travels with the pilot, with ground item use and CTDM available on
foot. Pets and companions wait at their safe departure habitat or home. A
dock or habitat prompt shows where to reunite with them.

Handle hull destruction separately from ground death. Resolve hull damage
and create the cargo wreck once. Then redirect to the last safe dock or
Baddlar. If the berth is blocked, use another safe cell at that port. The
existing hull license provides the replacement. Keep the pilot's ground HP
and inventory out of the hull damage and wreck handlers. Save slot labels,
thumbnails, HUD, music and sound reflect the restored mode and destination.

### Flight time and network authority

- Use one pure `stepFlight` in both hosts. Movement, weapon clocks,
  guidance, and swept collision advance at **60 Hz**. The LAN host initially
  runs three flight steps per **50 ms** room interval and publishes at
  **20 Hz**. Offline samples intent at every 1/60 s step. Cap client
  catch-up at eight steps per display frame and discard excess accumulated
  time after a stall. Consume a queued one-shot once on the first eligible
  step at or after sampling. Held controls advance on every simulated step.
  Keep the existing ground cadence.
- In LAN play, sample local intent per predicted step and batch it for
  transmission, normally three samples per send. Each sample targets an
  authoritative step and carries a transfer epoch. The server controls
  the input lead, accepted future window and number of steps. Hold the
  last continuous axes briefly across a missing sample, then neutralize
  them. Drop stale samples and sequence one-shots separately. The server
  integrates intents and derives heading, pose and hit outcomes. Client
  poses serve presentation only. This keeps cross-engine floating-point
  variation and client lag out of input admission.
- The welcome and keyframe carry world kind, address, controlled actor,
  and epoch. Snapshots carry the completed flight step, last applied
  input sequence and baseline sequence. Restore the local pose to the
  authoritative step and replay pending motion. Smooth the visual correction
  and allow cross-browser numerical tolerances for presentation. Headings
  are continuous in simulation. Pack remote presentation headings and
  velocities across a defined error budget. Preserve authoritative local
  state with enough precision for recovery. Evaluate visual sprite-frame
  selection independently.
- Use one rebuilt **uniform cell grid** for spatial queries in flight.
  Index moving bodies across their swept bounds every step and reuse the
  settled grid for radar, AI, and recipient relevance. Query swept bounds
  for projectile candidates, deduplicate multi-cell entries, then choose
  the earliest valid relative-motion impact and break ties by stable ID.
  Cell size follows measured hull, asteroid and contact ranges. Keep
  ground collision on its current library. Final hits and damage resolve
  on the server. WAN PvP rewind is future work.
- Use WebSocket ordering and a recipient's **last successfully queued**
  state as the delta baseline. Skipping an update leaves its baseline
  unchanged. Send keyframes on join, transfer, reconnect, and explicit
  baseline recovery. Keep the client sequence check for decode or local
  reset failures. Flight needs no per-frame snapshot acknowledgements
  or redundant input history on this transport.
- Give flight's high-rate snapshots a small versioned binary codec with
  bounds-checked lengths, field masks, and fixed-width or bounded records.
  Preserve the existing JSON framing for room control, transactions,
  chat and ground state. Measure bytes and codec time in Slice 2b.
  Include decoder round trips, wire bounds, and worst-case quantization
  errors in tests. Keep compact encodings within the display error
  budget and ground clients on the existing contract.
- Ship straight-flight bullets as scoped spawn events carrying ID,
  originating step, position, velocity and lifetime. Clients draw against
  the flight clock. The host owns all contact and hit decisions and
  delivers relevant removal or impact events for early termination.
  Seed active visible bullets in keyframes and when they enter a
  recipient's interest area, including bullets already in flight on
  join. Keep guided missiles and armed mines in authoritative snapshots.
- Build each pilot's authorized view from shared current state. Give
  nearby actors full updates and eligible distant sensor contacts lower
  cadence or detail. Set distances from Dark War's camera and radar.
  Use hysteresis for range transitions and immediate removal for cloak
  and world changes, including position-revealing effects and audio.
  Keep ownership and inventory private. Under WebSocket backpressure
  (`bufferedAmount`), pace distant fields first, holding them at their
  last queued state. Coalesce or defer replaceable frames before queuing.
  Preserve births, removals, warps, warnings, and transaction results.
  If a recipient remains stalled, bound pending data and use a
  reconnect/keyframe path. Keep reliable actions separate from lossy
  display cadence even though both use the ordered socket.

### View and asset pipeline

Use a dedicated Pixi flight view alongside the ground tile renderer. Share
interpolation, pools, atlas assets and audio cue infrastructure where both
views use the same behavior.

- **Presentation.** Render a deep navy background with a subtle nebula moving
  at 0.10× camera translation, two seeded star layers at 0.25× and 0.55×, and
  world objects at 1×. Tile and wrap decorative layers independently of the
  authoritative map. Cull off-screen sprites, use nearest-neighbor sampling,
  and anchor the unrotated camera to the local ship with slight velocity
  look-ahead. Reduced motion keeps the same map, radar and navigation cues.
- **Production art and animation.** Author the six hulls in Aseprite at
  32–48 native pixels, with consistent center pivots and explicit bullet,
  missile and engine sockets. Compare 32 pre-rendered headings to a nearest-
  neighbor rotated base under slow turns, fast pursuit, and camera motion.
  Interpolate continuous heading by shortest angle and keep rendered heading
  selection independent of physics. Use short exhaust loops, a brake-thruster
  burst, and optional bank/flare overlays keyed to angular velocity. Ship
  motion follows the velocity vector even during a turn. Add a distinct launch
  flash, readable missile trail, shield ripple, cloak shimmer, engine sputter
  and a short debris burst. Prioritize silhouette, muzzle and threat cues over
  decorative particles, with a reduced-flash setting. Reuse the atlas compiler,
  runtime audio cues, sprite pools, batching and visible-window culling. The
  [art notes](../assets-src/references/spaceflight/README.md) carry provenance.
- **Planet art.** Author planetary disks and chart icons with atmosphere,
  shadow and optional cloud layers. Build walkable surfaces and interiors as
  semantic Tiled prefabs on the 32-pixel grid. Include the jungle transitions,
  desert cliffs, ice shelves, lunar regolith, crater rims, port and airlock
  kit, station exteriors, three asteroid sizes and salvage icons. Validate
  tile seams, pivots and semantic IDs during asset compilation.

## Implementation sequence

The [implementation log](reviews/2026-12-02-spaceflight-implementation.md)
records commits, review dispositions, and measured results from the feature worktree.

Retrowflex is the first playable ship. The complete feature includes all six
100-coin hulls. Keep the ground game playable at every exit.

| Slice                           | Deliverable                                                                                                                                                                      | Playable exit                                                                                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Flight feel                  | Development launch into a small Retrowflex practice arena. Use the proposed flight step, inertial controls, brake, camera, and first parallax pass.                              | A player can launch, turn, stop at a beacon, dodge a rock, and return to the ground sandbox. Record control, camera and motion feedback before investing in purchase or save flows.       |
| 1. Hangar and pilot persistence | Add the signed Baddlar route, terminal, pilot identity, 100 starter coins, Retrowflex purchase, and one-revision LAN storage. Measure 8 and 16 players in a shared ground world. | Buy once. Offline save/load and LAN restart/reconnect restore intact ownership and coin balance. Record the ground replication baseline and the room writer's capture and commit latency. |
| 2a. Offline flight              | Connect the proven handling to the real port and flight world. Add typed transfers, a training route, and save slots for both modes.                                             | Take off, complete the course, save in flight, reload, land, and re-enter the same world from a ground save.                                                                              |
| 2b. LAN flight                  | Add authoritative intents, replay, binary flight frames, last-queued baselines, visibility tiers, and transfer epochs.                                                           | Two pilots can occupy different worlds and reconnect to the right actors. Applied input traces match between hosts. A slow recipient recovers without stalling others.                    |
| 3. Space combat proof           | Add Retrowflex weapons and brace, one raider, threat warning, projectile events, hull rescue, and flight workloads for the headless load client.                                 | Fight, retreat, or get rescued. Players get a chance to respond before an NPC can hurt them. The mixed ground/flight benchmark runs.                                                      |
| 4. Jenivice trade and repair    | Add the Baddlar–Jenivice courier route, bounded surface and port, individual premium allowances, and greenhouse repair.                                                          | A peaceful run earns a payout and completes a repair. One player's trade leaves a partner's premium allowance intact. Cargo and allowance restore together.                               |
| 5. Full system and fleet        | Add Xennon and both stations, the other five hulls, outfitting, mining, traffic, expanded hostile pilots, co-op and opt-in PvP practice, production art and accessibility.       | Every hull can trade and finish a skirmish. Two pilots can share a job, land apart, and reconnect. Balance, port traversal and load gates pass.                                           |

Start the headless ground baseline driver in Slice 1. Extend it in Slice 3
using the same protocol codecs and `MultiplayerClient` behavior, injecting a
Node WebSocket transport where needed. Drive movement, fire, buying, landing,
and reconnect. Keep a separate eight-client LAN/browser and Electron playtest
for actual input, rendering, and embedded hosting. Later worker and public
server milestones live in the [scaling plan](SPACEFLIGHT-SCALING.md).

### Verification and balance gates

- **Ground regressions.** Record controlled seed/ID scenarios for movement,
  CTDM, fire and ricochet, AI order, inventory, portal transitions, FOV and
  save/load. Compare each host with its own baseline through the usual
  offline and LAN entry points. Compare canonical gameplay outcomes and
  event order apart from presentation-only effects. Keep existing Vitest
  and engine import-boundary tests passing. Reserve wider ground ID/RNG
  refactors for shared behavior that requires them.
- **Identity, ownership and transfers.** Verify a repeated or interrupted
  join receives one starter grant, replayed purchases and claims apply once,
  clean restart restores the same pilot, and a second socket cannot control
  the same ship. For launch, land, and rescue test blocked destinations,
  simultaneous arrivals, disconnect during transfer, and restoring the
  checkpoint before and after a transfer. Verify source/destination collider
  membership and one active actor, hull and cargo allocation after each test.
  Crash before a new room revision, after atomic replacement but before
  client confirmation, and during a clean shutdown flush. Verify that
  funds, consumed pickups, paid claims, cargo and ownership restore from
  one revision. Failed writes must leave the previous snapshot usable.
- **Flight and combat.** Run the same seeded and admitted input schedule
  through the offline host and LAN host in the same test runtime, including
  their dispatch and serialization boundaries. Compare canonical ship poses,
  HP, hit events, RNG and ID state after each applied step. Use tolerances
  for real cross-browser client prediction and wire presentation. Test jitter and lost or late
  batches separately and assert acknowledgement, fallback, reconciliation
  and stale-epoch rejection. Test tunneling and
  moving targets, first-hit ties, owner/team filters, rotated hardpoints,
  lock loss, cooldown and ammo, mine arming, blast damage, splitting rocks,
  and restore in combat. AI must respect cover, detection and disengagement.
  Verify unauthorized views omit cloaked positions and revealing effects
  and expire previously visible contacts. Exercise warning admission before
  NPC damage, bullet bootstrap on interest entry, and the logout window when
  the disconnected pilot is the last client. Stall a WebSocket recipient and
  verify skipped frames leave its queued baseline unchanged until keyframe
  recovery or the next valid delta.
- **Balance.** Enter the complete weapon and ability stats before testing
  the six-hull roster. Smoke-test all 15 hull pairs with scripted kite,
  brawl and escape-to-dock policies, mirrored sides and seeded vectors
  across open space, debris and escort scenarios. Record win and escape
  rate, disable time, hit rate, energy downtime and freight delivery time.
  Have human pilots swap hulls and starting sides in the same scenarios.
  Include stock and fitted builds, and record whether they can explain
  each ship's strength and the opponent's counterplay. Treat a
  sustained aggregate matched-stock duel win rate above 60% as a review
  trigger. Require a favorable situation and counterplay for every hull.
  Compare stock and optimized fits, and check for a hull that dominates
  combat, travel and freight across the same scenarios.
- **Ground sites and economy.** Verify connected walking routes, stable
  port and cache marker IDs, bounded edges, Baddlar seam behavior and
  usable return paths. Test full holds, independent allowances, stale
  displayed totals, frozen port clocks, duplicate rewards and per-pilot
  claims. Verify
  loss recovery after spending the starting purse. Bring a no-combat
  courier run from Baddlar through Jenivice repair and back in Slice 4.
- **Performance.** In Slice 1 measure one active ground world at 8 and 16
  recipients and attribute tick cost to simulation, snapshots, encoding,
  transport and saves. Then use a repeatable five-minute workload with 32 scripted
  pilots, 24 NPC ships, 150 rocks, and up to 256 live projectiles. Run a
  concurrent ground-only room with farming, exploration and checkpoint
  activity. Include an eight-client LAN playtest and an embedded host
  with the client rendering on the same machine. Report hardware, flight work and whole host cycle
  p50/p95/p99, including step, projections, encoding, checkpoint capture
  and write latency. Track outgoing bytes and queued bytes per recipient.
  Start with an 8–10 ms p95 budget for flight work on the reference host.
  Track complete host cycles and overruns against the 50 ms schedule
  separately from the client 16.7 ms frame-time target at 1080p. Report
  allocation rate, collision candidates and outbound bytes per pilot. Repeat
  ground baseline runs under matched conditions. Investigate a persistent
  10% p95 slowdown and report smaller changes when they exceed measured
  variance. Use deterministic operation budgets for gameplay and reduce
  cosmetic density first when rendering is over budget.
- **Release checks.** Run `npm run type-check`, `npm test`,
  `npm run build:ts`, and `npm run build:web` for gameplay slices. Use
  Chromium and Electron smoke runs for controls, transitions and animations.

## Scaling beyond LAN

The [scaling plan](SPACEFLIGHT-SCALING.md) covers dedicated-host testing, worker
handoffs, and persistent public worlds. The 8- and 16-client ground baselines
and the mixed-world LAN gate remain in this plan.

## Research and reuse

The [seven-project source review](reviews/2026-12-01-spaceflight-reference-projects.md)
pins the checkouts and records which patterns apply. Zubspace is the primary
reference for stepped input, interest filtering, threat cues and budgeted
delivery. Dark War derives movement on its host and uses ordered WebSocket
baselines.
Sol Wars is the closest rendering stack; the other projects inform flight
tuning, world lifecycle, AI, trading and collision. The plan uses original
Dark War code and asset sources.

- **Escape Velocity and Nova.** Keep target-and-land flow, local commodity
  prices, outfit capacity, hailing, job boards, escort work, salvage, and
  recovery. Nova's branching missions inform small settlement story arcs
  that change services as pilots help rebuild. The fan poll illustrates the
  appeal of a nimble, upgradeable hull and a fast, hard-hitting hot rod. The
  poll is player opinion. [Ambrosia's Escape Velocity manual](https://macos.retro-os.live/index.php/downloads?catid=158&id=17013&m=0&task=download.send#page=11),
  [EV Nova reference tools](https://github.com/vasi/evnova-utils),
  [r/evnova ship discussion](https://www.reddit.com/r/evnova/comments/etklij/poll_whats_your_favorite_evseries_ship_and_why/)
- **SubSpace Continuum.** Adapt rotate/thrust/reverse controls, differentiated
  chassis, primary and secondary fire, radar, shield/energy management,
  special utilities, and shared arenas for combat practice. Keep the shared
  open system centered on piloting, trade and exploration. [Continuum quick start](https://beginner.getcontinuum.com/quick.php),
  [Continuum features](https://beginner.getcontinuum.com/features.php)
- **Asteroids and Maelstrom.** Keep momentum, traversable rock fields, splitting
  hazards, and the value of good braking. Maelstrom's ship protection and
  pickups inform rescue and salvage. Dark War uses these ideas in a continuous
  world. System edges stay bounded and hyperspace is outside the design.
  [Atari Asteroids operator manual](https://arcarc.xmission.com/PDF_Arcade_Atari_Kee/Asteroids/Asteroids_TM-143_6th_Printing.pdf#page=3),
  [SDL Maelstrom project](https://github.com/libsdl-org/Maelstrom)
- **Code candidates.** Use Dark War's TypeScript engine and renderer first.
  [Endless Sky](https://github.com/endless-sky/endless-sky) is a GPL-3.0
  reference for how a contemporary space game divides traffic, markets and
  outfits. The [classic SDL Maelstrom fork](https://github.com/richardjs/Maelstrom)
  documents GPL code for asteroid arcade behavior, and
  [ASSS-derived SubspaceServer](https://github.com/gigamon-dev/SubspaceServer)
  is GPL-2.0 and useful as a model for zone configuration. Keep those as
  design references. If benchmarks justify a helper, [glMatrix](https://github.com/toji/gl-matrix/blob/master/package.json)
  is an MIT-licensed candidate for vector operations. Check the selected
  version and preserve its license notice if adopted. The plan imports no
  external code or reference game assets.
