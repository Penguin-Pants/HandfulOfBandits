// Civic Action (research 07 s1.3): State spends in one space. Used by Train (06 s2.1) and the
// Propaganda Civic Action phase (05 s6.6, P2-10). Removals come before the shift they unblock.
import type { Exec } from "../../../core/exec.ts";
import { param } from "../../../core/params.ts";
import type { GameState, JsonObject, Ruleset, Violation } from "../../../core/types.ts";
import { at } from "../action.ts";
import { controlOf, count, markers, pay } from "../common.ts";
import { EMERGENCY, FACTION, MARKER, PIECE, TRACK } from "../ids.ts";
import { asCount } from "../plan.ts";
import { SWITCH } from "../../switches.ts";
import { amount, cite, enterAtMost, era, lacks, levelName, noControl, placeName, thing } from "../../say.ts";

const ruleRef = "07 s1.3";

/** Counts per Civic Action step. */
export interface CivicSpend {
  readonly coercion: number;
  readonly reception: number;
  readonly stateHarm: number;
  readonly displacement: number;
  readonly shifts: number;
}

const STEPS = [
  ["coercion", MARKER.coercion, "civicAction.coercionCost"],
  ["reception", MARKER.reception, "civicAction.reliefCost"],
  ["stateHarm", MARKER.stateHarm, "civicAction.redressCost"],
  ["displacement", MARKER.displacement, "civicAction.returnCost"],
] as const;

export function readCivic(params: JsonObject): CivicSpend | null {
  const values = { coercion: asCount(params["coercion"]), reception: asCount(params["reception"]), stateHarm: asCount(params["stateHarm"]), displacement: asCount(params["displacement"]), shifts: asCount(params["shifts"]) };
  if (Object.values(values).some((v) => v === null)) return null;
  return values as CivicSpend;
}

export function civicCost(ruleset: Ruleset, spend: CivicSpend): number {
  return STEPS.reduce((sum, [key, , cost]) => sum + spend[key] * param(ruleset, cost, "number"), spend.shifts * param(ruleset, "civicAction.shiftCost", "number"));
}

/** Refusal text for Civic Action amounts that are not counts. */
export function badCivicSpend(ruleset: Ruleset, spaceId: string): string {
  return `A Civic Action amount for ${placeName(ruleset, spaceId)} is not a whole number of 0 or more. ${cite("3.6.1")}: pay for each marker removed and each level shifted. Correct the amounts.`;
}

/** Space conditions and step limits. `needTroops`: the Propaganda phase also needs a Troop (05 s6.6). */
export function civicViolations(ruleset: Ruleset, state: GameState, spaceId: string, spend: CivicSpend, needTroops: boolean): Violation[] {
  const v = (code: string, message: string): Violation => at(spaceId, code, message, ruleRef);
  const out: Violation[] = [];
  const name = placeName(ruleset, spaceId);
  if (controlOf(ruleset, state, spaceId) !== FACTION.state) out.push(v("civicNeedsControl", `${lacks(ruleset, spaceId, [noControl(ruleset, state, spaceId, FACTION.state)])} ${cite("3.6.1")}: Civic Action needs State Control in the space. Choose another space.`));
  if (count(state, spaceId, PIECE.police) === 0) out.push(v("civicNeedsPolice", `${lacks(ruleset, spaceId, ["no Police"])} ${cite("3.6.1")}: Civic Action needs at least 1 Police in the space. Choose another space.`));
  if (needTroops && count(state, spaceId, PIECE.troops) === 0) out.push(v("civicNeedsTroops", `${lacks(ruleset, spaceId, ["no Troops"])} ${cite("3.6.1")}: during Propaganda, Civic Action needs at least 1 Troop and 1 Police in the space. Choose another space.`));
  for (const [key, marker] of STEPS) {
    const here = markers(state, spaceId, marker);
    if (spend[key] > here) out.push(v("civicNoMarker", `You planned to remove ${amount(spend[key], marker)} from ${name}. It has ${amount(here, marker)}. ${cite("3.6.1")}: Civic Action removes only markers in the space. ${enterAtMost(here)}.`));
  }
  if (spend.displacement > 0) {
    const normalizing = state.tracks[TRACK.emergencyRule] === EMERGENCY.normalizing;
    if (!normalizing && state.flags[SWITCH.returnByCivicAction] !== true) out.push(at(spaceId, "civicNoReturn", `The plan removes a Displacement marker from ${name}. ${era(state)} ${cite("3.6.1")}: Return is permitted at Normalizing, in C5 or by an Event. Remove that step.`, "07 s3.3"));
  }
  if (spend.shifts > 0) {
    const maxShifts = param(ruleset, "civicAction.maxShifts", "number");
    const level = state.spaces[spaceId]?.level ?? null;
    const capped = markers(state, spaceId, MARKER.office) > 0 ? (ruleset.markers.find((m) => m.id === MARKER.office)?.capsLevel ?? ruleset.levelRange) : ruleset.levelRange;
    if (spend.shifts > maxShifts) out.push(v("civicTooManyShifts", `You planned ${String(spend.shifts)} shifts in ${name}. ${cite("3.6.1")}: Civic Action makes at most ${String(maxShifts)} shifts toward Support per space each time. Enter ${String(maxShifts)} or less.`));
    const blocked = (marker: string, paid: number, ref = ruleRef): void => {
      const here = markers(state, spaceId, marker);
      if (here > paid) out.push(at(spaceId, "civicBlocked", `The plan leaves ${amount(here - paid, marker)} in ${name}. ${cite("3.6.1")}: remove every ${thing(marker)} there before a shift toward Support. Pay to remove ${String(here)} or plan no shift.`, ref));
    };
    blocked(MARKER.coercion, spend.coercion);
    blocked(MARKER.reception, spend.reception, "07 s3.2");
    blocked(MARKER.stateHarm, spend.stateHarm);
    const room = level === null ? 0 : Math.max(0, Math.min(capped, ruleset.levelRange) - level);
    if (spend.shifts > room) out.push(v("civicNoRoom", `You planned ${String(spend.shifts)} ${spend.shifts === 1 ? "shift" : "shifts"} in ${name}. It is at ${levelName(state, spaceId)}${markers(state, spaceId, MARKER.office) > 0 ? " with an Office" : ""} and can shift ${String(room)} toward Support. ${cite("1.6")}: Active Support is the last level. An Office stops shifts at Passive Support. Plan ${room === 0 ? "no shift" : `${String(room)} or less`}.`));
  }
  return out;
}

export function civicExecute(ctx: Exec, spaceId: string, spend: CivicSpend): void {
  pay(ctx, FACTION.state, civicCost(ctx.ruleset, spend), ruleRef, spaceId);
  for (const [key, marker] of STEPS) {
    for (let i = 0; i < spend[key]; i++) {
      const side = Object.entries(ctx.state.spaces[spaceId]?.markers[marker] ?? {}).find(([, n]) => n > 0)?.[0] ?? null;
      if (side !== null) ctx.apply({ type: "removeMarker", marker, space: spaceId, side, ruleRef, assumptionRef: null });
    }
  }
  if (spend.shifts > 0) ctx.apply({ type: "shiftLevel", space: spaceId, direction: "support", steps: spend.shifts, ruleRef, assumptionRef: null });
}
