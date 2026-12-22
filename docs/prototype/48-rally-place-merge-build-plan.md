# 48 Rally place merge build plan

**Status** Built (Phases 0 to 4), PRs open and not merged. Requirements R1 to R22 approved by the owner on 2026-12-03. R23 added with D4. R24 to R27 added with D5 to D8 after the plan review of 2026-12-03 (section 10). D1, D2, D4 and D5 to D8 decided on 2026-12-03 (D2 revised after PR review). Mockup v4 replaces v2 and v3.

**Source** Owner request, the confirmed requirements in the planning session and the plan review in section 10. `R1` to `R27` and `AC1` to `AC13` below identify requirements and their checks.

## 1. Outcome

PKK Rally has three options: `place`, `base` and `flip`. The `grow` option is gone. `place` is the default. It places the most Guerrillas the space allows. The Rally form greys out options that are illegal on the board the Operation will meet. That board includes a Special Activity that runs before the Rally.

Worked example: Şırnak has Pop 1 and 1 PKK Base. Rally with no other input places 2 Guerrillas. The user may lower the count to 1, or pick `base` or `flip`.

## 2. Repository basis (verified in source)

- `sim/src/engine/coin/ops/pkk/rally.ts:49-51`: a missing `option` becomes `place`. `rally.ts:156`: `place` places exactly 1.
- `rally.ts:30-43`: `growLimit` is Pop + PKK Bases (external box: `rally.externalPop`; Mountain: minus Rivals, minimum 1). `count` applies only to `grow`.
- `rally.ts:100-118`: option checks. `rallyNeedsBase` and `rallyGrowCount` belong to `grow`.
- `rally.ts:79-83`: Europe skips the option checks. `rally.ts:27`: Europe costs `rally.europeBanCost` (2) with the Ban marker.
- `rally.ts:92-93`: in an external box, a closed posture (`rallyHost`) refuses every option. `rally.ts:96`: the Academy extra also depends on the posture.
- `sim/src/server/forms.ts:48`: the Rally form. The Option select has no default. Grow count has `blank: "max"`.
- `sim/src/ui/faction/PlanForm.tsx:9-20,26`: `Choice` has no disabled state. Pressing the pressed button clears the value.
- `sim/src/ui/common/Stepper.tsx:17-18,22,28`: with a `blank` word, "−" is disabled and does nothing while the value is blank, and "+" from the blank value goes to `min`.
- `sim/src/engine/coin/ops/choose-operation.ts:115-128`: each part is checked on the board it meets and paid from the Resources it has then. A "before" SA runs first through `simulate`.
- `choose-operation.ts:137-146` and `sim/src/server/service.ts:442-452`: `validateCommand` runs for every command. It adds `rallyAgitation` from a projected board only when the Op check passes, before the cost check (`choose-operation.ts:119-122`).
- `sim/src/ui/faction/FactionPanel.tsx:71-99`: the UI sends a validation request as soon as a box and an Op are chosen, valid plan or not. `FactionPanel.tsx:81`: `rallyKey` leaves out the Agitation sub-actions.
- `sim/src/engine/coin/ops/no-effect.ts` and `choose-operation.ts:176-193`: a plan with a selected location that does not change is refused (`NO_EFFECT`, rules 3.1). The check judges the whole Op + SA, not Rally alone. It runs only when `parse` returns a legal plan (`choose-operation.ts:192-193`). `parse` fails on `cannotPay` (`:122,133`), an invalid "before" SA (`:128`), any invalid space and the plan-wide `rallySupply` (`rally.ts:120-121`). A dry run that rolled a die is not judged (`no-effect.ts`, `rolled`; `choose-operation.ts:179`).
- `sim/src/engine/coin/events.ts:20,269`: free Event Operations also call `unchangedLocations`. They judge only entries after `mark` (`events.ts:249`), so the ceasefire restraint is already excluded there.
- `sim/src/engine/coin/ceasefire.ts:65,78-79`: the restraint places its marker in the first selected location, so its `EffectApplied` entry names that space. All restraint effects use `ruleRef` "07 s7.2" (`ceasefire.ts:14`). `ceasefire.ts:56,58` already finds restraint effects by that `ruleRef`.
- `sim/src/engine/coin/ops/sa/extort.ts:34-39`: Extort Activates one Guerrilla and gains `extort.gain` (1) Resource per space. `rally.costPerLocation` is 1 (`parameters.yaml:52`). Host Pressure costs 2 (`parameters.yaml:98`). Strike Collaborators costs 1 per space and lowers Europe by 1 (`strike-collaborators.ts:42,51`).
- `grow` call sites to migrate: `choose-operation.ts:157`, `cli/candidates.ts:251,268`, `cli/strategies/index.ts:62,69,84`, `forms.ts:48` and the tests in section 6.
- Sites where `place` changes meaning from 1 to the limit in a Base space: `engine/coin/stop-rules.ts:34` (the `legalOps` probe behind `scriptedPolicy`, `cli/play.ts:64`, and the golden replay), `cli/strategies/index.ts:63,84` (resume now tries place at the limit first) and `cli/candidates.ts:268-270` (the `grow` and `place` atoms become duplicates in a Base space).
- `sim/test/golden/full-campaign-seed-7.json` holds two `pkk.rally` commands with `option: "place"` in Hakkari, at command indices 104 and 127. `scriptedPolicy` produces them (`full-campaign.test.ts:42-45`). The test compares every hash (`full-campaign.test.ts:55-58`).
- `docs/rules/prototype-rules.md:204,261`: the printed rule says each selected location "must be able to change something" and "must still receive or change something".

## 3. Requirements

