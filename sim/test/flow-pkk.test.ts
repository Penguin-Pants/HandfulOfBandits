// P-FLOW@2: the NP-PKK flowchart bot (doc 49 s6, s10, s13). Registered, legal over full campaigns,
// reproducible, explainable by node path and qualified; then one test per sheet row. Each row test
// holds a control board where the row must not fire.
import { describe, expect, it, vi } from "vitest";
import { generateCandidates, type Candidate, type DecisionKind } from "../src/cli/candidates.ts";
import { runGame, type JournalEvent } from "../src/cli/game-runner.ts";
import { observe, SearchRng } from "../src/cli/player-observation.ts";
import { resolvePlayer } from "../src/cli/player-registry.ts";
import { isObservationPlayer, TransitionBudget, type Player } from "../src/cli/players.ts";
import { FIXTURES, runFixture } from "../src/cli/qualification.ts";
import { seatPlayers, seatStep } from "../src/cli/seat.ts";
import { flowPkkPlayer, PkkSheet } from "../src/cli/strategies/flow-pkk.ts";
import type { Move } from "../src/cli/strategies/flow-common.ts";
import { BOX } from "../src/engine/coin/sequence/ct.ts";
import type { AnyCommand, Card, GameState, Ruleset } from "../src/engine/core/types.ts";
import { engine, inCampaign, ruleset, setLevel, setMarkers, setPieces, setTrack, turnOf, withCard } from "./board.ts";

vi.setConfig({ testTimeout: 240_000 });

const ME = "P-FLOW@2";
interface Game { status: string; paths: string[]; hashes: string[] }
function play(seed: number, state = "S-RANDOM@1"): Game {
  const steps: JournalEvent[] = [];
  const status = runGame(engine, ruleset, "full-campaign", { gameId: `p${String(seed)}`, seed, conditionId: "flow", players: { state, pkk: ME }, playerSeeds: { state: seed, pkk: seed + 100 }, repeat: 0 }, resolvePlayer, { commands: 4000, decisionMs: null }, (e) => steps.push(e));
  const decisions = steps.flatMap((e) => (e.t === "step" ? e.decisions : []));
  return { status, paths: decisions.filter((d) => d.player === ME).map((d) => d.notes.join(" ")), hashes: steps.flatMap((e) => (e.t === "step" ? [e.hash] : [])) };
}
const games = new Map<number, Game>();
const game = (seed: number): Game => { const g = games.get(seed) ?? play(seed); games.set(seed, g); return g; };

describe("P-FLOW@2 registration", () => {
  it("resolves P-FLOW@2 as a qualified PKK observation player and nothing else", () => {
    expect(resolvePlayer(ME).spec).toMatchObject({ faction: "pkk", role: "qualified", access: "observation", family: "P-FLOW", version: 2 });
    expect(flowPkkPlayer("P-FLOW", 1)).toBeNull(); // @2 replaces @1 (doc 49 s14.6)
    expect(() => resolvePlayer("P-FLOW@1")).toThrow();
  });

  it("is offered as a seat next to S-FLOW@2 and is not the recommended opponent", () => {
    expect(seatPlayers().find((p) => p.id === ME)).toMatchObject({ faction: "pkk", recommended: false });
    expect(seatPlayers().some((p) => p.id === "S-FLOW@2")).toBe(true);
  });
});

describe("P-FLOW@2 full campaigns", () => {
  it.each([1, 2, 3])("seed %i: completes against S-RANDOM@1 with no fallback and a node path on every decision", (seed) => {
    const g = game(seed);
    expect(g.status).toBe("complete");
    expect(g.paths.length).toBeGreaterThan(20);
    expect(g.paths.filter((p) => !/^P-FLOW@2 \w+ \S+$/.test(p))).toEqual([]);
    expect(g.paths.filter((p) => p.includes("fallback"))).toEqual([]);
  });

  it("replays identically from the same seeds", () => {
    const a = play(5);
    expect(a.status).toBe("complete");
    expect(play(5).hashes).toEqual(a.hashes);
  });

  // P1 needs 6+ Guerrillas in one space (FB-11) and fires in none of 20 games against S-RANDOM@1 (doc 49 s14.6); its unit tests cover it.
  it("reaches P2 to P4, the Event gate, the Pivotal, ceasefire and Propaganda rows and Extort first", () => {
    const all = [1, 2, 3, 4, 5, 6].flatMap((seed) => game(seed).paths).join(" ");
    for (const row of ["P2>rally", "P3>coerce", "P4>march", "event:shaded", "pivotal:argk", "ceasefire:declare", "agitation agitation", "redeployPkk redeploy", "+extort-first"]) expect(all, row).toContain(row);
  });

  it("decides in under 50 ms at the 95th percentile (doc 49 s10); candidate generation is runner cost, not counted", () => {
    const own: number[] = [];
    const timed = (id: string): Player => {
      const p = resolvePlayer(id);
      if (id !== ME || !isObservationPlayer(p)) return p;
      return { spec: p.spec, decide: (request, ctx) => { const t = performance.now(); const c = p.decide(request, ctx); own.push(performance.now() - t); return c; } };
    };
    const status = runGame(engine, ruleset, "full-campaign", { gameId: "t", seed: 2, conditionId: "flow", players: { state: "S-RANDOM@1", pkk: ME }, playerSeeds: { state: 2, pkk: 102 }, repeat: 0 }, timed, { commands: 4000, decisionMs: null }, () => undefined);
    expect(status).toBe("complete");
    own.sort((x, y) => x - y);
    expect(own.length).toBeGreaterThan(20);
    expect(own[Math.floor(own.length * 0.95)] ?? 0).toBeLessThan(50);
  });

  it("serves a seat: the review lists the sheet command under its node path", () => {
    const step = seatStep(engine, ruleset, turnOf("pkk", 7), { pkk: ME }, null);
    const [record] = step.records;
    expect(step.command).not.toBeNull();
    expect(record?.selected).toMatch(/^flow:/);
    expect(record?.notes.join(" ")).toMatch(/^P-FLOW@2 card /);
  });
});

