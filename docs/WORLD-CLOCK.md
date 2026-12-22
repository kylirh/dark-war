# World clock

Every plane in a world session shares one date and time. The implementation is
`src/engine/core/world-clock.ts`.

- `getWorldTime(state)` returns the absolute day, fractional hour, phase, season,
  day of season and year. Farming, NPC schedules and presentation read this and
  never write to the clock.
- A day is 24,000 simulation ticks, or 1,000 ticks per hour. A season is 28 days
  and a year is four seasons. Change `WORLD_CALENDAR` to retune them.
- New worlds begin on day 0, spring 1 of year 1, at 08:00.
- Dawn begins at 05:00, day at 07:00, dusk at 18:00 and night at 20:30.

## Who advances it

The host advances the clock by simulated time. Nothing uses the wall clock, so
time never catches up after a save is closed or a room is empty.

| Mode    | Rate                                                                                    |
| ------- | --------------------------------------------------------------------------------------- |
| Offline | Follows the simulation scale, including rest and CTDM. Stops during pause and dialogue  |
| Flight  | Continues at the normal offline pace. The practice course does not count                |
| LAN     | One steady pace per room. Player count, active planes and a resting plane do not matter |

An online room passes one clock object to every plane. Empty planes stay frozen
but wake to the current date. `sim.nowTick` is per plane, so code that resumes on
wake must compare days and hours instead of counting ticks.

Saves, keyframes and deltas carry `clock.ticks`.
