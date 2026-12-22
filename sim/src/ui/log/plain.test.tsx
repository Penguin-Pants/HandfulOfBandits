// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { turnOf } from "../../../test/board.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { causeOf } from "../../server/cause.ts";
import { boardView } from "../../server/view.ts";
import { ApiError, type HistoryEntry, type HistoryItem, type ValidationResult } from "../api.ts";
import { Tip } from "../common/Tip.tsx";
import { LogLines } from "./LogLines.tsx";
import { actionTitle, plainLines, previewLine } from "./plain.ts";

// UI clarity round R1: plain-language log lines; R7: tooltips.
afterEach(cleanup);
const view = boardView(kurdish.ruleset, kurdish.data, turnOf("pkk"));
let n = 0;
function entry(kind: string, data: Record<string, unknown>, extra: Partial<HistoryEntry> = {}): HistoryEntry {
  n += 1;
  return { entry_id: `E${String(n)}`, action_id: "A", n, kind, state_seq: 1, rule_ref: null, assumption_ref: null, data: JSON.stringify(data), text: "old technical text", cause: null, cardTitle: null, rule: null, testRule: null, note: null, ...extra };
}
const one = (e: HistoryEntry, actor: string | null = "pkk"): string => plainLines([e], view, actor, false)[0]?.text ?? "";
const rally = { kind: "action", id: "pkk.rally", label: "Rally" } as const;
const event = { kind: "event", card: "DK-001", title: "Eruh and Şemdinli (15 Aug 1984)", side: "shaded" } as const;

describe("plain sentences per log kind", () => {
  it.each([
    [entry("CardRevealed", { card: "DK-001", type: "event" }, { cardTitle: "Eruh" }), 'Card "Eruh" revealed.'],
    [entry("CardRevealed", { card: "DK-016", type: "propaganda" }, { cardTitle: "Propaganda" }), 'Propaganda card "Propaganda" revealed.'],
    [entry("ChoiceMade", { faction: "pkk", box: "event", card: "DK-001", side: "shaded" }, { cardTitle: "Eruh" }), 'PKK chose Event: "Eruh", shaded.'],
    [entry("ChoiceMade", { faction: "state", box: "opSa" }), "State chose Op + SA."],
    [entry("ChoiceMade", { faction: "pkk", choice: "Hakkari" }), 'PKK chose "Hakkari".'],
    [entry("ChoiceMade", { faction: "pkk", spaces: ["sirnak", "hakkari"] }), "PKK picked Şırnak, Hakkari."],
    [entry("ChoiceMade", { freeAction: "pkk.attack", locations: ["sirnak"] }), "PKK planned a free Attack in Şırnak."],
    [entry("DieRolled", { purpose: "attackResult", space: "hakkari", roll: 2, guerrillas: 3, hit: true }), "Attack in Hakkari: rolled 2. It needs 3 or less, the number of Guerrillas there. Hit."],
    [entry("ControlChanged", { space: "hakkari", before: "state", after: "pkk" }), "Hakkari: Control passed from State to PKK."],
    [entry("ControlChanged", { space: "sirnak", before: null, after: "pkk" }), "Şırnak: Control passed from no one to PKK."],
    [entry("EligibilityChanged", { firstEligible: "pkk", secondEligible: "state" }), "Next card: PKK is First Eligible, State is Second Eligible."],
    [entry("PhaseStarted", { phase: "civicAction" }), "Civic Action (State) phase started."],
    [entry("PhaseEnded", { phase: "upkeep" }), "Upkeep phase ended."],
    [entry("ValidationPassed", { command: "Advance" }), "The move was checked and is legal."],
    [entry("GameEnded", { winner: "pkk", reason: "finalScoring" }), "Game over: PKK wins at final scoring."],
    [entry("StopRuleFlag", { rule: 3, faction: "state" }), "For the designer, no effect on the game: this action of the State needs a check."],
    [entry("Undo", {}), "The last action was undone."],
  ])("%#", (e, text) => {
    expect(one(e)).toBe(text);
  });
});

