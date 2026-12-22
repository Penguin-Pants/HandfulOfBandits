// Words for refusal messages: rulebook citations and printed names. A refusal states the problem in
// this move, cites the player rulebook (docs/rules/prototype-rules.md) with the rule in plain words
// and gives a way forward. A fault that no rule causes says so with APP_FAULT, so a player can tell a
// rule from a bug. `ruleRef` keeps the design reference for logs and feedback reports.
// test/refusal-messages.test.ts checks the titles against the rulebook and scans the messages for IDs.
import type { FactionId, GameState, Ruleset } from "../core/types.ts";
import { count, space } from "./ops/common.ts";
import { FACE, FACTION, HOST_OF, MARKER, PIECE, TRACK } from "./ops/ids.ts";

/** Rulebook sections that refusals cite, with their printed titles. */
export const RULEBOOK = {
  "1.3.4": "Western Cities",
  "1.4.2": "Finite supply",
  "1.4.3": "Stacking",
  "1.6": "Support and Opposition",
  "1.7": "Resources, Legitimacy and Europe",
  "2.3": "Choices on an Event Card",
  "2.6": "Limited Operations",
  "2.7": "Timing and Randomness",
  "3.1": "General Procedure",
  "3.2": "State Operations",
  "3.2.1": "Train",
  "3.2.2": "Garrison",
  "3.2.3": "Sweep",
  "3.2.4": "Assault",
  "3.3": "PKK Operations",
  "3.3.1": "Rally",
  "3.3.2": "March",
  "3.3.3": "Attack",
  "3.3.4": "Coerce",
  "3.6.1": "Civic Action",
  "3.6.2": "Agitation",
  "4.1": "General Rules",
  "4.2": "State Special Activities",
  "4.2.1": "Air Mobility",
  "4.2.2": "Cross-Border",
  "4.2.3": "Diplomacy",
  "4.2.4": "Village Clearance",
  "4.2.5": "Covert Action",
  "4.3": "PKK Special Activities",
  "4.3.1": "Ambush",
  "4.3.2": "Extort",
  "4.3.3": "Strike Collaborators",
  "4.3.4": "Host Pressure",
  "5.1": "Executing Events",
  "5.2": "Capabilities and Momentum",
  "5.3": "Pivotal Events",
  "6.0": "Propaganda Rounds",
  "6.3": "Guard Upkeep",
  "6.6": "State Civic Action",
  "6.7": "PKK Agitation and Final-Round End",
  "6.8": "Redeploy",
  "8.1": "Host Postures",
  "8.2": "Emergency Rule",
  "8.5": "Legal Politics",
  "8.6": "Ceasefire",
} as const;
export type RuleNumber = keyof typeof RULEBOOK;

/** "Rule 3.3.1 (Rally)". The UI links the number to the Rules screen. */
export function cite(rule: RuleNumber): string {
  return `Rule ${rule} (${RULEBOOK[rule]})`;
}

/** Ends a message about a command that the app built wrong: no rule refuses it. */
export const APP_FAULT = "This is an app problem, not a rule. Select the action again. If the message returns, report it with a note.";

const PIECE_WORDS: Readonly<Record<string, readonly [one: string, many: string]>> = {
  [PIECE.troops]: ["Troop", "Troops"],
  [PIECE.police]: ["Police", "Police"],
  [PIECE.guards]: ["Village Guard", "Village Guards"],
  [PIECE.stateBase]: ["State Base", "State Bases"],
  [PIECE.guerrilla]: ["Guerrilla", "Guerrillas"],
  [PIECE.pkkBase]: ["PKK Base", "PKK Bases"],
};
const MARKER_WORDS: Readonly<Record<string, string>> = {
  [MARKER.stateHarm]: "State Harm",
  [MARKER.pkkHarm]: "PKK Harm",
  [MARKER.coercion]: "Coercion",
  [MARKER.displacement]: "Displacement",
  [MARKER.reception]: "Reception",
};

/** "no Guerrillas", "1 Troop", "2 Coercion markers", "3 Underground Guerrillas". */
export function amount(n: number, id: string, adjective = ""): string {
  const marker = MARKER_WORDS[id];
  const [one, many] = marker === undefined ? (PIECE_WORDS[id] ?? ["piece", "pieces"]) : [`${marker} marker`, `${marker} markers`];
  return [n === 0 ? "no" : String(n), adjective, n === 1 ? one : many].filter((w) => w !== "").join(" ");
}

/** One piece or marker with no number: "Guerrilla", "Coercion marker". */
export function thing(id: string): string {
  return MARKER_WORDS[id] === undefined ? (PIECE_WORDS[id]?.[0] ?? "piece") : `${MARKER_WORDS[id]} marker`;
}

/** Many pieces with no number: "Guerrillas". */
export function things(id: string): string {
  return PIECE_WORDS[id]?.[1] ?? "pieces";
}

