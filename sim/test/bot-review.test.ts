import { describe, expect, it } from "vitest";
import type { ResolutionStep } from "../src/engine/core/exec.ts";
import type { AnyCommand, GameState, LogEntry } from "../src/engine/core/types.ts";
import { reviewSteps } from "../src/server/bot-review.ts";
import type { LogEntryRow } from "../src/store/repos/log-entries.ts";
import { engine, inCampaign, op, ruleset, setMarkers, setPieces, setTrack, turnOf, withCard, withRoll } from "./board.ts";
import { kurdish } from "./kurdish-package.ts";

function review(state: GameState, command: AnyCommand, faction: string) {
  const captured: ResolutionStep[] = [];
  const result = engine.apply(ruleset, state, command, step => { captured.push(step); });
  if (!result.ok) throw new Error(JSON.stringify(result.validation.violations));
  expect(result).toEqual(engine.apply(ruleset, state, command));
  const rows = new Map<LogEntry, LogEntryRow>(result.transition.logEntries.map((e, n) => [e, {
    n, kind: e.kind, entry_id: String(n), action_id: "A", data: JSON.stringify(e.data), state_seq: e.stateSeq,
    rule_ref: e.ruleRef, assumption_ref: e.assumptionRef, text: "",
  }]));
  return { live: result.transition, steps: reviewSteps(ruleset, kurdish.data, command, faction, captured, rows) };
}

const effectData = (entries: readonly LogEntryRow[]) => entries.filter(e => e.kind === "EffectApplied" || e.kind === "EffectSkipped").map(e => JSON.parse(e.data) as unknown);
const countAt = (step: ReturnType<typeof review>["steps"][number] | undefined, space: string, piece: string) =>
  step?.view.spaces.find(s => s.id === space)?.pieces.filter(p => p.piece === piece).reduce((sum, p) => sum + p.count, 0);
const phaseOf = (state: GameState, phase: string): GameState =>
  ({ ...state, turn: { ...state.turn, phase: "propaganda", step: ruleset.sequence.propagandaPhases.indexOf(phase) } });

