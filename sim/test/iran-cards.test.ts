// Iran cards (doc 56 s2.3, IR-30 to IR-35; DEC-103 to DEC-106): one board check per Event side.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import type { GameState } from "../src/engine/core/types.ts";
import { engine, pieces, play, ruleset, setPieces, setTrack, turnOf, withCard } from "./board.ts";
import { kurdish } from "./kurdish-package.ts";

type Side = "unshaded" | "shaded";
const IRAN_CARDS = ["DK-110", "DK-111", "DK-112", "DK-113", "DK-115", "DK-116"];

/** Iran at `posture` with `guerrillas` Underground Guerrillas, `active` Active ones and `bases` PKK Bases. */
function iran(s: GameState, posture: string, guerrillas = 0, bases = 0, active = 0): GameState {
  return setPieces(setPieces(setPieces(setTrack(s, "posture.iran", posture), "iran", "guerrilla", guerrillas), "iran", "guerrilla", active, "active"), "iran", "pkkBase", bases);
}

/** Play `card` on `side`: the State plays unshaded, the PKK shaded. */
function event(s: GameState, card: string, side: Side, answers: unknown[] = []): GameState {
  const faction = side === "unshaded" ? "state" : "pkk";
  const result = engine.apply(ruleset, withCard(s, card), { type: "ChooseEvent", faction, side, answers });
  if (!result.ok) throw new Error(JSON.stringify(result.validation.violations));
  return result.transition.state;
}

function codes(s: GameState, card: string, side: Side, answers: unknown[]): string[] {
  const faction = side === "unshaded" ? "state" : "pkk";
  return engine.validate(ruleset, withCard(s, card), { type: "ChooseEvent", faction, side, answers }).violations.map((v) => v.code);
}

const state = turnOf("state");
const pkk = turnOf("pkk");
const posture = (s: GameState): unknown => s.tracks["posture.iran"];
const sweep = (space: string): Record<string, unknown> => ({ locations: [space], perLocation: { [space]: { moves: [] } } });

describe("Iran card data (doc 56 s2.3, IR-30, IR-31)", () => {
  it("adds the six cards to their campaigns, encoded and deck eligible; DK-111 is mandatory", () => {
    const campaigns = IRAN_CARDS.map((id) => ruleset.cards[id]?.campaign);
    expect(campaigns).toEqual(["C1", "C2", "C4", "C1", "C5", "C5"]);
    for (const id of IRAN_CARDS) {
      const card = ruleset.cards[id];
      expect(card?.deckEligible, id).toBe(true);
      expect(card?.mandatory, id).toBe(id === "DK-111");
    }
  });

  it("IR-40: each source of an Iran card resolves to an entry of the audit reference list", () => {
    const references = parse(readFileSync(join(process.cwd(), "..", "docs", "audit", "event-deck-audit", "references.yaml"), "utf8")) as { id: string; check: string }[];
    const ids = new Set(references.map((r) => r.id));
    for (const id of IRAN_CARDS) {
      const sources = Object.values(kurdish.data.cards).flat().find((c) => c.id === id)?.sources ?? [];
      expect(sources.length, id).toBeGreaterThan(0);
      for (const source of sources) expect(ids.has(source), `${id} ${source}`).toBe(true);
    }
  });

  it("IR-31: in 100 seeded full campaigns, DK-111 is in the top 8 of the C2 pile", () => {
    for (let seed = 0; seed < 100; seed++) {
      const c2 = engine.start(ruleset, "full-campaign", seed).state.deck.piles[1] ?? [];
      expect(c2.indexOf("DK-111"), String(seed)).toBeGreaterThanOrEqual(0);
      expect(c2.indexOf("DK-111"), String(seed)).toBeLessThan(8);
    }
  });
});

