// Agitation (research 07 s1.3): PKK spends in one space. Used by Rally (06 s4.1) and the Propaganda
// Agitation phase (05 s6.6, P2-10). Removals come before the shift they unblock.
import type { Exec } from "../../../core/exec.ts";
import { SINGLE_FACE } from "../../../core/state.ts";
import { param } from "../../../core/params.ts";
import type { GameState, JsonObject, Ruleset, Violation } from "../../../core/types.ts";
import { at } from "../action.ts";
import { controlOf, count, isTerrain, markers, pay, space } from "../common.ts";
import { hasModifier, modifierLimit } from "../../../core/modifiers.ts";
import { MOD } from "../../modifiers.ts";
import { FACTION, MARKER, PIECE, PRESS_SPACE, TERRAIN } from "../ids.ts";
import { asCount } from "../plan.ts";
import { amount, cite, enterAtMost, levelName, placeName } from "../../say.ts";

const ruleRef = "07 s1.3";

export interface AgitationSpend {
  readonly coercion: number;
  readonly pkkHarm: number;
  readonly shifts: number;
}

export function readAgitation(params: JsonObject): AgitationSpend | null {
  const values = { coercion: asCount(params["coercion"]), pkkHarm: asCount(params["pkkHarm"]), shifts: asCount(params["shifts"]) };
  return Object.values(values).some((v) => v === null) ? null : (values as AgitationSpend);
}

/** Press prosecutions Momentum (DK-050, DEC-68): each shift in Diyarbakır City costs `extra` more. */
export function agitationCost(ruleset: Ruleset, state: GameState, spaceId: string, spend: AgitationSpend): number {
  const press = spaceId === PRESS_SPACE ? modifierLimit(state, MOD.pressProsecutions, "extra", 0) : 0;
  return (
    spend.coercion * param(ruleset, "agitation.coercionCost", "number") +
    spend.pkkHarm * param(ruleset, "agitation.redressCost", "number") +
    spend.shifts * (param(ruleset, "agitation.shiftCost", "number") + press)
  );
}

/** Room for Opposition shifts before the per-action limit (07 s1.3). */
export function agitationShiftRoom(ruleset: Ruleset, state: GameState, spaceId: string): number {
  const level = state.spaces[spaceId]?.level ?? null;
  if (level === null) return 0;
  const office = ruleset.markers.find((m) => m.id === MARKER.office)?.capsLevel ?? ruleset.levelRange;
  const cap = markers(state, spaceId, MARKER.office) > 0 ? Math.min(office, ruleset.levelRange) : ruleset.levelRange;
  return Math.max(0, level + cap);
}

/** Marker and shift limits and the no-effect check. The caller checks where Agitation may happen. */
export function agitationViolations(ruleset: Ruleset, state: GameState, spaceId: string, spend: AgitationSpend): Violation[] {
  const v = (code: string, message: string): Violation => at(spaceId, code, message, ruleRef);
  const out: Violation[] = [];
  const name = placeName(ruleset, spaceId);
  const coercion = markers(state, spaceId, MARKER.coercion);
  const pkkHarm = markers(state, spaceId, MARKER.pkkHarm);
  // DEC-97: an Agitate that removes no marker and shifts nothing does nothing.
  if (spend.coercion + spend.pkkHarm + spend.shifts === 0) out.push(v("agitateNoEffect", `The Agitation in ${name} removes no marker and shifts no level. ${cite("3.6.2")}: Agitation pays to remove Coercion or PKK Harm, or to shift toward Opposition. Enter at least one step or cancel it.`));
  if (spend.coercion > coercion) out.push(v("agitateNoMarker", `You planned to remove ${amount(spend.coercion, MARKER.coercion)} from ${name}. It has ${amount(coercion, MARKER.coercion)}. ${cite("3.6.2")}: Agitation removes only markers in the space. ${enterAtMost(coercion)}.`));
  if (spend.pkkHarm > pkkHarm) out.push(v("agitateNoMarker", `You planned to remove ${amount(spend.pkkHarm, MARKER.pkkHarm)} from ${name}. It has ${amount(pkkHarm, MARKER.pkkHarm)}. ${cite("3.6.2")}: Agitation removes only markers in the space. ${enterAtMost(pkkHarm)}.`));
  if (spend.shifts > 0) {
    const max = param(ruleset, "agitation.maxShifts", "number");
    if (spend.shifts > max) out.push(v("agitateTooManyShifts", `You planned ${String(spend.shifts)} shifts in ${name}. ${cite("3.6.2")}: Agitation makes at most ${String(max)} shifts toward Opposition per space each time. Enter ${String(max)} or less.`));
    if (coercion > spend.coercion) out.push(v("agitateBlocked", `The plan leaves ${amount(coercion - spend.coercion, MARKER.coercion)} in ${name}. ${cite("3.6.2")}: remove every Coercion marker there before a shift. Pay to remove ${String(coercion)} or plan no shift.`));
    if (pkkHarm > spend.pkkHarm) out.push(v("agitateBlocked", `The plan leaves ${amount(pkkHarm - spend.pkkHarm, MARKER.pkkHarm)} in ${name}. ${cite("3.6.2")}: remove every PKK Harm marker there before a shift toward Opposition. Pay to redress ${String(pkkHarm)} or plan no shift.`));
    const room = agitationShiftRoom(ruleset, state, spaceId);
    if (spend.shifts > room) out.push(v("agitateNoRoom", `You planned ${String(spend.shifts)} ${spend.shifts === 1 ? "shift" : "shifts"} in ${name}. It is at ${levelName(state, spaceId)}${markers(state, spaceId, MARKER.office) > 0 ? " with an Office" : ""} and can shift ${String(room)} toward Opposition. ${cite("1.6")}: Active Opposition is the last level. An Office stops shifts at Passive Opposition. Plan ${room === 0 ? "no shift" : `${String(room)} or less`}.`));
  }
  return out;
}