| ID | Requirement |
| --- | --- |
| R1 | Options are `place`, `base`, `flip`. `grow` is removed from engine, form and AI. |
| R2 | `place` limit: 1 with no PKK Base. With a Base: Pop + PKK Bases. External box uses `rally.externalPop`. Mountain subtracts Rivals, minimum 1. |
| R3 | `place` with no count places the limit. |
| R4 | The user may set a count from 1 to the limit. `base` and `flip` ignore the count. |
| R5 | A count outside 1 to the limit gives one error code. `rallyNeedsBase` and `rallyGrowCount` are deleted. `grow` gives `rallyOption`. |
| R6 | A plan larger than Available stays legal and places what is Available. |
| R7 | Academy `extra` stays separate and adds to the placed count. |
| R8 | Each space resolves its own option, count and limit. |
| R9 | The form shows `place` pressed at start. Pressing it again leaves it pressed. |
| R10 | The count field is "Guerrillas" with blank word `max (N)`. Its maximum is the limit. It is hidden for `base` and `flip`. A Europe row shows no Option and no count. |
| R11 | The server supplies the per-space limit. The UI does not copy rules. |
| R12 | The Rally summary text in `forms.ts` matches the new options. |
| R13 | All `grow` call sites migrate in the same change. The old code is deleted. |
| R14 | The candidate generator version is bumped. `21-scenario-a-strategies.md` is updated. |
| R15 | New tests cover the cases in section 6. |
| R16 | Existing tests that name `grow` migrate. Existing tests that use `place` (explicit or default) in a Base space are audited. |
| R17 | Assertions that still pass with the requirement inverted are deleted. |
| R18 | A `DEC-96` entry records the merge. `rally.ts` cites it. |
| R19 | Golden replays are rewritten only after the owner approves `UPDATE_GOLDEN=1`. |
| R20 | `make check` and `make test` pass before each commit. |
| R21 | Legal options. (a) The server returns per-space legal options and the place limit, computed on the board the Operation meets (after ceasefire restraint and after a "before" SA). (b) Each illegal option has a one-line reason. (c) The server returns a Resource strip: now, SA cost, after SA, Rally cost over all selected spaces (Agitation and the Europe Ban cost included), left after every cost. (d) An incomplete or invalid SA draft counts no income. (e) An "after" SA never funds Rally. (f) Plan-wide violations are returned once, apart from the per-space flags. |
| R22 | If a state change makes the chosen option illegal, the form falls back to `place`. Only a fresh result for the current command triggers it. An `uncertain` flag never triggers it. |
| R23 | The no-effect rule (Decision 18, rules 3.1) judges activity: a selected location passes when an `EffectApplied` entry names it. It no longer compares the space before and after. A `DEC-95` entry records the change. |
| R24 | Free Event Operations use the same activity rule as Operations (D5). |
| R25 | Per-space legal options come from a probe of the whole draft with only that space's option changed, the cost check skipped and other invalid parts dropped (D6, revised). |
| R26 | Any Europe track entry whose `before` differs from its `after` is activity in Europe, whatever its source (D7). |
| R27 | The printed rule 3.1 states the activity basis (D8). |

## 4. Decisions needed from the owner

| ID | Decision | Recommendation | Needed by |
| --- | --- | --- | --- |
| D1 | Does the AI list both `place` at max and `place` at 1 for a Base space? | **Decided 2026-12-03: max only.** | Closed |
| D2 | How is `flip` (and every option) greyed? | **Decided 2026-12-03: whole-action dry run.** Run the whole Op + SA from the original board and apply the existing no-effect check (`choose-operation.ts:176-181`). D6 sets the probe. Do not use an "Active only" rule. Reason: Extort after Rally can make `flip` legal on an Underground space. Extort before then `flip` undoes itself and passes only under D4. | Closed |
| D4 | Should the no-effect rule compare before and after state, or look for activity in the space? | **Decided 2026-12-03: activity in the space** (an `EffectApplied` entry names the location). Replaces the state comparison and the March `movePieces` special case. Phase 0. | Closed |
| D5 | Does the activity rule also cover free Event Operations (`events.ts:269`)? | **Decided 2026-12-03: yes.** | Closed |
| D6 | When the whole plan fails (cannot pay, a bad space, a bad SA), how are per-space flags found? | **Decided 2026-12-03, revised the same day: probe the whole draft with only this space's option changed, costs ignored, other invalid parts dropped.** Plan-wide errors are reported once. The first answer (probe each space alone) lost effects between spaces: supply, the Academy extra and an after-SA that needs another space's placement (four Codex rounds on PR 187). | Closed |
| D7 | Does Strike Collaborators' Europe loss count as activity for a Rally in Europe? | **Decided 2026-12-03: yes.** Strike before, then Rally in Europe at 5 (5 to 4 to 5) is legal. Record it in `DEC-95`. | Closed |
| D8 | Is rule 3.1 in the printed rules reworded to the activity basis? | **Decided 2026-12-03: yes.** Phase 0. | Closed |
| D3 | Approve `UPDATE_GOLDEN=1` if the golden replay changes. | Approve only if: commands and hashes before index 104 are identical; the first difference is the Rally at index 104; the game still ends by final scoring in C5. A Hakkari Base at index 104 changes every later hash, so later differences are expected. | Phase 1 last step |

Stop at each decision. Continue independent steps while waiting.

## 5. Phases

Each phase is one pull request. A phase passes `make check` and `make test` before commit. Each phase ends with the two-pass review (F1 to F4) from `.agents/shared/instructions.md`.

### Phase 0. No-effect rule judges activity (R23 to R24, R26 to R27, D4, D5, D7, D8)

**Goal** A selected space passes when an effect was applied there. Extort then `flip` is legal. A `flip` with nothing to flip is still refused. Operations and free Event Operations use the same rule.

**Requirements** R17, R23, R24, R26, R27.

**Steps**

