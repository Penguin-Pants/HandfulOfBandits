// Redeploy (research 05 s6.7). Both factions use the Control and piece inventory before Redeploy.
import type { Effect, GameState, JsonObject, Ruleset, Violation } from "../../core/types.ts";
import { param } from "../../core/params.ts";
import { control } from "../derive.ts";
import { adjacent, count, hasTag, pay, resources, space } from "../ops/common.ts";
import { TAG } from "../ops/ids.ts";
import { entryToBox, guerrillaStacking } from "../ops/common-pkk.ts";
import { asMoves } from "../ops/plan.ts";
import type { PropagandaPhase } from "./phase.ts";
import { violation } from "./phase.ts";
import { amount, APP_FAULT, cannotPayMessage, cite, placeName, postureName, things } from "../say.ts";
const ruleRef = "05 s6.7";
const pieces = ["troops", "police", "guerrilla"];

/** Why `piece` may not redeploy from `from` to `to` (rules 6.8), with the pieces and posture that decide it. */
function wrongDestination(ruleset: Ruleset, state: GameState, piece: string, from: string, to: string, near: boolean, closed: boolean): string {
  const dest = placeName(ruleset, to);
  if (piece === "troops") return `Troops cannot redeploy to ${dest}. ${cite("6.8")}: Troops move to a domestic City or a domestic space with a State Base. Choose another destination.`;
  if (piece === "police") return `Police cannot redeploy to ${dest}, because the State did not Control it before Redeploy. ${cite("6.8")}: Police move only to spaces that the State Controlled then. Choose another destination.`;
  const problem = count(state, to, "pkkBase") === 0 ? "it has no PKK Base" : !near ? `it is not adjacent to ${placeName(ruleset, from)}` : closed ? `its host posture is ${postureName(state, to)}` : "it is not permitted";
  return `Guerrillas cannot redeploy to ${dest}, because ${problem}. ${cite("6.8")}: Guerrillas move to an adjacent PKK Base, never into a Hostile or Aligned box. From Western Cities, any domestic PKK Base qualifies. Choose another destination.`;
}

