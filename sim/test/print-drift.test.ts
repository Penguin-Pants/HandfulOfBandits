// Print drift check: the card catalogue HTML and the rulebook appendix follow the package card text and the
// rules 5.4 Always table (docs/printdata.py). The PDFs are not checked: build them when you want to print.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { kurdish } from "./kurdish-package.ts";

const root = join(process.cwd(), "..");
const read = (path: string): string => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const flat = (s: string): string => s.split(/\s+/).filter(Boolean).join(" ");
/** Python html.escape with quote=True, as docs/card-catalogue/generate.py writes the HTML. */
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const REBUILD = "Rebuild the print text: make print (the PDF step needs Pandoc and XeLaTeX)";
const PROPAGANDA_TEXT = "Conduct a Propaganda round (6.0). No player Event choice.";

const rules = read("docs/rules/prototype-rules.md");
/** Pivotal print text from rules 5.3: its table row (Campaign, condition) and its effect paragraph. */
const pivotal = new Map([...rules.matchAll(/^\| (?:PKK|State) \| (DK-\d{3}) ([^|]+?) \| (C\d) \| (.+?) \|$/gm)].map((m) => {
  const effect = new RegExp(`^\\*\\*${m[2] ?? ""}\\.\\*\\* (.+)$`, "m").exec(rules)?.[1] ?? `missing rules 5.3 paragraph for ${m[2] ?? ""}`;
  return [m[1] ?? "", `Earliest ${m[3] ?? ""}. Condition: ${m[4] ?? ""}. ${effect.replaceAll("**", "")}`];
}));
const always = new Map([...rules.matchAll(/^\| C\d: (DK-\d{3}) [^|]+\| (.+?) \|$/gm)].map((m) => [m[1] ?? "", m[2] ?? ""]));
const cards = Object.values(kurdish.ruleset.cards);

/** The text each card prints: title, Always line and sides (docs/printdata.py `cards`). */
function printed(id: string): string[] {
  const card = kurdish.ruleset.cards[id];
  if (card === undefined) throw new RangeError(id);
  const notes = card.always.flatMap((e) => (e.type === "note" ? [e.text] : []));
  const line = card.always.length > 0 ? [[always.get(id) ?? `missing rules 5.4 row for ${id}`, ...notes].join(" ")] : [];
  const sides = card.type === "propaganda" ? [PROPAGANDA_TEXT] : card.type === "pivotal" ? [pivotal.get(id) ?? `missing rules 5.3 row for ${id}`] : [card.unshaded?.text ?? "", card.shaded?.text ?? ""];
  return [card.title, ...(card.flavor === null ? [] : [flat(card.flavor)]), ...line, ...sides.map(flat)];
}

describe("print drift (docs/printdata.py)", () => {
  it("the catalogue lists every package card once and holds only editorial fields", () => {
    const catalogue = JSON.parse(read("docs/card-catalogue/catalogue.json")) as { cards: { id: string }[] };
    expect(catalogue.cards.map((c) => c.id).sort()).toEqual(cards.map((c) => c.id).sort());
    for (const c of catalogue.cards) {
      expect(Object.keys(c).sort(), c.id).toEqual(["id", "image", "source_references", "unresolved_questions"]);
    }
  });

  it("the catalogue HTML prints the package text of every card", () => {
    const html = read("docs/card-catalogue/index.html");
    const missing = cards.flatMap((c) => printed(c.id).filter((t) => !html.includes(esc(t))).map((t) => `${c.id}: ${t}`));
    expect(missing, REBUILD).toEqual([]);
  });

  it("rules Appendix A prints the package text of every card", () => {
    const appendix = flat(read("docs/rules/prototype-card-reference.md"));
    const missing = cards.flatMap((c) => [`### ${c.id} · ${c.title}`, ...printed(c.id)].filter((t) => !appendix.includes(flat(t))).map((t) => `${c.id}: ${t}`));
    expect(missing, REBUILD).toEqual([]);
  });
});
