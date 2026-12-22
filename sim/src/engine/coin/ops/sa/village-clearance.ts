// Village Clearance (research 06 s3.4; 07 s3.2; approved text docs/prototype/27). With Sweep or
// Garrison, in one Op space: four conditions, then seven effects in order. Costs Legitimacy; Resources
// only under US Lending Conditions (DK-074). Per location: `reception`, a space tagged
// receptionTarget (Diyarbakır City, Van City, Batman City or Western Cities) for Reception.
import { param } from "../../../core/params.ts";
import { SINGLE_FACE } from "../../../core/state.ts";
import type { GameState, Ruleset, Violation } from "../../../core/types.ts";
import { modifierLimit } from "../../../core/modifiers.ts";
import { MOD } from "../../modifiers.ts";
import { at, type ActionHandler } from "../action.ts";
import { activate, controlOf, count, hasTag, isTerrain, markers, pay, space } from "../common.ts";
import { EMERGENCY, FACE, FACTION, MARKER, PIECE, TAG, TERRAIN, TRACK } from "../ids.ts";
import { asString } from "../plan.ts";
import { availableFrom, SWITCH } from "../../switches.ts";
import { cite, era, lacks, levelName, listed, noControl, placeName, terrainName } from "../../say.ts";

const ruleRef = "06 s3.4";
const steps: readonly string[] = [EMERGENCY.ohal, EMERGENCY.ohalExtendedPowers];

/** Legitimacy the clearance costs at once (effect 2): per-Pop cost x Pop of the target, plus the
 * Customs Union Momentum (DK-072). Condition 4 needs this plus 1 (DEC-74). */
function popCost(ruleset: Ruleset, state: GameState, target: string): number {
  return param(ruleset, "clearance.legitimacyPerPop", "number") * (space(ruleset, target)?.pop ?? 0) + modifierLimit(state, MOD.customsUnion, "extra", 0);
}

/** Condition 2: the C3 switch (10 s6.2; DEC-68; OHAL Powers is itself a C3 card). */
function powersReady(state: GameState): boolean {
  return state.flags[SWITCH.villageClearance] === true;
}

