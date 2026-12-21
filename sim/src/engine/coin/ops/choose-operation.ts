// ChooseOperation (research 05 s2.2 step 3, s3.1; 06 s1): an Op, optionally with one SA, in a box.
import { createExec, PreviewStop, type Exec } from "../../core/exec.ts";
import type { AnyCommand, CommandHandler, GameState, JsonObject, Ruleset, SubAction, Violation } from "../../core/types.ts";
import { BOX, placeCylinder, sequenceViolations } from "../sequence/ct.ts";
import { at, type ActionHandler, type ActionOptions, type ActionPart } from "./action.ts";
import { resources } from "./common.ts";
import { HARMFUL_ACTIONS, PIECE } from "./ids.ts";
import { inactiveLocations, NO_EFFECT, noEffectMessage, rolled } from "./no-effect.ts";
import { applyRestraint, restraintWarnings, type ActionUse } from "../ceasefire.ts";
import { asList, asObject, asString } from "./plan.ts";
import { flagHarmful, notePassOnly } from "../stop-rules.ts";
import { actionHandlers } from "./registry.ts";
import { rallyPlacement } from "./pkk/rally.ts";
import { takeSources } from "./take.ts";
import { actionName, APP_FAULT, boxName, cannotPayMessage, cite, factionName, listed, placeName, ruleOf, withoutAdvice } from "../say.ts";

/** Validation view for the unexecuted Op. The real cylinder stays placed. */
export function operationState(state: GameState): GameState {
  if (state.pending?.resume?.kind !== "operation") return state;
  return { ...state, pending: null, turn: {...state.turn, phase: "card"}, initiative: {...state.initiative, actedThisCard: state.initiative.actedThisCard.filter(f => f !== state.pending?.faction)} };
}

const ruleRef = "06 s1";
const OP_BOXES: readonly string[] = [BOX.limitedOp, BOX.opOnly, BOX.opSa];

interface ParsedPlan {
  readonly op: ActionHandler;
  readonly part: ActionPart;
  readonly sa: { readonly handler: ActionHandler; readonly part: ActionPart; readonly timing: "before" | "after" } | null;
  readonly options: ActionOptions;
  readonly saOptions: ActionOptions | null;
}

/** An Op or SA part of a raw plan, or null when it is not well formed. */
export function readPart(value: JsonObject): ActionPart | null {
  const locations = asList(value["locations"]);
  const perLocation = value["perLocation"] === undefined ? {} : asObject(value["perLocation"]);
  if (!locations.every((l) => typeof l === "string") || perLocation === null) return null;
  if (!Object.values(perLocation).every((v) => asObject(v) !== null)) return null;
  return { locations: locations.filter((l) => typeof l === "string"), perLocation: perLocation as Readonly<Record<string, JsonObject>> };
}

/** The sub-actions of a raw plan, or null when they are not well formed. */
export function readSubActions(value: unknown): SubAction[] | null {
  const list = asList(value);
  const out: SubAction[] = [];
  for (const item of list) {
    const o = asObject(item);
    const action = asString(o?.["action"]);
    const space = asString(o?.["space"]);
    const params = o?.["params"] === undefined ? {} : asObject(o["params"]);
    if (action === null || space === null || params === null) return null;
    out.push({ action, space, params });
  }
  return out;
}

/** "Rally, March, Attack or Coerce": the Operations or Special Activities of a faction. */
function choices(faction: string, kind: "op" | "sa"): string {
  return listed(Object.values(actionHandlers).filter((h) => h.faction === faction && h.kind === kind).map((h) => actionName(h.id)), "or");
}

/** Refusal of a location list with a repeat. */
function repeated(ruleset: Ruleset, locations: readonly string[], action: string): string {
  const twice = locations.find((loc, i) => locations.indexOf(loc) !== i) ?? "";
  return `The ${actionName(action)} plan has ${placeName(ruleset, twice)} two times. ${cite("3.1")}: an action selects each location once. Remove one of them.`;
}

/** State after `run`, stopped before its first die roll (05 s4 preview rule). */
function simulate(ruleset: Ruleset, state: GameState, run: (ctx: Exec) => void): GameState {
  const ctx = createExec(ruleset, state, true);
  try {
    run(ctx);
  } catch (e) {
    if (!(e instanceof PreviewStop)) throw e;
  }
  return ctx.state;
}

