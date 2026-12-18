# 58 Map piece take build plan

**Status** Phases 0 to 5 built. Print set rebuilt with `make print`.

**Source** Designer decision DEC-107 of 2026-12-17.

## 1. Outcome

When a needed piece type has none Available, the owner takes a piece of that type from a chosen map space and places it. Village Guards are excluded. External boxes may be a source. The rule covers Operations, Special Activities, Events and Rally Guerrillas.

Worked example: the PKK has all 12 Bases on the map, 2 in Iraq. It Rallies with `base` in a legal Turkish space. It names one Iraq Base as the source. The engine removes that Base and places it in Turkey.

## 2. Designer answers (2026-12-17)

| Question | Answer |
| --- | --- |
| Rally Guerrillas | Rally may take Guerrillas from the map. It places Available first, then takes the rest |
| Source equals target | Not allowed |
| Source in a space selected in the same Operation | Allowed |
| Golden replays | Ask after the diff |

## 3. Design

- **Core effect.** `placePieces` gains an optional `takeFrom` list of `{ space, state, count }`. The effect places from Available first. It then moves the shortfall from the listed sources. It refuses a source equal to the target. It skips a source that holds too few pieces and logs `EffectSkipped` with reason `absent`.
- **Log.** A taken piece logs `EffectApplied` with `space` set to the source. DEC-95 then counts the source space as active, with no change to `no-effect.ts`.
- **Coin rule.** `ops/take.ts` holds the Village Guard exclusion and the shortfall maths. One function serves engine, server, UI and bots.
- **Payload.** A placing action reads `take` per location: a list of `{ piece, space, state, count }`. An omitted `take` keeps today's behavior.
- **Derived values.** Control, scores and host posture derive from the board. They update when the piece leaves. Phase 1 tests check each.

## 4. Phases

| Phase | Scope | Check |
| --- | --- | --- |
| 0 | DEC-107, research 04 s2.1, `rules.yaml`, rules 1.4.2, 3.3.1, 5.1 and B.3 | Done |
| 1 | Core `takeFrom`, `ops/take.ts`, tests for Control, scores, posture and DEC-95 | `make check`, `make test` |
| 2 | Rally, Train and Attack placements read `take`. Supply violations drop when a legal source exists | Handler tests |
| 3 | Event placements: a question asks for the source space | Event tests |
| 4 | Server forms and legal-option query return source spaces. UI source selector | UI and form tests |
| 5 | Bots stay legal. Operation bots draft no `take`, so an empty pool still refuses their plan. Event pickers answer the source question with the first listed space | Full suite passes. Golden replays rewritten once for the rules text (owner approval 2026-12-17) |

## 5. Risks

- Rally `place` limits count Guerrillas per space. A taken Guerrilla counts as placed.
- A source space selected in the same Operation may fail its own check after the take (for example Rally `base` that needs 2 Guerrillas). Handlers check on the projected board.
- Golden replays may change in Phase 5 only if a bot reaches an empty supply.
- Attack: the bonus roll is unknown at check time. The check assumes every drafted bonus take happens, after the deterministic activation of each Attack space. A take that could leave a later Attack or Ambush space without its Guerrillas refuses the plan. Owner confirmed this worst-case check on 2026-12-18 (DEC-107). Attrition is random and is not projected.
- Host Pressure replan (DEC-54, DEC-56): replacement probes include Rally `place` and `base` with a map take. While a Guerrilla sits outside a Rally space, a replacement usually exists.