export const villageClearance: ActionHandler = {
  id: "state.village-clearance",
  faction: FACTION.state,
  kind: "sa",
  ruleRef,
  accompanies: ["state.sweep", "state.garrison"],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    const step = String(state.tracks[TRACK.emergencyRule]);
    if (!steps.includes(step)) out.push(at(null, "clearanceStep", `${era(state)} ${cite("4.2.4")}: Village Clearance needs OHAL or OHAL Extended Powers. Choose another Special Activity.`, ruleRef));
    if (!powersReady(state)) out.push(at(null, "clearancePowers", `${era(state)} ${cite("4.2.4")}: Village Clearance is ${availableFrom(ruleset, SWITCH.villageClearance)}. Choose another Special Activity.`, ruleRef));
    if (part.locations.length !== 1) return [...out, at(null, "clearanceSpaces", `You selected ${part.locations.length === 0 ? "no" : String(part.locations.length)} Village Clearance spaces. ${cite("4.2.4")}: Village Clearance uses one space. Select one space.`, ruleRef)];
    const loc = part.locations[0] ?? "";
    const name = placeName(ruleset, loc);
    const fail = (code: string, message: string): Violation[] => [...out, at(loc, code, message, ruleRef)];
    if (!options.opLocations.includes(loc)) return fail("clearanceOpSpace", `${name} is not a space of this Operation. ${cite("4.2.4")}: the target must be a space that the Sweep or Garrison selects. Choose one of those spaces.`);
    if (space(ruleset, loc)?.kind !== "domestic" || !isTerrain(ruleset, loc, TERRAIN.mountain, TERRAIN.plain)) return fail("clearanceTerrain", `${name} is ${terrainName(ruleset, loc)}. ${cite("4.2.4")}: the target must be a Mountain or Plain. Choose another space.`);
    const noState = controlOf(ruleset, state, loc) !== FACTION.state;
    const noTroops = count(state, loc, PIECE.troops) === 0;
    const noPolice = count(state, loc, PIECE.police) === 0;
    if (noState || noTroops || noPolice) return fail("clearanceWhere", `${lacks(ruleset, loc, [noState && noControl(ruleset, state, loc, FACTION.state), noTroops && "no Troops", noPolice && "no Police"])} ${cite("4.2.4")}: the target needs State Control, at least 1 Troop and at least 1 Police. Choose another space.`);
    if ((state.spaces[loc]?.level ?? 0) > 0) return fail("clearanceLevel", `${name} is at ${levelName(state, loc)}. ${cite("4.2.4")}: the target must be at Neutral or Opposition. Choose another space.`);
    if (markers(state, loc, MARKER.displacement) > 0) return fail("clearanceDisplaced", `${name} has a Displacement marker. ${cite("4.2.4")}: the target must have no Displacement marker. Choose another space.`);
    const need = popCost(ruleset, state, loc) + 1;
    const legitimacy = Number(state.tracks[TRACK.legitimacy]);
    if (legitimacy < need) return fail("clearanceLegitimacy", `Legitimacy is ${String(legitimacy)}. ${name} has Pop ${String(space(ruleset, loc)?.pop ?? 0)}, so it needs Legitimacy ${String(need)}. ${cite("4.2.4")}: Village Clearance needs Legitimacy of at least 2 x Pop + 1. Customs Union adds 1. Choose a space with lower Pop.`);
    const reception = asString(part.perLocation[loc]?.["reception"]);
    if ((state.markerPools[MARKER.reception] ?? 0) > 0 && (reception === null || !hasTag(ruleset, reception, TAG.receptionTarget))) return fail("clearanceReception", `${reception === null ? "No space is selected for the Reception marker" : `${placeName(ruleset, reception)} cannot receive the Reception marker`}. ${cite("4.2.4")}: place it in ${listed(ruleset.spaces.filter((s) => s.tags.includes(TAG.receptionTarget)).map((s) => s.name), "or")}. Select one of those Cities.`);
    return out;
  },
  // US Lending Conditions (DK-074). An action a card makes free skips it (DEC-69 point 9).
  cost: (_r, state, _p, options) => options.free ? 0 : modifierLimit(state, MOD.lendingConditions, "resources", 0),
  execute(ctx, part, options) {
    const loc = part.locations[0] ?? "";
    pay(ctx, FACTION.state, villageClearance.cost(ctx.ruleset, ctx.state, part, options), ruleRef, loc);
    const ref = (effect: string): string => `${ruleRef} effect ${effect}`;
    const legit = (delta: number, effect: string): void => {
      ctx.apply({ type: "adjustTrack", track: TRACK.legitimacy, delta: -delta, ruleRef: ref(effect), assumptionRef: null });
    };
    if ((ctx.state.spaces[loc]?.level ?? 0) < 0) ctx.apply({ type: "shiftLevel", space: loc, direction: "neutral", steps: 1, ruleRef: ref("1"), assumptionRef: "PA-18" });
    legit(popCost(ctx.ruleset, ctx.state, loc), "2");
    ctx.apply({ type: "placeMarker", marker: MARKER.displacement, space: loc, side: "new", ruleRef: ref("3"), assumptionRef: null });
    ctx.apply({ type: "placeMarker", marker: MARKER.stateHarm, space: loc, side: SINGLE_FACE, ruleRef: ref("4"), assumptionRef: null });
    const reception = asString(part.perLocation[loc]?.["reception"]);
    if ((ctx.state.markerPools[MARKER.reception] ?? 0) > 0 && reception !== null) ctx.apply({ type: "placeMarker", marker: MARKER.reception, space: reception, side: SINGLE_FACE, ruleRef: ref("5"), assumptionRef: null });
    else legit(param(ctx.ruleset, "clearance.receptionShortfallCost", "number"), "5");
    activate(ctx, loc, count(ctx.state, loc, PIECE.guerrilla, FACE.underground), ref("6"));
    if (markers(ctx.state, loc, MARKER.office) > 0) legit(param(ctx.ruleset, "clearance.officeCost", "number"), "7");
  },
};
