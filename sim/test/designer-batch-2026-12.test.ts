// Designer batch for PR 226 (2026-12-19; DEC-111 to DEC-114): DK-030 and DK-032 behavior.
import { describe, expect, it } from "vitest";
import { codes, pieces, play, ruleset, setLevel, setPieces, setMarkers, setTrack, turnOf, withCard } from "./board.ts";
import type { GameState } from "../src/engine/core/types.ts";

const event = (faction: "state" | "pkk", side: "unshaded" | "shaded", answers: unknown[] = []) => ({ type: "ChooseEvent" as const, faction, side, answers });
const track = (s: GameState, id: string) => s.tracks[id];
const level = (s: GameState, id: string) => s.spaces[id]?.level;
const total = (s: GameState, id: string, piece: string) => Object.values(pieces(s, id, piece)).reduce((a, n) => a + n, 0);
const domestic = ruleset.spaces.filter((s) => s.kind === "domestic" && s.hasSupportScale).map((s) => s.id);
/** Every domestic scale space at Neutral, then `levels` applied. */
const flat = (s: GameState, levels: Record<string, number> = {}): GameState => domestic.reduce((acc, id) => setLevel(acc, id, levels[id] ?? 0), s);

describe("DK-032 Lawyer Access Decree (designer 2026-12-19)", () => {
  const start = (faction: "state" | "pkk", levels: Record<string, number>) => flat(withCard(turnOf(faction), "DK-032"), levels);

  it("U: Legitimacy +1; the State shifts one opposition space one step toward Neutral", () => {
    const s = start("state", { mardin: -2, sirnak: -1 });
    const after = play(s, event("state", "unshaded", [["mardin"]])).state;
    expect([track(after, "legitimacy"), level(after, "mardin"), level(after, "sirnak")]).toEqual([(track(s, "legitimacy") as number) + 1, -1, -1]);
    const passive = play(s, event("state", "unshaded", [["sirnak"]])).state;
    expect(level(passive, "sirnak")).toBe(0);
  });

  it("U: only an Opposition space may be picked; with none, only Legitimacy changes", () => {
    const s = start("state", { mardin: 1 });
    expect(codes(s, event("state", "unshaded", [["mardin"]]))).toEqual(["badAnswer"]);
    const none = play(s, event("state", "unshaded", [[]])).state;
    expect([track(none, "legitimacy"), level(none, "mardin")]).toEqual([(track(s, "legitimacy") as number) + 1, 1]);
  });

  it("U: a Harm marker that blocks the shift keeps the level (normal shift rules)", () => {
    const s = setMarkers(start("state", { mardin: -1 }), "mardin", "stateHarm", 1);
    expect(level(play(s, event("state", "unshaded", [["mardin"]])).state, "mardin")).toBe(-1);
  });

  it("S: Legitimacy -1; the PKK shifts one Neutral space one step toward Opposition", () => {
    const s = start("pkk", { mardin: 0, sirnak: -2 });
    const after = play(s, event("pkk", "shaded", [["mardin"]])).state;
    expect([track(after, "legitimacy"), level(after, "mardin"), level(after, "sirnak")]).toEqual([(track(s, "legitimacy") as number) - 1, -1, -2]);
    expect(codes(s, event("pkk", "shaded", [["sirnak"]]))).toEqual(["badAnswer"]);
  });
});

describe("DK-030 İkiyaka Village Killings (designer 2026-12-19)", () => {
  const start = (guards: number, available: number | null = null) => {
    let s = setMarkers(setPieces(withCard(turnOf("pkk"), "DK-030"), "hakkari", "guards", guards), "hakkari", "pkkHarm", 0);
    s = setPieces(s, "hakkari", "guerrilla", 0);
    s = setPieces(s, "hakkari", "guerrilla", 0, "active");
    if (available !== null) s = { ...s, pools: { ...s.pools, guerrilla: { available, outOfPlay: s.pools["guerrilla"]?.outOfPlay ?? 0 } } };
    return s;
  };

  it("S: 2 Village Guards leave Hakkari for Available and 2 Active Guerrillas arrive; no Harm marker", () => {
    const s = start(3, 5);
    const after = play(s, event("pkk", "shaded")).state;
    expect(pieces(after, "hakkari", "guards")).toEqual({ default: 1 });
    expect(pieces(after, "hakkari", "guerrilla")).toEqual({ underground: 0, active: 2 });
    expect(after.pools["guards"]?.available).toBe((s.pools["guards"]?.available ?? 0) + 2);
    expect(after.pools["guerrilla"]?.available).toBe(3);
    expect(after.spaces["hakkari"]?.markers["pkkHarm"]?.["default"] ?? 0).toBe(0);
    expect(card()?.shaded?.blockOnly).toBe(false);
  });

  it("S: with 1 Guard, 1 Guard is replaced by 1 Active Guerrilla; with none, nothing happens", () => {
    const one = play(start(1, 5), event("pkk", "shaded")).state;
    expect([total(one, "hakkari", "guards"), pieces(one, "hakkari", "guerrilla")]).toEqual([0, { underground: 0, active: 1 }]);
    const none = play(start(0, 5), event("pkk", "shaded")).state;
    expect([total(none, "hakkari", "guards"), total(none, "hakkari", "guerrilla")]).toEqual([0, 0]);
  });

  it("S: with fewer Available Guerrillas than needed, the map take rule fills the rest (DEC-107)", () => {
    const s0 = setPieces(start(2, 5), "sirnak", "guerrilla", 3);
    const s = { ...s0, pools: { ...s0.pools, guerrilla: { available: 0, outOfPlay: 0 } } };
    const after = play(s, event("pkk", "shaded", [["sirnak"], ["sirnak"]])).state;
    expect(pieces(after, "hakkari", "guerrilla")).toEqual({ underground: 0, active: 2 });
    expect(total(after, "sirnak", "guerrilla")).toBe(1);
  });
});

function card() {
  return ruleset.cards["DK-030"];
}
