// Rules screen drift check (DEC-89): the server serves the committed rules text and the package
// pieces, every glossary term cites a rule section that exists, and the reader keeps all of the text.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rulesBook } from "../src/server/rules-book.ts";
import { anchors, glossary, inline, parseRules, ruleId, sections } from "../src/ui/rules/markdown.ts";
import { kurdish } from "./kurdish-package.ts";

// A CRLF checkout (Windows CI) reads the same as LF; the server serves the file bytes as they are.
const raw = readFileSync(join(process.cwd(), "..", "docs", "rules", "prototype-rules.md"), "utf8");
const file = raw.replace(/\r\n/g, "\n");
const CODES = /\b(?:DEC|DK|PA|DD|IR|FB)-\d|\b\d\d s\d/;
const blocks = parseRules(file);
const known = anchors(blocks);

describe("rules book", () => {
  it("serves every line of the committed rules text, without design codes", () => {
    const served = rulesBook().markdown.replace(/\r\n/g, "\n");
    expect(served).not.toMatch(CODES);
    const [ours, theirs] = [served.split("\n"), file.split("\n")];
    expect(ours).toHaveLength(theirs.length);
    // Only a line with a code may differ.
    expect(theirs.filter((line, i) => line !== ours[i] && !CODES.test(line))).toEqual([]);
  });

  it("lists each faction's pieces from the package", () => {
    const book = rulesBook();
    expect(book.factions.map((f) => f.id)).toEqual(kurdish.data.factions.map((f) => f.id));
    for (const f of book.factions) {
      expect(f.pieces.map((p) => [p.id, p.count])).toEqual(kurdish.data.pieces.filter((p) => p.faction === f.id).map((p) => [p.id, p.count]));
    }
  });

  it("reads every numbered section of the rules", () => {
    const headings = [...file.matchAll(/^#{1,4} (\d+(?:\.\d+)*) /gm)].map((m) => m[1]);
    expect(sections(blocks).map((s) => s.num)).toEqual(headings);
    expect(ruleId("3.3.1")).toBe("rule-3-3-1");
  });

  it("links every section reference in the text to an existing anchor", () => {
    const missing = [...file.matchAll(/\((\d+(?:\.\d+)+)\)/g)].map((m) => m[1] ?? "").filter((n) => !known.has(n));
    expect(missing).toEqual([]);
  });

  it("keeps every table row and list item", () => {
    const rows = file.split("\n").filter((l) => l.startsWith("|") && !/^\|[\s:|-]+\|$/.test(l)).length;
    const heads = blocks.filter((b) => b.kind === "table").length;
    expect(blocks.flatMap((b) => (b.kind === "table" ? b.rows : [])).length + heads).toBe(rows);
    const items = file.split("\n").filter((l) => /^(- |\d+\. )/.test(l)).length;
    expect(blocks.flatMap((b) => (b.kind === "list" ? b.items : [])).length).toBe(items);
  });
});

describe("glossary", () => {
  const terms = glossary(blocks);
  const source = file.slice(file.indexOf("# 9.0 Key Terms"), file.indexOf("# 10.0"));

  it("has every term of rule 9.0", () => {
    expect(terms.map((t) => t.term)).toEqual([...source.matchAll(/^\*\*([^*]+?):\*\*/gm)].map((m) => m[1]));
    for (const t of ["Harm", "Legal Space", "Support", "Opposition", "Legitimacy", "Underground", "Office", "Host Pressure", "Propaganda round", "Eligibility", "Limited Op", "Special Activity"]) {
      expect(terms.map((x) => x.term)).toContain(t);
    }
  });

  it("links each term to a rule section that exists", () => {
    for (const t of terms) {
      expect(t.section, `${t.term} has no rule citation`).not.toBeNull();
      expect(known.has(t.section ?? ""), `${t.term} cites ${t.section ?? ""}`).toBe(true);
    }
  });
});

describe("inline text", () => {
  it("splits bold, italic and section references", () => {
    expect(inline("A **bold** and *italic* rule (3.2.1).")).toEqual([
      { t: "text", text: "A " }, { t: "b", text: "bold" }, { t: "text", text: " and " }, { t: "i", text: "italic" }, { t: "text", text: " rule " }, { t: "ref", num: "3.2.1" }, { t: "text", text: "." },
    ]);
  });
});
