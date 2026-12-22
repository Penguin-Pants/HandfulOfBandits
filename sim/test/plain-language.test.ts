// The safeguard for plain language: no text that a player reads shows a design reference ("DEC-54",
// "06 s4.1"), a card number ("DK-012") or a raw name from the data ("martialLaw", "kdp-zone"). It checks the
// History of played games, the rule text behind each line and every fixed text of the game.
// `test/ui/plain-screens.test.ts` checks the screens as they render.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decisionPoint } from "../src/cli/candidates.ts";
import { createEngine } from "../src/engine/index.ts";
import { coinHandlers } from "../src/engine/coin/handlers.ts";
import { seatBots } from "../src/main.ts";
import { actionForms } from "../src/server/forms.ts";
import { plainText, printedRef, printedRule, ruleNumber } from "../src/server/rulebook.ts";
import { rulesBook } from "../src/server/rules-book.ts";
import { SessionService } from "../src/server/service.ts";
import { openStore } from "../src/store/migrate.ts";
import { placeText } from "../src/ui/common/names.ts";
import { botName, botPlan } from "../src/ui/common/players.ts";
import { variantName } from "../src/ui/common/variants.ts";
import { actionTitle, plainLines } from "../src/ui/log/plain.ts";
import { PIVOTALS } from "../src/ui/pivotal/cards.ts";
import { PHASE_GUIDE } from "../src/ui/propaganda/phases.ts";
import { kurdish, kurdishDir } from "./kurdish-package.ts";
import { plainFaults } from "./refusals.ts";

const { ruleset } = kurdish;
const faults = (texts: Iterable<string>): string[] => [...new Set(texts)].flatMap(plainFaults);

describe("fixed texts read as plain language", () => {
  it("action help, form labels, phase guides and Pivotal guides", () => {
    const forms = actionForms.flatMap((f) => [f.label, f.cost, f.summary, ...f.fields.map((x) => x.label), ...(f.subAction?.fields ?? []).map((x) => x.label)]);
    const guides = [...Object.values(PHASE_GUIDE).flatMap((g) => [g.title, g.what, g.you]), ...Object.values(PIVOTALS).flatMap((p) => [p.title, p.guide])];
    expect(faults([...forms, ...guides])).toEqual([]);
  });

  it("every action help text ends with a printed rule that exists", () => {
    for (const f of actionForms) {
      const cite = /\(Rule ([\d.]+)\)\.$/.exec(f.summary)?.[1];
      expect(cite, f.id).toBeDefined();
      expect(printedRule(ruleset, cite ?? "")?.text.length, f.id).toBeGreaterThan(0);
    }
  });

  it("card texts, card choices and the open rules", () => {
    const spaces = ruleset.spaces;
    const sides = Object.values(ruleset.cards).flatMap((c) => [c.unshaded, c.shaded].flatMap((s) => (s === null ? [] : [plainText(ruleset, s.text)])));
    const labels = [...JSON.stringify(ruleset.cards).matchAll(/"label":"([^"]+)"/g)].map((m) => placeText(m[1] ?? "", spaces));
    expect(labels.length).toBeGreaterThan(20);
    const open = (kurdish.data.assumptions ?? []).map((a) => plainText(ruleset, a.text));
    expect(faults([...Object.values(ruleset.cards).map((c) => c.title), ...sides, ...labels, ...open])).toEqual([]);
  });

  it("the rulebook that the app shows", () => {
    // The rulebook marks its own text: only the codes and raw names count here.
    expect(rulesBook().markdown.split("\n").flatMap((line) => plainFaults(line.replace(/[`{}]| {2}/g, " ")).filter((f) => !f.startsWith("code punctuation")))).toEqual([]);
  });

  it("bots and test setups have a name", () => {
    const ids = seatBots.players().map((p) => p.id);
    for (const id of ids) expect(botPlan(id), id).not.toBeNull();
    const setups = readdirSync(join(kurdishDir, "variants")).map((f) => f.replace(/\.yaml$/, ""));
    expect(faults([...ids.flatMap((id) => [botName(id), botPlan(id) ?? ""]), ...setups.map(variantName)])).toEqual([]);
    expect(setups.map(variantName).filter((name) => /dd\d/i.test(name))).toEqual([]);
  });
});

describe("the History of played games reads as plain language", () => {
  const engine = createEngine(coinHandlers);
  const db = openStore(":memory:");
  const service = new SessionService(db, join(kurdishDir, "..", ".."), seatBots);

  it.each([101, 102])("game with seed %i", (seed) => {
    const { sessionId } = service.createSession({ dir: kurdishDir, scenarioId: "full-campaign", seed, name: "g", seats: { state: "S-RANDOM@1", pkk: "P-RANDOM@1" } });
    for (let i = 0; i < 3000; i++) {
      const { head } = service.session(sessionId);
      if (head.state.ended !== null) break;
      if (service.botToAct(sessionId) !== null) service.botStep(sessionId, head.actionId, head.stateHash, null);
      else {
        const point = decisionPoint(engine, ruleset, head.state);
        if (point.kind !== "auto") throw new Error(`the game waits for ${point.kind}`);
        service.submit(sessionId, point.command, head.actionId, head.stateHash);
      }
    }
    expect(service.session(sessionId).head.state.ended).not.toBeNull();
    const { view } = service.session(sessionId).head;
    const texts = new Set<string>();
    const rules = new Set<string>();
    for (const item of service.history(sessionId)) {
      texts.add(actionTitle(item.action, view));
      for (const line of plainLines(item.entries, view, item.action.faction, false)) {
        texts.add(line.text);
        if (line.note !== null) texts.add(line.note);
        if (line.rule !== null) {
          texts.add(line.rule.label);
          rules.add(line.rule.key);
        }
      }
      // Each entry that cites a source opens a printed rule or card. Without it a player cannot check the line.
      for (const e of item.entries) if (e.rule_ref !== null) expect(e.rule, `${e.kind} ${e.rule_ref}`).not.toBeNull();
    }
    expect(texts.size).toBeGreaterThan(200);
    expect(faults(texts)).toEqual([]);
    for (const key of rules) {
      const found = service.ruleLookup(sessionId, key);
      expect(found.text.length, key).toBeGreaterThan(20);
      expect(plainFaults(`${found.label} ${found.text}`.replace(/[`{}\n]| {2,}/g, " ").replace(/ +/g, " ")), key).toEqual([]);
    }
  }, 60_000);
});

describe("every source that the engine and the cards cite leads to a printed rule", () => {
  const files = (root: string, ext: string): string[] =>
    readdirSync(root, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(root, e.name), ext) : e.name.endsWith(ext) && !e.name.endsWith(`.test${ext}`) ? [join(root, e.name)] : []));

  it("design sections in the engine source and the package", () => {
    const sources = [...files(join(import.meta.dirname, "..", "src", "engine"), ".ts"), ...files(join(kurdishDir, "cards"), ".yaml")];
    const refs = new Set(sources.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/ruleRef:? ?"(\d\d s\d[^"\n]*)"/g)].map((m) => m[1] ?? "")));
    expect(refs.size).toBeGreaterThan(10);
    expect([...refs].filter((r) => ruleNumber(r) === null && printedRef(ruleset, r, null) === null)).toEqual([]);
  });

  it("each card side that has text", () => {
    const missing = Object.values(ruleset.cards).flatMap((c) => (["unshaded", "shaded"] as const).filter((side) => c[side] !== null && printedRule(ruleset, `${c.id} ${side}`) === null).map((side) => `${c.id} ${side}`));
    expect(missing).toEqual([]);
  });
});
