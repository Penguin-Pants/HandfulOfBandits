# 55 Iran: historical role, card proposals and map rules

Status: proposal. The owner accepted the four open decisions on 2026-12-17 (DEC-103 to DEC-106 in `13-design-decisions.md`). No code, rules or card file is changed yet.

## 1. Bottom line

1. Make Iran a **limited fourth camp box** with its own posture track. Its range is Tolerant, Restricted and Hostile. It is never Host and never Aligned.
2. Only Events move the Iran posture. Diplomacy and Host Pressure cannot target Iran. This keeps the original "event-driven" intent (research 03 s3) and gives the box a real use.
3. Add 3 movement links: Iran to Hakkari, Van hinterland and Ağrı-Iğdır. The State can never enter Iran.
4. Stacking: at most **1 PKK Base** and **4 Guerrillas** in Iran. The State: none.
5. Add 3 new cards first (DK-110 to DK-112) and change 1 card (DK-100). These make the box work. Then add 3 more cards by priority.

The new evidence raises Iran from Low to Moderate for 1984-1989 and High for some dated events. That removes the DD-15.4 block on hard effects for those events.

## 2. Current state in the repository

- `map.yaml`: Iran is `kind: external`, tag `eventsOnly`, no links, `confidence: "Evidence Low"`. A setup-only rule bans Guerrillas and Bases there.
- Rally and March reject Iran (`sim/src/engine/coin/ops/pkk/rally.ts:82`, `march.ts:64`). Extort, Cross-Border and Air Mobility exclude it (rules 4.2.1, 4.2.2, 4.3.2).
- No card names Iran as a space. DK-100 shaded mentions Iran in text only.
- The event deck audit already calls the box a dead component (P-03, `docs/audit/event-deck-audit/F-deck-mechanical-assessment.md`). It also says no Event can move a piece out of Iran, because Iran has no links (rule 10.4).
- Research 03 s3 set the box to "events only" because the evidence was Low [F-025; E-0166]. DD-15.4 then barred hard effects.

## 3. Historical findings

Evidence grade: **High** = two or more independent scholarly sources. **Moderate** = one scholarly source or one official report. **Low** = one press or intelligence claim.

### 3.1 1984 to 1989

| # | Date | Event | Grade | Source |
|:--|:--|:--|:--|:--|
| H1 | 1983 to 1986 | Turkey stays neutral in the Iran-Iraq War. Trade with Iran reaches $2.3 bn in 1984 and 1985. Transit fees reach $200 m in 1985 | Moderate | Gündoğan 2003 p.4 |
| H2 | 1986 | Oil prices fall. Trade falls from $2.4 bn (1985) to $0.79 bn (1986). Barter agreements end | Moderate | Gündoğan 2003 p.4 |
| H3 | Oct 1984 | Second Turkish air operation into northern Iraq. Some groups escape into Iran | Moderate | Gündoğan 2003 p.5 |
| H4 | Oct to Nov 1984 | A Turkish delegation offers Tehran a hot pursuit pact. Iran refuses and condemns the Turkey-Iraq pact. Rafsanjani warns Turkey | High | Gündoğan 2003 p.5; Gunter 1991 |
| H5 | 28 Nov 1984 | Turkey and Iran sign a security agreement: each side prevents activity against the other from its soil. It is "generally enforced". Only a few PKK attacks come from Iran during the war | High | Gündoğan 2003 p.5; Jenkins 2012 p.21; Gunter 1991 (citing Bölükbaşı) |
| H6 | Aug 1986, Mar 1987 | Iran condemns Turkish raids into Iraq. In March 1987 it accuses Turkey of a plan to seize Mosul and Kirkuk | High | Gündoğan 2003 p.5; audit (CSM, 2 Sep 1986) |
| H7 | Mar to Aug 1987 | Kirkuk-Yumurtalık pipeline crisis. In Aug 1987 Turkish border units near Şemdinli seize an IRGC company of 95. Turkey returns them | Moderate | Gunter 1991 (Insight, 28 Sep 1987; NYT, 16 Mar 1987) |
| H8 | End 1987 | The KDP breaks with the PKK | Moderate | Gunter 1991; DK-005 note |
| H9 | Late 1980s | PKK units start to operate in the mountains along the Iranian border | High | Jenkins 2012 p.21; Gunter 1991 |
| H10 | 1989 | Turkish sources name PKK camps in Iran (Selvana, Rezhan, Ziveh, Üçneviye near Urmia). A defector says Osman Öcalan commands about 25 militants there. About 80 fighters enter Turkey from Iran in April 1989. About 200 fighters hold the Basiyan triangle at the three borders | Low to Moderate (Turkish intelligence and a defector, reported by a scholar) | Gunter 1991 |
| H11 | 1989 | Headscarf dispute. Iran threatens to cut trade from $2 bn to $400 m. Turkey recalls its ambassador | Moderate | Gündoğan 2003 |

