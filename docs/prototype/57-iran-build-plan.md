# 57 Iran box: build plan

**Status** Ready.

**Source** Owner request of 2026-12-17: "Write build plan", after doc 56. `R1` to `R7` group the requirements `IR-nn` of doc 56. `AC1` to `AC9` identify checks. All text of doc 56 and doc 55 s5 is final.

## 1. Goal

Make the Iran box a playable PKK camp, as doc 56 defines. All decisions are made (DEC-103 to DEC-106).

- **R1** Data (IR-01 to IR-06): Iran loses `eventsOnly`, gets 3 links, a posture track `posture.iran` (Tolerant, Restricted, Hostile, start Restricted) and stacking limits of 1 PKK Base and 4 Guerrillas.
- **R2** Engine (IR-10 to IR-19): Iran is a host box for March, Redeploy, Rally of Guerrillas, income and Hostile activation. Rally Base, Extort, Diplomacy, Host Pressure and State entry stay illegal there. The Guerrilla limit applies to every path.
- **R3** Cards (IR-30 to IR-35): add DK-110, DK-111, DK-112, DK-113, DK-115, DK-116 and change DK-100 shaded.
- **R4** Research and rules text (IR-40 to IR-43), then `make rules` and `make print`.
- **R5** UI and exports (IR-50 to IR-53).
- **R6** Bots and coverage (IR-60 to IR-62), then two new balance manifests (IR-63).
- **R7** Tests and regeneration (IR-70 to IR-72). The golden rewrite needs owner approval (AGENTS.md).

Acceptance: **AC1** `make validate` passes. **AC2** engine tests of Phase 1 pass. **AC3** card tests pass. **AC4** `make rules` leaves no drift. **AC5** `make print` leaves no drift (or the gap below is reported). **AC6** UI and export tests pass. **AC7** bot tests pass. **AC8** balance runs complete and replay. **AC9** `make check` and `make test` pass.

## 2. Context

**Setup**

- Node 24 is required. If `node --version` is not 24, put `/opt/node24/bin` first in `PATH`. Install: `make install` (`sim/node_modules` is absent on a fresh checkout).
- Prerequisite: docs 55 and 56 are on main. Check: `test -f docs/prototype/56-iran-requirements.md`. If it fails, stop and ask. Start a branch from the latest main.
- Known gap: `xelatex` is not installed in the cloud container. `make print` and `sim/test/print-drift.test.ts` can fail for that reason. Report: "`make print` not run: xelatex missing. Print drift test not verified." Do not work around it. Do not hand-edit PDFs or `*.inputs.json`.
- `make e2e` and `make ux` need Playwright with Chromium. If missing, report each as skipped with the reason.

**Verified evidence (do not re-verify).** Each line was read in a prior session on main (7bf18a6).