describe("plain sentences per effect", () => {
  it.each([
    [entry("EffectApplied", { effect: "adjustTrack", track: "legitimacy", before: 10, after: 8, lost: 0 }), "Legitimacy fell by 2 (10 → 8)."],
    [entry("EffectApplied", { effect: "adjustTrack", track: "europe", before: 5, after: 5, lost: 1 }), "Europe stayed at 5 (1 more not applied: the track is at its limit)."],
    [entry("EffectApplied", { effect: "overflow", track: "resources.state", source: "legitimacy", unpaid: 1, cost: 2, before: 3, after: 1, lost: 0 }), "Legitimacy is already at its lowest, so State Resources must pay 2 instead (3 → 1)."],
    [entry("EffectApplied", { effect: "overflow", track: "resources.state", source: "legitimacy", unpaid: 1, cost: 2, before: 0, after: 0, lost: 2 }), "Legitimacy is already at its lowest, so State Resources must pay 2 instead (0 → 0). Only 0 of the 2 could be paid."],
    [entry("EffectApplied", { effect: "setTrack", track: "posture.kdp", before: "host", after: "tolerant" }), "KDP posture changed from Host to Tolerant."],
    [entry("EffectApplied", { effect: "stepOrdinal", track: "emergencyRule", before: "ohal", after: "ohalExtendedPowers", lost: 0 }), "Emergency Rule changed from OHAL to OHAL Extended Powers."],
    [entry("EffectApplied", { effect: "setFlag", flag: "law3175", before: false, after: true }), "Law 3175 is now in force: the State may recruit Village Guards."],
    [entry("EffectApplied", { effect: "placePieces", piece: "guerrilla", space: "hakkari", face: "underground", count: 2 }, { cause: event }), 'PKK placed 2 Underground Guerrillas in Hakkari (Event "Eruh and Şemdinli (15 Aug 1984)", shaded).'],
    [entry("EffectApplied", { effect: "movePieces", piece: "guerrilla", from: "kdp-zone", to: "hakkari", face: "underground", arrive: "active", count: 1 }), "PKK moved 1 Underground Guerrilla from KDP Zone to Hakkari, now Active."],
    [entry("EffectApplied", { effect: "removePieces", piece: "troops", space: "hakkari", face: "default", count: 2, to: "available" }), "2 Troops removed from Hakkari."],
    [entry("EffectApplied", { effect: "setPieceState", piece: "guerrilla", space: "sirnak", from: "underground", to: "active", count: 2 }), "2 Guerrillas in Şırnak flipped from Underground to Active."],
    [entry("EffectApplied", { effect: "placeMarker", marker: "coercion", space: "sirnak", side: "default" }), "Coercion marker placed in Şırnak."],
    [entry("EffectApplied", { effect: "removeMarker", marker: "displacement", space: "bingol-tunceli", side: "old" }), "Displacement (Old) marker removed from Bingöl-Tunceli."],
    [entry("EffectApplied", { effect: "flipMarker", marker: "displacement", space: "bingol-tunceli", from: "new", to: "old" }), "Displacement marker in Bingöl-Tunceli flipped from New to Old."],
    [entry("EffectApplied", { effect: "shiftLevel", space: "sirnak", before: -1, after: -2, steps: 1 }), "Şırnak shifted from Passive Opposition to Active Opposition."],
    [entry("EffectApplied", { effect: "transferPool", piece: "guards", from: "outOfPlay", to: "available", count: 16 }), "16 Village Guards moved from Out of Play to Available."],
    [entry("EffectSkipped", { effect: "freeAction", action: "pkk.attack", reason: "declined" }), "The free Attack was declined."],
    [entry("EffectSkipped", { effect: "legalPolitics", reason: "legalSpaceAbsent" }), "Legal Politics skipped: Legal Space is Absent."],
    [entry("EffectSkipped", { effect: "specialActivity", action: "pkk.ambush", reason: "ambushNotAttack,ambushGuerrilla" }), "The Ambush Special Activity did not happen. It was not legal when its turn came."],
    [entry("EffectSkipped", { effect: "specialActivity", action: "pkk.extort", reason: "extortGuerrilla", why: "Hakkari has no Underground Guerrillas." }), "The Extort Special Activity did not happen. Hakkari has no Underground Guerrillas."],
    [entry("EffectSkipped", { effect: "coerceShift", space: "sirnak", reason: "block" }), "Coerce could not shift Şırnak: a marker blocks it."],
  ])("%#", (e, text) => {
    expect(one(e)).toBe(text);
  });
});