1. Add `DEC-95` to `docs/prototype/13-design-decisions.md`. State the new basis and why (the state comparison needed a special case for March A to B to C: `20-Nov-26-MiscFixes-Implementation-Plan.md:67,87`). State the scope (Operations and free Event Operations, D5), that flip then flip back passes (D4) and that any Europe track change counts (D7).
2. Write failing tests first (section 6, Phase 0 group).
3. In `no-effect.ts`, replace `unchangedLocations` with one activity helper over log entries. A location is active when an `EffectApplied` entry has it as `space`, or as `from` or `to` of a `movePieces` entry where `from` differs from `to` (`move-pieces.ts:27` logs a same-space move as applied), or (Europe) a Europe track entry whose `before` differs from its `after`, from any source (D7). Read `from` and `to` only for `movePieces`: `setPieceState`, `flipMarker`, `removePieces` and `transferPool` use those keys for faces, sides and pools. Delete the before and after comparison. Keep `rolled`.
4. Audit the effects in `sim/src/engine/core/effects/`. Most log `EffectApplied` only when something changed and `EffectSkipped` otherwise (verified for `setPieceState`, `placePieces`, `removePieces`, `movePieces`, `shiftLevel`, `placeMarker`, `removeMarker`, `flipMarker`, `transferPool`). The track effects (`adjust-track.ts:24-27`, `set-track.ts`, `step-ordinal.ts`), `setFlag` (`set-flag.ts:10`) and the `addModifier`, `discardMomentum` and `diplomacyRoll` logs (`core/modifiers.ts:12,17`, `host-actions.ts:45`) log `EffectApplied` even when nothing moves. None of them names a space, so only the Europe track matters here. `europeCap` is Infinity without a Ban marker (`common.ts:83`), so `rallyEuropeCap` does not refuse Rally at the normal maximum 5, and `adjustTrack` clamps but still logs `EffectApplied` (`adjust-track.ts:24`). The `before` and `after` test in step 3 covers the maximum. No core effect changes the board without a log entry, and `ctx.write` touches only bookkeeping fields.
5. Exclude the ceasefire restraint from activity. Export the restraint `ruleRef` ("07 s7.2", `ceasefire.ts:14`) and skip entries with that `ruleRef`, as `ceasefire.ts:56,58` already does for effects. Reason: the restraint marker names the first selected location (`ceasefire.ts:65,78-79`), and `noEffectViolations` runs `execute` as one unit with no entry offset (`choose-operation.ts:178,230`).
6. Update callers: `choose-operation.ts:167,181` (`changes` in `hasReplacement`, `noEffectViolations`) and `events.ts:269` (keep the `mark` slice, D5). Delete `unchangedLocations` and the tests in `no-effect.test.ts` that assert the state comparison. Keep the same-space move test, migrated to the new helper.
7. Reword rule 3.1 in `docs/rules/prototype-rules.md:204` and the Rally line at `:261` to the activity basis: each selected location must have an effect applied there, by the Operation or its Special Activity. Keep the examples that stay true. Run `make print` (D8).
8. Run `make check` and `make test`. Check that no golden replay changes. If one does, stop and show the diff.

**Acceptance** AC13 passes.

**Dependencies** None. Phase 2 depends on it.

### Phase 1. Merge `grow` into `place` (engine, form data, AI)

**Goal** `place` is the default and places the limit. `grow` no longer exists.

**Requirements** R1 to R8, R12 to R20.

**Steps**

1. Add `DEC-96` to `docs/prototype/13-design-decisions.md`. State the merge, the limit rule, the max default and the rejection of `grow`.
2. Write failing tests first (section 6, engine group).
3. In `rally.ts`, remove `grow` from `Option` and `OPTIONS`. Make `place` resolve its count: `count` or the limit. Rename the limit helper. Keep the Mountain and Rivals math. Cite `DEC-96` and `06 s4.1`.
4. In `rally.ts` `check`, validate `place` count with one error code. Sum the resolved count into `placing` so the supply check at `rally.ts:121` still holds. Delete `rallyNeedsBase`.
5. Migrate callers: `choose-operation.ts:157` (probe options), `cli/candidates.ts:251,268-270` (decision D1: one `place` atom per space, no duplicate), `cli/strategies/index.ts:62,69,84` (remove the duplicate `place` entries at `:63` and `:84`). Check `stop-rules.ts:34`: the `place` probe now places the limit, which changes `scriptedPolicy` and the golden. Bump `GENERATOR_VERSION` in `cli/candidates.ts:21`. Update `docs/prototype/21-scenario-a-strategies.md:33`.
6. In `forms.ts:48`, change the options to `place`, `base`, `flip`. Add `default: "place"`. Rename the field to "Guerrillas" with `blank: "max"`. Rewrite the summary text.
7. Migrate the tests in section 6. Audit every test that uses `place` (explicit or default) in a space with a PKK Base (section 6 list). Update each count assertion on purpose and name the change in the commit. Delete inverted-pass assertions.
8. Run `make test`. Check whether `full-campaign.test.ts` fails. If it does, show the owner the diff against the D3 gate. Run `UPDATE_GOLDEN=1 make test` only after approval.

**Acceptance** AC1 to AC6 and AC12 pass.

**Dependencies** D1 before step 5. D3 before step 8.

**Note on size** Removing `grow` and migrating its callers must land together (`AGENTS.md`: replace the old pattern in one change). The pull request may pass 400 lines. Most lines are tests.

### Phase 2. Server legal options (R21, R11, R25)

**Goal** The server tells the UI which options are legal for each selected space and what the Resources will be.

**Requirements** R21 (a to f), R11, R25, R5 (shared reason text).

**Steps**

