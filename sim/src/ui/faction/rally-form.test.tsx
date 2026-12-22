// @vitest-environment jsdom
// Rally form (plan 48 Phase 3; R9, R10, R21, R22; mockup v4): greyed options with reasons, the
// "Guerrillas" stepper at the server's place limit, the Resource strip and the fallback to place.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useReducer, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { turnOf } from "../../../test/board.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { mockApi } from "../../../test/ui/mock-api.ts";
import { actionForms } from "../../server/forms.ts";
import { boardView } from "../../server/view.ts";
import type { AnyCommand, Api, CommandValidation, LegalChoices, RallyOptionFlag, RallyOptionsResult, RallySpaceOptions, ValidationResult } from "../api.ts";
import { Stepper } from "../common/Stepper.tsx";
import { FactionPanel } from "./FactionPanel.tsx";
import { emptyPlan, partOf, planReducer } from "./plan.ts";
import { PlanForm } from "./PlanForm.tsx";

afterEach(cleanup);

const found = actionForms.find((f) => f.id === "pkk.rally");
if (found === undefined) throw new Error("Rally form");
const rallyForm = found;
const view = boardView(kurdish.ruleset, kurdish.data, turnOf("pkk"));
const legalFlag: RallyOptionFlag = { legal: true, reason: null, uncertain: false };
const space = (flags: Partial<Record<"place" | "base" | "flip", RallyOptionFlag>> = {}, limit = 2, extraUncertain = false): RallySpaceOptions => ({ options: { place: legalFlag, base: legalFlag, flip: legalFlag, ...flags }, limit, extraUncertain });
const options = (spaces: Record<string, RallySpaceOptions>, strip: Partial<RallyOptionsResult["strip"]> = {}, planWide: RallyOptionsResult["planWide"] = []): RallyOptionsResult => ({ spaces, planWide, strip: { now: 3, sa: null, afterSa: 3, rallyCost: 1, left: 2, ...strip } });

/** PlanForm with Rally spaces already picked, for the field tests. */
function Form({ locations, rally, values = {} }: { locations: string[]; rally?: RallyOptionsResult; values?: Record<string, Record<string, string>> }) {
  const [plan, dispatch] = useReducer(planReducer, { ...emptyPlan, op: { locations, values, moves: {} } });
  return <PlanForm view={view} faction="pkk" op={{ id: "pkk.rally", label: "Rally", fields: rallyForm.fields }} plan={plan} dispatch={dispatch} rally={rally} />;
}
const pressed = (name: string): string | null => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const output = (group: string): string | null | undefined => screen.getByRole("group", { name: group }).querySelector("output")?.textContent;

describe("Stepper with a blank that means the maximum", () => {
  function Counter({ max, start = "" }: { max: number; start?: string }) {
    const [value, setValue] = useState(start);
    return <Stepper label="Guerrillas" value={value} onChange={setValue} min={1} max={max} blank={`max (${String(max)})`} blankIsMax />;
  }
  const button = (name: string): HTMLButtonElement => screen.getByRole<HTMLButtonElement>("button", { name });

  it("at max (2): + is disabled and − selects 1; − from 1 returns to max (2); + from 1 selects 2", () => {
    render(<Counter max={2} />);
    expect(output("Guerrillas")).toBe("max (2)");
    expect(button("More Guerrillas").disabled).toBe(true);
    fireEvent.click(button("Less Guerrillas"));
    expect(output("Guerrillas")).toBe("1");
    fireEvent.click(button("Less Guerrillas"));
    expect(output("Guerrillas")).toBe("max (2)");
    fireEvent.click(button("Less Guerrillas"));
    fireEvent.click(button("More Guerrillas"));
    expect(output("Guerrillas")).toBe("2");
    expect(button("More Guerrillas").disabled).toBe(true);
  });

  it("at max (1): both buttons are disabled", () => {
    render(<Counter max={1} />);
    expect([button("Less Guerrillas").disabled, button("More Guerrillas").disabled]).toEqual([true, true]);
  });
});

