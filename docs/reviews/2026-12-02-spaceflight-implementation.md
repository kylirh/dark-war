# Spaceflight implementation and validation

The playable feature was developed on `feature/spaceflight` and merged into
`main`. Start a new game and follow the spaceport signs near MegaCorp. The
first 100 coins buy any one of the six hulls. The freight desk offers the free
greenhouse delivery. The flight destination selector and system chart show
Baddlar, Jenivice, Xennon, Lantern Relay, and Switchyard.

## Slice commits and external review

| Slice                        | Commit     | Review outcome                                                                                                                                                                                                                |
| ---------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Flight practice              | `9685923a` | Verified input isolation, fixed-step interpolation and the Chromium practice loop.                                                                                                                                            |
| Hangar and pilot persistence | `c7a16fba` | Preserved pilot progress on terrain reset, corrected first-write gating and socket recovery, and added coverage for the real ground action.                                                                                   |
| Offline flight               | `768edf9d` | Fixed stale terrain on same-world landing and staged save hydration before replacing the active session.                                                                                                                      |
| LAN flight                   | `e8ee112e` | Increased sample lead, replayed held controls across gaps, guarded transfer epochs and baselines, and tested late packets and host parity.                                                                                    |
| Combat                       | `0d9e7807` | Made throttled keyframe recovery eventually publish, replaced the sequence-gap lockout, and added repeat encounters and renewed threat windows.                                                                               |
| Jenivice trade and repair    | `44ff5082` | Verified the greenhouse edit survives save and load, restored Baddlar as rescue fallback and fixed flight focus after destination selection.                                                                                  |
| Full system                  | `b68b7c09` | Preserved real hull condition through practice, preserved suspended pilots' freight on room reset, closed indefinitely stalled flight sessions, and guarded wreck ownership and tow completion. Follow-ups are in `1f82ec91`. |

Claude Sonnet reviewed a fixed patch for each slice through the read-only CLI.
Observed false positives included claims that the normal landing path skipped
a ground keyframe and that the client predicted scoop effects. The server
forces the landing keyframe, client replay integrates motion, and salvage
transfers happen on the host.

The final read-only pass reported no demonstrated blocker. Inspection
confirmed that fractures replace geometry under new IDs, a geometry-only
revision queues an object update, and all mode keyframes carry live rocks.
Disconnect removal replaces the ship array, so the ongoing iteration remains
valid. Rescue now recovers freight to port if the bounded wreck field is full.

## Functional checks

- The client and server type checks passed. The full automated suite passed
  with 1,180 Vitest tests and 14 Node tests. Desktop and static web builds
  passed.
- Chromium covered the practice controls, purchasing, firing, saving in
  flight, reloading the exact aircraft, landing at all five destinations and
  relaunching from each away port. Eight isolated Chromium profiles connected to
  one WebSocket room. Four resumed in flight and four resumed on foot.
  Flight controls updated the authoritative pose, one pilot landed, another
  reconnected in flight, and a ground client remained active.
- Electron covered the same ship purchase and Jenivice loop using native
  save-slot storage, plus startup and shutdown of the embedded LAN host.
- Automated tests cover per-pilot demand, stale market totals, unique courier
  payouts, greenhouse restore, reachable consoles, airborne cargo custody,
  asteroid fragmentation, wrecks, protected practice, validated binary
  frames, shared host motion, and simultaneous landings. The LAN test also
  stalls one recipient and checks the next baseline. The checkpoint writer
  test injects a failed revision and verifies that a later retry can commit.

## Main integration

After the merge, both type checks, 1,187 Vitest tests, 14 Node tests, and
the desktop and web builds passed on `main`. The Chromium destination tour,
eight-client LAN smoke, and Electron native save and host smoke also passed.

## Load measurement

Run `npx tsx tools/spaceflight-ground-load.ts` for the ground baseline.
Run `npx tsx tools/spaceflight-mixed-load.ts 300` for concurrent room load.
It uses real local WebSockets and decodes the flight stream with the game
codec. The synthetic flight pilots use extra hull health to stay airborne
for the entire run. The fixture has 150 rocks, 24 NPCs and a separate
eight-player ground room.

Five-minute sustained run on an Apple M5 Pro, with 5,837 sampled cycles per
room and a peak of 248 simultaneous projectiles:

| Measurement                          |      32 flight pilots |        8 ground players |
| ------------------------------------ | --------------------: | ----------------------: |
| Room cycle p50 / p95 / p99           | 2.38 / 3.43 / 4.84 ms | 9.76 / 11.05 / 13.20 ms |
| Flight simulation p95                |               1.36 ms |                         |
| Publication p95                      |               1.99 ms |                 9.02 ms |
| Received bytes per client per second |                71,994 |                 427,012 |
| Updates per client per second        |                 19.45 |                   19.45 |
| Cycles over 50 ms                    |                     0 |                       0 |
| Maximum queued bytes observed        |                     0 |                       0 |

The sustained run received 187,424 binary flight frames with zero decode
failures. A 35-second follow-up also exercised a seeded working crop and
harvest command in the occupied ground room. It reached 250 projectiles,
3.61 ms flight-room p95 and 11.17 ms ground-room p95, with zero cycles over
50 ms in either room. The earlier isolated ground baseline reached about 412 and
622 kB/s per client at 8 and 16 clients. These measurements cover local
transport and the named fixture. Arena sizing under WAN latency and higher
populations belongs to the dedicated-host scaling gates.

## Hull balance

`npx tsx tools/spaceflight-balance.ts` runs the 15 hull pairings at three seeds
and both starting sides in brawl, kite, and escape policies, with stock and
fitted configurations. It exercises six distinct handling and weapon
profiles. Dromvok has the largest hold and the weakest scripted escape
record. Tarkoz and Vyssaro lead the stock escape fixture. Tarkoz won 40 of
60 stock duels in this screening, which makes its linked burst the first
matchup to check with human pilots. The other hulls reached 36 or fewer
stock duel wins. Scripted results are sensitive to when the pilot steers,
switches utilities and chooses to retreat.

## Remaining release validation

The feature is available for human playtesting. Capture actual pilot feel and
fit choices, especially the Tarkoz burst in prolonged engagements. The
same-fight WAN gate, distributed public hosting, forced OS-crash testing and
an instrumented human frame-time run remain open. See the
[verification gates](../SPACEFLIGHT.md#verification-and-balance-gates) and
[scaling sequence](../SPACEFLIGHT-SCALING.md).