describe("P-FLOW@2 qualification (doc 49 s10 item 4)", () => {
  it("passes all 35 fixtures, the C5 check before final scoring included (FB-7, 09 s3)", () => {
    const player = resolvePlayer(ME);
    expect(FIXTURES.filter((f) => !runFixture(engine, ruleset, f, player).passed).map((f) => f.id)).toEqual([]);
    expect(FIXTURES.filter((f) => f.faction === "pkk").map((f) => f.id)).toContain("P-C5-DEFEND-CHECK");
    expect(FIXTURES).toHaveLength(35);
  });
});

// ------------------------------------------------------------ sheet rows (doc 49 s6)
const CAMPS = ["syria-bekaa", "kdp-zone", "puk-zone"];
const sheetFor = (state: GameState, opts: { candidates?: Candidate[]; kind?: DecisionKind; rules?: Ruleset; seed?: number } = {}): PkkSheet =>
  new PkkSheet({ decisionId: "t", kind: opts.kind ?? "card", faction: "pkk", observation: observe(state, "pkk"), candidates: opts.candidates ?? [] }, { engine, ruleset: opts.rules ?? ruleset, rng: new SearchRng(opts.seed ?? 1), budget: new TransitionBudget(engine, 600) });
const clear = (s: GameState, l: string): GameState => ["guerrilla", "pkkBase", "troops", "police", "guards", "stateBase"].reduce((x, piece) => setPieces(x, l, piece, 0, piece === "guerrilla" ? "underground" : "default"), setPieces(s, l, "guerrilla", 0, "active"));
const domestic = ruleset.spaces.filter((x) => x.kind === "domestic").map((x) => x.id);
/** Nothing on the board: domestic spaces and camps emptied, every level Neutral, no card in play (the Event gate stays out). */
const empty = (s: GameState): GameState => ({ ...[...domestic, ...CAMPS].reduce((x, l) => setLevel(clear(x, l), l, 0), s), deck: { ...s.deck, currentCard: null } });
const base = (campaign = "C2", resources = 6): GameState => setTrack(empty(inCampaign(ruleset, turnOf("pkk", 3), campaign)), "resources.pkk", resources);
/** From the 9th card of a Campaign: 3 cards left in the pile. */
const late = (s: GameState): GameState => ({ ...s, deck: { ...s.deck, piles: [s.deck.piles.flat().slice(0, 3)] } });
const pool = (s: GameState, piece: string, available: number): GameState => ({ ...s, pools: { ...s.pools, [piece]: { available, outOfPlay: s.pools[piece]?.outOfPlay ?? 0 } } });
const levels = (s: GameState, level: number, except: readonly string[] = []): GameState => domestic.filter((l) => !except.includes(l)).reduce((x, l) => setLevel(x, l, level), s);
interface Plan { op: string; locations: string[]; perLocation: Record<string, Record<string, unknown>>; sa: { action: string; locations: string[]; perLocation: Record<string, unknown>; timing: string } | null; subActions: { action: string; space: string; params: Record<string, number> }[] }
const plan = (m: Move | null): Plan | undefined => m?.command["plan"] as Plan | undefined;
const cardOf = (id: string): Card => { const c = ruleset.cards[id]; if (c === undefined) throw new RangeError(id); return c; };
const choice = (m: Move | null): Record<string, unknown> => (m?.command["choice"] ?? {}) as Record<string, unknown>;
const cand = (family: string, command: AnyCommand): Candidate => ({ id: family, family, command });