describe("DK-110 Tehran Refuses Hot Pursuit", () => {
  it("unshaded: Iran one step toward Hostile; all Guerrillas in Iran Activate (IR-17)", () => {
    const hostile = event(iran(state, "restricted", 2), "DK-110", "unshaded");
    expect([posture(hostile), pieces(hostile, "iran", "guerrilla")]).toEqual(["hostile", { underground: 0, active: 2 }]);
    const restricted = event(iran(state, "tolerant", 2), "DK-110", "unshaded");
    expect([posture(restricted), pieces(restricted, "iran", "guerrilla")]).toEqual(["restricted", { underground: 0, active: 2 }]);
  });

  it("shaded: up to 2 Guerrillas from Hakkari or Van hinterland to Iran, Underground, even at Hostile (IR-32, IR-35)", () => {
    const s = event(iran(pkk, "hostile"), "DK-110", "shaded", [0, ["hakkari"], 2]);
    expect([pieces(s, "iran", "guerrilla"), pieces(s, "hakkari", "guerrilla"), posture(s)]).toEqual([{ underground: 2, active: 0 }, { underground: 0, active: 0 }, "hostile"]);
    expect(codes(iran(pkk, "restricted"), "DK-110", "shaded", [0, ["sirnak"], 1])).toEqual(["badAnswer"]);
  });

  it("shaded: up to 2 Guerrillas from Iran to Hakkari or Van hinterland, Underground, even at Hostile (designer 2026-12-19)", () => {
    for (const space of ["hakkari", "van-rural"]) {
      const start = setPieces(setPieces(iran(pkk, "hostile", 1, 0, 2), space, "guerrilla", 0), space, "guerrilla", 0, "active");
      const s = event(start, "DK-110", "shaded", [1, [space], 2]);
      expect([pieces(s, "iran", "guerrilla"), pieces(s, space, "guerrilla"), posture(s)]).toEqual([{ underground: 1, active: 0 }, { underground: 2, active: 0 }, "hostile"]);
    }
    expect(codes(iran(pkk, "restricted", 2), "DK-110", "shaded", [1, ["agri-igdir"], 1])).toEqual(["badAnswer"]);
  });

  it("shaded: never above 4 Guerrillas in Iran (IR-32)", () => {
    const s = event(iran(pkk, "restricted", 3), "DK-110", "shaded", [0, ["hakkari"], 2]);
    expect([pieces(s, "iran", "guerrilla"), pieces(s, "hakkari", "guerrilla")]).toEqual([{ underground: 4, active: 0 }, { underground: 1, active: 0 }]);
  });
});

describe("DK-111 Camps on the Iranian Border (mandatory, DEC-104)", () => {
  it("Always: sets Iran to Tolerant from any posture, Hostile included (IR-35)", () => {
    for (const from of ["hostile", "restricted", "tolerant"]) {
      const s = iran(pkk, from);
      const setup = { ...s, deck: { ...s.deck, currentCard: null, piles: [["DK-111", "DK-014"]] }, turn: { ...s.turn, phase: "setup" } };
      const revealed = play(setup, { type: "Advance" }).state;
      expect([revealed.deck.currentCard, posture(revealed)], from).toEqual(["DK-111", "tolerant"]);
    }
  });

  it("unshaded: 2 Troops in Van hinterland or Ağrı-Iğdır, then a free Sweep there", () => {
    const s = event(iran(state, "tolerant"), "DK-111", "unshaded", ["Van hinterland", sweep("van-rural")]);
    expect(pieces(s, "van-rural", "troops")).toEqual({ default: 4 });
    expect(pieces(s, "van-rural", "guerrilla")).toEqual({ underground: 0, active: 1 });
    expect(codes(iran(state, "tolerant"), "DK-111", "unshaded", ["Van hinterland", sweep("hakkari")])).toEqual(["eventConstraint"]);
  });

  it("shaded: 1 PKK Base and 1 Guerrilla in Iran, then up to 2 Guerrillas out to a border space, Underground", () => {
    const s = event(iran(pkk, "tolerant", 2), "DK-111", "shaded", [["agri-igdir"], 2]);
    expect([pieces(s, "iran", "pkkBase"), pieces(s, "iran", "guerrilla"), pieces(s, "agri-igdir", "guerrilla")]).toEqual([{ default: 1 }, { underground: 1, active: 0 }, { underground: 2, active: 0 }]);
  });

  it("shaded: places at Hostile but never a second Base or a fifth Guerrilla (IR-32)", () => {
    const s = event(iran(pkk, "hostile", 4, 1), "DK-111", "shaded", [["hakkari"], 0]);
    expect([pieces(s, "iran", "pkkBase"), pieces(s, "iran", "guerrilla")]).toEqual([{ default: 1 }, { underground: 4, active: 0 }]);
    const open = event(iran(pkk, "hostile"), "DK-111", "shaded", [["hakkari"], 0]);
    expect([pieces(open, "iran", "pkkBase"), pieces(open, "iran", "guerrilla")]).toEqual([{ default: 1 }, { underground: 1, active: 0 }]);
  });
});

