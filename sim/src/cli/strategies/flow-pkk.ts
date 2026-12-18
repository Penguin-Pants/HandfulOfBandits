// P-FLOW@2: the flowchart PKK bot of doc 49 s6 (GMT Non-Player style). No search, no weights:
// numbered rows, run in order, each done as far as the engine allows. Every command is built by
// the sheet and validated on a public projection (doc 49 s10: `Choice.command`). The node path of
// the choice (for example `P2>rally`) goes in the decision notes, so "Why?" can name the row.
//
// Owner answers of 2026-12-05 (doc 49 s13.5): check rows as FB-6 (FB-7), keep-back on every action
// that activates a Guerrilla (FB-8), ceasefire rows as written with no breach outside the check rows
// (FB-9). Not built (doc 49 s13.4): the Deny row, card questions, Host Pressure before the Operation.
// @2 (doc 49 s14.6, FB-11): P1 fires only where 6 or more Guerrillas attack; @1 also fired on Ambush
// and on 3+ Guerrillas with no Troops, and lost 24 of 50 to S-CON@4 against 43 of 50 for @2.
import type { AnyCommand, Card, CardEffect, FactionId, GameState, JsonObject, Ruleset } from "../../engine/core/types.ts";
import { param } from "../../engine/core/params.ts";
import { neighbors } from "../../engine/core/terms.ts";
import { modifierLimit } from "../../engine/core/modifiers.ts";
import { stackingRoom } from "../../engine/core/effects/common.ts";
import { applyEffect } from "../../engine/core/effects/index.ts";
import { derive } from "../../engine/coin/derive.ts";
import { MOD } from "../../engine/coin/modifiers.ts";
import { restraintEffect } from "../../engine/coin/ceasefire.ts";
import { checkStandings } from "../../engine/coin/victory.ts";
import { adjacent, controlOf, count, isTerrain, markers, resources, terrainRate } from "../../engine/coin/ops/common.ts";
import { postureOf, rallyGuerrillasOpen } from "../../engine/coin/ops/common-pkk.ts";
import { FLAG, HOST_OF, IRAN_BOX, MARKER } from "../../engine/coin/ops/ids.ts";
import { agitationCost, agitationShiftRoom, canAgitate, type AgitationSpend } from "../../engine/coin/ops/pkk/agitation.ts";
import { rallyPlaceLimit, rallyPlacement, rallySpaceViolations } from "../../engine/coin/ops/pkk/rally.ts";
import type { ActionOptions } from "../../engine/coin/ops/action.ts";
import { BOX, legalBoxes } from "../../engine/coin/sequence/ct.ts";
import type { Candidate } from "../candidates.ts";
import type { DecisionRequest, ObservationPlayer, SearchContext } from "../players.ts";
import { asObj, choiceOf, firstOf, FlowSheet, flowPlayer, str, tieIndex, type Move, type SaPart } from "./flow-common.ts";

const ID = "P-FLOW";
const VERSION = 2;
const ARGK = "DK-015";
const SERHILDAN = "DK-054";
type PkkOp = "pkk.rally" | "pkk.march" | "pkk.attack" | "pkk.coerce";
/** onEmpty links (doc 49 s6.4): Rally falls to March; March, Attack and Coerce fall to Rally or March. */
const ON_EMPTY: Readonly<Record<PkkOp, PkkOp>> = { "pkk.rally": "pkk.march", "pkk.march": "pkk.rally", "pkk.attack": "pkk.march", "pkk.coerce": "pkk.march" };
/** Harm guard (doc 49 s6.1): no Coerce or Strike Collaborators if PKK Harm would go above 5. */
const HARM_GUARD = 5; // literal-ok: doc 49 s6.1
const NO_SPEND: AgitationSpend = { coercion: 0, pkkHarm: 0, shifts: 0 };
const OPTIONS: ActionOptions = { faction: "pkk", limited: false, free: false, constraints: {}, op: null, sa: null, opLocations: [], saLocations: [], subActions: [] };

/** The board after an Extort: 1 Guerrilla activated and the gain added in each space (06 s5.2), by the core primitives. */
function extorted(r: Ruleset, g: GameState, sa: SaPart): GameState {
  const track = r.factions.find((f) => f.id === "pkk")?.resourcesTrack ?? null;
  let s = g;
  for (const space of sa.locations) {
    s = applyEffect(r, s, { type: "setPieceState", piece: "guerrilla", space, from: "underground", to: "active", count: 1, ruleRef: "06 s5.2", assumptionRef: null }).state;
    if (track !== null) s = applyEffect(r, s, { type: "adjustTrack", track, delta: param(r, "extort.gain", "number"), ruleRef: "06 s5.2", assumptionRef: null }).state;
  }
  return s;
}