- **E1** `sim/src/engine/coin/ops/ids.ts:20-40`: `TRACK` (syria, kdp, puk), `TAG` (includes `eventsOnly`), `POSTURE`, `HOST_OF` (box to track), `SYRIA_BOX`.
- **E2** `sim/src/engine/coin/ops/common-pkk.ts:7-48`: `postureOf`; `rallyGuerrillasOpen` (Host or Tolerant); `rallyBaseOpen` (Host, or Tolerant after the vacuum flag if the box is not Syria); `entryToBox` (Restricted gives "restricted", except Syria; otherwise "closed"). `rallyBaseOpen` would allow an Iran Base unless Iran is excluded.
- **E3** `sim/src/engine/coin/ops/pkk/rally.ts:82` rejects the `eventsOnly` tag; `:94` academy extra; `:101-107` Base checks.
- **E4** `sim/src/engine/coin/ops/pkk/march.ts:64` rejects the tag (message "No March into Western Cities, Europe or Iran"); `:66` `entryToBox` closed; `:94-97` crossing and activation. March has no stacking check: `movePieces` trims silently via `stackingRoom`.
- **E5** `sim/src/engine/core/effects/common.ts:72-87`: `stackingRoom` takes the minimum over all matching rules. A Base rule (max 1, spaces `[iran]`) and a Guerrilla rule (max 4) work together.
- **E6** `sim/src/engine/coin/ops/sa/extort.ts:20-30`: an external box needs `rallyGuerrillasOpen`, so Iran at Tolerant would pass.
- **E7** `sim/src/engine/coin/ops/sa/host-actions.ts:11-18` `shiftHost`; `:25` `diplomacy` uses `HOST_OF[target]`; `:57` `hostPressure` uses `HOST_OF[loc]`; `:40-41` Syria and KDP modifiers.
- **E8** `sim/src/engine/coin/ops/sa/cross-border.ts:17,30,42` already limit targets to kdp-zone and puk-zone.
- **E9** `sim/src/engine/coin/propaganda/resources.ts:19-22`: external income sums PKK Bases over `Object.keys(HOST_OF)` at Host or Tolerant. Iran earns income at Tolerant with no code change (IR-18).
- **E10** `sim/src/engine/coin/propaganda/redeploy.ts:20-53`: Guerrilla Redeploy needs an adjacent PKK Base and `entry !== "closed"`. No stacking check. `:53` Troops must leave KDP and PUK.
- **E11** `sim/src/engine/coin/events.ts:131-132`: an event `stepOrdinal` on a host track goes to `shiftHost`. `setTrack` uses plain `ctx.apply`.
- **E12** Export objects `postures: {syria, kdp, puk}`: `sim/src/engine/coin/propaganda/pipeline.ts:65`, `sim/src/engine/coin/victory.ts:75`, `sim/src/export/metrics.ts:106,127`, `sim/src/cli/game-runner.ts:102`, `sim/src/export/setup-sheet.ts:160`.
- **E13** Bots: `sim/src/cli/candidates.ts:64-65` (`ZONES`, `HOSTS = ["syria-bekaa","kdp-zone","puk-zone"]`), `:255-320` (`rallyPlans`, `marchPlans`), `:262,278,308,398,405,431,622,721`; `:398` is the Diplomacy and Host Pressure target list. `sim/src/cli/strategies/flow-pkk.ts:23,332,361,369`; `strategies/index.ts:60`; `strategies/probe.ts:17,30,52`; `strategies/flow-state.ts:368`.
- **E14** `sim/src/cli/experiment-coverage.ts:96-110`: Sanctuary probes loop over `["syria","kdp","puk"]` with ids `H-<host>-<posture>`; a restricted-entry probe at about `:108` has a hard-coded box-to-track map; the S-always probe at about `:110` lists mandatory cards DK-003, DK-005, DK-019, DK-020.
- **E15** UI: `sim/src/ui/board/Atlas.tsx:52` has the `EVENTS ONLY` label. `sim/src/ui/status/tracks.ts:13-19` already maps `posture.iran` to space `iran`. `sim/src/ui/help/Help.tsx:124` names Syria, KDP and PUK. `sim/src/server/forms.ts:55` March summary. `docs/ui/coin-visual-redesign-design.md:117`: Iran's area is small.
- **E16** Data: `game-packages/kurdish-coin/0.1.0/map.yaml:26` Iran space (`eventsOnly`), `:73` troops max 0 rule includes iran, `:78` setup-only ban on Guerrillas and Bases in iran. `tracks.yaml:12-14` has the 3 posture tracks (format: `{id, kind: ordinal, steps, display, source}`). `scenarios/full-campaign.yaml` tracks block has `posture.syria: host`, `posture.kdp: host`, `posture.puk: tolerant`.
- **E17** Card format (see DK-005, DK-040, DK-017, DK-097 in `cards/c1.yaml`, `c2.yaml`, `c3.yaml`, `c5.yaml`): keys `id, campaign, title, date, type, mandatory, always, unshaded/shaded{text, owner, tier, effects}, encoding{status, encodedBy, reviewedAgainstText, note}, eventConfidence, deckEligible, sources`. DK-005 is the mandatory model: `always: [{type: setTrack, track, value, ifEquals}, {type: note, text}]`. Effect forms: `stepOrdinal {track, direction: next|prev, steps}`, `movePieces {piece, toState, count{min,max}, from, to}`, `placePieces {piece, count, space, state}`, `adjustTrack {track, delta}`, `choice {options[{label, effects}]}`, `conditional {if, then, else}`, `freeAction {action, constraints}`, `forEachSpace`, `removePieces`.
- **E18** Frozen manifests pin package hash and fingerprints: `sim/src/cli/experiment-manifest.ts:229-236`. The doc 52 manifests fail to freeze after any package change, so IR-63 needs 2 new manifests.
- **E19** Tests that assert a closed Iran: `sim/src/server/forms.test.ts:58`; `sim/src/engine/coin/ops/pkk/pkk-ops.test.ts:89`; `sim/test/setup-editor.test.ts:56,69,158`; `sim/src/engine/coin/ops/sa/host-actions.test.ts:123`; `sim/test/kurdish.test.ts:35` (adjacency `iran: []`) and `:50`; `sim/src/ui/board/atlas.test.ts:95`; `sim/src/ui/board/board.test.tsx:462`.
- **E20** Research anchors: `research/03-map-and-spaces.md` lines 67, 85, 126, 136, 197, 211; `06-operations-and-special-activities.md:86`; `07-political-civilian-and-sanctuary-systems.md:123`; `08-event-deck.md:260`. Rulebook `docs/rules/prototype-rules.md` sections 1.3.3, 1.4.3, 1.4.4, 3.3.1, 3.3.2, 4.2.3, 4.3.2, 4.3.4, 8.1, 10.2, 10.4 (IR-42).