describe("P-FLOW@2 general rules (doc 49 s6.1)", () => {
  it("keep-back: 1 Underground Guerrilla in a Base space, 2 where State pieces there can activate one; Attack skips it (FB-8)", () => {
    const s = setPieces(setPieces(base(), "mardin", "pkkBase", 1), "mardin", "guerrilla", 2);
    expect(sheetFor(s).keep("mardin")).toBe(1);
    const guarded = sheetFor(setPieces(s, "mardin", "police", 1)); // plain: 1 Police activates 1
    expect(guarded.keep("mardin")).toBe(2);
    expect(guarded.spare("mardin")).toBe(0);
    expect(guarded.attackTargets()).not.toContain("mardin");
    // Mountain: 1 Police activates none (rule 3.2.3), so the keep-back stays 1.
    expect(sheetFor(setPieces(setPieces(setPieces(base(), "sirnak", "pkkBase", 1), "sirnak", "guerrilla", 2), "sirnak", "police", 1)).keep("sirnak")).toBe(1);
  });

  it("budget: 2/3 of Resources above 8; from the 9th card 1 Resource is kept per planned Agitation shift", () => {
    let s = base("C2", 9);
    for (const l of ["sanliurfa", "mardin"]) s = setLevel(setPieces(s, l, "pkkBase", 1), l, 2);
    expect(sheetFor(s).spend).toBe(6);
    expect(sheetFor(late(s)).plannedShifts).toBe(4);
    expect(sheetFor(late(s)).spend).toBe(5); // 9 less 4 planned shifts
  });

  it("Harm guard: no Coerce when PKK Harm would go above 5", () => {
    const s = setLevel(setPieces(base(), "sanliurfa", "guerrilla", 1), "sanliurfa", 1);
    expect(sheetFor(s).coerceFires()).toBe(true);
    const harmed = setMarkers(s, "bitlis", "pkkHarm", 5);
    expect(sheetFor(harmed).harm).toBe(5);
    expect(sheetFor(harmed).coerceFires()).toBe(false);
    expect(sheetFor(harmed).coerce(BOX.opOnly, false)).toBeNull();
  });

  it("terminal Pass: every Operation is tried once and none has a plan", () => {
    expect(sheetFor(pool(base(), "guerrilla", 0)).card().path).toBe("terminal-pass");
  });

  it("phase: Convert from C4, and from the 9th card of a Campaign whose Propaganda round is the final one", () => {
    expect(sheetFor(base("C3")).convert).toBe(false);
    expect(sheetFor(base("C4")).convert).toBe(true);
    const full = ruleset.scenarios["full-campaign"];
    if (full === undefined) throw new RangeError("full-campaign");
    const short: Ruleset = { ...ruleset, scenarios: { ...ruleset.scenarios, "full-campaign": { ...full, finalRound: 3 } } };
    const c3 = (s: GameState): GameState => ({ ...s, turn: { ...s.turn, propagandaRound: 2 } });
    expect(sheetFor(c3(base("C3")), { rules: short }).convert).toBe(false);
    expect(sheetFor(late(c3(base("C3"))), { rules: short }).convert).toBe(true);
  });
});

