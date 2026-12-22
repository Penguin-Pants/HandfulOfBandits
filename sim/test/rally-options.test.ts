// Rally legal options query (plan 48 Phase 2; R21, R25, D2, D6 as revised; 06 s4.1; DEC-95, DEC-96).
// Per selected space: legal flag, reason and place limit, from a probe of the whole draft with one
// option changed, the cost check skipped and other invalid parts dropped. Plan-wide errors once.
import { describe, expect, it } from "vitest";
import { rallyOptions, type RallyOptionsResult } from "../src/engine/coin/ops/pkk/rally-options.ts";
import type { AnyCommand, GameState } from "../src/engine/core/types.ts";
import { engine, op, ruleset, setMarkers, setPieces, setTrack, turnOf, withRoll } from "./board.ts";

const NO_BASE = "The plan needs 1 PKK Base. Available has no PKK Bases. Rule 1.4.2 (Finite supply): a Rally cannot place more than Available holds. When none is Available, take one from another location. Choose a source or another option.";
const NO_GUERRILLA = "Available has no Guerrillas. Rule 1.4.2 (Finite supply): when none is Available, take a Guerrilla from another location. Choose a source or another option.";
const ROLL_NOTE = "Depends on the Host Pressure roll. Checked at Commit.";

const query = (state: GameState, command: AnyCommand): RallyOptionsResult => {
  const result = rallyOptions(ruleset, state, command);
  if (result === null) throw new Error("no Rally options");
  return result;
};
const rally = (perLocation: Record<string, Record<string, unknown>>, sa: Record<string, unknown> | null = null, box = sa === null ? "opOnly" : "opSa", subActions: unknown[] = []): AnyCommand =>
  op("pkk", box, { op: "pkk.rally", locations: Object.keys(perLocation), perLocation, sa, subActions });
const extort = (locations: string[], timing: "before" | "after"): Record<string, unknown> => ({ action: "pkk.extort", locations, perLocation: {}, timing });
const pressure = (target: string, timing: "before" | "after"): Record<string, unknown> => ({ action: "pkk.host-pressure", locations: [target], perLocation: {}, timing });
const pool = (state: GameState, piece: string, available: number): GameState => ({ ...state, pools: { ...state.pools, [piece]: { ...state.pools[piece], outOfPlay: state.pools[piece]?.outOfPlay ?? 0, available } } });
const guerrillas = (state: GameState, loc: string, underground: number, active = 0): GameState => setPieces(setPieces(state, loc, "guerrilla", underground), loc, "guerrilla", active, "active");
const flag = (r: RallyOptionsResult, loc: string, option: "place" | "base" | "flip"): { legal: boolean; reason: string | null; uncertain: boolean } | undefined => r.spaces[loc]?.options[option];
const legal = { legal: true, reason: null, uncertain: false };
const mod = (state: GameState, id: string, params: Record<string, number>): GameState => ({ ...state, modifiers: [...state.modifiers, { id, sourceCard: "DK-004", duration: "game", params }] });

const start = turnOf("pkk");
// Şırnak: Pop 1, 1 PKK Base, 1 Underground Guerrilla.
// DEC-107: an empty pool greys an option only when the map holds no piece to take. `bare` clears a piece type from the map.
const bare = (state: GameState, piece: string, keep: readonly string[] = []): GameState => ({ ...state, spaces: Object.fromEntries(Object.entries(state.spaces).map(([id, sp]) => [id, keep.includes(id) ? sp : { ...sp, pieces: { ...sp.pieces, [piece]: {} } }])) });
const lone = guerrillas(start, "sirnak", 1);