**Read budget.** Do not explore beyond these.

- All files and lines in E1 to E20.
- `docs/prototype/56-iran-requirements.md` (full) and `docs/prototype/55-iran-proposal.md` s5 (card drafts) and Sources.
- `docs/prototype/13-design-decisions.md` (DEC-103 to DEC-106 and the last rows), `docs/prototype/README.md` (last table rows), `docs/prototype/52-balance-active-set.md` (run layout for IR-63), `docs/audit/event-deck-audit/references.yaml` (entry format).
- Existing tests next to each file you change (for helpers and fixtures).

## 3. Work

### Phase 1: failing tests

Write the tests first. Run each with `cd sim && npx vitest run <file>`. Confirm each fails for the right reason before Phase 2. Reuse the fixtures of the neighboring test files from E19.

1. **Engine** (`sim/src/engine/coin/ops/pkk/pkk-ops.test.ts`, `sim/src/engine/coin/ops/sa/host-actions.test.ts`, `sim/src/engine/coin/propaganda/*.test.ts` where the income and Redeploy tests live): one test per row of IR-10 to IR-19. Use the AC text of doc 56 as the expected result. Add the IR-16 limit tests for March, Rally, Redeploy and an Event.
2. **Cards** (new `sim/test/iran-cards.test.ts`): per side of DK-110 to DK-116 and DK-100, a board check after the Event. Add IR-31 (100 seeded C2 piles hold DK-111 in the top 8), IR-32 and IR-35 cases.
3. **Bots** (`sim/test/` file next to the existing candidate tests): IR-60 test (March into Iran offered at Tolerant, never Diplomacy on Iran).
4. **Inverted tests** (E19): rewrite the listed assertions to the new behavior now. Delete any assertion that still passes with the requirement inverted.

### Phase 2: data (R1)

Edit `game-packages/kurdish-coin/0.1.0/`:

1. `map.yaml:26`: remove tag `eventsOnly` from iran. Set `confidence` text "Evidence Moderate; doc 55".
2. `map.yaml`: add links `iran`-`hakkari`, `iran`-`van-rural`, `iran`-`agri-igdir`, in the existing link format. Check the exact space ids with `grep -n "id:" map.yaml`.
3. `map.yaml:73`: keep iran in the troops max 0 rule. `:78`: delete the setup-only ban. Add a PKK Base rule (max 1, spaces `[iran]`) and a Guerrilla rule (max 4, spaces `[iran]`) in the same format as the other stacking rules. Cite DEC-105 in a YAML comment.
4. `tracks.yaml`: add `{id: posture.iran, kind: ordinal, steps: [tolerant, restricted, hostile], display: Iran posture, source: "doc 55 s4, DEC-103"}`.
5. `scenarios/full-campaign.yaml`: add `posture.iran: restricted`.
6. `manifest.yaml`: update `changeDescription` to name the Iran box and cards.
7. Run `make validate DIR=game-packages/kurdish-coin/0.1.0`. Fix findings.