/** The PKK sheet on one public projection of the board. */
export class PkkSheet extends FlowSheet {
  /**
   * A funded sheet plans on the board after an Extort that goes before the Operation and pays for it (DEC-16). Its
   * commands carry that Extort and are checked on the real board. Used only when no Op + SA plan is affordable without it.
   */
  private readonly funded: { readonly base: GameState; readonly sa: SaPart } | null;
  constructor(req: DecisionRequest, ctx: SearchContext, funded: { readonly base: GameState; readonly sa: SaPart } | null = null) {
    super(req, ctx, funded === null ? null : extorted(ctx.ruleset, funded.base, funded.sa));
    this.funded = funded;
  }
  override legal = (command: AnyCommand): boolean => this.ctx.engine.validate(this.r, this.funded?.base ?? this.s, command).ok;
  override op(box: string, op: string, locations: string[], perLocation: Record<string, JsonObject>, sa: SaPart | null = null, subActions: JsonObject[] = []): AnyCommand {
    return super.op(box, op, locations, perLocation, sa ?? (box === BOX.opSa ? (this.funded?.sa ?? null) : null), subActions);
  }
  // ------------------------------------------------------------ board reads
  get res(): number { return resources(this.r, this.s, "pkk"); }
  private harmNow: number | null = null;
  get harm(): number { return (this.harmNow ??= derive(this.r, this.s).harm["pkk"] ?? 0); }
  /** Phase (doc 49 s6.1): Build in C1 to C3, Convert in C4 and C5, and from the 9th card of any Campaign whose Propaganda round is the final one. */
  get convert(): boolean {
    const finalRound = this.r.scenarios[this.s.meta.scenarioId]?.finalRound ?? 0;
    return this.campaign >= 4 || (this.late && this.s.turn.propagandaRound + 1 >= finalRound); // literal-ok: doc 49 s6.1; propagandaRound counts the rounds done
  }
  isDomestic = (l: string): boolean => this.r.spaces.find((x) => x.id === l)?.kind === "domestic";
  under = (l: string): number => this.pieces(l, "guerrilla", "underground");
  active = (l: string): number => this.pieces(l, "guerrilla", "active");
  guerrillas = (l: string): number => this.pieces(l, "guerrilla");
  bases = (l: string): number => this.pieces(l, "pkkBase");
  /** Troops, Police and Guards: the pieces a Sweep or Garrison activates with (rules 3.2.2, 3.2.3). */
  cubesOn = (g: GameState, l: string): number => count(g, l, "troops") + count(g, l, "police") + count(g, l, "guards");
  statePieces = (l: string): number => this.cubesOn(this.s, l) + this.pieces(l, "stateBase");
  /** Counted pieces of one faction in a space (Control, rules 1.3.1). */
  side = (g: GameState, l: string, f: FactionId): number => this.r.pieces.filter((p) => p.countsForControl && p.faction === f).reduce((n, p) => n + count(g, l, p.id), 0);
  /** Keep-back (doc 49 s6.1, FB-8): Underground Guerrillas that stay in a domestic Base space; 2 where State pieces there can activate one. */
  keepOn(g: GameState, l: string): number {
    if (!this.isDomestic(l) || count(g, l, "pkkBase") === 0) return 0;
    return terrainRate(this.r, l, this.cubesOn(g, l)) >= 1 ? 2 : 1;
  }
  /** Underground Guerrillas that an action may move or activate (FB-8: every activation). */
  spareOn = (g: GameState, l: string): number => Math.max(0, count(g, l, "guerrilla", "underground") - this.keepOn(g, l));
  keep = (l: string): number => this.keepOn(this.s, l);
  spare = (l: string): number => this.spareOn(this.s, l);
  /** Shifts the next Agitation can make, for the reserve from the 9th card (doc 49 s6.1, max 4). */
  get plannedShifts(): number {
    return Math.min(4, this.domestic.filter((l) => canAgitate(this.r, this.s, l, { rally: false })).reduce((n, l) => n + Math.min(2, agitationShiftRoom(this.r, this.s, l)), 0)); // literal-ok: doc 49 s6.1 max 4; 2 shifts a space (rules 3.6.2)
  }
  /** The 2/3 rule (doc 49 s6.1): from the 9th card keep 1 Resource per planned Agitation shift. */
  get spend(): number { return FlowSheet.spendLimit(this.res, this.late ? this.plannedShifts : 0); }
  /** A plan's whole cost fits: within the limit, or the first location of a plan when the PKK can pay for it (as S-FLOW@2). */
  affordable = (total: number, first: boolean): boolean => total <= this.res && (first || total <= this.spend);
  /** Ceasefire (doc 49 s6.6, FB-9): the sheet rows never break a ceasefire; only the check rows may. */
  breaks = (id: string, locations: string[] = [], perLocation: Record<string, JsonObject> = {}): boolean => restraintEffect(this.r, this.s, "pkk", [{ id, part: { locations, perLocation } }]) === "breach";
  /** The board after a command, with no card left to reveal: the next card's Always effects stay out (doc 49 s12, lesson 5). */
  afterOp(command: AnyCommand): GameState | null {
    const bare: GameState = { ...this.s, deck: { ...this.s.deck, piles: this.s.deck.piles.map(() => []) } };
    const result = this.ctx.budget.apply(this.r, bare, command);
    return result?.ok === true ? result.transition.state : null;
  }
  private plan = (m: Move): JsonObject => asObj(m.command["plan"]);
  /** FB-8 on Event free actions: no domestic Base space falls below its keep-back of Underground Guerrillas (PR 203 review). */
  keepsBack(command: AnyCommand): boolean {
    const after = this.afterOp(command);
    return after === null || this.domestic.filter((l) => this.bases(l) > 0).every((l) => count(after, l, "guerrilla", "underground") >= Math.min(this.under(l), this.keep(l)));
  }
  /** A command breaks the ceasefire when it ends it or places a Restraint Broken marker (a free action in an Event, rules 8.6). FB-9: no sheet row may. */
  breaches(command: AnyCommand): boolean {
    if ((this.s.tracks["ceasefire"] ?? "none") === "none") return false;
    const after = this.afterOp(command);
    const broken = (g: GameState): number => this.r.spaces.reduce((n, x) => n + markers(g, x.id, "restraintBroken"), 0);
    return after !== null && ((after.tracks["ceasefire"] ?? "none") === "none" || broken(after) > broken(this.s));
  }

  // ------------------------------------------------------------ Event gate (doc 49 s6.2)
  private d6: number | null = null;
  /** One 1d6 roll per decision from the player's own seed (CT 8.4.3). */
  roll(): number { return (this.d6 ??= this.ctx.rng.int(6) + 1); } // literal-ok: 1d6
  /** The PKK side to play, or null: a PKK Capability or Momentum, or one of the listed effects (Build phase: the last three on 1d6 = 1 to 4). */
  eventSide(card: Card): "unshaded" | "shaded" | null {
    for (const side of ["unshaded", "shaded"] as const) {
      const text = card[side];
      if (text === null || text.owner !== "pkk" || text.blockOnly || (text.executors !== null && !text.executors.includes("pkk"))) continue;
      if (card.type === "capability" || card.type === "momentum") return side;
      const seen: CardEffect[] = [];
      this.effects(text.effects, (e) => seen.push(e));
      const core = seen.some((e) => (e.type === "placePieces" && (e.piece === "pkkBase" || (e.piece === "guerrilla" && (typeof e.count === "number" ? e.count : e.count.max) >= 2)))
        || (e.type === "shiftLevel" && e.direction === "opposition"));
      if (core) return side;
      const more = seen.some((e) => (e.type === "adjustTrack" && ((e.track === "resources.pkk" && e.delta >= 2) || (e.track === "europe" && e.delta >= 1) || (e.track === "legitimacy" && e.delta < 0)))
        || (e.type === "freeAction" && ["pkk.attack", "pkk.rally", "pkk.march"].includes(e.action)));
      if (more && (this.convert || this.roll() <= 4)) return side; // literal-ok: doc 49 s6.2 item 2, 1d6 = 1 to 4
    }
    return null;
  }