describe("Rally options: SA timing and Resources", () => {
  it("Extort before with 0 Resources: Rally payable, flip legal (D4), base illegal, Extort counted once", () => {
    const board = setTrack(lone, "resources.pkk", 0);
    const r = query(board, rally({ sirnak: { option: "place" } }, extort(["sirnak"], "before")));
    expect(r.planWide).toEqual([]);
    expect(flag(r, "sirnak", "place")).toEqual(legal);
    expect(flag(r, "sirnak", "flip")).toEqual(legal);
    expect(flag(r, "sirnak", "base")).toMatchObject({ legal: false, reason: "Şırnak has 1 Guerrilla. Rule 3.3.1 (Rally): a new PKK Base replaces 2 Guerrillas in the same location. Choose another option or location." });
    expect(r.spaces["sirnak"]?.limit).toBe(2);
    expect(r.strip).toEqual({ now: 0, sa: { id: "pkk.extort", timing: "before", cost: 0, counted: true, rolls: false }, afterSa: 1, rallyCost: 1, left: 0 });
  });

  it("no Extort, one Underground Guerrilla: flip is illegal with the no-effect reason", () => {
    const r = query(lone, rally({ sirnak: { option: "place" } }));
    expect(flag(r, "sirnak", "flip")).toMatchObject({ legal: false, reason: expect.stringContaining("This Rally changes nothing in Şırnak.") as unknown });
  });

  it("Extort after with 0 Resources: cannotPay once, flip legal, base illegal", () => {
    const board = setTrack(lone, "resources.pkk", 0);
    const r = query(board, rally({ sirnak: { option: "place" } }, extort(["sirnak"], "after")));
    expect(r.planWide.map((v) => v.code)).toEqual(["cannotPay"]);
    expect(flag(r, "sirnak", "flip")).toEqual(legal);
    expect(flag(r, "sirnak", "base")?.legal).toBe(false);
    expect(r.strip).toMatchObject({ now: 0, afterSa: 0, rallyCost: 1, left: -1 });
  });

  it("Extort before with no Extort space counts no income", () => {
    const r = query(setTrack(lone, "resources.pkk", 0), rally({ sirnak: { option: "place" } }, extort([], "before")));
    expect(r.strip).toMatchObject({ sa: { id: "pkk.extort", counted: false }, afterSa: 0 });
  });

  it("Extort before with one invalid space: no Extort runs, flags use the board as it stands", () => {
    // Mardin has no Underground Guerrilla, so Extort fails there.
    const board = guerrillas(lone, "mardin", 0);
    const r = query(board, rally({ sirnak: { option: "flip" } }, extort(["mardin"], "before")));
    expect(r.strip).toMatchObject({ sa: { counted: false } });
    expect(flag(r, "sirnak", "flip")?.legal).toBe(false);
  });

  it("two Rally spaces with Extort income for one: Rally cost 2", () => {
    const r = query(lone, rally({ sirnak: {}, mardin: {} }, extort(["sirnak"], "before")));
    expect(r.strip.rallyCost).toBe(2);
  });

  it("Europe with the Ban marker costs 2 and has no option flags", () => {
    const r = query(setMarkers(setTrack(start, "europe", 1), "europe", "europeBan", 1), rally({ europe: {} }));
    expect(r.strip.rallyCost).toBe(2);
    expect(r.spaces["europe"]).toBeUndefined();
  });
});

