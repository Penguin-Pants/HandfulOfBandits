import { modifierLimit } from "../../../core/modifiers.ts";
import { MOD } from "../../modifiers.ts";
// Rally (research 06 s4.1; DEC-96): per location, place Guerrillas up to the place limit, replace 2
// Guerrillas with a Base, or flip all Underground. Europe as a location: Europe +1.
// Optional Agitate in one domestic space with a PKK Base or PKK Control (07 s1.3; DEC-97).
import { stackingRoom } from "../../../core/effects/common.ts";
import { createExec, type Exec } from "../../../core/exec.ts";
import { param } from "../../../core/params.ts";
import type { GameState, Ruleset, Violation } from "../../../core/types.ts";
import { at, type ActionHandler, type ActionOptions, type ActionPart } from "../action.ts";
import { adjustEurope, count, europeCap, hasTag, isTerrain, markers, pay, space } from "../common.ts";
import { guerrillaLimitMessage, rallyBaseOpen, rallyGuerrillasOpen } from "../common-pkk.ts";
import { EUROPE_SPACE, FACE, FACTION, MARKER, PIECE, TAG, TERRAIN, TRACK } from "../ids.ts";
import { asCount, asString } from "../plan.ts";
import { draftsTakes, readTakes, remainingSources, sourcesFor, takenTotal, takeRun, takeViolations } from "../take.ts";
import { agitationCost, agitationExecute, agitationViolations, canAgitate, readAgitation, type AgitationSpend } from "./agitation.ts";

const ruleRef = "06 s4.1";
const AGITATE = "agitate";
type Option = "place" | "base" | "flip";
const OPTIONS: readonly Option[] = ["place", "base", "flip"];

function banned(state: GameState): boolean {
  return markers(state, EUROPE_SPACE, MARKER.europeBan) > 0;
}

function costOf(ruleset: Ruleset, state: GameState, loc: string): number {
  return loc === EUROPE_SPACE && banned(state) ? param(ruleset, "rally.europeBanCost", "number") : param(ruleset, "rally.costPerLocation", "number");
}

/**
 * Guerrillas `place` may put in a space (06 s4.1; DEC-96): 1 with no PKK Base. With a Base, Pop
 * (external box: rally.externalPop) + PKK Bases; a Mountain subtracts Rivals, minimum 1. Never more
 * than the stacking room (Iran: 4 Guerrillas; doc 56 IR-16, DEC-105).
 */
export function rallyPlaceLimit(ruleset: Ruleset, state: GameState, loc: string): number {
  const s = space(ruleset, loc);
  // An unknown space has no stacking rule: the probe refuses it later, so it must not throw here (PR 190 review).
  const room = s === undefined ? Number.POSITIVE_INFINITY : stackingRoom(ruleset, state, loc, PIECE.guerrilla);
  const bases = count(state, loc, PIECE.pkkBase);
  if (bases === 0) return Math.min(1, room);
  const pop = s?.kind === "external" ? param(ruleset, "rally.externalPop", "number") : (s?.pop ?? 0);
  const limit = pop + bases;
  return Math.min(room, isTerrain(ruleset, loc, TERRAIN.mountain) ? Math.max(1, limit - modifierLimit(state, MOD.rivals, "reduction", 0)) : limit);
}

/** Guerrillas `place` puts in a space: `count`, default the limit (DEC-96). Null: outside 1 to the limit. */
function placeCount(ruleset: Ruleset, state: GameState, part: ActionPart, loc: string): number | null {
  const limit = rallyPlaceLimit(ruleset, state, loc);
  const n = asCount(part.perLocation[loc]?.["count"], limit);
  return n === null || n < 1 || n > limit ? null : n;
}

/** The one message for a `place` count outside 1 to the limit (DEC-96). */
function placeCountMessage(limit: number): string {
  return `Place 1 to ${String(limit)} Guerrillas here (1 with no PKK Base; with a Base, Pop + PKK Bases).`;
}

function agitations(options: ActionOptions): { space: string; spend: AgitationSpend | null }[] {
  return options.subActions.filter((s) => s.action === AGITATE).map((s) => ({ space: s.space, spend: readAgitation(s.params) }));
}