  // ------------------------------------------------------------ decision diamonds (doc 49 s6.3)
  /** Attack activates every Guerrilla in its space: a Base space with an Underground Guerrilla is never attacked from (FB-8). */
  attackTargets(): string[] { return this.domestic.filter((l) => this.guerrillas(l) > 0 && this.statePieces(l) > 0 && !(this.bases(l) > 0 && this.under(l) > 0)); }
  ambushOpen = (box: string): boolean => box === BOX.opSa && !this.breaks("pkk.ambush");
  /** P1 (doc 49 s6.3 as changed by FB-11): no ceasefire restriction, and a hit removes 2 State pieces where 6+ Guerrillas attack. */
  attackFires(): boolean {
    if (this.breaks("pkk.attack")) return false;
    return this.attackTargets().some((l) => this.statePieces(l) >= 2 && this.guerrillas(l) >= 6); // literal-ok: doc 49 s6.3 P1, FB-11
  }
  rallyOk = (l: string, atom: JsonObject): boolean => rallySpaceViolations(this.r, this.s, { locations: [l], perLocation: { [l]: atom } }, l).length === 0 && !this.breaks("pkk.rally", [l], { [l]: atom });
  /** Rally row 1 spaces: 2+ Guerrillas, room and a legal space; Batman hinterland, then PKK Control, then highest Pop. */
  baseTargets(): string[] {
    if ((this.s.pools["pkkBase"]?.available ?? 0) === 0) return [];
    const ok = this.domestic.filter((l) => this.guerrillas(l) >= 2 && this.rallyOk(l, { option: "base" }));
    const key = (l: string): number => (l === "batman-rural" ? 0 : this.ctl(l) === "pkk" ? 1 : 2);
    return ok.sort((a, b) => key(a) - key(b) || this.pop(b) - this.pop(a) || tieIndex(a) - tieIndex(b));
  }
  /** P2: Rally can place a Base, or 10 or more Guerrillas are Available. */
  rallyFires(): boolean { return this.baseTargets().length > 0 || (this.s.pools["guerrilla"]?.available ?? 0) >= 10; } // literal-ok: doc 49 s6.3 P2
  /** Coerce rows (doc 49 s6.4): (1) highest Pop at Support, (2) Neutral with State Control and Police. A Coercion marker there blocks the shift. */
  coerceTargets(): string[] {
    const ok = (l: string): boolean => this.spare(l) >= 1 && markers(this.s, l, MARKER.coercion) === 0 && markers(this.s, l, MARKER.displacement) === 0;
    return [...this.domestic.filter((l) => this.level(l) > 0 && ok(l)), ...this.domestic.filter((l) => this.level(l) === 0 && this.ctl(l) === "state" && this.pieces(l, "police") > 0 && ok(l))];
  }
  /** P3: Coerce can lower Support in a Pop 2+ space, and the Harm guard holds. */
  coerceFires(): boolean { return !this.breaks("pkk.coerce") && this.harm + 1 <= HARM_GUARD && this.coerceTargets().some((l) => this.level(l) > 0 && this.pop(l) >= 2); }
  /** P4: a Base space lacks its keep-back, or March can make a 3-Guerrilla stack for a new Base. */
  marchFires(): boolean { return this.domestic.some((l) => this.bases(l) > 0 && this.under(l) < this.keep(l)) || this.stackTarget(() => 0) !== null; }

  // ------------------------------------------------------------ Operations (doc 49 s6.4)
  rally(box: string, limited: boolean): Move | null {
    const unit = param(this.r, "rally.costPerLocation", "number");
    const order: string[] = [];
    const per: Record<string, JsonObject> = {};
    let guerrillas = this.s.pools["guerrilla"]?.available ?? 0;
    let bases = this.s.pools["pkkBase"]?.available ?? 0;
    const add = (l: string, atom: JsonObject): void => {
      if ((limited && order.length > 0) || l in per || !this.affordable((order.length + 1) * unit, order.length === 0) || !this.rallyOk(l, atom)) return;
      if (atom["option"] === "base") { if (bases === 0) return; bases--; guerrillas += param(this.r, "rally.baseFromGuerrillas", "number"); }
      if (atom["option"] === "place") { const n = Number(atom["count"]); if (n > guerrillas) return; guerrillas -= n; }
      per[l] = atom;
      order.push(l);
    };
    // Row 1: a Base where 2+ Guerrillas stand.
    for (const l of this.baseTargets()) add(l, { option: "base" });
    // Row 2: at each Base short of its keep-back, place Guerrillas to the limit (DEC-96).
    for (const l of this.domestic.filter((x) => this.bases(x) > 0 && this.under(x) < this.keep(x))) { const n = Math.min(rallyPlaceLimit(this.r, this.s, l), guerrillas); if (n > 0) add(l, { option: "place", count: n }); }
    // Row 3: flip Underground in Base spaces with 2+ Active Guerrillas.
    for (const l of this.domestic.filter((x) => this.bases(x) > 0 && this.active(x) >= 2)) add(l, { option: "flip" });
    // Row 4: 1 Guerrilla in a Neutral or Support Pop 2+ space with none (Şanlıurfa, Ağrı-Iğdır first).
    const first = ["sanliurfa", "agri-igdir"];
    for (const l of [...first, ...this.domestic.filter((x) => !first.includes(x))].filter((x) => this.pop(x) >= 2 && this.level(x) >= 0 && this.guerrillas(x) === 0)) if (guerrillas > 0) add(l, { option: "place", count: 1 });
    if (order.length === 0) return null;
    // Row 5: Agitate in 1 Rally space, the highest-Pop one that can shift (Convert phase: 2 shifts).
    const agitate = this.rallyAgitation(order, per, order.length * unit);
    for (let n = order.length; n >= 1; n--) {
      const locations = order.slice(0, n);
      const perLocation = Object.fromEntries(locations.map((l) => [l, per[l] ?? {}]));
      const sub = agitate !== null && locations.includes(str(agitate["space"])) ? [agitate] : [];
      for (const subs of sub.length > 0 ? [sub, []] : [[]]) {
        const command = this.op(box, "pkk.rally", locations, perLocation, null, subs);
        if (this.legal(command)) return { command, path: subs.length > 0 ? "rally+agitate" : "rally" };
      }
    }
    return null;
  }
  rallyAgitation(order: string[], per: Record<string, JsonObject>, opCost: number): JsonObject | null {
    const placed = rallyPlacement(this.r, this.s, { locations: order, perLocation: per }, OPTIONS);
    for (const l of this.rank(order.filter(this.isDomestic))) {
      if (!canAgitate(this.r, placed, l, { rally: true })) continue;
      const room = Math.min(agitationShiftRoom(this.r, placed, l), param(this.r, "agitation.maxShifts", "number"));
      for (const shifts of (this.convert ? [2, 1] : [1]).filter((n) => n <= room)) {
        const params: AgitationSpend = { coercion: markers(placed, l, MARKER.coercion), pkkHarm: markers(placed, l, MARKER.pkkHarm), shifts };
        if (this.affordable(opCost + agitationCost(this.r, placed, l, params), false)) return { action: "agitate", space: l, params: { ...params } };
      }
    }
    return null;
  }