describe("committed bot review", () => {
  it("groups all Rally locations and orders an after-Operation Extort on its own board", () => {
    const locations = ["sirnak", "hakkari", "diyarbakir-rural"];
    const state = locations.reduce((s, id) => setPieces(s, id, "guerrilla", 0), turnOf("pkk"));
    const command = op("pkk", "opSa", {
      op: "pkk.rally", locations, perLocation: Object.fromEntries(locations.map(id => [id, { option: "place" }])),
      sa: { action: "pkk.extort", locations: ["sirnak"], timing: "after" },
    });
    const { steps } = review(state, command, "pkk");
    expect(steps.map(s => s.name)).toEqual(["pkk.rally", "pkk.extort"]);
    expect(steps[0]?.locations).toEqual(locations);
    for (const id of locations) expect(effectData(steps[0]?.entries ?? [])).toContainEqual(expect.objectContaining({ space: id, effect: "placePieces" }));
    const faces = (index: number) => steps[index]?.view.spaces.find(s => s.id === "sirnak")?.pieces.filter(p => p.piece === "guerrilla").map(p => p.face);
    expect(faces(0)).toEqual(["underground"]);
    expect(faces(1)).toContain("active");
  });

  it("shows the move before Assault and counts only the City forces used in Assault", () => {
    const city = "diyarbakir-city";
    const state = setPieces(setPieces(setPieces(turnOf("state"), city, "guerrilla", 1, "active"), city, "troops", 1), city, "police", 1);
    const command = op("state", "opSa", {
      op: "state.assault", locations: [city],
      sa: { action: "state.air-mobility", locations: ["hakkari", city], perLocation: { [city]: { moves: [{ from: "hakkari", count: 1 }] } }, timing: "before" },
    });
    const { steps } = review(setPieces(state, "hakkari", "troops", 2), command, "state");
    expect(steps.map(s => s.name)).toEqual(["state.air-mobility", "state.assault"]);
    expect(countAt(steps[0], city, "guerrilla")).toBe(1);
    expect(countAt(steps[1], city, "guerrilla")).toBe(0);
    expect(steps[1]?.participants).toEqual([
      { space: city, piece: "troops", face: "default", count: 2 },
      { space: city, piece: "police", face: "default", count: 1 },
    ]);
    expect(effectData(steps[1]?.entries ?? [])).toContainEqual(expect.objectContaining({ effect: "removePieces", piece: "guerrilla", count: 1, space: city }));
    const mountain = setPieces(setPieces(setPieces(turnOf("state"), "hakkari", "troops", 2), "hakkari", "guerrilla", 1, "active"), "hakkari", "police", 1);
    expect(review(mountain, op("state", "opOnly", { op: "state.assault", locations: ["hakkari"] }), "state").steps[0]?.participants.map(p => p.piece)).toEqual(["troops"]);
  });

  it("shows only effects that already occurred when Host Pressure requires a new choice or ends the Operation", () => {
    const base = setTrack(setTrack(setPieces(turnOf("pkk"), "kdp-zone", "guerrilla", 1, "active"), "posture.kdp", "tolerant"), "europe", 5);
    const noSupply = { ...base, pools: { ...base.pools, guerrilla: { ...base.pools["guerrilla"], available: 0 }, pkkBase: { ...base.pools["pkkBase"], available: 0 } } } as GameState;
    const command = op("pkk", "opSa", {
      op: "pkk.rally", locations: ["kdp-zone"], perLocation: { "kdp-zone": { option: "flip" } },
      sa: { action: "pkk.host-pressure", locations: ["kdp-zone"], timing: "before" },
    });
    const pending = review(withRoll(setTrack(noSupply, "resources.pkk", 10), 1), command, "pkk");
    expect(pending.live.pending?.resume?.op).toBe("pkk.rally");
    expect(pending.steps.map(s => s.name)).toEqual(["pkk.host-pressure"]);
    expect(pending.steps[0]?.notice).toMatch(/Choose new legal Rally/);
    // No open Rally space after Host Pressure: every domestic space Displaced, PUK and Syria Hostile,
    // Europe capped. A map take (DEC-107) cannot help, so the Operation ends.
    const closed = setTrack(setTrack(ruleset.spaces.filter((x) => x.kind === "domestic").reduce((s, x) => setMarkers(s, x.id, "displacement", 1), noSupply), "posture.puk", "hostile"), "posture.syria", "hostile");
    const skipped = review(withRoll(setTrack(closed, "resources.pkk", 3), 1), command, "pkk");
    expect(skipped.steps.map(s => s.name)).toEqual(["pkk.host-pressure", "pkk.rally"]);
    expect(skipped.steps[1]?.locations).toEqual([]);
    expect(effectData(skipped.steps[1]?.entries ?? [])).toEqual([expect.objectContaining({ reason: "noLegalReplacement" })]);
  });

  it("groups Ambush effects separately from the Attack that triggers them", () => {
    const locations = ["sirnak", "hakkari"];
    const board = locations.reduce((s, space) => setPieces(setPieces(s, space, "guerrilla", 2), space, "troops", 2), turnOf("pkk"));
    const { steps } = review(withRoll(board, 6), op("pkk", "opSa", {
      op: "pkk.attack", locations, sa: { action: "pkk.ambush", locations: ["sirnak"], timing: "before" },
    }), "pkk");
    expect(steps.map(s => s.name)).toEqual(["pkk.ambush", "pkk.attack"]);
    expect(effectData(steps[0]?.entries ?? [])).toContainEqual(expect.objectContaining({ effect: "removePieces", space: "sirnak", count: 1 }));
    expect(steps[0]?.entries.some(e => e.kind === "DieRolled")).toBe(false);
    expect(steps[1]?.entries.some(e => e.rule_ref === "06 s5.1")).toBe(false);
  });

  it("explains a Special Activity skipped after a rolling Operation", () => {
    const locations = ["sirnak", "hakkari"];
    const board = locations.reduce((s, space) => setPieces(setPieces(s, space, "guerrilla", 2), space, "troops", 2), turnOf("pkk"));
    const { steps } = review(withRoll(board, 6), op("pkk", "opSa", {
      op: "pkk.attack", locations, sa: { action: "pkk.extort", locations: ["hakkari"], timing: "after" },
    }), "pkk");
    expect(steps.map(s => s.name)).toEqual(["pkk.attack", "pkk.extort"]);
    expect(steps[1]?.notice).toBe("Extort did not happen. Hakkari has 2 Active Guerrillas and none Underground. Rule 4.3.2 (Extort): Extort activates one Underground Guerrilla in each location.");
    expect(steps[1]?.locations).toEqual([]);
    expect(steps[1]?.entries.map(e => e.kind)).toEqual(["EffectSkipped"]);
  });

  it("groups an Event's free action and excludes next-card upkeep from Pass", () => {
    const event = review(withCard(turnOf("state"), "DK-011"), {
      type: "ChooseEvent", faction: "state", side: "unshaded",
      answers: [{ locations: ["sirnak"], perLocation: { sirnak: { moves: [] } } }],
    }, "state");
    expect(event.steps.map(s => s.name)).toEqual(["ChooseEvent"]);
    expect(event.steps[0]?.entries.some(e => e.data.includes('"freeAction":"state.sweep"'))).toBe(true);
    const state = withCard(turnOf("state"), "DK-011");
    const afterFirst = engine.apply(ruleset, state, { type: "Pass", faction: "state" });
    if (!afterFirst.ok) throw new Error("The first Pass was refused.");
    const pass = review(afterFirst.transition.state, { type: "Pass", faction: "pkk" }, "pkk");
    expect(pass.live.logEntries.some(e => e.kind === "CardRevealed")).toBe(true);
    expect(pass.steps.map(s => s.name)).toEqual(["Pass"]);
    expect(pass.steps[0]?.view.status.card?.id).toBe("DK-011");
    expect(pass.steps[0]?.entries.some(e => e.kind === "CardRevealed")).toBe(false);
  });

  it("shows only the bot contribution to a joint Propaganda choice", () => {
    const base = setTrack(inCampaign(ruleset, turnOf("state"), "C3"), "legalSpace", "open");
    const state = phaseOf(setTrack(base, "ceasefire", "declared"), "legalPolitics");
    const command = { type: "PropagandaChoice", phase: "legalPolitics", choice: { ceasefire: { accept: true, leave: { pkk: true } } } };
    const track = (step: ReturnType<typeof review>["steps"][number] | undefined) => step?.view.status.tracks.find(t => t.id === "ceasefire")?.value;
    const stateBot = review(state, command, "state");
    expect(stateBot.steps.map(s => s.name)).toEqual(["legalPolitics"]);
    expect(track(stateBot.steps[0])).toBe("reciprocalRestraint");
    expect(effectData(stateBot.steps[0]?.entries ?? [])).toEqual([expect.objectContaining({ track: "ceasefire", after: "reciprocalRestraint" })]);
    const pkkBot = review(state, command, "pkk");
    expect(track(pkkBot.steps[0])).toBe("none");
    expect(effectData(pkkBot.steps[0]?.entries ?? [])).toContainEqual(expect.objectContaining({ track: "ceasefire", after: "none" }));
  });

  it("excludes automatic Legitimacy upkeep when the bot keeps Emergency Rule in place", () => {
    const state = phaseOf(setTrack(turnOf("state"), "emergencyRule", "ohal"), "legitimacy");
    const { steps, live } = review(state, { type: "Advance" }, "state");
    expect(steps.map(s => s.name)).toEqual(["legitimacy"]);
    expect(steps[0]?.entries).toEqual([]);
    expect(live.logEntries.some(e => e.data["track"] === "legitimacy")).toBe(true);
  });
});