function option(part: ActionPart, loc: string): Option | null {
  const o = asString(part.perLocation[loc]?.["option"] ?? "place");
  return OPTIONS.find((x) => x === o) ?? null;
}

/** The Rally options (DEC-96). */
export const RALLY_OPTIONS = OPTIONS;
export type RallyOption = Option;

/**
 * One location's own checks for its drafted option, on the board it meets (06 s4.1). Supply and
 * Agitation are plan-wide and checked in `check`. Plan 48 Phase 2 step 3: `check` and the legal
 * options query both use this function, so no rule text exists twice.
 */
export function rallySpaceViolations(ruleset: Ruleset, state: GameState, part: ActionPart, loc: string): Violation[] {
  const out: Violation[] = [];
  const v = (code: string, message: string): void => { out.push(at(loc, code, message, ruleRef)); };
  const s = space(ruleset, loc);
  if (loc === EUROPE_SPACE) {
    const cap = europeCap(ruleset, state);
    if (Number(state.tracks[TRACK.europe]) >= cap) v("rallyEuropeCap", `The Europe Ban marker caps Europe at ${String(cap)} (04 s3.6).`);
    return out;
  }
  if (s === undefined || hasTag(ruleset, loc, TAG.noPieces) || hasTag(ruleset, loc, TAG.eventsOnly)) {
    v("rallyWhere", "Rally selects a domestic space, a host box or the Europe track.");
    return out;
  }
  if (s.kind === "domestic") {
    if (markers(state, loc, MARKER.displacement) > 0) v("rallyDisplaced", "No Rally in a space with a Displacement marker (06 s3.4).");
    const level = state.spaces[loc]?.level ?? 0;
    if (isTerrain(ruleset, loc, TERRAIN.city) && level > 0 && !hasTag(ruleset, loc, TAG.rallyAtSupport)) v("rallyCity", "A City at Support cannot Rally (03 s2.1).");
  } else if (!rallyGuerrillasOpen(state, loc)) {
    v("rallyHost", "The host posture closes Rally in this box (07 s5.1).");
  }
  const extra = asCount(part.perLocation[loc]?.["extra"]);
  const extraMax = loc === "syria-bekaa" && rallyGuerrillasOpen(state, loc) ? modifierLimit(state, MOD.academy, "extra", 0) : 0;
  if (extra === null || extra > extraMax) v("rallyExtra", `Choose 0 to ${String(extraMax)} extra Guerrillas.`);
  const choice = option(part, loc);
  if (choice === null) {
    v("rallyOption", "Choose option place, base or flip.");
  } else if (choice === "place") {
    // DEC-96: one count check. Doc 56 IR-16: with no stacking room left, the space takes no Guerrilla.
    if (stackingRoom(ruleset, state, loc, PIECE.guerrilla) < 1) v("stackingLimit", guerrillaLimitMessage(ruleset, state, loc));
    else if (placeCount(ruleset, state, part, loc) === null) v("rallyPlaceCount", placeCountMessage(rallyPlaceLimit(ruleset, state, loc)));
  } else if (choice === "base") {
    const need = param(ruleset, "rally.baseFromGuerrillas", "number");
    if (count(state, loc, PIECE.guerrilla) < need) v("rallyBaseGuerrillas", `A Base replaces ${String(need)} Guerrillas.`);
    if (stackingRoom(ruleset, state, loc, PIECE.pkkBase) < 1) v("rallyBaseStacking", "PKK Base stacking limit (03 s5).");
    if (s.kind === "external" && !rallyBaseOpen(state, loc)) v("rallyBaseHost", "The host posture does not allow a Base here (07 s5.1).");
  } else if (count(state, loc, PIECE.guerrilla) === 0) {
    // flip
    v("rallyFlipGuerrilla", "Flipping needs a Guerrilla here.");
  }
  // DEC-107: pieces this option places may come from the map when none is Available.
  const placed = [...(choice === "place" || (extra ?? 0) > 0 ? [PIECE.guerrilla] : []), ...(choice === "base" ? [PIECE.pkkBase] : [])];
  out.push(...takeViolations(ruleset, state, loc, part.perLocation[loc], placed));
  return out;
}

