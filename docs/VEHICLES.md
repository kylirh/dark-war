# Dark War surface vehicles

**Implemented for playtesting on `feature/vehicles` · December 14, 2026**

Read the [playtest instructions, review results and performance measurements](reviews/2026-12-14-vehicle-implementation.md). The design below records the intended behavior and verification targets.

Find a broken hover-converted **1996 Ford Taurus sedan** among the wrecks in
the salvage yard near the Park Workshop. Ask Marda for supplies by the MegaCorp
entrance, fix the car, and drive anywhere it fits on Baddlar. Players can do the
first two steps in either order. A crash can break the Taurus again. Anyone
with supplies can get it running.

The playtest ends with free driving. The question is whether accelerating,
drifting, hitting things and backing into a tight spot feel good enough to keep
driving. Leave hauling, trunk inventory, missions, rewards, races, upgrades,
fuel, purchases and additional vehicles out of this build. Use the
[spaceflight rollout](reviews/2026-12-02-spaceflight-implementation.md) for
its playable slices and review process. Keep everyone on the existing ground
plane, including people walking past the car. See [ADR 0015](adr/0015-ground-and-flight-worlds.md).

## Finding and repairing the car

### A salvage yard near the Park Workshop

Author a fenced, open-air junkyard with a wide gate off the workshop approach.
Lay out rows of stripped sedans, crushed cars stacked two high, a pickup on
blocks, loose doors and hood panels, tire piles, bins of scrap, broken appliances
and scattered trash. Leave a worn lane through the clutter and a turnaround
with enough space to reverse out. Use warm rust, faded paint, weeds and a
hand-painted yard sign. The Taurus sits on its collapsed pods in a clear patch
between the rows. Its intact roof, coral panel and repair prompt should help
players pick it out even with the pod lights off.

Stamp a semantic prefab in `outside-level.ts` near `PARK_WORKSHOP_ORIGIN`.
Preserve walking access to the workshop door, garden, cave and MegaCorp.
Validate the full drive out through the gate. Give solid piles real footprints
and keep small litter decorative. Wrecks are scenery. Only the Taurus has seats,
a repair prompt and a vehicle entity. Spawn it once with a stable marker ID
and **zero condition** per offline world or LAN room. Re-entering the surface,
joining the room or restoring a save must never spawn another one.

### Marda's dialogue

Use Marda's existing `settler.workshop-builder` greeting. Move her initial
meeting point and home anchor from the start path to a walkable spot beside
the MegaCorp entrance, clear of the stairs. Keep her existing starter gear,
work and follow/stay choices available. Give directions to the yard even if
the player has yet to visit it.

> **Player** “Got anything I can use to fix a hovercar?”
>
> **Marda** “That old Taurus? Take these. It's in the salvage yard by the Park
> Workshop. Come see me again if you bend something.”

Add a separate choice in `content/dialogue-defs.ts` and a validated grant in
`systems/simulation/conversation.ts`. For testing, one free repair kit is a
persisted yes/no supply on the speaking player. It takes no inventory slot,
survives respawn and can be replenished whenever spent, independently of
`receivedGear`. Repeat requests while carrying one give directions. Let every
player ask, including while someone else has a kit. Keep the choice available
wherever Marda goes. Her greeting and kit option remain available regardless
of affinity or previous impacts. She still takes damage. If she dies, restore
her at a safe spot near the entrance after death processing, preserving her
stable identity and dialogue facts. Clear any behavior that blocks conversation
and release stale dialogue sessions. This keeps repeat repairs available.
Keep Marda on Baddlar's surface during testing. If her follow target dies,
disconnects or leaves the plane, clear the follow order and return her to
the MegaCorp meeting spot. Check on wake and restore as well. If terrain
cuts off access to her, use the same return path and a reachable fallback
cell beside the entrance. Preserve walking access to this meeting spot.

### Repair in place