describe("fallbacks, folding, filtering", () => {
  it("never shows raw JSON for an unknown kind, effect or ID", () => {
    expect(one(entry("Mystery", { x: 1 }))).toBe("Mystery.");
    expect(one(entry("EffectApplied", { effect: "teleportPieces" }))).toBe("Teleport Pieces applied.");
    expect(one(entry("EffectApplied", { effect: "placePieces", piece: "drone", space: "mars-base", face: "default", count: 1 }), null)).toBe("Placed 1 Drone in Mars Base.");
    // DEC-107: a piece taken from the map reads as a move from its source to the target, never a placement in the source.
    expect(one(entry("EffectApplied", { effect: "movePieces", piece: "guerrilla", from: "mardin", to: "hakkari", face: "active", arrive: "underground", count: 1, taken: true }))).toMatch(/from Mardin to Hakkari, now Underground/);
    expect(one(entry("EffectApplied", {}, { data: "{broken" }))).toBe("Effect applied.");
    expect(one(entry("EffectSkipped", {}))).toBe("Effect skipped.");
  });

  it("folds a cost and its Resources change into one line with the cause", () => {
    const lines = plainLines([
      entry("CostPaid", { faction: "pkk", track: "resources.pkk", amount: 1, location: "bingol-tunceli" }, { cause: rally, rule: { key: "3.3.1", label: "Rule 3.3.1 (Rally)" } }),
      entry("EffectApplied", { effect: "adjustTrack", track: "resources.pkk", before: 5, after: 4, lost: 0 }),
      entry("EffectApplied", { effect: "placePieces", piece: "guerrilla", space: "bingol-tunceli", face: "underground", count: 1 }, { cause: rally }),
    ], view, "pkk", true);
    expect(lines.map((l) => l.text)).toEqual(["PKK spent 1 Resource for Rally in Bingöl-Tunceli (5 → 4).", "PKK placed 1 Underground Guerrilla in Bingöl-Tunceli (Rally)."]);
    expect(lines[0]?.rule).toEqual({ key: "3.3.1", label: "Rule 3.3.1 (Rally)" });
  });

  it("drops bookkeeping only for the Last action box and keeps rule refs out of the text", () => {
    const es = [entry("PhaseStarted", { phase: "upkeep" }), entry("ValidationPassed", {}), entry("ControlChanged", { space: "sirnak", before: null, after: "pkk" }, { rule: { key: "1.5", label: "Rule 1.5 (Control)" } })];
    expect(plainLines(es, view, null, true).map((l) => l.text)).toEqual(["Şırnak: Control passed from no one to PKK."]);
    expect(plainLines(es, view, null, false)).toHaveLength(3);
    const ref = plainLines(es, view, null, true)[0];
    expect(ref?.text).not.toContain("Rule");
    expect(ref?.rule?.label).toBe("Rule 1.5 (Control)");
  });

  it("reads an older session's row from its data, not its stored technical text", () => {
    const old = entry("EffectApplied", { effect: "adjustTrack", track: "resources.state", before: 12, after: 10, lost: 0 }, { text: "adjustTrack: track resources.state, before 12, after 10, lost 0. (06 s2.1)" });
    expect(one(old)).toBe("State Resources fell by 2 (12 → 10).");
  });

  it("counts pieces in plain English", () => {
    expect(one(entry("EffectApplied", { effect: "placePieces", piece: "troops", space: "hakkari", face: "default", count: 1 }))).toBe("State placed 1 Troop in Hakkari.");
    expect(one(entry("EffectApplied", { effect: "placePieces", piece: "police", space: "hakkari", face: "default", count: 2 }))).toBe("State placed 2 Police in Hakkari.");
  });

  it("titles an action in plain words", () => {
    expect(actionTitle({ faction: "pkk", box: "event", summary: "ChooseEvent by pkk", phase: "card" }, view)).toBe("PKK took the Event");
    expect(actionTitle({ faction: "state", box: "opSa", summary: "ChooseOperation by state", phase: "card" }, view)).toBe("State chose Op + SA");
    expect(actionTitle({ faction: null, box: null, summary: "Advance", phase: "propaganda" }, view)).toBe("Propaganda step");
  });
});

