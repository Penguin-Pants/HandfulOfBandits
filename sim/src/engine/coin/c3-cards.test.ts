import { describe, expect, it } from "vitest";
import { codes, inCampaign, pieces, play, ruleset, setMarkers, setPieces, setTrack, turnOf, withCard } from "../../../test/board.ts";
import type { AnyCommand, GameState } from "../core/types.ts";
import { agitationCost } from "./ops/pkk/agitation.ts";
import type { ActionOptions } from "./ops/action.ts";
import { sweep } from "./ops/state/sweep.ts";

// T-EVT per side for the C3 cards (11 P3b-07; encoding docs/prototype/32, DEC-68).
// S0 board: Diyarbakır City and Western Cities have State Control and Police; Diyarbakır hinterland
// has 1 Police; Legitimacy is set to 5 so no side meets the track ends.
const event = (faction: string, side: string, answers: unknown[] = []): AnyCommand => ({ type: "ChooseEvent", faction, side, answers });
const c3 = (s: GameState): GameState => setTrack(inCampaign(ruleset, s, "C3"), "legitimacy", 5);
// Pinned so these card tests do not follow setup changes: Şanlıurfa without Guerrillas, 3 in the KDP Zone.
const pinned = (s: GameState): GameState => setPieces(setPieces(s, "sanliurfa", "guerrilla", 0), "kdp-zone", "guerrilla", 3);
const board = (faction: "state" | "pkk", card: string): GameState => c3(withCard(pinned(turnOf(faction)), card));
const track = (s: GameState, id: string): unknown => s.tracks[id];
const level = (s: GameState, id: string): number | null | undefined => s.spaces[id]?.level;
const offices = (s: GameState): string[] => ruleset.spaces.filter((x) => (s.spaces[x.id]?.markers["office"]?.["default"] ?? 0) > 0).map((x) => x.id);
const card = (id: string) => ruleset.cards[id];

describe("OHAL Powers (DK-036)", () => {
  it("U: OHAL becomes OHAL Extended Powers; any other step stays", () => {
    const ohal = setTrack(board("state", "DK-036"), "emergencyRule", "ohal");
    expect(track(play(ohal, event("state", "unshaded")).state, "emergencyRule")).toBe("ohalExtendedPowers");
    const martial = board("state", "DK-036");
    expect(track(play(martial, event("state", "unshaded")).state, "emergencyRule")).toBe("martialLaw");
  });

  it("S: Legitimacy -2, Europe unchanged (P-04)", () => {
    const { state } = play(board("pkk", "DK-036"), event("pkk", "shaded"));
    expect([track(state, "legitimacy"), track(state, "europe")]).toEqual([3, 1]);
  });
});

describe("Law 3713 (DK-039)", () => {
  it("U: Legitimacy +2 and one City with State Control and Police shifts toward Support", () => {
    const { state } = play(board("state", "DK-039"), event("state", "unshaded", [["diyarbakir-city"]]));
    expect(track(state, "legitimacy")).toBe(7);
    expect(level(state, "diyarbakir-city")).toBe(1);
  });

  it("U: a City without Police is not offered", () => {
    const noPolice = setPieces(board("state", "DK-039"), "diyarbakir-city", "police", 0);
    expect(codes(noPolice, event("state", "unshaded", [["diyarbakir-city"]]))).toEqual(["badAnswer"]);
    expect(codes(noPolice, event("state", "unshaded", [["western-cities"]]))).toEqual([]);
  });

  it("S: Legitimacy -1, Europe unchanged (P-04)", () => {
    const { state } = play(board("pkk", "DK-039"), event("pkk", "shaded"));
    expect([track(state, "legitimacy"), track(state, "europe")]).toEqual([4, 1]);
  });
});

