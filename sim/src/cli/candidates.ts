// Candidate plans for every decision family of C1 and C2 (19 s5; 20 Phase 4). The generator reads
// only public state: the runner calls it on a determinized projection of the player's observation
// and then validates each survivor on the live state. Every emitted command passed engine
// validation; legality is never copied here. Pruning is bounded and documented per family below;
// each action family keeps its own cap so one family cannot consume the whole budget.
import { canonicalHash, canonicalJson } from "../engine/core/canonical.ts";
import { stackingRoom } from "../engine/core/effects/common.ts";
import { param } from "../engine/core/params.ts";
import { neighbors } from "../engine/core/terms.ts";
import type { AnyCommand, FactionId, GameState, JsonObject, JsonValue, Question, Ruleset } from "../engine/core/types.ts";
import type { Engine } from "../engine/index.ts";
import { controlOf, count, isTerrain, markers, resources, terrainRate } from "../engine/coin/ops/common.ts";
import { postureOf } from "../engine/coin/ops/common-pkk.ts";
import { IRAN_BOX } from "../engine/coin/ops/ids.ts";
import { rallyAgitationPosition } from "../engine/coin/ops/choose-operation.ts";
import { canAgitate } from "../engine/coin/ops/pkk/agitation.ts";
import { crossBorderOrigins } from "../engine/coin/ops/sa/cross-border.ts";
import { actionHandlers } from "../engine/coin/ops/registry.ts";
import { asObject } from "../engine/coin/ops/plan.ts";
import { ceasefireOptions } from "../engine/coin/propaganda/ceasefire-step.ts";
import { closureViolations } from "../engine/coin/propaganda/legal-politics.ts";
import { emergencyMoves } from "../engine/coin/propaganda/legitimacy.ts";
import { activeFaction, BOX, legalBoxes } from "../engine/coin/sequence/ct.ts";

export const GENERATOR_VERSION = "cand-9";

export type DecisionKind = "card" | "pivotal" | "resume" | "upkeep" | "legitimacy" | "legalPoliticsState" | "legalPoliticsPkk" | "civicAction" | "agitation" | "redeployState" | "redeployPkk";

/** What the game needs next. `auto`: one command with no choice (not a fallback, 19 s5). */
export type DecisionPoint =
  | { readonly kind: "auto"; readonly command: AnyCommand; readonly reason: string }
  | { readonly kind: DecisionKind; readonly faction: FactionId }
  | { readonly kind: "none"; readonly reason: string };

export interface Candidate {
  readonly id: string;
  readonly family: string;
  readonly command: AnyCommand;
}

export interface FamilyStats { proposed: number; rejected: number; pruned: number; retained: number }

export interface CandidateSet {
  readonly kind: DecisionKind;
  readonly faction: FactionId;
  readonly candidates: readonly Candidate[];
  readonly families: Readonly<Record<string, FamilyStats>>;
  /** Up to ten rejected proposals with their first violation code (19 s5: rejection is normal). */
  readonly rejected: readonly { readonly family: string; readonly code: string }[];
}

export interface GeneratorOptions {
  /** Retained candidates per family. Broad mode multiplies every bound (20 Phase 4 comparison). */
  readonly familyCap: number;
  readonly broad: boolean;
  /** Redeploy: the State's chosen part, which the PKK part extends. */
  readonly stateRedeploy?: JsonObject;
  /** Legal Politics: the State's chosen answers, which the PKK answers extend. */
  readonly stateLegalPolitics?: JsonObject;
}

export const DEFAULT_OPTIONS: GeneratorOptions = { familyCap: 14, broad: false };

const AUTO_PHASES = new Set(["victory", "resources", "reset"]);
const ARGK = "DK-015";
const ZONES = ["kdp-zone", "puk-zone"];
// Doc 56 IR-60: Iran takes Rally, March, Redeploy and Base plans. DEC-105: never Extort, Host Pressure or Diplomacy.
const HOSTS = ["syria-bekaa", "kdp-zone", "puk-zone", IRAN_BOX];
const PRESSURE_HOSTS = HOSTS.filter((h) => h !== IRAN_BOX);

/** The decision owner for the current state (rules 2.0, 5.3, 6.0). */
export function decisionPoint(engine: Engine, r: Ruleset, s: GameState): DecisionPoint {
  if (s.ended !== null) return { kind: "none", reason: "ended" };
  if (s.turn.phase === "setup") return { kind: "auto", command: { type: "Advance" }, reason: "setup" };
  if (s.turn.phase === "pivotal" && s.pending !== null) return { kind: "pivotal", faction: s.pending.faction };
  if (s.pending?.resume !== undefined) return { kind: "resume", faction: s.pending.faction };
  if (s.turn.phase === "card") {
    const faction = activeFaction(s);
    return faction === null ? { kind: "none", reason: "no active faction on a card" } : { kind: "card", faction };
  }
  if (s.turn.phase === "propaganda") {
    const phase = r.sequence.propagandaPhases[s.turn.step] ?? "";
    if (AUTO_PHASES.has(phase)) return { kind: "auto", command: { type: "Advance" }, reason: phase };
    if (phase === "upkeep") return engine.validate(r, s, { type: "Advance" }).ok ? { kind: "auto", command: { type: "Advance" }, reason: "upkeep paid in full" } : { kind: "upkeep", faction: "state" };
    if (phase === "legitimacy") return emergencyMoves(r, s).length === 0 ? { kind: "auto", command: { type: "Advance" }, reason: "no Emergency Rule move" } : { kind: "legitimacy", faction: "state" };
    if (phase === "legalPolitics") {
      if (stateLegalChoices(r, s).length > 1) return { kind: "legalPoliticsState", faction: "state" };
      return pkkLegalChoices(s, {}).length > 1 ? { kind: "legalPoliticsPkk", faction: "pkk" } : { kind: "auto", command: { type: "Advance" }, reason: phase };
    }
    if (phase === "civicAction") return { kind: "civicAction", faction: "state" };
    if (phase === "agitation") return { kind: "agitation", faction: "pkk" };
    if (phase === "redeploy") return { kind: "redeployState", faction: "state" };
  }
  return { kind: "none", reason: `no decision rule for phase ${s.turn.phase}` };
}

// ---------------------------------------------------------------- helpers

function combos<T>(items: readonly T[], k: number, cap: number): T[][] {
  const out: T[][] = [];
  const walk = (start: number, acc: T[]): void => {
    if (out.length >= cap) return;
    if (acc.length === k) { out.push([...acc]); return; }
    for (let i = start; i < items.length; i++) walk(i + 1, [...acc, items[i] as T]);
  };
  walk(0, []);
  return out;
}

/** Round-robin merge, so a cap keeps variety across locations. */
/** Atoms reordered so the k-th atom of every option kind precedes the (k+1)-th of any kind. */
function byKindRank(atoms: readonly JsonObject[]): JsonObject[] {
  const rank = new Map<string, number>();
  return atoms.map((a, i) => { const k = JSON.stringify(a["option"] ?? null); const r = rank.get(k) ?? 0; rank.set(k, r + 1); return { a, r, i }; }).sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.a);
}