describe("Rally fields", () => {
  it("shows place pressed at first open; pressing it again keeps it pressed (R9)", () => {
    render(<Form locations={["sirnak"]} />);
    expect(pressed("Place")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Place" }));
    expect(pressed("Place")).toBe("true");
  });

  it("shows max (2) for Şırnak and max (1) with both buttons disabled for a Base-less space (R10, R11)", () => {
    render(<Form locations={["sirnak", "mardin"]} rally={options({ sirnak: space(), mardin: space({}, 1) })} />);
    expect(output("Şırnak Guerrillas")).toBe("max (2)");
    expect(output("Mardin Guerrillas")).toBe("max (1)");
    const less = screen.getByRole<HTMLButtonElement>("button", { name: "Less Mardin Guerrillas" });
    const more = screen.getByRole<HTMLButtonElement>("button", { name: "More Mardin Guerrillas" });
    expect([less.disabled, more.disabled]).toEqual([true, true]);
  });

  it("keeps the count editable with no server limit, as in a free Event Rally (PR 191 review)", () => {
    // DecisionView (event/decision.tsx) renders PlanForm with no Rally options.
    render(<Form locations={["syria-bekaa"]} />);
    const more = screen.getByRole<HTMLButtonElement>("button", { name: "More Syria-Bekaa Guerrillas" });
    expect(output("Syria-Bekaa Guerrillas")).toBe("max");
    fireEvent.click(more);
    expect(output("Syria-Bekaa Guerrillas")).toBe("1");
    fireEvent.click(more);
    expect(output("Syria-Bekaa Guerrillas")).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Less Syria-Bekaa Guerrillas" }));
    fireEvent.click(screen.getByRole("button", { name: "Less Syria-Bekaa Guerrillas" }));
    expect(output("Syria-Bekaa Guerrillas")).toBe("max");
  });

  it("hides the stepper for base and flip", () => {
    render(<Form locations={["sirnak", "mardin"]} values={{ sirnak: { option: "base" }, mardin: { option: "flip" } }} rally={options({ sirnak: space(), mardin: space() })} />);
    expect(screen.queryByRole("group", { name: "Şırnak Guerrillas" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Mardin Guerrillas" })).toBeNull();
  });

  it("shows a disabled option with its reason, and a press does nothing (AC11)", () => {
    render(<Form locations={["sirnak"]} rally={options({ sirnak: space({ base: { legal: false, reason: "A Base replaces 2 Guerrillas.", uncertain: false } }) })} />);
    const base = screen.getByRole("button", { name: "Base" });
    expect(base.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Base: A Base replaces 2 Guerrillas.")).toBeTruthy();
    fireEvent.click(base);
    expect(pressed("Base")).toBe("false");
    expect(pressed("Place")).toBe("true");
  });

  it("keeps uncertain options enabled with the Host Pressure note (case G)", () => {
    const note = "Depends on the Host Pressure roll. Checked at Commit.";
    const unsure = { legal: true, reason: note, uncertain: true };
    render(<Form locations={["kdp-zone"]} rally={options({ "kdp-zone": space({ place: unsure, base: unsure, flip: unsure }, 2, true) })} />);
    for (const name of ["Place", "Base", "Flip"]) expect(screen.getByRole("button", { name }).getAttribute("aria-disabled")).toBeNull();
    expect(screen.getAllByText(note)).toHaveLength(1);
  });

  it("shows no Option and no stepper for Europe, and sends neither", () => {
    render(<Form locations={["europe", "sirnak"]} values={{ europe: { count: "1" } }} rally={options({ sirnak: space() })} />);
    expect(screen.getByText("Europe")).toBeTruthy();
    expect(screen.queryByRole("group", { name: /^Europe / })).toBeNull();
    expect(screen.getByRole("group", { name: "Şırnak Option" })).toBeTruthy();
    expect(partOf(rallyForm.fields, { locations: ["europe", "sirnak"], values: { europe: { count: "1" }, sirnak: { option: "base", count: "1" } }, moves: {} }).perLocation).toEqual({ europe: {}, sirnak: { option: "base" } });
  });
});

describe("Rally form in the faction panel", () => {
  const legal: LegalChoices = {
    faction: "pkk", phase: "card", first: true,
    boxes: [{ box: "limitedOp", allowed: true, reason: null }, { box: "opSa", allowed: true, reason: null }],
    actions: [
      { ...rallyForm, kind: "op", ok: true, reason: null, locations: ["sirnak"] },
      { ...(actionForms.find((f) => f.id === "pkk.extort") ?? rallyForm), kind: "sa", ok: true, reason: null, locations: [] },
    ],
  };
  const ok: ValidationResult = { ok: true, violations: [], warnings: [], preview: { effects: [] } };
  function Panel({ api, onDraft = vi.fn() }: { api: Api; onDraft?: (c: AnyCommand | null) => void }) {
    const [plan, dispatch] = useReducer(planReducer, emptyPlan);
    return (
      <>
        <button type="button" onClick={() => { dispatch({ type: "click", id: "sirnak", add: false }); }}>map sirnak</button>
        <button type="button" onClick={() => { dispatch({ type: "value", side: "op", loc: "sirnak", key: "option", value: "flip" }); }}>force flip</button>
        <FactionPanel api={api} sessionId="S" view={view} legal={legal} plan={plan} dispatch={dispatch} onCommit={vi.fn()} onDraft={onDraft} />
      </>
    );
  }
  const option = (draft: AnyCommand | null | undefined): unknown => ((draft?.["plan"] as { perLocation?: Record<string, { option?: string }> } | undefined)?.perLocation?.["sirnak"]?.option);
  const extortPlan = (timing: "before" | "after"): void => {
    fireEvent.click(screen.getByRole("button", { name: "Op + SA" }));
    fireEvent.click(screen.getByRole("button", { name: "Rally" }));
    fireEvent.click(screen.getByRole("button", { name: "map sirnak" }));
    fireEvent.click(screen.getByRole("button", { name: "Extort" }));
    fireEvent.click(screen.getByRole("button", { name: timing === "before" ? "Before the Operation" : "After the Operation" }));
  };

  it("case D, Extort before: the strip and the sequence match mockup v4", async () => {
    const rallyOptions = options({ sirnak: space({ base: { legal: false, reason: "A Base replaces 2 Guerrillas.", uncertain: false } }) }, { now: 0, sa: { id: "pkk.extort", timing: "before", cost: 0, counted: true, rolls: false }, afterSa: 1, rallyCost: 1, left: 0 });
    render(<Panel api={mockApi({ validate: vi.fn(() => Promise.resolve({ ...ok, rallyOptions })) })} />);
    extortPlan("before");
    expect((await screen.findByLabelText("Resource strip")).textContent).toBe("Resources: 0 now → 1 after Extort → Rally costs 1 → 0 left. Legal options use the board after Extort.");
    expect(screen.getByLabelText("Sequence").textContent).toBe("1 Extort (before)→2 Rally");
  });

  it("case D, Extort after: Extort income cannot pay for the Rally", async () => {
    const cannotPay = { code: "cannotPay", message: "pkk.rally costs 1 Resources; pkk has 0 then (06 s1 item 4).", ruleRef: "06 s1", location: null };
    const rallyOptions = options({ sirnak: space() }, { now: 0, sa: { id: "pkk.extort", timing: "after", cost: 0, counted: true, rolls: false }, afterSa: 0, rallyCost: 1, left: -1 }, [cannotPay]);
    render(<Panel api={mockApi({ validate: vi.fn(() => Promise.resolve({ ...ok, ok: false, violations: [cannotPay], rallyOptions })) })} />);
    extortPlan("after");
    expect((await screen.findByLabelText("Resource strip")).textContent).toBe("Resources: 0 now. Rally costs 1. Extort income arrives after Rally, so it cannot pay for it.");
    expect(screen.getByLabelText("Sequence").textContent).toBe("1 Rally→2 Extort (after)");
    // The plan-wide error shows once, above the space rows.
    expect(screen.getAllByText(/costs 1 Resources/)).toHaveLength(1);
  });

  it("case E: an incomplete SA draft counts no income", async () => {
    const rallyOptions = options({ sirnak: space() }, { now: 0, sa: { id: "pkk.extort", timing: "before", cost: 0, counted: false, rolls: false }, afterSa: 0, rallyCost: 1, left: -1 });
    render(<Panel api={mockApi({ validate: vi.fn(() => Promise.resolve({ ...ok, rallyOptions })) })} />);
    extortPlan("before");
    expect((await screen.findByLabelText("Resource strip")).textContent).toBe("Resources: the Special Activity plan is not complete, so its income is not counted yet. The options below fit the board as it is now.");
  });

  it("falls back to place when a fresh result marks the chosen option illegal (R22)", async () => {
    const onDraft = vi.fn();
    const illegal = options({ sirnak: space({ flip: { legal: false, reason: "Nothing would happen in sirnak.", uncertain: false } }) });
    const validate = vi.fn((_id: string, command: AnyCommand): Promise<CommandValidation> => Promise.resolve({ ...ok, rallyOptions: option(command) === "flip" ? illegal : options({ sirnak: space() }) }));
    render(<Panel api={mockApi({ validate })} onDraft={onDraft} />);
    fireEvent.click(screen.getByRole("button", { name: "Limited Op" }));
    fireEvent.click(screen.getByRole("button", { name: "Rally" }));
    fireEvent.click(screen.getByRole("button", { name: "map sirnak" }));
    fireEvent.click(screen.getByRole("button", { name: "Flip" }));
    await waitFor(() => { expect(option(onDraft.mock.lastCall?.[0] as AnyCommand)).toBe("place"); });
    expect(pressed("Place")).toBe("true");
  });

  it("does not act on an uncertain flag (R22)", async () => {
    const onDraft = vi.fn();
    const unsure = options({ sirnak: space({ flip: { legal: true, reason: "Checked at Commit.", uncertain: true } }) });
    const validate = vi.fn((_id: string, command: AnyCommand): Promise<CommandValidation> => Promise.resolve({ ...ok, rallyOptions: option(command) === "flip" ? { ...unsure, spaces: { sirnak: space({ flip: { legal: false, reason: "x", uncertain: true } }) } } : unsure }));
    render(<Panel api={mockApi({ validate })} onDraft={onDraft} />);
    fireEvent.click(screen.getByRole("button", { name: "Limited Op" }));
    fireEvent.click(screen.getByRole("button", { name: "Rally" }));
    fireEvent.click(screen.getByRole("button", { name: "map sirnak" }));
    await screen.findByText("Checked at Commit.");
    fireEvent.click(screen.getByRole("button", { name: "Flip" }));
    await waitFor(() => { expect(validate.mock.calls.some(([, c]) => option(c) === "flip")).toBe(true); });
    await new Promise((r) => setTimeout(r, 20));
    expect(pressed("Flip")).toBe("true");
    expect(option(onDraft.mock.lastCall?.[0] as AnyCommand)).toBe("flip");
  });

  it("does not act on a result for an older command (R22)", async () => {
    const onDraft = vi.fn();
    // The result for the place command marks flip illegal; the flip command's result never arrives.
    const validate = vi.fn((_id: string, command: AnyCommand): Promise<CommandValidation> => (option(command) === "flip" ? new Promise<never>(() => undefined) : Promise.resolve({ ...ok, rallyOptions: options({ sirnak: space({ flip: { legal: false, reason: "x", uncertain: false } }) }) })));
    render(<Panel api={mockApi({ validate })} onDraft={onDraft} />);
    fireEvent.click(screen.getByRole("button", { name: "Limited Op" }));
    fireEvent.click(screen.getByRole("button", { name: "Rally" }));
    fireEvent.click(screen.getByRole("button", { name: "map sirnak" }));
    await screen.findByText("Flip: x");
    // Another path (not the greyed button) chooses flip.
    fireEvent.click(screen.getByRole("button", { name: "force flip" }));
    await waitFor(() => { expect(validate.mock.calls.some(([, c]) => option(c) === "flip")).toBe(true); });
    await new Promise((r) => setTimeout(r, 20));
    expect(option(onDraft.mock.lastCall?.[0] as AnyCommand)).toBe("flip");
  });
});