1. D2 and D6 are decided. Phase 0 is merged, so the dry run judges activity.
2. Write failing tests first (section 6, server group).
3. In `rally.ts`, extract one per-space function. It returns for `place`, `base` and `flip`: legal flag, reason and the place limit. `check` calls it. The new query calls it. No rule text exists in two places. The `flip` flag and the no-effect part of every flag come from step 5, not from this function.
4. In `choose-operation.ts`, add a query beside `rallyAgitationPosition`. It builds the board the Rally meets: after ceasefire restraint, then after a "before" SA that passes its own check. If the SA fails its check, use the board after restraint and count no SA income. The query must work when the Rally part, the cost or the SA is invalid. It must not depend on `parse` returning a plan.
5. Per-space probe (D6). For each selected space S and each option X, build a probe from the current draft: every Rally space with its drafted option, count and Agitation, and the full SA part and timing. Change only S to X (keep the count for `place`). Then drop the parts that would block the probe for reasons that are not about S, in execution order:
   - A "before" SA: drop each SA location that fails its own location-scoped check. Drop the whole SA if it has a violation with no location.
   - Rally spaces other than S: first drop each space that has its own location-scoped violation on the board it meets. Then apply step 5a to the kept spaces and S in two passes, and drop each other space that a pass greys for its drafted option. Drop its Agitation with it.
   - An "after" SA: check it on the board after the kept Rally spaces. Drop each SA location that fails its own location-scoped check, and the whole SA for a violation with no location.
   Parse the probe with the cost check skipped: add a `parse` flag that skips the `cannotPay` check (`choose-operation.ts:120-123`). Do not use `free`, because `free` changes Rally execution. Run the no-effect check on the probe from the original board (`noEffectViolations`, `choose-operation.ts:176-181`) and read only the result for S. Do not start from the projected board: a "before" SA such as Extort would run twice. Grey X with the first location-scoped violation of S in the probe, or the supply reason from step 5a, or the no-effect reason for S. Use the projected board only for the limit and the Resource strip.
   - Reason: the whole draft keeps effects between spaces. A `base` in an earlier space returns Guerrillas before a later `place` resolves. A placement in space A can make an "after" Extort legal in A, so Extort in B still applies an effect there.
   - 5a. Supply. Both supply checks report no location (`rallySupply`, `rally.ts:120-121`), so the probe cannot tell which option caused them. Attribute supply per pool through one helper that `check` also uses (no rule text in two places). Count only S and the other spaces kept after the location-scoped drop in step 5, with their drafted options. A dropped space reserves no Base and does not count as a `base` choice. Run the Base pass first and drop the other spaces it greys. Then run the Guerrilla pass on what is left, so a `base` choice dropped for the Base pool does not unlock the Guerrilla pool. A `base` choice is never greyed by the Guerrilla pass, so no third pass is needed:
     - `base` in space S draws on the Base pool. Grey it when the `base` choices in the spaces listed before S, plus S, need more Bases than are Available. Rally resolves locations in list order (`rally.ts:146`), so the later space gets the flag.
     - Guerrilla demand of an option in space S is its placed count (`place` only) plus the Academy extra of S, which every option carries (`rally.ts:95-98`). Grey an option with Guerrilla demand when no Guerrilla is Available and no selected space chooses `base` (with this option put in S), the same condition as `rally.ts:121`.
     - `flip` with no Academy extra has no demand. A supply shortfall never greys it. Another space's shortfall never greys an option in S. With an extra, `flip` is greyed like `place`, and the form shows the reason next to the Academy extra field, because lowering the extra clears it.
     - Guard: if the kept probe still fails with a violation that has no location, do not grey X for it. Mark X `uncertain` ("Checked at Commit."), the same as a rolling SA.
     - A greyed option takes the `check` message ("No PKK Base is Available." or "No Guerrilla is Available."). Skip the no-effect check for it.
6. Plan-wide violations (R21 f). Validate the real command as today. Return the violations that have no location (`cannotPay`, `rallySupply`, `rallySubAction`, sequence and SA codes) once, apart from the flags. A `rallySupply` violation of the current draft also greys the chosen option in step 5a.
7. Rolling SA (Host Pressure: `host-actions.ts:65-68`; `PreviewStop` at `core/exec.ts:87,94`).
   - Before Rally: the projected board lacks the posture change. Return every option and the Academy extra in the Host Pressure target box as `uncertain` (`rally.ts:92-93,96`). Other spaces keep exact check flags. The form shows `uncertain` options enabled with the note "Depends on the Host Pressure roll. Checked at Commit."
   - Before or after Rally: a dry run that rolls is not judged at Commit (`choose-operation.ts:179`), so report the no-effect part as "not judged" (legal, no note). Skip the no-effect probe in that case.
8. Compute the Resource strip: Resources now, SA cost, Resources on the Rally board, Rally cost from `rally.cost` (Agitation and the Europe Ban cost included), left after every cost, an "after" SA included. An "after" SA adds no income before Rally. For an invalid SA, use the board as it stands.
9. Europe: return no option flags and no limit for Europe. Return its cost in the strip.
10. Add the result to `CommandValidation` in `server/api-types.ts` and fill it in `service.validateCommand` (`service.ts:442`). Keep `rallyAgitation` unchanged.

**Acceptance** AC7 to AC9 pass.

**Dependencies** Phase 1 merged. Phase 0 merged.

### Phase 3. UI: greyed options, count field, Resource strip (R9, R10, R21, R22)

**Goal** The form matches mockup v4 (`docs/prototype/48-assets/rally-mockup-v4.png`, source `rally-mockup-v4.html`).

**Requirements** R9, R10, R21, R22.

**Steps**

