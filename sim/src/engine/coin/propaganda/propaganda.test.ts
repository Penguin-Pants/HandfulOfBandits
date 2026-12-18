import { describe, expect, it } from "vitest";
import { codes, engine, inCampaign, play, ruleset, setMarkers, setPieces, setTrack, turnOf } from "../../../../test/board.ts";
import { createExec } from "../../core/exec.ts";
import type { AnyCommand, GameState } from "../../core/types.ts";
import { PHASE } from "../phases.ts";
import { flagHarmful, netChange, notePassOnly } from "../stop-rules.ts";
import { checkStandings } from "../victory.ts";
import { income } from "./resources.ts";

// T-PROP, T-VIC, T-PERV (11 P2-10; research 05 s6, 09 s3 to s7, 12 s9).
const s0 = turnOf("pkk");
/** The same board in a scenario whose round 1 is not the final round. */
const campaign: GameState = { ...s0, meta: { ...s0.meta, scenarioId: "full-campaign" } };
/** `state` at the start of Propaganda phase `phase` of round `round`. */
function at(state: GameState, phase: string, round = 1): GameState {
  const step = ruleset.sequence.propagandaPhases.indexOf(phase);
  return { ...state, deck: { ...state.deck, currentCard: "DK-016" }, turn: { ...state.turn, phase: PHASE.propaganda, propagandaRound: round, step } };
}
const advance = { type: "Advance" };
const choice = (phase: string, c: Record<string, unknown>): AnyCommand => ({ type: "PropagandaChoice", phase, choice: c });
const t = (s: GameState, k: string): unknown => s.tracks[k];

describe("T-PROP: Resources (05 s6.2)", () => {
  it("hand-computed income on the 1984 setup: State 8 + 10/2 + Elazığ 2 + Van hinterland 1 = 16; PKK 1 + 2 + 2 + 0 = 5 (DD-22: Van hinterland is Pop 1, so the 1984 State income is 3 lower than on the 13-space map)", () => {
    expect(income(ruleset, s0)).toEqual({ state: 16, pkk: 5 });
    const { state } = play(at(campaign, "resources"), advance);
    expect([t(state, "resources.state"), t(state, "resources.pkk")]).toEqual([28, 10]);
  });

  it("pays no income in the final Propaganda round (designer, playtest D2)", () => {
    const { state, entries } = play(at(s0, "resources", 5), advance);
    expect([t(state, "resources.state"), t(state, "resources.pkk")]).toEqual([12, 5]);
    expect(entries.some((e) => e.kind === "EffectSkipped" && e.data["effect"] === "income")).toBe(true);
  });

  it("drops host and Leadership income when Syria turns Restricted, adds Europe income", () => {
    const board = setTrack(setTrack(s0, "posture.syria", "restricted"), "europe", 4);
    expect(income(ruleset, board).pkk).toBe(1 + 1 + 0 + 2);
  });
});

describe("Iran income and score (doc 56 IR-18, IR-19)", () => {
  const based = setPieces(s0, "iran", "pkkBase", 1);
  it("IR-18: a PKK Base in Iran earns 1 at Tolerant and nothing at Restricted or Hostile", () => {
    const pkk = (posture: string): number => income(ruleset, setTrack(based, "posture.iran", posture)).pkk;
    expect(pkk("tolerant")).toBe(income(ruleset, s0).pkk + 1);
    expect(pkk("restricted")).toBe(income(ruleset, s0).pkk);
    expect(pkk("hostile")).toBe(income(ruleset, s0).pkk);
  });
  it("IR-19: the Iran Base is external and adds no victory score", () => {
    const tolerant = setTrack(based, "posture.iran", "tolerant");
    expect(checkStandings(ruleset, tolerant, false).map((x) => x.score)).toEqual(checkStandings(ruleset, s0, false).map((x) => x.score));
  });
});

describe("T-PROP: Upkeep (05 s6.3)", () => {
  const guarded = setPieces(setPieces(s0, "bingol-tunceli", "guards", 2), "agri-igdir", "guards", 1);
  it("pays 1 per 2 Guards, round up", () => {
    expect(t(play(at(guarded, "upkeep"), advance).state, "resources.state")).toBe(10);
  });
  it("asks for Guard removals when the State cannot pay, then pays for the rest", () => {
    const poor = at(setTrack(guarded, "resources.state", 1), "upkeep");
    expect(codes(poor, advance)).toEqual(["needsAnswer"]);
    const { state } = play(poor, choice("upkeep", { removeGuards: { "bingol-tunceli": 1 } }));
    expect(state.spaces["bingol-tunceli"]?.pieces["guards"]).toEqual({ default: 1 });
    expect(t(state, "resources.state")).toBe(0);
  });
  it("rejects Guard removals when the State can pay in full", () => {
    expect(codes(at(guarded, "upkeep"), choice("upkeep", { removeGuards: { "bingol-tunceli": 2 } }))).toEqual(["upkeepPaid"]);
  });
});