/**
 * Parse and check a ChooseOperation command. Returns violations, or the plan when it is legal.
 * `skipCost`: no Resources check, for the Rally legal options probe (plan 48 Phase 2 step 5, D6).
 */
function parse(ruleset: Ruleset, state: GameState, command: AnyCommand, onCheckedOp?: (state: GameState, part: ActionPart, options: ActionOptions) => void, skipCost = false): { violations: Violation[]; plan: ParsedPlan | null } {
  const fail = (code: string, message: string): { violations: Violation[]; plan: null } => ({ violations: [at(null, code, message, ruleRef)], plan: null });
  const faction = String(command["faction"]);
  const box = String(command["box"]);
  if (!OP_BOXES.includes(box)) return fail("notAnOpBox", `An Operation cannot use the ${boxName(box)} box. ${cite("2.3")}: Operations use ${listed(OP_BOXES.map(boxName), "or")}. Choose one of those boxes.`);
  const resume = state.pending?.resume;
  const waiting = state.pending;
  state = operationState(state);
  if (resume !== undefined) {
    const raw = asObject(command["plan"]);
    if (command["faction"] !== waiting?.faction || box !== resume.box || raw?.["op"] !== resume.op || (raw["sa"] !== null && raw["sa"] !== undefined)) return fail("resumeOperation", `The saved ${actionName(resume.op)} still needs new locations. ${cite("4.3.4")}: when Host Pressure makes the planned locations illegal, choose new ones for the same Operation. No second Special Activity is permitted. Select ${actionName(resume.op)} locations only.`);
  }
  const sequence = sequenceViolations(ruleset, state, command["faction"], box);
  if (sequence.length > 0) return { violations: sequence, plan: null };
  const raw = asObject(command["plan"]);
  const opPart = raw === null ? null : readPart(raw);
  const subs = readSubActions(raw?.["subActions"]);
  if (raw === null || opPart === null || subs === null) return fail("badPlan", `The app sent an incomplete plan. ${APP_FAULT}`);
  const opId = asString(raw["op"]) ?? "";
  const op = actionHandlers[opId];
  if (op?.kind !== "op" || op.faction !== faction) return fail("unknownOp", `${actionHandlers[opId] === undefined ? "No Operation is selected" : `${factionName(faction, true)} cannot use ${actionName(opId)} as its Operation`}. ${cite(faction === "pkk" ? "3.3" : "3.2")}: ${factionName(faction)} may choose ${choices(faction, "op")}. Select one.`);
  const limited = box === BOX.limitedOp;
  const violations: Violation[] = [];
  if (new Set(opPart.locations).size !== opPart.locations.length) violations.push(at(null, "duplicateLocation", repeated(ruleset, opPart.locations, op.id), ruleRef));
  if (opPart.locations.length === 0) violations.push(at(null, "noLocation", `The ${actionName(op.id)} has no location. ${cite("3.1")}: choose the Operation and its locations. Select at least one location.`, ruleRef));
  if (limited && opPart.locations.length > 1) violations.push(at(null, "limitedOneLocation", `You selected ${String(opPart.locations.length)} locations in the Limited Op box. ${cite("2.6")}: a Limited Op selects one location. Remove the others, or choose Op Only or Op + SA if one is open.`, "05 s3.1"));
  const rawSa = raw["sa"] === undefined || raw["sa"] === null ? null : asObject(raw["sa"]);
  let sa: ParsedPlan["sa"] = null;
  if (rawSa !== null) {
    const saPart = readPart(rawSa);
    const saId = asString(rawSa["action"]) ?? "";
    const handler = actionHandlers[saId];
    const timing = rawSa["timing"] === "before" ? "before" : rawSa["timing"] === "after" ? "after" : null;
    if (box !== BOX.opSa) violations.push(at(null, "saNotAllowed", `The plan has a Special Activity in the ${boxName(box)} box. ${cite("4.1")}: a Special Activity needs the Op + SA box. Choose Op + SA if it is open, or remove the Special Activity.`, "06 s1"));
    if (saPart === null || timing === null) return fail("badPlan", `The app sent an incomplete Special Activity. ${APP_FAULT}`);
    if (new Set(saPart.locations).size !== saPart.locations.length) violations.push(at(null, "duplicateLocation", repeated(ruleset, saPart.locations, saId), ruleRef));
    if (handler?.kind !== "sa" || handler.faction !== faction) return fail("unknownSa", `${handler === undefined ? "No Special Activity is selected" : `${factionName(faction, true)} cannot use ${actionName(saId)} as its Special Activity`}. ${cite(faction === "pkk" ? "4.3" : "4.2")}: ${factionName(faction)} may choose ${choices(faction, "sa")}. Select one.`);
    if (handler.accompanies !== "any" && !handler.accompanies.includes(op.id)) {
      violations.push(at(null, "saNotWithOp", `${actionName(handler.id)} cannot accompany ${actionName(op.id)}. ${ruleOf(handler.id)}: it accompanies only ${listed(handler.accompanies.map(actionName), "or")}. Choose another Special Activity or Operation.`, handler.ruleRef));
    }
    if (handler.timing !== undefined && handler.timing !== timing) violations.push(at(null, "saTiming", `The plan has ${actionName(handler.id)} ${timing} the Operation. ${cite("2.7")}: ${actionName(handler.id)} resolves ${handler.timing} the Operation. Change the timing.`, handler.ruleRef));
    sa = { handler, part: saPart, timing };
  } else if (raw["sa"] !== undefined && raw["sa"] !== null) {
    return fail("badPlan", `The app sent an incomplete Special Activity. ${APP_FAULT}`);
  }
  const options: ActionOptions = { faction, limited, free: false, constraints: {}, op: null, sa: sa?.handler.id ?? null, opLocations: [], saLocations: sa?.part.locations ?? [], subActions: subs };
  const saOptions: ActionOptions | null = sa === null ? null : { ...options, op: op.id, sa: null, opLocations: opPart.locations, saLocations: [], subActions: [] };
  // Each part is checked on the board it will meet, and paid from the Resources it will have:
  // an SA before the Op changes the Op's board and may add income (DEC-16).
  const checkPart = (handler: ActionHandler, p: ActionPart, o: ActionOptions, on: GameState): boolean => {
    const found = handler.check(ruleset, on, p, o);
    violations.push(...found);
    if (found.length > 0) return false;
    if (handler === op && violations.length === 0) onCheckedOp?.(on, p, o);
    if (skipCost) return true;
    const cost = handler.cost(ruleset, on, p, o);
    const have = resources(ruleset, on, faction);
    if (cost > have) violations.push(at(null, "cannotPay", cannotPayMessage(faction, `This ${actionName(handler.id)}`, cost, have, "Plan fewer locations or choose another action."), "06 s1"));
    return cost <= have;
  };
  // A ceasefire breach applies before the action (07 s7.2), so the parts meet the board after it.
  const board = simulate(ruleset, state, (ctx) => { applyRestraint(ctx, faction, [{ id: op.id, part: opPart }, ...(sa === null ? [] : [{ id: sa.handler.id, part: sa.part }])]); });
  if (sa !== null && saOptions !== null && sa.timing === "before") {
    if (checkPart(sa.handler, sa.part, saOptions, board)) checkPart(op, opPart, options, simulate(ruleset, board, (ctx) => { sa.handler.execute(ctx, sa.part, saOptions); }));
  } else if (checkPart(op, opPart, options, board) && sa !== null && saOptions !== null) {
    // The board after a rolling Op is known only at execution, so execute checks the SA again.
    checkPart(sa.handler, sa.part, saOptions, simulate(ruleset, board, (ctx) => { op.execute(ctx, opPart, options); }));
  }
  return violations.length > 0 ? { violations, plan: null } : { violations: [], plan: { op, part: opPart, sa, options, saOptions } };
}

