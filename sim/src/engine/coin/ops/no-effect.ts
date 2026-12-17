// Decision 18 (m-17; rules 3.1) as revised by DEC-95: each selected location must have an effect
// applied there, by the Operation or its Special Activity. Callers pass the log entries of a dry run.
import type { LogEntry } from "../../core/types.ts";
import { RESTRAINT_RULE_REF } from "../ceasefire.ts";
import { EUROPE_SPACE, TRACK } from "./ids.ts";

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
    // DEC-103: a piece taken from the map names its source as `space` and its target as `to`.
    if (d["effect"] === "placePieces" && d["taken"] === true && typeof d["to"] === "string") active.add(d["to"]);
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

export function noEffectMessage(loc: string): string {
  return `Nothing would happen in ${loc}. Select only locations where the Operation or its Special Activity does something (rules 3.1).`;
}
