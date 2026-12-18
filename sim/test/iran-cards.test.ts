import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { runEffects } from "../src/engine/coin/events.ts";
import { startState } from "../src/engine/coin/setup.ts";
import { createExec } from "../src/engine/core/exec.ts";
import type { AnyCommand, CardEffect, GameState } from "../src/engine/core/types.ts";
import { codes, inCampaign, pieces, play, ruleset, setPieces, setTrack, turnOf, withCard } from "./board.ts";
import { kurdish } from "./kurdish-package.ts";

// Doc 56 s2.3 (IR-30 to IR-35, IR-40): the six Iran cards and the DK-100 shaded change, one board
// check per side. Iran posture steps: tolerant, restricted, hostile (DEC-103). Limits: 1 PKK Base,
// 4 Guerrillas (DEC-105). Setup board: Hakkari 2 Underground Guerrillas, Van hinterland 1, Iran empty.
const event = (faction: string, side: string, answers: unknown[] = []): AnyCommand => ({ type: "ChooseEvent", faction, side, answers });
const board = (faction: "state" | "pkk", card: string, campaign: string, posture: string): GameState =>
  setTrack(inCampaign(ruleset, withCard(turnOf(faction), card), campaign), "posture.iran", posture);
const units = (s: GameState, space: string, piece: string): number => Object.values(pieces(s, space, piece)).reduce((a, n) => a + n, 0);
const face = (s: GameState, space: string, f: string): number => pieces(s, space, "guerrilla")[f] ?? 0;
const posture = (s: GameState): unknown => s.tracks["posture.iran"];
const track = (s: GameState, id: string): number => Number(s.tracks[id]);
const sweep = (space: string): Record<string, unknown> => ({ locations: [space], perLocation: { [space]: { moves: [] } } });
const NEW_CARDS = ["DK-110", "DK-111", "DK-112", "DK-113", "DK-115", "DK-116"];

describe("Tehran Refuses Hot Pursuit (DK-110)", () => {
  it("U at Restricted: Iran becomes Hostile and all Guerrillas in Iran Activate (IR-17)", () => {
    const { state } = play(setPieces(board("state", "DK-110", "C1", "restricted"), "iran", "guerrilla", 2), event("state", "unshaded"));
    expect(posture(state)).toBe("hostile");
    expect(pieces(state, "iran", "guerrilla")).toEqual({ underground: 0, active: 2 });
  });

  it("U at Tolerant: Iran becomes Restricted and the Guerrillas in Iran still Activate", () => {
    const { state } = play(setPieces(board("state", "DK-110", "C1", "tolerant"), "iran", "guerrilla", 2), event("state", "unshaded"));
    expect(posture(state)).toBe("restricted");
    expect(pieces(state, "iran", "guerrilla")).toEqual({ underground: 0, active: 2 });
  });

  it("S at Hostile: moves up to 2 Guerrillas from Hakkari to Iran, Underground, ignoring entry (IR-32, IR-35)", () => {
    const { state } = play(board("pkk", "DK-110", "C1", "hostile"), event("pkk", "shaded", ["Hakkari", 2]));
    expect(pieces(state, "iran", "guerrilla")).toEqual({ underground: 2, active: 0 });
    expect(units(state, "hakkari", "guerrilla")).toBe(0);
    expect(posture(state)).toBe("hostile");
  });

  it("S from Van hinterland at Restricted, and only up to the limit of 4 with 3 already in Iran (IR-32)", () => {
    const van = play(board("pkk", "DK-110", "C1", "restricted"), event("pkk", "shaded", ["Van hinterland", 1])).state;
    expect([face(van, "iran", "underground"), units(van, "van-rural", "guerrilla")]).toEqual([1, 0]);
    const full = play(setPieces(board("pkk", "DK-110", "C1", "restricted"), "iran", "guerrilla", 3), event("pkk", "shaded", ["Hakkari", 2])).state;
    expect([units(full, "iran", "guerrilla"), units(full, "hakkari", "guerrilla")]).toEqual([4, 1]);
  });
});