/** What one location draws from Available: the placed count (`place` only) plus the Academy extra, and 1 Base for `base`. */
export function rallyDemand(ruleset: Ruleset, state: GameState, part: ActionPart, loc: string): { readonly guerrillas: number; readonly bases: number } {
  if (loc === EUROPE_SPACE) return { guerrillas: 0, bases: 0 };
  const choice = option(part, loc);
  const extra = asCount(part.perLocation[loc]?.["extra"]) ?? 0;
  return { guerrillas: extra + (choice === "place" ? placeCount(ruleset, state, part, loc) ?? 0 : 0), bases: choice === "base" ? 1 : 0 };
}

export const NO_BASE_AVAILABLE = "No PKK Base is Available.";
export const NO_GUERRILLA_AVAILABLE = "No Guerrilla is Available.";

/** The Base pool is short when the `base` choices need more Bases than are Available plus `fromMap` (DEC-107). */
export function baseShort(state: GameState, basing: number, fromMap = 0): boolean {
  return basing > (state.pools[PIECE.pkkBase]?.available ?? 0) + fromMap;
}

/**
 * The Guerrilla pool is short when Guerrillas are needed, none is Available, no `base` returns any
 * (decision 13) and none can come from the map (`fromMap`, DEC-107).
 */
export function guerrillaShort(state: GameState, placing: number, basing: number, fromMap = 0): boolean {
  return placing > 0 && (state.pools[PIECE.guerrilla]?.available ?? 0) === 0 && basing === 0 && fromMap === 0;
}

function supplyViolations(state: GameState, part: ActionPart, placing: number, basing: number): Violation[] {
  return [
    ...(baseShort(state, basing, takenTotal(part, PIECE.pkkBase)) ? [at(null, "rallySupply", NO_BASE_AVAILABLE, ruleRef)] : []),
    ...(guerrillaShort(state, placing, basing, takenTotal(part, PIECE.guerrilla)) ? [at(null, "rallySupply", NO_GUERRILLA_AVAILABLE, ruleRef)] : []),
  ];
}

/**
 * One Agitate sub-action's own checks on the board after placement (07 s1.3). `check` and the legal
 * options query share them: a projection runs only Agitation that passes (plan 48 Phase 2, PR 190 review).
 */
export function agitateViolations(ruleset: Ruleset, placed: GameState, part: ActionPart, a: { readonly space: string; readonly spend: AgitationSpend | null }): Violation[] {
  const out: Violation[] = [];
  if (!part.locations.includes(a.space)) out.push(at(a.space, "agitateNotSelected", "Agitate must be in a Rally space.", ruleRef));
  if (!canAgitate(ruleset, placed, a.space, { rally: true })) out.push(at(a.space, "agitateWhere", "Agitate needs a domestic space with a PKK Base or PKK Control.", ruleRef));
  if (a.spend === null) out.push(at(a.space, "agitateBadSpend", "Agitate spend is not well formed.", "07 s1.3"));
  else out.push(...agitationViolations(ruleset, placed, a.space, a.spend));
  return out;
}

export function rallyPlacement(ruleset: Ruleset, state: GameState, part: ActionPart, options: ActionOptions): GameState {
  const placed = createExec(ruleset, state, true);
  placeAll(placed, part, { ...options, free: true });
  return placed.state;
}

