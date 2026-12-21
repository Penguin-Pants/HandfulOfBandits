// Upkeep phase (research 05 s6.3): the State pays 1 per 2 Village Guards on the map, round up.
// If it cannot pay in full it removes Guards of its choice until the rest are paid for:
// choice `{removeGuards: {space: n}}`.
import { param } from "../../core/params.ts";
import type { GameState, JsonObject, Ruleset, Violation } from "../../core/types.ts";
import { count, pay, resources } from "../ops/common.ts";
import { FACTION, PIECE } from "../ops/ids.ts";
import { asCount, asObject } from "../ops/plan.ts";
import { violation, type PropagandaPhase } from "./phase.ts";
import { amount, cite, enterAtMost, placeName, price } from "../say.ts";

const ruleRef = "05 s6.3";

function guards(ruleset: Ruleset, state: GameState): number {
  return ruleset.spaces.reduce((sum, s) => sum + count(state, s.id, PIECE.guards), 0);
}

function due(ruleset: Ruleset, n: number): number {
  return Math.ceil(n / param(ruleset, "upkeep.guardsPerResource", "number"));
}

function removals(choice: JsonObject | null): Map<string, number> | null {
  const o = asObject(choice?.["removeGuards"] ?? {});
  if (o === null) return null;
  const out = new Map<string, number>();
  for (const [space, v] of Object.entries(o)) {
    const n = asCount(v);
    if (n === null) return null;
    out.set(space, n);
  }
  return out;
}

export const upkeepPhase: PropagandaPhase = {
  id: "upkeep",
  ruleRef,
  check(ruleset, state, choice) {
    const remove = removals(choice);
    if (remove === null) return [violation("badChoice", `A number of Guards to remove is not valid. ${cite("6.3")}: the State removes whole Village Guards from spaces of its choice. Enter 0 or more in each space.`, ruleRef)];
    const out: Violation[] = [];
    let removed = 0;
    for (const [space, n] of remove) {
      const here = count(state, space, PIECE.guards);
      if (n > here) out.push(violation("upkeepGuards", `You planned to remove ${amount(n, PIECE.guards)} from ${placeName(ruleset, space)}, which has ${String(here)}. ${cite("6.3")}: the State removes Guards that are on the map. ${enterAtMost(here)}.`, ruleRef, space));
      removed += n;
    }
    const all = guards(ruleset, state);
    const have = resources(ruleset, state, FACTION.state);
    const owed = due(ruleset, all) > have;
    if (removed > 0 && !owed) out.push(violation("upkeepPaid", `Upkeep for ${amount(all, PIECE.guards)} costs ${price(due(ruleset, all))}, and the State has ${String(have)}. ${cite("6.3")}: a State that can pay in full must pay and keep its Guards. Remove no Guards.`, ruleRef));
    const left = all - removed;
    if (due(ruleset, left) > have) {
      out.push({ ...violation("needsAnswer", `Upkeep for ${amount(left, PIECE.guards)} costs ${price(due(ruleset, left))}, and the State has ${String(have)}. ${cite("6.3")}: pay 1 Resource per 2 Guards on the map, rounded up. If the State cannot pay, it removes Guards until it can. Remove more Guards.`, ruleRef), question: { kind: "spaces", prompt: "Choose the Village Guards to remove", options: ruleset.spaces.filter((s) => count(state, s.id, PIECE.guards) > 0).map((s) => s.id), min: 0, max: left } });
    }
    return out;
  },
  run(ctx, choice) {
    for (const [space, n] of removals(choice) ?? new Map<string, number>()) {
      if (n > 0) ctx.apply({ type: "removePieces", piece: PIECE.guards, state: null, count: n, space, to: "available", ruleRef, assumptionRef: null });
    }
    pay(ctx, FACTION.state, due(ctx.ruleset, guards(ctx.ruleset, ctx.state)), ruleRef);
  },
};