/** "a, b and c". */
export function listed(items: readonly string[], joiner: "and" | "or" = "and"): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${joiner} ${items.at(-1) ?? ""}`;
}

/** The printed name of a space or box. */
export function placeName(ruleset: Ruleset, id: string): string {
  return space(ruleset, id)?.name ?? "a place that is not on the map";
}

/** A number a player entered, for "You planned ... in Mardin". Null: not a whole number of 0 or more. */
export function entered(n: number | null): string {
  return n === null ? "an invalid number of" : String(n);
}

const titled = (text: string): string => text.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

/** "pkk.host-pressure" as "Host Pressure". */
export function actionName(id: string): string {
  return id === "state.cross-border" ? RULEBOOK["4.2.2"] : titled(id.slice(id.indexOf(".") + 1));
}

/** "the State" or "the PKK". `start`: at the start of a sentence. */
export function factionName(id: FactionId, start = false): string {
  return `${start ? "The" : "the"} ${id === "pkk" ? "PKK" : titled(id)}`;
}

/** "Enter 2 or less" or "Enter 0": the way forward when a number is too high. */
export function enterAtMost(n: number): string {
  return `Enter ${n === 0 ? "0" : `${String(n)} or less`}`;
}

/** "1 Resource", "3 Resources". */
export function price(n: number): string {
  return `${String(n)} ${n === 1 ? "Resource" : "Resources"}`;
}

/** Refusal of a plan that costs more than the faction has when it pays (rules 1.7). */
export function cannotPayMessage(faction: FactionId, what: string, cost: number, have: number, way: string): string {
  return `${what} costs ${price(cost)}. ${factionName(faction, true)} has ${String(have)} at that point. ${cite("1.7")}: pay the full cost before the action. ${way}`;
}

/** A refusal without its last sentence, the way forward: for an action that is already over. */
export function withoutAdvice(message: string): string {
  return message.replace(/ [^.]+\.$/, "");
}

/** The rule section that an Operation or Special Activity has. */
export function ruleOf(action: string): string {
  const rules = Object.keys(RULEBOOK) as RuleNumber[];
  return cite(rules.find((rule) => RULEBOOK[rule] === actionName(action)) ?? "3.1");
}

/** "a Mountain", "a Plain" or "a City"; "an external box" for the rest. */
export function terrainName(ruleset: Ruleset, id: string): string {
  const s = space(ruleset, id);
  return s?.kind !== "domestic" || s.terrain === null ? "an external box" : `a ${titled(s.terrain)}`;
}

/** "Mardin has 2 Active Guerrillas and none Underground." */
export function noUnderground(ruleset: Ruleset, state: GameState, id: string): string {
  const active = count(state, id, PIECE.guerrilla, FACE.active);
  return `${placeName(ruleset, id)} has ${active === 0 ? "no Guerrillas" : `${amount(active, PIECE.guerrilla, "Active")} and none Underground`}.`;
}

/** "no State Control (State pieces: 3, PKK pieces: 3)": the counts that decide Control (rules 1.5). */
export function noControl(ruleset: Ruleset, state: GameState, id: string, faction: FactionId): string {
  const pieces = (f: FactionId): number => ruleset.pieces.filter((p) => p.faction === f && p.countsForControl).reduce((n, p) => n + count(state, id, p.id), 0);
  return `no ${faction === FACTION.pkk ? "PKK" : "State"} Control (State pieces: ${String(pieces(FACTION.state))}, PKK pieces: ${String(pieces(FACTION.pkk))})`;
}

/** "Mardin has no Police and no Troops." from the reasons that hold. */
export function lacks(ruleset: Ruleset, id: string, reasons: readonly (string | false)[]): string {
  return `${placeName(ruleset, id)} has ${listed(reasons.filter((r) => r !== false))}.`;
}

const BOX_WORDS: Readonly<Record<string, string>> = { event: "Event", limitedOp: "Limited Op", opOnly: "Op Only", opSa: "Op + SA", pass: "Pass" };

/** The printed name of an initiative box. */
export function boxName(id: string): string {
  return BOX_WORDS[id] ?? "unknown";
}

/** "Passive Support" for the level of a space. */
export function levelName(state: GameState, id: string): string {
  const level = state.spaces[id]?.level ?? null;
  if (level === null) return "no support level";
  return level === 0 ? "Neutral" : `${Math.abs(level) === 1 ? "Passive" : "Active"} ${level > 0 ? "Support" : "Opposition"}`;
}

/** "Host", "Tolerant", "Restricted", "Hostile" or "Aligned" for a host box. */
export function postureName(state: GameState, box: string): string {
  return titled(String(state.tracks[HOST_OF[box] ?? ""] ?? "without a host"));
}

const EMERGENCY_WORDS: Readonly<Record<string, string>> = { martialLaw: "Martial Law", ohal: "OHAL", ohalExtendedPowers: "OHAL Extended Powers", normalizing: "Normalizing" };

/** The printed name of an Emergency Rule step. */
export function emergencyName(step: unknown): string {
  return EMERGENCY_WORDS[String(step)] ?? "not set";
}

/** "Emergency Rule is OHAL. The Campaign is C2." */
export function era(state: GameState): string {
  return `Emergency Rule is ${emergencyName(state.tracks[TRACK.emergencyRule])}. The Campaign is ${state.turn.campaign ?? "not set"}.`;
}

const PHASE_WORDS: Readonly<Record<string, string>> = {
  victory: "Victory",
  resources: "Resources",
  upkeep: "Guard Upkeep",
  legitimacy: "Legitimacy and Emergency Rule",
  legalPolitics: "Legal Politics",
  civicAction: "State Civic Action",
  agitation: "PKK Agitation",
  redeploy: "Redeploy",
  reset: "Reset",
};

/** The printed name of a Propaganda step. */
export function phaseName(id: unknown): string {
  return PHASE_WORDS[String(id)] ?? "unknown";
}
