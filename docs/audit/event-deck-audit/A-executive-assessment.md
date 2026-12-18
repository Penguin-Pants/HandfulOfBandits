# Deliverable A: Executive assessment

Audit date: 2 December 2026. Baseline: `game-packages/kurdish-coin/0.1.0/cards/` and rules R4 (`docs/rules/prototype-rules.md`). All changes are proposals. No package, rule or engine file was changed.

## Bottom line

The deck is **historically sound at its core and mechanically valid almost everywhere**. Its weaknesses are concentrated:

1. Ten cards rest on unverified or weak history, mostly in C1 and C2.
2. No card has flavor text, and the source IDs cannot be traced in this repository.
3. The shaded sides lean on one currency (Europe +1).
4. Economic, media, internal-PKK and Iran developments are thin or absent.

| Measure | Result |
|:--|--:|
| Cards audited | 99 of 99 (91 pool, 4 Pivotal, 5 Propaganda) |
| KEEP | 63 |
| EDIT | 25 |
| REDESIGN | 2 (DK-008, DK-089) |
| REPLACE | 1 (DK-100) |
| MERGE | 1 (DK-034 into DK-036) |
| RESEARCH REQUIRED | 7 (DK-002, DK-007, DK-021, DK-022, DK-027, DK-031, DK-052) |
| Mean weighted score (94 scored cards) | 80.8 (range 46 to 94) |
| Historical confidence | High 68, Medium 22, Low 6, Unverified 3 |
| Proposed new cards | 4 essential, 5 optional |

## Major historical findings

- ❌ **Unverified central events (7 cards).** No independent source was found for DK-021, DK-031 and DK-052. DK-002, DK-007, DK-022 and DK-027 rest on one weak source or none. They must not stay in the draw pool until verified (research 08 s3.1 already sets this rule).
- ❌ **Contradicted effects (2 cards).** DK-100 shaded moves Syria toward Host; the contemporary source says Syria did not react. DK-089 shaded moves PUK toward Host; the Washington Agreement pledged to deny the PKK bases.
- ⚠️ **Attribution weaker than the evidence (DK-018 Pınarcık).** Mainstream accounts attribute the massacre to the PKK. The card uses a Disputed marker and gives the PKK a benefit. This reverses an earlier design decision (DD-15.4), so it needs an owner decision.
- ⚠️ **Date and name errors (5 cards).** DK-005 (KDP break is 1985-1987, not October 1985), DK-011 (attack wave is spring 1985), DK-030 (village is İkiyaka), DK-034 (exile powers date from April 1990), DK-080 (commission report April 1997).
- ✅ Most C3 to C5 cards are well documented and correctly dated.

## Systemic design problems

1. **No flavor text.** The card schema has no flavor field. Every proposed final card now has 25 to 50 words of flavor (Deliverable E). Adding the field is a schema change (`make schema`).
2. **Untraceable sources.** Cards cite `S-` and `E-` IDs whose registry files are not in the repository (`research/research-final/data/README.md`). The companion (Deliverable G) replaces them with full citations.
3. **Research references in card text.** Ten cards print research section numbers ("07, section 4.7") that players cannot use. Each is corrected to a rulebook section.
4. **Europe +1 as default currency.** 32 of about 91 shaded sides raise Europe. Europe caps at 5 (3 after DK-064). Many shaded sides therefore become dead in C4 and C5 (Deliverable F).
5. **Harm convention applied unevenly.** DK-008 and DK-018 reward the faction accused of the harm. The project's own rule (research 08 s7.2) asks for a block-only side.

## Mechanical inconsistencies

- ❌ **DK-013:** a free Assault cannot remove Underground Guerrillas (3.5), so the unshaded side is usually dead. Fix: Sweep then Assault, as DK-041 does.
- ⚠️ **DK-017:** removes Underground Guerrillas without saying so, which 3.5 requires.
- ⚠️ **DK-004:** its removal target (two named Cities) is almost always empty.
- ✅ **Iran box:** the map had an Event-only Iran box that no card touched (design proposal P-03). Resolved by doc 56: Iran is a host box with 3 links and 6 cards.

## Major coverage gaps

- **Economy:** only DK-072. No card on GAP and water, the cost of the war, pasture bans or migration economics.
- **Media and diaspora:** no card on MED-TV or the Kurdistan Parliament in Exile.
- **Internal PKK politics:** no card on purges, defections or congress decisions after 1986.
- **Iran:** none at audit time. Doc 56 adds DK-110 to DK-113, DK-115 and DK-116.
- **Legal Europe:** no card on the 1987 right of individual petition, which made the later Strasbourg cases possible.

## Priority for revision

1. Mandatory historical corrections: DK-089, DK-100 (contradicted shaded Syria shift resolved by doc 56 IR-34: the shaded side now moves Iran posture), DK-018 (owner decision), date fixes, and verification of the seven RESEARCH REQUIRED cards.
2. Mandatory mechanical correction: DK-013. Editorial rule references on ten cards.
3. Add essential cards DK-101 to DK-104.
4. Add a flavor field to the card schema and print the flavor text.
5. Playtest the Europe saturation and the Legitimacy drain in C4 (Deliverable H).

## Recommendation classes

| Class | Cards |
|:--|:--|
| Mandatory historical corrections | DK-002, DK-005, DK-007, DK-008, DK-010, DK-011, DK-018, DK-021, DK-022, DK-027, DK-031, DK-034, DK-052, DK-075, DK-080, DK-089, DK-100 |
| Mandatory mechanical corrections | DK-013 |
| Recommended historical improvements | DK-032, DK-044, DK-058 |
| Recommended gameplay improvements | DK-004 |
| Optional editorial improvements | DK-012, DK-017, DK-030, DK-036, DK-037, DK-053, DK-056, DK-064, DK-072, DK-074, DK-079, DK-081, DK-087, DK-095; flavor text on all cards |
| Proposed changes to the game design | P-01 to P-06 (Deliverable F) |

## Limits of this audit

- Historical checks were targeted (agreed scope). Disputed, low-evidence and date-critical claims were checked on the web. Well-documented facts cite standard works that were not re-read; no page numbers are given.
- No balance claim is made. The simulator was not run for this audit.
- Book citations were not re-read in this audit; their check status is marked in `references.yaml`.
