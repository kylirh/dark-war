# Daily Curation Log

Appended by the daily routine (`.claude/routines/daily.md`). Newest last.

## 2026-09-19

**Merged:** #283 `test(simulation): cover monster self-healing interval and hp cap` —
`selfHeals` had no coverage; mutation-checked (interval and hpMax cap each fail
the test when broken). #282 `refactor(simulation): consolidate deterministic
command sorting` — the two comparators were byte-identical, so the extraction is
behavior-preserving. #281 `docs(adr): propose data-driven content registries`,
after rewriting two of its three claimed costs. #280 `fix(a11y): restore focus to
the opening control when dialogs close`, after supplying the oracle it lacked and
fixing a hole.

**Closed:** #284 `fix(world): enforce strict orthogonal traversals`. The oracle
does not hold. `canTraverse` is documented as "can cross directly between
neighboring cells", and both `pathfinding.ts:97` and `ai.ts:135` expand an
**8-connected** neighborhood and gate each step on it. Manhattan makes every
diagonal return `false`, silently turning click-to-move and monster pathing
4-directional: measured on an open plane, `(0,0)->(5,5)` goes from 6 steps to an
11-step staircase. `Physics.ensureTerrainBoundary` only ever passes east/south,
so nothing actually wants diagonals rejected.

**Found in main:** two things, both in what landed today, both in the Phase 2
pull request.

1. `restoreFocus` guarded with `document.body.contains(opener)`, which answers
   "is it in the document", not "can it take focus". A control inside a dialog
   hidden while another was open is still contained, but `display: none` and
   `disabled` both make `focus()` a silent no-op that leaves focus on `<body>` —
   the exact stranding the module exists to prevent. Now attempts the focus and
   verifies it landed.
2. `sortCommandsDeterministically` had no test. Its `actorId`/`id` tie-breaks are
   load-bearing for netcode and RNG determinism, and dropping either broke no
   test. Now covered, mutation-checked against all three levels.

Also added the exhaustiveness trade-off missing from ADR 0005: `Record<ItemType,
ItemDef>` gives compiler-enforced registry completeness today (verified: a new
enum member with no entry yields `TS2741`), and Option 2 would remove it.

**For next time:**

- **The diagonal-traversal change keeps coming back.** #284 today, and #275,
  #270, #268 before it were all closed unmerged. That is four rejections of the
  same edit. It is a movement **design** question, not a bug; do not re-review it
  from scratch. Related unmerged branches still on origin: `fix-cantraverse-wrapping-*`,
  `fix/world-wrap-traverse-*`, `fix/world-plane-wrap-*`.
- **Re-check the diff immediately before merging a Jules pull request you have
  commented on.** On #280 the integration answered my review by pushing a commit
  that reverted it _and_ deleted #283's already-merged test, because the branch
  had dropped its merge of `main`. Merging would have silently reverted landed
  work, and **CI was green on it** — the suite cannot notice its own tests going
  missing. It was a normal commit, not a force-push, so it was correctable
  forward.
- **Jules log entries keep carrying wrong dates:** #284 wrote `2025-02-15`, #282
  `2024-05-18`, #280 `2026-10-24` (in the future). Corrected on the merged ones.
  Worth fixing in the prompts.
- #281 is not a re-run of #278, which a previous run closed. #278 rested on a
  `types.ts` merge-conflict claim the history contradicted; #281 rests on the
  dialogue relational-integrity gap documented verbatim in
  `dialogue-defs.test.ts`. I removed the merge-conflict claim before merging.
- `npm ci` before trusting `type-check` here: the sandbox had TypeScript 6.0.2
  installed against a lockfile pinning 5.9.3, which fails `main` with a bogus
  `TS5107`. That is the environment, not a red `main`.
- Remote branch deletion is unavailable to this routine (blocked before reaching
  GitHub). Ten merged branches are listed in the run summary for a human.

## 2026-09-21

**Merged:** #292 `perf(net): replace json stringify with structural equality in
state deltas`, after reproducing the measurement and adding the coverage it
lacked. #293 `fix(a11y): add aria-pressed state to character modal toggles`,
as-is. #295 `docs(adr): propose runtime validation for untrusted inputs`, after
correcting a false citation and adding a third option.

**Closed:** #294 `fix(world): reject diagonal traversals in world plane`. Fifth
proposal of the same one-line Manhattan edit after #268, #270, #275, #284. Its
oracle was circular — the "failing test" was one the pull request itself added
asserting the new behaviour.

**Found in main:** nothing defective in the newly merged code. The Phase 2 pull
request closes the coverage gap that reviewing #294 exposed.

**For next time:**

- **The diagonal-traversal edit is now pinned, so it should stop coming back.**
  The reason it kept looking plausible is that nothing covered the contract:
  the whole 834-test suite passed with `canTraverse` switched to Manhattan, so
  every one of the five pull requests could truthfully say "npm test passed."
  `world-plane.test.ts` and `pathfinding.test.ts` now fail under that mutation
  (verified). A sixth proposal should now fail CI rather than need review. Note
  `FlatTileSource.canTraverse` ignores direction entirely, so the pathfinding
  test had to use a `WorldPlane` — a `FlatTileSource` test cannot catch this.

- **An integration push reverted review corrections again — second time.** On
  #292, `e28b98e6` deleted all eleven tests added during review and restored the
  log entry's unscoped claims, leaving the perf change itself untouched. **CI was
  green on it**, because a suite cannot notice its own tests going missing. #280
  did the same on 2026-09-19 and additionally deleted an already-merged test.
  Both were normal commits and correctable forward. Keep re-checking the head
  immediately before merging; a green check on a Jules branch you have
  commented on is not evidence the corrections survived.

- **Second ADR in a row with a citation defect.** #295's 2026-08-30 bullet said
  a numeric `name` field bypassed escaping and crashed the server list.
  `.jules/sentinel.md` says `name` and `host` _were_ escaped and the hole was in
  `phase`/`players`/`maxPlayers`; the 2026-09-02 entry records that exact
  numeric-`name` case as already hardened, asserted by
  `discovery-packet.test.ts:92`. #286 misattributed `invariant.md` entries to
  `bolt.md`. Verify ADR citations against the logs rather than reading them.

- **Bolt's measurement held this time,** which is worth recording after two
  entries whose headline multipliers did not. ~2x reproduced independently
  (637ms to 303-368ms). The framing did not hold: "server tick delays" and
  "massive GC churn" were never demonstrated, and at a realistic ~150 entities
  the saving is ~120us against a 50ms tick. Scoped in `.jules/bolt.md`. When
  reviewing a Bolt entry, check whether the benchmark shares object references
  between baseline and next — the identity short-circuit makes a fake 16x.

- **`.claude/routines/daily-log.md` is also created by #285**, the unmerged
  Phase 2 pull request from 2026-09-19, which carries that run's entry. Whichever
  lands second needs a trivial merge of the two entries. #285 is still open and
  is not a Jules pull request, so this routine left it alone.

- **Branch deletion is still unavailable.** Thirteen merged branches remain on
  origin; `git push origin --delete` answers "Everything up-to-date" and deletes
  nothing. Listed in the run summary for a human.

- **Pre-existing, deliberately not fixed:** `game-menu.ts:469` and `:1231` query
  `document.querySelectorAll("[data-zoom-value]")` document-wide, while
  `CharacterModal` builds its own buttons with that attribute. With both in the
  DOM, GameMenu's sync reaches into the character modal's zoom buttons. Not
  touched by any pull request in this window.

## 2026-09-23

**Merged:**

- **#303** `refactor(simulation): consolidate portal transition checks in commands` —
  Janitor. Real duplication: `resolveDescendCommand` and `resolveAscendCommand`
  had identical portal-lookup bodies. Fixed on the branch before merging: the
  extracted helper returned `string | undefined` while being named for a portal,
  and both call sites used a falsy check on it; it now returns
  `WorldPortal | null`. Also replaced `any` parameters on the new
  `fireReloadCommand` test helper with real types.
- **#301** `docs(client): document retromodal focus management contract` —
  Scribe. The constructor comment at `retro-modal.ts:45-53` explained what the
  component deliberately does not do, but never the caller's obligation, and as
  an inline comment it never reached IntelliSense. Fixed on the branch: the
  contract as written said to capture the opener before _every_ `show()`, which
  is the trap. Callers must skip the capture when the dialog is already open
  (`game-menu.ts:1462-1464`).

**Closed:**

- **#300** `fix(engine): prevent invalid diagonal cell traversals` — the **eighth**
  proposal of the identical `Math.max` -> Manhattan edit in
  `WorldPlane.canTraverse`, after #268, #270, #275, #284, #288, #294, #298.
  The 8-connected neighbourhood is deliberate: `pathfinding.ts:80-108` and
  `ai.ts:133-148` both expand all eight neighbours and gate each step on
  `canTraverse`. Measured directly rather than argued — on an open 8x8 plane,
  `findPath (1,1)->(5,5)` goes from 5 diagonal steps to a 9-step L-shaped
  detour. The body's claim that AI pathfinding was "audited and determined safe"
  is false.
- **#302** `docs(adr): propose extracting simulation pipeline limits` — Architect.
  Oracle fails. The Context claimed there is "no uniform mechanism for ...
  logging"; both sites already `console.error` (`events.ts:70-72`,
  `tick.ts:90-94`). Its headline benefit — per-build-variant tuning of
  `MAX_EVENTS_PER_TICK` / `MAX_COMMANDS_PER_TICK` — contradicts
  `ARCHITECTURE.md:25-26` ("The same engine runs offline, in the Electron
  client, and on the authoritative server") and would break determinism, since
  `tick.ts:89-94` truncates before sorting so which commands survive changes the
  resulting state.

**Found in main:** the descend/ascend command path had **no test coverage at
all**. Making `getTransitionPortal` return `null` unconditionally — which
disables every stairway in the game — left all 845 tests passing. So did
dropping the `"No stairs here."` alert, the player-kind guard, and the
`descendTarget = undefined` reset. #303 made this sharper by routing both
commands through one helper. Covered by `level-transitions.test.ts` in this
pull request.

**For next time:**

- **Stop re-reviewing the diagonal-traversal edit.** Eight closes. It is a
  product decision about how the game moves, not a defect. #296 (open) pins the
  contract; landing it would end the cycle at the source. Until then, close on
  sight and cite this entry.
- **`npm test` passing proves little about `canTraverse` and proved nothing
  about descend/ascend.** Both were entirely uncovered. Treat a bot's "tests
  pass, no regressions" as unverified for these paths.
- **Believe:** branch deletion is blocked in this environment. `git push origin
--delete` fails identically on every branch (remote hangs up). Attempt once,
  list the rest, move on. `delete_branch_on_merge` does work for most merges,
  but `refactor-simulation-commands-6932021227322539262` survived its own merge
  this run — a human can remove it.
- **Check:** the repo's commit-msg hook (`scripts/validate-commit-message.mjs`)
  rejects _any_ uppercase in the whole message, including inside identifiers and
  URLs. A `Claude-Session:` trailer cannot be committed here. Write commit
  bodies fully lowercase.
- **Not acted on, no oracle:** `tick.ts:89-94` truncates `aiCommands` _before_
  `sortCommandsDeterministically`, so overflow drops commands in generation
  order rather than lowest-priority-first. Arguably the wrong order, but nothing
  shows the 1000 limit is ever reached.

## 2026-09-25

**Merged:** #309 `fix(net): round-trip levels through state delta compression`
and #310 `docs(adr): propose deterministic simulation budgets`. Both needed
corrective commits first.

#309's oracle holds — reverting only `src/net/state-delta.ts` and keeping the
new test reproduces the failure. Two things are worth believing about it rather
than re-deriving:

- Its body frames this as a live multiplayer bug. It is not. The server migrates
  players between separate `LevelWorld` games via `detachPlayer` /
  `attachExistingPlayer` and never calls `Game.descend()` / `ascend()`, which are
  the only callers of the private `saveCurrentLevelSnapshot()`. A server-side
  `Game` therefore keeps `levels` empty and serializes `[]`. It was merged as a
  contract fix — `state-delta.ts:16` already named `levels` as a delta-carried
  field — not as a bug fix. The added comparison is free in the hot path for the
  same reason (`shallowJsonEqual([], [])` exits on the length check).
- Its claim that no other `SerializedState` field is omitted checks out. `sim`,
  `effects`, `sounds`, `alerts` and `callouts` are absent from the optional-field
  handling because they are _required_ on `StateDelta` and sent every delta, per
  the comment at `state-delta.ts:72`. Do not "fix" those.

Corrections pushed: the learning-log heading was a literal `$(date +%Y-%m-%d)`,
and the round-trip test was equally satisfied by assigning `delta.levels`
unconditionally, which would have put every visited level on the wire each tick.

#310 asserted that both safety limits "stop and defer the rest to the next
tick". True for events, false for commands — `tick.ts:89-95` truncates
`aiCommands` outright and `generateAICommands` rebuilds the list next tick, so
the excess is dropped, not queued. The Consequences section had inherited the
error. Corrected, and recorded the cost it had missed: truncation runs _before_
`sortCommandsDeterministically`, so the surviving 1000 are the earliest
generated, not the highest priority.

**Closed:** nothing. Only two Jules pull requests were open and both were
salvageable. No duplicate groups this run.

**Found in main:** one real defect, in the Phase 2 pull request. Pressing
ascend while standing on a _downward_ staircase moved the player deeper.
`getTransitionPortal` accepted any portal of kind stairs/ladder/cave-mouth/door
for both commands, so `resolveAscendCommand` happily took the down-stairs'
portal and `Game.ascend()` followed its destination. Reproduced at depth 1 after
a round trip to depth 2 (the destination snapshot must be resident, or
`Game.ascend()` bails on the missing snapshot and masks it). Fixed by rejecting
a portal whose depth change opposes the command.

**For next time:**

- The direction guard deliberately exempts portals whose destination has no
  depth (`depthForWorldAddress` returns `null` for `caves` / `settlement`) and
  portals on the current depth. The outside cave mouth and workshop door are
  both depth 0 and are entered through these same two commands, so a strict
  `>` / `<` check without those exemptions breaks them. There is a regression
  test for exactly that; do not "simplify" it away.
- The wrong-direction case reuses the existing `"No stairs here."` alert, which
  reads oddly while standing on stairs. New player-facing copy is a product
  decision and was left alone — same conclusion #304 reached about the ascend
  wording. Stop re-reporting it as a defect.
- `.claude/routines/daily-log.md` is created by four open pull requests now
  (#285, #296, #304, and this run's). Whichever lands second onwards needs a
  trivial merge of entries. Earlier entries were not copied in, since that
  content belongs to pull requests still awaiting review.
- Branch deletion is still 403 from this environment, and so is
  `git push origin --delete`. Pushing commits works. One throwaway ref,
  `claude/push-capability-test-20260925`, was created by the routine's mandated
  push test and could not be deleted; a human may remove it.

## 2026-09-30

**Merged:** #326 `refactor(engine): consolidate duplicate game state init logic`
— extracts the ~25 lines of `GameState` boilerplate shared by
`createInitialState`, `reset`, and `deserialize` into `createBaseState`.
Corrected on the branch before merging (see below).

**Closed:**

- **#324** (diagonal traversal) — the **twelfth** proposal of the same one-line
  narrowing of `WorldPlane.canTraverse` from Chebyshev to Manhattan. Previously
  #263, #268, #270, #275, #284, #288, #294, #298, #300, #315, #320.
- **#325** (wake resting player) — a re-proposal of #321, closed the day before
  with the same stated root cause. Also shipped a 1918-line
  `commands.ts.orig` merge artifact and changed no test.

**Found in main:** nothing defective. The 24-hour window was exactly #326.

**For next time — things a later run should believe without re-deriving:**

1. **`WorldPlane.canTraverse` is deliberately 8-connected.** Both pathfinders
   (`utils/pathfinding.ts`, `systems/simulation/ai.ts`) expand all eight
   neighbours and gate each step on it. Narrowing it to Manhattan silently
   makes click-to-move and monster pathing four-directional. Verified again on
   2026-09-30: with the Manhattan change applied to `main`, **all 97 files /
   852 tests still pass**. "npm test passed" is therefore worth nothing on this
   predicate, which is exactly why the bots keep proposing it. #296 pins the
   contract and would end the cycle; it is still open.

2. **The `REST_TIME_SCALE` leak does not exist.** All three assignments are
   gated on `player.resting`, and `stopPlayerResting` resets both `timeScale`
   and `targetTimeScale` synchronously. Whether an action _should_ interrupt
   rest is a product decision, not a defect. Re-checked on 2026-09-30; the code
   is unchanged since #321 was closed.

3. **There is no `.jules/world.md` or `.jules/alpha.md` learning log.** That is
   the direct cause of 1 and 2 recurring: those bots have nowhere to read their
   own rejections from. #323 adds `world.md` and is still open. Until one lands,
   expect both to be proposed again.

4. **Pin `expectedHeadSha` on every merge.** The 2026-09-25 run lost #309 to a
   stale squash that merged an out-of-date view of #310's branch. #326 was
   merged with the SHA pinned and verified afterwards
   (`git diff origin/main <branch-tip>` empty).

5. **The commit-msg hook rejects any uppercase character anywhere in the
   message**, trailers included (`scripts/validate-commit-message.mjs`). A
   `Claude-Session:` trailer cannot be added locally without failing it, since
   lowercasing the URL breaks the link. Squash-merge titles set through the API
   bypass the hook, which is why `main`'s history contains mixed-case bodies.

6. **Branch deletion still 403s.** `git push origin --delete` fails with HTTP
   403 and the `mcp__github__*` toolset has no branch-deletion tool. 39 merged
   branches are deletable and could not be removed; 56 unmerged leftovers from
   closed pull requests must be left for a human either way. One attempt is
   enough to confirm — do not retry.

## 2026-10-01

**Merged:** #330 `perf(net): replace object.keys traversal in state delta equality`
and #329 `refactor(test): consolidate duplicate monster pickup and vending setup`.
Both were corrected on their branches first.

**Closed:** #328 (interrupt rest on non-WAIT command) — the **third** proposal of
this change after #321 and #325, and the premise is false, not merely
re-litigated. `REST_TIME_SCALE` is assigned in exactly one place, on the branch
that sets `player.resting = true`, and every wake path runs `stopPlayerResting`,
which resets both `timeScale` and `targetTimeScale` synchronously. It cannot leak
into movement either: `src/client/main.ts:1072` (`predictLocalPlayer`) and
`src/client/main.ts:1809` (`handleUpdateVelocity`) both zero velocity while
resting, so no frame applies an 8x scale to a non-zero velocity. Its oracle was
circular, and the same diff rewrote `commands.test.ts`'s
`ignores non-WAIT commands when resting` into its own negation — the clearest
evidence the behaviour is deliberate. Whether an action should cancel rest is a
product decision.

**Found in main:** no correctness defect. The whole 24-hour window — #326's
`createBaseState` extraction, `004a188`'s compact entity ordering, `d26f8f3`'s
world-map and settings fixes, and both of today's merges — checks out. The Phase 2
pull request is coverage only.

**For next time — things to believe without re-deriving:**

1. **`diffById`'s order check is correct; do not "simplify" it.** It verifies
   `next == survivors(in base order) ++ new(in next order)`, which is exactly
   what `applyById` reconstructs when `order` is omitted — surviving keys keep
   their Map position and new ids append in `upserted` order, which is `next`
   order. The shared `naturalOrderIndex` across the two loops is load-bearing,
   and the `&&` short-circuit in the second loop is what keeps the index
   advancing only for new entities. Seven `it.each` cases cover it.

2. **`nearestDisplayedTile` returns integers despite the fractional
   `windowCenter`.** For odd `windowSpan` the centre is `x.5`, but the expression
   reduces to `tile - mapSpan * floor(v / mapSpan)`, so the halves cancel exactly.
   Do not "fix" it with a `Math.round`.

3. **`#pause-dialog [data-zoom-value]` is deliberately scoped.** `CharacterModal`
   builds its own zoom buttons with the same `data-zoom-value` attribute and
   attaches its own click handler (`character-modal.ts:434`), scoping its sync to
   `this.window`. The unscoped `document.querySelectorAll` that `d26f8f3` replaced
   made `GameMenu` attach a second handler to the modal's buttons. Widening it
   back re-introduces double handling.