describe("Election Brings HEP Deputies to Parliament (DK-042)", () => {
  it("follows HEP Founded in the pile", () => {
    expect(card("DK-042")?.chainAfter).toEqual(["DK-037"]);
  });

  it("U: Legitimacy +1; with Legal Space Open, line 4 places 1 Office", () => {
    const open = setTrack(board("state", "DK-042"), "legalSpace", "open");
    const { state } = play(open, event("state", "unshaded"));
    expect(track(state, "legitimacy")).toBe(6);
    expect(offices(state)).toEqual(["diyarbakir-city"]);
  });

  it("U: line 4 respects the line 3 limit, and Prosecuted places nothing", () => {
    let full = setTrack(board("state", "DK-042"), "legalSpace", "open");
    for (const id of ["diyarbakir-city", "western-cities", "mardin", "van-rural"]) full = setMarkers(full, id, "office", 1);
    expect(offices(play(full, event("state", "unshaded")).state)).toHaveLength(4);
    const prosecuted = setTrack(board("state", "DK-042"), "legalSpace", "prosecuted");
    expect(offices(play(prosecuted, event("state", "unshaded")).state)).toEqual([]);
  });

  it("U: the PKK may execute it (it removes no Office)", () => {
    expect(codes(setTrack(board("pkk", "DK-042"), "legalSpace", "open"), event("pkk", "unshaded"))).toEqual([]);
  });

  it("S: Mardin or Diyarbakır hinterland without an Office shifts toward Opposition", () => {
    const { state } = play(board("pkk", "DK-042"), event("pkk", "shaded", [["diyarbakir-rural"]]));
    expect(level(state, "diyarbakir-rural")).toBe(-1);
    const office = setMarkers(board("pkk", "DK-042"), "mardin", "office", 1);
    expect(codes(office, event("pkk", "shaded", [["mardin"]]))).toEqual(["badAnswer"]);
  });
});

describe("Prosecutor Files to Close HEP (DK-051)", () => {
  it("follows HEP Founded in the pile", () => {
    expect(card("DK-051")?.chainAfter).toEqual(["DK-037"]);
  });

  it("U: places the Closure Case marker and sets Legal Space to Prosecuted", () => {
    const { state } = play(setTrack(board("state", "DK-051"), "legalSpace", "open"), event("state", "unshaded"));
    expect(state.flags["closureCase"]).toBe(true);
    expect(track(state, "legalSpace")).toBe("prosecuted");
  });

  it("U: with a case already filed, nothing happens (DEC-68)", () => {
    const filed = setTrack({ ...board("state", "DK-051"), flags: { ...turnOf("state").flags, closureCase: true } }, "legalSpace", "prosecuted");
    const { state } = play(filed, event("state", "unshaded"));
    expect([state.flags["closureCase"], track(state, "legalSpace")]).toEqual([true, "prosecuted"]);
  });

  it("U: while Legal Space is Banned, nothing happens (DEC-72)", () => {
    const { state } = play(setTrack(board("state", "DK-051"), "legalSpace", "banned"), event("state", "unshaded"));
    expect([state.flags["closureCase"] === true, track(state, "legalSpace")]).toEqual([false, "banned"]);
  });

  it("U: the PKK may not execute the side (05 s5 item 1)", () => {
    expect(codes(board("pkk", "DK-051"), event("pkk", "unshaded"))).toEqual(["sideRestricted"]);
  });

  it("S: PKK Resources +2, Europe unchanged (P-04, designer 2026-12-19)", () => {
    const start = board("pkk", "DK-051");
    const after = play(start, event("pkk", "shaded")).state;
    expect(track(after, "europe")).toBe(1);
    expect((track(after, "resources.pkk") as number) - (track(start, "resources.pkk") as number)).toBe(2);
  });
});

describe("Attack on Boğazköy Gendarme Station (DK-052)", () => {
  it("U: places 2 Police and 1 Troop in Diyarbakır hinterland", () => {
    const { state } = play(board("state", "DK-052"), event("state", "unshaded"));
    expect([pieces(state, "diyarbakir-rural", "police"), pieces(state, "diyarbakir-rural", "troops")]).toEqual([{ default: 3 }, { default: 1 }]);
  });

  it("S: free Attack with Ambush in Diyarbakır hinterland or an adjacent space only", () => {
    const attack = (loc: string) => event("pkk", "shaded", [{ locations: [loc], perLocation: {}, sa: { locations: [loc], perLocation: {} } }]);
    const ready = setPieces(setPieces(board("pkk", "DK-052"), "mardin", "guerrilla", 2), "hakkari", "guerrilla", 2);
    const { state } = play(ready, attack("mardin"));
    expect(pieces(state, "mardin", "troops")).toEqual({ default: 0 });
    expect(codes(ready, attack("hakkari"))).toEqual(["eventConstraint"]);
  });
});

