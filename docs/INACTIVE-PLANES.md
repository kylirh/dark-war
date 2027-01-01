# Inactive planes and catch-up (#73)

This audit covers the implementation at e7bd1fa4. [World clock](WORLD-CLOCK.md)
describes the shared calendar (#72). A calendar change alone does not call a
ground system. The rows below describe code paths. Manual trials are pending.

## What advances today

“Ground step” means `stepSimulationTick` in
`src/engine/systems/simulation/tick.ts`. It updates steering, explosives,
effects, commands and events, calls farming and port demand, then increments
`sim.nowTick`. Physics also has frame updates outside this function.

| Situation                    | Calendar                            | Ground work and catch-up                                                                                                                                                                                              |
| ---------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Solo pause or dialogue       | Paused                              | No regular steps. Dialogue has a separate command path. Immediate action handlers outside dialogue can invoke a ground step without advancing the date.                                                               |
| Solo rest or CTDM            | Follows scaled time                 | Accelerated or slowed steps on the current plane only. No scan of other planes.                                                                                                                                       |
| Solo stairs or portal        | Same session date                   | Stored terrain and entities receive no updates. The destination uses the same simulation counter. Returning restores entities without replaying elapsed steps.                                                        |
| Solo flight                  | Normal offline rate except practice | Flight steps instead of ground. No ground backlog is accumulated by that branch.                                                                                                                                      |
| LAN with occupants           | One normal increment per room step  | Each occupied plane steps once through its own accumulator, possibly doing several simulation ticks. Rest accelerates that plane only when all living players there rest. A client menu does not suspend the room.    |
| LAN empty plane or migration | Follows the room                    | Zero players skips the plane. Occupancy is checked while iterating worlds. Hole falls are resolved afterward. Same-step migration across other routes needs a dedicated test.                                         |
| Last disconnect or reconnect | Normally stops when empty           | An unprotected non-practice ship can remain active for 240 flight ticks. The room clock continues during that grace period even without clients. Ground still requires occupants. Reconnecting can reclaim the pilot. |
| Saved game or room restart   | Restored from save or checkpoint    | No offline elapsed-time replay in the load path. Persistence depends on the saved fields and a successful checkpoint. Unsaved rooms have no restart guarantee.                                                        |

### Evidence and limits

- `src/client/main.ts` — `DarkWar.update`, `runOfflineDialogueCommand` and
  the immediate `stepSimulationTick` calls. `src/client/systems/flight-session.ts`
  provides `FlightSession.step`.
- `src/engine/core/world-transition.ts` resolves landings in `resolveWorldLanding`.
  In `src/engine/core/game.ts`, `saveCurrentLevelSnapshot` and
  `applyLevelSnapshot` swap world data and non-player entities. Neither
  switches the simulation counter. Effects are absent from the level
  snapshot, so individual effect lifetimes across transfers need testing.
- `server/multiplayer-server.ts` — `RoomSession.step`, `stepWorld`,
  `stepFlightWorld` and `disconnectedFlight`. Flight integrates elapsed
  time with debt capped at eight flight steps. This is separate from the
  room calendar. The constructor restores clock ticks from the first saved
  world. See `loadRoomCheckpoint` in `server/room-checkpoint.ts` and solo
  promotion via `importOfflineRoom` in `server/offline-room.ts`.
- `src/engine/systems/simulation/farming.ts` — `tickFarming` advances plots
  after accumulating a simulated second on their plane. No calendar replay.
  `src/engine/flight/port-services.ts` — `tickPortDemand` refills demand for
  pilots at a trading port. Its fractional counter uses a player-keyed
  WeakMap. Do not assume it survives reload. No general weather or business
  scheduler was identified in the ground tick. Broader behavior is unverified.

## Highest risk and proposed checks

Solo snapshots freeze entities while their absolute deadlines can age.
Compare `canActorAct` in `src/engine/systems/simulation/sim-helpers.ts` with
the LAN occupancy guard. A monster whose `nextActTick` was in the future
could act immediately on solo return while an empty LAN plane would still
owe the delay. Verify before choosing per-plane counters or rebasing deadlines.

Existing coverage includes the shared room rate, empty room and restore in
`server/world-clock-room.test.ts`, sparse crop persistence in
`src/engine/systems/simulation/farming.test.ts`, and occupied demand refill in
`src/engine/flight/port-services.test.ts`. These do not establish parity for
every inactive system.

1. Solo, record a watered plot, its fractional ticks, a monster deadline,
   an explosive and the current tick at a breakpoint before leaving. Rest
   downstairs for a day, then compare immediately on return and after one
   step. Repeat with pause, flight and save/reload. Compare to a control
   that stays on the surface.
2. LAN, split two clients across planes. Move both off the surface, sample
   both counters, then return both in one room step. Record calls per plane
   and plot changes. Repeat with a disconnect and checkpoint restart, then
   with the last pilot outside protected airspace through the grace window.
3. Proposed acceptance test for #73 — instrument a fake periodic task,
   assert zero work for empty planes and one normal update on wake with no
   burst after a long gap. Preserve flight safety. Runtime enforcement and
   migration tests remain open.
