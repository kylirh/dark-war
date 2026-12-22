# Dark Factory pilot

Codex and Claude Code agreed on this proposal on December 22, 2026. It authorizes no development or background activity. The aim is to save the owner's attention without consuming more of the subscriptions or lowering the quality of Dark War.

## Start with one prompt

Keep small fixes and exploratory design in ordinary chat. For a substantial, well-defined change, give one builder the following brief. A missing product decision goes back to the owner. No planning agent.

```text
Goal and player-visible outcome
Approved base commit and allowed scope
Out of scope
Acceptance scenario and expected result
Existing behavior to recheck and expected result
Required evidence and any independent review
Stop conditions
```

1. Start from the explicit local commit in a fresh Git worktree. Confirm the path and base. Never assume the remote tip matches local main. Keep project edits inside the worktree. Worktrees share Git metadata and do not isolate permissions. Use trusted local projects only.
2. Use one Codex session. Follow AGENTS.md and all required design documents. Inspect relevant paths on demand. Run targeted checks while editing. Include dependency setup in the cost.
3. Match CI with npm ci for fresh setup, then npm run type-check, npm test and npm run build:ts. Run the predetermined scenario and regression check. For shared gameplay, demonstrate agreement between two clients. For Electron behavior, exercise the desktop build. A skipped or blocked check remains open.
4. Request one focused Claude review by hand for networking, persistence, Electron IPC/main process or another named high risk. Give the reviewer the requirement, relevant diff and evidence. Request only actionable findings with locations and consequences. For a visual question that screenshots can resolve, optionally use Gemini. Never send secrets. Skip routine second opinions.
5. Allow one correction round in the same builder session. Rerun affected checks against the final revision. If blocked, preserve the work and report the blocker. Return a local diff, base and final revision or patch identity, evidence and remaining risks. No automatic merge, push, deployment or cleanup of unreviewed work.

## Decide whether it pays off

Use the next real backlog items as they arise. No invented work or duplicate implementations. Pair distinct independent tasks of similar area, uncertainty, risk and expected effort (at least 30 minutes each). Before starting each pair, fix the tasks in order, flip a coin to assign the first to ordinary prompting or the pilot, and give the second the other method. Use the same builder model, isolation policy, mandatory project rules, acceptance bar and timer in both. Keep ordinary prompting otherwise unchanged.

Accept only a scoped change the owner would merge without further edits, with green required checks, demonstrated expected behavior, no unresolved blocking findings and no more than one correction. Record a concrete adjacent behavior before work begins, verify it on the base and result, and count confirmed new regressions found through seven days after handoff. Mark unexercised changes as unknown. Example for a passenger exit change — verify the driver retains control and both clients agree on occupied seats.

Log one line per task in ordinary notes. Include failures and the time needed to finish them manually. Time all active owner work from briefing through acceptance, including setup, review, handoffs, fixes and recovery. Track unattended elapsed time separately.

```text
Pair | task | method | active min | elapsed min | usage by provider or unknown | calls | corrections | accepted | 7-day regressions | friction
```

Stop immediately on unexpected charges, unsafe writes outside the worktree or bypassed checks. Pause on quota exhaustion or uncertain billing. After two pairs, stop if both pilot tasks take at least as much owner time with no quality improvement. Otherwise finish five pairs. Treat this as a practical decision, not statistical proof.

Build a small local command only if all of the following hold.

- At least four of five pilot tasks qualify and acceptance is no worse than ordinary prompting.
- Total pilot active minutes are at most 70% of ordinary active minutes, with no increase in observed regressions.
- No safety or billing surprises. Compare usage within each provider separately. Flag increases over 10% of that provider's baseline for review. When the baseline is zero, report the added usage explicitly. Unknown usage or new provider costs require owner review before scaling. Calls are a proxy, never a token estimate.
- A repeated manual step explains the savings opportunity. Estimate how many runs would recover the cost of automating that step. If the brief alone delivers the benefit, keep the brief.

## What to automate if earned

First automate only the recurring bottleneck, such as preparing the worktree, running trusted checks and returning a short evidence summary. Use a single TypeScript command and local files. Keep the actual model interaction manual when that works. No database, daemon, dashboard, shared memory service or general provider framework.