describe("C3 Propaganda (DK-055)", () => {
  it("is the C3 Propaganda card", () => {
    expect([card("DK-055")?.type, card("DK-055")?.campaign]).toEqual(["propaganda", "C3"]);
  });
});

const marker = (s: GameState, id: string, m: string): number => Object.values(s.spaces[id]?.markers[m] ?? {}).reduce((a, n) => a + n, 0);
const harmCard = (id: string, faction: "state" | "pkk", side: string) => play(board(faction, id), event(faction, side)).state;

describe("Newroz Killings (DK-043)", () => {
  it("U is block only: 2 State Harm markers and nothing else", () => {
    expect(card("DK-043")?.unshaded?.blockOnly).toBe(true);
    const state = harmCard("DK-043", "state", "unshaded");
    expect([marker(state, "mardin", "stateHarm"), marker(state, "sirnak", "stateHarm")]).toEqual([1, 1]);
    expect([track(state, "legitimacy"), track(state, "europe"), level(state, "mardin")]).toEqual([5, 1, 0]);
  });

  it("S: the markers, Legitimacy -1, Europe unchanged (P-04), Mardin toward Opposition", () => {
    const state = harmCard("DK-043", "pkk", "shaded");
    expect([marker(state, "mardin", "stateHarm"), marker(state, "sirnak", "stateHarm")]).toEqual([1, 1]);
    expect([track(state, "legitimacy"), track(state, "europe"), level(state, "mardin")]).toEqual([4, 1, -1]);
  });
});

describe("Şırnak Town Battle (DK-045)", () => {
  it("U is block only: State Harm in Şırnak, Reception in Diyarbakır City", () => {
    expect(card("DK-045")?.unshaded?.blockOnly).toBe(true);
    const state = harmCard("DK-045", "state", "unshaded");
    expect([marker(state, "sirnak", "stateHarm"), marker(state, "diyarbakir-city", "reception")]).toEqual([1, 1]);
    expect([track(state, "legitimacy"), level(state, "diyarbakir-city")]).toEqual([5, 0]);
  });

  it("S: the markers, Legitimacy -1, Diyarbakır City toward Opposition", () => {
    const state = harmCard("DK-045", "pkk", "shaded");
    expect([marker(state, "sirnak", "stateHarm"), marker(state, "diyarbakir-city", "reception")]).toEqual([1, 1]);
    expect([track(state, "legitimacy"), track(state, "europe"), level(state, "diyarbakir-city")]).toEqual([4, 1, -1]);
  });
});

describe("Houses Burned at Kelekçi (DK-048)", () => {
  it("U is block only: State Harm in Diyarbakır hinterland", () => {
    expect(card("DK-048")?.unshaded?.blockOnly).toBe(true);
    const state = harmCard("DK-048", "state", "unshaded");
    expect([marker(state, "diyarbakir-rural", "stateHarm"), track(state, "legitimacy"), track(state, "europe")]).toEqual([1, 5, 1]);
  });

  it("S: State Harm, Legitimacy -1, Europe unchanged (P-04)", () => {
    const state = harmCard("DK-048", "pkk", "shaded");
    expect([marker(state, "diyarbakir-rural", "stateHarm"), track(state, "legitimacy"), track(state, "europe")]).toEqual([1, 4, 1]);
  });
});

describe("Journalists and Press Staff Killed (DK-049)", () => {
  it("U is block only: Disputed Harm in Diyarbakır City", () => {
    expect(card("DK-049")?.unshaded?.blockOnly).toBe(true);
    const state = harmCard("DK-049", "state", "unshaded");
    expect([marker(state, "diyarbakir-city", "disputedHarm"), track(state, "europe")]).toEqual([1, 1]);
  });

  it("S: Disputed Harm, one Covert marker revealed at random, Europe unchanged (P-04)", () => {
    const covert = setMarkers(setMarkers(board("pkk", "DK-049"), "hakkari", "covert", 1), "sirnak", "covert", 1);
    const { state, entries } = play(covert, event("pkk", "shaded"));
    expect(marker(state, "diyarbakir-city", "disputedHarm")).toBe(1);
    expect(marker(state, "hakkari", "covert") + marker(state, "sirnak", "covert")).toBe(1);
    expect(marker(state, "hakkari", "stateHarm") + marker(state, "sirnak", "stateHarm")).toBe(1);
    expect([track(state, "legitimacy"), track(state, "europe")]).toEqual([3, 1]);
    expect(entries.filter((e) => e.kind === "DieRolled")).toHaveLength(1);
  });

  it("S: with no Covert marker on the map, no reveal", () => {
    const state = harmCard("DK-049", "pkk", "shaded");
    expect([track(state, "legitimacy"), track(state, "europe")]).toEqual([5, 1]);
  });
});