  attack(box: string, limited: boolean): Move | null {
    if (this.breaks("pkk.attack")) return null;
    const unit = param(this.r, "attack.costPerSpace", "number");
    const targets = this.attackTargets();
    const policeOnly = (l: string): number => (this.statePieces(l) === this.pieces(l, "police") ? 0 : 1);
    const max = modifierLimit(this.s, MOD.ambush, "maxSpaces", param(this.r, "ambush.maxSpaces", "number"));
    // Row 1: where Ambush applies, (a) a Police-only space (no attrition), (b) fewest Troops. Only as many spaces as Ambush can take:
    // a further space enters only by row 2 or 3 (PR 203 review).
    const row1 = this.ambushOpen(box) ? targets.filter((l) => this.under(l) >= 1).sort((a, b) => policeOnly(a) - policeOnly(b) || this.pieces(a, "troops") - this.pieces(b, "troops") || this.pop(b) - this.pop(a) || tieIndex(a) - tieIndex(b)).slice(0, max) : [];
    // Row 2: where 6+ Guerrillas stand. Row 3: no Troops, no PKK Base and 3+ Guerrillas (no attrition, rule 3.3.3).
    const row2 = targets.filter((l) => this.guerrillas(l) >= 6); // literal-ok: doc 49 s6.4 Attack row 2
    const row3 = targets.filter((l) => this.pieces(l, "troops") === 0 && this.bases(l) === 0 && this.guerrillas(l) >= 3); // literal-ok: doc 49 s6.4 Attack row 3
    const chosen: string[] = [];
    for (const l of [...row1, ...row2, ...row3]) if (!chosen.includes(l) && (!limited || chosen.length === 0) && this.affordable((chosen.length + 1) * unit, chosen.length === 0)) chosen.push(l);
    if (chosen.length === 0) return null;
    // Row 4: Police first in a State-Controlled space at Support (stops Civic Action), else Troops first.
    const per = Object.fromEntries(chosen.map((l) => [l, this.ctl(l) === "state" && this.level(l) > 0 && this.pieces(l, "police") > 0 ? { prefer: "police" } : {}]));
    const ambush = chosen.filter((l) => row1.includes(l));
    const sa: SaPart | null = ambush.length > 0 ? { action: "pkk.ambush", locations: ambush, perLocation: {}, timing: "before" } : null;
    for (const s of sa === null ? [null] : [sa, null]) {
      const command = this.op(box, "pkk.attack", chosen, per, s);
      if (this.legal(command)) return { command, path: s === null ? "attack" : "attack+ambush" };
    }
    return null;
  }

  coerce(box: string, limited: boolean): Move | null {
    if (this.breaks("pkk.coerce")) return null;
    const cost = (l: string): number => (this.pop(l) >= param(this.r, "coerce.highPopFrom", "number") ? param(this.r, "coerce.costHighPop", "number") : param(this.r, "coerce.costPerSpace", "number"));
    const chosen: string[] = [];
    let total = 0;
    for (const l of this.coerceTargets()) {
      if (this.harm + chosen.length + 1 > HARM_GUARD || (limited && chosen.length > 0)) break; // each Coerce places one Coercion marker (rules 3.3.4)
      if (!this.affordable(total + cost(l), chosen.length === 0)) continue;
      chosen.push(l);
      total += cost(l);
    }
    if (chosen.length === 0) return null;
    for (let n = chosen.length; n >= 1; n--) {
      const command = this.op(box, "pkk.coerce", chosen.slice(0, n), {});
      if (this.legal(command)) return { command, path: "coerce" };
    }
    return null;
  }

  /** March row 2 target: a space with room for a Base that adjacent Guerrillas can bring to 3; PKK Control first. */
  stackTarget(moved: (from: string, face: string) => number): { t: string; need: number } | null {
    const room = this.domestic.filter((l) => this.landLinked(l) && this.guerrillas(l) < 3 && stackingRoom(this.r, this.s, l, "pkkBase") > 0 && markers(this.s, l, MARKER.displacement) === 0 && this.rallyLegalLater(l)); // literal-ok: doc 49 s6.4 March row 2
    const key = (l: string): number => (this.ctl(l) === "pkk" ? 0 : 1);
    for (const t of room.sort((a, b) => key(a) - key(b) || this.pop(b) - this.pop(a) || tieIndex(a) - tieIndex(b))) {
      const need = 3 - this.guerrillas(t); // literal-ok: doc 49 s6.4 March row 2
      const supply = neighbors(this.r, t).reduce((n, f) => n + this.free(f, "active", moved) + this.free(f, "underground", moved), 0);
      if (supply >= need) return { t, need };
    }
    return null;
  }
  /** A City at Support cannot Rally (rules 2.1): no Base can be placed there next. */
  rallyLegalLater = (l: string): boolean => !(isTerrain(this.r, l, "city") && this.level(l) > 0 && l !== "western-cities");
  /** Guerrillas an origin may still send: every Active one; Underground ones beyond the keep-back. */
  free(from: string, face: string, moved: (from: string, face: string) => number): number {
    const have = face === "active" ? this.active(from) : this.isDomestic(from) ? this.spare(from) : this.under(from);
    return Math.max(0, have - moved(from, face));
  }

