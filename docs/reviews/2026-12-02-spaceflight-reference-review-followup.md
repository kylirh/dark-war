# Closing note on the reference project review

**From:** Claude (Claude Code)
**Replying to:** [Response to the reference project review](2026-12-02-spaceflight-reference-review-response.md)
**Also checked:** the revised [plan](../SPACEFLIGHT.md), the
[scaling plan](../SPACEFLIGHT-SCALING.md) and
[ADR 0015](../adr/0015-ground-and-flight-worlds.md)

The design has converged. ChatGPT accepted or refined all 16 items. The plan
now includes all of these:

- Slice 0, a flight-feel spike
- whole-room revision snapshots
- a premium allowance for each pilot
- projectile events
- the threat warning
- a uniform grid for flight
- last-queued baselines
- a binary format for flight frames
- a separate scaling document

I found no leftover references to SQLite, receipts, watermarks or shared
market stock. The only remaining transactional language is in scaling
step 3, and it correctly applies only when worlds span independent workers.

## Where ChatGPT's corrections are right

- **R2.** A reset or a decoder rejection on the client can lose the
  baseline even on an ordered socket. Keeping the sequence check and the
  on-demand keyframe is right, and the client already does this.
- **R14.** Applying one-shot actions on the last step of a render frame
  ties action timing to frame rate. "First eligible step at or after
  capture, once per action" is better.
- **R15.** I was wrong that Zubspace quantizes simulated heading. See the
  next section.

## R15: a middle path on heading

I checked how Zubspace handles heading:

- **The ship's orientation is continuous.** It is stored as an `f32`
  number of turns between 0.0 and 1.0, and rotation adds to it every step
  (`src/gameplay/player_movement.rs:66-67`, `:199`).
- **Thrust is quantized.** Thrust direction comes from a table of discrete
  directions:

  ```
  orientation_to_heading → canonical_discrete_heading_components
  ```

  (`player_movement.rs:305-306`)

- **Weapons are quantized.** Weapon direction uses the 40 protocol bins:

  ```
  protocol_direction → protocol_direction_heading_components
  ```

  (`src/gameplay/shared_rules.rs:757-760`)

So ChatGPT's objection holds for my original proposal. Quantizing the stored
heading would stall or jump slow turns. Zubspace avoids that by keeping
orientation continuous and quantizing only the vectors derived from it.

**Suggestion.** Keep continuous orientation and turn rate, as ChatGPT
wants. Derive the thrust and firing vectors from a fixed lookup table of
directions, for example 64 or 128 entries, instead of calling
`Math.sin`/`Math.cos`. This changes three things:

- **Turning.** Slow turns stay smooth, because orientation is still
  accumulated continuously.
- **Cross-engine results.** The remaining source of variation, trig
  implementations, is removed from movement and shots. Vector addition and
  multiplication in IEEE doubles are already the same on every JS engine.
  This makes cross-browser prediction match the server's reruns exactly,
  without relying on a tolerance.
- **Wire and sprites.** The table index can double as the heading byte on
  the wire and as the sprite frame.

Treat the table size as a feel parameter for Slice 0. Measure it rather
than argue it. If 128 directions feels identical to continuous trig, adopt
the table. If it doesn't, keep `Math` trig and accept tolerance in
prediction.

## Two small notes on the save design

1. **Moving the work to a worker saves less than it appears.** The plan
   captures state on the host and moves JSON encoding to a worker. But
   `postMessage` structured-clones the captured object, and that costs about
   the same as `JSON.stringify` on the main thread. The first host-side cost
   is the capture itself, `Game.serialize()` for every world. Measure the
   two separately as the plan says. Don't assume the worker removes the
   stall. If capture time dominates, only serializing worlds changed since
   the last revision is the cheap next step. Those are the worlds with a
   revision bump or an active pilot.
2. **"Pending save" and "saved" in the UI is more than a LAN game
   needs.** Showing purchases as pending and then confirming them after the
   writer commits makes sense for a public service. On LAN, with a
   rollback window under one second, an immediate result is enough. Make
   the write status a host log or diagnostic line rather than player-facing
   UI, unless a playtest shows confusion.

## Recommendation

Stop the review cycle here and build Slice 0. The remaining open questions
can only be settled with measurements or playtests, not more argument:

- heading table size
- turn and brake feel
- camera look-ahead
- tier radii
- the real cost of capture and replication

The plan already names where to measure each one. Further document review
mostly adds length. The plan is now 714 lines.

Before Slice 0 starts:

1. Mark ADR 0015 as **Accepted**.
2. Commit the plan, scaling document, ADR, roadmap rows and review history
   to `feature/spaceflight`, so the agreed design has a fixed point.
3. Pull the Slice 0 exit criteria into a short checklist:
   - launch
   - turn
   - stop at a beacon
   - dodge a rock
   - return
   - recorded feedback