function plan(ruleset: Ruleset, state: GameState, choice: JsonObject | null): {effects: Effect[]; violations: Violation[]; cost: number} {
  const effects: Effect[] = [];
  const violations: Violation[] = [];
  const fail = (code: string, message: string): void => { violations.push(violation(code, message, ruleRef)); };
  if (Object.keys(choice ?? {}).some(k => !pieces.includes(k))) fail("badRedeploy", `The plan redeploys a type of piece that cannot move. ${cite("6.8")}: only Troops, Police and Guerrillas redeploy. Bases and Guards never move. Remove that route.`);
  const before = control(ruleset, state);
  const remaining = new Map<string, number>();
  const departures = new Map<string, number>();
  const restricted = new Set<string>();
  // Doc 56 IR-16: every route is read on the starting board and movePieces clips silently, so
  // Guerrillas arriving at each destination are reserved over the whole plan.
  const arriving = new Map<string, number>();
  for (const piece of pieces) {
    const list = asMoves(choice?.[piece]);
    if (list === null) { fail("badRedeploy", `A route for ${things(piece)} has no origin, no destination or no whole number of 1 or more. ${cite("6.8")}: each move takes pieces from one location to another. Complete or remove the route.`); continue; }
    for (const m of list) {
      const dest = m.to === null ? undefined : space(ruleset, m.to);
      if (dest === undefined || space(ruleset, m.from) === undefined || m.from === m.to || (m.face !== null && (piece !== "guerrilla" || !["active", "underground"].includes(m.face)))) {
        fail("badRedeploy", m.from === m.to ? `A route for ${things(piece)} starts and ends in ${placeName(ruleset, m.from)}. ${cite("6.8")}: a redeployed piece moves to another location. Change or remove the route.` : `The app sent an incomplete route. ${APP_FAULT}`); continue;
      }
      const to = dest.id;
      const entry = entryToBox(ruleset, state, to);
      const near = adjacent(ruleset, m.from, to) || (hasTag(ruleset, m.from, TAG.noLandLinks) && dest.kind === "domestic");
      const allowed = piece === "troops" ? dest.kind === "domestic" && (dest.terrain === "city" || count(state, to, "stateBase") > 0)
        : piece === "police" ? before[to] === "state"
        // Decision 22 (m-24): Guerrillas leave Western Cities (no land links) for any domestic space with a PKK Base.
        : near && count(state, to, "pkkBase") > 0 && entry !== "closed";
      if (!allowed) fail("redeployWhere", wrongDestination(ruleset, state, piece, m.from, to, near, entry === "closed"));
      if (piece === "guerrilla" && entry === "restricted") restricted.add(to);
      let left = m.count;
      const faces = piece === "guerrilla" ? m.face === null ? ["underground", "active"] : [m.face] : ["default"];
      for (const face of faces) {
        const key = `${m.from}|${piece}|${face}`;
        const have = remaining.get(key) ?? count(state, m.from, piece, face);
        const n = Math.min(left, have);
        remaining.set(key, have - n);
        left -= n;
        if (n > 0) effects.push({type: "movePieces", piece, from: m.from, to, count: n, state: face, toState: piece === "guerrilla" && entry === "restricted" ? "active" : null, ruleRef, assumptionRef: null});
      }
      if (left > 0) fail("redeploySupply", `The plan moves more ${things(piece)} out of ${placeName(ruleset, m.from)} than are there (${String(count(state, m.from, piece, m.face ?? undefined))}). ${cite("6.8")}: a piece moves one time at most, and arrivals cannot leave again. Move fewer pieces.`);
      if (piece === "guerrilla" && allowed) arriving.set(to, (arriving.get(to) ?? 0) + m.count - left);
      if (piece === "troops") departures.set(m.from, (departures.get(m.from) ?? 0) + m.count);
    }
  }
  for (const [to, n] of arriving) {
    const stacking = guerrillaStacking(ruleset, state, to, n);
    if (stacking !== null) fail("stackingLimit", stacking);
  }
  for (const box of ["kdp-zone", "puk-zone"]) {
    const staying = count(state, box, "troops") - (departures.get(box) ?? 0);
    if (staying > 0) fail("redeployRequired", `The plan leaves ${amount(staying, "troops")} in ${placeName(ruleset, box)}. ${cite("6.8")}: all Troops in KDP Zone and PUK Zone must leave. Move them to a domestic City or a domestic space with a State Base.`);
  }
  const cost = restricted.size === 0 ? 0 : restricted.size * param(ruleset, "march.restrictedExtraCost", "number");
  if (cost > resources(ruleset, state, "pkk")) fail("cannotPay", cannotPayMessage("pkk", "Entry into Restricted host boxes", cost, resources(ruleset, state, "pkk"), "Remove a route into a Restricted box."));
  return {effects, violations, cost};
}
export const redeployPhase: PropagandaPhase = {
  id: "redeploy", ruleRef,
  check: (ruleset, state, choice) => plan(ruleset, state, choice).violations,
  run(ctx, choice) {
    const resolved = plan(ctx.ruleset, ctx.state, choice);
    ctx.review("redeploy", () => { pay(ctx, "pkk", resolved.cost, ruleRef); }, { faction: "pkk" });
    // 05 s6.7: the plan is fixed from the same starting board, then State routes resolve first.
    const firstPkk = resolved.effects.findIndex(e => e.type === "movePieces" && e.piece === "guerrilla");
    const boundary = firstPkk < 0 ? resolved.effects.length : firstPkk;
    ctx.review("redeploy", () => { ctx.apply(...resolved.effects.slice(0, boundary)); }, { faction: "state" });
    ctx.review("redeploy", () => { ctx.apply(...resolved.effects.slice(boundary)); }, { faction: "pkk" });
  },
};
