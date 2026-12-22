// Diplomacy and Host Pressure (06 s3.3, s5.4; PA-02, PA-03).
import type { Exec } from "../../../core/exec.ts";
import { param } from "../../../core/params.ts";
import { at, type ActionHandler } from "../action.ts";
import { activate, atLastStep, count, pay, trackEnd } from "../common.ts";
import { postureOf } from "../common-pkk.ts";
import { cite, placeName, postureName } from "../../say.ts";
import { FACTION, HOST_OF, IRAN_BOX, MARKER, PIECE, POSTURE, SYRIA_BOX, TRACK } from "../ids.ts";

/** Apply a posture shift and the consequences of entering Hostile or Aligned (07 s5.1). */
export function shiftHost(ctx: Exec, box: string, delta: number, ruleRef: string): void {
  const track = HOST_OF[box];
  if (track === undefined) throw new RangeError(`No host for ${box}`);
  const cap = box === SYRIA_BOX && delta > 0 && postureOf(ctx.state, box) === POSTURE.hostile;
  if (!cap) ctx.apply({type: "stepOrdinal", track, direction: delta > 0 ? "next" : "previous", steps: Math.abs(delta), ruleRef, assumptionRef: box === SYRIA_BOX ? "PA-02" : null});
  const posture = postureOf(ctx.state, box);
  if (posture !== POSTURE.hostile && posture !== POSTURE.aligned) return;
  activate(ctx, box, count(ctx.state, box, PIECE.guerrilla), ruleRef);
  if (box === SYRIA_BOX && (ctx.state.spaces[box]?.markers[MARKER.leadership]?.["present"] ?? 0) > 0) ctx.apply({type: "flipMarker", marker: MARKER.leadership, space: box, side: "abroad", ruleRef, assumptionRef: null});
}

export const diplomacy: ActionHandler = {
  id: "state.diplomacy", faction: FACTION.state, kind: "sa", ruleRef: "06 s3.3", accompanies: "any",
  check(r, s, p) {
    const target = p.locations[0] ?? "";
    // Doc 56 IR-13 (DEC-103): only Events move the Iran posture.
    const track = target === "europe" ? TRACK.europe : target === IRAN_BOX ? undefined : HOST_OF[target];
    if (p.locations.length !== 1 || track === undefined) return [at(null, "diplomacyTarget", `${p.locations.length === 1 ? `${placeName(r, target)} is not a Diplomacy target` : `You selected ${p.locations.length === 0 ? "no" : String(p.locations.length)} Diplomacy targets`}. ${cite("4.2.3")}: target one of Syria-Bekaa, KDP Zone, PUK Zone or Europe, never Iran. Select one target.`, "06 s3.3")];
    // Decision 18 (m-17): Diplomacy moves Europe down or a host toward its last step; at that end it can change nothing.
    const atEnd = target === "europe" ? Number(s.tracks[track]) <= trackEnd(r, track, "min") : atLastStep(r, s, track);
    return atEnd ? [at(target, "diplomacyNoEffect", `${target === "europe" ? `Europe is at ${String(s.tracks[track])}, its lowest value` : `The host posture in ${placeName(r, target)} is ${postureName(s, target)}, its last step`}. ${cite("4.1")}: a Special Activity cannot select a target that it cannot change. Choose another target.`, "06 s3.3")] : [];
  },
  cost: (r, _s, _p, o) => o.free ? 0 : param(r, "diplomacy.cost", "number"),
  execute(ctx, part, options) {
    const ruleRef = "06 s3.3";
    if (!options.free) pay(ctx, FACTION.state, param(ctx.ruleset, "diplomacy.cost", "number"), ruleRef);
    const target = part.locations[0] ?? "";
    const legitimacy = Number(ctx.state.tracks[TRACK.legitimacy]);
    const campaigns = param(ctx.ruleset, "campaign.order", "list");
    const campaign = campaigns.indexOf(ctx.state.turn.campaign ?? "");
    const high = param(ctx.ruleset, "diplomacy.highLeg", "number");
    const low = param(ctx.ruleset, "diplomacy.lowLeg", "number");
    const bonus = typeof options.constraints["bonus"] === "number" ? options.constraints["bonus"] : 0;
    const parts: { readonly n: number; readonly why: string }[] = [
      { n: legitimacy >= high ? 1 : 0, why: `Legitimacy is ${String(high)} or more` },
      { n: legitimacy <= low ? -1 : 0, why: `Legitimacy is ${String(low)} or less` },
      { n: target === SYRIA_BOX && campaign < campaigns.indexOf("C5") ? -1 : 0, why: "Syria before Campaign C5" },
      { n: target === "kdp-zone" && campaign >= campaigns.indexOf("C3") ? 1 : 0, why: "KDP from Campaign C3" },
      { n: bonus, why: "the card" },
    ].filter((p) => p.n !== 0);
    const modifier = parts.reduce((sum, p) => sum + p.n, 0);
    const raw = ctx.roll("Diplomacy", ruleRef);
    const result = raw + modifier;
    const needed = param(ctx.ruleset, target !== "europe" && postureOf(ctx.state, target) === POSTURE.hostile ? "diplomacy.alignedRoll" : "diplomacy.successRoll", "number");
    ctx.log("EffectApplied", {effect: "diplomacyRoll", raw, modifier, result, target, parts, needed}, ruleRef, "PA-03");
    if (result < needed) return;
    if (target === "europe") ctx.apply({type: "adjustTrack", track: TRACK.europe, delta: -1, ruleRef, assumptionRef: null});
    else shiftHost(ctx, target, 1, ruleRef);
  },
};

