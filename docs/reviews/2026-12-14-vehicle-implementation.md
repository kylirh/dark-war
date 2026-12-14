# Shared Taurus implementation review

December 14, 2026 · Branch `feature/vehicles` · Base `2732c9e2`

Merged into `main` at `17fc6823` after incorporating upstream through
`16d71a91`. Integration checks passed with 1,212 Vitest tests, 14 Node tests,
both type checks and the desktop and static web builds.

## Play the slice

Start a new Baddlar game. Ask Marda for a hovercar kit beside the MegaCorp entrance (15, 56). Follow the path east to the SALVAGE sign west of the Park Workshop. The broken green Taurus is at (41, 63). Interact once to spend the kit and again to board. The default bindings are **O** for Interact, **W/S** for forward and reverse, **A/D** to steer and **Space** to brake or drift. Stop on land before exiting. Revisit Marda after a breakdown. If the car is wedged, leave it empty for ten seconds and choose **Reset stuck Taurus** in the game menu.

## Review record

Each round used a fixed staged implementation diff, the design, the five product requirements, verification results and the disposition of earlier findings. Claude Code ran in print mode with no tools, no MCP servers and no saved session. Codex ran the tests, inspected the results and made edits. Git tree IDs identify the accepted snapshots. The reviews used text diffs. Codex inspected the binary art and rendered game separately.

| Slice                | Commit     | Accepted tree | Claude verdicts        | Resolution                                                                                                                                                                                                               |
| -------------------- | ---------- | ------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0 · Handling         | `789e4358` | `7dfc2a61`    | Accept                 | Shared motion, Vite practice run and drift, stopping, water and wrap tests.                                                                                                                                              |
| 1 · Find and fix     | `183c71d1` | `ca2cc8e9`    | Accept                 | Fresh surface, free dialogue choice, offline repair and drive. Kit persistence received additional coverage in slice 2.                                                                                                  |
| 2 · Crash and repair | `2e5fa1a0` | `fc48a157`    | Revise, revise, accept | Confirmed mineable structures, preserved unrelated layers, tested protected tiles, required closing motion from the car and verified Marda after surviving and lethal impacts.                                           |
| 3 · LAN              | `2d25c62a` | `92bcbf8d`    | Revise, revise, accept | Separated real host ticks from simulation time for requests, made the disconnect seat guard explicit and separated the input resend clock from prediction time. Verified stair arrivals after narrowing the spawn check. |
| 4 · Polish           | `4b2f71d7` | `2f1ec1ca`    | Accept                 | Checked final art, motor sound code, HUD and camera, portal protection, four safe landings and Marda’s return when cut off.                                                                                              |

Codex and Claude accepted each slice with zero open blockers. The commit hook formatted the asset generator array and removed a trailing blank line in the art README after slice 4 approval. The committed tree `7519d8c9` has identical code, art and configuration values.

## Verification

- 1,204 Vitest tests and 14 Node tests passed. Both type checks, asset generation, the desktop client and server build, and the static web build passed. Vite warned about a missing dependency source map for `check2d`.
- Chromium and Electron used keyboard input with test positioning near Marda and the car. Both granted a kit, repaired, boarded, drove through the gate, braked and exited. The embedded Electron server started and its first ground keyframe contained one vehicle. A second Chromium run started the repaired car at 10 condition, reversed into the south fence, unloaded the driver, replenished the kit with Marda, repaired at the crash site and reboarded at 100.
- Eight isolated Chromium clients joined one localhost room with seeded positions. Four boarded. The fifth saw **Car full**. The driver accelerated and stopped. The first passenger took over when the driver exited. Automated room coverage includes simultaneous repairs, stale input, moving admission, disconnect, timeout and restart with players on foot.
- On the practice course the car reached 480 px/s on pavement and 264 px/s in shallows. Straight braking from full speed took about 85 px. A 1920 × 1080 Chromium drive sampled 142 animation frames with median and p95 intervals of 16.7 ms. These are short local measurements. Camera comfort and handling still need player feedback.

### Five-minute LAN measurements

Local WebSockets with a fixed surface seed, a parked working car for the walker baseline, and four clients in the same car repeatedly accelerating and reversing for the driving run. Remaining clients walked nearby. The runs overlapped other local checks. Values include server state publication. Bytes are received per client per second. Misses count cycles at or above 50 ms.

| Clients | Riders | p95 ms | p99 ms | Bytes/s | Peak queued bytes | Misses |
| ------: | -----: | -----: | -----: | ------: | ----------------: | -----: |
|       8 |      0 |   9.49 |  12.47 | 418,833 |                 0 |      1 |
|       8 |      4 |   9.67 |  12.78 | 430,878 |                 0 |      1 |
|      16 |      0 |  19.56 |  35.95 | 611,689 |                 0 |     27 |
|      16 |      4 |  19.80 |  32.49 | 620,876 |                 0 |     16 |

Host p95 increased by 1.9% and 1.2%. A separate one-minute 16-client driving run recorded zero misses, 19.74 ms host p95 and 22.30 ms p99. Ground physics including collisions took 0.35 ms p95 and 0.48 ms p99. Publication accounted for 28.56 ms of the slowest 32.45 ms cycle. These samples cover the LAN implementation during slice 3. They exclude later presentation and recovery refinements.

## Playtest boundaries

One shared car, no follow-on objectives. Ground protocol 32 requires matching builds. Use a fresh world for the yard. The native Aseprite sheet includes eight heading studies. Production uses continuous nearest-neighbor rotation so the nose follows steering and collision orientation. A separately hand-drawn 16 or 32 heading set, a physical multi-machine network trial and subjective handling evaluation remain untested.