export const rally: ActionHandler = {
  id: "pkk.rally",
  faction: FACTION.pkk,
  kind: "op",
  ruleRef,
  accompanies: [],
  check(ruleset, state, part, options) {
    const out: Violation[] = [];
    let placing = 0;
    let basing = 0;
    for (const loc of part.locations) {
      const refused = rallySpaceViolations(ruleset, state, part, loc);
      out.push(...refused);
      // A refused location draws nothing from Available, as in the options query (PR 190 review).
      if (refused.length > 0) continue;
      const d = rallyDemand(ruleset, state, part, loc);
      placing += d.guerrillas;
      basing += d.bases;
    }
    out.push(...supplyViolations(state, part, placing, basing));
    // DEC-107: with drafted takes, each later space is checked again on the board earlier takes leave.
    if (out.length === 0 && draftsTakes(part)) out.push(...takeRun(ruleset, state, part, (board, loc) => rallySpaceViolations(ruleset, board, part, loc), (ctx, loc) => { placeAll(ctx, { locations: [loc], perLocation: part.perLocation }, { ...options, free: true }); }).violations);
    const agits = agitations(options);
    if (agits.length > modifierLimit(state, MOD.extraAgitate, "maxSpaces", 1) || new Set(agits.map(a => a.space)).size !== agits.length || options.subActions.length > agits.length) out.push(at(null, "rallySubAction", "Choose different Agitate spaces within the current limit.", ruleRef));
    // Agitate runs after the placements, so check it on that board (only when the spaces pass).
    const placed = agits.length > 0 && out.length === 0 ? rallyPlacement(ruleset, state, part, options) : state;
    for (const a of agits) out.push(...agitateViolations(ruleset, placed, part, a));
    return out;
  },
  cost(ruleset, state, part, options) {
    const op = options.free ? 0 : part.locations.reduce((sum, loc) => sum + costOf(ruleset, state, loc), 0);
    return op + agitations(options).reduce((sum, a) => sum + (a.spend === null ? 0 : agitationCost(ruleset, state, a.space, a.spend)), 0);
  },
  execute(ctx, part, options) {
    placeAll(ctx, part, options);
    for (const a of agitations(options)) if (a.spend !== null) agitationExecute(ctx, a.space, a.spend);
  },
};

/** Pay per location (unless free) and resolve each location's option. */
function placeAll(ctx: Exec, part: ActionPart, options: ActionOptions): void {
    for (const loc of part.locations) {
      if (!options.free) pay(ctx, FACTION.pkk, costOf(ctx.ruleset, ctx.state, loc), ruleRef, loc);
      if (loc === EUROPE_SPACE) {
        adjustEurope(ctx, param(ctx.ruleset, "rally.europeGain", "number"), ruleRef);
        continue;
      }
      // DEC-107: the shortfall of an empty pool comes from the drafted map sources.
      const takes = readTakes(part.perLocation[loc]) ?? [];
      let guerrillaSources = sourcesFor(takes, PIECE.guerrilla);
      const place = (n: number): void => {
        if (n <= 0) return;
        const mark = ctx.entries.length;
        ctx.apply({ type: "placePieces", piece: PIECE.guerrilla, count: n, space: loc, state: FACE.underground, takeFrom: guerrillaSources, ruleRef, assumptionRef: null });
        // The Academy extra uses only what `place` left of the drafted takes.
        guerrillaSources = remainingSources(guerrillaSources, ctx.entries.slice(mark));
      };
      const choice = option(part, loc);
      if (choice === "place") place(placeCount(ctx.ruleset, ctx.state, part, loc) ?? 0);
      else if (choice === "flip") ctx.apply({ type: "setPieceState", piece: PIECE.guerrilla, space: loc, from: FACE.active, to: FACE.underground, count: "all", ruleRef, assumptionRef: null });
      else if (choice === "base") {
        // Active Guerrillas go first: they are the ones a later Assault could remove.
        let left = param(ctx.ruleset, "rally.baseFromGuerrillas", "number");
        for (const face of [FACE.active, FACE.underground]) {
          const n = Math.min(left, count(ctx.state, loc, PIECE.guerrilla, face));
          if (n > 0) ctx.apply({ type: "removePieces", piece: PIECE.guerrilla, state: face, count: n, space: loc, to: "available", ruleRef, assumptionRef: null });
          left -= n;
        }
        ctx.apply({ type: "placePieces", piece: PIECE.pkkBase, count: 1, space: loc, state: null, takeFrom: sourcesFor(takes, PIECE.pkkBase), ruleRef, assumptionRef: null });
      }
      place(asCount(part.perLocation[loc]?.["extra"]) ?? 0);
    }
}
