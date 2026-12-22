// Assault (research 06 s2.4): remove one PKK piece per Troop (Mountain: per 2; City: Police count
// as Troops). Active Guerrillas first; Bases only when no Guerrilla remains; never Underground.
// Removals above the removable pieces are lost (PA-08). KDP and PUK Zones: Cross-Border (3a).
import { param } from "../../../core/params.ts";
import { SINGLE_FACE } from "../../../core/state.ts";
import type { GameState, Ruleset, Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { count, isTerrain, pay, space, terrainRate } from "../common.ts";
import { postureOf } from "../common-pkk.ts";
import { FACE, FACTION, MARKER, PIECE, POSTURE, TERRAIN } from "../ids.ts";
import { amount, cite, listed, placeName } from "../../say.ts";

const ruleRef = "06 s2.4";

function assaultPolice(ruleset: Ruleset, state: GameState, loc: string): number {
  return isTerrain(ruleset, loc, TERRAIN.city) ? count(state, loc, PIECE.police) : 0;
}

/** Removals the Assault makes in a space. */
export function assaultRemovals(ruleset: Ruleset, state: GameState, loc: string, ignoreMountain = false): number {
  const cubes = count(state, loc, PIECE.troops) + assaultPolice(ruleset, state, loc);
  return ignoreMountain ? cubes : terrainRate(ruleset, loc, cubes);
}

/** Active Guerrillas, or Bases with no Guerrilla present. */
function targets(state: GameState, loc: string): number {
  const active = count(state, loc, PIECE.guerrilla, FACE.active);
  return active > 0 ? active : count(state, loc, PIECE.guerrilla) === 0 ? count(state, loc, PIECE.pkkBase) : 0;
}

/** "no Active Guerrillas, 2 Underground Guerrillas and 1 PKK Base". */
export function pkkPieces(state: GameState, loc: string): string {
  return listed([amount(count(state, loc, PIECE.guerrilla, FACE.active), PIECE.guerrilla, "Active"), amount(count(state, loc, PIECE.guerrilla, FACE.underground), PIECE.guerrilla, "Underground"), amount(count(state, loc, PIECE.pkkBase), PIECE.pkkBase)]);
}

export const assault: ActionHandler = {
  id: "state.assault",
  faction: FACTION.state,
  kind: "op",
  ruleRef,
  accompanies: [],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    for (const loc of part.locations) {
      if (space(ruleset, loc)?.kind !== "domestic" && !(options.sa === "state.cross-border" && options.saLocations.includes(loc) && ["kdp-zone", "puk-zone"].includes(loc))) out.push(at(loc, "assaultWhere", `The State cannot Assault in ${placeName(ruleset, loc)}. ${cite("3.2.4")}: Assault selects domestic spaces. KDP Zone and PUK Zone also need Cross-Border. Choose another space.`, ruleRef));
      else if (count(state, loc, PIECE.troops) === 0 && assaultRemovals(ruleset, state, loc) === 0) out.push(at(loc, "assaultTroops", `${placeName(ruleset, loc)} has no Troops${isTerrain(ruleset, loc, TERRAIN.city) ? " and no Police" : ""}. ${cite("3.2.4")}: Assault uses Troops to remove PKK pieces. In a City, Police count as Troops. Choose another space.`, ruleRef));
      else if (targets(state, loc) === 0) out.push(at(loc, "assaultTargets", `${placeName(ruleset, loc)} has ${pkkPieces(state, loc)}. ${cite("3.2.4")}: Assault removes Active Guerrillas first. It removes a PKK Base only when no Guerrilla is there. Activate Guerrillas first or choose another space.`, ruleRef));
    }
    return out;
  },
  cost: (ruleset, _state, part, options) => (options.free ? 0 : part.locations.length * param(ruleset, "assault.costPerSpace", "number")),
  execute(ctx, part, options) {
    for (const loc of part.locations) {
      if (!options.free) pay(ctx, FACTION.state, param(ctx.ruleset, "assault.costPerSpace", "number"), ruleRef, loc);
      ctx.participate(loc, PIECE.troops, count(ctx.state, loc, PIECE.troops), SINGLE_FACE);
      ctx.participate(loc, PIECE.police, assaultPolice(ctx.ruleset, ctx.state, loc), SINGLE_FACE);
      let left = options.sa === "state.cross-border" && options.saLocations.includes(loc) && postureOf(ctx.state, loc) === POSTURE.aligned ? count(ctx.state, loc, PIECE.troops) : assaultRemovals(ctx.ruleset, ctx.state, loc, options.constraints["ignoreMountain"] === true);
      const active = Math.min(left, count(ctx.state, loc, PIECE.guerrilla, FACE.active));
      if (active > 0) ctx.apply({ type: "removePieces", piece: PIECE.guerrilla, state: FACE.active, count: active, space: loc, to: "available", ruleRef, assumptionRef: null });
      left -= active;
      const bases = count(ctx.state, loc, PIECE.guerrilla) === 0 ? Math.min(left, count(ctx.state, loc, PIECE.pkkBase)) : 0;
      if (bases > 0) ctx.apply({ type: "removePieces", piece: PIECE.pkkBase, state: null, count: bases, space: loc, to: "available", ruleRef, assumptionRef: null });
      left -= bases;
      if (active + bases > 0 && options.sa === "state.cross-border" && options.saLocations.includes(loc) && (ctx.state.spaces[loc]?.markers[MARKER.disputedHarm]?.["default"] ?? 0) === 0) ctx.apply({type: "placeMarker", marker: MARKER.disputedHarm, space: loc, side: "default", ruleRef: "06 s3.2", assumptionRef: null});
      if (left > 0) ctx.log("EffectSkipped", { effect: "assault", space: loc, count: left, reason: "noTarget" }, ruleRef, "PA-08");
    }
  },
};
