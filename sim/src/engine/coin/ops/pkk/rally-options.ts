// Rally legal options (plan 48 Phase 2: R21, R25; D2, D6 as revised; 06 s4.1; DEC-95, DEC-96).
// For each selected space and each option: a probe of the whole draft with only that option changed,
// the Resources check skipped and the parts that are invalid for other reasons dropped. Commit stays
// the authority: this query only greys options in the form.
import { createExec, PreviewStop, type Exec } from "../../../core/exec.ts";
import type { AnyCommand, GameState, JsonObject, Ruleset, SubAction, Violation } from "../../../core/types.ts";
import { applyRestraint, type ActionUse } from "../../ceasefire.ts";
import { BOX } from "../../sequence/ct.ts";
import type { ActionHandler, ActionOptions, ActionPart } from "../action.ts";
import { chooseOperationHandler, operationState, probeViolations, readPart, readSubActions } from "../choose-operation.ts";
import { resources, space } from "../common.ts";
import { EUROPE_SPACE, PIECE } from "../ids.ts";
import { asObject, asString } from "../plan.ts";
import { actionHandlers } from "../registry.ts";
import { mapSupply } from "../take.ts";
import { readAgitation } from "./agitation.ts";
import { agitateViolations, baseShort, guerrillaShort, NO_GUERRILLA_AVAILABLE, noBaseAvailable, rally, RALLY_OPTIONS, rallyDemand, rallyPlaceLimit, rallyPlacement, rallySpaceViolations, type RallyOption } from "./rally.ts";

/** One option of one space. `uncertain`: enabled, but only Commit can judge it. */
export interface RallyOptionFlag {
  readonly legal: boolean;
  readonly reason: string | null;
  readonly uncertain: boolean;
}

export interface RallySpaceOptions {
  readonly options: Readonly<Record<RallyOption, RallyOptionFlag>>;
  /** Guerrillas `place` may put here on the board the Rally meets (DEC-96). */
  readonly limit: number;
  /** The Academy extra depends on a Host Pressure roll before the Rally (Phase 2 step 7). */
  readonly extraUncertain: boolean;
}

/**
 * Resources along the action (R21 c). `sa.counted`: the SA passes its own check and has a location, so
 * its cost and income count. `sa.rolls`: a counted "before" SA rolls a die, so the board the Rally meets is unknown (step 7).
 */
export interface RallyStrip {
  readonly now: number;
  readonly sa: { readonly id: string; readonly timing: "before" | "after"; readonly cost: number; readonly counted: boolean; readonly rolls: boolean } | null;
  /** Resources on the board the Rally meets, less any "before" SA cost that Resources could not cover (below 0 then). */
  readonly afterSa: number;
  /** Every Rally location, Agitation and the Europe Ban cost included. */
  readonly rallyCost: number;
  /** After every cost, an "after" SA included. Income after the Rally is not counted. */
  readonly left: number;
}

export interface RallyOptionsResult {
  /** Selected spaces other than Europe. */
  readonly spaces: Readonly<Record<string, RallySpaceOptions>>;
  /** Violations of the real command with no location, once (R21 f). */
  readonly planWide: readonly Violation[];
  readonly strip: RallyStrip;
}

export const ROLL_NOTE = "Depends on the Host Pressure roll. Checked at Commit.";
export const COMMIT_NOTE = "Checked at Commit.";

interface Sa { readonly handler: ActionHandler; readonly part: ActionPart; readonly timing: "before" | "after" }

/** State after `run`, stopped before its first die roll (05 s4 preview rule). */
function preview(ruleset: Ruleset, state: GameState, run: (ctx: Exec) => void): GameState {
  const ctx = createExec(ruleset, state, true);
  try {
    run(ctx);
  } catch (e) {
    if (!(e instanceof PreviewStop)) throw e;
  }
  return ctx.state;
}

/** True when `run` reaches a die roll. */
function rolls(ruleset: Ruleset, state: GameState, run: (ctx: Exec) => void): boolean {
  try {
    run(createExec(ruleset, state, true));
    return false;
  } catch (e) {
    if (e instanceof PreviewStop) return true;
    throw e;
  }
}

function only(part: ActionPart, keep: readonly string[]): ActionPart {
  return { locations: part.locations.filter((l) => keep.includes(l)), perLocation: Object.fromEntries(Object.entries(part.perLocation).filter(([l]) => keep.includes(l))) };
}

/** The SA part without locations that fail their own check; null when a violation has no location or no location is left (step 5). */
function cleanSa(ruleset: Ruleset, board: GameState, sa: Sa, options: ActionOptions): ActionPart | null {
  const found = sa.handler.check(ruleset, board, sa.part, options);
  if (found.some((v) => v.location === null || !sa.part.locations.includes(v.location))) return null;
  const kept = only(sa.part, sa.part.locations.filter((l) => !found.some((v) => v.location === l)));
  if (kept.locations.length === 0) return null;
  return found.length === 0 || sa.handler.check(ruleset, board, kept, options).length === 0 ? kept : null;
}