### Phase 3: engine (R2)

1. `ids.ts:39` (`HOST_OF`): add `iran: "posture.iran"`. Add `TRACK.iran` if `TRACK` lists tracks (E1). Cite "doc 56 IR-10, DEC-103".
2. `common-pkk.ts` `rallyBaseOpen`: return false for box `iran` before any posture test (IR-11).
3. `sa/extort.ts:20-30`: reject box `iran` with the existing external-box violation code (IR-12).
4. `sa/host-actions.ts:25` Diplomacy: reject target `iran` with the existing target violation (IR-13). `:57` Host Pressure: reject `iran` (IR-14).
5. `pkk/march.ts:64`: the `eventsOnly` tag check stays (the tag stays on other spaces). Add after `:66` an explicit check: the count of Guerrillas already in Iran plus the moving Guerrillas must not exceed the limit read from the stacking rule (use `stackingRoom`). Reject with a new violation `stackingLimit` (reuse an existing code if one for stacking exists: `grep -rn "V-STACK\|stackingLimit" sim/src`). Cite IR-16.
6. `propaganda/redeploy.ts:20-53` (function `plan`): `plan` checks every route against the starting state and `movePieces` clips silently, so a per-route room check is not enough. Add a plan-wide reservation: a `Map<string, number>` named `arriving`, keyed by destination, filled as each Guerrilla route is read. For destination `iran`, after the loop, if `count(state, "iran", "guerrilla") + arriving.get("iran")` is above the Guerrilla limit of the stacking rule, call `fail("stackingLimit", "Iran holds at most 4 Guerrillas.")`. Use the same code as March (step 5). Cite IR-16. Phase 1 tests: one route of 2 into Iran with 3 Guerrillas there is rejected; two routes of 1 each into Iran with 3 there are rejected; one route of 1 with 3 there is accepted.
7. `pkk/rally.ts`: Rally Guerrillas into Iran places at most `stackingRoom`. Check the Base path rejects through `rallyBaseOpen`.
8. Export objects (E12): add `iran` to each `postures` object (IR-53).
9. Run the Phase 1 engine tests until green. Do not change a test to pass. If a test needs a rules change, stop and ask.

### Phase 4: cards (R3)

1. Add the 6 cards and the DK-100 change using the exact text of doc 56 s2.3 and the encoding patterns of E17. Files: DK-110 and DK-113 to `cards/c1.yaml`; DK-111 to `c2.yaml`; DK-112 to `c4.yaml`; DK-115 and DK-116 to `c5.yaml`; DK-100 shaded in `c1.yaml` (about line 536).
2. DK-111 is `mandatory: true` with `always: [setTrack posture.iran tolerant, note citing DEC-104]`. The `always` step has no `ifEquals`, so it sets Tolerant from any posture.
3. "Toward Hostile" is `stepOrdinal direction: next steps: 1`. "Toward Tolerant" is `direction: prev steps: 1`. DK-112 shaded: `conditional` on `trackIn posture.iran [restricted]`, `then setTrack tolerant`, `else adjustTrack resources.pkk +2`. DK-100 shaded: `conditional` on `trackIn posture.iran [tolerant]`: `then adjustTrack europe +1`, `else stepOrdinal posture.iran prev`; then `adjustTrack resources.pkk +1`. Keep Syria posture unchanged.
4. Set `deckEligible: true`, `encoding.status: encoded`, `reviewedAgainstText: true`, the confidence and tiers of doc 56 s2.3, and `sources` with the IR-40 reference IDs.
5. Add the 6 references to `docs/audit/event-deck-audit/references.yaml` (IR-40), citations from doc 55 Sources, `check: web-checked`.
6. DK-111 in the S-always probe of `experiment-coverage.ts` is Phase 6.
7. Run `make validate DIR=game-packages/kurdish-coin/0.1.0`, then the card tests until green.

