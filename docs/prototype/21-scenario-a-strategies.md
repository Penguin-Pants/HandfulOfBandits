# Scenario A automated players and candidate generation

Status: implemented for the automated playtest plan (removed), Phases 3 to 5. Requirements: [19 s3 to s6](19-scenario-a-automated-playtest-spec.md).

These strategies are hypotheses about scoring routes. They are not proven strong play. Results apply only to this roster.

## Player contract

| Step | Owner | File |
|---|---|---|
| Public observation (allowlist, frozen copy) | Trusted runner | `sim/src/cli/player-observation.ts` |
| Candidates on a public projection, then live validation | Trusted runner | `sim/src/cli/candidates.ts`, `game-runner.ts` |
| Choice of one candidate ID | Player | `sim/src/cli/strategies/roster.ts` |
| Apply, hash, journal | Trusted runner | `sim/src/cli/game-runner.ts` |

- The observation omits the seed, RNG, pile contents and order, set-aside identities and opponent hand identities. It keeps played cards, pile counts and all board state (rules 2.2).
- Search uses `determinize`: a full state built from the observation, with piles sampled under the deck rules (rules 10.3) and a fresh RNG. Sampling is uniform within the constraints. It is a legal distribution, not the exact posterior over the deal.
- Search randomness comes from the player seed (SHA-256 of experiment, game and faction IDs). Game randomness stays in the engine.
- Each decision has a budget of 600 engine transitions for every qualified family. Equal budgets, no wall-clock cutoffs, so play is reproducible.
- A player error, an unknown candidate ID or an empty candidate set ends the game as incomplete. Nothing substitutes another player.

## Candidate generation and pruning

