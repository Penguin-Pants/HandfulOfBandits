import { describe, expect, it } from "vitest";
import type { GameState } from "../src/engine/core/types.ts";
import { controlOf } from "../src/engine/coin/ops/common.ts";
import { mapSupply, takeSources } from "../src/engine/coin/ops/take.ts";
import { codes, op, pieces, play, ruleset, setPieces, turnOf, withRoll } from "./board.ts";

// DEC-103 (rules 1.4.2): with none Available, the owner takes a piece of the needed type from a map space.
const pool = (state: GameState, piece: string, available: number): GameState => ({ ...state, pools: { ...state.pools, [piece]: { ...state.pools[piece], outOfPlay: state.pools[piece]?.outOfPlay ?? 0, available } } });
const bare = (state: GameState, piece: string): GameState => ({ ...state, spaces: Object.fromEntries(Object.entries(state.spaces).map(([id, sp]) => [id, { ...sp, pieces: { ...sp.pieces, [piece]: {} } }])) });
const rally = (perLocation: Record<string, unknown>): ReturnType<typeof op> => op("pkk", "opOnly", { op: "pkk.rally", locations: Object.keys(perLocation), perLocation });
const train = (perLocation: Record<string, unknown>): ReturnType<typeof op> => op("state", "opOnly", { op: "state.train", locations: Object.keys(perLocation), perLocation });

// No PKK Base Available; the only map Base sits in the KDP Zone (an external box). Hakkari holds 2 Guerrillas.
const pkk = pool(setPieces(setPieces(bare(turnOf("pkk"), "pkkBase"), "kdp-zone", "pkkBase", 1), "hakkari", "guerrilla", 2), "pkkBase", 0);

describe("Rally takes from the map (DEC-103)", () => {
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

  it("refuses a take while the type is still Available", () => {
    const stocked = pool(pkk, "pkkBase", 1);
    expect(codes(stocked, rally({ hakkari: { option: "base", take: [{ piece: "pkkBase", space: "kdp-zone" }] } }))).toEqual(["takeUnused"]);
  });
});

describe("Train takes from the map (DEC-103)", () => {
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

describe("Attack bonus takes from the map (DEC-103)", () => {
  it("a bonus roll with no Guerrilla Available takes one from the drafted source", () => {
    const board = withRoll(pool(turnOf("pkk"), "guerrilla", 0), 1);
    const before = pieces(board, "mardin", "guerrilla")["underground"] ?? 0;
    const { state } = play(board, op("pkk", "limitedOp", { op: "pkk.attack", locations: ["hakkari"], perLocation: { hakkari: { remove: 0, take: [{ piece: "guerrilla", space: "mardin" }] } } }));
    expect(pieces(state, "hakkari", "guerrilla")["underground"]).toBe(1);
    expect(pieces(state, "mardin", "guerrilla")["underground"]).toBe(before - 1);
  });
});
