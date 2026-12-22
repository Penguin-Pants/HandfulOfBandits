// The printed rule behind a design reference, in plain words. The engine, the package and the log keep
// design references ("06 s4.1", "DK-001 shaded", "PA-07") for developers and feedback reports. A screen
// shows the printed rule or the card text instead, so a player can compare what happened with the rule.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ruleset } from "../engine/core/types.ts";

const RULES = join(import.meta.dirname, "..", "..", "..", "docs", "rules", "prototype-rules.md");

/** The rulebook as committed (docs/rules/prototype-rules.md). */
export const rulesFile = (): string => readFileSync(RULES, "utf8");

/** Printed rule number for each design section. The longest matching section wins ("06 s3.4" before "06 s3"). */
const PRINTED: Readonly<Record<string, string>> = {
  "04 s3.5": "8.6", "04 s3.6": "1.7",
  "05 s2": "2.3", "05 s2.2": "2.2", "05 s2.4": "2.4",
  "05 s3": "2.2", "05 s3.1": "2.6", "05 s3.2": "2.5",
  "05 s4": "5.3", "05 s5": "5.1",
  "05 s6": "6.0", "05 s6.1": "6.1", "05 s6.2": "6.2", "05 s6.3": "6.3", "05 s6.4": "6.4", "05 s6.5": "6.5",
  "05 s6.6": "6.6", "05 s6.7": "6.8", "05 s6.8": "6.9",
  "06 s1": "3.1", "06 s2": "3.2", "06 s2.1": "3.2.1", "06 s2.2": "3.2.2", "06 s2.3": "3.2.3", "06 s2.4": "3.2.4",
  "06 s3": "4.2", "06 s3.1": "4.2.1", "06 s3.2": "4.2.2", "06 s3.3": "4.2.3", "06 s3.4": "4.2.4", "06 s3.5": "4.2.5",
  "06 s4": "3.3", "06 s4.1": "3.3.1", "06 s4.2": "3.3.2", "06 s4.3": "3.3.3", "06 s4.4": "3.3.4",
  "06 s5": "4.3", "06 s5.1": "4.3.1", "06 s5.2": "4.3.2", "06 s5.3": "4.3.3", "06 s5.4": "4.3.4",
  "07 s1.3": "3.6", "07 s3.2": "8.4", "07 s3.3": "3.6.1", "07 s4.7": "5.5", "07 s5.2": "8.1",
  "07 s6.3": "8.5", "07 s6.4": "8.5", "07 s7.1": "8.6", "07 s7.2": "8.6", "07 s7.3": "8.6", "07 s8.2": "8.2",
  "07 s10.1": "5.6", "07 s10.2": "4.2.5",
  "09 s3": "7.2", "09 s4": "7.3", "10 s6.2": "10.8", "12 s4": "7.4", "12 s9": "7.4",
  "coin.control": "1.5", "DEC-54": "4.3.4", "DEC-56": "4.3.4", "DEC-107": "1.4.2",
};

const DESIGN_REF = /\b(\d\d),? s(?:ection )?(\d+(?:\.\d+)*)/;

/** The printed rule number for one design reference such as "06 s4.3 item 4", or null. */
export function ruleNumber(ref: string): string | null {
  const exact = PRINTED[ref];
  if (exact !== undefined) return exact;
  const m = DESIGN_REF.exec(ref);
  if (m === null) return null;
  for (let section = m[2] ?? ""; section !== ""; section = section.includes(".") ? section.slice(0, section.lastIndexOf(".")) : "") {
    const found = PRINTED[`${m[1] ?? ""} s${section}`];
    if (found !== undefined) return found;
  }
  return null;
}

export interface RuleSection {
  readonly title: string;
  /** Markdown body, without the heading. */
  readonly text: string;
}

const HEADING = /^#{1,4}\s+(\d+(?:\.\d+)*)\s+(.*)$/;
const LEAD_IN = /^\*\*(\d+\.\d+\.\d+)\s+([^*]+?)\.\*\*\s*(.*)$/;

let cached: ReadonlyMap<string, RuleSection> | null = null;

/** Every numbered section and lead-in paragraph of the rulebook, by number. */
export function ruleSections(): ReadonlyMap<string, RuleSection> {
  if (cached !== null) return cached;
  const out = new Map<string, { title: string; lines: string[] }>();
  let current: { title: string; lines: string[] } | null = null;
  let parent: { title: string; lines: string[] } | null = null;
  for (const line of rulesFile().replace(/\r\n/g, "\n").split("\n")) {
    const h = HEADING.exec(line);
    const lead = h === null ? LEAD_IN.exec(line) : null;
    if (h !== null) {
      current = { title: h[2] ?? "", lines: [] };
      parent = current;
      out.set(h[1] ?? "", current);
    } else if (/^#/.test(line)) {
      current = parent = null;
    } else if (lead !== null) {
      parent?.lines.push(line);
      current = { title: lead[2] ?? "", lines: [lead[3] ?? ""] };
      out.set(lead[1] ?? "", current);
    } else {
      current?.lines.push(line);
      if (parent !== current) parent?.lines.push(line);
    }
  }
  cached = new Map([...out].map(([number, s]) => [number, { title: s.title, text: s.lines.join("\n").trim() }]));
  return cached;
}

