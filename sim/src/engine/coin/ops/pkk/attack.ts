// Attack (research 06 s4.3; DD-21): Activate all Guerrillas, roll one die; on a roll less than or equal to the
// Guerrillas there, remove up to 2 State pieces (Troops or Police first, PKK choice, then Guards,
// then Bases). If that roll is also less than or equal to the pre-Attack Troop count, lose one
// Guerrilla per Troop removed. A roll of 1 then adds 1 Underground Guerrilla.
// Per location: `prefer: police` takes Police before Troops (default Troops); `remove` is how
// many to remove on a hit, 0 to the maximum (default the maximum).
import type { Exec } from "../../../core/exec.ts";
import { param } from "../../../core/params.ts";
import type { GameState, Ruleset, Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { count, pay, space } from "../common.ts";
import { ambushGuerrilla, guerrillas, statePieces } from "../common-pkk.ts";
import { FACE, FACTION, PIECE } from "../ids.ts";
import { asCount } from "../plan.ts";
import { amount, cite, entered, listed, placeName } from "../../say.ts";
import { draftsTakes, readTakes, sourcesFor, takeRun, takeViolations } from "../take.ts";

const ruleRef = "06 s4.3";
const AMBUSH = "pkk.ambush";

/** Remove up to `n` State pieces in the Attack order (06 s4.3 item 3). Returns the Troops removed. */
export function removeInAttackOrder(ctx: Exec, loc: string, n: number, preferPolice: boolean, ref: string, assumptionRef: string | null = null): number {
  const order = [...(preferPolice ? [PIECE.police, PIECE.troops] : [PIECE.troops, PIECE.police]), PIECE.guards, PIECE.stateBase];
  let left = n;
  let troops = 0;
  for (const piece of order) {
    const k = Math.min(left, count(ctx.state, loc, piece));
    if (k === 0) continue;
    ctx.apply({ type: "removePieces", piece, state: null, count: k, space: loc, to: "available", ruleRef: ref, assumptionRef });
    if (piece === PIECE.troops) troops += k;
    left -= k;
  }
  return troops;
}

/** Pieces to remove on a hit: the plan's `remove`, else the maximum. Null: not a count in range. */
function removal(ruleset: Parameters<typeof param>[0], value: unknown): number | null {
  const max = param(ruleset, "attack.maxRemoval", "number");
  const n = asCount(value, max);
  return n === null || n > max ? null : n;
}

/** Refusal: the space lacks a Guerrilla or a State piece on `board`. */
function notHere(ruleset: Ruleset, board: GameState, loc: string): Violation {
  const own = guerrillas(board, loc);
  const enemy = statePieces(ruleset, board, loc);
  return at(loc, "attackWhere", `${placeName(ruleset, loc)} has ${amount(own, PIECE.guerrilla)} and ${enemy === 0 ? "no" : String(enemy)} State ${enemy === 1 ? "piece" : "pieces"} when this Attack resolves. ${cite("3.3.3")}: an Attack needs at least one of each in the space. Choose another space.`, ruleRef);
}

export const attack: ActionHandler = {
  id: "pkk.attack",
  faction: FACTION.pkk,
  kind: "op",
  ruleRef,
  accompanies: [],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    const allowed = options.constraints["spaces"];
    for (const loc of part.locations) {
      if (space(ruleset, loc) === undefined || guerrillas(state, loc) === 0 || statePieces(ruleset, state, loc) === 0) {
        out.push(notHere(ruleset, state, loc));
      }
      if (removal(ruleset, part.perLocation[loc]?.["remove"]) === null) out.push(at(loc, "badRemove", `You planned to remove ${entered(asCount(part.perLocation[loc]?.["remove"]))} State pieces in ${placeName(ruleset, loc)}. ${cite("3.3.3")}: a successful Attack removes up to ${String(param(ruleset, "attack.maxRemoval", "number"))}. Enter 0 to ${String(param(ruleset, "attack.maxRemoval", "number"))}.`, ruleRef));
      if (Array.isArray(allowed) && !allowed.includes(loc)) out.push(at(loc, "eventConstraint", `${placeName(ruleset, loc)} is not a permitted space for this free Attack. ${cite("5.1")}: a free action keeps the location limits of its card. Attack in ${listed(allowed.map((id) => placeName(ruleset, String(id))), "or")}.`, "05 s5"));
      // DEC-107: the bonus Guerrilla may come from the map when none is Available. It is used only on the bonus roll.
      out.push(...takeViolations(ruleset, state, loc, part.perLocation[loc], [PIECE.guerrilla]));
    }
    // DEC-107: the bonus roll is unknown at check time, so assume every drafted take happens. A later
    // Attack or Ambush space that a take would leave without its Guerrillas refuses the plan.
    // Attrition is random and is not projected: a take it empties logs EffectSkipped "absent".
    if (out.length === 0 && draftsTakes(part)) {
      const recheck = (board: typeof state, loc: string): Violation[] => [
        ...(guerrillas(board, loc) === 0 || statePieces(ruleset, board, loc) === 0 ? [notHere(ruleset, board, loc)] : []),
        ...(options.sa === AMBUSH && options.saLocations.includes(loc) && count(board, loc, PIECE.guerrilla, FACE.underground) === 0 ? [ambushGuerrilla(ruleset, board, loc)] : []),
      ];
      // Execution activates every Guerrilla in the space before the roll, so the projection does too:
      // an Underground take from an earlier Attack space then fails here, not in play (Codex review on #218).
      const bonus = (ctx: Exec, loc: string): void => { ctx.apply({ type: "setPieceState", piece: PIECE.guerrilla, space: loc, from: FACE.underground, to: FACE.active, count: "all", ruleRef, assumptionRef: null }); ctx.apply({ type: "placePieces", piece: PIECE.guerrilla, count: 1, space: loc, state: FACE.underground, takeFrom: sourcesFor(readTakes(part.perLocation[loc]) ?? [], PIECE.guerrilla), ruleRef: "06 s4.3 item 5", assumptionRef: null }); };
      out.push(...takeRun(ruleset, state, part, recheck, bonus).violations);
    }
    return out;
  },
  cost: (ruleset, _state, part, options) => (options.free ? 0 : part.locations.length * param(ruleset, "attack.costPerSpace", "number")),
  execute(ctx, part, options) {
    for (const loc of part.locations) {
      if (!options.free) pay(ctx, FACTION.pkk, param(ctx.ruleset, "attack.costPerSpace", "number"), ruleRef, loc);
      // Ambush guarantees one removal before the normal Attack.
      if (options.sa === AMBUSH && options.saLocations.includes(loc)) {
        ctx.review(AMBUSH, () => {
          ctx.apply({ type: "setPieceState", piece: PIECE.guerrilla, space: loc, from: FACE.underground, to: FACE.active, count: 1, ruleRef: "06 s5.1", assumptionRef: "PA-06" });
          removeInAttackOrder(ctx, loc, param(ctx.ruleset, "ambush.removal", "number"), part.perLocation[loc]?.["prefer"] === PIECE.police, "06 s5.1", "PA-06");
        }, { locations: [loc] });
      }
      const troopsBefore = count(ctx.state, loc, PIECE.troops);
      ctx.apply({ type: "setPieceState", piece: PIECE.guerrilla, space: loc, from: FACE.underground, to: FACE.active, count: "all", ruleRef, assumptionRef: null });
      ctx.participate(loc, PIECE.guerrilla, guerrillas(ctx.state, loc), FACE.active);
      const roll = ctx.roll(`Attack in ${loc}`, ruleRef);
      const hit = roll <= guerrillas(ctx.state, loc);
      ctx.log("DieRolled", { purpose: "attackResult", space: loc, roll, guerrillas: guerrillas(ctx.state, loc), hit, troops: troopsBefore }, ruleRef);
      if (hit) {
        const prefer = part.perLocation[loc]?.["prefer"] === PIECE.police;
        const troops = removeInAttackOrder(ctx, loc, removal(ctx.ruleset, part.perLocation[loc]?.["remove"]) ?? 0, prefer, ruleRef);
        if (troops > 0 && roll <= troopsBefore) ctx.apply({ type: "removePieces", piece: PIECE.guerrilla, state: FACE.active, count: troops, space: loc, to: "available", ruleRef: "06 s4.3 item 4", assumptionRef: null });
      }
      if (roll === param(ctx.ruleset, "attack.bonusRoll", "number")) {
        ctx.apply({ type: "placePieces", piece: PIECE.guerrilla, count: 1, space: loc, state: FACE.underground, takeFrom: sourcesFor(readTakes(part.perLocation[loc]) ?? [], PIECE.guerrilla), ruleRef: "06 s4.3 item 5", assumptionRef: null });
      }
    }
  },
};
