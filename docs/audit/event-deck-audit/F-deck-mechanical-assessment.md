# Deliverable F: Deck-level mechanical assessment

Counts come from the effect encodings in `cards/c1.yaml` to `c5.yaml` (91 pool cards, Pivotals and Propaganda excluded). **Demonstrated** means shown by the rules or the encoding. **Theoretical** means a concern that needs playtest data. No balance claim is made.

## 1. Distribution of effects

| Effect | Unshaded (State side) | Shaded (PKK side) |
|:--|--:|--:|
| Free Operation or SA | 32 (Sweep 12, Assault 8, Garrison 7, Diplomacy 5) | 7 (Rally 4, Attack 3) |
| Piece placement | 45 | 16 |
| Piece movement | 0 | 21 |
| Legitimacy + / − | 17 / 1 | 0 / 22 |
| Europe + / − | 0 / 10 | 32 / 2 |
| Own Resources + | 8 | 14 |
| Enemy Resources − | 6 | 9 |
| Shift toward Support / Opposition | 2 / 0 | 0 / 17 |
| Lasting effects (Capability or Momentum) | 5 | 7 |

Reading: the State side acts mainly through free Operations and placements. The PKK side acts mainly through the Europe and Legitimacy tracks and Opposition shifts. This fits the asymmetry of the conflict: the state held force, the PKK sought legitimacy costs for the state.

## 2. Faction benefits and costs

- **State:** strongest in C2 to C4 through free Sweeps and cross-border operations. Its main event costs are Legitimacy losses on shaded harm cards. Recovery paths exist: DK-014, DK-026, DK-039, DK-042, DK-072, DK-086 unshaded and DK-101 (proposed).
- **PKK:** strongest through Opposition shifts and Europe. Its domestic piece effects are few (16 placements). Its recovery from heavy losses depends on Rally and ARGK Formed more than on events.
- **Block-only sides:** State 6, PKK 7 at baseline. Proposals add 2 PKK block-only sides (DK-008, DK-018) and 1 optional State block-only side (DK-106). This follows research 08 s7.2.

## 3. Structural issues

1. **Europe saturation (theoretical, high likelihood).** 32 shaded sides raise Europe; the track holds 0 to 5, capped at 3 after DK-064. When Europe is at its cap, these sides lose most of their value. Europe 4 to 5 also drains one Legitimacy per round (6.4 step 6), so early Europe gains compound. Test H-01.
2. **Legitimacy drain in C3 and C4 (theoretical).** 22 shaded sides lower Legitimacy; C4 adds DK-069 and up to 3 per card for displacement. Research 08 s12 test 3 already asks whether Legitimacy reaches 0 before C4. Test H-02.
3. **Dead components (demonstrated).** The Iran box was never used by any card (P-03, resolved by doc 56). DK-013 unshaded is usually a no-op (fixed in proposal).
4. **Dead or weak sides by board state (demonstrated).** DK-004 unshaded removal (fixed in proposal); DK-006 shaded Guard Abuse in C1 (no Harm yet: acceptable); DK-057, DK-058 and DK-059 depend on a ceasefire (chain-protected).
5. **Overlap with Pivotals (theoretical).** DK-090 at Syria Restricted reproduces DK-098 without its Legitimacy condition (research 08 s12 test 5). Test H-05.
6. **Syria reversal (theoretical).** DK-091 shaded can return Syria from Hostile to Restricted after the 1998 break. Plausible as an alternative, but it can undo DK-098. Test H-06.

## 4. Potentially dominant or ineffective cards

| Card | Concern | Type |
|:--|:--|:--|
| DK-071 Operation Steel | Up to 10 Troops lifted, Sweep and Assault: the strongest State event | Theoretical: likely correct for the event's scale |
| DK-064 German ban | Caps Europe at 3 for the rest of the game | Demonstrated: intended |
| DK-022 Strike Force | Strong Capability from C2 on weak evidence | Historical defect |
| DK-014, DK-028 | Single-track, low impact | Theoretical: acceptable as minor subjects |
| DK-013 unshaded | Usually removes nothing | Demonstrated: fixed in proposal |

## 5. Card interactions to watch

- DK-064 with every Europe +1 side (cap).
- DK-079 and DK-080 with Covert Action volume (no target if the State avoids Covert Action).
- DK-069, DK-087 and DK-095 with Village Clearance volume.
- DK-090, DK-091, DK-093 and DK-098 (Syria and Leadership chain).
- DK-102 (proposed) with DK-019 and DK-044 (Syria swings in C2 and C3).

## 6. Design proposals (not part of the revised deck)

| ID | Proposal | Reason |
|:--|:--|:--|
| P-01 | Add an optional `flavor` field to the card schema and print it | Brief requires flavor text; schema has no field. Needs `make schema` and print updates |
| P-02 | Restore or summarize the source registry, or cite `references.yaml` | `S-` and `E-` IDs cannot be checked in this repository |
| P-03 | Define the Iran box (entry and exit for Event-placed Guerrillas) or remove it | No card uses it; pieces placed there could not leave under 10.4. **Resolved** by doc 56 (DEC-103 to DEC-106): Iran is a host box with a posture track, three links, stacking limits and six cards |
| P-04 | Convert some Europe +1 shaded sides to Opposition shifts or PKK Resources | Europe saturation (3.1) |
| P-05 | Record the DK-018 attribution change as a DEC entry | Reverses DD-15.4 |
| P-06 | Chain pair DK-093 before DK-097 (optional) | DK-097's text assumes the leader is in custody; it still works without it |