describe("Camps on the Iranian Border (DK-111)", () => {
  const reveal = (p: string): GameState => {
    const base = setTrack(turnOf("pkk"), "posture.iran", p);
    return play({ ...base, turn: { ...base.turn, phase: "setup" }, deck: { ...base.deck, currentCard: null, piles: [["DK-111", "DK-016"]] } }, { type: "Advance" }).state;
  };

  it("is mandatory in C2 and its Always line sets Iran to Tolerant from any posture on reveal (DEC-104, IR-35)", () => {
    expect(ruleset.cards["DK-111"]).toMatchObject({ campaign: "C2", mandatory: true });
    for (const p of ["restricted", "hostile", "tolerant"]) expect(posture(reveal(p)), p).toBe("tolerant");
  });

  it("is in the top 8 of the C2 pile in 100 seeded decks (IR-31)", () => {
    for (let seed = 1; seed <= 100; seed++) expect(startState(ruleset, "full-campaign", seed).deck.piles[1]?.slice(0, 8), String(seed)).toContain("DK-111");
  });

  it("U: places 2 Troops in Van hinterland, then a free Sweep there", () => {
    const before = board("state", "DK-111", "C2", "tolerant");
    const { state } = play(before, event("state", "unshaded", ["Van hinterland", sweep("van-rural")]));
    expect(units(state, "van-rural", "troops")).toBe(units(before, "van-rural", "troops") + 2);
    expect(face(state, "van-rural", "active")).toBe(1);
  });

  it("U: the free Sweep may only use the chosen space; it may be declined", () => {
    const before = board("state", "DK-111", "C2", "tolerant");
    expect(codes(before, event("state", "unshaded", ["Ağrı-Iğdır", sweep("van-rural")]))).toEqual(["eventConstraint"]);
    const { state } = play(before, event("state", "unshaded", ["Ağrı-Iğdır", null]));
    expect(units(state, "agri-igdir", "troops")).toBe(units(before, "agri-igdir", "troops") + 2);
  });

  it("S: places 1 PKK Base and 1 Guerrilla in Iran, then moves up to 2 Guerrillas out, Underground", () => {
    const { state } = play(setPieces(board("pkk", "DK-111", "C2", "tolerant"), "iran", "guerrilla", 2), event("pkk", "shaded", ["Hakkari", 2]));
    expect([units(state, "iran", "pkkBase"), units(state, "iran", "guerrilla")]).toEqual([1, 1]);
    expect(face(state, "hakkari", "underground")).toBe(4);
  });

  it("S places into Iran at Hostile, but never above 1 Base and 4 Guerrillas (IR-32)", () => {
    const hostile = play(board("pkk", "DK-111", "C2", "hostile"), event("pkk", "shaded", ["Hakkari", 0])).state;
    expect([units(hostile, "iran", "pkkBase"), units(hostile, "iran", "guerrilla")]).toEqual([1, 1]);
    const full = setPieces(setPieces(board("pkk", "DK-111", "C2", "restricted"), "iran", "pkkBase", 1), "iran", "guerrilla", 4);
    const after = play(full, event("pkk", "shaded", ["Van hinterland", 0])).state;
    expect([units(after, "iran", "pkkBase"), units(after, "iran", "guerrilla")]).toEqual([1, 4]);
  });
});

describe("Tehran Pledges to Curb the PKK (DK-112)", () => {
  it("U: Iran one step toward Hostile and 1 Guerrilla removed from Iran (IR-33)", () => {
    const { state } = play(setPieces(setPieces(board("state", "DK-112", "C4", "tolerant"), "iran", "guerrilla", 2), "iran", "pkkBase", 1), event("state", "unshaded"));
    expect([posture(state), units(state, "iran", "guerrilla"), units(state, "iran", "pkkBase")]).toEqual(["restricted", 1, 1]);
  });

  it("S at Restricted: Iran becomes Tolerant, no Resources", () => {
    const before = board("pkk", "DK-112", "C4", "restricted");
    const { state } = play(before, event("pkk", "shaded"));
    expect([posture(state), track(state, "resources.pkk")]).toEqual(["tolerant", track(before, "resources.pkk")]);
  });

  it("S at Tolerant or Hostile: PKK Resources +2, no posture change (IR-35)", () => {
    for (const p of ["tolerant", "hostile"]) {
      const before = board("pkk", "DK-112", "C4", p);
      const { state } = play(before, event("pkk", "shaded"));
      expect([posture(state), track(state, "resources.pkk")], p).toEqual([p, track(before, "resources.pkk") + 2]);
    }
  });
});