1. Write failing component tests first (section 6, UI group).
2. `PlanForm.tsx`: `Choice` accepts a disabled set with a reason per option. Disabled buttons use `aria-disabled` and a tooltip. Use the `OpTip` pattern from `FactionPanel.tsx:38` so a disabled button still shows its reason.
3. `Choice` for Rally: a press on the pressed option does nothing (no clearing). `place` is pressed when unset. Other `Choice` users (Face, Train Option) keep their clearing behavior.
4. `Fields`: pass the per-space limit from the server. Show the "Guerrillas" stepper with `min` 1, `max` set to the limit and blank word `max (N)`. While the value is blank: "+" is disabled, because blank is already the limit (`Stepper.tsx:22`); "−" is enabled when the limit is above 1, and a press selects the limit minus 1 (today "−" is disabled at blank, `Stepper.tsx:17-18,28`). "−" from 1 returns to blank. "+" stops at the limit. With limit 1, both buttons are disabled. Mockup v4 shows this state. Hide the stepper for `base` and `flip`. Show no Option and no stepper for Europe.
5. `FactionPanel.tsx`: read the new validation field keyed on the full command `key`, not `rallyKey`. Reason: the flags and the strip depend on draft Agitation, which `rallyKey` leaves out (`FactionPanel.tsx:81`). Render the sequence chips, the plan-wide errors and the Resource strip above the space rows.
6. R22: when a fresh result (its key equals the current command key) marks the chosen option illegal, set it to `place` in the draft. Never act on `uncertain`. Never act when the chosen option is already `place`, so the fallback cannot loop.
7. Run `make e2e` and `make ux`. Check the Extort before and after cases in a browser.

**Acceptance** AC10 and AC11 pass.

**Dependencies** Phase 2 merged.

### Phase 4. Close out

**Requirements** R14, R18, R20 (final).

**Steps**

1. Update `11-build-plan.md` section 0 with a one-line pointer to this plan. Do not edit the historical task text at line 381.
2. Confirm no `grow` remains: `grep -rnw "grow" sim/src sim/test docs/prototype` shows only unrelated English use, `DEC-96`, this plan and `11-build-plan.md:381`.
3. Run `make check`, `make test`, `make e2e` and `make ux`. Report each skipped check and its reason.
4. Final two-pass review. Record F1 to F4 outcomes in the Implementation progress table.

## 6. Test plan

**Engine group (Phase 1)**

- Şırnak Pop 1 + 1 Base, no option, no count: places 2.
- Same, count 1: places 1. Count 3: rejected with the new code.
- No Base, Pop 2: places 1. Count 2: rejected.
- Mountain with Rivals momentum and a Base: limit reduced, minimum 1.
- External box: uses `rally.externalPop`.
- `base` and `flip` ignore a count.
- Option `grow`: rejected with `rallyOption`.
- Available smaller than the limit: legal, places what is Available (keep `decisions.test.ts:157-161`, migrated).
- Academy `extra` adds to the placed count.
- Two spaces in one Rally resolve independently.
- Candidate generator: one `place` atom per Base space, no duplicate.
- Migrate: `pkk-ops.test.ts:51-55`, `review-fixes.test.ts:28-30`, `modifier-hooks.test.ts:30-34`, `decisions.test.ts:159`, `test/candidates.test.ts:58-61`, `ui/faction/panels.test.tsx:386-389`.
- Audit (`place`, explicit or default, in a Base space; full-campaign setup has Bases in Şırnak, KDP Zone and Syria): `host-actions.test.ts:12,171`, `modifier-hooks.test.ts:21`, `c5-cards.test.ts:356`, `rejection-codes.test.ts:115,122`, `ceasefire.test.ts:71`, `test/candidates.test.ts:152`, `sa.test.ts:79,94` and any test that a `grep "pkk.rally"` finds with these spaces.

**No-effect group (Phase 0)**

- Extort before, then `flip` on the same Guerrilla: accepted.
- `flip` with only Underground Guerrillas and no SA: refused with `locationNoEffect`.
- `place` in three spaces with 2 Guerrillas Available: the third space is refused with `locationNoEffect` (`decisions.test.ts:163-166`; the board passes `check`, so `rallySupply` does not mask the rule).
- March A to B and B to C: accepted. March where nothing moves: refused (`pkk-ops.test.ts:57`).
- Same-space Garrison: refused (`state-ops.test.ts:104-107`).
- Rally on Europe at 5 with no Ban marker: refused (`decisions-2026-11-19.test.ts:13-17`).
- Strike Collaborators before, then Rally in Europe at 5: accepted (D7).
- A move whose `from` and `to` are the same space does not count as activity.
- Ceasefire restraint entries alone do not make a space active: a useless Assault during Declared stays refused (`decisions-2026-11-19.test.ts:62-65`).
- Free Event Operation: DK-011 free Sweep in Şırnak with nothing to activate is refused, and with Guerrillas there is accepted (`decisions-2026-11-19.test.ts:67-71`, D5).
- `make test` passes `print-drift.test.ts` after the rule 3.1 change.

**Server group (Phase 2)**

- Op + SA, Extort before, Resources 0, one Underground Guerrilla in Şırnak: Rally payable. `base` illegal with reason. `flip` legal (Extort and `flip` both apply effects in Şırnak, D4). `place` legal. The dry run runs Extort once.
- No Extort, one Underground Guerrilla: `flip` illegal (no `EffectApplied` in the space).
- Extort after, one Underground Guerrilla, Resources 0: plan-wide `cannotPay` returned once. `flip` legal (Extort applies an effect there). `base` illegal.
- Host Pressure before, Rally in the target box and in Şırnak: every option in the target box is `uncertain`. Şırnak flags are exact. The result is the same for a success roll and a backfire roll.
- Host Pressure after Rally: `flip` with only Underground Guerrillas is "not judged" (legal), as at Commit.
- Extort before with no Extort space: no income counted.
- Extort before with one invalid Extort space: the probe drops that SA location, so no Extort runs. Flags use the board as it stands.
- Invalid Rally part in another space (unknown option): the query still returns flags for every selected space, and the plan-wide errors list the bad space.
- Two Rally spaces and income for one: strip Rally cost is 2.
- Europe with the Ban marker: strip Rally cost is 2. No option flags for Europe.
- Host Pressure before: the strip shows SA cost 2.
- No PKK Base Available, 2 Guerrillas in Şırnak: `base` greyed with "No PKK Base is Available." `place` and `flip` keep their own flags.
- No Guerrilla Available, one Rally space: `place` greyed with "No Guerrilla is Available."
- No Guerrilla Available, `base` in space A and `place` in space B: `place` in B stays legal, because the full draft passes the supply check.
- No PKK Base Available, `base` in space A and `flip` in space B with an Active Guerrilla: A's `base` is greyed. B's `flip` stays legal, and R22 does not change it.
- 1 PKK Base Available, `base` in spaces A and B (A listed first): A's `base` stays legal. B's `base` is greyed with "No PKK Base is Available."
- No Guerrilla Available, `base` in space A (2 Guerrillas) listed before `place` in space B: B's no-effect probe meets the 2 returned Guerrillas, so `place` in B is legal and Commit places them.
- Academy active, Syria open, 1 Active Guerrilla, `flip` with `extra: 1`, no Guerrilla Available, no `base`: `flip` is greyed with "No Guerrilla is Available." With `extra: 0`, `flip` is legal.
- Space A empty with `place`, space B with 1 Underground Guerrilla and `flip`, Extort after Rally in A and B: B's `flip` is legal (A's placement makes Extort legal in A, and Extort applies an effect in B). R22 does not change it.
- Space A with an invalid option, space B with `flip` and Extort after in B: the probe for B drops A, and B's `flip` is legal.
- 1 Base Available, space A with 1 Guerrilla and `base`, space B with 2 Guerrillas and `base`, in that order: A has `rallyBaseGuerrillas`, the probe for B drops A, and B's `base` is legal. R22 does not change it.
- No Base and no Guerrilla Available, space A with 2 Guerrillas and `base`, space B with 1 Active Guerrilla and `flip`: the Base pass greys A's `base` and the probe for B drops A. The Guerrilla pass then greys `place` in B with "No Guerrilla is Available." B's `flip` stays legal.
- Each reason string matches the `check` message for the same cause.

