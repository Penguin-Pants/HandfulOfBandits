// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { turnOf } from "../../../test/board.ts";
import { kurdish } from "../../../test/kurdish-package.ts";
import { boardView } from "../../server/view.ts";
import type { Api } from "../api.ts";
import type { JsonValue } from "../../engine/core/types.ts";
import { emptyPlans } from "../faction/plan.ts";
import { PivotalPanel } from "./PivotalPanel.tsx";
afterEach(cleanup);

const windowView = (answers: JsonValue[]) => {
  const base = boardView(kurdish.ruleset,kurdish.data,turnOf("pkk"));
  return {...base,status: {...base.status,phase: "pivotal",pending: {id: "pivot-1",faction: "pkk",prompt: "Play a Pivotal Event instead of this card, or decline for this card?",answers,ruleRef: "05 s4"}}};
};
const props = (api: Partial<Api> = {}) => ({api: api as Api, sessionId: "s1", forms: [], plan: emptyPlans.event, dispatch: vi.fn()});

it("allocates ARGK recruits with buttons or declines only the current card", () => {
  const onCommit = vi.fn();
  const page = render(<PivotalPanel view={windowView(["decline",{card: "DK-015",maxPlace: 4}])} onCommit={onCommit} {...props()} />);
  fireEvent.click(screen.getByRole("button",{name: "More Şırnak"}));
  fireEvent.click(screen.getByRole("button",{name: "More Şırnak"}));
  fireEvent.click(screen.getByRole("button",{name: "Play ARGK Formed"}));
  expect(onCommit).toHaveBeenLastCalledWith({type: "PlayPivotal",faction: "pkk",card: "DK-015",placements: {sirnak: 2}});
  fireEvent.click(screen.getByRole("button",{name: "Decline for this card"}));
  expect(onCommit).toHaveBeenLastCalledWith({type: "ResolveDecision",decisionId: "pivot-1",answer: "decline"});
  expect(page.container.querySelectorAll("input,select,textarea")).toHaveLength(0);
});

it("plays Serhildan through its space question, then commits the answered command", async () => {
  const question = {kind: "spaces",prompt: "Pick 0 to 3 spaces",options: ["sirnak","hakkari"],min: 0,max: 3};
  const validate = vi.fn()
    .mockResolvedValueOnce({ok: false,violations: [{code: "needsAnswer",message: "Pick",ruleRef: "x",location: null,question}],warnings: []})
    .mockResolvedValueOnce({ok: true,violations: [],warnings: []});
  const onCommit = vi.fn();
  render(<PivotalPanel view={windowView(["decline",{card: "DK-054"}])} onCommit={onCommit} {...props({validate})} />);
  expect(screen.getByText(/Shift up to 3 spaces with PKK pieces and no Office/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name: "Play Serhildan"}));
  await waitFor(() => { expect(screen.getByRole("button",{name: "Pick 0"})).toBeTruthy(); });
  fireEvent.click(screen.getByRole("button",{name: "Pick 0"}));
  await waitFor(() => { expect(onCommit).toHaveBeenCalledWith({type: "PlayPivotal",faction: "pkk",card: "DK-054",answers: [[]],chooseMoveFaces: true}); });
  expect(validate).toHaveBeenNthCalledWith(1,"s1",{type: "PlayPivotal",faction: "pkk",card: "DK-054",answers: [],chooseMoveFaces: true});
});

it("shows the flavor line of each offered Pivotal card", () => {
  render(<PivotalPanel view={windowView(["decline",{card: "DK-015",maxPlace: 4}])} onCommit={vi.fn()} {...props()} />);
  expect(screen.getByText(kurdish.ruleset.cards["DK-015"]?.flavor ?? "missing")).toBeTruthy();
});

it("frames each offered Pivotal card with its title and no card number in a card header", () => {
  render(<PivotalPanel view={windowView(["decline",{card: "DK-015",maxPlace: 4}])} onCommit={vi.fn()} {...props()} />);
  const offer = screen.getByRole("group",{name: "Pivotal card ARGK Formed"});
  expect(offer.querySelector("header")?.textContent).not.toContain("DK-015");
  expect(screen.getByRole("heading",{name: "ARGK Formed"})).toBeTruthy();
});

it("with no Guerrilla Available, names a map source per recruiting space (DEC-107)", () => {
  const onCommit = vi.fn();
  const view = windowView(["decline",{card: "DK-015",maxPlace: 4}]);
  const empty = {...view, forces: view.forces.map((f) => (f.piece === "guerrilla" ? {...f, available: 0} : f))};
  render(<PivotalPanel view={empty} onCommit={onCommit} {...props()} />);
  fireEvent.click(screen.getByRole("button",{name: "More Şırnak"}));
  const group = screen.getByRole("group",{name: "Take Guerrillas for Şırnak from"});
  expect(group.textContent).toContain("Mardin");
  expect(group.textContent).not.toMatch(/s[iı]rnak/i);
  const source = group.querySelectorAll("button")[0];
  if (source === undefined) throw new Error("a source button");
  fireEvent.click(source);
  fireEvent.click(screen.getByRole("button",{name: "Play ARGK Formed"}));
  const sent = onCommit.mock.lastCall?.[0] as {take: Record<string, {piece: string; count: number}[]>};
  expect(sent.take["sirnak"]?.[0]).toMatchObject({piece: "guerrilla", count: 1});
});

it("offers sources for a shortfall, not only an empty pool, and takes from several spaces (Codex review on #218)", () => {
  const onCommit = vi.fn();
  const view = windowView(["decline",{card: "DK-015",maxPlace: 4}]);
  const one = {...view, forces: view.forces.map((f) => (f.piece === "guerrilla" ? {...f, available: 1} : f))};
  render(<PivotalPanel view={one} onCommit={onCommit} {...props()} />);
  fireEvent.click(screen.getByRole("button",{name: "More Şırnak"}));
  // 1 recruit, 1 Available: no shortfall, no sources.
  expect(screen.queryByRole("group",{name: "Take Guerrillas for Şırnak from"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name: "More Şırnak"}));
  fireEvent.click(screen.getByRole("button",{name: "More Şırnak"}));
  const group = screen.getByRole("group",{name: "Take Guerrillas for Şırnak from"});
  const [first, second] = [...group.querySelectorAll("button[aria-pressed]")];
  if (first === undefined || second === undefined) throw new Error("two source buttons");
  fireEvent.click(first);
  fireEvent.click(second);
  fireEvent.click(screen.getByRole("button",{name: "Play ARGK Formed"}));
  const sent = onCommit.mock.lastCall?.[0] as {take: Record<string, {space: string; count: number}[]>};
  expect(sent.take["sirnak"]?.map((t) => t.count)).toEqual([1, 1]);
  expect(new Set(sent.take["sirnak"]?.map((t) => t.space)).size).toBe(2);
});
