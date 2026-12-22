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
import { rallyBaseOpen, rallyGuerrillasOpen } from "../common-pkk.ts";
import { amount, APP_FAULT, cite, entered, levelName, placeName, postureName } from "../../say.ts";
import { EUROPE_SPACE, FACE, FACTION, IRAN_BOX, MARKER, PIECE, SYRIA_BOX, TAG, TERRAIN, TRACK } from "../ids.ts";
import { asCount, asString } from "../plan.ts";
import { draftsTakes, readTakes, remainingSources, sourcesFor, takenTotal, takeRun, takeViolations } from "../take.ts";
import { agitateWhereMessage, agitationCost, agitationExecute, agitationViolations, badSpendMessage, canAgitate, readAgitation, type AgitationSpend } from "./agitation.ts";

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
 * than the Guerrilla stacking room (Iran: doc 56 IR-16, DEC-105).
 */
export function rallyPlaceLimit(ruleset: Ruleset, state: GameState, loc: string): number {
  const limit = baseLimit(ruleset, state, loc);
  // An unknown location is refused elsewhere (rallyWhere); the options query must not throw on it.
  return space(ruleset, loc) === undefined ? limit : Math.min(limit, stackingRoom(ruleset, state, loc, PIECE.guerrilla));
}

/** Pop for the place limit; an external box counts as `rally.externalPop`. */
function rallyPop(ruleset: Ruleset, loc: string): number {
  const s = space(ruleset, loc);
  return s?.kind === "external" ? param(ruleset, "rally.externalPop", "number") : (s?.pop ?? 0);
}

function baseLimit(ruleset: Ruleset, state: GameState, loc: string): number {
  const bases = count(state, loc, PIECE.pkkBase);
  if (bases === 0) return 1;
  const limit = rallyPop(ruleset, loc) + bases;
  return isTerrain(ruleset, loc, TERRAIN.mountain) ? Math.max(1, limit - modifierLimit(state, MOD.rivals, "reduction", 0)) : limit;
}

/** Guerrillas `place` puts in a space: `count`, default the limit (DEC-96). Null: outside 1 to the limit. */
function placeCount(ruleset: Ruleset, state: GameState, part: ActionPart, loc: string): number | null {
  const limit = rallyPlaceLimit(ruleset, state, loc);
  const n = asCount(part.perLocation[loc]?.["count"], limit);
  return n === null || n < 1 || n > limit ? null : n;
}