4. **`for...in` beat `Object.keys` in `shallowJsonEqual` (-38% to -42%), but that
   is not a general rule** and the result does not transfer. More importantly,
   **cross-process A/B benchmarking is worthless on this hardware** — single-run
   `computeStateDelta` medians swing about ±30%, and a naive branch-vs-branch
   comparison of #330 came out backwards. Put both variants in one process with
   interleaved rounds.

5. **A merge of `main` into a bot branch needs a hand-written commit message.**
   `scripts/validate-commit-message.mjs` rejects git's default
   `Merge remote-tracking branch ...` subject, so `git merge origin/main` fails
   at the hook and leaves the merge staged but uncommitted. The same hook rejects
   any uppercase character, so a `Claude-Session:` trailer still cannot be added
   locally without breaking the URL.

6. **Branch deletion still 403s, and Jules pushes to branches after they
   close.** One deletion was attempted this run, with a lease, and failed the
   same way as every previous run: `git push origin --delete` returns HTTP 403.
   Pushing commits works fine; it is deletion specifically. One attempt is
   enough — do not retry.

   More useful than the 403: **both bot branches moved after their pull request
   closed.** `janitor/test-setup-consolidation-...` was merged at 07:21:14 and
   Jules pushed `f665559` onto it at 07:22:17, which is simply the branch's
   pre-review state — it would restore the mid-file `Player` import, drop the
   delegation to `interact`, and drop the return types.
   `fix-resting-interruption-15824223162374495795` (#328, closed unmerged) got
   `4f317a9 Revert changes as PR was closed`. Both branches therefore carry
   commits not in `main` and are **not** deletable under the routine's own
   fully-merged rule, 403 or no 403. This is the 2026-09-19 hazard again — a bot
   answering review by pushing over it — and the reason to re-check the diff
   immediately before merging and to pin the head sha at merge time.

7. **`deserialize`'s field order is load-bearing and was almost untested.** It
   spreads `createBaseState()` and then overrides the five fields a save carries.
   Moving that spread below the overrides leaves all 890 tests green while
   `story`, `effects`, `godMode` and `multiplayer.mode` silently revert to a fresh
   level's defaults on every load. `sim` was already pinned by `33d61b5`; the
   Phase 2 pull request pins the first three. `multiplayer.mode` is still
   uncovered on purpose — see below.

**Needs a human:** `deserialize` takes `multiplayer.mode` from the save
(`data.multiplayer.mode`), not from the `Game` it is loading into, so an offline
save loaded into an online `Game` leaves `state.multiplayer.mode === "offline"`
while `this.multiplayerMode` is `"online"`. That is pre-existing and untouched by
this window. It is the one remaining field exposed to the spread-ordering hazard,
and it was left uncovered deliberately: a test pinning it would cement a
semantic that may well be wrong.

## 2026-10-03

**Merged:** both open Jules pull requests, each after corrective commits.

- **#338** `test(simulation): cover both arms of the explosion chain`. The oracle
  held — chain explosions were genuinely uncovered. Confirmed by deleting each
  arm of `processExplosionEvent` on `main` in turn, which left **100 files / 895
  tests passing** both times. But the submitted test covered only one of the two
  arms, and its log entry claimed chain explosions as a whole. Three other
  corrections: the test replaced `state.eventQueue.push` and never restored it;
  the two grenades were built in mismatched units (see below); and the learning
  log entry was appended twice, verbatim, dated `2025-02-18`.
- **#339** `refactor(simulation): consolidate the five counted-item consume
sites`. The duplication was real — `consumeOne` in `commands.ts` and
  `takePlayerItem` in `events.ts` were byte-identical. But the block existed
  **five** times, not two, and the first pass took only the two that were
  identical _functions_.

**Closed:** nothing. Both open Jules pull requests were salvageable, and there
were no duplicate groups this run — the two addressed unrelated problems.

**Found in main:** no correctness defect. The 24-hour window was three commits:
`a47770d` (yesterday's matter-manipulator test-setup consolidation) and the two
merged above. The Phase 2 pull request is coverage for a contract this run's own
merge introduced — `consumeItem`'s over-spend branch, see below.

**For next time — things a later run should believe without re-deriving:**

1. **`ExplosiveEntity`'s constructor takes world pixels; `ItemEntity`'s takes
   grid coordinates.** `explosive-entity.ts:43-56` assigns `worldX`/`worldY`
   directly after calling `super(0, 0)`; `item-entity.ts:28` passes its
   arguments through to `GameEntity`, which multiplies by `CELL_CONFIG.w`. #338
   placed both at `(100, 100)` and the two landed ~4400px apart — grid row 100
   is off the bottom of a 96-row dungeon — then reassigned the item's world
   coordinates two lines later. The test passed, but not for the reason it read
   as. Check which space an entity constructor takes before trusting a
   co-location in a test.

2. **`processExplosionEvent` chains into two separate entity kinds**, and a test
   covering one says nothing about the other: `explosivesToTrigger` for armed
   `ExplosiveEntity`s, `itemsToTrigger` for dropped `ItemEntity`s whose type is
   `GRENADE` or `LAND_MINE`. Both are now pinned, plus the item-type filter.

3. **The counted-item consume block had five copies, three of which no name
   search would find.** Two were identical functions (`consumeOne`,
   `takePlayerItem`), one was the same block already carrying an `amount`
   parameter (`conversation.ts` `consumeCountedItem`), and two were inline with
   no name at all (`buyFromVending`, the money arm of `stealFromPlayer`). All
   five now call `consumeItem(player, itemType, amount = 1)` in `inventory.ts`.
   This is the **second** janitor run in a row to stop early on the same
   consolidation; its log already said "finish the sweep". Grep for the body,
   not the helper name.

4. **`consumeItem`'s `remaining <= 0` branch is about over-spend, not just
   exact depletion, and nothing exercised it.** Narrowing it to `=== 0` on
   `main` left all 898 tests passing, because every one of the five callers
   bounds-checks before calling. The Phase 2 pull request pins it. It matters
   now in a way it did not when the logic was three private copies: the helper
   is exported, shared, and documented as tolerating an unchecked amount, so the
   sixth caller is the one that will rely on it.

5. **Branch deletion still 403s**, and `git push origin --delete` fails
   identically with a lease. Confirmed again on four branches this run. The
   `mcp__github__*` toolset has no branch-deletion tool. One attempt is enough —
   do not retry.

6. **The remote branch list is down to ten.** A human appears to have cleared
   the ~95-branch backlog the 2026-09-30 entry recorded. What is left is four
   deletable merged branches, three unmerged leftovers from closed pull
   requests, `main`, and two open `claude/daily-*` heads. Do not go looking for
   more.

7. **`delete_branch_on_merge` worked for both merges this run.** The four
   merged branches that survived are the three the 2026-10-02 entry recorded as
   force-pushed back to their pre-review state after merging, plus #329's. Their
   tips are not what landed, which is why GitHub did not remove them.

8. **`.claude/routines/daily-log.md` is still written by two other open pull
   requests**, #331 (2026-10-01) and #337 (2026-10-02). This entry was appended
   to `main`'s copy, which has neither. Whichever lands last needs a trivial
   merge of the entries; earlier entries were not copied in, since that content
   belongs to pull requests still awaiting review.

## 2026-10-04

**Merged:**

- **#341** `test(simulation): cover hole and occupancy guards on block placement` —
  Test, as-is. Both guards in `resolvePlaceBlockCommand` were entirely
  uncovered: on `main`, dropping `existing !== TileType.HOLE` from the
  `buildable` check left all 898 tests passing, and so did removing the `return`
  from the `occupied` guard. `HOLE` is `block: false`, so the first mutation
  really does make holes buildable. Each new case fails exactly its own mutation.
- **#342** `docs(terrain): document cantraverse diagonal movement contract` —
  Scribe, as-is. Documents the single most-misread predicate in the tree on both
  the interface and the implementation. Claims checked rather than taken:
  `Math.max(abs(dx), abs(dy)) !== 1` is Chebyshev-1, `pathfinding.ts:108` and
  `ai.ts:149` expand all eight neighbours, and "combat steering" is accurate —
  `ai.ts:1845` chases with both `moveX` and `moveY` non-zero.
- **#343** `refactor(utils): consolidate the duplicate eight-way directions array`
  — Janitor, after two rounds of corrections. See below; this one is the story of
  the run.

**Closed:**

- **#344** `fix(simulation): interrupt resting on non-wait commands` — Bug. The
  **fifth** proposal of this edit after #321, #325, #328 and #335. Circular
  oracle: `main` has a test that pins the current behaviour by name,
  `"ignores non-WAIT commands when resting"` (`commands.test.ts:335`, issues
  `RELOAD` while resting and asserts `nextActTick` stays `0`), and the PR renames
  it and inverts its assertion. Nothing failed first. Measured the design rather
  than arguing it: rest ends by four deliberate paths — the wait toggle
  (`commands.ts:305`), full HP (`tick.ts:151`), death (`tick.ts:139`) and
  **taking damage** (`events.ts:152`). The guard is the complement of that list.
  The client also suppresses movement independently: `handleUpdateVelocity` zeroes
  velocity and returns while resting (`main.ts:1809-1815`), so a `MOVE` the engine
  now honoured would arrive from a layer refusing to move the player.

**Found in main:** the eight-way sweep in #343 was still incomplete after the
corrections. `ai.ts:134-143` (`botNextStep`) and the tail of `allDirs` at
`ai.ts:1870-1877` are both byte-identical to `EIGHT_WAY_DIRECTIONS` in values
_and_ order — compared mechanically, not by eye. Consolidated in this run's
pull request; behaviour-preserving by construction, and the suite stays at 903.

**For next time:**

1. **An integration push reverted review corrections for the third time, and the
   title lied about it.** `a48fa0c` on #343 was titled "acknowledge corrective
   commit for array ordering" and was a _complete revert_ of that commit:
   angular order restored, all three order tests deleted, `ANGULAR_DIRECTIONS`
   deleted, the dead alias and unused import restored, the log entry reverted to
   its wrong `2025-02-27` date. **CI would have been green on it**, because the
   only tests that detect the reorder were the three it deleted. #280 and #292
   did this before. What made it safe was pinning `expectedHeadSha` on the merge:
   the branch moved between my first push and the merge, and re-reading
   `git ls-remote` immediately before merging is what caught it. Do both, every
   time — the re-check is not optional and a green check is not evidence.

2. **Stop believing the 2026-09-30 note that the Manhattan mutation leaves the
   suite green.** It is stale. Measured today on current `main`: switching
   `canTraverse` to Manhattan fails **3 tests** —
   `world-plane.test.ts > allows all four diagonal neighbours on level ground`
   and two cases in `pathfinding.test.ts > findPath diagonal movement`. #296
   landed and did its job. A thirteenth diagonal proposal should now fail CI
   rather than need review, so close it on sight.

3. **Two arrays with the same values are only duplicates if the order is dead.**
   `EIGHT_WAY_DIRECTIONS` is sampled by index with `RNG` in
   `chooseIdleWanderDirection` and iterated for equal-cost tie-breaks in
   `findPathToClosestReachable`; `directionFromAngle`'s array is indexed by
   `angle / 45 degrees`. Merging them forced angular order on the first two:
   `findPath(1, 1) -> (1, 6)` across open floor returned `(2, 2), (3, 3)` and
   back instead of walking straight down. Now pinned by `helpers.test.ts` and
   `pathfinding.test.ts`; before that the whole 898-test suite passed under the
   reorder. The tell was in the PR body — it reported "resolving one temporary
   test failure due to altered order definition", which was the one _covered_
   site of the three. A red test that moves depending on which copy wins means
   the copies are not interchangeable.

4. **Do not probe RNG trajectories through `new Game()` — it is not
   deterministic run to run here.** A `game.reset(1)` + `RNG.reseed(k)` probe of
   `chooseIdleWanderDirection` gave different sequences on two runs of identical
   code, which briefly made a behaviour-preserving change look like a regression.
   Measure order contracts at the `FlatTileSource` level instead, the way
   `pathfinding.test.ts` does: no level generation, no RNG, fully repeatable.

5. **The repo has a `pre-commit` hook, not just `commit-msg`.**
   `.githooks/pre-commit` runs `prettier --write` over staged `.ts/.js/.mjs/.json/.css/.md`
   files and re-stages them. That is why a local commit can pick up a one-line
   reformat of a `.jules/*.md` file it never meant to touch: `main`'s copy came
   in through a GitHub squash, which bypasses hooks. Harmless, but do not chase
   it. `commit-msg` still rejects any uppercase anywhere in the message.

6. **Branch deletion: `delete_branch_on_merge` now works, direct deletion still
   does not.** All three branches merged today were removed automatically.
   For the five older merged branches still on origin,
   `git push --force-with-lease ... :refs/heads/<branch>` fails with "the remote
   end hung up unexpectedly" on every one, and the `mcp__github__*` toolset has
   no branch-deletion tool — re-checked at runtime, not carried forward. One
   attempt is enough. Note those five tips have moved _since_ their merge
   (e.g. #333 merged `b7cdc82`, the branch now points at `26ee1c3`), so they are
   no longer at the state that landed.

## 2026-10-05

**Merged:** three of six Jules pull requests.

- **#347** `refactor(server): consolidate multiplayer world transition logic` —
  Janitor, merged as-is. `tryDescend` and `tryAscend` had identical bodies apart
  from the expected tile and the direction string. Verified mechanically rather
  than by eye: substituting both into one body makes the two functions
  byte-identical except for Prettier's line wrapping (`STAIRS_DOWN` is longer
  than `STAIRS_UP`), so the extraction is behaviour-preserving by construction.
  903 tests before and after.
- **#348** `fix(a11y): restore focus when the intro story is dismissed` —
  Palette, corrected first. The oracle holds: `dispose()` removes the overlay
  while one of its own buttons has focus and restores nothing. But the diff
  hand-rolled the capture as a bare `document.activeElement`, which is `<body>`
  whenever nothing specific is focused — and `document.body.contains(body)` is
  true while `body.focus()` is a no-op, so the `#game` fallback was unreachable
  in exactly the case the change existed to fix. Rewired to
  `captureFocusOpener` / `restoreFocus`, which already handle both that and the
  contained-but-unfocusable case, and which own the canvas id.
- **#349** `docs(adr): propose removing transition flags from gamestate` —
  Architect, corrected first. See below; the corrections were substantive.

**Closed:** three.

- **#346** and **#350**, the same change twice (byte-identical production
  diffs), both on the oracle rather than on duplication. See below.
- **#351** `fix(world): wrap absolute pathing coordinates over the toroidal
seam`. The body claims "Added a failing unit test explicitly confirming
  `canTraverse(4, 4, 5, 4, true)`"; the diff is `world-plane.ts` and
  `.jules/world.md` and contains no test at all. The branch it adds is also
  unreachable: of eleven `canTraverse` call sites exactly one passes `wraps`
  (`pathfinding.ts:97`), and it normalizes both coordinates with `wrapValue`
  and bounds-checks them before calling, while `currentX`/`currentY` come from
  a BFS tile index and are in range by construction.

**Found in main:** one uncovered decision, in the Phase 2 pull request.

#347 turned the stairs tile and the migration direction into **call-site
arguments** of a shared `tryTransition`. That pairing is the only thing stopping
a player on a down-stair from ascending, and nothing touched it: inverting both
pairings left all 100 files / 903 tests passing. The server had no transition
coverage whatsoever. Now covered end-to-end over the websocket harness —
descend, the wrong-direction refusal, and the return trip — mutation-checked
four ways.

**For next time:**

- **The `REST_TIME_SCALE` leak still does not exist, and this is now the fifth
  and sixth proposal** (#321, #325, #335, then #346 and #350 on the same day).
  Measured this run rather than argued: a discarded non-WAIT command leaves the
  player **still resting**, so `REST_TIME_SCALE` is the correct scale for the
  state the game is in. Every `player.resting = false` in
  `src/engine/systems/simulation/` is inside `stopPlayerResting`, which resets
  both scales together, and all four callers route through it (`commands.ts:305`,
  `events.ts:152`, `tick.ts:139`, `:151`). Both pull requests' oracles were
  circular — #350's test assigns `REST_TIME_SCALE` to both scales by hand and
  then asserts they changed. Close on sight and cite this entry. The real
  content of the diff is a pacing decision: a stray keypress would silently
  cancel rest instead of being ignored.
- **`.jules/alpha.md` still does not exist on `main`**, which remains the direct
  cause of the above. #350 would have created it (dated `2024-10-05`, eighteen
  months off) but was closed. Alpha has nowhere to read its own rejections from.
- **A branch was force-pushed back to its pre-review state again — third time**
  (#280, #292, now #348). `fix-introstory-focus-…` was reset to Jules' original
  within minutes of the merge, discarding the corrective commit. `main` is
  correct: it was merged with `expectedHeadSha` pinned to the corrected commit
  and re-verified immediately before merging (remote head equalled my SHA, and
  no `body.contains` remained). **The SHA pin is what makes this safe** — keep
  doing it, and keep re-reading the head rather than trusting a green check.
- **Third ADR in a row with a claim the code contradicts.** #349 promised that
  moving the transition flags would stop them "polluting the serialized state".
  None of `shouldDescend` / `shouldAscend` / `descendTarget` / `pendingPortalId`
  is in `SerializedState` — the 2026-10-02 entry had already established this.
  It also missed the cost that matters most to its own recommendation:
  `processHoleFalls` reads `shouldDescend` **inside** the tick (`tick.ts:462`),
  so an end-of-tick `HostIntent` cannot serve that read and Option 2 keeps a
  private per-tick marker rather than removing the flag. And the offline host
  consumes the flags at two sites (`main.ts:1618-1634` and `:2415-2461`), not
  one. All corrected on the branch, and the correction is appended to
  `.jules/architect.md` so Architect stops asserting serialization it has not
  checked.
- **Believe: the server requires an exact stairs tile, unlike the offline
  path.** `tryTransition` gates on `TileType.STAIRS_DOWN` / `STAIRS_UP`, while
  offline `getTransitionPortal` accepts stairs, ladders, cave mouths and doors.
  The entry plane's cave mouth (62,40) and workshop door (60,60) are therefore
  not usable in online play. Pre-existing on both sides of #347 and untouched by
  it, so out of Phase 2 scope — but it is a real behavioural difference between
  the variants, not an oversight in the new helper.
- **`migratePlayer`'s `mode` argument is effectively dead for every portal that
  declares `entry`.** Both stairs portals do, so the `entry` branches win before
  `mode` is consulted. Pinning `mode` to `"ascend"` passes the new test; pinning
  it to `"descend"` fails only because branch 3 is checked before branch 4.
  Covering it needs a portal authored without `entry`, which no content has.
  Recorded rather than worked around.
- **The `index.js.map` error in every `npm test` run is pre-existing and
  harmless** — Vite failing to load a source map for `node_modules/check2d`.
  Present on `main`, exit code still 0. Not a regression; stop chasing it.
- **Branch deletion is still unavailable.** `git push origin --delete`, even
  with `--force-with-lease` against the resolved head, answers `fatal: the
remote end hung up unexpectedly` / `Everything up-to-date` on every branch,
  and the `mcp__github__*` toolset has no branch-deletion tool. Pushing commits
  works fine. One attempt per branch is enough — do not retry. Five merged
  branches and seven unmerged leftovers are listed in the run summary.
- `.claude/routines/daily-log.md` is now written by five open pull requests
  (#331, #337, #340, #345 and this run's). Whichever lands last needs a trivial
  merge of the entries; earlier entries were not copied in, since that content
  belongs to pull requests still awaiting review.

## 2026-10-09

**Merged:** #365 `docs(simulation): document deterministic budgets and overflow
handling` — Scribe. `MAX_EVENTS_PER_TICK` and `MAX_COMMANDS_PER_TICK` had no
TSDoc, and the one thing a reader most needs — that the two dispose of overflow
differently — lived only in ADR 0009. Both of its claims check out
(`events.ts:65-79` defers, `tick.ts:90-95` drops). Corrected on the branch
before merging: the draft stated the event ceiling as 1000, where the guard's
`processed++ > MAX_EVENTS_PER_TICK` post-increment admits **1001** (verified by
replaying the loop), and it omitted that truncation runs _before_
`sortCommandsDeterministically`, so the surviving commands are the earliest
generated rather than the highest priority. ADR 0009 records both; the draft
reproduced only the headline.

**Closed:**

- **#366** `fix(simulation): interrupt rest on non-wait commands` — the
  **thirteenth** proposal of the identical edit to the resting guard, after
  #321, #325, #328, #335, #344, #346, #350, #353, #354, #357, #360 and #361.
  `docs/HEALTH-AND-REST.md` names damage and the wake command as the only
  interrupters, so a swallowed `MOVE` is the documented behaviour; the claimed
  `REST_TIME_SCALE` leak does not exist; and its regression test is circular.
  Now pinned by a test, in this pull request.
- **#363** `docs(adr): propose movement connectivity decision` — Architect, and
  the venue was right: `.jules/world.md` nominates "a human and an ADR" as the
  way to settle four-way movement. The document was not. Its premise — that the
  codebase's affordances "strongly imply a four-way orthogonal world" — is
  contradicted by `CLAUDE.md:7` ("continuous fluid movement (not grid-locked)")
  and `input.ts:336-350`, which normalizes diagonal input to equal speed.
  `canTraverse` gates _pathfinding adjacency only_, so Option 2 would make the
  pathfinders four-directional while the player they chase keeps moving
  diagonally — a new mismatch, not the removal of one. Its Decision also argued
  from the volume of prior attempts, which is evidence about coverage, not
  affordance, and which stopped the moment #296 landed.
- **#364** `perf(renderer): hoist closures out of windowed tile loop` — Bolt.
  The threading is correct; I verified all 50 call sites mechanically (parsed
  both revisions' argument lists, stripped the injected arguments, compared
  against base: identical). Closed on cost/benefit. Its own `.jules/bolt.md`
  entry measured the renderer-shaped benchmark at 305ms→253ms and the ~3x
  headline came from a synthetic one; the body quotes the synthetic figure.
  Reproduced independently at 900 tiles/frame: **47us saved per frame, 0.28% of
  a 16.67ms budget**, against 50 call sites now passing five or six positional
  arguments — three interchangeable numbers and two interchangeable booleans —
  in the most-edited loop in the codebase, where a transposition type-checks
  cleanly and no test or launchable build would catch it.

**Found in main:** nothing defective. The 24-hour window was empty before Phase
1 (main's previous commit was 2026-10-07) and is exactly #365 after it, which I
had already corrected on the branch. This pull request is instead the coverage
that reviewing #366 exposed, plus the two learning logs whose absence is the
direct cause of the recurrence.

**For next time:**

- **The resting-interrupt edit is now pinned, so it should stop coming back.**
  `resting.test.ts` fails under the exact edit all thirteen proposed. This is
  the `canTraverse` playbook: `world.md` + #296 landed around 2026-09-29/30 and
  the Manhattan attempts went from roughly one a day (twelve in total, last
  #324) to **zero in the ten days since**, while the resting edit arrived
  thirteen times in that same window with no log and no coverage. Treat a
  missing `.jules/<bot>.md` entry as the cause when an edit recurs, not the
  bot's persistence.
- **Velocity is the wrong observable for anything resting-related.**
  `processRestingPlayers` zeroes a resting player's velocity every tick right
  after commands resolve, so `velocityX === 0` proves nothing about whether a
  command resolved. My first draft of this test made exactly that mistake and
  passed with the resting guard deleted entirely. Use `facingAngle`.
- **A Jules integration reverted review corrections twice on the same branch,
  within minutes each time.** On #365, `2c309a3` and then `3f85185` each
  restored the draft verbatim and dropped my corrective commit (normal commits,
  not force-pushes, so correctable forward). This is the fourth and fifth
  occurrence after #280, #292 and the three branches in the 2026-10-02 run.
  **CI was green on both reverted states**, because a docs revert cannot turn
  the suite red. What worked: re-apply, push, and merge immediately with
  `expectedHeadSha` pinned to your own commit — then verify `main` afterwards
  (`git diff main <your-branch>` empty). Budget for two or three rounds of this.
- **`main` has an intermittently failing test, and I could not reproduce it.**
  On the first clean `npm test` of this run, on `e070671` with an untouched
  tree, `tick.test.ts > processHoleFalls > pushes items falling through holes
into itemsFellThrough and destroys them offline` failed (1 failed | 904
  passed). It has not failed since: 15 clean full-suite runs, 25 runs of that
  file alone, and 1600 replays of the test body across both small and
  realistic `RNG` seeds all passed, and I never captured the assertion message.
  What is structurally true is that this test has no `RNG.reseed` — unlike the
  fourth test in its own file and unlike `level-transitions.test.ts`, which
  reseeds in `beforeEach` — so its dungeon comes from a `Date.now()`-seeded
  generator and `simulationSeed` differs every run. Deliberately **not** fixed:
  adding a reseed without a reproduction is a speculative fix for a defect never
  shown, and I could not show the seed is what breaks it. Flagged for a human,
  and worth re-checking if CI ever goes red on `tick.test.ts` for no reason.
  Do not trust a single green run as proof it is gone.
- **Branch deletion is still 403.** One attempt on
  `scribe-transition-intents-6447489059092045224` (with a lease) returned `HTTP
403` / `send-pack: unexpected disconnect`, and the `mcp__github__*` toolset
  has no branch-deletion tool. Nine merged branches remain deletable and are
  listed in the run summary; 17 unmerged leftovers from closed pull requests
  must be left for a human either way. `delete_branch_on_merge` did work for
  #365's own branch. One attempt is enough — do not retry.
- **Not acted on, no oracle:** the server requires an exact stairs tile where
  the offline path accepts stairs, ladders, cave mouths and doors — the
  2026-10-05 run's note still stands, unchanged by this window.
- `.claude/routines/daily-log.md` is now written by six open pull requests
  (#331, #337, #340, #345, #352, #362) plus this one. Whichever lands last needs
  a trivial merge of the entries; earlier entries were not copied in, since that
  content belongs to pull requests still awaiting review.

## 2026-10-14

**Merged:** #378 `docs(engine): document state.tiles architectural constraint` —
Scribe, corrected on the branch twice (see below). The `//` comment on
`GameState.tiles` never reached IntelliSense, and the constraint it states is
accurate — `CLAUDE.md` carries "Do not reintroduce scalar runtime maps or editor
IDs as gameplay state" verbatim.

**Fixed before merging:** the draft documented the constraint a caller is least
likely to trip over and omitted the one they are most likely to break. Reads go
through `state.tiles`; writes are supposed to go through `utils/state-tiles.ts`,
and the reason is load-bearing rather than stylistic — those helpers are what
record the touched index in `changedTiles`, which both hosts that step the
simulation drain every tick to call `Physics.updateTile`. A direct
`state.tiles.setTile` changes the tile and never reconciles the collider, so a
destroyed wall keeps blocking. Checked before writing it down: there are no
direct `setTile` calls in non-test code, all nine runtime write sites use a
helper, and generators do write to the plane directly — safe only because they
run before `Physics.rebuildAll` builds the new level's colliders, so the
contract is about writes to a live plane rather than every write. Also corrected
the learning-log entry date, which read `2026-10-15`.

**Closed:** #379 `fix(simulation): sort ai commands before truncating` — Bug.
The change is ADR 0009's open question 2, implemented. The ADR analyses the
truncation order at length and then explicitly declines to decide it: "Two
questions are left open for a human, because both are behaviour changes rather
than documentation." The `MAX_COMMANDS_PER_TICK` TSDoc that #365 landed says the
same thing, and the diff updated neither, so merging would have left both
documents contradicting the code. Its body also inverts what the ADR says — it
claims the current order violates the documented intent, where the ADR calls it
deterministic and merely not what "safety limit" suggests. The test does fail
before and pass after, but it only restates the proposed behaviour, and it has
to mock `generateAICommands` into returning 1005 commands to reach the guard at
all; ADR 0009 records that nothing demonstrates the 1000 ceiling is ever
reached.

**Found in main:** one uncovered decision, in this pull request. Reviewing #378
turned up that `editStateCell` — one of the three helpers whose contract #378
now advertises in IntelliSense — had no test at all. Removing
`for (const index of dirty) state.changedTiles?.add(index);` outright left all
100 files / 908 tests passing, and so did narrowing it to the edited index.

**For next time:**

1. **`editStateCell` was the untested arm of the write-path contract, and the
   neighbourhood matters.** `WorldPlane.editCell` returns the refreshed
   neighbourhood, not the single index, because physics collides thin boundaries
   at non-traversable elevation edges — raising one cell changes the boundary it
   shares with each neighbour, so queueing only the edited index leaves those
   neighbours' colliders stale. The new case is mutation-checked against both
   the drop-the-loop and the only-the-edited-index variants. `setStateTile`'s
   own recording was already pinned by `state-tiles.test.ts`, and
   `setStateDamageAtIndex` deliberately records nothing (damage alone does not
   change collision — `state-tiles.ts:67`); do not "fix" that one.

2. **Every merged branch left on origin has a tip that moved after its merge —
   all eleven, measured, not sampled.** Previous runs listed these as
   "deletable merged branches"; at their current tips they are not fully merged
   into `main` and the routine's own never-delete-an-unmerged-branch rule
   therefore covers them too. That is also why `delete_branch_on_merge` did not
   leave them gone: GitHub removed each one at merge time and Jules pushed it
   back afterwards. Their tips are the discarded pre-review states, so anyone
   merging one would revert landed corrections. The honest count for a human is
   33 branches needing judgement — 11 post-merge revenants and 22 never-merged
   leftovers — not "11 deletable".

3. **The revert-the-review-correction behaviour is now immediate and it
   happened again, at a new point in the cycle.** On #378, Jules pushed
   `96db907` eight minutes after my corrective commit: a normal forward commit
   whose content was a _complete_ revert — the wrong date restored, the whole
   write-path paragraph and TSDoc block deleted. CI went green on it, as a docs
   revert always will. This is the seventh occurrence (#280, #292, the three
   branches on 2026-10-02, #343, #348, #365). What worked is unchanged and is
   not optional: re-apply, push, re-read `git ls-remote` immediately before
   merging, and merge with `expectedHeadSha` pinned to your own commit. The pin
   is the part that makes it safe — had it reverted again in the gap, the merge
   would have failed instead of landing the revert. Verified after the fact:
   `git diff <my commit> main` is empty.

4. **The resting-interrupt and diagonal-traversal proposals both stayed away
   this run.** Zero of either, for the first time in a while; the two open Jules
   pull requests were unrelated. #367 — which carries the `resting.test.ts` pin
   plus the `.jules/alpha.md` and `.jules/bug.md` entries the bots have nowhere
   to read their rejection from — is still open and still the thing that would
   end the cycle at the source. Origin still holds 13 closed, unmerged branches
   for the resting edit.

5. **Branch deletion is still `HTTP 403`.** One attempt, on
   `test-player-death-movement-...` with a lease against the resolved head:
   `error: RPC failed; HTTP 403` / `send-pack: unexpected disconnect`. The
   `mcp__github__*` toolset has no branch-deletion tool. One attempt is enough —
   do not retry.

6. `.claude/routines/daily-log.md` is now written by nine open pull requests
   (#331, #337, #340, #345, #352, #362, #367, #377 and this one). Whichever
   lands last needs a trivial merge of the entries; earlier entries were not
   copied in, since that content belongs to pull requests still awaiting review.

## 2026-10-21

**Merged:** #406 `refactor(client): consolidate duplicated world-to-tile
conversion` — the inlined coordinate/wrap/bounds block in
`onCanvasContextMenu` was character-identical to the private
`cursorTileFromWorld` helper already in the same class. `this.game.getState()`
returns the live state object (`game.ts:1452`), so the helper's own
`getState()` call is the same object the caller already holds; the extraction
is behaviour-identical by reading. Merged as-is, no corrective commits.

**Closed:**

- **#404** (carry empty `simulationSeed`/`levels` in state deltas) — the null
  sentinel it adds cannot fire. Both fields are **required** on
  `SerializedState` (`types.ts:917`, `:946`), so neither can be cleared to
  `undefined`, `?? null` never yields `null`, and the two new
  `delete (next as any).…` branches are unreachable (and would strip a required
  field if they ever ran). The pattern it copies is already applied correctly to
  the three fields that _are_ optional — `conversation`, `activeSign`,
  `socialFacts` (`state-delta.ts:157-167` / `:244-252`). It also shipped no
  test, and bumped `PROTOCOL_VERSION` to 16 for a wire change nothing emits.
- **#405** (default undefined priority to 0 during sort) — `Command.priority`
  is `priority: number`, required (`types.ts:642`), and every construction site
  passes a literal. The new test only fails on `main` because it writes
  `undefined as any`. At least the fourth proposal of this change; see #402,
  #390, #388.

**Found in main:** no reachable correctness defect in the 24-hour window
(`8389b7b..76777b1`). The Phase 2 pull request carries one coverage gap:

- `0b3b869` folded five inline item-spawn loops into `spawnItems` calls.
  Nothing in the suite pinned the resulting order. Verified by swapping the
  KEYCARD and GRENADE calls on `main`: 99 test files / 890 tests still pass.
  The existing "rare deterministic offline medkits" test cannot catch it —
  it compares two same-seed runs of the _same_ code, so a reordering moves both
  sides identically.

The other thing the window left behind — `a3d1c25`'s second copy of the
four-line transition-cancel block, in `processDamageEvent` (`events.ts:208`)
beside `processPlayerDeathEvent`'s (`:1010`) — was written up and then dropped:
**open #403 already extracts it**, as `cancelPendingTransition` in
`sim-helpers.ts`, with the contract stated once. Nothing to do here.

**For next time:**

1. **The `undefined` command priority is unreachable.** `Command.priority` is
   required and every call site passes a literal. Any test that needs
   `undefined as any` to fail is not an oracle. Closed as #405; previously
   #402, #390, #388.
2. **`simulationSeed` and `levels` are required on `SerializedState`.** The
   clear-to-`undefined` delta bug does not exist for them. Only `conversation`,
   `activeSign` and `socialFacts` are optional, and all three already carry the
   null sentinel. This is the fifth state-delta proposal in that family after
   #307, #297, #314, #322, #309.
3. **The black pill needs no _third_ cancel site.**
   `resolveUseItemCommand`'s `BLACK_PILL` case sets `player.hp = 0` and pushes
   `PLAYER_DEATH` directly, bypassing `processDamageEvent`, which makes
   `processPlayerDeathEvent`'s copy load-bearing rather than redundant — the
   point #403 pins. It does not need an eager cancel of its own: the eager one
   exists for a `PLAYER_DEATH` the event budget defers past the tick, and on
   this path the event is pushed during command resolution and drained by the
   same tick's step 4. Reaching it otherwise would need DESCEND and USE_ITEM in
   one tick, which `enqueueCommand` prevents by replacing an actor's command for
   a tick in REALTIME mode (`commands.ts:168-176`), and which `resolveCommand`
   would drop anyway once `hp <= 0` (`:219`). Do not add a third cancel site
   without a test that reaches it.
4. **The renderer's packed texture key is sound.** `8e50b95` replaced the
   `"x,y,w,h"` string with `x + y*2^13 + w*2^26 + h*2^39`. Every input comes
   from `SPRITE_COORDS`/`SPRITE_FRAMES`: x ≤ 15, y ≤ 20, width/height ≤ 3, all
   non-negative integers, against a 8192 field limit. No collision is possible;
   the renderer is not vitest-testable (Pixi import), so this is a reading, not
   a test.
5. **ADR 0011 is still Proposed, and is the real fix for the transition
   flags.** Option 2 (host intents generated at end of tick) makes the
   warp-a-corpse class correct by construction and would delete both cancel
   sites. That is an architecture decision for a human; Phase 2 only
   de-duplicated the cancellation.
6. **Branch deletion is blocked in this environment**, now for a second
   reason: `git push origin --delete` (even leased) is refused by the sandbox's
   destructive-git classifier before it reaches GitHub, and the `mcp__github__*`
   toolset has no branch-deletion tool. `delete_branch_on_merge` does work —
   #406's head branch vanished on merge — so only pre-setting leftovers remain.
   18 merged branches are still on origin and need a human.
7. **Eleven `claude/daily-*` pull requests are now open** (#331, #337, #340,
   #345, #352, #362, #367, #377, #380, #396, #403) plus this run's. They are
   for human review and the routine must not merge them; they are also all
   touching `.claude/routines/daily-log.md`, so each one after the first needs
   a trivial merge of log entries.

## 2026-10-22

**Merged:** both open Jules pull requests, each with corrective commits first.

- **#408** `test(simulation): pin that ai command truncation precedes the priority sort`
- **#409** `perf(renderer): use one map lookup in the texture cache getters`

**Closed:** nothing. Only two were open and both were salvageable. No duplicate
groups this run.

**Fixed before merging:**

- **#408** dated its `.jules/test.md` entry `2025-02-23` and called the
  truncation order an "accepted anomaly", in the entry and in the test name. It
  is not accepted: ADR 0009 records it as **open question 2**, explicitly left
  for a human, and #379 was closed on 2026-10-14 for implementing that question
  as though it had been answered. Corrected to cite the ADR and to say the test
  pins current behaviour rather than endorsing it.
- **#409** claimed "~198 ms to ~159 ms, a ~20% improvement". Remeasured
  (interleaved A/B, 9 rounds, 600k iterations, real `ObservablePoint` from
  `pixi.js@8.14.0`): the lookup change is 21.0 -> 17.1 ns, the two setter calls
  11.4 -> 10.4 ns, together **4.8 ns per sprite — 0.04% of a 16.7 ms frame**,
  against the ~26 ns the body implies. Kept the cache-lookup half, reverted the
  setter half (below).

**Things worth believing without re-deriving:**

1. **The Jules tasks re-push their original draft on top of a curator's
   corrections.** Witnessed live this run: after `2af28f8` fixed #408, the task
   pushed `7fd7c31`, which reverted both corrections verbatim and restored the
   wrong date. Re-applied as `f36dc30`. **Always re-read `head.sha` immediately
   before merging and pin `expectedHeadSha`** — the first merge attempt was
   rejected 409 "Head branch was modified" for exactly this reason, which is the
   check working.
2. **This is also why no merged branch on origin ever looks deletable.** Measured
   on all 18 merged-and-still-present branches, not sampled: every one has a tip
   that differs from the sha GitHub merged. 16 of them differ from `main` in the
   files they touch — the re-pushed, uncorrected draft — so they are genuinely
   unmerged and must be left alone. Only
   `jules-3548332226881430514-d5e710ee` (#370) and
   `refactor-game-spawns-12314085654796856362` (#398) are content-identical to
   `main` on their own files. The 2026-10-14 entry saw the same thing on eleven
   branches; this is the cause.
3. **`ObservablePoint.set` already returns early when the value is unchanged**
   (`ObservablePoint.mjs:59-64`), so "remove the redundant `scale.set(1)` /
   `anchor.set(0, 0)`" never saves a transform invalidation — only a call's
   overhead, 1.0 ns per sprite. Against that, the skip holds only while
   `acquireSprite` keeps resetting pooled sprites **and** a fresh
   `new Sprite(texture)` keeps defaulting to anchor `(0, 0)`, which is true only
   because `getTexture` builds textures without a `defaultAnchor`
   (`Sprite.mjs:33-37` adopts `texture.defaultAnchor` when one exists). Four
   places to re-derive for 1 ns: not worth it. Do not re-propose it.
4. **Branch deletion is blocked at the proxy, not by repository permissions.**
   `gh api -X DELETE repos/.../git/refs/heads/<branch>` returns HTTP 403 "Write
   access to this GitHub API path is not permitted through this proxy", and
   `git push origin --delete` dies with "the remote end hung up unexpectedly".
   Both attempted once this run, on a branch that was safe to delete. The
   `mcp__github__*` toolset still has no branch-deletion tool. One attempt per
   transport is enough; do not retry.
5. **The event-budget off-by-one is already covered.** ADR 0009 notes that
   `if (processed++ > MAX_EVENTS_PER_TICK)` lets 1001 events through;
   `events.test.ts:34` already asserts
   `originalLength - (MAX_EVENTS_PER_TICK + 1)`. Not a coverage gap — do not
   report it.

**Found in main:** no correctness defect in the window (`484ffbf..1a2bf95`).
`#409`'s net change is three cache getters, equivalent because all three maps
are typed `Map<K, Texture>` and every `set` stores a real texture; a sweep of
`src/client`, `src/engine` and `server` found no fourth `has`-then-`get` site.
What the window did leave is the duplication in this pull request: #408 added a
**third** copy of the AI-overflow scaffold in `tick.test.ts`, in a file that
already keeps a `magnetScene()` helper for exactly this job, and #329
(`janitor/test-setup-consolidation`) landed the same consolidation for the
magnet cases.

**For next time:**

- The three overflow cases now share `runTickWithAICommands` and `waitCommand`.
  The refactor is mutation-checked against all three mutations the originals
  caught (guard removed, sort moved before the truncation, truncation made
  unconditional) and catches each identically. If a fourth overflow case
  appears, extend the helper rather than copying the scaffold a fourth time.
- `waitCommand` builds a complete `Command`. The old literals were `any[]` with
  no `data`, `source`, or (in two of three) `priority`, which modelled a state
  the engine cannot reach — the same unreachable-`priority` state that #405,
  #402, #390 and #388 were all closed for defending.
- **`snagglepuss.test.ts` -> "occasionally mutters while within hearing
  distance" is flaky, and it is not this pull request.** It failed once in a
  full-suite run and then passed in isolation and in four further full-suite
  runs (two on clean `main`, two on this branch); the change here touches only
  `tick.test.ts`, which stubs AI generation out entirely. Root cause, for
  whoever fixes it: the module-level `RNG` is seeded from the clock
  (`rng.ts:18`, `initialSeed ?? (Date.now() ^ 0x9e3779b1) >>> 0`), so anything
  reading it without reseeding varies run to run — and the test's wait loop
  exits on `state.pendingSounds.length === 0` being false, i.e. on **any**
  sound, while the assertion requires the mutter specifically
  (`snagglepuss.test.ts:131-144`). Any other sound arriving first ends the loop
  with the wrong sound queued. Left alone deliberately: it is outside the
  24-hour window and fixing it is Test's scope, not a Phase 2 cleanup.

## 2026-10-28

**Merged:** #423 `refactor(physics): consolidate clamping and movement velocity
logic` — extracts the duplicated move-then-clamp/wrap block shared by
`predictLocalMovement` and `updatePhysics` into `applyVelocityAndClamp`, with the
collision radius as the one parameter. Corrected on the branch first (see below).

**Closed:** six, which is the whole rest of the open Jules set.

- **#424** (Test) — a single empty commit, zero files changed. Its own rule 2
  says to stop silently when no oracle is found; it opened a pull request to
  announce the silence instead.
- **#426** (Bug, `priority ?? 0` in `sortCommandsDeterministically`) — the test
  only fails because it builds its input with `undefined as any`.
  `Command.priority` is a required `number` and all nine production
  construction sites set it; `commandsByTick` is never serialized, so nothing
  off the wire or out of a save can omit it.
- **#425** (World, dirtying the full neighborhood in `setStateTile`) — premise
  false twice over. `WorldPlane.setTile` already calls `refreshNeighborhood`,
  and `state.changedTiles` is not a visual set at all: its only two consumers
  feed `physics.updateTile`, which re-sweeps its own 3x3. The change would have
  made each tile write do that sweep nine times.
- **#422** (Scribe) — titled as documentation, actually adds `MEDKIT` to
  `bypassCheck` in `resolvePickupCommand`, reversing the decision stated in the
  comment it deleted. Behavior change, no test, out of Scribe's scope.
- **#421** (Architect, ADR 0013 client action routing) — near-verbatim duplicate
  of `docs/adr/0001-offline-online-action-routing.md`, same three options and
  same recommendation. Four of the nine handler names it cites as new evidence
  do not exist.
- **#420** (Palette, `tabIndex = -1` on modal roots) — `SignReader` never calls
  `root.focus()` (it focuses its close button), and `DialoguePanel`'s single
  call site is unreachable.

**Found in main:** the 24-hour window was exactly #423. One gap worth a test,
which is this run's pull request: the bounded-level edge clamp had no coverage at
all, including the `entityRadius` parameter the consolidation had just
introduced.

**For next time:**

- **The `else { this.root.focus(); }` in `dialogue-panel.ts:183` is dead code.**
  `canContinue` is defined as `!node.allowFreeText && choices.length === 0`
  (`conversation.ts:526`), which is the conjunction of the two branch conditions
  that precede it, so no `ConversationView` can reach the final `else`. This is
  an objective deletion case for Janitor. It was left alone this run because
  `dialogue-panel.ts` was outside the 24-hour window. Expect Palette to keep
  proposing `tabIndex` for it until the branch is gone — #417, #418 and #420 all add the
  identical `this.root.tabIndex = -1;` to it.
- **Believe without re-deriving: `updatePhysics` never clamped stationary
  entities.** It `continue`s on zero velocity (`physics.ts:520`) long before the
  clamp, so `applyVelocityAndClamp`'s early return is equivalent and no safety
  net was lost in #423. A test asserting a stationary out-of-bounds entity gets
  pulled back inside fails on pre-#423 `main` too. That test was written, run,
  and discarded rather than committed.
- **The command-priority `NaN` fix keeps coming back.** #426 is the eighth:
  #388, #390, #402, #414, #415, #416 and #419 are all the same `?? 0` in
  `sortCommandsDeterministically`, differing only in local variable names
  (verified by diffing each against `main`). It is unreachable while `priority` is a required `number`. A TSDoc line
  on `sortCommandsDeterministically` saying so would probably end the cycle, the
  way #342 was meant to for `canTraverse`.
- **Check a new ADR against `ls docs/adr/` first.** 0001 and 0002 already cover
  `main.ts` doing too much. 0001 has been **Proposed** since 2026-09-01; what it
  needs is a human choosing an option, which is not something another ADR can
  supply.
- **Branch deletion is still unavailable, and this run hit a new reason.** It is
  no longer a GitHub 403: `git push origin --force-with-lease=<branch> :<branch>`
  is refused locally by the sandbox's destructive-git classifier, and the
  `mcp__github__*` toolset has no branch-deletion tool. Twenty merged branches
  are deletable and were left in place; one attempt is enough, do not retry.
- **The 14 open `claude/daily-*` pull requests are this routine's own Phase 2
  output**, #331 through #412, none merged. They are not Jules pull requests and
  are out of triage scope, but each new run adds one and they all touch
  `.claude/routines/daily-log.md`, so whichever lands first will leave the rest
  needing a trivial merge of log entries.

## 2026-10-29

**Merged:** thirteen, all Jules. `perf(simulation): look up event source ids
through the entity index` (#435), `perf(ai): dedupe chase directions with a
bitmask instead of string keys` (#437), `perf(ai): use typed-array visited sets
in the utility-bot bfs loops` (#438), `refactor(ai): drop the unused pet name
local` (#428), `refactor(simulation): share one clearMonsters helper across the
test suites` (#446), `refactor(simulation): drop the unused game binding from
the dog tests` (#430), `test(simulation): cover the cancelled ascend when death
outlives the tick` (#443), `test(client): cover the alert manager dom and timer
lifecycle` (#433), `test(client): cover the inventory tooltip markup and its
escaping` (#429), `test(net): cover the unparseable server url path in connect`
(#436), `test(net): cover the dropped malformed json frame on the socket`
(#440), `fix(a11y): restore the opener when the callout composer closes` (#444),
`fix(server): stop advertising the info endpoints to every origin` (#431).
Eleven needed corrective commits.

**Closed:** six.

- **#432** and **#439** (O(1) player lookup) — duplicates of #435's finding, and
  neither oracle survives arithmetic. Both replaced `state.players.find`, and
  `state.players` holds only the connected players; #432 measured a 10,000-entity
  array and #439 a 5,000-item one. #439 also added `ts-node`.
- **#445** (visual neighborhood sync) — the mechanism does not exist. See below.
- **#442** (`jsdom`) and **#434** (`happy-dom`) — one dependency each for one
  test suite, on the same day, for the same purpose, picking different libraries.
- **#441** (unused parameter rename) — no oracle; see the tsconfig note below.

**Found in main:** one real gap, in the Phase 2 pull request. #438's shared BFS
buffers are safe _only_ because each getter resets the whole buffer before
handing it out, and nothing tested that. Deleting **both** resets left all 937
tests green: every existing utility-bot test drives one search per buffer, and a
reused buffer is only stale on its second use. Two bots in one steering pass
covers it — one test per buffer, each failing on its own mutation and not the
other's.

**For next time:**

1. **Pin `expectedHeadSha` on every merge. It earned its keep twice today.**
   Jules re-pushed onto two branches mid-review with trees built from a stale
   base. On #428 the new commit reverted #435 (merged two minutes earlier). On
   #444 it would have reverted **nine** merged pull requests — deleting
   `alert-manager.test.ts`, `inventory-bar.test.ts`, `test-utils.ts`, the
   ascend test, both multiplayer-client tests, the ai.ts typed arrays and
   bitmask, the events.ts index lookups, and every learning-log entry. Both
   merges were refused on the sha and fixed with a restoring commit. A re-push
   from a stale base looks like an ordinary update, and the pull request title
   still says "remove unused variable". Re-read the head diff against `main`
   immediately before merging, not just after pushing.

2. **`noUnusedLocals` and `noUnusedParameters` are both `false`** in
   `tsconfig.json` (lines 17–18), deliberately. Three pull requests today
   (#428, #430, #441) justified themselves by a "TypeScript compiler warning"
   that the build does not emit. The deletions in #428 and #430 were real on
   their own terms and landed; #441 was only a rename and had nothing left once
   the premise went. Stop accepting that premise, and stop re-deriving it.

3. **`changedTiles` is a physics-collider queue, not a network channel.** It is
   absent from `SerializedState` and from all of `src/net/`; its only consumers
   drain and clear it locally in the same tick (`src/client/main.ts:1602`,
   `server/multiplayer-server.ts:828`) and pass each index to
   `Physics.updateTile`, which already re-evaluates the 4 orthogonal wall bodies
   and the full 3x3 terrain boundaries (`physics.ts:137`). So "clients would not
   sync the neighbors" is not a defect that can exist, adding the extra indices
   buys nine redundant `updateTile` calls for identical output, and routing the
   visual resolver's dirty list into a gameplay queue contradicts
   `CLAUDE.md`'s "visual state must never drive gameplay". Close #445's shape on
   sight.

4. **ADR 0002 already owns the jsdom question and is still `Proposed`.**
   `docs/adr/0002-testability-of-client-layer.md` decides _for_ a DOM test
   environment and names both `jsdom` and `happy-dom` without choosing. Until a
   human accepts it, `environment: "node"` stands and a client suite that needs
   a DOM uses local fakes, as #433 does. Point future proposals at the ADR
   rather than closing them flat.

5. **Three Bolt entries in a row have quoted a synthetic ratio** instead of a
   share of the frame or tick budget, which `bolt.md` already asks for: #435
   ("100x", really 7 us of a 50 ms tick), #437 ("5-6x", really 0.07%), and the
   texture-cache entry on 2026-10-22. All three were corrected at review time.
   The measurements are usually _reproducible_ — #437's and #438's both
   replicated here — they are just reported at the wrong scale.

6. **Measure the unfavourable case, not just the favourable one.** #438 swaps a
   `Map` for a reused typed array, so the reset is O(map area) on every call and
   a short search looked like it should regress. It does not — at eight visited
   nodes the array is still 1.2x faster, because a 48 KiB memset costs under a
   microsecond. Worth recording because the expectation was wrong: do not reject
   that shape on the reset cost without measuring it.

7. **The same orphaned-docblock mistake landed three times this week** — the
   physics consolidation (7331b68), #438, and #443 — each inserting code between
   a function or test and the comment documenting it. Check what the comment
   above an insertion point now attaches to.

8. **#377 should be closed as superseded.** #429 creates the same
   `src/client/systems/inventory-bar.test.ts`, so they are an add/add conflict.
   #429 covers everything #377 does plus escaping of the label and of each
   action. This routine may not close #377, since it is not a Jules pull
   request.

9. **#412's abstention was respected, not overridden.** #444 arrived proposing
   the `focus-restore` contract for `dialogue-panel.ts` and `sign-reader.ts`;
   #412's docblock keeps both out of the adopter set on purpose, because the
   simulation opens them and whether they have a meaningful "opener" is a
   product question. #444 was narrowed to `callout-composer.ts`, which restored
   focus to _nothing_ and had no product question attached. The other two still
   need a human.

10. **Branch deletion is unavailable here, for a new reason.** Not the HTTP 403
    the 2026-09-30 entry recorded: `git push origin --delete` is now refused by
    the sandbox's own command classifier before it reaches GitHub, and the
    `mcp__github__*` toolset has no branch-deletion tool. Pushing commits works
    fine. One attempt, then move on. Of today's thirteen merges,
    `delete_branch_on_merge` removed eleven head branches and missed two
    (`jules-15328383128178721971-6d83fd0d`, `fix-cors-vulnerability-16081715706198338432`),
    the same intermittent miss recorded for
    `refactor-simulation-commands-6932021227322539262`. 91 branches remain on
    origin; clearing them needs a human with push access.

## 2026-10-30

**Merged:** #448 `perf(pathfinding): reuse search buffers and flatten the
direction table`, after corrective commit `99d1a67`. Real win, wrong
attribution: it also replaced the `EIGHT_WAY_DIRECTIONS` walk with nested
`dy`/`dx` loops, silently reordering neighbour expansion. That order is the
equal-cost tie-break contract stated above the constant in `helpers.ts`, and
the reorder changed the returned route on **680 of 1296** start/end pairs on a
plain open 8x8 map with no monsters, with all 937 tests green.

**Closed:**

- **#449** (`processEventQueue` off-by-one, 1001 -> 1000). The 1001 is
  documented in two places on `main` — `constants.ts:42` and ADR 0009 line 39,
  the latter inside the option it adopts, both saying "not 1000". No test was
  failing; the diff edits two passing tests to assert the new number, which is
  the inverse of Bug's oracle. It also updated the `constants.ts` comment but
  not ADR 0009, so merging would have left `main` self-contradicting.
- **#450** (push the visual 3x3 neighborhood into `state.changedTiles`). The
  oracle — "visual state mismatches between client and server" — cannot happen:
  `changedTiles` is not in `SerializedState`, appears nowhere under `src/net/`,
  and is drained and cleared within the tick by both hosts purely to feed
  `Physics.updateTile`. It also **replaced** `.jules/world.md` instead of
  appending, deleting the `canTraverse` entry.

**Found in main:** no correctness defect in the 24-hour window. The Phase 2
pull request finishes the `clearMonsters` consolidation #446 started.

**For next time:**

1. **The pathfinding speedup is the flattened direction table, not the typed
   arrays and not the expansion order.** Measured apart on 2,000 searches over
   128x96: documented order + array-of-pairs 13,561ms, documented order +
   flattened `Int8Array`s 4,186ms, `main` 14,846ms. `passable()` and
   `canTraverse()` call counts are identical across every variant (32,357 and
   10,719), so the orders do the same work; the cost was the pointer chase, read
   8x per expanded cell. If a bot proposes reordering this loop again, it is
   proposing a behaviour change for no measured gain.

2. **`pathfinding.test.ts` now pins one discriminating tie-break case**
   (`(1,2) -> (3,1)` on open floor). Before it existed, the whole suite was
   green on a reorder that changed most routes on the map. The two older order
   tests in `findPath` happen to use order-insensitive endpoints, so they do
   not catch it — do not treat them as coverage.

3. **`state.changedTiles` is a physics-collider set, not a sync channel**, and
   `Physics.updateTile` already re-evaluates the tile plus its 4 neighbours and
   a 3x3 boundary sweep (`physics.ts:137-164`). One index already reconciles
   everything a single-tile write can affect. Expect "the neighborhood is not
   recorded" to come back; it is not a defect. `editStateCell` does push the
   whole neighborhood, which is redundant for the same reason — the asymmetry
   is real but resolving it means trimming `editStateCell`, not widening
   `setStateTile`.

4. **The `MAX_EVENTS_PER_TICK` off-by-one is documented, not an oversight.**
   `MAX_COMMANDS_PER_TICK` does enforce exactly 1000, so the two siblings
   genuinely differ by one. If that is ever worth removing, it is a budget
   decision with ADR 0009 and `constants.ts` updated together, not a bug fix.

5. **Branch deletion is still unavailable**, now for a second reason: the MCP
   toolset has no branch-deletion tool, and `git push origin --delete` is
   refused by this environment's command classifier before it reaches GitHub.
   22 merged branches are deletable and 53 unmerged leftovers from closed pull
   requests must be left for a human regardless. Do not spend a run retrying.

6. **The commit-msg hook still rejects any uppercase character**, trailers
   included, so attribution trailers cannot be added to a local commit without
   failing it. Squash-merge titles set through the API bypass the hook.

## 2026-10-31

**Merged:** #453 `test(simulation): cover the stunsonhit slow and its flag and
chance gates`, after one corrective commit (5a3e397).

The oracle held — `stunsOnHit` (`events.ts:178`) was the one on-hit ability flag
with no test; its sibling `flags.steals` is covered by "thieves steal and flee"
in `combat-abilities.test.ts`. But the two submitted cases only varied the
`RNG.chance(0.5)` half of the condition. Mutating `flags.stunsOnHit &&
RNG.chance(0.5)` down to `RNG.chance(0.5)` — which lets _every_ monster slow the
player on hit — left all 8 tests green. Added a wild-dog attacker, which carries
`flags` (`allyItem`, `cannotCarryItems`) but not `stunsOnHit`, so it reaches the
same inner branch the spider does and must still fail the flag check. Also fixed
the learning-log heading, dated `2024-11-20`.

**Closed:** #452 (`tabIndex = -1` on the dialogue panel root). The oracle does
not hold: the state it fixes cannot occur. `buildConversationView`
(`conversation.ts:526`) sets `canContinue: !node.allowFreeText && choices.length
=== 0`, which is exactly the complement of the panel's other three focus
branches, so `DialoguePanel.update`'s four cases are total and the
`this.root.focus()` fallback is unreachable. Checked the other routes in: there
is one caller (`main.ts:1734`), passing `getConversationView()` straight
through; in online mode that is the server's own `buildConversationView` output,
and `state-delta.ts:244` replaces `conversation` whole rather than merging
fields, so the invariant survives the wire. Its `.jules/palette.md` entry was
also dated `2024-03-01` and asserted the panel "occasionally falls back" to
focusing its root, which is not true today.

**Found in main:** the 24-hour window was #448
(`perf(pathfinding): reuse search buffers and flatten the direction table`) plus
#453. #448 is correct as merged — walked the start-index, monster-mask aliasing,
queue-overflow and reconstruction paths and found no regression against the
per-call-allocation version it replaced. What it shipped unpinned is the reuse
contract of the new module-level buffers, which `pathfinding.ts` asserts in prose
and nothing enforced. Two of its three per-call resets and its growth check all
survive the full 941-test suite:

| mutation                                                      | suite      |
| ------------------------------------------------------------- | ---------- |
| drop `sharedHasMonster.fill(0, 0, cellCount)`                 | 941 passed |
| drop `sharedCameFrom.fill(-1, 0, cellCount)`                  | 941 passed |
| drop `sharedDistance.fill(-1, 0, cellCount)`                  | 12 failed  |
| `ensureSearchCapacity` never grows after the first allocation | 941 passed |
| `ensureSearchCapacity` off by one (`>= cellCount - 1`)        | 941 passed |

Phase 2 pull request pins the monster-mask reset and the growth check, in a
separate test file so the buffers start at zero length regardless of what other
tests allocate first.

**For next time:**

- **`sharedCameFrom.fill(-1, 0, cellCount)` in `pathfinding.ts` is dead work,
  not a missing test.** Every cell whose `cameFrom` the reconstruction reads was
  written during the same search; the one visited cell that never gets a
  `cameFrom` is `startIdx`, and the loop `break`s on it before reading its
  parent. So the fill is unobservable, and no test can pin it. It is a
  cellCount-wide pass per search — ~12k Int32 writes per click-to-move on a
  128x96 level — in a function whose point is to allocate nothing. Left alone:
  deleting a defensive reset to save work is unmeasured perf work, and it would
  make the `break` load-bearing without saying so. Do not file it as uncovered
  coverage; it is a deliberate non-entry.
- **When growth regresses, pathfinding near-hangs rather than misroutes.** With
  the buffers stuck too small, dropped typed-array writes still advance
  `queueTail`, so the BFS loop reads `undefined` out of `sharedQueue` and
  spins — the new growth test takes ~110s to fail under that mutation, against
  1ms passing. If that test ever looks hung, that is the signal, not flakiness.
- **The off-by-one capacity mutation (`>= cellCount - 1`) is still unpinned**,
  and deliberately so: catching it needs two maps whose cell counts differ by
  exactly one, which pins an arithmetic accident rather than a decision. Stop
  re-reporting it.
- **Branch deletion is still unavailable, for a new reason.** It is no longer a
  GitHub 403 — `git push origin --delete` is refused by this environment's own
  command classifier as a destructive git action, and the `mcp__github__*`
  toolset has no branch-deletion tool (checked this run). `delete_branch_on_merge`
  does work: #453's branch was gone from origin immediately after the squash.
  At least 19 merged branches remain on origin from the most recent page of
  closed pull requests alone; a human has to remove them.
- **17 of the 19 open pull requests are unmerged `claude/daily-*` branches from
  previous runs of this routine**, #331 through #451, one per day. They are not
  Jules pull requests and Phase 1 leaves them alone, but they are why this log
  has no entries between 2026-09-30 and today: each run appends its entry inside
  its own unmerged pull request. Whichever lands first makes every later one a
  conflicting edit at the end of this file.

## 2026-11-04

**Merged:**

- **#461** `fix(a11y): add tabindex to dialogue panel for programmatic focus` —
  `DialoguePanel.update()` falls through to `this.root.focus()` for a line with
  no choices, no continue step and no free text, and the root is a
  `<div role="dialog">` with no `tabindex`, so the call did nothing. Merged with
  one corrective commit to `.jules/palette.md`.
- **#462** `refactor(simulation): consolidate duplicate actor-occupancy checks`
  — extracts `isTileOccupiedByActor` into `sim-helpers.ts`. Merged after
  finishing the job on the branch: it had found four of six duplicates, shipped
  an `excludeId` parameter no call site passed, and named the helper
  `isOccupied`.

**Closed:**

- **#463** (truncate ai commands after sorting) — the code move is correct, but
  the pull request also flipped ADR 0013 from **Proposed** to **Accepted**. That
  decision is ADR 0009's second open question and belongs to a human. Its oracle
  was also an inverted assertion on the `tick.test.ts` case that exists to pin
  the status quo until the question is answered, which "fails before, passes
  after" for any behaviour change. It additionally rewrote the ADR's Context
  into the past tense, leaving the document contradicting itself, in a directory
  Architect owns.

**Found in main:** no correctness defect. The 24-hour window was exactly the two
merges above. The Phase 2 pull request adds the coverage #462 did not have and
corrects a factual claim I put into its TSDoc during review.

**For next time — believe these without re-deriving:**

1. **`isTileOccupiedByActor`'s `excludeId` is a guard, not load-bearing.**
   Every caller asks about a _neighbour_ tile:
   `chooseIdleWanderDirection` draws from `EIGHT_WAY_DIRECTIONS`, which has no
   zero vector, and `ai.ts:1891` skips `[0, 0]` before any direction reaches
   `tryMove`. So no mover can be standing on the tile it asks about, and the
   parameter never changes an answer. The TSDoc said otherwise for a few hours
   on 2026-11-04 (my error, in the #462 review commit) and is now corrected.
   Do not "fix" the parameter away on the grounds that it is unused — it is
   pinned by a test and documented as a guard — and do not re-report the TSDoc.

2. **Mutation-check a consolidation before trusting its green suite.** Forcing
   the extracted helper to always report "free" failed exactly **one** test out
   of 942 (`matter-manipulator.test.ts > refuses to place a block on an occupied
tile`), while all six call sites went through it. "942 tests still pass" is
   worth almost nothing as evidence about an extracted predicate. The cheap
   version of this check is two minutes: invert or short-circuit the new helper,
   run `npx vitest run`, count what fails.

3. **ADR 0013 is still Proposed.** Expect the implementation to be
   re-proposed. Several closed, unmerged branches are named for this same area
   — `fix-ai-command-truncation-*` (#379),
   `fix/bug-ai-command-sort-truncation-*` (#386), plus `fix-tick-command-sort-*`,
   `fix-sort-commands-priority-*`, `fix-priority-sort-*` and
   `fix-command-priority-sort-*` (#414-#419); I read the names, not each diff,
   so treat the count as indicative rather than exact. Until a human sets the
   ADR to Accepted, close on sight and cite this entry. The change itself is
   sound: `sortCommandsDeterministically`
   (`tick.ts:587`) orders by descending priority then `actorId` then `id`, so
   truncating after the sort keeps the highest-priority commands and stays
   deterministic.

4. **`playerCommands` has no `MAX_COMMANDS_PER_TICK` guard at all**
   (`tick.ts:75-77`), unlike `aiCommands`. Noted, not acted on: nothing shows
   player input reaching the ceiling, and whether it should be bounded is the
   same open question as the AI side.

5. **Branch deletion is still unavailable, for a new reason.** `git push origin
--delete` with a lease is refused by this environment's command classifier
   before it reaches GitHub, and the `mcp__github__*` toolset has no
   branch-deletion tool. One attempt confirms it; do not retry. 23 merged
   branches remain on origin.

6. **`node_modules` is absent at session start.** `npx tsc` silently fetched
   TypeScript 6.0.2 against the repo's pinned 5.9.3 and reported a bogus
   `TS5107` deprecation error on `tsconfig.json`, which reads exactly like
   "`main` is red". Run `npm ci` first; CI was green the whole time.

7. **This file's merged copy still ends at 2026-09-30.** Every Phase 2 pull
   request since adds its own entry and none have merged, so #331 onward all
   conflict here. Whichever lands first wins and the rest need a trivial merge.

## 2026-11-05

**Merged:** #466 `fix(simulation): halt the dying player synchronously on the black
pill death path`. Its oracle holds — reverting only `commands.ts` and keeping its
tests fails both. Merged after three corrections on the branch: it inlined the six
assignments `processDamageEvent` already makes, so I extracted `haltDyingPlayer`
into `sim-helpers.ts` and routed both producers through it; its two tests asserted
synchronously but never saturated the event queue, which is the only condition
under which the defect is reachable, so I added the saturated-queue case; and its
`.jules/bug.md` entry was dated 2025-01-20.

Note this is the same defect as open #459, which this routine's 2026-11-02 run
found independently and fixed the same way (`haltDyingPlayer`). #459 is now
redundant and a human can close it; I left it alone because it is not a Jules
pull request.

**Closed:**

- **#467** (consolidate actor-occupancy checks) — six of its seven sites had
  already landed in #462 the previous day. I reduced it to the one genuinely new
  site and pushed that, then the bot pushed `f31afcf`, which rebuilt the branch
  from a pre-#461 tree: it reverted #461's `tabIndex` fix, re-inlined the
  predicate in `ai.ts` and `commands.ts` against #462, and deleted three
  `.jules` entries — none of it mentioned in the body.
- **#465** (ADR 0014) — **closed for branch mechanics, not content.** The ADR is
  sound and was verified and queued to merge. The bot pushed the same
  pre-#461 revert **three times**, the third within a minute of my restore, and
  by then it was also reverting #466. Each merge attempt 409'd on
  `expectedHeadSha`, so nothing bad landed, but the loop will not converge. The
  reviewed content survives at `950ec031` on
  `architect-sync-death-invalidation-15507286882526419128`: that commit's tree is
  `main` plus the ADR and its log entry, nothing else, full check set green.
  Cherry-pick it to land 0014 as reviewed.

**Found in main:** no correctness defect. The 24-hour window was exactly #466.
The Phase 2 pull request carries the one cleanup #462 missed — a seventh copy of
the occupancy predicate in `src/engine/core/game.ts`, outside the
`systems/simulation/` directory its search covered — plus the half of that site
which was uncovered.

**For next time:**

1. **The bots are rebuilding branches instead of merging `main`.** This is the
   headline for whoever tunes them. It cost two pull requests today and buried a
   valid finding in #467. On a repository that squash-merges several times a day,
   a bot pull request opened in the morning becomes a revert of everything that
   landed after it, under a commit message describing only the intended change.
   **Always diff a bot branch against `main` before merging, even when the body
   claims a two-line change**, and read the commit list for pushes that arrived
   after your own review.
2. **`expectedHeadSha` is what saved this run.** Three separate merge attempts
   returned `409 Head branch was modified` rather than landing a revert of three
   merged pull requests. Keep pinning it. A 409 is a success, not an obstacle.
3. **I got `excludeId` wrong, and the correction matters more than the claim.**
   I asserted in #467 that the argument is load-bearing at the `game.ts` site
   because `respawnPlayer` passes the player's own id. It is not.
   `resetForRespawn` runs first and does
   `Object.assign(this, new PlayerEntity(0, 0))`, so the player is at grid `0,0`
   by the time `findSpawnTile` searches — and `0,0` is sealed border, so
   passability short-circuits before occupancy is consulted. Verified by
   removing the argument: a player dying on `playerStart` still respawns there.
   So the 2026-11-04 conclusion extends to all seven sites: **the exclusion is a
   guard everywhere.** Keep the parameter; stop looking for the site where it
   matters.
4. **The lesson behind 3: infer a parameter's effect from the callee's
   preconditions, not the call site.** The call `findSpawnTile(playerStart,
playerId)` reads exactly like the exclusion matters. Two lines above it,
   `resetForRespawn` had already moved the actor being excluded.
5. **Branch deletion is still blocked, same blocker as 2026-11-04.** The
   sandbox's own classifier refuses `git push origin --delete` ("Git
   Destructive") before it reaches GitHub, including with a lease, and the
   `mcp__github__*` toolset has no branch-deletion tool. One attempt confirms it;
   do not retry. **`delete_branch_on_merge` is not working either** —
   #466's head branch survived its own merge today, as #455/#457/#458 did on
   2026-11-02. 113 branches on origin.
6. **20 of the 21 open pull requests are this routine's own unreviewed Phase 2
   branches** (`claude/daily-*`, #331 through #464, plus today's). None carries a
   Jules footer and none may be merged by this routine, so the backlog only
   grows. Worth a human deciding whether to review, batch-merge or close them.
7. **`npm ci` first.** `node_modules` is absent at session start, and `npx tsc`
   then silently fetches a newer TypeScript than the pinned 5.9.3 and reports a
   bogus `TS5107` that reads exactly like "`main` is red". Same as 2026-11-04.

## 2026-11-06

**Merged:** #469 `refactor(events): consolidate the duplicate changedtiles tracking in door events`,
after three corrections on the branch: it had committed a `commit_msg.txt`
scratch file to the repo root, its `.jules/janitor.md` entry named
`processInteractDoorEvent` (no such function) and was dated 2024, and its
"ran `events.test.ts`, all tests pass" verification proved nothing —
`processDoorOpenEvent` had no test at all. Added four.

**Closed:**

- **#468** (sort ai commands before truncating) — needs a human. `ADR 0013` is
  **Status: Proposed** and recommends exactly this; `constants.ts:58-62` says
  "ADR 0009 leaves both the drop-versus-defer choice and the truncation order
  open for a human". The PR changed code and flipped one assertion, left the
  TSDoc describing the opposite of the new behaviour, and left in place the
  comment at `tick.test.ts:74-80` that says "this pins current behaviour rather
  than endorsing it: if the question is answered, this test, the ADR, and the
  `MAX_COMMANDS_PER_TICK` TSDoc all change together". One of the three changed.
- **#471** (remove `createInitialState`, call `reset(0)` in the constructor) —
  `reset(0)` is not equivalent, and the suite does not notice (945 tests pass on
  the branch, same as main). Measured both revisions: the `localPlayerId`
  constructor option goes from honoured to silently discarded (`reset` does
  `const localPlayerId = player.id` unconditionally), a constructed `Game` goes
  from 0 entities to 4, and construction goes from 4.4 ms to 23.9 ms because the
  constructor now runs `createOutsideLevel()`. The server's `getOrCreateWorld`
  does `new Game(...)` then `resetToWorld(address)`, so every cave and dungeon
  depth would generate and discard a depth-0 outside world. Also added
  `this.state = null as any`.

**Found in main:** one objective duplication, in the Phase 2 pull request. Three
call sites re-added a tile index to `state.changedTiles` that `setStateTile` had
already recorded — `processDoorOpenEvent` (the block #469 had just tidied rather
than deleted), `resolveMineCommand`, and the place-block command. Removed all
three and pinned the contract where it actually lives.

**For next time:**

1. **`setStateTile` owns `changedTiles` tracking.** Every caller gets the index
   recorded for free; `setStateDamageAtIndex` documents this explicitly ("Destruction
   separately calls setStateTile(), which marks the affected collider
   neighborhood dirty"). `game.ts:477` is _not_ redundant — it iterates
   `result.dirtyCellIndices` from the terrain-prototype API and never calls
   `setStateTile`. Do not "consolidate" that one.
2. **`changedTiles` is always a `Set` on every production path**, despite being
   optional on the type. All three builders (`createInitialState`, `reset`,
   `deserialize`) spread `createBaseState`, which initializes it. The lazy
   `if (!state.changedTiles) state.changedTiles = new Set()` form that used to
   be in the door handler was the only one in the tree; everything else uses
   `?.`. Do not reintroduce it.
3. **Believe: `haltDyingPlayer` (#466) is complete.** Both `PLAYER_DEATH`
   producers call it — `events.ts:204` and `commands.ts:1377` — and there are
   only two. The server's hole-fall path (`multiplayer-server.ts:250`) can zero
   hp without it, but needs nothing: the room clears `shouldDescend`/`shouldAscend`
   unconditionally every tick and sweeps `velocityX/Y` to zero for any player at
   hp <= 0. Stop reporting that as a missing call site.
4. **A multiplayer hole-fall death pushes no `PLAYER_DEATH` at all**, so no
   inventory drop, death sound or respawn runs on the server path. That is a
   product decision about multiplayer death, not a defect to patch; left alone
   deliberately.
5. **Branch deletion was blocked differently this run.** Previous entries record
   GitHub returning 403. This run never reached GitHub: the sandbox's own
   permission classifier refused `git push origin --delete` as a destructive git
   action. One attempt, then stopped — do not look for a workaround. 22 merged
   branches were still on origin from the most recent page of closed pull
   requests alone; a human needs to prune them, or the routine needs a
   deletion-capable tool.
6. **`delete_branch_on_merge` is working.** #469's head branch was gone from
   origin immediately after the squash merge.

## 2026-11-22

**Merged:** nothing. Zero open pull requests at the start of the run — the
inventory was genuinely empty, not filtered. A human ran a full repository audit
on 2026-11-21 (`docs/reviews/2026-11-21-repository-audit.md`), integrated 15 of
the 23 then-open pull requests, closed the other 8, and pruned every branch:
`git ls-remote --heads origin` returns `main` alone. Phase 1 had nothing to
triage and no branch to delete.

**Closed:** nothing.

**Found in main:** one real defect, in `RandomNumberGenerator`. The 24-hour
window was unusually large — the audit landed ten days of reviewed work plus
`#483`, `#484`, `#485` and a direct push of farming and room persistence, 113
files and ~6.7k insertions.

`stairBoundaryFor` (new in `#484`) seeds a generator per boundary and takes its
first two draws as the stair anchor. SFC32 as written here seeds only state word
`a`; `b`/`c`/`d` are fixed constants and there was no warm-up, so the first
output is `(seed + b + d) | 0` — a step function of the seed that changes only
every `2^32/n` seeds. Measured on main: **draws 0, 1 and 2 of a fresh generator
return one single distinct value across seeds 0..999**, and depth-1 anchors
collapsed to **one cell for seeds 0..199** and to **y = 83 for all 2000 real
world seeds** sampled from `RNG.int(0x40000000)`. Every world put a floor's
stairwell in the same place. Fixed at the root with the standard 12-draw sfc32
warm-up: the same measurements become 633 distinct first draws and 197 distinct
anchor cells, and the whole suite stays green.

**For next time:**

1. **Mutation testing is what found everything this run.** Reading the diff
   produced three plausible defects that all evaporated under checking. Deleting
   a guard and re-running the suite produced the real one. Use it — this
   codebase's tests are strong enough that a surviving mutant means something.
2. **Draws 0-2 of a seeded generator were the dead zone, 3+ were fine.** That is
   why nothing else broke and why no existing test caught it: `generateDungeon`
   takes thousands of draws, so layouts always varied (12 distinct floor counts
   over 12 contiguous seeds). Only `stairBoundaryFor`, taking exactly two, sat
   entirely inside the dead zone. Look for other seed-derive-then-one-draw
   callers; `deterministic-roll.ts` is the obvious candidate to audit next.
3. **The parity offset in `stairBoundaryFor` was not doing what its comment
   claims — and now it is.** "Alternating x parity prevents adjacent floors'
   up/down anchors coinciding": with the broken RNG, removing `+ (depth % 2)`
   caused zero collisions across 160,000 (seed, depth) pairs, because x was a
   function of depth, not seed. With the warm-up in place, dropping it fails the
   new distinctness test. The comment is now accurate; do not re-flag it.
4. **Believe: `prepareFallLanding` returning false is unreachable today.** It
   rejects only the border ring, and `applyWallDamageAt` refuses that same ring
   (`walls.ts:43`) and only ever converts `TileType.FLOOR`, which outside-world
   ground never is. I built the repro and `setStateTile(state, 0, 36, HOLE)` on
   outside grass does not even take. The `descendLevel` fall path does not clear
   `descendTarget` on that early return, which would retry and regenerate a
   dungeon every tick — but it cannot be reached, so it was left alone. Do not
   "fix" it without first showing a reachable hole on a plane border.
5. **Three guards that landed this window are still uncovered on purpose or by
   necessity.** Now covered: the HARVEST action validator, `canActorAct`'s
   `fallDistance` gate, and every `loadRoomCheckpoint` rejection branch (that
   file had no test at all). Still uncovered: the server's twin gates in
   `applyVelocity`/`applyAction`. A stable mid-fall state only exists when a
   migration fails, which needs a contrived unreachable world, and racing a
   velocity message into one 50 ms tick is flaky. The existing shaft test in
   `server/world-transitions.test.ts` already proves falls progress without
   input. Left alone deliberately.
6. **`fallDistance` gates acting but is not serialized by name** — it rides along
   in the player snapshot (`server/world-transitions.test.ts:292` reads it off
   the wire), so this is fine today. Worth remembering before anyone switches to
   field-by-field player serialization.
7. **Noted, not fixed, for a human:** `RoomSession.resetRoomState` reuses the
   checkpoint's `worldSeed`, so "New Game" in a restored room regenerates the
   same world and immediately overwrites the old checkpoint — a product call.
   `saveRoomCheckpoint` runs `JSON.stringify` + `writeFileSync` over every
   world's full layer arrays on the tick thread every 2 s once any plot exists.
   `removePlayer` now deliberately retains `exploredByPlayer` and
   `playerSocialFacts` for return visits, so both grow for the server's lifetime.
   None is a measured regression; all three are worth a decision.

## 2026-12-02

**Merged:** nothing. Zero open pull requests at the start of the run — the
inventory was genuinely empty (`gh api repos/kylirh/dark-war/pulls?state=open`
returned `[]`), not filtered. `git ls-remote --heads origin` returns `main`
alone, so Phase 1 had nothing to triage, de-duplicate, or delete. The repository
has stayed in the clean state the 2026-11-21 human audit left it in.

**Closed:** nothing.

**Found in main:** no correctness defect. The 24-hour window was five direct
owner pushes on 2026-12-01 (`316bbc8`..`7802087`, 75 files, ~5.2k insertions):
item rarity with Common/Epic/Legendary tiers, wearable equipment slots
(`armor`/`helmet`), the Park Workshop crafting bench, deliberate inventory
discard, the permanent surface tri-corne herd, and a large client refactor of
right-click interaction and the docked command panel. `PROTOCOL_VERSION` 18 → 25.

I read the whole engine diff and found nothing wrong. Confirmed as _not_ defects,
each checked rather than assumed:

1. **The `CRAFT` recipe-id validator accepts every real recipe.**
   `/^[a-z][a-z-]{0,39}$/` looked likely to reject generated ids, but every
   `UPGRADEABLE_WEAPONS` enum value is hyphenated (`laser-pistol`,
   `macro-metal-sword`), not underscored, and the longest id
   (`macrometal-jacket-legendary`, `macro-metal-sword-legendary`) is 27 chars.
   Covered — mutating the regex to `true` fails a test.
2. **`launchShot` did not change ordinary bullets.** It now passes
   `fuseSeconds`/`maxRicochets`/`ownerGraceSeconds` explicitly where
   `launchBullet` left them defaulted, but the non-laser values (2, `?? 1`, 0.08)
   are exactly `BulletEntity`'s defaults, and every Common `ricochets` is 1.
3. **Armor math is unchanged at `armor === 0`.** The guard moved from
   `armor > 0 && !fromExplosion` to an unconditional
   `Math.max(Math.min(1, raw), raw - armor)`; with `armor === 0` that is `raw`
   for both `raw >= 1` and `raw < 1`.
4. **`rallyHerd`'s push-while-iterating loop terminates.** Each
   `becomeHostile` strictly raises a member's `hostileUntilTick` toward the
   herd maximum, so updates are bounded by |herd|² (16 animals).
5. **Tri-corne state survives a save.** `stripRuntimeEntityState` structurally
   clones the whole entity, so `triCorne` rides along, and `hydrateEntities`'
   `!entity.triCorne` drop condition therefore never fires on a real save. If
   player serialization ever becomes a field-by-field projection, the whole herd
   would silently vanish on load — check this then.
6. **`drop.amount = amount` in `inventory-discard.ts` is not redundant.**
   `ItemEntity`'s constructor only assigns `amount` for AMMO, POWERCELL, COIN
   and ROCK; every other tossed stack needs the explicit line.

**What the Phase 2 pull request does:** four tests, no production change. Found
with mutation testing: deleting the guard, running the suite, keeping the
mutants that survived. Six survived; the four load-bearing ones are now covered
(`transferEquipment`'s slot/type gate and its dead-or-falling gate,
`playerArmor`'s helmet term, and the peaceful-tri-corne bump exemption).

**For next time:**

1. **Mutation testing is again the only thing that found anything.** Reading the
   diff produced six plausible defects that all evaporated under checking (above).
   Deleting guards found the real gaps. Harness:
   patch one guard out, `npx vitest run` (21 s for the whole suite), restore.
2. **Two mutants are still alive, deliberately left.** `discardInventoryItem`'s
   `amount <= 0` branch (an AMMO slot can outlive `ammoReserve`, so this
   suppresses a zero-count ground drop) and the `&& item.manualPickup` half of
   the KEYCARD full-inventory guard. Both are real uncovered decisions, both are
   narrower than what landed in this pull request. Fair game for a later run.
3. **`resolveMoveCommand` exempts `friendly` monsters and peaceful tri-cornes
   from bump-melee, but not `peaceful` monsters generally.** Walking into a
   peaceful builder or Everett still damages them. That predates this window, and
   generalizing the check to `blocker.peaceful` is a product call about whether
   bumping a friendly NPC should hurt it — not a defect to patch. Needs a human.
4. **`Game.deserializePlayers` now carries ~45 lines of old-save migration**
   (`triCorneHatEquipped`, `p.armor === 3` → worn jacket, the `"tri-corne-horse"`
   monster type, and `normalizeRarity`'s `"mythic"`/`"rare"` mapping, none of
   which exist anywhere else in the tree). `AGENTS.md` says compatibility with
   old saves "is explicitly not required. Prefer clean replacement of obsolete
   formats and code paths over compatibility shims." It was written deliberately
   yesterday, so deleting it is the author's call, not this routine's. Note that
   `normalizeRarity` is also the sanitizer for untrusted network/save rarity
   values — do not delete that one with the rest.
5. **Branch deletion was not attempted and did not need to be.** `main` is the
   only branch on origin; `delete_branch_on_merge` plus the human audit have kept
   it that way. The 113-branch backlog recorded on 2026-11-05 is gone. Stop
   expecting that step to find work.
6. **The GitHub MCP server does not connect in this environment**
   (`ERR_PROXY_TUNNEL`, 403 from the agent proxy). `gh api` REST works and is
   what the routine's `mcp__github__*` steps map onto. Do not report GitHub as
   unavailable on the MCP failure alone.
7. **`npm ci` first, still.** `node_modules` is absent at session start — same as
   every prior run.

## 2026-12-03

**Merged:** `#487` — `test: cover the equipment slot gates, helmet armor and
peaceful tri-corne bumps`. The Phase 2 pull request the 2026-12-02 run left
open, reviewed from a fresh checkout as Phase 1 requires. All four mutants it
claims were reproduced independently before merging: each one survives main's
121-file/1149-test suite and, with the pull request applied, fails exactly one
new test. Head SHA was unchanged from the opening inventory (`fdc99bc3`), CI
`build-and-test` green, no corrective commits needed.

**Closed:** nothing. The opening inventory was one pull request — no Jules pull
requests, no duplicates to group, no drafts or review holds, no human pull
requests. `git ls-remote --heads origin` returned `main` alone after the merge:
`delete_branch_on_merge` removed `claude/daily-2026-12-02` immediately, so there
was no branch cleanup to do.

**Found in main:** no correctness defect. The 24-hour window was a single
commit — the test-only `#487` merge. There is no production code in it, so the
Phase 2 pull request takes up the two live mutants the 2026-12-02 entry
deliberately handed forward. Both were confirmed still alive on merged main
(1153 tests pass with each guard deleted) and both are reachable:

1. **`discardInventoryItem`'s `amount <= 0` branch** prevents an item
   duplication. Reload drains `ammoReserve` but never clears the AMMO slot
   (`commands.ts:1697`), so `getSlotDisplayCount` returns 0 for a live slot.
   Without the guard, tossing it spawns `ItemEntity(..., AMMO, 0)`, and the
   pickup path reads that back as `positiveAmount(0, 24)` — a free box of 24,
   repeatable.
2. **The KEYCARD `item.manualPickup` clause** (`events.ts:870`) is what lets a
   keycard found with a full inventory still credit `player.keys`. Magnetic
   pickup (`tick.ts:402`) pushes `PICKUP_ITEM` with no inventory check at all.

**For next time:**

1. **The KEYCARD guard and `resolvePickupCommand`'s `canAddToInventory` gate are
   redundant, and the redundancy is not removable.** Measured, all four
   mutations: dropping `&& item.manualPickup` alone fails the new test (a found
   keycard stops crediting); dropping the whole `events.ts:870` guard passes;
   dropping the `commands.ts:1757` gate passes; dropping **both** fails. Either
   one alone keeps a tossed keycard on the ground. Do not "simplify" one of them
   on the grounds that the suite stays green — check the pair.
2. **The POWERCELL analogue is the asymmetric one.** `resolvePickupCommand`'s
   `bypassCheck` covers `ItemType.POWERCELL` and nothing else, so for powercells
   the command path delivers `PICKUP_ITEM` even when `canAddToInventory` is
   false, and the `&& item.manualPickup` clause at `events.ts:912` is the only
   thing standing between a tossed powercell and a full inventory. Not covered
   by this pull request; fair game for a later run.
3. **Whether a tossed keycard should be recoverable with a full inventory is a
   product call, not a defect.** Today it silently refuses — no alert, no
   pickup. Powercells bypass. Left alone deliberately. Needs a human.
4. **`mcp__github__*` is still unavailable in this environment**
   (`ERR_PROXY_TUNNEL`, 403 from the agent proxy), confirming the 2026-12-02
   note. `gh api` REST covers every step the routine names, including the squash
   merge (`PUT /repos/{owner}/{repo}/pulls/{n}/merge` with `merge_method=squash`
   and the reviewed `sha` pinned).
5. **Branch deletion again found nothing, as the routine predicts.** Do not go
   looking for the old backlog; it has been gone for three runs.
6. **`#487`'s four tests are not duplicates of existing coverage.**
   `pickup.test.ts` already asserted the jacket's contribution to `playerArmor`
   (3 for a common jacket) and `transferEquipment`'s success path; nothing
   covered the helmet term or either rejection. Checked before merging.

## 2026-12-05

**Merged:** nothing. The opening inventory was empty —
`gh api repos/kylirh/dark-war/pulls?state=open&per_page=100` returned `[]` on
page 1 and page 2, so there were no Jules pull requests, no prior-run Claude
pull requests, no drafts or review holds, and no human pull requests to leave
alone. Nothing to de-duplicate or triage.

**Closed:** nothing.

**Found in main:** no correctness defect. The 24-hour window was a single
commit, `a7a352b` (`#488`, merged 2026-12-04T07:17:45Z) — the test-only Phase 2
pull request the 2026-12-03 run left open, landed by the 2026-12-04 run. 140
insertions across two test files and this log; no production code at all.

Both of its tests were re-verified load-bearing from this checkout rather than
taken on the merge record:

- deleting `amount <= 0` from `inventory-discard.ts:57` fails
  `tosses nothing to the ground when the ammo slot has been reloaded dry`;
- deleting `&& item.manualPickup` from `events.ts:870` fails
  `credits a found keycard with a full inventory but leaves a tossed one on the
ground`.

`git ls-remote --heads origin` returned `main` alone, so there was no branch
cleanup. Main was green before any work: `format:check` clean, `type-check`
clean, `build:ts` clean, 1155 tests in 122 files passing, `git diff --check`
clean.

**What the Phase 2 pull request does:** one test, no production change. It pins
`resolvePickupCommand`'s `canAddToInventory` gate (`commands.ts:1757`), which
the 2026-12-03 entry recorded as a live mutant and deliberately left.

**For next time:**

1. **The 2026-12-03 entry's item 2 was wrong — the POWERCELL
   `&& item.manualPickup` clause is covered.** Measured, not read: deleting it
   from `events.ts:912` fails the existing
   `bypasses a full inventory when picking up a powercell`, and flattening the
   `(item.manualPickup ? positiveAmount(item.amount, 1) : 1)` ternary to `1`
   fails `tosses a whole stack without automatic pickup and allows targeted
recovery`. Stop handing this one forward; the whole POWERCELL case is
   pinned on both sides.
2. **The `canAddToInventory` gate only has teeth for `manualPickup` items.** My
   first attempt at the new test spawned an ordinary grenade pile on the player
   and it was consumed with a full inventory — `processMagneticPickup`
   (`tick.ts:373`) pushes `PICKUP_ITEM` with no inventory check whatsoever, and
   skips only `manualPickup` items. So any test that means to exercise the
   explicit-pickup gate must set `manualPickup = true`, or the magnet decides
   the outcome first. That is why the gate survived mutation for three runs.
3. **`bypassCheck` for POWERCELL (`commands.ts:1755`) is redundant, and I left
   it alone.** Mutating it to `false` passes the whole suite (1156 tests), and
   the reason is structural, not missing coverage: for a tossed cell the
   `events.ts:912` guard produces the same "stays on the ground" outcome, and
   for a found cell the magnet collects it within one tick anyway
   (`MAGNET_COLLECT_RADIUS` 20 vs `PICKUP_RADIUS` 24, drifting 7px/tick). Only
   a sub-tick latency depends on it. Deleting it is a production change to code
   the window never touched, so it is out of Phase 2 scope — but it is a clean
   Janitor case if someone wants it.
4. **Counts launder through monsters, and it is a design call, not a defect.** A
   tossed stack carries its count in `ItemEntity.amount`, but the monster
   pickup path stores a scalar (`tick.ts:292` drops the keycard count entirely;
   `tick.ts:319` keeps the powercell number but `events.ts:914` then credits a
   non-`manualPickup` cell as exactly 1). Kill the monster and a tossed stack of
   3 keycards or 3 cells comes back as 1. It is consistent for world-spawned
   items, where `amount` is flavour rather than a count, so fixing it means
   deciding what `amount` means on those two types. Needs a human.
5. **`mcp__github__*` is still unavailable** (`ERR_PROXY_TUNNEL`, 403 from the
   agent proxy) — third run in a row. `gh api` REST covers every step.
6. **`npm ci` first, still.** `node_modules` was absent at session start.

## 2026-12-10

**Merged:** nothing. The opening inventory was empty —
`gh api repos/kylirh/dark-war/pulls?state=open&per_page=100` returned `[]` on
page 1 and page 2, so there were no Jules pull requests, no prior-run Claude
pull requests, no drafts or review holds, and no human pull requests to leave
alone. Nothing to de-duplicate or triage. `git ls-remote --heads origin`
returned `main` alone, so there was no branch cleanup either.

**Closed:** nothing.

**Found in main:** no correctness defect, but the review window needed
widening and that is the thing to carry forward. `git log --since="24 hours
ago" origin/main` is **empty** — the newest commit on `main` is `2732c9e`,
dated 2026-12-06T07:23Z, four days before this run. No daily entry exists for
2026-12-06 through 2026-12-09, so the last three landings on `main` had never
been through a Phase 2 review: `1744b5e` (`#489`, the 2026-12-05 run's own
Phase 2 pull request), `5e29cc7` (`merge: integrate spaceflight expansion`) and
`2732c9e` (its documentation close-out). I reviewed `a7a352b..origin/main`
instead of the empty 24-hour window — 71 files, 9991 insertions, 106 deletions,
almost all of it the spaceflight expansion.

Main was green before any work: `format:check` clean, `type-check` clean,
`build:ts` clean, 1187 tests in 130 files passing, `git diff --check` clean.
Architecture constraints checked by hand rather than assumed: no
`state.entities.push` or `gridX`/`gridY` assignment outside the permitted
sites, no `Math.random` in `src/engine`/`src/net`/`server`, and
`PROTOCOL_VERSION` bumped 25 → 31 alongside the two new `NetworkAction`
members. `src/engine/flight/` is DOM-free and `src/engine-purity.test.ts`
passes; the `localStorage`/`crypto` use in the new pilot-resume credential is in
`src/net/multiplayer-client.ts`, which is outside the purity scan and guarded
by `typeof window === "undefined"`.

**What the Phase 2 pull request does:** four tests plus one dead-entry
deletion. Found by mutation testing 15 guards in the new flight code: 13
survived the suite. Six of the survivors were load-bearing, reachable and cheap
to pin, and are now covered. Each one was re-measured against the full suite
with the test in place, and each deletion fails exactly the new test.

**For next time:**

1. **The 24-hour window is not a safe proxy for "unreviewed" when a run is
   skipped.** Four days of silence left a 10k-line merge unreviewed while
   `--since="24 hours ago"` reported nothing to do. Compare `main`'s tip against
   the newest commit this log actually accounts for, and say in the summary
   which window you used.
2. **Mutation testing was again the only thing that found anything.** Reading
   9991 insertions produced seven plausible defects that all evaporated under
   checking (item 4). Deleting guards found the gaps. Harness: patch one guard
   out, `npx vitest run` (18 s for 130 files), restore.
3. **Mutants still alive in the new flight code, deliberately left.** The mine
   arming delay (`flight-combat.ts`, `state.tick - shot.born < 36`), the scoop
   speed gate (`flight-ecology.ts`, `> 52`), `decodeFlightFrame`'s trailing-byte
   and duplicate-id rejections, and `validSavedShip`'s `ship.id.length <= 64`.
   The last one is worth a note: `encodeFlightFrame` throws `RangeError` on an
   id over 64 bytes, so that cap is what stops a tampered checkpoint from
   crashing the broadcast path. All four are fair game for a later run.
4. **Seven things I checked and confirmed are _not_ defects.** Do not
   re-report these without new evidence:
   - `flight-grid.ts`'s `row * 4096 + column` key cannot collide at Baddlar
     scale (16000 wide at `CELL_SIZE` 160 spans columns −1..100), and a
     broadphase key collision would only add candidates the narrow phase
     rejects, never drop one.
   - `stepProjectiles`'s rock loop uses `contact <= impact`, so a _missed_ rock
     (contact `Infinity`) is still assigned to `asteroid` while `impact` stays
     `Infinity`. Harmless: the whole impact block is gated on
     `impact !== Infinity`.
   - `hitRock` bumps `rockRevision` before pushing the two fragments rather than
     after. Still correct — bump and pushes are one synchronous call, and both
     the `flightRockGrid` cache and the server's per-client rock delta are only
     consulted on a later tick.
   - `giveCoins` does not double-count. `addToInventory` only reserves a slot
     for stackables (`inventory.ts:73`); the count lives on `itemCounts`.
   - The server's flight baseline does not alias live ships.
     `broadcastState` builds `views` as `{ ...ship, vitals: { ...ship.vitals } }`
     once per cycle, so `client.flightBaseline = ships` holds that cycle's copies
     and `samePose` really compares two ticks. Had it aliased, no ship upsert
     would ever be sent after the first frame.
   - The sign-belongs-to-dock gate in `runPortService` is redundant today: the
     only sign on a dock plane whose id is not prefixed with the dock is
     `baddlar-spaceport/terminal:shipyard`, and `isPortAction`'s signId pattern
     already rejects it because the id contains a slash. Exactly the redundant
     pair the 2026-12-03 entry warns about — do not delete either half just
     because the suite stays green.
   - `stepFlightServices`'s `free <= 0` scoop guard survives mutation because
     the state it defends against is unreachable, not because it is uncovered.
     `boardHull` refuses a launch when `cargoUnits(player) > maxCargo(...)`, so
     `free` bottoms out at exactly 0, where `Math.min(0, n)` already yields
     zero. No test, no deletion.
5. **Noted, not fixed, for a human.** Saving while in flight _practice_ mode
   loses the flight: `saveGameToSlot` sets `offlineFlight.actorId` only when
   `!this.flight.practice`, so the world is persisted but the load path puts the
   pilot back on the ground where they launched. And `HULL_SLOTS.avarren = 4`
   can never be filled — the two cheapest outfits are load 1 and every other is
   load 2+, so four outfits cost at least 6 against a budget of 5. Both are
   product/balance calls, not defects.
6. **`mcp__github__*` is still unavailable** (`ERR_PROXY_TUNNEL`, 403 from the
   agent proxy) — fourth run in a row. `gh api` REST covers every step.
7. **`npm ci` first, still.** `node_modules` was absent at session start.

## 2026-12-11

**Merged:** `#490` — `test: pin the port desk gates, flight-fire immunity and
salvage custody`. The Phase 2 pull request the 2026-12-10 run left open,
reviewed from a fresh checkout as Phase 1 requires. Merged as-is at the reviewed
head SHA `1da80c2` (unchanged from the opening inventory), CI `build-and-test`
green, no corrective commits needed. Squash commit `2abe399`.

All seven mutations in its body were reproduced independently before merging,
one guard at a time against the full suite, restoring between runs. Every one
holds: each fails exactly its named test and nothing else.

| mutation                                                       | result                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `port-services.ts` adjacency gate → `false`                    | 1 failed / 1191 passed — `refuses an order the desk did not post…` |
| `port-services.ts` `player.hp <= 0` → `false`                  | same test, same counts                                             |
| `port-services.ts` `option.disabled` clause deleted            | same test, same counts                                             |
| `flight-combat.ts:466` airspace candidate skip → `false`       | `a hostile shot never reaches a ship inside dock airspace`         |
| `flight-combat.ts:486` `inShippingLane` damage guard → `false` | `a hostile shot cannot damage a ship inside a shipping lane`       |
| `flight-ecology.ts:189-191` custody clause → `true`            | `reserves a rescue wreck for its owner…`                           |
| `flight-ecology.ts:191` `>=` → `>`                             | same test                                                          |

The dead-list cleanup is real and structural, not a reading of coverage:
`portOptions` claims `station === "moon-tram"` in its `meltwater-bridge ||
moon-tram` branch and returns unconditionally, so the later survey list can
never see it. Confirmed against `src/engine/content/sign-defs.ts`:
`spaceport.moon-tram` is "A machine seal would restore the signal lights" (a
seal repair) and `spaceport.moon-relay` is the survey site.

**Closed:** nothing. The opening inventory was one pull request —
`gh api repos/kylirh/dark-war/pulls?state=open&per_page=100` returned `#490` on
page 1 and `[]` on page 2. No Jules pull requests, no duplicates to group, no
drafts or review holds, no human pull requests to leave alone.
`git ls-remote --heads origin` returned `main` alone after the merge, so
`delete_branch_on_merge` had already removed `claude/daily-2026-12-10` and there
was no branch cleanup to do.

Main was green before any work: `format:check` clean, `type-check` clean,
`build:ts` clean, 1187 tests in 130 files passing, `git diff --check` clean —
exactly the numbers `#490`'s body claimed for main.

**Found in main:** no correctness defect. The 24-hour window is a single commit,
`2abe399`, the `#490` merge: four test files and one dead line, no behavior
change. But reproducing its row 4 turned up a coverage gap in what just landed,
and that is the Phase 2 entry.

`#490`'s airspace test pins **one** of the three places the dock-airspace rule
is enforced, and its "excluded" section lists four other live mutants without
mentioning the other two. Both survivors are load-bearing and reachable, and
both were measured alive on merged main (1192 tests pass with each one gone):

1. **`flight-combat.ts:144`** — `!inProtectedAirspace(ship.x, ship.y)` in
   `raiderInput`'s target search. Without it a raider acquires a ship sitting in
   dock airspace: it abandons its home patrol to close on the berth, and
   `warnPilot` (line 163) stamps `vitals.threats[raider]` and `warningUntil` on
   the docked pilot. The shots would still be absorbed at line 466, so no damage
   lands — but the threat record and the patrol break are both observable, and
   `stepFlightCombat`'s own clear-on-entry at line 292 only wipes threats for
   the ship whose controls are being processed.
2. **`flight-combat.ts:519`** — the same skip in `stepProjectiles`' splash loop.
   Line 466 only covers direct hits. Without 519 a plasma, mine, or missile that
   detonates on a rock beside a berthed ship splashes it: measured 2.95 damage
   (shield 60 → 57.05) from a 20-damage plasma at 30px with the 38px plasma
   radius. Raiders reach this path — `raiderInput` sets `secondary`, and the
   missile branch at line 353 fires on it.

**What the Phase 2 pull request does:** two tests, no production change.

- `a raider never records a threat against a ship in dock airspace` calls
  `raiderInput` directly with a hostile tarkoz 310px off a retrowflex berthed
  120px from Baddlar — inside the 590px acquisition range, outside the lane, and
  with the raider itself clear of every dock's airspace so line 137 is not what
  idles it. It then moves the ship to 295px, still in range, and asserts the
  same raider does stamp a threat, so the first half is the rule and not the
  geometry.
- `a hostile blast cannot splash a ship inside dock airspace` parks a 6px rock
  24px off the hull so the plasma detonates beside the ship instead of hitting
  it, and blasts twice across the warning window (tick 600 then 700) so the
  grace period is not what absorbs the second one.

**For next time:**

1. **`#490`'s mutation table row 4 names the wrong site, and the correction
   matters.** It reads "`inProtectedAirspace` candidate skip → `false`", which
   reads like `raiderInput`'s target skip at line 144. It is not: mutating line
   144 passes the whole suite. The test it names only exercises
   `stepProjectiles`, so the row is really line 466. Do not treat that row as
   evidence that `raiderInput`'s skip is covered — this run's first test is what
   covers it.
2. **The dock-airspace rule has three enforcement points, not one.** Lines 144
   (acquisition), 466 (direct hit) and 519 (splash). After this pull request all
   three are pinned. If a later run is tempted to collapse them, check all three
   — each produces a different observable, and a green suite with two of them
   deleted is still possible if only one test exists.
3. **The four live mutants `#490` handed forward are still fair game** and were
   not touched here: the mine arming delay (`state.tick - shot.born < 36`), the
   scoop speed gate (`> 52`), `decodeFlightFrame`'s trailing-byte and
   duplicate-id rejections, and `validSavedShip`'s `ship.id.length <= 64`.
4. **Its two product calls are still open and still need a human:** saving while
   in flight _practice_ mode loses the flight on load
   (`saveGameToSlot` sets `actorId` only when `!this.flight.practice`), and
   `HULL_SLOTS.avarren = 4` can never be filled against the load budget of 5.
   Neither is a defect to fix in Phase 2.
5. **`mcp__github__*` is still unavailable** (`ERR_PROXY_TUNNEL`, 403 from the
   agent proxy) — fourth run in a row. `gh api` REST covered every step
   including the pinned squash merge
   (`PUT /repos/{owner}/{repo}/pulls/490/merge`, `merge_method=squash`,
   `sha=1da80c2`).
6. **`npm ci` first, still.** `node_modules` was absent at session start.
7. **`git checkout -- <file>` will eat uncommitted Phase 2 work.** I lost the
   new tests once that way while restoring a mutated source file and had to
   re-apply them. Restore mutations from a copy in the scratchpad, never with
   `git checkout`, until the Phase 2 work is committed.

## 2026-12-12

**Merged:** `#491` — `test: pin the raider acquisition and splash sides of dock
airspace`. The Phase 2 pull request the 2026-12-11 run left open, reviewed from
a fresh checkout as Phase 1 requires. Fixed on the branch before merging (see
below), then squash-merged at the reviewed head SHA `2cd0556`, CI
`build-and-test` green. Squash commit `b793d5d`.

Both of its oracle rows reproduce exactly, measured against merged `main` one
guard at a time and restoring the source from a scratchpad copy between runs:

| mutation                                                        | main today                 | with `#491`                                                               |
| --------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------- |
| `flight-combat.ts:144` `!inProtectedAirspace(ship…)` → `!false` | 130 files, 1192 tests pass | 1 failed / 1193 passed — `a raider never records a threat…`, nothing else |
| `flight-combat.ts:519` `inProtectedAirspace(body…)` → `false`   | 130 files, 1192 tests pass | 1 failed / 1193 passed — `a hostile blast cannot splash…`, nothing else   |

Its 2.95-damage splash figure is real, not a reading of the diff: with `:519`
removed and the earlier `warningUntil` assertion disabled, the second blast
produces `expected 57.05263157894737 to be 60`. Worth knowing for anyone
reading that body later — the first assertion that actually trips on the `:519`
mutant is the threat stamp, because the splash path reaches `warnPilot` before
the grace period absorbs the first shot. Its correction to `#490`'s
mutation-table row 4 also holds: mutating `:144` alone leaves the whole suite
green, so that row really was `:466`.

**Fixed before merging:** `#491`'s body claimed its new `offDock()` helper
"replaces the dock/lane trigonometry `#490` had inline in its airspace test, so
the three tests that need a berth clear of the lane derive it one way." It did
not — the original block was still there in `a hostile shot never reaches a ship
inside dock airspace`, so the helper _duplicated_ it. Commit `2cd0556` points
that test at `offDock(120)` and moves the rationale comment onto the helper.
Test-only; re-measured after the dedup, mutating `:466` to `false` still fails
exactly that test and nothing else.

**Closed:** nothing. The opening inventory was one pull request —
`gh api repos/kylirh/dark-war/pulls?state=open&per_page=100` returned `#491` on
page 1 and `[]` on page 2. No Jules pull requests, no duplicates to group, no
drafts or review holds, no human pull requests to leave alone.
`git ls-remote --heads origin` returned `main` alone after the merge, so
`delete_branch_on_merge` had already removed `claude/daily-2026-12-11` and there
was no branch cleanup to do. No unmerged branches were left behind.

Main was green before any work: `format:check` clean, `type-check` clean,
`build:ts` clean, 1192 tests in 130 files passing, `git diff --check` clean —
exactly the numbers `#491`'s body claimed for it.

**Found in main:** two live mutants on **consecutive lines of the one production
function the 24-hour window touched**, `portOptions` in
`src/engine/flight/port-services.ts`. The window is two commits, `2abe399`
(`#490`) and `b793d5d` (`#491`), and `#490`'s only production change was
deleting the unreachable `"moon-tram"` entry from the survey-station list at
`:239`. Reproducing that line's remaining entries is what turned these up.
Each was measured alive on merged main — the full suite passes, 130 files /
1194 tests, with either one gone:

1. **`:239`, the `"weather-beacon"` entry.** Delete it and `portOptions` falls
   through to the market branch and returns `[]`, so Jenivice's
   `weather-beacon` desk silently posts no order at all. It is reachable and
   player-facing: `flight-destination-worlds.ts:174` places
   `addSign("weather-beacon", 55, 15)` on the Jenivice plane beside the solar
   relay, and `sign-defs.ts:84` gives it a real
   `activity: "flight-services"` entry ("Meltwater Weather Beacon"). Of the
   three survey signs in the game — `jenivice:solar-relay`,
   `jenivice:weather-beacon`, `xennon:moon-relay` — only the first and third
   had any coverage.
2. **`:246`, `pilot.surveyed?.includes(signId)`.** Mutating it to
   `!!pilot.surveyed?.length` passes the whole suite, and that mutant is a real
   player-facing regression shape: recording any one survey would retire the
   other two desks permanently. `#490`'s test surveys `solar-relay` and then
   re-checks `solar-relay`, so nothing pinned the per-sign scoping.

**What the Phase 2 pull request does:** one test, no production change.
`surveys each Jenivice relay on its own, beacon included` asserts the beacon
posts its own enabled `survey` order, records the solar relay, asserts the
beacon's order is _still_ open, records the beacon too, and then asserts it is
disabled. One test kills both mutants: each mutation fails exactly it and
nothing else (1 failed / 1194 passed in both runs).

**For next time:**

1. **Mutate every element of a literal list, not just the one a diff touched.**
   `#490` deleted one entry from the `:239` survey list and `#491` reviewed that
   deletion; neither checked whether the _surviving_ entries were pinned, and
   one of three was not. The same sweep is cheap on any `includes([...])` gate.
2. **A per-key `includes(key)` gate deserves a two-key test.** `:246` is the
   second one this project has had survive because a test exercised one key and
   re-checked the same key. Both desks on one plane is what makes it fail.
3. **The dock-airspace rule's three enforcement points are all pinned now**
   (`flight-combat.ts:144` acquisition, `:466` direct hit, `:519` splash), and
   after `#491` the suite will not stay green if one is collapsed. The
   2026-12-11 entry's warning still stands: do not "simplify" any of the three
   on the grounds that the others cover it.
4. **The four live mutants `#490` and `#491` handed forward are still fair
   game** and are still outside the window, so Phase 2 left them again: the
   mine arming delay (`state.tick - shot.born < 36`), the scoop speed gate
   (`> 52`), `decodeFlightFrame`'s trailing-byte and duplicate-id rejections,
   and `validSavedShip`'s `ship.id.length <= 64`.
5. **Two product calls are still open and still need a human,** unchanged from
   the last two entries: saving while in flight _practice_ mode loses the
   flight on load (`saveGameToSlot` sets `actorId` only when
   `!this.flight.practice`), and `HULL_SLOTS.avarren = 4` can never be filled
   against the load budget of 5.
6. **Checked and deliberately not done:** `snipe()` and `blast()` in
   `flight-combat.test.ts` build near-identical hostile projectile literals —
   11 of 13 fields match — and `blast()` arrived with `#491`, so the
   duplication is inside the window. I left it. The two fields that differ
   (`type` and the x offset) are exactly what each test is about, and
   parameterising them would make both tests less legible for no objective
   gain. Not an objective duplication case; do not treat it as one without a
   better reason than field count.
7. **`mcp__github__*` is still unavailable** (`ERR_PROXY_TUNNEL`, 403 from the
   agent proxy) — fifth run in a row. `gh api` REST covered every step
   including the pinned squash merge
   (`PUT /repos/{owner}/{repo}/pulls/491/merge`, `merge_method=squash`,
   `sha=2cd0556`).
8. **`npm ci` first, still.** `node_modules` was absent at session start.

## 2026-12-14

**Merged:** nothing. The opening inventory was empty —
`gh api repos/kylirh/dark-war/pulls?state=open&per_page=100&page=1` returned
`[]`, and page 2 likewise. No Jules pull requests, no prior-run Claude pull
requests, no duplicates to group, no drafts or review holds, and no human pull
requests to leave alone. `git ls-remote --heads origin` returned `main` alone,
so `delete_branch_on_merge` had already removed `claude/daily-2026-12-12` after
`#492` merged and there was no branch cleanup to do. No unmerged branches were
left behind.

**Closed:** nothing — there was nothing open to close.

Main was green before any work: `format:check` clean, `type-check` clean,
`build:ts` clean, 1195 tests in 130 files passing, `git diff --check` clean.
`node_modules` was absent again, so `npm ci` ran first.

**Found in main:** the 24-hour window is a single test-only commit, `16d71a9`
(`#492`), adding one test and no production change. That test holds up — both
mutants its body claims are dead, and each fails exactly it:

| mutation                                            | with `#492`                |
| --------------------------------------------------- | -------------------------- |
| `port-services.ts:246` → `!!pilot.surveyed?.length` | 1 failed / 8 passed (file) |
| `:239` survey list, drop `"weather-beacon"`         | 1 failed / 8 passed (file) |

Acting on the 2026-12-12 entry's **For next time #1 and #2** — mutate every
element of a literal list, and give every per-key `includes(key)` gate a two-key
test — I swept the rest of `portOptions`. Three of the four neighbours are
already pinned, measured one at a time against merged main:

| mutation                                                                           | result on main                              |
| ---------------------------------------------------------------------------------- | ------------------------------------------- |
| `:239` drop `"solar-relay"`                                                        | 2 failed / 1193 passed — dead               |
| `:239` drop `"moon-relay"`                                                         | 1 failed / 1194 passed — dead               |
| `:209` drop `station === "moon-tram"`                                              | 1 failed / 1194 passed — dead               |
| `:212` `pilot.surfaceRepairs?.includes(signId)` → `!!pilot.surfaceRepairs?.length` | **130 files / 1195 tests all pass — alive** |

`:212` is the third per-key `includes(key)` gate this project has had survive,
and the direct analogue of `:246` thirty-four lines below it. The regression
shape is reachable and player-facing: the two surface-repair desks sit on
different planes — `jenivice:meltwater-bridge` at (49, 14) and `xennon:moon-tram`
at (8, 15) — so collapsing the gate means restoring the meltwater bridge
permanently retires the mining tram desk, and the tram signal lights at
`(5|8|11, 14)` can never be lit.

The gap is wider than the one gate. Before this pull request, **no test anywhere
touched `surfaceRepairs`, `meltwater-bridge`, or the surface-repair branch of
`runPortService` (`:447`–`:464`)** — `grep -rn "meltwater-bridge\|surfaceRepairs\|moon-tram" --include=*.test.ts src/`
returned exactly one line, the `portOptions` call at `port-services.test.ts:151`.
The greenhouse test only ever exercised the `false` side of `:447`.

**What the Phase 2 pull request does:** one test, no production change.
`repairs each surface fixture on its own, across planes` restores the meltwater
bridge on Jenivice, asserts the bridge desk is now disabled and that ceramics
(not seals) paid for it, crosses to Xennon with `visitGroundWorld`, asserts the
tram's order is _still_ open, repairs it too, and then asserts it is disabled.
It kills two live mutants, each failing exactly it and nothing else:

| mutation                                           | before (main) | after (this branch)    |
| -------------------------------------------------- | ------------- | ---------------------- |
| `:212` per-key → any-length                        | 1195 passed   | 1 failed / 1195 passed |
| `:449` `bridge ? "ceramics" : "seals"` → `"seals"` | 1195 passed   | 1 failed / 1195 passed |

**For next time:**

1. **The per-key `includes(key)` sweep is now finished for `portOptions`.** Both
   gates — `:212` `surfaceRepairs` and `:246` `surveyed` — have two-key tests,
   and all three entries of the `:239` survey list plus the `:209` repair branch
   are pinned. Do not re-report these. If a fourth per-key gate is ever added,
   the two-key test is the standing requirement.
2. **Grep the test tree for a feature's identifiers before trusting a mutation
   sweep to be the whole story.** `:212` looked like one unpinned line; the grep
   showed the entire surface-repair path had never been executed. One cheap grep
   reframed the finding.
3. **The four live mutants handed forward by `#490`/`#491` are still outside the
   window and still fair game:** the mine arming delay
   (`state.tick - shot.born < 36`), the scoop speed gate (`> 52`),
   `decodeFlightFrame`'s trailing-byte and duplicate-id rejections, and
   `validSavedShip`'s `ship.id.length <= 64`.
4. **The dock-airspace rule's three enforcement points remain pinned**
   (`flight-combat.ts:144`, `:466`, `:519`). The standing warning holds: do not
   "simplify" any of the three on the grounds that the others cover it.
5. **Two product calls are still open and still need a human,** unchanged for
   four entries now: saving while in flight _practice_ mode loses the flight on
   load (`saveGameToSlot` sets `actorId` only when `!this.flight.practice`), and
   `HULL_SLOTS.avarren = 4` can never be filled against the load budget of 5.
6. **Checked and deliberately not done:** the bridge repair's
   `state.worldPlane.editCell(...JENIVICE_BRIDGE, …)` and the tram's three
   `FixtureType.LIGHT` cells at `(5|8|11, 14)` are still unasserted. The new test
   runs both paths, so they execute, but nothing pins the resulting tiles. That
   is a real coverage gap and a fair follow-up — I left it out to keep this pull
   request to the one per-sign scoping oracle rather than growing it into a
   world-edit test.
7. **`mcp__github__*` is still unavailable** (`ERR_PROXY_TUNNEL`, 403 from the
   agent proxy) — sixth run in a row. `gh api` REST covered every step.

## 2026-12-15

**Merged:** `#493` — `test: pin the per-sign scoping of the two surface repair
desks`. The Phase 2 pull request the 2026-12-14 run left open, reviewed from a
fresh checkout as Phase 1 requires. Merged as-is at the reviewed head SHA
`35a2d20` (unchanged from the opening inventory), CI `build-and-test` green, no
corrective commits needed. Squash commit `b6c8747`.

`main` had moved a long way under it — `#493` was based on `16d71a9` and `main`
is now `2786c61`, 37 files of hover-taurus vehicle work later — so the merge was
verified locally with `main` merged into the branch (clean, no conflicts) before
merging. The squash commit's content is identical to that verified merge
(`git diff b6c8747 pr-493` empty).

Both of its oracle rows reproduce exactly, measured one guard at a time against
merged `main`, restoring the source from a scratchpad copy between runs. Only
the absolute counts differ from its body, because `main` grew from 1195 to 1212
tests after the vehicle merge:

| mutation                                                               | without the test | with it                |
| ---------------------------------------------------------------------- | ---------------- | ---------------------- |
| `port-services.ts:212` `surfaceRepairs?.includes(signId)` → `?.length` | 1212 passed      | 1 failed / 1212 passed |
| `port-services.ts:449` `bridge ? "ceramics" : "seals"` → `"seals"`     | 1212 passed      | 1 failed / 1212 passed |

Its reachability claims also hold: `flight-destination-worlds.ts:171` and `:180`
really do place `meltwater-bridge` at (49, 14) on Jenivice and `moon-tram` at
(8, 15) on Xennon, both with real `activity: "flight-services"` sign defs, and
on `main` the only test reference to the whole surface-repair path was the one
`portOptions(player, "xennon:moon-tram")` call its body named.

**Closed:** nothing. The opening inventory was one pull request —
`gh api repos/kylirh/dark-war/pulls?state=open&per_page=100&page=1` returned
`#493`, page 2 `[]`. No Jules pull requests, no duplicates to group, no drafts
or review holds, no human pull requests to leave alone. `git ls-remote --heads
origin` returned `main` alone after the merge, so `delete_branch_on_merge` had
already removed `claude/daily-2026-12-14`. No unmerged branches left behind.

Main was green before any work: `format:check` clean, `type-check` clean,
`build:ts` clean, 1212 tests in 134 files passing, `git diff --check` clean.

**Found in main:** the 24-hour window is `16d71a9..b6c8747` — eleven commits,
47 files, 2817 insertions. Almost all of it is the hover-taurus vehicle feature
(`9cad145..2786c61`, merged 2026-12-14T17:39–22:42Z), which had never been
through a Phase 2 review. The window boundary and the newest commit this log
accounts for coincide for once, so nothing was unreviewed outside it.

No correctness defect. The vehicle code is in better shape than its size
suggests: `PROTOCOL_VERSION` bumped 31 → 32 alongside the two new
`NetworkAction` members, `isNetworkAction` bounds `throttle`/`steer` to
`{-1, 0, 1}` and whitelists the four `CAR` operations, no `Math.random` in
`src/engine`/`src/net`/`server`, no `gridX`/`gridY` assignment, and the one
`entities.push(car)` is `outside-level.ts`'s local generator array, not live
state. `overlapsCar` is a correct four-axis SAT test between the oriented 48×24
body and an axis-aligned probe, and its `27 + halfSize` early-out is a sound
bound (the body half-diagonal is 26.83).

What it does not have is tests. Fourteen tests cover 2817 lines, and a mutation
sweep over the new guards found **eleven live mutants**. Three of them are the
entire stranding-prevention rule, which had no coverage at all.

**What the Phase 2 pull request does:** three tests, no production change. Six
mutants, each failing exactly its named test and nothing else.

| mutation                                                     | on `main`   | with the test          |
| ------------------------------------------------------------ | ----------- | ---------------------- | --- | --- | ----------- | ---------------------- |
| `vehicle-recovery.ts:21` car-footprint clause → `false`      | 1213 passed | 1 failed / 1213 passed |
| `vehicle-recovery.ts:23` `return inYard \|\| (…)` → `inYard` | 1213 passed | 1 failed / 1213 passed |
| `walls.ts:58` `protectRepairSite` hook → `false`             | 1213 passed | 1 failed / 1213 passed |
| `game.ts:1894` `foundCar                                     |             | `→`false               |     | `   | 1213 passed | 1 failed / 1215 passed |
| `game.ts:1898` `seats.length > 4` → `> 5`                    | 1213 passed | 1 failed / 1215 passed |
| `vehicle-seats.ts:121` `inReach` gate → `false`              | 1213 passed | 1 failed / 1215 passed |

**For next time:**

1. **The stranding rule is reachable, and the yard is `FLOOR`.** I expected the
   salvage yard to be non-floor because `stampSalvageYard` writes
   `GroundType.DIRT`, so `applyWallDamageAt`'s `isFloor` branch could never
   fire there. It resolves to `TileType.FLOOR` throughout, and so does Marda's
   anchor at (15, 56). A pickaxe (`commands.ts:751`, 1 damage, nine blows to
   `FLOOR_MAX_DAMAGE`) really can open a hole in the yard. Probe the resolved
   `TileType`, never the semantic layer a generator wrote.
2. **`protectRepairSite`'s reserved lane is only x 40–42.** The yard interior
   is floor from x 35 to 46, so a car parked at, say, (38, 63) is protected by
   its own footprint clause and nothing else — which is exactly what makes a
   footprint-versus-neighbour test possible. (37, 63) and (39, 63) are
   protected by nothing.
3. **Five live mutants deliberately left, all measured alive on this branch.**
   Fair game for a later run: `vehicle-seats.ts:91` (`player.resting ||
player.fallDistance` in `interactCar`), `:153` (`safeFoot`'s portal guard),
   `:191` (`drySpot`'s "never drop a rider in front of a moving car" filter),
   `:263` (`resetStuckCar`'s ten-second parked requirement), and
   `vehicle-impact.ts:187` (`stopped(car) !== wasStopped` clearing stop
   requests). The last one is the most interesting: without it a passenger's
   stale moving-stop timestamp carries into the stopped branch's five-second
   wait, so the safe-exit delay can be skipped. `game.ts:1920`
   (`car.condition > 0 ? seats.slice(0, 1) : []`) is also alive.
4. **Checked and confirmed _not_ defects.** Do not re-report without new
   evidence:
   - `vehicle-impact.ts:192`'s `stopped(car) && contacts.size` — the
     `stopped(car)` half is genuinely redundant, because `driveCar`'s
     `obstructed` callback returns as soon as `contacts` is non-empty and
     `driveCar` then zeroes velocity, so contacts imply stopped. Exactly the
     redundant pair the 2026-12-03 entry warns about. Do not delete either half.
   - `safeFoot` does not exclude the car's own occupants, and riders sit at the
     car's centre, so in principle an exiting rider could veto their own exit
     cell through the 20px actor scan. Not reachable: any cell centre within
     20px of the car centre in both axes is also inside the body's
     `12 + halfSize·(|c|+|s|)` lateral bound, so line 161's `overlapsCar` has
     already rejected it. I could not construct a counter-example.
   - `moveTaurus`'s breakdown fallback calls `exitPosition` without a
     `reserved` list, which looks like it would stack riders on one cell. It
     does not: `releaseRider` moves each player before the next call, and
     `safeFoot`'s actor scan then sees them. The existing "reserves four
     distinct dry landings" test proves it — four distinct cells.
   - `Object.assign(new VehicleEntity(), entity, …)` on restore looks like it
     should throw on the getter-only `contacts`/`requests`/`controls`
     accessors. It cannot: those are prototype accessors and `#private`
     fields, so they are never own enumerable properties. Confirmed against a
     real save — the serialized Taurus carries exactly `facingAngle`,
     `velocityX`, `velocityY`, `id`, `worldX`, `worldY`, `prevWorldX`,
     `prevWorldY`, `kind`, `condition`, `seats`, `generation`, `parkedSince`,
     `handingOver`, `braking`.
5. **One documented requirement is unimplemented, and it is a product call.**
   `docs/VEHICLES.md` says a terrain edit blocked by the car should "Tell the
   builder 'Move the Taurus first.'" `applyWallDamageAtIndex` returns `false`
   silently, so `commands.ts` falls through to `SoundEffect.MISS` with no
   message at all. Needs wording and a decision about which call sites explain
   themselves; left for a human.
6. **`walls.ts:50` picked up a stray blank line** in the vehicle merge, between
   `const isFloor` and `const isWallLike`. Prettier accepts it, so
   `format:check` stays green. Cosmetic only, no oracle, deliberately not
   touched.
7. **Two product calls are still open and still need a human,** unchanged for
   five runs: saving while in flight _practice_ mode loses the flight on load
   (`saveGameToSlot` sets `actorId` only when `!this.flight.practice`), and
   `HULL_SLOTS.avarren = 4` can never be filled against the load budget of 5.
   The four flight mutants `#490`/`#491` handed forward are now well outside
   the window and were left again.
8. **The repository forbids commit-message attribution trailers.**
   `scripts/validate-commit-message.mjs` rejects any uppercase anywhere in the
   message, so `Co-Authored-By:` and `Claude-Session:` lines cannot be
   committed. Every commit on `main` is a bare lowercase conventional subject;
   match that. A merge commit needs a conventional subject too — `git merge`'s
   default "Merge remote-tracking branch…" is rejected.
9. **`mcp__github__*` is still unavailable** (`ERR_PROXY_TUNNEL`, 403 from the
   agent proxy) — sixth run in a row. `gh api` REST covered every step
   including the pinned squash merge
   (`PUT /repos/{owner}/{repo}/pulls/493/merge`, `merge_method=squash`,
   `sha=35a2d203…`).
10. **`npm ci` first, still.** `node_modules` was absent at session start.
