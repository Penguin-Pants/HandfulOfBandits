# 56 Iran: implementation requirements

Status: decision-complete requirements. No code, rules or card file is changed yet.
Inputs: doc 55 (history and design), DEC-103 to DEC-106, owner answers of 2026-12-17 (scope P1 and P2 cards, bots plus one balance run, card text as drafted in doc 55 s5).

## 1. Problem and outcome

**Problem.** The Iran box is a dead component. No card uses it, no Operation can enter it and pieces placed there could never leave (audit P-03). Iran's real role in the conflict is not in the game (audit D: "Iran (0)").

**Outcome.** Iran is a small PKK camp next to Hakkari, Van hinterland and Ağrı-Iğdır. Six Events open and close it over the campaign. Bots use it. One balance run shows its effect.

## 2. Confirmed requirements

IDs: `IR-nn`. Each has an acceptance criterion (AC). Rule references point to doc 55 and the DEC entries.

### 2.1 Map and data

| ID | Requirement | AC |
|:--|:--|:--|
| IR-01 | `map.yaml`: remove tag `eventsOnly` from `iran`. Set `confidence` to the doc 55 grade ("Evidence Moderate; doc 55"). | `make validate` passes. Rally and March no longer reject Iran by tag. |
| IR-02 | Add 3 external links: `iran`–`hakkari`, `iran`–`van-rural`, `iran`–`agri-igdir` (DEC-103). No link to `puk-zone` (DEC-106). | The link list holds exactly these 3 Iran links. |
| IR-03 | Stacking in Iran: PKK Base max 1, Guerrilla max 4 (DEC-105). State pieces max 0 (existing rules). Delete the setup-only ban on Guerrillas and Bases in Iran. | A setup with 1 Base and 4 Guerrillas in Iran validates. 2 Bases or 5 Guerrillas give V-STACK. |
| IR-04 | `tracks.yaml`: new ordinal track `posture.iran`, steps `[tolerant, restricted, hostile]`, display "Iran posture". | The track exists with exactly 3 steps. |
| IR-05 | Full-campaign scenario: `posture.iran` starts at `restricted`. All 5 variants under `variants/` still validate. | `make validate` passes for the scenario and each variant. |
| IR-06 | `manifest.yaml`: update `changeDescription` to name this change. Follow existing package versioning practice. | Manifest names the Iran change. |

### 2.2 Engine rules

| ID | Requirement | AC (test) |
|:--|:--|:--|
| IR-10 | Iran is a host box: add `iran` → `posture.iran` to the box-to-posture map (`HOST_OF`, `sim/src/engine/coin/ops/ids.ts`). March entry, Redeploy entry, Rally of Guerrillas, Base income and Hostile activation then follow rules 8.1.2 to 8.1.4. | Tests: March into Iran at Tolerant is normal; at Restricted costs +1 and Activates; at Hostile is illegal. Leaving Iran is legal at every posture. |
| IR-11 | Rally can never build a Base in Iran, at any posture and after Northern Iraq Vacuum (DEC-105). Today `rallyBaseOpen` would allow it at Tolerant after DK-040. | Test: Rally Base option in Iran at Tolerant with the vacuum flag set is rejected. |
| IR-12 | Extort is not legal in Iran at any posture (DEC-105). Today the Extort check would allow it at Tolerant. | Test: Extort in Iran at Tolerant is rejected. |
| IR-13 | Diplomacy cannot target Iran (DEC-103). | Test: Diplomacy with target `iran` gives violation `diplomacyTarget`. |
| IR-14 | Host Pressure cannot target Iran (DEC-103). | Test: Host Pressure in Iran is rejected. |
| IR-15 | No State piece enters Iran by any Operation, SA, Redeploy or Event (existing Cross-Border and Air Mobility rules stay). | Existing tests stay green. A new test: Cross-Border target `iran` is rejected. |
| IR-16 | The Guerrilla limit of 4 in Iran applies to March, Rally, Redeploy and Events. Operations reject a move or placement above the limit. Events do as much as the limit allows (rule 1.4.2). | Tests for each: March of a group that makes 5 is rejected; Rally places at most the room left; Redeploy stops at the limit; an Event placing 3 into Iran with 3 there places 1. |
| IR-17 | An Event posture step on `posture.iran` uses the same path as other host steps: reaching Hostile Activates all Guerrillas in Iran. Reset flips them Underground (rule 6.9). | Test: DK-110 unshaded at Restricted sets Hostile and Activates Iran Guerrillas. |
| IR-18 | Iran Base income: 1 per PKK Base in Iran at Tolerant, 0 at Restricted or Hostile. | Test on `income()`. |
| IR-19 | Iran counts as external for victory: its Base gives no score (rule 1.3.3, unchanged). | Existing victory tests stay green. |