/** The one message for a `place` count outside 1 to the limit (DEC-96). */
function placeCountMessage(ruleset: Ruleset, state: GameState, part: ActionPart, loc: string): string {
  const name = placeName(ruleset, loc);
  const limit = rallyPlaceLimit(ruleset, state, loc);
  const fix = limit < 1 ? "Choose another option or location." : limit === 1 ? "Place 1." : `Place 1 to ${String(limit)}.`;
  const here = count(state, loc, PIECE.guerrilla);
  if (limit < baseLimit(ruleset, state, loc)) return `${name} has ${amount(here, PIECE.guerrilla)} and can hold ${String(here + limit)}. ${cite("1.4.3")}: a Rally cannot go above the Guerrilla limit of a box. ${fix}`;
  const planned = `You planned ${entered(asCount(part.perLocation[loc]?.["count"], limit))} Guerrillas in ${name}.`;
  const bases = count(state, loc, PIECE.pkkBase);
  if (bases === 0) return `${planned} It has no PKK Base. ${cite("3.3.1")}: place 1 Guerrilla in a location with no PKK Base. ${fix}`;
  const rivals = isTerrain(ruleset, loc, TERRAIN.mountain) && modifierLimit(state, MOD.rivals, "reduction", 0) > 0 ? " Rivals lowers this limit in a Mountain." : "";
  return `${planned} It has Pop ${String(rallyPop(ruleset, loc))} and ${amount(bases, PIECE.pkkBase)}. ${cite("3.3.1")}: at a PKK Base, place up to Pop plus PKK Bases.${rivals} ${fix}`;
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
  const name = placeName(ruleset, loc);
  if (loc === EUROPE_SPACE) {
    const cap = europeCap(ruleset, state);
    if (Number(state.tracks[TRACK.europe]) >= cap) v("rallyEuropeCap", `Europe is at ${String(state.tracks[TRACK.europe])} and the Europe Ban marker is on the map. ${cite("3.3.1")}: with that marker, a Rally cannot raise Europe above ${String(cap)}. Remove Europe from this Rally.`);
    return out;
  }
  if (s === undefined || hasTag(ruleset, loc, TAG.noPieces) || hasTag(ruleset, loc, TAG.eventsOnly)) {
    v("rallyWhere", `The PKK cannot Rally in ${name}. ${cite("3.3.1")}: Rally uses domestic spaces, host boxes that permit it and Europe. Choose one of those.`);
    return out;
  }
  if (s.kind === "domestic") {
    if (markers(state, loc, MARKER.displacement) > 0) v("rallyDisplaced", `${name} has a Displacement marker. ${cite("3.3.1")}: the PKK cannot Rally in a domestic space with that marker. Choose another space.`);
    const level = state.spaces[loc]?.level ?? 0;
    if (isTerrain(ruleset, loc, TERRAIN.city) && level > 0 && !hasTag(ruleset, loc, TAG.rallyAtSupport)) v("rallyCity", `${name} is a City at ${levelName(state, loc)}. ${cite("3.3.1")}: a City must be at Neutral or Opposition. Only Western Cities also permits Rally at Support. Choose another space.`);
  } else if (!rallyGuerrillasOpen(state, loc)) {
    v("rallyHost", `The host posture in ${name} is ${postureName(state, loc)}. ${cite("8.1")}: Rally in a host box needs the posture Host or Tolerant. Choose another location.`);
  }
  const extra = asCount(part.perLocation[loc]?.["extra"]);
  const extraMax = loc === SYRIA_BOX && rallyGuerrillasOpen(state, loc) ? modifierLimit(state, MOD.academy, "extra", 0) : 0;
  if (extra === null || extra > extraMax) v("rallyExtra", `You planned ${entered(extra)} extra Guerrillas in ${name}. The limit there is ${String(extraMax)}. ${cite("5.2")}: only Academy permits extra Guerrillas, in Syria-Bekaa at Host or Tolerant. Enter ${extraMax === 0 ? "0" : `0 to ${String(extraMax)}`}.`);
  const choice = option(part, loc);
  if (choice === null) {
    v("rallyOption", `No Rally option is selected for ${name}. ${cite("3.3.1")}: choose one option for each location. Place Guerrillas, build a PKK Base or flip Guerrillas Underground.`);
  } else if (choice === "place") {
    // DEC-96: one count check.
    if (placeCount(ruleset, state, part, loc) === null) v("rallyPlaceCount", placeCountMessage(ruleset, state, part, loc));
  } else if (choice === "base") {
    const need = param(ruleset, "rally.baseFromGuerrillas", "number");
    const here = count(state, loc, PIECE.guerrilla);
    if (here < need) v("rallyBaseGuerrillas", `${name} has ${amount(here, PIECE.guerrilla)}. ${cite("3.3.1")}: a new PKK Base replaces ${String(need)} Guerrillas in the same location. Choose another option or location.`);
    const bases = count(state, loc, PIECE.pkkBase);
    if (stackingRoom(ruleset, state, loc, PIECE.pkkBase) < 1) v("rallyBaseStacking", `${name} has ${amount(bases, PIECE.pkkBase)} and no room for another. ${cite("1.4.3")}: each location has a limit for PKK Bases. The limit here is ${String(bases)}. Choose another option or location.`);
    if (s.kind === "external" && !rallyBaseOpen(state, loc)) {
      v("rallyBaseHost", loc === IRAN_BOX ? `The plan builds a PKK Base in ${name}. ${cite("3.3.1")}: a Rally never builds a PKK Base in Iran. Choose another option or location.`
        : `The host posture in ${name} is ${postureName(state, loc)}. ${cite("8.1")}: a Rally builds a PKK Base only at Host. After Northern Iraq Vacuum, KDP and PUK also permit it at Tolerant. Choose another option or location.`);
    }
  } else if (count(state, loc, PIECE.guerrilla) === 0) {
    // flip
    v("rallyFlipGuerrilla", `${name} has no Guerrillas to flip. ${cite("3.3.1")}: this option flips the Guerrillas in the location Underground. Choose another option or location.`);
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

/** The plan builds `basing` Bases, more than the pool and the drafted takes cover. */
export function noBaseAvailable(state: GameState, basing: number): string {
  return `The plan needs ${amount(basing, PIECE.pkkBase)}. Available has ${amount(state.pools[PIECE.pkkBase]?.available ?? 0, PIECE.pkkBase)}. ${cite("1.4.2")}: a Rally cannot place more than Available holds. When none is Available, take one from another location. Choose a source or another option.`;
}
export const NO_GUERRILLA_AVAILABLE = `Available has no Guerrillas. ${cite("1.4.2")}: when none is Available, take a Guerrilla from another location. Choose a source or another option.`;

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
    ...(baseShort(state, basing, takenTotal(part, PIECE.pkkBase)) ? [at(null, "rallySupply", noBaseAvailable(state, basing), ruleRef)] : []),
    ...(guerrillaShort(state, placing, basing, takenTotal(part, PIECE.guerrilla)) ? [at(null, "rallySupply", NO_GUERRILLA_AVAILABLE, ruleRef)] : []),
  ];
}

/**
 * One Agitate sub-action's own checks on the board after placement (07 s1.3). `check` and the legal
 * options query share them: a projection runs only Agitation that passes (plan 48 Phase 2, PR 190 review).
 */
export function agitateViolations(ruleset: Ruleset, placed: GameState, part: ActionPart, a: { readonly space: string; readonly spend: AgitationSpend | null }): Violation[] {
  const out: Violation[] = [];
  if (!part.locations.includes(a.space)) out.push(at(a.space, "agitateNotSelected", `${placeName(ruleset, a.space)} is not a location of this Rally. ${cite("3.3.1")}: a Rally may Agitate only in a space that it selects. Add the space to the Rally or Agitate in another one.`, ruleRef));
  if (!canAgitate(ruleset, placed, a.space, { rally: true })) out.push(at(a.space, "agitateWhere", agitateWhereMessage(ruleset, a.space), ruleRef));
  if (a.spend === null) out.push(at(a.space, "agitateBadSpend", badSpendMessage(ruleset, a.space), "07 s1.3"));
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
    const most = modifierLimit(state, MOD.extraAgitate, "maxSpaces", 1);
    if (options.subActions.length > agits.length) out.push(at(null, "rallySubAction", `The app added an action that Rally does not have. ${APP_FAULT}`, ruleRef));
    else if (agits.length > most) out.push(at(null, "rallySubAction", `The plan Agitates in ${String(agits.length)} spaces. The limit now is ${String(most)}. ${cite("3.3.1")}: a Rally may Agitate in one selected space. Extra Agitate permits one more. Remove a space.`, ruleRef));
    else if (new Set(agits.map(a => a.space)).size !== agits.length) out.push(at(null, "rallySubAction", `The plan Agitates twice in the same space. ${cite("5.2")}: the extra Agitate must use a different space. Choose two spaces.`, ruleRef));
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