### Phase 5: UI and exports (R5)

1. `Atlas.tsx:52`: delete the `EVENTS ONLY` branch and render the box posture counter as the other host boxes do (`Board.tsx:202-215,417-418` `BoxTrack`). Update `atlas.test.ts:95` and `board.test.tsx:462`.
2. `forms.ts:55`: change the March summary so it does not say Iran is closed. `Help.tsx:124`: text "Host posture of Syria, KDP, PUK and Iran". `tracks.ts` comment: name Iran.
3. `metrics.ts:106,127`, `game-runner.ts:102`, `setup-sheet.ts:160`: add Iran posture (IR-53).
4. Take a screenshot of the setup board at deviceScaleFactor 1. Check that "Iran: Restricted" fits in the small inset (`layout.ts:137`). If it clips, stop and ask: the fix is a layout decision.

### Phase 6: bots and coverage (R6)

1. `candidates.ts:64-65`: add `iran` to the lists used by Rally, March, Redeploy and Base plans. Keep the list at `:398` (Diplomacy, Host Pressure) and the Extort list without Iran. Check each use at `:262,278,308,405,431,622,721` and note the decision per line in the commit body.
2. `flow-pkk.ts:23,332,361,369`, `strategies/index.ts:60`, `probe.ts:17,30,52`, `flow-state.ts:368`: read Iran where they list host boxes. Do not change weights.
3. `experiment-coverage.ts:96-110`: add `"iran"` to the host loop, but only for postures `tolerant`, `restricted`, `hostile` (the track has no Host or Aligned step). Add probes: March into Iran, Rally in Iran, each new card side played. Add DK-111 to the S-always list. Add `iran` to the hard-coded box-to-track map near `:108`.
4. Run the bot tests until green.

### Phase 7: research, rulebook, audit (R4)

1. Edit the `research/` files listed in IR-41 and E20. Cite doc 55 and DEC-103 to DEC-106. Remove "The Iran box has no card".
2. Edit `docs/rules/prototype-rules.md` as IR-42 lists, and also section 5.4: add the table row `| C2: DK-111 Camps on the Iranian Border | Set Iran posture to Tolerant. |`. Without it `docs/printdata.py:69-70` exits ("has an Always line but no row in rules 5.4") because DK-111 has an `always` effect. Also edit this table row text in the same style as the rows above it.
2a. Add 6 entries (DK-110, DK-111, DK-112, DK-113, DK-115, DK-116) to `docs/card-catalogue/catalogue.json`. `generate.py:17` reads only this file, and the catalogue test in `sim/test/print-drift.test.ts:46-50` fails without them. Each entry has exactly the keys `id`, `image`, `printed`, `source_references`, `unresolved_questions`. Copy the placeholder shape of DK-036: `printed` holds one sentence of flavor from the doc 55 history of that card and `flavor_source_kind` "New editorial historical context; not present in implemented package."; `image` is `{status: "placeholder", path: null, reason: "Subject, period and reuse permission have not been confirmed for an image.", source_page: null, creator: null, license: null, attribution: null}`; `source_references` lists the package card file, `research/research-final/package-b-coin-design/08-event-deck.md` and `docs/prototype/55-iran-proposal.md`; `unresolved_questions` is `[]`. Do not invent images or licenses.
3. DEC-103 to DEC-106 already exist in `13-design-decisions.md`. Do not add them again.
4. Mark audit items P-03 and the DK-100 contradiction resolved (IR-43).
5. Doc 57 is in the README index already. Add the doc 58 row in Phase 8.

### Regenerate and validate

Run in this order. Stop at the first failure and fix its cause.