/** "Rule 3.3.1 (Rally)" with the printed title. */
export const citeRule = (number: string): string => `Rule ${number} (${ruleSections().get(number)?.title ?? "Rules"})`;

const CODE = /\b(?:DEC|DD|PA|GAP|IR|FB|FR|OPT|HO)-[A-Z]?\d[\w.]*|\bP\d-\d+\b|\bdocs?\/?\s?\d[\w/. ]*|\bdecisions? \d+|\bDD\d+\b|revised designer direction|Package option \w+/;

/** One part of a parenthesis: a design section becomes its printed rule, any other code goes. */
function part(text: string): string | null {
  const cited = text.replace(new RegExp(String.raw`${DESIGN_REF.source}(?: (?:item|step|line|effect) \w+)?`, "g"), (ref) => {
    const number = ruleNumber(ref);
    return number === null ? "DEC-0" : `Rule ${number}`;
  });
  return CODE.test(cited) ? null : cited.trim();
}

/**
 * Text without design references, for a screen. A parenthesis such as "(DD-07.2; 07, section 8.2)" keeps
 * only the printed rule: "(Rule 8.2)". A card ID becomes the card's title.
 */
export function plainText(ruleset: Ruleset | null, text: string): string {
  const out = text
    .replace(/^(?:DEC|DD|PA)-\d+: (\w)/, (_m, first: string) => first.toUpperCase())
    .replace(/(\s*)\(([^()]*)\)/g, (whole, gap: string, inner: string) => {
      if (!CODE.test(inner) && !DESIGN_REF.test(inner)) return whole;
      const kept = inner.split(";").map(part).filter((p) => p !== null && p !== "");
      return kept.length === 0 ? "" : `${gap}(${kept.join("; ")})`;
    })
    .replace(/\. Package option \w+$/, "")
    .replace(/ by procedure lines 3 and 4 \(twice\)/, " by the Legal Politics procedure");
  if (ruleset === null) return out;
  return out.replace(/\bDK-\d{3}\b( ?)(?=(\S*))/g, (id: string, gap: string, next: string) => {
    const title = ruleset.cards[id.trim()]?.title;
    if (title === undefined) return `a card${gap}`;
    // "DK-037 HEP Founded" already names the card.
    return next !== "" && title.split(" ")[0] === next ? "" : `"${title}"${gap}`;
  });
}

const CARD_LINE = /\b(DK-\d{3})(?: (shaded|unshaded|Always|Pivotal))?/;

/** The printed rule or card text behind a log line. `key` finds the text again; it is not for the screen. */
export interface PrintedRef {
  readonly key: string;
  readonly label: string;
}

/** `faction`: who acts, for a design section that covers a rule of each faction. */
export function printedRef(ruleset: Ruleset, ref: string | null, faction: string | null = null): PrintedRef | null {
  if (ref === null) return null;
  const line = CARD_LINE.exec(ref);
  const card = line === null ? undefined : ruleset.cards[line[1] ?? ""];
  if (line !== null && card !== undefined) {
    const side = line[2] ?? "Pivotal";
    return { key: `${card.id} ${side}`, label: `Card "${card.title}"${side === "Pivotal" ? "" : side === "Always" ? ", Always line" : `, ${side} side`}` };
  }
  let number = ref.split(";").map((r) => ruleNumber(r.trim())).find((n) => n !== null) ?? null;
  if (number === "3.6" && faction !== null) number = faction === "pkk" ? "3.6.2" : "3.6.1";
  if (number === "6.6" && faction === "pkk") number = "6.7";
  return number === null ? null : { key: number, label: citeRule(number) };
}

/** What the Rule button opens: the printed rule or the card, never a design note. */
export interface PrintedRule {
  readonly label: string;
  /** Markdown, as the Rules screen reads it. */
  readonly text: string;
}

export function printedRule(ruleset: Ruleset, key: string): PrintedRule | null {
  const ref = printedRef(ruleset, key) ?? (ruleSections().has(key) ? { key, label: citeRule(key) } : null);
  if (ref === null) return null;
  const line = CARD_LINE.exec(ref.key);
  const card = line === null ? undefined : ruleset.cards[line[1] ?? ""];
  if (card === undefined) return { label: ref.label, text: plainText(ruleset, ruleSections().get(ref.key)?.text ?? "") };
  const always = [...ruleSections()].find(([number]) => number === "5.4")?.[1].text.split("\n").find((l) => l.includes(card.id));
  if (line?.[2] === "Always" && always !== undefined) return { label: ref.label, text: `${always.split("|")[2]?.trim() ?? ""}\n\nThis line applies as soon as the card is revealed (5.4).` };
  const side = line?.[2] === "shaded" ? card.shaded : card.unshaded;
  return { label: ref.label, text: plainText(ruleset, side?.text ?? "This card has no printed text for this line.") };
}