describe("T-PROP: Legitimacy (05 s6.4)", () => {
  it("1984 setup: Martial Law -1, no New Displacement +1: stays 10", () => {
    expect(t(play(at(s0, "legitimacy"), advance).state, "legitimacy")).toBe(10);
  });

  it("hand-computed fixture: -1 drain, -2 New Displacement, -1 Reception 3+, Europe 4: -1, = 5; markers flip to Old", () => {
    let board = setMarkers(setMarkers(s0, "bingol-tunceli", "displacement", 1, "new"), "agri-igdir", "displacement", 1, "new");
    board = setMarkers(setMarkers(board, "diyarbakir-city", "reception", 2), "western-cities", "reception", 1);
    board = setTrack(board, "europe", 4);
    const { state } = play(at(board, "legitimacy"), advance);
    expect(t(state, "legitimacy")).toBe(5);
    expect(state.spaces["bingol-tunceli"]?.markers["displacement"]).toEqual({ new: 0, old: 1 });
  });

  it("moves Europe +1 when State Harm leads by 3, and allows only 07 s8.2 Emergency steps", () => {
    const harmed = setMarkers(s0, "bingol-tunceli", "stateHarm", 3);
    expect(t(play(at(harmed, "legitimacy"), advance).state, "europe")).toBe(2);
    const capped = setMarkers(setTrack(harmed, "europe", 3), "europe", "europeBan", 1);
    expect(t(play(at(capped, "legitimacy"), advance).state, "europe")).toBe(3);
    expect(codes(at(s0, "legitimacy"), choice("legitimacy", { emergencyStep: "ohal" }))).toEqual(["emergencyStep"]);
    const ohal = setTrack(s0, "emergencyRule", "ohal");
    expect(t(play(at(ohal, "legitimacy"), choice("legitimacy", { emergencyStep: "normalizing" })).state, "emergencyRule")).toBe("normalizing");
  });
});

describe("T-PROP: Emergency Rule step table (P3b-01; research 07 s8.1 and s8.2)", () => {
  const atStep = (step: string, c = "C2"): GameState => at(inCampaign(ruleset, setTrack(s0, "emergencyRule", step), c), "legitimacy");
  const legitimacy = (s: GameState): number => Number(s.tracks["legitimacy"]);
  const after = (s: GameState, command: AnyCommand): GameState => play(s, command).state;

  it("drains Legitimacy by the 07 s8.1 amount for each step", () => {
    // Same board for every step; the difference to Normalizing (drain 0) is the step's drain.
    const base = legitimacy(after(atStep("normalizing"), advance));
    const drain = (step: string): number => base - legitimacy(after(atStep(step), advance));
    expect(["martialLaw", "ohal", "ohalExtendedPowers", "normalizing"].map(drain)).toEqual([1, 1, 2, 0]);
  });

  it.each([
    ["martialLaw", "C2", []],
    ["ohal", "C2", ["normalizing"]],
    ["ohal", "C3", ["normalizing", "ohalExtendedPowers"]],
    ["ohalExtendedPowers", "C3", ["ohal"]],
    ["normalizing", "C3", ["ohal"]],
  ])("from %s in %s, the State may move only to %j", (from, campaign, allowed) => {
    const s = atStep(from, campaign);
    for (const to of ["martialLaw", "ohal", "ohalExtendedPowers", "normalizing"]) {
      const ok = codes(s, choice("legitimacy", { emergencyStep: to })).length === 0;
      expect(ok, `${from} -> ${to} in ${campaign}`).toBe(allowed.includes(to));
    }
  });

  it("charges 1 Legitimacy only for Normalizing to OHAL; the other moves are free", () => {
    const cost = (from: string, to: string): number => legitimacy(after(atStep(from, "C3"), advance)) - legitimacy(after(atStep(from, "C3"), choice("legitimacy", { emergencyStep: to })));
    expect(cost("normalizing", "ohal")).toBe(1);
    expect(cost("ohal", "normalizing")).toBe(0);
    expect(cost("ohal", "ohalExtendedPowers")).toBe(0);
    expect(cost("ohalExtendedPowers", "ohal")).toBe(0);
    expect(t(after(atStep("normalizing", "C3"), choice("legitimacy", { emergencyStep: "ohal" })), "emergencyRule")).toBe("ohal");
  });
});