At the broken car, Interact on foot offers **Repair Taurus**. Without supplies,
point the player to Marda. The host checks the player is alive, adjacent on
the same plane with a clear path, carrying a kit, and targeting the current
broken car after any evacuation or relocation has finished. In one command,
spend that player's kit and restore condition to 100. Light the pods, lift the
car and leave it stationary and empty. Entering takes a separate interaction.
Reject stale or simultaneous duplicate repairs
without taking another kit. Use the same flow after every breakdown, at the
crash site whenever reachable. Repair grants no ownership or seat priority.

## The Taurus

- Keep the rounded hood and trunk, oval lamps and rear glass, and the four-door
  sedan proportions. Replace the wheel openings with four recessed hover pods.
  Give it faded sea-green paint, cream highlights, one repainted coral panel,
  and a cool, compact shadow under the body. It should look like an ordinary
  family sedan somebody at the workshop got flying a few inches off the ground.
  Use the original [1996 Ford Taurus brochure](https://www.auto-brochures.com/makes/Ford/Taurus/Ford_US%20Taurus_1996.pdf#page=4)
  for silhouette reference and draw original sprites.
- Use a visual body around 56 × 30 pixels and start with a 48 × 24 pixel
  collision footprint, both subject to the driving test. Ship an Aseprite
  source with a centered pivot, door and pod sockets, and eight-direction
  blockouts. Compare 16 or 32 authored headings against a nearest-neighbor
  rotation pass before locking production art. Check the silhouette at 1×,
  under FOV dimming, on grass and water, and behind foreground objects. Use
  the [art direction](ART-DIRECTION.md) and the existing atlas pipeline.
- Use separate body, contact shadow, and pod effects. Give acceleration a
  rising hum, braking brighter rear lights, pavement a clean glide, and shallow
  water a short wake. Hover height, body banking, and camera look-ahead are
  presentation. Keep the camera unrotated and make look-ahead and flashes
  respect reduced-motion and reduced-flash preferences where supported.

## Driving and interaction

Use forward/reverse, left/right steering, brake/drift, and Interact. Default
to the existing movement bindings for directional input and add a remappable
vehicle brake. Back brakes through zero before engaging reverse. Holding
brake without steering gives the strongest stop. Braking during a turn at
speed reduces lateral grip briefly, then grip returns gradually. Allow slow
steering with thrust for tight parking and cap yaw at speed. Clear held inputs
on focus loss, modal entry, and control changes. Retain the normal walking
bindings and mouse aiming on foot. Provide a compact mounted HUD with speed,
condition, seat role, occupied seats out of four, and a short reason when
boarding, exiting, or driving is blocked. Use Interact to board or exit.

Start with these tuning targets, measured per simulated second at normal ground
pace. All numbers are starting values for the playtest.

| Parameter                     | Starting target                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| Forward and reverse top speed | 480 and 160 px/s on pavement                                                           |
| Forward acceleration          | About 1.4 seconds from rest to pavement top speed                                      |
| Straight-line brake           | At most 3 tiles to stop from pavement top speed                                        |
| Boarding and exit             | Fully stopped                                                                          |
| Surface speed caps            | Pavement 100%, packed dirt 85%, grass 70%, shallow water 55%                           |
| Turning and drift             | Complete a two-tile-wide paved slalom at moderate speed with visible, recoverable slip |

Decompose velocity into longitudinal and lateral components relative to the
car. Apply acceleration, braking, drag, and lateral damping separately, then
reconstruct velocity and advance the pose. Use speed-dependent steering and
sample surface grip under the car. Run motion inside the normal ground physics
step with its supplied delta and time scale. Vehicle motion shares the existing
world clock, including offline CTDM and online ground timing. Mounted players
cannot initiate rest. Add a pure motion step that prediction and both hosts can
call with the same inputs. Keep terrain, collision and their outcomes in the
ground engine.

### Terrain and map rules

Derive vehicle support and traction from the semantic `WorldPlane`. Keep the
walker passability, sight, and pathfinding rules intact. Walls, closed doors,
trees, fences, protected fixtures, portal cells, non-ramp elevation changes,
holes, deep water, and out-of-bounds cells stop the Taurus.
Short grass, pavement, packed dirt, suitable ramps,
bridges with sufficient clearance, and shallow water support it. Shallow water
allows crossing and prohibits routine parking or dismount. Evaluate structures
and fixtures before traction, so a bridge deck supplies support and a flooded
wall still blocks. Verify the first shallow crossing has dry approaches and
reverse clearance. Keep vehicle wash and tracks cosmetic.

Use wrap-aware collision queries, interaction distances, FOV and camera
interpolation at both Baddlar seams. Park and exit before using a portal or
launching into space. A trip off the surface leaves the same car behind.

## One shared car, four seats

The host resolves requests in authoritative command order. Every accepted
request sees the previous one's result. Use stable player ID to break exact
ties. Offline play uses the same rules with one local player.

| Situation                                 | Host decision                                                                                                           |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| First player boards an empty, working car | Assign the driver seat. Only this player can steer, accelerate or brake.                                                |
| Next three players board                  | Fill the passenger seats in boarding order. Each player rides with the car, sees their seat and can exit independently. |
| Fifth player tries to board               | Show “Car full.” Keep them on foot.                                                                                     |
| Car is moving, turning or sliding         | Reject boarding even at a crawl. Show “Wait for the car to stop.” Discard the request so it cannot board someone later. |
| Driver leaves with passengers aboard      | Promote the longest-seated remaining passenger once stopped. Start with neutral controls.                               |
| Last occupant exits                       | Leave the car parked and empty. The next person to enter drives.                                                        |

Require a living, unseated player within reach of a door, on the same plane,
with a clear approach. Use an authoritative stopped state with zero translation
and rotation after braking settles. Snap negligible residual motion to zero in
the integrator. Recheck at command execution. A passenger never overrides the
driver. A voluntary exit requires a stop on dry support. Try that seat's door,
then other doors and nearby reachable dry cells in stable order. Check the
walking footprint, occupied positions, hazards, portals and elevation. Reserve
each accepted exit before resolving another. If blocked or over water, explain
why. After five continuous seconds stopped with an outstanding exit request,
offer **Exit safely** to the requesting driver or passenger. On confirmation, recheck the
stop and try normal exits again, then place only that rider on the nearest
safe dry bank or in the yard clearing. Cancel the request on movement.
Passengers can do this independently of an idle driver. If the final occupant
leaves the car unreachable, apply the stranding rule below.

For the playtest, let a passenger request a stop while moving. Show the
request to the driver. If the driver keeps going for ten seconds, allow
that passenger to exit independently. For this forced exit only, skip the
voluntary stop check and place them on safe dry ground clear of the car's
path. This never lets anyone board in motion.

On death or disconnect, release that seat immediately. If it was the driver,
invalidate their inputs and auto-brake before handing over. Resolve a forced
exit for the departing player or their death drops safely, preserving normal
death and inventory rules. Reconnecting players return on foot and can board
again at a stop. If a plane goes to sleep during braking, settle it safely
before freezing. A new driver gets a fresh control generation. Discard stale
input and clear predictions on any handoff, exit, breakdown or world change.

## Impacts and breakdowns

Sweep the rotating footprint through each ground physics step. Use bounded
substeps or a continuous test checked against thin obstacles, including across
the seams. Sort contacts by impact time, then stable actor ID or wrapped cell
index. Use pre-impact closing speed along the contact normal, including motion
at a turning corner. Resolve the stop or slide, apply the hit to the target
and deduct car condition in the same authoritative step.

- **People and creatures.** Damage other players, friendly settlers including
  Marda, companions, wildlife and enemies. Exclude the car's own occupants.
  Route hits through the ordinary `DAMAGE` event with driver attribution,
  armor, knockback, death and applicable relationship reactions. Apply friendly
  impacts in LAN too. A parked car cannot hurt someone who walks into it.
- **Walls and tiles.** Damage the destructible wall, door or other breakable
  tile struck by the leading edge. Use `applyWallDamageAt` for supported tiles
  and semantic damage rules for other breakable structures. Preserve protected
  portals and indestructible boundaries. A hard collision with a solid
  indestructible obstacle still costs car condition. Driving over ordinary
  ground causes no wear. Process destruction, rubble, collision refresh, FOV
  and terrain deltas through the existing ground paths. Recheck clearance
  before advancing through a newly opened gap.
- **The Taurus.** Show condition loss, a brief jolt and an audible hit. Deduct
  condition once per impact, including when an actor takes the hit. Count a
  continuous scrape against a target once until separation. Holding thrust
  against a wall cannot produce more hits while pinned. Group adjacent
  tiles on one flat face into a single car impact. Resolve distinct targets
  once each and deduplicate wrapped copies and physics substeps.

Start with these **playtest values** for a moving car. Tune from actual runs.
A glancing scrape should cost less than a head-on hit. Zero closing speed
causes no damage.

| Closing speed (px/s)  | Actor damage before armor | Breakable tile damage | Car condition lost |
| --------------------- | ------------------------: | --------------------: | -----------------: |
| Above 0 through 120   |                         1 |                     1 |                  2 |
| Above 120 through 300 |                         3 |                     3 |                 10 |
| Above 300             |                         6 |                     5 |                 25 |

At zero condition, finish the triggering hit, cancel movement and queued
controls, settle the pods and safely unload everyone. The broken car stays
solid, visible and unusable until repaired. Block boarding and driving at
the host. No automatic healing, replacement car or paid towing.

**Prevent stranding.** Reject terrain edits that would embed the car or
remove its support. Tell the builder “Move the Taurus first.” On breakdown,
check for a reachable repair position and enough distinct safe exits.
If either check fails or the car breaks over
shallow water, move the same car and affected riders to a reserved dry
clearing in the yard, with separate safe foot positions. Also recover an
empty car left over water or without a reachable door, including after a
disconnect, and handle invalid support on restore. Preserve current condition
and supplies. Keep the clearing and a walking approach usable through terrain
edits and occupancy checks. Validate destinations before changing seats or
positions. A passenger's safe exit leaves the other riders in place.

Include a playtest recovery control in the pause menu for a car wedged
between obstacles even when the doors still open. **Reset stuck Taurus**
returns the existing car to the yard with its current condition, including
zero. The host accepts a surface player's request only after the car has
been stopped and empty for ten seconds. Recheck at execution, clear stale
requests on boarding, and keep the yard's turnaround and gate clear.

## Engine, saves and LAN

- **Ground simulation.** Use a ground `VehicleEntity` managed by
  `EntityManager`. Store one stable ID, pose, velocities, condition and ordered
  seat assignments. Derive the driver's identity and player seat lookup from
  that record. Store kit possession on the player. Keep control inputs and
  prediction transient. Use the ground physics step for motion and the
  command/event pipeline for interactions and damage. Integrate each vehicle
  once in both `src/client/main.ts` and `server/multiplayer-server.ts` through
  shared engine code. A seated player follows the car for FOV and direct
  hazards. Suppress their walking body, independent movement, pickups, falls,
  tools, attacks, conversations and transitions, including previously queued
  actions. Restore one walking collider per exit.
- **Persistence.** Extend `Game` serialization for active and cached planes.
  Save the car, kit supplies, relevant dialogue state, occupants and damaged
  terrain in one completed revision. Use the existing room checkpoint writer.
  Validate identity, unique seats, condition and support before installing a
  restore. Resume stopped with fresh inputs. Offline restores a valid driver
  or clears the invalid seat and places the player safely on foot.
  On LAN restart, clear stale connections and place saved riders safely on foot
  before admitting new boarding requests. Preserve the car and repairs across
  flight, reconnect and restart. Bump the wire and storage versions as required.
- **Networking.** Extend ground keyframes and `state-delta.ts` with pose,
  condition, seats, driver generation and processed sequence. Validate bounded
  controls, active socket, identity, generation and sequence on the server.
  Brake on missing input after an initial 250 ms timeout. Predict local driver
  motion only, replay pending inputs after authoritative acknowledgements and
  interpolate remote movement. The host commits damage, terrain edits, repairs
  and seat changes. Clear stale state on baseline recovery.

## Implementation sequence

Use a dedicated feature worktree during implementation. Keep every slice
playable. The slalom and stopping tests below are developer checks on ordinary
terrain. Players can head anywhere as soon as the car runs.

| Slice               | Deliverable                                                                                            | Playable exit                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 0. Handling         | Development-only Taurus blockout, controls, camera, ground contact and terrain sampling                | Accelerate, slalom, drift, brake, reverse, cross a shallow ford and park. Record handling feedback.         |
| 1. Find and fix     | Salvage yard, Marda's dialogue, single broken Taurus, kit, repair, entry, exit and offline persistence | Start fresh, ask Marda, find the car, repair it and drive freely. Save and return on foot and at the wheel. |
| 2. Crash and repair | Actor and terrain damage, car condition, breakdown, safe exits and repeat repairs                      | Hit a wall, a friend and an enemy. Break down, get supplies and drive the same car again.                   |
| 3. Shared LAN drive | Four seats, driver handoff, authority, prediction, checkpoints and reconnect                           | Five clients find one car. Four ride, one waits. Switch drivers, crash, repair, disconnect and restart.     |
| 4. Driving polish   | Final yard and Taurus art, motion, HUD, sound, accessibility and tuning                                | Play the entire loop solo and together. Assess feel, readability and performance.                           |

## Verification gates

- Test both discovery orders, starter gear before and after the kit, repeated
  dialogue, two simultaneous repair attempts, death of Marda or a kit holder,
  and a second breakdown. Hit Marda, request a kit, then repeat after a lethal
  hit. Verify one car and exactly one kit spent per successful repair.
  Have Marda's follow target launch, leave or disconnect while a second
  player needs supplies. Test a boxed-in car with accessible doors and
  verify resetting it cannot repair it or move a newly boarded driver.
- Test five concurrent board requests, a creeping, reversing or drifting car,
  passenger input, blocked doors, driver death or disconnect at speed, full
  evacuation, an idle driver mid-ford, the last rider leaving over water,
  re-entry order and stale input after handoff. Check every rider's
  FOV, camera and collider across seams and after reconnect.
- Compare identical admitted controls at matched deltas offline and on LAN.
  Check every damage band, multi-target hits, stopped contact, scrapes,
  corners, repeated collisions, a destroyed wall, protected tiles, simultaneous
  breakage and fatal hits, flooding and blocked exits. Save before and after a
  crash and repair. Exercise a failed checkpoint, late join and keyframe recovery.
- Play in Chromium and Electron with real controls and embedded hosting.
  Measure acceleration, braking distance, drift recovery, parking and camera
  comfort. Run eight LAN clients with four riders and nearby walkers. Compare
  8- and 16-client five-minute ground baselines with a single shared car.
  Record host p95/p99, bytes, queue depth, collision work and 1080p frame
  times. Investigate repeatable p95 regressions over 10% and missed cycles.
  Retest walking, farming, CTDM, falls, portals and flight. Run
  `npm run type-check`, `npm test`, `npm run build:ts` and `npm run build:web`
  before integrating gameplay.

## Codex and Claude review cycle

To start a review, ask Codex to **run the vehicle review cycle** on this draft
or a named playable slice. Continue through the rounds in one run. Codex owns
edits. Pipe a fixed snapshot, its scope, the five requirements and prior
findings to `claude --print --tools "" --strict-mcp-config --no-session-persistence`.
For the design, review this file and the surface vehicle section in the roadmap.
For implementation, include the slice diff and verification results. Check the
snapshot still matches the working tree before accepting a verdict.
Ask for a verdict of **ACCEPT** or **REVISE**
with concrete blockers and reproduction cases. Codex checks each finding
against the repo, fixes valid issues, explains disagreements and verifies
the result. Send the revised snapshot and dispositions back to Claude.

Consensus requires both reviewers to accept the same revision with zero
open blockers. Stop after five rounds, a repeated unresolved disagreement,
a product decision or a tool failure. Report outstanding findings and the last
verified revision. A timeout or silence never counts as acceptance. Record
review results with the corresponding design or slice in `docs/reviews/`.