/** The first atom of each option kind, so a sub-action variant exists for every kind. */
function firstPerOption(atoms: readonly JsonObject[]): JsonObject[] {
  const seen = new Set<string>();
  return atoms.filter((a) => { const k = JSON.stringify(a["option"] ?? null); if (seen.has(k)) return false; seen.add(k); return true; });
}

function interleave<T>(lists: readonly (readonly T[])[]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i] as T);
  return out;
}

const domestic = (r: Ruleset): string[] => r.spaces.filter((x) => x.kind === "domestic").sort((a, b) => b.pop - a.pop || a.id.localeCompare(b.id)).map((x) => x.id);
const pop = (r: Ruleset, id: string): number => r.spaces.find((x) => x.id === id)?.pop ?? 0;
const level = (s: GameState, id: string): number => s.spaces[id]?.level ?? 0;
const avail = (s: GameState, piece: string): number => s.pools[piece]?.available ?? 0;
const landLinked = (r: Ruleset, id: string): boolean => !(r.spaces.find((x) => x.id === id)?.tags.includes("noLandLinks") ?? false);

interface Part { locations: string[]; perLocation: Record<string, JsonObject> }
/** `variant` names a sub-family (Civic Action, Agitate) with its own cap, so it is never crowded out. */
interface Plan extends Part { sa: (Part & { action: string; timing: "before" | "after" }) | null; subActions: JsonObject[]; variant?: string }

/** Sub-family of a plan: several locations, Europe, and the political sub-action, each capped separately. */
function variantOf(locations: readonly string[], perLocation: Readonly<Record<string, JsonObject>>, subActions: readonly JsonObject[]): string | null {
  const option = locations.length === 1 ? perLocation[locations[0] ?? ""]?.["option"] : undefined;
  const kind = locations.length > 1 ? "multi" : locations[0] === "europe" ? "europe" : typeof option === "string" && option !== "place" ? option : null;
  const parts = [kind, typeof subActions[0]?.["action"] === "string" ? subActions[0]["action"] : null].filter((x) => x !== null);
  return parts.length === 0 ? null : parts.join("+");
}
const plan = (locations: string[], perLocation: Record<string, JsonObject>, subActions: JsonObject[] = []): Plan => {
  const variant = variantOf(locations, perLocation, subActions);
  return { locations, perLocation, sa: null, subActions, ...(variant === null ? {} : { variant }) };
};

// ---------------------------------------------------------------- Operations

/** Civic Action spend that clears every block, then shifts `shifts` (rules 3.6.1). */
function civicSpend(s: GameState, loc: string, shifts: number): JsonObject {
  return { coercion: markers(s, loc, "coercion"), reception: markers(s, loc, "reception"), stateHarm: markers(s, loc, "stateHarm"), displacement: 0, shifts };
}
/** Agitation spend that clears every block, then shifts `shifts` (rules 3.6.2). */
function agitationSpend(s: GameState, loc: string, shifts: number): JsonObject {
  return { coercion: markers(s, loc, "coercion"), pkkHarm: markers(s, loc, "pkkHarm"), shifts };
}

/**
 * Families split by option, multi-location plans and sub-actions, each with its own cap.
 * Train: per space, mixes of Troops/Police (place), 1-2 Guards, or a Base; optional Civic Action
 * of 1 or 2 shifts in one Train space. Multi-space plans pair the highest-Pop eligible spaces.
 */
function trainPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const law = s.flags["law3175"] === true;
  const atoms = (loc: string): JsonObject[] => {
    const out: JsonObject[] = [];
    if (isTerrain(r, loc, "city") || count(s, loc, "stateBase") > 0) {
      for (const [troops, police] of [[2, 1], [1, 2], [3, 0], [0, 3], [1, 1], [0, 1], [2, 0], [1, 0], [0, 2]] as const) if (troops <= avail(s, "troops") && police <= avail(s, "police")) out.push({ option: "place", troops, police });
    }
    if (law && !isTerrain(r, loc, "city")) out.push({ option: "guards", count: 2 }, { option: "guards", count: 1 });
    if (!isTerrain(r, loc, "city") && count(s, loc, "police") >= 2) out.push({ option: "base" });
    return out;
  };
  const locs = domestic(r).filter((l) => atoms(l).length > 0);
  const civic = (loc: string): JsonObject[] => level(s, loc) >= 2 ? [] : [1, 2].filter((n) => level(s, loc) + n <= 2).map((n) => ({ action: "civicAction", space: loc, params: civicSpend(s, loc, n) }));
  const singles = locs.map((loc) => {
    // Every atom is offered; option kinds are separate capped families (cand-2: no per-space slice).
    const list = byKindRank(atoms(loc)).map((a) => plan([loc], { [loc]: a }));
    for (const a of firstPerOption(atoms(loc))) for (const c of civic(loc)) list.push(plan([loc], { [loc]: a }, [c]));
    return list;
  });
  const out = interleave(singles);
  if (!limited) {
    const most = Math.min(4, Math.floor(resources(r, s, "state") / param(r, "train.costPerSpace", "number")));
    for (let k = 2; k <= most; k++) {
      for (const set of combos(locs, k, 6 * wide)) {
        const per = Object.fromEntries(set.map((l) => [l, atoms(l)[0] ?? {}]));
        out.push(plan(set, per));
        for (const l of set.slice(0, 2)) for (const c of civic(l)) out.push(plan(set, per, [c]));
      }
    }
  }
  return out;
}

/** Garrison: activation in a space with Underground Guerrillas, with 0 or enough Police moved in. */
function garrisonPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const max = param(r, "garrison.maxPolice", "number");
  const targets = domestic(r).filter((l) => landLinked(r, l) && count(s, l, "guerrilla", "underground") > 0);
  const sources = domestic(r).filter((l) => landLinked(r, l) && count(s, l, "police") > 1);
  return interleave(targets.map((t) => {
    const need = count(s, t, "guerrilla", "underground") * (isTerrain(r, t, "mountain") ? 2 : 1) - count(s, t, "police") - count(s, t, "guards");
    // A plan that moves no Police must activate something (decision 18); else the engine refuses it.
    const out = terrainRate(r, t, count(s, t, "police") + count(s, t, "guards")) > 0 ? [plan([t], { [t]: { moves: [] } })] : [];
    const moves: JsonObject[] = [];
    let moved = 0;
    for (const from of sources.filter((x) => x !== t)) {
      if (moved >= Math.min(max, Math.max(1, need))) break;
      const n = Math.min(count(s, from, "police") - 1, max - moved, Math.max(1, need) - moved);
      if (n > 0) { moves.push({ from, count: n, ...(limited ? {} : { to: t }) }); moved += n; }
    }
    if (moves.length > 0) out.push(plan([t], { [t]: { moves } }));
    return out.slice(0, 2 * wide);
  }));
}

