// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useReducer } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { engine, setMarkers, setPieces, setTrack, turnOf, withCard } from "../../../test/board.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { mockApi } from "../../../test/ui/mock-api.ts";
import { boardView } from "../../server/view.ts";
import { ApiError, type AnyCommand, type Api, type LegalChoices, type ValidationResult } from "../api.ts";
import { EventPanel } from "../event/EventPanel.tsx";
import { PropagandaPanel } from "../propaganda/PropagandaPanel.tsx";
import { FactionPanel } from "./FactionPanel.tsx";
import { actionForms } from "../../server/forms.ts";
import { emptyPlan, emptyPlans, planReducer, plansReducer } from "./plan.ts";
import { PlanForm } from "./PlanForm.tsx";

const rallyFields = actionForms.find((f) => f.id === "pkk.rally")?.fields ?? [];

// P2-15 component tests with a mocked API: every illegal action shows a reason (T-UI-03), plan
// building with live validation and preview, inline Decisions, Propaganda flow.
afterEach(cleanup);

const legal: LegalChoices = {
  faction: "pkk",
  phase: "card",
  first: true,
  boxes: [
    { box: "event", allowed: true, reason: null },
    { box: "limitedOp", allowed: true, reason: null },
    { box: "opOnly", allowed: false, reason: "Not open after the First Eligible's choice (05 s2.3)." },
    { box: "opSa", allowed: true, reason: null },
    { box: "pass", allowed: true, reason: null },
  ],
  actions: [
    { id: "pkk.rally", label: "Rally", cost: "1 per location", summary: "", fields: [{ key: "option", label: "Option", kind: "select", options: ["place", "flip"] }], subAction: actionForms.find(form => form.id === "pkk.rally")?.subAction ?? null, kind: "op", ok: true, reason: null, locations: ["sirnak"] },
    { id: "pkk.coerce", label: "Coerce", cost: "1 per space", summary: "", fields: [], subAction: null, kind: "op", ok: false, reason: "Coerce needs a Neutral or Support space.", locations: [] },
    { id: "pkk.extort", label: "Extort", cost: "0", summary: "", fields: [], subAction: null, kind: "sa", ok: true, reason: null, locations: [] },
    { id: "pkk.strike-collaborators", label: "Strike Collaborators", cost: "1 per space", summary: "", fields: actionForms.find((f) => f.id === "pkk.strike-collaborators")?.fields ?? [], subAction: null, timing: "before", kind: "sa", ok: true, reason: null, locations: [] },
  ],
};
const ok: ValidationResult = { ok: true, violations: [], warnings: [], preview: { effects: [{ type: "adjustTrack", track: "resources.pkk", delta: -1, ruleRef: "06 s4.1", assumptionRef: null }] } };

const pkkView = boardView(kurdish.ruleset, kurdish.data, turnOf("pkk"));

/** FactionPanel with the shared plan reducer and stand-ins for map clicks and drags (UC-5). */
function Faction({ api, legal: choices = legal, onCommit = vi.fn(), onDraft = vi.fn() }: { api: Api; legal?: LegalChoices; onCommit?: (c: AnyCommand) => void; onDraft?: (c: AnyCommand | null) => void }) {
  const [plan, dispatch] = useReducer(planReducer, emptyPlan);
  return (
    <>
      <button type="button" onClick={() => { dispatch({ type: "click", id: "sirnak", add: false }); }}>map sirnak</button>
      <button type="button" onClick={() => { dispatch({ type: "click", id: "bingol-tunceli", add: false }); }}>map bingol-tunceli</button>
      <button type="button" onClick={() => { dispatch({ type: "click", id: "kdp-zone", add: true }); }}>map kdp-zone</button>
      <button type="button" onClick={() => { dispatch({ type: "drag", from: "hakkari", to: "sirnak" }); }}>drag hakkari sirnak</button>
      <FactionPanel api={api} sessionId="S" view={pkkView} legal={choices} plan={plan} dispatch={dispatch} onCommit={onCommit} onDraft={onDraft} />
    </>
  );
}
const click = (name: string | RegExp): void => { fireEvent.click(screen.getByRole("button", { name })); };
const lastPlan = (onDraft: ReturnType<typeof vi.fn>): Record<string, unknown> | undefined => (onDraft.mock.lastCall?.[0] as { plan: Record<string, unknown> } | undefined)?.plan;