describe("Tip and LogLines (R7)", () => {
  it("opens on focus with the rule reference and closes with Esc", async () => {
    render(<Tip text="Rule 3.3.1 (Rally)"><button type="button">line</button></Tip>);
    fireEvent.focus(screen.getByRole("button", { name: "line" }));
    await waitFor(() => { expect(screen.getAllByText("Rule 3.3.1 (Rally)").length).toBeGreaterThan(0); });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => { expect(screen.queryAllByText("Rule 3.3.1 (Rally)")).toHaveLength(0); });
  });

  it("renders a line with no reference without a hover target", () => {
    const item = { action: { faction: "pkk" }, entries: [entry("ControlChanged", { space: "sirnak", before: null, after: "pkk" })], notes: 0 } as unknown as HistoryItem;
    render(<LogLines item={item} view={view} playerOnly />);
    expect(screen.getByText("Şırnak: Control passed from no one to PKK.").getAttribute("tabindex")).toBeNull();
  });
});

describe("Rule text in a log line (P4-08)", () => {
  const rule = { key: "4.2.2", label: "Rule 4.2.2 (Cross-Border)" };
  const item = { action: { faction: "pkk" }, entries: [entry("ControlChanged", { space: "sirnak", before: null, after: "pkk" }, { rule }), entry("CardRevealed", { card: "DK-001", type: "event" })], notes: 0 } as unknown as HistoryItem;
  const found = { label: rule.label, text: "Pay **2 Resources**.\n\n- One\n- Two" };

  it("opens the printed rule behind the line on request and closes it again", async () => {
    const lookup = vi.fn(() => Promise.resolve(found));
    render(<LogLines item={item} view={view} playerOnly onRule={lookup} />);
    expect(screen.getAllByRole("button", { name: /Rule text/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Rule text for Rule 4.2.2 (Cross-Border)" }));
    await waitFor(() => { expect(screen.getByText("2 Resources")).toBeTruthy(); });
    expect(lookup).toHaveBeenCalledWith("4.2.2");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toContain("One");
    fireEvent.click(screen.getByRole("button", { name: "Rule text for Rule 4.2.2 (Cross-Border)" }));
    expect(screen.queryByText("2 Resources")).toBeNull();
  });

  it("shows the failure when the lookup fails and offers no button without a lookup", async () => {
    render(<LogLines item={item} view={view} playerOnly onRule={() => Promise.reject(new ApiError(0, "offline", null))} />);
    fireEvent.click(screen.getByRole("button", { name: "Rule text for Rule 4.2.2 (Cross-Border)" }));
    await waitFor(() => { expect(screen.getByRole("alert").textContent).toContain("offline"); });
    cleanup();
    render(<LogLines item={item} view={view} playerOnly />);
    expect(screen.queryByRole("button", { name: /Rule text/ })).toBeNull();
  });
});

describe("causeOf (server)", () => {
  it("reads an Event line, an Operation, a Propaganda phase or nothing from a rule reference", () => {
    expect(causeOf(kurdish.ruleset, "DK-001 shaded")).toMatchObject({ kind: "event", card: "DK-001", side: "shaded" });
    expect(causeOf(kurdish.ruleset, "06 s4.1")).toEqual(rally);
    expect(causeOf(kurdish.ruleset, "05 s6.3")).toEqual({ kind: "phase", id: "upkeep" });
    expect(causeOf(kurdish.ruleset, "coin.control")).toBeNull();
    expect(causeOf(kurdish.ruleset, null)).toBeNull();
  });
});

describe("preview lines (UC-9)", () => {
  it.each([
    [{ type: "adjustTrack", track: "resources.pkk", delta: -1 }, "PKK Resources −1"],
    [{ type: "adjustTrack", track: "resources.state", delta: 4 }, "State Resources +4"],
    [{ type: "placePieces", piece: "guerrilla", count: 1, space: "bingol-tunceli", state: "underground" }, "Place 1 Underground Guerrilla in Bingöl-Tunceli"],
    [{ type: "placePieces", piece: "troops", count: 2, space: "diyarbakir-city", state: null }, "Place 2 Troops in Diyarbakır City (Amed)"],
    [{ type: "setPieceState", piece: "guerrilla", space: "hakkari", from: "underground", to: "active", count: 1 }, "Flip 1 Guerrilla in Hakkari from Underground to Active"],
    [{ type: "movePieces", piece: "police", state: null, toState: null, count: 1, from: "mardin", to: "sirnak" }, "Move 1 Police from Mardin to Şırnak"],
    [{ type: "shiftLevel", space: "sirnak", direction: "opposition", steps: 1 }, "Shift Şırnak 1 level toward Opposition"],
  ])("%o reads %s", (effect, text) => {
    expect(previewLine({ ...effect, ruleRef: "06", assumptionRef: null } as unknown as ValidationResult["preview"]["effects"][number], view)).toBe(text);
  });
});
