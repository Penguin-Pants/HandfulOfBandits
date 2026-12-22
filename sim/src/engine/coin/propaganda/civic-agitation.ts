// Civic Action and Agitation phase (research 05 s6.6; 07 s1.3), split into two handler IDs so the
// State spends first, then the PKK. Choice `{spaces: {space: spend}}`; Advance spends nothing.
// State total is capped at Legitimacy / civicAction.capDivisor, round down; each space needs State
// Control, Troops and Police. Agitation needs a PKK Base or PKK Control, as in Rally.
import { param } from "../../core/params.ts";
import type { GameState, JsonObject, Ruleset, Violation } from "../../core/types.ts";
import { resources } from "../ops/common.ts";
import { FACTION, TRACK } from "../ops/ids.ts";
import { asObject } from "../ops/plan.ts";
import { agitateWhereMessage, agitationCost, agitationExecute, agitationViolations, badSpendMessage, canAgitate, readAgitation } from "../ops/pkk/agitation.ts";
import { badCivicSpend, civicCost, civicExecute, civicViolations, readCivic } from "../ops/state/civic-action.ts";
import { APP_FAULT, cannotPayMessage, cite } from "../say.ts";
import { violation, type PropagandaPhase } from "./phase.ts";

function entries(choice: JsonObject | null): [string, JsonObject][] | null {
  const spaces = asObject(choice?.["spaces"] ?? {});
  if (spaces === null) return null;
  const out: [string, JsonObject][] = [];
  for (const [space, v] of Object.entries(spaces)) {
    const o = asObject(v);
    if (o === null) return null;
    out.push([space, o]);
  }
  return out;
}

export const civicActionPhase: PropagandaPhase = {
  id: "civicAction",
  ruleRef: "05 s6.6",
  check(ruleset: Ruleset, state: GameState, choice) {
    const list = entries(choice);
    if (list === null) return [violation("badChoice", `The app sent an incomplete Civic Action choice. ${APP_FAULT}`, "05 s6.6")];
    const out: Violation[] = [];
    let spent = 0;
    for (const [space, params] of list) {
      const spend = readCivic(params);
      if (spend === null) {
        out.push(violation("civicBadSpend", badCivicSpend(ruleset, space), "07 s1.3", space));
        continue;
      }
      out.push(...civicViolations(ruleset, state, space, spend, true));
      spent += civicCost(ruleset, spend);
    }
    const cap = Math.floor(Number(state.tracks[TRACK.legitimacy]) / param(ruleset, "civicAction.capDivisor", "number"));
    if (spent > cap) out.push(violation("civicCap", `The plan spends ${String(spent)} Resources on Civic Action. Legitimacy is ${String(state.tracks[TRACK.legitimacy])}. ${cite("6.6")}: total spending cannot exceed half of Legitimacy, rounded down. Spend ${String(cap)} or less.`, "05 s6.6"));
    if (spent > resources(ruleset, state, FACTION.state)) out.push(violation("cannotPay", cannotPayMessage(FACTION.state, "This Civic Action", spent, resources(ruleset, state, FACTION.state), "Plan fewer steps."), "05 s6.6"));
    return out;
  },
  run(ctx, choice) {
    for (const [space, params] of entries(choice) ?? []) {
      const spend = readCivic(params);
      if (spend !== null) civicExecute(ctx, space, spend);
    }
  },
};

export const agitationPhase: PropagandaPhase = {
  id: "agitation",
  ruleRef: "05 s6.6",
  check(ruleset, state, choice) {
    const list = entries(choice);
    if (list === null) return [violation("badChoice", `The app sent an incomplete Agitation choice. ${APP_FAULT}`, "05 s6.6")];
    const out: Violation[] = [];
    let spent = 0;
    for (const [space, params] of list) {
      const spend = readAgitation(params);
      if (spend === null) {
        out.push(violation("agitateBadSpend", badSpendMessage(ruleset, space), "07 s1.3", space));
        continue;
      }
      if (!canAgitate(ruleset, state, space, { rally: false })) out.push(violation("agitateWhere", agitateWhereMessage(ruleset, space), "07 s1.3", space));
      out.push(...agitationViolations(ruleset, state, space, spend));
      spent += agitationCost(ruleset, state, space, spend);
    }
    if (spent > resources(ruleset, state, FACTION.pkk)) out.push(violation("cannotPay", cannotPayMessage(FACTION.pkk, "This Agitation", spent, resources(ruleset, state, FACTION.pkk), "Plan fewer steps."), "05 s6.6"));
    return out;
  },
  run(ctx, choice) {
    for (const [space, params] of entries(choice) ?? []) {
      const spend = readAgitation(params);
      if (spend !== null) agitationExecute(ctx, space, spend);
    }
  },
};