describe("DK-112 Tehran Pledges to Curb the PKK", () => {
  it("unshaded: Iran one step toward Hostile; remove 1 Guerrilla from Iran, never the Base (IR-33)", () => {
    const s = event(iran(state, "tolerant", 2, 1), "DK-112", "unshaded");
    expect([posture(s), pieces(s, "iran", "guerrilla"), pieces(s, "iran", "pkkBase")]).toEqual(["restricted", { underground: 1, active: 0 }, { default: 1 }]);
  });

  it("shaded: Restricted becomes Tolerant; otherwise PKK Resources +2 with no posture change (IR-35)", () => {
    const restricted = event(iran(pkk, "restricted"), "DK-112", "shaded");
    expect([posture(restricted), restricted.tracks["resources.pkk"]]).toEqual(["tolerant", 5]);
    const hostile = event(iran(pkk, "hostile"), "DK-112", "shaded");
    expect([posture(hostile), hostile.tracks["resources.pkk"]]).toEqual(["hostile", 7]);
    const tolerant = event(iran(pkk, "tolerant"), "DK-112", "shaded");
    expect([posture(tolerant), tolerant.tracks["resources.pkk"]]).toEqual(["tolerant", 7]);
  });
});

describe("DK-113 War Trade with Iran", () => {
  it("unshaded: State Resources +3; Iran one step toward Hostile", () => {
    const s = event(iran(state, "restricted", 1), "DK-113", "unshaded");
    expect([s.tracks["resources.state"], posture(s), pieces(s, "iran", "guerrilla")]).toEqual([15, "hostile", { underground: 0, active: 1 }]);
  });

  it("shaded: State Resources -2; Iran one step toward Tolerant", () => {
    const s = event(iran(pkk, "restricted"), "DK-113", "shaded");
    expect([s.tracks["resources.state"], posture(s)]).toEqual([10, "tolerant"]);
  });
});

describe("DK-115 Joint Border Operation Agreed", () => {
  it("unshaded: Iran one step toward Hostile; a free Sweep in Hakkari, Van hinterland or Ağrı-Iğdır", () => {
    const s = event(iran(state, "tolerant"), "DK-115", "unshaded", [sweep("hakkari")]);
    expect(posture(s)).toBe("restricted");
    expect(pieces(s, "hakkari", "guerrilla")["active"]).toBeGreaterThan(0);
    expect(codes(iran(state, "tolerant"), "DK-115", "unshaded", [sweep("mardin")])).toEqual(["eventConstraint"]);
  });

  it("shaded: flip all Guerrillas in Iran Underground; up to 3 to one linked space; State Resources -1", () => {
    const s = event(iran(pkk, "hostile", 1, 0, 2), "DK-115", "shaded", [["van-rural"], 3]);
    expect([pieces(s, "iran", "guerrilla"), pieces(s, "van-rural", "guerrilla"), s.tracks["resources.state"]]).toEqual([{ underground: 0, active: 0 }, { underground: 4, active: 0 }, 11]);
    expect(codes(iran(pkk, "hostile", 1, 0, 2), "DK-115", "shaded", [["sirnak"], 1])).toEqual(["badAnswer"]);
  });
});

describe("DK-116 Border Incident at Piranshahr", () => {
  it("unshaded: remove up to 2 Guerrillas from Iran, Active first, never the Base (IR-33)", () => {
    const s = event(iran(state, "restricted", 2, 1, 1), "DK-116", "unshaded");
    expect([pieces(s, "iran", "guerrilla"), pieces(s, "iran", "pkkBase")]).toEqual([{ underground: 1, active: 0 }, { default: 1 }]);
    const two = event(iran(state, "restricted", 2, 0, 3), "DK-116", "unshaded");
    expect(pieces(two, "iran", "guerrilla")).toEqual({ underground: 2, active: 1 });
  });

  it("shaded: Legitimacy -1; Iran one step toward Tolerant, which stops at Tolerant", () => {
    const s = event(iran(pkk, "restricted"), "DK-116", "shaded");
    expect([s.tracks["legitimacy"], posture(s)]).toEqual([9, "tolerant"]);
    const end = event(iran(pkk, "tolerant"), "DK-116", "shaded");
    expect([end.tracks["legitimacy"], posture(end)]).toEqual([9, "tolerant"]);
  });
});

describe("DK-100 Neighbors Condemn the Raid, shaded (IR-34)", () => {
  it("moves Iran one step toward Tolerant, or PKK Resources +2 at Tolerant (P-04); PKK Resources +1; Syria never changes", () => {
    const restricted = event(setTrack(iran(pkk, "restricted"), "posture.syria", "tolerant"), "DK-100", "shaded");
    expect([posture(restricted), restricted.tracks["europe"], restricted.tracks["resources.pkk"], restricted.tracks["posture.syria"]]).toEqual(["tolerant", 1, 6, "tolerant"]);
    const tolerant = event(iran(pkk, "tolerant"), "DK-100", "shaded");
    expect([posture(tolerant), tolerant.tracks["europe"], tolerant.tracks["resources.pkk"], tolerant.tracks["posture.syria"]]).toEqual(["tolerant", 1, 8, "host"]);
  });
});