### 3.2 1990 to 1999

| # | Date | Event | Grade | Source |
|:--|:--|:--|:--|:--|
| H12 | Sep 1992 | A further Turkey-Iran security protocol (Interior Minister Sezgin in Tehran) | Low | Search summary only. Verify |
| H13 | Nov 1993, Jun 1994 | Iran publicly pledges to suppress all PKK activity on its soil. "In practice, little changed" | High | Jenkins 2012 p.21 |
| H14 | 1994 to 1998 | KDP-PUK war becomes almost a proxy war: Ankara arms the KDP, Tehran backs the PUK, the PUK aligns with the PKK | Moderate | Jenkins 2012 p.21 |
| H15 | Aug to Oct 1996 | Erbakan visits Tehran (10 Aug 1996). Turkey and Iran agree a joint operation in mid-October to clear the PKK from the border. Iran "reportedly failed to cooperate". The US says Iran gives safehaven to PKK elements | Moderate to High | Jenkins 2012; US State Dept, Patterns of Global Terrorism 1996 |
| H16 | Feb to Mar 1997 | Sincan crisis. Turkey's deputy chief of staff calls Iran a "terrorist state". Mutual expulsion of diplomats, including the Turkish consul in Urmia | High | Jenkins 2012 p.24 |
| H17 | Jul to Aug 1999 | Iran says Turkish jets hit near Piranshahr (5 dead). Turkey denies. Iran holds 2 Turkish soldiers who crossed in pursuit of the PKK, then frees them | Moderate (facts disputed) | RFE/RL 1999; Irish Times 1999; GlobalSecurity 1999 |
| H18 | Until late 1990s | PKK units use Iran as a platform for strikes into Turkey. Iran never gives the support that Syria gives | High | Jenkins 2012 p.21; Gunter 1991 |

### 3.3 What the evidence means for the design

1. **Iran is a side door, not a headquarters.** Every scholarly source ranks Iran below Syria. Gunter puts Iran "between" Syria and Iraq. So Iran gets a smaller box than Syria-Bekaa: 1 Base, no Leadership, no Extort.
2. **Iran never allowed hot pursuit.** Turkey never ran a legal cross-border operation into Iran. So the State never enters Iran by rule. One late Event can model the 1999 incident.
3. **Iran's stance followed its interests, not Turkish diplomacy.** Pledges in 1984, 1993, 1994 and 1996 changed little. So Diplomacy should not move the Iran posture. Events should.
4. **Timing.** 1984 to 1986: mostly closed (Restricted). From 1987: porous (Tolerant). 1993 to 1996: pledges push it back and forth. 1999: relations improve after the capture.
5. **Geography.** The real Iranian border touches Hakkari, Van and Ağrı-Iğdır (research 03 s2). These spaces are underused today. Card text mentions Van once, Ağrı-Iğdır once, Muş and Bitlis never (audit D, s3). Iran links give the northeast a purpose.