/** Project Rally placement without the draft Agitation, including a valid preceding SA. */
export function rallyAgitationPosition(ruleset: Ruleset, state: GameState, command: AnyCommand): { state: GameState; locations: readonly string[] } | null {
  const raw = asObject(command["plan"]);
  if (command.type !== "ChooseOperation" || raw?.["op"] !== "pkk.rally") return null;
  let position: { state: GameState; locations: readonly string[] } | null = null;
  parse(ruleset, state, { ...command, plan: { ...raw, subActions: [] } }, (before, part, options) => {
    position = { state: rallyPlacement(ruleset, before, part, options), locations: part.locations };
  });
  return position;
}

/**
 * DEC-107: with an empty pool, a replacement Rally may take its piece from the map. One probe per
 * source space, for `place` (a Guerrilla) and `base` (a PKK Base).
 */
function rallyTakeProbes(ruleset: Ruleset, state: GameState, loc: string, option: string): ActionPart[] {
  const piece = option === "place" ? PIECE.guerrilla : option === "base" ? PIECE.pkkBase : null;
  if (piece === null || (state.pools[piece]?.available ?? 0) > 0) return [];
  return takeSources(ruleset, state, piece, loc).map((space) => ({ locations: [loc], perLocation: { [loc]: { option, take: [{ piece, space }] } } }));
}