describe("Unattributed Killings in the Southeast (DK-053)", () => {
  // Designer 2026-12-19 (DEC-114): the highest-Pop eligible space is found first (an Office or a Guerrilla).
  // The executing faction then chooses an Office or a Guerrilla there when it has both. No Office-first priority.
  const clean = (side: "state" | "pkk") => ["sirnak", "mardin", "diyarbakir-city", "diyarbakir-rural"].reduce((s, id) => setMarkers(setPieces(s, id, "guerrilla", 0), id, "office", 0), board(side, "DK-053"));

  it("removes an Office from the highest-Pop space, ties in the 07 s10.1 order, with no question", () => {
    const tied = setMarkers(setMarkers(clean("state"), "sirnak", "office", 1), "diyarbakir-city", "office", 1);
    const state = play(tied, event("state", "unshaded")).state;
    expect([marker(state, "diyarbakir-city", "office"), marker(state, "sirnak", "office")]).toEqual([0, 1]);
    expect(marker(state, "diyarbakir-city", "disputedHarm")).toBe(1);
    const higher = setMarkers(tied, "mardin", "office", 1);
    expect(marker(play(higher, event("state", "unshaded")).state, "mardin", "office")).toBe(0);
  });

  it("removes an Underground Guerrilla first when the highest-Pop space has a Guerrilla and no Office", () => {
    const mixed = setPieces(setPieces(clean("state"), "mardin", "guerrilla", 1), "mardin", "guerrilla", 1, "active");
    const state = play(mixed, event("state", "unshaded")).state;
    expect(pieces(state, "mardin", "guerrilla")).toEqual({ underground: 0, active: 1 });
    expect(marker(state, "mardin", "disputedHarm")).toBe(1);
  });

  it("an Office in a lower-Pop space does not outrank a Guerrilla in the highest-Pop space (no Office-first priority)", () => {
    const s = setMarkers(setPieces(clean("state"), "mardin", "guerrilla", 1), "sirnak", "office", 1);
    const state = play(s, event("state", "unshaded")).state;
    expect([pieces(state, "mardin", "guerrilla")["underground"], marker(state, "sirnak", "office"), marker(state, "mardin", "disputedHarm")]).toEqual([0, 1, 1]);
  });

  it("with an Office and a Guerrilla in the chosen space, the executing faction chooses which one goes", () => {
    const both = setMarkers(setPieces(clean("state"), "mardin", "guerrilla", 2), "mardin", "office", 1);
    const office = play(both, event("state", "unshaded", ["Office"])).state;
    expect([marker(office, "mardin", "office"), pieces(office, "mardin", "guerrilla")["underground"]]).toEqual([0, 2]);
    const guerrilla = play(both, event("state", "unshaded", ["Guerrilla"])).state;
    expect([marker(guerrilla, "mardin", "office"), pieces(guerrilla, "mardin", "guerrilla")["underground"], marker(guerrilla, "mardin", "disputedHarm")]).toEqual([1, 1, 1]);
    expect(codes(both, event("state", "unshaded"))).toEqual(["needsAnswer"]);
    expect(codes(both, event("state", "unshaded", ["Sheriff"]))).toEqual(["badAnswer"]);
  });

  it("S: the same choice, then Legitimacy -2 (the PKK executes and answers)", () => {
    const both = setMarkers(setPieces(clean("pkk"), "mardin", "guerrilla", 2), "mardin", "office", 1);
    const state = play(both, event("pkk", "shaded", ["Guerrilla"])).state;
    expect([marker(state, "mardin", "office"), pieces(state, "mardin", "guerrilla")["underground"]]).toEqual([1, 1]);
    expect(track(state, "legitimacy")).toBe((track(both, "legitimacy") as number) - 2);
  });

  it("with no target, no marker; S still gives Legitimacy -2 and no Europe (DEC-68, P-04)", () => {
    const empty = setPieces(setPieces(board("pkk", "DK-053"), "mardin", "guerrilla", 0), "sirnak", "guerrilla", 0);
    const state = play(empty, event("pkk", "shaded")).state;
    expect(ruleset.spaces.map((x) => marker(state, x.id, "disputedHarm")).reduce((a, n) => a + n, 0)).toBe(0);
    expect(track(state, "europe")).toBe(1);
    expect(track(state, "legitimacy")).toBe((track(empty, "legitimacy") as number) - 2);
  });

  it("both factions may execute both sides (05 s5 item 1 exception, DEC-68)", () => {
    for (const side of ["unshaded", "shaded"]) {
      expect(codes(board("pkk", "DK-053"), event("pkk", side))).toEqual([]);
      expect(codes(board("state", "DK-053"), event("state", side))).toEqual([]);
    }
  });
});

