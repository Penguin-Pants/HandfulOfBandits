// Event runner (research 05 s5; 04 s5; 11 P2-09). Runs a card effect list in order and does as
// much as it can: core primitives skip and log what does not fit (05 s7). Choices come from the
// command's `answers`, consumed in execution order (PA-01, DEC-51). A missing or bad answer stops
// a check run with a violation that carries the question.
import { addModifier } from "../core/modifiers.ts";
import { stackingRoom } from "../core/effects/common.ts";
import type { Exec } from "../core/exec.ts";
import { SINGLE_FACE } from "../core/state.ts";
import { matches, resolveSpace } from "../core/terms.ts";
import type { CardEffect, CountSpec, Effect, FactionId, JsonObject, JsonValue, PieceSource, Question, Violation } from "../core/types.ts";
import { shiftHost } from "./ops/sa/host-actions.ts";
import { HOST_OF, PIECE, FACE, TRACK } from "./ops/ids.ts";
import { adjustEurope, count, resources } from "./ops/common.ts";
import { procedures, unattributedKillings, unattributedTarget } from "./procedures.ts";
import { control } from "./derive.ts";
import type { ActionOptions, ActionPart } from "./ops/action.ts";
import { asList, asObject, asString } from "./ops/plan.ts";
import { actionHandlers } from "./ops/registry.ts";
import { takeSources } from "./ops/take.ts";
import { applyRestraint } from "./ceasefire.ts";
import { inactiveLocations, NO_EFFECT, noEffectMessage, rolled } from "./ops/no-effect.ts";
import { actionName, APP_FAULT, cannotPayMessage, cite, listed, placeName, terrainName, thing, things } from "./say.ts";

/** Stops a check run at its first missing or bad answer. */
export class AnswerNeeded extends Error {
  readonly violation: Violation;
  constructor(violation: Violation) {
    super(violation.message);
    this.violation = violation;
  }
}

export interface EventRun {
  readonly ctx: Exec;
  readonly faction: FactionId;
  readonly answers: readonly JsonValue[];
  readonly ruleRef: string;
  /** P4-15: interactive commands opt in; saved commands and bots retain their answer order. */
  readonly chooseMoveFaces?: boolean;
}

interface Cursor {
  next: number;
  selected: string | null;
  /** Locations of the last free action, for constraint `withinPrevious` (Area Domination). */
  previous: readonly string[];
}

function ask(run: EventRun, code: string, message: string, question?: Question): never {
  throw new AnswerNeeded({ code, message, ruleRef: run.ruleRef, location: null, ...(question === undefined ? {} : { question }) });
}

function answer(run: EventRun, cursor: Cursor, question: Question): JsonValue {
  const value = run.answers[cursor.next];
  if (value === undefined) ask(run, "needsAnswer", question.prompt, question);
  cursor.next++;
  return value;
}

function countOf(run: EventRun, cursor: Cursor, spec: CountSpec, what: string, at = cursor.selected): number {
  if (typeof spec === "number") return spec;
  const value = answer(run, cursor, { kind: "count", prompt: `How many ${what}? (${String(spec.min)} to ${String(spec.max)})`, options: [], min: spec.min, max: spec.max, ...(at === null ? {} : { space: at }) });
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < spec.min || value > spec.max) ask(run, "badAnswer", `The number of ${what} is not valid. ${cite("5.1")}: this card permits ${String(spec.min)} to ${String(spec.max)}. Choose a number in that range.`);
  return value;
}

/**
 * DEC-107: for each piece an Event cannot place from Available, the executing faction may name one
 * map space to take it from. An empty answer ends the takes; the Event then places what it can (rule 5.1).
 */
function eventTakes(run: EventRun, cursor: Cursor, piece: string, n: number, target: string): PieceSource[] {
  const { ruleset, state } = run.ctx;
  if (!ruleset.spaces.some((s) => s.id === target)) return [];
  const short = Math.min(n, stackingRoom(ruleset, state, target, piece)) - (state.pools[piece]?.available ?? 0);
  const inventory = Object.fromEntries(takeSources(ruleset, state, piece, target).map((id) => [id, count(state, id, piece)]));
  const taken = new Map<string, number>();
  for (let i = 0; i < short; i++) {
    const options = Object.keys(inventory).filter((id) => (inventory[id] ?? 0) > 0);
    if (options.length === 0) break;
    const value = answer(run, cursor, { kind: "spaces", prompt: `No ${thing(piece)} is Available. Take one from the map for ${placeName(ruleset, target)} (${String(i + 1)} of ${String(short)}), or choose none`, options, min: 0, max: 1, space: target });
    const picks = asList(value);
    const id = picks[0];
    if (!Array.isArray(value) || picks.length > 1 || (id !== undefined && (typeof id !== "string" || !options.includes(id)))) ask(run, "badAnswer", `That choice is not one listed space. ${cite("1.4.2")}: take one ${thing(piece)} at a time, from another space that holds one. Choose one listed space or none.`);
    if (typeof id !== "string") break;
    inventory[id] = (inventory[id] ?? 0) - 1;
    taken.set(id, (taken.get(id) ?? 0) + 1);
  }
  return [...taken].map(([id, k]) => ({ space: id, state: null, count: k }));
}

