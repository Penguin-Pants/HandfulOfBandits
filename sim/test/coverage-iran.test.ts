// Doc 56 IR-62: the coverage ledger lists the Iran probes. Each probe must fire on a real engine
// transition of its mechanic and stay silent on a Pass (pattern of coverage-c3.test.ts).
import { describe, expect, it } from "vitest";
import { MECHANICS } from "../src/cli/experiment-coverage.ts";
import type { AnyCommand, GameState } from "../src/engine/core/types.ts";
import { engine, inCampaign, op, ruleset, setPieces, setTrack, turnOf, withCard } from "./board.ts";

const event = (faction: string, side: string, answers: unknown[] = []): AnyCommand => ({ type: "ChooseEvent", faction, side, answers });
const board = (faction: "state" | "pkk", card: string, campaign: string, posture: string): GameState =>
  setTrack(inCampaign(ruleset, withCard(turnOf(faction), card), campaign), "posture.iran", posture);
const sweep = (space: string): Record<string, unknown> => ({ locations: [space], perLocation: { [space]: { moves: [] } } });
const tolerant = setTrack(turnOf("pkk"), "posture.iran", "tolerant");

const CASES: readonly (readonly [string, GameState, AnyCommand])[] = [
  ["H-iran-march", tolerant, op("pkk", "limitedOp", { op: "pkk.march", locations: ["iran"], perLocation: { iran: { moves: [{ from: "hakkari", count: 1 }] } } })],
  ["H-iran-rally", tolerant, op("pkk", "limitedOp", { op: "pkk.rally", locations: ["iran"], perLocation: { iran: { option: "place" } } })],
  ["S-iran-DK-110-unshaded", setPieces(board("state", "DK-110", "C1", "restricted"), "iran", "guerrilla", 2), event("state", "unshaded")],
  ["S-iran-DK-110-shaded", board("pkk", "DK-110", "C1", "hostile"), event("pkk", "shaded", [0, ["hakkari"], 2])],
  ["S-iran-DK-111-unshaded", board("state", "DK-111", "C2", "tolerant"), event("state", "unshaded", ["Van hinterland", sweep("van-rural")])],
  ["S-iran-DK-111-shaded", setPieces(board("pkk", "DK-111", "C2", "tolerant"), "iran", "guerrilla", 2), event("pkk", "shaded", [["hakkari"], 2])],
  ["S-iran-DK-112-unshaded", setPieces(setPieces(board("state", "DK-112", "C4", "tolerant"), "iran", "guerrilla", 2), "iran", "pkkBase", 1), event("state", "unshaded")],
  ["S-iran-DK-112-shaded", board("pkk", "DK-112", "C4", "restricted"), event("pkk", "shaded")],
  ["S-iran-DK-113-unshaded", board("state", "DK-113", "C1", "restricted"), event("state", "unshaded")],
  ["S-iran-DK-113-shaded", board("pkk", "DK-113", "C1", "restricted"), event("pkk", "shaded")],
  ["S-iran-DK-115-unshaded", board("state", "DK-115", "C5", "tolerant"), event("state", "unshaded", [sweep("hakkari")])],
  ["S-iran-DK-115-shaded", setPieces(setPieces(board("pkk", "DK-115", "C5", "hostile"), "iran", "guerrilla", 2, "active"), "iran", "guerrilla", 2, "underground"), event("pkk", "shaded", [["hakkari"], 3])],
  ["S-iran-DK-116-unshaded", setPieces(setPieces(setPieces(board("state", "DK-116", "C5", "restricted"), "iran", "guerrilla", 2, "active"), "iran", "guerrilla", 1, "underground"), "iran", "pkkBase", 1), event("state", "unshaded", [2])],
  ["S-iran-DK-116-shaded", board("pkk", "DK-116", "C5", "restricted"), event("pkk", "shaded")],
];

describe("coverage ledger: Iran probes (doc 56 IR-62)", () => {
  it("lists one probe per Iran card side, March into Iran, Rally in Iran and the Iran postures", () => {
    const ids = MECHANICS.map((m) => m.id);
    for (const [id] of CASES) expect(ids).toContain(id);
    // DEC-103: the Iran track has no Host or Aligned step.
    expect(ids.filter((id) => id.startsWith("H-iran-") && !["H-iran-march", "H-iran-rally"].includes(id))).toEqual(["H-iran-tolerant", "H-iran-restricted", "H-iran-hostile"]);
    expect(MECHANICS.find((m) => m.id === "S-always")?.label).toContain("DK-111");
  });

  it.each(CASES)("%s fires on the mechanic", (id, before, command) => {
    const mechanic = MECHANICS.find((m) => m.id === id);
    const result = engine.apply(ruleset, before, command);
    expect(result.ok ? [] : result.validation.violations.map((v) => v.code)).toEqual([]);
    if (!result.ok) return;
    expect(mechanic?.probe({ entries: result.transition.logEntries, command, before })).toBe(true);
    expect(mechanic?.notApplicable).toBeNull();
    expect(mechanic?.fixtures.length).toBeGreaterThan(0);
  });

  it.each(CASES.map(([id]) => id))("%s stays silent on a Pass", (id) => {
    const before = turnOf("pkk");
    const command = { type: "Pass", faction: "pkk" };
    const result = engine.apply(ruleset, before, command);
    expect(result.ok && MECHANICS.find((m) => m.id === id)?.probe({ entries: result.transition.logEntries, command, before })).toBe(false);
  });

  it("a card side probe stays silent on the other side and on another card", () => {
    const before = board("pkk", "DK-113", "C1", "restricted");
    const command = event("pkk", "shaded");
    const result = engine.apply(ruleset, before, command);
    if (!result.ok) throw new Error("DK-113 shaded is legal");
    const seen = { entries: result.transition.logEntries, command, before };
    expect(MECHANICS.find((m) => m.id === "S-iran-DK-113-unshaded")?.probe(seen)).toBe(false);
    expect(MECHANICS.find((m) => m.id === "S-iran-DK-112-shaded")?.probe(seen)).toBe(false);
  });

  it("restricted entry counts a March into Iran at Restricted", () => {
    const before = turnOf("pkk");
    const command = op("pkk", "limitedOp", { op: "pkk.march", locations: ["iran"], perLocation: { iran: { moves: [{ from: "hakkari", count: 1 }] } } });
    const result = engine.apply(ruleset, before, command);
    expect(result.ok ? [] : result.validation.violations.map((v) => v.code)).toEqual([]);
    if (!result.ok) return;
    expect(MECHANICS.find((m) => m.id === "H-restricted-entry")?.probe({ entries: result.transition.logEntries, command, before })).toBe(true);
  });
});