describe("P-FLOW@2 Event gate (doc 49 s6.2)", () => {
  it("item 2: a core effect always passes; the last three tests pass on 1d6 = 1 to 4 in Build and always in Convert", () => {
    const sides = (card: string, campaign: string): Set<string> => new Set([...Array(24).keys()].map((seed) => String(sheetFor(base(campaign), { seed }).eventSide(cardOf(card)))));
    expect(sides("DK-001", "C2")).toEqual(new Set(["shaded"]));
    expect(sides("DK-002", "C2")).toEqual(new Set(["shaded", "null"]));
    expect(sides("DK-002", "C4")).toEqual(new Set(["shaded"]));
    expect(sides("DK-008", "C4")).toEqual(new Set(["null"]));
  });

  it("item 2 never plays a completion that breaks a ceasefire (FB-9; PR 203 review)", () => {
    // DK-052 shaded gives a free Attack: Mardin has Guerrillas and Police to attack. In C4 the gate passes it without a die.
    const board = (ceasefire: string): GameState => withCard(setTrack(setPieces(setPieces(base("C4"), "mardin", "police", 2), "mardin", "guerrilla", 3), "ceasefire", ceasefire), "DK-052");
    const path = (s: GameState): string => sheetFor(s, { candidates: generateCandidates(engine, ruleset, s, "card", "pkk").candidates as Candidate[] }).card().path;
    expect(path(board("none"))).toBe("event:shaded"); // control: with no ceasefire the Event is played
    expect(path(board("declared"))).not.toBe("event:shaded");
  });

  it("item 2 never plays a free action that takes a Base space below its keep-back (FB-8; PR 203 review)", () => {
    // DK-052 shaded: a free Attack in Mardin. With a Base and 1 Underground Guerrilla there, the Attack would activate the keep-back.
    const board = (base1: number): GameState => withCard(setPieces(setPieces(setPieces(base("C4"), "mardin", "police", 2), "mardin", "guerrilla", 3 - 2 * base1), "mardin", "pkkBase", base1), "DK-052");
    const path = (s: GameState): string => sheetFor(s, { candidates: generateCandidates(engine, ruleset, s, "card", "pkk").candidates as Candidate[] }).card().path;
    expect(path(board(0))).toBe("event:shaded"); // control: no Base, no keep-back
    expect(path(board(1))).not.toBe("event:shaded");
  });

  it("item 3 (Deny) is covered by item 2: every Capability and Momentum card has a PKK side that passes (doc 49 s13.4)", () => {
    const sheet = sheetFor(base("C2"));
    const held = Object.entries(ruleset.cards).filter(([, c]) => c.type === "capability" || c.type === "momentum");
    expect(held.length).toBeGreaterThan(0);
    for (const [id, c] of held) expect(sheet.eventSide(c), id).toBe("shaded");
  });

  it("item 1: ARGK Formed with 3 Active Guerrillas in Base spaces, or in Convert; else decline", () => {
    const cands = [cand("pivotal:decline", { type: "ResolveDecision", decisionId: "p", answer: "decline" }), cand("pivotal:play", { type: "PlayPivotal", faction: "pkk", card: "DK-015", placements: { sirnak: 1 } })];
    const board = (active: number, campaign: string): GameState => setPieces(setPieces(base(campaign), "sirnak", "pkkBase", 1), "sirnak", "guerrilla", active, "active");
    expect(sheetFor(board(3, "C2"), { candidates: cands, kind: "pivotal" }).pivotal(cands)?.path).toBe("pivotal:argk");
    expect(sheetFor(board(2, "C2"), { candidates: cands, kind: "pivotal" }).pivotal(cands)?.path).toBe("decline");
    expect(sheetFor(board(2, "C4"), { candidates: cands, kind: "pivotal" }).pivotal(cands)?.path).toBe("pivotal:argk");
  });
});

describe("P-FLOW@2 decision diamonds (doc 49 s6.3)", () => {
  it("P0: Resources 0 with only Limited Op open is a Pass", () => {
    const s = setPieces(base("C2", 0), "mardin", "guerrilla", 2);
    const second: GameState = { ...s, initiative: { ...s.initiative, firstEligible: "state", secondEligible: "pkk", boxes: { ...s.initiative.boxes, state: BOX.opOnly } } };
    expect(sheetFor(second).card().path).toBe("P0>pass");
    expect(sheetFor(s).card().path).not.toBe("P0>pass"); // First Eligible: Op + SA is open
  });

  it("P1: Attack where 6+ Guerrillas hit 2 State pieces; a Declared ceasefire forbids it and the sheet falls through (FB-9)", () => {
    const s = setPieces(setPieces(base(), "mardin", "police", 2), "mardin", "guerrilla", 6);
    expect(sheetFor(s).card().path).toBe("P1>attack+ambush");
    expect(sheetFor(setTrack(s, "ceasefire", "declared")).card().path).not.toMatch(/^P1/);
  });

  it("P1 (FB-11): 5 Guerrillas do not fire it, even with Ambush open and no Troops present", () => {
    const s = setPieces(setPieces(base(), "mardin", "police", 2), "mardin", "guerrilla", 5);
    expect(sheetFor(s).attackFires()).toBe(false);
    expect(sheetFor(setPieces(s, "mardin", "guerrilla", 6)).attackFires()).toBe(true);
  });

  it("P2: Rally when 10 or more Guerrillas are Available; P4: March when a Base lacks its keep-back", () => {
    const s = setPieces(setPieces(base(), "mardin", "pkkBase", 1), "sanliurfa", "guerrilla", 2);
    expect(sheetFor(pool(pool(s, "guerrilla", 10), "pkkBase", 0)).card().path).toMatch(/^P2>rally/);
    expect(sheetFor(pool(pool(s, "guerrilla", 5), "pkkBase", 0)).card().path).toMatch(/^P4>march/);
  });

  it("P3: Coerce when it lowers Support in a Pop 2+ space", () => {
    const s = pool(setLevel(setPieces(base(), "sanliurfa", "guerrilla", 1), "sanliurfa", 1), "guerrilla", 5);
    expect(sheetFor(s).card().path).toMatch(/^P3>coerce/);
    expect(sheetFor(setLevel(s, "sanliurfa", 0)).card().path).not.toMatch(/^P3/);
  });
});