function space(cursor: Cursor, ref: string): string {
  return resolveSpace({ selected: cursor.selected }, ref);
}

/** Core effect of a card primitive, with counts and spaces resolved. Null: a card-level effect. */
function core(run: EventRun, cursor: Cursor, e: CardEffect): Effect | null {
  const src = { ruleRef: run.ruleRef, assumptionRef: null };
  switch (e.type) {
    case "placePieces": {
      const n = countOf(run, cursor, e.count, things(e.piece));
      const target = space(cursor, e.space);
      return { ...src, type: e.type, piece: e.piece, count: n, space: target, state: e.state, takeFrom: eventTakes(run, cursor, e.piece, n, target) };
    }
    case "removePieces":
      return { ...src, type: e.type, piece: e.piece, state: e.state, count: countOf(run, cursor, e.count, things(e.piece)), space: space(cursor, e.space), to: e.to };
    case "movePieces":
      return { ...src, type: e.type, piece: e.piece, state: e.state, toState: e.toState, count: countOf(run, cursor, e.count, things(e.piece)), from: space(cursor, e.from), to: space(cursor, e.to) };
    case "setPieceState":
      return { ...src, type: e.type, piece: e.piece, space: space(cursor, e.space), from: e.from, to: e.to, count: e.count };
    case "transferPool":
    case "adjustTrack":
    case "setTrack":
    case "stepOrdinal":
    case "setFlag":
      return { ...src, ...e };
    case "placeMarker":
    case "removeMarker":
    case "flipMarker": {
      const sides = run.ctx.ruleset.markers.find((m) => m.id === e.marker)?.sides ?? [];
      return { ...src, type: e.type, marker: e.marker, space: space(cursor, e.space), side: e.side ?? sides[0] ?? SINGLE_FACE };
    }
    case "shiftLevel":
      return { ...src, type: e.type, space: space(cursor, e.space), direction: e.direction, steps: e.steps };
    default:
      return null;
  }
}

function runList(run: EventRun, cursor: Cursor, effects: readonly CardEffect[]): void {
  for (const e of effects) runOne(run, cursor, e);
}

/** Split a card move by chosen source faces. Core primitives still own movement and arrival faces. */
function moveWithFaces(run: EventRun, cursor: Cursor, effect: Extract<Effect, { type: "movePieces" }>): void {
  const { ctx } = run;
  const faces = (ctx.ruleset.pieces.find(p => p.id === effect.piece)?.states ?? []).filter(face => count(ctx.state, effect.from, effect.piece, face) > 0);
  if (!run.chooseMoveFaces || effect.state !== null || faces.length < 2 || effect.count === 0) {
    ctx.apply(effect);
    return;
  }
  let available = count(ctx.state, effect.from, effect.piece);
  let left = Math.min(effect.count, available, stackingRoom(ctx.ruleset, ctx.state, effect.to, effect.piece));
  const skipped = effect.count - left;
  for (const face of faces) {
    const have = count(ctx.state, effect.from, effect.piece, face);
    available -= have;
    const min = Math.max(0, left - available);
    const max = Math.min(left, have);
    const n = min === max ? min : countOf(run, cursor, { min, max }, `${face === FACE.active ? "Active" : "Underground"} ${things(effect.piece)} to move`, effect.from);
    if (n > 0) ctx.apply({ ...effect, state: face, count: n });
    left -= n;
  }
  if (skipped > 0) ctx.apply({ ...effect, count: skipped });
}

