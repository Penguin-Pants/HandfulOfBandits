import { describe, expect, it } from "vitest";
import type { GameState } from "../src/engine/core/types.ts";
import { controlOf } from "../src/engine/coin/ops/common.ts";
import { mapSupply, remainingSources, takeSources } from "../src/engine/coin/ops/take.ts";
import { codes, inCampaign, op, pieces, play, ruleset, setPieces, setTrack, turnOf, withCard, withRoll } from "./board.ts";

// DEC-107 (rules 1.4.2): with none Available, the owner takes a piece of the needed type from a map space.
const pool = (state: GameState, piece: string, available: number): GameState => ({ ...state, pools: { ...state.pools, [piece]: { ...state.pools[piece], outOfPlay: state.pools[piece]?.outOfPlay ?? 0, available } } });
const bare = (state: GameState, piece: string): GameState => ({ ...state, spaces: Object.fromEntries(Object.entries(state.spaces).map(([id, sp]) => [id, { ...sp, pieces: { ...sp.pieces, [piece]: {} } }])) });
const rally = (perLocation: Record<string, unknown>): ReturnType<typeof op> => op("pkk", "opOnly", { op: "pkk.rally", locations: Object.keys(perLocation), perLocation });
const train = (perLocation: Record<string, unknown>): ReturnType<typeof op> => op("state", "opOnly", { op: "state.train", locations: Object.keys(perLocation), perLocation });

// No PKK Base Available; the only map Base sits in the KDP Zone (an external box). Hakkari holds 2 Guerrillas.
const pkk = pool(setPieces(setPieces(bare(turnOf("pkk"), "pkkBase"), "kdp-zone", "pkkBase", 1), "hakkari", "guerrilla", 2), "pkkBase", 0);

describe("Rally takes from the map (DEC-107)", () => {
  it("designer example: a Base comes from an Iraq box to a Turkish space", () => {
    const { state } = play(pkk, rally({ hakkari: { option: "base", take: [{ piece: "pkkBase", space: "kdp-zone" }] } }));
    expect(pieces(state, "hakkari", "pkkBase")).toEqual({ default: 1 });
    expect(pieces(state, "kdp-zone", "pkkBase")).toEqual({ default: 0 });
    expect(state.pools["pkkBase"]?.available).toBe(0);
  });

  it("refuses an empty pool with no take, and lists the map sources", () => {
    expect(codes(pkk, rally({ hakkari: { option: "base" } }))).toEqual(["rallySupply"]);
    expect(takeSources(ruleset, pkk, "pkkBase", "hakkari")).toEqual(["kdp-zone"]);
    expect(mapSupply(ruleset, pkk, "pkkBase", "kdp-zone")).toBe(0);
  });

  it("takes Guerrillas for place when none is Available", () => {
    const board = pool(setPieces(turnOf("pkk"), "sirnak", "guerrilla", 0), "guerrilla", 0);
    const before = pieces(board, "mardin", "guerrilla")["underground"] ?? 0;
    const { state } = play(board, rally({ sirnak: { option: "place", count: 1, take: [{ piece: "guerrilla", space: "mardin", count: 1 }] } }));
    expect(pieces(state, "sirnak", "guerrilla")["underground"]).toBe(1);
    expect(pieces(state, "mardin", "guerrilla")["underground"]).toBe(before - 1);
  });

  it("refuses a take from the target space, a type the option does not place, and a malformed take", () => {
    const self = setPieces(pkk, "hakkari", "pkkBase", 1);
    expect(codes(self, rally({ hakkari: { option: "base", take: [{ piece: "pkkBase", space: "hakkari" }] } }))).toContain("takeSameSpace");
    expect(codes(pkk, rally({ hakkari: { option: "base", take: [{ piece: "guerrilla", space: "mardin" }] } }))).toContain("takePiece");
    expect(codes(pkk, rally({ hakkari: { option: "base", take: "kdp-zone" } }))).toContain("takeMalformed");
    expect(codes(pkk, rally({ hakkari: { option: "base", take: [{ piece: "pkkBase", space: "atlantis" }] } }))).toContain("takeWhere");
    expect(codes(pkk, rally({ hakkari: { option: "base", take: [{ piece: "pkkBase", space: "puk-zone" }] } }))).toContain("takeAbsent");
  });

  it("rechecks a later Rally space on the board an earlier take leaves", () => {
    // Mardin holds 2 Guerrillas. Hakkari takes 1 of them, so Mardin's base option no longer has 2 to replace.
    const board = pool(setPieces(setPieces(turnOf("pkk"), "mardin", "guerrilla", 2), "mardin", "guerrilla", 0, "active"), "guerrilla", 0);
    const command = rally({ hakkari: { option: "place", count: 1, take: [{ piece: "guerrilla", space: "mardin" }] }, mardin: { option: "base" } });
    expect(codes(board, command)).toContain("rallyBaseGuerrillas");
  });

  it("rechecks a later Train space on the board an earlier take leaves", () => {
    // Elazığ holds 2 Police and State Control. Diyarbakır City takes 1, so Elazığ's base option no longer has 2 to replace.
    const s = setPieces(setPieces(setPieces(turnOf("state"), "elazig", "police", 2), "elazig", "troops", 3), "elazig", "guerrilla", 0);
    const board = pool(s, "police", 0);
    const command = op("state", "opOnly", { op: "state.train", locations: ["diyarbakir-city", "elazig"], perLocation: { "diyarbakir-city": { option: "place", troops: 0, police: 1, take: [{ piece: "police", space: "elazig" }] }, elazig: { option: "base" } } });
    expect(codes(board, command)).toContain("trainBasePolice");
  });

  it("refuses a take while the type is still Available", () => {
    const stocked = pool(pkk, "pkkBase", 1);
    expect(codes(stocked, rally({ hakkari: { option: "base", take: [{ piece: "pkkBase", space: "kdp-zone" }] } }))).toEqual(["takeUnused"]);
  });
});