1. `make rules DIR=game-packages/kurdish-coin/0.1.0` (after Phase 7 step 1).
2. `make validate DIR=game-packages/kurdish-coin/0.1.0`.
3. `make schema` only if `sim/src/package/schema/` changed. Expected: no.
4. `make print`. If `xelatex` is missing, report the gap text of Setup. Do not work around it.
5. `make check`, then `make test`. Expected failures before step 6: golden replays (the package hash and Iran card IDs change them). That is the Stop condition below.
6. After owner approval: `UPDATE_GOLDEN=1 make test` once, then `make test` again.
7. `make e2e` and `make ux` if Chromium exists. Check Iran selection (IR-52).

### Phase 8: balance (IR-63)

1. Read `docs/prototype/52-balance-active-set.md` for the run layout, seeds, repeats and matchups. Reuse them exactly.
2. From `sim/`, create 2 new manifests with new run IDs `balance-iran-49-32` and `balance-iran-43-38` (`node src/cli/main.ts experiment new ...`). Freeze them against the changed package.
3. Run each to complete (4 workers, one experiment at a time, `--resume` until it prints `{"complete":<n>}`). Run `experiment analyze`, `experiment replay` and `experiment archive`.
4. Write `docs/prototype/58-iran-balance.md` with the layout of doc 52: win rates before (doc 52) and after, and the Iran use counts from the coverage probes. Do not recommend a retune (non-goal 5). Add a README row.

## 4. Guardrails

**Stop and ask**

- A golden replay changes (expected): ask the owner before `UPDATE_GOLDEN=1` (IR-71).
- A cited line no longer matches the symbol.
- A test needs a rules change not in doc 56.
- The Iran inset clips the posture counter.
- A new violation code or effect type seems needed.
- An engine path other than E2 to E11 lets a 5th Guerrilla or a 2nd Base into Iran.

**Never**

- Hand-edit `rules.yaml`, `game-packages/_schema/*.json`, `docs/rules/prototype-card-reference.md`, `*.pdf`, `*.inputs.json` or `sim/test/golden/`.
- Edit files under `managed` in `.agents/ownership.json`. Touch `archive/`.
- Add DK-114, DK-117, DK-101 to DK-109, an Iran-PUK link, Diplomacy or Host Pressure on Iran, or State pieces in Iran.
- Keep a compatibility alias for the old closed Iran. Delete the old test assertions and the `eventsOnly` label code in the same change.
- Change bot weights or thresholds.
- Commit `*.sqlite`, secrets or scratch files.

## 5. Finish

**Commits.** One branch `claude/iran-implementation` from main. Conventional commits, each ending with the attribution lines of the session:

1. `test: add failing Iran rule, card and bot tests` (Phase 1)
2. `feat(package): open Iran box with posture track and links` (Phase 2)
3. `feat(engine): Iran host rules and Guerrilla limit` (Phase 3)
4. `feat(cards): add six Iran cards and fix DK-100` (Phase 4)
5. `feat(ui): show Iran posture and export it` (Phase 5)
6. `feat(bots): offer Iran in candidates and coverage` (Phase 6)
7. `docs: update research, rulebook and audit for Iran` plus regenerated files (Phase 7)
8. `test: rewrite golden replays for Iran` (after approval only)
9. `docs: Iran balance run` (Phase 8)

**PR body.** Scope (doc 56 IR list), evidence (test names, `make` results), each skipped check with its reason, the golden approval note, a setup screenshot of the Iran box, risks (balance shift measured in doc 58).

**Done when**

- `make check` and `make test` pass. `make validate` passes.
- `grep -rn "EVENTS ONLY" sim/src` returns nothing.
- `grep -n "eventsOnly" game-packages/kurdish-coin/0.1.0/map.yaml` shows no `iran` line.
- `grep -rn "Iran's geographical border" docs research` returns nothing.
- The test `iran-cards.test.ts` passes for all 7 cards.
- In the UI, Iran shows "Iran: Restricted" at setup and its 3 links highlight when selected.
- `experiment replay` prints all games identical for both new runs.

**Model and effort.** Sonnet, `high`. Reason: 8 layers, regenerated files, an expected golden failure and a long run. Use `xhigh` if you cannot close the xelatex gap.
