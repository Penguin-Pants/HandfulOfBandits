// Map piece take (DEC-107; rules 1.4.2): when a needed piece type has none Available, its owner takes a
// piece of that type from a map space. Never Village Guards. Never from the target space. External
// boxes and spaces selected in the same Operation may be sources. One module holds the rule for
// engine, server, UI and bots.
import { createExec, type Exec } from "../../core/exec.ts";
import type { GameState, JsonObject, LogEntry, PieceSource, Ruleset, Violation } from "../../core/types.ts";
import { at } from "./action.ts";
import { count } from "./common.ts";
import { PIECE } from "./ids.ts";
import { amount, APP_FAULT, cite, placeName, thing } from "../say.ts";
import { asCount, asObject, asString } from "./plan.ts";

const ruleRef = "DEC-107";

/** One drafted take: `count` pieces of `piece` from `space` (face `state`; null: any face). */
export interface Take {
  readonly piece: string;
  readonly space: string;
  readonly state: string | null;
  readonly count: number;
}

/** Piece types that may never be taken from the map (DEC-107 item 1). */
export function takeable(piece: string): boolean {
  return piece !== PIECE.guards;
}

/** The `take` list of one location's choices. Absent: none. Null: malformed. */
export function readTakes(choices: JsonObject | undefined): Take[] | null {
  const raw = choices?.["take"];
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const out: Take[] = [];
  for (const item of raw as unknown[]) {
    const o = asObject(item);
    const piece = asString(o?.["piece"]);
    const space = asString(o?.["space"]);
    const face = o?.["state"] === undefined || o["state"] === null ? null : asString(o["state"]);
    const n = asCount(o?.["count"], 1);
    if (o === null || piece === null || space === null || n === null || n < 1 || (o["state"] !== undefined && o["state"] !== null && face === null)) return null;
    out.push({ piece, space, state: face, count: n });
  }
  return out;
}

/** The `takeFrom` list for one placement of `piece` (DEC-107). */
export function sourcesFor(takes: readonly Take[], piece: string): PieceSource[] {
  return takes.filter((t) => t.piece === piece).map((t) => ({ space: t.space, state: t.state, count: t.count }));
}

/** Pieces of `piece` the drafted takes of every location supply. */
export function takenTotal(part: { readonly locations: readonly string[]; readonly perLocation: Readonly<Record<string, JsonObject>> }, piece: string): number {
  let n = 0;
  for (const loc of part.locations) for (const t of readTakes(part.perLocation[loc]) ?? []) if (t.piece === piece) n += t.count;
  return n;
}

/** Map spaces, other than `target`, that hold a piece of `piece` the owner may take (DEC-107). */
export function takeSources(ruleset: Ruleset, state: GameState, piece: string, target: string): string[] {
  if (!takeable(piece)) return [];
  return ruleset.spaces.map((s) => s.id).filter((id) => id !== target && count(state, id, piece) > 0);
}

/** Pieces of `piece` the owner could take from the map for a placement in `target` (DEC-107). */
export function mapSupply(ruleset: Ruleset, state: GameState, piece: string, target: string): number {
  return takeSources(ruleset, state, piece, target).reduce((sum, id) => sum + count(state, id, piece), 0);
}

/**
 * Static checks of one location's drafted takes (DEC-107): well formed, a placed piece type, never
 * Guards, never the target space, a real space that holds the pieces, only when Available is empty
 * for that type. `placed` lists the piece types the location's option places.
 */