describe("Rally options: rolling SA (Host Pressure)", () => {
  it("before Rally: the target box is uncertain, other spaces are exact, the result does not depend on the roll", () => {
    const command = rally({ "kdp-zone": { option: "place" }, sirnak: { option: "place" } }, pressure("kdp-zone", "before"));
    const high = query(withRoll(start, 6), command);
    const low = query(withRoll(start, 1), command);
    expect(high).toEqual(low);
    for (const option of ["place", "base", "flip"] as const) expect(flag(high, "kdp-zone", option)).toEqual({ legal: true, reason: ROLL_NOTE, uncertain: true });
    expect(high.spaces["kdp-zone"]?.extraUncertain).toBe(true);
    expect(flag(high, "sirnak", "place")).toEqual(legal);
    expect(high.strip.sa).toMatchObject({ id: "pkk.host-pressure", cost: 2, rolls: true });
  });

  it("Host Pressure that fails its own check is dropped, so flip is judged for no-effect (PR 190 review)", () => {
    // The KDP box holds no PKK piece, so Host Pressure fails its check and cannot roll.
    const empty = setPieces(setPieces(lone, "kdp-zone", "guerrilla", 0), "kdp-zone", "pkkBase", 0);
    for (const timing of ["before", "after"] as const) {
      const r = query(empty, rally({ sirnak: { option: "flip" } }, pressure("kdp-zone", timing)));
      expect(flag(r, "sirnak", "flip")).toMatchObject({ legal: false, reason: expect.stringContaining("This Rally changes nothing in Şırnak.") as unknown });
      expect(r.strip.sa).toMatchObject({ counted: false, rolls: false });
    }
  });

  it("a before SA that Resources cannot cover keeps its unpaid cost in the strip (PR 190 review)", () => {
    // 0 Resources: Host Pressure costs 2 and the Rally 1, so 3 are missing, not 1.
    const r = query(setTrack(lone, "resources.pkk", 0), rally({ sirnak: { option: "place" } }, pressure("kdp-zone", "before")));
    expect(r.strip).toEqual({ now: 0, sa: { id: "pkk.host-pressure", timing: "before", cost: 2, counted: true, rolls: true }, afterSa: -2, rallyCost: 1, left: -3 });
  });

  it("after Rally: flip with only Underground Guerrillas is not judged (legal), as at Commit", () => {
    const r = query(lone, rally({ sirnak: { option: "flip" } }, pressure("kdp-zone", "after")));
    expect(flag(r, "sirnak", "flip")).toEqual(legal);
  });
});

describe("Rally options: invalid parts are dropped from the probe (D6 as revised)", () => {
  it("an unknown option in another space: every selected space still gets flags", () => {
    const command = rally({ mardin: { option: "dig" }, sirnak: { option: "place" } });
    const r = query(lone, command);
    expect(Object.keys(r.spaces).sort()).toEqual(["mardin", "sirnak"]);
    expect(flag(r, "sirnak", "place")).toEqual(legal);
    expect(engine.validate(ruleset, lone, command).violations.map((v) => [v.location, v.code])).toContainEqual(["mardin", "rallyOption"]);
  });

  it("an unknown Extort space before Rally does not stop the query (PR 190 review)", () => {
    const r = query(lone, rally({ sirnak: { option: "place" } }, extort(["nowhere"], "before")));
    expect(flag(r, "sirnak", "place")).toEqual(legal);
    expect(r.strip.sa).toMatchObject({ id: "pkk.extort", counted: false, rolls: false });
  });

  it("an Agitation spend that fails its own check is not run in a projection (PR 190 review)", () => {
    // Şırnak holds no Coercion marker. Running this spend would loop once per marker named.
    const command = rally({ sirnak: { option: "place" } }, extort(["sirnak"], "after"), "opSa", [{ action: "agitate", space: "sirnak", params: { coercion: 5_000_000 } }]);
    const started = Date.now();
    const r = query(lone, command);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(flag(r, "sirnak", "place")).toMatchObject({ legal: false, reason: "You planned to remove 5000000 Coercion markers from Şırnak. It has no Coercion markers. Rule 3.6.2 (Agitation): Agitation removes only markers in the space. Enter 0." });
  });

  it("a location named like an inherited object key is refused, not thrown (PR 190 review)", () => {
    for (const id of ["constructor", "toString"]) {
      const command = rally({ [id]: { option: "place" }, sirnak: { option: "place" } });
      expect(engine.validate(ruleset, lone, command).violations.map((v) => [v.location, v.code])).toContainEqual([id, "rallyWhere"]);
      const r = query(lone, command);
      expect(flag(r, id, "place")?.legal).toBe(false);
      expect(flag(r, "sirnak", "place")).toEqual(legal);
    }
  });

  it("an unknown space before a restraint breach does not stop the query (PR 190 review)", () => {
    // Reciprocal Restraint: base in a domestic space breaks it, and the marker goes to the first location.
    const command = rally({ nowhere: { option: "place" }, sirnak: { option: "place" } });
    const r = query(setTrack(lone, "ceasefire", "reciprocalRestraint"), command);
    expect(flag(r, "nowhere", "place")?.legal).toBe(false);
    expect(flag(r, "sirnak", "base")).toMatchObject({ legal: false, reason: "Şırnak has 1 Guerrilla. Rule 3.3.1 (Rally): a new PKK Base replaces 2 Guerrillas in the same location. Choose another option or location." });
  });

  it("an unknown space with Agitation and an after SA does not stop the query", () => {
    const command = rally({ nowhere: { option: "place" }, sirnak: { option: "place" } }, extort(["sirnak"], "after"), "opSa", [{ action: "agitate", space: "nowhere", params: { shifts: 1 } }]);
    const r = query(lone, command);
    expect(Object.keys(r.spaces).sort()).toEqual(["nowhere", "sirnak"]);
    expect(flag(r, "nowhere", "place")?.legal).toBe(false);
  });

  it("an empty space placing makes an after Extort legal there, so flip in another space is legal", () => {
    const board = guerrillas(guerrillas(lone, "mardin", 0), "sirnak", 1);
    const r = query(board, rally({ mardin: { option: "place" }, sirnak: { option: "flip" } }, extort(["mardin", "sirnak"], "after")));
    expect(flag(r, "sirnak", "flip")).toEqual(legal);
  });

  it("an invalid option in space A is dropped, so B's flip with Extort after in B is legal", () => {
    const r = query(lone, rally({ mardin: { option: "dig" }, sirnak: { option: "flip" } }, extort(["sirnak"], "after")));
    expect(flag(r, "sirnak", "flip")).toEqual(legal);
  });
});