### 2.3 Cards

Card text is final as below (owner answer: use doc 55 drafts). IDs DK-110 onward; DK-101 to DK-109 stay reserved for audit proposals. Each new card has `deckEligible: true`, `encoding.status: encoded` and `sources` with the reference IDs of IR-40. "Toward Hostile" means the next step; "toward Tolerant" means the previous step.

| ID | Campaign | Title | Unshaded (State) | Shaded (PKK) | Confidence | Tier U / S |
|:--|:--|:--|:--|:--|:--|:--|
| DK-110 | C1 | Tehran Refuses Hot Pursuit (Oct-Nov 1984) | Security agreement of 28 November: Iran posture one step toward Hostile. Activate all Guerrillas in Iran. | No hot pursuit into Iran: move up to 2 Guerrillas from Hakkari or Van hinterland to Iran, free and Underground. They ignore posture entry limits. | High | T0 / T0 |
| DK-111 | C2, mandatory (DEC-104) | Camps on the Iranian Border (1987-1989) | Always: set Iran posture to Tolerant. Then: Turkish intelligence maps the camps: place 2 Troops in Van hinterland or Ağrı-Iğdır, then a free Sweep in that space. | Always: set Iran posture to Tolerant. Then: infiltration of April 1989: place 1 PKK Base and 1 Guerrilla in Iran. Then move up to 2 Guerrillas from Iran to Hakkari, Van hinterland or Ağrı-Iğdır, Underground. | Moderate | T1 / T1 |
| DK-112 | C4 | Tehran Pledges to Curb the PKK (Nov 1993 and Jun 1994) | Iran posture one step toward Hostile. Remove 1 Guerrilla from Iran. | On paper only: if Iran is Restricted, set it to Tolerant. Otherwise PKK Resources +2. | High | T0 / T0 |
| DK-113 | C1 | War Trade with Iran (1984-1986) | Neutral and profitable: State Resources +3. Iran posture one step toward Hostile. | Oil price collapse of 1986: State Resources -2. Iran posture one step toward Tolerant. | Moderate | T0 / T0 |
| DK-115 | C5 | Joint Border Operation Agreed (Aug-Oct 1996) | Erbakan in Tehran: Iran posture one step toward Hostile. The State conducts a free Sweep in Hakkari, Van hinterland or Ağrı-Iğdır. | Iran fails to cooperate: flip all Guerrillas in Iran Underground. Move up to 3 Guerrillas from Iran to one linked space, free and Underground. State Resources -1. | Moderate | T1 / T0 |
| DK-116 | C5 | Border Incident at Piranshahr (Jul-Aug 1999) | Hot pursuit at the frontier: remove up to 2 Guerrillas from Iran, Active first. | Tehran detains Turkish soldiers: Legitimacy -1. Iran posture one step toward Tolerant. | Moderate | T1 / T0 |

| ID | Requirement | AC |
|:--|:--|:--|
| IR-30 | Add the 6 cards above to `cards/c1.yaml`, `c2.yaml`, `c4.yaml` and `c5.yaml`, encoded with existing effect types only (`stepOrdinal`, `setTrack`, `placePieces`, `movePieces`, `removePieces`, `setPieceState`, `freeAction`, `conditional`, `choice`, `adjustTrack`). | `make validate` passes. Each card has a unit test per side that checks the board after the Event. |
| IR-31 | DK-111 is mandatory in C2 (deck build rule 10.3 step 3 protects it). Its "always" step runs before either side. | Test: in 100 seeded C2 piles, DK-111 is always in the top 8. |
| IR-32 | DK-110 shaded and DK-111 shaded move or place into Iran even if the posture is Hostile or Restricted, but never above the IR-03 limits. | Tests at Hostile and with 3 Guerrillas already in Iran. |
| IR-33 | Only DK-112 unshaded (1 Guerrilla) and DK-116 unshaded (up to 2 Guerrillas) remove PKK pieces in Iran for the State. Both remove Guerrillas only; no effect removes the Iran Base. | Tests for both cards. Section 4 records the Base edge case. |
| IR-34 | DK-100 shaded changes to: "Iran and Libya condemn the raid: Iran posture one step toward Tolerant, or Europe +1 if Iran is already Tolerant. PKK Resources +1." Unshaded side unchanged. | Tests: at Restricted the posture becomes Tolerant; at Tolerant Europe +1. Syria posture never changes. |
| IR-35 | DK-110 shaded at Hostile: the move ignores the closed entry (IR-32). DK-112 shaded at Hostile: PKK Resources +2, no posture change. DK-111 always: sets Tolerant from any posture, including Hostile. | Tests for each case. |

