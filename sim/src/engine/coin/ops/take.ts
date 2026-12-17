// Map piece take (DEC-103; rules 1.4.2): when a needed piece type has none Available, its owner takes a
// piece of that type from a map space. Never Village Guards. Never from the target space. External
// boxes and spaces selected in the same Operation may be sources. One module holds the rule for
// engine, server, UI and bots.
import { createExec, type Exec } from "../../core/exec.ts";
import type { GameState, JsonObject, LogEntry, PieceSource, Ruleset, Violation } from "../../core/types.ts";
import { at } from "./action.ts";
import { count } from "./common.ts";
import { PIECE } from "./ids.ts";
import { asCount, asObject, asString } from "./plan.ts";

const ruleRef = "DEC-103";

/** One drafted take: `count` pieces of `piece` from `space` (face `state`; null: any face). */
export interface Take {
  readonly piece: string;
  readonly space: string;
  readonly state: string | null;
  readonly count: number;
}

/** Piece types that may never be taken from the map (DEC-103 item 1). */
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

/** The `takeFrom` list for one placement of `piece` (DEC-103). */
export function sourcesFor(takes: readonly Take[], piece: string): PieceSource[] {
  return takes.filter((t) => t.piece === piece).map((t) => ({ space: t.space, state: t.state, count: t.count }));
}

/** Pieces of `piece` the drafted takes of every location supply. */
export function takenTotal(part: { readonly locations: readonly string[]; readonly perLocation: Readonly<Record<string, JsonObject>> }, piece: string): number {
  let n = 0;
  for (const loc of part.locations) for (const t of readTakes(part.perLocation[loc]) ?? []) if (t.piece === piece) n += t.count;
  return n;
}

/** Map spaces, other than `target`, that hold a piece of `piece` the owner may take (DEC-103). */
export function takeSources(ruleset: Ruleset, state: GameState, piece: string, target: string): string[] {
  if (!takeable(piece)) return [];
  return ruleset.spaces.map((s) => s.id).filter((id) => id !== target && count(state, id, piece) > 0);
}

/** Pieces of `piece` the owner could take from the map for a placement in `target` (DEC-103). */
export function mapSupply(ruleset: Ruleset, state: GameState, piece: string, target: string): number {
  return takeSources(ruleset, state, piece, target).reduce((sum, id) => sum + count(state, id, piece), 0);
}

/**
 * Static checks of one location's drafted takes (DEC-103): well formed, a placed piece type, never
 * Guards, never the target space, a real space that holds the pieces, only when Available is empty
 * for that type. `placed` lists the piece types the location's option places.
 */
export function takeViolations(ruleset: Ruleset, state: GameState, loc: string, choices: JsonObject | undefined, placed: readonly string[]): Violation[] {
  const takes = readTakes(choices);
  const v = (code: string, message: string): Violation => at(loc, code, message, ruleRef);
  if (takes === null) return [v("takeMalformed", "Each take names a piece, a space and a count of 1 or more.")];
  const out: Violation[] = [];
  for (const t of takes) {
    if (!takeable(t.piece)) out.push(v("takeGuards", "Village Guards cannot be taken from the map (DEC-103)."));
    else if (!placed.includes(t.piece)) out.push(v("takePiece", `This option places no ${t.piece}.`));
    else if (t.space === loc) out.push(v("takeSameSpace", "Take the piece from another space (DEC-103)."));
    else if (!ruleset.spaces.some((s) => s.id === t.space)) out.push(v("takeWhere", `Unknown space ${t.space}.`));
    else if (count(state, t.space, t.piece, t.state) < t.count) out.push(v("takeAbsent", `${t.space} holds fewer than ${String(t.count)} ${t.piece}.`));
  }
  return out;
}

/**
 * Checks of the takes on a simulated placement (DEC-103): every drafted piece is taken. A take that
 * Available made needless, or that an earlier step of the same plan emptied, is refused.
 */
export function takeProjectionViolations(part: { readonly locations: readonly string[]; readonly perLocation: Readonly<Record<string, JsonObject>> }, entries: readonly LogEntry[]): Violation[] {
  const drafted = part.locations.reduce((sum, loc) => sum + (readTakes(part.perLocation[loc]) ?? []).reduce((s, t) => s + t.count, 0), 0);
  if (drafted === 0) return [];
  const taken = entries.reduce((sum, e) => sum + (e.kind === "EffectApplied" && e.data["taken"] === true && typeof e.data["count"] === "number" ? e.data["count"] : 0), 0);
  return taken === drafted ? [] : [at(null, "takeUnused", "Take pieces from the map only when none is Available, and only from a space that still holds them (DEC-103).", ruleRef)];
}

/**
 * Drafted sources left after a placement took pieces (DEC-103): `entries` are the placement's log entries.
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
 * Dry run of a placing plan, location by location (DEC-103). A take can empty a space that a later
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

/** Whether any location drafts a take (DEC-103). Plans with none keep the single dry run. */
export function draftsTakes(part: Part): boolean {
  return part.locations.some((loc) => (readTakes(part.perLocation[loc]) ?? []).length > 0);
}
