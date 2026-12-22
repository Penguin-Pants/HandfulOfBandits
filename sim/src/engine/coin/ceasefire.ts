// Ceasefire declaration, restrictions and breach (research 07 s7.1, s7.2; 05 s4 item 6; approved
// text docs/prototype/30, DEC-66). A forbidden action stays legal: validation warns, and execution
// applies the breach before the action. The Restraint Broken marker goes in the action's first
// location; Legitimacy step 7 and Reset read it from any space.
import type { Exec } from "../core/exec.ts";
import { param } from "../core/params.ts";
import type { CommandHandler, Effect, FactionId, GameState, Ruleset, Violation } from "../core/types.ts";
import type { ActionPart } from "./ops/action.ts";
import { adjustEurope, space } from "./ops/common.ts";
import { BINGOL_TUNCELI, FACTION, LEGACY_BINGOL_MUS, TRACK } from "./ops/ids.ts";
import { activeFaction, BOX, firstChoice, legalBoxes, placeCylinder, sequenceViolations } from "./sequence/ct.ts";
import { availableFrom, SWITCH } from "./switches.ts";
import { boxName, cite, listed } from "./say.ts";

const ruleRef = "07 s7.2";
/** The `ruleRef` of every restraint effect. The no-effect rule skips them (DEC-95). */
export const RESTRAINT_RULE_REF = ruleRef;
export const CEASEFIRE = "ceasefire";
const MARKER_RB = "restraintBroken";
const DECLARED_PKK = ["pkk.attack", "pkk.ambush", "pkk.strike-collaborators"];
const STATE_LIMITED = ["state.assault", "state.village-clearance", "state.cross-border", "state.covert-action"];

/** One action of a command: its ID and part. */
export interface ActionUse { readonly id: string; readonly part: ActionPart }

/** What the actions do to the ceasefire now: nothing, place the State marker only, or breach. */
export function restraintEffect(ruleset: Ruleset, state: GameState, faction: FactionId, uses: readonly ActionUse[]): "none" | "marker" | "breach" {
  const status = String(state.tracks[CEASEFIRE]);
  if (status === "none" || state.tracks[CEASEFIRE] === undefined) return "none";
  const restraint = status === "reciprocalRestraint";
  const forbidden = (u: ActionUse): boolean => {
    if (faction === FACTION.pkk) {
      if (DECLARED_PKK.includes(u.id)) return true;
      if (!restraint) return false;
      return u.id === "pkk.coerce" || (u.id === "pkk.rally" && u.part.locations.some((l) => space(ruleset, l)?.kind === "domestic" && u.part.perLocation[l]?.["option"] === "base"));
    }
    return STATE_LIMITED.includes(u.id);
  };
  if (!uses.some(forbidden)) return "none";
  return faction === FACTION.state && !restraint ? "marker" : "breach";
}

/** The approved warning for a ceasefire effect (docs/prototype/30 s2.2), after its rule number. */
function warning(faction: FactionId, effect: "none" | "marker" | "breach"): Violation[] {
  const text = effect === "none" ? null
    : faction === FACTION.pkk ? "This breaks the ceasefire: PKK Restraint Broken, Ceasefire to None, Europe -1."
    : effect === "marker" ? "This places the State Restraint Broken marker. The State can no longer accept this ceasefire."
    : "This breaks the ceasefire: State Restraint Broken, Ceasefire to None, Legitimacy -2.";
  return text === null ? [] : [{ code: "ceasefireBreach", message: `${cite("8.6")}: ${text}`, ruleRef, location: null }];
}

/** Breach warnings for validation (05 s4 item 6). */
export function restraintWarnings(ruleset: Ruleset, state: GameState, faction: FactionId, uses: readonly ActionUse[]): Violation[] {
  return warning(faction, restraintEffect(ruleset, state, faction, uses));
}

/** Breach warnings from a dry run's effects, for commands such as Events with free actions. */
export function restraintWarningsOf(effects: readonly Effect[]): Violation[] {
  const placed = effects.find((e) => e.type === "placeMarker" && e.marker === MARKER_RB && e.ruleRef === ruleRef);
  if (placed?.type !== "placeMarker") return [];
  const broke = effects.some((e) => e.type === "setTrack" && e.track === CEASEFIRE && e.value === "none" && e.ruleRef === ruleRef);
  return warning(placed.side, broke ? "breach" : "marker");
}

/** Place a faction's Restraint Broken marker unless it is already on the map (one per faction). */
function placeRestraintBroken(ctx: Exec, faction: FactionId, location: string, ref: string): void {
  if (ctx.ruleset.spaces.some((s) => (ctx.state.spaces[s.id]?.markers[MARKER_RB]?.[faction] ?? 0) > 0)) return;
  ctx.apply({ type: "placeMarker", marker: MARKER_RB, space: location, side: faction, ruleRef: ref, assumptionRef: null });
}

/** Set the ceasefire to None (breach, PKK end, leaving restraint). */
export function endCeasefire(ctx: Exec, ref: string): void {
  ctx.apply({ type: "setTrack", track: CEASEFIRE, value: "none", ifEquals: null, ruleRef: ref, assumptionRef: null });
  if (ctx.state.flags["ceasefireDeclaredByPkk"] === true) ctx.apply({ type: "setFlag", flag: "ceasefireDeclaredByPkk", value: false, ruleRef: ref, assumptionRef: null });
}