**UI group (Phase 3)**

- `place` pressed at first open. Pressing it again keeps it pressed.
- `max (2)` shown for Şırnak. `max (1)` with disabled buttons for a Base-less space.
- Stepper hidden for `base` and `flip`.
- At `max (2)`: "+" is disabled and "−" selects 1. "−" from 1 returns to `max (2)`. "+" from 1 selects 2.
- At `max (1)`: both buttons are disabled.
- Disabled option shows its reason and cannot be pressed.
- Chosen option becomes illegal after an SA change: falls back to `place`. A stale result and an `uncertain` flag do not change the choice.
- Strip text for Extort before and after matches mockup v4 (case D).
- Incomplete SA draft: the strip says no income is counted (case E).
- Host Pressure before: target-box options enabled with the roll note (case G).
- Europe row: no Option and no stepper.

## 7. Acceptance criteria

| ID | Check |
| --- | --- |
| AC1 | The Option list has `place`, `base`, `flip` in the form, the engine and the AI. `grow` is rejected. |
| AC2 | Şırnak (Pop 1, 1 Base) with default input places 2. |
| AC3 | Count 1 places 1. A Base-less space places 1 and rejects count 2. |
| AC4 | Mountain, Rivals and external-box limits match section 3 R2. |
| AC5 | Supply shortfall, Academy extra and per-space resolution behave as before. |
| AC6 | No `grow` code or test remains. No current doc names `grow`, except `DEC-96`, this plan and `11-build-plan.md:381`. `make check` and `make test` pass. |
| AC7 | The server returns legal flags, reasons and the limit per selected space. It returns plan-wide violations once. |
| AC8 | Extort before with 0 Resources makes Rally payable. Extort after does not. |
| AC9 | An incomplete or invalid SA draft counts no income. An invalid Rally part or an unpayable plan still returns flags for every space. Host Pressure before marks the target box `uncertain`. A rolling SA leaves no-effect not judged. `flip` follows the per-space whole-action probe from the original board. |
| AC10 | The form matches mockup v4 for cases D, E, F and G. |
| AC11 | A press on a disabled option does nothing. The chosen option falls back to `place` when a fresh result marks it illegal. |
| AC12 | `DEC-96` exists. `rally.ts` cites it. Goldens change only with owner approval under the D3 gate. |
| AC13 | Extort then `flip` in one space is accepted. `flip` with nothing to flip and no other effect is refused. March A to B to C is accepted without a special case. Same-space Garrison, a no-op March, a no-op free Event Operation and Rally on Europe at 5 stay refused. Strike before a Europe Rally at 5 is accepted. Restraint entries are not activity. Rule 3.1 in the printed rules states the activity basis. `DEC-95` exists. |

## 8. Risks

- **RK1 Golden drift.** Hakkari `place` may now place more than 1. If Hakkari has a Base at command index 104, every later hash changes. Mitigation: the D3 gate.
- **RK2 Board for legality.** An SA before the Rally changes the board and Resources. Mitigation: reuse the `simulate` path in `choose-operation.ts:115-128`. Do not copy its rules.
- **RK3 Validation timing.** Closed. The UI sends a request once a box and an Op are chosen (`FactionPanel.tsx:71-99`). The server side is covered by Phase 2 step 4.
- **RK4 AI search width.** Dropping `place` at 1 changes candidate counts. Mitigation: D1 and the version bump (R14).
- **RK5 Rolling SA before Rally.** Host Pressure rolls, so the projected board is not exact (Codex review of PR 187, verified). Mitigation: Phase 2 step 7. Rally itself does not roll. No other SA that accompanies Rally rolls or picks (`host-actions.ts:65` is the only one). Other Ops are out of scope.
- **RK6 Activity rule gaps.** Track effects log `EffectApplied` without a change, and restraint entries name a selected space. Mitigation: Phase 0 steps 3 to 5 and their tests.
- **RK7 Pointless pairs pass.** Flip then flip back, and Strike then Rally in Europe, count as activity. This is the owner's intent (D4, D7). Record it in `DEC-95`.
- **RK8 Dropped parts in a probe.** A probe drops other spaces and SA locations that are invalid on their own, so their effects are missing from the flags of S. Mitigation: those parts block Commit anyway and show as plan-wide or per-space errors (Phase 2 step 6). Commit stays the authority.
- **RK9 Validation cost.** Each request runs up to 3 probes per selected space, and each probe runs the whole draft, so the work grows with the square of the space count. Mitigation: skip the no-effect probe when the SA rolls (Phase 2 step 7). Measure if a request feels slow.

