import { modifierLimit } from "../../../core/modifiers.ts";
import { MOD } from "../../modifiers.ts";
// Ambush (06 s5.1; PA-06) guarantees one removal before the normal Attack.
// The Attack handler resolves it (attack.ts).
// Ambush is checked before the Attack, so it uses timing `before` (DEC-16).
import { param } from "../../../core/params.ts";
import type { Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { count } from "../common.ts";
import { ambushGuerrilla } from "../common-pkk.ts";
import { FACE, FACTION, PIECE } from "../ids.ts";
import { cite, placeName } from "../../say.ts";

const ruleRef = "06 s5.1";

export const ambush: ActionHandler = {
  id: "pkk.ambush",
  faction: FACTION.pkk,
  kind: "sa",
  ruleRef,
  accompanies: ["pkk.attack"],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    const max = modifierLimit(state, MOD.ambush, "maxSpaces", param(ruleset, "ambush.maxSpaces", "number"));
    if (part.locations.length > max) out.push(at(null, "ambushSpaces", `You selected ${String(part.locations.length)} Ambush spaces. ${cite("4.3.1")}: Ambush selects at most ${String(max)} Attack spaces now. Remove a space.`, ruleRef));
    for (const loc of part.locations) {
      if (!options.opLocations.includes(loc)) out.push(at(loc, "ambushNotAttack", `${placeName(ruleset, loc)} is not a space of this Attack. ${cite("4.3.1")}: Ambush uses only spaces that the Attack selects. Add the space to the Attack or remove it from the Ambush.`, ruleRef));
      if (count(state, loc, PIECE.guerrilla, FACE.underground) === 0) out.push(ambushGuerrilla(ruleset, state, loc));
    }
    return out;
  },
  cost: () => 0,
  execute: () => undefined,
};