describe("FactionPanel", () => {
  it("shows a reason for every grey box and action (T-UI-03)", () => {
    render(<Faction api={mockApi()} />);
    expect(screen.getByRole("button", { name: "Op Only" }).getAttribute("title")).toMatch(/Not open/);
    fireEvent.click(screen.getByRole("button", { name: "Limited Op" }));
    const coerce = screen.getByRole("button", { name: "Coerce" });
    expect((coerce as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Coerce needs a Neutral or Support space.")).toBeTruthy();
  });

  it("names the legal spaces of an Op, and shortens a long list (UC-9)", () => {
    const many = { ...legal, actions: (legal.actions ?? []).map((a) => (a.id === "pkk.rally" ? { ...a, locations: ["diyarbakir-city", "sanliurfa", "elazig", "van-rural", "sirnak"] } : a)) };
    render(<Faction api={mockApi()} legal={many} />);
    click("Limited Op");
    expect(screen.getByText("OK in Diyarbakır City (Amed), Şanlıurfa, Elazığ and 2 more")).toBeTruthy();
  });

  it("C track: pointing at a box marks the boxes it leaves open for the other faction in its color and names who is 1st next (UC-8)", () => {
    const track: LegalChoices = { ...legal, other: "state", placed: { pkk: null, state: null }, boxes: [
      { box: "event", allowed: true, reason: null, otherMay: ["opSa", "pass"], nextFirst: "pkk" },
      { box: "limitedOp", allowed: true, reason: null, otherMay: ["opOnly", "opSa", "pass"], nextFirst: "pkk" },
      { box: "opOnly", allowed: true, reason: null, otherMay: ["limitedOp", "pass"], nextFirst: "state" },
      { box: "opSa", allowed: true, reason: null, otherMay: ["event", "limitedOp", "pass"], nextFirst: "state" },
      { box: "pass", allowed: true, reason: null, otherMay: ["event", "limitedOp", "opOnly", "opSa", "pass"], nextFirst: "pkk" },
    ] };
    render(<Faction api={mockApi()} legal={track} />);
    expect(screen.getAllByRole("group", { name: "Eligibility boxes" })).toHaveLength(1);
    const state = pkkView.factions.find((f) => f.id === "state")?.color ?? "";
    expect(screen.getByLabelText("Eligibility track").style.getPropertyValue("--next-color")).toBe(state);
    const effect = screen.getByLabelText("Choice effect");
    expect(effect.textContent).toMatch(/Point at a box/);
    expect(document.querySelectorAll(".open-next")).toHaveLength(0);
    fireEvent.mouseEnter(screen.getByRole("button", { name: "Op Only" }));
    expect(effect.textContent).toBe("If PKK takes Op Only: State may take Limited Op or Pass. Next card State is 1st Eligible.");
    expect(screen.getByLabelText("Limited Op box: open to State").classList.contains("open-next")).toBe(true);
    expect(screen.getByLabelText("Event box: closed to State").classList.contains("open-next")).toBe(false);
    expect(screen.getByLabelText("Op Only box: closed to State").textContent).toContain("PKK");
    fireEvent.mouseLeave(screen.getByRole("button", { name: "Op Only" }));
    fireEvent.focus(screen.getByRole("button", { name: "Op + SA" }));
    expect(effect.textContent).toContain("State may take Event, Limited Op or Pass");
    fireEvent.focus(screen.getByRole("button", { name: "Event" }));
    expect(effect.textContent).toContain("If PKK takes Event: State may take Op + SA or Pass");
  });

  it("C track: the Event box moves focus to the face-up card, where the Event runs", () => {
    const card = document.createElement("section");
    card.id = "event-panel";
    card.tabIndex = -1;
    document.body.append(card);
    render(<Faction api={mockApi()} />);
    click("Event");
    expect(document.activeElement).toBe(card);
    card.remove();
  });

  it("C track for the Second Eligible: the 1st faction's cylinder in its box, own open boxes in its own color (UC-8)", () => {
    const second: LegalChoices = { ...legal, first: false, other: "pkk", placed: { pkk: "opSa", state: null }, boxes: [
      { box: "event", allowed: true, reason: null, otherMay: null, nextFirst: null },
      { box: "limitedOp", allowed: true, reason: null, otherMay: null, nextFirst: null },
      { box: "opOnly", allowed: false, reason: "Not open", otherMay: null, nextFirst: null },
      { box: "opSa", allowed: false, reason: "Not open", otherMay: null, nextFirst: null },
      { box: "pass", allowed: true, reason: null, otherMay: null, nextFirst: null },
    ] };
    render(<Faction api={mockApi()} legal={{ ...second, faction: "state" }} />);
    expect(screen.getByLabelText("Op + SA box: closed to State, PKK took it").textContent).toContain("PKK");
    expect(screen.getByLabelText("Limited Op box: open to State").classList.contains("open-next")).toBe(true);
    const state = pkkView.factions.find((f) => f.id === "state")?.color ?? "";
    expect(screen.getByLabelText("Eligibility track").style.getPropertyValue("--next-color")).toBe(state);
    expect(screen.getByLabelText("Choice effect").textContent).toBe("PKK took Op + SA: State may take Event, Limited Op or Pass.");
    expect(screen.getByRole("button", { name: "Op Only" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Limited Op" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("PKK as 2nd Eligible gets the bars in PKK color", () => {
    const second: LegalChoices = { ...legal, first: false, other: "state", placed: { state: "limitedOp", pkk: null } };
    render(<Faction api={mockApi()} legal={second} />);
    const pkk = pkkView.factions.find((f) => f.id === "pkk")?.color ?? "";
    expect(screen.getByLabelText("Eligibility track").style.getPropertyValue("--next-color")).toBe(pkk);
  });

  it("has one Pass control: the Pass box", () => {
    render(<Faction api={mockApi()} />);
    expect(screen.getAllByRole("button", { name: "Pass" })).toHaveLength(1);
  });

  it("keeps an Op open in Op + SA, since a preceding SA may make it legal", () => {
    render(<Faction api={mockApi()} />);
    fireEvent.click(screen.getByRole("button", { name: "Op + SA" }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Coerce" }).disabled).toBe(false);
    expect(screen.getByText("Coerce needs a Neutral or Support space.")).toBeTruthy();
  });

  it("validates the plan live, previews effects and commits", async () => {
    const validate = vi.fn(() => Promise.resolve(ok));
    const onCommit = vi.fn();
    render(<Faction api={mockApi({ validate })} onCommit={onCommit} />);
    click("Limited Op");
    click("Rally");
    click("map sirnak");
    click("Place");
    await waitFor(() => { expect(screen.getByLabelText("Preview").textContent).toBe("PKK Resources −1"); });
    click("Commit (Enter)");
    expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({ type: "ChooseOperation", box: "limitedOp", plan: expect.objectContaining({ perLocation: { sirnak: { option: "place" } } }) as unknown }));
  });

  it("builds sub-action spend and the SA's spaces and counts by clicks only (UC-5)", async () => {
    const onDraft = vi.fn();
    const rallyAgitation = { sirnak: {
      eligible: true,
      limits: { shifts: 1, coercion: 0, pkkHarm: 1 },
      costs: { shifts: 1, coercion: 1, pkkHarm: 2 },
    } };
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve({ ...ok, rallyAgitation })) })} onDraft={onDraft} />);
    click("Op + SA");
    click("Rally");
    click("map sirnak");
    fireEvent.click(await screen.findByRole("button", { name: "Şırnak" }));
    const columns = await screen.findByRole("table", { name: "Agitation actions by space" });
    expect(columns.textContent).toContain("Coercion");
    expect(screen.queryByRole("button", { name: "More Coercion removals in Şırnak" })).toBeNull();
    const shift = screen.getByRole<HTMLButtonElement>("button", { name: "More Opposition shifts in Şırnak" });
    expect(shift.disabled).toBe(true);
    click("More PKK Harm removals in Şırnak");
    fireEvent.click(shift);
    click("Strike Collaborators");
    click("Strike Collaborators spaces");
    click("map bingol-tunceli");
    // Strike Collaborators removes 1 Guard when unset, so the stepper starts at 1.
    expect(screen.getByRole("group", { name: "Bingöl-Tunceli Guards" }).querySelector("output")?.textContent).toBe("1");
    click("More Bingöl-Tunceli Guards");
    await waitFor(() => {
      const plan = lastPlan(onDraft);
      expect(plan?.["locations"]).toEqual(["sirnak"]);
      expect(plan?.["sa"]).toEqual({ action: "pkk.strike-collaborators", locations: ["bingol-tunceli"], perLocation: { "bingol-tunceli": { guards: 2 } }, timing: "before" });
      expect(plan?.["subActions"]).toEqual([{ action: "agitate", space: "sirnak", params: { shifts: 1, pkkHarm: 1 } }]);
    });
    expect(document.querySelectorAll("input, textarea, select")).toHaveLength(0);
    click("Strike Collaborators");
    await waitFor(() => { expect(lastPlan(onDraft)?.["sa"]).toBeNull(); });
    expect(screen.queryByLabelText("Special Activity plan")).toBeNull();
    click("Strike Collaborators");
    click("Strike Collaborators spaces");
    expect(screen.getByText("No spaces yet.", { selector: "[aria-label='Special Activity plan'] p" })).toBeTruthy();
  });

  it("offers Agitate only in spaces the server marks eligible (DEC-97)", async () => {
    const limits = { shifts: 1, coercion: 0, pkkHarm: 0 };
    const costs = { shifts: 1, coercion: 1, pkkHarm: 2 };
    const rallyAgitation = { sirnak: { eligible: true, limits, costs }, "kdp-zone": { eligible: false, limits: { shifts: 0, coercion: 0, pkkHarm: 0 }, costs } };
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve({ ...ok, rallyAgitation })) })} onDraft={vi.fn()} />);
    click("Op + SA");
    click("Rally");
    click("map sirnak");
    click("map kdp-zone");
    await screen.findByRole("button", { name: "Şırnak" });
    expect(screen.queryByRole("button", { name: "KDP Zone" })).toBeNull();
  });

  it("gives the rule when no selected space can Agitate", async () => {
    const rallyAgitation = { "kdp-zone": { eligible: false, limits: { shifts: 0, coercion: 0, pkkHarm: 0 }, costs: { shifts: 1, coercion: 1, pkkHarm: 2 } } };
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve({ ...ok, rallyAgitation })) })} onDraft={vi.fn()} />);
    click("Op + SA");
    click("Rally");
    click("map kdp-zone");
    const link = await screen.findByRole("link", { name: "Rule 3.6.2" });
    expect(link.closest("p")?.textContent).toBe("No selected space can Agitate. Rule 3.6.2 (Agitation): Agitation needs a domestic space with a PKK Base or PKK Control. During a Rally, ERNK also permits a City with a Guerrilla. Select another space to Agitate.");
  });

  it("drops the Special Activity when the player changes to a box that has none", async () => {
    const onDraft = vi.fn();
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve(ok)) })} onDraft={onDraft} />);
    click("Op + SA");
    click("Rally");
    click("Extort");
    await waitFor(() => { expect(lastPlan(onDraft)?.["sa"]).not.toBeNull(); });
    click("Limited Op");
    await waitFor(() => { expect(lastPlan(onDraft)?.["sa"]).toBeNull(); });
    expect(screen.queryByRole("button", { name: "Extort" })).toBeNull();
  });

  it("offers Strike Collaborators before and after the Operation (Rule 4.3.3)", () => {
    expect(actionForms.find((f) => f.id === "pkk.strike-collaborators")?.timing).toBeUndefined();
  });

  it("lets the player choose the timing of an SA with no fixed order", async () => {
    const onDraft = vi.fn();
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve(ok)) })} onDraft={onDraft} />);
    click("Op + SA");
    click("Rally");
    click("Extort");
    click("Before the Operation");
    await waitFor(() => { expect((lastPlan(onDraft)?.["sa"] as { timing: string } | null)?.timing).toBe("before"); });
  });

  it("a drag on the map adds a move with a piece count stepper (UC-5)", async () => {
    const marchForm = actionForms.find((f) => f.id === "pkk.march");
    if (marchForm === undefined) throw new Error("no March form");
    const march: LegalChoices = { ...legal, actions: [{ ...marchForm, kind: "op", ok: true, reason: null, locations: [] }] };
    const onDraft = vi.fn();
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve(ok)) })} legal={march} onDraft={onDraft} />);
    click("Limited Op");
    fireEvent.focus(screen.getByRole("button", { name: "March" }));
    await waitFor(() => { expect(screen.getAllByText(/Move Guerrillas 1 step/).length).toBeGreaterThan(0); });
    // The focused button itself carries the description, not a wrapper around it.
    const describedBy = screen.getByRole("button", { name: "March" }).getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? "")?.textContent).toMatch(/Move Guerrillas 1 step/);
    click("March");
    expect(screen.getByText(/drag on the map/)).toBeTruthy();
    expect(screen.getByLabelText("Plan").textContent).toMatch(/Move Guerrillas 1 step/);
    click("drag hakkari sirnak");
    click("More Pieces Hakkari to Şırnak");
    await waitFor(() => { expect(lastPlan(onDraft)?.["perLocation"]).toEqual({ sirnak: { moves: [{ from: "hakkari", count: 2 }] } }); });
    click("Remove move Hakkari to Şırnak");
    await waitFor(() => { expect(lastPlan(onDraft)?.["perLocation"]).toEqual({ sirnak: {} }); });
  });

  it("commits a valid plan with Enter and clears it with Esc", async () => {
    const onCommit = vi.fn();
    render(<Faction api={mockApi({ validate: vi.fn(() => Promise.resolve(ok)) })} onCommit={onCommit} />);
    const build = async (): Promise<void> => {
      click("Limited Op");
      click("Rally");
      click("map sirnak");
      await waitFor(() => { expect(screen.getByLabelText("Preview")).toBeTruthy(); });
    };
    await build();
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: document.documentElement });
    try {
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.getByLabelText("Preview")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Rally" })).toBeTruthy();
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
    }
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Rally" })).toBeNull();
    await build();
    fireEvent.keyDown(screen.getByRole("button", { name: "Place" }), { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("button", { name: "map sirnak" }), { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: "Rally" }), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Rally" })).toBeNull();
    await build();
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({ type: "ChooseOperation", box: "limitedOp" }));
  });

  it("shows why a plan is illegal, with a link to the cited rule and no design reference", async () => {
    const validate = vi.fn(() => Promise.resolve({ ok: false, violations: [{ code: "rallyCity", message: "Şırnak is at Support. Rule 3.3.1 (Rally): Rally is not legal there.", ruleRef: "06 s4.1", location: "sirnak" }], warnings: [], preview: { effects: [] } }));
    render(<Faction api={mockApi({ validate })} />);
    click("Limited Op");
    click("Rally");
    click("map sirnak");
    const link = await screen.findByRole("link", { name: "Rule 3.3.1" });
    expect(link.getAttribute("href")).toBe("/#rule-3-3-1");
    expect(link.parentElement?.textContent).toBe("Şırnak is at Support. Rule 3.3.1 (Rally): Rally is not legal there.");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Commit (Enter)" }).disabled).toBe(true);
  });
});