Generator version `cand-9` (revisions: `cand-2` to `cand-5` fix PR #40 and #41 review findings, `cand-8` follows the Rally option merge, `cand-9` opens Iran; see "Generator revisions and known gaps" below). Every emitted command passed engine validation. Each family has its own cap of 14 retained candidates, so one family cannot crowd out another. Single-location plans are split by option (for example `train/base`, `rally/place`), by multi-location plans (`/multi`), by Europe Rally and by political sub-action (`/civicAction`, `/agitate`).

| Decision | Generated plans | Pruning |
|---|---|---|
| Card: Pass, Event | Pass; both sides; all answers to option questions; up to 5 counts; up to 8 space sets (highest Pop first); free-action plans from the Operation generator | 60 question nodes per side |
| Train | Per space: 6 Troop/Police mixes, 1 or 2 Guards, Base; Civic Action of 1 or 2 shifts clearing all blocks; 2 to 4 highest-Pop spaces with their first option | 6 multi-space sets per size |
| Garrison | Activation in each space with Underground Guerrillas, with 0 or enough Police moved in | Police from spaces with 2 or more |
| Sweep | Each target with all adjacent Troops, none, or half; 2 to 3 targets together | 4 sets per size |
| Assault | Each target, all affordable targets, pairs | 3 pairs |
| Rally | Per location place (the limit: Pop + PKK Bases at a Base, otherwise 1; DEC-96), Base, flip; Europe; Academy extras; Agitate 1 or 2 shifts (two spaces with Extra Agitate); 2 to 4 locations, Bases first | 5 sets per size, 7 best locations |
| March | Per destination all, Underground only, groups of 2, all but one; pairs of domestic destinations with disjoint origins | 8 pairs |
| Attack, Coerce | Each space, all together, pairs | 3 pairs |
| Special Activities | Air Mobility from the two largest Troop stacks; Cross-Border lifts of 0, 2, 3 or 6 into KDP or PUK; Diplomacy at each target; Ambush in Attack spaces; Extort in all qualifying spaces, before or after; Strike Collaborators in each Guard space or pairs; Host Pressure before or after | First 6 Operation plans per SA |
| ARGK | Decline; all four in one Base space; 2 and 2 in pairs; 1 each | 6 pairs |
| Resume after Host Pressure | Operation generator for the saved Operation and box, no SA | Family cap |
| Upkeep shortfall | Fewest Guards removed: low-Pop spaces first, or crowded spaces first | 2 orders |
| Legitimacy | Keep (Advance) or each permitted Emergency Rule step | None |
| Civic Action, Agitation | Exact search over every space at 0, 1 or 2 shifts (shifts clear all blocks) or a removal-only split of its Harm markers; Harm value capped over the whole allocation (rules 7.3) | Pareto set over cost, value and Harm removed, kept twice: by value and by value the PKK cannot reverse by Agitation |
| Redeploy | State: required Iraqi exits to the 4 highest-Pop legal destinations; consolidation toward the most threatened base; Police into Controlled spaces without Police. PKK: none, all adjacent into Bases, external only, domestic only | Fixed list |

A wider generator (all bounds x4) is compared with the bounded one on three opening fixtures in `sim/test/candidates.test.ts`. The bounded best one-ply value is within 1 point of the wider best. The Agitation and Civic Action frontiers match a brute-force optimum. Two earlier pruning defects were found by these checks and fixed: Rally+Agitate and Train Base plans were crowded out by one family cap, and multi-destination March plans were cut.

### Generator revisions and known gaps

| Version | Change | Source |
|---|---|---|
| `cand-2` | Per-space options rotate by kind instead of a slice (Rally flip, Train Guards and Base kept); spending frontier is best first, so the cap drops the cheapest allocations | PR #40 review, round 1 |
| `cand-3` | A shift's frontier value includes the Harm its required redress removes; Train places 1-2 Troops or 2 Police alone when supplies are low | PR #40 review, round 2 |
| `cand-4` | Spending: one exact search replaces the greedy fallback and the redress add-on; fixes the four gaps below | PR #40 review, rounds 3 and 4 |
| `cand-5` | Spending: up to three tied Civic Action allocations with different exposed shifts kept per search state | PR #41 review |
| `cand-8` | Rally options are `place`, `base` and `flip`. One `place` atom per space, at the limit. No `place` at 1 in a Base space | DEC-96, decision D1 of `48-rally-place-merge-build-plan.md` |
| `cand-9` | Iran is a host box for Rally, March, Redeploy and ARGK placement. No Rally Base, Extort or Host Pressure in Iran. March and Redeploy groups are cut to the 4-Guerrilla limit | DEC-105, doc 56 IR-60 |

Gaps in `cand-3`, found in review rounds 3 and 4 and fixed in `cand-4` (each has a regression test in `sim/test/candidates.test.ts`):

1. The Harm benefit is capped per space, not across the whole allocation, so several redress spaces can each count the same excess Harm. A legal allocation with a higher margin can be pruned.
2. Removal-only spending is offered only above the Harm limit. Below it, lower Harm can still decide a tied final margin, and the generator does not offer that tie-break.
3. Final Civic Action allocations are pruned by immediate value per cost only. An allocation in a space the PKK cannot reverse by Agitation can be dropped in favor of an equal-gain one it can reverse, so a forced win can be missed.
4. Over nine eligible spaces, the greedy frontier keeps one option per space. When one and two shifts have equal value per cost, the second shift is dropped, so large Resource totals cannot all be spent.

All four affected only Civic Action and Agitation allocations.

Gap in `cand-4` (PR #41 review), fixed in `cand-5`: the search kept one allocation per cost, Harm removed and opponent Harm removed, so of two allocations with equal gain and equal unexposed gain it kept only the first, although a resource-limited PKK Agitation reply can reverse them differently. `cand-5` keeps up to three per search state with different exposed shifts (regression test in `sim/test/candidates.test.ts`). An unbounded key took 27 s on a 13-space worst case; the bound of three takes 13 ms. The final-round solve is exact over the generated allocations; in `cand-4` those include the best allocation by margin, by Harm tie-break and by unexposed value for every cost.

## Shared search and evaluation

File: `sim/src/cli/strategies/evaluation.ts`.

1. **Forced lines.** In the final Propaganda round, Civic Action is solved against the PKK's best Agitation reply and Agitation is solved exactly over the generated allocations. Ended games score ±1000 plus the margin difference, so a sampled immediate win or loss dominates heuristics.
2. **One-ply search (`search-2`).** Candidates are evaluated in family round-robin order until 25% of the 600-transition budget is left; each candidate is applied to a determinized state and the automatic phases that follow (including an opening victory check) are run.
3. **Re-sampling.** The best six are evaluated on two more determinizations (new deck order and dice) and averaged.
4. **Adaptive families.** The best four are re-valued after the opponent's best static reply on the same card, sampled over up to 40 opponent candidates with a quota per family.

Value = own margin minus opponent margin (rules 7.3, including 2 per Harm above six) plus estimates: a share of each side's remaining **potential** (Pop per affordable shift: State 2 Resources per shift where it has Control and Police, PKK 1 per shift where it has a Base or Control, plus the income of every remaining non-final Propaganda round; the final round pays none), a bonus for qualifying at a pending opening check (rules 7.2), and family shaping terms. Logged components separate the earned margin difference from these estimates.

## Families (frozen v1)

| ID | Target positions and priorities | Reserves and risk | When blocked or changing course |
|---|---|---|---|
| S-POL | Policed, Controlled high-Pop spaces; Support via Civic Action; Legitimacy | Own potential 0.7, opponent 0.4; Police-Pop and Legitimacy shaping | Restores Control and Police where Civic Action is blocked; forced-line search interrupts PKK wins |
| S-MIL | Exposed Guerrillas and domestic Bases | PKK Bases 3, Guerrillas 0.6, Active Guerrillas 0.4 | Converts cleared spaces to Support through the potential term; external pursuit only when its value is higher |
| S-CON | Denial of PKK Bases, Control and Agitation room | Opponent potential 1.0, PKK Control Pop 0.4, Bases 1.5 | Reinforces valuable spaces; attacks when denial otherwise fails |
| S-ADAPT | Balanced | Potential 0.6/0.6, Bases 1 | Sampled opponent reply on the best four plans |
| P-POL | Domestic Bases or Control, then Opposition by Agitation | Own potential 0.8, Bases 1, Control 0.15 | Redresses worthwhile blocks; forced-line search stops State wins |
| P-EXP | Distributed network in larger-Pop spaces | Presence Pop 0.25, Bases 1.5 | Changes routes; the potential term stops expansion when existing positions return more |
| P-SURV | Guerrillas, Resources and camps, then conversion | Underground 0.5, Resources 0.4, external 0.15, preservation scaled down as the expected cards before the final Propaganda fall | Converts when the expected cards left fall below half the top part; margins override survival |
| P-ADAPT | Balanced | Potential 0.7/0.6, Bases 1 | Sampled opponent reply on the best four plans |

All weights are in `FAMILIES` (`roster.ts`) and are recorded in each experiment's `players.json`. No parameter variant was tuned on evaluation seeds.

## Versions, frozen roster and counters

| Version | Change | Status |
|---|---|---|
| v1 | Table above, uncapped potential | Frozen roster for the State families until doc 37 |
| v2 | Same weights; potential capped by the remaining Propaganda Civic Action caps and Train/Rally opportunities (two shifts per action on half the expected remaining cards) | Frozen roster for the PKK families until doc 37 |
| P-SHIELD@3 | P-POL v2 plus Base protection: Bases with an Underground Guerrilla +1.5, Bases exposed to Troops without one −2, domestic Bases 1.5, Underground 0.15 | Qualified counter to S-MIL; confirmed |
| S-SIEGE@3 | S-MIL plus value for exposing protected Bases (protected −2, exposed +1.5, Active Guerrillas 0.8) | Qualified counter to P-SHIELD; unsuccessful |
| S-SPEND@3 | S-POL v2 with a −0.3 weight on unspent Resources | Development attribution probe only |
| v4 | Designer retune for the full campaign ([37](37-bot-retune-v4.md)): S-POL Legitimacy 0.35; S-CON capped; S-ADAPT own 0.9, opponent 1.15, Bases 3, Guerrillas 1.5, Legitimacy 0.8, capped; P-POL own 1.4, opponent 0.65, Legitimacy 0.3 (against the State); P-EXP own 0.35; PKK families capped. Every family plans 2 moves on 1,800 steps | **Qualified roster, both factions** |

Every version stays registered for paired comparison. Evidence: report 23 (removed).

## Controls and baselines

Legacy research 12 s7 policies (`S-CTRL-concentration`, `S-CTRL-civic-action`, `S-CTRL-emergency-rule`, `P-CTRL-sanctuary`, `P-CTRL-concealment`, `P-CTRL-coerce-only`) read the full live state and use the scripted policy where they have no rule. They are unqualified controls. `S-RANDOM`/`P-RANDOM` choose uniformly among generated legal candidates. `S-CTRL-scripted`/`P-CTRL-scripted` is the IC-2a policy. None enters headline averages.

## Qualification

`sim/src/cli/qualification.ts`, run by `sim experiment qualify <out.json>` and `sim/test/player-qualification.test.ts`. Each fixture names its rules source, its alternatives and its accepted outcomes. An independent score calculation written from rules 7.1 to 7.3 judges outcomes and is checked against the engine over every position of four random games. Each fixture has at least one passing and one failing generated candidate, and random baselines fail several fixtures, so the suite discriminates.
