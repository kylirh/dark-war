# Spaceflight scaling

Make room capacity, population across a server, and same-fight capacity
separate measurements. The
[reference project study](reviews/2026-12-01-spaceflight-reference-projects.md)
explains what Zubspace and the other projects demonstrate.
The [spaceflight plan](SPACEFLIGHT.md) describes the LAN release.
The stages below extend it when load measurements justify the work.

The feature worktree measured 32 airborne WebSocket clients alongside an
eight-player ground room on an Apple M5 Pro. The five-minute run recorded 3.43 ms
p95 for the flight room and 11.05 ms p95 for the ground room. Ground publication
accounted for 9.02 ms p95 and averaged about 427 kB/s per client. The next
dedicated-host test should concentrate on ground replication and follow high
density through the same-fight workload. See the
[implementation log](reviews/2026-12-02-spaceflight-implementation.md) for
the fixture and metrics.

1. **Ship the shared game on the current stack.** Keep TypeScript, Pixi and
   WebSocket. Baseline flight and concurrent dungeon/farm rooms before
   raising admission limits. Track room-step time, long frames, queue
   depth, applied-input latency, bytes per recipient and durable write
   latency. Slice 1 measures 8 and 16 clients in the same active ground
   world before flight ships. Separate world serialization, delta generation,
   byte counts, and physics and FOV timing. Repeat under concurrent flight
   load. This identifies whether ground replication is the first constraint.
2. **Scale one dedicated host.** Add per-world interest bounds and snapshot
   tiers when the measured load needs them. If ground replication is a
   bottleneck, benchmark region revisions and per-recipient tile deltas
   while keeping collision and FOV authoritative. Stage headless runs at 32, 64,
   128 and up to 200 colocated pilots, with a separate mixed-world load at
   each useful rung. Record the largest measured passing workload and set
   admission headroom below it. Gate public browser testing on a working
   `wss:` join flow and exercise jitter, reconnects and slow recipients.
3. **Run multiple workers under one server.** Use existing world addresses
   as routing keys. A worker owns a room or a world instance, from an
   outdoor settlement to a MegaCorp floor, farm, port, or flight instance.
   Initially run a room on a single worker. Split worlds across workers
   when CPU profiles, density tests or scheduling contention require it.
   Keep one authoritative owner for each world and active pilot. Schedule
   active ground and flight work independently so a dense fight cannot
   consume the dungeon or farming budget.
   Route cross-worker landings as a durable handoff with a destination
   reservation, a source freeze and an ownership epoch. A repeat or
   failure either resumes the source or restores the committed destination.
   Test a crash and delayed message on both sides of that boundary.
   Introduce transactional pilot, market or handoff records only when
   those operations span independent workers or persistence commits.
4. **Add persistent public-world services after the dedicated gate.**
   Add shared account and ownership storage, a world/worker directory,
   admission and moderation controls, backups, and capacity telemetry.
   Use explicit instance boundaries for dungeons and optional high-traffic
   spaces. Preserve player-owned farms, local terrain, and durable markets
   per addressed world. A large population spread over many worlds does
   not establish capacity for the same population in one battlefield.
   If tests show a single flight world needs more capacity, measure
   spatial handoff costs before committing to live regional simulation.

A larger server should keep farming and dungeon play responsive while
flight is busy. Whole-room checkpoints are the LAN starting point.
Move to incremental durable state if checkpoint capture or writer lag
exceeds the agreed recovery and timing targets at measured room sizes. Profile simulation, replication, disk work and transport
separately. Consider a faster flight scheduler, packed encodings, or
replaceable WebRTC channels only for the bottleneck the data identifies.
Additional workers and public services are follow-on product work.