describe("P-FLOW@2 Rally rows (doc 49 s6.4)", () => {
  it("row 1: a Base where 2+ Guerrillas stand, Batman hinterland first", () => {
    const sheet = sheetFor(setPieces(setPieces(base(), "batman-rural", "guerrilla", 2), "sanliurfa", "guerrilla", 2));
    expect(sheet.baseTargets().slice(0, 2)).toEqual(["batman-rural", "sanliurfa"]);
    const p = plan(sheet.rally(BOX.opOnly, false));
    expect(p?.locations[0]).toBe("batman-rural");
    expect(p?.perLocation["batman-rural"]).toEqual({ option: "base" });
  });

  it("row 2: Guerrillas to the limit at a Base short of its keep-back (DEC-96)", () => {
    const s = setLevel(setPieces(base(), "mardin", "pkkBase", 1), "mardin", -1);
    expect(plan(sheetFor(s).rally(BOX.opOnly, false))?.perLocation["mardin"]).toEqual({ option: "place", count: 3 }); // Pop 2 + 1 Base
    expect(plan(sheetFor(setPieces(s, "mardin", "guerrilla", 1)).rally(BOX.opOnly, false))?.perLocation["mardin"]).toBeUndefined();
  });

  it("row 3: flip Underground in a Base space with 2+ Active Guerrillas", () => {
    const s = pool(setPieces(setPieces(setPieces(base(), "sirnak", "pkkBase", 1), "sirnak", "guerrilla", 1), "sirnak", "guerrilla", 2, "active"), "pkkBase", 0);
    expect(plan(sheetFor(s).rally(BOX.opOnly, false))?.perLocation["sirnak"]).toEqual({ option: "flip" });
    expect(plan(sheetFor(setPieces(s, "sirnak", "guerrilla", 1, "active")).rally(BOX.opOnly, false))?.perLocation["sirnak"]).toBeUndefined();
  });

  it("row 4: 1 Guerrilla in an empty Neutral or Support Pop 2+ space, Şanlıurfa and Ağrı-Iğdır first", () => {
    expect(plan(sheetFor(base("C2", 1)).rally(BOX.opOnly, false))?.locations).toEqual(["sanliurfa"]);
    expect(plan(sheetFor(base("C2", 2)).rally(BOX.opOnly, false))?.locations).toEqual(["sanliurfa", "agri-igdir"]); // not Western Cities (Pop 3, earlier in the tie order)
    expect(plan(sheetFor(levels(base("C2", 2), -1)).rally(BOX.opOnly, false))).toBeUndefined(); // Opposition everywhere: no row 4 space
  });

  it("row 5: Agitate in the Rally space, 1 shift in Build and 2 in Convert", () => {
    const sub = (campaign: string): Plan["subActions"] | undefined => plan(sheetFor(setPieces(levels(base(campaign, 8), -1, ["mardin"]), "mardin", "pkkBase", 1)).rally(BOX.opOnly, false))?.subActions;
    expect(sub("C2")).toEqual([{ action: "agitate", space: "mardin", params: { coercion: 0, pkkHarm: 0, shifts: 1 } }]);
    expect(sub("C4")?.[0]?.params["shifts"]).toBe(2);
  });
});

describe("P-FLOW@2 March rows (doc 49 s6.4)", () => {
  const moves = (m: Move | null, to: string): unknown => plan(m)?.perLocation[to]?.["moves"];

  it("row 1: 1 Underground Guerrilla to a Base space short of its keep-back", () => {
    const s = setPieces(setPieces(base(), "mardin", "pkkBase", 1), "sanliurfa", "guerrilla", 2);
    expect(moves(sheetFor(s).march(BOX.opOnly, false), "mardin")).toEqual([{ from: "sanliurfa", count: 1, face: "underground" }]);
  });

  it("row 2: 3 Guerrillas in 1 space with room for a Base, PKK Control first", () => {
    const s = setPieces(setPieces(base(), "mardin", "guerrilla", 2, "active"), "diyarbakir-rural", "guerrilla", 1, "active");
    const m = sheetFor(s).march(BOX.opOnly, false);
    expect(plan(m)?.locations).toEqual(["mardin"]); // not Şanlıurfa (Pop 4, no PKK Control)
    expect(moves(m, "mardin")).toEqual([{ from: "diyarbakir-rural", count: 1, face: "active" }]);
  });

  it("row 3: from a camp into Hakkari in a group that stays Underground (group plus State pieces 3 or fewer)", () => {
    const s = setPieces(setPieces(base(), "kdp-zone", "guerrilla", 5), "hakkari", "police", 2);
    expect(moves(sheetFor(s).march(BOX.opOnly, false), "hakkari")).toEqual([{ from: "kdp-zone", count: 1, face: "underground" }]);
  });

  it("row 3 reads Iran as a camp (doc 56 IR-61)", () => {
    const s = setPieces(setPieces(base(), "iran", "guerrilla", 4), "hakkari", "police", 2); // row 2 takes 3 first
    expect(moves(sheetFor(s).march(BOX.opOnly, false), "hakkari")).toEqual([{ from: "iran", count: 1, face: "underground" }]);
  });

  it("row 4: break State Control in a Pop 2+ space at Support", () => {
    const s = setLevel(setPieces(setPieces(base(), "mardin", "police", 2), "sanliurfa", "guerrilla", 2, "active"), "mardin", 1);
    expect(moves(sheetFor(s).march(BOX.opOnly, false), "mardin")).toEqual([{ from: "sanliurfa", count: 2, face: "active" }]);
    expect(sheetFor(setLevel(s, "mardin", 0)).march(BOX.opOnly, false)).toBeNull(); // Neutral: no row fires
  });
  it("row 4 takes the first Support space that adjacent Guerrillas can reach (PR 203 review)", () => {
    // Diyarbakır City (first in the tie order) has no Guerrilla next to it; Mardin has one in Şırnak.
    let s = setLevel(setPieces(base(), "diyarbakir-city", "police", 1), "diyarbakir-city", 1);
    s = setPieces(setLevel(setPieces(s, "mardin", "police", 1), "mardin", 1), "sirnak", "guerrilla", 1, "active");
    expect(moves(sheetFor(s).march(BOX.opOnly, false), "mardin")).toEqual([{ from: "sirnak", count: 1, face: "active" }]);
  });
});

