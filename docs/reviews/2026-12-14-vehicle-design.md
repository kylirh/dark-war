# Shared Taurus design review

**Accepted by Codex and Claude on December 14, 2026.** Both reviewed the
[vehicle design](../VEHICLES.md) and the [roadmap section](../ROADMAP.md#surface-vehicle-expansion).
The scope was the salvage yard, Marda's repair supplies, free driving, one
four-seat car per world and impact damage. Gameplay verification belongs to
the [implementation slices](../VEHICLES.md#implementation-sequence).

| Round | Claude | Codex assessment and action                                                                                                                                                                     |
| ----- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Revise | Keep Marda's kit option available after impacts or death. Give passengers a safe way out when stopped over water or blocked in.                                                                 |
| 2     | Revise | Door access alone cannot prove the car can move. Allow the empty car to return to the yard at its current condition. Keep Marda on the surface and return her home when a follow target leaves. |
| 3     | Accept | Clarify that a passenger's timed emergency exit can proceed while moving. Give builders feedback when the car blocks a terrain edit. Resubmit the edited draft.                                 |
| 4     | Accept | Verified all five requirements against the same snapshot. No open design blockers.                                                                                                              |

During implementation, distinguish ordinary exits from forced exits and
check the next swept car footprint when placing a passenger on foot. Playtest
the proposed damage bands, exit delays and handoff to the longest-seated
passenger. Keep the first entrant rule whenever the car is empty.

The [review cycle](../VEHICLES.md#codex-and-claude-review-cycle) ran with
Claude's tools disabled. The final snapshot SHA-256 was
`fc30b265aa7c943fd8e74034e89a64e8f6f4ee2d8eae981085cf7140116293a7`.
Hash the UTF-8 contents of `docs/VEHICLES.md` followed by the text between
`## Surface vehicle expansion` and `## Deferred work` in `docs/ROADMAP.md`,
including the intervening newlines and excluding both headings.