describe("FactionPanel without a server", () => {
  it("says that the plan was not checked, keeps Commit off and checks it again", async () => {
    let down = true;
    const validate = vi.fn(() => (down ? Promise.reject(new ApiError(0, "The app cannot reach its server.", null)) : Promise.resolve(ok)));
    render(<Faction api={mockApi({ validate })} />);
    click("Limited Op");
    click("Rally");
    click("map sirnak");
    expect((await screen.findByRole("alert")).textContent).toBe("The app could not check this plan. The app cannot reach its server.");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Commit (Enter)" }).disabled).toBe(true);
    down = false;
    click("Check again");
    await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>("button", { name: "Commit (Enter)" }).disabled).toBe(false); });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("EventPanel", () => {
  it("keeps the question open after a refused answer, so the player can answer again", async () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-001"));
    const question = { kind: "option" as const, prompt: "Choose: Hakkari or Şırnak", options: ["Hakkari", "Şırnak"], min: 1, max: 1 };
    const refusal = (message: string, q?: typeof question): ValidationResult => ({ ok: false, violations: [{ code: "x", message, ruleRef: "DK-001", location: null, ...(q === undefined ? {} : { question: q }) }], warnings: [], preview: { effects: [] } });
    const validate = vi.fn((_id: string, command: AnyCommand) => {
      const [first] = command["answers"] as string[];
      return Promise.resolve(first === undefined ? refusal("Choose", question) : first === "Hakkari" ? refusal("Hakkari is full. Rule 1.4.3 (Stacking): at most 2 Bases.") : ok);
    });
    const onCommit = vi.fn();
    render(<EventPanel api={mockApi({ validate })} sessionId="S" view={view} faction="state" eventOpen onCommit={onCommit} forms={[]} plan={emptyPlan} dispatch={vi.fn()} />);
    click("Execute unshaded");
    fireEvent.click(await screen.findByRole("button", { name: "1. Hakkari" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Hakkari is full. Rule 1.4.3 (Stacking): at most 2 Bases.");
    click("2. Şırnak");
    await waitFor(() => { expect(onCommit).toHaveBeenCalledWith(expect.objectContaining({ answers: ["Şırnak"] })); });
  });

  it("says why an Event did not start when the server does not answer", async () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-001"));
    render(<EventPanel api={mockApi({ validate: vi.fn().mockRejectedValue(new ApiError(0, "The app cannot reach its server.", null)) })} sessionId="S" view={view} faction="state" eventOpen onCommit={vi.fn()} forms={[]} plan={emptyPlan} dispatch={vi.fn()} />);
    click("Execute unshaded");
    expect((await screen.findByRole("alert")).textContent).toBe("The app cannot reach its server.");
  });

  it("chooses source faces through real engine questions for DK-084", async () => {
    const state = setPieces(setTrack(withCard(turnOf("pkk"), "DK-084"), "posture.puk", "hostile"), "kdp-zone", "guerrilla", 2, "active");
    const view = boardView(kurdish.ruleset, kurdish.data, state);
    const validate = vi.fn((_id: string, command: AnyCommand) => Promise.resolve(engine.validate(kurdish.ruleset, state, command)));
    const onCommit = vi.fn();
    render(<EventPanel api={mockApi({ validate })} sessionId="S" view={view} faction="pkk" eventOpen onCommit={onCommit} forms={[]} plan={emptyPlan} dispatch={vi.fn()} />);
    click("Execute shaded");
    fireEvent.click(await screen.findByRole("button", { name: "1. KDP Zone to PUK Zone" }));
    fireEvent.click(await screen.findByRole("button", { name: "2" }));
    expect(await screen.findByText(/How many Underground Guerrillas/)).toBeTruthy();
    click("1");
    fireEvent.click(await screen.findByRole("button", { name: "1. KDP Zone" }));
    await waitFor(() => { expect(onCommit).toHaveBeenCalledWith({ type: "ChooseEvent", faction: "pkk", side: "shaded", chooseMoveFaces: true, answers: ["KDP Zone to PUK Zone", 2, 1, "KDP Zone"] }); });
  });

  it("asks each question inline, then commits the completed event", async () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-001"));
    const validate = vi.fn((_id: string, command: AnyCommand): Promise<ValidationResult> =>
      Promise.resolve(
        !Array.isArray(command["answers"]) || command["answers"].length === 0
          ? { ok: false, violations: [{ code: "needsAnswer", message: "Choose", ruleRef: "DK-001", location: null, question: { kind: "option" as const, prompt: "Choose: Hakkari or Şırnak", options: ["Hakkari", "Şırnak"], min: 1, max: 1 } }], warnings: [], preview: { effects: [] } }
          : ok,
      ),
    );
    const onCommit = vi.fn();
    render(<EventPanel api={mockApi({ validate })} sessionId="S" view={view} faction="state" eventOpen onCommit={onCommit} forms={[]} plan={emptyPlan} dispatch={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Execute unshaded" }));
    fireEvent.click(await screen.findByRole("button", { name: "2. Şırnak" }));
    await waitFor(() => { expect(onCommit).toHaveBeenCalledWith({ type: "ChooseEvent", faction: "state", side: "unshaded", chooseMoveFaces: true, answers: ["Şırnak"] }); });
  });

  it("answers a free-action plan question with a plan built by clicks (UC-5)", async () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("pkk"), "DK-001"));
    const question = { kind: "plan" as const, prompt: "Plan the free pkk.rally (or null to skip)", options: [], min: 0, max: 1, action: "pkk.rally" };
    const validate = vi.fn((_id: string, command: AnyCommand): Promise<ValidationResult> =>
      Promise.resolve(Array.isArray(command["answers"]) && command["answers"].length > 0 ? ok : { ok: false, violations: [{ code: "needsAnswer", message: "Plan", ruleRef: "DK-001", location: null, question }], warnings: [], preview: { effects: [] } }),
    );
    const onCommit = vi.fn();
    function Harness() {
      // A Faction panel draft left its map target on the SA: the free action builds its own plan.
      const [plans, dispatch] = useReducer(plansReducer, { ...emptyPlans, faction: { ...emptyPlan, target: "sa" as const } });
      return (
        <>
          <button type="button" onClick={() => { dispatch({ type: "click", id: "sirnak", add: false }); }}>map sirnak</button>
          <EventPanel api={mockApi({ validate })} sessionId="S" view={view} faction="pkk" eventOpen onCommit={onCommit} forms={legal.actions ?? []} plan={plans.event} dispatch={(e) => { dispatch({ ...e, owner: "event" }); }} onFreeAction={(open) => { dispatch({ type: "activate", owner: open ? "event" : "faction" }); }} />
        </>
      );
    }
    render(<Harness />);
    click("Execute unshaded");
    expect(await screen.findByText(/Plan the free Rally, or skip it/)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Submit plan" }).disabled).toBe(true);
    click("map sirnak");
    click("Place");
    click("Submit plan");
    await waitFor(() => { expect(onCommit).toHaveBeenCalledWith({ type: "ChooseEvent", faction: "pkk", side: "unshaded", chooseMoveFaces: true, answers: [{ op: "pkk.rally", locations: ["sirnak"], perLocation: { sirnak: { option: "place" } }, sa: null }] }); });
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("asks for spaces by name and takes them from map clicks (UC-9)", async () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-012"));
    const question = { kind: "spaces" as const, prompt: "Pick 1 to 2 spaces", options: ["hakkari", "sirnak"], min: 1, max: 2 };
    const validate = vi.fn((_id: string, command: AnyCommand): Promise<ValidationResult> =>
      Promise.resolve(Array.isArray(command["answers"]) && command["answers"].length > 0 ? ok : { ok: false, violations: [{ code: "needsAnswer", message: "Pick", ruleRef: "DK-012", location: null, question }], warnings: [], preview: { effects: [] } }),
    );
    const onCommit = vi.fn();
    function Harness() {
      const [plans, dispatch] = useReducer(plansReducer, emptyPlans);
      return (
        <>
          <button type="button" onClick={() => { dispatch({ type: "click", id: "sirnak", add: false }); }}>map sirnak</button>
          <EventPanel api={mockApi({ validate })} sessionId="S" view={view} faction="state" eventOpen onCommit={onCommit} forms={[]} plan={plans.event} dispatch={(e) => { dispatch({ ...e, owner: "event" }); }} onFreeAction={(open) => { dispatch({ type: "activate", owner: open ? "event" : "faction" }); }} />
        </>
      );
    }
    render(<Harness />);
    click("Execute unshaded");
    expect(await screen.findByText(/Click spaces on the map/)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    click("map sirnak");
    expect(screen.getByRole("button", { name: "Şırnak" }).getAttribute("aria-pressed")).toBe("true");
    click("Hakkari");
    click("Pick 2");
    await waitFor(() => { expect(onCommit).toHaveBeenCalledWith({ type: "ChooseEvent", faction: "state", side: "unshaded", chooseMoveFaces: true, answers: [["sirnak", "hakkari"]] }); });
  });

  it("names the space a count question is for (UC-9)", async () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-003"));
    const question = { kind: "count" as const, prompt: "How many guards? (0 to 2)", options: [], min: 0, max: 2, space: "hakkari" };
    const validate = vi.fn((): Promise<ValidationResult> => Promise.resolve({ ok: false, violations: [{ code: "needsAnswer", message: "How many", ruleRef: "DK-003", location: null, question }], warnings: [], preview: { effects: [] } }));
    render(<EventPanel api={mockApi({ validate })} sessionId="S" view={view} faction="state" eventOpen onCommit={vi.fn()} forms={[]} plan={emptyPlan} dispatch={vi.fn()} />);
    click("Execute unshaded");
    expect(await screen.findByText(/Hakkari: How many guards/)).toBeTruthy();
  });

  it("greys Execute with a reason when the Event box is closed", () => {
    const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-014"));
    render(<EventPanel api={mockApi()} sessionId="S" view={view} faction="state" eventOpen={false} closedReason="The PKK chose Event. Rule 2.3 (Choices on an Event Card): only one faction can use it." onCommit={vi.fn()} forms={[]} plan={emptyPlan} dispatch={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Execute unshaded" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("title")).toMatch(/^The PKK chose Event\. Rule 2\.3/);
    expect(screen.getByRole("link", { name: "Rule 2.3" }).getAttribute("href")).toBe("/#rule-2-3");
  });
});

describe("plan fields", () => {
  it("shows the handler default for an unset Rally Guerrillas count (UC-5; DEC-96)", () => {
    const view = pkkView;
    render(<PlanForm view={view} faction="pkk" op={{ id: "pkk.rally", label: "Rally", fields: rallyFields }} plan={{ ...emptyPlan, op: { locations: ["sirnak"], values: {}, moves: {} } }} dispatch={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Şırnak Guerrillas" }).querySelector("output")?.textContent).toBe("max");
  });
});

describe("move faces", () => {
  it("offers every flip state of the moving piece, even when the origin holds one face now (UC-5)", () => {
    const hakkari = pkkView.spaces.find((x) => x.id === "hakkari");
    const onlyUnderground = { ...pkkView, spaces: pkkView.spaces.map((x) => (x === hakkari ? { ...x, pieces: x.pieces.filter((p) => p.face !== "active") } : x)) };
    const plan = { ...emptyPlan, op: { locations: ["sirnak"], values: {}, moves: { sirnak: [{ from: "hakkari", count: 1 }] } } };
    render(<PlanForm view={onlyUnderground} faction="pkk" op={{ id: "pkk.march", label: "March", fields: [{ key: "moves", label: "Moves", kind: "moves" }] }} plan={plan} dispatch={vi.fn()} />);
    const faces = screen.getByRole("group", { name: "Face Hakkari to Şırnak" });
    expect([...faces.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Underground", "Active"]);
  });
});

describe("PropagandaPanel", () => {
  it("lists phases with the open one, advances, and sends spends for the selected spaces", () => {
    const base = turnOf("pkk");
    const state = { ...base, turn: { ...base.turn, phase: "propaganda", step: 5, propagandaRound: 1 } };
    const view = boardView(kurdish.ruleset, kurdish.data, state);
    const onCommit = vi.fn();
    render(<PropagandaPanel view={view} legal={{ faction: null, phase: "propaganda", advance: true }} selected={["elazig"]} onCommit={onCommit} />);
    expect(screen.getByText("Civic Action (State)", { selector: "li" }).getAttribute("aria-current")).toBe("step");
    expect(screen.getByLabelText("Phase guide").textContent).toContain("at most half of Legitimacy");
    click(/^More .+ Shifts$/);
    fireEvent.click(screen.getByRole("button", { name: "Spend in selected spaces" }));
    expect(onCommit).toHaveBeenLastCalledWith({ type: "PropagandaChoice", phase: "civicAction", choice: { spaces: { elazig: { shifts: 1 } } } });
  });

  it("shows Agitation by action and clears blocking markers before it allows a shift", () => {
    const { ruleset, data } = kurdish;
    const base = setMarkers(setMarkers(turnOf("pkk"), "sirnak", "coercion", 1), "sirnak", "pkkHarm", 1);
    const state = {
      ...base,
      deck: { ...base.deck, currentCard: "DK-016" },
      turn: { ...base.turn, phase: "propaganda", step: ruleset.sequence.propagandaPhases.indexOf("agitation"), propagandaRound: 1 },
    };
    const onCommit = vi.fn<(command: AnyCommand) => void>();
    render(<PropagandaPanel view={boardView(ruleset, data, state)} legal={{ faction: null, phase: "propaganda", advance: true }}
      selected={["sirnak", "batman-rural", "siirt"]} onCommit={onCommit} />);
    expect(screen.getAllByRole("columnheader").map(cell => cell.textContent)).toEqual(["Space", "Shift", "Coercion", "PKK Harm"]);
    const shift = screen.getByRole<HTMLButtonElement>("button", { name: "More Opposition shifts in Şırnak" });
    expect(shift.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /^More PKK Harm removals in Batman/ })).toBeNull();
    expect(screen.getByText("Needs a domestic space with a PKK Base or PKK Control.")).toBeTruthy();
    click("More Coercion removals in Şırnak");
    expect(shift.disabled).toBe(true);
    click("More PKK Harm removals in Şırnak");
    expect(shift.disabled).toBe(false);
    fireEvent.click(shift);
    click("Less PKK Harm removals in Şırnak");
    expect(shift.disabled).toBe(true);
    click("More PKK Harm removals in Şırnak");
    expect(screen.getByText("3 Resources selected")).toBeTruthy();
    fireEvent.click(shift);
    expect(screen.getByText("4 Resources selected")).toBeTruthy();
    click("Preview spend");
    expect(onCommit).not.toHaveBeenCalled();
    click("Confirm spend");
    expect(onCommit).toHaveBeenCalledWith({
      type: "PropagandaChoice", phase: "agitation", choice: { spaces: { sirnak: { shifts: 1, coercion: 1, pkkHarm: 1 } } },
    });
    const submitted = onCommit.mock.calls[0]?.[0];
    expect(submitted && engine.validate(ruleset, state, submitted).violations).toEqual([]);
  });

  it("asks before Advance skips a step with a choice (playtest S1)", () => {
    const base = turnOf("pkk");
    const state = { ...base, turn: { ...base.turn, phase: "propaganda", step: 5, propagandaRound: 1 } };
    const onCommit = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<PropagandaPanel view={boardView(kurdish.ruleset, kurdish.data, state)} legal={{ faction: null, phase: "propaganda", advance: true }} selected={[]} onCommit={onCommit} />);
    click("Skip Civic Action (Space)");
    expect(confirm).toHaveBeenLastCalledWith("Skip Civic Action and spend nothing?");
    expect(onCommit).not.toHaveBeenCalled();
    click("Skip Civic Action (Space)");
    expect(onCommit).toHaveBeenCalledWith({ type: "Advance" });
    confirm.mockRestore();
  });

  it("advances a step with nothing to choose without asking", () => {
    const base = turnOf("pkk");
    const step = boardView(kurdish.ruleset, kurdish.data, base).status.propagandaPhases.indexOf("resources");
    const onCommit = vi.fn();
    const confirm = vi.spyOn(window, "confirm");
    render(<PropagandaPanel view={boardView(kurdish.ruleset, kurdish.data, { ...base, turn: { ...base.turn, phase: "propaganda", step, propagandaRound: 1 } })} legal={{ faction: null, phase: "propaganda", advance: true }} selected={[]} onCommit={onCommit} />);
    click("Advance (Space)");
    expect(onCommit).toHaveBeenCalledWith({ type: "Advance" });
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("offers only the legal Emergency Rule steps in the Legitimacy phase", () => {
    const base = turnOf("pkk");
    const probe = boardView(kurdish.ruleset, kurdish.data, base).status.propagandaPhases.indexOf("legitimacy");
    const ohal = { ...base, tracks: { ...base.tracks, emergencyRule: "ohal" }, turn: { ...base.turn, phase: "propaganda", step: probe, propagandaRound: 1 } };
    const onCommit = vi.fn();
    render(<PropagandaPanel view={boardView(kurdish.ruleset, kurdish.data, ohal)} legal={{ faction: null, phase: "propaganda", advance: true }} selected={[]} onCommit={onCommit} />);
    expect(screen.getByLabelText<HTMLDetailsElement>("Propaganda sequence").open).toBe(false);
    expect(screen.getByLabelText("Emergency Rule step").closest("details")).toBeNull();
    expect(screen.getByLabelText("Phase guide").closest("details")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Normalizing" }));
    expect(onCommit).toHaveBeenLastCalledWith({ type: "PropagandaChoice", phase: "legitimacy", choice: { emergencyStep: "normalizing" } });
    expect(screen.queryByRole("button", { name: "Martial Law" })).toBeNull();
  });

  it("sends the chosen Guard removal count per space in Upkeep", () => {
    const base = turnOf("pkk");
    const probe = boardView(kurdish.ruleset, kurdish.data, base).status.propagandaPhases.indexOf("upkeep");
    const view = boardView(kurdish.ruleset, kurdish.data, { ...base, turn: { ...base.turn, phase: "propaganda", step: probe, propagandaRound: 1 } });
    const onCommit = vi.fn();
    render(<PropagandaPanel view={view} legal={{ faction: null, phase: "propaganda", advance: false }} selected={["elazig", "sirnak"]} onCommit={onCommit} />);
    click(/^More Elaz.+ Guards to remove$/);
    fireEvent.click(screen.getByRole("button", { name: "Remove Guards in selected spaces" }));
    expect(onCommit).toHaveBeenLastCalledWith({ type: "PropagandaChoice", phase: "upkeep", choice: { removeGuards: { elazig: 2, sirnak: 1 } } });
  });
});
it("resumes the saved Rally without selecting another box or SA", async () => {
  const commit = vi.fn();
  const view = {...pkkView,status: {...pkkView.status,phase: "decision",pending: {id: "saved",faction: "pkk",prompt: "Choose new legal Rally locations.",answers: [],ruleRef: "DEC-54",resume: {kind: "operation" as const,op: "pkk.rally",box: "opSa"}}}};
  const choices = {...legal,phase: "decision",actions: (legal.actions ?? []).filter(a => a.id === "pkk.rally")};
  render(<FactionPanel api={mockApi({validate: vi.fn().mockResolvedValue(ok)})} sessionId="S" view={view} legal={choices} plan={{...emptyPlan,op: {...emptyPlan.op,locations: ["sirnak"]}}} dispatch={vi.fn()} onCommit={commit} onDraft={vi.fn()} />);
  expect(screen.getByText("Choose new legal Rally locations.")).toBeTruthy();
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>("button",{name: "Commit (Enter)"}).disabled).toBe(false); });
  click("Commit (Enter)");
  expect(commit.mock.lastCall?.[0]).toMatchObject({type: "ChooseOperation",box: "opSa",plan: {op: "pkk.rally",locations: ["sirnak"],sa: null}});
});