## 4. Map proposal: the Iran box

### 4.1 Rules

| Item | Proposal | Reason |
|:--|:--|:--|
| Kind | External camp box, like KDP, PUK and Syria-Bekaa. Remove tag `eventsOnly` | Reuses the host system (rules 8.1) |
| Posture track | New track `posture.iran`: Tolerant, Restricted, Hostile | H5, H9, H13. Never Host: no source shows open hosting. Never Aligned: no joint operation took place (H15) |
| Start | Restricted | H3, H5: fighters could escape into Iran, but the 1984 accord held |
| Posture change | Events only. No Diplomacy, no Host Pressure | 3.3 item 3 |
| Links | Iran to Hakkari, Van hinterland and Ağrı-Iğdır | Real border (research 03 s2 table) |
| Rally | At Tolerant: place Guerrillas or flip them Underground. Never build a Base | Rule 8.1.2. Camps trained fighters (H10) |
| March | Normal posture rules: Tolerant normal, Restricted +1 Resource and Activate, Hostile closed | Rules 8.1.2 to 8.1.4 |
| Extort | Not allowed | No population base in Iran for the PKK |
| PKK Base | Max 1. Events only place it. Income 1 at Tolerant | Smaller than Syria (H18) |
| Guerrillas | Max 4 | Gunter: 25 to 200 fighters (H10). The KDP Zone starts with 4 |
| State pieces | None, ever. No Cross-Border, no Air Mobility, no Redeploy | H4 |
| Redeploy | PKK may Redeploy into Iran if a PKK Base is there and the posture permits | Rule 6.8 |
| Victory | No change. External Bases do not score | Rule 1.3.3 |
| Leadership | Never in Iran | Öcalan stayed in Syria |

### 4.2 When Iran is playable

| Campaign | Typical posture | Main use |
|:--|:--|:--|
| C1 (1984 to 1986) | Restricted, or Hostile after DK-110 unshaded | Costly escape route from Hakkari and Van |
| C2 (1987 to 1989) | Tolerant after DK-111 (mandatory) | Camp, 1 Base, infiltration into the northeast |
| C3 (1990 to 1992) | Unchanged unless DK-117 | Secondary to the KDP and PUK Zones after DK-040 |
| C4 (1993 to 1995) | DK-112 pushes toward Hostile or keeps it open | Pledges and their failure |
| C5 (1996 to 1999) | DK-115 and DK-116 | Joint operation and the 1999 border incident |

## 5. New cards (prioritized)

IDs start at DK-110. DK-101 to DK-109 are reserved by `docs/audit/event-deck-audit/new-cards.yaml`.

### P1: needed for the box to work

**DK-110 Tehran Refuses Hot Pursuit (Oct to Nov 1984).** C1. Grade High (H3, H4, H5).
- Unshaded (State): Security agreement of 28 November: Iran posture one step toward Hostile. Activate all Guerrillas in Iran.
- Shaded (PKK): No hot pursuit into Iran: move up to 2 Guerrillas from Hakkari or Van hinterland to Iran, free and Underground. They ignore posture entry limits.

**DK-111 Camps on the Iranian Border (1987 to 1989).** C2, **mandatory**. Grade Moderate (H8, H9, H10).
- Always: set Iran posture to Tolerant.
- Unshaded (State): Turkish intelligence maps the camps: place 2 Troops in Van hinterland or Ağrı-Iğdır, then a free Sweep there.
- Shaded (PKK): Infiltration of April 1989: place 1 PKK Base and 1 Guerrilla in Iran. Then move up to 2 Guerrillas from Iran to Hakkari, Van hinterland or Ağrı-Iğdır, Underground.
- Mandatory status works like DK-040 for northern Iraq. Without it, Iran can stay closed for the whole game.

