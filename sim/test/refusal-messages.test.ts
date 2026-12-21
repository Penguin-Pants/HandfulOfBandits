// Gate for refusal wording: the cited titles match the player rulebook, and the check that `codes`
// (test/board.ts) runs on every provoked refusal does find each fault.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_FAULT, RULEBOOK } from "../src/engine/coin/say.ts";
import { refusalFaults } from "./refusals.ts";

const rulebook = readFileSync(join(import.meta.dirname, "..", "..", "docs", "rules", "prototype-rules.md"), "utf8");
const fault = (message: string): string[] => refusalFaults({ code: "x", message, ruleRef: null, location: null });

describe("refusal wording", () => {
  it.each(Object.entries(RULEBOOK))("rule %s has the printed title %s", (rule, title) => {
    // A section is a heading ("### 3.3.1 Rally") or a numbered lead-in ("**1.4.2 Finite supply.**").
    const printed = rulebook.split(/\r?\n/).some((line) => new RegExp(String.raw`^#+ ${rule.replaceAll(".", "[.]")} `).test(line) ? line.endsWith(` ${title}`) : line.startsWith(`**${rule} ${title}.**`));
    expect(printed).toBe(true);
  });

  it("accepts a cited rule and an app fault", () => {
    expect(fault("Mardin has no Guerrillas. Rule 3.3.4 (Coerce): Coerce needs one. Choose another space.")).toEqual([]);
    expect(fault(`The app sent an incomplete plan. ${APP_FAULT}`)).toEqual([]);
  });

  it.each([
    ["no citation", "Mardin has no Guerrillas."],
    ["a wrong title", "Rule 3.3.4 (Rally): Coerce needs one."],
    ["a space ID", "Rule 3.3.4 (Coerce): kdp-zone has none."],
    ["a piece ID", "Rule 3.3.4 (Coerce): 2 guerrilla needed."],
    ["an action ID", "Rule 3.3.4 (Coerce): pkk.coerce costs 1."],
    ["a design reference", "Rule 3.3.4 (Coerce): see 06 s4.4."],
    ["a decision number", "Rule 3.3.4 (Coerce): see DEC-107."],
    ["a missing value", "Rule 3.3.4 (Coerce): undefined has none."],
  ])("finds %s", (_what, message) => {
    expect(fault(message)).not.toEqual([]);
  });
});