### 2.4 Rules text and research

| ID | Requirement | AC |
|:--|:--|:--|
| IR-40 | Add references to `docs/audit/event-deck-audit/references.yaml` with `check: web-checked`: R-GUNDOGAN03, R-GUNTER91, R-JENKINS12, R-USDOS96, R-RFERL99, R-IRISHTIMES99 (full citations in doc 55 Sources). Cards cite these IDs. | Every new card's `sources` resolves to an entry. |
| IR-41 | Update the research source of truth: 03 s3 (Iran row and evidence), s4 (links), s5 (stacking); 06 s3.3 (Diplomacy targets), s4.1 (Rally), s4.2 (March), s5.2 (Extort), s5.4 (Host Pressure); 07 s5 (host table, add Iran); 08 (C1, C2, C4, C5 card lists; remove "The Iran box has no card"); 10 (setup posture). Cite doc 55 and DEC-103 to DEC-106. Then run `make rules`. | `rules.yaml` regenerated; `make test` passes. |
| IR-42 | Update the rulebook `docs/rules/prototype-rules.md`: 1.3.3, 1.4.3, 1.4.4, 3.3.1, 3.3.2, 4.2.3, 4.3.2, 4.3.4, 8.1 (add Iran: Tolerant to Hostile, Events only), 10.2 (Iran Restricted), 10.4 (3 Iran links; delete "Iran's geographical border does not grant March access"). Then run `make print`. | Print drift test passes. Rulebook text matches IR-01 to IR-19. |
| IR-43 | Update the audit records: mark P-03 resolved by doc 56; DK-100 contradicted effect resolved by IR-34. | Audit F s6 and A list show the status. |

### 2.5 UI

| ID | Requirement | AC |
|:--|:--|:--|
| IR-50 | Remove the "EVENTS ONLY" label on the Iran box (`sim/src/ui/board/Atlas.tsx:52`). The Iran posture counter shows on the box like the other host boxes. | Screenshot: Iran shows "Iran: Restricted" at setup. Board test updated. |
| IR-51 | Action summaries and help name Iran correctly: March and Rally summaries in `sim/src/server/forms.ts`; Help "Host posture of Syria, KDP and PUK" (`sim/src/ui/help/Help.tsx:124`); comment in `sim/src/ui/status/tracks.ts`. | Updated `forms.test.ts` asserts the new text. |
| IR-52 | Selecting Iran shows its 3 rules connections (dashed teal), as for other spaces. | E2E map navigation check passes with Iran selected. |
| IR-53 | Exports include Iran posture: `sim/src/export/metrics.ts`, `sim/src/cli/game-runner.ts`, setup sheet. | Export test shows `posture.iran`. |

### 2.6 Bots and balance