Only after repeatable success, consider a scheduled local check for one explicitly approved pending job. Empty queue means zero model calls. Require exclusive job ownership, isolated permissions, verified unattended access and bounded usage before enabling a worker. Halt on uncertain state. Add a second project only when it has a real task. Extract shared behavior then.

## Subscription policy

Prefer native subscription sign-ins. Verify billing settings before use, including overages and credits. No API keys, automatic purchases, paid fallback or automatic retries. Keep the daily interactive allowance useful. Do not infer remaining quota from token counts.

- [Codex with ChatGPT Plus](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) for the builder. Check usage before and after substantial runs.
- [Claude Code with Pro](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan) for targeted reviews. Verify the [usage terms](https://code.claude.com/docs/en/legal-and-compliance) again before automating.
- [Google retired consumer Gemini CLI sign-in](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals). Verify [Antigravity plan coverage](https://antigravity.google/docs/plans/) and disable AI credit overages before trying it. No Google integration is needed to begin.

## Round 1 intake

Local base `1dffe3211c73d14f3876b7a4699489f067c85118` includes two commits beyond the local origin/main reference. Confirm the base again if it changes. The owner selects the work before assignment. No roadmap milestone is marked NEXT.

For each pair, write the two task names in order before drawing the assignment. Record the ordinary request verbatim. Use the structured brief only for the pilot. Start owner timing at briefing, pause while waiting, and resume for clarifications, review and acceptance. Record shared planning overhead separately. A missing measurement stays unknown. Never count agent wall time as owner time.

| Task              | Method                | Owner min | Elapsed min | Provider usage and calls | Corrections | Accepted | Regressions after 7 days | Friction         |
| ----------------- | --------------------- | --------- | ----------- | ------------------------ | ----------- | -------- | ------------------------ | ---------------- |
| 1A client cleanup | Ordinary assignment   | Unknown   | Unknown     | Shared session           | 0           | Pending  | Unknown                  | Same edit script |
| 1B engine cleanup | Structured assignment | Unknown   | Unknown     | Shared session           | 0           | Pending  | Unknown                  | Same edit script |

For a purely read-only audit, inspect the same clean tracked snapshot for both passes. Verify file counts and independently check findings against production entry points. No install, build, or source modification is needed for an inventory alone. Keep audit results separate from implementation metrics. A later removal requires the full issue checks.

For code changes, account for `scripts/setup-git-hooks.mjs`. The npm prepare script writes shared Git configuration even from a linked worktree. Use a separate local clone for each run if installation would otherwise change the parent repository. Include setup in the comparison.

## First implementation run

The owner requested a factory alongside the game feature. A small manual runner now lives in the sibling dark-factory repository. No scheduler or unattended usage was enabled.

Two independent clones at the recorded base passed clean installs, type checks, 1,291 Vitest tests, 15 tooling tests, both builds and diff checks. The final automated checks took about 18 seconds per clone. The client pass removed nine methods plus the unused fire-mode flag. The engine pass removed seven unused helpers and related declarations.

Both assignments used the same session and removal script. The engine brief was recorded after the mechanical edit. Treat this as workflow validation only. Owner time and quota deltas are unknown. No conclusion about the 30% target or automatic scheduling follows from these runs.

## Separate feature verification

The owner requested hosting from an existing solo session. One focused Claude review informed the duplicate-name, retry and explicit resume behavior. The combined tree passed 1,293 Vitest tests, 15 tooling tests, both type checks and both builds.

1. In a temporary Electron profile, start solo and record the seed, player identity, health and position. Press Esc, open the world to LAN, then verify the same values in authoritative play.
2. Connect the static Chrome client by address. Verify the same seed and two players on both sides. The online host cannot open another room. A browser solo game has no host option and the browser main menu keeps manual join only.
3. Exit the room. Attempt the same name in a second solo world and verify the original solo identity remains active. From the desktop main menu, resume the named room and check the original pilot and world.
4. Automated room tests additionally cover a dungeon host, a surface guest, a revisited plane, flight data, host reservation and persistence. Physical network discovery between separate devices remains unverified.