## 9. Out of scope

- Research rule text. No `grow` option appears there, so `make rules` is not needed.
- Legal-option grey-out for other Operations.
- Historical text in `11-build-plan.md`.
- Deferred (review finding O, F3): the form forces Strike Collaborators "before" (`forms.ts:55`), but the handler has no `timing` (`strike-collaborators.ts:18-24`), so the API and the AI accept "after". Check the rule (06 s5.3) and fix in a separate change. Fixed 2026-12-22: printed rules 2.7 and 4.3.3 permit both, so the form offers both.

## 10. Plan review 2026-12-03

Analysis review against the source (F1 to F4). Every outcome below is applied in this plan.

| ID | Class | Finding | Outcome |
| --- | --- | --- | --- |
| A | F1 | Phase 0 deleted `unchangedLocations`, still used by `events.ts:269`. | D5. Phase 0 step 6. |
| B | F1 | The dry run needs `parse` to pass, so an unpayable or invalid plan had no flags. | D6. Phase 2 steps 4 to 6. |
| C | F2 | No method to exclude restraint entries. | Phase 0 step 5 (`ruleRef` filter). |
| D | F2 | Host Pressure `uncertain` scope was wrong, and a rolled no-effect is never refused. | Phase 2 step 7. |
| E | F2 | `place` changes meaning at unlisted sites and tests. | Section 2, Phase 1 steps 5 and 7, section 6 audit list. |
| F | F2 | The D3 gate could never pass. | D3 rewritten. |
| G | F2 | The printed rule 3.1 kept the state basis. | D8. Phase 0 step 7. |
| H | F2 | Two Phase 0 tests passed with the rule inverted. | Section 6 rewritten. |
| I | F2 | `rallyKey` leaves out Agitation. R22 could act on a stale result. | Phase 3 steps 5 and 6. |
| J | F2 | No Europe behavior. Strip cost ignored the Ban cost. | R10, Phase 2 step 9, Phase 3 step 4. |
| K | F2 | The strip ignored SA costs. | R21 (c), Phase 2 step 8. |
| L | F2 | Strike before a Europe Rally passes under the activity rule. | D7. Recorded in `DEC-95`. |
| M | F2 | "+" from blank lowers the count. The first fix disabled "+" at blank, which left no way to select 1, because "−" is also disabled at blank (Codex review of PR 187, commit `285ea23`). | Phase 3 step 4: "−" at blank selects the limit minus 1. Mockup v4 updated. |
| N | F2 | Text errors, stale blockers, DEC order, AC6 conflict, missing UI tests. | Fixed. `DEC-95` is now the activity rule (built first), `DEC-96` the merge. |
| O | F3 | Strike Collaborators timing differs between form and engine. | Fixed 2026-12-22. The form offers before and after. |
| P | F4 | Limit, supply, Academy and per-space claims. | Rejected: they match 06 s4.1 and `c1.yaml:343-344`. |
| Q | F4 | Other rolling SAs or Ops before Rally. | Rejected: only Host Pressure rolls. |
| R | F2 | Supply violations have no location, so a probe could not grey `base` or `place` for an empty pool (Codex review of PR 187, commit `fba19ae`). A one-space probe also misjudges cross-space supply. | Phase 2 step 5a and three server tests. A second Codex review (commit `9e24b1a`) found that a full-draft check greys every option for one space's `base`. Step 5a now judges supply per pool and per space, with two more tests. A third Codex review (commit `8205202`) found that the no-effect probe ignored supply returned by earlier spaces and that the Academy extra is demand for every option. Step 5 now starts the probe from the step 5a ledger, and step 5a counts the extra, with two more tests. |
| S | F2 | A one-space probe drops another space's placement that an "after" SA needs, so a valid `flip` looked ineffective (Codex review of PR 187, commit `adda537`). Fourth round on the same cause. | Owner revised D6: the probe is the whole draft with one option changed, and other invalid parts dropped. Phase 2 step 5 rewritten, the pool ledger removed from the probe, two more server tests. |
| T | F2 | Step 5a counted other spaces as drafted, so a space dropped for its own violation still reserved the only Base and greyed a valid `base` later in the list (Codex review of PR 187, commit `065489f`). | Step 5a counts only spaces kept after the location-scoped drop. Step 5 drops those first, then applies step 5a. One more server test. |
| U | F2 | Step 5a ran once, so a `base` dropped for the Base pool still unlocked the Guerrilla pool, and the kept probe failed a supply check with no location (Codex review of PR 187, commit `4273e98`). | Step 5a runs the Base pass, then the Guerrilla pass on the spaces kept. A guard marks an option `uncertain` if a violation with no location remains. One more server test. |

## Implementation progress