describe("War Trade with Iran (DK-113)", () => {
  it("U: State Resources +3 and Iran one step toward Hostile", () => {
    const before = board("state", "DK-113", "C1", "restricted");
    const { state } = play(before, event("state", "unshaded"));
    expect([track(state, "resources.state"), posture(state)]).toEqual([track(before, "resources.state") + 3, "hostile"]);
  });

  it("S: State Resources -2 and Iran one step toward Tolerant", () => {
    const before = board("pkk", "DK-113", "C1", "restricted");
    const { state } = play(before, event("pkk", "shaded"));
    expect([track(state, "resources.state"), posture(state)]).toEqual([track(before, "resources.state") - 2, "tolerant"]);
  });
});

describe("Joint Border Operation Agreed (DK-115)", () => {
  it("U: Iran one step toward Hostile, then a free Sweep in one of Hakkari, Van hinterland or Ağrı-Iğdır", () => {
    const before = board("state", "DK-115", "C5", "tolerant");
    const { state } = play(before, event("state", "unshaded", [sweep("hakkari")]));
    expect(posture(state)).toBe("restricted");
    expect(face(state, "hakkari", "active")).toBeGreaterThan(0);
    expect(codes(before, event("state", "unshaded", [sweep("sirnak")]))).toEqual(["eventConstraint"]);
    expect(codes(before, event("state", "unshaded", [{ locations: ["hakkari", "van-rural"], perLocation: { hakkari: { moves: [] }, "van-rural": { moves: [] } } }]))).toEqual(["eventConstraint"]);
  });

  it("S: flips all Guerrillas in Iran Underground, moves up to 3 to one linked space, State Resources -1", () => {
    const before = setPieces(setPieces(board("pkk", "DK-115", "C5", "hostile"), "iran", "guerrilla", 2, "active"), "iran", "guerrilla", 2, "underground");
    const { state } = play(before, event("pkk", "shaded", ["Hakkari", 3]));
    expect(pieces(state, "iran", "guerrilla")).toEqual({ underground: 1, active: 0 });
    expect(face(state, "hakkari", "underground")).toBe(face(before, "hakkari", "underground") + 3);
    expect(track(state, "resources.state")).toBe(track(before, "resources.state") - 1);
  });
});

describe("Border Incident at Piranshahr (DK-116)", () => {
  const iran = (active: number, underground: number): GameState =>
    setPieces(setPieces(setPieces(board("state", "DK-116", "C5", "restricted"), "iran", "guerrilla", active, "active"), "iran", "guerrilla", underground, "underground"), "iran", "pkkBase", 1);

  it("U: removes up to 2 Guerrillas from Iran, Active first; the Base stays (IR-33)", () => {
    const two = play(iran(2, 1), event("state", "unshaded", [2])).state;
    expect([face(two, "iran", "active"), face(two, "iran", "underground"), units(two, "iran", "pkkBase")]).toEqual([0, 1, 1]);
    const one = play(iran(1, 2), event("state", "unshaded", [1, 1])).state;
    expect([face(one, "iran", "active"), face(one, "iran", "underground"), units(one, "iran", "pkkBase")]).toEqual([0, 1, 1]);
    const none = play(iran(0, 3), event("state", "unshaded", [2])).state;
    expect([face(none, "iran", "active"), face(none, "iran", "underground"), units(none, "iran", "pkkBase")]).toEqual([0, 1, 1]);
  });

  it("U: an Underground Guerrilla goes only after the Active one", () => {
    const kept = play(iran(1, 2), event("state", "unshaded", [0])).state;
    expect([face(kept, "iran", "active"), face(kept, "iran", "underground")]).toEqual([1, 2]);
  });

  it("S: Legitimacy -1 and Iran one step toward Tolerant; at Tolerant only Legitimacy -1", () => {
    const before = board("pkk", "DK-116", "C5", "restricted");
    const { state } = play(before, event("pkk", "shaded"));
    expect([track(state, "legitimacy"), posture(state)]).toEqual([track(before, "legitimacy") - 1, "tolerant"]);
    const end = play(board("pkk", "DK-116", "C5", "tolerant"), event("pkk", "shaded")).state;
    expect([track(end, "legitimacy"), posture(end)]).toEqual([track(before, "legitimacy") - 1, "tolerant"]);
  });
});

