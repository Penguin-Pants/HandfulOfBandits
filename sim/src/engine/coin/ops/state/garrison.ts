// Garrison (research 06 s2.2): move up to 6 Police among domestic spaces (never into or out of
// Western Cities), then Activate in one space with Police. The plan's one location is the
// activation space; its `moves` list the Police moves. Limited Op: every move ends there.
import { param } from "../../../core/params.ts";
import type { Violation } from "../../../core/types.ts";
import { at, type ActionHandler, type ActionPart } from "../action.ts";
import { activate, count, hasTag, pay, space, terrainRate } from "../common.ts";
import { FACTION, PIECE, TAG } from "../ids.ts";
import { asCount, asMoves, asString, type Move } from "../plan.ts";
import { amount, APP_FAULT, cite, entered, placeName } from "../../say.ts";

const ruleRef = "06 s2.2";

function moves(part: ActionPart): Move[] | null {
  const loc = part.locations[0];
  return loc === undefined ? null : asMoves(part.perLocation[loc]?.["moves"]);
}

export const garrison: ActionHandler = {
  id: "state.garrison",
  faction: FACTION.state,
  kind: "op",
  ruleRef,
  accompanies: [],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    const target = part.locations[0];
    const list = moves(part);
    if (part.locations.length !== 1 || target === undefined) return [at(null, "garrisonOneSpace", `This Garrison selects ${part.locations.length === 0 ? "no" : String(part.locations.length)} activation spaces. ${cite("3.2.2")}: Garrison activates Guerrillas in one space with Police. Select one space.`, ruleRef)];
    if (list === null) return [at(target, "badMoves", `The app sent an incomplete Police move. ${APP_FAULT}`, ruleRef)];
    const required = asString(options.constraints["activationSpace"]);
    if (required !== null && target !== required) out.push(at(target, "eventConstraint", `You selected ${placeName(ruleset, target)}. ${cite("5.1")}: a free action keeps the location limits of its card. This card activates Guerrillas only in ${placeName(ruleset, required)}. Select that space.`, "05 s5"));
    const domestic = (id: string): boolean => space(ruleset, id)?.kind === "domestic" && !hasTag(ruleset, id, TAG.noLandLinks);
    const leaving = new Map<string, number>();
    let moved = 0;
    let arriving = 0;
    for (const m of list) {
      const to: string = m.to ?? target;
      if (!domestic(m.from) || !domestic(to)) out.push(at(to, "garrisonWhere", `Police cannot move from ${placeName(ruleset, m.from)} to ${placeName(ruleset, to)}. ${cite("3.2.2")}: Garrison moves Police among domestic spaces, never into or out of Western Cities. Change the move.`, ruleRef));
      if (options.limited && to !== target) out.push(at(to, "limitedOneDestination", `A move ends in ${placeName(ruleset, to)}. ${cite("3.2.2")}: in a Limited Op, all Police move to the space where activation occurs. Here that is ${placeName(ruleset, target)}. Change the move.`, "05 s3.1"));
      leaving.set(m.from, (leaving.get(m.from) ?? 0) + m.count);
      moved += m.count;
      if (to === target) arriving += m.count;
    }
    for (const [from, n] of leaving) if (n > count(state, from, PIECE.police)) out.push(at(from, "garrisonPolice", `The plan moves ${amount(n, PIECE.police)} out of ${placeName(ruleset, from)}, which has ${String(count(state, from, PIECE.police))}. ${cite("3.1")}: use only pieces that are there, and move each piece once. Move fewer Police.`, ruleRef));
    const max = param(ruleset, "garrison.maxPolice", "number");
    if (moved > max) out.push(at(null, "garrisonMax", `The plan moves ${amount(moved, PIECE.police)}. ${cite("3.2.2")}: a Garrison moves up to ${String(max)}. Move fewer Police.`, ruleRef));
    const police = count(state, target, PIECE.police) - (leaving.get(target) ?? 0) + arriving;
    if (police === 0) out.push(at(target, "garrisonNeedsPolice", `${placeName(ruleset, target)} has no Police after the moves. ${cite("3.2.2")}: Garrison activates Guerrillas in a space with Police. Move Police there or choose another space.`, ruleRef));
    // Decision 20 (m-11): the State activates up to the maximum; `activate` absent means the maximum.
    const most = terrainRate(ruleset, target, police + count(state, target, PIECE.guards));
    const chosen = asCount(part.perLocation[target]?.["activate"], most);
    if (chosen === null || chosen > most) out.push(at(target, "garrisonActivate", `You planned to activate ${entered(chosen)} Guerrillas in ${placeName(ruleset, target)}. It has ${amount(police, PIECE.police)} and ${amount(count(state, target, PIECE.guards), PIECE.guards)} after the moves. ${cite("3.2.2")}: activate up to that total, halved and rounded down in a Mountain. Enter 0 to ${String(most)}.`, ruleRef));
    return out;
  },
  cost: (ruleset, _state, _part, options) => (options.free ? 0 : param(ruleset, "garrison.cost", "number")),
  execute(ctx, part, options) {
    const target = part.locations[0] ?? "";
    if (!options.free) pay(ctx, FACTION.state, param(ctx.ruleset, "garrison.cost", "number"), ruleRef);
    for (const m of moves(part) ?? []) {
      ctx.apply({ type: "movePieces", piece: PIECE.police, state: null, toState: null, count: m.count, from: m.from, to: m.to ?? target, ruleRef, assumptionRef: null });
    }
    // PA-07: count pieces after the moves.
    const police = count(ctx.state, target, PIECE.police);
    const guards = count(ctx.state, target, PIECE.guards);
    ctx.participate(target, PIECE.police, police);
    ctx.participate(target, PIECE.guards, guards);
    const most = terrainRate(ctx.ruleset, target, police + guards);
    activate(ctx, target, Math.min(most, asCount(part.perLocation[target]?.["activate"], most) ?? most), ruleRef, "PA-07");
  },
};