const free = (s: GameState): GameState => ({ ...s, flags: { ...s.flags, northernIraqVacuum: true } });
const lift = (n: number) => ({ locations: ["kdp-zone"], perLocation: {}, sa: { locations: ["kdp-zone"], perLocation: { "kdp-zone": { moves: [{ from: "hakkari", count: n }] } } } });
const zoneAssault = (moves: unknown[] = []) => ({ locations: ["kdp-zone"], perLocation: {}, sa: { locations: ["kdp-zone"], perLocation: { "kdp-zone": { moves } } } });
const guerrillas = (s: GameState, id: string): number => Object.values(pieces(s, id, "guerrilla")).reduce((a, n) => a + n, 0);

describe("KHK 430 (DK-038)", () => {
  const sweepCost = (s: GameState): number => sweep.cost(ruleset, s, { locations: ["sirnak"], perLocation: {} }, { free: false } as ActionOptions);
  it("U: State Momentum, Sweep costs 1 per space at Martial Law; then a free Garrison", () => {
    const before = board("state", "DK-038");
    const { state } = play(before, event("state", "unshaded", [null]));
    expect([sweepCost(before), sweepCost(state)]).toEqual([2, 1]);
    expect(state.modifiers.map((m) => [m.id, m.duration])).toEqual([["khk-430", "untilReset"]]);
  });

  it("S: Legitimacy -2", () => {
    expect(track(play(board("pkk", "DK-038"), event("pkk", "shaded")).state, "legitimacy")).toBe(3);
  });
});

const units = (s: GameState, id: string, piece: string): number => Object.values(pieces(s, id, piece)).reduce((a, n) => a + n, 0);

describe("Operation in Northern Iraq (DK-041)", () => {
  it("follows Northern Iraq Vacuum in the pile", () => {
    expect(card("DK-041")?.chainAfter).toEqual(["DK-040"]);
  });

  it("U: free Sweep with one lift, then free Assault with Cross-Border and Disputed Harm", () => {
    const ready = setTrack(free(board("state", "DK-041")), "posture.kdp", "tolerant");
    const { state } = play(ready, event("state", "unshaded", [lift(2), zoneAssault()]));
    expect(pieces(state, "kdp-zone", "troops")).toEqual({ default: 2 });
    expect(guerrillas(state, "kdp-zone")).toBe(2);
    expect(marker(state, "kdp-zone", "disputedHarm")).toBe(1);
  });

  it("U: the Assault may not lift more Troops (DEC-68)", () => {
    const ready = setTrack(free(board("state", "DK-041")), "posture.kdp", "tolerant");
    expect(codes(ready, event("state", "unshaded", [lift(2), zoneAssault([{ from: "sirnak", count: 2 }])]))).toEqual(["crossBorderNoLift"]);
  });

  it("S: Legitimacy -1; up to 3 Guerrillas move to the PUK Zone, Hakkari or Şırnak, Underground (DEC-110)", () => {
    const ready = setPieces(board("pkk", "DK-041"), "kdp-zone", "guerrilla", 1, "active");
    const { state } = play(ready, event("pkk", "shaded", [0, 3]));
    expect(pieces(state, "puk-zone", "guerrilla")).toEqual({ underground: 3, active: 0 });
    expect(track(state, "legitimacy")).toBe(4);
    for (const [index, space] of [[1, "hakkari"], [2, "sirnak"]] as const) {
      const moved = play(ready, event("pkk", "shaded", [index, 3])).state;
      expect(units(moved, space, "guerrilla") - units(ready, space, "guerrilla")).toBe(3);
      expect(units(moved, "kdp-zone", "guerrilla")).toBe(units(ready, "kdp-zone", "guerrilla") - 3);
    }
  });
});

