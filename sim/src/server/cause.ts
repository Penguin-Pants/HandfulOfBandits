// What caused a log entry, for the plain-language log (UI clarity round R1.3). Read from the
// entry's rule reference: an Event card line ("DK-001 shaded"), an Operation or Special Activity
// handler, a Propaganda phase handler or a rule step. Null when the reference names none of these.
import { actionHandlers } from "../engine/coin/ops/registry.ts";
import { propagandaPhases } from "../engine/coin/propaganda/registry.ts";
import { param } from "../engine/core/params.ts";
import type { Ruleset } from "../engine/core/types.ts";
import { actionForms } from "./forms.ts";

export type Cause =
  | { readonly kind: "event"; readonly card: string; readonly title: string; readonly side: string }
  | { readonly kind: "action"; readonly id: string; readonly label: string }
  | { readonly kind: "phase"; readonly id: string }
  /** A rule that no player chose at that moment, in plain words after "Reason:". */
  | { readonly kind: "reason"; readonly text: string };

type Data = Readonly<Record<string, unknown>>;
type Why = (r: Ruleset, d: Data) => string;

/** A number from the package, so a reason stays true under a variant. */
const n = (r: Ruleset, id: string): string => String(param(r, id, "number"));

/** Why a rule step changed the board, per design reference. */
const REASONS: Readonly<Record<string, Why>> = {
  "05 s3.2": () => "a faction that passes gains Resources",
  "05 s6.4 step 1": () => "the current Emergency Rule step costs Legitimacy in each Propaganda round",
  "05 s6.4 step 2": () => "each New Displacement marker costs Legitimacy once, then becomes Old",
  "05 s6.4 step 3": (r) => `${n(r, "legitimacy.receptionThreshold")} or more Reception markers are on the map`,
  "05 s6.4 step 4": (r) => `${n(r, "legitimacy.disputedThreshold")} or more Disputed Harm markers are on the map`,
  "05 s6.4 step 5": (r) => `${n(r, "covert.exposureThreshold")} or more Covert markers were face down, so one is revealed`,
  "05 s6.4 step 6": (r, d) => (d["track"] === "europe" ? `one faction has at least ${n(r, "europe.harmGap")} more Harm than the other` : `Europe is at ${n(r, "europe.drainFrom")} or more`),
  "05 s6.4 step 7": () => "1 for each that is true: Legal Space is Open with two or more Offices, an unbroken Reciprocal Restraint, no New Displacement this round",
  "05 s6.4 step 8": () => "a return from Normalizing to OHAL costs Legitimacy",
  "06 s4.3 item 4": () => "attrition, because the Attack roll was not more than the number of Troops before the Attack",
  "06 s4.3 item 5": (r) => `an Attack roll of ${n(r, "attack.bonusRoll")} adds one Guerrilla`,
  "07 s4.7": () => "Guard Abuse",
  "07 s6.3": () => "the State filed a closure case against the legal party",
  "07 s6.4 line 1": () => "the legal party is banned",
  "07 s6.4 line 2": () => "a successor party returns after the ban",
  "07 s6.4 line 4": () => "the map has fewer Offices than the limit",
  "07 s6.4 line 5": () => "the map has more Offices than the limit",
  "07 s6.4 line 6": () => "Offices reached the limit, so the prosecutor files a closure case",
  "07 s7.1": () => "a ceasefire is declared for the PKK",
  "07 s7.2": (_r, d) => (d["effect"] === "placeMarker" ? "an action that the ceasefire restricts" : "a forbidden action ended the ceasefire"),
  "07 s7.3 step 1": (_r, d) => (d["after"] === "reciprocalRestraint" ? "the State accepted the ceasefire" : "the PKK ended the ceasefire"),
  "07 s7.3 step 2": () => "a faction left Reciprocal Restraint",
  "07 s8.2": () => "the State chose this Emergency Rule step",
  "07 s10.1 item 2": () => "the fixed procedure for unattributed killings",
  "07 s10.2 item 2": () => "a card reveals a Covert marker",
  "09 s4 item 1": () => "final scoring reveals each Covert marker",
  "10 s6.2": () => "the new Campaign turns this on or off",
  "04 s3.5": () => "a card changed the ceasefire",
  "05 s5": () => "a card effect",
};

const CARD_LINE = /\b(DK-\d{3})(?: (shaded|unshaded|Always|Pivotal))?\b/;

/** `faction`: who acts, for the Civic Action and Agitation steps, which share a reference. */
export function causeOf(ruleset: Ruleset, ruleRef: string | null, data: Data = {}, faction: string | null = null): Cause | null {
  if (ruleRef === null) return null;
  const line = CARD_LINE.exec(ruleRef);
  const card = line?.[1] === undefined ? undefined : ruleset.cards[line[1]];
  if (line !== null && card !== undefined) return { kind: "event", card: card.id, title: card.title, side: line[2] ?? "Pivotal" };
  if (ruleRef === "07 s1.3" && faction !== null) return { kind: "action", id: faction === "pkk" ? "agitation" : "civicAction", label: faction === "pkk" ? "Agitation" : "Civic Action" };
  const handler = Object.values(actionHandlers).find((h) => h.ruleRef === ruleRef);
  if (handler !== undefined) return { kind: "action", id: handler.id, label: actionForms.find((f) => f.id === handler.id)?.label ?? handler.id };
  const phase = ruleset.sequence.propagandaPhases.find((p) => propagandaPhases[p]?.ruleRef === ruleRef);
  if (phase !== undefined) return { kind: "phase", id: phase };
  const why = REASONS[ruleRef];
  if (why !== undefined) return { kind: "reason", text: why(ruleset, data) };
  // "06 s3.4 effect 2" belongs to Village Clearance.
  const parent = ruleRef.replace(/ (?:item|step|line|effect) \S+$/, "");
  return parent === ruleRef ? null : causeOf(ruleset, parent, data, faction);
}

/** The title of a card ID, or of each card in a list. Null when the ID is not a card. */
export function cardTitle(ruleset: Ruleset, id: unknown): string | null {
  if (Array.isArray(id)) return id.map((c) => cardTitle(ruleset, c)).filter((t) => t !== null).join('", "') || null;
  return typeof id === "string" ? (ruleset.cards[id]?.title ?? null) : null;
}