**DK-112 Tehran Pledges to Curb the PKK (Nov 1993 and Jun 1994).** C4. Grade High (H13).
- Unshaded (State): Iran posture one step toward Hostile. Remove 1 Guerrilla from Iran.
- Shaded (PKK): On paper only: if Iran is Restricted, set it to Tolerant. Otherwise PKK Resources +2.

### P2: strong history, adds variety

**DK-113 War Trade with Iran (1984 to 1986).** C1. Grade Moderate (H1, H2). Also fills the economy gap (audit D: economy has 1 card).
- Unshaded (State): Neutral and profitable: State Resources +3. Iran posture one step toward Hostile (Tehran protects the trade).
- Shaded (PKK): Oil price collapse of 1986: State Resources -2. Iran posture one step toward Tolerant.

**DK-115 Joint Border Operation Agreed (Aug to Oct 1996).** C5. Grade Moderate to High (H15).
- Unshaded (State): Erbakan in Tehran: Iran posture one step toward Hostile. The State conducts a free Sweep in Hakkari, Van hinterland or Ağrı-Iğdır.
- Shaded (PKK): Iran fails to cooperate: flip all Guerrillas in Iran Underground. Move up to 3 Guerrillas from Iran to one linked space, free and Underground. State Resources -1.

**DK-116 Border Incident at Piranshahr (Jul to Aug 1999).** C5. Grade Moderate, attribution disputed (H17).
- Unshaded (State): Hot pursuit at the frontier: remove up to 2 Guerrillas from Iran, Active first. The only rule exception that lets the State affect Iran.
- Shaded (PKK): Tehran detains Turkish soldiers: Legitimacy -1. Iran posture one step toward Tolerant.
- Facts are disputed. Per DD-15.4 keep the title neutral and place no Harm marker.

### P3: optional or needs verification

**DK-114 Revolutionary Guards Seized near Şemdinli (Aug 1987).** C2. Grade Moderate, one secondary source (H7). Theme: the Iran-Iraq War spills into Hakkari and distracts the army. Effects: unshaded Troops to Hakkari; shaded State Resources -2. Low link to the PKK. Add only if C2 needs more variety.

**DK-117 Neighbors Meet on Northern Iraq (Sep to Nov 1992).** C3. Grade Low until verified (H12). Turkey, Iran and Syria coordinate against a Kurdish state. Verify the 1992 protocol and the trilateral meetings first.

H11 (1989 headscarf dispute) and H16 (1997 Sincan crisis) are real but concern Islamism, not the PKK. No card proposed.

## 6. Changes to existing cards

| Card | Change | Priority | Reason |
|:--|:--|:--|:--|
| DK-100 Neighbors Condemn the Raid | Shaded: replace "shift Syria posture toward Host" with "Iran posture one step toward Tolerant, or Europe +1 if Iran is already Tolerant" | P1 | Fixes a contradicted effect the audit found: Syria did not react; Iran and Libya did (H6). Coordinate with the audit's proposed DK-100 replacement (audit E) |
| DK-070 KDP-PUK Civil War | Shaded: add "If Iran is Tolerant, also move up to 2 Guerrillas from Iran to the PUK Zone" | P3 | Iran backed the PUK, which aligned with the PKK (H14) |
| DK-017 Air Raids on Camps in Iraq | Shaded: add Iran as a destination | P3 | Fighters escaped to Iran in 1984 (H3). Optional; overlaps DK-110 |

No other card needs a change. DK-005 keeps its text; the move toward the Iranian border (1987 to 1989) belongs to DK-111.

## 7. Rules and data touchpoints (for the requirements step)

Data:
1. `map.yaml`: remove `eventsOnly`; add 3 links; stacking Iran PKK Base max 1, Guerrilla max 4; delete the setup-only ban; update `confidence`.
2. `tracks.yaml` and the scenario: add `posture.iran`, start Restricted.
3. Cards: DK-110 to DK-116 and the DK-100 change.