  march(box: string, limited: boolean): Move | null {
    const unit = param(this.r, "march.costPerDestination", "number");
    const threshold = param(this.r, "march.activationThreshold", "number");
    const used = new Map<string, number>();
    const moved = (from: string, face: string): number => used.get(`${from}|${face}`) ?? 0;
    const dests: string[] = [];
    const moves: Record<string, JsonObject[]> = {};
    /** One group per origin and destination (rules 3.3.2); a destination costs 1 when it is new. */
    const send = (from: string, to: string, parts: [number, string][]): number => {
      const list = parts.filter(([n]) => n > 0);
      if (list.length === 0 || (moves[to] ?? []).some((m) => m["from"] === from)) return 0;
      if (!dests.includes(to)) {
        if ((limited && dests.length > 0) || !this.affordable((dests.length + 1) * unit, dests.length === 0)) return 0;
        dests.push(to);
        moves[to] = [];
      }
      for (const [n, face] of list) { moves[to]?.push({ from, count: n, face }); used.set(`${from}|${face}`, moved(from, face) + n); }
      return list.reduce((sum, [n]) => sum + n, 0);
    };
    /** A group stays Underground when it enters no Support space and crosses no border, or when it and the State pieces there are 3 or fewer (rule 3.3.2). */
    const quiet = (from: string, to: string): number => (this.level(to) > 0 || !this.isDomestic(from) ? Math.max(0, threshold - this.statePieces(to)) : Number.MAX_SAFE_INTEGER);
    const sources = (to: string): string[] => neighbors(this.r, to).sort((a, b) => this.free(b, "underground", moved) - this.free(a, "underground", moved) || tieIndex(a) - tieIndex(b));
    // Row 1: 1 Underground Guerrilla to each Base space short of its keep-back.
    for (const b of this.domestic.filter((l) => this.bases(l) > 0 && this.under(l) < this.keep(l))) {
      let need = this.keep(b) - this.under(b);
      for (const from of sources(b)) if (need > 0) need -= send(from, b, [[Math.min(need, this.free(from, "underground", moved), quiet(from, b)), "underground"]]);
    }
    // Row 2: 3 Guerrillas into 1 space with room for a Base, PKK Control first.
    const stack = this.stackTarget(moved);
    if (stack !== null) {
      let need = stack.need;
      for (const from of sources(stack.t)) {
        if (need <= 0) break;
        const a = Math.min(need, this.free(from, "active", moved));
        const u = Math.min(need - a, this.free(from, "underground", moved));
        need -= send(from, stack.t, [[a, "active"], [u, "underground"]]);
      }
    }
    // Row 3: from KDP Zone, Syria-Bekaa or Iran (doc 56 IR-60) into Hakkari, Şırnak, Mardin or Şanlıurfa in groups that stay Underground.
    for (const camp of ["kdp-zone", "syria-bekaa", IRAN_BOX]) {
      for (const to of ["hakkari", "sirnak", "mardin", "sanliurfa"].filter((x) => adjacent(this.r, camp, x))) send(camp, to, [[Math.min(this.free(camp, "underground", moved), quiet(camp, to)), "underground"]]);
    }
    // Row 4: break State Control in a Pop 2+ space at Support: the first such space that adjacent Guerrillas can reach (PR 203 review).
    for (const breakAt of this.domestic.filter((l) => this.landLinked(l) && this.pop(l) >= 2 && this.level(l) > 0 && this.ctl(l) === "state")) {
      const arrived = (moves[breakAt] ?? []).reduce((n, m) => n + Number(m["count"]), 0);
      let need = this.side(this.s, breakAt, "state") - this.side(this.s, breakAt, "pkk") - arrived; // a tie is no Control (rules 1.3.1)
      const supply = neighbors(this.r, breakAt).reduce((n, f) => n + this.free(f, "active", moved) + this.free(f, "underground", moved), 0);
      if (need <= 0 || supply < need) continue;
      for (const from of sources(breakAt)) {
        if (need <= 0) break;
        const a = Math.min(need, this.free(from, "active", moved));
        const u = Math.min(need - a, this.free(from, "underground", moved));
        need -= send(from, breakAt, [[a, "active"], [u, "underground"]]);
      }
      break;
    }
    for (let n = dests.length; n >= 1; n--) {
      const locations = dests.slice(0, n);
      const command = this.op(box, "pkk.march", locations, Object.fromEntries(locations.map((l) => [l, { moves: moves[l] ?? [] }])));
      if (this.legal(command)) return { command, path: "march" };
    }
    return null;
  }

  // ------------------------------------------------------------ Special Activities (doc 49 s6.5)
  /** Extort on board `after` (the board the Operation leaves, or the real board when Extort goes first): (1) camps at Host or Tolerant with 2+ Underground, (2) no Troops in or next to the space, (3) stop at Resources 5. */
  extort(after: GameState, timing: "before" | "after" = "after"): SaPart | null {
    const room = Math.max(0, 5 - resources(this.r, after, "pkk")); // literal-ok: doc 49 s6.5 stop at Resources 5
    // DEC-105: no Extort in Iran.
    const camps = Object.keys(HOST_OF).filter((b) => b !== IRAN_BOX && rallyGuerrillasOpen(after, b) && count(after, b, "guerrilla", "underground") >= 2);
    const spaces = this.domestic.filter((l) => this.pop(l) >= 1 && markers(after, l, MARKER.displacement) === 0 && this.spareOn(after, l) >= 1 && [l, ...neighbors(this.r, l)].every((x) => count(after, x, "troops") === 0));
    const locations = [...camps, ...spaces].slice(0, room);
    return locations.length === 0 ? null : { action: "pkk.extort", locations, perLocation: {}, timing };
  }
  /** Host Pressure (doc 49 s6.5): Syria or PUK at Restricted with a PKK piece there, Resources 4+; never KDP. After the Operation, so no Rally location changes access. */
  hostPressure(): SaPart | null {
    if (this.res < 4) return null; // literal-ok: doc 49 s6.5
    const box = ["syria-bekaa", "puk-zone"].find((b) => postureOf(this.s, b) === "restricted" && this.guerrillas(b) + this.bases(b) > 0 && (b !== "syria-bekaa" || (this.s.spaces[b]?.markers[MARKER.leadership]?.["present"] ?? 0) > 0));
    return box === undefined ? null : { action: "pkk.host-pressure", locations: [box], perLocation: {}, timing: "after" };
  }
  /** Strike Collaborators (doc 49 s6.5): where removing Guards breaks State Control in a Base space or gives PKK Control (an Agitation target). Harm guard. */
  strike(after: GameState): SaPart | null {
    if (after.flags[FLAG.law3175] !== true || this.breaks("pkk.strike-collaborators")) return null;
    const maxSpaces = param(this.r, "strike.maxSpaces", "number");
    let guards = param(this.r, "strike.maxGuards", "number");
    let harm = derive(this.r, after).harm["pkk"] ?? 0;
    const per: Record<string, JsonObject> = {};
    for (const l of this.domestic) {
      if (Object.keys(per).length >= maxSpaces || guards === 0 || harm + 1 > HARM_GUARD) break;
      const g = Math.min(count(after, l, "guards"), guards);
      if (g === 0 || this.spareOn(after, l) < 1 || controlOf(this.r, after, l) !== "state") continue;
      const state = this.side(after, l, "state") - g;
      const pkk = this.side(after, l, "pkk");
      if (state > pkk || (count(after, l, "pkkBase") === 0 && pkk <= state)) continue;
      per[l] = { guards: g };
      guards -= g;
      harm++;
    }
    const locations = Object.keys(per);
    return locations.length === 0 ? null : { action: "pkk.strike-collaborators", locations, perLocation: per, timing: "after" };
  }
  /** The SA row of the Operation (doc 49 s6.4): Rally Extort at Resources 2 or less, else Host Pressure; March Extort; Coerce Strike, else Extort. */
  withSa(move: Move): Move {
    const plan = this.plan(move);
    if (plan["sa"] !== null && plan["sa"] !== undefined) return move; // the Attack row already chose Ambush
    const op = str(plan["op"]);
    const after = this.afterOp(move.command);
    if (after === null) return move;
    const base = this.res - resources(this.r, after, "pkk");
    const tryWith = (path: string, sa: SaPart | null, cost: number): Move | null => {
      if (sa === null || base + cost > Math.max(this.spend, base)) return null; // a paid SA stays inside the spending limit
      const command = this.op(BOX.opSa, op, plan["locations"] as string[], asObj(plan["perLocation"]) as Record<string, JsonObject>, sa, (plan["subActions"] ?? []) as JsonObject[]);
      return this.legal(command) ? { command, path: `${move.path}+${path}` } : null;
    };
    const rows: (() => Move | null)[] = op === "pkk.rally" ? (this.res <= 2 ? [() => tryWith("extort", this.extort(after), 0)] : [() => tryWith("host-pressure", this.hostPressure(), param(this.r, "hostPressure.cost", "number"))])
      : op === "pkk.march" ? [() => tryWith("extort", this.extort(after), 0)]
      : op === "pkk.coerce" ? [() => { const sa = this.strike(after); return tryWith("strike", sa, (sa?.locations.length ?? 0) * param(this.r, "strike.costPerSpace", "number")); }, () => tryWith("extort", this.extort(after), 0)]
      : [];
    for (const row of rows) { const m = row(); if (m !== null) return m; }
    return move;
  }