/** The drafted SA when it can run with a Rally in this box: a known PKK SA, timing allowed, no repeated location. */
function usableSa(raw: JsonObject | null, box: string, faction: string): Sa | null {
  if (raw === null || box !== BOX.opSa) return null;
  const handler = actionHandlers[asString(raw["action"]) ?? ""];
  const part = readPart(raw);
  const timing = raw["timing"] === "before" || raw["timing"] === "after" ? raw["timing"] : null;
  if (handler?.kind !== "sa" || handler.faction !== faction || part === null || timing === null) return null;
  if ((handler.accompanies !== "any" && !handler.accompanies.includes(rally.id)) || (handler.timing !== undefined && handler.timing !== timing)) return null;
  return new Set(part.locations).size === part.locations.length ? { handler, part, timing } : null;
}

/** Legal options, place limits, plan-wide errors and the Resource strip of a Rally draft. Null for any other command. */
export function rallyOptions(ruleset: Ruleset, original: GameState, command: AnyCommand): RallyOptionsResult | null {
  const raw = asObject(command["plan"]);
  if (command.type !== "ChooseOperation" || raw?.["op"] !== rally.id) return null;
  const draft = readPart(raw);
  const subs = readSubActions(raw["subActions"]);
  if (draft === null || subs === null) return null;
  const faction = String(command["faction"]);
  const box = String(command["box"]);
  const state = operationState(original);
  const rawSa = raw["sa"] === undefined || raw["sa"] === null ? null : asObject(raw["sa"]);
  const sa = usableSa(rawSa, box, faction);
  const options: ActionOptions = { faction, limited: box === BOX.limitedOp, free: false, constraints: {}, op: null, sa: sa?.handler.id ?? null, opLocations: [], saLocations: sa?.part.locations ?? [], subActions: subs };
  const saOptions = (opLocations: readonly string[]): ActionOptions => ({ ...options, op: rally.id, sa: null, opLocations, saLocations: [], subActions: [] });
  // A projection runs only Agitation that passes its own check (PR 190 review): an unchecked spend
  // loops once per Coercion or PKK Harm marker it names, so a huge count would block the server.
  const checkedAgitation = (board: GameState, part: ActionPart, list: readonly SubAction[]): SubAction[] => {
    const placed = rallyPlacement(ruleset, board, part, { ...options, subActions: [] });
    return list.filter((x) => x.action === "agitate" && agitateViolations(ruleset, placed, part, { space: x.space, spend: readAgitation(x.params) }).length === 0);
  };
  // Restraint runs only over known spaces (PR 190 review): a breach places its marker in the first
  // location, and at Commit an unknown space never gets this far.
  const known = (part: ActionPart): ActionPart => only(part, part.locations.filter((l) => space(ruleset, l) !== undefined));
  const restrained = (part: ActionPart, saPart: ActionPart | null): GameState => {
    const uses: ActionUse[] = [{ id: rally.id, part: known(part) }, ...(sa === null || saPart === null ? [] : [{ id: sa.handler.id, part: known(saPart) }])];
    return preview(ruleset, state, (ctx) => { applyRestraint(ctx, faction, uses); });
  };

  // The board the Rally meets, for the limit and the strip: after restraint, then after a "before" SA that passes its own check (step 4).
  const atStart = restrained(draft, sa?.part ?? null);
  const draftSaOptions = saOptions(draft.locations);
  const passes = (on: GameState): boolean => sa !== null && sa.part.locations.length > 0 && sa.handler.check(ruleset, on, sa.part, draftSaOptions).length === 0;
  const beforeCounted = sa?.timing === "before" && passes(atStart);
  const met = beforeCounted ? preview(ruleset, atStart, (ctx) => { sa.handler.execute(ctx, sa.part, draftSaOptions); }) : atStart;
  // Only an SA that passes its own check runs (PR 190 review): an unchecked location can stop the dry run.
  const saRolls = beforeCounted && rolls(ruleset, atStart, (ctx) => { sa.handler.execute(ctx, sa.part, draftSaOptions); });
  // Only spaces that pass their own check run: an unknown space would stop the dry run.
  const runnable = only(draft, draft.locations.filter((l) => rallySpaceViolations(ruleset, met, draft, l).length === 0));
  const runOptions = { ...options, subActions: checkedAgitation(met, runnable, subs) };
  const afterCounted = sa?.timing === "after" && passes(preview(ruleset, met, (ctx) => { rally.execute(ctx, runnable, runOptions); }));

  const probe = (target: string, choice: RallyOption): RallyOptionFlag => {
    const grey = (reason: string): RallyOptionFlag => ({ legal: false, reason, uncertain: false });
    const perLocation = { ...draft.perLocation, [target]: { ...draft.perLocation[target], option: choice } };
    let part: ActionPart = { locations: draft.locations, perLocation };
    const before = sa?.timing === "before" ? cleanSa(ruleset, restrained(part, sa.part), sa, saOptions(part.locations)) : null;
    const board = before === null || sa === null ? restrained(part, null) : preview(ruleset, restrained(part, before), (ctx) => { sa.handler.execute(ctx, before, saOptions(part.locations)); });
    // Other spaces with their own violation on this board are dropped, with their Agitation.
    part = only(part, part.locations.filter((l) => l === target || rallySpaceViolations(ruleset, board, part, l).length === 0));
    const own = rallySpaceViolations(ruleset, board, part, target)[0];
    if (own !== undefined) return grey(own.message);
    // Step 5a: the Base pass, then the Guerrilla pass on the spaces left.
    let basing = 0;
    for (const l of part.locations) {
      if (rallyDemand(ruleset, board, part, l).bases === 0) continue;
      // DEC-107: an empty pool stays open while the map holds a piece to take; Commit judges the draft.
      if (baseShort(board, basing + 1, mapSupply(ruleset, board, PIECE.pkkBase, l))) {
        if (l === target) return grey(noBaseAvailable(board, basing + 1));
        part = only(part, part.locations.filter((x) => x !== l));
      } else {
        basing += 1;
      }
    }
    const short = (l: string): boolean => guerrillaShort(board, rallyDemand(ruleset, board, part, l).guerrillas, basing, mapSupply(ruleset, board, PIECE.guerrilla, l));
    if (short(target)) return grey(NO_GUERRILLA_AVAILABLE);
    part = only(part, part.locations.filter((l) => !short(l)));
    // Each pass of the loop drops other spaces that the whole probe still refuses (Agitation is checked after placement).
    for (let round = 0; round <= draft.locations.length; round++) {
      const kept = part;
      const agitate = subs.filter((x) => x.action !== "agitate" || kept.locations.includes(x.space));
      const after = sa?.timing === "after" ? cleanSa(ruleset, preview(ruleset, board, (ctx) => { rally.execute(ctx, kept, { ...options, subActions: checkedAgitation(board, kept, agitate) }); }), sa, saOptions(kept.locations)) : null;
      const saPart = sa === null ? null : sa.timing === "before" ? before : after;
      const plan = { ...raw, locations: [...kept.locations], perLocation: kept.perLocation, subActions: agitate.map((x): JsonObject => ({ action: x.action, space: x.space, params: x.params })), sa: saPart === null || sa === null ? null : { action: sa.handler.id, locations: [...saPart.locations], perLocation: saPart.perLocation, timing: sa.timing } };
      // The probe's own dry run decides whether a roll skips the no-effect check, as at Commit (step 7):
      // an SA the probe drops cannot roll.
      const { violations, noEffect } = probeViolations(ruleset, original, { ...command, plan });
      const mine = violations.find((v) => v.location === target);
      if (mine !== undefined) return grey(mine.message);
      const others = new Set(violations.flatMap((v) => (v.location !== null && v.location !== target ? [v.location] : [])));
      if (others.size > 0 && round < draft.locations.length) {
        part = only(kept, kept.locations.filter((l) => !others.has(l)));
        continue;
      }
      // Guard (step 5a): a violation with no location left, or one that no drop cleared, is for Commit to judge.
      if (violations.length > 0) return { legal: true, reason: COMMIT_NOTE, uncertain: true };
      const idle = noEffect.find((v) => v.location === target);
      return idle === undefined ? { legal: true, reason: null, uncertain: false } : grey(idle.message);
    }
    return { legal: true, reason: COMMIT_NOTE, uncertain: true };
  };

  const pressured = sa !== null && saRolls ? sa.part.locations : [];
  const spaces: Record<string, RallySpaceOptions> = {};
  for (const loc of new Set(draft.locations)) {
    if (loc === EUROPE_SPACE) continue;
    const uncertain = pressured.includes(loc);
    const flags = Object.fromEntries(RALLY_OPTIONS.map((x) => [x, uncertain ? { legal: true, reason: ROLL_NOTE, uncertain: true } : probe(loc, x)])) as Record<RallyOption, RallyOptionFlag>;
    spaces[loc] = { options: flags, limit: rallyPlaceLimit(ruleset, met, loc), extraUncertain: uncertain };
  }

  const now = resources(ruleset, state, faction);
  const saCost = sa === null ? 0 : sa.handler.cost(ruleset, atStart, sa.part, draftSaOptions);
  const counted = beforeCounted || afterCounted;
  const timing = rawSa?.["timing"] === "after" ? "after" : "before";
  const rawId = rawSa === null ? null : asString(rawSa["action"]) ?? "";
  // A "before" SA pays only down to 0 on the board (adjustTrack clamps). Keep the unpaid part, so
  // `left` shows every counted cost (PR 190 review).
  const unpaid = beforeCounted ? Math.max(0, saCost - now) : 0;
  const afterSa = resources(ruleset, met, faction) - unpaid;
  const rallyCost = rally.cost(ruleset, met, draft, options);
  return {
    spaces,
    planWide: chooseOperationHandler.check(ruleset, original, command).filter((v) => v.location === null),
    strip: { now, sa: rawId === null ? null : { id: rawId, timing, cost: sa === null ? 0 : saCost, counted, rolls: saRolls }, afterSa, rallyCost, left: afterSa - rallyCost - (afterCounted ? saCost : 0) },
  };
}