/**
 * Whether any legal, affordable replacement exists for an Operation paused by Host Pressure
 * (DEC-54, DEC-56 as amended 2026-11-04). Probes one-location plans: a one-Guerrilla March from
 * each origin into each destination, or each Rally option in each location. A larger legal plan
 * implies one of these is legal, so no probe passing means no replacement exists.
 */
function hasReplacement(ruleset: Ruleset, state: GameState, plan: ParsedPlan): boolean {
  const ids = ruleset.spaces.map((x) => x.id);
  const probes: ActionPart[] = plan.op.id === "pkk.march"
    ? ids.flatMap((to) => ids.filter((from) => from !== to).map((from) => ({ locations: [to], perLocation: { [to]: { moves: [{ from, count: 1 }] } } })))
    : ids.flatMap((loc) => ["place", "base", "flip"].flatMap((option) => [{ locations: [loc], perLocation: { [loc]: { option } } }, ...rallyTakeProbes(ruleset, state, loc, option)]));
  const budget = resources(ruleset, state, plan.options.faction);
  // A replacement is a new resume command: no Special Activity. It may Agitate in a Rally space
  // (sub-actions), so each Rally probe is also tried with one Agitation shift there.
  const base: ActionOptions = { ...plan.options, sa: null, saLocations: [], subActions: [] };
  const variants = (p: ActionPart): ActionOptions[] => (plan.op.id === "pkk.rally" ? [base, ...p.locations.map((space) => ({ ...base, subActions: [{ action: "agitate", space, params: { shifts: 1 } }] }))] : [base]);
  // Decision 18 (DEC-95): a probe with no effect in its location is not a replacement (the resume command refuses it).
  const changes = (p: ActionPart, o: ActionOptions): boolean => {
    const ctx = createExec(ruleset, state);
    plan.op.execute(ctx, p, o);
    return rolled(ctx.entries) || inactiveLocations(p.locations, ctx.entries).length === 0;
  };
  return probes.some((p) => variants(p).some((o) => plan.op.check(ruleset, state, p, o).length === 0 && plan.op.cost(ruleset, state, p, o) <= budget && changes(p, o)));
}

/**
 * Decision 18 (m-17; rules 3.1) as revised by DEC-95: one dry run of the whole command on the real
 * board. Each selected location needs an applied effect. Ceasefire restraint entries do not count (07 s7.2).
 */
function noEffectViolations(ruleset: Ruleset, state: GameState, command: AnyCommand, plan: ParsedPlan): Violation[] {
  const ctx = createExec(ruleset, state);
  executePlan(ctx, command, plan);
  if (rolled(ctx.entries) || ctx.state.pending?.resume !== undefined) return [];
  return inactiveLocations(plan.part.locations, ctx.entries).map((loc) => at(loc, NO_EFFECT, noEffectMessage(ruleset, state, plan.op.id, loc), "rules 3.1"));
}

/** The Op and SA of a parsed plan, for the ceasefire table (07 s7.2). */
function uses(plan: ParsedPlan): ActionUse[] {
  return [{ id: plan.op.id, part: plan.part }, ...(plan.sa === null ? [] : [{ id: plan.sa.handler.id, part: plan.sa.part }])];
}

export const chooseOperationHandler: CommandHandler = {
  ruleRef,
  check(ruleset, state, command) {
    const { violations, plan } = parse(ruleset, state, command);
    return plan === null ? violations : noEffectViolations(ruleset, state, command, plan);
  },
  warnings(ruleset, state, command) {
    const { plan } = parse(ruleset, state, command);
    return plan === null ? [] : restraintWarnings(ruleset, state, plan.options.faction, uses(plan));
  },
  execute(ctx: Exec, command) {
    const { plan } = parse(ctx.ruleset, ctx.state, command);
    if (plan === null) throw new Error("ChooseOperation executed without a legal plan");
    executePlan(ctx, command, plan);
  },
};