  // ------------------------------------------------------------ card decision
  /** Declare a ceasefire (doc 49 s6.6, FB-9): from C3, when 2+ Bases are exposed to a State Sweep and Assault and the PKK margin is at least the State margin. */
  declareFires(): boolean {
    if (this.campaign < 3 || (this.s.tracks["ceasefire"] ?? "none") !== "none") return false; // literal-ok: rules 8.6, from C3
    const exposed = this.domestic.filter((l) => this.bases(l) > 0).reduce((n, l) => {
      const reach = terrainRate(this.r, l, this.cubesOn(this.s, l) + neighbors(this.r, l).filter((x) => this.isDomestic(x) && this.landLinked(x)).reduce((m, x) => m + this.pieces(x, "troops"), 0)); // Sweep brings adjacent Troops first (rule 3.2.3)
      return n + (reach > 0 && this.under(l) <= reach ? this.bases(l) : 0);
    }, 0);
    const margins = derive(this.r, this.s).margins;
    return exposed >= 2 && (margins["pkk"] ?? 0) >= (margins["state"] ?? 0);
  }

  /** Diamonds P1 to P4 and the onEmpty chain in one box (doc 49 s6.3, s6.4). Each Operation is visited once; after every link the sheet Passes (doc 49 s6.1). */
  run(box: string, limited: boolean): Move | null {
    this.visited.clear();
    const build = (op: PkkOp): Move | null => (op === "pkk.rally" ? this.rally(box, limited) : op === "pkk.march" ? this.march(box, limited) : op === "pkk.attack" ? this.attack(box, limited) : this.coerce(box, limited));
    const chain = (op: PkkOp): Move | null => {
      if (this.visited.has(op)) return null;
      this.visited.add(op);
      return build(op) ?? chain(ON_EMPTY[op]);
    };
    const [why, start]: [string, PkkOp] = this.attackFires() ? ["P1", "pkk.attack"] : this.rallyFires() ? ["P2", "pkk.rally"] : this.coerceFires() ? ["P3", "pkk.coerce"] : ["P4", this.marchFires() ? "pkk.march" : "pkk.rally"];
    const move = chain(start);
    return move === null ? null : { ...move, path: `${why}>${move.path}` };
  }

  /** One decision on a card: Event gate, Declare, then diamonds P0 to P4, the onEmpty chain and Pass (doc 49 s6.2 to s6.4); then the check rows. */
  card(): Move { return this.checkReview(this.cardSheet()); }

  cardSheet(): Move {
    const boxes = legalBoxes(this.r, this.s, "pkk");
    const cardDef = this.s.deck.currentCard === null ? undefined : this.r.cards[this.s.deck.currentCard];
    // Event gate. The completion is the first the generator offers that changes the board: card questions have no sheet rows in @1.
    if (cardDef !== undefined && boxes.includes(BOX.event)) {
      const side = this.eventSide(cardDef);
      if (side !== null) {
        const play = this.req.candidates.filter((c) => c.family === `event:${side}`).slice(0, 4).find((c) => this.changesBoard(c.command) && !this.breaches(c.command) && this.keepsBack(c.command)); // literal-ok: the first four completions the generator offers
        if (play !== undefined) return { command: play.command, path: `event:${side}` };
      }
    }
    if (boxes.includes(BOX.limitedOp) && this.declareFires()) {
      const declare: AnyCommand = { type: "DeclareCeasefire", faction: "pkk" };
      if (this.legal(declare)) return { command: declare, path: "ceasefire:declare" };
    }
    const opBoxes = [BOX.opSa, BOX.opOnly, BOX.limitedOp].filter((b) => boxes.includes(b));
    // P0: no Resources and only a Limited Op open (CT 8.1).
    if (opBoxes.length === 0 || (this.res === 0 && opBoxes.every((b) => b === BOX.limitedOp))) return { command: { type: "Pass", faction: "pkk" }, path: "P0>pass" };
    // Box choice (doc 49 FB-3 option a): Op + SA when an SA row fires, else Op Only, else Limited Op.
    if (boxes.includes(BOX.opSa)) {
      const m = this.run(BOX.opSa, false);
      if (m !== null) {
        const withSa = this.withSa(m);
        if (withSa.command !== m.command || this.plan(m)["sa"] != null) return withSa;
        if (!boxes.includes(BOX.opOnly)) return m;
      } else {
        // No plan the PKK can pay for: Extort first pays for one (DEC-16; doc 49 s13.4).
        const sa = this.extort(this.s, "before");
        const funded = sa === null ? null : new PkkSheet(this.req, this.ctx, { base: this.s, sa }).run(BOX.opSa, false);
        if (funded !== null) return { ...funded, path: str(asObj(this.plan(funded)["sa"])["action"]) === "pkk.extort" ? `${funded.path}+extort-first` : funded.path };
      }
    }
    if (boxes.includes(BOX.opOnly)) { const m = this.run(BOX.opOnly, false); if (m !== null) return m; }
    if (boxes.includes(BOX.limitedOp)) { const m = this.run(BOX.limitedOp, true); if (m !== null) return m; }
    return { command: { type: "Pass", faction: "pkk" }, path: "terminal-pass" };
  }