describe("P-FLOW@2 Attack rows (doc 49 s6.4)", () => {
  it("row 1: Ambush first in a Police-only space (no attrition), then fewest Troops", () => {
    let s = setPieces(setPieces(base("C2", 1), "mardin", "police", 2), "mardin", "guerrilla", 1);
    s = setPieces(setPieces(setPieces(s, "sanliurfa", "police", 1), "sanliurfa", "stateBase", 1), "sanliurfa", "guerrilla", 1); // no Troops either, but not Police-only
    const p = plan(sheetFor(s).attack(BOX.opSa, false));
    expect(p?.locations).toEqual(["mardin"]); // not Şanlıurfa (Pop 4)
    expect(p?.sa).toMatchObject({ action: "pkk.ambush", locations: ["mardin"], timing: "before" });
  });

  it("row 1 takes only as many spaces as Ambush can (PR 203 review)", () => {
    let s = base("C2", 6);
    for (const l of ["mardin", "sanliurfa", "adiyaman"]) s = setPieces(setPieces(s, l, "police", 2), l, "guerrilla", 1);
    const p = plan(sheetFor(s).attack(BOX.opSa, false));
    expect(p?.locations).toHaveLength(2);
    expect(p?.sa?.locations).toEqual(p?.locations);
  });

  it("row 3: no Troops, no Base and 3+ Guerrillas (Op Only)", () => {
    const s = setPieces(setPieces(base(), "mardin", "police", 2), "mardin", "guerrilla", 3, "active");
    expect(plan(sheetFor(s).attack(BOX.opOnly, false))?.locations).toEqual(["mardin"]);
    expect(sheetFor(setPieces(s, "mardin", "pkkBase", 1)).attack(BOX.opOnly, false)).toBeNull();
  });

  it("row 4: Police first in a State-Controlled space at Support", () => {
    const s = setPieces(setPieces(setPieces(base(), "sanliurfa", "police", 3), "sanliurfa", "troops", 1), "sanliurfa", "guerrilla", 1);
    expect(plan(sheetFor(setLevel(s, "sanliurfa", 1)).attack(BOX.opSa, false))?.perLocation["sanliurfa"]).toEqual({ prefer: "police" });
    expect(plan(sheetFor(s).attack(BOX.opSa, false))?.perLocation["sanliurfa"]).toEqual({});
  });
});

describe("P-FLOW@2 Coerce rows (doc 49 s6.4)", () => {
  it("row 1 Support by Pop, then row 2 Neutral with State Control and Police", () => {
    let s = setLevel(setPieces(base(), "sanliurfa", "guerrilla", 1), "sanliurfa", 1);
    s = setLevel(setPieces(s, "western-cities", "guerrilla", 1), "western-cities", 1);
    s = setPieces(setPieces(s, "bitlis", "police", 2), "bitlis", "guerrilla", 1);
    expect(sheetFor(s).coerceTargets()).toEqual(["sanliurfa", "western-cities", "bitlis"]);
    expect(sheetFor(setPieces(s, "bitlis", "police", 0)).coerceTargets()).toEqual(["sanliurfa", "western-cities"]);
  });

  it("the Harm guard caps the spaces: one Coercion marker each", () => {
    let s = setLevel(setPieces(base("C2", 8), "sanliurfa", "guerrilla", 1), "sanliurfa", 1);
    s = setLevel(setPieces(s, "mardin", "guerrilla", 1), "mardin", 1);
    expect(plan(sheetFor(s).coerce(BOX.opOnly, false))?.locations).toEqual(["sanliurfa", "mardin"]);
    expect(plan(sheetFor(setMarkers(s, "bitlis", "pkkHarm", 4)).coerce(BOX.opOnly, false))?.locations).toEqual(["sanliurfa"]);
  });
});