| ID | Requirement | AC |
|:--|:--|:--|
| IR-60 | The candidate generator (`sim/src/cli/candidates.ts`, list `HOSTS`) includes Iran for Rally, March, Redeploy and Base lists, under the IR-10 to IR-16 legality. Extort, Diplomacy and Host Pressure candidates never include Iran. | Test: at Tolerant with a Guerrilla in Hakkari, the generator offers March into Iran; it never offers Diplomacy on Iran. |
| IR-61 | Flow strategies (`flow-pkk.ts`, `flow-state.ts`) and the probe (`probe.ts`) read Iran where they list host boxes. | Unit tests of each listed function include Iran. |
| IR-62 | Experiment coverage (`sim/src/cli/experiment-coverage.ts`) adds probes: March into Iran, Rally in Iran, each Iran card side played. | Coverage report lists the Iran probes. |
| IR-63 | Run the active bot set balance once on 49/32 and 43/38. The doc 52 manifests pin the pre-Iran package hash and engine and player fingerprints, which `freezeExperiment` rejects after this change (`sim/src/cli/experiment-manifest.ts:229-236`). So add 2 new manifests with new run IDs (for example `balance-iran-49-32`, `balance-iran-43-38`) and the updated identities, with the same conditions, matchups, seeds and repeats as `balance-active-49-32` and `balance-active-43-38`. Keep the old manifests and runs unchanged as the baseline. Report win rates paired against doc 52 and the Iran coverage counts. No threshold retune in this change. | 2 new manifests freeze without error. A report in `docs/prototype/` with the paired comparison. Iran probes show nonzero use. |

### 2.7 Tests and regeneration

| ID | Requirement | AC |
|:--|:--|:--|
| IR-70 | Invert or replace tests that assert Iran is closed: `sim/src/server/forms.test.ts:58`, `sim/src/engine/coin/ops/pkk/pkk-ops.test.ts:89`, `sim/test/setup-editor.test.ts:56,69,158`, `sim/src/engine/coin/ops/sa/host-actions.test.ts:123`, `sim/test/kurdish.test.ts:35` (Iran adjacency list). Delete assertions that still pass with the requirement inverted (AGENTS.md). | `make test` passes. |
| IR-71 | Regenerate golden replays with `UPDATE_GOLDEN=1` after the owner approves the rewrite in the implementation PR (AGENTS.md, Ask first). | Owner approval recorded in the PR; goldens rewritten once. |
| IR-72 | `make check`, `make test`, `make validate`, `make print`, `make e2e` pass. | CI green. |

## 3. Preferences and examples (not requirements)

1. Violation codes named in AC (`diplomacyTarget`) are examples. Reuse existing codes where they fit.
2. The look of the posture counter follows the existing box tracks. No new visual design.
3. Report layout for IR-63 may follow doc 52.
4. The order of work is free, but IR-41 and IR-42 must land before IR-72.

## 4. Edge cases and failure behavior

1. **Iran Hostile with pieces inside.** Pieces stay (rule 8.1). Guerrillas Activate. They may March out at any posture. No income.
2. **Iran Base is permanent.** No effect removes it (IR-33). It earns 1 only at Tolerant. Accepted: DK-112, DK-113 and DK-115 push Iran toward Hostile, which stops the income.
3. **Guerrilla limit reached.** March and Redeploy into Iran are illegal for the excess. Rally and Events place only up to the limit and log "stacking" (existing event behavior).
4. **Posture at an end.** A step past Tolerant or Hostile stops at the end (PA-04). DK-116 shaded at Tolerant: the posture does not change; Legitimacy -1 still applies. DK-100 shaded at Tolerant gives Europe +1 instead (IR-34).
5. **DK-111 after DK-110 unshaded.** Iran goes from Hostile to Tolerant. Intended (1987 shift).
6. **Leadership.** Never enters Iran. No effect needs to block it.
7. **Old sessions.** Saved sessions keep their stored package content and replay unchanged.

## 5. Non-goals

1. P3 cards DK-114 and DK-117. P3 changes to DK-070 and DK-017.
2. A link from Iran to the PUK Zone (DEC-106).
3. Diplomacy or Host Pressure on Iran (DEC-103).
4. Any State piece or Operation inside Iran.
5. Threshold retune or other balance changes (IR-63 measures only).
6. The audit's other proposals (flavor field P-01, DK-100 full replacement, DK-101 to DK-109).

## 6. Confirmed constraints

1. Card effects use existing effect types only (IR-30). No new effect primitive.
2. Rules change flows through `research/` and `make rules`; generated files are never hand-edited (AGENTS.md).
3. CI runs on Windows: path-safe code only.
4. Golden rewrite needs owner approval at PR time (IR-71).

## 7. Deferred ideas

1. P3 cards after fact checks (doc 55 H7, H12).
2. Verify the Marcus claims (1982 to 1984 KDP deal, 1989 office) and read sources 3 to 6 of the supplied list.
3. Threshold retune if IR-63 shows a material shift.

## 8. Open questions

None. The requirements are decision-complete.
