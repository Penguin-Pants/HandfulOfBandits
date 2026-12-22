import { modifierLimit } from "../../../core/modifiers.ts";
import { MOD } from "../../modifiers.ts";
// Air Mobility (research 06 s3.1; PA-14): move up to 4 Troops among up to 3 domestic spaces
// (origins and destinations together, Western Cities included), never an external box.
// SA locations: every space involved. Per destination: `moves: [{from, count}]`.
import { param } from "../../../core/params.ts";
import type { Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { count, space } from "../common.ts";
import { FACTION, PIECE } from "../ids.ts";
import { asMoves } from "../plan.ts";
import { amount, APP_FAULT, cite, placeName } from "../../say.ts";

const ruleRef = "06 s3.1";

export const airMobility: ActionHandler = {
  id: "state.air-mobility",
  faction: FACTION.state,
  kind: "sa",
  ruleRef,
  accompanies: "any",
  check(ruleset, state, part) {
    const out: Violation[] = [];
    const maxSpaces = modifierLimit(state, MOD.strikeForce, "maxSpaces", param(ruleset, "airMobility.maxSpaces", "number"));
    const maxTroops = modifierLimit(state, MOD.strikeForce, "maxTroops", param(ruleset, "airMobility.maxTroops", "number"));
    if (part.locations.length > maxSpaces) out.push(at(null, "airMobilitySpaces", `You selected ${String(part.locations.length)} Air Mobility spaces. ${cite("4.2.1")}: use at most ${String(maxSpaces)} spaces now. Origins and destinations both count. Remove a space.`, ruleRef));
    let moved = 0;
    const leaving = new Map<string, number>();
    for (const loc of part.locations) {
      if (space(ruleset, loc)?.kind !== "domestic") out.push(at(loc, "airMobilityExternal", `${placeName(ruleset, loc)} is not a domestic space. ${cite("4.2.1")}: Air Mobility moves Troops only among domestic spaces, never from or to an external box. Remove it.`, ruleRef));
      const list = asMoves(part.perLocation[loc]?.["moves"]);
      if (list === null) {
        out.push(at(loc, "badMoves", `The app sent an incomplete Troop move into ${placeName(ruleset, loc)}. ${APP_FAULT}`, ruleRef));
        continue;
      }
      for (const m of list) {
        if (!part.locations.includes(m.from)) out.push(at(m.from, "airMobilityOrigin", `Troops leave ${placeName(ruleset, m.from)}, but it is not selected for Air Mobility. ${cite("4.2.1")}: origins count as Air Mobility spaces too. Select it or choose another origin.`, ruleRef));
        leaving.set(m.from, (leaving.get(m.from) ?? 0) + m.count);
        moved += m.count;
      }
    }
    if (moved > maxTroops) out.push(at(null, "airMobilityTroops", `The plan moves ${amount(moved, PIECE.troops)}. ${cite("4.2.1")}: Air Mobility moves up to ${String(maxTroops)} now. Move fewer Troops.`, ruleRef));
    for (const [from, n] of leaving) if (n > count(state, from, PIECE.troops)) out.push(at(from, "airMobilityTroops", `The plan moves ${amount(n, PIECE.troops)} out of ${placeName(ruleset, from)}, which has ${String(count(state, from, PIECE.troops))}. ${cite("3.1")}: use only pieces that are there, and move each piece once. Move fewer Troops.`, ruleRef));
    return out;
  },
  cost: () => 0,
  execute(ctx, part) {
    for (const loc of part.locations) {
      for (const m of asMoves(part.perLocation[loc]?.["moves"]) ?? []) {
        ctx.apply({ type: "movePieces", piece: PIECE.troops, state: null, toState: null, count: m.count, from: m.from, to: loc, ruleRef, assumptionRef: "PA-14" });
      }
    }
  },
};