/** Sweep: each target with Underground Guerrillas, with no Troops moved, all adjacent, or half. */
function sweepPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const targets = domestic(r).filter((l) => landLinked(r, l) && count(s, l, "guerrilla", "underground") > 0);
  const movesInto = (t: string, share: number, used: Map<string, number>): JsonObject[] => neighbors(r, t).flatMap((from) => {
    const left = count(s, from, "troops") - (used.get(from) ?? 0);
    const n = Math.floor(left * share);
    if (n < 1 || r.spaces.find((x) => x.id === from)?.kind !== "domestic") return [];
    used.set(from, (used.get(from) ?? 0) + n);
    return [{ from, count: n }];
  });
  const out = interleave(targets.map((t) => [plan([t], { [t]: { moves: movesInto(t, 1, new Map()) } }), plan([t], { [t]: { moves: [] } }), plan([t], { [t]: { moves: movesInto(t, 0.5, new Map()) } })]));
  if (!limited) {
    const most = Math.min(3, Math.floor(resources(r, s, "state") / param(r, "sweep.costPerSpace", "number")));
    for (let k = 2; k <= most; k++) {
      for (const set of combos(targets, k, 4 * wide)) {
        const used = new Map<string, number>();
        out.push(plan(set, Object.fromEntries(set.map((t) => [t, { moves: movesInto(t, 1, used) }]))));
      }
    }
  }
  return out;
}

/** Assault: every space with an Active target, singly, all affordable together, and pairs. */
function assaultPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const targets = domestic(r).filter((l) => count(s, l, "guerrilla", "active") > 0 || (count(s, l, "pkkBase") > 0 && count(s, l, "guerrilla") === 0));
  const out = targets.map((t) => plan([t], { [t]: {} }));
  if (!limited) {
    const most = Math.floor(resources(r, s, "state") / param(r, "assault.costPerSpace", "number"));
    if (targets.length > 1 && most > 1) out.push(plan(targets.slice(0, most), {}));
    for (const pair of combos(targets, 2, 3 * wide)) out.push(plan(pair, {}));
  }
  return out;
}

/**
 * Rally: per location place (the limit, DEC-96) / base / flip, Europe +1, Academy extras; optional
 * Agitate (1 or 2 shifts) in one Rally space, two with Extra Agitate. Multi-location plans use the
 * best option per location.
 */
function rallyPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const open = (l: string): boolean => {
    const space = r.spaces.find((x) => x.id === l);
    if (space === undefined) return false;
    if (l === "europe") return true;
    if (space.kind === "external") { const p = postureOf(s, l); return p === "host" || p === "tolerant"; }
    return markers(s, l, "displacement") === 0 && !(isTerrain(r, l, "city") && level(s, l) > 0 && !space.tags.includes("rallyAtSupport"));
  };
  const atoms = (l: string): JsonObject[] => {
    if (l === "europe") return [{}];
    const out: JsonObject[] = [];
    const base = count(s, l, "pkkBase") > 0;
    const academy = l === "syria-bekaa" && s.modifiers.some((m) => m.id === "academy") ? 2 : 0; // literal-ok: Academy extra recruits (rules 5.2)
    // One place atom per space (D1 of plan 48): place resolves to the limit, so place at 1 is not listed.
    const place = { option: "place", ...(base && academy > 0 ? { extra: academy } : {}) };
    // DEC-105: a full Iran takes no place atom; flip adds no piece, so it stays (PR 221 review).
    const room = stackingRoom(r, s, l, "guerrilla") > 0;
    if (base && room) out.push(place);
    if (count(s, l, "guerrilla") >= 2 && l !== "western-cities" && l !== IRAN_BOX) out.push({ option: "base" }); // IR-11: no Rally Base in Iran
    if (!base && room) out.push(place);
    if (count(s, l, "guerrilla", "active") > 0) out.push({ option: "flip" });
    return out;
  };
  const locs = [...domestic(r), ...HOSTS, "europe"].filter((l) => open(l) && atoms(l).length > 0).sort((a, b) => Number(count(s, b, "pkkBase") > 0) - Number(count(s, a, "pkkBase") > 0));
  // Agitation meets the board after Rally placement (06 s4.1; DEC-97), as in the engine check.
  const placed = (p: Plan): GameState => rallyAgitationPosition(r, s, opCommand("pkk", limited ? "limitedOp" : "opOnly", "pkk.rally", p))?.state ?? s;
  const agitate = (l: string, board: GameState): JsonObject[] => !canAgitate(r, board, l, { rally: true }) ? [] : [1, 2].filter((n) => level(board, l) - n >= -2).map((n) => ({ action: "agitate", space: l, params: agitationSpend(board, l, n) }));
  const singles = locs.map((l) => {
    const list = byKindRank(atoms(l)).map((a) => plan([l], { [l]: a }));
    for (const a of firstPerOption(atoms(l))) for (const g of agitate(l, placed(plan([l], { [l]: a })))) list.push(plan([l], { [l]: a }, [g]));
    return list;
  });
  const out = interleave(singles);
  if (!limited) {
    const most = Math.min(4, resources(r, s, "pkk"));
    const ranked = [...locs].sort((a, b) => Number(count(s, b, "pkkBase") > 0) - Number(count(s, a, "pkkBase") > 0) || pop(r, b) - pop(r, a));
    for (let k = 2; k <= most; k++) {
      for (const set of combos(ranked.slice(0, 7), k, 5 * wide)) {
        const per = Object.fromEntries(set.map((l) => [l, atoms(l)[0] ?? {}]));
        out.push(plan(set, per));
        const after = placed(plan(set, per));
        const domesticSet = set.filter((l) => agitate(l, after).length > 0);
        for (const l of domesticSet.slice(0, 2)) out.push(plan(set, per, agitate(l, after).slice(-1)));
        const extra = s.modifiers.some((m) => m.id === "extra-agitate");
        if (extra && domesticSet.length >= 2) out.push(plan(set, per, domesticSet.slice(0, 2).flatMap((l) => agitate(l, after).slice(0, 1))));
      }
    }
  }
  return out;
}