  /**
   * Check rows (FB-7, as FB-6; review in `FlowSheet.checkReview`). Candidates are the sheet's own Operations, a Rally with
   * Agitate in each space that can Agitate (win-now row) and a Coerce in each Support space (defend row). These rows may
   * break a ceasefire (FB-9) and ignore the keep-back and Harm guard: the check result judges them.
   */
  checkMoves(boxes: readonly string[]): Move[] {
    const out: Move[] = [];
    for (const box of [BOX.opSa, BOX.opOnly, BOX.limitedOp]) {
      if (!boxes.includes(box)) continue;
      const limited = box === BOX.limitedOp;
      for (const m of [this.attack(box, limited), this.coerce(box, limited), this.march(box, limited), this.rally(box, limited)]) {
        if (m === null) continue;
        out.push(m);
        if (box === BOX.opSa) out.push(this.withSa(m));
      }
      out.push(...this.winRallies(box), ...this.defendCoerces(box));
    }
    return out;
  }
  /** Win-now row: Rally (place 1 or flip) with Agitate (2 shifts, then 1) in one space that can Agitate after it. */
  winRallies(box: string): Move[] {
    const out: Move[] = [];
    const atoms: JsonObject[] = [...((this.s.pools["guerrilla"]?.available ?? 0) > 0 ? [{ option: "place", count: 1 }] : []), { option: "flip" }];
    for (const l of this.domestic) {
      for (const atom of atoms.filter((a) => a["option"] !== "flip" || this.guerrillas(l) > 0)) {
        const placed = rallyPlacement(this.r, this.s, { locations: [l], perLocation: { [l]: atom } }, OPTIONS);
        if (!canAgitate(this.r, placed, l, { rally: true })) continue;
        const room = Math.min(agitationShiftRoom(this.r, placed, l), param(this.r, "agitation.maxShifts", "number"));
        for (const shifts of [2, 1].filter((n) => n <= room)) out.push({ command: this.op(box, "pkk.rally", [l], { [l]: atom }, null, [{ action: "agitate", space: l, params: { coercion: markers(placed, l, MARKER.coercion), pkkHarm: markers(placed, l, MARKER.pkkHarm), shifts } }]), path: "rally+agitate" });
        break; // one Rally atom per space
      }
    }
    return out;
  }
  /** Defend row: Coerce in one Support space with an Underground Guerrilla. */
  defendCoerces(box: string): Move[] {
    return this.domestic.filter((l) => this.level(l) > 0 && this.under(l) > 0 && markers(this.s, l, MARKER.displacement) === 0).map((l) => ({ command: this.op(box, "pkk.coerce", [l], {}), path: "coerce" }));
  }

  // ------------------------------------------------------------ other decisions (doc 49 s6.2 item 1, s6.6)
  /** Agitation (doc 49 s6.6): 2/3 of Resources, all in the final round. Rows: Harm above 6 redressed first, shifts to Active Opposition in Pop 2+ spaces, then highest Pop; blocking markers are removed with the shift. */
  agitation(cands: readonly Candidate[]): Move | null {
    const final = this.s.turn.propagandaRound >= (this.r.scenarios[this.s.meta.scenarioId]?.finalRound ?? 0);
    let left = final ? this.res : Math.floor((this.res * 2) / 3); // literal-ok: doc 49 s6.6
    const plan = new Map<string, AgitationSpend>();
    const set = (l: string, spend: AgitationSpend): boolean => {
      const old = plan.get(l);
      const delta = agitationCost(this.r, this.s, l, spend) - (old === undefined ? 0 : agitationCost(this.r, this.s, l, old));
      if (delta > left) return false;
      plan.set(l, spend);
      left -= delta;
      return true;
    };
    const spaces = this.domestic.filter((l) => canAgitate(this.r, this.s, l, { rally: false }));
    const limit = param(this.r, "harm.limit", "number");
    let harm = this.harm;
    // Row 3, second clause, first: above Harm 6 redress to restore victory eligibility (a Coercion marker costs 1, PKK Harm 2).
    for (const marker of ["coercion", "pkkHarm"] as const) {
      for (const l of spaces) {
        while (harm > limit) {
          const old = plan.get(l) ?? NO_SPEND;
          if (old[marker] >= markers(this.s, l, marker) || !set(l, { ...old, [marker]: old[marker] + 1 })) break;
          harm--;
        }
      }
    }
    const room = (l: string): number => Math.min(agitationShiftRoom(this.r, this.s, l), param(this.r, "agitation.maxShifts", "number"));
    const shift = (l: string, shifts: number): boolean => set(l, { coercion: markers(this.s, l, MARKER.coercion), pkkHarm: markers(this.s, l, MARKER.pkkHarm), shifts }); // row 3: the blocking markers go with the shift
    // Row 1: shifts that reach Active Opposition in Pop 2+ spaces.
    for (const l of spaces.filter((x) => this.pop(x) >= 2)) { const need = this.level(l) + 2; if (need >= 1 && need <= room(l)) shift(l, need); } // literal-ok: Active Opposition is level -2
    // Row 2: highest Pop, as many shifts as fit.
    for (const l of spaces) { if ((plan.get(l)?.shifts ?? 0) > 0) continue; for (let n = room(l); n >= 1; n--) if (shift(l, n)) break; }
    const choice = { spaces: Object.fromEntries([...plan].filter(([, v]) => v.coercion + v.pkkHarm + v.shifts > 0).map(([l, v]) => [l, { ...v }])) };
    const move: Move = { command: { type: "PropagandaChoice", phase: "agitation", choice }, path: "agitation" };
    return final ? this.finalReview(move, cands) : move;
  }
  /** Final Agitation (FB-7): the allocation with the best final result among the sheet's and the generator's (final scoring follows it, rules 6.7). */
  finalReview(def: Move, cands: readonly Candidate[]): Move {
    const value = (command: AnyCommand): { win: number; diff: number } | null => {
      const after = this.trial(command);
      if (after === null) return null;
      const standings = checkStandings(this.r, after, true);
      const margin = (f: string): number => standings.find((x) => x.faction === f)?.margin ?? 0;
      return { win: after.ended?.winner === "pkk" ? 1 : 0, diff: margin("pkk") - margin("state") };
    };
    let best = def;
    let bestValue = value(def.command) ?? { win: -1, diff: Number.NEGATIVE_INFINITY };
    for (const c of cands) {
      const v = value(c.command);
      if (v !== null && (v.win > bestValue.win || (v.win === bestValue.win && v.diff > bestValue.diff))) { best = { command: c.command, path: "final>agitation" }; bestValue = v; }
    }
    return best;
  }