describe("Rally options: supply per pool (step 5a)", () => {
  it("no PKK Base Available: base is greyed with the check message; place and flip keep their own flags", () => {
    const board = bare(pool(guerrillas(start, "mardin", 2), "pkkBase", 0), "pkkBase");
    const r = query(board, rally({ mardin: { option: "place" } }));
    expect(flag(r, "mardin", "base")).toEqual({ legal: false, reason: NO_BASE, uncertain: false });
    expect(flag(r, "mardin", "place")).toEqual(legal);
    expect(flag(r, "mardin", "flip")?.legal).toBe(false);
    // The reason is the check message for the same cause.
    expect(engine.validate(ruleset, board, rally({ mardin: { option: "base" } })).violations.map((v) => v.message)).toContain(NO_BASE);
  });

  it("no Guerrilla Available, one Rally space: place is greyed with the check message", () => {
    const board = bare(pool(lone, "guerrilla", 0), "guerrilla", ["sirnak"]);
    const r = query(board, rally({ sirnak: { option: "place" } }));
    expect(flag(r, "sirnak", "place")).toEqual({ legal: false, reason: NO_GUERRILLA, uncertain: false });
    expect(engine.validate(ruleset, board, rally({ sirnak: { option: "place" } })).violations.map((v) => v.message)).toContain(NO_GUERRILLA);
  });

  it("no Guerrilla Available, base in A and place in B: place in B stays legal", () => {
    const board = pool(guerrillas(lone, "mardin", 2), "guerrilla", 0);
    const r = query(board, rally({ mardin: { option: "base" }, sirnak: { option: "place" } }));
    expect(flag(r, "sirnak", "place")).toEqual(legal);
  });

  it("no PKK Base Available, base in A and flip in B: A's base is greyed, B's flip stays legal", () => {
    const board = bare(pool(guerrillas(guerrillas(start, "mardin", 2), "sirnak", 0, 1), "pkkBase", 0), "pkkBase");
    const r = query(board, rally({ mardin: { option: "base" }, sirnak: { option: "flip" } }));
    expect(flag(r, "mardin", "base")).toMatchObject({ legal: false, reason: NO_BASE });
    expect(flag(r, "sirnak", "flip")).toEqual(legal);
  });

  it("1 PKK Base Available, base in A then B: A stays legal, B is greyed", () => {
    const board = bare(pool(guerrillas(guerrillas(start, "mardin", 2), "elazig", 2), "pkkBase", 1), "pkkBase");
    const r = query(board, rally({ mardin: { option: "base" }, elazig: { option: "base" } }));
    expect(flag(r, "mardin", "base")).toEqual(legal);
    expect(flag(r, "elazig", "base")).toMatchObject({ legal: false, reason: NO_BASE.replace("needs 1 PKK Base. Available has no PKK Bases", "needs 2 PKK Bases. Available has 1 PKK Base") });
  });

  it("no Guerrilla Available, base in A before place in B: B places the returned Guerrillas", () => {
    const board = pool(guerrillas(guerrillas(start, "mardin", 2), "elazig", 0), "guerrilla", 0);
    const r = query(board, rally({ mardin: { option: "base" }, elazig: { option: "place" } }));
    expect(flag(r, "elazig", "place")).toEqual(legal);
  });

  it("Academy extra is Guerrilla demand: flip with extra 1 is greyed when none is Available, legal with extra 0", () => {
    const board = bare(pool(guerrillas(mod(start, "academy", { extra: 2 }), "syria-bekaa", 0, 1), "guerrilla", 0), "guerrilla", ["syria-bekaa"]);
    expect(flag(query(board, rally({ "syria-bekaa": { option: "flip", extra: 1 } })), "syria-bekaa", "flip")).toEqual({ legal: false, reason: NO_GUERRILLA, uncertain: false });
    expect(flag(query(board, rally({ "syria-bekaa": { option: "flip", extra: 0 } })), "syria-bekaa", "flip")).toEqual(legal);
  });

  it("1 PKK Base Available, A (1 Guerrilla) and B (2 Guerrillas) both base: A is dropped, so B's base is legal", () => {
    const board = pool(guerrillas(guerrillas(start, "mardin", 1), "elazig", 2), "pkkBase", 1);
    const r = query(board, rally({ mardin: { option: "base" }, elazig: { option: "base" } }));
    expect(flag(r, "mardin", "base")).toMatchObject({ legal: false, reason: "Mardin has 1 Guerrilla. Rule 3.3.1 (Rally): a new PKK Base replaces 2 Guerrillas in the same location. Choose another option or location." });
    expect(flag(r, "elazig", "base")).toEqual(legal);
  });

  it("no Base and no Guerrilla Available: the Base pass drops A; place in B may take A's Guerrillas (DEC-107); B's flip stays legal", () => {
    const board = bare(bare(pool(pool(guerrillas(guerrillas(start, "mardin", 2), "elazig", 0, 1), "pkkBase", 0), "guerrilla", 0), "pkkBase"), "guerrilla", ["mardin", "elazig"]);
    const r = query(board, rally({ mardin: { option: "base" }, elazig: { option: "flip" } }));
    expect(flag(r, "mardin", "base")).toMatchObject({ legal: false, reason: NO_BASE });
    expect(flag(r, "elazig", "place")?.legal).toBe(true);
    expect(flag(r, "elazig", "flip")).toEqual(legal);
  });
});

describe("Rally options: map take (DEC-107)", () => {
  it("no PKK Base Available but one on the map: base stays open for Commit to judge", () => {
    const board = pool(guerrillas(start, "mardin", 2), "pkkBase", 0);
    const r = query(board, rally({ mardin: { option: "base" } }));
    expect(flag(r, "mardin", "base")?.legal).toBe(true);
  });
});

describe("Rally options: limit", () => {
  it("returns the place limit on the board the Rally meets", () => {
    const r = query(start, rally({ sirnak: {}, mardin: {}, "kdp-zone": {} }));
    expect([r.spaces["sirnak"]?.limit, r.spaces["mardin"]?.limit, r.spaces["kdp-zone"]?.limit]).toEqual([2, 1, 2]);
  });

  it("returns null for a command that is not a Rally", () => {
    expect(rallyOptions(ruleset, start, op("pkk", "opOnly", { op: "pkk.coerce", locations: ["sirnak"] }))).toBeNull();
  });
});