export const hostPressure: ActionHandler = {
  id: "pkk.host-pressure", faction: FACTION.pkk, kind: "sa", ruleRef: "06 s5.4", accompanies: ["pkk.rally", "pkk.march"],
  check(r, s, p) {
    const loc = p.locations[0] ?? "";
    // Doc 56 IR-14 (DEC-103): Iran is no Host Pressure target.
    const problem = p.locations.length !== 1 ? `You selected ${p.locations.length === 0 ? "no" : String(p.locations.length)} Host Pressure targets`
      : HOST_OF[loc] === undefined || loc === IRAN_BOX ? `${placeName(r, loc)} is not a Host Pressure target`
      : count(s, loc, PIECE.guerrilla) + count(s, loc, PIECE.pkkBase) === 0 ? `${placeName(r, loc)} has no PKK pieces` : null;
    if (problem !== null) return [at(loc === "" ? null : loc, "hostPressureTarget", `${problem}. ${cite("4.3.4")}: target one host box other than Iran that has a PKK piece. Select one target.`, "06 s5.4")];
    return loc === SYRIA_BOX && (s.spaces[loc]?.markers[MARKER.leadership]?.["present"] ?? 0) === 0 ? [at(loc, "leadershipAbroad", `The Leadership is not Present in ${placeName(r, loc)}. ${cite("4.3.4")}: Host Pressure on Syria needs the Leadership to be Present. Choose another target.`, "06 s5.4")] : [];
  },
  cost: (r, _s, _p, o) => o.free ? 0 : param(r, "hostPressure.cost", "number"),
  execute(ctx, part, options) {
    const ruleRef = "06 s5.4";
    if (!options.free) pay(ctx, FACTION.pkk, param(ctx.ruleset, "hostPressure.cost", "number"), ruleRef);
    const loc = part.locations[0] ?? "";
    const prefix = loc === "kdp-zone" ? "hostPressure.kdp" : "hostPressure.other";
    const success = param(ctx.ruleset, `${prefix}Success`, "number");
    const backfire = param(ctx.ruleset, `${prefix}Backfire`, "number");
    const roll = ctx.roll("Host Pressure", ruleRef, () => ({ target: loc, success, backfire }));
    if (roll >= success) shiftHost(ctx, loc, -1, ruleRef);
    else if (roll <= backfire) shiftHost(ctx, loc, 1, ruleRef);
  },
};