| Phase | Status | Evidence and review |
| --- | --- | --- |
| 0 | Done, PR open | `DEC-95`. `inactiveLocations` in `no-effect.ts` replaces `unchangedLocations`. Rule 3.1 and the Rally line reworded, `make print` run. Tests: `no-effect.test.ts` (7 unit), `test/dec-95-activity.test.ts` (Extort then `flip`, `flip` alone refused, Strike then Europe Rally). `make check` and `make test` pass (2003 tests). No golden replay changed. Review: F2 fixed (test titles named the old state basis). F4: the section 6 test "March where nothing moves" cannot be built, because `march.ts:71` refuses an empty move list with `badMoves`. Same-space Garrison covers the case. |
| 1 | Done, PR open | `DEC-96`. `rally.ts`: options `place`, `base`, `flip`; `rallyPlaceLimit` and one count code `rallyPlaceCount`; `rallyNeedsBase` and `rallyGrowCount` deleted. Callers migrated: `choose-operation.ts`, `cli/candidates.ts` (`cand-8`, one `place` atom per space, D1), `cli/strategies/index.ts`, `forms.ts` (default `place`, field "Guerrillas"). Tests: `test/dec-96-rally-place.test.ts` (9), D1 candidate test, 6 migrated tests. Count change named on purpose: DK-019 shaded free Rally in Syria now places 2 (fixture 3 to 4). Audit of the section 6 list: no other test asserts a placed count in a Base space. `full-campaign.test.ts` passes with no golden change, so the D3 gate did not trigger. Review: F2 fixed (the first D1 test also passed on the old code). F3 recorded: saved sessions that hold `grow`, or `place` in a Base space, replay differently (DEC-19 fingerprint check). |
| 2 | Done, PR open | `rally-options.ts` (`rallyOptions`): per-space probe of the whole draft (D6 as revised), supply Base pass then Guerrilla pass (step 5a), guard to `uncertain`, Host Pressure target box `uncertain` and no-effect not judged for a rolling SA (step 7), Resource strip, plan-wide errors once. `rally.ts`: `rallySpaceViolations`, `rallyDemand`, `baseShort`, `guerrillaShort` and the two supply messages, shared by `check` and the query. `choose-operation.ts`: `parse` gains `skipCost`; `executePlan` is split out of `execute`, so the no-effect dry run runs a probe plan; `probeViolations` exported. `CommandValidation.rallyOptions` filled in `service.validateCommand`. Tests: `test/rally-options.test.ts` (24), `api.test.ts` (1). Deviation: step 3 puts the per-option loop in the query; `rally.ts` exports the per-space check it calls, so no rule text exists twice. Review: F2 fixed (the strip ran the raw draft, so an unknown space threw; regression test added). PR review: two Codex P2 findings confirmed and fixed. The roll test ran an unchecked SA, so an unknown Extort space threw. A dropped SA still skipped the no-effect check. Only a counted "before" SA now rolls, and the probe's own dry run decides the no-effect skip. Regression tests added. Third Codex P2 finding confirmed and fixed: the projections ran Agitation without its check, so a huge Coercion count blocked the server (5,000,000 took 11 s). They now run only Agitation that passes `agitateViolations`, which `check` shares. Regression test added. Fourth Codex P2 finding confirmed and fixed: a "before" SA that Resources cannot cover paid only down to 0, so `left` hid its unpaid part (-1 instead of -3). `afterSa` now keeps the unpaid part. Regression test added. Fifth Codex P2 finding confirmed and fixed: a location named `constructor` threw a `TypeError` in `check` (main and Phase 1 return `rallyWhere`). `count` and `markers` now use the `own` lookup (`core/state.ts:67`), and `check` takes no supply demand from a refused location, as the query does. Regression test added. Sixth Codex P2 finding confirmed and fixed: under Reciprocal Restraint the probe projected a `base` breach before dropping an unknown first location, so the marker went to `nowhere` and the query threw. Restraint now runs only over known spaces, as at Commit. A sweep found no other unchecked execution in the query. Regression test added. |
| 3 | Done, PR open | `PlanForm.tsx`: `Choice` takes greyed options with reasons (`aria-disabled`, tooltip, no action on press) and a sticky mode for a field with a default; `Fields` takes the server limit and shows reason chips and the uncertain note once. `Stepper.tsx`: `blankIsMax`. `forms.ts`: `when`, `notAt` and `blankIsMax` on the Rally fields, so the count shows only for `place` and Europe shows neither field; `plan.ts` `shown` also stops a hidden field from being sent. `RallyHeader.tsx`: sequence chips, Resource strip (cases D, E, G) and plan-wide errors once. `FactionPanel.tsx`: R22 fallback on a fresh result only. Tests: `src/ui/faction/rally-form.test.tsx` (14, all failed on the old code). `make check`, `make test` (2051), `make e2e` and `make ux` pass; the ux headed native checks did not run (the script reports it). Browser check: Extort before and after, case E, Şırnak `max (2)` then 1, Mardin `max (1)` with both buttons off, greyed Base and Flip with reasons; screenshots in `48-assets/phase3-*.png`. Case D at 0 Resources is not reachable from the start board (5 Resources); the component tests cover it. Deviation: step 5 keys the options on the full command key; the form shows the latest result for the Op until the next one arrives, so the steppers do not unmount during validation. R22 acts on the fresh result only. Review: F3 recorded: the no-effect reason names the space id ("mardin"), as on main (`no-effect.ts:25`). F3 recorded: the Academy extra field still shows for Europe and for `base` and `flip`, as before. PR review: Codex P2 finding confirmed and fixed. A free Event Rally (`event/decision.tsx`) has no server limit, so the stepper locked at blank. `blankIsMax` now applies only once a maximum is known; without one the count stays editable as before. Regression test added. |
| 4 | Done, PR open | `11-build-plan.md` section 0 points to this plan. The historical task text now sits at line 383, because the pointer adds two lines above it; it is not edited. `grep -rnw "grow"` shows only unrelated English use (`regression.test.ts:113`, `11-build-plan.md:930`), `DEC-96`, this plan, `11-build-plan.md:383` and the section 6 test that refuses `grow` (`dec-96-rally-place.test.ts:47`). Close-out rewording: the `cand-8` row in `21-scenario-a-strategies.md` and a comment in `candidates.test.ts` no longer name `grow` (AC6). `make check`, `make test` (2058, after the PR 190 and 191 review fixes merged up), `make e2e`, `make ux` (113 checks; the headed native checks did not run headless) and `make validate` pass. Final review: AC1 to AC13 each map to a test. F3 carried: saved sessions that hold `grow` or `place` in a Base space replay differently (Phase 1); the no-effect reason names the space id; the Academy extra field shows for Europe, `base` and `flip` (Phase 3). F4 carried: no "March where nothing moves" test (Phase 0). |

**Blockers** None. D3 closed without a rewrite: the golden replay did not change.