function runOne(run: EventRun, cursor: Cursor, e: CardEffect): void {
  const { ctx } = run;
  const primitive = core(run, cursor, e);
  if (primitive !== null) {
    const box = "track" in primitive ? Object.keys(HOST_OF).find(id => HOST_OF[id] === primitive.track) : undefined;
    if (box !== undefined && primitive.type === "stepOrdinal") shiftHost(ctx, box, primitive.direction === "next" ? primitive.steps : -primitive.steps, run.ruleRef);
    // An Event rise in Europe stops at the Europe Ban marker cap (04 s3.6).
    else if (primitive.type === "adjustTrack" && primitive.track === TRACK.europe) adjustEurope(ctx, primitive.delta, run.ruleRef);
    else if (primitive.type === "movePieces") moveWithFaces(run, cursor, primitive);
    else ctx.apply(primitive);
    return;
  }
  const terms = { ruleset: ctx.ruleset, state: ctx.state, control: control(ctx.ruleset, ctx.state), selected: cursor.selected };
  switch (e.type) {
    case "choice": {
      const labels = e.options.map((o) => o.label);
      const value = answer(run, cursor, { kind: "option", prompt: "Choose one option.", options: labels, min: 1, max: 1 });
      const index = typeof value === "number" ? value : labels.indexOf(asString(value) ?? "");
      const picked = e.options[index];
      if (picked === undefined) ask(run, "badAnswer", `That option is not on the card. ${cite("5.1")}: this card permits ${listed(labels, "or")}. Choose one of them.`);
      ctx.log("ChoiceMade", { choice: picked.label, faction: run.faction }, run.ruleRef, "PA-01");
      runList(run, cursor, picked.effects);
      return;
    }
    case "conditional": {
      // Game terms ignore the space; a space term reads the current pick, else the first space.
      const at = cursor.selected ?? ctx.ruleset.spaces[0]?.id ?? "";
      runList(run, cursor, matches(terms, at, e.if) ? e.then : e.else);
      return;
    }
    case "forEachSpace": {
      const open = ctx.ruleset.spaces.filter((s) => matches(terms, s.id, e.where)).map((s) => s.id);
      const min = Math.min(e.min, open.length);
      const max = Math.min(e.max, open.length);
      let picks = open;
      if (e.all !== true) {
        const value = answer(run, cursor, { kind: "spaces", prompt: min === max ? `Choose ${String(max)} ${max === 1 ? "space" : "spaces"}.` : `Choose ${String(min)} to ${String(max)} spaces.`, options: open, min, max });
        picks = asList(value).map(String);
        if (!Array.isArray(value) || picks.length < min || picks.length > max || new Set(picks).size !== picks.length || !picks.every((p) => open.includes(p))) {
          ask(run, "badAnswer", `You selected ${String(picks.length)} spaces. ${cite("5.1")}: this card needs ${min === max ? String(min) : `${String(min)} to ${String(max)}`} different spaces. Permitted: ${listed(open.map((id) => placeName(ctx.ruleset, id))) || "none"}. Start the Event again and correct the selection.`);
        }
        ctx.log("ChoiceMade", { spaces: picks, faction: run.faction }, run.ruleRef, "PA-01");
      }
      const outer = cursor.selected;
      for (const pick of picks) {
        cursor.selected = pick;
        runList(run, cursor, e.effects);
      }
      cursor.selected = outer;
      return;
    }
    case "forEachPiece": {
      const inventory = Object.fromEntries(ctx.ruleset.spaces.filter(s => matches(terms, s.id, e.where)).map(s => [s.id, count(ctx.state, s.id, e.piece, e.state)]));
      const max = Math.min(e.max, Object.values(inventory).reduce((a, n) => a + n, 0));
      const n = countOf(run, cursor, {min: Math.min(e.min, max), max}, things(e.piece));
      const outer = cursor.selected;
      for (let i = 0; i < n; i++) {
        const options = Object.keys(inventory).filter(id => (inventory[id] ?? 0) > 0);
        const value = answer(run, cursor, {kind: "spaces", prompt: `Choose one ${thing(e.piece)} (${String(i + 1)} of ${String(n)})`, options, min: 1, max: 1});
        const picks = asList(value);
        const id = picks[0];
        if (!Array.isArray(value) || picks.length !== 1 || typeof id !== "string" || !options.includes(id)) ask(run, "badAnswer", `That choice is not one listed space. ${cite("5.1")}: this card takes one ${thing(e.piece)} at a time, from a space that it permits. Choose one listed space.`);
        inventory[id] = (inventory[id] ?? 0) - 1;
        cursor.selected = id;
        runList(run, cursor, e.effects);
      }
      cursor.selected = outer;
      return;
    }
    case "addModifier":
      addModifier(ctx, {id: e.id, sourceCard: ctx.state.deck.currentCard ?? "", duration: e.duration, params: e.params});
      return;
    case "freeAction":
      freeAction(run, cursor, e.action, e.constraints);
      return;
    case "note":
      ctx.log("CardNote", { text: e.text }, run.ruleRef);
      return;
    case "procedure": {
      const procedure = procedures[e.id];
      if (procedure === undefined) throw new RangeError(`Unknown procedure "${e.id}"`);
      if (e.id === "hizbullah.unattributed") {
        // DK-053 (DEC-114): with an Office and a Guerrilla in the target space, the executing faction chooses.
        const found = unattributedTarget(ctx);
        if (found !== undefined && found.kinds.length > 1) {
          const labels = ["Office", "Guerrilla"];
          const value = answer(run, cursor, { kind: "option", prompt: `Remove an Office or a Guerrilla in ${placeName(ctx.ruleset, found.space)}`, options: labels, min: 1, max: 1, space: found.space });
          const index = typeof value === "number" ? value : labels.indexOf(asString(value) ?? "");
          if (index !== 0 && index !== 1) ask(run, "badAnswer", `That option is not on the card. ${cite("5.1")}: this card removes an Office or a Guerrilla. Choose one of them.`);
          unattributedKillings(ctx, index === 0 ? "office" : "guerrilla");
        } else unattributedKillings(ctx);
        return;
      }
      procedure(ctx);
      return;
    }
    default:
      return;
  }
}

