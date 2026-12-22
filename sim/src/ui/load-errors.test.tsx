// @vitest-environment jsdom
// Each screen names what failed, gives the cause in plain words and never shows raw error text.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boardView } from "../server/view.ts";
import { turnOf, withCard } from "../../test/board.ts";
import { kurdish } from "../../test/kurdish-package.ts";
import { mockApi, okPackage } from "../../test/ui/mock-api.ts";
import { ApiError, type ReviewRow } from "./api.ts";
import { EventPanel } from "./event/EventPanel.tsx";
import { Experiments } from "./experiments/Experiments.tsx";
import { emptyPlan } from "./faction/plan.ts";
import { Home } from "./home/Home.tsx";
import { RuleText } from "./log/RuleText.tsx";
import { Metrics } from "./metrics/Metrics.tsx";
import { Review } from "./review/Review.tsx";
import { Rules } from "./rules/Rules.tsx";
import { Setup } from "./setup/Setup.tsx";
import { StateViewer } from "./state-viewer/StateViewer.tsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const CAUSE = "The app cannot reach its server.";
const down = (): Promise<never> => Promise.reject(new ApiError(0, CAUSE, null));
const crash = (): Promise<never> => Promise.reject(new TypeError("x is undefined"));
const none = vi.fn();
const view = boardView(kurdish.ruleset, kurdish.data, withCard(turnOf("state"), "DK-014"));

const screens: readonly [what: string, element: (fail: () => Promise<never>) => ReactElement, text: string][] = [
  ["the rule text of a log line", (fail) => <RuleText rule="06 s4.1" lookup={fail} />, "The rule text did not load."],
  ["the rules", (fail) => <Rules api={mockApi({ rulesBook: fail })} />, "The rules did not load."],
  ["the notes", (fail) => <Review api={mockApi({ review: fail })} onOpenState={none} />, "The notes did not load."],
  ["a saved position", (fail) => <StateViewer api={mockApi({ stateView: fail })} sessionId="S" before={null} after="a" onBack={none} />, "The game position did not load."],
  ["the metrics", (fail) => <Metrics api={mockApi({ metrics: fail })} />, "The metrics did not load."],
  ["the sessions of the metrics", (fail) => <Metrics api={mockApi({ sessions: fail })} />, "The metrics did not load."],
  ["the experiment runs", (fail) => <Experiments api={mockApi({ experiments: fail })} onOpen={none} />, "The experiment runs did not load."],
  ["the saved games", (fail) => <Home api={mockApi({ sessions: fail })} onOpen={none} onCheck={none} onSetup={none} onRules={none} />, "The saved games did not load."],
  ["the game setup", (fail) => <Home api={mockApi({ packages: fail })} onOpen={none} onCheck={none} onSetup={none} onRules={none} initialView="new" />, "The game setup did not load."],
  ["the setup check", (fail) => <Setup api={mockApi({ checkVariant: fail })} pkg={okPackage} scenarioId="short" onBack={none} />, "The app could not check the setup."],
];

describe("a screen that does not load", () => {
  it.each(screens)("%s: shows what failed and the cause", async (_what, element, text) => {
    render(element(down));
    await waitFor(() => { expect(document.body.textContent).toContain(`${text} ${CAUSE}`); });
  });

  it.each(screens)("%s: hides the raw text of a fault in the app", async (_what, element, text) => {
    render(element(crash));
    await waitFor(() => { expect(document.body.textContent).toContain(`${text} The app had an unexpected problem.`); });
    expect(document.body.textContent).not.toContain("undefined");
  });
});

it("shows that a new note status was not saved", async () => {
  const row: ReviewRow = { annotationId: "N1", sessionId: "S", sessionName: "Game", createdAt: "2026-11-07", anchor: "session", actionId: null, stateHash: null, categories: [], text: "A note", status: "open", faction: null, cardId: null, cardTitle: null, spaceNames: [], categoryNames: ["General observation"], version: null, rulesetVersion: null, spaces: [] };
  render(<Review api={mockApi({ review: () => Promise.resolve([row]), setNoteStatus: down })} onOpenState={none} />);
  fireEvent.click((await screen.findAllByRole("checkbox")).at(-1) as HTMLElement);
  const buttons = screen.getAllByRole<HTMLButtonElement>("button").filter((b) => /open|triaged|resolved|done|closed|reviewed/i.test(b.textContent) && !b.disabled);
  fireEvent.click(buttons.at(-1) as HTMLElement);
  expect((await screen.findByRole("alert")).textContent).toBe(`The status of the notes did not change. ${CAUSE}`);
});

it("says that the game waits when no box is open for an Event", () => {
  render(<EventPanel api={mockApi()} sessionId="S" view={view} faction={null} eventOpen={false} onCommit={none} forms={[]} plan={emptyPlan} dispatch={none} />);
  expect(screen.getByText("The game waits for another choice, so the Event box is not open now.")).toBeTruthy();
});