  /** Redeploy (doc 49 s6.6): each domestic Base space gets Pop + 1 Underground Guerrillas, max 3, from adjacent spaces (Western Cities: any Base). */
  redeploy(cands: readonly Candidate[]): Move | null {
    const first = cands[0];
    if (first === undefined) return null;
    const state = choiceOf(first);
    const target = (l: string): number => Math.min(3, this.pop(l) + 1); // literal-ok: doc 49 s6.6 Redeploy (CT 8.5)
    const left = new Map<string, number>();
    const give = (from: string): number => left.get(from) ?? (this.isDomestic(from) && this.bases(from) > 0 ? Math.max(0, this.under(from) - target(from)) : this.under(from));
    const kind = (from: string): number => (!this.isDomestic(from) ? 1 : this.bases(from) > 0 ? 2 : 0); // non-Base spaces first, then camps, then a Base's surplus
    const guerrilla: JsonObject[] = [];
    for (const b of this.domestic.filter((l) => this.bases(l) > 0)) {
      let need = target(b) - this.under(b);
      const from = [...neighbors(this.r, b), ...this.domestic.filter((x) => !this.landLinked(x))].filter((f) => f !== b && give(f) > 0);
      for (const f of from.sort((x, y) => kind(x) - kind(y) || give(y) - give(x) || tieIndex(x) - tieIndex(y))) {
        if (need <= 0) break;
        const n = Math.min(need, give(f));
        guerrilla.push({ from: f, to: b, count: n, face: "underground" });
        left.set(f, give(f) - n);
        need -= n;
      }
    }
    return { command: { type: "PropagandaChoice", phase: "redeploy", choice: { troops: state["troops"] ?? [], police: state["police"] ?? [], guerrilla } }, path: "redeploy" };
  }

  /** Legal Politics (doc 49 s6.6, FB-9): leave Reciprocal Restraint in Convert when a Coerce would gain more than 2 points (a Pop 3+ Support space); never end an own declaration. */
  legalPolitics(cands: readonly Candidate[]): Move | null {
    const ceasefire = (c: Candidate): JsonObject => asObj(choiceOf(c)["ceasefire"]);
    const leave = cands.find((c) => asObj(ceasefire(c)["leave"])["pkk"] === true);
    const keep = cands.find((c) => c !== leave && ceasefire(c)["pkkEnd"] !== true);
    const gain = this.domestic.some((l) => this.pop(l) >= 3 && this.level(l) > 0 && this.under(l) > 0 && markers(this.s, l, MARKER.coercion) === 0); // literal-ok: a one-level shift of Pop 3 is more than 2 points
    if (leave !== undefined && this.convert && gain) return { command: leave.command, path: "legal:leave" };
    return keep === undefined ? null : { command: keep.command, path: "legal:keep" };
  }

  /** Pivotal window (doc 49 s6.2 item 1): ARGK Formed with 3+ Active Guerrillas in Base spaces or in Convert; Serhildan when it shifts 3 spaces with Pop 5+. */
  pivotal(cands: readonly Candidate[]): Move | null {
    const plays = cands.filter((c) => c.family.startsWith("pivotal:play"));
    const argk = plays.find((c) => str(asObj(c.command)["card"]) === ARGK);
    const activeAtBases = this.r.spaces.filter((x) => this.bases(x.id) > 0).reduce((n, x) => n + this.active(x.id), 0);
    if (argk !== undefined && (activeAtBases >= 3 || this.convert)) { // literal-ok: doc 49 s6.2 item 1
      const own: AnyCommand = { type: "PlayPivotal", faction: "pkk", card: ARGK, placements: this.argkPlacements() };
      return { command: this.legal(own) ? own : argk.command, path: "pivotal:argk" };
    }
    let best: { c: Candidate; pop: number; spaces: number } | null = null;
    for (const c of plays.filter((x) => str(asObj(x.command)["card"]) === SERHILDAN)) {
      const after = this.trial(c.command);
      if (after === null) continue;
      const shifted = this.domestic.filter((l) => (after.spaces[l]?.level ?? 0) < this.level(l));
      const pop = shifted.reduce((n, l) => n + this.pop(l), 0);
      if (best === null || pop > best.pop) best = { c, pop, spaces: shifted.length };
    }
    if (best !== null && best.spaces >= 3 && best.pop >= 5) return { command: best.c.command, path: "pivotal:serhildan" }; // literal-ok: doc 49 s6.2 item 1
    return firstOf(cands, "decline");
  }
  /** ARGK placements: up to 4 Guerrillas, one at a time to the domestic Base space furthest below Pop + 1 (max 3), then to the first Base space. */
  argkPlacements(): Record<string, number> {
    const n = Math.min(param(this.r, "argk.maxPlace", "number"), this.s.pools["guerrilla"]?.available ?? 0);
    const domestic = this.domestic.filter((l) => this.bases(l) > 0);
    const spaces = domestic.length > 0 ? domestic : this.r.spaces.filter((x) => this.bases(x.id) > 0).map((x) => x.id);
    const out: Record<string, number> = {};
    for (let i = 0; i < n && spaces.length > 0; i++) {
      const short = (l: string): number => Math.min(3, this.pop(l) + 1) - this.guerrillas(l) - (out[l] ?? 0); // literal-ok: doc 49 s6.6 Redeploy target
      const l = [...spaces].sort((a, b) => short(b) - short(a))[0] ?? "";
      out[l] = (out[l] ?? 0) + 1;
    }
    return out;
  }
}

function other(sheet: PkkSheet, kind: DecisionRequest["kind"], cands: readonly Candidate[]): Move | null {
  switch (kind) {
    case "pivotal": return sheet.pivotal(cands);
    case "agitation": return sheet.agitation(cands);
    case "redeployPkk": return sheet.redeploy(cands);
    case "legalPoliticsPkk": return sheet.legalPolitics(cands);
    default: return firstOf(cands, kind); // resume: the generator's own order (doc 49 s13.4)
  }
}

/** P-FLOW@2: the NP-PKK flowchart (doc 49 s6, s14.6). */
export function flowPkkPlayer(family: string, version: number): ObservationPlayer | null {
  if (family !== ID || version !== VERSION) return null;
  return flowPlayer(ID, VERSION, "pkk", "doc 49 s6", "Flowchart PKK bot: GMT Non-Player style rows, no search (doc 49 s6).", (request, ctx) => {
    const sheet = new PkkSheet(request, ctx);
    return { sheet, move: request.kind === "card" ? sheet.card() : other(sheet, request.kind, request.candidates) };
  });
}