export function takeViolations(ruleset: Ruleset, state: GameState, loc: string, choices: JsonObject | undefined, placed: readonly string[]): Violation[] {
  const takes = readTakes(choices);
  const v = (code: string, message: string): Violation => at(loc, code, message, ruleRef);
  if (takes === null) return [v("takeMalformed", `The app sent an incomplete choice of pieces to take from the map. ${APP_FAULT}`)];
  const out: Violation[] = [];
  const name = placeName(ruleset, loc);
  for (const t of takes) {
    const from = placeName(ruleset, t.space);
    if (!takeable(t.piece)) out.push(v("takeGuards", `The plan takes Village Guards from ${from}. ${cite("1.4.2")}: a faction may take a piece from the map, but never Village Guards. Remove that choice.`));
    else if (!placed.includes(t.piece)) out.push(v("takePiece", `The plan takes a ${thing(t.piece)} from ${from}. The option in ${name} does not place one. ${cite("1.4.2")}: take only the type of piece that the action places. Remove that choice.`));
    else if (t.space === loc) out.push(v("takeSameSpace", `The plan takes a ${thing(t.piece)} from ${from} and places it there again. ${cite("1.4.2")}: the piece must come from another space. Choose another source.`));
    else if (!ruleset.spaces.some((s) => s.id === t.space)) out.push(v("takeWhere", `The app sent a source that is not on the map. ${APP_FAULT}`));
    else if (count(state, t.space, t.piece, t.state) < t.count) out.push(v("takeAbsent", `The plan takes ${amount(t.count, t.piece)} from ${from}, which has ${String(count(state, t.space, t.piece, t.state))}. ${cite("1.4.2")}: the source must hold the pieces. Take fewer or choose another source.`));
  }
  return out;
}

/**
 * Checks of the takes on a simulated placement (DEC-107): every drafted piece is taken. A take that
 * Available made needless, or that an earlier step of the same plan emptied, is refused.
 */
export function takeProjectionViolations(part: { readonly locations: readonly string[]; readonly perLocation: Readonly<Record<string, JsonObject>> }, entries: readonly LogEntry[]): Violation[] {
  const drafted = part.locations.reduce((sum, loc) => sum + (readTakes(part.perLocation[loc]) ?? []).reduce((s, t) => s + t.count, 0), 0);
  if (drafted === 0) return [];
  const taken = entries.reduce((sum, e) => sum + (e.kind === "EffectApplied" && e.data["taken"] === true && typeof e.data["count"] === "number" ? e.data["count"] : 0), 0);
  return taken === drafted ? [] : [at(null, "takeUnused", `The plan takes more pieces from the map than it can use. ${cite("1.4.2")}: take a piece from the map only when none of its type is Available. The source must still hold it at that point. Remove the extra pieces.`, ruleRef)];
}

/**
 * Drafted sources left after a placement took pieces (DEC-107): `entries` are the placement's log entries.
 * Two placements of one type in one space (Rally `place` and the Academy extra) share one take list.
 */
export function remainingSources(sources: readonly PieceSource[], entries: readonly LogEntry[]): PieceSource[] {
  const used = new Map<string, number>();
  for (const e of entries) if (e.kind === "EffectApplied" && e.data["taken"] === true && typeof e.data["from"] === "string" && typeof e.data["count"] === "number") used.set(e.data["from"], (used.get(e.data["from"]) ?? 0) + e.data["count"]);
  return sources.flatMap((src) => {
    const n = Math.min(src.count, used.get(src.space) ?? 0);
    used.set(src.space, (used.get(src.space) ?? 0) - n);
    return src.count - n > 0 ? [{ ...src, count: src.count - n }] : [];
  });
}

type Part = { readonly locations: readonly string[]; readonly perLocation: Readonly<Record<string, JsonObject>> };

/**
 * Dry run of a placing plan, location by location (DEC-107). A take can empty a space that a later
 * location of the same plan selects, so each later location is checked again on the board the earlier
 * ones leave (`recheck`). Then every drafted take must have happened. `placeOne` resolves one location for free.
 */
export function takeRun(ruleset: Ruleset, state: GameState, part: Part, recheck: (board: GameState, loc: string) => Violation[], placeOne: (ctx: Exec, loc: string) => void): { readonly run: Exec; readonly violations: Violation[] } {
  const run = createExec(ruleset, state, true);
  const violations: Violation[] = [];
  for (const loc of part.locations) {
    if (run.state !== state) violations.push(...recheck(run.state, loc));
    placeOne(run, loc);
  }
  return { run, violations: [...violations, ...takeProjectionViolations(part, run.entries)] };
}

/** Whether any location drafts a take (DEC-107). Plans with none keep the single dry run. */
export function draftsTakes(part: Part): boolean {
  return part.locations.some((loc) => (readTakes(part.perLocation[loc]) ?? []).length > 0);
}