describe("Neighbors Condemn the Raid (DK-100 shaded, IR-34)", () => {
  it("at Restricted: Iran one step toward Tolerant, PKK Resources +1, Syria and Europe unchanged", () => {
    const before = board("pkk", "DK-100", "C1", "restricted");
    const { state } = play(before, event("pkk", "shaded"));
    expect([posture(state), track(state, "europe"), track(state, "resources.pkk")]).toEqual(["tolerant", track(before, "europe"), track(before, "resources.pkk") + 1]);
    expect(state.tracks["posture.syria"]).toBe(before.tracks["posture.syria"]);
  });

  it("at Tolerant: Europe +1 instead, Syria unchanged", () => {
    const before = setTrack(board("pkk", "DK-100", "C1", "tolerant"), "posture.syria", "restricted");
    const { state } = play(before, event("pkk", "shaded"));
    expect([posture(state), track(state, "europe"), state.tracks["posture.syria"]]).toEqual(["tolerant", track(before, "europe") + 1, "restricted"]);
  });
});

describe("Iran card data (IR-30, IR-33, IR-40) and Event stacking (IR-16)", () => {
  const all = (effects: readonly CardEffect[]): CardEffect[] =>
    effects.flatMap((e) => [e, ...("effects" in e ? all(e.effects) : []), ...("then" in e ? all([...e.then, ...e.else]) : []), ...("options" in e ? all(e.options.flatMap((o) => o.effects)) : [])]);
  const sides = Object.values(ruleset.cards).flatMap((c) => [...c.always, ...(c.unshaded?.effects ?? []), ...(c.shaded?.effects ?? [])]);

  it("each new card is encoded, deck eligible and cites references that resolve (IR-30, IR-40)", () => {
    const refs = parse(readFileSync(join(process.cwd(), "..", "docs", "audit", "event-deck-audit", "references.yaml"), "utf8")) as { id: string; check: string }[];
    const known = new Map(refs.map((r) => [r.id, r.check]));
    const raw = new Map(Object.values(kurdish.data.cards).flat().map((c) => [c.id, c]));
    for (const id of NEW_CARDS) {
      const card = raw.get(id);
      expect(card, id).toMatchObject({ deckEligible: true, encoding: { status: "encoded", reviewedAgainstText: true } });
      expect(card?.sources?.length, id).toBeGreaterThan(0);
      for (const source of card?.sources ?? []) expect(known.get(source), `${id} ${source}`).toBe("web-checked");
    }
  });

  it("no effect removes a PKK Base from Iran; only DK-112 and DK-116 remove Guerrillas there (IR-33)", () => {
    const removals = Object.values(ruleset.cards).flatMap((c) => all([...c.always, ...(c.unshaded?.effects ?? []), ...(c.shaded?.effects ?? [])]).filter((e) => e.type === "removePieces" && e.space === "iran").map((e) => `${c.id} ${e.type === "removePieces" ? e.piece : ""}`));
    expect([...new Set(removals)].sort()).toEqual(["DK-112 guerrilla", "DK-116 guerrilla"]);
  });

  it("Events bring only PKK Guerrillas and Bases into Iran (IR-15)", () => {
    const into = all(sides).flatMap((e) => (e.type === "placePieces" && e.space === "iran") || (e.type === "movePieces" && e.to === "iran") ? [e.piece] : []);
    expect(into.length).toBeGreaterThan(0);
    expect(into.filter((piece) => piece !== "guerrilla" && piece !== "pkkBase")).toEqual([]);
  });

  it("an Event placing 3 Guerrillas into Iran with 3 there places 1 and logs the stacking skip (IR-16)", () => {
    const ctx = createExec(ruleset, setPieces(turnOf("pkk"), "iran", "guerrilla", 3));
    runEffects({ ctx, faction: "pkk", answers: [], ruleRef: "doc 56 IR-16" }, [{ type: "placePieces", piece: "guerrilla", count: 3, space: "iran", state: "underground" }]);
    expect(face(ctx.state, "iran", "underground")).toBe(4);
    expect(ctx.entries.some((e) => e.kind === "EffectSkipped" && e.data["reason"] === "stacking")).toBe(true);
  });
});