/** March: into each destination from adjacent origins: all, Underground only, or groups of 3 (concealment). */
function marchPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const dests = [...domestic(r), ...HOSTS].filter((d) => landLinked(r, d) && neighbors(r, d).some((n) => count(s, n, "guerrilla") > 0));
  const variants = (d: string): JsonObject[][] => {
    const from = neighbors(r, d).filter((n) => count(s, n, "guerrilla") > 0);
    const all = from.map((f) => ({ from: f, count: count(s, f, "guerrilla") }));
    const under = from.filter((f) => count(s, f, "guerrilla", "underground") > 0).map((f) => ({ from: f, count: count(s, f, "guerrilla", "underground"), face: "underground" }));
    const small = from.map((f) => ({ from: f, count: Math.min(2, count(s, f, "guerrilla")) }));
    const keep = from.filter((f) => count(s, f, "guerrilla") > 1).map((f) => ({ from: f, count: count(s, f, "guerrilla") - 1 }));
    // DEC-105: trim the groups to the Guerrilla room in the destination (Iran holds at most 4).
    const fit = (moves: readonly JsonObject[]): JsonObject[] => {
      let room = stackingRoom(r, s, d, "guerrilla");
      return moves.flatMap((m) => { const n = Math.min(Number(m["count"]), room); room -= n; return n > 0 ? [{ ...m, count: n }] : []; });
    };
    const seen = new Set<string>();
    return [all, under, small, keep].map(fit).filter((m) => {
      const key = canonicalJson(m);
      if (m.length === 0 || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  const out = interleave(dests.map((d) => variants(d).map((moves) => plan([d], { [d]: { moves } }))));
  if (!limited) {
    for (const pair of combos(dests.filter((d) => r.spaces.find((x) => x.id === d)?.kind === "domestic"), 2, 8 * wide)) {
      const [a, b] = pair as [string, string];
      const fa = neighbors(r, a).filter((n) => count(s, n, "guerrilla") > 0);
      const fb = neighbors(r, b).filter((n) => count(s, n, "guerrilla") > 0 && !fa.includes(n));
      if (fa.length === 0 || fb.length === 0) continue;
      out.push(plan([a, b], { [a]: { moves: fa.map((f) => ({ from: f, count: count(s, f, "guerrilla") })) }, [b]: { moves: fb.map((f) => ({ from: f, count: count(s, f, "guerrilla") })) } }));
    }
  }
  return out;
}

/** Attack: each space with Guerrillas and State pieces, all affordable together, and pairs. */
function attackPlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const stateHere = (l: string): number => ["troops", "police", "guards", "stateBase"].reduce((n, p) => n + count(s, l, p), 0);
  const targets = [...domestic(r), ...ZONES].filter((l) => count(s, l, "guerrilla") > 0 && stateHere(l) > 0).sort((a, b) => count(s, b, "guerrilla") - count(s, a, "guerrilla"));
  const out = targets.flatMap((t) => [plan([t], { [t]: {} }), ...(count(s, t, "police") > 0 && count(s, t, "troops") > 0 ? [plan([t], { [t]: { prefer: "police" } })] : [])]);
  if (!limited) {
    const most = resources(r, s, "pkk");
    if (targets.length > 1 && most > 1) out.push(plan(targets.slice(0, most), {}));
    for (const pair of combos(targets, 2, 3 * wide)) out.push(plan(pair, {}));
  }
  return out;
}

/** Coerce: each eligible space, the two highest-Pop together, and all affordable. */
function coercePlans(r: Ruleset, s: GameState, limited: boolean, wide: number): Plan[] {
  const targets = domestic(r).filter((l) => level(s, l) >= 0 && count(s, l, "guerrilla", "underground") > 0);
  const out = targets.map((t) => plan([t], { [t]: {} }));
  if (!limited) {
    for (const pair of combos(targets, 2, 3 * wide)) out.push(plan(pair, {}));
    if (targets.length > 2) out.push(plan(targets, {}));
  }
  return out;
}

const OP_PLANS: Readonly<Record<string, (r: Ruleset, s: GameState, limited: boolean, wide: number) => Plan[]>> = {
  "state.train": trainPlans, "state.garrison": garrisonPlans, "state.sweep": sweepPlans, "state.assault": assaultPlans,
  "pkk.rally": rallyPlans, "pkk.march": marchPlans, "pkk.attack": attackPlans, "pkk.coerce": coercePlans,
};

/** Cross-Border variants: Sweep or Assault in one Iraqi zone with a lift from the `crossBorder.origins` spaces, in order (rules 4.2.2). */
function crossBorderPlans(r: Ruleset, s: GameState, op: string): Plan[] {
  if (op !== "state.sweep" && op !== "state.assault") return [];
  const lift = (n: number): JsonObject[] => {
    const out: JsonObject[] = [];
    let left = n;
    for (const from of crossBorderOrigins(r)) {
      const k = Math.min(left, count(s, from, "troops"));
      if (k > 0) { out.push({ from, count: k }); left -= k; }
    }
    return out;
  };
  return ZONES.flatMap((zone) => [0, 2, 3, 6].map((n) => { // literal-ok: lift sizes (none, small, hot pursuit limit, full lift)
    const moves = lift(n);
    return { ...plan([zone], { [zone]: op === "state.sweep" ? { moves: [] } : {} }), sa: { action: "state.cross-border", locations: [zone], perLocation: { [zone]: { moves } }, timing: "before" as const } };
  }));
}

/** SA variants for an Op plan (rules 4.0). Bounded: a few targets per SA, both timings where they differ. */
function saVariants(r: Ruleset, s: GameState, sa: string, base: Plan): Plan[] {
  const withSa = (action: string, locations: string[], perLocation: Record<string, JsonObject>, timing: "before" | "after"): Plan => ({ ...base, sa: { action, locations, perLocation, timing } });
  switch (sa) {
    case "state.air-mobility": {
      const dest = base.locations.find((l) => r.spaces.find((x) => x.id === l)?.kind === "domestic");
      if (dest === undefined) return [];
      const max = s.modifiers.some((m) => m.id === "strike-force") ? 6 : param(r, "airMobility.maxTroops", "number"); // literal-ok: Strike Force limit (rules 5.2)
      const sources = domestic(r).filter((l) => l !== dest && count(s, l, "troops") > 1).sort((a, b) => count(s, b, "troops") - count(s, a, "troops")).slice(0, 2);
      return sources.flatMap((from) => {
        const n = Math.min(max, count(s, from, "troops") - 1);
        return n < 1 ? [] : [withSa(sa, [from, dest], { [dest]: { moves: [{ from, count: n }] } }, "before")];
      });
    }
    case "state.diplomacy":
      return ["syria-bekaa", "kdp-zone", "europe", "puk-zone"].map((t) => withSa(sa, [t], {}, "after"));
    case "pkk.ambush": {
      const locs = base.locations.filter((l) => count(s, l, "guerrilla", "underground") > 0).slice(0, s.modifiers.some((m) => m.id === "ambush") ? 3 : 2); // literal-ok: Ambush Momentum limit (rules 5.2)
      return locs.length === 0 ? [] : [withSa(sa, locs, {}, "before")];
    }
    case "pkk.extort": {
      const ok = (l: string): boolean => count(s, l, "guerrilla", "underground") > 0 && (r.spaces.find((x) => x.id === l)?.kind === "domestic" ? pop(r, l) > 0 && markers(s, l, "displacement") === 0 : ["host", "tolerant"].includes(postureOf(s, l) ?? ""));
      const locs = [...domestic(r), ...PRESSURE_HOSTS].filter(ok);
      // Extort needs no Control (06 s5.2), so it can share a space with the Op. Also offer the set
      // outside the Op spaces: a lone Underground Guerrilla cannot serve both Coerce and Extort.
      // Before the Op, that set can also pay for it (DEC-16).
      const apart = locs.filter((l) => !base.locations.includes(l));
      const split = apart.length > 0 && apart.length < locs.length ? [withSa(sa, apart, {}, "after"), withSa(sa, apart, {}, "before")] : [];
      return locs.length === 0 ? [] : [withSa(sa, locs, {}, "after"), withSa(sa, locs, {}, "before"), ...split];
    }
    case "pkk.strike-collaborators": {
      if (s.flags["law3175"] !== true) return [];
      const locs = domestic(r).filter((l) => count(s, l, "guards") > 0 && count(s, l, "guerrilla", "underground") > 0).sort((a, b) => count(s, b, "guards") - count(s, a, "guards"));
      // Decision 10 (M-04): Strike Collaborators may go before or after the Operation.
      const one = (timing: "before" | "after"): Plan[] => locs.map((l) => withSa(sa, [l], { [l]: { guards: Math.min(2, count(s, l, "guards")) } }, timing));
      return [...one("before"), ...combos(locs, 2, 2).map((pair) => withSa(sa, pair, Object.fromEntries(pair.map((l) => [l, { guards: 1 }])), "before")), ...one("after")];
    }
    case "state.village-clearance": {
      // One Operation space: Mountain or Plain, Neutral or Opposition, no Displacement (rules 4.2.4). Every Reception space (tag receptionTarget).
      const locs = base.locations.filter((l) => r.spaces.find((x) => x.id === l)?.kind === "domestic" && isTerrain(r, l, "mountain", "plain") && level(s, l) <= 0 && markers(s, l, "displacement") === 0);
      return locs.flatMap((l) => r.spaces.filter((x) => x.tags.includes("receptionTarget")).map((x) => x.id).flatMap((reception) => (["after", "before"] as const).map((timing) => withSa(sa, [l], { [l]: { reception } }, timing))));
    }
    case "state.covert-action": {
      // Any space with State Control, Police, an Underground Guerrilla and no Office (rules 4.2.5). It need not be an Operation space.
      const locs = domestic(r).filter((l) => controlOf(r, s, l) === "state" && count(s, l, "police") > 0 && count(s, l, "guerrilla", "underground") > 0 && markers(s, l, "office") === 0).slice(0, 3); // literal-ok: bounded targets per plan
      return locs.flatMap((l) => (["before", "after"] as const).map((timing) => withSa(sa, [l], {}, timing)));
    }
    case "pkk.host-pressure":
      return PRESSURE_HOSTS.filter((h) => count(s, h, "guerrilla") + count(s, h, "pkkBase") > 0).flatMap((h) => [withSa(sa, [h], {}, "before"), withSa(sa, [h], {}, "after")]);
    default:
      return [];
  }
}

function opCommand(faction: FactionId, box: string, op: string, p: Plan): AnyCommand {
  return { type: "ChooseOperation", faction, box, plan: { op, locations: p.locations, perLocation: p.perLocation, sa: p.sa, subActions: p.subActions } };
}

// ---------------------------------------------------------------- Events

/** Answers to try for one question. Bounded: counts at most 5 values; space sets at most 8 subsets. */
function answers(r: Ruleset, s: GameState, q: Question, wide: number): JsonValue[] {
  switch (q.kind) {
    case "option":
      return [...q.options];
    case "count": {
      const all = Array.from({ length: q.max - q.min + 1 }, (_, i) => q.min + i);
      return all.length <= 5 * wide ? all : [q.min, q.max, Math.floor((q.min + q.max) / 2), q.min + 1, q.max - 1];
    }
    case "spaces": {
      const ranked = [...q.options].sort((a, b) => pop(r, b) - pop(r, a));
      const out: JsonValue[] = [];
      for (let k = q.max; k >= q.min && out.length < 8 * wide; k--) for (const set of combos(ranked, k, 4 * wide)) out.push(set);
      return out;
    }
    case "plan": {
      const op = q.action ?? "";
      const plans = (OP_PLANS[op]?.(r, s, false, wide) ?? []).slice(0, 8 * wide);
      const sa = q.sa;
      return [null, ...plans.flatMap((p): JsonValue[] => {
        const part = { locations: p.locations, perLocation: p.perLocation };
        if (sa === undefined) return [part];
        const v = saVariants(r, s, sa, p).map((x) => x.sa);
        // The plain plan is for an optional SA (Area Domination Village Clearance); validation drops it where the SA is required.
        return [part, ...(v.length === 0 ? [{ ...part, sa: { locations: p.locations, perLocation: {} } }] : v.map((x) => ({ ...part, sa: { locations: x?.locations ?? [], perLocation: x?.perLocation ?? {} } })))];
      })];
    }
  }
}

/** Expand an Event command through its questions, depth first, keeping every legal completion. */
function eventCompletions(engine: Engine, r: Ruleset, s: GameState, command: AnyCommand, wide: number, limit: number): AnyCommand[] {
  const out: AnyCommand[] = [];
  let nodes = 0;
  const walk = (current: AnyCommand): void => {
    if (out.length >= limit || nodes++ > 60 * wide) return;
    const [first] = engine.validate(r, s, current).violations;
    const prior = Array.isArray(current["answers"]) ? (current["answers"] as JsonValue[]) : [];
    if (first === undefined) {
      out.push(current);
      return;
    }
    if (first.code !== "needsAnswer" || first.question === undefined) return;
    // Plan the answer on the board after the earlier answers (a Sweep may expose targets for the next action).
    for (const a of answers(r, engine.questionState(r, s, current) ?? s, first.question, wide)) walk({ ...current, answers: [...prior, a] });
  };
  walk(command);
  return out;
}

// ---------------------------------------------------------------- Propaganda

/**
 * One space's spending option: `gain` is Pop per level shifted, `harm` the own Harm markers
 * removed, `opp` the opponent's Harm markers removed, `exposed` whether the opponent can shift
 * the space back in a later Propaganda phase.
 */
interface Spend { readonly loc: string; readonly cost: number; readonly gain: number; readonly harm: number; readonly opp: number; readonly exposed: boolean; readonly params: JsonObject }
interface Allocation { readonly cost: number; readonly gain: number; readonly safe: number; readonly harm: number; readonly opp: number; readonly exposure: string; readonly picks: readonly Spend[] }

/** Harm markers above the limit for a faction (rules 7.3: each costs 2 final margin). */
function excessHarm(r: Ruleset, s: GameState, keys: readonly string[]): number {
  return Math.max(0, r.spaces.reduce((n, x) => n + keys.reduce((m, k) => m + markers(s, x.id, k), 0), 0) - param(r, "harm.limit", "number"));
}

/**
 * Exact search over every combination of at most one option per space within `budget` (cand-4).
 * Harm value is capped over the whole allocation: 2 margin per own excess marker removed, minus 2
 * per opponent excess marker removed (rules 7.3). Kept: allocations no other beats on cost, value
 * and Harm removed (lower Harm breaks tied margins), and the same over value the opponent cannot
 * reverse. Up to three allocations per search state that gain in different exposed spaces are kept,
 * because a resource-limited reply can reverse equal gains differently (cand-5). Best first, so a
 * family cap prunes the weakest allocations.
 */
function allocations(options: readonly (readonly Spend[])[], budget: number, excess: number, oppExcess: number): Spend[][] {
  // Per (cost, harm, opp): the best allocations by gain with distinct exposed shifts (ties kept,
  // cand-5), and the best allocation by unexposed gain.
  const TIES = 3; // literal-ok: bounded tie set per search state
  let states = new Map<string, { byGain: Allocation[]; bySafe: Allocation }>();
  const empty: Allocation = { cost: 0, gain: 0, safe: 0, harm: 0, opp: 0, exposure: "", picks: [] };
  states.set("0|0|0", { byGain: [empty], bySafe: empty });
  const better = (list: readonly Allocation[], a: Allocation): Allocation[] => {
    if (list.some((x) => x.exposure === a.exposure && x.gain >= a.gain)) return [...list];
    return [...list.filter((x) => x.exposure !== a.exposure), a].sort((x, y) => y.gain - x.gain).slice(0, TIES);
  };
  for (const space of options) {
    const next = new Map(states);
    for (const { byGain, bySafe } of states.values()) {
      for (const from of new Set([...byGain, bySafe])) {
        for (const o of space) {
          if (from.cost + o.cost > budget) continue;
          const a: Allocation = { cost: from.cost + o.cost, gain: from.gain + o.gain, safe: from.safe + (o.exposed ? 0 : o.gain), harm: from.harm + o.harm, opp: from.opp + o.opp, exposure: o.exposed && o.gain > 0 ? `${from.exposure}${o.loc}:${String(o.gain)};` : from.exposure, picks: [...from.picks, o] };
          const key = `${String(a.cost)}|${String(a.harm)}|${String(a.opp)}`;
          const old = next.get(key);
          if (old === undefined) { next.set(key, { byGain: [a], bySafe: a }); continue; }
          next.set(key, { byGain: better(old.byGain, a), bySafe: a.safe > old.bySafe.safe ? a : old.bySafe });
        }
      }
    }
    states = next;
  }
  const harmValue = (a: Allocation): number => 2 * Math.min(excess, a.harm) - 2 * Math.min(oppExcess, a.opp); // literal-ok: rules 7.3
  const pareto = (all: readonly Allocation[], value: (a: Allocation) => number): Allocation[] => {
    const sorted = [...all].sort((a, b) => value(b) - value(a) || b.harm - a.harm || a.cost - b.cost);
    return sorted.filter((a) => !sorted.some((b) => b !== a && b.cost <= a.cost && value(b) >= value(a) && b.harm >= a.harm && (b.cost < a.cost || value(b) > value(a) || b.harm > a.harm)));
  };
  const entries = [...states.values()];
  const byGain = pareto(entries.flatMap((e) => e.byGain), (a) => a.gain + harmValue(a));
  const bySafe = pareto(entries.map((e) => e.bySafe), (a) => a.safe + harmValue(a));
  return interleave([byGain, bySafe]).map((a) => [...a.picks]);
}

/** Removal-only options: every split of the space's removable markers (`cost` per marker kind). */
function removals(loc: string, base: JsonObject, kinds: readonly (readonly [string, number, number, "harm" | "opp"])[]): Spend[] {
  let out: { cost: number; harm: number; opp: number; params: JsonObject }[] = [{ cost: 0, harm: 0, opp: 0, params: base }];
  for (const [key, have, cost, side] of kinds) out = out.flatMap((x) => Array.from({ length: have + 1 }, (_, n) => ({ cost: x.cost + n * cost, harm: x.harm + (side === "harm" ? n : 0), opp: x.opp + (side === "opp" ? n : 0), params: { ...x.params, [key]: n } })));
  return out.filter((x) => x.cost > 0).map((x) => ({ loc, gain: 0, exposed: false, ...x }));
}

/** Civic Action phase: State-Controlled spaces with Troops and Police; shifts clear every block (rules 3.6.1). */
function civicChoices(r: Ruleset, s: GameState): JsonObject[] {
  const cap = Math.min(Math.floor(Number(s.tracks["legitimacy"]) / param(r, "civicAction.capDivisor", "number")), resources(r, s, "state"));
  const options = domestic(r).filter((l) => controlOf(r, s, l) === "state" && count(s, l, "troops") > 0 && count(s, l, "police") > 0).map((l): Spend[] => [
    ...[1, 2].filter((n) => level(s, l) + n <= 2).map((n): Spend => {
      const params = civicSpend(s, l, n);
      const cost = Number(params["coercion"]) + Number(params["reception"]) + 3 * Number(params["stateHarm"]) + 2 * n; // literal-ok: rules 3.6.1 costs, checked by validation
      // A PKK Base lets the PKK shift the space back in a later Agitation phase.
      return { loc: l, cost, gain: n * pop(r, l), harm: Number(params["stateHarm"]), opp: Number(params["coercion"]), exposed: count(s, l, "pkkBase") > 0, params };
    }),
    ...removals(l, { coercion: 0, reception: 0, stateHarm: 0, displacement: 0, shifts: 0 }, [["stateHarm", markers(s, l, "stateHarm"), 3, "harm"]]), // literal-ok: rules 3.6.1 redress cost
  ]);
  return allocations(options, cap, excessHarm(r, s, ["stateHarm"]), excessHarm(r, s, ["coercion", "pkkHarm"])).map((picks) => ({ spaces: Object.fromEntries(picks.map((p) => [p.loc, p.params])) }));
}

/** Agitation phase: domestic spaces with a PKK Base or PKK Control (DEC-97); shifts clear every block (rules 3.6.2). */
function agitationChoices(r: Ruleset, s: GameState): JsonObject[] {
  const options = r.spaces.map((x) => x.id).filter((l) => canAgitate(r, s, l, { rally: false })).map((l): Spend[] => [
    ...[1, 2].filter((n) => level(s, l) - n >= -2).map((n): Spend => {
      const params = agitationSpend(s, l, n);
      return { loc: l, cost: Number(params["coercion"]) + 2 * Number(params["pkkHarm"]) + n, gain: n * pop(r, l), harm: Number(params["coercion"]) + Number(params["pkkHarm"]), opp: 0, exposed: false, params }; // literal-ok: rules 3.6.2 redress cost
    }),
    ...removals(l, { coercion: 0, pkkHarm: 0, shifts: 0 }, [["coercion", markers(s, l, "coercion"), 1, "harm"], ["pkkHarm", markers(s, l, "pkkHarm"), 2, "harm"]]), // literal-ok: rules 3.6.2 redress cost
  ]);
  return allocations(options, resources(r, s, "pkk"), excessHarm(r, s, ["coercion", "pkkHarm"]), 0).map((picks) => ({ spaces: Object.fromEntries(picks.map((p) => [p.loc, p.params])) }));
}

/** Upkeep shortfall: remove the fewest Guards, from low-Pop spaces first or from crowded spaces first. */
function upkeepChoices(r: Ruleset, s: GameState): JsonObject[] {
  const per = param(r, "upkeep.guardsPerResource", "number");
  const spaces = domestic(r).filter((l) => count(s, l, "guards") > 0);
  const total = spaces.reduce((n, l) => n + count(s, l, "guards"), 0);
  const keep = Math.min(total, resources(r, s, "state") * per);
  return [[...spaces].reverse(), [...spaces].sort((a, b) => count(s, b, "guards") - count(s, a, "guards"))].map((order) => {
    let remove = total - keep;
    const out: Record<string, number> = {};
    for (const l of order) { const n = Math.min(remove, count(s, l, "guards")); if (n > 0) { out[l] = n; remove -= n; } }
    return { removeGuards: out };
  });
}

/** State Redeploy: required Iraqi exits to each legal destination, plus optional consolidation. */
function stateRedeployChoices(r: Ruleset, s: GameState): JsonObject[] {
  const dests = domestic(r).filter((l) => isTerrain(r, l, "city") || count(s, l, "stateBase") > 0);
  const exits = (to: string): JsonObject[] => ZONES.filter((z) => count(s, z, "troops") > 0).map((z) => ({ from: z, to, count: count(s, z, "troops") }));
  const threatened = [...dests].sort((a, b) => neighbors(r, b).reduce((n, x) => n + count(s, x, "guerrilla"), 0) - neighbors(r, a).reduce((n, x) => n + count(s, x, "guerrilla"), 0));
  const out: JsonObject[] = dests.slice(0, 4).map((d) => ({ troops: exits(d), police: [] }));
  const front = threatened[0];
  if (front !== undefined) {
    const spare = dests.filter((d) => d !== front && count(s, d, "troops") > 2).map((d) => ({ from: d, to: front, count: count(s, d, "troops") - 2 }));
    out.push({ troops: [...exits(front), ...spare], police: [] });
  }
  const needPolice = domestic(r).filter((l) => controlOf(r, s, l) === "state" && count(s, l, "police") === 0);
  const extraPolice = domestic(r).filter((l) => count(s, l, "police") > 2);
  if (needPolice.length > 0 && extraPolice.length > 0) out.push({ troops: exits(dests[0] ?? "diyarbakir-city"), police: needPolice.slice(0, extraPolice.length).map((to, i) => ({ from: extraPolice[i] ?? "", to, count: 1 })) });
  return out;
}

/** PKK Redeploy: none, or Guerrillas into adjacent PKK Base spaces (domestic Bases first). */
function pkkRedeployChoices(r: Ruleset, s: GameState): JsonValue[] {
  const bases = [...domestic(r), ...HOSTS].filter((l) => count(s, l, "pkkBase") > 0);
  const moves = (only: (from: string) => boolean): JsonObject[] => {
    const used = new Set<string>();
    // DEC-105: Iran holds at most 4 Guerrillas, so the routes into it share its room.
    const room = new Map(bases.map((b) => [b, stackingRoom(r, s, b, "guerrilla")]));
    return bases.flatMap((b) => neighbors(r, b).filter((f) => !used.has(f) && count(s, f, "pkkBase") === 0 && count(s, f, "guerrilla") > 0 && only(f)).flatMap((f) => {
      const n = Math.min(count(s, f, "guerrilla"), room.get(b) ?? 0);
      if (n < 1) return [];
      used.add(f);
      room.set(b, (room.get(b) ?? 0) - n);
      return [{ from: f, to: b, count: n }];
    }));
  };
  const external = (f: string): boolean => r.spaces.find((x) => x.id === f)?.kind === "external";
  // Decision 22 (m-24): Guerrillas in a space with no land links go to any domestic Base, here the first one.
  const home = bases.find((b) => r.spaces.find((x) => x.id === b)?.kind === "domestic");
  const exits: JsonObject[] = home === undefined ? [] : domestic(r).filter((f) => !landLinked(r, f) && count(s, f, "guerrilla") > 0).map((f) => ({ from: f, to: home, count: count(s, f, "guerrilla") }));
  return [[], moves(() => true), moves(external), moves((f) => !external(f)), ...(exits.length > 0 ? [[...moves(() => true), ...exits], exits] : [])];
}

/** Legal Politics, State answers (rules 8.5, 8.6): nothing, a closure filing, accepting or leaving a ceasefire. Empty when the phase does nothing. */
function stateLegalChoices(r: Ruleset, s: GameState): JsonObject[] {
  if (s.tracks["legalSpace"] === "absent") return [];
  const ceasefire = ceasefireOptions(r, s);
  const steps: JsonObject[] = [...(ceasefire.accept ? [{ ceasefire: { accept: true } }] : []), ...(ceasefire.leave ? [{ ceasefire: { leave: { state: true } } }] : [])];
  const filing: JsonObject[] = closureViolations(r, s).length === 0 ? [{ closureFiling: true }] : [];
  return [{}, ...filing, ...steps, ...filing.flatMap((f) => steps.map((c) => ({ ...f, ...c })))];
}

/** Legal Politics, PKK answers on top of the State's: end its Declared ceasefire, or leave Reciprocal Restraint. */
function pkkLegalChoices(s: GameState, state: JsonObject): JsonObject[] {
  if (s.tracks["legalSpace"] === "absent") return [];
  const chosen = asObject(state["ceasefire"]) ?? {};
  const extend = (more: JsonObject): JsonObject => ({ ...state, ceasefire: { ...chosen, ...more } });
  // Step 1 runs first (rules 8.6): an accepted declaration is Reciprocal Restraint at step 2, which the PKK may leave.
  const restraint = s.tracks["ceasefire"] === "reciprocalRestraint" || (s.tracks["ceasefire"] === "declared" && chosen["accept"] === true);
  if (restraint) return asObject(chosen["leave"])?.["state"] === true ? [state] : [state, extend({ leave: { pkk: true } })];
  return s.tracks["ceasefire"] === "declared" ? [state, extend({ pkkEnd: true })] : [state];
}

/**
 * A player-built command (doc 49 s10), validated on the live state. It need not be in the capped
 * generated set. An illegal command is a player error, as an unknown candidate ID is.
 */
export function directCandidate(engine: Engine, ruleset: Ruleset, state: GameState, id: string, command: AnyCommand): Candidate {
  const [violation] = engine.validate(ruleset, state, command).violations;
  if (violation !== undefined) throw new Error(`player command ${id} is illegal: ${violation.code} ${violation.message}`);
  return { id, family: id.split(":")[0] ?? "direct", command };
}

// ---------------------------------------------------------------- assembly

/** Every candidate for the decision, validated on `s`. */
export function generateCandidates(engine: Engine, r: Ruleset, s: GameState, kind: DecisionKind, faction: FactionId, options: GeneratorOptions = DEFAULT_OPTIONS): CandidateSet {
  const wide = options.broad ? 4 : 1;
  const cap = options.familyCap * wide;
  const families: Record<string, FamilyStats> = {};
  const rejected: { family: string; code: string }[] = [];
  const kept: Candidate[] = [];
  const seen = new Set<string>();
  const offer = (family: string, commands: readonly AnyCommand[], prevalidated = false): void => {
    const stats = (families[family] ??= { proposed: 0, rejected: 0, pruned: 0, retained: 0 });
    for (const command of commands) {
      const key = canonicalJson(command);
      if (seen.has(key)) continue;
      seen.add(key);
      stats.proposed++;
      if (stats.retained >= cap) { stats.pruned++; continue; }
      const v = prevalidated ? null : engine.validate(r, s, command);
      if (v !== null && !v.ok) {
        stats.rejected++;
        if (rejected.length < 10) rejected.push({ family, code: v.violations[0]?.code ?? "unknown" }); // literal-ok: diagnostic sample size
        continue;
      }
      stats.retained++;
      kept.push({ id: `${family}#${canonicalHash(command).slice(0, 10)}`, family, command });
    }
  };
  const propaganda = (phase: string, choice: JsonObject): AnyCommand => ({ type: "PropagandaChoice", phase, choice });

  if (kind === "card") {
    const boxes = legalBoxes(r, s, faction);
    if (boxes.includes(BOX.pass)) offer("pass", [{ type: "Pass", faction }]);
    if (faction === "pkk" && boxes.includes(BOX.limitedOp)) offer("ceasefire:declare", [{ type: "DeclareCeasefire", faction }]);
    const card = s.deck.currentCard === null ? undefined : r.cards[s.deck.currentCard];
    if (boxes.includes(BOX.event) && card !== undefined) {
      for (const side of ["unshaded", "shaded"] as const) if (card[side] !== null) offer(`event:${side}`, eventCompletions(engine, r, s, { type: "ChooseEvent", faction, side, answers: [] }, wide, cap), true);
    }
    for (const box of [BOX.limitedOp, BOX.opOnly, BOX.opSa]) {
      if (!boxes.includes(box)) continue;
      for (const op of Object.keys(OP_PLANS).filter((id) => actionHandlers[id]?.faction === faction)) {
        const plans = OP_PLANS[op]?.(r, s, box === BOX.limitedOp, wide) ?? [];
        const byVariant = (prefix: string): void => {
          for (const variant of new Set(plans.map((p) => p.variant))) offer(`${prefix}${variant === undefined ? "" : `/${variant}`}@${box}`, plans.filter((p) => p.variant === variant).map((p) => opCommand(faction, box, op, p)));
        };
        if (box !== BOX.opSa) { byVariant(`op:${op}`); continue; }
        if (!boxes.includes(BOX.opOnly)) byVariant(`op:${op}`);
        for (const sa of Object.values(actionHandlers).filter((h) => h.kind === "sa" && h.faction === faction && (h.accompanies === "any" || h.accompanies.includes(op)))) {
          const variants = sa.id === "state.cross-border" ? crossBorderPlans(r, s, op) : plans.slice(0, 6 * wide).flatMap((p) => saVariants(r, s, sa.id, p));
          offer(`op:${op}+${sa.id}@${box}`, variants.map((p) => opCommand(faction, box, op, p)));
        }
      }
    }
  } else if (kind === "pivotal") {
    const id = s.pending?.id ?? "";
    offer("pivotal:decline", [{ type: "ResolveDecision", decisionId: id, answer: "decline" }]);
    const max = param(r, "argk.maxPlace", "number");
    const bases = [...domestic(r), ...HOSTS].filter((l) => count(s, l, "pkkBase") > 0);
    const n = Math.min(max, avail(s, "guerrilla"));
    const spreads: Record<string, number>[] = [...bases.map((b) => ({ [b]: n })), ...combos(bases, 2, 6 * wide).map(([a, b]) => ({ [a ?? ""]: Math.ceil(n / 2), [b ?? ""]: Math.floor(n / 2) })), Object.fromEntries(bases.slice(0, n).map((b) => [b, 1]))];
    // ARGK Formed allocates recruits; every other offered Pivotal runs its card text with answers (rules 5.3).
    for (const card of (s.pending?.answers ?? []).flatMap((a) => { const c = asObject(a)?.["card"]; return typeof c === "string" ? [c] : []; })) {
      if (card === ARGK) offer("pivotal:play", spreads.map((placements) => ({ type: "PlayPivotal", faction, card, placements: Object.fromEntries(Object.entries(placements).filter(([, v]) => v > 0)) })));
      else offer(`pivotal:play:${card}`, eventCompletions(engine, r, s, { type: "PlayPivotal", faction, card, answers: [] }, wide, cap), true);
    }
  } else if (kind === "resume") {
    const resume = s.pending?.resume;
    if (resume !== undefined) offer(`resume:${resume.op}`, (OP_PLANS[resume.op]?.(r, s, resume.box === BOX.limitedOp, wide) ?? []).map((p) => opCommand(faction, resume.box, resume.op, p)));
  } else if (kind === "upkeep") {
    offer("propaganda:upkeep", upkeepChoices(r, s).map((c) => propaganda("upkeep", c)));
  } else if (kind === "legitimacy") {
    offer("propaganda:legitimacy", [{ type: "Advance" }, ...emergencyMoves(r, s).map((step) => propaganda("legitimacy", { emergencyStep: step }))]);
  } else if (kind === "legalPoliticsState" || kind === "legalPoliticsPkk") {
    const choices = kind === "legalPoliticsState" ? stateLegalChoices(r, s) : pkkLegalChoices(s, options.stateLegalPolitics ?? {});
    offer("propaganda:legalPolitics", choices.map((c) => (Object.keys(c).length === 0 ? { type: "Advance" } : propaganda("legalPolitics", c))));
  } else if (kind === "civicAction") {
    offer("propaganda:civicAction", civicChoices(r, s).map((c) => propaganda("civicAction", c)));
  } else if (kind === "agitation") {
    offer("propaganda:agitation", agitationChoices(r, s).map((c) => propaganda("agitation", c)));
  } else if (kind === "redeployState") {
    offer("redeploy:state", stateRedeployChoices(r, s).map((c) => propaganda("redeploy", { ...c, guerrilla: [] })));
  } else {
    const base = options.stateRedeploy ?? { troops: [], police: [] };
    offer("redeploy:pkk", pkkRedeployChoices(r, s).map((g) => propaganda("redeploy", { ...base, guerrilla: g })));
  }
  return { kind, faction, candidates: kept, families, rejected };
}