const TERRAIN_WORDS: Readonly<Record<string, string>> = { mountain: "Mountain", plain: "Plain", city: "City" };

/**
 * Why a card's limits refuse `id` for its free action, or null. `activeGuerrillas` (DK-097): each
 * location needs an Active Guerrilla, so a Base-only space is refused.
 */
function locationProblem(ctx: Exec, id: string, allowed: readonly string[], terrain: readonly string[], constraints: JsonObject): string | null {
  const { ruleset, state } = ctx;
  const name = placeName(ruleset, id);
  if (allowed.length > 0 && !allowed.includes(id)) return `${name} is not a location that this card permits`;
  if (terrain.length > 0 && !terrain.includes(ruleset.spaces.find((s) => s.id === id)?.terrain ?? "")) return `${name} is ${terrainName(ruleset, id)}`;
  if (constraints["undergroundAndTroops"] === true && (count(state, id, PIECE.guerrilla, FACE.underground) === 0 || count(state, id, PIECE.troops) === 0)) return `${name} does not have both an Underground Guerrilla and Troops`;
  return constraints["activeGuerrillas"] === true && count(state, id, PIECE.guerrilla, FACE.active) === 0 ? `${name} has no Active Guerrillas` : null;
}

/** A free Op or SA (05 s5 item 4): no Resources cost, no eligibility change. Answer: its plan, or null to skip. */
function freeAction(run: EventRun, cursor: Cursor, action: string, constraints: JsonObject): void {
  const { ctx } = run;
  const handler = actionHandlers[action];
  if (handler === undefined) ask(run, "unknownAction", `The card grants an action that the app does not have. ${APP_FAULT}`);
  const saId = asString(constraints["sa"]);
  const value = answer(run, cursor, { kind: "plan", prompt: `Plan the free ${actionName(action)}, or skip it.`, options: [], min: 0, max: 1, action, ...(saId === null ? {} : { sa: saId }) });
  if (value === null) {
    cursor.previous = [];
    ctx.log("EffectSkipped", { effect: "freeAction", action, reason: "declined" }, run.ruleRef);
    return;
  }
  const plan = asObject(value);
  const part = plan === null ? null : readPart(plan);
  if (plan === null || part === null) ask(run, "badAnswer", `The app sent an incomplete plan for the free ${actionName(action)}. ${APP_FAULT}`);
  const saPlan = asObject(plan["sa"]);
  const planned = saPlan === null ? null : readPart(saPlan);
  // `saOptional`: an SA with no locations is left out (Area Domination Village Clearance).
  const saPart = constraints["saOptional"] === true && (planned === null || planned.locations.length === 0) ? null : planned;
  for (const p of [part, saPart]) {
    const twice = p?.locations.find((loc, i) => p.locations.indexOf(loc) !== i);
    if (twice !== undefined) ask(run, "badAnswer", `The free action has ${placeName(ctx.ruleset, twice)} two times. ${cite("3.1")}: an action selects each location once. Remove one of them.`);
  }
  const allowed = constraints["withinPrevious"] === true ? [...cursor.previous] : asList(constraints["spaces"]).map(String);
  if (constraints["withinPrevious"] === true && allowed.length === 0) ask(run, "eventConstraint", `The free ${actionName(action)} has no permitted space. ${cite("5.1")}: this card lets it use only the spaces of the action before it, and that action selected none. Skip this action.`);
  const terrain = asList(constraints["terrain"]).map(String);
  const max = typeof constraints["maxLocations"] === "number" ? constraints["maxLocations"] : null;
  const broken = part.locations.length === 0 ? "The free action has no location" : max !== null && part.locations.length > max ? `You selected ${String(part.locations.length)} locations`
    : part.locations.map((id) => locationProblem(ctx, id, allowed, terrain, constraints)).find((p) => p !== null) ?? null;
  if (broken !== null) {
    const limits = [max === null ? "" : `at most ${String(max)} ${max === 1 ? "location" : "locations"}`, allowed.length === 0 ? "" : `only ${listed(allowed.map((id) => placeName(ctx.ruleset, id)), "or")}`, terrain.length === 0 ? "" : `only ${listed(terrain.map((t) => TERRAIN_WORDS[t] ?? "other"), "or")} spaces`].filter((l) => l !== "");
    ask(run, "eventConstraint", `${broken}. ${cite("5.1")}: a free ${actionName(action)} keeps the location limits of its card. ${limits.length === 0 ? "" : `This card permits ${listed(limits)}. `}Correct the locations or skip the action.`);
  }
  const options: ActionOptions = { faction: handler.faction, limited: false, free: true, constraints, op: null, sa: constraints["saOptional"] === true && saPart === null ? null : saId, opLocations: [], saLocations: saPart?.locations ?? [], subActions: [] };
  const sa = saId === null || (constraints["saOptional"] === true && saPart === null) ? undefined : actionHandlers[saId];
  // Free Event actions count for the ceasefire table (07 s7.2).
  applyRestraint(ctx, handler.faction, [{ id: action, part }, ...(saId === null || saPart === null ? [] : [{ id: saId, part: saPart }])]);
  // Decision 18 (rules 3.1, 5.1; DEC-95, D5): a free Operation's locations need an applied effect too.
  // Only entries after the ceasefire marker are judged.
  const mark = ctx.entries.length;
  const runSa = (): void => {
    if (sa === undefined) return;
    // `saAtCost`: the SA is not free (Area Domination Village Clearance "at normal cost", DEC-69 point 9).
    const saOptions: ActionOptions = { ...options, free: constraints["saAtCost"] !== true, op: action, sa: null, opLocations: part.locations, saLocations: [] };
    const found = sa.check(ctx.ruleset, ctx.state, saPart ?? { locations: [], perLocation: {} }, saOptions);
    if (found.length > 0) ask(run, found[0]?.code ?? "badAnswer", found.map((v) => v.message).join(" "));
    const cost = sa.cost(ctx.ruleset, ctx.state, saPart ?? { locations: [], perLocation: {} }, saOptions);
    const have = resources(ctx.ruleset, ctx.state, sa.faction);
    if (cost > have) ask(run, "cannotPay", cannotPayMessage(sa.faction, `This ${actionName(sa.id)}`, cost, have, "Remove the Special Activity."));
    sa.execute(ctx, saPart ?? { locations: [], perLocation: {} }, saOptions);
  };
  // `saTiming: after`: the SA meets the board after the action (Area Domination, doc 31 s3 item 2).
  const after = constraints["saTiming"] === "after";
  if (!after) runSa();
  const found = handler.check(ctx.ruleset, ctx.state, part, options);
  if (found.length > 0) ask(run, found[0]?.code ?? "badAnswer", found.map((v) => v.message).join(" "));
  ctx.log("ChoiceMade", { freeAction: action, locations: [...part.locations] }, run.ruleRef);
  handler.execute(ctx, part, options);
  if (after) runSa();
  const still = rolled(ctx.entries.slice(mark)) ? [] : inactiveLocations(part.locations, ctx.entries.slice(mark));
  if (still[0] !== undefined) ask(run, NO_EFFECT, noEffectMessage(ctx.ruleset, ctx.state, action, still[0]));
  cursor.previous = part.locations;
}

function readPart(o: JsonObject): ActionPart | null {
  const locations = asList(o["locations"]);
  const per = o["perLocation"] === undefined ? {} : asObject(o["perLocation"]);
  if (!locations.every((l) => typeof l === "string") || per === null) return null;
  return { locations: locations.filter((l) => typeof l === "string"), perLocation: per as Readonly<Record<string, JsonObject>> };
}

/** Run an effect list. Throws AnswerNeeded at a missing or bad answer. */
export function runEffects(run: EventRun, effects: readonly CardEffect[]): void {
  runList(run, { next: 0, selected: null, previous: [] }, effects);
}
