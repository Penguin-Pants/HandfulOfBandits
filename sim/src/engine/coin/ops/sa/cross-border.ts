// Cross-Border access and lift (06 s3.2). Troops remain until Redeploy.
import { param } from "../../../core/params.ts";
import type { GameState, Ruleset } from "../../../core/types.ts";
import { at, type ActionHandler } from "../action.ts";
import { count, pay } from "../common.ts";
import { postureOf } from "../common-pkk.ts";
import { FACTION, FLAG_VACUUM, LEGACY_CROSS_BORDER_ORIGINS, PIECE, POSTURE } from "../ids.ts";
import { asMoves } from "../plan.ts";
import { SWITCH } from "../../switches.ts";
import { amount, APP_FAULT, cite, listed, placeName, postureName } from "../../say.ts";

/** Normal access, including the post-Vacuum Tolerant exception. */
export function crossBorderOpen(r: Ruleset, s: GameState, box: string): boolean {
  const open = (host: string): boolean => {
    const p = postureOf(s, host);
    return p === POSTURE.restricted || p === POSTURE.hostile || p === POSTURE.aligned || (p === POSTURE.tolerant && s.flags[FLAG_VACUUM] === true);
  };
  return box === "kdp-zone" ? open(box) : box === "puk-zone" && open(box) && open("kdp-zone");
}

/** The Turkish spaces on the Iraqi border. A stored package from before DD-22 has no parameter and uses Hakkari and Botan. */
export function crossBorderOrigins(r: Ruleset): readonly string[] {
  return Object.hasOwn(r.parameters, "crossBorder.origins") ? param(r, "crossBorder.origins", "list").map(String) : LEGACY_CROSS_BORDER_ORIGINS;
}

export const crossBorder: ActionHandler = {
  id: "state.cross-border", faction: FACTION.state, kind: "sa", ruleRef: "06 s3.2", accompanies: ["state.sweep", "state.assault"], timing: "before",
  check(r, s, p, o) {
    const box = p.locations[0] ?? "";
    const fail = (code: string, message: string) => [at(box === "" ? null : box, code, message, "06 s3.2")];
    const zone = placeName(r, box);
    if (p.locations.length !== 1 || !["kdp-zone", "puk-zone"].includes(box) || !o.opLocations.includes(box)) return fail("crossBorderTarget", `${p.locations.length !== 1 ? `You selected ${p.locations.length === 0 ? "no" : String(p.locations.length)} Cross-Border zones` : ["kdp-zone", "puk-zone"].includes(box) ? `${zone} is not a location of the Operation` : `${zone} is not a Cross-Border zone`}. ${cite("4.2.2")}: choose KDP Zone or PUK Zone, and select the same zone for the Sweep or Assault. Correct the zone.`);
    const moves = asMoves(p.perLocation[box]?.["moves"]);
    const origins = crossBorderOrigins(r);
    if (moves === null || moves.some(m => m.to !== null || m.face !== null)) return fail("crossBorderMoves", `The app sent an incomplete Troop move into ${zone}. ${APP_FAULT}`);
    const wrong = moves.find(m => !origins.includes(m.from));
    if (wrong !== undefined) return fail("crossBorderMoves", `The plan moves Troops from ${placeName(r, wrong.from)} into ${zone}. ${cite("4.2.2")}: Cross-Border moves Troops only from ${listed(origins.map(id => placeName(r, id)), "or")}. Choose one of those origins.`);
    const moved = moves.reduce((n, m) => n + m.count, 0);
    // Card constraint `maxLift` (DK-071) replaces the normal lift limit.
    const maxLift = typeof o.constraints["maxLift"] === "number" ? o.constraints["maxLift"] : param(r, "crossBorder.maxTroops", "number");
    if (moved > maxLift) return fail("crossBorderTroops", `The plan moves ${amount(moved, PIECE.troops)} into ${zone}. ${typeof o.constraints["maxLift"] === "number" ? `${cite("5.1")}: this card permits` : `${cite("4.2.2")}: Cross-Border moves`} up to ${String(maxLift)}. Move fewer Troops.`);
    if (o.constraints["noLift"] === true && moved > 0) return fail("crossBorderNoLift", `This Assault moves ${amount(moved, PIECE.troops)} into ${zone}. ${cite("5.1")}: this card moves Troops across the border once, with its Sweep. Remove the move.`);
    for (const origin of origins) {
      const leaving = moves.filter(m => m.from === origin).reduce((n, m) => n + m.count, 0);
      if (leaving > count(s, origin, PIECE.troops)) return fail("crossBorderSupply", `The plan moves ${amount(leaving, PIECE.troops)} out of ${placeName(r, origin)}, which has ${String(count(s, origin, PIECE.troops))}. ${cite("3.1")}: use only pieces that are there, and move each piece once. Move fewer Troops.`);
    }
    const force = count(s, box, PIECE.troops) + moved;
    if (typeof o.constraints["maxTroops"] === "number" && force > o.constraints["maxTroops"]) return fail("crossBorderTroops", `The plan puts ${amount(force, PIECE.troops)} in ${zone}. ${cite("5.1")}: this card permits at most ${String(o.constraints["maxTroops"])} there. Move fewer Troops.`);
    if (crossBorderOpen(r, s, box)) return [];
    const hot = box === "kdp-zone" && s.flags[SWITCH.hotPursuit] === true && r.scenarios[s.meta.scenarioId]?.options["hotPursuit"] !== "deny";
    const hotLimit = param(r, "crossBorder.hotPursuitTroops", "number");
    if (hot && force <= hotLimit) return [];
    if (hot) return fail("crossBorderAccess", `The plan puts ${amount(force, PIECE.troops)} in ${zone}. ${cite("4.2.2")}: while the posture is ${postureName(s, box)}, early hot pursuit permits at most ${String(hotLimit)} there. Move fewer Troops.`);
    return fail("crossBorderAccess", `The host posture is ${postureName(s, "kdp-zone")} in KDP Zone${box === "puk-zone" ? ` and ${postureName(s, box)} in PUK Zone` : ""}. ${cite("4.2.2")}: KDP Zone needs Restricted, Hostile or Aligned. PUK Zone needs both zones to qualify. After Northern Iraq Vacuum, Tolerant also qualifies. Choose another Special Activity.`);
  },
  cost: (r, s, p, o) => o.free || postureOf(s, p.locations[0] ?? "") === POSTURE.aligned ? 0 : param(r, "crossBorder.cost", "number"),
  execute(ctx, p, o) {
    const box = p.locations[0] ?? "";
    pay(ctx, FACTION.state, crossBorder.cost(ctx.ruleset, ctx.state, p, o), "06 s3.2", box);
    for (const move of asMoves(p.perLocation[box]?.["moves"]) ?? []) ctx.apply({type: "movePieces", piece: PIECE.troops, state: null, toState: null, count: move.count, from: move.from, to: box, ruleRef: "06 s3.2", assumptionRef: null});
  },
};