/** Resolve a parsed plan: the real execution and the no-effect dry run share it. */
function executePlan(ctx: Exec, command: AnyCommand, plan: ParsedPlan): void {
  if (ctx.state.pending?.resume?.kind === "operation") {
    const {id, ruleRef: decisionRef} = ctx.state.pending;
    ctx.write(s => ({...s, pending: null, turn: {...s.turn, phase: "card"}}));
    ctx.log("DecisionAnswered", {decisionId: id, op: plan.op.id, locations: [...plan.part.locations]}, decisionRef);
    applyRestraint(ctx, plan.options.faction, uses(plan));
    ctx.review(plan.op.id, () => { plan.op.execute(ctx, plan.part, plan.options); }, { locations: plan.part.locations });
    return;
  }
  const placed = placeCylinder(ctx.state, plan.options.faction, String(command["box"]));
  ctx.write(() => placed.state);
  ctx.log(placed.entry.kind, { ...placed.entry.data, op: plan.op.id, sa: plan.sa?.handler.id ?? null }, placed.entry.ruleRef);
  const runSa = (timing: "before" | "after"): void => {
    const { sa, saOptions } = plan;
    if (sa?.timing !== timing || saOptions === null) return;
    const found = sa.handler.check(ctx.ruleset, ctx.state, sa.part, saOptions);
    if (found.length > 0) {
      const why = found.map((v) => withoutAdvice(v.message)).join(" ");
      ctx.review(sa.handler.id, () => {
        ctx.log("EffectSkipped", { effect: "specialActivity", action: sa.handler.id, reason: found.map((v) => v.code).join(","), why }, sa.handler.ruleRef);
      }, { notice: `${actionName(sa.handler.id)} did not happen. ${why}` });
      return;
    }
    ctx.review(sa.handler.id, () => {
      const before = ctx.state;
      sa.handler.execute(ctx, sa.part, saOptions);
      if (HARMFUL_ACTIONS.includes(sa.handler.id)) flagHarmful(ctx, sa.handler.id, plan.options.faction, before);
    }, { locations: sa.part.locations });
  };
  notePassOnly(ctx, plan.options.faction, false);
  applyRestraint(ctx, plan.options.faction, uses(plan));
  runSa("before");
  if (plan.sa?.handler.id === "pkk.host-pressure" && plan.sa.timing === "before" && (plan.op.check(ctx.ruleset, ctx.state, plan.part, plan.options).length > 0 || plan.op.cost(ctx.ruleset, ctx.state, plan.part, plan.options) > resources(ctx.ruleset, ctx.state, plan.options.faction))) {
    const march = plan.op.id === "pkk.march";
    const decisionRef = march ? "DEC-56" : "DEC-54";
    // No legal, affordable replacement: the Operation ends; the roll, posture change and costs stand.
    if (!hasReplacement(ctx.ruleset, ctx.state, plan)) {
      ctx.review(plan.op.id, () => { ctx.log("EffectSkipped", { effect: "operation", action: plan.op.id, reason: "noLegalReplacement" }, decisionRef); });
      return;
    }
    const pending = {id: `operation-${String(ctx.state.meta.stateSeq)}`, faction: plan.options.faction, prompt: `Host Pressure changed access. Choose new legal ${march ? "March destinations" : "Rally locations"}. The roll and cost remain (${decisionRef}).`, answers: [], ruleRef: decisionRef, resume: {kind: "operation" as const, op: plan.op.id, box: String(command["box"])}};
    ctx.write(s => ({...s, pending, turn: {...s.turn, phase: "decision"}}));
    ctx.log("DecisionOpened", {decisionId: pending.id, prompt: pending.prompt}, decisionRef);
    return;
  }
  ctx.review(plan.op.id, () => { plan.op.execute(ctx, plan.part, plan.options); }, { locations: plan.part.locations });
  runSa("after");
}

/**
 * The Rally legal options probe (plan 48 Phase 2 step 5, D6 as revised): the command's violations
 * with the Resources check skipped, and, when they are none, the no-effect violations of a dry run
 * from the original board. A probe whose dry run rolls a die is not judged, as at Commit (step 7).
 */
export function probeViolations(ruleset: Ruleset, state: GameState, command: AnyCommand): { violations: Violation[]; noEffect: Violation[] } {
  const { violations, plan } = parse(ruleset, state, command, undefined, true);
  return { violations, noEffect: plan === null ? [] : noEffectViolations(ruleset, state, command, plan) };
}