describe("Train takes from the map (DEC-107)", () => {
  const state0 = turnOf("state");

  it("takes Troops from another space and updates Control in the source", () => {
    // Elazığ holds 1 Troop and nothing else: State Control. Taking it ends that Control.
    let lone = state0;
    for (const piece of ["troops", "police", "stateBase", "guards", "guerrilla", "pkkBase"]) lone = setPieces(setPieces(lone, "elazig", piece, 0), "elazig", piece, 0, piece === "guerrilla" ? "active" : "default");
    const board = pool(setPieces(lone, "elazig", "troops", 1), "troops", 0);
    expect(controlOf(ruleset, board, "elazig")).toBe("state");
    const { state } = play(board, train({ "diyarbakir-city": { option: "place", troops: 1, police: 0, take: [{ piece: "troops", space: "elazig" }] } }));
    expect(pieces(state, "elazig", "troops")["default"]).toBe(0);
    expect(controlOf(ruleset, state, "elazig")).toBeNull();
  });

  it("never takes Village Guards", () => {
    const board = pool(setPieces({ ...state0, flags: { ...state0.flags, law3175: true } }, "hakkari", "guards", 1), "guards", 0);
    expect(codes(board, train({ "bingol-tunceli": { option: "guards", count: 1, take: [{ piece: "guards", space: "hakkari" }] } }))).toContain("takeGuards");
  });
});

describe("Attack bonus takes from the map (DEC-107)", () => {
  it("a bonus roll with no Guerrilla Available takes one from the drafted source", () => {
    const board = withRoll(pool(turnOf("pkk"), "guerrilla", 0), 1);
    const before = pieces(board, "mardin", "guerrilla")["underground"] ?? 0;
    const { state } = play(board, op("pkk", "limitedOp", { op: "pkk.attack", locations: ["hakkari"], perLocation: { hakkari: { remove: 0, take: [{ piece: "guerrilla", space: "mardin" }] } } }));
    expect(pieces(state, "hakkari", "guerrilla")["underground"]).toBe(1);
    expect(pieces(state, "mardin", "guerrilla")["underground"]).toBe(before - 1);
  });
});

describe("Event placement takes from the map (DEC-107)", () => {
  const event = (answers: unknown[]): ReturnType<typeof op> => ({ type: "ChooseEvent", faction: "pkk", side: "shaded", answers });
  const board = withCard(pool(setPieces(turnOf("pkk"), "siirt", "guerrilla", 0), "guerrilla", 0), "DK-001");

  it("asks for a source per missing piece; an empty answer stops and the Event places what it can", () => {
    expect(codes(board, event([]))).toEqual(["needsAnswer"]);
    const before = pieces(board, "mardin", "guerrilla")["underground"] ?? 0;
    const hakkari = pieces(board, "hakkari", "guerrilla")["underground"] ?? 0;
    const { state } = play(board, event([["mardin"], [], []]));
    expect(pieces(state, "hakkari", "guerrilla")["underground"]).toBe(hakkari + 1);
    expect(pieces(state, "mardin", "guerrilla")["underground"]).toBe(before - 1);
    expect(pieces(state, "siirt", "guerrilla")["underground"]).toBe(0);
  });

  it("refuses the target space or an unlisted space as a source", () => {
    expect(codes(board, event([["hakkari"]]))).toEqual(["badAnswer"]);
  });
});

describe("remainingSources (DEC-107)", () => {
  it("subtracts what a placement took, so a second placement never takes more than drafted", () => {
    const taken = [{ kind: "EffectApplied" as const, stateSeq: 0, ruleRef: null, assumptionRef: null, data: { effect: "movePieces", taken: true, from: "mardin", to: "hakkari", count: 2 } }];
    expect(remainingSources([{ space: "mardin", state: null, count: 3 }, { space: "sirnak", state: null, count: 1 }], taken)).toEqual([{ space: "mardin", state: null, count: 1 }, { space: "sirnak", state: null, count: 1 }]);
    expect(remainingSources([{ space: "mardin", state: null, count: 2 }], taken)).toEqual([]);
  });
});