/** Apply the ceasefire result of a faction's actions, before they execute (07 s7.2). */
export function applyRestraint(ctx: Exec, faction: FactionId, uses: readonly ActionUse[]): void {
  const effect = restraintEffect(ctx.ruleset, ctx.state, faction, uses);
  if (effect === "none") return;
  const location = uses.find((u) => u.part.locations.length > 0)?.part.locations[0] ?? ctx.ruleset.spaces[0]?.id ?? "";
  placeRestraintBroken(ctx, faction, location, ruleRef);
  if (effect === "marker") return;
  endCeasefire(ctx, ruleRef);
  if (faction === FACTION.pkk) adjustEurope(ctx, -param(ctx.ruleset, "ceasefire.pkkBreachEurope", "number"), ruleRef);
  else ctx.apply({ type: "adjustTrack", track: TRACK.legitimacy, delta: -param(ctx.ruleset, "ceasefire.stateBreachLegitimacy", "number"), ruleRef, assumptionRef: null });
}

/** DeclareCeasefire (07 s7.1): the PKK's card action in the Limited Op box, from C3. */
export const declareCeasefireHandler: CommandHandler = {
  ruleRef: "07 s7.1",
  check(ruleset, state, command) {
    const v = (code: string, message: string): Violation[] => [{ code, message, ruleRef: "07 s7.1", location: null }];
    if (command["faction"] !== FACTION.pkk) return [...v("ceasefireFaction", `The State cannot declare a ceasefire. ${cite("8.6")}: only the PKK declares one. The State may accept it in the Legal Politics step. Choose another action.`), ...sequenceViolations(ruleset, state, command["faction"], BOX.limitedOp)];
    const active = activeFaction(state);
    if (active === FACTION.pkk && !legalBoxes(ruleset, state, active).includes(BOX.limitedOp)) return v("ceasefireBox", `${firstChoice(state)}The Limited Op box is not open to the PKK. ${cite("8.6")}: Declare Ceasefire uses that box. Choose ${listed(legalBoxes(ruleset, state, active).map(boxName), "or")}.`);
    const seq = sequenceViolations(ruleset, state, command["faction"], BOX.limitedOp);
    if (seq.length > 0) return seq;
    if (state.flags[SWITCH.declareCeasefire] !== true) return v("ceasefireCampaign", `The Campaign is ${state.turn.campaign ?? "not set"}. ${cite("8.6")}: Declare Ceasefire is ${availableFrom(ruleset, SWITCH.declareCeasefire)}. Choose another action.`);
    if (state.tracks[CEASEFIRE] !== "none") return v("ceasefireActive", `Ceasefire is at ${state.tracks[CEASEFIRE] === "declared" ? "Declared" : "Reciprocal Restraint"}. ${cite("8.6")}: the PKK may declare one only when Ceasefire is at None. Choose another action.`);
    return [];
  },
  execute(ctx) {
    const placed = placeCylinder(ctx.state, FACTION.pkk, BOX.limitedOp);
    ctx.write(() => placed.state);
    ctx.log(placed.entry.kind, { ...placed.entry.data, action: "declareCeasefire" }, placed.entry.ruleRef);
    declareCeasefire(ctx);
  },
};

/**
 * A PKK declaration (07 s7.1): Ceasefire to Declared and Europe +1. The command and the card
 * procedure `ceasefire.declare` share it. With a ceasefire in force it does nothing (DEC-69 point 5).
 */
export function declareCeasefire(ctx: Exec): void {
  const ref = "07 s7.1";
  if (ctx.state.tracks[CEASEFIRE] !== "none") {
    ctx.log("EffectSkipped", { effect: "procedure", procedure: "ceasefire.declare", reason: "ceasefireActive" }, ref);
    return;
  }
  ctx.apply({ type: "setTrack", track: CEASEFIRE, value: "declared", ifEquals: null, ruleRef: ref, assumptionRef: null });
  ctx.apply({ type: "setFlag", flag: "ceasefireDeclaredByPkk", value: true, ruleRef: ref, assumptionRef: null });
  adjustEurope(ctx, param(ctx.ruleset, "ceasefire.declareEurope", "number"), ref);
}

/**
 * Card procedures (DK-058, DK-059). Their rule ref is 04 s3.5, not 07 s7.2, so a card that ends the
 * ceasefire does not read as a breach warning (`restraintWarningsOf`).
 */
export const CARD_REF = "04 s3.5";

/** DK-059 space: Bingöl-Tunceli, or Bingöl-Muş in a stored package from before DD-22. */
export function restraintSpace(ruleset: Exec["ruleset"]): string {
  return ruleset.spaces.some((s) => s.id === BINGOL_TUNCELI) ? BINGOL_TUNCELI : LEGACY_BINGOL_MUS;
}

/** Place the PKK Restraint Broken marker in Bingöl-Tunceli unless one is on the map (DK-059, DEC-69 point 7). */
export function pkkRestraintBroken(ctx: Exec): void {
  placeRestraintBroken(ctx, FACTION.pkk, restraintSpace(ctx.ruleset), CARD_REF);
}