export function agitationExecute(ctx: Exec, spaceId: string, spend: AgitationSpend): void {
  pay(ctx, FACTION.pkk, agitationCost(ctx.ruleset, ctx.state, spaceId, spend), ruleRef, spaceId);
  const remove = (marker: string, n: number): void => {
    for (let i = 0; i < n; i++) ctx.apply({ type: "removeMarker", marker, space: spaceId, side: SINGLE_FACE, ruleRef, assumptionRef: null });
  };
  remove(MARKER.coercion, spend.coercion);
  remove(MARKER.pkkHarm, spend.pkkHarm);
  if (spend.shifts > 0) ctx.apply({ type: "shiftLevel", space: spaceId, direction: "opposition", steps: spend.shifts, ruleRef, assumptionRef: null });
}

/** Refusal text for a space that `canAgitate` rejects. */
export function agitateWhereMessage(ruleset: Ruleset, spaceId: string): string {
  const name = placeName(ruleset, spaceId);
  const problem = space(ruleset, spaceId)?.kind === "domestic" ? `${name} has no PKK Base and no PKK Control.` : `${name} is not a domestic space.`;
  return `${problem} ${cite("3.6.2")}: Agitation needs a domestic space with a PKK Base or PKK Control. During a Rally, ERNK also permits a City with a Guerrilla. Choose another space.`;
}

/** Refusal text for Agitation amounts that are not counts. */
export function badSpendMessage(ruleset: Ruleset, spaceId: string): string {
  return `An Agitation amount for ${placeName(ruleset, spaceId)} is not a whole number of 0 or more. ${cite("3.6.2")}: pay for each marker removed and each level shifted. Correct the amounts.`;
}

/**
 * Where the PKK may Agitate (rules 3.6.2, 1.3.3; DEC-97): a domestic space with a PKK Base or PKK
 * Control, in Rally and in Propaganda. External boxes never qualify. ERNK (rules 5.2) also lets a
 * Rally Agitate in a domestic City with a PKK Guerrilla. This is the one eligibility rule for the
 * engine, the server, the UI and the bots.
 */
export function canAgitate(ruleset: Ruleset, state: GameState, spaceId: string, opts: { readonly rally: boolean }): boolean {
  if (space(ruleset, spaceId)?.kind !== "domestic") return false;
  if (count(state, spaceId, PIECE.pkkBase) > 0 || controlOf(ruleset, state, spaceId) === FACTION.pkk) return true;
  return opts.rally && hasModifier(state, MOD.ernk) && isTerrain(ruleset, spaceId, TERRAIN.city) && count(state, spaceId, PIECE.guerrilla) > 0;
}
