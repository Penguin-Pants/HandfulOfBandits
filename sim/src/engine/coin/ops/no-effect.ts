// Decision 18 (m-17; rules 3.1) as revised by DEC-95: each selected location must have an effect
// applied there, by the Operation or its Special Activity. Callers pass the log entries of a dry run.
import type { GameState, LogEntry, Ruleset } from "../../core/types.ts";
import { RESTRAINT_RULE_REF } from "../ceasefire.ts";
import { actionName, amount, cite, listed, placeName } from "../say.ts";
import { count } from "./common.ts";
import { EUROPE_SPACE, FACE, PIECE, TRACK } from "./ids.ts";

export const NO_EFFECT = "locationNoEffect";

/** Locations that an applied effect in `entries` names (DEC-95). */
function activeLocations(entries: readonly LogEntry[]): Set<string> {
  const active = new Set<string>();
  for (const e of entries) {
    // The ceasefire restraint marker names the first selected location; it is not activity (07 s7.2).
    if (e.kind !== "EffectApplied" || e.ruleRef === RESTRAINT_RULE_REF) continue;
    const d = e.data;
    if (typeof d["space"] === "string") active.add(d["space"]);
    // Only a move uses `from` and `to` for spaces; other effects use them for faces, sides and pools.
    // A move that stays in place is logged as applied but is no activity.
    if (d["effect"] === "movePieces" && d["from"] !== d["to"]) for (const k of [d["from"], d["to"]]) if (typeof k === "string") active.add(k);
    // Europe: any change of the Europe track, from any source (DEC-95, D7). A clamped step logs no change.
    if (d["track"] === TRACK.europe && d["before"] !== d["after"]) active.add(EUROPE_SPACE);
  }
  return active;
}

/** Selected locations with no applied effect in `entries` (DEC-95). */
export function inactiveLocations(locations: readonly string[], entries: readonly LogEntry[]): string[] {
  const active = activeLocations(entries);
  return locations.filter((loc) => !active.has(loc));
}

/** A dry run that rolled a die is not judged, so legality never shows a random result. */
export function rolled(entries: readonly LogEntry[]): boolean {
  return entries.some((e) => e.kind === "DieRolled");
}

/** Refusal of a location that the action changes nothing in, with the pieces that decide it (rules 3.1). */
export function noEffectMessage(ruleset: Ruleset, state: GameState, action: string, loc: string): string {
  const name = placeName(ruleset, loc);
  const pieces = [...["troops", "police", "guards"].map((id) => amount(count(state, loc, id), id)), amount(count(state, loc, PIECE.guerrilla, FACE.active), PIECE.guerrilla, "Active"), amount(count(state, loc, PIECE.guerrilla, FACE.underground), PIECE.guerrilla, "Underground"), amount(count(state, loc, PIECE.pkkBase), PIECE.pkkBase)];
  const board = loc === EUROPE_SPACE ? `Europe is at ${String(state.tracks[TRACK.europe])}` : `It has ${listed(pieces)}`;
  return `This ${actionName(action)} changes nothing in ${name}. ${board}. ${cite("3.1")}: the action must place, remove, move or flip something in each selected location, or shift its level. Change the plan there or remove the location.`;
}
