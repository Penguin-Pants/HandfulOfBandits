// Gate for refusal wording: the cited titles match the player rulebook, and the check that `codes`
// (test/board.ts) runs on every provoked refusal does find each fault.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_FAULT, RULEBOOK } from "../src/engine/coin/say.ts";
import type { GameState } from "../src/engine/core/types.ts";
import { codes, engine, op, ruleset, setTrack, turnOf } from "./board.ts";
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

describe("refusal texts for one case of a wider code", () => {
  const redeploy = (s: GameState): GameState => ({ ...s, turn: { ...s.turn, phase: "propaganda", step: ruleset.sequence.propagandaPhases.indexOf("redeploy") } });
  const choose = (choice: unknown) => ({ type: "PropagandaChoice", phase: "redeploy", choice });
  const crossBorder = { action: "state.cross-border", timing: "before", locations: ["kdp-zone"], perLocation: { "kdp-zone": { moves: [{ from: "diyarbakir-city", count: 1 }] } } };
  it.each([
    ["a March destination without a move", turnOf("pkk"), op("pkk", "limitedOp", { op: "pkk.march", locations: ["siirt"], perLocation: { siirt: { moves: [] } } }),
      "No Guerrillas move into Siirt. Rule 3.3.2 (March): a March moves Guerrillas from adjacent locations into each destination. Add a move or remove this destination."],
    ["Cross-Border Troops from a wrong origin", turnOf("state"), op("state", "opSa", { op: "state.sweep", locations: ["kdp-zone"], perLocation: { "kdp-zone": { moves: [] } }, sa: crossBorder }),
      "The plan moves Troops from Diyarbakır City (Amed) into KDP Zone. Rule 4.2.2 (Cross-Border): Cross-Border moves Troops only from Hakkari or Şırnak. Choose one of those origins."],
    ["a Redeploy route to the same space", redeploy(turnOf("state")), choose({ troops: [{ from: "hakkari", to: "hakkari", count: 1 }] }),
      "A route for Troops starts and ends in Hakkari. Rule 6.8 (Redeploy): a redeployed piece moves to another location. Change or remove the route."],
    ["a Redeploy into a Restricted box that the PKK cannot pay", redeploy(setTrack(setTrack(turnOf("pkk"), "posture.kdp", "restricted"), "resources.pkk", 0)), choose({ guerrilla: [{ from: "hakkari", to: "kdp-zone", count: 1 }] }),
      "Remove a route into a Restricted box."],
  ])("%s", (_what, state, command, text) => {
    codes(state, command);
    expect(engine.validate(ruleset, state, command).violations.map((v) => v.message).join(" ")).toContain(text);
  });
});