describe("ARGK Formed takes from the map (DEC-107)", () => {
  it("places recruits from a named map space when no Guerrilla is Available", () => {
    // A Pivotal window for ARGK Formed (C2), as in coverage-c3.test.ts, with no Guerrilla Available.
    const base = inCampaign(ruleset, turnOf("state"), "C2");
    const ready = setPieces(setPieces(setPieces(setPieces({ ...base, hands: base.hands }, "mardin", "guerrilla", 4), "hakkari", "guerrilla", 4), "hakkari", "pkkBase", 1), "sirnak", "pkkBase", 1);
    const board = play(pool({ ...ready, hands: { state: [], pkk: ["DK-015"] }, deck: { ...ready.deck, currentCard: null, piles: [["DK-001", "DK-014"]] }, turn: { ...ready.turn, phase: "setup" } }, "guerrilla", 0), { type: "Advance" }).state;
    expect(board.turn.phase).toBe("pivotal");
    const before = pieces(board, "mardin", "guerrilla")["underground"] ?? 0;
    const at = pieces(board, "sirnak", "guerrilla")["underground"] ?? 0;
    const command = { type: "PlayPivotal", faction: "pkk", card: "DK-015", placements: { sirnak: 1 }, take: { sirnak: [{ piece: "guerrilla", space: "mardin", count: 1 }] } };
    const { state } = play(board, command);
    expect(pieces(state, "sirnak", "guerrilla")["underground"]).toBe(at + 1);
    expect(pieces(state, "mardin", "guerrilla")["underground"]).toBe(before - 1);
    expect(codes(board, { ...command, take: { sirnak: [{ piece: "guerrilla", space: "sirnak", count: 1 }] } })).toEqual(["takeSameSpace"]);
  });
});

describe("A take keeps the Iran limits (DEC-107; doc 56 IR-16, IR-11)", () => {
  // Iran at Tolerant with 4 Guerrillas, no Guerrilla Available and Guerrillas in Hakkari to take.
  const board = pool(setPieces(setPieces(setTrack(turnOf("pkk"), "posture.iran", "tolerant"), "iran", "guerrilla", 4), "hakkari", "guerrilla", 2), "guerrilla", 0);

  it("refuses a take that would make a 5th Guerrilla in Iran", () => {
    expect(codes(board, rally({ iran: { option: "place", count: 1, take: [{ piece: "guerrilla", space: "hakkari", count: 1 }] } }))).toContain("rallyPlaceCount");
    // Place at the limit (no count) with a drafted take is refused too, so Iran keeps 4.
    expect(codes(board, rally({ iran: { option: "place", take: [{ piece: "guerrilla", space: "hakkari", count: 1 }] } }))).not.toEqual([]);
  });

  it("refuses a Base taken into Iran", () => {
    const base = pool(setPieces(board, "kdp-zone", "pkkBase", 1), "pkkBase", 0);
    expect(codes(base, rally({ iran: { option: "base", take: [{ piece: "pkkBase", space: "kdp-zone" }] } }))).toContain("rallyBaseHost");
  });
});

describe("Attack takes and later Attack spaces (DEC-107)", () => {
  // No Guerrilla Available. Mardin holds 1 Underground Guerrilla and a Police. A bonus take from Mardin
  // could leave Mardin's own Attack, or its Ambush, with no Guerrilla, so the plan is refused (worst case).
  const board = pool(setPieces(setPieces(setPieces(turnOf("pkk"), "mardin", "guerrilla", 1), "mardin", "guerrilla", 0, "active"), "mardin", "police", 1), "guerrilla", 0);
  const attack = (extra: Record<string, unknown> = {}): ReturnType<typeof op> => op("pkk", "opSa", { op: "pkk.attack", locations: ["hakkari", "mardin"], perLocation: { hakkari: { remove: 0, take: [{ piece: "guerrilla", space: "mardin" }] }, mardin: {} }, ...extra });

  it("refuses a take that would empty a later Attack space", () => {
    expect(codes(board, attack())).toContain("attackWhere");
  });

  it("refuses a take that would empty a later Ambush space", () => {
    const ambush = attack({ sa: { action: "pkk.ambush", timing: "before", locations: ["mardin"], perLocation: {} } });
    expect(codes(board, ambush)).toContain("ambushGuerrilla");
  });

  it("refuses an Underground take from an earlier Attack space, which the Attack activates first (Codex review on #218)", () => {
    const spare = setPieces(board, "hakkari", "guerrilla", 2);
    const command = op("pkk", "opSa", { op: "pkk.attack", locations: ["hakkari", "mardin"], perLocation: { hakkari: { remove: 0 }, mardin: { remove: 0, take: [{ piece: "guerrilla", space: "hakkari", state: "underground" }] } } });
    expect(codes(spare, command)).toContain("takeUnused");
  });

  it("allows a take from a space with Guerrillas to spare", () => {
    const spare = setPieces(board, "mardin", "guerrilla", 3);
    expect(codes(spare, attack())).toEqual([]);
  });
});
