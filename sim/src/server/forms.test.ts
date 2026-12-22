import { describe, expect, it } from "vitest";
import { kurdish } from "../../test/kurdish-package.ts";
import { actionForms, formsFor, takeFields } from "./forms.ts";
import { turnOf } from "../../test/board.ts";

// UC-6: each summary states the rule the engine runs (handler header comments cite each one).
const summary = (id: string): string => actionForms.find((f) => f.id === id)?.summary ?? "";

describe("action summaries match the engine", () => {
  it("Attack reuses its die against the Troop count before removals (DD-21)", () => {
    expect(summary("pkk.attack")).toContain("less than or equal to the number of Guerrillas");
    expect(summary("pkk.attack")).toContain("The same roll then decides PKK losses, only if Troops were removed");
    expect(summary("pkk.attack")).toContain("number of Troops before the Attack");
    expect(summary("pkk.attack")).not.toMatch(/at most|at or below/);
  });
  it("Ambush adds a guaranteed removal before the normal Attack", () => {
    expect(summary("pkk.ambush")).toMatch(/1 Underground Guerrilla becomes Active/);
    expect(summary("pkk.ambush")).toMatch(/1 State piece is removed, with no roll/);
    expect(summary("pkk.ambush")).toMatch(/normal Attack then follows, with its roll and any PKK losses/);
  });
  it("Strike Collaborators warns that its PKK Harm blocks Agitation there (agitation.ts, playtest B1)", () => {
    expect(summary("pkk.strike-collaborators")).toMatch(/PKK Harm marker blocks Agitation shifts in that space until the PKK pays 2 to remove it/);
  });
  it("Village Clearance: approved text with the seven effects in order (village-clearance.ts, docs/prototype/27)", () => {
    expect(summary("state.village-clearance")).toMatch(/^Forced evacuation of a village area\./);
    expect(summary("state.village-clearance")).toMatch(/shifts 1 level toward Neutral\. Legitimacy falls by 2 x Pop\. Place a new Displacement marker and a State Harm marker there\. Place a Reception marker .*All Guerrillas there become Active\. If an Office is there, Legitimacy falls by 1 more/);
  });
  it("Covert Action: approved text (covert-action.ts, docs/prototype/28)", () => {
    expect(summary("state.covert-action")).toMatch(/^Covert Killings\./);
    expect(summary("state.covert-action")).toMatch(/need not be one the Operation selected/);
  });
  it("Assault: Police count as Troops in a City (assault.ts)", () => {
    expect(summary("state.assault")).toMatch(/City, Police count as Troops/);
  });
  it("Coerce: a Coercion marker already there blocks the shift (coerce.ts)", () => {
    expect(summary("pkk.coerce")).toMatch(/already has a Coercion marker/);
  });
  it("Extort: host boxes other than Iran also pay (extort.ts, DEC-105)", () => {
    expect(summary("pkk.extort")).toMatch(/Host or Tolerant posture\. Iran never qualifies/);
  });
  it("Train: Guards and a new Base need a Mountain or Plain space with State Control (train.ts)", () => {
    expect(summary("state.train")).toMatch(/place up to 2 Village Guards in a Mountain or Plain space with State Control and Police/);
    expect(summary("state.train")).toMatch(/Mountain or Plain space with State Control, replace 2 Police with 1 State Base/);
  });
  it("Strike Collaborators: at most 2 Guards in total (strike-collaborators.ts)", () => {
    expect(summary("pkk.strike-collaborators")).toMatch(/up to 2 Guards in total/);
  });
  // Location rules from each handler's check() (round 3: audited against every violation code).
  it("Assault: Underground Guerrillas protect Bases (assaultTargets)", () => {
    expect(summary("state.assault")).toMatch(/A Base goes only when no Guerrilla, Underground or Active, remains/);
  });
  it("Rally: no Displacement, no City at Support except Western Cities, host must allow (rallyDisplaced, rallyCity, rallyHost)", () => {
    expect(summary("pkk.rally")).toMatch(/without a Displacement marker/);
    expect(summary("pkk.rally")).toMatch(/City at Support qualifies only if it is Western Cities/);
    expect(summary("pkk.rally")).toMatch(/host boxes that allow Rally/);
  });
  it("March: no March into Western Cities or Europe; Iran follows its host posture (marchWhere, marchHost; doc 56 IR-51)", () => {
    expect(summary("pkk.march")).toMatch(/never into Western Cities or Europe\. A host's posture, Iran included, can close its box/);
    expect(summary("pkk.march")).not.toMatch(/or Iran/);
  });
  it("Sweep: never Western Cities (sweepWhere)", () => {
    expect(summary("state.sweep")).toMatch(/other than Western Cities/);
  });
  it("Coerce and Extort: no Displacement marker (coerceDisplaced, extortDisplaced)", () => {
    expect(summary("pkk.coerce")).toMatch(/no Displacement marker/);
    expect(summary("pkk.extort")).toMatch(/no Displacement marker/);
  });
  it("Ambush and Attack: where they may go (ambushGuerrilla, attackWhere)", () => {
    expect(summary("pkk.ambush")).toMatch(/each with an Underground Guerrilla/);
    expect(summary("pkk.attack")).toMatch(/Choose spaces with Guerrillas and State pieces/);
  });
  it("every action has a summary", () => {
    for (const f of actionForms) expect(f.summary.length).toBeGreaterThan(20);
  });
});
it("active card forms allow the second Agitate and Academy recruits", () => {
  const state = {...turnOf("pkk"), modifiers: [{id: "extra-agitate", sourceCard: "DK-007", duration: "untilReset" as const, params: {maxSpaces: 2}}, {id: "academy", sourceCard: "DK-009", duration: "game" as const, params: {extra: 2}}]};
  const form = formsFor(kurdish.ruleset, state).find(f => f.id === "pkk.rally");
  expect(form?.subAction?.maxSpaces).toBe(2);
  expect(form?.fields.some(f => f.key === "extra")).toBe(true);
  expect(formsFor(kurdish.ruleset, turnOf("pkk")).find(f => f.id === "pkk.rally")?.fields.some(f => f.key === "extra")).toBe(false);
});

it("offers every receptionTarget city of the loaded map for Village Clearance, not a fixed pair (DD-22)", () => {
  const options = (rs: typeof kurdish.ruleset) => formsFor(rs, turnOf("state")).find(f => f.id === "state.village-clearance")?.fields.find(f => f.key === "reception")?.options;
  expect(options(kurdish.ruleset)).toEqual(["batman-city", "van-city", "diyarbakir-city", "western-cities"]);
  const fewer = { ...kurdish.ruleset, spaces: kurdish.ruleset.spaces.map(s => (s.id === "van-city" ? { ...s, tags: [] } : s)) };
  expect(options(fewer)).toEqual(["batman-city", "diyarbakir-city", "western-cities"]);
});

describe("take fields (DEC-107)", () => {
  const empty = (piece: string) => { const s = turnOf("pkk"); return { ...s, pools: { ...s.pools, [piece]: { ...s.pools[piece], outOfPlay: s.pools[piece]?.outOfPlay ?? 0, available: 0 } } }; };

  it("adds a take field per placed type with a map source, with the Available count", () => {
    // A draft can need more than is Available, so the field exists at any supply (Codex review on #218).
    const stocked = takeFields(kurdish.ruleset, turnOf("pkk"), "pkk.rally");
    expect(stocked.map((f) => f.piece)).toEqual(["guerrilla", "pkkBase"]);
    expect(stocked.find((f) => f.piece === "guerrilla")?.available).toBeGreaterThan(0);
    const fields = takeFields(kurdish.ruleset, empty("pkkBase"), "pkk.rally");
    expect(fields.find((f) => f.piece === "pkkBase")).toMatchObject({ kind: "take", available: 0 });
    expect(fields.find((f) => f.piece === "pkkBase")?.options).toContain("sirnak");
    expect(formsFor(kurdish.ruleset, empty("pkkBase")).find((f) => f.id === "pkk.rally")?.fields.some((f) => f.kind === "take")).toBe(true);
  });

  it("never offers Village Guards", () => {
    expect(takeFields(kurdish.ruleset, empty("guards"), "state.train").map((f) => f.piece)).not.toContain("guards");
  });
});
