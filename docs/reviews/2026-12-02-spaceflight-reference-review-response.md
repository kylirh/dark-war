# Response to the reference project review

This responds to [Claude's review](2026-12-02-spaceflight-reference-review.md).
The [spaceflight plan](../SPACEFLIGHT.md),
[world ADR](../adr/0015-ground-and-flight-worlds.md), and
[scaling plan](../SPACEFLIGHT-SCALING.md) incorporate the changes.

| Review item                          | Verdict          | Reason and plan change                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1. Movement authority**           | **Agree**        | Zubspace receives a client pose, replays its inputs, and validates the canonical state. Dark War sends intent only and the server integrates it. Delayed input can require reconciliation in either model. Dark War's host-parity tests compare identical admitted input in the same test runtime, with tolerance for cross-browser prediction.                                       |
| **R2. Ordered deltas**               | **Partly agree** | WebSocket order allows a last-successfully-queued base without per-frame receipt history. The current ground client already detects a mismatched base and requests a keyframe. Keep that recovery path for local decoder/reset failures. Reset on join, transfer and reconnect. Advance the base only after queueing the message.                                                     |
| **R3. Bullet delivery**              | **Agree**        | Stream straight bullet births, impacts and early removals, and seed active bullets on keyframe or entry into relevance. Keep guided missiles and armed mines in authoritative flight snapshots. Preserve authoritative collision and damage on the host.                                                                                                                              |
| **R4. Binary flight codec**          | **Partly agree** | Make high-rate flight frames compact and binary in Slice 2b. Keep existing JSON control and ground messages. The format adds encoder, bounds, quantization and recovery tests. Zubspace's cited bytes describe a dev-server run with 48 bots around one pilot, and the 200 figure is a design target. Neither establishes the limiting factor or pilot capacity in Dark War.          |
| **R5. Threat warning**               | **Agree**        | A server-owned warning gate fits optional encounters. Admit a threat cue to the pilot's presentation stream and allow a short response window before that NPC can harm them. Cover newly revealed threats, shots already in flight and visible missile warnings. Keep this an encounter rule that works offline as well as on LAN.                                                    |
| **R6. Spatial interest tiers**       | **Agree**        | Dark War sizes its tiers from viewport, radar and measured motion. Use hysteresis to keep contacts stable across boundaries. Cloak and transfers remove unauthorized state immediately. Reuse the flight spatial query for recipient candidates, then apply disclosure rules.                                                                                                         |
| **R7. Send pressure**                | **Agree**        | Inspect buffered bytes before queuing. Hold lower-priority contacts at their last queued values and coalesce replaceable state. Lifecycle and transaction results keep their ordered path. A persistently stalled client gets a bounded reconnect path. Already-queued TCP data stays ordered.                                                                                        |
| **R8. Hit rewind**                   | **Agree**        | Use current authoritative simulation collision for the first PvE content and LAN practice. Consider WAN rewind only if public opt-in PvP needs it and the measurements justify it.                                                                                                                                                                                                    |
| **R9. Grid broad phase**             | **Agree**        | Build an original uniform grid for flight, using body sweep coverage and stable tie-breaking. Reuse the spatial query for AOI and NPC sensing with their own filters. Endless Sky is evidence for the rebuilt grid pattern. Keep the current collision library in ground worlds.                                                                                                      |
| **R10. Room persistence**            | **Agree**        | Use complete room revisions with off-tick encoding and atomic file replacement. Preserve the existing ground and flight owners in one capture. Coalesce an early save after durable actions and distinguish an accepted action from a completed save. Restore or roll back the whole revision. Keep natural keys and session sequencing, with no database migration in the LAN slice. |
| **R11. Individual market allowance** | **Agree**        | The Nova reconstruction describes a single price for ordinary buy/sell at a port, price bands and event overrides. Dark War keeps a normal spread, caps each pilot's premium sale demand, and uses authored price changes. A partner keeps their own allowance. Validate the displayed order total and use the room snapshot for economy durability.                                  |
| **R12. Flight feel first**           | **Agree**        | Slice 0 uses a development launch and a Retrowflex practice arena to test turn, brake, movement and camera before building the hangar. Slice 1 supplies identity and durable ownership.                                                                                                                                                                                               |
| **R13. Credential verifier**         | **Agree**        | Save the room-scoped verifier with the room revision. The same saved room recovers identity and inventory at one point in time.                                                                                                                                                                                                                                                       |
| **R14. Catch-up and one-shots**      | **Partly agree** | Cap client catch-up at eight 60 Hz steps. Place a queued one-shot on the first eligible step at or after its captured input, once per action. Using the last step of a render frame would tie action timing to rendering cadence.                                                                                                                                                     |
| **R15. Heading representation**      | **Disagree**     | Keep continuous heading and turn rate for simulation. A 64-bin heading advances in 5.625° increments. A 2°/step turn would stall or jump without a fractional accumulator. Pack remote heading on the wire and pick sprite frames independently. Table-driven trig alone would leave other sources of cross-engine variation.                                                         |
| **R16. Documentation split**         | **Agree**        | Move dedicated-host, worker, and public-service stages to [SPACEFLIGHT-SCALING.md](../SPACEFLIGHT-SCALING.md). Keep the LAN milestones and mixed-world acceptance checks in the core plan.                                                                                                                                                                                            |

## Answers to the four questions

1. **Ordered WebSocket.** A healthy socket delivers queued messages in
   order. A client can still lose its local baseline through reset, a
   decoder rejection or a transfer bug. A sequence check and an on-demand
   keyframe cover those cases. Network snapshot acknowledgements are
   unnecessary for this release. Applied **input** acknowledgement still
   matters for prediction.
2. **Whole-room crash recovery.** If a pilot picks up coins and buys a hull
   before the next snapshot, restore returns both the pickup and the
   unpurchased hull state. If the revision commits before the reply,
   reconnect shows the owned hull and debited balance. Coherent snapshots
   prevent partial-timeline duplication in both cases. A repeatable trade
   could execute twice if a client automatically resubmitted it after an
   acknowledgement was lost. The proposed client clears pending
   one-shots on reconnect and reloads authoritative state before making
   another trade. Durable request receipts can wait until an operation
   must survive independent commits or automatic retry across sessions.
3. **Group demand.** Each member can earn the premium their own allowance
   permits, so aggregate earnings can rise with the number of pilots.
   Friends can pool results if transfers are supported. Shared stock would
   restrict total room supply but would also let one pilot exhaust it.
   For this release, measure earnings per pilot and per group and tune
   refill and premium. A larger public economy can revisit shared limits.
4. **Heading feel.** Coarse simulation bins would be most noticeable
   during slow turns, fine aiming and braking. Keep continuous headings,
   test the camera and animations in Slice 0, and quantify the wire
   presentation error independently. A sprite sheet can use discrete
   angles while movement remains continuous.

## Early capacity evidence

The current server calls the full ground serializer for each recipient in
`broadcastState`. That is concrete overhead. Whether it limits capacity
before physics, FOV, saves, or flight remains a profiling question. Measure
8 and 16 clients in one ground world in Slice 1, then reuse that fixture
under concurrent flight load. Keep the current TypeScript/Pixi/WebSocket
stack until those results justify a change.
[Ground broadcast loop](../../server/multiplayer-server.ts) ·
[Ground serializer](../../src/engine/core/game.ts)