Rules (source of truth is `research/`, then `make rules`):
1. Research 03 s3, s4, s5; 06 s3.2, s3.3, s4.1, s4.2, s5.2, s5.4; 07 s5; 10 setup.
2. Rulebook sections 1.3.3, 1.4.4, 3.3.1, 3.3.2, 4.2.3, 4.3.2, 4.3.4, 8.1, 10.2, 10.4.

Engine, UI and tests:
1. Rally, March, Redeploy and income read the new posture. Diplomacy and Host Pressure reject Iran.
2. The "EVENTS ONLY" label (`sim/src/ui/board/Atlas.tsx:52`) becomes a posture display.
3. Tests that assert "no March or Rally into Iran" must change: `sim/src/server/forms.test.ts`, `sim/src/engine/coin/ops/pkk/pkk-ops.test.ts`, `sim/test/setup-editor.test.ts`.
4. Bots need Iran heuristics. Re-run the balance set: thresholds 43/38 were tuned without Iran.
5. Golden replays will change. Rewrite needs owner approval.

## 8. Risks

1. **PKK gets stronger.** A safe box next to Van and Hakkari helps the PKK. Mitigations: 1 Base cap, 4 Guerrilla cap, no Extort, start Restricted, two C4 and C5 Events that push toward Hostile. Test with the bot balance set.
2. **Deck dilution.** Each Campaign draws 12 cards. New random cards lower the chance of others. DK-111 as mandatory takes one of the 12 C2 slots.
3. **Evidence on H10** rests on Turkish intelligence and one defector. DK-111 is graded Moderate only because Jenkins confirms the general fact (H9).

## 9. Corrections to the supplied source list

1. Source 1 author is **Ünal Gündoğan**, not Gülistan Gürbey. The title ends "Ideological Influences", not "Ideological Differences". MERIA 7(1), March 2003.
2. Source 1 also says the November 1984 accord was "generally enforced" with "only a few PKK attacks" from Iran. This limits Iran's role and supports the small box.
3. Source 2 (Marcus): the claims that Iran brokered the 1982 to 1984 KDP deal and that the PKK opened an official office under Osman Öcalan in 1989 were **not verified**. Gunter 1991 partly supports the camps under Osman Öcalan, from a defector.
4. Sources 3 to 6 (Olson, McDowall, van Bruinessen, Bozarslan) were not read. No claim here depends on them.

## 10. Decisions (accepted 2026-12-17)

1. Posture change by Events only, or also by Diplomacy? Recommendation: Events only.
2. DK-111 mandatory? Recommendation: yes.
3. Guerrilla cap of 4 in Iran? Recommendation: yes.
4. Iran to PUK Zone link? Recommendation: no. DK-070 change covers the proxy link.

## Sources

- Ünal Gündoğan, "Islamist Iran and Turkey, 1979-1989: State Pragmatism and Ideological Influences", MERIA 7(1), 2003: https://ciaotest.cc.columbia.edu/olj/meria/meria03_guu01.pdf
- Michael M. Gunter, "Transnational Sources of Support for the Kurdish Insurgency in Turkey", Conflict Quarterly 11(2), 1991: https://journals.lib.unb.ca/index.php/JCS/article/view/14947
- Gareth Jenkins, "Occasional Allies, Enduring Rivals: Turkey's Relations with Iran", Silk Road Paper, 2012: https://silkroadstudies.org/resources/pdf/SilkRoadPapers/2012_05_SRP_Jenkins_Turkey-Iran.pdf
- US Department of State, Patterns of Global Terrorism 1996, state sponsors: https://irp.fas.org/threat/terror_96/overview.html
- RFE/RL, "Iran: Alleged Turkish Attack Remains Mystery", 1999: https://www.rferl.org/a/1091798.html
- Irish Times, "Iran claims 5 die in Turkish raid", 1999: https://www.irishtimes.com/news/iran-claims-5-die-in-turkish-raid-1.208420
- GlobalSecurity news digest, 10 Aug 1999: https://www.globalsecurity.org/military/library/news/1999/08/990810-kurd.htm