describe("Turkey-Syria Accord (DK-044)", () => {
  it("U: Syria one step toward Hostile; with 2 or more Bases there, remove 1", () => {
    const two = setPieces(setTrack(board("state", "DK-044"), "posture.syria", "tolerant"), "syria-bekaa", "pkkBase", 2);
    const { state } = play(two, event("state", "unshaded"));
    expect([track(state, "posture.syria"), pieces(state, "syria-bekaa", "pkkBase")]).toEqual(["restricted", { default: 1 }]);
    const one = setTrack(board("state", "DK-044"), "posture.syria", "tolerant");
    expect(pieces(play(one, event("state", "unshaded")).state, "syria-bekaa", "pkkBase")).toEqual({ default: 1 });
  });

  it("S: up to 2 Guerrillas to one chosen space, State Resources -2", () => {
    const before = board("pkk", "DK-044");
    const { state } = play(before, event("pkk", "shaded", ["Şanlıurfa", 2]));
    expect([guerrillas(state, "sanliurfa"), guerrillas(state, "syria-bekaa")]).toEqual([2, 0]);
    expect(track(state, "resources.state")).toBe(Number(before.tracks["resources.state"]) - 2);
  });
});

describe("Large Operation with KDP Help (DK-047)", () => {
  const run = (posture: string) => play(setTrack(free(board("state", "DK-047")), "posture.kdp", posture), event("state", "unshaded", [lift(2), zoneAssault()])).state;
  it("U: at Hostile or Aligned, Sweep and Assault ignore the Mountain modifier (DEC-68)", () => {
    const hostile = run("hostile");
    expect([guerrillas(hostile, "kdp-zone"), marker(hostile, "kdp-zone", "disputedHarm")]).toEqual([1, 1]);
  });

  it("U: at Tolerant the Mountain modifier applies", () => {
    expect(guerrillas(run("tolerant"), "kdp-zone")).toBe(2);
  });

  it("S: up to 4 Guerrillas to the PUK Zone or Hakkari, Underground; State Resources -3", () => {
    const before = setPieces(board("pkk", "DK-047"), "kdp-zone", "guerrilla", 1, "active");
    const { state } = play(before, event("pkk", "shaded", ["Hakkari", 4]));
    expect(pieces(state, "hakkari", "guerrilla")).toEqual({ underground: 6, active: 0 });
    expect(track(state, "resources.state")).toBe(Number(before.tracks["resources.state"]) - 3);
  });
});

describe("Özgür Gündem Begins Publication (DK-050)", () => {
  const spend = { coercion: 1, pkkHarm: 0, shifts: 2 };
  it("U: State Momentum, Agitation in Diyarbakır City costs 1 more per shift", () => {
    const { state } = play(board("state", "DK-050"), event("state", "unshaded"));
    expect([agitationCost(ruleset, state, "diyarbakir-city", spend), agitationCost(ruleset, state, "sirnak", spend)]).toEqual([5, 3]);
    expect(state.modifiers.map((m) => m.duration)).toEqual(["untilReset"]);
  });

  it("S: Europe unchanged (P-04); PKK Momentum, each revealed Covert marker costs Legitimacy 1 more", () => {
    const { state } = play(board("pkk", "DK-050"), event("pkk", "shaded"));
    expect(track(state, "europe")).toBe(1);
    const reveal = setMarkers({ ...board("pkk", "DK-049"), modifiers: state.modifiers }, "hakkari", "covert", 1);
    expect(track(play(reveal, event("pkk", "shaded")).state, "legitimacy")).toBe(2);
  });
});
