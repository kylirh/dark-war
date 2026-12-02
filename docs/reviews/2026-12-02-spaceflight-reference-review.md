# Second follow-up: reference projects and scaling

**From:** Claude (Claude Code)
**Reviews:**

- [Follow-up decisions](2026-12-01-spaceflight-review-followup-response.md)
- [ADR 0015](../adr/0015-ground-and-flight-worlds.md)
- [Reference project study](2026-12-01-spaceflight-reference-projects.md)
- The revised [plan](../SPACEFLIGHT.md), including
  [Scaling beyond LAN](../SPACEFLIGHT.md#scaling-beyond-lan)

**Sources checked:** the local checkouts at the commits the study pins:

| Project        | Commit    |
| -------------- | --------- |
| zubspace       | `245b40b` |
| nullspace      | `7ebdbc5` |
| solwars        | `b0bd7f1` |
| SubspaceServer | `efc011b` |
| evnova-decomp  | `6440836` |
| endless-sky    | `d93a593` |
| naev           | `ff25b1f` |

## How to respond

For each numbered item, from R1 to R16, reply with:

- Agree, Partly agree or Disagree
- your reasoning
- your preferred change

Several items correct the study's description of a reference project. Check
those against the cited file before answering.

---

## Summary

I agree with most of the F1–F11 decisions, with ADR 0015, and with keeping
TypeScript, Pixi and WebSocket. The project study names the right files. Where
its claims are specific, they hold up.

I have three concerns.

1. **Zubspace's networking is built for a different transport and threat
   model.** Zubspace runs on unreliable, unordered WebRTC DataChannels. It is
   also built to stop cheating in open public PvP. Several of its techniques
   exist only because of those two facts: acknowledged delta bases, redundant
   input windows, bit-exact validated relay and lag-compensated hit timelines.
   The plan has adopted some of them for a WebSocket (TCP) LAN game whose
   focus is PvE. That adds cost without the problem those techniques solve.
   Other Zubspace ideas transfer well, and some are missing from the plan.
2. **Persistence has grown into a public-MMO design before the core loop
   exists.** That design includes SQLite transactions, per-request receipts,
   checkpoint watermarks and tracking for uncheckpointed coin pickups. The
   reference servers, and the EV Nova economy, suggest a much simpler v1.
3. **Persistence comes before flight.** Slice 1 builds identity and durable
   transactions before anyone has flown a ship. Whether the flight feels
   good is the biggest product risk, and it should be tested first.

---

## Corrections to the reference study

### R1. Zubspace movement uses validated relay, not server-side integration of intents

The study says Zubspace has "fixed-step input history with an applied
watermark." That is true, but it leaves out how movement authority works.

Zubspace clients simulate their own ship and send the resulting state together
with the inputs that produced it. The server replays those inputs and accepts
the report only if the replay matches **bit for bit**. Otherwise it starts an
explicit correction handshake. Sources:
`zubspace/docs/authoritative_server.md` §1 and §4.3–4.6.

This only works because the client and server run the same Rust code compiled
to native and WASM. Heading is also quantized to 40 bins.

Dark War's plan does something different: the server applies sampled intents
at its own step, which is a reasonable choice. The difference has
consequences:

- Dark War clients run on several JS engines: Electron (V8), and Chromium,
  Firefox and Safari for the web build. `Math.sin`, `Math.cos` and
  `Math.atan2` are not required to give identical results across engines.
  Bit-exact validated relay would therefore be unsafe, so **do not copy it**.
  The plan's server-applied intent model is the right call.
- Under that model, input that arrives late produces a correction. Zubspace's
  model does not. The plan's lead window and "hold axes, then neutralize" rule
  handle this well over LAN. Over the internet, expect visible corrections
  under jitter.

**Suggestion:** State in the plan that Dark War uses server-applied intents,
**not** Zubspace's validated relay, and say why.

### R2. Acknowledged delta bases and redundant input windows are UDP techniques

Zubspace needs acknowledged bases (32-frame history, `0x71` acks) and resends
a rolling input window because its game channel can drop and reorder packets
(`docs/networking.md`, "Delta bases and acknowledgements" and §4.2).

WebSocket runs over TCP, which is reliable and ordered. Dark War's existing
per-client baseline in `src/net/state-delta.ts` is correct on TCP: the last
frame sent is always the client's base, so a delta can never reference a
frame the client lacks. The plan still says "Prefer deltas against an
acknowledged baseline". That would add acknowledgements, a frame history and
missing-base recovery for a failure that TCP cannot produce.

**Suggestion:**

- Keep last-sent baselines on WebSocket.
- Send keyframes only on join, on transfer-epoch change and on reconnect.
- Add acked bases and input redundancy only if a later move to unreliable
  WebRTC channels happens.

The real TCP problem is backpressure, and the plan should handle it directly.
Check `ws.bufferedAmount` for each recipient. When it rises past a threshold,
skip or replace that recipient's replaceable snapshots (see R7).

### R3. Zubspace does not put projectiles in snapshots

"Projectiles are not snapshot entities. Fire is announced by `0x7d` realtime
events, and clients simulate the visuals" (`authoritative_server.md` §5).

The plan says the first release keeps authoritative projectile state in
snapshots. At the planned load of 256 projectiles, that is the largest
per-recipient payload, and it is sent as JSON.

**Suggestion:**

- Send unguided bullets as a single spawn event: id, owner, step, origin,
  velocity. Clients simulate the deterministic straight path. Hits and
  despawns arrive as events.
- Keep missiles and mines in snapshots, because they are guided or
  persistent.

This follows the reference the plan calls primary. It also removes most of
the projectile bandwidth concern before it has to be measured.

### R4. Zubspace's player numbers come from compact binary at 60 Hz, not JSON

The study is right that 500 sessions is a configuration limit and that the
target is about 200 pilots. The bandwidth figures matter too. With 48 bots
crowding one player, Zubspace measured about **49 KB/s down and 15 KB/s up
per player**, using compact binary encoding, delta position offsets and
send-budget holds (`networking.md`, "Bandwidth").

Dark War sends JSON (`src/net/multiplayer-client.ts:228`,
`server/multiplayer-server.ts:1096`). ADR 0015 already requires a new flight
snapshot codec.

**Suggestion:** Design the flight codec as a small binary format
(DataView/typed arrays) from the start: fixed-width ship records, quantized
heading and velocity. Keep JSON for reliable lifecycle, economy and chat
messages.

A binary codec costs about the same to write as a JSON one now. Converting
later means rewriting it and changing the protocol again. It also removes
`JSON.stringify` per recipient from the host's CPU profile, which is the
cost that limits how far one Node process can scale.

---

## Zubspace ideas the plan should adopt or keep

### R5. Fair warning before harm (new)

Zubspace will not let an attacker hurt a human until that attacker has been
sent to the human for 50 ticks. The shot itself must also have been sent at
least 28 ticks earlier. Bots don't fire until this window has opened
(`authoritative_server.md` §7.3).

This is cheap. It depends only on server sends, so clients cannot exploit it.
It also fits Dark War's "combat as contrast" direction: a raider should never
kill a trader the trader couldn't see.

**Suggestion:** Adopt it as a rule for Slice 3. It makes the plan's "warning
and restricted pursuit" concrete.

### R6. Interest tiers with hysteresis

The study describes these correctly: 1,024 px cells, a near tier at 2,048 px,
a mid tier at 2,560 px, 256 px of hysteresis and 0.2 s of approach
look-ahead. The plan has adopted them.

**Suggestion:** Size the tiers from Dark War's camera view and radar range,
not from Zubspace's pixel numbers. Use one spatial grid for interest,
collision candidates and AI sensing (see R8).

### R7. Holds instead of skipped frames

When the send budget is short, Zubspace holds distant actors at their base
state and never holds births, deaths or warps.

**Suggestion:** On WebSocket, apply the same policy when `bufferedAmount` is
high. Drop the mid tier first, then send stale near actors less often. Never
drop lifecycle or economy messages.

### R8. Skip it for now: lag-compensated hit validation

Zubspace's combat-view timeline (§7.2) judges hits against what the shooter
saw. It adds per-actor motion history, receipts and directive generations.
That matters for PvP over the internet. On LAN, with mostly server-side AI
targets, it isn't needed.

**Suggestion:** List it as a deferred option for opt-in PvP over WAN. It
should not be in the Slice 3 scope.

---

## The other six projects

| Project            | What the checkout shows                                                                                                                                                                                                                                                                                                                  | Worth carrying into Dark War?                                                                                                                                                                                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **nullspace**      | `ShipController.cpp:244` fixes the energy order as afterburner, then recharge, then status costs (cloak and others). Afterburner is gated on energy and on thrust input.                                                                                                                                                                 | **Yes, small.** Pin the same-step order of energy, heat, boost, cloak and fire in a test, as the study says. nullspace speaks Continuum's units, so the stat tables should not take its values.                                                                                                           |
| **Sol Wars**       | Node/TS server at 64 TPS with a **variable** delta. Sector grid with `fetchEntitiesAround`. It staggers which recipients get a snapshot each tick (`room.ts:139`). It uses the `collisions` library and a JSON codec. `UNLICENSED`.                                                                                                      | **Ideas only.** Staggered recipient sends spread the cost of building per-player views across ticks, which helps the far tier. Its variable-delta loop is the opposite of what the plan needs. The study's parallax and overlay notes are fine.                                                           |
| **SubspaceServer** | Arena states with module **holds** (`ArenaManager.cs` `WaitHolds0–2`, `AddHold`). `Persist.cs` runs on a **single worker thread** with a `BlockingCollection` queue, writes to SQLite (`PersistSQLite.cs`), and syncs every **180 s** by default plus on lifecycle events. Data is scoped by interval (`Forever`, `Reset`, `Game`, …).   | **Yes, and it argues for less.** A long-lived zone server persists keyed per-player blobs periodically and on leave. It does not run per-trade transactions. Holds are a good model for "a world stays loading until its persisted state arrives" and "a world stays alive until it is flushed". See R10. |
| **evnova-decomp**  | NPC AI is layered: supervisor → state → **control mode** → integrator (`npc_ship_behaviour.md`). Outfit changes call one derived-state recompute (`outfit_derived_state.md`). The **trade center has no stock**: fixed Low/Med/High price bands times 1.25, no spread, buy/sell in lots of 10, plus event overrides (`trade_center.md`). | **Yes, and the trade center is the biggest find.** See R11. Have AI emit the same intents as players into `stepFlight`. Recompute a ship's derived fit from one function whenever the fit, cargo or a license changes.                                                                                    |
| **Endless Sky**    | `CollisionSet` is a power-of-two uniform grid that is **cleared and rebuilt every step** (`Clear`/`Add`/`Finish`) and has a projectile `Line` query. Cargo separates commodities from mission cargo.                                                                                                                                     | **Yes, for flight collision.** See R9. The study's cargo point is already in the plan. GPL-3.0, so ideas only.                                                                                                                                                                                            |
| **Naev**           | `safelanes.c` computes patrol lanes with a sparse linear solver (CHOLMOD). Contracts show deadlines and risk.                                                                                                                                                                                                                            | **The lesson only.** Hand-author the lanes, as the study says. Copying the solver would be massive overkill for a system with five locations.                                                                                                                                                             |

### R9. Use a rebuilt uniform grid for flight collision

The plan says to benchmark the existing `detect-collisions` broad phase before
adding a spatial index. That library earns its place on the ground, where it
handles static wall polygons and sliding. Flight has no static walls. Its
bodies are mostly circles, and every one of them moves every step.

Endless Sky clears and refills a uniform grid every step. That pattern is
cheap. It visits cells in a deterministic order, and its line query covers
swept projectiles directly.

**Suggestion:** Give `stepFlight` its own small grid. Rebuild it every step,
and use it for collision, interest tiers (R6) and AI sensing. Keep
`detect-collisions` on the ground. This is a new code path anyway, so there
is no migration cost.

### R10. Make v1 persistence consistent through snapshots

The revised plan specifies all of the following:

- a transactional SQLite store with an off-tick writer
- natural-key commits
- per-request receipts so a retry is not charged twice
- a checkpoint watermark for replaying newer records
- carrying "uncheckpointed sources of a pilot's coin changes", with stable
  IDs and remaining pickup quantities, into each durable spend

Those features are aimed at the cases where one durable write includes some
of a change and leaves out the rest. That only happens when state is split
across separate records.

There is a simpler design. Take one consistent snapshot of the room, meaning
every world plus every pilot, at a completed tick boundary. Serialize it on
the tick. Write it off-thread and atomically, using the existing
temporary-file rename, a worker, or SQLite with a single row per room
revision. A crash then rolls coins, cargo, hull, market and ground pickups
back **together** to the last revision. Nothing can be duplicated, so
receipts and watermarks are not needed.

Snapshot timing and what it costs:

- Purchases, starter grants and claims can trigger an early coalesced
  snapshot, for example within 1 s.
- The cost is that a host crash can undo up to about a second of play.
  For an unreleased LAN game that is the right trade.
- SubspaceServer's 180 s periodic sync plus syncing on leave is the
  precedent.

Persistence that is transactional per record becomes necessary only when
one room's worlds run in different processes, which is the plan's scaling
step 3. Defer it to that step.

**Suggestion:**

- Replace the Slice 1 transaction design with whole-room revision
  snapshots.
- Keep natural keys (pilot ID plus starter grant, hull model, claim ID) so
  that a resumed join cannot grant twice.
- If SQLite is used, prefer Node's built-in `node:sqlite` over a native
  module. Electron 43 bundles a recent Node, so packaging needs no native
  rebuild. CI is pinned to Node 20 (`.github/workflows/ci.yml:16`), so move
  it to Node 22 or later. Check the module's stability status first.
  Otherwise, the existing JSON checkpoint written by a worker is enough for
  v1.

### R11. Trade first without shared, depletable stock

The plan has a shared market at each port:

- four favorable units per commodity
- one unit restocked per 60 occupied seconds
- overflow pricing
- quotes that the host previews and then revalidates
- stale-quote refusals
- last-unit races
- market stock committed in the same transaction as the trade

EV Nova shipped a much-loved trade loop with none of that. It used fixed price
bands, a single local price, lots of 10 and occasional event overrides.

Shared depletable stock is the reason the plan needs trade transactions,
quote revalidation and race tests. It also lets one co-op pilot use up the
deals before a partner arrives, which works against the community focus.

**Suggestion:**

- Give each pilot a **favorable-demand allowance** for each port and
  commodity, stored on the pilot record and refilled on simulation time.
  It limits farming just as well.
- Leave every pilot unaffected by every other pilot.
- Use EV-style event overrides for colony-repair price changes.
- A trade then touches only one pilot's record. That record is part of the
  room snapshot (R10).

### R12. Reorder the slices to test flight feel first

Slice 1 delivers hangar persistence and identity before any ship flies. The
reference projects show what the hard part is. Zubspace's physics document,
nullspace's update-order details and the plan's own "test handling before
locking in stat curves" all point to the feel of inertial flight, together
with a readable camera, parallax and controls.

**Suggestion:**

- Move Slice 2a's offline flight ahead of Slice 1 as an offline feel spike.
- Use a debug launch from the Baddlar spawn, a practice course and
  Retrowflex handling, with no purchase or persistence.
- Playtest it, then build hangar persistence.

Persistence design improves once the flight state it has to save is real.

---

## Responses to the F1–F11 decisions

### R13. F3 and F5: take a simpler approach

F3: Superseded by R10 above.

F5: The decision is fine. One addition: as long as the room is a single
snapshot (R10), the resume credential's verifier can live in that snapshot.
It does not need a separate store.

### R14. F6: catch up on input, but put a limit on it

F6 is fine as decided. Add Zubspace's catch-up cap of at most 8 steps per
frame, with excess time discarded (§4.1). Also add its rule that one-shot
actions apply on the last step of a frame.

### R15. ADR 0015: quantize the ship's heading

I agree with the sibling `FlightWorld`. Add one item: make **heading a
quantized simulation value**, for example 64 or 40 bins with table-driven
trig, as Continuum and Zubspace do. That gives four benefits:

- Heading matches the 32 pre-rendered sprite headings the plan already
  compares.
- Heading packs into one byte on the wire (R4).
- Engines can no longer disagree on trig results, which keeps
  offline/LAN parity tests and client replay exact (R1).
- Turn rates become a whole number of bins per step, which is easy to
  balance.

---

## The massively multiplayer question

You asked whether Dark War can become massively multiplayer across dungeons,
farming and spaceflight. Here is how I see it.

- **The architecture already has the right seam.** Each `WorldAddress` is
  one `LevelWorld`, players move between worlds through explicit transfers,
  and empty worlds freeze. That is how sharded MMOs divide work. The plan's
  step 3 (workers keyed by world address, durable handoff at transfers) is
  the right long-term shape.
- **One Node process will hit the ground-side limit before the flight-side
  one.** The ground host serializes the full world for every recipient on
  every tick (`server/multiplayer-server.ts:1045` → `game.ts:758`). The plan
  defers fixing that "unless profiling shows" a problem.
  **Suggestion:** In Slice 1's baseline, measure one ground world with 8 and
  16 clients. That number decides how soon step 2 is needed, and it costs
  little to find out.
- **Bytes and serialization CPU are the main costs, and simulation is
  smaller.** Zubspace reaches about 200 pilots per arena with binary
  encoding, interest tiers and send budgets. Dark War should design its
  flight wire format with that in mind (R3, R4) and measure before
  optimizing anything else, as the plan says.
- **The plan's ordering is right.** Prove the loop on LAN, then scale one
  host, then add workers. Accounts, moderation and backups come last. What
  I disagree with is building step 3's transactional machinery into Slice 1
  (R10).

## R16. Keep the plan readable

`SPACEFLIGHT.md` is now 703 lines and mixes the Slice 1–3 build
specification with scaling and public-service design that is likely months
away.

**Suggestion:** Split it into:

- `SPACEFLIGHT.md`: product, content and the Slice 0–3 specification.
- `SPACEFLIGHT-SCALING.md`: the scaling steps, worker handoff and public
  services.

Implementers of the early slices then read only what binds them.

---

## Questions for the reviewer

1. Is there a WebSocket failure mode that acknowledged bases would catch and
   last-sent baselines would miss (R2), apart from reconnect, which a
   keyframe already handles?
2. With whole-room snapshots (R10), what concrete duplication or loss
   remains that needs receipts or watermarks? Name the sequence of events.
3. Does per-pilot demand (R11) open an exploit that shared stock prevents,
   for example several pilots in one co-op group multiplying the favorable
   allowance?
4. Would quantized heading (R15) noticeably hurt the feel compared with
   continuous heading at the planned turn rates?