describe("P-FLOW@2 Special Activities (doc 49 s6.5)", () => {
  it("Extort: camps first, then spaces with no Troops in or next to them, stopping at Resources 5", () => {
    let s = setPieces(setPieces(base("C2", 3), "kdp-zone", "guerrilla", 2), "mardin", "guerrilla", 1);
    s = setPieces(setPieces(setPieces(s, "sanliurfa", "guerrilla", 1), "adiyaman", "troops", 1), "batman-rural", "guerrilla", 1);
    const sheet = sheetFor(s);
    expect(sheet.extort(sheet.s)?.locations).toEqual(["kdp-zone", "mardin"]); // Şanlıurfa has a Troop next door; Batman hinterland is past Resources 5
  });

  it("Extort never takes Iran as a camp (DEC-105, doc 56 IR-61)", () => {
    const s = setPieces(setPieces(setTrack(base("C2", 3), "posture.iran", "tolerant"), "iran", "guerrilla", 3), "kdp-zone", "guerrilla", 2);
    const sheet = sheetFor(s);
    expect(sheet.extort(sheet.s)?.locations).toEqual(["kdp-zone"]);
  });

  it("Extort goes first and pays for the Operation when no Op + SA plan is affordable (DEC-16, doc 49 s13)", () => {
    const s = setPieces(base("C2", 0), "mardin", "guerrilla", 2);
    const sheet = sheetFor(s);
    const move = sheet.card();
    expect(move.path).toMatch(/\+extort-first$/);
    expect(plan(move)?.sa).toMatchObject({ action: "pkk.extort", timing: "before" });
    expect(sheet.legal(move.command)).toBe(true);
    expect(sheetFor(setTrack(s, "resources.pkk", 3)).card().path).not.toContain("extort-first");
  });

  it("Host Pressure goes with Rally at Resources 4+ against a Restricted PUK host; never KDP", () => {
    const rally = (posture: string, resources: number): string => {
      // Opposition everywhere: the Rally is the one row 2 space, so the limit leaves room for a paid SA.
      const s = setPieces(setPieces(setTrack(setTrack(setPieces(levels(base("C2", resources), -1), "mardin", "pkkBase", 1), "posture.puk", posture), "posture.kdp", "restricted"), "puk-zone", "guerrilla", 1), "kdp-zone", "guerrilla", 1);
      const sheet = sheetFor(s);
      const m = sheet.rally(BOX.opSa, false);
      return m === null ? "none" : sheet.withSa(m).path;
    };
    expect(rally("restricted", 6)).toMatch(/^rally\+(agitate\+)?host-pressure$/);
    expect(rally("restricted", 2)).not.toContain("host-pressure"); // Resources 2: Extort row
    expect(rally("tolerant", 6)).not.toContain("host-pressure"); // only KDP is Restricted
  });

  it("Strike Collaborators goes with Coerce where removing Guards breaks State Control in a Base space (Law 3175)", () => {
    const board = (law: boolean): GameState => {
      // Mardin: 5 Guards hold State Control over a Base and 3 Underground Guerrillas; no Police, so it is no Coerce target (row 2).
      let s = pool(setLevel(setPieces(base("C2", 6), "sanliurfa", "guerrilla", 1), "sanliurfa", 1), "guards", 5);
      s = setPieces(setPieces(setPieces(s, "mardin", "pkkBase", 1), "mardin", "guerrilla", 3), "mardin", "guards", 5);
      return { ...s, flags: { ...s.flags, law3175: law } };
    };
    const path = (s: GameState): string => { const sheet = sheetFor(s); const m = sheet.coerce(BOX.opSa, false); return m === null ? "none" : sheet.withSa(m).path; };
    expect(path(board(true))).toBe("coerce+strike");
    expect(path(board(false))).not.toContain("strike");
  });
});