describe("T-PROP: Civic Action and Agitation (05 s6.6)", () => {
  it("caps State spending at Legitimacy / 2 and needs Troops, Police and Control", () => {
    const spend = (space: string, shifts: number): AnyCommand => choice("civicAction", { spaces: { [space]: { shifts } } });
    expect(codes(at(s0, "civicAction"), spend("elazig", 1))).toEqual([]);
    expect(codes(at(setTrack(s0, "legitimacy", 3), "civicAction"), spend("elazig", 1))).toEqual(["civicCap"]);
    expect(codes(at(s0, "civicAction"), spend("sanliurfa", 1))).toEqual(["civicNeedsTroops"]);
    expect(play(at(s0, "civicAction"), spend("elazig", 1)).state.spaces["elazig"]?.level).toBe(2);
  });

  it("PKK Agitation needs a PKK Base or PKK Control, as in Rally (designer, playtest C2)", () => {
    const spend = (space: string): AnyCommand => choice("agitation", { spaces: { [space]: { shifts: 1 } } });
    expect(play(at(s0, "agitation"), spend("sirnak")).state.spaces["sirnak"]?.level).toBe(-2);
    expect(codes(at(s0, "agitation"), spend("hakkari"))).toEqual(["agitateWhere"]);
    // A Base under State Control is enough; Guerrillas with no Control and no Base are not.
    expect(codes(at(setPieces(s0, "diyarbakir-city", "pkkBase", 1), "agitation"), spend("diyarbakir-city"))).toEqual([]);
    expect(codes(at(setPieces(s0, "mardin", "guerrilla", 2, "underground"), "agitation"), spend("mardin"))).toEqual(["agitateWhere"]);
  });

  it("PKK Agitation is domestic only and must do something (DEC-97)", () => {
    const board = setPieces(s0, "puk-zone", "pkkBase", 1);
    const spend = (space: string): AnyCommand => choice("agitation", { spaces: { [space]: {} } });
    for (const loc of ["syria-bekaa", "kdp-zone", "puk-zone"]) expect(codes(at(board, "agitation"), spend(loc)), loc).toContain("agitateWhere");
    expect(codes(at(board, "agitation"), spend("sirnak"))).toEqual(["agitateNoEffect"]);
  });

  it("ends the final round after Agitation: metrics row and final scoring", () => {
    // Margins -26 (PKK) and -28 (State): a difference of 2 is "narrow" (09 s4).
    const { state, entries } = play(at(s0, "agitation", 5), advance);
    expect(state.turn.phase).toBe("ended");
    expect(state.ended).toMatchObject({ winner: "pkk", reason: "final scoring", labels: ["narrow"] });
    expect(state.ended?.recordSheet).toMatchObject({ protectedCivilianLife: "mixed", scoreChangeFromStart: { state: 0, pkk: 0 } });
    const metrics = entries.find((e) => e.kind === "RoundMetrics");
    expect(metrics?.data).toMatchObject({ round: 5, scores: { state: 21, pkk: 6 }, harm: { state: 0, pkk: 0 } });
  });

  it("labels the result of a test-only scenario as not comparable (04 s4.10)", () => {
    const full = ruleset.scenarios["full-campaign"];
    if (full === undefined) throw new Error("full-campaign");
    const testOnly = { ...ruleset, scenarios: { ...ruleset.scenarios, "full-campaign": { ...full, testOnly: true } } };
    const result = engine.apply(testOnly, at(s0, "agitation", 5), advance);
    expect(result.ok && result.transition.state.ended?.labels).toEqual(["narrow", "test result, not comparable"]);
  });

  it("metrics hold the research 12 s4 items 8 to 12 and 15 board values (P4-03)", () => {
    let board = setTrack(setTrack(setTrack(s0, "legalSpace", "prosecuted"), "successor", 3), "ceasefire", "declared");
    board = setMarkers(setMarkers(board, "bingol-tunceli", "office", 2), "agri-igdir", "office", 1);
    board = setMarkers(setMarkers(board, "bingol-tunceli", "restraintBroken", 1, "pkk"), "bingol-tunceli", "displacement", 2, "old");
    board = setMarkers(setMarkers(board, "sirnak", "coercion", 1), "hakkari", "covert", 1);
    board = { ...board, flags: { ...board.flags, closureCase: true }, pools: { ...board.pools, troops: { available: 7, outOfPlay: 3 } } };
    const metrics = play(at(board, "agitation"), advance).entries.find((e) => e.kind === "RoundMetrics")?.data;
    expect(metrics).toMatchObject({
      thresholds: { state: 49, pkk: 32 },
      legalSpace: "prosecuted", successor: 3, closureCase: true, ceasefire: "declared",
      markers: { office: { default: 3 }, restraintBroken: { state: 0, pkk: 1 }, displacement: { new: 0, old: 2 }, coercion: { default: 1 }, covert: { default: 1 }, reception: { default: 0 } },
      available: { troops: 7 },
    });
    // Leadership side (item 8) is the marker side on the map.
    expect(Object.keys((metrics?.["markers"] as Record<string, unknown>)["leadership"] as object)).toEqual(expect.arrayContaining(["present"]));
  });
});

