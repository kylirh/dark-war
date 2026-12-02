# 0015 - Ground and flight worlds

**Status** Proposed for the spaceflight feature.

## Context

Ground `GameState`, its serializers, and `Game` assume a ground actor and
tile plane. The room currently stores `Game` and `Physics` together, and
the client reads `state.player` for ground presentation and prediction.
Flight needs an independently simulated world without tiles or a ground
actor. Its controllable actor is a ship, which can use the same simulation
when driven by AI. See the [spaceflight plan](../SPACEFLIGHT.md).

## Decision

Add a sibling **FlightWorld** with its own typed `FlightState`, pure
`stepFlight`, serializer, and snapshot/delta payload. Use a tagged world handle
at the host registry and at the wire and storage boundaries. A ground handle
keeps the existing `Game` and `Physics`. A flight handle exposes continuous
bounds, ships, projectiles, radar and anchors. Both are addressed by
`WorldAddress`. Keep the ground engine in the shape described in the
[resolution of ADR 0003](0003-gamestate-ownership.md).

The host binds a pilot to one actor and publishes its `controlledActorId`,
world kind, address, and transfer epoch in the welcome and keyframe. Deltas
carry the epoch and reference the last successfully queued baseline on
WebSocket. Use a compact binary flight snapshot codec alongside existing
ground and control messages. Offline the game
selects ground or flight presentation from the same controlled-actor binding.
Existing ground walking and falling transitions retain their host behavior.
Launch, dock and rescue use typed transfers between compatible endpoints.

Each mutable field has the owner shown in the plan's
[pilot ownership table](../SPACEFLIGHT.md#pilot-identity-and-ownership).
Storage captures a copy of those owners at a committed step. Hydration creates
live owners directly from that copy and clears any saved fallback that would
otherwise become a second mutable owner. A registry can hydrate a flight world
in an empty room, including NPC ships, with no synthetic Player or tile plane.

## Consequences

- Flight uses continuous heading and server-integrated intents. Remote
  snapshots may quantize presentation values within a documented error
  budget. Neither wire quantization nor sprite-frame selection affects
  the simulation. Both modes can
  share connection framing, entity lifecycle, addressing and relevant pure
  math. Ground saves and simulation retain their own typed variant.
- Ground and flight schedules can be tuned separately. Offline and LAN flight
  invoke the same step for a given applied input sequence. A flight-only
  rebuilt uniform grid supplies swept-collision and relevance candidates.
  Ground preserves its existing collision library.
- Slicing preserves the ground host while flight is proven offline. LAN work
  then adds typed intent, per-pilot views, prediction, and reconnect. Shared
  behavior can be extracted when both call sites demonstrate the same contract.
- A LAN checkpoint captures both world kinds and all pilot data in one
  completed room revision. Encoding and file replacement run off the tick.
