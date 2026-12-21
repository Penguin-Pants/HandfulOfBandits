// The wording check for refusals: each message cites a player rule by number and printed title, or
// says that the app is at fault, and shows no internal ID or design-document reference.
// `codes` in test/board.ts runs it on every refusal that the engine tests provoke.
import type { Violation } from "../src/engine/core/types.ts";
import { APP_FAULT, RULEBOOK } from "../src/engine/coin/say.ts";
import { kurdish } from "./kurdish-package.ts";

const ids = [...kurdish.ruleset.spaces, ...kurdish.ruleset.pieces, ...kurdish.ruleset.markers, ...kurdish.ruleset.tracks].map((x) => x.id).filter((id) => id !== "ceasefire"); // the track ID is also a plain word
const INTERNAL: readonly (readonly [string, RegExp])[] = [
  ["an engine ID", new RegExp(String.raw`(?<![\w-])(?:${ids.map((id) => id.replace(/[.]/g, "[.]")).join("|")}|pkk)(?![\w-])`)],
  ["a camelCase or dotted ID", /\b[a-z]+[A-Z]\w*|\b(?:state|pkk)\.[a-z]/],
  ["a design reference", /\b(?:DEC|DK|PA|DD|IR|FB)-\d|\b\d\d s\d/],
  ["a missing value", /undefined|null|NaN|\[object|unknown/],
  ["code punctuation", /[{}"`]|\(\)| {2}/],
];

/** What is wrong with the wording of a refusal; empty when nothing is. A question (needsAnswer) needs no rule. */
export function refusalFaults(v: Violation): string[] {
  const found = INTERNAL.filter(([, re]) => re.test(v.message)).map(([what]) => what);
  const cited = [...v.message.matchAll(/Rule (\d+\.\d+(?:\.\d+)?) \(([^)]+)\)/g)];
  if (cited.some(([, rule, title]) => (RULEBOOK as Readonly<Record<string, string>>)[rule ?? ""] !== title)) found.push("a wrong rule title");
  if (cited.length === 0 && v.question === undefined && !v.message.endsWith(APP_FAULT) && !v.message.includes("a limit of the app, not a rule")) found.push("no rule citation");
  return found.map((what) => `${v.code}: ${what} in "${v.message}"`);
}