describe("T-VIC (09 s3, s4; PA-10)", () => {
  it("skips the Victory phase in the first round", () => {
    const { entries } = play(at(s0, "victory"), advance);
    expect(entries.some((e) => e.data["reason"] === "firstRound")).toBe(true);
  });

  it("counts face-down Covert markers at a check: State -2 score and +1 Harm each", () => {
    const board = setMarkers(s0, "bingol-tunceli", "covert", 2);
    expect(checkStandings(ruleset, board, false).find((s) => s.faction === "state")).toMatchObject({ score: 17, harm: 2 });
  });

  it("final margin subtracts 2 per Harm point above the limit", () => {
    const board = setMarkers(setMarkers(s0, "bingol-tunceli", "pkkHarm", 6), "agri-igdir", "coercion", 2);
    expect(checkStandings(ruleset, board, true).find((s) => s.faction === "pkk")).toMatchObject({ harm: 8, margin: 4 - 30 - 4 });
  });

  it("a qualifying faction wins at a later check; Harm above the limit blocks it", () => {
    const won = setTrack(setLevel4(s0), "legitimacy", 20);
    const { state } = play(at(won, "victory", 2), advance);
    expect(state.ended).toMatchObject({ winner: "state", reason: "victory check" });
    const harmed = setMarkers(won, "bingol-tunceli", "stateHarm", 7);
    expect(play(at(harmed, "victory", 2), advance).state.ended).toBeNull();
  });
});

/** Every domestic space at Active Support: State score 2 x 32 + Legitimacy. */
function setLevel4(state: GameState): GameState {
  return { ...state, spaces: Object.fromEntries(Object.entries(state.spaces).map(([id, s]) => [id, s.level === null ? s : { ...s, level: 2 }])) };
}

describe("T-PERV and stop rules (09 s7; 12 s9)", () => {
  it("Strike Collaborators has no score reward: net change 0, no rule 3 flag", () => {
    const law = { ...s0, flags: { ...s0.flags, law3175: true } };
    const board = setPieces(law, "hakkari", "guards", 2);
    const sa = { action: "pkk.strike-collaborators", locations: ["hakkari"], perLocation: {}, timing: "before" };
    const { state, entries } = play(board, { type: "ChooseOperation", faction: "pkk", box: "opSa", plan: { op: "pkk.rally", locations: ["bingol-tunceli"], perLocation: {}, sa, subActions: [] } });
    expect(netChange(ruleset, board, state, "pkk")).toBe(0);
    expect(entries.some((e) => e.kind === "StopRuleFlag")).toBe(false);
  });

  it("flags rule 3 when a harmful action raises its user's net margin", () => {
    const ctx = createExec(ruleset, s0);
    ctx.write((s) => setTrack(s, "legitimacy", 12));
    flagHarmful(ctx, "state.covert-action", "state", s0);
    expect(ctx.entries.map((e) => e.data["rule"])).toEqual([3]);
  });

  it("flags rule 6 on the second 3-card Pass-only streak", () => {
    const ctx = createExec(ruleset, s0);
    for (let i = 0; i < 6; i++) notePassOnly(ctx, "pkk", true);
    expect(ctx.entries.map((e) => e.data["rule"])).toEqual([6]);
  });
});