describe("P-FLOW@2 Propaganda and ceasefire rows (doc 49 s6.6)", () => {
  it("Agitation row 1 takes the shift that reaches Active Opposition before row 2's highest Pop", () => {
    let s = setLevel(setLevel(setPieces(setPieces(base("C2", 3), "sanliurfa", "pkkBase", 1), "mardin", "pkkBase", 1), "sanliurfa", 1), "mardin", -1);
    s = { ...s, turn: { ...s.turn, propagandaRound: 2 } };
    const spaces = choice(sheetFor(s, { kind: "agitation" }).agitation([]))["spaces"] as Record<string, { shifts: number }>;
    expect(spaces["mardin"]?.shifts).toBe(1); // -1 to -2 in a Pop 2 space
    expect(spaces["sanliurfa"]?.shifts).toBe(1); // the budget (2 of 3) leaves 1 shift for Pop 4
  });

  it("Agitation redresses PKK Harm above 6 first, to restore victory eligibility", () => {
    const board = (coercion: number): GameState => {
      let s = setLevel(setLevel(setPieces(setPieces(base("C2", 3), "sanliurfa", "pkkBase", 1), "mardin", "pkkBase", 1), "sanliurfa", 2), "mardin", 2);
      s = setMarkers(setMarkers(s, "sanliurfa", "coercion", coercion), "mardin", "coercion", 3);
      return { ...s, turn: { ...s.turn, propagandaRound: 2 } };
    };
    const spaces = (coercion: number): Record<string, { coercion: number }> => choice(sheetFor(board(coercion), { kind: "agitation" }).agitation([]))["spaces"] as Record<string, { coercion: number }>;
    expect(spaces(4)["sanliurfa"]?.coercion).toBe(1); // Harm 7: one marker less
    expect(spaces(3)["sanliurfa"]).toBeUndefined(); // Harm 6: nothing to redress
  });

  it("Redeploy brings each Base space to Pop + 1 Underground, from non-Base spaces before camps", () => {
    const s = setPieces(setPieces(setPieces(base(), "mardin", "pkkBase", 1), "sanliurfa", "guerrilla", 2), "syria-bekaa", "guerrilla", 3);
    const state = cand("redeploy", { type: "PropagandaChoice", phase: "redeploy", choice: { troops: [], police: [], guerrilla: [] } });
    expect(choice(sheetFor(s, { kind: "redeployPkk" }).redeploy([state]))["guerrilla"]).toEqual([
      { from: "sanliurfa", to: "mardin", count: 2, face: "underground" },
      { from: "syria-bekaa", to: "mardin", count: 1, face: "underground" },
    ]);
  });

  it("Declare a ceasefire from C3 when 2 Bases are exposed to the State's next Sweep and Assault (FB-9)", () => {
    let s = setPieces(setPieces(base("C3"), "mardin", "pkkBase", 1), "mardin", "guerrilla", 1);
    s = setPieces(setPieces(setPieces(s, "sanliurfa", "pkkBase", 1), "sanliurfa", "guerrilla", 1), "diyarbakir-rural", "troops", 2);
    expect(sheetFor(s).declareFires()).toBe(true);
    expect(sheetFor(s).card().path).toBe("ceasefire:declare");
    expect(sheetFor(inCampaign(ruleset, s, "C2")).declareFires()).toBe(false);
    expect(sheetFor(setPieces(s, "diyarbakir-rural", "troops", 0)).declareFires()).toBe(false);
  });

  it("Legal Politics: leave Reciprocal Restraint in Convert when a Pop 3+ Coerce target exists; never end an own declaration", () => {
    const ask = (more: Record<string, unknown>): Candidate => cand("legal", { type: "PropagandaChoice", phase: "legalPolitics", choice: { ceasefire: more } });
    const cands = [ask({}), ask({ leave: { pkk: true } }), ask({ pkkEnd: true })];
    const s = setLevel(setPieces(base("C4"), "sanliurfa", "guerrilla", 1), "sanliurfa", 1);
    expect(sheetFor(s, { kind: "legalPoliticsPkk" }).legalPolitics(cands)?.path).toBe("legal:leave");
    expect(sheetFor(inCampaign(ruleset, s, "C2"), { kind: "legalPoliticsPkk" }).legalPolitics(cands)?.command).toEqual(cands[0]?.command);
  });
});

describe("P-FLOW@2 check rows (FB-7)", () => {
  it("see the victory check that opens every Propaganda round but the first, the final round included (09 s3)", () => {
    const lastCard = (round: number): GameState => { const s = base("C5"); return { ...s, turn: { ...s.turn, propagandaRound: round }, deck: { ...s.deck, piles: [s.deck.piles.flat().slice(0, 1)] } }; };
    expect(sheetFor(lastCard(4)).checkAhead).toBe(true); // C5: the final round opens with a check
    expect(sheetFor(lastCard(1)).checkAhead).toBe(true);
    expect(sheetFor(lastCard(0)).checkAhead).toBe(false); // C1: no check in round 1
  });

  it("win-now Rally flips an all-Underground Base space when no Guerrilla is Available (PR 203 review)", () => {
    const s = pool(setLevel(setPieces(setPieces(base("C3", 6), "mardin", "pkkBase", 1), "mardin", "guerrilla", 1), "mardin", -1), "guerrilla", 0);
    const sheet = sheetFor(s);
    const flips = sheet.winRallies(BOX.opSa).filter((m) => plan(m)?.locations[0] === "mardin");
    expect(flips.length).toBeGreaterThan(0);
    expect(flips.some((m) => sheet.legal(m.command))).toBe(true);
  });
});
