// Covert Action (research 06 s3.5; approved text docs/prototype/28). With Garrison or Sweep, from
// C3, at Legitimacy 4 or more: in one space with State Control, Police, an Underground Guerrilla
// and no Office, remove 1 Underground Guerrilla without Activation and place 1 face-down Covert
// marker. The space need not be an Op space (06 s1 item 3). Reveal and check penalty:
// `revealCovert` (propaganda/legitimacy.ts) and `checkStandings` (victory.ts).
import { param } from "../../../core/params.ts";
import { SINGLE_FACE } from "../../../core/state.ts";
import type { Violation } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { controlOf, count, markers } from "../common.ts";
import { FACE, FACTION, MARKER, PIECE, TRACK } from "../ids.ts";
import { availableFrom, SWITCH } from "../../switches.ts";
import { cite, era, lacks, noControl, placeName } from "../../say.ts";

const ruleRef = "06 s3.5";

export const covertAction: ActionHandler = {
  id: "state.covert-action",
  faction: FACTION.state,
  kind: "sa",
  ruleRef,
  accompanies: ["state.garrison", "state.sweep"],
  check(ruleset, state, part) {
    const out: Violation[] = [];
    if (state.flags[SWITCH.covertAction] !== true) out.push(at(null, "covertCampaign", `${era(state)} ${cite("4.2.5")}: Covert Action is ${availableFrom(ruleset, SWITCH.covertAction)}. Choose another Special Activity.`, ruleRef));
    const legitimacy = Number(state.tracks[TRACK.legitimacy]);
    const need = param(ruleset, "covert.minLegitimacy", "number");
    if (legitimacy < need) out.push(at(null, "covertLegitimacy", `Legitimacy is ${String(legitimacy)}. ${cite("4.2.5")}: Covert Action needs Legitimacy ${String(need)} or more. Choose another Special Activity.`, ruleRef));
    if ((state.markerPools[MARKER.covert] ?? 0) === 0) out.push(at(null, "covertSupply", `All Covert markers are on the map. ${cite("4.2.5")}: Covert Action needs an available Covert marker. Choose another Special Activity.`, ruleRef));
    if (part.locations.length !== 1) return [...out, at(null, "covertSpaces", `You selected ${part.locations.length === 0 ? "no" : String(part.locations.length)} Covert Action spaces. ${cite("4.2.5")}: Covert Action uses one space. Select one space.`, ruleRef)];
    const loc = part.locations[0] ?? "";
    const noState = controlOf(ruleset, state, loc) !== FACTION.state;
    const noPolice = count(state, loc, PIECE.police) === 0;
    const noTarget = count(state, loc, PIECE.guerrilla, FACE.underground) === 0;
    if (noState || noPolice || noTarget) return [...out, at(loc, "covertWhere", `${lacks(ruleset, loc, [noState && noControl(ruleset, state, loc, FACTION.state), noPolice && "no Police", noTarget && "no Underground Guerrillas"])} ${cite("4.2.5")}: the space needs State Control, at least 1 Police and at least 1 Underground Guerrilla. Choose another space.`, ruleRef)];
    if (markers(state, loc, MARKER.office) > 0) return [...out, at(loc, "covertOffice", `${placeName(ruleset, loc)} has an Office. ${cite("4.2.5")}: the space must have no Office. Choose another space.`, ruleRef)];
    return out;
  },
  cost: () => 0,
  execute(ctx, part) {
    const loc = part.locations[0] ?? "";
    ctx.apply({ type: "removePieces", piece: PIECE.guerrilla, state: FACE.underground, count: 1, space: loc, to: "available", ruleRef, assumptionRef: null });
    ctx.apply({ type: "placeMarker", marker: MARKER.covert, space: loc, side: SINGLE_FACE, ruleRef, assumptionRef: null });
  },
};
