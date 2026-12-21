// Extort (research 06 s5.2; PA-12 replaced): in any chosen qualifying locations, Activate one
// Guerrilla and gain 1 Resource each. Domestic: Pop 1+, an Underground Guerrilla, no Displacement.
// No PKK Control needed. External box: host Host or Tolerant and an Underground Guerrilla. Never Iran
// (doc 56 IR-12, DEC-105).
import { param } from "../../../core/params.ts";
import type { Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { activate, count, markers, space } from "../common.ts";
import { rallyGuerrillasOpen } from "../common-pkk.ts";
import { EUROPE_SPACE, FACE, FACTION, IRAN_BOX, MARKER, PIECE } from "../ids.ts";
import { cite, noUnderground, placeName, postureName } from "../../say.ts";

const ruleRef = "06 s5.2";

export const extort: ActionHandler = {
  id: "pkk.extort",
  faction: FACTION.pkk,
  kind: "sa",
  ruleRef,
  accompanies: "any",
  check(ruleset, state, part) {
    const out: Violation[] = [];
    for (const loc of part.locations) {
      const s = space(ruleset, loc);
      const name = placeName(ruleset, loc);
      const v = (code: string, message: string): void => { out.push(at(loc, code, message, ruleRef)); };
      if (count(state, loc, PIECE.guerrilla, FACE.underground) === 0) v("extortGuerrilla", `${noUnderground(ruleset, state, loc)} ${cite("4.3.2")}: Extort activates one Underground Guerrilla in each location. Choose another location.`);
      if (s?.kind === "domestic") {
        if (s.pop < param(ruleset, "extort.minPop", "number")) v("extortPop", `${name} has Pop ${String(s.pop)}. ${cite("4.3.2")}: a domestic space needs Pop ${String(param(ruleset, "extort.minPop", "number"))} or more. Choose another location.`);
        if (markers(state, loc, MARKER.displacement) > 0) v("extortDisplaced", `${name} has a Displacement marker. ${cite("4.3.2")}: the PKK cannot Extort in a space with that marker. Choose another location.`);
      } else if (loc === IRAN_BOX) {
        v("extortHost", `You selected ${name}. ${cite("4.3.2")}: Europe and Iran never qualify for Extort. Choose another location.`);
      } else if (!rallyGuerrillasOpen(state, loc)) {
        v("extortHost", loc === EUROPE_SPACE ? `You selected ${name}. ${cite("4.3.2")}: Europe and Iran never qualify for Extort. Choose another location.` : `The host posture in ${name} is ${postureName(state, loc)}. ${cite("4.3.2")}: an external box needs the posture Host or Tolerant. Choose another location.`);
      }
    }
    return out;
  },
  cost: () => 0,
  execute(ctx, part) {
    const track = ctx.ruleset.factions.find((f) => f.id === FACTION.pkk)?.resourcesTrack ?? null;
    for (const loc of part.locations) {
      activate(ctx, loc, 1, ruleRef, "PA-12");
      if (track !== null) ctx.apply({ type: "adjustTrack", track, delta: param(ctx.ruleset, "extort.gain", "number"), ruleRef, assumptionRef: "PA-12" });
    }
  },
};
