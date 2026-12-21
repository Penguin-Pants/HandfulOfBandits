// Sweep (research 06 s2.3): in each selected domestic space (not Western Cities) Troops move in
// from adjacent spaces, one step, then Activate one Guerrilla per Troop, Police and Guard there
// (Mountain: per 2). Per location: `moves: [{from, count}]`. KDP and PUK Zones: Cross-Border (3a).
import { param } from "../../../core/params.ts";
import type { GameState, Ruleset, Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { activate, adjacent, count, hasTag, pay, space, terrainRate } from "../common.ts";
import { hasModifier } from "../../../core/modifiers.ts";
import { MOD } from "../../modifiers.ts";
import { EMERGENCY, FACTION, PIECE, TAG, TRACK } from "../ids.ts";
import { asMoves } from "../plan.ts";
import { amount, APP_FAULT, cite, placeName } from "../../say.ts";

const ruleRef = "06 s2.3";

function costPerSpace(ruleset: Ruleset, state: GameState): number {
  // KHK 430 Momentum (DK-038): the OHAL Extended Powers cost at any step.
  return state.tracks[TRACK.emergencyRule] === EMERGENCY.ohalExtendedPowers || hasModifier(state, MOD.khk430) ? param(ruleset, "sweep.costOhalExtended", "number") : param(ruleset, "sweep.costPerSpace", "number");
}

export const sweep: ActionHandler = {
  id: "state.sweep",
  faction: FACTION.state,
  kind: "op",
  ruleRef,
  accompanies: [],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    const leaving = new Map<string, number>();
    for (const loc of part.locations) {
      const name = placeName(ruleset, loc);
      const border = options.sa === "state.cross-border" && options.saLocations.includes(loc) && ["kdp-zone", "puk-zone"].includes(loc);
      if ((!border && space(ruleset, loc)?.kind !== "domestic") || hasTag(ruleset, loc, TAG.noLandLinks)) {
        out.push(at(loc, "sweepWhere", `The State cannot Sweep in ${name}. ${cite("3.2.3")}: Sweep selects domestic spaces other than Western Cities. KDP Zone and PUK Zone also need Cross-Border. Choose another space.`, ruleRef));
        continue;
      }
      const list = asMoves(part.perLocation[loc]?.["moves"]);
      if (list === null) {
        out.push(at(loc, "badMoves", `The app sent an incomplete Troop move into ${name}. ${APP_FAULT}`, ruleRef));
        continue;
      }
      if (border && list.length > 0) out.push(at(loc, "crossBorderMoves", `The Sweep moves Troops into ${name}. ${cite("4.2.2")}: only the Cross-Border move brings Troops into the zone. Enter the move under Cross-Border.`, ruleRef));
      for (const m of list) {
        if (!adjacent(ruleset, m.from, loc)) out.push(at(loc, "sweepAdjacent", `${placeName(ruleset, m.from)} is not adjacent to ${name}. ${cite("3.2.3")}: Troops move one step, from an adjacent space. Choose an adjacent origin.`, ruleRef));
        leaving.set(m.from, (leaving.get(m.from) ?? 0) + m.count);
      }
    }
    for (const [from, n] of leaving) if (n > count(state, from, PIECE.troops)) out.push(at(from, "sweepTroops", `The plan moves ${amount(n, PIECE.troops)} out of ${placeName(ruleset, from)}, which has ${String(count(state, from, PIECE.troops))}. ${cite("3.1")}: use only pieces that are there, and move each piece once. Move fewer Troops.`, ruleRef));
    return out;
  },
  cost: (ruleset, state, part, options) => (options.free ? 0 : part.locations.length * costPerSpace(ruleset, state)),
  execute(ctx, part, options) {
    const cost = costPerSpace(ctx.ruleset, ctx.state);
    for (const loc of part.locations) {
      if (!options.free) pay(ctx, FACTION.state, cost, ruleRef, loc);
      for (const m of asMoves(part.perLocation[loc]?.["moves"]) ?? []) {
        ctx.apply({ type: "movePieces", piece: PIECE.troops, state: null, toState: null, count: m.count, from: m.from, to: loc, ruleRef, assumptionRef: null });
      }
    }
    for (const loc of part.locations) {
      // PA-07: count pieces after the moves.
      const detectors = [PIECE.troops, PIECE.police, PIECE.guards].reduce((total, piece) => {
        const n = count(ctx.state, loc, piece);
        ctx.participate(loc, piece, n);
        return total + n;
      }, 0);
      // Card constraint `ignoreMountain` (DK-047): one Activation per cube.
      activate(ctx, loc, options.constraints["ignoreMountain"] === true ? detectors : terrainRate(ctx.ruleset, loc, detectors), ruleRef, "PA-07");
    }
  },
};
